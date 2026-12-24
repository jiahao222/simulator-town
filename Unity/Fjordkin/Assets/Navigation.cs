using UnityEngine;
using UnityEngine.InputSystem;
namespace Fjordkin {
public sealed partial class FjordGame {
    Quaternion pan=Quaternion.identity;
    float destination;
    void Travel(bool home){
        destination=home?.045f:.494f/Atlas.Radius;
        if(home)pan=Quaternion.identity;
        ui.Tell(home?"返回营地":isXR?"左摇杆前后，右摇杆左右，双手缩放":"WASD 探索，滚轮缩放，F 返回营地",4);
    }
    void Navigate(float dt,Hand left,Hand right){
        Vector2 input=Vector2.zero;
        if(isXR){
            input=new Vector2(right.stick.x,left.stick.y);
            if(input.magnitude<.19f)input=Vector2.zero;
            if(Mathf.Abs(right.stick.y)>.25f||both)destination=0;
        }else{
            var kb=Keyboard.current;
            if(kb!=null)input=new Vector2((kb.dKey.isPressed?1:0)-(kb.aKey.isPressed?1:0),(kb.wKey.isPressed?1:0)-(kb.sKey.isPressed?1:0));
            if(Mathf.Abs(Mouse.current?.scroll.ReadValue().y??0)>0)destination=0;
        }
        if(destination>0){
            scale=Mathf.Exp(Mathf.Lerp(Mathf.Log(scale),Mathf.Log(destination),1-Mathf.Exp(-5*dt)));
            if(Mathf.Abs(scale-destination)<.000025f){scale=destination;destination=0;}
        }
        scale=Mathf.Clamp(scale,.44f/Atlas.Radius,.119f);
        Quaternion yaw=Quaternion.Euler(0,spin,0);
        if(input.sqrMagnitude>.001f){
            float angle=dt*Mathf.Min(58,.26f/scale);
            pan=Quaternion.Normalize(Quaternion.Inverse(yaw)*Quaternion.Euler(-angle*input.y,0,angle*input.x)*yaw*pan);
        }
        float orbit=Mathf.SmoothStep(0,1,Mathf.InverseLerp(2.14f,.55f,scale*Atlas.Radius));
        float pitch=Mathf.SmoothStep(0,1,Mathf.InverseLerp(.041f,.008f,scale));
        var north=Quaternion.Inverse(pan)*Vector3.up;
        var rotation=anchor.rotation*Quaternion.Euler(-64*pitch,0,0)*yaw*pan;
        var centre=anchor.TransformPoint(new Vector3(0,isXR?-.475f:-.615f,1.30f));
        var focus=Vector3.Lerp(Atlas.Ground(Atlas.Map(north)),Atlas.Core,orbit);
        view.Table.SetPositionAndRotation(centre-rotation*(focus*scale),rotation);
        view.Table.localScale=Vector3.one*scale;
        Physics.SyncTransforms();
    }
}
}
