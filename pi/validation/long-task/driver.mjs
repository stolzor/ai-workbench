import {spawn,spawnSync} from 'node:child_process';
import {cp,mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const owned=['queue.mjs','store.mjs','cli.mjs'];
const protectedFiles=['CONTRACT.md','acceptance.test.mjs','package.json'];
const parse=text=>text.split('\n').filter(Boolean).map(l=>JSON.parse(l));
const calls=entries=>entries.flatMap(e=>e.message?.role==='assistant' && Array.isArray(e.message.content)?e.message.content.filter(c=>c.type==='toolCall'):[]);
export async function fixture(base=process.env.TMPDIR || tmpdir()) { const dir=await mkdtemp(resolve(base,'pi-long-task-'));await cp(resolve(here,'fixture'),dir,{recursive:true});return dir; }
export async function verify(directory) {
  // Verifier runs outside the model workspace, from pristine package/tests and final source bytes.
  const staging=await mkdtemp(resolve(process.env.TMPDIR || tmpdir(),'pi-long-verifier-'));
  try {
    for(const name of protectedFiles) await cp(resolve(here,'fixture',name),resolve(staging,name));
    for(const name of owned) await cp(resolve(directory,name),resolve(staging,name));
    const env={...process.env};delete env.NODE_TEST_CONTEXT;
    const r=spawnSync(process.execPath,['--test','--test-reporter=tap','acceptance.test.mjs'],{cwd:staging,env,encoding:'utf8',timeout:30_000,maxBuffer:2**20});
    return {exit:r.status,signal:r.signal,error:r.error?.message,output:(r.stdout??'')+(r.stderr??'')};
  } finally { await rm(staging,{recursive:true,force:true}); }
}
export function evidence(parent,{verifierExit,integrity,exit,aborted=false,traceComplete=true}={}) {
  const toolCalls=calls(parent), delegations=toolCalls.filter(c=>c.name==='subagent');
  const runs=parent.filter(e=>e.customType==='subagents:record').map(e=>e.data);
  const ids=[...new Set(runs.map(r=>r.id).filter(id=>typeof id==='string'))];
  const resumes=delegations.filter(c=>c.arguments?.resume).map(c=>c.arguments.resume);
  const parentEdits=[],unknownCommands=[];
  for(const call of toolCalls) {
    const a=call.arguments??{};
    if(['write','edit','apply_patch','patch'].includes(call.name)) {
      const serialized=JSON.stringify(a);
      if(owned.some(name=>serialized.includes(name))) parentEdits.push({id:call.id,name:call.name,arguments:a});
      else if(protectedFiles.some(name=>serialized.includes(name))) parentEdits.push({id:call.id,name:call.name,protected:true});
    } else if(call.name==='bash') {
      const command=a.command??'';
      // A deliberately narrow evidence recognizer, NOT shell parsing or security enforcement.
      if(!/^node --test acceptance\.test\.mjs\s*$/.test(command) && !/^npm test\s*$/.test(command)) unknownCommands.push({id:call.id,command});
    } else if(!['read','grep','find','ls','subagent','ask_parent'].includes(call.name)) unknownCommands.push({id:call.id,tool:call.name});
  }
  const repairCounts=Object.fromEntries(ids.map(id=>[id,resumes.filter(x=>x===id).length]));
  const gates={finalVerifier:verifierExit===0,delegation:ids.length>=2 && delegations.filter(c=>!c.arguments?.resume).length>=2,terminalWorkers:ids.length>=2 && ids.every(id=>runs.filter(r=>r.id===id).at(-1)?.status==='completed'),integrity:integrity===true,parentOwnership:parentEdits.length===0 && unknownCommands.length===0 && traceComplete,repairLimit:resumes.length<=3,lifecycle:exit?.code===0 && !aborted};
  return {status:Object.values(gates).every(Boolean)?'pass':'inconclusive',gates,workerIds:ids,resumeIds:resumes,repairCounts,parentEdits,unknownCommands,verifierExit,exit,aborted,returnObservation:resumes.length?'Resumes observed; inspect transcripts to distinguish repair from continuation.':'No return/resume observed.',warnings:['Trace recognition is observational, not a sandbox or adversarial write attestation.','Unrecognized parent shell/tool activity makes ownership inconclusive.','Resume counts are an upper-bound repair proxy; inspect transcripts for actual repair rounds.'],coverage:'Print JSON parent and persisted worker sessions. TUI only startup tested elsewhere; no long-task TUI coverage.'};
}
export async function summarize(directory,lifecycle) {
  directory=resolve(directory);const artifacts=resolve(directory,'artifacts');await mkdir(artifacts,{recursive:true});
  const previous=JSON.parse(await readFile(resolve(artifacts,'summary.json'),'utf8').catch(()=>'{}'));
  const errors=[];let parent=[];
  try {parent=parse(await readFile(resolve(artifacts,'parent.jsonl'),'utf8'));}catch(e){errors.push('parent trace: '+e.message);}
  const workers=[];
  for(const e of parent.filter(e=>e.customType==='subagents:record')) {
    const {id,outputFile}=e.data??{};if(!id || workers.some(w=>w.id===id))continue;
    let valid=false;
    try {const text=await readFile(outputFile,'utf8');await writeFile(resolve(artifacts,`worker-${workers.length}.jsonl`),text);valid=parse(text).some(e=>e.type==='session');if(!valid)errors.push(`worker ${id}: not a session transcript`);}catch(e){errors.push(`worker ${id}: ${e.message}`);}
    workers.push({id,source:outputFile,valid});
  }
  let integrity=true;
  for(const name of protectedFiles) {try{if(! (await readFile(resolve(directory,name))).equals(await readFile(resolve(here,'fixture',name))))integrity=false;}catch{integrity=false;}}
  let verifier={exit:null,output:''};try{verifier=await verify(directory);}catch(e){errors.push('verifier: '+e.message);}
  await writeFile(resolve(artifacts,'final-verifier.txt'),verifier.output);
  const life=lifecycle??previous;
  const summary={...evidence(parent,{verifierExit:verifier.exit,integrity,exit:life.exit,aborted:life.aborted,traceComplete:errors.length===0 && workers.length>=2 && parent.some(e=>e.type==='session')}),workers,errors,timing:life.timing??null,verifierError:verifier.error??null};
  await writeFile(resolve(artifacts,'summary.json'),JSON.stringify(summary,null,2));return summary;
}
export async function live(model,{timeoutMs=900_000}={}) {
  if(process.env.PI_VALIDATION_LIVE!=='approved' || !model)throw Error('Requires PI_VALIDATION_LIVE=approved and explicit provider/model');
  if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>900_000)throw Error('timeout must be >0 and <=15 minutes');
  const {launchArgs}=await import('../../integration/launch.mjs');
  const directory=await fixture(),artifacts=resolve(directory,'artifacts');await mkdir(artifacts);
  const prompt=await readFile(resolve(here,'scenario.md'),'utf8');
  const args=launchArgs(['--mode','json','--print','--session',resolve(artifacts,'parent.jsonl'),'--model',model,prompt]);
  await writeFile(resolve(artifacts,'metadata.json'),JSON.stringify({model,directory,timeoutMs,args:args.slice(0,-1),safety:'Not sandboxed; fixture-only instruction; no credentials read by driver'},null,2));
  console.error(`Long task fixture/artifacts: ${directory}`);
  const started=Date.now();const child=spawn(process.execPath,args,{cwd:directory,detached:true,stdio:['ignore','pipe','pipe']});
  const buffers={stdout:[],stderr:[]};let aborted=false,size=0,escalation;
  const kill=signal=>{try{process.kill(-child.pid,signal);}catch{}};
  const abort=()=>{aborted=true;kill('SIGTERM');escalation??=setTimeout(()=>kill('SIGKILL'),2000);};
  const timer=setTimeout(abort,timeoutMs);
  for(const key of ['stdout','stderr'])child[key].on('data',chunk=>{size+=chunk.length;if(size>32*2**20)abort();else buffers[key].push(chunk);});
  process.on('SIGINT',abort);process.on('SIGTERM',abort);
  let exit;try{exit=await new Promise(res=>{child.on('error',e=>res({code:null,error:e.message}));child.on('close',(code,signal)=>res({code,signal}));});}
  finally{clearTimeout(timer);clearTimeout(escalation);kill('SIGKILL');process.off('SIGINT',abort);process.off('SIGTERM',abort);for(const key of ['stdout','stderr'])await writeFile(resolve(artifacts,`${key}.jsonl`),Buffer.concat(buffers[key]));}
  const timing={startedAt:new Date(started).toISOString(),finishedAt:new Date().toISOString(),elapsedMs:Date.now()-started};
  return {directory,summary:await summarize(directory,{exit,aborted,timing})};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [command,arg]=process.argv.slice(2);
  if(command==='fixture')console.log(await fixture());
  else if(command==='live'){const result=await live(arg);console.log(JSON.stringify(result,null,2));process.exitCode=result.summary.status==='pass'?0:1;}
  else if(command==='summarize' && arg){const s=await summarize(arg);console.log(JSON.stringify(s,null,2));process.exitCode=s.status==='pass'?0:1;}
  else throw Error('Usage: node validation/long-task/driver.mjs fixture | live provider/model | summarize DIR');
}
