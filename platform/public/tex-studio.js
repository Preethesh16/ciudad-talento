import {applyDesign,initialStyle,sectionNames} from './latex-style.js';
import {createProof} from './tex-proof.js';
import {renderLatex} from './latex-document.js';

export function setupTexStudio(currentDocument){
  const byId=id=>document.getElementById(id);
  const source=byId('texSource'),compile=byId('compileTex'),cancel=byId('cancelTex');
  const status=byId('compileStatus'),preview=byId('texPreview'),download=byId('compiledDownload');
  const highlight=byId('texHighlight');
  function paint(){
    const fragment=document.createDocumentFragment();
    for(const token of source.value.split(/(%[^\n]*|\\[A-Za-z@]+|[{}])/g)){
      if(!token)continue;
      if(!/^[%\\{}]/.test(token)){fragment.append(token);continue;}
      const span=document.createElement('span');span.textContent=token;
      span.className=token[0]==='%'?'texComment':token[0]==='\\'?'texCommand':'texBrace';fragment.append(span);
    }
    highlight.replaceChildren(fragment);highlight.append('\n');
    highlight.scrollTop=source.scrollTop;highlight.scrollLeft=source.scrollLeft;
  }
  source.addEventListener('scroll',()=>{highlight.scrollTop=source.scrollTop;highlight.scrollLeft=source.scrollLeft;});
  source.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();compile.click();}});
  const proof=createProof(preview);
  let worker,timer,url,prior,style={...initialStyle},generation=0;
  const starter=renderLatex({name:'Your name',sections:[{title:'Experience',entries:['Add your experience here.']},{title:'Projects',entries:['Add your project here.']},{title:'Skills',entries:['Add your skills here.']}]});
  source.value=starter;paint();
  const prompt=byId('stylePrompt'),apply=byId('designTex'),undo=byId('undoTex'),feedback=byId('designStatus');
  function discardUndo(){prior=null;undo.disabled=true;}
  apply.onclick=async()=>{
    if(!prompt.value.trim()){prompt.focus();return;}
    const original=source.value,req=++generation;apply.disabled=true;feedback.textContent='Designing your layout…';
    try{
      const response=await fetch('/api/tools/latex-design',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:prompt.value,previous:style,sections:sectionNames(original).slice(0,40)})});
      const next=await response.json();if(!response.ok)throw Error(next.error||'The model is unavailable.');
      if(req!==generation||original!==source.value){if(req===generation)feedback.textContent='Your source changed. Apply again to use the latest version.';return;}
      const edited=applyDesign(original,next);
      prior={source:original,style};undo.disabled=false;style=next;source.value=edited;changed();
      feedback.textContent=[next.font,next.spacing,next.columns+' column'+(next.columns==='two'?'s':''),next.marginMm+' mm margins'].join(' · ');
      compile.click();
    }catch(error){if(req===generation)feedback.textContent=error.message;}
    finally{if(req===generation)apply.disabled=false;}
  };
  undo.onclick=()=>{if(!prior)return;source.value=prior.source;style=prior.style;discardUndo();changed();feedback.textContent='Previous style restored.';compile.click();};
  function stop(){
    clearTimeout(timer);worker?.terminate();worker=null;
    cancel.hidden=true;compile.disabled=!source.value.trim();
  }
  function clearPdf(){
    preview.hidden=download.hidden=true;
    proof.clear();download.removeAttribute('href');
    if(url)URL.revokeObjectURL(url);
    url=null;
  }
  function changed(){stop();clearPdf();paint();status.textContent='';}
  source.addEventListener('input',()=>{discardUndo();changed();});
  cancel.onclick=()=>{stop();status.textContent='Compilation cancelled.';};
  byId('generateTex').onclick=()=>{
    const doc=currentDocument();
    if(!doc.sections.length){status.textContent='Choose a résumé or enter your draft above.';return;}
    if(!doc.name){status.textContent='Save your name in Profile first.';return;}
    if(source.value&&source.value!==starter&&!confirm('Replace the LaTeX source with the current résumé draft?'))return;
    try{source.value=renderLatex(doc);style={...initialStyle};discardUndo();changed();feedback.textContent='Résumé draft loaded.';}catch{status.textContent='Check your draft sections and entry lengths before generating LaTeX.';}
  };
  compile.onclick=()=>{
    changed();compile.disabled=true;cancel.hidden=false;
    status.textContent='Loading TeX on this device…';
    const base='/vendor/busytex/';
    const packages=['texlive-basic','ubuntu-texlive-latex-base','ubuntu-texlive-latex-recommended'].map(n=>base+n+'.js');
    const fail=message=>{stop();status.textContent=message;};
    try{
      worker=new Worker(base+'busytex_worker.js');
      worker.onerror=()=>fail('Could not run the TeX engine. Retry or check available browser memory.');
      worker.onmessage=async({data})=>{
        if(data.initialized){
          status.textContent='Compiling résumé…';
          worker.postMessage({files:[{path:'resume.tex',contents:source.value}],main_tex_path:'resume.tex',bibtex:false,driver:'pdftex_bibtex8',verbose:'silent',data_packages_js:packages});
        }else if(data.exception||typeof data.exit_code==='number'){
          if(!data.pdf?.length||data.exit_code!==0){
            const details=String(data.log||data.exception||'').split('\n').find(line=>line.trim().startsWith('!'));
            fail(details||'Compilation failed. Check your LaTeX syntax and packages.');return;
          }
          url=URL.createObjectURL(new Blob([data.pdf],{type:'application/pdf'}));
          download.href=url;preview.hidden=download.hidden=false;
          stop();status.textContent='PDF ready.';
          const renderedUrl=url;
          try{await proof.open(data.pdf);}catch{if(url===renderedUrl)status.textContent='PDF ready to download. Preview could not render.';}
        }
      };
      worker.postMessage({busytex_js:base+'busytex.js',busytex_wasm:base+'busytex.wasm',preload_data_packages_js:packages,data_packages_js:packages,texmf_local:[],preload:true});
      timer=setTimeout(()=>fail('Compilation timed out. Retry or simplify your document.'),180000);
    }catch{fail('This browser could not start the compiler.');}
  };
  return (doc)=>{
    generation++;apply.disabled=false;discardUndo();style={...initialStyle};feedback.textContent='';
    try{source.value=doc?.sections?.length?renderLatex({...doc,name:doc.name||'Your name'}):starter;}catch{source.value=starter;}
    changed();
  };
}
