'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const kit=path.resolve(__dirname,'..');
test('sync --check reports missing or stale runtime copies without modifying the tree',async t=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'bolt-drift-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  for(const f of ['tools','editor','assets','agents','action','LICENSE'])
    await fs.cp(path.join(kit,f),path.join(temp,f),{recursive:true});
  const run=(...args)=>spawnSync('python3',['tools/sync.py',...args],{cwd:temp,encoding:'utf8'});
  const initial=run('--check');
  assert.equal(initial.status,0,initial.stderr);
  const copy=path.join(temp,'action','lib','core.js'),icon=path.join(temp,'editor','icon.png');
  await fs.writeFile(copy,'stale');await fs.unlink(icon);
  const result=run('--check');
  assert.equal(result.status,1);
  assert.match(result.stderr,/core\.js/);
  assert.match(result.stderr,/icon\.png/);
  assert.equal(await fs.readFile(copy,'utf8'),'stale');
  await assert.rejects(fs.stat(icon),{code:'ENOENT'});
  assert.equal(run().status,0);
  assert.equal(run('--check').status,0);
});
test('each current release target carries both digest formats',()=>{
  const {release}=require('../editor/release');
  const assets=require('../editor/releases.json').assets;
  for(const platform of ['darwin-arm64','win32-x64','linux-arm64','linux-x64']){
    const spec=release(platform);
    for(const key of ['sha256','blake3']){
      assert.match(spec[key],/^[a-f0-9]{64}$/);
      try{
        assets[platform][key]='invalid';
        assert.throws(()=>release(platform),/No vetted build/);
      } finally {assets[platform][key]=spec[key];}
    }
  }
});
