import {element,get,link} from './ui.js';

async function post(url,body){
  const isFile=body instanceof FormData;
  const response=await fetch(url,{
    method:'POST',headers:isFile?{}:{'Content-Type':'application/json'},
    body:isFile?body:JSON.stringify(body)
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Please try again.');
  return result;
}

export function outreachComposer(company,panel,initialBody){
  const form=element('div','',panel);
  form.className='outreachComposer';
  function field(tag,title){
    return element(tag,'',element('label',title,form));
  }
  const roleInput=field('input','Role');
  const roles=element('datalist','',form);
  roles.id='outreachRoleOptions';
  for(const title of new Set(company.jobs.map(job=>job.title)))roles.append(new Option(title));
  roleInput.setAttribute('list',roles.id);
  roleInput.maxLength=180;
  roleInput.placeholder='Choose an opening or enter a role';
  roleInput.autocomplete='off';

  const resume=field('select','Résumé');
  resume.add(new Option('Continue without a résumé',''));
  const fileRow=element('div','',form);
  fileRow.className='outreachTools';
  const file=element('input','',fileRow);
  file.type='file';file.accept='.pdf,.txt';file.hidden=true;
  const upload=element('button','Upload PDF or TXT',fileRow);
  upload.onclick=()=>file.click();
  const suggest=element('button','AI suggest role & draft',fileRow);
  const status=element('output','',form);
  status.setAttribute('aria-live','polite');
  const recipient=field('input','To · optional for a draft');
  recipient.type='email';recipient.value=company.email||'';
  recipient.placeholder='Add a work email here or in Gmail';
  if(company.emailLabel&&company.email){
    const provenance=element('small',company.emailLabel,form);provenance.id='outreachContactSource';
    recipient.setAttribute('aria-describedby',provenance.id);
  }
  const subject=field('input','Subject');
  subject.value='Introduction to '+company.name;
  subject.maxLength=200;subject.required=true;
  const draft=field('textarea','Message');
  draft.rows=8;draft.maxLength=12000;draft.required=true;draft.value=initialBody;
  const actions=element('div','',form);
  actions.className='outreachTools';
  const gmail=element('button','Create Gmail draft',actions);
  gmail.className='outreachPrimary';
  const copy=element('button','Copy message',actions);
  const delivery=element('output','',form);
  delivery.setAttribute('aria-live','polite');
  let connected=false,configured=false;
  function addResume(row){
    if(![...resume.options].some(item=>item.value===row.id))resume.add(new Option(row.filename,row.id));
  }
  get('/api/resumes').then(rows=>{
    rows.forEach(addResume);
    try{
      const preferred=localStorage.getItem('ciudad-matching-resume');
      if(!resume.value&&rows.some(row=>row.id===preferred))resume.value=preferred;
    }catch{}
  }).catch(()=>{status.textContent='Sign in to use saved résumés.';});
  file.onchange=async()=>{
    const item=file.files[0];if(!item)return;
    if(item.size>4*1024*1024){status.textContent='Choose a PDF or TXT file under 4 MB.';file.value='';return;}
    upload.disabled=suggest.disabled=gmail.disabled=true;status.textContent='Uploading résumé…';
    try{
      const data=new FormData();data.append('file',item);
      const row=await post('/api/resumes',data);
      addResume(row);resume.value=row.id;status.textContent='Résumé selected.';
    }catch(error){status.textContent=error.message;}
    finally{upload.disabled=suggest.disabled=gmail.disabled=false;file.value='';}
  };
  suggest.onclick=async()=>{
    const role=roleInput.value.trim(),resumeId=resume.value,body=draft.value,heading=subject.value;
    suggest.disabled=upload.disabled=true;status.textContent='Preparing your suggestion…';
    try{
      const result=await post('/api/outreach/suggest',{companyId:company.id,resumeId:resumeId||null,role});
      if(roleInput.value.trim()!==role||resume.value!==resumeId||draft.value!==body||subject.value!==heading){
        status.textContent='Your inputs changed. Request a new suggestion to keep your edits.';return;
      }
      roleInput.value=result.role;subject.value=result.subject;draft.value=result.body;
      status.textContent='Suggestion ready. Review your role and message.';
    }catch(error){status.textContent=error.message;}
    finally{suggest.disabled=upload.disabled=false;}
  };
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(draft.value);delivery.textContent='Message copied.';}
    catch{draft.select();delivery.textContent='Message selected. Use Copy to copy it.';}
  };
  async function gmailStatus(){
    const info=await get('/api/gmail/status');
    configured=info.configured;connected=info.connected;
    gmail.textContent=connected?'Create Gmail draft':configured?'Connect Gmail':'Open Gmail compose';
  }
  gmailStatus().catch(()=>{gmail.textContent='Open Gmail compose';});
  gmail.onclick=async()=>{
    if(!recipient.reportValidity()||!subject.reportValidity()||!draft.reportValidity())return;
    const message={to:recipient.value.trim(),subject:subject.value.trim(),body:draft.value,resumeId:resume.value||undefined};
    const popup=window.open('about:blank','_blank');
    if(popup)popup.opener=null;
    gmail.disabled=true;delivery.textContent='';
    function open(url,label){
      if(popup&&!popup.closed)popup.location.replace(url);
      else link(label,url,delivery);
    }
    try{
      await gmailStatus().catch(()=>{});
      if(!configured){
        const compose=new URL('https://mail.google.com/mail/u/0/');
        compose.search=new URLSearchParams({view:'cm',fs:'1',to:message.to,su:message.subject,body:message.body});
        delivery.textContent=resume.value?'Attach your selected résumé in Gmail before sending. ':'Review your message in Gmail before sending. ';
        open(compose.href,'Open Gmail compose');return;
      }
      if(!connected){
        open('/auth/gmail?returnTo='+encodeURIComponent('/'), 'Connect Gmail');
        delivery.textContent+=' Finish connecting in the new tab, then create the draft here.';
        return;
      }
      const result=await post('/api/gmail/drafts',message);
      const target=new URL(result.url);
      if(target.origin!=='https://mail.google.com')throw Error('Gmail did not return a draft link.');
      delivery.textContent=resume.value?'Draft created with your résumé attached. ':'Draft created. ';
      open(target.href,'Review Gmail draft');
    }catch(error){popup?.close();delivery.textContent=error.message;}
    finally{gmail.disabled=false;}
  };
  window.addEventListener('focus',()=>{if(form.isConnected)gmailStatus().catch(()=>{});},{once:true});
  const more=element('details','',form);element('summary','Outreach tracker',more);
  const tracker=element('div','',more);tracker.className='draftActions';
  return {draft,roleInput,tracker};
}
