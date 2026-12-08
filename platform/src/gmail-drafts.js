import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {parse as parseCookie} from 'cookie';

const composeScope='https://www.googleapis.com/auth/gmail.compose';
const flowCookie='ct_gmail_flow';
const sessionCookie='ct_gmail_access';
const emailPattern=/^[^\s,@;<>\x00-\x1f]+@[^\s,@;<>\x00-\x1f]+\.[^\s,@;<>\x00-\x1f]+$/u;
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

function seal(value,key,purpose){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(purpose));
  return Buffer.concat([iv,cipher.update(JSON.stringify(value),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64url');
}
function unseal(raw,key,purpose,owner){
  if(!key||!raw)return null;
  try{
    const data=Buffer.from(raw,'base64url');
    const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
    cipher.setAAD(Buffer.from(purpose));cipher.setAuthTag(data.subarray(-16));
    const stored=JSON.parse(Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()]));
    return stored.owner===owner&&stored.expires>Date.now()?stored:null;
  }catch{return null;}
}
function encodedWords(value){
  const chunks=[];let chunk='';
  for(const char of value){
    if(Buffer.byteLength(chunk+char)>42){chunks.push(chunk);chunk='';}
    chunk+=char;
  }
  if(chunk)chunks.push(chunk);
  return chunks.map(s=>'=?UTF-8?B?'+Buffer.from(s).toString('base64')+'?=').join('\r\n ');
}
function base64Lines(value){return Buffer.from(value).toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';}
export function mimeDraft({to,subject,body},attachment){
  const headers=['MIME-Version: 1.0',...(to?['To: '+to]:[]),'Subject: '+encodedWords(subject)];
  const text=['Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',base64Lines(body.replace(/\r?\n/g,'\r\n'))];
  if(!attachment)return [...headers,...text,''].join('\r\n');
  const boundary='ct-'+randomUUID();
  const filename=attachment.name.replace(/[\x00-\x1f\x7f/\\]/g,'_');
  const ascii=filename.replace(/[^a-zA-Z0-9 ._()-]/g,'_');
  const encoded=encodeURIComponent(filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
  return [...headers,'Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,...text,
    '--'+boundary,'Content-Type: '+attachment.mime,'Content-Transfer-Encoding: base64',
    'Content-Disposition: attachment; filename="'+ascii+'";'," filename*=UTF-8''"+encoded,'',base64Lines(attachment.data),'--'+boundary+'--',''].join('\r\n');
}
export function registerGmail(app,{origin,env,authenticated,request=fetch}){
  const client=env.GMAIL_CLIENT_ID,secret=env.GMAIL_CLIENT_SECRET;
  const configured=Boolean(client&&secret);
  const key=configured?createHash('sha256').update('Ciudad Talento Gmail sessions\0'+secret).digest():null;
  const callback=origin+'/auth/gmail/callback';
  const flags={httpOnly:true,secure:origin.startsWith('https:'),sameSite:'lax'};
  function session(req,name){return unseal(parseCookie(req.headers.cookie||'')[name],key,name,req.user.id);}
  function store(res,name,owner,value,ms,path){
    res.cookie(name,seal({owner,...value,expires:Date.now()+ms},key,name),{...flags,path,maxAge:ms});
  }
  app.get('/api/gmail/status',(req,res)=>res.json({configured,connected:Boolean(session(req,sessionCookie))}));
  app.get('/auth/gmail',authenticated,(req,res)=>{
    if(!configured)return res.status(503).send('Gmail connection is unavailable. Use the Gmail compose option in Outreach.');
    let back=new URL('/',origin);
    if(typeof req.query.returnTo==='string'&&req.query.returnTo.length<700){
      try{const page=new URL(req.query.returnTo,origin);if(page.origin===origin&&['/','/account','/account.html'].includes(page.pathname))back=page;}catch{}
    }
    const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
    store(res,flowCookie,req.user.id,{state,verifier,back:back.pathname+back.search+back.hash},600000,'/auth/gmail');
    const query=new URLSearchParams({client_id:client,redirect_uri:callback,response_type:'code',scope:composeScope+' https://www.googleapis.com/auth/userinfo.email',
      access_type:'online',state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')});
    if(req.user.email)query.set('login_hint',req.user.email);
    res.redirect(303,'https://accounts.google.com/o/oauth2/v2/auth?'+query);
  });
  app.get('/auth/gmail/callback',authenticated,async(req,res)=>{
    const flow=session(req,flowCookie);
    res.clearCookie(flowCookie,{...flags,path:'/auth/gmail'});
    if(!flow||flow.state!==req.query.state)return res.status(400).send('Gmail connection expired. Open Outreach and connect again.');
    if(req.query.error||typeof req.query.code!=='string')return res.status(400).send('Gmail permission was not granted. You can return to Outreach.');
    const r=await request('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(12000),body:new URLSearchParams({
      code:req.query.code,client_id:client,client_secret:secret,code_verifier:flow.verifier,redirect_uri:callback,grant_type:'authorization_code'})});
    if(!r.ok)return res.status(502).send('Google could not complete the connection. Please retry from Outreach.');
    const token=await r.json();
    if(!String(token.scope||'').split(' ').includes(composeScope)||!token.access_token)return res.status(403).send('Gmail compose permission is required to attach résumés.');
    const who=await request('https://www.googleapis.com/oauth2/v2/userinfo',{headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(12000)});
    if(!who.ok)return res.status(502).send('Could not identify the connected Gmail mailbox.');
    const mailbox=(await who.json()).email;
    if(!emailPattern.test(mailbox||''))return res.status(502).send('Google did not return a mailbox address.');
    const lifetime=Math.min(3600,Number(token.expires_in)) * 1000;
    if(!(lifetime>0))return res.status(502).send('Google returned an expired connection.');
    store(res,sessionCookie,req.user.id,{token:token.access_token,mailbox},lifetime,'/api/gmail');
    res.redirect(303,flow.back);
  });
  app.post('/api/gmail/drafts',async(req,res)=>{
    const auth=session(req,sessionCookie);
    if(!auth)return res.status(configured?401:503).json({error:'Connect Gmail to create a draft with an attachment.'});
    const {to='',subject,body,resumeId}=req.body||{};
    if(typeof to!=='string'||to.length>254||(to&&!emailPattern.test(to))||typeof subject!=='string'||!subject.trim()||subject.length>240||/[\r\n]/.test(subject)||
       typeof body!=='string'||!body.trim()||body.length>12000)return res.status(400).json({error:'Check the recipient, subject, and message.'});
    let attachment;
    if(resumeId){
      if(typeof resumeId!=='string'||!uuid.test(resumeId))return res.status(404).json({error:'Résumé not found.'});
      const {data:row,error}=await req.db.from('resumes').select('filename,object_path').eq('user_id',req.user.id).eq('id',resumeId).maybeSingle();
      if(error)throw error;
      if(!row||!row.object_path?.startsWith(req.user.id+'/'))return res.status(404).json({error:'Résumé not found.'});
      const file=await req.db.storage.from('private-resumes').download(row.object_path);
      if(file.error||!file.data)return res.status(409).json({error:'The résumé file is unavailable. Upload it again.'});
      if(file.data.size>4*1024*1024)return res.status(413).json({error:'Choose a résumé of up to 4 MB.'});
      attachment={name:row.filename,mime:row.object_path.endsWith('.pdf')?'application/pdf':'text/plain',data:Buffer.from(await file.data.arrayBuffer())};
    }
    const raw=Buffer.from(mimeDraft({to,subject,body},attachment)).toString('base64url');
    const r=await request('https://gmail.googleapis.com/gmail/v1/users/me/drafts',{method:'POST',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+auth.token,'Content-Type':'application/json'},body:JSON.stringify({message:{raw}})});
    if(!r.ok){
      if(r.status===401||r.status===403)res.clearCookie(sessionCookie,{...flags,path:'/api/gmail'});
      return res.status(r.status===401||r.status===403?401:502).json({error:r.status===401||r.status===403?'Gmail access expired or was denied. Reconnect Gmail.':'Gmail could not create the draft. Check Gmail before retrying.'});
    }
    const draft=await r.json(),thread=draft.message?.threadId||draft.message?.id;
    const link=new URL('https://mail.google.com/mail/u/');link.searchParams.set('authuser',auth.mailbox);
    link.hash='drafts'+(thread?'/'+encodeURIComponent(thread):'');
    res.status(201).json({id:draft.id,url:link.href});
  });
}
