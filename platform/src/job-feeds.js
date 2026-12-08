import {convert} from 'html-to-text';
import {canonicalJobUrl,enrichJob,structuredCompensation} from './job-intelligence.js';

const maxBytes=14*1024*1024;
const feedUrl={
  ashby:board=>'https://api.ashbyhq.com/posting-api/job-board/'+board+'?includeCompensation=true',
  lever:board=>'https://api.lever.co/v0/postings/'+board+'?mode=json',
  greenhouse:board=>'https://boards-api.greenhouse.io/v1/boards/'+board+'/jobs?content=true'
};
export const sourceLabels={ashby:'Ashby',lever:'Lever',greenhouse:'Greenhouse'};
const text=(value,limit)=>typeof value==='string'?value.trim().slice(0,limit):'';
const parsedDate=value=>Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;

export function normalizeJob(provider,row){
  if(!row||typeof row!=='object')throw Error('Invalid job item');
  if(provider==='ashby'){
    if(typeof row.isListed!=='boolean')throw Error('Ashby job visibility is missing');
    if(!row.isListed)return null;
  }
  const ashby=provider==='ashby',lever=provider==='lever';
  const url=canonicalJobUrl(ashby?row.jobUrl:lever?row.hostedUrl:row.absolute_url);
  const external_id=ashby?new URL(url).pathname.split('/').filter(Boolean).at(-1):String(row.id??'');
  const title=text(lever?row.text:row.title,300);
  if(!external_id||!title||external_id.length>180)throw Error('Job identifier or title missing');

  const html=ashby?row.descriptionHtml:lever?row.description:row.content;
  const plain=ashby?row.descriptionPlain:lever
    ?[row.descriptionPlain,...(row.lists||[]).map(item=>convert(item.content||'',{wordwrap:false})),row.additionalPlain].filter(Boolean).join('\n'):null;
  const description=text(plain,60000)||text(convert(String(html??'').slice(0,200000)
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&'),
    {wordwrap:false,selectors:[{selector:'a',options:{ignoreHref:true}}]}),60000);
  const locations=ashby?[row.location,...(row.secondaryLocations||[]).map(place=>place.location)]
    :lever?[row.categories?.location,...(row.categories?.allLocations||[])]:[row.location?.name];
  const location=[...new Set(locations.filter(Boolean))].join(' · ').slice(0,300);
  const employment=ashby?row.employmentType:lever?row.categories?.commitment
    :row.metadata?.find(entry=>/employment type/i.test(entry.name||''))?.value;
  const department=ashby?(row.department||row.team):lever?(row.categories?.department||row.categories?.team)
    :row.departments?.map(value=>value.name).filter(Boolean).join(' ');
  const ashbyPay=locations.filter(Boolean).length===1&&row.compensation?.compensationTierSummary;
  return enrichJob({
    external_id,title,location,employment_type:text(employment,100)||null,description,url,
    published_at:parsedDate(ashby?row.publishedAt:lever?row.createdAt:row.first_published),
    expires_at:parsedDate(row.application_deadline)
  },{
    department,details:ashbyPay?description+'\nCompensation: '+ashbyPay:description,
    pay:lever?structuredCompensation(row.salaryRange):null,
    source:{label:sourceLabels[provider],url}
  });
}

export async function fetchJobs(source,fetcher=fetch){
  const endpoint=Object.hasOwn(feedUrl,source.provider)&&feedUrl[source.provider];
  if(!endpoint||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(source.board_key))throw Error('Unsupported job source');
  const response=await fetcher(endpoint(source.board_key),{
    redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'}
  });
  if(!response.ok)throw Error('Job source returned HTTP '+response.status);
  if(!response.body)throw Error('Job source returned no body');
  let size=0;
  const chunks=[];
  for await(const chunk of response.body){
    size+=chunk.length;
    if(size>maxBytes)throw Error('Job feed exceeds the response limit');
    chunks.push(chunk);
  }
  const payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const jobs=source.provider==='lever'?payload:payload?.jobs;
  if(!Array.isArray(jobs))throw Error('Job feed is missing its jobs list');
  return [...new Map(jobs.map(row=>normalizeJob(source.provider,row))
    .filter(Boolean).map(row=>[row.external_id,row])).values()];
}

export function calendarDay(now,timeZone){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(now).map(part=>[part.type,part.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
