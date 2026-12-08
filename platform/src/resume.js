import {terms} from '../public/match-terms.js';

export function matchingExcerpt(text,evidence){
  const keywords=new Set(evidence);
  if(!keywords.size)return '';
  let best='',highest=0;
  for(const raw of text.split(/\n|(?<=[.!?])\s+(?=[A-Z])/)){
    const line=raw.trim();
    if(line.length<20||line.length>400||line.includes('@'))continue;
    const score=terms(line).filter(term=>keywords.has(term)).length;
    if(score>highest){highest=score;best=line}
  }
  return best;
}

export function rankRoles(resumeText, jobs, preferences = {}, tokenize = terms) {
  const profile = new Set(tokenize(resumeText));
  const desiredTitle=tokenize(preferences.target_role);
  const claimed = new Set(tokenize([preferences.education,preferences.past_companies,preferences.skills].filter(Boolean).join(' ')));
  const intent = new Set(tokenize([preferences.target_role, ...(preferences.interests || [])].filter(Boolean).join(' ')));
  const parsed = jobs.map((job) => ({job, heading:tokenize(job.title), keywords:tokenize(job.description)}));
  const documentCounts = new Map();
  for (const {heading,keywords} of parsed) {
    for (const term of new Set([...heading,...keywords])) {
      documentCounts.set(term, (documentCounts.get(term) ?? 0) + 1);
    }
  }
  const rarity = (term) => 1 + Math.log((parsed.length+1)/(documentCounts.get(term)+1));
  return parsed.map(({job,heading,keywords}) => {
    const emphasis = [...new Set([...heading, ...keywords])];
    const weight = (term) => rarity(term) * (heading.includes(term) ? 2 : 1);
    const overlap = emphasis.filter((term) => profile.has(term)).sort((a,b) => weight(b)-weight(a));
    const preferencesMatched = emphasis.filter((term)=>intent.has(term));
    const profileFacts=emphasis.filter(term=>claimed.has(term));
    const profileScore=profileFacts.filter(term=>!profile.has(term)).reduce((sum,term)=>sum+weight(term),0);
    const evidenceScore = overlap.reduce((sum,term)=>sum+weight(term),0);
    const preferenceScore = preferencesMatched.reduce((sum,term)=>sum+weight(term),0);
    const coverage = emphasis.reduce((sum,term)=>sum+weight(term),0);
    const titleCoverage=desiredTitle.length?desiredTitle.filter(term=>heading.includes(term)).length/desiredTitle.length:0;
    const score=coverage?((evidenceScore+0.8*profileScore+0.25*preferenceScore)/Math.sqrt(coverage))*(1+titleCoverage)*(1+0.25*Math.log1p(overlap.length)):0;
    return {job,score,evidence:overlap.slice(0,12),profileFacts:profileFacts.slice(0,8),preferences:preferencesMatched.slice(0,8)};
  }).sort((a,b) => b.score-a.score || a.job.title.localeCompare(b.job.title));
}

export {validateDocument,renderLatex} from '../public/latex-document.js';

export async function parseUpload(file) {
  const prefix = file.buffer.subarray(0,5).toString('ascii');
  if (prefix === '%PDF-') {
    const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await getDocument({data:new Uint8Array(file.buffer),isEvalSupported:false}).promise;
    try {
      if(pdf.numPages>15) throw new Error('Limit the résumé to 15 PDF pages');
      const pages = [];
      for(let number=1; number<=pdf.numPages; number++){
        const page = await pdf.getPage(number);
        const {items} = await page.getTextContent();
        pages.push(items.map((item)=>item.str ? item.str+(item.hasEOL?'\n':' ') : '').join(''));
      }
      const text = pages.join('\n').trim().slice(0,100000);
      if(!text) throw new Error('No text found in the PDF');
      return {text,mime:'application/pdf',extension:'pdf'};
    } finally { await pdf.destroy(); }
  }
  if (!file.originalname.toLowerCase().endsWith('.txt')) throw new Error('Upload a text-based PDF or UTF-8 TXT file');
  const text = new TextDecoder('utf-8', {fatal:true}).decode(file.buffer).trim().slice(0,100000);
  if (!text || text.includes('\x00')) throw new Error('The TXT file is empty or invalid');
  return {text,mime:'text/plain',extension:'txt'};
}
