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
 return loads.map(o=>proposal(o,'超大包裹','大件包装与承托关系待核',o.score*.85+scene*.15,'包装边界与承托关系'));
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
function edged(img,objects,sem){
 const others=new Set(['umbrella','baseball_bat','tennis_racket','skis','snowboard','toothbrush','spoon','fork']);
 const controls=unique(objects.filter(o=>others.has(o.label)&&o.score>=.44).map(o=>proposal(o,'日常长物',o.label==='umbrella'?'雨伞':'日常长物',o.score,'物体检测')),8);
 const people=objects.filter(o=>o.label==='person'&&o.score>=.35);
 const knives=objects.filter(o=>o.label==='knife'&&!controls.some(p=>overlap(o,p)>.63&&o.score<p.confidence*.45)).sort((a,b)=>b.score-a.score);
 const cue=sem.knife||0;
 const aspect=img.width/img.height;
 // Thin coloured objects lying on a worktop can be confused with a
 // blade. For a weak, elongated proposal require separate edge evidence.
 const direct=knives.filter(o=>o.score>=.52||o.score>=.24&&cue>.35&&
  !(o.w*aspect>o.h*3&&o.w>.28||o.h>o.w*aspect*5&&o.h>.28));
 const out=direct.map(o=>{
  const containing=direct.find(a=>a!==o&&a.score>=o.score*.8&&a.w*a.h>o.w*o.h*1.5&&overlap(a,o)>.78);
  return proposal(containing||o,'长刀疑似','可见刀具，需核对场景',clamp(.36+.55*o.score+.19*cue,0,.95),'物体检测与场景复核');
 });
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
