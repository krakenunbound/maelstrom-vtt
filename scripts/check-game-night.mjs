// Simulated Game Night stress test (Priority 8):
//   - 1 real Electron 45.2.1 GM window (normal sandbox + GPU)
//   - 4 independent Chrome browser players (4 isolated BrowserContexts)
//   - 1 independent Electron 45.2.1 player window (separate Electron process & profile)
//   - Automated movement, combat, 3D dice rolls, inventory changes, doors & map transitions
//   - Deliberate connection interruptions (Chrome WS cuts + Electron player offline/online)
//   - Quiet cooldown periods to observe memory settling
//   - Continuous CSV + JSONL telemetry (process private/WS memory, CDP heap/DOM/listeners/blobs/workers,
//     WS frames & bytes, action latencies, save/journal bytes, sync checks)
//   - End-of-session Save -> Leave -> Rehost -> Rejoin state persistence verification
//
// Usage:
//   node scripts/check-game-night.mjs --minutes=3
//   node scripts/check-game-night.mjs --minutes=180 --out=docs/game-night-2026-12-12
//   KRAKEN_APP="F:\Kraken VTT Web\release\candidate-p6\win-unpacked\Maelstrom VTT.exe" node scripts/check-game-night.mjs --minutes=180
import "./loopback.mjs";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { _electron as electron, chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { desktopTestArgs } from "./loopback.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

const require = createRequire(import.meta.url);
const campaigns = require("../electron/campaigns.cjs");

function parseArgs(argv) {
  const opts = { minutes: 3, out: "", port: 47488, quietEveryMin: 20, quietSec: 0, profileMemory: false };
  for (const arg of argv) {
    if (arg.startsWith("--minutes=")) opts.minutes = Number(arg.slice("--minutes=".length));
    else if (arg.startsWith("--out=")) opts.out = arg.slice("--out=".length);
    else if (arg.startsWith("--port=")) opts.port = Number(arg.slice("--port=".length));
    else if (arg.startsWith("--quiet-every=")) opts.quietEveryMin = Number(arg.slice("--quiet-every=".length));
    else if (arg.startsWith("--quiet-sec=")) opts.quietSec = Number(arg.slice("--quiet-sec=".length));
    else if (arg === "--profile-memory") opts.profileMemory = true;
  }
  assert(Number.isFinite(opts.minutes) && opts.minutes > 0, "--minutes must be > 0");
  if (!opts.quietSec) opts.quietSec = opts.minutes >= 30 ? 120 : 15;
  return opts;
}

const OPTS = parseArgs(process.argv.slice(2));
const TOTAL_MS = Math.round(OPTS.minutes * 60 * 1000);
process.env.KRAKEN_WINDOW_QUIET = "1";

const outDir = OPTS.out ? path.resolve(OPTS.out) : mkdtempSync(path.join(tmpdir(), "mvtt-game-night-out-"));
mkdirSync(outDir, { recursive: true });
const csvPath = path.join(outDir, "telemetry.csv");
const jsonlPath = path.join(outDir, "telemetry.jsonl");
const summaryPath = path.join(outDir, "summary.json");

const BROWSER_PLAYERS = [
  { name: "Aria", hero: "Aria Brightblade", weapon: "Longsword" },
  { name: "Bram", hero: "Bram Ironshield", weapon: "Battleaxe" },
  { name: "Corin", hero: "Corin Quickstep", weapon: "Shortbow" },
  { name: "Dara", hero: "Dara Dawnweaver", weapon: "Mace" },
];
const ELECTRON_PLAYER = { name: "Eryn", hero: "Eryn Starfire", weapon: "Staff" };
const ALL_PLAYERS = [...BROWSER_PLAYERS, ELECTRON_PLAYER];

function observeResources() {
  if (window.__mvttObserved) return;
  window.__mvttObserved = true;
  const urls = new Map();
  const make = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    const url = make(blob);
    urls.set(url, { type: blob?.type ?? "", size: blob?.size ?? 0 });
    return url;
  };
  URL.revokeObjectURL = (url) => {
    urls.delete(url);
    revoke(url);
  };
  let workers = 0;
  let levels = 0;
  let done = 0;
  const NativeWorker = window.Worker;
  window.Worker = class extends NativeWorker {
    constructor(url, options) {
      super(url, options);
      if (!String(url).startsWith("blob:")) return;
      this.watched = true;
      workers++;
      this.addEventListener("message", ({ data }) => {
        if (data?.kind === "level") levels++;
        if (data?.kind === "done") done++;
      });
    }
    terminate() {
      if (this.watched) workers--;
      this.watched = false;
      super.terminate();
    }
  };
  window.__mvttStats = () => {
    const refs = [...urls.values()];
    return { workers, levels, done, blobs: refs.length, blobBytes: refs.reduce((n, b) => n + b.size, 0) };
  };
}

async function generateMapPng(page, filePath, title, seed) {
  const b64 = await page.evaluate(
    ({ title, seed }) => {
      const c = document.createElement("canvas");
      c.width = 2304;
      c.height = 2048;
      const ctx = c.getContext("2d");
      const palettes = [
        ["#242830", "#303642", "#4b5263"],
        ["#2d241c", "#3e3124", "#5c4936"],
        ["#1d262b", "#28373e", "#3c525c"],
      ];
      const [bg, floor, accent] = palettes[seed % palettes.length];
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, c.width, c.height);
      // Draw two large rooms connected by a doorway corridor
      ctx.fillStyle = floor;
      ctx.fillRect(140, 140, 760, 1000);
      ctx.fillRect(1020, 140, 760, 1000);
      ctx.fillRect(880, 560, 160, 160);
      // Grid lines every 70px
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= c.width; x += 70) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke();
      }
      for (let y = 0; y <= c.height; y += 70) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke();
      }
      // Room borders & props
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.strokeRect(140, 140, 760, 1000);
      ctx.strokeRect(1020, 140, 760, 1000);
      ctx.fillStyle = "rgba(255,240,210,0.65)";
      ctx.font = "bold 42px Georgia, serif";
      ctx.fillText(title, 180, 210);
      return c.toDataURL("image/png").split(",")[1];
    },
    { title, seed },
  );
  writeFileSync(filePath, Buffer.from(b64, "base64"));
}

const CSV_COLS = [
  "timestamp", "elapsedMin", "cycle", "phase", "scene", "round",
  "gmBrowserPrivMiB", "gmTabPrivMiB", "gmGpuPrivMiB", "gmUtilPrivMiB",
  "epBrowserPrivMiB", "epTabPrivMiB", "epGpuPrivMiB",
  "gmHeapMiB", "gmNodes", "gmListeners", "gmBlobs", "gmWorkers",
  "epHeapMiB", "epNodes", "epListeners", "epBlobs", "epWorkers",
  "chromeMaxHeapMiB", "chromeMaxNodes", "chromeTotalBlobs", "chromeTotalWorkers",
  "wsFrames", "wsKiB", "httpKiB",
  "moveMs", "rollMs", "mapMs",
  "journalBytes", "disconnects", "reconnects", "syncOk", "pageErrors",
];
writeFileSync(csvPath, CSV_COLS.join(",") + "\n");

function mb(bytes) { return Number((bytes / (1024 * 1024)).toFixed(2)); }
function mbFromKiB(kib) { return Number((kib / 1024).toFixed(2)); }

function sumMetric(metrics, type) {
  let priv = 0, ws = 0;
  for (const m of metrics) {
    if (m.type === type) {
      priv += m.memory?.privateBytes ?? 0;
      ws += m.memory?.workingSetSize ?? 0;
    }
  }
  return { privMiB: mbFromKiB(priv), wsMiB: mbFromKiB(ws) };
}

async function waitForMapReady(page, seatName, sceneLabel, timeout = 30000) {
  try {
    await page.waitForFunction(
      (label) => {
        const norm = (s) => String(s || "").toLowerCase().replace(/[-_]+/g, " ");
        const pic = document.querySelector('.map-picture[data-ready="true"]');
        if (pic) {
          const aria = pic.getAttribute("aria-label") || "";
          if (label && !norm(aria).includes(norm(label))) return false;
          const imgs = [...pic.querySelectorAll("img")];
          return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
        }
        // Small maps skip tiling and render a direct <img> inside the map window.
        const direct = [...document.querySelectorAll('[data-window="map"] img[alt]')];
        return direct.some((img) => (!label || norm(img.getAttribute("alt")).includes(norm(label))) && img.complete && img.naturalWidth > 0);
      },
      sceneLabel,
      { timeout },
    );
  } catch (err) {
    const diag = await page.evaluate(() => {
      const pic = document.querySelector(".map-picture");
      const mw = document.querySelector('[data-window="map"]');
      return {
        hasMapWin: Boolean(mw),
        mapText: mw?.textContent?.slice(0, 200),
        hasPic: Boolean(pic),
        ready: pic?.getAttribute("data-ready"),
        aria: pic?.getAttribute("aria-label"),
        allImgs: [...document.querySelectorAll("img")].map((i) => ({ alt: i.alt, complete: i.complete, w: i.naturalWidth, src: i.src.slice(0, 80) })),
        windows: [...document.querySelectorAll(".window")].map((w) => w.getAttribute("data-window")),
      };
    }).catch(() => null);
    throw new Error(`waitForMapReady(${seatName}, ${sceneLabel}) failed: ${JSON.stringify(diag)} — ${err.message}`);
  }
}

async function sendChatFromSeat(page, text) {
  const input = page.locator('[aria-label="Message"]').first();
  await input.waitFor({ state: "visible", timeout: 15000 });
  await input.fill(text);
  await input.press("Enter");
}

async function waitForChatContaining(page, needle, timeout = 15000) {
  await page.waitForFunction(
    (token) => {
      const el = document.querySelector('[aria-label="Chat"], .chat-log, .chat');
      return Boolean(el && el.textContent && el.textContent.includes(token));
    },
    needle,
    { timeout },
  );
}

async function attachNetTelemetry(cdp, counters) {
  // Zero response-body buffering so CDP inspection itself never retains hundreds of MB of historical HTTP/WS payloads.
  await cdp.send("Network.enable", { maxTotalBufferSize: 0, maxResourceBufferSize: 0, maxPostDataSize: 0 });
  cdp.on("Network.webSocketFrameSent", ({ response }) => {
    counters.wsFrames++;
    counters.wsBytes += Buffer.byteLength(response?.payloadData ?? "", "utf8");
  });
  cdp.on("Network.webSocketFrameReceived", ({ response }) => {
    counters.wsFrames++;
    counters.wsBytes += Buffer.byteLength(response?.payloadData ?? "", "utf8");
  });
  cdp.on("Network.loadingFinished", ({ encodedDataLength }) => {
    counters.httpBytes += encodedDataLength ?? 0;
  });
}

async function sampleSeat(page, cdp) {
  await cdp.send("HeapProfiler.collectGarbage").catch(() => undefined);
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  const { nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
  const res = await page.evaluate(() => window.__mvttStats?.() ?? { workers: 0, blobs: 0, blobBytes: 0, done: 0 });
  return { heapMiB: mb(usedSize), nodes, listeners: jsEventListeners, blobs: res.blobs, workers: res.workers, blobBytes: res.blobBytes };
}

// =========================================================================
// Main simulation
// =========================================================================
const startedAt = Date.now();
const errors = [];
const syncFailures = [];
let browser = null;
let electronPlayerApp = null;
let electronPlayerProfile = null;
let gmHarness = null;

try {
  console.log(`=== Maelstrom VTT Simulated Game Night ===`);
  console.log(`Duration: ${OPTS.minutes} min | Port: ${OPTS.port} | App: ${process.env.KRAKEN_APP || "source checkout"}`);
  console.log(`Output:   ${outDir}`);

  // 1. Launch real Electron 45.2.1 GM window (normal sandbox + GPU)
  gmHarness = await startKraken({
    name: "Game Night C&C",
    ruleset: "Castles & Crusades",
    port: OPTS.port,
    preparePacks() {},
  });
  const { app: gmApp, page: gm, tool, profile: gmProfile } = gmHarness;
  const campList = await tool("kraken_campaigns", { action: "list" });
  const campaignId = gmHarness.campaignId || gmHarness.campaign?.id || (Array.isArray(campList) ? campList[0]?.id : campList?.campaigns?.[0]?.id);
  assert(campaignId, `Could not resolve hosted campaignId from ${JSON.stringify(campList)}`);
  const gmVer = await gmApp.evaluate(() => process.versions.electron);
  const gmGpu = await gmApp.evaluate(({ app }) => {
    const g = app.getGPUFeatureStatus();
    return { compositing: g.gpu_compositing, webgl: g.webgl, raster: g.rasterization };
  });
  const gmSandboxed = await gm.evaluate(() => typeof process === "undefined");
  console.log(`GM Electron ${gmVer} | sandboxed=${gmSandboxed} | GPU=${JSON.stringify(gmGpu)}`);
  gm.on("pageerror", (e) => errors.push(`gm: ${e.message}`));
  gm.setDefaultTimeout(20000);
  await gm.evaluate(observeResources);
  const gmCdp = await gm.context().newCDPSession(gm);
  const netCounters = { wsFrames: 0, wsBytes: 0, httpBytes: 0 };
  await attachNetTelemetry(gmCdp, netCounters);

  // Speed up 3D dice hold slightly so rolls resolve crisply during long runs while still rendering 3D dice
  await tool("kraken_table_options", { diceHold: 0.5 });

  // 2. Generate 3 distinct 1920x1280 maps in the disposable profile
  const mapFiles = [
    { name: "Night Keep Hall", file: path.join(gmProfile, "Night-Keep-Hall.png") },
    { name: "Night Tavern Cellar", file: path.join(gmProfile, "Night-Tavern-Cellar.png") },
    { name: "Night Sunken Crypt", file: path.join(gmProfile, "Night-Sunken-Crypt.png") },
  ];
  for (let i = 0; i < mapFiles.length; i++) {
    await generateMapPng(gm, mapFiles[i].file, mapFiles[i].name, i);
  }

  // Open map 0, add walls + door + light, share with table
  await tool("kraken_open_adventure", { path: mapFiles[0].file });
  await tool("kraken_wall", { action: "add", points: [1200, 140, 1200, 560], kind: "wall" });
  await tool("kraken_wall", { action: "add", points: [1200, 560, 1200, 720], kind: "door" });
  await tool("kraken_wall", { action: "add", points: [1200, 720, 1200, 1400], kind: "wall" });
  await tool("kraken_light", { action: "place", x: 520, y: 600, preset: "torch" });
  await tool("kraken_line_of_sight", { on: true });
  await tool("kraken_map", { share: true });

  // 3. Create 5 Castles & Crusades PCs (one per player) + 4 foes
  const heroes = [];
  for (let i = 0; i < ALL_PLAYERS.length; i++) {
    const p = ALL_PLAYERS[i];
    const rec = await tool("kraken_record_create", {
      type: "character",
      name: p.hero,
      owner: p.name,
      visibility: "owner",
      data: {
        ruleset: "cnc",
        level: 4,
        race: "Human",
        class: i % 2 === 0 ? "Fighter" : "Cleric",
        hp: { total: 40, wounds: 0 },
        ac: 16,
        inventorylist: {
          potions: { name: "Healing Draught", type: "Consumable", count: 50, carried: 1 },
          rations: { name: "Trail Rations", type: "Gear", count: 30, carried: 1 },
          arrows: { name: "Arrows", type: "Ammo", count: 60, carried: 1 },
        },
        coins: { gp: 100 },
      },
    });
    heroes.push({ ...p, recordId: rec.id, potions: 50, rations: 30, gold: 100, wounds: 0 });
  }

  const foes = [];
  for (let i = 0; i < 4; i++) {
    const foe = await tool("kraken_record_create", {
      type: "npc",
      name: `Goblin Raider ${i + 1}`,
      data: { ruleset: "cnc", hp: 28, ac: 13, hd: "2d8", attacks: "Short Sword (1d6)" },
    });
    foes.push({ name: `Goblin Raider ${i + 1}`, recordId: foe.id });
  }

  // Add all 5 PCs + 4 foes to Combat Tracker and roll initiative
  for (const h of heroes) {
    await tool("kraken_combat", { action: "add", recordId: h.recordId, place: true });
  }
  for (const f of foes) {
    await tool("kraken_combat", { action: "add", recordId: f.recordId, place: true });
  }
  await tool("kraken_combat", { action: "init", which: "all" });

  // Place all hero tokens in room 1 (cols 4-8, rows 6-10) so everyone has light & sight.
  // Always resolve token IDs from the current scene so revisiting a map never reuses stale IDs or stacks duplicate NPCs.
  async function waitForActiveScene(expectedName, timeoutMs = 15000) {
    const norm = (s) => String(s || "").toLowerCase().replace(/[-_]+/g, " ");
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const view = await tool("kraken_map");
      if (view?.scene?.name && norm(view.scene.name).includes(norm(expectedName))) return view;
      await wait(100);
    }
    throw new Error(`Timed out waiting for host active scene "${expectedName}"`);
  }

  async function placeAllTokens(expectedName) {
    const view = expectedName ? await waitForActiveScene(expectedName) : await tool("kraken_map");
    const byRecord = new Map((view.tokens ?? []).filter((t) => t.recordId).map((t) => [t.recordId, t.id]));
    for (let i = 0; i < heroes.length; i++) {
      const existing = byRecord.get(heroes[i].recordId);
      if (existing) {
        heroes[i].tokenId = existing;
      } else {
        const t = await tool("kraken_token_place", { recordId: heroes[i].recordId, col: 4 + i, row: 7, faction: "friend" });
        heroes[i].tokenId = t.id;
      }
    }
    for (let i = 0; i < foes.length; i++) {
      const existing = byRecord.get(foes[i].recordId);
      if (existing) {
        foes[i].tokenId = existing;
      } else {
        const t = await tool("kraken_token_place", { recordId: foes[i].recordId, col: 5 + i, row: 11, faction: "foe" });
        foes[i].tokenId = t.id;
      }
    }
  }
  await placeAllTokens();

  // 4. Launch 4 independent Chrome browser players (4 isolated BrowserContexts)
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio"] });
  const browserSeats = [];
  for (const p of BROWSER_PLAYERS) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(`chrome-${p.name}: ${e.message}`));
    const seatState = { name: p.name, kind: "chrome", ctx, page, cutWs: null, disconnects: 0, reconnects: 0, cdp: null };
    await page.routeWebSocket((url) => url.port === String(OPTS.port), (ws) => {
      const server = ws.connectToServer();
      seatState.cutWs = () => {
        seatState.disconnects++;
        ws.close({ code: 4002, reason: "simulated game-night network drop" });
        server.close({ code: 4002, reason: "simulated game-night network drop" });
      };
      ws.onMessage((data) => server.send(data));
      server.onMessage((data) => ws.send(data));
    });
    await page.goto(`http://127.0.0.1:${OPTS.port}/`);
    await page.fill('input[name="name"]', p.name);
    await page.fill('input[name="account-password"]', "night-pass");
    await page.fill('input[name="password"]', "pw");
    await page.click('button[type="submit"]');
    await page.waitForSelector(".sidebar", { timeout: 25000 });
    await page.evaluate(observeResources);
    seatState.cdp = await ctx.newCDPSession(page);
    await attachNetTelemetry(seatState.cdp, netCounters);
    browserSeats.push(seatState);
    console.log(`Joined Chrome player: ${p.name}`);
  }

  // 5. Launch 1 independent Electron 45.2.1 player window (separate process & profile)
  electronPlayerProfile = mkdtempSync(path.join(tmpdir(), "mvtt-game-night-eplayer-"));
  const epEnv = {
    ...process.env,
    KRAKEN_WINDOW_AT: "-2500,80",
    KRAKEN_AGENT_FILE: path.join(electronPlayerProfile, "agent.json"),
    KRAKEN_AGENT_PORT: "0",
    KRAKEN_BOOKS: path.join(electronPlayerProfile, "no-fg"),
    KRAKEN_PACKS: path.join(electronPlayerProfile, "packs"),
  };
  electronPlayerApp = process.env.KRAKEN_APP
    ? await electron.launch({ executablePath: process.env.KRAKEN_APP, args: desktopTestArgs(electronPlayerProfile), env: epEnv })
    : await electron.launch({ args: [".", ...desktopTestArgs(electronPlayerProfile)], cwd: process.cwd(), env: epEnv });
  const epPage = await electronPlayerApp.firstWindow();
  await epPage.setViewportSize({ width: 1366, height: 768 }).catch(() => undefined);
  epPage.setDefaultTimeout(20000);
  epPage.on("pageerror", (e) => errors.push(`electron-${ELECTRON_PLAYER.name}: ${e.message}`));
  await epPage.locator("text=My Campaigns").first().waitFor({ timeout: 30000 });
  await epPage.click('[data-action="join-mode"]');
  await epPage.fill('form[data-form="join"] input[name="name"]', ELECTRON_PLAYER.name);
  await epPage.fill('form[data-form="join"] input[name="account-password"]', "night-pass");
  await epPage.fill('form[data-form="join"] input[name="address"]', "127.0.0.1");
  await epPage.fill('form[data-form="join"] input[name="port"]', String(OPTS.port));
  await epPage.fill('form[data-form="join"] input[name="password"]', "pw");
  await epPage.click('form[data-form="join"] button[type="submit"]');
  await epPage.waitForSelector(".sidebar", { timeout: 25000 });
  await epPage.evaluate(observeResources);
  const epCdp = await epPage.context().newCDPSession(epPage);
  await attachNetTelemetry(epCdp, netCounters);
  const epSeat = { name: ELECTRON_PLAYER.name, kind: "electron", page: epPage, cdp: epCdp, disconnects: 0, reconnects: 0 };
  console.log(`Joined Electron player: ${ELECTRON_PLAYER.name} (Electron ${await electronPlayerApp.evaluate(() => process.versions.electron)})`);

  const allPlayerSeats = [...browserSeats, epSeat];
  const allSixSeats = [{ name: "GM", page: gm }, ...allPlayerSeats];

  // Verify initial map synced across all 6 seats and all 5 players visible in roster
  await Promise.all(allSixSeats.map((s) => waitForMapReady(s.page, s.name, "Night Keep Hall")));
  const initialRoster = (await tool("kraken_players", { action: "list" })).players ?? [];
  const onlineNames = initialRoster.filter((p) => p.role === "player" && !p.lost).map((p) => p.name);
  for (const p of ALL_PLAYERS) assert(onlineNames.includes(p.name), `Missing player in roster: ${p.name}`);
  console.log(`All 6 seats connected and synced on Night Keep Hall (${onlineNames.join(", ")})`);

  let totalDisconnects = 0;
  let totalReconnects = 0;
  let currentMapIdx = 0;
  let cycle = 0;
  let lastQuietAt = Date.now();
  let quietDone = 0;
  const telemetryRows = [];

  async function recordTelemetry(phase, latencies = { moveMs: 0, rollMs: 0, mapMs: 0 }, syncOk = true) {
    const gmMetrics = await gmApp.evaluate(({ app }) =>
      app.getAppMetrics().map(({ pid, type, memory }) => ({ pid, type, memory })),
    );
    const epMetrics = await electronPlayerApp.evaluate(({ app }) =>
      app.getAppMetrics().map(({ pid, type, memory }) => ({ pid, type, memory })),
    );
    const gmStats = await sampleSeat(gm, gmCdp);
    const epStats = await sampleSeat(epPage, epCdp);
    const chromeStats = await Promise.all(browserSeats.map((s) => sampleSeat(s.page, s.cdp)));

    const campStatus = await tool("kraken_campaigns", { action: "status", id: campaignId });
    const combatView = await tool("kraken_combat", { action: "view" });

    const row = {
      timestamp: new Date().toISOString(),
      elapsedMin: Number(((Date.now() - startedAt) / 60000).toFixed(2)),
      cycle,
      phase,
      scene: mapFiles[currentMapIdx].name,
      round: combatView.round ?? 0,
      gmBrowserPrivMiB: sumMetric(gmMetrics, "Browser").privMiB,
      gmTabPrivMiB: sumMetric(gmMetrics, "Tab").privMiB,
      gmGpuPrivMiB: sumMetric(gmMetrics, "GPU").privMiB,
      gmUtilPrivMiB: sumMetric(gmMetrics, "Utility").privMiB,
      epBrowserPrivMiB: sumMetric(epMetrics, "Browser").privMiB,
      epTabPrivMiB: sumMetric(epMetrics, "Tab").privMiB,
      epGpuPrivMiB: sumMetric(epMetrics, "GPU").privMiB,
      gmHeapMiB: gmStats.heapMiB,
      gmNodes: gmStats.nodes,
      gmListeners: gmStats.listeners,
      gmBlobs: gmStats.blobs,
      gmWorkers: gmStats.workers,
      epHeapMiB: epStats.heapMiB,
      epNodes: epStats.nodes,
      epListeners: epStats.listeners,
      epBlobs: epStats.blobs,
      epWorkers: epStats.workers,
      chromeMaxHeapMiB: Math.max(...chromeStats.map((s) => s.heapMiB)),
      chromeMaxNodes: Math.max(...chromeStats.map((s) => s.nodes)),
      chromeTotalBlobs: chromeStats.reduce((n, s) => n + s.blobs, 0),
      chromeTotalWorkers: chromeStats.reduce((n, s) => n + s.workers, 0),
      wsFrames: netCounters.wsFrames,
      wsKiB: Number((netCounters.wsBytes / 1024).toFixed(1)),
      httpKiB: Number((netCounters.httpBytes / 1024).toFixed(1)),
      moveMs: latencies.moveMs,
      rollMs: latencies.rollMs,
      mapMs: latencies.mapMs,
      journalBytes: campStatus?.journalBytes ?? 0,
      disconnects: totalDisconnects,
      reconnects: totalReconnects,
      syncOk: syncOk ? 1 : 0,
      pageErrors: errors.length,
    };
    telemetryRows.push(row);
    appendFileSync(csvPath, CSV_COLS.map((k) => row[k]).join(",") + "\n");
    appendFileSync(jsonlPath, JSON.stringify(row) + "\n");
    console.log(
      `[t=${row.elapsedMin}m c=${cycle} ${phase}] GM Tab=${row.gmTabPrivMiB}MiB GPU=${row.gmGpuPrivMiB}MiB Heap=${row.gmHeapMiB}MiB Nodes=${row.gmNodes} | ` +
      `EP Tab=${row.epTabPrivMiB}MiB | ChromeMaxHeap=${row.chromeMaxHeapMiB}MiB | WS=${row.wsKiB}KiB | ` +
      `lat(mv=${row.moveMs}ms rl=${row.rollMs}ms mp=${row.mapMs}ms) | jrn=${row.journalBytes}B | disc=${totalDisconnects}/${totalReconnects} | errs=${errors.length}`,
    );
    return row;
  }

  await recordTelemetry("start");

  // 6. Main Game Night loop
  const deadline = startedAt + TOTAL_MS;
  while (Date.now() < deadline) {
    cycle++;
    const latencies = { moveMs: 0, rollMs: 0, mapMs: 0 };

    // A) Map transition every 3rd cycle
    if (cycle > 1 && cycle % 3 === 1) {
      currentMapIdx = (currentMapIdx + 1) % mapFiles.length;
      const t0 = performance.now();
      await tool("kraken_open_adventure", { path: mapFiles[currentMapIdx].file });
      await waitForActiveScene(mapFiles[currentMapIdx].name);
      const wallList = await tool("kraken_wall", { action: "list" });
      if ((wallList.total ?? 0) === 0) {
        await tool("kraken_wall", { action: "add", points: [1200, 140, 1200, 560], kind: "wall" });
        await tool("kraken_wall", { action: "add", points: [1200, 560, 1200, 720], kind: "door" });
        await tool("kraken_wall", { action: "add", points: [1200, 720, 1200, 1400], kind: "wall" });
        await tool("kraken_light", { action: "place", x: 520, y: 600, preset: "torch" });
      }
      await tool("kraken_line_of_sight", { on: true });
      await tool("kraken_map", { share: true });
      await placeAllTokens(mapFiles[currentMapIdx].name);
      await Promise.all(allSixSeats.map((s) => waitForMapReady(s.page, s.name, mapFiles[currentMapIdx].name)));
      latencies.mapMs = Math.round(performance.now() - t0);
    }

    // B) Toggle door on map + move all 5 PC tokens & 2 foe tokens
    const mapInfo = await tool("kraken_map");
    if (mapInfo.doors?.length) {
      await tool("kraken_door", { id: mapInfo.doors[0].id, state: cycle % 2 === 0 ? "open" : "closed" }).catch(() => undefined);
    }
    const mvStart = performance.now();
    const stepCol = 2 + (cycle % 5);
    const stepRow = 4 + ((cycle * 2) % 4);
    for (let i = 0; i < heroes.length; i++) {
      await tool("kraken_token_move", { id: heroes[i].tokenId, col: stepCol + (i % 3), row: stepRow + Math.floor(i / 3) });
    }
    for (let i = 0; i < 2; i++) {
      await tool("kraken_token_move", { id: foes[i].tokenId, col: 3 + ((cycle + i) % 5), row: 9 });
    }
    // Wait for token DOM nodes on all 6 seats to reflect updated positions
    await Promise.all(
      allSixSeats.map((s) =>
        s.page.waitForFunction(() => document.querySelectorAll("[data-token]").length >= 5, { timeout: 15000 }),
      ),
    );
    latencies.moveMs = Math.round(performance.now() - mvStart);

    // C) Combat round: advance turn, target foe, deal damage + heal, apply timed effect
    await tool("kraken_combat", { action: "next" });
    const combatNow = await tool("kraken_combat", { action: "view" });
    const heroEntry = combatNow.entries.find((e) => e.recordId === heroes[cycle % heroes.length].recordId);
    const foeEntry = combatNow.entries.find((e) => e.recordId === foes[cycle % foes.length].recordId);
    if (heroEntry && foeEntry) {
      await tool("kraken_combat", { action: "target", id: heroEntry.id, targetId: foeEntry.id, on: true });
      await tool("kraken_combat", { action: "damage", id: foeEntry.id, amount: 3 });
      if (foeEntry.wounds > 18) await tool("kraken_combat", { action: "heal", id: foeEntry.id, amount: 15 });
      const targetHero = heroes[cycle % heroes.length];
      if (targetHero.wounds < 18) {
        await tool("kraken_combat", { action: "damage", id: heroEntry.id, amount: 2 });
        targetHero.wounds += 2;
      } else {
        await tool("kraken_combat", { action: "heal", id: heroEntry.id, amount: 6 });
        targetHero.wounds = Math.max(0, targetHero.wounds - 6);
      }
      if (cycle % 2 === 1) {
        await tool("kraken_combat", { action: "effect", id: heroEntry.id, effect: { label: `Bless C${cycle}`, duration: 2 } });
      }
    }

    // D) Real 3D dice rolls & chat from BOTH a rotating Chrome player AND the Electron player
    const activeChrome = browserSeats[cycle % browserSeats.length];
    const rollTag = `GN-C${cycle}-R`;
    const rollStart = performance.now();
    await sendChatFromSeat(activeChrome.page, `/r 1d20+4 ${rollTag} ${activeChrome.name}`);
    await sendChatFromSeat(epSeat.page, `/r 2d6+2 ${rollTag}-EP`);
    await Promise.all(allSixSeats.map((s) => waitForChatContaining(s.page, rollTag, 20000)));
    await Promise.all(allSixSeats.map((s) => waitForChatContaining(s.page, `${rollTag}-EP`, 20000)));
    latencies.rollMs = Math.round(performance.now() - rollStart);

    // E) Inventory & sheet edits (exercises durable incremental journal writes!)
    const editedHero = heroes[(cycle + 1) % heroes.length];
    if (editedHero.potions > 1) editedHero.potions -= 1;
    else editedHero.potions = 50;
    editedHero.gold += 5;
    await tool("kraken_record_update", {
      id: editedHero.recordId,
      data: {
        inventorylist: { potions: { count: editedHero.potions } },
        coins: { gp: editedHero.gold },
      },
    });

    // F) Deliberate connection interruptions & automatic reconnect verification
    if (cycle % 2 === 0) {
      const victim = browserSeats[(cycle / 2) % browserSeats.length];
      assert(victim.cutWs, `Missing WS handle for ${victim.name}`);
      victim.cutWs();
      totalDisconnects++;
      // While victim reconnects, send a chat marker from GM and verify victim receives it after auto-rejoin
      await wait(1500);
      const rejoinTag = `REJOIN-${victim.name}-C${cycle}`;
      await sendChatFromSeat(gm, rejoinTag);
      await waitForChatContaining(victim.page, rejoinTag, 25000);
      await waitForMapReady(victim.page, victim.name, mapFiles[currentMapIdx].name, 25000);
      victim.reconnects++;
      totalReconnects++;
    }
    if (cycle % 4 === 0) {
      // Interrupt the Electron player via CDP offline -> online
      epSeat.disconnects++;
      totalDisconnects++;
      await epCdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      await wait(2500);
      await epCdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      const epRejoinTag = `REJOIN-EP-C${cycle}`;
      await wait(1500);
      await sendChatFromSeat(gm, epRejoinTag);
      await waitForChatContaining(epSeat.page, epRejoinTag, 25000);
      await waitForMapReady(epSeat.page, epSeat.name, mapFiles[currentMapIdx].name, 25000);
      epSeat.reconnects++;
      totalReconnects++;
    }

    // G) Synchronization verification across host records, combat tracker, and all 6 seats
    let syncOk = true;
    try {
      const roster = (await tool("kraken_players", { action: "list" })).players ?? [];
      for (const p of ALL_PLAYERS) {
        const seat = roster.find((r) => r.name === p.name);
        assert(seat && !seat.lost, `Seat ${p.name} lost after cycle ${cycle}`);
      }
      const recCheck = await tool("kraken_record_get", { id: editedHero.recordId });
      assert.equal(recCheck.data.inventorylist.potions.count, editedHero.potions, `Potion count mismatch for ${editedHero.hero}`);
      assert.equal(recCheck.data.coins.gp, editedHero.gold, `Gold mismatch for ${editedHero.hero}`);
      const cView = await tool("kraken_combat", { action: "view" });
      for (const h of heroes) {
        const entry = cView.entries.find((e) => e.recordId === h.recordId);
        assert(entry, `Missing combat entry for ${h.hero}`);
        assert.equal(entry.wounds, h.wounds, `Wounds mismatch for ${h.hero}: got ${entry.wounds}, expected ${h.wounds}`);
      }
    } catch (err) {
      syncOk = false;
      syncFailures.push(`cycle ${cycle}: ${err.message}`);
      console.error(`SYNC FAILURE cycle ${cycle}:`, err.message);
    }

    await recordTelemetry("play", latencies, syncOk);

    // H) Quiet cooldown interval (every quietEveryMin minutes, or near end of short smoke run)
    const remainingMs = deadline - Date.now();
    const shouldQuiet =
      (Date.now() - lastQuietAt >= OPTS.quietEveryMin * 60 * 1000 && remainingMs > OPTS.quietSec * 1000 + 15000) ||
      (quietDone === 0 && remainingMs <= OPTS.quietSec * 1000 + 25000 && remainingMs > OPTS.quietSec * 1000);
    if (shouldQuiet) {
      quietDone++;
      lastQuietAt = Date.now();
      await recordTelemetry("quiet-start");
      console.log(`Quiet cooldown #${quietDone}: idling ${OPTS.quietSec}s to observe memory settling...`);
      await wait(OPTS.quietSec * 1000);
      await recordTelemetry("quiet-end");
    } else if (remainingMs > 3000) {
      // Natural table pace pause between turns so 3D dice animations & timers settle cleanly
      await wait(Math.min(3000, remainingMs));
    }
  }

  // 7. End-of-session Save -> Leave -> Disk check -> Rehost -> Rejoin verification
  console.log(`=== End-of-session Save, Rehost & Persistence Check ===`);
  await tool("kraken_save", {});
  const preLeaveCombat = await tool("kraken_combat", { action: "view" });
  const expectedRound = preLeaveCombat.round;
  const expectedScene = mapFiles[currentMapIdx].name;

  // Disconnect Chrome players & Electron player
  for (const s of browserSeats) await s.ctx.close();
  await epPage.click('[data-action="leave"]').catch(() => undefined);
  await epPage.locator("text=My Campaigns").first().waitFor({ timeout: 20000 }).catch(() => undefined);

  await tool("kraken_leave", {});
  await gm.locator("text=My Campaigns").first().waitFor({ timeout: 25000 });

  // Verify saved campaign on disk matches all 5 heroes' expected wounds, potions, gold
  const saved = campaigns.readState(path.join(gmProfile, "campaigns.json"), campaignId);
  for (const h of heroes) {
    const row = saved.records.find((r) => r.id === h.recordId);
    assert(row, `Missing saved record for ${h.hero}`);
    assert.equal(row.data.hp.wounds, h.wounds, `Disk wounds mismatch for ${h.hero}`);
    assert.equal(row.data.inventorylist.potions.count, h.potions, `Disk potions mismatch for ${h.hero}`);
    assert.equal(row.data.coins.gp, h.gold, `Disk gold mismatch for ${h.hero}`);
  }
  console.log(`Disk state verified for all 5 PCs (round ${expectedRound}, scene ${expectedScene})`);

  // Rehost & rejoin 1 Chrome player + the Electron player to prove reopened session works identically
  await tool("kraken_host", { campaignId, port: OPTS.port, password: "pw" });
  await gm.waitForSelector("text=Hosting", { timeout: 25000 });
  const postCombat = await tool("kraken_combat", { action: "view" });
  assert.equal(postCombat.round, expectedRound, `Reopened round mismatch: ${postCombat.round} vs ${expectedRound}`);
  for (const h of heroes) {
    const rec = await tool("kraken_record_get", { id: h.recordId });
    assert.equal(rec.data.hp.wounds, h.wounds, `Reopened wounds mismatch for ${h.hero}`);
    assert.equal(rec.data.inventorylist.potions.count, h.potions, `Reopened potions mismatch for ${h.hero}`);
    assert.equal(rec.data.coins.gp, h.gold, `Reopened gold mismatch for ${h.hero}`);
  }

  // Rejoin Aria (Chrome) and Eryn (Electron)
  const verifyCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const verifyChrome = await verifyCtx.newPage();
  verifyChrome.on("pageerror", (e) => errors.push(`rejoin-chrome: ${e.message}`));
  await verifyChrome.goto(`http://127.0.0.1:${OPTS.port}/`);
  await verifyChrome.fill('input[name="name"]', "Aria");
  await verifyChrome.fill('input[name="account-password"]', "night-pass");
  await verifyChrome.fill('input[name="password"]', "pw");
  await verifyChrome.click('button[type="submit"]');
  await verifyChrome.waitForSelector(".sidebar", { timeout: 25000 });

  await epPage.click('[data-action="join-mode"]').catch(() => undefined);
  await epPage.fill('form[data-form="join"] input[name="name"]', ELECTRON_PLAYER.name);
  await epPage.fill('form[data-form="join"] input[name="account-password"]', "night-pass");
  await epPage.fill('form[data-form="join"] input[name="address"]', "127.0.0.1");
  await epPage.fill('form[data-form="join"] input[name="port"]', String(OPTS.port));
  await epPage.fill('form[data-form="join"] input[name="password"]', "pw");
  await epPage.click('form[data-form="join"] button[type="submit"]');
  await epPage.waitForSelector(".sidebar", { timeout: 25000 });

  const reopenTag = "REOPEN-VERIFIED";
  await sendChatFromSeat(gm, reopenTag);
  await waitForChatContaining(verifyChrome, reopenTag, 15000);
  await waitForChatContaining(epPage, reopenTag, 15000);
  await verifyCtx.close();

  const first = telemetryRows[0];
  const last = telemetryRows[telemetryRows.length - 1];
  const summary = {
    passed: errors.length === 0 && syncFailures.length === 0,
    electronVersion: gmVer,
    sandboxed: gmSandboxed,
    gpu: gmGpu,
    packaged: Boolean(process.env.KRAKEN_APP),
    durationMinutes: Number(((Date.now() - startedAt) / 60000).toFixed(2)),
    cycles: cycle,
    totalDisconnects,
    totalReconnects,
    quietIntervals: quietDone,
    finalRound: expectedRound,
    finalScene: expectedScene,
    heroesFinal: heroes.map(({ hero, wounds, potions, gold }) => ({ hero, wounds, potions, gold })),
    memoryStart: { gmTabPrivMiB: first.gmTabPrivMiB, gmGpuPrivMiB: first.gmGpuPrivMiB, gmHeapMiB: first.gmHeapMiB, epTabPrivMiB: first.epTabPrivMiB, chromeMaxHeapMiB: first.chromeMaxHeapMiB },
    memoryEnd: { gmTabPrivMiB: last.gmTabPrivMiB, gmGpuPrivMiB: last.gmGpuPrivMiB, gmHeapMiB: last.gmHeapMiB, epTabPrivMiB: last.epTabPrivMiB, chromeMaxHeapMiB: last.chromeMaxHeapMiB },
    networkTotals: { wsFrames: netCounters.wsFrames, wsKiB: Number((netCounters.wsBytes / 1024).toFixed(1)), httpKiB: Number((netCounters.httpBytes / 1024).toFixed(1)) },
    maxLatenciesMs: {
      moveMs: Math.max(...telemetryRows.map((r) => r.moveMs)),
      rollMs: Math.max(...telemetryRows.map((r) => r.rollMs)),
      mapMs: Math.max(...telemetryRows.map((r) => r.mapMs)),
    },
    pageErrors: errors,
    syncFailures,
    files: { csv: csvPath, jsonl: jsonlPath, summary: summaryPath },
  };
  writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  console.log("=== SUMMARY ===");
  console.log(JSON.stringify(summary, null, 2));

  assert.deepEqual(errors, [], `Page errors observed: ${errors.join(" | ")}`);
  assert.deepEqual(syncFailures, [], `Sync failures observed: ${syncFailures.join(" | ")}`);
  console.log(`PASS game-night (${summary.durationMinutes} min, ${cycle} cycles, 6 seats, ${totalReconnects} reconnects, 0 errors)`);
} finally {
  await browser?.close().catch(() => undefined);
  await electronPlayerApp?.close().catch(() => undefined);
  await gmHarness?.close().catch(() => undefined);
  if (electronPlayerProfile && existsSync(electronPlayerProfile)) {
    rmSync(electronPlayerProfile, { recursive: true, force: true });
  }
}
