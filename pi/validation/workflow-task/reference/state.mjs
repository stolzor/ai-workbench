const own=(o,k)=>Object.hasOwn(o,k);
const object=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
function eventCheck(e){
  if(!object(e)||Object.keys(e).some(k=>!['seq','id','type',...(e.type==='fail'?['error']:[])].includes(k))||!Number.isSafeInteger(e.seq)||e.seq<1||typeof e.id!=='string'||!['start','succeed','fail','cancel'].includes(e.type)||e.type==='fail'&&typeof e.error!=='string')throw Error('event');
}
export function initial(graph){return {seq:0,tasks:Object.fromEntries(graph.map(d=>[d.id,{status:'pending',attempt:0}]))};}
function validate(graph,s){
  if(!object(s)||Object.keys(s).length!==2||!own(s,'seq')||!own(s,'tasks')||!Number.isSafeInteger(s.seq)||s.seq<0||!object(s.tasks)||Object.keys(s.tasks).length!==graph.length)throw Error('state');
  let attempts=0;
  for(const d of graph){const t=s.tasks[d.id];if(!own(s.tasks,d.id)||!object(t)||!own(t,'status')||!own(t,'attempt')||Object.keys(t).some(k=>!['status','attempt','error'].includes(k))||!['pending','running','succeeded','failed','cancelled'].includes(t.status)||!Number.isInteger(t.attempt)||t.attempt<0||t.attempt>d.maxAttempts||own(t,'error')&&typeof t.error!=='string')throw Error('task');
    if(t.status==='pending'&&t.attempt>=d.maxAttempts||['running','succeeded','failed'].includes(t.status)&&(t.attempt===0||d.deps.some(id=>s.tasks[id]?.status!=='succeeded'))||t.status==='failed'&&t.attempt!==d.maxAttempts)throw Error('impossible');attempts+=t.attempt;
  }if(s.seq<attempts)throw Error('sequence');
}
export function apply(graph,state,event){
  validate(graph,state);eventCheck(event);const d=graph.find(d=>d.id===event.id);if(!d||event.seq!==state.seq+1)throw Error('sequence/id');
  const old=state.tasks[d.id],t={...old};
  if(event.type==='start'){if(t.status!=='pending'||d.deps.some(id=>state.tasks[id].status!=='succeeded'))throw Error('start');t.status='running';t.attempt++;delete t.error;}
  else if(event.type==='cancel'){if(!['pending','running'].includes(t.status))throw Error('cancel');t.status='cancelled';}
  else {if(t.status!=='running')throw Error('completion');if(event.type==='succeed')t.status='succeeded';else{t.status=t.attempt<d.maxAttempts?'pending':'failed';t.error=event.error;}}
  return {seq:event.seq,tasks:{...state.tasks,[d.id]:t}};
}
export function encode(events){if(!Array.isArray(events))throw Error('events');events.forEach((e,i)=>{eventCheck(e);if(e.seq!==i+1)throw Error('sequence');});return JSON.stringify(events);}
export function replay(graph,text){const events=JSON.parse(text);encode(events);return events.reduce((s,e)=>apply(graph,s,e),initial(graph));}
