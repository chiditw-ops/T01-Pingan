/* 07 & 09 | Offline visual search. All descriptors stay in process. */
(()=>{
'use strict';
const cams=['东门','中庭','西巷','北口'], pad=n=>String(n).padStart(2,'0'),
clock=t=>[Math.floor(t/3600)%24,Math.floor(t/60)%60,Math.floor(t)%60].map(pad).join(':'),
str=s=>String(s??'').replace(/[<>&"']/g,k=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[k])),
num=s=>{if(!s)return 0;if(/^\d+$/.test(s))return +s;const digit=k=>'零一二三四五六七八九'.indexOf(k);s=s.replace(/两/g,'二').replace(/〇/g,'零');let [a,b]=s.split('十');return b==null?+Array.from(a,digit).join(''):(a?digit(a):1)*10+(b?digit(b):0)},
period=s=>/下午|傍晚|晚上|夜间|中午/.test(s), secs=t=>t.split(':').reduce((a,b,i)=>a+(+b)*[3600,60,1][i],0),
inSpan=(t,a,b)=>a<=b?t>=a&&t<=b:t>=a||t<=b;
const colors='红橙黄绿蓝紫黑白灰粉棕青';
const privateInfo= /人脸|面部|面貌|长相|五官|身高|年龄|民族|宗教|肤色|种族|男女|男性|女性|男孩|女孩|男人|女人|老人|儿童|身份|电话|姓名|车牌|指纹|性别|国籍|籍贯|残疾|病史|性取向|族裔|信仰|黑人|白人|黄种|脸型|住址|身份证|识别码|维吾尔|汉族|穆斯林|天主教|基督教|佛教|伊斯兰|政治|性别|服饰风格|汉服|cosplay|少数民族|[0-9]{7,}/i;
// A separator or a zero-width character must not turn a disallowed
// attribute into an ignored modifier of a valid appearance query.
const blocked=t=>privateInfo.test(String(t??'').normalize('NFKC').replace(/[\s\u200b-\u200f\u2060\ufeff]/g,''));
const choice=/[红橙黄绿蓝紫黑白灰粉棕青]?(?:包|帽|裤|衣|箱|非机动车|机动车|雨伞|车|人)|[红橙黄绿蓝紫黑白灰粉棕青]/g;
const human=new Set(['行人','坐蹲','倒地']);
const types=['行人','行李箱','非机动车','机动车','超大包裹','背包','手提包','日常长物'];
function norm(s){
 return String(s||'').normalize('NFKC').toLowerCase()
 .replace(/(?:雨|遮阳|阳|太阳)?伞/g,'雨伞').replace(/一把|一名|一位/g,'')
 .replace(/的士/g,'出租车').replace(/[\s的色]/g,'').replace(/深蓝|藏青|天蓝|宝蓝|藏蓝/g,'蓝').replace(/大红|酒红/g,'红').replace(/粉红/g,'粉').replace(/橘/g,'橙').replace(/咖啡|褐/g,'棕')
 .replace(/浅|深|一件|一个|一顶|一辆|一条/g,'').replace(/双肩背包|双肩包|书包|背囊|背包|背袋|斜挎包|手提包|挎包|背着包/g,'包')
 .replace(/拉杆箱|旅行箱|行李箱|箱子|行李/g,'箱')
 .replace(/运动服装?|运动上衣|球衣|运动衫|跑步服|骑行服|上衣|衣服|衣裳|外衣|外套|夹克|棉衣|短袖|长袖|卫衣|衬衫|t恤|大衣|衣裤|裙子|上装|冲锋衣|风衣|羽绒服|西装|背心/g,'衣')
 .replace(/([红橙黄绿蓝紫黑白灰粉棕青])([红橙黄绿蓝紫黑白灰粉棕青])(?:双|相间|条纹)?衣/g,'$1衣$2衣')
 .replace(/长裤|短裤|裤子|牛仔裤|运动裤/g,'裤').replace(/棒球帽|鸭舌帽|帽子/g,'帽')
 .replace(/电动自行车|电动车|电瓶车|电单车|自行车|脚踏车|单车|非机动[车車]/g,'非机动车')
 .replace(/(?:双层|两层|雙層)(?=巴士|公交车|大巴)/g,'')
 .replace(/出租汽车|出租车|计程车|的士|轿车|小汽车|汽车|小车|面包车|摩托车|货车|卡车|公交车|公共汽车|公车|巴士|大巴车?/g,'机动车')
 .replace(/车辆/g,'车').replace(/人[员物]|行人|路人|游客/g,'人')
 .replace(/(衣|裤|包|帽|箱|非机动车|机动车)(?:为|是|呈|穿着|[:：])([红橙黄绿蓝紫黑白灰粉棕青])/g,'$2$1')
 // In a postfix colour list, bind each colour to its own item. Never
 // reassign the modifier in 红衣黑包 to the preceding piece of clothing.
 .replace(/(^|[，、,；;。]|以及|和|且)(帽|衣|裤|包|箱|非机动车|机动车)([红橙黄绿蓝紫黑白灰粉棕青])(?=$|[，、,；;。]|和|且|人|以及)/g,'$1$3$2')
 .replace(/穿(?:着)?([红橙黄绿蓝紫黑白灰粉棕青])(?=人|$|[，、,])/g,'穿$1衣');
}
// Unknown attributes must never silently turn into a colour-only query.
function unparsedCondition(rest,times){
 let x=rest;
 for(const time of times)x=x.replace(typeof time==='string'?time:time[0],'');
 return x.replace(/全部|所有|任意|显示|照片|图像|检索|请帮我|帮我|帮忙|请|寻找|查找|找到|搜索|搜寻|查询|查看|看一下|看看|找一下|查一下|一下|相关|有无|哪些|哪个|有没有|拍到|出现|画面|摄像头|监控|拍摄|范围|时间段|期间|左右|附近|点位|开始|结束|之间|以后|以前|之前|之后|早于|晚于|截至|截止|上午|下午|中午|凌晨|早晨|早上|晚上|夜间|傍晚/g,'')
  .replace(/1(?=个|件|条|只|名|顶|位|把|台|部|辆)/g,'')
  .replace(choice,'')
  .replace(/穿着?|套着|打着?|撑着?|提着?|肩背|背着?|戴着?|挎着?|带着?|拿着?|手持|手里|手上|拎着?|搭配|佩戴|携带|与|并且|以及|同时|而且|和|且|上身|下身|身上|身穿|可见|图中|下半身|上半身/g,'')
  .replace(/[查看找搜图在中里于有是为到至前后从起给我吗呢个件顶条辆台部只名位身要着与及穿这那把了，、,；;。.!！?？+~\-–—/：:“”‘’"'（）()]/g,'')
  .slice(0,25)
}
function parse(text){
 text=String(text||'').replace(/[車轎計機紅藍綠黃雙層貨]/g,c=>'车轿计机红蓝绿黄双层货'['車轎計機紅藍綠黃雙層貨'.indexOf(c)]);
 const taxi=/出租汽车|出租车|计程车|的士/.test(text);
 let q=norm(text).replace(/([零一二三四五六七八九十两〇]+)/g,v=>String(num(v)));
 const tokens=[],notes=[],neg=[],excluded=new Set();
 if(/运动服|运动上衣|球衣|运动衫|跑步服|骑行服/.test(text))notes.push('按上衣检索 · 款式需核对');
 if(/(?:双层|两层|雙層)(?:巴士|公交车|大巴)/.test(text))notes.push('按公交车检索 · 层数需核对');
 q=q.replace(/(\d+)(?:点|时)(\d+)分(\d+)秒/g,'$1:$2:$3')
    .replace(/(\d+):(\d+):(\d+)秒/g,'$1:$2:$3');
 q=q.replace(/(?:排除|除去|除|不含|去掉|不在|不要)(东门|中庭|西巷|北口)(?:以外|之外|外)?/g,(_,k)=>{excluded.add(k);return ''});
 const selected=cams.filter(k=>q.includes(k));
 const c=(selected.length?selected:excluded.size?cams:[]).filter(k=>!excluded.has(k));
 let lo=0,hi=86399,err='';
 if(excluded.size&&!c.length)err='点位条件互相冲突，请重新选择';
 if(/(?:西门|北门|南门|南口|东口|西口|东巷|南巷|北巷|[0-9]+号(?:摄像头|镜头|点位)|(?:摄像头|镜头|点位)(?:编号|第)?[0-9]+号(?![时点:])|[一二三四五六七八九零0-9]+号门)/.test(q))err='未配置该点位，请选择东门、中庭、西巷或北口';
 if(/(?:\d{3,}[:点时]|[:点时]\d{3,}|:(?:\D|$)|\d+:\d+:\d+:|秒|\d{1,2}点\d+刻|\d+[点时]半\d)/.test(q.replace(/(?:点|时)(?:1|3)刻/g,'点半')))err='时间格式错误，请用 15:08 或下午三点零八分';
 const times=[...q.matchAll(/(凌晨|早晨|早上|上午|中午|下午|傍晚|晚上|夜间)?(\d{1,2})(?:点|时|:)(半|1刻|3刻|\d{1,2})?分?(?::(\d{1,2}))?/g)];
 if(times.length){
   let pm=false;
   const val=times.map(([,p,h,m,s])=>{
     pm=p?period(p):pm;h=+h;m=m==='半'?30:m==='1刻'?15:m==='3刻'?45:+m||0;s=+s||0;
     if(p&&h>12&&!pm)err='请使用一致的时段和小时，例如下午三点或 15:00';
     if(h>23||m>59||s>59)err='请检查时间，小时应在 0–23 之间，分和秒应在 0–59 之间';
     if(pm&&h<12)h+=12;
     if(p&&/晚上|夜间/.test(p)&&h===12){h=0;pm=false}
     if(!pm&&p&&h===12)h=0;
     return h*3600+m*60+s;
   });
   if(times.length>2)err='一次只支持一个时间范围';
   if(val.length>1){lo=val[0];hi=val[1]+(times[1][4]?0:59)}
   else if(/(?:点|时|分|半|刻|\d)(?:之|以)?前|早于|截至|截止/.test(q)){
     hi=/截至|截止/.test(q)?val[0]+(times[0][4]?0:59):val[0]-1;
     if(hi<0)err='本批次没有早于零点的时间';
   }
   else{
    lo=val[0];
    if(/(?:点|时|分|半|刻|\d)(?:之|以)?后|晚于/.test(q)){
      lo++;
      if(lo>86399)err='本批次没有晚于 23:59:59 的时间';
    }else if(!/起|开始|从/.test(q))hi=lo+(/左右|附近/.test(q)?600:times[0][4]?0:times[0][3]?59:3599);
    if(/左右|附近/.test(q)){lo=Math.max(0,lo-600);hi=Math.min(86399,hi)}
   }
 }else if(/下午/.test(q)){lo=43200;hi=64799}else if(/上午|早晨|早上/.test(q)){hi=43199}else if(/中午/.test(q)){lo=39600;hi=46799}else if(/凌晨/.test(q)){hi=21599}else if(/晚上|夜间|傍晚/.test(q)){lo=64800}
 if(lo||hi!==86399)notes.push(clock(lo)+' – '+clock(Math.min(hi,86399)));
 if(c.length)notes.push(c.join(' / '));
 const cleaned=q.replace(/摄像头|镜头|监控|摄像机|图片|画面|抓拍|找出|所有|西巷|东门|中庭|北口/g,'');
 const rest=cleaned.replace(/(?:没有|没|未|不要|不含|别|不|无|除去|排除)(?:背着?|戴着?|穿着?|带着?|是)?([红橙黄绿蓝紫黑白灰粉棕青]?)(包|帽|裤|衣|箱|非机动车|机动车|人)/g,(_,color,item)=>{neg.push(color+item);return ''});
 if(/没有|没|未|不要|不含|不穿|不背|不带|不戴|不是|排除|除去|不在|以外|之外|别穿|别背|别戴|别带/.test(rest))err='无法确定排除范围，请明确点位或具体衣物和颜色';
 for(const v of rest.match(choice)||[])if(v!=='人')tokens.push(v);
 if((/人|穿|戴/.test(rest)||neg.some(k=>/[衣裤帽包]/.test(k)))&&!tokens.some(t=>/[车箱]/.test(t)))tokens.push('人');
 // A negative colour requires positive object evidence. A frame with
 // only a pedestrian is not proof that an unlabelled car is non-white.
 if(!tokens.length&&neg.length){
   const excludedKind=neg[0].slice(1);
   if(colors.includes(neg[0][0])&&['机动车','非机动车','箱'].includes(excludedKind))tokens.push(excludedKind);
   else err='请明确要检索的目标以及排除条件';
 }
 if(!tokens.length&&!neg.length&&!notes.length&&!times.length&&q&&!/^(全部|所有|全部图片|所有图片)$/.test(q))err='没有识别出检索条件，可换成衣物颜色、随身物品或点位时间';
 if(/或者|或是|或|任意一种/.test(rest))err='请选择一组条件检索，暂不支持“或”';
 if(/昨天|今天|明天|上周|本周|前天|后天|(?:星期|周)[1-7天日]|月\d+[日号]|\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(q))err='仅支持单日批次，请先选好当天图片';
 if(blocked(text))err='只可检索衣物颜色、可见物品、点位与时间，不支持身份或敏感特征';
 const mixed=tokens.some(k=>/[箱车]/.test(k))&&tokens.some(k=>/[衣裤帽包]/.test(k));
 if(neg.some(x=>tokens.includes(x)||tokens.some(t=>colors.includes(t[0])&&t.slice(1)===x)))err='检索条件互相冲突，请检查包含与排除项';
 if(mixed)err='请分别检索衣物与独立物品，不推断人与物的归属';
 const bagType=/双肩|背包|书包|背囊/.test(text)?'背包':/手提包/.test(text)?'手提包':'';
 if(taxi)notes.push('按轿车外观检索 · 无法确认营运性质');
 const vehicleType=/公交车|公共汽车|公车|巴士|大巴/.test(text)?'公交车':/货车|卡车/.test(text)?'货车':
   /摩托车/.test(text)?'摩托车':taxi||/轿车|小汽车|小车/.test(text)?'轿车':'';
 const unknown=unparsedCondition(rest,times);
 if(!err&&unknown)err='暂不支持「'+unknown+'」这一条件，已停止检索。请改用可检索的外观或时空条件。';
 if(!err&&tokens.includes('人')&&tokens.some(t=>t.endsWith('雨伞')))notes.push('人伞相邻 · 无法确认持握');
 return {text,lo,hi,c,tokens:[...new Set(tokens)],neg,notes,err,bagType,vehicleType};
}
const descriptorCache=new WeakMap();
function palette(r,g,b){
 const v=Math.max(r,g,b),d=v-Math.min(r,g,b);
 if(v<67||(v<85&&d<=44))return '黑';
 if(d<25||d/v<.14)return v>=188?'白':'灰';
 const h=((v===r?(g-b)/d:v===g?(b-r)/d+2:(r-g)/d+4)+6)%6*60;
 return h<14||h>=344?'红':h<37?(v<150?'棕':'橙'):h<70?'黄':h<175?'绿':h<190?'青':h<255?'蓝':h<302?'紫':'粉';
}
// Compare garment panels only. A stable alternating light / dark pattern survives
// exposure changes better than a full-box RGB histogram. Treat a different vivid
// lower-garment panel as conflicting evidence even if the upper panels agree.
// Use the chromatic distribution of the upper clothing only. A bend or
// partial occlusion can shift the sleeves and displace the leg region.
// Ignore isolated vivid spots and require support in several garment cells.
function vividSignature(data){
 const bins=new Float32Array(18),cells=new Uint8Array(18*12);
 let strength=0;
 for(let y=0;y<16;y++)for(let x=2;x<30;x++){
   const k=4*(y*32+x),r=data[k],g=data[k+1],b=data[k+2];
   const hi=Math.max(r,g,b),d=hi-Math.min(r,g,b);
   if(hi<68||d<42||d/hi<.34||data[k+3]<192)continue;
   const h=((hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)+6)%6*3;
   const a=Math.floor(h),b2=(a+1)%18,s=Math.min(1,d/105),frac=h-a;
   bins[a]+=s*(1-frac);bins[b2]+=s*frac;strength+=s;
   const cell=Math.floor(y/4)*3+Math.floor((x-2)*3/28);
   cells[(frac<.5?a:b2)*12+cell]++;
 }
 if(strength<44)return null;
 let peak=0;
 for(let i=1;i<18;i++)if(bins[i]>bins[peak])peak=i;
 const range=[(peak+17)%18,peak,(peak+1)%18],support=range.reduce((a,i)=>a+bins[i],0);
 let mask=0;
 for(let i=0;i<12;i++)if(range.reduce((n,h)=>n+cells[12*h+i],0)>=8)mask|=1<<i;
 if(support<44||support<.50*strength||!mask)return null;
 const center=(peak+(bins[range[2]]-bins[range[0]])/support+18)%18;
 return {h:+center.toFixed(2),support:Math.round(support),mask,purity:+(support/strength).toFixed(2)};
}
function garmentAgreement(a,b,base,layout){
 if(!a||!b||Math.min(a.support,b.support)<100||Math.min(base,layout)<.42)return 0;
 const delta=Math.abs(a.h-b.h),angle=Math.min(delta,18-delta);
 if(angle>1)return 0;
 const pop=x=>{let n=0;while(x){x&=x-1;n++}return n};
 const common=pop(a.mask&b.mask);
 if(common<4)return 0;
 // Relative coverage is asymmetric when one garment is partly hidden.
 const overlap=common/Math.min(pop(a.mask),pop(b.mask));
 return .20*base+.20*layout+.30*(1-angle/3)+.15*Math.sqrt(a.purity*b.purity)+.15*overlap;
}
function garmentProfile(data){
 const bright=new Float32Array(6);
 let rows=0,dark=0,light=0;
 const shade=[],cols=22;
 for(let y=0;y<26;y++)for(let x=5;x<5+cols;x++){
   const k=(y*32+x)*4,r=data[k],g=data[k+1],b=data[k+2],v=Math.max(r,g,b),ch=v-Math.min(r,g,b);
   shade.push((r+2*g+b)/4);
   if(y>=12&&v>=105&&ch>.53*v){
     const hue=((v===r?(g-b)/ch:v===g?(b-r)/ch+2:(r-g)/ch+4)+6)%6;
     bright[Math.round(hue)%6]+=1/(14*cols);
   }
 }
 const sorted=shade.slice().sort((a,b)=>a-b),low=sorted[45],high=sorted[525],span=high-low;
 if(span>73)for(let y=0;y<19;y++){
   let prev=0,changes=0;
   for(let x=0;x<cols;x++){
     const lum=shade[y*cols+x];
     const v=lum<low+.32*span?-1:lum>high-.30*span?1:0;
     if(v<0)dark++;else if(v>0)light++;
     if(v&&prev&&prev!==v)changes++;
     if(v)prev=v;
   }
   if(changes>=3)rows++;
 }
 return {bright,contrast:Math.min(1,rows/11,Math.min(dark,light)/68),signature:vividSignature(data)};
}
// A car seen from behind can swap the positions of wheels, glazing and paint.
// Compare broad horizontal bands after removing modest sky/shade colour casts.
// This uses colour statistics only, without text recognition or fine templates.
function bodywork(data){
 const stride=colors.length, bands=new Float32Array(stride*2),counts=[0,0];
 for(let k=0;k<data.length;k+=4){
   if(data[k+3]<180)continue;
   const row=k>>7,col=(k>>2)%32;
   if(row>=41||col<2||col>29)continue;
   const r=data[k],g=data[k+1],b=data[k+2],hi=Math.max(r,g,b),delta=hi-Math.min(r,g,b);
   const tone=delta<Math.max(24,.25*hi)?(hi>=139?'白':hi<79?'黑':'灰'):palette(r,g,b);
   const band=+(row>=20);
   bands[stride*band+colors.indexOf(tone)]++;counts[band]++;
 }
 if(Math.min(...counts)<320)return null;
 for(let k=0;k<bands.length;k++)bands[k]/=2*counts[+(k>=stride)];
 return bands;
}
// In low light paint hue survives when RGB bins collapse to black. Ignore
// neutral windows and glare, and require the same chromatic surface in
// separated vertical sectors. Measurements cannot identify a vehicle.
function shadowPaint(data){
 const samples=[],bins=new Uint16Array(36);
 let dark=0,total=0;
 for(let i=0;i<data.length;i+=4){
  const x=(i>>2)%32,y=i>>7;
  if(y>35||x<2||x>29||data[i+3]<180)continue;
  const r=data[i],g=data[i+1],b=data[i+2],v=Math.max(r,g,b),delta=v-Math.min(r,g,b);
  if(v<125)dark++;
  total++;
  if(v<50||v>186||delta<Math.max(23,.32*v))continue;
  const hue=((v===r?(g-b)/delta:v===g?2+(b-r)/delta:4+(r-g)/delta)+6)%6*60;
  bins[Math.floor(hue/10)]++;samples.push([hue,x,y]);
 }
 if(total<500||dark<.5*total||samples.length<.08*total)return null;
 // A dominant narrow peak is more stable than a circular mean of all
 // coloured pixels when tail lights reflect strongly off glossy bodywork.
 const support=bins.map((v,i)=>v+bins[(i+35)%36]+bins[(i+1)%36]);
 const centre=support.indexOf(Math.max(...support))*10+5;
 const cols=[0,0,0,0],rows=[0,0,0];
 let used=0,sum=0;
 for(const [hue,x,y] of samples){
  const delta=(hue-centre+540)%360-180;
  if(Math.abs(delta)>20)continue;
  cols[Math.floor((x-2)/7)]++;rows[Math.floor(y/12)]++;
  used++;sum+=delta;
 }
 if(used<.08*total||used<.4*samples.length||cols.filter(k=>k>=10).length<2||rows.filter(k=>k>=15).length<2)return null;
 const angle=(centre+sum/used)*Math.PI/180;
 return {x:Math.cos(angle),y:Math.sin(angle),dark:dark/total};
}
function shadowAgreement(a,b,base){
 const x=a.shadow,y=b.shadow;
 if(!x||!y||base<.4)return 0;
 const shape=Math.min(a.aspect/b.aspect,b.aspect/a.aspect),similar=x.x*y.x+x.y*y.y;
 if(shape<.79||similar<.98||Math.min(a.aspect,b.aspect)<1.8||Math.max(x.dark,y.dark)<.78)return 0;
 const bands=a.paint.reduce((s,v,i)=>s+Math.sqrt(v*b.paint[i]),0);
 if(bands<.60)return 0;
 return .28*base+.30*similar+.22*bands+.20*shape
}
function vehicleScore(a,b,base){
 if(!a.paint||!b.paint||base<.4)return 0;
 const shape=Math.min(a.aspect/b.aspect,b.aspect/a.aspect);
 if(shape<.55)return 0;
 // Histogram affinity tolerates changes in visible area but requires the
 // predominant upper-body colour to agree. The lower band includes wheels.
 const upper=h=>h.subarray(0,colors.length);
 const m=upper(a.paint),n=upper(b.paint);
 const i=m.indexOf(Math.max(...m)),j=n.indexOf(Math.max(...n));
 // A change of view can expose more glass or wheels than paint.
 // Compare the chromatic part separately when it is abundant in both
 // upper panels. Ignore tiny colour fragments such as lights and plates.
 // Each band has mass .5. A strong, different colour occupying most of
 // the lower band often belongs to an occluding foreground vehicle.
 const lower=h=>h.subarray(colors.length);
 const conflict=(top,bottom)=>{
   const k=bottom.indexOf(Math.max(...bottom));
   return !'黑白灰'.includes(colors[k])&&bottom[k]>.28&&top[k]<.055;
 };
 if(conflict(m,lower(a.paint))||conflict(n,lower(b.paint)))return 0;
 const vivid=(h,bottom)=>{
   const v=h.slice();
   for(const c of '黑白灰')v[colors.indexOf(c)]=0;
   const mass=v.reduce((s,n)=>s+n,0),k=v.indexOf(Math.max(...v));
   // In deep shade, require the same chromatic panel to span both bands.
   // A small isolated coloured light cannot qualify on its own.
   const repeated=v[k]>=.12&&v[k]>=.75*mass&&bottom[k]>=.08&&
     bottom[k]>=.5*v[k];
   if(mass<.17&&!repeated)return null;
   return v.map(x=>x/mass);
 };
 const x=vivid(m,lower(a.paint)),y=vivid(n,lower(b.paint));
 if(x&&y&&shape>=.7&&x.indexOf(Math.max(...x))===y.indexOf(Math.max(...y))){
   // The same hue may straddle adjacent bins in a highlight or shadow.
   // Smooth neighbouring chromatic bins only after the peak agrees.
   const smooth=h=>{
     const ring=[...'红橙黄绿青蓝紫粉'].map(c=>colors.indexOf(c));
     const out=h.slice();
     for(let k=0;k<ring.length;k++){
       const c=ring[k],prev=ring[(k+ring.length-1)%ring.length],next=ring[(k+1)%ring.length];
       out[c]=.7*h[c]+.15*(h[prev]+h[next]);
     }
     return out;
   };
   const target=smooth(y);
   const same=smooth(x).reduce((s,v,k)=>s+Math.sqrt(v*target[k]),0);
   const bands=a.paint.reduce((s,v,k)=>s+Math.sqrt(v*b.paint[k]),0);
   if(same>.76&&bands>.61)
     return Math.max(.22*base+.35*same+.25*bands+.18*shape,
       i===j&&Math.min(m[i],n[j])>=.23?.27*base+.60*bands+.13*shape:0);
 }
 if(i!==j||Math.min(m[i],n[j])<.23)return 0;
 const affinity=a.paint.reduce((s,v,k)=>s+Math.sqrt(v*b.paint[k]),0);
 return .27*base+.60*affinity+.13*shape;
}
// Crops intersect only the lower 66% of an upright candidate, with no head descriptors.
function descriptor(img,b){
 if(!img||!b||!Number.isFinite(b.w)||!Number.isFinite(b.h)||b.w<=0||b.h<=0)return null;
 let cache=descriptorCache.get(img);if(!cache)descriptorCache.set(img,cache=new WeakMap());
 const gain=b.autoSearch&&window.describeSearchPhoto?.exposureFor?.(img)||1;
 const key=[b.kind,b.x,b.y,b.w,b.h,gain].join('/');
 if(cache.get(b)?.key===key)return cache.get(b);
 const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
 if(!w||!h||b.w*w<4||b.h*h<6)return null;
 const c=document.createElement('canvas');c.width=32;c.height=48;
 const cx=c.getContext('2d',{willReadFrequently:true});
 const span=b.kind==="行人"?.68:.70;
 cx.drawImage(img,(b.x-.5*span*b.w)*w,(b.y-.16*b.h)*h,b.w*span*w,b.h*.61*h,0,0,32,48);
 const data=cx.getImageData(0,0,32,48).data,hist=new Float32Array(1024),named=new Float32Array(colors.length*2);
 if(gain!==1)for(let i=0;i<data.length;i+=4){
   data[i]*=gain;data[i+1]*=gain;data[i+2]*=gain;
 }
 const core=[0,0,0];let weight=0;
 const votes=[{},{}],counts=[0,0],regional=new Float32Array(colors.length*3),area=[0,0,0];
 // The horizontal layout of clothing colours matters. Keep independent
 // histograms for the middle and both sides of the torso, plus the lower
 // garment. Avoid the top third of the crop and the ground below the feet.
 for(let p=0;p<data.length;p+=4){
   if(data[p+3]<180)continue;
   const row=(p>>7),col=(p>>2)%32,band=row<22?0:1,r=data[p],g=data[p+1],blue=data[p+2];
   const k=((r>>5)<<6)+((g>>5)<<3)+(blue>>5)+band*512,color=palette(r,g,blue);
   if(col>=9&&col<23&&row<32){
     core[0]+=r;core[1]+=g;core[2]+=blue;weight++;
   }
   const ci=colors.indexOf(color);
   hist[k]++;named[ci+band*colors.length]++;counts[band]++;
   const region=row<17?(col<7||col>=25?0:1):row>=23&&row<=37&&col>=4&&col<28?2:-1;
   if(region>=0){regional[ci+region*colors.length]++;area[region]++}
   if(col>=5&&col<27&&row<38)votes[band][color]=(votes[band][color]||0)+1;
 }
 if(counts.some(v=>v<200))return null;
 for(const arr of [hist,named])for(let i=0;i<arr.length;i++)arr[i]/=counts[+(i>=arr.length/2)]*2;
 const dominant=votes.map(v=>{
   const top=Object.entries(v).sort((a,b)=>b[1]-a[1])[0];return top&&top[1]/Object.values(v).reduce((a,b)=>a+b,0)>.48?top[0]:'';
 });
 for(let i=0;i<regional.length;i++){
   const part=Math.floor(i/colors.length);
   regional[i]/=Math.max(1,area[part])*3;
 }
 // Strong, reversed sleeve and centre colours must not masquerade
 // as a close match simply because the global histograms are similar.
 const panel=[0,1].map(part=>{
   const data=regional.subarray(part*colors.length,(part+1)*colors.length);
   const peak=Math.max(...data);
   return peak*3>=.72?colors[data.indexOf(peak)]:'';
 });
 const aspect=b.w*w/(b.h*h);
 const garment=b.kind==='行人'&&b.w*w>=26&&b.h*h>=62?garmentProfile(data):null;
 const paint=b.kind==='机动车'&&b.w*w>=64&&b.h*h>=38?bodywork(data):null;
 const shadow=paint&&b.w*w>=150&&b.h*h>=65?shadowPaint(data):null;
 const out={key,hist,named,dominant,regional,panel,aspect,garment,paint,shadow,core:weight>=200?core.map(v=>v/weight):null};cache.set(b,out);return out;
}
function safeTag(b){
 const tag=String(b?.tag??'').slice(0,60);
 return blocked(tag)?'':tag;
}
function enrich(f,b){
 const tag=safeTag(b),kind=b.kind;
 // Object-aware estimates already excluded carried or occluded regions.
 // Do not put an unobserved attribute back using the older rectangular crop.
 if(!types.includes(kind)||!f.img||b.autoSearch||['背包','手提包','日常长物'].includes(kind))return b;
 const raw=norm(tag),items=kind==='行人'?['衣','裤']:[kind==='行李箱'?'箱':kind];
 if(items.every(v=>raw.includes(v))||kind==='超大包裹')return b;
 const d=descriptor(f.img,b);
 if(!d)return b;
 const extras=[];
 for(let i=0;i<items.length;i++){
    const item=items[i],color=d.dominant[i];
    if(raw.includes(item)||!color)continue;
    if(kind!=='行人'&&/[红橙黄绿蓝紫黑白灰粉棕青]/.test(raw))continue;
    if(kind==='行人'&&item==='衣'&&raw&&!/[包裤帽]/.test(raw))continue;
    extras.push(color+'色'+(item==='衣'?'上衣':item));
 }
 return extras.length?{...b,tag:[tag,...extras].filter(Boolean).join(' '),derived:true}:b;
}
function fits(raw,b){
 const tag=norm(safeTag(b)),isPerson=human.has(b.kind),vehicle=['机动车','非机动车'].includes(b.kind);
 const color=colors.includes(raw[0])?raw[0]:'',item=raw.slice(color.length);
 if(item==='人')return isPerson&&(!color||tag.includes(color+'衣')||tag===color);
 if(!item)return tag.includes(color);
 if(item.endsWith('车')){
   if(!vehicle||(item!=='车'&&item!==b.kind))return false;
   return !color||tag.includes(color+b.kind)||tag.includes(color+'车')||tag===color;
 }
 if(item==='箱')return b.kind==='行李箱'&&(!color||tag.includes(color+'箱')||tag===color);
 if(!isPerson&&item!=='雨伞'&&item!=='包')return false;
 if(/^(帽|衣|裤|包)$/.test(item)&&new RegExp('(?:无|没|没有|未|不)(?:戴|背|穿|带)?'+item).test(tag))return false;
 if(!color)return tag.includes(item);
 if(item==='衣'&&isPerson&&tag===color)return true;
 return tag.includes(color+item);
}
function absent(raw,b){
 const tag=norm(safeTag(b)),item=raw.replace(/^[红橙黄绿蓝紫黑白灰粉棕青]/,'');
 if(fits(raw,b))return false;
 if(['机动车','非机动车','箱'].includes(item)){
   if(raw===item)return item==='箱'?b.kind!=='行李箱':b.kind!==item;
   if(!fits(item,b))return false;
   return Array.from(colors).some(c=>c!==raw[0]&&fits(c+item,b));
 }
 return new RegExp('(?:无|没|没有|未|不)(?:戴|背|穿|带)?'+item).test(tag)||
 (raw!==item&&new RegExp('[红橙黄绿蓝紫黑白灰粉棕青]'+item).test(tag));
}
// Rank on visible object evidence. Pure time/location queries keep chronology.
function relevance(b){
 if(!b)return 0;
 const area=Math.max(0,(b.w||0)*(b.h||0));
 return .75*Math.min(1,Math.max(0,b.confidence||0))+.25*Math.min(1,Math.sqrt(area/.25));
}
// Require an actual umbrella detection and a unique nearby person. This only
// establishes spatial proximity in a single image, never object ownership.
function umbrellaCandidates(boxes){
 const people=boxes.filter(o=>human.has(o.kind)),out=[];
 for(const u of boxes){
   if(u.kind!=='日常长物'||!fits('雨伞',u)||u.confidence<.52)continue;
   const near=[];
   for(const person of people){
     const dx=Math.abs(person.x-u.x)/(person.w+u.w),dy=(u.y-person.y)/person.h;
     if(dx>.44||dy<-.83||dy>.22||u.h>1.55*person.h||u.h<.12*person.h)continue;
     const distance=dx+Math.abs(dy+(u.w>u.h?.46:0))*.55;
     near.push({person,distance});
   }
   near.sort((a,b)=>a.distance-b.distance);
   if(!near.length||near[1]&&near[1].distance-near[0].distance<.08)continue;
   const {person}=near[0];
   out.push({...person,tag:safeTag(person)+' · 邻近'+safeTag(u),confidence:Math.min(u.confidence??0,person.confidence??0)});
 }
 return out;
}
function find(frames,text='',cam='',start='',end=''){
 const p=parse(text);if(p.err)return [];
 const a=start?secs(start):0,b=end?secs(end)+(end.length===5?59:0):86399,out=[];
 frames.forEach((f,i)=>{
   if((cam&&cam!==f.cam)||(p.c.length&&!p.c.includes(f.cam))||!inSpan(f.t,a,b)||!inSpan(f.t,p.lo,p.hi))return;
   const candidates=p.tokens.some(t=>t.endsWith('雨伞'))&&p.tokens.some(t=>/[人衣裤帽包]/.test(t))?
     [...f.boxes,...umbrellaCandidates(f.boxes)]:f.boxes;
   let hit=candidates.map(obj=>p.tokens.length||p.neg.length?enrich(f,obj):obj)
     .filter(obj=>p.tokens.every(k=>fits(k,obj))&&p.neg.every(k=>absent(k,obj)))
     .filter(obj=>!obj.autoSearch||!p.vehicleType||!p.tokens.some(t=>t.endsWith('车'))||
       safeTag(obj).includes(p.vehicleType))
     .filter(obj=>!obj.autoSearch||!p.bagType||!p.tokens.some(t=>t.endsWith('包'))||
       (p.bagType==='背包'?/双肩|背包|书包/.test(safeTag(obj)):/手提包/.test(safeTag(obj))));
   if(p.tokens.some(k=>k.endsWith('包'))){
     const goods=hit.filter(o=>o.autoSearch&&['背包','手提包'].includes(o.kind));
     if(goods.length)hit=hit.filter(o=>!o.autoSearch||o.kind!=='行人'||!goods.some(g=>
       Math.abs(o.x-g.x)<=.5*o.w&&Math.abs(o.y-g.y)<=.5*o.h));
   }
   if(!hit.length&&(p.tokens.length||p.neg.length))return;
   hit.sort((x,y)=>relevance(y)-relevance(x));
   // For a generic car query prefer passenger-size vehicles over buses
   // or motorcycles. Keep secondary matches available for inspection.
   const genericCar=!p.vehicleType&&/汽车/.test(p.text);
   const rank=b=>relevance(b)*(genericCar&&b.autoSearch&&/公交车|摩托车/.test(safeTag(b))?.86:1);
   if(genericCar)hit.sort((x,y)=>rank(y)-rank(x));
   out.push({i,f,box:hit[0],matches:hit,count:hit.length,rank:p.tokens.length||p.neg.length?rank(hit[0]):0});
 });
 return out.sort((x,y)=>y.rank-x.rank||x.f.t-y.f.t||x.i-y.i)
}
// Align a hand-drawn selection to a single overlapping same-class proposal.
// Geometric alignment uses no colour, text, identity or candidate from another image.
// Retain the manual crop if several objects overlap the indicated region.
function alignReference(frame,box){
 if(!frame?.boxes?.length||frame.boxes.includes(box))return box;
 const close=[];
 for(const a of frame.boxes){
   if(a.kind!==box.kind||Math.abs(a.x-box.x)>box.w*.34||Math.abs(a.y-box.y)>box.h*.34)continue;
   const w=Math.max(0,Math.min(a.w,box.w,(a.w+box.w)*.5-Math.abs(a.x-box.x)));
   const h=Math.max(0,Math.min(a.h,box.h,(a.h+box.h)*.5-Math.abs(a.y-box.y)));
   const overlap=w*h/(a.w*a.h+box.w*box.h-w*h);
   if(overlap>=.36)close.push({a,overlap});
 }
 close.sort((a,b)=>b.overlap-a.overlap);
 return close.length&&(!close[1]||close[0].overlap-close[1].overlap>.18)?close[0].a:box;
}
function similar(frames,index,box,cutoff=74){
 if(!box||!types.includes(box.kind))return [];
 const anchor=alignReference(frames[index],box), ref=descriptor(frames[index].img,anchor),list=[];
 if(!ref)return [];
 const overlap=(a,b)=>a.reduce((sum,v,j)=>sum+Math.min(v,b[j]),0);
 frames.forEach((f,i)=>{
   const matches=[];
   for(const b of (i===index?[box]:f.boxes)){
     if(b.kind!==box.kind)continue;
     const u=anchor.layers79,w=b.layers79;
     if(i!==index&&u&&w&&u.shirt!==w.shirt&&((u.bag&&!w.bag&&u.bag===w.shirt)||(w.bag&&!u.bag&&w.bag===u.shirt)))continue;
     const v=descriptor(f.img,b);if(!v)continue;
     const base=.36*overlap(ref.hist,v.hist)+.64*overlap(ref.named,v.named);
     const layout=overlap(ref.regional,v.regional);
     const affinity=b.kind==='行人'?.62*base+.38*layout:base;
     // Two independently supported colour regions make a match less sensitive
     // to imperfect alignment. Missing cues leave the original score unchanged.
     const paired=u&&w&&u.shirt===w.shirt&&u.bag===w.bag&&(u.bag||u.bottom&&u.bottom===w.bottom);
     // In a compression-damaged crop, a stable shirt and contrasting
     // carried panel are two independent cues. Do not match on colour
     // names alone: a substantial amount of the colour distribution must agree as well.
     let evidence=affinity,ambiguousBody=false;
     if(i!==index&&b.kind==='机动车'&&b.autoSearch&&anchor.autoSearch){
       const vehicle=t=>safeTag(t).match(/轿车|货车|公交车|摩托车/)?.[0];
       // Tiny background vehicles can inherit the colour of windows and
       // other cars. Preserve their direct score but do not boost them
       // on a partial colour match across very different framing scales.
       const fraction=b.w*b.h/(anchor.w*anchor.h);
       const tone=t=>safeTag(t).match(/^([红橙黄绿青蓝紫粉棕黑白灰])色/)?.[1];
       const agrees=!tone(b)||!tone(anchor)||tone(b)===tone(anchor);
       if(agrees&&fraction>=.25&&fraction<=4&&vehicle(b)&&vehicle(b)===vehicle(anchor)&&
          Math.min(anchor.confidence,b.confidence)>=.6)
         evidence=Math.max(evidence,vehicleScore(ref,v,base));
       // Restrict cross-class comparison to car/truck ambiguity, preserving
       // the original detector's class and requiring independent paint cues.
       if(agrees&&tone(b)&&!'黑白灰'.includes(tone(b))&&fraction>=.33&&fraction<=3&&
          vehicle(b)!==vehicle(anchor)&&
          [vehicle(b),vehicle(anchor)].every(k=>k==='轿车'||k==='货车')&&Math.min(anchor.confidence,b.confidence)>=.70){
         const score=shadowAgreement(ref,v,base);
         if(score>evidence){ambiguousBody=true;evidence=score}
       }
     }
     if(paired&&affinity>=.57)evidence=affinity+(1-affinity)*(u.bag?.30:.12);
     // The wheels and handle are susceptible to crop jitter. Give some
     // weight to the central paint colour only when both vertical bands
     // agree and the aspect ratios in source pixels are consistent.
     if(b.kind==='行李箱'&&ref.core&&v.core&&ref.dominant.every((c,k)=>c&&c===v.dominant[k])&&
        Math.abs(Math.log(v.aspect/ref.aspect))<.28&&affinity>.62){
       const distance=Math.hypot(...ref.core.map((c,k)=>c-v.core[k]));
       const paint=Math.max(0,1-distance/180);
       evidence=.75*affinity+.25*paint;
     }
     const [side,centre]=ref.panel;
     if(b.kind==='行人'&&side&&centre&&side!==centre&&side===v.panel[1]&&centre===v.panel[0])
       evidence*=.70;
     if(i!==index&&b.kind==='行人'&&(b.autoSearch||anchor.autoSearch)){
       const a=ref.garment,z=v.garment;
       // A weak object proposal may include more background than clothing.
       const quality=Math.min(b.confidence??1,anchor.confidence??1);
       evidence*=1-Math.max(0,.70-quality)*.40;
       if(!a||!z)evidence*=.72;
       else{
         const agreement=Math.min(a.contrast,z.contrast);
         const mismatch=Math.max(...a.bright.map((value,k)=>Math.abs(value-z.bright[k])));
         if(affinity>.53&&agreement>=.55)evidence+=.53*agreement*(1-evidence);
         evidence-=Math.min(.24,Math.max(0,mismatch-.045)*1.65);
         evidence-=.09*Math.abs(a.contrast-z.contrast);
         // Similar dark silhouettes alone give very little distinguishing
         // information, especially in a poorly exposed or crowded frame.
         const black=colors.indexOf('黑');
         const uniform=Math.min(ref.named[black]+ref.named[black+colors.length],
                                v.named[black]+v.named[black+colors.length]);
         evidence-=Math.max(0,uniform-.53)*.54*(1-agreement);
         // A broad region of distinctive colour can be more stable than
         // the lower panel on bent riders or people standing behind objects.
         if(quality>=.65&&!u?.bag&&!w?.bag&&!(side&&centre&&side!==centre&&side===v.panel[1]&&centre===v.panel[0])){
           evidence=Math.max(evidence,garmentAgreement(a.signature,z.signature,base,layout));
         }
       }
     }
     const score=Math.max(0,Math.min(100,Math.round(100*evidence)));
     if(score>=cutoff)matches.push({...b,score,ambiguousBody,colourSimilarity:Math.round(100*base),layoutSimilarity:Math.round(100*layout)});
   }
   matches.sort((a,b)=>b.score-a.score);
   if(matches.length)list.push({f,i,box:matches[0],matches,count:matches.length,score:matches[0].score});
 });
 return list.sort((a,b)=>a.f.t-b.f.t||a.i-b.i);
}

window.JAqueries={parse,find,similar};
const states=[new WeakMap(),new WeakMap()];
const point={'东门':[423,155],'中庭':[270,155],'西巷':[92,155],'北口':[176,47]};
function diagram(list,sel){
 let loc=list.filter(r=>Object.hasOwn(point,r.f.cam));
 let blocks='',routes='',pins='';
 const xs=[-25,15,109,193,287,360,442],ys=[-26,7,61,103,172,216,251];
 xs.forEach((x,i)=>ys.forEach((y,j)=>{
   if(j===0||i===0)return;
   const w=(xs[i+1]||508)-x-(i===1||i===2||i===3||i===5?33:9),h=(ys[j+1]||287)-y-([1,3].includes(j)?30:9),park=(i===2&&j===4)||(i===4&&j===2)||(i===5&&j===5);
   blocks+='<rect rx="4" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+(park?'#c2e4d7':'#e1e5ec')+'"/>';
   if(park)for(let k=0;k<3;k++)blocks+='<circle cx="'+(x+10+k*13)+'" cy="'+(y+9+k*3)+'" r="5" fill="#88cbb1"/>';
 }));
 for(let k=1;k<loc.length;k++){
   let [x,y]=point[loc[k-1].f.cam],[a,b]=point[loc[k].f.cam];
   if(x===a&&y===b)continue;
   let d='M'+x+' '+y+(y===47?' V'+b+' H'+a:' H'+a+' V'+b);
   const xm=y===47?x:(x+a)/2,ym=y===47?(y+b)/2:y,angle=y===47?90:a<x?180:0;
   routes+='<path d="'+d+'" fill="none" stroke="#7418dd" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M-5 -5L2 0L-5 5" fill="none" stroke="white" stroke-width="2.5" transform="translate('+xm+','+ym+') rotate('+angle+')"/>';
 }
 cams.forEach(cam=>{
   let [x,y]=point[cam],k=loc.findIndex(r=>r.f.cam===cam),on=loc.some(r=>r.i===sel&&r.f.cam===cam),col=on?'#008265':k<0?'#95a3b4':'#6001d2';
   pins+='<g transform="translate('+x+','+y+')" '+(k>=0?'data-map="'+loc[k].i+'" style="cursor:pointer"':'')+'><circle r="21" fill="'+col+'" opacity=".14"/><circle r="14" fill="'+col+'" stroke="white" stroke-width="2.5"/><text fill="white" y="4" font-size="13" font-weight="700">'+(k<0?'·':k+1)+'</text><rect x="-37" y="19" width="74" height="'+(k<0?21:37)+'" rx="7" fill="white" stroke="#dce3ee"/><text y="34" font-size="13" font-weight="700" fill="#25334d">'+cam+'</text>'+(k<0?'':'<text y="49" font-size="12" fill="'+col+'">'+clock(loc[k].f.t)+'</text>')+'</g>';
 });
 return '<svg viewBox="0 0 490 277" class="jsq-map" role="group" aria-label="候选图片时间顺序，点位为虚拟示意，以列表为准"><rect width="490" height="277" fill="#f7f9fc"/>'+blocks+'<path d="M-10 245 Q130 229 245 259 T510 246" stroke="#a8d8ee" stroke-width="21" fill="none"/><path d="M-10 245 Q130 229 245 259 T510 246" stroke="#cbe9f7" stroke-width="13" fill="none"/><g text-anchor="middle" font-family="inherit"><text x="356" y="47" fill="#8595ab" font-size="13" letter-spacing="4">街区北路</text><text x="42" y="52" fill="#52647f" font-size="12">北</text><path d="M42 14l-7 22 7-5 7 5Z" fill="#52647f"/>'+routes+pins+'</g></svg>';
}
function paint(dst,f,box,all=false,scale=800){
 let w=f.img.naturalWidth||f.img.width,h=f.img.naturalHeight||f.img.height;
 scale=Math.max(1,Math.min(scale,Math.round(1440*w/h)));dst.width=scale;dst.height=Math.max(1,Math.round(scale*h/w));
 const g=dst.getContext('2d');
 g.drawImage(f.img,0,0,dst.width,dst.height);w=dst.width;h=dst.height;
 let rect=(b,main)=>{
   const x=(b.x-b.w/2)*w,y=(b.y-b.h/2)*h,bw=b.w*w,bh=b.h*h;
   g.setLineDash(main?[]:[5,4]);g.strokeStyle=main?'#13ffcf':'white';g.lineWidth=main?Math.max(2,w*.004):2;g.shadowBlur=3;g.shadowColor='#152237';
   g.strokeRect(x,y,bw,bh);g.shadowBlur=0;
   if(main){g.fillStyle='#0ee1ac1f';g.fillRect(x,y,bw,bh)}
 };
 if(all)f.boxes.forEach(b=>{if(b!==box)rect(b,false)});if(box)rect(box,true);
}
const examples=['下午3点后穿红外套、背黑色双肩包的人','黄色行李箱','绿色电动车','蓝衣白帽','西巷白色轿车'];
function examplesFor(frames){
 const rows=frames.map(f=>f.boxes.filter(b=>b.autoSearch).slice(0,3));
 const proposals=[0,1,2].flatMap(k=>rows.map(row=>row[k]).filter(Boolean));
 if(!proposals.length)return examples;
 const labels=new Set();
 for(const b of proposals){
   const tag=safeTag(b);
   if(tag&&tag!==b.kind&&tag.length<=26)labels.add(tag);
   if(labels.size===5)break;
 }
 return labels.size?[...labels]:examples;
}
const glyphs={
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',down:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0m-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 prev:'M14.5 5l-7 7 7 7',next:'M9.5 5l7 7-7 7',
 focus:'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M8 12h8m-4-4v8',
 review:'M19 9V4H5v16h7M9 9h6M9 13h3m2 4 2 2 5-6',
 grid:'M3.5 3.5h6.7v6.7H3.5zm10.3 0h6.7v6.7h-6.7zm0 10.3h6.7v6.7h-6.7zm-10.3 0h6.7v6.7H3.5z',
 split:'M3 4h18v16H3zm11 0v16m0-10.6h7M14 15h7',
 edit:'M4 20h4L21 7l-4-4L4 16zm10-14 4 4',
 reset:'M3 4v6h6M3 10a9 9 0 1 1 2 9',
 zoom:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
 image:'M3 4h18v16H3zm0 12 6-6 6 6 2-2 4 4m-4-10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
 route:'M6 6h10a3 3 0 1 1 0 6H8a3 3 0 1 0 0 6h10M7 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 x:'M6 6 18 18M18 6 6 18'
};
const ic=k=>'<svg class="jsq-ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+glyphs[k]+'"/></svg>';
function panel9(s,frames,p,examples){
 const filters=[...p.notes,...p.tokens.map(k=>k.replace(/机动车$/,v=>p.vehicleType||v).replace(/包$/,v=>p.bagType||v)),...p.neg.map(k=>'排除'+k)];
 return '<section class="jsq-query"><form class="jsq-form"><div class="jsq-line">'+ic('search')+'<input type="search" aria-label="描述要找的图片" placeholder="例如，西巷的黄色行李箱" maxlength="140" value="'+str(s.q)+'" name="query"><button class="jsq-primary" type="submit">检索图片</button></div>'+
 '<div class="jsq-examples"><strong>试试搜</strong><div>'+examples.map((q,i)=>'<button type="button" aria-pressed="'+(s.q===q)+'" data-q="'+i+'">'+str(q)+'</button>').join('')+'</div></div>'+
 '<div class="jsq-filters"><label>'+ic('pin')+'<select name="cam" aria-label="按点位筛选"><option value="">全部点位</option>'+[...new Set(frames.map(f=>f.cam))].map(c=>'<option '+(s.cam===c?'selected':'')+'>'+str(c)+'</option>').join('')+'</select></label><label>从 <input type="time" aria-label="开始时间" name="start" value="'+s.start+'"></label><label>至 <input type="time" aria-label="结束时间" name="end" value="'+s.end+'"></label><button type="button" data-clear>'+ic('reset')+'清空条件</button></div></form>'+
 '<details class="jsq-guide"><summary>可检索的条件与排序依据</summary>上衣、裤子、背包、手提包、行李箱、雨伞、轿车、公交车、货车、摩托车、自行车，可搭配颜色、点位和时间。帽子仅在已有标签时可检索。人伞只按空间邻近筛选，无法判断持握。外观结果按检测置信度与目标面积综合排序，同分按时间先后排列。仅筛选时空时按时间排列。</details>'+
 (p.err?'<div class="jsq-error" role="alert">'+str(p.err)+'</div>':filters.length?'<div class="jsq-matched" role="status"><b>匹配条件</b>'+filters.map(k=>'<em>'+str(k)+'</em>').join('')+'<small>同一目标需同时满足这些条件</small></div>':'')+'</section>';
}
function panel7(s,frames,list){
 const f=frames[s.ref],unique=new Set(list.map(r=>r.f.cam));
 return '<div class="jsq-split"><section class="jsq-refside"><div class="jsq-title"><b>'+ic('focus')+'参照图片</b><select aria-label="选择参照图片" data-ref>'+frames.map((f,i)=>'<option value="'+i+'" '+(s.ref===i?'selected':'')+'>'+pad(i+1)+' · '+str(f.cam)+' '+clock(f.t)+'</option>').join('')+'</select></div>'+
 '<div class="jsq-scene"><canvas aria-label="点击目标框或拖动框选完整目标" class="jsq-ref"></canvas></div><div class="jsq-chips jsq-targets">'+f.boxes.map((b,i)=>'<button type="button" title="'+str(safeTag(b)||b.kind)+'" aria-pressed="'+(b===s.box)+'" data-target="'+i+'">'+(i+1)+' '+str(b.kind)+'</button>').join('')+'</div>'+
 '<div class="jsq-draw"><label>手动框选<select aria-label="手动框选类别" data-kind>'+types.map(k=>'<option '+(s.kind===k?'selected':'')+'>'+k+'</option>').join('')+'</select></label><small>点选已有框，或在图中拖选完整目标</small></div></section>'+
 '<section class="jsq-mapside"><div class="jsq-title"><b>'+ic('route')+'候选轨迹</b><small>覆盖 '+unique.size+' 个点位 · 按时间排序</small></div>'+diagram(list,s.sel)+
 '<label class="jsq-th">相似度下限 <input type="range" aria-label="相似度下限" min="10" max="98" value="'+s.cut+'"><strong>'+s.cut+'%</strong></label><small>行人按框中下部的服装颜色和明暗分布比较。相似度仅用于排序，点位连线不能确认身份或实际路径。</small></section></div>';
}
function run(host,ctx){
 const canExport=ctx.canExport!==false;
 const guardExport=async()=>{
   if(!canExport||ctx.canExport===false){ctx.toast('当前账号没有导出权限');return false}
   try{const ok=await window.JA?.auditExport?.('检索图片');if(ok===false)throw Error('无权限');return true}
   catch{ctx.toast('无法完成导出审计，请检查当前账号');return false}
 };
 const {n,frames,index}=ctx,is7=Number(n)===7,bank=states[+is7];
 if(!frames.length){host.innerHTML='<div class="jsq-pane">请先导入图片</div>';return}
 let s=bank.get(frames);
 let ix=frames[index]?index:0;
 if(!s){
  s={preview:!is7&&window.innerWidth>=860,chosen:0,q:'',cam:'',start:'',end:'',cut:74,ref:ix,sel:ix,box:frames[ix].boxes[0],kind:'行人'};bank.set(frames,s);
 }
 if(!frames[s.ref])s.ref=ix;
 function go(){
   const ref=frames[s.ref];
   if(!s.custom&&(!ref.boxes.includes(s.box)||!types.includes(s.box?.kind)))s.box=ref.boxes.find(b=>types.includes(b.kind));
   const t=performance.now(),p=parse(s.q),list=is7?(s.box?similar(frames,s.ref,s.box,s.cut):[]):find(frames,s.q,s.cam,s.start,s.end),ms=Math.max(1,Math.ceil(performance.now()-t));
   if(!list.find(r=>r.i===s.sel)){s.sel=list[0]?.i??-1;s.chosen=0}
   const cur=list.find(r=>r.i===s.sel);if(cur&&!cur.matches[s.chosen])s.chosen=0;
   if(cur?.matches[s.chosen]&&s.chosen>0){
     cur.box=cur.matches[s.chosen];if(is7)cur.score=cur.box.score;
   }
   const source=f=>f.source||'本机图片';
   const empty=frames.map((f,i)=>f.boxes.length?null:i).filter(i=>i!==null);
   const missing=empty.length?'<div class="jsq-missing"><span>'+empty.length+' 张图片未检出可比较目标，已跳过外观匹配。</span><button data-fix="'+empty[0]+'">查看第 '+(empty[0]+1)+' 张</button></div>':'';
   const lock=canExport?'':' disabled title="当前账号没有导出权限"';
   const title='本机检索';
   const opened=!!cur&&s.preview,position=cur?list.indexOf(cur):-1;
   const card=(r,k)=>{
     const {f,i,box,score}=r;
     const match=str(safeTag(box)||box?.kind||'暂无目标标注');
     return '<article class="jsq-card '+(i===s.sel?'jsq-active':'')+'"><button type="button" data-card="'+i+'" aria-pressed="'+(opened&&i===s.sel)+'" aria-label="查看第 '+(k+1)+' 张图片，'+str(f.cam)+' '+clock(f.t)+'，'+match+'"><span class="jsq-frame"><canvas></canvas>'+
     (is7?'<span class="jsq-idx">'+(s.ref===i?'参照图':score+'%')+'</span>':'')+
     '<span class="jsq-zoom">'+ic('zoom')+'</span></span><span class="jsq-meta"><b>'+str(f.cam)+'</b><time>'+clock(f.t)+'</time></span><span class="jsq-tag" title="'+match+'">'+match+(r.count>1?' 等 '+r.count+' 个目标':'')+'</span></button>'+
     '<div class="jsq-actions"><button type="button" data-save="'+i+'"'+lock+' aria-label="导出第 '+(k+1)+' 张图片"'+(canExport?' title="导出原始文件，含原图元数据"':'')+'>'+ic('down')+'</button><button type="button" data-send="'+i+'" aria-label="第 '+(k+1)+' 张图片送复核" title="送复核">'+ic('review')+'</button></div></article>';
   };
   const detail=opened?'<section class="jsq-detail" aria-label="选中图片"><div class="jsq-viewhd"><b>'+ic('pin')+str(cur.f.cam)+'<time>'+clock(cur.f.t)+'</time></b><div><button type="button" data-move="-1" aria-label="上一张" '+(position===0?'disabled':'')+'>'+ic('prev')+'</button><span>'+(position+1)+' / '+list.length+'</span><button type="button" data-move="1" aria-label="下一张" '+(position===list.length-1?'disabled':'')+'>'+ic('next')+'</button><button type="button" aria-label="关闭预览" data-collapse>'+ic('x')+'</button></div></div>'+
     '<canvas></canvas><div class="jsq-credit">'+str(source(cur.f))+'　'+str(cur.f.name)+(cur.box?.derived?' · 含像素估色':'')+'</div>'+
     (cur.count>1?'<div class="jsq-chips jsq-objects"><small>同图目标</small>'+cur.matches.map((b,j)=>'<button type="button" data-obj="'+j+'" aria-pressed="'+(j===(s.chosen||0))+'">'+str(safeTag(b)||b.kind)+'</button>').join('')+'</div>':cur.box?'<div class="jsq-single">'+str(cur.box.kind)+(safeTag(cur.box)?'　'+str(safeTag(cur.box)):'')+'</div>':'')+
     (cur.box?'<div class="jsq-evidence">'+(is7?
       (s.ref===cur.i?'参照目标':('外观相似度 '+cur.box.score+'%　·　颜色分布重合 '+cur.box.colourSimilarity+'%'+(cur.box.kind==='行人'?'　·　分区重合 '+cur.box.layoutSimilarity+'%':'')))+(cur.box.ambiguousBody?'　·　暗光下车身近似，车型分类不一致':'')+'　仅比较外观，不判断身份':
       str(cur.box.method||'本机候选')+(cur.box.autoSearch?'　·　检测置信度 '+Math.round(100*cur.box.confidence)+'%':'')+(cur.box.tag?.includes('邻近')?'　·　人伞相邻，持握未确认':''))+'</div>':'')+
     '<div class="jsq-buttons"><button type="button" data-edit>'+ic('image')+'选为当前图</button><button type="button" data-fix="'+cur.i+'">'+ic('edit')+'校正标注</button><button type="button" data-current="save"'+lock+'>'+ic('down')+'导出图片</button><button type="button" class="jsq-review" data-current="send">'+ic('review')+'送复核</button></div></section>':'';
   const suggested=is7?[]:examplesFor(frames);
   host.innerHTML='<div class="jsq">'+missing+(is7?panel7(s,frames,list):panel9(s,frames,p,suggested))+
   '<div class="jsq-row"><div class="jsq-total" role="status"><b>'+(is7?'时间线':s.q||s.start||s.end||s.cam?'匹配图片':'全部图片')+' <strong>'+list.length+'</strong></b><small>共 '+frames.length+' 张　·　'+ms+' ms</small></div>'+(cur?'<div class="jsq-tools"><button type="button" data-view="grid" aria-label="图库平铺" title="图库平铺" aria-pressed="'+(!opened)+'">'+ic('grid')+'</button><button type="button" data-view="split" aria-label="分栏预览" title="分栏预览" aria-pressed="'+opened+'">'+ic('split')+'</button><button type="button" data-sheet'+lock+'>'+ic('down')+'导出结果总览</button></div>':'')+'</div>'+
   (cur?'<div class="jsq-results'+(opened?' jsq-opened':'')+'">'+detail+'<div class="jsq-grid">'+list.map(card).join('')+'</div></div>':'<div class="jsq-empty">'+ic('search')+'<b>'+(is7?'未找到可比较的目标':p.err?'检索条件待调整':'没有符合条件的图片')+'</b><span>'+(is7?'请切换参照图或选择其他自动候选。目标过小或缺少像素时无法比较。':'请调整时间范围、点位或描述。')+'</span>'+(!is7?'<button type="button" data-clear>清空条件</button>':'')+'</div>')+
   (!is7?'<div class="jsq-note">按本机标签和框内颜色匹配，颜色可能来自像素估计。未标注配件不代表没有佩戴。</div>':'')+'</div>';
   const $=q=>host.querySelector(q),$$=q=>Array.from(host.querySelectorAll(q)),on=(q,f)=>{for(let el of $$(q))el.onclick=()=>f(el)};
   if(opened)paint($('.jsq-detail canvas'),cur.f,cur.box,false,1350);
   $$('.jsq-card canvas').forEach((c,k)=>paint(c,list[k].f,list[k].box,false,600));
   // Keep the chosen thumbnail visible after a re-render or keyboard navigation.
   if(opened){
     const grid=$('.jsq-grid'),active=$('.jsq-active');
     if(grid&&active&&grid.scrollHeight>grid.clientHeight+1){
       const lastVisible=active.offsetTop+active.offsetHeight;
       if(lastVisible>grid.clientHeight)grid.scrollTop=lastVisible-grid.clientHeight+3;
     }
   }
   on('[data-fix]',el=>{if(ctx.edit)ctx.edit(+el.dataset.fix);else ctx.select(+el.dataset.fix)});
   on('[data-obj]',el=>{s.chosen=+el.dataset.obj;go()});
   on('[data-edit]',()=>{ctx.select(cur.i);ctx.toast('已选中该图片，可在上方调整标注')});
   const reveal=(i,focus=false)=>{
     s.preview=true;s.sel=i;s.chosen=0;go();
     const detail=$('.jsq-detail');
     if(detail){
       if(focus)detail.querySelector('[data-collapse]').focus({preventScroll:true});
       if(detail.getBoundingClientRect().top<90||detail.getBoundingClientRect().bottom>window.innerHeight)detail.scrollIntoView({block:'start'});
     }
   };
   on('[data-view]',el=>{s.preview=el.dataset.view==='split';go()});
   on('[data-collapse]',()=>{s.preview=false;go();$('.jsq-active [data-card]')?.focus({preventScroll:true});$('.jsq-active')?.scrollIntoView({block:'nearest'})});
   on('[data-card]',el=>reveal(+el.dataset.card,true));
   on('[data-map]',el=>reveal(+el.dataset.map));
   for(const pin of $$('[data-map]')){
     pin.setAttribute('tabindex','0');pin.setAttribute('role','button');pin.setAttribute('aria-label','查看'+frames[+pin.dataset.map].cam+'首张候选图');
     pin.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();reveal(+pin.dataset.map,true)}};
   }
   const move=d=>{
     const nxt=list[position+d];if(!nxt)return;
     s.sel=nxt.i;s.chosen=0;go();
     const btn=$('[data-move="'+d+'"]:enabled')||$('[data-move]:enabled');btn?.focus({preventScroll:true});
   };
   on('[data-move]',el=>move(+el.dataset.move));
   on('[data-current]',el=>$('[data-'+el.dataset.current+'="'+cur.i+'"]')?.click());
   if(opened)$('.jsq-detail').onkeydown=e=>{
     if(e.key==='Escape')$('[data-collapse]').click();
     else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
   };

   on('[data-sheet]',async()=>{if(!await guardExport())return;
    const sheet=document.createElement('canvas'),cols=Math.min(3,list.length),rows=Math.ceil(list.length/cols);
    sheet.width=cols*422+18;sheet.height=rows*282+74;
    const g=sheet.getContext('2d');g.fillStyle='#f3f5f9';g.fillRect(0,0,sheet.width,sheet.height);
    g.font='bold 18px sans-serif';g.fillStyle='#202944';g.fillText(title+' · '+(is7?'外观候选':'检索图片')+'  /  '+list.length+' 张     仅供本机人工复核',18,36);
    for(const [k,{f,box,score}] of list.entries()){
      const x=18+(k%cols)*422,y=58+Math.floor(k/cols)*282;
      g.fillStyle='#fff';g.fillRect(x,y,404,264);
      const w=f.img.naturalWidth||f.img.width,h=f.img.naturalHeight||f.img.height,scale=Math.min(404/w,222/h);
      const dw=w*scale,dh=h*scale,dx=x+(404-dw)/2,dy=y+(222-dh)/2;
      g.drawImage(f.img,dx,dy,dw,dh);
      if(box){g.lineWidth=2;g.strokeStyle='#0ae3bc';g.strokeRect(dx+(box.x-box.w/2)*dw,dy+(box.y-box.h/2)*dh,box.w*dw,box.h*dh)}
      g.fillStyle='#242f4b';g.font='15px sans-serif';g.fillText(pad(k+1)+'   '+f.cam+'   '+clock(f.t)+'   '+(is7?score+'%   ':'')+(safeTag(box)||box?.kind||''),x+10,y+249,382);
    }
    sheet.toBlob(blob=>{
      if(!blob){ctx.toast('图片过大，请缩小检索范围');return}
      const link=document.createElement('a');link.download='T01-'+(is7?'07':'09')+'-检索总览.png';
      link.href=URL.createObjectURL(blob);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);ctx.toast('已导出总览图，请仅留在本机');
    });
   });
   on('[data-save]',async el=>{
     const i=+el.dataset.save,f=frames[i],original=ctx.originalFor?.(f);
     if(!original||!f.hash)return ctx.toast('当前原图不可用，请重新导入原始文件');
     try{
       const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await original.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
       if(hash!==f.hash)return ctx.toast('图片与导入记录不符，请核对原图');
       if(!el.isConnected||!await guardExport()||!el.isConnected)return;
       const link=document.createElement('a'),suffix={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[original.type];
       if(!suffix)throw Error();
       link.download='T01-'+(is7?'07':'09')+'-'+(i+1)+'-'+f.cam+'-'+clock(f.t).replaceAll(':','')+'.'+suffix;
       link.href=URL.createObjectURL(original);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
       ctx.toast('已校验并导出原始文件，保留原有元数据，请仅留在本机');
     }catch{ctx.toast('无法读取原始文件，请核对来源并重新导入')}
   });
   on('[data-send]',el=>{
    const i=+el.dataset.send,r=list.find(x=>x.i===i);
    ctx.send(i,is7?'相似外观候选':'描述检索候选',(is7?'参照 '+ref.cam+' '+clock(ref.t)+' · 外观相似度 '+r.score+'%':'检索条件 '+([s.cam,s.start&&'从 '+s.start,s.end&&'到 '+s.end,...p.notes,...p.tokens,...p.neg.map(x=>'排除'+x)].filter(Boolean).join('、')||'全部图片'))+' · '+r.f.cam+' '+clock(r.f.t)+' · '+(safeTag(r.box)||r.box?.kind||'未标注')+' · 请人工核对');
   });
   if(!is7){
     let frm=$('.jsq-form');
     const submit=()=>{let f=new FormData(frm);s.q=f.get('query').trim();s.cam=f.get('cam');s.start=f.get('start');s.end=f.get('end');s.sel=-1;s.chosen=0;go()};
     frm.onsubmit=e=>{e.preventDefault();submit()};
     for(let el of $$('.jsq-filters select,.jsq-filters input'))el.onchange=submit;
     on('[data-clear]',()=>{frm.reset();for(let el of $$('.jsq-form select,.jsq-form input'))el.value='';submit()});
     on('[data-q]',el=>{frm.elements.query.value=suggested[+el.dataset.q];submit()});
     return;
   }
   let cv=$('.jsq-ref');paint(cv,ref,s.box,true);
   cv.style.width='min(100%,'+(100*cv.width/cv.height)+'cqh)';
   function choose(box,custom=false){s.box=box;s.custom=custom;s.sel=s.ref;s.chosen=0;s.preview=false;if(box)s.kind=box.kind;go()}
   $('[data-ref]').onchange=e=>{s.ref=+e.target.value;s.box=frames[s.ref].boxes[0];s.sel=s.ref;s.chosen=0;s.custom=false;s.preview=false;go()};
   on('[data-target]',el=>{const b=ref.boxes[+el.dataset.target];if(types.includes(b.kind))choose(b);else ctx.toast('请选择完整直立行人或可见物品框')});
   $('[data-kind]').onchange=e=>s.kind=e.target.value;
   $('.jsq-th input').oninput=e=>$('.jsq-th strong').textContent=e.target.value+'%';
   $('.jsq-th input').onchange=e=>{s.cut=+e.target.value;go()};
   let start=null;
   const xy=e=>{let r=cv.getBoundingClientRect(),clamp=v=>Math.min(1,Math.max(v,0));return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)}};
   const boxFor=e=>{let end=xy(e);return {kind:s.kind,x:(start.x+end.x)/2,y:(start.y+end.y)/2,w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y),tag:'手动框选'}};
   cv.onpointerdown=e=>{start=xy(e);cv.setPointerCapture(e.pointerId)};
   cv.onpointermove=e=>{if(start)paint(cv,ref,boxFor(e),true)};
   cv.onpointercancel=()=>{start=null;paint(cv,ref,s.box,true)};
   cv.onpointerup=e=>{
    if(!start)return;const b=boxFor(e);start=null;
    if(b.w>.018&&b.h>.03){choose(b,true);return}
    let hit=ref.boxes.filter(z=>types.includes(z.kind)&&Math.abs(z.x-b.x)<=z.w/2&&Math.abs(z.y-b.y)<=z.h/2).sort((a,b)=>a.w*a.h-b.w*b.h)[0];
    if(hit)choose(hit);else{paint(cv,ref,s.box,true);ctx.toast('请点击目标框，或拖动选择完整目标')}
   };
 }
 go();
}
window.showSearch=run;
})();

