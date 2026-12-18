'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {fixture,git}=require('./fixture');
const {enable,disable}=require('../editor/setup');
const {verifyRange,output}=require('../action');
const four=process.env.BOLT_4;

test('Action summarizes 100 real commits and rejects 101 before checking any', {skip:!four||!git}, async t=>{
  const {repo,ctx,cli,commit,dir}=await fixture(t,four);
  // Load a root and 99 plain descendants in one Git process.
  const input=Array.from({length:100},(_,i)=>[
    'commit refs/heads/main','mark :'+(i+1),
    'committer Example <private@example.invalid> '+(1750000000+i)+' +0000',
    'data 14','secret subject',...(i?['from :'+i]:[]),''
  ].join('\n')).join('\n');
  execFileSync(git,['fast-import','--quiet'],{cwd:repo,env:ctx.env,input});
  const base=(await ctx.run(['rev-parse','HEAD~99'])).out;
  await enable(ctx,cli,'stamp');
  const tip=await commit('sensitive final message');
  const start=performance.now();
  const report=await verifyRange(ctx,cli,base,tip,'report');
  t.diagnostic('100 commits in '+Math.round(performance.now()-start)+' ms');
  assert.equal(report.pass,true);
  assert.deepEqual([report.checked,report.verified,report.absent],[100,1,99]);
  const file=path.join(dir,'summary.md');
  await output(report,{GITHUB_STEP_SUMMARY:file});
  const summary=await fs.readFile(file,'utf8');
  const ids=(await ctx.run(['rev-list','--reverse',base+'..'+tip])).out.split(/\r?\n/);
  const rows=[...summary.matchAll(/^\| .([0-9a-f]{12}). \| (Verified|No stamp) \|$/gm)];
  assert.deepEqual(rows.map(r=>r[1]),ids.map(id=>id.slice(0,12)));
  assert.equal(rows.at(-1)[2],'Verified');
  assert.equal(rows.filter(r=>r[2]==='No stamp').length,99);
  assert.ok(Buffer.byteLength(summary)<8192);
  assert.ok(!summary.includes(tip));
  assert.doesNotMatch(summary,/secret subject|private@example|sensitive final/);
  await disable(ctx);
  const extra=await commit('over the limit');
  const noChecks={...cli,call:()=>assert.fail('oversized ranges must stop early')};
  for(const mode of ['strict','report'])
    await assert.rejects(verifyRange(ctx,noChecks,base,extra,mode),/100 new commits/);
});
