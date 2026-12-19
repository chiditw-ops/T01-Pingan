/* The local model learns whether a result deserves an additional review.
   It cannot remove a detector alert, infer a person's identity or adjudicate evidence. */
;(()=>{
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clamp=n=>Math.round(Math.max(0,Math.min(1,Number(n)||0))*10000)/10000;
const scaled=(n,k=10)=>n>0?n/(k+n):0;
const types=['','客流预警','车辆穿行','持续倒地','肢体冲突','异常聚集','长刀筛查'];
const targets=[[],['行人'],['机动车','非机动车'],['倒地'],['冲突'],['行人'],['长刀疑似']];
const states={correct:'判断正确',false:'误报',miss:'漏检',skip:'已跳过',pending:'等待复核'};
const learnIcon='<svg viewBox="0 0 92 84" aria-hidden="true" fill="none">'+
 '<defs><linearGradient id="flBody" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8b7bff"/><stop offset=".55" stop-color="#5b36f0"/><stop offset="1" stop-color="#3823be"/></linearGradient>'+
 '<linearGradient id="flEye" x2=".25" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#c5e7ff"/></linearGradient>'+
 '<radialGradient id="flLens" cx=".33" cy=".18" r=".89"><stop stop-color="#6ffcff"/><stop offset=".4" stop-color="#2888fb"/><stop offset=".84" stop-color="#4325c3"/><stop offset="1" stop-color="#230891"/></radialGradient>'+
 '<linearGradient id="flSpark" x2=".6" y2="1"><stop stop-color="#77ffee"/><stop offset="1" stop-color="#00ad9b"/></linearGradient></defs>'+
 '<g transform="rotate(-9 42 42)"><rect x="11" y="14" width="63" height="63" rx="20" fill="#381eb0"/><rect x="11" y="10" width="63" height="63" rx="20" fill="url(#flBody)" stroke="#a7a0ff" stroke-width="1.5"/>'+
 '<path d="M17 32v-3q0-11 12-12h3M52 66h4q11 0 11-12v-3" stroke="#c2bdff" stroke-width="2.3" stroke-linecap="round"/>'+
 '<path d="M18 42Q42 10 67 42Q42 74 18 42" fill="#311d9f"/><path d="M18 40Q42 8 67 40Q42 72 18 40" fill="url(#flEye)"/>'+
 '<circle cx="42" cy="40" r="12" fill="url(#flLens)"/><circle cx="42" cy="40" r="5.7" fill="#17176e"/><circle cx="38" cy="35" r="3.3" fill="#fff"/><circle cx="47" cy="43" r="1.4" fill="#b4faff"/></g>'+
 '<path d="M72 2Q74 16 87 18Q74 20 72 34Q69 20 56 18Q69 16 72 2Z" fill="url(#flSpark)" stroke="#e2fff9" stroke-width="1.5"/><path d="M82 34l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#9678ff"/></svg>';
const rise='<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 15 6-6 3 3 7-8m-6 0h6v6"/></svg>';
const formats=n=>Number.isFinite(n)?(100*n).toFixed(1)+'%':'—';
const nfmt=n=>n.toLocaleString('zh-CN');
function features(r){
 const n=r.project;
 if(!types[n]||r.failed||(r.blocked&&n!==6)||['区域白名单','活动时段豁免','区域无效'].includes(r.title))return;
 const boxes=r.boxes||[],t=boxes.filter(b=>targets[n].includes(b.kind)),score=t.map(b=>+b.confidence||0);
 const m=i=>Number(r.metrics?.[i]?.[1])||0,c=r.prefs,inside=r.quality?.inside||0;
 const p={
  1:[scaled(inside),scaled(inside/Math.max(.001,c.area*c.cuts[0]),1),r.level/3,r.quality?.degraded?1:0],
  2:[scaled(m(3),1),scaled(r.traffic?.paired,2),scaled(r.traffic?.fast,1),scaled(r.traffic?.entered,1)],
  3:[scaled(m(0),1),scaled(m(1),c.hold),scaled(m(2),2),scaled(r.j,5)],
  4:[scaled(m(0),1),scaled(m(1),1),Math.min(m(2),m(3))/5,scaled(t.filter(b=>b.subdued).length,1)],
  5:[scaled(m(0),c.min),scaled(m(1),c.jump),scaled(m(2),c.stay),r.quality?.degraded?1:0],
  6:[scaled(m(0),1),scaled(m(2),1),m(3)/100,Math.max(0,...t.map(b=>Math.max(b.w,b.h)))]
 }[n];
 return [Number(!!r.alert),scaled(boxes.length),scaled(t.length,3),Math.max(0,...score),
   score.reduce((s,v)=>s+v,0)/(t.length||1),scaled(r.hits?.length,2),...p].map(clamp)
}
async function home(el,open){
 const admin=JA.user.role==='admin';
 el.setAttribute('aria-label','AI 视觉学习');
 el.innerHTML='<div class="fl-lead"><span class="fl-icon">'+learnIcon+'</span><div><div class="fl-cap"><h3>AI 视觉学习</h3><small id="flVer">读取中</small></div>'+
  '<p>反馈误报与漏检，让 AI <b>持续进步'+rise+'</b></p></div></div><div class="fl-metrics"></div><div class="fl-tools">'+
  (admin?'<button id="ptApi" type="button" class="pt-btn" title="接入本地 AI 或云端视觉模型">模型 API 设置</button>':'')+
  '<button type="button" class="pt-btn main" id="ptLearn">进入学习中心 <span aria-hidden="true">→</span></button></div>';
 el.querySelector('#ptLearn').onclick=open;
 if(admin)el.querySelector('#ptApi').onclick=()=>T01Provider.settings();
 const ver=el.querySelector('#flVer');
 try{
  const s=await JA.learn('status');
  if(!el.isConnected)return;
  const current=s.current.filter(x=>x.metrics),metrics=current.map(x=>x.metrics);
  const sum=k=>metrics.reduce((a,m)=>a+m[k],0);
  const all=sum('tp')+sum('fp')+sum('tn')+sum('fn');
  const state=s.job.state==='running'?'训练中 '+s.job.pct+'%':s.job.state==='paused'?'训练已暂停':s.history.some(h=>h.status==='candidate')?'有版本待审核':s.ready.some(r=>r.ready)?'可以训练':s.active==='V0'?'积累反馈中':'已启用';
  ver.textContent=s.active+' · '+state;
  el.querySelector('.fl-metrics').innerHTML=[['已反馈图片',nfmt(s.counts.images)+' 张'],['待训练样本',nfmt(s.counts.pending)+' 条'],['独立验证准确率',all?formats((sum('tp')+sum('tn'))/all):'数据不足']].map(([l,v])=>'<div><small>'+l+'</small><strong>'+esc(v)+'</strong></div>').join('');
  el.querySelector('.fl-metrics').title='汇总当前已启用的 '+current.length+' 个项目在各自独立留出集上的复查判断，共 '+all+' 个样本。'
 }catch{ver.textContent='暂时无法读取'}
}
async function sync(d){
 if(!d.saved||!d.learning||!d.items.some(v=>v.results.some(r=>r.vector)))return;
 const seq=d.learnReq=(d.learnReq||0)+1;
 try{
  const response=await JA.learn('batch',{batch:d.id});
  if(seq!==d.learnReq)return;
  const entries=new Map(response.items.map(x=>[x.hash+':'+x.project,x]));
  for(const v of d.items)for(const r of v.results){
   r.learn=entries.get(v.hash+':'+r.project)
  }
  d.learnError=false
 }catch{if(seq===d.learnReq)d.learnError=true}
}
function probe(r,v,ctx,commit){
 const n=r.project,seq=r.seq;
 ctx.popup('核对漏检 · '+types[n],'<div id="flCheck" class="pt-dialog"><p>正在用镜像画面重新检测，原始分析保持不变…</p></div>',true);
 const root=document.getElementById('flCheck');
 const out=ctx.resize(v.img,990);root.append(out);
 const img=document.createElement('canvas');img.width=v.img.width;img.height=v.img.height;
 const g=img.getContext('2d');g.translate(img.width,0);g.scale(-1,1);g.drawImage(v.img,0,0);
 const alive=()=>root.isConnected&&document.getElementById('modal').open;
 (async()=>{
  try{
   const f=await runPhoto(img,n,seq.length>1);
   if(!alive())return;
   const hits=f.boxes.filter(b=>targets[n].includes(b.kind));
   const pen=out.getContext('2d');pen.strokeStyle='#ffc329';pen.lineWidth=2;
   for(const b of hits.slice(0,100)){
    pen.strokeRect((1-b.x-b.w/2)*out.width,(b.y-b.h/2)*out.height,b.w*out.width,b.h*out.height)
   }
   root.firstElementChild.textContent=hits.length?'复查发现 '+hits.length+' 个相关候选，黄色框仅辅助定位。':'换向复查未发现相关候选。只有原图确实存在遗漏时才登记。'
  }catch{if(alive())root.firstElementChild.textContent='本机复查未完成，请根据原图核实后再决定。'}
  finally{img.width=img.height=0}
  if(!alive())return;
  const note=document.createElement('p');note.textContent='登记仅用于学习，不会修改原始报警或送审。'+([3,4,5].includes(n)?'请结合连续画面核实本项事件。':'');
  const button=document.createElement('button');button.id='fbConfirm';button.type='button';button.className='pt-btn main';button.textContent='确认存在漏检';
  root.append(note,button);button.onclick=()=>{if(alive()){document.getElementById('modal').close();commit('miss')}}
 })()
}
function detail(el,d,v,r,ctx){
 if(!types[r.project]||!d.learning||!d.saved||r.failed)return;
 const a=r.learn;
 const locked=a?.source==='review'||(r.record&&r.record.originHash===v.hash);
 if(!r.vector){
  el.innerHTML='<small>本项证据不足或已豁免，不计入训练。</small>';return
 }
 if(a?.flag!=null){
  const hint=a.flag?(r.alert?'优先复核':'建议补查'):(r.alert?'建议核对误报':'常规复查');
  const card=document.createElement('div');card.className='fl-signal';
  card.textContent=a.version+' · '+hint+'　复查分 '+Math.round(a.score*100)+'/100';
  card.title='复查分用于排序，保留原始识别结果和证据。';el.append(card)
 }
 if(!['admin','reviewer'].includes(JA.user.role))return;
 const box=document.createElement('div');box.id='ptFeedback';el.append(box);
 if(locked){
  box.innerHTML='<small>学习反馈随复核记录同步 · '+esc(r.record?.status||states[a?.label]||'待复核')+'</small>';return
 }
 const mark=a?.label;
 const opts=[['correct','判断正确'],r.alert?['false','这是误报']:['miss','存在漏检'],['skip','无法判断']];
 box.innerHTML='<div class="fl-title"><b>识别反馈</b><small aria-live="polite">'+(r.busy?'正在保存…':d.learnError?'状态读取失败':mark?'已登记 · '+esc(states[mark]):'仅用于本机学习')+'</small>'+(mark?'<button type="button" data-fb="undo">撤回</button>':'')+'</div><div class="fl-votes">'+opts.map(([k,t])=>'<button type="button" data-fb="'+k+'" aria-pressed="'+(mark===k)+'">'+t+'</button>').join('')+'</div>';
 function redraw(){if(el.isConnected){el.replaceChildren();detail(el,d,v,r,ctx)}}
 async function commit(label){
  if(r.busy||!el.isConnected)return;
  r.busy=true;redraw();
  try{
   await JA.learn('feedback',{batch:d.id,hash:v.hash,project:r.project,label});
   await sync(d);
   ctx.toast(label==='undo'?'已撤回本次反馈':label==='skip'?'已跳过，不计入训练':'反馈已保存，可在学习中心查看训练进度')
  }catch(err){ctx.toast(err.message);await sync(d)}
  finally{r.busy=false;redraw()}
 }
 for(const b of box.querySelectorAll('[data-fb]')){
  b.disabled=!!r.busy;
  b.onclick=()=>b.dataset.fb==='miss'?probe(r,v,ctx,commit):commit(b.dataset.fb)
 }
}
window.T01Feedback={features,home,sync,detail,learnIcon,rise}
})();

