(()=>{
'use strict';
const live=window.JA.live, canExport=()=>!live||['admin','reviewer'].includes(JA.user?.role),canSubmit=()=>!live||JA.user?.role!=='viewer';
const $=id=>document.getElementById(id), pad=n=>('0'+n).slice(-2), clock=t=>[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(pad).join(':'),sec=s=>s.split(':').reduce((a,v,i)=>a+Number(v)*[3600,60,1][i],0),date=()=>{if(live)return new Date(Date.now()+28800000).toISOString().slice(0,10);let d=new Date();return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')},esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const paths={
1:'M2 8V4h4m12 0h4v4M2 16v4h4m12 0h4v-4 M8 16v-2a4 4 0 0 1 8 0v2 M14 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
2:'M4 10l2-5h12l2 5M4 10h16l2 3v5H2v-5z M5 14h2m10 0h2M5 18v2m14-2v2',
3:'M2 12h6l3-9 3 18 3-9h5',4:'M12 3L2 20h20L12 3zm0 6v5m0 3v.1',
5:'M3 20v-2a6 6 0 0 1 12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 4a4 4 0 0 1 0 7m1 2q5 1 5 7',
6:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 5l9 5',
7:'M4 7a2 2 0 1 1 0-4 2 2 0 1 1 0 4m16 14a2 2 0 1 1 0-4 2 2 0 1 1 0 4M7 5h9a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h9',
8:'M12 2l9 4v5q0 7-9 11-9-4-9-11V6zM8 12l3 3 5-6',
9:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
10:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
menu:'M3 6h18M3 12h18M3 18h18',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3v.1',
area:'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4M9 9h6v6H9z',up:'M12 15V3m-5 5 5-5 5 5M3 15v5h18v-5',
down:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',pen:'M3 21l1-5L17 3l4 4L8 20zm11-15 4 4',
set:'M3 7h4m4 0h10M7 5h4v4H7zm-4 12h10m4 0h4m-8-2h4v4h-4z',next:'M3 12h17m-7-7 7 7-7 7',
x:'M5 5l14 14M5 19 19 5',heat:'M7 6c6-6 13 0 14 6s-5 10-12 8S0 11 7 6zM9 9c3-3 8 0 8 3s-2 5-6 4-4-5-2-7z',
reset:'M3 4v6h6M3 10a9 9 0 1 1 2 9',prev:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7'};
const icon=k=>'<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"><path d="'+paths[k]+'"/></svg>',act=(id,label,k,cl='')=>'<button type="button" id="'+id+'" class="act '+cl+'" aria-label="'+esc(label)+'">'+(k?icon(k):'')+label+'</button>',chip=(s,cl='')=>'<span class="chip '+cl+'">'+esc(s)+'</span>';
const names=['','客流预警','车辆穿行','持续倒地','肢体冲突','异常聚集','长刀类物品','跨点位检索','遮面与包裹','一句话查图','复核看板'];
const titles=['','大客流风险预警','车流统计与穿行提示','晕倒与跌倒提示','激烈肢体冲突提示','异常聚集提示','长刀类物品筛查','按图查找相似外观','遮面与大件包裹提示','一句话查找图片','值班复核看板'];
const tips=['','划定统计区，查看人群密度、进出变化与未来 10 分钟趋势。','分别划出步行区与禁行区，查看车辆驶入和近人快速穿行。','按同一位置的连续图片计时，排除坐下、下蹲等日常动作。','查看事发前后图片，核对接触动作，排除拥抱、打闹和表演。','区分短时突增与持续围聚，排队区和活动时段可以豁免。','对照局部放大图，排除雨伞、自拍杆、面包和扇子。','按衣物或物品颜色查找相似图片，在示意图上核对时间顺序。','默认关闭。仅在指定时段开启，不分析服饰风格。','用颜色、物品、时间和点位描述目标，可导出命中的图片。','在同一处核对点位和图片，记录人工判断，生成值班日报。'];
const guide=tips;
const cams=['东门','中庭','西巷','北口'],kinds='行人 机动车 非机动车 倒地 坐蹲 冲突 拥抱表演 长刀疑似 日常长物 行李箱 全脸面具 超大包裹 背包 手提包'.split(' '),initial=[0,7,3,8,5,3,0,0,8,0],zones={1:[.23,.24,.55,.71],2:[.33,.35,.37,.62],5:[.15,.28,.70,.71]},reviewKey='ja.review.v1',prefKey='ja.config.2.';
const defaults=()=>({walk:{x:.095,y:.285,w:.805,h:.64},area:100,cuts:[.08,.14,.2],speed:5,hold:10,jump:6,stay:60,min:10,allow:false,whitelist:false,from:'08:00',to:'18:00',active:false,threshold:.55});
let n,frames=[],idx=0,cfg={},demo=false,heat=true,drawZone=false,showBoxes=true,epoch=0,imports={},states={},enabled=false,tid;
const frame=()=>frames[idx],desk=$('desk'),modal=$('modal'),savePref=()=>{const p={...cfg,active:false};try{localStorage.setItem(prefKey+(live?'live.'+JA.user.name+'.':'exercise.')+n+'.'+frame().cam,JSON.stringify(p))}catch{toast('此浏览器无法保存设置')}};
function currentProject(){return n}
function loadPref(){cfg=readPref(frame().cam)}
function readPref(cam,n=currentProject()){
 let [x,y,w,h]=zones[n]||[0,0,1,1],pref={};
 try{pref=JSON.parse(localStorage.getItem(prefKey+(live?'live.'+JA.user.name+'.':'exercise.')+n+'.'+cam))||{}}catch{}
 const safe=defaults(),validZone=v=>v&&[v.x,v.y,v.w,v.h].every(o=>typeof o==='number'&&o>=0&&o<=1)&&v.w>0&&v.h>0&&v.x+v.w<1.001&&v.y+v.h<1.001;
 if(!pref||typeof pref!=='object')pref={};
 for(let k of Object.keys(safe)){
   const v=pref[k];if(typeof safe[k]==='number'&&Number.isFinite(v)&&v>=(k==='threshold'?0:0.0001)&&v<=(k==='threshold'?1:1e6))safe[k]=v;
   if(typeof safe[k]==='boolean'&&typeof v==='boolean')safe[k]=v;
   if(typeof safe[k]==='string'&&typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v))safe[k]=v;
 }
 if(Array.isArray(pref.cuts)&&pref.cuts.length===3&&pref.cuts.every((a,i)=>typeof a==='number'&&a>0&&a<=1000&&(i===0||a>pref.cuts[i-1])))safe.cuts=pref.cuts;
 if(validZone(pref.walk))safe.walk=pref.walk;
 if(n===5)for(const key of ['reason','setBy','savedAt'])if(typeof pref[key]==='string')safe[key]=pref[key].slice(0,80);
 return {...safe,zone:validZone(pref.zone)?pref.zone:{x,y,w,h},active:n===8&&enabled===cam};
}
function toast(text){$('snack').textContent=text;$('snack').className='on';clearTimeout(tid);tid=setTimeout(()=>$('snack').className='',3400)}
function popup(title,content,wide=false){if(modal.open)modal.close();modal.className=wide?'large':'';modal.innerHTML='<div class="sectionhd"><h2>'+title+'</h2>'+act('dismiss','关闭','x','sml ghost')+'</div><div class="dcontent">'+content+'<div class="errj" id="err" role="alert"></div></div>';$('dismiss').onclick=()=>modal.close();modal.showModal()}
function info(){
 if(live){
   popup('值班操作说明','<h3>'+titles[n]+'</h3><p>使用经授权的合规静态图片。先确认采集日期、点位和时刻，再检查图片及候选。导入图片将自动识别，也可仅载入图片。</p><p>只有明确送交复核后，标记截图、候选来源、采集时刻、送审人和记录才会写入本机数据库。导入批次在当前页面内存中，关闭前请送审或导出必要材料。默认本机分析。选择模型 API 辅助复查时，经确认的缩略图将发送至所设接口。</p><p>查看员可查看记录，操作员可送审。复核员与管理员可写复核记录及使用导出功能。审核、处置由人决定。初筛存在漏检和误报，禁止依据输出自动执法。</p><p>同日序列需使用真实采集时间。面积、阈值与区域由使用者按点位核定，设置存于当前浏览器。导出为独立文件，请控制保存位置和保留期限。</p>');return
 }

}
function shell(){
 window.streetPortal.mount({n,info,popup,icon,titles,reroute:route,
   readPref,cams,names,canSubmit,canExport,resize,date,toast,clock,annotate,
   prepare(img,file,width,height){originals36.set(img,{file,width,height});return info36({img})},
   submit:submitPatrol,
   expert(project,series,index){
    const old=imports[project];
    if(old?.length&&(!old.every(f=>f.patrolId===series[0].patrolId)||old.some(f=>f.edited||f.visualCheck)||old.length!==series.length)){
     if(!confirm('打开综合巡查结果会替换这个专业页尚未保存的图片与修改。确定继续吗？'))return;
    }
    imports[project]=series;states[project]=index;location.hash='#'+pad(project);
   },
   release(id){for(const key of Object.keys(imports)){
    if(imports[key]?.every(f=>f.patrolId===id&&!f.edited&&!f.visualCheck)){
     delete imports[key];delete states[key];
    }
   }}
 });
 if(!n)return;
 $('mast').innerHTML='<div><div class="tb"><h1>'+titles[n]+'</h1>'+chip('#'+pad(n))+'</div><p>'+tips[n]+'</p></div><div class="btns">'+(n!==10?act('reset','结束批次','reset','ghost')+act('edit','校正标注','pen')+act('import','导入图片','up','pri'):chip('所有提示均需人工判断','green'))+'</div>';
 if(window.T01Patrol.hasBatch()){
   const ret=document.createElement('button');ret.className='act patrol-back';ret.id='patrolReturn';ret.textContent='返回本批结果';
   ret.onclick=()=>T01Patrol.back();$('mast').querySelector('.btns').prepend(ret);
 }
 if(n!==10){
   $('reset').textContent='结束批次';$('reset').hidden=!frames.length;$('edit').hidden=!frames.length;
   $('reset').onclick=()=>{popup('结束当前批次','<p>本页未送审的图片与校正会移除。已送审的记录和截图保留在原复核记录中。</p><div class="dlgft">'+act('discard','结束批次',null,'pri')+'</div>');$('discard').onclick=()=>{modal.close();delete imports[n];delete states[n];frames=[];idx=0;enabled=false;render()}};
   $('edit').onclick=edit;$('import').onclick=openImport;
   if(!canSubmit()){$('edit').hidden=true;$('import').hidden=true}
 }
}
function route(){
 if(n===8)closeGate('离开项目');
 epoch++;if(modal.open)modal.close();
 if(n&&n!==10&&frames.length)states[n]=idx;
 n=+location.hash.slice(1);if(!Number.isInteger(n)||n<1||n>10)n=0;
 drawZone=false;showBoxes=true;heat=true;enabled=false;
 if(n&&n!==10){demo=false;frames=imports[n]||[];idx=states[n]??0;if(!frames[idx])idx=0;if(frames.length)loadPref()}
 else{frames=[];idx=0;cfg={}}
 render();window.scrollTo(0,0);
}
function select(i){if(!frames[i])return;if(n===8&&frames[i].cam!==frame().cam){closeGate('切换点位')}idx=i;drawZone=false;loadPref();render()}
function render(){
 desk.replaceChildren();shell();if(!n)return;
 if(n!==10&&!frames.length){
 desk.innerHTML='<section class="jpanel emptyshift"><div class="shiftmark">'+icon(n)+'</div><h2>'+(canSubmit()?'从本机导入图片':'查看本机复核记录')+'</h2><p>'+(canSubmit()?'选择有使用授权的同日图片，确认拍摄日期、点位和时间。分析结果只供人工核验。':'本账号只可查看已送审的记录。')+'</p>'+(canSubmit()?act('pickNow','选择图片','up','pri'):'<a class="jlink" href="#10">进入复核看板 →</a>')+'<div class="minortxt">'+'仅送交复核后保存标记截图，原文件由授权人员保管。'+'</div></section>';
 if($('pickNow'))$('pickNow').onclick=openImport;return
 }
 if(n===10){try{Promise.resolve(showReview(desk)).catch(e=>toast(e.message))}catch(e){desk.innerHTML='<div class="jpanel jpad">当前浏览器未开放本地存储，请启用后重试。</div>';console.error(e)}return}
 if(n===7||n===9){
 desk.innerHTML='<div class="tb" style="margin-bottom:14px">'+chip(frame().source,demo?'':'green')+'<span class="minortxt">'+frames.length+' 张图片 · 只显示外观候选</span></div><div id="searchbody"></div>';
 showSearch($('searchbody'),{n,frames,originalFor:v=>originals36.get(v.img)?.file,index:idx,select,send,toast,demo,canExport:canExport(),edit:i=>{select(i);edit()},draw:i=>annotate(i)});if(!demo)batchPanel();return}
 inspect();
}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function resize(src,max){const ratio=Math.min(1,max/Math.max(src.width,src.height)),c=canvas(Math.max(1,Math.round(src.width*ratio)),Math.max(1,Math.round(src.height*ratio)));c.getContext('2d').drawImage(src,0,0,c.width,c.height);return c}
function currentView(){return {project:n,series:frames,prefs:cfg,heat}}
function annotate(i,plain=false,boxes=null,{project:n,series:frames,prefs:cfg,heat}=currentView()){
 const f=frames[i],c=resize(f.img,1440),g=c.getContext('2d'),w=c.width,h=c.height,s=Math.max(0.45,w/900),list=boxes||f.boxes;
 const r=plain?null:evaluateJA(n,frames,i,cfg);
 function label(x,y,str,color){
   g.font='bold '+Math.round(s*14)+'px "Microsoft Yahei",sans-serif';const wid=g.measureText(str).width+14*s,hi=23*s; x=Math.min(w-wid,Math.max(0,x));y=Math.min(h-hi,Math.max(0,y));
   g.fillStyle=color;g.beginPath();g.roundRect(x,y,wid,hi,4*s);g.fill();g.fillStyle='white';g.fillText(str,x+7*s,y+16*s)
 }
 if(!plain&&zones[n]){
  if(n===2&&cfg.walk){let a=cfg.walk;g.save();g.fillStyle='#00b49910';g.fillRect(a.x*w,a.y*h,a.w*w,a.h*h);g.strokeStyle='#047d76';g.lineWidth=3*s;g.setLineDash([6*s,5*s]);g.strokeRect(a.x*w,a.y*h,a.w*w,a.h*h);label(a.x*w,a.y*h-23*s,'步行区','#06776d');g.restore()}
  const z=cfg.zone,x=z.x*w,y=z.y*h,a=z.w*w,b=z.h*h,col=n===2?'#b5400b':'#5141d8';
  g.fillStyle=n===2?'#f2762526':'#3029aa0b';g.fillRect(x,y,a,b);g.strokeStyle='white';g.lineWidth=4*s;g.strokeRect(x,y,a,b);g.strokeStyle=col;g.lineWidth=2.5*s;g.setLineDash([9*s,4*s]);g.strokeRect(x,y,a,b);g.setLineDash([]);
  label(x,Math.max(0,y-23*s),n===2?'禁行区':n===5?'观察区':'统计区 · '+cfg.area+' ㎡',col);
  if(r.quality?.density&&showBoxes&&(n===5||heat))window.paintDensity(g,f.density,w,h);
  if(n===1&&heat&&!r.quality?.density){
    g.save();g.beginPath();g.rect(x,y,a,b);g.clip();
    const m=canvas(225,Math.max(1,Math.round(225*h/w))),mc=m.getContext('2d');
    for(const j of r.hits){let o=list[j];if(!o)continue;let p=o.x*m.width,q=o.y*m.height,grad=mc.createRadialGradient(p,q,0,p,q,19);grad.addColorStop(0,'#0009');grad.addColorStop(1,'#0000');mc.fillStyle=grad;mc.fillRect(p-20,q-20,40,40)}
    const im=mc.getImageData(0,0,m.width,m.height),d=im.data;
    for(let k=0;k<d.length;k+=4){let a=d[k+3]/255;d[k]=Math.max(0,Math.min(255,(a-.28)*850));d[k+1]=Math.max(40,255-Math.abs(a-.46)*440);d[k+2]=Math.max(15,255-a*440);d[k+3]=Math.min(165,a*250)}
    mc.putImageData(im,0,0);g.drawImage(m,0,0,w,h);g.restore();
  }
 }
 if(plain||showBoxes)list.forEach((o,j)=>{
  if(!plain&&n===8&&(!cfg.active||r.title==='不在启用时段'||(o.kind==='行人'&&list.some(m=>m.kind==='全脸面具'&&m.x===o.x&&m.y===o.y))))return;
  let x=(o.x-o.w/2)*w,y=(o.y-o.h/2)*h,a=o.w*w,b=o.h*h;
  if(!plain&&(n===1||n===5)){
   if(!r.hits.includes(j)&&n===1&&!r.quality?.density)return;
   if(o.method==='PET'){
    g.beginPath();g.arc(o.x*w,o.y*h,2*s,0,Math.PI*2);g.fillStyle='#37f8e0';g.fill();g.strokeStyle='#013e49';g.lineWidth=s;g.stroke();return
   }
   g.beginPath();g.arc(o.x*w,o.y*h,3.7*s,0,Math.PI*2);g.fillStyle='#3720ad';g.fill();g.strokeStyle='white';g.lineWidth=s*1.6;g.stroke();return
  }
  const hit=r?.hits.includes(j),cl=hit?'#b63712':o.kind==='行人'?'#007968':'#5040cc';
  g.strokeStyle='white';g.lineWidth=3.8*s;g.strokeRect(x,y,a,b);g.strokeStyle=cl;g.lineWidth=2.2*s;g.strokeRect(x,y,a,b);
  if(list.length<15||hit)label(x,y-24*s,(plain?(j+1)+' ':'')+(o.subdued?'接触待核':o.kind==='行人'&&[3,4,8].includes(n)?'人员':o.kind)+(n===6||o.manual?' '+scoreLabel(o):''),cl)
 });
 return c
}
// Preserve the actual source crop, separately from the marked overview.
function objectCrop35(f,o){
 const w=f.img.width,h=f.img.height;
 const x=Math.max(0,(o.x-.64*o.w)*w),y=Math.max(0,(o.y-.64*o.h)*h);
 const a=Math.min(w-x,1.28*o.w*w),b=Math.min(h-y,1.28*o.h*h);
 if(!(a>0&&b>0))throw Error('局部区域不完整，请先校正标注。');
 const c=canvas(550,260),g=c.getContext('2d'),scale=Math.min(550/a,260/b);
 g.fillStyle='#f1f5fb';g.fillRect(0,0,c.width,c.height);
 g.drawImage(f.img,x,y,a,b,(550-a*scale)/2,(260-b*scale)/2,a*scale,b*scale);
 return c
}
function evidenceFrames35(i,r){
 const f=frames[i];
 if(n===6){
  const targets=r.hits.map(j=>f.boxes[j]).filter(o=>o?.kind==='长刀疑似');
  const ordered=targets.length?targets:f.boxes.filter(o=>['长刀疑似','日常长物'].includes(o.kind));
  return ordered.slice(0,6).map(o=>({view:objectCrop35(f,o),time:clock(f.t),label:o.kind+' · '+scoreLabel(o)}))
 }
 if(n!==8||!r.alert)return [];
 const elapsed=r.title.includes('持续全脸遮挡')?Number(r.metrics[1][1]):0;
 const set=frames.filter(v=>v.cam===f.cam&&v.day===f.day&&v.t>=f.t-elapsed&&v.t<=f.t);
 const chosen=[...new Set([0,Math.floor(set.length/2),set.length-1])];
 return chosen.map(j=>({view:resize(set[j].img,480),time:clock(set[j].t),label:j===set.length-1?'提示时刻':j===0?'停留起点':'中间画面'}))
}
function saveView35(view){
 for(const q of [.85,.68,.50]){
  const url=view.toDataURL('image/jpeg',q);
  if(url.length<=185000)return url
 }
 return resize(view,320).toDataURL('image/jpeg',.63)
}
async function send(i,title,detail){
 const f=frames[i];if(!f)return;
 if([1,2,3,4,5,6,8].includes(n)){const why=blockReason(evaluateJA(n,frames,i,cfg));if(why)return toast(why)}
 try{
 if(!canSubmit())return toast('当前账号无送审权限');
 const pic=resize(annotate(i),820).toDataURL('image/jpeg',.8);

 const rec={id:'JA'+pad(n)+'-'+Date.now(),project:n,cam:f.cam,date:f.day||date(),time:clock(f.t),title,source:f.source||'本机图片',batch:f.batch||'',originHash:f.hash||'',manualActivation:n===8&&cfg.active,detail:(f.source)+(f.edited?'（'+f.revisions.length+' 次校正，最近一次为'+f.revisions.at(-1).reason+'，原始来源为'+f.original.source+'）':'')+' ｜ '+detail,image:pic,status:'待复核',log:[],demo};
 if(f.hash&&window.fixtureHashes?.includes(f.hash))rec.demo=false;
 if(n===6||n===8){
  const checks=evidenceFrames35(i,evaluateJA(n,frames,i,cfg));
  if(checks.length)rec.clips=checks.map(({view,time,label})=>({image:saveView35(view),time,label}));
  if(n===6&&checks.length)rec.detail+=' ｜ 附 '+checks.length+' 张局部图，分数为形状初筛或导入候选值，人工框单列。'
 }
 if(n===8){
  rec.windowFrom=cfg.from;rec.windowTo=cfg.to;
  const last=gateList(frames).at(-1);
  if(last)rec.detail+=' ｜ '+last.event+' '+new Date(last.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' 北京时间 · '+last.operator
 }
 if(n===4){rec.context=evaluateJA(n,frames,i,cfg).context.map(j=>({time:clock(frames[j].t),image:resize(frames[j].img,245).toDataURL('image/jpeg',.68)}))}
 if(n===5)rec.curve=evaluateJA(n,frames,i,cfg).timeseries;
 if(live){await JA.submit(rec);streetPortal.update();toast('送审成功 · 进入复核看板查看');return}

 }catch(e){toast(live?e.message:'未保存。请检查浏览器本地存储空间或权限。')}
}
async function submitPatrol(project,series,i,prefs){
 const f=series[i],r=evaluateJA(project,series,i,prefs);
 if(!canSubmit()||!f||f.inferred||f.edited||!r.alert||duplicateAtPoint(series,f.cam))throw Error('请核对当前图片的时间、来源与候选。');
 const view=annotate(i,false,null,{project,series,prefs,heat:!!r.quality?.density});
 const rec={project,cam:f.cam,date:f.day,time:clock(f.t),title:r.title,source:f.source,batch:f.batch,originHash:f.hash,
   detail:('综合巡查 · '+r.detail).slice(0,980),image:resize(view,820).toDataURL('image/jpeg',.8),demo:false};
 if(project===4){
   if(!r.continuity?.complete||r.context.length!==11)throw Error('前后各需 5 张同点连续照片');
   rec.context=r.context.map(j=>({time:clock(series[j].t),image:resize(series[j].img,245).toDataURL('image/jpeg',.68)}));
 }
 if(project===5)rec.curve=r.timeseries;
 if(project===6){
  const clips=r.hits.map(j=>f.boxes[j]).filter(o=>o?.kind==='长刀疑似').slice(0,6);
  if(clips.length)rec.clips=clips.map(o=>({time:clock(f.t),label:o.kind+' · '+scoreLabel(o),image:saveView35(objectCrop35(f,o))}));
 }
 const saved=await JA.submit(rec);streetPortal.update();return saved
}
function download(data,name){let a=document.createElement('a');a.download=name;a.href=data;a.click()}
function chart(r){
 if(r.quality?.density)return '';
 const data=r.timeseries;if(data.length<2)return '<p class="minortxt">至少需两张不同时间的同点图片才能绘制人数变化。</p>';
 const max=Math.max(1,...data.map(p=>p[1])),x0=data[0][0],duration=data.at(-1)[0]-x0;
 const p=data.map(([x,y])=>[10+260*(x-x0)/Math.max(1,duration),76-60*y/max]),points=p.map(a=>a.join(',')).join(' ');
 return '<div class="spark"><div class="rowj"><strong>区内人数变化</strong><small class="minortxt">峰值 '+max+' 人</small></div><svg viewBox="0 0 280 86" preserveAspectRatio="none"><defs><linearGradient id="under" x2="0%" y2="100%"><stop stop-color="#796bed" stop-opacity=".3"/><stop offset="100%" stop-color="#796bed" stop-opacity=".03"/></linearGradient></defs><path d="M10 16H270M10 46H270M10 76H270" stroke="#dfe4f0" stroke-dasharray="3 4"/><polygon points="10,76 '+points+' 270,76" fill="url(#under)"/><polyline points="'+points+'" fill="none" stroke="#6455d9" stroke-linecap="round" stroke-width="2.5" stroke-linejoin="round"/>'+p.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.4" fill="#6455d9" stroke="white" stroke-width="1.4"/>').join('')+'</svg><div class="rowj minortxt"><span>'+clock(x0)+'</span>'+clock(data.at(-1)[0])+'</div></div>'
}

// A batch can end on a quiet frame. Surface all earlier candidates without automatically submitting them.
function contactMotion(series){
 if(series.some(v=>v.neural)){window.actionSequence(series,4);return}
 const analysed=[];
 function sameRegion(a,b){
  const width=Math.min(a.w,b.w),height=Math.min(a.h,b.h);
  return width>=.62*Math.max(a.w,b.w)&&height>=.62*Math.max(a.h,b.h)&&
    Math.abs(a.x-b.x)<.24*width&&Math.abs(a.y-b.y)<.22*height;
 }

 function crop(f,b){
  let cv=document.createElement('canvas');cv.width=64;cv.height=64;
  const g=cv.getContext('2d',{willReadFrequently:true}),im=f.img;
  g.drawImage(im,(b.x-b.w/2)*im.width,(b.y-b.h/2)*im.height,b.w*im.width,b.h*im.height,0,0,64,64);
  return g.getImageData(0,0,64,64).data
 }
 function compare(p,q){
  let body=0,upper=0,energy=0,total=0,left=0,right=0;
  for(let y=6;y<53;y++)for(let x=5;x<59;x++){
   let i=(y*64+x)*4, delta=Math.max(Math.abs(p[i]-q[i]),Math.abs(p[i+1]-q[i+1]),Math.abs(p[i+2]-q[i+2]));
   if(delta>=38){if(y>=24)body++;else upper++;if(x<32)left++;else right++}
   energy+=Math.min(1,Math.max(0,(delta-20)/80));total++
  }
  return {body:body/(54*29),upper:upper/(54*18),energy:energy/total,bilateral:2*Math.min(left,right)/total};
 }
 // Derived boxes are recalculated after appending images. Imported
 // annotations and manual edits are not treated as detector evidence.
 for(const f of series)if(!f.edited&&f.boxes.some(b=>b.temporalContact))
   f.boxes=f.boxes.filter(b=>!b.temporalContact);
 for(let f of series){
   const contact=b=>b.kind==='冲突'&&b.method==='双人轮廓'&&!b.manual&&!b.temporalContact;
   const candidates=f.boxes.filter(contact);
   if(!f.img)continue;
   const same=series.filter(t=>t.cam===f.cam&&(t.date??t.day)===(f.date??f.day)&&t!==f&&t.img&&Math.abs(t.t-f.t)<=5&&Math.abs(t.img.width*f.img.height/(t.img.height*f.img.width)-1)<.04).sort((a,b)=>a.t-b.t);
   const around=[same.filter(o=>o.t<f.t).at(-1),same.find(o=>o.t>f.t)].filter(Boolean);
   // Motion blur can interrupt the stroke between the two silhouettes.
   // Recover only when both people are independently visible now, the
   // neighbouring frames agree on the area, and this frame alone exhibits
   // an upper-body motion peak. A missing frame is never synthesised.
   if(!f.edited&&around.length===2&&!f.boxes.some(b=>b.kind==='冲突'||b.kind==='拥抱表演'||b.manual)){
    const people=f.boxes.filter(b=>b.kind==='行人'&&b.method==='HOG'&&b.confidence>.5);
    if(people.length>=2)for(const a of around[0].boxes.filter(contact)){
     if(around.some(g=>g.edited))break;
     const q=around[1].boxes.find(b=>contact(b)&&sameRegion(a,b));
     if(!q)continue;
     const x=(a.x+q.x)/2,y=(a.y+q.y)/2,w=(a.w+q.w)/2,h=(a.h+q.h)/2;
     const nearby=people.filter(p=>Math.abs(p.x-x)<.55*w&&Math.abs(p.y-y)<.36*h&&p.h>.44*h);
     if(!nearby.some(l=>l.x<x&&nearby.some(r=>r.x>x&&r.x-l.x>.28*w)))continue;
     candidates.push({x,y,w,h,kind:'冲突',method:'相邻轮廓与运动峰值',temporalContact:true,tag:'相邻画面辅助待核',
       confidence:Math.min(a.confidence,q.confidence,...nearby.map(v=>v.confidence))});
    }
    // If an arm occludes the torso, a single-person window may split into
    // a shorter window. Require the pair to be visible at comparable scale
    // in a neighbouring frame before testing for an isolated motion peak.
    if(!candidates.length&&people.length>=2&&people.length<=6&&around.every(g=>!g.edited)){
     for(const l of people)for(const r of people){
      const tall=l.h>r.h?l:r,dx=r.x-l.x,scale=tall.h*f.img.height/f.img.width;
      if(dx<.32*scale||dx>.87*scale||Math.abs(l.y-r.y)>.3*tall.h||Math.min(l.h,r.h)<.44*tall.h)continue;
      const matches=(p,k)=>k.kind==='行人'&&k.method==='HOG'&&k.confidence>.5&&!k.manual&&
        k.h>.7*tall.h&&k.h<1.4*tall.h&&Math.abs(k.x-p.x)<.23*scale&&Math.abs(k.y-tall.y)<.23*tall.h;
      if(!around.some(g=>g.boxes.some(a=>matches(l,a)&&g.boxes.some(q=>matches(r,q)&&a.x<q.x))))continue;
      const x=(l.x+r.x)/2,y=tall.y,w=dx+.52*scale,h=1.14*tall.h;
      if(x-w/2<0||x+w/2>1||y-h/2<0||y+h/2>1)continue;
      candidates.push({x,y,w,h,kind:'冲突',method:'邻帧双人运动峰值',temporalContact:true,tag:'双人动作待核',confidence:Math.min(l.confidence,r.confidence)});
     }
    }

   }
   // Abrupt overlap can remove a pedestrian window from the current
   // frame. Test the previous or next pair's actual location, only if a
   // person is still supported there and the opposite side also moves.
   if(around.length===2&&[f,...around].every(o=>!o.edited&&!o.boxes.some(k=>k.manual||k.kind==='拥抱表演'))){
    const person=b=>b.kind==='行人'&&b.method==='HOG'&&b.confidence>.5;
    const current=f.boxes.filter(person);
    const probe=(area,anchor)=>{
     if(candidates.some(b=>sameRegion(b,area)))return;
     const p=current.find(k=>k.h>.5*area.h&&Math.abs(k.x-area.x)<.48*area.w&&Math.abs(k.y-area.y)<.3*area.h);
     if(!p)return;
     const {x,y,w,h}=area;
     if(x-w/2<0||x+w/2>1||y-h/2<0||y+h/2>1)return;
     candidates.push({x,y,w,h,kind:'冲突',method:'近邻运动复核',temporalContact:true,tag:'双人轮廓遮挡待核',confidence:Math.min(p.confidence,anchor)});
    };
    for(const o of around)for(const a of o.boxes.filter(contact))probe(a,a.confidence);
    for(const o of around){
     const pairs=o.boxes.filter(person);
     if(pairs.length>6)continue;
     for(const l of pairs)for(const r of pairs){
      const tall=l.h>r.h?l:r,dx=r.x-l.x,scale=tall.h*f.img.height/f.img.width;
      if(dx<.32*scale||dx>.87*scale||Math.abs(l.y-r.y)>.3*tall.h||Math.min(l.h,r.h)<.44*tall.h)continue;
      probe({x:(l.x+r.x)/2,y:tall.y,w:dx+.52*scale,h:1.14*tall.h},Math.min(l.confidence,r.confidence));
     }
    }
   }

   for(let b of candidates){
    delete b.change;delete b.subdued;
    if(!around.length)continue;
    const patch=crop(f,b),scores=around.map(q=>compare(patch,crop(q,b)));
    // A single frame cannot establish intensity. Keep ambiguous pairs visible;
    // only promote a burst when motion is concentrated around the upper body.
    const best=scores.sort((a,b)=>b.upper-a.upper)[0];
    b.change={upper:+best.upper.toFixed(3),body:+best.body.toFixed(3),frames:scores.length};
    const burst=scores.some(v=>v.upper>=.32&&v.upper>=v.body*1.25&&v.energy>=.16);
    const large=scores.some(v=>v.upper>=.5&&v.energy>=.28);
    // Similar contact sustained at nearly the same position can be a pose or
    // synchronised performance. Keep the box but require a distinct motion peak.
    const settled=around.some(o=>o.boxes.some(k=>k.kind==='冲突'&&k.method==='双人轮廓'&&sameRegion(k,b)));
    b.change.persistent=settled;
    // Compare both temporal neighbours to distinguish a short upper-body
    // impulse and recovery from steady movement through the same region.
    let impulse=false;
    if(around.length===2&&scores.every(v=>v.energy>=.20)){
     const baseline=compare(crop(around[0],b),crop(around[1],b));
     const returned=baseline.upper<.10&&baseline.energy<.08;
     const armPeak=scores.every(v=>v.upper>=(returned?.30:.36)&&v.upper>=baseline.upper*1.6+.12&&v.energy>=baseline.energy*1.35+.06);
     // A mutual shove can move both torsos more than their raised arms.
     // Require a sustained pair, a coherent rise AND recovery relative to
     // flanking images, and partial rather than full-patch displacement.
     // Do not promote a reconstructed box using this secondary test.
     const trunkPeak=settled&&!b.temporalContact&&scores.every(v=>
       v.body>=.38&&v.body<.80&&v.body>=1.55*baseline.body+.1&&
       v.upper>=.14&&v.upper>=1.45*baseline.upper+.07&&
       v.energy>=.28&&v.energy>=1.65*baseline.energy+.07);
     // A partial recoil leaves some residual displacement between the
     // neighbours. Confirm movement in both torso and shoulder regions,
     // require a clear rise on each side, and reject full-patch changes.
     // Pairs inferred only from HOG need a stronger shoulder peak.
     const obscured=b.method==='近邻运动复核',fromPair=b.method==='邻帧双人运动峰值'||obscured;
     const movingPair=(s,base)=>s.every(v=>
       v.upper>=(fromPair?.5:.4)&&v.upper>=1.4*base.upper+.05&&
       v.body>=.3&&v.body<.75&&v.body>=base.body+.08&&
       v.energy>=.28&&v.energy>=1.35*base.energy+.06);
     // A partly hidden person needs stronger evidence: both sides of
     // the region move relative to each neighbour, and both recover.
     let jointPeak=obscured?
       scores.every(v=>v.bilateral>=.25&&v.bilateral>baseline.bilateral+.05)&&movingPair(scores,baseline):
       !settled&&(!b.temporalContact||fromPair)&&movingPair(scores,baseline);
     // Adjacent HOG pyramid levels differ by 14%. JPEG blur can move the
     // top of the box by one level while feet remain in place. Require the
     // same two-sided peak at BOTH inner scales, using the same geometry
     // across all three samples. Never manufacture a missing pair this way.
     if(!settled&&!jointPeak&&!b.temporalContact&&scores.every(v=>v.upper>baseline.upper&&v.body>baseline.body)){
      jointPeak=[1/1.14,1/Math.sqrt(1.14)].every(scale=>{
       const box={x:b.x,y:b.y+(1-scale)*b.h/2,w:b.w*scale,h:b.h*scale};
       const middle=crop(f,box),left=crop(around[0],box),right=crop(around[1],box);
       return movingPair([compare(middle,left),compare(middle,right)],compare(left,right));
      });
      if(jointPeak)b.change.scaleConfirmed=true;
     }
     impulse=fromPair?jointPeak:armPeak||trunkPeak||jointPeak;
     if(jointPeak)b.change.jointPeak=true;
     if(trunkPeak&&!armPeak)b.change.trunkPeak=true;
    }
    if(b.temporalContact){
     if(!impulse||f.boxes.some(k=>k.temporalContact&&sameRegion(b,k)))continue;
     f.boxes.push(b);
    }
    b.change.impulse=impulse;
    b.subdued=!(large||burst&&!settled||impulse);
    if(!b.subdued)analysed.push({f,b,around});
   }
 }
 // A strong transition from a pose into an impact can be visible in
 // both samples. A two-sided return peak localises it more precisely
 // than the single transition in the adjacent frame. Preserve all
 // candidates for inspection, and never merge two resolved peaks.
 const peaks=analysed.filter(({f,b})=>b.change.impulse&&!f.boxes.some(k=>k.kind==='拥抱表演'));
 for(const {f,b,around} of analysed){
   if(b.change.impulse)continue;
   const peak=peaks.find(p=>around.includes(p.f)&&p.around.includes(f)&&sameRegion(p.b,b));
   if(!peak)continue;
   b.subdued=true;
   b.change.adjacentPeak=peak.f.t;
 }
}
function collectSignals(){
 if(![1,2,3,4,5,6,8].includes(n))return [];
 const groups=[], prefs=new Map(),previous=new Map();
 const limit=({1:60,2:5,3:5,4:5,5:30,6:0,8:5})[n];
 for(let i=0;i<frames.length;i++){
  const f=frames[i],key=(f.day||'')+'|'+f.cam;
  if(!prefs.has(key))prefs.set(key,f.cam===frame().cam?cfg:readPref(f.cam));
  const settings=prefs.get(key),r=evaluateJA(n,frames,i,settings);
  if(!r.alert){previous.delete(key);continue}
  const prior=previous.get(key);
  if(prior&&(!r.sequenceCut||r.quality?.density)&&prior.title===r.title&&f.t>prior.end&&f.t-prior.end<=limit){
   prior.end=f.t;prior.pictures.push(i);
   if(n===4&&r.context.length>prior.evidence){prior.focus=i;prior.evidence=r.context.length}
  }else{
   const group={cam:f.cam,start:f.t,end:f.t,title:r.title,pictures:[i],focus:i,evidence:r.context.length};
   groups.push(group);previous.set(key,group)
  }
 }
 return groups
}
function signalNav(){
 if(frames.length<2||demo&&!frame().pixel||n===8&&!cfg.active)return;
 const groups=collectSignals(),hit=groups.findIndex(q=>q.pictures.includes(idx));
 const pane=document.createElement('section');pane.className='ja-events';pane.setAttribute('aria-label','批次提示');
 pane.innerHTML='<div class="ja-count"><b>批次提示 <em>'+groups.length+'</em></b><span>'+(groups.length?'点选时刻查看原图':'本批次没有触发提示，仍需逐图核对')+'</span></div>';
 if(groups.length){
  const list=document.createElement('div');list.className='ja-times';pane.append(list);
  groups.forEach((q,j)=>{
   const b=document.createElement('button');b.type='button';b.className='ja-jump';b.dataset.event=String(q.focus);
   b.setAttribute('aria-pressed',String(j===hit));
   const range=clock(q.start)+(q.end===q.start?'':' – '+clock(q.end));
   b.innerHTML='<strong>'+esc(q.title)+'</strong><span>'+esc(q.cam)+'　'+range+(n===4&&q.evidence<11?' · 待补图':'')+'</span>';
   b.onclick=()=>{select(q.focus);desk.querySelector('.ja-jump[aria-pressed=true]')?.focus({preventScroll:true})};
   list.append(b);
   for(const i of q.pictures){const v=$('strip')?.querySelector('[data-slide="'+i+'"]');if(v){v.classList.add('ja-hot');v.setAttribute('aria-label',(v.getAttribute('aria-label')||'')+'，'+q.title)}}
  });
  requestAnimationFrame(()=>{if(pane.isConnected&&hit>=0){let cur=list.children[hit];list.scrollLeft=cur.offsetLeft-(list.clientWidth-cur.offsetWidth)/2}});
 }
 desk.prepend(pane)
}
function duplicateAtPoint(pool,cam){
 const seen=new Set();
 for(const f of pool){if(f.cam!==cam||!f.hash)continue;if(seen.has(f.hash))return true;seen.add(f.hash)}return false
}
function blockReason(r){
 if(live&&[1,2,3,4,5,8].includes(n)&&duplicateAtPoint(frames,frame().cam))return '同点位不同时间含字节完全相同的图，无法确认时间变化。请剔除重复图片并重新导入。';
 if(n===4&&r.context.length!==11)return '当前同点位前序 '+r.metrics[2][1]+' 张，后续 '+r.metrics[3][1]+' 张。正式送审需前后各 5 张，可先导出已有证据。';
 if(n===4&&r.motionReview)return '画面大幅移动，请补充固定视角原图。';
 if((n===4||n===6)&&!r.alert)return '此图没有达到提示条件的候选。发现遗漏时，可先校正标注再送审。';
 if(n===5&&(r.title==='区域白名单'||r.title==='活动时段豁免'))return '当前区域或时段已豁免，已暂停送审。';
 if(n===5&&r.quality?.density)return '仅有密度估算，无法生成连续计数证据。可导出本张图片核查。';
 if(n===8&&!r.alert)return '请在开启时段内选择有效提示。';
 return ''
}
function guardSend(r){
 const why=blockReason(r);
 if(!$('send'))return;
 if(why||!canSubmit()){$('send').disabled=true;$('send').title=why||'当前账号无送审权限'}
 if(why&&(n!==8||why.includes('重复图片'))){
   const note=document.createElement('div');note.className='ja-short';note.textContent=why;
   if(n===4&&r.context.length!==11&&!demo&&canSubmit()&&frames.length<60){
     let btn=document.createElement('button');btn.type='button';btn.id='completeEvidence';btn.textContent='追加同日图片';btn.onclick=()=>openImport(true);note.append(btn)
   }
   if((n===4||n===6)&&!r.alert&&canSubmit()&&(n!==4||r.context.length===11)){
     const b=document.createElement('button');b.type='button';b.textContent='去校正';b.id='correction35';b.onclick=edit;note.append(b)
   }
   $('send').before(note)
 }
}
function focusFirstSignal(){
 if(n===4)contactMotion(frames);
 if(n===3)window.actionSequence(frames,3);
 if(!frames.length||![3,4].includes(n))return;
 let q=collectSignals();
 if(q.length){idx=q[0].focus;loadPref()}
 else if(n===4){
  const weak=frames.findIndex(v=>v.motionReview);
  if(weak>=0){idx=weak;loadPref()}
 }
}

// The activation ledger belongs to the in-memory image batch. No images or names of files.
const gateHistory=new WeakMap();
function gateList(batch){return gateHistory.get(batch[0]?.img)||[]}
function recordGate(event,point=enabled){
 if(n!==8||!point||!frames.length)return;
 const trail=gateList(frames).slice(-99);
 trail.push({at:new Date().toISOString(),operator:JA.user?.name||'',event,point,from:cfg.from,to:cfg.to});
 for(const f of frames)gateHistory.set(f.img,trail);
}
function closeGate(reason){
 if(n!==8)return;
 recordGate(reason);enabled=false;cfg.active=false;erase8(frames)
}
function erase8(batch){
 for(const row of batch)if(row.neural&&!row.edited){
  row.boxes=[];row.ms=null;row.source='等待启用点位';row.note='开启当前点位后，在所设时段内识别遮挡和包裹。'
 }
}
async function scanActive8(){
 const token=++epoch,batch=frames,cam=enabled;
 erase8(batch);
 if(!cfg.active){render();return}
 const start=Math.floor(sec(cfg.from)/60),end=Math.floor(sec(cfg.to)/60);
 const active=batch.filter(f=>{const p=Math.floor(f.t/60);return f.cam===cam&&f.neural&&!f.edited&&(start<=end?p>=start&&p<=end:p>=start||p<=end)});
 if(!active.length){render();return}
 const bar=document.createElement('div');bar.className='gate-running';bar.setAttribute('role','status');desk.prepend(bar);
 const locked=[...document.querySelectorAll('#desk button,#desk input,#mast button')].filter(o=>o.id!=='enable'&&!o.disabled);locked.forEach(o=>o.disabled=true);
 const ready=[];
 try{
  for(let i=0;i<active.length;i++){
    bar.textContent='本机识别中 · '+cam+' '+(i+1)+' / '+active.length;
    const result=await window.runPhoto(active[i].img,8);
    if(epoch!==token||n!==8||enabled!==cam)return;
    ready.push(result)
  }
  for(let i=0;i<active.length;i++)Object.assign(active[i],ready[i]);
  render()
 }catch(e){if(token===epoch){closeGate('分析中止');render();toast('当前点位分析中止。'+e.message)}}
 finally{bar.remove();locked.forEach(o=>{if(o.isConnected)o.disabled=false})}
}
function inspect(){
 if(n===8&&(!demo||frame().pixel)){
  const min=s=>Math.floor(sec(s)/60),prefs=new Map();
  for(const f of frames){
   if(f.neural||f.edited||f.ms==null)continue;
   if(!prefs.has(f.cam))prefs.set(f.cam,f.cam===frame().cam?cfg:readPref(f.cam));
   const pref=prefs.get(f.cam),a=min(pref.from),b=min(pref.to);
   const at=Math.floor(f.t/60);
   f.boxes=f.boxes.filter(o=>!f.geo?.includes(o)&&!['外壳与视窗几何','连通壳面及内嵌视窗'].includes(o.method));
   if(!pref.active||!(a<=b?at>=a&&at<=b:at>=a||at<=b))continue;
   if(!f.geo){const st=performance.now();f.geo=coverCandidates(f.img,f.boxes.filter(o=>o.kind==='行人'));f.ms+=Math.round(performance.now()-st)}
   f.boxes.push(...f.geo)
  }
 }
 const f=frame(),r=evaluateJA(n,frames,idx,cfg),src=f.source,zone=zones[n];
 const slides=frames.map((_,i)=>i);
 const txt=n===4?'事件前后图':n===6?'对照图片':'图片序列';
 desk.innerHTML='<div class="stage"><div class="stackj"><div class="jpanel"><div class="sectionhd"><div class="tb"><h2>'+esc(f.cam)+' · '+clock(f.t)+'</h2>'+chip(src,demo?'':'green')+'</div><div class="btns">'+(n===1?act('heat','热力图','heat','sml '+(heat?'sel':'')):'')+(zone?act('zone',drawZone?'取消绘制':n===2?'画禁行区':'画区域','area','sml '+(drawZone?'sel':'')):'')+(n===2?act('walk',drawZone==='walk'?'取消步行区':'画步行区',null,'sml '+(drawZone==='walk'?'sel':'')):'')+act('show',showBoxes?'隐藏标记':'显示标记',null,'sml')+'</div></div><div class="shot '+(drawZone?'zoning':'')+'" id="shot"></div><div class="captionj"><span>'+esc(f.name.slice(0,34))+'</span><span>'+(n===1&&heat?'密度　低 <i style="background:linear-gradient(90deg,#3988ff,#42ffe5,#fbdb4b,#ef3935);display:inline-block;width:72px;height:6px;border-radius:2px"></i> 高':(demo&&!f.pixel?'帧 '+pad(idx+1)+' / '+pad(frames.length):'本机初筛 '+(f.ms??'—')+' ms'))+'</span></div><div class="sectionhd"><h2>'+txt+' <span class="minortxt">'+(idx+1)+' / '+frames.length+'</span></h2><div class="btns">'+act('prev','上一张','prev','sml')+act('next','下一张','right','sml')+'</div></div><div class="jpad lowj"><div class="strip" id="strip">'+slides.map(i=>'<button data-slide="'+i+'" title="'+esc(frames[i].name)+'" class="slide '+(idx===i?'here':'')+'"><span>'+clock(frames[i].t)+'</span></button>').join('')+'</div><div class="rowj wrapj" style="margin-top:8px"><span class="minortxt">'+(n===4?'同点取证窗口 · '+r.context.length+' 张':n===6?'点选图片检查物品轮廓':'按拍摄时间排列 · 同点位连续分析')+'</span>'+act('export','导出证据','down','sml')+'</div></div></div></div><div class="stackj"><div class="jpanel"><div class="sectionhd"><h2>分析结果</h2>'+(n!==4?act('settings','规则设置','set','sml ghost'):'')+'</div><div class="jpad lowj">'+(n===8?toggle('enable','仅开启本点位 · '+cfg.from+' – '+cfg.to,cfg.active):'')+'<div class="nums">'+r.metrics.map(([l,v,u])=>'<div><small>'+esc(l)+'</small><strong>'+esc(v)+'</strong><span>'+esc(u)+'</span></div>').join('')+'</div>'+(n===1?'<div class="scalej">'+['蓝','黄','橙','红'].map((l,i)=>'<span style="--tone:'+['#3389e2','#edba3e','#f18230','#d44356'][i]+'" class="'+(r.level===i?'lit':'')+'">'+l+' ≥ '+[0,...cfg.cuts][i]+'</span>').join('')+'</div>':'')+'<div class="signal '+(n===1&&r.level===3?'high':r.alert?'warn':n===8&&!cfg.active?'off':'')+'"><b>'+esc(r.title)+'</b>'+esc(r.detail)+'</div>'+(n===1||n===5?chart(r):'')+(n===6?'<div class="spark"><strong>局部放大</strong><div id="crops"></div></div>':'')+'</div><div class="barline">'+act('send','送交复核','next','pri full')+'<div class="rowj minortxt" style="margin-top:9px"><span>不自动定性或处置</span><a class="jlink" href="#10">查看看板 →</a></div></div></div><div class="jpanel jpad"><h2 style="margin-bottom:6px">'+'识别范围'+'</h2><p class="minortxt">'+(demo&&!f.pixel?guide[n]:esc(f.note||'请检查候选框。轮廓与颜色只能辅助筛查，未检出不代表没有风险。可在“校正标注”中增删候选。'))+'</p></div></div></div>';
 let img=annotate(idx);img.id='picture';$('shot').append(img);
 const mainPhoto=desk.querySelector('.stage>.stackj:first-child>.jpanel'),summary=desk.querySelector('.stage>.stackj:nth-child(2)>.jpanel');
 const full=mainPhoto.querySelector('.sectionhd .btns');
 full.insertAdjacentHTML('beforeend','<button class="act sml" id="enlarge" type="button" title="放大查看" aria-label="放大查看"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6"/></svg></button>');
 $('enlarge').onclick=()=>{popup(esc(f.cam)+'　'+clock(f.t),'',true);modal.classList.add('p-zoom');let pic=annotate(idx);pic.style.cssText='width:100%;max-height:76vh;object-fit:contain';modal.querySelector('.dcontent').prepend(pic)};
 if(!demo&&canSubmit()){
  const compare=document.createElement('button');compare.className='act sml';compare.type='button';compare.id='detail36';compare.textContent=n===6?'原图放大':'同点对照';compare.onclick=()=>compare36(health36(),idx);full.prepend(compare)
 }
 const metric=summary.querySelector('.nums'),sig=summary.querySelector('.signal');
 metric.before(sig);
 const sendbox=summary.querySelector('.barline');
 const lower=summary.querySelector('.spark');
 if(lower&&n!==6){const section=document.createElement('div');section.className='p-chart';section.append(lower);summary.after(section)}
 window.showSituation?.(desk,n,frames,idx,r,cfg,health36());
 const pin=mainPhoto.querySelector('.sectionhd h2');
 pin.innerHTML='<span class="p-point"></span>'+pin.innerHTML;
 const label=desk.querySelector('.stage>.stackj:nth-child(2)>.jpanel:last-child h2');
 if(label)label.innerHTML=icon('help')+label.innerHTML;
 $('strip').setAttribute('aria-label','图片序列');
 for(const [id,v] of [['show',showBoxes],['heat',heat],['zone',!!drawZone&&drawZone!=='walk'],['walk',drawZone==='walk']])if($(id))$(id).setAttribute('aria-pressed',v);

 if(drawZone)drag(img,z=>{if(drawZone==='walk')cfg.walk=z;else{cfg.zone=z;if(n===5){cfg.allow=false;cfg.whitelist=false;cfg.reason='';cfg.setBy='';cfg.savedAt=''}}savePref();drawZone=false;inspect();toast('已保存 '+f.cam+' 的新区域'+(n===5?'，请重新核定豁免':'') )});
 for(const btn of $('strip').children){
  const i=Number(btn.dataset.slide),t=canvas(160,90);btn.setAttribute('aria-label','第 '+(i+1)+' 张，'+frames[i].cam+' '+clock(frames[i].t));btn.setAttribute('aria-pressed',idx===i);t.getContext('2d').drawImage(frames[i].img,0,0,160,90);btn.prepend(t);btn.onclick=()=>select(i);
 }
 const cur=$('strip').children[idx];$('strip').scrollLeft=cur.offsetLeft-$('strip').clientWidth/2+cur.offsetWidth/2;
 $('prev').disabled=!idx;$('next').disabled=idx===frames.length-1;$('prev').onclick=()=>select(idx-1);$('next').onclick=()=>select(idx+1);
 $('show').onclick=()=>{showBoxes=!showBoxes;inspect()};
 if(n===1)$('heat').onclick=()=>{heat=!heat;inspect()};
 if(n===2)$('walk').onclick=()=>{drawZone=drawZone==='walk'?false:'walk';inspect()};if(zone)$('zone').onclick=()=>{drawZone=!drawZone;inspect()};
 if(n!==4)$('settings').onclick=settings;
 if(n===8){$('enable').onchange=e=>{if(e.target.checked){enabled=frame().cam;cfg.active=true;recordGate('手动启用')}else closeGate('手动停用');scanActive8()};$('send').disabled=!r.alert}
 if(n===6){
  let candidates=[...r.hits.map(i=>f.boxes[i]),...f.boxes.filter((o,j)=>!r.hits.includes(j)&&['长刀疑似','日常长物'].includes(o.kind))];
  if(!candidates.length)$('crops').innerHTML='<p class="minortxt">无候选。可手动画框补充。</p>';
  for(const o of candidates.slice(0,6)){
   const c=objectCrop35(f,o);c.className='cropj';c.tabIndex=0;c.setAttribute('role','button');c.setAttribute('aria-label','展开局部图 '+o.kind+' '+scoreLabel(o));
   c.onclick=()=>{popup('局部核对 · '+esc(o.kind)+' · '+scoreLabel(o),'<div id="view35"></div><p class="minortxt">局部来自未画框原图。初筛分数不等同于真实概率，请对照原图核验。</p>',true);$('view35').append(objectCrop35(f,o))};
   c.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();c.click()}};
   $('crops').append(c);
   let el=document.createElement('p');el.className='minortxt';el.textContent=o.kind+' · '+scoreLabel(o)+'　'+o.tag;$('crops').append(el);
  }
 }
 $('send').onclick=()=>send(idx,r.title,r.detail+' '+r.metrics.map(([l,v,u])=>l+' '+v+u).join('，'));
 $('export').disabled=!canExport();$('export').onclick=async()=>{try{if(!canExport())return;const target=frame(),project=n,button=$('export');if(live)await JA.auditExport('单项证据 #'+pad(n));if(target!==frame()||project!==n||!button.isConnected)return toast('当前画面已切换，请重新导出。');evidence(r)}catch(e){toast(e.message)}};
 if(n===1&&!r.outlook&&r.trend?.length){const chartBox=document.querySelector('.spark');if(chartBox){const e=document.createElement('details');e.className='futureja';e.innerHTML='<summary>未来 10 分钟估算 · 展开逐分钟查看</summary><div>'+r.trend.map(([t,count],i)=>'<span>+'+(i+1)+' 分<b>'+count+' 人</b></span>').join('')+'</div><small>线性外推受样本时长影响，需结合现场核实。</small>';chartBox.append(e)}}
 guardSend(r);signalNav();if(!demo)batchPanel()
}
// Review source images separately from detector output. No disposition is made.
function checkImages34(position){
 const batch=frames,project=n;
 const start=Number.isInteger(position)?position:batch.findIndex(v=>!v.visualCheck);
 let cursor=start<0?idx:start;
 const status=v=>v.visualCheck?.status||'待查看';
 const counts=()=>({pending:batch.filter(v=>!v.visualCheck).length,flag:batch.filter(v=>status(v)==='需再看').length});
 popup('逐张核对','<div id="visual34"></div>',true);
 function show(){
  if(!modal.open||project!==n||batch!==frames)return;
  const v=batch[cursor],t=counts(),box=$('visual34');
  box.innerHTML='<div class="jvbar"><b>'+esc(v.cam)+'　'+clock(v.t)+'</b><span>'+String(cursor+1)+' / '+batch.length+'　'+status(v)+'</span></div><p class="jvsub" role="status">待查看 '+t.pending+'　·　需再看 '+t.flag+'　·　当前展示未画框的图片，点击放大</p><button type="button" id="jvimage" aria-label="切换原图缩放"></button><div class="jvbar">'+act('jvprev','上一张')+act('jvnext','下一张')+act('jvflag','需再看')+act('jvwork','回到该图')+act('jvseen','看过，下一张',null,'pri')+'</div><details><summary>选择图片</summary><div id="jvlist"></div></details><p class="minortxt">核对进度只保留在当前批次，可随批次导出。返回图片后可校正和送审。查看记录不会改变识别结果，也不会自动确认或处置。</p>';
  const thumb=resize(v.img,1600);$('jvimage').append(thumb);
  $('jvimage').onclick=()=>{$('jvimage').classList.toggle('fit34')};
  $('jvprev').disabled=cursor===0;$('jvnext').disabled=cursor===batch.length-1;
  $('jvprev').onclick=()=>{cursor--;show()};$('jvnext').onclick=()=>{cursor++;show()};
  $('jvwork').onclick=()=>{modal.close();select(cursor);$('edit')?.focus()};
  const list=$('jvlist');
  batch.forEach((a,k)=>{let btn=document.createElement('button');btn.type='button';btn.className='act sml';btn.textContent=pad(k+1)+' '+status(a);btn.onclick=()=>{cursor=k;show()};list.append(btn)});
  function mark(value){
   if(batch!==frames||project!==n||!modal.open)return;
   v.visualCheck={at:new Date().toISOString(),status:value};
   const button=$('scan34');if(button)button.textContent=reviewCaption34();
   const order=batch.map((_,i)=>(cursor+i+1)%batch.length);
   const todo=order.find(i=>!batch[i].visualCheck);
   if(todo!==undefined)cursor=todo;
   else if(value==='已查看'){const flag=order.find(i=>status(batch[i])==='需再看');if(flag!==undefined)cursor=flag}
   show();
   if(!counts().pending&&!counts().flag){$('visual34').querySelector('[role=status]').textContent='本批图片已逐张查看。需进一步处理时请回到对应图片校正或送审。'}
  }
  $('jvflag').onclick=()=>mark('需再看');$('jvseen').onclick=()=>mark('已查看')
 }
 show()
}
function reviewCaption34(){
 const pending=frames.filter(v=>!v.visualCheck).length,flag=frames.filter(v=>v.visualCheck?.status==='需再看').length;
 return '逐张核对 · '+(pending?pending+' 张待看':flag?flag+' 张需再看':'已查看')
}
// Keep selected File references outside the exportable batch. No source image is persisted.
const originals36=new WeakMap(), imageStats36=new WeakMap();
function info36(v){
 if(imageStats36.has(v.img))return imageStats36.get(v.img);
 const a=originals36.get(v.img)||v.img,w=a.width,h=a.height,thumb=resize(v.img,240);
 const k=thumb.width,d=thumb.height,buf=thumb.getContext('2d').getImageData(0,0,k,d).data;
 const pix=new Uint8Array(k*d),hist=new Uint32Array(256);let sum=0,lo=0,hi=0;
 for(let i=0;i<pix.length;i++){
  const off=i*4,y=(buf[off]*54+buf[off+1]*183+buf[off+2]*19)>>8;
  hist[y]++;pix[i]=y;sum+=y;lo+=y<18;hi+=y>238
 }
 const total=pix.length,avg=sum/total;
 const q=p=>{let j=0;for(let t=0;t<256;t++)if((j+=hist[t])>=p*total)return t;return 255};
 const flags=[];
 if(Math.min(w,h)<320)flags.push('短边不足 320 像素');
 if(avg<48||lo>total*.6)flags.push('画面偏暗');
 else if(avg>218||hi>total*.6)flags.push('高光过多');
 if(q(.95)-q(.05)<28)flags.push('明暗反差小');
 const result={width:w,height:h,brightness:Math.round(avg),flags};
 imageStats36.set(v.img,result);return result
}
function health36(){
 const last=new Map(),totals=new Map();
 for(const v of frames)if(v.hash){
  const k=v.cam+'|'+v.hash;totals.set(k,(totals.get(k)||0)+1)
 }
 return frames.map((v,i)=>{
  const m=info36(v),reasons=m.flags.slice(),loc=v.cam+'|'+v.day,older=last.get(loc);last.set(loc,i);
  if(v.hash&&totals.get(v.cam+'|'+v.hash)>1)reasons.push('同点重复图');
  if(v.inferred)reasons.push('时间为推算值');
  if(v.binding==='name')reasons.push('候选只匹配文件名');
  if(v.origin==='blank'&&!v.edited)reasons.push('尚未初筛');
  if(older!=null&&[3,4,8].includes(n)&&v.t-frames[older].t>5)reasons.push('与前张相隔 '+(v.t-frames[older].t)+' 秒');
  return {index:i,name:v.name,width:m.width,height:m.height,brightness:m.brightness,reasons}
 })
}
function qualityButton36(container){
 const all=health36(),count=all.filter(x=>x.reasons.length).length;
 const b=document.createElement('button');b.id='inspect36';b.type='button';b.className='act sml q-open'+(count?' q-alert':'');
 b.textContent=count?'检查原图 · '+count+' 张需注意':'原图对照';b.onclick=()=>compare36(all,count?all.find(q=>q.reasons.length).index:idx);
 container.append(b)
}
function compare36(quality,position){
 const source=frames,project=n;
 let cur=position,anchor=-1,zoom=1,cx=.5,cy=.5,view='all',drag=null,urls=[],cycle=0;
 popup('原图核验','<div id="q36"></div>',true);modal.classList.add('compare36');
 const area=$('q36'),active=()=>modal.open&&area.isConnected&&source===frames&&project===n;
 const clear=()=>{cycle++;for(const url of urls)URL.revokeObjectURL(url);urls=[]};
 const close=()=>{clear();modal.removeEventListener('keydown',key);if(area.isConnected)area.replaceChildren()};
 modal.addEventListener('close',close,{once:true});
 const padTime=i=>source[i].cam+' · '+clock(source[i].t);
 function list(){
  return quality.filter(x=>view==='all'||view==='attention'&&x.reasons.length||view==='flag'&&source[x.index].visualCheck?.status==='需再看'||view==='unchecked'&&!source[x.index].visualCheck)
 }
 function jump(j){if(!active()||!source[j])return;cur=j;anchor=-1;drag=null;show()}
 function nav(delta){
  const a=list(),j=a.findIndex(x=>x.index===cur);
  if(j>=0&&a[j+delta])jump(a[j+delta].index)
 }
 function key(e){
  if(!active()||e.target.closest('input,select,textarea')||e.altKey||e.metaKey||e.ctrlKey)return;
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();nav(e.key==='ArrowRight'?1:-1)}
  else if(['+','=','-','0'].includes(e.key)){e.preventDefault();setZoom(e.key==='0'?1:zoom*(e.key==='-'?.5:2))}
 }
 modal.addEventListener('keydown',key);
 function adjust(){
  if(!active())return;
  const bound=x=>Math.max(.5/zoom,Math.min(1-.5/zoom,x));cx=bound(cx);cy=bound(cy);
  area.querySelectorAll('.q-scene img,.q-scene canvas').forEach(pic=>pic.style.transform='translate('+((.5-cx*zoom)*100)+'%,'+((.5-cy*zoom)*100)+'%) scale('+zoom+')');
  area.querySelectorAll('.q-scene').forEach(s=>s.classList.toggle('q-zoomed',zoom>1));
  $('qZoom').textContent=zoom+'×';$('qPlus').disabled=zoom===8;$('qMinus').disabled=zoom===1;
 }
 function setZoom(k){zoom=Math.max(1,Math.min(k,8));adjust()}
 function scene(i,label){
  const v=source[i],meta=quality[i],original=originals36.get(v.img),panel=document.createElement('section'),turn=cycle;
  panel.innerHTML='<div class="q-caption"><strong>'+label+'</strong><span>'+esc(padTime(i))+'</span></div><div class="q-scene"></div><small>'+meta.width+' × '+meta.height+'　·　'+esc(v.name)+'</small>';
  const wrap=panel.querySelector('.q-scene');
  const fallback=()=>{if(!active()||turn!==cycle)return;wrap.replaceChildren(resize(v.img,1440));panel.querySelector('small').textContent='工作预览 · '+esc(v.name);adjust()};
  if(original){
   const src=URL.createObjectURL(original.file);urls.push(src);
   const image=new Image();image.alt=label+' '+padTime(i);image.draggable=false;image.onerror=fallback;image.src=src;wrap.append(image)
  }else wrap.append(resize(v.img,1440));
  wrap.onpointerdown=e=>{
   if(e.button!==0)return;
   if(zoom===1){const rect=wrap.getBoundingClientRect();cx=(e.clientX-rect.left)/rect.width;cy=(e.clientY-rect.top)/rect.height;setZoom(2);return}
   wrap.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx,cy}
  };
  wrap.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;
    cx=drag.cx-(e.clientX-drag.x)/(wrap.clientWidth*zoom);cy=drag.cy-(e.clientY-drag.y)/(wrap.clientHeight*zoom);adjust()
  };
  wrap.onpointerup=wrap.onlostpointercapture=wrap.onpointercancel=()=>{drag=null};
  return panel
 }
 function show(){
  if(!active())return;clear();
  let rows=list();
  if(!rows.some(a=>a.index===cur)&&rows.length){cur=rows[0].index;anchor=-1}
  const here=source[cur],m=quality[cur],available=source.map((v,i)=>({v,i})).filter(x=>x.v.cam===here.cam&&x.v.day===here.day&&x.i!==cur);
  const compare=available.some(x=>x.i===anchor)?anchor:anchor===-2?-1:(available.filter(x=>x.i<cur).at(-1)||available[0])?.i??-1;
  const opts=[['all','全部',quality.length],['attention','需注意',quality.filter(x=>x.reasons.length).length],['unchecked','待查看',source.filter(v=>!v.visualCheck).length],['flag','需再看',source.filter(v=>v.visualCheck?.status==='需再看').length]];
  const j=rows.findIndex(q=>q.index===cur);
  area.innerHTML='<div class="q-line"><select id="qFilter" aria-label="核验范围">'+opts.map(([a,b,c])=>'<option value="'+a+'" '+(view===a?'selected':'')+'>'+b+' ('+c+')</option>').join('')+'</select><div class="q-actions">'+act('qPrev','上一张',null,'sml')+'<span id="qCounter">'+(j+1)+' / '+rows.length+'</span>'+act('qNext','下一张',null,'sml')+'</div></div><div id="qBody"></div>';
  $('qFilter').onchange=e=>{view=e.target.value;anchor=-1;show();$('qFilter').focus()};
  $('qPrev').disabled=j<=0;$('qNext').disabled=j<0||j===rows.length-1;
  $('qPrev').onclick=()=>nav(-1);$('qNext').onclick=()=>nav(1);
  if(j<0){$('qBody').innerHTML='<p class="q-status">当前范围没有图片。选择“全部”继续核对。</p>';return}
  const other=compare===-1?'':('　·　相隔 '+Math.abs(here.t-source[compare].t)+' 秒');
  $('qBody').innerHTML='<div id="qWhy" class="q-status '+(m.reasons.length?'q-warn':'')+'" role="status"><strong>'+esc(here.visualCheck?.status||'待查看')+'</strong>　'+esc(m.reasons.join('、')||'未发现画质或时间异常，仍需人工查看')+'</div>'+
   '<div class="q-line">'+(available.length?'<label>对照图 <select id="qAnchor" aria-label="同点位对照图"><option value="-2">仅看当前图</option>'+available.map(({v,i})=>'<option value="'+i+'" '+(compare===i?'selected':'')+'>'+clock(v.t)+'</option>').join('')+'</select></label>':'<b>原图细节</b>')+
   '<div class="q-actions">'+act('qMinus','缩小',null,'sml')+'<strong id="qZoom"></strong>'+act('qPlus','放大',null,'sml')+act('qReset','复位',null,'sml')+'</div></div>'+
   '<div class="q-grid" id="qScenes"></div><p class="q-tip">点击放大，拖动同步查看。仅比较同日同点位图片'+other+'。画质提示仅作参考，不改变初筛分数。</p>'+
   '<div id="qStrip"></div><div class="q-foot">'+act('qWork','回到该图',null,'sml')+act('qFlag','需再看',null,'sml')+act('qSeen','看过，下一张',null,'pri')+'</div>';
  if($('qAnchor'))$('qAnchor').onchange=e=>{anchor=Number(e.target.value);show();$('qAnchor').focus()};
  const grid=$('qScenes');
  grid.append(scene(cur,'当前图'));if(compare!==-1){grid.append(scene(compare,'对照图'));grid.classList.add('q-double')}
  for(const q of rows){
    const v=source[q.index],button=document.createElement('button');button.type='button';button.dataset.pick36=q.index;
    button.className=q.reasons.length?'q-bad':'';button.setAttribute('aria-pressed',String(q.index===cur));
    button.textContent=pad(q.index+1)+'　'+clock(v.t);button.title=padTime(q.index)+' '+q.reasons.join('、');
    button.onclick=()=>jump(q.index);$('qStrip').append(button)
  }
  const bar=$('qStrip'),hit=bar.querySelector('[aria-pressed=true]');bar.scrollLeft=hit.offsetLeft-(bar.clientWidth-hit.clientWidth)/2;
  $('qMinus').onclick=()=>setZoom(zoom/2);$('qPlus').onclick=()=>setZoom(zoom*2);$('qReset').onclick=()=>setZoom(1);
  $('qWork').onclick=()=>{modal.close();select(cur);$('edit')?.focus({preventScroll:true})};
  const mark=value=>{
   if(!active()||!canSubmit())return;
   here.visualCheck={status:value,at:new Date().toISOString()};$('scan34').textContent=reviewCaption34();
   const next=rows.slice(j+1).concat(rows.slice(0,j)).find(q=>!source[q.index].visualCheck);
   const following=rows[j+1]?.index;
   if(next)cur=next.index;else if(following!=null)cur=following;
   anchor=-1;zoom=1;show()
  };
  $('qSeen').onclick=()=>mark('已查看');$('qFlag').onclick=()=>mark('需再看');
  adjust()
 }
 show()
}

function batchPanel(){
 const f=frame(),panel=document.createElement('div');panel.className='jpanel batchja';
 panel.innerHTML='<div><b>'+esc(f.batch||'当前批次')+'</b>　'+esc(f.day||date())+'　·　'+frames.length+' 张　·　'+(f.fixture?'合成样本 · ':'')+esc(f.source)+'<small>'+esc(f.inferred?'时间由起点与间隔推算，使用前请核对':'按图片文件名读取点位与时刻')+'　'+(f.hash?'SHA-256　'+esc(f.hash.slice(0,12))+'…':'')+'</small></div>'+(canExport()?act('dataout','导出批次记录','down','sml'):'');
 if(n===5&&(cfg.whitelist||cfg.allow)){const msg=document.createElement('strong');msg.style.color='var(--pa-yellow,#994514)';msg.textContent=(cfg.allow?'区域豁免已打开　':'')+(cfg.whitelist?'时段豁免 '+cfg.from+' – '+cfg.to:'')+'　'+(cfg.reason||'请核对豁免原因')+(cfg.setBy?' · '+cfg.setBy:'');panel.append(msg)}
 if(n===8){
  const events=gateList(frames),trace=document.createElement('details'),sum=document.createElement('summary');
  trace.id='gateHistory';trace.className='source36';sum.textContent=(cfg.active?'启用中 · '+enabled+' '+cfg.from+'–'+cfg.to:'识别已关闭')+'　·　本批开关记录 '+events.length;trace.append(sum);
  for(const step of events.slice().reverse()){
   const p=document.createElement('p');p.textContent=new Date(step.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+'　'+step.operator+'　'+step.point+' · '+step.event+'　图片时段 '+step.from+'–'+step.to;trace.append(p)
  }
  const note=document.createElement('p');note.textContent='北京时间。仅保留当前批次最近 100 次变更，随批次记录导出。退出项目后停止该点位识别。';trace.append(note);panel.append(trace)
 }
 const info=document.createElement('details');info.className='ja-batch-quality';
 const unique=new Set(frames.map(v=>v.hash).filter(Boolean)).size;
 const corrected=frames.filter(v=>v.edited).length,tags=frames.filter(v=>v.origin==='external').length;
 const repeat=duplicateAtPoint(frames,f.cam);
 const notice=repeat?'同点位含重复图片':frames.some(v=>v.binding==='name')?'候选只按文件名匹配':corrected?'包含人工校正':tags?'已校验原图摘要':'核对来源与修订';
 const warn=repeat||frames.some(v=>v.binding==='name');
 info.classList.toggle('warning',warn);
 const deltas=(f.revisions||[]).slice(-4).reverse().map(v=>'<li>'+esc(v.reason)+'　'+esc(v.from.cam)+' '+clock(v.from.t)+' · '+v.from.count+' 框 → '+esc(v.to.cam)+' '+clock(v.to.t)+' · '+v.to.count+' 框</li>').join('');
 info.innerHTML='<summary>'+notice+'　·　'+unique+' 张不同原图，'+corrected+' 张有校正</summary><p>本机初筛 '+frames.filter(v=>v.origin==='pixel').length+' 张，外部候选 '+tags+' 张，未初筛 '+frames.filter(v=>v.origin==='blank').length+' 张。校正结果与外部候选需分开核验。导出批次可配合同一组原图恢复，恢复后标注为外部记录。</p>'+(repeat?'<p>同一图片不能证明持续时间或运动。值班版限制此点位的时序送审。</p>':'')+(f.binding==='name'?'<p>文件名相同不能确认图片内容相同。请核对原图，优先使用带图片摘要的候选。</p>':'')+(deltas?'<strong>当前图片最近修订</strong><ul>'+deltas+'</ul>':'');
 if(canSubmit()){
   const button=document.createElement('button');button.type='button';button.id='scan34';button.className='act sml sel';button.textContent=reviewCaption34();button.onclick=()=>checkImages34();panel.append(button)
 }
 if(canSubmit())qualityButton36(panel);
 if(T01Flow.active(n)&&canSubmit()&&frames.length<60){
   const more=document.createElement('button');more.className='act sml';more.type='button';more.id='extendBatch';more.textContent='追加同点图片';more.onclick=()=>openImport(true);panel.append(more)
 }
 panel.append(info);desk.prepend(panel);T01Flow.stats(panel,frames);
 if($('dataout'))$('dataout').onclick=async()=>{
  try{
    const project=n,batch=frames;
    const log=batch.map(({img,geo,...m})=>{
     if(project===8&&(!cfg.active||m.cam!==enabled||['不在启用时段','提示已关闭'].includes(evaluateJA(8,batch,batch.findIndex(f=>f.name===m.name),cfg).title))){m.boxes=[];delete m.original;delete m.revisions;m.edited=false;m.source='停用或时段外，未输出候选'}
     return m
    });
    const timeline=collectSignals().map(g=>({point:g.cam,from:clock(g.start),until:clock(g.end),reason:g.title,frames:g.pictures.map(i=>batch[i].name)}));
    const settings=Object.fromEntries([...new Set(batch.map(f=>f.cam))].map(cam=>[cam,readPref(cam)]));
    const blob=new Blob([JSON.stringify({format:'T01.batch.2',project,origin:'本机图片检查，含候选、来源及修订，不含图片',timeline,settings,activationHistory:project===8?gateList(batch):undefined,processingRuns:T01Flow.summary(batch),imageChecks:health36(),frames:log},null,2)],{type:'application/json'});
    if(live)await JA.auditExport('候选与校正记录 #'+pad(project));
    if(n!==project||frames!==batch||!document.contains(panel))return;
    const href=URL.createObjectURL(blob);download(href,'图片批次-'+pad(project)+'-'+date()+'.json');setTimeout(()=>URL.revokeObjectURL(href),3000)
  }catch(e){toast(e.message)}
 }
}
function evidence(r){
 const views=evidenceFrames35(idx,r),cols=n===4?3:1,items=n===4?r.context:[idx],w=1200,row=n===4?255:685,c=canvas(w,165+Math.ceil(items.length/cols)*row+(n===5?155:0)+Math.ceil(views.length/2)*316),g=c.getContext('2d');
 g.fillStyle='#ffffff';g.fillRect(0,0,w,c.height);g.fillStyle='#151822';g.font='bold 28px sans-serif';g.fillText('#'+pad(n)+'  '+titles[n]+'   /   '+frame().cam+'　'+clock(frame().t)+'   ·   '+r.title,24,43,1145);
 g.font='21px sans-serif';g.fillText((frame().source)+'　|　仅供人工复核　|　'+r.metrics.map(([l,v,u])=>l+' '+v+u).join('   '),24,83,1145);
 g.font='18px sans-serif';g.fillText(r.detail,24,120,1145);
 items.forEach((i,j)=>{let x=(j%cols)*w/cols,y=145+row*Math.floor(j/cols),a=annotate(i),k=Math.min((w/cols-16)/a.width,(row-34)/a.height);g.drawImage(a,x+(w/cols-a.width*k)/2,y,a.width*k,a.height*k);g.fillStyle=i===idx?'#5100a9':'#394459';g.fillText((i===idx?'当前　':'')+clock(frames[i].t),x+18,y+row-10)});
 if(n===5&&r.timeseries.length){let a=r.timeseries,m=Math.max(1,...a.map(x=>x[1])),top=c.height-145;g.fillText('区内人数　'+clock(a[0][0])+' 至 '+clock(a.at(-1)[0]),24,top);g.strokeStyle='#00745c';g.lineWidth=3;g.beginPath();a.forEach(([t,v],i)=>{let x=30+1130*i/Math.max(1,a.length-1),y=top+115-80*v/m;g.lineTo(x,y);if(a.length<25)g.fillText(v,x-5,y-6)});g.stroke()}
 views.forEach(({view,time,label},k)=>{
   const x=20+(k%2)*590,y=155+row+Math.floor(k/2)*316,scale=Math.min(560/view.width,260/view.height);
   g.drawImage(view,x,y,view.width*scale,view.height*scale);g.fillStyle='#163154';g.font='bold 20px sans-serif';g.fillText(label+'　'+time,x,y+289,560)
 });
 download(c.toDataURL('image/jpeg',.94),'复核证据-'+pad(n)+'-'+frame().cam+'-'+frame().t+'.jpg')
}
function drag(c,done){
 let pos=null,backup=null;
 const xy=e=>{const b=c.getBoundingClientRect();return [Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))]};
 const rect=e=>{let [x,y]=xy(e);return {x:Math.min(pos[0],x),y:Math.min(pos[1],y),w:Math.abs(x-pos[0]),h:Math.abs(y-pos[1])}};
 c.onpointerdown=e=>{if(e.button||pos)return;c.setPointerCapture(e.pointerId);pos=xy(e);backup=resize(c,2000)};
 c.onpointermove=e=>{if(!pos)return;let z=rect(e),g=c.getContext('2d');g.drawImage(backup,0,0);g.fillStyle='#6f51ff38';g.strokeStyle='#ffd53d';g.lineWidth=3;g.fillRect(z.x*c.width,z.y*c.height,z.w*c.width,z.h*c.height);g.strokeRect(z.x*c.width,z.y*c.height,z.w*c.width,z.h*c.height)};
 c.onpointercancel=()=>{pos=null;if(backup)c.getContext('2d').drawImage(backup,0,0)};
 c.onpointerup=e=>{if(!pos)return;let z=rect(e);c.onpointercancel();if(z.w>.01&&z.h>.01)done(z)}
}
function toggle(id,label,on){return '<label class="togglej"><input type="checkbox" id="'+id+'" '+(on?'checked':'')+'>'+label+'</label>'}
function field(id,label,v,type='number',extra=''){return '<label>'+label+'<input type="'+type+'" id="'+id+'" value="'+esc(v)+'" '+extra+' required></label>'}
function choose(id,label,opts,v){return '<label>'+label+'<select id="'+id+'">'+opts.map(o=>'<option '+(o===v?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label>'}
function settings(){
 const fields={1:[['area','统计区面积（㎡）',.01,1e6],['yCut','黄色起点（人/㎡）',.001,1000],['oCut','橙色起点（人/㎡）',.001,1000],['rCut','红色起点（人/㎡）',.001,1000]],2:[['speed','快速位移（% 画宽/秒）',.1,200]],3:[['hold','倒地持续（秒）',1,3600]],5:[['jump','60 秒增量（人）',1,1e4],['min','围聚下限（人）',1,1e4],['stay','连续时长（秒）',1,86400]],6:[['threshold','最低置信度（0 至 1）',0,1]],8:[['hold','遮挡持续（秒）',1,3600]]}[n],val={...cfg,yCut:cfg.cuts[0],oCut:cfg.cuts[1],rCut:cfg.cuts[2]};
 const timed=n===5||n===8;
 popup('规则设置 · '+frame().cam,'<form id="settingsform"><div class="minortxt">'+({1:'密度 = 统计区人数 ÷ 区域面积。蓝色从 0 开始，其他起点须依次增大。',2:'按相邻图片的位移和时间差估计，无法换算真实车速。',3:'同点位相邻图片间隔超过 5 秒会重新计时。',5:'白名单只对该点位的当前观察区生效。',6:'形状评分未经概率校准，须结合放大图核对。',8:'只在人工开启且图片时间处于设置区间时提示。'})[n]+'</div><div class="fields">'+fields.map(([id,l,m,M])=>field(id,l,val[id],'number','min="'+m+'" max="'+M+'" step="'+(['min','jump','hold','stay'].includes(id)?1:'any')+'"')).join('')+'</div>'+(n===5?toggle('allow','当前区域为排队区或表演区',cfg.allow)+toggle('whitelist','启用活动时段豁免',cfg.whitelist):'')+(timed?'<div class="fields">'+field('from','开始时间',cfg.from,'time')+field('to','结束时间',cfg.to,'time')+'</div><p class="minortxt">支持跨午夜时段，按图片时间判断。</p>':'')+'<div class="dlgft">'+act('def','恢复默认')+'<button class="act pri">保存设置</button></div></form>');
 if(n===5){
  const reason=document.createElement('label');reason.textContent='豁免原因（启用豁免时填写）';
  const field=document.createElement('input');field.type='text';field.id='exemptReason';field.maxLength=80;field.value=cfg.reason||'';field.placeholder='例如：东门临时检票排队';
  reason.append(field);$('settingsform').querySelector('.dlgft').before(reason)
 }
 $('def').onclick=()=>{if(n===8)closeGate('恢复默认');localStorage.removeItem(prefKey+(live?'live.'+JA.user.name+'.':'exercise.')+n+'.'+frame().cam);enabled=false;loadPref();modal.close();inspect();toast('已恢复默认规则和区域')};
 $('settingsform').onsubmit=e=>{
 e.preventDefault();let a={...cfg};for(let [id] of fields)a[id]=Number($(id).value);
 if(n===1){if(!(a.yCut<a.oCut&&a.oCut<a.rCut))return $('err').textContent='请依次提高黄色、橙色、红色的起点。';a.cuts=[a.yCut,a.oCut,a.rCut]}
 if(timed){a.from=$('from').value;a.to=$('to').value}if(n===5){
  a.allow=$('allow').checked;a.whitelist=$('whitelist').checked;a.reason=$('exemptReason').value.trim();
  if((a.allow||a.whitelist)&&!a.reason)return $('err').textContent='请填写豁免原因，方便交班时核对。';
  a.setBy=JA.user?.name||'';a.savedAt=new Date().toISOString();
 }
 cfg=a;savePref();modal.close();if(n===8){recordGate('更新时段');scanActive8()}else inspect();toast('已保存点位设置')};
}

function scoreLabel(o){return o.manual?'人工补框':Math.round(o.confidence*100)+'%'}
function edit(){
 let at=idx,f=frames[at],list=f.boxes.map(o=>({...o})),changed=false;
 const today=f.cam,steps=[];
 const stash=()=>{steps.push(list.map(o=>({...o})));if(steps.length>40)steps.shift()};
 const protectedEdit=()=>{changed=true;if($('changeReason').value==='人工核对')$('changeReason').value='校正点位或时间'};

 popup('校正标注 · '+pad(n),'<form id="ef"><div class="rowj wrapj"><div class="tb"><label>图片 <select id="pick">'+frames.map((p,i)=>'<option value="'+i+'" '+(i===at?'selected':'')+'>'+pad(i+1)+'　'+p.cam+' '+clock(p.t)+'</option>').join('')+'</select></label></div><span class="minortxt">选类别后在图上拖框，点击标签可删除</span></div><div class="fields">'+choose('cam','点位',cams,today)+field('tm','拍摄时间',clock(f.t),'time','step="1"')+choose('kind','目标类别',kinds,({3:'倒地',4:'冲突',6:'长刀疑似',8:'全脸面具'})[n]||'行人')+field('tag','颜色与物品（可选）','','text','maxlength="32" placeholder="如 红色外套 黑色双肩包"').replace('required','')+'</div><div id="edWrap"></div><div id="elabels" class="btns"></div><div class="fields">'+choose('changeReason','本次校正原因',['人工核对','漏检补框','删除误报','修正位置或类别','校正点位或时间','重新初筛'],'人工核对')+'</div><div class="dlgft">'+act('backEdit','撤销一步')+act('undo','清空框')+act('redetect','重新初筛')+'<button class="act pri">保存校正</button></div><p class="minortxt">手工框单独标识，不代表模型置信度。可回退本次编辑，保存时记录校正原因。换图前请保存。禁止写入姓名、身份信息或敏感特征。</p></form>',true);
 $('pick').onchange=e=>{if(changed){e.target.value=at;return $('err').textContent='请先保存本张图片的校正，或关闭窗口放弃编辑。'}if(n===8&&frames[+e.target.value].cam!==f.cam)closeGate('校正切换点位');idx=+e.target.value;loadPref();render();edit()};
 $('cam').oninput=$('tm').oninput=protectedEdit;
 $('backEdit').onclick=()=>{if(!steps.length)return;list=steps.pop();changed=true;draw()};
 const draw=()=>{
  $('backEdit').disabled=!steps.length;
  let c=annotate(at,true,list);c.id='edCanvas';$('edWrap').replaceChildren(c);
  $('elabels').innerHTML=list.map((o,j)=>'<button type="button" class="act sml" data-del="'+j+'">'+(j+1)+' '+o.kind+' '+esc(o.tag)+' ×</button>').join('')||'<span class="minortxt">暂无候选。选好类别后，在图上拖动添加。</span>';
  $('elabels').querySelectorAll('button').forEach(b=>b.onclick=()=>{stash();list.splice(+b.dataset.del,1);changed=true;$('changeReason').value='删除误报';draw()});
  drag(c,z=>{if(list.length>=1200)return $('err').textContent='已达到 1200 个框的上限';stash();$('changeReason').value='漏检补框';list.push({kind:$('kind').value,tag:$('tag').value.trim(),x:z.x+z.w/2,y:z.y+z.h/2,w:z.w,h:z.h,manual:true});changed=true;draw()})
 };
 draw();$('undo').onclick=()=>{stash();$('changeReason').value='删除误报';list=[];changed=true;draw()};
 $('redetect').onclick=async e=>{const b=e.currentTarget;b.disabled=true;b.textContent='正在分析…';try{const res=await initialDetect(f.img,n,n===5&&frames.some(v=>v!==f&&v.cam===f.cam&&v.day===f.day));if(!b.isConnected)return;stash();$('changeReason').value='重新初筛';list=res.boxes;changed=true;draw();$('err').textContent='初筛 '+res.ms+' ms，共 '+list.length+' 个候选。保存后替换当前标注。'}catch(e){if(b.isConnected)$('err').textContent=e.message}finally{b.disabled=false;b.textContent='重新初筛'}};
 $('ef').onsubmit=e=>{e.preventDefault();const cam=$('cam').value,t=sec($('tm').value);
 if(frames.some(b=>b!==f&&b.cam===cam&&b.t===t))return $('err').textContent='同一点位的图片时间重复，请核对。';
 if(live&&new Date(f.day+'T'+clock(t)+'+08:00').getTime()>Date.now())return $('err').textContent='校正后的时刻不能晚于当前北京时间。';
 if((f.revisions||[]).length>=100)return $('err').textContent='本图已达 100 次校正，请保存批次并重新核对。';
 if(!f.original)f.original={boxes:structuredClone(f.boxes),cam:f.cam,t:f.t,source:f.source};
 if(n===8&&cam!==f.cam)closeGate('校正切换点位');
 delete f.visualCheck;f.revisions=[...(f.revisions||[]),{at:new Date().toISOString(),reason:$('changeReason').value,from:{cam:f.cam,t:f.t,count:f.boxes.length},to:{cam,t,count:list.length}}];
 f.cam=cam;f.t=t;f.boxes=list;f.source='人工校正';f.note='本帧含人工核验或补充的候选，不计入原始识别准确率。';f.edited=true;frames=[...frames].sort((a,b)=>a.t-b.t);idx=frames.indexOf(f);if(n===4)contactMotion(frames);if(n===3)window.actionSequence(frames,n);if(!demo)imports[n]=frames;modal.close();loadPref();render();toast('已更新并重新计算')};
}
function openImport(append=false){
 
 append=append===true&&T01Flow.active(n)&&!demo&&frames.length>0;
 const original=append?frames.slice():[],focus=append?frame():null;
 const now=n,any=false;
 popup(append?'追加同日图片 · 保留当前批次':'导入本地图片','<form id="load"><p style="margin-top:0">按时间导入一组同日图片。仅使用公开许可、合成或经同意的自摄样本，禁止真实监控图片。</p><input type="file" class="filej" required id="pictures" accept="image/jpeg,image/png,image/webp" multiple><div class="minortxt">最多 60 张，每张 ≤ 15 MB。按“东门_150005.jpg”命名可读取点位与时分秒。'+'可用点位为东门、中庭、西巷、北口。所有图片必须按此命名。'+'</div><div class="fields">'+field('captureDay','采集日期',date(),'date','max="'+date()+'"')+field('batch','批次名称','图片核验 '+pad(n),'text','maxlength="48"')+choose('engine','识别方式',['本机视觉模型','仅载入图片'],'本机视觉模型')+'</div><details><summary>导入候选或恢复批次 JSON（可选）</summary><p class="minortxt">可选同项目导出的批次和全部原图，逐张核验内容与日期后恢复校正。使用当前规则，08 保持关闭。普通 JSON 仅按同名覆盖，未匹配项按上方方式分析。</p><input class="filej" id="sidecar" type="file" accept=".json"></details><div class="minortxt" style="margin-top:10px">自动识别只读取图片像素。自动识别时请留空 JSON，首次加载模型需要一些时间。动作判断需要同一机位的连续画面。'+''+'</div>'+toggle('consent','确认图片有使用授权，已核对采集时间和点位',false)+'<div class="dlgft">'+(any?act('reuse','复用 #'+pad(any)+' 图片'): '')+'<button class="act pri">开始分析</button></div></form>');
 if(append){
  $('batch').value=focus.batch;$('batch').readOnly=true;
  $('captureDay').value=focus.day;$('captureDay').readOnly=true;

  const p=document.createElement('p');p.className='ja-short';
  p.textContent='只选 '+focus.cam+' 缺少的同日图片。时间、点位或名称冲突将取消追加并保留原批次。合并后最多 60 张。';
  $('load').prepend(p)
 }
 const form=$('load'),picker=$('pictures'),preview=document.createElement('div');
 preview.id='files36';preview.className='q-status';preview.setAttribute('role','status');
 picker.after(preview);
 const refresh=()=>{
  const files=[...picker.files],count=files.length,issues=[];
  if(!count){preview.textContent='可从文件夹拖入图片，或点击上方选取。';preview.className='q-status';return}
  const bad=files.filter(f=>f.size>15*1024*1024||!/^image\/(jpeg|png|webp)$/.test(f.type));
  if(count+original.length>60)issues.push('超出 '+(count+original.length-60)+' 张，请拆分批次');
  if(bad.length)issues.push(bad.length+' 张格式或大小不合要求');
  if(new Set(files.map(f=>f.name)).size!==count)issues.push('存在同名文件');
  const times=files.map(f=>f.name.match(/(东门|中庭|西巷|北口)[_-]([01]\d|2[0-3])([0-5]\d)([0-5]\d)(?:[._-]|$)/)).filter(Boolean);
  if(times.length<count)issues.push((count-times.length)+' 张未读到点位或时间，'+(live||append?'请更名后导入':'将按下方设置推算'));
  const cams=new Set(times.map(v=>v[1]));
  if(new Set(times.map(v=>v.slice(1).join(''))).size!==times.length)issues.push('同点位同一秒存在多张图');
  if(!append&&!demo&&frames.some(v=>v.edited||v.visualCheck))issues.push('新批次会替换本页校正及查看进度，请先保存需要的记录');
  preview.textContent=count+' 张 · '+(files.reduce((s,f)=>s+f.size,0)/1048576).toFixed(1)+' MB'+(cams.size?' · '+[...cams].join('、'):'')+(issues.length?'　'+issues.join('。'):'　文件名已识别，请确认来源与时间');
  preview.className='q-status'+(issues.length?' q-warn':'')
 };
 refresh();picker.onchange=refresh;
 form.ondragover=e=>{if(e.target.id==='sidecar')return;e.preventDefault();form.classList.add('drag36')};
 form.ondragleave=e=>{if(!form.contains(e.relatedTarget))form.classList.remove('drag36')};
 form.ondrop=e=>{
  form.classList.remove('drag36');if(e.target.id==='sidecar')return;e.preventDefault();
  try{if(e.dataTransfer.files.length){picker.files=e.dataTransfer.files;refresh()}}
  catch{$('err').textContent='此浏览器暂不支持拖入，请点选文件。'}
 };

 $('load').onsubmit=async e=>{
  e.preventDefault();if(!$('consent').checked)return $('err').textContent='请先确认图片来源。';
  const captureDay=$('captureDay').value,batch=$('batch').value.trim();
  if(!batch||captureDay>date())return $('err').textContent='请核对采集日期和批次名称。';
  const files=Array.from($('pictures').files).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true})),base=0,gap=0,cam='',engine=$('engine').value;
  if(!files.length||files.length>60||files.some(f=>f.size>15*1024*1024||!/^image\/(jpeg|png|webp)$/.test(f.type)))return $('err').textContent='请选择 1 至 60 张合规的 JPG、PNG 或 WebP 图片，每张不超过 15 MB。';
  if(new Set(files.map(f=>f.name)).size!==files.length)return $('err').textContent='存在同名图片，请分别导入或更名。';
  const j=$('sidecar').files[0];let ann={},restore=null,manifest=null;
  if(j){
   try{
    if(j.size>12582912)throw Error();
    const doc=JSON.parse(await j.text());if(!doc||Array.isArray(doc)||typeof doc!=='object')throw Error();
    if(doc.format==='T01.batch.2'){
     if(append||doc.project!==n||doc.frames?.length!==files.length||!Array.isArray(doc.frames))throw Error('batch');
     restore=new Map(doc.frames.map(v=>[v.name,v]));
     for(const file of files){
      const v=restore.get(file.name);
      if(!v||!cams.includes(v.cam)||!Number.isInteger(v.t)||v.t<0||v.t>=86400||v.day!==captureDay||!validHash(v.hash))throw Error('batch');
      v.boxes=clean(v.boxes,true);
      if(v.edited){
       if(!v.original||!cams.includes(v.original.cam)||!Number.isInteger(v.original.t)||v.original.t<0||v.original.t>=86400)throw Error('batch');
       v.original={cam:v.original.cam,t:v.original.t,source:'已导入记录',boxes:clean(v.original.boxes,true)};
       v.revisions=validHistory(v.revisions);
      }
     }
    }else{
     if(doc.format==='T01.model.1'){
      manifest=doc.images;
      if(!manifest||!files.every(f=>Object.hasOwn(manifest,f.name)&&validHash(manifest[f.name].sha256)))throw Error('model');
      ann=Object.fromEntries(files.map(f=>[f.name,manifest[f.name].boxes]));
     }else ann=doc;
     if(!files.some(f=>Object.hasOwn(ann,f.name)))throw Error();
     for(const file of files)if(Object.hasOwn(ann,file.name))ann[file.name]=clean(ann[file.name]);
    }
   }catch(err){if(e.target!==$('load'))return;return $('err').textContent=err.message==='batch'?'恢复需要同项目、相同采集日期和完整原图，不能用于追加。':err.message==='model'?'模型候选未覆盖全部所选图片，或原图摘要无效。':'候选文件格式、文件名、类别或坐标有误，请按说明核对。'}
  }
  const inputs=files.map((file,i)=>{const m=file.name.match(/(东门|中庭|西巷|北口)[_-]([01]\d|2[0-3])([0-5]\d)([0-5]\d)(?:[._-]|$)/);return {file,inferred:!m,cam:m?m[1]:cam,t:m?+m[2]*3600+(+m[3])*60+(+m[4]):base+gap*i}}).sort((a,b)=>a.t-b.t);
  if(restore){
   for(const row of inputs){const v=restore.get(row.file.name);
    if(live&&(v.inferred||row.inferred))return $('err').textContent='值班版不可使用推算的时刻。';
    row.cam=v.cam;row.t=v.t;row.inferred=!!v.inferred;
   }
   inputs.sort((a,b)=>a.t-b.t)
  }
  if(append){
   if(files.length+original.length>60||captureDay!==focus.day)return $('err').textContent='合并后须为同日图片且不超过 60 张。';
   if(inputs.some(i=>i.inferred||i.cam!==focus.cam))return $('err').textContent='请使用当前点位和准确时间命名补充图片，例如 '+focus.cam+'_150000.png。';
   if(inputs.some(i=>original.some(f=>f.name===i.file.name||f.cam===i.cam&&f.t===i.t)))return $('err').textContent='图片与原批次同名或时刻重复。请只追加缺少的图片。';
  }
  if(live&&inputs.some(i=>i.inferred))return $('err').textContent='值班库不接受推算的时间。请按实际点位与时刻命名所有图片，例如 东门_150005.jpg。';
  if(live&&Date.parse(captureDay+'T'+clock(inputs.at(-1).t)+'+08:00')>Date.now())return $('err').textContent='采集时刻晚于当前北京时间，请核对日期、时区和文件名。';
  if(new Set(inputs.map(i=>i.cam+'-'+i.t)).size!==inputs.length)return $('err').textContent='发现同点位同一秒的多张图片，请更名后再导入。';
  if(inputs.at(-1).t>=86400)return $('err').textContent='时间跨日，请缩短间隔或拆分为同一天的图片。';
  if(now!==n||!modal.open||e.target!==$('load'))return;modal.close();let token=++epoch;desk.innerHTML='<div class="loadingj"><h2>正在本机分析</h2><progress id="bar" max="'+files.length+'" value="0"></progress><p id="percent"></p><br><button id="stop">取消导入</button></div>';
  $('stop').onclick=()=>{epoch++;render()};$('mast').querySelectorAll('button').forEach(b=>b.disabled=true);
  let results=[],currentFile="";
  const advance=T01Flow.start({desk,project:n,prior:original,readPref,clock,resize,valid:()=>token===epoch});
  const sequence=cam=>n===5&&inputs.filter(v=>v.cam===cam).length+original.filter(v=>v.day===captureDay&&v.cam===cam).length>1;
  const cap=(n===5&&append&&focus.inputCap)||(files.length+original.length>20?960:1440);
  try{
   if(n===5&&append){
    for(const [index,old] of original.entries()){
     if(old.cam!==focus.cam||old.day!==captureDay||old.countMode!=='single'||old.origin!=='pixel'||old.edited||old.restored)continue;
     currentFile=old.name;$('percent').textContent='统一连续计数尺度 · '+old.name;
     const refreshed=await initialDetect(old.img,n,true);
     if(token!==epoch)return;
     // Work on the draft only. Cancel or decode failure leaves the saved frame intact.
     const clone={...old,...refreshed,priorSingleMs:old.ms};
     clone.captureQuality=info36(clone);original[index]=clone;
    }
   }
   for(let item of inputs){
    if(token!==epoch)return;
    const {file,cam,t}=item;currentFile=file.name;$('percent').textContent=(results.length+1)+' / '+files.length+'　'+file.name;
    await new Promise(r=>setTimeout(r,10));
    if(token!==epoch)return;
    const fileStart=performance.now();
    const hash=globalThis.crypto?.subtle?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join(''):'';
    if((manifest||restore)&&(!hash||hash!==(restore?restore.get(file.name).hash:manifest[file.name].sha256)))throw Error('图片内容与记录摘要不一致，未恢复。');
    if(live&&(!hash||!window.fixtureHashes||window.fixtureHashes.includes(hash)))throw Error('无法核验原图或检测到合成样本，请核对来源。');
    if(token!==epoch)return;
    let bmp=await createImageBitmap(file);if(token!==epoch){bmp.close();return}if(bmp.width*bmp.height>42000000||Math.max(bmp.width/bmp.height,bmp.height/bmp.width)>8){bmp.close();throw Error('图片过大或过长，请调整后重试。')}
    let img=resize(bmp,cap);originals36.set(img,{file,width:bmp.width,height:bmp.height});bmp.close();
    let result;
    if(restore){
     const r=restore.get(file.name);result={boxes:r.boxes,source:'恢复批次 JSON',origin:'external',binding:'sha256',restored:true};
     if(r.edited)Object.assign(result,{edited:true,revisions:r.revisions,original:r.original,source:'恢复批次 JSON · 人工校正'});
    }else result=Object.hasOwn(ann,file.name)?{boxes:ann[file.name],origin:'external',binding:manifest?'sha256':'name',source:manifest?'模型候选 JSON · 已核图':'本地候选 JSON'}:engine==='仅载入图片'?{boxes:[],origin:'blank',source:'待标注'}:await initialDetect(img,n,sequence(cam));
    if(token!==epoch)return;
    if(append&&n!==6&&hash&&[...original,...results].some(f=>f.cam===cam&&f.hash===hash))throw Error('同点位存在内容相同的图片，已取消追加，避免重复计时。');
    if(!live&&window.fixtureHashes?.includes(hash))result.fixture=true;
    results.push({name:file.name,img,t,cam,hash,day:captureDay,batch,inferred:item.inferred,...(n===5?{inputCap:cap}:{}),...result});
    results.at(-1).captureQuality=info36(results.at(-1));
    $('bar').value=results.length;
    if(advance)await advance(results.at(-1),results,fileStart);
   }
   if(token!==epoch)return;
   if(append){
    frames=imports[n]=original.concat(results).sort((a,b)=>a.t-b.t);
    const latest=frames.findLastIndex(v=>v.cam===focus.cam);
    idx=n===4?frames.indexOf(focus):latest;
    if(n===4)contactMotion(frames);
    if(n===3)window.actionSequence(frames,3);
    drawZone=false;showBoxes=true;loadPref();
    if(n!==4){
     const fresh=collectSignals().find(g=>g.pictures.some(i=>results.includes(frames[i])));
     if(fresh){idx=fresh.pictures.find(i=>results.includes(frames[i]));loadPref()}
    }
    render();
    toast('已追加 '+results.length+' 张'+(n===4?'，同点连续证据共 '+evaluateJA(4,frames,idx,cfg).context.length+' 张':'，已重新计算批次提示'));
   }else loadImages(results);
  }catch(err){if(token===epoch){render();const reason=err.name==='InvalidStateError'?'图片数据无法解码，请从原始文件重新导出 JPG、PNG 或 WebP。':err.message;
    toast('导入中止，原批次保留。'+reason);
    const note=document.createElement('div');note.className='jpanel batchja';note.setAttribute('role','alert');note.id='retry36';
    note.innerHTML='<div><strong>未替换原批次</strong>　'+esc(currentFile)+'<small>'+esc(reason)+'</small></div>'+act('pick36','重新选图',null,'sml');
    desk.prepend(note);$('pick36').onclick=()=>openImport(append)}}
 }
}
function validHash(v){return typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)}
function validHistory(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>100)throw Error('batch');
 const event=p=>{
  if(!p||!cams.includes(p.cam)||!Number.isInteger(p.t)||p.t<0||p.t>=86400||!Number.isInteger(p.count)||p.count<0||p.count>1200)throw Error('batch');
  return {cam:p.cam,t:p.t,count:p.count}
 };
 return rows.map(v=>{
  if(!['人工核对','漏检补框','删除误报','修正位置或类别','校正点位或时间','重新初筛'].includes(v.reason)||typeof v.at!=='string'||v.at.length!==24||!Number.isFinite(Date.parse(v.at)))throw Error('batch');
  return {reason:v.reason,at:v.at,from:event(v.from),to:event(v.to)}
 })
}
function clean(arr,restoring=false){
 if(!Array.isArray(arr)||arr.length>1200)throw Error('候选格式错误');
 return arr.map(o=>{if(!kinds.includes(o?.kind)||!(restoring&&o.manual===true?['x','y','w','h']:['x','y','w','h','confidence']).every(k=>typeof o[k]==='number'&&Number.isFinite(o[k])&&o[k]>=0&&o[k]<=1)||o.w<=0||o.h<=0||o.x-o.w/2<-.002||o.y-o.h/2<-.002||o.x+o.w/2>1.002||o.y+o.h/2>1.002)throw Error('无效候选');
 return {x:o.x,y:o.y,w:o.w,h:o.h,kind:o.kind,...(restoring&&[7,9].includes(n)&&o.autoSearch===true?{autoSearch:true}:{}),...(restoring&&o.manual===true?{manual:true}:{confidence:o.confidence}),...(restoring&&o.subdued===true?{subdued:true}:{}),tag:String(o.tag??'').slice(0,40)}})
}
async function initialDetect(img,mode,sequence=false){
 if(mode===8)return {boxes:[],origin:'pixel',neural:true,source:'等待启用点位',ms:null,note:'请先设置时段并手动开启点位。'};
 return window.runPhoto(img,mode,sequence);
}
function loadImages(list){
 imports[n]=frames=list;demo=false;idx=n===4?Math.floor(list.length/2):[1,2,3,5,8].includes(n)?list.length-1:0;drawZone=false;showBoxes=true;enabled=false;loadPref();focusFirstSignal();render();toast('已载入 '+list.length+' 张 · 请核对时间与候选框')
}
document.addEventListener('keydown',e=>{
 if(!n||n===10||n===7||n===9||modal.open||document.querySelector('dialog[open]')||!$('strip')||e.ctrlKey||e.altKey||e.metaKey||e.target.closest('input,select,textarea,[contenteditable]'))return;
 if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
 const j=idx+(e.key==='ArrowRight'?1:-1);if(!frames[j])return;
 e.preventDefault();select(j);$('strip')?.querySelector('.here')?.focus({preventScroll:true})
});
JA.init().then(ok=>{if(!ok)return;if(!location.hash)history.replaceState(null,'',canSubmit()?'#home':'#10');window.addEventListener('hashchange',route);route()}).catch(e=>{desk.textContent='无法启动工作台。'+e.message});
})();

