param(
    [string] $EditorData = 'C:\Program Files\Unity\Hub\Editor\6000.3.29f1\Editor\Data',
    [string] $VcVars = 'C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat'
)
$ErrorActionPreference='Stop'
$project=(Resolve-Path "$PSScriptRoot/..").Path
$tmp=[System.IO.Path]::GetFullPath("$project/../../work/UnityBuild")
$src="$tmp/quickjs-0.19.0"
$plugins="$project/Assets/Plugins"
$ndk="$EditorData\PlaybackEngines\AndroidPlayer\NDK\toolchains\llvm\prebuilt\windows-x86_64\bin"
New-Item -ItemType Directory -Force -Path "$plugins/x86_64","$plugins/Android/libs/arm64-v8a","$tmp/bin" | Out-Null
if (!(Test-Path "$src/quickjs.c")) {
    Invoke-WebRequest -Uri 'https://codeload.github.com/quickjs-ng/quickjs/zip/refs/tags/v0.19.0' -OutFile "$tmp/qjs.zip"
    tar.exe -xf "$tmp/qjs.zip" -C $tmp
    if($LASTEXITCODE) { throw 'QuickJS extraction failed' }
}
Copy-Item -LiteralPath "$src/LICENSE" -Destination "$project/QuickJS-LICENSE.txt"
$files = ('quickjs.c','libregexp.c','libunicode.c','dtoa.c' | ForEach-Object { '"'+$src+'/'+$_+'"' }) -join ' '
Push-Location "$tmp/bin"
try {
    $hostSrc="$PSScriptRoot/host.c"
    $win = "call ""$VcVars"" >nul && cl.exe /std:c11 /nologo /O2 /MT /LD /DNDEBUG /D_CRT_SECURE_NO_WARNINGS /DWIN32_LEAN_AND_MEAN /D_WIN32_WINNT=0x0601 /I""$src"" $files ""$hostSrc"" /link /OUT:fjord.dll"
    & cmd.exe /d /c $win
    if ($LASTEXITCODE) {throw 'MSVC failed'}
    Copy-Item -LiteralPath fjord.dll -Destination "$plugins/x86_64/fjord.dll" -Force
    & "$ndk\clang.exe" --target=aarch64-linux-android29 -O2 -DNDEBUG -D_GNU_SOURCE -fvisibility=hidden -fPIC -shared '-Wl,-z,max-page-size=16384' '-Wl,-soname,libfjord.so' -I $src "$src/quickjs.c" "$src/libunicode.c" "$src/libregexp.c" "$src/dtoa.c" $hostSrc -lm -o libfjord.so
    if($LASTEXITCODE) {throw 'NDK failed'}
    Copy-Item -LiteralPath libfjord.so -Destination "$plugins/Android/libs/arm64-v8a/libfjord.so" -Force
} finally { Pop-Location }

