import startups from './startups.json';
import { draftOutreach, parseResumeText, profileBreakdown, rankStartups } from './profile.js';
import { locations, paintCity, project, worldHeight, worldWidth } from './geo.js';
import { createTown, getTownStops, townHeight, townWidth } from './town.js';
import { distanceKm, formatDistance, opportunities } from './opportunity.js';

const get = (selector) => document.querySelector(selector);
const fieldNames = ['name','education','experience','skills','interests','goal'];
const profileKey = 'ciudad-talento.profile.1';
const trackerKey = 'ciudad-talento.outreach.1';
const tourKey = 'ciudad-talento.visits.1';
const sample = {
  name:'Priya Rao',
  education:'B.E. Computer Science, Bengaluru',
  experience:'Built a full-stack dashboard with Angular and TypeScript, implemented REST APIs, and stored analytics events in PostgreSQL.',
  skills:'Angular, TypeScript, JavaScript, SQL, PostgreSQL, REST APIs',
  interests:'Developer tools, SaaS, AI',
  goal:'Software engineering intern'
};
const colours = ['#ddcbff','#ffcda8','#a9ece2'];
const exampleHost = /(^|\.)(example\.(com|org|net)|example|test|invalid|localhost)$/i;
const emptyProfile = () => Object.fromEntries(fieldNames.map((name) => [name,'']));
const readLocal = (key,fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
const saveLocal = (key,value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { notice('Storage is unavailable. These changes last until you close the page.'); return false; }
};
const safe = (value='') => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const webLink = (url) => {
  try { const u = new URL(url); return u.protocol === 'https:' ? u.href : null; }
  catch { return null; }
};
const cities = [...new Set(startups.map((startup) => startup.city))];
const statusValues = ['Draft','Test opened','Test sent','Replied','Follow up'];
const state = {
  profile:{...emptyProfile(),...readLocal(profileKey,{})},
  tracker:readLocal(trackerKey,{}),
  selected:startups[0]?.id,
  city:'Bengaluru',
  draftId:null,
  jobsOnly:true,
  sort:'match',
  radius:null,
  visits:new Set(readLocal(tourKey,[])),
  location:null,
  locationPaused:false,
  locationMessage:'Share your location to see straight-line distances.'
};
let toastTimer;
let uploadSequence=0;
let watchingLocation=null;
let locating=false;
let locationGeneration=0;
let insetKey='';
const form=get('#profile-form');
const dialog=get('#draft-dialog');
const town=createTown(get('#town-canvas'),{
  onArrive:visitStop,
  onNear:(id)=>{
    get('#inspect-stop').disabled=!id;
    get('#inspect-stop').setAttribute('aria-label',id?'Enter nearby job stop':'Walk to a job stop to enter');
  }
});

function notice(text) {
  const toast=get('#toast');
  toast.textContent=text;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove('visible'),3600);
}

function persistedProfile() {
  return Object.fromEntries(fieldNames.map((key)=>[key,String(form.elements[key].value).trim()]));
}

function fillProfile(profile) {
  fieldNames.forEach((key)=> { form.elements[key].value=profile[key] || ''; });
  updateChart();
}

function showPanel(panel) {
  if(!['map','profile','tracker'].includes(panel)) return;
  document.querySelectorAll('.panel-section').forEach((item)=>{
    item.classList.toggle('active',item.id===panel+'-panel');
  });
  document.querySelectorAll('.top nav button').forEach((button)=>{
    const active=button.dataset.panel===panel;
    button.classList.toggle('on',active);
    if(active) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  if(panel!=='map') town.clear();
  if(panel==='tracker') renderTracker();
  if(panel==='profile') updateChart();
  window.scrollTo({top:0,behavior:'instant'});
}

function updateChart() {
  const chart=profileBreakdown(persistedProfile());
  const max=Math.max(1,...chart.map((point)=>point.value));
  get('#profile-chart').innerHTML=chart.map(({label,value})=>
    '<div class="bar-row"><span>'+safe(label)+'</span><span class="bar-track"><span class="bar-fill" style="width:'+value/max*100+'%"></span></span><strong>'+value+'</strong></div>'
  ).join('');
}

function renderProfileHeader() {
  const label=state.profile.name || (fieldNames.some((key)=>state.profile[key])?'My profile':'Build my profile');
  get('#header-name').textContent=label;
  get('#avatar').textContent=state.profile.name ? state.profile.name.slice(0,1).toUpperCase() : '✦';
}

function physicalDistance(id) {
  const location=locations[id];
  return state.location&&location?.usableForDistance
    ? distanceKm(state.location,location.coordinates)
    : null;
}

function filteredMatches() {
  const records=startups.filter((startup)=>{
    if(startup.city!==state.city||(state.jobsOnly&&!opportunities[startup.id]))return false;
    return state.radius===null||(physicalDistance(startup.id)??Infinity)<=state.radius;
  });
  const matches=rankStartups(state.profile,records);
  if(state.sort==='nearest'&&state.location){
    matches.sort((a,b)=>(physicalDistance(a.startup.id)??Infinity)-(physicalDistance(b.startup.id)??Infinity));
  }
  return matches;
}

function renderLocationControls() {
  const active=Boolean(state.location)||locating;
  get('#location-toggle').setAttribute('aria-pressed',String(active));
  get('#location-button-label').textContent=state.location?'Location on':locating?'Finding location…':'Use my location';
  const button=get('#distance-sort');
  button.disabled=!state.location;
  get('#job-radius').disabled=!state.location;
  get('#job-radius').value=String(state.radius??'');
  button.setAttribute('aria-pressed',String(state.sort==='nearest'));
  const position=state.location?project(state.city,state.location):null;
  const outside=position&&(position[0]<0||position[0]>worldWidth||position[1]<0||position[1]>worldHeight);
  get('#location-status').textContent=outside
    ? 'You are outside this map. Distances are straight-line estimates.'
    : state.location
      ? state.locationPaused?'GPS is reconnecting. Distances use your last reported position.':'Your location is shown in pink. Distances are straight-line estimates.'
      : state.locationMessage;
}

function stopLocation(message='Share your location to see straight-line distances.') {
  locationGeneration++;
  if(watchingLocation!==null)navigator.geolocation?.clearWatch(watchingLocation);
  watchingLocation=null;
  locating=false;
  state.location=null;
  state.locationPaused=false;
  state.sort='match';
  state.radius=null;
  state.locationMessage=message;
}

function toggleLocation() {
  if(state.location||locating) {
    stopLocation('Location is off. Share it again whenever you want distances.');
    renderMap();
    return;
  }
  if(!navigator.geolocation) {
    state.locationMessage='This browser does not provide location access.';
    renderLocationControls();
    return;
  }
  const generation=++locationGeneration;
  locating=true;
  state.locationMessage='Waiting for permission and a location fix…';
  renderLocationControls();
  watchingLocation=navigator.geolocation.watchPosition(({coords})=>{
    if(generation!==locationGeneration)return;
    locating=false;
    state.location=[coords.latitude,coords.longitude];
    state.locationPaused=false;
    renderMap();
  },(error)=>{
    if(generation!==locationGeneration)return;
    if(error.code!==1&&state.location){
      state.locationPaused=true;
      renderLocationControls();
      return;
    }
    const message=error.code===1
      ? 'Location permission was blocked. You can still explore every stop.'
      : 'Location is unavailable. Try again or explore without it.';
    stopLocation(message);
    renderMap();
  },{enableHighAccuracy:false,maximumAge:30000,timeout:12000});
}

function renderLog(records) {
  const visited=records.filter((item)=>state.visits.has(item.id)).length;
  get('#passport-count').textContent=visited+'/'+records.length;
  get('#passport-stops').innerHTML=records.map((startup)=>{
    const done=state.visits.has(startup.id);
    return '<li class="'+(done?'visited':'')+'"><span aria-hidden="true">'+(done?'✓':'○')+'</span><span>'+safe(startup.name)+'</span><small>'+(done?'Visited':'Unvisited')+'</small></li>';
  }).join('');
}

function renderMap() {
  const matches=filteredMatches();
  const records=startups.filter((startup)=>matches.some((match)=>match.startup.id===startup.id));
  if(!matches.some(({startup})=>startup.id===state.selected))state.selected=matches[0]?.startup.id;
  get('#map-controls').innerHTML=cities.map((city)=>
    '<button type="button" data-city="'+safe(city)+'" class="'+(state.city===city?'selected':'')+'" aria-pressed="'+(state.city===city)+'"><span class="city-icon" aria-hidden="true">'+(city==='Bengaluru'?'▥':'≋')+'</span>'+safe(city)+'</button>'
  ).join('');
  get('#map-count').textContent=matches.length+(matches.length===1?' stop':' stops');
  get('#shortlist-count').textContent=matches.length;
  get('#map-title').textContent=state.city;
  get('#map-context').textContent='Walk to a building or select it to visit.';
  get('#jobs-only').checked=state.jobsOnly;
  town.setWorld(state.city,records,state.selected);
  get('#map-pins').innerHTML=getTownStops(records).map((lot)=>{
    const match=matches.find(({startup})=>startup.id===lot.id);
    const chosen=lot.id===state.selected;
    const visited=state.visits.has(lot.id);
    const label=(visited?'✓ ':match.score>0?'✦ ':'')+lot.name;
    return '<button class="pin '+(chosen?'selected ':'')+(visited?'visited':'')+'" type="button" data-startup="'+safe(lot.id)+'" aria-pressed="'+chosen+'" title="Walk to '+safe(lot.name)+'" style="left:'+lot.x/townWidth*100+'%;top:'+(lot.y-48)/townHeight*100+'%">'+safe(label)+'</button>';
  }).join('');
  get('#startup-list').innerHTML=matches.map(({startup,score,matchedTags})=>{
    const selected=startup.id===state.selected;
    const colour=colours[startups.indexOf(startup)%colours.length];
    const short=startup.name.replace(/[^a-z0-9]/gi,'').slice(0,2).toUpperCase();
    const distance=physicalDistance(startup.id);
    const sub=distance!==null?formatDistance(distance)+' away':opportunities[startup.id]?.type||'Founder profile';
    return '<button type="button" class="startup-row '+(selected?'selected':'')+'" data-startup="'+safe(startup.id)+'" aria-pressed="'+selected+'"><span class="mark" style="--tile:'+colour+'">'+safe(short)+'</span><span class="row-info"><strong>'+safe(startup.name)+'</strong><small>'+safe(sub)+'</small></span><span class="row-score">'+(score>0?safe(matchedTags.length+' tags'):'›')+'</span></button>';
  }).join('')||'<p class="list-empty">No listed stops within this radius.</p>';
  const nextInset=JSON.stringify([state.city,records.map((startup)=>startup.id),state.selected,state.location]);
  if(nextInset!==insetKey) {
    paintCity(get('#city-canvas'),state.city,records,state.selected,state.location);
    insetKey=nextInset;
  }
  renderLocationControls();
  renderLog(records);
  renderDetail(matches.find(({startup})=>startup.id===state.selected));
}

function visitStop(id) {
  const startup=startups.find((item)=>item.id===id);
  if(!startup)return;
  const fresh=!state.visits.has(id);
  state.visits.add(id);
  state.selected=id;
  if(fresh)saveLocal(tourKey,[...state.visits]);
  get('#walk-status').textContent=(fresh?'Visited ':'At ')+startup.name;
  renderMap();
}

function travelToStop(id) {
  const startup=startups.find((item)=>item.id===id);
  if(!startup)return;
  state.selected=id;
  renderMap();
  get('#walk-status').textContent='Walking to '+startup.name+'…';
  if(!town.walkToStop(id))get('#walk-status').textContent='Choose a reachable stop.';
}

function renderDetail(match) {
  const container=get('#startup-detail');
  if(!match){container.innerHTML='<p class="empty">No stops match. Try a larger radius or switch districts.</p>';return;}
  const {startup,roleFit,reasons,matchedTags}=match;
  const opportunity=opportunities[startup.id];
  const link=webLink(opportunity?.url||startup.careers);
  const sourceLinks=startup.sources.filter(({url})=>webLink(url)).map(({label,url})=>
    '<a href="'+safe(webLink(url))+'" target="_blank" rel="noopener noreferrer">'+safe(label)+'</a>'
  ).join('');
  const location=locations[startup.id];
  const coords=location.coordinates;
  const realMap='https://www.openstreetmap.org/?mlat='+coords[0]+'&mlon='+coords[1]+'#map=14/'+coords.join('/');
  const distance=physicalDistance(startup.id);
  const locationText=distance!==null?formatDistance(distance)+' away':location.usableForDistance?'Enable location for distance':'Office address unlisted';
  const locationSource=location.source?'<a href="'+safe(location.source)+'" target="_blank" rel="noopener noreferrer">Location source</a>':'';
  const visited=state.visits.has(startup.id);
  const badge=opportunity?'Listed opportunity':'Careers page';
  const roleTitle=opportunity?.title||'Explore company careers';
  const icon=startup.name.replace(/[^a-z0-9]/gi,'').slice(0,2).toUpperCase();
  const fit=matchedTags.length
    ? '<strong>'+matchedTags.length+' matched '+(matchedTags.length===1?'tag':'tags')+'</strong><p>'+safe(reasons.join(' '))+'</p><div class="taglist">'+matchedTags.map((tag)=>'<span>'+safe(tag)+'</span>').join('')+'</div><p class="role-hint">Your target · '+safe(roleFit)+'</p>'
    : '<p>'+safe(reasons.join(' '))+'</p><button type="button" class="inline-action" data-panel="profile">Edit matching profile ↗</button>';
  const openDetails=container.querySelector('details')?.open;
  const sameStartup=container.dataset.company===startup.id;
  container.dataset.company=startup.id;
  container.innerHTML='<div class="job-cover"><span class="company-icon">'+safe(icon)+'</span><span class="status-badge">'+safe(badge)+'</span><h2>'+safe(startup.name)+'</h2><p>'+safe(startup.sector)+' · '+safe(startup.city)+'</p></div>'
    +'<div class="job-panel-body"><div class="job-opportunity"><div><h3>'+safe(roleTitle)+'</h3><p>'+safe(opportunity?.type||'Check source for open positions')+'</p></div></div>'
    +'<div class="distance-field"><span aria-hidden="true">◎</span><div><strong>'+safe(locationText)+'</strong><p>'+safe(location.precision)+'</p></div><a href="'+safe(realMap)+'" target="_blank" rel="noopener noreferrer" aria-label="Open the real map">↗</a></div>'
    +'<div class="detail-actions">'+(link?'<a class="button primary" href="'+safe(link)+'" target="_blank" rel="noopener noreferrer">'+(opportunity?'View opening':'Visit careers')+' ↗</a>':'')+'<button id="draft-open" class="button outline" type="button" data-draft="'+safe(startup.id)+'">Draft intro</button></div>'
    +'<section class="fit-panel"><h3>Match evidence</h3>'+fit+'</section>'
    +'<details class="founder-panel" '+(sameStartup&&openDetails?'open':'')+'><summary>Founder &amp; sources'+(visited?' <span>✓ Visited</span>':'')+'</summary><p class="finder"><strong>'+safe(startup.founder)+'</strong> · '+safe(startup.role)+'</p><p>'+safe(startup.background)+'</p><p>'+safe(startup.summary)+'</p><p><strong>'+safe(startup.emailLabel||'Public contact')+'</strong><br>'+safe(startup.email||'No published address in this dataset')+'</p><div class="detail-source">'+locationSource+sourceLinks+'</div></details></div>';
}

function renderTracker() {
  get('#tracker-count').textContent=Object.keys(state.tracker).length;
  const entries=Object.entries(state.tracker).sort((a,b)=>String(b[1].updated).localeCompare(String(a[1].updated)));
  get('#tracker-list').innerHTML=entries.length?entries.map(([id,entry])=>{
    const company=startups.find((startup)=>startup.id===id);
    if(!company) return '';
    return '<div class="tracker-entry"><div><strong>'+safe(company.name)+'</strong><p>'+safe(entry.subject)+'</p></div><select aria-label="Status for '+safe(company.name)+'" data-status="'+safe(id)+'">'+statusValues.map((status)=>'<option '+(status===entry.status?'selected':'')+'>'+status+'</option>').join('')+'</select><button type="button" data-draft="'+safe(id)+'" class="button outline">Edit draft</button></div>';
  }).join(''):'<p class="empty">No outreach yet. Choose a founder from the map to write your first draft.</p>';
}

function openDraft(id) {
  const match=rankStartups(state.profile,startups).find(({startup})=>startup.id===id);
  if(!match) return;
  const draft=state.tracker[id] || draftOutreach(state.profile,match);
  town.clear();
  state.draftId=id;
  get('#draft-target').textContent=match.startup.founder+' · '+match.startup.name;
  get('#draft-subject').value=draft.subject;
  get('#draft-body').value=draft.body;
  get('#test-email').value='';
  if(!dialog.open) dialog.showModal();
}

function persistDraft(status) {
  const subject=get('#draft-subject');
  const body=get('#draft-body');
  if(!subject.value.trim()||!body.value.trim()) {
    notice('Enter a subject and a message.'); return false;
  }
  if(!subject.reportValidity()||!body.reportValidity()||!state.draftId) return false;
  const testStatus=state.tracker[state.draftId]?.status;
  state.tracker[state.draftId]={subject:subject.value.trim(),body:body.value.trim(),status:status || testStatus || 'Draft',updated:new Date().toISOString()};
  saveLocal(trackerKey,state.tracker);
  renderTracker();
  return true;
}

async function extractResume(file) {
  if(file.size>10*1024*1024) throw new Error('Choose a résumé smaller than 10 MB.');
  if(/\.txt$/i.test(file.name)) return (await file.text()).slice(0,100000);
  if(!/\.pdf$/i.test(file.name)) throw new Error('Choose a PDF or TXT file.');
  const pdfjs=await import('pdfjs-dist');
  const worker=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc=worker.default;
  const pdf=await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;
  try {
    const pages=[];
    for(let number=1;number<=Math.min(10,pdf.numPages);number++) {
      const page=await pdf.getPage(number);
      const {items}=await page.getTextContent();
      pages.push(items.map((item)=>(item.str||'')+(item.hasEOL?'\n':' ')).join(''));
    }
    return pages.join('\n').slice(0,100000);
  } finally { await pdf.destroy(); }
}

document.addEventListener('click',(event)=>{
  const button=event.target.closest('button');
  if(!button) return;
  if(button.dataset.panel) showPanel(button.dataset.panel);
  if(button.dataset.city) {
    state.city=button.dataset.city;
    get('#walk-status').textContent='';
    renderMap();
    get('.map-controls .selected')?.focus({preventScroll:true});
  }
  if(button.dataset.startup) {
    travelToStop(button.dataset.startup);
    const selector=button.classList.contains('pin')?'.pin.selected':'.startup-row.selected';
    get(selector)?.focus({preventScroll:true});
  }
  if(button.dataset.move&&event.detail===0)town.nudge(button.dataset.move);
  if(button.dataset.draft) openDraft(button.dataset.draft);
});
const keyboard = {ArrowUp:'up',KeyW:'up',ArrowLeft:'left',KeyA:'left',ArrowDown:'down',KeyS:'down',ArrowRight:'right',KeyD:'right'};
const mapArt=get('#map-art');

function tryInspect() {
  if(!town.inspect())get('#walk-status').textContent='Walk up to a job building to enter.';
}

document.addEventListener('keydown',(event)=>{
  if(!get('#map-panel').classList.contains('active')||dialog.open||event.target.closest('input,textarea,select,[contenteditable]')||event.altKey||event.metaKey||event.ctrlKey)return;
  const dir=keyboard[event.code];
  if(dir){
    event.preventDefault();
    if(!event.repeat){
      get('#walk-status').textContent='';
      town.engage(dir);
    }
  } else if(event.code==='KeyE'||(event.key==='Enter'&&event.target===mapArt)) {
    event.preventDefault();
    if(!event.repeat)tryInspect();
  }
});
document.addEventListener('keyup',(event)=>town.release(keyboard[event.code]));
window.addEventListener('blur',()=>town.clear());
window.addEventListener('pagehide',()=>stopLocation());
window.addEventListener('pageshow',()=>{
  if(watchingLocation===null&&!state.location)renderLocationControls();
});

mapArt.addEventListener('click',(event)=>{
  if(event.target.closest('button'))return;
  const rect=mapArt.getBoundingClientRect();
  get('#walk-status').textContent='';
  town.walkToPoint((event.clientX-rect.left)/rect.width*townWidth,(event.clientY-rect.top)/rect.height*townHeight);
  mapArt.focus({preventScroll:true});
});

document.querySelectorAll('[data-move]').forEach((button)=>{
  const dir=button.dataset.move;
  button.addEventListener('pointerdown',(event)=>{
    if(event.button!==0)return;
    button.setPointerCapture(event.pointerId);
    town.engage(dir);
    get('#walk-status').textContent='';
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']) {
    button.addEventListener(name,()=>town.release(dir));
  }
});
get('#inspect-stop').addEventListener('click',tryInspect);
get('#location-toggle').addEventListener('click',toggleLocation);
get('#jobs-only').addEventListener('change',(event)=>{
  state.jobsOnly=event.target.checked;
  get('#walk-status').textContent='';
  renderMap();
});
get('#job-radius').addEventListener('change',(event)=>{
  if(!state.location)return;
  state.radius=Number(event.target.value)||null;
  get('#walk-status').textContent='';
  renderMap();
});
get('#distance-sort').addEventListener('click',()=>{
  if(!state.location)return;
  state.sort=state.sort==='nearest'?'match':'nearest';
  renderMap();
});

get('.brand').addEventListener('click',(event)=>{event.preventDefault();showPanel('map');});
form.addEventListener('input',updateChart);
form.addEventListener('submit',(event)=>{
  event.preventDefault();
  state.profile=persistedProfile();
  saveLocal(profileKey,state.profile);
  state.selected=filteredMatches()[0]?.startup.id;
  renderProfileHeader(); renderMap(); showPanel('map'); notice('Profile saved. Your startup matches are ready.');
});
get('#example-profile').addEventListener('click',()=>{
  uploadSequence++;
  fillProfile(sample); get('#upload-status').textContent='Fictional example loaded. Edit any field before saving.';
});
get('#clear-profile').addEventListener('click',()=>{
  uploadSequence++;
  fillProfile(emptyProfile());
  state.profile=emptyProfile(); saveLocal(profileKey,state.profile);
  get('#resume-file').value=''; get('#upload-status').textContent='Profile cleared.';
  renderProfileHeader();renderMap();
});
get('#resume-file').addEventListener('change',async(event)=>{
  const file=event.target.files[0];
  if(!file) return;
  const current=++uploadSequence;
  const status=get('#upload-status');
  status.textContent='Reading text locally…';
  try {
    const text=await extractResume(file);
    if(current!==uploadSequence) return;
    if(!text.trim()) throw new Error('No selectable text found. Enter your profile manually for scanned résumés.');
    const existing=persistedProfile();
    const parsed=parseResumeText(text);
    fillProfile(Object.fromEntries(fieldNames.map((key)=>[key,parsed[key] || existing[key]])));
    status.textContent='Résumé read. Review the extracted fields, then save your profile.';
  } catch(error) { if(current===uploadSequence) status.textContent=error.message || 'Unable to read the résumé. Enter your details manually.'; }
  finally { if(current===uploadSequence) event.target.value=''; }
});
get('#close-draft').addEventListener('click',()=>dialog.close());
get('#draft-form').addEventListener('submit',(event)=>event.preventDefault());
get('#save-draft').addEventListener('click',()=>{
  if(persistDraft()) { dialog.close(); notice('Draft saved to outreach.'); }
});
get('#test-send').addEventListener('click',()=>{
  const input=get('#test-email');
  const email=input.value.trim().toLowerCase();
  const startup=startups.find((item)=>item.id===state.draftId);
  const host=email.split('@')[1] || '';
  const contactHosts=startups.flatMap((item)=>{
    const published=(item.email||'').toLowerCase().split('@')[1];
    const website=webLink(item.website);
    return [published,website?new URL(website).hostname.replace(/^www\./,''):null].filter(Boolean);
  });
  input.setCustomValidity('');
  if(!email || exampleHost.test(host) || contactHosts.some((domain)=>host===domain||host.endsWith('.'+domain)) || email===startup?.email?.toLowerCase()) {
    input.setCustomValidity('Enter your own real inbox, outside the startup domains.');
  }
  if(!input.reportValidity()||!persistDraft('Test opened')) return;
  const {subject,body}=state.tracker[state.draftId];
  const uri='mailto:'+encodeURIComponent(email).replace('%40','@')+'?subject='+encodeURIComponent('[Ciudad Talento test] '+subject)+'&body='+encodeURIComponent(body);
  dialog.close(); notice('Test opened. Mark Test sent after checking your inbox.');
  window.location.href=uri;
});
get('#test-email').addEventListener('input',(event)=>event.target.setCustomValidity(''));
get('#tracker-list').addEventListener('change',(event)=>{
  const id=event.target.dataset.status;
  if(!state.tracker[id]||!statusValues.includes(event.target.value)) return;
  state.tracker[id].status=event.target.value;state.tracker[id].updated=new Date().toISOString();
  saveLocal(trackerKey,state.tracker); renderTracker(); notice('Outreach status updated.');
});
fillProfile(state.profile);
renderProfileHeader();
renderMap();
renderTracker();
