// Spells are used up per each game's rules, and the cards show it (shared/cards/cards.mjs, the Cards window): 3.5E and
// Basic Fantasy keep their spells a day as one row (3.5E from level 0: cantrips and orisons are spent too), AD&D 2E a
// row per class and its memorized copies, 5E a slot of the level or higher (a warlock's Pact Magic too); only 5E
// casts a spell from a higher slot. Castles & Crusades' night's rest gives its spells back.
import { cardsFor } from "../shared/cards/cards.mjs";
import cnc from "../shared/cnc/bookkeeping.mjs";
import { zeroPaths } from "../shared/bookkeeping/bookkeeping.mjs";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const spell = (name, level, extra = {}) => ({ id: name, name, data: { level, ...extra } });
const card = (data, spells, name) => cardsFor(data, spells).find((item) => item.name === name);

// 3.5E: one row, from level 0.
{
  const spells = [spell("Detect Magic", 0), spell("Magic Missile", 1), spell("Fireball", 3)];
  const wizard = { spells: ["Detect Magic", "Magic Missile", "Fireball"], spellcasting: { class: "Wizard", stat: "intelligence", dc: 13, perday: [4, 4, 3, 0], used: [0, 1, 0, 0] } };
  assert(!card(wizard, spells, "Magic Missile").spent, "3.5E: Magic Missile with 3 of 4 first-level spells left is ready");
  assert(card(wizard, spells, "Fireball").spent, "3.5E: no third-level spells a day: Fireball is spent");
  assert(!card(wizard, spells, "Detect Magic").spent, "3.5E: a cantrip with level-0 spells left is ready");
  assert(card({ ...wizard, spellcasting: { ...wizard.spellcasting, used: [4, 1, 0, 0] } }, spells, "Detect Magic").spent, "3.5E: every level-0 spell cast today: the cantrip is spent");
  assert(card({ ...wizard, spellcasting: { ...wizard.spellcasting, perday: [4, 4, 3, 2], used: [0, 4, 0, 0] } }, spells, "Magic Missile").spent, "3.5E: first-level spells gone: no higher slot stands in");
}
console.log("ok 3.5E: spells a day from level 0, cantrips spent too, no casting from a higher level");

// Basic Fantasy: one row from 1st level.
{
  const spells = [spell("Sleep", 1), spell("Light", 1)];
  const mage = { spells: ["Sleep"], spellcasting: { kind: "arcane", perday: [2, 0], used: [1, 0] } };
  assert(!card(mage, spells, "Sleep").spent, "Basic Fantasy: one first-level spell left: Sleep is ready");
  assert(card({ ...mage, spellcasting: { ...mage.spellcasting, used: [2, 0] } }, spells, "Sleep").spent, "Basic Fantasy: both cast: Sleep is spent");
}
console.log("ok Basic Fantasy: spells a day from 1st level");

// AD&D 2E: a row per class; memorized copies.
{
  const spells = [spell("Magic Missile", 1, { school: "Evocation" }), spell("Cure Light Wounds", 1, { sphere: "Healing" })];
  const both = { spells: ["Magic Missile", "Cure Light Wounds"], spellcasting: [{ kind: "arcane", perday: [1, 1], used: [1, 0] }, { kind: "divine", perday: [2], used: [0] }] };
  assert(!card(both, spells, "Magic Missile").spent && !card(both, spells, "Cure Light Wounds").spent, "2E: a first-level spell left between the classes");
  const memo = { ...both, spellcasting: [{ kind: "arcane", perday: [2], used: [0] }], spellrows: { a: { name: "Magic Missile", memorized: 1, cast: 1 }, b: { name: "Sleep", memorized: 1, cast: 0 } } };
  assert(card(memo, spells, "Magic Missile").spent, "2E: its one memorized copy cast: Magic Missile is spent though slots are left");
  assert(card(memo, spells, "Cure Light Wounds").spent, "2E: not memorized at all: not castable today");
  assert(card({ spells: ["Magic Missile"], spellcasting: [{ kind: "arcane", perday: [1, 1], used: [1, 0] }] }, spells, "Magic Missile").spent, "2E: first-level spells gone: a second-level slot does not stand in");
}
console.log("ok AD&D 2E: rows per class, memorized copies, no casting from a higher level");

// 5E: slots of the level or higher, Pact Magic too.
{
  const spells = [spell("Hex", 1), spell("Fire Bolt", 0)];
  const warlock = { spells: ["Hex", "Fire Bolt"], slots: { l1: { max: 2, used: 2 } }, pactslots: { l2: { max: 2, used: 0 } } };
  const hex = card(warlock, spells, "Hex");
  assert(!hex.spent && hex.slot === 2, `5E: spell slots gone, a Pact Magic slot of 2nd level casts Hex: ${JSON.stringify({ spent: hex.spent, slot: hex.slot })}`);
  assert(card({ ...warlock, pactslots: { l2: { max: 2, used: 2 } } }, spells, "Hex").spent, "5E: every slot gone: Hex is spent");
  assert(!card({ ...warlock, pactslots: { l2: { max: 2, used: 2 } } }, spells, "Fire Bolt").spent, "5E: a cantrip is never spent");
}
console.log("ok 5E: slots of the level or higher, Pact Magic counted, cantrips free");

// Castles & Crusades: a night's rest gives the day's spells back.
{
  const long = cnc.rest.long;
  assert(long.reset?.includes("slots.*.used"), `C&C's long rest resets the spells used: ${JSON.stringify(long)}`);
  const rested = zeroPaths({ slots: { l0: { max: 4, used: 3 }, l1: { max: 2, used: 2 } }, spellpools: { cleric: { l1: { max: 2, used: 1 } } } }, long.reset);
  assert(rested.slots.l0.used === 0 && rested.slots.l1.used === 0 && rested.spellpools.cleric.l1.used === 0, `rested: ${JSON.stringify(rested)}`);
}
console.log("ok Castles & Crusades: a night's rest gives the spells back");
