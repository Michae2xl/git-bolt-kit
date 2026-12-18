// This trial configures hooks only in fresh temporary repositories.
'use strict';
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { execFile } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');

async function executable(file) {
  if (!file || !path.isAbsolute(file)) throw Error('Choose an absolute executable path.');
  const real = await fs.realpath(file);
  if (!(await fs.stat(real)).isFile() || real.includes(path.delimiter) || /[\n\r]/.test(real))
    throw Error('Unsupported executable path.');
  if (process.platform === 'win32' && !/\.exe$/i.test(real)) throw Error('Please select an .exe file.');
  await fs.access(real, constants.X_OK);
  return real;
}
async function discover() {
  const home=os.homedir(), win=process.platform==='win32';
  const localDirs=[path.join(home,'.cargo','bin'),path.join(home,'.local','bin')];
  const gitPaths=win ? [path.join(process.env.ProgramFiles||'C:\\Program Files','Git','cmd','git.exe')]
    : ['/opt/homebrew/bin/git','/usr/local/bin/git','/usr/bin/git'];
  const cliPaths=localDirs.map(dir=>path.join(dir,win?'git-bolt.exe':'git-bolt'));
  if (!win) cliPaths.push('/opt/homebrew/bin/git-bolt','/usr/local/bin/git-bolt','/usr/bin/git-bolt');
  async function first(paths) {
    for (const p of paths) {
      try {return await executable(p);} catch { /* Continue to the next fixed location. */ }
    }
  }
  return {git:await first(gitPaths),bolt:await first(cliPaths)};
}
function capabilities(version, usage, enableHelp = '') {
  if (!/^git-bolt \d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version)) return 'unknown';
  if (/\bgit bolt verify\b/.test(usage) && /\bgit bolt scan\b/.test(usage)
      && /--stamp-commits\b/.test(enableHelp) && /--local\b/.test(enableHelp))
    return 'explicit';
  if (/^git-bolt 1\.\d+\.\d+(?:\+[0-9a-f]{7,64})?$/.test(version)
      && /git bolt enable[^\n]*--local/.test(usage)
      && /git bolt check[^\n]*--strict/.test(usage) && !/git bolt scan\b/.test(usage))
    return 'legacy';
  return 'unknown';
}
// Classify exits before parsing output. Never forward CLI diagnostics to shared logs.
const verificationExits=[0,1,2,3,4];
const findings=new Map([
  [2,'Git Bolt reported a digest mismatch or other integrity disagreement. Stop and investigate the cause.'],
  [3,'A Git Bolt file is damaged or unreadable. Preserve it and review git bolt doctor locally before any repair.'],
  [4,'Git Bolt reported proof of a hash collision. Stop, preserve the evidence and verify independently.']
]);
function publicFinding(error) {
  return findings.get(error?.boltExit);
}
function checkFinding(code,version) {
  if(code>=3 && !/^git-bolt 4\./.test(version))
    throw Error('Unexpected verification exit. Review the selected CLI.');
  if(findings.has(code))throw Object.assign(Error(findings.get(code)),{boltExit:code});
}
function validateCheck(code, stdout, head, version) {
  let obj;
  try { obj = JSON.parse(stdout); } catch { throw Error('Strict check did not return JSON.'); }
  if (!obj || obj.profile !== 'git-bolt-blake3-v1' || obj[head.length===64?"commit_sha256":"commit_sha1"] !== head)
    throw Error('The verification result does not identify the final HEAD.');
  if (/^git-bolt [34]\./.test(version) && !Object.hasOwn(obj,'v3'))
    throw Error('Missing v3 verification data. Check the selected CLI.');
  if (Object.hasOwn(obj,'v3')) {
    const v=obj.v3;
    if (v?.profile!=='git-bolt-blake3-v3')throw Error('Unexpected v3 verification profile.');
    if (v.status==='copied'||v.status==='partial')
      throw Error('Git Bolt reported incomplete or copied v3 links. Review coverage of the current commit.');
    const empty=v.status==='none' && v.records===0 && v.current===false && v.verified===false;
    const covered=v.status==='verified' && v.records===1 && v.current===true && v.verified===true &&
      v.ambiguous===false && v.tree_checked===true && /^[0-9a-f]{64}$/.test(v.digest) &&
      Array.isArray(v.parents) && v.parents.every(p=>p==='verified');
    if (obj.status==='verified' && !(covered || (empty && v.legacy_verified===true)) ||
        obj.status==='absent' && !(empty && v.legacy_verified===false))
      throw Error('Inconsistent v3 verification result. Review the selected CLI.');
  }
  if (obj.status === 'absent' && code === 1) return 'absent';
  if (obj.status === 'verified' && code === 0 && /^[0-9a-f]{64}$/.test(obj.blake3)
      && obj.ancestry?.kind === 'complete_to_roots') return 'verified';
  throw Error('Unexpected verification result. Review the repository and policy.');
}
function invoke(file, args, cwd, env, allowed = [0]) {
  return new Promise((resolve, reject) => {
    execFile(file,args,{cwd,env,encoding:'utf8',timeout:30000,maxBuffer:256*1024,
      windowsHide:true,shell:false},(err,out,diagnostics) => {
      const code = err ? err.code : 0;
      if (err?.killed || !allowed.includes(code)) {
        const detail = (diagnostics || err?.message || '').slice(0,440)
          .replace(/[\x00-\x1f\x7f]/g,' ').trim();
        reject(Error(path.basename(file)+' '+args[0]+' failed ('+code+'). '+detail));
      } else resolve({code,out:out.trim(),err:diagnostics.trim()});
    });
  });
}
function cleanEnvironment(root, git) {
  const base = process.platform === 'win32'
    ? [process.env.SystemRoot+'\\System32', process.env.SystemRoot]
    : ['/usr/bin','/bin','/usr/sbin','/sbin'];
  const env = {
    PATH:[path.dirname(git), ...base].join(path.delimiter), HOME:root,
    TMPDIR:root, TMP:root, TEMP:root, USERPROFILE:root, XDG_CONFIG_HOME:path.join(root,'config'),
    XDG_DATA_HOME:path.join(root,'data'), XDG_CACHE_HOME:path.join(root,'cache'),
    GIT_CONFIG_GLOBAL:path.join(root,'global.gitconfig'), GIT_CONFIG_NOSYSTEM:'1',
    GIT_CEILING_DIRECTORIES:root, GIT_TERMINAL_PROMPT:'0', GIT_ALLOW_PROTOCOL:'file',
    GIT_AUTHOR_NAME:'First Commit Lab', GIT_AUTHOR_EMAIL:'trial@example.invalid',
    GIT_COMMITTER_NAME:'First Commit Lab', GIT_COMMITTER_EMAIL:'trial@example.invalid',
    GIT_AUTHOR_DATE:'2026-01-01T12:00:00Z',GIT_COMMITTER_DATE:'2026-01-01T12:00:00Z',
    LC_ALL:'C', LANG:'C'
  };
  if (process.platform === 'win32') {
    env.SystemRoot=process.env.SystemRoot;
    env.APPDATA=path.join(root,'config'); env.LOCALAPPDATA=path.join(root,'data');
    env.PATHEXT='.EXE;.COM';
  }
  return env;
}
async function trial(gitFile, boltFile) {
  const git = await executable(gitFile), bolt = await executable(boltFile);
  if (!/^git(?:\.exe)?$/i.test(path.basename(git))) throw Error('Select the git executable.');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bolt-trial-'));
  const env=cleanEnvironment(root,git);
  const g=(cwd,args,ok)=>invoke(git,args,cwd,env,ok);
  const b=(cwd,args,ok)=>invoke(bolt,args,cwd,env,ok);
  try {
    const gitVersion=(await g(root,['--version'])).out;
    const version=(await b(root,['--version'])).out;
    const usage=(await b(root,['--help'])).out;
    const help=/git bolt scan\b/.test(usage)
      ? (await b(root,['help','enable'],[0,1])).out : '';
    const mode=capabilities(version,usage,help);
    if (mode==='unknown') throw Error('Unrecognized CLI capabilities. No hooks installed.');
    const seed=path.join(root,'seed');
    const template=path.join(root,'empty');
    await fs.mkdir(template);
    await g(root,['init','-q','--object-format=sha1','-b','main','--template='+template,seed]);
    const list=await g(seed,['hook','list','-h'],[0,1,129]);
    if (!(list.out+list.err).includes('git hook list')) throw Error('Git lacks the native hooks needed for this trial.');
    await fs.writeFile(path.join(seed,'example.txt'),'Local example\n');
    await g(seed,['add','--','example.txt']);
    await g(seed,['commit','-qm','Seed']);
    const rows=[];
    for (const kind of ['clean','default',...(mode==='explicit'?['stamp']:[])]) {
      const cwd=path.join(root,kind);
      await g(root,['clone','-q','--no-local','--template='+template,seed,cwd]);
      if (kind!=='clean') await b(cwd,['enable','--local',...(kind==='stamp'?['--stamp-commits']:[])]);
      const hooks=[];
      for (const hook of ['reference-transaction','post-commit','post-merge','post-rewrite']) {
        const r=await g(cwd,['hook','list','--show-scope',hook],[0,1]);
        if (r.out.split(/\r?\n/).some(line=>line.trim().split(/\s+/).join(' ')==='local bolt-'+hook)) hooks.push(hook);
      }
      await fs.appendFile(path.join(cwd,'example.txt'),'First contribution\n');
      await g(cwd,['add','--','example.txt']);
      const written=await g(cwd,['commit','-m','First contribution']);
      const head=(await g(cwd,['rev-parse','HEAD'])).out;
      if (!/^[0-9a-f]{40}$/.test(head)) throw Error('Unexpected commit ID.');
      const printed=written.out.match(/^\[main ([0-9a-f]+)\]/)?.[1] || null;
      const response=await b(cwd,['check','HEAD','--strict','--no-shallow','--json'],verificationExits);
      checkFinding(response.code,version);
      const status=validateCheck(response.code,response.out,head,version);
      const stamp=kind==='stamp'||(kind==='default' && mode==='legacy');
      const expected=stamp?'verified':'absent';
      const count=kind==='clean'?0:stamp?4:1;
      const correctHooks=hooks.length===count && (count!==1 || hooks[0]==='reference-transaction');
      const expectedId=stamp?head!==rows[0].head:!rows.length || rows[0].head===head;
      rows.push({kind,hooks,status,expected,head,printed,
        matches:status===expected && correctHooks && expectedId});
    }
    return {gitVersion,version,mode,rows,passed:rows.every(r=>r.matches)};
  } finally {
    await fs.rm(root,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
}
function format(report) {
  const names={clean:'Fresh clone',default:'enable --local',stamp:'enable --local --stamp-commits'};
  const lines=['Git Bolt | First commit trial',report.gitVersion+'  /  '+report.version,''];
  for (const r of report.rows) {
    lines.push(names[r.kind]+'  |  '+r.hooks.length+' local hook(s)',
      '  Strict verification: '+r.status+' (expected '+r.expected+')',
      '  Git printed '+(r.printed||'unknown')+'  /  final HEAD '+r.head.slice(0,12),'');
  }
  lines.push(report.passed?'Expected behavior confirmed.':'Unexpected result. Review before enabling hooks.',
    'Absent means no commit stamp. It is expected in verification-only mode.',
    'Only sample repositories were used. All temporary data was removed.');
  return lines.join('\n');
}
module.exports={verificationExits,checkFinding,publicFinding,invoke,trial,format,capabilities,validateCheck,cleanEnvironment,executable,discover};
if (require.main === module) {
  const [git,bolt,flag]=process.argv.slice(2);
  if (!git || !bolt || (flag && flag!=='--json')) {
    console.error('Usage: node trial.js /absolute/path/to/git /absolute/path/to/git-bolt [--json]');
    process.exitCode=2;
  } else trial(git,bolt).then(r=>{
    console.log(flag?JSON.stringify(r,null,2):format(r));
    if (!r.passed) process.exitCode=1;
  }).catch(err=>{console.error(err.message);process.exitCode=2;});
}
