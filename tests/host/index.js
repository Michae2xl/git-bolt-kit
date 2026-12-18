'use strict';
// Runs only on the throwaway X server created by tools/ci/editor.sh.
// No VS Code APIs are mocked and no test driver is bundled in the VSIX.
const v=require('vscode'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(label,fn,ms=30000){
  const end=Date.now()+ms;
  while(Date.now()<end){
    const value=await fn();
    if(value)return value;
    await delay(250);
  }
  throw Error('Timed out waiting for '+label);
}
exports.activate=async function(){
  const env=process.env,root=env.BOLT_TEST_ROOT;
  if(process.platform!=='linux'||env.GITHUB_ACTIONS!=='true'||!root||!env.DISPLAY||
     env.BOLT_TEST_DISPLAY!==env.DISPLAY||path.dirname(root)!==env.RUNNER_TEMP||
     !path.basename(root).startsWith('kit-window.')||env.HOME!==path.join(root,'home'))return;
  const sample=path.join(root,'sample');
  if(v.workspace.workspaceFolders?.length!==1||v.workspace.workspaceFolders[0].uri.fsPath!==sample)return;
  const output=path.join(root,'result'),record=line=>fs.appendFileSync(output,line+'\n');
  record('Driver activated in the temporary workspace.');
  const git=(...args)=>execFileSync(env.GIT_EXE,args,{cwd:sample,encoding:'utf8'}).trim();
  const config=()=>fs.readFileSync(path.join(sample,'.git/config'));
  // Each Enter is scoped to a foreground Code window on the isolated X server.
  async function respond(key){
    assert.ok(['Escape','Return'].includes(key));
    await delay(1500);
    await waitFor('focused Code window',()=>v.window.state.focused);
    const title=execFileSync('xdotool',['getactivewindow','getwindowname'],{encoding:'utf8'});
    assert.ok(['Visual Studio Code','VSCodium'].includes(env.BOLT_TEST_EDITOR));
    assert.ok(title.includes(env.BOLT_TEST_EDITOR));
    execFileSync('xdotool',['key','--clearmodifiers',key]);
  }
  async function command(name,prompts,key='Return'){
    let done=false;
    record('Invoking '+name);
    const result=v.commands.executeCommand('gitBoltPreview.'+name).then(()=>{done=true;});
    for(let i=0;i<prompts;i++){
      if(done)throw Error('Command stopped before consent: '+name);
      await respond(key);
    }
    await waitFor('completion of '+name,()=>done,65000);
    await result;
  }
  try{
    const ext=await waitFor('installed preview',()=>v.extensions.getExtension('local-preview.git-bolt-local-preview'));
    assert.ok(ext && ext.extensionPath.startsWith(path.join(root,'extensions')+path.sep));
    assert.ok(v.env.appName.includes(env.BOLT_TEST_EDITOR));
    record(v.env.appName+' '+v.version+', installed VSIX '+ext.packageJSON.version+', '+git('--version'));
    await ext.activate();
    const api=(await v.extensions.getExtension('vscode.git').activate()).getAPI(1);
    const repo=await waitFor('built-in Git provider',()=>api.repositories.find(r=>r.rootUri.fsPath===sample));
    assert.equal(fs.realpathSync(api.git.path),fs.realpathSync(env.GIT_EXE));
    const before=config();
    const release=require(path.join(ext.extensionPath,'release.js'));
    const pin=release.release();
    assert.equal(fs.existsSync(pin.dest),false);
    await command('install',2);
    assert.equal(await release.fileDigest(pin.dest),pin.sha256);
    assert.equal(execFileSync('b3sum',[pin.dest],{encoding:'utf8'}).split(' ')[0],pin.blake3);
    assert.deepEqual(config(),before);
    record('Downloaded release matches both digests. No hooks after installation.');
    await command('preflight',0);
    await waitFor('v4 JSON diagnostics',()=>v.workspace.textDocuments.some(d=>
      d.uri.scheme==='output'&&d.getText().includes('git-bolt 4.0.0')&&d.getText().includes('CLI diagnostics v1')));
    assert.deepEqual(config(),before);
    record('Preflight used v4 diagnostics before activation. Git config unchanged.');
    await command('stamp',1,'Escape');
    assert.deepEqual(config(),before);
    record('Declining stamping preserved the initial configuration.');
    await command('stamp',1);
    assert.ok(git('hook','list','post-commit').includes('bolt-post-commit'));
    const file=path.join(sample,'pilot.txt');
    fs.writeFileSync(file,'editor\n');
    await repo.add([file]);
    await repo.commit('Commit from VS Code',{all:false});
    function checked(){
      const id=git('rev-parse','HEAD');
      const obj=JSON.parse(execFileSync(pin.dest,['check',id,'--strict','--no-shallow','--json'],
        {cwd:sample,encoding:'utf8'}));
      assert.equal(obj.commit_sha1,id);
      assert.equal(obj.status,'verified');
      return id;
    }
    const first=checked();
    record('Built-in Git commit verified.');
    const terminal=v.window.createTerminal({name:'Pilot',cwd:sample,shellPath:'/bin/bash',shellArgs:['--noprofile','--norc']});
    terminal.show();
    terminal.sendText('git commit -q --allow-empty -m "Commit from terminal" && touch .git/pilot-finished');
    await waitFor('integrated terminal commit',()=>fs.existsSync(path.join(sample,'.git/pilot-finished')));
    assert.notEqual(checked(),first);
    assert.equal(git('rev-parse','HEAD^'),first);
    terminal.dispose();
    record('Terminal commit verified.');
    await command('check',0);
    await command('integrity',1);
    await waitFor('local scan report',()=>v.workspace.textDocuments.some(d=>
      d.uri.scheme==='output'&&d.getText().includes('Local scan complete')));
    // Public sample from git-bolt 3.0.0's .bolt/pins.lock. Never read a
    // contributor's workflows or generate a trusted digest during the test.
    const sha='de0fac2e4500dabe0009e67214ff5f5447ce83dd';
    const digest='490a4ab7d34b01cfe44bcb6003efd6819f825fba446ca1bad6054d205d9b2f97';
    const bolt=path.join(sample,'.bolt'),workflows=path.join(sample,'.github','workflows');
    const lock='# git-bolt-pins-v2\nactions/checkout\t'+sha+'\ttree:blake3:'+digest+'\n';
    const policy='# git-bolt-policy-v2\nunlisted = error\npin actions/checkout tree\n';
    fs.mkdirSync(workflows,{recursive:true});
    fs.mkdirSync(bolt);
    fs.writeFileSync(path.join(bolt,'policy'),policy);
    fs.writeFileSync(path.join(bolt,'pins.lock'),lock);
    fs.writeFileSync(path.join(workflows,'pilot.yml'),
      'name: Pilot\non: push\njobs:\n  sample:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@'+sha+'\n');
    await command('pins',1,'Escape');
    assert.ok(!v.workspace.textDocuments.some(d=>d.uri.scheme==='output'&&d.getText().includes('1 pin verified')));
    await command('pins',1);
    await waitFor('one verified public pin',()=>v.workspace.textDocuments.some(d=>
      d.uri.scheme==='output'&&d.getText().includes('1 pin verified · 0 skipped · 1 remote commit')));
    assert.equal(fs.readFileSync(path.join(bolt,'policy'),'utf8'),policy);
    assert.equal(fs.readFileSync(path.join(bolt,'pins.lock'),'utf8'),lock);
    record('One public workflow pin verified. Policy and lockfile unchanged.');
    await command('disable',1);
    await waitFor('byte-exact Undo Setup',()=>config().equals(before));
    record('Undo Setup restored the original Git config.');
    git('commit','-q','--allow-empty','-m','After undo');
    function plainHead(){
      const id=git('rev-parse','HEAD');
      const report=JSON.parse(execFileSync(pin.dest,['check',id,'--no-shallow','--json'],
        {cwd:sample,encoding:'utf8'}));
      assert.equal(report.commit_sha1,id);
      assert.equal(report.status,'absent');
    }
    plainHead();
    record('Git stayed usable and new commits were unstamped after undo.');
    // The only global file here belongs to this disposable HOME.
    execFileSync(pin.dest,['enable','--global'],{cwd:sample});
    const globalPath=path.join(env.HOME,'.gitconfig'),globalBefore=fs.readFileSync(globalPath);
    await command('preflight',0);
    await waitFor('inherited verification',()=>v.workspace.textDocuments.some(d=>
      d.uri.scheme==='output'&&d.getText().includes('Hook settings: verify · global')));
    git('commit','-q','--allow-empty','-m','Inherited verification');
    plainHead();
    assert.deepEqual(config(),before);
    assert.deepEqual(fs.readFileSync(globalPath),globalBefore);
    record('Inherited verification was detected and both configuration files were preserved.');
    record('PASS');
  } catch(e){
    record('FAIL '+String(e.message).slice(0,500));
  } finally {
    await v.commands.executeCommand('workbench.action.quit');
  }
};
