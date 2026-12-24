"""Export a low-overhead WebXR control rehearsal from the same rig, LOD1 and camp models."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from characters import *
web=ROOT/'Rehearsal';web.mkdir(exist_ok=True)
def emit(filename,animated=False):
    bpy.ops.export_scene.gltf(filepath=str(web/(filename+'.glb')),export_format='GLB',use_selection=True,
        export_materials='PLACEHOLDER',export_vertex_color='ACTIVE',export_active_vertex_color_when_no_material=True,
        export_animations=animated,export_animation_mode='ACTIONS',export_yup=True,export_texcoords=animated,
        export_normals=True,export_frame_range=False,export_cameras=False,export_lights=False)
sc=reset()
for file in sorted((ART/'Camp').glob('SM_*.fbx')):
    if file.stem in ('SM_glint','SM_dial','SM_ground','SM_shelter','SM_fir'):continue
    bpy.ops.import_scene.fbx(filepath=str(file),use_anim=False,colors_type="LINEAR")
    obj=next(o for o in bpy.context.selected_objects if o.type=='MESH')
    obj.name=file.stem
bpy.ops.object.select_all(action='SELECT')
emit('camp')
for who in ('Finn','Eira'):
    sc=reset()
    bpy.ops.import_scene.fbx(filepath=str(ART/who/('SK_'+who+'_LOD1.fbx')),use_anim=False,colors_type="LINEAR")
    obj=next(o for o in sc.objects if o.type=='MESH')
    obj.parent=None;obj.modifiers.clear()
    for o in list(sc.objects):
        if o.type=='ARMATURE':bpy.data.objects.remove(o,do_unlink=True)
    with bpy.data.libraries.load(str(ART/who/(who+'.blend'))) as (src,out):
        out.actions=list(CLIPS)
        out.objects=['Armature']
    arm=place(out.objects[0])
    for a in out.actions:a.use_fake_user=True
    obj.parent=arm
    obj.modifiers.new(name='Skin',type='ARMATURE').object=arm
    arm.animation_data.action=bpy.data.actions['Idle']
    focus(arm,obj);emit(who,True)
