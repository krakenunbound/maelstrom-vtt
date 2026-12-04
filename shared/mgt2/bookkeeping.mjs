// @ts-check
// Traveller (Mongoose 2E): what bookkeeping tracks (shared/bookkeeping). A firearm's magazine
// (its rounds counted down, a spare magazine loaded when it runs dry: "Magazine (spare)" in the
// shop); drugs and anything with uses written on it used up (a medikit is a tool, not used up);
// a hand torch kept (its batteries last); natural healing a day's rest, 1D + END's DM. The load
// by mass in kg (Kraken's gear lists carry their own masses: shared/mgt2/rules.mjs MASSES):
// STR + END + Athletics (strength) carried freely; past that Encumbered, DM-1 to physical tasks
// (Strength, Dexterity, Endurance: electron/mgt2.cjs applies it); past twice that, too much.
// Kept beside the manifest (the registry attaches it as manifest.bookkeeping).

const CARRY = { sum: ["characteristics.str.score", "characteristics.end.score", "skills.athletics-strength.level"] };

/** @type {import("../rulesets/types").BookkeepingSpec} */
export default {
  ammo: { recover: 0, low: 3 },
  consumables: {},
  rations: false,
  light: { torch: false, flashlight: { item: "flashlight|\\btorch\\b|hand ?light", keep: true }, flare: {}, glowstick: {} },
  encumbrance: {
    mode: "weight",
    unit: "kg",
    coins: 0,
    max: { sum: CARRY.sum, times: 2 },
    levels: [
      { id: "fine", label: "Unencumbered", upTo: CARRY },
      { id: "encumbered", label: "Encumbered", upTo: { sum: CARRY.sum, times: 2 }, tone: "warn", text: "Over STR + END + Athletics (strength) kg: DM-1 to physical tasks." },
      { id: "over", label: "Overloaded", tone: "bad", text: "Over twice what is carried freely: too much to carry far; the Referee rules." },
    ],
    note: "Masses are Kraken's own; the Referee may change a row's mass.",
  },
  rest: {
    long: { hours: 24, hp: { dice: "1d6", mod: "characteristics.end.dm" } },
  },
};
