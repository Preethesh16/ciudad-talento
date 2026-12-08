import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {convert} from 'html-to-text';

const city=/\b(?:bengaluru|bangalore)\b/i;
const hack=/hack[ -]?athons?|build[ -]?athons?|hack (?:day|night|weekend|fest)|hackfest/i;
const onlineOnly=e=>/live[ -]?stream|online.only|virtual.only/i.test(e.description||'')&&!/in.person|on.site|hybrid/i.test(e.description||'');
const output=fileURLToPath(new URL('../public/hackathons-feed.json',import.meta.url));
const headers={'User-Agent':'CiudadTalento/1.0 (+https://github.com/Preethesh16/ciudad-talento)'};
const bounded=(value,n=550)=>String(value||'').replace(/\s+/g,' ').trim().slice(0,n);
function plain(html){return convert(html||'',{wordwrap:false,selectors:[{selector:'a',options:{ignoreHref:true}}]});}
async function read(url,json=false,options={}){
  const response=await fetch(url,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error(new URL(url).hostname+' HTTP '+response.status);
  return json?response.json():response.text();
}
function nextData(html){const m=html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);if(!m)throw Error('Unrecognized source format');return JSON.parse(m[1]).props.pageProps;}
function schemas(html){return [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].flatMap(m=>{try{return [JSON.parse(m[1])]}catch{return []}});}
function date(value){const ms=Date.parse(value);return Number.isFinite(ms)?new Date(ms).toISOString():null;}
function safeURL(raw){try{const u=new URL(raw);return u.protocol==='https:'?u.href:null}catch{return null}}
export function point(lat,lng){lat=Number(lat);lng=Number(lng);return lat>=12.5&&lat<=13.65&&lng>=77&&lng<=78.1?[lat,lng]:null;}
function size(min,max){return min&&max?(min===max?String(min):min+'–'+max):null;}
function textTeam(text){const m=text.match(/\b(?:teams? of|team size\s*[:–-]?)\s*(\d{1,2})\s*(?:(?:to|[-–])\s*(\d{1,2}))?\s*(?:members|people|students|participants)?\b/i);return m?size(m[1],m[2]||m[1]):null;}
function evidenceSentence(text,pattern){return bounded(text.split(/(?<=[.!?])\s+|\n+/).find(sentence=>pattern.test(sentence)),320)||null;}
function partnerText(text){return evidenceSentence(text,/in collaboration with|venue partner|sponsored by|in partnership with/i);}
function hiringText(text){return evidenceSentence(text,/hiring hackathon|full[- ]time (?:offers?|roles?)|internship (?:offers?|opportunities)|pre[- ]placement (?:offers?|interviews?)/i);}
function base(fields,text='',links=''){
  const jobLinks=[...new Set(String(links).match(/https:\/\/(?:jobs\.lever\.co|jobs\.ashbyhq\.com|(?:boards|job-boards)\.greenhouse\.io)\/[\w.-]+\/(?:jobs\/)?[a-zA-Z0-9-]{6,}/g)||[])];
  return {...fields,url:safeURL(fields.url),description:bounded(text),team:fields.team||textTeam(text),partners:fields.partners||partnerText(text),hiring:hiringText(text),jobLinks};
}
const today=()=>Date.now();
function notEnded(end,now=today()){return Boolean(end)&&Date.parse(end)>=now;}
function lumaEvent(d,url){
    const e=d.event,g=e.geo_address_info||{};
    if(!city.test(g.city)||e.location_type==='online'||!notEnded(e.end_at))return null;
    const text=(d.description_mirror?.content||[]).map(n=>(n.content||[]).map(child=>child.text||'').join('')).join('\n');
    if(!hack.test(e.name)&&!hack.test(text.slice(0,400)))return null;
    const intro=text.slice(0,650);
    if(onlineOnly({description:intro}))return null;
    const paragraphs=text.split('\n');
    const sponsorHeading=paragraphs.findIndex(p=>/^sponsored by\s*:?$/i.test(p.trim()));
    const names=[];
    if(sponsorHeading>=0){
      for(const line of paragraphs.slice(sponsorHeading+1)){
        const match=line.match(/^[^\p{L}\p{N}]+(.{2,70}?)\.\s/u);
        if(!match)break;names.push(match[1]);
      }
    }
    const sponsorNames=names.join(', ');
    const visible=e.geo_address_visibility==='public'&&g.mode!=='obfuscated';
    const coord=point(e.coordinate?.latitude,e.coordinate?.longitude);
    return base({title:e.name,url,start:date(e.start_at),end:date(e.end_at),venue:visible?g.full_address||g.address:g.sublocality||g.city,
      coordinates:coord,precision:coord?(visible?'Published venue':'Approximate area · address shared by organizer'):null,
      organizer:(d.hosts||[]).map(h=>h.name).join(', '),fee:d.ticket_info?.is_free?'Free':d.ticket_info?.is_free===false?'Paid · see organizer':null,
      registration:d.ticket_info?.is_sold_out?'Sold out':d.registration_availability,partners:sponsorNames||(d.collaborating_calendars||[]).map(c=>c.name).filter(Boolean).join(', ')},text,JSON.stringify(d.description_mirror));
}
async function luma(stats,prior=[]){
  const page=nextData(await read('https://luma.com/discover/bengaluru/ai'));
  const entries=new Map((page.initialEvents||[]).map(row=>[row.event.api_id,row]));
  stats.pages++;stats.scanned+=entries.size;
  const seenCursors=new Set();let cursor=null;
  do{
    const params=new URLSearchParams({discover_place_api_id:page.place.api_id,query:'hackathon',pagination_limit:60});
    if(cursor)params.set('pagination_cursor',cursor);
    const result=await read('https://api2.luma.com/discover/get-paginated-events?'+params,true);
    if(!Array.isArray(result.entries))throw Error('Unexpected discovery search');
    stats.pages++;stats.scanned+=result.entries.length;
    for(const row of result.entries)entries.set(row.event.api_id,row);
    cursor=result.has_more&&result.next_cursor;
    if(result.has_more&&(!cursor||seenCursors.has(cursor)))throw Error('Invalid Luma cursor');
    if(cursor)seenCursors.add(cursor);
  }while(cursor);
  const byUrl=new Map(prior.filter(e=>e.source==='Luma').map(e=>[e.url,e]));
  const candidates=[...entries.values()].map(r=>r.event).filter(e=>city.test(e.geo_address_info?.city)&&e.location_type!=='online'&&notEnded(e.end_at));
  const key=e=>'https://luma.com/'+encodeURIComponent(e.url);

  const cacheFile=new URL('../.cache/hackathon-luma-detail.json',import.meta.url);
  let cache={};try{cache=JSON.parse(await readFile(cacheFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const priority=e=>byUrl.has(key(e))||hack.test(e.name)?2:!cache[key(e)]?1:0;
  candidates.sort((a,b)=>priority(b)-priority(a)||(cache[key(a)]?.time||0)-(cache[key(b)]?.time||0)||Date.parse(a.start_at)-Date.parse(b.start_at));
  const events=[];let requests=0,limited=false;
  function fallback(e,url){
    const cached=byUrl.get(url)||cache[url]?.event;
    if(cached){events.push(cached);return;}
    if(!hack.test(e.name)||/virtual|online|livestream/i.test(e.name))return;
    const listing=lumaEvent(entries.get(e.api_id),url);
    if(listing)events.push(listing);
  }
  for(const e of candidates){
    const url=key(e),cached=cache[url];
    if(cached&&Date.now()-cached.time<(cached.event?12:72)*3600000){if(cached.event)events.push(cached.event);continue;}
    if(limited||requests>=24){stats.deferredDetails=(stats.deferredDetails||0)+1;fallback(e,url);continue;}
    if(requests++)await new Promise(resolve=>setTimeout(resolve,1100));
    let event;
    try{event=lumaEvent(nextData(await read(url)).initialData.data,url);}
    catch(error){
      if(!/HTTP 429/.test(error.message))throw error;
      stats.partial='Luma rate limit; retained previously verified events';limited=true;
      fallback(e,url);continue;
    }
    cache[url]={time:Date.now(),event};if(event)events.push(event);
  }
  stats.detailRequests=requests;stats.candidates=candidates.length;
  const active=new Set(candidates.map(key));cache=Object.fromEntries(Object.entries(cache).filter(([url])=>active.has(url)));
  await mkdir(new URL('../.cache/',import.meta.url),{recursive:true});await writeFile(cacheFile,JSON.stringify(cache));
  return events;
}
// Offset/page traversals stop at the provider's advertised end and guard against a repeated page.
export async function collectPages(load,identify,stats){
  const items=[],seen=new Set();
  for(let index=0; ;index++){
    const page=await load(index,items.length);
    if(!Array.isArray(page.rows))throw Error('Unexpected result page');
    stats.pages++;stats.scanned+=page.rows.length;
    const ids=page.rows.map(identify);
    if(ids.length&&ids.every(id=>seen.has(id)))throw Error('Provider repeated a page');
    ids.forEach(id=>seen.add(id));items.push(...page.rows);
    if(!page.more)return items;
    if(!page.rows.length)throw Error('Provider returned an empty intermediate page');
  }
}
function unstopEvent(e){
  const a=e.address_with_country_logo||{},r=e.regnRequirements||{};
  if(!city.test(a.city)||!notEnded(e.end_date)||!['hybrid','offline'].includes(e.region))return null;
  const amount=e.payment_services?.find(v=>v.required)?.amount;
  const coords=point(a.lat,a.lng);
  return base({title:e.title,url:e.seo_url,start:null,end:date(e.end_date),deadline:date(r.end_regn_dt),venue:[a.address,a.city].filter(Boolean).join(', '),coordinates:coords,precision:coords?'Published venue':null,
    organizer:e.organisation?.name,fee:e.isPaid?(amount?'₹'+amount:'Paid · see organizer'):e.isPaid===false?'Free':null,
    team:size(r.min_team_size,r.max_team_size),registration:r.reg_status==='FINISHED'?'Closed':r.reg_status},plain(e.details),e.details);
}
async function unstop(stats){
  const entries=new Map();
  // Include city searches without registration-status filters: registration can close before the event ends.
  for(const search of ['oppstatus=open','searchTerm=Bangalore','searchTerm=Bengaluru']){
    const rows=await collectPages(async index=>{
      const page=index+1;
      const data=(await read('https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&'+search+'&per_page=50&page='+page,true)).data;
      if(!Array.isArray(data?.data)||Number(data.current_page)!==page||!Number.isFinite(Number(data.last_page)))throw Error('Unexpected Unstop pagination');
      return {rows:data.data,more:page<Number(data.last_page)};
    },e=>e.id,stats);
    for(const e of rows)entries.set(e.id,e);
  }
  return [...entries.values()].map(unstopEvent).filter(Boolean);
}
function devfolioEvent(e){
  if(e.is_online||!notEnded(e.ends_at)||!city.test([e.city,e.location].filter(Boolean).join(' '))||!/^[-a-z0-9]+$/.test(e.slug))return null;
  const settings=e.settings||e.hackathon_setting||{};
  const partners=(e.sponsor_tiers||[]).flatMap(t=>(t.sponsors||[]).map(s=>s.name)).filter(Boolean);
  return base({title:e.name,url:'https://'+e.slug+'.devfolio.co/',start:date(e.starts_at),end:date(e.ends_at),deadline:date(settings.reg_ends_at),
    venue:e.location||e.city,coordinates:null,organizer:typeof e.hosted_by==='string'?e.hosted_by:null,
    fee:settings.paid===false?'Free':settings.paid?'Paid · see organizer':null,team:size(e.team_min,e.team_max||e.team_size),partners:partners.join(', ')},e.desc||e.tagline);
}
async function devfolio(stats){
  const entries=new Map();
  for(const type of ['application_open','upcoming']){
    const rows=await collectPages(async(index,from)=>{
      const data=await read('https://api.devfolio.co/api/search/hackathons',true,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,from,size:10})});
      const hits=data?.hits?.hits,total=Number(data?.hits?.total?.value);
      if(!Array.isArray(hits)||!Number.isFinite(total))throw Error('Unexpected Devfolio pagination');
      return {rows:hits.map(hit=>hit._source),more:from+hits.length<total};
    },e=>e.slug,stats);
    for(const e of rows)entries.set(e.slug,e);
  }
  return [...entries.values()].map(devfolioEvent).filter(Boolean);
}
function schemaEvent(e,entry={}){
  const loc=e.location||{},address=loc.address||{},addressText=typeof address==='string'?address:[address.addressLocality,address.streetAddress].filter(Boolean).join(', ');
  if(!notEnded(e.endDate||e.startDate)||!city.test(addressText+' '+loc.name+' '+e.name)||String(e.eventAttendanceMode).includes('OnlineEvent'))return null;
  const coord=point(loc.geo?.latitude,loc.geo?.longitude);
  return base({title:e.name,url:e.url||entry.url,start:date(e.startDate),end:date(e.endDate||e.startDate),coordinates:coord,precision:coord?'Published venue':null,
    venue:[entry.displayed_location?.location,addressText].filter(Boolean).join(' · '),organizer:[].concat(e.organizer||[]).map(o=>o.name).filter(Boolean).join(', ')||entry.organization_name,
    fee:e.isAccessibleForFree===true||[0,'0'].includes(e.offers?.price)?'Free':e.offers?.price?e.offers.price+' '+(e.offers.priceCurrency||''):null,
    registration:entry.invite_only?'Invite only':entry.open_state,partners:[].concat(e.sponsor||[]).map(s=>s.name).filter(Boolean).join(', ')},e.description);
}
async function devpostDetail(url,entry){
  const e=schemas(await read(url)).find(e=>[].concat(e['@type']).includes('Event'));
  if(!e)throw Error('Missing event data');
  return schemaEvent(e,entry);
}
async function devpost(stats){
  const entries=new Map();
  for(const q of ['Bengaluru','Bangalore']){
    const rows=await collectPages(async(index,from)=>{
      const data=await read('https://devpost.com/api/hackathons?search='+q+'&status[]=open&status[]=upcoming&page='+(index+1),true);
      if(!Array.isArray(data.hackathons)||!Number.isFinite(data.meta?.total_count))throw Error('Unexpected Devpost pagination');
      return {rows:data.hackathons,more:from+data.hackathons.length<data.meta.total_count};
    },e=>e.id,stats);
    for(const entry of rows)if(entry.displayed_location?.icon!=='globe'&&/^https:\/\/[\w-]+\.devpost\.com\/?$/.test(entry.url))entries.set(entry.id,entry);
  }
  return (await Promise.all([...entries.values()].map(e=>devpostDetail(e.url,e)))).filter(Boolean);
}
async function cerebral(stats){
  const list=schemas(await read('https://cerebralvalley.ai/hackathons')).find(s=>Array.isArray(s.itemListElement)&&s.itemListElement.some(i=>i.item?.startDate));
  if(!list)throw Error('Unexpected event list');
  stats.pages++;stats.scanned+=list.itemListElement.length;
  return list.itemListElement.filter(i=>i.item?.startDate).map(e=>schemaEvent(e.item)).filter(Boolean);
}
export function campusListing(records){
  const e=records.find(r=>r['@type']==='Event');
  if(!e||!hack.test(e.name+' '+e.description)||/EventCancelled|EventPostponed/.test(e.eventStatus))return null;
  const locations=[].concat(e.location||[]);
  const loc=locations.find(l=>l['@type']==='Place'&&city.test([l.name,l.address?.addressLocality,l.address?.streetAddress,typeof l.address==='string'?l.address:''].join(' ')));
  if(!loc)return null;
  const event=schemaEvent({...e,location:loc});
  if(!event)return null;
  event.venue=loc.name||event.venue;
  const questions=records.find(r=>r['@type']==='FAQPage')?.mainEntity||[];
  const fee=questions.find(q=>/registration fee|entry fee/i.test(q.name))?.acceptedAnswer?.text;
  if(fee)event.fee=bounded(fee,320);
  if(event.organizer==='Eventopia')event.organizer=null;
  return event;
}
async function eventopia(stats){
  const page=schemas(await read('https://eventopia.in/events/city/bengaluru'));
  const list=page.find(r=>r['@type']==='ItemList')?.itemListElement;
  if(!Array.isArray(list))throw Error('Unexpected college event directory');
  stats.pages++;stats.scanned+=list.length;
  const events=[];
  for(const {url} of list){
    if(!/^https:\/\/eventopia\.in\/event\/[a-z0-9-]+$/.test(url))continue;
    const event=campusListing(schemas(await read(url)));
    stats.pages++;
    if(event)events.push(event);
  }
  return events;
}
async function gdg(stats){
  const candidates=new Map();
  for(const query of ['hackathon','buildathon','hackfest']){
    const rows=await collectPages(async(index,from)=>{
      const data=await read('https://gdg.community.dev/api/event/?search='+query+'&page_size=500&page='+(index+1),true);
      if(!Array.isArray(data.results)||!Number.isInteger(data.count))throw Error('Unexpected Google Developer Groups listing');
      return {rows:data.results,more:from+data.results.length<data.count};
    },e=>e.id,stats);
    for(const e of rows){
      if(e.status==='Published'&&!e.is_test&&!e.is_hidden&&notEnded(e.end_date)&&city.test([e.chapter?.city,e.title].join(' ')))candidates.set(e.id,e);
    }
  }
  const events=[];
  for(const {id,chapter} of candidates.values()){
    if(!Number.isInteger(id))continue;
    const e=await read('https://gdg.community.dev/api/event/'+id+'/',true);stats.pages++;
    if(!['IN_PERSON','HYBRID'].includes(e.audience_type)||!city.test([e.venue_name,e.venue_city,e.venue_address].join(' '))||!hack.test(e.title))continue;
    const coords=e.hide_location?null:point(e.venue_latitude,e.venue_longitude);
    events.push(base({title:e.title,url:e.url,start:date(e.start_date),end:date(e.end_date),
      organizer:chapter.title,venue:e.hide_location?e.venue_city:[e.venue_name,e.venue_address,e.venue_city].filter(Boolean).join(', '),
      coordinates:coords,precision:coords?'Published venue':null,fee:e.event_type_slug==='free-registration'?'Free':null},plain(e.description)));
  }
  return events;
}
// Social posts are leads. Only recognized registration pages with verifiable event data become map records.
export function registrationTarget(raw){
  let u;try{u=new URL(raw)}catch{return null;}
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  const host=u.hostname.toLowerCase();
  if(['lu.ma','luma.com'].includes(host)&&/^\/[a-z\d_-]{3,100}\/?$/i.test(u.pathname))return {source:'Luma',url:'https://luma.com'+u.pathname.replace(/\/$/,'')};
  if(/^[-a-z\d]+\.devfolio\.co$/.test(host)&&!['www.devfolio.co','api.devfolio.co','assets.devfolio.co'].includes(host)&&u.pathname==='/')return {source:'Devfolio',url:u.origin+'/'};
  if(/^[-a-z\d]+\.devpost\.com$/.test(host)&&host!=='www.devpost.com'&&['/','/register'].includes(u.pathname))return {source:'Devpost',url:u.origin+'/'};
  if(host==='cerebralvalley.ai'&&/^\/e\/[\w-]+\/?$/.test(u.pathname))return {source:'Cerebral Valley',url:u.origin+u.pathname};
  if(host==='unstop.com'&&/^\/hackathons\/[\w-]+-\d+\/?$/.test(u.pathname))return {source:'Unstop',url:u.origin+u.pathname};
  return null;
}
async function verifySharedEvent(target,known){
  const existing=known.find(e=>e.url===target.url||e.alsoListed?.some(a=>a.url===target.url));
  if(existing)return existing;
  const html=await read(target.url,false,{redirect:'error'});
  if(target.source==='Luma')return lumaEvent(nextData(html).initialData.data,target.url);
  if(target.source==='Devfolio')return devfolioEvent(nextData(html).hackathon);
  const items=schemas(html).flatMap(s=>s['@graph']||s);
  const e=items.find(e=>[].concat(e['@type']).includes('Event')&&hack.test(e.name+' '+e.description));
  return e?schemaEvent(e):null;
}
export async function discoverSocial(stats,known,{token=process.env.X_BEARER_TOKEN||process.env.TWITTER_BEARER_TOKEN||process.env.X_API_BEARER_TOKEN||process.env.TWITTER_API_BEARER_TOKEN,request=read,verify=verifySharedEvent}={}){
  if(!token){stats.state='not-configured';stats.detail='No X API bearer token configured';return [];}
  const links=new Map();const cursors=new Set();let cursor;
  do{
    const params=new URLSearchParams({query:'(hackathon OR buildathon) (Bengaluru OR Bangalore) has:links -is:retweet',max_results:'100','tweet.fields':'entities'});
    if(cursor)params.set('next_token',cursor);
    const page=await request('https://api.x.com/2/tweets/search/recent?'+params,true,{headers:{Authorization:'Bearer '+token},redirect:'error'});
    if(!page.meta||page.errors?.length)throw Error('Invalid X API response');
    stats.pages++;stats.scanned+=page.data?.length||0;
    for(const post of page.data||[]){
      if(!/^\d+$/.test(post.id))continue;
      for(const entity of post.entities?.urls||[]){
        const target=registrationTarget(entity.unwound_url||entity.expanded_url);
        if(target&&!links.has(target.url))links.set(target.url,{target,post:'https://x.com/i/web/status/'+post.id});
      }
    }
    cursor=page.meta.next_token;
    if(cursor&&cursors.has(cursor))throw Error('Repeated X search cursor');
    if(cursor)cursors.add(cursor);
    if(cursor&&stats.pages===3){stats.partial='First 300 recent posts checked';break;}
  }while(cursor);
  const events=[];
  for(const {target,post} of links.values()){
    try{
      const event=await verify(target,known);
      if(event&&notEnded(event.end))events.push({...event,source:event.source||target.source,discoveredBy:'X',alsoListed:[...(event.alsoListed||[]),{source:'X',url:post}]});
    }catch(error){if(/HTTP 429/.test(error.message)){stats.partial='Registration provider rate limit';break;}stats.unverified=(stats.unverified||0)+1;}
  }
  return events;
}
export const sources={Luma:luma,Unstop:unstop,Devfolio:devfolio,Devpost:devpost,'Cerebral Valley':cerebral,Eventopia:eventopia,'Google Developer Groups':gdg};
export function uniqueEvents(events,now=Date.now()){
  const retained=[];
  const normalized=e=>e.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const editionName=name=>name.replace(/\b(?:edition|20\d\d)\b/g,'').replace(/\s+/g,' ').trim();
  const localDay=e=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(e.start||e.end));
  for(const event of events.filter(e=>e.url&&e.title&&notEnded(e.end,now)&&!onlineOnly(e)).sort((a,b)=>Number(Boolean(b.coordinates))-Number(Boolean(a.coordinates)))){

    const name=normalized(event);
    const duplicate=retained.find(e=>{
      if(e.url===event.url)return true;
      if(name===normalized(e)&&localDay({end:e.end})===localDay({end:event.end}))return true;
      if(localDay(e)!==localDay(event))return false;
      const other=normalized(e);if(name===other)return true;
      if(e.source!==event.source&&editionName(name).split(' ').length>=3&&editionName(name)===editionName(other))return true;
      const short=name.length<other.length?name:other,long=name.length<other.length?other:name;
      return e.source!==event.source&&short.split(' ').length>=3&&long.startsWith(short+' ');
    });
    if(duplicate){
      for(const a of [{source:event.source,url:event.url},...(event.alsoListed||[])]){
        if(a.url!==duplicate.url&&!duplicate.alsoListed.some(b=>b.url===a.url))duplicate.alsoListed.push(a);
      }
      for(const field of ['start','fee','team','partners','hiring','organizer','deadline'])duplicate[field]??=event[field];
      if(event.fee&&/free/i.test(event.fee)&&/₹[\d,]+/.test(event.fee))duplicate.fee=event.fee;
      duplicate.jobLinks=[...new Set([...(duplicate.jobLinks||[]),...(event.jobLinks||[])])];
    }else retained.push({...event,alsoListed:[...new Map((event.alsoListed||[]).map(a=>[a.url,a])).values()]});
  }
  return retained.sort((a,b)=>Date.parse(a.start||a.end)-Date.parse(b.start||b.end));
}
async function refresh(){
  let prior={events:[],checks:[]};try{prior=JSON.parse(await readFile(output,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const at=new Date().toISOString();
  async function run(name,load,known){
    const stats={pages:0,scanned:0};
    const previous=prior.checks.find(c=>c.source===name);
    try{
      const rows=await load(stats,known);
      const configured=stats.state!=='not-configured';
      return {events:rows.map(e=>({...e,source:e.source||name})),check:{source:name,ok:configured&&!stats.partial,checkedAt:at,lastSuccess:configured&&!stats.partial?at:previous?.lastSuccess||null,eligible:rows.length,...stats}};
    }catch(error){
      console.error(name,error.message);
      const rows=prior.events.filter(e=>e.source===name&&notEnded(e.end));
      return {events:rows,check:{source:name,ok:false,checkedAt:at,lastSuccess:previous?.lastSuccess||null,eligible:rows.length,...stats,detail:error.message}};
    }
  }
  const batches=await Promise.all(Object.entries(sources).map(([name,load])=>run(name,load,prior.events)));
  batches.push(await run('X',discoverSocial,batches.flatMap(b=>b.events)));
  const events=uniqueEvents(batches.flatMap(r=>r.events)),checks=batches.map(r=>r.check);
  const temp=output+'.'+process.pid;await writeFile(temp,JSON.stringify({updatedAt:at,checks,events},null,2)+'\n');await rename(temp,output);
  console.log(events.length+' upcoming, '+events.filter(e=>e.coordinates).length+' mapped. '+checks.filter(c=>c.ok).length+'/'+checks.length+' sources refreshed.');
  if(!checks.some(c=>c.ok))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await refresh();
