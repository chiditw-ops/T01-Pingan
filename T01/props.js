/* Exposure compensation and independent packing-seam evidence.
   Only raster pixels and non-identifying geometric proposals are used. */
(() => {
'use strict';
function normalize(data,L,luminance){
 const counts=new Uint32Array(256);
 for(const v of L)counts[v]++;
 let high=255,tail=0;
 for(;high>0;high--)if((tail+=counts[high])>=L.length*.012)break;
 // Very dark/flat exposures lack reliable contrast, so leave them alone.
 if(high>=205||high<60)return {data,L,corrected:false};
 const gain=Math.min(2.4,232/high),p=new Uint8ClampedArray(data.p);
 for(let i=0;i<p.length;i+=4){
  p[i]*=gain;p[i+1]*=gain;p[i+2]*=gain;
 }
 const image={w:data.w,h:data.h,p};
 return {data:image,L:luminance(image),corrected:true};
}
function distinct(boxes,max){
 const out=[];
 for(const a of boxes.sort((a,b)=>b.confidence-a.confidence)){
  if(out.length===max)break;
  if(out.some(b=>{
   const x=Math.min(a.w,b.w,(a.w+b.w)/2-Math.abs(a.x-b.x));
   const y=Math.min(a.h,b.h,(a.h+b.h)/2-Math.abs(a.y-b.y));
   return x>0&&y>0&&x*y>.43*Math.min(a.w*a.h,b.w*b.h);
  }))continue;
  out.push(a);
 }
 return out;
}
// Oblique strapping around bulky objects. Require a long connected
// narrow tape, matching material on both sides, sustained panel extent,
// and a nearby carrier or separated supports below. No fixed surface hue.
function strapped({w,h,p},L,people){
 const seen=new Uint8Array(w*h),stack=new Int32Array(w*h),out=[],bands=[];
 const rowMin=new Int32Array(h),rowMax=new Int32Array(h),rowN=new Int32Array(h);
 const delta=(a,b)=>Math.max(Math.abs(p[4*a]-p[4*b]),Math.abs(p[4*a+1]-p[4*b+1]),Math.abs(p[4*a+2]-p[4*b+2]));
 const min=Math.max(36,h*.18);
 // JPEG may interrupt a strap at the corners or blend it into a printed
 // panel. Recover the seam direction first, then vote on independent
 // edges in that coordinate system. Partial evidence alone is insufficient.
 function recoverPanel(i,l,r,t,b){
   const span=b-t+1,cx=Math.round((l+r)/2),size=r-l+1;
   let quality=0,cy=0,slope=0;
   for(let y=t+Math.floor(.2*span);y<b-.2*span;y++){
     if(delta(i,y*w+cx)>38)continue;
     for(let step=-9;step<=9;step++){
       const s=step*.035,g=Math.ceil(.095*span);
       let score=0;
       for(let j=-9;j<=9;j++){
         const u=Math.round(j*size/20),v=y+Math.round(s*u);
         if(v<g||v>=h-g)continue;
         const a=v*w+cx+u;
         if(delta(i,a)<36&&Math.min(delta(a,a-g*w),delta(a,a+g*w))>29)score++;
       }
       if(score>quality||score===quality&&Math.abs(s)<Math.abs(slope)){quality=score;cy=y;slope=s}
     }
   }
   if(quality<13)return;
   const at=(x,y)=>{
     const u=cx+Math.round(x-slope*y),v=cy+Math.round(y+slope*x);
     return u<0||v<0||u>=w||v>=h?NaN:v*w+u;
   };
   // Follow both arms over short compression gaps.
   const extent=sign=>{
     let end=0;
     for(let x=1;x<2.2*span&&x-end<=4;x++){
       const u=x*sign;
       if([-1,0,1].some(y=>delta(i,at(u,y))<38))end=x;
     }
     return end;
   };
   const A=-extent(-1),B=extent(1),W=B-A;
   if(W<.65*span||W>2.45*span||A>=-5||B<=5)return;
   const boundary=sign=>{
     let best=0,edge=0;
     for(let d=Math.ceil(.22*span);d<=.78*span;d++){
       let votes=0;
       for(let j=1;j<=19;j++){
         const x=A+W*j/20,u=at(x,sign*(d-3)),v=at(x,sign*(d+3));
         if(delta(u,v)>30&&delta(u,at(x,sign*(d-6)))<25)votes++;
       }
       if(votes>best){best=votes;edge=sign*d}
     }
     return best>=11?edge:NaN;
   };
   const T=boundary(-1),D=boundary(1),H=D-T;
   if(!Number.isFinite(H)||H<min||H<.74*span||H>1.36*span||W>2.4*H)return;
   const gap=Math.ceil(.10*H);
   let bands=0;
   for(let x=A+gap;x<B-gap;x++){
     if(delta(i,at(x,0))>38)continue;
     let narrow=0;
     for(let m=1;m<=17;m++){
       const y=T+H*m/18,k=at(x,y);
       if(delta(i,k)<38&&Math.min(delta(k,at(x-gap,y)),delta(k,at(x+gap,y)))>31)narrow++;
     }
     if(narrow>=12)bands++;
   }
   if(bands<Math.max(2,.03*H))return;
   for(const sign of [-1,1]){
     const x=sign<0?A:B,y=sign<0?T:D;
     let sides=0,support=0;
     for(let m=1;m<=19;m++){
       const j=T+m*H/20;
       if(delta(at(x-4,j),at(x+4,j))>30)sides++;
       const u=A+m*W/20;
       let stable=0;
       for(let n=1;n<=7;n++){
         const v=y+sign*H*(.065+.03*n),a=at(u,v);
         if(Math.min(delta(a,at(A+3,v)),delta(a,at(B-3,v)))>36&&delta(a,at(u,v-1))<28)stable++;
       }
       if(stable>=5)support++;
     }
     if(sides<10||support<2||support>13)return;
   }
   const x=cx+(A+B-slope*(T+D))/2,y=cy+(T+D+slope*(A+B))/2;
   const width=W+Math.abs(slope)*H,height=H+Math.abs(slope)*W;
   if(x-width/2<0||x+width/2>w||y-height/2<0||y+height/2>h)return;
   out.push({kind:'超大包裹',tag:'大件包体与封带待核',method:'倾角校正与包体四边验证',x:x/w,y:y/h,w:width/w,h:height/h,confidence:.58});
 }
 // When the torso is occluded, look for intersecting strips on a bounded
 // package, with a narrower, continuous support above AND below it. Do not
 // require a pedestrian proposal or use the colour of the carrier.
 function boundPanel(i,l,r,t,b){
   const H=b-t+1;
   if(t<.30*H||b+.30*H>=h||l<4||r>=w-4)return;
   let line=-1;
   for(let y=t+Math.ceil(.20*H);y<b-.20*H;y++){
     if(rowN[y]>.65*(r-l)&& (line<0||rowN[y]>rowN[line]))line=y;
   }
   if(line<0)return;
   const row=line*w;
   while(l>4&&delta(i,row+l-1)<36)l--;
   while(r<w-5&&delta(i,row+r+1)<36)r++;
   const W=r-l+1;
   if(W>2.45*H)return;
   const gap=Math.ceil(.10*H);
   let seam=0,ends=0,sides=0,strip=0;
   for(let x=l;x<=r;x++){
     const j=row+x;
     seam+=delta(i,j)<36&&Math.min(delta(j,j-gap*w),delta(j,j+gap*w))>32;
     ends+=delta((t-3)*w+x,(t+3)*w+x)>28;
     ends+=delta((b-3)*w+x,(b+3)*w+x)>28;
     if(x-l<gap||r-x<gap||delta(i,j)>36)continue;
     let across=0;
     for(let m=1;m<=15;m++){
       const k=(t+Math.round(m*H/16))*w+x;
       across+=delta(i,k)<35&&Math.min(delta(k,k-gap),delta(k,k+gap))>30;
     }
     if(across>=11)strip++;
   }
   if(seam<.60*W||ends<1.15*W||strip<Math.max(2,.03*H))return;
   for(let y=t;y<=b;y++){
     sides+=delta(y*w+l-3,y*w+l+3)>28;
     sides+=delta(y*w+r-3,y*w+r+3)>28;
   }
   if(sides<1.12*H)return;
   for(const sign of [-1,1]){
     let support=0;
     for(let x=l+gap;x<=r-gap;x+=2){
       let stable=0;
       for(let m=1;m<=7;m++){
         const a=((sign<0?t:b)+sign*Math.round((.04+.035*m)*H))*w;
         stable+=Math.min(delta(a+x,a+l+3),delta(a+x,a+r-3))>36&&delta(a+x,a+x-w)<28;
       }
       if(stable>=5)support+=2;
     }
     if(support<W*.10||support>W*.68)return;
   }
   out.push({kind:'超大包裹',tag:'大件包体与交叉封带待核',method:'封带交点、箱体边界与上下支撑',x:(l+r)/(2*w),y:(t+b)/(2*h),w:W/w,h:H/h,confidence:.58});
 }
 for(let i=0;i<w*h;i++){
   if(seen[i])continue;
   let k=1,n=0,t=h,b=0,l=w,r=0,sumX=0,sumY=0,sumXY=0,sumYY=0;
   seen[i]=1;stack[0]=i;
   while(k){
     const a=stack[--k],x=a%w,y=Math.floor(a/w);
     n++;sumX+=x;sumY+=y;sumXY+=x*y;sumYY+=y*y;
     if(!rowN[y]++)rowMin[y]=rowMax[y]=x;
     else {rowMin[y]=Math.min(rowMin[y],x);rowMax[y]=Math.max(rowMax[y],x)}
     l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
     for(const j of [a-1,a+1,a-w,a+w]){
       if(j<0||j>=w*h||seen[j]||Math.abs(x-j%w)>1||delta(i,j)>18)continue;
       seen[j]=1;stack[k++]=j;
     }
   }
   let H=b-t+1,thick=n/H;
   if(H>=min&&H<.65*h&&r-l>.34*H&&r-l<2.45*H&&thick>.04*(r-l)&&thick<.36*(r-l)){
     const before=out.length;
     if(r-l>.60*H)boundPanel(i,l,r,t,b);
     if(out.length===before)recoverPanel(i,l,r,t,b);
   }
   // Two bindings can blend into a visually similar background at their
   // ends. Inspect the connected middle panel from the inside out. Both
   // edges must have narrow, matching bands followed by the same material.
   if(H>=min&&H<.65*h&&r-l>.40*H&&r-l<1.8*H&&n>.57*(r-l+1)*H){
     const cx=(l+r)/2,cy=(t+b)/2;
     if(people.some(z=>z.h*h>1.20*H&&z.h*h<3.6*H&&Math.abs(z.x*w-cx)<H&&Math.abs(z.y*h-cy)<.48*H)){
       let paired=0;const widths=[];
       for(let m=1;m<=15;m++){
         const y=t+Math.floor(m*H/16),a=rowMin[y],b2=rowMax[y];
         if(rowN[y]<.65*(r-l)||a<.32*H||b2+.32*H>=w)continue;
         const edge=(x,sign)=>{
           const k=y*w+x,inner=k-4*sign;
           let peak=0,at=0;
           for(let d=1;d<=.16*H;d++){
             const j=k+d*sign,v=delta(inner,j);
             if(v>peak){peak=v;at=j}
           }
           if(peak<40||delta(inner,k+sign*Math.ceil(.22*H))>32||
              delta(inner,k+sign*Math.ceil(.28*H))>32)return null;
           return at;
         };
         const A=edge(a,-1),B=edge(b2,1);
         if(A&&B&&delta(A,B)<32){paired++;widths.push(b2-a)}
       }
       if(paired>=9&&Math.max(...widths)-Math.min(...widths)<.23*H){
         const width=Math.min(r-l+.56*H,2*cx,2*(w-cx));
         out.push({kind:'超大包裹',tag:'近身大件与双侧束带待核',method:'连续包面与成对束带',x:cx/w,y:cy/h,w:width/w,h:H/h,confidence:.56});
       }
     }
   }
   // Tape can be joined to the lid or a transverse strap. Fit only the
   // narrow, filled runs in this component, then verify the line against
   // the actual panel on both sides.
   const last=b;
   const split=thick>.21*H||r-l>.34*H;
   let fitted=!split;
   if(split&&H>=min&&H<=.70*h&&r-l<=3*H){
     const rows=[];
     const center=y=>(rowMin[y]+rowMax[y])/2;
     for(let y=t;y<=b;y++){
       const width=rowMax[y]-rowMin[y]+1;
       if(width>=2&&width<.21*H&&(rowN[y]>.65*width||delta(i,y*w+Math.round(center(y)))<29))rows.push(y);
     }
     if(rows.length>=.60*H){
       // Exclude isolated corners near the flap ends before least squares.
       const q=Math.floor(rows.length/4);
       const medianX=ys=>ys.map(center).sort((a,b)=>a-b)[q];
       const u=medianX(rows.slice(0,2*q)),v=medianX(rows.slice(-2*q));
       const slope=(v-u)/(rows.at(-q)-rows[q]);
       const core=rows.filter(y=>Math.abs(center(y)-u-(y-rows[q])*slope)<.07*H);
       if(core.length>=.58*H){
         t=core[0];b=core.at(-1);H=b-t+1;
         n=sumX=sumY=sumXY=sumYY=0;
         for(const y of core){
           const len=rowMax[y]-rowMin[y]+1,x=center(y);
           n+=len;sumX+=x*len;sumY+=y*len;sumXY+=x*y*len;sumYY+=y*y*len;
         }
         thick=n/core.length;
         fitted=true;
       }
     }
   }
   rowN.fill(0,Math.floor(i/w),last+1);
   if(!fitted||H<.72*min||H>.70*h||t<3||b>h-5||thick<2.5||thick<.025*H||thick>.24*H)continue;
   const slope=(sumXY-sumX*sumY/n)/(sumYY-sumY*sumY/n);
   if(!Number.isFinite(slope)||Math.abs(slope)>.34)continue;
   const mid=y=>Math.round(sumX/n+(y-sumY/n)*slope);
   // A diagonal highlight or printed pattern may cut the colour panel
   // into fragments. Verify a transverse strap in local coordinates.
   if(split&&H>=min&&r-l>.62*H&&r-l<1.75*H&&Math.abs(mid((t+b)/2)-(l+r)/2)<.25*(r-l)&&
      people.some(z=>z.h*h>1.18*H&&z.h*h<3.5*H&&Math.abs(z.x*w-(l+r)/2)<H&&Math.abs(z.y*h-(t+b)/2)<.50*H)){
     const g=Math.ceil(thick*.75+2);
     for(let y=Math.ceil(t+.23*H);y<b-.23*H;y+=2){
       const cx=mid(y),center=y*w+cx;
       if(delta(i,center)>28)continue;
       let across=0,along=0;
       for(let m=1;m<=19;m++){
         const x=l+Math.round(m*(r-l)/20),Y=y-Math.round((x-cx)*slope),a=Y*w+x;
         if(Y>g&&Y<h-g&&delta(a,center)<25&&Math.min(delta(a,a-w*g),delta(a,a+w*g))>30)across++;
         const v=t+Math.round(m*(b-t)/20),u=mid(v),k=v*w+u;
         if(u>g&&u<w-g&&delta(k,center)<25&&Math.min(delta(k,k-g),delta(k,k+g))>30)along++;
       }
       if(across>=14&&along>=14){
         out.push({kind:'超大包裹',tag:'近身交叉束带大件待核',method:'双向封带与近身载物轮廓',x:(l+r)/(2*w),y:(t+b)/(2*h),w:(r-l+1)/w,h:H/h,confidence:.58});
         break;
       }
     }
   }
   // Compression can disconnect the two halves. Recover a short section
   // only when an aligned second strip has two distinct side boundaries.
   if(H<min){
     let end=b,count=0;
     for(let y=b+1;y<h-4&&y<b+1.5*H&&y-end<.3*H;y++){
       const x=mid(y),k=y*w+x,g=Math.ceil(.7*thick+3);
       if(x<=g||x>=w-g)break;
       if(delta(k,i)<32&&delta(k-g,k+g)<35&&Math.min(delta(k,k+g),delta(k,k-g))>24){end=y;count++}
     }
     if(count<.45*H||end-t+1<min)continue;
     b=end;H=b-t+1;
   }
   // Two separated binding straps also support a soft package, where
   // the body can fold at the ends and have different side surfaces.
   if(thick>.030*H&&thick<.16*H&&bands.length<80)bands.push({mid,H,t,b,thick,i,slope});
   let left=[],right=[],border=0;
   for(let m=1;m<=14;m++){
     const y=Math.round(t+H*m/15),x=mid(y),a=y*w+x;
     const gap=Math.ceil(.60*thick+2);
     if(x<=gap||x>=w-1-gap||delta(i,a)>24||delta(a-gap,a+gap)>30||
        Math.min(delta(a,a-gap),delta(a,a+gap))<26)continue;
     const reach=sign=>{
       let last=gap;
       for(let j=gap;j<.95*H&&x+j*sign>0&&x+j*sign<w-1;j++){
         if(delta(a+j*sign,a+gap*sign)<=28)last=j;
         if(j-last>2)break;
       }
       return last;
     };
     const A=reach(-1),B=reach(1);
     if(A<.14*H||B<.14*H||A+B<.52*H)continue;
     left.push(x-A);right.push(x+B);
     if(x-A>=2&&x+B<w-2&&delta(a-gap,a-A-2)>28&&delta(a+gap,a+B+2)>28)border++;
   }
   if(left.length<9||border<7)continue;
   const median=arr=>arr.sort((a,b)=>a-b)[Math.floor(arr.length/2)];
   const x1=median(left),x2=median(right),W=x2-x1,cx=(x1+x2)/2,cy=(t+b)/2;
   if(W<min*.8||W>H*1.72||Math.abs(mid(cy)-cx)>.15*W||
      left.filter(x=>Math.abs(x-x1)<.12*H).length<8||right.filter(x=>Math.abs(x-x2)<.12*H).length<8)continue;
   let carrier=people.some(a=>a.h*h>H&&a.h*h<3.6*H&&Math.abs(a.y*h-cy)<.63*H&&Math.abs(a.x*w-cx)<W*1.45&&
     b<h*(a.y+.33*a.h)&&t>h*(a.y-.54*a.h));
   // A crossing seam can split the band. Follow the aligned material
   // over short interruptions, then look below the actual lower flap.
   let end=b;
   for(let y=b+1;y<Math.min(h-1,b+.65*H)&&y-end<.09*H;y++){
     const x=mid(y),k=y*w+x,g=Math.ceil(thick*.65+3);
     if(x-g>0&&x+g<w&&delta(k,i)<29&&delta(k-g,k+g)<35&&delta(k,k+g)>20)end=y;
   }
   if(!carrier&&end+H*.23<h-1&&!people.some(a=>Math.abs(a.x*w-cx)<W*.70&&Math.abs(a.y*h-cy)<1.1*H)){
     let supports=[];
     for(let x=x1;x<=x2;x++){
       const g=Math.ceil(.14*H);
       if(x-g<1||x+g>=w-1)continue;
       let solid=0;
       for(let m=1;m<=7;m++){
         const a=(end+Math.round((.04+.025*m)*H))*w+x;
         solid+=Math.min(L[a-g],L[a+g])-L[a]>38;
       }
       if(solid>=6)supports.push(x);
     }
     carrier=supports.length>=4&&supports.at(-1)-supports[0]>.22*W;
   }
   // With camera roll the lower edge and the supports are both oblique.
   // Follow the strap axis outwards, including a carrier alongside the box.
   if(!carrier&&border>=9){
     const supports=[],height=end-t+1,g=Math.ceil(.16*height),base=mid(end);
     for(let x=Math.round(x1-.55*W);x<=x2+.55*W;x++){
       let solid=0;
       for(let m=1;m<=7;m++){
         const d=(.045+.023*m)*height,X=x+Math.round(slope*d),Y=end+Math.round(d-slope*(x-base));
         if(X<g||X>=w-g||Y<=0||Y>=h)continue;
         const a=Y*w+X;
         solid+=Math.min(delta(a,a-g),delta(a,a+g))>40&&delta(a,a-w)<30;
       }
       if(solid>=6)supports.push(x);
     }
     carrier=supports.length>=4&&supports.some(x=>supports.some(y=>y-x>.25*W&&y-x<.85*W));
   }
   if(carrier)out.push({kind:'超大包裹',tag:'大件包体与斜向封带待核',method:'斜向封带与载物支撑',x:cx/w,y:(t+end)/(2*h),w:W/w,h:(end-t+1)/h,confidence:.55});
 }
 // A wide carton can have a flap seam made of a different material
 // from the two ties. Trace the front face from each tie outwards.
 // A label may interrupt the middle, but both outer flaps are required.
 function tiedPanel(A,B,cx,cy,H,spacing){
   const slope=(A.slope+B.slope)/2;
   const at=(u,v)=>{
     const x=Math.round(cx+u+v*slope),y=Math.round(cy+v-u*slope);
     return x<0||x>=w||y<0||y>=h?NaN:y*w+x;
   };
   const wing=spacing/2,gap=Math.ceil(.75*Math.max(A.thick,B.thick)+2);
   const left=[],right=[];
   for(let j=-7;j<=7;j++){
     const v=H*j/18,k=at(-wing-gap,v);
     if(delta(k,at(wing+gap,v))>32||delta(k,at(-wing+gap,v))>32||delta(k,at(wing-gap,v))>32||
        Math.min(delta(k,at(-wing,v)),delta(k,at(wing,v)))<30)continue;
     const extent=sign=>{
       let last=gap;
       for(let d=gap;d<=.82*H&&d-last<3;d++){
         if(delta(k,at(sign*(wing+d),v))<27)last=d;
       }
       return last;
     };
     const l=extent(-1),r=extent(1);
     if(Math.min(l,r)<.14*H||Math.max(l,r)>.78*H)continue;
     left.push(l);right.push(r);
   }
   if(left.length<8)return;
   const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
   const L=wing+median(left),R=wing+median(right),W=L+R;
   if(W>2.5*H||W<.85*H)return;
   const d=Math.ceil(.11*H);
   let seam=false;
   for(let v=-Math.floor(.23*H);v<.23*H;v++){
     let count=0,outer=0;
     for(let j=1;j<=21;j++){
       const x=-L+j*W/22,a=at(x,v),up=at(x,v-d),down=at(x,v+d);
       if(Math.min(delta(a,up),delta(a,down))>29&&delta(up,down)<30){
         count++;if(Math.abs(x)>wing+2)outer++;
       }
     }
     if(count>=12&&outer>=3){seam=true;break}
   }
   if(!seam)return;
   // The long edges must stop at the surface, with a narrower
   // carrying structure extending above and below the carton.
   for(const sign of [-1,1]){
     let edge=0,support=0;
     for(let j=1;j<=19;j++){
       const u=-L+W*j/20,v=sign*.5*H;
       if(delta(at(u,v-sign*6),at(u,v+sign*6))>30)edge++;
       let solid=0;
       for(let k=1;k<=6;k++){
         const y=v+sign*H*(.08+.03*k),p=at(u,y);
         if(Math.min(delta(p,at(3-L,y)),delta(p,at(R-3,y)))>33&&delta(p,at(u,y+1))<30)solid++;
       }
       if(solid>=4)support++;
     }
     if(edge<10||support<2||support>13)return;
   }
   const x=cx+(R-L)/2,y=cy-(R-L)*slope/2;
   const width=W+Math.abs(slope)*H,height=H+Math.abs(slope)*W;
   if(width>2*Math.min(x,w-x)||height>2*Math.min(y,h-y))return;
   out.push({kind:'超大包裹',tag:'近身大件与封箱束带待核',method:'双侧束带、箱面接缝与载物支撑',x:x/w,y:y/h,w:width/w,h:height/h,confidence:.59});
 }
 for(const [k,A] of bands.entries())for(const B of bands.slice(k+1)){
   const H=(A.H+B.H)/2,t=Math.max(A.t,B.t),b=Math.min(A.b,B.b),cy=(t+b)/2;
   if(b-t<.80*H||Math.abs(A.slope-B.slope)>.16||delta(A.i,B.i)>23||
      Math.max(A.thick,B.thick)>2.1*Math.min(A.thick,B.thick))continue;
   const cx=(A.mid(cy)+B.mid(cy))/2,spacing=Math.abs(A.mid(cy)-B.mid(cy));
   if(spacing>.48*H&&spacing<1.75*H)tiedPanel(A,B,cx,cy,H,spacing);
   if(spacing<.30*H||spacing>.85*H||!people.some(z=>{
     const y=z.y*h+(z.x*w-cx)*(A.slope+B.slope)/2;
     return z.h*h>H*1.10&&z.h*h<3.45*H&&Math.abs(z.x*w-cx)<1.15*H&&
       Math.abs(y-cy)<H*.44&&y-z.h*h*.50<t+.12*H&&y+z.h*h*.40>b-.10*H;
   }))continue;
   const bridge=Math.round(cy)*w+Math.round(cx);
   let ok=0;
   for(let j=1;j<=15;j++){
     const y=Math.round(t+(b-t)*j/16),a=y*w+A.mid(y),b2=y*w+B.mid(y);
     if(delta(a,b2)>24||delta(a,bridge)<38)continue;
     let flat=0;
     for(let m=2;m<=8;m++)flat+=delta(Math.round((a*(10-m)+b2*m)/10),bridge)<28;
     if(flat>=6)ok++;
   }
   if(ok>=11)out.push({kind:'超大包裹',tag:'大件包体与双束带待核',method:'双束带与近身载物轮廓',x:cx/w,y:cy/h,w:(spacing+.28*H)/w,h:H/h,confidence:.57});
 }
 return out;
}

// A bulky object can hide the torso and prevent the original pedestrian-
// centered rectangle search. Look for a folded surface with a long, narrow
// horizontal seam, a vertical tape strip and adjacent carrying evidence.
function packed({w,h,p},L,people){
 const minSide=Math.max(24,Math.ceil(Math.min(w,h)*.10)),out=[];
 const contrast=(a,b)=>Math.max(Math.abs(p[a*4]-p[b*4]),Math.abs(p[a*4+1]-p[b*4+1]),Math.abs(p[a*4+2]-p[b*4+2]));
 function verify(x0,x1,y){
  const W=x1-x0,delta=Math.max(4,Math.round(W*.11));
  if(W<minSide||W>w*.84||x0<2||x1>w-2||y<delta+2||h-1-y<delta+2)return;
  // Estimate surface extent on either side from robust horizontal samples.
  function reaches(sign){
   const ref=(y+sign*delta)*w;
   let last=delta;
   for(let d=delta+1;d<1.55*W&&y+sign*d>1&&y+sign*d<h-2;d++){
    let n=0;const row=(y+sign*d)*w;
    for(let j=1;j<=15;j++){
     const x=x0+Math.round(j*W/16);
     if(contrast(row+x,ref+x)<32)n++;
    }
    if(n>=8)last=d;
    if(d-last>2)break;
   }
   return last;
  }
  const top=y-reaches(-1),bottom=y+reaches(1),H=bottom-top;
   if(H<Math.max(minSide,.18*h)||H>2.15*W||H<.58*W||y-top<.24*H||bottom-y<.24*H)return;
   // A rail or repeating fascia continues outside its supposed ends.
   // Reject either long continuation before considering nearby people.
   for(const side of [-1,1]){
    let extended=0;
    const edge=side<0?x0:x1-1;
    for(let k=1;k<=12;k++){
     const x=edge+side*Math.round(k*W/24);
     if(x<0||x>=w)break;
     const a=y*w+x;
     extended+=contrast(a,y*w+edge)<24&&Math.min(contrast(a,a-3*w),contrast(a,a+3*w))>18;
    }
    if(extended>=9)return;
   }
  let border=0;
  for(let x=x0+2;x<x1-1;x++){
   border+=contrast((top-2)*w+x,(top+2)*w+x)>30;
   border+=contrast((bottom-2)*w+x,(bottom+2)*w+x)>30;
  }
  if(border<1.1*(W-3))return;
  // The sealing strip needs sustained, opposed parallel edges across both flaps.
  let edges=[];
  for(let x=x0+3;x<x1-2;x++){
   let rising=0,falling=0;
   for(let k=1;k<=20;k++){
    const a=(top+Math.round(H*k/21))*w+x;
    const change=L[a+2]-L[a-2];
    rising+=change>15;falling+=change< -15;
   }
   if(Math.max(rising,falling)>=13)edges.push([x,Math.sign(rising-falling)]);
  }
  let tape=false;
  for(const [v,t] of edges)if(edges.some(([u,s])=>s!==t&&u-v>=Math.max(4,W*.05)&&u-v<W*.37&&Math.abs((v+u)-(x0+x1))<W*.55))tape=true;
  if(!tape)return;
  let carrier=people.some(a=>a.h*h>H&&a.h*h<3.7*H&&Math.abs(a.y*h-(top+bottom)/2)<H*.59&&Math.abs(a.x*w-(x0+x1)/2)<W*1.16);
  // Fallback: require an adjacent, narrow support extending below the lower edge.
  // Compare it to the surface on BOTH sides rather than relying on a clothing colour.
  if(!carrier){
   const reach=Math.floor(H*.33);
   if(bottom+reach>=h-1)return;
   for(const sign of [-1,1])for(let r=0;r<.65*W;r+=2){
    const x=Math.round((sign<0?x0:x1)+sign*r),span=Math.ceil(W*.24);
    if(x<span||x+span>=w)continue;
    let vertical=0;
    for(let d=3;d<=reach;d++){
     const k=(bottom+d)*w+x;
     vertical+=contrast(k,k-span)>45&&contrast(k,k+span)>45&&contrast(k,k-w)<24;
    }
    if(vertical>reach*.66){carrier=true;break}
   }
  }
  if(!carrier)return;
  out.push({kind:'超大包裹',tag:'近身大矩形与封带待核',method:'交叉封带轮廓',x:(x0+x1)/(2*w),y:(top+bottom)/(2*h),w:W/w,h:H/h,confidence:.57});
 }
 for(let y=4;y<h-4;y++){
  let start=-1,end=-1;
  for(let x=1;x<w;x++){
   const k=y*w+x,u=L[k]-L[k-3*w],v=L[k]-L[k+3*w];
   if((u>18&&v>18)||(u< -18&&v< -18)){
    if(start<0)start=x;
    end=x;
   }
   if(start>=0&&(x-end>2||x===w-1)){
    if(end-start+1>=minSide)verify(start,end+1,y);
    start=-1;
   }
  }
 }
 return out;
}
// Estimate the axis of independent low-texture facets. Matte surfaces can
// carry a bevel even when no part of the image is overexposed.
function beveled({w,h,p},L,lumaOnly=false){
 const seen=new Uint8Array(w*h),queue=new Int32Array(w*h),out=[];
 for(let k=0;k<seen.length;k++){
  if(seen[k])continue;
  let count=1,sx=0,sy=0,sxx=0,syy=0,sxy=0;
  queue[0]=k;seen[k]=1;
  const ref=4*k;
  for(let i=0;i<count;i++){
   const point=queue[i],x=point%w,y=(point/w)|0;
   sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;
   for(const next of [point-w,point+w,point-1,point+1]){
    if(next<0||next>=seen.length||seen[next]||Math.abs(next%w-x)>1)continue;
    const c=4*next;
    if(lumaOnly?Math.abs(L[next]-L[k])<12:
       Math.max(Math.abs(p[c]-p[ref]),Math.abs(p[c+1]-p[ref+1]),Math.abs(p[c+2]-p[ref+2]))<18){
     seen[next]=1;queue[count++]=next;
    }
   }
  }
  if(count<130||count>w*h*.05)continue;
  const cx=sx/count,cy=sy/count,a=.5*Math.atan2(2*(sxy-cx*sy),sxx-cx*sx-syy+cy*sy),u=Math.cos(a),v=Math.sin(a);
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<count;i++){
   const x=queue[i]%w-cx,y=((queue[i]/w)|0)-cy,d=u*x+v*y;
   lo=Math.min(lo,d);hi=Math.max(hi,d);
  }
  const len=hi-lo+1,W=count/len;
  // This region is one facet, narrower than the complete blade.
  if(len<40||W<3.2||len/W<9||len/W>27)continue;
  const bins=new Array(8).fill(0);
  for(let i=0;i<count;i++){
   const x=queue[i]%w-cx,y=((queue[i]/w)|0)-cy,d=u*x+v*y;
   bins[Math.floor(8*(d-lo)/len)]++;
  }
  const dir=bins[0]>bins[7]?1:-1;
  if(dir<0)bins.reverse();
  const offset=(t,r)=>{
   const d=(dir>0?lo:hi)+dir*len*t,x=Math.round(cx+u*d-v*W*r),y=Math.round(cy+v*d+u*W*r);
   return x<0||x>=w||y<0||y>=h?NaN:y*w+x;
  };
  const pos=(t,r)=>L[offset(t,r)];
  let grip=0,up=0,down=0,inside=0;
  const base=L[k];
  for(let i=0;i<16;i++){
   const t=.04+i*.047;
   grip+=pos(-.08-i*.01,0)<base-28;
   inside+=Math.abs(pos(t,0)-base)<21;
   up+=pos(t,-.81)>base+19;
   down+=pos(t,.81)>base+19;
  }
  // Reject broken facets, cylinders and continuously converging profiles.
  const flank=bins.slice(0,6),mean=flank.reduce((sum,n)=>sum+n)/flank.length;
  // A blade meets the handle at full width. Reject rounded heads,
  // interrupted patches and a second flared end.
  if(bins[0]<.90*mean||Math.min(...flank)<.82*mean||Math.max(...flank)>1.18*mean||
     bins[7]>.5*mean||bins[6]<.48*mean||bins[6]<bins[7]*1.25)continue;
  if(grip<6||inside<14||Math.max(up,down)<13)continue;
  // A railing ending behind a person can have a dark continuation
  // across its full width. A narrow handle needs separation on both sides.
  let narrow=0;
  for(let i=0;i<16;i++){
   const t=-.08-i*.01;
   narrow+=pos(t,0)<Math.min(base-24,Math.min(pos(t,-1.1),pos(t,1.1))-20);
  }
  if(narrow<3)continue;
  // A bevel should be a narrow coherent strip with an outside boundary;
  // a long region of brighter sky or sidewalk alone is insufficient.
  let bevel=false;
  for(const sign of [-1,1]){
   const levels=[];
   for(let i=0;i<16;i++){
    const t=.04+i*.047,j=offset(t,sign*.81),A=L[j],left=4*j,right=4*offset(t,sign*1.92);
    // Distinguish the bevel from a surface of similar luminance by chromatic contrast.
    const contrast=Math.max(Math.abs(p[left]-p[right]),Math.abs(p[left+1]-p[right+1]),Math.abs(p[left+2]-p[right+2]));
    if(A>base+19&&contrast>8)levels.push(A);
   }
   levels.sort((a,b)=>a-b);
   if(levels.length>=10&&levels[Math.floor(levels.length*.8)]-levels[Math.floor(levels.length*.2)]<22)bevel=true;
  }
  if(!bevel)continue;
  const mid=(lo+hi)/2-dir*len*.1,px=cx+u*mid,py=cy+v*mid;
  const bw=Math.abs(u)*len*1.24+Math.abs(v)*W*2.4,bh=Math.abs(v)*len*1.24+Math.abs(u)*W*2.4;
  const x0=Math.max(0,px-bw/2),x1=Math.min(w,px+bw/2),y0=Math.max(0,py-bh/2),y1=Math.min(h,py+bh/2);
  out.push({kind:'长刀疑似',x:(x0+x1)/(2*w),y:(y0+y1)/(2*h),w:(x1-x0)/w,h:(y1-y0)/h,
   tag:'收尖长面与相邻斜面待核',method:'主轴与横截面轮廓',confidence:.56+.08*grip/16+.07*(1-bins[7]/mean)});
 }
 return out;
}
// Graded metal surfaces may have no single-colour connected facet.
// Fit straight segments to coherent Sobel gradients, irrespective of angle.
function taperedEdges({w,h,p},L,shaded=false){
 const glint=shaded==="glint";
 const n=w*h,dx=new Float32Array(n),dy=new Float32Array(n),mark=new Uint8Array(n),queue=new Int32Array(n),out=[],edges=[];
 for(let y=1;y<h-1;y++)for(let k=y*w+1;k<(y+1)*w-1;k++){
  const a=L[k+w+1]-L[k-w-1],b=L[k+w-1]-L[k-w+1];
  const x=a-b+2*(L[k+1]-L[k-1]),z=a+b+2*(L[k+w]-L[k-w]),s=Math.sqrt(x*x+z*z);
  if(shaded){
   if(glint){
    // Erode a low-chroma bright mask to sever one-pixel bridges to
    // unrelated highlights, independent of gradient polarity.
    const j=4*k;
    if(Math.min(L[k],L[k-1],L[k+1],L[k-w],L[k+w])>=180&&
       Math.max(p[j],p[j+1],p[j+2])-Math.min(p[j],p[j+1],p[j+2])<=49)dx[k]=1;
    continue;
   }
   // A broad shallow gradient can survive when reflections make the
   // silhouette disappear into the background. Ignore saturated patches.
   const j=4*k;
   if(s<15||s>160||Math.max(p[j],p[j+1],p[j+2])-Math.min(p[j],p[j+1],p[j+2])>49)continue;
  }else if(s<97)continue;
  dx[k]=x/s;dy[k]=z/s;
 }
 const offsets=[1,-1,w,-w,w+1,w-1,1-w,-1-w];
 for(let k=0;k<n;k++){
  if(mark[k]||(!dx[k]&&!dy[k]))continue;
  const gx=dx[k],gy=dy[k];
  let count=1,sx=0,sy=0,sxx=0,syy=0,sxy=0;
  mark[k]=1;queue[0]=k;
  for(let i=0;i<count;i++){
   const j=queue[i],x=j%w,y=(j/w)|0;
   sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;
   for(let d=0;d<8;d++){
    const q=j+offsets[d];
    if(mark[q]||gx*dx[q]+gy*dy[q]<(shaded?.78:.93))continue;
    mark[q]=1;queue[count++]=q;
   }
  }
  if(count<(shaded?240:36))continue;
  const cx=sx/count,cy=sy/count,xx=sxx-cx*sx,yy=syy-cy*sy,xy=sxy-cx*sy;
  const a=.5*Math.atan2(2*xy,xx-yy),u=Math.cos(a),v=Math.sin(a);
  const variance=(v*v*xx+u*u*yy-2*u*v*xy)/count;
  if(!shaded&&variance>1.5)continue;
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<count;i++){
   const j=queue[i],t=(j%w-cx)*u+(((j/w)|0)-cy)*v;
   lo=Math.min(lo,t);hi=Math.max(hi,t);
  }
  const len=hi-lo+1;
  if(len<45)continue;
  const mid=(hi+lo)/2;
  if(shaded){
   // Require a compact tapered band with nearly constant cross sections
   // along the shaft, and a sustained tonal change across the shaft.
   const W=count/len;
   if(W<4||len<3.2*W||len>24*W||Math.sqrt(12*variance)>W*2.6)continue;
   const bins=new Array(10).fill(0),center=new Float32Array(10);
   for(let i=0;i<count;i++){
    const j=queue[i],X=j%w-cx,Y=((j/w)|0)-cy,t=X*u+Y*v;
    const bin=Math.floor(10*(t-lo)/len);
    bins[bin]++;
    center[bin]+=(-X*v+Y*u)/W;
   }
   if(glint){
    // A groove across a polished surface can split a broad reflection
    // into isolated gradients. Use the whole eroded highlight instead,
    // with the steeper terminal contraction as the prospective tip.
    if(len<54||len/W<4||len/W>23||Math.sqrt(12*variance)>1.5*W)continue;
    const dir=bins[0]*bins[8]>bins[9]*bins[1]?1:-1;
    if(dir<0){bins.reverse();center.reverse()}
    const median=bins.slice(1,9).sort((a,b)=>a-b)[4];
    if(bins[9]>.78*bins[8]||bins[9]>.84*median||bins[0]<.56*median||
       bins.slice(1,9).some(b=>b<.55*median||b>1.55*median))continue;
    const sample=(t,r)=>{
     const d=mid+dir*t*len,X=Math.round(cx+d*u-r*W*v),Y=Math.round(cy+d*v+r*W*u);
     return X<0||X>=w||Y<0||Y>=h?NaN:L[X+w*Y];
    };
    let strip=0,grip=0,shimmer=0;
    for(let i=1;i<9;i++){
     const t=.1*i-.45,r=center[i]/bins[i],c=sample(t,r),side=1.22*bins[i]*10/count;
     const inner=[];
     for(let j=-3;j<=3;j++)inner.push(sample(t,r+j*.12));
     const top=Math.max(...inner);
     shimmer+=top>228&&top-Math.min(...inner)>15;
     strip+=c>207&&c-Math.max(sample(t,r-side),sample(t,r+side))>28;
    }
    if(strip<6||shimmer<5)continue;
    for(let i=0;i<16;i++){
     const t=-.54-i*.019;
     grip+=sample(t,0)<Math.min(132,Math.max(sample(t,-1.25),sample(t,1.25))-22);
    }
    if(grip<4)continue;
    const base=mid-dir*len*.11,px=cx+u*base,py=cy+v*base;
    const bw=Math.abs(u)*len*1.35+Math.abs(v)*W*2.6,bh=Math.abs(v)*len*1.35+Math.abs(u)*W*2.6;
    const x0=Math.max(0,px-bw/2),x1=Math.min(w,px+bw/2),y0=Math.max(0,py-bh/2),y1=Math.min(h,py+bh/2);
    out.push({kind:'长刀疑似',x:(x0+x1)/(2*w),y:(y0+y1)/(2*h),w:(x1-x0)/w,h:(y1-y0)/h,
     tag:'收窄反光带、双侧边缘与柄部待核',method:'亮带连通域与截面',confidence:.56+.06*strip/8+.06*grip/16});
    continue;
   }
   const dir=bins[0]>bins[9]?1:-1;
   if(dir<0){bins.reverse();center.reverse()}
   // Separate curvature of the centre line from actual spread across it.
   // This preserves bent, thin surfaces even with compression noise.
   let residual=variance/(W*W);
   for(let i=0;i<10;i++){
    center[i]/=bins[i];
    residual-=bins[i]*center[i]*center[i]/count;
   }
   if(!Number.isFinite(residual)||residual>1.8*1.8/12)continue;
   const shaft=bins.slice(0,5),mean=shaft.reduce((a,b)=>a+b,0)/shaft.length;
   // Allow one pixel of rounding at the tip after mirroring or resizing.
   if(Math.min(...shaft)<mean*.74||Math.max(...shaft)>mean*1.28||
      bins[9]>mean*.73||bins[9]>.92*bins[8]+1||bins[8]>mean*1.25)continue;
   const level=(t,r)=>{
    const d=mid+dir*t*len,X=Math.round(cx+d*u-r*W*v),Y=Math.round(cy+d*v+r*W*u);
    return X<0||X>=w||Y<0||Y>=h?NaN:L[X+w*Y];
   };
   // Follow the local centre of each section. With a curved tip, the
   // global principal axis may run outside the material altogether.
   let rising=0,falling=0,grip=0;
   for(let i=0;i<8;i++){
    const t=i*.1-.45,r=center[i],step=bins[i]*3.6/count;
    const diff=level(t,r+step)-level(t,r-step);
    rising+=diff>32;falling+=diff< -32;
   }
   if(Math.max(rising,falling)<6)continue;
   // Extrapolate the tangent at the base, not the tangent at the tip.
   const curved=Math.abs(center[4]-center[0])>.15;
   const slope=(center[4]-center[0])/.4,side=Math.max(1.35,mean*11/count);
   // A cross section describes one shaded face, so its tangent can
   // miss the middle of the handle. Require sustained contrast along
   // a single offset line to avoid pooling unrelated dark pixels.
   for(const shift of [0,-.3,.3]){
    let support=0;
    for(let i=0;i<16;i++){
     const handle=-.54-i*.019,r=shift+(curved?center[0]+(handle+.45)*slope:0);
     support+=level(handle,r)<Math.min(136,Math.max(level(handle,r-side),level(handle,r+side))-22);
    }
    grip=Math.max(grip,support);
   }
   if(grip<4)continue;
   const px=cx+u*(mid-dir*len*.11),py=cy+v*(mid-dir*len*.11);
   const bw=Math.abs(u)*len*1.34+Math.abs(v)*W*2.2,bh=Math.abs(v)*len*1.34+Math.abs(u)*W*2.2;
   const x0=Math.max(0,px-bw/2),x1=Math.min(w,px+bw/2),y0=Math.max(0,py-bh/2),y1=Math.min(h,py+bh/2);
   out.push({kind:'长刀疑似',x:(x0+x1)/(2*w),y:(y0+y1)/(2*h),w:(x1-x0)/w,h:(y1-y0)/h,
    tag:'渐变斜面、收尖端与柄部待核',method:'连续梯度与主轴截面',confidence:.56+.06*Math.max(rising,falling)/8+.06*grip/16});
   continue;
  }
  edges.push({x:cx+u*mid,y:cy+v*mid,u,v,len});
 }
 const index=(x,y)=>x<0||x>=w-1||y<0||y>=h-1?NaN:Math.round(y)*w+Math.round(x);
 // A second edge can be interrupted by reflections. Accumulate parallel
 // gradient support along both sides and retain local maxima in width.
 for(const {x:bx,y:by,u,v,len} of edges)for(const sign of [-1,1]){
  // Seven tracks spaced at 0.1 W need a full pixel per step. Otherwise
  // thin street markings can reuse pixels as separate taper evidence.
  const max=Math.min(40,Math.floor(len*.24)),min=Math.max(10,Math.ceil(len*.064));
  const votes=new Uint8Array(max+2);
  for(let z=min-1;z<=max+1;z++){
   for(let m=-8;m<=8;m++){
    const k=index(bx+u*len*m*.048-v*z*sign,by+v*len*m*.048+u*z*sign);
    if(Math.abs(u*dy[k]-v*dx[k])>.94)votes[z]++;
   }
  }
  for(let W=min;W<=max;W++){
   if(votes[W]<4||votes[W]+votes[W-1]+votes[W+1]<9||votes[W]<=votes[W-1]||votes[W]<votes[W+1])continue;
   const x=bx-v*W*sign/2,y=by+u*W*sign/2;
   const point=(t,r)=>index(x+t*len*u-r*W*v,y+t*len*v+r*W*u);
   const read=(t,r)=>L[point(t,r)];
   // Require a coherent, low-chroma strip with a contrasting rim. This
   // permits gradual shading across the strip, but not a busy background.
   const core=read(0,0);
   if(!(core>=90))continue;
   let flat=0,neutral=0;
   for(let i=0;i<16;i++)flat+=Math.abs(read((i-7.5)*.052,0)-core)<23;
   for(let i=-3;i<=3;i++){
    const k=4*point(i*.1,0);
    neutral+=Math.max(p[k],p[k+1],p[k+2])-Math.min(p[k],p[k+1],p[k+2])<45;
   }
   if(flat<15||neutral<6)continue;
   const profile=[];
   for(let i=-7;i<=7;i++){
    const r=i*.1;
    profile.push((read(-.22,r)+read(-.10,r)+read(0,r)+read(.10,r)+read(.22,r))/5);
   }
   const inner=profile.slice(4,11);
   if(!(Math.max(...profile)-Math.min(...profile)>=54)||Math.max(...inner)-Math.min(...inner)>61)continue;
   for(const dir of [-1,1]){
    // Behind the base, look for a narrower grip separated from the
    // blade across its width. A single dark background pixel cannot pass.
    let grip=0,neck=0,base=0;
    for(let i=0;i<16;i++){
     const t=-dir*(.53+i*.017),level=read(t,0);
     if(level<Math.min(117,core-28)){
      grip++;
      if(level<Math.min(read(t,.78),read(t,-.78))-18)neck++;
     }
    }
    for(let i=-3;i<=3;i++){
     const r=i*.1,ref=read(0,r);
     base+=Math.abs(read(-.4*dir,r)-ref)<24&&Math.abs(read(-.6*dir,r)-ref)>25;
    }
    if(grip<4||neck<3||base<4)continue;
    // Follow seven parallel tracks until each leaves the same surface.
    // A progressively changing end position supports a taper. Square
    // ends, abrupt jumps and tracks clipped by the frame do not.
    const ends=[];
    for(let i=-3;i<=3;i++){
     const r=i*.1,ref=(read(-.1,r)+read(0,r)+read(.1,r))/3;
     let gap=0;
     for(let t=.25;t<.87;t+=.015){
      const value=read(t*dir,r);
      if(!Number.isFinite(value))break;
      if(Math.abs(value-ref)<20)gap=0;
      else if(++gap===3){ends.push(Math.round(t*100)-3);break}
     }
    }
    const tip=Math.max(...ends),short=Math.min(...ends);
    if(ends.length!==7||new Set(ends).size<4||tip-short<10||tip<46||tip>82||short<28||
       ends.some((e,i)=>i&&Math.abs(e-ends[i-1])>11))continue;
    const start=-.79,end=tip*.01+.06,mid=(start+end)*len*.5*dir;
    const px=x+u*mid,py=y+v*mid;
    const bw=Math.abs(u)*len*(end-start)+Math.abs(v)*W*1.8,bh=Math.abs(v)*len*(end-start)+Math.abs(u)*W*1.8;
    const x0=Math.max(0,px-bw/2),x1=Math.min(w,px+bw/2),y0=Math.max(0,py-bh/2),y1=Math.min(h,py+bh/2);
    out.push({kind:'长刀疑似',x:(x0+x1)/(2*w),y:(y0+y1)/(2*h),w:(x1-x0)/w,h:(y1-y0)/h,
     tag:'平行长边、渐窄端与柄部待核',method:'梯度方向与收尖轮廓',confidence:.56+.07*neck/16+.06*base/7});
   }
  }
 }
 return out;
}
// Reject dull ledges on the original reflection-based path.
function reflective({w,h,p},L,a){
 const x0=Math.max(0,Math.floor((a.x-a.w/2)*w)),x1=Math.min(w,Math.ceil((a.x+a.w/2)*w)),
       y0=Math.max(0,Math.floor((a.y-a.h/2)*h)),y1=Math.min(h,Math.ceil((a.y+a.h/2)*h));
 let dark=0,strong=0,peak=0;
 const span=new Uint8Array(Math.max(x1-x0,y1-y0));
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
  const k=y*w+x,r=p[k*4],g=p[k*4+1],b=p[k*4+2];
  if(L[k]<98)dark++;
  if(Math.max(r,g,b)-Math.min(r,g,b)>36)continue;
  if(L[k]>201)strong++;
  if(L[k]>224){peak++;span[x1-x0>y1-y0?x-x0:y-y0]=1}
 }
 const pixels=(x1-x0)*(y1-y0);
 // A one-pixel partial reflection alone can come from a compressed rail.
 const covered=span.reduce((s,v)=>s+v,0);
 return covered>=span.length*.40&&dark>=.055*pixels&&strong>=.045*pixels&&peak>=Math.max(2*covered,.025*pixels);
}
// Weak generic box detections require a coherent panel and four independent
// boundaries. A random patch assembled from a wall, paving and a passerby
// should not count merely because the four edges have high gradients.
function panel({w,h,p},a,people){
 // A carried object overlaps the torso or arms. An overhead shop sign
 // or a detached facade cannot pass on rectangularity alone.
 if(!people.some(b=>Math.abs(a.x-b.x)<.46*(a.w+b.w)&&Math.abs(a.y-b.y)<.29*b.h&&a.y+a.h*.5<b.y+.45*b.h))return false;
 const x=Math.round((a.x-a.w/2)*w),y=Math.round((a.y-a.h/2)*h);
 const W=Math.round(a.w*w),H=Math.round(a.h*h);
 if(x<3||y<3||x+W>=w-3||y+H>=h-3||W/H<.5||W/H>1.9)return false;
 const bins=new Uint16Array(512);let peak=0,count=0,dominant=0;
 for(let j=2;j<H-1;j+=2)for(let i=2;i<W-1;i+=2){
  const k=((y+j)*w+x+i)*4;
  const bin=((p[k]>>5)<<6)|((p[k+1]>>5)<<3)|(p[k+2]>>5);
  if(++bins[bin]>peak){peak=bins[bin];dominant=bin}
  count++;
 }
 if(peak<.52*count)return false;
 // Strong but unrelated lines can outline the empty space between two walkers.
 // Check that the surface itself fills the corners and *ends* along both
 // adjoining edges. Tolerate one corner occluded by a hand or foreground.
 const tone=[dominant>>6,(dominant>>3)&7,dominant&7].map(v=>32*v+16);
 const distance=(k,v)=>Math.max(...v.map((c,i)=>Math.abs(p[4*k+i]-c)));
 let corners=0;
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const corner=x+(sx>0?W:0)+w*(y+(sy>0?H:0));
  let votes=0;
  for(const f of [.08,.12,.16,.20]){
   const i=Math.max(3,Math.round(f*W)),j=Math.max(3,Math.round(f*H));
   const inside=corner-sx*i-sy*w*j;
   if(distance(inside,tone)>40)continue;
   const rgb=[p[4*inside],p[4*inside+1],p[4*inside+2]];
   if(distance(corner+sx*3-sy*w*j,rgb)>32&&distance(corner-sx*i+sy*w*3,rgb)>32)votes++;
  }
  // A tie does not establish a corner. Require a strict majority.
  corners+=votes>2;
 }
 if(corners<3)return false;
 const o=x+y*w;
 for(const [start,d,b,n] of [[o,1,w,W],[o+H*w,1,w,W],[o,w,1,H],[o+W,w,1,H]]){
  let points=0;
  for(let step=1;step<n;step++){
   const k=start+step*d;
   for(let c=0;c<3;c++)if(Math.abs(p[4*(k-3*b)+c]-p[4*(k+3*b)+c])>32){points++;break}
  }
  if(points<.60*(n-1))return false;
 }
 return true;
}
window.refineProps=function(source,n,raw,people,metal,parcels,shrink,luminance){
 const raster=shrink(source,480);
 const {data,L,corrected}=normalize(raster,luminance(raster),luminance);
 if(n===6){
  const recovered=corrected?metal(data,L).map(b=>({...b,method:'曝光校正与亮面轮廓'})):[];
  const shiny=[...raw,...recovered].filter(a=>reflective(data,L,a));
  const proposals=[...shiny,...beveled(data,L),...taperedEdges(data,L),...taperedEdges(data,L,true)];
  // JPEG chroma subsampling may break up a low-contrast facet. If no
  // candidates survive, repeat segmentation with a tighter luma range.
  return distinct(proposals.length?proposals:[...beveled(data,L,true),...taperedEdges(data,L,"glint")],5);
 }
 const extra=corrected?parcels(data,L,people).map(b=>({...b,method:'曝光校正与邻接轮廓'})):[];
 return distinct([...packed(data,L,people),...strapped(data,L,people),...[...raw,...extra].filter(a=>panel(data,a,people))],6);
};
})();
