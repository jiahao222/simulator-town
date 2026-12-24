#if UNITY_STANDALONE_WIN || UNITY_EDITOR
using System;
using System.Globalization;
using System.Collections;
using System.IO;
using UnityEngine;
namespace Fjordkin {
public sealed partial class Hearth {
    public void HideCaptureCursor(){cursor.gameObject.SetActive(false);}
    public void MotionSample(StreamWriter log,int frame){
        foreach(var p in state.people){
            var w=actors[p.id];var b=w.body;var position=w.root.localPosition;
            float gap=-1,hand=-1;
            if(w.current=="Offer"&&w.morsel&&!string.IsNullOrEmpty(p.partner)&&actors.TryGetValue(p.partner,out var other)){
                gap=Vector3.Distance(Palms(w),Palms(other))/Table.localScale.x;
                hand=Mathf.Min(Vector3.Distance(Palms(w),w.morsel.position),Vector3.Distance(Palms(other),w.morsel.position))/Table.localScale.x;
            }
            log.WriteLine(FormattableString.Invariant($"{frame},{p.id},{w.current},{position.x:F4},{position.z:F4},{b.heading:F3},{b.glance:F3},{b.step:F3},{b.offset.magnitude:F3},{w.anim[w.current].normalizedTime:F4},{gap:F4},{hand:F4}"));
        }
    }
    public Vector3 FollowFrame(string id,float fraction){
        var w=actors[id];
        return Vector3.Lerp(w.start,w.goal,fraction);
    }
}
public sealed partial class FjordGame {
    // One image per engine tick. Native desktop playback runs 6.3 ticks/s.
    // At 63 fps every tenth source frame makes a 100x time-lapse.
    IEnumerator RecordDays(string[] args){
        if(Array.IndexOf(args,"-fjord-history")>=0){yield return RecordHistory(args);yield break;}
        bool scout=Array.IndexOf(args,"-fjord-scout")>=0;
        float Option(string key,float fallback){
            int at=Array.IndexOf(args,key)+1;
            if(at>0&&at<args.Length&&float.TryParse(args[at],NumberStyles.Float,CultureInfo.InvariantCulture,out var n))return n;
            return fallback;
        }
        bool active=Array.IndexOf(args,"-fjord-active")>=0;
        int begin=Mathf.Max(0,(int)Option("-fjord-start",0));
        int samples=Mathf.Clamp((int)Option("-fjord-samples",1),1,10);
        int focus=(int)Option("-fjord-follow",-1),take=(int)Option("-fjord-shot",-1);
        bool detail=take>=0;
        string dir=Path.GetFullPath(Path.Combine(Application.dataPath,"../../../work/UnityBuild",
            detail?"Shot"+take:active?"ActiveDays":"TenDays"));
        Directory.CreateDirectory(dir);
        Time.captureFramerate=63;
        QualitySettings.lodBias=2;
        anchor.gameObject.SetActive(false);
        tip.gameObject.SetActive(false);
        view.HideCaptureCursor();
        eyes.enabled=false;
        eyes.nearClipPlane=.005f;eyes.fieldOfView=43;eyes.aspect=16f/9;
        view.Table.localScale=Vector3.one*.081f;
        var centre=new Vector3(Option("-fjord-x",0),detail?Option("-fjord-y",.42f):.42f,Option("-fjord-z",.35f));
        float angle=Option("-fjord-yaw",-6),pitch=Option("-fjord-pitch",42),distance=Option("-fjord-distance",14.5f);
        var rt=RenderTexture.GetTemporary(1920,1080,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB,4);
        var image=new Texture2D(rt.width,rt.height,TextureFormat.RGB24,false);
        eyes.targetTexture=rt;
        var finish=new WaitForEndOfFrame();
        yield return null;
        var trace=detail?new StreamWriter(Path.Combine(dir,"motion.csv")):null;
        trace?.WriteLine("frame,id,clip,x,z,yaw,gaze,step,offset,phase,gap,hand");
        int total=scout?6:detail?(int)Option("-fjord-ticks",80)*samples:1800;
        for(int k=0;k<begin;k++)Apply(game.Step(.15873016f),.15873016f);
        if(detail&&Array.IndexOf(args,"-fjord-offering")>=0){
            for(int k=0;!F.hands.offer&&k<11000;k++)game.Step(.15873016f);
            if(!F.hands.offer||F.power!=0)throw new Exception("Expected an unfunded village with a real offering");
            Apply(game.Step(verb:"accept"));
            Apply(game.Step(verb:"ok"));
            int before=F.power;
            var line=Array.IndexOf(args,"-fjord-fauna")>=0?"放生两只赤狐":"世界将降下大雨";
            Apply(game.Step(verb:"utterance",id:line,path:new[]{new Spot{x=-342,y=308}}));
            if(!F.pending||F.cost<=0||F.power!=before)throw new Exception("Expected a priced preview");
            int price=F.cost;
            Apply(game.Step(verb:"ok"));
            if(F.power!=before-price)throw new Exception("Wrong balance");
            Debug.Log("FJORD_SACRIFICE day="+F.day+" gain="+before+" spent="+price+" left="+F.power+" rain="+F.hands.climate.rain);
        }
        float span=samples/63f;
        for(int i=0;i<total;i++){
            int n=scout?(i==0?125:0):i%samples==0?1:0;
            while(n-->0)Apply(game.Step(.15873016f),span);
            float portion=(1+i%samples)/(float)samples;
            yield return finish;
            float d=scout?new[]{16f,14f,12f,10f,15f,13f}[i]:distance;
            float a=scout?new[]{-6f,16f,-20f,4f,35f,-36f}[i]:angle;
            float el=scout?new[]{43f,41f,45f,37f,55f,39f}[i]:pitch;
            var offset=Quaternion.Euler(el,a,0)*(Vector3.back*d);
            var aim=focus<0?centre:centre+view.FollowFrame("A"+focus,portion);
            eyes.transform.position=view.Table.TransformPoint(aim+offset);
            eyes.transform.LookAt(view.Table.TransformPoint(aim));
            // Offline rendering and writing the JPEG can take longer than one frame.
            view.Animate(eyes,Vector3.zero,portion,1f/63f);
            if(trace!=null)view.MotionSample(trace,i);
            eyes.Render();
            var old=RenderTexture.active;
            RenderTexture.active=rt;
            image.ReadPixels(new Rect(0,0,rt.width,rt.height),0,0,false);
            RenderTexture.active=old;
            var prefix=scout?"scout":"day";
            File.WriteAllBytes(Path.Combine(dir,prefix+i.ToString("D4")+".jpg"),image.EncodeToJPG(95));
            if(!detail&&!scout&&(i+1)%180==0){
                File.WriteAllText(Path.Combine(dir,"end"+((i+1)/180)+".json"),game.Report());
                Debug.Log("FJORD_CAPTURE ticks="+(i+1)+" day="+F.day+" residents="+F.people.Length+" api="+F.ai.used);
            }
        }
        trace?.Dispose();
        eyes.targetTexture=null;RenderTexture.ReleaseTemporary(rt);Destroy(image);
        Debug.Log("FJORD_CAPTURE frames="+total+" dest="+dir);
        Application.Quit(scout||detail||F.day==11?0:1);
    }
}
}
#endif
