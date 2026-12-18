'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {setTimeout:sleep}=require('node:timers/promises');
const {one,two,git,fixture}=require('./fixture');
const core=require('../editor/core');
const source=path.resolve(__dirname,'../editor/extension.js'),local=createRequire(source);
function editor(repoPath,trust=true,remote=undefined){
  const commands={},store=new Map(),ui={messages:[],warnings:[],errors:[],log:[],answers:[],item:{show(){},dispose(){}}},dispose={dispose(){}};
  const repo={rootUri:{scheme:'file',fsPath:repoPath},state:{onDidChange:()=>dispose},
    onDidCommit:f=>{ui.commit=f;return dispose;}};
  const api={repositories:[repo],git:{path:git},getRepository:()=>repo,onDidOpenRepository:()=>dispose,onDidCloseRepository:()=>dispose};
  const mock={env:{remoteName:remote},workspace:{isTrusted:trust},StatusBarAlignment:{Left:1},
    extensions:{getExtension:()=>({activate:async()=>({getAPI:()=>api})})},
    commands:{registerCommand(id,f){commands[id.split('.')[1]]=f;return dispose;}},
    window:{
      onDidChangeActiveTextEditor:()=>dispose,createStatusBarItem:()=>ui.item,
      createOutputChannel:()=>({...dispose,appendLine:x=>ui.log.push(x),clear(){ui.log=[];},show(){}}),
      showWarningMessage:async (title,opts,action)=>{assert.equal(opts.modal,true);ui.warnings.push({title,detail:opts.detail});return ui.answers.shift()?action:undefined;},
      showErrorMessage:s=>{ui.errors.push(s);},showInformationMessage:s=>{ui.messages.push(s);},
      showQuickPick:async()=>undefined,showOpenDialog:async()=>undefined
    }};
  const extension={subscriptions:[],globalState:{get:k=>store.get(k),update:(k,v)=>store.set(k,v)}};
  const mod={exports:{}};
  vm.runInNewContext(fs.readFileSync(source,'utf8'),{module:mod,require:n=>n==='vscode'?mock:local(n),setTimeout,clearTimeout});
  return {ui,commands,mock,store,activate:()=>mod.exports.activate(extension),
    close(){for(const s of extension.subscriptions)s.dispose();}};
}
async function until(f){
  for(let i=0;i<100;i++){if(f())return;await sleep(80);}
  assert.fail('Timed out waiting for editor result.');
}
test('untrusted and remote windows never register commands',async()=>{
  for(const [trust,remote] of [[false,undefined],[true,'remote-ssh']]){
    const editorMock=editor('/unused',trust,remote);
    await editorMock.activate();assert.deepEqual(editorMock.commands,{});editorMock.close();
  }
});
test('no setup on launch, cancellation, or lost trust',{skip:!git||!one},async t=>{
  const {ctx,cfg,repo}=await fixture(t);
  const saved=fs.readFileSync(cfg);
  const app=editor(repo);t.after(()=>app.close());await app.activate();
  await until(()=>app.ui.item.text?.includes('Off'));
  assert.equal(app.ui.warnings.length,0);
  await app.commands.stamp();assert.equal(app.ui.warnings.length,1);
  assert.match(app.ui.warnings[0].detail,/final ID changes/);
  assert.ok(app.ui.warnings[0].detail.includes(ctx.root));
  app.mock.workspace.isTrusted=false;await app.commands.stamp();
  assert.equal(app.ui.warnings.length,1);
  assert.deepEqual(fs.readFileSync(cfg),saved);
  assert.equal(await core.receipt(ctx),null);assert.deepEqual(app.ui.errors,[]);
});
test('single opt-in stamps the terminal commit, refreshes final ID and undoes setup',{skip:!git||!one},async t=>{
  const {ctx,cfg,commit,repo}=await fixture(t);
  const saved=fs.readFileSync(cfg);const app=editor(repo);t.after(()=>app.close());await app.activate();
  app.ui.answers.push(true);await app.commands.stamp();
  assert.deepEqual(app.ui.errors,[]);
  const id=await commit('through terminal');
  app.ui.commit();await until(()=>app.ui.item.text?.includes('Stamping · Verified'));
  assert.equal(app.ui.warnings.length,1);await app.commands.check();
  assert.ok(app.ui.log[0].includes(id));
  assert.equal(app.ui.warnings.length,1);
  await app.commands.disable();assert.ok(await core.receipt(ctx));
  app.ui.answers.push(true);await app.commands.disable();
  assert.deepEqual(fs.readFileSync(cfg),saved);
  assert.deepEqual(app.ui.errors,[]);
});
test('external setup remains read-only and a manual check is bound to its HEAD',{skip:!git||!one},async t=>{
  const {ctx,cli,repo,commit,cfg}=await fixture(t);
  await cli.call(['enable','--local']);await commit('external');
  const saved=fs.readFileSync(cfg);
  const app=editor(repo);t.after(()=>app.close());await app.activate();
  await until(()=>app.ui.item.text?.includes('Unchecked'));
  app.ui.answers.push(true);await app.commands.check();
  await until(()=>app.ui.item.text?.includes('Verified'));
  await commit('second');app.ui.commit();await until(()=>app.ui.item.text?.includes('Unchecked'));
  await app.commands.disable();
  assert.match(app.ui.errors[0],/owns no setup/);
  assert.equal(await core.receipt(ctx),null);
  assert.deepEqual(fs.readFileSync(cfg),saved);
});
test('verification-only mode reports a missing stamp honestly and flags a changed binary',{skip:!git||!two},async t=>{
  const {bin,repo,commit}=await fixture(t,two);
  const app=editor(repo);t.after(()=>app.close());await app.activate();
  app.ui.answers.push(true);await app.commands.verify();
  assert.deepEqual(app.ui.errors,[]);await commit('no stamp');
  app.ui.commit();await until(()=>app.ui.item.text?.includes('Verify only · No stamp'));
  fs.appendFileSync(bin,'changed');
  app.ui.commit();await until(()=>app.ui.item.text?.includes('Review'));
  assert.match(app.ui.item.tooltip,/changed/);
  app.ui.answers.push(true);await app.commands.disable();assert.deepEqual(app.ui.errors,[]);
});

test('review before the first commit requires approval and never installs hooks',{skip:!git||!two},async t=>{
  const {ctx,cfg,repo}=await fixture(t,two);
  const saved=fs.readFileSync(cfg);
  const app=editor(repo);t.after(()=>app.close());await app.activate();
  await app.commands.preflight();
  assert.equal(app.ui.warnings.length,1);assert.equal(app.ui.log.length,0);
  app.ui.answers.push(true);await app.commands.preflight();
  assert.deepEqual(app.ui.errors,[]);
  assert.match(app.ui.log[0],/Before your first commit/);
  assert.match(app.ui.log[0],/Enable Commit Stamping Here/);
  assert.match(app.ui.log[0],/Git settings only/);
  assert.deepEqual(fs.readFileSync(cfg),saved);assert.equal(await core.receipt(ctx),null);
  assert.equal(app.store.size,0);
});

test('history and workflow pins are separate, cancellable actions with no implicit setup',{skip:!git||!two},async t=>{
  const {ctx,repo,commit,cfg}=await fixture(t,two);
  await commit('plain');
  const before=fs.readFileSync(cfg);
  const app=editor(repo);t.after(()=>app.close());await app.activate();
  await app.commands.integrity();
  assert.equal(app.ui.log.length,0);
  app.ui.answers.push(true);await app.commands.integrity();
  assert.deepEqual(app.ui.errors,[]);
  assert.match(app.ui.log[0],/Local scan complete/);
  assert.match(app.ui.log[0],/Workflow pins not configured/);
  await app.commands.pins();
  assert.match(app.ui.warnings.at(-1).detail,/GitHub over HTTPS/);
  assert.equal(app.ui.errors.length,0);
  app.ui.answers.push(true);await app.commands.pins();
  assert.match(app.ui.errors.at(-1),/No network request/);
  assert.deepEqual(fs.readFileSync(cfg),before);assert.equal(await core.receipt(ctx),null);
});
