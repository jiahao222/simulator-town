"""Blender 4.5: import the exported actions and compare sampled joints in cm."""
from pathlib import Path
import sys
import json
import bpy

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from gestures import SOCIAL,frame
import motion as m

assets=here.parent/'Assets'/'Resources'/'Fjord'
report={}
for who,height in [('Finn',181),('Eira',168)]:
    bones=m._build_spec(who=='Eira')
    folder=assets/who
    files=sorted(folder.glob(f'A_{who}_*.fbx'))
    assert len(files)==39
    report[who]={}
    for path in files:
        name=path.stem.split('_',2)[-1]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc=bpy.context.scene
        sc.render.fps=60
        bpy.ops.import_scene.fbx(filepath=str(path),anim_offset=0)
        rig=next(x for x in sc.objects if x.type=='ARMATURE')
        action=rig.animation_data.action
        start,end=action.frame_range
        count=round(end-start)
        assert sc.render.fps==60 and abs(end-start-count)<.01 and count>0
        entry=report[who][name]=dict(file=path.name,frames=count,hz=60,seconds=count/60)
        if name not in SOCIAL: continue
        assert count==SOCIAL[name] and len(rig.pose.bones)==len(bones)
        worst=0
        for i in range(count+1):
            sc.frame_set(round(start)+i)
            root,deltas=frame(bones,name,i/count)
            heads,tails=m._fk_world(bones,root,deltas)
            for b in rig.pose.bones:
                world=rig.matrix_world@b.head*100
                delta=(world-heads[b.name]*height).length
                worst=max(worst,delta)
                assert delta<.025,(path.name,b.name,i,world,heads[b.name]*height,delta)
        entry['max_joint_error_cm']=worst
        print(path.name,count,'frames, error (cm)',worst)
assert report['Finn'].keys()==report['Eira'].keys()
out=here.parents[2]/'work'/'UnityBuild'/'bake'/'motion_manifest.json'
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps(report,indent=2),encoding='utf8')
print('FJORD_MOTION_OK',out)
