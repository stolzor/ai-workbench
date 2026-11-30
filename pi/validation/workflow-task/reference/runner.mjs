import {initial,apply,encode,replay} from './state.mjs';
export async function run(graph,handler,{concurrency=2,events:history=[],signal=new AbortController().signal,onEvent}={}){
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>8)throw Error('concurrency');
  const events=JSON.parse(encode(history));let state=replay(graph,JSON.stringify(events));
  const active=new Map();let fatal,aborted=false,wake;
  const notify=()=>{wake?.();wake=undefined;};
  const commit=(id,type,error)=>{const e={seq:state.seq+1,id,type,...(type==='fail'?{error}:{})};state=apply(graph,state,e);events.push(e);onEvent?.(e,state);};
  const cancel=()=>{if(aborted||fatal)return;aborted=true;try{for(const d of graph)if(['pending','running'].includes(state.tasks[d.id].status))commit(d.id,'cancel');}catch(e){fatal=e;}notify();};
  signal.addEventListener('abort',cancel);
  try{
    if(signal.aborted)cancel();
    if(!aborted)for(const d of graph)if(state.tasks[d.id].status==='running')commit(d.id,'fail','interrupted');
    while(true){
      if(fatal)throw fatal;
      if(!aborted){
        let changed;do{changed=false;for(const d of graph)if(state.tasks[d.id].status==='pending'&&d.deps.some(id=>['failed','cancelled'].includes(state.tasks[id].status))){commit(d.id,'cancel');changed=true;}}while(changed);
        for(const d of graph){if(active.size>=concurrency)break;if(state.tasks[d.id].status!=='pending'||d.deps.some(id=>state.tasks[id].status!=='succeeded'))continue;
          commit(d.id,'start');if(aborted)break;
          const promise=Promise.resolve().then(()=>handler(d.id,{attempt:state.tasks[d.id].attempt,signal}));active.set(d.id,promise);
          promise.then(()=>settle(d.id,'succeed'),e=>settle(d.id,'fail',e instanceof Error?e.message:String(e)));
        }
      }
      if(!active.size)break;await new Promise(resolve=>{wake=resolve;});
    }
    return {state,events};
  }finally{signal.removeEventListener('abort',cancel);}
  function settle(id,type,error){active.delete(id);if(!aborted&&!fatal)try{commit(id,type,error);}catch(e){fatal=e;}notify();}
}
