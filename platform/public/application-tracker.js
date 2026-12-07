import {element,get,link} from './ui.js';

const endpoint='/api/applications';
const statuses=['Applied','Interviewing','Offer','Rejected','Withdrawn'];

async function update(method,path,body){
  const response=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok)throw Object.assign(Error('Application update failed'),{status:response.status});
}

export function markApplicationControl(company,job,parent){
  const action=element('div','',parent);
  const button=element('button','Mark as applied',action);
  button.type='button';
  button.setAttribute('aria-label','Mark as applied to '+job.title);
  let saved=false;
  function tracked(){
    saved=true;
    const jump=link('View in Applications','/account#applications',action);
    jump.setAttribute('aria-label','View '+job.title+' in Applications');
    button.remove();
  }
  button.onclick=async()=>{
    if(saved||button.disabled)return;
    button.disabled=true;
    const message=action.querySelector('output')||element('output','',action);
    message.replaceChildren();
    button.textContent='Saving…';
    try{
      await update('POST',endpoint,{companyId:company.id,jobUrl:job.url});
      if(!saved)tracked();
      message.textContent='Application recorded.';
    }catch(error){
      if(error.status===401){
        link('Sign in with Google to track this application','/auth/google?company='+encodeURIComponent(company.id),message);
      }else{
        message.textContent=error.status===404?'This opening is no longer in the catalogue.':'Could not save your application. Try again.';
      }
    }finally{
      button.textContent='Mark as applied';button.disabled=false;
    }
  };
  return {url:job.url,showTracked(){if(!saved)tracked()}};
}

export async function restoreTrackedControls(companyId,controls){
  if(!controls.length)return;
  try{
    const applications=await get(endpoint+'?company='+encodeURIComponent(companyId));
    const tracked=new Set(applications.map(row=>row.url));
    for(const control of controls)if(tracked.has(control.url))control.showTracked();
  }catch{/* Guests can still browse and sign in when they choose to track a role. */}
}

function dateLabel(value){
  const date=new Date(value);
  return value&&Number.isFinite(date.getTime())?date.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'';
}
function applicationRow(record,parent){
  const article=element('article','',parent);
  const heading=element('h3','',article);
  if(!link(record.title,record.url,heading))heading.textContent=record.title;
  const applied=dateLabel(record.appliedAt);
  element('p',[record.company,applied&&'Applied '+applied].filter(Boolean).join(' · '),article);
  element('p','Listing check · '+(record.listing||'Unavailable'),article).className='hint';
  const label=element('label','Your application status',article);
  const select=element('select','',label);
  select.setAttribute('aria-label','Your application status for '+record.title+' at '+record.company);
  for(const status of statuses)select.add(new Option(status,status));
  select.value=record.status;
  const feedback=element('output','',article);
  select.onchange=async()=>{
    const choice=select.value;
    select.disabled=true;feedback.textContent='Saving…';
    try{
      await update('PATCH',endpoint+'/'+encodeURIComponent(record.id),{status:choice});
      record.status=choice;
      feedback.textContent='Status saved.';
    }catch(error){
      select.value=record.status;
      feedback.replaceChildren();
      if(error.status===401)link('Sign in to save your status','/auth/google',feedback);
      else feedback.textContent='Could not save this change. Try again.';
    }finally{select.disabled=false}
  };
  if(record.news?.length){
    const news=element('details','',article);
    element('summary','Company news',news);
    const headlines=element('ul','',news);
    for(const item of record.news)link(item.title,item.url,element('li','',headlines));
  }
}
const log=document.getElementById('applicationLog');
async function loadApplications(){
  log.textContent='Loading applications…';
  try{
    const rows=await get(endpoint);
    log.replaceChildren();
    if(!rows.length){log.textContent='Use “Mark as applied” on an opening after you submit it to the employer.';return}
    for(const record of rows)applicationRow(record,log);
  }catch(error){
    log.replaceChildren();
    if(error.status===401)link('Sign in with Google to see your applications','/auth/google',log);
    else{
      element('span','Your applications could not load. ',log);
      element('button','Retry',log).onclick=loadApplications;
    }
  }
}
if(log)loadApplications();
