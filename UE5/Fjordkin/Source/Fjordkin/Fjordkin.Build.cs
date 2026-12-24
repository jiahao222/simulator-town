using UnrealBuildTool;

public class Fjordkin : ModuleRules
{
    public Fjordkin(ReadOnlyTargetRules target) : base(target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new string[] {
            "Core", "CoreUObject", "Engine", "InputCore", "HeadMountedDisplay", "XRBase",
            "HTTP", "Json", "UMG", "Slate", "SlateCore"
        });
    }
}