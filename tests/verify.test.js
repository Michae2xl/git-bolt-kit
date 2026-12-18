'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {fixture,git,two:older,one}=require('./fixture');
const core=require('../editor/core');
const {beforeCommit}=require('../editor/preflight');
const {verifyRepository,verifyPins}=require('../editor/verify');
const two=older||process.env.BOLT_3;
const real={skip:!git||!two};

test('Git 2.54+ also needs the native config-hook capability',async()=>{
  for(const [version,available,expected] of [['2.53.0',true,false],['2.54.0',true,true],['2.55.2',true,true],
    ['2.54.1',false,false],['2.56.1.windows.1',true,true],['unknown',true,false]]){
    const run=async args=>{
      const out=args[0]==='--version'?'git version '+version:args[0]==='hook'&&available?'usage: git hook list':'';
      return {out,err:'',code:args[0]==='rev-parse'||args[0]==='config'?1:0};
    };
    assert.equal((await core.inspect({run})).native,expected,version);
  }
});
test('the upstream JSON warning survives an event removal in the editor',{skip:!git||!process.env.BOLT_JSON},async t=>{
  const {ctx,cli,cfg}=await fixture(t,process.env.BOLT_JSON);
  await cli.call(['enable','--local']);
  assert.match(await beforeCommit(ctx,cli),/Hook settings: verify · local/);
  await ctx.run(['config','--unset','hook.bolt-reference-transaction.event']);
  const before=await fs.readFile(cfg);
  const report=await beforeCommit(ctx,cli);
  assert.match(report,/hooks\.review/);
  assert.doesNotMatch(report,/Enable Commit Stamping Here/);
  assert.deepEqual(await fs.readFile(cfg),before);
});
test('a plain first commit can be inspected with no writes, hooks or remote lookups',real,async t=>{
  const {ctx,cli,cfg,commit,repo,home}=await fixture(t,two);
  await assert.rejects(verifyRepository(ctx,cli),/first commit/);
  const id=await commit('plain');
  await fs.mkdir(path.join(repo,'.bolt'));
  await fs.writeFile(path.join(repo,'.bolt/pins.lock'),'not a valid lockfile\n');
  const before=await fs.readFile(cfg),profile=await fs.readdir(home,{recursive:true});
  const report=await verifyRepository(ctx,cli);
  assert.match(report,/Local scan complete · 1 commits?/);
  assert.match(report,/No previous Notebook entries matched/);
  assert.match(report,/Workflow pins not checked · .bolt\/pins.lock/);
  assert.equal(await core.head(ctx),id);
  assert.deepEqual(await fs.readFile(cfg),before);
  assert.deepEqual(await fs.readdir(home,{recursive:true}),profile);
  assert.equal(await core.receipt(ctx),null);
});
for(const [version,bin] of [['2.0',two],['4.0',process.env.BOLT_4]])test(
  version+' empty pin list never claims workflow coverage',{skip:!git||!bin},async t=>{
  const {ctx,cli,repo,commit}=await fixture(t,bin);
  await commit('plain');
  const lock=path.join(repo,'.bolt','pins.lock'), workflows=path.join(repo,'.github','workflows');
  await fs.mkdir(path.dirname(lock));
  await fs.writeFile(lock,'# git-bolt-pins-v2\n');
  await fs.mkdir(workflows,{recursive:true});
  await fs.writeFile(path.join(workflows,'check.yml'),'name: Example\non: push\njobs:\n  local:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n');
  const report=await verifyPins(ctx,cli);
  assert.match(report,/No workflow pins verified/);
  assert.match(report,/1 file scanned · 0 pins verified · 0 skipped · 0 remote commits/);
  assert.equal(await fs.readFile(lock,'utf8'),'# git-bolt-pins-v2\n');
});
test('local verification rejects missing context, an unexpected result, or a moving HEAD',real,async t=>{
  const {ctx,cli,commit,bin}=await fixture(t,two);
  await commit('before');
  await assert.rejects(verifyPins(ctx,cli),/No network request/);
  const fake=call=>verifyRepository(ctx,{...cli,call});
  await assert.rejects(fake(async()=>({code:2,out:'private'})),/digest mismatch/);
  await assert.rejects(fake(async()=>({code:0,out:'unknown'})),/Unexpected/);
  await assert.rejects(fake(async(args,allowed)=>{
    assert.deepEqual(args,['verify','--read-only','--no-shallow','--skip-pins']);
    const result=await cli.call(args,allowed);await commit('after');return result;
  }),/HEAD moved/);
  await fs.appendFile(bin,'changed');
  await assert.rejects(verifyRepository(ctx,cli),/executable changed/);
});
test('legacy CLI never runs the new checks',{skip:!git||!one},async t=>{
  const {ctx,cli}=await fixture(t,one);
  for(const run of [verifyRepository,verifyPins])await assert.rejects(run(ctx,cli),/2.x/);
});
test('local scan rejects a symlinked pin folder',{skip:!git||!two||process.platform==='win32'},async t=>{
  const {ctx,cli,repo,home,commit}=await fixture(t,two);
  await commit('before');
  await fs.symlink(home,path.join(repo,'.bolt'));
  for(const run of [verifyRepository,verifyPins])await assert.rejects(run(ctx,cli),/Review the .bolt directory/);
});
