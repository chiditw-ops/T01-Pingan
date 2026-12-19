/* This component receives an image and object detections only. It has no file,
   time, location, user, or label inputs. All measurements stay in the browser. */
(() => {
  'use strict';
  const clamp = v => Math.max(0, Math.min(1, v));
  const palette = '黑灰白红橙黄绿青蓝紫粉棕';
  const kinds = {
    person:'行人', car:'机动车', motorcycle:'机动车', bus:'机动车', truck:'机动车',
    bicycle:'非机动车', suitcase:'行李箱', backpack:'背包', handbag:'手提包', umbrella:'日常长物'
  };
  const names = {
    person:'行人', car:'轿车', motorcycle:'摩托车', bus:'公交车', truck:'货车',
    bicycle:'自行车', suitcase:'行李箱', backpack:'双肩包', handbag:'手提包', umbrella:'雨伞'
  };
  const bag = b => b.label==='backpack'||b.label==='handbag';
  const area = b=>b.w*b.h;
  const intersection = (a,b)=>
    Math.max(0,Math.min(a.w,b.w,(a.w+b.w)/2-Math.abs(a.x-b.x))) *
    Math.max(0,Math.min(a.h,b.h,(a.h+b.h)/2-Math.abs(a.y-b.y)));
  function normalise(d,w,h) {
    const label=String(d.label||'').toLowerCase();
    if(!Object.hasOwn(kinds,label)||![d.x,d.y,d.w,d.h,d.score].every(Number.isFinite))return;
    const l=clamp(d.x-.5*d.w),r=clamp(d.x+.5*d.w),t=clamp(d.y-.5*d.h),b=clamp(d.y+.5*d.h);
    if((r-l)*w<6||(b-t)*h<9)return;
    return {label,x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t,score:clamp(d.score)};
  }
  function colour(r,g,b) {
    const v=Math.max(r,g,b),c=v-Math.min(r,g,b),sat=c/Math.max(1,v);
    if(v<49||(v<74&&c<25))return 0;
    if(c<19||sat<.153)return v>=178?2:1;
    const hue=((v===r?(g-b)/c:v===g?2+(b-r)/c:4+(r-g)/c)+6)%6*60;
    if(hue<14||hue>=345)return sat<.38&&v>=197?10:3;
    if(hue<40)return v<150?11:4;
    if(hue<70)return 5;
    if(hue<166)return 6;
    if(hue<196)return 7;
    if(hue<255)return 8;
    if(hue<315)return 9;
    return sat<.55&&v>190?10:3;
  }
  function bins(){return new Float32Array(palette.length)}
  function vote(v,min=.33) {
    let first=0,second=0,total=0,c=-1;
    for(let i=0;i<v.length;i++){
      total+=v[i];
      if(v[i]>first){second=first;first=v[i];c=i}
      else if(v[i]>second)second=v[i];
    }
    return total&&first>=min*total&&first>1.12*second?palette[c]:'';
  }
  const gains=new WeakMap();
  // Apply only a bounded exposure correction, using bright, near-neutral
  // surfaces across the whole frame. A strong colour cast or insufficient
  // neutral evidence is a reason to leave the frame alone.
  function exposure(data){
    const hist=new Uint32Array(256);
    let total=0;
    for(let i=0;i<data.length;i+=116){
      const r=data[i],g=data[i+1],b=data[i+2],v=Math.max(r,g,b);
      if(v>32&&v-Math.min(r,g,b)<.16*v){hist[v]++;total++}
    }
    if(total<Math.max(80,.04*data.length/116))return 1;
    let tail=total*.01,q=255;
    while(q>0&&(tail-=hist[q])>0)q--;
    return q<105||q>215?1:Math.min(1.5,245/q);
  }
  function sampleImage(image) {
    const sw=image.naturalWidth||image.width,sh=image.naturalHeight||image.height;
    const c=document.createElement('canvas'),k=Math.min(1,1344/Math.max(sw,sh));
    const w=c.width=Math.max(1,Math.round(sw*k)),h=c.height=Math.max(1,Math.round(sh*k));
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0,w,h);
    const data=ctx.getImageData(0,0,w,h).data,gain=exposure(data);
    gains.set(image,gain);
    return (x,y,garment=false,paint=false)=>{
      const p=4*(Math.min(w-1,Math.floor(clamp(x)*w))+w*Math.min(h-1,Math.floor(clamp(y)*h)));
      const r=data[p]*gain,g=data[p+1]*gain,b=data[p+2]*gain;
      if(paint==='panel'){
        const hi=Math.max(r,g,b),chroma=hi-Math.min(r,g,b);
        if(chroma>=Math.max(16,.36*hi)&&hi>=31)return colour(r*2,g*2,b*2);
        return hi>=155?2:hi<90?0:1;
      }
      if(paint==='surface'){
        const hi=Math.max(r,g,b),delta=hi-Math.min(r,g,b);
        const hue=!delta?0:((hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta)+6)%6*60;
        return [hi,delta/Math.max(1,hi),hue]
      }
      if(paint){
        const hi=Math.max(r,g,b),chroma=hi-Math.min(r,g,b);
        if(hi<100&&chroma<Math.max(19,.29*hi))return 0;
        if(hi>=181&&chroma<.215*hi)return 2;
      }
      if(garment&&Math.max(r,g,b)<85)return 0;
      return colour(r,g,b);
    };
  }
  const sampleBox=(at,b)=>(u,v)=>at(b.x+(u-.5)*b.w,b.y+(v-.5)*b.h,b.label==='person');
  // Whole-body patches can split a red livery into pink highlights and
  // dark red panels. Work with circular hue and require agreement across
  // multiple rows. For neutral vehicles, distinguish grey paint from glass.
  function panelTone(at,b,old){
    const bus=b.label==='bus';
    if(!bus&&(old||!['car','truck'].includes(b.label)))return old;
    if(area(b)<.05||b.score<.65)return old;
    const rows=32,cols=40,total=rows*cols;
    let red=0,rich=0,gold=0,yellow=0,grey=0,neutral=0,redRows=0,goldRows=0,greyRows=0;
    for(let y=0;y<rows;y++){
      let r=0,o=0,g=0;
      for(let x=0;x<cols;x++){
        const [v,s,h]=at(b.x+((x+.5)/cols-.5)*b.w*.68,b.y+((y+.5)/rows*.61-.34)*b.h,false,'surface');
        if(s<.18){
          neutral++;
          if(v>94&&v<181){grey++;g++}
        }
        if(v<70||s<.34)continue;
        if(h<12||h>334){
          red++;r++;
          if(s>.6&&(h>345||h<12))rich++;
        }
        if(h>=30&&h<55&&s>.5){
          gold++;o++;
          if(h>=36)yellow++;
        }
      }
      if(r>=cols*.33)redRows++;
      if(o>=cols*.35)goldRows++;
      if(g>=cols*.60)greyRows++;
    }
    if(bus){
      if(!old&&red>total*.24&&rich>total*.045&&redRows>=6)return '红';
      // Golden yellow is easily pushed into orange under directional shade.
      // Preserve orange unless lighter yellow paint is present elsewhere.
      if(old==='橙'&&gold>=total*.19&&yellow>=gold*.08&&goldRows>=5)return '黄';
    }else if(neutral>total*.84&&grey>total*.31&&greyRows>=6)return '灰';
    return old;
  }
  function objectColour(at,b){
    const sample=sampleBox(at,b),v=bins(),paint=kinds[b.label].endsWith('车');
    // A bus may have a narrow, shaded livery stripe. Look for colour
    // extending over multiple sectors of the same horizontal strip.
    // For motorcycles test the tank, away from the open space above it.
    let secondary='';
    if(b.label==='bus'||b.label==='motorcycle'||b.label==='car'||bag(b)){
      const moto=b.label==='motorcycle',bus=b.label==='bus';
      const total=bins(),rows=24,cols=36;
      let stripe='',support=0;
      for(let y=0;y<rows;y++){
        const line=bins();
        for(let x=0;x<cols;x++){
          const u=(x+.5)/cols-.5,t=(y+.5)/rows;
          const tone=at(b.x+b.w*u*(moto?.44:.74),b.y+b.h*((moto?.29:bus?.45:.30)+t*(moto?.31:bus?.37:.46)-.5),false,'panel');
          line[tone]++;total[tone]++;
        }
        if(bus)for(let k=3;k<line.length;k++){
          if(line[k]>=cols*.44&&line[k]>support){support=line[k];stripe=palette[k]}
        }
      }
      const count=rows*cols;
      if(bag(b)&&total[0]>.58*count&&total[0]+total[1]>.88*count)return '黑';
      if(bus&&stripe&&total[palette.indexOf(stripe)]>.072*count)secondary=stripe;
      if(moto){
        const vivid=total.slice();vivid.fill(0,0,3);
        if(Math.max(...vivid)>.085*count){
          const accent=vote(vivid,.48);if(accent)return accent;
        }
      }
      if(b.label==='car'&&total[2]>.36*count&&total[2]>total[0]*1.36&&
        total[0]+total[1]+total[2]>.89*count)return '白';
    }
    // Sample central bodywork below the window line. A dark windscreen
    // or bright reflection alone is insufficient to classify the paint.
    if(b.label==='car'&&area(b)>.04){
      const sides=[bins(),bins(),bins()];
      for(let y=0;y<16;y++)for(let x=0;x<45;x++){
        const col=at(b.x+b.w*(x-22)/68,b.y+b.h*(.015+y/95),false,true);
        sides[Math.floor(x/15)][col]++;
      }
      for(const tone of [0,2]){
        if(sides.filter(side=>side[tone]>=.49*240).length>=2&&
           sides.reduce((n,side)=>n+side[tone],0)>.44*720)return palette[tone];
      }
    }
    // Downweight reflections, windows, seams, tyres and cast shadows.
    for(let j=0;j<32;j++)for(let i=0;i<48;i++){
      const x=.12+.76*(i+.5)/48,y=paint ? .30+.43*(j+.5)/32 : .16+.68*(j+.5)/32;
      const c=sample(x,y);
      v[c]+=c<3&&paint ? .38 : 1;
    }
    return vote(v,.29)||secondary;
  }
  function associate(person,gear) {
    const cover=intersection(person,gear)/area(gear);
    const dx=Math.abs(person.x-gear.x)/person.w,dy=(gear.y-person.y)/person.h;
    if(cover<.5||dx>.6||dy<-.32||dy>.34||area(gear)>area(person)*.86)return 0;
    return cover*(1-.54*dx-.40*Math.abs(dy));
  }
  function clothing(at,p,gear) {
    const sample=sampleBox(at,p),shirt=bins(),legs=bins(),sides=[bins(),bins()];
    let alternating=0;
    // Never sample the upper 34 percent of a person. Exclude carried objects
    // from the shirt vote. Independent sleeves can outvote a central obstruction.
    for(let row=0;row<28;row++){
      let last=-1,transitions=0;
      for(let col=0;col<48;col++){
        const u=.05+.9*(col+.5)/48,v=.34+.22*(row+.5)/28;
        const x=p.x+(u-.5)*p.w,y=p.y+(v-.5)*p.h;
        if(gear.some(g=>Math.abs(g.x-x)<=.5*g.w&&Math.abs(g.y-y)<=.5*g.h))continue;
        const c=sample(u,v);
        if(u>.25&&u<.75){
          shirt[c]++;
          if(c===0||c===2){
            if(last>=0&&last!==c)transitions++;
            last=c;
          }
        }
        else sides[+(u>.5)][c]++;
      }
      if(transitions>=3)alternating++;
    }
    let upper=vote(shirt,.38);
    const samples=shirt.reduce((sum,v)=>sum+v,0);
    const twoColour=!gear.length&&alternating>=6&&
      Math.min(shirt[0],shirt[2])>=.09*samples&&shirt[0]+shirt[2]>=.34*samples;
    if(gear.length){
      const a=vote(sides[0],.36),z=vote(sides[1],.36);
      if(a&&z&&a===z)upper=a;
      if(!upper&&(!a||!z))upper=a||z;
      if(!upper){
        const edge=bins();
        for(let j=0;j<26;j++)for(let i=0;i<36;i++){
          const u=.12+.76*(i+.5)/36,v=.4+.47*(j+.5)/26;
          const x=p.x+(u-.5)*p.w,y=p.y+(v-.5)*p.h;
          if(!gear.some(g=>Math.abs(g.x-x)<.48*g.w&&Math.abs(g.y-y)<.48*g.h))edge[sample(u,v)]++;
        }
        upper=vote(edge,.42);
      }
    }
    // A cropped waist or a large bag can make trousers unobservable.
    if(p.y+.5*p.h<.993&&!gear.some(g=>g.y+.5*g.h>p.y+.09*p.h)){
      for(let j=0;j<16;j++)for(let i=0;i<22;i++)
        legs[sample(.30+.4*(i+.5)/22,.515+.085*(j+.5)/16)]++;
    }
    const lower=vote(legs,.55);
    return [twoColour?'黑白双色上衣':upper&&upper+'色上衣',lower&&lower+'色裤子',...gear.map(g=>g.tag)].filter(Boolean).join(' ');
  }
  // A close-up can truncate the object and its owner at all four borders.
  // A scene classification alone never creates a full-frame object box. Require
  // a coherent central patch and estimate the box from its measured extent.
  function packRegion(at,scope,confidence){
    const side=80,cells=side*side,grid=new Uint8Array(cells),votes=bins();
    const sample=sampleBox(at,scope);
    for(let i=0;i<cells;i++){
      const x=(i%side+.5)/side,y=(Math.floor(i/side)+.5)/side;
      const c=grid[i]=sample(x,y);
      if(Math.abs(x-.5)<.26&&Math.abs(y-.5)<.19)votes[c]++;
    }
    const dominant=vote(votes,.38);
    if(!dominant)return;
    const mask=new Uint8Array(cells),tone=palette.indexOf(dominant);
    for(let y=1;y<side-1;y++)for(let x=1;x<side-1;x++){
      let c=0;
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)c+=+(grid[(y+j)*side+x+i]===tone);
      mask[y*side+x]=+(c>=4);
    }
    let best=0,bounds;
    for(let start=0;start<cells;start++){
      if(!mask[start])continue;
      const q=[start];mask[start]=0;
      let l=side,r=0,t=side,b=0,mid=0;
      for(let i=0;i<q.length;i++){
        const k=q[i],x=k%side,y=Math.floor(k/side);
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
        if(Math.abs(x-side/2)<side*.2&&Math.abs(y-side/2)<side*.2)mid++;
        for(const next of [k-side,k+side,k-1,k+1]){
          if(mask[next]){mask[next]=0;q.push(next)}
        }
      }
      if(q.length<cells*.076||q.length>cells*.74||mid<cells*.035||
         q.length<(r-l+1)*(b-t+1)*.31||q.length+mid<=best)continue;
      best=q.length+mid; bounds={l,r,t,b};
    }
    if(!bounds)return;
    const left=clamp((bounds.l-2)/side),right=clamp((bounds.r+3)/side);
    const top=clamp((bounds.t-2)/side),bottom=clamp((bounds.b+3)/side);
    return {label:'backpack',x:scope.x+((left+right)/2-.5)*scope.w,
            y:scope.y+((top+bottom)/2-.5)*scope.h,w:(right-left)*scope.w,
            h:(bottom-top)*scope.h,score:Math.min(.64,confidence*.7),region:true};
  }
  window.describeSearchPhoto=(img,detections,n,semantic,shared)=>{
    if(!Array.isArray(detections)||!img)return [];
    const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
    if(!w||!h)return [];
    const at=shared?shared.once('searchPixels',()=>sampleImage(img)):sampleImage(img),keep=[];
    const sorted=detections.map(d=>normalise(d,w,h)).filter(Boolean).sort((a,b)=>b.score-a.score);
    const packScene=Number(semantic?.backpack)>.63&&Number(n)===9;
    const corroboratedPack=b=>b.label==='backpack'&&Number(n)===9&&Number(semantic?.backpack)>.5&&
      area(b)>.025&&b.score>=.10&&sorted.some(p=>p.label==='person'&&p.score>.65&&associate(p,b)>.55);
    for(const b of sorted){
      const minScore=packScene&&b.label==='backpack'&&area(b)>.025 ? .085 : corroboratedPack(b) ? .10 :
          bag(b) ? .57 : b.label==='person' ? .34 : .32;
      if(b.score<minScore)continue;
      // A single dominant, low-slung vehicle in side view can be confused
      // with a truck. Require separate scene and geometric evidence.
      if(b.label==='truck'&&semantic?.car>.83&&area(b)>.52&&b.w*w>2.15*b.h*h)
        {b.label='car';b.reclassified=true}
      // A clipped background detection behind a dominant two-wheeler
      // has little supporting area when most of it is occluded.
      if((b.label==='bus'||b.label==='truck')&&semantic?.bicycle>.55&&
         b.score<.8&&b.y-b.h/2<.01&&keep.some(m=>m.label==='motorcycle'&&
           m.score>.85&&area(m)>.45&&intersection(m,b)>.58*area(b)))continue;
      if(keep.some(a=>{
        if(kinds[a.label]!==kinds[b.label]&&!(bag(b)&&bag(a)))return false;
        const overlap=intersection(a,b);
        const ratio=area(b)/area(a);
        // A confident, distant vehicle can be nested inside a foreground
        // vehicle's rectangle. Do not let it veto a much larger detection.
        if(kinds[b.label]==='机动车'&&ratio>2.5)return false;
        return overlap/(area(a)+area(b)-overlap)>.53||
          (overlap/Math.min(area(a),area(b))>.90&&(b.label!=='person'||ratio<.39||ratio>2.5));
      }))continue;
      keep.push(b);
      if(keep.length===250)break;
    }
    if(packScene){
      const pack=keep.find(b=>b.label==='backpack');
      const subject=keep.find(b=>b.label==='person'&&area(b)>.12);
      const closeUp=!!(subject&&area(subject)>.72&&subject.w>.78);
      if(!pack||area(pack)>.65){
        const scope=pack||subject||{x:.5,y:.5,w:1,h:1};
        const region=packRegion(at,scope,semantic.backpack);
        if(region){
          if(pack)Object.assign(pack,region);
          else keep.push(region);
        }
      }
      // A partial pack on a cropped torso provides no reliable shirt/trouser evidence.
      if(closeUp&&keep.some(b=>bag(b)&&area(b)>.28))keep.splice(keep.indexOf(subject),1);
    }
    // A backpack and a suitcase can produce competing detections on the
    // same region. Only resolve the conflict if the independent scene
    // classifier and a local backpack box corroborate one another.
    if(Number(n)===9&&semantic?.backpack>.55&&semantic.backpack>1.5*semantic.suitcase){
      for(let i=keep.length-1;i>=0;i--){
        const item=keep[i];
        if(item.label!=='suitcase'||area(item)<.12)continue;
        const pack=sorted.find(b=>b.label==='backpack'&&b.score>=.14&&
          intersection(item,b)>.69*Math.max(area(item),area(b)));
        if(!pack)continue;
        const alt=sorted.find(b=>b.label==='handbag'&&b.score>=.1&&
          intersection(item,b)>.69*Math.max(area(item),area(b)));
        if(item.score*semantic.suitcase>(pack.score+(alt?.score||0))*semantic.backpack)continue;
        if(keep.some(b=>bag(b)&&intersection(item,b)>.6*area(b)))keep.splice(i,1);
        else keep[i]={...pack,reclassified:true};
      }
    }
    const people=keep.filter(b=>b.label==='person');
    const carried=new Map(people.map(p=>[p,[]]));
    for(const b of keep){
      if(b.label==='person')continue;
      const clipped=b.x-b.w/2<.01||b.x+b.w/2>.99;
      let tone=clipped&&b.w*w<.36*b.h*h?'':panelTone(at,b,objectColour(at,b));
      // A foreground vehicle can mask most of a smaller vehicle's paint.
      // Keep the object box, but don't infer a colour from that shared area.
      if(tone&&kinds[b.label]==='机动车'){
        const hidden=keep.some(p=>p!==b&&kinds[p.label]==='机动车'&&area(p)>1.5*area(b)&&p.y>b.y&&intersection(p,b)>.48*area(b));
        if(hidden||b.score<.55||area(b)<.01&&b.score<.80)tone='';
      }
      b.tag=(tone?tone+'色':'')+names[b.label];
      if(!bag(b))continue;
      const fits=people.map(p=>[p,associate(p,b)]).filter(v=>v[1]>.38).sort((a,b)=>b[1]-a[1]);
      if(fits.length&&(!fits[1]||fits[0][1]-fits[1][1]>.15)){
        carried.get(fits[0][0]).push(b);
      }
    }
    for(const p of people){
      const cargo=carried.get(p);
      const target={x:p.x,y:p.y-.05*p.h,w:.52*p.w,h:.22*p.h};
      const hidden=people.some(q=>q!==p&&area(q)>1.5*area(p)&&q.y>p.y&&intersection(target,q)>.56*area(target));
      if(hidden||p.w*w<18||p.h*h<45||p.w*w>p.h*h*1.18||p.h<.095)p.tag=cargo.map(g=>g.tag).join(' ');
      else p.tag=clothing(at,p,cargo);
    }
    const salience=b=>Math.sqrt(area(b))*b.score;
    return keep.sort((a,b)=>salience(b)-salience(a)).map(b=>({
      x:b.x,y:b.y,w:b.w,h:b.h,kind:kinds[b.label],tag:b.tag||names[b.label],
      confidence:b.score,autoSearch:true,method:b.region?'本机场景语义与色块估位':b.reclassified?(bag(b)?'包类候选 · 局部检测与场景复核':'车辆候选 · 场景与宽高比复核'):'本机目标检测与局部估色'
    }));
  };
  window.describeSearchPhoto.exposureFor=image=>gains.get(image)||1;
})();
