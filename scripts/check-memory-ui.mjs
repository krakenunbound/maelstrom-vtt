// Observe real Chromium resources without exposing test hooks in the game.
// Heap totals are diagnostic only. Live blob URLs and workers are deterministic.
import assert from "node:assert/strict";
import { once } from "node:events";
import { connect } from "node:net";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { dumpRendererMemory } from "./lib/renderer-memory.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

function observe() {
  const urls = new Map();
  const make = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = blob => {
    const url = make(blob);
    urls.set(url, { type: blob.type, size: blob.size });
    return url;
  };
  URL.revokeObjectURL = url => { urls.delete(url); revoke(url); };
  let workers = 0, levels = 0, done = 0;
  window.Worker = class extends Worker {
    constructor(url, options) {
      super(url, options);
      if (!String(url).startsWith("blob:")) return;
      this.watched = true;
      workers++;
      this.addEventListener("message", ({ data }) => {
        if (data.kind === "level") levels++;
        if (data.kind === "done") done++;
      });
    }
    terminate() {
      if (this.watched) workers--;
      this.watched = false;
      super.terminate();
    }
  };
  window.mapStats = () => {
    const refs = [...urls.values()];
    return { workers, levels, done, blobs: refs.length, bytes: refs.reduce((n, b) => n + b.size, 0) };
  };
}

process.env.KRAKEN_WINDOW_QUIET = "1";
const visits = Number(process.env.MVTT_MEMORY_VISITS || 5);
const trace = process.env.MVTT_MEMORY_PROFILE === "1";
const checkpoints = new Set(["return-1", "return-25", "return-50", "return-100", "return-" + visits, "idle", "pressure", "settled"]);
assert(Number.isSafeInteger(visits) && visits >= 5, "MVTT_MEMORY_VISITS needs at least five visits");
const port = 47496;
const { app, page: gm, tool, profile, close } = await startKraken({ name: "Map memory", port, preparePacks() {} });
const errors = [];
let browser, player;
try {
  console.log("Electron", await app.evaluate(() => process.versions.electron), profile);
  console.log("Graphics", await app.evaluate(({ app }) => {
    const gpu = app.getGPUFeatureStatus();
    return { compositing: gpu.gpu_compositing, webgl: gpu.webgl, raster: gpu.rasterization };
  }));
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio"] });
  player = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const seats = [gm, player];
  for (const seat of seats) {
    seat.on("pageerror", e => errors.push(e.message));
    seat.setDefaultTimeout(12000);
  }
  await player.goto(`http://127.0.0.1:${port}/`);
  await player.fill('[name="name"]', "Test Player");
  await player.fill('[name="account-password"]', "test-pass");
  await player.fill('[name="password"]', "pw");
  await player.click('button[type="submit"]');
  await player.locator(".sidebar").waitFor();
  // The fixture uses a built-in picture. The local GM can reuse the build's
  // file, while a browser player must still receive it through their seat.
  const art = await Promise.all(seats.map(async seat => {
    await seat.waitForFunction(() => document.querySelector("img.emblem.decal")?.naturalWidth > 0);
    return seat.locator("img.emblem.decal").evaluate(img => {
      const url = new URL(img.src);
      return { size: [img.naturalWidth, img.naturalHeight], protocol: url.protocol,
        route: url.pathname, authorized: url.searchParams.has("token") };
    });
  }));
  assert.deepEqual(art[0].size, art[1].size);
  assert.equal(art[0].protocol, "file:");
  assert.match(art[0].route, /\/decals\//);
  assert.equal(art[0].authorized, false);
  assert.equal(art[1].route, "/decal/file");
  assert(art[1].authorized);
  const sessions = await Promise.all(seats.map(async seat => {
    await seat.evaluate(observe);
    return seat.context().newCDPSession(seat);
  }));
  const report = async stage => {
    const stats = await Promise.all(seats.map(async (seat, i) => {
      const cdp = sessions[i];
      await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize, backingStorageSize } = await cdp.send("Runtime.getHeapUsage");
      const { documents, nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
      return { ...await seat.evaluate(() => window.mapStats()), heap: usedSize, backingStorageSize, documents, nodes, jsEventListeners };
    }));
    // A working set includes shared rendering buffers. Report it separately
    // from private bytes and the JavaScript heap, without hard RAM thresholds.
    const processes = await app.evaluate(({ app }) => app.getAppMetrics().map(({ pid, type, memory }) => ({
      pid, type, workingSetKiB: memory.workingSetSize, privateKiB: memory.privateBytes,
    })));
    let native;
    if (trace && checkpoints.has(stage)) {
      const pid = await app.evaluate(({ BrowserWindow }, url) =>
        BrowserWindow.getAllWindows().find(w => w.webContents.getURL() === url)?.webContents.getOSProcessId(), gm.url());
      assert(pid, "missing GM window");
      native = await dumpRendererMemory(sessions[0], pid, profile, stage);
    }
    console.log(JSON.stringify({ stage, gm: stats[0], player: stats[1], processes, native }));
    return stats;
  };
  // Different images prevent a single scene or HTTP cache hit from masquerading as switches.
  const files = [];
  for (let i = 0; i < 8; i++) {
    const path = join(profile, `Memory-${i}.png`);
    const png = await gm.evaluate(i => {
      const c = document.createElement("canvas");
      c.width = 2304;
      c.height = 2048;
      const ctx = c.getContext("2d");
      ctx.fillStyle = `hsl(${i * 40}, 45%, 42%)`;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = "white";
      ctx.fillRect(100 * i, 180, 220, 350);
      return c.toDataURL("image/png").split(",")[1];
    }, i);
    writeFileSync(path, Buffer.from(png, "base64"));
    files.push(path);
  }
  await report("connected");
  for (let cycle = 1; cycle <= 6; cycle++) {
    await Promise.all(seats.map(async seat => {
      const toggle = seat.locator('[data-launch="settings"]');
      const settings = seat.locator('.window[data-window="settings"]');
      await toggle.click();
      await settings.waitFor({ state: "visible" });
      await toggle.click();
      await settings.waitFor({ state: "detached" });
    }));
    if (cycle === 2 || cycle === 6) await report("settings-" + cycle);
  }
  for (const [i, path] of files.entries()) {
    await tool("kraken_open_adventure", { path });
    // The test player has no token. Give them a visible map, including text.
    await tool("kraken_line_of_sight", { on: false });
    await tool("kraken_map", { share: true });
    await Promise.all(seats.map(seat => seat.waitForFunction(n => {
      const picture = document.querySelector('.map-picture[data-ready="true"]');
      const images = [...(picture?.querySelectorAll("img") ?? [])];
      return window.mapStats().done >= n && picture?.getAttribute("aria-label")?.includes(`Memory ${n - 1}`) &&
        images.length && images.every(img => img.complete && img.naturalWidth > 0);
    }, i + 1)));
    if (i === 1 || i === 7) {
      for (const stats of await report(`maps-${i + 1}`)) {
        assert.equal(stats.workers, 0, "no worker waiting after tile generation");
        assert(stats.blobs <= 37, "at most four nine-tile maps plus one local source");
      }
    }
  }
  // Undo an edit through the real map editor and check both rendered views.
  await gm.locator('[data-action="map-editor"]').click();
  await gm.locator('[data-edit-tab="text"]').click();
  const labels = seats.map(seat => seat.locator('[data-label-text="Memory check"]'));
  await tool("kraken_label", { action: "add", x: 1100, y: 900, text: "Memory check", hidden: false });
  await Promise.all(labels.map(label => label.waitFor({ state: "attached" })));
  await gm.locator('.map-editor button[aria-label="Undo"]').first().click();
  await Promise.all(labels.map(label => label.waitFor({ state: "detached" })));
  await gm.locator('[data-action="map-editor"]').click();
  console.log("Undo removed the label on the GM and player maps");
  await tool("kraken_leave");
  await gm.getByText("My Campaigns", { exact: true }).first().waitFor();
  await player.locator(".sidebar").waitFor({ state: "detached" });
  await Promise.all(seats.map(seat => seat.waitForFunction(() => !document.querySelector(".map-picture"))));
  const after = await report("left");
  assert.deepEqual(errors, []);
  for (const stats of after) {
    assert.equal(stats.blobs, 0, "leaving a table must release all map blobs");
    assert.equal(stats.workers, 0, "no map worker after leaving");
  }
  // Keep the same Electron renderer alive. A fresh window per visit would
  // hide session handlers which accidentally live for the life of the app.
  const again = await tool("kraken_campaign_create", { name: "Memory return", ruleset: "Ironsworn" });
  let previousClosed, warm;
  for (let visit = 1; visit <= visits; visit++) {
    const backdrop = visit === 1 ? await gm.locator("canvas.backdrop-motes").elementHandle() : null;
    await tool("kraken_host", { campaignId: again.id, port, password: "pw" });
    await gm.locator("text=Hosting").first().waitFor();
    if (backdrop) {
      assert(await backdrop.evaluate(canvas => !canvas.isConnected && !canvas.width && !canvas.height),
        "the launcher must release its drawing surface on entering the table");
      await backdrop.dispose();
    }
    if (visit === 1 || visit === visits) {
      await gm.waitForFunction(path => {
        const img = document.querySelector("img.emblem.decal");
        return img?.naturalWidth > 0 && new URL(img.src).pathname === path;
      }, art[0].route);
    }
    await previousClosed;
    if (visit === 1) await tool("kraken_open_adventure", { path: files[visit] });
    await gm.waitForFunction(n => window.mapStats().done >= 8 + n + Number(n > 2) &&
      Boolean(document.querySelector('.map-picture[data-ready="true"]')), visit);
    // A slow connection keeps stop() pending. Closing the old campaign must
    // never release the new campaign's saver or lock.
    if (visit === 1) {
      const slow = connect(port, "127.0.0.1");
      await once(slow, "connect");
      slow.on("error", () => {});
      slow.setTimeout(3000, () => slow.destroy());
      slow.write("GET / HTTP/1.1\r\nHost: localhost\r\n");
      previousClosed = new Promise(resolve => slow.once("close", resolve));
    }
    if (visit === 2) {
      await tool("kraken_open_adventure", { path: files[visit] });
      await gm.waitForFunction(() => window.mapStats().done >= 11);
    }
    await tool("kraken_leave");
    await gm.getByText("My Campaigns", { exact: true }).first().waitFor();
    await gm.locator(".map-picture").waitFor({ state: "detached" });
    await gm.waitForFunction(() => !document.querySelector(".sidebar") && !window.mapStats().workers);
    const [stats] = await report("return-" + visit);
    assert.equal(stats.blobs, 0);
    assert.equal(stats.workers, 0);
    if (visit === 2) warm = stats;
    if (visit === visits) {
      assert(stats.nodes < warm.nodes + 200, "a table DOM tree survived each exit");
      assert(stats.jsEventListeners < warm.jsEventListeners + 80, "table listeners accumulated");
    }
  }
  if (trace) {
    await gm.waitForTimeout(12000);
    await report("idle");
    await sessions[0].send("Memory.simulatePressureNotification", { level: "critical" });
    await gm.waitForTimeout(5000);
    await report("pressure");
    // The compositor can evict pictures well after the pressure sample.
    await gm.waitForTimeout(65000);
    await report("settled");
  }
  if (process.env.KRAKEN_HEAP_SNAPSHOT) {
    const cdp = sessions[0];
    const chunks = [];
    cdp.on("HeapProfiler.addHeapSnapshotChunk", ({ chunk }) => chunks.push(chunk));
    await cdp.send("HeapProfiler.takeHeapSnapshot", { captureNumericValue: true });
    writeFileSync(join(profile, "after.heapsnapshot"), chunks.join(""));
  }
  assert.deepEqual(errors, []);
} catch (error) {
  for (const [label, seat] of [["gm", gm], ["player", player]]) {
    if (!seat) continue;
    console.log(label, await seat.evaluate(() => [window.mapStats?.(), document.querySelector(".map-picture")?.outerHTML.slice(0, 220)]).catch(() => null));
    await seat.screenshot({ path: join(profile, label + ".png") }).catch(() => {});
  }
  console.log(errors);
  throw error;
} finally {
  await browser?.close();
  await close();
}
