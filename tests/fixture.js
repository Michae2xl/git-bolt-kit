'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {invoke}=require('../editor/trial');
const {gitRoot,probe,head}=require('../editor/core');
const git=process.env.GIT_EXE,one=process.env.BOLT_1,two=process.env.BOLT_2;
async function fixture(t,file=one,fmt='sha1') {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'git-bolt-kit-'));
  const home=path.join(dir,'profile'),repo=path.join(dir,'trusted repo');
  const old={...process.env};
  t.after(async()=>{
    for(const k in process.env)if(!(k in old))delete process.env[k];
    Object.assign(process.env,old);
    await fs.rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  for(const k in process.env)if(/^(GIT_|XDG_|GH_|GITHUB_|SSH_)/.test(k))delete process.env[k];
  Object.assign(process.env,{HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:path.join(home,'config'),XDG_DATA_HOME:path.join(home,'data'),
    XDG_CACHE_HOME:path.join(home,'cache'),GIT_CONFIG_NOSYSTEM:'1'});
  await fs.mkdir(home);await fs.mkdir(path.join(dir,'template'));
  const bin=path.join(home,'.cargo','bin','git-bolt'+(process.platform==='win32'?'.exe':''));
  await fs.mkdir(path.dirname(bin),{recursive:true});
  await fs.copyFile(file,bin);await fs.chmod(bin,0o700);
  await invoke(git,['init','--object-format='+fmt,'--template='+path.join(dir,'template'),'-b','main',repo],dir,process.env);
  const ctx=await gitRoot(repo,git);
  for(const [k,v] of [['user.name','Preview test'],['user.email','preview@example.invalid'],['commit.gpgsign','false']])
    await ctx.run(['config','--local',k,v]);
  const cli=await probe(ctx,bin),cfg=path.join(repo,'.git','config');
  async function commit(message='Test') {
    await ctx.run(['commit','-q','--allow-empty','-m',message]);return head(ctx);
  }
  return {home,dir,repo,bin,ctx,cli,cfg,commit};
}
module.exports={fixture,one,two,git};
