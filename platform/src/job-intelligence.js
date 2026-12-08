const families = [
  ['Engineering','Forward deployed',/\b(forward[ -]deployed|forward deployment|fde)\b/i],
  ['Engineering','Deployment & integration',/\b(deployment engineer|integration engineer|installation engineer|solutions deployment)\b/i],
  ['Engineering','AI & machine learning',/\b(machine learning|deep learning|artificial intelligence|data scientist|ai\b.*\b(engineer|scientist|researcher)|mlops|applied scientist|generative ai|computer vision|llm engineer|nlp)\b/i],
  ['Engineering','Data & analytics',/\b(data engineer|data platform|analytics engineer|data analyst|business intelligence|data architect|data science|data operations)\b/i],
  ['Engineering','Infrastructure & security',/\b(devops|site reliability|sre|cloud engineer|security engineer|platform engineer|infrastructure|cybersecurity|systems engineer)\b/i],
  ['Engineering','Quality engineering',/\b(quality assurance|qa engineer|sdet|test engineer|software test)\b/i],
  ['Engineering','Software engineering',/\b(engineer(?:ing)?|developer|programmer|backend|frontend|front-end|back-end|full[ -]stack|firmware|software|technical architect)\b/i],
  ['Product & design','Design & research',/\b(design(?:er)?|ui\/ux|ux|user research)\b/i],
  ['Product & design','Product management',/\b(product (?:management|manager|owner|analyst)|product)\b/i],
  ['Business','Sales & customer success',/\b(sales|account executive|account manager|revenue|sdr|business development|customer success|customer support|solutions consultant|pre-sales)\b/i],
  ['Business','Marketing & growth',/\b(marketing|growth|brand|seo|communications|content writer|copywriter)\b/i],
  ['Business','Finance & legal',/\b(financ(?:e|ial)|accountant|accounting|controller|legal|counsel|compliance|tax|audit)\b/i],
  ['Business','People & recruiting',/\b(recruit|recruiter|recruiting|recruitment|human resources|talent acquisition|people partner|candidate experience|hrbp)\b/i],
  ['Business','Operations & strategy',/\b(operations|strategy|business|supply chain|program manager|project management|chief of staff)\b/i]
];
export const roleFamilies=Object.fromEntries(families.map(([department,specialty])=>[specialty,department]));
export const roleLevels=['Internship','Entry-level','Mid-level','Senior','Lead & leadership','Level not specified'];

function classifyDepartment(title, hint) {
  // Business titles can include the words engineer or product without describing an engineering role.
  if (/\b(product marketing|sales engineer|solutions engineer|technical account manager|product sales)\b/i.test(title)) {
    return /\bmarketing\b/i.test(title)
      ? {department:'Business',specialty:'Marketing & growth'}
      : {department:'Business',specialty:'Sales & customer success'};
  }
  const match=families.find(([, ,pattern])=>pattern.test(title))
    || families.find(([, ,pattern])=>pattern.test(hint));
  return match ? {department:match[0],specialty:match[1]} : {department:'Other',specialty:'Other roles'};
}

function experienceFrom(text) {
  const labelled=[...text.matchAll(/\bexperience\s*(?:of\s+|[:–—-]\s*)(\d{1,2})(?:\s*(?:[-–—]|to)\s*(\d{1,2})|\s*\+)?\s*(?:years?|yrs?)\b/gi)];
  const requirements=[...text.matchAll(/\b(\d{1,2})(?:\s*(?:[-–—]|to)\s*(\d{1,2})|\s*\+)?\s*(?:years?|yrs?)\s*(?:of\s*)?(?:[a-z-]+\s+){0,3}(?:experience|exp)\b/gi)];
  const parse=rows=>rows.map(row=>({min:Number(row[1]),max:row[2]?Number(row[2]):null}))
    .filter(({min,max})=>min<=35&&(max===null||max>=min&&max<=35))
    .sort((left,right)=>right.min-left.min)[0];
  return parse(labelled)||parse(requirements)||null;
}

function seniority(title, type, experience) {
  if (/\b(intern(?:ship)?|apprentice|co[- ]op)\b/i.test(title+' '+type)) return 'Internship';
  if (/\b(staff|principal|distinguished|director|head of|vice president|vp|chief|team lead|tech lead|engineering lead|lead engineer)\b/i.test(title)) return 'Lead & leadership';
  if (/\b(senior|sr\.?)\b/i.test(title)) return 'Senior';
  if (experience?.max!=null&&experience.min<5&&experience.max>=8) return 'Level not specified';
  if (experience?.min>=5) return 'Senior';
  if (experience?.min>=2) return 'Mid-level';
  if (experience || /\b(entry[- ]level|junior|fresher|new grad(?:uate)?|graduate|trainee|associate|engineer i)\b/i.test(title)) return 'Entry-level';
  if (/\bengineer (?:ii|iii|[23])\b/i.test(title)) return 'Mid-level';
  return 'Level not specified';
}

const periods={year:'year',yearly:'year',annual:'year',annum:'year',month:'month',monthly:'month',week:'week',weekly:'week',hour:'hour',hourly:'hour',day:'day',daily:'day'};
function periodFrom(value) {
  return periods[String(value??'').toLowerCase().replace(/^per[ _-]+/,'')]||null;
}

function payRange(minValue,maxValue,currency,period) {
  const min=minValue==null||minValue===''?null:Number(minValue);
  const max=maxValue==null||maxValue===''?null:Number(maxValue);
  const positive=value=>Number.isFinite(value)&&value>0;
  if (!/^[A-Z]{3}$/.test(currency)||!positive(min)&&!positive(max)||min!==null&&!positive(min)||max!==null&&!positive(max)||min!==null&&max!==null&&max<min) return null;
  return {min,max,currency,period};
}

export function structuredCompensation(value) {
  if(!value||typeof value!=='object')return null;
  const amount=value.value??value;
  const fixed=typeof amount==='number'?amount:amount.value;
  return payRange(amount.minValue??amount.min??fixed,amount.maxValue??amount.max??fixed,
    String(value.currency??amount.currency??'').toUpperCase(),periodFrom(amount.unitText??amount.interval??value.interval));
}

const money=/((?:₹|INR|Rs\.?|USD|US\$|EUR|GBP)\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(k|lakhs?|lacs?|lpa|l)\b)?(?:\s*(?:[-–—]|to)\s*(?:(?:₹|INR|Rs\.?|USD|US\$|EUR|GBP)\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(k|lakhs?|lacs?|lpa|l)\b)?)?(?:\s*(?:per\s+|\/\s*)(year|annum|month|week|hour|day)\b|\s*\b(monthly|annually|yearly)\b)?/gi;

function disclosedCompensation(text) {
  for(const line of String(text??'').slice(0,60000).split(/\n|;\s/)){
    if(!/\b(salary|stipend|compensation|pay range|base pay|pay scale|ctc|lpa)\b/i.test(line)) continue;
    for(const match of line.matchAll(money)){
      const [,prefix,first,firstUnit,last,lastUnit,interval,adverb]=match;
      const unit=(lastUnit||firstUnit||'').toLowerCase();
      if(!prefix&&!/^l/.test(unit))continue;
      const currency=/USD|US\$/i.test(prefix)?'USD':/EUR/i.test(prefix)?'EUR':/GBP/i.test(prefix)?'GBP':'INR';
      const expand=(number,scale)=>{
        const multiplier=scale?.toLowerCase()==='k'?1000:/^l/i.test(scale||'')?100000:1;
        return Number(number.replaceAll(',',''))*multiplier;
      };
      const period=unit==='lpa'||adverb?.toLowerCase()==='annually'?'year':periodFrom(interval||adverb);
      const single=expand(first,firstUnit||lastUnit);
      const before=line.slice(Math.max(0,match.index-16),match.index);
      const ceiling=!last&&/\b(up to|max(?:imum)?|upto)\s*[:\-]?\s*$/i.test(before);
      const floor=!last&&/\b(from|min(?:imum)?|starting at|at least)\s*[:\-]?\s*$/i.test(before);
      const range=payRange(ceiling?null:single,last?expand(last,lastUnit||firstUnit):floor?null:single,currency,period);
      if(range)return range;
    }
  }
  return null;
}

export function enrichJob(job,{department='',details=job.description,pay=null,source=null}={}) {
  const title=String(job.title??'');
  const experience=job.experience??experienceFrom(title+'\n'+String(details??''));
  const family=classifyDepartment(title,department);
  const type=String(job.employment_type||'').toLowerCase().replace(/[^a-z]/g,'');
  const standardTypes={fulltime:'Full-time',fulltimeemployee:'Full-time',parttime:'Part-time',intern:'Internship',internship:'Internship',contract:'Contract',contractor:'Contract',temporary:'Temporary'};
  const employment_type=standardTypes[type]||job.employment_type||null;
  return {...job,...family,employment_type,level:seniority(title,employment_type,experience),experience,
    compensation:pay??job.compensation??disclosedCompensation(details),source:source??job.source??null};
}

export function canonicalJobUrl(value) {
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid job URL');
  if(url.hostname==='boards.greenhouse.io')url.hostname='job-boards.greenhouse.io';
  url.hash='';
  for(const key of [...url.searchParams.keys()]){
    if(/^(utm_|gh_src$|lever-source$|fbclid$|gclid$)/i.test(key))url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if(url.pathname!=='/')url.pathname=url.pathname.replace(/\/+$/,'');
  return url.href;
}

export function isBengaluruJob(job,now=Date.now()){
  return /\b(?:bengaluru|bangalore)\b/i.test(job.location)
    && !/\b(talent community|general application|future opportunities|expression of interest|talent pool)\b/i.test(job.title)
    && !(Date.parse(job.expires_at)<now)
    && !(Date.parse(job.published_at)>now);
}
