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

let worker, nextId = 0, workerDisabled = false;
const pending = new Map();
function tileWorker() {
  if (workerDisabled || typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker('/pixel-worker.js', {type:'module'});
    worker.onmessage = ({data}) => {
      const task = pending.get(data.id);
      if (!task) { data.bitmap?.close(); return; }
      pending.delete(data.id);
      if (data.bitmap) task.resolve(data.bitmap);
      else task.reject(new Error('Vector tile unavailable'));
    };
    worker.onerror = () => {
      workerDisabled = true;
      worker.terminate();
      worker = null;
      for (const task of pending.values()) task.reject(new Error('Tile worker unavailable'));
      pending.clear();
    };
  } catch { workerDisabled = true; }
  return worker;
}

async function paintDetail(ctx, coords, size, signal) {
  const renderer = tileWorker();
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
    clipToRegion(ctx,coords.z,left,top);
    const draw=async()=>{
      const street=async()=>{
        const image=await loadImage('https://tile.openstreetmap.org/'+[coords.z,coords.x,coords.y].join('/')+'.png');
        ctx.drawImage(image,0,0,256,256);
      };
      if(this.options.theme==='street'){await street();return;}
      const [a,b]=artworkBounds.map(p=>L.CRS.EPSG3857.latLngToPoint(L.latLng(p),coords.z));
      const illustrated=coords.z>=11&&coords.z<=13&&a.x<left+256&&b.x>left&&a.y<top+256&&b.y>top;
      const covered=illustrated&&a.x<=left&&b.x>=left+256&&a.y<=top&&b.y>=top+256;
      if(!covered){
        try{await paintDetail(ctx,coords,tile.width,cancel.signal);tile.dataset.source='vector'}catch{if(cancel.signal.aborted)return;await street();tile.dataset.source='street-fallback'}
      }
      if(illustrated){
        overview??=loadImage('/maps/bengaluru-pixel.png').catch(e=>{overview=null;throw e});
        const img=await overview;
        ctx.imageSmoothingEnabled=false;ctx.drawImage(img,a.x-left,a.y-top,b.x-a.x,b.y-a.y);
        if(covered)tile.dataset.source='illustration';
      }
    };
    draw().then(()=>done(null,tile),err=>done(err,tile));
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
  select.onchange=()=>{
    update();
    const url=new URL(location.href);
    url.searchParams.set('theme',select.value);
    history.replaceState(null,'',url);
    try{localStorage.setItem('ciudad-map-style',select.value)}catch{}
  };
  update();
}
