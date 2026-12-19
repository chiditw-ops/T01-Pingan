"""Convert the fixed PET checkpoint to the 256 x 256 CPU graph used by T01."""
import base64, hashlib, sys, zlib
from pathlib import Path
import numpy as np
import onnx
from onnx import numpy_helper as nh, helper as oh, TensorProto as T
from safetensors.numpy import load_file
src=Path(sys.argv[1])
if hashlib.sha256(src.read_bytes()).hexdigest()!='ab940304e869fff4afe92dd8c2ebff798603ce18f4548e0435aa923bf4f15f39':
 raise ValueError("PET checkpoint checksum mismatch")
d=load_file(str(src))
H=W=256
fp16=True
# Freeze the 1D sine/cosine tables to avoid CPU-specific rounding in the ONNX digest.
tables=zlib.decompress(base64.b64decode(Path(__file__).with_name("pet_positions.b64").read_bytes()))
positions=np.frombuffer(tables,dtype="<f4").reshape(128,128)
nodes=[];consts=[];known={}
def op(kind,*xs,**kwa):
 name='v'+str(len(nodes))
 nodes.append(oh.make_node(kind,list(xs),[name],name=name,**kwa))
 return name
def constant(data,typ='f',weight=False):
 a=np.array(data,dtype=typ)
 half=fp16 and weight and a.size>512
 if half:a=a.astype(np.float16)
 key=hashlib.sha256(a.tobytes()+bytes(str(a.shape)+a.dtype.str,'ascii')).digest()
 if key in known:return known[key]
 name='k'+str(len(consts))
 consts.append(nh.from_array(a,name))
 if half:name=op('Cast',name,to=T.FLOAT)
 known[key]=name
 return name
def param(key): return constant(d[key],weight=True)
def tr(x,*perm):return op('Transpose',x,perm=perm)
def view(x,*shape):return op('Reshape',x,constant(shape,'int64'))
def relu(x):return op('Relu',x)
def add(a,b):return op('Add',a,b)
def mul(a,b):return op('Mul',a,b)
def proj(x,k):
 return add(op('MatMul',x,constant(d[k+'.weight'].T,weight=True)),param(k+'.bias'))
def conv(x,k):
 n=d[k+'.weight'].shape[-1]//2
 return op('Conv',x,param(k+'.weight'),param(k+'.bias'),pads=[n]*4)
def norm(x,k):return op('LayerNormalization',x,param(k+'.weight'),param(k+'.bias'),axis=-1,epsilon=1e-5)
def up(x):
 return op('Resize',x,'',constant([1,1,2,2]),mode='nearest',coordinate_transformation_mode='asymmetric',nearest_mode='floor')
def feat(x,s,h,w):
 return view(tr(view(x,H//s//h,h,W//s//w,w,256),0,2,1,3,4),-1,h*w,256)
def unfeat(x,s,h,w):
 return view(tr(view(x,H//s//h,W//s//w,h,w,256),0,2,1,3,4),1,H//s,W//s,256)
def pos(s,h,w,dense=False):
 start=0 if not dense else (32 if s==8 else 64)
 axis=positions[start:start+H//s]
 y,x=np.mgrid[:H//s,:W//s]
 arr=np.concatenate([axis[y],axis[x]],axis=-1)
 return constant(arr.reshape(H//s//h,h,W//s//w,w,256).transpose(0,2,1,3,4).reshape(-1,h*w,256))
def attn(q,k,v,n,t,m):
 def head(x,j,L):
  out=add(op('MatMul',x,constant(d[n+'.in_proj_weight'][j*256:j*256+256].T,weight=True)),constant(d[n+'.in_proj_bias'][j*256:j*256+256]))
  return tr(view(out,-1,L,8,32),0,2,1,3)
 a=mul(head(q,0,t),constant(32**-.5))
 b=tr(head(k,1,m),0,1,3,2)
 weights=op('Softmax',op('MatMul',a,b),axis=-1)
 out=op('MatMul',weights,head(v,2,m))
 return proj(view(tr(out,0,2,1,3),-1,t,256),n+'.out_proj')
def layer(x,k,p,t,ctx=None):
 q=add(x,p)
 x=norm(add(x,attn(q,q,x,k+'.self_attn',t,t)),k+'.norm1')
 if ctx:
  mem,mp,m=ctx
  x=norm(add(x,attn(add(x,p),add(mem,mp),mem,k+'.multihead_attn',t,m)),k+'.norm2')
 y=proj(relu(proj(x,k+'.linear1')),k+'.linear2')
 return norm(add(x,y),k+('.norm3' if ctx else '.norm2'))

x='image';features=[]
for block,indices in enumerate([[0,3,7,10],[1,4,7],[1,4,7],[1,4,7]],1):
 for i in indices:
  if i in (7,) and block==1 or i==1:
   x=op('MaxPool',x,kernel_shape=[2,2],strides=[2,2])
  x=conv(x,'backbone.0.body%d.%d'%(block,i))
  b='backbone.0.body%d.%d.'%(block,i+1)
  x=relu(op('BatchNormalization',x,*[param(b+k)for k in ('weight','bias','running_mean','running_var')],epsilon=1e-5))
 features.append(x)
def fpn(x,n):return conv(x,'backbone.0.fpn.P'+n)
f8=add(fpn(features[2],'4_1'),up(fpn(features[3],'5_1')))
f4=add(fpn(features[1],'3_1'),up(f8))
xs=[tr(conv(fpn(f8,'4_2'),'input_proj.1'),0,2,3,1),tr(conv(fpn(f4,'3_2'),'input_proj.0'),0,2,3,1)]
x=xs[0]
for i,h in enumerate((16,16,8,8)):
 w=2*h
 x=unfeat(layer(feat(x,8,h,w),'context_encoder.encoder.layers.'+str(i),pos(8,h,w),h*w),8,h,w)
mem=x
split=conv(op('AveragePool',tr(mem,0,3,1,2),kernel_shape=[8,16],strides=[8,16]),'quadtree_splitter.1')
outputs=[]
for j,branch in enumerate(('sparse','dense')):
 s=8 if j==0 else 4
 h=s;w=2*h
 m=h//(j+1);n=w//(j+1)
 block='quadtree_'+branch
 k=block+'.transformer.decoder'
 x=feat(xs[j],s,h,w)
 ctx=(feat(mem,8,m,n),pos(8,m,n),m*n)
 for i in range(2):x=layer(x,k+'.layers.'+str(i),pos(s,h,w,True),h*w,ctx)
 x=norm(x,k+'.norm')
 out=unfeat(x,s,h,w)
 logits=proj(out,block+'.class_embed')
 prob=op('Gather',op('Softmax',logits,axis=-1),constant([1],'int64'),axis=3)
 key=block+'.coord_embed.layers.'
 off=proj(relu(proj(relu(proj(out,key+'0')),key+'1')),key+'2')
 delta=mul(add(op('Sigmoid',off),constant(-.5)),constant(512))
 y,u=np.mgrid[:H//s,:W//s]
 coord=add(delta,constant(np.stack([y,u],axis=-1)*s+s//2))
 sp=op('Resize',split,'',constant([1,1,64//s,128//s]),mode='nearest',coordinate_transformation_mode='asymmetric',nearest_mode='floor')
 mask=op('Cast',op('Greater' if j else 'Less',tr(sp,0,2,3,1),constant(0)),to=T.FLOAT)
 outputs.append(view(op('Concat',coord,mul(prob,mask),axis=3),1,-1,3))
nodes.append(oh.make_node('Concat',outputs,['points'],axis=1))
def info(n,shape):return oh.make_tensor_value_info(n,T.FLOAT,shape)
graph=oh.make_graph(nodes,'T01 PET head coordinates',[info('image',[1,3,H,W])],[info('points',[1,H*W*5//64,3])],consts)
model=oh.make_model(graph,opset_imports=[oh.make_opsetid('',17)],producer_name='T01 local PET converter')
model.ir_version=9
onnx.checker.check_model(model)
onnx.save(model,sys.argv[2])
