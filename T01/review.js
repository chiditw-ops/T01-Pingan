/* 平安街区 / #10. Authenticated review queue. */
(() => {
'use strict';
const key='ja.review.v1', stages=['待复核','已确认','误报','已处置'], cams=['西巷','北口','中庭','东门'];
const pad=n=>String(n).padStart(2,'0'), day=(d=new Date())=>window.JA?.live?new Date(d.getTime()+28800000).toISOString().slice(0,10):[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const clock=t=>[Math.floor(t/3600)%24,Math.floor(t/60)%60,Math.floor(t)%60].map(pad).join(':');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');


const nextSteps={'待复核':['已确认','误报'],'已确认':['已处置','误报'],'已处置':['待复核'],'误报':['待复核']};
const validDay=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x))&&new Date(x).toISOString().startsWith(x);
function validate(rows,live){
  const ids=new Set();
  const invalid=()=>{throw Error(live?'服务端返回了格式异常或来源不明的记录，请联系管理员。':'本地复核记录损坏。已停止写入，原数据仍保留。')};
  if(!Array.isArray(rows))invalid();
  for(const x of rows){
    if(!x||typeof x.id!=='string'||!x.id||ids.has(x.id)||!validDay(x.date)||!stages.includes(x.status)||
       !Array.isArray(x.log)||!x.log.every(l=>l&&typeof l.at==='string'&&typeof l.to==='string')||
       ![x.time,x.cam,x.title].every(v=>typeof v==='string')||
       !Number.isInteger(x.project)||x.project<1||x.project>9||
       (live?x.demo===true||x.id.startsWith('DEMO-'):typeof x.demo!=='boolean')||
       (x.context!=null&&(!Array.isArray(x.context)||x.context.some(g=>!g||typeof g.time!=='string'))))invalid();
    ids.add(x.id);
  }
  return rows;
}
const paths={
  sync:'M20 12A8 8 0 1 1 18 6.7M18 2v5h-5',
  note:'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0m-2 5.5 5 5',
  left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',
  ok:'m4 12 5 5L20 6',no:'M5 5l14 14M5 19 19 5',
  done:'M21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10M8 11l4 4L21 4',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0m-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  restore:'M4 3v6h6M4 9a8.5 8.5 0 1 1 1 9',
  queue:'M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11',
  timeline:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  up:'M12 20V4m-6 6 6-6 6 6'
};
const glyph=k=>`<svg class="rv-glyph" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const svg=`<svg viewBox="0 0 450 216" aria-hidden="true" preserveAspectRatio="none" width="100%" height="100%">
<rect width="450" height="216" fill="#f0eff5"/>
<g fill="#c9ebd9"><path d="M13 0H126L105 48L60 89L0 80Z"/><path d="M272 159L339 136L381 208H287Z"/><path d="M312 0H390L362 36L319 50Z"/></g>
<g transform="rotate(-14 225 108)" fill="#dedeea">
${Array.from({length:6},(_,row)=>Array.from({length:8},(_,col)=>{
 const x=col*64-40,y=row*60-59;
 return (row===2&&col===1||row===4&&col===5)?'':`<path d="M${x} ${y}h49v13h-35v22h-14Z"/><rect x="${x+20}" y="${y+20}" width="30" height="17" rx="2"/>`
}).join('')).join('')}
</g>
<g stroke="#fff" fill="none" stroke-width="7">
<path d="M-5 47L236 -10M-9 111L456 -8M-9 175L463 52M57 220L456 113M282 222L460 174M26 -13L94 214M94 -12L157 216M231 -14L294 221M296 -14L358 219M365 -14L424 217"/>
<path stroke-width="13" d="M-9 175L463 52M160 -12L228 224"/>
<path stroke="#ffdd98" stroke-width="6" d="M-9 175L463 52M160 -12L228 224"/>
</g>
<path d="M-5 19Q23 144 181 192T240 249" stroke="#9cd5fa" stroke-width="30" fill="none"/>
<g fill="#5b7193" font-size="15" letter-spacing="2"><text x="97" y="129" transform="rotate(-14 104 133)">主街</text><text x="253" y="56" transform="rotate(-14 253 56)">街心广场</text><text x="287" y="184">公园</text></g>
<path fill="#64728e" d="M424 28l5-14 5 14-5-4Z"/><text x="425" y="41" font-size="11" fill="#64728e">N</text>
</svg>`;
const badge=x=>`<span class="rv-tag rv-s${stages.indexOf(x)}">${esc(x)}</span>`;
const topics=['','客流预警','车辆穿行','持续倒地','肢体冲突','异常聚集','长刀类物品','跨点位检索','遮面与包裹','一句话查图'];
const checks=['','核对人数曲线与区域范围','核对禁行区与车辆轨迹','核对相邻图片与持续时长','回看前后画面，排除日常接触','核对人数变化和豁免时段','核对放大图，排除常见长物','只比对可见外观与图片时序','核对启用时段、遮面及包裹','逐项核实查询条件'];
const unresolved=x=>x.status==='待复核'||x.status==='已确认';
const shiftScope='最近 150 条及更早未结记录，忽略筛选。跨日以图片采集日期为准。';
const shiftRule='同点位、同题号，从首张图片起 5 分钟内归为一组。仅提示时间关联，不判定同一事件或身份。每条记录仍需独立核实。';
function shiftStats(data,today){
  const pending=data.filter(x=>x.status==='待复核').length;
  const confirmed=data.filter(x=>x.status==='已确认').length;
  const carry=data.filter(x=>unresolved(x)&&x.date<today).length;
  return {pending,confirmed,carry,open:pending+confirmed};
}
function shiftGroups(data,today){
  // Anchor each window to its first image. A chain of near neighbours must not extend it.
  const latest=new Map(),groups=[];
  const ordered=[...data].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)||a.id.localeCompare(b.id));
  for(const x of ordered){
    const key=x.cam+'|'+x.project, t=Date.parse(x.date+'T'+x.time+'+08:00');
    let g=latest.get(key);
    if(!g||!Number.isFinite(t)||!Number.isFinite(g.start)||t-g.start>300000){
      g={start:t,records:[]};latest.set(key,g);groups.push(g);
    }
    g.records.push(x);
  }
  for(const g of groups){
    const first=g.records[0],last=g.records.at(-1);
    const end=g.records.length>1?' – '+(last.date===first.date?'':last.date+' ')+last.time:'';
    g.when=first.date+' '+first.time+end;
    g.title=first.cam+' · #'+pad(first.project)+' '+topics[first.project];
    g.stats=shiftStats(g.records,today);
    const {carry,confirmed,open}=g.stats;
    g.priority=carry?0:confirmed?1:open?2:3;
    g.summary=g.records.length+' 条 · '+(open?'未结 '+open:'已结')+(carry?' · 跨日 '+carry:'');
  }
  return groups.sort((a,b)=>a.priority-b.priority||(a.priority===3?b.start-a.start:a.start-b.start));
}
function download(name,text,type){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
const hasImage=x=>typeof x?.image==='string'&&/^data:image\/(webp|jpeg|png);base64,[a-z0-9+/]/i.test(x.image);
const image=x=>hasImage(x)?`<img src="${esc(x.image)}" alt="${esc(x.title)} · ${esc(x.cam)} 提示截图">`:'无本地截图';
function evidence(x){
  if(Array.isArray(x.clips)&&x.clips.length){
   const el=document.createElement('div');el.className='rv-context rv-roll rv-clips35';
   const heading=document.createElement('strong');heading.textContent=x.project===6?'局部放大':'同点位画面';
   const count=document.createElement('small');count.textContent=x.clips.length+' 张 · 点击查看';
   const strip=document.createElement('div');strip.className='rv-strip';
   for(const [i,g] of x.clips.entries()){
    const btn=document.createElement('button');btn.type='button';btn.dataset.r='clip35';btn.dataset.v=String(i);
    btn.innerHTML=image({...g,title:g?.label,cam:x.cam});
    const title=document.createElement('small');title.textContent=x.project===6?g?.label:g?.time;btn.append(title);strip.append(btn)
   }
   el.append(heading,count,strip);return el.outerHTML
  }
  if(Array.isArray(x.context)&&x.context.length){
    return `<div class="rv-context rv-roll"><strong>前后画面</strong><small>${x.context.length} 张 · 含当前图</small><div class="rv-strip">${x.context.map((g,i)=>`<button data-r="frame" data-v="${i}" aria-pressed="${g.time===x.time}">${image(g)}<small>${esc(g.time)}</small></button>`).join('')}</div></div>`;
  }
  if(Array.isArray(x.curve)&&x.curve.length){
    const a=x.curve.filter(z=>Array.isArray(z)&&Number.isFinite(+z[0])&&Number.isFinite(+z[1]));
    if(!a.length)return '';
    const start=a[0][0],end=a.at(-1)[0],hi=Math.max(...a.map(p=>p[1]),1);
    const pts=a.map(([t,n])=>[14+472*(t-start)/Math.max(1,end-start),70-58*n/hi]);
    return `<div class="rv-context rv-curve"><strong>区内人数曲线</strong><small>当前 ${+a.at(-1)[1]} 人 · 峰值 ${Math.max(...a.map(p=>p[1]))} 人</small>
      <svg viewBox="0 0 500 77" role="img" aria-label="同点人数随时间变化"><path d="M14 12H486 M14 41H486 M14 70H486" stroke="#d6ddeb" stroke-dasharray="5 3"/>
      <polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#6001d2" stroke-width="2.6"/>
      ${pts.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="3.5" fill="#6001d2"><title>${clock(a[i][0])} · ${+a[i][1]} 人</title></circle>`).join('')}</svg>
      <small>${clock(start)}　→　${clock(end)} · ${a.length} 张图片</small></div>`;
  }
  return '';
}
window.showReview=async(host)=>{
  const api=window.JA, live=!!api?.live, user=live?api.user:null;
  const allowed=()=>live?window.JA===api&&api.live&&user?.name===api.user?.name&&['admin','reviewer'].includes(api.user?.role):!window.JA?.live;
  const blocked=x=>live&&api.separate&&x?.submittedBy===user?.name;
  const roles={admin:'管理员',operator:'操作员',reviewer:'复核员',viewer:'查看员'};
  const requested=typeof api?.focusReview==='string'?api.focusReview:'';
  if(api)delete api.focusReview;
  let sort="default", id=requested,cam='',stage='',term='',source='i',reviewer='A 班',view,cur,rows=[],photoDate='',loading=false,saving=false,op=0;
  const fail=e=>e.name==='SecurityError'?'浏览器未开放本地存储，请检查站点权限。':e.name==='QuotaExceededError'?'空间不足。请先导出记录，再清理模拟数据。':e.message||'无法读取记录。';
  host.innerHTML=`<div class="rv">

    <div class="rv-bar">
      <div class="rv-stages" role="group" aria-label="按复核状态筛选"></div>
      <div class="rv-line rv-toolbar">
        <select id="rv-src" aria-label="记录来源" ${live?'hidden':''}><option value="i">仅导入</option>${live?'':'<option value="d">仅模拟</option>'}</select>
        <label title="按图片采集日期筛选"><span>图片日期</span><input type="date" aria-label="图片日期" id="rv-day"></label>
        <button data-r="reset" class="rv-link">重置筛选</button>
        <button data-r="refresh" class="rv-round" title="刷新记录" aria-label="刷新记录">${glyph('sync')}</button>
        <button data-r="report" class="rv-blue">${glyph('note')}值班日报</button>
      </div>
    </div>
    <div class="rv-rollup"><div class="rv-info" role="status"></div><button class="rv-refresh-mobile rv-link" data-r="refreshMobile" title="刷新记录">${glyph('sync')}刷新</button></div>
    <div class="rv-shift" hidden>
      <div class="rv-shift-stats"></div>
      <button data-r="handoff">${glyph('timeline')}值班交接${glyph('right')}</button>
    </div>
    <div class="rv-shortcuts">
      <button data-r="jump" data-v="west">${glyph('queue')}提示列表</button>
      <button data-r="jump" data-v="station">${glyph('pin')}点位分布</button>
      <button data-r="jump" data-v="history">${glyph('timeline')}复核记录</button>
    </div>
    <div class="rv-layout">
      <section class="rv-west">
        <div class="rv-head"><strong id="rv-count"></strong><select aria-label="列表排序" id="rv-sort"><option value="default">默认顺序</option><option value="new">最新采集</option><option value="old">最早采集</option></select></div>
        <label class="rv-query">${glyph('search')}<input type="search" id="rv-q" aria-label="搜索复核记录" placeholder="搜索题号、点位、提示或备注"></label>
        <div class="rv-list"></div>
      </section>
      <section class="rv-focus" aria-label="当前提示"></section>
      <aside class="rv-side">
        <section class="rv-station">
          <div class="rv-head"><strong>点位分布</strong><button class="rv-link" data-r="all">全部点位</button></div>
          <div class="rv-map">${svg}<div class="rv-pins"></div><small>街区示意</small></div>
          <div class="rv-mapnote"></div>
        </section>
        <section class="rv-history"></section>
      </aside>
    </div>
    <div class="rv-foot">
      <div>${live?esc(user?.name)+' · '+(roles[user?.role]||'只读')+'　状态由本机服务保存，复核员和管理员可登记及导出。':'模拟与导入记录分开保存在此浏览器，复核时间取自本机。'}</div>

    </div>
    <dialog class="rv-dialog"></dialog>
  </div>`;
  const root=host.querySelector('.rv'),$=s=>root.querySelector(s), dlg=$('.rv-dialog');
  const active=()=>host.contains(root);
  // Keep photo payloads separate from list metadata and exported reports.
  let mediaVersion=0,selectedMedia=null,stripObserver;
  const cache=new Map();
  function mediaFor(x){
    if(!live||hasImage(x)||!api.evidence)return Promise.resolve(x);
    if(cache.has(x.id))return cache.get(x.id);
    const pending=Promise.resolve().then(()=>api.evidence(x.id)).then(data=>{
      if(!data||typeof data!=='object')throw Error('未收到图片数据。');
      const context=Array.isArray(data.context)?data.context.filter(g=>g&&typeof g.time==='string'&&hasImage(g)):[];
      const clips=Array.isArray(data.clips)?data.clips.filter(g=>hasImage(g)&&typeof g.time==='string'&&typeof g.label==='string'):[];
      return {image:data.image,context,clips};
    });
    cache.set(x.id,pending);
    if(cache.size>3)cache.delete(cache.keys().next().value);
    return pending;
  }
  function thumb(x){
    if(!live||hasImage(x))return image(x);
    return `<span class="rv-marker"><b>#${pad(x.project)}</b><small>${esc(x.date.slice(5))}</small></span>`;
  }
  async function loadMedia(x){
    stripObserver?.disconnect();
    const token=++mediaVersion, pane=$('.rv-media');
    const valid=()=>token===mediaVersion&&active()&&id===x.id&&(!live||window.JA===api&&api.live&&api.user?.name===user?.name);
    selectedMedia=null;
    const pending=live&&!hasImage(x)&&typeof api.evidence==='function';
    const slot=$('.rv-actions');
    if(live)slot.inert=true;
    function message(text,retry){
      pane.innerHTML=`<div class="rv-image rv-noimage" role="status">${esc(text)}${retry?'<button data-r="retry">重新加载</button>':''}</div>${x.curve?evidence(x):''}`;
    }
    function error(msg){
      if(!valid())return;
      cache.delete(x.id);selectedMedia=null;
      message(msg+' 请核对图片后再登记。',live||pending);
      slot.inert=true;
    }
    if(pending){
      message('正在读取所选截图…'+(x.contextCount?' · 同点图片 '+Number(x.contextCount)+' 张':''),false);
      slot.inert=true;
    }
    try{
      const medium=pending?{...x,...await mediaFor(x)}:x;
      if(!valid())return;
      if(!hasImage(medium)&&!medium.context?.length){error('此记录没有可显示的截图');return}
      selectedMedia=medium;
      pane.innerHTML=(hasImage(medium)?
        `<button class="rv-image" data-r="zoom" aria-label="放大截图">${image(medium)}<i>${glyph('expand')}</i></button>`:
        '<div class="rv-image rv-noimage">主图缺失，请查看同点图片</div>')+evidence(medium);
      const strip=pane.querySelector('.rv-strip');
      if(strip){
        const line=document.createElement('div');
        line.className='rv-rollnav';
        line.innerHTML=`<button data-r="roll" data-v="-1" aria-label="向前翻图">${glyph('left')}</button><button data-r="roll" data-v="1" aria-label="向后翻图">${glyph('right')}</button>`;
        pane.querySelector('.rv-roll').before(line);
        const sync=()=>{
          if(!valid())return;
          line.hidden=strip.scrollWidth<=strip.clientWidth+1;
          line.firstElementChild.disabled=strip.scrollLeft<=1;
          line.lastElementChild.disabled=strip.scrollLeft>=strip.scrollWidth-strip.clientWidth-1;
        };
        const here=strip.querySelector('[aria-pressed=true]');
        strip.onscroll=sync;
        const sizeStrip=()=>{
          const count=Math.min(7,Math.max(3,Math.floor((strip.clientWidth+6)/77)));
          strip.style.setProperty('--rv-slots',count);
          if(here)strip.scrollLeft=here.offsetLeft-Math.floor((count-1)/2)*(strip.clientWidth+6)/count;
          sync();
        };
        sizeStrip();
        if(window.ResizeObserver){
          stripObserver=new ResizeObserver(()=>{
            if(!valid()){stripObserver?.disconnect();return}
            sizeStrip();
          });
          stripObserver.observe(strip);
        }
      }
      const main=pane.querySelector('.rv-image img');
      if(main)main.onerror=()=>error('无法显示此截图，请核对文件。');
      if(live){
        if(!main){error('主图缺失。');return}
        if(x.clipCount&&medium.clips?.length!==x.clipCount){error('辅助画面缺失。');return}
        if(x.project===4&&medium.context?.length!==11){error('冲突事件上下文缺失。');return}
        if(x.contextTimes&&(x.contextTimes.length!==medium.context?.length||x.contextTimes.some((t,i)=>medium.context[i].time!==t))){error('前后画面与记录时刻不符。');return}
        if(x.clipIndex&&(x.clipIndex.length!==medium.clips?.length||x.clipIndex.some((p,i)=>medium.clips[i].time!==p.time||medium.clips[i].label!==p.label))){error('辅助画面时刻或说明与记录不符。');return}
        try{await Promise.all([...pane.querySelectorAll('img')].map(img=>img.decode()))}
        catch{error('截图无法解码。');return}
        if(!valid())return;
      }
      if(pending&&hasImage(medium)){
        const current=$('.rv-list [aria-pressed=true] .rv-thumb');
        if(current)current.innerHTML=image(medium);
      }
      slot.inert=false;
    }catch(e){error('截图读取失败。'+fail(e))}
  }
  function tell(msg,err=false){$('.rv-info').textContent=msg;$('.rv-info').classList.toggle('rv-alert',err)}
  function updated(){
    const info=live?(photoDate?'图片日期 '+photoDate:'最近 150 条及更早未结记录，共 '+rows.length+' 条'):'模拟 '+rows.filter(x=>x.demo).length+' 条 · 导入 '+rows.filter(x=>!x.demo).length+' 条';
    tell('已更新 '+new Date().toTimeString().slice(0,8)+'　'+info);
  }
  async function read(date){
    if(live)return validate(date?await api.list(date):await api.list(),true);
    if(window.JA?.live)throw Error('登录状态变化，请重新打开看板。');
    throw Error('需要登录值班系统。');
  }
  async function refresh(){
    if(saving)return;
    const n=++op;loading=true;
    ++mediaVersion;cache.clear();selectedMedia=null;
    if(live){$('.rv-history').replaceChildren();$('.rv-mapnote').replaceChildren();$('.rv-focus').innerHTML='<div class="rv-empty">正在读取记录…</div>';$('.rv-list').replaceChildren()}
    tell('正在读取复核记录…');
    $('.rv-shift').hidden=true;
    $('.rv-layout').inert=true;
    $('[data-r=report]').disabled=true;
    try{
      const data=await read(photoDate);
      if(!active()||n!==op)return;
      rows=data;
      if(!source)source=(rows.find(x=>x.id===id)||rows[0])?.demo===false?'i':'d';
      $('#rv-src').value=source;
      render();updateShift();updated();window.streetPortal?.update?.();
      $('[data-r=report]').disabled=false;
    }catch(e){
      if(!active()||n!==op)return;
      rows=[];render();tell(fail(e)+' 请刷新重试。',true);
    }finally{
      if(n===op){loading=false;$('.rv-layout').inert=false}
    }
  }
  function reset(){
    sort='default';$('#rv-sort').value=sort;stage=cam=term=photoDate='';$('#rv-q').value=$('#rv-day').value='';
  }
  function dialog(html){
    dlg.innerHTML=html;
    if(!dlg.open)dlg.showModal()
  }
  function render(){
    const filtered=rows.filter(x=>(!photoDate||x.date===photoDate)&&(!source||(source==='d')===!!x.demo)&&[x.id,'#'+pad(x.project),x.cam,x.time,x.title,x.date,x.detail,x.submittedBy,...x.log.map(l=>l.by+' '+l.note)].join(' ').toLowerCase().includes(term));
    const visible=filtered.filter(x=>!stage||x.status===stage);
    view=visible.filter(x=>!cam||x.cam===cam);
    if(sort!=='default'){
      const dir=sort==='old'?1:-1;
      view.sort((a,b)=>dir*(a.date+a.time).localeCompare(b.date+b.time));
    }
    cur=view.find(x=>x.id===id)||view[0];
    id=cur?.id||'';
    $('.rv-stages').innerHTML=['',...stages].map(s=>`<button data-r="stage" data-v="${s}" aria-pressed="${stage===s}">${s||'全部'} <b>${filtered.filter(x=>!s||x.status===s).length}</b></button>`).join('');
    $('.rv-pins').innerHTML=cams.map((c,i)=>{
      const n=visible.filter(x=>x.cam===c).length;
      return `<button data-r="pin" style="left:${[18,40,57,82][i]}%;top:${[66,24,58,36][i]}%" data-v="${c}" aria-pressed="${cur?.cam===c||cam===c}" ${n?'':'disabled'}>${c}<b>${n}</b></button>`
    }).join('');
    $('.rv-mapnote').textContent=cam?cam+' · 筛选后 '+view.length+' 条':'共 '+visible.length+' 条提示，点击点位筛选';
    $('[data-r=all]').disabled=!cam;
    $('#rv-count').innerHTML=esc(cam?cam+'提示':'提示列表')+' <small>'+view.length+'</small>';
    const list=$('.rv-list'),scroll=list.scrollTop;
    list.innerHTML=view.map((x,i)=>`<button data-r="row" data-v="${i}" aria-pressed="${x===cur}"><span class="rv-thumb">${thumb(x)}</span><span class="rv-name"><b>${esc(x.title)}</b><small>${esc(x.cam)} · ${esc(x.time)} · #${esc(pad(x.project))}</small></span>${badge(x.status)}</button>`).join('')||'<p>暂无匹配记录</p>';
    list.scrollTop=scroll;
    const active=list.querySelector('[aria-pressed=true]');
    if(active&&(active.offsetTop<scroll||active.offsetTop+active.offsetHeight>scroll+list.clientHeight))list.scrollTop=active.offsetTop;
    stripObserver?.disconnect();
    const focus=$('.rv-focus');selectedMedia=null;++mediaVersion;
    $('.rv-history').replaceChildren();
    if(!cur){focus.innerHTML='<div class="rv-empty"><strong>'+(live&&!rows.length&&!photoDate?'暂无复核记录':'当前筛选下没有记录')+'</strong><small>'+(live?'由分析项目送交后，刷新查看。':'可切换记录来源或从分析项目送交。')+'</small><button data-r="reset">清除筛选</button></div>';return}
    const x=cur;
    const done=['已处置','误报'].includes(x.status),confirmed=x.status==='已确认';

    const pos=view.indexOf(x);
    focus.innerHTML=`
    <div class="rv-head">
      <strong>${esc(x.title)}</strong>${badge(x.status)}
      <div class="rv-page">
        <button data-r="step" data-v="-1" aria-label="上一条提示" ${pos===0?'disabled':''}>${glyph('left')}</button>
        <small>${pos+1} / ${view.length}</small>
        <button data-r="step" data-v="1" aria-label="下一条提示" ${pos===view.length-1?'disabled':''}>${glyph('right')}</button>
      </div>
    </div>
    <div class="rv-meta"><b>#${pad(x.project)}　${x.demo?'模拟提示':live?'值班提示':'本地导入'}</b><span>${glyph('pin')}${esc(x.cam)}</span><time>${esc(x.date)}　${esc(x.time)}</time></div>
    <div class="rv-media"></div>
    <div class="rv-caption">${esc(x.detail)}${x.project===8&&x.manualActivation&&x.windowFrom&&x.windowTo?'<br>人工启用时段　'+esc(x.windowFrom)+' 至 '+esc(x.windowTo)+(x.windowFrom>x.windowTo?'（跨零点）':''):''}</div>
    ${blocked(x)?'<div class="rv-line rv-actions"><small>交叉复核已开启 · 请由另一名复核员或管理员处理本人送审的记录</small></div>':!allowed()?'<div class="rv-line rv-actions"><small>只读查看 · 请由复核员登记处理结果</small></div>':`<div class="rv-line rv-actions">
      ${done?`<button data-r="act" data-v="待复核">${glyph('restore')}重新复核</button>`:`
       <button data-r="act" data-v="已确认" ${confirmed?'disabled':'class="rv-blue"'}>${glyph('ok')}确认</button>
       <button data-r="act" data-v="误报">${glyph('no')}误报</button>
       <button data-r="act" data-v="已处置" ${!confirmed?'disabled title="请先确认"':'class="rv-blue"'}>${glyph('done')}已处置</button>`}
       <small>${done?'已归档，可重新复核':confirmed?'请在实际处置后登记':'确认后登记处置'}</small>
    </div>`}
    `;
    $('.rv-history').innerHTML=`<div class="rv-head"><strong>复核记录</strong><small>${x.log.length} 次登记</small></div>
      <small class="rv-id">${esc(x.id)}</small>
      <div class="rv-flow">
      ${[...x.log].reverse().map(l=>`<p><small>${esc(l.at)}　${esc(l.by)}</small>${esc(l.from)} → ${esc(l.to)}<br>${esc(l.note)}</p>`).join('')}
      ${x.submittedAt?`<p><small>${esc(x.submittedAt)}　${esc(x.submittedBy)}</small>送交复核</p>`:''}
      <p><small>${esc(x.date)} ${esc(x.time)}</small>${esc(x.cam)} · #${esc(pad(x.project))} 图片时刻</p>
    </div>`;
    if(x.context?.length||x.contextCount||x.curve?.length||x.clipCount||x.clips?.length)focus.classList.add('rv-has-extra');else focus.classList.remove('rv-has-extra');
    loadMedia(x);
  }
  function act(target){
    if(!allowed()||!cur||blocked(cur)||(live&&(!selectedMedia||$('.rv-actions')?.inert))||!nextSteps[cur.status].includes(target)||loading||saving)return;
    const x=cur, previous=x.status, count=x.log.length;
    const hint={'已确认':'写明核对到的画面信息','已处置':'写明人工处置经过与结果','误报':'写明排除原因','待复核':'写明重新复核原因'}[target];
    dialog(`<form class="rv-form"><div class="rv-head"><strong>${target==='待复核'?'重新复核':target==='已确认'?'确认提示':target==='已处置'?'登记处置':'登记误报'}</strong><button type="button" data-r="close">取消</button></div>
      <div class="rv-changing">${badge(x.status)}${glyph('right')}${badge(target)}</div>
      <p><b>${esc(x.title)}</b> · ${esc(x.cam)} · ${esc(x.time)}</p>
      ${live?`<p>复核账号　${esc(user.name)}　·　${esc(x.id)}</p>`:`<label>复核席位<input required id="rv-by" value="${esc(reviewer)}" maxlength="18"></label>`}
      <label>复核说明<textarea id="rv-note" required maxlength="240" rows="3" placeholder="${hint}，勿填个人信息"></textarea></label>
      <div class="rv-error" role="alert"></div><button class="rv-blue" type="submit">保存记录</button></form>`);
    $('#rv-note').focus();
    $('.rv-form').onsubmit=async e=>{
      e.preventDefault();
      if(saving||!allowed())return;
      const by=live?user.name:$('#rv-by').value.trim(),note=$('#rv-note').value.trim(),msg=$('.rv-error');
      if(!by||!note){msg.textContent=live?'请填写复核说明。':'请填写席位和说明。';return}
      saving=true;const submit=$('.rv-form button[type=submit]');submit.disabled=true;submit.textContent='正在保存…';
      try{
        if(live){
          const saved=await api.transition(x.id,count,target,note);
          validate([saved],true);
          if(saved.id!==x.id||saved.log.length!==count+1||saved.status!==target)throw Error('未能验证保存结果。');
          rows=rows.map(r=>r.id===x.id?saved:r);
        }
        if(!active())return;
        stage='';dlg.close();render();updateShift();window.streetPortal?.update?.();
        tell('已保存 · '+x.id+' · '+target+'　请刷新查看其他最新提示。');
      }catch(e){
        msg.textContent=fail(e)+' 请关闭窗口并刷新核对，避免重复登记。';
        submit.textContent='关闭并刷新';
        submit.type='button';submit.disabled=false;
        submit.onclick=()=>{dlg.close();refresh()};
      }finally{saving=false}
    };
  }
  dlg.oncancel=e=>{if(saving)e.preventDefault()};
  const safeText=x=>String(x??'').replace(/[\r\n\t\u2028\u2029]+/g,' ');
  const canReadShift=()=>live&&active()&&window.JA===api&&api.live&&user?.name===api.user?.name&&Object.hasOwn(roles,api.user?.role);
  function shiftBadges(s,links=false){
    return [['pending','待核实'],['confirmed','待处置'],['carry','跨日未结']].map(([key,label])=>{
      const title=label+' <b>'+s[key]+'</b>',style=key==='carry'&&s.carry?'rv-alert':'';
      return links&&s[key]?`<button type="button" class="${style}" data-find="${key}" title="定位首条${label}提示">${title}</button>`:`<span class="${style}">${title}</span>`;
    }).join('');
  }
  function updateShift(){
    $('.rv-shift').hidden=!canReadShift();
    $('.rv-shift-stats').innerHTML=photoDate?'交接包含其他日期的未结提示':shiftBadges(shiftStats(rows,day()));
  }
  function nextAction(x){
    if(!unresolved(x))return '已归档';
    if(blocked(x))return '交由另一名复核员处理';
    return x.status==='已确认'?'跟进现场处置并登记结果':checks[x.project];
  }
  async function handoff(){
    if(loading||saving||!canReadShift())return;
    const version=++op;
    const valid=()=>version===op&&dlg.open&&canReadShift();
    const heading='<div class="rv-head"><strong>值班交接</strong><button data-r="close">关闭</button></div>';
    dialog(heading+'<p role="status">正在核对未结记录…</p>');
    let data;
    try{data=await read()}
    catch(e){
      if(valid())dialog(heading+'<p role="alert">'+esc(fail(e))+'</p><button data-r="handoff">重新读取</button>');
      return;
    }
    if(!valid())return;
    const at=new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' '),today=at.slice(0,10);
    const s=shiftStats(data,today),groups=shiftGroups(data,today),separate=api.separate;
    const linked=groups.filter(g=>g.records.length>1);
    const summary=`共 ${data.length} 条，未结 ${s.open} 条，其中待核实 ${s.pending} 条、已确认待处置 ${s.confirmed} 条。未结中跨日 ${s.carry} 条。`;
    const overview=`${linked.length} 个关联组，含 ${linked.reduce((n,g)=>n+g.records.length,0)} 条提示`;
    const focus=groups.find(g=>g.stats.open);
    const first=focus?.records.find(unresolved);
    const lead=first?`优先跟进　${focus.title}。请${nextAction(first)}。`:'当前范围内无未结提示';
    const lines=['平安街区 · 值班交接　'+at+' 北京时间',shiftScope,summary,lead,overview,shiftRule,
      '仅限授权交接。通过记录编号在复核看板核验截图与登记原文。下列建议按导出账号生成。'];
    const records=[];
    function timeline(g,i){
      lines.push('',g.title+'　'+g.when+'　'+g.summary);
      const cards=g.records.map(x=>{
        const index=records.push(x)-1;
        const action=nextAction(x);
        const log=x.log.map(l=>[l.at,l.from+' → '+l.to].map(safeText).join(' '));
        const trace=[x.submittedAt&&('送审 '+x.submittedAt),...log].filter(Boolean);
        lines.push([x.date,x.time,x.id,x.title,x.status,action].map(safeText).join(' · '));
        if(x.originHash)lines.push('  原图摘要 '+safeText(x.originHash));
        if(trace.length)lines.push('  '+trace.join('　'));
        return `<li><button data-r="handoffRow" data-v="${index}">
          <span><small>${esc(x.date)} ${esc(x.time)}　${esc(x.id)}</small>
          <b>${esc(x.title)}</b><span>${esc(action)}</span>
          ${trace.length?'<small>'+esc(trace.at(-1))+'</small>':''}</span>
          <span>${badge(x.status)}<small>查看证据 ${glyph('right')}</small></span>
        </button></li>`;
      }).join('');
      return `<details ${i===0?'open':''}><summary>${esc(g.title)}　${esc(g.summary)}<small>${esc(g.when)}</small></summary><ol>${cards}</ol></details>`;
    }
    const html=groups.map(timeline).join('');
    dialog(`<div class="rv-handoff">${heading}
      <small>北京时间 ${at}　·　${shiftScope}</small>
      <div class="rv-shift-stats">${shiftBadges(s,true)}</div>
      <p><b>${esc(lead)}</b></p>
      <div class="rv-line">
        ${allowed()?'<button class="rv-blue" id="rv-handoff-txt">'+glyph('download')+'下载交接报告 TXT</button>':'<small>当前账号仅可查看。</small>'}
        <button data-r="handoff">${glyph('sync')}更新交接</button>
      </div>
      <div class="rv-error" role="alert"></div>
      <div class="rv-shift-list"><strong>关联时间线</strong><p>${overview}。共 ${data.length} 条，跨日未结优先。</p>
      <small>${shiftRule}</small>${html||'<p>暂无值班记录。</p>'}</div>
    </div>`);
    dlg.scrollTop=0;
    $('.rv-handoff .rv-shift-stats').onclick=e=>{
      const key=e.target.closest('button')?.dataset.find;
      if(!key||saving||!valid())return;
      const index=records.findIndex(x=>key==='carry'?unresolved(x)&&x.date<today:x.status===(key==='pending'?'待复核':'已确认'));
      const button=$('.rv-shift-list [data-v="'+index+'"]');
      if(!button)return;
      button.closest('details').open=true;
      button.focus({preventScroll:true});button.scrollIntoView({block:'center'});
    };
    $('.rv-shift-list').onclick=async e=>{
      const button=e.target.closest('[data-r=handoffRow]');
      if(!button||saving||!valid())return;
      const x=records[Number(button.dataset.v)];
      if(!x)return;
      saving=true;button.disabled=true;
      try{
        // A record may have been archived since the handoff opened. Find it by date then.
        let fresh=await read(),date='';
        if(!valid())return;
        if(!fresh.some(r=>r.id===x.id)){date=x.date;fresh=await read(date)}
        if(!valid())return;
        if(!fresh.some(r=>r.id===x.id))throw Error('找不到原记录，请更新交接。');
        dlg.close();reset();rows=fresh;id=x.id;cache.clear();
        photoDate=$('#rv-day').value=date;
        render();updateShift();updated();
        $('.rv-focus').scrollIntoView({block:'start'});
      }catch(e){
        if(valid()){$('.rv-error').textContent='无法打开记录。'+fail(e);dlg.scrollTop=0}
      }finally{saving=false;button.disabled=false}
    };
    const save=$('#rv-handoff-txt');
    if(save)save.onclick=async()=>{
      if(!valid()||!allowed()||saving)return;
      saving=true;save.disabled=true;
      const msg=$('.rv-error');msg.textContent='';
      try{
        if(typeof api.auditExport!=='function')throw Error('无法写入导出审计，请重新登录。');
        const fresh=await read();
        if(!valid()||!allowed())return;
        if(day()!==today||api.separate!==separate||fresh.length!==data.length||fresh.some((x,i)=>x.id!==data[i].id||x.log.length!==data[i].log.length||x.status!==data[i].status)){
          msg.textContent='交接内容已变更，请更新交接后再下载。';return;
        }
        await api.auditExport('值班交接 '+at+' 共 '+data.length+' 条');
        if(valid()&&allowed())download('值班交接-'+today+'-'+at.slice(11).replaceAll(':','')+'.txt','\ufeff'+lines.join('\r\n'),'text/plain;charset=utf-8');
      }catch(e){if(valid())msg.textContent='导出失败。'+fail(e)}
      finally{saving=false;save.disabled=false}
    };
  }
  async function report(date=photoDate||day(),src=source){
    if(saving)return;
    const version=++op;
    dialog('<div class="rv-head"><strong>正在生成日报…</strong><button data-r="close">关闭</button></div>');
    let data;
    try{data=await read(date)}catch(e){
      if(version===op&&dlg.open)dialog('<div class="rv-head"><strong>日报读取失败</strong><button data-r="close">关闭</button></div><p>'+esc(fail(e))+'</p>');
      return
    }
    if(!active()||version!==op||!dlg.open)return;
    const eligible=data.filter(x=>(src==='d')===!!x.demo);
    const selected=eligible.filter(x=>x.date===date);
    const actions=eligible.flatMap(x=>x.log.filter(l=>l.at?.startsWith(date)).map(l=>({...l,id:x.id,project:x.project,cam:x.cam,imageDate:x.date}))).sort((a,b)=>a.at.localeCompare(b.at));
    const summary=stages.map(s=>[s,selected.filter(x=>x.status===s).length]);
    const origin=live?'值班记录':src==='i'?'本机导入':'模拟练习';
    const sum=`${origin} · 当日图片提示 ${selected.length} 条，未结 ${summary[0][1]+summary[1][1]} 条。当日登记 ${actions.length} 次，其中跨日 ${actions.filter(a=>a.imageDate!==date).length} 次。`;
    const stamp=new Date(),at=live?new Date(stamp.getTime()+28800000).toISOString().slice(0,19).replace('T',' '):day(stamp)+' '+stamp.toTimeString().slice(0,8);
    const desc='按图片日期统计该日提示的当前状态。按登记日期汇总操作，包括其他日期的图片。';
    const lines=[`平安街区 · 值班日报  ${date}  ${origin}`,`生成于 ${at}，${desc}仅限授权核验。`,sum,summary.map(([s,n])=>s+' '+n).join('　'),'','提示明细',
      ...selected.map(x=>[x.id,x.time,x.cam,'#'+pad(x.project),x.title,x.status,x.submittedAt,x.submittedBy].filter(Boolean).map(safeText).join(' · ')),'','当日操作',
      ...actions.map(l=>[l.at,l.id,l.imageDate,l.cam,l.by,l.from+' → '+l.to,l.note].map(safeText).join(' · '))];
    dialog(`<div class="rv-head"><strong>值班日报</strong><button data-r="close">关闭</button></div>
      <div class="rv-line"><input type="date" id="rv-date" aria-label="日报日期" value="${esc(date)}"><select id="rv-filter" aria-label="日报来源" ${live?'hidden':''}>${$('#rv-src').innerHTML}</select><button id="rv-today">今天</button></div>
      <p>${sum}</p><div class="rv-flowbar" aria-hidden="true">${summary.map(([state,n],i)=>`<span class="rv-s${i}" style="flex:${n} 0 0"></span>`).join('')}</div><div class="rv-overview">${summary.map(([s,n])=>`<div>${badge(s)}<b>${n}</b></div>`).join('')}</div>
      <p><small>${desc} 按来源独立生成，日志不含图片。</small></p>
      <div class="rv-sheet">${selected.map(x=>`<div><small>${esc(x.time)} · ${esc(x.cam)}</small><span>#${esc(pad(x.project))} ${esc(x.title)}</span>${badge(x.status)}</div>`).join('')||'当日无图片提示'}</div>
      ${actions.length?`<details><summary>当日登记明细　·　${actions.length} 次</summary><div class="rv-sheet">${actions.map(l=>`<div><small>${esc(l.at)} · ${esc(l.by)}　${esc(l.id)} · 图片 ${esc(l.imageDate)}</small><span>${esc(l.from)} → ${esc(l.to)}　${esc(l.note)}</span></div>`).join('')}</div></details>`:''}
      <div class="rv-error" role="alert"></div>
      ${allowed()?`<div class="rv-line"><button class="rv-blue" id="rv-txt">${glyph('download')}下载日报 TXT</button><button id="rv-json">${glyph('download')}导出复核日志 JSON</button></div>`:'<small>当前账号仅可查看日报。</small>'}`);
    $('#rv-filter').value=src;
    $('#rv-date').onchange=()=>{
      if(validDay($('#rv-date').value))return report($('#rv-date').value,src);
      $('.rv-error').textContent='请先选择有效日期，或点“今天”重新生成日报。';
      for(const b of dlg.querySelectorAll('#rv-json,#rv-txt'))b.disabled=true;
    };
    $('#rv-today').onclick=()=>report(day(),src);
    $('#rv-filter').onchange=()=>report(date,$('#rv-filter').value);
    async function save(json){
      if(!allowed()||saving)return;
      if($('#rv-date').value!==date){$('.rv-error').textContent='请重新选择日报日期。';return}
      saving=true;
      try{
        if(live){
          if(typeof api.auditExport!=='function')throw Error('无法写入导出审计，请重新登录。');
          await api.auditExport('值班日报');
        }
        if(!allowed()||!active()||!dlg.open||op!==version||$('#rv-date')?.value!==date)return;
        const name=(json?'复核日志':'值班日报')+'-'+origin+'-'+date;
        if(json)download(name+'.json',JSON.stringify({date,at,origin,desc,summary,records:selected,actions},(k,v)=>k==='image'?undefined:v,2),'application/json');
        else download(name+'.txt','\ufeff'+lines.join('\r\n'),'text/plain;charset=utf-8');
      }catch(e){$('.rv-error').textContent='导出失败。'+fail(e)}
      finally{saving=false}
    }
    if(allowed()){$('#rv-txt').onclick=()=>save(false);$('#rv-json').onclick=()=>save(true)}
  }
  $('#rv-sort').onchange=e=>{sort=e.target.value;id='';render()};
  $('#rv-src').onchange=e=>{source=live?'i':e.target.value;cam=stage=term='';$('#rv-q').value='';render()};
  $('#rv-day').onchange=e=>{photoDate=e.target.value;cam='';refresh()};
  $('#rv-q').oninput=e=>{term=e.target.value.trim().toLowerCase();cam='';render()};
  root.onclick=e=>{
    const button=e.target.closest('[data-r]');if(!button||saving)return;
    const {r,v}=button.dataset;
    if(r==='jump'){
      const dest=$('.rv-'+v);
      if(dest?.textContent)dest.scrollIntoView({block:'start'});else tell('先选择一条提示，再查看复核记录。');
      return;
    }
    if(r==='roll'){
      const strip=$('.rv-strip');
      if(strip)strip.scrollBy({left:Number(v)*(strip.clientWidth+6),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      return;
    }
    if(r==='refresh'||r==='refreshMobile')return refresh();
    if(r==='reset'){reset();return refresh()}

    if(r==='report')return report();
    if(r==='handoff')return handoff();
    if(r==='handoffRow')return;
    if(r==='close')return dlg.close();
    if(loading)return;
    if(r==='retry'&&cur){cache.delete(cur.id);return refresh()}
    if(r==='clip35'&&selectedMedia?.clips?.[+v]){
      const clip=selectedMedia.clips[+v];
      return dialog('<div class="rv-head"><strong>'+esc(cur.cam)+' · '+esc(clip.time)+'　'+esc(clip.label)+'</strong><button data-r="close">关闭</button></div><div class="rv-zoom">'+image({...clip,title:clip.label,cam:cur.cam})+'</div>')
    }
    if(r==='frame'&&selectedMedia?.context?.[+v])return dialog(`<div class="rv-head"><strong>${esc(cur.cam)} · ${esc(selectedMedia.context[+v].time)}</strong><button data-r="close">关闭</button></div><div class="rv-zoom">${image(selectedMedia.context[+v])}</div>`);
    if(r==='zoom'&&selectedMedia)return dialog(`<div class="rv-head"><strong>${esc(cur.title)} · ${esc(cur.cam)}</strong><button data-r="close">关闭</button></div><div class="rv-zoom">${image(selectedMedia)}</div>`);
    if(r==='act')return act(v);
    if(r==='stage'){stage=v;cam=''}
    if(r==='pin'){cam=v;id=''}
    if(r==='all')cam='';
    if(r==='step'){const dest=view[view.indexOf(cur)+Number(v)];if(!dest)return;id=dest.id}
    if(r==='row')id=view[Number(v)].id;
    render();
    if(['row','pin','all'].includes(r)&&root.clientWidth<780)$('.rv-focus').scrollIntoView({block:'start'});
  };
  if(live){
    const sync=()=>{if(!active()){window.removeEventListener('ja-review-policy',sync);return}if(!saving){if(dlg.open)dlg.close();refresh()}};
    window.addEventListener('ja-review-policy',sync);
    const watchHost=new MutationObserver(()=>{if(!active()){watchHost.disconnect();window.removeEventListener('ja-review-policy',sync)}});
    watchHost.observe(host,{childList:true})
  }
  await refresh();
};
})();
