using UnityEngine;
using UnityEngine.UI;

namespace Fjordkin {
sealed class ModelPolicy {
    // Preserve the saved preset indices from the original generation panel.
    static readonly string[] Codes={"high","medium","low","custom"};
    public static readonly string[] Labels={"高频","中频","低频","自定义"};
    public static readonly string[] Groups={"协商","危机","建造","聚落","日常","传承","信仰","秩序"};
    public static readonly string[] Events={
        "提议回应","互助履约","争执和解","分工议事",
        "气候灾害","伤病照料","敌袭防御","避险迁移",
        "营建工程","工具材料","科研试作","造船航行",
        "食物饮水","采集搬运","储藏分配","聚落发展",
        "饮食休息","情绪性格","交友亲密","娱乐舞蹈",
        "家庭生育","抚育教育","传授记忆","来访交流",
        "祭品献祭","祈愿信念","质疑抗拒","神谕神迹",
        "习俗规则","交换借还","氏族关系","信任声望"
    };
    public readonly bool sandbox,decision;
    readonly string prefix;
    public int preset=1,group;
    public string levels=new string('3',32);
    public string Code=>preset==3?"events:"+levels:Codes[preset];
    public static string Expand(int mask){
        var result=new char[32];
        for(int j=0;j<32;j++)result[j]=(mask&(1<<(j/4)))==0?'0':'3';
        return new string(result);
    }
    public static bool Valid(string digits){
        if(digits==null||digits.Length!=32)return false;
        foreach(char c in digits)if(c<'0'||c>'3')return false;
        return true;
    }
    public ModelPolicy(bool sandbox=false,bool decision=false){
        this.sandbox=sandbox;this.decision=decision;
        prefix=decision?"Fjord.Decision.":"Fjord.Model.";
        if(sandbox)return;
        preset=PlayerPrefs.GetInt(prefix+"Preset",1);
        if(preset<0||preset>=Codes.Length)preset=1;
        string saved=PlayerPrefs.GetString(prefix+"Levels","");
        levels=Valid(saved)?saved:Expand(Mathf.Clamp(PlayerPrefs.GetInt(prefix+"Custom",255),0,255));
    }
    public void SetLevel(int row,int level){
        var digits=levels.ToCharArray();
        digits[group*4+row]=(char)('0'+level);
        levels=new string(digits);
    }
    public void Store(){
        if(sandbox)return;
        PlayerPrefs.SetInt(prefix+"Preset",preset);
        PlayerPrefs.SetString(prefix+"Levels",levels);
        PlayerPrefs.Save();
    }
}
sealed partial class FjordPanel {
    public const int OpenSettings=12,CloseSettings=13,Generate=14,Decide=15,AllOn=16,AllOff=17,FirstLevel=18;
    readonly Image[] option=new Image[34],marker=new Image[34];
    readonly Text[] caption=new Text[34],eventName=new Text[4];
    readonly string[] levelNames={"关","低","中","高"};
    RectTransform panel,entry;
    bool aimingAtSettings;
    Vector3 entryHit;
    Text connection,description,section,foot;
    public bool SettingsOpen=>panel.gameObject.activeSelf;
    static readonly Color background=new Color(.021f,.063f,.087f,.99f);
    static readonly Color button=new Color(.069f,.137f,.17f);
    static readonly Color selected=new Color(.066f,.307f,.317f);
    void SettingButton(int id,Transform parent,float x,float y,int w,int h,string label,int size=33){
        option[id]=Line(parent,x,y,w,h,button);
        marker[id]=Line(option[id].transform,0,3-h*.5f,w-6,5,Hearth.Gold);
        marker[id].enabled=false;
        caption[id]=Caption(parent,x,y,w-16,h-6,size,ink);
        caption[id].text=label;
    }
    void BuildSettings(){
        var basis=wheel.parent;
        entry=Card("Model entry",basis,Vector3.forward,262,80,.001f);
        SettingButton(OpenSettings,entry,0,0,234,80,"模型设置");
        panel=Card("Model settings",basis,Vector3.forward,1240,872,.001f);
        Line(panel,0,0,1240,872,background);
        Line(panel,0,434,1240,4,Hearth.Gold);
        SettingButton(Generate,panel,-411,358,320,88,"DeepSeek 生成",36);
        SettingButton(Decide,panel,-81,358,306,88,"快速判断",36);
        connection=Caption(panel,334,358,470,78,30,ink);
        connection.alignment=TextAnchor.MiddleRight;
        for(int j=0;j<4;j++){
            int id=j==3?3:2-j;
            SettingButton(id,panel,(j-1.5f)*290,246,271,80,ModelPolicy.Labels[id]);
        }
        description=Caption(panel,0,154,1136,68,31,ink);
        Line(panel,0,107,1140,2,new Color(.21f,.36f,.39f));
        Caption(panel,-379,61,378,60,30,Hearth.Sea).text="事件分组";
        section=Caption(panel,221,61,682,60,30,Hearth.Sea);
        Line(panel,-148,-104,2,374,new Color(.15f,.27f,.31f));
        for(int j=0;j<8;j++)
            SettingButton(4+j,panel,j%2==0?-479:-279, -14-85*(j/2),184,72,ModelPolicy.Groups[j]);
        for(int row=0;row<4;row++){
            float y=-14-85*row;
            eventName[row]=Caption(panel,-10,y,201,68,33,ink);
            for(int lv=0;lv<4;lv++)
                SettingButton(FirstLevel+row*4+lv,panel,169+116*lv,y,105,72,levelNames[lv]);
        }
        Line(panel,0,-325,1140,2,new Color(.21f,.36f,.39f));
        SettingButton(AllOn,panel,-462,-378,218,74,"全部高频",30);
        SettingButton(AllOff,panel,-230,-378,218,74,"全部关闭",30);
        foot=Caption(panel,112,-378,450,66,28,ink);
        SettingButton(CloseSettings,panel,463,-378,214,74,"返回");
        panel.gameObject.SetActive(false);
    }
    public void PlaceSettings(Camera eyes,bool xr,bool available){
        entry.gameObject.SetActive(!SettingsOpen&&available);
        if(SettingsOpen&&xr)return; // Stay in place as the player turns to read.
        var root=SettingsOpen?panel:entry;
        if(xr){
            root.localPosition=new Vector3(-.52f,.12f,1.04f);
            root.localRotation=Quaternion.LookRotation(root.localPosition);
            root.localScale=Vector3.one*.0011f;
        }else{
            const float depth=.46f;
            float h=2*depth*Mathf.Tan(eyes.fieldOfView*Mathf.Deg2Rad*.5f),w=h*eyes.aspect;
            float scale=Mathf.Min(h/940,w/1310);
            var offset=SettingsOpen?Vector3.zero:new Vector3(-w*.5f+163*scale,h*.5f-76*scale,0);
            root.SetPositionAndRotation(eyes.transform.TransformPoint(offset+Vector3.forward*depth),eyes.transform.rotation);
            root.localScale=Vector3.one*scale;
        }
    }
    public void ToggleSettings(Camera eyes,bool xr){
        bool open=!SettingsOpen;
        panel.gameObject.SetActive(open);
        wheel.gameObject.SetActive(!open);
        stats.transform.parent.gameObject.SetActive(!open);
        if(open&&xr){
            panel.SetPositionAndRotation(eyes.transform.position+eyes.transform.forward*.84f,eyes.transform.rotation);
            panel.localScale=Vector3.one*.00089f;
        }
        PlaceSettings(eyes,xr,true);
    }
    public int SettingHit(Ray ray,out Vector3 point){
        var root=SettingsOpen?panel:entry;
        point=ray.GetPoint(1);
        if(!root.gameObject.activeInHierarchy||!new Plane(root.forward,root.position).Raycast(ray,out float d))return -1;
        point=ray.GetPoint(d);
        if(!SettingsOpen)entryHit=point;
        for(int j=0;j<option.Length;j++){
            var r=option[j].rectTransform;
            if(option[j].enabled&&r.parent==root&&r.rect.Contains(r.InverseTransformPoint(point)))return j;
        }
        return -1;
    }
    int lastHot=-2;
    public void ShowSettings(ModelPolicy policy,Budget ai,bool automatic,int hot,bool changed){
        if(!SettingsOpen){
            aimingAtSettings=hot==OpenSettings;
            option[OpenSettings].color=aimingAtSettings?selected:button;
            lastHot=-2;
            return;
        }
        if(!changed&&lastHot==hot)return;
        lastHot=hot;
        bool decision=policy.decision,custom=policy.preset==3;
        connection.text=decision?(ai.decisionEnabled?"已配置  ·  快速判断":"离线  ·  未配置快速判断"):
            !ai.enabled?"离线  ·  未配置生成模型":!ai.deepseek?"其他生成模型  ·  设置未生效":
            !automatic?"已配置  ·  自动调用已关闭":"已配置  ·  DeepSeek";
        string digits=custom?policy.levels:decision?ai.decisionLevels:ai.levels;
        bool valid=ModelPolicy.Valid(digits);
        int active=0;
        if(valid)foreach(char c in digits)if(c!='0')active++;
        description.text=custom?"点选分组和档位，只更改"+(decision?"快速判断":"DeepSeek 生成")+"的调用频率":
            policy.preset==0?"高频  ·  更多事件会触发调用，模型用量可能增加":
            policy.preset==2?"低频  ·  优先处理关键事件，减少模型调用":
            decision?"默认中频  ·  快速判断会较积极地参与事件评估":"默认中频  ·  根据事件抽样调用 DeepSeek 生成方案";
        section.text=ModelPolicy.Groups[policy.group]+(custom?"  /  逐项设置":"  /  频率预览");
        foot.text=custom?"已开启  "+active+" / 32  项":"切换至自定义可逐项调整";
        foot.rectTransform.anchoredPosition=new Vector2(custom?112:-345,-378);
        for(int row=0;row<4;row++)eventName[row].text=ModelPolicy.Events[policy.group*4+row];
        for(int j=0;j<option.Length;j++){
            if(j==OpenSettings)continue;
            bool level=j>=FirstLevel;
            bool bulk=j==AllOn||j==AllOff;
            bool visible=!bulk||custom;
            option[j].enabled=caption[j].enabled=visible;
            bool chosen=j<4?j==policy.preset:j<12?j-4==policy.group:
                j==Generate?!decision:j==Decide?decision:
                level&&valid&&digits[policy.group*4+(j-FirstLevel)/4]-'0'==(j-FirstLevel)%4;
            var color=chosen?selected:button;
            if(level&&!custom&&!chosen)color=background;
            bool hover=hot==j&&(!level||custom);
            option[j].color=hover?Color.Lerp(color,Hearth.Gold,.36f):color;
            caption[j].color=chosen?Color.white:level&&!custom?new Color(.51f,.64f,.69f):ink;
            marker[j].enabled=chosen;
        }
    }
#if UNITY_STANDALONE_WIN || UNITY_EDITOR
    public Ray SettingRay(Camera eyes,int id)=>new Ray(eyes.transform.position,(option[id].transform.position-eyes.transform.position).normalized);
#endif
}
public sealed partial class FjordGame {
    ModelPolicy policy,decisionPolicy;
    bool editingDecision;
    ModelPolicy CurrentPolicy=>editingDecision?decisionPolicy:policy;
    void SelectSetting(int id){
        var active=CurrentPolicy;
        if(id==FjordPanel.OpenSettings||id==FjordPanel.CloseSettings){
            ui.ToggleSettings(eyes,isXR);
            nextHud=0;
        }else if(id==FjordPanel.Generate||id==FjordPanel.Decide){
            editingDecision=id==FjordPanel.Decide;
        }else if(id>=4&&id<12){
            active.group=id-4;
        }else{
            if(id>=0&&id<4)active.preset=id;
            else if(active.preset!=3)return;
            else if(id==FjordPanel.AllOn||id==FjordPanel.AllOff)
                active.levels=new string(id==FjordPanel.AllOn?'3':'0',32);
            else if(id>=FjordPanel.FirstLevel&&id<FjordPanel.FirstLevel+16){
                int index=id-FjordPanel.FirstLevel;
                active.SetLevel(index/4,index%4);
            }else return;
            active.Store();
            var next=game.Step(verb:editingDecision?"decision-settings":"ai-settings",id:active.Code);
            // A zero-duration command refreshes the effective preset on the
            // preview map too. Restore the setup wheel without rebuilding it.
            if(setup)Options();else Apply(next);
        }
        RefreshSettings(-1,true);
    }
    void RefreshSettings(int hot,bool changed=false)=>ui.ShowSettings(CurrentPolicy,F.ai,automaticGeneration,hot,changed);
    readonly bool automaticGeneration=System.Environment.GetEnvironmentVariable("FJORD_AI_AUTO")!="0";
    bool HandleSettings(Hand right,Hand left,bool shortcut){
        bool available=!draw&&string.IsNullOrEmpty(F.held);
        ui.PlaceSettings(eyes,isXR,available);
        int hot=ui.SettingHit(right.ray,out var hit);
        bool click=right.select&&!trigger;
        if(!ui.SettingsOpen){
            RefreshSettings(hot);
            if(!available||!shortcut&&!(click&&hot==FjordPanel.OpenSettings))return false;
            SelectSetting(FjordPanel.OpenSettings);
        }else if(shortcut||right.secondary&&!wasB)SelectSetting(FjordPanel.CloseSettings);
        else if(click&&hot>=0)SelectSetting(hot);
        else RefreshSettings(hot);
        trigger=right.select;grip=right.grasp;wasA=right.primary;wasB=right.secondary;
        wasX=left.primary;wasY=left.secondary;both=false;
        tip.gameObject.SetActive(false);
        rayLine.positionCount=isXR?2:0;
        if(isXR){rayLine.SetPosition(0,right.ray.origin);rayLine.SetPosition(1,hit);}
        return true;
    }
}
}


