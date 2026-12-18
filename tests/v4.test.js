'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {fixture,git}=require('./fixture');
const {beforeCommit}=require('../editor/preflight');
const {enable,disable}=require('../editor/setup');
const {check,probe,receipt}=require('../editor/core');
const {verifyRepository}=require('../editor/verify');
const {publicFinding}=require('../editor/trial');
const {verifyRange}=require('../action');
const three=process.env.BOLT_3,four=process.env.BOLT_4;
const real={skip:!git||!four};

for(const fmt of ['sha1','sha256'])test('4.0 and 3.0 read each other’s v3 links in '+fmt,
  {skip:!git||!three||!four},async t=>{
    const {ctx,cli,commit,cfg}=await fixture(t,four,fmt);
    const previous=await probe(ctx,three),saved=await fs.readFile(cfg);
    assert.match(cli.version,/^git-bolt 4\./);
    assert.match(previous.version,/^git-bolt 3\./);
    assert.equal(cli.onboardingJson,true);
    assert.match(await beforeCommit(ctx,cli),/Confirm the target accepts v3 links/);
    await enable(ctx,cli,'stamp');
    const first=await commit('4.0 root');
    assert.equal(await check(ctx,previous,first),'verified');
    await disable(ctx);
    await enable(ctx,previous,'stamp');
    const second=await commit('3.0 parent');
    assert.equal(await check(ctx,cli,second),'verified');
    await disable(ctx);
    await enable(ctx,cli,'stamp');
    const tip=await commit('4.0 tip');
    assert.match((await ctx.run(['cat-file','commit',tip])).out,/^bolt-links blake3-v3 /m);
    for(const client of [previous,cli])assert.equal(await check(ctx,client,tip),'verified');
    assert.match(await verifyRepository(ctx,cli),/Local scan complete · 3 commits/);
    await disable(ctx);
    assert.equal(await receipt(ctx),null);
    assert.deepEqual(await fs.readFile(cfg),saved);
  });

test('4.0 doctor detects a damaged Notebook and leaves repairs to the user',real,async t=>{
  const {ctx,cli,commit,cfg,home}=await fixture(t,four);
  const notebook=path.join(home,'test-notebook');
  ctx.env.GIT_BOLT_NOTEBOOK=notebook;
  await commit('plain');
  await cli.call(['verify','--no-shallow','--skip-pins']);
  const names=await fs.readdir(notebook);
  const shard=names.find(n=>n.endsWith('.tsv'));
  assert.ok(shard);
  const file=path.join(notebook,shard);
  await fs.appendFile(file,'invalid-private-fixture\n');
  const damaged=await fs.readFile(file),saved=await fs.readFile(cfg);
  const calls=[];
  const reviewed={...cli,call(args,ok){calls.push(args);return cli.call(args,ok);}};
  const text=await beforeCommit(ctx,reviewed);
  assert.match(text,/notebook\.integrity/);
  assert.match(text,/notebook\.repair_hint/);
  assert.doesNotMatch(text,/invalid-private-fixture|test-notebook|Enable Commit Stamping/);
  await assert.rejects(enable(ctx,reviewed,'stamp'),/diagnostics/);
  await assert.rejects(verifyRepository(ctx,reviewed),e=>e.boltExit===3 && /damaged/.test(publicFinding(e)));
  assert.equal(calls.flat().some(s=>s==='--repair'||s==='--set-aside-conflicts'),false);
  assert.deepEqual(await fs.readdir(notebook),names);
  assert.deepEqual(await fs.readFile(file),damaged);
  assert.deepEqual(await fs.readFile(cfg),saved);
  assert.equal(await receipt(ctx),null);
});

test('4.0 doctor with extra options still blocks invalid policy before setup',real,async t=>{
  const {ctx,cli,cfg}=await fixture(t,four);
  await ctx.run(['config','bolt.missing','invalid-private-fixture']);
  const saved=await fs.readFile(cfg);
  assert.match(await beforeCommit(ctx,cli),/policy\.missing/);
  await assert.rejects(enable(ctx,cli,'stamp'),/diagnostics/);
  assert.deepEqual(await fs.readFile(cfg),saved);
});

test('4.0 report mode stops on every integrity finding even with absent JSON',real,async t=>{
  const {ctx,cli,commit}=await fixture(t,four);
  const base=await commit('base'),tip=await commit('plain');
  const absent=await cli.call(['check',tip,'--strict','--no-shallow','--json'],[1]);
  const partial=JSON.parse(absent.out);
  delete partial.v3;
  await assert.rejects(check(ctx,{...cli,async call(){return {code:1,out:JSON.stringify(partial)};}},tip),/Missing v3/);
  for(const [code,reason] of [[2,/digest mismatch/],[3,/damaged/],[4,/proof of a hash collision/]]){
    // Synthetic exit classifications only. No collision data or raw diagnostics.
    const mock={...cli,async call(){return {code,out:absent.out,err:'private diagnostic'};}};
    const correct=e=>e.boltExit===code && reason.test(publicFinding(e)) && !e.message.includes('private');
    await assert.rejects(check(ctx,mock,tip),correct);
    await assert.rejects(verifyRange(ctx,mock,base,tip,'report'),correct);
    await assert.rejects(verifyRepository(ctx,mock),correct);
    if(code===4)await assert.rejects(check(ctx,{...mock,version:'git-bolt 3.0.1'},tip),/Unexpected verification exit/);
  }
  assert.equal(publicFinding(Error('digest mismatch: private diagnostic')),undefined);
});
