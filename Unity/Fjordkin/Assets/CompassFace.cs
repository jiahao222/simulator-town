using UnityEngine;
using UnityEngine.UI;

namespace Fjordkin {
// Polar geometry shared with the hit test. All distances in canvas units.
public sealed class CompassFace : MaskableGraphic {
    public int count,hot;
    static Color32 C(int hex, int alpha=255)=>new Color32((byte)(hex>>16),(byte)(hex>>8),(byte)hex,(byte)alpha);
    static Vector2 V(float a,float r)=>new Vector2(Mathf.Sin(a*Mathf.Deg2Rad)*r,Mathf.Cos(a*Mathf.Deg2Rad)*r);
    static void Quad(VertexHelper vh,Vector2 a,Vector2 b,Vector2 c,Vector2 d,Color32 top,Color32 low){
        int n=vh.currentVertCount;
        vh.AddVert(a,low,Vector2.zero);vh.AddVert(b,top,Vector2.up);
        vh.AddVert(c,top,Vector2.one);vh.AddVert(d,low,Vector2.right);
        vh.AddTriangle(n,n+1,n+2);vh.AddTriangle(n,n+2,n+3);
    }
    static void Arc(VertexHelper vh,float start,float end,float inner,float outer,Color32 a,Color32 b){
        int n=Mathf.Max(1,Mathf.CeilToInt((end-start)/2.6f));
        for(int i=0;i<n;i++){
            float x=Mathf.Lerp(start,end,i/(float)n),y=Mathf.Lerp(start,end,(i+1f)/n);
            Quad(vh,V(x,inner),V(x,outer),V(y,outer),V(y,inner),a,b);
        }
    }
    static void Gem(VertexHelper vh,float a,float r,float w,float h,Color32 gold){
        var p=V(a,r);var side=V(a+90,w);
        Quad(vh,p-side,V(a,r+h),p+side,V(a,r-h),gold,C(0x926239));
    }
    protected override void OnPopulateMesh(VertexHelper v){
        v.Clear();var gilt=C(0xeac58a);var rim=C(0x8d7048);
        var teal=C(0x65c4be);int R=count==0?115:349;
        Arc(v,0,360,0,R+13,C(0x07131a,185),C(0x081318,239));
        Arc(v,0,360,R+5,R+8,gilt,rim);
        Arc(v,0,360,R-2,R+1,rim,gilt);
        if(count==0){
            Arc(v,0,360,92,96,rim,gilt);
            for(int i=0;i<8;i++)Gem(v,i*45,57,i%2==0?12:6,i%2==0?30:13,hot==-2?teal:gilt);
            Gem(v,0,0,17,27,teal);
            return;
        }
        for(int i=0;i<count;i++){
            float step=360f/count,a=i*step,b=a-step*.5f,e=a+step*.5f;
            bool lit=i==hot;
            Arc(v,b+.45f,e-.45f,128,330,lit?C(0x33736d):C(0x1c3038),lit?C(0x143940):C(0x0c1a21));
            Arc(v,b+1,e-1,327,lit?342:330,lit?teal:rim,lit?gilt:rim);
            Arc(v,b+.4f,e-.4f,129,131,rim,rim);
            Arc(v,b-.13f,b+.13f,135,333,gilt,rim);
            Gem(v,b,334,6,11,gilt);
            Gem(v,a,295,lit?10:6,lit?16:10,lit?teal:gilt);
        }
        for(int i=0;i<120;i++)Arc(v,3*i-.11f,3*i+.11f,340,i%5==0?348:344,rim,gilt);
        Arc(v,0,360,0,119,hot==-2?C(0x29534e):C(0x17282c),C(0x101d23));
        Arc(v,0,360,117,120,gilt,rim);
        Arc(v,0,360,106,108,rim,rim);
        Gem(v,0,85,6,11,teal);
        Gem(v,180,85,6,11,teal);
    }
}
}
