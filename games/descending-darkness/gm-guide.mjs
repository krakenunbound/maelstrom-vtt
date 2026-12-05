// Descending Darkness Game Master's Guide: setting gazetteer, exploration &
// torch-timer procedures, reaction & morale, Dread Breaking & Lingering Scars
// tables, 16 traps & hazards, diseases/poisons/curses, hirelings, encounter
// design (Levels 1-12), treasure tables, and 60+ original magic items & relics.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, md, pictured } from "../lib/fg.mjs";
import { AUTHOR, RULESET } from "./players-handbook.mjs";
import { TUTORIAL_BATTLES, TUTORIAL_CHAPTER, TUTORIAL_IMAGES, TUTORIAL_PICTURES } from "./tutorial-adventure.mjs";

const ART = path.join(path.dirname(fileURLToPath(import.meta.url)), "art");

const magicWeapon = ({ name, subtype = "Martial Melee Weapons", cost, weight, damage, properties = "", bonus = 1, rarity = "Uncommon", text }) => ({
  name,
  type: "Weapon",
  subtype,
  cost,
  weight,
  damage,
  properties,
  bonus,
  rarity,
  isidentified: 1,
  description: md(text),
  __category: "Magic Weapons",
});

const magicArmour = ({ name, subtype = "Medium Armor", cost, weight, ac, dexbonus = "Yes (max 2)", stealth = "-", bonus = 1, rarity = "Uncommon", text }) => ({
  name,
  type: "Armor",
  subtype,
  cost,
  weight,
  ac,
  dexbonus,
  stealth,
  bonus,
  rarity,
  isidentified: 1,
  description: md(text),
  __category: "Magic Armour",
});

const relic = ({ name, subtype = "Wondrous Item", cost, weight = 1, rarity = "Uncommon", category = "Relics & Wondrous", text }) => ({
  name,
  type: "Adventuring Gear",
  subtype,
  cost,
  weight,
  rarity,
  isidentified: 1,
  description: md(text),
  __category: category,
});

export const MAGIC_ITEMS = [
  // =========================================================================
  // MAGIC WEAPONS (18)
  // =========================================================================
  magicWeapon({
    name: "Watchkeeper",
    cost: "350 gc",
    weight: 3,
    damage: "1d8 slashing",
    properties: "Versatile (1d10), Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "A plain iron longsword stamped with a burning beacon. Grants +1 to attack and damage rolls. Once per day, when you would gain 1 Dread, the hilt warms in your grip and you ignore it.",
  }),
  magicWeapon({
    name: "Silver-Edge Shortsword +1",
    cost: "250 gc",
    weight: 2,
    damage: "1d6 piercing",
    properties: "Finesse, Light, Silvered, Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "Forged in Cinderford with a folded silver edge. +1 to attack and damage rolls, overcomes resistance to non-magical and non-silvered steel.",
  }),
  magicWeapon({
    name: "Ash-Iron Battleaxe +1",
    cost: "300 gc",
    weight: 4,
    damage: "1d8 slashing",
    properties: "Versatile (1d10), Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "Quenched in kiln-ash and whale oil. +1 to attack and damage rolls; deals an extra 1d4 fire damage to plants and undead.",
  }),
  magicWeapon({
    name: "Hearth-Hammer +1",
    cost: "320 gc",
    weight: 2,
    damage: "1d8 bludgeoning",
    properties: "Versatile (1d10), Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "A dwarven warhammer etched with warm hearth-runes. +1 to attack and damage; on a critical hit against Undead, the target takes an extra 2d6 radiant damage and is pushed 10 feet.",
  }),
  magicWeapon({
    name: "Mire-Bane Spear",
    cost: "280 gc",
    weight: 3,
    damage: "1d6 piercing",
    properties: "Thrown (20/60), Versatile (1d8), Cold Iron, Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "A cold-iron leaf-spear bound in rowan bark. +1 to attack and damage rolls; deals an extra 1d6 damage against Fey, hags, and shapeshifters.",
  }),
  magicWeapon({
    name: "Grave-Breaker Flail",
    cost: "400 gc",
    weight: 2,
    damage: "1d8 bludgeoning",
    properties: "Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "A heavy censer-headed flail blessed by the Salt-Priests. +1 to attack and damage; you may ignite its head as a bonus action to shed bright light 15 feet (dim +15 feet) and deal +1d4 radiant damage for 1 minute (once per short rest).",
  }),
  magicWeapon({
    name: "Whisper-Sting Dagger",
    subtype: "Simple Melee Weapons",
    cost: "260 gc",
    weight: 1,
    damage: "1d4 piercing",
    properties: "Finesse, Light, Thrown (20/60), Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "A soot-blackened stiletto that makes no sound when drawn or thrown. +1 to attack and damage; if you hit a creature that has not spotted you, it cannot shout or speak until the start of your next turn.",
  }),
  magicWeapon({
    name: "Far-Watch Longbow +1",
    subtype: "Martial Ranged Weapons",
    cost: "350 gc",
    weight: 2,
    damage: "1d8 piercing",
    properties: "Ammunition (150/600), Heavy, Two-Handed, Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    text: "Carved from ridge-yew seasoned above a signal beacon. +1 to attack and damage rolls; ignores half cover and arrows fired from it shed a brief ember trail revealing the target until your next turn.",
  }),
  magicWeapon({
    name: "Cinder-Brand Greatsword",
    cost: "1,200 gc",
    weight: 6,
    damage: "2d6 slashing",
    properties: "Heavy, Two-Handed, Magic (+2)",
    bonus: 2,
    rarity: "Rare",
    text: "A scarred two-handed blade whose fuller glows dull orange in the dark. +2 to attack and damage rolls. Speak its command word as a bonus action to wreathe it in roaring flame: bright light 30 feet (dim +30 feet) and +1d8 fire damage on hits until sheathed.",
  }),
  magicWeapon({
    name: "Barrow-Cleaver Greataxe",
    cost: "1,100 gc",
    weight: 7,
    damage: "1d12 slashing",
    properties: "Heavy, Two-Handed, Magic (+2)",
    bonus: 2,
    rarity: "Rare",
    text: "Taken from a fallen northern war-chief. +2 to attack and damage rolls; scores a critical hit on a 19-20 against Undead and Fiends, and restores 1d8 Health to the wielder on a killing blow (once per round).",
  }),
  magicWeapon({
    name: "Needle of the Pale",
    cost: "1,000 gc",
    weight: 2,
    damage: "1d8 piercing",
    properties: "Finesse, Magic (+2)",
    bonus: 2,
    rarity: "Rare",
    text: "A silvered rapier thin as a surgeon's probe. +2 to attack and damage rolls; once per short rest when you hit, force a Constitution save (DC 15) or the wound refuses to close (target loses 1d6 Health at the start of each turn until tended or healed).",
  }),
  magicWeapon({
    name: "Iron-Oath Halberd +2",
    cost: "1,150 gc",
    weight: 6,
    damage: "1d10 slashing",
    properties: "Heavy, Reach, Two-Handed, Magic (+2)",
    bonus: 2,
    rarity: "Rare",
    text: "Carried by the last pike-captains of the Old Kingdom. +2 to attack and damage rolls; creatures you hit with an Opportunity Attack have their speed reduced to 0 until the end of their turn.",
  }),
  magicWeapon({
    name: "Storm-Bolt Crossbow",
    subtype: "Martial Ranged Weapons",
    cost: "950 gc",
    weight: 14,
    damage: "1d10 piercing",
    properties: "Ammunition (100/400), Heavy, Loading, Two-Handed, Magic (+1)",
    bonus: 1,
    rarity: "Rare",
    text: "Brass-coiled dwarven arbalest. +1 to attack and damage; bolts fired from it deal an extra 1d6 lightning damage and crack like thunder (heard 150 feet away).",
  }),
  magicWeapon({
    name: "Staff of the Last Ember",
    subtype: "Simple Melee Weapons",
    cost: "1,400 gc",
    weight: 4,
    damage: "1d6 bludgeoning",
    properties: "Versatile (1d8), Magic (+1)",
    bonus: 1,
    rarity: "Rare",
    text: "Charred ashwood capped in blackened bronze. Grants +1 to spell attacks and spell save DC. Holds 6 charges (regains 1d4+2 at dawn): spend 1 charge for *Burning Fan*, 2 for *Ember Ray*, or 3 for *Fire Burst*. Its tip sheds warm torchlight at will.",
  }),
  magicWeapon({
    name: "Staff of White Ash",
    subtype: "Simple Melee Weapons",
    cost: "1,400 gc",
    weight: 4,
    damage: "1d6 bludgeoning",
    properties: "Versatile (1d8), Magic (+1)",
    bonus: 1,
    rarity: "Rare",
    text: "Pale birch staff bound in silver wire, beloved of Clerics and Druids. +1 to spell attacks; holds 6 charges (regains 1d4+2 at dawn): spend 1 charge for *Mend Wounds*, 2 for *Restore*, or 3 for *Banish Fear*.",
  }),
  magicWeapon({
    name: "Dawn-Spire Sunblade",
    cost: "3,500 gc",
    weight: 3,
    damage: "1d8 radiant",
    properties: "Finesse, Versatile (1d10), Magic (+2)",
    bonus: 2,
    rarity: "Very Rare",
    text: "A hilted relic of a vanished order; no steel sits above the crossguard until spoken to, when a blade of crisp golden sunlight blazes forth (bright light 30 feet, dim +30 feet — counts as true sunlight). +2 to attack and damage, deals radiant damage, and +1d8 extra against Undead.",
  }),
  magicWeapon({
    name: "Bone-Reaver Scythe",
    cost: "3,200 gc",
    weight: 5,
    damage: "2d4 slashing",
    properties: "Reach, Two-Handed, Magic (+2)",
    bonus: 2,
    rarity: "Very Rare",
    text: "Forged from dark grave-iron for a Warden Necromancer or Warlock. +2 to attack and damage, +1d8 necrotic damage on hits. When you slay a humanoid with it, its spirit rises as a loyal **Bone Sentinel** for 1 hour (once per safe rest).",
  }),
  magicWeapon({
    name: "Weeping Blade (Cursed)",
    cost: "—",
    weight: 3,
    damage: "1d8 slashing",
    properties: "Versatile (1d10), Magic (+2), Cursed",
    bonus: 2,
    rarity: "Rare",
    text: "A cold blue-steel longsword that sweats freezing condensation. Grants +2 to attack and damage and +1d6 cold damage. **Curse:** You cannot part with it without *Break Curse*. Every Safe Rest you carry it, you dream of drowning and start the morning with 1 Dread (cannot be cleared until uncursed).",
  }),

  // =========================================================================
  // MAGIC ARMOUR & SHIELDS (10)
  // =========================================================================
  magicArmour({
    name: "Sentinel's Shield +1",
    subtype: "Shields",
    cost: "300 gc",
    weight: 6,
    ac: 3,
    dexbonus: "-",
    bonus: 1,
    rarity: "Uncommon",
    text: "An oak kite-shield rimmed in silvered iron (+3 total Defense instead of +2). You also gain Advantage on Initiative rolls while bearing it.",
  }),
  magicArmour({
    name: "Shadow-Stitched Leather +1",
    subtype: "Light Armor",
    cost: "320 gc",
    weight: 10,
    ac: 12,
    dexbonus: "Yes",
    bonus: 1,
    rarity: "Uncommon",
    text: "Oiled black hound-hide stitched with spider-silk. Defense 12 + Dexterity, and grants +2 to Stealth checks in dim light.",
  }),
  magicArmour({
    name: "Dwarven Forge-Mail +1",
    subtype: "Medium Armor",
    cost: "450 gc",
    weight: 22,
    ac: 14,
    dexbonus: "Yes (max 2)",
    bonus: 1,
    rarity: "Uncommon",
    text: "Riveted rings tempered in deep-coal furnaces. Defense 14 + Dexterity (max 2), no Stealth disadvantage, and resistance to non-magical fire.",
  }),
  magicArmour({
    name: "Salt-Blessed Chainmail +1",
    subtype: "Heavy Armor",
    cost: "600 gc",
    weight: 50,
    ac: 17,
    dexbonus: "No",
    stealth: "Disadvantage",
    bonus: 1,
    rarity: "Uncommon",
    text: "Heavy iron links washed in consecrated brine. Defense 17, and you have Advantage on saves against Undead paralysis and life-drain.",
  }),
  magicArmour({
    name: "Warden's Half-Plate +1",
    subtype: "Medium Armor",
    cost: "1,100 gc",
    weight: 38,
    ac: 16,
    dexbonus: "Yes (max 2)",
    stealth: "Disadvantage",
    bonus: 1,
    rarity: "Rare",
    text: "Burnished steel breastplate and pauldrons engraved with watchtower sigils. Defense 16 + Dexterity (max 2); once per safe rest, negate a critical hit against you, turning it into a normal hit.",
  }),
  magicArmour({
    name: "Mithril Shirt",
    subtype: "Medium Armor",
    cost: "1,200 gc",
    weight: 12,
    ac: 14,
    dexbonus: "Yes (max 2)",
    bonus: 1,
    rarity: "Rare",
    text: "Silver-grey links light as linen, worn easily beneath ordinary clothes. Defense 14 + Dexterity (max 2), imposes no Stealth disadvantage, and requires no Strength minimum.",
  }),
  magicArmour({
    name: "Lantern-Bearer's Buckler",
    subtype: "Shields",
    cost: "500 gc",
    weight: 4,
    ac: 2,
    dexbonus: "-",
    bonus: 1,
    rarity: "Uncommon",
    text: "A polished brass buckler with a caged ember-gem at its boss. Grants +2 Defense and sheds bright light 20 feet (dim +20 feet) on command without needing oil or a free hand. Once per short rest, flash it as a Reaction to impose Disadvantage on one melee attack against you.",
  }),
  magicArmour({
    name: "Pale-Plate of the Last King +2",
    subtype: "Heavy Armor",
    cost: "4,000 gc",
    weight: 60,
    ac: 20,
    dexbonus: "No",
    stealth: "Disadvantage",
    bonus: 2,
    rarity: "Very Rare",
    text: "Fluted charcoal steel lined in wolf-pelt. Defense 20, resistance to cold and necrotic damage, and you cannot be Frightened while wearing it.",
  }),
  magicArmour({
    name: "Bramble-Hide Cuirass",
    subtype: "Medium Armor",
    cost: "850 gc",
    weight: 16,
    ac: 14,
    dexbonus: "Yes (max 2)",
    bonus: 1,
    rarity: "Rare",
    text: "Hardened stag-hide and ironwood scales crafted for Druids and Rangers. Defense 14 + Dexterity (max 2); creatures that hit you in melee or grapple you take 1d4 piercing damage from living thorns.",
  }),
  magicArmour({
    name: "Shroud-Mail of the Barrow (Cursed)",
    subtype: "Heavy Armor",
    cost: "—",
    weight: 55,
    ac: 18,
    dexbonus: "No",
    stealth: "Disadvantage",
    bonus: 2,
    rarity: "Rare",
    text: "Ancient blackened splint (Defense 18) that grants resistance to necrotic damage. **Curse:** While worn, healing spells restore only half Health to you, and the armour cannot be removed without *Break Curse*.",
  }),

  // =========================================================================
  // POTIONS, OILS & CONSUMABLES (14)
  // =========================================================================
  relic({
    name: "Draught of Greater Mending",
    subtype: "Potion",
    cost: "120 gc",
    weight: 0.5,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Thick amber tonic tasting of cloves and iron. Drink as an action to regain **4d4 + 4 Health**.",
  }),
  relic({
    name: "Elixir of Steadfast Nerve",
    subtype: "Potion",
    cost: "90 gc",
    weight: 0.5,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Smoky juniper spirits distilled with pale-root. Drink as an action to **remove 2 Dread** and gain Advantage on saves against Fear and Dread for 1 hour.",
  }),
  relic({
    name: "Grave-Ward Oil",
    subtype: "Oil",
    cost: "75 gc",
    weight: 0.5,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Coat one weapon or 10 arrows (1 minute). For 1 hour, the weapon counts as magical and silvered and deals an extra **1d6 radiant damage** to Undead.",
  }),
  relic({
    name: "Oil of Slipperiness",
    subtype: "Oil",
    cost: "85 gc",
    weight: 0.5,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Smear on armour or skin (1 minute): for 8 hours you cannot be Grappled or Restrained and ignore difficult terrain; or pour on a 10-foot floor square to act as *Grease Slick* for 8 hours.",
  }),
  relic({
    name: "Tonic of Deep-Breath",
    subtype: "Potion",
    cost: "60 gc",
    weight: 0.5,
    rarity: "Common",
    category: "Potions & Oils",
    text: "Salty blue draft that lets you breathe underwater and ignore foul swamp or mine gases for **1 hour**.",
  }),
  relic({
    name: "Cat-Eye Drops",
    subtype: "Potion",
    cost: "70 gc",
    weight: 0.2,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Stinging herbal drops applied to the eyes. For **4 hours**, you gain **Deep-Sight 60 ft** (treat dim light as bright light out to 60 feet; still blind in total pitch darkness).",
  }),
  relic({
    name: "Philter of Iron-Blood",
    subtype: "Potion",
    cost: "150 gc",
    weight: 0.5,
    rarity: "Rare",
    category: "Potions & Oils",
    text: "Tastes of rusted nails and bile. For **10 minutes**, you gain resistance to non-magical bludgeoning, piercing, and slashing damage, and Advantage on Constitution saves.",
  }),
  relic({
    name: "Quicksilver Draught",
    subtype: "Potion",
    cost: "200 gc",
    weight: 0.5,
    rarity: "Rare",
    category: "Potions & Oils",
    text: "Shimmering liquid mercury warmed by alchemy. Drink as an action to gain the effects of *Haste* for **1 minute** (no Concentration required; still suffer 1 turn of exhaustion when it ends).",
  }),
  relic({
    name: "Ash-Smoke Capsule",
    subtype: "Potion",
    cost: "110 gc",
    weight: 0.2,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Bite the wax seal to vanish in a puff of cold ash: become **Invisible** for 1 minute (ends if you attack or cast a spell).",
  }),
  relic({
    name: "Phoenix Tallow Candle",
    subtype: "Consumable",
    cost: "95 gc",
    weight: 0.2,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Burns for 1 hour (bright light 15 feet) and cannot be snuffed by wind, water, or Lantern Wights. Allies taking a Short Rest in its glow regain **+1d6 bonus Health** and lose **1 Dread**.",
  }),
  relic({
    name: "Salt-Purge Powder",
    subtype: "Consumable",
    cost: "80 gc",
    weight: 0.5,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "Throw across a 10-foot line (action). Undead and Fiends cannot cross the line for 10 minutes unless they pass a DC 15 Charisma save, taking 3d6 radiant damage if they force their way through.",
  }),
  relic({
    name: "Tears of the Watch",
    subtype: "Potion",
    cost: "350 gc",
    weight: 0.5,
    rarity: "Rare",
    category: "Potions & Oils",
    text: "A single drop of pure dawn-water sealed in crystal. Restores **8d4 + 8 Health**, cures all diseases and poisons, and clears **2 Dread**.",
  }),
  relic({
    name: "Spell Scroll (Circle 1-2)",
    subtype: "Scroll",
    cost: "100 gc",
    weight: 0.1,
    rarity: "Uncommon",
    category: "Potions & Oils",
    text: "A strip of vellum inked in iron-gall bearing one Circle 1 or Circle 2 spell. Any caster whose spell list includes it may read and cast it as an action without spending a slot (crumbles to ash after use).",
  }),
  relic({
    name: "Spell Scroll (Circle 3-4)",
    subtype: "Scroll",
    cost: "350 gc",
    weight: 0.1,
    rarity: "Rare",
    category: "Potions & Oils",
    text: "A wax-sealed parchment tube bearing one Circle 3 or Circle 4 spell. Castable without a slot; higher-circle scrolls than you can normally cast require a spellcasting ability check (DC 10 + spell circle).",
  }),

  // =========================================================================
  // RELICS, RINGS & WONDROUS ITEMS (20)
  // =========================================================================
  relic({
    name: "Ever-Burning Wick Lantern",
    cost: "300 gc",
    weight: 2,
    rarity: "Uncommon",
    text: "A brass hooded lantern fitted with an enchanted asbestos wick. Sheds bright light 30 feet (dim +30 feet) indefinitely without consuming oil, and never flickers out on the Torch Timer unless manually shuttered or suppressed by Circle 3+ darkness.",
  }),
  relic({
    name: "Cloak of Ash & Moss",
    cost: "350 gc",
    weight: 1,
    rarity: "Uncommon",
    text: "Woven from grey ridge-wool and dried bog-moss. Pull the hood up to gain Advantage on Stealth checks in dim light, ruins, or woods; perception checks to spot you have Disadvantage.",
  }),
  relic({
    name: "Boots of Quiet Stone",
    cost: "320 gc",
    weight: 1,
    rarity: "Uncommon",
    text: "Soft grey calfskin boots with felt-lined soles. Your footsteps make no sound on stone, wood, or gravel, granting Advantage on Stealth checks to move silently.",
  }),
  relic({
    name: "Ring of Warm Hearth",
    subtype: "Ring",
    cost: "400 gc",
    weight: 0.1,
    rarity: "Uncommon",
    text: "A hammered copper band warm to the touch. You gain **+1 to Defense and all saving throws**, and never suffer Fatigue from mundane cold weather.",
  }),
  relic({
    name: "Amulet of the Salt-Ward",
    cost: "380 gc",
    weight: 0.2,
    rarity: "Uncommon",
    text: "A vial of white sea-salt set in silver wire. You are immune to disease, have Advantage on saves against poison, and cannot have your maximum Health reduced by Undead.",
  }),
  relic({
    name: "Compass of True Stone",
    cost: "250 gc",
    weight: 0.5,
    rarity: "Uncommon",
    text: "A dwarven brass needle floating in oil. Underground it always points toward the nearest way back to the surface, and shivers faintly within 30 feet of concealed stone doors.",
  }),
  relic({
    name: "Satchel of Endless Rations",
    cost: "280 gc",
    weight: 3,
    rarity: "Uncommon",
    text: "A patched oilcloth haversack. Each dawn it holds 4 plain but wholesome loaves of dark bread, dried apples, and hard cheese — stale by next morning if uneaten.",
  }),
  relic({
    name: "Chalk of the Unbroken Door",
    cost: "180 gc",
    weight: 0.2,
    rarity: "Uncommon",
    text: "A stick of pale grave-chalk with 5 uses. Tracing a doorway (1 action) seals it magically as if barred by solid iron (Strength DC 20 to force) for 8 hours — buying time for a Safe Rest.",
  }),
  relic({
    name: "Lantern of Revealed Lies",
    cost: "750 gc",
    weight: 2,
    rarity: "Rare",
    text: "Burns normal oil (4 hours per flask), shedding greenish light 30 feet. Invisible creatures, secret ink, and shapechangers caught in its bright light cast unmistakable warped shadows.",
  }),
  relic({
    name: "Goggles of Deep-Sight",
    cost: "450 gc",
    weight: 0.5,
    rarity: "Uncommon",
    text: "Smoked-quartz lenses riveted into leather straps. While worn, you gain **Deep-Sight 60 ft** (or extend existing Deep-Sight to 90 ft) and Advantage on sight checks through smoke or fog.",
  }),
  relic({
    name: "Gauntlets of Pit-Iron Strength",
    cost: "900 gc",
    weight: 2,
    rarity: "Rare",
    text: "Heavy articulated forge-gauntlets. While wearing them, your **Strength score becomes 19** (if it is not already higher), and your carry limit increases accordingly.",
  }),
  relic({
    name: "Bell of Quiet Graves",
    cost: "650 gc",
    weight: 1,
    rarity: "Rare",
    text: "A hand-cast silver funerary bell. Ring it as an action (once per safe rest): every Undead within 30 feet makes a Wisdom save (DC 15) or is Stunned for 1 round and takes 3d8 radiant damage.",
  }),
  relic({
    name: "Ring of the Second Breath",
    subtype: "Ring",
    cost: "950 gc",
    weight: 0.1,
    rarity: "Rare",
    text: "A tarnished silver band engraved with twin lungs. Once per safe rest, when you drop to 0 Health, the ring flashes warm and snaps you back to **1d10 + your level Health** instead (no Dread gained).",
  }),
  relic({
    name: "Mantle of the Watch-Captain",
    cost: "1,300 gc",
    weight: 2,
    rarity: "Rare",
    text: "A heavy woollen cloak pinned with a bronze beacon clasp. Allies within 15 feet of you gain **+1 to saving throws** and Advantage on saves against gaining Dread.",
  }),
  relic({
    name: "Grimoire of Ash & Names",
    cost: "1,500 gc",
    weight: 3,
    rarity: "Rare",
    text: "A scorched leather spellbook clasped in cold iron. A Wizard or Necromancer attuned to it gains **+1 to spell save DC** and may recover one expended spell slot of Circle 3 or lower during a Short Rest (once per safe rest).",
  }),
  relic({
    name: "Rope of Climbing & Iron",
    cost: "420 gc",
    weight: 3,
    rarity: "Uncommon",
    text: "50 feet of braided silver-hemp. On command it snakes upward, ties itself securely to beams or crags, holds up to 2,000 pounds, and unties itself at a whistle.",
  }),
  relic({
    name: "Hourglass of Borrowed Time",
    cost: "2,200 gc",
    weight: 1,
    rarity: "Very Rare",
    text: "A pocket-sized obsidian glass filled with white bone-dust. Flip it as a Bonus Action (once per safe rest): you immediately take **one extra Action** this turn, and all non-magical torches within 30 feet pause their burn for 10 minutes.",
  }),
  relic({
    name: "Crown of the Pale Warden",
    cost: "3,800 gc",
    weight: 2,
    rarity: "Very Rare",
    text: "A circlet of hammered iron and pale amber. Grants immunity to Dread from mundane darkness, **+2 to Wisdom saves**, and once per safe rest you may cast *Sunbeam* (Circle 6) from the brow-stone.",
  }),
  relic({
    name: "Coin of the Drowned Ferryman (Cursed)",
    cost: "—",
    weight: 0.1,
    rarity: "Uncommon",
    category: "Cursed Relics",
    text: "A cold silver obol that always finds its way back to your purse. Once per day, flip it to turn a failed saving throw into a success. **Curse:** Each time you use it, a spectral bell tolls and the GM adds a **Drowned One** or **Tower Shade** to the next wandering encounter check.",
  }),
  relic({
    name: "Lantern of Blue Hunger (Cursed)",
    cost: "—",
    weight: 2,
    rarity: "Rare",
    category: "Cursed Relics",
    text: "A wight's iron lantern that burns bright blue without oil (40 feet bright light) and reveals invisible spirits. **Curse:** While lit, all living creatures inside its glow suffer -1 on healing received, and after an hour of exposure every mortal in its light gains 1 Dread.",
  }),
];

export const GM_GUIDE = {
  name: "Descending Darkness Game Master's Guide",
  displayName: "Descending Darkness Game Master's Guide",
  category: "Descending Darkness",
  ruleset: RULESET,
  author: AUTHOR,
  gm: {
    item: MAGIC_ITEMS,
    battle: TUTORIAL_BATTLES,
    image: [handout("Map of the Western Reach (Annweryn)", "map-western-reach", "Maps"), ...TUTORIAL_IMAGES],
  },
  thumbnail: path.join(ART, "cover-gm-guide.webp"),
  pictures: {
    ...TUTORIAL_PICTURES,
    "images/cover-gm-guide.webp": path.join(ART, "cover-gm-guide.webp"),
    "images/map-western-reach.webp": path.join(ART, "map-western-reach.webp"),
    "images/rules-dread.webp": path.join(ART, "rules-dread.webp"),
    "images/rules-light.webp": path.join(ART, "rules-light.webp"),
    "images/rules-fighting.webp": path.join(ART, "rules-fighting.webp"),
    "images/rules-dying.webp": path.join(ART, "rules-dying.webp"),
    "images/rules-resting.webp": path.join(ART, "rules-resting.webp"),
  },
  reference: [
    {
      name: "The World of Annweryn",
      sections: [
        {
          name: "Setting Gazetteer",
          pages: [
            {
              name: "The Western Reach of Annweryn",
              keywords: "setting gazetteer map annweryn western reach sella haven auneth ford three hearths varn anvil barrowfields toll peaks rusk wood lampless abbey widow rocks",
              blocks: pictured(
                `*"No trumpet announced the Long Dusk. First the ridge beacons above the Barrowfields went unlit for a winter, then the cloister lamps of Lampless Abbey went dark, and at last the graves below Auneth's Ford stopped keeping what we put inside them." — Charter-Ledger of Sella's Haven*

Two hundred years ago, the **Old Kingdom of Annweryn** fractured — not beneath a single conquering banner, but through a slow, grinding century of black winters, broken treaties, and pale lights drifting down from the mist-wrapped hills. Today, **The Western Reach** clings to civilization along one broad river, a handful of walled crossings, and mud tracks that nobody walks willingly after dark.

### Landmarks of the Western Reach (Map Gazetteer)
- **Sella's Haven:** A cliff-top fortified castle-port guarding the mouth of the river above the sea-fog. Here **Sella's** ferry-shrines rescue shipwrecked sailors and quietly spirit debtors and fugitives onto night barges, while the harbour watch and **Orven's** treaty-clerks try to keep order. The best Tier 1-2 market for ships, charts, rumours, and illicit trade.
- **The Widow Rocks:** Jagged sea-stacks and treacherous reefs outside Sella's Haven where generations of grain-cogs have torn their hulls open. At low tide, fishermen swear **Drowned Ones** sit motionless on the wet slate watching the harbour beacons.
- **Auneth's Ford:** The central stone-bridged river town where the high roads meet. **Auneth's** grand ford-temple keeps the burial ledgers of the Reach and rings its iron funeral bell whenever mist rises off the shallows — the ideal anchor town for **Session One: The Man at the Fire**.
- **Three Hearths:** A stout coaching village and crossroads sanctuary south of the river, famous for its triple-chimney hospice of **Hessa of the Banked Fire**. Travellers from every road stop here to dry their boots, trade gossip, and invoke shelter until dawn.
- **Varn's Anvil:** A soot-stained iron-foundry and deep-mine town wedged into the eastern mountain gorge below **The Toll Peaks**. Dwarves, Humans, and Ashborn hammer honest steel stamped with **Varn's** mark while fending off Murkling raids and choke-damp from the lower shafts. Best market for silvering, masterwork steel, black powder, and Engineering gear.
- **The Barrowfields:** Wide, wind-scoured northern moors dotted with Old Kingdom hill-tombs, leaning standing stones, and abandoned beacon watchtowers — including the nearby hamlet of **Hollowmere** and **The Empty Watchtower** on its western ridge. Rich with Tier 1-2 delves and restless oath-bound dead.
- **The Toll Peaks:** The jagged northern mountain wall where the Reach's river is born in icy gorges. Only dwarven ore-wagons, rangers, and desperate prospectors climb its high passes — home to **Ash-Drakes**, **Pale Giants**, and the frost-choked approaches to the **Spire of Oaths** (Tier 3 Wardens, Levels 9-12).
- **Rusk's Wood:** A vast, ancient canopy of black oak and pine swallowing the south-east Reach. Every hamlet along its treeline keeps an ancestral bargain witnessed by **Rusk at the Boundary** — a calf left for the winter wolves, or an untouched acre of timber — and breaking that pact brings Briar Stalkers, Hollow-Stags, and worse out of the mist.
- **Lamless Abbey:** A shattered stone monastery rising from a silent clearing deep inside Rusk's Wood. Once the grandest scriptorium of **Iven of the Covered Lamp**, its bells fell silent a hundred years ago; its flooded undercrofts still hold pre-division grimoires, stolen noble treaties, and whatever extinguished its vigil-lamps.`,
                ["images/map-western-reach.webp", "images/cover-gm-guide.webp"],
                ["The Western Reach — Annweryn", "Game Master's Guide"],
              ),
            },
            {
              name: "Gods, Temples & Factions",
              keywords: "gods factions temples annweryn hessa orven auneth varn sella rusk iven lampbearers hollow star",
              text: `In **Annweryn**, faith is practical, local, and entangled with law, trade, and survival. Every temple is also an institution with records, debts, and competing claims:

### The Seven Temples in Play
- **Hospices of Hessa (Banked Fire):** Offer warm broth and iron-clad sanctuary until sunrise — even to wanted criminals. Expect priests to shelter a fugitive all night and calmly hand over damning testimony at first light.
- **Treaty-Vaults of Orven (Last Word):** Stone archives holding copies of noble treaties, guild charters, and blood-oaths. Stealing or forging a temple copy can topple a lord without drawing a sword.
- **Ford-Priests of Auneth (Below the Ford):** Tend graveyards, speak the one remembered story over each burial, and hunt the dead who refuse to forget home. Bitter enemies of necromancers and desperate families who summon ancestors.
- **Anvil-Judges of Varn (At the Anvil):** Inspect ironworks, mines, and siege-craft. When a blade shatters or a mine shaft collapses, Varn's priests summon the apprentices before the masters — making them allies to common crafters and thorns to corrupt guildmasters.
- **Ferry-Shrines of Sella (Far Bank):** Small lantern-posts at river crossings and docks. They rescue the drowning without question and smuggle debtors, runaway spouses, and political fugitives — so watch captains raid them regularly.
- **Boundary-Keepers of Rusk (At the Boundary):** Walk the stone markers between ploughland and dark timber, renewing old village tributes to wolves, fey, and wild woods. Called in whenever a growing town wants to break its grandfather's bargain.
- **Scriptoria of Iven (Covered Lamp):** Locked libraries copying forbidden pre-division texts by hand. Divided between *Keepers* (burn dangerous lore) and *Lamplighters* (hiding a cure makes you guilty of the next death).

### Secular & Shadow Factions
- **The Lampbearers:** Road-wardens, rangers, and beacon-keepers maintaining the watchtowers along Annweryn's mud roads.
- **The Iron Guild (Varn's Anvil & Sella's Haven):** Dwarven and human smiths and charter-holders controlling silver coinage, mining rights, and ironworks.
- **The Cult of the Hollow Star:** Secret cells who welcome the Darkness, snuffing beacons and teaching the dead how to find their doors again.
- **The Pale Court:** Immortal barrow-lords, fallen wardens, and ancient fey claiming every league past the boundary stones.`,
            },
            {
              name: "Session One: The Man at the Fire",
              keywords: "session one opening adventure hook man at the fire hessa auneth orven",
              blocks: pictured(
                `The best way to introduce **Annweryn** and its gods is not an exposition dump — it is a single cold night where the Darkness knocks on an ordinary door.

### The Situation
Three winters ago, **Tomas Millwright** was found drowned below the stone bridge at **Auneth's Ford** and buried properly by **Auneth's** priest. Tonight, in freezing sleet, he knocked on his widow **Maren's** door. He knew where she hid the spare key under the rain-barrel. He told her a private joke nobody else alive knew. Before Maren could bolt the latch, their ten-year-old son **Bram** let his father inside, sat him by the hearth, and put warm bread in his hands.

Tomas sits shivering by the banked coals, mud drying on his boots, insisting he only wants to sit with his family until morning. He is unmistakably **dead** — no heartbeat, river-silt under his fingernails, pale as tallow — yet calm, polite, and heartbreakingly himself.

### Three Priests Arrive Before Midnight
Word spreads through the muddy lanes within the hour. Three priests step onto Maren's porch, each carrying genuine sacred authority and refusing to back down:

- **Sister Kelda (Hessa of the Banked Fire):** *"The boy gave him bread and a seat at the hearth. By Hessa's law, he has shelter until sunrise. Cross that threshold with drawn steel and you break the oldest peace in Annweryn."*
- **Brother Dain (Auneth Below the Ford):** *"Every hour he sits by a warm fire, he remembers more — and the Darkness behind him learns this road. Let me ring the ford-bell and lead him back to the water before dawn, or more than Tomas will knock next winter."*
- **Warden-Clerk Halvor (Orven of the Last Word):** *"Tomas did not slip off that weir. Someone owes a blood-debt, and Orven's ledger is open. Before anyone lays him in the ground, I want to know whether he remembers whose hands held him under."*

### Giving Each Player a Stake
Before play begins, tie each adventurer to one piece of the night:
- A **Paladin or Cleric** owes loyalty to Hessa's shelter, Orven's justice, or Auneth's ford — or feels the pull of two at once.
- A **Craftsman or Fighter (Varn)** knows Tomas's drowned mill-wheel broke from a sabotaged iron pin bearing a local smith's mark.
- A **Thief, Scout, or Ranger (Sella/Rusk)** spotted muddy river-tracks leading not just to Maren's door, but to two other cottages along the creek — and saw a cloaked watchman watching from the alder trees.
- A **Wizard, Bard, or Scholar (Iven)** recognizes the pale salt-frost on Tomas's cuffs as a sign of a **Hollow Star** summons — or a broken oath keeping him tethered.

### The Clock Until Sunrise (6 Hours / 6 Torch Turns)
Track the hours to dawn. The party must investigate the truth of Tomas's murder, guard the cottage from the real killer (or a **Drowned One** / **Hollow Star Cultist** sent to silence him), and decide before sunrise what they owe **the man at the fire**:
- **If the killer is exposed before dawn:** Tomas smiles, tells Bram to mind his mother, and walks willingly with Brother Dain back to the ford — leaving the party with 100 XP each, a favour from all three temples, and a direct hook toward **The Empty Watchtower** (where the beacon went dark the very same night).
- **If violence breaks Hessa's peace inside the cottage:** Maren and Bram are traumatized, Tomas turns violent (use **Lantern Wight** or **Hollow Man** stats), and everyone who shed blood by the hearth takes **1 Dread** and earns Sister Kelda's cold silence.
- **If Tomas stays past sunrise unresolved:** Hessa's protection lifts at first light, Tomas forgets his name as the Darkness claims him hollow, and three more graves at the churchyard open the following night.`,
                "images/rules-dread.webp",
                "The Man at the Fire",
              ),
            },
          ],
        },
      ],
    },
    {
      name: "Running the Dark",
      sections: [
        {
          name: "Exploration & Time",
          pages: [
            {
              name: "Exploration Turns & the Torch Timer",
              keywords: "exploration turn torch timer wandering monsters light",
              blocks: pictured(
                `*"Never let a delve feel safe. When the party pauses to argue over a locked chest, let them hear the pitch crackle lower on their last pine torch." — Notes for a Watch-Master*

A gritty dungeon lives or dies by **time pressure**. Strip away the ticking clock, and players pry up every flagstone in complete safety and camp after every skirmish. In *Descending Darkness*, **light is the heartbeat of dread**: every minute spent picking a lock, binding a bleeding flank, or rifling a barrow niche burns oil you cannot easily replace below ground.

### The 10-Minute Exploration Turn
1. **Party Declares Action:** Move up to 120 ft carefully while mapping and testing stonework, search a single chamber, pick a stubborn lock, disarm a trap, tend wounds, or parley across a shadowed hall.
2. **Tick Light:** 1 pine torch lasts **6 turns (1 hour)**; 1 hooded lantern burns **24 turns (4 hours)** per flask of oil.
3. **Check for Wandering Threats (Every 2 Turns, or after loud noise):** Roll **1d6**. On a **1**, a wandering threat arrives from the dark; on a **2**, ominous signs — scraping claws, guttering draughts, wet river-smell, distant laughter — warn the party something is hunting nearby.

### Tracking Lit Torches in Maelstrom VTT
Maelstrom tracks every lit flame automatically — there is no global table clock to switch on. Whenever a character lights a torch, lantern, or candle (by clicking **Light a torch** in **Inventory → Supplies**, dragging a **Torch** / **Lantern** effect onto their token, or choosing a light from the **Token HUD**), Maelstrom consumes the torch (or oil flask) from their pack and starts an independent burn timer for **that character's light** in the top status bar (**60 minutes** for a torch, **4 hours** for a lantern; pausing automatically when you pause the table). If another character lights a second torch forty minutes later, Maelstrom tracks both flames side-by-side — click the top-bar torch pill to see every lit flame, **Relight** (consuming a fresh torch or oil flask), or **Snuff** any light. Below ten minutes remaining, the ember-bar flickers amber and warns the table; at **0:00**, that light sputters out in chat and extinguishes automatically on the map. When no lights are burning, the timer disappears cleanly. (You can adjust burn length or turn it off anytime under **Settings → Bookkeeping**.)

### Wandering Threats in the Dark (d12)
| d12 | Tier 1 (Delvers, Lv 1-4) | Tier 2 (Veterans, Lv 5-8) | Tier 3 (Wardens, Lv 9-12) |
|---|---|---|---|
| 1-2 | 1d4+1 Barrow Rats or Ash Wolves | 1d4 Ghouls + 1 Ghast | 2 Tomb Stalkers |
| 3-4 | 1d6 Murklings scouting | 2 Murk Brutes + 1 Firecaller | 1 Pale Giant + 2 Dire Ash Wolves |
| 5-6 | 2d4 Hollow Men or Bone Sentinels | 1 Lantern Wight + 3 Bone Sentinels | 1 Barrow Knight + 2 Wraiths |
| 7-8 | 1 Pale Spider or 2 Gloomcrawlers | 1 Crypt Ooze or 2 Gargoyles | 1 Bone Colossus |
| 9-10 | 1d4+1 Road Bandits / Cultists | 1 Hollow Star Priest + 4 Zealots | 1 Void Stalker or Shadow Fiend |
| 11 | 1 Grave Hound | 1 Mire Witch or 1 Flesh-Hulk | 1 Ash-Drake |
| 12 | Distant omen (no fight; +1 Dread save DC 12) | Rival delving party (roll Reaction) | Herald of the Pale Court (roll Reaction) |`,
                "images/rules-light.webp",
                "Light is the clock",
              ),
            },
            {
              name: "Reaction & Morale",
              keywords: "reaction morale 2d6 surrender flee negotiate",
              text: `*"Only a dead man fights until his bones snap. Everything else in Annweryn is hungry, frightened, greedy, or trying to see tomorrow." — Veteran Lampbearer's Counsel*

In a grounded, gritty campaign, not every monster lunges straight at the torches, and almost no living creature fights mindlessly to zero Health. Use **Reaction** and **Morale** rolls so every ruin feels inhabited by desperate, cunning beings with reasons of their own — giving clever players room to bribe, intimidate, outmanoeuvre, or turn rival factions against one another.

### Monster Reaction Roll (2d6)
When the party encounters creatures whose intent is uncertain, roll **2d6** (apply the speaker's Charisma modifier, or -2 if naked steel is raised and torches thrust into their faces):

| 2d6 | Initial Reaction |
|---|---|
| 2 | **Immediate Attack** — ravenous, cornered, or consumed by blood-feud |
| 3-5 | **Hostile / Suspicious** — snarls warnings, demands toll or tribute, strikes if provoked |
| 6-8 | **Uncertain / Wary** — holds ground in the shadows, weighing the party; open to parley, food, or silver |
| 9-11 | **Cautious / Indifferent** — willing to barter rumours, dry passage, or warnings of worse things deeper in |
| 12 | **Helpful / Friendly** — offers genuine shelter, a safe shortcut, or desperate alliance |

### Morale Checks (2d6)
Roll **2d6** against a creature's Morale score (typically **7** for desperate bandits or Murklings, **8** for wild beasts and town watch, **9** for hardened veterans, **10** for cult zealots, **12 / Never Breaks** for mindless undead or iron constructs) whenever:
1. The **first ally falls** screaming in the fight.
2. The group loses **half its starting numbers** (or a lone predator drops below half Health).
3. Their **captain or spellcaster drops** or bolts into the dark.

If the 2d6 roll **exceeds** the Morale score, their nerve breaks: they throw down rusted blades, scatter down side-tunnels, or beg mercy under Hessa's name. Always award **full XP** for routed, outwitted, or parleyed foes!`,
            },
          ],
        },
        {
          name: "Gritty Consequence Tables",
          pages: [
            {
              name: "Dread Breaking Table (d12)",
              keywords: "dread breaking table panic phobia",
              text: `When a character hits **6 Dread**, roll **1d12** (or let the player choose a fitting collapse). The acute break lasts **1d4 rounds** (unless ended early by *Banish Fear* or an ally spending an action with DC 14 Persuasion), and the lasting scar stays until cured by a full week in town or Circle 3+ healing. Afterward, Dread resets to **3**.

| d12 | Acute Collapse (1d4 rounds) | Lasting Mark |
|---|---|---|
| 1 | **Drop the Light:** You drop whatever you hold in one hand and stumble 10 ft back. | *Afraid of the Dark:* +1 Dread if ever left without bright light. |
| 2 | **Bolt:** You must Dash away from the threat by the safest route. | *Jumpy:* -2 on Initiative until next week in town. |
| 3 | **Frozen Terror:** Incapacitated; you stare wide-eyed and cannot move. | *Cold Sweats:* Disadvantage on saves against Fear. |
| 4 | **Blind Fury:** You attack the nearest creature — friend or foe — recklessly. | *Hair-Trigger:* Must pass DC 12 Wisdom save not to strike first when startled. |
| 5 | **Shaking Hands:** You have Disadvantage on all attacks and Dexterity checks. | *Tremor:* -1 on Sleight of Hand and ranged attacks until recuperated. |
| 6 | **Tunnel Vision:** You focus solely on one foe and grant Advantage to all others. | *Paranoid:* Cannot benefit from Help unless the ally is in front of you. |
| 7 | **Babbling:** You shout warnings or prayers aloud, giving away stealth and drawing wandering threats. | *Haunted Sleep:* First Safe Rest after a delve fails to reduce Dread. |
| 8 | **Collapse:** You fall Prone and curl around your knees; speed becomes 0. | *Weary Bones:* Maximum Recovery Dice reduced by 1 until recuperated. |
| 9 | **False Shadows:** You swing or cast at an imagined monster in an empty square. | *Side-Glance:* -2 Passive Perception in dim light. |
| 10 | **Clutch an Ally:** You grab the nearest ally (halving both speeds) refusing to let go. | *Clinging:* Disadvantage on checks when more than 30 ft from an ally. |
| 11 | **Hollow Calm:** You stop dodging (-3 Defense) and accept whatever comes. | *Numb:* Cannot gain Advantage from Bardic Inspiration until rested in town. |
| 12 | **Grim Defiance:** Against all odds, fear turns to cold iron! Gain Advantage on your next attack or save — but gain a stark streak of white hair. | *Marked by the Pale:* Strangers are uneasy around you (-1 Persuasion, +1 Intimidation). |`,
            },
            {
              name: "Lingering Scars & Injuries (d12)",
              keywords: "lingering injury scar wound 0 health critical",
              blocks: pictured(
                `Optional gritty rule: whenever a character drops to **0 Health** and survives (or suffers a devastating critical hit), roll **1d12**:

| d12 | Injury | Mechanical Effect & Healing |
|---|---|---|
| 1-3 | **Clean Scar** | Jagged mark across cheek, knuckle, or brow. No penalty — adds character (+1 Intimidation). |
| 4-5 | **Bruised Ribs** | Disadvantage on Athletics and Concentration saves until 1 Safe Rest or *Mend Wounds*. |
| 6-7 | **Split Brow** | Blood in your eyes: -2 to Perception and ranged attacks until bandaged (1 short rest). |
| 8 | **Sprained Ankle** | Speed reduced by 10 feet until 2 Safe Rests or *Restore*. |
| 9 | **Cracked Weapon-Hand** | -2 on weapon attacks and crafting checks until tended by a chirurgeon (3 days) or *Restore*. |
| 10 | **Festering Gash** | Lose 1 maximum Health per day until cured with *Restore*, *Healer's Satchel* (DC 15 Medicine), or *Antitoxin*. |
| 11 | **Shattered Shield-Arm** | Cannot wield a shield or two-handed weapon until healed by *Greater Heal* or 2 weeks' recuperation. |
| 12 | **Ruined Eye or Missing Finger** | Permanent mark (-2 Perception or -1 Sleight of Hand) unless restored by Circle 5+ magic; grants permanent +1 to saves against Dread ("I've survived worse"). |`,
                "images/rules-dying.webp",
                "Survival leaves marks",
              ),
            },
            {
              name: "Carousing Mishaps (d12)",
              keywords: "carousing downtime tavern rumour xp",
              text: `When characters carouse in a watch-town (spending **25 × level gc** to clear all Dread and earn **half the gold spent in bonus XP**), roll **1d12**:

| d12 | The Morning After |
|---|---|
| 1 | **Brawled with the Watch:** Pay a 20 gc fine or spend 3 days in the stocks. |
| 2 | **Pocket Picked:** Lose 2d10 extra gc — or track down the thief for a side hook. |
| 3 | **Boasted Too Loud:** A rival bandit band now knows what ruin you plan to delve next. |
| 4 | **Bad Debt:** You signed a tavern chit for a stranger who vanished; owe 30 gc to the Iron Guild. |
| 5-6 | **Solid Rumour:** Learn a genuine secret about a nearby barrow, monster weakness, or hidden stash. |
| 7-8 | **New Ally:** A grateful smith, guard, or herbalist owes you one favour (10% discount or free lodging). |
| 9-10 | **Tall Tale:** Your exploits spread; +2 on Persuasion and Intimidation in this town for a month. |
| 11 | **Gambling Windfall:** Win back half the gold you spent and a tarnished silver ring. |
| 12 | **Secret Map:** An old drunk presses a stained scrap of vellum into your palm before disappearing. |`,
            },
          ],
        },
        {
          name: "Traps, Diseases, Poisons & Curses",
          pages: [
            {
              name: "16 Dungeon Traps & Hazards",
              keywords: "traps hazards dungeon mechanical magic",
              text: `Always telegraph traps with subtle clues (scraped flagstones, dried blood, smell of pitch, tiny dart holes). Clever players who prod, wedge, or bypass a trap with tools need no roll.

1. **Counterweight Pit (CR 1):** Spot DC 12, Disarm DC 12. Drops 20 ft (2d6 bludgeoning) onto rusted iron spikes (+1d6 piercing).
2. **Tripwire Scythe (CR 1):** Spot DC 13, Disarm DC 12. Dexterity save DC 13 or 2d8 slashing damage.
3. **Poisoned Needle Lock (CR 1):** Spot DC 14, Disarm DC 14. 1 piercing + Constitution save DC 12 or 2d6 poison and Poisoned 1 hour.
4. **Falling Portcullis (CR 2):** Spot DC 12, Disarm DC 14. Splits the party! Dexterity save DC 13 or 3d6 piercing and pinned (Strength DC 16 to lift).
5. **Swinging Log / Masonry Deadfall (CR 2):** Spot DC 12. Dexterity save DC 13 or 3d8 bludgeoning and knocked Prone; noise triggers a Wandering Threat check!
6. **Pitch-Drench & Flint Spark (CR 2):** Spot DC 13, Disarm DC 13. Coats a 10-ft square in burning oil: Dexterity save DC 13 or 3d6 fire (half on success) and burns 2 rounds.
7. **Slick Algal Steps (CR 1):** Spot DC 10. Moving faster than half speed requires Dexterity save DC 12 or slide 20 ft (1d6 bludgeoning) and drop held torch.
8. **Choke-Damp Pocket (CR 2):** Underground mine gas; non-magical flames flare bright blue then **go out instantly** (1 round warning). Constitution save DC 13 each round inside or 2d6 poison + Fatigue.
9. **Rotting Floorboards over Flooded Cellar (CR 1):** Spot DC 11. Collapses under >200 lbs; plunges victim into freezing black water (torches extinguished, Swim DC 12 in heavy armour).
10. **Cursed Salt-Seal Door (CR 3):** Arcana/Religion DC 14 to read. Breaking the seal unleashes a **Cold Dread** burst (Wisdom save DC 14 or 3d8 psychic + 1 Dread).
11. **Spring-Loaded Bear Jaw (CR 1):** Spot DC 12. Dexterity save DC 13 or 2d6 piercing and speed 0 (Strength DC 13 to pry open).
12. **Flooding Sluice Chamber (CR 4):** Triggered by looting an altar. Doors lock (Thieves' Tools DC 15 or Strength DC 18); room fills in 5 rounds.
13. **Glyph of Shattered Bone (CR 4):** Spot/Arcana DC 15, Disarm DC 15. Explodes in 15-ft radius: Constitution save DC 15 or 5d8 necrotic (half on success).
14. **Whistling Arrow Slits (CR 3):** Pressure plate triggers 4 hidden crossbows (+6 to hit, 1d10+2 piercing each) across a 20-ft hall.
15. **Weeping Mould Spores (CR 3):** Spot DC 13 (pale grey velvet on stone). Disturbing it without fire releases a 15-ft cloud: Constitution save DC 14 or 3d8 poison and Blinded 1 minute.
16. **Soul-Snare Obelisk (CR 6):** Arcane trap in Tier 2-3 tombs. Each round a living creature stands within 20 ft without speaking the password, Wisdom save DC 16 or 4d8 necrotic + 1 Dread (shatter obelisk AC 16, 40 HP to stop).`,
            },
            {
              name: "Diseases, Poisons & Curses",
              keywords: "disease poison venom curse plague affliction",
              text: `### Diseases (Constitution Save at Dawn)
- **Grave-Rot (DC 13):** Caught from Hollow Men or foul tombs. Victim cannot regain Health from Short Rests and loses 1d4 max Health daily until passing 2 consecutive saves or receiving *Restore*.
- **Bog-Lung (DC 12):** Caught in drowned fens. Violent coughing ruins Stealth and inflicts 1 level of Fatigue until 3 days of warm rest or Herbalism cure.
- **Pale Fever (DC 14):** Spread by Barrow Rats and cursed wells. Hallucinations grant +1 Dread each night until cured by *Restore* or *Night-Moss Tea* + DC 14 save.
- **Silver-Blight (DC 15):** Rare curse-plague of Ash-Gate mines. Skin turns brittle and grey (-2 Dexterity, +1 AC); fatal after 7 failed saves unless cleansed by *Break Curse*.

### Poisons & Venoms
- **Gloomcrawler Venom (Injury, DC 11):** 1d8 poison damage and Poisoned for 1 hour.
- **Pale Spider Toxin (Injury, DC 12):** 2d8 poison damage (half on success); if reduced to 0 HP, target is stable but Paralyzed for 1 hour.
- **Nightshade Wine (Ingested, DC 14):** 4d6 poison damage and Unconscious for 1d4 hours (half damage and Poisoned on success).
- **Ghoul-Blood Resin (Injury, DC 14):** 2d6 necrotic + Paralyzed for 1 minute (repeat save at end of each turn).
- **Wight-Ash Powder (Inhaled, DC 15):** 4d8 necrotic damage and 1 Dread (half damage on success).

### Dark Curses
Curses resist mundane medicine and require *Break Curse* or fulfilling a specific grim penance:
- **Curse of the Gutter-Flame:** Every mundane torch or lantern you hold burns twice as fast.
- **Oath-Breaker's Weight:** Your carry limit is halved and spectral iron shackles clank whenever you try to hide.
- **Mark of the Barrow:** Undead within 120 feet sense you automatically and target you before all others.`,
            },
          ],
        },
        {
          name: "Hirelings, Encounters & Treasure",
          pages: [
            {
              name: "Hirelings, Retainers & Torchbearers",
              keywords: "hirelings torchbearers retainers wages loyalty",
              text: `Delving alone or short-handed is suicide. Watch-towns always have desperate souls willing to carry torches, watch the mules, or hold a spear for coin.

| Role | Daily Wage | HP / AC | Notes |
|---|---|---|---|
| **Torchbearer / Porter** | 5 sp / day | 5 HP, AC 10 | Carries 2 torches & pack; Morale 6 (flees if attacked) |
| **Mule-Handler / Drover** | 5 sp / day | 6 HP, AC 10 | Guards camp & pack-mules outside the ruin |
| **Lantern-Guard (Spearman)** | 1 gc / day | 11 HP, AC 13 | Spear (+3, 1d6+1), leather & shield; Morale 8 |
| **Veteran Sell-Sword** | 3 gc / day | 22 HP, AC 15 | Chain shirt, longsword (+4, 1d8+2), crossbow; Morale 9 |
| **Local Guide / Tracker** | 1 gc / day | 9 HP, AC 12 | Knows roads, hazards, and local ruins (+4 Survival) |
| **Apothecary / Chirurgeon** | 2 gc / day | 7 HP, AC 10 | Tends wounds in camp (+5 Medicine, carries healer's satchel) |

**Loyalty:** Treat hirelings decently, feed them, and share a tip on big hauls (+1 Morale). Leave a torchbearer in the dark or use them as trap-bait, and word spreads through town — nobody will hire on with the party again.`,
            },
            {
              name: "Encounter Building (Levels 1-12)",
              keywords: "encounter building cr xp budget balance boss",
              blocks: pictured(
                `Use the **Daily & Encounter XP Budget** per player character as a fast ruler — then adjust for terrain, darkness, and surprise.

| Party Level | Tier | Moderate Fight (XP / PC) | Hard Fight (XP / PC) | Deadly Fight (XP / PC) | Solo Boss CR |
|---|---|---|---|---|---|
| 1 | Delver | 50 | 75 | 100 | CR 1-2 |
| 2 | Delver | 100 | 150 | 200 | CR 2-3 |
| 3 | Delver | 150 | 225 | 400 | CR 3-4 |
| 4 | Delver | 250 | 375 | 500 | CR 4-5 |
| 5 | Veteran | 500 | 750 | 1,100 | CR 5-7 |
| 6 | Veteran | 600 | 900 | 1,400 | CR 6-8 |
| 7 | Veteran | 750 | 1,100 | 1,700 | CR 7-9 |
| 8 | Veteran | 900 | 1,400 | 2,100 | CR 8-10 |
| 9 | Warden | 1,100 | 1,600 | 2,400 | CR 9-11 |
| 10 | Warden | 1,200 | 1,900 | 2,800 | CR 10-12 |
| 11 | Warden | 1,600 | 2,400 | 3,600 | CR 11-13 |
| 12 | Warden | 2,000 | 3,000 | 4,500 | CR 12-14 |

**Gritty Rule of Thumb:** Don't balance every room! Let some dens be terrifyingly lethal so players scout, set ambushes, bribe factions, collapse tunnels, or retreat and come back with silver and fire. **1 XP per 1 gold crown** hauled safely back to a watch-town rewards clever heists as much as bloodshed.`,
                "images/rules-fighting.webp",
                "Fight dirty or die",
              ),
            },
            {
              name: "Treasure & Hoard Tables",
              keywords: "treasure hoard loot gold magic items tier",
              text: `### Tier 1 Hoards — Delvers (Levels 1-4)
Roll **1d6** when the party clears a lair or barrow vault:
1. **Coin Pouch & Supplies:** 3d10 × 5 sp, 2d6 gc, 4 torches, 2 flasks lamp oil, 1 Healing Draught.
2. **Soldier's Pay-Chest:** 6d10 gc, 1d4 silver trade bars (15 gc each), 1 Common/Uncommon Potion or Oil.
3. **Lost Apothecary's Pack:** 2d10 gc, Herbalist's Satchel, 1 Antitoxin, 1 Alchemist's Fire, 1 Spell Scroll (Circle 1-2).
4. **Barrow Niche:** 1d100 + 40 gc, ancient silver brooch (35 gc), 1 **Uncommon Magic Weapon or Shield**.
5. **Smuggler's Cache:** 3d20 gc, 2 flasks Bright-Oil, cold-iron dagger, 1 **Uncommon Relic** (e.g., *Boots of Quiet Stone* or *Compass of True Stone*).
6. **Watch-Captain's Vault:** 2d100 + 50 gc, 1 **Uncommon Magic Armour** + 1 Potion (*Elixir of Steadfast Nerve*).

### Tier 2 Hoards — Veterans (Levels 5-8)
1. **Merchant's Strongbox:** 4d100 gc, 2d6 gemstones (50 gc each), 2 Uncommon Potions/Oils.
2. **Dwarven Mine-Chest:** 6d100 gc, 40 lbs refined silver ore (200 gc), 1 **Rare Magic Weapon or Armour**.
3. **Cult Reliquary:** 3d100 gc, silver censer (150 gc), 2 Spell Scrolls (Circle 3-4), 1 **Rare Relic** (or 1 Cursed Relic!).
4. **Fallen Knight's Tomb:** 5d100 gc, 1 **Rare Magic Weapon** + 1 **Uncommon Magic Armour**.

### Tier 3 Hoards — Wardens (Levels 9-12)
1. **King's Tribute Vault:** 2d10 × 100 gc, crown jewels (800 gc), 2 **Rare** items + 1 *Tears of the Watch*.
2. **Pale Citadel Treasury:** 3d10 × 100 gc, 1 **Very Rare Relic, Weapon, or Armour** + 2 Spell Scrolls (Circle 3-4) + 1 Rare Potion.

All **62 Magic Weapons, Armour, Potions, Oils, Relics, and Cursed Items** in this book are ready to drag directly from Maelstrom VTT's **Items** window onto character sheets or party parcels.`,
            },
          ],
        },
      ],
    },
    TUTORIAL_CHAPTER,
    {
      name: "Credits",
      sections: [
        {
          name: "About This Book",
          pages: [
            {
              name: "Credits and License",
              keywords: "license credits author",
              text: `**Descending Darkness Game Master's Guide** is an original work created by **The Kraken** for **Maelstrom VTT**. All setting material, tables, traps, and magic items are original works owned by The Kraken and distributed with Maelstrom VTT.`,
            },
          ],
        },
      ],
    },
  ],
};
