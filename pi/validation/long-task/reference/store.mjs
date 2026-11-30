import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {Queue} from './queue.mjs';
export async function load(path) { let text; try { text=await readFile(path,'utf8'); } catch(e) { if(e.code==='ENOENT') return new Queue().snapshot(); throw e; } return new Queue(JSON.parse(text),{recover:false}).snapshot(); }
export async function save(path,snapshot) { const normalized=new Queue(snapshot,{recover:false}).snapshot(); const temp=path+'.'+randomUUID()+'.tmp'; try { await writeFile(temp,JSON.stringify(normalized),{flag:'wx'}); await rename(temp,path); } finally { await unlink(temp).catch(e=>{if(e.code!=='ENOENT') throw e;}); } }
