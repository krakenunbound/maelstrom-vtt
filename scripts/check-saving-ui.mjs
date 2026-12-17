// Exercise the host settings and the agent against the same isolated campaign.
// Simulate a write failure using an empty directory in the throwaway profile.
import assert from "node:assert/strict";
import { join } from "node:path";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmdirSync } from "node:fs";
import { writer } from "../electron/saving/journal.cjs";
import campaigns from "../electron/campaigns.cjs";
import { saveDefaults } from "../shared/save-policy.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

const { page, tool, profile, close } = await startKraken({ name: "Saving schedule", ruleset: "Worldbuilding", port: 47494 });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.setDefaultTimeout(12000);
try {
  const { campaignId: id } = await tool("kraken_status");
  assert(id);
  const file = join(profile, "campaigns.json");
  const folder = campaigns.folder(file, id);
  const journal = join(folder, "changes.journal");
  const manage = (action, fields = {}) => tool("kraken_campaigns", { action, id, ...fields });
  assert(existsSync(join(folder, "state.json")));
  assert.equal((await manage("status")).saving.table, saveDefaults.table);
  await manage("saving", { saving: { editor: 5 } });
  await page.click('[data-launch="settings"]');
  const win = page.locator('.window[data-window="settings"]');
  await win.locator('[data-setting="campaign"]').click();
  const interval = win.locator('[data-setting="save-table"]');
  await win.locator('[data-setting="save-editor"] option[value="5"]:checked').waitFor({ state: "attached" });
  await interval.selectOption("15");
  await win.getByText("Saving preferences updated", { exact: false }).waitFor();
  assert.equal((await manage("status")).saving.table, 15);
  assert.equal(campaigns.readState(file, id).saving.editor, 5);
  await win.screenshot({ path: join(profile, "saving-settings.png") });
  await win.locator('[data-action="reset-saving"]').click();
  await interval.locator(`option[value="${saveDefaults.table}"]:checked`).waitFor({ state: "attached" });
  assert.equal((await manage("status")).saving.editor, saveDefaults.editor);
  await manage("save");
  assert(!existsSync(journal));
  const hero = await tool("kraken_record_create", { type: "character", name: "Rowan", data: { coins: 20 } });
  const row = () => campaigns.readState(file, id).records.find(r => r.name === "Rowan");
  assert.equal(row().data.coins, 20);
  await manage("save");
  assert(!existsSync(journal));
  mkdirSync(journal);
  try {
    await tool("kraken_record_update", { id: hero.id, data: { coins: 8 } });
    await page.locator(".campaign-save-warning").waitFor();
    assert((await manage("status")).error);
    await page.screenshot({ path: join(profile, "saving-warning.png") });
  } finally {
    rmdirSync(journal);
  }
  await page.click('[data-launch="system"]');
  await page.click('[data-system-tab="backups"]');
  await page.click('[data-action="campaign-save"]');
  await page.locator(".campaign-save-warning").waitFor({ state: "hidden" });
  assert.equal(row().data.coins, 8);
  assert(!existsSync(journal));
  assert.equal((await manage("status")).error, "");
  await page.locator('.window[data-window="system"]').screenshot({ path: join(profile, "saving-backups.png") });
  // Rehost an isolated snapshot with one committed edit and a torn tail.
  // Recovery must be complete before the GM or a starting backup sees it.
  await manage("saving", { saving: { table: 5 } });
  await tool("kraken_leave");
  await page.waitForSelector("text=My Campaigns");
  assert.equal((await manage("status")).playing, false);
  assert(!existsSync(journal));
  const saved = campaigns.readState(file, id);
  assert.equal(saved.saving.table, 5);
  const edited = { ...row(), data: { ...row().data, coins: 6 } };
  writer(folder).append(saved._gen, Date.now(), {}, [[edited.id, edited]]);
  appendFileSync(journal, "incomplete transaction");
  await tool("kraken_host", { campaignId: id, port: 47494, password: "pw" });
  await page.waitForSelector("text=Hosting");
  assert.equal((await tool("kraken_record_get", { id: hero.id })).data.coins, 6);
  assert.equal((await manage("status")).saving.table, 5);
  assert.equal(row().data.coins, 6);
  const generation = JSON.parse(readFileSync(join(folder, "state.json"), "utf8"))._gen;
  assert(generation > saved._gen);
  const start = campaigns.backups(file, { id })[0];
  const copy = JSON.parse(readFileSync(join(folder, "backups", start.id, "records.json"), "utf8"));
  assert.equal(copy.find(r => r.id === edited.id).data.coins, 6);
  // Activating books on host startup can already have created a new journal.
  if (existsSync(journal)) {
    const first = readFileSync(journal, "utf8").split("\n")[0];
    const tx = JSON.parse(first.slice(65));
    assert.equal(tx.base, generation);
    console.log("new session journal", Object.keys(tx.fields), tx.rows.length);
  }
  assert.deepEqual(errors, []);
  console.log("ok campaign settings, agent changes, character journal, GM alert, Save now, exit and rehost recovery", profile);
} finally {
  await close();
}
