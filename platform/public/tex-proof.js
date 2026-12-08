// Draw the actual compiled bytes, including on browsers without a PDF plug-in.
export function createProof(panel){
  const canvas=panel.querySelector('canvas'),prev=document.getElementById('proofPrev'),next=document.getElementById('proofNext'),count=document.getElementById('proofPage');
  let doc,task,pageNumber=1,revision=0;
  async function draw(){
    const version=++revision;
    task?.cancel();
    if(!doc)return;
    prev.disabled=pageNumber===1;next.disabled=pageNumber===doc.numPages;
    count.textContent=pageNumber+' / '+doc.numPages;
    const page=await doc.getPage(pageNumber);if(version!==revision)return;
    const bounds=page.getViewport({scale:1});
    const scale=Math.min(2,window.devicePixelRatio||1)*Math.max(240,panel.clientWidth-24)/bounds.width;
    const viewport=page.getViewport({scale});
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    task=page.render({canvasContext:canvas.getContext('2d'),viewport});
    try{await task.promise;}catch(error){if(version===revision)throw error;}
  }
  prev.onclick=()=>{if(pageNumber>1){pageNumber--;void draw();}};
  next.onclick=()=>{if(doc&&pageNumber<doc.numPages){pageNumber++;void draw();}};
  function clear(){revision++;task?.cancel();task=null;doc?.destroy();doc=null;pageNumber=1;count.textContent='';canvas.width=0;canvas.height=0;}
  return {clear,async open(bytes){
    clear();const version=revision;
    const pdfjs=await import('./pdf-assets/reader/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc='/pdf-assets/reader/pdf.worker.min.mjs';
    const loaded=await pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false}).promise;
    if(version!==revision){await loaded.destroy();return;}
    doc=loaded;await draw();
  }};
}
