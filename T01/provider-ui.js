/* Optional, one-shot visual review. The model never modifies primary results. */
(() => {
'use strict';
let ctx;
const locked=c=>c?.configured&&!c.local&&c.competition!==false;
const lockNote='赛事离线模式 · 巡查图片禁止发往云端。可直接使用内置识别，或接入本机离线模型。';
const grant=Symbol('provider-consent'), sending=new WeakMap();
const role=()=>window.JA?.user?.role;
const allowed=()=>['admin','reviewer','operator'].includes(role());
const eligible=n=>Number.isInteger(n)&&n>=1&&n<=6;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const failure=e=>e?.message||'接口暂时不可用，请检查设置或稍后重试。';
const projectList=d=>Array.from(new Set(d.projects.filter(eligible))).sort();
const projectNames=ids=>ids.map(n=>'0'+n).join('、');
const button=(id,text,style='')=>'<button type="button" id="'+id+'" class="pv-btn '+style+'">'+text+'</button>';
const note='建议仅在本次打开的结果中显示，不自动计入告警、学习或送审。';
const permission='仅限已获授权的测试图片，不用于真实监控或身份识别。';
function panel(el){
  const box=document.createElement('div');
  box.className='pv';
  el.replaceChildren(box);
  return box;
}
function localAddress(url){
  try {
    const u=new URL(url);
    return /^(http|https):$/.test(u.protocol)&&/^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname);
  } catch {return false}
}
function destination(c){
  return '<div class="pv-dest"><b>'+esc(c.local?'本地 AI':'云端 API')+'</b><span>'+esc(c.url)+'</span><span>模型　'+esc(c.model)+'</span></div>';
}
function explain(c,n,ids){
  return destination(c)+'<p>向以上接口逐张发送 <strong>'+n+' 张完整画面的压缩图</strong> 和项目 '+projectNames(ids)+
    ' 的复查指令。'+(c.local?'仅连接本机服务，失败时不会切换到云端。':'每张调用一次，可能消耗额度。')+permission+'</p><p class="pv-muted">'+note+'</p>';
}
function refresh(){
  for(const node of document.querySelectorAll('.pv-preview,.pv-confirm'))node.refreshProvider?.();
}
async function settings(start){
  if(role()!=='admin')return ctx.toast('仅管理员可配置视觉 API。');
  ctx.popup('视觉模型设置','<section id="pvConfig" class="pv"><p role="status">正在读取本机配置…</p></section>');
  const box=document.getElementById('pvConfig'), modal=box.closest('dialog');
  const active=()=>box.isConnected&&(!modal||modal.open);
  let config, scope;
  try{config=await JA.provider('profiles')}catch(e){
    if(active()){
      box.innerHTML='<p class="pv-error" role="alert">'+esc(failure(e))+'</p>'+button('pvReload','重新读取');
      box.querySelector('#pvReload').onclick=()=>settings(start);
    }
    return;
  }
  if(!active())return;
  box.innerHTML='<div id="pvActive"></div><fieldset>'+
    '<div class="pv-switch" role="group" aria-label="选择视觉模型来源">'+button('pvCloud','云端 API')+button('pvLocal','本地 AI')+'</div>'+
    '<p class="pv-muted" id="pvSummary"></p>'+
    '<div id="pvPresets" class="pv-actions"><span>快捷填入</span>'+button('pvOllama','Ollama')+button('pvStudio','LM Studio')+'</div>'+
    '<label class="pv-field">接口地址<input id="pvUrl" type="url" maxlength="600" autocomplete="off" spellcheck="false"></label>'+
    '<div class="pv-models" id="pvPicker">'+button('pvDiscover','读取本地模型')+'<select id="pvModels" aria-label="本机可用模型" hidden></select></div>'+
    '<label class="pv-field">模型名称<input id="pvModel" type="text" autocomplete="off" maxlength="180" placeholder="填写视觉模型 ID" spellcheck="false"></label>'+
    '<label class="pv-check"><input type="checkbox" id="pvNoKey">此接口无需密钥</label>'+
    '<label id="pvSecret" class="pv-field">API 密钥<input id="pvKey" type="password" autocomplete="new-password" maxlength="4096" spellcheck="false"></label>'+
    '<div class="pv-muted" id="pvKeyInfo"></div>'+
    '<div class="pv-actions">'+button('pvSave','保存并启用','pv-main')+button('pvTest','测试连接')+button('pvClear','清除此配置','pv-delete')+'</div></fieldset>'+
    '<p id="pvStatus" role="status" aria-live="polite"></p>'+
    '<p class="pv-muted" id="pvSafety"></p>';
  const $=id=>box.querySelector('#pv'+id);
  const url=$('Url'),model=$('Model'),key=$('Key'),none=$('NoKey'),fields=box.querySelector('fieldset');
  const status=(message,error=false)=>{
    $('Status').className=error?'pv-error':'pv-ok';
    $('Status').textContent=message;
  };
  let changed=false;
  function sync(){
    const own=config[scope], keep=own.hasKey&&!changed&&url.value.trim()===own.url;
    key.disabled=none.checked;
    $('Secret').hidden=none.checked;
    key.placeholder=keep?'已加密保存，留空保留原密钥':'请输入此服务的密钥';
    $('KeyInfo').textContent=none.checked?'将以无密钥方式连接。':(changed&&own.hasKey?'地址已改变，请重新填写密钥。':'密钥在本机加密保存，两种配置互不共享。');
    $('Clear').disabled=!own.configured;
    const dirty=changed||url.value.trim()!==own.url||model.value.trim()!==own.model||!!key.value||none.checked===own.hasKey;
    $('Test').disabled=config.active!==scope||!own.configured||dirty;
    $('Discover').disabled=!localAddress(url.value.trim());
    $('Save').textContent=scope==='cloud'&&config.competition?'保存为测试接口':own.configured&&config.active!==scope&&!dirty?'切换并启用':'保存并启用';
    return keep;
  }
  function resetList(){
    $('Models').replaceChildren();$('Models').hidden=true;
  }
  function choose(group){
    scope=group;
    const local=group==='local', own=config[group];
    const current=config[config.active];
    $('Active').textContent=config.competition&&config.active==='cloud'?'赛事离线模式 · 云端仅可测试色块，巡查图片不外发':current?'当前辅助复查 · '+(config.active==='local'?'本地 AI':'云端 API')+' · '+current.model:'当前仅用内置识别，尚未启用辅助模型';
    $('Cloud').setAttribute('aria-pressed',String(!local));
    $('Local').setAttribute('aria-pressed',String(local));
    $('Presets').hidden=$('Picker').hidden=!local;
    $('Summary').textContent=local?'连接运行 T01 的电脑上的视觉模型。先启动模型服务，再读取列表或填写模型名称。':'支持 OpenAI 兼容的视觉模型。请填 HTTPS 基础地址或完整的 /chat/completions 地址。';
    $('Safety').textContent=!local&&config.competition?'云端设置将保留。测试连接只发送内置红蓝色块，可能消耗额度。即使已填写密钥，本次启动也不能上传巡查图片。':(local?'T01 只连接本机地址，失败时不会改用云端。请确认本地服务使用离线模型。':'测试会发送一张色块图，可能消耗额度。')+' 图片复查需单独授权。确认后的反馈用于本机学习。';
    url.placeholder=local?'http://127.0.0.1:11434/v1':'https://api.example.com/v1';
    url.value=own.url;model.value=own.model;key.value='';
    none.checked=own.configured?!own.hasKey:local;
    changed=false;resetList();sync();status('');
  }
  function editAddress(){
    changed=true;key.value='';resetList();sync();status('');
  }
  function preset(port){
    url.value='http://127.0.0.1:'+port+'/v1';model.value='';none.checked=true;editAddress();
    status('已填入常用地址。请确认服务已启动，再读取本地模型。');
  }
  $('Ollama').onclick=()=>preset(11434);
  $('Studio').onclick=()=>preset(1234);
  $('Local').onclick=()=>{if(scope!=='local')choose('local')};
  $('Cloud').onclick=()=>{if(scope!=='cloud')choose('cloud')};
  url.oninput=editAddress;
  none.onchange=()=>{key.value='';sync();status('')};
  model.oninput=key.oninput=()=>{sync();status('')};
  modal?.addEventListener('close',()=>{key.value=''},{once:true});
  $('Models').onchange=()=>{if($('Models').value){model.value=$('Models').value;sync();status('请确认所选模型支持图片输入。')}};
  $('Discover').onclick=async()=>{
    if(fields.disabled||scope!=='local'||role()!=='admin')return;
    if(!localAddress(url.value.trim()))return status('请填写运行 T01 的本机地址。',true);
    fields.disabled=true;resetList();status('正在读取本机模型列表…');
    try{
      const r=await JA.provider('models',{url:url.value.trim(),revision:config.revision});
      if(!active())return;
      if(!r.models.length)return status('服务已连接，未列出模型。请先加载视觉模型或手动填写模型名称。',true);
      $('Models').replaceChildren(new Option('选择视觉模型',''),...r.models.map(id=>new Option(id,id)));
      $('Models').hidden=false;
      status('发现 '+r.models.length+' 个模型。请选择支持图片输入的模型。');
    }catch(e){
      if(active())status(failure(e)+' 也可手动填写模型名称。',true);
    }finally{fields.disabled=false;sync()}
  };
  async function submit(action){
    if(fields.disabled||role()!=='admin')return;
    const args={revision:config.revision};
    if(action!=='test')args.scope=scope;
    if(action==='save'){
      const keep=sync();
      args.url=url.value.trim();args.model=model.value.trim();
      if(!args.url||!url.checkValidity()){url.focus();return status('请填写有效的接口地址。',true)}
      if((scope==='local')!==localAddress(args.url)){url.focus();return status(scope==='local'?'本地 AI 仅支持回环地址。':'请切换到「本地 AI」填写本机地址。',true)}
      if(!args.model){model.focus();return status('请填写模型名称。',true)}
      args.key=none.checked?'':key.value||(keep?null:'');
      if(args.key===''&&!none.checked){key.focus();return status('请重新输入密钥，或勾选此接口无需密钥。',true)}
      key.value='';
    }
    if(action==='clear'&&!confirm('仅清除'+(scope==='local'?'本地 AI':'云端 API')+'的地址、模型和密钥？不会自动切换到其他服务。'))return;
    fields.disabled=true;status(action==='test'?'正在发送测试色块图…':'正在更新本机配置…');
    try{
      const result=await JA.provider(action,args);
      if(action==='test'){
        if(active())status(result.message+' · '+result.ms+' 毫秒');
        return;
      }
      refresh();
      document.dispatchEvent(new CustomEvent('t01-model-change',{detail:result}));
      if(!active())return;
      config=await JA.provider('profiles');
      if(!active())return;
      choose(scope);
      status(action==='save'?(locked(result)?'已保存。赛事模式仅允许测试色块图。':'已保存并启用。可测试连接，发送图片前需重新授权。'):'已清除此配置和密钥。');
    }catch(e){if(active())status(failure(e),true)}
    finally{fields.disabled=false;sync()}
  }
  $('Save').onclick=()=>submit('save');
  $('Test').onclick=()=>submit('test');
  $('Clear').onclick=()=>submit('clear');
  choose(start==='local'?'local':config.active||'cloud');
}
function configButton(box,c){
  if(role()==='admin'){
    box.insertAdjacentHTML('beforeend',button('pvSettings',c?.configured?'更改设置':'配置视觉 API'));
    box.querySelector('#pvSettings').onclick=settings;
  }
}
function signature(d){
  // Sorting in the patrol workflow must not invalidate the same set of files.
  return JSON.stringify([d.items.map(v=>v.hash).sort(),projectList(d)]);
}
async function preview(el,d){
  delete d[grant];
  el.replaceChildren();
  const ids=projectList(d);
  if(!allowed()||!ids.length||!d.items.length)return;
  const box=panel(el);
  box.classList.add('pv-preview');
  box.refreshProvider=()=>preview(el,d);
  box.innerHTML='<p class="pv-muted">默认本机分析，正在读取可选的视觉 API 配置…</p>';
  const before=signature(d);
  let c;
  try{c=await JA.provider('get')}catch(e){
    if(box.parentNode!==el)return;
    box.innerHTML='<p>视觉 API 暂不可用，仍可在本机分析。</p><p class="pv-muted">'+esc(failure(e))+'</p>';
    configButton(box);
    return;
  }
  if(box.parentNode!==el||!allowed()||signature(d)!==before)return;
  if(locked(c)){
    box.innerHTML='<p class="pv-locked">'+lockNote+'</p>';
  }else if(!c.configured){
    box.innerHTML='<p>本批只在本机分析。可由管理员设置视觉 API，辅助复查 01–06 项。</p>';
  }else{
    box.innerHTML='<b>视觉 API 辅助复查 · 可选</b>'+explain(c,d.items.length,ids)+
      '<label class="pv-check"><input id="pvEnable" type="checkbox">我确认已获授权，同意仅本批发送以上图片</label>';
    const input=box.querySelector('#pvEnable');
    input.checked=false;
    input.onchange=()=>{
      delete d[grant];
      if(!input.checked)return;
      if(signature(d)!==before)return preview(el,d);
      d[grant]={signature:before,config:c,used:false,user:JA.user.name};
    };
  }
  configButton(box,c);
}
function imageData(img){
  if(!img?.width||!img.height)throw new Error('此图未成功解码，无法发送。');
  for(const edge of [960,800,640,480]){
    const data=ctx.resize(img,edge).toDataURL('image/jpeg',.74);
    if(data.startsWith('data:image/jpeg;base64,')&&data.length<=550000)return data;
  }
  throw new Error('图片压缩后仍然过大，请单独重试。');
}
async function request(v,c,projects,signal){
  if(signal?.aborted||!allowed())return;
  if(locked(c))throw new Error(lockNote);
  const args={revision:c.revision,image:imageData(v.img),projects};
  const result=await JA.provider('review',args,{signal});
  if(signal?.aborted)return;
  if(!projects.every(p=>result.items?.some(x=>x.project===p)))throw new Error('接口没有返回全部项目的复查建议。');
  const meta={local:c.local,model:c.model,provider:c.url,ms:result.ms};
  const others=(v.extra?.items||[]).filter(x=>!projects.includes(x.project));
  v.extra={...meta,items:others.concat(result.items.filter(x=>projects.includes(x.project)).map(x=>({...x,...meta})))};
}
function failed(v,reason){
  v.extra={...v.extra,items:v.extra?.items||[],error:reason};
}
async function review(d,signal,progress){
  const g=d[grant];
  if(!g||g.used||!allowed()||g.user!==JA.user.name)return;
  g.used=true;
  delete d[grant];
  if(signal?.aborted)return;
  const ids=projectList(d), stop=message=>{
    for(const v of d.items)failed(v,message);
    ctx.toast(message);
  };
  if(g.signature!==signature(d)||!ids.length)return stop('照片或项目已变化，本批未发送。可在详情中重新授权。');
  let c;
  try{c=await JA.provider('get',{},{signal})}catch(e){
    if(!signal?.aborted)stop('无法核对视觉 API 设置，本批未发送。'+failure(e));
    return;
  }
  if(signal?.aborted)return;
  if(locked(c)||!c.configured||['revision','url','model'].some(k=>c[k]!==g.config[k]))
    return stop('视觉 API 设置已变化，本批未发送。可在详情中重新授权。');
  let count=0;
  for(const [index,v] of d.items.entries()){
    if(signal?.aborted||!allowed()||JA.user.name!==g.user)break;
    progress?.(index,'正在请求 '+c.model+'，停止后将保留本机结果');
    try{
      await request(v,c,ids,signal);
    }catch(e){
      if(signal?.aborted)break;
      failed(v,failure(e));count++;
    }
  }
  if(count)ctx.toast('视觉 API 有 '+count+' 张复查失败，可在详情重试。本机结果已保留。');
}
function drawBox(box,v,region){
  if(!v.img||!Array.isArray(region)||region.length!==4||!region.every(n=>Number.isFinite(n)&&n>=0&&n<=1))return;
  const [cx,cy,w,h]=region,canvas=ctx.resize(v.img,500);
  const pen=canvas.getContext('2d');
  for(const [color,width] of [['#301805',5],['#ffbd42',3]]){
    pen.strokeStyle=color;pen.lineWidth=width;
    pen.strokeRect((cx-w/2)*canvas.width,(cy-h/2)*canvas.height,w*canvas.width,h*canvas.height);
  }
  canvas.setAttribute('aria-label','视觉 API 建议区域，橙框仅供参考');
  const holder=document.createElement('details');
  holder.innerHTML='<summary>查看 API 建议区域</summary>';
  holder.append(canvas);box.append(holder);
}
function detail(el,v,r){
  el.replaceChildren();
  if(!allowed()||!eligible(r.project))return;
  const box=panel(el), project=r.project;
  const result=v.extra?.items?.find(x=>x.project===project);
  if(result){
    const labels={possible:'疑似异常',clear:'未见明显异常',uncertain:'无法判断'};
    const title=labels[result.verdict]||labels.uncertain;
    box.innerHTML='<div class="pv-heading"><b>'+(result.local?'本地 AI':'云端 AI')+' 复查建议</b><span class="pv-result">'+esc(title)+'</span></div>'+
      '<p>'+esc(result.reason)+'</p><p class="pv-muted">'+esc(result.provider||v.extra.provider)+' · '+esc(result.model||v.extra.model)+' · '+esc(result.ms??v.extra.ms)+' 毫秒</p>';
    drawBox(box,v,result.box);
    const feedback=document.getElementById('ptFeedback');
    const different=(result.verdict==='possible'&&!r.alert)||(result.verdict==='clear'&&r.alert);
    if(feedback?.querySelector('.fl-votes')&&different&&!r.learn?.label){
      box.insertAdjacentHTML('beforeend','<div class="pv-disagree"><b>两次判断不同</b> · 请核对原图，在「识别反馈」中确认后才用于本机学习。</div>');
    }
    box.insertAdjacentHTML('beforeend','<p class="pv-muted">'+note+'</p>');
    return;
  }
  if(!v.img){box.innerHTML='<p class="pv-muted">缺少可用原图，无法进行视觉 API 复查。</p>';return}
  const current=()=>box.parentNode===el&&box.isConnected;
  function busy(job){
    box.innerHTML='<p role="status">正在复查本图项目 0'+job.project+'…</p>'+button('pvCancel','停止请求');
    box.querySelector('#pvCancel').onclick=()=>job.controller.abort();
    job.done.then(()=>{if(current())detail(el,v,r)});
  }
  const running=sending.get(v);
  if(running)return busy(running);
  const error=v.extra?.error;
  box.innerHTML=(error?'<p class="pv-error" role="alert">视觉 API 未完成复查。'+esc(error)+'</p>':'')+
    button('pvOne',error?'重新授权复查':'查看可用的复查模型')+'<p class="pv-muted">需单独授权。'+note+'</p>';
  box.querySelector('#pvOne').onclick=async()=>{
    box.classList.add('pv-confirm');
    box.refreshProvider=()=>detail(el,v,r);
    box.innerHTML='<p role="status">正在读取配置，尚未发送图片…</p>';
    let c;
    try{c=await JA.provider('get')}catch(e){
      if(current()){
        box.innerHTML='<p class="pv-error">'+esc(failure(e))+'</p>'+button('pvBack','返回');
        box.querySelector('#pvBack').onclick=()=>detail(el,v,r);
      }
      return;
    }
    if(!current()||!allowed())return;
    if(locked(c)){
      box.innerHTML='<p class="pv-locked">'+lockNote+'</p>'+button('pvBack','返回');
      configButton(box,c);
    }else if(!c.configured){
      box.innerHTML='<p>尚未配置视觉 API，请联系管理员。图片未发送。</p>'+button('pvBack','返回');
      configButton(box,c);
    }else{
      box.innerHTML=explain(c,1,[project])+'<div class="pv-actions">'+button('pvSend','已获授权，发送此图','pv-main')+button('pvBack','取消')+'</div>';
      const hash=v.hash,user=JA.user.name;
      box.querySelector('#pvSend').onclick=()=>{
        if(!current()||!allowed()||sending.has(v)||hash!==v.hash||user!==JA.user.name)return;
        box.classList.remove('pv-confirm');
        const job={controller:new AbortController(),project};
        sending.set(v,job);
        const signal=job.controller.signal;
        job.done=request(v,c,[project],signal).catch(e=>{
          if(!signal.aborted)failed(v,failure(e));
        }).finally(()=>{
          if(signal.aborted)failed(v,'已停止等待，接口可能已收到请求。');
          sending.delete(v);
          document.dispatchEvent(new CustomEvent('t01-review-change',{detail:v}));
        });
        busy(job);
      };
    }
    box.querySelector('#pvBack').onclick=()=>detail(el,v,r);
  };
}
window.T01Provider={init(context){ctx=context},settings,preview,review,detail};
})();
