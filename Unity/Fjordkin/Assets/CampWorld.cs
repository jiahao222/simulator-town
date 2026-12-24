using System;
using System.Runtime.InteropServices;
using System.Text;
using UnityEngine;

namespace Fjordkin {
[Serializable] public class Spot {
    public float x, y;
    public Vector3 At(float height=0)=>new Vector3(y*.01f,height,x*.01f);
    public static Spot From(Vector3 p)=>new Spot{x=p.z*100,y=p.x*100};
}
[Serializable] public sealed class Resident : Spot {
    public string id,name,clip,prop,model,task,atom,memory,material,thought,biography,speech;public int skill;
    public int belief;
    public float phase;
    public bool timed; public int beat; public string partner;
    public bool active,filled,afloat;
    public Spot look,ahead;
    public float lead,vitality,tension,attention;
}
[Serializable] public sealed class Store : Spot { public string id;public float amount,remaining,planted,ripe;public string lastFood;public Spot[] patches; }
[Serializable] public sealed class Supply : Spot {public string id,model; public int stock;}
[Serializable] public sealed class Trunk : Spot {public bool standing;}
[Serializable] public sealed class Pool : Spot {public float radius,amount;}
[Serializable] public sealed class Weather { public Pool[] pools; public float fire,daylight,rain;public bool primal,shelter;public string news,job; }
[Serializable] public sealed class God { public int rank,capacity;public string title,source;public float earned,spent;}
[Serializable] public sealed class Land {
    public Supply[] items;public Spot hearth;public Trunk tree;
    public Weather climate;public bool offer;public God divinity;
}
[Serializable] public sealed class Quality {public string tag,unit;public float amount;}
[Serializable] public sealed class Target : Spot {public string name,id,unit;public float amount;public Quality[] values;public bool vessel;public float radius,height;public string[] ops,tags;public float[] geometry;}
[Serializable] public sealed class Choice {public string key,label,hint;public string[] ops;}
[Serializable] public sealed class Call {public string body;public int id;public bool decision;}
[Serializable] public sealed class Budget {
    public int used,mask,decisionMask;
    public bool enabled,deepseek,decisionEnabled;
    public string mode,levels,decisionMode,decisionLevels;
}
[Serializable] public sealed class Inquiry {public string goal,phase,question,missing,lead,peer;public int progress,round;public float multiplier;}
[Serializable] public sealed class Herd : Spot {
    public string id,model,actor;
    public int stock,index;
    public bool stalk;
    public float baseX,baseY;
}
[Serializable] public sealed class Frame {
    public Herd[] wildlife;
    public Store[] stores;
    public Inquiry research;
    public int seq,day,power,water,speed,steps,cost,timeout;
    public bool busy,pending,placing;
    public string held,feedback,message,selected,log,kind,annal;
    public Land hands;public Budget ai;public Call outbound;
    public Target[] targets;public string local,focus,aim,title;public Spot at,center;public float radius;public bool carry;
    public Resident[] people;public Spot spring,reeds;public Choice[] menu;
}
[Serializable] class Command {
    public float dt;
    public string verb,id,model,reply,decisionModel,wish,aiPolicy,decisionPolicy;
    public bool auto,devotion;
    public int replyId,seed,radius,interest;
    public Spot[] path;
}
public sealed class CampWorld : IDisposable {
    [DllImport("fjord",CallingConvention=CallingConvention.Cdecl)] static extern IntPtr fk_open();
    [DllImport("fjord",CallingConvention=CallingConvention.Cdecl)] static extern void fk_close(IntPtr w);
    [DllImport("fjord",CallingConvention=CallingConvention.Cdecl)] static extern IntPtr fk_load(IntPtr w,byte[] bytes,int size);
    [DllImport("fjord",CallingConvention=CallingConvention.Cdecl)] static extern IntPtr fk_step(IntPtr w,byte[] bytes);
    IntPtr world;
    public Frame State {get; private set;}
    static string Utf(IntPtr p)=>p==IntPtr.Zero?"No world response":Marshal.PtrToStringUTF8(p);
    public CampWorld(string model,int seed=763,int radius=0,int interest=0,string decisionModel=null,string wish=null,string aiPolicy=null,string decisionPolicy=null){
        var script=Resources.Load<TextAsset>("World").bytes;
        var bytes=new byte[script.Length+1];Array.Copy(script,bytes,script.Length);
        world=fk_open();
        if(world==IntPtr.Zero)throw new Exception("Couldn't initialize world");
        try{
            string status=Utf(fk_load(world,bytes,script.Length));
            if(status!="ready") throw new Exception(status);
            State=JsonUtility.FromJson<Frame>(Send(new Command{
                model=model,auto=Environment.GetEnvironmentVariable("FJORD_AI_AUTO")!="0",
                seed=seed,radius=radius,interest=interest,devotion=radius>0,decisionModel=decisionModel,wish=wish,
                aiPolicy=aiPolicy??new ModelPolicy().Code,
                decisionPolicy=decisionPolicy??new ModelPolicy(decision:true).Code
            }));
        }catch{Dispose();throw;}
    }
    string Send(Command c){
        if(world==IntPtr.Zero)throw new ObjectDisposedException(nameof(CampWorld));
        var response=Utf(fk_step(world,Encoding.UTF8.GetBytes(JsonUtility.ToJson(c)+"\0")));
        if(!response.StartsWith("{"))throw new Exception(response);
        return response;
    }
    public Frame Step(float dt=0,string verb="",string id="",Spot[] path=null,int replyId=0,string reply=""){
        return State=JsonUtility.FromJson<Frame>(Send(new Command{dt=dt,verb=verb,id=id,path=path,replyId=replyId,reply=reply}));
    }
    public string Report()=>Send(new Command{verb="report"});
    public void Dispose(){ if(world!=IntPtr.Zero)fk_close(world);world=IntPtr.Zero; }
}
}
