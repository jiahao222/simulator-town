using UnityEngine;
using System.Collections.Generic;
namespace Fjordkin {
static class CraftMesh {
    // The same four physical measurements drive the silhouette, rim and base.
    public static Transform Build(Target obj,Transform parent,Material material){
        var root=Hearth.Node(obj.name,parent);
        root.localPosition=obj.At(.004f);
        var p=obj.geometry;
        var mesh=new Mesh{name=obj.id};
        var v=new List<Vector3>();var colors=new List<Color>();var idx=new List<int>();
        const int n=24;
        int key=17;
        foreach(char ch in obj.name)key=unchecked(key*31+ch);
        Color tone=Color.Lerp(new Color(.22f,.085f,.038f),new Color(.52f,.344f,.124f),(key&255)/255f);
        void Loop(float y,float radius,float light){
            int first=v.Count;
            for(int i=0;i<n;i++){
                float a=i*Mathf.PI*2/n;
                v.Add(new Vector3(Mathf.Cos(a)*radius*.005f,y*.01f,Mathf.Sin(a)*radius*.005f));
                colors.Add(tone*light*(i%2==0?.94f:1.05f));
                if(first==0)continue;
                int k=first+i,j=first+(i+1)%n;
                idx.Add(k-n);idx.Add(k);idx.Add(j);
                idx.Add(k-n);idx.Add(j);idx.Add(j-n);
            }
        }
        Loop(0,.001f,.42f);
        for(int j=0;j<=16;j++){
            float t=j/16f;
            float width=t<.46f?Mathf.SmoothStep(p[0],p[1],t/.46f):Mathf.SmoothStep(p[1],p[2],(t-.46f)/.54f);
            Loop(p[3]*t,width*(j%2==1?1.019f:1),j%2==0?.76f:1);
        }
        Loop(p[3],p[2]*.88f,1.21f);
        Loop(p[3]*.49f,p[1]*.88f,.51f);Loop(.1f,p[0]*.78f,.29f);Loop(.1f,.01f,.18f);
        mesh.SetVertices(v);mesh.SetColors(colors);mesh.SetTriangles(idx,0);mesh.RecalculateNormals();
        root.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
        root.gameObject.AddComponent<MeshRenderer>().sharedMaterial=material;
        return root;
    }
}
}
