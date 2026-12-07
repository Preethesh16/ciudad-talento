import bengaluru from './bangalore-geography.json';

import mangaluru from './mangaluru-geography.json';

const maps = { Bengaluru:bengaluru, Mangaluru:mangaluru };
export const worldWidth=640;
export const worldHeight=350;

export const locations = {
  outcom:{ coordinates:[12.977,77.590], precision:'Bengaluru city reference · office address unpublished', mapLabel:'Outcom.AI', shift:-28, rise:20, color:'#efad84', depth:'#a96e59' },
  'reo-dev':{ coordinates:[12.9292114,77.6770417], precision:'Bellandur · approximate office area', mapLabel:'Reo.Dev', shift:12, rise:16, color:'#aebed3', depth:'#728395', source:'https://jobs.ashbyhq.com/reo-dev/73301872-e38f-4803-ab6c-96c91cd7435f/' },
  smallcase:{ coordinates:[12.963555,77.6015856], precision:'Richmond Town · approximate registered-office area', mapLabel:'smallcase', shift:38, rise:14, color:'#edcb87', depth:'#ad8e56', source:'https://www.smallcase.com/meta/disclosures/' },
  wrkwrk:{ coordinates:[12.8956977,74.8593128], precision:'Mindspace, Yeyyadi · public office pin', mapLabel:'wrkwrk', shift:42, rise:19, color:'#b4c794', depth:'#7c946b', source:'https://www.wrkwrk.in/mangalore/wrkwrk-mindspace' },
  makewave:{ coordinates:[12.8897288,74.8501424], precision:'Kadri · approximate locality', mapLabel:'MakeWave', shift:-43, rise:16, color:'#d4a6cb', depth:'#9f7298', source:'https://makewave.in/contact' }
};

const labels = {
  Bengaluru:[
    ['BENGALURU',13.041,77.555],['HEBBAL',13.040,77.600],['YELAHANKA',13.065,77.601],
    ['MG ROAD',12.975,77.609],['INDIRANAGAR',12.977,77.646],['WHITEFIELD',12.964,77.753],
    ['CUBBON PARK',12.977,77.582],['LALBAGH',12.949,77.581],['JAYANAGAR',12.922,77.582],
    ['HSR LAYOUT',12.906,77.643],['BELLANDUR',12.907,77.687],['KENGERI',12.911,77.485]
  ],
  Mangaluru:[
    ['MANGALURU',12.914,74.810],['YEYYADI',12.906,74.870],['KADRI',12.884,74.847],
    ['KULUR',12.926,74.830],['OLD PORT',12.848,74.822],['NANTHOOR',12.883,74.872],
    ['PADIL',12.861,74.905],['BOLAR',12.844,74.845],['ARABIAN SEA',12.874,74.794]
  ]
};

export function project(city,[lat,lon]) {
  const [south,west,north,east]=maps[city].bounds;
  return [(lon-west)/(east-west)*worldWidth,(north-lat)/(north-south)*worldHeight];
}

function pixelLabel(ctx,label,x,y,large=false) {
  ctx.font=(large?'bold 8px ':'5px ')+'monospace';
  const width=Math.ceil(ctx.measureText(label).width);
  ctx.fillStyle=large?'#264d42':'#35574b';
  ctx.fillRect(Math.round(x)-width/2-2,Math.round(y)-6,width+4,8);
  ctx.fillStyle=large?'#f4e1b0':'#d0ddac';
  ctx.fillText(label,Math.round(x)-width/2,Math.round(y));
}

function drawBuilding(ctx,spot,x,y,selected) {
  const left=Math.round(x)-6, bottom=Math.round(y), top=bottom-11;
  const rect=(dx,dy,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(left+dx,top+dy,w,h);};
  if(selected) rect(-4,10,19,5,'#ffcc88');
  rect(0,-1,13,14,'#243d39');
  rect(1,0,9,12,spot.color);
  rect(10,0,3,12,spot.depth);
  rect(1,-1,11,2,'#f3d9a9');
  for(let row=2;row<9;row+=3) {
    for(let col=2;col<9;col+=3) rect(col,row,2,2,'#36564f');
  }
  rect(5,9,2,3,'#334a42');
}

export function paintCity(canvas,city,records,selected) {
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
  labels[city].forEach(([name,lat,lon],index)=>{
    const [x,y]=project(city,[lat,lon]);
    pixelLabel(ctx,name,x/2,y/2,index===0);
  });
  for(const item of records) {
    const spot=locations[item.id];
    if(!spot) continue;
    const [x,y]=project(city,spot.coordinates);
    const selectedHere=item.id===selected;
    ctx.strokeStyle=selectedHere?'#ffcd8d':'#d4dbad';
    ctx.lineWidth=0.75;
    ctx.beginPath();
    ctx.moveTo(x/2,y/2-7);
    ctx.lineTo((x+spot.shift)/2,(y-spot.rise-8)/2);
    ctx.stroke();
    drawBuilding(ctx,spot,x/2,y/2,selectedHere);
  }
  ctx.fillStyle='#decda5';
  ctx.fillRect(310,10,1,9);
  ctx.fillRect(306,14,9,1);
  ctx.font='5px monospace';
  ctx.fillText('N',309,8);
  const out=canvas.getContext('2d');
  out.imageSmoothingEnabled=false;
  out.clearRect(0,0,canvas.width,canvas.height);
  out.drawImage(tiny,0,0,canvas.width,canvas.height);
}
