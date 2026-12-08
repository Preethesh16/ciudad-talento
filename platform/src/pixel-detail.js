import {streetZoom} from '../public/map-zoom.js';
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
    if(z<=10){
      const response=await fetch('/maps/overview/'+key+'.pbf');
      if(!response.ok)throw Error('Regional overview unavailable');
      return new VectorTile(new PbfReader(new Uint8Array(await response.arrayBuffer())));
    }
    metadata??=fetch('https://tiles.openfreemap.org/planet',{signal:AbortSignal.timeout(6000)}).then(r=>{if(!r.ok)throw Error('Tile index');return r.json()}).catch(e=>{metadata=null;throw e});
    const url=(await metadata).tiles[0].replace('{z}',z).replace('{x}',x).replace('{y}',y);
    const res=await fetch(url,{signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error('Vector tile');
    return new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer())));
  })().catch(e=>{cache.delete(key);throw e});
  if(cache.size>=24)cache.delete(cache.keys().next().value);
  cache.set(key,pending);return pending;
}
const terrainImages=new Map();
function loadTerrain(style){
  if(!terrainImages.has(style))terrainImages.set(style,Promise.all(['town','meadow','forest','lake'].map(async name=>{
    const response=await fetch('/maps/'+style+'-'+name+'.png');
    if(!response.ok)throw Error('City artwork unavailable');
    return [name,await createImageBitmap(await response.blob())];
  })).then(Object.fromEntries).catch(error=>{terrainImages.delete(style);throw error}));
  return terrainImages.get(style);
}
export async function drawDetail(ctx,{x,y,z},cancelled=()=>false){
  let zoom=2**Math.max(0,z-14), layers, overviewFallback=false;
  try{
    ({layers}=await getTile(Math.min(z,14),Math.floor(x/zoom),Math.floor(y/zoom)));
  }catch(error){
    if(z<=10||cancelled())throw error;
    overviewFallback=true;
    zoom=2**(z-10);
    ({layers}=await getTile(10,Math.floor(x/zoom),Math.floor(y/zoom)));
  }
  const tx=Math.floor(x/zoom),ty=Math.floor(y/zoom);
  // Give tile-unload messages a turn before painting a batch of resolved siblings.
  await new Promise(resolve=>setTimeout(resolve,0));
  if(cancelled())return;
  const dx=(x-tx*zoom)*256,dy=(y-ty*zoom)*256;
  const street=z>=streetZoom;
  const images=street?{}:await loadTerrain('atlas');
  const size=z<13?.5:1;
  const terrain=street?{town:'#ddd4b8',meadow:'#c5ccaa',forest:'#98b681',lake:'#568e9c'}:Object.fromEntries(Object.entries(images).map(([name,image])=>{
    const pattern=ctx.createPattern(image,'repeat');
    // Canvas sampling loses pixel precision at full world coordinates near zoom 19.
    const phaseX=(x*256)%(image.width*size),phaseY=(y*256)%(image.height*size);
    pattern.setTransform(new DOMMatrix().translate(-phaseX,-phaseY).scale(size));
    return [name,pattern];
  }));
  ctx.imageSmoothingEnabled=false;
  ctx.fillStyle=terrain.meadow;ctx.fillRect(0,0,256,256);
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
  each('landuse',(p,f)=>fill(p,['residential','commercial','industrial','retail'].includes(f.properties.class)?terrain.town:terrain.meadow));
  each('landcover',(p,f)=>{if(f.properties.class==='wood')fill(p,terrain.forest)});
  each('park',p=>fill(p,terrain.forest));each('water',p=>{fill(p,terrain.lake);stroke(p,'#77a7a0',1.2)});each('waterway',p=>stroke(p,'#77a7a0',1.5));
  if(street){
    const roofs=['#bba08a','#acaca0','#b49c8b','#c2af94'];
    each('building',(path,feature,index)=>{
      if(feature.type!==3)return;
      fill(path,roofs[(feature.id??index)%roofs.length]);
      stroke(path,'#928978',.8);
    });
  }
  const roads=new Map(),metroTracks=new Path2D();
  each('transportation',(p,f)=>{
    if(f.type!==2)return;
    if(['subway','light_rail'].includes(f.properties.subclass)){
      metroTracks.addPath(p);return;
    }
    const k=f.properties.class,major=['motorway','trunk','primary','secondary'].includes(k);
    if(!street&&!major&&k!=='tertiary')return;
    const width=(major?3.6:['tertiary','minor'].includes(k)?2:.9)*Math.min(2.8,Math.max(.6,2**((z-13)/3)));
    if(!roads.has(width))roads.set(width,{path:new Path2D(),major});
    roads.get(width).path.addPath(p);
  });
  if(street)for(const [width,{path}] of roads)stroke(path,'#ded5b9',width+5);
  for(const [width,{path}] of roads)stroke(path,'#b49b75',width+(street?2.5:.9));
  for(const [width,{path,major}] of roads)stroke(path,major?'#f8d891':'#fbedd1',width);
  stroke(metroTracks,'#685c79',4);
  stroke(metroTracks,'#d3b4d0',2);
  // Label only named geometry. Leave space at tile edges and between road labels.
  const names=layers[z>=15?'transportation_name':'place'];
  if(!names)return overviewFallback;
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
  return overviewFallback;
}
