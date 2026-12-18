'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {fixture,git,two}=require('./fixture');
const {enable,disable}=require('../editor/setup');
const {check,head,probe,receipt}=require('../editor/core');
const {validateCheck}=require('../editor/trial');
const {beforeCommit}=require('../editor/preflight');
const {verifyRepository}=require('../editor/verify');
const three=process.env.BOLT_3;
for(const fmt of ['sha1','sha256'])test('3.0 first commit and rollback in '+fmt,{skip:!git||!three},async t=>{
  const {ctx,cli,commit,cfg}=await fixture(t,three,fmt);
  const saved=await fs.readFile(cfg);
  assert.match(cli.version,/^git-bolt 3\./);
  assert.match(await beforeCommit(ctx,cli),/CLI diagnostics v1/);
  await enable(ctx,cli,'stamp');
  const first=await commit('first');
  assert.equal(await check(ctx,cli,first),'verified');
  const second=await commit('second');
  assert.equal(await check(ctx,cli,second),'verified');
  assert.match((await ctx.run(['cat-file','commit',second])).out,/^bolt-links blake3-v3 /m);
  assert.match(await verifyRepository(ctx,cli),/Local scan complete · 2 commits/);
  await disable(ctx);
  assert.equal(await receipt(ctx),null);
  assert.deepEqual(await fs.readFile(cfg),saved);
});
test('3.0 verifies 2.0 stamps and an older client refuses v3 links',{skip:!git||!two||!three},async t=>{
  const {ctx,cli,commit,cfg}=await fixture(t,two);
  const saved=await fs.readFile(cfg);
  await enable(ctx,cli,'stamp');
  const previous=await commit('earlier version');
  const updated=await probe(ctx,three);
  assert.equal(await check(ctx,updated,previous),'verified');
  const oldReceipt=await receipt(ctx);
  assert.equal(oldReceipt.bolt,cli.bolt);
  await disable(ctx);
  await enable(ctx,updated,'stamp');
  const current=await commit('new version');
  assert.equal(await check(ctx,updated,current),'verified');
  await assert.rejects(check(ctx,cli,current),/Use Git Bolt 3.x/);
  await disable(ctx);
  assert.deepEqual(await fs.readFile(cfg),saved);
});
test('copied, partial or inconsistent v3 links cannot pass as absent or verified',()=>{
  const head='2'.repeat(40);
  for(const status of ['verified','absent'])for(const state of ['copied','partial','verified','other']){
    const raw=JSON.stringify({profile:'git-bolt-blake3-v1',commit_sha1:head,blake3:'1'.repeat(64),
      ancestry:{kind:'complete_to_roots'},status,v3:{profile:'git-bolt-blake3-v3',status:state,verified:false}});
    assert.throws(()=>validateCheck(status==='verified'?0:1,raw,head),/v3/);
  }
});
for(const [version,bin] of [['3.0',three],['4.0',process.env.BOLT_4]])test(
  'a real rebase with '+version+' stamping verifies the rewritten tip',{skip:!git||!bin},async t=>{
  const {ctx,cli,repo,commit}=await fixture(t,bin);
  await commit('base');
  await ctx.run(['switch','-c','feature']);
  await fs.writeFile(path.join(repo,'feature'),'feature\n');
  await ctx.run(['add','feature']);
  await enable(ctx,cli,'stamp');
  const old=await commit('feature');
  await ctx.run(['switch','main']);
  await fs.writeFile(path.join(repo,'main'),'main\n');
  await ctx.run(['add','main']);
  const base=await commit('main');
  await ctx.run(['switch','feature']);
  await ctx.run(['rebase','main']);
  const tip=await head(ctx);
  assert.notEqual(tip,old);
  assert.equal((await ctx.run(['rev-parse','HEAD^'])).out,base);
  assert.equal(await check(ctx,cli,tip),'verified');
  await disable(ctx);
});
test('a copied 3.0 record on a different parent requires review',{skip:!git||!three},async t=>{
  const {ctx,cli,repo,commit}=await fixture(t,three);
  const base=await commit('first');
  await enable(ctx,cli,'stamp');
  const old=await commit('second');
  await disable(ctx);
  const options={cwd:repo,env:ctx.env,encoding:'utf8'};
  const raw=execFileSync(ctx.git,['cat-file','commit',old],options);
  const input=raw.replace('parent '+base,'parent '+old);
  const id=execFileSync(ctx.git,['hash-object','-t','commit','-w','--stdin'],{...options,input}).trim();
  const report=await cli.call(['check',id,'--strict','--no-shallow','--json'],[1]);
  assert.equal(JSON.parse(report.out).v3.status,'copied');
  await assert.rejects(check(ctx,cli,id),/copied v3 links/);
  assert.equal(await head(ctx),old);
});
