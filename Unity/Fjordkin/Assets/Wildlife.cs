using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Fjordkin {
public sealed partial class Hearth {
    // A herd owns a finite stock in the simulation. The view only advances poses.
    sealed class AnimalView {
        public Transform pivot,body;
        public GameObject rig;
        public AnimationClip idle,eat,walk,gallop;
        public Herd herd;
        public int slot,frame;
        public float age,phase,stride;
        public bool small,hare;
        public Vector3 at,offset,face;
        public readonly List<Joint> joints=new List<Joint>();
    }
    struct Joint {public Transform bone;public Quaternion rest;public Vector3 axis;public int pair;}
    readonly Dictionary<long,AnimalView> wild=new Dictionary<long,AnimalView>();
    readonly List<long> gone=new List<long>();
    readonly Dictionary<string,Material> coats=new Dictionary<string,Material>();
    readonly Dictionary<string,AnimationClip[]> cycles=new Dictionary<string,AnimationClip[]>();
    static readonly Dictionary<string,float> sizes=new Dictionary<string,float>{
        {"Hare",.52f},{"Deer",1.46f},{"Stag",1.88f},{"Boar",.91f},{"Fox",.71f},{"Alpaca",1.57f},
        {"Wolf",1.01f},{"Horse",1.91f},{"Bull",1.58f},{"Donkey",1.61f}
    };
    int wildFrame;
    Material Fur(string key,string part){
        string slot=key+"/"+part;
        if(coats.TryGetValue(slot,out var dye))return dye;
        bool vertex=key=="Boar"||key=="Hare";
        Color c=key=="Alpaca"?new Color(.78f,.67f,.51f):key=="Fox"?new Color(.67f,.25f,.073f):
            key=="Wolf"?new Color(.34f,.34f,.33f):key=="Donkey"?new Color(.49f,.422f,.347f):
            key=="Bull"||key=="Horse"?new Color(.29f,.156f,.075f):new Color(.51f,.298f,.132f);
        if(part.Contains("White")||part.Contains("Light"))c=Color.Lerp(c,new Color(.88f,.81f,.67f),.74f);
        else if(part.Contains("Eye")||part.Contains("Hoov")||part=="Black"||part.Contains("Nose"))c=new Color(.052f,.038f,.033f);
        else if(part=="Horns"||part.Contains("Antler"))c=new Color(.38f,.29f,.16f);
        else if(part.Contains("Dark")||part.Contains("Muzzle")||part.Contains("Mane"))c*=.45f;
        else if(part=="Grey")c=new Color(.48f,.41f,.32f);
        if(key=="Stag")c=part=="Material.003"?new Color(.69f,.59f,.43f):part=="Material.010"?
            new Color(.29f,.18f,.11f):part=="Material.001"||part=="Material.011"?new Color(.067f,.052f,.043f):new Color(.44f,.25f,.117f);
        var coat=vertex?Resources.Load<Texture2D>("Wildlife/"+key+"Coat"):null;
        dye=Ink(coat?Color.white:c,1);
        if(coat)dye.mainTexture=coat;
        coats.Add(slot,dye);return dye;
    }
    AnimalView SpawnAnimal(Herd h,int i){
        string key=h.model=="Deer"&&i==1?"Stag":h.model;
        string resource="Wildlife/"+key;
        var prefab=Resources.Load<GameObject>(resource);
        var v=new AnimalView{slot=i,hare=key=="Hare",small=key=="Hare"||key=="Boar"};
        v.pivot=Node(key,Island);v.body=Node("Body pose",v.pivot);
        var root=v.rig=Object.Instantiate(prefab);
        root.name=key;
        var anim=root.GetComponent<Animation>();if(anim){anim.Stop();anim.enabled=false;}
        var ai=root.GetComponent<Animator>();if(ai)ai.enabled=false;
        var renderers=root.GetComponentsInChildren<Renderer>();
        var bounds=new Bounds();
        bool started=false;
        // Imported skinned bounds cover all poses and sometimes include FBX unit
        // conversion. Measure the actual bind pose once, before parenting it.
        var geometry=new Mesh();
        foreach(var r in renderers){
            var mats=r.sharedMaterials;
            for(int n=0;n<mats.Length;n++)mats[n]=Fur(key,mats[n]?mats[n].name:"");
            r.sharedMaterials=mats;r.shadowCastingMode=ShadowCastingMode.Off;r.receiveShadows=false;
            if(r is SkinnedMeshRenderer skin){
                skin.BakeMesh(geometry,true);
                var points=geometry.vertices;
                var matrix=skin.transform.localToWorldMatrix;
                foreach(var pt in points){
                    Vector3 world=matrix.MultiplyPoint3x4(pt);
                    if(started)bounds.Encapsulate(world);else{bounds=new Bounds(world,Vector3.zero);started=true;}
                }
            }
        }
        Object.Destroy(geometry);
        var bones=root.GetComponentsInChildren<Transform>();
        float height=sizes[key]*(i>1?.88f:1),scale=height/Mathf.Max(.001f,bounds.size.y);
        var head=System.Array.Find(bones,b=>b.name==(v.small?"Look":"Head"));
        var spine=System.Array.Find(bones,b=>b.name==(v.small?"Torso":"Body"));
        Vector3 forward=head&&spine?Vector3.ProjectOnPlane(head.position-spine.position,Vector3.up):Vector3.forward;
        var aim=forward.sqrMagnitude<.000001f?Quaternion.identity:Quaternion.Inverse(Quaternion.LookRotation(forward));
        var center=new Vector3(bounds.center.x,bounds.min.y,bounds.center.z);
        var anchor=Node("Alignment",v.body);
        root.transform.SetParent(anchor,false);
        anchor.localRotation=aim;
        anchor.localPosition=aim*(-center)*scale;
        anchor.localScale=Vector3.one*scale;
        Mark(v.pivot,shade,Vector3.up*.024f,height*(v.small?1.38f:.89f));
        if(!cycles.TryGetValue(key,out var samples)){
            samples=Resources.LoadAll<AnimationClip>(resource);cycles[key]=samples;
            Debug.Log("FJORD_FAUNA "+key+" height="+height+" source="+bounds+" tail="+forward+" clips="+samples.Length);
        }
        foreach(var c in samples){
            if(c.name.EndsWith("|Idle"))v.idle=c;
            if(c.name.EndsWith("|Walk"))v.walk=c;
            if(c.name.EndsWith("|Eating"))v.eat=c;
            if(c.name.EndsWith("|Gallop"))v.gallop=c;
        }
        if(v.small)foreach(var b in bones){
            int pair=b.name=="ForeL"||b.name=="HindR"?1:b.name=="ForeR"||b.name=="HindL"?-1:
                b.name=="Look"?2:b.name=="EarL"?3:b.name=="EarR"?4:0;
            if(pair!=0)v.joints.Add(new Joint{bone=b,rest=b.localRotation,axis=b.InverseTransformDirection(v.body.right),pair=pair});
        }
        v.phase=i*2.39996f+h.index*.77f+height*2.77f;
        v.offset=i==0?Vector3.zero:new Vector3(Mathf.Cos(v.phase),0,Mathf.Sin(v.phase))*(.86f+height*.6f+.09f*i);
        v.at=World(h.baseX,h.baseY)+v.offset;
        v.face=Quaternion.Euler(0,93+v.phase*100,0)*Vector3.forward;
        v.pivot.localPosition=Atlas.Ground(v.at);
        return v;
    }
    void UpdateWildlife(Frame f){
        ++wildFrame;
        if(f.wildlife!=null)foreach(var h in f.wildlife){
            if(!sizes.ContainsKey(h.model))continue;
            int count=Mathf.Min(4,Mathf.CeilToInt(Mathf.Sqrt(h.stock)));
            for(int i=0;i<count;i++){
                long id=((long)h.index<<24)|((long)h.model[0]<<16)|((long)h.model[1]<<8)|(uint)i;
                if(!wild.TryGetValue(id,out var v))wild[id]=v=SpawnAnimal(h,i);
                v.herd=h;v.frame=wildFrame;
            }
        }
        gone.Clear();
        foreach(var row in wild)if(row.Value.frame!=wildFrame)gone.Add(row.Key);
        foreach(long k in gone){Object.Destroy(wild[k].pivot.gameObject);wild.Remove(k);}
    }
    void MoveWildlife(float dt){
        foreach(var v in wild.Values){
            var h=v.herd;
            bool chase=v.slot==0&&!string.IsNullOrEmpty(h.actor);
            var home=World(h.baseX,h.baseY);
            if(!Atlas.IsLand(home)){v.pivot.gameObject.SetActive(false);continue;}
            if(v.pivot.gameObject.activeSelf==Globe)v.pivot.gameObject.SetActive(!Globe);
            if(Globe)continue;

            v.age+=dt;
            float t=v.age+v.phase,pace=Mathf.Sin(.92f*t);
            var where=chase?h.At()+new Vector3(.53f,0,.14f):home+v.offset+new Vector3(.67f*Mathf.Sin(t*.52f),0,.55f*Mathf.Cos(.74f*t));
            if(!Atlas.IsLand(where)||(where-state.spring.At()).sqrMagnitude<3.4f)where=home;
            Vector3 d=where-v.at;
            bool moving=d.sqrMagnitude>.021f&&(chase||pace>-.21f||d.sqrMagnitude>2.6f);
            if(moving){
                v.face=Vector3.RotateTowards(v.face,d.normalized,dt*5.4f,0);
                var p=Vector3.MoveTowards(v.at,where,dt*(chase?3.85f:v.hare?.81f:1.07f));
                v.at=Atlas.IsLand(p)?p:home;
            }
            v.pivot.localPosition=Atlas.Ground(v.at);
            v.pivot.localRotation=Atlas.Upright(v.at)*Quaternion.LookRotation(v.face);
            if(v.small){
                v.stride=Mathf.MoveTowards(v.stride,moving?1:0,dt*9);
                float beat=t*(v.hare?13:9),s=Mathf.Sin(beat)*v.stride;
                v.body.localPosition=Vector3.up*(v.hare?.12f:.025f)*Mathf.Max(0,s);
                foreach(var j in v.joints){
                    float a=j.pair>2?11*Mathf.Pow(Mathf.Max(0,Mathf.Cos(t*4+j.pair)),8):j.pair==2?
                        (1-v.stride)*(11+14*Mathf.Sin(1.94f*t))+s*3:s*j.pair*24;
                    j.bone.localRotation=j.rest*Quaternion.AngleAxis(a,j.axis);
                }
            }else{
                var clip=moving?(chase?v.gallop:v.walk):Mathf.Sin(t*.26f)>.15f?v.eat:v.idle;
                if(clip)clip.SampleAnimation(v.rig,Mathf.Repeat(t,clip.length));
            }
        }
    }
    void ReleaseWildlife(){foreach(var mat in coats.Values)Object.Destroy(mat);coats.Clear();wild.Clear();}
}
}
