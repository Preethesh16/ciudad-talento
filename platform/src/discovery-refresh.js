import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {get,put} from '@vercel/blob';
import {convert} from 'html-to-text';
import {boards,reference,contactPages} from './discovery-sources.js';
import {fetchJobs,normalizeJob,sourceLabels} from './job-feeds.js';
import {isBengaluruJob} from './job-intelligence.js';
import {readCareerPage} from './career-page.js';
import {readDirectory} from './directory-source.js';
import {attachSocialSources,classifyUnclearJobs} from './discovery-enrichment.js';

const objectName='discovery/bengaluru-v1.json.gz';
const bundled=new URL('../data/discovery-bengaluru.json.gz',import.meta.url);
const localSnapshot=fileURLToPath(new URL('../.cache/discovery-bengaluru.json.gz',import.meta.url));
let memory,pending,readAt=0;
const text=value=>typeof value==='string'&&!value.startsWith('$')?value.trim():'';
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
        return {id:r.slug,companyId:null,name:r.name,kind:r.kind,city:'Bengaluru',sector,stage:text(r.stage)||null,founder:text(r.founders)||'Founder unconfirmed',founderVerified:Boolean(text(r.founders)),role:text(r.founders)?'Founder(s)':'',background:'',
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
  return verifiedJobs(rows.map(row=>{
    try{return normalizeJob('greenhouse',row)}catch{return null}
  }).filter(Boolean),now);
}
function verifiedJobs(jobs,now){
  return [...new Map(jobs.filter(job=>isBengaluruJob(job,now)).map(job=>[job.url,{
    ...job,description:jobEvidence(job.description),
    source:{...job.source,status:'verified',checkedAt:new Date(now).toISOString()}
  }])).values()];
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
const boardPages={greenhouse:'https://job-boards.greenhouse.io/',ashby:'https://jobs.ashbyhq.com/',lever:'https://jobs.lever.co/'};

function lastKnownJobs(company,now){
  if(!company?.checkedAt||now-Date.parse(company.checkedAt)>7*86400000)return [];
  return company.jobs.filter(job=>isBengaluruJob(job,now)).map(job=>({
    ...job,source:{label:'Employer career feed',url:job.url,...job.source,checkedAt:company.checkedAt,status:'stale'}
  }));
}

async function collectEmployer(source,entry,previous,now){
  const provider=source.provider||'greenhouse';
  const boardPage=source.board&&boardPages[provider]+source.board;
  const careers=source.careers||boardPage;
  try{
    const jobs=source.board?await fetchJobs({provider,board_key:source.board}):await readCareerPage(careers);
    entry.jobs=verifiedJobs(jobs,now);
    entry.checkedAt=new Date(now).toISOString();entry.feedState='live';
  }catch(error){
    console.warn('Job source unavailable for '+entry.name+': '+error.message);
    entry.jobs=lastKnownJobs(previous,now);
    entry.checkedAt=previous?.checkedAt||null;
    entry.feedState=entry.jobs.length?'stale':'unavailable';
  }
  entry.careers=careers;
  entry.sources.push({label:(source.board?sourceLabels[provider]:'Employer careers page')+' · listings',url:boardPage||careers});
  if(source.contactPage)await refreshContact(entry,source.contactPage);
}
async function refreshContact(entry,url){
  if(!entry)return;
  try{
    const contact=publishedContacts(await fetchLimited(url,3000000),url,entry.founder);
    if(contact){Object.assign(entry,contact);entry.sources.push({label:'Company-published contact',url})}
  }catch{/* A missing contact remains unpublished. */}
}
async function runCollection(tasks){
  for(let offset=0;offset<tasks.length;offset+=6)await Promise.all(tasks.slice(offset,offset+6).map(task=>task()));
}

function resetCompany(company){
  return {...company,jobs:[],checkedAt:null,feedState:'careers',sources:[...new Map((company.sources||[]).map(source=>[source.url,source])).values()]};
}

export async function createDiscoverySnapshot(previous=null){
  const now=Date.now();
  const before=new Map(previous?.companies.map(company=>[company.id,company]));
  const regional=fetchLimited(reference).then(parseCompanies).catch(error=>{
    if(!before.size)throw error;
    console.warn('Regional directory unavailable. Reusing the last directory.');
    return [...before.values()];
  });
  const [list,curated]=await Promise.all([regional,readDirectory()]);
  const companies=new Map(list.map(company=>[company.id,resetCompany(company)]));
  const sources=new Map(boards.map(source=>[source.slug,source]));
  for(const row of curated){
    const current=companies.get(row.id);
    companies.set(row.id,resetCompany({...current,...row,sources:[...(row.sources||[]),...(current?.sources||[])]}));
    if(!sources.has(row.id)&&(row.board||row.careers)){
      sources.set(row.id,{slug:row.id,provider:row.board?.provider,board:row.board?.board_key,careers:row.careers});
    }
  }
  const feeds=[...sources.values()].map(source=>async()=>{
    const entry=companies.get(source.slug)||employerStub(source);
    await collectEmployer(source,entry,before.get(entry.id),now);
    companies.set(entry.id,entry);
  });
  await runCollection([...feeds,...contactPages.map(({slug,url})=>()=>refreshContact(companies.get(slug),url))]);
  const values=[...companies.values()].map(company=>({...company,sources:[...new Map(company.sources.map(source=>[source.url,source])).values()]}));
  if(!values.some(c=>c.feedState==='live'))throw Error('All employer feeds unavailable');
  await Promise.all([attachSocialSources(values),classifyUnclearJobs(values)]);
  return {schema:2,checkedAt:new Date(now).toISOString(),companies:values};
}
export function summarizeDiscovery(snapshot){
  return {checkedAt:snapshot.checkedAt,companies:snapshot.companies.length,mapped:snapshot.companies.filter(c=>c.coordinates).length,
    jobs:new Set(snapshot.companies.flatMap(c=>c.jobs.map(j=>j.url))).size,
    liveSources:snapshot.companies.filter(c=>c.feedState==='live').length,
    publishedCompensation:snapshot.companies.reduce((count,c)=>count+c.jobs.filter(j=>j.compensation).length,0),
    publishedContacts:snapshot.companies.filter(c=>c.email).length,
    unavailableBoards:snapshot.companies.filter(c=>['unavailable','stale'].includes(c.feedState)).map(c=>c.name)};
}
async function persisted(){
  if(process.env.BLOB_READ_WRITE_TOKEN){
    try{
      const blob=await get(objectName,{access:'public',useCache:false});
      if(blob?.statusCode===200)return JSON.parse(gunzipSync(Buffer.from(await new Response(blob.stream).arrayBuffer())));
    }catch{/* Local bundled snapshot remains available during provider outages. */}
  }
  try{return JSON.parse(gunzipSync(await readFile(process.env.DISCOVERY_SNAPSHOT_FILE||localSnapshot)))}
  catch(error){if(error.code!=='ENOENT')throw error}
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
    if(process.env.BLOB_READ_WRITE_TOKEN&&Date.now()-Date.parse(before.checkedAt)<4*3600000){
      const remote=await get(objectName,{access:'public',useCache:false}).catch(()=>null);
      if(remote?.statusCode===200){await remote.stream.cancel();return summarizeDiscovery(before)}
    }
    const after=await createDiscoverySnapshot(before);
    const bytes=gzipSync(JSON.stringify(after));
    const output=process.env.DISCOVERY_SNAPSHOT_FILE||localSnapshot;
    if(process.env.BLOB_READ_WRITE_TOKEN){
      await put(objectName,bytes,{access:'public',allowOverwrite:true,addRandomSuffix:false,contentType:'application/gzip',cacheControlMaxAge:60});
    }else if(!process.env.VERCEL){
      await mkdir(dirname(output),{recursive:true});
      const draft=output+'.'+randomUUID()+'.tmp';
      try{
        await writeFile(draft,bytes);
        await rename(draft,output);
      }finally{await rm(draft,{force:true})}
    }else if(process.env.VERCEL)throw Error('Durable discovery storage is not configured');
    memory=after;readAt=Date.now();return summarizeDiscovery(after);
  })().finally(()=>{pending=null});
  return pending;
}
