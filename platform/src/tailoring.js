import { createHash } from 'node:crypto';
export function discoveredJobs(companies){
  const jobs=new Map();
  for(const company of companies){
    if(!/^(?:bengaluru|bangalore)$/i.test(company.city||''))continue;
    for(const item of company.jobs){
      if(!item.url||jobs.has(item.url))continue;
      jobs.set(item.url,{
        id:'atlas-'+createHash('sha256').update(item.url).digest('hex'),
        title:item.title,description:item.description||'',url:item.url,location:item.location||'',
        companies:{name:company.name,country_code:'IN'},companySlug:company.id
      });
    }
  }
  return [...jobs.values()];
}
export const isDiscoveryId=id=>typeof id==='string'&&/^atlas-[\da-f]{64}$/.test(id);
