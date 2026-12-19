/* Timing starts at accepted input. No wall-clock estimate of capture latency. */
(()=>{
'use strict';
const textMs=x=>x<1000?x+' ms':(x/1000).toFixed(2)+' 秒';
const active=n=>n>=1&&n<=6;
const byTime=(a,b)=>a.t-b.t;
function start({desk,project,prior,readPref,clock,resize,valid}){
 if(!active(project))return;
 const begin=performance.now(),round=1+Math.max(0,...prior.map(f=>f.processing?.round||0));
 const elapsed=()=>Math.round(performance.now()-begin);
 const field=document.createElement('section');
 field.className='flowLive';field.innerHTML='<div class="flowImage"></div><div class="flowRead"><strong>准备分析首张图片</strong><p role="status"></p><div id="firstSignal" role="alert" hidden></div></div>';
 desk.querySelector('progress').before(field);
 const first=field.querySelector('#firstSignal'),status=field.querySelector('[role=status]');
 let signalled=false;
 return async function push(row,results,fileStart){
  // Isolate motion refinement so cancelling an append cannot change existing evidence.
  const series=prior.concat(results).filter(v=>v.cam===row.cam&&v.day===row.day).sort(byTime);
  const i=series.indexOf(row),prefs=readPref(row.cam);
  const sample=[3,4].includes(project)?series.map(v=>({...v,boxes:v.boxes.map(b=>({...b}))})):series;
  if([3,4].includes(project))window.actionSequence(sample,project);
  const indices=project===4&&i>0?[i-1,i]:[i], snapshots=indices.map(k=>({k,r:evaluateJA(project,sample,k,prefs)}));
  const {k,r}=snapshots.find(x=>x.r.alert)||snapshots.at(-1);
  const event=sample[k],current=sample[i];
  const entry=row.processing={round,elapsedMs:elapsed(),frameMs:Math.round(performance.now()-fileStart),initialSignal:null};
  if(project===3&&r.metrics[0]?.[1]>0){
   entry.posture={point:event.cam,candidateTime:clock(event.t),continuousSince:clock(event.t-r.metrics[1][1]),durationSeconds:r.metrics[1][1],thresholdSeconds:prefs.hold};
  }
  const untouched=sample.slice(0,i+1).every(v=>v.origin==='pixel'&&!v.edited&&!v.restored&&!v.boxes.some(b=>b.manual));
  field.querySelector('.flowImage').replaceChildren(resize(current.img,300));
  field.querySelector('strong').textContent=current.cam+' · '+clock(current.t)+'　'+textMs(entry.frameMs);
  const detail=project===3&&r.metrics[0]?.[1]?' · 已持续 '+r.metrics[1][1]+' 秒，门槛 '+prefs.hold+' 秒':'';
  status.textContent=(untouched?'':'含外部或人工数据 · ')+r.title+detail+(r.outlook?.advisory?' · 趋势接近门槛':'');
  if(!signalled&&r.alert){
   signalled=true;
   const sig=entry.initialSignal={point:event.cam,captureTime:clock(event.t),triggerTime:clock(current.t),label:r.title,modelOnly:untouched,
    ruleMs:elapsed(),holdSeconds:project===3?r.metrics[1][1]:null,continuousSince:entry.posture?.continuousSince??null,displayMs:null};
   const show=()=>{first.textContent='首条初筛 · '+event.cam+' '+clock(event.t)+'　'+r.title+'　'+textMs(sig.displayMs??sig.ruleMs)+' · 待核对'+(project===4?'，前后图以整批为准':'')+(untouched?'':' · 含外部或人工数据')};
   first.hidden=false;show();
   // A hidden tab has no reliable paint time. Never block processing on it.
   if(document.visibilityState==='visible'){
    await new Promise(resolve=>{
     const timer=setTimeout(resolve,150);
     requestAnimationFrame(()=>setTimeout(()=>{clearTimeout(timer);resolve(true)},0));
    }).then(painted=>{
     if(painted&&valid()&&first.isConnected&&document.visibilityState==='visible'){sig.displayMs=elapsed();show()}
    })
   }
  }
 };
}
function summary(frames){
 const rows=frames.filter(f=>f.processing),rounds=new Map();
 for(const v of rows){
  const {round,initialSignal,elapsedMs,frameMs}=v.processing;
  if(!rounds.has(round))rounds.set(round,{round,count:0,lastResultMs:0,maxFrameMs:0,initialSignal:null});
  const q=rounds.get(round);if(v.processing.posture&&(!q.candidate||q.candidate.elapsedMs>elapsedMs))q.candidate={...v.processing.posture,elapsedMs};q.count++;q.lastResultMs=Math.max(elapsedMs,q.lastResultMs);q.maxFrameMs=Math.max(frameMs,q.maxFrameMs);
  if(initialSignal)q.initialSignal=initialSignal;
 }
 return Array.from(rounds.values()).sort((a,b)=>a.round-b.round);
}
function stats(panel,frames){
 const series=summary(frames);if(!series.length)return;
 const d=document.createElement('details'),s=document.createElement('summary');
 d.id='flowStats';d.className='flowStats';
 const last=series.at(-1),sig=last.initialSignal;
 const desc=x=>x?(x.modelOnly?'首条初筛':'首条提示（含外部或人工数据）')+' '+x.point+' '+x.captureTime+' · '+x.label+' · '+(x.displayMs==null?'规则触发 '+textMs(x.ruleMs):'界面响应 '+textMs(x.displayMs)):'未触发初筛提示';
 s.textContent=(last.round>1?'本次追加 ':'本次导入 ')+last.count+' 张　'+desc(sig);d.append(s);
 for(const q of series){
  const p=document.createElement('p');p.textContent='第 '+q.round+' 次 · '+q.count+' 张，最后一张出结果 '+textMs(q.lastResultMs)+'，最慢单图 '+textMs(q.maxFrameMs)+'。'+desc(q.initialSignal)+(q.initialSignal?.holdSeconds!=null?'，画面连续 '+q.initialSignal.holdSeconds+' 秒':'');d.append(p);
  if(q.candidate){
   const candidate=document.createElement('p');candidate.textContent='首次卧姿候选 · '+q.candidate.point+' '+q.candidate.candidateTime+'，导入后 '+textMs(q.candidate.elapsedMs)+'。'+(q.initialSignal?.continuousSince?'触发片段起始 '+q.initialSignal.continuousSince+'。':'单帧不确认持续倒地。');d.append(candidate)
  }
 }
 const note=document.createElement('p');note.textContent='每次从接受图片开始计时，包含解码、识别和规则计算。界面响应取首条提示提交绘制后的时间。采集时钟与处理耗时分开记录，不能据此推算现场响应。补图或校正后，以当前批次提示为准。';
 d.append(note);panel.after(d);
}
window.T01Flow={start,stats,summary,active};
})();
