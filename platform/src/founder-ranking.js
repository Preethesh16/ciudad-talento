import {terms} from '../public/match-terms.js';
import {rankRoles} from './resume.js';

// Titles and résumé boilerplate shared across occupations are poor evidence of fit.
const generic=new Set('engineer engineering developer development software senior junior intern internship associate manager lead staff principal head years experience skills education university college bachelor degree projects project worked working professional bengaluru bangalore india company companies founded responsibilities requirements'.split(' '));
function founderTerms(text){
  const normalized=String(text??'').toLowerCase().replace(/front[- ]end/g,'frontend').replace(/back[- ]end/g,'backend');
  const short=normalized.match(/\b(?:ai|ml|ui|ux|qa|hr|ar|vr|go)\b/g)||[];
  return [...new Set([...terms(normalized),...short])].filter(t=>!generic.has(t)&&!/^\d+$/.test(t));
}
export function rankFounders(companies,resumeText,profile){
  const candidates=[];
  for(const c of companies){
    if(c.city!=='Bengaluru'||c.kind==='vc'||!c.founder||c.founderVerified===false)continue;
    const info={company:c.name,founder:c.founder,founderRole:c.role,slug:c.id};
    // Directory summaries can be just sector, area and founding year.
    const summary=c.summary?.includes(' · ')?'':c.summary;
    candidates.push({...info,title:c.sector,description:[summary,...(c.tags||[])].filter(Boolean).join(' '),kind:'Company focus'});
    for(const j of c.jobs){
      if(['0','<1'].includes(profile.experience_years)&&/\b(senior|staff|principal|director|head of|lead engineer)\b/i.test(j.title))continue;
      candidates.push({...info,title:j.title,description:j.description,kind:'Open role'});
    }
  }
  const ranked=rankRoles(resumeText,candidates,{target_role:profile.target_role,interests:profile.interests,skills:profile.skills},founderTerms);
  // Favor corroborating signals over a single hit in a very short description.
  const strength=row=>new Set([...row.evidence,...row.profileFacts,...row.preferences]).size;
  ranked.sort((a,b)=>Math.min(4,strength(b))-Math.min(4,strength(a))||b.score-a.score||a.job.company.localeCompare(b.job.company));
  const seen=new Set(),result=[];
  for(const {job,score,evidence,profileFacts,preferences} of ranked){
    if(!score||seen.has(job.slug))continue;
    seen.add(job.slug);
    result.push({...job,description:job.description?.slice(0,800),evidence,profileFacts,preferences});
    if(result.length===12)break;
  }
  return result;
}
