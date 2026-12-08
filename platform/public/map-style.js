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
      if (data.bitmap) task.resolve(data);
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
      const {bitmap,overviewFallback} = await new Promise((resolve, reject) => {
        pending.set(id, {resolve, reject});
        signal.addEventListener('abort', abort, {once:true});
        renderer.postMessage({id, x:coords.x, y:coords.y, z:coords.z, size});
      });
      try { if (!signal.aborted) ctx.drawImage(bitmap, 0, 0, 256, 256); }
      finally { bitmap.close(); }
      return overviewFallback;
    } catch (error) {
      if (!workerDisabled || signal.aborted) throw error;
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }
  const {drawDetail} = await import('./pixel-detail.bundle.js');
  if (!signal.aborted) return await drawDetail(ctx, coords, () => signal.aborted);
}


// Draw the original atlas in geographic coordinates, including partial tiles at its edges.
const atlasBounds = [[13.074, 77.473], [12.875, 77.835]];
const edgeFraction = 0.055;
let cityAtlas;
function loadCityAtlas() {
  if (!cityAtlas) {
    cityAtlas = (async () => {
      const image = new Image();
      image.src = '/maps/bengaluru-pixel.png';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      context.globalCompositeOperation = 'destination-in';
      for (const [x, y] of [[canvas.width, 0], [0, canvas.height]]) {
        const fade = context.createLinearGradient(0, 0, x, y);
        fade.addColorStop(0, 'transparent');
        fade.addColorStop(edgeFraction, 'black');
        fade.addColorStop(1 - edgeFraction, 'black');
        fade.addColorStop(1, 'transparent');
        context.fillStyle = fade;
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      return canvas;
    })().catch(error => { cityAtlas = undefined; throw error; });
  }
  return cityAtlas;
}

async function paintMapTile(ctx, coords, size, signal) {
  if (coords.z < 10 || coords.z >= 15) return paintDetail(ctx, coords, size, signal);
  const [nw, se] = atlasBounds.map(point => L.CRS.EPSG3857.latLngToPoint(L.latLng(point), coords.z));
  const x = nw.x - coords.x * 256, y = nw.y - coords.y * 256;
  const width = se.x - nw.x, height = se.y - nw.y;
  if (x >= 256 || y >= 256 || x + width <= 0 || y + height <= 0) return paintDetail(ctx, coords, size, signal);

  const atlas = await loadCityAtlas().catch(() => null);
  if (!atlas) return paintDetail(ctx, coords, size, signal);
  const interior = x + width * edgeFraction <= 0 && y + height * edgeFraction <= 0 &&
    x + width * (1 - edgeFraction) >= 256 && y + height * (1 - edgeFraction) >= 256;
  const fallback = interior ? false : await paintDetail(ctx, coords, size, signal);
  if (!signal.aborted) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(atlas, x, y, width, height);
  }
  return fallback;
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
const RegionTiles=L.GridLayer.extend({
  createTile(coords,done){
    const tile=document.createElement('canvas'),dpr=Math.min(2,window.devicePixelRatio||1);
    tile.width=tile.height=Math.round(256*dpr);
    const ctx=tile.getContext('2d');ctx.scale(tile.width/256,tile.height/256);
    const left=coords.x*256,top=coords.y*256;
    const cancel=new AbortController();
    tile.cancelRender=()=>cancel.abort();
    const key=[coords.z,coords.x,coords.y,tile.width].join('/');
    const cached=rendered.get(key);
    if(cached){
      rendered.delete(key);rendered.set(key,cached);
      ctx.drawImage(cached,0,0,256,256);tile.dataset.source=cached.dataset.source;
      queueMicrotask(()=>{if(!cancel.signal.aborted)done(null,tile)});
      return tile;
    }
    clipToRegion(ctx,coords.z,left,top);
    paintMapTile(ctx,coords,tile.width,cancel.signal).then(overviewFallback=>{
      if(cancel.signal.aborted)return;
      tile.dataset.source='vector';
      if(!overviewFallback)remember(key,tile);
      done(null,tile);
    },err=>{if(!cancel.signal.aborted)done(err,tile)});
    return tile;
  }
});
export function setupMapStyle(map){
  const layer=new RegionTiles({bounds,noWrap:true,minZoom:8,maxZoom:19,keepBuffer:2,updateWhenZooming:false,updateWhenIdle:true,
    attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> · OpenMapTiles · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://github.com/samashti/KGIS">KGIS boundary</a>'
  }).on('tileunload',({tile})=>tile.cancelRender?.()).addTo(map);
  map.on('zoomend',()=>{
    for(const [key,entry] of Object.entries(layer?._tiles||{})){
      if(entry.coords.z!==map.getZoom()&&!entry.loaded)layer._removeTile(key);
    }
  });
}
