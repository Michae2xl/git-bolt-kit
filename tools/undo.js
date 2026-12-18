'use strict';
// Recovery for a removed editor. Requires an explicit, absolute path and --undo.
const c=require('../editor/core'),s=require('../editor/setup');
const {discover}=require('../editor/trial');
async function main(args) {
  const [root,command,gitPath]=args;
  if(!root || args.length>3 || !['--inspect','--undo'].includes(command))
    throw Error('Usage: node tools/undo.js /absolute/path/to/repo --inspect|--undo [/absolute/path/to/git]');
  const ctx=await c.gitRoot(root,gitPath||(await discover()).git);
  const rec=await c.receipt(ctx);
  if(!rec)throw Error('No matching preview setup record.');
  if(command==='--inspect'){
    const state=await s.inspectRemoval(ctx,rec);
    console.log(state==='original'?'The original configuration is intact. Use --undo to remove only the stale record.':
      'Managed block is intact. Mode: '+rec.mode+'. Review current hooks and run again with --undo to remove this block.');
  } else {
    const status=await s.disable(ctx);
    console.log(status.recordOnly?'Stale record removed. Git configuration unchanged.':
      'Preview block removed. Effective state: '+status.mode+'. Existing commits were preserved.');
  }
}
main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
