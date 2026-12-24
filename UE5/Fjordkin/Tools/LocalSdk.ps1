$ErrorActionPreference='Stop'
function Get-FjordArchiveDigest([string]$Path) {
    $digest=[System.Security.Cryptography.SHA256]::Create()
    $inputStream=$null
    try{
        $inputStream=[IO.File]::OpenRead($Path)
        return [BitConverter]::ToString($digest.ComputeHash($inputStream)).Replace('-','').ToLowerInvariant()
    }finally{
        if($inputStream){$inputStream.Dispose()}
        $digest.Dispose()
    }
}
$local=Join-Path $PSScriptRoot '..\Intermediate\FjordSDK'
$target=Join-Path $local 'HostWin64\Win64\Windows Kits\NETFXSDK\4.6.2'
$lib=Join-Path $target 'Lib\um\x64\mscoree.lib'
$include=Join-Path $target 'Include\um\mscoree.h'
if((Test-Path -LiteralPath $lib) -and (Test-Path -LiteralPath $include)){return}
$null=New-Item -ItemType Directory -Path $local -Force
$archive=Join-Path $local 'sdk_tools462.cab'
$hash='efa71d8fa8e5711d8fc6a7a1bfa761bb9cd97760dea0eb4b779bbadef8b49a6c'
if(-not (Test-Path -LiteralPath $archive) -or (Get-FjordArchiveDigest $archive) -ne $hash){
    Invoke-WebRequest -Uri "https://download.visualstudio.microsoft.com/download/pr/3e04be02-cc29-4ce0-aea5-2ad7c040b6f9/$hash/sdk_tools462.cab" -OutFile $archive -UseBasicParsing
}
if((Get-FjordArchiveDigest $archive) -ne $hash){throw 'Microsoft SDK CAB checksum mismatch.'}
$stage=Join-Path $local 'netfx-files'
$null=New-Item -ItemType Directory -Path $stage,(Split-Path $lib),(Split-Path $include) -Force
& "$env:SystemRoot\System32\expand.exe" $archive '-F:SDK_netfx*' $stage | Out-Null
if($LASTEXITCODE -ne 0){throw 'Failed to unpack Microsoft .NET Framework SDK'}
Get-ChildItem -LiteralPath $stage -File | ForEach-Object {
    if($_.Name -match '^SDK_netfx_headers_([a-z0-9._-]+)_F$'){Copy-Item -LiteralPath $_.FullName -Destination (Join-Path (Split-Path $include) $Matches[1]) -Force}
    if($_.Name -match '^SDK_netfx_libs_amd64_([a-z0-9._-]+)_F$'){Copy-Item -LiteralPath $_.FullName -Destination (Join-Path (Split-Path $lib) $Matches[1]) -Force}
}
if(-not ((Test-Path -LiteralPath $lib) -and (Test-Path -LiteralPath $include))){throw 'Incomplete local SDK'}
