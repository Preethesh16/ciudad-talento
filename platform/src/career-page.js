import {createHash} from 'node:crypto';
import { convert } from 'html-to-text';

// Career page sources are configured by the directory maintainer.
export function structuredJobs(html,pageUrl,now=Date.now()){
  const jobs=new Map();
  function collect(node){
    if(Array.isArray(node)){node.forEach(collect);return}
    if(!node || typeof node!=='object')return;
    if(node['@graph'])collect(node['@graph']);
    if(![node['@type']].flat().includes('JobPosting') || !node.title)return;
    if(Date.parse(node.validThrough)<now || Date.parse(node.datePosted)>now)return;
    let url;
    try{url=new URL(node.url || pageUrl,pageUrl)}catch{return}
    if(url.protocol!=='https:')return;
    const places=[node.jobLocation].flat().filter(Boolean);
    const location=places.map(place=>place.address?.addressLocality).filter(Boolean).join(', ');
    jobs.set(url.href,{external_id:createHash('sha256').update(url.href).digest('hex'),title:String(node.title),description:convert(String(node.description||'')).slice(0,60000),location,
      url:url.href,published_at:node.datePosted||null,employment_type:[node.employmentType].flat().filter(Boolean).join(', ')});
  }
  for(const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{collect(JSON.parse(script[1]))}catch{continue}
  }
  return [...jobs.values()];
}
export async function readCareerPage(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Career page unavailable');
  const buffer=[];let bytes=0;
  for await(const chunk of response.body){bytes+=chunk.length;if(bytes>2500000)throw Error('Career page too large');buffer.push(chunk)}
  return structuredJobs(Buffer.concat(buffer).toString('utf8'),url);
}
