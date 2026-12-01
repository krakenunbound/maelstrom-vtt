// Regression checks for Castles & Crusades wizard class weapon/armor filtering.
import { plainHtml, usableBy } from "../shared/siege/usable.mjs";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const catalog = [
  { name: "Bow, Long", type: "Weapon", subtype: "Ranged", weight: 3 },
  { name: "Crossbow, Heavy", type: "Weapon", subtype: "Ranged", weight: 10 },
  { name: "Arrows (12)", type: "Weapon", subtype: "Ammunition", weight: 1 },
  { name: "Bolts (12)", type: "Weapon", subtype: "Ammunition", weight: 1 },
  { name: "Sword, Long", type: "Weapon", subtype: "Melee", weight: 4 },
  { name: "Sword, Two-Handed", type: "Weapon", subtype: "Melee", weight: 10 },
  { name: "Halberd", type: "Weapon", subtype: "Melee", weight: 12 },
  { name: "Dagger", type: "Weapon", subtype: "Melee", weight: 1 },
  { name: "Club", type: "Weapon", subtype: "Melee", weight: 3 },
  { name: "Staff, Quarter", type: "Weapon", subtype: "Melee", weight: 4 },
  { name: "Axe, Battle", type: "Weapon", subtype: "Melee", weight: 7 },
  { name: "Warhammer", type: "Weapon", subtype: "Melee", weight: 6 },
  { name: "Mace, Heavy", type: "Weapon", subtype: "Melee", weight: 8 },
  { name: "Spear", type: "Weapon", subtype: "Melee", weight: 5 },
  { name: "Leather", type: "Armor", subtype: "Light", weight: 15 },
  { name: "Padded", type: "Armor", subtype: "Light", weight: 10 },
  { name: "Plate Mail", type: "Armor", subtype: "Heavy", weight: 50 },
  { name: "Shield, Medium Steel", type: "Armor", subtype: "Shield", weight: 10 },
  { name: "Backpack", type: "Gear", subtype: "Gear", weight: 2 },
];

const byName = (name) => catalog.find((item) => item.name === name);
const cls = (w, a, extra = "") => ({ text: `<p><b>WEAPONS:</b> ${w}</p><p><b>ARMOR:</b> ${a}</p><h>Description</h><p>${extra || "Amidst the wilds."}</p>` });

// Archer: "All bows, all crossbows, one-handed weapons" (previously matched 0 weapons!)
{
  const u = usableBy(cls("All bows, all crossbows, one-handed weapons", "Leather, padded, hide, studded leather, chain, scale, ring mail"), catalog);
  assert(u(byName("Bow, Long")), "Archer uses Longbow");
  assert(u(byName("Crossbow, Heavy")), "Archer uses Heavy Crossbow");
  assert(u(byName("Arrows (12)")), "Archer uses Arrows");
  assert(u(byName("Bolts (12)")), "Archer uses Bolts");
  assert(u(byName("Sword, Long")), "Archer uses one-handed Longsword");
  assert(u(byName("Dagger")), "Archer uses one-handed Dagger");
  assert(!u(byName("Sword, Two-Handed")), "Archer does not use Two-Handed Sword");
  assert(!u(byName("Halberd")), "Archer does not use Halberd");
  assert(u(byName("Leather")) && !u(byName("Plate Mail")), "Archer armor rules");
}

// Blade Dancer: "See Below" (previously matched 0 weapons & 0 armor!)
{
  const u = usableBy(cls("See Below", "See Below"), catalog);
  assert(u(byName("Sword, Long")) && u(byName("Dagger")), "Blade Dancer sees weapons");
}

// Skald: "Only iron swords, axes, hammers, maces, spears"
{
  const u = usableBy(cls("Only iron swords, axes, hammers, maces, spears", "Wooden or iron shields"), catalog);
  assert(u(byName("Sword, Long")), "Skald uses swords");
  assert(u(byName("Axe, Battle")), "Skald uses axes");
  assert(u(byName("Warhammer")), "Skald uses hammers");
  assert(u(byName("Mace, Heavy")), "Skald uses maces");
  assert(u(byName("Spear")), "Skald uses spears");
  assert(!u(byName("Bow, Long")), "Skald does not use bows");
  assert(u(byName("Shield, Medium Steel")) && !u(byName("Plate Mail")), "Skald uses shields only");
}

// Primal Druid: "Any weapon under 3 lbs.; cannot use crossbows"
{
  const u = usableBy(cls("Any weapon under 3 lbs.; cannot use crossbows", "Padded, leather armor"), catalog);
  assert(u(byName("Dagger")) && u(byName("Club")), "Primal Druid uses weapons <= 3 lbs");
  assert(!u(byName("Crossbow, Heavy")) && !u(byName("Bolts (12)")), "Primal Druid cannot use crossbows or bolts");
  assert(!u(byName("Sword, Two-Handed")), "Primal Druid excludes heavy weapons > 3 lbs");
  assert(u(byName("Leather")) && u(byName("Padded")), "Primal Druid uses Leather & Padded");
}

// Thief: "Leather armor, leather coat, padded only" + plainHtml heading separation
{
  assert(plainHtml("<h>Description</h>Amidst").includes("Description\nAmidst"), "plainHtml preserves boundary after </h>");
  const u = usableBy(cls("Club, dagger, short sword", "Leather armor, leather coat, padded only"), catalog);
  assert(u(byName("Leather")) && u(byName("Padded")) && !u(byName("Plate Mail")), "Thief uses Leather & Padded only");
}

// Monk: polearms, no armor
{
  const u = usableBy(cls("Club, dagger, polearms, staff", "None"), catalog);
  assert(u(byName("Halberd")) && u(byName("Staff, Quarter")), "Monk uses polearms and staff");
  assert(!u(byName("Leather")) && !u(byName("Shield, Medium Steel")), "Monk wears no armor or shields");
}

// Defensive fallback & explicit None
{
  const fallback = usableBy(cls("Exotic unheard-of relic blades", "Any"), catalog);
  assert(fallback(byName("Sword, Long")), "Unrecognized non-None WEAPONS prose falls back instead of wiping out the shop");
  const none = usableBy(cls("None", "None"), catalog);
  assert(!none(byName("Sword, Long")), "Explicit WEAPONS: None still hides weapons");
}

console.log("ok C&C class weapon and armor usability rules");
