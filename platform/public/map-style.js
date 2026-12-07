import {regionPaths,bounds} from './region.js';
import {drawDetail} from './pixel-detail.bundle.js';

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
    const tile=document.createElement('canvas'),dpr=Math.min(3,window.devicePixelRatio||1);
    tile.width=tile.height=Math.round(256*dpr);
    const ctx=tile.getContext('2d');ctx.scale(tile.width/256,tile.height/256);
    const left=coords.x*256,top=coords.y*256,path=new Path2D();
    for(const polygon of regionPaths(coords.z))for(const ring of polygon){
      ring.forEach(({x,y},i)=>i?path.lineTo(x-left,y-top):path.moveTo(x-left,y-top));
      path.closePath();
    }
    ctx.clip(path,'evenodd');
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
        try{await drawDetail(ctx,coords);tile.dataset.source='vector'}catch{await street();tile.dataset.source='street-fallback'}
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
    layer=new RegionTiles({theme,bounds,noWrap:true,minZoom:8,maxZoom:19,keepBuffer:1,
      attribution:theme==='pixel'?'<a href="https://openfreemap.org/">OpenFreeMap</a> · OpenMapTiles · '+credit:credit}).addTo(map);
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
