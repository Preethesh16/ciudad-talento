import {setupChat} from './atlas-chat.js';
import {inRegion,restrictMap} from './region.js';
import {setupMapStyle} from './map-style.js';
import {element,link,get} from './ui.js';
import {showProfile} from './company.js';
import {companyMark} from './company-mark.js';
import {appendRoleDetails} from './role-details.js';
const $=id=>document.getElementById(id);
let userPoint=null;
let lastFilter=null,results=[];
let catalog=[],view='map',newsLoaded=false,newsRequest=null,stories=[];
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const desktopPreview=matchMedia('(min-width: 761px) and (min-height: 660px)');
const smallScreen=matchMedia('(max-width: 760px)');
const preview=$('companyPreview');
const clusterChooser=$('clusterChooser');
let selectedCompany,selectionTrigger,profileTrigger,landmark;
setupChat(()=>catalog);
const cityCenter=[12.956,77.642];
const cityScale=14;
const map=L.map('map',{
  zoomControl:false,minZoom:8,maxZoom:19,maxBoundsViscosity:1,
  zoomAnimation:!reduceMotion.matches,fadeAnimation:!reduceMotion.matches
}).setView(cityCenter,cityScale);
restrictMap(map);
setupMapStyle(map);
L.control.zoom({position:'bottomright'}).addTo(map);
L.layerGroup([
  ['Cubbon Park',[12.9759,77.5924],'park'],['Lalbagh',[12.9489,77.5867],'park'],
  ['Ulsoor Lake',[12.982389,77.619167],'water'],['Bellandur Lake',[12.937145,77.672023],'water'],
  ['Agara Lake',[12.920174,77.641824],'water'],['Varthur Lake',[12.948353,77.739263],'water'],
  ['Sankey Tank',[13.009995,77.573793],'water'],['Kaikondrahalli Lake',[12.913187,77.672202],'water'],
  ['Indiranagar',[12.9784,77.6408]],
  ['Koramangala',[12.9345,77.6240]],['HSR Layout',[12.9107,77.6434]],
  ['Whitefield',[12.9698,77.7500]],['Marathahalli',[12.9569,77.7011]],
  ['Electronic City',[12.8405,77.6763]]
].map(([name,point,kind='district'])=>L.marker(point,{
  pane:'overlayPane',interactive:false,keyboard:false,
  icon:L.divIcon({className:'districtMarker mapLabel-'+kind,iconSize:[0,0],html:element('span',name)})
}))).addTo(map);

// An illustrated metro car follows the westbound track from the bundled geography.
const metroRoute=[
  [12.972794,77.620063],[12.972794,77.622325],[12.975069,77.624587],
  [12.975069,77.625719],[12.976206,77.625719],[12.976206,77.62685],
  [12.977343,77.62685],[12.977343,77.627981],[12.97848,77.627981],
  [12.97848,77.640425],[12.984166,77.640425],[12.984166,77.641556],
  [12.985303,77.642687]
];
const metroCar=element('span');
function positionMetro(){
  const zoom=map.getZoom();
  const origin=map.project(metroRoute[0],zoom);
  const path=metroRoute.map((point,index)=>{
    const {x,y}=map.project(point,zoom).subtract(origin);
    return (index?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);
  }).join(' ');
  metroCar.style.offsetPath='path("'+path+'")';
}
positionMetro();
map.on('zoomend',positionMetro);
metroCar.setAttribute('aria-hidden','true');
L.marker(metroRoute[0],{
  pane:'overlayPane',interactive:false,keyboard:false,
  icon:L.divIcon({className:'metroScene',iconSize:[0,0],html:metroCar})
}).addTo(map);
$('extent').onclick=()=>{
  clearSelection();
  map.setView(cityCenter,cityScale,{animate:!reduceMotion.matches});
};
const markers=L.markerClusterGroup({
  showCoverageOnHover:false,
  zoomToBoundsOnClick:false,
  spiderfyOnMaxZoom:false,
  animate:!reduceMotion.matches,
  maxClusterRadius:51,
  iconCreateFunction:cluster=>{
    const count=cluster.getChildCount();
    const label=element('span',String(count));
    label.className='clusterCount';
    label.setAttribute('aria-label',count+' companies in this area');
    return L.divIcon({html:label,className:'companyCluster',iconSize:[32,32],iconAnchor:[16,16]});
  }
}).addTo(map);
const panelToggle=$('discoveryToggle');
function setDiscovery(open){
  panelToggle.setAttribute('aria-expanded',String(open));
  panelToggle.querySelector('span').textContent=open?'Close search':'Find companies';
  if(open)$('search').focus();
}
panelToggle.onclick=()=>setDiscovery(panelToggle.getAttribute('aria-expanded')!=='true');
document.addEventListener('keydown',event=>{
  if(view!=='map')return;
  if(event.key==='Escape'&&document.activeElement.closest('#mapDiscovery')){
    setDiscovery(false);panelToggle.focus();
  }

});
function changeView(next){
  if(next!==view)clearSelection();
  view=next;document.body.dataset.mode=view;
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
  $('explore').hidden=view==='news';$('news').hidden=view!=='news';
  $('explore').classList.toggle('list',view==='list');
  $('jobFilters').hidden=view==='news'||!$('hiring').checked;
  if(view==='news')showNews();else{if(view==='map')map.invalidateSize();render()}
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{changeView(b.dataset.view);writeFilters()});
async function showNews(){
  if(newsLoaded)return;
  const box=$('stories');box.textContent='Loading headlines…';
  try{newsRequest??=get('/discover/news');stories=await newsRequest;if(newsLoaded)return;
    for(const name of [...new Set(stories.map(s=>s.publisher).filter(Boolean))].sort())$('publisher').add(new Option(name,name));
    newsLoaded=true;renderNews();
  }catch{newsRequest=null;box.textContent='News is temporarily unavailable. ';element('button','Retry',box).onclick=showNews}
}
function renderNews(){
  const box=$('stories');box.replaceChildren();
  const query=$('newsSearch').value.toLowerCase().trim();
  for(const story of stories.filter(s=>(!$('publisher').value||s.publisher===$('publisher').value)&&s.title.toLowerCase().includes(query)&&(!$('topic').value||s.topics?.includes($('topic').value)))){
    const card=element('article','',box);
    element('small',story.date?new Date(story.date).toLocaleDateString(undefined,{day:'numeric',month:'short'}):'',card);
    const suffix=' - '+story.publisher;
    link(story.title.endsWith(suffix)?story.title.slice(0,-suffix.length):story.title,story.url,card);
    element('span',story.publisher,card);
  }
  if(!box.childElementCount)box.textContent='No headlines match these filters.';
}
$('topic').onchange=renderNews;$('publisher').onchange=renderNews;$('newsSearch').oninput=renderNews;
function filteredCompanies(){
  const q=$('search').value.trim().toLowerCase();
  const hiring=$('hiring').checked,city=$('city').value,sector=$('sector').value;
  const type=hiring?$('employment').value:'',days=hiring?Number($('posted').value):0;
  const department=hiring?$('department').value:'',specialty=hiring?$('specialty').value:'';
  const experience=hiring?$('experience').value:'',paid=hiring&&$('pay').value==='published';
  const key=JSON.stringify([q,hiring,city,sector,type,days,department,specialty,experience,paid]);
  if(key===lastFilter)return results;
  const oldest=Date.now()-days*86400000;
  const years=experience.startsWith('years:')?experience.slice(6).split('-').map(Number):null;
  const tokens=q.split(/\s+/).filter(Boolean);
  const matches=fields=>{
    const text=fields.join(' ').toLowerCase();
    return tokens.every(token=>text.includes(token));
  };
  const found=[];
  for(const company of catalog){
    if((city&&company.city!==city)||(sector&&company.sector!==sector))continue;
    const companyFields=[company.name,company.founder,company.city,company.sector,company.summary,company.precision,...(company.tags||[])];
    const matchCompany=matches(companyFields);
    const jobs=company.jobs.filter(job=>{
      if(type&&job.employment_type!==type||days&&!(Date.parse(job.published_at)>=oldest))return false;
      if(department&&job.department!==department||specialty&&job.specialty!==specialty||paid&&!job.compensation)return false;
      if(years&&(!job.experience||job.experience.min<years[0]||job.experience.min>years[1]))return false;
      if(experience&&!years&&job.level!==experience)return false;
      return matchCompany||matches([...companyFields,job.title,job.description,job.department,job.specialty,job.level]);
    });
    if(!jobs.length&&(hiring||!matchCompany))continue;
    found.push(jobs.length===company.jobs.length?company:{...company,jobs});
  }
  lastFilter=key;results=found;
  return results;
}

function renderCard(c,parent){
  const card=element('button','',parent);card.className='card';
  const selectsPin=view==='map'&&Boolean(c.coordinates);
  if(selectsPin){
    card.dataset.company=c.id;
    card.setAttribute('aria-pressed',String(c.id===selectedCompany?.id));
  }
  companyMark(c,'companyBadge',card);
  const content=element('div','',card);
  content.className='companyCardContent';
  const head=element('div','',content);head.className='cardHead';
  element('strong',c.name,head);
  element('i','›',head).setAttribute('aria-hidden','true');
  element('span',c.city+' · '+c.sector,content).className='companyMeta';
  if(userPoint&&c.coordinates&&!c.precision.includes('city reference'))element('span','≈ '+(map.distance(userPoint,c.coordinates)/1000).toFixed(1)+' km straight-line',content);
  if(view==='list')element('p',c.summary,content);
  if(c.jobs.length)element('span','Hiring',content).className='hiringCount';
  if(c.jobs.some(job=>job.compensation))element('span','Published pay',content).className='companyPay';
  card.onclick=()=>selectsPin?selectCompany(c,card):openCompany(c);
}
const rows=$('rows');
const more=element('button','Show more companies');more.className='loadMore';
let cardResults,cardView,cardPoint,cardCount=0;
function appendCards(count){
  const end=Math.min(cardResults.length,cardCount+count);
  const page=document.createDocumentFragment();
  for(;cardCount<end;cardCount++)renderCard(cardResults[cardCount],page);
  rows.insertBefore(page,more.parentNode===rows?more:null);
  if(cardCount<cardResults.length)rows.append(more);else more.remove();
}
more.onclick=()=>appendCards(40);
function renderCards(found){
  if(cardResults===found&&cardView===view&&cardPoint===userPoint)return;
  const count=cardResults===found&&cardView===view?Math.max(40,cardCount):40;
  cardResults=found;cardView=view;cardPoint=userPoint;cardCount=0;
  rows.replaceChildren();
  appendCards(count);
  if(found.length)return;
  if(!smallScreen.matches||!$('filterPanel').open)$('resultsToggle').setAttribute('aria-expanded','true');
  element('p','No companies match these filters.',rows);
  const reset=element('button','Clear filters',rows);
  reset.onclick=()=>resetFilters({clearSearch:true});
}

// Leaflet asks for a label only when the marker is visible outside a cluster.
const buildingStyles=['courtyard','balcony','glass','terrace'];
const buildingByCompany={
  'nvidia-india':'landmark',inmobi:'terrace',cred:'balcony',
  razorpay:'glass','sarvam-ai':'terrace','reo-dev':'courtyard',
  zeta:'glass',netradyne:'glass'
};
function hasBuilding(company){
  return !company.precision.includes('city reference');
}
function buildingImage(company,parent,className){
  const image=element('img','',parent);
  const index=[...company.id].reduce((sum,letter)=>sum+letter.charCodeAt(0),0)%buildingStyles.length;
  const name=Object.hasOwn(buildingByCompany,company.id)?buildingByCompany[company.id]:buildingStyles[index];
  image.src='/maps/company-'+name+'.webp';
  image.alt='';
  image.className=className;
  image.decoding='async';
  return image;
}
const CompanyIcon=L.DivIcon.extend({
  createIcon(previous){
    const c=this.options.company;
    if(!this.options.html){
      const scene=element('span');
      scene.className='pinScene';

      const badge=element('span','',scene);
      badge.className='pinLabel';
      if(!hasBuilding(c))badge.classList.add('cityPin');
      companyMark(c,'pinInitials',badge);
      element('strong',c.name,badge);
      this.options.html=scene;
    }
    const icon=L.DivIcon.prototype.createIcon.call(this,previous);
    icon.classList.toggle('has-landmark',Boolean(landmark)&&c.id===selectedCompany?.id);
    return icon;
  }
});
const companyIcon=c=>new CompanyIcon({className:'atlasPin compactPin',company:c,iconSize:[28,28],iconAnchor:[14,14]});
const activePins=new Map();
let mapResults;

function companiesInCluster(cluster){
  return cluster.getAllChildMarkers().map(pin=>pin.company).filter(Boolean)
    .sort((a,b)=>b.jobs.length-a.jobs.length||a.name.localeCompare(b.name));
}

function chooseClusterCompany(event){
  if(event.type==='clusterkeypress'&&event.originalEvent?.key!=='Enter')return;
  clearSelection();
  const cluster=event.layer;
  const trigger=cluster.getElement();
  const companies=companiesInCluster(cluster);
  const choices=$('clusterCompanies');
  const search=$('clusterSearch');
  const more=$('clusterMore');
  let visible=0;
  let matches=companies;
  function showMore(){
    const next=matches.slice(visible,visible+24);
    for(const company of next){
      const row=element('button','',choices);
      row.type='button';
      companyMark(company,'companyBadge',row);
      element('strong',company.name,row);
      row.onclick=()=>{
        clusterChooser.close();
        selectCompany(company,trigger);
        preview.querySelector('.previewProfile').focus({preventScroll:true});
      };
    }
    visible+=next.length;
    more.hidden=visible>=matches.length;
    if(more.hidden&&document.activeElement===more)choices.lastElementChild?.focus();
  }
  choices.replaceChildren();
  choices.scrollTop=0;
  search.value='';
  search.hidden=companies.length<=8;
  search.oninput=()=>{
    const query=search.value.trim().toLowerCase();
    matches=companies.filter(company=>company.name.toLowerCase().includes(query));
    choices.replaceChildren();
    visible=0;
    showMore();
    if(!matches.length)element('p','No matching companies.',choices);
  };
  more.onclick=showMore;
  showMore();
  if(!clusterChooser.open)clusterChooser.showModal();
}
markers.on('clusterclick clusterkeypress',chooseClusterCompany);

markers.on('click',event=>{
  const pin=event.layer;
  if(pin.company)selectCompany(pin.company,pin.getElement());
});
markers.on('mouseover mouseout',event=>{
  const company=event.layer?.company;
  if(company)rows.querySelector('[data-company="'+CSS.escape(company.id)+'"]')
    ?.classList.toggle('pin-hovered',event.type==='mouseover');
});
function highlightPin(event,on){
  const card=event.target.closest('.card[data-company]');
  if(card&&!card.contains(event.relatedTarget)){
    activePins.get(card.dataset.company)?.getElement()?.classList.toggle('row-hovered',on);
  }
}
rows.addEventListener('pointerover',event=>highlightPin(event,true));
rows.addEventListener('pointerout',event=>highlightPin(event,false));
rows.addEventListener('focusin',event=>highlightPin(event,true));
rows.addEventListener('focusout',event=>highlightPin(event,false));
map.on('click',()=>clearSelection());
map.on('move resize',positionCompanyPreview);
desktopPreview.addEventListener('change',positionCompanyPreview);
$('closeCompanyPreview').onclick=()=>clearSelection({restoreFocus:true});
document.addEventListener('keydown',event=>{
  if(event.key==='/'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&view!=='news'&&
    !document.querySelector('dialog[open]')&&!event.target.closest?.('input, textarea, select, [contenteditable]')){
    event.preventDefault();
    if(view==='map')setDiscovery(true);else $('search').focus();
  }
  if(event.key==='Escape'&&selectedCompany&&!document.querySelector('dialog[open]')){
    clearSelection({restoreFocus:true});
  }
});

function updateSelectedCards(){
  for(const card of rows.querySelectorAll('[data-company]')){
    card.setAttribute('aria-pressed',String(card.dataset.company===selectedCompany?.id));
  }
}

function clearSelection({restoreFocus=false}={}){
  if(!selectedCompany)return;
  activePins.get(selectedCompany.id)?.getElement()?.classList.remove('has-landmark');
  landmark?.remove();
  landmark=undefined;
  selectedCompany=undefined;
  preview.hidden=true;
  preview.classList.remove('preview-anchored','preview-beside');
  updateSelectedCards();
  if(restoreFocus)restoreCompanyFocus(selectionTrigger);
  selectionTrigger=undefined;
}

function restoreCompanyFocus(trigger){
  if(!trigger?.isConnected)return;
  const target=trigger.closest('#rows')&&$('resultsToggle').getAttribute('aria-expanded')==='false'
    ?$('resultsToggle'):trigger;
  target.focus({preventScroll:true});
}

function selectCompany(company,trigger){
  if(selectedCompany?.id===company.id){
    if(landmark&&!reduceMotion.matches){
      landmark.remove();
      showLandmark(company);
    }
    preview.querySelector('.previewProfile').focus({preventScroll:true});
    return;
  }
  if(selectedCompany)activePins.get(selectedCompany.id)?.getElement()?.classList.remove('has-landmark');
  landmark?.remove();
  landmark=undefined;
  if(view==='map')setDiscovery(false);
  selectedCompany=company;
  selectionTrigger=trigger;
  if(hasBuilding(company)){
    showLandmark(company);
    activePins.get(company.id)?.getElement()?.classList.add('has-landmark');
  }
  centerCompany(company,Boolean(landmark));
  if(smallScreen.matches){
    $('resultsToggle').setAttribute('aria-expanded','false');
    $('filterPanel').open=false;
  }
  renderCompanyPreview(company);
  updateSelectedCards();
  if(document.activeElement===trigger)preview.querySelector('.previewProfile').focus({preventScroll:true});
}

function showLandmark(company){
  const art=element('div');
  art.className='landmarkArt';
  buildingImage(company,art,'landmarkBuilding');
  companyMark(company,'landmarkSign',art);
  landmark=L.marker(company.coordinates,{
    keyboard:false,zIndexOffset:2000,
    icon:L.divIcon({className:'companyLandmark',html:art,iconSize:[204,223],iconAnchor:[102,187]})
  }).on('click',()=>selectCompany(company,selectionTrigger)).addTo(map);
}

function positionCompanyPreview(){
  if(preview.hidden||!landmark||!desktopPreview.matches){
    preview.classList.remove('preview-anchored','preview-beside');
    return;
  }
  const bounds=map.getContainer().getBoundingClientRect();
  const point=map.latLngToContainerPoint(selectedCompany.coordinates);
  const leftEdge=bounds.left+discoveryInset();
  const width=preview.offsetWidth;
  const height=preview.offsetHeight;
  const markerX=bounds.left+point.x,markerY=bounds.top+point.y;
  const above=markerY-200-height;
  const right=markerX+116,leftOfMarker=markerX-116-width;
  const beside=above<bounds.top+10;
  const side=right+width<=bounds.right-12?right:leftOfMarker>=leftEdge+12?leftOfMarker:null;
  const visible=markerX>=leftEdge&&point.x<=bounds.width-28&&point.y>=0&&point.y<=bounds.height&&(!beside||side!==null);
  preview.classList.toggle('preview-anchored',visible);
  preview.classList.toggle('preview-beside',visible&&beside);
  if(!visible)return;
  const top=beside?Math.min(bounds.bottom-height-12,Math.max(bounds.top+12,markerY-height*.7)):above;
  const left=beside?side:Math.min(bounds.right-width-12,Math.max(leftEdge+12,markerX-width/2));
  preview.style.setProperty('--preview-left',left+'px');
  preview.style.setProperty('--preview-top',top+'px');
  preview.style.setProperty('--preview-pointer',bounds.left+point.x-left+'px');
}

function renderCompanyPreview(company){
  const mark=$('previewCompanyMark');
  if(mark.dataset.company!==company.id){
    mark.replaceChildren();
    mark.dataset.company=company.id;
    companyMark(company,'companyBadge',mark);
  }
  $('previewCompanyName').textContent=company.name;
  $('previewCompanyMeta').textContent=company.sector+' · '+company.city;
  $('previewLocation').textContent=company.precision;
  const summary=$('previewSummary');
  summary.textContent=company.background||(company.summary?.length>60?company.summary:company.summary?.match(/\bFounded \d{4}\b/)?.[0])||'';
  summary.hidden=!summary.textContent;
  const role=$('previewRole');
  role.replaceChildren();
  role.hidden=!company.jobs.length;
  if(company.jobs.length){
    const query=$('search').value.trim().toLowerCase();
    const first=Math.max(0,company.jobs.findIndex(job=>job.title.toLowerCase().includes(query)));
    element('p',company.jobs.length===1?'Matching role':'Matching roles',role).className='previewRoleCount';
    const spotlight=element('div');
    const show=index=>{
      const job=company.jobs[index];
      spotlight.replaceChildren();
      if(company.jobs.length===1)element('strong',job.title,spotlight);
      appendRoleDetails(spotlight,job);
      const actions=element('div','',spotlight);
      actions.className='previewActions';
      link('Employer posting',job.url,actions);
      link('Tailor résumé','/account?company='+encodeURIComponent(company.id)+'&role='+encodeURIComponent(job.url)+'#tailor',actions);
      positionCompanyPreview();
    };
    if(company.jobs.length>1){
      const chooser=element('select','',role);
      chooser.setAttribute('aria-label','Select a role at '+company.name);
      company.jobs.forEach((job,index)=>chooser.add(new Option(job.title,String(index))));
      chooser.value=String(first);
      chooser.onchange=()=>show(Number(chooser.value));
    }
    role.append(spotlight);
    show(first);
  }
  preview.querySelector('.previewProfile').onclick=()=>openCompany(company);
  const navigation=$('previewNavigation');
  navigation.querySelector('a')?.remove();
  if(company.careers&&!company.jobs.length)link('Explore roles',company.careers,navigation);
  preview.hidden=false;
  positionCompanyPreview();
}

function renderMap(found){
  if(mapResults===found)return;
  const additions=[],removals=[],visible=new Set();
  for(const c of found){
    if(!c.coordinates)continue;
    visible.add(c.id);
    let pin=activePins.get(c.id);
    if(!pin){
      pin=L.marker(c.coordinates,{title:c.name+' · '+c.precision,alt:'Open '+c.name,icon:companyIcon(c)});
      activePins.set(c.id,pin);additions.push(pin);
    }else if(pin.company.jobs.length!==c.jobs.length)pin.setIcon(companyIcon(c));
    pin.company=c;
  }
  for(const [id,pin] of activePins)if(!visible.has(id)){removals.push(pin);activePins.delete(id)}
  const selected=found.find(company=>company.id===selectedCompany?.id);
  if(selectedCompany&&!selected)clearSelection();
  if(selected&&selected!==selectedCompany){
    selectedCompany=selected;
    renderCompanyPreview(selected);
  }
  if(removals.length)markers.removeLayers(removals);
  if(additions.length)markers.addLayers(additions);
  mapResults=found;
  if(!selected&&found.length===1&&found[0].coordinates&&$('search').value.trim())centerCompany(found[0]);
}
function discoveryInset(){
  if(smallScreen.matches||panelToggle.getAttribute('aria-expanded')==='false')return 0;
  return document.querySelector('.discovery').getBoundingClientRect().right-map.getContainer().getBoundingClientRect().left;
}
function centerCompany(company,featured=false){
  const point=map.project(company.coordinates);
  const height=map.getSize().y;
  const lift=featured?(smallScreen.matches?-height*.04:height*.23):0;
  const center=map.unproject(point.subtract(L.point(discoveryInset()/2,lift)));
  map.panTo(center,{animate:!reduceMotion.matches,duration:.38});
}
function render(){
  const found=filteredCompanies();
  $('jobFilters').hidden=view==='news'||!$('hiring').checked;
  syncFilterControls();
  if(found!==cardResults){
    const roles=found.reduce((sum,c)=>sum+c.jobs.length,0);
    $('count').textContent=found.length+' '+(found.length===1?'company':'companies')+' · '+roles+' open '+(roles===1?'role':'roles');
  }
  renderCards(found);
  if(view==='map')renderMap(found);
}
let userMarker;
$('locate').onclick=()=>{
  if(!navigator.geolocation){$('geo').textContent='Location unavailable';return}
  $('geo').textContent='Finding your location…';
  navigator.geolocation.getCurrentPosition(pos=>{
    userPoint=[pos.coords.latitude,pos.coords.longitude];
    if(userMarker)userMarker.remove();
    if(inRegion(userPoint))userMarker=L.circleMarker(userPoint,{radius:7,color:'#fff',fillColor:'#126fc0',fillOpacity:1}).addTo(map).bindTooltip('Your location');
    render();
    if(inRegion(userPoint))map.panTo(userPoint);
    $('geo').textContent=inRegion(userPoint)?'Distance shown on company cards':'Outside Bengaluru · distance shown on company cards';
  },()=>{$('geo').textContent='Location unavailable. You can still browse by city.'},{timeout:10000});
};
$('resultsToggle').onclick=()=>{
  if(view==='list')return;
  const open=$('resultsToggle').getAttribute('aria-expanded')!=='true';
  if(open&&smallScreen.matches)$('filterPanel').open=false;
  $('resultsToggle').setAttribute('aria-expanded',String(open));
};
$('filterPanel').addEventListener('toggle',()=>{
  if(view==='map'&&smallScreen.matches&&$('filterPanel').open){
    $('resultsToggle').setAttribute('aria-expanded','false');
  }
});
if(smallScreen.matches)$('resultsToggle').setAttribute('aria-expanded','false');
const filterIds=['search','sector','city','hiring','employment','posted','department','specialty','experience','pay'];
const detailFilters=filterIds.filter(id=>!['search','city','hiring'].includes(id));
const quickFilters=[...document.querySelectorAll('.quickFilters button')];
function syncFilterControls(){
  const hiring=$('hiring').checked;
  const active=detailFilters.some(id=>$(id).value&&(id==='sector'||hiring));
  $('filterPanel').classList.toggle('has-active-filters',active);
  $('resetFilters').hidden=!detailFilters.some(id=>$(id).value)&&hiring;
  for(const chip of quickFilters){
    const field=$(chip.dataset.quickFilter);
    chip.disabled=![...field.options].some(option=>option.value===chip.dataset.value);
    chip.setAttribute('aria-pressed',String(hiring&&field.value===chip.dataset.value));
  }
}
function resetFilters({clearSearch=false}={}){
  for(const id of filterIds){
    if(id==='hiring')$(id).checked=true;
    else if(id!=='search'||clearSearch)$(id).value='';
  }
  updateSpecialties();
  render();
  writeFilters();
}
$('resetFilters').onclick=()=>resetFilters();
for(const chip of quickFilters)chip.onclick=()=>{
  const field=$(chip.dataset.quickFilter);
  field.value=chip.getAttribute('aria-pressed')==='true'?'':chip.dataset.value;
  $('hiring').checked=true;
  field.dispatchEvent(new Event('input'));
};
function updateSpecialties(){
  const field=$('specialty'),selected=field.value,department=$('department').value;
  const names=new Set(catalog.flatMap(company=>company.jobs)
    .filter(job=>!department||job.department===department).map(job=>job.specialty).filter(Boolean));
  field.replaceChildren(new Option('All specialties',''));
  for(const name of [...names].sort())field.add(new Option(name,name));
  if(names.has(selected))field.value=selected;
}
function writeFilters(){
  const url=new URL(location.href);
  for(const id of filterIds){
    const value=id==='hiring'?($('hiring').checked?'1':'0'):$(id).value;
    if(value||id==='city')url.searchParams.set(id,value);else url.searchParams.delete(id);
  }
  if(view==='map')url.searchParams.delete('view');else url.searchParams.set('view',view);
  history.replaceState(null,'',url);
}
let searchTimer;
for(const id of filterIds)$(id).oninput=()=>{
  clearTimeout(searchTimer);
  if(id==='department')updateSpecialties();
  if(id==='search')searchTimer=setTimeout(()=>{render();writeFilters()},140);
  else{render();writeFilters()}
};
function openCompany(c){
  profileTrigger=selectionTrigger;
  clearSelection();
  const url=new URL(location.href);url.searchParams.set('company',c.id);history.pushState(null,'',url);
  showProfile(c);
}
$('detail').addEventListener('close',()=>{
  const url=new URL(location.href);url.searchParams.delete('company');history.replaceState(null,'',url);
  restoreCompanyFocus(profileTrigger);
  profileTrigger=undefined;
});
window.addEventListener('popstate',()=>{
  const c=catalog.find(row=>row.id===new URLSearchParams(location.search).get('company'));
  if(c)showProfile(c);else if($('detail').open)$('detail').close();
});
async function initialise(){
  const params=new URLSearchParams(location.search);
  catalog=(await get('/discover/catalog')).filter(c=>c.coordinates?inRegion(c.coordinates):c.city==='Bengaluru');
  lastFilter=null;
  for(const id of ['city','sector']){
    const values=[...new Set(catalog.map(c=>c[id]).filter(Boolean))].sort();
    for(const v of values)$(id).add(new Option(v,v));
  }
  const types=new Set(catalog.flatMap(c=>c.jobs.map(j=>j.employment_type)).filter(Boolean));
  for(const type of [...types].sort())$('employment').add(new Option(type,type));
  const departments=new Set(catalog.flatMap(c=>c.jobs.map(j=>j.department)).filter(Boolean));
  for(const department of [...departments].sort())$('department').add(new Option(department,department));
  for(const id of filterIds){
    if(id==='hiring')$('hiring').checked=params.get(id)!=='0';
    else if(id==='specialty')continue;
    else if(params.has(id))$(id).value=params.get(id);
  }
  updateSpecialties();
  if(params.has('specialty'))$('specialty').value=[...$('specialty').options].some(option=>option.value===params.get('specialty'))?params.get('specialty'):'';
  const checked=Math.max(...catalog.map(c=>Date.parse(c.checkedAt)||0));
  if(checked){
    const date=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(checked));
    $('catalogChecked').textContent='Latest source check · '+date+' IST';
    $('catalogChecked').hidden=false;
  }
  $('city').value='';
  document.querySelector('.quickFilters').hidden=false;
  changeView(['list','news'].includes(params.get('view'))?params.get('view'):'map');
  const deep=catalog.find(c=>c.id===params.get('company'));
  if(deep)showProfile(deep);
}
initialise().catch(()=>{
  $('count').textContent='Could not load companies';
  element('p','Could not load companies.',$('rows'));
  element('button','Reload',$('rows')).onclick=()=>location.reload();
});
