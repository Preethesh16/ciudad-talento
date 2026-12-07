import geometry from './maps/bengaluru-boundary.js';
const polygons=geometry.type==='MultiPolygon'?geometry.coordinates:[geometry.coordinates];
const projected=new Map();
export function regionPaths(z){
  if(!projected.has(z))projected.set(z,polygons.map(p=>p.map(r=>r.map(([x,y])=>L.CRS.EPSG3857.latLngToPoint(L.latLng(y,x),z)))));
  return projected.get(z);
}
function inRing(r,x,y){
  let inside=false;
  for(let i=0,j=r.length-1;i<r.length;j=i++){
    const [a,b]=r[i],[c,d]=r[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}
export function inRegion([lat,lng]){
  return polygons.some(p=>inRing(p[0],lng,lat)&&!p.slice(1).some(r=>inRing(r,lng,lat)));
}
export const bounds=L.geoJSON(geometry).getBounds();
export function restrictMap(map){
  let last=L.latLng(12.97,77.60);
  map.setMaxBounds(bounds);
  function minimum(){map.setMinZoom(Math.max(8,map.getBoundsZoom(bounds,false)));}
  minimum();map.on('resize',minimum);
  map.on('moveend',()=>{
    const c=map.getCenter();
    if(inRegion([c.lat,c.lng]))last=c;
    else if(!c.equals(last))map.panTo(last,{animate:false});
  });
  L.geoJSON(geometry,{interactive:false,smoothFactor:0.6,style:{color:'#406c65',weight:2,opacity:.9,fill:false}}).addTo(map);
}
