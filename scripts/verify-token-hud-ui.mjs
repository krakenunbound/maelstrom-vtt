// The token's ring (Settings-free, a right-click on a token): icon buttons round the token, as the GM uses them.
// A D&D 5E campaign, a character and a goblin on a map, the GM's app full screen.
// 1. Right-click the goblin: the ring stands round it (left column left of it, right column right of it, the name
//    above); a player-only button set is not there for the GM to miss.
// 2. Hide (eye): the token is hidden; again: shown. Light (flame): the palette; Torch lights it.
// 3. Combat (crossed swords): it joins the tracker; the box under it takes -5 as damage and +3 as healing.
// 4. Elevation 10; the gear opens the whole menu; Escape closes it. 5. The agent's kraken_token_hud opens the ring
//    by name and closes it. 6. Shots on Maelstrom (dark) and Dry Parchment (light). 7. Several picked tokens at once. 8. The condition grid.
//   node scripts/verify-token-hud-ui.mjs        (npm run build first)
import "./loopback.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import { _electron as electron, chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";

const problems = [];
const check = (condition, message) => {
  if (!condition) problems.push(message);
  console.log(`${condition ? "ok  " : "FAIL"} ${message}`);
};
const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = mkdtempSync(path.join(tmpdir(), "kraken-token-hud-ui-"));
mkdirSync(path.join(profile, "no-fg-modules"), { recursive: true });
mkdirSync(path.join(profile, "packs"), { recursive: true });
const shots = path.join(tmpdir(), "kraken-token-hud-ui");
mkdirSync(shots, { recursive: true });
const AT = (process.env.KRAKEN_WINDOW_AT ?? "-2500,40").split(",").map(Number);
const env = { ...process.env, KRAKEN_WINDOW_AT: AT.join(","), KRAKEN_AGENT_FILE: path.join(profile, "agent.json"), KRAKEN_AGENT_PORT: "0", KRAKEN_BOOKS: path.join(profile, "no-fg-modules"), KRAKEN_PACKS: path.join(profile, "packs") };
const app = await electron.launch({ args: [".", "--mute-audio", `--user-data-dir=${profile}`], cwd: process.cwd(), env });
const page = await app.firstWindow();
await page.waitForSelector("text=My Campaigns");
await app.evaluate(async ({ BrowserWindow }) => {
  BrowserWindow.getAllWindows()[0].setFullScreen(true);
  await new Promise((resolve) => setTimeout(resolve, 1500));
});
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
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
page.on("pageerror", (error) => problems.push(`GM page: ${error.message}`));
const shoot = async (where, name) => {
  // The dice of the last rolls lie on the table a moment: the shot waits for them to go.
  await settle(1600);
  await where.screenshot({ path: path.join(shots, `${name}.png`) });
  console.log(`     shot ${path.join(shots, `${name}.png`)}`);
};


try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
  const campaign = await tool("kraken_campaign_create", { name: "Token ring", ruleset: "D&D 5E" });
  await tool("kraken_host", { campaignId: campaign.id, port: 47463, password: "" });
  await page.waitForSelector("text=Hosting");
  const id = (record) => record.id ?? record.record?.id;
  const hero = await tool("kraken_record_create", { type: "character", name: "Hagar", owner: "", visibility: "all", data: { level: 5, hp: { total: 40, wounds: 0 }, ac: { total: 14 }, ruleset: "dnd5e" } });
  const goblin = await tool("kraken_record_create", { type: "npc", name: "Goblin", data: { hp: 40, ac: 13 } });
  await tool("kraken_open_adventure", { path: path.resolve("games/basic-fantasy/maps/hobs-ford-mill-studio.webp") });
  await settle(1500);
  await tool("kraken_map", { share: true });
  await tool("kraken_token_place", { recordId: id(hero), col: 6, row: 6 });
  await tool("kraken_token_place", { recordId: id(goblin), col: 9, row: 6 });
  await settle(800);
  const tokenOf = async (name) => (await tool("kraken_map", {})).tokens.find((token) => token.name.startsWith(name));
  const gob = await tokenOf("Goblin");
  const sel = `[data-token="${gob.id}"]`;
  await page.waitForSelector(sel);

  // 1. The ring round the token.
  await page.click(sel, { button: "right" });
  await page.waitForSelector(`[data-token-hud="${gob.id}"]`);
  const box = await page.locator(sel).boundingBox();
  const left = await page.locator(".token-hud-col.left").boundingBox();
  const right = await page.locator(".token-hud-col.right").boundingBox();
  check(left.x + left.width <= box.x + 2 && right.x >= box.x + box.width - 2, "the ring's columns stand either side of the token");
  const buttons = await page.$$eval(".token-hud [data-action]", (items) => items.map((item) => item.getAttribute("data-action")));
  check(["hud-light", "hud-hide", "hud-more", "hud-combat", "hud-target", "hud-effects", "hud-sheet"].every((name) => buttons.includes(name)), `the GM's ring: ${buttons.join(", ")}`);
  check((await page.locator(".token-hud-name").textContent())?.startsWith("Goblin"), "its name over it");
  await shoot(page, "1-ring-dark");

  // 2. Hide, show; a torch.
  await page.click('.token-hud [data-action="hud-hide"]');
  await settle(500);
  check((await tokenOf("Goblin")).hidden === true, "the eye hides it from players");
  await page.click('.token-hud [data-action="hud-hide"]');
  await settle(500);
  check((await tokenOf("Goblin")).hidden === false, "again: shown");
  await page.click('.token-hud [data-action="hud-light"]');
  await page.click('.token-hud-palette [data-light="torch"]');
  await settle(500);
  check(/torch/i.test((await tokenOf("Goblin")).light?.name ?? ""), "the flame's palette lights a torch");
  check(await page.locator('.token-hud [data-action="hud-light"][data-on]').count() === 1, "the flame shows it is lit");
  await shoot(page, "2-ring-light-palette");

  // 3. Into the fight; damage and healing from the box under it.
  await page.click('.token-hud [data-action="hud-combat"]');
  await settle(800);
  let entry = (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.name.startsWith("Goblin"));
  check(Boolean(entry), "the swords put it on the tracker");
  await page.waitForSelector('.token-hud [data-field="hud-hp"]');
  await page.fill('.token-hud [data-field="hud-hp"]', "-5");
  await page.press('.token-hud [data-field="hud-hp"]', "Enter");
  await settle(800);
  entry = (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.name.startsWith("Goblin"));
  const wounds = () => entry.wounds ?? entry.hp?.wounds ?? (entry.hp?.max ?? entry.hpMax ?? 40) - (entry.hp?.current ?? entry.hp ?? 40);
  const afterHit = wounds();
  check(afterHit === 5, `-5 is 5 damage (wounds ${afterHit})`);
  await page.fill('.token-hud [data-field="hud-hp"]', "+3");
  await page.press('.token-hud [data-field="hud-hp"]', "Enter");
  await settle(800);
  entry = (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.name.startsWith("Goblin"));
  check(wounds() === 2, `+3 heals 3 (wounds ${wounds()})`);
  await shoot(page, "3-ring-in-combat");

  // 4. Elevation, the gear's whole menu, Escape.
  await page.fill('.token-hud [data-field="hud-elevation"]', "10");
  await settle(500);
  check((await tokenOf("Goblin")).elevation === 10, "elevation 10 from the ring");
  await page.click('.token-hud [data-action="hud-more"]');
  await page.waitForSelector(".token-menu");
  check(await page.locator(".token-hud").count() === 0, "the gear swaps the ring for the whole menu");
  await page.keyboard.press("Escape");
  await settle(300);
  check(await page.locator(".token-menu, .token-hud").count() === 0, "Escape closes it");

  // 5. The agent's ring.
  const opened = await tool("kraken_token_hud", { token: "Hagar" });
  await settle(400);
  check(opened.name === "Hagar" && (await page.locator(".token-hud").count()) === 1, "kraken_token_hud opens Hagar's ring by name");
  await tool("kraken_token_hud", { close: true });
  await settle(300);
  check(await page.locator(".token-hud").count() === 0, "and closes it");

  // 6. A light theme: the ring keeps its dark look over the map.
  await tool("kraken_table_options", { theme: "parchment" });
  await settle(800);
  await tool("kraken_token_hud", { token: gob.id });
  await page.click('.token-hud [data-action="hud-effects"]');
  await settle(500);
  const look = await page.$eval(".token-hud .control-icon", (item) => [getComputedStyle(item).color, getComputedStyle(item).backgroundColor]);
  check(look[0] !== look[1] && !/^rgb\(([0-6]?\d), \1, \1\)$/.test(look[0]), `parchment: the icons stay light on dark (${look.join(" on ")})`);
  await shoot(page, "4-ring-parchment-effects");
  // The condition grid: Prone on with a click, off with another.
  const tokenEffects = async () => (await tool("kraken_effects", { action: "on", to: { tokenId: gob.id } })).effects ?? [];
  await page.click('.token-hud .condition-grid [data-condition="prone"]');
  await settle(600);
  check((await tokenEffects()).some((effect) => /^Prone/.test(effect.label)) && (await page.locator('.condition-grid [data-condition="prone"][aria-pressed="true"]').count()) === 1, "the grid puts Prone on, lit");
  await page.click('.token-hud .condition-grid [data-condition="prone"]');
  await settle(600);
  check(!(await tokenEffects()).some((effect) => /^Prone/.test(effect.label)), "and takes it off");
  await tool("kraken_table_options", { theme: "" });

  // 9. A player's ring (the engine's, any game): on the GM's goblin, Whisper goes to the GM and Act on it targets it
  //    with their character and opens its sheet at its combat tab; on their own token neither shows. The GM's ring on
  //    the player's token whispers that player.
  await tool("kraken_token_hud", { close: true });
  await tool("kraken_characters", { action: "give", id: id(hero), owner: "Ann" });
  // In the fight, so the hero's targets are kept (the goblin joined it in step 3).
  await tool("kraken_combat", { action: "add", recordId: id(hero) }).catch(() => undefined);
  const browser = await chromium.launch({ args: ["--mute-audio"], executablePath: CHROME, headless: true });
  try {
    const seat = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
    seat.on("pageerror", (error) => problems.push(`player page: ${error.message}`));
    await seat.goto("http://127.0.0.1:47463/");
    await seat.fill('input[name="name"]', "Ann");
    await seat.fill('input[name="account-password"]', "test-pass");
    await seat.click('button[type="submit"]');
    await seat.waitForSelector(".sidebar");
    await seat.waitForSelector(sel);
    // Windows the player has open (Character Selection) stand over the map: tucked away.
    for (let n = 0; n < 6 && (await seat.locator('[data-window]:not([data-window="map"]) [data-action="window-minimize"]:visible').count()); n++) await seat.locator('[data-window]:not([data-window="map"]) [data-action="window-minimize"]:visible').first().click();
    await seat.click(sel, { button: "right" });
    await seat.waitForSelector(`[data-token-hud="${gob.id}"]`);
    check((await seat.locator('.token-hud [data-action="hud-whisper"]').getAttribute("data-whisper-to")) === "GM", "a player's ring on the GM's goblin: Whisper to the GM");
    await seat.click('.token-hud [data-action="hud-whisper"]');
    await settle(300);
    check((await seat.inputValue('.chat-entry input[aria-label="Message"]')) === "/w GM ", "Whisper starts a whisper to the GM in the chat line");
    await seat.click(sel, { button: "right" });
    await seat.waitForSelector('.token-hud [data-action="hud-act"]');
    await seat.click('.token-hud [data-action="hud-act"]');
    await seat.waitForSelector('[data-window="sheet"] [data-sheet-tab="combat"][aria-selected="true"]', { timeout: 15000 }).catch(() => undefined);
    check((await seat.locator('[data-window="sheet"] [data-sheet-tab="combat"][aria-selected="true"]').count()) === 1, "Act on it opens the character's sheet at its combat tab");
    await seat.keyboard.press("Escape");
    for (let n = 0; n < 6 && (await seat.locator('[data-window]:not([data-window="map"]) [data-action="window-minimize"]:visible').count()); n++) await seat.locator('[data-window]:not([data-window="map"]) [data-action="window-minimize"]:visible').first().click();
    await seat.click(sel, { button: "right" });
    await seat.waitForSelector(`[data-token-hud="${gob.id}"]`);
    check((await seat.locator('.token-hud [data-action="hud-target"]').getAttribute("aria-pressed")) === "true", "Act on it targeted the goblin");
    await seat.keyboard.press("Escape");
    const own = await tokenOf("Hagar");
    await seat.click(`[data-token="${own.id}"]`, { button: "right" });
    await seat.waitForSelector(`[data-token-hud="${own.id}"]`);
    check((await seat.locator('.token-hud [data-action="hud-whisper"], .token-hud [data-action="hud-act"]').count()) === 0, "on their own token: no Whisper, no Act on it");
    await seat.keyboard.press("Escape");
    await page.click(`[data-token="${own.id}"]`, { button: "right" });
    await page.waitForSelector(`[data-token-hud="${own.id}"]`);
    check((await page.locator('.token-hud [data-action="hud-whisper"]').getAttribute("data-whisper-to")) === "Ann" && (await page.locator('.token-hud [data-action="hud-act"]').count()) === 0, "the GM's ring on Ann's token: Whisper to Ann, no Act on it");
    await page.keyboard.press("Escape");
  } finally {
    await browser.close();
  }

  // 7. Several tokens at once: Ctrl+A picks both, the ring says +1, its eye hides both, H shows both, Delete
  //    removes both.
  await tool("kraken_token_hud", { close: true });
  await page.locator(sel).hover();
  await page.keyboard.press("Control+a");
  await settle(300);
  await page.click(sel, { button: "right" });
  await page.waitForSelector('.token-hud [data-hud-group="2"]');
  check(true, "the ring of a picked group says +1");
  await page.click('.token-hud [data-action="hud-hide"]');
  await settle(600);
  let all = (await tool("kraken_map", {})).tokens;
  check(all.length === 2 && all.every((token) => token.hidden), "its eye hides both");
  await page.keyboard.press("Escape");
  await page.locator(sel).hover();
  await page.keyboard.press("Control+a");
  await page.click(sel);
  await page.keyboard.press("h");
  await settle(600);
  all = (await tool("kraken_map", {})).tokens;
  check(all.every((token) => !token.hidden), `H shows both (${all.map((token) => token.hidden).join(",")})`);
  await page.keyboard.press("Delete");
  await settle(600);
  check((await tool("kraken_map", {})).tokens.length === 0, "Delete removes both");
} catch (error) {
  problems.push(error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  child.kill();
  await app.close();
}
console.log(`\nshots: ${shots}`);
if (problems.length) {
  console.log(`FAIL verify-token-hud-ui: ${problems.length} problem(s)\n- ${problems.join("\n- ")}`);
  process.exitCode = 1;
} else console.log("ok verify-token-hud-ui");
