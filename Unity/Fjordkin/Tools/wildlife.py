"""Bake two CC0 GLBs into vertex-coloured, weighted FBX models for the camp."""
import bpy, math, pathlib, shutil
root=pathlib.Path(__file__).resolve().parents[3]
src=root/'work/UnityBuild/Wildlife'
out=root/'Unity/Fjordkin/Assets/Resources/Wildlife'
out.mkdir(exist_ok=True)
for item in ('Deer','Stag','Bull','Horse','Donkey','Wolf','Fox','Alpaca'):
 shutil.copyfile(src/(item+'.fbx'),out/(item+'.fbx'))
for slug,kind in [('wild-boar','Boar'),('cottontail-rabbit','Hare')]:
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bpy.ops.import_scene.gltf(filepath=str(src/(slug+'.glb')))
 obj=next(o for o in bpy.context.scene.objects if o.type=='MESH')
 m=obj.data
 obj.name=kind
 bpy.context.view_layer.objects.active=obj
 bpy.ops.object.select_all(action='DESELECT')
 obj.select_set(True)
 bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 rabbit=kind=='Hare'
 floor=min(v.co.z for v in m.vertices)
 img=bpy.data.images['diffuse'];w,h=img.size;pix=img.pixels[:]
 img.filepath_raw=str(out/(kind+'Coat.png'))
 img.file_format='PNG'
 img.save()
 c=m.color_attributes.new(name='coat',type='BYTE_COLOR',domain='CORNER')
 uv=m.uv_layers.active
 for loop in m.loops:
  u,v=uv.data[loop.index].uv
  base=4*(min(h-1,int((v%1)*h))*w+min(w-1,int((u%1)*w)))
  c.data[loop.index].color=(*[min(1,pix[base+i]*1.22) for i in range(3)],1)
 m.materials.clear()
 arm=bpy.data.armatures.new('Body')
 rig=bpy.data.objects.new('Animal',arm);bpy.context.collection.objects.link(rig)
 bpy.context.view_layer.objects.active=rig;rig.select_set(True)
 bpy.ops.object.mode_set(mode='EDIT')
 bones={}
 def bone(name,x,y,z,parent=None):
  b=arm.edit_bones.new(name);b.head=(x,y,z);b.tail=(x,y,z+.16)
  if parent:b.parent=bones[parent]
  bones[name]=b
 bone('Torso',0,0,0)
 bone('Look',0,-.29 if rabbit else -.42,.12 if rabbit else .15,'Torso')
 for sign,side in [(1,'L'),(-1,'R')]:
  bone('Fore'+side,.15*sign,-.28 if rabbit else -.2,-.36 if rabbit else -.17,'Torso')
  bone('Hind'+side,.18*sign,.44 if rabbit else .54,-.42 if rabbit else -.13,'Torso')
  if rabbit:bone('Ear'+side,.11*sign,-.45,.47,'Look')
 bpy.ops.object.mode_set(mode='OBJECT')
 groups={k:obj.vertex_groups.new(name=k) for k in bones}
 def smooth(lo,hi,x):
  a=max(0,min(1,(x-lo)/(hi-lo)));return a*a*(3-2*a)
 for vert in m.vertices:
  x,y,z=vert.co
  side='L' if x>0 else 'R'
  head=smooth(.16,.58,-y)*smooth(-.21,.18,z) if rabbit else smooth(.32,.66,-y)
  ear=smooth(.44,.66,z) if rabbit else 0
  head=max(ear,head)
  legs=(1-head)*(1-smooth(-.69,-.28,z) if rabbit else 1-smooth(-.36,-.07,z))
  fore=legs*(1-smooth(-.16,.12,y) if rabbit else 1-smooth(.04,.29,y))
  for part,f in [('Torso',1-head-legs),('Look',head-ear),('Ear'+side,ear),('Fore'+side,fore),('Hind'+side,legs-fore)]:
   if f>.0001:groups[part].add([vert.index],f,'REPLACE')
  vert.co.z-=floor
 bpy.ops.object.mode_set(mode='EDIT')
 for b in arm.edit_bones:
  b.head.z-=floor;b.tail.z-=floor
 bpy.ops.object.mode_set(mode='OBJECT')
 obj.parent=rig
 mod=obj.modifiers.new('Coat','ARMATURE');mod.object=rig
 bpy.ops.export_scene.fbx(filepath=str(out/(kind+'.fbx')),object_types={'ARMATURE','MESH'},use_selection=False,add_leaf_bones=False,bake_anim=False,colors_type='SRGB',use_mesh_modifiers=False)
 print('REPORT',kind,len(m.vertices),len(arm.bones))
