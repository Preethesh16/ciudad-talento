import {element,link} from './ui.js';

const ignored=new Set('a an and any are as at available bangalore bengaluru by can companies company do does find for from give has have hiring i in is job jobs list me of open opening openings opportunities please position positions role roles search show startup startups tell the there to want what which with work you'.split(' '));
const words=s=>s.toLowerCase().match(/[\p{L}\p{N}+#.]+/gu)||[];
const profile=c=>({label:c.name+' · profile and outreach',url:'/?company='+encodeURIComponent(c.id)});

export function chatAnswer(question,catalog,previous={}){
  const q=question.toLowerCase().trim().replace(/[?!.]+$/,'');
  if(/^(more|next|show more|next page)$/.test(q)){
    if(!previous.results)return {text:'Ask for a role or company first.'};
    const start=previous.start+4;
    if(start>=previous.results.length)return {text:'You’ve reached the end of these results.',state:previous};
    return page(previous.results,start,previous.label);
  }
  const named=catalog.filter(c=>q.includes(c.name.toLowerCase())).sort((a,b)=>b.name.length-a.name.length)[0];
  const company=named||previous.company;
  if(/\b(founders?|founded|email|contact|outreach|draft)\b/.test(q)&&company){
    const known=company.founder&&company.founderVerified!==false;
    const person=known?[company.founder,company.role].filter(Boolean).join(' · '):'Founder identity unconfirmed';
    const email=company.email?[company.emailLabel,company.email].filter(Boolean).join(' · '):'No published work email on file.';
    return {text:[company.name,person,email,'Open the profile to review sources and edit an introduction.'].join('\n'),links:[profile(company)],state:{company}};
  }
  if(/\b(resume|cv|latex|my profile|my matches|tracker)\b/.test(q.normalize('NFD').replace(/\p{M}/gu,''))){
    return {text:'Your private workspace lets you compare a résumé with current roles, review founder matches, tailor a version and track outreach.',links:[{label:'Open your workspace',url:'/account'}]};
  }
  if(named&&!/\b(jobs?|roles?|openings?|hiring|positions?)\b/.test(q)){
    return {text:named.name+' · '+named.summary,links:[profile(named)],state:{company:named}};
  }
  if(/\b(founders?|founded|email|contact|outreach|draft)\b/.test(q))return {text:'Which company should I look up? Include its name so I can check its founder and published contact details.'};
  if(!catalog.length)return {text:'The catalogue is still loading. Try again in a moment.'};
  const followup=!named&&company&&/\b(they|there|their|them|that company)\b/.test(q);
  const scope=named||(followup?company:null);
  const terms=[...new Set(words(scope?q.replace(scope.name.toLowerCase(),''):q).filter(w=>!ignored.has(w)&&!['they','their','them','that','many','how','all','currently','who'].includes(w)))];
  const results=[];
  for(const c of scope?[scope]:catalog){
    for(const j of c.jobs){
      const title=j.title.toLowerCase(),body=[title,j.description,j.location,c.name,c.sector,...(c.tags||[])].join(' ').toLowerCase();
      if(terms.every(t=>body.includes(t)))results.push({label:j.title+' · '+c.name,url:j.url,score:terms.filter(t=>title.includes(t)).length});
    }
  }
  results.sort((a,b)=>b.score-a.score||a.label.localeCompare(b.label));
  if(!results.length){
    const companies=scope?[scope]:catalog.filter(c=>terms.length&&terms.every(t=>[c.name,c.sector,...(c.tags||[])].join(' ').toLowerCase().includes(t))).slice(0,4);
    return {text:'I couldn’t find a matching open role in the catalogue.'+(companies.length?' These company profiles may help.':' Try a job title, skill or company name.'),links:companies.map(profile),state:{company:scope}};
  }
  const answer=page(results,0,'matching open '+(results.length===1?'role':'roles'));
  answer.state.company=scope;
  return answer;
}
function page(results,start,label){
  return {text:results.length+' '+label+'. Showing '+(start+1)+'–'+Math.min(start+4,results.length)+'.',links:results.slice(start,start+4),state:{results,start,label}};
}
export function setupChat(getCatalog){
  const dialog=document.querySelector('#atlasChat'),log=document.querySelector('#chatLog'),input=document.querySelector('#chatInput');
  let state={};
  function ask(message){
    if(!message.trim())return;
    element('p',message,log).className='chatQuestion';
    const answer=chatAnswer(message,getCatalog(),state);
    state={...answer.state,company:answer.state?.company??(answer.state?.results===state.results?state.company:null)};
    const reply=element('div','',log);reply.className='chatReply';
    element('p',answer.text,reply);
    for(const item of answer.links||[])link(item.label,item.url,reply);
    if(state.results&&state.start+4<state.results.length){const more=element('button','Show more',reply);more.onclick=()=>{more.disabled=true;ask('Show more')}}
    log.scrollTop=log.scrollHeight;input.value='';input.focus();
  }
  document.querySelector('#openChat').onclick=()=>{dialog.showModal();input.focus()};
  document.querySelector('#chatForm').onsubmit=e=>{e.preventDefault();ask(input.value)};
  for(const btn of dialog.querySelectorAll('[data-prompt]'))btn.onclick=()=>ask(btn.textContent);
}
