/* Real photos. No sidecar, time, file identity, sample lookup or user-supplied names are inputs. */
(()=>{
'use strict';
let headNet;
function headSession(){
 if(!headNet)headNet=neuralSession('crowd').catch(e=>{headNet=null;throw e});
 return headNet
}
async function headTile(img,x,y,w,h){
 const sess=await headSession(),c=document.createElement('canvas');c.width=c.height=640;
 const g=c.getContext('2d');g.drawImage(img,img.width*x,img.height*y,img.width*w,img.height*h,0,0,640,640);
 const compact=window.T01Native===true&&location.hostname==='127.0.0.1'&&location.protocol==='http:';
 const a=g.getImageData(0,0,640,640).data,N=640*640,d=compact?new Uint8Array(3*N):new Float32Array(3*N);
 if(compact){
  for(let j=0,k=0;j<N;j++,k+=4){d[j]=a[k];d[j+N]=a[k+1];d[j+2*N]=a[k+2]}
 }else{
  for(let j=0,k=0;j<N;j++,k+=4){d[j]=a[k]/255;d[j+N]=a[k+1]/255;d[j+2*N]=a[k+2]/255}
 }
 const t=new ort.Tensor(compact?'uint8':'float32',d,[1,3,640,640]);let res;
 try{
  res=await sess.run({pixel_values:t});const list=[],s=res.scores.data,b=res.boxes.data;
  for(let j=0;j<s.length;j++){
   if(s[j]<.20)continue;
   let cx=b[j*4],cy=b[j*4+1],ww=b[j*4+2],hh=b[j*4+3];
   if(!(ww>0&&hh>0&&cx>=0&&cy>=0&&cx<=1&&cy<=1))continue;
   list.push({cx,cy,ww,hh,score:s[j]})
  }
  return list
 }finally{t.dispose();res?.scores?.dispose();res?.boxes?.dispose();c.width=c.height=1}
}
async function heads(img,x=0,y=0,w=1,h=1,shared){
 // Cache only the tile-local raw result. Each task projects its own exact
 // coordinates (e.g. 1 - .57 versus .43) before confidence filtering.
 const run=()=>headTile(img,x,y,w,h);
 const raw=await (shared?shared.once('head:'+ [x,y,w,h].map(Math.fround).join(','),run):run());
 const list=[];
 for(const {cx,cy,ww,hh,score} of raw){
  if(w<1 && ((x>0&&cx<.028)||(x+w<.999&&cx>.972)))continue;
  if(h<1 && ((y>0&&cy<.028)||(y+h<.999&&cy>.972)))continue;
  list.push({label:'head',x:x+cx*w,y:y+cy*h,w:ww*w,h:hh*h,score})
 }
 return list
}
// If one model fails, drain its partner before starting the next task.
// The local server accepts at most two concurrent vision requests.
async function settled(jobs){
 const rows=await Promise.allSettled(jobs),bad=rows.find(q=>q.status==='rejected');
 if(bad)throw bad.reason;
 return rows.map(q=>q.value)
}
async function people(img,n,sequence,shared){
 const tile=(x,y,w,h)=>heads(img,x,y,w,h,shared);
 // Use the full frame to estimate head scale. Small or sparse subjects keep
 // the overlapping tile search. Avoid magnifying logos in clear near-field groups.
 // Keep a fixed detector and threshold across a same-point sequence.
 // The full view can share the first local slot pair with the first tile.
 const fixed=n===5&&sequence;
 const full=fixed?[]:await tile();
 const strong=full.filter(b=>b.score>=.74), heights=strong.map(z=>z.h).sort((a,b)=>a-b);
 const mid=heights[Math.floor(heights.length/2)]||0;
 const closeScale=strong.length>=3&&strong.length<=70&&mid>=.052&&heights[0]>=.032&&
   strong.some(b=>b.x<.45)&&strong.some(b=>b.x>.55)&&
   heights.at(-1)<mid*1.9&&heights[0]>.54*mid&&
   !full.some(z=>z.h<.46*mid&&z.score>.55);
 // A few large detections on one side leave the rest of the frame
 // unaccounted for. Keep searching even if their median height is large.
 const nearby=closeScale&&mid>=.085&&strong.length<17;
 const all=[...full],remote=!nearby;
 // A third grid would more than double the width of a low-resolution
 // tile in the network input, exaggerating fabric and traffic lights.
 const lowRes=Math.max(img.width,img.height)<1000;
 const views=new Map(full.map(z=>[z,0]));
 if(remote){
   const wide=img.width/img.height>2.25;
   const scale=n===5&&!wide&&!lowRes&&!closeScale?3:2;
   const splits=wide?3:scale,rows=wide?1:scale;
   const w=1.14/splits,h=rows===1?1:1.14/rows;
   const jobs=fixed?[()=>tile()]:[];
   // Span the full [0, 1-h] interval, including the middle band on a 3×3 grid.
   for(let r=0;r<rows;r++)for(let k=0;k<splits;k++)jobs.push(()=>tile(k*(1-w)/(splits-1),rows>1?r*(1-h)/(rows-1):0,w,h));
   if(scale===3)for(let r=0;r<2;r++)for(let k=0;k<2;k++)jobs.push(()=>tile(k*.43,r*.43,.57,.57));
   if(wide&&n===5&&!closeScale){
     const cols=Math.min(8,Math.max(4,Math.round(2*img.width/img.height))),tw=1.16/cols;
     for(let r=0;r<2;r++)for(let k=0;k<cols;k++)jobs.push(()=>tile(k*(1-tw)/(cols-1),r*.43,tw,.57));
   }
   // Refill the two local slots as each finishes, then merge in scan order.
   const tiles=new Array(jobs.length);
   let next=0,failed=false;
   async function worker(){
     try{while(!failed&&next<jobs.length){const j=next++;tiles[j]=await jobs[j]()}}
     catch(e){failed=true;throw e}
   }
   await settled(Array.from({length:window.T01Native?2:1},worker));

   if(fixed){for(const a of tiles.shift()){views.set(a,0);all.push(a)}}
   tiles.forEach((local,j)=>{for(const a of local)if(a.h<.18){views.set(a,j+1);all.push(a)}})
 }
 // Compare the original frame and overlapping crops in source coordinates.
 // A weak response from a single crop can also be a partial head at a seam.
 const supported=b=>all.some(a=>views.get(a)!==views.get(b)&&a.score>=.26&&
    Math.abs(a.x-b.x)<.40*Math.max(a.w,b.w)&&Math.abs(a.y-b.y)<.40*Math.max(a.h,b.h)&&
    Math.min(a.h,b.h)>.48*Math.max(a.h,b.h));
 const certain=all.filter(a=>a.score>=.74);
 const group=certain.length>=8&&certain.length>all.filter(a=>a.score>=.36).length*.65;
 let results=[];
 for(const b of all.filter(z=>z.score>=.36).sort((u,v)=>v.score-u.score)){
  // Keep the original low threshold for distant crowds. In a near-field
  // group require stronger evidence for isolated heads outside the scale band.
  const atypical=closeScale&&(b.h<.55*mid||b.h>1.23*mid);
  if(b.score<(closeScale?(atypical?.72:.63):.36))continue;
  if(b.score<.6){
   const ratio=b.w*img.width/(b.h*img.height);
   const distorted=ratio<.45||ratio>1.55;
   // Uniform groups often have multiple weak detections on text or badges.
   if(group&&b.score<.52)continue;
   const floor=(lowRes||group) ? .55 : distorted ? .5 : b.h>.05 ? .46 : .36;
   if(b.score<floor&&!supported(b))continue;
  }
  if(results.some(p=>detOverlap(b,p)>(n===5?.27:.31)||(Math.abs(b.x-p.x)<(n===5?.40:.35)*Math.max(b.w,p.w)&&Math.abs(b.y-p.y)<(n===5?.40:.35)*Math.max(b.h,p.h))))continue;
  results.push(b)
 }
 // In dense, multi-tile images, hats and shoulders can get a second,
 // smaller proposal. Do not suppress strong adjacent heads or sparse groups.
 if(results.length>=60){
  const sorted=results.map(o=>o.h).sort((a,b)=>a-b);
  const median=sorted[Math.floor(sorted.length/2)];
  const regular=sorted[Math.floor(sorted.length*.8)]<1.55*sorted[Math.floor(sorted.length*.2)];
  const refined=[];
  const dist=(p,q)=>Math.hypot((p.x-q.x)*img.width,(p.y-q.y)*img.height);
  for(const b of results){
   if(regular&&b.score<.50&&refined.some(p=>p.score>b.score+.12&&dist(b,p)<.68*Math.max(p.h,b.h)*img.height))continue;
   refined.push(b)
  }
  results=refined
 }
 // Isolated weak responses on reflectors, luggage and headrests recur
 // across multiple overlapping head tiles. Check independent body support.
 // The object pass is reused by the density gate and other batch tasks.
 let broad;
 if(results.length&&results.length<=4&&results.every(b=>b.score<.55)){
  broad=await window.realDetections(img,n,shared);
  results=results.filter(b=>broad.some(p=>{
   if(p.label==='person'&&p.score>=.22){
    return Math.abs(b.x-p.x)<.65*p.w+.25*b.w&&b.y>=p.y-.6*p.h-.5*b.h&&b.y<=p.y+.12*p.h
   }
   if(['motorcycle','bicycle'].includes(p.label)&&p.score>=.42&&b.score>.4){
    return Math.abs(b.x-p.x)<.62*p.w&&b.y<p.y&&b.y>p.y-1.3*p.h
   }
   return false
  }))
 }
 if(!results.length){
  broad=broad||await window.realDetections(img,n,shared);
  return broad.filter(o=>o.label==='person'&&o.score>=.4).map(o=>({...o,kind:'行人',confidence:o.score,tag:'人体候选'}))
 }
 return results.map(o=>({...o,kind:'行人',confidence:o.score,tag:'头部定位计数'}))
}
function traffic(list){
 const allowed={person:'行人',bicycle:'非机动车',car:'机动车',bus:'机动车',motorcycle:'机动车',truck:'机动车'};
 const seen=list.filter(d=>Object.hasOwn(allowed,d.label)&&d.score>=(d.label==='person'?.32:.28));
 const title={person:'行人',car:'轿车',bicycle:'自行车',bus:'公交车',motorcycle:'摩托车',truck:'货车'};
 const cycles=seen.filter(o=>o.label==='bicycle'||o.label==='motorcycle');
 const persons=seen.filter(o=>o.label==='person'),riders=new Set();
 // Use the seat/lower-body overlap rather than detection order. Never turn
 // weak fragments into additional vehicles or add people to a count.
 const edges=[];
 for(const bike of cycles)for(const p of persons){
   const dy=(bike.y-p.y)/p.h,dx=Math.abs(bike.x-p.x)/Math.max(bike.w,p.w);
   const gap=(bike.y-.5*bike.h-p.y-.5*p.h)/p.h;
   if(dy<=0||dy>1.18||dx>.5||gap>.04||bike.h>2.65*p.h)continue;
   edges.push({bike,p,cost:dx+Math.abs(dy-.4)*.35+.1*(1-p.score)});
 }
 const taken=new Set();
 for(const {bike,p} of edges.sort((a,b)=>a.cost-b.cost)){
   if(taken.has(bike)||riders.has(p))continue;
   taken.add(bike);riders.add(p);
 }
 // In a dense stream a torso above a partly hidden two-wheeler does
 // not independently establish a pedestrian. Require aligned local
 // support from a wheel candidate and surrounding confirmed cycles.
 if(cycles.length>=4&&riders.size>=persons.length*.5){
   const supports=list.filter(b=>['motorcycle','bicycle'].includes(b.label)&&b.score>=.05);
   for(const p of persons){
     if(riders.has(p))continue;
     const local=cycles.filter(b=>b.y>p.y&&b.y-p.y<2.2*p.h&&
       Math.abs(b.x-p.x)<Math.max(b.w,p.w)*1.45);
     const aligned=supports.some(b=>{
       const delta=(b.y-p.y)/p.h;
       return delta>.06&&delta<1.8&&b.h>.38*p.h&&b.h<2.8*p.h&&
         Math.abs(b.x-p.x)<.53*Math.max(b.w,p.w)&&
         b.y-.5*b.h<p.y+.86*p.h;
     });
     const cropped=p.x-p.w*.5<.006||p.x+p.w*.5>.994;
     const occluded=local.some(b=>b.y-b.h*.5<p.y+p.h*.62&&
       Math.abs(b.x-p.x)<.75*Math.max(b.w,p.w));
     if((aligned&&local.length>=1)||(local.length>=2&&occluded&&p.score<.72)||
       (cropped&&local.length&&p.y+p.h*.5>.98&&supports.some(b=>
         b.y>p.y&&b.y-p.y<p.h*.4&&Math.abs(b.x-p.x)<p.w*.7&&b.h>.55*p.h)))riders.add(p);
   }
   // Small partial boxes inside an already associated torso cannot
   // independently substantiate a pedestrian in a packed queue.
   const associated=[...riders];
   for(const p of persons){
     if(!riders.has(p)&&associated.some(q=>p.h<q.h*.6&&p.w<q.w*.67&&
       Math.abs(p.x-q.x)+.4*p.w<=.5*q.w&&Math.abs(p.y-q.y)+.4*p.h<=.5*q.h))
       riders.add(p);
   }
 }
 return seen.filter(o=>!riders.has(o)).map(o=>({...o,kind:allowed[o.label],tag:title[o.label],confidence:o.score}))
}
function publicBox(o){
 let l=Math.max(0,o.x-o.w/2),r=Math.min(1,o.x+o.w/2),t=Math.max(0,o.y-o.h/2),b=Math.min(1,o.y+o.h/2);
 if(!(l<r&&t<b&&Number.isFinite(o.confidence)))return null;
 return {...o,x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t,confidence:Math.min(1,Math.max(0,o.confidence))}
}
async function analyse(img,n,sequence,shared){
 const start=performance.now();
 let models='YOLOX-S',boxes,density=null;
 if(n===1||n===5){
  boxes=await people(img,n,sequence,shared);models=boxes[0]?.label==='person'?'YOLOX-S':'D-FINE';
  const tiny=boxes.filter(o=>o.h*img.height<24).length;
  const crowded=boxes.length>=60||boxes.length>=24&&tiny>=.30*boxes.length;
  // Retain the overlapping 2x2 tiles, and add a higher-resolution pass only
  // when the original contains sufficient detail. Re-run NMS on the union.
  if(n===1&&crowded&&Math.max(img.width,img.height)>=1000&&img.width/img.height<=2.25){
    boxes=await people(img,5,true,shared);
    models+=' · 精细分区';
  }
  if((boxes.length<120||tiny>=12)&&Math.min(img.width,img.height)>=250 && window.scanDenseRiders){
   density=await window.scanDenseRiders(img,boxes,shared);
   if(density){
    models+=' + DM-Count';
    // With independent crowd evidence, reject only isolated weak specks and
    // outsized motion streaks far above the typical head scale.
    if(boxes.length>=30){
     const hh=boxes.map(o=>o.h).sort((a,b)=>a-b),mid=hh[Math.floor(hh.length/2)];
     boxes=boxes.filter(b=>{
      if(b.score<.65&&b.h>4*mid&&b.w*img.width>1.35*b.h*img.height)return false;
      return b.score>=.45||boxes.some(p=>p!==b&&Math.hypot((p.x-b.x)*img.width,(p.y-b.y)*img.height)<4*Math.max(mid,b.h)*img.height)
     })
    }
    try{
     const refined=await window.denseHeadPoints(img,boxes,density,shared);
     if(refined.length>boxes.length)models+=' + PET';
     boxes=refined
    }catch(error){
     shared?.check();
     models+=' · 远景点定位不可用';
     density={...density,pointFailure:true}
    }
   }
  }
 }else{
  // Two distinct sessions, both restricted to the authenticated loopback process.
  // WASM and other projects retain their original memory budget and ordering.
  const parallel=window.T01Native===true&&[3,4,6,8,9].includes(n);
  const [detections,sem]=parallel?await settled([window.realDetections(img,n,shared),window.scenePhoto(img,n,shared)]):
    [await window.realDetections(img,n,shared),[3,4,6,8,9].includes(n)?await window.scenePhoto(img,n,shared):null];
  shared?.check();
  if(sem)models+=' + CLIP';
  if(n===2)boxes=traffic(detections);
  else if(n===3||n===4){boxes=await window.actionPhoto(img,detections,n,sem);models+=' · 姿态分析'}
  else if(n===6||n===8)boxes=await window.objectPhoto(img,detections,n,sem);
  else if(n===7||n===9)boxes=await window.describeSearchPhoto(img,detections,n,sem,shared);
 }
 if(!Array.isArray(boxes))throw Error('识别器未正确返回结果，请检查模型文件。');
 const clean=boxes.map(publicBox).filter(Boolean);
 const note={1:'头部候选用于统计人数，远处小目标与相互遮挡可能造成漏计。面积和区域请按现场校准。',2:'摩托车计入机动车，骑行者不重复计入行人。密集遮挡和电助力车型可发生误判。',3:'卧姿只作为候选。需要同点位连续画面核对时长。',4:'按同点位相邻图和姿态核对动作。体育活动可能出现近似接触。',5:sequence?'同点位连续计数，已固定检测尺度。请使用相同视角的连续照片。':'本图为单图计数。追加同点位照片后会统一尺度重新计数。',6:'刀形候选只提示可见物品，不判断法律属性或使用意图。分值用于候选排序。',8:'仅开启所选点位及时段后显示提示。请核实纸箱大小和持续时间。'};
 const tiny=(n===1||n===5)&&clean.length>6&&clean.filter(o=>o.method!=='PET'&&o.h*img.height<22).length>clean.length*.3;
 const warn=tiny?'较多人头小于 22 像素，可能明显漏计。请换用高分辨率原片，勿仅凭此图解除预警。':'';
 return {...(density?{density}:{}),...(n===5?{countMode:sequence?"series":"single"}:{}),boxes:clean.slice(0,1200),source:'本机自动识别 · '+models,origin:'pixel',neural:true,note:(clean.length>1200?'本图超过 1200 个候选，画面仅显示 1200 个，人数不可作精确统计。':'')+warn+(density?.pointFailure?'远景点定位失败，保留原有头部定位与密度估计。':'')+(density?'远处头部或头盔像素很少，重叠人员可能漏计，灯光也可能被误计。请用更清晰的同机位原图核实。':note[n]||'颜色与物品只供检索参考。'),ms:Math.round(performance.now()-start)}
}
window.runPhoto=(img,n,sequence=false)=>{
 if(n!==1&&n!==5)return analyse(img,n,sequence);
 const tiles=new Map();
 return analyse(img,n,sequence,{check(){},once(id,compute){
   if(!tiles.has(id))tiles.set(id,compute());
   return tiles.get(id)
 }}).finally(()=>tiles.clear());
};
// Per-call only. Never share a feature or an error across images or users.
// Each specialist keeps its own filters, confidence cutoffs and output boxes.
window.patrolDetect=async(img,ids,{sequence=false,signal,onProgress}={})=>{
 const order=[...new Set(Array.from(ids,Number))],cache=new Map(),result={};
 function check(){
  if(signal?.aborted)throw new DOMException('已取消本次识别','AbortError')
 }
 const shared={check,once(key,compute){
  check();
  if(!cache.has(key))cache.set(key,compute());
  return cache.get(key)
 }};
 let done=0;
 try{
  check();
  for(const n of order){
   const start=performance.now();
   try{
    if(![1,2,3,4,5,6,7,9].includes(n))throw Error(n===8?'请进入遮面与包裹，按授权点位和时段单独启用。':'未配置此检测项目。');
    result[n]=await analyse(img,n,sequence===true,shared);
   }catch(e){
    check();
    result[n]={error:e?.message||'本机识别失败，请重试。',ms:Math.round(performance.now()-start)}
   }
   check();
   done++;
   onProgress?.(n,done,order.length);
   check();
  }
  return result
 }finally{cache.clear()}
};
window.heads4=heads;
})();
