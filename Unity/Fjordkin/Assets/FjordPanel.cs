using UnityEngine;
using UnityEngine.UI;

namespace Fjordkin {
sealed partial class FjordPanel {
    readonly Font font=Resources.Load<Font>("Heath");
    readonly Text title,detail,stats,news;
    readonly Text feeling,life;
    readonly Image portraitStrip;
    string lastFeeling,lastLife,lastPerson,lastTask,lastMemory,personHint;
    readonly Image track,fill;
    readonly Text[] labels=new Text[8];
    readonly RectTransform wheel;
    readonly CompassFace disc;
    readonly bool headset;
    static readonly Color ink=new Color(.95f,.906f,.765f);
    public int hover=-1;
    string note="";
    float until;
    public FjordPanel(Transform basis){
        headset=Application.platform==RuntimePlatform.Android;
        var plate=Card("Chronicle",basis,headset?new Vector3(0,.13f,1.51f):new Vector3(0,-.126f,1.43f),1640,160,headset?.00097f:.00087f);
        stats=Caption(plate,0,43,1450,62,34,Hearth.Gold);
        news=Caption(plate,0,-28,1600,76,38,ink);
        track=Line(plate,0,-68,388,7,new Color(.055f,.077f,.083f,.92f));
        fill=Line(plate,-192,-68,0,3,Hearth.Gold);
        fill.rectTransform.pivot=new Vector2(0,.5f);
        track.enabled=fill.enabled=false;
        portraitStrip=Line(plate,0,-70,1030,110,new Color(.012f,.033f,.045f,.78f));
        portraitStrip.rectTransform.pivot=new Vector2(.5f,1);
        feeling=Caption(portraitStrip.transform,0,26,994,52,34,Hearth.Sea);
        life=Caption(portraitStrip.transform,0,-26,994,52,32,ink);
        portraitStrip.gameObject.SetActive(false);
        wheel=Card("Compass",basis,Vector3.forward,750,750,.001f);
        disc=wheel.gameObject.AddComponent<CompassFace>();disc.raycastTarget=false;
        title=Caption(wheel,0,22,194,58,42,Hearth.Gold);
        detail=Caption(wheel,0,-33,183,50,29,Hearth.Sea);
        for(int i=0;i<labels.Length;i++)labels[i]=Caption(wheel,0,0,155,80,42,ink);
        BuildSettings();
    }
    static RectTransform Card(string key,Transform parent,Vector3 p,float w,float h,float scale){
        var go=new GameObject(key,typeof(RectTransform),typeof(Canvas),typeof(CanvasScaler));
        var rt=(RectTransform)go.transform;rt.SetParent(parent,false);rt.sizeDelta=new Vector2(w,h);
        rt.localScale=Vector3.one*scale;rt.localRotation=Quaternion.LookRotation(p);rt.localPosition=p;
        go.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
        go.GetComponent<CanvasScaler>().dynamicPixelsPerUnit=1.65f;
        return rt;
    }
    static Image Line(Transform parent,float x,float y,float width,float height,Color ink){
        var go=new GameObject("Research",typeof(RectTransform),typeof(Image));
        var rect=(RectTransform)go.transform;
        rect.SetParent(parent,false);rect.anchoredPosition=new Vector2(x,y);
        rect.sizeDelta=new Vector2(width,height);
        var img=go.GetComponent<Image>();img.raycastTarget=false;img.color=ink;
        return img;
    }
    Text Caption(Transform parent,float x,float y,float w,float h,int size,Color color){
        var g=new GameObject("Inscription",typeof(RectTransform),typeof(Text),typeof(Shadow));
        var rt=(RectTransform)g.transform;rt.SetParent(parent,false);
        rt.sizeDelta=new Vector2(w,h);rt.anchoredPosition=new Vector2(x,y);
        var t=g.GetComponent<Text>();t.raycastTarget=false;
        var shade=g.GetComponent<Shadow>();shade.effectColor=new Color(.012f,.029f,.04f,.94f);shade.effectDistance=new Vector2(1,-2);
        t.font=font;t.fontSize=size;t.alignment=TextAnchor.MiddleCenter;t.color=color;
        t.resizeTextForBestFit=true;t.resizeTextMinSize=20;t.resizeTextMaxSize=size;
        t.horizontalOverflow=HorizontalWrapMode.Wrap;t.verticalOverflow=VerticalWrapMode.Truncate;
        t.supportRichText=false;return t;
    }
    public void Tell(string message,float seconds=3){note=message;until=Time.unscaledTime+seconds;}
    public void Layout(Camera eyes,Frame f,bool globe){
        int n=f.menu.Length;
        if(headset){
            wheel.localPosition=n>0?new Vector3(.648f,-.248f,1.127f):new Vector3(.793f,-.197f,1.10f);
            wheel.localScale=Vector3.one*(n>0?.00088f:.00069f);
            wheel.rotation=Quaternion.LookRotation(wheel.position-eyes.transform.position);
        }else{
            float height=.73f;
            float width=height*eyes.aspect;
            float scale=Mathf.Min(.000505f,width*.00055f);
            Vector3 local=new Vector3(width*.5f-(n>0?393:173)*scale,0,height/(2*Mathf.Tan(eyes.fieldOfView*Mathf.Deg2Rad*.5f)));
            wheel.position=eyes.transform.TransformPoint(local);wheel.rotation=eyes.transform.rotation;
            wheel.localScale=Vector3.one*(n>0?scale:scale*.84f);
        }
        if(n!=disc.count){disc.count=n;disc.SetVerticesDirty();hover=-1;}
    }
    public bool Hit(Ray ray,out Vector3 hit){
        int previous=hover;hover=-1;hit=Vector3.zero;
        if(aimingAtSettings){
            hit=entryHit;
            if(previous!=hover){disc.hot=hover;disc.SetVerticesDirty();}
            return true;
        }
        if(new Plane(wheel.forward,wheel.position).Raycast(ray,out float dist)){
            hit=ray.GetPoint(dist);
            var p=wheel.InverseTransformPoint(hit);
            var r=new Vector2(p.x,p.y).magnitude;
            if(r<=126)hover=-2;
            else if(disc.count>0&&r<359){
                float step=360f/disc.count;
                hover=Mathf.FloorToInt(Mathf.Repeat(Mathf.Atan2(p.x,p.y)*Mathf.Rad2Deg+step*.5f,360)/step)%disc.count;
            }
        }
        if(previous!=hover){disc.hot=hover;disc.SetVerticesDirty();}
        return hover!=-1;
    }
    static string ShortLine(string s,int length){
        if(string.IsNullOrWhiteSpace(s))return "";
        s=s.Replace('\n',' ').Replace('\r',' ');
        return s.Length<=length?s:s.Substring(0,char.IsHighSurrogate(s[length-1])?length-1:length)+"…";
    }
    string PersonInfo(Resident person){
        string voice=!string.IsNullOrWhiteSpace(person?.speech)?"说 · "+person.speech:
            !string.IsNullOrWhiteSpace(person?.thought)?"想 · "+person.thought:"";
        bool thought=voice.Length>0;
        bool biography=!string.IsNullOrWhiteSpace(person?.biography);
        bool visible=thought||biography;
        if(portraitStrip.gameObject.activeSelf!=visible)portraitStrip.gameObject.SetActive(visible);
        if(person==null)return "";
        if(lastFeeling!=voice||lastLife!=person.biography){
            lastFeeling=voice;lastLife=person.biography;
            feeling.text=thought?"「"+ShortLine(lastFeeling,28)+"」":"";
            life.text=ShortLine(lastLife,30);
            portraitStrip.rectTransform.sizeDelta=new Vector2(1030,thought&&biography?110:58);
            feeling.rectTransform.anchoredPosition=new Vector2(0,biography?26:0);
            life.rectTransform.anchoredPosition=new Vector2(0,thought?-26:0);
        }
        if(lastPerson!=person.name||lastTask!=person.task||lastMemory!=person.memory){
            lastPerson=person.name;lastTask=person.task;lastMemory=person.memory;
            personHint=person.name+"  ·  "+person.task+(string.IsNullOrEmpty(lastMemory)?"":"  ·  "+ShortLine(lastMemory,28));
        }
        return personHint;
    }
    public void Show(Frame f,bool globe,string looking){
        int n=f.menu.Length;
        string hint=Time.unscaledTime<until?note:"";
        Resident person=null;
        if(!globe&&!f.pending&&!f.busy&&f.focus!="setup"&&string.IsNullOrEmpty(f.held)&&string.IsNullOrEmpty(f.aim)){
            string id=!string.IsNullOrEmpty(looking)?looking:!string.IsNullOrEmpty(f.focus)?f.focus:f.selected;
            if(!string.IsNullOrEmpty(id))foreach(var p in f.people)if(p.id==id){person=p;break;}
        }
        var summary=PersonInfo(person);
        if(person!=null)hint=summary;
        else if(!string.IsNullOrEmpty(looking)&&hover==-1){
            foreach(var t in f.targets)if(t.id==looking){hint=t.name+"  "+t.amount.ToString("0.#")+t.unit;
                if(t.values!=null)foreach(var q in t.values)hint+="    "+q.tag+" "+q.amount.ToString("0.#")+q.unit;
                break;}
        }
        string center=f.title.Split(' ')[0],small="收起";
        if(n>0&&hover>=0&&hover<n){
            var c=f.menu[hover];
            center=c.label;small=string.IsNullOrEmpty(c.hint)?"选择":c.hint;
            if(c.key=="recorded")hint="试制紧口苇筐  ·  来自 DeepSeek 的旧图纸，不联网";
            if(c.key=="report")hint="保存这局的世界记录、提案和模型用量";
        }
        bool notable=n>0||f.hands.offer||hover==-2||f.speed!=1||Time.unscaledTime<until;
        stats.text=notable?"霜 湾      第 "+f.day+" 日      "+f.hands.divinity.title+"  神力 "+f.power+" / "+f.hands.divinity.capacity+"      泉水 "+f.water+"%      "+(f.speed==0?"暂停":f.speed+"×"):"";
        if(f.focus=="setup"){stats.text="霜  湾     ·     选择世界规模";small=hover>=0?small:"启程";}
        if(globe&&n==0&&hint=="")hint=headset?"摇杆转动星球，双手缩放":"WASD 转动星球，滚轮缩放，F 返回营地";
        if(f.aim!="")hint=f.aim=="ring"?"按住扳机画圈，松开预览祝福":"指向任意落点，扣下扳机预览范围";
        else if(f.held!="")hint=f.carry?"指向落点再扣扳机，或选撤销":"松开握把放下，按 B 撤销";
        else if(f.pending||f.busy)hint=f.message+(f.steps>0?"    共 "+f.steps+" 步":"");
        else if(hover==-2&&n==0&&person==null)hint="打开神迹";
        if(!notable&&looking==""&&!globe&&person==null)hint="";
        if(!globe&&n==0&&f.focus!="setup"&&hint==""&&person==null&&f.hands.offer)hint="火塘前有祭品 · 指向火塘，选择接受或归还";
        if(!globe&&n==0&&f.focus!="setup"&&hint==""&&person==null&&!string.IsNullOrEmpty(f.annal))hint=f.annal;
        bool measure=f.research!=null&&!string.IsNullOrEmpty(f.research.phase)&&hint==""&&!globe&&n==0&&f.focus!="setup";
        track.enabled=fill.enabled=measure;
        if(measure){
            var r=f.research;
            fill.rectTransform.sizeDelta=new Vector2(384*Mathf.Clamp01(r.progress*.01f),3);
            fill.color=string.IsNullOrEmpty(r.question)?Hearth.Gold:ink;
            string info=!string.IsNullOrEmpty(r.question)?r.question:r.phase=="合作研习"?"协作 ×"+r.multiplier.ToString("0.00"):!string.IsNullOrEmpty(r.missing)?"缺 "+r.missing:r.goal;
            hint=r.phase+"    "+r.progress+"%      "+info;
        }
        news.text=hint.Length>56?hint.Substring(0,55)+"…":hint;
        title.text=n==0?"":center;
        detail.text=n==0?"":small;
        for(int i=0;i<labels.Length;i++){
            var t=labels[i];t.enabled=i<n;
            if(i>=n)continue;
            float a=i*Mathf.PI*2/n;
            t.rectTransform.anchoredPosition=new Vector2(Mathf.Sin(a),Mathf.Cos(a))*218;
            t.text=f.menu[i].label;t.color=hover==i?Color.white:ink;
        }
    }
}
}
