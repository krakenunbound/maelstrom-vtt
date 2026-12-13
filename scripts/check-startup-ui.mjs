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

// Poll on frames, not the automation library's increasingly long retry
// intervals. Sample completed scripts (including shared dependencies) after
// the control has a layout box and a chance to paint.
async function measure(page, start, selector) {
  if (selector) {
    await page.waitForFunction(css => {
      const el = document.querySelector(css);
      return el && el.getClientRects().length && getComputedStyle(el).visibility === "visible";
    }, selector);
  }
  const data = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const scripts = performance.getEntriesByType("resource").filter(e => /\.js$/.test(new URL(e.name).pathname));
    const sum = key => scripts.reduce((n, e) => n + e[key], 0);
    return { js: sum("decodedBodySize"), encoded: sum("encodedBodySize"),
      scripts: scripts.map(e => e.name.split("/").pop()) };
  });
  return { ms: Math.round(performance.now() - start), ...data };
}

// Fail requests only in this disposable browser. A player should be able to
// resubmit the same form and reopen a failed window without losing the table.
async function checkInterruptedLoads(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(15000);
  let offline = true;
  let sockets = 0;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("websocket", () => sockets++);
  await page.route(/\/tabletop-[^/]+\.js$/, route => offline ? route.abort() : route.continue());
  await page.route(/\/CombatTracker-[^/]+\.js$/, route => route.abort(), { times: 1 });
  await page.goto(url);
  await page.fill('[name="name"]', "Recovery player");
  await page.fill('[name="account-password"]', "test-pass");
  await page.fill('[name="password"]', "pw");
  const join = page.locator('button[type="submit"]');
  await join.click();
  await page.getByText("Could not load the tabletop.", { exact: false }).waitFor();
  assert.equal(sockets, 0, "claimed a seat without a tabletop");
  offline = false;
  await join.click();
  const combat = page.locator('.sidebar [data-launch="combat"]');
  await combat.click();
  await page.getByText("Could not load this panel.", { exact: false }).waitFor();
  await combat.click();
  await page.locator('[data-window="combat"]').waitFor({ state: "detached" });
  await combat.click();
  await page.locator(".combat-tracker").waitFor();
  assert.equal(sockets, 1, "panel failure reconnected the player");
  await page.reload();
  await page.locator("[data-signed-in]").waitFor();
  await page.fill('[name="password"]', "pw");
  await join.click();
  await page.locator(".sidebar").waitFor();
  assert.deepEqual(errors, []);
  await page.close();
}

async function visit(checkWindows) {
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
    stats.host = await measure(gm, host, ".sidebar");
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
    stats.login = await measure(player, navigation, '[name="name"]');
    assert(stats.login.js > 0, "missing player script measurements");
    assert(!stats.login.scripts.some(name => /^tabletop-/.test(name)), "table fetched before login interaction");
    await player.fill('[name="name"]', "Startup player");
    await player.fill('[name="account-password"]', "test-pass");
    await player.fill('[name="password"]', "pw");
    const joinStart = performance.now();
    await player.click('button[type="submit"]');
    stats.join = await measure(player, joinStart, ".sidebar");
    stats.join.fromNavigation = Math.round(performance.now() - navigation);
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
      if (page === player) stats[stage].fromNavigation = Math.round(performance.now() - navigation);
    }));
    const editor = performance.now();
    await gm.click('[data-action="map-editor"]');
    stats.editor = await measure(gm, editor, '[data-edit-tab="text"]');
    await gm.click('[data-action="map-editor"]');
    const settings = performance.now();
    await player.click('[data-launch="settings"]');
    stats.settings = await measure(player, settings, '[data-window="settings"] [data-setting="settings-search"]');
    await player.click('[data-launch="settings"]');
    const characters = performance.now();
    await gm.click('[data-launch="characters"]');
    stats.characters = await measure(gm, characters, '[data-action="new-character"]');
    // Without at least one asset the Ironsworn wizard shows only a hint.
    await tool("kraken_record_create", { type: "ironasset", name: "Test asset", visibility: "all", data: { category: "Path" } });
    const wizard = performance.now();
    await gm.click('[data-action="new-character"]');
    stats.wizard = await measure(gm, wizard, '[data-wizard="ironsworn"] [data-action="wizard-finish"]');
    if (checkWindows) {
      for (const [kind, selector] of [["combat", ".combat-tracker"], ["party", ".party-sheet"], ["sound", ".sound-window"], ["assets", ".assets-window"], ["theater", ".theater-window"]]) {
        const start = performance.now();
        await tool("kraken_windows", { action: "open", kind });
        stats[kind] = await measure(gm, start, selector);
        if (kind === "party") {
          const sheet = gm.locator(selector);
          await sheet.locator("[data-party-token]").waitFor();
          await sheet.getByRole("tab", { name: "Inventory" }).click();
          await sheet.locator("[data-party-stash]").waitFor();
          await sheet.getByRole("tab", { name: "Main" }).click();
          await sheet.locator("[data-party-token]").waitFor();
        }
        await tool("kraken_windows", { action: "close", kind });
        await gm.locator(selector).waitFor({ state: "detached" });
      }
      await checkInterruptedLoads(browser, player.url());
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ runtime, mbps, stats }));
  } finally {
    await browser?.close();
    await close();
  }
}

for (let run = 0; run < runs; run++) await visit(run === runs - 1);

// The ships window is available only in games that supply it.
const ships = await startKraken({ name: "Startup ships", ruleset: "Traveller", port, preparePacks() {} });
try {
  const start = performance.now();
  await ships.tool("kraken_windows", { action: "open", kind: "ships" });
  const opened = await measure(ships.page, start, "[data-ships]");
  console.log(JSON.stringify({ ships: opened }));
} finally {
  await ships.close();
}
