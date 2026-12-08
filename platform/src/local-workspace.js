// Loopback development adapter for the profile API. Every browser gets its own files.
import {randomUUID, randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,readdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse as parseCookie} from 'cookie';

const root=fileURLToPath(new URL('../.cache/local-workspaces/',import.meta.url));
function atomic(path,bytes){
  mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const tmp=path+'.'+randomUUID();writeFileSync(tmp,bytes,{mode:0o600});renameSync(tmp,path);
}
class LocalQuery{
  constructor(store,table){this.store=store;this.table=table;this.filters=[]}
  select(fields){this.fields=fields;return this}
  eq(key,value){this.filters.push(row=>row[key]===value);return this}
  gt(key,value){this.filters.push(row=>row[key]>value);return this}
  ilike(key,value){this.filters.push(row=>String(row[key]||'').toLowerCase().includes(value.slice(1,-1).toLowerCase()));return this}
  or(){return this} // The optional supplemental jobs table is empty locally; matches use the live directory.
  order(key,{ascending=true}={}){this.sortKey=key;this.direction=ascending?1:-1;return this}
  limit(n){this.max=n;return this}
  delete(){this.removing=true;return this}
  insert(row){this.write=row;return this}
  upsert(row){this.write=row;this.merge=true;return this}
  single(){return this.run(true)}
  maybeSingle(){return this.run(true)}
  then(resolve,reject){return Promise.resolve().then(()=>this.run(false)).then(resolve,reject)}
  run(single){
    const table=this.store.read(this.table);
    let rows=table;
    if(this.write){
      const key=this.table==='profiles'?'user_id':'id';
      const entry={id:randomUUID(),created_at:new Date().toISOString(),...this.write};
      const index=this.merge?table.findIndex(item=>item[key]===entry[key]):-1;
      if(index<0)table.push(entry);else table[index]={...table[index],...this.write};
      this.store.save(this.table,table);rows=[index<0?entry:table[index]];
    }
    rows=rows.filter(row=>this.filters.every(test=>test(row)));
    if(this.removing){
      if(this.table==='resumes'){
        const ids=new Set(rows.map(row=>row.id));
        this.store.save('resume_versions',this.store.read('resume_versions').filter(v=>!ids.has(v.resume_id)));
      }
      this.store.save(this.table,table.filter(row=>!rows.includes(row)));
    }
    if(this.sortKey)rows.sort((a,b)=>String(a[this.sortKey]).localeCompare(String(b[this.sortKey]))*this.direction);
    if(this.max!==undefined)rows=rows.slice(0,this.max);
    if(this.fields)rows=rows.map(row=>Object.fromEntries(this.fields.split(',').map(key=>[key,row[key]])));
    return {data:single?rows[0]||null:rows,error:null};
  }
}
export function localWorkspace(req,res,next){
  const loopback=['localhost','127.0.0.1','::1','[::1]'];
  if(!loopback.includes(req.hostname)||!loopback.includes(req.socket.remoteAddress))return res.sendStatus(403);
  let token=parseCookie(req.headers.cookie||'').ct_local;
  if(!/^[a-f0-9]{64}$/.test(token||'')||!existsSync(join(root,token,'identity.json'))){
    token=randomBytes(32).toString('hex');
    atomic(join(root,token,'identity.json'),JSON.stringify({id:randomUUID(),email:'',user_metadata:{}}));
    res.cookie('ct_local',token,{httpOnly:true,sameSite:'lax',path:'/',maxAge:30*86400000});
  }
  // Upgrade existing local sessions before the top-level Google callback.
  if(req.path==='/auth/gmail')res.cookie('ct_local',token,{httpOnly:true,sameSite:'lax',path:'/',maxAge:30*86400000});
  const folder=join(root,token);
  const identity=join(folder,'identity.json');
  req.user=JSON.parse(readFileSync(identity));
  const store={
    read(table){const f=join(folder,table+'.json');return existsSync(f)?JSON.parse(readFileSync(f)):[]},
    save(table,data){atomic(join(folder,table+'.json'),JSON.stringify(data))}
  };
  const objectPath=key=>{
    const parts=key.split('/');
    if(parts[0]!==req.user.id||parts.some(p=>!p||p==='.'||p==='..'||!/^[a-zA-Z0-9.-]+$/.test(p)))throw Error('Invalid local storage key');
    return join(folder,'files',...parts);
  };
  const storage={
    upload(key,bytes,options){const f=objectPath(key);if(existsSync(f)&&!options.upsert)return {error:{statusCode:'409'}};atomic(f,bytes);return {}},
    update(key,bytes){atomic(objectPath(key),bytes);return {}},
    download(key){const f=objectPath(key);return existsSync(f)?{data:new Blob([readFileSync(f)])}:{error:{statusCode:'404'}}},
    remove(keys){for(const key of keys)rmSync(objectPath(key),{force:true});return {}},
    list(key,{offset,limit}){const f=objectPath(key);return {data:existsSync(f)?readdirSync(f).sort().slice(offset,offset+limit).map(name=>({name})):[]}}
  };
  req.db={from:table=>new LocalQuery(store,table),storage:{from:()=>storage},auth:{
    updateUser({data}){Object.assign(req.user.user_metadata,data);atomic(identity,JSON.stringify(req.user));return {}},
    signOut(){res.clearCookie('ct_local',{path:'/'});return {}}
  }};
  next();
}
