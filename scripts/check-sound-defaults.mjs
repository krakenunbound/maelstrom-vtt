// The table's own sounds and the default chat triggers that were missing: sfx/Effects/Surprise ships with the app;
// a spell's natural 20 plays its element's Crit and a natural 1 its Fumble (a weapon's crit stays the weapon's); a
// spell with no element word ("Chromatic Orb") plays sfx/Spells/Arcane/Hit on its damage, and nothing else does
// (a dagger, ongoing damage, an unarmed strike); a campaign saved before these triggers gets them once, in place.
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { createSoundLibrary } = require("../electron/sounds.cjs");
const { soundFor } = require("../electron/soundTriggers.cjs");
const { defaultTriggers, spellTriggers, soundFolders } = require("../electron/soundCatalog.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// 1. Surprise ships with the app, as the other table sounds do.
const shipped = createSoundLibrary({ folder: mkdtempSync(path.join(tmpdir(), "maelstrom-none-")), builtin: path.join(root, "sounds") });
assert(shipped.pick("sfx/Effects/Surprise"), "sfx/Effects/Surprise ships with the app");
console.log("ok surprise: ships with the app");

// 2. Which folder a line plays, with the placeholder set (every folder filled).
const library = createSoundLibrary({ folder: path.join(root, "sound-packs", "Placeholder"), builtin: path.join(root, "sounds") });
const triggers = defaultTriggers();
const d20 = (face) => ({ terms: [{ kind: "dice", sides: 20, rolls: [face], kept: [true] }] });
const folderOf = (line) => {
  const found = soundFor(line, triggers, library);
  return found ? found.id.split("/").slice(0, -1).join("/") : null;
};
const attack = (name, face) => folderOf({ from: "Ann", roll: { label: `[ATTACK] ${name} [AC 12] -> [at Orc]`, ...d20(face) }, text: "" });
const damage = (name) => folderOf({ from: "Ann", roll: { label: `[DAMAGE] ${name} [TYPE: force] -> [at Orc]`, terms: [] }, text: "" });
const cases = [
  [attack("(R) Fire Bolt", 20), "sfx/Spells/Fire/Crit", "a fire spell's natural 20"],
  [attack("(R) Ray of Frost", 1), "sfx/Spells/Ice/Fumble", "an ice spell's natural 1"],
  [attack("(R) Chromatic Orb", 20), "sfx/Spells/Arcane/Crit", "a spell with no element's natural 20"],
  [attack("(M) Longsword", 20), "sfx/Weapons/Sword/Crit", "a sword's natural 20 is still the sword's"],
  [attack("(R) Crossbow, Light", 20), "sfx/Weapons/Crossbow/Crit", "a light crossbow's natural 20 is still the crossbow's (not Holy's 'light')"],
  [attack("(M) Unarmed Strike", 20), "sfx/Weapons/Unarmed/Crit", "an unarmed strike's crit is still its own"],
  [attack("(M) Tentacle Whip", 20), "sfx/Weapons/Whip/Crit", "a weapon crit"],
  [attack("(M) Something Odd", 20), "sfx/Effects/Critical Hit", "any other natural 20 is the table's own crit"],
  [damage("Chromatic Orb"), "sfx/Spells/Arcane/Hit", "a spell with no element word: Arcane's hit"],
  [damage("Fire Bolt"), "sfx/Spells/Fire/Hit", "a fire spell's damage is still Fire's"],
  [damage("Dagger"), "sfx/Weapons/Dagger/Hit", "a dagger's damage is not Arcane's"],
  [damage("Unarmed Strike"), "sfx/Weapons/Unarmed/Hit", "an unarmed strike is not Arcane's"],
  [damage("Ray Gun"), "sfx/Weapons/Laser/Hit", "a ray gun is a laser, not a ray spell"],
];
const wrong = cases.filter(([got, want]) => got !== want);
assert(wrong.length === 0, `triggers: ${wrong.map(([got, want, why]) => `${why}: ${got} (want ${want})`).join("; ")}`);
const ongoing = soundFor({ from: "Combat", roll: { label: "[DAMAGE] Ongoing damage (Burning)", terms: [] }, text: "" }, triggers, library);
assert(!ongoing || !ongoing.id.startsWith("sfx/Spells/Arcane/"), `ongoing damage is not Arcane's: ${ongoing?.id}`);
console.log(`ok triggers: ${cases.length} lines play what they should`);

// 3. Every spell's Crit and Fumble, and Arcane's Hit, are played by a default trigger, at folders Maelstrom lists.
const listed = new Set(soundFolders().map((item) => item.folder));
for (const folder of ["Fire", "Ice", "Lightning", "Thunder", "Acid", "Poison", "Holy", "Necrotic", "Psychic", "Nature", "Force", "Arcane"]) {
  for (const result of ["Crit", "Fumble"]) {
    const sound = `sfx/Spells/${folder}/${result}`;
    assert(triggers.some((item) => item.sound === sound && item.result === result.toLowerCase()), `a default trigger plays ${sound}`);
    assert(listed.has(sound) && library.pick(sound), `${sound} is a folder Maelstrom lists and the placeholder set fills`);
  }
}
assert(triggers.some((item) => item.on === "damage" && item.sound === "sfx/Spells/Arcane/Hit"), "a default trigger plays sfx/Spells/Arcane/Hit");
const ids = triggers.map((item) => item.id);
assert(new Set(ids).size === ids.length, `default trigger ids are unique: ${ids.filter((id, at) => ids.indexOf(id) !== at).join(", ")}`);
console.log("ok folders: spell crits, fumbles and Arcane's hit have triggers");

// 4. A campaign saved before them: added once, each where the defaults have it; the GM's own edits kept.
const old = defaultTriggers()
  .filter((item) => !/^sfx\/Spells\/[^/]+\/(Crit|Fumble)$/.test(item.sound) && item.sound !== "sfx/Spells/Arcane/Hit")
  .map((item) => (item.id === "attack-sword-crit" ? { ...item, enabled: false } : item));
const mended = spellTriggers(old);
assert(mended.length === triggers.length, `every new trigger added: ${mended.length} of ${triggers.length}`);
assert(mended.map((item) => item.id).join() === ids.join(), "each in its default place");
assert(mended.find((item) => item.id === "attack-sword-crit").enabled === false, "the GM's own edit is kept");
assert(spellTriggers(mended).length === mended.length, "added once");
// The table does it when a campaign saved before them opens (once: its saved flag says it was done).
{
  const { createTableServer } = require("../electron/tableServer.cjs");
  const { TRIGGERS_VERSION } = require("../electron/soundCatalog.cjs");
  const saved = { soundTriggers: old, soundTriggersVersion: TRIGGERS_VERSION, soundTriggersDoors: true, soundTriggersMended: true, soundTriggersEnergy: true };
  const opened = createTableServer({ sounds: library, saved });
  assert(opened.agent.triggers().map((item) => item.id).join() === ids.join(), "a campaign saved before them gains them when it opens");
  assert(opened.persisted().soundTriggersSpells === true, "and keeps that it did");
  const deleted = old.filter((item) => item.id !== "attack-sword-crit");
  const again = createTableServer({ sounds: library, saved: { ...saved, soundTriggers: deleted, soundTriggersSpells: true } });
  assert(again.agent.triggers().length === deleted.length, "once only: a campaign saved after them is left as it is");
}
console.log("ok campaigns: the new triggers added once, in place");
console.log("SOUND_DEFAULTS_OK");
process.exit(0);
