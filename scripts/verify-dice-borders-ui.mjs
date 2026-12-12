// Run after npm run build. Follow the actual die on a player's WebGL canvas,
// independently of the physics recordings checked in check-dice-rails.ts.
import "./loopback.mjs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { once } from "node:events";
import { chromium } from "playwright-core";
import WebSocket from "ws";
import { createTableServer } from "../electron/tableServer.cjs";
import { CHROME } from "./lib/chrome.mjs";

function observeDice() {
  // Keep the finished frame readable between the renderer and the test's
  // animation callback. Only the isolated test page gets this WebGL setting.
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options, ...rest) {
    if (type === "webgl2") options = { ...options, preserveDrawingBuffer: true };
    return context.call(this, type, options, ...rest);
  };
  localStorage.setItem("kraken-dice-quality", "light");
  const sample = document.createElement("canvas");
  const w = 480, h = 270;
  sample.width = w;
  sample.height = h;
  const ctx = sample.getContext("2d", { willReadFrequently: true });
  function tick() {
    requestAnimationFrame(tick);
    const track = window.diceTrack;
    if (!track) return;
    const layer = document.querySelector(".dice-layer");
    if (!Number(layer.dataset.onTable) || layer.dataset.landedAt !== track.before) return;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(layer.querySelector("canvas"), 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    let nearest = Infinity;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] < 210) continue; // ignore translucent effects and shadows
      const x = (i >> 2) % w, y = Math.floor((i >> 2) / w);
      const distance = track.edge === "left" ? x : track.edge === "right" ? w - 1 - x : track.edge === "top" ? y : h - 1 - y;
      nearest = Math.min(nearest, distance);
    }
    track.samples.push(nearest);
  }
  requestAnimationFrame(tick);
}

const server = createTableServer({ ruleset: "Worldbuilding", webRoot: resolve("dist") });
let browser, gm;
try {
  const { port, hostToken } = await server.listen({ port: 0, password: "" });
  gm = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await once(gm, "open");
  const send = message => gm.send(JSON.stringify(message));
  const joined = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Test GM could not join")), 5000);
    gm.on("message", data => {
      const msg = JSON.parse(data);
      if (msg.type === "ok" || msg.type === "no") clearTimeout(timer);
      if (msg.type === "ok") resolve();
      if (msg.type === "no") reject(new Error(msg.reason));
    });
  });
  send({ type: "join", name: "GM", hostToken });
  await joined;
  send({ type: "table-options", options: { revealGmRolls: true, diceHold: 0.5 } });

  browser = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-webgl"] });
  const page = await browser.newPage({ viewport: { width: 1160, height: 680 } });
  page.setDefaultTimeout(15000);
  await page.addInitScript(observeDice);
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
  await page.locator("input[name=name]").fill("Observer");
  const password = page.locator("input[name=account-password]");
  if (await password.count()) await password.fill("edge-test-password");
  await page.getByRole("button", { name: /Take your seat/i }).click();
  await page.waitForSelector(".dice-layer canvas", { state: "attached" });

  async function roll(edge, vx, vy) {
    await page.evaluate(edge => {
      const before = document.querySelector(".dice-layer").dataset.landedAt;
      window.diceTrack = { before, edge, samples: [] };
    }, edge);
    send({ type: "roll", formula: "1d20", label: edge, throw: { x: 0.5, y: 0.5, vx, vy },
      look: { theme: "classic", body: "#ba4141", ink: "#ffffff", effect: "none", material: "plastic" } });
    if (edge === "resize") {
      await page.waitForFunction(() => window.diceTrack.samples.length >= 2);
      await page.setViewportSize({ width: 750, height: 830 });
    }
    await page.waitForFunction(() => {
      const { landedAt, onTable } = document.querySelector(".dice-layer").dataset;
      return landedAt !== window.diceTrack.before && onTable === "0";
    });
    if (edge === "warmup") return;
    const samples = await page.evaluate(() => window.diceTrack.samples);
    assert(samples.length >= 3 && samples.every(Number.isFinite), edge + " lost the die before landing");
    if (edge !== "resize") {
      const nearest = Math.min(...samples);
      assert(nearest < 30, edge + " throw did not get near the border");
      assert(samples.slice(samples.indexOf(nearest) + 1).some(d => d > nearest + 12), edge + " throw did not rebound");
    }
    console.log("ok", edge, samples.length, "visible frames");
  }
  await roll("warmup", 0.3, -0.4); // compile the shaders before measuring
  await roll("left", -1.15, 0);
  await roll("right", 1.15, 0);
  await roll("top", 0, -2);
  await roll("bottom", 0, 2);
  await roll("resize", 0, -2);
} finally {
  gm?.close();
  await browser?.close();
  await server.stop();
}
