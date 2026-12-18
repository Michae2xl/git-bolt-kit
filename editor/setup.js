'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {randomUUID}=require('node:crypto');
const {cleanEnvironment,invoke}=require('./trial');
const {diagnosticsFor}=require('./preflight');
const {fileDigest,exists,privateDir,dataDir,release,hash}=require('./release');
const {events,inspect,receiptFile,receipt,inside}=require('./core');

async function localConfig(ctx) {
  const dot=path.join(ctx.root,'.git');
  if(!(await fs.lstat(dot)).isDirectory() || await fs.realpath(dot)!==dot)
    throw Error('Use a standard working tree. Linked worktrees, submodules and symlinks require manual review.');
  const common=(await ctx.run(['rev-parse','--path-format=absolute','--git-common-dir'])).out;
  if(await fs.realpath(common)!==dot || await exists(path.join(dot,'commondir')) ||
     await exists(path.join(dot,'worktrees')) || inside(ctx.root,dataDir()))
    throw Error('A dedicated repository with an independent configuration and separate home is required.');
  const file=path.join(dot,'config'),s=await fs.lstat(file);
  if(!s.isFile() || s.nlink!==1 || s.size>4*1024*1024 ||
    (process.platform!=='win32' && (s.uid!==process.getuid() || (s.mode&0o022)!==0)))
    throw Error('Review ownership, permissions and type of .git/config.');
  return {file,mode:s.mode&0o777};
}
async function withLock(ctx,transform) {
  const {file,mode}=await localConfig(ctx),lock=file+'.lock';
  const fd=await fs.open(lock,'wx',0o600);
  let replaced=false;
  try {
    const before=await fs.readFile(file);
    const after=await transform(before);
    if(!Buffer.isBuffer(after)) throw Error('Invalid configuration update.');
    if(before.equals(after))return;
    await fd.writeFile(after);await fd.chmod(mode);await fd.sync();
    await fd.close();
    if(!before.equals(await fs.readFile(file)))throw Error('Configuration changed concurrently. Retry.');
    await fs.rename(lock,file);replaced=true;
  } finally {
    await fd.close().catch(()=>{});
    if(!replaced)await fs.rm(lock,{force:true});
  }
}
async function generate(ctx,cli,mode) {
  if(!['legacy','explicit'].includes(cli.family) || !['stamp','verify'].includes(mode) ||
     (mode==='verify' && cli.family!=='explicit'))throw Error('This executable cannot enable that mode.');
  if(!/^[a-zA-Z0-9_./ +@()\\:-]+$/.test(cli.bolt) || inside(ctx.root,cli.bolt))
    throw Error('Use a stable Git Bolt path outside the repository with plain characters.');
  if(await fileDigest(cli.bolt)!==cli.digest)throw Error('Git Bolt changed after selection.');
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'bolt-setup-'));
  try {
    const env=cleanEnvironment(tmp,ctx.git),repo=path.join(tmp,'sample'),blank=path.join(tmp,'template');
    await fs.mkdir(blank);
    await invoke(ctx.git,['init','-q','-b','main','--template='+blank,repo],tmp,env);
    const file=path.join(repo,'.git','config'),before=await fs.readFile(file,'utf8');
    const args=['enable','--local'];
    if(mode==='stamp' && cli.family==='explicit')args.push('--stamp-commits');
    await invoke(cli.bolt,args,repo,env);
    const after=await fs.readFile(file,'utf8');
    if(!after.startsWith(before) || after.length>32000)throw Error('Unexpected native hook layout.');
    const block=after.slice(before.length);
    const selected=mode==='stamp'?events:[events[0]];
    const keys=selected.flatMap(e=>['hook.bolt-'+e+'.event','hook.bolt-'+e+'.command']);
    if(cli.family==='explicit')keys.push('bolt.notebook');
    const tmpConfig=path.join(tmp,'generated.config');
    await fs.writeFile(tmpConfig,block);
    const parsed=(await invoke(ctx.git,['config','--file',tmpConfig,'--no-includes','--null','--list'],repo,env)).out;
    const entries=parsed.split('\0').filter(Boolean).map(x=>[x.slice(0,x.indexOf('\n')),x.slice(x.indexOf('\n')+1)]);
    if(entries.length!==keys.length || keys.some(k=>!entries.some(([key])=>k===key)))
      throw Error('Unexpected native settings. No changes applied.');
    const cfg=Object.fromEntries(entries);
    for(const e of selected) {
      const cmd=cfg['hook.bolt-'+e+'.command'];
      if(cfg['hook.bolt-'+e+'.event']!==e || !cmd.endsWith(' __hook-'+e) ||
        !cmd.replaceAll('\\','/').includes(cli.bolt.replaceAll('\\','/')))throw Error('Unexpected native hook command.');
    }
    if(cli.family==='explicit' && cfg['bolt.notebook']!=='true')throw Error('Notebook default changed. Review the CLI.');
    return block;
  } finally {await fs.rm(tmp,{recursive:true,force:true,maxRetries:3});}
}
function remaining(buf,rec) {
  if(!/^[a-f0-9-]{36}$/.test(rec.id) || typeof rec.block!=='string' ||
    !rec.block.startsWith('\n# Git Bolt preview begin '+rec.id+'\n') || !rec.block.endsWith('# Git Bolt preview end '+rec.id+'\n'))
    throw Error('Review the local setup record.');
  const part=Buffer.from(rec.block),i=buf.indexOf(part);
  if(i<0 || i!==buf.lastIndexOf(part))throw Error('The managed block changed. Inspect .git/config before manual cleanup.');
  return Buffer.concat([buf.subarray(0,i),buf.subarray(i+part.length)]);
}
// A crash on either side of the atomic config rename can leave just the
// receipt. Only an exact match for the original bytes permits record-only undo.
function removalPlan(before,rec) {
  if(rec.beforeSha256===hash(before))return {original:true,after:before};
  return {original:false,after:remaining(before,rec)};
}
async function inspectRemoval(ctx,rec) {
  const {file}=await localConfig(ctx);
  return removalPlan(await fs.readFile(file),rec).original?'original':'installed';
}
async function intact(ctx,rec) {
  if(await inspectRemoval(ctx,rec)==='original')
    throw Error('Setup was interrupted. Use Undo Setup to remove the stale record before trying again.');
  return true;
}
async function saveReceipt(file,record) {
  const temp=file+'.'+record.id+'.tmp';
  const fd=await fs.open(temp,'wx',0o600);
  try {
    await fd.writeFile(JSON.stringify(record));
    await fd.sync();
    await fd.close();
    await fs.link(temp,file);
  } finally {
    await fd.close().catch(()=>{});
    await fs.unlink(temp).catch(()=>{});
  }
}
async function enable(ctx,cli,mode) {
  await localConfig(ctx);
  const format=(await ctx.run(['rev-parse','--show-object-format'])).out;
  if(!['sha1','sha256'].includes(format) || (format==='sha256' && /^git-bolt 1\.[01]\./.test(cli.version)))
    throw Error('Use a compatible Git Bolt version for this repository object format.');
  const resign=await ctx.run(['config','--bool','--get','bolt.resign'],[0,1]);
  if(mode==='stamp' && resign.out==='false' && (await inspect(ctx)).signing)
    throw Error('Commit signing is enabled, but bolt.resign is disabled. Review the signing policy before stamping.');
  if(await receipt(ctx))throw Error('This repository already has a setup record.');
  if(cli.onboardingJson){
    const diagnostics=await diagnosticsFor(ctx,cli,await inspect(ctx));
    if(diagnostics.blocked)throw Error('Review Git Bolt diagnostics before enabling hooks.');
  }
  const native=await generate(ctx,cli,mode),id=randomUUID();
  const block='\n# Git Bolt preview begin '+id+'\n'+native+'\n# Git Bolt preview end '+id+'\n';
  const rec={schema:1,id,root:ctx.root,bolt:cli.bolt,digest:cli.digest,mode,block};
  const record=receiptFile(ctx);
  await privateDir(path.dirname(record));
  let saved=false,applied=false;
  try {
    await withLock(ctx,async before=>{
      const state=await inspect(ctx);
      if(!state.native || state.mode!=='off' || state.partial || state.shallow)
        throw Error('Requires Git 2.54+, full history and no existing Git Bolt settings, including inherited ones.');
      if(await fileDigest(cli.bolt)!==cli.digest)throw Error('The approved binary changed.');
      await saveReceipt(record,{...rec,beforeSha256:hash(before)});saved=true;
      return Buffer.concat([before,Buffer.from(block)]);
    });
    applied=true;
    const after=await inspect(ctx);
    if(after.mode!==mode || after.scopes.join(',')!=='local')throw Error('The active hooks did not match the selected mode.');
    return after;
  } catch(err) {
    if(applied) {
      try {await withLock(ctx,async before=>remaining(before,rec));}
      catch {throw Error('Setup interrupted. Review the preview record and .git/config before continuing.');}
    }
    if(saved)await fs.unlink(record);
    throw err;
  }
}
async function disable(ctx) {
  let recordOnly=false;
  await withLock(ctx,async before=>{
    const rec=await receipt(ctx);
    if(!rec)throw Error('No setup owned by this preview. Existing hooks were left in place.');
    const plan=removalPlan(before,rec);
    recordOnly=plan.original;
    if(recordOnly)await fs.unlink(receiptFile(ctx));
    return plan.after;
  });
  if(!recordOnly)await fs.unlink(receiptFile(ctx));
  return {...await inspect(ctx),recordOnly};
}
async function removeBinary() {
  const dir=path.join(dataDir(),'receipts'),pin=release();
  if(await exists(dir) && (await fs.readdir(dir)).some(x=>x.endsWith('.json')))
    throw Error('Disable all preview-managed repositories before removing the binary.');
  if(await fileDigest(pin.dest)!==pin.sha256)throw Error('Changed binary. Manual review required.');
  await fs.unlink(pin.dest);
}
module.exports={enable,disable,intact,inspectRemoval,generate,remaining,removeBinary};
