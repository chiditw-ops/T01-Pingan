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
   heights.at(-1)<mid*1.9&&heights[0]>.54*mid&&
   !full.some(z=>z.h<.46*mid&&z.score>.55);
 const nearby=closeScale&&mid>=.085&&strong.length<17;
 let all=[...full],median=full.length?full.map(z=>z.h).sort((a,b)=>a-b)[Math.floor(full.length/2)]:0;
 const remote=!nearby&&(median<.089||full.length>16||n===5);
 if(remote){
   const wide=img.width/img.height>2.25;
   const scale=n===5&&!wide&&!closeScale?3:2;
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

   if(fixed)all.push(...tiles.shift());
   for(const local of tiles)all.push(...local.filter(a=>a.h<.18))
 }
 let results=[];
 for(const b of all.filter(z=>z.score>=.36).sort((u,v)=>v.score-u.score)){
  // Keep the original low threshold for distant crowds. In a near-field
  // group require stronger evidence for isolated heads outside the scale band.
  const atypical=closeScale&&(b.h<.55*mid||b.h>1.23*mid);
  if(b.score<(closeScale?(atypical?.72:.63):.36))continue;
  if(results.some(p=>detOverlap(b,p)>(n===5?.27:.31)||(Math.abs(b.x-p.x)<(n===5?.40:.35)*Math.max(b.w,p.w)&&Math.abs(b.y-p.y)<(n===5?.40:.35)*Math.max(b.h,p.h))))continue;
  results.push(b)
 }
 if(!results.length){
  const broad=await window.realDetections(img,n,shared);
  return broad.filter(o=>o.label==='person'&&o.score>=.4).map(o=>({...o,kind:'行人',confidence:o.score,tag:'人体候选'}))
 }
 return results.map(o=>({...o,kind:'行人',confidence:o.score,tag:'头部定位计数'}))
}
function traffic(list){
 const allowed={person:'行人',bicycle:'非机动车',car:'机动车',bus:'机动车',motorcycle:'机动车',truck:'机动车'};
 const seen=list.filter(d=>Object.hasOwn(allowed,d.label)&&d.score>=(d.label==='person'?.32:.28));
 const title={person:'行人',car:'轿车',bicycle:'自行车',bus:'公交车',motorcycle:'摩托车',truck:'货车'};
 const cycles=seen.filter(o=>o.label==='bicycle'||o.label==='motorcycle');
 const riders=new Set();
 for(const bike of cycles){
  const p=seen.filter(o=>o.label==='person'&&!riders.has(o)&&o.y<bike.y&&o.y+o.h*.5>bike.y-bike.h*.45&&Math.abs(o.x-bike.x)<Math.max(.45*bike.w,.48*o.w)&&o.h>bike.h*.38).sort((a,b)=>Math.abs(a.x-bike.x)-Math.abs(b.x-bike.x))[0];
  if(p)riders.add(p)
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
 let models='YOLOX-S',boxes;
 if(n===1||n===5){
  boxes=await people(img,n,sequence,shared);models=boxes[0]?.label==='person'?'YOLOX-S':'D-FINE'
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
 const tiny=(n===1||n===5)&&clean.length>6&&clean.filter(o=>o.h*img.height<22).length>clean.length*.3;
 const warn=tiny?'较多人头小于 22 像素，可能明显漏计。请换用高分辨率原片，勿仅凭此图解除预警。':'';
 return {...(n===5?{countMode:sequence?"series":"single"}:{}),boxes:clean.slice(0,1200),source:'本机自动识别 · '+models,origin:'pixel',neural:true,note:(clean.length>1200?'本图超过 1200 个候选，画面仅显示 1200 个，人数不可作精确统计。':'')+warn+(note[n]||'颜色与物品只供检索参考。'),ms:Math.round(performance.now()-start)}
}
window.runPhoto=(img,n,sequence=false)=>analyse(img,n,sequence);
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
