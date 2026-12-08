import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
const manifest=JSON.parse(await readFile(new URL('./busytex-assets.json',import.meta.url)));
const directory=new URL('../public/vendor/busytex/',import.meta.url);
await mkdir(directory,{recursive:true});
const digest=data=>createHash('sha256').update(data).digest('hex');
for(const {name,sha256} of manifest.assets){
  const dest=new URL(name,directory);
  const existing=await readFile(dest).catch(()=>null);
  if(existing&&digest(existing)===sha256)continue;
  const response=await fetch('https://github.com/busytex/busytex/releases/download/'+manifest.release+'/'+name);
  if(!response.ok)throw Error('Download failed for '+name);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(digest(bytes)!==sha256)throw Error('Incorrect checksum for '+name);
  const tmp=new URL(name+'.'+randomUUID(),directory);
  try{await writeFile(tmp,bytes);await rename(tmp,dest);}finally{await rm(tmp,{force:true});}
}
console.log('BusyTeX résumé compiler assets verified.');
