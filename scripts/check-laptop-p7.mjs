// Priority 7 Physical Older Laptop Benchmark (real LAN + real laptop Chrome via CDP).
// Connects to a physical laptop's Chrome (--remote-debugging-port=9222) via Playwright
// connectOverCDP, hosts the packaged Electron 45.2.1 GM on LAN (0.0.0.0:47300), and measures:
//   - Real hardware specs (CPU cores, RAM, screen/viewport, WebGL GPU renderer)
//   - Real LAN startup & deferred chunk timings (login, join, first tiled 2304x2048 map)
//   - 3D Dice Picker responsiveness (long tasks, max main-thread block, live FPS)
//   - Map pan/zoom, LOS, lights, weather FX, 3D dice throws (live FPS & frame-time p95/max)
//   - Screen layout / clipping checks + real screenshots of the laptop viewport
//   - Memory (JS heap, DOM nodes, listeners, map blobs, tile workers) through idle settle
//
// Usage:
//   KRAKEN_APP="F:\Kraken VTT Web\release\candidate-p6\win-unpacked\Maelstrom VTT.exe" `
//     node scripts/check-laptop-p7.mjs --cdp=http://192.168.2.40:9222 --host=192.168.1.44 --port=47300 --out=docs/laptop-p7-2026-12-13
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import readline from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import { _electron as electron, chromium } from "playwright-core";
import { desktopTestArgs } from "./loopback.mjs";

function parseArgs(argv) {
  const opts = { cdp: "http://192.168.2.40:9222", host: "192.168.1.44", port: 47300, out: "docs/laptop-p7-2026-12-13" };
  for (const a of argv) {
    if (a.startsWith("--cdp=")) opts.cdp = a.slice(6);
    else if (a.startsWith("--host=")) opts.host = a.slice(7);
    else if (a.startsWith("--port=")) opts.port = Number(a.slice(7));
    else if (a.startsWith("--out=")) opts.out = a.slice(6);
  }
  return opts;
}

const OPTS = parseArgs(process.argv.slice(2));
const outDir = path.resolve(OPTS.out);
mkdirSync(outDir, { recursive: true });

// Host GM on LAN (0.0.0.0) using a disposable Castles & Crusades profile
const profile = mkdtempSync(path.join(tmpdir(), "mvtt-p7-gm-"));
const gmEnv = {
  ...process.env,
  KRAKEN_BIND: "0.0.0.0",
  KRAKEN_WINDOW_AT: "-2500,40",
  KRAKEN_WINDOW_QUIET: "1",
  KRAKEN_AGENT_FILE: path.join(profile, "agent.json"),
  KRAKEN_AGENT_PORT: "0",
  KRAKEN_BOOKS: path.join(profile, "no-fg"),
  KRAKEN_PACKS: path.join(profile, "packs"),
};

const gmApp = process.env.KRAKEN_APP
  ? await electron.launch({ executablePath: process.env.KRAKEN_APP, args: desktopTestArgs(profile), env: gmEnv })
  : await electron.launch({ args: [".", ...desktopTestArgs(profile)], cwd: process.cwd(), env: gmEnv });

const child = spawn(process.execPath, ["electron/agent/mcp-stdio.cjs"], { env: gmEnv, stdio: ["pipe", "pipe", "inherit"] });
const answers = new Map();
readline.createInterface({ input: child.stdout }).on("line", (line) => {
  const m = JSON.parse(line);
  answers.get(m.id)?.(m);
});
let seq = 0;
const rpc = (method, params) => new Promise((resolve, reject) => {
  const id = ++seq;
  const t = setTimeout(() => reject(new Error(`${method} timed out`)), 90000);
  answers.set(id, (m) => { clearTimeout(t); m.error ? reject(new Error(m.error.message)) : resolve(m.result); });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
});
const tool = async (name, args = {}) => {
  const r = await rpc("tools/call", { name, arguments: args });
  const txt = r.content?.[0]?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${txt}`);
  return JSON.parse(txt);
};

async function generateMapPng(page, filePath, title, seed) {
  const b64 = await page.evaluate(({ title, seed }) => {
    const c = document.createElement("canvas");
    c.width = 2304;
    c.height = 2048;
    const ctx = c.getContext("2d");
    const pal = [["#222831", "#313b47", "#526175"], ["#2c241b", "#403224", "#66503a"], ["#1b272c", "#263840", "#3e5966"]][seed % 3];
    ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = pal[1]; ctx.fillRect(140, 140, 1000, 1600); ctx.fillRect(1220, 140, 920, 1600); ctx.fillRect(1100, 620, 160, 180);
    ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 1;
    for (let x = 0; x <= c.width; x += 70) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke(); }
    for (let y = 0; y <= c.height; y += 70) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke(); }
    ctx.strokeStyle = pal[2]; ctx.lineWidth = 10;
    ctx.strokeRect(140, 140, 1000, 1600); ctx.strokeRect(1220, 140, 920, 1600);
    ctx.fillStyle = "rgba(255,240,210,0.75)"; ctx.font = "bold 48px Georgia, serif"; ctx.fillText(title, 180, 220);
    return c.toDataURL("image/png").split(",")[1];
  }, { title, seed });
  writeFileSync(filePath, Buffer.from(b64, "base64"));
}

function observeClient() {
  if (window.__p7Obs) return;
  window.__p7Obs = true;
  const urls = new Map();
  const mk = URL.createObjectURL.bind(URL);
  const rv = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (b) => { const u = mk(b); urls.set(u, b?.size ?? 0); return u; };
  URL.revokeObjectURL = (u) => { urls.delete(u); rv(u); };
  let workers = 0;
  const NW = window.Worker;
  window.Worker = class extends NW {
    constructor(u, o) { super(u, o); if (String(u).startsWith("blob:")) { this.__w = true; workers++; } }
    terminate() { if (this.__w) { workers--; this.__w = false; } super.terminate(); }
  };
  const longTasks = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) longTasks.push({ start: Math.round(e.startTime), duration: Math.round(e.duration) });
    }).observe({ type: "longtask", buffered: true });
  } catch {}
  window.__p7Stats = () => ({
    blobs: urls.size,
    blobBytes: [...urls.values()].reduce((a, b) => a + b, 0),
    workers,
    longTasksCount: longTasks.length,
    maxLongTaskMs: longTasks.length ? Math.max(...longTasks.map((t) => t.duration)) : 0,
    totalLongTaskMs: longTasks.reduce((a, t) => a + t.duration, 0),
  });
  window.__p7ResetLongTasks = () => { longTasks.length = 0; };
  window.__p7MeasureFps = (ms = 3000) => new Promise((resolve) => {
    const deltas = [];
    let last = performance.now();
    const end = last + ms;
    function tick(now) {
      deltas.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(tick);
      else {
        const sorted = [...deltas].sort((a, b) => a - b);
        const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
        resolve({
          frames: deltas.length,
          avgFps: Number((1000 / avg).toFixed(1)),
          p50Ms: Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(1)),
          p95Ms: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(1)),
          maxMs: Number(Math.max(...deltas).toFixed(1)),
        });
      }
    }
    requestAnimationFrame(tick);
  });
}

let laptopBrowser = null;
let laptopPage = null;
const errors = [];

try {
  const gm = await gmApp.firstWindow();
  await gm.setViewportSize({ width: 1600, height: 960 }).catch(() => undefined);
  gm.on("pageerror", (e) => errors.push(`gm: ${e.message}`));
  await gm.locator("text=My Campaigns").first().waitFor({ timeout: 45000 });
  for (let i = 0; i < 40; i++) {
    try { await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "p7", version: "1" } }); break; }
    catch { await wait(250); }
  }

  const camp = await tool("kraken_campaign_create", { name: "Laptop P7 C&C", ruleset: "Castles & Crusades" });
  await tool("kraken_host", { campaignId: camp.id, port: OPTS.port, password: "pw" });
  await gm.waitForSelector("text=Hosting", { timeout: 30000 });

  // Prepare 3 tiled 2304x2048 maps + C&C character + foe
  const maps = [
    { name: "Laptop Keep Hall", file: path.join(profile, "Laptop-Keep-Hall.png") },
    { name: "Laptop Cellar", file: path.join(profile, "Laptop-Cellar.png") },
    { name: "Laptop Crypt", file: path.join(profile, "Laptop-Crypt.png") },
  ];
  for (let i = 0; i < maps.length; i++) await generateMapPng(gm, maps[i].file, maps[i].name, i);

  const hero = await tool("kraken_record_create", {
    type: "character", name: "Aldric the Bold", owner: "LaptopTester", visibility: "owner",
    data: { ruleset: "cnc", level: 4, race: "Human", class: "Fighter", hp: { total: 38, wounds: 4 }, ac: 17, inventorylist: { sword: { name: "Longsword", type: "Weapon", count: 1, carried: 1 } } },
  });
  const foe = await tool("kraken_record_create", {
    type: "npc", name: "Orc Warrior", data: { ruleset: "cnc", hp: 20, ac: 14, hd: "2d8" },
  });
  await tool("kraken_combat", { action: "add", recordId: hero.id, place: true });
  await tool("kraken_combat", { action: "add", recordId: foe.id, place: true });
  await tool("kraken_combat", { action: "init", which: "all" });

  // Connect to physical laptop Chrome over LAN CDP
  console.log(`Connecting to physical laptop Chrome at ${OPTS.cdp}...`);
  laptopBrowser = await chromium.connectOverCDP(OPTS.cdp);
  const ctx = laptopBrowser.contexts()[0] ?? await laptopBrowser.newContext();
  laptopPage = await ctx.newPage();
  laptopPage.setDefaultTimeout(30000);
  laptopPage.on("pageerror", (e) => errors.push(`laptop: ${e.message}`));
  await laptopPage.addInitScript(observeClient);
  const laptopCdp = await ctx.newCDPSession(laptopPage);

  // 1. Capture physical laptop hardware & GPU fingerprint
  await laptopPage.goto("about:blank");
  const hardware = await laptopPage.evaluate(() => {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      cpuCores: navigator.hardwareConcurrency ?? null,
      deviceMemoryGiB: navigator.deviceMemory ?? null,
      screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight, dpr: window.devicePixelRatio },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      webgl2: Boolean(c.getContext("webgl2")),
      gpuVendor: ext && gl ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null,
      gpuRenderer: ext && gl ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
      maxTextureSize: gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : null,
    };
  });
  console.log("Laptop hardware:", JSON.stringify(hardware, null, 2));

  const sampleLaptopMem = async (stage) => {
    await laptopCdp.send("HeapProfiler.collectGarbage").catch(() => undefined);
    const { usedSize } = await laptopCdp.send("Runtime.getHeapUsage");
    const { nodes, jsEventListeners } = await laptopCdp.send("Memory.getDOMCounters");
    const s = await laptopPage.evaluate(() => window.__p7Stats());
    const row = { stage, heapMiB: Number((usedSize / 1048576).toFixed(2)), nodes, listeners: jsEventListeners, ...s };
    console.log(`[laptop mem ${stage}]`, JSON.stringify(row));
    return row;
  };

  // 2. Measure real LAN cold navigation -> login form -> join -> sidebar
  const url = `http://${OPTS.host}:${OPTS.port}/`;
  console.log(`Navigating laptop Chrome to ${url}...`);
  // Clear saved player login from any earlier test run so the full Join form is measured cleanly.
  await laptopPage.goto(url, { waitUntil: "domcontentloaded" });
  await laptopPage.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  const tNav = performance.now();
  await laptopPage.goto(url, { waitUntil: "domcontentloaded" });
  await laptopPage.waitForSelector('input[name="name"]:not([type="hidden"])', { state: "visible", timeout: 30000 });
  const loginMs = Math.round(performance.now() - tNav);
  const loginJs = await laptopPage.evaluate(() => {
    const scripts = performance.getEntriesByType("resource").filter((e) => /\.js$/.test(new URL(e.name).pathname));
    return {
      count: scripts.length,
      decodedBytes: scripts.reduce((n, e) => n + (e.decodedBodySize || 0), 0),
      encodedBytes: scripts.reduce((n, e) => n + (e.encodedBodySize || 0), 0),
    };
  });

  await laptopPage.fill('input[name="name"]', "LaptopTester");
  await laptopPage.fill('input[name="account-password"]', "p7-pass");
  await laptopPage.fill('input[name="password"]', "pw");
  const tJoin = performance.now();
  await laptopPage.click('button[type="submit"]');
  await laptopPage.waitForSelector(".sidebar", { state: "visible", timeout: 30000 });
  const joinMs = Math.round(performance.now() - tJoin);
  const memConnected = await sampleLaptopMem("connected");

  // 3. Open first 2304x2048 tiled map with walls, torch, LOS, and tokens; measure LAN map paint
  const tMap0 = performance.now();
  await tool("kraken_open_adventure", { path: maps[0].file });
  for (let i = 0; i < 40; i++) {
    const m = await tool("kraken_map");
    if (m?.scene?.name) break;
    await wait(100);
  }
  await tool("kraken_wall", { action: "add", points: [1150, 140, 1150, 620], kind: "wall" });
  await tool("kraken_wall", { action: "add", points: [1150, 620, 1150, 800], kind: "door" });
  await tool("kraken_wall", { action: "add", points: [1150, 800, 1150, 1740], kind: "wall" });
  await tool("kraken_light", { action: "place", x: 520, y: 650, preset: "torch" });
  await tool("kraken_line_of_sight", { on: true });
  await tool("kraken_token_place", { recordId: hero.id, col: 5, row: 7, faction: "friend" });
  await tool("kraken_token_place", { recordId: foe.id, col: 7, row: 9, faction: "foe" });
  await tool("kraken_map", { share: true });
  await laptopPage.waitForFunction(() => {
    const pic = document.querySelector('.map-picture[data-ready="true"]');
    if (!pic) return false;
    const imgs = [...pic.querySelectorAll("img")];
    return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
  }, { timeout: 30000 });
  const firstMapMs = Math.round(performance.now() - tMap0);
  await laptopPage.screenshot({ path: path.join(outDir, "laptop-table-map.png") });

  // Measure idle map FPS with LOS + torch
  const fpsIdleMap = await laptopPage.evaluate(() => window.__p7MeasureFps(3000));

  // Measure map pan & wheel zoom responsiveness on the real laptop
  await laptopPage.evaluate(() => window.__p7ResetLongTasks());
  const mapBox = await laptopPage.locator('[data-window="map"] .viewport, [data-window="map"]').first().boundingBox();
  const panFpsPromise = laptopPage.evaluate(() => window.__p7MeasureFps(3000));
  if (mapBox) {
    const cx = mapBox.x + mapBox.width / 2;
    const cy = mapBox.y + mapBox.height / 2;
    await laptopPage.mouse.move(cx, cy);
    for (let i = 0; i < 4; i++) {
      await laptopPage.mouse.down();
      await laptopPage.mouse.move(cx + (i % 2 ? 120 : -120), cy + 60, { steps: 10 });
      await laptopPage.mouse.up();
      await laptopPage.mouse.wheel(0, i % 2 ? -180 : 180);
      await wait(150);
    }
  }
  const fpsPanZoom = await panFpsPromise;
  const panLongTasks = await laptopPage.evaluate(() => window.__p7Stats());

  // 4. Test Weather FX (Rain) + 3D Dice Rolls on real laptop hardware
  await tool("kraken_fx", { action: "add", kind: "rain", intensity: 0.6 }).catch(() => undefined);
  await wait(500);
  await laptopPage.evaluate(() => window.__p7ResetLongTasks());
  const rollFpsPromise = laptopPage.evaluate(() => window.__p7MeasureFps(4000));
  const chatInput = laptopPage.locator('[aria-label="Message"]').first();
  await chatInput.fill("/r 1d20+5 Laptop Attack");
  await chatInput.press("Enter");
  await wait(800);
  await chatInput.fill("/r 4d6+3 Laptop Damage");
  await chatInput.press("Enter");
  const fpsDiceAndRain = await rollFpsPromise;
  const diceLongTasks = await laptopPage.evaluate(() => window.__p7Stats());

  // 5. Test the 3D Dice Picker (the exact window that previously froze the laptop for 20s!)
  await laptopPage.evaluate(() => window.__p7ResetLongTasks());
  const tDiceOpen = performance.now();
  await laptopPage.locator('[data-launch="dice"]').click();
  await laptopPage.waitForSelector('.window[data-window="dice"], .window[data-window="settings"]', { state: "visible", timeout: 20000 });
  const diceWindowOpenMs = Math.round(performance.now() - tDiceOpen);
  // Let thumbnails load one-by-one while measuring FPS & max main-thread block!
  const fpsDicePicker = await laptopPage.evaluate(() => window.__p7MeasureFps(4000));
  const dicePickerBlock = await laptopPage.evaluate(() => window.__p7Stats());
  await laptopPage.screenshot({ path: path.join(outDir, "laptop-dice-picker.png") });
  const memAfterDice = await sampleLaptopMem("after-dice-picker");
  // Close Dice window
  await laptopPage.locator('[data-launch="dice"]').click();
  await wait(400);

  // 6. Test Settings + Character Sheet + Combat Tracker layout fit on laptop viewport
  const tSettings = performance.now();
  await laptopPage.locator('[data-launch="settings"]').click();
  await laptopPage.waitForSelector('.window[data-window="settings"]', { state: "visible", timeout: 15000 });
  const settingsOpenMs = Math.round(performance.now() - tSettings);
  await laptopPage.screenshot({ path: path.join(outDir, "laptop-settings.png") });
  await laptopPage.locator('[data-launch="settings"]').click();

  await laptopPage.locator('[data-launch="combat"]').click();
  await laptopPage.waitForSelector('.window[data-window="combat"]', { state: "visible", timeout: 15000 });
  await laptopPage.locator('[data-launch="characters"]').click();
  await laptopPage.waitForSelector('.charselect-card', { state: "visible", timeout: 15000 });
  await laptopPage.locator('.charselect-card').first().click();
  await laptopPage.waitForSelector(`article[data-character="${hero.id}"]`, { state: "visible", timeout: 15000 });
  await wait(400);
  await laptopPage.screenshot({ path: path.join(outDir, "laptop-sheet-combat.png") });

  const layoutAudit = await laptopPage.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const windows = [...document.querySelectorAll(".window")].map((w) => {
      const r = w.getBoundingClientRect();
      const body = w.querySelector(".window-body");
      const sheet = w.querySelector(".cc-sheet");
      const sheetR = sheet?.getBoundingClientRect();
      const winCs = getComputedStyle(w);
      return {
        id: w.getAttribute("data-window") || w.getAttribute("aria-label") || "?",
        left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height),
        clipsRight: r.right > vw + 2, clipsBottom: r.bottom > vh + 2, clipsLeft: r.left < -2, clipsTop: r.top < -2,
        overflowHidden: winCs.overflow === "hidden" || winCs.overflowY === "hidden",
        sheetSpillsBottom: Boolean(sheetR && sheetR.bottom > r.bottom + 2),
        bodyScrollable: Boolean(body && body.scrollHeight >= body.clientHeight),
      };
    });
    const docOverflowX = document.documentElement.scrollWidth > vw + 2;
    return { viewport: { vw, vh }, docOverflowX, windows };
  });

  // 7. Switch through Maps 1 & 2 over LAN and observe memory & idle settle
  for (let i = 1; i < maps.length; i++) {
    await tool("kraken_open_adventure", { path: maps[i].file });
    await tool("kraken_line_of_sight", { on: false });
    await tool("kraken_map", { share: true });
    await laptopPage.waitForFunction((label) => {
      const pic = document.querySelector('.map-picture[data-ready="true"]');
      return Boolean(pic && (pic.getAttribute("aria-label") || "").toLowerCase().replace(/[-_]+/g, " ").includes(label.toLowerCase()));
    }, maps[i].name, { timeout: 30000 });
  }
  const memAfterMaps = await sampleLaptopMem("after-3-maps");
  console.log("Waiting 15s idle on laptop to verify memory settling...");
  await wait(15000);
  const memIdle = await sampleLaptopMem("after-15s-idle");

  const report = {
    passed: errors.length === 0,
    testedAt: new Date().toISOString(),
    desktopHost: `${OPTS.host}:${OPTS.port}`,
    laptopCdp: OPTS.cdp,
    gmElectron: await gmApp.evaluate(() => process.versions.electron),
    packagedGm: Boolean(process.env.KRAKEN_APP),
    hardware,
    startup: { loginMs, loginJs, joinMs, firstMapMs, diceWindowOpenMs, settingsOpenMs },
    performance: {
      fpsIdleMap,
      fpsPanZoom,
      panMaxLongTaskMs: panLongTasks.maxLongTaskMs,
      fpsDiceAndRain,
      diceMaxLongTaskMs: diceLongTasks.maxLongTaskMs,
      fpsDicePicker,
      dicePickerMaxLongTaskMs: dicePickerBlock.maxLongTaskMs,
      dicePickerTotalLongTaskMs: dicePickerBlock.totalLongTaskMs,
    },
    layoutAudit,
    memory: { memConnected, memAfterDice, memAfterMaps, memIdle },
    pageErrors: errors,
  };
  writeFileSync(path.join(outDir, "laptop-report.json"), JSON.stringify(report, null, 2));
  console.log("=== LAPTOP P7 SUMMARY ===");
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(errors, [], `Page errors on laptop/GM: ${errors.join(" | ")}`);
  console.log("PASS Priority 7 Physical Laptop Benchmark!");
} finally {
  await laptopPage?.close().catch(() => undefined);
  await laptopBrowser?.close().catch(() => undefined);
  child.kill();
  await gmApp.close().catch(() => undefined);
}
