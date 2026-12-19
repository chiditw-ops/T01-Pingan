/* Optional local geometric check for an opaque shell with a horizontal visor slit.
   Invoke only when the operator has enabled #08 for this time or requested
   an explicit test. No identity, face detector, matching or stored features. */
(() => {
  'use strict';
  // Use the same minimum scale before and after raster reduction. A smaller
  // source crop must still pass every visor, shell and contrast check.
  const minHeight=80, minCoarseHeight=110;
  // A visor can split the plate into two disconnected components when
  // the side rims are thinner than a pixel. Check matched panels on both
  // sides of a narrow dark slit and require a boundary in all directions.
  // Widths are relative to the detected person. No color or position prior.
  function shell(pix,Y,w,h,a){
    const H=a?a.h*h:Math.min(w,h),X=a?a.x*w:w/2,top=a?(a.y-a.h/2)*h:0;
    const diff=(p,q)=>Math.max(Math.abs(pix[4*p]-pix[4*q]),
      Math.abs(pix[4*p+1]-pix[4*q+1]),Math.abs(pix[4*p+2]-pix[4*q+2]));
    // A weak upright silhouette can be dropped by HOG. In that case a
    // panel alone is never enough: require a broad torso leading into two
    // separated, narrower supports. All distances scale with the panel.
    function body(x,y,W){
      // Allow for a moderate displacement between a visor and torso.
      return [0,-.14,.14].some(dx=>supportAt(x+Math.round(dx*W),y,W));
    }
    function supportAt(x,y,W){
      for(const scale of [.8,1,1.2,1.4]){
        const unit=W*scale;
        if(x<unit*1.35||x+unit*1.35>=w-1||y+3.7*unit>=h-1)continue;
        const at=(u,v)=>Math.round(x+u*unit)+w*Math.round(y+v*unit);
        let broad=0,paired=0,limbs=0;
        for(const v of [1.05,1.35,1.65,1.95]){
          for(const dx of [0,-.18,.18]){
            const mid=at(dx,v);
          const bounded=sign=>diff(mid,at(sign*.34,v))<36&&diff(mid,at(sign*1.3,v))>35;
          if(bounded(-1)&&bounded(1)){broad++;break}
          }
        }
        if(broad<3)continue;
        for(const v of [2.6,2.95,3.3,3.65]){
          const support=sign=>{
            const p=at(sign*.25,v);
            return diff(p,at(sign*.4,v))<42&&diff(p,at(sign*.78,v))>39&&diff(p,at(sign*.95,v))>39;
          };
          if(support(-1)&&support(1)&&diff(at(-.25,v),at(.25,v))<52)limbs++;
          let axis=at(0,v);for(const j of [-.1,-.05,.05,.1])if(diff(at(-.4,v),at(j,v))>diff(at(-.4,v),axis))axis=at(j,v);
          for(const offset of [.28,.4,.52]){
            const left=at(-offset,v),right=at(offset,v);
            if(diff(left,right)<48&&diff(left,axis)>38&&diff(right,axis)>38&&
               diff(left,at(-1,v))>38&&diff(right,at(1,v))>38){
              paired++;break;
            }
          }
        }
        if(paired>=3||limbs>=3)return true;
      }
      return false;
    }

    // Inspect the complete image independently of HOG. Flood a reduced
    // gradient map to obtain bounded surfaces, then verify panel continuity,
    // compact inset contrast, silhouette and support in the source pixels.
    function contour(){
      const stride=Math.max(1,Math.ceil(Math.max(w,h)/520));
      const nx=Math.floor(w/stride),ny=Math.floor(h/stride),count=nx*ny;
      const stack=new Int32Array(count),mark=new Int32Array(count);
      const pixel=i=>Math.floor(i/nx)*stride*w+(i%nx)*stride;
      let result=null,largest=0;
      for(let seed=0;seed<count;seed++){
        if(mark[seed]||seed<nx||seed>=count-nx)continue;
        const anchor=pixel(seed);
        if(diff(anchor,pixel(seed+nx))>8||diff(anchor,pixel(seed-nx))>8||diff(anchor,pixel(seed+1))>8||diff(anchor,pixel(seed-1))>8)continue;
        const id=seed+1;
        let top=ny,bottom=0,left=nx,right=0,n=0,k=1;
        mark[seed]=id;stack[0]=seed;
        while(k){
          const i=stack[--k],x=i%nx,y=Math.floor(i/nx),p=pixel(i);
          n++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
          for(let dir=0;dir<4;dir++){
            if((dir===0&&!x)||(dir===1&&x===nx-1))continue;
            const j=dir===0?i-1:dir===1?i+1:dir===2?i-nx:i+nx;
            if(j<0||j>=count||mark[j])continue;
            const q=pixel(j);
            if(Math.abs(Y[p]-Y[q])>25||diff(p,q)>28||diff(anchor,q)>30)continue;
            mark[j]=id;stack[k++]=j;
          }
        }
        const bw=right-left+1,bh=bottom-top+1,W=bw*stride;
        // Require a majority of intact surface even before gap recovery.
        if(W<26||bw<.70*bh||bw>1.25*bh||n<.50*bw*bh||n<=largest||
           left<2||right>=nx-2||top<1||bottom+2*bw>=ny)continue;
        const x=Math.round((left+right)*stride/2),y=Math.round((top+bottom)*stride/2);
        let upper=0,lower=0,high=0,edge=0,mid=0;
        // A fixed reference point may fall in an aperture. Only use a
        // reference pixel verified to belong to this component.
        const ref=(top+Math.round(.82*bh))*nx+Math.round((left+right)/2);
        const panel=mark[ref]===id?pixel(ref):anchor;
        // A dark inset may be split from the main shell by resampling.
        // Count only gaps with panel pixels on both sides vertically.
        // Do not let isolated speckles or background fill an external gap.
        const inset=new Uint8Array(bw*bh);
        // High-contrast holes require a rim on all four sides. They
        // cannot be extrapolated across a missing outer boundary.
        const enclosed=(row,col)=>{
          let a=col-1,b=col+1;
          while(a>=left&&mark[row*nx+a]!==id)a--;
          while(b<=right&&mark[row*nx+b]!==id)b++;
          return a>left&&b<right&&b-a<=bw*.55&&
            mark[row*nx+a-1]===id&&mark[row*nx+b+1]===id;
        };
        let fill=0,enclosedArea=0;
        const rimRows=Math.max(2,Math.round(.055*bh)),gapLimit=Math.ceil(.57*bh);
        for(let col=left;col<=right;col++){
          let before=0,gap=0,start=0,after=0;
          for(let row=top;row<=bottom;row++){
            const idx=row*nx+col;
            if(mark[idx]===id){
              if(!gap){before++;continue}
              if(++after<rimRows)continue;
              if(gap<=gapLimit&&start>=top+.1*bh&&start+gap<top+.85*bh){
                for(let k=start;k<start+gap;k++){
                  const v=pixel(k*nx+col);
                  if(mark[k*nx+col]!==id&&Y[v]<=Y[panel]+6&&(diff(v,panel)<70||enclosed(k,col))){
                    inset[(k-top)*bw+col-left]=1;fill++;
                    if(diff(v,panel)>=70)enclosedArea++;
                  }
                }
              }
              before=after;gap=0;after=0;
            }else if(before>=rimRows){
              if(!gap)start=row;
              gap+=1+after;after=0;
            }else before=0;
          }
        }
        if(n+fill<.74*bw*bh)continue;
        for(let j=top;j<=bottom;j++){
          const level=(j-top)/bh;
          let width=0;
          for(let i=left;i<=right;i++){
            const idx=j*nx+i;
            if(mark[idx]===id||inset[(j-top)*bw+i-left])width++;
            if(mark[idx]!==id&&level>.2&&level<.75&&i>left+.07*bw&&i<right-.07*bw&&diff(pixel(idx),panel)>44)high++;
          }
          if(level<.24)upper+=width;
          if(level>.72)lower+=width;
          if(level>.30&&level<.75){
            mid++;
            // A projecting visor can extend past a narrow rim. Sample
            // both immediately outside the panel and beyond that lip.
            const offset=Math.max(2,Math.round(.1*bw));
            const outside=(from,dir)=>diff(panel,pixel(j*nx+from+dir*2))>38||
              (from+dir*offset>=0&&from+dir*offset<nx&&diff(panel,pixel(j*nx+from+dir*offset))>38);
            if(width>.68*bw&&outside(left,-1)&&outside(right,1))edge++;
          }
        }
        // A tapered shell has less material at one end. Accept the
        // combined rim area only with closed internal openings and
        // near-continuous lateral edges. Open brims remain excluded.
        const area=bw*bh;
        const tapered=enclosedArea>=.025*area&&edge>=.90*mid&&
          Math.min(upper,lower)>=.10*area&&upper+lower>=.30*area;
        if(!tapered&&(upper<.10*area||lower<.17*area))continue;
        if(edge<.73*mid||high<Math.max(3,.003*area)||high>.19*area)continue;
        if(!body(x,y,W))continue;
        largest=n;
        result={kind:'全脸面具',tag:'连续外壳与内嵌开口待核',method:'外壳与视窗几何',
          x:x/w,y:y/h,w:W/w,h:bh*stride/h,confidence:.56};
      }
      return result;
    }

    // Compensate a shallow lighting gradient between the two panels.
    // Compare channel differences after subtracting common brightness.
    const samePanel=(p,q)=>{
      const light=Y[p]-Y[q];
      return Math.abs(light)<24 && Math.max(...[0,1,2].map(i=>Math.abs(pix[4*p+i]-pix[4*q+i]-light)))<15;
    };
    let best=0,found=null;
    for(let W=a?Math.max(20,Math.round(.12*H)):28;W<=(a ? .36 : .25)*H;W+=Math.max(2,Math.round(.1*W))){
      const step=Math.max(1,Math.round(.055*W));
      const x0=Math.max(Math.ceil(.92*W),a?Math.floor(X-.67*W):0),
            x1=Math.min(w-1-Math.ceil(.92*W),a?Math.ceil(X+.67*W):w),
            y0=Math.max(Math.ceil(.76*W),Math.floor(top-.2*H)),
            y1=Math.min(h-1-Math.ceil(.85*W),a?Math.ceil(top+.32*H):Math.floor(h-3*W));
      const uy=Math.round(.26*W)*w,ly=Math.round(.27*W)*w;
      const cols=Array.from({length:11},(_,i)=>Math.round((i-5)*.06*W));
      const upper=[.21,.28,.35].map(v=>Math.round(v*W)*w);
      const lower=[.22,.29,.40,.48].map(v=>Math.round(v*W)*w);
      const half=Math.round(.15*W),depth=Math.max(2,Math.round(.08*W));
      for(let y=y0;y<=y1;y+=step)for(let x=x0;x<=x1;x+=step){
        const p=y*w+x,plate=p+ly,tone=Y[plate],contrast=Math.max(13,tone*.21);
        if(tone-Y[p]<contrast||Y[p-uy]-Y[p]<contrast||!samePanel(plate,p-uy))continue;
        // Isolated patches and bands running off the sides are insufficient.
        let rim=0;
        for(const sign of [-1,1]){
          const side=p+sign*Math.round(.67*W);
          const outer=p+sign*Math.round(.89*W);
          if(diff(plate,side-uy)>26&&diff(plate,side+ly)>26&&
             diff(plate,outer-uy)>26&&diff(plate,outer+ly)>26&&
             diff(p,side)>18&&diff(p,outer)>18)rim++;
        }
        if(rim<2||diff(plate,p-Math.round(.74*W)*w)<26||diff(plate,p+Math.round(.83*W)*w)<26)continue;
        let pairs=0,complete=0,covered=0;
        for(const off of cols){
          const q=p+off;
          let above=0,below=0;
          for(const v of upper)above+=samePanel(plate,q-v);
          for(const v of lower)below+=diff(plate,q+v)<23;
          if(above<2||below<2)continue;
          pairs++;complete+=above+below>=5;
          // Integrate the dark surface across each column. A thin highlight
          // may cut through it without destroying the horizontal extent.
          let dark=0,centre=0;
          for(let t=-half;t<=half;t++){
            const gap=tone-Y[q+t*w];
            if(gap>=contrast){dark++;if(Math.abs(t)<=depth)centre++}
          }
          if(dark>=depth&&centre)covered++;
        }
        if(pairs<10||complete<9||covered<10)continue;
        // Verifying the panel width near the rim rejects narrow strips.
        let wide=0;
        for(const sign of [-1,1]){
          const q=p+sign*Math.round(.39*W);
          wide+=samePanel(plate,q-uy);
          wide+=diff(plate,q+ly)<25;
        }
        if(wide<2)continue;
        const score=pairs+covered+complete+wide;
        if(score<=best||(!a&&!body(x,y,W)))continue;
        best=score;
        found={kind:'全脸面具',tag:'封闭外壳与横向视窗待核',method:'外壳与视窗几何',
          x:x/w,y:(y+.07*W)/h,w:W/w,h:1.2*W/h,confidence:.58};
      }
    }
    return found||(!a?contour():null);
  }

  window.coverCandidates = function coverCandidates(source, people) {
    if (!Array.isArray(people) || !source?.width || !source?.height) return [];
    const candidates = people.filter(a => a?.kind === '行人' &&
      [a.x,a.y,a.w,a.h].every(v=>Number.isFinite(v)&&v>=0&&v<=1) && a.w>0 && a.h*source.height>=minHeight);

    const tmp=document.createElement('canvas'),ctx=tmp.getContext('2d',{willReadFrequently:true});
    const reduction=Math.min(1,1240/Math.max(source.width,source.height));
    const w=tmp.width=Math.round(source.width*reduction), h=tmp.height=Math.round(source.height*reduction);
    if(w<30||h<120)return [];
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(source,0,0,w,h);
    const pix=ctx.getImageData(0,0,w,h).data;
    const Y=new Uint8Array(w*h);
    for(let i=0;i<Y.length;i++)Y[i]=(pix[i*4]*77+pix[i*4+1]*150+pix[i*4+2]*29)>>8;
    const out=[];
    if(!candidates.length){
      const found=shell(pix,Y,w,h,null);
      return found?[found]:[];
    }
    for(const a of candidates) {
      const H=a.h*h, X=a.x*w, top=a.y*h-H*.5;
      if(H<minHeight || Math.abs(a.w*w/H-.42)>.24)continue;
      let best=0,region;
      // Search for two opposed edges forming a continuous dark visor
      // within an enclosed, regular shell. No human landmarks are estimated.
      for(let L=Math.round(H*.1);H>=minCoarseHeight&&L<=H*.152;L+=Math.max(2,Math.round(.014*H))){
        const step=Math.max(1,Math.floor(L*.055));
        const xmin=Math.max(Math.ceil(L*.89),Math.round(X-H*.115));
        const xmax=Math.min(w-1-Math.ceil(L*.89),Math.round(X+H*.115));
        const ymin=Math.max(Math.ceil(L*.59),Math.floor(top-H*.045));
        const ymax=Math.min(h-1-Math.ceil(L*1.04),Math.ceil(top+H*.168));
        for(let y=ymin;y<=ymax;y+=step)for(let x=xmin;x<=xmax;x+=step) {
          const p=y*w+x, upper=Math.round(L*.225)*w, lower=Math.round(L*.34)*w;
          // Require an actual slot between two lighter surfaces.
          if(Y[p]>92||Y[p-upper]-Y[p]<25||Y[p+lower]-Y[p]<22)continue;
          let seam=0,uniform=0,band=0,band2=0,plate=0,plate2=0;
          for(let i=-4;i<=4;i++){
            const q=p+Math.round(i*L*.095),v=Y[q],floor=Y[q+lower];
            const U=Math.max(Y[q-upper],Y[q-upper+w],Y[q-upper-w]);
            seam+=U-v>=25&&floor-v>=20&&v<98;
            uniform+=Math.abs(Y[q+Math.max(1,Math.round(.075*L))*w]-v)<22;
            band+=v;band2+=v*v;plate+=floor;plate2+=floor*floor;
          }
          if(seam<8||uniform<8||band2/9-(band/9)**2>14**2||plate2/9-(plate/9)**2>17**2)continue;
          // The lower panel must continue beneath the entire slot. A brim
          // by itself, a flat dark patch or a light mouth covering is insufficient.
          const centre=4*(p+lower);
          let broad=0,neutral=0,border=0;
          for(let i=-3;i<=3;i++)for(let j=0;j<4;j++){
            const q=p+Math.round(i*L*.091)+Math.round(L*(.28+j*.106))*w;
            const delta=Math.max(...[0,1,2].map(c=>Math.abs(pix[q*4+c]-pix[centre+c])));
            broad+=delta<31;
            neutral+=Math.max(pix[q*4],pix[q*4+1],pix[q*4+2])-Math.min(pix[q*4],pix[q*4+1],pix[q*4+2])<55;
          }
          if(broad<24||neutral<24)continue;
          for(let i=-3;i<=3;i++){
            const q=p+Math.round(i*L*.115)*w;
            // Both outer sides must be separated from their surroundings.
            for(const sign of [-1,1]){
              const inside=Y[q+sign*Math.round(.51*L)],outside=Y[q+sign*Math.round(.82*L)];
              border+=Math.abs(inside-outside)>32;
            }
          }
          if(border<11)continue;
          const crown=Y[p-Math.round(.57*L)*w];
          if(Math.abs(crown-Y[p])<32)continue;
          const score=.25*seam/9+.20*uniform/9+.18*broad/28+.22*border/14+.15*neutral/28;
          // Always place the review marker on the shell itself. A person
          // box is a search region and may also include nearby objects.
          if(score>best){
            best=score;
            region={x:x/w,y:(y+.11*L)/h,w:1.32*L/w,h:1.56*L/h};
          }
        }
      }
      if(best<=.88){
        const found=shell(pix,Y,w,h,a);
        if(found&&!out.some(b=>Math.abs(b.x-found.x)<found.w*.5&&Math.abs(b.y-found.y)<found.h*.5))out.push(found);
      }
      if(best>.88&&!out.some(b=>Math.abs(b.x-region.x)<region.w*.5&&Math.abs(b.y-region.y)<region.h*.5)){
        out.push({kind:'全脸面具',tag:'封闭外壳与横向视窗待核',method:'外壳与视窗几何',...region,confidence:Math.round(best*72)/100});
      }
    }
    if(!out.length){
      const recovered=shell(pix,Y,w,h,null);
      // A bounded panel at torso height may be a pouch or backpack.
      if(recovered&&!candidates.some(a=>Math.abs(a.x-recovered.x)<a.w*.44&&Math.abs(a.y-recovered.y)<a.h*.22))out.push(recovered);
    }
    return out;
  };
})();
