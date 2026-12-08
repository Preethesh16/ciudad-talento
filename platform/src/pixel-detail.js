import {VectorTile} from '@mapbox/vector-tile';
import {PbfReader} from 'pbf';
let metadata;
const cache=new Map();
// Descendant display tiles share the same native vector tile above zoom 14.
const featureBounds = new WeakMap();
function layerBounds(layer) {
  let boxes = featureBounds.get(layer);
  if (!boxes) {
    boxes = new Int32Array(layer.length * 4);
    for (let i = 0; i < layer.length; i++) boxes.set(layer.feature(i).bbox(), i * 4);
    featureBounds.set(layer, boxes);
  }
  return boxes;
}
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
  if(cache.size>=24)cache.delete(cache.keys().next().value);
  cache.set(key,pending);return pending;
}
const roof=['#b48a64','#7a8f96','#ae8a77','#96a5a7','#9faf82','#b1a178'];
export async function drawDetail(ctx,{x,y,z},cancelled=()=>false){
  const native=Math.min(z,14),zoom=2**(z-native),tx=Math.floor(x/zoom),ty=Math.floor(y/zoom);
  const {layers}=await getTile(native,tx,ty);
  // Give tile-unload messages a turn before painting a batch of resolved siblings.
  await new Promise(resolve=>setTimeout(resolve,0));
  if(cancelled())return;
  const dx=(x-tx*zoom)*256,dy=(y-ty*zoom)*256;
  ctx.fillStyle='#aab984';ctx.fillRect(0,0,256,256);
  function each(name,paint){
    const layer=layers[name];if(!layer)return;
    const scale=256*zoom/layer.extent;
    const boxes=layerBounds(layer);
    for(let i=0;i<layer.length;i++){
      const b=i*4;
      if(boxes[b+2]*scale<dx-12||boxes[b+3]*scale<dy-12||
         boxes[b]*scale>dx+268||boxes[b+1]*scale>dy+268)continue;
      const f=layer.feature(i),path=new Path2D();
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
  let canopy;
  function foliage(p){
    if(!canopy){
      const stamp=typeof OffscreenCanvas==='function'?new OffscreenCanvas(16,32):document.createElement('canvas');
      stamp.width=16;stamp.height=32;
      const brush=stamp.getContext('2d');
      brush.fillStyle='#8fab65';brush.fillRect(0,0,16,32);
      for(const [xx,yy] of [[4,2],[12,18],[-4,18]]){
        brush.fillStyle='#4c6b60';brush.fillRect(xx+1,yy+1,7,6);
        brush.fillStyle='#527e60';brush.fillRect(xx,yy,6,5);
        brush.fillStyle='#85a87b';brush.fillRect(xx+1,yy-1,4,3);
      }
      canopy=ctx.createPattern(stamp,'repeat');
    }
    fill(p,canopy);
  }
  each('landuse',(p,f)=>fill(p,f.properties.class==='residential'?'#c8c298':'#b9bf8e'));
  each('landcover',(p,f)=>{if(['wood','grass'].includes(f.properties.class))foliage(p)});
  each('park',foliage);each('water',p=>{fill(p,'#427e96');stroke(p,'#77a7a0',1.2)});each('waterway',p=>stroke(p,'#77a7a0',1.5));
  const roads=new Map();
  each('transportation',(p,f)=>{
    if(f.type!==2)return;
    const k=f.properties.class,major=['motorway','trunk','primary','secondary'].includes(k);
    const width=(major?3.6:['tertiary','minor'].includes(k)?2:.9)*Math.min(2.8,Math.max(.6,2**((z-13)/3)));
    if(!roads.has(width))roads.set(width,{path:new Path2D(),major});
    roads.get(width).path.addPath(p);
  });
  for(const [width,{path}] of roads)stroke(path,'#b49b75',width+2.5);
  for(const [width,{path,major}] of roads)stroke(path,major?'#f8d891':'#fbedd1',width);
  const buildings=new Path2D(),roofs=roof.map(()=>new Path2D());
  each('building',(p,f,i)=>{
    if(f.type!==3)return;
    buildings.addPath(p);
    roofs[(f.id??i)%roof.length].addPath(p);
  });
  ctx.save();ctx.translate(2,3);ctx.fillStyle='#3f595e';ctx.fill(buildings);ctx.restore();
  roofs.forEach((path,i)=>{ctx.fillStyle=roof[i];ctx.fill(path)});
  stroke(buildings,'#506a6c',.7);
  // Label only named geometry. Leave space at tile edges and between road labels.
  const names=layers[z>=15?'transportation_name':'place'];
  if(!names)return;
  const occupied=[];
  const nameBounds=layerBounds(names),labelScale=256*zoom/names.extent;
  for(let i=0;i<names.length&&occupied.length<4;i++){
    const b=i*4;
    if(nameBounds[b+2]*labelScale<dx||nameBounds[b+3]*labelScale<dy||
       nameBounds[b]*labelScale>dx+256||nameBounds[b+1]*labelScale>dy+256)continue;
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
    ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle='#172832';ctx.strokeText(name,px,py);ctx.fillStyle='#c7d9c7';ctx.fillText(name,px,py);
  }
}
