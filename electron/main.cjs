for (const stream of [process.stdout, process.stderr]) stream?.on?.("error", () => {});
const { app, BrowserWindow, Menu, ipcMain, clipboard, dialog, shell, safeStorage, utilityProcess } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const assistantModule = require("./assistant.cjs");

// The window's process: it draws the GM's window and forwards everything else
// to the backend (backend.cjs: the table server, campaigns, libraries, books,
// the agent bridge, the assistant), which runs in a process of its own so
// nothing it does can freeze this one, and so the window.

// The development copy (Kraken VTT.bat) and the installed app keep their
// campaigns and assets in one place, whichever is opened.
// (Tests and demos pass a throwaway folder of their own: theirs is kept.)
if (!app.commandLine.hasSwitch("user-data-dir")) app.setPath("userData", path.join(app.getPath("appData"), "kraken-vtt"));

if (process.env.KRAKEN_E2E === "1" || process.env.KRAKEN_SMOKE === "1") {
  app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "kraken-vtt-")));
  // Test runs are silent (no test sounds or dice on the GM's speakers).
  app.commandLine.appendSwitch("mute-audio");
  // Test runs host on this computer only, out of the firewall's way.
  if (!process.env.KRAKEN_BIND) process.env.KRAKEN_BIND = "127.0.0.1";
  // Test runs get their own agent bridge, so a running copy of the app keeps its own.
  if (!process.env.KRAKEN_AGENT_FILE) process.env.KRAKEN_AGENT_FILE = path.join(app.getPath("userData"), "agent.json");
  if (!process.env.KRAKEN_AGENT_PORT) process.env.KRAKEN_AGENT_PORT = "0";
}
process.env.KRAKEN_USER_DATA = app.getPath("userData");

Menu.setApplicationMenu(null);

// What goes wrong in this process and in the window's page is kept in <userData>/logs/window.log (Settings > Open logs).
const windowLog = require("./logFile.cjs").createLog(path.join(app.getPath("userData"), "logs"), "window");
windowLog.capture();

// The backend's requests for the desktop's shell: a deleted campaign's folders to the recycle bin
// (never gone for good, and only inside Kraken's own data folder), a folder opened.
async function shellOp({ action, paths, path: target }) {
  // Kraken's data folder, or a campaign's own maps folder (Documents/Kraken VTT/Campaigns/<name>).
  const inside = (file) => {
    const resolved = path.resolve(String(file ?? ""));
    const bases = [path.resolve(app.getPath("userData")), path.resolve(require("./kfolders.cjs").root(), "Campaigns")];
    return bases.some((base) => resolved.startsWith(base + path.sep));
  };
  if (action === "trash") {
    const list = (Array.isArray(paths) ? paths : []).map(String);
    if (!list.every(inside)) throw new Error("Only Maelstrom's own folders go to the recycle bin.");
    for (const file of list) if (fs.existsSync(file)) await shell.trashItem(file);
    return { trashed: list.length };
  }
  if (action === "open") {
    if (process.env.KRAKEN_NO_OPEN === "1") return { opened: String(target), shown: false };
    const failed = await shell.openPath(String(target ?? ""));
    if (failed) throw new Error(failed);
    return { opened: String(target) };
  }
  throw new Error(`No such shell request: ${action}`);
}

// --- The backend ------------------------------------------------------------------
let backend = null;
let backendReady = null;
let quitting = false;
let called = 0;
const waiting = new Map();

function startBackend() {
  const child = utilityProcess.fork(path.join(__dirname, "backend.cjs"), [], {
    serviceName: "Kraken backend",
    stdio: "inherit",
    env: { ...process.env, KRAKEN_USER_DATA: app.getPath("userData"), KRAKEN_VERSION: app.getVersion() },
  });
  backend = child;
  backendReady = new Promise((resolve) => {
    const onReady = (message) => {
      if (message?.type !== "ready") return;
      child.off("message", onReady);
      resolve();
    };
    child.on("message", onReady);
  });
  child.on("message", (message) => onBackend(child, message));
  child.on("exit", (code) => {
    for (const [, wait] of waiting) wait.reject(new Error("The backend stopped."));
    waiting.clear();
    if (backend !== child || quitting) return;
    // It should never stop: if it does, start it again (the table must be hosted again).
    console.error(`the backend stopped (${code}); starting it again`);
    startBackend();
    backendReady.then(sendTypedKey);
  });
}

async function call(name, ...args) {
  await backendReady;
  const id = ++called;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    backend.postMessage({ type: "call", id, name, args });
  });
}

// The backend asks for what only this process can do: the window (a command
// for it, a screenshot, its text, a script), answered back.
async function onBackend(child, message) {
  if (!message || typeof message !== "object") return;
  if (message.type === "result") {
    const wait = waiting.get(message.id);
    if (!wait) return;
    waiting.delete(message.id);
    if (message.ok) wait.resolve(message.value);
    else wait.reject(new Error(message.error));
    return;
  }
  if (message.type === "event") {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(message.channel, message.payload);
    return;
  }
  if (message.type !== "ask") return;
  const answer = (ok, value) => child.postMessage({ type: "answer", id: message.id, ok, ...(ok ? { value } : { error: value }) });
  try {
    if (message.op === "ui") answer(true, await askWindow(message.payload, message.timeout));
    else if (message.op === "window") answer(true, await windowOp(message.payload));
    else if (message.op === "updater") answer(true, await updaterOp(message.payload));
    else if (message.op === "studio") answer(true, await studioOp(message.payload));
    else if (message.op === "shell") answer(true, await shellOp(message.payload ?? {}));
    else if (message.op === "pick") answer(true, await pickOp(message.payload ?? {}));
    else answer(false, `No such request: ${message.op}`);
  } catch (error) {
    answer(false, error instanceof Error ? error.message : String(error));
  }
}

// Windows of their own (the table's pop-outs), by name: one minimized comes back
// when the table asks for it (its sidebar button, opening it again).
const popOutWindows = new Map();
// The UI scale (Settings, /scaleui): every window's zoom, as the browser's own, so the map's pointer maths stays true.
let uiScale = 1;
ipcMain.on("ui-scale", (_event, factor) => {
  const value = Number(factor);
  if (!(value >= 0.5 && value <= 2)) return;
  uiScale = value;
  for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.setZoomFactor(uiScale);
});
ipcMain.handle("popout-show", (_event, name) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed()) return false;
  if (child.isMinimized()) child.restore();
  child.show();
  child.focus();
  return true;
});
// Full screen and back (F11 when its quick slot is empty, as a browser's): the window the page is in.
ipcMain.handle("full-screen", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return false;
  win.setFullScreen(!win.isFullScreen());
  return win.isFullScreen();
});
// A full-screen window has no title bar: F11 always takes it out of full screen, whatever the F11 quick slot holds,
// so no window (the GM's, a pop-out or a test's) is ever stuck full screen.
app.on("browser-window-created", (_event, win) => {
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || input.key !== "F11" || input.control || input.alt || input.meta || input.shift || !win.isFullScreen()) return;
    event.preventDefault();
    win.setFullScreen(false);
  });
});
// Whether a window of its own is minimized (its sidebar button brings it back rather than closing it).
ipcMain.handle("popout-minimized", (_event, name) => {
  const child = popOutWindows.get(String(name ?? ""));
  return Boolean(child && !child.isDestroyed() && child.isMinimized());
});
// Keep a popped-out OS window floating above all others (Always on top).
ipcMain.handle("popout-ontop", (_event, name, on) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed()) return false;
  child.setAlwaysOnTop(Boolean(on), "floating");
  return true;
});
// Pin a popped-out OS window to its position so it cannot be accidentally moved or resized.
ipcMain.handle("popout-pin", (_event, name, on) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed()) return false;
  const pinned = Boolean(on);
  child.setMovable(!pinned);
  child.setResizable(!pinned);
  return true;
});
// Frameless pop-out window controls (Minimize / Maximize-Restore / Close) on Maelstrom's unified gold bar.
ipcMain.handle("popout-minimize", (_event, name) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed()) return false;
  child.minimize();
  return true;
});
ipcMain.handle("popout-maximize", (_event, name) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed()) return false;
  if (child.isMaximized()) child.unmaximize();
  else child.maximize();
  return child.isMaximized();
});
ipcMain.handle("popout-close", (_event, name) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed()) return false;
  child.close();
  return true;
});
// True unzoomed OS position and content size of a pop-out window (immune to UI scale / zoomFactor).
ipcMain.handle("popout-bounds", (_event, name) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed() || child.isMinimized() || child.isMaximized()) return null;
  const [sx, sy] = child.getPosition();
  const [w, h] = child.getContentSize();
  return { sx, sy, w, h };
});
// Smooth, zoom/DPI-immune corner & edge resizing for frameless pop-out windows.
ipcMain.handle("popout-resize-start", (_event, name) => {
  const child = popOutWindows.get(String(name ?? ""));
  if (!child || child.isDestroyed() || child.isMinimized() || child.isMaximized() || !child.isResizable()) return null;
  const { screen } = require("electron");
  const bounds = child.getBounds();
  const cursor = screen.getCursorScreenPoint();
  const workArea = screen.getDisplayMatching(bounds).workArea;
  return { bounds, cursor, workArea };
});
ipcMain.on("popout-resize-step", (_event, payload) => {
  if (!payload || typeof payload !== "object") return;
  const child = popOutWindows.get(String(payload.name ?? ""));
  if (!child || child.isDestroyed() || child.isMinimized() || child.isMaximized() || !child.isResizable()) return;
  const { dir, startBounds, startCursor, workArea } = payload;
  if (!startBounds || !startCursor || !workArea) return;
  const { screen } = require("electron");
  const cur = screen.getCursorScreenPoint();
  const dx = cur.x - startCursor.x;
  const dy = cur.y - startCursor.y;
  const MIN_W = 320;
  const MIN_H = 220;
  let x = startBounds.x;
  let y = startBounds.y;
  let width = startBounds.width;
  let height = startBounds.height;

  if (dir === "se" || dir === "ne" || dir === "e") {
    const maxW = Math.max(MIN_W, workArea.x + workArea.width - x);
    width = Math.round(Math.min(maxW, Math.max(MIN_W, startBounds.width + dx)));
  } else if (dir === "sw" || dir === "nw" || dir === "w") {
    const right = startBounds.x + startBounds.width;
    const nextX = Math.round(Math.min(right - MIN_W, Math.max(workArea.x, startBounds.x + dx)));
    x = nextX;
    width = Math.round(right - nextX);
  }

  if (dir === "se" || dir === "sw" || dir === "s") {
    const maxH = Math.max(MIN_H, workArea.y + workArea.height - y);
    height = Math.round(Math.min(maxH, Math.max(MIN_H, startBounds.height + dy)));
  } else if (dir === "ne" || dir === "nw") {
    const bottom = startBounds.y + startBounds.height;
    const nextY = Math.round(Math.min(bottom - MIN_H, Math.max(workArea.y, startBounds.y + dy)));
    y = nextY;
    height = Math.round(bottom - nextY);
  }

  const prev = child.getBounds();
  if (x !== prev.x || y !== prev.y || width !== prev.width || height !== prev.height) {
    child.setBounds({ x, y, width, height }, false);
  }
});

// A file picked in the app's own dialog, for the backend (Map Studio's Open, starting in
// the campaign's maps folder): its path, or null when the GM cancels.
async function pickOp({ title, defaultPath, filters }) {
  const picked = await dialog.showOpenDialog(mainWindow, { title: String(title ?? "Open"), defaultPath: String(defaultPath ?? ""), properties: ["openFile"], filters: Array.isArray(filters) ? filters : [] });
  return picked.canceled || picked.filePaths.length === 0 ? null : picked.filePaths[0];
}

// The agent's view of the updater (kraken_updates): the same as the start screen's buttons.
let updates = null;
async function updaterOp({ action }) {
  if (!updates) throw new Error("The updater has not started.");
  if (action === "download") return invokeUpdater("updater-download");
  if (action === "install") return invokeUpdater("updater-install");
  return updates.state();
}
// The updater's own handlers, called as the window calls them.
const updaterCalls = new Map();
const invokeUpdater = (channel) => updaterCalls.get(channel)?.() ?? Promise.reject(new Error("The updater is off."));

async function windowOp({ op, code }) {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  if (!win) throw new Error("The app window is closed.");
  if (op === "screenshot") {
    const image = await win.webContents.capturePage();
    const size = image.getSize();
    const scaled = size.width > 1600 ? image.resize({ width: 1600 }) : image;
    return scaled.toPNG().toString("base64");
  }
  if (op === "text") return win.webContents.executeJavaScript("document.body ? document.body.innerText : ''");
  if (op === "eval") {
    // Try the code as an expression; only if that does not parse, as statements.
    const source = JSON.stringify(String(code ?? ""));
    const value = await win.webContents.executeJavaScript(
      `(async () => {
        const AsyncFunction = (async () => {}).constructor;
        let fn;
        try { fn = new AsyncFunction("return (" + ${source} + ");"); }
        catch (error) { if (!(error instanceof SyntaxError)) throw error; fn = new AsyncFunction(${source}); }
        return await fn();
      })()`,
      true,
    );
    return value === undefined ? "undefined" : value;
  }
  throw new Error(`No such window request: ${op}`);
}

// Map Studio's agent tools (kraken_map_studio): an action run by the editor itself
// (studio/web/agent.js) in the GM's Map Studio window, which opens if it is closed,
// so the GM watches the map being made in its own tab. url: Map Studio's address.
async function studioFrame(url) {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  if (!win) throw new Error("The app window is closed.");
  const origin = new URL(url).origin;
  const find = async () => {
    for (const frame of win.webContents.mainFrame.framesInSubtree) {
      if (frame.isDestroyed?.() || !String(frame.url).startsWith(origin + "/")) continue;
      if (await frame.executeJavaScript("Boolean(window.KrakenStudioAgent && window.KrakenStudio && window.KrakenShell)").catch(() => false)) return frame;
    }
    return null;
  };
  let frame = await find();
  if (frame) return frame;
  await askWindow({ kind: "windows", action: "open", window: "studio" }, 30000);
  for (let wait = 0; wait < 150 && !frame; wait++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    frame = await find();
  }
  if (!frame) throw new Error("Map Studio did not open.");
  // Its library loaded (the agent finds art by name).
  for (let wait = 0; wait < 150; wait++) {
    if (await frame.executeJavaScript("window.KrakenStudio.assets.length > 0").catch(() => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return frame;
}
async function studioOp({ url, action, args }) {
  const frame = await studioFrame(url);
  return frame.executeJavaScript(`window.KrakenStudioAgent.run(${JSON.stringify(String(action))}, ${JSON.stringify(args ?? {})})`, true);
}

// --- The window's calls, forwarded ---------------------------------------------------
for (const name of [
  "addresses",
  "network",
  "campaigns",
  "save-campaign",
  "touch-campaign",
  "campaign-ruleset",
  "ruleset-logos",
  "pack-games",
  "installed-games",
  "own-games",
  "art-packs",
  "art-packs-download",
  "sound-packs",
  "sound-packs-download",
  "sound-pack-maker",
  "restore-recovery",
  "studio-url",
  "studio-open-image",
  "studio-settings",
  "start-host",
  "stop-host",
  "lobby-games",
  "lobby-status",
  "lobby-join",
  "table-probe",
  "invite",
  "campaign-view",
  "campaign-bundle",
  "save-bundle",
  "save-view",
  "set-token-art",
  "decal-add",
  "sound-add",
  "sound-keep",
  "set-scene-image",
  "preload-scene-image",
  "own-picture-add",
  "campaign-asset-add",
  "assistant-status",
  "assistant-ask",
  "assistant-stop",
  "assistant-reset",
  "assistant-settings",
  "assistant-models",
  "packs",
  "packs-make",
  "packs-foundry",
  "packs-foundry-make",
  "migrate-scan",
  "migrate-campaign",
  "migrate-pack-import",
  "migrate-pack-verify",
  "migrate-ruleset",
  "content-folders",
  "content-add",
  "content-refresh",
])
  ipcMain.handle(name, (_event, ...args) => call(name, ...args));

// True when the text is on the clipboard afterwards.
// maelstrom:// links open Join a Game (launchLink.cjs). The installer registers the link type; a packaged copy
// registers it again for the copy that runs. No single-instance lock: a GM and a player copy may run side by side,
// so a link opens a copy of its own.
if (app.isPackaged) app.setAsDefaultProtocolClient("maelstrom");
let launchLink = require("./launchLink.cjs").parseLaunchLink(process.argv);
ipcMain.handle("launch-link", () => {
  const link = launchLink;
  launchLink = null;
  return link;
});
ipcMain.handle("copy", (_event, text) => {
  const value = String(text ?? "").slice(0, 200);
  clipboard.writeText(value);
  return clipboard.readText() === value;
});
// The decal picker's Browse: a picture from anywhere, copied into the assets folder.
ipcMain.handle("decal-pick", async (_event, kind) => {
  const picked = await dialog.showOpenDialog(mainWindow, {
    title: kind === "wallpaper" ? "Choose a desktop wallpaper (a picture that tiles)" : kind === "gmicon" ? "Choose your GM icon" : kind === "tower" ? "Choose a picture of a dice tower" : kind === "tile" ? "Choose a picture to place on the map" : "Choose a background decal",
    properties: ["openFile"],
    filters: [{ name: "Pictures", extensions: ["png", "webp", "jpg", "jpeg", "gif"] }],
  });
  if (picked.canceled || picked.filePaths.length === 0) return null;
  return call("decal-add-file", kind, picked.filePaths[0]);
});
// A folder of Map Studio's asset packs (Settings > Map Studio art), from the GM's own disk.
ipcMain.handle("studio-pick-folder", async (_event, kind) => {
  const picked = await dialog.showOpenDialog(mainWindow, {
    title: kind === "dd" ? "Choose a folder of Dungeondraft packs" : kind === "fg" ? "Choose Fantasy Grounds' data folder (the one holding modules and campaigns)" : kind === "foundry" ? "Choose Foundry VTT's Data folder (the one holding modules and worlds)" : "Choose a folder of art packs (.mod)",
    properties: ["openDirectory"],
  });
  return picked.canceled || picked.filePaths.length === 0 ? null : picked.filePaths[0];
});
// Pick any VTT file (.mod, .zip, .kpack, .dd2vtt, .uvtt) or folder (FG campaign, Foundry world/module, unpacked FG module) for migration.
ipcMain.handle("migrate-pick", async (_event, mode = "file") => {
  const isFolder = mode === "folder";
  const picked = await dialog.showOpenDialog(mainWindow, {
    title: isFolder ? "Choose a campaign, world, or module folder to migrate" : "Choose a Fantasy Grounds .mod, Foundry .zip, or .kpack to import",
    properties: isFolder ? ["openDirectory"] : ["openFile"],
    ...(isFolder ? {} : { filters: [{ name: "VTT Modules & Packs", extensions: ["mod", "zip", "kpack", "dd2vtt", "uvtt", "dungeondraft_pack"] }, { name: "All Files", extensions: ["*"] }] }),
  });
  return picked.canceled || picked.filePaths.length === 0 ? null : picked.filePaths[0];
});
// Sounds from anywhere, copied into a kind and folder of the sounds library.
ipcMain.handle("sound-pick", async (_event, kind, group) => {
  const picked = await dialog.showOpenDialog(mainWindow, {
    title: "Add sounds",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Sounds", extensions: ["mp3", "ogg", "wav", "m4a", "webm", "flac", "opus"] }],
  });
  if (picked.canceled) return [];
  return call("sound-add-files", kind, group, picked.filePaths);
});
// The pack maker's +: that category's folder of the draft, opened in Explorer to drop sounds into.
ipcMain.handle("sound-pack-open", async (_event, folder) => shell.openPath(await call("sound-pack-maker-dir", String(folder ?? ""))));
ipcMain.handle("sound-folder", async () => shell.openPath(await call("sound-folder")));
ipcMain.handle("packs-folder", async () => shell.openPath(await call("packs-folder")));
ipcMain.handle("decal-folder", async (_event, kind) => shell.openPath(await call("decal-folder", kind)));
ipcMain.handle("kraken-folder", async (_event, kind) => shell.openPath(await call("kraken-folder", kind ?? "")));
// One of the Folders window's folders, opened in Explorer (by its kind: never a path the page names).
ipcMain.handle("content-open", async (_event, kind) => {
  const { root, folders } = await call("content-folders");
  const found = kind ? folders.find((item) => item.kind === kind) : { path: root };
  if (!found?.path) return "No such folder.";
  require("fs").mkdirSync(found.path, { recursive: true });
  return shell.openPath(found.path);
});
ipcMain.handle("content-pick-root", async () => {
  const current = await call("content-folders");
  const picked = await dialog.showOpenDialog(mainWindow, {
    title: "Choose your Maelstrom VTT content & assets folder",
    defaultPath: current?.root || "",
    properties: ["openDirectory", "createDirectory"],
  });
  if (picked.canceled || picked.filePaths.length === 0) return null;
  return call("content-set-root", picked.filePaths[0]);
});
// Settings > Open logs.
ipcMain.handle("open-logs", async () => shellOp({ action: "open", path: await call("logs-folder") }));
// Settings > Themes > Saved custom themes (stored in <Maelstrom Content Folder>/Themes/custom-themes.json).
async function customThemesFile() {
  const info = await call("content-folders");
  const rootDir = info?.root || path.join(os.homedir(), "Documents", "Maelstrom VTT");
  const dir = path.join(rootDir, "Themes");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "custom-themes.json");
}
ipcMain.handle("custom-themes-list", async () => {
  try {
    const file = await customThemesFile();
    if (!fs.existsSync(file)) return [];
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
});
ipcMain.handle("custom-themes-save", async (_event, list) => {
  const safe = Array.isArray(list) ? list.slice(0, 60) : [];
  const file = await customThemesFile();
  fs.writeFileSync(file, JSON.stringify(safe, null, 2), "utf8");
  return safe;
});
// System window > Performance monitor (runs ONLY when queried while the System window is open; 0% idle cost).
let lastCpuSample = null;
let cachedGpuName = "";
let nvidiaAvailable = process.platform === "win32" || process.platform === "linux";
function sampleSystemCpu() {
  const cpus = os.cpus() || [];
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  const prev = lastCpuSample;
  lastCpuSample = { idle, total };
  if (!prev || total <= prev.total) return { percent: 0, cores: cpus.length, model: cpus[0]?.model?.trim() ?? "" };
  const dIdle = idle - prev.idle;
  const dTotal = total - prev.total;
  return { percent: Math.max(0, Math.min(100, Math.round((1 - dIdle / dTotal) * 100))), cores: cpus.length, model: cpus[0]?.model?.trim() ?? "" };
}
function queryNvidiaGpu() {
  if (!nvidiaAvailable) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      "nvidia-smi",
      ["--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
      { timeout: 1800, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          if (err && err.code === "ENOENT") nvidiaAvailable = false;
          resolve(null);
          return;
        }
        const line = stdout.trim().split(/\r?\n/)[0] ?? "";
        const parts = line.split(",").map((s) => s.trim());
        if (parts.length < 4) {
          resolve(null);
          return;
        }
        resolve({
          name: parts[0],
          utilization: Number(parts[1]) || 0,
          vramUsedMB: Number(parts[2]) || 0,
          vramTotalMB: Number(parts[3]) || 0,
          tempC: parts[4] !== undefined && parts[4] !== "" ? Number(parts[4]) : null,
        });
      },
    );
  });
}
ipcMain.handle("system-metrics", async () => {
  const cpu = sampleSystemCpu();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  let appMemKB = 0;
  let appCpu = 0;
  try {
    for (const proc of app.getAppMetrics()) {
      appMemKB += proc.memory?.workingSetSize ?? 0;
      appCpu += proc.cpu?.percentCPUUsage ?? 0;
    }
  } catch {
    /* ignore */
  }
  const gpu = await queryNvidiaGpu();
  if (!cachedGpuName) {
    if (gpu?.name) cachedGpuName = gpu.name;
    else {
      try {
        const info = await app.getGPUInfo("basic");
        const dev = info?.gpuDevice?.find((d) => d.active) ?? info?.gpuDevice?.[0];
        if (dev?.driverVendor || dev?.vendorId) cachedGpuName = dev.description || dev.driverVendor || `GPU ${dev.vendorId}`;
      } catch {
        /* ignore */
      }
    }
  }
  return {
    ts: Date.now(),
    cpuPercent: cpu.percent,
    cpuCores: cpu.cores,
    cpuModel: cpu.model,
    appCpuPercent: Math.round(appCpu * 10) / 10,
    memUsedMB: Math.round(usedMem / (1024 * 1024)),
    memTotalMB: Math.round(totalMem / (1024 * 1024)),
    appMemMB: Math.round(appMemKB / 1024),
    gpuName: gpu?.name || cachedGpuName || "",
    gpuPercent: gpu ? gpu.utilization : null,
    vramUsedMB: gpu ? gpu.vramUsedMB : null,
    vramTotalMB: gpu ? gpu.vramTotalMB : null,
    gpuTempC: gpu ? gpu.tempC : null,
    platform: `${os.platform()} ${os.release()} (${os.arch()})`,
    versions: {
      app: app.getVersion(),
      electron: process.versions.electron ?? "",
      chrome: process.versions.chrome ?? "",
      node: process.versions.node ?? "",
    },
  };
});
// The start screen's campaign menu; Export asks where the .zip goes first.
ipcMain.handle("campaign-manage", async (_event, input) => {
  if (input?.action === "export" && !input.path) {
    const found = (await call("campaigns")).find((item) => item.id === input.id);
    const picked = await dialog.showSaveDialog(mainWindow, {
      title: "Export the campaign",
      defaultPath: path.join(app.getPath("documents"), `${String(found?.name ?? "campaign").replace(/[^\w .()-]/g, "_")}.zip`),
      filters: [{ name: "Maelstrom campaign", extensions: ["zip"] }],
    });
    if (picked.canceled || !picked.filePath) return null;
    return call("campaign-manage", { ...input, path: picked.filePath });
  }
  return call("campaign-manage", input);
});
ipcMain.handle("character-export", (_event, input) => call("character-export", input ?? {}));

// The DM assistant's keys the GM typed, one for each provider: kept encrypted on this computer, known to the backend for the run.
const assistantKeys = (provider) => assistantModule.keyStore(assistantModule.keyFileOf(app.getPath("userData"), provider), safeStorage);
const sendTypedKey = () =>
  Promise.all(Object.keys(assistantModule.PROVIDERS).map((provider) => call("assistant-typed-key", assistantKeys(provider).get() ?? "", provider).catch(() => undefined)));
ipcMain.handle("assistant-key", (_event, key, provider = "anthropic") => {
  const which = assistantModule.PROVIDERS[provider] ? provider : "anthropic";
  assistantKeys(which).set(typeof key === "string" ? key : "");
  return call("assistant-typed-key", typeof key === "string" ? key : "", which);
});

// --- The agent bridge's commands for the window -------------------------------------------
// The agent asks the app window to do what a GM would do with the mouse (host,
// leave), and waits for the window's answer.
let mainWindow = null;
let agentRequest = 0;
const agentWaits = new Map();

ipcMain.handle("agent-reply", (_event, req, ok, value) => {
  const wait = agentWaits.get(req);
  if (!wait) return;
  agentWaits.delete(req);
  if (ok) wait.resolve(value);
  else wait.reject(new Error(String(value || "The app could not do that.")));
});

function askWindow(command, timeout = 60000) {
  const win = mainWindow;
  if (!win || win.isDestroyed()) return Promise.reject(new Error("The app window is closed."));
  const req = ++agentRequest;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      agentWaits.delete(req);
      reject(new Error("The app window did not answer."));
    }, timeout);
    agentWaits.set(req, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    win.webContents.send("agent-command", req, command);
  });
}

// --- The window -------------------------------------------------------------------------------
// The app's window as the GM left it: its place and size (as it is when neither maximized nor full screen), and
// whether it was maximized or full screen. Saved as it changes and when it closes, read when it opens again; a place
// no longer on any screen (a monitor unplugged) is dropped, keeping the size.
const WINDOW_STATE = path.join(app.getPath("userData"), "window-state.json");
function savedWindowState() {
  try {
    const saved = JSON.parse(fs.readFileSync(WINDOW_STATE, "utf8"));
    const { x, y, width, height } = saved?.bounds ?? {};
    if (![width, height].every((value) => Number.isFinite(value) && value >= 400)) return null;
    const { screen } = require("electron");
    const onScreen = Number.isFinite(x) && Number.isFinite(y) && screen.getAllDisplays().some(({ workArea: area }) => x + 80 < area.x + area.width && x + width - 80 > area.x && y >= area.y - 20 && y + 40 < area.y + area.height);
    // A place no longer on any screen: the size kept, but no larger than the main screen it now opens on.
    const area = onScreen ? null : screen.getPrimaryDisplay().workArea;
    const fit = (value, most) => Math.round(area ? Math.min(value, most) : value);
    return { bounds: { width: fit(width, area?.width), height: fit(height, area?.height), ...(onScreen ? { x: Math.round(x), y: Math.round(y) } : {}) }, maximized: saved.maximized === true, fullScreen: saved.fullScreen === true };
  } catch {
    return null;
  }
}
function keepWindowState(win) {
  let timer = null;
  const write = () => {
    clearTimeout(timer);
    if (win.isDestroyed() || win.isMinimized()) return;
    try {
      const tmp = `${WINDOW_STATE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullScreen: win.isFullScreen() }));
      fs.renameSync(tmp, WINDOW_STATE);
    } catch {
      /* not kept this time */
    }
  };
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(write, 500);
  };
  for (const name of ["resize", "move", "maximize", "unmaximize", "enter-full-screen", "leave-full-screen"]) win.on(name, soon);
  win.on("close", write);
}

function createWindow() {
  const headless = process.env.KRAKEN_SMOKE === "1" || process.env.KRAKEN_E2E === "1";
  // Where it opens, when told (test runs on another monitor while the GM plays): "x,y". A told place is a test's: it
  // neither reads nor writes the GM's window state.
  const at = /^(-?\d+),(-?\d+)$/.exec(process.env.KRAKEN_WINDOW_AT ?? "");
  const state = at || headless ? null : savedWindowState();
  // A test run that must not take the GM's mouse and keyboard (KRAKEN_WINDOW_QUIET=1): shown without focus, and its
  // page not slowed in the background, so dice and timers run as they would in front.
  const quiet = process.env.KRAKEN_WINDOW_QUIET === "1";
  const win = new BrowserWindow({
    width: state?.bounds.width ?? 1440,
    height: state?.bounds.height ?? 900,
    ...(at ? { x: Number(at[1]), y: Number(at[2]) } : state?.bounds.x !== undefined ? { x: state.bounds.x, y: state.bounds.y } : {}),
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: "#121418",
    title: require("../shared/brand.mjs").BRAND.name,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(quiet ? { backgroundThrottling: false } : {}),
    },
  });

  win.once("ready-to-show", () => {
    if (headless) return;
    // Maximized or full screen again, as it was left.
    if (state?.maximized) win.maximize();
    if (quiet) win.showInactive();
    else win.show();
    if (state?.fullScreen) win.setFullScreen(true);
  });
  if (!at && !headless) keepWindowState(win);

  // The page's errors and a crashed page, into the window's log.
  win.webContents.on("console-message", (event) => {
    const details = event && typeof event === "object" ? event : { level: "", message: "", lineNumber: 0, sourceId: "" };
    if (details.level === "error" || details.level === 3) windowLog.write("error", `page: ${details.message} (${details.sourceId ?? ""}:${details.lineNumber ?? ""})`);
  });
  win.webContents.on("render-process-gone", (_event, details) => windowLog.write("fatal", `the page stopped: ${details.reason} (${details.exitCode})`));
  win.webContents.on("will-navigate", (event) => {
    event.preventDefault();
  });
  // Panels popped out of the table (the renderer draws into them), so they can
  // go on another monitor. Nothing else may open a window.
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // A book's web link (FG's url links): the system's browser, never a Kraken window.
    if (/^https?:\/\//i.test(url) && frameName !== "kraken-popout") {
      void require("electron").shell.openExternal(url);
      return { action: "deny" };
    }
    if (url !== "about:blank" || !frameName.startsWith("kraken-popout-")) return { action: "deny" };
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        backgroundColor: "#1b1916",
        icon: path.join(__dirname, "..", "build", "icon.png"),
        autoHideMenuBar: true,
        useContentSize: true,
        titleBarStyle: "hidden",
        ...(process.platform === "linux" ? { frame: false } : {}),
        minWidth: 320,
        minHeight: 200,
        show: !headless,
      },
    };
  });
  win.on("closed", () => {
    for (const child of [...popOutWindows.values()]) {
      if (child && !child.isDestroyed()) child.close();
    }
    popOutWindows.clear();
  });
  win.webContents.on("did-create-window", (child, details) => {
    child.webContents.on("will-navigate", (event) => event.preventDefault());
    // Owned by the table's window: pop-outs stay in front of the tabletop (so clicking the map
    // or chat never hides your open Books or Portraits), while sibling pop-outs stack freely
    // above and below each other when clicked.
    child.setParentWindow(win);
    // At the table's UI scale.
    child.webContents.on("did-finish-load", () => child.webContents.setZoomFactor(uiScale));
    child.webContents.setZoomFactor(uiScale);
    // Known by its name, so the table can bring it back when it was minimized (popout-show).
    const name = String(details?.frameName ?? "");
    if (name) {
      popOutWindows.set(name, child);
      child.on("closed", () => popOutWindows.delete(name));
    }
    // A window of its own always lands where it can be seen: one remembered on
    // a monitor no longer there (or off every screen) comes up beside Kraken's.
    try {
      const { screen } = require("electron");
      const bounds = child.getBounds();
      const seen = screen.getAllDisplays().some(({ workArea: area }) => {
        const wide = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
        const high = Math.min(bounds.y + 40, area.y + area.height) - Math.max(bounds.y, area.y);
        return wide >= 120 && high >= 30;
      });
      if (!seen) {
        const area = screen.getDisplayMatching(win.getBounds()).workArea;
        const width = Math.min(bounds.width, area.width - 40);
        const height = Math.min(bounds.height, area.height - 40);
        child.setBounds({ x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2), width, height });
      }
    } catch {
      /* placed as asked */
    }
    child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    if (!headless) {
      child.show();
      child.focus();
    }
  });

  const smokeErrors = [];
  win.webContents.on("console-message", (event) => {
    const text = typeof event?.message === "string" ? event.message : "";
    const level = event?.level;
    if (process.env.KRAKEN_SMOKE === "1") smokeErrors.push(text);
    if (process.env.KRAKEN_E2E === "1" && (level === "error" || level === 3)) console.error("RENDER", text);
  });

  if (process.env.KRAKEN_SMOKE === "1" && process.env.KRAKEN_E2E !== "1") {
    win.webContents.once("did-finish-load", () => {
      const script = `new Promise((resolve) => {
        const start = Date.now();
        const tick = () => {
          const text = document.body ? document.body.innerText : "";
          if (text.toLowerCase().includes("campaign") || Date.now() - start > 3000) resolve(text);
          else setTimeout(tick, 50);
        };
        tick();
      })`;
      win.webContents
        .executeJavaScript(script)
        .then((text) => {
          const folded = text.toLowerCase();
          // The start screen (Maelstrom since the rebrand; Kraken before).
          const ok = (folded.includes("maelstrom") || folded.includes("kraken")) && folded.includes("my campaigns");
          if (!ok) {
            console.error("SMOKE_FAIL");
            console.error(text.slice(0, 500));
            for (const line of smokeErrors) console.error(line);
          } else {
            console.log("SMOKE_OK");
          }
          app.exit(ok ? 0 : 1);
        })
        .catch((error) => {
          console.error(error);
          app.exit(1);
        });
    });
  }

  win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  return win;
}

app.whenReady().then(async () => {
  startBackend();
  const win = createWindow();
  mainWindow = win;
  // A new Kraken looked for once, now (shown on the start screen alone).
  updates = require("./updater.cjs").startUpdater({ hosting: () => call("hosting").catch(() => false), register: (channel, run) => updaterCalls.set(channel, run) });
  updates.onChange((state) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("updater-event", state);
  });
  await backendReady;
  await sendTypedKey();
  if (process.env.KRAKEN_E2E !== "1") return;
  try {
    await require("./e2e.cjs").run(win, createWindow);
    console.log("E2E_OK");
    app.exit(0);
  } catch (error) {
    console.error("E2E_FAIL");
    console.error(error instanceof Error ? error.stack || error.message : error);
    app.exit(1);
  }
});

app.on("window-all-closed", () => {
  if (process.env.KRAKEN_E2E === "1" || process.env.KRAKEN_SMOKE === "1") return;
  app.quit();
});

// Quitting: the backend saves and stops the table first (at most 20 seconds for slow storage), then goes.
app.on("before-quit", (event) => {
  if (quitting || !backend) return;
  event.preventDefault();
  quitting = true;
  const stop = backend;
  Promise.race([call("quit"), new Promise((resolve) => setTimeout(resolve, 20000))])
    .catch(() => undefined)
    .finally(() => {
      stop.kill();
      app.quit();
    });
});
