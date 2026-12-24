#if UNITY_STANDALONE_WIN || UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using UnityEngine;
namespace Fjordkin {
public sealed partial class FjordGame {
    // Follow the actual resident assigned to the recorded proposal. Only the camera
    // and cuts are scripted. Positions, inventory and actions all come from the world.
    IEnumerator MotionTest(){
        Time.captureFramerate=60;
        const int frames=720;
        string dir=Path.GetFullPath(Path.Combine(Application.dataPath,"../../../work/UnityBuild/motion-take"));
        Directory.CreateDirectory(dir);
        scale=.112f;
        anchor.gameObject.SetActive(false);
        eyes.nearClipPlane=.0075f;
        Act("recorded");Act("ok");
        var old=RenderTexture.active;
        var rt=RenderTexture.GetTemporary(1280,800,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB,2);
        var frame=new Texture2D(1280,800,TextureFormat.RGB24,false);
        eyes.targetTexture=rt;
        const string id="A1";
        var endFrame=new WaitForEndOfFrame();
        Vector3 focus=Vector3.zero,hand=Vector3.zero;
        float swing=0,stepMin=100,stepMax=0,dry=99,wet=99;
        string prior="";
        for(int i=0;i<frames;i++){
            if(i==198||i==368||i==556){
                string clip=i==198?"Work":i==368?"Carry":"Draw";
                int n=0;
                while(view.Motion(id)!=clip&&n++<570)Apply(game.Step(lastSpan),lastSpan);
                if(view.Motion(id)!=clip)throw new InvalidOperationException("Missing clip "+clip);
            }
            yield return endFrame;
            var actor=view.Body(id);
            var next=actor.localPosition+Vector3.up*.89f;
            if(i>22&&i<183){
                float step=Vector3.Distance(next,focus);
                stepMin=Mathf.Min(stepMin,step);stepMax=Mathf.Max(stepMax,step);
            }
            focus=next;
            var grip=actor.InverseTransformPoint(view.Table.TransformPoint(view.Grip(id)));
            if(i>18&&i<182)swing+=Vector3.Distance(grip,hand);
            hand=grip;
            if(view.Motion(id)=="Draw"){
                var water=F.spring.At(.098f);
                var rim=view.Grip(id);
                dry=Mathf.Min(dry,Vector3.ProjectOnPlane(actor.localPosition-water,Vector3.up).magnitude);
                if(Vector3.ProjectOnPlane(rim-water,Vector3.up).magnitude<1.20f)
                    wet=Mathf.Min(wet,rim.y-.41f*actor.localScale.x*1.14f-water.y);
            }
            if(view.Motion(id)!=prior){
                prior=view.Motion(id);
                Debug.Log("FJORD_MOTION frame="+i+" clip="+prior+" gear="+Array.Find(F.people,x=>x.id==id).prop);
            }
            float angle=i<198?116f-i*.21f:i<368?28f+(i-198)*.22f:i<556?97f+(i-368)*.17f:94f+(i-556)*.125f;
            float distance=i<198?2.61f:i<368?2.18f:i<556?2.54f:2.42f;
            var offset=Quaternion.Euler(0,angle,0)*new Vector3(0,i<198?.58f:.83f,distance);
            eyes.transform.position=view.Table.TransformPoint(focus+offset);
            eyes.transform.LookAt(view.Table.TransformPoint(focus));
            eyes.Render();RenderTexture.active=rt;
            frame.ReadPixels(new Rect(0,0,1280,800),0,0);frame.Apply();
            File.WriteAllBytes(Path.Combine(dir,i.ToString("D4")+".jpg"),frame.EncodeToJPG(95));
            RenderTexture.active=old;
        }
        eyes.targetTexture=null;RenderTexture.ReleaseTemporary(rt);Destroy(frame);
        Debug.Log("FJORD_STRIDE handTravel="+swing+" minStep="+stepMin+" maxStep="+stepMax+" api="+F.ai.used);
        Debug.Log("FJORD_BANK metresFromCentre="+dry+" bucketBaseVsWater="+wet);
        Application.Quit(swing>.05f&&stepMin>.0001f&&dry>1.64f&&wet<0?0:1);
    }
}
}
#endif
