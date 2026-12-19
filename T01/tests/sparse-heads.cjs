'use strict';
// Small synthetic examples cover the low-confidence branch. No measured
// accuracy is inferred from these regression fixtures.
const assert=require('node:assert/strict');
global.window=global;
global.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8Array(640*640*4)})})})};
global.ort={Tensor:class {dispose(){}}};
global.location={hostname:'',protocol:'file:'};
let raw=[],score=.46;
let ix=0;
global.neuralSession=async()=>({run:async()=>({
 scores:{data:[ix++%5===0?score:0],dispose(){}},
 boxes:{data:[.5,.5,.09,.11],dispose(){}}
})});
global.realDetections=async()=>raw;
global.detOverlap=()=>0;
global.scanDenseRiders=async()=>null;
require('../photoengine.js');
(async()=>{
 const im={width:1200,height:790};
 // Only the full-view probe responds. A body can corroborate the weak head.
 const n=async()=> (await runPhoto(im,1,false)).boxes;
 assert.equal((await n()).length,0);
 raw=[{label:'person',score:.85,x:.5,y:.61,w:.15,h:.34}];
 const heads=await n();
 assert.equal(heads.length,1);
 assert.equal(heads[0].label,'head');
 raw=[{label:'person',score:.09,x:.5,y:.61,w:.15,h:.34}];
 assert.equal((await n()).length,0);
 raw=[];score=.87;
 assert((await n()).length>=1);
 global.scanDenseRiders=async()=>({total:50,refined:55});
 global.denseHeadPoints=async()=>{throw Error('simulated failure')};
 const result=await runPhoto(im,1,false);
 assert(result.boxes.length>=1&&result.density.pointFailure);
 assert(result.note.includes('远景点定位失败'));
 console.log('Weak isolated responses, supported heads and fallback checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1});

