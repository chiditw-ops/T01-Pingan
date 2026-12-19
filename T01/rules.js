/* Local rule evaluation. Capture quality affects the support for a trend,
   never the number of detections in a photograph. */
((root) => {
  'use strict';
  const defaults = {zone:{x:0,y:0,w:1,h:1}, area:100, cuts:[.08,.14,.2], speed:5,
    hold:10, jump:6, stay:60, min:10, allow:false, whitelist:false, from:'08:00', to:'18:00',
    active:false, threshold:.55};
  const num = v => (typeof v==='number' || (typeof v==='string' && v.trim()!=='')) && Number.isFinite(+v);
  const timeValue = v => num(v) && +v>=0 && +v<86400;
  const clock = s => {
    if(typeof s!=='string'||!/^([01]?\d|2[0-3]):[0-5]\d$/.test(s))return NaN;
    const [h,m]=s.split(':').map(Number);
    return 60*h+m;
  };
  const atTime = (t,a,b) => {
    const x=Math.floor(t/60), lo=clock(a), hi=clock(b);
    if(!num(lo)||!num(hi))return false;
    return lo<=hi ? lo<=x && x<=hi : lo<=x || x<=hi;
  };
  const people = b => ['行人','倒地','坐蹲','全脸面具'].includes(b.kind);
  const vehicles = b => ['机动车','非机动车'].includes(b.kind);
  const valid = b => b && ['x','y'].every(k=>num(b[k])&&b[k]>=0&&b[k]<=1)
    && ['w','h'].every(k=>b[k]===undefined||(num(b[k])&&b[k]>0&&b[k]<=1));
  const scoreOK = b => num(b.confidence) && b.confidence>=0 && b.confidence<=1;
  const confidence = x => scoreOK(x) ? +x.confidence : 0;
  const hasEvidence = b => b.confidence===undefined || confidence(b)>0;
  const within = (b,z) => b.x>=+z.x-1e-10 && b.x<=+z.x + +z.w+1e-10 &&
    b.y>=+z.y-1e-10 && b.y<=+z.y + +z.h+1e-10;
  const validRegion = z => z && ['x','y','w','h'].every(k=>num(z[k])) &&
    +z.x>=0 && +z.y>=0 && +z.w>0 && +z.h>0 && +z.x + +z.w<=1.000001 && +z.y + +z.h<=1.000001;
  // When two explicit classes describe almost the same box, defer to a normal
  // action/object with stronger evidence. Do not classify by free-form text.
  function contradicted(b,controls){
    return controls.some(a=>{
      if(confidence(a)<=confidence(b))return false;
      const dx=Math.min(a.w,b.w,(+a.w + +b.w)/2-Math.abs(a.x-b.x));
      const dy=Math.min(a.h,b.h,(+a.h + +b.h)/2-Math.abs(a.y-b.y));
      return dx>0 && dy>0 && dx*dy/(a.w*a.h+b.w*b.h-dx*dy)>=.55;
    });
  }
  const median = vals => {
    vals.sort((a,b)=>a-b);const j=Math.floor(vals.length/2);
    return vals.length%2 ? vals[j] : (vals[j]+vals[j-1])/2;
  };
  function inspectCount(f,original,inside){
    const candidates=f.boxes.filter(people), inZone=candidates.filter(inside);
    const q=original.captureQuality||original.img||{};
    const width=+q.width||0,height=+q.height||0,short=Math.min(width,height);
    const flags=new Set(Array.isArray(q.flags)?q.flags:[]);
    if(short>0&&short<320)flags.add('短边不足 320 像素');
    if(f.breakReason)flags.add(f.breakReason);
    if(original.binding==='name')flags.add('候选仅按文件名关联');
    const blocked=!!flags.size;
    if(short>=320&&short<480&&candidates.length>=10)flags.add('多人画面短边不足 480 像素');
    const h=Math.min(+original.img?.height||Infinity,height||Infinity);
    // A PET point has a suppression footprint, not a measured head height.
      const small=inZone.filter(b=>b.method!=='PET'&&b.h*h<24).length;
    if(small>=3&&small>=inZone.length*.3)flags.add(small+' 个区内目标高度不足 24 像素');
    return {total:candidates.length,inside:inZone.length,outside:candidates.length-inZone.length,
      width,height,small,short,blocked,degraded:!!flags.size,reasons:[...flags],reference:null};
  }
  // Median pair slopes damp a single missed detection. Use a contiguous
  // suffix only. Avoid turning gaps or a scale switch into a trend.
  function predict(r,past,maxGap,target,label,disabled=''){
    const end=past.at(-1),t=end.t, w=[];
    let stop=disabled,caution=false;
    if(!disabled)for(let j=past.length-1;j>=0&&w.length<60;j--){
      const f=past[j];
      if(t-f.t>600)break;
      if(w.length&&w[0][0]-f.t>maxGap){stop='相邻图片间隔超过 '+maxGap+' 秒';break}
      if(f.quality.blocked){stop=f.quality.reasons.join('、');break}
      if(f.quality.degraded)caution=true;
      w.unshift([f.t,f.quality.inside]);
    }
    const span=w.length?t-w[0][0]:0;
    const o=r.outlook={minutes:10,points:w.length,span,reliability:'暂不外推',reason:stop,
      target,label,etaSeconds:null,etaTime:null,advisory:false};
    if(w.length<2||span<10){
      if(!stop)o.reason='需至少两张同点图片，跨度不少于 10 秒';
      return;
    }
    const slopes=[];
    for(let i=0;i<w.length;i++)for(let j=0;j<i;j++) {
      const dt=w[i][0]-w[j][0];
      if(dt>=10)slopes.push((w[i][1]-w[j][1])/dt);
    }
    const slope=median(slopes),last=w.at(-1)[1];
    const base=w.length>=5 ? median(w.map(([s,v])=>v+(t-s)*slope)) : last;
    const err=median(w.map(([s,v])=>Math.abs(v-base-(s-t)*slope)));
    const noisy=Math.max(err,Math.abs(last-base))>Math.max(2,.2*last);
    if(noisy){
      o.reason='人数偏离近期趋势，等待后续图片确认';
      return;
    }
    r.trend=Array.from({length:10},(_,i)=>[t+60*(i+1),Math.max(0,Math.round(base+slope*(i+1)*60))]);
    r.forecast=r.trend.at(-1)[1];
    const supported=w.length>=4&&span>=60&&!caution;
    o.reliability=caution?'画质受限':supported?'连续观测':'样本有限';
    o.reason=caution?'区内多为小目标或画面分辨率偏低，仅显示粗略趋势':
      supported?'按相邻时刻及跨时刻人数变化的中位斜率外推':'少于 4 张或不足 60 秒，仅显示粗略趋势';
    if(supported&&target!==null&&last<target&&slope>0){
      // Minute-resolution crossing, rounded up to the next forecast point.
      const hit=r.trend.find(([s,v])=>v>=target);
      if(hit){
        o.etaTime=hit[0];o.etaSeconds=hit[0]-t;o.advisory=true;
      }
    }
  }
  // Width-normalized distance from a pedestrian to the observed motion segment.
  function nearPath(a,b,p,ratio){
    const dx=b.x-a.x,dy=(b.y-a.y)*ratio,x=p.x-a.x,y=(p.y-a.y)*ratio;
    const u=Math.min(1,Math.max(0,(dx*x+dy*y)/(dx*dx+dy*dy||1)));
    return Math.hypot(x-u*dx,y-u*dy)<=.18+Math.min(.12,(+b.w||0)/2);
  }
  // Greedy, one-to-one correspondence between adjacent images from one viewpoint.
  // Reject long gaps and large jumps. Unmatched boxes do not prove a crossing.
  function pairs(prev,now,accept,offset) {
    const edges=[], used=new Set(), match=new Map();
    for (const a of prev) for (const b of now) {
      if (a.kind!==b.kind) continue;
      if(['w','h'].some(k=>a[k]&&b[k]&&Math.max(a[k],b[k])>2.5*Math.min(a[k],b[k])))continue;
      const d=offset(a,b);
      if (accept(d,a,b)) edges.push({a,b,d});
    }
    for (const {a,b} of edges.sort((p,q)=>p.d-q.d)) {
      if (used.has(a)||match.has(b)) continue;
      match.set(b,a); used.add(a);
    }
    return match;
  }
  // Coarse vehicle-panel colours only. Sample below the handlebars,
  // cache while images live, and never persist or export pixel descriptors.
  const trafficPanels=new WeakMap();
  function vehiclePanel(img,b){
    if(!img||!root.document||!(img.width>0&&img.height>0&&b.w>0&&b.h>0))return null;
    let cache=trafficPanels.get(img);
    if(!cache)trafficPanels.set(img,cache=new WeakMap());
    const key=[b.x,b.y,b.w,b.h].join('/');
    if(cache.get(b)?.key===key)return cache.get(b).panel;
    const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
    if(w*b.w<16||h*b.h<22)return null;
    const c=root.document.createElement('canvas');c.width=8;c.height=6;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    if(!ctx)return null;
    try{
      ctx.drawImage(img,(b.x-.34*b.w)*w,(b.y-.02*b.h)*h,.68*b.w*w,.4*b.h*h,0,0,8,6);
      const data=ctx.getImageData(0,0,8,6).data,panel=[];
      for(let i=0;i<data.length;i+=4){
        if(data[i+3]<240)return null;
        const r=data[i],g=data[i+1],blue=data[i+2];
        panel.push((r+2*g+blue)/4,r-g,blue-g);
      }
      cache.set(b,{key,panel});return panel;
    }catch{return null}
  }
  function trafficLinks(prev,next,im1,im2,offset,gap){
    const edges=[],left=new Map(),right=new Map(),out=new Map();
    const dense=Math.max(prev.length,next.length)>=4;
    const type=b=>b.label||(['摩托车','公交车','货车','自行车','轿车'].includes(b.tag)?b.tag:'');
    const add=(m,k,e)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(e)};
    for(const a of prev)for(const b of next){
      if(a.kind!==b.kind||type(a)&&type(b)&&type(a)!==type(b))continue;
      const d=offset(a,b);
      if(d>Math.min(.4,.3*gap)+1e-10)continue;
      let cost=d;
      if(a.w&&a.h&&b.w&&b.h){
        const size=Math.max(Math.abs(Math.log(a.w/b.w)),Math.abs(Math.log(a.h/b.h)));
        if(size>Math.log(dense?1.48:2.1))continue;
        const motion=Math.hypot((a.x-b.x)/Math.min(a.w,b.w),(a.y-b.y)/Math.min(a.h,b.h));
        if(dense&&motion>.85)continue;
        const x=vehiclePanel(im1,a),y=vehiclePanel(im2,b);
        if(x&&y){
          const diff=x.reduce((s,c,i)=>s+Math.abs(c-y[i]),0)/48;
          // In a dense queue proximity is expected by chance; require
          // actual bodywork evidence too, especially at clipped borders.
          if(diff>(dense?43:78))continue;
          cost=.52*diff/64+.28*Math.min(1,motion)+.20*size;
          if(dense&&cost>.43)continue;
        }else{
          if(dense&&(type(a)||type(b)))continue;
          cost=d+.1*size;
        }
      }else if(dense&&(type(a)||type(b)))continue;
      const e={a,b,cost};edges.push(e);add(left,a,e);add(right,b,e);
    }
    const clear=(list,e)=>list.length===1||list[0]===e&&list[1].cost-e.cost>(dense?.075:.025);
    for(const list of [...left.values(),...right.values()])list.sort((a,b)=>a.cost-b.cost);
    for(const e of edges)if(clear(left.get(e.a),e)&&clear(right.get(e.b),e))out.set(e.b,e.a);
    return out;
  }
  function evaluateJA(n,frames,index,cfg={}) {
    const r={alert:false,title:'尚无图片',detail:'请先导入同一日期的合规图片。',metrics:[],
      hits:[],level:0,timeseries:[],forecast:null,trend:[],context:[]};
    if (!Array.isArray(frames)||!num(index)||!frames[+index]) return r;
    index=+index;n=+n;
    const c={...defaults,...cfg};
    for (const k in defaults) if (typeof defaults[k]==='number') {
      c[k]=num(c[k]) && c[k]>=0 ? +c[k] : defaults[k];
    }
    const z=c.zone;
    if([1,2,5].includes(n)&&!validRegion(z))return {...r,title:'区域无效',detail:'请在图片内重新划定有效区域。'};
    const inside = b => within(b,z);
    const frame=frames[index];
    const ratio=frame.img?.height>0&&frame.img.width>0?frame.img.height/frame.img.width:.5625;
    const offset=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*ratio);
    const same=frames.flatMap((f,i)=>!f||!timeValue(f.t)||f.cam!==frame.cam||(f.date??f.day)!==(frame.date??frame.day)?[]:
      [{t:Math.trunc(f.t),i,boxes:Array.isArray(f.boxes)?f.boxes.filter(b=>valid(b)&&hasEvidence(b)):[]}])
      .sort((a,b)=>a.t-b.t || a.i-b.i);
    const pos=same.findIndex(f=>f.i===index);
    if(pos<0) return {...r,title:'缺少图片时间',detail:'请补全同一点位的图片时间。'};
    const cur=same[pos], {boxes,t}=cur;
    // Keep the earliest occurrence of a byte-identical photograph. Later
    // copies cannot establish duration, movement, or an independent view.
    const seen=new Set();
    for(const f of same){
      const raw=frames[f.i];
      f.breakReason=raw.inferred?'时间为推算值':
        raw.hash&&seen.has(raw.hash)?'同点重复图':
        raw.origin==='blank'&&!raw.edited?'尚未初筛':'';
      if(raw.hash)seen.add(raw.hash);
    }
    if([1,2,3,4,5,8].includes(n)&&root.compareSequenceView){
      for(let j=1;j<same.length;j++){
        const p=same[j-1],v=same[j];
        if(v.t-p.t>([1,5].includes(n)?60:5)){
          if(n===1||n===5)v.cut='采集间隔超过 60 秒';
          continue
        }
        v.cut=root.compareSequenceView(frames[p.i],frames[v.i]);
        if(n===5){
          const method=f=>f.edited?'edited':f.countMode||f.origin||'';
          if(method(frames[p.i])!==method(frames[v.i]))v.cut='计数来源变化';
        }
      }
    }
    // Multiple images carrying the same timestamp cannot extend duration.
    let past=same.slice(0,pos+1).filter((f,j)=>j===pos || f.t<same[j+1].t);
    // A new viewpoint changes the physical meaning of image coordinates.
    // A density field is an aggregate and cannot be matched to individual heads.
    if([1,2,5].includes(n)){
      let first=0;
      for(let j=1;j<past.length;j++){
        const a=past[j-1],b=past[j];
        if((n===1||n===5)&&(frames[a.i].density||frames[b.i].density))b.cut='远景密集，无法逐人追踪';
        if(b.cut)first=j;
      }
      if(first)past=past.slice(first);
      r.sequenceCut=cur.cut||'';
    }
    const by=k=>boxes.filter(b=>b.kind===k);
    const ids=arr=>arr.map(b=>frame.boxes.indexOf(b));
    const out=(title,detail,metrics,hits=[],alert=hits.length>0)=>({
      ...r,title,detail,metrics,hits:ids(hits),alert:!!alert});
    if(n===1 || n===5) {
      const zonePeople = boxes.filter(people).filter(inside);
      const m=zonePeople.length;
      let ref=null;
      for(const f of past){
        const q=f.quality=inspectCount(f,frames[f.i],inside);
        if(ref&&f.t-ref.t<=600){
          const prev=ref.quality;
          if(q.short&&prev.short&&q.short<.8*prev.short){
            q.blocked=q.degraded=true;
            q.reasons.push('短边较同点参考图减少 '+Math.round((1-q.short/prev.short)*100)+'%');
          }
          q.reference={index:ref.i,t:ref.t,total:prev.total,inside:prev.inside,short:prev.short};
        }
        if(!q.blocked)ref=f;
      }
      const q=r.quality=cur.quality;
      const dm=root.densityFor?.(frame,z);
      if(dm){
        const label=root.densityText,zone=dm.zone;
        q.density=dm;q.degraded=true;q.blocked=true;
        q.reasons.push('远景重叠，暂停进出、突增和停留判断');
        r.timeseries=[];
        r.outlook={minutes:10,points:0,span:0,reliability:'暂停外推',reason:'密度估算不能用于逐人追踪',target:null,etaSeconds:null,advisory:false};
        q.remote=boxes.filter(o=>people(o)&&o.method==='PET').length;
        const legend=q.remote?'紫点为常规定位，青点为远景候选 '+q.remote+' 个，均可能漏检或误报。':'圆点为逐个定位的候选。';
        const detail='全图估计 '+label(dm.all)+' 人。两次估计可能都偏离实际人数。'+legend+'候选数与估计值不相加。';
        const metrics=[['区内估计',label(zone),'人'],['全图估计',label(dm.all),'人']];
        if(n===1){
          const cuts=Array.isArray(c.cuts)?c.cuts.map(Number):[];
          const ok=cuts.length===3&&cuts.every((v,i)=>num(v)&&v>0&&(!i||v>cuts[i-1]))&&c.area>0&&(cfg.area===undefined||num(cfg.area)&&cfg.area>0);
          const levels=v=>ok?cuts.filter(k=>v/c.area+Number.EPSILON*k>=k).length:0;
          const lower=levels(zone.low),upper=levels(zone.high);
          const title=!ok?'请检查阈值':lower!==upper?'密集画面 · 等级待核实':lower===0?'密集远景 · 需核查':['','黄色 · 估算','橙色 · 估算','红色 · 估算'][lower];
          r.level=ok&&lower===upper?lower:null;
          metrics.push(['区内定位候选',m,'个'],['全图定位候选',q.total,'个']);
          const per=v=>+(v/c.area).toFixed(3);
          return out(title,detail+(ok?' 统计区按 '+c.area+' ㎡ 估算为 '+per(zone.low)+'–'+per(zone.high)+' 人/㎡。':' 请设置有效面积与阈值。'),metrics,zonePeople,ok&&upper>0);
        }
        const exempt=c.allow===true?'区域白名单':c.whitelist===true&&atTime(t,c.from,c.to)?'活动时段豁免':'';
        r.gather={cut:'密集远景',blocked:true};
        metrics.push(['持续达标','—','秒'],['围聚门槛',c.min,'人']);
        return out(exempt||'密集远景 · 需核查',(exempt?'按白名单暂停提示。':'')+detail+' 不能据此认定人员持续聚集。',metrics,[],false);
      }
      const caveat=q.degraded?' '+q.reasons.join('、')+'。保留本帧计数，不能据此排除风险。':'';
      const series=r.timeseries=past.map(f=>[f.t,f.quality.inside]);
      if(n===1) {
        const cuts=Array.isArray(c.cuts) ? c.cuts.map(Number) : [];
        const ok=cuts.length===3 && cuts.every((v,i)=>num(v) && v>0 && (!i||v>cuts[i-1])) && c.area>0 && (cfg?.area===undefined||num(cfg.area)&&cfg.area>0);
        const density=c.area>0 ? m/c.area : 0;
        const level=r.level=ok ? cuts.filter(cut=>density+Number.EPSILON*cut>=cut).length : 0;
        let arrivals=0, departures=0, observed=false;
        for(let i=1;i<past.length;i++){
          const a=past[i-1], b=past[i];
          if(b.t-a.t>60||a.breakReason||b.breakReason) continue;
          observed=true;
          for (const [now,prev] of pairs(a.boxes.filter(people),b.boxes.filter(people),d=>d<=.22,offset)){
            if(offset(now,prev)<.004)continue;
            // Distant HOG detections with conflicting chromatic tops are
            // weak evidence of a crossing. Never infer motion from an unmatched box.
            const crossingTone=o=>/^HOG/.test(o.method||'')&&/^([红橙黄绿青蓝紫粉棕])色上衣$/.exec(o.tag||'')?.[1];
            const ca=crossingTone(prev),cb=crossingTone(now);
            if(ca&&cb&&ca!==cb&&offset(now,prev)>.35*Math.min(now.h,prev.h)*ratio)continue;
            if(inside(now)&&!inside(prev)) arrivals++;
            if(!inside(now)&&inside(prev)) departures++;
          }
        }
        const next=ok&&level<3?Math.ceil(cuts[level]*c.area*(1-Number.EPSILON)):null;
        predict(r,past,60,next,['黄色','橙色','红色','最高档'][level],ok?'':'密度阈值无效');
        const metrics=[['区内人数',m,'人'],['当前密度',c.area>0?+density.toFixed(3):'—','人/㎡'],
          ['累计进入',observed?arrivals:'—','人'],['累计离开',observed?departures:'—','人']];
        const trend=r.forecast===null ? '暂不外推。'+(q.degraded?'':r.outlook.reason+'。') :
          '10 分钟后粗估 '+r.forecast+' 人。'+(r.outlook.advisory?'预计 '+r.outlook.etaSeconds/60+' 分钟后达'+r.outlook.label+'门槛。':'');
        return out(ok?['蓝色 · 低密度','黄色 · 留意客流','橙色 · 较高密度','红色 · 高密度'][level]:'请检查阈值',
          ok ? '按目标中心计数，区域面积 '+c.area+' ㎡。'+trend+caveat : '面积须大于零，三个密度阈值须为递增正数。',
          metrics,zonePeople,level>0);
      }
      const protectedTime=s=>c.whitelist===true&&atTime(s,c.from,c.to);
      // Keep the chart complete, but start alert evidence anew when a
      // scheduled exemption ends. Otherwise a queue can fire a delayed alarm.
      let begin=series.length-1;
      while(begin>0&&!past[begin].cut&&!protectedTime(series[begin-1][0])&&!past[begin].breakReason&&!past[begin-1].breakReason)begin--;
      // A low-quality trough followed by a clear frame must not create a
      // false surge. Leave the actual counts visible in the exported curve.
      const recent=past.slice(begin).filter(f=>t-f.t<=60);
      const good=recent.filter(f=>!f.quality.blocked);
      const jump=Math.max(1,c.jump);
      // A single bad trough inside a stable sequence must not manufacture a surge.
      const stable=good.filter((f,j)=>{
        if(!j||j===good.length-1)return true;
        const prev=good[j-1],next=good[j+1];
        if(next.t-prev.t>30)return true;
        const low=Math.min(prev.quality.inside,next.quality.inside);
        return low-f.quality.inside<jump;
      });
      // A single low count is a poor reference for a dense, fluctuating crowd.
      // Keep the original two-frame response to abrupt changes. For longer
      // runs take the lowest adjacent mean, excluding the current observation.
      const observations=stable.filter(f=>f.t<t);
      let min60=Math.min(m,...stable.map(f=>f.quality.inside));
      if(frame.countMode==='series'&&observations.length>=2&&m-min60>=jump){
        const means=[];
        for(let j=1;j<observations.length;j++){
          const a=observations[j-1],b=observations[j];
          if(b.t-a.t>30)continue;
          const lo=a.quality.inside,hi=b.quality.inside;
          means.push(hi-lo>=jump&&m-lo>=jump?lo:Math.ceil((lo+hi)/2));
        }
        if(means.length)min60=Math.min(m,...means);
      }
      const ignored=recent.some(f=>f.quality.inside<min60);
      const history=stable.filter(f=>f.t<t);
      const previous=history.at(-1);
      const highNoise=!!previous&&q.small>=3&&q.small>=.3*m&&m>=40;
      const jitter=highNoise&&m-min60>=jump&&m-min60<.08*m&&
        (previous.quality.inside-min60<jump||t-previous.t>30);
      r.gather={baseline:min60,ignored,jitter,cut:cur.cut||'',blocked:q.blocked};
      let start=t;
      for(let i=series.length-1;i>=begin;i--){
        const [s,v]=series[i];
        if(v<Math.max(1,c.min) || start-s>30 || past[i].quality.blocked) break;
        start=s;
      }
      const span=t-start;
      const surge=!q.blocked&&!jitter&&m-min60>=jump;
      const dwell=span>=Math.max(1,c.stay);
      const exempt=c.allow===true?'区域白名单':protectedTime(t)?'活动时段豁免':'';
      const threshold=Math.ceil(Math.max(1,c.min));
      predict(r,past.slice(begin),30,m<threshold?threshold:null,'围聚人数',exempt);
      r.outlook.remaining=!exempt&&m>=threshold&&!q.blocked&&!dwell?Math.ceil(Math.max(1,c.stay)-span):null;
      const outlook=r.outlook.advisory?'预计 '+r.outlook.etaSeconds/60+' 分钟后达到人数门槛，仍需连续计时。':'';
      const trigger=[surge?'人数突增':'',dwell?'持续围聚':''].filter(Boolean).join('、');
      const metrics=[['区内人数',m,'人'],['60 秒增量',m-min60,'人'],['连续达标',span,'秒'],['围聚门槛',c.min,'人']];
      const pending=cur.cut?'视角变化 · 重新计时':q.blocked?'画质或时序不足':jitter?'小目标波动 · 待续图':'';
      return out(exempt || trigger || pending || (m>=threshold?'人数达标 · 持续时间不足':'未达聚集阈值'),exempt?'按白名单暂停提示，保留人数曲线。':
        '近 60 秒较有效低点增加 '+(m-min60)+' 人。区内至少 '+c.min+' 人已持续 '+span+' 秒，间隔超过 30 秒重新计时。'+
          (cur.cut?cur.cut+'，重新建立人数基线。':'')+
          (ignored?'已排除低质量或孤立的异常低点。':'')+
          (jitter?'密集小目标波动低于 8%，需下一张确认，请核对原图。':'')+outlook+caveat,
        metrics,!exempt&&trigger?zonePeople:[]);
    }
    if(n===2){
      const prev=past.at(-2), dt=prev?t-prev.t:0;
      const cars=boxes.filter(vehicles), peds=boxes.filter(people), inZone=cars.filter(inside);
      let links=new Map(), entering=0, totalEntered=0, max=0;
      for(let i=1; i<past.length; i++){
        const a=past[i-1],b=past[i],gap=b.t-a.t;
        if(gap>5||a.breakReason||b.breakReason) continue;
        const pair=trafficLinks(a.boxes.filter(vehicles),b.boxes.filter(vehicles),frames[a.i].img,frames[b.i].img,offset,gap);
        const count=[...pair].filter(([end,start])=>inside(end)&&!inside(start)&&offset(start,end)>=.004).length;
        totalEntered+=count;
        if(b===cur) {links=pair;entering=count}
      }

      const fast=[],nearby=new Map();
      for(const [b,a] of links) {
        if(b.kind!=='非机动车') continue;
        const speed=Math.hypot(a.x-b.x,(a.y-b.y)*ratio)*100/dt;
        const near=peds.find(p=>nearPath(a,b,p,ratio));
        if(near&&speed+1e-10>=Math.max(.1,c.speed)){fast.push(b);nearby.set(b,near);max=Math.max(max,speed);}
      }
      const walk=validRegion(c.walk)?c.walk:null,street=walk?cars.filter(b=>within(b,walk)):[];
      const crossed=street.filter(b=>{const a=links.get(b);return a&&!within(a,walk)&&offset(a,b)>=.004});
      r.traffic={entered:entering,totalEntered,walkEntered:crossed.length,fast:fast.length,paired:links.size};
      const hits=Array.from(new Set([...inZone,...fast,...crossed]));
      // Keep geometry and frame indices only. A box inside the zone is
      // insufficient to establish the direction of travel or a crossing.
      const rect=b=>b?{x:+b.x,y:+b.y,w:+b.w||.04,h:+b.h||.04}:null;
      const events=r.traffic.events=hits.map(b=>{
        const a=links.get(b),entered=!!a&&inside(b)&&!inside(a)&&offset(a,b)>=.004;
        const occupied=inside(b)&&!entered,walkEntered=crossed.includes(b),rapid=nearby.has(b);
        const reasons=[entered?'驶入禁行区':occupied?'禁行区内占用':'',walkEntered?'驶入步行区':'',rapid?'近人快速穿行':''].filter(Boolean);
        return {kind:b.kind,reasons,occupied,entered,walkEntered,rapid,from:a?prev.i:null,to:index,
          before:rect(a),after:rect(b),pedestrian:rect(nearby.get(b)),seconds:a?dt:null,
          displacement:a?offset(a,b)*100:null,perSecond:a?offset(a,b)*100/dt:null};
      }).sort((a,b)=>Number(b.rapid||b.entered||b.walkEntered)-Number(a.rapid||a.entered||a.walkEntered));
      r.traffic.occupied=events.filter(e=>e.occupied).length;
      let title=[entering?'车辆进入禁行区':inZone.length?'禁行区内有车辆':crossed.length?'驶入步行区':'',fast.length?'近人快速穿行':''].filter(Boolean).join(' · ');
      const speedText=fast.length?'近人非机动车位移约 '+max.toFixed(1)+'% 画宽/秒，需复核。':
        links.size?'位移按相邻图片估算，不代表实际车速。':'缺少可配对的相邻图片，无法判断车速或驶入。';
      const flow=cur.cut?cur.cut+'，已重置车辆轨迹。':links.size?'禁行区本次驶入 '+entering+' 辆，累计约 '+totalEntered+' 辆次。':totalEntered?'已观察到禁行区累计驶入约 '+totalEntered+' 辆次。':'';
      return out(title||'未触发通行提示',flow+(walk?'步行区内 '+street.length+' 辆'+(links.size?'，新增驶入 '+crossed.length+' 辆':'')+'。':'')+speedText,
        [['机动车',by('机动车').length,'辆'],['非机动车',by('非机动车').length,'辆'],['行人',peds.length,'人'],['区内车辆',inZone.length,'辆']],hits);
    }
    if(n===3 || n===8){
      const isFall=n===3, kind=isFall?'倒地':'全脸面具';
      const inWindow=s=>isFall || atTime(s,c.from,c.to);
      if(!isFall && (c.active!==true || !inWindow(t))){
        return out(c.active===true?'不在启用时段':'提示已关闭',c.active===true?'请核对图片时间和启用时段。':'需值班人员手动开启并限定时段。',
          [['全脸遮挡','—','处'],['连续停留','—','秒'],['超大包裹','—','件'],['停留门槛',c.hold,'秒']]);
      }
      // Restrict both local motion and divergence from the current location.
      const candidates=list=>{
        const normal=isFall?list.filter(b=>b.kind==='坐蹲'):[];
        return list.filter(b=>b.kind===kind&&!contradicted(b,normal));
      };
      const targets=candidates(boxes), tracks=targets.map(b=>({box:b,last:b,age:0,live:true}));
      let last=t,stop=cur.breakReason;
      for(let i=past.length-2;i>=0 && tracks.some(a=>a.live);i--){
        const f=past[i];
        if(!stop)stop=past[i+1].cut||f.breakReason||(last-f.t>5?'相邻时间相差 '+(last-f.t)+' 秒':!inWindow(f.t)?'上张在启用时段外':'');
        if(stop) break;
        const links=pairs(candidates(f.boxes),tracks.filter(a=>a.live).map(a=>a.last),
          (d,a,b)=>d<=Math.max(.035,Math.min(.1,(+a.w + +b.w)*.35||.05)) &&
            Math.abs(a.y-b.y)<=Math.max(.035,Math.min(.14,(+a.h + +b.h)*.4||.08)),offset);
        for(const a of tracks) if(a.live){
          const b=links.get(a.last);
          if(!b || offset(a.box,b)>.12) a.live=false;
          else {a.age=t-f.t;a.last=b}
        }
        last=f.t;
      }
      const elapsed=Math.max(0,...tracks.map(a=>a.age));
      const held=tracks.filter(a=>isFall?a.age>Math.max(1,c.hold):a.age>=Math.max(1,c.hold)).map(a=>a.box);
      const other=by(isFall?'坐蹲':'超大包裹');
      const metrics=[[isFall?'倒地候选':'全脸遮挡',targets.length,'处'],[isFall?'持续时间':'连续停留',elapsed,'秒'],
        [isFall?'坐蹲排除':'超大包裹',other.length,isFall?'处':'件'],[isFall?'提示门槛':'停留门槛',c.hold,'秒']];
      const reason=[held.length?(isFall?'疑似持续倒地':'持续全脸遮挡'):'',!isFall&&other.length?'超大包裹':''].filter(Boolean);
      const reset=isFall&&!targets.length&&boxes.some(b=>b.motionReset);
      if(isFall&&!targets.length&&['疑似担架转运','搬运或多人遮挡'].includes(frame.actionScene)){
        return out(frame.actionScene,'多人遮挡或转运中，卧姿位置无法独立确认。未计入原地持续倒地时长，请结合前后图核查。',metrics,[],false);
      }
      const title=reason.join(' · ') || (targets.length?'持续时间不足':reset?'计时暂停 · 需连续原图':'未触发提示');
      const detail=targets.length?'同一区域最长持续 '+elapsed+' 秒，间隔超过 5 秒重新计时。':
        reset?'画面重复或位置明显变化，未累计这段时间。请补充同一视角的连续图片。':isFall?'坐下、下蹲等日常动作不计入倒地时长。':'仅判断持续全脸遮挡及超大包裹，不分析服饰风格。';
      return out(title,detail+(targets.length&&stop?' 计时中断原因为'+stop+'。':''),metrics,isFall?held:held.concat(other));
    }
    if(n===4){
      const acts=by('拥抱表演'), contacts=by('冲突').filter(b=>!contradicted(b,acts)),clashes=contacts.filter(b=>b.subdued!==true);
      const maxGap=5,reasons=[];
      // Preserve only the run containing the event. A distant picture
      // cannot fill a missing slot even if its point and day match.
      function side(step){
        const result=[],name=step<0?'前序':'后续';
        let last=t,reason=cur.breakReason;
        for(let j=pos+step;!reason&&j>=0&&j<same.length&&result.length<5;j+=step){
          const f=same[j],gap=Math.abs(last-f.t);
          reason=(step>0?f.cut:same[j+1].cut)||f.breakReason||(!gap?'时刻重复':gap>maxGap?'间隔 '+gap+' 秒':'');
          if(reason)break;
          result.push(f);last=f.t;
        }
        if(result.length<5)reasons.push(name+'缺 '+(5-result.length)+' 张（'+(reason||'序列已到边界')+'）');
        return result;
      }
      const before=side(-1).reverse(),after=side(1);
      r.context=[...before,cur,...after].map(f=>f.i);
      const complete=before.length===5&&after.length===5;
      r.continuity={before:before.length,after:after.length,complete,maxGap,reasons};
      if(!contacts.length&&['体育活动情境','拥抱情境','表演情境'].includes(frame.actionScene)){
        return out(frame.actionScene,(complete?'已收集前后各 5 张同点连续图片。':reasons.join('，')+'。')+'该画面符合日常活动特征，未发现独立的冲突证据。',
          [['冲突候选',0,'处'],['场景提示',1,'项'],['前序图片',before.length,'张'],['后续图片',after.length,'张']],[],false)
      }
      const adjacent=!clashes.length&&contacts.some(b=>Number.isFinite(b.change?.adjacentPeak));
      r.motionReview=!!frame.motionReview&&!contacts.length;
      return out(clashes.length?'疑似激烈肢体冲突':r.motionReview?'画面大幅移动 · 需补图':adjacent?'相邻动作 · 已合并提示':contacts.length?'接近动作 · 变化较小':'未见冲突候选',
        (complete?'已收集前后各 5 张同点连续图片。':reasons.join('，')+'。')+(r.motionReview?'多人靠近时背景同步移动，无法可靠区分机位与局部动作。请补充固定视角图片，本帧不计冲突提示。':adjacent?'同一区域的相邻画面有更清晰的动作峰值，本帧保留候选供人工核对。':contacts.length&&!clashes.length?'已保留接触候选，动作变化不足，仍需人工核对。':'请结合上下文排除拥抱、玩闹、舞蹈和表演。'),
        [['冲突候选',clashes.length,'处'],['日常动作',acts.length,'处'],['前序图片',before.length,'张'],['后续图片',after.length,'张']],clashes);
    }
    if(n===6){
      const controls=by('日常长物');
      const objects=by('长刀疑似').filter(b=>b.manual===true||scoreOK(b)&&!contradicted(b,controls)).sort((a,b)=>confidence(b)-confidence(a));
      const above=objects.filter(b=>b.manual===true||confidence(b)>=c.threshold),scored=objects.filter(b=>!b.manual);
      const score=scored.length?Math.round(confidence(scored[0])*100):'—';
      return out(above.length?'疑似长刀类物品':objects.length?'候选低于门槛':'未见长刀候选',
        '请放大核对形状，排除雨伞、自拍杆、面包和扇子。候选分数仅供筛查。',
        [['待复核',above.length,'件'],['最高置信度',score,scored.length?'%':''],['日常长物',by('日常长物').length,'件'],['筛查门槛',Math.round(c.threshold*100),'%']],above);
    }
    return r;
  }
  root.evaluateJA=evaluateJA;
  if(typeof module!=='undefined') module.exports=evaluateJA;
})(typeof window==='undefined' ? globalThis : window);
