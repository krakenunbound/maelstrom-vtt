// @ts-check
// Forged in the Dark: what bookkeeping tracks (shared/bookkeeping). The load: a scoundrel chooses
// a load for each score (light 3, normal 5, heavy 6; Mule 5/7/8) and checks items against it
// (an item's load slots; shared/forged/rules.mjs loadused against loadmax, the chosen load's
// limit). Within it nothing is marked; past it the sheet and the token say so, and past the
// heavy load the scoundrel is Encumbered (can do nothing but move very slowly). Nothing else is
// counted: no ammunition, rations or light, and recovery is downtime's, not a rest.
// Kept beside the manifest (the registry attaches it as manifest.bookkeeping).

/** @type {import("../rulesets/types").BookkeepingSpec} */
export default {
  ammo: false,
  consumables: false,
  rations: false,
  light: false,
  encumbrance: {
    mode: "derived",
    unit: "load",
    label: "Load",
    used: "loadused",
    max: "loadmax",
    levels: [
      { id: "within", label: "Within the load", upTo: "loadmax" },
      { id: "over", label: "Over the load", upTo: "loadlimits.heavy", tone: "warn", text: "More items on hand than the load chosen for this score." },
      { id: "encumbered", label: "Encumbered", tone: "bad", text: "Overburdened: can do nothing but move very slowly." },
    ],
  },
  rest: false,
};
