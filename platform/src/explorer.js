import {readDirectory} from './directory-source.js';
import {discoverySnapshot} from './discovery-refresh.js';
import {readCareerPage} from './career-page.js';
import Parser from 'rss-parser';
import {fetchJobs} from './job-feeds.js';

import {loadPublicFeed} from './public-cache.js';

export async function directory(){
  const [rows,snapshot]=await Promise.all([readDirectory(),discoverySnapshot()]);
  const checked=await Promise.all(rows.map(async company=>{
    let jobs=[],feedState='careers',checkedAt=null;
    if(company.board||company.careers){
      try{
        const key=company.board?JSON.stringify(company.board):"career-v2:"+company.careers;
        const result=await loadPublicFeed(key,86400000,()=>company.board?fetchJobs(company.board):readCareerPage(company.careers));
        jobs=company.city==='Bengaluru'?result.items.filter(j=>/\b(?:bengaluru|bangalore)\b/i.test(j.location)):result.items;
        checkedAt=new Date(result.checkedAt).toISOString();
        feedState=jobs.length||company.board?'live':'careers';
      }
      catch{feedState='unavailable'}
    }
    return {...company,jobs,feedState,checkedAt};
  }));
  const combined=new Map(snapshot.companies.map(company=>[company.id,company]));
  for(const entry of checked){
    const regional=combined.get(entry.id);
    if(!regional){combined.set(entry.id,entry);continue}
    const jobs=new Map([...regional.jobs,...entry.jobs].map(j=>[j.url,j]));
    combined.set(entry.id,{...regional,...entry,jobs:[...jobs.values()],founderVerified:Boolean(entry.founder)||regional.founderVerified,
      sources:[...entry.sources,...regional.sources]});
  }
  return [...combined.values()];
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
