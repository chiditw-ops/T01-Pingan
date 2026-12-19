/* Unified intake, local inference, and review. The duty database only receives
   compact summaries and evidence explicitly submitted by an operator. */
(()=>{
'use strict';
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const paths={
 up:'M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
 folder:'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2zM4 10h16',
 view:'M2 12q10-16 20 0-10 16-20 0zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7', close:'M6 6l12 12M18 6 6 18',
 go:'M4 12h16m-6-6 6 6-6 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 shield:'M12 2L3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
 tune:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 scan:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M2 12h20M8 8v8m8-8v8',
 pic:'M3 5h18v14H3zM3 16l6-7 6 7 3-3 3 3M17 8h-1',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 flag:'M5 21V4q3-2 7 0t7 0v10q-3 2-7 0t-7 0',
 doc:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h5',
 tick:'M4 12l5 5L20 6',refresh:'M4 4v6h6M4 10a8 8 0 1 1 1 7',
 full:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',lens:'M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0'
};
const ic=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+paths[k]+'"/></svg>';
const art='<svg class="pt-art" aria-hidden="true" viewBox="0 0 240 160"><defs><linearGradient id="pt-sky" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#e6e2ff"/><stop offset="1" stop-color="#b4a6ff"/></linearGradient><linearGradient id="pt-plum" x2=".9" y2=".7"><stop stop-color="#8963ff"/><stop offset="1" stop-color="#4d24d6"/></linearGradient></defs><ellipse cx="120" cy="143" rx="85" ry="7" fill="#6d44e5" opacity=".10"/><g transform="rotate(13 122 90)"><rect x="70" y="25" width="126" height="104" rx="13" fill="#ad9af5"/><rect x="72" y="22" width="126" height="104" rx="13" fill="white" stroke="#cfc3ff"/><rect x="79" y="29" width="112" height="90" rx="8" fill="#c0ede7"/></g><g transform="rotate(-9 119 84)"><rect x="42" y="26" width="133" height="106" rx="13" fill="#9884dd"/><rect x="42" y="22" width="133" height="106" rx="13" fill="white" stroke="#c8bcf8"/><rect x="49" y="29" width="119" height="92" rx="8" fill="url(#pt-sky)"/><circle cx="139" cy="51" r="11" fill="#fff6bb"/><path d="M49 88l28-21 22 14 24-19 45 32v17q0 10-8 10H57q-8 0-8-8Z" fill="#9880ed"/><path d="M49 108l47-21 28 12 22-9 22 13v10q0 8-8 8H57q-8 0-8-8Z" fill="#6545cd"/><path d="M64 57V45h13m63 0h13v12M64 94v12h13m63 0h13V94" stroke="white" fill="none" stroke-width="3" stroke-linecap="round"/></g><circle cx="172" cy="111" r="31" fill="#fff"/><circle cx="172" cy="111" r="27" fill="url(#pt-plum)"/><path d="M172 124V99m-10 10 10-10 10 10" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="5"/><path fill="#7852ed" d="M32 51q2 10 11 12-9 1-11 12-2-11-11-12 9-2 11-12M196 14q2 13 13 15-11 2-13 15-2-13-13-15 11-2 13-15"/><circle cx="212" cy="77" r="4" fill="#4bcdb6"/></svg>';
const labels=['','客流密度','车辆穿行','持续倒地','肢体冲突','异常聚集','长刀筛查','跨点检索','遮面与包裹','描述查图'];
const auto=[1,2,3,4,5,6,7,9],priority=[3,4,6,5,2,1,7,9];
const modeText={all:'全部图片',alert:'有提示',blocked:'待补证据',error:'分析失败'};
const isTime=v=>Number.isInteger(v.t)&&!!v.cam;
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const btn=(key,txt,glyph,cl='')=>'<button type="button" id="'+key+'" class="pt-btn '+cl+'" aria-label="'+esc(txt)+'" title="'+esc(txt)+'">'+(glyph?ic(glyph):'')+'<span>'+esc(txt)+'</span></button>';
const on=(key,fn)=>{if($(key))$(key).onclick=fn};
const all=(sel,fn)=>document.querySelectorAll('#pt '+sel).forEach(e=>e.onclick=()=>fn(e));
let ctx,page='home',batch=null,draft=null,selected=auto.slice(),custom=false,active=0,chosen=0,filter='all',word='',zoom=1,boxes=true,task=null,screen=0,historyData=null,records=null,uploadBusy=false;
const live=()=>$('pt')?.isConnected===true;
const isViewer=()=>!ctx.canSubmit();
function root(html,kind=''){
 if(!live())return;
 ++screen;$('pt').className='patrol '+kind;$('pt').innerHTML=html
}
function mount(c){
 ctx=c;T01Provider.init(ctx);$('desk').innerHTML='<div id="pt"></div>';
 paint()
}
function away(){T01LearnCenter.away();++screen}
function paint(){
 if(!live())return;
 if(task)return progress();
 if(page==='learn')return learn();
 if(page==='results'&&batch){results();syncRecords(batch);refreshLearning(batch);return}
 if(page==='preview'&&draft)return preview();
 home()
}
function announce(msg){
 const t=$('patrolIssue');if(t){t.hidden=false;t.textContent=msg;t.scrollIntoView({block:'nearest'})}else ctx.toast(msg)
}
function routeHome(){if(live())paint();else location.hash='#home'}
function back(){page=batch?'results':'home';routeHome()}
function showHome(){
 if(task||uploadBusy)return;
 if(page==='preview'&&draft&&!confirm('返回首页会取消这次选图，确定继续吗？'))return;
 draft=null;page='home';routeHome();window.scrollTo(0,0)
}
function bindRecord(d,r,rec){
 const {image,clips,context,...data}=rec;
 for(const i of r.group.indices){
  const related=d.items[i].results.find(x=>x.project===r.project);
  if(related.record&&related.record.id!==data.id&&d.items[i].hash!==data.originHash)continue;
  if(related.record?.id===data.id&&related.record.log.length>data.log.length)continue;
  related.record=data
 }
}
async function syncRecords(d){
 if(!d.groups.length)return;
 try{
  const rows=await JA.list(d.captured);
  if(d!==batch)return;
  const current=d.items[active]?.results.find(r=>r.project===chosen),prior=current?.record;
  const key=(p,c,t,h,a)=>JSON.stringify([p,c,t,h,a]);
  const lookup=new Map(rows.filter(r=>r.date===d.captured).map(r=>[key(r.project,r.cam,r.time,r.originHash,r.title),r]));
  for(const v of d.items)if(isTime(v))for(const r of v.results)if(r.group){
   const rec=lookup.get(key(r.project,v.cam,ctx.clock(v.t),v.hash,r.title));
   if(rec)bindRecord(d,r,rec)
  }
  if($('ptDetail')&&current&&prior!==current.record)detail(current)
 }catch{if(d===batch&&$('ptDetail'))ctx.toast('复核状态同步失败，请到复核看板核对。')}
}
function learn(){
 page='learn';root('','pt-learning-view');
 T01LearnCenter.mount($('pt'),{back:showHome,toast:ctx.toast});
 window.scrollTo(0,0)
}
async function refreshLearning(d){
 if(!d.learning||!d.saved)return;
 await T01Feedback.sync(d);
 if(d===batch&&$('patrolResults')&&$('ptDetail')&&page==='results'){
  const r=d.items[active]?.results.find(z=>z.project===chosen);
  if(r&&!r.busy)updateFeedback(r)
 }
}
function updateFeedback(r){
 const target=$('flHere');
 if(!target)return;
 target.replaceChildren();T01Feedback.detail(target,batch,batch.items[active],r,ctx)
}
function home(){
 T01LearnCenter.away();
 page='home';
 const links='<div class="pt-quick"><a href="#09">'+ic('lens')+'描述查图</a><a href="#07">'+ctx.icon(7)+'跨点检索</a><a href="#10">'+ctx.icon(10)+'复核看板</a></div>';
 root('<div class="pt-head"><div><h1>智能巡查</h1><span class="pt-local">'+ic('shield')+'本机分析<span id="ptPolicy"></span></span></div><button type="button" id="ptLearnMini">AI 视觉学习 <span aria-hidden="true">↗</span></button>'+links+'</div>'+
 '<section id="patrolStats" class="pt-stats" aria-label="巡查概况"></section>'+
 (batch?'<div class="pt-resume"><b>'+esc(batch.name)+'</b><span>'+batch.items.length+' 张 · '+batch.groups.length+' 组提示</span>'+btn('resumePT','返回本批结果','go','slim')+btn('forgetPT','结束批次','close','slim')+'</div>':'')+
 (!isViewer()?'<section id="pt-intake"><div class="pt-drop" id="ptDrop">'+art+'<div><h2>上传图片，开始 AI 巡查</h2><p>拖入照片，或一次选择整个文件夹</p><div class="pt-row">'+btn('pickPT','选择图片','up','main')+btn('folderPT','导入文件夹','folder')+'</div><small>JPG、PNG、WebP  ·  单张最多 15 MB  ·  每批最多 60 张</small></div></div><aside id="ptModes"></aside></section>'+inputs():'<div class="pt-resume">当前为只读账号，可在复核看板浏览已送审记录。<a href="#10">进入复核看板</a></div>')+
 '<div id="patrolIssue" role="alert" hidden></div><section id="ptLearning" class="pt-card pt-learning"></section><div class="pt-pair"><section id="patrolHistory" class="pt-card">正在读取最近批次…</section><section id="ptPending" class="pt-card">正在读取待复核记录…</section></div>');
 T01Feedback.home($('ptLearning'),learn);on('ptLearnMini',learn);
 const badge=$('ptPolicy');
 if(!isViewer())JA.provider('get').then(c=>{if(badge?.isConnected)badge.textContent=c.competition?' · 赛事离线':' · 非参赛'}).catch(()=>{});
 if(!isViewer()){modes();fileControls()}
 on('resumePT',back);on('forgetPT',()=>{if(!confirm('结束后将释放本批原图和未送审结果。已保存的批次摘要、送审记录会保留。'))return;ctx.release(batch.id);batch=null;home()});
 stats();loadHistory()
}
function modes(){
 $('ptModes').innerHTML='<div class="pt-row between"><h3>分析模式</h3>'+ic('tune')+'</div><div class="pt-switch">'+['智能综合','自定义'].map((l,i)=>'<button type="button" data-mode="'+i+'" aria-pressed="'+(+custom===i)+'">'+l+'</button>').join('')+'</div>'+
 (custom?'<div class="pt-picks">'+auto.map(j=>'<label><input type="checkbox" value="'+j+'" '+(selected.includes(j)?'checked':'')+'>'+labels[j]+'</label>').join('')+'</div>':'<p>一次完成六项初筛，同时建立图片检索索引。</p><div class="pt-picks">'+auto.slice(0,6).map(j=>'<span>'+ctx.icon(j)+labels[j]+'</span>').join('')+'</div>')+
 '<small>遮面与包裹默认关闭，需在 <a href="#08">08 专业页</a> 指定点位和时段。</small>';
 all('[data-mode]',el=>{custom=el.dataset.mode==='1';if(!custom)selected=auto.slice();modes()});
 $('ptModes').onchange=()=>{selected=[...$('ptModes').querySelectorAll('input:checked')].map(x=>+x.value);if(!selected.length)ctx.toast('请至少选择一个项目')}
}
function stats(){
 if(!$('patrolStats'))return;
 const today=historyData?.today;
 $('patrolStats').innerHTML=[['今日分析',today?.images,'张','pic'],['今日提示',today?.events,'组','flag'],['待复核',records?.filter(x=>x.status==='待复核').length,'条','clock'],['已处置',records?.filter(x=>x.status==='已处置').length,'条','tick']].map(([label,v,unit,k],i)=>'<button type="button" data-stat="'+i+'" title="'+(i<2?'本账号今日保存的批次':'最近 150 条及更早未结记录')+'"><i>'+ic(k)+'</i><span>'+label+'<b>'+(v??'—')+'<small>'+unit+'</small></b></span></button>').join('');
 all('[data-stat]',el=>{if(+el.dataset.stat<2)$('patrolHistory').scrollIntoView({block:'center',behavior:'smooth'});else location.hash='#10'})
}
async function loadHistory(){
 const stamp=screen;
 const [h,l]=await Promise.allSettled([JA.patrolList(),JA.list()]);
 if(stamp!==screen||!$('patrolHistory'))return;
 historyData=h.value??null;records=l.value??null;stats();
 const list=historyData?.batches||[];
 $('patrolHistory').innerHTML='<div class="pt-row between"><h2>最近分析</h2>'+btn('ptReload','刷新','refresh','slim')+'</div>'+
 (!historyData?'<p role="alert">批次读取失败，请刷新重试。</p>':list.length?'<div class="pt-scroll">'+list.map(b=>'<button type="button" class="pt-log" data-open-batch="'+esc(b.id)+'"><i>'+ic('pic')+'</i><span><b>'+esc(b.name)+'</b><small>'+esc(b.created?.slice(0,16))+'　·　'+b.total+' 张</small></span><em>'+b.events+' 组提示</em>'+ic('right')+'</button>').join('')+'</div>':'<div class="pt-empty">'+ic('pic')+'<div><b>暂无分析记录</b><small>完成首批分析后，可在这里查看摘要。</small></div></div>');
 const tickets=records?.filter(x=>x.status==='待复核')||[];
 $('ptPending').innerHTML='<div class="pt-row between"><h2>待复核</h2><a href="#10">事件中心 →</a></div>'+
 (!records?'<p role="alert">复核队列读取失败，请刷新。</p>':tickets.length?'<div class="pt-scroll">'+tickets.slice(0,12).map(x=>'<button type="button" class="pt-log" data-review="'+esc(x.id)+'"><i>'+ic('flag')+'</i><span><b>'+esc(x.title)+'</b><small>'+esc(x.cam+' · '+x.date+' '+x.time)+'</small></span>'+ic('right')+'</button>').join('')+'</div>':'<div class="pt-empty">'+ic('tick')+'<div><b>暂无待复核事件</b><small>人工送审的提示会进入复核队列。</small></div></div>');
 on('ptReload',async e=>{e.currentTarget.disabled=true;await loadHistory()});
 all('[data-review]',el=>review(el.dataset.review));all('[data-open-batch]',el=>openBatch(el.dataset.openBatch))
}
function review(record){JA.focusReview=record;location.hash='#10'}
async function openBatch(key){
 if(batch?.id===key){back();return}
 const stamp=screen;
 try{
  const d=await JA.patrolRead(key);if(stamp!==screen||!live())return;
  ctx.popup('批次摘要','<div class="pt-dialog"><h3>'+esc(d.name)+'</h3><p>'+esc(d.captured)+'　·　'+d.items.length+' 张　·　'+d.events+' 组提示</p><p>仅保存分析摘要。重新选取同一组原图并核对文件摘要后，可以重新分析。</p>'+
   (!isViewer()?'<label class="pt-file">匹配原图并重新分析<input type="file" multiple id="ptReloadFiles" accept="image/jpeg,image/png,image/webp"></label>':'')+
   d.items.map(v=>'<details><summary>'+esc(v.name)+' · '+v.results.filter(r=>r.alert).length+' 项提示</summary>'+v.results.map(r=>'<p>'+labels[r.project]+'　'+esc(r.title)+(r.blocked?' · 证据不足':'')+'</p>').join('')+'</details>').join('')+'</div>',true);
  if($('ptReloadFiles'))$('ptReloadFiles').onchange=async e=>{const files=[...e.target.files];if(files.length){$('modal').close();await intake(files,d)}}
 }catch(e){ctx.toast(e.message)}
}
function inputs(){return '<input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" id="patrolFiles"><input type="file" hidden multiple webkitdirectory directory id="patrolFolder">'}
function fileControls(){
 on('pickPT',()=>$('patrolFiles').click());on('folderPT',()=>$('patrolFolder').click());
 for(const k of ['patrolFiles','patrolFolder'])$(k).onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)intake(files,null,k==='patrolFolder')};
 const zone=$('ptDrop');if(!zone)return;
 zone.ondragover=e=>{e.preventDefault();zone.classList.add('pt-over')};
 zone.ondragleave=()=>zone.classList.remove('pt-over');
 zone.ondrop=e=>{e.preventDefault();zone.classList.remove('pt-over');const files=[...e.dataTransfer.files];if([...e.dataTransfer.items].some(v=>v.webkitGetAsEntry?.()?.isDirectory))return announce('导入文件夹请使用“导入文件夹”按钮。');intake(files)}
}
const hashFile=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
async function intake(list,saved=null,dir=false){
 if(uploadBusy||task||isViewer())return;
 if(!(saved?.projects||selected).length)return announce('请先选择要分析的项目。');
 const stamp=screen,previous=page==='preview'?draft:null;
 const incoming=dir?list.filter(f=>/\.(jpe?g|webp|png)$/i.test(f.name)):list;
 if(!incoming.length)return announce('请选取 JPG、PNG 或 WebP 图片。');
 if(incoming.length+(previous?.items.length||0)>60)return announce('每批最多 60 张照片，请拆分后导入。');
 if(saved&&incoming.length!==saved.items.length)return announce('照片数量与历史批次不同。请选取同一组原图。');
 const items=previous?.items.slice()||[],known=new Set(items.map(x=>x.hash)),names=new Set(items.map(x=>x.name));
 uploadBusy=true;
 const status=$('patrolIssue');if(status){status.hidden=false;status.textContent='正在本机核对图片和文件摘要…'}
 try{
  for(const file of incoming){
   if(stamp!==screen||!live())return;
   if(!file.size||file.size>15*1024*1024||!/^image\/(jpeg|png|webp)$/i.test(file.type)||!/\.(jpe?g|webp|png)$/i.test(file.name)||/[/\\:\x00-\x1f]/.test(file.name)||file.name.length>255)throw Error(file.name+' 格式或大小不符合要求。');
   const hash=await hashFile(file);
   if(!window.fixtureHashes||window.fixtureHashes.includes(hash))throw Error('检测到合成样本或原图校验不可用，已停止导入。');
   if(known.has(hash))throw Error('图片内容重复，未导入本次选择。请移除重复图 '+file.name);
   if(names.has(file.name))throw Error('存在同名文件，请分别命名后再导入。');
   known.add(hash);names.add(file.name);
   const meta=saved?.items.find(x=>x.hash===hash);if(saved&&!meta)throw Error('原图摘要不一致，无法匹配此批次。');
   const m=file.name.match(/(东门|中庭|西巷|北口)[_-]([01]\d|2[0-3])([0-5]\d)([0-5]\d)(?:[._-]|$)/);
   const v={file,hash,name:file.name,cam:meta?meta.cam:m?m[1]:'',t:meta?meta.t:m?Number(m[2])*3600+Number(m[3])*60+Number(m[4]):null,raw:{}};
   const b=await createImageBitmap(file);
   try{
    if(b.width*b.height>42000000||Math.max(b.width/b.height,b.height/b.width)>8)throw Error(file.name+' 尺寸过大或长宽比超限。');
    v.thumb=ctx.resize(b,154);
   }finally{b.close()}
   items.push(v)
  }
  if(stamp!==screen||!live())return;
  if(saved){selected=saved.projects.slice();custom=selected.length!==auto.length}
  draft={items,name:previous?.name||saved?.name||'巡查 '+new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).replace('/','月').replace(' ','日 '),captured:previous?.captured||saved?.captured||ctx.date(),consent:false,learning:previous?.learning??(saved?saved.items.some(v=>v.results.some(r=>r.x)):true),projects:selected.slice(),omitted:(previous?.omitted||0)+list.length-incoming.length};
  page='preview';preview()
 }catch(e){if(stamp===screen)announce(e.name==='InvalidStateError'?'存在损坏或无法解码的图片，请核对原文件。':e.message)}
 finally{uploadBusy=false}
}

function preview(){
 const d=draft;
 root('<div id="patrolReview"><div class="pt-head"><div>'+btn('ptDiscard','返回首页','left','slim')+'<h1>核对本批图片</h1></div><div>'+btn('pickPT','添加图片','plus')+'</div></div>'+inputs()+
 '<section class="pt-card"><div class="pt-form"><label>批次名称<input id="patrolName" maxlength="48" value="'+esc(d.name)+'"></label><label>拍摄日期<input type="date" id="patrolDate" max="'+ctx.date()+'" value="'+esc(d.captured)+'"></label><label>批量补充缺失点位<select id="applyCam">'+options('','请选择点位')+'</select></label></div>'+
 '<p>已选 '+d.items.length+' 张'+(d.omitted?'，跳过 '+d.omitted+' 个非图片文件':'')+'　·　'+d.projects.map(p=>labels[p]).join('、')+'</p>'+
 '<p class="pt-note">照片名如「东门_103025.jpg」会自动读取点位与时刻。普通图片可直接初筛，未标明时间和点位的图片不参与连续判断或送审。</p>'+
 '<div id="ptList">'+d.items.map((v,i)=>'<div class="pt-item"><div class="pt-thumbnail"></div><b>'+esc(v.name)+'</b><select aria-label="第 '+(i+1)+' 张点位">'+options(v.cam,'点位未知')+'</select><input aria-label="第 '+(i+1)+' 张时间" type="time" step="1" value="'+(v.t===null?'':ctx.clock(v.t))+'"><button type="button" title="移除" aria-label="移除第 '+(i+1)+' 张" data-remove="'+i+'">'+ic('close')+'</button></div>').join('')+'</div>'+
 (d.projects.some(p=>p<=6)?'<div class="fl-consent"><label><input type="checkbox" id="patrolLearning" '+(d.learning?'checked':'')+'>允许本批参与本机学习</label><small>保存识别统计量，收到授权反馈或复核结论后才训练。学习库不保存图像。取消勾选不影响基础分析。</small></div><div id="pvBatch"></div>':'')+
 '<div class="pt-confirm"><label><input type="checkbox" id="patrolConsent" '+(d.consent?'checked':'')+'>我已获授权，图片不含真实监控素材，拍摄日期与已填时刻准确。<small>本机记录文件名、摘要与分析结论。原图随页面关闭释放，送审后另存证据截图。</small></label>'+btn('patrolStart','开始 AI 分析','scan','main')+'</div><div id="patrolIssue" role="alert" hidden></div></section></div>');
 fileControls();
 const list=[...document.querySelectorAll('.pt-item')];
 list.forEach((el,i)=>{
  const v=d.items[i];el.firstElementChild.append(v.thumb);
  el.querySelector('select').onchange=e=>{v.cam=e.target.value};
  el.querySelector('input').oninput=e=>{const t=e.target.value;v.t=t?Math.floor(e.target.valueAsNumber/1000):null}
 });
 $('applyCam').onchange=e=>{if(e.target.value){d.items.forEach((v,i)=>{if(!v.cam)v.cam=list[i].querySelector('select').value=e.target.value});e.target.value=''}};
 $('patrolName').oninput=e=>d.name=e.target.value;$('patrolDate').oninput=e=>d.captured=e.target.value;
 $('patrolConsent').onchange=e=>d.consent=e.target.checked;
 if($('patrolLearning'))$('patrolLearning').onchange=e=>d.learning=e.target.checked;
 if($('pvBatch'))T01Provider.preview($('pvBatch'),d);
 const drop=()=>{draft=null;home()};
 on('ptDiscard',drop);all('[data-remove]',el=>{d.items.splice(+el.dataset.remove,1);d.items.length?preview():drop()});
 on('patrolStart',()=>start(d))
}
function options(cam,fallback){return '<option value="">'+fallback+'</option>'+ctx.cams.map(c=>'<option '+(c===cam?'selected':'')+'>'+c+'</option>').join('')}
function validate(d){
 if(!d.name.trim()||d.name.length>48)return '请填写批次名称。';
 if(!d.captured||d.captured>ctx.date()||d.captured<'1900-01-01')return '请核对照片的实际拍摄日期。';
 const times=new Set();
 for(const v of d.items){
  if(v.t!==null&&(!Number.isInteger(v.t)||Date.parse(d.captured+'T'+ctx.clock(v.t)+'+08:00')>Date.now()))return v.name+' 的拍摄时间晚于当前北京时间，请核对拍摄日期和时刻。';
  if(!isTime(v))continue;
  const code=v.cam+v.t;
  if(times.has(code))return '同点位同一秒存在多张图，请核对时刻或移除重复项。';
  times.add(code)
 }
 if(!d.consent)return '开始前请先确认图片来源和采集信息。'
}
function progress(){
 root('<section class="pt-card pt-running" id="patrolProgress"><div id="ptNow"></div><div><small>本机 AI 分析</small><h2 id="ptStep">正在准备模型</h2><progress id="ptMeter" value="0" max="1"></progress><p id="ptStepDetail" role="status"></p><div class="pt-row">'+btn('ptCancel','取消分析','close')+'</div></div></section>');
 on('ptCancel',e=>{task?.controller.abort();e.currentTarget.disabled=true;e.currentTarget.textContent='正在取消…'});
 if(task)measure(task)
}
function measure(t){
 if(!$('ptMeter')||task!==t)return;
 $('ptStep').textContent='正在分析 '+(t.index+1)+' / '+t.d.items.length+' 张';
 $('ptMeter').value=(t.index+t.part)/t.d.items.length;
 const v=t.d.items[t.index];
 $('ptStepDetail').textContent=v.name+'　·　'+(t.label||'正在解码');
 if(v.img&&$('ptNow').dataset.key!==v.hash){$('ptNow').dataset.key=v.hash;$('ptNow').replaceChildren(ctx.resize(v.img,570))}
}
function failures(b){return b.items.some(v=>v.results.some(r=>r.failed))}
async function start(d,retry=false){
 if(task||uploadBusy||isViewer())return;
 delete d.apiError;
 const error=validate(d);if(error)return announce(error);
 if(!retry&&batch&&(!batch.saved||batch.items.some(v=>v.results.some(r=>r.alert&&!r.record)))&&!confirm('开始后会替换上批未保存的图片和初筛结果。已送审记录和已存摘要会保留。继续吗？'))return;
 const stamp=performance.now();
 d={...d,name:d.name.trim(),id:d.id||id(),projects:d.projects.slice(),items:d.items.map(v=>({...v,raw:{...v.raw}})).sort((a,b)=>(a.t??86400)-(b.t??86400))};
 const cap=d.items.length>20?960:1440;
 const t=task={d,index:0,controller:new AbortController(),part:0};const signal=t.controller.signal;
 if(live()){progress();window.scrollTo(0,0)}
 try{
  for(let i=0;i<d.items.length;i++){
   signal.throwIfAborted();
   const v=d.items[i];t.index=i;t.part=0;t.label='';measure(t);
   if(!v.img||v.cap!==cap){
    const bmp=await createImageBitmap(v.file);
    try{v.img=ctx.resize(bmp,cap);v.cap=cap;v.captureQuality=ctx.prepare(v.img,v.file,bmp.width,bmp.height)}finally{bmp.close()}
   }
   const sequence=isTime(v)&&d.items.some(x=>x!==v&&x.cam===v.cam&&isTime(x));
   const ids=d.projects.filter(p=>!retry||!v.raw[p]||v.raw[p].error);
   if(ids.length){
    t.label=labels[ids[0]];measure(t);
    const out=await patrolDetect(v.img,ids,{sequence,signal,onProgress(_p,k,total){t.part=k/total;t.label=k<total?labels[ids[k]]:'汇总本图';measure(t)}});
    Object.assign(v.raw,out)
   }
   signal.throwIfAborted()
  }
  evaluate(d);
  if(!retry){
   try{
    await T01Provider.review(d,signal,(i,label)=>{
     if(!$('ptMeter'))return;
     $('ptStep').textContent='模型 API 复查 '+(i+1)+' / '+d.items.length+' 张';
     $('ptStepDetail').textContent=d.items[i].name+' · '+label;
     $('ptMeter').value=i/d.items.length;
     $('ptNow').replaceChildren(ctx.resize(d.items[i].img,570));
     $('ptCancel').querySelector('span')?.replaceChildren('停止外部复查')
    })
   }catch(e){if(!signal.aborted)d.apiError='模型复查未完成，本机结果已保留。'}
   if(signal.aborted)d.apiError='已停止外部复查，本机结果已保留。'
  }
  if($('ptCancel'))$('ptCancel').disabled=true;
  if($('ptStep'))$('ptStep').textContent='正在汇总结果';
  d.elapsed=Math.round(performance.now()-stamp)+(retry?d.elapsed:0);
  if(batch&&batch.id!==d.id)ctx.release(batch.id);
  batch=d;draft=null;filter='all';word='';boxes=true;zoom=1;page='results';chosen=0;active=ordered()[0]??0;
  if(!failures(batch))await persist(d);
  active=ordered()[0]??0
 }catch(e){
  if(!signal.aborted)ctx.toast('分析未完成。'+e.message);
  if(!retry&&draft){draft.consent=false;page='preview'}
 }finally{task=null;if(live())paint()}
}
function evaluate(d){
 d.groups=[];d.series={};
 d.items.forEach(v=>v.results=[]);
 for(const project of d.projects){
  const series=d.series[project]=d.items.map((v,index)=>{
   const z=v.raw[project];
   return {name:v.name,hash:v.hash,img:v.img,cam:v.cam||'未提供',day:d.captured,batch:d.name,patrolId:d.id,index,
    t:v.t??0,inferred:!isTime(v),inputCap:v.cap,captureQuality:v.captureQuality,...z,boxes:structuredClone(z.boxes||[])}
  });
  // Never span a failed decode or a gap with invented time values.
  const points=new Map();
  for(const f of series){
   const key=f.inferred?'solo'+f.index:f.cam;
   if(!points.has(key))points.set(key,[[]]);
   const chunks=points.get(key);
   if(f.error){
    d.items[f.index].results.push({project,failed:true,blocked:true,title:'分析失败',detail:f.error,alert:false,boxes:[],hits:[]});chunks.push([]);continue
   }
   chunks.at(-1).push(f)
  }
  for(const blocks of points.values())for(const seq of blocks){
   if(!seq.length)continue;
   if([3,4].includes(project))actionSequence(seq,project);
   const prefs=ctx.readPref(seq[0].cam,project);
   let last=null;
   seq.forEach((f,j)=>{
    const item=d.items[f.index];
    const r=project===7||project===9?{title:f.boxes.length+' 个外观候选',detail:'本批次图片可按外观检索，仅供比对。',alert:false,hits:[],metrics:[]}:evaluateJA(project,seq,j,prefs);
    const only=seq.length===1;
    let blocked=false,hint='';
    if(f.inferred){blocked=true;hint='缺少点位或拍摄时刻，限单图初筛。'}
    if(only&&[3,4,5].includes(project)&&!r.quality?.density&&!f.actionScene){
     blocked=true;hint+=({3:'需连续照片核对卧姿时长。',4:'需相邻照片核对动作。',5:'需连续照片判断人数变化。'})[project];
     r.title=project===3&&f.boxes.some(o=>o.kind==='倒地')?'疑似卧姿 · 待补图':project===5?'区内 '+r.quality.inside+' 人 · 待补图':'待补连续图';
    }else if(project===4&&(r.motionReview||r.alert&&!r.continuity?.complete)){
     blocked=true;hint=r.motionReview?'需补充稳定角度的原图。':'送审需同点位前后各 5 张。'
    }else if(project===3&&!r.alert&&f.boxes.some(o=>o.kind==='倒地'||o.motionReset)){
     blocked=true;hint='需核实后续的连续卧姿。'
    }
    if(r.quality?.blocked){blocked=true;hint+=r.quality.reasons.join('、')+'。'}
    const outcome={...r,project,blocked,hint,boxes:f.boxes,seq,j,prefs,ms:f.ms||0,detail:hint+(r.detail||'')};
    const prior=item.resultsBefore?.find(o=>o.project===project&&o.title===outcome.title);
    if(prior?.record)outcome.record=prior.record;
    if(d.learning)outcome.vector=T01Feedback.features(outcome);
    item.results.push(outcome);
    if(!r.alert){last=null;return}
    const gap=({1:60,2:5,3:5,4:5,5:30,6:0})[project];
    if(!last||last.title!==r.title||(r.sequenceCut&&!r.quality?.density)||r.gather?.cut||j===0||f.t-seq[j-1].t>gap){
     last={cam:item.cam,project,title:r.title,indices:[]};d.groups.push(last)
    }
    last.indices.push(f.index);outcome.group=last;
   })
  }
 }
 for(const v of d.items){delete v.resultsBefore}
}
function summary(d){
 return {id:d.id,name:d.name,captured:d.captured,projects:d.projects,events:d.groups.length,elapsed:d.elapsed,
 items:d.items.map(v=>({name:v.name,hash:v.hash,cam:v.cam,t:v.t,results:v.results.map(r=>({project:r.project,title:r.title.slice(0,140),alert:!!r.alert,blocked:!!r.blocked,...(r.vector?{x:r.vector}:{})}))}))}
}
async function persist(d){
 try{await JA.patrolSave(summary(d));d.saved=true;d.saveError='';await T01Feedback.sync(d)}
 catch(e){d.saved=false;d.saveError=e.message}
}

function badge(v){
 if(v.results.some(r=>r.alert))return 'alert';
 if(v.results.some(r=>r.failed))return 'error';
 return v.results.some(r=>r.blocked)?'blocked':'normal'
}
function accept(v,k){return k==='all'||v.results.some(r=>k==='error'?r.failed:r[k])}
function ordered(){
 const score=v=>Math.min(20,...v.results.map(r=>{
  if(r.alert)return priority.indexOf(r.project)-(r.learn?.flag ? .35 : 0);
  return r.learn?.flag?8:r.failed?12:r.blocked?16:20
 }));
 return batch.items.map((v,i)=>({i,r:score(v)})).filter(o=>accept(batch.items[o.i],filter)).sort((a,b)=>a.r-b.r||a.i-b.i).map(x=>x.i)
}
let searchProject=0,matched=new Map(),queryError='';
function findList(){
 const list=ordered();matched=new Map();queryError='';searchProject=0;
 const text=word.trim();if(!text)return list;
 const point=ctx.cams.find(c=>text.includes(c));
 if(text.includes('今天')&&batch.captured!==ctx.date()){queryError='本批拍摄日期为 '+batch.captured+'，没有今天的图片。';return []}
 const q=text.replace(/查找|找出|帮我|疑似|今天|所有|照片|图片|的|显示|本批|全部|\s/g,'');
 const kind=[null,/客流|拥挤|密度/,/穿行|禁行/,/倒地|摔倒|晕倒|跌倒|卧姿/,/冲突|打架|推搡/,/聚集|突增|围聚/,/刀具|长刀/].findIndex((r,i)=>i&&r.test(q));
 if(kind>0){
  searchProject=kind;
  if(!batch.projects.includes(kind)){queryError='该批未选择'+labels[kind]+'，请重新分析。';return []}
  return list.filter(i=>{
   const v=batch.items[i];
   const hit=v.results.find(r=>r.project===kind);
   return (!point||point===v.cam)&&hit&&(hit.alert||kind===3&&hit.boxes.some(b=>b.kind==='倒地')||kind===6&&hit.boxes.some(b=>b.kind==='长刀疑似'))
  })
 }
 const direct=list.filter(i=>{const v=batch.items[i];return (q&&v.cam===q)||v.name.toLowerCase().includes(text.toLowerCase())||v.results.some(r=>r.title.includes(text))});
 if(direct.length)return direct;
 if(!batch.projects.includes(9)){queryError='本批未建立描述查图索引。可改用文件名或点位查找。';return []}
 const parsed=JAqueries.parse(q);
 if(parsed.err){queryError=parsed.err;return []}
 const timed=parsed.lo>0||parsed.hi<86399||/\d+[:：时点]|上午|下午|晚上/.test(q);
 searchProject=9;
 const hits=JAqueries.find(batch.series[9],q).filter(x=>list.includes(x.i)&&!x.f.error&&(!timed||!x.f.inferred));
 hits.forEach(x=>matched.set(x.i,x.matches));return hits.map(x=>x.i)
}
function query(s){if(!batch)return;T01LearnCenter.away();page='results';filter='all';word=s;active=-1;chosen=0;zoom=1;routeHome()}
function step(to){active=to;zoom=1;chosen=0;results()}
function providerNotice(){
 const banner=$('pvNotice');if(!banner||!batch)return;
 const n=batch.items.filter(f=>f.extra?.error).length;
 banner.hidden=!n;
 banner.textContent=n?'有 '+n+' 张图片未完成模型 API 复查。本机结果已保留，请打开对应项目查看原因。':''
}
document.addEventListener('t01-review-change',providerNotice);
function results(){
 if(!batch||!live())return;
 const list=findList();
 if(!list.includes(active)){active=list[0]??-1;chosen=0}
 const v=batch.items[active],at=list.indexOf(active);
 const visible=v?.results.slice().sort((a,b)=>+b.alert-+a.alert||Number(!!b.learn?.flag)-Number(!!a.learn?.flag)||a.project-b.project)||[];
 const current=visible.find(r=>r.project===(chosen||searchProject))||visible[0];if(current)chosen=current.project;
 const error=failures(batch);
 root('<div id="patrolResults"><div class="pt-head"><div>'+btn('patrolNew','巡查首页','left','slim')+'<h1>'+esc(batch.name)+'</h1></div><div class="pt-row">'+(ctx.canExport()?btn('patrolReport','导出巡查报告','doc'):'')+btn('ptAnother','新建巡查','plus','main')+'</div></div>'+
 '<div class="pt-row between pt-status"><span>'+esc(batch.captured)+'　·　'+batch.items.length+' 张照片　·　'+batch.groups.length+' 组提示　·　耗时 '+(batch.elapsed/1000).toFixed(1)+' 秒</span><span>'+(batch.saved?'批次摘要已保存':'尚未保存摘要')+'</span></div>'+
 (batch.apiError?'<div class="pt-resume" role="alert">'+esc(batch.apiError)+'</div>':'')+
 '<div id="pvNotice" role="alert" class="pt-resume" hidden></div>'+
 (error?'<div class="pt-resume" role="alert">部分项目分析失败，已保留成功结果。'+btn('patrolRetry','重试失败项目','refresh')+'</div>':'')+
 (batch.saveError?'<div class="pt-resume" role="alert">'+esc(batch.saveError)+btn('ptSave','重新保存摘要','refresh')+'</div>':'')+
 '<div class="pt-tools"><div class="pt-filters">'+Object.entries(modeText).map(([k,txt])=>'<button data-pfilter="'+k+'" aria-pressed="'+(k===filter)+'">'+txt+' <b>'+batch.items.filter(f=>accept(f,k)).length+'</b></button>').join('')+'</div>'+
 '<form id="ptSearch">'+ic('lens')+'<input type="search" aria-label="查找本批图片" value="'+esc(word)+'" placeholder="按描述、点位或文件名查找" maxlength="90"><button type="submit">查找</button></form></div>'+
 (word?'<div class="pt-row pt-query"><b>匹配 '+list.length+' 张</b>'+btn('ptClear','清除搜索','close','slim')+'</div>':'')+
 (!v?'<div class="pt-empty pt-card">'+ic('lens')+'<div><b>没有符合条件的照片</b><small>'+esc(queryError||'换个条件试试，或查看全部图片。')+'</small></div>'+btn('ptAll','查看全部',null)+'</div>':
 '<div class="pt-review"><section class="pt-photo"><div class="pt-canvas" id="ptCanvas"></div><div class="pt-row pt-bar"><div class="pt-row">'+btn('patrolPrev','上一张','left','only')+'<strong>'+(at+1)+' / '+list.length+'</strong>'+btn('patrolNext','下一张','right','only')+'</div><div class="pt-row">'+btn('patrolBoxes',boxes?'隐藏识别框':'显示识别框','view','slim')+btn('ptDown','缩小','minus','only')+btn('ptFit',Math.round(zoom*100)+'%',null,'slim')+btn('ptUp','放大','plus','only')+btn('ptFull','查看大图','full','only')+'</div></div>'+
 '<div id="ptThumbs">'+list.map(i=>'<button class="'+badge(batch.items[i])+'" data-pthumb="'+i+'" title="'+esc(batch.items[i].name)+'" aria-label="查看 '+esc(batch.items[i].name)+'" aria-pressed="'+(i===active)+'"></button>').join('')+'</div>'+
 '<div class="pt-meta"><b>'+esc(v.name)+'</b><span>'+esc(v.cam||'点位未知')+' · '+(v.t===null?'时刻未知':ctx.clock(v.t))+'</span></div>'+
 (v.captureQuality.flags.length?'<p class="pt-note">'+esc(v.captureQuality.flags.join('、'))+'</p>':'')+
 (!isTime(v)?'<div class="pt-resume">补齐采集信息后可进行时序核对与送审。'+btn('ptSupply','补充拍摄信息','tune','slim')+'</div>':'')+
 '</section><aside class="pt-card pt-side"><div class="pt-row between"><h2>AI 分析结果</h2><small>点选查看证据</small></div><div class="pt-outcomes">'+
 visible.map(r=>'<div class="pt-oline '+(r.project===chosen?'active':'')+'"><button type="button" data-project-result="'+r.project+'" aria-pressed="'+(r.project===chosen)+'"><span>'+ctx.icon(r.project)+labels[r.project]+(r.learn?.flag?'<em class="fl-flag">复查</em>':'')+'</span><b class="'+(r.failed?'error':r.alert?'alert':r.blocked?'blocked':'')+'">'+esc(shortLabel(r))+'</b></button><button data-expert="'+r.project+'" title="打开专业分析 · '+labels[r.project]+'" aria-label="打开专业分析 · '+labels[r.project]+'">'+ic('right')+'</button></div>').join('')+
 '</div><div id="ptDetail"></div></aside></div>')+
 (batch.groups.length?'<section class="pt-card pt-groups"><div class="pt-row between"><h2>事件提示 · '+batch.groups.length+' 组</h2><small>同点连续提示已合并</small></div><div class="pt-scroll">'+batch.groups.map((g,i)=>'<button data-group="'+i+'" class="pt-log"><i>'+ctx.icon(g.project)+'</i><span><b>'+esc(g.title)+'</b><small>'+esc(g.cam||'点位未知')+'　·　'+span(g)+'</small></span><em>'+g.indices.length+' 张</em>'+ic('right')+'</button>').join('')+'</div></section>':'')+'</div>','pt-results');
 providerNotice();
 on('patrolNew',showHome);on('ptAnother',()=>{showHome();$('patrolFiles').click()});
 on('ptSupply',()=>{draft={...batch,id:undefined,saved:false,consent:false,apiError:'',items:batch.items.map(({file,hash,name,t,cam,thumb})=>({file,hash,name,t,cam,thumb,raw:{}}))};page='preview';preview()});
 on('ptSave',async e=>{e.currentTarget.disabled=true;const b=batch;await persist(b);if(page==='results'&&batch===b)results()});
 on('patrolRetry',()=>start({...batch,items:batch.items.map(v=>({...v,resultsBefore:v.results}))},true));
 on('patrolReport',async e=>{const b=e.currentTarget;b.disabled=true;try{await savePatrolReport(batch)}catch(err){ctx.toast(err.message)}finally{b.disabled=false}});
 all('[data-pfilter]',el=>{filter=el.dataset.pfilter;step(-1)});
 $('ptSearch').onsubmit=e=>{e.preventDefault();word=$('ptSearch').querySelector('input').value.trim();step(-1)};
 $('ptSearch').querySelector('input').onsearch=e=>{if(!e.target.value&&word){word='';step(-1)}};
 on('ptClear',()=>{word='';step(-1)});on('ptAll',()=>query(''));
 all('[data-group]',el=>{const g=batch.groups[+el.dataset.group];filter='all';word='';chosen=g.project;zoom=1;active=g.indices.find(i=>!batch.items[i].results.find(z=>z.project===g.project).blocked)??g.indices[0];results();$('patrolResults').scrollIntoView({block:'start'})});
 if(!v)return;
 document.querySelectorAll('#pt [data-pthumb]').forEach(el=>{const i=+el.dataset.pthumb;el.append(batch.items[i].thumb);el.onclick=()=>step(i)});
 const thumbs=$('ptThumbs'),hit=thumbs.querySelector('[aria-pressed=true]');
 thumbs.scrollLeft=hit.offsetLeft-thumbs.clientWidth/2+hit.offsetWidth/2;
 all('[data-project-result]',el=>{chosen=+el.dataset.projectResult;results()});
 all('[data-expert]',el=>expert(+el.dataset.expert));
 on('patrolNext',()=>step(list[(at+1)%list.length]));on('patrolPrev',()=>step(list[(at+list.length-1)%list.length]));
 $('patrolNext').disabled=$('patrolPrev').disabled=list.length===1;
 const setZoom=z=>{zoom=Math.max(1,Math.min(z,4));draw(v,current)};
 on('ptUp',()=>setZoom(zoom+.5));on('ptDown',()=>setZoom(zoom-.5));on('ptFit',()=>setZoom(1));
 on('patrolBoxes',()=>{boxes=!boxes;results()});
 on('ptFull',()=>{ctx.popup('查看证据','<div id="ptLarge"></div>',true);$('ptLarge').append(annotated(v,current))});
 draw(v,current);detail(current)
}
function span(g){const times=g.indices.map(i=>batch.items[i].t);return times[0]===null?'时刻未知':ctx.clock(times[0])+(times.length>1?' – '+ctx.clock(times.at(-1)):'')}
function shortLabel(r){
 if(r.failed||r.alert)return r.title;
 if(r.quality?.density)return '全图估计 '+densityText(r.quality.density.all)+' 人 · 区内估计 '+densityText(r.quality.density.zone)+' 人';
 if(r.project===1||r.project===5)return '全图 '+r.boxes.length+' 人 · 区内 '+r.quality.inside+' 人';
 if(r.project===2)return r.boxes.filter(b=>['机动车','非机动车'].includes(b.kind)).length+' 辆车';
 return r.title
}
function annotated(v,r){
 if(!boxes||r.failed)return ctx.resize(v.img,1440);
 return ctx.annotate(r.j,false,r.project===9&&matched.has(active)?matched.get(active):null,{project:r.project,series:r.seq,prefs:r.prefs,heat:!!r.quality?.density})
}
function draw(v,r){
 const pane=$('ptCanvas'),c=annotated(v,r);
 const wrap=document.createElement('div');wrap.style.width=wrap.style.height=(zoom*100)+'%';
 wrap.append(c);pane.replaceChildren(wrap);
 pane.scrollLeft=(pane.scrollWidth-pane.clientWidth)/2;pane.scrollTop=(pane.scrollHeight-pane.clientHeight)/2;
 $('ptFit').querySelector('span').textContent=Math.round(zoom*100)+'%';
 $('ptUp').disabled=zoom>=4;$('ptDown').disabled=zoom<=1;$('patrolBoxes').setAttribute('aria-pressed',String(boxes))
}
function expert(p){
 const series=batch.series[p],frame=series[active];
 if(frame.error||series.some(z=>z.error))return ctx.toast('请先重试此项目中分析失败的图片。');
 if(series.some(x=>x.inferred)){ctx.popup('核对采集信息','<p>专业页需使用真实采集时刻和点位。请先补齐本批照片的缺失信息。</p>'+btn('ptFix','补充拍摄信息','tune','main'));on('ptFix',()=>{$('modal').close();const i=batch.items.findIndex(v=>!isTime(v));filter='all';word='';step(i);$('ptSupply').click()});return}
 ctx.expert(p,series.map(f=>({...f,boxes:structuredClone(f.boxes)})),active)
}

function detail(r){
 const el=$('ptDetail'),rec=r.record;
 const allow=r.alert&&!r.blocked&&!r.failed&&!failures(batch);
 const metrics=(r.metrics||[]).map(([label,num,unit])=>'<span>'+esc(label)+' <b>'+esc(num)+esc(unit)+'</b></span>').join('');
 el.innerHTML='<div class="pt-row between"><b>'+esc(labels[r.project])+'</b><button id="ptDeep" type="button">专业分析 →</button></div><strong>'+esc(r.title)+'</strong>'+
 (metrics?'<div class="pt-metrics">'+metrics+'</div>':'')+'<p>'+esc(r.detail)+'</p>'+
 (r.project===1||r.project===2||r.project===5?'<small>请在专业页核对区域与阈值，重新计算以该页为准。</small>':'')+
 (r.group?.indices.length>1?'<small>同组共 '+r.group.indices.length+' 张 · '+span(r.group)+'</small>':'')+
 (rec?'<div class="pt-row"><b>'+(rec.originHash!==batch.items[active].hash?'同组记录 · ':'')+esc(rec.status)+'</b>'+btn('ptViewCase','查看复核记录','go','slim')+'</div>'+
 (ctx.canExport()&&rec.status==='待复核'&&(!JA.separate||rec.submittedBy!==JA.user.name)?'<div class="pt-row">'+btn('ptAccept','确认异常','tick','main')+btn('ptReject','排除误报','close')+'</div>':'')
 :allow?btn('ptSend','送交复核','flag','main'):r.alert?'<small>请先处理缺少的证据或未完成项目，再送交复核。</small>':'');
 el.insertAdjacentHTML('beforeend','<div id="flHere"></div><div id="pvHere"></div>');
 updateFeedback(r);
 if(r.project<=6&&!r.failed)T01Provider.detail($('pvHere'),batch.items[active],r);
 on('ptDeep',()=>expert(r.project));on('ptViewCase',()=>review(rec.id));
 on('ptAccept',()=>decide(r,'已确认'));on('ptReject',()=>decide(r,'误报'));
 on('ptSend',()=>{
  const d=batch,v=d.items[active];
  ctx.popup('送交复核','<p>'+esc(v.cam)+'　'+ctx.clock(v.t)+'　·　'+esc(r.title)+'</p><p>将把当前标记截图及相关证据提交到本机复核看板，供授权复核员核对。</p><div class="dlgft">'+btn('ptSubmitYes','确认送审','flag','main')+'</div>');
  on('ptSubmitYes',async e=>{
   const button=e.currentTarget;button.disabled=true;
   try{
    const saved=await ctx.submit(r.project,r.seq,r.j,r.prefs);
    bindRecord(d,r,saved);if(button.isConnected)$('modal').close();if(el.isConnected)detail(r);ctx.toast('已送交复核')
   }catch(err){if(button.isConnected){button.disabled=false;$('err').textContent=err.message}else ctx.toast(err.message)}
  })
 })
}
async function decide(r,target){
 const d=batch,rec=r.record,node=$('ptDetail');
 try{
  const proof=await JA.evidence(rec.id);if(!node.isConnected)return;
  const imgs=[{image:proof.image,label:'送审截图'},...(proof.context||[]),...(proof.clips||[])];
  ctx.popup(target==='误报'?'排除误报':'确认异常','<div class="pt-dialog"><b>'+esc(rec.title)+'</b><p>'+esc(rec.detail)+'</p><div id="ptEvidence"></div><label>复核说明<textarea id="ptNote" maxlength="300" rows="3" placeholder="请记录画面依据或排除原因"></textarea></label><label><input type="checkbox" id="ptSeen"> 已核对送审截图和相关证据</label>'+btn('ptCommit','登记'+target,'tick','main')+'</div>',true);
  const panel=$('ptEvidence');
  for(const p of imgs){
   const img=document.createElement('img');img.alt=p.label||p.time||'证据';img.src=p.image;panel.append(img)
  }
  on('ptCommit',async e=>{
   const button=e.currentTarget;
   try{
    const note=$('ptNote').value.trim();
    if(!note||!$('ptSeen').checked)throw Error('请核对证据并填写复核说明。');
    if([...panel.children].some(img=>!img.complete||!img.naturalWidth))throw Error('证据图片尚未加载完成，请稍后重试。');
    button.disabled=true;bindRecord(d,r,await JA.transition(rec.id,rec.log.length,target,note));
    if(button.isConnected)$('modal').close();streetPortal.update();if(node.isConnected)detail(r);ctx.toast('已登记'+target)
   }catch(err){if(button.isConnected){button.disabled=false;$('err').textContent=err.message}else ctx.toast(err.message)}
  })
 }catch(e){ctx.toast(e.message)}
}
document.addEventListener('keydown',e=>{
 if(!$('patrolResults')||$('modal').open||e.target.closest('input,select,textarea,[contenteditable]')||e.altKey||e.ctrlKey||e.metaKey)return;
 const key={ArrowRight:'patrolNext',ArrowLeft:'patrolPrev'}[e.key];if(key&&$(key)){e.preventDefault();$(key).click()}
});
window.T01Patrol={mount,away,back,showHome,query,hasBatch:()=>!!batch,canSearch:()=>!!batch&&!task&&!draft}
})();
