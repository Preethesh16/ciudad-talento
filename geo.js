import bengaluru from './bangalore-geography.json';

import mangaluru from './mangaluru-geography.json';

const maps = { Bengaluru:bengaluru, Mangaluru:mangaluru };
export const worldWidth=640;
export const worldHeight=350;

export const locations = {
  outcom:{ usableForDistance:false, coordinates:[12.977,77.590], precision:'Bengaluru city reference · office address unpublished' },
  'reo-dev':{ usableForDistance:true, coordinates:[12.9292114,77.6770417], precision:'Bellandur · approximate office area', source:'https://jobs.ashbyhq.com/reo-dev/73301872-e38f-4803-ab6c-96c91cd7435f/' },
  smallcase:{ usableForDistance:true, coordinates:[12.963555,77.6015856], precision:'Richmond Town · approximate registered-office area', source:'https://www.smallcase.com/meta/disclosures/' },
  wrkwrk:{ usableForDistance:true, coordinates:[12.8956977,74.8593128], precision:'Mindspace, Yeyyadi · public office pin', source:'https://www.wrkwrk.in/mangalore/wrkwrk-mindspace' },
  makewave:{ usableForDistance:true, coordinates:[12.8897288,74.8501424], precision:'Kadri · approximate locality', source:'https://makewave.in/contact' }
};

export function project(city,[lat,lon]) {
  const [south,west,north,east]=maps[city].bounds;
  return [(lon-west)/(east-west)*worldWidth,(north-lat)/(north-south)*worldHeight];
}

export function paintCity(canvas,city,records,selected,userLocation) {
  const data=maps[city];
  const tiny=document.createElement('canvas');
  tiny.width=worldWidth/2;
  tiny.height=worldHeight/2;
  const ctx=tiny.getContext('2d');
  const px=tiny.width, py=tiny.height;
  ctx.fillStyle='#567466';
  ctx.fillRect(0,0,px,py);
  let seed=319;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let index=0;index<4200;index++){
    const x=Math.floor(random()*px),y=Math.floor(random()*py);
    ctx.fillStyle=index%4===0?'#4e6d60':index%4===1?'#698376':'#5d796b';
    ctx.fillRect(x,y,index%3+1,1);
  }
  const paint=(kind,color,width=1,fill=false)=>{
    ctx.strokeStyle=color;
    ctx.fillStyle=color;
    ctx.lineWidth=width;
    ctx.lineCap='round';
    ctx.lineJoin='round';
    for(const shape of data.features[kind]||[]) {
      ctx.beginPath();
      ctx.moveTo(shape[0],shape[1]);
      for(let i=2;i<shape.length;i+=2) ctx.lineTo(shape[i],shape[i+1]);
      if(fill){ctx.closePath();ctx.fill();}
      else ctx.stroke();
    }
  };
  paint('park','#659269',1,true);
  paint('water','#446c7c',1,true);
  paint('tertiary','#72897c',0.8);
  paint('secondary','#9aa28a',1);
  paint('primary','#b7b295',1.25);
  paint('trunk','#3d5850',3);
  paint('motorway','#3d5850',3);
  paint('trunk','#d3b68b',1.65);
  paint('motorway','#d3b68b',1.8);
  ctx.setLineDash([1,2]);
  paint('subway','#8bc5a7',0.95);
  ctx.setLineDash([]);
  function marker(coordinates,color,alpha=1) {
    const [x,y]=project(city,coordinates).map((value)=>value/2);
    if(x<0||x>px||y<0||y>py)return;
    ctx.globalAlpha=alpha;
    ctx.fillStyle='#2b2945';
    ctx.fillRect(Math.round(x)-7,Math.round(y)-7,14,14);
    ctx.fillStyle=color;
    ctx.fillRect(Math.round(x)-4,Math.round(y)-4,8,8);
    ctx.globalAlpha=1;
  }
  for(const item of records)marker(locations[item.id].coordinates,item.id===selected?'#fff19c':'#c2e9b0',item.id===selected?1:0.85);
  if(userLocation)marker(userLocation,'#ff8dd2');
  const out=canvas.getContext('2d');
  out.imageSmoothingEnabled=false;
  out.clearRect(0,0,canvas.width,canvas.height);
  out.drawImage(tiny,0,0,canvas.width,canvas.height);
}
