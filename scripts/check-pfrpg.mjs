// @ts-check
// Pathfinder 1E (PFRPG) declarative pack-game, spell-parsing, and ammunition verification.
import assert from "node:assert/strict";
import fs from "node:fs";
import { readCustomGame, deriveCustom, levelUpCustom } from "../shared/packgame/custom.mjs";
import { parseSpell } from "../shared/actions/parse.mjs";
import { spendAmmo } from "../shared/bookkeeping/bookkeeping.mjs";

const raw = JSON.parse(fs.readFileSync("games/srd-pf1/PFRPG.game.json", "utf8"));
const game = readCustomGame(raw);
const lib = { game };

function mkChar(cls, lvl, stats, inv = {}, feats = {}) {
  return deriveCustom({
    name: cls,
    className: cls,
    level: lvl,
    abilities: {
      str: { score: stats.str ?? 10 },
      dex: { score: stats.dex ?? 10 },
      con: { score: stats.con ?? 10 },
      int: { score: stats.int ?? 10 },
      wis: { score: stats.wis ?? 10 },
      cha: { score: stats.cha ?? 10 },
    },
    hp: { total: 10, wounds: 0, nonlethal: 0 },
    ac: { armor: 0, shield: 0, natural: 0, deflection: 0, dodge: 0, size: 0, misc: 0 },
    inventorylist: inv,
    feats,
  }, lib);
}

// 1. Dynamic armor / shield AC, Max Dex, Dodge feat, and non-weapon ammo exclusion
let ftr = mkChar("Fighter", 6, { str: 18, dex: 16, con: 14 }, {
  a1: { name: "Full plate", type: "Armor", subtype: "Heavy Armor", ac: 9, maxstatbonus: 1, carried: 2 },
  s1: { name: "Shield, heavy steel", type: "Shield", subtype: "Shields", ac: 2, carried: 2 },
  w1: { name: "Longsword", type: "Weapon", damage: "1d8", carried: 2 },
  am1: { name: "Arrows (20)", type: "Ammunition", subtype: "Ammunition", count: 2, carried: 1 },
}, { f1: { name: "Dodge" } });

assert.equal(ftr.ac.total, 23, "Full plate (+9) + Heavy shield (+2) + Max Dex (+1) + Dodge (+1) = 23");
assert.deepEqual(Object.values(ftr.attacks).map((a) => a.name), ["Longsword"], "Ammunition excluded from attacks");
assert.deepEqual(Object.values(ftr.attacks)[0].bonuses, [10, 5], "Fighter Lv 6 iterative attacks (+10/+5)");

ftr.inventorylist.a1.carried = 1;
ftr.inventorylist.s1.carried = 1;
ftr = deriveCustom(ftr, lib);
assert.equal(ftr.ac.total, 14, "Unequipping armor + shield drops AC to 10 + 3 Dex + 1 Dodge = 14");

// 2. Level-up formula (1d{hitDie}, CON mod, favored class HP, BAB, saves, XP track, Lv 20 cap)
const formulas = [];
const lu = levelUpCustom(ftr, lib, (formula) => { formulas.push(formula); return 6; });
assert.deepEqual(formulas, ["1d10"], "Fighter level-up rolls 1d10");
assert.equal(lu.data.level, 7);
assert.equal(lu.data.hp.total, 19, "10 + 6 rolled + 2 CON + 1 favored class = 19");
assert.equal(lu.data.bab, 7);
assert.equal(lu.data.expnext, 51000);

const ftr20 = mkChar("Fighter", 20, { str: 20, con: 14 });
assert.equal(ftr20.expnext, 0, "Level 20 cap sets expnext to 0");
assert.equal(ftr20.bab, 20);

// 3. Spell slots per day across full, domain, and half casters
const wiz1 = mkChar("Wizard", 1, { int: 18 });
assert.equal(wiz1.spellcasting.dc, 14);
assert.equal(wiz1.spellcasting.perday[0], 2);
const wiz17 = mkChar("Wizard", 17, { int: 22 });
assert.ok(wiz17.spellcasting.perday[8] >= 2, "Wizard 17 unlocks 9th-level spells");

const clr1 = mkChar("Cleric", 1, { wis: 18 });
assert.equal(clr1.spellcasting.perday[0], 3, "Cleric 1 with WIS 18 gets 1 base + 1 domain + 1 bonus = 3");

const rng3 = mkChar("Ranger", 3, { wis: 14 });
assert.equal(rng3.spellcasting.perday[0], 0, "Ranger Lv 1-3 has 0 spell slots");
const rng4 = mkChar("Ranger", 4, { wis: 14 });
assert.equal(rng4.spellcasting.perday[0], 1, "Ranger Lv 4 with WIS 14 unlocks 1st-level slot");
const rng7Wis13 = mkChar("Ranger", 7, { wis: 13 });
assert.equal(rng7Wis13.spellcasting.perday[1], 0, "Ranger Lv 7 with WIS 13 has 0 2nd-level slots");
const rng8Wis14 = mkChar("Ranger", 8, { wis: 14 });
assert.equal(rng8Wis14.spellcasting.perday[1], 2, "Ranger Lv 8 with WIS 14 has 1 base + 1 bonus 2nd-level slots");

// 4. Ammunition unbundling & expenditure for PF1E Longbow + Arrows (20)
const rngArcher = mkChar("Ranger", 4, { dex: 16 }, {
  w1: { name: "Longbow", type: "Weapon", subtype: "Ranged Weapons", damage: "1d8", range: "100 ft.", carried: 2 },
  am1: { name: "Arrows (20)", type: "Ammunition", subtype: "Ammunition", count: 2, carried: 1 },
});
const shot = spendAmmo(game.bookkeeping, rngArcher, "w1", "Longbow", 1);
assert.equal(shot.ok, true);
assert.equal(shot.tracked, true);
assert.equal(shot.left, 39, "Arrows (20) x2 unbundles to 40 and decrements to 39");

// 5. Generic spell parsing fixes verified on PF1E spells
const clw = parseSpell({
  name: "Cure Light Wounds",
  save: "Will half (harmless); see text",
  description: "<p><i>Cures 1d8 damage + 1/level (max +5).</i></p><p>When laying your hand upon a living creature, you channel positive energy that cures 1d8 points of damage + 1 point per caster level (maximum +5).</p>",
});
assert.equal(clw.heal?.dice, "1d8");
assert.equal(clw.damage.length, 0, "Cure Light Wounds must not emit damage on living allies");

const barkskin = parseSpell({
  name: "Barkskin",
  duration: "10 min./level",
  description: "<p>The effect grants a +2 enhancement bonus to the creature's existing natural armor bonus.</p>",
});
assert.equal(barkskin.effect?.label, "Barkskin; AC: 2");
assert.equal(barkskin.beneficial, true);

// 6. Unchained, ACG, APG & active-book class record lookup (e.g. Rogue (Unchained), Monk (Unchained), archetypes)
const unchRogue = mkChar("Rogue (Unchained)", 1, { dex: 18 });
assert.equal(unchRogue.saves.ref.base, 2, "Rogue (Unchained) Lv 1 has Good Reflex (+2 base)");
assert.equal(unchRogue.saves.ref.total, 6, "Rogue (Unchained) Lv 1 with DEX 18 has +6 total Reflex");

const unchMonk = mkChar("Monk (Unchained)", 4, { str: 14, dex: 14, con: 14, wis: 14 });
assert.equal(unchMonk.hitDie, 10, "Monk (Unchained) uses d10 Hit Die");
assert.equal(unchMonk.bab, 4, "Monk (Unchained) uses Fast BAB");
assert.equal(unchMonk.saves.fort.base, 4);
assert.equal(unchMonk.saves.ref.base, 4);
assert.equal(unchMonk.saves.will.base, 1, "Monk (Unchained) uses Poor Will save");

const arcanist4 = mkChar("Arcanist", 4, { int: 18 });
assert.equal(arcanist4.spellcasting.perday[1] > 0, true, "Arcanist unlocks 2nd-level spells at Lv 4");
const arcanist3 = mkChar("Arcanist", 3, { int: 18 });
assert.equal(arcanist3.spellcasting.perday[1], 0, "Arcanist does not yet have 2nd-level spells at Lv 3");

const archetypeLib = {
  game,
  records: [
    { type: "class", name: "Fighter - Archer", data: { hitdie: "d10", bab: "Fast", fort: "Good", ref: "Bad", will: "Bad" } },
  ],
};
const archer = deriveCustom({
  name: "Archer",
  className: "Fighter - Archer",
  level: 5,
  abilities: { str: { score: 14 }, dex: { score: 18 }, con: { score: 14 }, int: { score: 10 }, wis: { score: 12 }, cha: { score: 10 } },
  hp: { total: 40, wounds: 0 },
  ac: { armor: 0, shield: 0, natural: 0, deflection: 0, misc: 0 },
}, archetypeLib);
assert.equal(archer.hitDie, 10, "Active-book archetype inherits d10 hitDie");
assert.equal(archer.bab, 5, "Active-book archetype inherits Fast BAB");
assert.equal(archer.saves.fort.base, 4, "Active-book archetype inherits Good Fort save");

console.log("ok pfrpg: declarative AC/MaxDex/Dodge/iteratives, level-up 1d{hitDie}, caster slots, Arrows (20) ammo unbundle, Cure Light Wounds & Barkskin parsing, Unchained/ACG/archetype class lookup");
