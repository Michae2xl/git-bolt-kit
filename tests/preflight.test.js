'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {fixture,one,two,git}=require('./fixture');
const {beforeCommit,validate}=require('../editor/preflight');
const {enable,disable}=require('../editor/setup');
const {receipt}=require('../editor/core');
const dev=process.env.BOLT_JSON;

test('preflight works without an installed CLI and does not install anything',{skip:!git||!two},async t=>{
  const {ctx,cfg}=await fixture(t,two);
  const before=await fs.readFile(cfg);
  const text=await beforeCommit(ctx,null);
  assert.match(text,/Install a verified release/);
  assert.deepEqual(await fs.readFile(cfg),before);assert.equal(await receipt(ctx),null);
});

test('legacy CLI uses Git settings without probing unsupported commands',{skip:!git||!one},async t=>{
  const {ctx,cli}=await fixture(t,one);
  assert.equal(cli.onboardingJson,false);
  const text=await beforeCommit(ctx,{...cli,call(){assert.fail('Unexpected CLI request');}});
  assert.match(text,/Git settings only/);
});

test('versioned CLI and existing Git configuration agree before and after a real opt-in',{skip:!git||!dev},async t=>{
  const {ctx,cli,cfg,commit}=await fixture(t,dev);
  assert.equal(cli.onboardingJson,true);
  const saved=await fs.readFile(cfg);
  let text=await beforeCommit(ctx,cli);
  assert.match(text,/CLI diagnostics v1 · Notebook off/);
  assert.match(text,/Before your first commit/);
  assert.deepEqual(await fs.readFile(cfg),saved);
  await enable(ctx,cli,'stamp');
  const config=await fs.readFile(cfg);
  text=await beforeCommit(ctx,cli);
  assert.match(text,/CLI diagnostics v1 · Notebook on/);
  assert.match(text,/Hook settings: stamp · local/);
  assert.match(text,/Stamping is configured/);
  const sha=await commit('held locally');
  text=await beforeCommit(ctx,cli);
  assert.match(text,/Before your next commit/);assert.ok(!text.includes(sha));
  assert.deepEqual(await fs.readFile(cfg),config);
  await disable(ctx);assert.deepEqual(await fs.readFile(cfg),saved);
});

test('versioned doctor failures produce a redacted review message',{skip:!git||!dev},async t=>{
  const {ctx,cli,cfg}=await fixture(t,dev);
  await ctx.run(['config','bolt.missing','private-invalid-value']);
  const saved=await fs.readFile(cfg);
  const text=await beforeCommit(ctx,cli);
  assert.match(text,/policy.missing/);assert.doesNotMatch(text,/private-invalid-value/);
  assert.match(text,/Review local diagnostics/);
  assert.doesNotMatch(text,/Enable Commit Stamping/);
  assert.deepEqual(await fs.readFile(cfg),saved);
});

test('refuse future schemas, malformed reports and contradictory diagnosis exits',()=>{
  const s={command:'status',schema_version:1,native_hooks:true,hook_mode:'off',scope:null,
    repository:{notebook:false,head:'unborn',object_format:'sha1',shallow:false}};
  const d={command:'doctor',schema_version:1,ok:true,checks:[{code:'hooks.off',level:'INFO'}]};
  const state={native:true,mode:'off',scopes:[],head:null,shallow:false};
  const response=(obj,code=0)=>({code,out:JSON.stringify(obj)});
  const check=(a,b)=>validate(a,b,state);
  assert.equal(check(response(s),response(d)).review,false);
  assert.equal(check(response({...s,hook_mode:'stamp',scope:'global'}),response(d)).review,true);
  assert.throws(()=>check(response({...s,schema_version:2}),response(d)));
  assert.throws(()=>check(response(s),response(d,1)));
  assert.throws(()=>check(response(s),response({...d,checks:[]})));
  assert.throws(()=>check(response(s),response({...d,checks:[{code:'policy',level:'FAIL'}]})));
  assert.throws(()=>check({out:'broken',code:0},response(d)));
});

test('an unhealthy CLI cannot write hooks or leave a setup record',{skip:!git||!dev},async t=>{
  const {ctx,cli,cfg}=await fixture(t,dev);
  await ctx.run(['config','bolt.missing','invalid']);
  const saved=await fs.readFile(cfg);
  await assert.rejects(enable(ctx,cli,'stamp'),/diagnostics/);
  assert.deepEqual(await fs.readFile(cfg),saved);
  assert.equal(await receipt(ctx),null);
});

test('unknown JSON never falls back to installation through the legacy path',{skip:!git||!two},async t=>{
  const {ctx,cli,cfg}=await fixture(t,two);
  const saved=await fs.readFile(cfg);
  const bad={...cli,onboardingJson:true,async call(){return {code:0,out:'{"schema_version":2}'};}};
  await assert.rejects(enable(ctx,bad,'stamp'),/Unsupported/);
  assert.deepEqual(await fs.readFile(cfg),saved);
  assert.equal(await receipt(ctx),null);
});
