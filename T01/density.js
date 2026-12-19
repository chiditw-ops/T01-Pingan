/* Entirely local. Density mass is an aggregate, never an individual box or tracking ID.
 * DM-Count ONNX weight provenance and notices are in model/DENSITY-NOTICE.txt. */
(()=>{
'use strict';
const full={x:0,y:0,w:1,h:1},S=64,cache=new WeakMap();
const clamp=(v,m)=>Math.min(m,Math.max(0,v));
async function pass(img,r){
 const session=await neuralSession('density');
 const c=document.createElement('canvas');c.width=c.height=512;
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingQuality='high';
 ctx.drawImage(img,r.x*img.width,r.y*img.height,r.w*img.width,r.h*img.height,0,0,512,512);
 const rgb=ctx.getImageData(0,0,512,512).data,N=512*512,values=new Float32Array(3*N);
 for(let i=0,j=0;i<N;i++,j+=4){
  values[i]=(rgb[j]/255-.485)/.229;
  values[i+N]=(rgb[j+1]/255-.456)/.224;
  values[i+2*N]=(rgb[j+2]/255-.406)/.225;
 }
 c.width=c.height=1;
 const arg=new ort.Tensor('float32',values,[1,3,512,512]);
 let out;
 try{
  out=(await session.run({serving_default_args_0:arg})).serving_default_output_0_output;
  const cells=out.data.slice();
  if(cells.length!==4096||!cells.every(v=>Number.isFinite(v)&&v>=0))throw Error('密度网格异常');
  return {...r,cells}
 }finally{arg.dispose();out?.dispose()}
}
function overlap(a,b){
 const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);
 return {x,y,w:Math.max(0,Math.min(a.x+a.w,b.x+b.w)-x),h:Math.max(0,Math.min(a.y+a.h,b.y+b.h)-y)}
}
// Integrate fractional cell coverage. A boundary through a cell splits its mass.
function mass(a,rect){
 const z=overlap(a,rect);
 if(!(z.w>0&&z.h>0))return 0;
 const l=(z.x-a.x)*S/a.w,r=clamp(l+z.w*S/a.w,S),t=(z.y-a.y)*S/a.h,b=clamp(t+z.h*S/a.h,S);
 let value=0;
 for(let y=Math.floor(t);y<b;y++){
  let row=0;
  for(let x=Math.floor(l);x<r;x++)row+=a.cells[y*S+x]*(Math.min(r,x+1)-Math.max(l,x));
  value+=row*(Math.min(b,y+1)-Math.max(t,y))
 }
 return value
}
function peakView(a,img){
 const acc=new Float64Array(65*65);
 let best={mass:0};
 for(let j=1;j<=S;j++)for(let i=1;i<=S;i++){
  const k=j*65+i;
  acc[k]=a.cells[(j-1)*S+i-1]+acc[k-1]+acc[k-65]-acc[k-66];
  if(i<12||j<12)continue;
  const sum=acc[k]-acc[k-12]-acc[k-780]+acc[k-792];
  if(sum>best.mass)best={mass:sum,cx:(i-6)/S,cy:(j-6)/S}
 }
 if(best.mass<12)return null;
 const size=Math.round(Math.min(img.width,img.height)*.64);
 const w=size/img.width,h=size/img.height;
 return {x:clamp(best.cx-w/2,1-w),y:clamp(best.cy-h/2,1-h),w,h}
}
async function estimate(img){
 const coarse=await pass(img,full),total=mass(coarse,full);
 if(total<35)return null;
 const rect=peakView(coarse,img);
 if(!rect)return null;
 const fine=await pass(img,rect);
 // A low-contrast crop can lose the very cluster under examination.
 // Use both resolutions as separate measurements. Do not add overlapping estimates.
 const outside=total-mass(coarse,rect),refined=outside+mass(fine,rect);
 return {coarse,fine,total,refined}
}
window.scanDenseRiders=async function(img,heads,shared){
 // Very small, clustered head detections remain informative under motion blur
 // even when the vehicle bodies are occluded. Confirm with an independent density map.
 const small=heads.filter(o=>o.h*img.height<24);
 const cluster=small.length>=12&&small.length>=.30*heads.length&&
   small.some(p=>small.filter(o=>Math.abs(o.x-p.x)<.2&&Math.abs(o.y-p.y)<.2).length>=10);
 if(!cluster){
  const objects=await realDetections(img,2,shared);
  const bikes=objects.filter(o=>['motorcycle','bicycle'].includes(o.label)&&o.score>=.28);
  if(bikes.length<5)return null;
 }
 const run=()=>estimate(img);
 const data=await (shared?shared.once('density:two-wheels',run):run());
 if(!data||Math.min(data.total,data.refined)<30||Math.min(data.total,data.refined)<heads.length)return null;
 if(data.total<1.6*heads.length&&Math.max(data.total,data.refined)<1.6*heads.length)return null;
 return data
};
function summary(d,z){
 const raw=mass(d.coarse,z);
 const extra=mass(d.fine,z)-mass(d.coarse,overlap(d.fine,z));
 const detail=Math.max(0,raw+extra);
 return {low:Math.round(Math.min(raw,detail)),high:Math.round(Math.max(raw,detail)),coarse:Math.round(raw),refined:Math.round(detail)}
}
window.densityFor=(f,z)=>{
 if(!f?.density||f.edited||f.restored)return null;
 const d=f.density;
 let zones=cache.get(d);
 if(!zones)cache.set(d,zones=new Map());
 const key=[z.x,z.y,z.w,z.h].join(',');
 if(!zones.has(key)){
  if(zones.size>100)zones.clear();
  zones.set(key,{all:summary(d,full),zone:summary(d,z)})
 }
 return zones.get(key)
};
window.densityText=q=>q.low===q.high?'约 '+q.low:q.low+'–'+q.high;
const charts=new WeakMap();
window.paintDensity=(g,d,w,h)=>{
 if(!d)return;
 if(!charts.has(d)){
  const c=document.createElement('canvas');c.width=128;c.height=128;
  const ctx=c.getContext('2d'),pix=ctx.createImageData(128,128),p=pix.data;
  for(let j=0,k=0;j<128;j++)for(let i=0;i<128;i++,k+=4){
   const z={x:i/128,y:j/128,w:1/128,h:1/128};
   const a=mass(d.coarse,z),b=a+mass(d.fine,z)-mass(d.coarse,overlap(d.fine,z));
   const v=clamp((a+Math.max(0,b))*4.4,1);
   p[k]=Math.min(255,520*v);p[k+1]=Math.min(230,80+370*(1-Math.abs(2*v-1)));p[k+2]=245*(1-v);
   p[k+3]=Math.min(160,v*450);
  }
  ctx.putImageData(pix,0,0);charts.set(d,c)
 }
 g.save();g.imageSmoothingEnabled=true;g.drawImage(charts.get(d),0,0,w,h);g.restore()
};
})();

