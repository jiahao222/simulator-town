import os,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from characters import *
sc=reset()
def character(who,x,y,rot,act):
    with bpy.data.libraries.load(str(ART/who/(who+'.blend'))) as (a,b):
        b.objects=a.objects
        b.actions=[act]
    rig=None
    for obj in b.objects:
        place(obj)
        if obj.type=='ARMATURE':rig=obj
    rig.animation_data.action=b.actions[0];rig.location=(x,y,0);rig.rotation_euler[2]=rot
    return rig
def look(cam,at):cam.rotation_euler=(V(at)-cam.location).to_track_quat('-Z','Y').to_euler()
def light(name,xyz,at,col,size,power):
    source=bpy.data.lights.new(name,'AREA');source.energy=power*10000;source.shape='DISK';source.size=size;source.color=col
    obj=place(bpy.data.objects.new(name,source));obj.location=xyz;look(obj,at)
world=bpy.data.worlds.new('North');sc.world=world;world.use_nodes=True;bg=world.node_tree.nodes['Background']
bg.inputs[0].default_value=(.135,.19,.24,1);bg.inputs[1].default_value=.72
sc.render.engine='CYCLES'
pref=bpy.context.preferences.addons['cycles'].preferences
for device in ('OPTIX','CUDA'):
    try:
        pref.compute_device_type=device
        pref.get_devices()
        for d in pref.devices:d.use=d.type==device
        if any(x.use for x in pref.devices):
            sc.cycles.device='GPU';break
    except Exception:pass
print('Cycles',sc.cycles.device,flush=True)
sc.cycles.samples=int(os.getenv('SAMPLES','10'));sc.cycles.max_bounces=4;sc.cycles.use_denoising=True
sc.view_settings.exposure=-1.34
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.render.resolution_percentage=100;sc.render.resolution_x=1440;sc.render.resolution_y=950
sc.render.image_settings.file_format='PNG'
cam=place(bpy.data.objects.new('Camera',bpy.data.cameras.new('Camera')));sc.camera=cam
cam.data.lens=70;cam.data.clip_end=5000
light('Dawn',(-203,-210,319),(0,0,125),(1,.78,.54),185,600)
light('Blue',(194,-135,195),(0,0,150),(.59,.73,1),200,320)
light('Sheen',(33,150,255),(0,0,156),(1,.82,.56),134,820)
bpy.ops.mesh.primitive_plane_add(size=4000,location=(0,0,-.13))
bpy.context.object.data.materials.append(material('floor','313738'))
from camp import *
(ROOT.parents[1]/'outputs').mkdir(exist_ok=True)
bpy.data.objects.remove(bpy.data.objects.get('Plane'),do_unlink=True)
base=build(ground);base.location.z=.7
def prop(fn,x,y,h=0,s=1,angle=0):
    ob=build(fn);ob.location=(x,y,h);ob.scale=(s,s,s);ob.rotation_euler.z=angle
    return ob
def attach(rig,fn):
    obj=build(fn)
    c=obj.constraints.new(type='COPY_LOCATION');c.target=rig;c.subtarget='grip_r'
    return obj
r=random.Random(527)
pine=prop(fir,-290,350,0,1.8)
for i in range(41):
    tree=pine.copy();place(tree);tree.location=(r.uniform(-1100,1100),r.uniform(328,1250),0)
    tree.rotation_euler.z=r.uniform(0,6);tree.scale=(r.uniform(.83,1.6),r.uniform(.82,1.3),r.uniform(.9,2.4))
prop(rockpile,-262,154)
prop(rockpile,338,83,0,1.4)
prop(shelter,228,235,0,.99,-.38)
prop(rushes,-198,-18,-2,.76);prop(rushes,162,53,0,1.12)
prop(rushes,182,-92,0,.5);prop(rushes,-182,70)
prop(spring,14,85,0,.64)
# Soft blue skylight through mountain haze.
world.node_tree.nodes.get('Background').inputs[0].default_value=(.25,.42,.58,1)
world.node_tree.nodes.get('Background').inputs[1].default_value=.91
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,677,256))
fog=bpy.context.object;fog.scale=(3000,1080,805)
m=material('Haze');tree=m.node_tree;tree.nodes.remove(tree.nodes['Principled BSDF'])
v=tree.nodes.new('ShaderNodeVolumeScatter');v.inputs['Density'].default_value=.00041;v.inputs['Color'].default_value=(.56,.76,.84,1)
tree.links.new(v.outputs[0],tree.nodes['Material Output'].inputs['Volume']);fog.data.materials.append(m)
cam.data.dof.use_dof=True;cam.data.dof.aperture_fstop= .032
cam.data.dof.aperture_blades=7
sc.render.resolution_x=1560;sc.render.resolution_y=1040
def lens(x,y,z,focus,length=68):
    cam.location=(x,y,z);cam.data.lens=length;look(cam,focus)
    cam.data.dof.focus_distance=(V(focus)-cam.location).length
mode=os.getenv("MODE","poster")
movie=mode!='poster'
a=character('Finn',-36,-7,.40,'Carry')
b=character('Eira',42,2,-.40,'Idle')
p=attach(a,bucket)
if not movie:
    sc.frame_set(23)
    lens(55,-447,119,(-9,-8,103),65)
    sc.cycles.samples=42;sc.render.resolution_x=2040;sc.render.resolution_y=1360
    sc.render.filepath=str(ROOT.parents[1]/'outputs'/'Fjordkin-characters.png');bpy.ops.render.render(write_still=True)
else:
    # Cross-fade the moving and crouching poses at planted feet.
    with bpy.data.libraries.load(str(ART/'Finn'/'Finn.blend')) as (src,out):
        out.actions=['Draw']
    idle=b.animation_data.action
    def sequence(rig,action,duration):
        rig.animation_data.action=None
        t=rig.animation_data.nla_tracks.new();strip=t.strips.new('cycle',1,action)
        strip.repeat=duration
    sequence(a,a.animation_data.action,7);sequence(b,idle,3)
    t=a.animation_data.nla_tracks.new();strip=t.strips.new('spring',71,out.actions[0])
    strip.frame_end=159;strip.blend_in=9;strip.blend_out=9;strip.extrapolation='NOTHING'
    b.location=(-53,113,0);b.rotation_euler.z=.45
    water=bpy.data.objects['SM_spring'];water.location=(21,-62,0);water.scale=(.46,.46,1.18)
    bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=9.97,depth=.58)
    liquid=bpy.context.object;liquid.data.materials.append(material('water','34585d',.18))
    liquid.parent=p;liquid.location=(0,0,-20)
    sc.render.resolution_x=1280;sc.render.resolution_y=800;sc.cycles.samples=6;sc.cycles.max_bounces=3
    sc.render.use_persistent_data=True
    dest=ROOT/'Intermediate'/'Movie';dest.mkdir(exist_ok=True)
    if mode=='sample':
        sc.render.resolution_percentage=61
    for i in ([2,77,113,147,195,228] if mode=='sample' else range(1,229)):
        sc.frame_set(i)
        d=min(0,i-77)+max(0,i-153);yaw=1.085
        a.rotation_euler.z=yaw;a.location=(1.5*d*sin(yaw),-1.5*d*cos(yaw),0)
        bend=smooth(71,115,i)*(1-smooth(115,159,i))
        p.rotation_euler=(.065*cos(i*TAU/38)*(1-bend),.03*sin(i*TAU/38),yaw-.28)
        liquid.hide_render=i<106;liquid.location.z=-38+18*smooth(105,119,i)
        u=i/228
        lens(a.location.x*.79+237-193*u,-322-41*u,139+11*sin(u*pi),(a.location.x*.85,-13-13*bend,87-24*bend),37+5*bend)
        if mode=='blend':
            for obj,channels in [(a,['location','rotation_euler']),(p,['rotation_euler']),
                (liquid,['hide_render','hide_viewport','location']),(cam,['location','rotation_euler']),
                (cam.data,['lens']),(cam.data.dof,['focus_distance'])]:
                liquid.hide_viewport=liquid.hide_render
                for channel in channels:obj.keyframe_insert(channel,frame=i)
            continue
        sc.render.filepath=str(dest/('%04d.png'%i))
        bpy.ops.render.render(write_still=True)

    if mode=='blend':
        sc.frame_start=1;sc.frame_end=228;sc.frame_set(114)
        sc.render.filepath='//Frames/Fjordkin-';sc.cycles.samples=20
        sc.render.resolution_x=1280;sc.render.resolution_y=800
        sc.render.use_persistent_data=True
        for obj in [a,b,fog]:obj.hide_set(True)
        for obj in sc.objects:
            if obj.type=='LIGHT':obj.hide_set(True)
        bpy.ops.object.select_all(action='DESELECT')
        for area in bpy.context.screen.areas:
            if area.type=='VIEW_3D':
                v=area.spaces.active
                v.region_3d.view_perspective='CAMERA';v.region_3d.view_camera_zoom=7
                v.overlay.show_overlays=False;v.clip_end=6000
                v.shading.type='MATERIAL';v.shading.studiolight_rotate_z=.72;v.shading.studiolight_background_alpha=.22
        for mat in bpy.data.materials:
            if not mat.use_nodes:continue
            for node in mat.node_tree.nodes:
                if node.type=='TEX_IMAGE' and 'BaseColor' in node.image.name:
                    mat.node_tree.nodes.active=node
        bpy.ops.file.pack_all()
        for image in bpy.data.images:
            if image.source=='FILE' and image.filepath:assert image.packed_file,image.filepath
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT.parents[1]/'outputs'/'Fjordkin-carry.blend'),compress=True)
