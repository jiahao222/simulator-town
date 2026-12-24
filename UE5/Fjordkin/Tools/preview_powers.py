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
from sky import dial, world as globe, build
world.node_tree.nodes['Background'].inputs[0].default_value=(.013,.03,.047,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.55
sc.view_settings.exposure=-.90
light('Warm key',(8,24,46),(4,0,0),(1,.82,.60),34,31)
light('Blue rim',(-36,2,-8),(-18,1,-18),(.42,.76,1),19,26)
light('Bounce',(32,-33,24),(15,0,0),(.5,.76,1),28,12)
face=build(dial);face.location=(17,0,0)
planet=build(globe);planet.location=(-20,0,-19);planet.rotation_euler=(.3,.88,.7);planet.scale=(.226,)*3
fnt=bpy.data.fonts.load('C:/Windows/Fonts/msyhbd.ttc')
def lit(name,tint,power):
    m=material(name)
    nodes=m.node_tree;v=nodes.nodes.new('ShaderNodeEmission');v.inputs[0].default_value=(*color(tint),1)
    v.inputs[1].default_value=power;nodes.links.new(v.outputs[0],nodes.nodes['Material Output'].inputs['Surface'])
    return m
stroke=lit('ivory','f6d6a1',2.3);jade=lit('jade','75eae8',3.35)
def label(title,size,at,tint):
    ft=bpy.data.curves.new(title,'FONT');ft.body=title;ft.align_x='CENTER';ft.align_y='CENTER';ft.font=fnt;ft.size=size
    ft.resolution_u=8;ft.extrude=.005;ob=place(bpy.data.objects.new(title,ft));ob.location=at;ft.materials.append(tint)
for i,(top,second) in enumerate([('甘霖','初光'),('掌雷','初光'),('圈福','初光'),('取水','两次'),('商议','灵感'),('接纳','待献礼'),('归还','待献礼'),('远观','星球')]):
    angle=i*TAU/8;x=17+11.22*sin(angle);y=11.22*cos(angle)
    label(top,2.1,(x,y+1.07,.87),jade if i==0 else stroke)
    label(second,1.38,(x,y-1.14,.87),jade if i==0 else stroke)
curve=Surface()
pts=[(17+15.92*sin(i*.71/32-.355),15.92*cos(i*.71/32-.355),.63) for i in range(33)]
curve.line(pts,[.098]*33,'caffdf')
curve.mesh('Highlight').data.materials[0]=jade
s=Surface()
r=random.Random(627)
for i in range(460):
    w=r.random()**5*.10+.016
    p=V((r.uniform(-88,84),r.uniform(-56,56),r.uniform(-78,-42)))
    s.line([p-V((0,0,.05)),p,p+V((0,0,.05))],[.001,w,.001],'fff1ca',sides=5)
s.mesh('Stars').data.materials[0]=stroke
cam.location=(0,-13,112);look(cam,(0,0,0));cam.data.lens=50
sc.render.resolution_x=1560;sc.render.resolution_y=912
sc.cycles.samples=18
dest=ROOT.parents[1]/'outputs';dest.mkdir(exist_ok=True)
sc.render.filepath=str(dest/'Fjordkin-powers.png')
bpy.ops.render.render(write_still=True)
