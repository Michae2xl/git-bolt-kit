'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{Readable}=require('node:stream');
const fs=require('node:fs/promises'),path=require('node:path');
const {fixture,git,two}=require('./fixture');
const rel=require('../editor/release'),pins=require('../editor/releases.json');
const {removeBinary}=require('../editor/setup');
const target=process.platform+'-'+process.arch;
test('local import and simulated HTTPS response use the same verification gate',{skip:!two||!git||!pins.assets[target]},async t=>{
  const {bin,dir}=await fixture(t,two);
  const https=require('node:https'),orig=https.get;
  const pin=pins.assets[target],source=await fs.readFile(bin),real=pin.sha256;
  t.after(()=>{https.get=orig;pin.sha256=real;});
  // Use a fixture checksum only inside this isolated test process.
  pin.sha256=rel.hash(source);
  const dest=rel.release().dest,wrong=path.join(dir,'wrong');
  await fs.writeFile(wrong,'invalid');
  await assert.rejects(rel.install(wrong),/does not match/);
  assert.equal(await rel.exists(dest),false);
  assert.equal(await rel.install(bin),dest);
  assert.equal(await rel.fileDigest(dest),pin.sha256);
  await removeBinary();assert.equal(await rel.exists(dest),false);
  let fixtureResponse='redirect';
  https.get=(url,options,respond)=>{
    assert.equal(url,rel.release().url);
    const req=new EventEmitter();
    const res=Readable.from([fixtureResponse==='ok'?source:Buffer.from('bad')]);
    res.statusCode=fixtureResponse==='redirect'?302:200;
    res.headers={location:'https://unapproved.example.invalid/file'};
    process.nextTick(()=>respond(res));return req;
  };
  await assert.rejects(rel.install(),/Unapproved/);
  fixtureResponse='bad';await assert.rejects(rel.install(),/SHA-256/);
  assert.equal(await rel.exists(dest),false);
  fixtureResponse='ok';await rel.install();assert.equal(await rel.fileDigest(dest),pin.sha256);
  await fs.writeFile(dest,'changed');
  await assert.rejects(removeBinary(),/Changed/);
  assert.equal(await fs.readFile(dest,'utf8'),'changed');
});
