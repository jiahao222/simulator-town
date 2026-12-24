using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class FjordBuild
{
    const string Scene = "Assets/Fjordkin.unity";
    static string Output => Path.GetFullPath(Path.Combine(Application.dataPath, "../../../outputs"));
    public static void ConfigureRigs()
    {
        var report = new System.Text.StringBuilder();
        foreach(var guid in AssetDatabase.FindAssets("t:Model",new[]{"Assets/Resources/Wildlife"})){
            var path=AssetDatabase.GUIDToAssetPath(guid);
            string file=Path.GetFileNameWithoutExtension(path);
            bool animated=file!="Hare"&&file!="Boar";
            var m=(ModelImporter)AssetImporter.GetAtPath(path);
            if(m.animationType!=ModelImporterAnimationType.Legacy||m.importAnimation!=animated){
                m.animationType=ModelImporterAnimationType.Legacy;m.importAnimation=animated;m.SaveAndReimport();
            }
            var go=AssetDatabase.LoadAssetAtPath<GameObject>(path);
            var clips=AssetDatabase.LoadAllAssetsAtPath(path).OfType<AnimationClip>().Where(c=>!c.name.StartsWith("__preview__")&&c.legacy&&c.length>0);
            var mesh=go.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            if(mesh.Length==0||animated&&!clips.Any())throw new Exception("Missing animal rig or movement "+file);
            Debug.Log("FJORD_ANIMAL "+file+" "+string.Join(",",clips.Select(c=>c.name))+" mesh "+string.Join(",",mesh.SelectMany(r=>r.sharedMaterials).Select(x=>x?x.name:"_"))+" bones "+string.Join(",",mesh[0].bones.Take(14).Select(b=>b.name)));
        }
        // These are frame intervals. The last sample repeats the resting pose.
        var beats=new System.Collections.Generic.Dictionary<string,int>{
            {"Offer",84},{"Receive",84},{"Propose",90},{"Consider",104},
            {"Decline",89},{"Pledge",86},{"Counter",94},{"Withdraw",87}
        };
        var expected=new System.Collections.Generic.HashSet<string>(
            new[]{"Finn","Eira"}.SelectMany(who=>beats.Keys.Select(move=>"A_"+who+"_"+move)));
        foreach(var guid in AssetDatabase.FindAssets("t:Model",new []{"Assets/Resources/Fjord"})){
            var path=AssetDatabase.GUIDToAssetPath(guid);
            string file=Path.GetFileNameWithoutExtension(path);
            bool animation=file.StartsWith("A_"), rig=file.StartsWith("SK_");
            var m=(ModelImporter)AssetImporter.GetAtPath(path);
            var type=animation||rig?ModelImporterAnimationType.Legacy:ModelImporterAnimationType.None;
            if(m.animationType!=type || m.importAnimation!=animation || m.isReadable || (animation && m.animationCompression!=ModelImporterAnimationCompression.Off)){
                if(animation)m.animationCompression=ModelImporterAnimationCompression.Off;
                m.animationType=type;
                m.importAnimation=animation;
                m.isReadable=false;
                m.SaveAndReimport();
            }
            var go=AssetDatabase.LoadAssetAtPath<GameObject>(path);
            var renderers=go.GetComponentsInChildren<Renderer>(true);
            report.Append(file+" rot "+go.transform.eulerAngles+" scale "+go.transform.localScale+" ");
            foreach(var r in renderers) report.Append(r.name+" "+r.bounds.ToString("F3")+" "+string.Join(",",r.sharedMaterials.Select(v=>v?v.name:"_"))+" ");
            if(animation){
                var clip=AssetDatabase.LoadAllAssetsAtPath(path).OfType<AnimationClip>().FirstOrDefault(x=>!x.name.StartsWith("__preview__"));
                if(!clip || !clip.legacy || clip.length<=0)throw new Exception(path+" missing legacy animation");
                if(expected.Remove(file)){
                    int frames=beats[file.Substring(file.LastIndexOf('_')+1)];
                    if(Mathf.Abs(clip.length*60f-frames)>.51f || Mathf.Abs(clip.frameRate-60f)>.1f)
                        throw new Exception(path+" expected "+frames+" intervals at 60 Hz, got "+clip.length+"s at "+clip.frameRate);
                }
                var curves=AnimationUtility.GetCurveBindings(clip);
                report.Append(clip.name+" length="+clip.length+" key="+curves.First().path);
            }
            if(rig)report.Append(string.Join(" ",go.GetComponentsInChildren<Transform>().Select(t=>t.name)));
            report.AppendLine();
        }
        if(expected.Count!=0)throw new Exception("Missing gestures: "+string.Join(", ",expected));
        Directory.CreateDirectory(Output);
        File.WriteAllText(Path.Combine(Output,"Fjordkin-Unity-Rigs.txt"), report.ToString());
    }
    public static void Prepare()
    {
        ConfigureRigs();
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        EditorSceneManager.SaveScene(scene,Scene);
        EditorBuildSettings.scenes=new[]{new EditorBuildSettingsScene(Scene,true)};
        PlayerSettings.companyName="Fjordkin";
        PlayerSettings.productName="Fjordkin";
        PlayerSettings.bundleVersion="0.2.0";
        PlayerSettings.Android.bundleVersionCode=2;
        PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
        PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android,"com.fjordkin.hearth");
        PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Standalone,"com.fjordkin.hearth");
        PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel29;
        PlayerSettings.Android.targetSdkVersion=AndroidSdkVersions.AndroidApiLevel35;

        PlayerSettings.defaultScreenWidth=1440;
        PlayerSettings.defaultScreenHeight=900;
        PlayerSettings.fullScreenMode=FullScreenMode.Windowed;
        AssetDatabase.SaveAssets();
        Debug.Log("FJORD_READY");
    }

    public static void Android()=>Build(BuildTarget.Android,"Fjordkin-PICO.apk");
    public static void Desktop()=>Build(BuildTarget.StandaloneWindows64,"Fjordkin-Windows/Fjordkin.exe");
    public static void FlatPC(){
        var settings=UnityEditor.XR.Management.XRGeneralSettingsPerBuildTarget.XRGeneralSettingsForBuildTarget(BuildTargetGroup.Standalone);
        bool original=settings.InitManagerOnStart;
        try{
            settings.InitManagerOnStart=false;
            EditorUtility.SetDirty(settings);
            Build(BuildTarget.StandaloneWindows64,"Fjordkin-PC/Fjordkin.exe");
        }finally{
            settings.InitManagerOnStart=original;
            EditorUtility.SetDirty(settings);
            AssetDatabase.SaveAssets();
        }
    }
    public static void History()=>Build(BuildTarget.StandaloneWindows64,"../work/filmEN/player/Fjordkin.exe");
    static void Build(BuildTarget target, string name){
        if(EditorUserBuildSettings.activeBuildTarget!=target)throw new InvalidOperationException("Specify the matching -buildTarget");
        ConfigureRigs();
        var xr=AssetDatabase.LoadMainAssetAtPath("Assets/XR/Settings/OpenXR Package Settings.asset");
        EditorBuildSettings.AddConfigObject("com.unity.xr.openxr.settings4",xr,true);
        var runtimeSettings=UnityEngine.XR.OpenXR.OpenXRSettings.GetSettingsForBuildTargetGroup(BuildTargetGroup.Android);
        AssetDatabase.SaveAssets();
        if(target==BuildTarget.Android){
            EditorUserBuildSettings.buildAppBundle=false;
            EditorUserBuildSettings.androidBuildSystem=AndroidBuildSystem.Gradle;
        }
        var file=Path.Combine(Output,name);
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{Scene},locationPathName=file,target=target,options=BuildOptions.None
        });
        Debug.Log("FJORD_BUILD "+result.summary.result+" "+result.summary.totalSize);
        if(result.summary.result!=BuildResult.Succeeded)throw new Exception("Check the Unity log for "+target);
        if(target==BuildTarget.StandaloneWindows64){
            var dir=Path.Combine(Path.GetDirectoryName(file),"Fjordkin_Data","Speech");
            Directory.CreateDirectory(dir);
            foreach(var item in new[]{"listen.py","voice_asr.py"})
                File.Copy(Path.GetFullPath(Path.Combine(Application.dataPath,"../../../UE5/Fjordkin/Bridge",item)),Path.Combine(dir,item),true);
        }
    }
}
