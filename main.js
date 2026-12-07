import startups from './startups.json';
import { draftOutreach, parseResumeText, profileBreakdown, rankStartups } from './profile.js';
import { locations, paintCity, project, worldHeight, worldWidth } from './geo.js';

const get = (selector) => document.querySelector(selector);
const fieldNames = ['name','education','experience','skills','interests','goal'];
const profileKey = 'ciudad-talento.profile.1';
const trackerKey = 'ciudad-talento.outreach.1';
const sample = {
  name:'Priya Rao',
  education:'B.E. Computer Science, Bengaluru',
  experience:'Built a full-stack dashboard with Angular and TypeScript, implemented REST APIs, and stored analytics events in PostgreSQL.',
  skills:'Angular, TypeScript, JavaScript, SQL, PostgreSQL, REST APIs',
  interests:'Developer tools, SaaS, AI',
  goal:'Software engineering intern'
};
const colours = ['#eeb38a','#aec0d5','#ebc98b','#b1c691','#d2abc9'];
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
  draftId:null
};
let toastTimer;
let uploadSequence=0;
const form=get('#profile-form');
const dialog=get('#draft-dialog');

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
  get('#edit-profile').textContent=fieldNames.some((key)=>state.profile[key])?'✦  Edit profile':'✦  Set up profile';
}

function filteredMatches() {
  const matches=rankStartups(state.profile,startups);
  return matches.filter(({startup})=>startup.city===state.city);
}

function renderMap() {
  const matches=filteredMatches();
  if(!matches.some(({startup})=>startup.id===state.selected)) state.selected=matches[0]?.startup.id;
  get('#map-controls').innerHTML=cities.map((city)=>
    '<button type="button" data-city="'+safe(city)+'" class="'+(state.city===city?'selected':'')+'" aria-pressed="'+(state.city===city)+'">'+safe(city)+'</button>'
  ).join('');
  get('#map-count').textContent=matches.length+' '+(matches.length===1?'startup':'startups');
  get('#shortlist-count').textContent=matches.length;
  get('#shortlist-subtitle').textContent=matches.some((item)=>item.score>0)?'Ranked by overlap with your profile.':'Build a profile to see your strongest matches.';
  const cityRecords=startups.filter((startup)=>startup.city===state.city);
  get('#map-title').textContent=state.city+' street map';
  get('#map-context').textContent=state.city==='Bengaluru'
    ? 'Real roads, metro lines, parks and lakes. Select a startup pin.'
    : 'Real roads, parks and waterways. Select a startup pin.';
  paintCity(get('#city-canvas'),state.city,cityRecords,state.selected);
  get('#map-pins').innerHTML=cityRecords.map((startup)=>{
    const location=locations[startup.id];
    const [x,y]=project(state.city,location.coordinates);
    const chosen=startup.id===state.selected;
    const point=(left,top)=>'left:'+left/worldWidth*100+'%;top:'+top/worldHeight*100+'%';
    const hit='<button class="building-hit" type="button" tabindex="-1" aria-hidden="true" title="'+safe(location.precision)+'" data-startup="'+safe(startup.id)+'" style="'+point(x,y-9)+'"></button>';
    const label='<button class="pin '+(chosen?'selected':'')+'" type="button" data-startup="'+safe(startup.id)+'" aria-pressed="'+chosen+'" title="'+safe(location.precision)+'" style="'+point(x+location.shift,y-location.rise-14)+'">'+safe(startup.name)+'</button>';
    return hit+label;
  }).join('');
  get('#startup-list').innerHTML=matches.map(({startup,score,matchedTags})=>{
    const selected=startup.id===state.selected;
    const colour=colours[startups.indexOf(startup)];
    const short=startup.name.replace(/[^a-z0-9]/gi,'').slice(0,2).toUpperCase();
    return '<button type="button" class="startup-row '+(selected?'selected':'')+'" data-startup="'+safe(startup.id)+'" aria-pressed="'+selected+'"><span class="mark" style="--tile:'+colour+'">'+safe(short)+'</span><span class="row-info"><strong>'+safe(startup.name)+'</strong><small>'+safe(startup.city+' · '+startup.sector)+'</small></span><span class="row-score">'+(score>0?safe(matchedTags.length+' tags'):'View →')+'</span></button>';
  }).join('');
  renderDetail(matches.find(({startup})=>startup.id===state.selected));
}

function renderDetail(match) {
  const container=get('#startup-detail');
  if(!match) { container.innerHTML='<p class="empty">No startups match this city filter.</p>'; return; }
  const {startup,roleFit,reasons,matchedTags}=match;
  const sourceLinks=startup.sources.filter(({url})=>webLink(url)).map(({label,url})=>
    '<a href="'+safe(webLink(url))+'" target="_blank" rel="noopener noreferrer">'+safe(label)+'</a>'
  ).join('');
  const careers=webLink(startup.careers);
  const location=locations[startup.id];
  const coordinates=location?.coordinates;
  const mapLink=coordinates ? 'https://www.openstreetmap.org/?mlat='+coordinates[0]+'&mlon='+coordinates[1]+'#map=14/'+coordinates.join('/') : null;
  const locationHtml=location ? '<p class="location"><strong>Map pin</strong> · '+safe(location.precision)+(mapLink?' <a href="'+safe(mapLink)+'" target="_blank" rel="noopener noreferrer">View map ↗</a>':'')+(location.source?' · <a href="'+safe(location.source)+'" target="_blank" rel="noopener noreferrer">Location source</a>':'')+'</p>' : '';
  container.innerHTML='<div class="detail-layout"><div><div class="eyebrow"><i></i> '+safe(startup.city)+' · '+safe(startup.sector)+'</div><h3>'+safe(startup.name)+'</h3><p>'+safe(startup.summary)+'</p><p class="finder"><strong>'+safe(startup.founder)+'</strong> · '+safe(startup.role)+'</p><p>'+safe(startup.background)+'</p>'+locationHtml+'<div class="detail-source">'+sourceLinks+'</div></div><div><h3>Why this match?</h3><p>'+safe(reasons.join(' '))+'</p><div class="taglist">'+matchedTags.map((tag)=>'<span>'+safe(tag)+'</span>').join('')+'</div><p><strong>Suggested area</strong> · '+safe(roleFit)+'</p><p><strong>'+safe(startup.emailLabel || 'Public contact')+'</strong> · '+safe(startup.email || 'No published address in this dataset')+'</p><div class="detail-actions"><button id="draft-open" class="button primary" type="button" data-draft="'+safe(startup.id)+'">Draft introduction →</button>'+(careers?'<a class="button outline" href="'+safe(careers)+'" target="_blank" rel="noopener noreferrer">'+safe(startup.careersLabel)+' ↗</a>':'')+'</div></div></div>';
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
    state.city=button.dataset.city; renderMap();
  }
  if(button.dataset.startup) {
    state.selected=button.dataset.startup; renderMap();
    if(button.classList.contains('startup-row')) get('.startup-row.selected')?.focus({preventScroll:true});
    if(button.classList.contains('pin')) get('.pin.selected')?.focus({preventScroll:true});
  }
  if(button.dataset.draft) openDraft(button.dataset.draft);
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
