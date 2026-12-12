// Exercise the three published example files in a real Electron campaign.
// The fixture comes from the creator guide. No installed books are required.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { startKraken } from "./studio-agent-harness.mjs";

const guide = readFileSync(new URL("../docs/wiki/pack-dice-and-characters.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const files = [...guide.matchAll(/^\x60{3}json\n([\s\S]*?)\n\x60{3}/gm)].map(m => m[1]);
assert.equal(files.length, 3);
const meta = JSON.parse(files[0]);
const test = await startKraken({
  name: "Creator guide playtest", ruleset: meta.ruleset, port: 47469,
  preparePacks(folder) {
    // The packer supplies the book index metadata used for player sharing.
    const source = join(folder, "..", "example");
    mkdirSync(source);
    for (const [index, file] of ["kraken-pack.json", "records.json", "game.json"].entries()) {
      writeFileSync(join(source, file), files[index]);
    }
    const run = (cmd, ...args) => execFileSync(process.execPath, ["scripts/" + cmd + ".mjs", ...args], {
      stdio: "inherit", env: { ...process.env, KRAKEN_PACKS: folder },
    });
    run("kpack-make", source, "--out", folder);
    const candidate = join(folder, meta.ruleset, meta.title + ".kpack");
    run("kpack-check", candidate);
    run("check-pack-lists", candidate);
  },
});
const { page, tool, profile } = test;
const button = name => page.getByRole("button", { name, exact: true });
const sheet = page.locator("article.cc-sheet");
const score = sheet.getByLabel("balance score", { exact: true });
async function enter(locator, value) {
  await locator.fill(value);
  await locator.press("Tab");
}
async function fixed(...values) {
  await tool("kraken_dice_force", { values });
}
try {
  await button("Modules").click();
  const book = page.locator(".books-tile").filter({ hasText: meta.title });
  // These checkboxes reflect the server's acknowledgement on the next update.
  for (const key of ["data-activate", "data-players"]) {
    const checkbox = book.locator("[" + key + "]");
    await checkbox.waitFor();
    if (!await checkbox.isChecked()) await checkbox.click();
    await book.locator("[" + key + "]:checked").waitFor();
  }
  await button("Close Modules").click();
  const dice = await page.locator('button[title^="Pick up a d"]').evaluateAll(nodes =>
    nodes.map(n => n.title.match(/\bd\d+/)?.[0]));
  assert.deepEqual(dice, ["d6", "d6", "d4", "d100"]);
  await button("Characters").click();
  await button("Blank sheet").click();
  await enter(sheet.getByLabel("Name", { exact: true }), "Manual");
  await enter(score, "7");
  await sheet.getByText("14", { exact: true }).waitFor();
  await sheet.locator('[data-sheet-tab="skills"]').click();
  const rating = sheet.getByLabel("Survey rating");
  assert.equal(await rating.inputValue(), "45");
  for (const [target, result] of [[45, "FAILURE"], [50, "SUCCESS"]]) {
    if (target === 50) await enter(rating, "50");
    await fixed(48);
    await button("Roll Survey").click();
    await page.getByText("[SKILL] Survey [UNDER " + target + "] [" + result + " 48]", { exact: true }).first().waitFor();
  }
  await page.screenshot({ path: join(profile, "checks.png") });
  await button("Close Manual").click();
  await button("Character Wizard").click();
  await enter(page.getByLabel("Character name", { exact: true }), "Guided");
  await fixed(4, 5, 2);
  await button("Roll attributes").click();
  await page.getByText("Bal 11", { exact: true }).waitFor();
  await button("Finish").click();
  await score.waitFor();
  assert.equal(await score.inputValue(), "11");
  await sheet.getByText("22", { exact: true }).waitFor();
  await page.screenshot({ path: join(profile, "guided.png") });
  await button("Close Guided").click();
  await page.locator("[data-charselect]").filter({ hasText: "Manual" }).click();
  await score.waitFor();
  assert.equal(await score.inputValue(), "7");
  await sheet.locator('[data-sheet-tab="skills"]').click();
  assert.equal(await rating.inputValue(), "50");
  console.log("BOOK_DESKTOP_OK", meta.name, "activation, sharing, tray, hand entry, skill targets, wizard bonus and persistence", profile);
} catch (error) {
  await page.screenshot({ path: join(profile, "failure.png"), timeout: 5000 }).catch(() => {});
  console.error("Inspect", profile);
  throw error;
} finally {
  await test.close();
}
