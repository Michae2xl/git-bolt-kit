'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {fixture,git}=require('./fixture');
const core=require('../editor/core'),setup=require('../editor/setup');
const {invoke}=require('../editor/trial');
const {beforeCommit}=require('../editor/preflight');
const four=process.env.BOLT_4,needed={skip:!four||!git};

for(const mode of ['verify','stamp'])test('4.0 '+mode+' keeps Git usable after rollback and CLI removal',needed,async t=>{
  const {ctx,cli,commit,cfg,bin}=await fixture(t,four);
  const initial=await fs.readFile(cfg);
  const info=await setup.enable(ctx,cli,mode);
  assert.equal(info.active.length,mode==='verify'?1:4);
  assert.equal(await core.check(ctx,cli,await commit('pilot')),mode==='verify'?'absent':'verified');
  await fs.unlink(bin);
  await setup.disable(ctx);
  assert.deepEqual(initial,await fs.readFile(cfg));
  assert.equal(await core.receipt(ctx),null);
  const after=await commit('removed');
  assert.equal(await core.check(ctx,await core.probe(ctx,four),after),'absent');
});

test('4.0 preserves inherited verification and refuses to add local stamping',needed,async t=>{
  const {ctx,cli,home,cfg,commit}=await fixture(t,four);
  const local=await fs.readFile(cfg);
  await cli.call(['enable','--global']);
  const globalFile=path.join(home,'.gitconfig'),original=await fs.readFile(globalFile);
  assert.match(await beforeCommit(ctx,cli),/Hook settings: verify · global/);
  await assert.rejects(setup.enable(ctx,cli,'stamp'),/inherited/);
  assert.equal(await core.check(ctx,cli,await commit('verification only')),'absent');
  assert.deepEqual(await fs.readFile(globalFile),original);
  assert.deepEqual(await fs.readFile(cfg),local);
  assert.equal(await core.receipt(ctx),null);
});

test('interrupted setup can discard a stale receipt only for the exact original config',needed,async t=>{
  const {ctx,cli,cfg,repo}=await fixture(t,four);
  const original=await fs.readFile(cfg);
  await setup.enable(ctx,cli,'verify');
  const run=mode=>invoke(process.execPath,[path.resolve(__dirname,'../tools/undo.js'),repo,mode,git],repo,process.env);
  // A crash between publishing the receipt and replacing the configuration.
  await fs.writeFile(cfg,original);
  const record=await fs.readFile(core.receiptFile(ctx));
  await assert.rejects(setup.intact(ctx,await core.receipt(ctx)),/interrupted/);
  assert.match((await run('--inspect')).out,/original configuration/);
  assert.deepEqual(await fs.readFile(core.receiptFile(ctx)),record);
  await fs.writeFile(cfg+'.lock','in use');
  await assert.rejects(setup.disable(ctx),/EEXIST/);
  assert.equal(await fs.readFile(cfg+'.lock','utf8'),'in use');
  await fs.unlink(cfg+'.lock');
  await fs.appendFile(cfg,'\n# unrelated edit\n');
  await assert.rejects(setup.disable(ctx),/managed block changed/);
  assert.deepEqual(await fs.readFile(core.receiptFile(ctx)),record);
  await fs.writeFile(cfg,original);
  const before=await fs.stat(cfg);
  assert.match((await run('--undo')).out,/record removed/);
  assert.equal((await fs.stat(cfg)).ino,before.ino);
  assert.deepEqual(await fs.readFile(cfg),original);
  assert.equal(await core.receipt(ctx),null);
  await setup.enable(ctx,cli,'stamp');
  await setup.disable(ctx);
  assert.deepEqual(await fs.readFile(cfg),original);
});

test('records created before recovery support still undo only an intact block',needed,async t=>{
  const {ctx,cli,cfg}=await fixture(t,four);
  const original=await fs.readFile(cfg);
  await setup.enable(ctx,cli,'stamp');
  const installed=await fs.readFile(cfg);
  const record=await core.receipt(ctx);
  delete record.beforeSha256;
  await fs.writeFile(core.receiptFile(ctx),JSON.stringify(record));
  await fs.writeFile(cfg,original);
  await assert.rejects(setup.disable(ctx),/managed block changed/);
  assert.ok(await core.receipt(ctx));
  await fs.writeFile(cfg,installed);
  await setup.disable(ctx);
  assert.deepEqual(await fs.readFile(cfg),original);
});
