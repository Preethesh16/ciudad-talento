import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const base=process.env.VERCEL?'/tmp/ciudad-talento/public-feeds':fileURLToPath(new URL('../.cache/public-feeds/',import.meta.url));
const memory=new Map();
const pending=new Map();

// Only shared, public feed responses enter this cache.
export async function loadPublicFeed(key,maxAge,load,{folder=base,now=Date.now}={}){
  const hash=createHash('sha256').update(key).digest('hex');
  const filename=join(folder,hash+'.json');
  function fresh(entry){return entry&&Number.isFinite(entry.checkedAt)&&now()-entry.checkedAt<maxAge}
  if(fresh(memory.get(filename)))return memory.get(filename);
  if(pending.has(filename))return pending.get(filename);
  async function refresh(){
    let entry=memory.get(filename);
    if(!entry){
      try{entry=JSON.parse(await readFile(filename,'utf8'))}catch{/* A fresh fetch also repairs an invalid cache file. */}
      if(fresh(entry)&&Array.isArray(entry.items)){memory.set(filename,entry);return entry}
    }
    const items=await load();
    if(!Array.isArray(items))throw Error('Feed must return a list');
    const result={items,checkedAt:now()};
    await mkdir(folder,{recursive:true});
    const temporary=filename+'.'+randomUUID();
    try{
      await writeFile(temporary,JSON.stringify(result),{mode:0o600});
      await rename(temporary,filename);
    }finally{await rm(temporary,{force:true})}
    memory.set(filename,result);
    return result;
  }
  const promise=refresh().finally(()=>pending.delete(filename));
  pending.set(filename,promise);
  return promise;
}
