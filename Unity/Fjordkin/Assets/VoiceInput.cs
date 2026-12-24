using System;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.XR;
using Process=System.Diagnostics.Process;
using ProcessStartInfo=System.Diagnostics.ProcessStartInfo;
namespace Fjordkin {
public sealed partial class FjordGame {
#if UNITY_STANDALONE_WIN
    Process listening;
    float voiceTime;
    bool wasVoice,stopping;
    Spot[] voiceTarget;
    void CloseVoice(){
        if(listening==null)return;
        try{if(!listening.HasExited)listening.Kill();}catch(InvalidOperationException){}
        listening.Dispose();listening=null;stopping=false;
    }
    void OnApplicationFocus(bool focused){if(!focused)CloseVoice();}
    // Only an explicit hold on a physical controller or the keyboard can
    // start the local recogniser. The selected point is frozen at press time.
    void VoiceInput(bool inside,bool cancel){
        bool pressed=Keyboard.current!=null&&Keyboard.current.vKey.isPressed;
        bool paste=Keyboard.current!=null&&Keyboard.current.ctrlKey.isPressed;
        if(isXR){
            var left=InputDevices.GetDeviceAtXRNode(XRNode.LeftHand);
            var right=InputDevices.GetDeviceAtXRNode(XRNode.RightHand);
            if(right.isValid&&left.isValid&&left.TryGetFeatureValue(UnityEngine.XR.CommonUsages.triggerButton,out bool tr))pressed|=tr;
        }
        bool start=pressed&&!wasVoice&&!paste;wasVoice=pressed;
        if(cancel&&listening!=null){CloseVoice();ui.Tell("已取消语音",2);return;}
        if(listening==null){
            if(!start||setup||F.pending||F.busy||!string.IsNullOrEmpty(F.held)||draw||both||!Application.isFocused)return;
            try{
                var script=Path.Combine(Application.dataPath,"Speech","listen.py");
                var opts=new ProcessStartInfo("python","-B -X utf8 \""+script+"\""){
                    UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
                    RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8
                };
                listening=Process.Start(opts);
                voiceTime=Time.unscaledTime;voiceTarget=inside?new[]{Spot.From(point)}:null;
                ui.Tell("正在听 · 松开后转写，按 B 取消",15);
            }catch(Exception){CloseVoice();ui.Tell("本地语音组件不可用，可按 Ctrl + V 粘贴",4);}
            return;
        }
        if(Time.unscaledTime-voiceTime>45){CloseVoice();ui.Tell("转写超时，未施展神迹",3);return;}
        if(!pressed&&!stopping&&!listening.HasExited){
            stopping=true;
            try{listening.StandardInput.WriteLine();listening.StandardInput.Flush();}catch(IOException){}
            ui.Tell("正在本地转写",32);
        }
        if(!listening.HasExited)return;
        var line=listening.ExitCode==0?listening.StandardOutput.ReadToEnd().Trim():"";
        CloseVoice();
        if(line.Length<1||line.Length>120){ui.Tell("没有听清，请检查默认麦克风及本地 Whisper",4);return;}
        if(F.busy||F.pending||setup||!string.IsNullOrEmpty(F.held)){ui.Tell("手上还有动作，语音没有执行",3);return;}
        Act("utterance",line,voiceTarget);
    }
#else
    void CloseVoice(){}
    void VoiceInput(bool inside,bool cancel){}
#endif
}
}
