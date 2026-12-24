using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace Fjordkin {
public sealed partial class Hearth {
    public Transform Table,Island;
    public readonly Atlas planet;
    readonly Vector4[] wetZones=new Vector4[6];
    public bool Globe=>Table.localScale.x*Atlas.Radius<1.35f;
    public static readonly Color Gold=new Color(1,.79f,.4f), Sea=new Color(.35f,.88f,.87f);
    public static Vector3 World(float x,float y,float h=0)=>new Vector3(y*.01f,h,x*.01f);
    readonly Material earth,wood,shade,fire,gold,water;
    readonly Transform sky,tree,hearth,spring,marker,heldFx,leanOne,leanTwo;
    readonly Transform[] embers=new Transform[17];
    readonly Dictionary<string,Transform> items=new Dictionary<string,Transform>();
    readonly Dictionary<string,Walker> actors=new Dictionary<string,Walker>();
    readonly Dictionary<string,Material> paints=new Dictionary<string,Material>();
    readonly Dictionary<string,AnimationClip> clips=new Dictionary<string,AnimationClip>();
    readonly WeatherArt effects;
    readonly Transform cursor;
    readonly Vector4[] pools=new Vector4[6];
    Frame state;
    public static Material Ink(Color c,float mode=3,bool soft=false){
        var m=new Material(Resources.Load<Shader>(soft?"Dusk":"Hearth")){enableInstancing=true};
        m.SetColor("_Dye",c);m.SetFloat("_Mode",mode);
        return m;
    }
    public static Transform Node(string label,Transform parent=null){
        var g=new GameObject(label).transform;
        g.SetParent(parent,false);return g;
    }
    public static Transform Shape(PrimitiveType type,Transform parent,Material paint,Vector3 p,Vector3 size){
        var g=GameObject.CreatePrimitive(type);
        UnityEngine.Object.Destroy(g.GetComponent<Collider>());
        var r=g.GetComponent<Renderer>();r.sharedMaterial=paint;
        r.shadowCastingMode=ShadowCastingMode.Off;r.receiveShadows=false;
        var t=g.transform;t.SetParent(parent,false);t.localPosition=p;t.localScale=size;
        return t;
    }
    public static LineRenderer Line(Transform parent, Material paint,float width){
        var lr=Node("Trace",parent).gameObject.AddComponent<LineRenderer>();
        lr.sharedMaterial=paint;lr.startWidth=lr.endWidth=width;lr.useWorldSpace=parent==null;
        lr.positionCount=0;lr.numCapVertices=3;
        return lr;
    }
    Transform Mark(Transform parent,Material paint,Vector3 p,float d){
        var t=Shape(PrimitiveType.Quad,parent,paint,p,new Vector3(d,d,1));
        t.localRotation=Quaternion.Euler(90,0,0);
        return t;
    }
    Transform Model(string key,Vector3 pos,float scale=1,float yaw=0,Transform parent=null){
        var source=Resources.Load<GameObject>("Fjord/Camp/SM_"+key);
        var t=UnityEngine.Object.Instantiate(source,parent?parent:Island,false).transform;
        t.localPosition=pos;t.localRotation=Quaternion.Euler(0,yaw,0)*source.transform.localRotation;
        t.localScale*=scale;
        foreach(var r in t.GetComponentsInChildren<Renderer>())r.sharedMaterial=key=="fen"?earth:wood;
        return t;
    }
    public Hearth(Frame f){
        Table=Node("Fjordkin");Island=Node("Reed shore",Table);
        wood=Ink(Color.white,0);earth=Ink(Color.white,4);
        shade=Ink(new Color(.008f,.012f,.02f,.73f),1,true);
        gold=Ink(Gold);fire=Ink(new Color(1,.52f,.13f));water=Ink(Sea);
        var night=Ink(Color.white,0,true);night.renderQueue=2800;
        sky=Shape(PrimitiveType.Sphere,null,night,Vector3.zero,Vector3.one*36);
        Model("fen",Vector3.zero);
        planet=new Atlas(Table);
        spring=Model("spring",f.spring.At(.037f),1.46f);
        Model("rushes",f.reeds.At(),1.15f,56);
        hearth=Model("hearth",f.hands.hearth.At(.05f));
        Mark(Island,shade,f.hands.hearth.At(.025f),3.2f);
        tree=Model("spruce",f.hands.tree.At(),.94f,137);
        leanOne=Model("lean",World(280,-771),1.26f,57);
        leanTwo=Model("lean",World(633,-595),1.08f,22);
        foreach(var v in f.hands.items){
            items[v.id]=f.hands.climate.primal&&v.id=="berries"?FoodParcel("berry",v.At(.04f),1.85f,Island):Model(v.model,v.At(v.model=="bundle"?.21f:.055f),1.38f,23);
            Mark(Island,shade,v.At(.021f),1.58f);
        }
        for(int i=0;i<31;i++){
            float a=Mathf.PI*2*i/31;
            Vector3 p=new Vector3(Mathf.Sin(a),0,Mathf.Cos(a))*(10.8f+Mathf.Sin(7*a));
            if(Vector3.Distance(p,f.spring.At())<2.4f || (p-World(280,-771)).magnitude<2)continue;
            Model("rockpile",p,.45f+.19f*Mathf.Cos(5*a),i*67);
            if(p.z>-2.7f && i%4!=1){
                Model("spruce",p,.83f+.31f*Mathf.Sin(8*a),i*53);
                Mark(Island,shade,p+Vector3.up*.04f,3.9f);
            }
            if(i%2==0)Model("rushes",p*.84f,.78f,39*i);
        }
        for(int i=0;i<13;i++){
            float a=-1.48f+i*.24f;
            Vector3 p=new Vector3(Mathf.Sin(a),-.06f,Mathf.Cos(a))*(11.74f+.5f*Mathf.Sin(i*7));
            if((p-f.spring.At()).magnitude>2.5f)Model("spruce",p,.95f+.39f*Mathf.Sin(3.9f*i),i*181);
        }
        for(int i=0;i<98;i++){
            float angle=i*2.39996f, d=12.3f+9*Mathf.Repeat(.618f*i,1);
            var place=new Vector3(Mathf.Sin(angle),0,Mathf.Cos(angle))*d;
            float height=.56f+.37f*Mathf.Sin(2.451f*i);
            var ground=Atlas.Ground(place);
            // A break in the southern grove leaves a clear view to the hearth.
            if(place.z>-.56f*d&&i%4!=1){
                var fir=Model("spruce",ground-Vector3.up*.17f,height,137*i);
                fir.localRotation=Atlas.Upright(place)*fir.localRotation;
            }else if(i%2==1)Model("rushes",ground,.62f,9*i);
            else Model("rockpile",ground-Vector3.up*.05f,.44f+height*.2f,129*i);
        }
        for(int i=0;i<embers.Length;i++)
            embers[i]=Shape(i<7?PrimitiveType.Sphere:PrimitiveType.Cube,Island,i%3==0?gold:fire,Vector3.zero,Vector3.one);
        effects=new WeatherArt(Island);
        cursor=Mark(Island,Ink(new Color(.38f,.95f,.89f,.9f),2,true),Vector3.zero,1.5f);
        marker=Mark(Island,Ink(Gold,2,true),Vector3.zero,1.6f);
        heldFx=Shape(PrimitiveType.Sphere,Island,water,Vector3.zero,new Vector3(.67f,.58f,.67f));
        UpdateState(f,Vector3.zero);
    }
    public void Release(){
        ReleaseWildlife();
        ReleaseGoods();
        UnityEngine.Object.Destroy(Table.gameObject);
        UnityEngine.Object.Destroy(sky.gameObject);
    }
    Walker Spawn(Resident p,int i){
        var root=Node(p.id,Island);
        root.localPosition=p.At(.008f);
        var rig=UnityEngine.Object.Instantiate(Resources.Load<GameObject>("Fjord/"+p.model+"/SK_"+p.model+"_LOD1"),root,false);
        var binder=rig.transform.Find("Armature");
        var a=binder.gameObject.AddComponent<Animation>();a.playAutomatically=false;a.cullingType=AnimationCullingType.AlwaysAnimate;
        var bones=binder.GetComponentsInChildren<Transform>().ToDictionary(t=>t.name);
        Vector3 forward=root.InverseTransformDirection(bones["toe_l"].position+bones["toe_r"].position-bones["foot_l"].position-bones["foot_r"].position);
        forward.y=0;
        var w=new Walker{body=new Expression(bones),root=root,anim=a,goal=root.localPosition,start=root.localPosition,hand=bones["grip_r"],left=bones["grip_l"],
            correction=Quaternion.Inverse(Quaternion.LookRotation(forward)),offset=Mathf.Repeat(.357f*i,1f)};
        foreach(var move in new[]{"Walk","Idle","Work","Carry","Draw","Bless","Shelter","Flinch","Salute","Dance","Rest","Chat","Chop","Paddle","Gather","Pluck","Bind","Lift","SetDown","Examine","Weave","Strike","Tend","Offer","Receive","Point","Listen","Nod","Watch","Ponder","Kneel","Eat","Drink","Propose","Consider","Decline","Pledge","Counter","Withdraw"}){
            var file="Fjord/"+p.model+"/A_"+p.model+"_"+move;
            if(!clips.TryGetValue(file,out var clip))
                clips[file]=clip=Resources.LoadAll<AnimationClip>(file).First(t=>!t.name.StartsWith("__"));
            a.AddClip(clip,move);
            a[move].wrapMode=Gesture(move)||move=="Lift"||move=="SetDown"||move=="Flinch"||move=="Salute"||move=="Bless"||move=="Shelter"?WrapMode.ClampForever:WrapMode.Loop;
        }
        Color[] dye={new Color(.52f,.68f,.75f),new Color(.8f,.47f,.28f),new Color(.66f,.76f,.55f),new Color(.87f,.73f,.53f)};
        foreach(var r in rig.GetComponentsInChildren<SkinnedMeshRenderer>()){
            r.updateWhenOffscreen=true;
            var mat=r.sharedMaterials;
            for(int j=0;j<mat.Length;j++){
                var kind=mat[j].name;
                if(kind=="Fiber"){mat[j]=wood;continue;}
                string key=p.model+kind+(kind=="Hide"?i%4:0);
                if(!paints.TryGetValue(key,out var paint)){
                    paint=Ink(kind=="Hide"?dye[i%4]:Color.white,kind=="Hide"?2:1);
                    paint.mainTexture=Resources.Load<Texture2D>("Fjord/"+p.model+"/BaseColor");
                    paints[key]=paint;
                }
                mat[j]=paint;
            }
            r.sharedMaterials=mat;
        }
        Mark(root,shade,new Vector3(.07f,.015f,.02f),1.38f);
        root.localScale=Vector3.one*(.92f+.032f*(i*7%5));
        w.height=root.localScale.x*(p.model=="Eira"?1.68f:1.81f);
        SetupDetail(rig,p.model,bones);
        return w;
    }
    public void UpdateState(Frame f,Vector3 target,float span=0){
        state=f;
        var climate=f.hands.climate;
        leanOne.gameObject.SetActive(!climate.primal||climate.shelter);
        leanTwo.gameObject.SetActive(!climate.primal||climate.shelter&&f.people.Length>8);
        hearth.gameObject.SetActive(!climate.primal||climate.fire>0||climate.shelter||f.hands.offer);
        UpdateGoods(f);
        UpdateWildlife(f);
        for(int i=0;i<f.people.Length;i++){
            var p=f.people[i];
            if(!actors.TryGetValue(p.id,out var w))actors.Add(p.id,w=Spawn(p,i));
            SetTarget(w,p,f,span);
            var load=p.prop;
            if(climate.primal&&load=="basket")load=p.material=="oat"||p.material=="meat"||p.material=="pea"?p.material:"berry";
            if(w.prop!=load){
                if(w.prop!="")w.gear[w.prop].gameObject.SetActive(false);
                w.prop=load;w.propAge=0;
                if(!string.IsNullOrEmpty(w.prop)){
                    if(!w.gear.TryGetValue(w.prop,out var prop)){
                        prop=RawFood(w.prop)?FoodParcel(w.prop,Vector3.zero,1,w.root):Model(w.prop,Vector3.zero,w.prop=="basket"?.7f:w.prop=="bucket"?1.14f:1,0,w.root);
                        w.gear.Add(w.prop,prop);
                    }
                    prop.gameObject.SetActive(true);
                }
            }
        }
        ReadSurroundings(f,span);
        foreach(var item in f.hands.items)items[item.id].gameObject.SetActive(item.stock>0||f.held==item.id);
        tree.gameObject.SetActive(f.hands.tree.standing);
        bool selected=!string.IsNullOrEmpty(f.selected)&&actors.ContainsKey(f.selected);
        marker.gameObject.SetActive(selected);
        foreach(var item in items)if(Array.Find(f.targets,t=>t.id==item.Key)==null)item.Value.gameObject.SetActive(false);
        foreach(var obj in f.targets){
            if(obj.id.StartsWith("art-")){
                if(!items.TryGetValue(obj.id,out var made)){
                    if(obj.vessel){
                        made=Raft(Island);
                        made.localPosition=obj.At(.21f);
                    }else made=CraftMesh.Build(obj,Island,wood);
                    items[obj.id]=made;
                }
                made.gameObject.SetActive(true);
                continue;
            }
            if(!obj.id.StartsWith("tool-")||items.ContainsKey(obj.id))continue;
            var vessel=Model("bucket",obj.At(.56f),1.3f);
            if(obj.geometry!=null && obj.geometry.Length==4)
                vessel.localScale=Vector3.Scale(vessel.localScale,new Vector3(obj.geometry[1]/6f,obj.geometry[3]/8f,obj.geometry[1]/6f));
            items[obj.id]=vessel;Mark(Island,shade,obj.At(.02f),1.1f);
        }
        if(!string.IsNullOrEmpty(f.kind))effects.Play(f.kind,f.center!=null?f.center.At():target);
    }
    public string Nearest(Ray ray,bool lift){
        float best=1;string chosen="";
        foreach(var t in state.targets){
            if(lift&&Array.IndexOf(t.ops,"lift")<0)continue;
            Vector3 local=t.At(t.height*.01f);
            if(actors.TryGetValue(t.id,out var person))local=person.root.localPosition+Vector3.up;
            for(int j=0;j<3;j++){
                local.y=t.height*.01f*(.36f+j*.49f);
                var q=Table.TransformPoint(local)-ray.origin;
                if(Vector3.Dot(q,ray.direction)<=0)continue;
                float d=Vector3.Cross(q,ray.direction).magnitude/(.01f*t.radius*Table.localScale.x);
                if(d<best){best=d;chosen=t.id;}
            }
        }
        return chosen;
    }
    public void Point(string id,Vector3 p,bool inside){
        var f=state;
        bool preview=f.pending&&f.radius>0&&f.center!=null;
        bool aim=f.aim!=""&&f.aim!="ring";
        var target=Array.Find(f.targets,t=>t.id==(f.focus!=""?f.focus:id));
        bool ground=f.focus=="ground";
        cursor.gameObject.SetActive(preview||ground||(aim&&inside)||(target!=null&&!aim));
        if(!cursor.gameObject.activeSelf)return;
        float radius=preview||aim?Mathf.Max(.75f,.01f*f.radius):ground?.48f:Mathf.Max(.68f,.01f*target.radius);
        Vector3 at=preview?f.center.At():aim?p:ground?f.at.At():actors.TryGetValue(target.id,out var walker)?walker.root.localPosition:target.At();
        var normal=Atlas.Upright(at);
        cursor.localRotation=normal*Quaternion.Euler(90,0,0);
        cursor.localPosition=Atlas.Ground(at)+normal*Vector3.up*.119f;
        cursor.localScale=Vector3.one*(Mathf.Max(radius,.012f/Table.localScale.x)*2.07f*(1+.024f*Mathf.Sin(3*Time.time)));
    }
    public void Animate(Camera view,Vector3 point,float fraction,float frameDelta=-1f){
        sky.position=view.transform.position;
        
        float dt=frameDelta>=0?frameDelta:Time.unscaledDeltaTime;
        MoveWildlife(state.speed==0?0:Mathf.Min(.085f,dt));
        foreach(var p in state.people){
            var w=actors[p.id];
            PlaceWalker(w,p,point,dt,fraction);
            if(p.id==state.selected)marker.localPosition=w.root.localPosition+Vector3.up*.036f;
        }
        PlaceTransfers();
        heldFx.gameObject.SetActive(state.held=="spring");heldFx.localPosition=point+Vector3.up*1.6f;
        foreach(var item in state.hands.items)
            items[item.id].localPosition=state.held==item.id?point+Vector3.up*1.4f:item.At(item.model=="bundle"?.21f:.055f);
        float time=Time.time;
        var center=hearth.localPosition;
        bool lit=state.hands.climate.fire>.01f;
        Shader.SetGlobalVector("_FirePoint",new Vector4(hearth.position.x,hearth.position.y+Table.localScale.x*.67f,hearth.position.z,1/Table.localScale.x));
        Shader.SetGlobalFloat("_Burn",lit?.92f+.12f*Mathf.Sin(15*time):0);
        for(int i=0;i<embers.Length;i++){
            var t=embers[i];t.gameObject.SetActive(lit);
            if(!lit)continue;
            float a=i*2.4f, k=Mathf.Repeat(.63f*time+.419f*i,1),radius=i<7?.2f:.15f+.33f*k;
            t.localPosition=center+new Vector3(radius*Mathf.Cos(a+k),i<7?.37f+.09f*Mathf.Sin(9*time+i):.47f+2.3f*k,radius*Mathf.Sin(a+k));
            t.localScale=i<7?new Vector3(.17f,.55f+.28f*Mathf.Sin(i+time*11),.18f):Vector3.one*(.041f*(1-k));
        }
        for(int i=0;i<pools.Length;i++){
            if(i>=state.hands.climate.pools.Length){pools[i]=wetZones[i]=Vector4.zero;continue;}
            var pool=state.hands.climate.pools[i];
            var world=Table.TransformPoint(Atlas.Ground(pool.At()));
            float r=pool.radius*.01f*Table.localScale.x;
            wetZones[i]=new Vector4(world.x,world.y,world.z,1/Mathf.Max(1e-7f,r*r));
            if(pool.At().sqrMagnitude>400){pools[i]=Vector4.zero;continue;}
            pools[i]=new Vector4(world.x,world.z,1/Mathf.Max(.0001f,pool.radius*.01f*Table.localScale.x),pool.amount);
        }
        earth.SetVectorArray("_Pools",pools);
        planet.Patches(wetZones);
        effects.Tick(view,state.hands.climate.fire>0,center,state.hands.climate.rain);
    }
}
}
