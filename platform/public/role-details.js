import {element,link} from './ui.js';

const amount=(value,currency)=>new Intl.NumberFormat('en-IN',{
  style:'currency',currency,maximumFractionDigits:0
}).format(value);

export function payText(job){
  const pay=job.compensation;
  if(!pay)return job.level==='Internship'?'Stipend not disclosed':'Pay not disclosed';
  const low=pay.min==null?null:amount(pay.min,pay.currency);
  const high=pay.max==null?null:amount(pay.max,pay.currency);
  const range=low&&high?(low===high?low:low+'–'+high):low?'From '+low:'Up to '+high;
  return range+(pay.period?' / '+pay.period:' · period not listed');
}

export function experienceText(job){
  const level=job.level||'Level not specified';
  const experience=job.experience;
  const years=experience&&(experience.max===null?experience.min+'+':experience.min+'–'+experience.max);
  return level+(years?' · '+years+' years':'');
}

export function appendRoleDetails(parent,job,{showLocation=false}={}){
  const meta=element('p',[
    job.specialty!=='Other roles'?job.specialty:null,
    experienceText(job),job.employment_type,showLocation?job.location:null
  ].filter(Boolean).join(' · '),parent);
  meta.className='roleFacts';
  const pay=element('p',payText(job),parent);
  pay.className=job.compensation?'rolePay rolePayPublished':'rolePay';
  if(job.compensation)pay.title='Compensation published by the employer';
  if(job.source){
    const footer=element('p','',parent);
    footer.className='roleVerification';
    const timestamp=Date.parse(job.source.checkedAt);
    const checked=Number.isFinite(timestamp)
      ?new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}).format(timestamp):null;
    const words=job.source.status==='stale'?'Last known':'Employer source';
    footer.append(words+' · ');
    link(job.source.label||'Posting',job.source.url||job.url,footer);
    if(checked)footer.append(' · Checked '+checked);
    for(const mention of job.mentions||[]){
      footer.append(' · ');
      link(mention.label,mention.url,footer);
    }
  }
}
