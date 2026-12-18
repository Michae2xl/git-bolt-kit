'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {fixture,one,two,git}=require('./fixture');
const {enable,disable,intact,removeBinary}=require('../editor/setup');
const c=require('../editor/core');
const {trial}=require('../editor/trial');
for(const [file,family,mode,fmt] of [[process.env.BOLT_STABLE,'legacy','stamp','sha1'],[process.env.BOLT_STABLE,'legacy','stamp','sha256'],[one,'legacy','stamp','sha1'],[two,'explicit','verify','sha1'],[two,'explicit','stamp','sha1'],[two,'explicit','stamp','sha256']]) {
  test((file===process.env.BOLT_STABLE?'stable 1.3 ':file===one?'1.1 ':'release 2.0 ')+family+' '+mode+' '+fmt+' lifecycle, preserving other Git settings',{skip:!file||!git},async t=>{
    const {ctx,cli,cfg,commit,dir}=await fixture(t,file,fmt);
    assert.equal(cli.family,family);
    await fs.mkdir(path.join(dir,'other-hooks'));
    await ctx.run(['config','core.hooksPath',path.join(dir,'other-hooks')]);
    const old=await fs.readFile(cfg);
    const initial=await commit('no stamp');
    assert.equal((await c.current(ctx,cli)).status,'absent');
    assert.equal((await enable(ctx,cli,mode)).mode,mode);
    assert.equal(await intact(ctx,await c.receipt(ctx)),true);
    const actual=await commit('one commit');
    assert.notEqual(initial,actual);
    assert.equal(actual.length,fmt==='sha1'?40:64);
    assert.equal((await c.current(ctx,cli)).status,mode==='stamp'?'verified':'absent');
    await assert.rejects(enable(ctx,cli,mode),/already/);
    await assert.rejects(removeBinary(),/Disable all/);
    await disable(ctx);
    assert.deepEqual(await fs.readFile(cfg),old);
    assert.equal(await c.receipt(ctx),null);
    await commit('off again');
    assert.equal((await c.current(ctx,cli)).status,'absent');
  });
}
const needed={skip:!git||!one};
test('inherited Git Bolt settings block activation and remain untouched',needed,async t=>{
  const {ctx,cli,cfg,home}=await fixture(t);
  const orig=await fs.readFile(cfg);
  await fs.writeFile(path.join(home,'.gitconfig'),'[bolt]\n\tnotebook = true\n');
  assert.deepEqual((await c.inspect(ctx)).scopes,['global']);
  await assert.rejects(enable(ctx,cli,'stamp'),/inherited/);
  await assert.rejects(disable(ctx),/left in place/);
  assert.deepEqual(await fs.readFile(cfg),orig);
  assert.equal(await c.receipt(ctx),null);
});
test('unsupported mode, concurrent Git lock, linked worktree metadata and changed binary stop setup',needed,async t=>{
  const {ctx,cli,cfg,bin}=await fixture(t);
  const orig=await fs.readFile(cfg);
  await assert.rejects(enable(ctx,cli,'verify'),/cannot enable/);
  await fs.writeFile(cfg+'.lock','held');
  await assert.rejects(enable(ctx,cli,'stamp'),/EEXIST/);
  assert.equal(await fs.readFile(cfg+'.lock','utf8'),'held');
  await fs.unlink(cfg+'.lock');
  const trees=path.join(path.dirname(cfg),'worktrees');
  await fs.mkdir(trees);
  await assert.rejects(enable(ctx,cli,'stamp'),/independent/);
  await fs.rmdir(trees);await fs.appendFile(bin,'changed');
  await assert.rejects(enable(ctx,cli,'stamp'),/changed/);
  assert.deepEqual(await fs.readFile(cfg),orig);
});
test('uninstall works without the CLI and keeps subsequent user settings',needed,async t=>{
  const {ctx,cli,cfg,bin}=await fixture(t);
  const old=await fs.readFile(cfg);
  await enable(ctx,cli,'stamp');
  const later=Buffer.from('[mysettings]\n\tvalue = keep\n');
  await fs.appendFile(cfg,later);await fs.unlink(bin);
  await disable(ctx);
  assert.deepEqual(await fs.readFile(cfg),Buffer.concat([old,later]));
});
test('edited preview block fails closed on removal',needed,async t=>{
  const {ctx,cli,cfg}=await fixture(t);
  await enable(ctx,cli,'stamp');
  const edit=(await fs.readFile(cfg,'utf8')).replace('__hook-post-commit','changed');
  await fs.writeFile(cfg,edit);
  await assert.rejects(disable(ctx),/managed block changed/);
  assert.equal(await fs.readFile(cfg,'utf8'),edit);
  assert.ok(await c.receipt(ctx));
});
test('post-write validation error triggers byte-for-byte rollback',needed,async t=>{
  const {ctx,cli,cfg}=await fixture(t);
  const orig=await fs.readFile(cfg),run=ctx.run;
  ctx.run=async(args,allowed)=>{
    if(args[0]==='hook' && args.includes('--show-scope'))throw Error('simulated validation error');
    return run(args,allowed);
  };
  await assert.rejects(enable(ctx,cli,'stamp'),/simulated validation/);
  assert.deepEqual(await fs.readFile(cfg),orig);
  assert.equal(await c.receipt(ctx),null);
});
for(const [name,file] of [['legacy',one],['stable 1.3',process.env.BOLT_STABLE],['explicit',two],['4.0',process.env.BOLT_4]])test('sample first commit trial for '+name,{skip:!git||!file},async()=>{
  assert.equal((await trial(git,file)).passed,true);
});
test('old CLI does not change an unsupported SHA-256 repository',needed,async t=>{
  const {ctx,cli,cfg}=await fixture(t,one,'sha256');
  const before=await fs.readFile(cfg);
  await assert.rejects(enable(ctx,cli,'stamp'),/object format/);
  assert.deepEqual(await fs.readFile(cfg),before);
});
test('existing signing policy cannot be overridden implicitly',needed,async t=>{
  const {ctx,cli,cfg}=await fixture(t);
  await ctx.run(['config','commit.gpgSign','true']);
  await ctx.run(['config','bolt.resign','false']);
  const before=await fs.readFile(cfg);
  await assert.rejects(enable(ctx,cli,'stamp'),/signing policy/);
  assert.deepEqual(await fs.readFile(cfg),before);
});
test('terminal recovery works after removing the executable',needed,async t=>{
  const {ctx,cli,repo,cfg,bin}=await fixture(t);
  const {invoke}=require('../editor/trial');
  const before=await fs.readFile(cfg);
  await enable(ctx,cli,'stamp');await fs.unlink(bin);
  const run=mode=>invoke(process.execPath,[path.resolve(__dirname,'../tools/undo.js'),repo,mode,git],repo,process.env);
  assert.match((await run('--inspect')).out,/intact/);assert.ok(await c.receipt(ctx));
  assert.match((await run('--undo')).out,/removed/);assert.deepEqual(await fs.readFile(cfg),before);
});
