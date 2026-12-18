'use strict';
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');

const crypto=require('node:crypto');
const pins=require('./releases.json');
const maximum=64*1024*1024;
const dataDir=()=>path.join(os.homedir(),'.local','share','git-bolt-preview');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function release(target=process.platform+'-'+process.arch) {
  const pin=pins.assets[target];
  if(!pin || ![pin.sha256,pin.blake3].every(s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s))) throw Error('No vetted build for this system. Select your own trusted Git Bolt executable.');
  return {...pin,url:pins.url+pin.name,version:pins.version,
    dest:path.join(dataDir(),'bin',pins.version,target,target.startsWith('win32')?'git-bolt.exe':'git-bolt')};
}
async function fileDigest(file) {
  const st=await fs.lstat(file);
  if(!st.isFile() || st.size>maximum) throw Error('Expected a regular local binary under 64 MiB.');
  return hash(await fs.readFile(file));
}
async function exists(file) {
  try{await fs.lstat(file);return true;}catch(e){if(e.code!=='ENOENT') throw e;return false;}
}
module.exports={release,fileDigest,exists,hash,dataDir};
