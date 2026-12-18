'use strict';
// Shared read-only checks. The host decides when user consent permits each call.
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {invoke,verificationExits,checkFinding,capabilities,validateCheck,executable,discover}=require('./trial');
const {release,exists,fileDigest,hash,dataDir}=require('./release');
const events=['reference-transaction','post-commit','post-merge','post-rewrite'];
const oid=/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
function environment(git) {
  const env={};
  for(const k of ['HOME','USERPROFILE','APPDATA','LOCALAPPDATA','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_CACHE_HOME','SystemRoot','TMP','TMPDIR','TEMP','PATHEXT'])
    if(process.env[k]) env[k]=process.env[k];
  const base=process.platform==='win32'?[process.env.SystemRoot+'\\System32',process.env.SystemRoot]:['/usr/bin','/bin','/usr/sbin','/sbin'];
  return {...env,PATH:[path.dirname(git),...base].join(path.delimiter),LC_ALL:'C',LANG:'C',
    GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',
    GIT_ALLOW_PROTOCOL:'file',GIT_BOLT_REAL_GIT:git};
}
async function binaries() {
  const found=await discover();
  let pin;
  try {pin=release();}catch{return found;}
  if(await exists(pin.dest)) {
    if(await fileDigest(pin.dest)!==pin.sha256) throw Error('Managed binary differs from the release pin. Review the installation.');
    found.bolt=await executable(pin.dest);
  }
  return found;
}
function inside(root,p) {
  const r=path.relative(root,p);
  return !r || (r!=='..' && !r.startsWith('..'+path.sep) && !path.isAbsolute(r));
}
async function gitRoot(dir,gitFile) {
  if(!path.isAbsolute(dir) || /[\r\n\0]/.test(dir)) throw Error('Choose an absolute, local repository root.');
  const root=await fs.realpath(dir),git=await executable(gitFile);
  if(inside(root,git) || !/^git(\.exe)?$/i.test(path.basename(git))) throw Error('Use Git installed outside this repository.');
  const env=environment(git);
  const run=(args,allowed)=>invoke(git,args,root,env,allowed);
  const raw=(await run(['rev-parse','--show-toplevel'])).out;
  if(!raw || (await fs.realpath(raw))!==root) throw Error('Select the actual repository root.');
  return {root,git,env,run};
}
async function probe(ctx,file,expected) {
  const bolt=await executable(file);
  if(inside(ctx.root,bolt)) throw Error('Select Git Bolt installed outside this repository.');
  const digest=await fileDigest(bolt);
  if(expected && digest!==expected) throw Error('The selected binary has changed. Review it before use.');
  // A v4 check can save raw object evidence on disagreement. Keep this surface read-only.
  const call=(args,ok)=>invoke(bolt,args,ctx.root,
    args[0]==='check'?{...ctx.env,GIT_BOLT_NO_NOTEBOOK:'1'}:ctx.env,ok);
  const version=(await call(['--version'])).out;
  const usage=(await call(['--help'])).out;
  const help=/git bolt scan\b/.test(usage)?(await call(['help','enable'],[0,1])).out:'';
  const family=capabilities(version,usage,help);
  if(family==='unknown') throw Error('Unknown CLI behavior. No hook changes are available.');
  // v4 lists --json alongside repair options. Only probe the read-only form.
  const commands=new Set([...usage.matchAll(/^[ \t]*git bolt (status|doctor)[ \t]+\[--json(?:\]|[ \t]*\|)/gm)].map(m=>m[1]));
  const onboardingJson=commands.has('status') && commands.has('doctor');
  if(!onboardingJson && (/^git-bolt [34]\./.test(version) || commands.size))
    throw Error('Incomplete Git Bolt diagnostics. Review the CLI before setup.');
  return {bolt,digest,version,family,call,onboardingJson};
}
function parseConfig(s) {
  const fields=s.split('\0');if(fields.at(-1)==='')fields.pop();
  if(fields.length%2)throw Error('Cannot read Git configuration scope.');
  const entries=[];
  for(let i=0;i<fields.length;i+=2) {
    const j=fields[i+1].indexOf('\n');
    if(j<0)throw Error('Unexpected Git configuration.');
    entries.push({scope:fields[i],key:fields[i+1].slice(0,j),value:fields[i+1].slice(j+1)});
  }
  return entries;
}
async function config(ctx) {
  const r=await ctx.run(['config','--null','--show-scope','--get-regexp','^(hook\\.bolt-|bolt\\.notebook$)'],[0,1]);
  return parseConfig(r.out);
}
async function head(ctx) {
  const r=await ctx.run(['rev-parse','--verify','--quiet','HEAD'],[0,1]);
  if(r.code===1) return null;
  if(!oid.test(r.out)) throw Error('Git did not return a commit ID.');
  return r.out;
}
function classify(entries,active) {
  if(!entries.length) return 'off';
  const cmd=events.filter(e=>entries.some(x=>x.key==='hook.bolt-'+e+'.command') &&
    entries.some(x=>x.key==='hook.bolt-'+e+'.event' && x.value===e));
  const notebook=entries.findLast(e=>e.key==='bolt.notebook')?.value;
  if(new Set(entries.map(k=>k.scope)).size!==1 || entries.some(e=>e.key.endsWith('.enabled')&&/^(0|no|false|off)$/i.test(e.value)) ||
      new Set(entries.map(k=>k.key)).size!==entries.length || cmd.length!==active.length ||
      cmd.some(e=>!active.includes(e)))return 'review';
  if(cmd.length===4) return 'stamp';
  if(cmd.length===1 && cmd[0]===events[0] && /^(true|yes|on|1)$/i.test(notebook))return 'verify';
  return 'review';
}
async function inspect(ctx) {
  const version=(await ctx.run(['--version'])).out;
  const v=version.match(/^git version (\d+)\.(\d+)/);
  const native=!!v && (+v[1]>2||(+v[1]===2 && +v[2]>=54)) &&
    (await ctx.run(['hook','list','-h'],[0,1,129]).then(r=>(r.out+r.err).includes('git hook list')));
  const entries=await config(ctx),active=[];
  if(native && entries.length) {
    for(const e of events){
      const r=await ctx.run(['hook','list','--show-scope',e],[0,1]);
      if(r.out.split(/\r?\n/).some(l=>l.split(/\s+/).at(-1)==='bolt-'+e))active.push(e);
    }
  }
  const signing=await ctx.run(['config','--bool','--get','commit.gpgSign'],[0,1]);
  const shallow=(await ctx.run(['rev-parse','--is-shallow-repository'])).out==='true';
  const partial=(await ctx.run(['config','--name-only','--get-regexp','^(extensions\\.partialclone|remote\\..*\\.(promisor|partialclonefilter))$'],[0,1])).code===0;
  const scopes=[...new Set(entries.map(x=>x.scope))];
  return {version,native,mode:classify(entries,active),scopes,active,shallow,partial,
    signing:signing.out==='true',head:await head(ctx)};
}
async function check(ctx,cli,id) {
  if(!id)return 'empty';
  if(!oid.test(id))throw Error('Invalid commit ID.');
  if(id.length===64 && /^git-bolt 1\.[01]\./.test(cli.version) && cli.family==='legacy')throw Error('This CLI predates SHA-256 repository support.');
  const r=await cli.call(['check',id,'--strict','--no-shallow','--json'],verificationExits);
  checkFinding(r.code,cli.version);
  if(/^git-bolt [12]\./.test(cli.version)){
    // Older releases ignore v3 links. Never label those commits as unstamped.
    const header=(await ctx.run(['cat-file','commit',id])).out.split('\n\n',1)[0];
    if(/^bolt-links blake3-v3 /m.test(header))
      throw Error('This commit carries v3 links. Use Git Bolt 3.x or 4.x to check it. Existing hooks were left unchanged.');
  }
  return validateCheck(r.code,r.out,id,cli.version);
}
async function current(ctx,cli) {
  const state=await inspect(ctx);
  if(state.shallow || state.partial)throw Error('A full checkout is required for a strict history result.');
  const status=await check(ctx,cli,state.head);
  if(state.head!==await head(ctx)) throw Error('HEAD moved during verification. Run the check again.');
  return {...state,status};
}
function receiptFile(ctx) {
  return path.join(dataDir(),'receipts',hash(ctx.root)+'.json');
}
async function receipt(ctx) {
  const p=receiptFile(ctx);
  if(!await exists(p))return null;
  const st=await fs.lstat(p);
  if(!st.isFile() || st.size>65536)throw Error('Review the local setup record.');
  const data=JSON.parse(await fs.readFile(p,'utf8'));
  if(data.schema!==1 || data.root!==ctx.root || !['stamp','verify'].includes(data.mode) || !/^[a-f0-9]{64}$/.test(data.digest) || !path.isAbsolute(data.bolt))
    throw Error('Unexpected local setup record.');
  return data;
}
module.exports={events,oid,environment,binaries,inside,gitRoot,probe,parseConfig,config,head,inspect,check,current,receiptFile,receipt};
