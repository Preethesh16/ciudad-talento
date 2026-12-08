import {rankRoles} from './resume.js';

const short=(text,n)=>String(text||'').replace(/\s+/g,' ').trim().slice(0,n);

export function registerOutreachWriter(app,{directory,env,localMode}){
  app.post('/api/outreach/suggest',async(req,res)=>{
    const {role='',resumeId,companyId}=req.body||{};
    if(typeof role!=='string'||role.length>180||typeof companyId!=='string'||companyId.length>160||
      (resumeId!=null&&typeof resumeId!=='string'))return res.status(400).json({error:'Choose a company and a valid role.'});
    const endpoint=env.OUTREACH_MODEL_URL||(localMode?'http://127.0.0.1:4198/v1/chat/completions':'');
    if(!endpoint)return res.status(503).json({error:'The outreach model is offline. You can write the draft manually.'});
    const company=(await directory()).find(c=>c.id===companyId);
    if(!company)return res.status(404).json({error:'Company not found.'});
    const {data:profile,error}=await req.db.from('profiles').select('display_name,target_role,interests').eq('user_id',req.user.id).maybeSingle();
    if(error)throw error;
    let text='';
    if(resumeId){
      const {data,error}=await req.db.from('resumes').select('extracted_text').eq('user_id',req.user.id).eq('id',resumeId).maybeSingle();
      if(error)throw error;
      if(!data)return res.status(404).json({error:'Choose a résumé from your profile.'});
      text=data.extracted_text||'';
    }
    const ranked=rankRoles(text,company.jobs||[],profile||{}).slice(0,8);
    const matches=ranked.map(r=>({title:r.job.title,sharedSkills:r.evidence.slice(0,5)}));
    const roleHint=short(role,180);
    const recipient=company.founderVerified!==false&&company.founder?company.founder.split(' ')[0]:company.name+' team';
    try{
      const url=new URL(endpoint);
      if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&url.protocol!=='https:')throw Error();
      const openings=[
        'I’m exploring internships at {company}. My target role is {role}.',
        'My target role is {role}. Does {company} consider interns for this kind of work?',
        'I’m reaching out about internships at {company}, with {role} as my target role.'
      ];
      const questions=[
        'Could you point me to the right person to ask about internships?',
        'Would you be open to a brief conversation about where an intern could contribute?',
        'Is there an application process you would recommend?'
      ];
      const properties={role:roleHint?{type:'string',enum:[roleHint]}:{type:'string'},inquiry:{type:'string',enum:openings},closingQuestion:{type:'string',enum:questions},questionTail:{type:'string'}};
      const result=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(65000),
        headers:{'Content-Type':'application/json',...(env.OUTREACH_MODEL_KEY?{Authorization:'Bearer '+env.OUTREACH_MODEL_KEY}:{})},
        body:JSON.stringify({model:env.OUTREACH_MODEL_NAME||'resume-designer',temperature:0.2,max_tokens:250,
          response_format:{type:'json_schema',json_schema:{name:'internship_inquiry',strict:true,schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}}},
          messages:[{role:'system',content:'Write a short first-person internship inquiry to a company. Return role (the selected role verbatim, or suggest an internship focus based on target role, shared skills and company sector), inquiry (one sentence asking about internships in that focus at the named company), closingQuestion (one short question asking whom to contact or how to apply). Listed jobs are context only, not proof of an internship. Do not claim qualifications, employment history, referrals, or existing vacancies. Pick an inquiry and backup closing question. Write an original questionTail to complete the applicant’s sentence “Could you tell me ...?” Begin the tail with whether, how, who, or what. Use the company focus or matching skills where relevant. Example: whether interns work on API integrations with the payments team? For a suggested role use a field of work appropriate for an intern, without seniority or managerial titles.'},
            {role:'user',content:JSON.stringify({company:company.name,sector:company.sector,selectedRole:roleHint,targetRole:profile?.target_role||'',matches})}]})});
      if(!result.ok)throw Error();
      const plan=JSON.parse((await result.json()).choices[0].message.content);
      const focus=roleHint||short(plan.role,180);
      const inquiry=openings.includes(plan.inquiry)?plan.inquiry.replace('{role}',()=>focus).replace('{company}',()=>company.name):'';
      const tail=short(plan.questionTail,260);
      const usableTail=/^(whether|how|who|what)\b/i.test(tail)&&!/[\[\]{}@<>.!]/.test(tail)&&!tail.slice(0,-1).includes('?');
      const question=usableTail?'Could you tell me '+tail.replace(/\?$/,'')+'?':questions.includes(plan.closingQuestion)?plan.closingQuestion:'';
      if(!focus||!inquiry||!question||/\[[^\]]*\]/.test(inquiry+question))throw Error();
      const evidence=(ranked.find(row=>row.job.title.toLowerCase()===focus.toLowerCase())||ranked[0])?.evidence||[];
      const words=text.match(/[\p{L}][\p{L}\d+#.-]*/gu)||[];
      const skills=evidence.filter(term=>term.length>2&&!['experience','engineer','engineering','software','years','work','development','developer','role','team','built','with','and','using'].includes(term))
        .map(term=>words.find(word=>word.toLowerCase()===term)).filter(Boolean).slice(0,2);
      const background=skills.length?'My résumé highlights '+skills.join(' and ')+'.':'';
      const name=short(profile?.display_name||req.user.user_metadata?.full_name,120);
      res.json({role:focus,subject:'Internship inquiry · '+focus+' · '+company.name,
        body:['Hi '+recipient+',',inquiry,background,question,name?'Thank you,\n'+name:'Thank you for your time.'].filter(Boolean).join('\n\n')});
    }catch{res.status(503).json({error:'AI drafting is unavailable. Retry or write the email manually.'});}
  });
}
