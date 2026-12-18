'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {capabilities,validateCheck,cleanEnvironment}=require('../editor/trial');
const legacy='git bolt enable [--global | --local]\ngit bolt check [<rev>] [--strict] [--json]';
const next='git bolt enable [options]\ngit bolt verify [pins|tag|history]\ngit bolt scan [options]';
const help='usage: git bolt enable [--global | --local] [--stamp-commits]';
test('legacy release uses automatic stamping',()=>{
  assert.equal(capabilities('git-bolt 1.1.0+532ec3944b8898349c7679cbe1d1f46b32d3e4a0',legacy),'legacy');
});
test('development metadata does not hide explicit stamping',()=>{
  assert.equal(capabilities('git-bolt 1.3.0+dev',next,help),'explicit');
  assert.equal(capabilities('git-bolt 2.0.0',next,help),'explicit');
});
test('unknown and ambiguous builds stop before setup',()=>{
  for (const args of [['git-bolt 1.3.0+dev',legacy],['other 1.1.0',legacy],
    ['git-bolt 2.0.0',next,'--local'],['git-bolt 1.3.0',next,''],['git-bolt 1.0.0','']])
    assert.equal(capabilities(...args),'unknown');
});
const head='1'.repeat(40);
function json(status,extra={}) {
  return JSON.stringify({profile:'git-bolt-blake3-v1',commit_sha1:head,
    ancestry:{kind:'complete_to_roots'},status,blake3:'a'.repeat(64),...extra});
}
test('strict result must belong to final HEAD',()=>{
  assert.equal(validateCheck(0,json('verified'),head),'verified');
  assert.equal(validateCheck(1,json('absent'),head),'absent');
  assert.throws(()=>validateCheck(0,json('verified'),'2'.repeat(40)));
});
test('a mismatch, partial result or invalid response never counts as a missing stamp',()=>{
  for (const [code,s] of [[1,json('digest_mismatch')],[2,json('absent')],[1,''],
      [0,json('verified',{ancestry:{kind:'shallow_boundary'}})],[0,json('verified',{blake3:''})],
      [0,json('absent')],[1,json('verified')]]) assert.throws(()=>validateCheck(code,s,head));
});
test('the child environment omits the actual workspace, agents and tokens',()=>{
  const env=cleanEnvironment('/temporary/example','/usr/bin/git');
  assert.equal(env.HOME,'/temporary/example');
  assert.equal(env.GIT_CONFIG_NOSYSTEM,'1');
  assert.equal(env.GIT_ALLOW_PROTOCOL,'file');
  for (const k of ['GIT_DIR','GIT_WORK_TREE','GIT_CONFIG_COUNT','GIT_SSH_COMMAND',
    'NODE_OPTIONS','GITHUB_TOKEN','GH_TOKEN','SSH_AUTH_SOCK','GIT_BOLT_SKIP_HOOK'])
    assert.ok(!(k in env));
});

const rel=require('../editor/release');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
test('installer permits only approved HTTPS locations and detects unsupported platforms',()=>{
  assert.equal(rel.permitted(rel.release('linux-x64').url),true);
  for(const u of ['https://github.com.example.net/x','https://github.com@evil.com/','http://github.com/x','https://github.com:999/x'])
    assert.equal(rel.permitted(u),false);
  assert.throws(()=>rel.release('unknown'));
});
test('installer verifies before writing, does not clobber other files and supports repeat install',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bolt-check-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'bin','git-bolt'),b=Buffer.from('test-payload'),sha=rel.hash(b);
  await assert.rejects(rel.putVerified(Buffer.from('bad'),sha,file),/mismatch/);
  assert.equal(await rel.exists(file),false);
  assert.equal(await rel.putVerified(b,sha,file),file);
  assert.equal(await rel.putVerified(b,sha,file),file);
  await fs.writeFile(file,'changed');
  await assert.rejects(rel.putVerified(b,sha,file),/left intact/);
  assert.equal(await fs.readFile(file,'utf8'),'changed');
});
test('SHA-256 object IDs must match the correct output field',()=>{
  const id='e'.repeat(64);
  assert.equal(validateCheck(0,json('verified',{commit_sha256:id}),id),'verified');
  assert.throws(()=>validateCheck(0,json('verified'),id));
});
