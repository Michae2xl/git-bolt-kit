'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {gitRoot,head,oid,inspect,probe,inside,check}=require('./lib/core');
const {release,install}=require('./lib/release');
const {publicFinding}=require('./lib/trial');
const maxCommits=100;
function validate(base,tip,mode) {
  if(!['report','strict'].includes(mode))throw Error('Select report or strict.');
  if(![base,tip].every(id=>typeof id==='string' && oid.test(id)) || base.length!==tip.length || base===tip)
    throw Error('Two distinct full commit IDs are required.');
}
async function rangeIds(ctx,base,tip,mode) {
  validate(base,tip,mode);
  const info=await inspect(ctx);
  if(info.shallow||info.partial)throw Error('Use a full checkout without object filters.');
  if(info.head!==tip)throw Error('The checkout does not match the requested PR head.');
  for(const id of [base,tip]){
    if((await ctx.run(['cat-file','-t',id])).out!=='commit' ||
       (await ctx.run(['rev-parse','--verify',id+'^{commit}'])).out!==id)
       throw Error('The requested object is not a commit.');
  }
  if((await ctx.run(['merge-base',base,tip],[0,1])).code!==0)throw Error('No shared history.');
  const log=await ctx.run(['rev-list','--reverse','--max-count='+(maxCommits+1),base+'..'+tip]);
  const ids=log.out.split(/\r?\n/).filter(Boolean);
  if(!ids.length || !ids.includes(tip) || ids.length>maxCommits || ids.some(id=>!oid.test(id)||id.length!==tip.length))
    throw Error('Invalid or oversized range. Review up to 100 new commits per run.');
  return ids;
}
async function verifyRange(ctx,cli,base,tip,mode) {
  return verifyCommits(ctx,cli,await rangeIds(ctx,base,tip,mode),tip,mode);
}
async function verifyCommits(ctx,cli,ids,tip,mode) {
  const report={mode,checked:0,verified:0,absent:0,commits:[]};
  for(const id of ids){
    const status=await check(ctx,cli,id);
    if(status!=='verified' && status!=='absent')throw Error('Unexpected check status.');
    report[status]++;report.checked++;
    report.commits.push({id:id.slice(0,12),status});
  }
  if(await head(ctx)!==tip)throw Error('The checkout moved while checking the range.');
  report.pass=mode==='report'||report.absent===0;
  return report;
}
async function output(report,env){
  let summary='## Git Bolt · '+report.mode+'\n\n'+report.verified+' of '+report.checked+
    ' new commits verified. '+report.absent+' missing stamp(s).\n';
  if(report.absent)summary+='\nFor future commits, check the installed CLI and local hooks. On a compatible 1.x build use '+
    '\x60git bolt enable --local\x60. On 2.x, 3.x or 4.x use '+
    '\x60git bolt enable --local --stamp-commits\x60. Confirm the ID and signing implications first. '+
    'Confirm CI supports v3 links before enabling 3.x or 4.x stamping. Existing commits need a separate maintainer decision.\n';
  // Only validated short IDs and fixed strings go into the job summary.
  summary+='\n<details><summary>Commit results ('+report.checked+')</summary>\n\n| Commit | Stamp |\n| --- | --- |\n';
  for(const {id,status} of report.commits)
    summary+='| \x60'+id+'\x60 | '+(status==='verified'?'Verified':'No stamp')+' |\n';
  summary+='\n</details>\n';
  if(env.GITHUB_STEP_SUMMARY)await fs.appendFile(env.GITHUB_STEP_SUMMARY,summary);
  if(env.GITHUB_OUTPUT)await fs.appendFile(env.GITHUB_OUTPUT,['checked','verified','absent'].map(k=>k+'='+report[k]+'\n').join(''));
  console.log('Git Bolt checked '+report.checked+' commits. '+report.verified+' verified, '+report.absent+' absent.');
}
async function main(env=process.env){
  const base=env.INPUT_BASE,tip=env.INPUT_HEAD,mode=env.INPUT_MODE??'report',location=env.INPUT_CHECKOUT??'candidate';
  validate(base,tip,mode);
  if(!['.','candidate'].includes(location))throw Error('Unknown checkout.');
  if(process.platform!=='linux')throw Error('This preview action targets Linux runners.');
  const workspace=await fs.realpath(env.GITHUB_WORKSPACE),temp=await fs.realpath(env.RUNNER_TEMP);
  const root=path.resolve(workspace,location);
  if(await fs.realpath(root)!==root || inside(root,temp) || !(await fs.lstat(path.join(root,'.git'))).isDirectory())
    throw Error('Use independent checkouts and a separate runner temp directory.');
  const ctx=await gitRoot(root,'/usr/bin/git');
  const dir=await fs.mkdtemp(path.join(temp,'bolt-action-'));
  try{
    // Isolate children from credentials, hooks, external Git settings and runner caches.
    Object.assign(ctx.env,{HOME:dir,XDG_CONFIG_HOME:dir,XDG_CACHE_HOME:dir,XDG_DATA_HOME:dir,
      GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',GIT_ALLOW_PROTOCOL:''});
    // An incomplete or oversized checkout must fail without any network request.
    const ids=await rangeIds(ctx,base,tip,mode);
    const pin=release(),binary=await install(undefined,dir);
    const cli=await probe(ctx,binary,pin.sha256);
    const report=await verifyCommits(ctx,cli,ids,tip,mode);
    await output(report,env);
    if(!report.pass){console.error('::error::Required stamp missing. See the job summary.');process.exitCode=1;}
  } finally {await fs.rm(dir,{recursive:true,force:true});}
}
if(require.main===module)main().catch(err=>{
  const message=publicFinding(err)??
    'Verification did not complete. Check the release checksum, CLI support, full history, immutable IDs and range size. See the action README.';
  console.error('::error::'+message);process.exitCode=1;
});
module.exports={verifyRange,validate,output,main};
