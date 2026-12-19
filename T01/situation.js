/* All counts are from the current evaluation. Never infer a count from a
   filename or substitute a previous observation for a missing frame. */
((root)=>{
  'use strict';
  const clock=t=>(t>=86400?'次日 ':'')+[Math.floor(t/3600)%24,Math.floor(t/60)%60,t%60]
    .map(v=>String(v).padStart(2,'0')).join(':');
  function add(parent,name,text,cls){
    const el=document.createElement(name);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    parent.append(el);return el;
  }
  function jump(el,desk,i){
    el.type='button';
    el.onclick=()=>desk.querySelector('#strip [data-slide="'+i+'"]')?.click();
  }
  function evidence(panel,desk,frames,r){
    const c=r.continuity;
    const header=add(panel,'div',null,'st-line');
    add(header,'b','同点证据窗口');
    add(header,'span',c.complete?'11 张连续':'已采集 '+r.context.length+' / 11',c.complete?'':'st-warning');
    const row=add(panel,'div',null,'st-slots');
    for(let k=-5;k<=5;k++){
      const index=r.context[k+c.before],f=frames[index],mark=k===0?'现':k>0?'+'+k:k;
      const button=add(row,'button',f?mark:'·',k===0?'st-current':'');
      button.title=(k===0?'当前':k<0?'前 '+(-k)+' 张':'后 '+k+' 张')+' · '+(f?clock(f.t):'缺图');
      button.setAttribute('aria-label',button.title);
      jump(button,desk,index);button.disabled=!f||k===0;
    }
    add(panel,'p','每侧各取 5 张，相邻不超过 '+c.maxGap+' 秒。点选序号回看，空点为缺帧。');
  }
  function counts(panel,desk,n,r,health){
    const q=r.quality,o=r.outlook;
    const header=add(panel,'div',null,'st-line');
    if(q.density){
      add(header,'b','估算依据');
      add(header,'span','全图定位候选 '+q.total+' 个');
      if(q.remote)add(panel,'p','紫点 '+(q.total-q.remote)+' 个 · 青点 '+q.remote+' 个。青点只表示可能的远景头部位置，不能确认具体人数。');
      add(panel,'p','全图直接估算约 '+q.density.all.coarse+' 人，放大密集区域复算后约 '+q.density.all.refined+' 人。两次估计不相加。');
      add(panel,'p',q.reasons.join('、'),'st-warning');
      return
    }
    add(header,'b','全图 '+q.total+' 人');
    add(header,'span','区内 '+q.inside+'　区外 '+q.outside);
    const bar=add(panel,'div',null,'st-meter');
    add(bar,'i').style.width=(q.total?q.inside/q.total*100:0)+'%';
    bar.setAttribute('aria-hidden','true');
    const issues=[...new Set([...q.reasons,...(health?.reasons||[])])];
    const w=q.width||health?.width,h=q.height||health?.height;
    add(panel,'p',(w&&h?w+' × '+h+'　':'')+(issues.length?issues.join('、'):'按候选中心归区'),
      issues.length?'st-warning':'');
    if(q.reference&&q.degraded){
      const ref=q.reference;
      const b=add(panel,'button','查看 '+clock(ref.t)+' 参考图 · 区内 '+ref.inside+' 人，较该图'+
        (q.inside===ref.inside?'持平':(q.inside>ref.inside?'多 ':'少 ')+Math.abs(q.inside-ref.inside)+' 人'),'st-ref');
      jump(b,desk,ref.index);
    }
    if(!o)return;
    const forecast=add(panel,'div',null,'st-line st-forecast');
    add(forecast,'b','趋势 · '+o.reliability);
    add(forecast,'span',o.points+' 张 / '+o.span+' 秒');
    if(o.advisory){
      add(panel,'p','预计 '+clock(o.etaTime)+' 达'+o.label+'门槛（'+o.target+' 人）。仅作预警。','st-advice');
    }else if(o.remaining!=null){
      add(panel,'p','若人数持续达标，还需 '+o.remaining+' 秒。中断后重新计时。');
    }else if(o.target!==null&&o.reliability==='连续观测'){
      add(panel,'p','未来 10 分钟暂未预计达到'+o.label+'门槛（'+o.target+' 人）。');
    }else if(n===1&&r.level===3){
      add(panel,'p','当前已达最高密度等级。','st-warning');
    }
    if(!r.trend.length){
      if(!q.degraded)add(panel,'p',o.reason);
      return;
    }
    const details=add(panel,'details');
    add(details,'summary','查看每分钟推算 · 10 分钟后约 '+r.forecast+' 人');
    const row=add(details,'div',null,'st-grid');
    r.trend.forEach(([t,value],i)=>{
      const cell=add(row,'span',null,o.advisory&&o.etaTime===t?'st-advice':'');
      cell.title=clock(t);
      add(cell,'small','+'+(i+1)+' 分');add(cell,'b',String(value));
    });
    add(details,'p',o.reason+'。单位为人，预测不计入实测告警。');
  }
  function traffic(panel,desk,frames,r,cfg){
    const info=r.traffic,events=info.events;
    const header=add(panel,'div',null,'st-line');
    add(header,'b','车辆依据 · '+events.length+' 辆');
    const select=events.length>1?add(header,'select'):null;
    if(select){
      select.setAttribute('aria-label','切换车辆证据');
      events.forEach((e,i)=>add(select,'option',(i+1)+' · '+e.reasons.join(' / ')));
      select.onchange=()=>view(events[select.selectedIndex]);
    }
    const body=add(panel,'div');
    function view(e){
      body.replaceChildren();
      add(body,'p',e.kind+' · '+e.reasons.join(' / '),'st-advice');
      if(!e.before){
        add(body,'p','仅有区内位置。缺少可配对的前图，不能判断静止、驶入或速度。');
        return;
      }
      const row=add(body,'div',null,'st-pair');
      const boxes=[e.before,e.after,e.pedestrian].filter(Boolean);
      const left=Math.min(...boxes.map(b=>b.x-b.w/2)),right=Math.max(...boxes.map(b=>b.x+b.w/2));
      const top=Math.min(...boxes.map(b=>b.y-b.h/2)),bottom=Math.max(...boxes.map(b=>b.y+b.h/2));
      const x=Math.max(0,left-.08),y=Math.max(0,top-.08);
      const w=Math.min(1,right+.08)-x,h=Math.min(1,bottom+.08)-y;
      for(const [i,box,caption] of [[e.from,e.before,'前图'],[e.to,e.after,'当前']]){
        const f=frames[i],img=f.img;
        const b=add(row,'button');jump(b,desk,i);
        if(img?.width&&img.height){
          const cv=add(b,'canvas');cv.width=288;cv.height=156;
          const ctx=cv.getContext('2d'),scale=Math.min(cv.width/(w*img.width),cv.height/(h*img.height));
          const dw=img.width*scale,dh=img.height*scale;
          ctx.translate((cv.width-w*dw)/2,(cv.height-h*dh)/2);
          ctx.beginPath();ctx.rect(0,0,w*dw,h*dh);ctx.clip();
          ctx.drawImage(img,-x*dw,-y*dh,dw,dh);
          const outline=(v,color,zone=false)=>{
            if(!v)return;
            ctx.strokeStyle=color;ctx.lineWidth=3;
            ctx.setLineDash(zone?[7,5]:[]);
            ctx.strokeRect((v.x-x-(zone?0:v.w/2))*dw,(v.y-y-(zone?0:v.h/2))*dh,v.w*dw,v.h*dh);
          };
          if(e.occupied||e.entered)outline(cfg.zone,'#ffba3a',true);
          if(e.walkEntered)outline(cfg.walk,'#ec99ff',true);
          outline(box,'#2df6e5');
          if(i===e.to)outline(e.pedestrian,'#fff');
        }
        add(b,'span',caption+' '+clock(f.t));
      }
      add(body,'p','间隔 '+e.seconds+' 秒，中心位移约为画宽的 '+e.displacement.toFixed(1)+'%，折合 '+e.perSecond.toFixed(1)+'% 画宽/秒。');
      add(body,'p',(e.entered||e.walkEntered?'目标中心由区外移至区内。':e.occupied?'未观察到进入禁行区的跨界过程。':'')+
        (e.rapid?'白框行人在移动路径附近，筛查门槛为 '+cfg.speed+'% 画宽/秒。':'')+'点图回看原帧。');
    }
    view(events[0]);
  }
  root.showSituation=function(desk,n,frames,idx,r,cfg,health){
    const anchor=desk.querySelector('.stage>.stackj:nth-child(2) .barline');
    if(!anchor||(!r.quality&&!r.continuity&&!r.traffic?.events?.length))return;
    desk.querySelector('.st-panel')?.remove();
    const panel=document.createElement('section');panel.className='st-panel';
    panel.setAttribute('aria-label',r.continuity?'前后帧连续性':r.traffic?'车辆提示依据':'计数与趋势依据');
    if(r.traffic)traffic(panel,desk,frames,r,cfg);
    else if(r.continuity)evidence(panel,desk,frames,r);
    else counts(panel,desk,n,r,health?.[idx]);
    anchor.before(panel);
  };
})(window);
