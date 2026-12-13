// Run against a fresh source build. Timings include automation and process
// startup. Compare medians on the same machine, never a hard time limit.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

const runs = Number(process.env.MVTT_STARTUP_RUNS || 1);
const mbps = Number(process.env.MVTT_STARTUP_MBIT || 0);
assert(Number.isSafeInteger(runs) && runs > 0 && Number.isFinite(mbps) && mbps >= 0);
process.env.KRAKEN_WINDOW_QUIET = "1";
const port = 47498;

// Count all initial scripts, including Vite's shared dependencies. Resource
// timing only reports completed transfers, so sample after a paint.
async function measure(page, start) {
  const data = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const scripts = performance.getEntriesByType("resource").filter(e => /\.js$/.test(e.name));
    const sum = key => scripts.reduce((n, e) => n + e[key], 0);
    return { js: sum("decodedBodySize"), encoded: sum("encodedBodySize"),
      scripts: scripts.map(e => e.name.split("/").pop()) };
  });
  return { ms: Math.round(performance.now() - start), ...data };
}

async function visit() {
  const stats = {};
  const errors = [];
  const start = performance.now();
  let host, browser;
  const watch = page => {
    page.setDefaultTimeout(20000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", r => {
      if (r.request().resourceType() === "script" && !r.ok()) errors.push("script " + r.status());
    });
  };
  const { app, page: gm, profile, tool, close } = await startKraken({
    name: "Startup test", port, preparePacks() {},
    async onLauncher(page) {
      watch(page);
      stats.launcher = await measure(page, start);
    },
    beforeHost() { host = performance.now(); },
  });
  try {
    await gm.locator(".sidebar").waitFor();
    stats.host = await measure(gm, host);
    const runtime = await app.evaluate(({ app }) => ({
      electron: process.versions.electron, compositing: app.getGPUFeatureStatus().gpu_compositing,
    }));
    const file = join(profile, "Startup.png");
    const png = await gm.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 2304;
      c.height = 2048;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#164675";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = "#a9ba78";
      ctx.fillRect(120, 150, 640, 850);
      return c.toDataURL().split(",")[1];
    });
    writeFileSync(file, Buffer.from(png, "base64"));
    browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio"] });
    const player = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(player);
    if (mbps) {
      const cdp = await player.context().newCDPSession(player);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false, latency: 15, downloadThroughput: mbps * 125000, uploadThroughput: -1,
      });
    }
    const navigation = performance.now();
    await player.goto(`http://127.0.0.1:${port}/`, { waitUntil: "commit" });
    await player.locator('[name="name"]').waitFor();
    stats.login = await measure(player, navigation);
    await player.fill('[name="name"]', "Startup player");
    await player.fill('[name="account-password"]', "test-pass");
    await player.fill('[name="password"]', "pw");
    const joinStart = performance.now();
    await player.click('button[type="submit"]');
    await player.locator(".sidebar").waitFor();
    stats.join = await measure(player, joinStart);
    const mapStart = performance.now();
    await tool("kraken_open_adventure", { path: file });
    await tool("kraken_line_of_sight", { on: false });
    await tool("kraken_map", { share: true });
    await Promise.all([[gm, "gmMap"], [player, "playerMap"]].map(async ([page, stage]) => {
      await page.waitForFunction(() => {
        const tiles = document.querySelectorAll('.map-picture[data-ready="true"] img');
        return tiles.length && [...tiles].every(t => t.complete && t.naturalWidth > 0);
      });
      stats[stage] = await measure(page, mapStart);
    }));
    const editor = performance.now();
    await gm.click('[data-action="map-editor"]');
    await gm.locator('[data-edit-tab="text"]').waitFor();
    stats.editor = await measure(gm, editor);
    await gm.click('[data-action="map-editor"]');
    const settings = performance.now();
    await player.click('[data-launch="settings"]');
    await player.locator('[data-window="settings"] button').first().waitFor();
    stats.settings = await measure(player, settings);
    await player.click('[data-launch="settings"]');
    const characters = performance.now();
    await gm.click('[data-launch="characters"]');
    await gm.locator('[data-action="new-character"]').first().waitFor();
    stats.characters = await measure(gm, characters);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ runtime, mbps, stats }));
  } finally {
    await browser?.close();
    await close();
  }
}

for (let run = 0; run < runs; run++) await visit();
