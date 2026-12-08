const begin='% CT-DESIGN-BEGIN',end='% CT-DESIGN-END';
export const initialStyle={font:'serif',spacing:'balanced',headings:'plain',columns:'one',bullet:'dot',accent:'233B35',marginMm:18,firstSection:''};
export const sectionNames=source=>[...source.matchAll(/^[ \t]*\\section\*?\{([^{}\n]+)\}/gm)].map(match=>match[1]);
export function applyDesign(source,plan){
  const start=source.indexOf(begin),finish=source.indexOf(end,start);
  if(start>=0&&finish>start)source=source.slice(0,start)+source.slice(finish+end.length).replace(/^\n/,'');
  const pos=source.indexOf('\\begin{document}');
  if(pos<0)throw Error('Add a document body before applying a style.');
  const font={serif:'rmdefault',sans:'sfdefault',monospace:'ttdefault'}[plan.font];
  const gap={compact:'.65',balanced:'1.10',airy:'1.65'}[plan.spacing];
  const mark={dot:'$\\bullet$',dash:'--',square:'\\rule{.5ex}{.5ex}'}[plan.bullet];
  const rgb=[0,2,4].map(i=>(parseInt(plan.accent.slice(i,i+2),16)/255).toFixed(3)).join(',');
  const block=[begin,'\\usepackage{geometry,color}', '\\geometry{margin='+plan.marginMm+'mm}',
    '\\definecolor{ctaccent}{rgb}{'+rgb+'}','\\renewcommand{\\familydefault}{\\'+font+'}',
    '\\renewcommand{\\labelitemi}{'+mark+'}', '\\setlength{\\parskip}{'+gap+'ex}',
    '\\makeatletter','\\renewcommand{\\section}{\\@startsection{section}{1}{0pt}{-'+gap+'ex}{.4ex}{\\large\\bfseries\\color{ctaccent}'+(plan.headings==='uppercase'?'\\MakeUppercase':'')+'}}','\\makeatother',
    ...(plan.columns==='two'?['\\AtBeginDocument{\\twocolumn}']:[]),end,''].join('\n');
  let body=source.slice(pos).replaceAll('% CT-RULE\n\\noindent\\rule{\\linewidth}{0.4pt}\\par\n','');
  if(plan.firstSection){
    const matches=[...body.matchAll(/^[ \t]*\\section\*?\{([^{}\n]+)\}/gm)],i=matches.findIndex(m=>m[1]===plan.firstSection);
    const endBody=body.lastIndexOf('\\end{document}');
    if(i>0&&endBody>matches[i].index){const a=matches[i].index,b=matches[i+1]?.index??endBody;body=body.slice(0,matches[0].index)+body.slice(a,b).trimEnd()+'\n'+body.slice(matches[0].index,a)+body.slice(b);}
  }
  if(plan.headings==='rule')body=body.replace(/^(\s*\\section\*?\{[^{}\n]+\}[^\S\n]*\n)/gm,'$1% CT-RULE\n\\noindent\\rule{\\linewidth}{0.4pt}\\par\n');
  return source.slice(0,pos)+block+body;
}
