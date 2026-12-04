// A player's own Getting started (src/ui/GettingStarted.tsx PlayerGettingStarted), apart from the GM's:
//  - a test player in Chrome gets the player's card (five player steps) and never the GM's steps;
//  - the GM's screen keeps the GM's card, never the player's;
//  - the player's steps tick from what that player does: a character handed to them, their token on a shared map,
//    a roll and a line in chat (another player's or the GM's do not count), their own theme;
//  - kept for that person (a reload keeps the ticks), closed with its X, shown again from Settings > You,
//    and its tour walks the player's own things (no GM tool).
import "./loopback.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import { _electron as electron, chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const profile = mkdtempSync(path.join(tmpdir(), "kraken-player-start-"));
const home = path.join(profile, "home");
// A map picture of Maelstrom's own.
const mapFile = path.resolve("games/basic-fantasy/maps/hobs-ford-mill-studio.webp");
const env = { ...process.env, KRAKEN_HOME: home, KRAKEN_AGENT_FILE: path.join(profile, "agent.json"), KRAKEN_AGENT_PORT: "0" };
const app = await electron.launch({ args: [".", "--mute-audio", `--user-data-dir=${profile}`], cwd: process.cwd(), env });
const page = await app.firstWindow();
await page.waitForSelector("text=My Campaigns");
const child = spawn(process.execPath, ["electron/agent/mcp-stdio.cjs"], { env, stdio: ["pipe", "pipe", "inherit"] });
const answers = new Map();
readline.createInterface({ input: child.stdout }).on("line", (line) => {
  const message = JSON.parse(line);
  answers.get(message.id)?.(message);
});
let nextId = 0;
function rpc(method, params) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 90000);
    answers.set(id, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}
async function tool(name, args = {}) {
  const result = await rpc("tools/call", { name, arguments: args });
  const text = result.content?.[0]?.text ?? "";
  if (result.isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text);
}

const failures = [];
const report = [];
page.on("pageerror", (error) => failures.push(`gm: ${error.message}`));
let browser = null;
try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
  const campaign = await tool("kraken_campaign_create", { name: "Player start", ruleset: "Worldbuilding" });
  const port = 47452;
  await tool("kraken_host", { campaignId: campaign.id, port, password: "pw" });
  await page.waitForSelector("text=Hosting");

  browser = await chromium.launch({ args: ["--mute-audio"], executablePath: CHROME, headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const seat = await context.newPage();
  seat.on("pageerror", (error) => failures.push(`player: ${error.message}`));
  const join = async () => {
    await seat.goto(`http://127.0.0.1:${port}/`);
    // Back again, the sign-in is kept: only the table's password is asked.
    await seat.locator('input[name="password"]').waitFor();
    if (await seat.locator('input[name="name"]').isVisible()) {
      await seat.fill('input[name="name"]', "Ann");
      await seat.fill('input[name="account-password"]', "test-pass");
    }
    await seat.fill('input[name="password"]', "pw");
    await seat.click('button[type="submit"]');
    await seat.waitForSelector(".sidebar");
  };
  await join();

  // 1. The player's card: player steps only. The GM's card stays on the GM's screen.
  const card = seat.locator("aside.getting-started[data-player-start]");
  await card.waitFor();
  const steps = await card.locator("[data-step]").evaluateAll((items) => items.map((item) => item.getAttribute("data-step")));
  assert(steps.join() === "character,token,roll,chat,look", `the player's steps: ${steps}`);
  assert((await seat.locator('aside.getting-started:not([data-player-start])').count()) === 0, "no GM card on the player's screen");
  assert((await seat.locator('[data-step="invite"], [data-step="book"], [data-step="fight"], [data-step="campaign"]').count()) === 0, "no GM step on the player's screen");
  await page.waitForSelector("aside.getting-started:not([data-player-start])");
  assert((await page.locator("aside.getting-started[data-player-start]").count()) === 0, "no player card on the GM's screen");
  report.push(`the player's card (${steps.join(", ")}), the GM's card on the GM's screen only`);

  const done = async (step) => (await card.locator(`[data-step="${step}"]`).getAttribute("data-done")) !== null;
  const until = async (step, what) => {
    for (let wait = 0; wait < 60 && !(await done(step)); wait++) await seat.waitForTimeout(150);
    assert(await done(step), `${what}: the ${step} step did not tick`);
  };

  // 2. Someone else's words and rolls do not tick it.
  await tool("kraken_chat_send", { text: "Welcome, all." });
  await tool("kraken_roll", { formula: "1d20" });
  await seat.waitForTimeout(800);
  assert(!(await done("chat")) && !(await done("roll")), "the GM's chat and roll do not tick the player's steps");

  // 3. A character handed to the player; their token on a shared map.
  const pip = await tool("kraken_record_create", { type: "character", name: "Pip" });
  await tool("kraken_characters", { action: "give", id: pip.id, owner: "Ann" });
  await until("character", "a character handed to the player");
  await tool("kraken_open_adventure", { path: mapFile });
  // The picture becomes the table's scene a moment after it opens.
  for (let wait = 0; ; wait++) {
    const shared = await tool("kraken_map", { share: true }).then(() => true, (error) => (wait < 40 ? false : Promise.reject(error)));
    if (shared) break;
    await seat.waitForTimeout(250);
  }
  await tool("kraken_token_place", { recordId: pip.id, col: 0, row: 0 });
  await until("token", "the player's token on a shared map");
  // The GM's roll above was still "landing" on the player's screen (headless: its dice never settle) while the map
  // changed: a map held back for the dice must not land later over the newer one (the token vanished after 4 s).
  await seat.waitForTimeout(5000);
  assert((await seat.locator(".token").count()) >= 1 && (await seat.locator(".map-blackout-hint").count()) === 0, "the player's token is still on the map 5 s later (no older map applied over it)");
  report.push("character and token ticked from what the GM gave the player; the token stays (no held-back older map lands over it)");
  // SHOT=<file.png>: the player's screen at full size, in the dark default and a light theme.
  if (process.env.SHOT) {
    await seat.setViewportSize({ width: 2560, height: 1440 });
    await seat.waitForTimeout(800);
    await seat.screenshot({ path: process.env.SHOT });
    await tool("kraken_table_options", { theme: "parchment" });
    await seat.waitForTimeout(1200);
    await seat.screenshot({ path: process.env.SHOT.replace(/\.png$/, "-light.png") });
    await tool("kraken_table_options", { theme: "" });
    await seat.setViewportSize({ width: 1600, height: 1000 });
  }

  // The card sits over the map and under every other window (never over a window's buttons): the windows the player
  // opened (Character Selection) are minimized to reach it, as a player would; the shared map stays.
  for (let n = 0; n < 10 && (await seat.locator('[data-window] [data-action="window-minimize"]:visible').count()); n++) await seat.locator('[data-window] [data-action="window-minimize"]:visible').first().click();

  // 4. The player's own roll and line.
  const entry = seat.locator('.chat-entry input[aria-label="Message"]');
  await entry.fill("/roll 1d20");
  await entry.press("Enter");
  await until("roll", "the player's /roll");
  await entry.fill("Hello, everyone");
  await entry.press("Enter");
  await until("chat", "the player's hello");
  report.push("roll and chat ticked by the player's own /roll and line");

  // 5. Make it yours: ticked by hand, and kept for that person (a reload keeps every tick).
  await card.locator('[data-action="getting-started-tick-look"]').click();
  // Every step done: the card puts itself away (as the GM's does).
  for (let wait = 0; wait < 40 && (await seat.locator("aside.getting-started").count()); wait++) await seat.waitForTimeout(150);
  assert((await seat.locator("aside.getting-started").count()) === 0, "all five done: the card goes away");
  await seat.waitForTimeout(800);
  await join();
  await seat.waitForTimeout(1500);
  assert((await seat.locator("aside.getting-started").count()) === 0, "after a reload it stays away (kept for that person)");
  report.push("look ticked by hand; all done, the card goes away and stays away after a reload");

  // 6. Shown again from Settings > You with every tick kept; closed with its X; the tour walks only the player's things.
  await seat.locator('[data-launch="settings"]').click();
  const show = seat.locator('[data-setting="player-getting-started-show"]');
  await show.waitFor();
  assert((await seat.locator('[data-setting="getting-started-show"]').count()) === 0, "the GM's Show the checklist is not in a player's Settings");
  await show.click();
  await seat.locator("aside.getting-started[data-player-start]").waitFor();
  assert((await seat.locator('aside.getting-started[data-player-start] [data-step][data-done]').count()) === 5, "shown again: all five ticks kept");
  assert((await seat.locator('aside.getting-started[data-player-start] .gs-all-done').count()) === 1, "shown again when all done: it says so");
  // Settings stands over the card (the card is under every window): tucked away to reach the card's X, then back.
  await seat.locator('[data-window="settings"] [data-action="window-minimize"]').click();
  await seat.locator('aside.getting-started[data-player-start] [data-action="getting-started-close"]').click();
  await seat.waitForTimeout(500);
  assert((await seat.locator("aside.getting-started").count()) === 0, "closed with its X");
  await seat.locator('[data-launch="settings"]').click();
  await show.click();
  await seat.locator("aside.getting-started[data-player-start]").waitFor();
  await seat.locator('[data-setting="player-getting-started-tour"]').click();
  const stops = [];
  for (let n = 0; n < 10; n++) {
    const stop = seat.locator(".tour-stop");
    await stop.waitFor();
    stops.push(await stop.getAttribute("data-tour-stop"));
    const next = stop.locator('[data-action="tour-next"]');
    if (await next.count()) await next.click();
    else {
      await stop.locator('[data-action="tour-done"]').click();
      break;
    }
  }
  assert(stops.join() === "sidebar,map,chat,characters,party,settings", `the player's tour: ${stops}`);
  assert(!stops.some((stop) => ["combat", "players", "studio"].includes(stop)), "no GM tool in the player's tour");
  report.push(`shown again from Settings > You; the tour: ${stops.join(", ")}`);

  assert(!failures.length, `page errors: ${failures.join(" | ")}`);
  console.log(`ok player start ui: ${report.join("; ")}`);
} finally {
  await browser?.close().catch(() => undefined);
  child.kill();
  await app.close().catch(() => undefined);
}
