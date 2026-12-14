$ErrorActionPreference='Stop'
if ($env:USERNAME -ne 'WDAGUtilityAccount' -or $PSScriptRoot -ne 'C:\mvtt-in' -or !([Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))) {throw 'Elevated Windows Sandbox only'}
$dst='C:\mvtt-out'
$default='C:\Program Files\Maelstrom VTT'
$app="$default\Maelstrom VTT.exe"
$legacy='C:\Program Files\Kraken VTT'
$custom="C:\Test Caf$([char]233)\Maelstrom VTT"
$content="C:\Data Caf$([char]233)"
$cfg="$env:APPDATA\kraken-vtt\data-folder.txt"
$env:KRAKEN_AGENT_FILE='C:\mvtt-test\agent.json'
$env:KRAKEN_AGENT_PORT='0'
function Log($s){Add-Content "$dst\run.log" "$(Get-Date -Format HH:mm:ss) $s" -Encoding UTF8}
function Verify($ok,$s){if(!$ok){throw $s}}
function Record($label,[scriptblock]$test){
  try {Log "START $label"; & $test; Log "PASS $label"}
  catch {Log "FAIL $label line $($_.InvocationInfo.ScriptLineNumber) $_"; $script:failed++}
}
$failed=0
Log 'Windows Sandbox installer acceptance 1.3.9'
try {
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;
public class SetupUI {
 public delegate bool Callback(IntPtr h,IntPtr p);
 [DllImport("user32.dll")] static extern bool EnumWindows(Callback f, IntPtr p);
 [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h,Callback f,IntPtr p);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder buf,int n);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h,int m,int w,StringBuilder b);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h,int m,int w,string s);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,int m,int w,int l);
 [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h,int id);
 public static string Class(IntPtr h){var b=new StringBuilder(128);GetClassName(h,b,128);return b.ToString();}
 public static string Text(IntPtr h){var b=new StringBuilder(512);SendMessage(h,13,512,b);return b.ToString();}
 public static IntPtr[] Windows(IntPtr root){
 var a=new List<IntPtr>();
 Callback cb=(h,p)=>{if(IsWindowVisible(h) && (root!=IntPtr.Zero || (Class(h)=="#32770" && Text(h).Contains("Maelstrom"))))a.Add(h);return true;};
 if(root==IntPtr.Zero)EnumWindows(cb,IntPtr.Zero);else EnumChildWindows(root,cb,IntPtr.Zero);
 return a.ToArray();}
 public static int State(IntPtr h){return (int)SendMessage(h,240,0,(string)null);}
}
'@
function Wizard($mode,$dir,[int]$selection){
 $limit=(Get-Date).AddSeconds(190)
 $previous=''
 $seen=$false

 while((Get-Date) -lt $limit){
  Start-Sleep -Milliseconds 450
  foreach($w in [SetupUI]::Windows([IntPtr]::Zero)){
   if($mode -eq 'uninstall'){
    $no=[SetupUI]::GetDlgItem($w,7)
    if($no.ToInt64() -and (([SetupUI]::Windows($w) | ForEach-Object {[SetupUI]::Text($_)}) -join '|') -match 'Also remove Maelstrom VTT settings'){
     Log 'Keep settings and campaign data (No)'
     [void][SetupUI]::PostMessage($no,245,0,0)
     continue
    }
   }
   $next=[SetupUI]::GetDlgItem($w,1)
   if(!$next.ToInt64() -or ![SetupUI]::IsWindowEnabled($next)){continue}
   $label=[SetupUI]::Text($next) -replace '&',''
   if($label -notmatch '^(Next|Install|Uninstall|Finish|Close)'){continue}
   $children=[SetupUI]::Windows($w)
   $words=($children | ForEach-Object {[SetupUI]::Text($_)}) -join '|'
   # Edits and checkbox changes alter the window text before NSIS switches pages.
   $page="$label " + [regex]::Match($words,'Choose Install Location|Content &&? assets folder|\|Art packs\||\|Sound packs\||Welcome to|Completing','IgnoreCase').Value
   if($previous -eq $page){continue}
   $previous=$page
   Log "$mode $label $($words.Substring(0,[Math]::Min(130,$words.Length)))"
   if($words -match 'Destination Folder|Choose Install Location'){
     $edit=$children | Where-Object {[SetupUI]::Class($_) -eq 'Edit'} | Select-Object -First 1
     if($edit){[void][SetupUI]::SendMessage($edit,12,0,$dir)}
   }
   if($words -match 'Choose where Maelstrom|Content &&? assets folder'){
     $edit=$children | Where-Object {[SetupUI]::Class($_) -eq 'Edit'} | Select-Object -First 1
     if($edit){[void][SetupUI]::SendMessage($edit,12,0,$content)}
   }
   if($words -match 'Select none'){
    $none=$children | Where-Object {([SetupUI]::Text($_) -replace '&','') -eq 'Select none'} | Select-Object -First 1
    Verify ($null -ne $none) 'Select none button missing'
    [void][SetupUI]::SendMessage($none,245,0,'')
    Start-Sleep -Milliseconds 300
    $options=@($children | Where-Object {[SetupUI]::Class($_) -eq 'Button' -and [SetupUI]::Text($_) -match '^(Monsters|Fantasy Characters|Sci-fi Characters|Horror|Music|Ambience|Sound Effects|Chat Triggers)'})
    Verify ($options.Count -eq 4) 'Expected four optional packs'
    foreach($opt in $options){Verify ([SetupUI]::State($opt) -eq 0) 'Optional download still selected'}
    Log 'Verified four optional downloads off'
   }
   foreach($h in $children){
    if([SetupUI]::Class($h) -ne 'Button'){continue}
    $caption=[SetupUI]::Text($h) -replace '&',''
    if($caption -match '^Uninstall previous version' -and $selection -ge 0){
     $seen=$true
     Verify ([SetupUI]::State($h) -eq 0) 'legacy default should be off'
     if($selection){[void][SetupUI]::SendMessage($h,245,0,'')}
     Verify ([SetupUI]::State($h) -eq $selection) 'checkbox did not change'
     Log "Verified legacy checkbox $selection"
    }
    if($caption -match '^Run Maelstrom' -and [SetupUI]::State($h) -eq 1){[void][SetupUI]::SendMessage($h,245,0,'')}
   }
   [void][SetupUI]::PostMessage($w,0x0111,1,0)
   Start-Sleep -Milliseconds 800
   if($label -match 'Finish|Close'){
    if($selection -ge 0){Verify $seen 'legacy checkbox missing'}
    Start-Sleep -Seconds 2
    return
   }
  }
 }
 throw "Wizard timeout $mode"
}
function Registration($count){
 $desk=@(Get-ChildItem "$env:PUBLIC\Desktop","$env:USERPROFILE\Desktop" -Filter '*Maelstrom*.lnk' -ErrorAction SilentlyContinue)
 $menu=@(Get-ChildItem "$env:ProgramData\Microsoft\Windows\Start Menu\Programs","$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Filter '*Maelstrom*.lnk' -Recurse -ErrorAction SilentlyContinue)
 $reg=@(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object {$_.DisplayName -match 'Maelstrom VTT'})
 Log "Desktop $($desk.Count) menu $($menu.Count) registry $($reg.Count)"
 Verify ($desk.Count -eq $count -and $menu.Count -eq $count -and $reg.Count -eq $count) 'Registration count'
}
function Installed($dir){
 Verify ((Get-FileHash "$dir\resources\app.asar").Hash -eq (Get-Content C:\mvtt-in\hash.txt -Raw).Trim()) 'candidate hash mismatch'
 Verify ((Get-Content $cfg -Encoding UTF8 -Raw).Trim() -eq $content) 'content setting mismatch'
 Registration 1
}
function StopTestApp {Get-Process 'Maelstrom VTT' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2}
function OldInstall {
 $p=Start-Process C:\mvtt-in\old-setup.exe -ArgumentList '/S' -PassThru -Wait
 Verify ($p.ExitCode -eq 0 -and (Test-Path $app)) 'old setup failed'
 [IO.Directory]::CreateDirectory((Split-Path $cfg)) | Out-Null
 [IO.File]::WriteAllText($cfg,$content)
}
function Tool($name,$params){
 $bridge=Get-Item $env:KRAKEN_AGENT_FILE,"$env:USERPROFILE\.kraken-vtt\agent.json","$env:APPDATA\kraken-vtt\agent.json" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
 if(!$bridge){throw 'Waiting for app bridge'}
 $b=Get-Content $bridge.FullName -Raw | ConvertFrom-Json
 Verify (([uri]$b.url).IsLoopback) 'expected local bridge'
 $body=@{jsonrpc='2.0';id=1;method='tools/call';params=@{name=$name;arguments=$params}}|ConvertTo-Json -Depth 8
 $reply=Invoke-RestMethod -Uri $b.url -Method Post -ContentType 'application/json' -Headers @{Authorization="Bearer $($b.token)"} -Body $body -TimeoutSec 120
 if($reply.error){throw $reply.error.message}
 if($reply.result.isError){throw $reply.result.content[0].text}
 $reply.result.content[0].text | ConvertFrom-Json
}
function WaitApp($v){
 for($i=0;$i -lt 80;$i++){
  Start-Sleep -Seconds 1
  try {$s=Tool kraken_updates @{action='status'}; if($s.current -eq $v -and $s.status -ne 'checking'){Log "$v updater $($s.status) $($s.error)";return $s}}catch{$why=$_}
 }
 throw "App $v unavailable $why"
}

# The unregistered legacy fixture records the ordering and flags at the moment setup calls it.
New-Item -ItemType Directory -Path $legacy,$content -ErrorAction Stop | Out-Null
Add-Type -OutputAssembly "$legacy\Uninstall Kraken VTT.exe" -OutputType ConsoleApplication -TypeDefinition @'
using System.IO;
public class Previous {
 public static int Main(string[] args){
  bool early=!File.Exists(@"C:\Program Files\Maelstrom VTT\Maelstrom VTT.exe");
  File.WriteAllText(@"C:\legacy-result.txt",early.ToString()+" "+string.Join(" ",args));
  return early ? 0 : 2;
 }
}
'@
Set-Content "$legacy\original.txt" 'original'
Set-Content "$content\marker.txt" 'preserved'
Record '1 custom wizard and unchecked legacy' {
 Start-Process C:\mvtt-in\Maelstrom-VTT-Setup.exe -ArgumentList "/D=$custom"
 Wizard 'custom' $custom 0
 Installed $custom
 Verify (!(Test-Path C:\legacy-result.txt) -and (Get-Content "$legacy\original.txt") -eq 'original') 'unexpected legacy removal'
}
Record '2 default interactive uninstall' {
 Verify (Test-Path "$custom\Uninstall Maelstrom VTT.exe") 'custom uninstall missing'
 StopTestApp
 Set-Content "$env:APPDATA\kraken-vtt\marker.txt" 'preserved'
 Start-Process "$custom\Uninstall Maelstrom VTT.exe"
 Wizard 'uninstall' $custom (-1)
 Verify (!(Test-Path "$custom\Maelstrom VTT.exe")) 'uninstall incomplete'
 Registration 0
 Verify ((Get-Content "$content\marker.txt") -eq 'preserved' -and (Get-Content "$env:APPDATA\kraken-vtt\marker.txt") -eq 'preserved') 'marker lost'
}
Record '3 checked legacy and default install' {
 Start-Process C:\mvtt-in\Maelstrom-VTT-Setup.exe -ArgumentList "/D=$default"
 Wizard 'default' $default 1
 Installed $default
 Verify ((Get-Content C:\legacy-result.txt) -like 'True /S /KEEP_APP_DATA --updated _?=C:\Program Files\Kraken VTT') 'legacy call or order'
}
function ClearInstall {
 StopTestApp
 foreach($dir in @($default,$custom)){
  if(Test-Path "$dir\Uninstall Maelstrom VTT.exe"){
   Start-Process "$dir\Uninstall Maelstrom VTT.exe" -ArgumentList '/S /KEEP_APP_DATA' -Wait
   Start-Sleep -Seconds 3
   Verify (!(Test-Path "$dir\Maelstrom VTT.exe")) 'cleanup failed'
  }
 }
}
Record '4 wizard upgrade' {
 ClearInstall
 OldInstall
 $env:KRAKEN_NO_UPDATES='1'
 Start-Process $app
 WaitApp '1.3.8' | Out-Null
 $campaign=Tool kraken_campaign_create @{name='Wizard upgrade';ruleset='Worldbuilding'}
 Verify ($campaign.id.Length -gt 0) 'campaign creation'
 StopTestApp
 Start-Process C:\mvtt-in\Maelstrom-VTT-Setup.exe
 Wizard 'upgrade' $default (-1)
 Installed $default
 StopTestApp
 Start-Process $app
 WaitApp '1.3.9' | Out-Null
 Tool kraken_host @{campaignId=$campaign.id;port=47461;password='test'} | Out-Null
 Tool kraken_leave @{} | Out-Null
 Log 'Wizard campaign rehosted'
}
Record '5 loopback feed install' {
 ClearInstall
 OldInstall
 $env:KRAKEN_NO_UPDATES='0'
 $env:KRAKEN_UPDATE_URL='http://127.0.0.1:47917/'
 $job=Start-Job -ScriptBlock {
  $ErrorActionPreference='Stop'
  $server=New-Object Net.HttpListener
  $server.Prefixes.Add('http://127.0.0.1:47917/')
  $server.Start()
  'listening' | Set-Content C:\listening.txt
  while($server.IsListening){
   $x=$server.GetContext()
   $file=$x.Request.Url.AbsolutePath
   Add-Content C:\mvtt-out\feed.log $file
   if($file -in '/latest.yml','/Maelstrom-VTT-Setup.exe'){
    $stream=[IO.File]::OpenRead("C:\mvtt-in$file")
    $x.Response.ContentLength64=$stream.Length
    try{$stream.CopyTo($x.Response.OutputStream)}finally{$stream.Dispose()}
   }else{$x.Response.StatusCode=404}
   $x.Response.Close()
  }
 }
 try{
  for($i=0;$i -lt 30 -and !(Test-Path C:\listening.txt);$i++){Start-Sleep -Seconds 1}
  if(!(Test-Path C:\listening.txt)){Receive-Job $job; throw 'feed failed to start'}
  Start-Process $app
  $status=WaitApp '1.3.8'
  Verify ($status.status -eq 'available' -and $status.version -eq '1.3.9') 'feed discovery'
  $campaign=Tool kraken_campaign_create @{name='Feed upgrade';ruleset='Worldbuilding'}
  Verify ($campaign.id.Length -gt 0) 'campaign creation'
  Tool kraken_updates @{action='download'} | Out-Null
  Verify ((Tool kraken_updates @{action='status'}).status -eq 'ready') 'download not ready'
  Log 'Downloaded candidate via real updater'
  try{Tool kraken_updates @{action='install'} | Out-Null}catch{Log "Quit during install request $_"}
  for($i=0;$i -lt 150;$i++){
    Start-Sleep -Seconds 1
    if((Test-Path $app) -and (Get-Item $app).VersionInfo.ProductVersion -like '1.3.9*'){break}
    foreach($w in [SetupUI]::Windows([IntPtr]::Zero)){
     $btn=[SetupUI]::GetDlgItem($w,1)
     if($btn.ToInt64() -and [SetupUI]::IsWindowEnabled($btn) -and ([SetupUI]::Text($btn) -replace '&','') -match '^(Finish|Next|Install|Close)'){[void][SetupUI]::PostMessage($w,0x0111,1,0)}
    }
  }
  for($i=0;$i -lt 45;$i++){
   Start-Sleep -Seconds 1
   foreach($w in [SetupUI]::Windows([IntPtr]::Zero)){
    $btn=[SetupUI]::GetDlgItem($w,1)
    if($btn.ToInt64() -and ([SetupUI]::Text($btn) -replace '&','') -match '^(Finish|Close)'){[void][SetupUI]::PostMessage($btn,245,0,0)}
   }
   if(Get-Process 'Maelstrom VTT' -ErrorAction SilentlyContinue){break}
  }
  WaitApp '1.3.9' | Out-Null
  Installed $default
  Tool kraken_host @{campaignId=$campaign.id;port=47461;password='test'} | Out-Null
  Tool kraken_leave @{} | Out-Null
  Verify ((Get-Content "$content\marker.txt") -eq 'preserved') 'content lost'
  Log 'Feed campaign rehosted'
 }finally{Remove-Job $job -Force -ErrorAction SilentlyContinue}
}
Log "COMPLETE failures=$failed"
}catch{Log "ABORT line $($_.InvocationInfo.ScriptLineNumber) $_"}finally{'done'|Set-Content "$dst\DONE"}
