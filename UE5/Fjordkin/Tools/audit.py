"""Round-trip the *delivery* FBX files, independent of the source .blend scenes."""
from pathlib import Path
import bpy,sys,json,math
sys.path.insert(0,str(Path(__file__).resolve().parent))
from characters import reset,ART,CLIPS
stats={}
def take(path):
    sc=reset()
    bpy.ops.import_scene.fbx(filepath=str(path),use_anim=True)
    rig=next((o for o in sc.objects if o.type=='ARMATURE'),None)
    return sc,rig
for name in ['Finn','Eira']:
    who=stats[name]={'lod':[],'clips':{}}
    skeleton=None
    for i in range(3):
        sc,r=take(ART/name/f'SK_{name}_LOD{i}.fbx')
        obj=next(o for o in sc.objects if o.type=='MESH')
        print(name,i,obj.dimensions[:],len(r.data.bones),list(obj.data.materials.keys()),flush=True)
        assert 148<obj.dimensions.z<196
        current=set(r.data.bones.keys())
        if skeleton:assert skeleton==current
        skeleton=current
        assert 'grip_r' in current and len(current)==26
        assert all(0<len(v.groups)<=4 and abs(sum(w.weight for w in v.groups)-1)<.015 for v in obj.data.vertices)
        assert len(obj.data.uv_layers)>0 and len(obj.data.color_attributes)>0
        assert len(obj.data.materials)==3
        who['lod'].append({'triangles':len(obj.data.polygons),'heightCm':round(obj.dimensions.z,1),'bones':len(current)})
    for clip,duration in CLIPS.items():
        sc,r=take(ART/name/f'A_{name}_{clip}.fbx')
        assert r and set(r.data.bones.keys())==skeleton
        a=r.animation_data.action;first,last=map(round,a.frame_range)
        assert last-first==duration,(clip,first,last)
        def at(frame):
            sc.frame_set(frame);return [r.matrix_world@b.head for b in r.pose.bones]
        start=at(first);end=at(last)
        err=max((x-y).length for x,y in zip(start,end))
        movement=max((x-y).length for j in range(1,8) for x,y in zip(start,at(first+round(duration*j/8))))
        print(name,clip,'loop',err,'motion',movement,flush=True)
        assert math.isfinite(movement) and movement>.5 and err<.03
        who['clips'][clip]={'frames':duration+1,'loopErrorCm':round(err,5),'maxDisplacementCm':round(movement,2)}
for path in sorted((ART/'Camp').glob('SM_*.fbx')):
    sc,r=take(path);obj=next(o for o in sc.objects if o.type=='MESH')
    assert len(obj.data.color_attributes)>0
    stats[path.stem]=len(obj.data.polygons)
assert len(stats)==20
(ART/'audit.json').write_text(json.dumps(stats,indent=2),encoding='utf8')
print('Verified FBX files',flush=True)
