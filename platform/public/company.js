import {markApplicationControl,restoreTrackedControls} from './application-tracker.js';
import {element,link,get,icon} from './ui.js';
import {companyMark} from './company-mark.js';
import {appendRoleDetails} from './role-details.js';
import {outreachComposer} from './outreach-composer.js';

function section(label,iconName,box){
  const panel=element('section','',box);panel.id='section-'+iconName;
  panel.className='profileSection';
  panel.setAttribute('role','tabpanel');
  panel.setAttribute('aria-labelledby','tab-'+iconName);
  panel.tabIndex=0;
  const heading=element('h3',label,panel);
  heading.prepend(icon(iconName));
  return panel;
}

function introduction(company,name,role,proof){
  const greeting='Hi '+((company.founderVerified!==false&&company.founder?.split(' ')[0])||company.name+' team')+',';
  const interest=role?'I’m interested in '+role+' opportunities at '+company.name+'.':'I’m interested in learning more about opportunities at '+company.name+'.';
  return [greeting,interest,proof,'Would you be open to a short conversation?',name].filter(Boolean).join('\n\n');
}

async function loadMatch(company,body,onEvidence){
  const resumes=await get('/api/resumes');
  body.replaceChildren();
  if(!resumes.length){
    const profileMatches=await get('/api/founder-matches');
    const m=profileMatches.find(item=>item.slug===company.id);
    if(m){
      const terms=[...new Set([...m.evidence,...(m.profileFacts||[]),...m.preferences])];
      element('p','Your saved profile matches '+m.title+' through '+terms.join(', ')+'.',body);
      const add=element('button','Use profile match in my draft',body);
      add.onclick=()=>onEvidence(m.kind==='Open role'?m.title:'','I’m interested in '+terms.slice(0,3).join(', ')+'.');
    }
    link('Edit your profile or add a résumé ↗','/account?company='+encodeURIComponent(company.id),body);
    return;
  }
  const label=element('label','Résumé',body);
  const select=element('select','',label);
  for(const resume of resumes)select.add(new Option(resume.filename,resume.id));
  try{const preferred=localStorage.getItem('ciudad-matching-resume');if(resumes.some(row=>row.id===preferred))select.value=preferred;}catch{}
  const results=element('div','',body);
  async function refresh(){
    const selected=select.value;
    results.textContent='Comparing résumé…';
    try{
      const result=await get('/api/resumes/'+encodeURIComponent(selected)+'/explorer-match/'+encodeURIComponent(company.id));
      if(selected!==select.value)return;
      results.replaceChildren();
      const isRole=result.kind==='role';
      if(!isRole)element('p','Compared with this company’s focus. No current opening is listed.',results);
      for(const match of result.matches){
        const row=element('details','',results);
        const heading=element('summary',match.title,row);
        element('span',match.evidence.length+' shared terms',heading);
        row.open=result.matches[0]===match;
        if(match.evidence.length){
          element('p',match.evidence.join(' · '),row);
          if(match.excerpt){
            element('blockquote',match.excerpt,row);
            const use=element('button','Use this evidence in my draft',row);
            use.onclick=()=>onEvidence(isRole?match.title:'',match.excerpt);
          }
        }else element('p','No shared terms found in this résumé.',row);
      }
    }catch{results.textContent='The comparison could not load. ';element('button','Retry',results).onclick=refresh}
  }
  select.onchange=refresh;
  await refresh();
}

async function enableTracker(draft,tracker,subject,onName){
  const beforeLoad=draft.value;
  const session=await get('/api/outreach/context?subject='+encodeURIComponent(subject));
  const existing=session.draft;
  const untouched=draft.value===beforeLoad;
  onName(session.name);
  const id=existing?.id||session.suggestedId;
  if(existing&&untouched)draft.value=existing.body;
  const label=element('label','Outreach status',actions);
  const status=element('select','',label);
  for(const [value,title] of [['draft','Draft'],['test_sent','Test sent'],['sent','Sent'],['replied','Replied'],['follow_up','Follow up']])status.add(new Option(title,value));
  status.value=existing?.status||'draft';
  const save=element('button','Save outreach',actions);
  const feedback=element('output','',actions);
  save.onclick=async()=>{
    save.disabled=true;
    try{
      const response=await fetch('/api/outreach/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({subject,body:draft.value,status:status.value})});
      feedback.textContent=response.ok?'Saved to your workspace.':'Could not save the draft.';
    }catch{feedback.textContent='Could not save the draft.'}finally{save.disabled=false}
  };
  const localInbox=!session.email&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  if(session.email||localInbox){
    let inbox;
    if(localInbox){
      inbox=element('input','',element('label','Your test email address',actions));
      inbox.type='email';inbox.required=true;
    }
    const test=element('button','Open test email to myself',actions);
    test.onclick=()=>{if(inbox&&!inbox.reportValidity())return;location.href='mailto:'+encodeURIComponent(session.email||inbox.value.trim())+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(draft.value)};
  }
}

export function showProfile(c,initialTab){
  const dialog=document.getElementById('detail');
  const box=document.getElementById('profile');
  box.replaceChildren();
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  const header=element('header','',box);
  header.className='companyHeader';
  const identity=element('div','',header);
  identity.className='profileIdentity';
  companyMark(c,'companyBadge',identity);
  const title=element('div','',identity);
  element('small',[c.city,c.sector].filter(Boolean).join(' · '),title);
  element('h2',c.name,title).id='companyName';
  if(c.summary)element('p',c.summary,header).className='companySummary';
  const links=element('div','',header);
  links.className='companyLinks';
  if(c.precision)element('span',c.precision,links);
  link('Website ↗',c.website,links);

  const jump=element('div','',box);
  jump.className='profileJump';
  jump.setAttribute('role','tablist');
  jump.setAttribute('aria-label','Company profile sections');
  const tabs=[];
  function activate(tab){
    for(const item of tabs){
      const selected=item===tab;
      item.setAttribute('aria-selected',String(selected));
      item.tabIndex=selected?0:-1;
      box.querySelector('#'+item.getAttribute('aria-controls')).hidden=!selected;
    }
  }
  for(const [name,id] of [['Roles','briefcase-business'],['Résumé match','scan-text'],['Outreach','send']]){
    const tab=element('button',name,jump);
    tab.prepend(icon(id));
    tab.id='tab-'+id;
    tab.setAttribute('role','tab');
    tab.setAttribute('aria-controls','section-'+id);
    tab.onclick=()=>activate(tab);
    tabs.push(tab);
  }
  jump.onkeydown=event=>{
    const i=tabs.indexOf(document.activeElement);
    const next={Home:0,End:tabs.length-1,ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length}[event.key];
    if(i<0||next===undefined)return;
    event.preventDefault();activate(tabs[next]);tabs[next].focus();
  };
  const hiring=section(c.jobs.length?'Open roles ('+c.jobs.length+')':'Open roles','briefcase-business',box);
  const applicationControls=[];
  const departments=new Map();
  for(const job of c.jobs){
    const department=job.department||'Other';
    if(!departments.has(department))departments.set(department,[]);
    departments.get(department).push(job);
  }
  for(const [department,jobs] of departments){
    const group=element('details','',hiring);
    group.className='departmentRoles';
    group.open=departments.size===1||hiring.querySelector('.departmentRoles[open]')===null;
    element('summary',department+' · '+jobs.length+(jobs.length===1?' role':' roles'),group);
    const groups=new Map();
    for(const job of jobs){
      const level=job.level||'Level not specified';
      if(!groups.has(level))groups.set(level,[]);
      groups.get(level).push(job);
    }
    for(const [level,roles] of groups){
      element('h4',level,group);
      for(const job of roles){
        const row=element('div','',group);row.className='roleRow';
        link(job.title+' ↗',job.url,row);
        appendRoleDetails(row,job,{showLocation:true});
        const tailor=link('Tailor résumé','/account?company='+encodeURIComponent(c.id)+'&role='+encodeURIComponent(job.url)+'#tailor',row);
        if(tailor)tailor.className='tailorLink';
        applicationControls.push(markApplicationControl(c,job,row));
      }
    }
  }
  restoreTrackedControls(c.id,applicationControls);
  if(!c.jobs.length)element('p',c.feedState==='unavailable'?'The job feed is temporarily unavailable.':'No confirmed openings in the connected feeds.',hiring);
  if(c.careers)link('Visit careers page ↗',c.careers,hiring).className='careersLink';
  if(c.checkedAt)element('p','Checked '+new Date(c.checkedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}),hiring).className='meta';

  const match=section('Your résumé match','scan-text',box);
  const evidence=element('div','Loading résumé…',match);
  const outreach=section('Founder outreach','send',box);
  element('strong',c.founder&&c.founderVerified!==false?[c.founder,c.role].filter(Boolean).join(' · '):'Founder identity pending verification',outreach);
  if(c.background){
    const about=element('details','',outreach);
    element('summary','Founder background',about);
    element('p',c.background,about);
  }
  let displayName='';
  const {draft,roleInput,tracker}=outreachComposer(c,outreach,introduction(c,displayName));
  const sources=element('details','',box);element('summary','Sources and contact provenance',sources);
  for(const source of c.sources||[])link(source.label,source.url,element('p','',sources));
  activate(initialTab==='outreach'?tabs[2]:tabs[0]);
  loadMatch(c,evidence,(role,proof)=>{
    if(role)roleInput.value=role;
    // Preserve edits the user has already made.
    const original=introduction(c,displayName);
    if(draft.value===original)draft.value=introduction(c,displayName,role,proof);
    else if(!draft.value.includes(proof))draft.value+='\n\n'+proof;
    activate(tabs[2]);draft.focus();
  }).catch(error=>{
    evidence.replaceChildren();
    if(error.status===401)link('Sign in with Google to match your résumé','/auth/google?company='+encodeURIComponent(c.id),evidence);
    else element('p','Unable to load résumés.',evidence);
  });
  enableTracker(draft,tracker,'Introduction to '+((c.founderVerified!==false&&c.founder)||'team')+' · '+c.name,name=>{
    if(draft.value===introduction(c,''))draft.value=introduction(c,name);
    displayName=name;
  }).catch(error=>{
    if(error.status===401)link('Sign in to save outreach','/auth/google?company='+encodeURIComponent(c.id),tracker);
    else element('p','Saved outreach could not be loaded.',tracker);
  });
}
