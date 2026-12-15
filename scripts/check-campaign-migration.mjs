// Phase 2 live campaign & world migration verification:
//   1. Fantasy Grounds live campaign folder (campaign.xml + dirty db.xml + modulestate.xml +
//      images/ + tokens/ + portraits/) -> complete Maelstrom campaign + Campaign Health Check clean.
//   2. Foundry VTT live world folder (world.json + data/*.db NeDB collections for actors, items,
//      scenes, journal, tables, folders + map/token art) -> complete Maelstrom campaign +
//      Campaign Health Check clean.
//   3. Unified migrateService: scanEnvironment, verifyPack, and rulesetTools (scaffold/validate/smoke).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const campaigns = require("../electron/campaigns.cjs");
const campaignHealth = require("../electron/campaignHealth.cjs");
const migrateService = require("../electron/importers/migrateService.cjs");
const fgCampaign = require("../electron/importers/fgCampaign.cjs");
const foundryWorld = require("../electron/importers/foundryWorld.cjs");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-phase2-"));
const userData = path.join(tmp, "userData");
const docsRoot = path.join(tmp, "docs");
const campaignFile = path.join(userData, "campaigns.json");
fs.mkdirSync(userData, { recursive: true });
fs.mkdirSync(docsRoot, { recursive: true });

const tinyPng = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);
const ownMapsFolderFor = (c) => path.join(docsRoot, "Campaigns", c.name, "Maps");
const ownAssetsFolderFor = (c) => path.join(docsRoot, "Campaigns", c.name, "Assets");

try {
  // -------------------------------------------------------------------------
  // 1. Synthetic Fantasy Grounds C&C Campaign
  // -------------------------------------------------------------------------
  const fgData = path.join(tmp, "fgdata");
  const fgCampDir = path.join(fgData, "campaigns", "Castle Zagyg Live");
  fs.mkdirSync(path.join(fgCampDir, "images"), { recursive: true });
  fs.mkdirSync(path.join(fgCampDir, "tokens"), { recursive: true });
  fs.mkdirSync(path.join(fgCampDir, "portraits"), { recursive: true });
  fs.writeFileSync(path.join(fgCampDir, "images", "gatehouse.png"), tinyPng);
  fs.writeFileSync(path.join(fgCampDir, "tokens", "rowan.png"), tinyPng);
  fs.writeFileSync(path.join(fgCampDir, "portraits", "rowan-portrait.png"), tinyPng);

  fs.writeFileSync(
    path.join(fgCampDir, "campaign.xml"),
    `<?xml version="1.0" encoding="utf-8"?><root><ruleset>SiegeCore</ruleset><username>GM</username></root>`,
  );
  fs.writeFileSync(
    path.join(fgCampDir, "modulestate.xml"),
    `<?xml version="1.0" encoding="utf-8"?><modulestate version="4"><module name="C&amp;C Players Handbook"><loaded /><allow /></module><module name="Missing Homebrew Book"><loaded /></module></modulestate>`,
  );
  fs.writeFileSync(
    path.join(fgCampDir, "db.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<root>
  <motd><text type="string">Welcome back to Castle Zagyg!</text></motd>
  <calendar><current><year type="number">1042</year><month type="number">4</month><day type="number">17</day><hour type="number">9</hour><minute type="number">30</minute></current></calendar>
  <charsheet>
    <id-00001>
      <name type="string">Rowan Ashblade</name>
      <race type="string">Human</race>
      <class type="string">Fighter</class>
      <level type="number">4</level>
      <token type="token">Tokens/ROWAN.PNG</token>
      <portrait type="string">Portraits/ROWAN-PORTRAIT.PNG</portrait>
    </id-00001>
    <id-00002>
      <name type="string">Tamsin</name>
      <race type="string">Elf</race>
      <class type="string">Wizard</class>
      <level type="number">4</level>
    </id-00002>
  </charsheet>
  <npc>
    <id-00001>
      <name type="string">Gate Captain &amp; Watch</name>
      <monsterac type="string">16</monsterac>
      <monsterhp type="number">28</monsterhp>
      <text type="formattedtext"><p>Guards the gate when AC < 18&mdash;never sleeps.<br>Alert.</p></text>
    </id-00001>
  </npc>
  <encounter>
    <category name="Session 12">
      <id-00001><name type="string">The Eastern Gate</name><text type="formattedtext"><p>Fog curls around the portcullis.</p></text></id-00001>
    </category>
  </encounter>
  <notes>
    <id-00001><name type="string">Party Clues</name><text type="string">Ask the blacksmith about the iron key.</text></id-00001>
  </notes>
  <image>
    <id-00001>
      <name type="string">Gatehouse</name>
      <image type="image"><layers><layer><name>Gatehouse</name><id>0</id><parentid>-1</parentid><type>image</type><bitmap>Images/GATEHOUSE.PNG</bitmap></layer></layers></image>
    </id-00001>
  </image>
</root>`,
  );

  // List & inspect
  const listedFg = fgCampaign.listFgCampaigns(fgData);
  assert.equal(listedFg.campaigns.length, 1);
  assert.equal(listedFg.campaigns[0].ruleset, "Castles & Crusades");

  const dryFg = migrateService.importCampaign(fgCampDir, { campaignFile, dryRun: true });
  assert.equal(dryFg.dryRun, true);
  assert.equal(dryFg.characters, 2);

  // Import with mock books shelf containing "C&C Players Handbook"
  const mockBooks = {
    files: () => [{ pack: true, id: "cnc-phb", name: "C&C Players Handbook", title: "C&C Players Handbook" }],
    info: (id) => (id === "cnc-phb" ? { id: "cnc-phb", name: "C&C Players Handbook" } : null),
  };
  const importedFg = migrateService.importCampaign(fgCampDir, { campaignFile, books: mockBooks, ownMapsFolderFor, ownAssetsFolderFor });
  assert.equal(importedFg.ok, true);
  assert.equal(importedFg.campaign.ruleset, "Castles & Crusades");
  assert.equal(importedFg.characters, 2);
  assert.equal(importedFg.copiedAssets.images, 1);
  assert.equal(importedFg.copiedAssets.tokens, 1);
  assert.equal(importedFg.copiedAssets.portraits, 1);
  assert.deepEqual(importedFg.activatedBooks, ["cnc-phb"]);
  assert.deepEqual(importedFg.unmatchedModules, ["Missing Homebrew Book"]);
  assert.ok(importedFg.diagnostics.xmlHealed.length >= 2, "Dirty FG campaign XML should self-heal");

  // Verify saved state, party sheet, rewritten art refs, and Campaign Health Check
  const fgState = campaigns.readState(campaignFile, importedFg.campaign.id);
  const party = fgState.records.find((r) => r.id === "party");
  assert.ok(party, "Imported FG campaign must have a Party Sheet record");
  assert.equal(party.data.members.length, 2);
  const rowan = fgState.records.find((r) => r.name === "Rowan Ashblade");
  assert.equal(rowan.data.token, "@campaign/tokens/rowan.png");
  assert.equal(rowan.data.portrait, "@campaign/portraits/rowan-portrait.png");
  assert.equal(fgState.options.motd, "Welcome back to Castle Zagyg!");
  assert.equal(fgState.calendar.date.year, 1042);

  const fgHealth = campaignHealth.inspectCampaignHealth({
    file: campaignFile,
    id: importedFg.campaign.id,
    books: mockBooks,
    ownMapsFolder: ownMapsFolderFor(importedFg.campaign),
    ownAssetsFolder: ownAssetsFolderFor(importedFg.campaign),
  });
  const fgBad = fgHealth.checks.filter((c) => c.severity === "critical" || c.severity === "warning");
  assert.equal(fgBad.length, 0, `Expected 0 health warnings on imported FG campaign, got: ${JSON.stringify(fgBad)}`);
  console.log("ok fg campaign import: 2 PCs wired to Party Sheet, dirty XML healed, assets copied, active book matched, Campaign Health Check = 0 issues");

  // -------------------------------------------------------------------------
  // 2. Synthetic Foundry VTT Live World (Pathfinder 1e -> PFRPG)
  // -------------------------------------------------------------------------
  const foundryRoot = path.join(tmp, "FoundryData");
  const worldDir = path.join(foundryRoot, "worlds", "sandpoint-rise");
  fs.mkdirSync(path.join(worldDir, "data"), { recursive: true });
  fs.mkdirSync(path.join(worldDir, "assets"), { recursive: true });
  fs.writeFileSync(path.join(worldDir, "assets", "square.png"), tinyPng);
  fs.writeFileSync(path.join(worldDir, "assets", "valeros.png"), tinyPng);
  fs.writeFileSync(
    path.join(worldDir, "world.json"),
    JSON.stringify({ id: "sandpoint-rise", title: "Rise of Sandpoint", system: "pf1", coreVersion: "12.331" }),
  );
  fs.writeFileSync(path.join(worldDir, "data", "folders.db"), JSON.stringify({ _id: "fld1", name: "Chapter 1" }) + "\n");
  fs.writeFileSync(
    path.join(worldDir, "data", "actors.db"),
    [
      { _id: "pc1", name: "Valeros", type: "character", img: "assets/valeros.png", prototypeToken: { texture: { src: "assets/valeros.png" } }, system: { abilities: { str: { total: 16 } }, attributes: { hp: { max: 14 }, bab: { total: 1 } } } },
      { _id: "npc1", name: "Goblin Commando", type: "npc", folder: "fld1", system: { attributes: { ac: { normal: { total: 16 }, touch: { total: 13 }, flatFooted: { total: 14 } }, hp: { max: 12 }, bab: { total: 1 }, savingThrows: { fort: { total: 3 }, ref: { total: 3 }, will: { total: -1 } } } } },
    ].map((d) => JSON.stringify(d)).join("\n") + "\n",
  );
  fs.writeFileSync(
    path.join(worldDir, "data", "journal.db"),
    JSON.stringify({ _id: "j1", name: "Festival Notes", folder: "fld1", pages: [{ _id: "p1", name: "Swallowtail Festival", type: "text", sort: 0, text: { content: "<p>Meet @UUID[Actor.npc1]{Goblin Commando} in the square.</p>" } }] }) + "\n",
  );
  fs.writeFileSync(
    path.join(worldDir, "data", "scenes.db"),
    JSON.stringify({ _id: "sc1", name: "Sandpoint Square", width: 2000, height: 1500, grid: { size: 100, type: 1 }, background: { src: "assets/square.png" }, walls: [{ _id: "w1", c: [0, 0, 500, 0] }], lights: [] }) + "\n",
  );
  fs.writeFileSync(
    path.join(worldDir, "data", "tables.db"),
    JSON.stringify({ _id: "t1", name: "Town Rumors", formula: "1d4", results: [{ range: [1, 2], text: "Goblins spotted north" }, { range: [3, 4], text: "Glassworks closed" }] }) + "\n",
  );

  const listedFw = foundryWorld.listFoundryWorlds(foundryRoot);
  assert.equal(listedFw.worlds.length, 1);
  assert.equal(listedFw.worlds[0].ruleset, "PFRPG");

  const importedFw = migrateService.importCampaign(worldDir, { campaignFile, foundryDataDir: foundryRoot, ownMapsFolderFor, ownAssetsFolderFor });
  assert.equal(importedFw.ok, true);
  assert.equal(importedFw.campaign.ruleset, "PFRPG");
  assert.equal(importedFw.adapter, "d35");
  assert.equal(importedFw.characters, 1);
  assert.equal(importedFw.copiedMaps, 1);
  assert.ok(importedFw.copiedAssets >= 1);

  const fwState = campaigns.readState(campaignFile, importedFw.campaign.id);
  assert.ok(fwState.records.find((r) => r.id === "party"), "Imported Foundry world must have a Party Sheet record");
  const fwStory = fwState.records.find((r) => r.type === "story");
  assert.ok(fwStory?.data?.blocks?.[0]?.text?.includes('recordname="fw-npc-npc1"'), "Internal @UUID link should resolve to imported NPC record id");
  const fwMap = fwState.records.find((r) => r.type === "image");
  assert.equal(fwMap.data.foundryScene.walls.length, 1);
  assert.equal(fwMap.data.foundryScene.background.src, "square.png");

  const fwHealth = campaignHealth.inspectCampaignHealth({
    file: campaignFile,
    id: importedFw.campaign.id,
    ownMapsFolder: ownMapsFolderFor(importedFw.campaign),
    ownAssetsFolder: ownAssetsFolderFor(importedFw.campaign),
  });
  const fwBad = fwHealth.checks.filter((c) => c.severity === "critical" || c.severity === "warning");
  assert.equal(fwBad.length, 0, `Expected 0 health warnings on imported Foundry world, got: ${JSON.stringify(fwBad)}`);
  console.log("ok foundry world import: PFRPG world imported (PCs -> Party Sheet, NPC stats, @UUID story link, map + walls + copied art), Campaign Health Check = 0 issues");

  // -------------------------------------------------------------------------
  // 3. Environment Scan + Ruleset v2 Scaffold & Validate/Smoke
  // -------------------------------------------------------------------------
  const envScan = migrateService.scanEnvironment({ fgDataDir: fgData, foundryDataDir: foundryRoot });
  assert.equal(envScan.fantasyGrounds.campaignsCount, 1);
  assert.equal(envScan.foundryVtt.worldsCount, 1);

  const rsDir = path.join(tmp, "calvin-pack");
  const scaffold = await migrateService.rulesetTools("scaffold", {
    name: "Calvin & Hobbes Go Adventuring",
    outDir: rsDir,
    diceTray: ["d6", "d6"],
    coreDie: "2d6",
    attributes: [{ key: "imagination", label: "Imagination", default: 12 }, { key: "mischief", label: "Mischief", default: 10 }],
  });
  assert.equal(scaffold.ok, true);
  const smoke = await migrateService.rulesetTools("smoke", { path: rsDir });
  assert.equal(smoke.ok, true);
  assert.equal(smoke.name, "Calvin & Hobbes Go Adventuring");
  assert.equal(smoke.version, 2);
  assert.equal(smoke.profile, "custom");
  assert.ok(smoke.smoke.derivedKeys.includes("attributes"));
  console.log("ok migrateService: environment scan + v2 ruleset scaffold/validate/smoke verified");

  console.log("PASS: Phase 2 campaign migration checks complete.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
