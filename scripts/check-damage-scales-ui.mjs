import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { startKraken } from "./studio-agent-harness.mjs";
import { game, makeTable, preparePacks } from "./lib/echo-steps.mjs";

const port = 47497;
const { app, page: gm, tool, profile, close } = await startKraken({
  name: "Echo verification", ruleset: game.name, port, preparePacks,
});
const errors = [];
function watch(page) {
  page.setDefaultTimeout(10000);
  page.on("pageerror", error => errors.push(error.message));
}
watch(gm);
let browser, player;
try {
  console.log("Electron", await app.evaluate(() => process.versions.electron), profile);
  const { campaignId } = await tool("kraken_status");
  const { source, dot, ring, aim, combat } = await makeTable(tool);
  await tool("kraken_table_options", { diceHold: 0.5 });
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio"] });
  console.log("Chrome", browser.version());
  async function joinPlayer() {
    player = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
    watch(player);
    await player.goto("http://127.0.0.1:" + port + "/");
    await player.fill('input[name="name"]', "Scout");
    await player.fill('input[name="account-password"]', "test-pass");
    await player.fill('input[name="password"]', "pw");
    await player.click('button[type="submit"]');
    await player.waitForSelector(".sidebar");
  }
  const sheet = (page, who) => page.locator(`article[data-character="${who.recordId}"]`);
  async function open(page, who) {
    if (await sheet(page, who).isVisible()) return;
    if (!await page.locator(".charselect-card").first().isVisible()) await page.click('.sidebar [data-launch="characters"]');
    await page.click(`[data-charselect="${who.recordId}"]`);
    await sheet(page, who).waitFor();
  }
  async function checkSheet(page, target, expected) {
    await open(page, target);
    const shown = sheet(page, target).locator('[data-stat="wounds"]');
    await shown.waitFor();
    const wounds = Number(await shown.innerText());
    console.log(page === gm ? "GM" : "Player", target.name, "wounds", wounds);
    assert.equal(wounds, expected);
  }
  await joinPlayer();
  await aim(source, dot);
  await tool("kraken_dice_force", { values: [11, 3] });
  await combat({ action: "attack", id: source.id, weapon: "ring" });
  const rolled = await combat({ action: "damage-roll", id: source.id, weapon: "ring" });
  console.log("Host", rolled.damage);
  await open(gm, dot);
  await open(player, dot);
  for (const [seat, page] of [["gm", gm], ["player", player]]) {
    console.log(seat, await page.locator(".damage-card-taken").allTextContents(), await sheet(page, dot).innerText());
    await page.screenshot({ path: join(profile, seat + ".png") });
  }
  await player.close();
  await tool("kraken_leave");
  await gm.waitForSelector("text=My Campaigns");
  await tool("kraken_host", { campaignId, port, password: "pw" });
  await gm.waitForSelector("text=Hosting");
  await joinPlayer();
  console.log("Reopened", (await tool("kraken_record_get", { id: dot.recordId })).data.hp.wounds);
  await checkSheet(gm, dot, 30);
  await checkSheet(player, dot, 30);
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(errors);
  for (const page of [gm, player]) if (page && !page.isClosed()) {
    console.log((await page.locator("body").innerText()).slice(-700));
    await page.screenshot({ path: join(profile, page === gm ? "gm-error.png" : "player-error.png") });
  }
  throw error;
} finally {
  await browser?.close();
  await close();
}
