import {readFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {get,put} from '@vercel/blob';
import {convert} from 'html-to-text';
import {boards,reference,contactPages} from './discovery-sources.js';

const objectName='discovery/bengaluru-v1.json.gz';
const bundled=new URL('../data/discovery-bengaluru.json.gz',import.meta.url);
let memory,pending,readAt=0;
const text=value=>typeof value==='string'&&!value.startsWith('$')?value.trim():'';
const bengaluru=/\b(?:bengaluru|bangalore)\b/i;
function httpsUrl(value){
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null}catch{return null}
}
// Parse the public homepage data as JSON. Nothing in the HTML is evaluated.
export function parseCompanies(html){
  const pieces=[];
  for(const m of html.matchAll(/<script\b[^>]*>self\.__next_f\.push\(([\s\S]*?)\)<\/script>/g)){
    const packet=JSON.parse(m[1]);if(typeof packet[1]==='string')pieces.push(packet[1]);
  }
  const content=pieces.join(''),mark='"startups":',start=content.indexOf(mark);
  if(start===-1)throw Error('Reference company list unavailable');
  const begin=content.indexOf('[',start+mark.length);
  let depth=0,string=false,escape=false;
  for(let i=begin;i<content.length;i++){
    const ch=content[i];
    if(string){if(escape)escape=false;else if(ch==='\\')escape=true;else if(ch==='"')string=false;continue}
    if(ch==='"')string=true;else if(ch==='[')depth++;else if(ch===']'&&--depth===0){
      const rows=JSON.parse(content.slice(begin,i+1)).filter(r=>['startup','vc'].includes(r.kind)&&text(r.name)&&/^[a-z0-9][a-z0-9-]+$/.test(r.slug));
      if(!rows.length)throw Error('Empty regional directory');
      return rows.map(r=>{
        const area=text(r.area),website=httpsUrl(r.website),sector=text(r.sector)||(r.kind==='vc'?'Venture capital':'Startup');
        const valid=Number.isFinite(r.lat)&&Number.isFinite(r.lng)&&r.lat>=12.2&&r.lat<=13.51&&r.lng>=77.05&&r.lng<=78;
        return {id:r.slug,companyId:null,name:r.name,kind:r.kind,city:'Bengaluru',sector,founder:text(r.founders)||'Founder unconfirmed',founderVerified:Boolean(text(r.founders)),role:text(r.founders)?'Founder(s)':'',background:'',
          summary:[sector,area||'Bengaluru',r.founded_year&&Number.isInteger(r.founded_year)?'Founded '+r.founded_year:''].filter(Boolean).join(' · '),
          website,careers:null,email:null,emailLabel:null,tags:Array.isArray(r.tags)?r.tags.map(text).filter(Boolean).slice(0,15):[],
          coordinates:valid?[r.lat,r.lng]:null,precision:valid?'Approximate directory point'+(area?' · '+area:''):'Office coordinates unavailable',
          sources:[{label:'Bangalore Startup Map · company record',url:reference+'company/'+r.slug}],jobs:[],checkedAt:null,feedState:'careers'};
      });
    }
  }
  throw Error('Incomplete regional directory');
}
async function fetchLimited(url,limit=7000000){
  const r=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'CiudadTalento/1.0 (Bengaluru jobs directory)'}});
  if(!r.ok)throw Error('Source HTTP '+r.status);
  const parts=[];let size=0;
  for await(const p of r.body){size+=p.length;if(size>limit)throw Error('Source response too large');parts.push(p)}
  return Buffer.concat(parts).toString();
}
const skillNames=['TypeScript','JavaScript','Python','Java','Golang','Go','Rust','Scala','Ruby','C++','C#','SQL','PostgreSQL','MySQL','Redis','MongoDB','Snowflake','BigQuery','Spark','Kafka','React','Angular','Node.js','Next.js','Django','Spring','AWS','Azure','GCP','Kubernetes','Docker','Terraform','Linux','distributed systems','data structures','machine learning','deep learning','data science','data engineering','generative AI','LLM','statistics','product design','UX','UI','Figma','research','product management','project management','program management','market research','growth marketing','marketing','sales','account management','business development','analytics','operations','finance','accounting','financial analysis','compliance','security','communication','leadership','customer success','customer support','technical support','testing','automation','backend','frontend','full stack','design systems','accessibility','engineering'];
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const skillTerms=skillNames.map(name=>[name,new RegExp('(?:^|[^a-z0-9])'+escapeRegex(name)+'(?:$|[^a-z0-9])','i')]);
function jobEvidence(content){
  if(!content)return '';
  // Greenhouse often embeds encoded markup. Retain role terms rather than employer boilerplate.
  const decoded=String(content).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  const plain=convert(decoded,{wordwrap:false,selectors:[{selector:'a',options:{ignoreHref:true}}]});
  const relevant=plain.split(/(?:what (?:you.ll|you will) (?:do|bring)|qualifications|responsibilities|what we.re looking for|requirements)/i).slice(1).join(' ')||plain;
  const skills=skillTerms.filter(([,rx])=>rx.test(relevant)).map(([name])=>name);
  return skills.join(', ');
}
export function regionalJobs(rows,now=Date.now()){
  if(!Array.isArray(rows))throw Error('Malformed employer board');
  const jobs=new Map();
  for(const r of rows){
    const location=text(r.location?.name),url=httpsUrl(r.absolute_url),title=text(r.title);
    if(!bengaluru.test(location)||!url||!title||!r.id||Date.parse(r.application_deadline)<now)continue;
    const first=Date.parse(r.first_published);
    if(first>now)continue;
    const type=r.metadata?.find?.(m=>/employment type/i.test(m.name||''))?.value;
    const description=jobEvidence(r.content);
    jobs.set(url,{external_id:String(r.id),title,location,url,description,employment_type:text(type)||null,published_at:Number.isFinite(first)?new Date(first).toISOString():null});
  }
  return [...jobs.values()];
}
function employerStub(source){
  // A location in a posting supports a city reference, not an inferred office address.
  return {id:source.slug,name:source.name,companyId:null,city:'Bengaluru',sector:source.sector,summary:'Bengaluru openings published by '+source.name+'.',
    founder:'Founder unconfirmed',founderVerified:false,role:'',background:'',website:source.website,careers:null,email:null,emailLabel:null,tags:[],
    coordinates:[12.9716,77.5946],precision:'Bengaluru city reference · employer lists city, office unconfirmed',sources:[],jobs:[]};
}
export function publishedContacts(html,page,founders=''){
  const domain=new URL(page).hostname.replace(/^www\./,'');
  const founderEmails=[];
  function inspect(node){
    if(!node||typeof node!=='object')return;
    if(Array.isArray(node)){node.forEach(inspect);return}
    for(const f of [node.founder,node.founders].flat().filter(x=>x&&typeof x==='object')){
      if(f.email&&typeof f.name==='string'&&founders.toLowerCase().includes(f.name.toLowerCase()))founderEmails.push(f.email);
    }
    if(node['@graph'])inspect(node['@graph']);
  }
  for(const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{inspect(JSON.parse(m[1]))}catch{}}
  const mailbox=value=>{const raw=String(value).replace(/^mailto:/i,'').split('?')[0].toLowerCase();return raw.endsWith('@'+domain)&&/^[a-z0-9._+%-]+@[a-z0-9.-]+$/i.test(raw)?raw:null};
  for(const candidate of founderEmails){const email=mailbox(candidate);if(email)return {email,emailLabel:'Founder work email published by company'}}
  const visible=convert(html,{wordwrap:false,selectors:[{selector:'a',options:{ignoreHref:true}}]});
  const candidates=[...html.matchAll(/href\s*=\s*["']mailto:([^"']+)["']/gi)].map(m=>m[1]);
  candidates.push(...(visible.match(/(?:careers?|talent|jobs?|hiring|contact|hello|info)@[a-z0-9.-]+\.[a-z]{2,}/gi)||[]));
  const valid=candidates.map(mailbox).filter(Boolean);
  const recruiting=valid.find(e=>/^(careers?|talent|jobs?|hiring)@/.test(e));
  if(recruiting)return {email:recruiting,emailLabel:'Published recruiting inbox'};
  const generic=valid.find(e=>/^(contact|hello|info)@/.test(e));
  if(generic)return {email:generic,emailLabel:'Published company inbox'};
  return null;
}
async function employerBoard(source,companies,previous,now){
  const entry=companies.get(source.slug)||employerStub(source);
  const api='https://boards-api.greenhouse.io/v1/boards/'+source.board+'/jobs?content=true';
  try{
    const raw=JSON.parse(await fetchLimited(api,14000000));
    entry.jobs=regionalJobs(raw.jobs,now);
    entry.checkedAt=new Date(now).toISOString();entry.feedState='live';
  }catch{
    const old=previous?.companies.find(c=>c.id===source.slug);
    entry.jobs=[];entry.checkedAt=old?.checkedAt||null;entry.feedState='unavailable';
  }
  entry.careers='https://job-boards.greenhouse.io/'+source.board;
  entry.sources.push({label:'Employer job board · location and listings',url:entry.careers});
  if(source.contactPage)await refreshContact(entry,source.contactPage);
  companies.set(source.slug,entry);
}
async function refreshContact(entry,url){
  if(!entry)return;
  try{
    const contact=publishedContacts(await fetchLimited(url,3000000),url,entry.founder);
    if(contact){Object.assign(entry,contact);entry.sources.push({label:'Company-published contact',url})}
  }catch{/* A missing contact remains unpublished. */}
}
export async function createDiscoverySnapshot(previous=null){
  const now=Date.now();
  const list=parseCompanies(await fetchLimited(reference));
  const companies=new Map(list.map(c=>[c.id,c]));
  await Promise.all([...boards.map(source=>employerBoard(source,companies,previous,now)),
    ...contactPages.map(({slug,url})=>refreshContact(companies.get(slug),url))]);
  const values=[...companies.values()];
  if(!values.some(c=>c.feedState==='live'))throw Error('All employer feeds unavailable');
  return {schema:1,checkedAt:new Date(now).toISOString(),companies:values};
}
export function summarizeDiscovery(snapshot){
  return {checkedAt:snapshot.checkedAt,companies:snapshot.companies.length,mapped:snapshot.companies.filter(c=>c.coordinates).length,
    jobs:new Set(snapshot.companies.flatMap(c=>c.jobs.map(j=>j.url))).size,connectedBoards:boards.length,publishedContacts:snapshot.companies.filter(c=>c.email).length,
    unavailableBoards:snapshot.companies.filter(c=>c.feedState==='unavailable').map(c=>c.name)};
}
async function persisted(){
  if(process.env.BLOB_READ_WRITE_TOKEN){
    try{
      const blob=await get(objectName,{access:'public',useCache:false});
      if(blob?.statusCode===200)return JSON.parse(gunzipSync(Buffer.from(await new Response(blob.stream).arrayBuffer())));
    }catch{/* Local bundled snapshot remains available during provider outages. */}
  }
  return JSON.parse(gunzipSync(await readFile(bundled)));
}
export async function discoverySnapshot(){
  if(memory&&Date.now()-readAt<300000)return memory;
  const data=await persisted();
  if(!memory||Date.parse(data.checkedAt)>Date.parse(memory.checkedAt))memory=data;
  readAt=Date.now();return memory;
}
export async function refreshDiscovery(){
  if(pending)return pending;
  pending=(async()=>{
    const before=await discoverySnapshot();
    // Calls in one daily refresh window share the same public snapshot.
    if(process.env.BLOB_READ_WRITE_TOKEN&&new Date().toISOString().slice(0,10)===before.checkedAt.slice(0,10)){
      const remote=await get(objectName,{access:'public',useCache:false});
      if(remote?.statusCode===200){await remote.stream.cancel();return summarizeDiscovery(before)}
    }
    const after=await createDiscoverySnapshot(before);
    if(process.env.BLOB_READ_WRITE_TOKEN){
      await put(objectName,gzipSync(JSON.stringify(after)),{access:'public',allowOverwrite:true,addRandomSuffix:false,contentType:'application/gzip',cacheControlMaxAge:60});
    }else if(process.env.VERCEL)throw Error('Durable discovery storage is not configured');
    memory=after;readAt=Date.now();return summarizeDiscovery(after);
  })().finally(()=>{pending=null});
  return pending;
}
