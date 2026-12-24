$ErrorActionPreference = 'Stop'
$sourceRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../../UE5/Fjordkin/SourceArt')).Path
$targetRoot = Join-Path $PSScriptRoot '../Assets/Resources/Fjord'
$baked = Join-Path $PSScriptRoot '../../../work/UnityBuild/bake'
foreach ($name in 'Camp','Finn','Eira') {
    $source = Join-Path $sourceRoot $name
    $dest = Join-Path $targetRoot $name
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    if ($name -eq 'Camp') {
        $files = @(Get-ChildItem -LiteralPath $source -Filter 'SM_*.fbx' -File)
    } else {
        $rig = Join-Path $baked $name
        $files = @(Get-Item -LiteralPath "$source/BaseColor.jpg"
                   foreach ($lod in 0,1,2) { Get-Item -LiteralPath "$rig/SK_${name}_LOD$lod.fbx" }
                   Get-ChildItem -LiteralPath $rig -Filter 'A_*.fbx' -File)
        # 39 actions shared by Unity and UE, three mesh LODs and the texture.
        if ($files.Count -ne 43) { throw "Run Blender Tools/bake.py first for $name" }
    }
    foreach ($file in $files) { Copy-Item -LiteralPath $file.FullName -Destination $dest -Force }
    Write-Output "$name $($files.Count) files"
}
