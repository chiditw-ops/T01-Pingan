/* Fixed local tensor protocol. No remote endpoints or filename lookup. */
(()=>{
'use strict';
const spec={
 points:['image','points',[1,5120,3]],
 density:['serving_default_args_0','serving_default_output_0_output',[1,1,64,64]],
 yolox:['images','output',[1,8400,85]],clip:['pixel_values','image_embeds',[1,512]],
 pose:['input','output_0',[1,1,17,3]],crowd:['pixel_values','scores',[1,300,5]]
};
const local=window.T01Native===true&&location.protocol==='http:'&&location.hostname==='127.0.0.1';
const cache=new Map();
window.neuralSession=name=>{
 if(!cache.has(name))cache.set(name,makeSession(name).catch(e=>{cache.delete(name);throw e}));
 return cache.get(name)
};
async function makeSession(name){
 if(!Object.hasOwn(spec,name))throw Error('无法识别模型类型');
 if(!local)return ort.InferenceSession.create(await window.neuralWeights(name),{executionProviders:['wasm'],graphOptimizationLevel:'all'});
 const [input,output,shape]=spec[name];
 return {inputNames:[input],outputNames:name==='crowd'?['scores','boxes']:[output],async run(feeds){
  const inputData=feeds[input].data;
  const headers={'X-JA':'1','Content-Type':'application/octet-stream'};
  if(name==='crowd'&&inputData instanceof Uint8Array)headers['X-T01-Pixels']='rgb8';
  const sparse=name==='yolox'&&inputData instanceof Uint8Array;
  if(sparse)headers['X-T01-Pixels']='bgr8';
  let arr;
  for(let turn=0;turn<3;turn++){
   if(turn)await new Promise(done=>setTimeout(done,turn===1?120:380));
   try{
    const ret=await fetch('/api/vision/'+name,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers,body:inputData,signal:AbortSignal.timeout(45000)});
    if(ret.status===429&&turn<2){await ret.arrayBuffer();continue}
    if(!ret.ok)throw Error(ret.status===403?'请确认本机登录和操作权限。':ret.status===429?'本机分析繁忙，请稍后再试。':'本机视觉服务异常，请检查模型和启动窗口。');
    arr=new Float32Array(await ret.arrayBuffer());break
   }catch(e){
    if(e.name==='TimeoutError')throw Error('本机分析超时，请检查启动窗口后重试。');
    if(!(e instanceof TypeError))throw e;
    if(turn===2)throw Error('本机连接中断，已重试两次。请确认启动窗口仍在运行，再重新导入。')
   }
  }
  if(sparse){
   const n=arr[0],err='本机检测候选数据异常';
   if(!Number.isInteger(n)||n<0||n>8400||arr.length!==1+n*86)throw Error(err);
   const dense=new Float32Array(8400*85);
   for(let j=1,prev=-1;j<arr.length;j+=86){
    const idx=arr[j];if(!Number.isInteger(idx)||idx<=prev||idx>=8400)throw Error(err);
    dense.set(arr.subarray(j+1,j+86),idx*85);prev=idx
   }
   arr=dense
  }
  if(arr.length!==shape.reduce((a,b)=>a*b))throw Error('本机视觉输出不完整');
  if(name==='crowd'){
   const s=new Float32Array(300),b=new Float32Array(1200);
   for(let i=0;i<300;i++){s[i]=arr[5*i];b.set(arr.subarray(5*i+1,5*i+5),4*i)}
   return {scores:new ort.Tensor('float32',s,[1,300,1]),boxes:new ort.Tensor('float32',b,[1,300,4])}
  }
  return {[output]:new ort.Tensor('float32',arr,shape)}
 }}
};
})();
