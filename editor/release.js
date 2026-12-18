'use strict';
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const https=require('node:https');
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
function permitted(url) {
  const u=new URL(url);
  return u.protocol==='https:' && !u.username && !u.password && !u.port &&
    ['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(u.hostname);
}
function download(url,left=3) {
  return new Promise((resolve,reject)=>{
    if(left<0 || !permitted(url)) return reject(Error('Unapproved release redirect.'));
    const request=https.get(url,{headers:{'User-Agent':'git-bolt-preview/0.6'},signal:AbortSignal.timeout(45000)},res=>{
      res.on('error',reject);
      if([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        res.destroy();
        try {resolve(download(new URL(res.headers.location,url).href,left-1));} catch(e){reject(e);}
        return;
      }
      if(res.statusCode!==200 || Number(res.headers['content-length']||0)>maximum) {
        res.destroy();return reject(Error('Download refused. Check the release or import its binary offline.'));
      }
      let size=0;const chunks=[];
      res.on('data',buf=>{
        size+=buf.length;
        if(size>maximum) {res.destroy(Error('Release is too large.'));return;}
        chunks.push(buf);
      });
      res.on('end',()=>resolve(Buffer.concat(chunks)));
    });
    request.on('error',reject);
  });
}
async function fileDigest(file) {
  const st=await fs.lstat(file);
  if(!st.isFile() || st.size>maximum) throw Error('Expected a regular local binary under 64 MiB.');
  return hash(await fs.readFile(file));
}
async function exists(file) {
  try{await fs.lstat(file);return true;}catch(e){if(e.code!=='ENOENT') throw e;return false;}
}
async function privateDir(dir) {
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  const st=await fs.lstat(dir);
  if(!st.isDirectory() || (process.platform!=='win32' && (st.uid!==process.getuid() || (st.mode & 0o022)!==0)))
    throw Error('A private user-owned directory is required.');
}
async function putVerified(bytes,expected,dest) {
  if(!Buffer.isBuffer(bytes) || !bytes.length || bytes.length>maximum || hash(bytes)!==expected)
    throw Error('SHA-256 mismatch or invalid size. No executable was installed.');
  const dir=path.dirname(dest);
  await privateDir(dir);
  if(await exists(dest)) {
    if(await fileDigest(dest)!==expected) throw Error('An unrelated file occupies the installation path. It was left intact.');
    return dest;
  }
  const tmp=path.join(dir,'.candidate-'+crypto.randomUUID());
  try {
    await fs.writeFile(tmp,bytes,{flag:'wx',mode:0o600});
    if(await fileDigest(tmp)!==expected) throw Error('On-disk checksum mismatch.');
    await fs.chmod(tmp,0o700);
    await fs.link(tmp,dest); // Never replace an existing binary, even in a race.
    return dest;
  } finally { await fs.rm(tmp,{force:true}); }
}
async function install(file,dir) {
  const spec=release();
  let data;
  if(file) {
    if(await fileDigest(file)!==spec.sha256) throw Error('The selected file does not match the pinned release.');
    data=await fs.readFile(file);
  } else data=await download(spec.url);
  return putVerified(data,spec.sha256,dir?path.join(dir,path.basename(spec.dest)):spec.dest);
}
module.exports={dataDir,hash,release,permitted,exists,privateDir,fileDigest,putVerified,install};
