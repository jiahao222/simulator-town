[CmdletBinding()]
param(
    [string]$EngineRoot = $env:UE_ROOT,
    [switch]$Desktop,
    [switch]$Preview,
    [switch]$Probe,
    [switch]$TouchTrace,
    [switch]$CheckOnly,
    [switch]$Reimport,
    [int]$Seed=763
)
$ErrorActionPreference='Stop'
if($TouchTrace){$Probe=$true}
if($Probe){$Seed=763}
# Test runs are always local, even when automatic suggestions are enabled for normal play.
if($Probe -or $CheckOnly){$env:FJORD_AI_AUTO='0';$env:FJORD_AI_URL='';$env:FJORD_DECISION_URL=''}
Set-Location -LiteralPath $PSScriptRoot
$Project=Join-Path $PSScriptRoot 'Fjordkin.uproject'
$Report=Join-Path $PSScriptRoot 'Saved\FjordImport.json'
$Node=(Get-Command node.exe -ErrorAction Stop).Source
if ([int](& $Node -p 'parseInt(process.versions.node)') -lt 20) { throw 'Node.js 20 or newer is required.' }
function Find-FjordEditor {
    $locations=@()
    if($EngineRoot){$locations+=$EngineRoot}
    foreach($ver in @('5.9','5.7','5.6')){
        $info=Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\EpicGames\Unreal Engine\$ver" -ErrorAction SilentlyContinue
        if($info.InstalledDirectory){$locations+=$info.InstalledDirectory}
        foreach($parent in @('C:\Program Files\Epic Games','D:\Game','D:\Epic Games','D:\Games','E:\Epic Games')){
            $locations+="$parent\UE_$ver"
        }
    }
    foreach($loc in $locations){
        if(Test-Path -LiteralPath (Join-Path $loc 'Engine\Binaries\Win64\UnrealEditor.exe')){return $loc}
    }
}
function Invoke-FjordLocal {
    param([switch]$TestOnly)
    $env:FJORD_PREVIEW=if($Preview){'1'}else{'0'}
    $env:FJORD_SESSION=[guid]::NewGuid().ToString('N')
    $env:FJORD_SEED=[string]$Seed
    $tcp=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
    $tcp.Start()
    $env:FJORD_PORT=[string]$tcp.LocalEndpoint.Port
    $tcp.Stop()
    $Headers=@{'X-Fjord-Session'=$env:FJORD_SESSION}
    $Url="http://127.0.0.1:$env:FJORD_PORT"
    $process=Start-Process -FilePath $Node -ArgumentList 'Bridge/server.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
    $ready=$false
    try{
        for($i=0;$i -lt 50;$i++){
            if($process.HasExited){ throw 'World process exited before startup.' }
            try{
                $ping=Invoke-RestMethod -Uri "$Url/health" -Headers $Headers -TimeoutSec 1
                if($ping.ready){$ready=$true;break}
            }catch{Start-Sleep -Milliseconds 160}
        }
        if(-not $ready){throw 'The local world did not start.'}
        if($TestOnly){
            $state=Invoke-RestMethod -Uri "$Url/step" -Method Post -Headers $Headers -ContentType 'application/json' -Body '{"seq":1,"dt":0.1}'
            if($state.seq -ne 1 -or $state.people.Count -lt 1){throw 'Invalid local snapshot.'}
            Write-Host ('Local session OK. Residents: '+$state.people.Count)
            return
        }
        if($Preview){
            Write-Host 'Opening the Quest rehearsal. Keep this console open until you leave VR.'
            Start-Process -FilePath "$Url/#$env:FJORD_SESSION"
            Read-Host 'Press ENTER here to save the simulation and exit'
            return
        }
        $playArgs=@(('"'+$Project+'"'),'-game','-NoSplash','-NoP4','-culture=zh-Hans')
        if($TouchTrace){
            $playArgs+=@('-unattended','-nohmd','-NoLiveCoding','-RenderOffscreen','-FjordTouchTrace','-NoSound','-ResX=1280','-ResY=800','-ExecCmds="t.MaxFPS 24"')
        }
        elseif($Probe){
            $playArgs+=@('-unattended','-nohmd','-NoLiveCoding','-RenderOffscreen','-FjordProbe','-NoSound','-ResX=1440','-ResY=900','-ExecCmds="t.MaxFPS 45"')
        }
        elseif($Desktop){$playArgs+=@('-nohmd','-windowed','-ResX=1600','-ResY=1000')}
        else{$playArgs+='-vr'}
        if($Probe){
            $game=Start-Process -FilePath $Editor -WorkingDirectory $PSScriptRoot -ArgumentList $playArgs -PassThru -WindowStyle Hidden
        } else {
            $game=Start-Process -FilePath $Editor -WorkingDirectory $PSScriptRoot -ArgumentList $playArgs -PassThru
        }
        $game.WaitForExit()
        if($TouchTrace){
            $check=Select-String -Path '.\Saved\Logs\Fjordkin.log' -Pattern 'FJORD_TOUCH' -Encoding utf8
            $check | ForEach-Object {Write-Host $_.Line}
            $trace=$check.Line -join [Environment]::NewLine
            foreach($required in @('t=68 planet=1','t=119 planet=0','held=wood','held=A1','menu=0 target=0','menu=1 target=1','menu=2 target=2','scoop=spring','hearth=771 fire=0','hearth=1026 fire=1','harvest=1','council=2','preview=1 vertices=\d\d')){
                if($trace -notmatch $required){throw "Missing controller test result: $required"}
            }
            if($trace -match 'FJORD_TOUCH reject' -or $trace -notmatch 'complete frames=1368' -or ($check -match 'FJORD_TOUCH done').Count -ne 7){throw 'Touch trace failed.'}
        }
        elseif($Probe){
            $checks=Select-String -Path '.\Saved\Logs\Fjordkin.log' -Pattern 'FJORD_PROBE' -Encoding utf8
            $checks | ForEach-Object {Write-Host $_.Line}
            $trace=$checks.Line -join [Environment]::NewLine
            foreach($required in @('residents=8 meshes=95 grip=1','drop .*\+1','rain .*\+25%','bless .*8','bolt .*\+3','held=1','move .*002','bloom applied=1')){
                if($trace -notmatch "FJORD_PROBE $required"){throw "Missing native probe result: $required"}
            }
            if(Select-String -Path '.\Saved\Logs\Fjordkin.log' -Pattern 'Failed to compile Material /Game/Fjord|Fjordkin missing asset|Ensure condition failed|LogEnhancedInput: Error:' -Quiet){throw 'UE reported a rendering or input error.'}
            foreach($frame in @('Camp','Dial','World','Resident','Grace','Rain','Bolt','Village','Powers','Council','Bloom')){
                if(-not (Test-Path -LiteralPath ".\Saved\Screenshots\$frame.png")){throw "Missing frame: $frame"}
            }
        }
        if($game.ExitCode -ne 0){throw "Unreal exited with status $($game.ExitCode). Check Saved\Logs."}
    }finally{
        if(-not $process.HasExited){
            if($ready -and -not $TestOnly -and -not $Probe){
                try{
                    $info=Invoke-RestMethod -Uri "$Url/finish" -Method Post -Headers $Headers -TimeoutSec 10
                    Write-Host ('Replay saved to Saved\Worlds\'+$info.name)
                }catch{Write-Warning 'Could not save world replay.'}
            }
            $process.Kill()
            $process.WaitForExit()
        }
        Remove-Item Env:\FJORD_SESSION,Env:\FJORD_PORT,Env:\FJORD_SEED,Env:\FJORD_PREVIEW -ErrorAction SilentlyContinue
    }
}

$Root=Find-FjordEditor
if($CheckOnly){
    & $Node Bridge/test-hands.mjs
    if($LASTEXITCODE -ne 0){throw 'Gesture simulation tests failed.'}
    & $Node Bridge/test.mjs
    if($LASTEXITCODE -ne 0){throw 'World tests failed.'}
    & $Node Bridge/test-decisions.mjs
    if($LASTEXITCODE -ne 0){throw 'Decisions client tests failed.'}
    & $Node Bridge/test-systems.mjs
    if($LASTEXITCODE -ne 0){throw 'Proposal and power tests failed.'}
    Invoke-FjordLocal -TestOnly
    if(-not $Root){Write-Warning 'UE 5.9/5.7/5.6 editor not found. Engine build, import and PCVR are untested.'}
    else{Write-Host "Editor installation found: $Root"}
    return
}
if($Preview){Invoke-FjordLocal;return}
if(-not $Root){throw 'UE 5.9/5.7/5.6 editor not found. Set UE_ROOT or use .\Start.ps1 -EngineRoot D:\Game\UE_5.9'}
$Build=Join-Path $Root 'Engine\Build\BatchFiles\Build.bat'
$Editor=Join-Path $Root 'Engine\Binaries\Win64\UnrealEditor.exe'
$Cmd=Join-Path $Root 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe'
$defaultFX='HKLM:\SOFTWARE\WOW6432Node\Microsoft\Microsoft SDKs\NETFXSDK'
if(-not $env:UE_SDKS_ROOT -and -not (Test-Path -LiteralPath $defaultFX)){
    & (Join-Path $PSScriptRoot 'Tools\LocalSdk.ps1')
    $env:UE_SDKS_ROOT=(Resolve-Path -LiteralPath '.\Intermediate\FjordSDK').Path
}
& $Build FjordkinEditor Win64 Development "-Project=$Project" -WaitMutex -MaxParallelActions=6
if($LASTEXITCODE -ne 0){throw 'UnrealBuildTool failed. Check compiler, Windows SDK and build output.'}
$sharedMotion=Join-Path $PSScriptRoot '..\..\Unity\Fjordkin\Assets\Resources\Fjord'
$importDate=if(Test-Path -LiteralPath $Report){(Get-Item -LiteralPath $Report).LastWriteTimeUtc}else{[datetime]::MinValue}
$newMotion=Get-ChildItem -Path (Join-Path $sharedMotion '*\A_*.fbx') -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTimeUtc -gt $importDate } | Select-Object -First 1
if($Reimport -or $newMotion -or -not (Test-Path -LiteralPath '.\Content\Fjord\Eira\A_Eira_Drink.uasset') -or -not (Test-Path -LiteralPath '.\Content\Fjord\Finn\A_Finn_Drink.uasset') -or -not (Test-Path -LiteralPath '.\Content\Fjord\Camp\M_North.uasset') -or -not (Test-Path -LiteralPath '.\Content\Fjord\Camp\M_Glint.uasset') -or -not (Test-Path -LiteralPath '.\Content\Fjord\Camp\SM_oak.uasset') -or -not (Test-Path -LiteralPath $Report) -or -not (Test-Path -LiteralPath '.\Content\Fjord\Finn\SK_Finn.uasset')){
    $import=Join-Path $PSScriptRoot 'Tools\import_ue.py'
    & $Cmd $Project '-run=pythonscript' "-script=$import" -unattended -NoP4 -nullrhi -NoHMD -nosplash -stdout -FullStdOutLogOutput
    if($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $Report)){throw 'UE import failed. See Saved\Logs\Fjordkin.log.'}
}
$manifest=Get-Content -LiteralPath $Report -Encoding utf8 -Raw | ConvertFrom-Json
if($manifest.Finn.lods -ne 3 -or $manifest.Eira.lods -ne 3 -or $manifest.props.Count -lt 18 -or -not $manifest.Finn.actions.Lift -or -not $manifest.Eira.actions.Receive -or -not $manifest.Finn.actions.Flinch -or -not $manifest.Eira.actions.Shelter){throw 'Incomplete UE assets.'}
Invoke-FjordLocal
