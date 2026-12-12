// Per-game hooks (docs/core-ui-design.md 4.7): each built-in game's host module
// (electron/<id>.cjs) exports a `hooks` object, and siege.cjs and combat.cjs ask
// the game's hook instead of branching by its name. A game with no hook for a
// question gets the core's answer (Castles & Crusades', SIEGE's).
//
// A game's hooks:
//   isRecord(record)     a record (a character) of this game, by its data.ruleset
//   isCampaign(name)     a campaign playing this game, by its name ("Fate Accelerated")
//   check(table, record, ask, from)          a check, save or skill (siege.cjs siegeCheck);
//                                            ask: { kind, attribute, skill, bonus, label, dc, cl, advantage }
//   levelUp(table, record, { from, packageKey, choices }), or a string: the game has no
//                                            levels, and the string says how its characters grow
//   edit(table, record, changes, seat)       a change to the sheet (siege.cjs editCharacter)
//   drop(table, record, source, from, { siege })  a record dropped on the sheet (dropOnCharacter)
//   importCharacter(table, body, { owner, seat, convertXml })  a character file the game reads
//                                            itself (null: the core's import)
//   character            creation, announcement, agent output and refresh (characters.cjs)
//   party                party summaries, awards and inventory (party.cjs)
//   combat               what combat.cjs asks (see the `combat` hooks in each module)
//
// The modules are required on first use (they do not require this file, siege.cjs or combat.cjs).
// A game defined by its books (packGame.cjs) comes last: a built-in game's name wins.
const MODULES = ["./dnd5e.cjs", "./dnd35.cjs", "./adnd2e.cjs", "./bfrpg.cjs", "./astra.cjs", "./mgt2.cjs", "./cairn.cjs", "./fate.cjs", "./ironsworn.cjs", "./forged.cjs", "./worldbuilding.cjs", "./packGame.cjs"];
let games = null;
const all = () => (games ??= MODULES.map((file) => require(file).hooks));

// The hooks of the game a record belongs to, or null (a C&C character: the core's).
const forRecord = (record) => all().find((game) => game.isRecord(record)) ?? null;
// Older saves can have a variant tag for the party display only. Do not
// change which game handles edits, inventory, or rolls on those records.
const partySummaryFor = (record) => (forRecord(record) ?? all().find((game) => game.party?.legacySummary?.(record)))?.party?.summary;
// The hooks of the game a campaign plays, by the campaign's ruleset name, or null (the core's).
const forCampaign = (name) => all().find((game) => game.isCampaign(name)) ?? null;

// Legacy campaigns without a registered game use the original C&C rules.
// A registered game supplies its own combat factory. Never infer mechanics from its name.
const legacyCombat = { create: (services) => require("./combat/siege.cjs").create(services) };
const combatFor = (name) => forCampaign(name)?.combat ?? legacyCombat;

// Saves are decoded before the table is available. Restore only the explicitly
// whitelisted game fields, once per shared decoder, preserving the legacy wire format.
let decoders;
function restoreCombatFields(raw, helpers) {
  decoders ??= new Set(all().map((game) => game.combat?.restoreEntry).filter(Boolean));
  const fields = {};
  for (const decode of decoders) Object.assign(fields, decode(raw, helpers));
  return fields;
}

module.exports = { forRecord, partySummaryFor, forCampaign, combatFor, restoreCombatFields };
