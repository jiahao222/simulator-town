"""Run via UnrealEditor-Cmd -run=pythonscript only. Fail before launch on incomplete imports."""
import json
import hashlib
from pathlib import Path
import unreal as u
ROOT=Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
SRC=ROOT/'SourceArt'
report=ROOT/'Saved'/'FjordImport.json'
report.parent.mkdir(parents=True,exist_ok=True)
previous=json.loads(report.read_text(encoding='utf8')).get('gesture_sources',{}) if report.exists() else {}
gesture_sources={}
beats={'Offer':84,'Receive':84,'Propose':90,'Consider':104,'Decline':89,'Pledge':86,'Counter':94,'Withdraw':87}
if report.exists():report.unlink()
assets=u.AssetToolsHelpers.get_asset_tools()
lib=u.EditorAssetLibrary
graph=u.MaterialEditingLibrary
skel=u.SkeletalMeshEditorSubsystem
base='/Game/Fjord'
def put(o,**pairs):
    for name,value in pairs.items():o.set_editor_property(name,value)
    return o
def read(path,kind):
    if not lib.does_asset_exist(path):return None
    obj=lib.load_asset(path)
    if not isinstance(obj,kind):raise RuntimeError('Unexpected asset class '+path)
    return obj
def persist(obj):
    if not lib.save_loaded_asset(obj,False):raise RuntimeError('Failed to save '+obj.get_path_name())
    return obj
def load(src,folder,name,kind,skeleton=None):
    dest=base+'/'+folder
    path=dest+'/'+name
    found=read(path,kind)
    refresh=False
    if kind==u.AnimSequence and 'Unity' in src.parts:
        digest=hashlib.sha256(src.read_bytes()).hexdigest()
        gesture_sources[name]=digest
        refresh=bool(found and digest!=previous.get(name))
    if found and not refresh:return found
    task=put(u.AssetImportTask(),filename=str(src),destination_path=dest,destination_name=name,
             automated=True,replace_existing=refresh,save=True)
    if kind!=u.Texture2D:
        mesh=kind==u.SkeletalMesh
        anim=kind==u.AnimSequence
        typ=u.FBXImportType
        mode=typ.FBXIT_ANIMATION if anim else typ.FBXIT_SKELETAL_MESH if mesh else typ.FBXIT_STATIC_MESH
        opts=put(u.FbxImportUI(),automated_import_should_detect_type=False,
            import_as_skeletal=mesh or anim,import_mesh=not anim,import_animations=anim,
            import_materials=False,import_textures=False,create_physics_asset=False,
            mesh_type_to_import=mode)
        if anim:
            put(opts,skeleton=skeleton)
            data=opts.get_editor_property('anim_sequence_import_data')
            precise=name.rsplit('_',1)[-1] in beats
            put(data,import_bone_tracks=True,use_default_sample_rate=not precise)
            if precise:put(data,custom_sample_rate=60)
        else:
            data=opts.get_editor_property('skeletal_mesh_import_data' if mesh else 'static_mesh_import_data')
            put(data,vertex_color_import_option=u.VertexColorImportOption.REPLACE,
                normal_import_method=u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS)
            if not mesh:put(data,combine_meshes=True,auto_generate_collision=False,generate_lightmap_u_vs=False)
        put(data,convert_scene=True,convert_scene_unit=True,force_front_x_axis=False)
        put(task,options=opts)
    assets.import_asset_tasks([task])
    if refresh and not any(isinstance(o,u.AnimSequence) for o in task.get_objects()):
        raise RuntimeError('Animation refresh failed '+name)
    obj=read(path,kind)
    if not obj:
        matches=[o for o in task.get_objects() if isinstance(o,kind)]
        if len(matches)!=1 or not lib.rename_loaded_asset(matches[0],path):
            raise RuntimeError('Import failed '+str(src)+' -> '+path+' '+str(task.get_editor_property('imported_object_paths')))
        obj=read(path,kind)
    return persist(obj)
def material(folder,name,tex=None,tint=None):
    dest=base+'/'+folder
    path=dest+'/'+name
    m=read(path,u.Material)
    if not m:m=assets.create_asset(name,dest,u.Material,u.MaterialFactoryNew())
    # Only these generated master materials are managed by this importer.
    graph.delete_all_material_expressions(m)
    put(m,two_sided=True)
    graph.set_material_usage(m,u.MaterialUsage.MATUSAGE_SKELETAL_MESH)
    def expr(typ,x,y,**props):
        return put(graph.create_material_expression(m,typ,x,y),**props)
    def socket(node,prop,channel=''):
        if not graph.connect_material_property(node,channel,prop):raise RuntimeError('Failed material property on '+path)
    def wire(a,b,pin):
        if not graph.connect_material_expressions(a,'',b,pin):raise RuntimeError('Failed material pin '+pin)
    mp=u.MaterialProperty
    if not tex:
        rgb=expr(u.MaterialExpressionVertexColor,-340,-60)
        rough=expr(u.MaterialExpressionConstant,-310,144,r=.81)
        socket(rough,mp.MP_ROUGHNESS)
    else:
        st=u.MaterialSamplerType
        def sample(key,mode,x,y):
            return expr(u.MaterialExpressionTextureSample,x,y,texture=tex[key],sampler_type=mode)
        rgb=sample('BaseColor',st.SAMPLERTYPE_COLOR,-980,-210)
        if tint:
            tone=expr(u.MaterialExpressionDesaturation,-690,-160)
            wire(rgb,tone,'')
            dye=expr(u.MaterialExpressionVectorParameter,-659,44,parameter_name='Pelt',default_value=u.LinearColor(*tint,1))
            out=expr(u.MaterialExpressionMultiply,-316,-210)
            wire(tone,out,'A');wire(dye,out,'B');rgb=out
        orm=sample('ORM',st.SAMPLERTYPE_MASKS,-368,141)
        socket(orm,mp.MP_ROUGHNESS,'G');socket(orm,mp.MP_METALLIC,'B')
        normal=sample('Normal',st.SAMPLERTYPE_NORMAL,-370,488)
        socket(normal,mp.MP_NORMAL)
    socket(rgb,mp.MP_BASE_COLOR)
    ambient=expr(u.MaterialExpressionMultiply,-300,-420,const_b=.205 if tex else .154)
    wire(rgb,ambient,'A')
    socket(ambient,mp.MP_EMISSIVE_COLOR)
    return persist(m)
def glow():
    label='M_Glint'
    m=read(base+'/Camp/'+label,u.Material)
    if not m:m=assets.create_asset(label,base+'/Camp',u.Material,u.MaterialFactoryNew())
    graph.delete_all_material_expressions(m)
    put(m,two_sided=True,shading_model=u.MaterialShadingModel.MSM_UNLIT)
    graph.set_material_usage(m,u.MaterialUsage.MATUSAGE_INSTANCED_STATIC_MESHES)
    v=put(graph.create_material_expression(m,u.MaterialExpressionVectorParameter,-300,0),
          parameter_name='Tint',default_value=u.LinearColor(3.4,1.88,.4,1))
    if not graph.connect_material_property(v,'',u.MaterialProperty.MP_EMISSIVE_COLOR):
        raise RuntimeError('Glint material did not compile')
    return persist(m)
def sky():
    label='M_North'
    m=read(base+'/Camp/'+label,u.Material)
    if not m:m=assets.create_asset(label,base+'/Camp',u.Material,u.MaterialFactoryNew())
    graph.delete_all_material_expressions(m)
    put(m,two_sided=True,shading_model=u.MaterialShadingModel.MSM_UNLIT)
    view=graph.create_material_expression(m,u.MaterialExpressionCameraVectorWS,-700,0)
    src=(ROOT/'Tools'/'firmament.ush').read_text(encoding='utf8')
    node=put(graph.create_material_expression(m,u.MaterialExpressionCustom,-440,0),
        code=src,description='Polar night',inputs=[put(u.CustomInput(),input_name='Observer')],
        output_type=u.CustomMaterialOutputType.CMOT_FLOAT3)
    if not graph.connect_material_expressions(view,'',node,'Observer'):
        raise RuntimeError('Invalid sky input')
    if not graph.connect_material_property(node,'',u.MaterialProperty.MP_EMISSIVE_COLOR):
        raise RuntimeError('Invalid sky output')
    return persist(m)
def terrain():
    label='M_Tundra'
    m=read(base+'/Camp/'+label,u.Material)
    if not m:m=assets.create_asset(label,base+'/Camp',u.Material,u.MaterialFactoryNew())
    graph.delete_all_material_expressions(m)
    put(m,two_sided=True)
    def connect(name,expr):
        if not graph.connect_material_expressions(expr,'',blend,name):
            raise RuntimeError('Missing tundra input '+name)
    inputs=['SurfaceColor','SitePosition']+['Damp'+str(i) for i in range(6)]
    src='float mask=0.0;\n'
    for p in inputs[2:]:
        src+='mask = max(mask,1.0-smoothstep(.52,1.,length(SitePosition.xy-'+p+'.xy)/max(.001,'+p+'.z)));\n'
    inputs.extend(['RootXY','RowXY'])
    # Use the camp's coordinates so soil detail follows rotation and scale.
    src+='''float2 delta=SitePosition.xy-RootXY.xy;
float2 planar=float2(dot(delta,RowXY.xy),dot(delta,float2(-RowXY.y,RowXY.x)));
float2 uv=planar*.138;
float2 tile=floor(uv);
float2 fracPart=frac(uv);
fracPart=fracPart*fracPart*(3.-2.*fracPart);
float4 corners=frac(sin(dot(tile,float2(21.871,37.713))+float4(0.,21.871,37.713,59.584))*8914.85);
float grain=lerp(lerp(corners.x,corners.y,fracPart.x),lerp(corners.z,corners.w,fracPart.x),fracPart.y);
float3 soil=lerp(SurfaceColor,dot(SurfaceColor,float3(.25,.66,.09)).xxx,.13);
return soil*lerp(float3(.8,.91,.87),float3(.31,.59,.47),mask)*(.67+.65*grain);'''
    blend=put(graph.create_material_expression(m,u.MaterialExpressionCustom,-390,0),
         code=src,description='Damp earth',inputs=[put(u.CustomInput(),input_name=name) for name in inputs],
         output_type=u.CustomMaterialOutputType.CMOT_FLOAT3)
    connect(inputs[0],graph.create_material_expression(m,u.MaterialExpressionVertexColor,-830,-380))
    connect(inputs[1],graph.create_material_expression(m,u.MaterialExpressionWorldPosition,-830,-190))
    for i,p in enumerate(inputs[2:]):
        connect(p,put(graph.create_material_expression(m,u.MaterialExpressionVectorParameter,-830,i*210),
                      parameter_name=p,default_value=u.LinearColor(0,0,0,1)))
    if not graph.connect_material_property(blend,'',u.MaterialProperty.MP_BASE_COLOR):raise RuntimeError('Earth paint')
    val=put(graph.create_material_expression(m,u.MaterialExpressionConstant,-310,405),r=.96)
    graph.connect_material_property(val,'',u.MaterialProperty.MP_ROUGHNESS)
    val=put(graph.create_material_expression(m,u.MaterialExpressionConstant,-310,520),r=.086)
    graph.connect_material_property(val,'',u.MaterialProperty.MP_SPECULAR)
    bounce=put(graph.create_material_expression(m,u.MaterialExpressionMultiply,-310,611),const_b=.192)
    graph.connect_material_expressions(blend,'',bounce,'A')
    graph.connect_material_property(bounce,'',u.MaterialProperty.MP_EMISSIVE_COLOR)
    return persist(m)
def outfit(who):
    maps={}
    tc=u.TextureCompressionSettings
    for key in ['BaseColor','Normal','ORM']:
        src=SRC/who/(key+('.png' if key=='Normal' else '.jpg'))
        tex=load(src,who,'T_'+who+'_'+key,u.Texture2D)
        put(tex,compression_settings={'BaseColor':tc.TC_DEFAULT,'Normal':tc.TC_NORMALMAP,'ORM':tc.TC_MASKS}[key],
            srgb=key=='BaseColor',flip_green_channel=key=='Normal')
        maps[key]=persist(tex)
    tint=(1.15,.69,.38) if who=='Finn' else (1.05,.81,.57)
    return {'body':material(who,'M_'+who+'_Body',maps),'hide':material(who,'M_'+who+'_Hide',maps,tint),
            'fiber':fiber}
def resident(who):
    folder=SRC/who
    mats=outfit(who)
    sk=load(folder/('SK_'+who+'_LOD0.fbx'),who,'SK_'+who,u.SkeletalMesh)
    skeleton=sk.get_editor_property('skeleton')
    if not skeleton:raise RuntimeError(who+' has no skeleton')
    for lod in (1,2):
        if skel.get_lod_count(sk)<=lod:
            result=skel.import_lod(sk,lod,str(folder/('SK_'+who+'_LOD'+str(lod)+'.fbx')))
            if result!=lod:raise RuntimeError(who+' LOD import failed '+str(lod))
    slots=list(sk.get_editor_property('materials'))
    if len(slots)<3:raise RuntimeError('Missing body/hide/fiber slots '+who)
    labels=[]
    for i,slot in enumerate(slots):
        label=str(slot.get_editor_property('material_slot_name')).lower()
        key=next((k for k in mats if k in label),['body','hide','fiber'][i%3])
        put(slot,material_interface=mats[key]);labels.append(key)
    put(sk,materials=slots);persist(sk);persist(skeleton)
    lengths={}
    shared=ROOT.parents[1]/'Unity'/'Fjordkin'/'Assets'/'Resources'/'Fjord'/who
    actions=['Idle','Walk','Carry','Draw','Work','Bless','Shelter','Flinch','Salute']
    extra=["Dance","Rest","Chat","Chop","Paddle","Gather","Pluck","Bind","Lift","SetDown","Examine","Weave","Strike","Tend","Offer","Receive","Point","Listen","Nod","Watch","Ponder","Kneel","Eat","Drink","Propose","Consider","Decline","Pledge","Counter","Withdraw"]
    for action in actions+extra:
        name='A_'+who+'_'+action
        seq=load((shared if action in extra else folder)/(name+'.fbx'),who,name,u.AnimSequence,skeleton)
        if seq.get_editor_property('skeleton')!=skeleton:raise RuntimeError('Incompatible animation '+name)
        duration=seq.get_editor_property('sequence_length')
        if duration<=0:raise RuntimeError('Empty animation '+name)
        if action in beats and abs(duration*60-beats[action])>.51:
            raise RuntimeError(f'{name}: expected {beats[action]} intervals at 60 Hz, got {duration}s')
        lengths[action]=float(duration)
    return {'lods':skel.get_lod_count(sk),'materials':labels,'actions':lengths}
for folder in ['Camp','Finn','Eira']:
    if not lib.does_directory_exist(base+'/'+folder):lib.make_directory(base+'/'+folder)
# Build assets without compiling editor-only shaders. UE compiles the graph on first play.
sky()
fiber=material('Camp','M_Fiber')
light=glow()
soil=terrain()
result={who:resident(who) for who in ('Finn','Eira')}
props=[]
for source in sorted((SRC/'Camp').glob('SM_*.fbx')):
    obj=load(source,'Camp',source.stem,u.StaticMesh)
    obj.set_material(0,light if source.stem=='SM_glint' else soil if source.stem=='SM_fen' else fiber);persist(obj);props.append(source.stem)
if len(props)<18:raise RuntimeError('Missing camp sources')
result['props']=props
result['gesture_sources']=gesture_sources
lib.save_directory(base,only_if_is_dirty=True,recursive=True)
report.write_text(json.dumps(result,indent=2),encoding='utf8')
u.log('Fjordkin assets ready: '+str(report))
