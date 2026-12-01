// Blaster and laser triggers: a blaster or laser roll plays its own shot, hit, crit and fumble; a campaign saved
// before them gets them once, in the defaults' places, its own edited triggers kept; an energy bolt makes no
// armour clang.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { defaultTriggers, addTriggersFor, energyTriggers, TRIGGERS_VERSION } = require("../electron/soundCatalog.cjs");
const { impactFor } = require("../electron/soundTriggers.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const first = (triggers, on, result, said) =>
  triggers.find((rule) => rule.on === on && (rule.result === "any" || rule.result === result) && rule.enabled && (!rule.match || new RegExp(rule.match, "i").test(said)))?.sound;

// 1. The defaults.
const fresh = defaultTriggers();
assert(first(fresh, "attack", "hit", "Blaster Pistol") === "sfx/Weapons/Blaster/Attack", `a blaster shoots: ${first(fresh, "attack", "hit", "Blaster Pistol")}`);
assert(first(fresh, "attack", "hit", "Plasma Cannon") === "sfx/Weapons/Blaster/Attack", "a plasma cannon is a blaster");
assert(first(fresh, "attack", "hit", "Laser Rifle") === "sfx/Weapons/Laser/Attack", "a laser rifle shoots a laser");
assert(first(fresh, "damage", "hit", "Laser Rifle") === "sfx/Weapons/Laser/Hit", "a laser's damage is its hit");
assert(first(fresh, "attack", "crit", "Hand Phaser") === "sfx/Weapons/Laser/Crit", "a phaser's natural 20 is the laser's crit");
assert(first(fresh, "attack", "fumble", "Heavy Blaster") === "sfx/Weapons/Blaster/Fumble", "a blaster's natural 1 misfires");
assert(first(fresh, "attack", "hit", "Longsword") === "sfx/Weapons/Sword/Attack", "a longsword is still a sword");
console.log("ok defaults: blasters, plasma, lasers and phasers have their own sounds; a sword is a sword");

// 2. An older campaign's triggers (no blaster or laser ones), one of the GM's edited.
const energy = (item) => /\/Weapons\/(Blaster|Laser)\//.test(item.sound);
const OLD_THUNDER = "thunder|sonic|shatter|boom|blast";
const old = fresh.filter((item) => !energy(item)).map((item) => ({ ...item, match: item.sound.includes("/Spells/Thunder/") ? OLD_THUNDER : item.match }));
assert(first(old, "attack", "hit", "Blaster Pistol") === "sfx/Spells/Thunder/Cast", "the old Thunder words catch a blaster");
const edited = old.find((item) => item.on === "attack" && item.sound === "sfx/Weapons/Sword/Attack" && item.match);
edited.match = "sword|cutlass|lightsaber";
const added = energyTriggers(old);
assert(added.length === fresh.length, `every energy trigger is added: ${added.length} of ${fresh.length}`);
assert(added.map((item) => item.id).join() === fresh.map((item) => item.id).join(), "each in the defaults' place");
assert(added.find((item) => item.id === edited.id).match === "sword|cutlass|lightsaber", "the GM's edited trigger is kept");
assert(addTriggersFor(added, ["Blaster", "Laser"]).length === added.length, "adding again adds nothing");
assert(first(added, "attack", "hit", "Eldritch Blast") === "sfx/Spells/Thunder/Cast" && first(added, "attack", "hit", "Blaster") === "sfx/Weapons/Blaster/Attack", "a blast is still thunder, a blaster is not");
const server = createTableServer({ saved: { soundTriggers: old, soundTriggersVersion: TRIGGERS_VERSION, soundTriggersDoors: true, soundTriggersMended: true } });
assert(first(server.agent.triggers(), "attack", "hit", "Blaster Rifle") === "sfx/Weapons/Blaster/Attack", "an older campaign's blaster shoots");
assert(server.persisted().soundTriggersEnergy === true, "the campaign is saved as having them");
// Once only: a GM who removes them afterwards keeps them removed.
const again = createTableServer({ saved: { ...server.persisted(), soundTriggers: old } });
assert(!again.agent.triggers().some(energy), "a campaign that had them is never given them again");
console.log("ok older campaigns: the blaster and laser triggers added once, in place, the GM's edits kept");

// 3. No armour clang after an energy bolt; a sword's blow still lands on the armour.
const library = { pick: (group) => ({ id: `${group}/one.mp3` }) };
const lookup = () => ({ armour: "plate armour" });
assert(impactFor({ text: "[DAMAGE] Blaster Pistol -> Trooper: 7 (Wounded)" }, library, lookup) === null, "a blaster bolt makes no clang");
assert(impactFor({ text: "[DAMAGE] Laser Rifle -> Trooper: 7 (Wounded)" }, library, lookup) === null, "a laser makes no clang");
assert(String(impactFor({ text: "[DAMAGE] Longsword -> Orc: 7 (Wounded)" }, library, lookup) ?? "").startsWith("sfx/Impacts/"), "a sword's blow still lands on armour");
console.log("ok impacts: energy bolts make no armour clang, swords still do");
process.exit(0);
