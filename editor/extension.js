'use strict';
const v=require('vscode'),path=require('node:path');
const core=require('./core'),setup=require('./setup'),rel=require('./release'),lab=require('./trial');
const pkg=require('./package.json');
const {beforeCommit}=require('./preflight');
const {verifyRepository,verifyPins}=require('./verify');
const labels={off:'Off',stamp:'Stamping',verify:'Verify only',review:'Review hooks'};
const results={verified:'Verified',absent:'No stamp',empty:'No commit',unchecked:'Unchecked',full:'Full history needed'};
const actionIds=pkg.contributes.commands.map(c=>c.command.split('.')[1]);
const available=()=>v.workspace.isTrusted && !v.env.remoteName;
const ask=async (title,detail,action)=>(await v.window.showWarningMessage(title,{modal:true,detail},action))===action;
const pickFile=async title=>{
  const selected=await v.window.showOpenDialog({title,canSelectFiles:true,canSelectMany:false,canSelectFolders:false});
  return selected?.[0]?.scheme==='file'?selected[0].fsPath:null;
};
function modeLabel(s,record) {
  const scope=record?'':(s.scopes.length?' ('+s.scopes.join(', ')+')':'');
  return (labels[s.mode]||'Review')+scope;
}
function consent(mode,ctx,info,selected) {
  const stamp=mode==='stamp';
  const lines=[
    ctx.root,'Git Bolt: '+selected.path,'SHA-256: '+selected.digest,
    'This will run the listed executable and add '+(stamp?'four local Git hooks':'one local Git hook')+
      ' to .git/config. They also run in terminals and other editors, even after this extension is removed.',
    stamp?'New commits may be rewritten with a BLAKE3 stamp. The final ID changes. Signed commits may require a second signing prompt.':
      'Requires a CLI with separate stamping. Incoming history is checked. New commits stay unstamped.',
    'Newer builds also keep a local integrity notebook. A missing executable can block Git operations.',
    'This preview remembers your choice for this repository and checks the final HEAD locally. No telemetry. Use Undo Setup before uninstalling.'
  ];
  if(stamp)lines.push('Check the receiving project first. Git Bolt 3.x and 4.x write v3 links that 2.x verifiers do not recognize. If CI still uses 2.x, select a compatible trusted binary before enabling stamping.');
  if(info.signing && stamp)lines.push('Commit signing is enabled in this repository.');
  return lines.join('\n\n');
}
async function activate(extension) {
  if(!available())return;
  const host=v.extensions.getExtension('vscode.git');
  if(!host)return;
  const api=(await host.activate()).getAPI(1),storage=extension.globalState;
  const item=v.window.createStatusBarItem(v.StatusBarAlignment.Left,21);
  const log=v.window.createOutputChannel('Git Bolt Preview');
  item.command='gitBoltPreview.menu';item.name='Git Bolt Preview';
  const listeners=new Map(),manual=new Map();
  let timer,serial=0,busy=false,disposed=false,checking=false,again=false,last='';
  const add=d=>extension.subscriptions.push(d);
  add(item);add(log);
  const repos=()=>api.repositories.filter(r=>r.rootUri?.scheme==='file');
  function focused() {
    const uri=v.window.activeTextEditor?.document.uri;
    return (uri?.scheme==='file' && api.getRepository(uri)) || (repos().length===1?repos()[0]:null);
  }
  async function context(askRepo) {
    let repo=focused();
    if(!repo && askRepo && repos().length)repo=(await v.window.showQuickPick(repos().map(r=>({label:r.rootUri.fsPath,repo:r})),{title:'Choose a repository'}))?.repo;
    if(!repo || repo.rootUri.scheme!=='file')return;
    return core.gitRoot(repo.rootUri.fsPath,api.git.path);
  }
  function render(text,tip,icon='zap') {
    if(disposed)return;
    item.text='$('+icon+') Bolt · '+text;item.tooltip=tip;item.show();
  }
  async function selection(ctx,rec) {
    const saved=storage.get('selected');
    const file=rec?.bolt || saved?.path || (await core.binaries()).bolt;
    if(!file)return;
    const real=await lab.executable(file);
    if(ctx && core.inside(ctx.root,real))throw Error('Choose an executable outside the repository.');
    const digest=await rel.fileDigest(real);
    if((rec && rec.digest!==digest) || (!rec && saved && saved.digest!==digest))
      throw Error('The selected binary changed. Review it before taking any further action.');
    return {path:real,digest,approved:Boolean(rec||saved)};
  }
  async function refresh() {
    if(disposed || !available())return;
    if(checking){again=true;return;}
    checking=true;
    const ticket=serial;
    try {
      const ctx=await context(false);
      if(!ctx){if(ticket===serial)render(repos().length?'Choose repo':'Setup','Open a local Git repository or try an isolated sample.');return;}
      const rec=await core.receipt(ctx),info=await core.inspect(ctx);
      if(rec){
        await setup.intact(ctx,rec);
        if(info.mode!==rec.mode || info.scopes.join(',')!=='local')throw Error('The active hooks changed. Review Git settings.');
      }
      const binary=await selection(ctx,rec);
      const mode=modeLabel(info,rec);
      let state=!info.head?'empty':info.shallow||info.partial?'full':'unchecked';
      const previous=manual.get(ctx.root);
      if(!rec && state==='unchecked' && previous?.head===info.head && previous.digest===binary?.digest)state=previous.status;
      if(rec && state==='unchecked'){
        const cli=await core.probe(ctx,binary.path,binary.digest);
        state=await core.check(ctx,cli,info.head);
        if(info.head!==await core.head(ctx)){again=true;return;}
      }
      if(ticket!==serial)return;
      const detail=[ctx.root,info.version,mode+' · '+results[state],
        binary?'Executable detected: '+binary.path:'No Git Bolt binary detected.',
        rec?'This repository opted into automatic checks.':'Existing settings are read-only. Click to review.',
        'A verified stamp does not identify the author.'].join('\n');
      last=detail;
      render(!info.native?'Git 2.54+ needed':!binary?'Find Git Bolt':mode+' · '+results[state],detail, state==='verified'?'verified':'zap');
    } catch(err) {
      if(ticket===serial){last=err.message;render('Review',last,'warning');}
    } finally {checking=false;if(again){again=false;schedule();}}
  }
  function schedule(){
    if(disposed)return;
    serial++;clearTimeout(timer);timer=setTimeout(refresh,375);
  }
  function attach(repo) {
    if(repo.rootUri.scheme!=='file'||listeners.has(repo))return;
    let head=repo.state.HEAD?.commit;
    const subs=[repo.state.onDidChange(()=>{
      const next=repo.state.HEAD?.commit;
      if(head!==next){head=next;schedule();}
    })];
    if(repo.onDidCommit)subs.push(repo.onDidCommit(schedule));
    listeners.set(repo,subs);schedule();
  }
  function detach(repo){
    for(const l of listeners.get(repo)||[])l.dispose();
    listeners.delete(repo);schedule();
  }
  function show(text){log.clear();log.appendLine(text);log.show(true);}
  async function install() {
    const p=rel.release();
    const route=await v.window.showQuickPick(['Download from GitHub','Import pinned file'],{title:'Git Bolt '+p.version+' · '+p.name});
    if(!route)return;
    const file=route==='Import pinned file'?await pickFile('Select '+p.name):undefined;
    if(route==='Import pinned file' && !file)return;
    if(!await ask('Install Git Bolt '+p.version+'?',[
      file||p.url,'SHA-256 (checked): '+p.sha256,'BLAKE3 (independent reference): '+p.blake3,'Destination: '+p.dest,
      'The preview checks SHA-256 before installation. No global hooks or PATH changes. Selecting this release replaces the default for future previews.'
    ].join('\n\n'),'Install'))return;
    const installed=await rel.install(file);
    await storage.update('selected',{path:installed,digest:p.sha256});
    v.window.showInformationMessage('Git Bolt installed. Hooks require separate consent.');
    return true;
  }
  async function select() {
    const f=await pickFile('Select a trusted Git Bolt executable');if(!f)return;
    const file=await lab.executable(f);
    if(repos().some(r=>core.inside(r.rootUri.fsPath,file)))throw Error('Select a binary outside all open repositories.');
    const digest=await rel.fileDigest(file);
    if(!await ask('Trust this default executable?',file+'\nSHA-256: '+digest+'\nThis is a local fingerprint. Confirm its origin independently. Existing setups keep their own binary.','Use binary'))return;
    await storage.update('selected',{path:file,digest});
  }
  async function run(id) {
    if(!available())return;
    if(id==='menu') {
      const option=await v.window.showQuickPick(pkg.contributes.commands.slice(1).map(c=>({label:c.title,id:c.command.split('.')[1]})),
        {title:'Git Bolt · Local Preview',placeHolder:last.split('\n').slice(1,3).join(' · ')||last||'Choose an action'});
      if(option)return run(option.id);
      return;
    }
    if(id==='install')return install();
    if(id==='select')return select();
    if(id==='remove'){
      const p=rel.release();
      if(!await ask('Remove the managed executable?',p.dest+'\nConfirm that no external Git hooks or scripts still use it. Only preview records can be checked.','Remove'))return;
      await setup.removeBinary();
      if(storage.get('selected')?.path===p.dest)await storage.update('selected',undefined);
      return v.window.showInformationMessage('Managed binary removed.');
    }
    if(id==='trial'){
      const bin=await selection();
      if(!bin){if(await install())return run(id);return;}
      if(!await ask('Try the first commit in isolation?',api.git.path+'\n'+bin.path+'\nSHA-256: '+bin.digest+'\nThis runs the executables in fresh disposable repositories. No open repository is configured.','Run trial'))return;
      if(await rel.fileDigest(bin.path)!==bin.digest)throw Error('Executable changed.');
      const report=await lab.trial(api.git.path,bin.path);return show(lab.format(report));
    }
    const ctx=await context(true);
    if(!ctx){if(!repos().length)v.window.showInformationMessage('Open a local Git repository first.');return;}
    const rec=await core.receipt(ctx);
    if(id==='integrity' || id==='pins'){
      if(rec)await setup.intact(ctx,rec);
      const bin=await selection(ctx,rec);
      if(!bin)throw Error('Select a Git Bolt 2.x, 3.x or 4.x binary or use Install Verified Release first.');
      const network=id==='pins';
      if(!await ask(network?'Verify workflow pins on GitHub?':'Verify this repository locally?',[
        ctx.root,bin.path,'SHA-256: '+bin.digest,
        network?'Git Bolt reads workflow references and may fetch public repositories from GitHub over HTTPS. This can disclose repository names and revisions. No lockfile is written.':
          'Scan local history, compare the Notebook and check anchored tags. No downloads, Notebook updates, hook changes or commit rewrites.'
      ].join('\n\n'),network?'Verify pins':'Verify locally'))return;
      if(!available())return;
      const cli=await core.probe(ctx,bin.path,bin.digest);
      const report=await (network?verifyPins:verifyRepository)(ctx,cli);
      if(available())show([ctx.root,cli.version,report].join('\n'));
      return;
    }
    if(id==='preflight'){
      if(rec)await setup.intact(ctx,rec);
      const bin=await selection(ctx,rec);
      if(bin && !bin.approved && !await ask('Review this repository with Git Bolt once?',
        bin.path+'\nSHA-256: '+bin.digest+'\nRepository: '+ctx.root+
        '\nChecks configuration and diagnostic capabilities locally. No hooks will be installed.','Review'))return;
      if(!available())return;
      const cli=bin?await core.probe(ctx,bin.path,bin.digest):null;
      const report=await beforeCommit(ctx,cli);
      if(available())show(report);
      return;
    }
    if(id==='disable') {
      if(!rec)throw Error('The preview owns no setup here. Existing settings are preserved.');
      if(!await ask('Undo Git Bolt setup?',ctx.root+'\nRemove only the exact managed block and its setup record. If setup was interrupted and Git still has its original configuration, only the record is removed. Existing commits and Notebook data stay intact.','Undo setup'))return;
      const newState=await setup.disable(ctx);manual.delete(ctx.root);
      v.window.showInformationMessage(newState.recordOnly?'Stale setup record removed. Git configuration unchanged.':
        'Preview removed. Effective mode: '+modeLabel(newState,null)+'.');
      return;
    }
    const info=await core.inspect(ctx);
    if(id!=='check' && (!info.native || info.mode!=='off' || rec || info.partial || info.shallow))
      throw Error('Requires Git 2.54+, a full repository and no existing Git Bolt settings. Current state: '+modeLabel(info,rec)+'.');
    const bin=await selection(ctx,rec);
    if(!bin){if(await install())return run(id);return;}
    if(id==='check'){
      if(!bin.approved && !await ask('Run this Git Bolt executable once?',bin.path+'\nSHA-256: '+bin.digest+'\nRepository: '+ctx.root,'Check HEAD'))return;
      const cli=await core.probe(ctx,bin.path,bin.digest);
      manual.delete(ctx.root);
      const status=await core.current(ctx,cli);
      manual.set(ctx.root,{head:status.head,digest:bin.digest,status:status.status});
      return show([ctx.root,cli.version,modeLabel(status,rec),status.head||'No commit',results[status.status],
        'This result applies to the final HEAD only. A stamp does not establish identity.'].join('\n'));
    }
    const label=id==='stamp'?'Enable stamping':'Enable verification';
    if(!await ask(label+' in this repository?',consent(id,ctx,info,bin),label))return;
    if(!available())return;
    const cli=await core.probe(ctx,bin.path,bin.digest);
    await setup.enable(ctx,cli,id);
    v.window.showInformationMessage(label+' · '+path.basename(ctx.root)+' · Local setup complete.');
  }
  for(const id of actionIds)add(v.commands.registerCommand('gitBoltPreview.'+id,async()=>{
    if(busy || !available())return;
    busy=true;
    try{await run(id);}
    catch(err){v.window.showErrorMessage('Git Bolt · '+err.message);}
    finally{busy=false;schedule();}
  }));
  add(v.window.onDidChangeActiveTextEditor(schedule));
  add(api.onDidOpenRepository(attach));add(api.onDidCloseRepository(detach));
  for(const repo of repos())attach(repo);
  add({dispose(){disposed=true;clearTimeout(timer);for(const repo of listeners.keys())detach(repo);}});
  schedule();
}
module.exports={activate,modeLabel,consent};
