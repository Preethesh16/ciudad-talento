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
    '\\usepackage{lmodern}',
    '\\usepackage[margin=0.65in]{geometry}',
    ...(technical?['\\renewcommand{\\familydefault}{\\sfdefault}']:[]),
    ...(compact?['\\setlength{\\parskip}{0pt}']:[]),
    '\\renewcommand{\\labelitemi}{$\\bullet$}',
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
