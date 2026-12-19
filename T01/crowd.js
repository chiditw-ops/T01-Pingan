/* Crowd refinement for the #01, #02 and #05 image views.
   HOG windows are deliberately broad. Verify weak proposals with compact
   dark contours, clothing contrast, multiscale support and sensible overlap.
   No face or identity classification and no data carried between images. */
(()=>{
'use strict';
function refineCrowd(source,people,hits,{w,h,p}){
 if(!hits.length || !w || !h || w*h>1000000)return;
 const N=w*h,L=new Uint8Array(N),hist=new Uint32Array(256),mark=new Uint8Array(N),q=new Int32Array(N);
 for(let i=0,k=0;i<N;i++,k+=4)hist[L[i]=(p[k]*77+p[k+1]*150+p[k+2]*29)>>8]++;
 let med=0,total=0;while(med<255&&(total+=hist[med])<N*.5)med++;
 const proposals=[],base=hits.map(a=>({x:a.x*w,y:a.y*h,H:a.h*h,conf:a.confidence,a})).sort((a,b)=>b.conf-a.conf).slice(0,3200);
 const delta=(i,j)=>Math.max(Math.abs(p[i]-p[j]),Math.abs(p[i+1]-p[j+1]),Math.abs(p[i+2]-p[j+2]));
 function shape(x,y,H){
  if(x<H*.18||x+H*.18>w-1||y+H*.38>=h-1||y<H*.3)return 0;
  const id=(dx,dy)=>4*(Math.round(x+dx*H)+w*Math.round(y+dy*H));
  let out=0,legs=0,coherence=0;
  const diff=Math.max(14,.24*med);
  let center=id(0,-.13);
  for(let dy of [-.2,-.13,-.06,.01]){
   for(let s of [-1,1]){
    let u=id(.043*s,dy),v=id(.195*s,dy);
    out+=Math.min(1,delta(u,v)/diff);
    coherence+=Math.min(1,delta(u,center)/diff);
   }
  }
  for(let dy of [.12,.22,.34]){
   for(let s of [-1,1]){
    let i=id(.045*s,dy),j=id(.145*s,dy);
    legs+=Math.min(1,delta(i,j)/diff);
   }
  }
  return out/8*.55+(1-coherence/8)*.25+legs/6*.2;
 }
 function suggest(x,t,d){
   let H=d/.17,y=t+H*.5;
   let conf=0,support=0,best=null;
   for(let c of base){
    let X=Math.abs(c.x-x),Y=Math.abs(c.y-y);
    if(X>.095*H||Y>.29*H||c.H<.78*H||c.H>1.9*H)continue;
    let v=c.conf*Math.max(.1,1-X/H*3-Y/H*.7);
    if(v>conf){conf=v;best=c}
    support++;
   }
   if(!best)return;
   // Use a compromise between contour and window sizes.
   H=.7*H+.3*Math.min(H*1.18,Math.max(H*.82,best.H*.87)); y=t+.5*H;
   let contrast=shape(x,y,H);
   let score=conf+.35*contrast+.02*Math.min(support,5);
   proposals.push({x,y,H,score,contrast,conf,support,best:best.a})
 }
 const tid=Math.max(10,.59*med);
 for(const cut of [.62*tid,.7*tid,.85*tid,tid,1.18*tid]){
  mark.fill(0);
  for(let i=0;i<N;i++){
   if(mark[i]||L[i]>cut)continue;
   let count=1,u=0;mark[i]=1;q[0]=i;
   let l=w,r=0,t=h,b=0;
   while(u<count){
    let k=q[u++],x=k%w,y=k/w|0;
    if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
    if(x>0&&!mark[k-1]&&L[k-1]<=cut){mark[k-1]=1;q[count++]=k-1}
    if(x<w-1&&!mark[k+1]&&L[k+1]<=cut){mark[k+1]=1;q[count++]=k+1}
    if(y>0&&!mark[k-w]&&L[k-w]<=cut){mark[k-w]=1;q[count++]=k-w}
    if(y<h-1&&!mark[k+w]&&L[k+w]<=cut){mark[k+w]=1;q[count++]=k+w}
   }
   let dx=r-l+1,dy=b-t+1;
   if(dx<4||dy<3||dx>w*.14||dx<dy*.75||dx>dy*2.1||count<dx*dy*.49||count>dx*dy*.94)continue;
   suggest((l+r)/2,t,dx);
  }
 }
 const keep=[];
 // Overlapping windows from a compressed or partially hidden silhouette
 // can have quite different heights. Suppress by the larger span.
 const plausible=a=>a.contrast>.53&&(a.score>.83||(a.contrast>.70&&a.support>=2));
 const dup=(a,b)=>Math.abs(a.x-b.x)<Math.max(a.H,b.H)*.17&&Math.abs(a.y-b.y)<Math.max(a.H,b.H)*.305;
 proposals.sort((a,b)=>b.score-a.score);
 for(let a of proposals){
  if(keep.length>=96)break;
  if(a.score>=.70&&plausible(a)&&!keep.some(b=>dup(a,b)))keep.push(a);
 }
 // A camera can provide a soft perspective prior only when enough
 // independently supported windows agree on the scale change.
 const anchors=keep.filter(b=>b.score>=.86&&b.contrast>.6).slice(0,48);
 let expected=null;
 if(anchors.length>=4){
  const median=v=>v.sort((a,b)=>a-b)[v.length>>1],slopes=[];
  for(const a of anchors)for(const b of anchors)if(a.y-b.y>.15*h)slopes.push((a.H-b.H)/(a.y-b.y));
  if(slopes.length>=3){
   const slope=median(slopes),offset=median(anchors.map(b=>b.H-b.y*slope)),line=y=>y*slope+offset;
   if(Math.abs(slope)<1.5&&median(anchors.map(b=>Math.abs(line(b.y)-b.H)/b.H))<.14)expected=line;
  }
 }
 // JPEG speckling can divide one outline into several compact contours.
 // Recheck proposals against the geometry of the current view only. A
 // weak response needs both size agreement and local supporting evidence.
 if(expected){
  keep.length=0;
  for(const a of proposals){
   if(keep.length>=96)break;
   const projected=expected(a.y),ratio=projected>0?a.H/projected:0;
   if(projected>0&&(ratio<.72||ratio>1.24)&&a.score<1.17)continue;
   const backed=ratio>.82&&ratio<1.18&&a.contrast>.75&&anchors.length>=10&&
    (a.support>=3||anchors.some(o=>Math.abs(o.x-a.x)<a.H*.25&&
      Math.abs(o.y-a.y)<a.H&&Math.abs(o.y-a.y)>a.H*.34));
   // Lower the evidence threshold only if other verified windows bracket the
   // candidate, e.g. when the middle pedestrian is partially occluded.
   const bracketed=backed&&[-1,1].every(dir=>anchors.some(o=>Math.abs(o.x-a.x)<a.H*.24&&
    dir*(o.y-a.y)>.34*a.H&&dir*(o.y-a.y)<a.H));
   const floor=bracketed ? .63 : (backed ? .68 : .70);
   if(a.score>=floor&&(ratio>=.8||a.score>=.86)&&plausible(a)&&!keep.some(b=>dup(a,b)))keep.push(a);
  }
 }
 for(let a of base){
  if(keep.length>=96||a.conf<.58)break;
  const height=a.H*.88, projected=expected&&expected(a.y);
  const consistent=projected>0&&Math.abs(height-projected)<projected*.14;
  const between=consistent&&[-1,1].every(d=>anchors.some(o=>Math.abs(o.x-a.x)<height*.25&&d*(o.y-a.y)>height*.34&&d*(o.y-a.y)<height));
  const contrast=shape(a.x,a.y,height);
  const adjacent=consistent&&anchors.some(o=>Math.abs(o.x-a.x)<height*.18&&Math.abs(o.y-a.y)>height*.34&&Math.abs(o.y-a.y)<height);
  const solid=consistent&&(between||a.conf>=.76||adjacent)&&a.conf>=.65&&contrast>(between ? .69 : .80);
  if(a.conf<.76&&!(between&&contrast>.64&&anchors.length>=6)&&!solid)continue;
  if(projected>0&&a.conf<.90&&(height<projected*.78||height>projected*1.4||contrast<.66))continue;
  if(!expected&&a.conf<.89&&anchors.length>=2){
   // Reject unusually small isolated foreground fragments in sparse views.
   if(anchors.every(o=>o.y<a.y)&&anchors.some(o=>o.H>height*1.36))continue;
  }
  if(a.conf<.80&&contrast<.62)continue;
  const prop={...a,H:a.H*.88,score:a.conf,conf:a.conf};
  // Allow closer centres for aligned, partially occluded pedestrians only
  // where relative height and torso contrast support a separate window.
  const gap=solid ? .285 : (a.conf<.76 ? .44 : .375);
  if(!keep.some(b=>Math.abs(prop.x-b.x)<Math.max(prop.H,b.H)*.17&&Math.abs(prop.y-b.y)<Math.max(prop.H,b.H)*gap))keep.push(prop);
 }

 // A person partly behind a vehicle or another silhouette can lose the full
 // HOG window. Search for short dark horizontal spans with contrast at the
 // top, bottom and sides. Require torso contrast and nearby HOG evidence.
 // For a span at row r, estimate H from H = expected(r + 0.44 * H).
 if(expected&&keep.length<96){
  const scale=1-(expected(1)-expected(0))*.44;
  const rescue=[],threshold=Math.max(12,.54*med);
  for(let row=1;row<h-1&&rescue.length<512;row++){
   const H=expected(row)/scale,y=row+.44*H;
   if(H<12||H>h||y-H*.53<0||y+H*.39>=h)continue;
   const min=H*.11,max=H*.24;
   let l=0;
   for(let r=0;r<w;r++){
    if(L[row*w+r]<threshold)continue;
    const d=r-l,x=.5*(r-1+l);l=r+1;
    if(d<min||d>max||x<H*.21||x+H*.21>=w)continue;
    if(keep.some(b=>Math.abs(x-b.x)<Math.max(H,b.H)*.24&&Math.abs(y-b.y)<Math.max(H,b.H)*.31))continue;
    const at=(dx,dy)=>L[Math.round(y+dy*H)*w+Math.round(x+dx*H)];
    const dark=at(0,-.44);
    if(!(at(0,-.53)>dark+.16*med&&at(0,-.34)>dark+.17*med&&at(0,-.465)<threshold&&at(0,-.415)<threshold))continue;
    const contrast=shape(x,y,H);
    if(contrast<.69)continue;
    let edges=0;
    for(let side of [-1,1]){
     for(let dy of [-.465,-.44,-.415]){
      const inner=at(.032*side,dy),outer=at(.117*side,dy);
      if(inner<threshold&&outer-inner>.12*med)edges++;
     }
    }
    if(edges<3)continue;
    let best=null,support=0;
    for(let c of base){
     if(Math.abs(c.x-x)>H*.165||Math.abs(c.y-y)>H*.32||c.H<H*.58||c.H>H*2)continue;
     if(!best)best=c;
     if(++support>=6)break;
    }
    if(!best||(support<2&&best.conf<.62)||best.conf<.38)continue;
    if(best.conf<.58&&contrast<.76)continue;
    const score=best.conf+.4*contrast+.025*Math.min(support,6);
    rescue.push({x,y,H,conf:best.conf,score,contrast,support,best:best.a})
   }
  }
  rescue.sort((a,b)=>b.score-a.score);
  for(const a of rescue){
   if(keep.length>=96)break;
   if(!keep.some(b=>dup(a,b)))keep.push(a);
  }
 }
 people.length=0;
 for(let item of keep.slice(0,96)){
  let a=item.best||item.a;
  if(!a)continue;
  people.push({...a,x:item.x/w,y:item.y/h,w:Math.min(item.H*.46,2*item.x,2*(w-item.x))/w,h:Math.min(item.H,2*item.y,2*(h-item.y))/h,method:item.best?'HOG + 轮廓复核':'HOG'})
 }
}
window.refineCrowd=refineCrowd;
})();
