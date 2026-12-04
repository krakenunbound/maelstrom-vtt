// @ts-check
// AD&D 2E: what bookkeeping tracks (shared/bookkeeping). Encumbrance by the PHB's Table 47 (Character Encumbrance,
// by Strength: rules.mjs encumbranceOf): Light takes a third off movement, Moderate half, Heavy two thirds, Severe
// leaves 1; Moderate -1 to hit; Heavy -2 to hit and Armor Class 1 worse; Severe -4 and 3 worse ("Effects of
// Encumbrance"); coins 50 to the pound. Natural healing: 1 hit point a day of rest. Going without food or water is the DM's
// call in 2E: Kraken says so in chat.
// Kept beside the manifest (the registry attaches it as manifest.bookkeeping).

const ALLOW = "abilities.strength.weightallow";

/** @type {import("../rulesets/types").BookkeepingSpec} */
export default {
  ammo: { recover: 0.5, low: 5 },
  consumables: {},
  rations: {
    food: { match: "\\brations?\\b" },
    water: { match: "waterskin|wineskin|canteen", days: 1 },
    penalty: {
      food: { after: 1, kind: "note", text: "goes hungry: the DM decides what that costs (2E leaves starvation to the DM)" },
      water: { after: 0, kind: "note", text: "goes thirsty: the DM decides what that costs" },
    },
  },
  light: { torch: {}, lantern: {}, lamp: {}, candle: {} },
  encumbrance: {
    mode: "weight",
    unit: "lb.",
    coins: 50,
    speed: "movement",
    max: "abilities.strength.encumbrance.severe",
    levels: [
      { id: "none", label: "Unencumbered", upTo: "abilities.strength.encumbrance.unencumbered" },
      { id: "light", label: "Lightly encumbered", upTo: "abilities.strength.encumbrance.light", speed: { times: 2 / 3 }, tone: "warn", text: "Movement less a third." },
      { id: "moderate", label: "Moderately encumbered", upTo: "abilities.strength.encumbrance.moderate", speed: { times: 0.5 }, tone: "warn", effect: "ATK: -1", text: "Movement 1/2, -1 to hit." },
      { id: "heavy", label: "Heavily encumbered", upTo: "abilities.strength.encumbrance.heavy", speed: { times: 1 / 3 }, tone: "bad", effect: "ATK: -2; AC: -1", text: "Movement 1/3, -2 to hit, Armor Class 1 worse." },
      { id: "severe", label: "Severely encumbered", speed: 1, tone: "bad", effect: "ATK: -4; AC: -3", text: "Movement 1, -4 to hit, Armor Class 3 worse." },
    ],
  },
  rest: {
    long: { hours: 8, hp: 1, reset: ["spellcasting.*.used.*", "spellrows.*.cast"], rations: true },
  },
};
