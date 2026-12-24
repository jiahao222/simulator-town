"""Blender 4.5. Rebuild the Unity rigs in a staging directory, keeping the UE sources untouched."""
from pathlib import Path
import sys
import bpy
local = Path(__file__).resolve().parent
root = local.parents[2]
stage = root / 'work' / 'UnityBuild' / 'bake'
sys.path[:0] = [str(local), str(root / 'UE5' / 'Fjordkin' / 'Tools')]
import characters as ch
import motion,leisure,gestures
social="--social" in sys.argv
only="--gestures" in sys.argv or social
import outfit as clothing
original = ch.outfit
ch.outfit = lambda woman, lod: clothing.refine(original(woman,lod),woman,lod)
def pose(rig,bones,H,clip,u):
    if clip in gestures.CLIPS: return gestures.pose(rig,bones,H,clip,u)
    return (leisure.pose if clip in leisure.CLIPS else motion.pose)(rig,bones,H,clip,u)
ch.pose = pose
assert ch.CLIPS == motion.CLIPS
ch.CLIPS = gestures.SOCIAL if social else {k:int(2*v) for k,v in (gestures.CLIPS if only else {**motion.CLIPS,**leisure.CLIPS,**gestures.CLIPS}).items()}
for who in ('Finn','Eira'):
    folder = stage / who
    folder.mkdir(parents=True,exist_ok=True)
    for lod in ((2,) if only else (2,1,0)):
        obj,rig,bones,H = ch.generate(who,lod,False)
        assert all(0<len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<.01 for v in obj.data.vertices)
        if only: continue
        ch.focus(rig,obj)
        ch.fbx(folder/f'SK_{who}_LOD{lod}.fbx')
    sc=bpy.context.scene
    sc.render.fps=60
    ch.focus(rig)
    for act,length in ch.CLIPS.items():
        sc.frame_start=1
        sc.frame_end=length+1
        ch.clip_import(rig,bones,H,act)
        ch.fbx(folder/f'A_{who}_{act}.fbx',True)
print('FJORD_BAKED',stage)
