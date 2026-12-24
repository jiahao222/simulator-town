using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
namespace Fjordkin {
// One dynamic mesh per camp. Positions are in tabletop units and follow both hands.
public sealed class WeatherArt {
    struct Pulse {public string kind; public Vector3 site,basePt;public Quaternion align; public float age,duration;public int seed;}
    readonly List<Pulse> live=new List<Pulse>(12);
    readonly List<Vector3> verts=new List<Vector3>(8200);
    readonly List<Vector2> uv=new List<Vector2>(8200);
    readonly List<Color32> colors=new List<Color32>(8200);
    readonly List<int> idx=new List<int>(12300);
    readonly Mesh mesh;
    readonly Transform root;
    Vector3 right,up,eye;
    float clock;
    int serial;
    static float Hash(int i){unchecked{uint v=(uint)i*0x9e3779b9u;v=(v^(v>>16))*0x85ebca6bu;v=(v^(v>>13))*0xc2b2ae35u;return (v>>8)*(1f/16777216);}}
    static Vector3 V(float angle)=>new Vector3(Mathf.Cos(angle),0,Mathf.Sin(angle));
    public WeatherArt(Transform parent){
        root=Hearth.Node("Weather",parent);
        mesh=new Mesh{name="Weather ribbons"};mesh.MarkDynamic();
        root.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
        var r=root.gameObject.AddComponent<MeshRenderer>();r.sharedMaterial=new Material(Resources.Load<Shader>("Veil"));
        r.shadowCastingMode=ShadowCastingMode.Off;r.receiveShadows=false;
    }
    public void Play(string kind,Vector3 p){
        live.Add(new Pulse{kind=kind,site=Vector3.zero,basePt=Atlas.Ground(p),align=Atlas.Upright(p),seed=113*(++serial),duration=kind=="rain"?6.4f:kind=="bolt"?1.28f:kind=="pour"?1.7f:2.75f});
        if(live.Count>14)live.RemoveAt(0);
    }
    void Quad(Vector3 a,Vector3 b,Vector3 c,Vector3 d,Color color,float fade){
        if(verts.Count>64500||color.a<.002f)return;
        int k=verts.Count;
        verts.Add(a);verts.Add(b);verts.Add(c);verts.Add(d);
        uv.Add(new Vector2(-1,-fade));uv.Add(new Vector2(1,-fade));uv.Add(new Vector2(1,fade));uv.Add(new Vector2(-1,fade));
        Color32 tint=color;colors.Add(tint);colors.Add(tint);colors.Add(tint);colors.Add(tint);
        idx.Add(k);idx.Add(k+1);idx.Add(k+2);idx.Add(k);idx.Add(k+2);idx.Add(k+3);
    }
    void Mist(Vector3 p,float w,float h,Color col){
        var a=right*w;var b=up*h;Quad(p-a-b,p+a-b,p+a+b,p-a+b,col,1);
    }
    void Streak(Vector3 p,Vector3 q,float r,Color c,float soft=0){
        Vector3 n=Vector3.Cross(q-p,eye-p).normalized*r;Quad(p-n,p+n,q+n,q-n,c,soft);
    }
    void Ripple(Vector3 p,float r,float w,Color c,int steps=15){
        var a=Vector3.right;
        for(int j=1;j<=steps;j++){
            var b=V(j*2*Mathf.PI/steps);
            Quad(p+a*(r-w),p+a*(r+w),p+b*(r+w),p+b*(r-w),c,0);a=b;
        }
    }
    void Shower(Pulse b,bool rain){
        float t=b.age,life=b.duration,reach=rain?2.42f:1.45f,top=rain?5.24f:1.6f;
        float density=Mathf.SmoothStep(0,1,t/.84f)*Mathf.SmoothStep(0,1,(life-t)/1.2f);
        float wind=.34f+.14f*Mathf.Sin(t*1.7f);
        var basePt=b.site+Vector3.up*.083f;
        if(rain){
            for(int i=0;i<37;i++){
                float k=Hash(i+b.seed);
                var p=basePt+V(i*2.4f+t*.12f)*k*2+Vector3.up*(top+.65f*Hash(11*i)+.24f*Mathf.Sin(i+t*1.45f))-Vector3.right*wind;
                Mist(p,1.42f+.5f*k,.64f+.35f*Hash(i+77),new Color(.18f,.3f,.41f,density*.28f));
                if(i%3==0)Mist(p+Vector3.up*.34f,1.06f,.57f,new Color(.53f,.68f,.82f,density*.24f));
            }
        }
        for(int i=0;i<(rain?318:111);i++){
            int id=b.seed+i*19;
            float phase=Hash(id),cycle=.62f+phase*.45f;
            float u=(t-phase*(rain?.95f:.38f))/cycle;
            if(u<0)continue;
            int pass=Mathf.FloorToInt(u);
            if(!rain&&pass>0)continue;
            float age=u-pass;
            int k=id+pass*827;
            float f=Mathf.Sqrt(Hash(k+51));
            float spread=rain?reach*f:reach*f*.76f;
            var land=basePt+V(6.28318f*Hash(k+37))*spread;
            if((land.x*land.x+land.z*land.z)>191)continue;
            float opacity=density*(.32f+.57f*Hash(k+66));
            float drop=age/.69f;
            if(drop<1){
                float y=top*(1-drop*(.53f+.47f*drop));
                var p=land+Vector3.up*y-Vector3.right*(wind*y*.31f);
                var dir=Vector3.up-Vector3.right*wind*.32f;
                Streak(p,p+dir*(.19f+.47f*drop),.009f+.011f*phase,new Color(.55f,.84f,1,opacity),.9f);
            }else{
                float a=(age-.69f)/.31f;
                var tint=new Color(.63f,.86f,.93f,opacity*(1-a));
                if(i%3==0)Ripple(land,.042f+.29f*Mathf.Sqrt(a),.02f,tint,11);
                var v=V(i*1.75f);
                var p=land+v*(a*.24f)+Vector3.up*(a*(1-a)*.72f);
                Mist(p,.046f,.06f,tint);
            }
        }
        for(int i=0;i<11;i++){
            var p=basePt+V(i*2.4f+.26f*t)*1.5f+Vector3.up*.23f;
            Mist(p,1.39f,.43f,new Color(.52f,.75f,.87f,density*.1f));
        }
    }
    void Flash(Pulse b){
        float t=b.age;
        float bright=Mathf.Exp(-13*t)+.77f*Mathf.Exp(-27*Mathf.Abs(t-.21f))+.4f*Mathf.Exp(-26*Mathf.Abs(t-.49f));
        var at=b.site+Vector3.up*.17f;
        var world=root.TransformPoint(b.basePt+b.align*at);Shader.SetGlobalVector("_Flash",new Vector4(world.x,world.y,world.z,bright*14));
        Vector3 prev=at;
        for(int i=1;i<=19;i++){
            int j=b.seed+i+(int)(t*7)*28;
            var p=at+Vector3.up*(.38f*i)+V(Hash(j)*6.28f)*(.12f+.025f*i)+Vector3.right*(i*.061f);
            Streak(prev,p,.22f,new Color(.29f,.49f,1,bright*.53f));
            Streak(prev,p,.056f,new Color(.91f,.98f,1,bright*3));
            if(i%4==1)Streak(p,p+V(i)*1.3f-Vector3.up*1.7f,.032f,new Color(.74f,.86f,1,bright));
            prev=p;
        }
        Mist(at,2.4f,1.6f,new Color(.72f,.9f,1,bright));
        Ripple(at,.15f+t*3,.05f,new Color(.79f,.88f,1,.72f*(1-t)),36);
    }
    void WeatherFront(float left){
        float fall=clock*1.62f,breeze=.17f+.07f*Mathf.Sin(clock*.82f);
        float a=Mathf.Min(1,left*3);
        for(int i=0;i<610;i++){
            float z=Hash(303+i*7),f=fall*(1+z*.35f)+Hash(i*37);
            int n=Mathf.FloorToInt(f);float u=f-n;
            float x=(Hash(n+i*211)-.5f)*22,y=(Hash(n+i*539)-.5f)*22;
            var p=new Vector3(x+breeze*3*u,6*(1-u),y);
            if(p.sqrMagnitude>150)continue;
            Streak(p,p+new Vector3(breeze,-1,.035f)*(.23f+.46f*z),.006f+.005f*z,new Color(.62f,.82f,.94f,a*(.17f+.29f*z)));
            if(u<.11f)Ripple(new Vector3(x+.54f,.034f,y),.03f+u*1.26f,.016f,new Color(.74f,.9f,1,a*(.37f-u*3)),7);
        }
    }
    public void Tick(Camera view,bool fire,Vector3 pit,float rain){
        verts.Clear();colors.Clear();uv.Clear();idx.Clear();clock+=Time.deltaTime;
        right=root.InverseTransformDirection(view.transform.right);up=root.InverseTransformDirection(view.transform.up);
        eye=root.InverseTransformPoint(view.transform.position);
        Shader.SetGlobalVector("_Flash",Vector4.zero);
        if(rain>0)WeatherFront(rain);
        if(fire){
            Mist(pit+Vector3.up*.52f,1.08f,1.36f,new Color(1,.26f,.036f,.19f+.046f*Mathf.Sin(clock*9)));
            for(int i=0;i<19;i++){
                float f=Mathf.Repeat(i*.353f+clock*.31f,1);
                var p=pit+new Vector3(.25f*Mathf.Sin(i+f*4)+f*.32f,.8f+f*2.4f,.18f*Mathf.Sin(i));
                Mist(p,.32f+f*.48f,.48f+f*.39f,new Color(.56f,.52f,.46f,.14f*(1-f)));
            }
        }
        for(int i=live.Count-1;i>=0;i--){
            var b=live[i];b.age+=Mathf.Min(.075f,Time.deltaTime);live[i]=b;
            if(b.age>b.duration){live.RemoveAt(i);continue;}
            var oldRight=right;var oldUp=up;var oldEye=eye;
            var inverse=Quaternion.Inverse(b.align);
            eye=inverse*(eye-b.basePt);right=inverse*right;up=inverse*up;
            int first=verts.Count;
            if(b.kind=="rain"||b.kind=="pour")Shower(b,b.kind=="rain");
            else if(b.kind=="bolt")Flash(b);
            else{
                float q=b.age/b.duration;
                var tint=new Color(1,.76f,.32f,.88f*(1-q));
                var p=b.site+Vector3.up*.08f;
                Ripple(p,.32f+Mathf.Sqrt(q)*2.35f,.072f*(1-q),tint,54);
                for(int j=0;j<46;j++)Mist(p+V(2.399f*j+q)*1.4f+Vector3.up*(q*(1+Hash(j)*3.3f)),.056f,.17f,tint);
            }
            for(int j=first;j<verts.Count;j++)verts[j]=b.basePt+b.align*verts[j];
            right=oldRight;up=oldUp;eye=oldEye;
        }
        mesh.Clear();mesh.SetVertices(verts);mesh.SetUVs(0,uv);mesh.SetColors(colors);mesh.SetTriangles(idx,0,true);
    }
}
}
