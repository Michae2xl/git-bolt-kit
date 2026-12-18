'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {invoke}=require('../editor/trial');
const c=require('../editor/core');
const {enable,disable}=require('../editor/setup');
const {fixture,one,two,git}=require('./fixture');
for(const [name,file] of [['1.1',one],['1.3',process.env.BOLT_STABLE],['release 2.0',two],['release 3.0',process.env.BOLT_3],['release 4.0',process.env.BOLT_4]]){
  test(name+' final stamped ID also passes independent Git SSH signature verification',
    {skip:!file||!git||!require('node:fs').existsSync('/usr/bin/ssh-keygen')},async t=>{
    const {ctx,cli,dir,repo,cfg}=await fixture(t,file);
    const key=path.join(dir,'disposable'),allowed=path.join(dir,'allowed');
    await invoke('/usr/bin/ssh-keygen',['-q','-t','ed25519','-N','','-C','preview@example.invalid','-f',key],repo,ctx.env);
    await fs.writeFile(allowed,'preview@example.invalid '+(await fs.readFile(key+'.pub','utf8')));
    for(const [k,v] of [['gpg.format','ssh'],['gpg.ssh.allowedSignersFile',allowed],['user.signingKey',key],['commit.gpgSign','true']])
      await ctx.run(['config','--local',k,v]);
    const old=await fs.readFile(cfg);
    assert.equal((await c.inspect(ctx)).signing,true);
    await enable(ctx,cli,'stamp');
    await fs.writeFile(path.join(repo,'fixture.txt'),'signed test\n');
    await ctx.run(['add','--','fixture.txt']);await ctx.run(['commit','-m','signed sample']);
    const final=await c.head(ctx);
    assert.equal(await c.check(ctx,cli,final),'verified');
    assert.equal((await ctx.run(['verify-commit',final])).code,0);
    await disable(ctx);assert.deepEqual(await fs.readFile(cfg),old);
    assert.equal((await ctx.run(['verify-commit',final])).code,0);
  });
}
