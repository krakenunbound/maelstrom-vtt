// Basic Fantasy's spells as records the tracker casts: every spell of the
// Player's Handbook is a "spell" record (its class and level, range, duration,
// the book's whole text, the save its words allow), read by the shared spell
// parser into the right actions (Magic Missile 1d6+1 damage, Cure Light
// Wounds 1d6+1 healing and no damage from its reverse, Sleep a save vs.
// Spells and Asleep, no save of a kind the game lacks); and cast on the
// tracker from a character's prepared spells (kraken_combat cast): a slot of
// the spell's level spent, a prepared copy used, a spell not prepared or with
// every copy cast refused; a rest gives the copies back.
//   node scripts/check-bfrpg-spells.mjs
import "./loopback.mjs";
import { createRequire } from "node:module";
import { parseSpell } from "../shared/actions/parse.mjs";
import { SAVE_NAMES } from "../shared/bfrpg/rules.mjs";
import { data } from "../games/basic-fantasy/common.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { readModule } = require("../electron/importers/fgModule.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// --- The records ------------------------------------------------------------------
const source = data("spells");
const ph = readModule("games/modules/Basic Fantasy Player's Handbook");
const spells = ph.records.filter((record) => record.type === "spell");
const byName = new Map(spells.map((record) => [record.name, record]));
const words = (record) => String(record.data.description?.__rich ?? record.data.description ?? "").replace(/<[^>]+>/g, " ");
assert(spells.length === source.length && source.length >= 100, `a record for every spell: ${spells.length} of ${source.length}`);
const saveKinds = new Set(Object.values(SAVE_NAMES));
for (const spell of source) {
  const record = byName.get(spell.name);
  assert(record, `no record for ${spell.name}`);
  const r = record.data;
  assert(/^(Cleric \d(, Magic-User \d)?|Magic-User \d)$/.test(String(r.level)) && r.level === spell.classes, `${spell.name}: its class and level (${r.level} vs ${spell.classes})`);
  assert(String(r.range ?? "") === spell.range && String(r.duration ?? "") === spell.duration, `${spell.name}: range and duration`);
  const flat = (value) => value.replace(/&[a-z#0-9]+;|[^A-Za-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  const text = flat(words(record));
  const book = flat(spell.text);
  assert(text.length >= book.length * 0.95 && text.includes(book.slice(0, 60)) && text.includes(book.slice(-40)), `${spell.name}: the book's whole text`);
  const parsed = parseSpell({ name: record.name, ...r }, { game: "bf" });
  const forwardText = String(spell.text ?? "").split(/\b(?:the\s+reverse(?:\s+of\s+this\s+spell)?|reversed\s*,?\s*this\s+spell)\b/i)[0];
  if (/\bsav(?:e|ing throw) vs\.? (?:spells|death|poison|paraly|petrif|dragon|breath|magic wand|wand)/i.test(forwardText)) {
    assert(r.save && saveKinds.has(String(r.save).replace(/ \(.*\)$/, "")), `${spell.name}: its save on the record (${r.save})`);
    assert(parsed.save && ["death", "wands", "paralysis", "breath", "spells"].includes(parsed.save.kind), `${spell.name}: a save of the five`);
  }
  if (parsed.save) assert(["death", "wands", "paralysis", "breath", "spells"].includes(parsed.save.kind), `${spell.name}: save kind ${parsed.save.kind}`);
}
const parsed = (name) => parseSpell({ name, ...byName.get(name).data }, { game: "bf" });
const missile = parsed("Magic Missile");
assert(missile.damage[0]?.dice === "1d6" && missile.damage[0]?.bonus === 1 && !missile.save, `Magic Missile 1d6+1: ${JSON.stringify(missile.damage)}`);
const cure = parsed("Cure Light Wounds");
assert(cure.heal?.dice === "1d6" && cure.heal?.bonus === 1 && cure.damage.length === 0, `Cure Light Wounds heals 1d6+1, no damage from its reverse: ${JSON.stringify(cure)}`);
const serious = parsed("Cure Serious Wounds");
assert(serious.heal?.dice === "2d6" && serious.heal?.perLevel && serious.damage.length === 0, `Cure Serious Wounds 2d6 + 1 a level: ${JSON.stringify(serious.heal)}`);
const sleep = parsed("Sleep");
assert(sleep.save?.kind === "spells" && sleep.save.effect === "negates" && sleep.effect?.conditions.includes("asleep") && sleep.area?.size === 30, `Sleep: save vs. Spells, Asleep, 30' around a point: ${JSON.stringify(sleep)}`);
assert(!parsed("Resist Fire").save && !parsed("Resist Cold").save, "Resist Fire and Cold name no save (\"save vs. the fireball spell\")");
assert(parsed("Fireball").save?.effect === "half" && parsed("Fireball").damage[0]?.perLevel, "Fireball: 1d6 a level, save for half");
assert(byName.get("Fireball").data.save === "Spells (half)" && byName.get("Light").data.save === "Death Ray or Poison (negates)", "the save field's words");

// --- Casting on the tracker -------------------------------------------------------
const server = createTableServer({ ruleset: "Basic Fantasy" });
await server.listen({ port: 0, password: "" });
const ctx = { table: () => server };
const tool = async (name, args = {}) => {
  const result = await callTool(name, args, ctx);
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return JSON.parse(result.content[0].text);
};
const refused = async (name, args) => {
  try {
    const result = await callTool(name, args, ctx);
    return result.isError ? result.content[0].text : "";
  } catch (error) {
    return error.message;
  }
};
const agent = server.agent;
const force = (...values) => agent.dice.force(values);
const rolls = (pattern) => agent.chatLog(400).filter((line) => line.roll && pattern.test(line.roll.label ?? ""));
const gm = readModule("games/modules/Basic Fantasy Game Master's Guide");
for (const record of [...ph.records.filter((item) => item.type === "spell"), ...gm.records.filter((item) => item.type === "npc" && item.name === "Goblin")]) agent.records.create({ type: record.type, name: record.name, visibility: "gm", data: record.data }, agent.seat);
const goblin = agent.records.list({ type: "npc" }).find((record) => record.name === "Goblin");

const mage = await tool("kraken_build_character", { spec: { name: "Ysolde", race: "Human", class: "Magic-User", level: 3, hpRolls: [3, 2, 2], abilities: { strength: 9, intelligence: 16, wisdom: 10, dexterity: 12, constitution: 10, charisma: 11 }, hpRoll: 3, gold: 30, spells: ["Magic Missile", "Sleep"] } });
const priest = await tool("kraken_build_character", { spec: { name: "Brother Odo", race: "Human", class: "Cleric", level: 2, hpRolls: [5, 4], abilities: { strength: 12, intelligence: 10, wisdom: 15, dexterity: 10, constitution: 12, charisma: 10 }, hpRoll: 5, gold: 60 } });
const fighter = await tool("kraken_build_character", { spec: { name: "Garran", race: "Human", class: "Fighter", abilities: { strength: 15, intelligence: 9, wisdom: 10, dexterity: 11, constitution: 14, charisma: 10 }, hpRoll: 8, gold: 50 } });
// The sheet's Prepared today list (one spell a line, a line a copy), as the sheet edits it.
await tool("kraken_character_edit", { id: mage.id, changes: [{ path: "prepared", value: ["Magic Missile", "Sleep", "Sleep"] }] });
await tool("kraken_character_edit", { id: priest.id, changes: [{ path: "prepared", value: ["Cure Light Wounds"] }] });
await tool("kraken_character_edit", { id: fighter.id, changes: [{ path: "hp.wounds", value: 6 }] });
const dataOf = (id) => agent.records.get(id).data;
const m = dataOf(mage.id);
assert(JSON.stringify(m.spells) === JSON.stringify(["Magic Missile", "Sleep"]) && Object.values(m.spellrows).find((row) => row.name === "Sleep").memorized === 2 && JSON.stringify(m.spellcasting.perday.slice(0, 2)) === "[2,1]", `the prepared list as spells and copies: ${JSON.stringify({ spells: m.spells, rows: m.spellrows, perday: m.spellcasting.perday })}`);

for (const id of [mage.id, priest.id, fighter.id]) await tool("kraken_combat", { action: "add", recordId: id });
force(6);
await tool("kraken_combat", { action: "add", recordId: goblin.id });
force(6);
await tool("kraken_combat", { action: "add", recordId: goblin.id });
let view = (await tool("kraken_combat", { action: "view" })).entries;
const entryOf = (recordId) => view.find((entry) => entry.recordId === recordId);
const goblins = view.filter((entry) => entry.name.startsWith("Goblin"));
assert(goblins.length === 2 && goblins.every((entry) => entry.hp === 5), `two goblins of 5 hit points: ${JSON.stringify(view.map((entry) => [entry.name, entry.hp]))}`);

// Magic Missile at the first goblin: 1d6+1 (4 + 1), no save.
await tool("kraken_combat", { action: "target", id: entryOf(mage.id).id, targetId: goblins[0].id, on: true });
force(4);
let cast = (await tool("kraken_combat", { action: "cast", recordId: mage.id, power: "Magic Missile" })).cast;
assert(cast.results[0]?.damage === 5 && cast.saves.length === 0 && rolls(/\[DAMAGE\] Magic Missile/).at(-1)?.roll.total === 5,`Magic Missile 1d6+1 = 5 to the goblin: ${JSON.stringify(cast)}`);
assert(dataOf(mage.id).spellcasting.used[0] === 1 && Object.values(dataOf(mage.id).spellrows).find((row) => row.name === "Magic Missile").cast === 1, "a first-level spell spent, the copy cast");
const again = await refused("kraken_combat", { action: "cast", recordId: mage.id, power: "Magic Missile" });
assert(/no Magic Missile memorized left today/.test(again), `its one copy is cast: ${again}`);
const notPrepared = await refused("kraken_combat", { action: "cast", recordId: mage.id, power: "Charm Person" });
assert(/no Charm Person memorized/.test(notPrepared), `a spell not prepared is refused: ${notPrepared}`);

// Sleep on both goblins: each saves vs. Spells (Fighter 1's 17 for a 1-hit-die goblin, say): 20 saves, 3 fails.
await tool("kraken_combat", { action: "target", id: entryOf(mage.id).id, targetId: goblins[0].id, on: false });
for (const gob of goblins) await tool("kraken_combat", { action: "target", id: entryOf(mage.id).id, targetId: gob.id, on: true });
force(20, 3);
cast = (await tool("kraken_combat", { action: "cast", recordId: mage.id, power: "Sleep" })).cast;
assert(cast.saves.length === 2 && cast.saves[0].success && !cast.saves[1].success, `Sleep: a save vs. Spells each: ${JSON.stringify(cast.saves)}`);
assert(cast.results.length === 1 && /Asleep/.test(cast.results[0].effect) && cast.results[0].rounds === 15 && !rolls(/\[DAMAGE\] Sleep/).length, `Sleep: Asleep for 5 rounds a level on the one who failed, no damage: ${JSON.stringify(cast.results)}`);
assert(rolls(/\[SAVE\]/).length >= 2, "the saves rolled in front of the table");
assert(dataOf(mage.id).spellcasting.used[0] === 2, "the second first-level spell spent");
const noSlot = await refused("kraken_combat", { action: "cast", recordId: mage.id, power: "Sleep" });
assert(/no level 1 spell left today/.test(noSlot), `no first-level spell left, though a copy is: ${noSlot}`);

// Cure Light Wounds on the wounded fighter: 1d6+1 (3 + 1), no damage roll.
await tool("kraken_combat", { action: "target", id: entryOf(priest.id).id, targetId: entryOf(fighter.id).id, on: true });
force(3);
cast = (await tool("kraken_combat", { action: "cast", recordId: priest.id, power: "Cure Light Wounds" })).cast;
assert(cast.results.length === 1 && cast.results[0].heal === 4 && !rolls(/\[DAMAGE\] Cure Light Wounds/).length && dataOf(fighter.id).hp.wounds === 2, `Cure Light Wounds heals 4 of 6: ${JSON.stringify(cast)} wounds ${dataOf(fighter.id).hp.wounds}`);

// A night's rest: the slots and the copies come back.
await tool("kraken_combat", { action: "end", removeNpcs: true });
await tool("kraken_rest", { id: mage.id, kind: "long" });
const after = dataOf(mage.id);
assert(after.spellcasting.used.every((n) => n === 0) && Object.values(after.spellrows).every((row) => !row.cast), `a long rest: ${JSON.stringify(after.spellrows)}`);

await server.close?.();
console.log(`ok bfrpg spells: ${spells.length} spell records (class and level, range, duration, the book's text; ${spells.filter((record) => record.data.save).length} with their save), parsed (Magic Missile 1d6+1, Cure Light Wounds 1d6+1 with no reverse damage, Sleep save vs. Spells and Asleep, no false saves); cast from the prepared list on the tracker (slots and copies spent, unprepared and spent spells refused), Cure Light Wounds healing, a long rest restoring them`);
process.exit(0);
