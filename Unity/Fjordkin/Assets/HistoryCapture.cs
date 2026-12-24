#if UNITY_STANDALONE_WIN || UNITY_EDITOR
using System;
using System.IO;
using System.Collections;
using UnityEngine;
namespace Fjordkin {
public sealed partial class FjordGame {
    [Serializable] class Piece {public Vector3 at,dim,angles; public string tint;}
    [Serializable] class Design {public Vector3 site;public Piece[] parts;}
    [Serializable] class Moment {
        public Frame state;public int[] built;public float yaw,pitch,distance;
        public Vector3 target;public bool draft;public float fraction;
    }
    IEnumerator RecordHistory(string[] args){
        string path=Path.GetFullPath(Path.Combine(Application.dataPath,"../.."));
        int stride=Array.IndexOf(args,"-scout-film")>=0?30:1;
        var design=JsonUtility.FromJson<Design>(File.ReadAllText(Path.Combine(path,"hall.json")));
        var hall=new GameObject("Assembly").transform;
        hall.SetParent(view.Island,false);hall.localPosition=design.site;
        var boxes=new Transform[design.parts.Length];var mats=new Material[boxes.Length];
        var draft=Hearth.Ink(new Color(.11f,.37f,.42f),2);
        var edge=Hearth.Ink(new Color(.65f,.97f,.91f));
        var traces=new LineRenderer[boxes.Length];
        for(int j=0;j<boxes.Length;j++){
            var b=design.parts[j];
            ColorUtility.TryParseHtmlString(b.tint,out var color);
            mats[j]=Hearth.Ink(color,2);
            var a=b.angles;
            var part=Hearth.Shape(PrimitiveType.Cube,hall,mats[j],b.at,b.dim);
            part.localRotation=Quaternion.AngleAxis(a.x,Vector3.right)*Quaternion.AngleAxis(a.y,Vector3.up)*Quaternion.AngleAxis(a.z,Vector3.forward);
            boxes[j]=part;
            var lr=traces[j]=Hearth.Line(hall,edge,.012f);
            int[] pathIds={0,1,3,2,0,4,5,7,6,4,5,1,3,7,6,2};
            lr.positionCount=pathIds.Length;
            for(int k=0;k<pathIds.Length;k++){
                int a0=pathIds[k];
                var corner=new Vector3((a0&1)-.5f,((a0>>1)&1)-.5f,((a0>>2)&1)-.5f);
                lr.SetPosition(k,b.at+part.localRotation*Vector3.Scale(corner,b.dim));
            }
        }
        Time.captureFramerate=30;QualitySettings.lodBias=2;
        anchor.gameObject.SetActive(false);tip.gameObject.SetActive(false);view.HideCaptureCursor();
        eyes.enabled=false;eyes.nearClipPlane=.005f;eyes.fieldOfView=43;eyes.aspect=16f/9;
        view.Table.localScale=Vector3.one*.081f;
        var rt=RenderTexture.GetTemporary(1920,1080,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB,4);
        var image=new Texture2D(rt.width,rt.height,TextureFormat.RGB24,false);
        eyes.targetTexture=rt;
        var finish=new WaitForEndOfFrame();
        yield return null;
        int i=-1;bool cleared=false;
        foreach(string row in File.ReadLines(Path.Combine(path,"moments.jsonl"))){
            i++;if(i%stride!=0)continue;
            var m=JsonUtility.FromJson<Moment>(row);
            if(m.state!=null&&m.state.people!=null)view.UpdateState(m.state,Vector3.zero,1f/30f);
            if(!cleared&&i>=780){
                foreach(Transform t in view.Island){
                    var p=t.localPosition-design.site;
                    if((t.name.Contains("spruce")||t.name.Contains("rockpile")||t.name.Contains("rushes"))&&Mathf.Abs(p.x)<5.8f&&p.z<3.7f&&p.z>-10)
                        foreach(var rr in t.GetComponentsInChildren<Renderer>(true))rr.enabled=false;
                }
                cleared=true;
            }
            for(int j=0;j<boxes.Length;j++){
                var part=boxes[j];bool show=Array.IndexOf(m.built,j)>=0;
                part.gameObject.SetActive(show);
                traces[j].enabled=m.draft&&show;
                if(show)part.GetComponent<Renderer>().sharedMaterial=m.draft?draft:mats[j];
            }
            yield return finish;
            var offset=Quaternion.Euler(m.pitch,m.yaw,0)*(Vector3.back*m.distance);
            eyes.transform.position=view.Table.TransformPoint(m.target+offset);
            eyes.transform.LookAt(view.Table.TransformPoint(m.target));
            view.Animate(eyes,Vector3.zero,m.fraction,1f/30f);
            eyes.Render();
            var old=RenderTexture.active;RenderTexture.active=rt;
            image.ReadPixels(new Rect(0,0,rt.width,rt.height),0,0,false);
            RenderTexture.active=old;
            File.WriteAllBytes(Path.Combine(path,(stride==1?"frame":"test")+i.ToString("D4")+".jpg"),image.EncodeToJPG(96));
        }
        eyes.targetTexture=null;RenderTexture.ReleaseTemporary(rt);Destroy(image);
        Debug.Log("HISTORY CAPTURE "+(i+1));Application.Quit(0);
    }
}
}
#endif
