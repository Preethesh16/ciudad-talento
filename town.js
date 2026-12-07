export const townWidth = 400;
export const townHeight = 248;
const step = 4;
const columns = townWidth / step;
const rows = townHeight / step;

const lots = [
  { x:113, y:92, door:[112,104], roof:'#9d79f4', shade:'#6851bf', wall:'#e2ccfa', trim:'#fff0c3' },
  { x:286, y:96, door:[288,108], roof:'#ff9362', shade:'#c15854', wall:'#ffd7ab', trim:'#fff1bc' },
  { x:280, y:181, door:[280,192], roof:'#58cbaa', shade:'#288995', wall:'#c6f3d5', trim:'#fff1c7' },
];
const cafe = { x:102,y:176,door:[104,188],roof:'#f17aab',shade:'#b4507d',wall:'#ffdfc3',trim:'#ffeaa9' };
const seedPosition = [196,170];
const stopLots = {outcom:0,'reo-dev':1,smallcase:2,wrkwrk:0,makewave:1};

export function getTownStops(records) {
  return records.map((startup,index)=>{
    const slot=stopLots[startup.id]??index;
    return {...lots[slot],slot,id:startup.id,name:startup.name};
  });
}

function position(ctx) {
  return (x,y,w,h,color)=>{
    ctx.fillStyle=color;
    ctx.fillRect(Math.round(x),Math.round(y),w,h);
  };
}

function drawTree(ctx,x,y,type=0) {
  const r=position(ctx);
  const colors=type===1?['#a85691','#db78a4','#f9a8bf']:type===2?['#367e73','#53a786','#91d688']:['#328061','#52ae73','#83cf76'];
  r(x+2,y+13,16,5,'#68af78');
  r(x+6,y+11,4,8,'#7d5557');
  r(x+2,y+4,12,10,colors[0]);
  r(x+4,y+1,9,13,colors[1]);
  r(x,y+6,15,6,colors[1]);
  r(x+3,y+3,8,6,colors[2]);
  r(x+3,y+4,2,2,'#eddf9c');
}

function drawFlower(ctx,x,y,color) {
  const r=position(ctx);
  r(x,y+2,1,3,'#497848');
  r(x-1,y,3,3,color);
  r(x,y+1,1,1,'#fff0bd');
}

function footprint(lot) {
  return { left:lot.x-39,right:lot.x+39,top:lot.y-48,bottom:lot.y+2 };
}

function building(ctx,lot,index,chosen) {
  const r=position(ctx);
  const x=lot.x-39,y=lot.y,w=77;
  const px=(a,b,c,d,e)=>r(x+a,y+b,c,d,e);
  px(5,0,w+11,10,'#68ad7c');
  px(-4,-5,w+8,7,'#e1bd8b');
  if(chosen){px(20,4,37,2,'#ffe775');px(27,8,23,2,'#fff0a4');}
  px(-2,-43,w+4,45,'#30264c');
  px(0,-41,w,41,lot.wall);
  px(w-13,-41,13,41,lot.shade);
  px(3,-40,54,10,lot.trim);
  px(-5,-42,w+10,11,'#30264c');
  px(-4,-49,w+8,15,lot.roof);
  px(2,-54,w-4,9,lot.roof);
  px(5,-55,w-10,3,lot.trim);
  px(-3,-37,w+6,4,lot.shade);
  for(let col=4;col<w;col+=7)px(col,-38,1,3,lot.trim);

  for(let col=7;col<63;col+=16) {
    for(let row=-24;row<=-13;row+=11) {
      px(col,row,10,8,'#473b63');
      px(col+1,row+1,8,5,index===2?'#83e5cc':'#a9c6f2');
      px(col+2,row+1,4,3,'#edfff5');
      px(col,row+7,11,1,lot.shade);
    }
  }
  px(29,-10,16,10,'#49385f');
  px(31,-8,5,8,'#7baeb7');
  px(38,-8,5,8,'#a6d8ca');
  px(28,1,18,2,'#a6857f');
  px(30,3,14,2,'#d8a97e');
  px(32,6,10,4,lot.trim);
  px(4,-5,7,4,'#608e66');
  px(6,-9,3,5,'#4caa69');
  px(58,-4,7,4,'#79576c');
  px(60,-8,3,4,'#60ac65');

  if(index===0){
    px(54,-66,3,13,'#3d395c');px(48,-66,14,3,'#d7f1fa');
    px(52,-70,6,4,'#9daefa');px(59,-70,3,3,'#ffe483');
    px(12,-52,14,6,'#5b5598');px(13,-51,12,2,'#a6e6f5');px(18,-52,1,6,'#464476');
  } else if(index===1){
    px(9,-63,8,11,'#a45d5e');px(8,-64,10,3,'#f6c294');
    px(43,-55,17,6,'#664f76');px(44,-54,15,3,'#adecdb');px(49,-55,1,6,'#664f76');px(55,-55,1,6,'#664f76');
  } else {
    px(13,-61,48,8,'#476f77');px(17,-63,40,3,'#b2f6ce');
    for(let col=20;col<=54;col+=8)px(col,-60,4,4,'#bff3bb');
  }
}

function drawBackdrop(canvas,stops,chosen,city) {
  const ctx=canvas.getContext('2d');
  const r=position(ctx);
  r(0,0,townWidth,townHeight,'#96d395');
  let seed=121;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<5300;i++){
    const x=Math.floor(random()*townWidth),y=Math.floor(random()*townHeight);
    r(x,y,(i%3)+1,1,['#87ca86','#a2d79c','#90cd8a','#a8d8a1'][i%4]);
  }
  // The waterfront is stage scenery. Distances come from the real map.
  ctx.beginPath();
  [[359,0],[354,28],[365,58],[347,86],[351,116],[334,150],[350,178],[343,211],[326,248],[400,248],[400,0]].forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.closePath();ctx.fillStyle='#e0d496';ctx.fill();
  ctx.save();
  ctx.clip();
  for(let y=0;y<townHeight;y+=4){
    const bank=362-Math.floor(y/18)*2+Math.round(Math.sin(y/12)*6);
    r(bank,y,400-bank,4,city==='Bengaluru'?'#66b8c8':'#65b5d3');
    r(bank+5,y+1,2,3,'#b4e0cb');
    for(let x=bank+13+(y%15);x<397;x+=20)r(x,y+2,7,1,y%8?'#83cbd4':'#a7dce0');
  }
  ctx.restore();

  const roads=[
    [0,104,349,36],
    [176,9,43,239],
    [29,188,315,31]
  ];
  for(const [x,y,w,h] of roads){
    r(x,y,w,h,'#a7827c');
    r(x,y+1,w,h-3,'#f8d9a8');
    r(x+2,y+5,w-4,h-10,'#777188');
    r(x+2,y+5,w-4,2,'#8c8695');
  }
  r(182,110,31,25,'#777188');
  r(182,194,31,19,'#777188');
  for(let x=6;x<348;x+=12) if(x<166||x>223)r(x,122,6,1,'#ead2a4');
  for(let x=39;x<340;x+=12) if(x<167||x>226)r(x,203,6,1,'#ead2a4');
  for(let y=14;y<248;y+=11)if(y<99||(y>139&&y<181)||y>220)r(197,y,1,5,'#ead2a4');
  for(let i=0;i<6;i++) {
    r(163,111+i*4,9,2,'#eee1d4');r(224,111+i*4,9,2,'#eee1d4');
    r(183+i*5,179,2,7,'#eee1d4');r(183+i*5,220,2,7,'#eee1d4');
  }
  for(let x=6;x<171;x+=7)r(x,106,3,1,'#bc967f');
  for(let x=223;x<344;x+=7)r(x,137,3,1,'#bc967f');
  for(let y=10;y<101;y+=7)r(216,y,1,3,'#bc967f');

  // Public spaces, transit shelters, street furniture, and vegetation.
  const garden=(x,y,w,h)=>{
    r(x,y,w,h,'#568d6f');r(x+1,y+1,w-2,h-2,'#abdb97');
    for(let a=4;a<w-2;a+=5)for(let b=3;b<h-1;b+=6)drawFlower(ctx,x+a,y+b,(a+b)%3?'#f6a6b6':'#f6d589');
  };
  garden(19,46,35,17);garden(18,69,26,22);garden(324,64,17,34);
  garden(145,151,22,26);garden(229,155,17,20);garden(45,225,37,16);
  garden(279,224,39,15);garden(235,21,34,15);
  [[9,23],[25,13],[42,18],[56,6],[141,15],[153,24],[159,66],[158,79],[225,42],[239,48],[320,22],[331,34],[340,13],[33,144],[44,153],[8,160],[14,181],[27,168],[156,225],[134,231],[111,227],[242,225],[320,223],[327,154],[336,164]].forEach(([x,y],i)=>drawTree(ctx,x,y,i%6===0?1:i%3===0?2:0));

  const car=(x,y,color)=>{
    r(x-2,y+6,18,3,'#625b72');r(x,y,15,6,color);
    r(x+4,y-2,7,4,'#d7ece7');r(x+5,y-1,4,2,'#8faec9');
    r(x+2,y+6,3,2,'#463f59');r(x+11,y+6,3,2,'#463f59');
  };
  car(37,113,'#ed929c');car(126,127,'#65c4c8');car(257,113,'#f0c36a');car(239,206,'#ca9cee');car(64,196,'#aebee9');

  for(const [x,y] of [[59,101],[145,141],[239,102],[322,139],[52,184],[148,185],[327,183]]){
    r(x+2,y+1,2,10,'#786378');r(x,y,6,4,'#535074');r(x+1,y+1,4,2,'#f8e69d');
  }
  r(228,144,8,8,'#5c708a');r(229,145,6,2,'#8ad3d7');
  r(231,153,2,4,'#666075');r(233,152,6,2,'#d8b49a');
  r(364,202,16,3,'#e5bf93');r(372,191,3,22,'#b47c70');
  r(368,195,2,2,'#f6dc9a');r(377,199,2,2,'#f6dc9a');

  building(ctx,cafe,3,false);
  r(88,156,26,6,'#a95283');r(90,155,5,7,'#ffe9d0');r(99,155,5,7,'#ffe9d0');r(108,155,4,7,'#ffe9d0');
  stops.forEach((lot)=>building(ctx,lot,lot.slot,lot.id===chosen));
}

function drawSprite(ctx,x,y,direction,moving,time) {
  const r=position(ctx);
  const left=Math.round(x)-5, top=Math.round(y)-13;
  const p=(a,b,w,h,color)=>r(left+a,top+b,w,h,color);
  const swing=moving&&Math.floor(time/105)%2?1:0;
  p(-1,12,13,3,'#55777c');
  p(0,6,11,5,'#2f2851');
  p(2,7,7,4,'#6a48cf');
  p(1,7,2,3,'#b798fc');p(8,7,2,3,'#b798fc');
  p(2,0,7,7,'#392d53');
  p(3,2,5,4,'#ffd39d');
  p(1,0,9,2,'#f7d66d');p(3,-2,5,3,'#f4e483');
  p(direction.x<0?3:direction.x>0?7:4,4,direction.x?1:3,1,'#49374d');
  p(2,11,3,3+swing,'#3c395f');p(7,11,3,4-swing,'#3c395f');
  p(2,13+swing,3,1,'#fff6cc');p(7,14-swing,3,1,'#fff6cc');
}

export function createTown(canvas,{onArrive,onNear}) {
  const ctx=canvas.getContext('2d');
  const backdrop=document.createElement('canvas');
  backdrop.width=townWidth;
  backdrop.height=townHeight;
  let city,stops=[],solids=[],positionNow=[...seedPosition],chosen;
  let route=[],target=null,last=0,animation=0,nearbyId;
  let direction={x:0,y:1};
  const held=new Set();
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');

  function clearAt(x,y) {
    return x>=10&&x<=338&&y>=8&&y<=238
      && !solids.some((wall)=>x>=wall.left-3&&x<=wall.right+3&&y>=wall.top&&y<=wall.bottom+3);
  }
  function nearestTile(x,y) {
    const center=[Math.round(x/step),Math.round(y/step)];
    for(let radius=0;radius<=13;radius++){
      let best=null,min=Infinity;
      for(let dx=-radius;dx<=radius;dx++){
        for(let dy=-radius;dy<=radius;dy++){
          if(Math.max(Math.abs(dx),Math.abs(dy))!==radius)continue;
          const px=(center[0]+dx)*step,py=(center[1]+dy)*step;
          const distance=Math.hypot(px-x,py-y);
          if(distance<min&&clearAt(px,py)){best=[px,py];min=distance;}
        }
      }
      if(best)return best;
    }
    return null;
  }
  function getRoute(to) {
    const a=nearestTile(...positionNow);
    const b=nearestTile(...to);
    if(!a||!b)return null;
    const id=(x,y)=>y/step*columns+x/step;
    const start=id(...a),end=id(...b);
    const parent=new Int16Array(columns*rows).fill(-2);
    const queue=new Int16Array(columns*rows);
    let front=0,back=0;
    parent[start]=-1;queue[back++]=start;
    while(front<back&&parent[end]===-2){
      const current=queue[front++];
      const x=current%columns*step,y=Math.floor(current/columns)*step;
      for(const [u,v] of [[x+step,y],[x-step,y],[x,y+step],[x,y-step]]){
        if(!clearAt(u,v))continue;
        const next=id(u,v);
        if(parent[next]!==-2)continue;
        parent[next]=current;queue[back++]=next;
      }
    }
    if(parent[end]===-2)return null;
    const path=[];
    for(let value=end;value!==start;value=parent[value]){
      path.push([value%columns*step,Math.floor(value/columns)*step]);
    }
    return path.reverse();
  }
  function nearestStop() {
    return stops.map((lot)=>({id:lot.id,distance:Math.hypot(positionNow[0]-lot.door[0],positionNow[1]-lot.door[1])}))
      .filter((entry)=>entry.distance<=17).sort((a,b)=>a.distance-b.distance)[0]?.id;
  }
  function draw(time=0) {
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(backdrop,0,0);
    const r=position(ctx);
    for(let i=1;i<route.length;i+=3)r(route[i][0]-1,route[i][1]-1,2,2,'#fff0a0');
    if(target&&route.length){
      const [x,y]=route.at(-1);
      r(x-4,y+2,9,1,'#fff6bb');r(x-2,y,5,1,'#fff6bb');
    }
    drawSprite(ctx,...positionNow,direction,!reduce.matches&&(held.size>0||route.length>0),time);
    const next=nearestStop();
    if(next!==nearbyId){nearbyId=next;onNear(next);}
  }
  function finishRoute() {
    const stop=target;
    target=null;
    if(stop)onArrive(stop);
  }
  function tick(time) {
    animation=0;
    const seconds=last?Math.min((time-last)/1000,0.06):0.016;
    last=time;
    if(held.size){
      const x=Number(held.has('right'))-Number(held.has('left'));
      const y=Number(held.has('down'))-Number(held.has('up'));
      const size=Math.hypot(x,y)||1;
      const speed=92*seconds;
      const [oldX,oldY]=positionNow;
      if(clearAt(oldX+x/size*speed,oldY))positionNow[0]+=x/size*speed;
      if(clearAt(positionNow[0],oldY+y/size*speed))positionNow[1]+=y/size*speed;
      if(x||y)direction={x,y};
    } else if(route.length){
      let remaining=155*seconds;
      while(route.length&&remaining>0){
        const [x,y]=route[0];
        const u=x-positionNow[0],v=y-positionNow[1],distance=Math.hypot(u,v);
        if(distance>0.1)direction={x:u,y:v};
        if(distance<=remaining){positionNow=[x,y];route.shift();remaining-=distance;}
        else {positionNow[0]+=u/distance*remaining;positionNow[1]+=v/distance*remaining;remaining=0;}
      }
      if(!route.length)finishRoute();
    }
    draw(time);
    if(held.size||route.length)wake();
    else last=0;
  }
  function wake(){if(!animation)animation=requestAnimationFrame(tick);}
  function walk(to,stop=null){
    held.clear();
    const next=getRoute(to);
    if(next===null)return false;
    route=next;
    target=stop;
    if(!route.length)finishRoute();
    draw();
    wake();
    return true;
  }
  return {
    setWorld(nextCity,records,selected){
      const next=getTownStops(records);
      const same=city===nextCity&&stops.map((lot)=>lot.id).join(',')===next.map((lot)=>lot.id).join(',');
      city=nextCity;stops=next;chosen=selected;
      solids=[...stops,cafe].map(footprint);
      if(!same){positionNow=[...seedPosition];route=[];target=null;held.clear();nearbyId=undefined;onNear(undefined);}
      drawBackdrop(backdrop,stops,chosen,city);
      draw();
    },
    walkToStop(id){
      const lot=stops.find((item)=>item.id===id);
      return lot?walk(lot.door,id):false;
    },
    walkToPoint(x,y){return walk([x,y]);},
    engage(dir){
      if(!dir)return;
      route=[];target=null;held.add(dir);wake();
    },
    release(dir){held.delete(dir);},
    clear(){held.clear();},
    nudge(dir){
      const deltas={up:[0,-8],down:[0,8],left:[-8,0],right:[8,0]};
      const [x,y]=deltas[dir];
      return walk([positionNow[0]+x,positionNow[1]+y]);
    },
    inspect(){
      const id=nearestStop();
      if(id)onArrive(id);
      return Boolean(id);
    }
  };
}
