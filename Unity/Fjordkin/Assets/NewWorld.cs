using System;
using System.Collections;
using System.IO;
using UnityEngine;
namespace Fjordkin {
public sealed partial class FjordGame {
    static readonly int[] radii={84,128,216,352};
    static readonly string[] sizeLabels={"小型","中型","大型","超大"};
    bool setup;
    int gameSeed,size=1;
    const int interest=0;
    static int FreshSeed()=>1+(Guid.NewGuid().GetHashCode()&0x3fffffff);
    Choice MenuItem(string text,string hint)=>new Choice{key="start",label=text,hint=hint};
    void Options(){
        F.focus="setup";F.title="新世界";F.speed=0;
        F.menu=new Choice[6];
        F.menu[0]=MenuItem("启程","开始新局");
        for(int j=0;j<4;j++)F.menu[j+1]=MenuItem(sizeLabels[j],radii[j]*2+" 米");
        F.menu[5]=MenuItem("重掷","更换地形");
        ui.Tell(sizeLabels[size]+"   直径 "+(2*radii[size])+" 米     种子 "+gameSeed+"     选择启程进入营地",3600);
    }
    void NewMap(){
        CloseVoice();game.Dispose();view.Release();
        Atlas.Configure(gameSeed,radii[size]);
        game=new CampWorld(model,gameSeed,radii[size],interest,judgeModel,wish,policy.Code,decisionPolicy.Code);
        view=new Hearth(F);
        pan=Quaternion.identity;
        elapsed=heldClock=0;nonce=0;nextHud=0;
        Resources.UnloadUnusedAssets();
    }
    void SetupChoice(int i){
        if(i<0&&i!=-2)return;
        if(i==-2||i==0){
            NewMap();
            setup=false;spin=0;
            Travel(true);
            ui.Tell(isXR?"按住左扳机说话，右手指向落点，A 确认":"按住 V 说话，Ctrl + V 粘贴，回车确认",5);
            Debug.Log("FJORD_START seed="+gameSeed+" radius="+Atlas.Radius);
            return;
        }
        if(i>=1&&i<=5){
            if(i==5)gameSeed=FreshSeed();
            else if(i>=1&&i<=4)size=i-1;
            NewMap();
        }
        Options();
    }
    void ReadPlan(){
        var file=Path.Combine(Application.persistentDataPath,"plan.json");
        try{
            if(!File.Exists(file)||new FileInfo(file).Length>24576){ui.Tell("请在记录目录放入 plan.json");return;}
            var next=game.Step(verb:"import",reply:File.ReadAllText(file));
            Apply(next);ui.Tell(next.message);
        }catch(Exception){ui.Tell("无法读取图纸，请检查格式");}
    }
#if UNITY_STANDALONE_WIN || UNITY_EDITOR
    void CheckPolicies(string generation,string decision){
        void Check(string code,string expected,string mode,int mask,string digits){
            bool custom=expected.StartsWith("events:");
            if(code!=expected||mode!=(custom?"custom":expected)||!ModelPolicy.Valid(digits))
                throw new Exception("Model mismatch: "+code+" / "+mode+" / "+digits+" expected "+expected);
            if(!custom)return;
            int bits=0;
            for(int j=0;j<32;j++)if(digits[j]!='0')bits|=1<<(j/4);
            if("events:"+digits!=expected||bits!=mask)throw new Exception("Model event mismatch "+expected);
        }
        Check(policy.Code,generation,F.ai.mode,F.ai.mask,F.ai.levels);
        Check(decisionPolicy.Code,decision,F.ai.decisionMode,F.ai.decisionMask,F.ai.decisionLevels);
    }
    void TestSetting(int id){
        var ray=ui.SettingRay(eyes,id);
        if(ui.SettingHit(ray,out _)!=id)throw new Exception("Model control missed "+id);
        trigger=false;
        if(!HandleSettings(new Hand{ray=ray,select=true},default,false)||
           ui.SettingsOpen!=(id!=FjordPanel.CloseSettings)||!policy.sandbox||!decisionPolicy.sandbox)
            throw new Exception("Model control failed "+id);
        trigger=false;
    }
    IEnumerator RealmTest(){
        var dir=Path.GetFullPath(Path.Combine(Application.dataPath,"../.."));
        yield return new WaitForSecondsRealtime(.35f);
        setup=true;Options();
        yield return new WaitForSecondsRealtime(.2f);
        RenderStill(Path.Combine(dir,"Fjordkin-WorldSetup.png"));
        TestSetting(FjordPanel.OpenSettings);
        CheckPolicies("medium","medium");
        RenderStill(Path.Combine(dir,"Fjordkin-AI-Settings.png"));
        var legacy=game.Step(verb:"ai-settings",id:"custom:39").ai;
        if(legacy.mode!="custom"||legacy.mask!=39||legacy.levels!=ModelPolicy.Expand(39)||legacy.decisionMode!="medium")
            throw new Exception("Legacy event groups did not expand correctly");
        TestSetting(0);CheckPolicies("high","medium");
        TestSetting(2);CheckPolicies("low","medium");
        TestSetting(3);
        TestSetting(FjordPanel.AllOff);
        string off="events:"+new string('0',32),on="events:"+new string('3',32);
        CheckPolicies(off,"medium");
        // Exercise every row, including the last event of the eighth group.
        const string generation="events:32100000123000000000000000000123";
        for(int g=0;g<8;g++){
            TestSetting(4+g);
            for(int row=0;row<4;row++)
                TestSetting(FjordPanel.FirstLevel+row*4+generation[7+g*4+row]-'0');
        }
        CheckPolicies(generation,"medium");
        TestSetting(1);TestSetting(3);TestSetting(6);
        CheckPolicies(generation,"medium");
        RenderStill(Path.Combine(dir,"Fjordkin-AI-Custom.png"));
        TestSetting(FjordPanel.Decide);TestSetting(3);
        TestSetting(FjordPanel.AllOff);CheckPolicies(generation,off);
        TestSetting(FjordPanel.AllOn);CheckPolicies(generation,on);
        TestSetting(5);
        for(int row=0;row<4;row++)TestSetting(FjordPanel.FirstLevel+row*4+row);
        const string decision="events:33330123333333333333333333333333";
        CheckPolicies(generation,decision);
        RenderStill(Path.Combine(dir,"Fjordkin-Decision-Custom.png"));
        TestSetting(FjordPanel.CloseSettings);
        if(!setup||F.focus!="setup")throw new Exception("Lost world setup");
        for(int j=1;j<=4;j++){
            SetupChoice(j);
            yield return new WaitForSecondsRealtime(.15f);
            var ray=new Ray(eyes.transform.position,eyes.transform.forward);
            if(!view.planet.Pick(ray,out var centre,out var hit))throw new Exception("Globe ray missed");
            Debug.Log("FJORD_SIZE "+Atlas.Radius+" hit="+hit);
        }
        SetupChoice(2);SetupChoice(0);
        yield return new WaitForSecondsRealtime(1.55f);
        var activeGame=game;
        CheckPolicies(generation,decision);
        int seq=F.seq;
        TestSetting(FjordPanel.OpenSettings);
        TestSetting(FjordPanel.Decide);
        TestSetting(2);CheckPolicies(generation,"low");
        TestSetting(3);CheckPolicies(generation,decision);
        TestSetting(FjordPanel.Generate);
        TestSetting(1);CheckPolicies("medium",decision);
        TestSetting(FjordPanel.Decide);
        TestSetting(1);CheckPolicies("medium","medium");
        TestSetting(FjordPanel.CloseSettings);
        if(setup||game!=activeGame||F.seq<=seq)throw new Exception("Live policy switch failed");
        Debug.Log("FJORD_AI_SETTINGS independent generation and decision events, restart and live controls OK");
        // Scan a single continuous run. Sequence and encounter timing vary
        // when a resident has to walk home with the food first.
        var unseen=new System.Collections.Generic.HashSet<string>{
            "Dance","Chat","Rest","Chop","Pluck","Gather","Listen","Lift","SetDown","Weave","Point","Eat"};
        for(int j=0;j<180*20&&unseen.Count>0;j++){
            Apply(game.Step(.15873016f),.15873016f);
            var actor=Array.Find(F.people,a=>unseen.Contains(a.clip)&&(!a.timed||a.phase>.25f));
            if(actor==null)continue;
            var key=actor.clip;
            unseen.Remove(key);
            yield return new WaitForSecondsRealtime(.75f);
            var centre=view.Body(actor.id).position;
            var map=actor.At();
            var direction=Atlas.Upright(map);
            var camera=eyes.transform;
            camera.position=centre+view.Table.TransformDirection(direction*new Vector3(2.75f,2.6f,-2.8f))*view.Table.localScale.x;
            camera.LookAt(centre+view.Table.TransformDirection(direction*Vector3.up)*(.76f*view.Table.localScale.x));
            anchor.gameObject.SetActive(false);
            RenderStill(Path.Combine(dir,"Fjordkin-"+key+".png"));
            Debug.Log("FJORD_SOCIAL "+key+" "+actor.id+" day="+F.day);
        }
        foreach(var key in unseen)Debug.LogError("FJORD_MISSING "+key);
        Application.Quit(unseen.Count==0?0:1);
    }
#endif
}
}
