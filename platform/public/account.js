import {setupTexStudio} from './tex-studio.js';
import {roleTextCoverage} from './match-terms.js';
const get = (id) => document.getElementById(id);
const companyReturn=new URLSearchParams(location.search).get('company');
if(companyReturn&&/^[a-z0-9-]{1,100}$/.test(companyReturn)){
  const back=document.querySelector('nav a');
  back.href='/?company='+encodeURIComponent(companyReturn);
  back.textContent='← Return to company profile';
}
const profile = get('profile');
const editor = get('editor');
const resume = get('resume');
const role = get('role');
const clearTex=setupTexStudio(()=>currentDocument());
let matches = [];
let load = 0;
let versions=[], originalText='';
let suggestionWorker;
function renderCoverage(){
  const job=matches.find(row=>row.job.id===role.value)?.job;
  const coverage=get('roleCoverage');
  get('downloadPdf').disabled=!resume.value||!editor.value.trim();
  if(!job){coverage.hidden=true;return;}
  const {percent,matched,total}=roleTextCoverage(editor.value,job);
  coverage.hidden=percent===null;
  if(percent===null)return;
  get('coverageLabel').textContent=percent+'% role keyword coverage';
  get('coverageMeter').value=percent;
  get('coverageDetail').textContent=matched.length+' of '+total+' distinct terms in the available role title and description appear in this draft.';
}
editor.addEventListener('input',renderCoverage);
action(get('downloadPdf'),'click',async()=>{
  const doc=currentDocument();
  if(!doc.name||!doc.sections.some(s=>s.entries.length))throw Error('Add your name and résumé content before exporting.');
  const saved=versions.find(row=>row.id===get('versions').value);
  const target=matches.find(row=>row.job.id===role.value)?.job;
  const company=target?.companies?.name||saved?.document.target?.company||'';
  const {downloadResumePdf}=await import('./resume-pdf.js');
  await downloadResumePdf(doc,company);
  status('PDF downloaded.');
});
const searchParams=new URLSearchParams(location.search);
let requestedRole=searchParams.get('role');
if(requestedRole){try{sessionStorage.setItem('ciudad-tailor-role',requestedRole)}catch{}}
else {try{requestedRole=sessionStorage.getItem('ciudad-tailor-role')}catch{}}

async function request(path, options) {
  const response = await fetch(path, options);
  if (response.status === 401) {
    if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      throw new Error('Start the local workspace with npm run start:local to use Profile here.');
    }
    window.location.assign('/auth/google');
    throw new Error('Sign in to continue');
  }
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request failed');
  return data;
}

const json = (method, payload) => ({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
const status = (text) => { get('message').textContent = text; };

function action(control, event, fn) {
  control.addEventListener(event, async (e)=>{
    e.preventDefault();
    try { await fn(e); } catch (error) { status(error.message); }
  });
}

function renderExtractedSections(text){
  const box=get('factPreview');box.replaceChildren();box.hidden=true;
  const labels={education:'Education',skills:'Skills',interests:'Interests'};
  const groups={education:[],skills:[],interests:[]};
  let active='';
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim().replace(/^#+\s*/,'');
    const heading=line.match(/^(education|(?:technical )?skills|interests)(?:\s*:\s*(.*)|\s*)$/i);
    if(heading){active=heading[1].toLowerCase().replace('technical ','');if(heading[2])groups[active].push(heading[2]);continue;}
    if(/^(experience|employment|projects?|awards|certifications?|summary|contact|languages|publications|achievements)\s*:?$/i.test(line)){active='';continue}
    if(active&&line&&groups[active].length<4)groups[active].push(line);
  }
  for(const [key,lines] of Object.entries(groups)){
    const value=lines.join(', ').slice(0,350);if(!value)continue;
    box.hidden=false;
    const item=documentElement('div'),use=documentElement('button','Use in '+labels[key].toLowerCase());use.type='button';
    item.append(documentElement('strong',labels[key]+' from résumé'),documentElement('p',value),use);
    use.onclick=()=>{profile.elements[key].value=value;status('Review the field and save your profile.');};
    box.append(item);
  }
}
function currentDocument() {
  const sections = [];
  let section = null;
  for (const line of editor.value.trim().split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (/^#\s+/.test(line)) {
      section = {title:line.replace(/^#\s+/,'').trim(),entries:[]};
      sections.push(section);
    } else {
      if (!section) { section={title:'Experience and qualifications',entries:[]}; sections.push(section); }
      section.entries.push(line.trim());
    }
  }
  return {name:profile.elements.display_name.value.trim(),template:get('template').value,sections};
}
function compose(document) {
  editor.value = document.sections.map(({title,entries})=>['# '+title,...entries].join('\n')).join('\n\n');
}

function showOptions(select,label,records) {
  select.replaceChildren(new Option(label,''));
  for(const {id,name} of records) select.add(new Option(name,id));
}

let founderRequest=0,founderWorker=null;
let founderRows=[];
const semanticButton=get('semanticFounders'),semanticStatus=get('semanticStatus');
function stopFounderComparison(){
  founderWorker?.terminate();founderWorker=null;
  semanticButton.disabled=founderRows.length<2;
}
semanticButton.onclick=()=>{
  stopFounderComparison();
  if(founderRows.length<2)return;
  const fields=profile.elements;
  const target=[fields.target_role.value,fields.skills.value,fields.interests.value,originalText].join(' ').trim();
  if(!target){semanticStatus.textContent='Add skills or choose a résumé first.';return;}
  const worker=new Worker('/resume-worker.js',{type:'module'});founderWorker=worker;
  semanticButton.disabled=true;semanticStatus.textContent='Comparing the shortlist on this device…';
  const fail=()=>{stopFounderComparison();semanticStatus.textContent='AI comparison unavailable. Showing the evidence-based order.';renderFounders(founderRows);};
  worker.onerror=fail;
  worker.onmessage=({data})=>{
    if(worker!==founderWorker)return;
    if(!Array.isArray(data.rows)){fail();return;}
    // Reciprocal rank fusion balances explicit evidence and semantic similarity.
    const semanticRank=new Map(data.rows.map((row,index)=>[row.id,index]));
    const ordered=founderRows.map((row,index)=>({row,score:1/(10+index)+1/(10+semanticRank.get(row.slug))}))
      .sort((a,b)=>b.score-a.score).map(item=>item.row);
    renderFounders(ordered);stopFounderComparison();
    semanticStatus.textContent='Ordered by matching evidence and semantic similarity.';
  };
  worker.postMessage({mode:'shortlist',target,facts:founderRows.map(row=>({id:row.slug,text:[row.title,row.description,...row.evidence,...row.profileFacts,...row.preferences].filter(Boolean).join(' ')}))});
};
async function loadFounders(){
  const token=++founderRequest;
  founderRows=[];stopFounderComparison();semanticStatus.textContent='';
  const area=get('founderMatches');
  area.textContent='Finding relevant founders…';
  try{
    const path=resume.value?'/api/resumes/'+encodeURIComponent(resume.value)+'/founder-matches':'/api/founder-matches';
    const rows=await request(path);
    if(token!==founderRequest)return;
    founderRows=rows;semanticButton.disabled=rows.length<2;renderFounders(rows);
  }catch{if(token===founderRequest)area.textContent='Could not load founder matches.';}
}
function renderFounders(rows){
  const area=get('founderMatches');
    area.replaceChildren();
    if(!rows.length)area.textContent='No specific match yet. Add a specialty such as frontend, accounting or robotics, or select a résumé.';
    for(const [index,row] of rows.entries()){
      const item=documentElement('article');
      const open=documentElement('a',(index+1)+'. '+row.founder+' · '+row.company+' ↗');
      open.href='/?company='+encodeURIComponent(row.slug);
      item.append(open,documentElement('p',[row.founderRole,row.kind,row.title].filter(Boolean).join(' · ')));
      if(row.evidence.length)item.append(documentElement('p','From your résumé · '+row.evidence.join(', ')));
      if(row.profileFacts?.length)item.append(documentElement('p','Your background · '+row.profileFacts.join(', ')));
      if(row.preferences.length)item.append(documentElement('p','Role and interests · '+row.preferences.join(', ')));
      area.append(item);
    }
}
function updateProfileContext(){
  const role=profile.elements.target_role.value.trim();
  const count=Math.max(0,resume.options.length-1);
  const context=get('profileContext');
  context.textContent=[role,count+' saved '+(count===1?'résumé':'résumés')].filter(Boolean).join(' · ');
  context.hidden=false;
}
async function loadResumes(id = '') {
  const rows = await request('/api/resumes');
  showOptions(resume,'Choose a résumé',rows.map((row)=>({id:row.id,name:row.filename})));
  let preferred;
  try{preferred=localStorage.getItem('ciudad-matching-resume')}catch{}
  resume.value=rows.find(row=>row.id===(id||preferred))?.id||rows[0]?.id||'';
  const list=get('resumeList');
  list.replaceChildren();
  if(!rows.length)list.append(documentElement('p','Your uploaded résumés will appear here.'));
  for(const row of rows){
    const line=documentElement('div');line.className='resumeRow';
    const label=documentElement('label'),radio=documentElement('input'),detail=documentElement('span');
    radio.type='radio';radio.name='matchingResume';radio.value=row.id;radio.checked=row.id===resume.value;
    detail.append(documentElement('strong',row.filename),documentElement('small','Uploaded '+new Date(row.created_at).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})));
    label.append(radio,detail);
    radio.addEventListener('change',()=>{resume.value=row.id;resume.dispatchEvent(new Event('change'));});
    const remove=documentElement('button','Remove');remove.type='button';remove.className='removeResume';
    remove.setAttribute('aria-label','Remove '+row.filename);
    action(remove,'click',async()=>{
      if(!confirm('Remove '+row.filename+' and its saved versions?'))return;
      await request('/api/resumes/'+encodeURIComponent(row.id),{method:'DELETE'});
      await loadResumes(resume.value===row.id?'':resume.value);
      status(row.filename+' removed.');
    });
    line.append(label,remove);list.append(line);
  }
  updateProfileContext();
  await loadResume();
}

async function loadResume() {
  try{if(resume.value)localStorage.setItem('ciudad-matching-resume',resume.value);else localStorage.removeItem('ciudad-matching-resume')}catch{}
  clearTex();
  const requestNumber=++load;
  get('suggestions').replaceChildren();
  get('latex').hidden=true;
  get('evidence').textContent='';
  editor.value='';matches=[];renderCoverage();
  showOptions(role,'Choose a role',[]);
  versions=[];originalText='';renderSkillChart([]);renderVersions();renderExtractedSections('');cancelSuggestions();
  loadFounders();
  if(!resume.value)return;
  const path='/api/resumes/'+encodeURIComponent(resume.value);
  const [record,results,saved]=await Promise.all([request(path),request(path+'/matches'),request(path+'/versions')]);
  if(load!==requestNumber)return;
  // Start from the whole extraction so the owner can review line breaks and section boundaries.
  originalText=record.extracted_text;editor.value=originalText;clearTex(currentDocument());renderExtractedSections(originalText);versions=saved;renderVersions();
  matches=results;
  showOptions(role,results.length?'Choose a role':'No matched jobs in the catalogue',results.map(({job})=>({id:job.id,name:job.title+' · '+job.companies.name})));
  renderSkillChart(results);renderCoverage();
  if(requestedRole){
    const selected=matches.find(({job})=>job.url===requestedRole);
    if(selected){role.value=selected.job.id;role.dispatchEvent(new Event('change'));get('tailor').scrollIntoView();}
    else status('The selected opening is no longer in the catalogue.');
    requestedRole=null;try{sessionStorage.removeItem('ciudad-tailor-role')}catch{}
  }
}
function renderSkillChart(rows){
  const box=get('skillsChart'),bars=get('skillBars');
  const counts=new Map();
  for(const row of rows)for(const term of row.evidence)counts.set(term,(counts.get(term)||0)+1);
  bars.replaceChildren();box.hidden=counts.size===0;
  for(const [term,count] of [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5)){
    const line=documentElement('div'),meter=documentElement('meter');
    meter.min=0;meter.max=rows.length;meter.value=count;meter.setAttribute('aria-label',term+' in '+count+' roles');
    line.append(documentElement('span',term),meter,documentElement('small',count+' / '+rows.length+' roles'));bars.append(line);
  }
}

function showCourse(){
  const other=profile.elements.course.value==='Other';
  get('otherCourse').hidden=!other;profile.elements.course_other.required=other;
}
profile.elements.course.addEventListener('change',showCourse);
action(profile,'submit',async()=>{
  const data=new FormData(profile);
  await request('/api/profile',json('PUT',{
    display_name:data.get('display_name'),
    target_role:data.get('target_role'),
    course:data.get('course'),course_other:data.get('course')==='Other'?data.get('course_other'):'',
    graduation_year:data.get('graduation_year'),experience_years:data.get('experience_years'),
    education:data.get('education'),past_companies:data.get('past_companies'),skills:data.get('skills'),
    interests:data.get('interests').split(',').map((value)=>value.trim()).filter(Boolean)
  }));
  updateProfileContext();
  status('Profile saved.');
  await loadFounders();
});
const uploadForm=get('uploadForm');
function updateFilePicker(){
  const file=uploadForm.elements.file.files[0];
  get('pickText').textContent=file?.name||'Choose file';
  uploadForm.querySelector('button').disabled=!file;
}
uploadForm.elements.file.addEventListener('change',updateFilePicker);
action(get('uploadForm'),'submit',async(e)=>{
  const record=await request('/api/resumes',{method:'POST',body:new FormData(e.currentTarget)});
  uploadForm.reset();updateFilePicker();
  await loadResumes(record.id);
  status('Résumé uploaded and selected for matching.');
});
action(resume,'change',loadResume);
action(role,'change',()=>{
  cancelSuggestions();
  get('suggestions').replaceChildren();
  const found=matches.find(({job})=>job.id===role.value);
  get('evidence').textContent=found?[
    found.evidence.length?'Résumé evidence · '+found.evidence.join(', '):'No résumé terms matched.',
    found.profileFacts?.length?'Your background · '+found.profileFacts.join(', '):'',
    found.preferences.length?'Profile preferences · '+found.preferences.join(', '):''
  ].filter(Boolean).join(' / '):'';
  renderCoverage();
});
action(get('save'),'click',async()=>{
  if(!resume.value)throw new Error('Choose a résumé first');
  const version=await request('/api/resumes/'+encodeURIComponent(resume.value)+'/versions',
    json('POST',{document:currentDocument(),jobId:role.value||null}));
  versions.unshift(version);renderVersions(version.id);
  get('latex').href='/api/resume-versions/'+encodeURIComponent(version.id)+'/latex';
  get('latex').hidden=false;
  status('Version saved.');
});
function renderVersions(selected=''){
  showOptions(get('versions'),'Original upload',versions.map(v=>({
    id:v.id,name:[v.document.target?.company,v.document.target?.title,new Date(v.created_at).toLocaleString()].filter(Boolean).join(' · ')
  })));
  get('versions').value=selected;
}
function cancelSuggestions(){
  suggestionWorker?.terminate();suggestionWorker=null;
  get('suggest').disabled=false;get('suggestions').replaceChildren();
}
action(get('versions'),'change',()=>{
  cancelSuggestions();
  const v=versions.find(row=>row.id===get('versions').value);
  if(!v){editor.value=originalText;get('latex').hidden=true;renderCoverage();return}
  compose(v.document);get('template').value=v.document.template||'classic';
  role.value=v.document.target?.id||v.job_id||'';
  role.dispatchEvent(new Event('change'));
  get('latex').href='/api/resume-versions/'+encodeURIComponent(v.id)+'/latex';get('latex').hidden=false;
});
action(get('suggest'),'click',()=>{
  const job=matches.find(({job})=>job.id===role.value)?.job;
  if(!resume.value||!job)throw new Error('Choose a résumé and role first');
  if(!get('consent').checked)throw new Error('Allow the model download and on-device comparison first.');
  const doc=currentDocument(), facts=[];
  for(const section of doc.sections){
    if(section.title==='Selected highlights')continue;
    for(const text of section.entries){
      if(text.length>=20 && !text.includes('@') && !facts.some(f=>f.text===text))facts.push({section:section.title,text});
    }
  }
  if(!facts.length)throw new Error('Add one experience or project entry of at least 20 characters.');
  cancelSuggestions();
  const area=get('suggestions');get('suggest').disabled=true;
  area.textContent='Loading the model and comparing your experience…';
  suggestionWorker=new Worker('/resume-worker.js',{type:'module'});
  const fail=()=>{cancelSuggestions();area.textContent='The on-device comparison could not finish. Please retry.'};
  suggestionWorker.onerror=fail;
  suggestionWorker.onmessage=({data})=>{
    cancelSuggestions();
    if(data.error){area.textContent=data.error;return}
    if(!data.rows.length){area.textContent='No experience stood out for this role.';return}
    for(const row of data.rows){
      const item=documentElement('article'),add=documentElement('button','Add to highlights');add.type='button';
      item.append(documentElement('small',row.section),documentElement('p',row.text),add);
      action(add,'click',()=>{
        const current=currentDocument();
        if(!current.sections.some(section=>section.entries.includes(row.text)))throw new Error('The entry has changed. Compare the revised draft again.');
        let highlights=current.sections.find(section=>section.title==='Selected highlights');
        if(!highlights){highlights={title:'Selected highlights',entries:[]};current.sections.unshift(highlights);}
        if(!highlights.entries.includes(row.text))highlights.entries.push(row.text);
        compose(current);renderCoverage();add.disabled=true;status('Highlight added. Save a version to keep it.');
      });
      area.append(item);
    }
  };
  suggestionWorker.postMessage({target:job.title+' '+job.description,facts:facts.slice(0,60)});
});
function documentElement(name,text){
  const element=document.createElement(name);
  if(text!==undefined)element.textContent=text;
  return element;
}
action(get('logout'),'click',async()=>{
  await request('/api/logout',{method:'POST'});
  window.location.assign('/');
});

async function loadOutreach(){
  const area=get('outreachLog');
  try{
    const rows=await request('/api/outreach');
    area.replaceChildren();
    if(!rows.length){area.textContent='Saved introductions will appear here.';return}
    for(const row of rows){
      const entry=documentElement('details');
      const title=documentElement('summary',row.subject+' · '+row.status.replaceAll('_',' '));
      const body=documentElement('p',row.body);body.style.whiteSpace='pre-line';
      const time=documentElement('small','Updated '+new Date(row.updated_at).toLocaleString());
      entry.append(title,time,body);area.append(entry);
    }
  }catch{area.textContent='Outreach could not load.'}
}
loadOutreach();
try{
  const saved=await request('/api/profile');
  if(saved){
    profile.elements.display_name.value=saved.display_name||'';
    profile.elements.target_role.value=saved.target_role||'';
    for(const key of ['education','past_companies','skills','course','course_other','graduation_year','experience_years'])profile.elements[key].value=saved[key]||'';
    showCourse();
    profile.elements.interests.value=(saved.interests||[]).join(', ');
  }
  await loadResumes();
  updateProfileContext();
  await loadFounders();
}catch(error){status(error.message);}
