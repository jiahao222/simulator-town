using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Fjordkin {
// The camp tangent plane and the world share one north pole. The two stored
// coordinates are azimuthal distances in metres, not longitude in degrees.
public sealed class Atlas {
    public static float Radius{get;private set;}=128;
    public static float MaxArc=>Radius*Mathf.PI-.02f;
    public static Vector3 Core=>Vector3.down*Radius;
    static Vector3 phase,channel;
    static int seed;
    public static void Configure(int worldSeed,int metres){
        Radius=metres;seed=worldSeed;
        var random=new System.Random(worldSeed);
        phase=new Vector3(random.Next(7,387),random.Next(38,281),random.Next(16,362));
        float a=(216+worldSeed%69)*Mathf.Deg2Rad;
        channel=new Vector3(Mathf.Sin(a),0,Mathf.Cos(a));
    }
    readonly Transform table;
    readonly Material rock;
    readonly MeshCollider boundary;
    readonly int side;
    public static Vector3 Normal(Vector3 map){
        float r=Mathf.Sqrt(map.x*map.x+map.z*map.z);
        if(r<.0001f)return Vector3.up;
        float a=r/Radius,s=Mathf.Sin(a)/r;
        return new Vector3(map.x*s,Mathf.Cos(a),map.z*s);
    }
    public static Vector3 Map(Vector3 n){
        float d=Mathf.Sqrt(n.x*n.x+n.z*n.z);
        if(d<1e-6f)return n.y>=0?Vector3.zero:Vector3.forward*MaxArc;
        float arc=Mathf.Min(MaxArc,Radius*Mathf.Atan2(d,n.y));
        return new Vector3(n.x,0,n.z)*(arc/d);
    }
    static float Smooth(float a,float b,float t){
        float k=Mathf.Clamp01((t-a)/(b-a));return k*k*(3-2*k);
    }
    static float Noise(Vector3 p){
        p+=phase;
        return (Mathf.PerlinNoise(43.13f+p.x,32.68f+p.y)+
             Mathf.PerlinNoise(17.03f+p.y,59.97f+p.z)+Mathf.PerlinNoise(28.37f+p.z,46.07f+p.x))*.3333333f;
    }
    // Coasts use low frequency continental masses, plains, a separate ridged
    // range field and fine rock. Keep a low, dry shelf underneath the fen mesh.
    static float Elevation(Vector3 n){
        float r=Radius*Vector3.Distance(n,Vector3.up);
        if(r<11.7f)return 3.95f+Radius*(1/n.y-1);
        float basin=(Noise(n*2.92f)-.497f)*60+(Noise(n*7.8f)-.5f)*21;
        float shelf=(Noise(n*16.5f)-.5f)*6.3f+(Noise(n*36)-.5f)*2.7f;
        float ridge=1-Mathf.Clamp01(Mathf.Abs(Noise(n*9.7f)-.48f)*6);
        float peaks=Smooth(1,11,basin)*ridge*ridge*10;
        float raw=basin*.88f+shelf+peaks;
        float rim=Mathf.Max(1.4f,4.7f+shelf*.58f);
        float camp=n.y>.93f?3.964f+Radius*(1/n.y-1):4;
        float h=Mathf.Lerp(Mathf.Lerp(camp,rim,Smooth(11.7f,22,r)),Mathf.Clamp(raw,-16,21),Smooth(21,47,r));
        if(r>10&&r<79){
            var loc=Map(n);
            float along=Vector3.Dot(loc,channel);
            float lateral=(loc-along*channel).magnitude;
            float weight=Smooth(10,16,along)*(1-Smooth(55,72,along))*(1-Smooth(5.2f,13+3*Noise(n*18),lateral));
            float beach=Mathf.Clamp((31-along)*.51f,-4,4.5f);
            h=Mathf.Lerp(h,beach,weight);
        }
        return h;
    }
    static Vector3 OnGlobe(Vector3 n,float elevation)=>Core+n*(Radius-4+Mathf.Max(0,elevation));
    public static bool IsLand(Vector3 p)=>p.sqrMagnitude<12*12||Elevation(Normal(p))>.15f;
    public static Vector3 Ground(Vector3 map){
        if(map.x*map.x+map.z*map.z<13*13)return new Vector3(map.x,0,map.z);
        var n=Normal(map);
        return OnGlobe(n,Elevation(n));
    }
    public static Quaternion Upright(Vector3 map)=>map.sqrMagnitude<169?Quaternion.identity:Quaternion.FromToRotation(Vector3.up,Normal(map));
    static readonly Vector3[] Poles={Vector3.up,Vector3.forward,Vector3.right,Vector3.back,Vector3.left,Vector3.down};
    public Atlas(Transform parent){
        table=parent;
        side=Radius>240?188:Radius>160?144:Radius>95?112:90;
        var world=Hearth.Node("Northern sea",parent);
        rock=new Material(Resources.Load<Shader>("Atlas"));
        var mesh=Surface();
        world.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
        world.gameObject.AddComponent<MeshRenderer>().sharedMaterial=rock;
        boundary=world.gameObject.AddComponent<MeshCollider>();boundary.sharedMesh=mesh;
        Forest();
        rock.SetFloat("_WorldRadius",Radius);
    }
    Mesh Surface(){
        int w=side+1;
        int size=w*w*6;
        var pts=new Vector3[size];var coord=new Vector2[size];var tint=new Color32[size];
        var idx=new int[side*side*36];
        int it=0,vi=0;
        foreach(var face in Poles){
            Vector3 x=new Vector3(face.y,face.z,face.x);
            Vector3 y=Vector3.Cross(face,x);
            for(int row=0;row<w;row++)for(int col=0;col<w;col++){
                var n=(face+x*Mathf.Tan((2f*col/side-1)*Mathf.PI*.25f)+y*Mathf.Tan((2f*row/side-1)*Mathf.PI*.25f)).normalized;
                float h=Elevation(n);
                float moss=Noise(n*12.77f);
                float temp=Mathf.Abs(.34f*n.x+.55f*n.y+.762f*n.z);
                var c=Color.Lerp(new Color(.095f,.151f,.071f),new Color(.35f,.274f,.116f),Smooth(.38f,.63f,moss));
                c=Color.Lerp(c,new Color(.037f,.111f,.084f),Smooth(.46f,.62f,Noise(n*6.4f)));
                c=Color.Lerp(new Color(.41f,.323f,.17f),c,Smooth(.18f,1.58f,h));
                c=Color.Lerp(c,new Color(.196f,.186f,.16f),Smooth(5.8f,10.1f,h));
                c=Color.Lerp(c,new Color(.68f,.77f,.82f),Smooth(12,15,h+Mathf.Pow(temp,6)*12+moss*2.45f));
                float blend=Smooth(13,41,Vector3.Distance(n,Vector3.up)*Radius);
                tint[vi]=Color.Lerp(new Color(.047f,.064f,.018f),c,blend);
                pts[vi]=OnGlobe(n,h);coord[vi]=new Vector2(h,temp);
                if(row<side&&col<side){
                    idx[it++]=vi;idx[it++]=vi+1;idx[it++]=vi+w;
                    idx[it++]=vi+w;idx[it++]=vi+1;idx[it++]=vi+w+1;
                }
                vi++;
            }
        }
        var m=new Mesh{name="Coasts and uplands",indexFormat=size>65535?IndexFormat.UInt32:IndexFormat.UInt16};
        m.vertices=pts;m.uv=coord;m.colors32=tint;m.triangles=idx;
        m.RecalculateNormals();m.RecalculateBounds();
        return m;
    }
    void Forest(){
        var random=new System.Random(seed);
        float Rand()=>(float)random.NextDouble();
        var foliage=Hearth.Ink(Color.white,0);
        var verts=new List<Vector3>();var shades=new List<Color32>();var tri=new List<int>();
        // Sector batches keep the other hemisphere's woods out of the near view.
        for(int area=0;area<16;area++){
            verts.Clear();shades.Clear();tri.Clear();
            for(int i=0;i<Mathf.Min(2200,Radius*6.6f);i++){
                float v=2*Rand()-1,a=(area+Rand())*Mathf.PI/8,r=Mathf.Sqrt(1-v*v);
                var n=new Vector3(r*Mathf.Sin(a),v,r*Mathf.Cos(a));
                float h=Elevation(n);
                if(h<1.35f||h>9.5f||Radius*Vector3.Distance(n,Vector3.up)<14.3f||Noise(n*8.3f)+Rand()*.085f<(n.y>.96f?.45f:.508f))continue;
                if(n.y>0&&Vector3.Dot(n,channel)>0&&Mathf.Abs(Vector3.Dot(n,new Vector3(channel.z,0,-channel.x)))*Radius<1.8f)continue;
                float height=1.28f+2.01f*Rand(),yaw=Rand()*6.28f;
                var basePt=OnGlobe(n,h)-n*(.43f+Radius*.0008f);
                var x=Vector3.Cross(n,Vector3.right).normalized;
                var z=Vector3.Cross(x,n);
                var color=Color.Lerp(new Color(.016f,.047f,.03f),new Color(.056f,.138f,.068f),Rand());
                for(int ring=0;ring<3;ring++){
                    int start=verts.Count;
                    float y0=ring*.184f;
                    float width=height*(.258f-ring*.046f);
                    verts.Add(basePt+n*(height*(y0+.628f)));shades.Add(color*1.4f);
                    for(int j=0;j<6;j++){
                        float k=j*Mathf.PI/3+yaw+ring*.57f;
                        verts.Add(basePt+(x*Mathf.Cos(k)+z*Mathf.Sin(k))*width*(.77f+.34f*Rand())+n*(height*(y0+.067f*Rand())));
                        shades.Add(color*(.39f+Rand()*.56f));
                        tri.Add(start);tri.Add(start+1+j);tri.Add(start+1+(j+1)%6);
                    }
                }
            }
            var mesh=new Mesh{name="Fir groves"};mesh.SetVertices(verts);mesh.SetColors(shades);mesh.SetTriangles(tri,0);mesh.RecalculateNormals();
            var trees=Hearth.Node("Grove",table);
            trees.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
            trees.gameObject.AddComponent<MeshRenderer>().sharedMaterial=foliage;
        }
    }
    public Vector3 Anchor(Vector3 at){
        Vector3 n=Normal(at);
        var ray=new Ray(table.TransformPoint(Core+n*(Radius+24)),table.TransformDirection(-n));
        return boundary.Raycast(ray,out var hit,52*table.localScale.x)?table.InverseTransformPoint(hit.point):Ground(at);
    }
    public bool Pick(Ray ray,out Vector3 map,out Vector3 surface){
        // Cast on the real triangles so a ridge occludes the land behind it.
        if(boundary.Raycast(ray,out var hit,6)){
            surface=hit.point;
            var p=table.InverseTransformPoint(surface);
            map=p.sqrMagnitude<169?new Vector3(p.x,0,p.z):Map((p-Core).normalized);
            return true;
        }
        map=Vector3.zero;surface=ray.GetPoint(1.25f);return false;
    }
    public void Patches(Vector4[] patches)=>rock.SetVectorArray("_Wet",patches);
}
}
