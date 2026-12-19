/* 本机版账户与会话。 */
(() => {
  'use strict';
  if(!/^https?:$/.test(location.protocol)){
    window.JA={live:true,user:null,init:async()=>{
      document.body.textContent='请从项目根目录双击「01-启动值班系统.cmd」，连接值班数据库后使用。';
      return false;
    }};return;
  }
  const roles={admin:'管理员',reviewer:'复核员',operator:'操作员',viewer:'查看员'};
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
  const minute=60000,idle=15*minute,interval=3*minute;
  let last=Date.now(),locked=false,timer=0,renew=0,checking=null,modal,version=0,channel;

  const brand='<div class="ja-brand">平安街区</div>';
  const lineIcon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
  const lockMark=lineIcon('M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3');
  const skyline='<svg viewBox="0 0 640 355" class="ja-horizon" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'+
    '<defs>'+
      '<linearGradient id="jasky" x2="0" y2="1"><stop stop-color="#e6deff"/><stop offset="1" stop-color="#fbf9ff"/></linearGradient>'+
      '<linearGradient id="jawater" x2="0" y2="1"><stop stop-color="#dacaff"/><stop offset="1" stop-color="#eee8ff"/></linearGradient>'+
      '<pattern id="jabrick" width="17" height="9" patternUnits="userSpaceOnUse"><path fill="none" stroke="#6838ae" stroke-width=".8" opacity=".3" d="M0 .5h17M4 0v5m8-1v5M0 5h17"/></pattern>'+
      '<g id="jawindow"><path d="M0 29V10C0-3 19-3 19 10v19" fill="#4d1e97" stroke="#f5eeff" stroke-width="4"/><path stroke="#e2d5ff" stroke-width="1.6" d="M10 1v28M0 11h19M5 5v6m10-6v6"/><path stroke="#f7f1ff" stroke-width="3" d="M-4 29h27"/></g>'+
      '<g id="jatree"><path d="M-15 16C-38-5-15-49 1-55c12 2 35 47 16 70C9 26-5 26-15 16Z" fill="currentColor"/><path d="M0 48v-76M0-3l-9-14M0 5l13-17" stroke="#2e125c" stroke-width="3.5" fill="none" stroke-linecap="round"/></g>'+
      '<g id="japylon" stroke="#9d7ade" stroke-width="4"><path fill="none" d="M0 135 4 0M20 135 15 0M2 14h15M1 80h18M1 101h18"/><path d="M3 14l13 19L3 52l15 27M16 14 4 33l13 19L2 79" fill="none" stroke-width="1.6"/></g>'+
      '<g id="jablock"><path fill="#b394ee" d="M0 0h24v95H0z"/><path stroke="#d4beff" stroke-width="2" d="M5 5v88m5-88v88m5-88v88m5-88v88"/></g>'+
    '</defs>'+
    '<path d="M12 246C-5 141 85 63 178 68 246 73 284 2 375 9c98 6 126 75 163 122 44 57 91 59 87 121Z" fill="url(#jasky)"/>'+
    '<circle cx="424" cy="93" r="48" fill="#fff"/> <path d="M295 78q12-15 24-6 18-30 43 0 18-1 22 6M79 114q9-9 19-7 20-29 39 0 16-6 23 7M457 113q16-14 24-6 14-20 31-4 15-5 20 10" fill="#fff"/>'+
    '<g stroke="#6136a4" stroke-width="2.5" fill="none" stroke-linecap="round"><path d="M212 72q10 0 15 7 3-9 12-10M241 53q6 0 10 5 3-6 9-7M264 85q8 0 11 6 4-7 12-8"/></g>'+
    '<path d="M120 249V188h43v-23h14v-18h14v23h40v21h21v-48h21v15h30v-39h19v17h17v38h19v-38h26v56h47v-9h16v-19h20v11h30v-20h30v33h20v13h22v-39h13v-5h12v75h26v17Z" fill="#d6c4ff"/>'+
    '<g opacity=".9"><use href="#jablock" x="256" y="165"/><use href="#jablock" x="340" y="142"/><use href="#jablock" x="315" y="165"/><use href="#jablock" x="531" y="152"/><use href="#jablock" x="563" y="179"/></g>'+
    '<g fill="#ac8be7"><path d="M400 238 407 131l7-16 5-53 4 53 7 16 6 107Z"/><path d="M397 115h43l-8 12h-28Z"/></g><path d="m411 125 8 32 8-32m-18 63 10-31 10 31" fill="none" stroke="#e8dcff" stroke-width="3"/>'+
    '<path d="M274 225h330l21 25H253Z" fill="#c1a7ff"/><path d="M0 245h625l-41 67H0Z" fill="url(#jawater)"/>'+
    '<g fill="none" stroke="#9d7ade" stroke-width="2">'+
       Array.from({length:7},(_,i)=>'<path d="M375 '+(117+10*i)+'  '+(265+15*i)+' 218 M391 '+(117+10*i)+' '+(515-16*i)+' 218 M537 '+(138+8*i)+' '+(458+11*i)+' 218 M553 '+(138+8*i)+' '+(620-10*i)+' 218"/>').join('')+
    '</g><use href="#japylon" x="373" y="113"/><use href="#japylon" transform="translate(535 134) scale(.82)"/>'+
    '<path fill="#8855d1" d="M218 215h405v10H218z"/><path stroke="#7850c4" stroke-width="7" d="M299 225v23m75-23v24m19-24v24m67-24v23m77-23v22m15-22v23m49-23v21"/>'+
    '<g stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M343 259h43m12 0h14m20 20h64m14 0h13m37-19h39M315 278h45m149-16h35m-144 30h64"/></g>'+
    '<g transform="translate(85 111)">'+
     '<path fill="#8455ca" d="M-25 57 105 9l129 66v119H-25z"/>'+
     '<path fill="#d4bdff" d="M-25 57h143v139H-25z"/><path fill="url(#jabrick)" d="M-25 57h143v139H-25z"/>'+
     '<path fill="#5b25aa" d="M-38 60-12 22h109l28 38Z"/><path stroke="#321169" stroke-width="5" d="M-36 61h170"/>'+
     '<path d="M-28 68h146m-145 45h140m-140 7h140m-140 42h140m-140 5h140" stroke="#fff6ef" stroke-width="4"/>'+
     [73,125].map(y=>[-12,22,56].map(x=>'<use href="#jawindow" x="'+x+'" y="'+y+'"/>').join('')).join('')+
     '<g transform="translate(34 -18)">'+
     '<path fill="#6b36ae" d="M63 72 122 51l76 28v132H65z"/><path d="M73 83h125v128H73z" fill="#9265db"/><path fill="#c9a4ff" d="M73 83h16v128H73z"/>'+
     '<path d="M138 76h65m-64 9h63m-64 37h65m-65 6h66m-64 36h70m-70 6h70" stroke="#f3eaff" stroke-width="4"/>'+
     [92,134].map(y=>[144,173].map(x=>'<use href="#jawindow" x="'+x+'" y="'+y+'" transform="translate('+(x*.25)+' 0) scale(.75 1)"/>').join('')).join('')+
     '<path d="M62 77h81v132H62Z" fill="#e5ceff"/><path d="M62 77h81v132H62Z" fill="url(#jabrick)"/>'+
     '<path d="M56 77V62l14-3q6-24 30-26 25 2 31 26l17 3v15Z" fill="#f6edff"/>'+
     '<path d="M55 65h11c8-43 61-43 68 0h16M60 77h88" stroke="#48208d" stroke-width="5" fill="none"/><circle cx="100" cy="58" r="10" fill="#6b3bbb"/><circle cx="100" cy="58" r="7" fill="#fff"/><path d="M100 53v6h5" fill="none" stroke="#4e159c" stroke-width="2"/>'+
     '<path stroke="#fff5fb" stroke-width="5" d="M59 83h86m-86 43h86m-86 42h86M66 78v120m72-120v120"/>'+
     '<g fill="#42147c"><path d="M73 204v-13q0-26 26-26t26 26v13z"/><path d="M149 205v-30h18v30m7 0v-30h18v30"/></g>'+
     '<path stroke="#af83ff" stroke-width="3" d="M99 168v33m-25-14h50"/>'+
     '<use href="#jawindow" x="78" y="90"/><use href="#jawindow" x="106" y="90"/><use href="#jawindow" x="78" y="132"/><use href="#jawindow" x="106" y="132"/></g>'+
     '<path d="M-25 173H74v23H-25Z" fill="#371469"/><path d="M-35 175 -22 162H69l8 13Z" fill="#8956d3"/>'+
     '<path stroke="#e7caff" stroke-width="7" d="m-13 163-9 11m24-11-6 11m22-11-4 11m22-11-2 11m20-11 3 11"/></g>'+
    '<path d="M22 298h575l-61 27H85z" fill="#eeebff"/><path d="M333 304h201m-95 8h78" stroke="#beabed" stroke-width="3" stroke-linecap="round"/>'+
    '<path d="M339 296v-20h223m-223 9h224m-184-8v19m55-19v19m55-19v19m53-19v19" stroke="#6a37b5" stroke-width="3" fill="none"/>'+
    '<use href="#jatree" transform="translate(55 246) scale(1.28)" color="#7c40c7"/><use href="#jatree" transform="translate(106 263) scale(.88)" color="#51229b"/><use href="#jatree" transform="translate(319 258)" color="#6024b2"/><use href="#jatree" transform="translate(352 275) scale(.64)" color="#ac72ff"/><use href="#jatree" transform="translate(535 266) scale(.76)" color="#9057db"/><use href="#jatree" transform="translate(572 243) scale(1.2)" color="#4c1899"/>'+
    '<path d="M380 290h42v9h-42z" fill="#9255dd"/><path d="M381 300h42m-38-8v13m34-13v13" stroke="#341164" stroke-width="3"/>'+
    '<path fill="#482085" d="M5 305q0-35 31-28 15-17 31 0 14-7 20 0 13-8 24 6 17-2 26 22M442 300q0-20 20-22 12-13 25-3 18-3 27 15 8-8 17 10M524 300q4-23 22-15 6-15 20-8 13-23 28-8 25-13 41 31Z"/>'+
    '<g fill="#ad84fc"><ellipse cx="220" cy="322" rx="102" ry="3"/><ellipse cx="384" cy="332" rx="81" ry="2"/></g>'+
    '<path d="M206 309h59m-114 8h16" stroke="#6d479c" stroke-width="3" stroke-linecap="round"/></svg>';
  const msg='<p class="ja-msg" role="alert" aria-live="polite"></p>';
  const btn=(key,label,cls='',value='')=>'<button type="button" data-ja="'+key+'" class="'+cls+'" data-name="'+esc(value)+'">'+label+'</button>';
  const submit=text=>'<button type="submit" class="ja-primary">'+text+'</button>';
  const field=(name,label,type='text',attrs='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" required '+attrs+'></label>';
  const nameField=field('name','账号','text','autocapitalize="off" spellcheck="false" autocomplete="username" minlength="2" maxlength="24" placeholder="请输入值班账号"');
  const pass=(name='password',title='新密码',auto='new-password')=>field(name,title,'password','autocomplete="'+auto+'" maxlength="128" '+(auto==='new-password'?'minlength="12" placeholder="12 至 128 位"':'placeholder="请输入当前密码"'));
  const pair=pass()+pass('repeat','再次输入新密码');
  function screen(html){
    document.documentElement.classList.add('ja-hidden');
    let wrap=document.getElementById('ja-gate');
    if(!wrap){wrap=document.createElement('section');wrap.id='ja-gate';document.body.append(wrap)}
    wrap.innerHTML='<div class="ja-top"><div>'+brand+'<span class="ja-domain">'+lockMark+'本机值班系统</span></div></div><div class="ja-layout"><div class="ja-welcome"><h2>街区值班工作台</h2><p>核对现场图片，复核提示，生成交班日报。</p>'+skyline+'</div><div class="ja-sheet">'+html+'</div></div><div class="ja-bottom"><span>仅限授权人员使用</span><span>图片在本机处理，所有提示均由人工复核。</span></div>';
    JATheme.mount(wrap.querySelector('.ja-top>div'));
    return wrap;
  }
  function hideWorkbench(){
    document.documentElement.classList.add('ja-hidden');
    document.querySelectorAll('dialog[open]').forEach(d=>d.close());
    document.body.replaceChildren();
  }
  function lock(){
    locked=true;clearTimeout(timer);clearTimeout(renew);hideWorkbench()
  }
  function reload(){
    lock();location.reload()
  }
  async function api(action,payload={},opts={}){
    if(checking&&action!=='session'&&action!=='logout'&&!await checking)throw Error('会话尚未核实，请检查本机服务后重试。');
    if(locked&&action!=='logout')throw Error('会话已锁定，请重新登录。');
    if(location.hostname!=='127.0.0.1')throw Error('只允许通过 127.0.0.1 访问本机值班系统。');
    let r;
    try{
      r=await fetch('/api/'+action,{method:'POST',credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-JA':'1'},body:JSON.stringify(payload),signal:opts.signal?AbortSignal.any([opts.signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(action==='provider'?60000:30000)})
    }catch(e){
      throw Error('本机服务未响应。若刚才执行了写入，请重新登录核对结果。')
    }
    if(r.status===401&&!['session','login','setup','logout'].includes(action)){
      reload();throw Error('会话已过期，请重新登录。')
    }
    let d;
    try{d=await r.json()}catch{throw Error('本机服务返回格式异常，请检查服务状态后再试。')}
    if(!r.ok||!d.ok)throw Error(d.error||'操作未完成，请重新核对。');
    return d;
  }
  async function signout(){
    lock();screen('<h1>已锁定工作台</h1><p>正在退出当前值班账号…</p>');
    try{
      await api('logout');channel?.postMessage('changed');reload()
    }catch(e){
      const gate=screen('<h1>工作台已锁定</h1><p>未能确认服务器已注销。请恢复本机服务，重试退出。</p>'+btn('retry','重试退出','ja-primary'));
      gate.querySelector('[data-ja=retry]').onclick=signout;
    }
  }
  function watch(data,started){
    const {name,role}=data.user;
    last=started;
    let deadline=started+8*60*minute,checked=started,retryAt=0;
    function limit(d,at){
      if(Number.isInteger(d.expiresIn))deadline=Math.min(deadline,at+1000*d.expiresIn);
    }
    limit(data,started);
    const warning=document.createElement('div');
    warning.id='ja-session-warning';warning.setAttribute('role','alert');
    warning.style.cssText='position:fixed;z-index:9999;bottom:16px;left:50%;transform:translateX(-50%);width:max-content;max-width:90vw;background:var(--pa-yellowBg,#fff8e9);color:var(--pa-yellow,#683807);border:1px solid var(--pa-rule,#e9c783);box-shadow:0 4px 20px #0002;border-radius:12px;padding:10px 16px;font:14px/1.6 system-ui;pointer-events:none';
    function expiry(){return Math.min(last+idle,deadline,checked+idle)}
    function tick(){
      if(locked)return;
      const now=Date.now(),left=expiry()-now;
      if(left<=0){signout();return}
      const hard=deadline-now<=5*minute;
      const note=retryAt?'本机服务连接中断，请恢复服务后再操作。会话到期将清除未送审的校正。':
        hard?'本次登录将在 5 分钟内到期，请及时送审并重新登录。':
        left<=2*minute?'工作台将在 2 分钟内锁定，请继续操作或及时送审。':'';
      if(note){
        const parent=document.querySelector('dialog[open]')||document.body;
        if(warning.parentNode!==parent)parent.append(warning);
        if(warning.textContent!==note)warning.textContent=note;
      }else warning.remove();
      clearTimeout(timer);
      timer=setTimeout(tick,note?Math.min(15000,left):Math.min(left-2*minute,deadline-now-5*minute));
    }
    async function verify(){
      const at=Date.now();
      try{
        const d=await api('session');
        if(locked)return false;
        if(d.setup||d.user?.name!==name||d.user?.role!==role){reload();return false}
        limit(d,at);checked=at;retryAt=0;
        return true;
      }catch{retryAt=Date.now()+15000;return false}
      finally{checking=null;tick()}
    }
    // 真实操作触发检查。间隔内的多次输入只补一次，静置时不循环续期。
    function check(){
      clearTimeout(renew);renew=0;
      if(locked||checking)return;
      if(Date.now()>=expiry()){signout();return}
      checking=verify();
    }
    function touch(e){
      if(!e.isTrusted||locked)return;
      const now=Date.now();
      if(now>=expiry()){e.preventDefault();e.stopImmediatePropagation();signout();return}
      last=now;
      if(warning.isConnected)tick();
      const wait=Math.max(retryAt,checked+interval)-now;
      if(wait<=0)check();
      else if(!renew&&!checking)renew=setTimeout(check,wait);
    }
    for(const type of ['pointerdown','keydown','wheel','touchstart'])window.addEventListener(type,touch,{capture:true,passive:false});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});
    window.addEventListener('pageshow',e=>{if(e.persisted)reload()});
    tick();
  }
  function formHandler(form,run){
    const alert=form.querySelector('.ja-msg'),button=form.querySelector('button[type=submit]');
    for(const input of form.querySelectorAll('input[type=password]')){
      const area=document.createElement('span'),toggle=document.createElement('button'),label=input.parentElement;
      const title=label.textContent;
      area.className='ja-secret';toggle.type='button';toggle.className='ja-eye';
      label.htmlFor=input.id='ja-key-'+input.name;label.after(area);label.classList.add('ja-secret-label');area.append(input,toggle);
      const draw=()=>{
        const hidden=input.type==='password';
        toggle.setAttribute('aria-label',(hidden?'显示':'隐藏')+title);
        toggle.innerHTML=lineIcon('M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'+(hidden?'':' M3 3l18 18'));
      };
      toggle.onclick=()=>{input.type=input.type==='password'?'text':'password';draw();input.focus()};draw();
      input.onblur=e=>{if(e.relatedTarget!==toggle&&input.type!=='password'){input.type='password';draw()}};
    }
    form.onsubmit=async e=>{
      e.preventDefault();if(button.disabled)return;
      const data=Object.fromEntries(new FormData(form));
      alert.textContent='';
      if(data.name!==undefined){
        data.name=data.name.trim();
        if(!/^[\p{L}\p{N}_-]{2,24}$/u.test(data.name)){alert.textContent='账号为 2 至 24 位，仅限中文、字母、数字、下划线或短横线。';return}
      }
      if(data.repeat!==undefined){
        if(data.password!==data.repeat){alert.textContent='两次输入的密码不一致。';return}
        if(!data.password.trim()){alert.textContent='密码不能全部为空格。';return}
        delete data.repeat;
      }
      if(data.code)data.code=data.code.trim();
      button.disabled=true;const text=button.textContent;button.textContent='正在提交…';
      try{await run(data)}catch(err){alert.textContent=err.message}
      finally{button.disabled=false;button.textContent=text}
    };
  }
  function auth(setup){
    const gate=screen('<h1>'+(setup?'设置首位管理员':'值班登录')+'</h1><p>'+(setup?'输入启动窗口中显示的初始化码。请妥善保管管理员账号和密码。':'请使用管理员分配的本机账号。')+'</p>'+
      '<form id="ja-login">'+(setup?field('code','初始化码','text','autocomplete="off" maxlength="128" placeholder="输入启动窗口中的初始化码"'):'')+nameField+(setup?pair:pass('password','密码','current-password'))+msg+submit(setup?'创建管理员并登录':'登录工作台')+'</form><small class="ja-foot">闲置 15 分钟自动锁定，每次登录最长 8 小时</small>');
    formHandler(gate.querySelector('form'),async data=>{await api(setup?'setup':'login',data);channel?.postMessage('changed');reload()});
    gate.querySelector('input').focus({preventScroll:true})
  }
  async function init(){
    screen('<p>正在连接本机值班服务…</p>');
    try{
      try{channel=new BroadcastChannel('ja-session');channel.onmessage=()=>{if(!locked)reload()}}catch{}
      const started=Date.now(),data=await api('session');
      if(data.setup||!data.user){auth(data.setup);return false}
      JA.user=data.user;
      document.getElementById('ja-gate').remove();
      document.documentElement.classList.remove('ja-hidden');
      watch(data,started);return !locked
    }catch(e){
      const gate=screen('<h1>暂时无法登录</h1><p>'+esc(e.message)+'</p>'+btn('retry','重新连接','ja-primary'));
      gate.querySelector('[data-ja=retry]').onclick=reload;return false
    }
  }
  function account(){
    if(locked||!JA.user)return;
    modal?.remove();modal=document.createElement('dialog');modal.id='ja-account';
    modal.setAttribute('aria-label','账号与权限');
    const admin=JA.user.role==='admin';
    const avatar=name=>'<span class="ja-initial" aria-hidden="true">'+esc(Array.from(name)[0]||'')+'</span>';
    modal.innerHTML='<div class="ja-sticky"><div class="ja-hd">'+brand+btn('close','关闭')+'</div><div class="ja-nav">'+btn('profile','我的账号')+(admin?btn('users','值班账号')+btn('audit','审计与备份'):'')+'</div></div><div class="ja-body"></div>';
    document.body.append(modal);modal.addEventListener('close',()=>{version++;modal?.remove()},{once:true});
    const body=modal.querySelector('.ja-body');
    function page(tab,html){
      const token=++version;
      modal.querySelectorAll('.ja-nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ja===tab)));
      body.innerHTML=html;modal.scrollTop=0;return token
    }
    function message(e){const el=body.querySelector('.ja-msg');if(el)el.textContent=e.message}
    function filterRows(selector,description){
      const all=[...body.querySelectorAll(selector)];
      if(!all.length)return;
      const header=document.createElement('div');header.className='ja-filter';
      header.innerHTML=lineIcon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6')+'<input type="search" autocomplete="off" maxlength="80" placeholder="'+description+'" aria-label="'+description+'"><small aria-live="polite"></small>';
      const empty=document.createElement('p');empty.textContent='未找到匹配项，请调整关键词。';empty.hidden=true;
      all[0].before(header,empty);
      const input=header.querySelector('input'),count=header.querySelector('small');
      input.oninput=()=>{
        const q=input.value.trim().toLocaleLowerCase();
        let n=0;
        for(const row of all){row.hidden=!!q&&!row.querySelector('.ja-searchable').textContent.toLocaleLowerCase().includes(q);if(!row.hidden)n++}
        count.textContent=q?n+' / '+all.length:'';empty.hidden=n>0;
      };
    }
    function profile(){
      page('profile','<div class="ja-row ja-profile">'+avatar(JA.user.name)+'<div><h2>'+esc(JA.user.name)+'</h2><small>'+esc(roles[JA.user.role])+'　·　闲置 15 分钟后自动锁定</small></div>'+btn('logout','退出登录','ja-red')+'</div><small>每次登录最长 8 小时。锁定或退出时会清除未送审的图片和校正，请及时送审。</small>'+
       '<form id="ja-form"><h3>修改密码</h3>'+pass('old','当前密码','current-password')+pair+msg+submit('保存并退出登录')+'</form>');
      formHandler(body.querySelector('form'),async data=>{await api('password',data);channel?.postMessage('changed');reload()});
    }
    async function users(success=''){
      const token=page('users','<p>正在读取账号…</p>'+msg);
      try{
        const result=await api('users');if(token!==version)return;
        page('users','<div class="ja-row"><h2>值班账号 · '+result.users.length+'</h2>'+btn('add','新建账号','ja-primary')+'</div>'+(success?'<p class="ja-ok">'+esc(success)+'</p>':'')+
          '<div class="ja-row ja-dual"><div><b>交叉复核 · '+(result.separate?'已开启':'未开启')+'</b><small>开启后，送审人不能复核自己的记录。</small></div>'+btn('policy',result.separate?'关闭交叉复核':'开启交叉复核','',result.separate?'off':'on')+'</div>'+result.users.map(u=>
          '<div class="ja-user">'+avatar(u.name)+'<div class="ja-searchable"><b>'+esc(u.name)+'</b><small>'+esc(roles[u.role])+'　<span class="'+(u.enabled?'ja-on':'ja-off')+'">'+(u.enabled?'已启用':'已停用')+'</span></small></div><div>'+(u.name===JA.user.name?'<small>当前账号</small>':btn('reset','重置密码','',u.name)+btn('toggle',u.enabled?'停用':'启用',u.enabled?'ja-red':'',u.name))+'</div></div>').join('')+msg);
        filterRows('.ja-user','筛选账号、岗位或状态');
      }catch(e){if(token===version)message(e)}
    }
    function manage(key,name,enabled){
      const add=key==='add',toggle=key==='toggle',action=add?'创建账号':toggle?(enabled?'启用账号':'停用账号'):'重置密码';
      const token=page('users','<form id="ja-form"><h2>'+action+(add?'':' · '+esc(name))+'</h2>'+
       (add?nameField+'<label>岗位权限<select name="role">'+['viewer','operator','reviewer','admin'].map(r=>'<option value="'+r+'">'+roles[r]+'</option>').join('')+'</select></label><small>请按岗位分配最少权限。管理员可管理账号、审计及备份。</small>':'')+
       (toggle?'<p>'+(enabled?'该账号将可以重新登录。':'停用后该账号将无法继续登录，已有业务记录仍会保留。')+'</p>':pair)+msg+'<div class="ja-controls">'+btn('users','取消')+submit('确认'+action)+'</div></form>');
      (body.querySelector('input')||body.querySelector('.ja-controls button')).focus({preventScroll:true});
      formHandler(body.querySelector('form'),async data=>{
        await api(add?'createUser':toggle?'setEnabled':'resetPassword',add?data:toggle?{name,enabled}:{name,password:data.password});
        if(token===version)await users(action+'成功')
      })
    }
    async function audit(){
      const token=page('audit','<p>正在校验日志…</p>'+msg);
      try{
        const d=await api('audit');if(token!==version)return;
        page('audit','<div class="ja-row"><h2>操作审计</h2>'+btn('check','重新校验')+'</div><p class="'+(d.valid?'ja-ok':'ja-msg')+'">'+(d.valid?'日志完整性校验通过':'校验未通过，请立即联系系统维护人员。')+'</p>'+
          '<div class="ja-row"><small><b>数据库备份</b><br>仅在本机保存。</small>'+btn('backup','创建备份','ja-primary')+'</div>'+msg+'<div class="ja-status" role="status"></div><h3>最近操作</h3>'+
          d.rows.map(x=>'<section class="ja-log"><div class="ja-searchable"><b>'+esc(x.action)+'</b><small>'+esc(x.at)+'　·　'+esc(x.actor)+'</small><span>'+esc(x.detail)+'</span></div></section>').join('')+(d.rows.length?'':'<p>暂时没有记录</p>'));
        filterRows('.ja-log','筛选最近 '+d.rows.length+' 条操作');
      }catch(e){if(token===version)message(e)}
    }
    modal.onclick=async e=>{
      const b=e.target.closest('[data-ja]');if(!b||b.disabled)return;
      const key=b.dataset.ja;
      if(key==='close')return modal.close();
      if(key==='logout')return signout();
      if(key==='profile')return profile();
      if(!admin)return;
      if(key==='users')return users();
      if(key==='policy'){
        const enabled=b.dataset.name==='on',label=enabled?'开启交叉复核':'关闭交叉复核';
        const here=page('users','<form id="ja-form"><h2>'+label+'</h2><p>'+(enabled?'需要两名在用的管理员或复核员。设置对历史记录、重新复核和后续处置同样生效。':'管理员或复核员将可以处理自己送审的记录。此次更改将记入审计日志。')+'</p><label>变更原因<input name="note" required maxlength="120" placeholder="请简要说明，勿填个人信息"></label>'+msg+'<div class="ja-controls">'+btn('users','取消')+submit('确认'+label)+'</div></form>');
        formHandler(body.querySelector('form'),async data=>{
          const v=await api('reviewPolicy',{enabled,note:data.note});JA.separate=v.separate;
          window.dispatchEvent(new CustomEvent('ja-review-policy'));
          if(version===here)await users(label+'成功');
        });
        return
      }
      if(key==='audit'||key==='check')return audit();
      if(['toggle','reset','add'].includes(key))return manage(key,b.dataset.name,b.textContent==='启用');
      if(key==='backup'){
        const token=version;b.disabled=true;b.textContent='备份中…';body.querySelector('.ja-msg').textContent='';body.querySelector('.ja-status').textContent='';
        try{
          const d=await api('backup');if(token===version)body.querySelector('.ja-status').textContent='已备份至 '+d.file;
        }catch(e){if(token===version)message(e)}
        finally{b.disabled=false;b.textContent='创建备份'}
      }
    };
    profile();modal.showModal()
  }
  const JA=window.JA={
    live:true,user:null,init,account,separate:false,
    list:async date=>{const v=await api('list',date?{date}:{});JA.separate=v.separate===true;return v.records},
    evidence:async id=>(await api('evidence',{id})).evidence,
    transition:async (id,version,target,note)=>(await api('transition',{id,version,target,note})).record,
    submit:async record=>(await api('submit',{record})).record,
    learn:(action,args={})=>api('learning',{action,args}),
    provider:(action,args={},options={})=>api('provider',{action,args},options),
    patrolList:()=>api('patrolList'),patrolRead:id=>api('patrolRead',{id}),patrolSave:data=>api('patrol',data),
    auditExport:label=>api('export',{label})
  };
})();
