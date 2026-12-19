'use strict';
// These artificial tensors check invariants, never field accuracy.
global.window=global;
const assert=require('node:assert/strict');
require('../points.js');
require('../density.js');
const evaluate=require('../rules.js');
const img={width:512,height:512},full={x:0,y:0,w:1,h:1};
function field(value){return {...full,cells:new Float32Array(4096).fill(value)}}
const density={coarse:field(.10),fine:field(.20),refined:75};
let calls=0,mode='normal',released=0;
global.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8Array(256*256*4)})})})};
global.ort={Tensor:class {constructor(_,values){this.data=values}dispose(){released++}}};
global.neuralSession=async name=>{
 assert.equal(name,'points');
 return {async run({image}){
  calls++;
  assert.equal(image.data.length,3*256*256);
  const data=new Float32Array(5120*3);
  if(mode==='bad')data[0]=NaN;
  if(mode==='normal'){
   for(let i=0;i<8;i++)data.set([120,56+i*10,.87],i*3);
   data.set([120,56,.9],24);  // duplicated point
   data.set([5,240,.99],27);  // isolated glint
   data.set([260,130,.99],30);// outside the image
   data.set([120,142,.44],33);// weak
  }
  return {points:{data,dispose(){released++}}}
 }}
};
const cache=new Map(),shared={once(key,run){if(!cache.has(key))cache.set(key,run());return cache.get(key)}};
(async()=>{
 const heads=[{x:56/256,y:120/256,w:.035,h:.035,kind:'行人',confidence:.83}];
 assert.equal((await denseHeadPoints(img,heads,{...density,fine:field(0)})).length,1);
 assert.equal(calls,0);
 const list=await denseHeadPoints(img,heads,density,shared);
 assert.equal(list.length,8);
 assert.equal(list.filter(o=>o.method==='PET').length,7);
 assert.equal(heads.length,1);
 const again=await denseHeadPoints(img,heads,density,shared);
 assert.deepEqual(again,list);
 assert.equal(calls,2); // both polarities shared across tasks, no summation
 const frame={boxes:list,density,t:5,cam:'A',day:'d'};
 const zone={x:0,y:0,w:.32,h:1};
 const q=evaluate(1,[frame],0,{zone}).quality;
 assert.equal(q.remote,7);assert.equal(q.total,8);assert.equal(q.inside,3);
 assert.equal(q.density.all.coarse,410);
 const event=evaluate(5,[frame,{...frame,t:25}],1,{zone:full,min:2,stay:10});
 assert.equal(event.alert,false);assert.equal(event.gather.blocked,true);
 mode='zero';
 assert.deepEqual(await denseHeadPoints(img,heads,{...density,refined:180}),heads);
 assert.equal(calls,5);
 mode='bad';
 await assert.rejects(denseHeadPoints(img,heads,density),/输出异常/);
 assert.equal(released,calls*2);
 console.log('Point rejection, suppression, sharing, ROI and non-tracking checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1});

