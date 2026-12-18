'use strict';
// User-initiated only. Do not infer permission from repository contents.
const core=require('./core');
const {verificationExits,checkFinding}=require('./trial');
const {fileDigest}=require('./release');
const modes=new Set(['off','verify','stamp','review']);
const levels=new Set(['PASS','WARN','FAIL','INFO','HINT']);
const heads=new Set(['plain','carrying','invalid','unavailable','unborn']);

function decode(response,command) {
  let data;
  try { data=JSON.parse(response.out); } catch { /* Use a generic message below. */ }
  if(data?.schema_version!==1 || data.command!==command)
    throw Error('Unsupported '+command+' report. Review the CLI before continuing.');
  return data;
}
function validate(status,doctor,state) {
  const s=decode(status,'status'),d=decode(doctor,'doctor'),r=s.repository;
  const invalid=()=>{throw Error('Inconsistent Git Bolt diagnostics. Review the repository and CLI.');};
  if(status.code!==0 || typeof s.native_hooks!=='boolean' || !modes.has(s.hook_mode) ||
     ![null,'local','global'].includes(s.scope) || !r || !heads.has(r.head) ||
     typeof r.shallow!=='boolean' || typeof r.notebook!=='boolean' || !['sha1','sha256'].includes(r.object_format))invalid();
  if(typeof d.ok!=='boolean' || doctor.code!==(d.ok?0:1) || !Array.isArray(d.checks) || !d.checks.length ||
     !d.checks.every(c=>typeof c?.code==='string' && /^[a-z][a-z0-9_.]{0,63}$/.test(c.code) && levels.has(c.level)) ||
     d.ok===d.checks.some(c=>c.level==='FAIL'))invalid();
  const mismatch=s.native_hooks!==state.native || s.hook_mode!==state.mode ||
    s.scope!==(state.scopes[0]||null) || state.scopes.length>1 ||
    r.shallow!==state.shallow || (r.head==='unborn')!==!state.head ||
    Boolean(state.head && r.object_format!==(state.head.length===64?'sha256':'sha1'));
  const warnings=d.checks.filter(c=>c.level==='WARN'||c.level==='FAIL'||c.level==='HINT').map(c=>c.code);
  return {blocked:mismatch || !d.ok || s.hook_mode==='review' || ['invalid','unavailable'].includes(r.head),
    notebook:r.notebook,warnings:[...new Set(warnings)],
    review:mismatch || !d.ok || warnings.length>0 || s.hook_mode==='review' ||
      ['invalid','unavailable'].includes(r.head) || (['stamp','verify'].includes(s.hook_mode) && !r.notebook)};
}

async function diagnosticsFor(ctx,cli,state) {
  if(!cli?.onboardingJson)return null;
  if(await fileDigest(cli.bolt)!==cli.digest)throw Error('The selected binary changed. Review it before use.');
  const status=await cli.call(['status','--json'],verificationExits);
  checkFinding(status.code,cli.version);
  const doctor=await cli.call(['doctor','--json'],verificationExits);
  checkFinding(doctor.code,cli.version);
  const diagnostics=validate(status,doctor,state);
  if(JSON.stringify(await core.inspect(ctx))!==JSON.stringify(state) || await fileDigest(cli.bolt)!==cli.digest)
    throw Error('Repository or executable changed. Run the review again.');
  return diagnostics;
}

async function beforeCommit(ctx,cli) {
  const state=await core.inspect(ctx);
  const diagnostics=await diagnosticsFor(ctx,cli,state);
  let next;
  if(!state.native)next='Use Git 2.54+ in this editor to run native hooks.';
  else if(state.shallow||state.partial)next='Use a full checkout before relying on strict history checks.';
  else if(diagnostics?.warnings.includes('notebook.repair_hint'))next='Review local diagnostics with git bolt doctor. Preserve the Notebook before considering a manual repair.';
  else if(state.mode==='review'||diagnostics?.review)next='Review local diagnostics and existing hooks before making changes.';
  else if(!cli)next='Install a verified release or select a trusted Git Bolt executable.';
  else if(state.mode==='stamp')next='Stamping is configured. Check the final HEAD after the commit.';
  else if(state.mode==='verify')next='Verification alone leaves new commits unstamped. Review the existing setup if this project requires stamps.';
  else next='To stamp the next commit, choose Enable Commit Stamping Here. Setup requires your confirmation.';
  return [
    state.head?'Before your next commit':'Before your first commit',
    ctx.root,
    state.version+' · '+(cli?.version||'Git Bolt not selected'),
    'Hook settings: '+state.mode+' · '+(state.scopes.join(', ')||'no scope'),
    diagnostics?'CLI diagnostics v1 · Notebook '+(diagnostics.notebook?'on':'off'):
      'Git settings only · Structured CLI diagnostics unavailable.',
    diagnostics?.warnings.length?'Review: '+diagnostics.warnings.join(', '):'',
    state.signing?'Signing is enabled. Stamping can require another signature.':'',
    /^git-bolt [34]\./.test(cli?.version||'')?'Confirm the target accepts v3 links before stamping. Git Bolt 2.x cannot verify them.':'',
    next,
    'No setup was changed. This report does not verify commits.'
  ].filter(Boolean).join('\n');
}
module.exports={beforeCommit,diagnosticsFor,validate};
