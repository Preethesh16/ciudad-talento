import {VectorTile} from '@mapbox/vector-tile';
import {PbfReader} from 'pbf';
let metadata;
const cache=new Map();
async function getTile(z,x,y){
  const key=[z,x,y].join('/');
  if(cache.has(key))return cache.get(key);
  const pending=(async()=>{
    metadata??=fetch('https://tiles.openfreemap.org/planet').then(r=>{if(!r.ok)throw Error('Tile index');return r.json()}).catch(e=>{metadata=null;throw e});
    const url=(await metadata).tiles[0].replace('{z}',z).replace('{x}',x).replace('{y}',y);
    const res=await fetch(url);
    if(!res.ok)throw Error('Vector tile');
    return new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer())));
  })().catch(e=>{cache.delete(key);throw e});
  if(cache.size>=100)cache.delete(cache.keys().next().value);
  cache.set(key,pending);return pending;
}
const roof=['#e1bf92','#c9d3bc','#d59c80','#bab8ce','#a6c6c0','#dfcba8'];
export async function drawDetail(ctx,{x,y,z}){
  const native=Math.min(z,14),zoom=2**(z-native),tx=Math.floor(x/zoom),ty=Math.floor(y/zoom);
  const {layers}=await getTile(native,tx,ty);
  const dx=(x-tx*zoom)*256,dy=(y-ty*zoom)*256;
  ctx.fillStyle='#d1d6b4';ctx.fillRect(0,0,256,256);
  function each(name,paint){
    const layer=layers[name];if(!layer)return;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i),scale=256*zoom/f.extent;
      const [a,b,c,d]=f.bbox();
      if(c*scale<dx-12||d*scale<dy-12||a*scale>dx+268||b*scale>dy+268)continue;
      const path=new Path2D();
      for(const line of f.loadGeometry()){
        for(let j=0;j<line.length;j++){
          const px=Math.round((line[j].x*scale-dx)*2)/2,py=Math.round((line[j].y*scale-dy)*2)/2;
          if(j===0)path.moveTo(px,py);else path.lineTo(px,py);
        }
        if(f.type===3)path.closePath();
      }
      paint(path,f,i);
    }
  }
  const fill=(p,color)=>{ctx.fillStyle=color;ctx.fill(p,'evenodd')};
  const stroke=(p,color,width)=>{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(p)};
  function foliage(p){
    fill(p,'#91b880');ctx.save();ctx.clip(p,'evenodd');
    for(let yy=2;yy<256;yy+=16)for(let xx=(yy%32?4:12);xx<256;xx+=16){
      ctx.fillStyle='#638f70';ctx.fillRect(xx,yy,5,4);ctx.fillStyle='#a5c98e';ctx.fillRect(xx+1,yy-1,3,2);
    }
    ctx.restore();
  }
  each('landuse',(p,f)=>fill(p,f.properties.class==='residential'?'#d9d7bf':'#c3cdad'));
  each('landcover',(p,f)=>{if(['wood','grass'].includes(f.properties.class))foliage(p)});
  each('park',foliage);each('water',(p)=>fill(p,'#79b9bc'));each('waterway',p=>stroke(p,'#79b9bc',1.5));
  const roads=[];
  each('transportation',(p,f)=>{
    if(f.type!==2)return;
    const k=f.properties.class,major=['motorway','trunk','primary','secondary'].includes(k);
    const w=(major?3.6:['tertiary','minor'].includes(k)?2:.9)*Math.min(2.8,Math.max(.6,2**((z-13)/3)));
    roads.push({p,w,major});
  });
  for(const {p,w} of roads)stroke(p,'#a69e85',w+1.4);
  for(const {p,w,major} of roads)stroke(p,major?'#f2ca8c':'#f7e8c9',w);
  each('building',(p,f,i)=>{
    if(f.type!==3)return;
    ctx.save();ctx.translate(1,2);fill(p,'#9a9987');ctx.restore();
    fill(p,roof[(f.id??i)%roof.length]);stroke(p,'#8f9082',.8);
  });
  // Label only named geometry. Leave space at tile edges and between road labels.
  const names=layers[z>=15?'transportation_name':'place'];
  if(!names)return;
  const occupied=[];
  for(let i=0;i<names.length&&occupied.length<4;i++){
    const f=names.feature(i),name=f.properties['name:en']||f.properties.name;
    if(!name||name.length>32)continue;
    const line=f.loadGeometry()[0];if(!line?.length)continue;
    const scale=256*zoom/f.extent;
    const anchor=line[Math.floor(line.length/2)];
    const px=anchor.x*scale-dx,py=anchor.y*scale-dy;
    ctx.font='600 11px system-ui,sans-serif';
    const half=ctx.measureText(name).width/2+3;
    if(px-half<2||px+half>254||py<12||py>247||occupied.some(o=>Math.abs(o.y-py)<18&&Math.abs(o.x-px)<o.half+half))continue;
    occupied.push({x:px,y:py,half});
    ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle='#f7edd0';ctx.strokeText(name,px,py);ctx.fillStyle='#504e42';ctx.fillText(name,px,py);
  }
}
