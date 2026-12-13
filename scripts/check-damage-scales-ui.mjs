import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright-core";
import campaigns from "../electron/campaigns.cjs";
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
  await tool("kraken_books", { action: "activate", book: game.name + " Core" });
  const { source, dot, ring, aim, combat } = await makeTable(tool);
  await tool("kraken_table_options", { diceInChat: true });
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
    else await page.locator('.window[data-window="characters"]').dispatchEvent("pointerdown").catch(() => undefined);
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
  async function checkBoth(target, expected) {
    const record = await tool("kraken_record_get", { id: target.recordId });
    assert.equal(record.data.hp.wounds, expected);
    assert.equal((await combat({})).entries.find(e => e.id === target.id).wounds, expected);
    await checkSheet(gm, target, expected);
    await checkSheet(player, target, expected);
  }
  const cards = (page, who) => page.locator(`[data-card-target="${who.name}"] .damage-card-taken`);
  async function play(weapon, face, target, expected) {
    const before = await cards(gm, target).count();
    await aim(source, target);
    await tool("kraken_dice_force", { values: [11, face] });
    const row = sheet(player, source).locator(`[data-echo="${weapon}"]`);
    await row.locator('[data-action="attack"]').click();
    await row.locator('[data-action="damage"]').click();
    for (const page of [gm, player]) {
      const value = cards(page, target).nth(before);
      await value.waitFor();
      assert.equal(await value.innerText(), "−" + expected);
    }
    console.log("Player rolled", weapon, face, "both seats", target.name, expected);
  }
  await joinPlayer();
  await open(player, source);
  await play("ring", 3, dot, 30);
  const button = mult => gm.locator(`[data-card-target="Ripple"] [data-mult="${mult}"]`).last();
  for (const [mult, amount] of [[0.5, 15], [0, 0], [1, 30]]) {
    await button(mult).click();
    for (const page of [gm, player]) await cards(page, dot).last().filter({ hasText: new RegExp("^−" + amount + "$") }).waitFor();
  }
  await play("dot", 7, dot, 7);
  await play("ring", 4, ring, 4);
  await play("dot", 6, ring, 0);
  await play("dot", 6, ring, 0);
  await play("dot", 9, ring, 0);
  await play("dot", 10, ring, 1);
  await play("dot", 19, ring, 1);
  await play("dot", 20, ring, 2);
  await play("bridge", 3, ring, 3);
  await play("dot", 3, ring, 0);
  await player.getByRole("button", { name: "Close Echo", exact: true }).click();
  async function checkTotals(phase) {
    await checkBoth(dot, 37);
    for (const page of [gm, player]) {
      await page.getByRole("button", { name: "Close Ripple", exact: true }).click();
      await sheet(page, dot).waitFor({ state: "hidden" });
    }
    await checkBoth(ring, 11);
    for (const [seat, page] of [["gm", gm], ["player", player]]) {
      await page.screenshot({ path: join(profile, phase + "-" + seat + ".png") });
      await page.getByRole("button", { name: "Close Chorus", exact: true }).click();
      await sheet(page, ring).waitFor({ state: "hidden" });
    }
  }
  await checkTotals("played");
  await player.close();
  await tool("kraken_leave");
  await gm.waitForSelector("text=My Campaigns");
  const saved = campaigns.readState(join(profile, "campaigns.json"), campaignId);
  for (const [who, band, wounds] of [[dot, "dot", 37], [ring, "ring", 11]]) {
    const { data } = saved.records.find(row => row.id === who.recordId);
    assert.equal(data.band, band);
    assert.equal(data.hp.wounds, wounds);
  }
  console.log("On disk before rehosting", "Ripple 37 dots, Chorus 11 rings");
  await tool("kraken_host", { campaignId, port, password: "pw" });
  await gm.waitForSelector("text=Hosting");
  await joinPlayer();
  await checkTotals("reopened");
  await open(player, source);
  await play("dot", 19, ring, 1);
  await tool("kraken_character_edit", { id: ring.recordId, changes: [{ path: "band", value: "dot" }] });
  await play("dot", 19, ring, 19);
  await player.getByRole("button", { name: "Close Echo", exact: true }).click();
  await checkBoth(ring, 31);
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
