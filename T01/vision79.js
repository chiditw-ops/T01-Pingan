/* Clothing cues for local still-image retrieval only.
   This module receives pixels and geometric candidates, no external annotations or paths.
   All colour/shape labels are uncalibrated proposals for manual review. */
(()=>{
'use strict';
const hues='黑白灰红橙黄绿青蓝紫粉棕';
function colour(r,g,b){
 const v=Math.max(r,g,b),delta=v-Math.min(r,g,b);
 if(v<67||(v<85&&delta<=44))return '黑';
 if(delta<22||delta/v<.145)return v>185?'白':'灰';
 const h=((r===v?(g-b)/delta:g===v?(b-r)/delta+2:(r-g)/delta+4)+6)%6*60;
 return h<14||h>=344?'红':h<37?(v<144?'棕':'橙'):h<70?'黄':h<175?'绿':h<197?'青':h<258?'蓝':h<306?'紫':'粉';
}
function best(v){
 let k='',max=0;
 for(const c of hues)if((v[c]||0)>max){max=v[c];k=c}
 return [k,max];
}
function add(v,k,count=1){if(k)v[k]=(v[k]||0)+count}
function clothing(tone,b){
 // Horizontal runs through the torso. A carried panel is plausible only when
 // the same contrasting sleeve colour appears on both sides in adjacent rows.
 const torso={},pants={},panelRuns=new Map();
 for(let row=-16;row<8;row++){
  let line=[];
  for(let j=-38;j<=38;j++){
   const col=tone(j/100,row/100);line.push(col);
   if(Math.abs(j)<22)add(torso,col);
  }
  let i=0;
  while(i<line.length){
   const k=line[i];let j=i+1;
   while(j<line.length&&line[j]===k)j++;
   if(k&&i<38&&j>=38&&j-i>=14&&j-i<=57&&i>=3&&line.length-j>=3){
    const left={},right={};
    for(let t=1;t<=12;t++){add(left,line[i-t]);add(right,line[j-1+t])}
    const [a,u]=best(left),[z,v]=best(right);
    if(a&&a===z&&a!==k&&u>=4&&v>=4&&a!=='灰'){
      const key=a+k,rs=panelRuns.get(key)||[];
      rs.push([row,i,j]);panelRuns.set(key,rs)
    }
   }
   i=j;
  }
 }
 let [shirt,count]=best(torso),bag='',longest=0;
 for(const [key,rs] of panelRuns){
  if(rs.length<8)continue;
  let run=1;
  for(let i=1;i<rs.length;i++){
   const a=rs[i-1],z=rs[i];
   run=z[0]-a[0]<=3&&Math.abs(z[1]-a[1])<=5&&Math.abs(z[2]-a[2])<=5?run+1:1;
   if(run>=8&&run>longest){longest=run;shirt=key[0];bag=key[1]}
  }
 }
 for(let y=12;y<32;y++)for(let x=-9;x<=9;x++)add(pants,tone(x/100,y/100));
 let [bottom,num]=best(pants);
 if(shirt&&(bag||count>516))b.layers79={shirt,bag,bottom:num>=200?bottom:''};
 const cues=[];
 if(shirt&&(bag||count>330))cues.push(shirt+'色上衣');
 if(bag)cues.push(bag+'色双肩包');
 if(num>=200)cues.push(bottom+'色长裤');
 // Only a high-contrast, bright horizontal hat brim near the top edge.
 // No face localisation, facial descriptor, template or identity association.
 if(!bag){
  let lines=0;
  for(let row=-55;row<-36;row++){
   let span=0,max=0;
   for(let x=-26;x<=26;x++){
    if(tone(x/100,row/100)==='白'){span++;max=Math.max(max,span)}else span=0
   }
   if(max>=24&&max<=48)lines++;
  }
  if(lines>=4)cues.push('白色帽子');
 }
 // A low-margin HOG detection on a sign or post may have a mostly
 // uniform top but no coherent lower region, or vice versa. Do not promote
 // those weak windows unless two spatially distinct cues agree.
 if(!bag&&Number.isFinite(b.confidence)&&b.confidence<.70&&(count<=516||num<200))b.weak79=true;
 if(cues.length)b.tag=cues.join(' ');
}
function objectTone(tone,b){
 const bike=b.kind==='非机动车',v={};
 for(let row=-25;row<21;row++)for(let x=-34;x<=34;x++){
  const k=tone(x/100,row/100);
  if(!k)continue;
  // Exclude wheels and shadows when looking for a painted panel.
  add(v,k,bike&&'黑灰白'.includes(k)?.075:1);
 }
 const [k,n]=best(v);
 if(k&&n>(bike?180:830))b.tag=k+'色'+b.kind;
}
// Estimate a white point from a high percentile of bright neutral pixels only.
// Skip flat scenes, extreme darkness and frames without enough neutral evidence.
function exposure(pixels){
 const hist=new Uint32Array(256);
 let total=0,neutral=0;
 for(let j=0;j<pixels.length;j+=28){
  if(pixels[j+3]<180)continue;
  const mx=Math.max(pixels[j],pixels[j+1],pixels[j+2]),mn=Math.min(pixels[j],pixels[j+1],pixels[j+2]);
  total++;
  if(mx-mn<=Math.max(12,mx*.15)){hist[mx]++;neutral++}
 }
 if(neutral<Math.max(180,total*.04))return 1;
 function percentile(q){
  let left=neutral*q;for(let v=0;v<256;v++){left-=hist[v];if(left<=0)return v}
  return 255;
 }
 const white=percentile(.986);
 return white>=110&&white<205&&white-percentile(.1)>55?Math.min(1.65,240/white):1;
}
window.improve79=async function(source,people,extras,level,merge,project,scan){
 const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
 if(!w||!h)return;
 const c=document.createElement('canvas'),scale=Math.min(1,1280/Math.max(w,h));
 c.width=Math.round(w*scale)||1;c.height=Math.round(h*scale)||1;
 const g=c.getContext('2d',{willReadFrequently:true});
 if(level&&merge){
  const flipped=[];
  g.save();g.translate(c.width,0);g.scale(-1,1);g.drawImage(source,0,0,c.width,c.height);g.restore();
  const scales=[];
  for(let s=648;s>=128;s=Math.floor(s/1.14))scales.push(s);
  await scan(c,scales,.30,flipped);
  for(const b of merge(flipped,48,.45)){
   b.x=1-b.x;
   if(!people.some(a=>Math.abs(a.x-b.x)<(a.w+b.w)*.32&&Math.abs(a.y-b.y)<(a.h+b.h)*.35)&&people.length<96)people.push(b);
  }
 }
 g.clearRect(0,0,c.width,c.height);g.drawImage(source,0,0,c.width,c.height);
 const pixels=g.getImageData(0,0,c.width,c.height).data;
 const gain=exposure(pixels);
 const tone=b=>(u,v)=>{
  const x=Math.floor((b.x+b.w*u)*c.width),y=Math.floor((b.y+b.h*v)*c.height);
  if(x<0||y<0||x>=c.width||y>=c.height)return '';
  const j=(y*c.width+x)*4;
  return pixels[j+3]<180?'':colour(Math.min(255,pixels[j]*gain),Math.min(255,pixels[j+1]*gain),Math.min(255,pixels[j+2]*gain))
 };
 for(const b of people)clothing(tone(b),b);
 // A bag can obscure the torso and make a narrow set of detector scales miss
 // a person. Rescan halfway between the existing scales; require agreement
 // with the two-sleeve panel test, and never replace a primary detection.
 if(level&&merge){
   const intermediate=[];
   const scales=[];
   for(let s=608/Math.sqrt(1.14);s>=128;s/=1.14)scales.push(Math.round(s));
   await scan(source,scales,.42,intermediate);
   for(const b of merge(intermediate,48,.45)){
     if(people.length>=96)break;
     if(people.some(a=>Math.abs(a.x-b.x)<(a.w+b.w)*.32&&Math.abs(a.y-b.y)<(a.h+b.h)*.35))continue;
     clothing(tone(b),b);
     if(b.layers79?.bag){b.method='HOG · 夹层尺度与肩包轮廓';people.push(b)}
   }
 }
 for(let i=people.length-1;i>=0;i--)if(people[i].weak79)people.splice(i,1);
 for(const b of extras)if(['非机动车','行李箱'].includes(b.kind)||(gain>1&&b.kind==='机动车'))objectTone(tone(b),b);
 // Reject a putative rolling suitcase wholly inside the upper half of
 // an upright person. It is typically a garment panel or an overlapping sign.
 for(let i=extras.length-1;i>=0;i--){
  const b=extras[i];
  if(b.kind==='行李箱'&&people.some(a=>b.w<a.w*.95&&b.h<a.h*.54&&Math.abs(a.x-b.x)<a.w*.32&&b.y<a.y+.02*a.h&&b.y>a.y-.48*a.h))extras.splice(i,1)
 }
};
})();
