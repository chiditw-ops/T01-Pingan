/* 06/08. Local pixel analysis. A scene score alone never supplies a box.
   Boxes carry uncalibrated screening scores. No stored templates, signatures,
   personal attributes, filenames or timestamps enter these routines. */
(()=>{
'use strict';
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
function proposal(rect,kind,tag,confidence,method){
 const l=clamp(rect.x-rect.w/2),r=clamp(rect.x+rect.w/2),t=clamp(rect.y-rect.h/2),b=clamp(rect.y+rect.h/2);
 return {kind,tag,confidence:Math.round(1000*clamp(confidence,.01,.99))/1000,method,x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t};
}
function raster(img,maxSize){
 const c=document.createElement('canvas'),w0=img.naturalWidth||img.width,h0=img.naturalHeight||img.height;
 const s=Math.min(1,maxSize/Math.max(w0,h0)),w=c.width=Math.round(w0*s),h=c.height=Math.round(h0*s);
 const g=c.getContext('2d',{willReadFrequently:true});
 g.imageSmoothingQuality='high';g.drawImage(img,0,0,w,h);
 const p=g.getImageData(0,0,w,h).data;c.width=c.height=1;
 return {w,h,p};
}
function overlap(a,b){
 let w=Math.max(0,Math.min(a.w,b.w,(a.w+b.w)*.5-Math.abs(a.x-b.x))),h=Math.max(0,Math.min(a.h,b.h,(a.h+b.h)*.5-Math.abs(a.y-b.y)));
 return w*h/Math.max(.000001,Math.min(a.w*a.h,b.w*b.h));
}
function unique(arr,max,cut=.43){
 const keep=[];
 for(const q of arr.sort((a,b)=>b.confidence-a.confidence)){
  if(q.w<=0||q.h<=0||keep.some(p=>overlap(p,q)>cut))continue;
  keep.push(q);
  if(keep.length>=max)break;
 }
 return keep;
}
// Summed-area tables: constant-time tests of object interiors and outlines.
function table(w,h,s){
 const d=w+1,a=new Float32Array(d*(h+1));
 for(let y=0;y<h;y++){
  let sum=0;
  for(let x=0;x<w;x++)a[(y+1)*d+x+1]=(sum+=s[y*w+x])+a[y*d+x+1];
 }
 return (x,y,W,H)=>{const i=y*d+x,j=i+H*d;return (a[i]+a[j+W]-a[i+W]-a[j])/(W*H)};
}
// Cargo is evaluated relative to a nearby carrier and its visible supports.
// A tan region by itself is not a package: walls, floors and people have
// similar tones. Require independent enclosure edges and internal structure.
function cargo(img,objects,sem){
 const {w,h,p}=raster(img,348),N=w*h;
 if(Math.min(w,h)<64)return [];
 const tan=new Float32Array(N),dark=new Float32Array(N),dx=new Float32Array(N),dy=new Float32Array(N);
 // Use a diffuse highlight instead of an isolated lamp for exposure scaling.
 const hist=new Uint32Array(256);
 for(let i=0;i<p.length;i+=4)hist[(p[i]+2*p[i+1]+p[i+2])>>2]++;
 let white=255,count=0;
 for(;white>0&&count<.015*N;white--)count+=hist[white];
 if(white<184&&white>55){
  const gain=Math.min(2,213/white);
  for(let j=0;j<p.length;j+=4){p[j]*=gain;p[j+1]*=gain;p[j+2]*=gain}
 }
 for(let i=0;i<N;i++){
  const k=4*i,r=p[k],g=p[k+1],b=p[k+2],v=(r+g+b)/3;
  const d=r-b;
  if(v>35&&v<235&&d>12&&r>g&&g>=b&&d<150){
   const hue=(g-b)/d;
   tan[i]=clamp((hue-.045)*7)*clamp((.85-hue)*6)*clamp((d-12)/15)*clamp((150-d)/40);
  }
  dark[i]=clamp((100-v)/55);
  if(i%w<2||i%w>=w-2||i<w*2||i>=w*(h-2))continue;
  const edge=j=>clamp((Math.abs(p[k-j]-p[k+j])+Math.abs(p[k-j+1]-p[k+j+1])+Math.abs(p[k-j+2]-p[k+j+2])-54)/156);
  dx[i]=edge(8);dy[i]=edge(8*w);
 }
 const T=table(w,h,tan),X=table(w,h,dx),Y=table(w,h,dy),D=table(w,h,dark);
 const refs=objects.filter(o=>o.score>=.17&&['person','bicycle','motorcycle'].includes(o.label));
 const top=[],scene=sem.box||0;
 // Prefer items held above or beside the carrier, as opposed to rectangles
 // on a torso, and items supported by a bicycle or cart.
 function support(q){
   let best=0;
   for(const o of refs){
    let width=Math.max(q.w,o.w),off=Math.abs(q.x-o.x),under=o.y-q.y;
    if(o.label==='person'){
     // Exclude a small panel coinciding with a wearer's torso. Garments
     // and exposed limbs can have exactly the hue of kraft paper.
     if(Math.abs(under)<o.h*.26&&off<o.w*.40&&q.h<o.h*.51&&q.w<o.w*1.23)return 0;
     if(o.score>.6&&off<o.w*.32&&Math.abs(under)<.44*o.h&&q.w<.69*o.w&&q.h<.36*o.h)return 0;
     const height=q.h/o.h;
     if(height<.23||height>2.75||o.h<.075)continue;
     const ahead=q.w>.49*o.w&&under>.34*o.h?clamp(1-off/(.61*width))*clamp((under/o.h-.12)*5)*clamp((1.25-under/o.h)*4):0;
     const side=height>.42&&(height>.60||under>.075*o.h)?clamp(1-Math.abs(off-(o.w+q.w)*.5)/(.58*width))*clamp(1-Math.abs(under/o.h-.15)/.64):0;
     best=Math.max(best,ahead,side);
    }else if(under>0){
     best=Math.max(best,clamp(1-off/(.76*width))*clamp(1-Math.abs(under-(q.h+o.h)*.42)/(.6*Math.max(q.h,o.h))));
    }
   }
   return best;
 }
 for(let W=Math.max(16,Math.round(w*.069));W<w*.65;W=Math.ceil(W*1.133)){
  for(let H=Math.max(Math.floor(.66*W),Math.round(h*.085));H<Math.min(h*.87,W*2.72);H=Math.ceil(H*1.129)){
   const fx=Math.max(3,Math.round(W*.13)),fy=Math.max(3,Math.round(H*.105));
   const sx=Math.max(2,Math.round(W*.087)),sy=Math.max(2,Math.round(H*.078));
   const aspect=H/W;
   for(let y=fy;y+H+fy<h;y+=sy)for(let x=fx;x+W+fx<w;x+=sx){
    const inside=T(x,y,W,H);
    if(inside<.36)continue;
    const edgeL=X(x-(fx>>1),y,fx,H),edgeR=X(x+W-(fx>>1),y,fx,H);
    if(Math.min(edgeL,edgeR)<.105)continue;
    const edgeT=Y(x,y-(fy>>1),W,fy),edgeB=Y(x,y+H-(fy>>1),W,fy);
    if(Math.min(edgeT,edgeB)<.071||edgeT+edgeB<.32)continue;
    const left=T(x-fx,y,fx,H),right=T(x+W,y,fx,H),above=T(x,y-fy,W,fy),below=T(x,y+H,W,fy);
    const surround=(left+right+above+below)*.25,contrast=inside-surround;
    if(contrast<.063||inside-Math.max((left+right)*.5,(above+below)*.5)<-.04)continue;
    const interiorX=X(x+fx,y+fy,W-2*fx,H-2*fy),interiorY=Y(x+fx,y+fy,W-2*fx,H-2*fy);
    if(Math.max(interiorX,interiorY)<.072)continue;
    const body={x:(x+W/2)/w,y:(y+H/2)/h,w:W/w,h:H/h};
    const near=support(body);if(near<.16&&scene<.62)continue;
    let bands=0,prev=-10;
    const darker=D(x,y,W,H);
    for(let j=fy;j<H-fy;j++){
     const v=Y(x+2,y+j,W-4,1);
     if(v>.42&&v>interiorY+.1){
      if(j-prev>=4)bands++;
      prev=j;
     }
    }
    const strength=clamp((edgeL+edgeR+edgeT+edgeB)*.72);
    const structure=clamp(Math.max(interiorX,interiorY)*2.55+.14*Math.min(3,bands));
    const score=.21*inside+.23*clamp(contrast*2.5)+.17*strength+.14*structure+.16*near+
        .05*clamp(1-Math.abs(aspect-1.45)/1.45)+.04*clamp(darker*8);
    if(score<.43)continue;
    top.push({...body,score,near,inside,contrast,bands,strength,structure});
   }
  }
 }
 top.sort((a,b)=>b.score-a.score);
 const accepted=top.filter(o=>{
   if(scene>=.54)return o.score>=.67&&o.near>=.22;
   return o.score>=.76&&o.near>.37&&o.inside>.5&&o.contrast>.21&&o.strength>.55&&o.structure>.66;
 });
 // Straps and printed panels may divide a single stacked load. Combine
 // them before reporting and discard isolated, less supported fragments.
 const loads=[];
 for(const a of accepted){
  if(a.score<accepted[0].score-.05)break;
  if(loads.some(b=>overlap(a,b)>.14||Math.abs(a.x-b.x)<.63*Math.max(a.w,b.w)&&Math.abs(a.y-b.y)<.62*(a.h+b.h)))continue;
  loads.push(a);
  if(loads.length===4)break;
 }
 // A load can blend into a wall behind its carrier. Check for a tighter
 // independent outline sharing the same support, before returning a wide
 // overhead rectangle. Never grow a box or infer a new item from a person.
 function alignLoad(q){
  const base=q.y+q.h/2;
  const carrier=refs.filter(p=>p.label==='person'&&p.score>=.55&&
   q.w>1.35*p.w&&Math.abs(q.x-p.x)<.3*p.w&&
   p.y-q.y>.35*p.h&&base>=p.y-.57*p.h&&base<=p.y-.21*p.h)
   .sort((a,b)=>b.score-a.score)[0];
  if(!carrier)return q;
  const p=carrier;
  let best=null,rank=-Infinity;
  for(const b of top){
   if(b.score<Math.max(.68,q.score-.17))break;
   if(b.w>.92*q.w||b.w>1.23*p.w||b.w<.55*p.w||b.h<.23*p.h||
    b.h>q.h*1.12||Math.abs(b.x-p.x)>.25*p.w||overlap(q,b)<.75||
    Math.abs(b.y+b.h/2-base)>.08*p.h||b.near<.58||b.strength<.48||b.structure<.55)continue;
   const strength=b.score+.12*b.near-.12*Math.abs(b.y+b.h/2-base)/p.h;
   if(strength>rank){best=b;rank=strength}
  }
  return best||q;
 }
 return loads.map(alignLoad).map(o=>proposal(o,'超大包裹','大件包装与承托关系待核',o.score*.85+scene*.15,'包装边界与承托关系'));
}
function gear(img,objects,sem){
 const wearers=unique(objects.filter(o=>o.label==='person'&&o.score>=.32).map(o=>proposal(o,'行人','行人',o.score,'人体检测')),64,.7);
 const boxes=[];
 const wear=(sem.helmet||0)+(sem.mask||0)+(sem.fullmask||0);
 if(sem.box>=.22&&sem.box>wear&&(sem.other||0)<.75)boxes.push(...cargo(img,objects,sem));
 if((sem.fullmask||0)>.68&&wearers.length&&window.coverCandidates){
  const actual=window.coverCandidates(img,wearers);
  for(const q of actual)if(q.kind==='全脸面具'&&wearers.some(o=>overlap(q,o)>.45&&q.y<o.y-.12*o.h))boxes.push(q);
 }
 return [...wearers,...boxes];
}
// A weak object-box prediction is corroborated with an independent oriented
// edge and a finite, comparatively neutral reflective surface. The scene score
// only gates these proposals: no score, however high, creates a box by itself.
function facets(img,people,priors){
 const {w,h,p}=raster(img,426),N=w*h,short=Math.min(w,h),long=Math.max(w,h);
 if(short<60)return [];
 const gray=new Uint8Array(N),steel=new Float32Array(N),warm=new Float32Array(N);
 for(let i=0;i<N;i++){
  let r=p[4*i],g=p[4*i+1],b=p[4*i+2],c=Math.max(r,g,b)-Math.min(r,g,b);
  gray[i]=(r+2*g+b)/4;
  steel[i]=clamp((66-c)/46)*clamp((gray[i]-9)/29)*clamp((257-gray[i])/28);
  warm[i]=+(r>g+15&&r>b+9&&r<249&&r>48&&Math.abs(b-g)<53);
 }
 const ix=(x,y)=>x<0||x>w-1||y<0||y>h-1?-1:Math.round(y)*w+Math.round(x);
 const max=Math.round(.55*long),min=Math.max(12,Math.round(.045*short)),rows=[];
 function find(x,y,u,v){
  const at=(l,n)=>ix(x+l*u-v*n,y+l*v+u*n);
  const initial=gray[at(0,2)]-gray[at(0,-2)];
  if(Math.abs(initial)<24)return;
  const polarity=initial>0?1:-1;
  let good=0,total=0,power=0;
  function walk(sign){
   let end=0;
   for(let j=2;j<max&&j-end<=5;j+=2){
    const a=at(j*sign,2),b=at(j*sign,-2);
    if(a<0||b<0)break;
    const contrast=(gray[a]-gray[b])*polarity;
    if(contrast>20){end=j;good++;power+=clamp(contrast/100)}
    total++;
   }
   return end;
  }
  const a=-walk(-1),b=walk(1),length=b-a,mid=(a+b)*.5;
  if(length<min||length>max||good<.64*total||!good)return;
  const gains=clamp(length/(.22*short)),slant=clamp((Math.min(Math.abs(u),Math.abs(v))-.03)*4);
  if(!slant&&length>.17*short)return;
  // Estimate thickness and the more reflective inner side across the edge.
  for(const s of [-1,1]){
   let breadth=0,shine=0,lows=255,highs=0,nr=0,cover=0;
   for(let d=2;d<length*.94;d+=Math.max(2,Math.round(length*.065))){
    let q=0,lum=0;
    for(let j=1;j<=9;j++){
     const i=at(mid+length*(j/10-.5),d*s);
     if(i<0)continue;
     q+=steel[i];lum+=gray[i];
    }
    q/=9;lum/=9;
    if(q<.28&&d>2)break;
    if(q>.48)cover++;
    breadth=d;shine+=q;lows=Math.min(lows,lum);highs=Math.max(highs,lum);nr++;
   }
   if(!nr||!cover||breadth<length*.045||shine/nr<.405)continue;
   const width=Math.min(breadth+1,length*.85),cx=x+mid*u-v*width*.5*s,cy=y+mid*v+u*width*.5*s;
   const W=Math.abs(u)*length+Math.abs(v)*width,H=Math.abs(v)*length+Math.abs(u)*width;
   const pad=Math.min(12,Math.max(3,.09*length));
   const bounds={x:cx/w,y:cy/h,w:(W+2*pad)/w,h:(H+2*pad)/h};
   let near=0,hand=0,agree=0;
   for(const pr of priors)agree=Math.max(agree,overlap(pr,bounds)*clamp(Math.sqrt((bounds.w*bounds.h)/(pr.w*pr.h))));
   for(const person of people){
    // Edge-of-frame partial limbs can be detected as a whole person.
    // They have no reliable waist position.
    if(person.w>.73||person.w*w>person.h*h*.98)continue;
    const dx=Math.abs(bounds.x-person.x)/person.w,dy=(bounds.y-person.y)/person.h;
    near=Math.max(near,clamp(1-dx*1.5)*clamp(1-Math.abs(dy-.39)*3.9));
   }
   for(const tip of [a,b]){
    let skin=0;
    for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
     const k=at(tip+i*length*.09,width*.46*s+j*length*.105);
     if(k>=0)skin+=warm[k];
    }
    hand=Math.max(hand,clamp(skin/16));
   }
   const geom=.17*good/total+.09*power/good+.25*shine/nr+.10*clamp((highs-lows)/66)+.11*slant+.11*gains+.11*hand+.06*clamp(breadth/length*4);
   const bounded=+(cx>W*.48&&cy>H*.48&&cx<w-W*.48&&cy<h-H*.48);
   const score=geom+.21*near+.14*agree-.09*(1-bounded);
   rows.push({...bounds,score,geom,agree,near,hand});
  }
 }
 for(let y=4;y<h-4;y+=2)for(let x=4;x<w-4;x+=2){
  const i=y*w+x,dx=gray[i+1]-gray[i-1]+.48*(gray[i+2]-gray[i-2]),dy=gray[i+w]-gray[i-w]+.48*(gray[i+2*w]-gray[i-2*w]);
  const mag=Math.sqrt(dx*dx+dy*dy);
  if(mag<46||Math.max(steel[i],steel[i-2],steel[i+2],steel[i-2*w],steel[i+2*w])<.45)continue;
  const u=dy/mag,v=-dx/mag;
  find(x,y,u,v);
  if(mag>83){find(x,y,.998*u-.06*v,.998*v+.06*u);find(x,y,.998*u+.06*v,.998*v-.06*u)}
 }
 return rows.sort((a,b)=>b.score-a.score);
}
// Matte props may have no bright reflection, and their handles may be
// obscured. Look for a continuous, bounded, low-chroma face with a broad
// root and a tapered tip. The visual score only gates this pixel test.
function taperedFaces(img,cue,controls){
 const {w,h,p}=raster(img,420),n=w*h;
 const luma=new Uint8Array(n),field=new Uint8Array(n),queue=new Int32Array(n);
 for(let i=0;i<n;i++)luma[i]=(p[4*i]+p[4*i+1]*2+p[4*i+2])/4;
 for(let i=2*w+2;i<n-2*w-2;i++){
  if(luma[i]<115||luma[i]>248||i%w<2||i%w>=w-2)continue;
  const r=p[4*i],g=p[4*i+1],b=p[4*i+2];
  if(Math.max(r,g,b)-Math.min(r,g,b)>26)continue;
  if(Math.max(Math.abs(luma[i-2]-luma[i+2]),Math.abs(luma[i-w*2]-luma[i+w*2]))>17)continue;
  field[i]=1;
 }
 const out=[],adj=[1,-1,w,-w];
 for(let k=0;k<n;k++){
  if(!field[k])continue;
  let count=1,sx=0,sy=0,sxx=0,syy=0,sxy=0,sl=0;
  queue[0]=k;field[k]=0;
  for(let i=0;i<count;i++){
   const q=queue[i],x=q%w,y=(q/w)|0;
   sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;sl+=luma[q];
   for(let j=0;j<4;j++){
    const a=q+adj[j];if(!field[a])continue;
    field[a]=0;queue[count++]=a;
   }
  }
  if(count<260||count>.3*n)continue;
  const x=sx/count,y=sy/count,xx=sxx-x*sx,yy=syy-y*sy,xy=sxy-x*sy;
  const angle=Math.atan2(2*xy,xx-yy)/2,u=Math.cos(angle),v=Math.sin(angle);
  const breadth=Math.sqrt(12*(v*v*xx+u*u*yy-2*u*v*xy)/count);
  let start=1e8,end=-1e8;
  for(let i=0;i<count;i++){
   const q=queue[i],d=(q%w-x)*u+(((q/w)|0)-y)*v;
   start=Math.min(start,d);end=Math.max(end,d);
  }
  const len=end-start+1,W=count/len;
  if(len<52||W<4||len/W<3.5||len/W>25||breadth>1.72*W)continue;
  // Bin across the principal axis so rotated or curved edges retain support.
  const bins=new Array(10).fill(0),center=new Array(10).fill(0);
  for(let i=0;i<count;i++){
   const q=queue[i],a=q%w-x,b=((q/w)|0)-y,d=a*u+b*v;
   const j=Math.floor((d-start)*10/len);bins[j]++;center[j]+=b*u-a*v;
  }
  if(bins.includes(0))continue;
  for(let j=0;j<10;j++)center[j]/=bins[j];
  const dir=bins[0]>bins[9]?1:-1;
  if(dir<0){bins.reverse();center.reverse()}
  const at=(t,r)=>{
   const d=(start+end)/2+t*len*dir;
   const X=Math.round(x+d*u-r*v),Y=Math.round(y+d*v+r*u);
   return X<0||X>=w||Y<0||Y>=h?NaN:luma[Y*w+X];
  };

  const shaft=bins.slice(1,5),typical=shaft.reduce((a,b)=>a+b,0)/shaft.length;
  // Reject bars, pointed ends at both sides, and broad irregular patches.
  if(bins[0]<typical*.60||bins[9]>typical*.60||bins[9]>=.9*bins[8]||
     Math.min(...shaft)<.68*typical||Math.max(...shaft)>1.4*typical||
     Math.min(...bins.slice(1,8))<.36*typical||
     center.some((z,i)=>i&&Math.abs(z-center[i-1])>.62*W))continue;
  const avg=sl/count;
  let full=0,contrast=0,grip=0;
  for(let j=0;j<10;j++){
   const t=j*.1-.45,r=center[j],rad=bins[j]*5/len+5;
   const mid=at(t,r),a=at(t,r-rad),b=at(t,r+rad);
   if(Math.abs(mid-avg)<=26)full++;
   if(Math.abs(mid-a)>26&&Math.abs(mid-b)>26)contrast++;
  }
  for(let i=0;i<8;i++)grip+=at(-.53-i*.035,center[0])<avg-32;
  if(full<9||contrast<7||grip<4)continue;
  // Estimate the box from the face itself, not the nearby hand. Keep
  // a small margin for the eroded rim and the transition to the handle.
  const mid=(start+end)*.5-dir*len*.04,span=len*1.18,thick=breadth+10;
  const box={x:(x+u*mid)/w,y:(y+v*mid)/h,
   w:(Math.abs(u)*span+Math.abs(v)*thick)/w,h:(Math.abs(v)*span+Math.abs(u)*thick)/h};
  if(controls.some(c=>overlap(c,box)>.55))continue;
  out.push({box,x,y,u,v,len,W,contrast,grip});
 }
 const strong=[];
 for(const a of out){
  // With only moderate scene support, a second independently tapered,
  // similarly oriented, spatially separate face must corroborate the first.
  const paired=out.some(b=>a!==b&&Math.abs(a.u*b.u+a.v*b.v)>.94&&
   Math.max(a.len,b.len)<2.5*Math.min(a.len,b.len)&&
   Math.abs((b.x-a.x)*a.u+(b.y-a.y)*a.v)<.55*(a.len+b.len)&&
   Math.abs((b.x-a.x)*a.v-(b.y-a.y)*a.u)>Math.max(a.W,b.W));
  if(!paired&&(cue<.85||a.contrast<8||a.grip<6))continue;
  const rank=.29+.29*cue+.14*a.contrast/10+.11*a.grip/8;
  strong.push(proposal(a.box,'长刀疑似','收尖长面与相邻柄部待核',rank,'场景与低反光轮廓复核'));
 }
 return unique(strong,6,.60);
}
// An isolated prop on a plain background may lack both a metal reflection
// and a distinct grip colour. Require the full silhouette: narrow handle,
// bilateral guard, long even shaft and a narrowing tip. Colour independent.
function guardedProp(img,cue){
 const {w,h,p}=raster(img,320);
 if(Math.min(w,h)<48)return;
 let r=0,g=0,b=0,n=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(x&&y&&x<w-1&&y<h-1)continue;
  const i=4*(y*w+x);r+=p[i];g+=p[i+1];b+=p[i+2];n++;
 }
 r/=n;g/=n;b/=n;
 const pts=[];
 let noisy=0,X=0,Y=0,XX=0,XY=0,YY=0,l=w,t=h,a=0,d=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=4*(y*w+x),dist=Math.max(Math.abs(p[i]-r),Math.abs(p[i+1]-g),Math.abs(p[i+2]-b));
  if((!x||!y||x===w-1||y===h-1)&&dist>50)noisy++;
  if(dist<70)continue;
  pts.push(y*w+x);X+=x;Y+=y;XX+=x*x;XY+=x*y;YY+=y*y;
  l=Math.min(l,x);t=Math.min(t,y);a=Math.max(a,x);d=Math.max(d,y);
 }
 const m=pts.length;
 if(noisy>.04*n||m<.025*w*h||m>.42*w*h)return;
 X/=m;Y/=m;
 const angle=Math.atan2(2*(XY-m*X*Y),XX-YY-m*(X*X-Y*Y))/2,u=Math.cos(angle),v=Math.sin(angle);
 let lo=Infinity,hi=-Infinity;
 for(const q of pts){
  const z=(q%w-X)*u+(((q/w)|0)-Y)*v;
  lo=Math.min(lo,z);hi=Math.max(hi,z);
 }
 const len=hi-lo+1;
 if(len<125)return;
 const bins=new Array(40).fill(0),left=new Array(40).fill(Infinity),right=new Array(40).fill(-Infinity);
 for(const q of pts){
  const x=q%w-X,y=((q/w)|0)-Y,j=Math.floor((x*u+y*v-lo)*40/len),side=y*u-x*v;
  bins[j]+=40/len;left[j]=Math.min(left[j],side);right[j]=Math.max(right[j],side);
 }
 if(bins.includes(0))return;
 let guard=bins.indexOf(Math.max(...bins));
 if(guard>19){bins.reverse();left.reverse();right.reverse();guard=39-guard}
 if(guard<4||guard>15)return;
 // Blunt training props can narrow continuously from a wide hilt to a
 // flat tip. A taper alone is inconclusive. Require an actual bilateral
 // guard, an inboard grip, a long continuous centre and smooth profile.
 const span=left.map((l,i)=>right[i]-l+1);
 const blade=span.slice(guard+2,-1);
 const base=blade.slice(0,5).reduce((a,b)=>a+b,0)/5;
 const end=blade.slice(-4).reduce((a,b)=>a+b,0)/4;
 const handle=span.slice(1,guard-1);
 if(base>=5&&len>9*base&&len<33*base&&end>.12*base&&end<.65*base&&
    left[guard]<-1.05*base&&right[guard]>1.05*base&&bins[guard]>1.6*base&&
    Math.abs(right[guard]+left[guard])<.65*base&&
    handle.every(z=>z>=.23*base&&z<1.55*base)&&Math.min(...handle)<.84*base){
  const tapered=blade.every((z,k)=>{
   const i=k+guard+2;
   const expected=base+(end-base)*k/(blade.length-1);
   return z<=1.25*base&&Math.abs(z-expected)<.24*base&&
    Math.abs(right[i]+left[i])<.52*base&&bins[i]>.64*z;
  });
  if(tapered)return proposal({x:(l+a+1)/(2*w),y:(t+d+1)/(2*h),w:(a-l+5)/w,h:(d-t+5)/h},
   '长刀疑似','疑似护手式长形道具，需核对材质',clamp(.53+.27*cue,0,.80),'护手、握柄与渐窄外轮廓');
 }
 const shaft=bins.slice(guard+3,32),W=shaft.reduce((s,z)=>s+z,0)/shaft.length;
 if(len/W<8||len/W>32||shaft.some(z=>z<.72*W||z>1.32*W))return;
 if(bins[guard]<2.25*W||left[guard]>-W||right[guard]<W||
    bins[guard-1]<1.5*W&&bins[guard+1]<1.5*W)return;
 const grip=bins.slice(1,guard-2);
 if(grip.some(z=>z<.23*W||z>1.15*W)||Math.min(...grip)>.85*W)return;
 for(let j=guard+3;j<38;j++){
  if(right[j]-left[j]>1.35*bins[j]||Math.abs(right[j]+left[j])>W)return;
 }
 if(bins[39]>.62*W||bins[38]>.88*W||bins[39]>=bins[38]||bins[38]>=bins[36])return;
 return proposal({x:(l+a+1)/(2*w),y:(t+d+1)/(2*h),w:(a-l+5)/w,h:(d-t+5)/h},
  '长刀疑似','疑似有护手的长形道具，需核对实物',.48+.32*cue,'场景与完整护手轮廓复核');
}
// Extra CLIP ViT-B/32 text centroids for props and competing everyday
// objects. Normalized means of unit text embeddings, float32 LE, base64.
// Texts used with the bundled encoder's matching quantized text tower:
// {"prop": ["toy swords", "a photo of swords and daggers", "a photo of a toy sword with a crossguard", "plastic swords", "a photo of fantasy prop weapons", "a foam sword for costume play", "stage props for a sword fight", "a sword with a long blade and a hilt", "a set of wooden and metal swords"], "blade": ["a knife with a blade and a handle", "a machete", "a photo of knives and blades", "a large chef knife", "a person holding a knife in their hand"], "rod": ["a row of wooden rods", "a photo of musical instruments and drumsticks", "a pair of hiking poles", "a long wooden stick", "a sports bat or a golf club", "a photo of brushes and pencils", "umbrellas and walking sticks", "a mop or a broom"], "tools": ["kitchen utensils", "scissors, pliers and tools", "a photo of everyday household items", "a spoon, a fork or a spatula", "a set of garden tools", "plastic bottles"], "ordinary": ["people in a street scene", "a group of people indoors", "a photo of a shelf in a shop", "a person playing sports", "a crowd of people", "an ordinary room", "street traffic"]}
const captionVectors=Object.entries({"prop":"FI7iu8TZ8btXdUm5r72GN7E7ertRdi27aFtrPBgoCb69+VO8xv0IOzXqAzz5brO7aTygPHZCxTsIFpG8UeTcOVmWyTpk12K8J/ExPA2jKbwBq8661oGwPJv7xDwQH7G6pAn8uneYxbtFCXs7ft5gPEgfAjwb+q08DfKuOyZqDbw9dAu8LA/3PFQLirwwFU07nt3uunqKirwUKII6uWahvJQXLrtDpKC8sm0KPPXShbsgP4k8Ks5pOhDzvzxRKFo830Lvu3k+dLxhCK27JNdxvD5J2zqs9am8gQYKvABWubogDa+81wAivNaNuDt4uys8Z4iRPESOOLxtqk27Ca0+PDm1gDudwZa74lZBu9RCT7wh3KM78fYRPGPzvTvqbz68gNzvu+vTlTz5Iqk7FVfmu9BjJjxMhEC8DLE1PBagbbwnbpk78ER3u87ms7u7Wvc8D7kgvOgQ4TtFeBK82OnKvKEbcTpdcb26yi1GvIK+nzzlgyu+mj3iPEqq0rtYogM7El4MPIdmRTyoRre8l0N5PLR56zvkjy67LOgBPPtBJbzEeXA80SJzO3qa2LxvwwG8gJtqPCo9BbwPk9W7IzgcPd1FijWiFQI8TJamuhKFj7wHIgO8VuXLu/15m7xDkZ68vp0LvE8hIb18hjs7xoUHPHEXOzsmnHW75oHWPEkDszvpcJs5+kMAPBvWVjum7YO8cL90u4YEHT9O5vO7Inq8vCSpvLwihSg6BvRJPKHppbufidg6KHuMPKOhkbz87uw8/97mur/7q7yH8EU8gg3lvAdR5zqy6ro6hvdHuSZiubzBTl+7Tb4EPK9KE7w/ioG85Kc2vMMfPLzMKve7Su0rPNK67zuWYYu8WyNKOw7G57vE4ka7QiwGvEhTFDsdnoI8doMuPP2MIzynmLw6G1jOPNG0tDtIp8a8FlS4vFTMDjvfE5G85r6MPJ74qryl7Q684hlNPP0sE7z8kBK8RsfPvLalxzv2ugO79cCqPNpPvjxDRI08rh1SvByBOTvOVQq9rBHruy0GqTpdQ+m7+pmgvKzcU7xvtuk8k7zHPDDwiLzb9QS7BNaAPH/zp7sHWgK8mVYwO/8VIbx3pKM7dMM0PFSxL7sXKOe3lvO/PMvS9TuIQue7SiMFvAO6kjonnZe8/wXPu54s5buHxNy8YrDIvCjBB7yEzgw7fGexvIDACDyG0gM7CNerOrdLMzv1iKk7SnC/PHd3RbzCWkM8IVIoPH6dXDtwG567RFUsu7HScTxPzx88aUeaPGLDaLx6Njg7dlWXuulQ/LmZEJ07Yj1BvEWQrbz3kB48yZ43vGRlazzJSWc8uWvkPG64SLskSMo853AiO39sW7xmdeu8HeqoPHdWZjt69B28Tm4butWZhjxfTAq8LXZ/PAixpzyXK/K8TKkbuyyuh7wfoBu7oslhu3PFbLxsOaC7BHOnvD0iNbyqHeS8LD2BOHGOf7xs+qW7L0TGuh5fGTtW/EY7qaRjvORh/zt0z5Y7Z7dfvINo8ju9tIc8EBIBu8yQAj3SiCA807W4O2F7p7yIwoS7Wg20Ow5fVLwDc2G80SQkPP63hrvmbha9ke/AukgQuLsstQo5mmHKO7pCV7xhU1i7SFF3vLG/FbsT6+u7GRBqvHebkrwrNJS8XBr/u+wqFDtkbIe6+eAcP9gdprsOh6Q7o5ssPIPPkDxvToC8LMg0PN9TkDx7H+o8eAfsPLV94TrynfC6rIf/vNK00zrga1I8+xw+vHe1DjwiRaK+v6NOO7hNDzq8xIA8KOggPKBGcjz2wZ+741y9PGo6gzyHbLI73aumvLQ3xzw6Hug7YkS0u0ZaDb0ioDk88akoPJx2wDyzAWa5kr+0O8H+I7xxMs082d2gvAj9ZDvHOFm8Mf6FvFUqpLwvqoS8iSYTO2nmYLznXAm85b2MuzFGcrzBjLw8sd0FvGANALtvV0C8ShNuOZ0uyrv2WJ25GJ+ePC2wB7usfoA7ZAlxOkbwizpkeb+7F6HHO4aQNTvfIH+8u/ShPMcETzsMWAq8h6UAvOYQxDs0wRm9eNIxO/XOvTyJ0qm6fxnsO3YTijw9LOS7oSN5vN5jkDviUgu8PrC1vDpFKLy6hxQ9MX0rPGnYAb3NxXe7nboAPY70WTxYvAY8fXIPPAibvrzPjpG7IcvIuwdEozxeyY88W3ugOkxr6rsCWcQ8zAlOvKRenzzHaY08P8vFO/fXlbseeJe8VwjquhhGuzz9NBQ8okYHPC++RbnGpoY8q14Wu8lchby3Rn87SuAovLJp0rz4Uko8K2MZvE28cbztSUO8PiYgvIV9mzwboKY7j5IUvMjg7rtwsbo51Eq9O0ghqDzVMbw77+Wvu/BAOrsCd268ftfuvKDASzx2due7UeYwvFyvkDzxLPe6yrPxuwI/gDxBuZE8Mu8lu3qHVzzUrJW8EGY+vHImV7wW1DK7LCi3u/lEM7y9Jpg7AiCLPDmU0jsqHRk8Mmqzusyn1jzObUi7Zo+DOQRJKrwtTkc8E+BGPLKkwbzksNU6HDFKvNQfjTy3+QG8X6hmu7BkVDzYFqY6zGU+u5Vkrb2EnLI74QkRvLYX3DwBXaK86mDMvCz1WTx2cKy7MH1zvLnXt7t8+iY8Y8ngu1Lz4DsBLpw7pfeXvPQj0Tr9vH47IraBvBFsGbwMsjG7g4pNPHLhGby+wog5hkkTPO7YoLtzvtg73J+Lu6M1mLylzwG7glOyvJkjoTs=","blade":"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","rod":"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","tools":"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","ordinary":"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"}).map(([key,s])=>[key,new Float32Array(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)]);
window.propScene=vector=>{
 const logits=captionVectors.map(([k,v])=>[k,80*v.reduce((a,x,i)=>a+x*vector[i],0)]);
 const peak=Math.max(...logits.map(x=>x[1])),sum=logits.reduce((a,[,x])=>a+Math.exp(x-peak),0);
 return Object.fromEntries(logits.map(([k,x])=>[k,Math.exp(x-peak)/sum]));
};
// Search for a display of several separate, reflective, narrow blades.
// Score both flanks along a sustained neutral ridge. Require a second
// spatially distinct ridge with a compatible orientation. Ignore isolated
// glints, one-sided boundaries and long poles with no nearby companion.
function displayedProps(img,support){
 const {w,h,p}=raster(img,320),L=Math.max(w,h);
 if(L<120||Math.min(w,h)<64)return [];
 const light=new Float32Array(w*h),candidates=[];
 for(let i=0;i<w*h;i++){
  const r=p[i*4],g=p[i*4+1],b=p[i*4+2];
  light[i]=Math.min(r,g,b)-.6*(Math.max(r,g,b)-Math.min(r,g,b));
 }
 for(const rotate of [false,true]){
  const W=rotate?h:w,H=rotate?w:h,dx=rotate?w:1,dy=rotate?1:w;
  if(H<L*.35)continue;
  for(let a=-8;a<=8;a++){
   const slope=a*.05;
   for(let x0=2;x0<W+Math.abs(slope)*H;x0+=2){
    const base=x0-Math.max(slope,0)*H;
    for(const gap of [4,7,11]){
     let start=0,last=0,hits=0,strength=0;
     for(let y=0;y<=H+9;y+=2){
      const x=Math.round(base+y*slope),i=x*dx+y*dy;
      if(y<H&&x>=gap&&x<W-gap&&light[i]>112){
       const mid=light[i],left=mid-light[i-gap*dx],right=mid-light[i+gap*dx];
       if(Math.min(left,right)>15&&left+right>55){
        if(!hits)start=y;
        last=y;hits++;strength+=Math.min(1,(left+right)/175);
        continue;
       }
      }
      if(!hits||y-last<10)continue;
      const len=last-start+2,density=2*hits/len;
      if(len>L*.22&&len>7*gap&&density>.50){
       const v=(start+last)*.5,u=base+v*slope,wide=Math.abs(slope)*len+2.4*gap;
       const rect=rotate?{x:v/w,y:u/h,w:len/w,h:wide/h}:{x:u/w,y:v/h,w:wide/w,h:len/h};
       const score=.42*clamp(len/(.48*L))+.36*density+.22*strength/hits;
       candidates.push({...rect,confidence:score,rotate,slope});
      }
      hits=0;strength=0;
     }
    }
   }
  }
 }
 const distinct=unique(candidates.filter(a=>a.confidence>.57),10,.26);
 return distinct.filter(a=>distinct.some(b=>a!==b&&a.rotate===b.rotate&&Math.abs(a.slope-b.slope)<.5&&
   (a.rotate?Math.abs(a.x-b.x)<(a.w+b.w)*.34:Math.abs(a.y-b.y)<(a.h+b.h)*.34)))
  .slice(0,5).map(r=>proposal(r,'长刀疑似','疑似刀剑形道具，材质待核对',clamp(.32+.25*support+.29*r.confidence,0,.82),'道具语义与多组平行边缘'));
}

// On a reflective prop, illumination may change sign between the hilt
// and tip. Track the two outside edges as a pair even across short gaps.
// A long taper must be supported in several sections, in either rotation.
function pairedEdges(img,cue){
 const {w,h,p}=raster(img,256),L=Math.max(w,h);
 if(L<140||Math.min(w,h)<52)return;
 const light=new Uint8Array(w*h);
 for(let i=0;i<w*h;i++)light[i]=(p[i*4]+2*p[i*4+1]+p[i*4+2])/4;
 let best=null;
 for(const turn of [false,true]){
  const H=turn?w:h,W=turn?h:w,dx=turn?w:1,dy=turn?1:w;
  if(H<.60*L)continue;
  const dif=(x,y)=>light[(x+2)*dx+y*dy]-light[(x-2)*dx+y*dy];
  const rows=[];
  for(let y=3;y<H-2;y+=4){
   const peaks=[];
   for(let x=3;x<W-3;x++){
    const v=dif(x,y);
    if(Math.abs(v)<28||Math.abs(v)<Math.abs(dif(x-1,y))||Math.abs(v)<=Math.abs(dif(x+1,y)))continue;
    peaks.push({x,v});
   }
   const list=[];
   for(let i=0;i<peaks.length;i++)for(let j=i+1;j<peaks.length;j++){
    const a=peaks[i],b=peaks[j],width=b.x-a.x;
    if(width>.15*L)break;
    if(width<.03*L||a.v*b.v>=0)continue;
    list.push({l:a.x,r:b.x,width,y,gain:Math.min(Math.abs(a.v),Math.abs(b.v))});
   }
   rows.push(list.sort((a,b)=>b.gain-a.gain).slice(0,5));
  }
  for(let i=0;i<rows.length;i+=2)for(let j=i+Math.ceil(.40*L/4);j<rows.length;j+=2){
   for(const a of rows[i])for(const b of rows[j]){
    const length=b.y-a.y,sl=(b.l-a.l)/length,sr=(b.r-a.r)/length;
    const taper=Math.min(a.width,b.width)/Math.max(a.width,b.width);
    if(taper>.82||taper<.32||Math.abs(sl+sr)>.64||length<3.6*Math.max(a.width,b.width))continue;
    let hits=0,first=-1,last=-1;
    for(let k=0;k<rows.length;k++){
     const y=k*4+3,lo=a.l+sl*(y-a.y),hi=a.r+sr*(y-a.y);
     if(rows[k].some(q=>Math.abs(q.l-lo)<3&&Math.abs(q.r-hi)<3)){
      if(first<0)first=y;
      last=y;hits++;
     }
    }
    const span=last-first+4,support=hits*4/span;
    if(span<.47*L||support<.60||hits*4<.34*L)continue;
    const strength=span*support*support;
    if(best&&best.strength>=strength)continue;
    const l=a.l+sl*((sl<0?last:first)-a.y)-3,r=a.r+sr*((sr<0?last:first)-a.y)+3;
    const box=turn?{x:(first+last)/(2*w),y:(l+r)/(2*h),w:(span+10)/w,h:(r-l)/h}:
     {y:(first+last)/(2*h),x:(l+r)/(2*w),h:(span+10)/h,w:(r-l)/w};
    best={strength,support,box};
   }
  }
 }
 if(best)return proposal(best.box,'长刀疑似','疑似长形道具，材质待核对',.37+.25*cue+.24*best.support,'场景与双侧渐窄边缘');
}

function edged(img,objects,sem){
 const others=new Set(['umbrella','baseball_bat','tennis_racket','skis','snowboard','toothbrush','spoon','fork']);
 const controls=unique(objects.filter(o=>others.has(o.label)&&o.score>=.44).map(o=>proposal(o,'日常长物',o.label==='umbrella'?'雨伞':'日常长物',o.score,'物体检测')),8);
 const people=objects.filter(o=>o.label==='person'&&o.score>=.35);
 const knives=objects.filter(o=>o.label==='knife'&&!controls.some(p=>overlap(o,p)>.63&&o.score<p.confidence*.45)).sort((a,b)=>b.score-a.score);
 const cue=sem.knife||0;
 const aspect=img.width/img.height;
 // Thin coloured objects lying on a worktop can be confused with a
 // blade. For a weak, elongated proposal require separate edge evidence.
 const scene=sem.prop||{};
 // A detector can mistake an entire row of drumsticks for knives.
 // Only set aside very thin rods when both text comparisons agree.
 const rods=scene.rod>.60&&cue<.10&&(sem.utensil||0)>.55;
 const display=scene.prop>.35&&scene.prop>scene.rod*2&&scene.prop>scene.blade*2&&scene.ordinary<.10;
 const direct=knives.filter(o=>!rods||Math.max(o.w*aspect,o.h)<5*Math.min(o.w*aspect,o.h))
  .filter(o=>o.score>=.52||display&&cue>.2&&o.score>=.3||o.score>=.24&&cue>.35&&
  !(o.w*aspect>o.h*3&&o.w>.28||o.h>o.w*aspect*5&&o.h>.28));
 const out=direct.map(o=>{
  const containing=direct.find(a=>a!==o&&a.score>=o.score*.8&&a.w*a.h>o.w*o.h*1.5&&overlap(a,o)>.78);
  return proposal(containing||o,'长刀疑似','疑似刀形物，需核对原图',clamp(.36+.55*o.score+.19*cue,0,.95),'物体检测与场景复核');
 });
 // Matte props are often classified as utensils. Compare their complete
 // projected outline before looking for reflective multi-object displays.
 if(!out.length&&!controls.length&&!people.length&&scene.prop>.32&&
    scene.prop>scene.rod&&scene.prop>scene.tools&&scene.ordinary<.10){
  const single=guardedProp(img,Math.max(cue,scene.prop));
  if(single)out.push(single);
 }
 if(!out.length&&!controls.length&&!people.length){
  if(scene.prop>.5&&cue>.5){
   const paired=pairedEdges(img,Math.min(cue,scene.prop));
   if(paired)out.push(paired);
  }
  // A close contest between a prop and a utensil needs independent,
  // aligned ridges. This path cannot raise the score of a YOLO box.
  const uncertain=scene.prop>.3&&scene.prop>scene.rod*1.5&&scene.prop>scene.blade*2&&scene.ordinary<.08;
  if(!out.length&&(display||uncertain))out.push(...displayedProps(img,scene.prop));
 }
 if(!out.length&&cue>.48&&cue>(sem.umbrella||0)*1.3&&cue>(sem.utensil||0)&&!controls.some(o=>o.tag==='雨伞'&&o.confidence>.55)){
  if(!knives.length&&cue>=.60&&cue>2*(sem.utensil||0)){
   const faces=taperedFaces(img,cue,controls);
   if(faces.length)return [...faces,...controls];
   if(!controls.length){
    const prop=guardedProp(img,cue);
    if(prop)return [prop];
   }
  }
  // The detector may group tiny cutting implements together. A scissors
  // proposal can guide the search, but cannot override the edge checks.
  const blades=knives.length?knives:objects.filter(o=>o.label==='scissors'&&o.score>.16);
  if(!blades.length&&cue<.8&&cue+(sem.utensil||0)<.9)return controls;
  const selected=facets(img,people,blades).filter(r=>{
   if(!blades.length&&cue<.8&&(r.near<.44||r.hand<.53||r.w*r.h>.034||r.h>.19))return false;
   if(!knives.length&&blades.length&&r.agree<.15)return false;
   return r.geom>.55&&r.score>.69&&(r.near>.24||r.hand>.52||r.agree>.21);
  });
  const blade=selected[0];
  if(blade&&(blade.score>.79||blade.agree>.32||cue>.78)){
    let box=blade;
    // Once the edge corroborates a nearby small detector proposal, include
    // both the reflective facet and the less reflective tip in the review.
    const pair=blades.find(k=>overlap(k,blade)>.29&&Math.max(k.w,k.h)<.31);
    if(pair){
     const bound=(axis,size)=>{
      const lo=Math.max(pair[axis]-pair[size]*.8,Math.min(blade[axis]-blade[size]/2,pair[axis]-pair[size]/2));
      const hi=Math.min(pair[axis]+pair[size]*.8,Math.max(blade[axis]+blade[size]/2,pair[axis]+pair[size]/2));
      return {[axis]:(lo+hi)/2,[size]:hi-lo};
     };
     box={...bound('x','w'),...bound('y','h')};
    }else if(blade.near>.56&&blade.w<.14&&blade.h<.17){
     // On a small edge hidden by fingers include the rest of the hand
     // contact zone in the review crop. The candidate remains uncertain.
     const owner=people.find(o=>Math.abs(blade.x-o.x)<o.w*.32&&blade.y>o.y+.18*o.h&&blade.y<o.y+.53*o.h);
     if(owner){
      const bottom=Math.max(blade.y+blade.h*.5,Math.min(owner.y+.53*owner.h,blade.y+blade.h*1.4));
      const top=blade.y-blade.h*.5;
      box={x:blade.x,y:(top+bottom)*.5,w:Math.max(blade.w,Math.min(.35*owner.w,blade.w*1.65)),h:bottom-top};
     }
    }
    out.push(proposal(box,'长刀疑似','疑似刀刃，需放大核对',clamp(.46*cue+.36*blade.geom+.09*blade.agree+.08*blade.near,0,.91),'场景与金属边缘复核'));
  }
 }
 return [...unique(out,6),...controls];
}
window.objectPhoto=function objectPhoto(img,dets,n,semantic){
 const objects=(dets||[]).filter(q=>q&&q.w>0&&q.h>0&&q.score>0);
 const sem=semantic||{};
 return Number(n)===8?gear(img,objects,sem):edged(img,objects,sem);
};
})();
