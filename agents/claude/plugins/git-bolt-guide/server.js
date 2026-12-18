'use strict';
// Stdio MCP server. No commands to modify Git, download tools or read file contents for the model.
const path=require('node:path'),fs=require('node:fs/promises');
const core=require('./lib/core'),rel=require('./lib/release'),{discover,publicFinding}=require('./lib/trial');
const protocols=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const props={repository:{type:'string',description:'Absolute root of one trusted local repository the user selected.'}};
const schema=(properties)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const tool=(name,description,properties)=>({name,description,inputSchema:schema(properties),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
const tools=[
  tool('git_bolt_guide','Explain the Git Bolt opt-in flow and how to undo it. No machine access.',{}),
  tool('git_bolt_status','Read Git version, native hook state and history availability in a trusted repository. Does not run Git Bolt.',props),
  tool('git_bolt_check_head','Check final HEAD using only a preview-approved binary. Ask before sharing even the short commit ID with the model.',props)
];
const guidance=[
  'In a trusted project, use Review Before Committing in the editor to inspect setup before your first commit. Keep activation a separate decision.',
  'Confirm the developer selected this repository and agrees to share minimal status with the agent. Do not enable anything implicitly.',
  'Use Git Bolt Preview in a trusted local editor. Try a disposable repository first. Require a full history for a strict result.',
  'Git Bolt 2.x, 3.x or 4.x enables verification by default. New local commits stay unstamped unless stamping is selected or inherited from existing hooks.',
  'Confirm CI compatibility before enabling stamping. A Git Bolt 2.x verifier cannot read the new links written by 3.x or 4.x.',
  'Stamping changes new commit IDs and can prompt for an extra signature. It affects terminal and editor commits even when the editor is closed.',
  'Use an explicit opt-in for each repository. Leave any existing hooks alone and investigate incomplete or inherited configurations.',
  'Use Check Final HEAD after committing. Verified only addresses the declared digest and history. Identity and code safety require separate checks.',
  'Undo Setup in each managed repository before uninstalling the editor extension or removing the binary. Previously stamped commits remain.'
];
async function execute(name,args={}) {
  const def=tools.find(x=>x.name===name);
  if(!def || !args || Array.isArray(args) || typeof args!=='object' ||
      Object.keys(args).some(k=>!Object.hasOwn(def.inputSchema.properties,k)))throw Error('Invalid request.');
  if(name==='git_bolt_guide')return {steps:guidance};
  if(typeof args.repository!=='string' || !path.isAbsolute(args.repository) || args.repository.length>4096)
    throw Error('Choose a trusted absolute repository root.');
  const root=await fs.realpath(args.repository),dot=path.join(root,'.git');
  if(!(await fs.lstat(dot)).isDirectory())throw Error('Use a standard, independent Git working tree.');
  const {git,bolt}=await discover();
  const ctx=await core.gitRoot(root,git);
  const state=await core.inspect(ctx),rec=await core.receipt(ctx);
  let pin;
  try{pin=rel.release();}catch{}
  const managed=!!pin && await rel.exists(pin.dest) && await rel.fileDigest(pin.dest)===pin.sha256;
  if(name==='git_bolt_status'){
    const {version,native,mode,scopes,partial,shallow,signing}=state;
    const action=(!native || shallow || partial)?'Review Git version and checkout depth.':
      mode!=='off'||rec?'Review the existing setup without adding hooks.':
      managed||bolt?'Offer a disposable trial, then ask for the desired mode.':'Offer a verified install or locally trusted executable in the editor.';
    return {version,native,mode,scopes,partial,shallow,signing,hasCommit:!!state.head,
      binaryDetected:!!bolt||managed,managedHashMatches:managed,setupRecorded:!!rec,next:action};
  }
  if(!rec && !managed)throw Error('No approved binary. Use a verified install or the editor opt-in first.');
  if(rec && (state.mode!==rec.mode || state.scopes.join(',')!=='local'))throw Error('Review changed hook settings in the editor.');
  const cli=await core.probe(ctx,rec?.bolt||pin.dest,rec?.digest||pin.sha256);
  const {status,head}=await core.current(ctx,cli);
  return {status,head:head?.slice(0,12)||null,scope:'Final HEAD only. A stamp does not establish author identity.'};
}
function result(value,isError=false) {return {content:[{type:'text',text:JSON.stringify(value)}],isError};}
async function respond(req){
  if(!req || req.jsonrpc!=='2.0'||typeof req.method!=='string')return {jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}};
  if(!Object.hasOwn(req,'id'))return;
  const reply={jsonrpc:'2.0',id:req.id},p=req.params||{};
  if(req.method==='initialize') reply.result={protocolVersion:protocols.includes(p.protocolVersion)?p.protocolVersion:protocols[0],
    serverInfo:{name:'git-bolt-guide',version:'0.6.1'},capabilities:{tools:{listChanged:false}}};
  else if(req.method==='ping')reply.result={};
  else if(req.method==='tools/list')reply.result={tools};
  else if(req.method==='tools/call'){
    try{reply.result=result(await execute(p.name,p.arguments));}
    catch(e){
      const msg=publicFinding(e)??(
        /No approved binary/.test(e.message)?'No approved Git Bolt binary. Use the editor to verify one first.':
        'Review the selected repository, approved binary and full history locally. No configuration was changed.');
      reply.result=result({error:msg},true);
    }
  }else reply.error={code:-32601,message:'Unknown method'};
  return reply;
}
async function listen(){
  const lines=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
  for await(const line of lines){
    if(!line.trim())continue;
    let response;
    try{if(line.length>16384)throw Error();response=await respond(JSON.parse(line));}
    catch{response={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}};}
    if(response)process.stdout.write(JSON.stringify(response)+'\n');
  }
}
module.exports={respond,execute};
if(require.main===module)listen().catch(()=>{process.exitCode=1;});
