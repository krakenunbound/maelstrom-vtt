// @ts-check
// Worldbuilding (the core alone): what bookkeeping tracks (shared/bookkeeping): ammunition fired
// by SiegeCore (half back after a fight), consumables used up, torches and oil, rations and
// water by the day (going without is noted for the GM to rule on), a weight total, and a generic
// rest: a short one (an hour; effects that end on a rest come off) and a long one (a night: every
// hit point back, the day's ration eaten). The GM rules on anything more.
// Kept beside the manifest (the registry attaches it as manifest.bookkeeping).

/** @type {import("../rulesets/types").BookkeepingSpec} */
export default {
  // Its characters are on the C&C sheet and fight through SiegeCore, which fires their ammunition
  // itself (combat.cjs fireAmmunition): bookkeeping keeps the tally and the half picked up after.
  ammo: { recover: 0.5, low: 5, engine: "siege" },
  consumables: {},
  rations: {
    food: { match: "\\brations?\\b" },
    water: { match: "waterskin|canteen", days: 1 },
    penalty: { food: { after: 1, kind: "note", text: "goes hungry: the GM rules on it" }, water: { after: 0, kind: "note", text: "goes thirsty: the GM rules on it" } },
  },
  light: { torch: {}, lantern: {}, lamp: {}, candle: {} },
  // offFlag: its characters derive through SiegeCore (the C&C sheet), whose load reads the GM's switch.
  encumbrance: { mode: "weight", unit: "lb.", coins: 0, levels: [{ id: "load", label: "Carried" }], offFlag: true },
  rest: {
    short: { hours: 1 },
    long: { hours: 8, hp: "full", rations: true },
  },
};
