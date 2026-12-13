// Native Windows NSIS verification for build/installer.nsh using the real makensis.exe.
// Compiles non-elevated (RequestExecutionLevel user) test installers that !include the
// actual build/installer.nsh macros and executes them against temporary folders and real
// NTFS junctions — never touches Program Files, HKLM, or live user profiles.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

if (process.platform !== "win32") {
  console.log("skip check-nsis-native: Windows only");
  process.exit(0);
}

function findMakensis() {
  const cache = path.join(process.env.LOCALAPPDATA || "", "electron-builder", "Cache", "nsis");
  if (!fs.existsSync(cache)) throw new Error(`No electron-builder NSIS cache at ${cache}`);
  for (const entry of fs.readdirSync(cache, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const direct = path.join(cache, entry.name, "makensis.exe");
    if (fs.existsSync(direct)) return direct;
  }
  throw new Error(`makensis.exe not found under ${cache}`);
}

const makensis = findMakensis();
const repoRoot = path.resolve(import.meta.dirname, "..");
const installerNsh = path.join(repoRoot, "build", "installer.nsh");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-nsis-native-"));

const appExist = path.join(temp, "Maelstrom VTT");
const appSub = path.join(appExist, "Packs");
const appSibling = path.join(temp, "Maelstrom VTT Content");
const nonAscii = path.join(temp, "Maelstrom VTT Content Café");
const juncDirect = path.join(temp, "LinkedPacks");
const freshApp = path.join(temp, "Fresh Install Dir");
const freshContent = path.join(temp, "Fresh Content Café");
const marker = path.join(appSub, "keep-me.txt");

fs.mkdirSync(appSub, { recursive: true });
fs.mkdirSync(appSibling, { recursive: true });
fs.writeFileSync(marker, "must-survive", "utf8");
fs.symlinkSync(appSub, juncDirect, "junction");

function runCheck(name, appPath, contentPath) {
  const nsi = path.join(temp, `${name}.nsi`);
  const exe = path.join(temp, `${name}.exe`);
  const ranFile = path.join(temp, `${name}.ran`);
  const script = [
    "Unicode true",
    "RequestExecutionLevel user",
    "SilentInstall silent",
    `OutFile "${exe}"`,
    `!define PRODUCT_NAME "Maelstrom VTT"`,
    `!define APP_EXECUTABLE_FILENAME "Maelstrom VTT.exe"`,
    `!define APP_ID "vtt.kraken"`,
    `!define UNINSTALL_REGISTRY_KEY "Software\\MaelstromTest\\Uninstall"`,
    `!define INSTALL_REGISTRY_KEY "Software\\MaelstromTest\\Install"`,
    `!define BUILD_UNINSTALLER`,
    `!include "${installerNsh}"`,
    `Section`,
    `  !insertmacro CheckContentLocation "${appPath}" "${contentPath}"`,
    `  FileOpen $0 "${ranFile}" w`,
    `  FileWrite $0 "PASSED"`,
    `  FileClose $0`,
    `SectionEnd`,
  ].join("\r\n");
  fs.writeFileSync(nsi, `\uFEFF${script}`, "utf8");
  execFileSync(makensis, ["/V2", nsi], { stdio: "pipe" });
  let aborted = false;
  try {
    execFileSync(exe, ["/S"], { stdio: "pipe" });
  } catch {
    aborted = true;
  }
  const passedThrough = fs.existsSync(ranFile);
  return { aborted, passedThrough };
}

function runUtf8RoundTrip() {
  const nsi = path.join(temp, "utf8.nsi");
  const exe = path.join(temp, "utf8.exe");
  const dataFile = path.join(temp, "data-folder.txt");
  const bomFile = path.join(temp, "data-folder-bom.txt");
  const outFromPlain = path.join(temp, "out-plain.txt");
  const outFromBom = path.join(temp, "out-bom.txt");
  fs.writeFileSync(bomFile, `\uFEFF${nonAscii}\r\n`, "utf8");
  const script = [
    "Unicode true",
    "RequestExecutionLevel user",
    "SilentInstall silent",
    `OutFile "${exe}"`,
    `!define PRODUCT_NAME "Maelstrom VTT"`,
    `!define APP_EXECUTABLE_FILENAME "Maelstrom VTT.exe"`,
    `!define APP_ID "vtt.kraken"`,
    `!define UNINSTALL_REGISTRY_KEY "Software\\MaelstromTest\\Uninstall"`,
    `!define INSTALL_REGISTRY_KEY "Software\\MaelstromTest\\Install"`,
    `!define BUILD_UNINSTALLER`,
    `!include "${installerNsh}"`,
    `Section`,
    `  !insertmacro WriteUtf8File "${dataFile}" "${nonAscii}$\\r$\\n"`,
    `  !insertmacro ReadUtf8FirstLine "${dataFile}" $R5`,
    `  !insertmacro WriteUtf8File "${outFromPlain}" "$R5"`,
    `  !insertmacro ReadUtf8FirstLine "${bomFile}" $R5`,
    `  !insertmacro WriteUtf8File "${outFromBom}" "$R5"`,
    `SectionEnd`,
  ].join("\r\n");
  fs.writeFileSync(nsi, `\uFEFF${script}`, "utf8");
  execFileSync(makensis, ["/V2", nsi], { stdio: "pipe" });
  execFileSync(exe, ["/S"], { stdio: "pipe" });
  assert.equal(fs.readFileSync(dataFile, "utf8").trim(), nonAscii, "NSIS WriteUtf8File corrupted non-ASCII path");
  assert.equal(fs.readFileSync(outFromPlain, "utf8"), nonAscii, "NSIS ReadUtf8FirstLine corrupted non-ASCII path");
  assert.equal(fs.readFileSync(outFromBom, "utf8"), nonAscii, "NSIS ReadUtf8FirstLine failed on UTF-8 BOM");
}

function runLegacyAbortCheck() {
  const failBat = path.join(temp, "fail-uninstaller.cmd");
  fs.writeFileSync(failBat, "@exit /b 5\r\n", "utf8");
  const nsi = path.join(temp, "legacy-abort.nsi");
  const exe = path.join(temp, "legacy-abort.exe");
  const afterFile = path.join(temp, "after-legacy.txt");
  const script = [
    "Unicode true",
    "RequestExecutionLevel user",
    "SilentInstall silent",
    `OutFile "${exe}"`,
    `!include "LogicLib.nsh"`,
    `Section`,
    `  ClearErrors`,
    `  ExecWait '"cmd.exe" /c "${failBat}"' $0`,
    `  \${if} \${Errors}`,
    `  \${orIf} $0 != 0`,
    `    Abort`,
    `  \${endif}`,
    `  FileOpen $1 "${afterFile}" w`,
    `  FileWrite $1 "SHOULD_NOT_RUN"`,
    `  FileClose $1`,
    `SectionEnd`,
  ].join("\r\n");
  fs.writeFileSync(nsi, `\uFEFF${script}`, "utf8");
  execFileSync(makensis, ["/V2", nsi], { stdio: "pipe" });
  let aborted = false;
  try {
    execFileSync(exe, ["/S"], { stdio: "pipe" });
  } catch {
    aborted = true;
  }
  assert(aborted && !fs.existsSync(afterFile), "Failing legacy uninstaller did not abort before install");
}

try {
  const shouldAllow = [
    ["clean-neither-exists", freshApp, freshContent],
    ["app-exists-content-fresh-outside", appExist, freshContent],
    ["app-exists-sibling-prefix", appExist, appSibling],
    ["app-exists-non-ascii-outside", appExist, nonAscii],
  ];
  for (const [name, appPath, contentPath] of shouldAllow) {
    const res = runCheck(name, appPath, contentPath);
    assert(!res.aborted && res.passedThrough, `Expected ALLOW for ${name}, got ${JSON.stringify(res)}`);
    console.log(`PASS NSIS allow: ${name}`);
  }

  const shouldBlock = [
    ["exact-install-dir", appExist, appExist],
    ["existing-subdir", appExist, appSub],
    ["future-subdir-not-created", appExist, path.join(appExist, "FuturePacks")],
    ["mixed-case-subdir", appExist, appSub.toUpperCase()],
    ["trailing-slashes", `${appExist}\\\\`, `${appSub}\\\\`],
    ["dotdot-traversal", appExist, path.join(appExist, "Data", "..", "Art")],
    ["real-ntfs-junction", appExist, juncDirect],
    ["future-subdir-under-junction", appExist, path.join(juncDirect, "NewPacks")],
  ];
  for (const [name, appPath, contentPath] of shouldBlock) {
    const res = runCheck(name, appPath, contentPath);
    assert(res.aborted && !res.passedThrough, `Expected BLOCK for ${name}, got ${JSON.stringify(res)}`);
    assert.equal(fs.readFileSync(marker, "utf8"), "must-survive", `Marker lost on ${name}`);
    console.log(`PASS NSIS block: ${name}`);
  }

  runUtf8RoundTrip();
  console.log("PASS NSIS UTF-8 write/read/BOM round-trip (non-ASCII Café)");

  runLegacyAbortCheck();
  console.log("PASS NSIS failing legacy uninstaller aborts before file writes");

  console.log("ALL 14 NATIVE WINDOWS NSIS TRIALS PASSED");
} finally {
  try { fs.rmdirSync(juncDirect); } catch {}
  fs.rmSync(temp, { recursive: true, force: true });
}
