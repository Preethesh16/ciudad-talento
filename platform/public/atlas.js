import {setupChat} from './atlas-chat.js';
import {inRegion,restrictMap,bounds as cityBounds} from './region.js';
import {setupMapStyle} from './map-style.js';
import {element,link,get} from './ui.js';
import {showProfile} from './company.js';
const $=id=>document.getElementById(id);
let userPoint=null;
let lastFilter=null,results=[];
let catalog=[],view='map',newsLoaded=false,newsRequest=null,stories=[];
setupChat(()=>catalog);
const map=L.map('map',{zoomControl:false,maxZoom:19,maxBoundsViscosity:1}).setView([12.97,77.60],11);
restrictMap(map);
setupMapStyle(map);
L.control.zoom({position:'bottomright'}).addTo(map);
document.getElementById('extent').onclick=()=>map.fitBounds(cityBounds,{padding:[12,12]});
const markers=L.markerClusterGroup({
  showCoverageOnHover:false,
  maxClusterRadius:48,
  iconCreateFunction:cluster=>{
    const count=cluster.getChildCount();
    const label=element('span',String(count));
    label.setAttribute('aria-label',count+' companies. Zoom in');
    return L.divIcon({html:label,className:'companyCluster',iconSize:[35,35]});
  }
}).addTo(map);
function changeView(next){
  view=next;document.body.dataset.mode=view;
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
  $('explore').hidden=$('filters').hidden=view==='news';$('news').hidden=view!=='news';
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
    const preview=$('previewLinks');preview.replaceChildren();
    for(const story of stories.slice(0,2)){link(story.title,story.url,element('p','',preview))}
    $('newsPreview').hidden=!stories.length;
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
$('allNews').onclick=()=>{changeView('news');writeFilters()};$('topic').onchange=renderNews;$('publisher').onchange=renderNews;$('newsSearch').oninput=renderNews;
function filteredCompanies(){
  const q=$('search').value.trim().toLowerCase();
  const hiring=$('hiring').checked,city=$('city').value,sector=$('sector').value;
  const type=hiring?$('employment').value:'',days=hiring?Number($('posted').value):0;
  const key=JSON.stringify([q,hiring,city,sector,type,days]);
  if(key===lastFilter)return results;
  const oldest=Date.now()-days*86400000;
  const found=[];
  for(const company of catalog){
    if((city&&company.city!==city)||(sector&&company.sector!==sector))continue;
    const jobs=type||days?company.jobs.filter(job=>(!type||job.employment_type===type)&&(!days||Date.parse(job.published_at)>=oldest)):company.jobs;
    if(hiring&&!jobs.length)continue;
    if(q){
      const fields=[company.name,company.founder,company.city,company.sector,company.summary,company.precision,...(company.tags||[]),...jobs.map(job=>job.title)];
      if(!fields.join(' ').toLowerCase().includes(q))continue;
    }
    found.push(jobs===company.jobs?company:{...company,jobs});
  }
  lastFilter=key;results=found;
  return results;
}

function renderCard(c,parent){
  const card=element('button','',parent);card.className='card';
  const head=element('div','',card);head.className='cardHead';
  element('strong',c.name,head);element('i','↗',head);
  element('span',c.city+' · '+c.sector,card);
  if(userPoint&&c.coordinates&&!c.precision.includes('city reference'))element('span','≈ '+(map.distance(userPoint,c.coordinates)/1000).toFixed(1)+' km straight-line',card);
  if(view==='list')element('p',c.summary,card);
  if(c.jobs.length)element('span',c.jobs.length+(c.jobs.length===1?' open role':' open roles'),card).className='hiringCount';
  card.onclick=()=>openCompany(c);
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
  $('resultsToggle').setAttribute('aria-expanded','true');
  element('p','No companies match these filters.',rows);
  const reset=element('button','Clear filters',rows);
  reset.onclick=()=>{for(const id of filterIds){if(id==='hiring')$(id).checked=false;else $(id).value=''}render();writeFilters()};
}

// Leaflet asks for a label only when the marker is visible outside a cluster.
const CompanyIcon=L.DivIcon.extend({
  createIcon(previous){
    const c=this.options.company;
    if(!this.options.html){
      const badge=element('span','');badge.className='pinLabel';
      if(c.precision.includes('city reference'))badge.classList.add('cityPin');
      const glyph=element('img','',badge);glyph.alt='';glyph.src='/pixel-icons/building-2.svg';
      element('strong',c.name,badge);
      if(c.jobs.length)element('b',String(c.jobs.length),badge);
      this.options.html=badge;
    }
    return L.DivIcon.prototype.createIcon.call(this,previous);
  }
});
const companyIcon=c=>new CompanyIcon({className:'atlasPin',company:c,iconSize:null,iconAnchor:[12,29]});
const activePins=new Map();
let mapResults,popup,popupCompany;
markers.on('click',event=>{
  const pin=event.layer,c=pin.company;
  if(!c)return;
  if(popup?.isOpen()&&popupCompany===c.id){popup.remove();return}
  const preview=element('div','');preview.className='pinPreview';
  element('strong',c.name,preview);element('p',c.sector+' · '+c.city,preview);element('p',c.precision,preview);
  const open=element('button','Company profile ↗',preview);
  open.onclick=()=>{map.closePopup();openCompany(pin.company)};
  popupCompany=c.id;
  popup=L.popup({maxWidth:235,autoPanPaddingTopLeft:[18,160],autoPanPaddingBottomRight:[20,85]})
    .setLatLng(pin.getLatLng()).setContent(preview).openOn(map);
});
function renderMap(found){
  if(mapResults===found)return;
  const additions=[],removals=[],visible=new Set(),bounds=[];
  for(const c of found){
    if(!c.coordinates)continue;
    bounds.push(c.coordinates);visible.add(c.id);
    let pin=activePins.get(c.id);
    if(!pin){
      pin=L.marker(c.coordinates,{title:c.name+' · '+c.precision,alt:'Open '+c.name,icon:companyIcon(c)});
      activePins.set(c.id,pin);additions.push(pin);
    }else if(pin.company.jobs.length!==c.jobs.length)pin.setIcon(companyIcon(c));
    pin.company=c;
  }
  for(const [id,pin] of activePins)if(!visible.has(id)){removals.push(pin);activePins.delete(id)}
  if(popup?.isOpen()&&!visible.has(popupCompany))popup.remove();
  if(removals.length)markers.removeLayers(removals);
  if(additions.length)markers.addLayers(additions);
  mapResults=found;
  if(!bounds.length)return;
  if(found.length>100&&!$('search').value.trim()&&!$('hiring').checked&&!$('sector').value)map.setView([12.962,77.608],13);
  else map.fitBounds(bounds,{paddingTopLeft:[45,innerWidth<761?180:70],paddingBottomRight:[innerWidth<700?134:190,innerWidth<700?105:110],maxZoom:13});
}
function render(){
  const found=filteredCompanies();
  $('jobFilters').hidden=view==='news'||!$('hiring').checked;
  if(found!==cardResults){
    $('count').textContent=found.length+' '+(found.length===1?'company':'companies');
    const roles=found.reduce((sum,c)=>sum+c.jobs.length,0);
    $('roleCount').textContent=roles+' open '+(roles===1?'role':'roles');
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
  const open=$('resultsToggle').getAttribute('aria-expanded')!=='true';
  $('resultsToggle').setAttribute('aria-expanded',String(open));
};
if(matchMedia('(max-width:760px)').matches){$('newsPreview').querySelector('details').open=false;$('resultsToggle').setAttribute('aria-expanded','false');}
const filterIds=['search','sector','city','hiring','employment','posted'];
function writeFilters(){
  const url=new URL(location.href);
  for(const id of filterIds){
    const value=id==='hiring'?($('hiring').checked?'1':''):$(id).value;
    if(value||id==='city')url.searchParams.set(id,value);else url.searchParams.delete(id);
  }
  if(view==='map')url.searchParams.delete('view');else url.searchParams.set('view',view);
  history.replaceState(null,'',url);
}
let searchTimer;
for(const id of filterIds)$(id).oninput=()=>{
  clearTimeout(searchTimer);
  if(id==='search')searchTimer=setTimeout(()=>{render();writeFilters()},140);
  else{render();writeFilters()}
};
function openCompany(c){
  const url=new URL(location.href);url.searchParams.set('company',c.id);history.pushState(null,'',url);
  showProfile(c);
}
$('detail').addEventListener('close',()=>{
  const url=new URL(location.href);url.searchParams.delete('company');history.replaceState(null,'',url);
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
  for(const id of filterIds){
    if(id==='hiring')$('hiring').checked=params.get(id)==='1';
    else if(params.has(id))$(id).value=params.get(id);
  }
  $('city').value='';
  changeView(['list','news'].includes(params.get('view'))?params.get('view'):'map');
  showNews();
  const deep=catalog.find(c=>c.id===params.get('company'));
  if(deep)showProfile(deep);
}
initialise().catch(()=>{
  $('count').textContent='Could not load companies';
  element('button','Reload',$('rows')).onclick=()=>location.reload();
});
