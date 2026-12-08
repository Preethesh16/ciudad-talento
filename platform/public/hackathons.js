import {element,link,icon} from './ui.js';
import {inRegion} from './region.js';
const $=id=>document.getElementById(id);
const dates=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});
const time=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const dateOf=e=>e.start?dates.format(new Date(e.start)):'Through '+dates.format(new Date(e.end));
const mapped=e=>Array.isArray(e.coordinates)&&inRegion(e.coordinates);
async function currentCatalogue(){
  const cloud='https://raw.githubusercontent.com/Preethesh16/ciudad-talento/main/platform/public/hackathons-feed.json';
  const results=await Promise.allSettled(['/hackathons-feed.json',cloud].map(async url=>{
    const response=await fetch(url,{cache:'no-cache',credentials:'omit',signal:AbortSignal.timeout(4000)});
    if(!response.ok)throw Error('Feed unavailable');
    const data=await response.json();
    if(!Number.isFinite(Date.parse(data.updatedAt))||!Array.isArray(data.events)||!Array.isArray(data.checks))throw Error('Invalid feed');
    return data;
  }));
  const feeds=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
  if(!feeds.length)throw Error('No event catalogue available');
  return feeds.sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
}
function badge(parent){
  const b=element('span','',parent);b.className='companyBadge eventBadge';b.append(icon('hackathon'));
}
export function eventAtlas(map,{collapse,positionPreview}){
  const pins=L.markerClusterGroup({showCoverageOnHover:false,iconCreateFunction(group){
    const count=group.getChildCount(),label=element('span',String(count));
    label.className='clusterCount';label.dataset.density=count<10?'low':'medium';
    return L.divIcon({html:label,className:'companyCluster',iconSize:[32,32],iconAnchor:[16,16]});
  }});
  let active=false,generation=0,checkRows=[],entries=[],selected,trigger;
  function clear(restore=false){
    if(!selected)return;
    selected=null;$('companyPreview').hidden=true;
    if(restore)(trigger?.isConnected&&trigger.offsetWidth?trigger:$('discoveryToggle')).focus({preventScroll:true});
  }
  function detail(e){
    const dialog=$('detail'),box=$('profile');box.replaceChildren();
    const header=element('header','',box);header.className='companyHeader';
    const identity=element('div','',header);identity.className='profileIdentity';badge(identity);
    const names=element('div','',identity);element('small',e.source+' · Bengaluru',names);
    element('h2',e.title,names).id='companyName';
    if(e.description)element('p',e.description,header).className='companySummary';
    const links=element('div','',header);links.className='companyLinks';link('Registration ↗',e.url,links);
    const fields=element('section','',box);fields.className='profileSection';
    element('h3','Event details',fields);
    const dl=element('dl','',fields);dl.className='eventFacts';
    for(const [name,value] of [['Dates',e.start?time.format(new Date(e.start))+' – '+time.format(new Date(e.end))+' IST':dateOf(e)],['Register by',e.deadline?time.format(new Date(e.deadline))+' IST':null],['Venue',e.venue],['Map pin',mapped(e)?e.precision:'Coordinates unavailable'],['Organizer',e.organizer],['Registration',e.registration],['Fee',e.fee],['Team size',e.team],['Partners',e.partners],['Hiring',e.hiring||'No hiring opportunity confirmed by the organizer.']]){
      element('dt',name,dl);element('dd',value||'Not published',dl);
    }
    for(const url of e.jobLinks||[])link('Published job ↗',url,fields);
    for(const alt of e.alsoListed||[])link('Also on '+alt.source+' ↗',alt.url,fields);
    dialog.showModal();dialog.scrollTop=0;
  }
  function show(e,from){
    selected=e;trigger=from;collapse();
    if(mapped(e))map.panTo(e.coordinates);
    const p=$('companyPreview');p.classList.remove('preview-anchored','preview-beside');
    const mark=$('previewCompanyMark');delete mark.dataset.company;mark.replaceChildren();badge(mark);
    $('previewCompanyName').textContent=e.title;$('previewCompanyMeta').textContent=dateOf(e)+' · '+e.source;
    $('previewLocation').textContent=[e.venue,e.precision].filter(Boolean).join(' · ')||'Venue coordinates unavailable';
    $('previewSummary').hidden=true;
    const role=$('previewRole');role.hidden=false;role.replaceChildren();element('p','Registration',role).className='previewRoleCount';
    element('p',[e.fee||'Fee not published',e.team?'Team '+e.team:'Team size not published'].join(' · '),role);
    const actions=element('div','',role);actions.className='previewActions';link('Organizer registration ↗',e.url,actions);
    $('previewNavigation').querySelector('a')?.remove();const open=p.querySelector('.previewProfile');open.textContent='Event details';open.onclick=()=>detail(e);
    $('closeCompanyPreview').setAttribute('aria-label','Close event preview');p.hidden=false;positionPreview();open.focus({preventScroll:true});
  }
  function render(){
    if(!active)return;
    clear();pins.clearLayers();const rows=$('rows');rows.replaceChildren();
    const filter=$('eventPlatform').value,q=$('eventQuery').value.toLowerCase().trim();
    const visible=entries.filter(e=>Date.parse(e.end)>=Date.now()&&(!filter||filter===e.source||e.alsoListed?.some(s=>s.source===filter))&&[e.title,e.organizer,e.venue].join(' ').toLowerCase().includes(q));
    $('count').textContent=visible.length+' upcoming events · '+visible.filter(mapped).length+' mapped';
    for(const e of visible){
      const row=element('button','',rows);row.type='button';row.className='card';row.onclick=()=>show(e,row);badge(row);
      const body=element('div','',row);body.className='companyCardContent';
      const head=element('div','',body);head.className='cardHead';element('strong',e.title,head);
      element('span',dateOf(e)+' · '+e.source,body).className='companyMeta';
      element('span',e.venue||'Venue unconfirmed',body).className='companyMeta';
      if(mapped(e)){
        const scene=element('span');scene.className='pinScene';const label=element('span','',scene);label.className='pinLabel';label.append(icon('hackathon'));element('strong',e.title,label);
        const pin=L.marker(e.coordinates,{title:e.title,alt:e.title,icon:L.divIcon({html:scene,className:'atlasPin compactPin eventAtlasPin',iconSize:[28,28],iconAnchor:[14,14]})}).addTo(pins);
        pin.on('click',()=>show(e,pin.getElement()));
      }
    }
    if(!visible.length)element('p','No upcoming hackathons match these filters.',rows);
  }
  $('eventQuery').addEventListener('input',render);$('eventPlatform').addEventListener('change',render);
  return {clear,get coordinates(){return selected&&mapped(selected)?selected.coordinates:null;},async enter(){
    active=true;const current=++generation;pins.addTo(map);
    $('rows').textContent='Loading hackathons…';
    try{
      const data=await currentCatalogue();if(!active||current!==generation)return;
      entries=data.events;checkRows=data.checks;
      const filter=$('eventPlatform'),old=filter.value;filter.replaceChildren(new Option('All platforms',''));
      const checks=$('eventChecks');checks.replaceChildren();
      for(const s of checkRows){
        filter.add(new Option(s.source,s.source));
        const state=s.state==='not-configured'?'API access not configured':s.ok?'Checked '+time.format(new Date(s.checkedAt))+' IST':s.lastSuccess?'Cached · '+dates.format(new Date(s.lastSuccess)):'Unavailable';
        const line=element('p',s.source+' · '+state,checks);
        if(s.detail)line.append(' · '+s.detail);
      }
      link('Search Internshala ↗','https://internshala.com/competitions/hackathons/',checks);
      if([...filter.options].some(o=>o.value===old))filter.value=old;
      render();
    }catch{if(active&&current===generation){$('rows').textContent='Could not load hackathons.';const b=element('button','Retry',$('rows'));b.onclick=()=>this.enter();}}
  },leave(){active=false;++generation;clear();pins.remove();}};
}
