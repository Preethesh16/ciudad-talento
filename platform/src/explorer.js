import {readDirectory} from './directory-source.js';
import {discoverySnapshot} from './discovery-refresh.js';
import {readCareerPage} from './career-page.js';
import Parser from 'rss-parser';
import {fetchJobs} from './job-feeds.js';
import {canonicalJobUrl,enrichJob,isBengaluruJob} from './job-intelligence.js';

import {loadPublicFeed} from './public-cache.js';

const officialCareerPages=new Map([
  ['nvidia-india','https://www.nvidia.com/en-us/about-nvidia/careers/']
]);

export async function directory(){
  const [rows,snapshot]=await Promise.all([readDirectory(),discoverySnapshot()]);
  const combined=new Map(snapshot.companies.map(company=>[company.id,company]));
  const checked=await Promise.all(rows.map(async company=>{
    const recorded=combined.get(company.id);
    if(snapshot.schema>=2&&['live','stale','unavailable'].includes(recorded?.feedState)){
      return {...company,jobs:recorded.jobs,feedState:recorded.feedState,checkedAt:recorded.checkedAt};
    }
    let jobs=[],feedState='careers',checkedAt=null;
    if(company.board||company.careers){
      try{
        const key=company.board?JSON.stringify(company.board):"career-v3:"+company.careers;
        const result=await loadPublicFeed(key,86400000,()=>company.board?fetchJobs(company.board):readCareerPage(company.careers));
        checkedAt=new Date(result.checkedAt).toISOString();
        jobs=result.items.filter(job=>company.city!=='Bengaluru'||isBengaluruJob(job)).map(job=>({
          ...job,source:{...job.source,checkedAt,status:'verified'}
        }));
        feedState=jobs.length||company.board?'live':'careers';
      }
      catch{feedState='unavailable'}
    }
    return {...company,jobs,feedState,checkedAt};
  }));
  for(const entry of checked){
    const regional=combined.get(entry.id);
    if(!regional){combined.set(entry.id,entry);continue}
    const jobs=entry.feedState==='live'?entry.jobs:[...regional.jobs,...entry.jobs];
    combined.set(entry.id,{...regional,...entry,jobs,founderVerified:Boolean(entry.founder)||regional.founderVerified,
      sources:[...new Map([...(entry.sources||[]),...(regional.sources||[])].map(source=>[source.url,source])).values()]});
  }
  for(const [id,careers] of officialCareerPages){
    const company=combined.get(id);
    if(company&&!company.careers)combined.set(id,{...company,careers});
  }
  return [...combined.values()].map(company=>{
    const jobs=new Map();
    for(const job of company.jobs){
      if(company.city==='Bengaluru'&&!isBengaluruJob(job))continue;
      try{
        const url=canonicalJobUrl(job.url);
        const source=job.source||{label:'Employer posting',url,checkedAt:company.checkedAt,status:company.feedState==='live'?'verified':'stale'};
        jobs.set(url,job.department?{...job,url,source}:enrichJob({...job,url,source}));
      }catch{/* Ignore unusable links from earlier snapshots. */}
    }
    return {...company,jobs:[...jobs.values()]};
  });
}
export async function news(){
  const url=process.env.NEWS_RSS_URL || 'https://news.google.com/rss/search?q=Bengaluru+startup&hl=en-IN&gl=IN&ceid=IN:en';
  const feed=await loadPublicFeed('news-v1:'+url,3600000,async()=>{
    const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('Feed unavailable');
    const feed=await new Parser().parseString(await response.text());
    return feed.items.filter(i=>/^https?:\/\//i.test(i.link)).filter(i=>typeof i.title==='string')
      .sort((a,b)=>(Date.parse(b.isoDate)||0)-(Date.parse(a.isoDate)||0)).slice(0,40)
      .map(i=>({title:i.title,url:i.link,date:i.isoDate,publisher:i.title.split(' - ').at(-1),
        topics:headlineTopics(i.title)}));
  });
  return feed.items;
}

function headlineTopics(title){
  const categories=[];
  if(/\b(funding|fundraise|funding round|invests?|raised?|raises|seed round|series [a-f])\b/i.test(title))categories.push('Funding');
  if(/\b(launch(?:es|ed)?|unveils?|introduces?|rolls out|debuts?)\b/i.test(title))categories.push('Launches');
  if(/\b(hir(?:e|es|ing)|recruits?|recruitment|internships?|jobs?)\b/i.test(title))categories.push('Hiring');
  return categories;
}
