using UnrealBuildTool;

public class FjordkinTarget : TargetRules
{
    public FjordkinTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("Fjordkin");
    }
}