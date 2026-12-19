/* Learning never writes on page load. Only server-returned observations and scores
   are presented here. A candidate has no effect until a release succeeds. */
;(()=>{
'use strict';
const labels=['','客流预警','车辆穿行','持续倒地','肢体冲突','异常聚集','长刀筛查'];
const states={idle:'空闲',running:'训练中',paused:'已暂停',error:'训练出错',candidate:'待发布',published:'已发布',failed:'未通过',dismissed:'已放弃',stale:'已失效'};
const feedback={correct:'判断正确',false:'误报',miss:'漏检',skip:'已跳过',pending:'待反馈'};
const views={precision:'精确率',recall:'召回率',f1:'F1 分数',accuracy:'准确率'};
const marks={
 back:'M20 12H4m7-7-7 7 7 7',refresh:'M4 4v6h6M4 10a8 8 0 1 1 1 7',
 layers:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
 picture:'M4 4h16v16H4zM4 16l5-5 4 4 2-2 5 5M16 8h.1',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 flag:'M5 21V4q3-2 7 0t8 0v9q-4 2-8 0t-7 0',
 train:'M5 5h14v14H5zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z',
 moon:'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
 chart:'M3 3v18h18M7 15l4-5 4 3 6-8',check:'M3 12l6 6 12-12',
 go:'M6 4v16l14-8z',pause:'M8 4v16M16 4v16',stop:'M5 5h14v14H5z',
 file:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h5'
};
const ico=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+marks[k]+'"/></svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const pad=n=>String(n).padStart(2,'0');
const key=n=>labels[n]?pad(n)+' '+labels[n]:'项目待核';
const value=n=>Number.isFinite(n)?n.toLocaleString('zh-CN'):'—';
const rate=n=>Number.isFinite(n)&&n>=0&&n<=1;
const pct=n=>rate(n)?(100*n).toFixed(1)+'%':'—';
const badge=(text,style='')=>'<span class="lc-badge '+style+'">'+esc(text)+'</span>';
const stateTag=k=>badge(states[k]||'状态待核',({published:'good',failed:'bad',error:'bad',paused:'warn',stale:'idle',dismissed:'idle',idle:'idle'})[k]);
const row=(id,text,main=false,disabled=false,icon='')=>'<button type="button" id="'+id+'" class="pt-btn'+(main?' main':'')+'" '+(disabled?'disabled':'')+'>'+(icon?ico(icon):'')+esc(text)+'</button>';
const empty=(title,info)=>'<div class="lc-blank">'+ico('chart')+'<b>'+esc(title)+'</b><p>'+esc(info)+'</p></div>';
const table=(columns,rows,stack=true)=>'<div class="lc-table-wrap"><table'+(stack?' class="lc-list-table"':'')+'><thead><tr>'+columns.map(t=>'<th scope="col">'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(cells=>'<tr>'+cells.map((v,i)=>'<td data-label="'+columns[i]+'"><div>'+v+'</div></td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const options=(values,sel)=>values.map(([v,name])=>'<option value="'+esc(v)+'" '+(String(v)===String(sel)?'selected':'')+'>'+esc(name)+'</option>').join('');
function difference(a,b){
 if(!rate(a)||!rate(b))return '—';
 const d=+(100*(b-a)).toFixed(1);
 return '<span class="'+(d>0?'lc-up':d<0?'lc-down':'')+'">'+(d>0?'+':'')+d.toFixed(1)+'</span>';
}
function confusion(m){
 return m?'真阳 '+value(m.tp)+' · 假阳 '+value(m.fp)+' · 真阴 '+value(m.tn)+' · 假阴 '+value(m.fn):'尚无有效评估';
}
function steps(s){
 const active=s.job?.state==='running'||s.job?.state==='paused';
 const candidate=s.history.some(h=>h.status==='candidate');
 const step=active?(/盲测|验证/.test(s.job?.stage||'')?2:1):candidate?3:s.ready.some(r=>r.ready)?1:0;
 const hint=active?'系统会保留一组新样本，独立比较训练前后的表现。':candidate?'查看本次盲测结果，决定是否启用新的复查建议。':
  step===1?'已有项目满足训练条件。训练后可查看误报和漏检的变化。':
  '在巡查结果中确认对错，帮助 AI 学会哪些画面值得优先复查。';
 return '<section class="lc-intro"><div class="fl-lead"><span class="fl-icon">'+T01Feedback.learnIcon+'</span>'+
  '<div><h2>让 AI 在反馈中持续进步'+T01Feedback.rise+'</h2><p>'+hint+'</p></div></div>'+
  '<ol aria-label="学习步骤">'+['积累反馈','本机训练','独立盲测','审核发布'].map((t,i)=>'<li'+(i===step?' aria-current="step"':'')+'><i>'+(i<step?ico('check'):i+1)+'</i>'+t+'</li>').join('')+'</ol></section>';
}
function counts(s){
 const c=s.counts||{};
 const a=[
  ['layers','有效样本',value(c.total),'跳过 '+value(c.skipped)+' 条'],
  ['picture','去重图片',value(c.images),'按图片内容去重'],
  ['clock','待训练样本',value(c.pending),'看板反馈共 '+value(c.review)+' 条'],
  ['flag','误报 / 漏检',value(c.false)+' / '+value(c.miss),'按反馈标签统计']
 ];
 return '<dl class="pt-card lc-counts">'+a.map(([ic,k,n,t])=>'<div><dt>'+ico(ic)+k+'</dt><dd>'+n+'</dd><small>'+t+'</small></div>').join('')+'</dl>';
}
function task(s,admin,locked){
 const j=s.job||{},ready=s.ready||[],cand=s.history.find(h=>h.status==='candidate');
 const active=['running','paused'].includes(j.state),can=ready.some(r=>r.ready);
 const progress=Number.isFinite(j.pct)?Math.max(0,Math.min(100,j.pct)):null;
 const cancelling=j.stage==='正在取消';
 const main=active?(j.state==='running'?row('learnPause','暂停',false,locked||cancelling,'pause'):row('learnResume','继续训练',true,locked,'go'))+row('learnCancel','取消训练',false,locked||cancelling,'stop')
 :row('learnTrain','开始自主训练',true,locked||!!cand||!can,'go');
 const stage=j.stage||(active?'正在读取任务进度':can?'已具备训练条件':'还需要更多已核实样本');
 return '<section class="pt-card lc-card"><div class="lc-line"><h2>'+ico('train')+'训练任务</h2>'+stateTag(j.state)+'</div>'+
  '<p>本机 CPU 按项目和点位校准复核优先级，训练后自动用留出样本盲测。</p>'+
  '<div class="lc-task" aria-live="polite"><div class="lc-line"><b>'+esc(stage)+'</b>'+(active&&progress!==null?'<b>'+Math.round(progress)+'%</b>':'')+'</div>'+
  (active?'<progress aria-label="训练进度" max="100" '+(progress===null?'':'value="'+progress+'"')+'></progress>':'')+
  '<small>最近训练　'+esc(s.trainedAt||'暂无记录')+'</small></div>'+
  (cand?'<div class="lc-callout"><b>'+esc(cand.id)+' 待审核</b><p>请先核对盲测结果并发布或放弃候选版本，再开始下一轮训练。</p></div>':'')+
  (admin?'<div class="lc-actions">'+main+(cand?row('learnInspect','查看盲测结果'):'')+'</div>':'<small>当前账号可查看进度。训练和版本操作由管理员执行。</small>')+
  '<h3 class="lc-sub">训练条件</h3>'+
  (ready.length?table(['项目','有效','正 / 负','分组','新增','状态'],ready.map(r=>[key(r.project),value(r.total),value(r.positive)+' / '+value(r.negative),value(r.groups),value(r.fresh),badge(r.ready?'可训练':'待补充',r.ready?'good':'idle')+(r.reason?'<small>'+esc(r.reason)+'</small>':'')])):empty('未收到项目统计','请刷新后重试。'))+
  '<small class="lc-note">每项至少 12 个有异常样本和 12 个无异常样本，来自至少 4 组。预留未参与过训练和验证的新组进行盲测。反馈与看板结论仅用于学习复核建议。学习库不保存原图。</small></section>';
}
function settings(s,admin,locked){
 const sch=s.schedule||{},hour=Number.isInteger(sch.hour)?sch.hour:null;
 return '<section class="pt-card lc-card"><div class="lc-line"><h2>'+ico('moon')+'夜间训练</h2>'+badge(sch.enabled?'已开启':'未开启',sch.enabled?'good':'idle')+'</div>'+
  (admin?'<div class="lc-setting"><div><b>每日定时训练</b><small>北京时间，需保持服务运行</small></div><label><input type="checkbox" id="learnNight" '+(sch.enabled?'checked ':'')+(locked?'disabled':'')+'> 启用</label></div>'+
  '<div class="lc-line"><select id="learnHour" aria-label="定时训练时间" '+(locked?'disabled':'')+'>'+options(Array.from({length:24},(_,h)=>[h,pad(h)+':00']),hour)+'</select>'+row('learnSave','保存计划',false,true)+'</div>'
  :'<p>'+(sch.enabled&&hour!==null?'每日 '+pad(hour)+':00 启动，使用北京时间。':'未安排自动训练。')+'</p>')+
  '<small class="lc-note">仅训练具备条件的项目。盲测通过后仍需管理员发布。</small></section>';
}
function released(s,admin,locked){
 return '<section class="pt-card lc-card"><div class="lc-line"><h2>'+ico('check')+'当前版本</h2>'+badge(s.active||'待核','good')+'</div>'+
  '<p>发布后，新批次增加复查建议，原报警、规则、证据和检测器权重保持不变。</p>'+
  (s.current?.length?table(['项目','版本','精确率','召回率','F1'],s.current.map(v=>[key(v.project),esc(v.version),pct(v.metrics?.precision),pct(v.metrics?.recall),pct(v.metrics?.f1)]),false):'')+
  '<small class="lc-note">以上仅为复查建议在留出样本上的表现，不能推断整场准确率。横线表示缺少有效值。</small>'+
  (admin&&s.previous?'<div class="lc-actions">'+row('learnRollback','回退至 '+s.previous,false,locked||['running','paused'].includes(s.job?.state)||s.history.some(h=>h.status==='candidate'))+'</div>':'')+'</section>';
}
function recent(s){
 if(!['admin','reviewer'].includes(window.JA?.user?.role))return '';
 const entries=s.samples||[];
 return '<section class="pt-card lc-card"><div class="lc-line"><h2>'+ico('file')+'近期反馈</h2><small>最近 '+entries.length+' 条</small></div>'+
  (entries.length?'<div class="lc-recent" tabindex="0" aria-label="反馈记录">'+entries.map(v=>'<div class="lc-block"><div class="lc-line"><b>'+key(v.project)+'　'+esc(v.cam||'点位待补')+'</b>'+badge(feedback[v.label]||'待核',({correct:'good',false:'warn',miss:'bad',skip:'idle',pending:'idle'})[v.label])+'</div><small>'+esc(v.at)+' · '+(v.source==='review'?'复核看板':'巡查反馈')+'</small></div>').join('')+'</div>':
   empty('暂无反馈记录','在巡查结果里完成一次反馈，或到复核看板核实提示。'))+'</section>';
}
function trend(series,metric){
 const points=series.slice(0,10).reverse();
 if(!points.some(v=>rate(v.entry.old?.[metric])||rate(v.entry.new?.[metric])))return empty('尚无可绘制的指标','完成一次有效盲测后，这里会显示原版与候选版的实测结果。');
 const compact=matchMedia('(max-width: 680px)').matches,w=compact?315:590,h=188;
 const x=i=>points.length===1?w/2:48+i*(w-74)/(points.length-1);
 const y=k=>12+135*(1-k);
 const axis=[0,.25,.50,.75,1].map(v=>'<line class="lc-axis" x1="44" x2="'+(w-17)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text text-anchor="end" x="38" y="'+(y(v)+4)+'">'+100*v+'%</text>').join('');
 const names=points.map((v,i)=>(compact&&points.length>5&&i!==0&&i!==points.length-1&&((points.length-1-i)%2||i===1))?'':'<text x="'+x(i)+'" y="172" text-anchor="middle">'+esc(v.h.id)+'</text>').join('');
 function line(k,style,name){
  let path='',dots='',linked=false;
  for(const [i,v] of points.entries()){
   const n=v.entry[k]?.[metric];
   if(!rate(n)){linked=false;continue}
   path+=(linked?' L':' M')+x(i)+' '+y(n);linked=true;
   dots+='<circle cx="'+x(i)+'" cy="'+y(n)+'" r="'+(k==='old'?4.6:2.7)+'"><title>'+esc(v.h.id)+' '+name+' '+pct(n)+'</title></circle>';
  }
  return '<g class="'+style+'"><path d="'+path+'"/>'+dots+'</g>';
 }
 return '<div class="lc-key"><span><i></i>当轮原版</span><span><i></i>当轮候选版</span><small>最近 '+points.length+' 轮</small></div>'+
  '<div class="lc-chart"><svg role="img" aria-label="'+views[metric]+'变化趋势，明细见下表" viewBox="0 0 '+w+' '+h+'">'+axis+names+line('old','current','原版')+line('new','trial','候选版')+'</svg></div>'+
  '<small class="lc-note">每轮使用各自的留出样本。同一轮内新旧版本可直接对照，跨轮差异也受样本变化影响。</small>';
}
function comparison(s,admin,locked,ui){
 const list=s.history;
 const byId=list.find(h=>h.id===ui.version)||list.find(h=>h.status==='candidate')||list[0];
 const head='<section class="pt-card lc-card" id="learnCompare"><div class="lc-line"><h2>'+ico('chart')+'自动盲测</h2>';
 if(!byId)return head+'</div>'+empty('还没有训练记录','训练结束后，这里会逐项列出旧版和候选版在留出样本上的表现。')+'</section>';
 const pick='<select id="learnVersion" aria-label="查看训练版本">'+options(list.map(h=>[h.id,h.id+' · '+(states[h.status]||'待核')]),byId.id)+'</select>';
 const r=byId.results||[],candidate=byId.status==='candidate';
 const tableHead=['项目','训练 / 盲测','精确率','召回率','F1','准确率','判定'];
 const pair=(e,k)=>pct(e.old?.[k])+' → '+pct(e.new?.[k]);
 const contents=r.map(e=>[key(e.project),value(e.train)+' / '+value(e.test),...Object.keys(views).map(k=>pair(e,k)),
  badge(!e.test?'样本不足':e.pass?'通过':'未通过',!e.test?'idle':e.pass?'good':'warn')+(e.reason?'<small>'+esc(e.reason)+'</small>':'')]);
 return head+pick+'</div><div class="lc-line"><div class="lc-inline"><b>'+esc(byId.base)+' → '+esc(byId.id)+'</b>'+stateTag(byId.status)+'</div><small>'+esc(byId.at)+'</small></div>'+
  (r.length?table(tableHead,contents)+'<small class="lc-note">每项数据依次为原版 → 候选版。横线表示样本不足或指标无法计算。</small>':empty('本轮没有可对照的结果','请检查有效样本和各项目的训练条件。'))+
  (candidate&&admin?'<div class="lc-actions">'+row('learnPublish','发布 '+byId.id,true,locked||!r.some(x=>x.pass)||s.active!==byId.base,'check')+row('learnDismiss','放弃候选',false,locked)+'</div>':'')+
  (candidate?'<small class="lc-note">发布前请确认各项目的漏检、误报及样本分布。未通过的项目不会替换当前版本。</small>':'')+'</section>';
}
function records(s,ui){
 const ids=labels.slice(1).map((label,i)=>[i+1,pad(i+1)+' '+label]);
 const name=ui.metric;
 const all=s.history.map(h=>({h,entry:h.results?.find(e=>e.project===ui.project)})).filter(v=>v.entry);
 const page=Math.max(0,Math.min(ui.page,Math.ceil(all.length/6)-1));
 const rows=all.slice(page*6,page*6+6).map(({h,entry:r})=>[
  '<b>'+esc(h.id)+'</b><small>'+esc(h.at)+'</small>',value(r.train)+' / '+value(r.test),
  pct(r.old?.[name]),pct(r.new?.[name]),difference(r.old?.[name],r.new?.[name]),
  '<small>原版　'+confusion(r.old)+'</small><small>候选　'+confusion(r.new)+'</small>',stateTag(h.status)]);
 return '<section class="pt-card lc-card" id="learnHistory"><div class="lc-line"><h2>'+ico('clock')+'分项历史</h2><div class="lc-inline"><select id="learnProject" aria-label="项目">'+options(ids,ui.project)+'</select><select id="learnMetric" aria-label="对照指标">'+options(Object.entries(views),name)+'</select></div></div>'+
  (rows.length?trend(all,name)+table(['版本','训练 / 盲测','原版','候选版','变化（百分点）','判定明细','版本状态'],rows)+
   (all.length>6?'<div class="lc-actions lc-pagination">'+row('learnPrev','上一页',false,page===0)+'<span>'+(page+1)+' / '+Math.ceil(all.length/6)+'</span>'+row('learnNext','下一页',false,(page+1)*6>=all.length)+'</div>':''):
   empty('这项还没有训练记录','请选择其他项目，或在积累足够反馈后再训练。'))+
  '<small class="lc-note">07、09 为检索，08 单独手动开启，10 为复核看板。它们不参与上述二分类评估。</small></section>';
}
let dispose;
function away(){dispose?.();dispose=null}
function mount(element,ctx={}){
 away();element.innerHTML='<div id="learnCenter" class="lc"></div>';
 const root=element.querySelector('#learnCenter');
 const $=id=>root.querySelector('#'+id);
 const ui={version:null,project:1,metric:'f1',page:0,edit:null};
 let state=null,timer=0,request=0,done=false,working=false;
 const valid=()=>!done&&root.isConnected;
 const admin=()=>window.JA?.user?.role==='admin';
 function bind(id,fn,ev='onclick'){const el=$(id);if(el)el[ev]=fn}
 function schedule(){
  clearTimeout(timer);
  if(!valid()||working)return;
  if(state?.job?.state==='running')timer=setTimeout(()=>read(true),1800);
  else if(state?.job?.state==='paused')timer=setTimeout(()=>read(true),8000);
 }
 let modelInfo='', modelRequest=0;
 function displayModel(c){
  modelInfo=c?.competition&&!c?.local?'赛事离线模式 · 巡查图片不发往云端':c?.configured?'辅助复查配置 · '+(c.local?'本地 AI':'云端 API')+' · '+c.model:'';
  const hint=$('learnModel');if(hint)hint.textContent=modelInfo;
 }
 function modelChanged(e){modelRequest++;if(valid()&&admin())displayModel(e.detail)}
 function loadModel(){
  if(!admin())return;
  const n=++modelRequest;
  JA.provider('get').then(c=>{if(valid()&&n===modelRequest)displayModel(c)}).catch(()=>{if(valid()&&n===modelRequest)displayModel(null)});
 }
 document.addEventListener('t01-model-change',modelChanged);
 dispose=()=>{done=true;clearTimeout(timer);request++;document.removeEventListener('t01-model-change',modelChanged)};
 function showError(message){
  const p=$('learnAlert');if(!p)return;
  p.textContent=String(message||'操作失败，请稍后重试。');p.hidden=false;
 }
 function choose(){
  const block=$('learnCompare');if(!block)return;
  block.outerHTML=comparison(state,admin(),working,ui);
  bind('learnVersion',e=>{ui.version=e.target.value;choose();$('learnVersion')?.focus({preventScroll:true})},'onchange');
  const id=$('learnVersion')?.value;
  bind('learnPublish',()=>perform('publish',{id},'确定发布 '+id+'？通过盲测的项目将在后续新批次中提供复查建议。'));
  bind('learnDismiss',()=>perform('dismiss',{id},'确定放弃候选版本 '+id+'？本轮记录将保留。'));
 }
 function drawHistory(){
  const el=$('learnHistory');if(!el)return;
  el.outerHTML=records(state,ui);
  bind('learnProject',e=>{ui.project=+e.target.value;ui.page=0;drawHistory();$('learnProject').focus({preventScroll:true})},'onchange');
  bind('learnMetric',e=>{ui.metric=e.target.value;drawHistory();$('learnMetric').focus({preventScroll:true})},'onchange');
  bind('learnPrev',()=>{ui.page--;drawHistory()});
  bind('learnNext',()=>{ui.page++;drawHistory()});
 }
 function edit(){
  ui.edit={enabled:$('learnNight').checked,hour:+$('learnHour').value};
  $('learnSave').disabled=working||(state.schedule?.enabled===ui.edit.enabled&&state.schedule?.hour===ui.edit.hour);
 }
 function draw(){
  if(!valid())return;
  const a=admin(),s=state,focus=root.contains(document.activeElement)?document.activeElement.id:null;
  const scroll=root.querySelector('.lc-recent')?.scrollTop;
  root.innerHTML='<header class="lc-top"><div class="lc-inline">'+row('learnBack','返回巡查',false,false,'back')+'<h1>AI 视觉学习中心</h1></div><div class="lc-actions">'+
   (a?row('learnLocal','接入本地 AI',false,false,'train')+row('learnAPI','模型 API 设置'):'')+row('learnRefresh','刷新',false,working,'refresh')+'</div></header>'+
   '<p id="learnModel">'+esc(modelInfo)+'</p>'+
   '<div id="learnAlert" class="lc-banner bad" role="alert" hidden></div>'+
   (s?steps(s)+counts(s)+'<div class="lc-grid"><div class="lc-column">'+task(s,a,working)+'</div><div class="lc-column">'+released(s,a,working)+settings(s,a,working)+'</div></div>'+
   '<div class="lc-column"><div id="learnCompare"></div><div id="learnHistory"></div>'+recent(s)+'</div>':'<p id="learnLoading" role="status">读取学习记录…</p>');
  bind('learnBack',()=>{away();ctx.back?.()});
  bind('learnAPI',()=>{if(admin())window.T01Provider.settings()});
  bind('learnLocal',()=>{if(admin())window.T01Provider.settings('local')});
  bind('learnRefresh',()=>{loadModel();read()});
  if(!s)return;
  bind('learnTrain',()=>perform('train'));
  bind('learnPause',()=>perform('pause'));
  bind('learnResume',()=>perform('resume'));
  bind('learnCancel',()=>perform('cancel',{},'确定取消本轮训练？当前启用版本将保持不变。'));
  bind('learnRollback',()=>perform('rollback',{id:s.active},'确定从 '+s.active+' 回退至 '+s.previous+'？新批次会使用回退后的复查建议。'));
  bind('learnInspect',()=>{ui.version=null;choose();$('learnCompare').scrollIntoView({block:'start'})});
  bind('learnNight',edit,'onchange');bind('learnHour',edit,'onchange');
  bind('learnSave',()=>perform('schedule',ui.edit));
  if(a&&ui.edit){$('learnNight').checked=ui.edit.enabled;$('learnHour').value=String(ui.edit.hour);edit()}
  choose();drawHistory();
  if(scroll&&root.querySelector('.lc-recent'))root.querySelector('.lc-recent').scrollTop=scroll;
  if(focus)$(focus)?.focus({preventScroll:true});
 }
 function receive(s){
  if(!s||!Array.isArray(s.history)||!s.job||!s.counts)throw Error('未收到完整学习记录，请刷新。');
  if(!state||state.history[0]?.id!==s.history[0]?.id){
   ui.version=null;ui.page=0;
   ui.project=s.history.flatMap(h=>h.results||[]).find(r=>r.test>0)?.project||1;
  }
  state=s;
 }
 async function read(quiet=false){
  if(!valid()||working)return;
  const id=++request;clearTimeout(timer);
  const b=$('learnRefresh');if(b&&!quiet)b.disabled=true;
  try{
   const s=await JA.learn('status');
   if(!valid()||id!==request)return;
   receive(s);draw();
  }catch(e){
   if(!valid()||id!==request)return;
   if(b)b.disabled=false;
   if($('learnLoading'))$('learnLoading').hidden=true;
   showError((state?'本次刷新失败，仍显示上次记录。':'无法读取学习状态。')+e.message);
  }finally{if(id===request)schedule()}
 }
 async function perform(op,payload={},question){
  if(!valid()||!admin()||working||!state||question&&!window.confirm(question))return;
  ++request;clearTimeout(timer);working=true;draw();
  try{
   const s=await JA.learn(op,payload);
   if(!valid())return;
   if(op==='schedule')ui.edit=null;
   receive(s);working=false;draw();
   const note={schedule:'训练计划已保存',train:'已提交训练任务',pause:'任务已暂停',resume:'已恢复训练',cancel:'已提交取消请求',publish:'版本已发布',dismiss:'已放弃候选版本',rollback:'已回退版本'};
   ctx.toast?.(note[op]);
  }catch(e){
   if(!valid())return;
   working=false;draw();showError(e.message);ctx.toast?.(e.message);
  }finally{schedule()}
 }
 draw();read();loadModel();
}
window.T01LearnCenter={mount,away};
})();

