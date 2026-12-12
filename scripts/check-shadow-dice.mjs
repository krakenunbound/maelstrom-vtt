// Verifies Shadow Dice for secret / behind-the-screen / Dice Tower rolls and
// confirms Nat 20 / Nat 1 crit/fumble audio stays silent on hidden rolls while
// still announcing on open public rolls.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import WebSocket from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const ARTIFACTS_DIR = process.argv[2] || "";

// Minimal mock sound store with Critical Hit, Fumble, and weapon Crit/Fumble folders.
function createMockSounds() {
  const files = [
    "sfx/Effects/Critical Hit/crit.wav",
    "sfx/Effects/Fumble/fumble.wav",
    "sfx/Weapons/Sword/Attack/swing.wav",
    "sfx/Weapons/Sword/Crit/sword_crit.wav",
    "sfx/Weapons/Sword/Fumble/sword_fumble.wav",
  ];
  return {
    list: () => files.map((id) => ({ id, folder: id.split("/").slice(0, -1).join("/") })),
    has: (id) => files.includes(id),
    pick: (folder) => {
      const id = files.find((f) => f.startsWith(`${folder}/`));
      return id ? { id } : null;
    },
    file: () => null,
    triggers: () => [],
  };
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const inbox = [];
    const waiters = [];
    ws.on("message", (raw) => {
      const msg = JSON.parse(String(raw));
      inbox.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(msg)) {
          const w = waiters.splice(i, 1)[0];
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
    });
    ws.on("open", () =>
      resolve({
        ws,
        inbox,
        send: (obj) => ws.send(JSON.stringify(obj)),
        clear: () => {
          inbox.length = 0;
        },
        waitFor: (pred, ms = 3000) => {
          const hit = inbox.find(pred);
          if (hit) return Promise.resolve(hit);
          return new Promise((res, rej) => {
            const stack = new Error().stack;
            const timer = setTimeout(() => rej(new Error(`Timed out waiting for WS message. Inbox: ${JSON.stringify(inbox)}\n${stack}`)), ms);
            waiters.push({ pred, resolve: res, timer });
          });
        },
        close: () => ws.close(),
      }),
    );
    ws.on("error", reject);
  });
}

async function runProtocolChecks() {
  const srv = createTableServer({
    ruleset: "D&D 5E",
    webRoot: path.resolve("dist"),
    sounds: createMockSounds(),
  });
  const { port, hostToken } = await srv.listen({ port: 0, password: "" });
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const gm = await connectWs(wsUrl);
  const ann = await connectWs(wsUrl);
  const bob = await connectWs(wsUrl);

  try {
    gm.send({ type: "join", name: "GM", role: "dm", hostToken });
    await gm.waitFor((m) => m.type === "ok");
    ann.send({ type: "join", name: "Ann", role: "player" });
    await ann.waitFor((m) => m.type === "ok");
    bob.send({ type: "join", name: "Bob", role: "player" });
    await bob.waitFor((m) => m.type === "ok");

    // Configure behind-the-screen GM rolls AND soundHidden="all" to prove crit/fumble are STILL blocked!
    gm.send({ type: "table-options", options: { revealGmRolls: false, soundHidden: "all", soundRepeat: 0 } });
    await new Promise((r) => setTimeout(r, 150));

    // TEST 1: GM behind-the-screen Nat 20 attack -> Shadow roll to players, ZERO crit sound, ZERO leaked value
    gm.clear();
    ann.clear();
    bob.clear();
    srv.agent.dice.force([20]);
    gm.send({ type: "roll", formula: "1d20", label: "[ATTACK] Longsword" });
    const gmNat20 = await gm.waitFor((m) => m.type === "chat" && m.roll);
    const annShadow20 = await ann.waitFor((m) => m.type === "shadow-roll");
    const bobShadow20 = await bob.waitFor((m) => m.type === "shadow-roll");
    await new Promise((r) => setTimeout(r, 150));

    assert.equal(gmNat20.secret, true, "GM behind-the-screen roll must be marked secret");
    assert.ok(!gmNat20.sound || !/(Critical Hit|\/Crit\/|\/Fumble\b)/i.test(gmNat20.sound), `Hidden Nat 20 must NOT trigger crit sound (got: ${gmNat20.sound})`);
    assert.deepEqual(annShadow20.sides, [20], "Ann must receive shadow-roll with [20]");
    assert.deepEqual(bobShadow20.sides, [20], "Bob must receive shadow-roll with [20]");
    assert.deepEqual(Object.keys(annShadow20).filter((k) => !["type", "sides", "throw"].includes(k)), [], "Shadow-roll must NEVER leak extra fields");
    assert.equal(ann.inbox.filter((m) => m.type === "chat" && m.roll).length, 0, "Ann must NOT receive the secret chat roll");
    assert.equal(bob.inbox.filter((m) => m.type === "chat" && m.roll).length, 0, "Bob must NOT receive the secret chat roll");

    // TEST 2: GM behind-the-screen Nat 1 attack -> Shadow roll to players, ZERO fumble sound
    gm.clear();
    ann.clear();
    bob.clear();
    srv.agent.dice.force([1]);
    gm.send({ type: "roll", formula: "1d20", label: "[ATTACK] Longsword" });
    const gmNat1 = await gm.waitFor((m) => m.type === "chat" && m.roll);
    const annShadow1 = await ann.waitFor((m) => m.type === "shadow-roll");
    assert.ok(!gmNat1.sound || !/(Critical Hit|\/Crit\/|\/Fumble\b)/i.test(gmNat1.sound), `Hidden Nat 1 must NOT trigger fumble sound (got: ${gmNat1.sound})`);
    assert.deepEqual(annShadow1.sides, [20], "Ann must receive shadow-roll for Nat 1");

    // TEST 3: Player Ann rolls a forced Nat 20 into Dice Tower -> GM sees result silently (no crit sound), Bob sees shadow-roll only!
    gm.clear();
    ann.clear();
    bob.clear();
    srv.agent.dice.force([20]);
    ann.send({ type: "roll", formula: "1d20", label: "[ATTACK] Longsword", tower: true });
    const gmTower = await gm.waitFor((m) => m.type === "chat" && m.roll);
    const bobTowerShadow = await bob.waitFor((m) => m.type === "shadow-roll");
    const annTowerLine = await ann.waitFor((m) => m.type === "chat" && m.tower);
    await new Promise((r) => setTimeout(r, 150));

    assert.equal(gmTower.secret, true, "Dice tower roll must be secret");
    assert.equal(gmTower.roll.total, 20, "GM must see forced Nat 20 from Dice Tower");
    assert.ok(!gmTower.sound || !/(Critical Hit|\/Crit\/|\/Fumble\b)/i.test(gmTower.sound), `Dice tower Nat 20 must NEVER trigger crit sound (got: ${gmTower.sound})`);
    assert.deepEqual(bobTowerShadow.sides, [20], "Bob must receive shadow dice shape [20] for Ann's Dice Tower roll");
    assert.equal(bob.inbox.filter((m) => m.type === "chat" && m.roll).length, 0, "Bob must never see Ann's Dice Tower roll result");
    assert.equal(annTowerLine.roll, undefined, "Ann's tower confirmation line must not include the result");

    // TEST 3B: Multi-die Dice Tower roll (2d6+1d20) -> Bob sees exact shapes [6, 6, 20]
    gm.clear();
    ann.clear();
    bob.clear();
    ann.send({ type: "roll", formula: "2d6+1d20", label: "Stealth", tower: true });
    const bobMultiShadow = await bob.waitFor((m) => m.type === "shadow-roll");
    assert.deepEqual(bobMultiShadow.sides, [6, 6, 20], "Bob must receive shadow dice shapes [6, 6, 20]");

    // TEST 4: Open public roll -> NO shadow-roll, Crit & Fumble sounds STILL fire normally!
    gm.send({ type: "table-options", options: { revealGmRolls: true, soundRepeat: 0 } });
    await new Promise((r) => setTimeout(r, 120));
    gm.clear();
    ann.clear();
    bob.clear();
    srv.agent.dice.force([20]);
    gm.send({ type: "roll", formula: "1d20", label: "[ATTACK] Longsword" });
    const openNat20 = await ann.waitFor((m) => m.type === "chat" && m.roll);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(openNat20.sound && /(Critical Hit|\/Crit\/)/i.test(openNat20.sound), `Open Nat 20 must trigger crit sound (got: ${openNat20.sound})`);
    assert.equal(ann.inbox.filter((m) => m.type === "shadow-roll").length, 0, "Open roll must NOT send shadow-roll");

    gm.clear();
    ann.clear();
    srv.agent.dice.force([1]);
    gm.send({ type: "roll", formula: "1d20", label: "[ATTACK] Longsword" });
    const openNat1 = await ann.waitFor((m) => m.type === "chat" && m.roll);
    assert.ok(openNat1.sound && /Fumble/i.test(openNat1.sound), `Open Nat 1 must trigger fumble sound (got: ${openNat1.sound})`);

    console.log("PASS: Protocol zero-leak Shadow Dice & silent behind-the-screen Nat 20/Nat 1 verified!");
  } finally {
    gm.close();
    ann.close();
    bob.close();
    await srv.stop();
  }
}

async function runBrowserProof() {
  const srv = createTableServer({
    ruleset: "Apeira Astra",
    webRoot: path.resolve("dist"),
    sounds: createMockSounds(),
  });
  const { port, hostToken } = await srv.listen({ port: 0, password: "" });
  const browser = await chromium.launch({
    executablePath: fs.existsSync(CHROME) ? CHROME : EDGE,
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  const gmWs = await connectWs(`ws://127.0.0.1:${port}/ws`);
  try {
    gmWs.send({ type: "join", name: "GM", role: "dm", hostToken });
    await gmWs.waitFor((m) => m.type === "ok");
    gmWs.send({ type: "table-options", options: { revealGmRolls: false, diceHold: 6 } });
    await new Promise((r) => setTimeout(r, 150));

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
    await page.locator("input[name='name']").fill("PlayerAnn");
    const pw = page.locator("input[name='account-password']");
    if (await pw.count()) await pw.fill("secretpass123");
    await page.getByRole("button", { name: /Take your seat/i }).click();
    await page.waitForSelector(".dice-layer", { state: "attached", timeout: 10000 });
    await new Promise((r) => setTimeout(r, 800));

    // GM rolls 2d20 + 2d6 behind the screen!
    gmWs.send({ type: "roll", formula: "2d20+2d6", label: "Hidden Ambush" });

    // Wait for shadow throw to trigger in PlayerAnn's DiceLayer
    await page.waitForFunction(() => Number(document.querySelector(".dice-layer")?.getAttribute("data-shadow-throws") || 0) >= 1, null, { timeout: 8000 });

    // Wait briefly so shadow dice are clearly visible mid-table / resting on the tabletop, then screenshot!
    await page.waitForFunction(() => document.querySelector(".dice-layer")?.getAttribute("data-landed") === "shadow", null, { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 350));

    if (ARTIFACTS_DIR) {
      fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
      const shotPath = path.join(ARTIFACTS_DIR, "shadow_dice_proof.png");
      await page.screenshot({ path: shotPath });
      console.log(`SCREENSHOT: ${shotPath}`);
    }

    const state = await page.evaluate(() => {
      const el = document.querySelector(".dice-layer");
      return {
        shadowThrows: el?.getAttribute("data-shadow-throws"),
        landed: el?.getAttribute("data-landed"),
        onTable: el?.getAttribute("data-on-table"),
      };
    });
    assert.equal(state.shadowThrows, "1", "DiceLayer must record 1 shadow throw");
    assert.equal(state.landed, "shadow", "DiceLayer landed dataset must be 'shadow', never a rolled number");
    console.log("PASS: Live browser 3D Shadow Dice rendering verified!", state);
  } finally {
    gmWs.close();
    await browser.close();
    await srv.stop();
  }
}

await runProtocolChecks();
await runBrowserProof();
process.exit(0);
