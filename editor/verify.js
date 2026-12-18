'use strict';
// Deliberately separate local history verification from networked pin checks.
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {head,inspect}=require('./core');
const {invoke,verificationExits,checkFinding}=require('./trial');
const {fileDigest}=require('./release');

async function workflowFiles(root){
  const dir=path.join(root,'.bolt');
  const stat=async file=>fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;});
  const parent=await stat(dir);
  if(!parent)return [];
  if(!parent.isDirectory())throw Error('Review the .bolt directory before verification.');
  const present=[];
  for(const name of ['policy','pins.lock']){
    const info=await stat(path.join(dir,name));
    if(!info)continue;
    if(!info.isFile())throw Error('Review the workflow policy and lockfile before verification.');
    present.push('.bolt/'+name);
  }
  return present;
}

async function requireVerification(cli){
  if(cli.family!=='explicit')throw Error('Select Git Bolt 2.x, 3.x or 4.x for repository and workflow verification.');
  if(await fileDigest(cli.bolt)!==cli.digest)throw Error('The selected executable changed. Review it before use.');
}

function checkExit(result,version){
  checkFinding(result.code,version);
  if(result.code!==0)throw Error('Verification did not complete. Review the repository and policy locally.');
}
const count=(n,noun)=>n+' '+noun+(n==='1'?'':'s');

async function verifyRepository(ctx,cli){
  await requireVerification(cli);
  const state=await inspect(ctx);
  if(!state.head)throw Error('Make a first commit before verifying repository history.');
  if(state.shallow||state.partial)throw Error('Use a full checkout to verify repository history.');
  const pins=await workflowFiles(ctx.root);
  const result=await cli.call(['verify','--read-only','--no-shallow','--skip-pins'],verificationExits);
  checkExit(result,cli.version);
  if(await head(ctx)!==state.head)throw Error('HEAD moved during verification. Run the check again.');
  const match=result.out.match(/^git-bolt verify: OK \((\d+) commit\(s\), (\d+) tree\(s\), (\d+) blob\(s\) \[\+(\d+) new, (\d+) matched\]; (\d+) anchored tag\(s\); pins skipped\)$/);
  if(!match)throw Error('Unexpected verification summary. Review the selected CLI version.');
  const [,commits,trees,blobs,fresh,matched,tags]=match;
  return [
    'Local scan complete · '+count(commits,'commit')+' · '+count(trees,'tree')+' · '+count(blobs,'blob'),
    'Notebook · '+matched+' matched · '+fresh+' previously unseen (not saved)',
    matched==='0'?'No previous Notebook entries matched. This scan establishes no historical baseline.':'Only previously observed objects can be compared.',
    'Anchored tags checked · '+tags+' · signer identity not checked',
    pins.length?'Workflow pins not checked · '+pins.join(', ')+' present. Use Verify Workflow Pins on GitHub.':
      'Workflow pins not configured · no local policy or lockfile.',
    'HEAD · '+state.head,
    'This scan does not require or validate individual commit stamps. Use Check Final HEAD for a stamp.'
  ].join('\n');
}

async function verifyPins(ctx,cli){
  await requireVerification(cli);
  if(!(await workflowFiles(ctx.root)).length)throw Error('No .bolt/policy or .bolt/pins.lock found. No network request was made.');
  // Only this explicitly confirmed command may contact a remote. Do not forward tokens.
  const env={...ctx.env,GIT_ALLOW_PROTOCOL:'https',GIT_BOLT_NO_NOTEBOOK:'1',GIT_CONFIG_GLOBAL:os.devNull,GIT_CONFIG_NOSYSTEM:'1'};
  const result=await invoke(cli.bolt,['verify','pins'],ctx.root,env,verificationExits);
  checkExit(result,cli.version);
  const match=result.out.split('\n').at(-1).match(/^git-bolt verify pins: (\d+) file\(s\) scanned, (\d+) pin\(s\) verified \((\d+) skipped unlisted, (\d+) unique remote commit\(s\) checked\)$/);
  if(!match)throw Error('Unexpected workflow summary. Review the selected CLI version.');
  const [,files,verified,skipped,remotes]=match;
  return [
    verified==='0'?'No workflow pins verified.':skipped==='0'?'Workflow check complete.':'Partial workflow coverage. Review unlisted references.',
    count(files,'file')+' scanned · '+count(verified,'pin')+' verified · '+skipped+' skipped · '+count(remotes,'remote commit'),
    'The policy and lockfile were left unchanged.'
  ].join('\n');
}
module.exports={verifyRepository,verifyPins};
