import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,rm,writeFile,mkdir,readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fixture,verify,evidence,readonlyShell,summarize} from './driver.mjs';
const here=dirname(fileURLToPath(import.meta.url));
test('pristine baseline fails externally; reference passes all acceptance',async()=>{
  const dir=await fixture();
  try{
    const red=await verify(dir);assert.notEqual(red.exit,0);assert.match(red.output,/TODO/);
    for(const name of ['graph.mjs','state.mjs','runner.mjs'])await cp(resolve(here,'reference',name),resolve(dir,name));
    const green=await verify(dir);assert.equal(green.exit,0,green.output);assert.match(green.output,/# tests 31/);
    await writeFile(resolve(dir,'acceptance.test.mjs'),'throw Error("tampered")');
    const external=await verify(dir);assert.equal(external.exit,0,external.output);
    await mkdir(resolve(dir,'artifacts'));const summary=await summarize(dir,{exit:{code:0}});assert.equal(summary.gates.integrity,false);assert.equal(summary.status,'inconclusive');
  }finally{await rm(dir,{recursive:true,force:true});}
});
const call=(name,args={})=>({message:{role:'assistant',content:[{type:'toolCall',id:name,name,arguments:args}]}});
const trace=()=>[{type:'session'},call('read',{path:'graph.mjs'}),call('bash',{command:'node --test acceptance.test.mjs'}),call('subagent',{}),call('subagent',{}),...['one','two'].map(id=>({customType:'subagents:record',data:{id,status:'completed'}}))];
const options={verifierExit:0,integrity:true,exit:{code:0},traceComplete:true};
test('native steering/results and normal inspections are recognized',()=>{
  const r=evidence([...trace(),call('bash',{command:'pwd && ls -la; cat CONTRACT.md | head -n 60'}),call('steer_subagent',{id:'one',message:'Clarify contract'}),call('get_subagent_result',{id:'one'})],options);
  assert.equal(r.status,'pass');assert.equal(r.steerCount,1);assert.equal(r.resumeCount,0);assert.equal(r.unknownCommands.length,0);assert.match(r.ownershipObservation,/not ownership proof/);
});
test('unknown shell is manual review, direct writes distinct',()=>{
  const r=evidence([...trace(),call('bash',{command:'python3 tool.py'})],options);assert.equal(r.status,'inconclusive');assert.equal(r.gates.noDirectParentEditSeen,true);assert.equal(r.gates.shellReview,false);
  const w=evidence([...trace(),call('edit',{path:'state.mjs'})],options);assert.equal(w.gates.noDirectParentEditSeen,false);
});
test('read recognizer does not broadly accept shell',()=>{
  for(const s of ['pwd','ls -la','cat CONTRACT.md','rg TODO .','node --test acceptance.test.mjs','npm test',"sed -n '1,200p' graph.mjs",'cd /some/path && ls'])assert.equal(readonlyShell(s),true,s);
  for(const s of ['ls > state.mjs','ls & touch state.mjs','echo x >> runner.mjs','node -e "write()"','find . -delete','rg --pre=evil x','cat $(touch state.mjs)','sed -i x state.mjs','git show --output=state.mjs'])assert.equal(readonlyShell(s),false,s);
});
test('lifecycle trace completeness and correction gates fail closed',()=>{
  assert.equal(evidence(trace(),{...options,traceComplete:false}).status,'inconclusive');
  assert.equal(evidence(trace(),{...options,aborted:true}).gates.lifecycle,false);
  assert.equal(evidence([...trace(),...Array.from({length:4},()=>call('steer_subagent',{}))],options).gates.repairLimit,false);
});
