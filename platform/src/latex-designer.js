// The model proposes presentation settings. All résumé text stays in the editor.
const enums={
  font:['serif','sans','monospace'],spacing:['compact','balanced','airy'],
  headings:['plain','rule','uppercase'],columns:['one','two'],bullet:['dot','dash','square']
};
const properties=Object.fromEntries(Object.entries(enums).map(([key,values])=>[key,{type:'string',enum:values}]));
properties.accent={type:'string',pattern:'^[0-9A-Fa-f]{6}$'};
properties.marginMm={type:'integer',minimum:10,maximum:32};
properties.firstSection={type:'string',maxLength:80};
export async function designLatex({prompt,previous,sections},env){
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1600||!Array.isArray(sections)||sections.length>40||sections.some(s=>typeof s!=='string'||s.length>100))throw Error('Invalid design request');
  if(!env.LATEX_MODEL_URL)throw Error('The résumé design model is offline.');
  const endpoint=new URL(env.LATEX_MODEL_URL);
  const loopback=['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if(!loopback&&endpoint.protocol!=='https:')throw Error('Secure model endpoint required');
  const spec={type:'object',properties,additionalProperties:false,required:Object.keys(properties)};
  const response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(100000),
    headers:{'Content-Type':'application/json',...(env.LATEX_MODEL_KEY?{Authorization:'Bearer '+env.LATEX_MODEL_KEY}:{})},
    body:JSON.stringify({model:env.LATEX_MODEL_NAME||'resume-designer',temperature:0,max_tokens:240,
      response_format:{type:'json_schema',json_schema:{name:'resume_design',strict:true,schema:spec}},
      messages:[{role:'system',content:'You are a professional resume typesetter. Interpret the style request as a complete plan. Preserve existing choices unless the user requests changes. Use a six-digit hex accent without #. ATS or single-column means one column. For projects first, choose the exact provided heading. Otherwise firstSection is empty. Compact layouts use narrow margins. Output only the schema.'},
      {role:'user',content:JSON.stringify({previous,sections,request:prompt})}]})});
  if(!response.ok)throw Error('The résumé design model is unavailable.');
  const plan=JSON.parse((await response.json()).choices[0].message.content);
  if(Object.entries(enums).some(([k,values])=>!values.includes(plan[k]))||!/^[a-f0-9]{6}$/i.test(plan.accent)||!Number.isInteger(plan.marginMm)||plan.marginMm<10||plan.marginMm>32)throw Error('The model returned an invalid design. Try a more specific request.');
  if(!sections.includes(plan.firstSection))plan.firstSection='';
  return plan;
}
