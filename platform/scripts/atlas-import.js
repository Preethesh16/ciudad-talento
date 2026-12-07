// Generate a transaction for the Supabase SQL editor using public source data.
import {readFile} from 'node:fs/promises';
import {directory} from '../src/explorer.js';
const source=JSON.parse(await readFile(new URL('../data/directory.json',import.meta.url),'utf8'));
const catalogue=await directory();
const records=source.map(company=>{
  const snapshot=catalogue.find(c=>c.id===company.id);
  if(!snapshot||snapshot.feedState==='unavailable')throw Error('Could not verify '+company.name);
  const {jobs}=snapshot;
  const founderSource=company.sources.find(s=>/founder/i.test(s.label))||company.sources[0];
  const contactSource=company.sources.find(s=>/email|contact|inbox/i.test(s.label));
  return {profile:company,jobs,founderSource:founderSource.url,contactSource:contactSource?.url||null};
});
const literal=JSON.stringify(records).replaceAll("'","''");
console.log(`begin;
do $import$
declare
  entry jsonb; p jsonb; org uuid; person uuid; board uuid;
  day date := (now() at time zone 'Asia/Kolkata')::date;
begin
  for entry in select * from jsonb_array_elements('${literal}'::jsonb) loop
    p := entry->'profile';
    insert into public.companies(name,website,country_code,profile_url) values(p->>'name',p->>'website','IN',p->>'website')
      on conflict(website) do nothing;
    select id into strict org from public.companies where website=p->>'website';
    insert into public.atlas_listings(slug,company_id,profile,published) values(p->>'id',org,p-'id',true)
      on conflict(slug) do nothing;
    insert into public.founders(company_id,name,role,background,source_url)
      values(org,p->>'founder',p->>'role',p->>'background',entry->>'founderSource')
      on conflict(company_id,name,source_url) do nothing;
    select id into strict person from public.founders where company_id=org and name=p->>'founder' and source_url=entry->>'founderSource';
    if p->>'email' is not null and entry->>'contactSource' is not null then
      insert into public.business_contacts(founder_id,email,source_url,published_purpose,verification)
        values(person,p->>'email',entry->>'contactSource',p->>'emailLabel','published')
        on conflict(founder_id,email) do nothing;
    end if;
    insert into public.job_sources(company_id,provider,board_key,careers_url)
      values(org,coalesce(p->'board'->>'provider','career_page'),coalesce(p->'board'->>'board_key',p->>'id'),p->>'careers')
      on conflict(provider,board_key) do nothing;
    select id into strict board from public.job_sources where company_id=org and
      provider=coalesce(p->'board'->>'provider','career_page') and board_key=coalesce(p->'board'->>'board_key',p->>'id');
    if public.claim_job_source(board,day) then perform public.publish_job_snapshot(board,day,entry->'jobs');end if;
  end loop;
end $import$;
commit;
select (select count(*) from public.atlas_listings where published) as published_companies,
       (select count(*) from public.jobs where active) as active_jobs;`);
