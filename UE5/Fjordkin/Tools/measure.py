import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from characters import *
for name in ['Eira','Finn']:
    sc=reset()
    bpy.ops.import_scene.gltf(filepath=str(TMP/(name+'_0.glb')))
    obj=next(o for o in bpy.context.selected_objects if o.type=='MESH')
    focus(obj);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    p=np.array([v.co[:] for v in obj.data.vertices])
    print(name)
    for k in range(0,46,3):
        a=p[(p[:,2]>=k)&(p[:,2]<k+3)]
        if not len(a):continue
        print(k, 'x',*(round(v,1) for v in (a[:,0].min(),abs(a[:,0]).min(),a[:,0].max())), 'y', *(round(v,1) for v in (a[:,1].min(),a[:,1].max())),(abs(a[:,0])<1.4).sum())