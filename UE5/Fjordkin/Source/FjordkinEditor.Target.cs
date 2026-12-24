using UnrealBuildTool;

public class FjordkinEditorTarget : TargetRules
{
    public FjordkinEditorTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("Fjordkin");
    }
}