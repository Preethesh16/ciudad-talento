import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {registerApplications,listingSignal,companyHeadlines} from '../src/application-tracking.js';

test('catalogue changes and company headlines do not infer applicant outcomes',()=>{
  const checkedAt='2026-12-07T12:00:00Z', now=Date.parse(checkedAt);
  const company={jobs:[],feedState:'live',checkedAt};
  assert.match(listingSignal(company,'role',now),/Absent/);
  assert.match(listingSignal({...company,feedState:'unavailable'},'role',now),/unavailable/);
  assert.match(listingSignal(company,'role',now+5*86400000),/unconfirmed/);
  const hits=companyHeadlines('Acme',[{title:'Acme Labs launches product',url:'https://example.org/a'},{title:'Acmeology launches'}]);
  assert.equal(hits.length,1);
});

test('applications are private, repeated tracking preserves status, and feed failure preserves records',async t=>{
  const files=new Map();
  const store={
    list: async(folder)=>({data:[...files.keys()].filter(p=>p.startsWith(folder+'/')).map(p=>({name:p.split('/').pop()}))}),
    download: async p=>files.has(p)?{data:new Blob([files.get(p)])}:{error:{statusCode:'404'}},
    upload: async(p,b)=>{if(files.has(p))return {error:{statusCode:'409'}};files.set(p,b);return {};},
    update: async(p,b)=>{files.set(p,b);return {};}
  };
  let offline=false;
  const app=express();app.use(express.json());app.use((req,res,next)=>{req.user={id:req.get('user')};req.db={storage:{from:()=>store}};next();});
  const jobUrl='https://example.org/job';
  registerApplications(app,{directory:async()=>{if(offline)throw Error();return [{id:'acme',name:'Acme',jobs:[{url:jobUrl,title:'Engineer'}]}];},news:async()=>[]});
  const server=app.listen(0,'127.0.0.1');await new Promise(ok=>server.once('listening',ok));t.after(()=>server.close());
  const req=(user,method,path,body)=>fetch('http://127.0.0.1:'+server.address().port+'/api/applications'+path,{method,headers:{user,'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  const input={companyId:'acme',jobUrl};
  const created=await req('a','POST','',input);assert.equal(created.status,201);
  const {id}=await created.json();assert.equal((await req('b','PATCH','/'+id,{status:'Offer'})).status,404);
  assert.equal((await req('a','PATCH','/'+id,{status:'Interviewing'})).status,200);
  assert.equal((await (await req('a','POST','',input)).json()).status,'Interviewing');
  assert.deepEqual(await (await req('b','GET','')).json(),[]);
  offline=true;const [record]=await (await req('a','GET','')).json();assert.equal(record.status,'Interviewing');assert.match(record.listing,/unavailable/);
});
