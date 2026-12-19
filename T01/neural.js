/* On-device COCO detector. The detector accepts decoded pixels and a task ID only. */
(()=>{
'use strict';
const names='person bicycle car motorcycle airplane bus train truck boat traffic_light fire_hydrant stop_sign parking_meter bench bird cat dog horse sheep cow elephant bear zebra giraffe backpack umbrella handbag tie suitcase frisbee skis snowboard sports_ball kite baseball_bat baseball_glove skateboard surfboard tennis_racket bottle wine_glass cup fork knife spoon bowl banana apple sandwich orange broccoli carrot hot_dog pizza donut cake chair couch potted_plant bed dining_table toilet tv laptop mouse remote keyboard cell_phone microwave oven toaster sink refrigerator book clock vase scissors teddy_bear hair_drier toothbrush'.split(' ');
window.weight64=Object.create(null);
const active=new Map();
function unpack(key){
 if(!['wasm','yolox','clip','pose','crowd','density','points'].includes(key))throw Error('未配置的模型');
 if(active.has(key))return active.get(key);
 const work=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src='model/'+key+'.js';
   script.onerror=()=>reject(Error('未能载入本机模型 '+key+'。请检查解压目录并重试。'));
   script.onload=()=>{try{
      const s=window.weight64[key];delete window.weight64[key];script.remove();
      if(!s)throw Error('权重缺失 '+key);
      if(Uint8Array.fromBase64)return resolve(Uint8Array.fromBase64(s));
      const out=new Uint8Array(Math.ceil(s.length/4)*3);let i=0;
      for(let p=0;p<s.length;p+=262144){const chunk=atob(s.slice(p,p+262144));for(let j=0;j<chunk.length;j++)out[i++]=chunk.charCodeAt(j)}
      resolve(out.subarray(0,i));
   }catch(err){reject(err)}};
   document.head.appendChild(script);
 }).finally(()=>active.delete(key));active.set(key,work);return work
}
let configured,detector;
window.neuralWeights=async key=>{
 if(!window.ort||!window.WebAssembly)throw Error('需要开启 WebAssembly 的新版 Edge 或 Chrome。');
 if(!configured)configured=unpack('wasm').then(bytes=>{
   ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmBinary=bytes;ort.env.logLevel='error'
 }).catch(e=>{configured=null;throw e});
 await configured;return unpack(key)
};
function model(){
 if(!detector)detector=(window.neuralSession?window.neuralSession('yolox'):window.neuralWeights('yolox').then(bytes=>ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'}))).catch(err=>{detector=null;throw err});
 return detector
}
const size=640,N=size*size,canvas=document.createElement('canvas');canvas.width=canvas.height=size;
const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
function overlap(a,b){
 let iw=Math.min(a.x+a.w/2,b.x+b.w/2)-Math.max(a.x-a.w/2,b.x-b.w/2);
 if(iw<=0)return 0;
 let ih=Math.min(a.y+a.h/2,b.y+b.h/2)-Math.max(a.y-a.h/2,b.y-b.h/2);
 if(ih<=0)return 0;
 return iw*ih/(a.w*a.h+b.w*b.h-iw*ih)
}
function dedup(items,limit=.5){
 const kept=[];for(const d of items.sort((a,b)=>b.score-a.score)){
  if(kept.some(p=>(p.label===d.label||['car','bus','truck'].includes(p.label)&&['car','bus','truck'].includes(d.label)||['bicycle','motorcycle'].includes(p.label)&&['bicycle','motorcycle'].includes(d.label))&&overlap(p,d)>limit))continue;
  kept.push(d);if(kept.length>=500)break
 }
 return kept
}
async function pass(img,opt={}){
 const session=await model(), W=img.width,H=img.height;
 const {sx=0,sy=0,sw=W,sh=H,flip=false,rotate=false,floor=.055}=opt;
 const r=size/Math.max(sw,sh),nw=Math.floor(sw*r),nh=Math.floor(sh*r);
 ctx.fillStyle='rgb(114,114,114)';ctx.fillRect(0,0,size,size);ctx.save();
 if(rotate){ctx.translate(0,nw);ctx.rotate(-Math.PI/2)}else if(flip){ctx.translate(nw,0);ctx.scale(-1,1)}
 ctx.drawImage(img,sx,sy,sw,sh,0,0,nw,nh);ctx.restore();
 const compact=window.T01Compact===1&&window.T01Native===true&&location.protocol==='http:'&&location.hostname==='127.0.0.1'&&floor>=.01;
 const rgb=ctx.getImageData(0,0,size,size).data, data=compact?new Uint8Array(N*3):new Float32Array(N*3);
 for(let i=0,k=0;i<N;i++,k+=4){data[i]=rgb[k+2];data[N+i]=rgb[k+1];data[N*2+i]=rgb[k]}
 const tensor=new ort.Tensor(compact?'uint8':'float32',data,[1,3,size,size]);
 const out=(await session.run({images:tensor})).output;const rows=out.data,found=[];
 if(rows.length!==8400*85)throw Error('检测模型输出格式不匹配');
 let k=0;
 for(const stride of [8,16,32]){
  const L=size/stride;
  for(let y=0;y<L;y++)for(let x=0;x<L;x++,k+=85){
   const obj=rows[k+4];if(obj<floor)continue;
   let label=0,p=0;for(let j=0;j<80;j++)if(rows[k+5+j]>p){label=j;p=rows[k+5+j]}
   const score=p*obj;if(score<floor)continue;
   let cx=(x+rows[k])*stride,cy=(y+rows[k+1])*stride,tw=stride*Math.exp(rows[k+2]),th=stride*Math.exp(rows[k+3]);
   if(rotate){[cx,cy]=[nw-cy,cx];[tw,th]=[th,tw]}else if(flip)cx=nw-cx;
   if(cx<0||cy<0||cx>nw||cy>nh)continue;
   const x1=(sx+Math.max(0,cx-tw/2)/nw*sw)/W,x2=(sx+Math.min(nw,cx+tw/2)/nw*sw)/W,
         y1=(sy+Math.max(0,cy-th/2)/nh*sh)/H,y2=(sy+Math.min(nh,cy+th/2)/nh*sh)/H;
   if((x2-x1)*W<3||(y2-y1)*H<3)continue;
   found.push({label:names[label],score,x:(x1+x2)/2,y:(y1+y2)/2,w:x2-x1,h:y2-y1,...(rotate?{rotated:true}:{}),...(sw!==W||sh!==H?{tile:true}:{})})
  }
 }
 tensor.dispose?.();out.dispose?.();return dedup(found,.48)
}
function crop(img,cx,cy,s){
 const w=Math.min(img.width,s),h=Math.min(img.height,s);
 return {sx:Math.max(0,Math.min(img.width-w,cx-w/2)),sy:Math.max(0,Math.min(img.height-h,cy-h/2)),sw:w,sh:h}
}
window.realDetections=async function(img,n,shared){
 const get=(id,options)=>shared?shared.once(id,()=>pass(img,options)):pass(img,options);
 let raw=await get('objects');
 if(n===3)return [...raw,...(await pass(img,{rotate:true})).filter(a=>a.label==='person')];
 if([7,9].includes(n))raw=dedup([...raw,...await get('objects-mirror',{flip:true})],.55);
 if(n===6){
  const person=raw.find(o=>o.label==='person'&&o.score>.32&&o.h>.31);
  const z=person?crop(img,person.x*img.width,Math.min(.95,person.y+.32*person.h)*img.height,Math.max(.4*img.height,.77*person.w*img.width)):crop(img,.5*img.width,.52*img.height,.7*Math.min(img.height,img.width));
  const detail=await pass(img,z);
  raw=dedup([...raw,...detail.filter(b=>['knife','umbrella','fork','spoon','scissors','baseball_bat'].includes(b.label))],.38)
 }
 return raw
};
window.yoloPass=pass;window.mergeDetections=dedup;window.detOverlap=overlap;
})();
