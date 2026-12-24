using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using UnityEngine;
using UnityEngine.XR;
using UnityEngine.XR.Hands;
using UnityEngine.Networking;
using UnityEngine.InputSystem;

namespace Fjordkin {
public sealed partial class FjordGame : MonoBehaviour {
    CampWorld game;
    Camera eyes;
    Hearth view;
    FjordPanel ui;
    Transform anchor,tip;
    LineRenderer rayLine,stroke;
    InputActionMap map;
    XRHandSubsystem tracking;
    Frame F=>game.State;
    float elapsed,scale=.044f,spin,lastGap,lastDir,nextHud;
    bool recordingDays;
    bool located,trigger,grip,both,draw,wasA,wasB,wasX,wasY,isXR;
    string secret,model,judgeModel,wish,judgeKey;
    Uri judgeUri;
    string Endpoint="https://api.tokenfactory.nebius.com/v1/chat/completions";
    readonly List<Spot> path=new List<Spot>();
    Vector3 point,impact;
    int nonce;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Launch()=>new GameObject("Fjordkin").AddComponent<FjordGame>();
    void Start(){
        Application.runInBackground=true;Application.targetFrameRate=72;QualitySettings.vSyncCount=0;
        QualitySettings.antiAliasing=2;
        var c=new GameObject("View");eyes=c.AddComponent<Camera>();c.tag="MainCamera";
        eyes.clearFlags=CameraClearFlags.SolidColor;eyes.backgroundColor=new Color(.04f,.072f,.098f);
        eyes.nearClipPlane=.035f;eyes.farClipPlane=32;eyes.fieldOfView=57;eyes.allowHDR=false;
        anchor=Hearth.Node("Harbour");
        map=new InputActionMap("Fjordkin");
        foreach(var side in new[]{"LeftHand","RightHand"}){
            string prefix="<XRController>{"+side+"}/";
            foreach(var key in new[]{"devicePosition","deviceRotation","trigger","grip","primaryButton","secondaryButton","primary2DAxis","thumbstick","pointerPosition","pointerRotation"})
                map.AddAction(side+key,InputActionType.PassThrough,prefix+key);
        }
        map.Enable();
#if UNITY_STANDALONE_WIN || UNITY_EDITOR
        SetupJudgment();
        secret=Environment.GetEnvironmentVariable("NEBIUS_API_KEY");
        model=Environment.GetEnvironmentVariable("FJORD_NEBIUS_MODEL");
        string custom=Environment.GetEnvironmentVariable("FJORD_AI_ENDPOINT");
        if(!string.IsNullOrWhiteSpace(custom)){
            // The three custom parameters always travel together. Never forward a
            // Nebius credential to a user-supplied URL.
            secret=Environment.GetEnvironmentVariable("FJORD_AI_KEY");
            model=Environment.GetEnvironmentVariable("FJORD_AI_MODEL");
            if(Uri.TryCreate(custom,UriKind.Absolute,out var uri)&&uri.UserInfo==""&&
               (uri.Scheme==Uri.UriSchemeHttps||uri.IsLoopback&&uri.Scheme==Uri.UriSchemeHttp))Endpoint=uri.AbsoluteUri;
            else secret=model="";
        }
        if(string.IsNullOrWhiteSpace(secret)||string.IsNullOrWhiteSpace(model))secret=model="";
#else
        secret=model="";
#endif
        var flags=Environment.GetCommandLineArgs();
        bool demo=Array.Exists(flags,f=>f=="-fjord-motion"||f=="-fjord-check"||f=="-fjord-weather");
        bool testRealm=Array.IndexOf(flags,"-fjord-realm")>=0;
        recordingDays=Application.platform==RuntimePlatform.WindowsPlayer&&Array.IndexOf(flags,"-fjord-ten-days")>=0;
        if(recordingDays||testRealm){model=secret=judgeModel=wish="";}
        gameSeed=recordingDays?61:demo||testRealm?763:FreshSeed();
        if(recordingDays&&Array.IndexOf(flags,"-fjord-shot")>=0){
            int seedAt=Array.IndexOf(flags,"-fjord-seed")+1;
            if(seedAt>0&&seedAt<flags.Length&&int.TryParse(flags[seedAt],out int shotSeed)&&shotSeed>0)gameSeed=shotSeed;
        }
        setup=!demo&&!testRealm&&!recordingDays;
        Atlas.Configure(gameSeed,radii[size]);
        policy=new ModelPolicy(testRealm||demo||recordingDays);
        decisionPolicy=new ModelPolicy(policy.sandbox,true);
        game=new CampWorld(model,gameSeed,demo?0:radii[size],interest,judgeModel,wish,policy.Code,decisionPolicy.Code);
        view=new Hearth(F);ui=new FjordPanel(anchor);
        if(setup){scale=.494f/Atlas.Radius;Options();}
        var gold=Hearth.Ink(Hearth.Gold);
        rayLine=Hearth.Line(null,gold,.0016f);
        tip=Hearth.Shape(PrimitiveType.Sphere,null,gold,Vector3.zero,Vector3.one*.01f);
        stroke=Hearth.Line(view.Island,gold,.05f);
        Recenter();
        Debug.Log("FJORD_LIVE people="+F.people.Length+" api="+F.ai.enabled+" graphics="+SystemInfo.graphicsDeviceName);
        if(!setup&&Application.platform!=RuntimePlatform.Android&&!XRSettings.isDeviceActive)ui.Tell("点选物品或族人查看用途，右侧罗盘可施展神迹。",7);
#if UNITY_STANDALONE_WIN
        if(recordingDays)StartCoroutine(RecordDays(flags));
        else if(testRealm)StartCoroutine(RealmTest());
        else if(Array.IndexOf(Environment.GetCommandLineArgs(),"-fjord-check")>=0)StartCoroutine(Capture());
        else if(Array.IndexOf(Environment.GetCommandLineArgs(),"-fjord-motion")>=0)StartCoroutine(MotionTest());
        else if(Array.IndexOf(Environment.GetCommandLineArgs(),"-fjord-weather")>=0)StartCoroutine(WeatherTest());
#endif
    }
    void RenderStill(string file){
        var save=RenderTexture.active;
        var target=RenderTexture.GetTemporary(1440,900,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB,2);
        eyes.targetTexture=target;
        Canvas.ForceUpdateCanvases();
        eyes.Render();
        RenderTexture.active=target;
        var tex=new Texture2D(1440,900,TextureFormat.RGB24,false);
        tex.ReadPixels(new Rect(0,0,1440,900),0,0);
        tex.Apply();
        File.WriteAllBytes(file,tex.EncodeToPNG());
        RenderTexture.active=save; eyes.targetTexture=null;
        Destroy(tex); RenderTexture.ReleaseTemporary(target);
    }
    void Use(string key){
        int slot=Array.FindIndex(F.menu,c=>c.key==key);
        if(slot<0)throw new InvalidOperationException(key+" not offered on "+F.focus);
        Choose(slot);
    }
    IEnumerator WeatherTest(){
        Time.captureFramerate=24;
        string dir=Path.GetFullPath(Path.Combine(Application.dataPath,"../../../work/UnityBuild/takes"));
        Directory.CreateDirectory(dir);
        yield return null;
        var old=RenderTexture.active;
        var rt=RenderTexture.GetTemporary(1280,800,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB,2);
        var frame=new Texture2D(1280,800,TextureFormat.RGB24,false);
        eyes.targetTexture=rt;
        for(int i=0;i<336;i++){
            if(i==6)Act("focus","A1");
            if(i==37)Act("focus","spring");
            if(i==68)Act("focus","ground",new[]{new Spot{x=-442,y=-322}});
            if(i==92)Use("rain");
            if(i==111)Use("ok");
            if(i>=112&&i<192)scale=.044f+Mathf.SmoothStep(0,.027f,(i-112)/79f);
            if(i==204){Act("focus","tree");Use("bolt");}
            if(i==221)Use("ok");
            if(i==260){Act("focus","hearth");Use("rain");}
            if(i==276)Use("ok");
            yield return null;
            Canvas.ForceUpdateCanvases();eyes.Render();RenderTexture.active=rt;
            frame.ReadPixels(new Rect(0,0,1280,800),0,0);frame.Apply();
            File.WriteAllBytes(Path.Combine(dir,i.ToString("D4")+".jpg"),frame.EncodeToJPG(93));
            RenderTexture.active=old;
        }
        eyes.targetTexture=null;RenderTexture.ReleaseTemporary(rt);Destroy(frame);
        Debug.Log("FJORD_WEATHER fire="+F.hands.climate.fire+" pools="+F.hands.climate.pools.Length+" calls="+F.ai.used);
        Application.Quit();
    }
    IEnumerator Capture(){
        yield return new WaitForSecondsRealtime(1.6f);
        var dir=Path.GetFullPath(Path.Combine(Application.dataPath,"../.."));
        RenderStill(Path.Combine(dir,"Fjordkin-Unity-Camp.png"));
        yield return new WaitForSecondsRealtime(.5f);
        Act("focus","sky");Choose(Array.FindIndex(F.menu,c=>c.key=="recorded"));
        if(!F.pending||F.steps!=18){Debug.LogError("Blueprint check failed"); Application.Quit(1);}
        yield return new WaitForSecondsRealtime(.3f);
        RenderStill(Path.Combine(dir,"Fjordkin-Unity-Plan.png"));
        yield return new WaitForSecondsRealtime(.45f);
        Choose(0);Act("speed");scale=.068f;
        yield return new WaitForSecondsRealtime(3);
        RenderStill(Path.Combine(dir,"Fjordkin-Unity-Work.png"));
        yield return new WaitForSecondsRealtime(.45f);
        Act("cancel");spin=0;
        scale=.00386f;
        yield return new WaitForSecondsRealtime(.28f);
        RenderStill(Path.Combine(dir,"Fjordkin-Planet.png"));
        var remote=new[]{new Spot{x=3800,y=4200}};
        Act("focus","ground",remote);Use("rain");Use("ok");
        yield return new WaitForSecondsRealtime(.45f);
        Debug.Log("FJORD_PLANET pools="+F.hands.climate.pools.Length+" location="+F.hands.climate.pools[0].At());
        scale=.0125f;pan=Quaternion.FromToRotation(Atlas.Normal(remote[0].At()),Vector3.up);
        yield return new WaitForSecondsRealtime(.38f);
        RenderStill(Path.Combine(dir,"Fjordkin-Coast.png"));
        Debug.Log("FJORD_DISPLAY day="+F.day+" pending="+F.pending+" actors="+F.people.Length);
        Application.Quit();
    }
    void Recenter(){
        anchor.position=eyes.transform.position;
        anchor.rotation=Quaternion.Euler(0,eyes.transform.eulerAngles.y,0);
        located=true;
    }
    void Act(string verb,string id="",Spot[] points=null){
        if(points!=null&&points.Length>0)impact=points[0].At();
        Frame next=game.Step(0,verb,id,points);
        Apply(next);
        if(verb=="focus" && next.selected==id)
            ui.Tell(isXR?"A 预览赐福，X 暂停，Y 变速。":"Enter 预览赐福，Esc 取消。",3);
        else if(verb!="focus"&&verb!="use" || next.feedback!=""||next.pending||next.menu.Length==0)ui.Tell(next.message,3);
        else ui.Tell("",0);
        Debug.Log("FJORD_ACTION "+verb+" day="+F.day+" selected="+F.selected+" result="+next.feedback+" pending="+F.pending);
        if((verb=="recorded"||id=="recorded")&&next.pending)Debug.Log("FJORD_BLUEPRINT atoms="+next.steps);
        if(verb=="cancel"){draw=false;stroke.positionCount=0;}
        if(next.feedback=="reject"||next.feedback=="done"){
            var device=InputDevices.GetDeviceAtXRNode(XRNode.RightHand);
            if(device.isValid&&device.TryGetHapticCapabilities(out var caps)&&caps.supportsImpulse)
                device.SendHapticImpulse(0,next.feedback=="done"?.34f:.14f,.095f);
        }
    }
    void Apply(Frame next,float span=0){
        if(next.placing&&next.center!=null&&!Atlas.IsLand(next.center.At())){
            next=game.Step(verb:"cancel");
            next.message="这里是水面，请把陆生动物放在岸上";
            next.feedback="reject";
            ui.Tell(next.message,4);
        }
        view.UpdateState(next,impact,span);
        if(next.outbound!=null&&next.outbound.id>nonce&&!string.IsNullOrEmpty(next.outbound.body)){
            nonce=next.outbound.id;
            StartCoroutine(Ask(next.outbound,Mathf.Clamp(next.timeout,5,40)));
        }
    }
    // Direct call on the player's own PC. No provider key is serialized into a project or an APK.
    sealed class Bounded : DownloadHandlerScript {
        readonly MemoryStream bytes=new MemoryStream(8192);
        protected override bool ReceiveData(byte[] data,int count){
            if(data==null||bytes.Length+count>65536)return false;
            bytes.Write(data,0,count);return true;
        }
        public string Read()=>Encoding.UTF8.GetString(bytes.ToArray());
    }
    IEnumerator Ask(Call call,int limit){
        if(call.decision){yield return AskJudgment(call);yield break;}
        if(string.IsNullOrEmpty(secret))yield break;
        var handler=new Bounded();
        using(var req=new UnityWebRequest(Endpoint,"POST",handler,new UploadHandlerRaw(Encoding.UTF8.GetBytes(call.body)))){
            req.SetRequestHeader("Authorization","Bearer "+secret);
            req.SetRequestHeader("Content-Type","application/json");
            req.redirectLimit=0;req.timeout=limit;
            var sent=req.SendWebRequest();
            while(!sent.isDone){
                if(!F.busy||nonce!=call.id){req.Abort();yield break;}
                yield return null;
            }
            var text=req.result==UnityWebRequest.Result.Success?handler.Read():"";
            if(text.Contains(secret))text="";
            Apply(game.Step(replyId:call.id,reply:text));
            Apply(game.Step());
            ui.Tell(F.message);
        }
    }
    void Choose(int i){
        if(setup){SetupChoice(i);return;}
        if(i==-2){
            if(F.menu.Length>0)Act("cancel");else Act("focus","sky");
            return;
        }
        if(i<0||i>=F.menu.Length)return;
        var entry=F.menu[i];
        Debug.Log("FJORD_CONTROL "+F.focus+" "+entry.key);
        Act("use",entry.key);
        if(F.local=="oracle")ui.Tell(isXR?"按住左扳机，以「神谕」开头说出愿望":"按住 V 或 Ctrl + V，以「神谕」开头说出愿望",6);
        if(F.local=="globe")Travel(view.Globe);
        if(F.local=="report"){
            try{
                var file=Path.Combine(Application.persistentDataPath,"Fjordkin-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss")+".json");
                File.WriteAllText(file,game.Report());
                ui.Tell("已导出 "+Path.GetFileName(file));Debug.Log("FJORD_SAVED "+file);
            }catch(IOException){ui.Tell("无法写入记录");}
        }
    }
    T Read<T>(string side,string key)where T:struct=>map[side+key].ReadValue<T>();
    struct Hand {
        public Vector3 pos;
        public Ray ray;
        public Vector2 stick;
        public bool select,grasp,valid,primary,secondary;
    }
    Hand Poll(bool right){
        var h=new Hand();
        string side=right?"RightHand":"LeftHand";
        var dev=InputDevices.GetDeviceAtXRNode(right?XRNode.RightHand:XRNode.LeftHand);
        var pos=Read<Vector3>(side,"devicePosition");
        var rot=Read<Quaternion>(side,"deviceRotation");
        if(pos.sqrMagnitude<.00001f&&dev.isValid){
            dev.TryGetFeatureValue(UnityEngine.XR.CommonUsages.devicePosition,out pos);
            dev.TryGetFeatureValue(UnityEngine.XR.CommonUsages.deviceRotation,out rot);
        }
        if(pos.sqrMagnitude>.00001f){
            h.pos=pos;h.valid=true;
            var aim=Read<Quaternion>(side,"pointerRotation");
            var from=Read<Vector3>(side,"pointerPosition");
            h.ray=new Ray(from.sqrMagnitude>.00001f?from:pos,(Quaternion.Dot(aim,aim)>.7f?aim:rot)*Vector3.forward);
            h.stick=Read<Vector2>(side,"primary2DAxis");
            if(h.stick==Vector2.zero)h.stick=Read<Vector2>(side,"thumbstick");
            h.select=Read<float>(side,"trigger")>.58f;
            h.grasp=Read<float>(side,"grip")>.54f;
            h.primary=Read<float>(side,"primaryButton")>.5f;
            h.secondary=Read<float>(side,"secondaryButton")>.5f;
            if(dev.isValid){
                dev.TryGetFeatureValue(UnityEngine.XR.CommonUsages.triggerButton,out bool tr);h.select|=tr;
                dev.TryGetFeatureValue(UnityEngine.XR.CommonUsages.gripButton,out bool gr);h.grasp|=gr;
                dev.TryGetFeatureValue(UnityEngine.XR.CommonUsages.primaryButton,out bool a);h.primary|=a;
                dev.TryGetFeatureValue(UnityEngine.XR.CommonUsages.secondaryButton,out bool b);h.secondary|=b;
            }
            return h;
        }
        if(tracking==null||!tracking.running){
            var systems=new List<XRHandSubsystem>();SubsystemManager.GetSubsystems(systems);
            tracking=systems.Find(t=>t.running);
        }
        if(tracking==null)return h;
        var hand=right?tracking.rightHand:tracking.leftHand;
        if(!hand.isTracked||!hand.GetJoint(XRHandJointID.IndexProximal).TryGetPose(out var knuckle)
           ||!hand.GetJoint(XRHandJointID.IndexTip).TryGetPose(out var index)
           ||!hand.GetJoint(XRHandJointID.ThumbTip).TryGetPose(out var thumb))return h;
        h.pos=knuckle.position;h.valid=true;
        var shoulder=anchor.TransformPoint(new Vector3(right?.15f:-.15f,-.18f,-.13f));
        h.ray=new Ray(h.pos,(h.pos-shoulder).normalized);
        h.select=Vector3.Distance(index.position,thumb.position)<(right&&trigger?.039f:.023f);
        if(hand.GetJoint(XRHandJointID.MiddleTip).TryGetPose(out var mid))
            h.grasp=!h.select&&Vector3.Distance(mid.position,thumb.position)<(right&&grip?.046f:.024f);
        return h;
    }
    void Update(){
        if(game==null||ui==null||recordingDays)return;
        float dt=Time.unscaledDeltaTime;
        if(isXR!=XRSettings.isDeviceActive){isXR=XRSettings.isDeviceActive;located=false;}
        if(isXR){
            var h=InputDevices.GetDeviceAtXRNode(XRNode.Head);
            if(h.TryGetFeatureValue(UnityEngine.XR.CommonUsages.devicePosition,out var p))eyes.transform.position=p;
            if(h.TryGetFeatureValue(UnityEngine.XR.CommonUsages.deviceRotation,out var r))eyes.transform.rotation=r;
            bool tracked=h.TryGetFeatureValue(UnityEngine.XR.CommonUsages.isTracked,out bool live)&&live;
            bool acquired=eyes.transform.position.sqrMagnitude>.001f&&anchor.position.sqrMagnitude<.00001f;
            if(h.isValid && (tracked||p.sqrMagnitude>.01f) && (!located || acquired)){Recenter();Debug.Log("FJORD_HEAD "+anchor.position+" "+eyes.transform.eulerAngles);}
        }else{eyes.transform.SetPositionAndRotation(Vector3.zero,Quaternion.Euler(23,0,0));}
        Hand right=default,left=default;
        if(isXR){
            right=Poll(true);left=Poll(false);
            if(!right.valid&&left.valid){right=left;left=default;}
            if(!right.valid)right.ray=new Ray(eyes.transform.position,eyes.transform.forward);
        }else{
            var kb=Keyboard.current;var mouse=Mouse.current;
            right.ray=mouse!=null?eyes.ScreenPointToRay(mouse.position.ReadValue()):new Ray(eyes.transform.position,eyes.transform.forward);
            right.select=mouse?.leftButton.isPressed==true;right.grasp=mouse?.rightButton.isPressed==true;
            right.primary=kb?.enterKey.isPressed==true;right.secondary=kb?.escapeKey.isPressed==true;
            left.primary=kb?.spaceKey.isPressed==true;left.secondary=kb?.tabKey.isPressed==true;
            if(HandleSettings(right,left,kb?.f2Key.wasPressedThisFrame==true))return;
            scale*=Mathf.Exp(Mathf.Clamp(mouse?.scroll.ReadValue().y??0,-1,1)*.12f);
            spin+=(kb?.qKey.isPressed==true?-1:kb?.eKey.isPressed==true?1:0)*dt*55;
            if(mouse?.middleButton.isPressed==true)spin-=mouse.delta.ReadValue().x*.24f;
            if(!setup&&!F.hands.climate.primal&&kb?.rKey.wasPressedThisFrame==true&&!F.pending)Act("recorded");
            if(!setup&&kb?.iKey.wasPressedThisFrame==true&&!F.pending)ReadPlan();
            if(!setup&&kb?.mKey.wasPressedThisFrame==true)Travel(view.Globe);
            if(!setup&&kb?.fKey.wasPressedThisFrame==true)Travel(true);
        }
        if(isXR&&HandleSettings(right,left,false))return;
        if(isXR&&right.primary&&left.primary){Recenter();wasA=wasX=true;}
        spin+=left.stick.x*dt*50;
        scale*=Mathf.Exp(right.stick.y*dt*.9f);
        bool dual=right.grasp&&left.grasp&&right.valid&&left.valid;
        if(dual){
            if(!both&&!string.IsNullOrEmpty(F.held))Act("cancel");
            Vector3 gap=right.pos-left.pos;
            float len=gap.magnitude,dir=Mathf.Atan2(gap.z,gap.x)*Mathf.Rad2Deg;
            if(both&&len>.12f&&lastGap>.12f){scale*=len/lastGap;spin-=Mathf.DeltaAngle(lastDir,dir);}
            lastGap=len;lastDir=dir;
        }
        both=dual;
        if(setup){scale=.494f/Atlas.Radius;spin+=dt*3;}
        Navigate(dt,left,right);
        var ray=right.ray;
        ui.Layout(eyes,F,view.Globe);
        bool over=ui.Hit(ray,out var hit);
        bool floor=view.planet.Pick(ray,out point,out var surface);
        bool inside=floor;
        VoiceInput(inside,right.secondary&&!wasB);
        var keyboard=Keyboard.current;
        if(!setup&&!F.busy&&!F.pending&&keyboard!=null&&keyboard.ctrlKey.isPressed&&keyboard.vKey.wasPressedThisFrame){
            var line=(GUIUtility.systemCopyBuffer??"").Trim();
            if(line.Length>0&&line.Length<=120)Act("utterance",line,inside?new[]{Spot.From(point)}:null);
            else ui.Tell("粘贴一句神谕或神迹，限 120 字",3);
        }
        bool near=inside&&point.sqrMagnitude<256&&!view.Globe;
        string looking=over||!near?"":view.Nearest(ray,false);
        view.Point(looking,point,inside&&!over);
        tip.gameObject.SetActive(over||inside);
        tip.position=over?hit:surface-ray.direction*.006f;
        rayLine.positionCount=isXR?2:0;
        if(isXR){rayLine.SetPosition(0,ray.origin);rayLine.SetPosition(1,over?hit:surface);}
        if(setup){
            if(right.select&&!trigger&&over)Choose(ui.hover);
            else if(right.primary&&!wasA)SetupChoice(-2);
            trigger=right.select;wasA=right.primary;wasB=right.secondary;grip=right.grasp;
            ui.Show(F,view.Globe,"");return;
        }
        if(right.select&&!trigger)Debug.Log("FJORD_POINT over="+over+" slot="+ui.hover+" focus="+looking+" point="+point+" origin="+ray.origin+" dir="+ray.direction);
        if(right.secondary&&!wasB)Act("cancel");
        else if(right.primary&&!wasA){if(!F.pending&&F.selected=="")Act("focus","sky");else Act("ok");}
        else if(left.primary&&!wasX)Act("pause");
        else if(left.secondary&&!wasY)Act("speed");
        else if(!dual){
            if(!over&&right.grasp&&!grip&&!F.pending&&near){
                string picked=view.Nearest(ray,true);
                if(picked!="")Act("grab",picked);
            }
            if(!F.carry&&!right.grasp&&grip&&!string.IsNullOrEmpty(F.held)){
                if(!over&&inside)Act("drop",F.held,new[]{Spot.From(point)});else Act("cancel");
            }
            if(right.select&&!trigger&&(F.held==""||F.carry)){
                if(over)Choose(ui.hover);
                else if(F.carry&&inside)Act("drop",F.held,new[]{Spot.From(point)});
                else if(F.pending)Act("ok");
                else if(F.aim=="ring"&&inside){path.Clear();draw=true;}
                else if(F.aim!=""&&inside)Act("cast","",new[]{Spot.From(point)});
                else if(F.aim==""&&looking!="")Act("focus",looking);
                else if(inside&&F.aim=="")Act("focus","ground",new[]{Spot.From(point)});
                else if(!inside&&F.held=="")Act("focus","sky");
            }
            if(draw&&inside&&path.Count<60&&(path.Count==0||Vector3.Distance(path[path.Count-1].At(),point)>.32f)){
                path.Add(Spot.From(point));stroke.positionCount=path.Count;stroke.SetPosition(path.Count-1,point+Vector3.up*.08f);
            }
            if(draw&&!right.select){
                draw=false;stroke.positionCount=0;
                if(path.Count>32){var shortPath=new List<Spot>();for(int i=0;i<32;i++)shortPath.Add(path[i*path.Count/32]);path.Clear();path.AddRange(shortPath);}
                Act("cast","",path.ToArray());
            }
        }
        trigger=right.select;grip=right.grasp;wasA=right.primary;wasB=right.secondary;wasX=left.primary;wasY=left.secondary;
        // Advance one world tick at normal speed, two per snapshot when accelerated.
        // Sub-frame commands and paused time do not consume a movement segment.
        if(F.speed==0){
            heldClock+=dt;
            if(heldClock>=.16f){Apply(game.Step(.16f));heldClock=0;}
        }else{
            heldClock=0;
            float span=F.speed>1?.06349207f:.15873016f;
            if(lastSpan!=span){elapsed=elapsed/lastSpan*span;lastSpan=span;}
            elapsed+=Mathf.Min(.3f,dt);
            while(elapsed>=span){elapsed-=span;Apply(game.Step(span),span);}
        }
        if(Time.unscaledTime>=nextHud){ui.Show(F,view.Globe,looking);nextHud=Time.unscaledTime+.05f;}
    }
    float heldClock,lastSpan=.15873016f;
    void LateUpdate(){if(view!=null&&!recordingDays)view.Animate(eyes,point,elapsed/lastSpan);}
    void OnDestroy(){CloseVoice();map?.Dispose();game?.Dispose();}
}
}
