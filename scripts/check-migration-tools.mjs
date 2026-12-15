// Phase 3 verification: tests all 5 new MCP Migration Agent Tools through
// electron/agent/tools.cjs (listTools + callTool):
//   - kraken_migrate_scan
//   - kraken_migrate_campaign
//   - kraken_pack_import
//   - kraken_pack_verify
//   - kraken_ruleset_tools (scaffold / validate / smoke)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { listTools, callTool } = require("../electron/agent/tools.cjs");
const migrateService = require("../electron/importers/migrateService.cjs");
const fgModule = require("../electron/importers/fgModule.cjs");
const books = require("../electron/books.cjs");
const packs = require("../electron/packs.cjs");

const parseOut = (res) => JSON.parse(res.content[0].text);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-phase3-"));
const campaignFile = path.join(tmp, "campaigns.json");
const outPacks = path.join(tmp, "packs");
fs.mkdirSync(outPacks, { recursive: true });

try {
  // 1. Verify all 5 tools are registered in MCP tools/list
  const names = new Set(listTools().map((t) => t.name));
  for (const name of ["kraken_migrate_scan", "kraken_migrate_campaign", "kraken_pack_import", "kraken_pack_verify", "kraken_ruleset_tools"]) {
    assert.ok(names.has(name), `Missing MCP tool ${name}`);
  }

  // Build synthetic unpacked FG module + FG campaign
  const modDir = path.join(tmp, "unpacked-fg");
  fs.mkdirSync(modDir, { recursive: true });
  fs.writeFileSync(path.join(modDir, "definition.xml"), `<root><name>Tool Test Book</name><ruleset>SiegeCore</ruleset></root>`);
  fs.writeFileSync(path.join(modDir, "db.xml"), `<root><npc><id-00001><name type="string">Wolf</name><monsterac type="string">13</monsterac><monsterhp type="number">10</monsterhp></id-00001></npc></root>`);

  const campDir = path.join(tmp, "fg-camp");
  fs.mkdirSync(campDir, { recursive: true });
  fs.writeFileSync(path.join(campDir, "campaign.xml"), `<root><ruleset>5E</ruleset></root>`);
  fs.writeFileSync(path.join(campDir, "db.xml"), `<root><charsheet><id-00001><name type="string">Aria</name></id-00001></charsheet></root>`);

  const queuedImports = [];
  const ctx = {
    migrate: {
      scan: (input) => migrateService.scanEnvironment({ targetPath: input?.path ?? "" }),
      campaign: (input) => migrateService.importCampaign(input.path, { campaignFile, name: input.name, dryRun: input.dryRun }),
      packImport: (input) => {
        const info = migrateService.classifyPath(input.path);
        queuedImports.push(info);
        return { kind: info.kind, queued: [info.path] };
      },
      packVerify: (input) => migrateService.verifyPack(input.path),
      ruleset: (input) => migrateService.rulesetTools(input.action, input),
    },
  };

  // 2. kraken_migrate_scan on unpacked FG folder & folder containing both
  const scanFolder = parseOut(await callTool("kraken_migrate_scan", { path: tmp }, ctx));
  assert.equal(scanFolder.kind, "folder");
  assert.equal(scanFolder.itemCount, 2);

  const scanMod = parseOut(await callTool("kraken_migrate_scan", { path: modDir }, ctx));
  assert.equal(scanMod.kind, "fg-module-folder");
  assert.equal(scanMod.ruleset, "Castles & Crusades");

  // 3. kraken_pack_import routes unpacked FG folder cleanly
  const impRes = parseOut(await callTool("kraken_pack_import", { path: modDir }, ctx));
  assert.equal(impRes.kind, "fg-module-folder");
  assert.equal(queuedImports.length, 1);

  // 4. Build actual .kpack and verify via kraken_pack_verify
  const built = packs.makePack(modDir, { read: (f) => fgModule.readModule(f), describe: books.describe, folder: outPacks });
  const verifyRes = parseOut(await callTool("kraken_pack_verify", { path: built.file }, ctx));
  assert.equal(verifyRes.ok, true);
  assert.equal(verifyRes.health, "clean");
  assert.equal(verifyRes.records, 1);
  assert.equal(verifyRes.byType.npc, 1);

  // 5. kraken_migrate_campaign dryRun + live import
  const dryCamp = parseOut(await callTool("kraken_migrate_campaign", { path: campDir, dryRun: true }, ctx));
  assert.equal(dryCamp.dryRun, true);
  assert.equal(dryCamp.characters, 1);

  const liveCamp = parseOut(await callTool("kraken_migrate_campaign", { path: campDir, name: "MCP Imported 5E" }, ctx));
  assert.equal(liveCamp.ok, true);
  assert.equal(liveCamp.campaign.name, "MCP Imported 5E");
  assert.equal(liveCamp.campaign.ruleset, "D&D 5E");

  // 6. kraken_ruleset_tools scaffold -> validate -> smoke
  const rsOut = path.join(tmp, "ruleset-out");
  const scaf = parseOut(await callTool("kraken_ruleset_tools", { action: "scaffold", name: "Star Raiders", outDir: rsOut }, ctx));
  assert.equal(scaf.ok, true);
  const val = parseOut(await callTool("kraken_ruleset_tools", { action: "validate", path: rsOut }, ctx));
  assert.equal(val.ok, true);
  assert.equal(val.version, 2);
  const smk = parseOut(await callTool("kraken_ruleset_tools", { action: "smoke", path: rsOut }, ctx));
  assert.equal(smk.ok, true);
  assert.ok(smk.smoke.tabCount >= 2);

  console.log("ok migration MCP tools: scan, pack_import, pack_verify, migrate_campaign (dry + live), ruleset_tools (scaffold/validate/smoke) all passed");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
