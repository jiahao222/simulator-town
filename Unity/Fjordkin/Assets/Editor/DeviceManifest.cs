#if UNITY_ANDROID
using System.IO;
using System.Linq;
using System.Xml.Linq;
using UnityEditor.Android;

// Do not inherit optional demo permissions from the PICO template or a previous Gradle build.
public sealed class DeviceManifest : IPostGenerateGradleAndroidProject {
    public int callbackOrder=>int.MaxValue;
    public void OnPostGenerateGradleAndroidProject(string path){
        var file=Path.Combine(path,"src","main","AndroidManifest.xml");
        var doc=XDocument.Load(file);
        XNamespace android="http://schemas.android.com/apk/res/android";
        string[] unused={"com.picovr.permission.FACE_TRACKING","com.picovr.permission.SPATIAL_DATA",
                         "android.permission.RECORD_AUDIO","picovr.software.face_tracking","enable_spatial_anchor","enable_mesh_anchor"};
        foreach(var e in doc.Descendants().Where(e=>unused.Contains((string)e.Attribute(android+"name"))).ToArray())e.Remove();
        doc.Save(file);
    }
}
#endif
