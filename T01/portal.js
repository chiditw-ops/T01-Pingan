(function(){
'use strict';
const $=id=>document.getElementById(id),pad=i=>String(i).padStart(2,'0'),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const paths={
 find:'M20.7 20.7l-5.2-5.2M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
 bell:'M5 9a7 7 0 0 1 14 0v5l2 3H3l2-3zm5 11q2 2 4 0',
 arr:'M4 12h16m-6-6 6 6-6 6',chev:'M9 5l7 7-7 7',back:'M15 5l-7 7 7 7',close:'M5 5l14 14M5 19 19 5',
 pin:'M19 10q0 5-7 12-7-7-7-12a7 7 0 1 1 14 0zm-4.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 book:'M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1zM12 5v15',
 file:'M4 3h9l6 6v12H4zM13 3v6h6M8 13h7m-7 4h5',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 pic:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2zm-2 14 5-5 4 4 3-3 6 6M17 8a1.4 1.4 0 1 1-2.8 0A1.4 1.4 0 1 1 17 8',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3v.1',
 eye:'M2 12q10-15 20 0-10 15-20 0zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 graph:'M3 4v16h18M7 15l4-6 4 3 5-7',
 home:'M3 10l9-8 9 8v11h-7v-7h-4v7H3z', stamp:'M4 3h16v18H4zM8 8h8m-8 4h5m-5 4h3',
 refresh:'M4 4v6h6M4 10a8.3 8.3 0 1 1 1.5 7',
 list:'M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1'
};
const ico=k=>`<svg class="pico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
const labels=['智能巡查','客流预警','车辆穿行','持续倒地','肢体冲突','异常聚集','长物筛查','跨点检索','遮面与包裹','一句话查图','复核看板'];
const explain=['','区域计数、进出变化与密度热力图','识别三类目标，核对禁行区及步行区','按连续画面检查倒地时长','对照前后画面，排除日常动作','关注人数突增与长时间围聚','对照道具和日常长物的局部特征','按外观和时间串联四个点位','手动开启，按指定时段检查','用时间、颜色和随身物品检索','按点位复核、登记处置与生成日报'];
const more=['','人群 人数 流量 客流量 统计','汽车 电动车 自行车 机动车 车速','跌倒 晕倒 摔倒','斗殴 打架','聚众 活动 排队 白名单','长刀 刀具 管制物品','以图搜图 以图查图 行李箱 轨迹 跨摄像头','头套 面具 快递 大件','查照片 搜图 红衣 背包 中文 文本','值班 确认 误报 待办 待复核'];
const tools=[];
const roles={admin:'管理员',viewer:'查看员',operator:'操作员',reviewer:'复核员'};
let ctx,rows=[],failed=false,loaded=0,reading=null;
const route=i=>i?'#'+pad(i):'#home',hasTools=()=>false;
const logo=`<a class="p-logo" href="#home" aria-label="平安街区首页">平安街区</a>`;
const mode=()=>location.protocol==='https:'?'内网值班':'本机值班';
const pArt=i=>`<span class="p-art art${i}"></span>`;
const pCol=i=>['purple','blue','orange','rose','coral','green','gold','purple','cyan','blue','green'][i];
function pending(){return rows.filter(x=>x.status==='待复核')}
function updateBell(){
 let count=pending().length;
 if(!$('pbadge'))return;
 $('pbadge').hidden=failed||!count;$('pbadge').textContent=count>99?'99+':count;
 $('pbell').setAttribute('aria-label',`复核看板${!failed?'，当前列表 '+count+' 条待复核':''}`)
}
async function refresh(force=false){
 if(reading)return reading;
 if(!force&&Date.now()-loaded<15000){updateBell();return}
 reading=(async()=>{
  try{
    let data;
    data=await JA.list();
    if(!Array.isArray(data))throw Error();
    rows=data.map(({id,title,cam,date,time,status,project,demo})=>({id,title,cam,date,time,status,project,demo}));
    failed=false;loaded=Date.now();
  }catch{rows=[];failed=true;loaded=0}
  updateBell();
 })();
 try{await reading}finally{reading=null}
}
function record(id){
 if(!rows.some(x=>x.id===id))return;
 JA.focusReview=id;
 if(location.hash==='#10')ctx.reroute();else location.hash='#10'
}
function help(){
 if(ctx.n)return ctx.info();
 ctx.popup('使用说明',`<h3>从这里开始</h3><p>在首页选择图片或文件夹，确认来源后开始本机分析。可选的模型 API 复查会将缩略图发往指定服务。AI 学习中心使用已授权的识别统计与复核结论，只有管理员可以发布新版本。打开任一结果，可按项目查看证据、送审和导出报告。顶部导航可独立使用十个专业项目。</p><h3>${mode()}</h3><p>按岗位权限导入图片、查看自动识别结果和复核记录。本机保留本账号的批次摘要。切换专业项目不会关闭首页结果。刷新或退出会释放原图，复核看板另存送审证据。</p><p>禁止使用真实监控图、进行身份识别或依据提示自动处置。仅限授权席位。</p>`)
}
function mount(c){
 ctx=c;const {n}=ctx;
 document.body.classList.toggle('isHome',!n);
 document.body.dataset.project=pad(n);
 const top=$('topbar');
 if(!top.querySelector('.p-logo')){
 top.innerHTML=`<div class="p-head"><div class="p-wrap p-line">${logo}<div id="pfind"><form id="pform" role="search"><input id="pinput" type="search" placeholder="搜索项目、点位或复核记录" aria-label="全局搜索" maxlength="90" autocomplete="off" aria-controls="phits" aria-expanded="false"><button id="px" type="button" aria-label="清空搜索" hidden>${ico('close')}</button><button type="submit" class="p-go" aria-label="搜索">${ico('find')}</button></form><div id="phits" hidden></div></div>
 <div class="p-controls"><button id="how" aria-label="使用说明" title="使用说明">${ico('help')}</button><a href="#10" id="pbell" title="复核看板">${ico('bell')}<b hidden id="pbadge"></b></a>
 <button id="account" title="${esc(roles[JA.user.role])} · 账户与登录设置"><b>${esc(JA.user.name.slice(0,1))}</b><span>${esc(JA.user.name)}</span></button></div></div><div class="p-nav-wrap"><nav id="pnav" class="p-wrap" aria-label="项目导航">${labels.map((l,i)=>`<a href="${route(i)}" data-tab="${i}">${i===10?ico('grid'):''}${l}</a>`).join('')}</nav><button type="button" id="pmenu" aria-label="展开全部项目" title="全部项目"></button></div></div>`;
 JATheme.mount(top.querySelector('.p-controls'),true);
 $('how').onclick=help;
 $('pmenu').innerHTML=ico('list');
 $('pmenu').onclick=()=>{
   ctx.popup('全部项目','<nav class="p-drawer">'+labels.map((name,i)=>'<a href="'+route(i)+'" class="'+(i===ctx.n?'current':'')+'">'+(i?ctx.icon(i):ico('home'))+name+'</a>').join('')+'</nav>');
   document.querySelector('.p-drawer').onclick=e=>{if(e.target.closest('a'))$('modal').close()}
 };
 
 top.addEventListener('click',e=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button||ctx.n||!e.target.closest('a[href="#home"]'))return;
  e.preventDefault();T01Patrol.showHome()
 });
 $('account').onclick=()=>JA.account();
 setupSearch();
 }
 $('phits').hidden=true;$('pinput').setAttribute('aria-expanded','false');$('pinput').value='';$('px').hidden=true;
 const old=$('pnav').querySelector('[aria-current]');old?.removeAttribute('aria-current');
 const current=$('pnav').querySelector(`[data-tab="${n}"]`);current.setAttribute('aria-current','page');
 let nav=$('pnav'),left=current.offsetLeft-nav.offsetLeft;
 if(old!==current&&nav.scrollWidth>nav.clientWidth)nav.scrollLeft=left-(nav.clientWidth-current.offsetWidth)/2;const setMenu=()=>{$('topbar')?.classList.toggle('extraTabs',nav.scrollWidth>nav.clientWidth+1)};if(!old)window.addEventListener('resize',setMenu);setMenu();
 $('mast').hidden=!n;
 document.querySelector('.site > footer').innerHTML=`<b>平安街区</b><span>仅限授权席位 · ${mode()} · 默认本机分析 · 所有提示均须人工复核</span>`;
 document.title=n?`${pad(n)} · ${c.titles[n]} | 平安街区`:'平安街区 · 工作首页';
 if(!n)home();else {window.T01Patrol.away();if(n!==10)refresh()}
}
function setupSearch(){
 const input=$('pinput'),box=$('phits'),clear=$('px');let position=-1;
 function close(){box.hidden=true;input.setAttribute('aria-expanded','false');position=-1}
 function fill(){
  const str=input.value.trim().toLowerCase().replace(/^#/,''),words=str.split(/\s+/).filter(Boolean);
  clear.hidden=!str;
  const match=s=>words.every(x=>s.toLowerCase().includes(x));
  const ids=labels.map((_,i)=>i).filter(i=>i&&match(`${pad(i)} ${labels[i]} ${explain[i]} ${ctx.titles[i]} ${more[i]}`));
  const events=str?rows.filter(x=>match([x.title,x.cam,x.date,x.time,x.status,x.id].join(' '))).slice(0,5):[];
  const refs=hasTools()?tools.filter(x=>str&&match(x[1]+x[3])):[];
  position=-1;
  const currentSearch=window.T01Patrol?.canSearch()&&str;
  box.innerHTML=(currentSearch?'<button type="button" data-patrol-search="1">'+ico('pic')+'查找本批图片 · '+esc(input.value.trim())+'</button>':'')+(ids.length?`<small>${str?'项目':'按项目进入'}</small><div class="p-hitsgrid">${ids.map(i=>`<a href="${route(i)}"><em>${pad(i)}</em>${labels[i]}</a>`).join('')}</div>`:'')+
   (events.length?`<small>复核记录 · 最近列表</small>`+events.map(x=>`<button data-item="${esc(x.id)}">${ico('pin')}<span>${esc(x.cam)} · ${esc(x.title)}</span><time>${esc(x.time)}</time></button>`).join(''):'')+
   (refs.length?'<small>工具</small>'+refs.map(([url,t,ic])=>`<a href="${url}" target="_blank" rel="noopener">${ico(ic)}${t}</a>`).join(''):'')+
   (!currentSearch&&!ids.length&&!events.length&&!refs.length?`<p>没有匹配的项目或记录。试试“客流”“东门”或项目编号。</p><a href="#09">${ico('pic')}按图片描述查找 →</a>`:'');
  box.hidden=false;input.setAttribute('aria-expanded','true')
 }
 input.onfocus=()=>{fill();refresh().then(()=>{if(!box.hidden&&position<0)fill()})};input.oninput=fill;input.onclick=fill;
 clear.onclick=()=>{input.value='';input.focus();fill()};
 $('pform').onsubmit=e=>{e.preventDefault();if(box.hidden)fill();if(!input.value.trim()&&position<0){input.focus();return}
 const el=box.querySelector('.cursor')||(!/^#?0?[1-9]$|^#?10$/.test(input.value.trim())&&box.querySelector('[data-patrol-search]'))||box.querySelector('.p-hitsgrid a')||box.querySelector('a,button');if(el&&(el.dataset.patrolSearch||!box.querySelector('p')||position>=0))el.click()};
 input.onkeydown=e=>{
  if(e.key==='Escape'){close();input.blur();return}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return;
  e.preventDefault();if(box.hidden)fill();let list=[...box.querySelectorAll('a,button')];if(!list.length)return;
  position=(position+(e.key==='ArrowDown'?1:-1)+list.length)%list.length;list.forEach((a,i)=>a.classList.toggle('cursor',i===position));list[position].scrollIntoView({block:'nearest'})
 };
 box.onclick=e=>{let a=e.target.closest('button,a');if(!a)return;if(a.dataset.patrolSearch){window.T01Patrol.query(input.value.trim())}close();input.value='';clear.hidden=true;input.blur();if(a.dataset.item)record(a.dataset.item)};
 document.addEventListener('pointerdown',e=>{if(!$('pfind')?.contains(e.target))close()});
 document.addEventListener('focusin',e=>{if(!$('pfind')?.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close();if(e.key==='/'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!document.querySelector('dialog[open]')&&!e.target.closest('input,textarea,select,[contenteditable]')){e.preventDefault();input.focus()}})
}
function home(){
 window.T01Patrol.mount(ctx);
 refresh(true);
}
window.streetPortal={mount,update:()=>refresh(true),help};
})();