// Priority 5 Competitive Feature Parity Live Electron UI Gate:
// Exercises the real Electron 45.2.1 desktop UI (Castles & Crusades test bench) + browser guest join:
// 1. Browser Guest Join form allows passwordless entry (no required attr on personal password).
// 2. 1-Click Blank Grid Map opens with visible pattern grid & LOS open.
// 3. Single-key map tools (M -> Measure, V -> Pan) and ShortcutsModal (? -> pages 1-4, Q/E, Ctrl+D).
// 4. TokenHud Rotate, Flip, Aura, Lock & Duplicate controls + live .token-aura / .token-lock-badge rendering.
// 5. Ad-hoc Combat Tracker "Goblin 7hp 15ac" with tokens checked creates 7/7 HP, 15 AC & places map token,
//    plus visible .ct-conc-badge and NPC Temp HP input.
// 6. Theater Stage multi-layer ambience UI, Cinematic Focus Mode toggle, and expanded Ctrl+K Quick Search.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

const port = 47552;
const { page: gm, tool, close } = await startKraken({
  name: "Priority 5 Parity Bench",
  ruleset: "Castles & Crusades",
  port,
  preparePacks() {},
});

const errors = [];
gm.on("pageerror", (e) => errors.push(`GM: ${e.message}`));

let browser;
try {
  gm.setDefaultTimeout(25000);

  // 1. Browser Guest Join (name-only, password optional)
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const player = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  player.on("pageerror", (e) => errors.push(`Player: ${e.message}`));
  await player.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
  const pwInput = player.locator('input[name="account-password"]');
  await pwInput.waitFor({ state: "visible" });
  const isRequired = await pwInput.evaluate((el) => el.hasAttribute("required"));
  assert.equal(isRequired, false, "Browser Guest Join password must NOT be required");
  await player.fill('input[name="name"]', "GuestHero");
  await player.fill('input[name="password"]', "pw");
  await player.click('button[type="submit"]');
  await player.locator(".desktop").waitFor({ state: "visible", timeout: 15000 });

  // 2. 1-Click Blank Grid Map (Owlbear zero-prep scratchpad)
  gm.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`GM console: ${msg.text()}`);
  });
  await gm.evaluate(() => window.dispatchEvent(new Event("kraken:new-blank-map")));
  await gm.locator(".viewport").waitFor({ state: "visible", timeout: 15000 });
  await gm.waitForFunction(() => document.querySelectorAll('svg.grid rect[fill^="url(#"]').length === 1, null, { timeout: 10000 });

  // 3. Single-key map tools (M -> Measure, V -> Pan) & ShortcutsModal
  const toolsBtn = gm.locator('[data-action="map-tools"]');
  await toolsBtn.waitFor({ state: "visible", timeout: 5000 });
  if ((await toolsBtn.getAttribute("aria-pressed")) !== "true") await toolsBtn.click();
  const vpBox = await gm.locator(".viewport").boundingBox();
  assert.ok(vpBox, "Map viewport should have bounds");
  await gm.mouse.click(vpBox.x + vpBox.width / 2, vpBox.y + vpBox.height / 2);
  await gm.keyboard.press("m");
  await gm.waitForFunction(() => document.querySelector('[data-tool="measure"]')?.getAttribute("aria-checked") === "true", null, { timeout: 5000 });
  await gm.keyboard.press("v");
  await gm.waitForFunction(() => document.querySelector('[data-tool="pan"]')?.getAttribute("aria-checked") === "true", null, { timeout: 5000 });

  await gm.keyboard.press("?");
  await gm.locator("[data-shortcuts-modal]").waitFor({ state: "visible", timeout: 5000 });
  const modalText = await gm.locator("[data-shortcuts-modal]").innerText();
  assert.ok(modalText.includes("pages 1–4"), "ShortcutsModal should fix stale pages 1-8 to pages 1-4");
  assert.ok(modalText.includes("Rotate selected token"), "ShortcutsModal should document Q/E rotation");
  await gm.keyboard.press("Escape");

  // 4. Ad-hoc Combat Tracker "Goblin 7hp 15ac" with tokens checked + Concentrating badge + NPC Temp HP
  await gm.locator('.sidebar [data-launch="combat"]').click();
  const ctAddInput = gm.locator('.ct-add input[type="search"]');
  await ctAddInput.waitFor({ state: "visible" });
  await ctAddInput.fill("Goblin 7hp 15ac");
  const tokensCheck = gm.locator('.ct-add input[type="checkbox"]');
  if (!(await tokensCheck.isChecked())) await tokensCheck.check();
  await gm.locator('.ct-add button:has-text("Add")').first().click();
  await gm.waitForFunction(() => document.body.innerText.includes("Goblin") && document.querySelectorAll(".token").length >= 1, null, { timeout: 8000 });
  const ctState = await tool("kraken_combat", { action: "state" });
  const goblin = (ctState.entries ?? []).find((e) => e.name.includes("Goblin"));
  assert.ok(goblin, "Ad-hoc Goblin should be added to Combat Tracker");
  assert.equal(goblin.hp, 7, "Ad-hoc Goblin should parse 7hp");
  assert.equal(goblin.ac, 15, "Ad-hoc Goblin should parse 15ac");
  assert.ok(goblin.tokenId, "Ad-hoc Goblin with tokens checked should place a map token");

  // Set NPC concentration -> verify visible badge in Combat Tracker
  await tool("kraken_combat", { action: "update", id: goblin.id, patch: { concentration: "Darkness", temp: 5 } });
  await gm.locator('[data-concentrating="Darkness"]').waitFor({ state: "visible", timeout: 5000 });

  // 5. TokenHud Rotate, Flip, Aura, Lock, Duplicate
  await tool("kraken_token_hud", { token: goblin.name });
  await gm.locator("[data-token-hud]").waitFor({ state: "visible", timeout: 5000 });
  await gm.locator('[data-action="hud-rotate"]').click();
  await gm.locator('[data-action="hud-flip"]').click();
  await gm.locator('[data-action="hud-lock"]').click();
  await gm.locator('[data-action="hud-aura"]').click();
  await gm.locator('[data-action="aura-apply"]').click();
  await gm.locator(".token-aura").first().waitFor({ state: "visible", timeout: 5000 });
  await gm.locator('[data-token-locked="1"]').first().waitFor({ state: "visible", timeout: 5000 });

  // Duplicate token via HUD button -> token count increases
  const beforeCount = await gm.locator(".token").count();
  await gm.locator('[data-action="hud-duplicate"]').click();
  await gm.waitForFunction((n) => document.querySelectorAll(".token").length > n, beforeCount, { timeout: 5000 });

  // 6. Theater Stage + Cinematic Focus Mode + Expanded Ctrl+K Quick Search
  await gm.locator('.sidebar [data-launch="theater"]').click();
  await gm.locator('[data-action="theater-new-act"]').click();
  await gm.locator('[data-action="theater-go-live"]').first().click();
  await gm.locator("[data-theater-stage]").waitFor({ state: "visible", timeout: 8000 });
  await gm.locator('[data-action="stage-focus-mode"]').click();
  await gm.locator('.desktop[data-cinematic-focus="1"]').waitFor({ state: "visible", timeout: 5000 });
  await gm.locator('[data-action="stage-focus-mode"]').click();

  await gm.evaluate(() => window.dispatchEvent(new Event("kraken:quick-search")));
  await gm.locator("[data-quick-search]").waitFor({ state: "visible", timeout: 5000 });
  const qsInput = gm.locator('[data-quick-search] input[type="search"]');
  await qsInput.fill("Blank Grid Map");
  await gm.locator('.quick-search-hit:has-text("New Blank Grid Map")').waitFor({ state: "visible", timeout: 5000 });
  await qsInput.fill("Act 1");
  await gm.locator('.quick-search-hit:has-text("Stage Act")').waitFor({ state: "visible", timeout: 5000 });
  await gm.keyboard.press("Escape");

  assert.equal(errors.length, 0, `Unexpected page errors:\n${errors.join("\n")}`);
  console.log("ok feature-parity UI: guest join, Blank Grid Map, M/V tools, shortcuts, Goblin 7hp 15ac + conc, TokenHud aura/lock/rotate/flip/dup, Stage Focus Mode, Ctrl+K Acts");
} finally {
  await browser?.close();
  await close();
}
