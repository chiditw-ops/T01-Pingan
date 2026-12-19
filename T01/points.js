/* Pixel-only head proposals. See model/PET-NOTICE.txt. A density grid can
 * reject a proposal but never creates a point. The two polarity passes are
 * alternatives, not additive counts. No tracking of these approximate centers. */
(()=>{
'use strict';
const S=64,N=256*256,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function supportMap(d,img){
 const m=d.fine,sm=new Float32Array(S*S);
 let left=S,top=S,right=0,bottom=0;
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){
  let sum=0;
  for(let v=Math.max(0,y-1);v<=Math.min(S-1,y+1);v++)
   for(let u=Math.max(0,x-1);u<=Math.min(S-1,x+1);u++)sum+=m.cells[v*S+u];
  sm[y*S+x]=sum/9;
  if(sum/9>.08){
   left=Math.min(x,left);top=Math.min(y,top);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1)
  }
 }
 if(right-left<6||bottom-top<6)return null;
 const axis=(start,span,l,r,L)=>{
  const a=Math.round(start*L),b=Math.round(span*L);
  const lo=Math.floor(a+b*l/S),size=Math.floor(b*(r-l)/S);
  const s=Math.min(L,Math.floor(size*1.2));
  return [clamp(lo+Math.floor((size-s)/2),0,L-s)/L,s/L]
 };
 const [x,w]=axis(m.x,m.w,left,right,img.width),[y,h]=axis(m.y,m.h,top,bottom,img.height);
 const at=o=>{
  const i=Math.floor((o.x-m.x)*S/m.w),j=Math.floor((o.y-m.y)*S/m.h);
  return i>=0&&j>=0&&i<S&&j<S?sm[j*S+i]:0
 };
 return {rect:{x,y,w,h},at}
}
async function project(session,rgb,r,reverse){
 const values=new Float32Array(N*3);
 for(let i=0,j=0;i<N;i++,j+=4){
  const lum=(.299*rgb[j]+.587*rgb[j+1]+.114*rgb[j+2])/255;
  const mono=reverse===2?.65*lum:1-lum;
  values[i]=((reverse?mono:rgb[j]/255)-.485)/.229;
  values[i+N]=((reverse?mono:rgb[j+1]/255)-.456)/.224;
  values[i+2*N]=((reverse?mono:rgb[j+2]/255)-.406)/.225
 }
 const arg=new ort.Tensor('float32',values,[1,3,256,256]);let out;
 try{
  out=(await session.run({image:arg})).points;
  const t=out.data,list=[];
  if(t.length!==15360||!t.every(Number.isFinite))throw Error('点定位模型输出异常');
  for(let i=0;i<t.length;i+=3){
   const y=t[i]/256,x=t[i+1]/256,score=t[i+2];
   if(score>=.4&&score<=1&&x>0&&x<1&&y>0&&y<1)list.push({x:r.x+x*r.w,y:r.y+y*r.h,score})
  }
  return list
 }finally{arg.dispose();out?.dispose()}
}
async function localize(img,r,dual){
 const session=await neuralSession('points');
 const c=document.createElement('canvas');c.width=c.height=256;
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingQuality='high';
 ctx.drawImage(img,r.x*img.width,r.y*img.height,r.w*img.width,r.h*img.height,0,0,256,256);
 const rgb=ctx.getImageData(0,0,256,256).data;c.width=c.height=1;
 if(!dual)return [await project(session,rgb,r,2)];
 if(!window.T01Native)return [await project(session,rgb,r,false),await project(session,rgb,r,true)];
 const pair=await Promise.allSettled([project(session,rgb,r,false),project(session,rgb,r,true)]);
 const bad=pair.find(x=>x.status==='rejected');
 if(bad)throw bad.reason;
 return pair.map(x=>x.value)
}
function addPoints(img,heads,candidates,size){
 const list=[...heads],W=img.width,H=img.height;
 for(const p of candidates.sort((a,b)=>b.score-a.score)){
  const diameter=size(p);
  // w,h are a suppression footprint, not inferred face bounds.
  if(list.some(b=>Math.hypot((b.x-p.x)*W,(b.y-p.y)*H)<Math.max(diameter*.62,Math.min(b.w*W,b.h*H)*.68)))continue;
  list.push({...p,w:diameter/W,h:diameter/H,confidence:p.score,kind:'行人',label:'head',method:'PET',tag:'远景头部候选'})
 }
 return list
}
window.denseHeadPoints=async(img,heads,d,shared)=>{
 const evidence=supportMap(d,img);
 if(!evidence)return heads;
 const {rect,at}=evidence;
 const work=()=>localize(img,rect,true);
 const pair=await (shared?shared.once('points:dense',work):work());
 const area=Math.sqrt(d.fine.w*d.fine.h*img.width*img.height)/S;
 const diameter=o=>clamp(.8*area/Math.sqrt(at(o)),4,24);
 const candidates=list=>list.filter(o=>at(o)>.085&&o.score>=.55);
 const good=pair.map(candidates);
 // Low contrast can hide a whole cluster in either polarity. Only retry if
 // both scans poorly cover a substantial independently predicted mass.
 if(Math.max(...good.map(a=>a.length))<.24*d.refined&&d.refined>90){
  const dim=()=>localize(img,rect,false);
  const [rescue]=await (shared?shared.once('points:dim',dim):dim());
  good.push(candidates(rescue))
 }
 // Prefer strong proposals in a contiguous concentration. Isolated responses
 // to reflective trim, banners or headlights do not justify an extra count.
 const supported=good.map(list=>list.filter(o=>list.some(b=>b!==o&&Math.hypot((b.x-o.x)*img.width,(b.y-o.y)*img.height)<2.8*diameter(o))));
 const score=list=>list.reduce((sum,o)=>sum+o.score*Math.min(.25,at(o)),0);
 const best=supported.reduce((a,b)=>score(b)>score(a)?b:a);
 if(best.length<6)return heads;
 return addPoints(img,heads,best,diameter)
};
})();
