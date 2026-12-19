/* Offline, still-image proposals. OpenCV linear SVM, see model/ for notices.
   All scores are uncalibrated ranking scores; classical geometric cues need review. */
(() => {
'use strict';
const clip = (v,min=0,max=1)=>Math.min(max,Math.max(min,v)), gamma=Float32Array.from({length:256},(_,i)=>Math.sqrt(i));
const support = [];
for(let y=0;y<16;y++)for(let x=0;x<16;x++){
 const entries=[];
 for(let a=0;a<2;a++)for(let b=0;b<2;b++){
  const wx=1-Math.abs(a-(x-3.5)/8),wy=1-Math.abs(b-(y-3.5)/8);
  if(wx>0&&wy>0)entries.push((2*a+b)*9,wx*wy*Math.exp(-((x-8)**2+(y-8)**2)/32));
 }
 support.push(entries);
}
function shrink(source,size){
 const scale=size/Math.max(source.width,source.height),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(source.width*scale));c.height=Math.max(1,Math.round(source.height*scale));
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,0,0,c.width,c.height);
 return {w:c.width,h:c.height,p:ctx.getImageData(0,0,c.width,c.height).data};
}
const sigmoid = x=>1/(1+Math.exp(-x));
function overlap(a,b) {
 let dx=Math.min(a.w,b.w,(a.w+b.w)/2-Math.abs(a.x-b.x)),dy=Math.min(a.h,b.h,(a.h+b.h)/2-Math.abs(a.y-b.y));
 return Math.max(dx,0)*Math.max(dy,0)/Math.min(a.w*a.h,b.w*b.h);
}
function merge(list,max=64,ratio=.57){
 const out=[];
 for(const a of list.sort((a,b)=>b.confidence-a.confidence)){
  if(out.length>=max)break;
  if(!out.some(b=>overlap(a,b)>ratio))out.push(a);
 }
 return out;
}
function level(source,size,side,threshold,hits) {
 const {w,h,p}=shrink(source,size), W=side?h:w,H=side?w:h;
 if(W<64||H<128)return false;
 const N=W*H, a0=new Uint8Array(N),m0=new Float32Array(N),m1=new Float32Array(N);
 const sx=side?(side>0?w:-w):1,sy=side?(side>0?-1:1):w,offset=side?(side>0?w-1:(h-1)*w):0;
 for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
  let i=y*W+x,k=(offset+x*sx+y*sy)*4,dx=0,dy=0,mag=0;
  for(let c=k;c<k+3;c++){
   const X=gamma[p[c+sx*4]]-gamma[p[c-sx*4]],Y=gamma[p[c+sy*4]]-gamma[p[c-sy*4]],v=X*X+Y*Y;
   if(v>mag){dx=X;dy=Y;mag=v}
  }
  if(!mag)continue;
  let a=(Math.atan2(dy,dx)*9/Math.PI+17.5)%9,bin=a|0;
  a0[i]=bin;mag=Math.sqrt(mag);m1[i]=mag*(a-bin);m0[i]=mag-m1[i];
 }
 const X=(W>>3)-1,Y=(H>>3)-1,blocks=new Float32Array(X*Y*36);
 for(let x=0;x<X;x++)for(let y=0;y<Y;y++){
  let start=(x*Y+y)*36,origin=(y*W+x)*8;
  for(let b=0;b<256;b++){
   let i=origin+(b>>4)*W+(b&15);
   if(!(m0[i]+m1[i]))continue;
   const ws=support[b],bin=a0[i],next=bin===8?0:bin+1;
   for(let j=0;j<ws.length;j+=2){
    const off=start+ws[j],wt=ws[j+1];
    blocks[off+bin]+=wt*m0[i];blocks[off+next]+=wt*m1[i];
   }
  }
  let sum=0;
  for(let k=start;k<start+36;k++)sum+=blocks[k]*blocks[k];
  if(sum===0)continue;
  const inv=1/(Math.sqrt(sum)+3.6);sum=0;
  for(let k=start;k<start+36;k++){let f=Math.min(.2,blocks[k]*inv);blocks[k]=f;sum+=f*f}
  const inv2=1/(Math.sqrt(sum)+.001);
  for(let k=start;k<start+36;k++)blocks[k]*=inv2;
 }
 for(let x=0;x<=X-7;x++)for(let y=0;y<=Y-15;y++){
  let score=svm[3780];
  for(let j=0;j<7;j++){
   let k=j*540,b=((x+j)*Y+y)*36;
   for(let e=b+540;b<e;b+=4,k+=4)score+=blocks[b]*svm[k]+blocks[b+1]*svm[k+1]+blocks[b+2]*svm[k+2]+blocks[b+3]*svm[k+3];
  }
  if(score<threshold)continue;
  const u=(x*8+32)/W,v=(y*8+64)/H;
  hits.push({x:side?(side>0?1-v:v):u,y:side?(side>0?u:1-u):v,w:(side?108:49)/w,h:(side?49:108)/h,
   kind:side?'倒地':'行人',tag:side?'横向轮廓待核':'',confidence:sigmoid(score),method:'HOG'});
 }
 return true;
}

// Split the same scale pyramid over independent CPU workers. Canvas resizing
// stays on the UI thread for pixel parity. No user text or external code is run.
let pool=[],serialOnly=false,jobSeq=0,inFlight=false,workerURL=null,tidyTimer;
function releaseScanners(){
 for(const slot of pool){slot.terminate();slot.onmessage=slot.onerror=slot.onmessageerror=null}
 pool=[];if(workerURL)URL.revokeObjectURL(workerURL);workerURL=null;
}
function addScanner(){
 if(!workerURL){
  const src="'use strict';let gamma,svm,support;const sigmoid="+sigmoid.toString()+";function shrink(v){return v}\n"+level.toString()+
  "\nself.onmessage=({data:d})=>{if(d.init){gamma=d.gamma;svm=d.svm;support=d.support;return}const found=[];level(d.img,0,0,d.threshold,found);self.postMessage([d.id,found])}";
  workerURL=URL.createObjectURL(new Blob([src],{type:'application/javascript'}));
 }
 const worker=new Worker(workerURL);pool.push(worker);
 worker.postMessage({init:true,svm,support,gamma});return worker;
}
// Compile the local HOG kernel while the user chooses the image files.
// Preparation uses only a small neutral buffer, never a selected image.
window.prepareCrowdScans=()=>{
 if(inFlight||pool.length||serialOnly||typeof Worker==='undefined'||(navigator.hardwareConcurrency||2)<3)return;
 try{
  const count=navigator.hardwareConcurrency>=6?3:2;
  for(let i=0;i<count;i++){
   const w=addScanner(),p=new Uint8ClampedArray(256*144*4);
   for(let k=0;k<p.length;k+=4)p[k]=p[k+1]=p[k+2]=(k>>3)&255;
   w.onerror=e=>{e.preventDefault();if(!inFlight){releaseScanners();serialOnly=true}};
   w.postMessage({id:0,img:{p,w:256,h:144},threshold:Infinity},[p.buffer]);
  }
  tidyTimer=setTimeout(releaseScanners,20000);
 }catch{releaseScanners();serialOnly=true}
};
async function scanPyramid(source,sizes,threshold,hits){
 const fallback=()=>{for(const s of sizes)level(source,s,0,threshold,hits)};
 if(serialOnly||inFlight||typeof Worker==='undefined'||(navigator.hardwareConcurrency||2)<3)return fallback();
 clearTimeout(tidyTimer);inFlight=true;
 const found=sizes.map(()=>[]),jobs=[];
 let timer;
 try{
  const count=navigator.hardwareConcurrency>=6?3:2;
  while(pool.length<count)addScanner();
  const queues=Array.from({length:count+1},()=>({work:0,entries:[]}));
  for(const index of sizes.map((_,i)=>i).sort((a,b)=>sizes[b]-sizes[a])){
   const q=queues.reduce((a,b)=>a.work<=b.work?a:b);
   q.work+=sizes[index]**2;q.entries.push(index);
  }
  let rejectTimeout;
  const timeout=new Promise((_,reject)=>rejectTimeout=reject);
  timer=setTimeout(()=>rejectTimeout(Error('scan timeout')),4200);
  for(let i=0;i<count;i++)jobs.push(new Promise((resolve,reject)=>{
   const w=pool[i],tasks=queues[i].entries;
   let left=tasks.length;
   w.onerror=e=>{e.preventDefault();reject(Error('worker unavailable'))};
   w.onmessageerror=()=>reject(Error('worker result unavailable'));
   const ids=new Map();
   w.onmessage=({data:[id,a]})=>{if(!ids.has(id))return;found[ids.get(id)]=a;ids.delete(id);if(!--left)resolve()};
   for(const index of tasks){
    const img=shrink(source,sizes[index]),id=++jobSeq;ids.set(id,index);
    w.postMessage({id,img,threshold},[img.p.buffer]);
   }
   if(!left)resolve();
  }));
  for(const idx of queues[count].entries)level(source,sizes[idx],0,threshold,found[idx]);
  await Promise.race([Promise.all(jobs),timeout]);
  for(const group of found)hits.push(...group);
  for(const slot of pool)slot.onmessage=slot.onerror=slot.onmessageerror=null;
  tidyTimer=setTimeout(releaseScanners,20000);
 }catch{
  releaseScanners();serialOnly=true;fallback();
 }finally{inFlight=false;clearTimeout(timer)}
}

function palette(r,g,b){
 const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
 if(hi<62)return '黑';if(d<24||d/hi<.17)return hi>195?'白':'灰';
 const hue=((r===hi?(g-b)/d:g===hi?(b-r)/d+2:(r-g)/d+4)+6)%6*60;
 return hue<15||hue>343?'红':hue<43?(hi<155?'棕':'橙'):hue<70?'黄':hue<162?'绿':hue<196?'青':hue<258?'蓝':hue<306?'紫':'粉';
}
function garment({w,h,p},a){
 const votes={};
 for(let j=-20;j<9;j+=2)for(let i=-23;i<=23;i+=2){
  const k=4*(Math.floor(w*(a.x+i*a.w/100))+w*Math.floor(h*(a.y+j*a.h/100)));
  const color=palette(p[k],p[k+1],p[k+2]);votes[color]=(votes[color]||0)+1;
 }
 return Object.keys(votes).sort((a,b)=>votes[b]-votes[a])[0]+'色上衣';
}
function luminance({p,w,h}){
 const L=new Uint8Array(w*h);
 for(let i=0;i<L.length;i++)L[i]=(p[i*4]*77+p[i*4+1]*150+p[i*4+2]*29)>>8;
 return L;
}
function region(x,y,bw,bh,w,h,kind,tag,confidence,method){
 const x0=clip((x-bw/2)/w),x1=clip((x+bw/2)/w),y0=clip((y-bh/2)/h),y1=clip((y+bh/2)/h);
 return {x:(x0+x1)/2,y:(y0+y1)/2,w:x1-x0,h:y1-y0,kind,tag,confidence,method};
}
// Paired silhouette rings. Require two aligned, similarly sized dark rims and examine fill between them.
function vehicles(data,L){
 const {w,h}=data,dirs=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)]);
 let rims=[],out=[];
 for(let r=6;r<Math.min(w/5,h/3,52);r=Math.ceil(r*1.17)){
  const step=Math.max(1,r>>3),pad=Math.ceil(r*1.38);
  const ring=[.47,.82,1,1.35].map(k=>dirs.map(([x,y])=>Math.round(k*r*x)+w*Math.round(k*r*y)));
  for(let y=Math.max(pad,Math.floor(.21*h));y<h-pad;y+=step)for(let x=pad;x<w-pad;x+=step){
   const a=y*w+x;
   let hits=0,dark=0,inside=0,radial=0;
   for(let j=0;j<16;j++){
    const v=Math.min(L[a+ring[1][j]],L[a+ring[2][j]]),diff=L[a+ring[3][j]]-v;
    if(v<119&&diff>22)hits++;
    if(v<105)dark++;
    inside+=L[a+ring[0][j]]-v;radial+=L[a+ring[0][j]]-v>30&&diff>16;
    if(j-hits>5)break;
   }
   if(hits>=10&&dark>=12&&inside>340&&radial>=8)rims.push({x,y,r,w:r*2,h:r*2,confidence:(hits+dark+radial)/48});
  }
 }
 rims=merge(rims,60,.30);
 // Reject weak ring pairs in railings, street signs and other clutter.
 // A clearly resolved wheel is required on either detection path.
 const paired=new Set(),strong=.90;
 for(const a of rims)for(const b of rims){
  const r=(a.r+b.r)/2,d=b.x-a.x;
  const sizeTolerance=Math.min(a.confidence,b.confidence)>.80 ? .42 : .32;
  if(d<2.75*r||d>10.7*r||Math.abs(a.y-b.y)>r*.65||Math.abs(a.r-b.r)>r*sizeTolerance)continue;
  const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
  let n=0,edges=0;
  for(let i=Math.round(a.x+r);i<b.x-r;i++)for(let j=Math.max(2,Math.round(y-2.6*r));j<y;j++){
   let k=i+j*w;n++;edges+=Math.abs(L[k]-L[k-w])>29;
  }
  if(!n||edges/n<.033)continue;
  const car=d/r>6.25;
  if(Math.max(a.confidence,b.confidence)<strong||Math.min(a.confidence,b.confidence)<.69||y+r*1.9>h)continue;
  paired.add(a);paired.add(b);
  out.push(region(x,y-r*(car?1.4:1),d+3.6*r,r*(car?5.25:4.4),w,h,car?'机动车':'非机动车','双轮侧影待核',.25+.42*Math.min(a.confidence,b.confidence),'双轮几何'));
 }
 // A partial occlusion can hide a hub. Search only near an unpaired, complete
 // wheel, and require both an aligned tire arc and an extended body panel.
 for(const a of rims){
  if(paired.has(a)||a.confidence<strong)continue;
  let best=null;
  for(const sign of [-1,1]){
   const r=a.r;
   if(a.x+sign*6*r<0||a.x+sign*6*r>w||a.y<3*r)continue;
   // Side panels tend to have long horizontal boundaries. Require multiple
   // co-linear edges as support for a partial arc.
   let lines=0;
   for(let y=a.y-Math.ceil(r*1.8);y<=a.y;y++){
    let n=0,up=0,down=0;
    for(let j=Math.ceil(r*1.35);j<=r*4.8;j++){
     const k=w*y+a.x+sign*j,d=L[k]-L[k-w*2];
     up+=d>24;down+=d< -24;n++;
    }
    if(Math.max(up,down)>=.57*n)lines++;
   }
   if(lines<2)continue;
   for(let radius=Math.max(5,Math.floor(r*.9));radius<=r*1.45;radius++){
    const offsets=[.49,.78,.94,1.23].map(k=>dirs.map(([x,y])=>Math.round(k*radius*x)+w*Math.round(k*radius*y)));
    const pad=Math.ceil(radius*1.24);
    for(let j=Math.ceil(5.7*radius);j<=9*radius;j++)for(let dy=-Math.round(radius*.32);dy<=radius*.32;dy++){
     const x=a.x+sign*j,y=a.y+dy;
     if(x<pad||x>=w-pad||y<pad||y>=h-pad)continue;
     let bits=0,hits=0,contrast=0;
     for(let v=0;v<16;v++){
      const k=x+y*w,edge=Math.min(L[k+offsets[1][v]],L[k+offsets[2][v]]);
      const d=Math.min(L[k+offsets[0][v]],L[k+offsets[3][v]])-edge;
      if(edge<111&&d>34){bits|=1<<v;hits++;contrast+=Math.min(d,110)}
     }
     if(hits<5)continue;
     bits|=bits<<16;
     if(!(bits&(bits>>>1)&(bits>>>2)&(bits>>>3)&(bits>>>4)))continue;
     const score=hits+contrast/500-Math.abs(dy)/(2*r);
     if(!best||best.score<score)best={x,y,r:radius,d:j,score,hits};
    }
   }
  }
  if(best){
   const r=(a.r+best.r)/2,x=(a.x+best.x)/2,y=(a.y+best.y)/2,car=best.d/r>6.25;
   out.push(region(x,y-(car?1.4:1)*r,best.d+3.6*r,(car?5.25:4.4)*r,w,h,car?'机动车':'非机动车','遮挡车辆待核',.36+.015*best.hits,'轮弧与车身'));
  }
 }
 return merge(out,12,.39);
}
// Segment highlights against their local background. PCA finds blade axis; require
// a taper and a darker extension at the thick end. No claim of legal classification.
function metal(data,L){
 const {w,h,p}=data,N=w*h,mark=new Uint8Array(N),q=new Int32Array(N),out=[];
 for(let i=0;i<N;i++){
  const r=p[4*i],g=p[4*i+1],b=p[4*i+2];
  mark[i]=L[i]>162&&Math.max(r,g,b)-Math.min(r,g,b)<44;
 }
 const off=[-1,1,w,-w];
 for(let i=0;i<N;i++){
  if(!mark[i])continue;
  let tail=1,sx=0,sy=0,sxx=0,syy=0,sxy=0;
  q[0]=i;mark[i]=0;
  for(let j=0;j<tail;j++){
   const k=q[j],x=k%w,y=(k/w)|0;
   sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;
   for(const d of off){
    if((d===-1&&x===0)||(d===1&&x===w-1))continue;
    if(mark[k+d]){mark[k+d]=0;q[tail++]=k+d}
   }
  }
  if(tail<52||tail>N*.19)continue;
  const x0=sx/tail,y0=sy/tail,theta=Math.atan2(2*(sxy-sx*y0),sxx-sx*x0-syy+sy*y0)/2,u=Math.cos(theta),v=Math.sin(theta);
  let lo=Infinity,hi=-Infinity,top=lo,bottom=hi;
  for(let j=0;j<tail;j++){
   const dx=q[j]%w-x0,dy=((q[j]/w)|0)-y0,ax=dx*u+dy*v,ay=dy*u-dx*v;
   lo=Math.min(lo,ax);hi=Math.max(hi,ax);top=Math.min(top,ay);bottom=Math.max(bottom,ay);
  }
  const length=hi-lo,width=bottom-top,ratio=length/width,fill=tail/(length*width);
  if(length<29||width<3.2||ratio<4.1||ratio>16||fill<.45||fill>1.08)continue;
  let left=0,right=0;
  for(let j=0;j<tail;j++){
   const a=(q[j]%w-x0)*u+(((q[j]/w)|0)-y0)*v;
   left+=a<lo+length*.22;right+=a>hi-length*.22;
  }
  const taper=1-Math.min(left,right)/Math.max(left,right,1),dir=left>right?-1:1;
  let handle=0,total=0,extension=0;
  for(let x=2;x<length*.40;x+=2)for(let y=-width*.24;y<=width*.24;y+=1.5){
   const a=(dir>0?hi:lo)+dir*x,px=Math.round(x0+a*u-y*v),py=Math.round(y0+a*v+y*u);
   if(px<0||py<0||px>=w||py>=h)continue;
   total++;handle+=L[px+py*w]<119;
  }
  if(total<9||handle/total<.52||taper<.18)continue;
  extension=.31*length;
  const ax=(lo+hi+dir*extension)/2;
  out.push(region(x0+u*ax,y0+v*ax,Math.abs(u)*(length+extension)+Math.abs(v)*width+6,Math.abs(v)*(length+extension)+Math.abs(u)*width+6,w,h,'长刀疑似','锥形亮面与深色柄待核',clip(.31+.28*handle/total+.25*taper,0,.86),'亮面轮廓'));
 }
 return merge(out,5);
}
// Paired standing figures and a horizontal contour at shoulder height. A single
// photo cannot establish intent, rapid movement, or distinguish a performance.
// Estimate usable local contrast instead of fixing the same edge strength for
// bright and dim images. Never amplify a nearly flat frame without limit.
function exposureScale(L){
 const counts=new Uint32Array(256);for(const g of L)counts[g]++;
 let q=0,n=0;while(q<255&&(n+=counts[q])<L.length*.95)q++;
 return clip(q/200,.60,1);
}
// A weak horizontal HOG rectangle can be a facade or the edge of a bench.
// Require support across the long axis in the middle of the candidate. In a
// cluttered scene, compare the center with both adjacent bands, not a fixed y.
function floorSupport(data,b){
 const {w,h,p}=data;
 let support=0,background=0;
 for(let i=-9;i<=9;i++){
  let x=Math.round(w*(b.x+b.w*i/22));
  const color=y=>4*(x+w*clip(Math.round(h*(b.y+y*b.h)),0,h-1));
  const diff=(a,z)=>Math.max(Math.abs(p[a]-p[z]),Math.abs(p[a+1]-p[z+1]),Math.abs(p[a+2]-p[z+2]));
  const above=color(-.35),below=color(.35),c=color(0);
  if(diff(c,above)>28&&diff(c,below)>28)support++;
  if(diff(above,below)<42)background++;
 }
 return support>=13&&background>=7;
}
// Bent postures may only produce weak upright margins. Check the outline
// against paired lower limbs with a shared ground line and a coloured torso.
// The extra boxes never trigger a fall. Do not relabel an uncertain fall.
function recoverPosture(data,L,hits,people){
 const {w,h,p}=data;
 const feet=[];
 for(let y=Math.floor(.35*h);y<h-3;y++){
  let start=-1;
  for(let x=1;x<w;x++){
   const i=y*w+x;
   if(L[i]<120&&L[i+3*w]-L[i]>53){
    if(start<0)start=x;
   }else if(start>=0){
    let len=x-start;
    if(len>4&&len<.11*w)feet.push({x:(start+x)/2,y,len});
    start=-1;
   }
  }
 }
 if(feet.length>600)return;
 let found=[];
 for(let i=0;i<feet.length;i++)for(let j=i+1;j<feet.length;j++){
  let a=feet[i],b=feet[j],size=(a.len+b.len)/2,D=Math.abs(a.x-b.x),base=(a.y+b.y)/2;
  if(b.y-a.y>size*.4)break;
  if(size<7||D<size*.84||D>size*3.6||Math.min(a.len,b.len)<size*.61||base<3.7*size)continue;
  let x=(a.x+b.x)/2,H=size*5.7;
  if(people.some(o=>Math.abs(o.x*w-x)<o.w*w*.9&&Math.abs((o.y+.5*o.h)*h-base)<o.h*h*.35))continue;
  let candidate=hits.find(o=>Math.abs(o.x*w-x)<H*.52&&Math.abs((o.y+.5*o.h)*h-base)<H*.42&&o.h*h>H*.45&&o.h*h<H*2);
  if(!candidate)continue;
  const dark=(f)=>{
   let n=0;
   for(let dy=1;dy<=12;dy++){
    let row=Math.round(f.y-dy*size/8);
    let hit=false;
    for(let dx=-5;dx<=5;dx++){
     let col=Math.round(f.x+dx*size/8);if(L[row*w+col]<113){hit=true;break}
    }
    if(hit)n++;
   }
   return n;
  };
  if(dark(a)<9||dark(b)<9)continue;
  let rows=0,total=0,first=0,sx=0;
  for(let dy=10;dy<=48;dy++){
   let count=0,row=Math.round(base-dy*size/6);
   if(row<0)break;
   for(let dx=-16;dx<=16;dx++){
    const col=Math.round(x+dx*size/6),k=4*(row*w+col);
    if(col<0||col>=w)continue;
    const hi=Math.max(p[k],p[k+1],p[k+2]),lo=Math.min(p[k],p[k+1],p[k+2]);
    if(hi-lo>=60&&hi-lo>.44*hi&&hi>98){count++;sx+=col;total++}
   }
   if(count>4){rows++;first=dy}
   if(rows>5&&dy-first>4)break;
  }
  if(rows<8||total<90)continue;
  let height=(first/6+1.1)*size,width=Math.max(D+1.25*size,4*size);
  if(height<3.5*size||height<width*.8)continue;
  const center=(x+sx/total)/2;
  found.push(region(center,base-height/2,width,height,w,h,'行人','低姿态轮廓待核',.42+.1*candidate.confidence,'HOG与下肢轮廓'));
 }
 for(const b of merge(found,6,.35))if(!people.some(a=>overlap(a,b)>.42))people.push(b);
}
// Recover oblique or bent horizontal silhouettes with weak HOG support.
// Each candidate needs a compact foreground component, a long nearly
// horizontal principal axis, two visible ends and a non-rectangular outline.
function obliquePosture(data,L,weak,standing){
 const {w,h}=data,scale=exposureScale(L),seen=new Uint8Array(w*h),queue=new Int32Array(w*h),result=[];
 for(const threshold of [115*scale,149*scale]){
  seen.fill(0);
  for(let i=0;i<L.length;i++){
   if(seen[i]||L[i]>threshold)continue;
   let k=0,size=1,left=w,top=h,right=0,bottom=0,sx=0,sy=0,sxx=0,syy=0,sxy=0;
   queue[0]=i;seen[i]=1;
   while(k<size){
    const j=queue[k++],x=j%w,y=j/w|0;
    if(x<left)left=x;if(x>right)right=x;if(y<top)top=y;if(y>bottom)bottom=y;
    sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;
    if(x>0&&!seen[j-1]&&L[j-1]<=threshold){seen[j-1]=1;queue[size++]=j-1}
    if(x+1<w&&!seen[j+1]&&L[j+1]<=threshold){seen[j+1]=1;queue[size++]=j+1}
    if(y>0&&!seen[j-w]&&L[j-w]<=threshold){seen[j-w]=1;queue[size++]=j-w}
    if(y+1<h&&!seen[j+w]&&L[j+w]<=threshold){seen[j+w]=1;queue[size++]=j+w}
   }
   const len=right-left+1,depth=bottom-top+1;
   if(size<160||len<.11*w||len>.83*w||len<1.35*depth||left<2||right>w-3||top<2||bottom>h-3)continue;
   const cx=sx/size,cy=sy/size,vx=sxx/size-cx*cx,vy=syy/size-cy*cy,cov=sxy/size-cx*cy;
   const angle=.5*Math.atan2(2*cov,vx-vy);
   if(Math.abs(angle)>.52)continue;
   const u=Math.cos(angle),v=Math.sin(angle);
   let lo=Infinity,hi=-Infinity,a=Infinity,b=-Infinity;
   for(let m=0;m<size;m++){
    const x=queue[m]%w-cx,y=(queue[m]/w|0)-cy;
    const t=x*u+y*v,z=y*u-x*v;
    lo=Math.min(lo,t);hi=Math.max(hi,t);a=Math.min(a,z);b=Math.max(b,z);
   }
   const length=hi-lo+1,width=b-a+1,ratio=length/width,fill=size/(length*width);
   if(ratio<1.85||ratio>6||fill<.29||fill>.83)continue;
   const bins=new Uint32Array(10);
   for(let m=0;m<size;m++){
    const x=queue[m]%w-cx,y=(queue[m]/w|0)-cy;
    bins[Math.floor(10*(x*u+y*v-lo)/length)]++;
   }
   const mass=Array.from(bins,n=>10*n/size);
   const x=(left+right)/2,y=(top+bottom)/2;
   const support=weak.filter(o=>Math.abs(o.x*w-x)<length*.35&&Math.abs(o.y*h-y)<width*.62&&o.w*w>length*.55&&o.w*w<length*1.85);
   const best=Math.max(0,...support.map(o=>o.confidence));
   if(best<.30||!mass.every(k=>k>.20)||Math.min(mass[0],mass[9])>.98)continue;
   const prop=region(x,y,len,Math.max(depth,.3*length),w,h,'倒地','斜向轮廓待核',.35+.38*best,'HOG 与横向轮廓');
   if(standing.some(o=>overlap(o,prop)>.63&&o.confidence>.77))continue;
   result.push(prop);
  }
 }
 return merge(result,5);
}
function contact(data,L,people){
 const scale=exposureScale(L);
 const {w,h}=data,out=[];
 for(const a of people)for(const b of people){
  if(a.x>=b.x)continue;
  const H=(a.h+b.h)*h/2,D=(b.x-a.x)*w;
  if(Math.min(a.h,b.h)/Math.max(a.h,b.h)<.67||Math.abs(a.y-b.y)*h>.24*H||D<.33*H||D>.89*H)continue;
  let score=0;
  const start=Math.round(a.x*w+H*.11),end=Math.round(b.x*w-H*.11);
  for(let angle=-.5;angle<=.5;angle+=.1)for(let offset=-.42*H;offset<-.06*H;offset+=2){
   let n=0;
   for(let x=start;x<end;x++){
    const y=Math.round(h*(a.y+b.y)/2+offset+angle*(x-(start+end)/2)),i=x+y*w;
    let cross=Math.abs(L[i+w]-L[i-w])>37*scale||Math.abs(L[i+2*w]-L[i-2*w])>37*scale;
    for(let c=0;!cross&&c<3;c++)cross=Math.abs(data.p[4*(i+2*w)+c]-data.p[4*(i-2*w)+c])>52*scale;
    if(cross)n++;
   }
   score=Math.max(score,n/(end-start));
  }
  if(score>(Math.min(a.confidence,b.confidence)>.6?.55:.69)&&Math.max(a.confidence,b.confidence)>.53)out.push(region(w*(a.x+b.x)/2,h*(a.y+b.y)/2,D+H*.52,H*1.14,w,h,'冲突','近距伸臂轮廓待核',score*.22+.56*Math.min(a.confidence,b.confidence),'双人轮廓'));
 }
 return merge(out,6);
}
// Rectangular regions sustained by four edge segments adjacent to a pedestrian.
function parcels(data,L,people){
 const {w,h}=data,out=[];
 function edge(x,y,dx,dy,n){
  let points=0;
  for(let j=0;j<n;j+=2){
   const k=x+j*dx+(y+j*dy)*w,d=dx?w:1;
   let strong=Math.abs(L[k+d]-L[k-d])>33||Math.abs(L[k+d*2]-L[k-d*2])>33;
   for(let c=0;!strong&&c<3;c++)strong=Math.abs(data.p[4*(k+d*2)+c]-data.p[4*(k-d*2)+c])>49;
   points+=strong;
  }
  return points*2/n;
 }
 for(const a of people.slice(0,18)){
  const H=h*a.h,step=Math.max(2,Math.round(H/58));
  for(let dx=-H*.88;dx<=H*.25;dx+=step)for(let dy=-H*.82;dy<=.04*H;dy+=step){
   const X=Math.round(a.x*w+dx),Y=Math.round(a.y*h+dy);
   if(X<2||Y<2||X+H*.41>w-3||Y+H*.35>h-3)continue;
   for(let W=Math.round(H*.41);W<.81*H;W+=step){
    if(X+W>w-3||edge(X,Y,1,0,W)<.73)continue;
    for(let B=Math.round(H*.34);B<.88*H;B+=step){
     if(Y+B>h-3||edge(X,Y+B,1,0,W)<.72||edge(X,Y,0,1,B)<.59||edge(X+W,Y,0,1,B)<.59)continue;
     // Large parcels generally have broad, similarly colored surfaces.
     if(B*W<H*H*.24)continue;
     let mean=0,m2=0;
     for(let v=1;v<=7;v++)for(let u=1;u<=7;u++){
      const t=L[X+Math.round(u*W/8)+(Y+Math.round(v*B/8))*w];
      mean+=t;m2+=t*t;
     }
     if(m2/49-(mean/49)**2>29**2)continue;
     out.push(region(X+W*.5,Y+B*.5,W,B,w,h,'超大包裹','近身大矩形待核',.48,'邻接轮廓'));
    }
   }
  }
 }
 return merge(out,6);
}

// Color components with rectangular body and narrow double-rail handle.
// No face, identity, text or filename features are used.
function wheeledCases({w,h,p},L){
 const categories=['黑','灰','白','棕','橙','黄','绿','青','蓝','紫','粉','红'];
 const map=new Uint8Array(w*h),labels=new Uint8Array(w*h),stack=new Int32Array(w*h),out=[];
 for(let i=0;i<map.length;i++)map[i]=categories.indexOf(palette(p[i*4],p[i*4+1],p[i*4+2]));
 for(let i=0;i<map.length;i++){
  if(labels[i])continue;
  let x1=w,x2=0,y1=h,y2=0,k=1,size=0;stack[0]=i;labels[i]=1;
  const col=map[i];
  while(k){
    const j=stack[--k],x=j%w,y=Math.floor(j/w);size++;
    x1=Math.min(x1,x);x2=Math.max(x2,x);y1=Math.min(y1,y);y2=Math.max(y2,y);
    for(let n of [j-w,j+w,j-1,j+1])if(!labels[n]&&map[n]===col&&Math.abs(n%w-x)<2){labels[n]=1;stack[k++]=n}
  }
  const a=x2-x1+1,b=y2-y1+1;
  if(a<9||b<13||b>h*.55||y2<h*.38||y1<b*.26||a/b<.45||a/b>1.36||size/(a*b)<.64)continue;
  let hits=[];
  for(let x=x1+Math.round(.17*a);x<x2-.13*a;x++){
    let run=0;const gap=Math.max(2,Math.round(.085*a));
    for(let y=y1-1;y>=y1-b*.65&&y>2;y--){
      let j=y*w+x;
      if(Math.max(L[j-gap],L[j+gap])-L[j]>19&&L[j]<126)run++;
    }
    if(run>=.23*b)hits.push(x)
  }
  if(hits.length<2||hits.at(-1)-hits[0]<.16*a)continue;
  // Both lower corners should contact the ground separately; a continuous
  // horizontal band underneath a coloured panel is a weak rolling-case cue.
  let wheels=0;
  for(let y=y2;y<Math.min(h,y2+Math.max(4,b*.2));y++){
   const mid=y*w+Math.round((x1+x2)/2);
   let darkL=0,darkR=0;
   for(let dx=0;dx<=a*.36;dx++){
    darkL+=L[mid]-L[y*w+x1+dx]>20;
    darkR+=L[mid]-L[y*w+x2-dx]>20;
   }
   if(darkL>=2&&darkR>=2)wheels++;
  }
  if(wheels<2)continue;
  out.push(region((x1+x2)/2,(y1+y2)/2,a,b,w,h,'行李箱',categories[col]+'色行李箱',.63,'箱体与拉杆轮廓'));
 }
 return merge(out,12,.42)
}
function vehiclePaint(data,b){
 let {w,h,p}=data,votes={};
 for(let y=-.25;y<=.09;y+=.025)for(let x=-.32;x<=.32;x+=.03){
  const j=4*(Math.round(w*(b.x+b.w*x))+w*Math.round(h*(b.y+b.h*y)));
  const col=palette(p[j],p[j+1],p[j+2]);
  votes[col]=(votes[col]||0)+1
 }
 const eligible=Object.keys(votes).filter(c=>votes[c]>=22&&c!=='灰'&&c!=='黑');
 const tone=eligible.sort((u,v)=>votes[v]-votes[u])[0];
 if(tone)b.tag=tone+'色'+b.kind;
}
window.detectFrame=async function(source,n){
 if(!source||!source.width||!source.height)throw Error('未读取到可用图片');
 n=Number(n);
 const data=shrink(source,480),L=luminance(data),hits=[],extras=[];
 if(n===6){const found=metal(data,L);return window.refineProps?window.refineProps(source,n,found,[],metal,parcels,shrink,luminance):found}
 const maximum=n===3?448:(n===1||n===5?800:608);
 if([1,2,5,7,9].includes(n)){
  const scales=[];
  for(let s=maximum;s>=128;s=Math.floor(s/1.14)){
   const ratio=s/Math.max(source.width,source.height);
   if(Math.round(source.width*ratio)<64||Math.round(source.height*ratio)<128)break;
   scales.push(s)
  }
  if(n===7||n===9)await scanPyramid(source,scales,.18,hits);
  else await scanPyramid(source,scales.concat(n===2?[728,840]:[912,1040,1184]),-.85,hits);
 }else if(n===4){
  // A left-to-right HOG scan has both a sampling-grid bias and a learned
  // orientation bias. If a scan lacks two confident pedestrian windows
  // and no pair has already been found, retry in reverse. Evaluate pairs
  // within one view to avoid multiplying background proposals.
  const mirror=document.createElement('canvas');
  const pairs=[];
  for(const view of [source,mirror]){
   if(view===mirror){
    mirror.width=source.width;mirror.height=source.height;
    const g=mirror.getContext('2d',{willReadFrequently:true});
    g.setTransform(-1,0,0,1,mirror.width,0);g.drawImage(source,0,0);
   }
   const found=[];
   for(let s=maximum;s>=128;s=Math.floor(s/1.14))if(!level(view,s,0,-.55,found))break;
   const raw=view===source?data:shrink(view,480);
   const arms=contact(raw,view===source?L:luminance(raw),merge(found,40,.48));
   if(view===mirror)for(const b of found.concat(arms))b.x=1-b.x;
   hits.push(...found);pairs.push(...arms);
   if(pairs.length||merge(found.filter(b=>b.confidence>=sigmoid(.18)),2,.48).length===2)break;
  }
  mirror.width=mirror.height=1;
  extras.push(...merge(pairs,6));
 }else for(let s=maximum;s>=128;s=Math.floor(s/1.14)){
  if(!level(source,s,0,n===3?-1.4:.18,hits))break
 }
 const people=merge(hits.filter(x=>x.confidence>=(n===2?.60:sigmoid(.18))),96,.48);
 if([1,2,5].includes(n)&&window.refineCrowd)window.refineCrowd(source,people,hits,data);
 people.forEach(a=>{a.tag=garment(data,a)});
 if([2,7,9].includes(n)){const cars=vehicles(data,L);cars.forEach(b=>vehiclePaint(data,b));extras.push(...cars)}
 if([7,9].includes(n))extras.push(...wheeledCases(data,L));
 if(n===3){
  const fall=[];
  for(let s=448;s>=128;s=Math.floor(s/1.16))for(let side of [-1,1])level(source,s,side,-1,fall);
  recoverPosture(data,L,hits.sort((a,b)=>b.confidence-a.confidence),people);
  extras.push(...merge(fall.filter(b=>b.confidence>=sigmoid(.35)),12,.52).filter(a=>(a.confidence>=.70||floorSupport(data,a))&&!people.some(b=>overlap(a,b)>.39&&b.confidence>=a.confidence)));
  if(!extras.length)extras.push(...obliquePosture(data,L,fall,people));
 }
 if(n===8){const ps=parcels(data,L,people);extras.push(...(window.refineProps?window.refineProps(source,n,ps,people,metal,parcels,shrink,luminance):ps))}
 if([7,9].includes(n)&&window.improve79)await window.improve79(source,people,extras,level,merge,n,scanPyramid);
 return [...people,...extras].map(a=>({...a,confidence:Math.round(a.confidence*100)/100}));
};
})();
