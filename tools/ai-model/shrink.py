"""文字を読む AI を縮める。重みだけを 8 ビットで持ち、読みこむときに元へ戻す形にする。

  python tools/ai-model/shrink.py <元の .onnx> <書き出す .onnx>

配信物には入らない、開発用の道具。手順は docs/ai-model.md。
"""
import sys,os,numpy as np,onnx
from onnx import numpy_helper as nh,helper as h,TensorProto as TP
src,dst=sys.argv[1:3];m=onnx.load(src)
if max(o.version for o in m.opset_import if o.domain in('','ai.onnx'))<13:
    from onnx import version_converter;m=version_converter.convert_version(m,14)
g=m.graph
print(src.split('/')[-3:],[ (o.domain,o.version) for o in m.opset_import],round(os.path.getsize(src)/1e6,1))
use={}
for n in g.node:
    for k,i in enumerate(n.input):use.setdefault(i,[]).append((n.op_type,k))
from collections import Counter;print(Counter(n.op_type for n in g.node).most_common(12))
# Constant ノードで持っている重みも initializer へ
for n in list(g.node):
    if n.op_type=='Constant' and n.attribute[0].name=='value' and nh.to_array(n.attribute[0].t).size>1000:
        t=n.attribute[0].t;t.name=n.output[0];g.initializer.append(t);g.node.remove(n)
new=[];keep=[]
for t in g.initializer:
    a=nh.to_array(t)
    if a.dtype==np.float32 and a.size>=2048 and a.ndim>=2:
        ops=use.get(t.name,[('?',0)]);ax=0 if ops[0][0] in('Conv',) else a.ndim-1
        if a.ndim==2 and ops[0][0]=='Gather':ax=0
        r=tuple(i for i in range(a.ndim) if i!=ax);s=np.maximum(np.abs(a).max(axis=r),1e-9)/127;sh=[1]*a.ndim;sh[ax]=-1
        q=np.clip(np.round(a/s.reshape(sh)),-127,127).astype(np.int8)
        keep+=[nh.from_array(q,t.name+'_q'),nh.from_array(s.astype(np.float32),t.name+'_s'),nh.from_array(np.zeros(len(s),np.int8),t.name+'_z')]
        new.append(h.make_node('DequantizeLinear',[t.name+'_q',t.name+'_s',t.name+'_z'],[t.name],name=t.name+'_dq',axis=ax))
    else:keep.append(t)
del g.initializer[:];g.initializer.extend(keep);nodes=list(g.node);del g.node[:];g.node.extend(new+nodes)
onnx.save(m,dst);print(dst,round(os.path.getsize(dst)/1e6,1),'MB',len(new))
