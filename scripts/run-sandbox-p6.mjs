// Priority 6 live Windows Sandbox acceptance runner.
// Mounts released 1.3.8 setup + candidate setup read-only into a disposable Windows 11
// Sandbox (WindowsSandbox.exe), executes all live NSIS install / custom non-ASCII path /
// shortcuts & registry / app launch / keep-data uninstall / 1.3.8->candidate in-place
// upgrade / real installer-time path & NTFS junction abort checks, and collects results.
//
// Usage:
//   node scripts/run-sandbox-p6.mjs
//   node scripts/run-sandbox-p6.mjs --prepare-only   (writes .wsb & staging folder without launching)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const oldSetup = path.join(repoRoot, "release", "Maelstrom-VTT-Setup.exe");
const newSetup = path.join(repoRoot, "release", "candidate-p6", "Maelstrom-VTT-Setup.exe");
const candidateAsar = path.join(repoRoot, "release", "candidate-p6", "win-unpacked", "resources", "app.asar");
const prepareOnly = process.argv.includes("--prepare-only");

assert(fs.existsSync(oldSetup), `Missing released 1.3.8 setup: ${oldSetup}`);
assert(fs.existsSync(newSetup), `Missing candidate setup: ${newSetup}`);
assert(fs.existsSync(candidateAsar), `Missing candidate app.asar: ${candidateAsar}`);

const candidateAsarSha256 = crypto.createHash("sha256").update(fs.readFileSync(candidateAsar)).digest("hex");
const sandboxExe = path.join(process.env.WINDIR || "C:\\Windows", "System32", "WindowsSandbox.exe");

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-wsb-p6-"));
const inDir = path.join(workDir, "in");
const outDir = path.join(workDir, "out");
fs.mkdirSync(inDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

// Link or copy the two installers into the read-only mounted input folder
fs.copyFileSync(oldSetup, path.join(inDir, "old-setup.exe"));
fs.copyFileSync(newSetup, path.join(inDir, "new-setup.exe"));

const psScript = `\uFEFF$ErrorActionPreference = "Stop"
$Log = "C:\\mvtt-out\\sandbox-log.txt"
$ResultPath = "C:\\mvtt-out\\sandbox-result.json"
$DonePath = "C:\\mvtt-out\\DONE"
$ExpectedAsarSha = "${candidateAsarSha256}"

function Log($msg) {
  $line = "$(Get-Date -Format 'HH:mm:ss') $msg"
  Add-Content -Path $Log -Value $line -Encoding UTF8
  Write-Host $line
}

function Sha256($p) {
  (Get-FileHash -Path $p -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Assert-True($cond, $msg) {
  if (-not $cond) { throw "ASSERTION FAILED: $msg" }
}

function Get-MvttUninstallKeys() {
  ,@(Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*", "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*" -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -match "Maelstrom VTT" })
}

function Get-DesktopShortcuts() {
  ,@(Get-ChildItem "$env:PUBLIC\\Desktop", "$env:USERPROFILE\\Desktop" -Filter "*Maelstrom*.lnk" -ErrorAction SilentlyContinue)
}

function Get-StartMenuShortcuts() {
  ,@(Get-ChildItem "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs", "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs" -Recurse -Filter "*Maelstrom*.lnk" -ErrorAction SilentlyContinue)
}

function Test-AppLaunches($exePath, $label) {
  Log "Launching installed app ($label): $exePath"
  $p = Start-Process -FilePath $exePath -PassThru
  Start-Sleep -Seconds 8
  $alive = -not $p.HasExited
  if ($alive) {
    # Verify renderer child process also spawned (normal sandbox + Chromium multi-process)
    $procs = @(Get-Process -Name "Maelstrom VTT" -ErrorAction SilentlyContinue)
    Log "  Running processes for '$label': $($procs.Count)"
    Assert-True ($procs.Count -ge 2) "Expected >=2 Maelstrom VTT processes (main+renderer/gpu), got $($procs.Count)"
    $procs | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
  } else {
    throw "App exited early during launch ($label) with exit code $($p.ExitCode)"
  }
}

function Write-Utf8NoBom($filePath, $text) {
  $parent = Split-Path -Parent $filePath
  if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
  [System.IO.File]::WriteAllText($filePath, $text, (New-Object System.Text.UTF8Encoding($false)))
}

$results = [ordered]@{
  startedAt = (Get-Date).ToString("o")
  os = [Environment]::OSVersion.VersionString
  trials = [ordered]@{}
  passed = $false
  error = $null
}

try {
  Log "=== Maelstrom VTT Priority 6 Windows Sandbox Suite ==="
  Log "OS: $($results.os)"
  Assert-True ($env:USERNAME -eq "WDAGUtilityAccount" -and $PSScriptRoot -eq "C:\\mvtt-in") "Run only inside Windows Sandbox"
  $user = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
  Assert-True ($user.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) "Guest session must be elevated"

  # -----------------------------------------------------------------------
  # TRIAL 1A: Clean default install + shortcuts/registry + launch & restart
  # -----------------------------------------------------------------------
  Log "--- Trial 1A: Clean default install ---"
  $p = Start-Process -FilePath "C:\\mvtt-in\\new-setup.exe" -ArgumentList "/S" -Wait -PassThru
  Assert-True ($p.ExitCode -eq 0) "Clean install exited with $($p.ExitCode)"
  $defDir = "C:\\Program Files\\Maelstrom VTT"
  $defExe = "$defDir\\Maelstrom VTT.exe"
  $defAsar = "$defDir\\resources\\app.asar"
  $defUninst = "$defDir\\Uninstall Maelstrom VTT.exe"
  Assert-True (Test-Path $defExe) "Missing $defExe"
  Assert-True (Test-Path $defAsar) "Missing $defAsar"
  Assert-True (Test-Path $defUninst) "Missing $defUninst"
  Assert-True ((Sha256 $defAsar) -eq $ExpectedAsarSha) "Installed app.asar SHA-256 mismatch"
  $desk = Get-DesktopShortcuts
  $start = Get-StartMenuShortcuts
  $reg = Get-MvttUninstallKeys
  Log "  Shortcuts: desktop=$($desk.Count), start=$($start.Count), uninstallReg=$($reg.Count)"
  Assert-True ($desk.Count -eq 1) "Expected 1 desktop shortcut, got $($desk.Count)"
  Assert-True ($start.Count -eq 1) "Expected 1 Start Menu shortcut, got $($start.Count)"
  Assert-True ($reg.Count -eq 1) "Expected 1 uninstall registry entry, got $($reg.Count)"

  Test-AppLaunches $defExe "clean-first-launch"
  Test-AppLaunches $defExe "clean-second-launch-restart"
  $results.trials["1a_clean_install"] = "PASS (desktop=1, start=1, reg=1, asar SHA-256 verified, 2 clean launches)"
  Log "PASS Trial 1A"

  # -----------------------------------------------------------------------
  # TRIAL 1B: Keep-data uninstall preserves profile & content, scrubs shortcuts/reg
  # -----------------------------------------------------------------------
  Log "--- Trial 1B: Keep-data uninstall ---"
  $profileDir = "$env:APPDATA\\kraken-vtt"
  $docsDir = "$env:USERPROFILE\\Documents\\Maelstrom VTT\\Packs"
  Write-Utf8NoBom "$profileDir\\p6-profile-marker.txt" "profile-must-survive"
  Write-Utf8NoBom "$docsDir\\p6-content-marker.txt" "content-must-survive"

  $p = Start-Process -FilePath $defUninst -ArgumentList "/S /KEEP_APP_DATA" -Wait -PassThru
  Assert-True ($p.ExitCode -eq 0) "Uninstall exited with $($p.ExitCode)"
  Start-Sleep -Seconds 3
  Assert-True (-not (Test-Path $defExe)) "Maelstrom VTT.exe still exists after uninstall"
  Assert-True ((Get-DesktopShortcuts).Count -eq 0) "Desktop shortcut left behind after uninstall"
  Assert-True ((Get-StartMenuShortcuts).Count -eq 0) "Start Menu shortcut left behind after uninstall"
  Assert-True ((Get-MvttUninstallKeys).Count -eq 0) "Uninstall registry key left behind"
  Assert-True ((Get-Content "$profileDir\\p6-profile-marker.txt" -Raw) -eq "profile-must-survive") "Profile marker lost on keep-data uninstall"
  Assert-True ((Get-Content "$docsDir\\p6-content-marker.txt" -Raw) -eq "content-must-survive") "Content marker lost on keep-data uninstall"
  $results.trials["1b_keep_data_uninstall"] = "PASS (exe/shortcuts/reg scrubbed; profile & Documents content survived)"
  Log "PASS Trial 1B"

  # -----------------------------------------------------------------------
  # TRIAL 1C: Custom install path with spaces + non-ASCII (Café)
  # -----------------------------------------------------------------------
  Log "--- Trial 1C: Custom spaces + non-ASCII install path ---"
  $customDir = "C:\\Maelstrom Test Caf\u00e9\\App Dir"
  $p = Start-Process -FilePath "C:\\mvtt-in\\new-setup.exe" -ArgumentList "/S /D=$customDir" -Wait -PassThru
  Assert-True ($p.ExitCode -eq 0) "Custom non-ASCII install exited with $($p.ExitCode)"
  Assert-True (Test-Path "$customDir\\Maelstrom VTT.exe") "Missing exe in custom non-ASCII path"
  Test-AppLaunches "$customDir\\Maelstrom VTT.exe" "custom-non-ascii-launch"
  $p = Start-Process -FilePath "$customDir\\Uninstall Maelstrom VTT.exe" -ArgumentList "/S /KEEP_APP_DATA" -Wait -PassThru
  Assert-True ($p.ExitCode -eq 0) "Custom non-ASCII uninstall exited with $($p.ExitCode)"
  Start-Sleep -Seconds 3
  Assert-True (-not (Test-Path "$customDir\\Maelstrom VTT.exe")) "Custom exe survived uninstall"
  $results.trials["1c_custom_non_ascii_path"] = "PASS (installed, launched, and uninstalled cleanly at $customDir)"
  Log "PASS Trial 1C"

  # -----------------------------------------------------------------------
  # TRIAL 2: Populated 1.3.8 install -> In-place Upgrade to Candidate
  # -----------------------------------------------------------------------
  Log "--- Trial 2: Populated 1.3.8 -> Candidate in-place upgrade ---"
  $p = Start-Process -FilePath "C:\\mvtt-in\\old-setup.exe" -ArgumentList "/S" -Wait -PassThru
  Assert-True ($p.ExitCode -eq 0) "Old 1.3.8 install exited with $($p.ExitCode)"
  $oldAsarSha = Sha256 $defAsar
  Assert-True ($oldAsarSha -ne $ExpectedAsarSha) "Old 1.3.8 app.asar unexpectedly matched candidate"
  $customContent = "C:\\MVTT Content Caf\u00e9"
  Write-Utf8NoBom "$customContent\\Packs\\custom-pack-marker.txt" "my-custom-pack"
  Write-Utf8NoBom "$profileDir\\data-folder.txt" "$customContent\`n"
  Write-Utf8NoBom "$profileDir\\campaigns\\p6-camp-marker.json" '{"ok":true}'

  # Upgrade in place via candidate setup
  $p = Start-Process -FilePath "C:\\mvtt-in\\new-setup.exe" -ArgumentList "/S" -Wait -PassThru
  Assert-True ($p.ExitCode -eq 0) "Upgrade setup exited with $($p.ExitCode)"
  Assert-True ((Sha256 $defAsar) -eq $ExpectedAsarSha) "Upgraded app.asar did not update to candidate"
  Assert-True ((Get-DesktopShortcuts).Count -eq 1) "Duplicate desktop shortcuts after upgrade"
  Assert-True ((Get-StartMenuShortcuts).Count -eq 1) "Duplicate Start Menu shortcuts after upgrade"
  Assert-True ((Get-MvttUninstallKeys).Count -eq 1) "Duplicate uninstall registry entries after upgrade"
  Assert-True ((Get-Content "$profileDir\\data-folder.txt" -Encoding UTF8 -Raw).Trim() -eq $customContent) "data-folder.txt changed during upgrade"
  Assert-True ((Get-Content "$customContent\\Packs\\custom-pack-marker.txt" -Raw) -eq "my-custom-pack") "Custom pack lost during upgrade"
  Assert-True ((Get-Content "$profileDir\\campaigns\\p6-camp-marker.json" -Raw) -eq '{"ok":true}') "Campaign marker lost during upgrade"
  Test-AppLaunches $defExe "upgraded-launch"
  $results.trials["2_inplace_upgrade"] = "PASS (1.3.8 -> candidate updated asar, 1/1/1 shortcuts/reg, non-ASCII content & campaign preserved, app launches)"
  Log "PASS Trial 2"

  # -----------------------------------------------------------------------
  # TRIAL 3: Live installer-time path & NTFS junction protection
  # -----------------------------------------------------------------------
  Log "--- Trial 3: Live installer-time path & NTFS junction protection ---"
  $dangerDir = "$defDir\\UserPacksInside"
  $dangerMarker = "$dangerDir\\do-not-wipe.txt"
  Write-Utf8NoBom $dangerMarker "protected-content"

  # 3a) Direct subfolder inside $INSTDIR
  Write-Utf8NoBom "$profileDir\\data-folder.txt" "$dangerDir\`n"
  $p = Start-Process -FilePath "C:\\mvtt-in\\new-setup.exe" -ArgumentList "/S" -Wait -PassThru
  Log "  Unsafe subdir upgrade exit code: $($p.ExitCode)"
  Assert-True ($p.ExitCode -ne 0) "Expected non-zero abort when content folder is inside install dir"
  Assert-True ((Get-Content $dangerMarker -Raw) -eq "protected-content") "Danger marker wiped despite unsafe subdir!"

  # 3b) Real NTFS junction pointing into $INSTDIR
  $junc = "C:\\SandboxLinkedPacks"
  New-Item -ItemType Junction -Path $junc -Target $dangerDir -ErrorAction Stop | Out-Null
  Assert-True ((Get-Content "$junc\\do-not-wipe.txt" -Raw) -eq "protected-content") "Junction did not resolve to test content"
  Write-Utf8NoBom "$profileDir\\data-folder.txt" "$junc\`n"
  $p = Start-Process -FilePath "C:\\mvtt-in\\new-setup.exe" -ArgumentList "/S" -Wait -PassThru
  Log "  Unsafe NTFS junction upgrade exit code: $($p.ExitCode)"
  Assert-True ($p.ExitCode -ne 0) "Expected non-zero abort when content folder is an NTFS junction into install dir"
  Assert-True ((Get-Content $dangerMarker -Raw) -eq "protected-content") "Danger marker wiped despite NTFS junction!"

  # 3c) Unsafe uninstall also aborts while junction points inside $INSTDIR
  # Run a copy with _?= so the exit code comes from NSIS itself, not its self-copy launcher.
  $probe = Join-Path $env:TEMP "p6-uninstall.exe"
  Copy-Item -LiteralPath $defUninst -Destination $probe
  $p = Start-Process -FilePath $probe -ArgumentList "/S /KEEP_APP_DATA _?=$defDir" -Wait -PassThru
  Log "  Unsafe NTFS junction uninstall exit code: $($p.ExitCode)"
  Assert-True ($p.ExitCode -ne 0) "Expected non-zero abort on unsafe uninstall"
  Assert-True ((Get-Content $dangerMarker -Raw) -eq "protected-content") "Danger marker wiped on unsafe uninstall!"

  # Restore safe folder and clean up
  Write-Utf8NoBom "$profileDir\\data-folder.txt" "$customContent\`n"
  [System.IO.Directory]::Delete($junc, $false)
  $p = Start-Process -FilePath $defUninst -ArgumentList "/S /KEEP_APP_DATA" -Wait -PassThru
  Assert-True ($p.ExitCode -eq 0) "Safe uninstall after fixing data-folder.txt exited with $($p.ExitCode)"
  Assert-True (-not (Test-Path $defExe)) "Safe uninstall did not remove app"
  $results.trials["3_live_path_and_junction_protection"] = "PASS (unsafe subdir upgrade, NTFS junction upgrade, and NTFS junction uninstall all aborted; marker survived every time)"
  Log "PASS Trial 3"

  $results.passed = $true
  Log "=== ALL WINDOWS SANDBOX PRIORITY 6 TRIALS PASSED ==="
} catch {
  $results.error = $_.Exception.Message
  Log "FAILED at line $($_.InvocationInfo.ScriptLineNumber): $($_.Exception.Message)"
} finally {
  $results.finishedAt = (Get-Date).ToString("o")
  $results | ConvertTo-Json -Depth 6 | Set-Content -Path $ResultPath -Encoding UTF8
  Set-Content -Path $DonePath -Value "DONE" -Encoding UTF8
}
`;

fs.writeFileSync(path.join(inDir, "sandbox-trials.ps1"), psScript, "utf8");

const wsb = `<Configuration>
  <VGpu>Enable</VGpu>
  <Networking>Disable</Networking>
  <MappedFolders>
    <MappedFolder>
      <HostFolder>${inDir}</HostFolder>
      <SandboxFolder>C:\\mvtt-in</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
    <MappedFolder>
      <HostFolder>${outDir}</HostFolder>
      <SandboxFolder>C:\\mvtt-out</SandboxFolder>
      <ReadOnly>false</ReadOnly>
    </MappedFolder>
  </MappedFolders>
  <LogonCommand>
    <Command>powershell.exe -ExecutionPolicy Bypass -NoProfile -File C:\\mvtt-in\\sandbox-trials.ps1</Command>
  </LogonCommand>
</Configuration>
`;

const wsbPath = path.join(workDir, "mvtt-p6.wsb");
fs.writeFileSync(wsbPath, wsb, "utf8");
console.log("Prepared Windows Sandbox Priority 6 suite:");
console.log("  WSB:", wsbPath);
console.log("  OUT:", outDir);

if (prepareOnly) process.exit(0);

if (!fs.existsSync(sandboxExe)) {
  console.error(`WindowsSandbox.exe not found at ${sandboxExe}. Enable Windows Sandbox and reboot first.`);
  process.exit(2);
}

console.log("Launching Windows Sandbox...");
const child = spawn(sandboxExe, [wsbPath], { stdio: "ignore", detached: true });
child.unref();

const donePath = path.join(outDir, "DONE");
const logPath = path.join(outDir, "sandbox-log.txt");
const resultPath = path.join(outDir, "sandbox-result.json");
let printedBytes = 0;
const deadline = Date.now() + 10 * 60 * 1000;

while (Date.now() < deadline) {
  if (fs.existsSync(logPath)) {
    const buf = fs.readFileSync(logPath);
    if (buf.length > printedBytes) {
      process.stdout.write(buf.subarray(printedBytes).toString("utf8"));
      printedBytes = buf.length;
    }
  }
  if (fs.existsSync(donePath)) break;
  await new Promise((r) => setTimeout(r, 1500));
}

if (!fs.existsSync(resultPath)) {
  throw new Error(`Timed out waiting for Windows Sandbox results in ${outDir}`);
}
const result = JSON.parse(fs.readFileSync(resultPath, "utf8").replace(/^\uFEFF/, ""));
console.log("\n=== SANDBOX RESULT ===");
console.log(JSON.stringify(result, null, 2));
if (!result.passed) process.exit(1);
console.log("PASS Windows Sandbox Priority 6 acceptance suite!");
