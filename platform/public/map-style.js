import {regionPaths,bounds} from './region.js';
const outlines = new Map();
function clipToRegion(ctx, z, left, top) {
  if (!outlines.has(z)) {
    const polygons = regionPaths(z);
    const origin = polygons[0][0][0];
    const path = new Path2D();
    for (const polygon of polygons) for (const ring of polygon) {
      ring.forEach(({x,y}, i) => i
        ? path.lineTo(x-origin.x, y-origin.y)
        : path.moveTo(x-origin.x, y-origin.y));
      path.closePath();
    }
    outlines.set(z, {origin, path});
  }
  const {origin, path} = outlines.get(z);
  ctx.translate(origin.x-left, origin.y-top);
  ctx.clip(path, 'evenodd');
  ctx.translate(left-origin.x, top-origin.y);
}

const workers = [];
const parallelism = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
let nextId = 0, workerDisabled = false;
const pending = new Map();
function tileWorker(coords) {
  if (workerDisabled || typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return null;
  const slot = (coords.x + 3 * coords.y) % parallelism;
  if (workers[slot]) return workers[slot];
  let worker;
  try {
    worker = new Worker('/pixel-worker.js', {type:'module'});
    workers[slot] = worker;
    worker.onmessage = ({data}) => {
      const task = pending.get(data.id);
      if (!task) { data.bitmap?.close(); return; }
      pending.delete(data.id);
      if (data.bitmap) task.resolve(data.bitmap);
      else task.reject(new Error('Vector tile unavailable'));
    };
    worker.onerror = () => {
      workerDisabled = true;
      for (const w of workers) w?.terminate();
      workers.length = 0;
      for (const task of pending.values()) task.reject(new Error('Tile worker unavailable'));
      pending.clear();
    };
  } catch { workerDisabled = true; }
  return worker;
}

async function paintDetail(ctx, coords, size, signal) {
  const renderer = tileWorker(coords);
  if (renderer) {
    const id = ++nextId;
    const abort = () => {
      renderer.postMessage({id, cancel:true});
      pending.get(id)?.reject(new DOMException('Tile discarded','AbortError'));
      pending.delete(id);
    };
    try {
      const bitmap = await new Promise((resolve, reject) => {
        pending.set(id, {resolve, reject});
        signal.addEventListener('abort', abort, {once:true});
        renderer.postMessage({id, x:coords.x, y:coords.y, z:coords.z, size});
      });
      try { if (!signal.aborted) ctx.drawImage(bitmap, 0, 0, 256, 256); }
      finally { bitmap.close(); }
      return;
    } catch (error) {
      if (!workerDisabled || signal.aborted) throw error;
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }
  const {drawDetail} = await import('./pixel-detail.bundle.js');
  if (!signal.aborted) await drawDetail(ctx, coords, () => signal.aborted);
}

function loadImage(url){
  return new Promise((resolve,reject)=>{
    const image=new Image();image.crossOrigin='anonymous';
    image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Map image unavailable'));image.src=url;
  });
}
// Reuse fully rendered pixels when the user pans back across a tile.
const rendered = new Map();
let renderedBytes = 0;
function remember(key,tile) {
  if (rendered.has(key)) return;
  rendered.set(key,tile);
  renderedBytes += tile.width * tile.height * 4;
  while (renderedBytes > 20 * 1024 * 1024) {
    const oldest = rendered.keys().next().value, old = rendered.get(oldest);
    rendered.delete(oldest);
    renderedBytes -= old.width * old.height * 4;
  }
}
let overview;
const artworkBounds=[[13.074,77.473],[12.875,77.835]];
const RegionTiles=L.GridLayer.extend({
  createTile(coords,done){
    const tile=document.createElement('canvas'),dpr=Math.min(2,window.devicePixelRatio||1);
    tile.width=tile.height=Math.round(256*dpr);
    const ctx=tile.getContext('2d');ctx.scale(tile.width/256,tile.height/256);
    const left=coords.x*256,top=coords.y*256;
    const cancel=new AbortController();
    tile.cancelRender=()=>cancel.abort();
    const key=[coords.z,coords.x,coords.y,tile.width].join('/');
    const cached=this.options.theme==='pixel' && rendered.get(key);
    if(cached){
      rendered.delete(key);rendered.set(key,cached);
      ctx.drawImage(cached,0,0,256,256);tile.dataset.source=cached.dataset.source;
      queueMicrotask(()=>{if(!cancel.signal.aborted)done(null,tile)});
      return tile;
    }
    clipToRegion(ctx,coords.z,left,top);
    const draw=async()=>{
      const street=async()=>{
        const image=await loadImage('https://tile.openstreetmap.org/'+[coords.z,coords.x,coords.y].join('/')+'.png');
        if(this.options.theme==='pixel')ctx.filter='saturate(.72) brightness(.9)';
        ctx.drawImage(image,0,0,256,256);
        ctx.filter='none';
      };
      if(this.options.theme==='street'){await street();return;}
      const [a,b]=artworkBounds.map(p=>L.CRS.EPSG3857.latLngToPoint(L.latLng(p),coords.z));
      const overlaps=coords.z<=14&&a.x<left+256&&b.x>left&&a.y<top+256&&b.y>top;
      const covered=overlaps&&a.x<=left&&b.x>=left+256&&a.y<=top&&b.y>=top+256;
      if(!covered){
        try{
          await paintDetail(ctx,coords,tile.width,cancel.signal);
          tile.dataset.source='vector';
        }catch{
          if(cancel.signal.aborted)return;
          try{
            await street();
            tile.dataset.source='street-fallback';
          }catch(error){
            // The bundled artwork is available even if both live tile sources fail.
            if(!overlaps)throw error;
          }
        }
      }
      if(overlaps){
        overview??=loadImage('/maps/bengaluru-city.webp').catch(e=>{overview=null;throw e});
        const img=await overview;
        ctx.imageSmoothingEnabled=false;ctx.drawImage(img,a.x-left,a.y-top,b.x-a.x,b.y-a.y);
        if(covered)tile.dataset.source='illustration';
      }
    };
    draw().then(()=>{
      if(cancel.signal.aborted)return;
      if(tile.dataset.source==='vector'||tile.dataset.source==='illustration')remember(key,tile);
      done(null,tile);
    },err=>{if(!cancel.signal.aborted)done(err,tile)});
    return tile;
  }
});
export function setupMapStyle(map){
  const select=document.getElementById('mapStyle');
  const requested=new URL(location.href).searchParams.get('theme');
  let saved,layer;
  try{saved=localStorage.getItem('ciudad-map-style')}catch{}
  select.value=(requested||saved)==='street'?'street':'pixel';
  function update(){
    layer?.remove();
    const theme=select.value;
    document.body.dataset.theme=theme;
    const credit='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://github.com/samashti/KGIS">KGIS boundary</a>';
    layer=new RegionTiles({theme,bounds,noWrap:true,minZoom:8,maxZoom:19,keepBuffer:2,updateWhenZooming:false,updateWhenIdle:true,
      attribution:theme==='pixel'?'<a href="https://openfreemap.org/">OpenFreeMap</a> · OpenMapTiles · '+credit:credit}).on('tileunload',({tile})=>tile.cancelRender?.()).addTo(map);
  }
  map.on('zoomend',()=>{
    for(const [key,entry] of Object.entries(layer?._tiles||{})){
      if(entry.coords.z!==map.getZoom()&&!entry.loaded)layer._removeTile(key);
    }
  });
  select.onchange=()=>{
    update();
    const url=new URL(location.href);
    url.searchParams.set('theme',select.value);
    history.replaceState(null,'',url);
    try{localStorage.setItem('ciudad-map-style',select.value)}catch{}
  };
  update();
}
