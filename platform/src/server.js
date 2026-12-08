import {registerOutreachWriter} from './outreach-writer.js';
import {registerGmail} from './gmail-drafts.js';
import {designLatex} from './latex-designer.js';
import {rankFounders} from './founder-ranking.js';
import { registerApplications } from './application-tracking.js';
import { directory, news } from './explorer.js';
import express from 'express';
import multer from 'multer';
import { parse as parseCookie } from 'cookie';
import { createServerClient } from '@supabase/ssr';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseUpload, rankRoles, matchingExcerpt, renderLatex, validateDocument } from './resume.js';
import { discoveredJobs, isDiscoveryId } from './tailoring.js';
import { suggestEdits } from './model.js';

const env = process.env;
const origin = new URL(env.APP_ORIGIN || (env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://'+env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:4190')).origin;
const localMode=env.CT_LOCAL_WORKSPACE==='1'&&!env.VERCEL&&env.NODE_ENV!=='production'&&['127.0.0.1','::1'].includes(env.HOST||'127.0.0.1')&&['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname);
const ready = Boolean(env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY);
const app = express();
app.disable('x-powered-by');
app.use(express.json({limit:'320kb'}));
app.use((req,res,next)=>{
  res.set('Cache-Control','no-store');
  res.set('X-Content-Type-Options','nosniff');
  res.set('Referrer-Policy','no-referrer');
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('origin')!==origin) {
    return res.status(403).json({error:'Requests must come from the app origin'});
  }
  next();
});

function clientFor(req,res) {
  const existing = parseCookie(req.headers.cookie || '');
  return createServerClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    cookies:{
      getAll:()=>Object.entries(existing).map(([name,value])=>({name,value})),
      setAll:(cookies)=>cookies.forEach(({name,value,options})=>{
        const {maxAge, ...rest}=options ?? {};
        res.cookie(name,value,{
          ...rest,
          ...(typeof maxAge==='number'?{maxAge:maxAge*1000}:{}),
          httpOnly:true,
          secure:origin.startsWith('https:'),
          sameSite:'lax',
          path:'/'
        });
      })
    }
  });
}

app.get('/health',(_req,res)=>res.json({ok:true,authConfigured:ready}));
app.use('/icons',express.static(fileURLToPath(new URL('../node_modules/lucide-static/icons',import.meta.url))));
app.use('/map-clusters',express.static(fileURLToPath(new URL('../node_modules/leaflet.markercluster/dist',import.meta.url))));
app.use('/map-assets',express.static(fileURLToPath(new URL('../node_modules/leaflet/dist',import.meta.url))));
if(localMode){
  const {localWorkspace}=await import('./local-workspace.js');
  app.use((req,res,next)=>{
    if(req.path==='/'||req.path==='/account'||req.path==='/account.html'||req.path==='/auth/gmail'||req.path==='/auth/gmail/callback'||req.path.startsWith('/api/'))return localWorkspace(req,res,next);
    next();
  });
  app.get('/auth/google',(_req,res)=>res.redirect('/account'));
}
app.use(express.static(fileURLToPath(new URL('../public',import.meta.url))));
app.get('/discover/catalog',async(_req,res)=>res.json(await directory()));
app.get('/discover/news',async(_req,res)=>res.json(await news()));

app.get('/api/cron/discover',async(req,res)=>{
  if(!env.CRON_SECRET)return res.sendStatus(503);
  const actual=Buffer.from(req.get('authorization')||'');
  const expected=Buffer.from('Bearer '+env.CRON_SECRET);
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return res.sendStatus(401);
  const {refreshDiscovery}=await import('./discovery-refresh.js');
  res.json(await refreshDiscovery());
});

app.use(['/auth','/api'],(req,res,next)=>{
  if(localMode&&req.user)return next();
  if(!ready)return res.status(503).json({error:'Google sign-in is not configured'});
  req.db=clientFor(req,res);
  next();
});

app.get('/auth/google',async(req,res)=>{
  const company=req.query.company;
  if(typeof company==='string'&&/^[a-z0-9-]{1,100}$/.test(company)){
    res.cookie('atlas_return',company,{httpOnly:true,sameSite:'lax',secure:origin.startsWith('https:'),path:'/auth',maxAge:600000});
  }else{
    res.clearCookie('atlas_return',{path:'/auth'});
  }
  const {data,error}=await req.db.auth.signInWithOAuth({
    provider:'google',
    options:{redirectTo:`${origin}/auth/callback`,skipBrowserRedirect:true}
  });
  if(error || !data.url) return res.status(502).json({error:'Google sign-in could not start'});
  res.redirect(303,data.url);
});

app.get('/auth/callback',async(req,res)=>{
  if (typeof req.query.code!=='string') return res.status(400).json({error:'Google did not return a sign-in code'});
  const {data,error}=await req.db.auth.exchangeCodeForSession(req.query.code);
  const user=data?.user;
  if(error || user?.app_metadata?.provider!=='google'){
    if(user) await req.db.auth.signOut({scope:'local'});
    return res.status(401).json({error:'Google sign-in could not be verified'});
  }
  const fromGoogle=user.user_metadata.full_name || user.user_metadata.name || user.email?.split('@')[0] || 'Member';
  const {error:profileError}=await req.db.from('profiles').upsert({
    user_id:user.id,display_name:String(fromGoogle).slice(0,120).trim() || 'Member'
  },{onConflict:'user_id',ignoreDuplicates:true});
  if(profileError) throw profileError;
  const company=parseCookie(req.headers.cookie||'').atlas_return;
  res.clearCookie('atlas_return',{path:'/auth'});
  res.redirect(303,company&&/^[a-z0-9-]{1,100}$/.test(company)?'/?company='+encodeURIComponent(company):'/account');
});

async function authenticated(req,res,next) {
  if(localMode&&req.user)return next();
  const {data,error}=await req.db.auth.getUser();
  if(error || data?.user?.app_metadata?.provider!=='google') return res.status(401).json({error:'Sign in with Google'});
  req.user=data.user;
  next();
}
app.use('/api',authenticated);
registerGmail(app,{origin,env,authenticated});
app.post('/api/tools/latex-design',async(req,res)=>{
  try{res.json(await designLatex(req.body||{},{LATEX_MODEL_URL:env.LATEX_MODEL_URL||(localMode?'http://127.0.0.1:4198/v1/chat/completions':''),LATEX_MODEL_KEY:env.LATEX_MODEL_KEY,LATEX_MODEL_NAME:env.LATEX_MODEL_NAME}));}
  catch(error){res.status(error.message==='Invalid design request'?400:503).json({error:error.message==='Invalid design request'?error.message:'The résumé design model could not complete this request. You can retry or edit the source.'});}
});
registerApplications(app,{directory,news});
registerOutreachWriter(app,{directory,env,localMode});
app.get('/account',(_req,res)=>res.sendFile(fileURLToPath(new URL('../public/account.html',import.meta.url))));
app.get('/account.js',(_req,res)=>res.sendFile(fileURLToPath(new URL('../public/account.js',import.meta.url))));
app.post('/api/logout',async(req,res)=>{
  const {error}=await req.db.auth.signOut({scope:'local'});
  if(error)throw error;
  res.sendStatus(204);
});

const backgroundKeys=['education','past_companies','skills','course','course_other','graduation_year','experience_years'];
function profileBackground(user){
  const raw=user.user_metadata?.ciudad_profile||{};
  return Object.fromEntries(backgroundKeys.map(key=>[key,typeof raw[key]==='string'?raw[key].slice(0,350):'']));
}
const profileFields='display_name,target_role,interests,updated_at';
app.get('/api/profile', async(req,res)=>{
  const {data,error}=await req.db.from('profiles').select(profileFields).eq('user_id',req.user.id).maybeSingle();
  if(error)throw error;
  res.json({...data,...profileBackground(req.user)});
});
app.put('/api/profile', async(req,res)=>{
  const {display_name,target_role='',interests=[]}=req.body ?? {};
  if(typeof display_name!=='string'||!display_name.trim()||display_name.length>120
    ||typeof target_role!=='string'||target_role.length>180||!Array.isArray(interests)
    ||interests.length>30||interests.some((item)=>typeof item!=='string'||item.length>80)){
    return res.status(400).json({error:'Invalid profile fields'});
  }
  const background=profileBackground(req.user);
  let changed=false;
  for(const key of backgroundKeys){
    if(req.body[key]===undefined)continue;
    if(typeof req.body[key]!=='string'||req.body[key].length>350)return res.status(400).json({error:'Each background field must be 350 characters or fewer.'});
    const value=req.body[key].trim();
    changed ||= value!==background[key];background[key]=value;
  }
  if(background.course&&!['B.Tech','B.E.','B.C.A.','B.Sc.','M.Tech','M.C.A.','MBA','Other'].includes(background.course)
    ||background.course==='Other'&&!background.course_other
    ||background.graduation_year&&!/^(19|20)\d{2}$/.test(background.graduation_year)
    ||background.experience_years&&!['0','<1','1','2','3','4','5','6','7','8','9','10+'].includes(background.experience_years)){
    return res.status(400).json({error:'Check your course, graduation year and experience.'});
  }
  if(changed){
    const {error}=await req.db.auth.updateUser({data:{ciudad_profile:background}});
    if(error)throw error;
  }
  const {data,error}=await req.db.from('profiles').upsert({
    user_id:req.user.id,display_name:display_name.trim(),target_role:target_role.trim(),interests,
    updated_at:new Date().toISOString()
  }).select(profileFields).single();
  if(error)throw error;
  res.json({...data,...background});
});

const upload = multer({storage:multer.memoryStorage(),limits:{fileSize:4*1024*1024,files:1,fields:2}});
const bucket='private-resumes';
app.post('/api/resumes',upload.single('file'),async(req,res)=>{
  if(!req.file)return res.status(400).json({error:'Attach a PDF or TXT file'});
  let parsed;
  try {parsed=await parseUpload(req.file);}
  catch {return res.status(422).json({error:'Use a text-based PDF of up to 15 pages or a valid UTF-8 TXT file'});}
  const object_path=`${req.user.id}/${randomUUID()}.${parsed.extension}`;
  const storage=req.db.storage.from(bucket);
  const {error:uploadError}=await storage.upload(object_path,req.file.buffer,{contentType:parsed.mime,upsert:false});
  if(uploadError)throw uploadError;
  const {data,error}=await req.db.from('resumes').insert({
    user_id:req.user.id,filename:req.file.originalname.slice(0,160),object_path,extracted_text:parsed.text
  }).select('id,filename,created_at').single();
  if(error){await storage.remove([object_path]);throw error;}
  res.status(201).json(data);
});

app.get('/api/resumes',async(req,res)=>{
  const {data,error}=await req.db.from('resumes').select('id,filename,created_at').order('created_at',{ascending:false}).limit(100);
  if(error)throw error;
  res.json(data);
});

const uuidPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const validId=(id)=>typeof id==='string'&&uuidPattern.test(id);

async function privateResume(req,res,next){
  if(!validId(req.params.id))return res.status(404).json({error:'Résumé not found'});
  const {data,error}=await req.db.from('resumes').select('id,filename,created_at,extracted_text').eq('id',req.params.id).maybeSingle();
  if(error)throw error;
  if(!data)return res.status(404).json({error:'Résumé not found'});
  req.resumeRecord=data;
  next();
}

app.delete('/api/resumes/:id',async(req,res)=>{
  const id=req.params.id;
  if(!validId(id))return res.sendStatus(404);
  const owned=()=>req.db.from('resumes');
  const {data,error}=await owned().select('object_path').eq('id',id).eq('user_id',req.user.id).maybeSingle();
  if(error)throw error;
  if(!data)return res.sendStatus(204);
  const file=await req.db.storage.from(bucket).remove([data.object_path]);
  if(file.error)throw file.error;
  const deletion=await owned().delete().eq('user_id',req.user.id).eq('id',id);
  if(deletion.error)throw deletion.error;
  res.sendStatus(204);
});

app.get('/api/outreach',async(req,res)=>{
  const {data,error}=await req.db.from('outreach').select('id,subject,body,status,updated_at')
    .eq('user_id',req.user.id).order('updated_at',{ascending:false}).limit(100);
  if(error)throw error;
  res.json(data);
});
app.get('/api/outreach/context',async(req,res)=>{
  const subject=req.query.subject;
  if(typeof subject!=='string'||!subject.trim()||subject.length>240)return res.sendStatus(400);
  const [record,profile]=await Promise.all([
    req.db.from('outreach').select('id,body,status').eq('user_id',req.user.id)
      .eq('subject',subject).order('updated_at',{ascending:false}).limit(1).maybeSingle(),
    req.db.from('profiles').select('display_name').eq('user_id',req.user.id).maybeSingle()
  ]);
  if(record.error||profile.error)throw record.error||profile.error;
  // Two tabs starting an introduction to the same founder can save the same draft.
  const hex=createHash('sha256').update(req.user.id+'|'+subject).digest('hex');
  const suggestedId=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-');
  res.json({draft:record.data,suggestedId,name:profile.data?.display_name||'',email:req.user.email});
});
app.put('/api/outreach/:id',async(req,res)=>{
  const {subject,body,status}=req.body ?? {};
  if(!validId(req.params.id)||typeof subject!=='string'||!subject.trim()||subject.length>240||
     typeof body!=='string'||!body.trim()||body.length>12000||!['draft','test_sent','sent','replied','follow_up'].includes(status)){
    return res.status(400).json({error:'Invalid draft or status'});
  }
  const {error}=await req.db.from('outreach').upsert({id:req.params.id,user_id:req.user.id,subject,body,status,updated_at:new Date().toISOString()});
  if(error)throw error;
  res.sendStatus(204);
});

async function founderMatches(req,res){
  const {data,error}=await req.db.from('profiles').select('target_role,interests').eq('user_id',req.user.id).maybeSingle();
  if(error)throw error;
  res.json(rankFounders(await directory(),req.resumeRecord?.extracted_text||'',{...data,...profileBackground(req.user)}));
}
app.get('/api/founder-matches',founderMatches);
app.get('/api/resumes/:id/founder-matches',privateResume,founderMatches);
app.get('/api/resumes/:id/explorer-match/:company',privateResume,async(req,res)=>{
  const company=(await directory()).find(row=>row.id===req.params.company);
  if(!company)return res.sendStatus(404);
  const profile={title:company.sector,description:[company.summary,...(company.tags||[])].join(' ')};
  const matches=rankRoles(req.resumeRecord.extracted_text,company.jobs.length?company.jobs:[profile]);
  res.json({kind:company.jobs.length?'role':'company',matches:matches.map(({job,evidence})=>({title:job.title,evidence,excerpt:matchingExcerpt(req.resumeRecord.extracted_text,evidence)}))});
});
app.get('/api/resumes/:id',privateResume,(req,res)=>res.json(req.resumeRecord));

const publicJobFields='id,title,location,description,employment_type,url,company_id,companies!inner(id,name,country_code,website)';
app.get('/api/jobs',async(req,res)=>{
  const {country,title,after}=req.query;
  let query=req.db.from('jobs').select(publicJobFields).eq('active',true).order('id').limit(50);
  if(typeof country==='string'&&/^[A-Z]{2}$/.test(country))query=query.eq('companies.country_code',country);
  if(typeof title==='string'&&title.trim())query=query.ilike('title',`%${title.trim().slice(0,100)}%`);
  if(validId(after))query=query.gt('id',after);
  const {data,error}=await query;
  if(error)throw error;
  res.json(data);
});

app.get('/api/companies/:id/founders',async(req,res)=>{
  if(!validId(req.params.id))return res.status(404).json({error:'Company not found'});
  const {data,error}=await req.db.from('founders').select('id,name,role,background,source_url,checked_at,business_contacts(email,source_url,published_purpose,verification,checked_at)').eq('company_id',req.params.id).order('name');
  if(error)throw error;
  res.json(data);
});

app.get('/api/resumes/:id/matches',privateResume,async(req,res)=>{
  let query=req.db.from('jobs').select(publicJobFields).eq('active',true).or('location.ilike.%Bengaluru%,location.ilike.%Bangalore%').order('last_seen_at',{ascending:false}).limit(1000);
  if(typeof req.query.country==='string'&&/^[A-Z]{2}$/.test(req.query.country))query=query.eq('companies.country_code',req.query.country);
  const [{data,error},{data:preferences,error:profileError}]=await Promise.all([
    query,
    req.db.from('profiles').select('target_role,interests').eq('user_id',req.user.id).maybeSingle()
  ]);
  if(error||profileError)throw error||profileError;
  const jobs=new Map(data.map(job=>[job.url,job]));
  if(!req.query.country||req.query.country==='IN'){
    for(const job of discoveredJobs(await directory()))if(!jobs.has(job.url))jobs.set(job.url,job);
  }
  const ranked=rankRoles(req.resumeRecord.extracted_text,[...jobs.values()],{...preferences,...profileBackground(req.user)});
  res.json(ranked.map(({job,score,evidence,profileFacts,preferences})=>({
    job:{id:job.id,url:job.url,title:job.title,description:(job.description||'').slice(0,1200),companies:job.companies},
    score,evidence,profileFacts,preferences
  })));
});

app.post('/api/resumes/:id/versions',privateResume,async(req,res)=>{
  const { document,jobId=null }=req.body ?? {};
  if(!validateDocument(document)||(jobId!==null&&!validId(jobId)&&!isDiscoveryId(jobId)))return res.status(400).json({error:'Invalid résumé version'});
  let selected=null;
  if(isDiscoveryId(jobId)){
    selected=discoveredJobs(await directory()).find(job=>job.id===jobId);
    if(!selected)return res.status(409).json({error:'This listing has closed. Choose another role or save a general version.'});
  }else if(jobId){
    const {data,error}=await req.db.from('jobs').select(publicJobFields).eq('active',true).eq('id',jobId).maybeSingle();
    if(error)throw error;
    if(!data)return res.status(409).json({error:'This role is no longer open.'});
    selected=data;
  }
  const version={name:document.name,sections:document.sections,template:document.template||'classic'};
  if(selected)version.target={id:selected.id,title:selected.title,company:selected.companies.name,url:selected.url};
  const {data,error}=await req.db.from('resume_versions').insert({
    user_id:req.user.id,resume_id:req.resumeRecord.id,job_id:validId(jobId)?jobId:null,document:version
  }).select('id,resume_id,job_id,document,created_at').single();
  if(error)throw error;
  res.status(201).json(data);
});

app.get('/api/resumes/:id/versions',privateResume,async(req,res)=>{
  const {data,error}=await req.db.from('resume_versions').select('id,resume_id,job_id,document,created_at')
    .eq('resume_id',req.resumeRecord.id).order('created_at',{ascending:false}).limit(100);
  if(error)throw error;
  res.json(data);
});

app.get('/api/resume-versions/:id/latex',async(req,res)=>{
  if(!validId(req.params.id))return res.status(404).json({error:'Résumé version not found'});
  const {data,error}=await req.db.from('resume_versions').select('document').eq('id',req.params.id).maybeSingle();
  if(error)throw error;
  if(!data)return res.status(404).json({error:'Résumé version not found'});
  res.type('application/x-tex').attachment('resume.tex').send(renderLatex(data.document));
});

app.post('/api/resumes/:id/suggestions',privateResume,async(req,res)=>{
  const {jobId,document,allowModel=false}=req.body ?? {};
  if(!validId(jobId)||!validateDocument(document))return res.status(400).json({error:'Add a valid role and editable résumé'});
  const {data:job,error}=await req.db.from('jobs').select(publicJobFields).eq('active',true).eq('id',jobId).maybeSingle();
  if(error)throw error;
  if(!job)return res.status(404).json({error:'Open role not found'});
  const [result]=rankRoles(req.resumeRecord.extracted_text,[job]);
  if(allowModel!==true)return res.json({evidence:result.evidence,suggestions:[]});
  if(!env.MODEL_BASE_URL||!env.MODEL_NAME)return res.status(503).json({error:'The local résumé model is not configured',evidence:result.evidence});
  const suggestions=await suggestEdits(document,job,{url:env.MODEL_BASE_URL,name:env.MODEL_NAME});
  res.json({evidence:result.evidence,suggestions});
});

app.use((error,_req,res,_next)=>{
  if(error instanceof multer.MulterError)return res.status(413).json({error:'Upload a single file of up to 4 MB'});
  if(error instanceof SyntaxError && error.status===400)return res.status(400).json({error:'Invalid JSON'});
  if(error.status===413)return res.status(413).json({error:'The request is too large'});
  console.error('Request failed',error.code || error.name || 'unknown error');
  res.status(500).json({error:'The request failed. Please try again.'});
});

const port=Number(env.PORT || 4190);
export default app;
if (!env.VERCEL) app.listen(port,env.HOST || '127.0.0.1',()=>console.info(`Ciudad Talento backend listening on port ${port}`));
