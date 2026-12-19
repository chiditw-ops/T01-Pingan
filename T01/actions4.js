/* #03 / #04. Inputs: decoded photographs, object candidates and local scene
 * scores. Scene classes are relative evidence only. Scores shown on person
 * boxes originate from the detector. No severity or intent is inferred.
 */
(()=>{
'use strict';
const min=Math.min,max=Math.max,abs=Math.abs,clamp=v=>min(1,max(0,v));
// One canvas can feed both tasks. Their temporal evidence remains independent.
const fallFrames=new WeakMap(), contactFrames=new WeakMap(), pixels=new WeakMap();
const size=192,cv=document.createElement('canvas');
cv.width=cv.height=size;
const g=cv.getContext('2d',{alpha:false,willReadFrequently:true});
let loading;
function poseModel(){
 if(!loading)loading=(window.neuralSession?window.neuralSession('pose'):
  window.neuralWeights('pose').then(data=>ort.InferenceSession.create(data,{executionProviders:['wasm'],graphOptimizationLevel:'all'})))
  .catch(e=>{loading=null;throw e});
 return loading;
}
const area=b=>b.w*b.h;
const intersection=(a,b)=>max(0,min(a.w,b.w,(a.w+b.w)/2-abs(a.x-b.x)))*max(0,min(a.h,b.h,(a.h+b.h)/2-abs(a.y-b.y)));
function iou(a,b){const d=intersection(a,b);return d/(area(a)+area(b)-d||1)}
const distances=(a,b,im)=>Math.hypot((a.x-b.x)*im.width,(a.y-b.y)*im.height);
function personBoxes(items,im){
 return items.filter(a=>a.label==='person'&&a.score>=.19&&a.w*im.width>=6&&a.h*im.height>=7&&
    [a.x,a.y,a.w,a.h,a.score].every(Number.isFinite)).map(a=>({...a,aspect:a.w*im.width/(a.h*im.height)}));
}
function select(candidates,limit=120){
 const r=[];
 for(const b of candidates){
  if(r.some(u=>iou(b,u)>.5))continue;
  r.push(b);if(r.length>=limit)break;
 }
 return r;
}
function human(d,kind='行人',tag='人体候选'){
 return {kind,tag,x:d.x,y:d.y,w:d.w,h:d.h,confidence:clamp(d.score),method:'人体检测与姿态核对'};
}
// Body joints are transient. Do not decode the five facial keypoints or
// persist any skeletal descriptors. Preserve aspect ratio under crop/rotation.
async function body(im,b,turn=0){
 const session=await poseModel(),side=1.08*max(b.w*im.width,b.h*im.height),S=size;
 g.setTransform(1,0,0,1,0,0);g.fillStyle='black';g.fillRect(0,0,S,S);
 g.save();g.translate(S/2,S/2);g.rotate(turn*Math.PI/2);g.scale(S/side,S/side);
 // Prevent a larger neighbour outside the person window from attracting
 // the single-pose decoder when the window is wide and short.
 g.beginPath();g.rect(-.55*b.w*im.width,-.55*b.h*im.height,1.10*b.w*im.width,1.10*b.h*im.height);g.clip();
 g.drawImage(im,-b.x*im.width,-b.y*im.height);
 g.restore();
 const rgb=g.getImageData(0,0,S,S).data,arr=new Int32Array(S*S*3);
 for(let j=0,i=0;i<rgb.length;i+=4){arr[j++]=rgb[i];arr[j++]=rgb[i+1];arr[j++]=rgb[i+2]}
 const tensor=new ort.Tensor('int32',arr,[1,S,S,3]);
 let output;
 try{
  output=(await session.run({input:tensor})).output_0;
  const data=output?.data;
  if(!data||data.length!==51)throw Error('人体姿态模型输出格式异常');
  const pts={};
  for(let k=5;k<=16;k++){
   const px=(data[3*k+1]-.5)*side,py=(data[3*k]-.5)*side,q=data[3*k+2];
   const x=b.x+(turn===2?-px:turn?turn*py:px)/im.width;
   const y=b.y+(turn===2?-py:turn?-turn*px:py)/im.height;
   if(q>=.19 && x>=0 && x<=1 && y>=0 && y<=1 &&
      abs(x-b.x)<.66*b.w&&abs(y-b.y)<.66*b.h)pts[k]={x,y,q};
  }
  return pts
 }finally{tensor.dispose?.();output?.dispose?.()}
}
function joint(pts,i){
 const a=pts[i],b=pts[i+1];
 return a&&b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,q:(a.q+b.q)/2}:a||b
}
function axis(im,b,pts){
 const top=joint(pts,5),hip=joint(pts,11),knee=joint(pts,13),foot=joint(pts,15);
 if(!top||!hip)return {};
 const h=abs(top.y-hip.y)*im.height,w=abs(top.x-hip.x)*im.width;
 const length=Math.hypot(w,h);
 if(length<.115*max(b.w*im.width,b.h*im.height))return {};
 const low=knee||foot,parallel=low&&abs(top.x-low.x)*im.width>1.05*abs(top.y-low.y)*im.height;
 const support=low&&abs(low.x-top.x)>=.23*b.w;
 // A bent torso can be horizontal while both legs are fully supporting
 // the subject. Require two complete, load-bearing chains and similar
 // foot heights. A single visible leg or foreshortening is inconclusive.
 const planted=[0,1].every(side=>{
  const a=pts[11+side],k=pts[13+side],f=pts[15+side];
  return a&&k&&f&&min(a.q,k.q,f.q)>.3&&k.y-a.y>.16*b.h&&f.y-k.y>.15*b.h&&
   f.y-a.y>.44*b.h&&abs(f.x-k.x)*im.width<(f.y-k.y)*im.height;
 })&&abs(pts[15].y-pts[16].y)<.17*b.h&&abs(pts[15].x-pts[16].x)>.12*b.w;
 return {planted,level:w>h*1.08&&(support||parallel||w>1.8*h),upright:h>1.45*w&&hip.y>top.y,
  extended:!!low&&abs(top.x-low.x)>.35*b.w&&parallel,quality:min(top.q,hip.q)}
}
// In a low-angle view a foreshortened body can be hidden behind the
// detection of a bent helper. Search the near plane in the opposite vertical
// orientation, then project the measured torso back to the original image.
// No position is copied or interpolated from another time.
async function nearPlane(im,helpers){
 const W=im.width,H=im.height,rev=document.createElement('canvas');
 rev.width=W;rev.height=H;
 try{
  const ct=rev.getContext('2d',{alpha:false});
  ct.translate(W,H);ct.rotate(Math.PI);ct.drawImage(im,0,0);
  const sw=min(W,H*1.1),tile={sx:(W-sw)/2,sy:0,sw,sh:.70*H};
  const raw=personBoxes(await window.yoloPass(rev,tile),im);
  const candidates=raw.filter(b=>b.aspect>=.65&&b.aspect<1.7&&b.h*H>60&&b.y<b.h*.78)
    .map(b=>({...b,x:1-b.x,y:1-b.y}))
    .filter(b=>helpers.some(p=>p.y<b.y&&intersection(p,b)<.35*area(b)&&
        abs(p.x-b.x)*W<1.5*p.h*H&&p.h>.9*b.h)&&
       !helpers.some(p=>intersection(p,b)>.56*area(b)))
    .sort((a,b)=>b.score-a.score).slice(0,2);
  for(const b of candidates){
   let pts=await body(im,b,2),confirmed=false;
   if(![5,6,11,12].every(k=>pts[k])){
    // A clipped limb may sit just outside the first crop. Require another
    // detection before retrying on a slightly wider, independent window.
    if(b.y+b.h/2<.97||(!pts[11]&&!pts[12]))continue;
    const check=await window.yoloPass(rev,{...tile,flip:true});
    const other=check.find(a=>a.label==='person'&&a.score>=.45&&iou(a,{...b,x:1-b.x,y:1-b.y})>.56);
    if(!other)continue;
    confirmed=true;
    const alt=await body(im,{x:1-other.x,y:1-other.y,w:other.w*1.1,h:other.h*1.1},2);
    const edgeFoot=[13,14,15,16].some(k=>pts[k]?.q>=.22&&pts[k].y<min(pts[11]?.y??1,pts[12]?.y??1)-.24*b.h);
    const consistent=[5,6].every(k=>pts[k]?.q>.25&&alt[k]?.q>.25&&
      abs(alt[k].y-pts[k].y)<.1*b.h&&abs(alt[k].x-pts[k].x)<.1*b.w);
    const chain=[0,1].some(j=>pts[5+j]&&pts[11+j]&&
      pts[5+j].y-pts[11+j].y>.32*b.h&&abs(pts[5+j].x-pts[11+j].x)<.24*b.w);
    if(edgeFoot&&consistent&&chain&&abs(pts[5].x-pts[6].x)>.25*b.w)return b;
    pts=alt;
   }
   // Both shoulder / hip chains must point towards the lens with a
   // correct vertical span. Camera-edge occlusion weakens shoulder scores.
   if(![5,6,11,12].every(k=>pts[k]&&pts[k].q>=(k<=6 ? .26 : .19))||
      ![0,1].every(j=>pts[5+j].y-pts[11+j].y>.26*b.h))continue;
   const top=joint(pts,5),hip=joint(pts,11);
   if(abs(top.x-hip.x)*W>(top.y-hip.y)*H||abs(pts[5].x-pts[6].x)<.23*b.w||
      top.y<b.y+.12*b.h||abs(pts[5].y-pts[6].y)>.24*b.h)continue;
   if(!confirmed&&(b.score<.4||top.q<.4||hip.q<.23)){
    const check=await window.yoloPass(rev,{...tile,flip:true});
    if(!check.some(a=>a.label==='person'&&a.score>=.45&&iou(a,{...b,x:1-b.x,y:1-b.y})>.56))continue;
   }
   return b;
  }
  return null
 }finally{rev.width=rev.height=1}
}
// A helper kneeling beside a casualty can attract every joint in the
// combined detection. Probe the ground below the helper's torso. Accept
// only a new torso displaced sideways, with a separate extended leg.
async function belowHelper(im,{b,helper}){
 const W=im.width,H=im.height,sw=min(W,2*b.w*W),sh=b.h*H;
 const sx=max(0,min(W-sw,b.x*W-sw/2)),sy=min(H-sh,b.y*H);
 const group=personBoxes(await window.yoloPass(im,{sx,sy,sw,sh,rotate:true}),im);
 for(const d of group.filter(q=>q.score>=.6&&q.aspect>=1.6&&
    intersection(q,b)>.65*area(q)&&q.y>b.y+.15*b.h).slice(0,2)){
  const pts=await body(im,d),line=axis(im,d,pts);
  if(!line.level||line.planted||line.quality<.32||![5,6,11,12].every(k=>pts[k]))continue;
  const shoulder=joint(pts,5),hip=joint(pts,11),dir=Math.sign(b.x-helper.x);
  if((hip.x-helper.x)*dir<.3*b.w||shoulder.y<helper.y+.25*b.h)continue;
  const limb=[0,1].some(j=>{
   const k=pts[13+j],f=pts[15+j];
   return k&&f&&min(k.q,f.q)>.3&&(k.x-hip.x)*dir>0&&
    (f.x-k.x)*dir>0&&(f.x-shoulder.x)*dir>.35*d.w;
  });
  if(limb)return d;
 }
}
// A first-aid scene may show a person on the ground instead of a transfer.
// Keep the transfer veto for elevated silhouettes and for a person bracketed
// by upright helpers with feet below the body. Require measured agreement
// on the same lower foreground torso in a second pose view.
async function groundedPose(im,b,pts,line,people){
 if(!line.level||line.planted||b.score<.35||b.y<.6||b.y+b.h/2<.9)return false;
 const carriers=people.filter(p=>!p.rotated&&p.aspect<.8&&p.score>.5&&
  p.h>b.h&&p.y<b.y&&p.y+p.h/2>b.y+b.h/2+.05*p.h&&abs(p.x-b.x)<.85*b.w);
 if(carriers.some(p=>p.x<b.x)&&carriers.some(p=>p.x>b.x))return false;
 const paired=b.score>=.6&&people.some(p=>!!p.rotated!==!!b.rotated&&p.score>=.6&&iou(p,b)>.65);
 const complete=[5,6,11,12].every(k=>pts[k]?.q>=.3);
 if(!(paired&&line.extended&&line.quality>=.22)&&!(complete&&line.quality>=.35))return false;
 const zoom=b.rotated?b:{...b,w:b.w*1.2,h:b.h*1.2};
 const other=await body(im,zoom,b.rotated?-1:0),alt=axis(im,b,other);
 if(!alt.level||alt.planted||alt.quality<.25)return false;
 const a=joint(pts,5),h=joint(pts,11),a2=joint(other,5),h2=joint(other,11);
 if((a.x-h.x)*(a2.x-h2.x)<=0||abs(a.x-a2.x)>.3*b.w||abs(h.x-h2.x)>.3*b.w)return false;
 if(paired&&line.extended&&alt.extended)return true;
 if(!complete||alt.quality<.35)return false;
 if(line.extended&&alt.extended&&line.quality>=.45)return true;
 // Close-ups may crop the legs out. Both shoulder-to-hip chains must
 // still span the frame horizontally and agree after a quarter turn.
 return b.rotated&&[0,1].every(j=>{
  const t=pts[5+j],u=pts[11+j],v=other[5+j],w=other[11+j];
  return v&&w&&min(v.q,w.q)>.3&&(t.x-u.x)*(v.x-w.x)>0&&
   min(abs(t.x-u.x),abs(v.x-w.x))>.35*b.w&&max(abs(t.y-u.y),abs(v.y-w.y))<.2*b.h;
 });
}
async function prone(im,people,s,weak=[]){
 const strongRest=s.yoga>.56&&s.yoga>2.5*s.fall;
 const carried=s.stretcher>.2&&s.stretcher>2.4*s.fall;
 const still=s.sitting>.53&&s.sitting>2.5*s.fall;
 const concern=s.fall>.23&&s.fall*2>max(s.stretcher,s.sitting,s.yoga,s.standing);
 // Reuse the scene embedding. In contact sport the detector often joins
 // two upright opponents into a wide silhouette, even in both rotations.
 const sport=s.contact?.sport||0,athletic=sport>.59&&sport>2.2*(s.contact?.fight||0);
 const upright=people.filter(d=>!d.rotated&&d.score>=.27).sort((a,b)=>b.score-a.score);
 const broad=people.filter(d=>d.aspect>=.94&&d.w*im.width>=30&&d.h*im.height>=12&&d.score>=.23);
 // A crouching helper and a prone person may have overlapping projected
 // bounds. In an emergency-like scene, test rotated hypotheses first.
 const ranked=b=>b.score+.16*min(3,b.aspect)+(b.rotated?(concern ? .50 : .07):0);
 const possibilities=select(broad.sort((a,b)=>ranked(b)-ranked(a)),3);
 const hits=[],recumbent=[],recheck=[];
 let combined;
 const memory={normal:strongRest||carried||still,mode:3,support:[],extended:[],carried};
 // A transfer is a scene cue, never a box or a substitute for measured posture.
 // Look for two distinct upright people at comparable scale in the same area.
 if(carried){
  const nearby=select(upright.filter(p=>p.score>.44&&p.aspect<.85&&p.h*im.height>=45));
  const together=nearby.some((p,i)=>nearby.slice(i+1).some(q=>{
   const h=min(p.h,q.h),gap=abs(p.x-q.x)*im.width/im.height;
   return max(p.h,q.h)<1.8*h&&abs(p.y-q.y)<.55*h&&gap>.32*h&&gap<1.65*h;
  }));
  if(together)memory.transfer=s.stretcher;
 }
 fallFrames.set(im,memory);
 for(const b of possibilities){
  // A horizontal silhouette can also be a group, a seated subject or a
  // transfer. Require both support and pose if contrary evidence is strong.
  const overlaps=upright.filter(o=>o.aspect<.86&&o.score>=.39&&intersection(o,b)>.65*area(o));
  // Small bystanders in the background can project into a foreground
  // subject. Keep the group veto unless both detector orientations agree
  // and the foreground pose has a reliable shoulder-to-leg axis.
  const crowded=overlaps.length>1&&!concern;
  if(crowded&&(b.score<.65||overlaps.some(p=>p.h>.65*b.h)||
      !broad.some(p=>!!p.rotated!==!!b.rotated&&p.score>=.6&&iou(p,b)>.65)))continue;
  const lower=carried&&!athletic&&!strongRest&&b.y>=.6&&b.y+b.h/2>=.9&&b.score>=.35;
  if(!lower&&carried&&b.aspect<1.55&&!concern&&(s.stretcher>.7||b.aspect<1.15||b.score<.45))continue;
  let joints=await body(im,b),line=axis(im,b,joints);
  if(crowded&&!(line.level&&line.extended&&line.quality>=.35))continue;
  if(line.planted&&!line.extended){
   hits.push(human(b,'行人','双腿支撑 · 低姿态待核'));
   continue;
  }
  if(!line.level&&(!line.upright||b.aspect>1.5||concern)&&b.rotated&&!carried&&!strongRest){
   const alt=axis(im,b,await body(im,b,-1));
   if(alt.level&&(!line.upright||alt.quality>line.quality))line=alt;
  }
  // Perspective can project a straight body diagonally. Require two
  // continuous shoulder-hip-knee-ankle chains, with no seated knee bend.
  const diagonal=!line.level&&!line.upright&&!line.planted&&!athletic&&concern&&
    b.rotated&&b.score>=.6&&b.aspect>=1.1&&[0,1].every(j=>{
      const pts=[5,11,13,15].map(k=>joints[k+j]);
      if(!pts.every(p=>p&&p.q>.35))return false;
      const dx=(pts[3].x-pts[0].x)*im.width,dy=(pts[3].y-pts[0].y)*im.height;
      const len=Math.hypot(dx,dy);
      if(abs(dx)<.45*b.w*im.width||abs(dx)<.8*abs(dy))return false;
      return pts.slice(1).every((p,i)=>{
       const x=(p.x-pts[i].x)*im.width,y=(p.y-pts[i].y)*im.height;
       return Math.hypot(x,y)>.1*len&&x*dx+y*dy>.85*len*Math.hypot(x,y);
      });
    });
  const grounded=lower&&await groundedPose(im,b,joints,line,people);
  const transverse=grounded||diagonal||line.level&&(line.extended||b.aspect>1.18||concern);
  if(athletic&&!(transverse&&line.quality>=.25&&(line.extended||b.aspect>1.85))){
   if(!b.rotated)hits.push(human(b,'行人','运动情境 · 缺少独立卧姿证据'));
   continue;
  }
  // A partly occluded or curled subject may have a long shoulder-to-leg
  // projection, while the short shoulder-to-hip segment is inconclusive.
  if(!transverse&&!memory.normal&&!athletic&&!b.rotated&&b.score>=.45&&
     !line.upright&&line.extended&&line.quality>=.3&&b.aspect>=1.2&&b.w<.35)recheck.push(b);
  if(!combined&&concern&&!memory.normal&&!athletic&&!b.rotated&&line.upright&&
     line.quality>.35&&b.score>=.6&&b.aspect>1&&b.h*im.height>=90){
   const helper=joint(joints,5),hip=joint(joints,11);
   if(abs(helper.x-b.x)>.18*b.w&&abs(hip.x-b.x)>.18*b.w&&
      (helper.x-b.x)*(hip.x-b.x)>0&&helper.y<b.y-.12*b.h)combined={b,helper};
  }
  const supported=b.rotated&&b.aspect>1.55&&b.score>=.48||b.aspect>1.85&&b.score>=.52||
    b.edgeCheck&&b.aspect>2.3&&b.score>=.30&&!line.upright;
  const occluded=concern&&b.aspect>=1.3&&b.rotated&&b.score>.34;
  const resting=strongRest||carried&&!grounded||still&&!transverse;
  const cushion=line.upright&&b.aspect<2.1&&!occluded;
  // A broad box alone commonly covers a crouching torso and bent legs.
  // Keep ambiguous genuine detections available for temporal comparison.
  const flexed=line.upright&&!line.extended&&b.aspect<2.6&&!concern;
  const alertable=!resting&&!cushion&&!flexed&&(transverse||supported||occluded);
  if(!alertable&&!memory.normal&&!line.upright&&b.aspect>=1.12&&b.score>=.25&&
     (line.level||b.rotated||concern))memory.support.push(b);
  if(!alertable&&!(transverse||supported||occluded))continue;
  let tag=alertable?(transverse?'横卧姿态 · 待核持续时长':'横向轮廓 · 姿态待核'):
   strongRest?'躺卧休息情境 · 需核对':carried?'可能处于转运中':'低姿态 · 需核对';
  const row=human(b,alertable?'倒地':'行人',tag);
  if(alertable&&grounded){
   row.tag='前景卧姿复核 · 待核持续时长';row.measuredAxis=true;
   delete memory.transfer;
  }
  if(alertable&&diagonal)row.tag='斜向卧姿 · 待核持续时长';
  if(carried&&s.stretcher<.7&&!strongRest&&!athletic&&s.fall>.1&&
     transverse&&line.extended&&line.quality>=.28&&b.score>=.45)recumbent.push(row);
  if(alertable&&transverse&&line.quality>=.22&&concern)row.measuredAxis=true;
  if(b.edgeCheck)row.tag='边缘局部复检 · '+row.tag;
  if(strongRest&&!carried&&!still&&(transverse||supported&&!line.upright)&&b.score>.45){
   row.restPose=true;
   row.stretched=b.aspect>=1.85&&b.score>=.55&&!line.upright;
   // Preserve only geometry of a reliable shoulder-to-leg axis. The
   // orientation can already be visible while a falling body is curled.
   if(line.level&&line.extended&&line.quality>=.25&&b.score>=.55)memory.extended.push(b);
  }
  hits.push(row);
 }
 // A single carried person is compatible with a transfer. Multiple separate
 // shoulder-to-leg axes at different heights warrant a posture review even
 // if an ambiguous scene classifier suggests a stretcher.
 if(recumbent.some((p,i)=>recumbent.slice(i+1).some(q=>
    intersection(p,q)<.1*min(area(p),area(q))&&abs(p.y-q.y)>.45*(p.h+q.h)))){
  for(const p of recumbent)Object.assign(p,{kind:'倒地',tag:'多人卧姿 · 待核持续时长',measuredAxis:true});
  delete memory.transfer;
 }
 if(recheck.length&&!hits.some(h=>h.kind==='倒地')&&typeof window.yoloPass==='function'){
  const b=recheck[0],sw=min(im.width,2*b.w*im.width),sh=min(im.height,2*b.h*im.height);
  const sx=max(0,min(im.width-sw,b.x*im.width-sw/2)),sy=max(0,min(im.height-sh,b.y*im.height-sh/2));
  const local=personBoxes(await window.yoloPass(im,{sx,sy,sw,sh}),im)
    .find(d=>d.score>=.55&&d.aspect>=1.15&&iou(d,b)>.6);
  if(local){
   const line=axis(im,local,await body(im,local));
   if(line.level&&line.extended&&!line.planted&&line.quality>=.28)
    hits.push({...human(local,'倒地','局部复检横卧姿态 · 待核持续时长'),measuredAxis:true});
  }
 }
 if(combined&&!hits.some(h=>h.kind==='倒地')&&typeof window.yoloPass==='function'){
  const local=await belowHelper(im,combined);
  if(local)hits.push({...human(local,'倒地','遮挡复检横卧姿态 · 待核持续时长'),measuredAxis:true});
 }
 // A person lying towards the lens can have a nearly square projection.
 // Check the inverted shoulder/hip chain in a compact rotation proposal.
 // Do not promote a responder who is standing or bent over the subject.
 if(concern&&!memory.normal){
  const compact=select(people.filter(b=>b.rotated&&b.score>=.3&&b.aspect>=.75&&b.aspect<=1.55&&
   b.h*im.height>=48&&!upright.some(p=>p.aspect<.8&&p.score>.6&&intersection(p,b)>.45*area(p)))
   .sort((a,b)=>b.score-a.score),2);
  for(const b of compact){
   if(hits.some(p=>p.kind==='倒地'&&iou(p,b)>.55))continue;
   const pts=await body(im,b,2);
   if(![5,6,11,12].every(k=>pts[k]&&pts[k].q>=(k<=6 ? .4 : .2)))continue;
   if(![0,1].every(j=>pts[5+j].y-pts[11+j].y>.22*b.h))continue;
   const shoulder=joint(pts,5),hip=joint(pts,11);
   if(abs(shoulder.x-hip.x)*im.width>(shoulder.y-hip.y)*im.height||
      abs(pts[5].x-pts[6].x)<.22*b.w||shoulder.y<=b.y)continue;
   // Reject a coarser proposal enclosing both this body and a helper.
   for(let i=hits.length-1;i>=0;i--){
    const d=hits[i];
    if(d.kind==='倒地'&&area(d)>1.6*area(b)&&intersection(d,b)>.75*area(b)&&
       upright.some(p=>p.aspect<.8&&p.score>.6&&intersection(p,d)>.5*area(p)&&
        intersection(p,b)<.15*area(p)))hits.splice(i,1);
   }
   hits.push({...human(b,'倒地','纵向卧姿 · 待核持续时长'),measuredAxis:true});
  }
 }
 // Only test an obscured near-plane hypothesis when another person is
 // visible and the image itself contains evidence for a possible fall.
 if(concern&&!memory.normal&&!hits.some(h=>h.kind==='倒地')&&typeof window.yoloPass==='function'){
  const helpers=upright.filter(o=>o.score>=.55&&o.aspect<.85&&o.h>.3);
  if(helpers.length&&helpers.length<=3){
   const near=await nearPlane(im,helpers);
   if(near)hits.push({...human(near,'倒地','近景纵向卧姿 · 待核持续时长'),measuredAxis:true});
  }
 }
 // A responder bending over another person can hide the horizontal
 // silhouette in one orientation. Confirm it with a second detector pass
 // from the opposite direction. Never promote the responder's own box or
 // invent a location from scene-level scores.
 // A weak elongated proposal may include only a fragment of the person
 // in the upright pass. It can trigger a check, never be shown by itself.
 const partial=!concern&&weak.find(b=>b.rotated&&b.label==='person'&&b.score>=.08&&b.score<.23&&
  b.w*im.width>1.8*b.h*im.height&&b.w>.2&&b.h>.08&&upright.some(p=>p.score>.5&&
    p.w<.7*b.w&&p.aspect<1.3&&intersection(p,b)>.65*area(p)));
 if((concern||partial)&&!athletic&&!strongRest&&!carried&&!still&&!hits.some(h=>h.kind==='倒地')&&
    typeof window.yoloPass==='function'){
  const flipped=document.createElement('canvas');
  flipped.width=im.width;flipped.height=im.height;
  const ctx=flipped.getContext('2d',{alpha:false});
  ctx.translate(im.width,0);ctx.scale(-1,1);ctx.drawImage(im,0,0);
  try{
   const extra=personBoxes(await window.yoloPass(flipped,{rotate:true}),im)
      .filter(d=>d.rotated&&d.aspect>=1.55&&d.score>=.42&&d.w*im.width>=30)
      .map(d=>({...d,x:1-d.x})).sort((a,b)=>b.score-a.score);
   let alternate=concern&&extra.find(d=>broad.some(p=>iou(p,d)>.18));
   if(partial){
    const d=extra.find(b=>b.score>.55&&b.aspect>1.8&&iou(b,partial)>.5);
    if(d){
     const line=axis(im,d,await body(im,d));
     if(line.level&&line.extended&&!line.planted&&line.quality>=.25){
      const cross=axis(im,d,await body(im,d,1));
      if(cross.level&&cross.extended&&!cross.planted&&cross.quality>=.35)alternate=d;
     }
    }
   }
   // When an occluded body is seen only from the opposite orientation,
   // ask the joint model to confirm its axis on the unmodified image.
   if(concern&&!alternate&&extra.length&&s.fall>.46&&extra[0].score>=.53){
    const d=extra[0],support=axis(im,d,await body(im,d,1));
    if(support.level&&support.extended&&support.quality>=.25)alternate=d;
   }
   if(alternate)hits.push(human(alternate,'倒地','反向检测横卧候选 · 待核持续时长'));
  }finally{flipped.width=flipped.height=1}
 }
 for(const b of upright){
  if(hits.some(a=>iou(a,b)>.38))continue;
  hits.push(human(b,still&&b.aspect>.6?'坐蹲':'行人',still?'坐蹲情境待核':'人体候选'))
 }
 return hits;
}
function union(a,b){
 const x1=min(a.x-a.w/2,b.x-b.w/2),x2=max(a.x+a.w/2,b.x+b.w/2);
 const y1=min(a.y-a.h/2,b.y-b.h/2),y2=max(a.y+a.h/2,b.y+b.h/2);
 return {x:(x1+x2)/2,y:(y1+y2)/2,w:x2-x1,h:y2-y1}
}
function pairs(im,people){
 const choices=[];
 for(let i=0;i<people.length;i++)for(let j=i+1;j<people.length;j++){
  const a=people[i],b=people[j],hi=max(a.h,b.h),sm=min(a.h,b.h);
  const dx=abs(a.x-b.x)*im.width/(hi*im.height);
  if(sm<.47*hi||dx>1.02||dx<.095||abs(a.y-b.y)>.52*hi||
     abs(a.x-b.x)>(a.w+b.w)/2+.28*hi*im.height/im.width)continue;
  const q=min(a.score,b.score)*Math.sqrt(sm/hi)*Math.sqrt(hi)*(1-.32*dx);
  choices.push({a,b,region:union(a,b),q});
 }
 return choices.sort((a,b)=>b.q-a.q).slice(0,6)
}
function reaches(im,p,own,other){
 for(const side of [0,1]){
  const wrist=p[9+side],elbow=p[7+side],shoulder=p[5+side];
  if(!wrist||!shoulder||!elbow||min(wrist.q,elbow.q,shoulder.q)<.22)continue;
  const dx=Math.sign(other.x-own.x),len=distances(wrist,shoulder,im);
  if((wrist.x-shoulder.x)*dx<.12*own.w||len<.17*own.h*im.height)continue;
  if(elbow.y>own.y+.23*own.h||wrist.y>other.y+.18*other.h||
     wrist.y<other.y-.65*other.h||abs(wrist.x-other.x)>.7*other.w)continue;
  if(len>=.76*(distances(wrist,elbow,im)+distances(elbow,shoulder,im)))return true
 }
 return false;
}
// A bent forearm pressed up near the other person's shoulder is not a
// straight reach. Project distances in body-height units to cope with
// cropping and zoom. Never infer contact through a missing wrist.
function raisedArm(im,joints,adjacent,own,other){
 if(!joints||!adjacent||min(own.h,other.h)<.68*max(own.h,other.h))return false;
 const shoulder=joint(adjacent,5);
 if(!shoulder||shoulder.q<.28)return false;
 const sign=Math.sign(other.x-own.x),scale=im.width/(own.h*im.height);
 for(const side of [0,1]){
  const w=joints[9+side],e=joints[7+side],s=joints[5+side];
  if(!w||!e||!s||min(w.q,e.q,s.q)<.32)continue;
  const reach=(w.x-s.x)*sign*scale,elbow=(e.x-s.x)*sign*scale;
  const height=(e.y-w.y)/own.h,gap=((other.x-w.x)*sign-other.w/2)*scale;
  if(reach<.15||elbow<.12||reach>.55||height<.13||height>.4||
     abs(w.x-e.x)*scale>height*.72||abs(w.y-s.y)>.16*own.h||
     abs(w.y-shoulder.y)>.21*other.h||gap>.16||gap<-.55*other.w*scale)continue;
  return true;
 }
 return false;
}
async function contact(im,people,s){
 const list=select(people.filter(b=>!b.rotated&&b.score>.24).sort((p,q)=>q.score-p.score));
 const tame=max(s.sport||0,s.performance||0,s.hug||0);
 const excluded=tame>.59&&tame>2.2*(s.fight||0);
 const normal=s.sport===tame?'体育活动情境':s.hug===tame?'拥抱情境':'表演情境';
 const boxes=list.map(b=>human(b));
 const context={normal:excluded,proximity:[],mode:4,person:list,tame,scene:s.fight||0};
 contactFrames.set(im,context);
 if(excluded){
  // Context belongs to the frame. Never assign a group action to bystanders.
  if(list.length>=2)context.sceneLabel=normal;
  return boxes;
 }
 const close=pairs(im,list.filter(b=>b.h*im.height>=32&&b.aspect<=1.55).slice(0,36));
 const used=new Map();
 for(const pair of close){
  const {a,b}=pair;
  for(const d of [a,b])if(!used.has(d)&&used.size<4)used.set(d,await body(im,d));
  const link=!!(used.has(a)&&reaches(im,used.get(a),a,b)||used.has(b)&&reaches(im,used.get(b),b,a));
  const evidence=link||s.fight>.27||abs(a.x-b.x)<.59*(a.w+b.w);
  if(!evidence)continue;
  const press=raisedArm(im,used.get(a),used.get(b),a,b)||raisedArm(im,used.get(b),used.get(a),b,a);
  context.proximity.push({region:pair.region,link,press,semantic:s.fight||0,
    other:tame,confidence:min(a.score,b.score)});
 }
 return boxes;
}
window.actionPhoto=async function(im,detections,n,s){
 const people=personBoxes(detections,im);s=s||{};
 if(+n===3){
  // Partially visible bodies at an image edge often have a low full-frame score.
  // Confirm with an independently cropped pass, never from a scene label alone.
  if(!people.some(b=>b.aspect>1.15&&b.score>.35)&&typeof window.yoloPass==='function'&&
    !(s.yoga>.55||s.stretcher>.34||s.standing>.55)){
   const edge=detections.filter(b=>b.label==='person'&&b.rotated&&b.score>=.125&&b.score<.36&&
     b.w*im.width>=1.6*b.h*im.height&&b.w>.1&&b.h>.05&&
     (b.x-b.w/2<.025||b.x+b.w/2>.975||b.y+b.h/2>.975)).sort((a,b)=>b.score-a.score)[0];
   if(edge){
    const sw=Math.round(im.width*min(.94,max(.4,1.6*edge.w))),sh=Math.round(im.height*min(.94,max(.54,2*edge.h)));
    const sx=Math.round(max(0,min(im.width-sw,edge.x*im.width-sw/2)));
    const sy=Math.round(max(0,min(im.height-sh,edge.y*im.height-sh/2)));
    const local=personBoxes(await window.yoloPass(im,{sx,sy,sw,sh,rotate:true}),im)
      .find(d=>d.score>=.30&&d.aspect>=1.5&&iou(edge,d)>=.55);
    if(local)people.push({...local,edgeCheck:true});
   }
  }
  return prone(im,people,s,detections);
 }
 if(+n===4)return contact(im,people,s);
 return [];
};
// Fixed-size grayscale previews for motion measurement. Compare the local
// action to the rest of the scene, rejecting camera moves and exposure jumps.
const W=176,H=112;
function preview(im){
 let r=pixels.get(im);
 if(!r){
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,W,H);
  const a=ctx.getImageData(0,0,W,H).data;r=new Uint8Array(W*H);
  for(let j=0,k=0;j<r.length;j++,k+=4)r[j]=(a[k]*77+a[k+1]*150+a[k+2]*29)>>8;
  pixels.set(im,r);
 }
 return r;
}
// Cache only image comparisons, scoped to the lifetime of the original canvases.
const transitions=new WeakMap();
function movement(im1,im2,r){
 let targets=transitions.get(im1);if(!targets)transitions.set(im1,targets=new WeakMap());
 let values=targets.get(im2);if(!values)targets.set(im2,values=new Map());
 const key=[r.x,r.y,r.w,r.h].join(',');
 if(!values.has(key))values.set(key,measure(im1,im2,r));
 return values.get(key);
}
function measure(im1,im2,r){
 const a=preview(im1),b=preview(im2);
 let high=0,low=0,out=0,nu=0,nl=0,no=0,energy=0;
 const left=Math.floor((r.x-.5*r.w)*W),right=Math.ceil((r.x+.5*r.w)*W);
 const top=Math.floor((r.y-.43*r.h)*H),bottom=Math.ceil((r.y+.47*r.h)*H),mid=Math.round((r.y+.06*r.h)*H);
 for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
  const diff=abs(a[i]-b[i]),move=diff>=28?1:0;
  if(x<left||x>right||y<top||y>bottom){out+=move;no++}
  else if(y<mid){high+=move;nu++}
  else{low+=move;nl++}
  energy+=diff;
 }
 return {high:high/max(1,nu),low:low/max(1,nl),out:out/max(1,no),energy:energy/(W*H)};
}
// Compare the whole field, not just the target. A cut is not a new event.
const field={x:.5,y:.5,w:1,h:1};
window.compareSequenceView=(a,b)=>{
 if(!a?.img?.getContext||!b?.img?.getContext)return '';
 if(abs(a.img.width*b.img.height/(a.img.height*b.img.width)-1)>.05)return '画面比例变化';
 const m=movement(a.img,b.img,field);
 if(m.energy>48&&m.high>.58&&m.low>.58)return '视角或曝光突变';
 if(m.energy===0&&a.hash&&b.hash)return '画面内容重复';
 if(b.boxes?.some(d=>d.kind==='倒地'&&d.poseShift))return '主体或机位明显移动';
 return '';
};
function sameView(a,b){
 return a&&b&&a.t<b.t&&b.t-a.t<=5&&a.img&&b.img&&
  abs(a.img.width*b.img.height/(a.img.height*b.img.width)-1)<.035;
}
function refineFall(a,b){
 if(!sameView(a,b))return;
 for(const d of b.boxes.filter(q=>q.kind==='倒地'&&!q.manual)){
  const prev=a.boxes.filter(q=>q.kind==='倒地'&&!q.manual&&iou(q,d)>.25)
   .sort((l,r)=>iou(r,d)-iou(l,d))[0];
  if(!prev)continue;
  const m=movement(a.img,b.img,d);
  const shift=distances(prev,d,b.img)/max(1,d.w*b.img.width);
  if(m.energy===0||m.out>.42||shift>.22&&max(m.high,m.low)>.33){
   // A change of view interrupts timing, not an independently observed
   // posture. Keep the frame-level candidate while breaking the track.
   if(m.energy>0&&d.measuredAxis){
    d.poseShift=true;d.originalPosture=d.tag;d.tag='卧姿已检出 · 位移较大，重新计时';
    continue
   }
   d.kind='行人';d.originalPosture=d.tag;
   d.tag=m.energy===0?'画面重复 · 暂停计时':'主体或机位明显移动 · 暂停计时';
   d.motionReset=true;
  }
 }
}
// Permit one weak but measured person detection between two strong ones.
 // Empty images, clear upright poses, camera cuts and large gaps never qualify.
// A rapid descent followed by another independently measured horizontal body
// can outweigh a generic rest score. No duration is credited without a match.
function lateralDrop(old,a,b,c,d){
 // A side fall towards the camera shifts the lower edge in image space.
 // Require independent posture evidence during the transition and after
 // landing, not just a broad last box and a nearby standing person.
 if(!sameView(old,a)||b.t-old.t>3||window.compareSequenceView(old,a))return false;
 const measured=(f,r)=>fallFrames.get(f.img)?.extended?.some(p=>iou(p,r)>.75);
 if(!measured(b,d)||!c.boxes.some(r=>r.restPose&&r.stretched&&measured(c,r)&&iou(r,d)>.65))return false;
 const source=old.boxes.filter(q=>q.kind==='行人'&&!q.restPose&&q.confidence>.6&&
    q.h*old.img.height>1.7*q.w*old.img.width&&q.h>2*d.h&&d.w>1.7*q.w&&
    abs(d.x-q.x)<.5*d.w&&d.y-q.y>.34*q.h&&d.y-q.y<.79*q.h);
 if(source.length!==1)return false;
 const q=source[0];
 const mid=a.boxes.find(r=>r.restPose&&measured(a,r)&&r.h>1.15*d.h&&r.h<.8*q.h&&
    r.y>q.y+.15*q.h&&r.y<d.y&&r.w>q.w&&r.w<1.2*d.w&&iou(r,d)>.23&&
    abs(r.x-q.x)<.45*d.w&&abs(r.y+r.h/2-d.y-d.h/2)<.2*q.h);
 if(!mid)return false;
 const m=movement(old.img,a.img,union(q,mid));
 return m.out<.18&&max(m.high,m.low)>.08;
}
function startDrop(rows,i){
 const a=rows[i-1],b=rows[i],c=rows[i+1];
 if(!a||!b||!c||!sameView(a,b)||!sameView(b,c)||b.t-a.t>2||c.t-b.t>2||
   window.compareSequenceView(a,b)||window.compareSequenceView(b,c))return;
 for(const d of b.boxes.filter(q=>q.restPose&&q.stretched&&q.kind==='行人')){
  const still=c.boxes.some(q=>(q.restPose&&q.stretched||q.kind==='倒地')&&q.confidence>.5&&iou(d,q)>.52);
  if(!still)continue;
  const up=a.boxes.some(q=>q.kind==='行人'&&!q.restPose&&q.confidence>.58&&
   q.h*a.img.height>1.5*q.w*a.img.width&&q.h>1.65*d.h&&d.y-q.y>.29*q.h&&
   abs(q.x-d.x)<.64*d.w&&abs(q.y+q.h/2-d.y-d.h/2)<.18*q.h);
  // A fall can cross a partly lowered silhouette between standing and
  // lying. Require a measured intermediate position, consistent support
  // height and unbroken images rather than treating any two poses as a fall.
  const old=rows[i-2];
  const staged=!up&&old&&sameView(old,a)&&b.t-old.t<=3&&!window.compareSequenceView(old,a)&&
    old.boxes.some(q=>q.kind==='行人'&&!q.restPose&&q.confidence>.61&&q.h>1.75*d.h&&
      q.h*old.img.height>1.6*q.w*old.img.width&&d.y-q.y>.24*q.h&&
      abs(q.x-d.x)<.62*d.w&&abs(q.y+q.h/2-d.y-d.h/2)<.16*q.h&&
      a.boxes.some(m=>m.kind==='行人'&&!m.restPose&&m.confidence>.48&&
        m.h<.89*q.h&&m.h>1.16*d.h&&m.y>q.y+.08*q.h&&m.y<d.y&&
        abs(m.x-q.x)<max(q.w,m.w)*.64&&abs(m.y+m.h/2-q.y-q.h/2)<.15*q.h)&&
      movement(old.img,a.img,q).out<.22);
  if(!(up||staged||lateralDrop(old,a,b,c,d))||movement(a.img,b.img,d).out>.32||movement(b.img,c.img,d).out>.21)continue;
  d.originalRest=d.tag;d.followedDrop=true;d.kind='倒地';d.tag='快速降低后两帧横卧 · 待核时长';
 }
}
function followDrop(rows,i){
 const f=rows[i],prev=rows[i-1];
 if(!sameView(prev,f)||window.compareSequenceView(prev,f))return;
 for(const d of f.boxes.filter(q=>q.restPose&&q.kind==='行人')){
  const prior=prev.boxes.find(q=>q.kind==='倒地'&&iou(q,d)>.31&&q.confidence>=.42);
  if(!prior||prior.followedDrop&&!d.stretched&&d.h>prior.h*1.35)continue;
  // A visible descent from an upright body corroborates the previous prone frame.
  // A series that begins at rest, or a cut from another view, cannot start a track.
  let descent=prior.followedDrop===true;
  // A clear intervening detection can carry the descent context forward.
  for(let j=i-2;!descent&&j>=0&&i-j<=4;j--){
   const older=rows[j];
   if(!sameView(older,rows[j+1])||window.compareSequenceView(older,rows[j+1]))break;
   const linked=older.boxes.find(q=>q.kind==='倒地'&&q.confidence>=.42&&iou(q,d)>.42);
   if(!linked)break;
   descent=linked.followedDrop===true;
  }
  for(let j=i-2;!descent&&j>=0&&i-j<=4;j--){
   const old=rows[j];
   if(!sameView(old,rows[j+1])||f.t-old.t>4||window.compareSequenceView(old,rows[j+1]))break;
   descent=old.boxes.some(q=>q.kind==='行人'&&!q.restPose&&q.confidence>.53&&q.h*old.img.height>1.15*q.w*old.img.width&&
     q.h>1.35*d.h&&d.y-q.y>.24*q.h&&abs(d.x-q.x)<max(d.w*.68,q.w)&&
     abs((q.y+q.h/2)-(d.y+d.h/2))<q.h*.32);
  }
  if(descent){d.originalRest=d.tag;d.followedDrop=true;d.kind='倒地';d.tag='直立后快速降低并持续横卧 · 需核对'}
 }
}
// An elevated, weak silhouette fixed above a nearby person's body in a
// transfer-like scene can be equipment. Retain its outline for review.
function screenBackground(a,b,c){
 if(!sameView(a,b)||!sameView(b,c)||window.compareSequenceView(a,b)||window.compareSequenceView(b,c))return;
 for(const d of b.boxes){
  if(d.kind!=='倒地'||d.confidence>=.55||d.followedDrop)continue;
  // Suppress only an isolated, low-scoring silhouette co-located with a
  // stable upright detection on three consecutive views. Never remove a
  // posture supported by a second prone frame or an independent body axis.
  if(d.confidence<.4&&!d.measuredAxis&&!d.bridged&&
     [a,c].every(f=>!f.boxes.some(o=>o.kind==='倒地'&&iou(o,d)>.25))){
   const standing=b.boxes.find(q=>q.kind==='行人'&&q.confidence>.75&&!q.motionReset&&
     q.h*b.img.height>1.3*q.w*b.img.width&&intersection(q,d)>.42*area(q));
   if(standing&&[a,c].every(f=>f.boxes.some(q=>q.kind==='行人'&&
      q.confidence>.7&&iou(q,standing)>.46&&!q.motionReset))){
    d.originalPosture=d.tag;d.motionReset=true;d.kind='行人';d.tag='与持续直立轮廓重叠 · 弱候选待核';
    continue
   }
  }
  const higher=b.boxes.some(q=>q.kind==='行人'&&q.confidence>.7&&q.h>2*d.h&&
    abs(q.x-d.x)<.75*(q.w+d.w)&&d.y+d.h/2<q.y-.25*q.h);
  if(!higher)continue;
  // Ignore activity along the edge where the nearer person can pass in front.
  const core={...d,w:d.w*.75,h:d.h*.75};
  const staticShape=[a,c].some(f=>f.boxes.some(o=>iou(o,d)>.9))&&
   [a,c].every(f=>fallFrames.get(f.img)?.carried&&f.boxes.some(o=>iou(o,d)>.65)&&
    movement(f.img,b.img,core).high<.025&&movement(f.img,b.img,core).low<.025);
  if(staticShape){
   d.originalPosture=d.tag;d.motionReset=true;d.kind='行人';d.tag='高位静止轮廓 · 姿态待核';
  }
 }
}
function reinforceFall(a,b,c){
 const mid=fallFrames.get(b.img);
 if(!mid||mid.mode!==3||mid.normal||!mid.support.length||!sameView(a,b)||!sameView(b,c)||
    c.t-a.t>4||window.compareSequenceView(a,b)||window.compareSequenceView(b,c)||
    b.boxes.some(o=>o.motionReset||o.kind==='倒地'||o.kind==='坐蹲'))return;
 const valid=v=>v.kind==='倒地'&&!v.manual&&!v.bridged&&v.confidence>=.35;
 for(const d of mid.support){
  const l=a.boxes.find(o=>valid(o)&&iou(d,o)>.5),r=c.boxes.find(o=>valid(o)&&iou(d,o)>.5);
  if(!l||!r||iou(l,r)<.56)continue;
  const near=[movement(a.img,b.img,d),movement(b.img,c.img,d)];
  if(near.some(m=>!m.energy||m.out>.24||m.high>.48||m.low>.48))continue;
  b.boxes.push({...human(d,'倒地','相邻卧姿支持 · 本帧较弱'),bridged:true});
  break;
 }
}
function refineContact(a,b,c){
 const cur=contactFrames.get(b.img);
 if(!cur||cur.normal||!sameView(a,b)||!sameView(b,c)||
    window.compareSequenceView(a,b)||window.compareSequenceView(b,c))return;
 const regions=[];
 for(const d of cur.proximity){
  const r=d.region;
  if(regions.some(q=>iou(r,q.region)>.42))continue;
  const before=movement(a.img,b.img,r),after=movement(c.img,b.img,r);
  const outside=max(before.out,after.out);
  if(!before.energy||!after.energy)continue;
  // A global camera move cannot create a relative elbow-to-wrist shape.
  // Require that shape to be transient, the pair to be supported on
  // both sides, and the interaction evidence to peak simultaneously.
  if(d.press&&d.confidence>=.55&&d.semantic>.5&&d.semantic>2*d.other&&
     min(before.high,after.high)>.24&&c.t-a.t<=4){
   const near=[contactFrames.get(a.img),contactFrames.get(c.img)];
   const support=near.every(z=>z&&!z.normal&&z.scene>.3&&z.scene>1.8*z.tame&&
    z.scene+.05<d.semantic&&z.proximity.some(p=>p.confidence>.45&&iou(p.region,r)>.2)&&
    !z.proximity.some(p=>p.press&&iou(p.region,r)>.2));
   if(support){
    regions.push({...d,forearm:true,strength:d.semantic});
    continue;
   }
  }
  if(outside>.26){
   // Do not identify a specific person or infer a conflict from pan motion.
   // Flag a reacquisition only when adjacent frames also show close interaction.
   const adjacent=[contactFrames.get(a.img),contactFrames.get(c.img)];
   // In a moving view, require independent pose evidence and a change
   // in the pair's width relative to its height. Pure translation or
   // uniform zoom alone cannot supply this evidence.
   const intact=adjacent.every(z=>z?.mode===4&&!z.normal&&z.person.length>=2&&z.tame<.28)&&
      !window.compareSequenceView(a,b)&&!window.compareSequenceView(b,c);
   const arm=intact&&adjacent.some(z=>z.proximity.some(p=>{
    const other=p.region;
    return p.link&&p.confidence>.46&&iou(other,r)>.40&&abs(other.h-r.h)<r.h*.21&&
      // Reject static bystanders whose boxes merely fluctuate in width.
      abs(other.x-r.x)>.12*min(other.w,r.w)&&other.w/other.h>1.25*r.w/r.h;
   }));
   const pulse=arm&&d.confidence>.46&&d.semantic>.4&&d.semantic>3*d.other&&
      adjacent.every(z=>d.semantic>z.scene+.13)&&outside<.56&&
      min(before.high,after.high)>.34&&max(before.low,after.low)>.44;
   if(pulse){
    regions.push({...d,relativeMotion:true,strength:d.semantic});
    continue;
   }
   if(d.semantic>.4&&d.semantic>2*d.other&&min(before.high,after.high)>.35&&
     (adjacent.every(z=>z?.mode===4&&!z.normal&&z.proximity.length&&z.scene>.35&&z.scene>1.5*z.tame)||
      intact&&d.link&&adjacent.some(z=>z.proximity.some(p=>p.link&&iou(p.region,r)>.36)))){
    b.motionReview=true;
   }
   continue;
  }
  const base=movement(a.img,c.img,r);
  const burst=min(before.high,after.high)-outside,anchor=max(before.high,after.high);
  const retract=min(before.high,after.high)>.11+base.high*1.2;
  const active=anchor>.29+outside&&min(before.high,after.high)>.145+outside;
  const raised=before.high+after.high>1.24*(before.low+after.low);
  const scene=d.semantic>.38&&d.semantic>1.3*d.other;
  const neighbours=[contactFrames.get(a.img),contactFrames.get(c.img)];
  const aligned=z=>z?.mode===4&&z.person.filter(p=>intersection(p,r)>.2*area(p)).length>=2;
  const supported=neighbours.filter(aligned);
  const normal=supported.filter(z=>z.normal||z.tame>.48&&z.tame>2*z.scene);
  const corroborated=supported.some(z=>z.scene>.26&&z.scene>z.tame);
  // Reject cuts, dancing and stable embraces; the scene model alone never fires.
  if(!supported.length||normal.length===2||normal.length&&!scene&&!corroborated)continue;
  const impulse=active&&(d.link&&(raised||retract||scene)||scene&&(raised||retract)||
    retract&&raised&&burst>.34&&d.other<.28);
  const rapid=d.link&&scene&&corroborated&&outside<.16&&
    anchor>.235+outside&&min(before.high,after.high)>.095+outside&&(raised||retract);
  const confirm=impulse||rapid;
  if(!confirm)continue;
  regions.push({...d,strength:burst+.15*Number(d.link)+.12*Number(retract)});
 }
 for(const d of regions){
  b.boxes.push({...d.region,kind:'冲突',tag:d.forearm?'近身抬臂与相邻姿态突变 · 待复核':d.relativeMotion?'邻帧伸臂与双人间距变化 · 待复核':d.link?'近身伸臂与急动 · 待复核':'近身动作突变 · 待复核',
    confidence:d.confidence,method:'双人时序与运动对照',actionMotion:true,activity:d.strength});
 }
}
window.actionSequence=function(frames,n){
 n=+n;if(n!==3&&n!==4)return;
 const groups=new Map();
 for(const f of frames){
  if(!f||!f.img||!Number.isFinite(f.t)||!Array.isArray(f.boxes))continue;
  const k=(f.date??f.day??'')+'|'+f.cam;
  if(!groups.has(k))groups.set(k,[]);
  const eligible=f.neural===true&&!f.edited&&!f.boxes.some(b=>b.manual);
  groups.get(k).push({f,eligible});
  delete f.actionScene;
  if(n===4)delete f.motionReview;
  if(!eligible)continue;
  const label=n===4&&contactFrames.get(f.img)?.sceneLabel;
  if(label)f.actionScene=label;
  if(n===4){f.boxes=f.boxes.filter(b=>!b.actionMotion)}
  if(n===3)for(const b of f.boxes)if(b.followedDrop){
   b.kind='行人';b.tag=b.originalRest;delete b.originalRest;delete b.followedDrop;
   delete b.motionReset;delete b.originalPosture;
  }
  if(n===3)f.boxes=f.boxes.filter(b=>!b.bridged);
  if(n===3)for(const b of f.boxes)if(b.poseShift){
   b.tag=b.originalPosture;delete b.originalPosture;delete b.poseShift;
  }
  if(n===3)for(const b of f.boxes)if(b.motionReset){
   b.kind='倒地';b.tag=b.originalPosture||'横卧姿态 · 待核持续时长';delete b.motionReset;
  }
 }
 for(const group of groups.values()){
  group.sort((l,r)=>l.f.t-r.f.t);
  const rows=group.map(o=>o.eligible?o.f:null);
  if(n===3)for(const [i,f] of rows.entries()){
   if(!f)continue;
   const transfer=fallFrames.get(f.img)?.transfer;
   if(!transfer)continue;
   const linked=[rows[i-1],rows[i+1]].some((q,j)=>q&&
     (j?sameView(f,q):sameView(q,f))&&!window.compareSequenceView(f,q)&&
     fallFrames.get(q.img)?.transfer>.3);
   if(transfer>.7||transfer>.5&&linked)f.actionScene='疑似担架转运';
   else if(transfer>.4||transfer>.3&&linked)f.actionScene='搬运或多人遮挡';
  }
  for(let i=1;i<rows.length;i++){
   if(!rows[i]||!rows[i-1])continue;
   if(n===3){startDrop(rows,i);followDrop(rows,i);refineFall(rows[i-1],rows[i])}
   if(n===4&&rows[i+1])refineContact(rows[i-1],rows[i],rows[i+1]);
  }
  if(n===3)for(let i=1;i+1<rows.length;i++){
   if(rows[i-1]&&rows[i]&&rows[i+1]){
    screenBackground(rows[i-1],rows[i],rows[i+1]);
    reinforceFall(rows[i-1],rows[i],rows[i+1]);
   }
  }
  if(n!==4)continue;
  const events=[];
  for(const row of rows)if(row)for(const box of row.boxes)if(box.actionMotion)events.push({row,box});
  const kept=[];
  for(const item of events.sort((a,b)=>b.box.activity-a.box.activity)){
   const near=kept.find(q=>abs(q.row.t-item.row.t)<=2&&iou(q.box,item.box)>.36);
   if(near){item.box.subdued=true;item.box.change={adjacentPeak:near.row.t}}
   else kept.push(item);
  }
 }
};
})();
