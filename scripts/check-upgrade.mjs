// Exercise the app's folder and updater code without touching the host profile,
// contacting a release feed or starting a Windows installer.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-upgrade-"));
const install = path.join(temp, "Maelstrom VTT");
const profile = path.join(temp, "profile");
const env = { KRAKEN_USER_DATA: profile };

function packaged(file, modules = {}) {
  const module = { exports: {} };
  const code = fs.readFileSync(new URL("../electron/" + file, import.meta.url), "utf8");
  vm.runInNewContext(code, {
    module, process: { env, platform: process.platform }, setImmediate,
    __dirname: path.join(install, "resources", "app.asar", "electron"),
    require: name => modules[name] ?? require(name),
  }, { filename: file });
  return module.exports;
}

function checkFolders() {
  const home = path.join(temp, "home");
  fs.mkdirSync(install);
  const folders = (filesystem = fs) => packaged("kfolders.cjs", { fs: filesystem, os: { homedir: () => home } });
  const fallback = path.join(home, "Documents", "Maelstrom VTT");
  const legacy = path.join(home, "Documents", "Kraken VTT");
  assert.equal(folders().root(), fallback);
  fs.mkdirSync(legacy, { recursive: true });
  assert.equal(folders().root(), legacy);
  const chosen = path.join(temp, "Maelstrom VTT Content", "Café");
  const api = folders();
  api.setRoot(chosen);
  assert.equal(folders().root(), chosen);
  const before = fs.readFileSync(api.configFile());
  const child = path.join(install, "Packs");
  fs.mkdirSync(child);
  const unsafe = [install, child, path.join(install, "Data", "..", "Art")];
  if (process.platform === "win32") unsafe.push(install.toUpperCase());
  for (const bad of unsafe) {
    assert.throws(() => api.setRoot(bad), /installation folder/);
    assert.deepEqual(fs.readFileSync(api.configFile()), before);
  }
  // Simulate junction resolution without requiring permission to create links.
  const alias = path.join(temp, "linked-folder");
  fs.mkdirSync(alias);
  const linked = folders({ ...fs, realpathSync: {
    native: dir => fs.realpathSync.native(dir === alias ? child : dir),
  } });
  assert.throws(() => linked.setRoot(alias), /installation folder/);
  assert.deepEqual(fs.readFileSync(api.configFile()), before);
  fs.writeFileSync(api.configFile(), "\uFEFF" + chosen + "\r\n");
  assert.equal(folders().root(), chosen);
  console.log("Upgrade folders passed: default, legacy, explicit, sibling, nested, simulated alias, restart");
}

async function checkUpdater() {
  let checks = 0, downloads = 0, installs = 0, hosted = false;
  const updater = Object.assign(new EventEmitter(), {
    async checkForUpdates() { checks++; },
    async downloadUpdate() { downloads++; },
    quitAndInstall() { installs++; },
  });
  const actions = new Map();
  const { startUpdater } = packaged("updater.cjs", {
    electron: { app: { isPackaged: true, getVersion: () => "1.3.8" }, ipcMain: { handle: (key, fn) => actions.set(key, fn) } },
    "electron-updater": { autoUpdater: updater },
  });
  const control = startUpdater({ hosting: async () => hosted });
  assert.equal(checks, 1);
  assert.equal(updater.autoDownload, false);
  assert.equal(updater.autoInstallOnAppQuit, false);
  const download = actions.get("updater-download");
  const installUpdate = actions.get("updater-install");
  await assert.rejects(installUpdate(), /not downloaded/);
  updater.emit("update-available", { version: "9.9.9" });
  assert.equal(downloads, 0);
  hosted = true;
  await assert.rejects(download(), /campaign is hosted/);
  assert.equal(downloads, 0);
  hosted = false;
  await download();
  updater.emit("error", new Error("Interrupted transfer"));
  assert.equal(control.state().status, "available");
  await download();
  assert.equal(downloads, 2);
  updater.emit("update-downloaded", { version: "9.9.9" });
  hosted = true;
  await assert.rejects(installUpdate(), /campaign is hosted/);
  assert.equal(installs, 0);
  hosted = false;
  await installUpdate();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(installs, 1);
  assert.equal(checks, 1);
  console.log("Updater policy passed: manual download, retry, hosting guards, explicit restart");
}

try {
  await checkUpdater();
  checkFolders();
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
