"""Rebuild the two northern residents. Blender 4.5, coordinates measured in units
of stature until export. X is across the shoulders, -Y forward and Z up."""
from pathlib import Path
import bpy, math, random, json, sys
from math import sin,cos,sqrt,pi,exp
from mathutils import Vector as V,Quaternion as Q,Matrix
import numpy as np
from collections import defaultdict
ROOT=Path(__file__).resolve().parents[1]
ART=ROOT/'SourceArt'
TMP=ROOT/'Intermediate'/'Geometry'
TAU=2*pi
def smooth(a,b,v):
    x=max(0,min(1,(v-a)/(b-a)))
    return x*x*(3-2*x)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.unit_settings.system='METRIC';sc.unit_settings.scale_length=.01
    sc.render.fps=30
    return sc
def focus(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:obj.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
def place(obj):
    bpy.context.collection.objects.link(obj)
    return obj
def color(h):
    return np.asarray([((int(h[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)])
def material(key,hexcolor=None,rough=.76):
    if key in bpy.data.materials:return bpy.data.materials[key]
    m=bpy.data.materials.new(key);m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value=rough
    if hexcolor:shader.inputs['Base Color'].default_value=(*color(hexcolor),1)
    return m
def textures(who,dark):
    mat=material('Hide' if dark else 'Body')
    tree=mat.node_tree;new=tree.nodes.new;link=tree.links.new
    shader=tree.nodes['Principled BSDF']
    def load(file,linear):
        tx=new('ShaderNodeTexImage');tx.image=bpy.data.images.load(str(ART/who/file),check_existing=True)
        if linear:tx.image.colorspace_settings.name='Non-Color'
        return tx.outputs[0]
    base=load('BaseColor.jpg',False)
    normal=load('Normal.png',True)
    n=new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.63
    link(normal,n.inputs[1]);link(n.outputs[0],shader.inputs['Normal'])
    rough=new('ShaderNodeSeparateColor');link(load('ORM.jpg',True),rough.inputs[0])
    if dark:
        # Keep the scan's folds and patina, replacing the dyed tunic's hue with hide.
        tone=new('ShaderNodeRGBToBW');link(base,tone.inputs[0])
        mul=new('ShaderNodeVectorMath');mul.operation='MULTIPLY';mul.inputs[1].default_value=(1.15,.69,.38) if who=='Finn' else (1.05,.81,.57)
        link(tone.outputs[0],mul.inputs[0]);base=mul.outputs[0]
        shader.inputs['Roughness'].default_value=.87
    else:link(rough.outputs[1],shader.inputs['Roughness'])
    link(base,shader.inputs['Base Color'])
    return mat
def fiber_mat():
    mat=material('Fiber')
    if 'Vertex Color' in mat.node_tree.nodes:return mat
    mat.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.18
    t=mat.node_tree;v=t.nodes.new('ShaderNodeVertexColor');v.layer_name='Color'
    t.links.new(v.outputs[0],t.nodes['Principled BSDF'].inputs['Base Color'])
    return mat
class Surface:
    def __init__(self):
        self.co=[];self.tris=[];self.dye=[];self.groups=[]
    def vertex(self,p,c,g):
        self.co.append(p);self.dye.append((*c,1.));self.groups.append(g)
    def join(self,start,count,ring=True):
        for i in range(count if ring else count-1):
            a=start+i;b=start+(i+1)%count
            self.tris.extend([(a,b,b+count),(a,b+count,a+count)])
    def line(self,path,radii,dye,g=None,sides=6):
        path=list(map(V,path));dye=color(dye) if type(dye)==str else dye
        norm=None
        for j,center in enumerate(path):
            f=(path[min(j+1,len(path)-1)]-path[max(j-1,0)]).normalized()
            if norm is None:norm=f.orthogonal()
            norm=(norm-f*norm.dot(f)).normalized()
            across=f.cross(norm)
            for k in range(sides):
                a=k*TAU/sides
                self.vertex(center+(cos(a)*norm+sin(a)*across)*radii[j],dye*(.84+.16*cos(a)),g)
            if j:self.join(len(self.co)-sides*2,sides)
    def drape(self,profiles,cols,g=None,n=56,wave=.02,dx=0,dy=0):
        # Rings from the hem towards the neck. Keep the inner rolled edge visible.
        for j,(h,w,d,z,fall) in enumerate(profiles):
            for k in range(n):
                a=k*TAU/n
                f=1+wave*(.64*sin(9*a+.2)+.4*cos(13*a))
                p=(dx+sin(a)*w*f,dy-z-cos(a)*d*f,h-fall*(.3+.68*cos(a)**2)+wave*.04*sin(9*a))
                self.vertex(p,color(cols[j])*(.85+.13*sin(a*17)),g)
            if j:self.join(len(self.co)-2*n,n)
    def mesh(self,name):
        geo=bpy.data.meshes.new(name)
        geo.from_pydata(self.co,[],self.tris);geo.update()
        obj=place(bpy.data.objects.new(name,geo));geo.materials.append(fiber_mat())
        layer=geo.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        layer.data.foreach_set('color',np.array(self.dye,np.float32).ravel())
        geo.polygons.foreach_set('use_smooth',np.ones(len(geo.polygons),dtype=bool))
        return obj
def outfit(woman,lod):
    s=Surface();r=random.Random(480+int(woman))
    hair='64442e' if woman else '503c2f'
    hides=['382619','6b4830','77543a','5b3d27','755136']
    earth=['b9aa92','726252','887464','645447','7c7468','c9bca9','948476']
    cream='d0b184';leather='523823'
    chest='665643' if woman else '51382a'
    n=[64,36,16][lod]
    # A rolled hide collar, with the nap built from overlapping tapered locks.
    # Most of the torso is the textured garment. The outer pelt sits on the shoulder seam.
    w=.108 if woman else .124;d=.090
    s.drape([(.766,w*.92,.084,.001,.047),(.767,w*1.06,.096,.002,.042),
             (.799,w,.083,.005,.033),(.815,w*.84,.079,.001,.028),
             (.833,w*.59,.063,.000,.021),(.824,.035,.043,.006,.013)],
             ['191712','362923','362920','473428','382e25','281910'],'chest',n,.078)
    def strand(path,radii,normal,tint,bone):
        # Crease the strand so that it catches highlights from both sides.
        for j,center in enumerate(path):
            bend=V(path[min(len(path)-1,j+1)])-V(path[max(0,j-1)])
            t=bend.cross(normal).normalized()
            k=len(s.co);c=tint*(.17+.85*(j/(len(path)-1))**.85)
            s.vertex(V(center)-t*radii[j],c*.62,bone)
            s.vertex(V(center)+V(normal)*radii[j]*.73,c,bone)
            s.vertex(V(center)+t*radii[j],c*.84,bone)
            if j:s.join(k-3,3,False)
    per=[4500,610,97][lod]
    for i in range(per):
        a=TAU*r.random()
        f=r.random();q=sin(a);u=cos(a);gray=r.choice(earth)
        x=q*w*(.4+.64*f**.6);y=-.003-u*(.052+.042*f**.6)
        z=.839-.064*f-.028*u*u+.009*r.random()
        size=r.uniform(.54,1.22)*(.86+.19*sin(6*a+1));v=r.uniform(-.013,.013)
        v+=.012*sin(4*a)
        col=color(gray)*(.16+.71*r.random()**2)*(1-.47*f)
        width=r.uniform(.35,1.22)*[.0026,.006,.013][lod]
        path=[];radii=[]
        for j in (0,.36,.72,1):
            l=(.014+.013*(1-f))*sin(j*2)+.010*j+r.uniform(-.002,.002)
            path.append((x+q*l+u*v*j,y-u*l+q*v*j,z+.011*sin(4.6*j)-.044*size*j))
            radii.append(width*(1.02-j**1.8)*(.09 if j==0 else 1.))
        strand(path,radii,V((q,-u,.2)),col,'chest')
    # Wind-swept parting. Break the outline at the temples and layer fine strands over a dark cap.
    def hairline(a):
        return .864+(.058 if woman else .053)*cos(a)+.015*abs(sin(a))
    def scalp(a,t,layer=0):
        theta=math.acos(max(-.95,min(1,(hairline(a)-.886)/.078)))*(1-t)
        # Sweep to the rear and part just to the side of the crown.
        r=sin(theta)*(1+.022*cos(18*a+t*3))
        return V((.055*sin(a)*r+.004*t,-.005-.070*cos(a)*r+.009*t,.886+.082*cos(theta)))+V((sin(a)*r,-cos(a)*r,cos(theta)))*layer
    for k in range(14):
        for i in range(n):
            a=TAU*i/n
            s.vertex(scalp(a,k/13),color(hair)*(.44+.09*cos(17*a-k*.4)),'head')
        if k:s.join(len(s.co)-2*n,n)
    for i in range([1450,211,24][lod]):
        a=TAU*r.random()
        direction=1 if sin(a+.46)>0 else -1
        length=r.uniform(-.039,.027)-.137*(.5+.5*sin(7*a))**3*(1-cos(a))
        size=[.0017,.004,.008][lod]*r.uniform(.3,1.0)
        pts=[];radii=[]
        for j in range(7):
            t=j/6;b=a+.52*t+.27*sin(a)*t+.10*sin(t*5+a*5)
            p=scalp(b,1-t*(1-length),.004+.0025*sin(5*t+19*a)+.002*r.random())
            if t>.65:p.z-=(.008+.008*sin(11*a))*(t-.65)
            pts.append(p);radii.append(size*(1.02-t**4.8))
        strand(pts,radii,V((sin(a),-cos(a),.51)),color(hair)*r.uniform(.19,1.2),'head')
    for sign in (-1,1):
        if woman:
            for j in range(3):
                line=[]
                for i in range(32):
                    t=i/31;a=j*TAU/3+t*28
                    line.append((sign*(.049+.018*t+.004*sin(a)),.025+.004*cos(a)-.089*smooth(.25,.96,t),.918-.185*t))
                s.line(line,[.009*(1-.59*i/31) for i in range(32)],color(hair)*(.46+j*.18),'head',5)
        else:
            for i in range([510,86,17][lod]):
                f=r.random();x=sign*f*.042;y=-.071+.041*f**1.8
                h=.841+.045*f**2+.004*r.random();l=r.uniform(.031,.062)+.008*sin(f*14)
                p=V((x,y,h));d=V((r.uniform(-.007,.007)-x*.23,r.uniform(-.011,.006),-l))
                path=[p,p+d*.4+V((0,-.004,0)),p+d*.7+V((.003*sin(f*26),-.005,0)),p+d]
                strand(path,[.0019,.0027,.0016,.00001],V((sign*f,-1,0)),color(hair)*r.uniform(.12,.86),'head')
            for i in range([93,24,6][lod]):
                k=r.uniform(-.003,.007)
                strand([(sign*-.001,-.073,.851+k),(sign*.012,-.074,.85+k),(sign*.023,-.069,.841+k),(sign*r.uniform(.022,.032),-.065,.829+k+r.uniform(-.017,.011))],
                [.001,.002,.0016,.00001],V((0,-1,0)),color(hair)*r.uniform(.24,.9),'head')
    for i in range(2):
        path=[(-.063+i*.002,-.076,.771),(-.023+i*.002,-.092,.702),(.011+i*.002,-.094,.648),(.069,-.079,.743)]
        s.line(path,[.0016]*4,leather,'chest')
    s.line([(.009,-.093,.661),(.012,-.096,.647),(.01,-.096,.635),(.003,-.094,.622)],
        [.003,.005,.004,.0004],cream,'chest',9)
    for sign in (-1,1):
        for band in range([7,4,2][lod]):
            x=.342+band*.0048 if not woman else .316+band*.0048
            pts=[]
            for i in range(n//2+1):
                a=TAU*i/(n//2)
                pts.append((sign*(x+.004*sin(a)),(.024 if woman else .014)+(.015 if woman else .020)*cos(a),.769+(.016 if woman else .021)*sin(a)))
            s.line(pts,[.0039]*len(pts),hides[band%len(hides)],'forearm_'+('l' if sign==1 else 'r'),4)
        k='l' if sign>0 else 'r'
        x=sign*(.032 if woman else .092)
        ankle='calf_'+k
        s.drape([(.05,.019,.022,0,0),(.074,.022,.026,0,0),(.123,.026,.028,0,0),(.136,.027,.025,0,0)],
             ['241812','372922','37261c','493729'],ankle,n//2,.012,dx=x,dy=.024)
        for i in range(5):
            j=i/4
            pts=[]
            for u in range(n//2+1):
                a=TAU*u/(n//2);pts.append((x+(.023+.004*j)*sin(a),.024+(.026+.002*j)*cos(a),.063+.07*j+.008*sin(a+i)))
            s.line(pts,[.004]*len(pts),hides[i%4],ankle,4)
        if woman:
            s.drape([(.001,.001,.001,0,0),(.001,.024,.053,0,0),(.005,.026,.056,0,0),(.019,.026,.054,0,0),(.021,.017,.047,0,0)],
                ['241b14','241b14','332319','332319','37271e'],'foot_'+k,n//2,.01,dx=x,dy=.003)
    return s

def body(who,lod,H,woman):
    bpy.ops.import_scene.gltf(filepath=str(TMP/f'{who}_{lod}.glb'),merge_vertices=False)
    obj=next(o for o in bpy.context.selected_objects if o.type=='MESH')
    focus(obj);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    obj.data.materials.clear()
    for dark in (False,True):obj.data.materials.append(textures(who,dark))
    geo=obj.data
    height=max(v.co.z for v in geo.vertices)
    print('source height',height)
    for v in geo.vertices:v.co/=height
    # The scan welds the trouser legs. Split their common seam before skinning.
    import bmesh
    bm=bmesh.new();bm.from_mesh(geo)
    low=[e for e in bm.edges if min(v.co.z for v in e.verts)<.395]+[f for f in bm.faces if min(v.co.z for v in f.verts)<.395]
    low.extend(v for v in bm.verts if v.co.z<.395)
    cut=bmesh.ops.bisect_plane(bm,geom=low,dist=.00001,plane_co=(0,0,0),plane_no=(1,0,0))['geom_cut']
    bmesh.ops.split_edges(bm,edges=[e for e in cut if isinstance(e,bmesh.types.BMEdge) and all(v.co.z<.383 for v in e.verts)])
    for v in bm.verts:
        x,y,z=v.co
        if z<.38 and abs(x)<.031:
            sign=1 if (x if abs(x)>.00002 else sum(e.other_vert(v).co.x for e in v.link_edges))>0 else -1
            a=(1-smooth(.335,.38,z))*(1-smooth(0,.031,abs(x)))*smooth(.145,.207,z)
            v.co.x=sign*(abs(x)+a*.006)
            v.co.y=y*(1-.97*a)+.009*a
        if z>.87 and (abs(x)>.045 or y>.0):
            a=smooth(.867,.925,z)
            v.co.x*=1-.2*a;v.co.y*=1-.15*a
    bm.to_mesh(geo);bm.free()
    geo.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    for v in geo.vertices:
        x,y,z=v.co
        if z>.925:
            a=smooth(.925,.96,z)
            v.co=(x*(1-.79*a),y*(1-.78*a),.925+(z-.925)*(1-.68*a))
    geo.update()
    for p in geo.polygons:
        x,y,z=p.center
        if .12<z<.823 and (abs(x)<(.224 if woman else .285) or z<.665):p.material_index=1
        p.use_smooth=True
    cloth=outfit(woman,lod)
    add=cloth.mesh('Furs')
    count=len(geo.vertices)
    focus(obj,add);bpy.ops.object.join()
    obj.name='SK_'+who;obj.data.name=obj.name+'_geo'
    assert len(obj.data.vertices)==count+len(cloth.groups)
    # Geometric normals for the compressed crown. Do not change the scan's UVs.
    for v in obj.data.vertices:v.co*=H
    obj.data.update()
    return obj,count,cloth.groups

def skeleton(obj,woman,H,count,groups):
    arm=bpy.data.armatures.new('Fjordkin')
    rig=place(bpy.data.objects.new('Armature',arm));focus(rig);bpy.ops.object.mode_set(mode='EDIT')
    spec={}
    def bone(name,head,tail,parent=None):
        b=arm.edit_bones.new(name);b.head=V(head)*H;b.tail=V(tail)*H
        if parent:b.parent=arm.edit_bones[parent]
        spec[name]=(V(head),V(tail),parent)
    bone('root',(0,0,0),(0,0,.08))
    bone('pelvis',(0,0,.468),(0,0,.55),'root')
    bone('spine',(0,0,.55),(0,0,.687),'pelvis')
    bone('chest',(0,0,.687),(0,0,.793),'spine')
    bone('neck',(0,0,.793),(0,-.006,.844),'chest')
    bone('head',(0,-.006,.844),(0,-.008,.957),'neck')
    for s,k in [(-1,'_r'),(1,'_l')]:
        hip=(s*(.046 if woman else .055),0,.468)
        knee=(s*(.046 if woman else .079),-.008,.256)
        ankle=(s*(.035 if woman else .10),.019,.058)
        toe=(ankle[0]+s*.008,-.047,.025)
        shoulder=(s*(.096 if woman else .103),.021 if woman else .029,.762)
        elbow=(s*(.229 if woman else .249),.029 if woman else .033,.762)
        wrist=(s*(.365 if woman else .386),.027 if woman else .009,.767)
        palm=(s*(.404 if woman else .423),.025 if woman else -.002,.769)
        tip=(s*(.45 if woman else .473),.024 if woman else -.008,.769)
        bone('thigh'+k,hip,knee,'pelvis')
        bone('calf'+k,knee,ankle,'thigh'+k)
        bone('foot'+k,ankle,toe,'calf'+k)
        bone('toe'+k,toe,(toe[0]+s*.012,-.081,.018),'foot'+k)
        bone('clavicle'+k,(s*.014,.01,.763),shoulder,'chest')
        bone('upperarm'+k,shoulder,elbow,'clavicle'+k)
        bone('forearm'+k,elbow,wrist,'upperarm'+k)
        bone('hand'+k,wrist,palm,'forearm'+k)
        bone('fingers'+k,palm,tip,'hand'+k)
        bone('grip'+k,palm,(palm[0],palm[1],palm[2]+.013),'hand'+k)
    bpy.ops.object.mode_set(mode='OBJECT')
    vg={name:obj.vertex_groups.new(name=name) for name in spec}
    data=defaultdict(list)
    def assign(idx,values):
        for label,amount in values:
            key=round(amount*255)
            if key>0:data[label,key].append(idx)
    for v in obj.data.vertices:
        x,y,z=v.co/H;u=abs(x);k='_r' if x<0 else '_l'
        if v.index>=count:
            assign(v.index,[(groups[v.index-count] or 'chest',1)]);continue
        def blend(a,b,t):assign(v.index,[(a,1-t),(b,t)])
        if z<.475:
            if z<.045:blend('foot'+k,'toe'+k,smooth(.023,.067,-y))
            elif z<.121:blend('foot'+k,'calf'+k,smooth(.045,.106,z))
            elif z<.32:blend('calf'+k,'thigh'+k,smooth(.207,.309,z))
            else:blend('thigh'+k,'pelvis',max(smooth(.333,.473,z),smooth(.055,0,u)*smooth(.302,.392,z)))
        elif z<.642:blend('pelvis','spine',smooth(.465,.604,z))
        elif u>(.07 if woman else .077) and .659<z<.829:
            shoulder=abs(spec['upperarm'+k][0].x)
            elbow=abs(spec['forearm'+k][0].x)
            wrist=abs(spec['hand'+k][0].x)
            if u<shoulder+.054:blend('chest','upperarm'+k,smooth(shoulder-.028,shoulder+.055,u)*smooth(.653,.714,z))
            elif u<elbow+.071:blend('upperarm'+k,'forearm'+k,smooth(elbow-.05,elbow+.063,u))
            elif u<wrist+.015:blend('forearm'+k,'hand'+k,smooth(wrist-.035,wrist+.015,u))
            else:blend('hand'+k,'fingers'+k,smooth(wrist+.031,wrist+.057,u))
        elif z<.75:blend('spine','chest',smooth(.60,.72,z))
        elif z<.815:blend('chest','neck',smooth(.784,.815,z))
        else:blend('neck','head',smooth(.815,.856,z))
    for (label,value),ids in data.items():vg[label].add(ids,value/255,'REPLACE')
    obj.parent=rig
    obj.modifiers.new(name='Skin',type='ARMATURE').object=rig
    return rig,spec

CLIPS={'Idle':96,'Walk':32,'Carry':38,'Draw':84,'Work':48,'Bless':78,'Shelter':78,'Flinch':54,'Salute':84}
def rx(a):return Q((1,0,0),a)
def ry(a):return Q((0,1,0),a)
def rz(a):return Q((0,0,1),a)
def pose(rig,bones,H,clip,u):
    if clip in ('Shelter','Flinch','Salute'):
        if str(ROOT/'Tools') not in sys.path:sys.path.insert(0,str(ROOT/'Tools'))
        from responses import response_pose
        return response_pose(rig,bones,H,clip,u)
    q=TAU*u;walk=clip in ('Walk','Carry')
    carry=clip=='Carry';draw=clip=='Draw';work=clip=='Work';pray=clip=='Bless'
    step=sin(q) if walk else 0
    lean=.5-.5*cos(q)
    bow=(lean**.87 if draw else 0)
    bowwork=.49+.15*sin(q*2) if work else 0
    twist= -.085*step if walk else .04*sin(q)
    # In-place gait. Legs solve against the floor instead of rotating about the pelvis.
    root=V((.012*cos(q) if walk else .003*sin(q),.095*bow+.037*bowwork,
         -.012-(.016*step*step if walk else .003*cos(q))-.244*bow-.057*bowwork))
    delta={'root':Q(),'pelvis':rz(twist)}
    delta['spine']=rz(twist*.41)@rx(.065+.79*bow+.31*bowwork+.072*carry-.072*lean*pray+.01*cos(q))
    delta['chest']=rz(-twist*.74)@rx(.083+.99*bow+.45*bowwork+.095*carry-.09*lean*pray+.011*cos(q))
    delta['neck']=delta['chest']@rx(-.06-.23*bow-.16*lean*pray)
    delta['head']=delta['neck']@rz(.089*sin(q))@rx(-.023+.04*cos(q)-.14*lean*pray)
    def ik(upper,lower,origin,goal,pole):
        first=bones[upper][1]-bones[upper][0];second=bones[lower][1]-bones[lower][0]
        a=first.length;b=second.length;D=goal-origin;d=min(D.length,a+b-.00012)
        direction=D.normalized()
        along=(a*a+d*d-b*b)/(2*d)
        across=sqrt(max(0,a*a-along*along))
        bend=V(pole)-direction*direction.dot(V(pole))
        link=direction*along+bend.normalized()*across
        delta[upper]=first.rotation_difference(link)
        free=delta[upper]@second
        delta[lower]=free.rotation_difference(direction*d-link)@delta[upper]
    cen=bones['pelvis'][0]+root
    trunk=cen+delta['pelvis']@(bones['spine'][0]-bones['pelvis'][0])
    chest=trunk+delta['spine']@(bones['chest'][0]-bones['spine'][0])
    for s,k in [(-1,'_r'),(1,'_l')]:
        leg=step*s;lift=(max(0,cos(q)*s)**1.7 if walk else 0)
        hip=cen+delta['pelvis']@(bones['thigh'+k][0]-bones['pelvis'][0])
        foot=V((s*(.068+.026*bow),.011-.087*leg,.058+.043*lift))
        ik('thigh'+k,'calf'+k,hip,foot,(s*.2,-1,.08))
        delta['foot'+k]=rz(s*.025)@rx(lift*(-.24-.34*leg))
        delta['toe'+k]=delta['foot'+k]@rx(.16*lift)
        delta['clavicle'+k]=delta['chest']
        shoulder=chest+delta['chest']@(bones['upperarm'+k][0]-bones['chest'][0])
        wrist=shoulder+V((s*.049,-.038+.113*leg,-.243+.022*leg*leg+.005*sin(q)))
        if carry and s<0:wrist=shoulder+V((-.103,-.086+.025*leg,-.217+.008*sin(q)))
        if draw:wrist=shoulder+V((s*(.062+.013*bow),-.09-.032*bow,-.222-.013*bow if s<0 else -.201+.061*bow))
        if work:wrist=shoulder+V((s*.022,-.186-.02*sin(q*2),-.128+(s<0)*.061*cos(2*q)))
        if pray:wrist=shoulder+V((s*(.066+.048*lean),-.086-.101*lean,-.21+.321*lean))
        ik('upperarm'+k,'forearm'+k,shoulder,wrist,(s*.43,1,-.38))
        delta['hand'+k]=delta['forearm'+k]@ry(s*.06)
        delta['fingers'+k]=delta['hand'+k]@rz(-s*(1.09 if carry or draw or work else .29))
        delta['grip'+k]=delta['hand'+k]
    for name,(_,_,par) in bones.items():
        pb=rig.pose.bones[name];r=pb.bone.matrix_local.to_quaternion()
        parent=delta[par] if par else Q()
        result=r.inverted()@parent.inverted()@delta[name]@r
        if result.dot(pb.rotation_quaternion)<0:result.negate()
        pb.rotation_quaternion=result
        if name=='pelvis':pb.location=r.inverted()@(root*H)

def fbx(target,animated=False):
    bpy.ops.export_scene.fbx(filepath=str(target),use_selection=True,axis_forward='-Y',axis_up='Z',
        object_types={'MESH','ARMATURE'},use_mesh_modifiers=True,use_custom_props=False,
        apply_unit_scale=True,apply_scale_options='FBX_SCALE_NONE',bake_space_transform=False,
        mesh_smooth_type='FACE',colors_type='LINEAR',use_armature_deform_only=False,
        add_leaf_bones=False,bake_anim=animated,bake_anim_use_all_bones=True,bake_anim_use_all_actions=False,
        bake_anim_use_nla_strips=False,bake_anim_simplify_factor=0,path_mode='STRIP')
def clip_import(rig,bones,H,clip):
    frames=CLIPS[clip]
    action=bpy.data.actions.new(clip);action.use_fake_user=True
    rig.animation_data_create();rig.animation_data.action=action
    for t in range(frames+1):
        pose(rig,bones,H,clip,t/frames)
        for b in rig.pose.bones:
            b.keyframe_insert('rotation_quaternion',frame=t+1)
            if b.name=='pelvis':b.keyframe_insert('location',frame=t+1)
    return action
def generate(who,lod,save=True):
    sc=reset();woman=who=='Eira';H=168 if woman else 181
    obj,count,groups=body(who,lod,H,woman)
    rig,bones=skeleton(obj,woman,H,count,groups)
    obj.data.calc_loop_triangles()
    print(who,lod,'triangles',len(obj.data.loop_triangles),'bones',len(rig.pose.bones),flush=True)
    if not save:return obj,rig,bones,H
    assert all(0<len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<.01 for v in obj.data.vertices)
    focus(rig,obj);fbx(ART/who/('SK_'+who+'_LOD'+str(lod)+'.fbx'))
    if lod==0:
        focus(rig)
        for act,length in CLIPS.items():
            sc.frame_start=1;sc.frame_end=length+1
            clip_import(rig,bones,H,act)
            fbx(ART/who/('A_'+who+'_'+act+'.fbx'),True)
        rig.animation_data.action=bpy.data.actions['Idle']
        sc.frame_set(1);sc.frame_end=97
        focus(rig,obj)
        # Keep references relative to the source .blend, so Blender can find all 4K maps.
        for image in bpy.data.images:
            if image.source=='FILE' and image.filepath:image.filepath='//'+Path(image.filepath).name
        bpy.ops.wm.save_as_mainfile(filepath=str(ART/who/(who+'.blend')),compress=True,relative_remap=True)
if __name__=='__main__':
    for name in ['Finn','Eira']:
        for lod in [0,1,2]:generate(name,lod)
