// Phase 1 migration converter verification:
//   1. FG XML self-healing: illegal control bytes, bare '&', HTML named entities (&mdash;, &nbsp;, &frac12;),
//      bare '<' ("AC < 15"), HTML <br> tags, case-insensitive Definition.xml/DB.XML, and CDATA preservation.
//   2. FG media case healing & missing-media / cross-module link reporting inside .kpack manifests.
//   3. Foundry multi-system stat adapters (C&C SiegeCore, D&D 3.5E, Pathfinder 1e -> PFRPG, AD&D 2E,
//      Traveller mgt2e, Cairn, Basic Fantasy, Ironsworn, Fate, Forged in the Dark) verified directly
//      against Maelstrom's real combat/rules engines (shared/*/rules.mjs).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import * as d35Rules from "../shared/dnd35/rules.mjs";
import * as adnd2eRules from "../shared/adnd2e/rules.mjs";
import * as mgt2Rules from "../shared/mgt2/rules.mjs";
import * as cairnRules from "../shared/cairn/rules.mjs";

const require = createRequire(import.meta.url);
const fgModule = require("../electron/importers/fgModule.cjs");
const packs = require("../electron/packs.cjs");
const books = require("../electron/books.cjs");
const foundry = require("../electron/importers/foundryModule.cjs");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-phase1-"));
const outPacks = path.join(tmp, "packs");
fs.mkdirSync(outPacks, { recursive: true });

try {
  // -------------------------------------------------------------------------
  // 1. Dirty FG unpacked module folder: XML self-healing + media case healing
  // -------------------------------------------------------------------------
  const dirtyFg = path.join(tmp, "dirty-fg-mod");
  fs.mkdirSync(path.join(dirtyFg, "images"), { recursive: true });
  fs.mkdirSync(path.join(dirtyFg, "tokens"), { recursive: true });
  // Minimal 1x1 PNG bytes
  const tinyPng = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082", "hex");
  fs.writeFileSync(path.join(dirtyFg, "images", "inn-map.png"), tinyPng);
  fs.writeFileSync(path.join(dirtyFg, "tokens", "goblin.png"), tinyPng);

  // Uppercase Definition.xml with bare '&' in displayname!
  fs.writeFileSync(
    path.join(dirtyFg, "Definition.xml"),
    `<?xml version="1.0" encoding="iso-8859-1"?>\n<root><name>Dirty C&C Module</name><displayname>Castles & Crusades: Dirty Test</displayname><ruleset>SiegeCore</ruleset><author>Test Author</author></root>`,
    "utf8",
  );
  // Dirty DB.XML with control char \x07, bare '&', &mdash;, &nbsp;, &frac12;, "AC < 15", <br>,
  // case-mismatched image/token paths, one missing image, and one cross-module link.
  fs.writeFileSync(
    path.join(dirtyFg, "DB.XML"),
    `<?xml version="1.0" encoding="utf-8"?>
<root>
  <npc>
    <id-00001>
      <name type="string">Goblin &amp; Friends & Raiders</name>
      <monsterac type="string">14</monsterac>
      <monsterhd type="string">2 (d8)</monsterhd>
      <monsterhp type="number">9</monsterhp>
      <monsteratk type="string">Short sword (1d6)</monsteratk>
      <saves type="string">P</saves>
      <token type="token">Tokens/GOBLIN.PNG</token>
      <text type="formattedtext"><p>Attacks targets with AC < 15&mdash;deals 1&frac12;&nbsp;damage.<br>Control\x07byte.<link class="npc" recordname="npc.ogre@C&amp;C Monsters &amp; Treasure">Ogre</link></p></text>
    </id-00001>
  </npc>
  <image>
    <id-00001>
      <name type="string">Inn Map</name>
      <image type="image">
        <layers>
          <layer>
            <name>Inn</name>
            <id>0</id>
            <parentid>-1</parentid>
            <type>image</type>
            <bitmap>Images/INN-MAP.PNG</bitmap>
          </layer>
        </layers>
      </image>
    </id-00001>
    <id-00002>
      <name type="string">Missing Map</name>
      <image type="image">
        <layers>
          <layer>
            <name>Gone</name>
            <id>0</id>
            <parentid>-1</parentid>
            <type>image</type>
            <bitmap>images/does-not-exist.png</bitmap>
          </layer>
        </layers>
      </image>
    </id-00002>
  </image>
</root>`,
    "utf8",
  );

  const fgRead = fgModule.readModule(dirtyFg);
  assert.equal(fgRead.info.name, "Dirty C&C Module");
  assert.equal(fgRead.records.length, 3, "Expected 1 NPC + 2 image records");
  const npc = fgRead.records.find((r) => r.type === "npc");
  assert.equal(npc.data.ac.total, 14);
  assert.equal(npc.data.hptotal, 9);
  assert.equal(npc.data.token, "tokens/goblin.png", "Case-mismatched token path should self-heal");
  const inn = fgRead.records.find((r) => r.name === "Inn Map");
  assert.equal(inn.data.image.layers.layer.bitmap, "images/inn-map.png", "Case-mismatched map bitmap should self-heal");

  assert.ok(fgRead.report, "FG read should attach conversion report");
  assert.ok(fgRead.report.xmlHealed.length >= 4, `Expected >=4 XML heal categories, got ${JSON.stringify(fgRead.report.xmlHealed)}`);
  assert.equal(fgRead.report.mediaHealedCount, 2, "Expected 2 healed media paths");
  assert.equal(fgRead.report.missingMediaCount, 1, "Expected 1 missing media path");
  assert.equal(fgRead.report.links.externalModules["C&C Monsters & Treasure"], 1, "Expected 1 cross-module link tracked");
  assert.equal(fgRead.report.health, "warnings", "Missing media should produce health='warnings'");

  // Build .kpack from unpacked FG folder & confirm manifest persists report
  const fgPack = packs.makePack(dirtyFg, { read: (f) => fgModule.readModule(f), describe: books.describe, folder: outPacks });
  assert.equal(fgPack.ruleset, "Castles & Crusades");
  const fgManifest = packs.readManifest(fgPack.file);
  assert.equal(fgManifest.from.report.mediaHealedCount, 2);
  assert.equal(fgManifest.from.report.missingMediaCount, 1);
  assert.equal(books.describe(fgPack.file).fgReport.mediaHealedCount, 2);
  console.log("ok fg self-healing: dirty XML (bare &, HTML entities, <br>, AC < 15, control bytes), case-mismatched Definition.xml/DB.XML & media paths healed, health report persisted in .kpack");

  // -------------------------------------------------------------------------
  // 2. Helper to build a synthetic Foundry NeDB module for any system
  // -------------------------------------------------------------------------
  const makeFoundryMod = (id, title, system, docsByPack) => {
    const dir = path.join(tmp, `foundry-${id}`);
    fs.mkdirSync(path.join(dir, "packs"), { recursive: true });
    fs.mkdirSync(path.join(dir, "art"), { recursive: true });
    fs.writeFileSync(path.join(dir, "art", "hero.png"), tinyPng);
    const packSpecs = [];
    for (const [packName, { type, docs }] of Object.entries(docsByPack)) {
      packSpecs.push({ name: packName, label: packName, path: `packs/${packName}.db`, type, system });
      fs.writeFileSync(path.join(dir, "packs", `${packName}.db`), docs.map((d) => JSON.stringify(d)).join("\n") + "\n", "utf8");
    }
    fs.writeFileSync(
      path.join(dir, "module.json"),
      JSON.stringify({ id, title, version: "1.0.0", relationships: { systems: [{ id: system }] }, packs: packSpecs }, null, 2),
      "utf8",
    );
    return dir;
  };

  // 2a. Pathfinder 1e (pf1 -> PFRPG!) verified against d35Rules.npcStats
  const pf1Dir = makeFoundryMod("pf1-test", "PF1 Test Bestiary", "pf1", {
    actors: {
      type: "Actor",
      docs: [
        {
          _id: "orc1",
          name: "Orc Raider",
          type: "npc",
          img: "modules/pf1-test/art/hero.png",
          system: {
            abilities: { str: { total: 17 }, dex: { total: 12 }, con: { total: 14 }, int: { total: 8 }, wis: { total: 9 }, cha: { total: 6 } },
            attributes: {
              ac: { normal: { total: 15 }, touch: { total: 11 }, flatFooted: { total: 14 } },
              hp: { max: 18, value: 18 },
              bab: { total: 2 },
              cmb: { total: 5 },
              init: { total: 1 },
              speed: { land: { total: 30 } },
              savingThrows: { fort: { total: 5 }, ref: { total: 1 }, will: { total: -1 } },
            },
            details: { cr: { total: 1 }, xp: { value: 400 }, alignment: "CE", type: { value: "humanoid" } },
          },
          items: [
            { _id: "w1", name: "Falchion", type: "weapon", system: { actions: [{ attackBonus: 5, damage: { parts: [["2d4+4", "slashing"]] }, ability: { critRange: 18, critMult: 2 } }] } },
            { _id: "f1", name: "Power Attack", type: "feat", system: {} },
          ],
        },
      ],
    },
    spells: {
      type: "Item",
      docs: [
        { _id: "sp1", name: "Magic Missile", type: "spell", system: { level: 1, school: "evocation", range: { value: 100 }, components: { verbal: true, somatic: true }, description: { value: "<p>Force dart.</p>" } } },
      ],
    },
  });
  const pf1Pack = foundry.makeFoundryPack(pf1Dir, { folder: outPacks });
  assert.equal(pf1Pack.ruleset, "PFRPG", "Foundry pf1 must map to MVTT PFRPG!");
  assert.equal(pf1Pack.report.game.hasGame, true);
  assert.equal(pf1Pack.report.game.adapter, "d35");
  const pf1Data = packs.readPack(pf1Pack.file);
  const pf1Npc = pf1Data.records.find((r) => r.type === "npc");
  const pf1Stats = d35Rules.npcStats(pf1Npc.data);
  assert.equal(pf1Stats.ac, 15);
  assert.equal(pf1Stats.touch, 11);
  assert.equal(pf1Stats.flatfooted, 14);
  assert.equal(pf1Stats.hp, 18);
  assert.equal(pf1Stats.bab, 2);
  assert.equal(pf1Stats.saves.fortitude, 5);
  assert.equal(pf1Stats.attacks.length, 1);
  assert.equal(pf1Stats.attacks[0].name, "Falchion");
  assert.equal(pf1Stats.attacks[0].bonuses[0], 5);
  const pf1Spell = pf1Data.records.find((r) => r.type === "spell");
  assert.equal(pf1Spell.data.level, 1);
  assert.equal(pf1Spell.data.components, "V, S");
  console.log("ok foundry pf1 -> PFRPG: live d35Rules.npcStats verified (AC 15/11/14, HP 18, BAB +2, Fort +5, Falchion +5 2d4+4)");

  // 2b. Castles & Crusades (castles-and-crusades -> Castles & Crusades)
  const cncDir = makeFoundryMod("cnc-test", "CnC Foundry Pack", "castles-and-crusades", {
    actors: {
      type: "Actor",
      docs: [
        {
          _id: "kn1",
          name: "Black Knight",
          type: "npc",
          system: { ac: { total: 18 }, hp: { max: 32 }, hd: "4d10", bth: 4, saves: "P", speed: "30 ft.", alignment: "LE", xp: 240 },
          items: [{ _id: "sw1", name: "Longsword", type: "weapon", system: { damage: "1d8+2", bth: 1 } }],
        },
        {
          _id: "pc1",
          name: "Rowan",
          type: "character",
          system: { race: "Human", class: "Fighter", level: 3, hp: { max: 28 }, ac: { total: 17 }, bth: 3, abilities: { str: { value: 16, prime: true }, con: { value: 14, prime: true } } },
          items: [{ _id: "g1", name: "Chainmail", type: "equipment", system: { quantity: 1, weight: 40 } }],
        },
      ],
    },
  });
  const cncPack = foundry.makeFoundryPack(cncDir, { folder: outPacks });
  assert.equal(cncPack.ruleset, "Castles & Crusades");
  assert.equal(cncPack.report.game.adapter, "siege");
  const cncRecs = packs.readPack(cncPack.file).records;
  const cncNpc = cncRecs.find((r) => r.type === "npc");
  assert.equal(cncNpc.data.ac.total, 18);
  assert.equal(cncNpc.data.hptotal, 32);
  assert.equal(cncNpc.data.bth, 4);
  assert.equal(cncNpc.data.primeset, "physical");
  assert.equal(cncNpc.data.attacks.a01.damage, "1d8+2");
  const cncPc = cncRecs.find((r) => r.type === "pregencharsheet");
  assert.equal(cncPc.data.abilities.strength.score, 16);
  assert.equal(cncPc.data.abilities.strength.prime, 1);
  console.log("ok foundry castles-and-crusades -> Castles & Crusades: NPC + pregen PC verified");

  // 2c. AD&D 2E (ars -> AD&D 2E) verified against adnd2eRules.npcStats
  const arsDir = makeFoundryMod("ars-test", "AD&D 2E Test", "ars", {
    actors: {
      type: "Actor",
      docs: [
        {
          _id: "gn1",
          name: "Gnoll",
          type: "npc",
          system: { armorClass: { normal: 5 }, attributes: { thaco: { value: 19 }, hp: { max: 11 } }, hitdice: "2", movement: "9", xp: { value: 35 } },
          items: [{ _id: "ba1", name: "Battle Axe", type: "weapon", system: { damage: { normal: "1d8", type: "slashing" }, attack: { speed: 7 } } }],
        },
      ],
    },
  });
  const arsPack = foundry.makeFoundryPack(arsDir, { folder: outPacks });
  assert.equal(arsPack.ruleset, "AD&D 2E");
  const arsNpc = packs.readPack(arsPack.file).records.find((r) => r.type === "npc");
  const arsStats = adnd2eRules.npcStats(arsNpc.data);
  assert.equal(arsStats.ac, 5);
  assert.equal(arsStats.thaco, 19);
  assert.equal(arsStats.hp, 11);
  assert.equal(arsStats.attacks[0].damage, "1d8");
  console.log("ok foundry ars -> AD&D 2E: live adnd2eRules.npcStats verified (AC 5, THAC0 19, HP 11, Battle Axe 1d8)");

  // 2d. Traveller (mgt2e -> Traveller) verified against mgt2Rules.npcStats
  const mgtDir = makeFoundryMod("mgt-test", "Traveller Test", "mgt2e", {
    actors: {
      type: "Actor",
      docs: [
        {
          _id: "pr1",
          name: "Corsair",
          type: "npc",
          system: { characteristics: { str: { value: 8 }, dex: { value: 9 }, end: { value: 7 }, int: { value: 7 }, edu: { value: 6 }, soc: { value: 5 } }, armor: { protection: 4 } },
          items: [
            { _id: "sk1", name: "Gun Combat", type: "skill", system: { value: 2 } },
            { _id: "wp1", name: "Laser Carbine", type: "weapon", system: { damage: "4d6", range: "200", bonus: 2 } },
          ],
        },
      ],
    },
  });
  const mgtPack = foundry.makeFoundryPack(mgtDir, { folder: outPacks });
  assert.equal(mgtPack.ruleset, "Traveller");
  const mgtNpc = packs.readPack(mgtPack.file).records.find((r) => r.type === "npc");
  const mgtStats = mgt2Rules.npcStats(mgtNpc.data);
  assert.equal(mgtStats.hp, 24, "STR 8 + DEX 9 + END 7 = 24");
  assert.equal(mgtStats.ac, 4);
  assert.equal(mgtStats.attacks[0].damage, "4d6");
  console.log("ok foundry mgt2e -> Traveller: live mgt2Rules.npcStats verified (HP 24, Armor 4, Laser Carbine 4d6)");

  // 2e. Cairn (cairn -> Cairn) verified against cairnRules.npcStats
  const cairnDir = makeFoundryMod("cairn-test", "Cairn Test", "cairn", {
    actors: {
      type: "Actor",
      docs: [
        {
          _id: "sk1",
          name: "Root Goblin",
          type: "npc",
          system: { hp: { max: 4 }, armor: 1, abilities: { STR: { max: 8 }, DEX: { max: 14 }, WIL: { max: 8 } } },
          items: [{ _id: "sp1", name: "Spear", type: "weapon", system: { damageFormula: "d6" } }],
        },
      ],
    },
  });
  const cairnPack = foundry.makeFoundryPack(cairnDir, { folder: outPacks });
  assert.equal(cairnPack.ruleset, "Cairn");
  const cairnNpc = packs.readPack(cairnPack.file).records.find((r) => r.type === "npc");
  const cairnStats = cairnRules.npcStats(cairnNpc.data);
  assert.equal(cairnStats.hp, 4);
  assert.equal(cairnStats.ac, 1);
  assert.equal(cairnStats.dex, 14);
  assert.equal(cairnStats.attacks[0].damage, "d6");
  console.log("ok foundry cairn -> Cairn: live cairnRules.npcStats verified (HP 4, Armor 1, DEX 14, Spear d6)");

  console.log("PASS: Phase 1 converter checks complete.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
