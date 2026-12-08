import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {registerGmail} from '../src/gmail-drafts.js';

test('Gmail grants are browser- and app-account-bound and drafts carry only an owned attachment',async t=>{
  const app=express();app.use(express.json());
  const resumeId='5548e239-bfd7-45f3-99d9-61ea26d7b041';
  const taken=[];
  const db={from:()=>({
    select(){return this;},
    eq(key,value){this[key]=value;return this;},
    async maybeSingle(){return {data:this.user_id==='alice'&&this.id===resumeId?{filename:'Résumé.pdf',object_path:'alice/res.pdf'}:null};}
  }),storage:{from:()=>({download:async()=>({data:new Blob([Buffer.from('%PDF-test')])})})}};
  app.use((req,res,next)=>{req.user={id:req.get('x-owner')||'alice'};req.db=db;next();});
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const scope='https://www.googleapis.com/auth/gmail.compose';
  registerGmail(app,{origin,env:{GMAIL_CLIENT_ID:'fixture',GMAIL_CLIENT_SECRET:'example-for-automated-test'},authenticated:(req,res,next)=>next(),
    request:async(url,options)=>{
      taken.push({url,options});
      if(url.endsWith('/token'))return Response.json({access_token:'example',scope,expires_in:3600});
      if(url.endsWith('/userinfo'))return Response.json({email:'applicant@example.com'});
      assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/drafts');
      return Response.json({id:'draft1',message:{threadId:'abcdef'}});
    }});
  const go=(path,options)=>fetch(origin+path,{redirect:'manual',...options});
  const connect=await go('/auth/gmail?returnTo=https://other.example');
  const authUrl=new URL(connect.headers.get('location'));assert.equal(authUrl.origin,'https://accounts.google.com');
  assert(authUrl.searchParams.get('scope').includes(scope));
  assert.equal(authUrl.searchParams.get('code_challenge_method'),'S256');
  const cookie=connect.headers.get('set-cookie').split(';')[0];
  const callback='/auth/gmail/callback?code=fixture&state='+authUrl.searchParams.get('state');
  assert.equal((await go(callback,{headers:{cookie,'x-owner':'bob'}})).status,400);
  assert.equal((await go(callback+'tamper',{headers:{cookie}})).status,400);
  const finish=await go(callback,{headers:{cookie}});assert.equal(finish.headers.get('location'),'/');
  const access=finish.headers.getSetCookie().find(c=>c.startsWith('ct_gmail_access=')).split(';')[0];
  assert(!access.includes('example'));
  assert.equal((await (await go('/api/gmail/status',{headers:{cookie:access,'x-owner':'bob'}})).json()).connected,false);
  function draft(data,owner='alice'){return go('/api/gmail/drafts',{method:'POST',headers:{cookie:access,'x-owner':owner,'Content-Type':'application/json'},body:JSON.stringify(data)});}
  const message={to:'founder@example.com',subject:'Internship résumé',body:'Dear team,\nI am applying.',resumeId};
  assert.equal((await draft({...message,to:'a@example.com\r\nCc: extra@example.com'})).status,400);
  assert.equal((await draft(message,'bob')).status,401);
  assert.equal((await draft({...message,resumeId:'1548e239-bfd7-45f3-99d9-61ea26d7b041'})).status,404);
  const created=await draft(message);assert.equal(created.status,201);
  const link=new URL((await created.json()).url);assert.equal(link.hostname,'mail.google.com');assert.equal(link.searchParams.get('authuser'),'applicant@example.com');
  const mime=Buffer.from(JSON.parse(taken.at(-1).options.body).message.raw,'base64url').toString();
  assert(mime.includes('multipart/mixed'));assert(mime.includes('filename*=UTF-8\'\'R%C3%A9sum%C3%A9.pdf'));assert(mime.includes(Buffer.from('%PDF-test').toString('base64')));
  assert.equal(taken.length,3);
});
