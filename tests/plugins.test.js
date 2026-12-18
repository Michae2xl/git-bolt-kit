'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const {fixture,git,one}=require('./fixture');
const {enable}=require('../editor/setup');
function send(host,requests) {
  const root=path.resolve(__dirname,'../agents',host,'plugins/git-bolt-guide');
  const conf=JSON.parse(fs.readFileSync(path.join(root,'.mcp.json'),'utf8')).mcpServers['git-bolt-guide'];
  assert.equal(conf.type,'stdio');assert.equal(conf.command,'node');
  const file=conf.args[0].replace(host==='codex'?'$'+'{PLUGIN_ROOT}':'$'+'{CLAUDE_PLUGIN_ROOT}',root);
  const r=spawnSync(process.execPath,[file],{encoding:'utf8',input:requests.map(e=>JSON.stringify(e)).join('\n')+'\n',timeout:30000});
  assert.equal(r.status,0,r.stderr);assert.equal(r.stderr,'');
  return r.stdout.trim().split('\n').map(e=>JSON.parse(e));
}
const request=(id,method,params)=>({jsonrpc:'2.0',id,method,params});
const call=(id,name,args)=>request(id,'tools/call',{name,arguments:args});
const body=r=>JSON.parse(r.result.content[0].text);
for(const host of ['claude','codex']){
  test(host+' stdio initializes and exposes exactly three diagnostic tools',()=>{
    const r=send(host,[request(1,'initialize',{protocolVersion:'2025-06-18'}),request(undefined,'notifications/initialized'),
      request(2,'tools/list'),call(3,'git_bolt_guide',{}),call(4,'enable',{}),call(5,'git_bolt_status',{repository:'relative',executable:'/tmp/file'})]);
    assert.equal(r.length,5);assert.equal(r[0].result.protocolVersion,'2025-06-18');
    assert.equal(r[0].result.serverInfo.version,require('../editor/package.json').version);
    assert.deepEqual(r[1].result.tools.map(x=>x.name),['git_bolt_guide','git_bolt_status','git_bolt_check_head']);
    assert.ok(r[1].result.tools.every(x=>x.annotations.readOnlyHint));
    assert.ok(body(r[2]).steps.length>3);assert.equal(r[3].result.isError,true);assert.equal(r[4].result.isError,true);
  });
  for(const [version,bin] of [['1.1',one],['4.0',process.env.BOLT_4]])test(
    host+' '+version+' reports minimal data, refuses unapproved checks and verifies an opted-in setup',{skip:!git||!bin},async t=>{
    const {repo,cfg,cli,ctx,commit}=await fixture(t,bin);
    const args={repository:repo},check=call(2,'git_bolt_check_head',args),status=call(1,'git_bolt_status',args);
    const orig=fs.readFileSync(cfg);
    const before=send(host,[status,check]);
    assert.equal(body(before[0]).mode,'off');assert.equal(before[1].result.isError,true);assert.deepEqual(fs.readFileSync(cfg),orig);
    await enable(ctx,cli,'stamp');const tip=await commit('private subject not sent');
    const saved=fs.readFileSync(cfg);const after=send(host,[status,check]);
    assert.equal(body(after[0]).mode,'stamp');assert.equal(body(after[1]).status,'verified');assert.equal(body(after[1]).head,tip.slice(0,12));
    assert.deepEqual(fs.readFileSync(cfg),saved);
    for(const secret of [repo,tip,'private subject','preview@example.invalid'])assert.ok(!JSON.stringify(after).includes(secret));
  });
}
