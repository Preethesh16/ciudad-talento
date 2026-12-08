import {element} from './ui.js';

const bundledMarks=new Set([
  '3one4-capital', '5c-network', '73-strings', 'aarum', 'accel-india', 'acceldata',
  'accenture-india', 'acviss', 'adobe-systems-india', 'adopt-ai', 'adsocial-ai', 'aeos',
  'aetos-innovation-labs', 'aforro', 'aindra-systems', 'airbound', 'airbus-india',
  'airtribe', 'akshayakalpa-organic', 'algen-ai', 'composio', 'cred', 'databricks',
  'elastic', 'ema', 'gitlab', 'groww', 'inmobi', 'instawork', 'mongodb', 'netradyne',
  'new-relic', 'nvidia-india', 'okta', 'outcom', 'razorpay', 'reo-dev', 'rubrik', 'samsara',
  'sarvam-ai', 'stripe', 'twilio', 'zeta'
]);

function initials(name){
  const words=name.match(/[\p{L}\p{N}]+/gu)||[];
  const letters=words.length>1
    ?words.slice(0,2).map(word=>Array.from(word)[0])
    :Array.from(words[0]||'').slice(0,2);
  return letters.join('').toLocaleUpperCase();
}

export function companyMark(company,className,parent){
  const mark=element('span','',parent);
  mark.className=className;
  mark.setAttribute('aria-hidden','true');
  const fallback=element('span',initials(company.name),mark);
  if(!bundledMarks.has(company.id))return mark;

  const logo=element('img','',mark);
  logo.alt='';
  logo.hidden=true;
  logo.decoding='async';
  logo.onload=()=>{
    fallback.hidden=true;
    logo.hidden=false;
  };
  logo.onerror=()=>logo.remove();
  logo.src='/company-marks/'+company.id+'.webp';
  return mark;
}
