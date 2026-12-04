// @ts-check
// Castles & Crusades' game options: SiegeCore's own (FG's Options > Siege, scripts/data_options_siege.lua), the
// labels FG gives them and the defaults the SIEGE engine uses. Only the options Maelstrom's rules read
// (shared/siege/engine.mjs, electron/combat.cjs); each kept in the campaign's Game Settings record (siegegame
// data.options), where those rules read it. The tracker's skip of unconscious creatures is the table's
// Skip turns (Settings > Combat), not here.

const ON_OFF = [{ value: "off", label: "Off" }, { value: "on", label: "On" }];
const STATS = [
  { value: "none", label: "None" },
  { value: "strength", label: "Strength" },
  { value: "dexterity", label: "Dexterity" },
  { value: "constitution", label: "Constitution" },
  { value: "intelligence", label: "Intelligence" },
  { value: "wisdom", label: "Wisdom" },
  { value: "charisma", label: "Charisma" },
];
const SUM = [{ value: "highest", label: "Highest" }, { value: "sum", label: "Sum" }];

/** @typedef {import("../rulesets/gameOptions.mjs").GameOption} GameOption */
/** @type {(key: string, group: string, label: string, def: string, hint?: string) => GameOption} */
const binary = (key, group, label, def, hint) => ({ key, group, label, kind: "select", default: def, options: ON_OFF, store: "siegegame", ...(hint ? { hint } : {}) });
/** @type {(key: string, group: string, label: string, def: string, options: { value: string; label: string }[], hint?: string) => GameOption} */
const choice = (key, group, label, def, options, hint) => ({ key, group, label, kind: "select", default: def, options, store: "siegegame", ...(hint ? { hint } : {}) });
/** @type {(key: string, group: string, label: string, def: string, min: number, max: number, hint?: string) => GameOption} */
const number = (key, group, label, def, min, max, hint) => ({ key, group, label, kind: "number", default: def, min, max, store: "siegegame", ...(hint ? { hint } : {}) });

/** @type {GameOption[]} */
export const CNC_OPTIONS = [
  number("SIEGE_CB_PRIME", "Checks", "Challenge base, prime", "12", 0, 30, "The number a check on a prime attribute must reach, before the challenge level."),
  number("SIEGE_CB_SECONDARY", "Checks", "Challenge base, secondary", "18", 0, 30, "The number a check on a secondary attribute must reach, before the challenge level."),
  binary("SIEGE_ADD_LEVEL", "Checks", "Add level or HD to checks", "on"),
  binary("SIEGE_NAT20", "Checks", "Natural 20 succeeds, natural 1 fails", "off"),
  binary("ATK_ADD_ATTR", "Combat", "Add an attribute to attacks", "on", "The melee or ranged attack attribute below, for an attack that names none of its own."),
  choice("SIEGE_MELEE_STAT", "Combat", "Melee attack attribute", "strength", STATS),
  choice("SIEGE_RANGED_STAT", "Combat", "Ranged attack attribute", "dexterity", STATS),
  choice("SIEGE_MELEE_DMG_STAT", "Combat", "Melee damage attribute", "none", STATS),
  choice("SIEGE_RANGED_DMG_STAT", "Combat", "Ranged damage attribute", "none", STATS),
  number("SIEGE_INIT_DIE", "Combat", "Initiative die (d10 = 10)", "10", 2, 100),
  choice("SIEGE_INIT_STAT", "Combat", "Initiative attribute", "dexterity", STATS),
  binary("SIEGE_AMMO_TRACK", "Combat", "Ranged attacks use up ammunition", "on"),
  number("SIEGE_HP_DYING", "Hit points", "Dying at hit points", "-7", -100, 0, "At 0 or below a creature is unconscious; at this or below it is dying."),
  number("SIEGE_HP_DEAD", "Hit points", "Dead at hit points", "-10", -100, 0),
  binary("SIEGE_HP_CON", "Hit points", "Add constitution modifier to rolled hit points", "on"),
  binary("SIEGE_HP_MIN1", "Hit points", "At least 1 hit point per level", "on"),
  binary("SIEGE_NEGATIVE_HEAL_CAP", "Hit points", "Negative HP magical healing cap", "off", "Magical healing at -1 to -6 only brings a creature up to 0."),
  binary("SIEGE_NEGATIVE_HP_BLEED", "Hit points", "Negative HP bleeding at the dying threshold", "off", "The dying lose 1 hit point a round at their turn."),
  binary("SIEGE_AC_AUTO", "Armor class", "Armor class from equipped items", "on"),
  number("SIEGE_AC_BASE", "Armor class", "Armor class base", "10", 0, 30),
  binary("SIEGE_AC_DEX", "Armor class", "Add dexterity modifier to armor class", "on"),
  binary("SIEGE_AC_HEAD", "Armor class", "Separate head armor class (helms)", "off"),
  binary("SIEGE_AUTO_EQUIP", "Characters", "Equip armor and weapons when added to a character", "on"),
  choice("SIEGE_PKG_LEVEL", "Characters", "Several packages: character level", "highest", SUM),
  choice("SIEGE_PKG_BTH", "Characters", "Several packages: base to hit", "highest", SUM),
  binary("SIEGE_SLOTS_SPEND", "Characters", "Using a power spends a slot", "on"),
];
