export function compile(defs) {
  if(!Array.isArray(defs)) throw Error('definitions');
  const ids=new Set();
  const graph=defs.map(d=>{
    if(!d || Object.getPrototypeOf(d)!==Object.prototype || Object.keys(d).some(k=>!['id','deps','maxAttempts'].includes(k)) || typeof d.id!=='string' || !d.id || ids.has(d.id)) throw Error('definition');
    ids.add(d.id); const deps=d.deps??[],maxAttempts=d.maxAttempts??1;
    if(('deps' in d && d.deps==null)||('maxAttempts' in d && d.maxAttempts==null)||!Array.isArray(deps)||deps.some(x=>typeof x!=='string')||new Set(deps).size!==deps.length||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>10)throw Error('options');
    return Object.freeze({id:d.id,deps:Object.freeze([...deps]),maxAttempts});
  });
  const by=new Map(graph.map(d=>[d.id,d])),done=new Set(),active=new Set();
  function visit(id){if(active.has(id)||!by.has(id))throw Error('dependency');if(done.has(id))return;active.add(id);for(const dep of by.get(id).deps)visit(dep);active.delete(id);done.add(id);}
  for(const id of ids)visit(id);return Object.freeze(graph);
}
