// Load the PDF engine and typefaces on export. Candidate data stays in this browser.
const assetRoot='/pdf-assets/';
let engine;
const fontsCached=new Map();
function loadEngine(){
  if(!engine)engine=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=assetRoot+'pdfmake.min.js';
    script.onload=()=>resolve(window.pdfMake);
    script.onerror=()=>{script.remove();engine=null;reject(Error('The PDF engine could not load. Try again.'))};
    document.head.append(script);
  });
  return engine;
}
function encodedFont(filename){
  if(!fontsCached.has(filename)){
    const pending=fetch(assetRoot+filename).then(async response=>{
      if(!response.ok)throw Error('The PDF typeface could not load. Try again.');
      const blob=await response.blob();
      return new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
        reader.onerror=()=>reject(Error('Unable to read the PDF typeface.'));
        reader.readAsDataURL(blob);
      });
    }).catch(error=>{fontsCached.delete(filename);throw error});
    fontsCached.set(filename,pending);
  }
  return fontsCached.get(filename);
}
export async function downloadResumePdf(draft,company){
  const compact=draft.template==='compact';
  const base=draft.template==='technical'?'NotoSans':'NotoSerif';
  const needed=new Set([base]);
  const runs=text=>text.split(/([\u0c80-\u0cff\u200c\u200d]+|[\u0900-\u097f\u200c\u200d]+)/u).filter(Boolean).map(value=>{
    const font=/[\u0c80-\u0cff]/u.test(value)?'NotoSansKannada':/[\u0900-\u097f]/u.test(value)?'NotoSansDevanagari':base;
    needed.add(font);return {text:value,font};
  });
  const content=[{text:runs(draft.name),fontSize:23,bold:true,margin:[0,0,0,8]}];
  for(const section of draft.sections){
    content.push({text:runs(section.title),headlineLevel:1,bold:true,fontSize:compact?12:14,margin:[0,compact?6:9,0,3]});
    if(section.entries.length)content.push({ul:section.entries.map(entry=>({text:runs(entry),margin:[0,0,0,compact?1:4]}))});
  }
  const fonts={},vfs={};
  for(const family of needed)fonts[family]={normal:family+'-Regular.ttf',bold:family+'-Bold.ttf'};
  const pdf=await loadEngine();
  await Promise.all(Object.values(fonts).flatMap(faces=>Object.values(faces)).map(async name=>{vfs[name]=await encodedFont(name)}));
  const definition={pageSize:'A4',pageMargins:[44,40,44,42],defaultStyle:{font:base,fontSize:compact?9.5:10.5,lineHeight:compact?1.03:1.13},content,
    info:{title:draft.name+' — Résumé',author:draft.name},
    pageBreakBefore:(node,following)=>node.headlineLevel===1&&!following.length};
  const blob=await new Promise(resolve=>pdf.createPdf(definition,{},fonts,vfs).getBlob(resolve));
  const anchor=document.createElement('a'),url=URL.createObjectURL(blob);
  anchor.href=url;anchor.download=[draft.name,company,'résumé'].filter(Boolean).join('-').replace(/[^\p{L}\p{N}_.-]+/gu,'-')+'.pdf';
  document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
