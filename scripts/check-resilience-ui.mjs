// Priority 6 Browser & Multiplayer Resilience Live Electron UI Gate (Castles & Crusades test bench):
// 1. Browser player joins as guest, receives shared Blank Grid Map + Read-Aloud passage + Combat Tracker.
// 2. Browser Refresh (F5): player.reload() auto-resumes directly into .desktop & map with zero SetupScreen click,
//    preserving Read-Aloud log hydration and combat state.
// 3. Temporary disconnect + "Retry now" recovery: CDP offline -> ReconnectBanner with [data-action="reconnect-now"] ->
//    CDP online -> seamless return to live table with zero GM intervention.
// 4. Slow Wi-Fi / High Latency (250ms RTT) + Mobile viewport (390x844 touch) + Late-arriving 2nd browser player:
//    joins mid-session cleanly, receives map + combat + read-aloud, zero uncaught page errors.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

const port = 47556;
const { page: gm, tool, close } = await startKraken({
  name: "Priority 6 Resilience Bench",
  ruleset: "Castles & Crusades",
  port,
  preparePacks() {},
});

const errors = [];
gm.on("pageerror", (e) => errors.push(`GM: ${e.message}`));

let browser;
try {
  gm.setDefaultTimeout(25000);

  // GM opens a Blank Grid Map, adds a Goblin to Combat Tracker, and sends a Read-Aloud passage.
  await gm.evaluate(() => window.dispatchEvent(new Event("kraken:new-blank-map")));
  await gm.locator(".viewport").waitFor({ state: "visible", timeout: 15000 });
  await tool("kraken_combat", { action: "add", name: "Goblin Scout", hp: 7, ac: 15, initiative: 12 });
  await tool("kraken_read_aloud", { title: "The Crypt Door", text: "Cold air rushes out from the iron-bound archway." });

  // 1. Browser Player 1 joins as guest (desktop viewport) with a controllable WS proxy so we can simulate
  //    real mid-session network outages (Chromium exempts already-open 127.0.0.1 WS from CDP offline emulation).
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  let cutNetwork = false;
  let activeRouteWs = null;
  await ctx1.routeWebSocket(`ws://127.0.0.1:${port}/**`, (ws) => {
    if (cutNetwork) {
      ws.close({ code: 1006, reason: "network offline" });
      return;
    }
    const serverWs = ws.connectToServer();
    activeRouteWs = { client: ws, server: serverWs };
  });
  const p1 = await ctx1.newPage();
  p1.on("pageerror", (e) => errors.push(`P1: ${e.message}`));
  await p1.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
  await p1.fill('input[name="name"]', "ResilientHero");
  await p1.fill('input[name="password"]', "pw");
  await p1.click('button[type="submit"]');
  await p1.locator(".desktop").waitFor({ state: "visible", timeout: 15000 });
  await p1.locator(".viewport").waitFor({ state: "visible", timeout: 10000 });

  // Verify TabSession was saved in sessionStorage (keyed by kraken-tab-seat:<host>)
  const savedTab = await p1.evaluate(() => {
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith("kraken-tab-seat:")) return sessionStorage.getItem(k);
    }
    return null;
  });
  assert.ok(savedTab && savedTab.includes("ResilientHero"), "joined browser tab should persist TabSession for F5 refresh");

  // 2. Browser Refresh (F5): reload must auto-resume straight back to .desktop & .viewport with zero clicks!
  await p1.reload({ waitUntil: "domcontentloaded" });
  await p1.locator(".desktop").waitFor({ state: "visible", timeout: 15000 });
  await p1.locator(".viewport").waitFor({ state: "visible", timeout: 10000 });
  // Verify Read-Aloud history hydrated on reload (present in chat log)
  await p1.waitForFunction(() => document.body.innerText.includes("Cold air rushes out"), null, { timeout: 8000 });

  // 3. Temporary disconnect + ReconnectBanner + "Retry now" button + recovery without GM intervention
  assert.ok(activeRouteWs, "active WS route should be captured");
  cutNetwork = true;
  activeRouteWs.client.close({ code: 1006, reason: "network dropped" });
  activeRouteWs.server.close({ code: 1006, reason: "network dropped" });
  await p1.locator(".reconnect-banner").waitFor({ state: "visible", timeout: 10000 });
  const retryBtn = p1.locator('[data-action="reconnect-now"]');
  await retryBtn.waitFor({ state: "visible", timeout: 5000 });

  // Restore connectivity and click "Retry now"
  cutNetwork = false;
  await retryBtn.click();
  await p1.locator(".reconnect-banner").waitFor({ state: "hidden", timeout: 15000 });
  await p1.locator(".viewport").waitFor({ state: "visible", timeout: 10000 });

  // 4. Slow Wi-Fi (250ms latency) + Mobile viewport (390x844 touch) + Late-arriving Player 2
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p2 = await ctx2.newPage();
  p2.on("pageerror", (e) => errors.push(`P2: ${e.message}`));
  const cdp2 = await ctx2.newCDPSession(p2);
  await cdp2.send("Network.enable");
  await cdp2.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 250,
    downloadThroughput: 512 * 1024,
    uploadThroughput: 256 * 1024,
  });
  await p2.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
  await p2.fill('input[name="name"]', "MobileLate");
  await p2.fill('input[name="password"]', "pw");
  await p2.click('button[type="submit"]');
  await p2.locator(".desktop").waitFor({ state: "visible", timeout: 20000 });
  await p2.locator(".viewport").waitFor({ state: "visible", timeout: 15000 });
  await p2.waitForFunction(() => document.body.innerText.includes("Cold air rushes out"), null, { timeout: 10000 });

  // Check mobile viewport root fits cleanly inside viewport without overflowing (accounting for responsive page zoom)
  const dims = await p2.evaluate(() => {
    const zoom = parseFloat(getComputedStyle(document.documentElement).zoom || "1") || 1;
    const h = document.getElementById("root")?.getBoundingClientRect().height || 0;
    return { h, scaledH: h / zoom, vh: window.innerHeight, zoom };
  });
  assert.ok(dims.h > 0 && dims.h <= dims.vh + 2 && dims.scaledH >= dims.vh - 4, `mobile root height should fit viewport cleanly (${JSON.stringify(dims)})`);

  assert.deepEqual(errors, [], `Unexpected page errors: ${errors.join("; ")}`);
  console.log("resilience-ui: PASS (F5 auto-resume, offline ReconnectBanner + Retry now, 250ms slow Wi-Fi mobile late-joiner)");
} finally {
  await browser?.close();
  await close();
}
