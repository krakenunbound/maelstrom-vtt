// @ts-check
// Apeira Astra: what bookkeeping tracks (shared/bookkeeping): a gun's magazine (its shots counted
// down; when it runs dry a spare from the pack is loaded: the Crew Handbook's Pistol Magazine,
// Carbine Magazine, Rifle Magazine, Scattergun Shells, Power Pack, Heavy Power Pack and Cannon
// Belt, each for its own guns; Quiet Rounds load a snub or service pistol), consumables (stims,
// patches) and lights kept (a hand torch's charge lasts). A melee weapon (the cutting laser
// too) fires nothing. Its rules carry no load or rest of their own.
// Kept beside the manifest (the registry attaches it as manifest.bookkeeping).

// Each gun's reloads ("rounds": the magazine's count, a spare loaded when it runs dry). The laser
// guns before the slug guns, so a laser rifle never loads a rifle magazine.
const RELOADS = [
  { id: "rounds", label: "heavy power packs", launcher: "laser rifle", ammo: "heavy power packs?" },
  { id: "rounds", label: "power packs", launcher: "laser pistol", ammo: "^power packs?\\b" },
  { id: "rounds", label: "pistol magazines", launcher: "snub pistol|service pistol", ammo: "pistol magazines?|quiet rounds" },
  { id: "rounds", label: "carbine magazines", launcher: "\\bcarbine\\b", ammo: "carbine magazines?" },
  { id: "rounds", label: "rifle magazines", launcher: "\\brifle\\b", ammo: "^rifle magazines?" },
  { id: "rounds", label: "scattergun shells", launcher: "scattergun", ammo: "scattergun shells?" },
  { id: "rounds", label: "cannon belts", launcher: "rotary cannon", ammo: "cannon belts?" },
];

/** @type {import("../rulesets/types").BookkeepingSpec} */
export default {
  ammo: { recover: 0, low: 3, kinds: RELOADS },
  consumables: {},
  rations: false,
  light: { torch: false, flashlight: { item: "flashlight|\\btorch\\b|hand ?light", keep: true }, flare: {}, glowstick: {} },
  encumbrance: false,
  rest: false,
};
