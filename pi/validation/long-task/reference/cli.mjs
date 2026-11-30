import {Queue} from './queue.mjs';
import {load,save} from './store.mjs';
try {
  const [file,cmd,...args]=process.argv.slice(2); const arity={enqueue:[2,3],claim:[0],complete:[1],fail:[1],cancel:[1],list:[0]};
  if(!file || !arity[cmd]?.includes(args.length)) throw Error('arguments');
  const q=new Queue(await load(file),{recover:false}); let out;
  if(cmd==='enqueue') { if(args.length===3 && !/^[1-9]\d*$/.test(args[2])) throw Error('max'); out=q.enqueue(args[0],JSON.parse(args[1]),args[2]===undefined?3:Number(args[2])); }
  else if(cmd==='list') out=q.snapshot().jobs;
  else if(cmd==='claim') out=q.claim();
  else { q[cmd](args[0]); out=q.get(args[0]); }
  if(cmd!=='list') await save(file,q.snapshot()); console.log(JSON.stringify(out));
} catch(e) { console.error(e.message); process.exitCode=1; }
