// End-to-end verification of Maelstrom VTT's universal declarative ruleset-pack engine
// (shared/packgame/expr.mjs + shared/packgame/custom.mjs + electron/packGame.cjs + electron/combat.cjs).
// Proves 3 radically different rulesets drop in as .kpack files with ZERO MVTT engine code edits:
//   1. "Frontier 2d6" (Cepheus / Traveller-style 2d6 + Boon/Bane + Effect + END->STR->DEX damage cascade + acceptFrom Traveller)
//   2. "Ironcrown d20" (Modern d20 + floor((score-10)/2) + adv/dis + lookupRecord + level-up + ruleset.json alias)
//   3. "Shadowclock" (Dice pools: pool-highest FitD-style & pool-count successes + custom roll kinds)
//
// Run: node scripts/check-universal-ruleset.mjs
import "./loopback.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { zipSync, strToU8 } from "fflate";

const require = createRequire(import.meta.url);
const { FORMAT, VERSION } = require("../electron/packs.cjs");
const { createBookShelf, fitsRuleset } = require("../electron/books.cjs");
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { registerPackGame } = await import("../shared/packgame/register.mjs");
const { evalExpr, parseExpr } = await import("../shared/packgame/expr.mjs");
const { campaignRulesets, rulesetNamed } = await import("../shared/rulesets/registry.mjs");

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

const passed = [];
const ok = (msg) => {
  passed.push(msg);
  console.log(`  OK: ${msg}`);
};

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-universal-ruleset-"));
const makePack = (fileName, manifest, records, extra = {}) => {
  const out = path.join(folder, `${fileName}.kpack`);
  fs.writeFileSync(
    out,
    zipSync({
      "kraken-pack.json": strToU8(
        JSON.stringify({
          format: FORMAT,
          version: VERSION,
          name: fileName,
          title: fileName,
          kind: "rules",
          hasBook: false,
          ...manifest,
        }),
      ),
      "records.json": strToU8(JSON.stringify(records)),
      ...extra,
    }),
  );
  return out;
};

// =================================================================================================
// 0. Formula Engine Security & Unit Checks
// =================================================================================================
assert(evalExpr("floor((15 - 10) / 2)", {}) === 2, "d20 mod math");
assert(evalExpr("hex(10) + hex(15)", {}) === "AF", "UPP hex formatting");
assert(evalExpr("clamp(25, 0, 18)", {}) === 18, "clamp");
assert(evalExpr("a.__proto__", { a: {} }) === undefined, "blocks __proto__");
assert(evalExpr("a.constructor", { a: {} }) === undefined, "blocks constructor");
let badThrown = false;
try {
  parseExpr("1 + (2 *");
} catch {
  badThrown = true;
}
assert(badThrown, "rejects malformed expression");
ok("formula engine math, hex, clamp, prototype safety, and syntax rejection");

// =================================================================================================
// 1. Archetype 1: "Frontier 2d6" (Cepheus / Traveller-style Sci-Fi)
// =================================================================================================
const frontierGame = {
  format: "maelstrom-game",
  version: 2,
  profile: "custom",
  id: "frontier2d6",
  name: "Frontier 2d6",
  gm: "Referee",
  blurb: "2d6 hard sci-fi powered purely by a drop-in ruleset .kpack.",
  acceptFrom: ["Traveller", "Cepheus Engine"],
  dice: {
    tray: ["d6", "d3", "d66"],
    modifiers: { presets: ["boon", "bane", "plus1", "plus2", "minus2"] },
  },
  coins: [{ key: "Cr", name: "Credits", value: 1 }],
  party: { currency: ["Cr"], xp: "none" },
  advancement: { mode: "none", noLevelsMessage: "Frontier 2d6 characters improve skills through training, not levels." },
  lookupTables: {
    dm: [
      [0, 0, -3],
      [1, 2, -2],
      [3, 5, -1],
      [6, 8, 0],
      [9, 11, 1],
      [12, 14, 2],
      [15, 99, 3],
    ],
  },
  defaults: {
    career: "Scout",
    abilities: {
      str: { score: 7, current: 7 },
      dex: { score: 9, current: 9 },
      end: { score: 8, current: 8 },
      int: { score: 10, current: 10 },
      edu: { score: 8, current: 8 },
      soc: { score: 6, current: 6 },
    },
    skills: {
      pilot: { name: "Pilot", rank: 2, stat: "dex" },
      guncombat: { name: "Gun Combat", rank: 1, stat: "dex" },
    },
    inventorylist: {},
    notes: "",
  },
  derive: [
    {
      forEach: "abilities",
      set: {
        current: "has(row.current) || row.current == 0 ? clamp(row.current, 0, row.score) : row.score",
        bonus: "range(row.current, 'dm')",
        hex: "hex(row.score)",
      },
    },
    {
      set: "upp",
      expr: "concat(abilities.str.hex, abilities.dex.hex, abilities.end.hex, abilities.int.hex, abilities.edu.hex, abilities.soc.hex)",
    },
    {
      forEach: "skills",
      set: {
        total: "row.rank + abilities[row.stat].bonus",
      },
    },
    {
      set: "armor.total",
      expr: "maxOf(inventorylist, 'protection', 'carried == 2')",
    },
    {
      set: "initiative.total",
      expr: "max(abilities.dex.bonus, abilities.int.bonus)",
    },
    {
      buildList: "attacks",
      from: "inventorylist",
      where: "row.carried == 2 && has(row.damage)",
      map: {
        name: "row.name",
        damage: "row.damage",
        ap: "num(row.ap, 0)",
        bonus: "abilities.dex.bonus + num(skills[row.skill].rank, 0)",
        range: "str(row.range)",
      },
    },
  ],
  rolls: {
    check: {
      die: "2d6",
      advantageDie: "3d6kh2",
      disadvantageDie: "3d6kl2",
      mode: "roll-over",
      modifier: "row.bonus + mod",
      target: "8",
      showMargin: true,
      marginLabel: "Effect",
      tag: "CHECK",
      label: "{upper(key)} check",
      outcomes: [
        { when: "margin >= 6", label: "EXCEPTIONAL SUCCESS", success: true },
        { when: "margin >= 0", label: "SUCCESS", success: true },
        { when: "margin <= -6", label: "EXCEPTIONAL FAILURE", success: false },
        { when: "true", label: "FAILURE", success: false },
      ],
    },
    skill: {
      die: "2d6",
      advantageDie: "3d6kh2",
      disadvantageDie: "3d6kl2",
      mode: "roll-over",
      modifier: "row.total + mod",
      target: "8",
      showMargin: true,
      marginLabel: "Effect",
      tag: "TASK",
      label: "{row.name}",
      outcomes: [
        { when: "margin >= 6", label: "EXCEPTIONAL SUCCESS", success: true },
        { when: "margin >= 0", label: "SUCCESS", success: true },
        { when: "margin <= -6", label: "EXCEPTIONAL FAILURE", success: false },
        { when: "true", label: "FAILURE", success: false },
      ],
    },
  },
  combat: {
    initiative: { die: "2d6", bonus: "initiative.total", order: "high" },
    health: {
      damageMode: "pool-cascade",
      cascadePaths: ["abilities.end.current", "abilities.str.current", "abilities.dex.current"],
      maxPaths: ["abilities.end.score", "abilities.str.score", "abilities.dex.score"],
      armor: "armor.total",
      deadAt: 0,
      dyingAt: 0,
    },
    attack: {
      die: "2d6",
      advantageDie: "3d6kh2",
      disadvantageDie: "3d6kl2",
      mode: "roll-over",
      modifier: "weapon.bonus + mod",
      target: "8",
      showMargin: true,
      marginLabel: "Effect",
      addMarginToDamage: true,
    },
    damage: { armorSubtracts: true, minDamage: 0 },
    npc: { hp: "hits", ac: "armor", armor: "armor", init: "init", attacksPath: "attacks" },
  },
  drop: [
    {
      type: "item",
      action: "append-map",
      into: "inventorylist",
      readyIf: "has(source.damage) || num(source.protection, 0) > 0",
      fields: { count: "1" },
      summary: "Equipped {source.name}.",
    },
    {
      type: "skill",
      action: "append-map",
      into: "skills",
      keyField: "key",
      fields: { rank: "num(source.rank, 0)", stat: "coalesce(source.stat, 'int')" },
      summary: "Learned skill {source.name}.",
    },
  ],
  sheet: {
    level: "arrange",
    className: "sheet-mgt2",
    header: {
      identity: [
        { path: "career", label: "Career", hook: "career", field: { kind: "text", label: "Career" } },
        { path: "upp", label: "UPP", hook: "upp" },
      ],
    },
    top: [{ part: "strip", items: [{ kind: "modifier", key: "mod", label: "DM", aria: "Task DM", min: -10, max: 10 }] }],
    tabs: [
      {
        id: "main",
        label: "Main",
        parts: [
          {
            part: "statBlock",
            label: "Characteristics",
            hook: "ability",
            plain: true,
            rows: [
              { key: "str", label: "Strength" },
              { key: "dex", label: "Dexterity" },
              { key: "end", label: "Endurance" },
              { key: "int", label: "Intellect" },
              { key: "edu", label: "Education" },
              { key: "soc", label: "Social Standing" },
            ],
            columns: [
              { label: "Score", path: "abilities.{key}.score", field: { kind: "number", label: "{key} score" } },
              { label: "Now", path: "abilities.{key}.current", field: { kind: "number", label: "{key} current" } },
            ],
            roll: { action: { roll: "check", bonus: "mod" }, hook: "roll-check", label: "{abilities.{key}.bonus|signed}", aria: "{key} check" },
          },
          {
            part: "derived",
            className: "five-vitals",
            boxes: [
              { label: "Armor", path: "armor.total" },
              { label: "Initiative", path: "initiative.total" },
            ],
          },
        ],
      },
      {
        id: "skills",
        label: "Skills",
        page: "panel",
        parts: [
          {
            part: "skills",
            path: "skills",
            hook: "skill",
            field: { path: "rank", kind: "number", label: "{name} rank" },
            name: "name",
            roll: { action: { roll: "skill", bonus: "mod", keyAs: "skill" }, hook: "roll-skill", label: "{total|signed}", aria: "Roll {name}" },
          },
        ],
      },
      {
        id: "combat",
        label: "Combat",
        page: "panel",
        parts: [
          {
            part: "list",
            path: "attacks",
            hook: "attack",
            name: { path: "name", bold: true, flat: true },
            rowActions: [
              { hook: "attack", label: "{bonus|signed}", action: { ct: "attack", key: "weapon" } },
              { hook: "damage", label: "{damage}", action: { ct: "damage-roll", key: "weapon" } },
            ],
          },
        ],
      },
      {
        id: "inventory",
        label: "Gear",
        page: "panel",
        parts: [
          {
            part: "list",
            path: "inventorylist",
            hook: "item",
            select: { path: "carried", kind: "select", number: true, label: "{name} status", options: [{ value: "2", label: "Ready" }, { value: "1", label: "Carried" }] },
            fields: [{ path: "count", kind: "number", label: "{name} count", default: 1 }],
            name: { path: "name" },
            remove: { aria: "Drop {name}", title: "Drop" },
          },
          { part: "coins", path: "coins", aria: "{name}", upper: true },
        ],
      },
      {
        id: "notes",
        label: "Notes",
        page: "panel",
        parts: [{ part: "notes", fields: [{ path: "notes", label: "Notes", kind: "textarea", bare: true }] }],
      },
    ],
  },
  wizard: {
    title: "New Frontier 2d6 Character",
    aria: "Frontier 2d6 wizard",
    steps: [
      {
        id: "stats",
        title: "Characteristics",
        parts: [
          {
            kind: "roll-stats",
            into: "abilities",
            hook: "f2d6-stats",
            formula: "2d6",
            label: "{label} (2d6)",
            button: "Roll 2d6",
            stats: [
              { key: "str", label: "Strength", short: "STR" },
              { key: "dex", label: "Dexterity", short: "DEX" },
              { key: "end", label: "Endurance", short: "END" },
              { key: "int", label: "Intellect", short: "INT" },
              { key: "edu", label: "Education", short: "EDU" },
              { key: "soc", label: "Social", short: "SOC" },
            ],
          },
        ],
      },
      {
        id: "details",
        title: "Identity",
        parts: [{ kind: "text", into: "name", label: "Name", aria: "Name", placeholder: "", free: { aria: "Name", placeholder: "Name" } }],
      },
    ],
  },
};

makePack(
  "Frontier 2d6 Core",
  { ruleset: "Frontier 2d6" },
  [
    { id: "f2d6:item.lasercarbine", type: "item", name: "Laser Carbine", visibility: "all", source: "Frontier 2d6 Core", data: { type: "Weapon", skill: "guncombat", damage: "3d6", ap: 2, range: "Medium" } },
    { id: "f2d6:item.flakjacket", type: "item", name: "Flak Jacket", visibility: "all", source: "Frontier 2d6 Core", data: { type: "Armor", protection: 5 } },
    { id: "f2d6:skill.astrogation", type: "skill", name: "Astrogation", visibility: "all", source: "Frontier 2d6 Core", data: { key: "astrogation", stat: "int", rank: 1 } },
    { id: "f2d6:npc.pirate", type: "npc", name: "Corsair Raider", visibility: "gm", source: "Frontier 2d6 Core", data: { hits: 18, armor: 4, init: 1, attacks: [{ name: "Autopistol", bonus: 2, damage: "2d6", ap: 0 }] } },
  ],
  { "game.json": strToU8(JSON.stringify(frontierGame)) },
);

// A separate Traveller adventure pack (proves acceptFrom works!)
makePack(
  "Belt Pirates Adventure",
  { ruleset: "Traveller", kind: "adventure", hasStory: true },
  [{ id: "belt:npc.boss", type: "npc", name: "Corsair Captain", visibility: "gm", source: "Belt Pirates Adventure", data: { hits: 22, armor: 6 } }],
);

// =================================================================================================
// 2. Archetype 2: "Ironcrown d20" (Modern d20 Fantasy, using ruleset.json alias)
// =================================================================================================
const d20Game = {
  format: "maelstrom-game",
  version: 2,
  profile: "custom",
  id: "ironcrownd20",
  name: "Ironcrown d20",
  blurb: "Modern d20 fantasy with advantage/disadvantage and declarative level-up.",
  coins: [{ key: "GP", name: "Gold", value: 1 }],
  party: { currency: ["GP"], xp: "xp" },
  defaults: {
    className: "Paladin",
    level: 1,
    exp: 0,
    abilities: {
      str: { score: 16 },
      dex: { score: 12 },
      con: { score: 14 },
      int: { score: 10 },
      wis: { score: 12 },
      cha: { score: 14 },
    },
    hp: { total: 12, wounds: 0 },
    inventorylist: {},
  },
  derive: [
    { lookupRecord: { type: "class", namePath: "className", into: "_cls" } },
    { forEach: "abilities", set: { bonus: "floor((row.score - 10) / 2)" } },
    { set: "proficiency", expr: "2 + floor((level - 1) / 4)" },
    { set: "ac.total", expr: "10 + abilities.dex.bonus + maxOf(inventorylist, 'acBonus', 'carried == 2')" },
    { set: "initiative.total", expr: "abilities.dex.bonus" },
    { set: "classHitDie", expr: "coalesce(_cls.hitdie, '1d8')" },
    {
      buildList: "attacks",
      from: "inventorylist",
      where: "row.carried == 2 && has(row.damage)",
      map: {
        name: "row.name",
        bonus: "abilities.str.bonus + proficiency",
        damage: "row.damage",
        damageBonus: "abilities.str.bonus",
      },
    },
  ],
  rolls: {
    check: {
      die: "1d20",
      advantageDie: "2d20kh1",
      disadvantageDie: "2d20kl1",
      mode: "roll-over",
      modifier: "row.bonus + mod",
      target: "10",
      naturalSuccess: 20,
      naturalFail: 1,
      tag: "CHECK",
      label: "{upper(key)} check",
    },
    save: {
      die: "1d20",
      advantageDie: "2d20kh1",
      disadvantageDie: "2d20kl1",
      mode: "roll-over",
      modifier: "abilities[key].bonus + proficiency + mod",
      target: "12",
      naturalSuccess: 20,
      naturalFail: 1,
      tag: "SAVE",
      label: "{upper(key)} save",
    },
  },
  combat: {
    initiative: { die: "1d20", bonus: "initiative.total", order: "high" },
    health: { max: "hp.total", woundsPath: "hp.wounds", armor: "ac.total", deadAt: 0, dyingAt: 0 },
    attack: { die: "1d20", advantageDie: "2d20kh1", disadvantageDie: "2d20kl1", mode: "roll-over", modifier: "weapon.bonus + mod", target: "target.ac", naturalHit: 20, naturalMiss: 1 },
    damage: { minDamage: 1, armorSubtracts: false },
    saves: [{ key: "str", label: "Strength" }, { key: "dex", label: "Dexterity" }],
    npc: { hp: "hp", ac: "ac", init: "init", xp: "xp", attacksPath: "attacks" },
  },
  advancement: {
    mode: "xp",
    levelPath: "level",
    maxLevel: 20,
    hpDie: "{classHitDie}",
    onLevelUp: [{ set: "hp.total", expr: "hp.total + gain + abilities.con.bonus" }],
    message: "Now level {level} {className} (HP {hp.total}, Prof +{proficiency}).",
  },
};

makePack(
  "Ironcrown Core",
  { ruleset: "Ironcrown d20" },
  [
    { id: "ic:class.paladin", type: "class", name: "Paladin", visibility: "all", source: "Ironcrown Core", data: { hitdie: "1d10" } },
    { id: "ic:item.longsword", type: "item", name: "Longsword", visibility: "all", source: "Ironcrown Core", data: { type: "Weapon", damage: "1d8" } },
    { id: "ic:item.breastplate", type: "item", name: "Breastplate", visibility: "all", source: "Ironcrown Core", data: { type: "Armor", acBonus: 4 } },
    { id: "ic:npc.orc", type: "npc", name: "Orc Warrior", visibility: "gm", source: "Ironcrown Core", data: { hp: 15, ac: 13, init: 1, xp: 100, attacks: [{ name: "Greataxe", bonus: 5, damage: "1d12+3" }] } },
  ],
  { "ruleset.json": strToU8(JSON.stringify(d20Game)) },
);

// =================================================================================================
// 3. Archetype 3: "Shadowclock" (Dice Pool Narrative — pool-highest & pool-count + custom rollKinds)
// =================================================================================================
const poolGame = {
  format: "maelstrom-game",
  version: 2,
  profile: "custom",
  id: "shadowclock",
  name: "Shadowclock",
  blurb: "Dice-pool narrative game (highest-die actions & count-successes fortune rolls).",
  party: { currency: [], xp: "none" },
  defaults: {
    actions: {
      prowl: { name: "Prowl", dots: 3 },
      wreck: { name: "Wreck", dots: 2 },
    },
    hp: { total: 6, wounds: 0 },
  },
  rolls: {
    action: {
      die: "{max(1, row.dots + mod)}d6",
      mode: "pool-highest",
      tag: "ACTION",
      label: "{row.name}",
      outcomes: [
        { when: "sixes >= 2", label: "CRITICAL", success: true },
        { when: "highest == 6", label: "FULL SUCCESS", success: true },
        { when: "highest >= 4", label: "PARTIAL SUCCESS", success: true },
        { when: "true", label: "BAD OUTCOME", success: false },
      ],
    },
    fortune: {
      die: "{max(1, mod)}d6",
      mode: "pool-count",
      successAt: 5,
      target: "2",
      tag: "FORTUNE",
      label: "Fortune pool",
    },
  },
  sheet: {
    level: "arrange",
    className: "sheet-5e",
    header: { identity: [] },
    tabs: [
      {
        id: "main",
        label: "Actions",
        parts: [
          {
            part: "skills",
            path: "actions",
            hook: "action",
            field: { path: "dots", kind: "number", label: "{name} dots" },
            name: "name",
            roll: { action: { roll: "action", keyAs: "attribute" }, hook: "roll-action", label: "{dots}d", aria: "Roll {name}" },
          },
        ],
      },
    ],
  },
};

makePack("Shadowclock Core", { ruleset: "Shadowclock" }, [], { "game.json": strToU8(JSON.stringify(poolGame)) });

// =================================================================================================
// RUN LIVE TABLE TESTS ACROSS ALL 3 ARCHETYPES
// =================================================================================================
const shelf = createBookShelf({ folder });
const infos = shelf.list();
const gamePacks = infos.filter((i) => i.game);
assert(gamePacks.length === 3, `expected 3 custom ruleset packs (incl. ruleset.json), got ${gamePacks.length}`);
for (const info of gamePacks) registerPackGame(info.game);

assert(rulesetNamed("Frontier 2d6")?.id === "packfrontier2d6", "Frontier 2d6 registered");
assert(rulesetNamed("Ironcrown d20")?.id === "packironcrownd20", "Ironcrown d20 registered via ruleset.json");
assert(rulesetNamed("Shadowclock")?.id === "packshadowclock", "Shadowclock registered");
assert(campaignRulesets().some((r) => r.name === "Frontier 2d6"), "Frontier 2d6 on campaign screen");

// Verify acceptFrom cross-compatibility: Traveller adventure fits Frontier 2d6, NOT Ironcrown d20!
const travAdv = infos.find((i) => i.name === "Belt Pirates Adventure");
assert(fitsRuleset(travAdv, "Frontier 2d6"), "acceptFrom: Traveller adventure fits Frontier 2d6");
assert(!fitsRuleset(travAdv, "Ironcrown d20"), "Traveller adventure does NOT fit Ironcrown d20");
assert(!fitsRuleset(travAdv, "AD&D 2E"), "Traveller adventure does NOT fit AD&D 2E");
ok("pack discovery (game.json & ruleset.json), registration, and acceptFrom compatibility");

// --- LIVE TEST 1: Frontier 2d6 ---
const runTool = async (server, name, args = {}) => {
  const result = await callTool(name, args, { table: () => server });
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return JSON.parse(result.content[0].text);
};

let srv = createTableServer({ ruleset: "Frontier 2d6", books: shelf });
try {
  await srv.listen({ port: 0, password: "" });
  const agent = srv.agent;
  await agent.activateBook("Frontier 2d6 Core");
  await new Promise((r) => setTimeout(r, 200));

  // Build character
  const built = await runTool(srv, "kraken_build_character", {
    spec: { name: "Kira Vance", career: "Free Trader", abilities: { str: 7, dex: 10, end: 8, int: 11, edu: 9, soc: 6 } },
    owner: "Alex",
  });
  const kira = agent.records.get(built.id);
  assert(kira.data.upp === "7A8B96", `expected UPP 7A8B96, got ${kira.data.upp}`);
  assert(kira.data.abilities.dex.bonus === 1 && kira.data.abilities.int.bonus === 1, "DM range table evaluated");
  assert(kira.data.skills.pilot.total === 3, `expected Pilot total 3 (rank 2 + DEX +1), got ${kira.data.skills.pilot.total}`);
  ok("Frontier 2d6: character build, UPP hex, DM range table, and skill totals");

  // Edit whitelist (auto-derived from sheet!): allow valid edit, reject forbidden path
  await runTool(srv, "kraken_character_edit", { id: kira.id, changes: [{ path: "abilities.str.score", value: 12 }, { path: "abilities.str.current", value: 12 }, { path: "notes", value: "Owns a Far Trader." }] });
  const kiraEdited = agent.records.get(kira.id);
  assert(kiraEdited.data.upp === "CA8B96" && kiraEdited.data.abilities.str.bonus === 2 && kiraEdited.data.notes === "Owns a Far Trader.", "auto-edit whitelist allowed valid edits & re-derived");
  let blockedEdit = false;
  try {
    await runTool(srv, "kraken_character_edit", { id: kira.id, changes: [{ path: "admin.hack", value: 99 }] });
  } catch {
    blockedEdit = true;
  }
  assert(blockedEdit, "auto-edit whitelist blocked unauthorized path");
  ok("Frontier 2d6: auto-generated edit whitelist (allows sheet paths, blocks arbitrary paths)");

  // Drag-and-drop items & skills onto sheet
  const { dropOnCharacter } = require("../electron/siege.cjs");
  const rifle = agent.records.list({ type: "item" }).find((r) => r.name === "Laser Carbine");
  const jacket = agent.records.list({ type: "item" }).find((r) => r.name === "Flak Jacket");
  const astro = agent.records.list({ type: "skill" }).find((r) => r.name === "Astrogation");
  await dropOnCharacter(agent, agent.records.get(kira.id), rifle, "GM");
  await dropOnCharacter(agent, agent.records.get(kira.id), jacket, "GM");
  await dropOnCharacter(agent, agent.records.get(kira.id), astro, "GM");
  const kiraArmed = agent.records.get(kira.id);
  assert(kiraArmed.data.armor.total === 5, `expected armor 5, got ${kiraArmed.data.armor.total}`);
  assert(Object.keys(kiraArmed.data.attacks).length === 1, "buildList derived Laser Carbine attack");
  assert(kiraArmed.data.attacks[Object.keys(kiraArmed.data.attacks)[0]].bonus === 2, "Laser Carbine attack bonus = DEX(+1) + Gun Combat(1) = +2");
  assert(kiraArmed.data.skills.astrogation.total === 2, "dropped Astrogation skill derived total = 1 + INT(+1) = 2");
  ok("Frontier 2d6: declarative drop (weapon/armor/skill) + buildList attacks + armor derivation");

  // Boon skill roll (forced dice: 6, 5, 1 -> 3d6kh2 keeps 6+5=11 + Pilot 3 = 14 vs 8 => Effect +6 EXCEPTIONAL SUCCESS!)
  agent.dice.force([6, 5, 1]);
  const boonRoll = await runTool(srv, "kraken_siege_check", { id: kira.id, kind: "skill", skill: "pilot", advantage: "boon" });
  assert(boonRoll.total === 14 && boonRoll.margin === 6 && boonRoll.verdict === "EXCEPTIONAL SUCCESS", `expected 14/+6/EXCEPTIONAL SUCCESS, got ${JSON.stringify(boonRoll)}`);
  ok("Frontier 2d6: Boon 3d6kh2 skill check with Effect +6 EXCEPTIONAL SUCCESS");

  // Combat: add Kira & Corsair Raider, attack with Effect added to damage, armor subtracted minus AP, then pool-cascade damage on Kira!
  const pirateRec = agent.records.list({ type: "npc" }).find((r) => r.name === "Corsair Raider");
  const kiraCt = await agent.combat.add({ recordId: kira.id, faction: "friend" }, agent.seat);
  const pirateCt = await agent.combat.add({ recordId: pirateRec.id, faction: "foe" }, agent.seat);
  assert(pirateCt.hp === 18 && pirateCt.ac === 4, `expected Corsair HP 18 AC 4, got ${pirateCt.hp}/${pirateCt.ac}`);
  await runTool(srv, "kraken_combat", { action: "target", id: kiraCt.id, targetId: pirateCt.id, on: true });
  const atkKey = Object.keys(kiraArmed.data.attacks)[0];
  // Forced dice: [5, 5] -> 10 + bonus 2 = 12 vs 8 => Effect +4; then damage [4, 4, 4] = 12 + Effect 4 = 16 - (armor 4 - AP 2 = 2) = 14 damage!
  agent.dice.force([5, 5, 4, 4, 4]);
  const atkRes = await agent.combat.attack({ recordId: kira.id }, atkKey, agent.seat, "Kira Vance");
  assert(atkRes[0].hit && atkRes[0].margin === 4, `expected hit margin +4, got ${JSON.stringify(atkRes[0])}`);
  const dmgRes = await agent.combat.damageRoll({ recordId: kira.id }, atkKey, agent.seat, "Kira Vance");
  assert(dmgRes.total === 14, `expected 14 damage (12 + 4 effect - 2 net armor), got ${dmgRes.total}`);
  // Pool-cascade damage on Kira: END is 8, STR is 12 -> 10 damage drains END 8->0 and STR 12->10!
  await agent.combat.damage(kiraCt.id, 10, agent.seat);
  const kiraHurt = agent.records.get(kira.id);
  assert(kiraHurt.data.abilities.end.current === 0 && kiraHurt.data.abilities.str.current === 10 && kiraHurt.data.abilities.dex.current === 10, `expected END=0 STR=10 DEX=10, got END=${kiraHurt.data.abilities.end.current} STR=${kiraHurt.data.abilities.str.current} DEX=${kiraHurt.data.abilities.dex.current}`);
  ok("Frontier 2d6: combat attack + Effect-to-damage + AP/armor subtraction + END->STR->DEX damage cascade");

  // XP & levelUp cleanly rejected when configured as none
  let xpRejected = false;
  try {
    await require("../electron/party.cjs").awardXP(agent, 100, "GM");
  } catch {
    xpRejected = true;
  }
  assert(xpRejected, "party.xp='none' cleanly rejects XP");
  let lvlRejected = false;
  try {
    await runTool(srv, "kraken_level_up", { id: kira.id });
  } catch {
    lvlRejected = true;
  }
  assert(lvlRejected, "advancement.mode='none' cleanly rejects levelUp");
  ok("Frontier 2d6: party.xp='none' and advancement.mode='none' guards");
} finally {
  await srv.stop?.();
}

// --- LIVE TEST 2: Ironcrown d20 ---
srv = createTableServer({ ruleset: "Ironcrown d20", books: shelf });
try {
  await srv.listen({ port: 0, password: "" });
  const agent = srv.agent;
  await agent.activateBook("Ironcrown Core");
  await new Promise((r) => setTimeout(r, 200));

  const built = await runTool(srv, "kraken_build_character", { spec: { name: "Ser Roland", className: "Paladin" } });
  const roland = agent.records.get(built.id);
  assert(roland.data.abilities.str.bonus === 3 && roland.data.proficiency === 2 && roland.data.classHitDie === "1d10", "Ironcrown d20 derive + lookupRecord class hitdie");

  // Drop weapon & armor
  const { dropOnCharacter } = require("../electron/siege.cjs");
  const sword = agent.records.list({ type: "item" }).find((r) => r.name === "Longsword");
  const armor = agent.records.list({ type: "item" }).find((r) => r.name === "Breastplate");
  await dropOnCharacter(agent, agent.records.get(roland.id), sword, "GM");
  await dropOnCharacter(agent, agent.records.get(roland.id), armor, "GM");
  const armed = agent.records.get(roland.id);
  assert(armed.data.ac.total === 15, `expected AC 15 (10 + DEX 1 + Breastplate 4), got ${armed.data.ac.total}`);

  // Advantage check (forced: [3, 18] -> 2d20kh1 = 18 + STR 3 = 21 vs 10)
  agent.dice.force([3, 18]);
  const adv = await runTool(srv, "kraken_siege_check", { id: roland.id, kind: "check", attribute: "str", advantage: "advantage" });
  assert(adv.total === 21 && adv.success, `expected 21 success, got ${JSON.stringify(adv)}`);

  // Declarative level up (forced HP roll: [7] on 1d10 + CON +2 = +9 => HP 21, level 2!)
  agent.dice.force([7]);
  await runTool(srv, "kraken_level_up", { id: roland.id });
  const roland2 = agent.records.get(roland.id);
  assert(roland2.data.level === 2 && roland2.data.hp.total === 21, `expected level 2 HP 21, got L${roland2.data.level} HP ${roland2.data.hp.total}`);

  // Combat attack & damage vs Orc (AC 13): forced [15] + 5 = 20 HIT; damage [6] + STR 3 = 9!
  const orc = agent.records.list({ type: "npc" }).find((r) => r.name === "Orc Warrior");
  const rCt = await agent.combat.add({ recordId: roland.id, faction: "friend" }, agent.seat);
  const oCt = await agent.combat.add({ recordId: orc.id, faction: "foe" }, agent.seat);
  await runTool(srv, "kraken_combat", { action: "target", id: rCt.id, targetId: oCt.id, on: true });
  const atkKey = Object.keys(roland2.data.attacks)[0];
  agent.dice.force([15, 6]);
  const atk = await agent.combat.attack({ recordId: roland.id }, atkKey, agent.seat, "Ser Roland");
  assert(atk[0].hit && atk[0].total === 20, `expected d20 hit 20 vs 13, got ${JSON.stringify(atk[0])}`);
  const dmg = await agent.combat.damageRoll({ recordId: roland.id }, atkKey, agent.seat, "Ser Roland");
  assert(dmg.total === 9, `expected 9 damage (6 + STR 3), got ${dmg.total}`);
  ok("Ironcrown d20: lookupRecord, AC, advantage 2d20kh1, declarative level-up, and d20 combat");
} finally {
  await srv.stop?.();
}

// --- LIVE TEST 3: Shadowclock (Dice Pools) ---
srv = createTableServer({ ruleset: "Shadowclock", books: shelf });
try {
  await srv.listen({ port: 0, password: "" });
  const agent = srv.agent;
  const built = await runTool(srv, "kraken_build_character", { spec: { name: "Vex" } });
  const vex = agent.records.get(built.id);
  // Action roll (pool-highest): 3d6 -> [6, 6, 2] => two 6s => CRITICAL!
  agent.dice.force([6, 6, 2]);
  const act = await runTool(srv, "kraken_siege_check", { id: vex.id, kind: "action", attribute: "prowl" });
  assert(act.verdict === "CRITICAL" && act.total === 6 && act.success, `expected CRITICAL/6, got ${JSON.stringify(act)}`);
  // Fortune roll (pool-count 5+): 4d6 -> [5, 6, 2, 1] => 2 successes >= target 2 => SUCCESS!
  agent.dice.force([5, 6, 2, 1]);
  const fort = await runTool(srv, "kraken_siege_check", { id: vex.id, kind: "fortune", bonus: 4 });
  assert(fort.successes === 2 && fort.success, `expected 2 successes, got ${JSON.stringify(fort)}`);
  ok("Shadowclock: pool-highest (CRITICAL on double 6) & pool-count (5+ successes) custom roll kinds");
} finally {
  await srv.stop?.();
  fs.rmSync(folder, { recursive: true, force: true });
}

console.log(`\nALL UNIVERSAL RULESET CHECKS PASSED (${passed.length} groups).`);
