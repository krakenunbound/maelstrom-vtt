// Foundry VTT exports ("Export Data" JSON of one document) imported as Maelstrom records (kraken_foundry_import,
// the Records window's drop and button; electron/importers/foundryDocument.cjs): a JournalEntry as a story (its
// HTML cleaned, no stray markup), items (a weapon's damage and properties, armor's AC), NPCs whose attacks the
// tracker reads (npcAttacks: to-hit and damage), a simple 5E character built from the books, and the refusals
// (a multiclass character, a character outside 5E, a player's import). Small samples written here, current
// (system, activities) and older (data, damage.parts) layouts both.
import "./loopback.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { npcAttacks } from "../shared/dnd5e/rules.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { importModule } = require("../electron/importers/fgModule.cjs");
const { fromFoundry } = require("../electron/importers/foundryDocument.cjs");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// --- Samples, shaped as Foundry exports them ------------------------------------------------------------------
const stats = { coreVersion: "12.331", systemId: "dnd5e", systemVersion: "4.1.2" };
const journal = {
  name: "The Drowned Chapel",
  _stats: stats,
  pages: [
    { _id: "p2", name: "Inside", type: "text", sort: 200, text: { format: 1, content: '<h2>The Nave</h2><div class="dnd5e2"><p>Pews float in black water. <a href="https://example.com">A link</a> and @UUID[Actor.abc123]{a Bog Raider} wait.</p><script>alert(1)</script><img src="worlds/x/chapel.webp"><ul><li>A <strong>rusted</strong> bell</li><li><em>Candles</em></li></ul><section class="secret"><p>The priest hides below.</p></section></div>' } },
    { _id: "p1", name: "Approach", type: "text", sort: 100, text: { format: 1, content: "<p>The path sinks into the marsh &amp; fog.</p><p>[[/r 1d6]]{Roll for fog} turns.</p>" } },
    { _id: "p3", name: "Map", type: "image", sort: 300, src: "worlds/x/map.webp" },
  ],
};
const oldJournal = { name: "Old Notes", content: "<h1>Rumours</h1><p>Wolves in the <span style='color:red'>north</span>.</p>" };
const blade = {
  name: "Ironfang Blade",
  type: "weapon",
  _stats: stats,
  system: {
    description: { value: "<p>A <strong>jagged</strong> blade.</p>" },
    quantity: 1,
    weight: { value: 3, units: "lb" },
    price: { value: 25, denomination: "gp" },
    rarity: "uncommon",
    properties: ["ver", "mgc"],
    type: { value: "martialM", baseItem: "longsword" },
    damage: { base: { number: 1, denomination: 8, types: ["slashing"], bonus: "" }, versatile: { number: 1, denomination: 10, types: [] } },
    magicalBonus: 1,
    attunement: "",
  },
};
const chain = { name: "Old Chain", type: "equipment", data: { description: { value: "<p>Rusty but whole.</p>" }, armor: { type: "heavy", value: 16, dex: 0 }, strength: 13, stealth: true, price: 75, weight: 55 } };
const npc = {
  name: "Bog Raider",
  type: "npc",
  _stats: stats,
  system: {
    abilities: { str: { value: 8 }, dex: { value: 14, proficient: 1 }, con: { value: 10 }, int: { value: 10 }, wis: { value: 8 }, cha: { value: 8 } },
    attributes: { ac: { flat: 13, calc: "flat" }, hp: { value: 11, max: 11, formula: "2d8+2" }, movement: { walk: 30, units: "ft" }, senses: { darkvision: 60, units: "ft" } },
    details: { cr: 0.25, type: { value: "humanoid", subtype: "goblinoid" }, alignment: "Neutral Evil", biography: { value: "<p>A <em>marsh</em> goblin.</p>" } },
    traits: { size: "sm", languages: { value: ["common", "goblin"] }, di: { value: [] }, dr: { value: [] }, dv: { value: [] }, ci: { value: [] } },
    skills: { ste: { value: 2, ability: "dex" } },
  },
  items: [
    { name: "Scimitar", type: "weapon", system: { description: { value: "" }, properties: ["fin", "lgt"], type: { value: "martialM" }, range: { reach: 5 }, damage: { base: { number: 1, denomination: 6, types: ["slashing"] } }, activities: { a1: { _id: "a1", type: "attack", activation: { type: "action" }, attack: { ability: "", bonus: "", type: { value: "melee" } }, damage: { includeBase: true, parts: [] } } } } },
    { name: "Shortbow", type: "weapon", system: { description: { value: "<p>A bent bow.</p>" }, properties: ["amm", "two"], type: { value: "simpleR" }, range: { value: 80, long: 320 }, damage: { base: { number: 1, denomination: 6, types: ["piercing"] } }, activities: { a2: { _id: "a2", type: "attack", activation: { type: "action" }, attack: { ability: "dex", type: { value: "ranged" } }, damage: { includeBase: true, parts: [] } } } } },
    { name: "Nimble Escape", type: "feat", system: { description: { value: "<p>The goblin takes the Disengage or Hide action.</p>" }, activities: { a3: { type: "utility", activation: { type: "bonus" } } } } },
  ],
};
const oldNpc = {
  name: "Marsh Wolf",
  type: "npc",
  data: {
    abilities: { str: { value: 16 }, dex: { value: 12 }, con: { value: 13 }, int: { value: 3 }, wis: { value: 12 }, cha: { value: 6 } },
    attributes: { ac: { flat: null, value: 12 }, hp: { value: 15, max: 15, formula: "2d8+4" }, movement: { walk: 40 } },
    details: { cr: 1, type: { value: "beast" } },
    traits: { size: "med" },
  },
  items: [{ name: "Bite", type: "weapon", data: { description: { value: "<p>If the target is a creature, it must succeed on a DC 11 Strength saving throw or be knocked prone.</p>" }, actionType: "mwak", ability: "str", attackBonus: 0, weaponType: "natural", damage: { parts: [["2d4 + @mod", "piercing"]] }, activation: { type: "action" } } }],
};
const fighter = {
  name: "Tamsin Reed",
  type: "character",
  _stats: stats,
  system: {
    abilities: { str: { value: 16 }, dex: { value: 13 }, con: { value: 14 }, int: { value: 10 }, wis: { value: 12 }, cha: { value: 9 } },
    currency: { pp: 0, gp: 12, ep: 0, sp: 7, cp: 0 },
    skills: { ath: { value: 1, ability: "str" }, prc: { value: 2, ability: "wis" }, acr: { value: 0, ability: "dex" } },
    attributes: { hp: { value: 28, max: 28 } },
    details: { alignment: "Neutral Good", biography: { value: "<p>A <b>ferry</b> guard.</p>" } },
  },
  items: [
    { name: "Fighter", type: "class", system: { levels: 3, hitDice: "d10" } },
    { name: "Human", type: "race", system: {} },
    { name: "Longsword", type: "weapon", system: { quantity: 1, price: { value: 15, denomination: "gp" }, damage: { base: { number: 1, denomination: 8, types: ["slashing"] } }, type: { value: "martialM" } } },
    { name: "Lucky Ferry Token", type: "loot", system: { quantity: 2, price: { value: 1, denomination: "sp" }, description: { value: "<p>Brass, worn smooth.</p>" }, type: { value: "trinket" } } },
  ],
};
const multiclass = { ...fighter, name: "Two Hats", items: [...fighter.items, { name: "Rogue", type: "class", system: { levels: 1 } }] };

// --- The converter alone ------------------------------------------------------------------------------------
const story = fromFoundry(JSON.stringify(journal));
const words = story.record.data.blocks.map((block) => block.text).join(" ");
assert(story.kind === "story" && story.record.type === "story" && story.record.name === "The Drowned Chapel", "a journal is a story");
assert(story.record.data.blocks[0].kind === "header" && story.record.data.blocks[0].text === "Approach" && story.record.data.blocks[2].text === "Inside", `pages in their order, each with its header: ${JSON.stringify(story.record.data.blocks.map((block) => block.text))}`);
assert(!/&lt;|<script|<div|<a |<img|<section|alert\(1\)/.test(words), `no stray markup: ${words}`);
assert(/<h>The Nave<\/h>/.test(words) && /<list><li>A <b>rusted<\/b> bell<\/li>/.test(words) && /a Bog Raider wait/.test(words) && /A link/.test(words) && /Roll for fog/.test(words) && /marsh &amp; fog/.test(words), `the words kept: ${words}`);
assert(story.problems.some((problem) => /image page/.test(problem)), "an image page is said to be left out");
const old = fromFoundry(oldJournal);
assert(old.kind === "story" && /<h>Rumours<\/h>/.test(old.record.data.blocks[0].text) && /north/.test(old.record.data.blocks[0].text) && !/span/.test(old.record.data.blocks[0].text), `an older journal: ${JSON.stringify(old.record.data.blocks)}`);

const sword = fromFoundry(blade).record.data;
assert(sword.type === "Weapon" && sword.subtype === "Martial Melee Weapons" && sword.damage === "1d8 Slashing" && sword.cost === "25 gp" && sword.weight === 3 && sword.bonus === 1 && sword.ismagic === 1 && sword.rarity === "Uncommon", `the weapon: ${JSON.stringify(sword)}`);
assert(/^Versatile \(1d10\)/.test(sword.properties) && /<b>jagged<\/b>/.test(sword.description), `its properties and text: ${sword.properties} ${sword.description}`);
const armor = fromFoundry(chain).record.data;
assert(armor.type === "Armor" && armor.subtype === "Heavy Armor" && armor.ac === 16 && armor.dexbonus === "No" && armor.strength === "13" && armor.stealth === "Disadvantage" && armor.cost === "75 gp" && armor.weight === 55, `older armor: ${JSON.stringify(armor)}`);

const raider = fromFoundry(npc).record.data;
const attacks = Object.values(npcAttacks(raider));
const scimitar = attacks.find((attack) => attack.name === "Scimitar");
const bow = attacks.find((attack) => attack.name === "Shortbow");
assert(raider.ac === 13 && raider.hp === 11 && raider.cr === "1/4" && raider.xp === 50 && raider.abilities.dexterity.score === 14 && raider.size === "Small", `the NPC's numbers: ${JSON.stringify({ ac: raider.ac, hp: raider.hp, cr: raider.cr, xp: raider.xp })}`);
assert(scimitar && scimitar.bonus === 4 && JSON.stringify(scimitar).includes("1d6+2") && /slashing/i.test(JSON.stringify(scimitar)), `the scimitar's to-hit and damage: ${JSON.stringify(scimitar)}`);
assert(bow && bow.bonus === 4 && JSON.stringify(bow).includes("1d6+2") && /range 80\/320/.test(Object.values(raider.actions).find((row) => row.name === "Shortbow").desc), `the shortbow: ${JSON.stringify(bow)} ${JSON.stringify(raider.actions)}`);
assert(Object.values(raider.bonusactions ?? {}).some((row) => row.name === "Nimble Escape"), "a bonus action stays one");
assert(raider.abilities.dexterity.savemodifier === 2 && raider.abilities.strength.savemodifier === 0, `a proficient save: ${JSON.stringify(raider.abilities)}`);
assert(Object.values(raider.actions).find((row) => row.name === "Scimitar").desc === "Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.", "an attack with no words of its own is the attack alone");
const wolf = fromFoundry(oldNpc).record.data;
const bite = Object.values(npcAttacks(wolf)).find((attack) => attack.name === "Bite");
assert(bite && bite.bonus === 5 && JSON.stringify(bite).includes("2d4+3") && /knocked prone/.test(Object.values(wolf.actions).find((row) => row.name === "Bite").desc), `an older NPC's bite: ${JSON.stringify(bite)} ${JSON.stringify(wolf.actions)}`);
for (const bad of ["not json", JSON.stringify({ ...npc, _stats: { ...stats, systemId: "pf2e" } }), JSON.stringify({ hello: 1 }), JSON.stringify({ name: "Fireball", type: "spell", system: {} })]) {
  let refused = "";
  try {
    fromFoundry(bad);
  } catch (error) {
    refused = error.message;
  }
  assert(refused, `refused: ${bad}`);
}
console.log("ok foundry converter");

// --- At a D&D 5E table ---------------------------------------------------------------------------------------
const server = createTableServer({ ruleset: "D&D 5E" });
const sockets = [];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maelstrom-foundry-check-"));
try {
  const info = await server.listen({ port: 0, password: "" });
  const agent = server.agent;
  const ctx = { table: () => server };
  const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
  importModule(agent.records, agent.seat, path.join(ROOT, "games", "modules", "SRD 5.2.1 Player's Rules"));

  // A file on the GM's computer (the agent's path), and the JSON itself (the drop's).
  const file = path.join(tmp, "fvtt-JournalEntry-the-drowned-chapel.json");
  fs.writeFileSync(file, JSON.stringify(journal, null, 2));
  const made = await tool("kraken_foundry_import", { path: file });
  assert(made.kind === "story" && agent.records.get(made.id)?.type === "story" && agent.records.get(made.id).visibility === "gm", `the story made: ${JSON.stringify(made).slice(0, 300)}`);
  const item = await tool("kraken_foundry_import", { text: JSON.stringify(blade) });
  assert(item.kind === "item" && agent.records.get(item.id).data.damage === "1d8 Slashing", "the item made");
  const creature = await tool("kraken_foundry_import", { text: JSON.stringify(npc) });
  assert(creature.kind === "npc" && agent.records.get(creature.id).type === "npc", "the NPC made");

  // A simple character: built from the books, Foundry's scores kept, gear (the book's and its own), coins.
  const pc = await tool("kraken_foundry_import", { text: JSON.stringify(fighter) });
  const sheet = agent.records.get(pc.id).data;
  const gearNames = Object.values(sheet.inventorylist ?? {}).map((row) => row.name);
  const coin = (name) => Object.values(sheet.coins ?? {}).find((row) => row.name === name)?.amount;
  assert(pc.kind === "character" && sheet.ruleset === "dnd5e" && sheet.level === 3, `the character: ${JSON.stringify({ kind: pc.kind, ruleset: sheet.ruleset, level: sheet.level, problems: pc.problems })}`);
  assert(sheet.abilities.strength.score === 16 && sheet.abilities.charisma.score === 9, `Foundry's scores: ${JSON.stringify(sheet.abilities)}`);
  assert(gearNames.includes("Longsword") && gearNames.includes("Lucky Ferry Token") && Object.values(sheet.inventorylist).find((row) => row.name === "Lucky Ferry Token").count === 2, `the gear: ${gearNames}`);
  assert(coin("GP") === 12 && coin("SP") === 7, `the coins: ${JSON.stringify(sheet.coins)}`);
  assert(sheet.skills.athletics.prof === 1 && sheet.skills.perception.prof === 2 && !sheet.skills.acrobatics?.prof, `Foundry's skills: ${JSON.stringify(sheet.skills)}`);
  let refusal = "";
  try {
    await tool("kraken_foundry_import", { text: JSON.stringify(multiclass) });
  } catch (error) {
    refusal = error.message;
  }
  assert(/multiclass/.test(refusal), `a multiclass character is refused: ${refusal}`);
  refusal = "";
  try {
    await tool("kraken_foundry_import", { path: path.join(tmp, "notes.txt") });
  } catch (error) {
    refusal = error.message;
  }
  assert(/\.json/.test(refusal), `only a .json file is read: ${refusal}`);

  // A player may not import.
  const ws = new WebSocket(`ws://127.0.0.1:${info.port}`);
  sockets.push(ws);
  const inbox = [];
  ws.on("message", (raw) => inbox.push(JSON.parse(raw.toString())));
  await new Promise((resolve) => ws.on("open", resolve));
  ws.send(JSON.stringify({ type: "join", name: "Ann", password: "" }));
  const wait = async (test) => {
    const start = Date.now();
    while (Date.now() - start < 4000) {
      const found = inbox.find(test);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("no answer");
  };
  await wait((m) => m.type === "ok");
  ws.send(JSON.stringify({ type: "foundry-import", req: 7, text: JSON.stringify(blade) }));
  const answer = await wait((m) => m.type === "op-result" && m.req === 7);
  assert(!answer.ok && /GM's/.test(answer.error), `a player's import is refused: ${JSON.stringify(answer)}`);
} finally {
  for (const ws of sockets) ws.close();
  await server.close?.();
  fs.rmSync(tmp, { recursive: true, force: true });
}

// A character only into a D&D 5E campaign.
const cairn = createTableServer({ ruleset: "Cairn" });
try {
  await cairn.listen({ port: 0, password: "" });
  let refusal = "";
  try {
    await callTool("kraken_foundry_import", { text: JSON.stringify(fighter) }, { table: () => cairn });
  } catch (error) {
    refusal = error.message;
  }
  assert(/D&D 5E campaign only/.test(refusal), `a character outside 5E: ${refusal}`);
  refusal = "";
  try {
    await callTool("kraken_foundry_import", { text: JSON.stringify(npc) }, { table: () => cairn });
  } catch (error) {
    refusal = error.message;
  }
  assert(/D&D 5E campaign only/.test(refusal), `an npc outside 5E: ${refusal}`);
} finally {
  await cairn.close?.();
}
console.log("FOUNDRY_DOCUMENT_OK");
process.exit(0);
