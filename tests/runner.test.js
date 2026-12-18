'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {fixture,git,two}=require('./fixture');
const {gitRoot,probe}=require('../editor/core');
const {enable}=require('../editor/setup');
const {verifyRange,main}=require('../action');

for(const [version,exe] of [['2.0',two],['3.0',process.env.BOLT_3],['4.0',process.env.BOLT_4]])test(
  version+' full, mismatched and shallow Git histories on disk',{skip:!git||!exe},async t=>{
  const {ctx,cli,bin,commit,dir,repo}=await fixture(t,exe);
  const base=await commit('base'),plain=await commit('plain');
  await enable(ctx,cli,'stamp');
  const tip=await commit('stamped');
  const runner=path.join(dir,'runner');
  await fs.mkdir(runner);
  const outputs={};
  for(const kind of ['mixed','shallow','mismatch']){
    const root=path.join(dir,kind);
    const shallow=kind==='shallow'?['--depth=1']:[];
    await ctx.run(['clone','-q',...shallow,pathToFileURL(repo).href,root]);
    const clone=await gitRoot(root,git),bolt=await probe(clone,bin);
    let head=tip;
    if(kind==='mismatch'){
      // Corrupt one digest in a synthetic commit in a disposable clone only.
      const raw=execFileSync(git,['cat-file','commit',tip],{cwd:root,env:clone.env,encoding:'utf8'});
      const bad=raw.replace(/^(bolt-tree blake3 [a-f0-9]+ |bolt-links blake3-v3 sha1 t=[a-f0-9]+:)([a-f0-9])/m,
        (_,prefix,nibble)=>prefix+(nibble==='0'?'1':'0'));
      assert.notEqual(bad,raw);
      head=execFileSync(git,['hash-object','-t','commit','-w','--stdin'],
        {cwd:root,env:clone.env,input:bad,encoding:'utf8'}).trim();
      await clone.run(['update-ref','HEAD',head,tip]);
    }
    const range=()=>verifyRange(clone,bolt,base,head,'report');
    if(kind==='mixed'){
      const result=await range();
      assert.deepEqual(result,{mode:'report',checked:2,verified:1,absent:1,commits:[{id:plain.slice(0,12),status:'absent'},{id:tip.slice(0,12),status:'verified'}],pass:true});
      assert.equal((await verifyRange(clone,bolt,base,head,'strict')).pass,false);
    } else {
      const reason=kind==='shallow'?/full checkout/:/digest mismatch/;
      const profile=async()=>fs.readdir(clone.env.HOME,{recursive:true});
      const before=await profile();
      await assert.rejects(range,reason);
      assert.deepEqual(await profile(),before,'read-only checks must not create local evidence');
      if(process.env.BOLT_LIVE_ACTION==='1'){
        // Use the actual action installer, runner environment and Linux Git.
        await assert.rejects(main({INPUT_BASE:base,INPUT_HEAD:head,INPUT_CHECKOUT:'.',
          INPUT_MODE:'report',GITHUB_WORKSPACE:root,RUNNER_TEMP:runner}),reason);
        assert.deepEqual(await fs.readdir(runner),[]);
      }
    }
    outputs[kind]=head;
  }
  assert.equal(outputs.shallow,tip);
  assert.notEqual(outputs.mismatch,tip);
});
