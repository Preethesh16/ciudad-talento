import {markApplicationControl,restoreTrackedControls} from './application-tracker.js';
import {element,link,get,icon} from './ui.js';
import {companyMark} from './company-mark.js';
import {appendRoleDetails} from './role-details.js';

function section(label,iconName,box){
  const panel=element('section','',box);panel.id='section-'+iconName;
  panel.className='profileSection';
  const heading=element('h3',label,panel);
  heading.prepend(icon(iconName));
  return panel;
}

function introduction(company,name,role,proof){
  const greeting='Hi '+((company.founderVerified!==false&&company.founder?.split(' ')[0])||company.name+' team')+',';
  const interest=role?'I saw the '+role+' opening at '+company.name+'.':'I’m interested in '+company.name+'’s work in '+company.sector+'.';
  return [greeting,interest,proof||'[Add one relevant project and your contribution.]',
    'Would you be open to a short conversation?',name||'[Your name]'].join('\n\n');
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

async function enableTracker(draft,actions,subject,onName){
  const session=await get('/api/outreach/context?subject='+encodeURIComponent(subject));
  const existing=session.draft;
  onName(session.name);
  const id=existing?.id||session.suggestedId;
  if(existing)draft.value=existing.body;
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
  if(session.email){
    const test=element('button','Open test email to myself',actions);
    test.onclick=()=>{location.href='mailto:'+encodeURIComponent(session.email)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(draft.value)};
  }
}

export function showProfile(c){
  const dialog=document.getElementById('detail');
  const box=document.getElementById('profile');
  box.replaceChildren();
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  element('small',c.city+' / '+c.sector,box);
  const identity=element('div','',box);
  identity.className='profileIdentity';
  companyMark(c,'companyBadge',identity);
  element('h2',c.name,identity).id='companyName';
  element('p',c.summary,box).className='companySummary';
  element('p',c.precision,box).className='meta';
  link('Company website ↗',c.website,box);

  const jump=element('nav','',box);
  jump.className='profileJump';jump.setAttribute('aria-label','Company profile sections');
  for(const [name,id] of [['Roles','briefcase-business'],['Résumé match','scan-text'],['Outreach','send']]){
    const nav=element('button',name,jump);
    nav.prepend(icon(id));
    nav.onclick=()=>document.getElementById('section-'+id).scrollIntoView({block:'start'});
  }
  const hiring=section('Hiring','briefcase-business',box);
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
  if(c.careers)link('Employer careers page ↗',c.careers,hiring);
  if(c.checkedAt)element('p','Checked '+new Date(c.checkedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}),hiring).className='meta';

  const match=section('Your résumé match','scan-text',box);
  const evidence=element('div','Loading résumé…',match);
  const outreach=section('Founder outreach','send',box);
  element('strong',c.founder&&c.founderVerified!==false?[c.founder,c.role].filter(Boolean).join(' · '):'Founder identity pending verification',outreach);
  if(c.background)element('p',c.background,outreach);
  element('p',c.email?c.emailLabel+' · '+c.email:'No published professional email on file.',outreach);
  const toneLabel=element('label','Email template',outreach);
  const tone=element('select','',toneLabel);
  tone.add(new Option('Short introduction','intro'));
  tone.add(new Option('Ask about the role','role'));
  tone.add(new Option('Ask about the team','team'));
  tone.setAttribute('aria-label','Email template');
  const draft=element('textarea','',outreach);
  draft.maxLength=12000;
  draft.setAttribute('aria-label','Editable introduction');
  let displayName='';
  draft.value=introduction(c,displayName);
  let closing='Would you be open to a short conversation?';
  tone.onchange=()=>{
    const choices={intro:'Would you be open to a short conversation?',role:'What would you look for in someone joining this role?',team:'What is the most important problem your team is working on right now?'};
    const next=choices[tone.value];
    if(draft.value.includes(closing))draft.value=draft.value.replace(closing,next);
    else draft.setRangeText('\n'+next,draft.selectionEnd,draft.selectionEnd,'end');
    closing=next;
  };
  const actions=element('div','',outreach);actions.className='draftActions';
  const copy=element('button','Copy draft',actions);
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(draft.value);copy.textContent='Copied'}catch{draft.select();copy.textContent='Select and copy draft'}};
  const sources=element('details','',box);element('summary','Sources and contact provenance',sources);
  for(const source of c.sources||[])link(source.label,source.url,element('p','',sources));
  loadMatch(c,evidence,(role,proof)=>{
    const placeholder='[Add one relevant project and your contribution.]';
    // Preserve edits the user has already made.
    const original=introduction(c,displayName);
    if(draft.value===original)draft.value=introduction(c,displayName,role,proof);
    else if(draft.value.includes(placeholder))draft.value=draft.value.replace(placeholder,()=>proof);
    else if(!draft.value.includes(proof))draft.value+='\n\n'+proof;
    draft.focus();
  }).catch(error=>{
    evidence.replaceChildren();
    if(error.status===401)link('Sign in with Google to match your résumé','/auth/google?company='+encodeURIComponent(c.id),evidence);
    else element('p','Unable to load résumés.',evidence);
  });
  enableTracker(draft,actions,'Introduction to '+((c.founderVerified!==false&&c.founder)||'team')+' · '+c.name,name=>{
    if(draft.value===introduction(c,''))draft.value=introduction(c,name);
    displayName=name;
  }).catch(error=>{
    if(error.status===401)link('Sign in to save outreach','/auth/google?company='+encodeURIComponent(c.id),actions);
    else element('p','Saved outreach could not be loaded.',actions);
  });
}
