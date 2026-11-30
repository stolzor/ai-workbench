const copy = x => JSON.parse(JSON.stringify(x));
function json(x, seen = new Set()) {
  if (x === null || typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) return;
  if (typeof x !== 'object' || seen.has(x) || (!Array.isArray(x) && Object.getPrototypeOf(x) !== Object.prototype)) throw Error('invalid payload');
  seen.add(x); for (const v of Object.values(x)) json(v, seen); seen.delete(x);
}
const positive = x => Number.isInteger(x) && x > 0;
export class Queue {
  constructor(snapshot = {version:1,jobs:[]}, {recover=true} = {}) {
    if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.jobs)) throw Error('snapshot');
    this.jobs = []; const ids = new Set();
    for (const j of snapshot.jobs) {
      if (!j || typeof j.id !== 'string' || !j.id || ids.has(j.id) || !positive(j.maxAttempts) || !Number.isInteger(j.attempts) || j.attempts < 0 || j.attempts > j.maxAttempts || !['pending','running','done','cancelled','failed'].includes(j.state)) throw Error('job');
      if (j.state === 'pending' && j.attempts >= j.maxAttempts || ['running','done','failed'].includes(j.state) && j.attempts === 0 || j.state === 'failed' && j.attempts !== j.maxAttempts) throw Error('counter');
      json(j.payload); ids.add(j.id);
      this.jobs.push(copy({...j,state:recover && j.state === 'running' ? (j.attempts === j.maxAttempts ? 'failed' : 'pending') : j.state}));
    }
  }
  enqueue(id,payload,maxAttempts=3) {
    if (typeof id !== 'string' || !id || this.jobs.some(j=>j.id===id) || !positive(maxAttempts)) throw Error('enqueue');
    json(payload); const j={id,payload:copy(payload),maxAttempts,attempts:0,state:'pending'}; this.jobs.push(j); return copy(j);
  }
  claim() { const j=this.jobs.find(j=>j.state==='pending'); if (!j) return null; j.state='running'; j.attempts++; return copy(j); }
  transition(id,action) { const j=this.jobs.find(j=>j.id===id); if (!j || (action==='cancel' ? !['pending','running'].includes(j.state) : j.state!=='running')) throw Error('transition'); j.state=action==='cancel'?'cancelled':action==='complete'?'done':j.attempts<j.maxAttempts?'pending':'failed'; }
  complete(id) { this.transition(id,'complete'); }
  fail(id) { this.transition(id,'fail'); }
  cancel(id) { this.transition(id,'cancel'); }
  get(id) { return copy(this.jobs.find(j=>j.id===id) ?? null); }
  snapshot() { return copy({version:1,jobs:this.jobs}); }
}
