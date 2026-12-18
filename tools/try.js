'use strict';
const {binaries}=require('../editor/core');
const {trial,format}=require('../editor/trial');
const {fileDigest}=require('../editor/release');
async function main(){
  const {git,bolt}=await binaries();
  if(!git||!bolt)throw Error('Git or Git Bolt missing. Use the verified installer, or pass both trusted absolute paths to editor/trial.js.');
  console.log('Git: '+git+'\nGit Bolt: '+bolt+'\nSHA-256: '+await fileDigest(bolt));
  if(process.argv[2]!=='--run'){console.log('Review both paths first. Pass --run to start a disposable trial.');return;}
  const report=await trial(git,bolt);
  console.log(format(report));if(!report.passed)process.exitCode=1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
