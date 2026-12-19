;(()=>{
'use strict';
const labels=['','客流预警','车辆穿行','持续倒地','肢体冲突','异常聚集','长物筛查','跨点检索','遮面与包裹','一句话查图'];
const esc=s=>String(s??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const project=n=>labels[+n]||'其他项目';
const second=t=>Number.isInteger(t)&&t>=0&&t<86400?t:Infinity;
const clock=t=>second(t)===Infinity?'时间待补':[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(x=>String(x).padStart(2,'0')).join(':');
const sort=(a,b)=>second(a.t)-second(b.t)||String(a.cam).localeCompare(String(b.cam),'zh-CN');
const results=item=>Array.isArray(item?.results)?item.results:[];
const css=`
*{box-sizing:border-box}
body{margin:0;background:#f3f4f9;color:#17182d;font:14px/1.65 "Microsoft YaHei","PingFang SC",sans-serif;font-variant-numeric:tabular-nums}
main{max-width:990px;margin:30px auto;background:white;padding:38px 42px;border-top:5px solid #5c35b8}
header,article{display:flex;gap:20px;align-items:center;justify-content:space-between}
header b{color:#5830b1;font-size:18px}header span,small,p,footer{color:#535971}
h1{font-size:28px;line-height:1.25;margin:22px 0 6px}h2{font-size:19px;line-height:1.4;margin:28px 0 10px;break-after:avoid}
p{margin:6px 0}small{font-size:12px;display:block}
aside{padding:10px 14px;border-left:3px solid #8651c1;background:#f5f1fe;color:#402a69;margin:14px 0}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0;padding:15px 0;border-block:1px solid #d9dce8}
.metrics div{padding-left:12px;border-left:2px solid #dbd5f3;color:#505570}
.metrics b{display:block;color:#1c1837;font-size:23px;line-height:1.4}
article{justify-content:flex-start;padding:12px 0;border-bottom:1px solid #e2e5ec;break-inside:avoid}
article img{width:154px;max-height:100px;object-fit:contain;background:#eef0f5}
article div{flex:1;min-width:0}article b{font-size:16px}
table{border-collapse:collapse;width:100%;font-size:13px;table-layout:fixed}
th,td{border-bottom:1px solid #dfe2e9;text-align:left;vertical-align:top;padding:8px}
th{background:#f1f3f9}tr{break-inside:avoid}td:first-child{font-size:12px}
td span{display:block}.warn{color:#9b3519;font-weight:bold}.need{color:#806104;font-weight:bold}
footer{border-top:1px solid #c8cbdb;padding-top:16px;margin-top:24px;font-size:12px}
main{overflow-wrap:anywhere}code{font:12px monospace}
@media screen and (max-width:690px){main{padding:18px;margin:0}.metrics{grid-template-columns:1fr 1fr}header,article{display:block}article img{width:200px}header span{display:block}table,tbody,tr,td{display:block}thead{display:none}td{padding:3px 0;border:none}tr{border-bottom:1px solid #dfe2e9;padding:10px 0}}
@page{size:A4;margin:15mm}
@media print{body{background:#fff;font-size:10pt}main{margin:0;padding:8px 0;max-width:none}table{font-size:9pt}article img{width:123px}thead{display:table-header-group}h1{font-size:21pt}}
`;
// Rasterize a bounded image from an in-memory canvas. Never use a file path or user-supplied URL.
function preview(item,r){
 const im=item.img;if(!im?.width||!im?.height)return '';
 const c=document.createElement('canvas');
 try{
  const scale=Math.min(1,320/im.width,210/im.height);
  c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));
  const g=c.getContext('2d',{alpha:false});g.drawImage(im,0,0,c.width,c.height);
  if(r.quality?.density&&r.seq?.[r.j]?.density)window.paintDensity(g,r.seq[r.j].density,c.width,c.height);
  const hits=Array.isArray(r.hits)?r.hits:[];
  for(const j of hits){
   const b=r.boxes?.[j];
   if(!b||![b.x,b.y,b.w,b.h].every(Number.isFinite)||b.w<=0||b.h<=0)continue;
   if(r.quality?.density){
     g.beginPath();g.arc(b.x*c.width,b.y*c.height,b.method==='PET'?1:1.8,0,2*Math.PI);
     g.fillStyle=b.method==='PET'?'#37f8e0':'#3720ad';g.fill();g.strokeStyle='#fff';g.lineWidth=.45;g.stroke();continue
    }
    const rect=[(b.x-b.w/2)*c.width,(b.y-b.h/2)*c.height,b.w*c.width,b.h*c.height];
   g.strokeStyle='#271700';g.lineWidth=3;g.strokeRect(...rect);
   g.strokeStyle='#ffcf4a';g.lineWidth=1.6;g.strokeRect(...rect);
  }
  const src=c.toDataURL('image/jpeg',.76);
  return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src)?'<img alt="提示区域缩略图" src="'+src+'">':'';
 }catch{return ''}finally{c.width=c.height=1}
}
function report(batch,stamp){
 const items=batch.items,sorted=items.slice().sort(sort);
 const flagged=items.filter(v=>results(v).some(x=>x.alert)).length;
 const pending=items.filter(v=>!results(v).length||results(v).some(x=>x.blocked)).length;
 const missing=items.filter(v=>second(v.t)===Infinity).length;
 const groups=(batch.groups||[]).map(g=>{
  const list=[...new Set(g.indices)].map(i=>items[i]).filter(v=>results(v).some(x=>+x.project===+g.project&&x.alert)).sort(sort);
  return {g,list,t:list[0]?.t,cam:g.cam};
 }).filter(e=>e.list.length).sort(sort);
 const metrics=[['已收图片',items.length],['含提示图片',flagged],['合并提示',groups.length],['需补充或重试',pending]];
 const elapsed=Number.isFinite(batch.elapsed)&&batch.elapsed>=0?'　·　分析耗时 '+(batch.elapsed/1000).toFixed(1)+' 秒':'';
 let shown=0;
 const events=groups.map(({g,list})=>{
  const a=list[0],z=list.at(-1),pick=list.find(v=>v.img&&results(v).some(x=>+x.project===+g.project&&x.alert&&x.hits?.length))||list.find(v=>v.img)||a;
  const r=results(pick).find(x=>+x.project===+g.project&&x.alert);
  const pic=shown<10?preview(pick,r):'';
  if(pic)shown++;
  const time=clock(a.t)+(a!==z&&a.t!==z.t?' – '+clock(z.t):'');
  return `<article>${pic}<div><small>${esc(g.cam||a.cam||'点位待补')}　·　${time}　·　${list.length} 张</small><b>${project(g.project)}　${esc(g.title||r.title)}</b>
    ${r.detail?'<p>'+esc(r.detail)+'</p>':''}<small>${pic?'图示文件':'参考文件'}　${esc(pick.name)}</small></div></article>`;
 }).join('');
 const rows=sorted.map(v=>{
  const lines=results(v).map(r=>{
   const state=r.record?(r.record.originHash===v.hash?'复核记录 · ':'同组记录 · ')+esc(r.record.status):r.failed?'重试':r.blocked?'证据待补':r.alert?'提示待核':'';
   return `<span class="${r.alert?'warn':r.blocked?'need':''}">${project(r.project)}　${esc(r.title)}${state?' · '+state:''}</span>`;
  }).join('');
  const hash=/^[a-f0-9]{64}$/i.test(v.hash)?'<small>摘要前 12 位　<code>'+v.hash.slice(0,12)+'</code></small>':'';
  return '<tr><td>'+clock(v.t)+'<small>'+esc(v.cam||'点位待补')+'</small></td><td>'+esc(v.name)+hash+'</td><td>'+(lines||'未完成分析，请重试')+'</td></tr>';
 }).join('');
 const projects=[...new Set(batch.projects||[])].map(project).join('、');
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>综合巡查报告 · ${esc(batch.name)}</title><style>${css}</style></head>
 <body><main><header><b>平安街区　/　综合巡查报告</b><span>生成于 ${stamp}　北京时间</span></header>
 <h1>${esc(batch.name||'巡查批次')}</h1><p>采集日期　${esc(batch.captured||'待补')}${elapsed}</p><p>${projects}</p>
 <div class="metrics">${metrics.map(([k,n])=>'<div>'+k+'<b>'+n+'</b></div>').join('')}</div>
 <aside>AI 初筛仅提供线索。所有提示均须人工复核，处置状态以复核看板为准。图片可能同时属于多个统计项。</aside>
 <h2>合并提示</h2>${events||'<p>'+(flagged?'部分图片含待核提示，详见逐图记录。':'本批没有合并提示，请同时核对未完成的项目。')+'</p>'}
 <h2>逐图记录</h2><p>按采集时间排列${missing?'，'+missing+' 张时间待补的图片列在最后':''}。</p>
 <table><thead><tr><th style="width:16%">时间与点位</th><th style="width:30%">文件</th><th>分析结果</th></tr></thead><tbody>${rows}</tbody></table>
 <footer>内部资料，仅供授权人员核验。${shown?'报告内含 '+shown+' 张提示缩略图，最多展示 10 张。标框仅指示候选位置。':''}请按原图核实，妥善保管文件，勿公开传播或据此自动处置。</footer></main></body></html>`;
}
let busy=false;
window.savePatrolReport=async batch=>{
 const auth=window.JA,user=auth?.user;
 const allowed=()=>window.JA===auth&&auth?.user===user&&['admin','reviewer'].includes(user?.role);
 if(!allowed())throw Error('仅管理员或复核员可以导出报告。');
 if(!batch?.items?.length)throw Error('请先分析图片。');
 if(busy)throw Error('正在生成报告，请稍候。');
 busy=true;
 try{
  const stamp=new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' ');
  const html=report(batch,stamp);
  await auth.auditExport('综合巡查报告');
  if(!allowed())throw Error('账号权限已变化，请重新登录。');
  const link=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff',html],{type:'text/html;charset=utf-8'}));
  try{
   link.download='综合巡查报告-'+stamp.replaceAll(':','').replace(' ','-')+'.html';
   link.href=url;link.click();
  }finally{setTimeout(()=>URL.revokeObjectURL(url),10000)}
 }finally{busy=false}
};
})();
