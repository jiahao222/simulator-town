using System.Collections.Generic;
using UnityEngine;

namespace Fjordkin {
public sealed partial class Hearth {
    // Presentation never feeds back into the task clock, positions or RNG.
    sealed class Chain {
        public readonly Transform top,joint,end;
        public Chain(Dictionary<string,Transform> b,string a,string m,string e,string side){
            top=b[a+side];joint=b[m+side];end=b[e+side];
        }
        // Two bone solve in world space. Preserve the animated bend plane
        // and segment lengths, including on the scaled tabletop.
        public void Reach(Vector3 target,float mix,bool holdRotation){
            if(mix<.001f)return;
            var tip=end.position;
            var aim=Vector3.Lerp(tip,target,mix);
            var origin=top.position;
            var elbow=joint.position;
            var ray=aim-origin;
            var distance=ray.magnitude;
            if(distance<.00001f)return;
            var along=ray/distance;
            float a=(elbow-origin).magnitude,b=(tip-elbow).magnitude;
            float d=Mathf.Clamp(distance,Mathf.Abs(a-b)+.001f*(a+b),.999f*(a+b));
            var side=Vector3.ProjectOnPlane(elbow-origin,along);
            if(side.sqrMagnitude<1e-12f)return;
            var old=end.rotation;
            float projection=(a*a+d*d-b*b)/ (2*d);
            float height=Mathf.Sqrt(Mathf.Max(0,a*a-projection*projection));
            var desired=along*projection+side.normalized*height;
            top.rotation=Quaternion.FromToRotation(elbow-origin,desired)*top.rotation;
            joint.rotation=Quaternion.FromToRotation(end.position-joint.position,origin+along*d-joint.position)*joint.rotation;
            if(holdRotation)end.rotation=old;
        }
    }
    sealed class Expression {
        public Transform spine,chest,neck,head;
        public Chain right,left,legR,legL;
        public Vector3 giveWay,offset,damp,stepBase,attention,velocity;
        public Vector3 passingSide;
        public string passingPeer;
        public float heading,angular,glance,pitch,twist,time,step,stepSide,travel,originPhase,sway;
        public bool ready,stepping;
        public Expression(Dictionary<string,Transform> b){
            spine=b["spine"];chest=b["chest"];neck=b["neck"];head=b["head"];
            left=new Chain(b,"upperarm","forearm","hand","_l");
            right=new Chain(b,"upperarm","forearm","hand","_r");
            legL=new Chain(b,"thigh","calf","foot","_l");
            legR=new Chain(b,"thigh","calf","foot","_r");
        }
    }
    // Reuse a 3 m grid, never scan the entire population for every actor.
    readonly Dictionary<Vector2Int,List<Resident>> neighbours=new Dictionary<Vector2Int,List<Resident>>();
    static Vector2Int Cell(Vector3 p)=>new Vector2Int(Mathf.FloorToInt(p.x/3),Mathf.FloorToInt(p.z/3));
    static bool Gesture(string clip)=>Exchange(clip)||clip=="Propose"||clip=="Consider"||clip=="Decline"||
        clip=="Pledge"||clip=="Counter"||clip=="Withdraw";
    static bool Social(string clip)=>clip=="Chat"||clip=="Listen"||clip=="Point"||clip=="Nod"||Gesture(clip);
    static bool Exchange(string clip)=>clip=="Offer"||clip=="Receive";
    static float Ease(float low,float high,float x)=>Mathf.SmoothStep(0,1,Mathf.InverseLerp(low,high,x));
    // A pair can cross on the way to their assigned spots. Reserve opposite
    // sides of the relative path before the crossing, even if one stops.
    // Use world targets, never the other actor's already displaced position.
    void ApproachPartner(Walker w,Resident p){
        var b=w.body;
        if(p.timed||string.IsNullOrEmpty(p.partner)||!actors.TryGetValue(p.partner,out var q)||
           q.lifted||q.landing||q.timed){
            b.passingPeer=null;
            return;
        }
        var gap=q.goal-w.goal;gap.y=0;
        var closing=b.velocity-q.body.velocity;
        float distance=gap.magnitude;
        if(distance>1.85f){b.passingPeer=null;return;}
        float speed2=closing.sqrMagnitude;
        float at=speed2>.001f?Mathf.Clamp(Vector3.Dot(gap,closing)/speed2,0,.52f):0;
        var near=gap-closing*at;
        if(b.passingPeer!=p.partner){
            if(near.sqrMagnitude>.88f*.88f)return;
            var side=speed2>.001f?Vector3.Cross(Vector3.up,closing.normalized):-gap.normalized;
            if(Vector3.Dot(side,gap)>.025f)side=-side;
            if(side.sqrMagnitude<.01f)side=string.CompareOrdinal(p.id,p.partner)<0?Vector3.right:Vector3.left;
            b.passingSide=side;
            b.passingPeer=p.partner;
        }
        else if(speed2>.05f&&at>0){
            // Bent approaches change the collision line. Reproject onto
            // the new perpendicular, keeping the chosen side continuous.
            var normal=Vector3.Cross(Vector3.up,closing.normalized);
            b.passingSide=Vector3.Dot(normal,b.passingSide)<0?-normal:normal;
        }
        float clearance=Vector3.Dot(-gap,b.passingSide);
        float room=Mathf.Clamp((.86f-clearance)*.5f,0,.46f);
        float approach=1-Ease(.61f,1.1f,near.magnitude);
        if(at<=0)approach=1-Ease(.52f,.96f,distance);
        // A slight yield from just one walker staggers their last strides.
        var yieldStep=string.CompareOrdinal(p.id,p.partner)<0?-.08f*b.velocity.normalized:Vector3.zero;
        b.giveWay=Vector3.Lerp(b.giveWay,b.passingSide*room+yieldStep,approach);
    }
    void ReadSurroundings(Frame f,float span){
        if(span<=0||f.speed==0)return;
        foreach(var group in neighbours.Values)group.Clear();
        foreach(var person in f.people){
            var w=actors[person.id];var b=w.body;
            b.giveWay=b.attention=Vector3.zero;
            b.velocity=Vector3.ClampMagnitude(w.outgoing/span,2.6f);
            if(w.lifted||w.landing||person.afloat||w.goal.sqrMagnitude>100)continue;
            var key=Cell(w.goal);
            if(!neighbours.TryGetValue(key,out var group))neighbours[key]=group=new List<Resident>(6);
            group.Add(person);
        }
        foreach(var p in f.people){
            var w=actors[p.id];var b=w.body;
            if(w.lifted||w.landing||p.afloat||w.goal.sqrMagnitude>100)continue;
            bool moving=Walking(w.current);
            bool free=string.IsNullOrEmpty(p.partner)&&!p.timed&&(moving||w.current=="Watch"||w.current=="Idle"||w.current=="Rest"||w.current=="Weave"||w.current=="Bind");
            if(!moving&&!free){ApproachPartner(w,p);continue;}
            float best=0;
            Vector3 avoidTransfer=Vector3.zero;
            var cell=Cell(w.goal);
            for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
                if(!neighbours.TryGetValue(cell+new Vector2Int(i,j),out var list))continue;
                foreach(var other in list){
                    if(other==p)continue;
                    var q=actors[other.id];
                    var between=q.goal-w.goal;between.y=0;
                    if(between.sqrMagnitude>8.7f)continue;
                    if(free){
                        float eventWeight=other.clip=="Flinch"?4:other.clip=="Dance"||other.clip=="Point"?2:Social(other.clip)?1.4f:Walking(other.clip)?.85f:0;
                        float weight=eventWeight/(.75f+between.sqrMagnitude);
                        if(weight>best){best=weight;b.attention=between;}
                    }
                    if(!moving||p.partner==other.id)continue;
                    // A handover occupies the gap between two bodies. Treat
                    // the palms and both stances as one obstacle so that the
                    // two individual avoidance forces cannot cancel there.
                    if(Exchange(q.current)&&!string.IsNullOrEmpty(other.partner)&&
                       actors.TryGetValue(other.partner,out var partner)&&Exchange(partner.current)&&
                       b.velocity.sqrMagnitude>.02f){
                        if(q.current=="Receive")continue;
                        var half=(partner.goal-q.goal)*.5f;half.y=0;
                        var middle=between+half;
                        var direction=b.velocity.normalized;
                        var lateral=Vector3.Cross(Vector3.up,direction);
                        float gap=Vector3.Dot(lateral,middle);
                        float extent=Mathf.Abs(Vector3.Dot(lateral,half));
                        float along=Mathf.Abs(Vector3.Dot(direction,half));
                        float ahead=Vector3.Dot(direction,middle);
                        float approach=1-Ease(.28f,1.05f,(ahead-along)/b.velocity.magnitude);
                        float pass=Ease(-1.05f,-.36f,ahead+along);
                        float prior=Vector3.Dot(lateral,b.offset);
                        float sideChoice=Mathf.Abs(prior)>.1f&&Mathf.Abs(gap)<.24f?Mathf.Sign(prior):gap>.03f?-1:1;
                        float shiftNeeded=Mathf.Clamp(extent+.64f-Mathf.Abs(gap),0,.78f)*approach*pass;
                        if(shiftNeeded>avoidTransfer.magnitude)avoidTransfer=lateral*(sideChoice*shiftNeeded);
                        continue;
                    }
                    var relative=b.velocity-q.body.velocity;
                    if(relative.sqrMagnitude<.02f)continue;
                    float encounter=Vector3.Dot(between,relative)/relative.sqrMagnitude;
                    if(encounter<-.15f||encounter>.75f)continue;
                    var side=Vector3.Cross(Vector3.up,relative.normalized);
                    float clearance=Vector3.Dot(side,between);
                    if(Mathf.Abs(clearance)>.74f)continue;
                    float existing=Vector3.Dot(b.offset,side);
                    float sign=Mathf.Abs(clearance)<.12f&&Mathf.Abs(existing)>.055f?Mathf.Sign(existing):
                        Mathf.Abs(clearance)<.06f?1:-Mathf.Sign(clearance);
                    float shift=(.72f-Mathf.Abs(clearance))*(Walking(other.clip)?.5f:.85f);
                    b.giveWay+=side*(sign*shift*(1-Ease(.14f,.75f,encounter)));
                }
            }
            b.giveWay=Vector3.ClampMagnitude(b.giveWay,.42f);
            if(avoidTransfer.sqrMagnitude>.0001f)
                b.giveWay=Vector3.Lerp(b.giveWay,avoidTransfer,Ease(0,.34f,avoidTransfer.magnitude));
            ApproachPartner(w,p);
        }
    }
    // Phase follows rendered distance. Stops and easing between simulation
    // ticks no longer cause the legs to complete another step in place.
    void Articulate(Walker w,Resident p,float dt,float fraction,float phase){
        var b=w.body;var root=w.root;
        float delta=state.speed==0?0:Mathf.Min(.0667f,dt);
        bool walking=Walking(w.current);
        var fwd=w.face.sqrMagnitude<.00001f?Quaternion.Euler(0,b.heading,0)*Vector3.forward:w.face.normalized;
        float aim=Mathf.Atan2(fwd.x,fwd.z)*Mathf.Rad2Deg;
        if(!b.ready||w.landing){
            b.ready=true;b.heading=aim;b.angular=0;b.offset=b.damp=Vector3.zero;
            b.stepping=false;b.glance=b.twist=b.pitch=0;
        }
        if(delta>0&&!w.lifted){
            b.time+=delta;
            float easeTime=b.passingPeer!=null ? .158f : .188f;
            b.offset=Vector3.SmoothDamp(b.offset,b.giveWay,ref b.damp,easeTime,1.85f,delta);
        }
        if(!w.lifted&&!w.landing)root.localPosition+=b.offset;
        var ahead=p.ahead!=null?p.ahead.At()-root.localPosition:Vector3.zero;ahead.y=0;
        bool authored=Gesture(w.current);
        float lead=!authored&&ahead.sqrMagnitude>.01f?p.lead:0;
        bool peer=!string.IsNullOrEmpty(p.partner);
        bool turn=!p.afloat&&!w.lifted&&!w.landing;
        float anticipatory=Mathf.Clamp(Vector3.SignedAngle(fwd,ahead,Vector3.up),-112,112)*lead;
        float target=aim+anticipatory*(walking?.16f:.45f);
        if(peer&&walking&&p.look!=null){
            var partner=p.look.At()-root.localPosition;partner.y=0;
            float end=1-Ease(1.1f,1.98f,partner.magnitude);
            float angle=Vector3.SignedAngle(fwd,partner,Vector3.up);
            target+=Mathf.Clamp(angle,-102,102)*end*.56f;
        }
        float error=Mathf.DeltaAngle(b.heading,target);
        if(Mathf.Abs(error)>172&&Mathf.Abs(b.angular)>80)error=Mathf.Sign(b.angular)*(Mathf.Sign(error)==Mathf.Sign(b.angular)?Mathf.Abs(error):360-Mathf.Abs(error));
        if(turn&&delta>0){
            float speed=walking?306:authored?254:204;
            var next=Mathf.SmoothDamp(b.heading,b.heading+error,ref b.angular,walking?.193f:.232f,speed,delta);
            b.heading=Mathf.MoveTowards(b.heading,next,speed*delta);
            b.heading=Mathf.Repeat(b.heading+180,360)-180;
        }else if(p.afloat){b.heading=aim;b.angular=0;}
        var facing=Quaternion.Euler(0,b.heading,0);
        root.localRotation=Atlas.Upright(w.goal)*facing*w.correction;
        if(walking&&!w.lifted){
            var gait=w.anim[w.current];
            if(delta>0){
                gait.normalizedTime=Mathf.Repeat(b.originPhase+Mathf.Clamp01(fraction)*b.travel,1);
            }
        }
        if(w.timed)w.anim[w.current].normalizedTime=Mathf.Min(phase,.9999f);
        // Always start additive transforms from the evaluated local pose.
        w.anim.Sample();
        if(!turn)return;
        float clock=b.time+15.37f*w.offset;
        float vitality=p.vitality>0?p.vitality:.57f;
        float fatigue=Mathf.Max(0,.62f-vitality);
        float breath=Mathf.Sin(clock*(1.77f+.56f*vitality+.5f*p.tension)+.22f*Mathf.Sin(clock*.71f));
        float cycle=Mathf.Sin(1.39f*clock+.46f*Mathf.Sin(.873f*clock));
        float gaze=aim+anticipatory;
        if(peer&&p.look!=null){
            var to=p.look.At()-root.localPosition;
            gaze=Mathf.Atan2(to.x,to.z)*Mathf.Rad2Deg;
        }else if(b.attention.sqrMagnitude>.01f&&lead<.05f){
            float side=Vector3.SignedAngle(fwd,b.attention,Vector3.up);
            float hold=Ease(.31f,.72f,cycle)*(.55f+.45f*p.attention);
            if(Mathf.Abs(side)<108)gaze+=Mathf.Clamp(side,-65,65)*hold;
        }
        float residual=Mathf.DeltaAngle(b.heading,gaze);
        if(Mathf.Abs(residual)>162&&Mathf.Abs(b.glance)>14)residual=Mathf.Sign(b.glance)*Mathf.Abs(residual);
        float slip=Mathf.Clamp(residual,-68,68);
        float headTilt=9.5f*fatigue-2.7f*p.tension+(peer?1.65f:2.75f)*cycle;
        // The authored gestures already carry a gaze, nod and weight shift.
        // Fade residual tracking down through the stroke and back at rest.
        float stroke=authored?Ease(0,.22f,phase)*(1-Ease(.77f,1,phase)):0;
        if(authored)headTilt*=1-stroke;
        if(delta>0){
            b.glance=Mathf.Lerp(b.glance,slip+(peer?1.6f:3.7f)*cycle,1-Mathf.Exp(-11*delta));
            b.twist=Mathf.Lerp(b.twist,Mathf.Clamp(.33f*slip,-20,20),1-Mathf.Exp(-7*delta));
            b.pitch=Mathf.Lerp(b.pitch,headTilt,1-Mathf.Exp(-9*delta));
            b.sway=Mathf.Lerp(b.sway,Mathf.Clamp(-b.angular/110,-3.3f,3.3f),1-Mathf.Exp(-8*delta));
        }
        var upright=Atlas.Upright(w.goal)*facing;
        var up=Island.TransformDirection(upright*Vector3.up);
        var right=Island.TransformDirection(upright*Vector3.right);
        var front=Island.TransformDirection(upright*Vector3.forward);
        float lockHands=authored?1-.92f*stroke:w.current=="Lift"||w.current=="SetDown"||w.current=="Draw"?.28f:1;
        float twist=b.twist*lockHands;
        float lean=(5.6f*fatigue+.87f*breath+.95f*p.tension)*lockHands;
        b.spine.rotation=Quaternion.AngleAxis(twist*.37f,up)*Quaternion.AngleAxis(lean*.44f,right)*b.spine.rotation;
        b.chest.rotation=Quaternion.AngleAxis(twist*.63f,up)*Quaternion.AngleAxis(lean*.56f,right)*Quaternion.AngleAxis((b.sway+.67f*cycle)*lockHands,front)*b.chest.rotation;
        float head=Mathf.Clamp(b.glance-twist,-44,44)*(1-.8f*stroke);
        b.neck.rotation=Quaternion.AngleAxis(head*.45f,up)*Quaternion.AngleAxis(b.pitch*.46f,right)*b.neck.rotation;
        b.head.rotation=Quaternion.AngleAxis(head*.55f,up)*Quaternion.AngleAxis(b.pitch*.54f,right)*b.head.rotation;
        // Counter-turn on the planted leg and take a short adjustment step
        // on the free leg. Feet stay out of the way of intentional crouches.
        bool settling=peer&&b.damp.sqrMagnitude>.055f;
        if(!walking&&!b.stepping&&delta>0&&(Mathf.Abs(error)>13||settling)&&(!authored||stroke<.25f)&&w.current!="Dance"&&w.current!="Rest"&&w.current!="Kneel"){
            // Alternate support on long turns instead of repeatedly
            // picking up the same foot while the other one skates.
            b.stepSide=b.stepSide!=0&&(Mathf.Abs(b.angular)>45||settling)?-b.stepSide:Mathf.Sign(error);
            b.stepping=true;b.step=0;
            var support=b.stepSide>0?b.legL:b.legR;
            b.stepBase=Island.InverseTransformPoint(support.end.position);
        }
        if(b.stepping){
            b.step=Mathf.Clamp01(b.step+delta/.254f);
            float arc=Mathf.Sin(Mathf.PI*b.step);
            float weight=1-Ease(.64f,1,b.step);
            var support=b.stepSide>0?b.legL:b.legR;
            var free=b.stepSide>0?b.legR:b.legL;
            var pos=Island.InverseTransformPoint(support.end.position);
            var deltaFoot=Vector3.ClampMagnitude(b.stepBase-pos,.14f);
            deltaFoot.y=0;
            support.Reach(Island.TransformPoint(pos+deltaFoot),weight,true);
            free.Reach(free.end.position+(up*.082f+front*.033f+right*(.024f*b.stepSide))*(Table.localScale.x*arc),1,true);
            if(b.step>=1||walking)b.stepping=false;
        }
    }
}
}
