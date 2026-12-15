// Phase 4 Electron GUI verification for the Unified "Migrate to Maelstrom" Hub
// and enhanced Modules > Packs panel.
// Launches a real Electron window with isolated FG & Foundry fixtures, opens
// My Campaigns -> Migrate from FG / Foundry..., imports a live FG C&C campaign
// via button click, verifies it appears in My Campaigns, checks Books & Modules
// tab, and captures screenshots for visual inspection.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { _electron as electron } from "playwright-core";
import { desktopTestArgs } from "./loopback.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-migrate-ui-"));
const profile = path.join(tmp, "profile");
const fgData = path.join(tmp, "fgdata");
const foundryData = path.join(tmp, "foundrydata");
const homeDir = path.join(tmp, "home");
const packsDir = path.join(tmp, "packs");
const shotDir = process.env.MVTT_MIGRATE_SHOTS || path.join(tmp, "shots");
fs.mkdirSync(profile, { recursive: true });
fs.mkdirSync(homeDir, { recursive: true });
fs.mkdirSync(packsDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });

const tinyPng = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);

// Seed FG campaign + unpacked FG module
const fgCamp = path.join(fgData, "campaigns", "Castle Zagyg Live");
fs.mkdirSync(path.join(fgCamp, "images"), { recursive: true });
fs.writeFileSync(path.join(fgCamp, "images", "keep.png"), tinyPng);
fs.writeFileSync(path.join(fgCamp, "campaign.xml"), `<root><ruleset>SiegeCore</ruleset><username>GM</username></root>`);
fs.writeFileSync(
  path.join(fgCamp, "db.xml"),
  `<root><charsheet><id-00001><name type="string">Rowan Ashblade</name><class type="string">Fighter</class><level type="number">3</level></id-00001></charsheet><encounter><id-00001><name type="string">East Gate</name><text type="formattedtext"><p>Mist hangs low.</p></text></id-00001></encounter></root>`,
);
const fgMod = path.join(fgData, "modules", "CnC-Mini-Module");
fs.mkdirSync(fgMod, { recursive: true });
fs.writeFileSync(path.join(fgMod, "definition.xml"), `<root><name>C&amp;C Mini Module</name><ruleset>SiegeCore</ruleset></root>`);
fs.writeFileSync(path.join(fgMod, "db.xml"), `<root><npc><id-00001><name type="string">Orc</name><monsterac type="string">14</monsterac><monsterhp type="number">8</monsterhp></id-00001></npc></root>`);

// Seed Foundry world + Foundry module
const fwDir = path.join(foundryData, "worlds", "sandpoint-rise");
fs.mkdirSync(path.join(fwDir, "data"), { recursive: true });
fs.writeFileSync(path.join(fwDir, "world.json"), JSON.stringify({ id: "sandpoint-rise", title: "Rise of Sandpoint", system: "pf1", coreVersion: "12.331" }));
fs.writeFileSync(path.join(fwDir, "data", "actors.db"), JSON.stringify({ _id: "pc1", name: "Valeros", type: "character", system: { attributes: { hp: { max: 14 } } } }) + "\n");

const fmDir = path.join(foundryData, "modules", "foundry-mini");
fs.mkdirSync(path.join(fmDir, "packs"), { recursive: true });
fs.writeFileSync(path.join(fmDir, "module.json"), JSON.stringify({ id: "foundry-mini", title: "Foundry Mini Bestiary", version: "1.0.0", relationships: { systems: [{ id: "castles-and-crusades" }] }, packs: [{ name: "actors", label: "Actors", path: "packs/actors.db", type: "Actor" }] }));
fs.writeFileSync(path.join(fmDir, "packs", "actors.db"), JSON.stringify({ _id: "m1", name: "Troll", type: "npc", system: { ac: { total: 16 }, hp: { max: 35 } } }) + "\n");

const env = {
  ...process.env,
  KRAKEN_WINDOW_AT: process.env.KRAKEN_WINDOW_AT || "-2500,40",
  KRAKEN_WINDOW_QUIET: "1",
  KRAKEN_AGENT_FILE: path.join(profile, "agent.json"),
  KRAKEN_AGENT_PORT: "0",
  KRAKEN_FG_DATA: fgData,
  FOUNDRY_DATA: foundryData,
  KRAKEN_HOME: homeDir,
  KRAKEN_PACKS: packsDir,
};

let app;
try {
  app = await electron.launch({ args: [".", ...desktopTestArgs(profile)], cwd: process.cwd(), env });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1600, height: 960 }).catch(() => undefined);

  // 1. Open My Campaigns
  await page.locator("text=My Campaigns").first().waitFor({ timeout: 60000 });
  await page.locator("text=My Campaigns").first().click();

  // 2. Click "Migrate from FG / Foundry…"
  const openBtn = page.locator('[data-action="open-migrate"]');
  await openBtn.waitFor({ timeout: 15000 });
  await openBtn.click();

  // 3. Verify MigrateModal opens with both FG campaign & Foundry world detected
  const modal = page.locator("[data-migrate-modal]");
  await modal.waitFor({ timeout: 15000 });
  const fgRow = modal.locator('[data-migrate-fg-campaign="Castle Zagyg Live"]');
  const fwRow = modal.locator('[data-migrate-foundry-world="sandpoint-rise"]');
  await fgRow.waitFor({ timeout: 15000 });
  await fwRow.waitFor({ timeout: 15000 });
  await page.screenshot({ path: path.join(shotDir, "migrate-hub-campaigns.png") });

  // 4. Click Import Campaign on the FG C&C campaign
  await fgRow.locator("button").click();
  const status = modal.locator("[data-migrate-status]");
  await status.waitFor({ timeout: 15000 });
  const statusText = await status.innerText();
  assert.ok(statusText.includes("Castle Zagyg Live"), `Expected import status for Castle Zagyg Live, got: ${statusText}`);
  assert.ok(statusText.includes("1 PC"), `Expected 1 PC in status, got: ${statusText}`);

  // 5. Switch to Books & Modules tab and confirm both FG & Foundry modules show
  await modal.locator('[data-migrate-tab="modules"]').click();
  await modal.locator("text=C&C Mini Module").first().waitFor({ timeout: 10000 });
  await modal.locator("text=Foundry Mini Bestiary").first().waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(shotDir, "migrate-hub-modules.png") });

  // 6. Close modal and confirm Castle Zagyg Live is now in My Campaigns and selected
  await modal.locator(".migrate-close").click();
  await page.locator(".campaign-list >> text=Castle Zagyg Live").first().waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(shotDir, "migrate-hub-after.png") });

  console.log("ok migrate UI: FG campaign & Foundry world detected, live FG campaign imported via UI click, Books & Modules tab verified");
} finally {
  if (app) await app.close().catch(() => undefined);
  if (!process.env.MVTT_MIGRATE_SHOTS) fs.rmSync(tmp, { recursive: true, force: true });
}
