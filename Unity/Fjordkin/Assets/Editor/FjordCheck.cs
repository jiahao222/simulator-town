using System;
using System.Linq;
using Fjordkin;
using UnityEditor;
using UnityEngine;

public static class FjordCheck {
    public static void Run(){
        foreach(var name in new[]{"Finn","Eira"}){
            var clip=Resources.LoadAll<AnimationClip>("Fjord/"+name+"/A_"+name+"_Walk").First(c=>!c.name.StartsWith("__"));
            var body=Resources.Load<GameObject>("Fjord/"+name+"/SK_"+name+"_LOD1");
            var t=body.transform.Find("Armature");
            var bindings=AnimationUtility.GetCurveBindings(clip);
            Debug.Log("RIG "+name+" "+t.localEulerAngles+" "+t.localScale+" "+bindings.Length+" "+bindings.Last().path);
        }
        using(var s=new CampWorld("")){
            var f=s.State;
            if(f.people.Length!=8||f.menu.Length!=0 || f.targets.Length<12)throw new Exception("incomplete frame");
            f=s.Step(0,"recorded");
            if(!f.pending || f.steps!=18)throw new Exception("blueprint "+f.message);
            f=s.Step(0,"ok");
            s.Step(0,"speed");
            bool carry=false,make=false;
            for(int i=0;i<160;i++){
                f=s.Step(.25f);
                carry|=f.people.Any(p=>p.clip=="Carry");
                make|=f.people.Any(p=>p.clip=="Work");
            }
            if(!make||!carry||f.ai.used!=0)throw new Exception("missing work");
            Debug.Log("FJORD_STEPS 18 offline day="+f.day+" carry="+carry+" make="+make);
        }
    }
}
