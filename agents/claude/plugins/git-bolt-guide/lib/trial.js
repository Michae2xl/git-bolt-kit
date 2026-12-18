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
module.exports={executable,discover,invoke,validateCheck,capabilities,verificationExits,checkFinding,publicFinding};
