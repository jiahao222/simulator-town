using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Fjordkin {
public sealed partial class Hearth {
    sealed class Walker {
        public Expression body;
        public Transform root,hand,left,workpiece,axe,paddle,vessel;
        public readonly Dictionary<string,Transform> gear=new Dictionary<string,Transform>();
        public Animation anim;
        public Quaternion correction;
        public string current="",prop="";
        public Vector3 start,goal,face,incoming,outgoing;
        public float height,offset,propAge,fromPhase,toPhase;
        public bool timed,wrapBeat;
        public int beat;
        public Transform morsel,stone;
        public bool lifted,landing;
    }
    // Each detail level shares the same animated bones and materials.
    static void SetupDetail(GameObject rig,string model,Dictionary<string,Transform> bones){
        var main=rig.GetComponentInChildren<SkinnedMeshRenderer>();
        SkinnedMeshRenderer Variant(int lod){
            var asset=Resources.Load<GameObject>("Fjord/"+model+"/SK_"+model+"_LOD"+lod);
            var template=asset.GetComponentInChildren<SkinnedMeshRenderer>();
            var t=Node("Detail "+lod,main.transform.parent);
            t.localPosition=main.transform.localPosition;t.localRotation=main.transform.localRotation;t.localScale=main.transform.localScale;
            var alt=t.gameObject.AddComponent<SkinnedMeshRenderer>();
            alt.sharedMesh=template.sharedMesh;
            alt.rootBone=main.rootBone;
            alt.bones=template.bones.Select(b=>bones[b.name]).ToArray();
            alt.localBounds=main.localBounds;alt.sharedMaterials=main.sharedMaterials;
            return alt;
        }
        var group=rig.AddComponent<LODGroup>();
        var levels=new List<LOD>();
        if(Application.platform!=RuntimePlatform.Android)levels.Add(new LOD(.136f,new Renderer[]{Variant(0)}));
        levels.Add(new LOD(Application.platform==RuntimePlatform.Android?.082f:.040f,new Renderer[]{main}));
        levels.Add(new LOD(.0f,new Renderer[]{Variant(2)}));
        main.updateWhenOffscreen=false;
        group.SetLODs(levels.ToArray());
        group.size=1.88f;group.localReferencePoint=Vector3.up*.9f;
    }
    static bool Walking(string clip)=>clip=="Walk"||clip=="Carry";
    void SetTarget(Walker w,Resident p,Frame f,float span){
        bool first=w.current=="", lifted=f.held==p.id;
        bool placing=w.lifted&&!lifted;
        w.lifted=lifted;
        var next=p.At(.008f);
        var d=next-w.goal;d.y=0;
        bool tick=span>0&&f.speed>0;
        if(tick||first||placing){
            bool warp=placing||d.sqrMagnitude>6.25f;
            if(warp){w.landing=true;d=Vector3.zero;}
            w.start=warp?next:w.goal;
            w.goal=next;
            // Limit the tangent on sharp changes so the interpolated segment cannot turn backwards.
            w.incoming=Vector3.Dot(d,w.outgoing)>0?Vector3.ClampMagnitude(w.outgoing,d.magnitude):Vector3.zero;
            w.outgoing=d;
        }
        // A work site can sway slightly. Do not insert a walk cycle for
        // a small stance adjustment during an active hand motion.
        // Both sides start a timed interaction on the same tick. A last
        // partial stride settles into the pose during the crossfade.
        bool paired=p.timed&&(!string.IsNullOrEmpty(p.partner)||Gesture(p.clip));
        bool moving=!lifted&&!paired&&w.outgoing.sqrMagnitude>(Walking(p.clip)?.0001f:.0196f);
        bool release=!moving&&!lifted&&(w.current=="Lift"&&p.clip=="Carry"||
            w.current=="SetDown"&&(p.clip=="Walk"||p.clip=="Idle"));
        if(moving)w.face=w.outgoing;
        else if(p.look!=null&&(p.look.At()-next).sqrMagnitude>.0025f)w.face=p.look.At()-next;
        else if(w.face.sqrMagnitude<.001f)w.face=hearth.localPosition-next;
        w.face.y=0;
        if(first&&w.face.sqrMagnitude>.00001f)w.root.localRotation=Quaternion.LookRotation(w.face)*w.correction;
        string move=p.clip;
        bool reaction=p.afloat||move=="Shelter"||move=="Flinch"||move=="Salute"||move=="Bless";
        if(lifted)move="Idle";
        else if(moving&&!reaction)move=string.IsNullOrEmpty(p.prop)?"Walk":"Carry";
        else if(release)move=w.current;
        else if(!moving&&Walking(move))move="Idle";
        if(!moving&&Walking(p.clip)&&p.ahead!=null&&p.lead>.5f){
            var destination=p.ahead.At()-next;destination.y=0;
            if(destination.sqrMagnitude>.01f)w.face=destination;
        }
        if(!moving&&Walking(p.clip)&&move=="Idle"&&(Social(w.current)||w.current=="Watch"))move=w.current;
        bool timed=release||p.timed&&!lifted&&move==p.clip;
        if(timed&&(tick||first||!w.timed)){
            float phase=release?.999f:Mathf.Clamp01(p.phase);
            bool continuing=w.timed&&move==w.current;
            // Consecutive identical gestures share a closed rest pose. Finish
            // the previous beat instead of playing it backwards on reset.
            w.wrapBeat=continuing&&Gesture(move)&&w.toPhase>.65f&&phase<.35f;
            bool changed=!continuing||(!release&&p.beat!=w.beat&&move!="Listen"&&move!="Watch")||phase<w.toPhase;
            if(w.wrapBeat)changed=false;
            w.fromPhase=changed?phase:w.toPhase;
            w.toPhase=phase;w.beat=p.beat;
        }
        w.timed=timed;
        if(w.current!=move){
            bool match=Walking(move)&&Walking(w.current);
            float phase=match?Mathf.Repeat(w.anim[w.current].normalizedTime,1):
                        timed?w.fromPhase:
                        move=="Idle"||move=="Work"||move=="Gather"||move=="Pluck"||move=="Weave"||move=="Bind"||move=="Tend"?w.offset:0;
            if(first)w.anim.Play(move);
            else {
                bool changeHeight=move=="Pluck"||move=="Gather"||move=="Tend"||move=="Rest"||w.current=="Gather"||w.current=="Pluck";
                float blend=(Gesture(move)||Gesture(w.current)) ? .25f : timed?.172f:reaction?.14f:match?.18f:changeHeight?.34f:.245f;
                w.anim.CrossFade(move,f.speed>1?blend*.6f:blend);
            }
            w.anim[move].normalizedTime=phase;
            w.current=move;
        }
        if(tick&&Walking(move)){
            float stride=(move=="Carry"?.60f:.65f)*w.height;
            w.body.travel=Mathf.Min(d.magnitude/stride,3.6f*span);
            w.body.originPhase=w.anim[move].normalizedTime;
        }
        // Freeze outgoing clips too during confirmation, so warm starts do not jump phases.
        foreach(AnimationState a in w.anim){
            bool controlled=Walking(a.name)||(w.timed&&a.name==w.current)||(Gesture(a.name)&&a.name!=w.current);
            a.speed=f.speed==0||controlled?0:
                (f.speed>1?1.48f:1)*(a.name=="Idle"?.91f+.17f*w.offset:
                a.name=="Weave"||a.name=="Gather"||a.name=="Pluck"||a.name=="Bind"?.84f+.20f*p.vitality+.126f*w.offset:1);
        }
    }
    void PlaceWalker(Walker w,Resident p,Vector3 point,float dt,float fraction){
        var root=w.root;
        float phase=Mathf.Lerp(w.fromPhase,w.toPhase+(w.wrapBeat?1:0),Mathf.Clamp01(fraction));
        if(w.wrapBeat&&phase>=1)phase-=1;
        if(w.lifted||w.landing){
            var to=w.lifted?point+Vector3.up*1.28f:w.goal;
            root.localPosition=Vector3.Lerp(root.localPosition,to,1-Mathf.Exp(-22*dt));
            if(!w.lifted&&(root.localPosition-w.goal).sqrMagnitude<.001f)w.landing=false;
        }else{
            float t=Mathf.Clamp01(fraction),u=1-t;
            root.localPosition=w.start+(w.goal-w.start)*(t*t*(3-2*t))+w.incoming*(t*u*u)-w.outgoing*(t*t*u);
        }
        // Advance the feet by the same eased distance as the root, not by
        // a linear clock while the position is easing out of a turn.
        var segment=w.goal-w.start;
        float stride=segment.sqrMagnitude>.000001f?Vector3.Dot(root.localPosition-w.start,segment)/segment.sqrMagnitude:0;
        Articulate(w,p,dt,stride,phase);
        if(!w.lifted&&!w.landing&&root.localPosition.sqrMagnitude>121){
            var here=root.localPosition;
            here.y=0;
            var normal=Atlas.Normal(here);
            var surface=planet.Anchor(here);
            var height=p.afloat?.18f+.026f*Mathf.Sin(Time.time*3):.012f;
            root.localPosition=surface+normal*height;
        }
        if(p.afloat&&!w.vessel){
            w.vessel=Raft(root);
            w.vessel.localRotation=Quaternion.Inverse(w.correction);
        }
        if(w.vessel)w.vessel.gameObject.SetActive(p.afloat);
        if(p.afloat||w.current=="Chop"){
            bool boating=p.afloat;
            var grip=boating?w.paddle:w.axe;
            if(!grip){
                grip=Node(boating?"Oar":"Axe",root);
                var timber=Ink(new Color(.235f,.108f,.044f),3);
                var edge=Ink(new Color(.138f,.14f,.131f),3);
                Shape(PrimitiveType.Cylinder,grip,timber,new Vector3(0,boating?-.39f:.10f,0),new Vector3(.034f,boating?.73f:.32f,.034f));
                Shape(boating?PrimitiveType.Sphere:PrimitiveType.Cube,grip,boating?timber:edge,
                    new Vector3(0,boating?-1.08f:.36f,0),boating?new Vector3(.2f,.62f,.06f):new Vector3(.074f,.118f,.23f));
                if(boating)w.paddle=grip;else w.axe=grip;
            }
            grip.position=(w.hand.position+w.left.position)*.5f;
            var axis=(w.hand.position-w.left.position).normalized;
            if(boating&&Vector3.Dot(axis,root.up)<0)axis=-axis;
            grip.rotation=Quaternion.FromToRotation(Vector3.up,axis);
        }
        if(w.axe)w.axe.gameObject.SetActive(w.current=="Chop");
        if(w.paddle)w.paddle.gameObject.SetActive(p.afloat);
        bool working=w.current=="Work"&&p.atom=="skill"||w.current=="Bind"||w.current=="Weave";
        if(working&&!w.workpiece){
            w.workpiece=Node("Fibres",root);
            var cut=Ink(new Color(.46f,.281f,.078f),3);
            for(int i=0;i<7;i++){
                float a=i*2.4f;
                Shape(PrimitiveType.Cylinder,w.workpiece,cut,new Vector3(.019f*Mathf.Sin(a),0,.02f*Mathf.Cos(a)),
                    new Vector3(.012f,.64f+.056f*Mathf.Sin(i),.012f));
            }
        }
        if(w.workpiece)w.workpiece.gameObject.SetActive(working);
        if(working){
            Vector3 gap=w.hand.position-w.left.position;
            w.workpiece.position=(w.hand.position+w.left.position)*.5f;
            w.workpiece.rotation=Quaternion.FromToRotation(Vector3.up,gap);
            w.workpiece.localScale=new Vector3(1,gap.magnitude/(Table.localScale.x*root.localScale.x),1);
        }
        if(!string.IsNullOrEmpty(w.prop)){
            var gear=w.gear[w.prop];
            if(state.speed>0)w.propAge+=dt;
            var lean=Walking(w.current)?Mathf.Sin(w.anim[w.current].normalizedTime*2*Mathf.PI)*5:0;
            var palm=w.hand.position;
            float rise=Mathf.SmoothStep(0,1,Mathf.Clamp01(w.propAge/.23f));
            var held=palm-Table.up*(Table.localScale.x*(.065f*(1-rise)+(w.prop=="basket"?.382f:0)));
            if(w.current=="Lift"||w.current=="SetDown"){
                var facing=(root.localRotation*Quaternion.Inverse(w.correction));
                var shelf=root.localPosition+facing*new Vector3(.15f,w.prop=="bundle"?.21f:.03f,.5f);
                float blend=w.current=="Lift"?Mathf.SmoothStep(0,1,Mathf.InverseLerp(.40f,.62f,phase)):1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(.36f,.59f,phase));
                held=Vector3.Lerp(Island.TransformPoint(shelf),held,blend);
            }
            var local=Island.InverseTransformPoint(held);
            local.y=Mathf.Max(local.y,root.localPosition.y+(w.prop=="bundle"?.19f:.024f));
            gear.position=Island.TransformPoint(local);
            gear.localRotation=Quaternion.Euler(lean,0,-lean*.36f)*ResourcesOrientation(w.prop);
        }
    }
    static Transform Raft(Transform root){
        var raft=Node("Lashings",root);
        var bark=Ink(new Color(.185f,.082f,.029f),3);
        var cut=Ink(new Color(.272f,.125f,.041f),3);
        var rope=Ink(new Color(.356f,.229f,.101f),3);
        for(int j=-3;j<=3;j++){
            float length=1.16f+.067f*Mathf.Cos(j*2.3f);
            var plank=Shape(PrimitiveType.Cylinder,raft,j%2==0?bark:cut,new Vector3(.176f*j,-.108f,0),new Vector3(.18f,length,.18f));
            plank.localRotation=Quaternion.Euler(90,0,0);
            for(int k=-1;k<2;k+=2){
                var binding=Shape(PrimitiveType.Cylinder,raft,rope,new Vector3(.176f*j,-.108f,k*.85f),new Vector3(.197f,.027f,.197f));
                binding.localRotation=plank.localRotation;
            }
        }
        for(int k=-1;k<2;k+=2)Shape(PrimitiveType.Cube,raft,bark,new Vector3(0,-.013f,k*.72f),new Vector3(1.29f,.09f,.125f));
        return raft;
    }
    readonly Dictionary<string,Quaternion> orientations=new Dictionary<string,Quaternion>();
    static bool RawFood(string key)=>key=="oat"||key=="pea"||key=="meat"||key=="berry";
    Quaternion ResourcesOrientation(string prop){
        if(RawFood(prop))return Quaternion.identity;
        if(!orientations.TryGetValue(prop,out var q))
            orientations[prop]=q=Resources.Load<GameObject>("Fjord/Camp/SM_"+prop).transform.localRotation;
        return q;
    }
    public Transform Body(string id)=>actors[id].root;
    public Vector3 Grip(string id)=>Table.InverseTransformPoint(actors[id].hand.position);
    public string Motion(string id)=>actors[id].current;
}
}
