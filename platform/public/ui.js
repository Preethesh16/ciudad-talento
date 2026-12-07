export function element(tag,text='',parent){
  const node=document.createElement(tag);
  node.textContent=text;
  if(parent)parent.append(node);
  return node;
}

export function link(label,url,parent){
  if(typeof url!=='string'||!url.trim())return;
  let target;
  try{target=new URL(url,location.origin)}catch{return}
  if(!['https:','http:'].includes(target.protocol))return;
  const anchor=element('a',label,parent);
  anchor.href=target.href;
  if(target.origin!==location.origin){
    anchor.target='_blank';
    anchor.rel='noopener noreferrer';
  }
  return anchor;
}

export async function get(url){
  const response=await fetch(url);
  if(!response.ok)throw Object.assign(Error('Request failed'),{status:response.status});
  return response.json();
}

export function icon(name){
  const image=element('img');
  image.src='/pixel-icons/'+name+'.svg';
  image.alt='';
  image.width=18;
  image.height=18;
  return image;
}
