'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs/promises');
const {fixture,one,two,git}=require('./fixture');
const {verifyRange,validate,output}=require('../action');
const {enable}=require('../editor/setup');
test('action accepts only immutable IDs and explicit supported policies',()=>{
  const a='a'.repeat(40),b='b'.repeat(40);
  for(const [x,y,m] of [[a,a,'strict'],[a,'HEAD','strict'],['',b,'report'],[a,b,'allow'],[a,'a'.repeat(64),'strict']])
    assert.throws(()=>validate(x,y,m));
  assert.doesNotThrow(()=>validate(a,b,'strict'));
});
for(const [name,file] of [['legacy',one],['stable 1.3',process.env.BOLT_STABLE],['explicit',two]]) test(name+' CI checks the full new range, not just the tip',{skip:!file||!git},async t=>{
  const {ctx,cli,commit,dir}=await fixture(t,file);
  const base=await commit('base'),absent=await commit('absent');
  await enable(ctx,cli,'stamp');
  const tip=await commit('verified');
  const report=await verifyRange(ctx,cli,base,tip,'report');
  assert.deepEqual(report,{mode:'report',checked:2,verified:1,absent:1,commits:[{id:absent.slice(0,12),status:'absent'},{id:tip.slice(0,12),status:'verified'}],pass:true});
  assert.equal((await verifyRange(ctx,cli,base,tip,'strict')).pass,false);
  assert.equal((await verifyRange(ctx,cli,absent,tip,'strict')).pass,true);
  await assert.rejects(verifyRange(ctx,cli,base,absent,'report'),/PR head/);
  const env={GITHUB_OUTPUT:path.join(dir,'out'),GITHUB_STEP_SUMMARY:path.join(dir,'summary')};
  await output(report,env);
  assert.equal(await fs.readFile(env.GITHUB_OUTPUT,'utf8'),'checked=2\nverified=1\nabsent=1\n');
  assert.match(await fs.readFile(env.GITHUB_STEP_SUMMARY,'utf8'),/--stamp-commits/);
});
test('report blocks a mismatch, unparseable output, a shallow checkout and an oversized range',{skip:!git||!one},async t=>{
  const {ctx,cli,commit}=await fixture(t);
  const a=await commit('base'),b=await commit('head');
  for(const [code,out] of [[2,''],[1,'invalid']]){
    const fake={...cli,call:async()=>({code,out})};
    await assert.rejects(verifyRange(ctx,fake,a,b,'report'),/mismatch|JSON/);
  }
  const run=ctx.run;
  ctx.run=(args,ok)=>args.includes('--is-shallow-repository')?{out:'true'}:run(args,ok);
  await assert.rejects(verifyRange(ctx,cli,a,b,'report'),/full checkout/);
  ctx.run=(args,ok)=>args.includes('rev-list')?{out:Array(101).fill(b).join('\n')}:run(args,ok);
  await assert.rejects(verifyRange(ctx,cli,a,b,'report'),/oversized/);
});
test('action entry point uses a pinned fixture, isolates the download and writes bounded outputs',
  {skip:!git||!two},async t=>{
    const {ctx,cli,repo,dir,bin,commit}=await fixture(t,two);
    const base=await commit('base');
    await enable(ctx,cli,'stamp');const head=await commit('signed-off sample');
    const temp=path.join(dir,'runner');await fs.mkdir(temp);
    const {createRequire}=require('node:module'),vm=require('node:vm');
    const file=path.resolve(__dirname,'../action/index.js'),local=createRequire(file),mod={exports:{}};
    const actual=local('./lib/core'),real=local('./lib/release'),https=require('node:https');
    const {Readable}=require('node:stream'),{EventEmitter}=require('node:events');
    const orig=https.get,assets=local('./lib/releases.json').assets;
    const pin=assets[process.platform+'-'+process.arch];
    if(!pin){t.skip('unsupported local fixture platform');return;}
    const digest=pin.sha256,source=await fs.readFile(bin);
    t.after(()=>{pin.sha256=digest;https.get=orig;});
    pin.sha256=real.hash(source);
    let downloads=0;
    https.get=(url,options,cb)=>{
      downloads++;
      assert.equal(url,real.release().url);
      const stream=Readable.from([source]);stream.statusCode=200;stream.headers={};
      process.nextTick(()=>cb(stream));return new EventEmitter();
    };
    const proc={platform:'linux',exitCode:0};
    const custom=x=>x==='./lib/core'?{...actual,gitRoot:(root,exe)=>{
      assert.equal(exe,'/usr/bin/git');return actual.gitRoot(root,git);
    }}:local(x);
    vm.runInNewContext(await fs.readFile(file,'utf8'),{module:mod,require:custom,process:proc,console});
    const env={INPUT_BASE:base,INPUT_HEAD:head,INPUT_CHECKOUT:'.',INPUT_MODE:'strict',
      GITHUB_WORKSPACE:repo,RUNNER_TEMP:temp,GITHUB_OUTPUT:path.join(dir,'action-out'),GITHUB_STEP_SUMMARY:path.join(dir,'action-md')};
    await ctx.run(['config','remote.origin.promisor','true']);
    await assert.rejects(mod.exports.main(env),/full checkout/);
    await ctx.run(['config','--unset','remote.origin.promisor']);
    const marker=path.join(repo,'.git','shallow');
    await fs.writeFile(marker,base+'\n');
    await assert.rejects(mod.exports.main(env),/full checkout/);
    await fs.unlink(marker);
    await assert.rejects(mod.exports.main({...env,INPUT_BASE:head,INPUT_HEAD:base}),/PR head/);
    assert.equal(downloads,0);
    assert.deepEqual(await fs.readdir(temp),[]);
    await mod.exports.main(env);
    assert.equal(downloads,1);
    assert.equal(proc.exitCode,0);assert.deepEqual(await fs.readdir(temp),[]);
    assert.equal(await fs.readFile(env.GITHUB_OUTPUT,'utf8'),'checked=1\nverified=1\nabsent=0\n');
    await assert.rejects(mod.exports.main({...env,INPUT_CHECKOUT:'../other'}),/Unknown checkout/);
});
