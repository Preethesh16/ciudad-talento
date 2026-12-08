import {pipeline,env} from './inference/transformers.min.js';
env.allowRemoteModels=false;
env.localModelPath='/models/';
env.backends.onnx.wasm.wasmPaths='/inference/';
env.backends.onnx.wasm.numThreads=1;
let model;
self.onmessage=async({data})=>{
  try{
    model??=pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2',{quantized:true}).catch(e=>{model=null;throw e});
    const encode=await model;
    const options={pooling:'mean',normalize:true};
    const query=await encode(data.target.slice(0,1500),options);
    const ranked=[];
    for(let i=0;i<data.facts.length;i+=6){
      const batch=data.facts.slice(i,i+6);
      const output=await encode(batch.map(f=>f.text.slice(0,900)),options);
      const dim=query.data.length;
      for(const [k,fact] of batch.entries()){
        let score=0;
        for(let n=0;n<dim;n++)score+=query.data[n]*output.data[k*dim+n];
        ranked.push({...fact,score});
      }
    }
    const ordered=ranked.sort((a,b)=>b.score-a.score);
    self.postMessage({rows:data.mode==='shortlist'?ordered:ordered.filter(row=>row.score>.2).slice(0,4)});
  }catch{self.postMessage({error:'The on-device model could not run. Check the connection and try again in an up-to-date browser.'});}
};
