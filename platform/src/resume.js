const tokens = (text) => String(text ?? '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]{2,}/gu) || [];
const ignored = new Set('the and for are you may with our your about from that this they have has will was were can role work team into across using we their also'.split(' '));
const terms = (text) => [...new Set(tokens(text).map(term=>term.replace(/[.-]+$/g,'')).filter((term) => term && !ignored.has(term)))];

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

export function rankRoles(resumeText, jobs, preferences = {}) {
  const profile = new Set(terms(resumeText));
  const desiredTitle=terms(preferences.target_role);
  const claimed = new Set(terms([preferences.education,preferences.past_companies,preferences.skills].filter(Boolean).join(' ')));
  const intent = new Set(terms([preferences.target_role, ...(preferences.interests || [])].filter(Boolean).join(' ')));
  const parsed = jobs.map((job) => ({job, heading:terms(job.title), keywords:terms(job.description)}));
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

const escapes = {
  '\\':'\\textbackslash{}','%':'\\%','$':'\\$','#':'\\#',
  '&':'\\&','_':'\\_','{':'\\{','}':'\\}','~':'\\textasciitilde{}','^':'\\textasciicircum{}'
};
const safeTex = (value) => String(value ?? '').replace(/[\\%$#&_{}~^]/g, (character) => escapes[character]).replace(/[\r\n]+/g,' ');

export function validateDocument(value) {
  if (!value || typeof value !== 'object' || typeof value.name !== 'string' || !value.name.trim() || value.name.length>120) return false;
  if (value.template && !['classic','compact','technical'].includes(value.template)) return false;
  if (!Array.isArray(value.sections) || value.sections.length>12) return false;
  return value.sections.every((section) =>
    typeof section?.title === 'string' && section.title.length<=100
    && Array.isArray(section.entries) && section.entries.length<=25
    && section.entries.every((entry)=>typeof entry==='string'&&entry.length<=1000));
}

export function renderLatex(document) {
  if (!validateDocument(document)) throw new Error('Invalid résumé document');
  const compact=document.template==='compact';
  const technical=document.template==='technical';
  const lines = [
    compact?'\\documentclass[10pt]{article}':'\\documentclass[11pt]{article}',
    '\\usepackage[margin=0.65in]{geometry}',
    ...(technical?['\\renewcommand{\\familydefault}{\\sfdefault}']:[]),
    ...(compact?['\\setlength{\\parskip}{0pt}']:[]),
    '\\pagestyle{empty}',
    '\\begin{document}',
    '{\\LARGE\\bfseries '+safeTex(document.name)+'}\\par'
  ];
  for (const section of document.sections) {
    lines.push('\\section*{'+safeTex(section.title)+'}');
    if (!section.entries.length) continue;
    lines.push('\\begin{itemize}');
    if(compact)lines.push('\\setlength{\\itemsep}{0pt}');
    for (const entry of section.entries) lines.push('\\item '+safeTex(entry));
    lines.push('\\end{itemize}');
  }
  lines.push('\\end{document}', '');
  return lines.join('\n');
}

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
