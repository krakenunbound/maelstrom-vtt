const crypto = require("crypto");
const path = require("path");
const { pathToFileURL } = require("url");
const { siege, siegeGame } = require("./siege.cjs");
const rulesetHooks = require("./rulesetHooks.cjs");

// The combat tracker, kept by the host, as CoreRPG's CombatManager runs it
// with SiegeCore's rules:
// - order: initiative high to low, then name (sortfuncStandard);
// - next turn skips those who lose their turn (SiegeCore: unconscious
//   enemies, SIEGE_SKIP_UNCONSCIOUS), and after the last comes "[ROUND n]";
// - effect durations count down once a round, when initiative passes the
//   count they were applied on (EffectManager.processEffectExpire);
// - initiative is SIEGE_INIT_DIE (d10) plus the entry's bonus;
// - an NPC gets its listed hit points, else rolls its hit dice (HRNH off);
//   a second "Orc" makes the first "Orc 1" and itself "Orc 2" (NNPC append);
// - damage adds wounds, healing takes them off; healing is capped at 0 from
//   -1..-6 (SIEGE_NEGATIVE_HEAL_CAP), cannot raise the dead, and stabilises
//   the dying; the dying bleed 1 a round at their turn (SIEGE_NEGATIVE_HP_BLEED).
// A character's entry uses its sheet's hit points and AC; an NPC's are the entry's own.

// Critical hits and fumbles (KrakenKrits, built into SiegeCore).
let krits = null;
const kritsReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "siege", "krits.mjs")).href).then((module) => {
  krits = module;
});

// D&D 5E (SRD 5.2.1), when the campaign's ruleset is "D&D 5E": FG's 5E
// ruleset's way: initiative d20 + DEX; an attack is d20 + its bonus against
// AC, a natural 20 a critical hit (the damage dice twice), a natural 1 a miss;
// a save d20 + its modifier against a DC; a creature at 0 hit points dies, a
// character falls Dying (death saves: three successes stable, three failures
// dead; damage left over of at least its maximum kills outright); healing a
// Dying character starts from 0. Effects' ATK and SAVE dice (Bless: 1d4) roll with them.
let r5 = null;
const r5Ready = import(pathToFileURL(path.join(__dirname, "..", "shared", "dnd5e", "rules.mjs")).href).then((module) => {
  r5 = module;
});

// D&D 3.5E (SRD 3.5), when the campaign's ruleset is "D&D 3.5E": FG's 3.5E
// ruleset's way: initiative d20 + its bonus; an attack d20 + bonus against
// AC (a natural 20 hits, a natural 1 misses); a roll in the weapon's threat
// range threatens a critical, confirmed by a second roll that hits: the
// damage rolled as many times as the multiplier; a full attack rolls each
// iterative bonus; saves Fortitude, Reflex and Will against a DC; at 0 hit
// points Disabled, -1 to -9 Dying (each turn 10% to become Stable, else 1
// lost), dead at -10.
let r35 = null;
const r35Ready = import(pathToFileURL(path.join(__dirname, "..", "shared", "dnd35", "rules.mjs")).href).then((module) => {
  r35 = module;
});

// AD&D 2E (shared/adnd2e/rules.mjs), when the campaign's ruleset is "AD&D
// 2E": initiative d10 + modifiers, the lowest first; an attack d20 + its
// modifiers against THAC0 - the target's AC (a natural 20 hits, a 1 misses);
// damage by the target's size (Small or Medium, or Large); a full round's
// attacks: a creature's every attack (claw, claw, bite), a warrior's 3/2 or
// 2/1; saves d20 at or above the number (Paralyzation, Rod, Petrification,
// Breath, Spell); a creature dies at 0, a character at 0 to -9 is dying (a
// point lost each round until the wounds are bound), dead at -10.
// Spells and powers read from their words (shared/actions/parse.mjs) and the
// effects' catalogue (shared/actions/effects.mjs): areas, who a spell lands on,
// how many, and actions for a spell its book gave none.
let spellParse = null;
let effectsLib = null;
let registry = null;
const actionsReady = Promise.all([
  import(pathToFileURL(path.join(__dirname, "..", "shared", "rulesets", "registry.mjs")).href).then((module) => (registry = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "actions", "parse.mjs")).href).then((module) => (spellParse = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "actions", "effects.mjs")).href).then((module) => (effectsLib = module)),
]);
let r2e = null;
const r2eReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "adnd2e", "rules.mjs")).href).then((module) => {
  r2e = module;
});
// 2E criticals and fumbles: the GM's own Krits & Fumbles book's tables, read by shared/adnd2e/krits.mjs.
let k2e = null;
const k2eReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "adnd2e", "krits.mjs")).href).then((module) => {
  k2e = module;
});

// Basic Fantasy (shared/bfrpg/rules.mjs), when the campaign's ruleset is
// "Basic Fantasy": initiative d6 + Dexterity, the highest first; an attack
// d20 + the attack bonus (+ Strength in melee, Dexterity with missiles; a
// monster's by its hit dice) at or above the target's ascending AC (a
// natural 20 hits, a 1 misses); saves d20 at or above the number (a natural
// 1 fails, a 20 saves); a creature or character at 0 hit points is dead;
// clerics turn the undead (2d6 hit dice affected); monsters check morale.
let rbf = null;
const rbfReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "bfrpg", "rules.mjs")).href).then((module) => {
  rbf = module;
});

// Apeira Astra (shared/astra/rules.mjs), when the campaign's ruleset is
// "Apeira Astra": initiative 2d6 + Reflex modifier + Tactics; an attack 2d6 +
// skill + characteristic against 8, its Effect added to the damage; armour
// takes its Protection off every hit. A character is Down at 0 Stamina (out,
// not bleeding) and dead at minus its Grit; a creature dies at 0.
let ra = null;
const raReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "astra", "rules.mjs")).href).then((module) => {
  ra = module;
});
// Traveller (shared/mgt2/rules.mjs), when the campaign's ruleset is
// "Traveller": Apeira Astra's 2d6 tracker (initiative 2d6 + the better of DEX
// and INT DM; an attack 2d6 + skill + DM against 8, its Effect added to the
// damage; armour's protection off every hit, less the weapon's AP). Damage
// comes off Endurance, then Strength, then Dexterity: with Endurance and one
// more at 0 Unconscious, with all three Dead. An animal's Hits: dead at 0.
// Games defined by their books (shared/packgame/rules.mjs), when the campaign's game is one a pack defines.
let rpg = null;
let rpgCustom = null;
let rpgExpr = null;
const rpgReady = Promise.all([
  import(pathToFileURL(path.join(__dirname, "..", "shared", "packgame", "rules.mjs")).href).then((module) => {
    rpg = module;
  }),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "packgame", "custom.mjs")).href).then((module) => {
    rpgCustom = module;
  }),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "packgame", "expr.mjs")).href).then((module) => {
    rpgExpr = module;
  }),
]);
let rm = null;
const rmReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "mgt2", "rules.mjs")).href).then((module) => {
  rm = module;
});
// Cairn (shared/cairn/rules.mjs), when the campaign's ruleset is "Cairn": the
// PCs act first, each saving DEX to act in the first round, then their
// opponents; attacks always hit: the weapon's die (d4 impaired, d12 enhanced,
// the best of several attackers or of two weapons), less Armor, off HP and
// then STR, with a STR save against Critical Damage; HP to exactly 0 is a
// Scar; morale (WIL) at the first casualty and at half; detachments.
let rc = null;
const rcReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "cairn", "rules.mjs")).href).then((module) => {
  rc = module;
});
// Starships (shared/starships/rules.mjs) in the 2d6 games: a ship on the
// tracker is its record's hull and armour; its initiative 2d6 + the pilot's
// task DM + Thrust; its weapons fired by their gunners (ship-attack).
let rs = null;
const rsReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "starships", "rules.mjs")).href).then((module) => {
  rs = module;
});

let geometry = null;
const geometryReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "map", "geometry.mjs")).href).then((module) => {
  geometry = module;
});

const FACTIONS = ["friend", "neutral", "foe", "none"];
// The side a creature faces: friends face foes and foes friends; a neutral's foes are the foes.
const otherSide = (faction) => (faction === "foe" ? "friend" : "foe");

function text(value, fallback) {
  const raw = typeof value === "string" ? value : value == null ? "" : String(value);
  const clean = raw.replace(/[\u0000-\u001f]/g, "").trim();
  return clean || fallback;
}

function num(value, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// A modifier as a formula writes it: +2, -1.
const signedNum = (value) => (value >= 0 ? `+${value}` : `${value}`);

function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(5).toString("hex")}`;
}

function cleanEffect(raw) {
  if (!raw || typeof raw !== "object") return null;
  const label = text(raw.label, "");
  if (!label) return null;
  return {
    id: text(raw.id, "") || newId("e"),
    label: label.slice(0, 200),
    duration: Math.max(0, Math.round(num(raw.duration, 0))),
    init: num(raw.init, 0),
    gmOnly: Boolean(raw.gmOnly),
    // FG's effect targets: an effect aimed at creatures counts only on rolls
    // against them (Hunter's Quarry on the ranger, aimed at the quarry).
    ...(Array.isArray(raw.targets) && raw.targets.length ? { targets: raw.targets.map((id) => text(id, "")).filter(Boolean).slice(0, 20) } : {}),
    // A concentration spell's effect: who holds it (the caster's record) and the spell,
    // so a new concentration spell, a failed save or falling ends it everywhere.
    ...(raw.by && raw.conc ? { by: text(raw.by, "").slice(0, 160), conc: text(raw.conc, "").slice(0, 120) } : {}),
    // Its picture in the Effects list and on the buff bar, and who put it on.
    ...(raw.icon ? { icon: text(raw.icon, "").slice(0, 24) } : {}),
    ...(raw.source ? { source: text(raw.source, "").slice(0, 60) } : {}),
    // Ends when its creature takes damage (Sleep).
    // Ends when its creature takes damage (Sleep), or on a short or a long rest (FG's effect expiry).
    ...(["damage", "short", "long"].includes(raw.ends) ? { ends: raw.ends } : {}),
    // The rounds it started with (a light's warning comes at a tenth), whether
    // it is put out for now (a snuffed torch keeps its time), and whether it
    // has warned that it is nearly out.
    ...(num(raw.total, 0) > 0 ? { total: Math.round(num(raw.total, 0)) } : {}),
    ...(raw.paused ? { paused: true } : {}),
    ...(raw.warned ? { warned: true } : {}),
    // FG's effect state: inactive (kept, counting for nothing), or skipped once (counting from the next turn on).
    ...(raw.inactive ? { inactive: true } : {}),
    ...(raw.skip ? { skip: true } : {}),
    // FG's Apply: gone after the one roll it counts on, the action (an attack and its damage), or a single use.
    ...(["roll", "action", "once"].includes(raw.apply) ? { apply: raw.apply } : {}),
    // FG's duration units: the rounds are kept, the unit shown (a minute is 10 rounds).
    ...(["minute", "hour", "day"].includes(raw.units) ? { units: raw.units } : {}),
  };
}
// An effect's duration in rounds from a number of its units (FG's: minutes, hours, days),
// honoring the active ruleset's round length (6s in 5E/3.5E, 10s in C&C/BFRPG, 60s in AD&D 2E).
const SECONDS_IN = { minute: 60, hour: 3600, day: 86400 };
function inRounds(input, roundSeconds = 6) {
  if (!input || typeof input !== "object" || !SECONDS_IN[input.units] || input.inRounds) return input;
  const secs = Math.max(1, num(roundSeconds, 6));
  const factor = Math.max(1, Math.round(SECONDS_IN[input.units] / secs));
  return { ...input, duration: Math.round(num(input.duration, 0)) * factor, ...(num(input.total, 0) > 0 ? { total: Math.round(num(input.total, 0)) * factor } : {}), inRounds: true };
}
// The effects with an Apply limit that counted on a roll, by creature, until that roll (or action) is done.
const usedNow = new Map();
function markUsed(entry, effect) {
  if (!effect.apply || !entry?.id) return;
  if (!usedNow.has(entry.id)) usedNow.set(entry.id, new Set());
  usedNow.get(entry.id).add(effect.id);
}

// Whether an effect counts on a roll against `against` (an entry, or none).
function effectAppliesTo(effect, against) {
  return !effect.targets?.length || Boolean(against && effect.targets.includes(against.id));
}

// The parts of an effect that are on its creature now: none while it is put
// out (a snuffed torch), and not those after "FAIL:" (what a failed repeated
// save will bring: FG's "Sleep; Incapacitated; SAVEOE: ...; FAIL: inherit; Unconscious").
function livePartsOf(effect) {
  if (effect.paused || effect.inactive || effect.skip) return [];
  const parts = effect.label.split(";");
  const stop = parts.findIndex((part) => /^\s*fail\s*:/i.test(part));
  return stop < 0 ? parts : parts.slice(0, stop);
}

// A creature's conditions from its effects' parts: "Asleep; Unconscious" has Unconscious.
function hasCondition(entry, name) {
  const want = name.toLowerCase();
  return (entry?.effects ?? []).some((effect) => livePartsOf(effect).some((part) => part.trim().toLowerCase() === want));
}

function cleanEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  return {
    id: text(raw.id, "") || newId("ct"),
    recordId: raw.recordId ? text(raw.recordId, "").slice(0, 160) : null,
    tokenId: raw.tokenId ? text(raw.tokenId, "").slice(0, 40) : null,
    name: text(raw.name, "Creature").slice(0, 60),
    faction: FACTIONS.includes(raw.faction) ? raw.faction : "foe",
    init: Math.round(num(raw.init, 0)),
    initresult: Math.round(num(raw.initresult, 0)),
    hp: Math.max(0, Math.round(num(raw.hp, 0))),
    wounds: Math.round(num(raw.wounds, 0)),
    ac: Math.round(num(raw.ac, 10)),
    hidden: Boolean(raw.hidden),
    stabilized: Boolean(raw.stabilized),
    bleedRound: Math.round(num(raw.bleedRound, -1)),
    effects: (Array.isArray(raw.effects) ? raw.effects : []).map(cleanEffect).filter(Boolean).slice(0, 50),
    // An NPC's powers used today (FG's per-day uses on the tracker's copy).
    used: raw.used && typeof raw.used === "object" ? Object.fromEntries(Object.entries(raw.used).slice(0, 60).map(([key, value]) => [String(key).slice(0, 60), Math.max(0, Math.round(num(value, 0)))])) : {},
    // Who this creature has targeted (FG's targets on the tracker).
    targets: (Array.isArray(raw.targets) ? raw.targets : []).map((id) => text(id, "")).filter(Boolean).slice(0, 100),
    // 5E: how its last attack went against each target ("hit", "crit" or "miss"),
    // until damage is rolled (FG's crit state per target, cleared at each attack); death saves for an NPC entry.
    hitOn: raw.hitOn && typeof raw.hitOn === "object" ? Object.fromEntries(Object.entries(raw.hitOn).slice(0, 20).filter(([, value]) => ["hit", "crit", "miss"].includes(value)).map(([key, value]) => [String(key).slice(0, 40), value])) : null,
    // Apeira Astra: the targets its last attack hit and each one's Effect, until damage is rolled.
    effectOn: raw.effectOn && typeof raw.effectOn === "object" ? Object.fromEntries(Object.entries(raw.effectOn).slice(0, 20).filter(([, value]) => Number.isFinite(Number(value))).map(([key, value]) => [String(key).slice(0, 40), Math.round(Number(value))])) : null,
    // Cairn: an NPC's STR lost, its Critical Damage ("dead", "routed"), and a PC's lost first turn (the round).
    strLoss: Math.max(0, Math.round(num(raw.strLoss, 0))),
    critical: ["dead", "routed"].includes(raw.critical) ? raw.critical : "",
    lostTurn: Math.max(0, Math.round(num(raw.lostTurn, 0))),
    // Delay (the tracker row's Delay): out of the order until its Act now; actingNow: the entry it cut in after.
    ...(raw.delayed ? { delayed: true } : {}),
    // FG 5E's React? box: its reaction spent this round (back at the start of its turn).
    ...(raw.reacted ? { reacted: true } : {}),
    // FG 5E's [USED] on an NPC's action (a recharge power: Fire Breath (Recharge 5-6)), by its name.
    ...(Array.isArray(raw.spent) && raw.spent.length ? { spent: [...new Set(raw.spent.map((name) => text(name, "").slice(0, 120)).filter(Boolean))].slice(0, 40) } : {}),
    // 2E: the weapon its initiative was rolled with (FG's inititem), and that a player has rolled this round.
    ...(typeof raw.inititem === "string" && raw.inititem ? { inititem: raw.inititem.slice(0, 60) } : {}),
    ...(raw.initrolled ? { initrolled: true } : {}),
    ...(typeof raw.actingNow === "string" ? { actingNow: raw.actingNow.slice(0, 40) } : {}),
    ...(Number.isFinite(Number(raw.actedRound)) && raw.actedRound !== null && raw.actedRound !== undefined ? { actedRound: Number(raw.actedRound) } : {}),
    // Ironsworn and Starforged: a foe's rank and progress (ticks, 0-40), out of the fight once defeated.
    iron: raw.iron && typeof raw.iron === "object" ? { rank: ["troublesome", "dangerous", "formidable", "extreme", "epic"].includes(raw.iron.rank) ? raw.iron.rank : "dangerous", ticks: Math.min(40, Math.max(0, Math.round(num(raw.iron.ticks, 0)))), defeated: Boolean(raw.iron.defeated) } : null,
    deathsaves: raw.deathsaves && typeof raw.deathsaves === "object" ? { success: Math.min(3, Math.max(0, Math.round(num(raw.deathsaves.success, 0)))), failure: Math.min(3, Math.max(0, Math.round(num(raw.deathsaves.failure, 0)))) } : { success: 0, failure: 0 },
    // Fate: an NPC's stress and consequences, a hit waiting to be absorbed, taken out or conceded (electron/fateCombat.cjs).
    ...(raw.fate ? { fate: require("./fateCombat.cjs").cleanState(raw.fate) } : {}),
  };
}

// 5E: the dice an effect adds to a tag ("Bless; ATK: 1d4; SAVE: 1d4" gives "+1d4").
// A damage effect may name its type after the dice ("DMG: 2d6 radiant").
function effectDice(entry, tag, against) {
  const out = [];
  for (const effect of entry?.effects ?? []) {
    if (!effectAppliesTo(effect, against)) continue;
    for (const part of livePartsOf(effect)) {
      const match = /^\s*([A-Z]+)\s*:\s*([+-]?\d*d\d+)(?:\s+[a-z][a-z ,]*)?\s*$/i.exec(part);
      if (match && match[1].toUpperCase() === tag) {
        out.push(match[2].startsWith("-") ? match[2] : `+${match[2].replace(/^\+/, "")}`);
        markUsed(entry, effect);
      }
    }
  }
  return out.join("");
}

// The number an effect's components add for a tag: "Bless; ATK: 1; AC: -2"
// gives ATK 1, AC -2 (CoreRPG effect components, numeric ones only).
// An effect's parts ("Bless; ADVSAV: wis; SAVE: 1d4"), each trimmed (the saves' ADVSAV and DISSAV tags read them).
function effectParts(label) {
  return String(label ?? "").split(";").map((part) => part.trim()).filter(Boolean);
}
function effectBonus(entry, tag, against) {
  let total = 0;
  for (const effect of entry?.effects ?? []) {
    if (!effectAppliesTo(effect, against)) continue;
    for (const part of livePartsOf(effect)) {
      const match = /^\s*([A-Z]+)\s*:\s*([+-]?\d+)(?:\s+[a-z][a-z ,]*)?\s*$/i.exec(part);
      if (match && match[1].toUpperCase() === tag && Number(match[2])) {
        total += Number(match[2]);
        markUsed(entry, effect);
      }
    }
  }
  return total;
}

const SHORT_TYPE = { melee: "M", ranged: "R" };
const STATS = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const SHORT_STAT = { strength: "STR", dexterity: "DEX", constitution: "CON", intelligence: "INT", wisdom: "WIS", charisma: "CHA" };
const PHYSICAL = new Set(["strength", "dexterity", "constitution"]);

// SiegeCore getSiegeEffect: a save counts SAVE components (a plain one, or one
// naming this attribute) and the attribute's own tag (WIS: 1); a check counts
// ABIL and the attribute's tag.
function siegeEffect(entry, stat, save) {
  let total = 0;
  for (const effect of entry?.effects ?? []) {
    for (const part of livePartsOf(effect)) {
      const match = /^\s*([A-Z]+)\s*:\s*([+-]?\d+)\s*(.*)$/i.exec(part);
      if (!match) continue;
      const tag = match[1].toUpperCase();
      const rest = match[3].trim().toLowerCase();
      const names = rest === "" || rest === stat || rest === SHORT_STAT[stat].toLowerCase();
      if (tag === (save ? "SAVE" : "ABIL") && names) total += Number(match[2]);
      if (tag === SHORT_STAT[stat] && rest === "") total += Number(match[2]);
    }
  }
  return total;
}

// A power's caster level: the character's level (SiegePower.getCasterLevel).
// How many times an action repeats at that level (Magic Missile's missiles):
// repeatbase, then repeatincrement more every repeatevery levels after repeatstart.
function repeats(action, casterLevel) {
  const base = Math.max(1, num(action.repeatbase, 1));
  const every = num(action.repeatevery, 0);
  if (every <= 0) return base;
  const extra = Math.floor(Math.max(0, casterLevel - num(action.repeatstart, 1)) / every) * Math.max(0, num(action.repeatincrement, 0));
  return base + extra;
}

// SiegePower.resolveLevelDice: CL is the caster level (capped by scalecap),
// (CL/2) a level every two; "CLd6", "CLd2+CL", "2d4+(CL/2)".
function levelDice(dice, casterLevel, cap = 0) {
  const text = String(dice ?? "").replace(/\s+/g, "");
  if (!text.includes("CL")) return text;
  const level = cap > 0 ? Math.min(casterLevel, cap) : casterLevel;
  return text.replace(/\(CL\/(\d+)\)/g, (_, every) => String(Math.floor(level / Math.max(1, Number(every))))).replace(/CL/g, String(level));
}

// SiegePowerResolution.rollDuration for a failed effect: "3", "1d4+1",
// "1d4+1 min", "2 turns" (a C&C turn counts as a minute), "1 day". With the
// game's round length set, longer units become rounds; unset (0, SiegeCore's
// default), CoreRPG counts a minute as 10 rounds, an hour 600, a day 14400
// (as FG does: kept so, though a spell's own duration counts 10-second rounds).
function failedRounds(text, roundSeconds, roll = (formula) => require("./dice.cjs").createDice().roll(formula).total) {
  const value = String(text ?? "").trim().toLowerCase();
  if (!value) return 0;
  const units = { rd: "", rnd: "", round: "", min: "minute", minute: "minute", turn: "minute", hr: "hour", hour: "hour", day: "day" };
  const unitWord = (/([a-z]{2,})\s*$/.exec(value)?.[1] ?? "").replace(/s$/, "");
  const dice = value.replace(/[a-z]*\s*$/, "").replace(/\s+/g, "");
  let total = 0;
  for (const [, sign, term] of dice.matchAll(/([+-]?)([^+-]+)/g)) {
    const amount = /^\d*d\d+$/.test(term) ? roll(term) : Number(term) || 0;
    total += sign === "-" ? -amount : amount;
  }
  total = Math.max(0, total);
  const unit = units[unitWord] ?? "";
  const seconds = { minute: 60, hour: 3600, day: 86400 }[unit];
  if (roundSeconds > 0 && seconds) return Math.ceil((total * seconds) / roundSeconds);
  return total * ({ minute: 10, hour: 600, day: 14400 }[unit] ?? 1);
}

// A spell's duration in rounds: "1 round per level", "1 minute per caster
// level", "3 rounds"; minutes are SIEGE_ROUND_SECONDS (10) long rounds apart.
function durationRounds(text, casterLevel, roundSeconds = 10) {
  const value = String(text ?? "").toLowerCase();
  const match = /(\d+)?\s*(round|minute|turn|hour)s?(\s*(?:\/|per)\s*(?:caster\s*)?level)?/.exec(value);
  if (!match) return 0;
  const count = Number(match[1] ?? 1) * (match[3] ? Math.max(1, casterLevel) : 1);
  // A turn is ten minutes in every game that counts them (Basic Fantasy, AD&D, C&C).
  const seconds = { round: roundSeconds, minute: 60, turn: 600, hour: 3600 }[match[2]];
  return Math.max(1, Math.round((count * seconds) / roundSeconds));
}

// Game time passing over a creature's effects: `rounds` off each one with a
// duration (a snuffed light keeps its time), those that run out gone with a
// line in chat, and a light warning once when it is nearly out (a tenth of its
// time, at most 10 minutes). Returns the effects still on. say(line, secret).
function tickEffects(list, rounds, { name, hidden = false, roundSeconds = 6, say = () => undefined, warnAt = (total) => Math.max(1, Math.round(total / 10)) } = {}) {
  if (!(rounds > 0)) return list;
  return list.filter((effect) => {
    if (effect.duration <= 0 || effect.paused) return true;
    effect.duration = Math.max(0, effect.duration - rounds);
    const what = effect.label.split(";")[0].trim();
    const light = /(^|;)\s*LIGHT\s*:/i.test(effect.label);
    if (effect.duration <= 0) {
      say(light ? `${what} burns out: ${name}'s light goes dark.` : `Effect ['${effect.label}'] -> [EXPIRED] on ${name}`, effect.gmOnly || hidden);
      return false;
    }
    if (light && !effect.warned && effect.total && effect.duration <= warnAt(effect.total, roundSeconds)) {
      effect.warned = true;
      const minutes = Math.round((effect.duration * roundSeconds) / 60);
      say(`${what} is nearly out: ${name}'s light has ${minutes >= 1 ? `about ${minutes} minute${minutes === 1 ? "" : "s"}` : `${effect.duration} round${effect.duration === 1 ? "" : "s"}`} left.`, effect.gmOnly || hidden);
    }
    return true;
  });
}

function savedCombat(value) {
  const raw = value && typeof value === "object" ? value : {};
  return {
    // The CK's critical and fumble choices (null: FG's defaults).
    krits: raw.krits && typeof raw.krits === "object" ? raw.krits : null,
    round: Math.max(0, Math.round(num(raw.round, 0))),
    active: raw.active ? text(raw.active, "") : null,
    // Where the turn stood when the active entry left the tracker (its sort
    // key): the next turn goes to whoever followed it, in the same round.
    resume: raw.resume && typeof raw.resume === "object" ? { initresult: Math.round(num(raw.resume.initresult, 0)), name: text(raw.resume.name, ""), id: text(raw.resume.id, "") } : null,
    entries: (Array.isArray(raw.entries) ? raw.entries : []).map(cleanEntry).filter(Boolean).slice(0, 200),
  };
}

// table: the table server's agent handle (records, roll, say, map).
function createCombat({ saved, table, onChange = () => undefined }) {
  const state = savedCombat(saved);
  // The campaign's game's combat hooks (its electron/<id>.cjs hooks.combat, docs/core-ui-design.md 4.7), read on
  // every call (the campaign can change game): `tracker` names the tracker below it plays with; none, the core's (C&C).
  const plays = () => rulesetHooks.forCampaign(table().ruleset?.())?.combat ?? {};
  const tracker = () => plays().tracker ?? "";
  // The d20 family (D&D 5E, Descending Darkness) plays FG 5E's way.
  const five = () => tracker() === "5e";
  // Descending Darkness: no death saves; the dying bleed a Health each turn
  // until an ally steadies them (Wisdom 12) or they reach minus their maximum.
  const bleeds = () => Boolean(plays().bleeds?.(table().ruleset?.()));
  const astraOn = () => tracker() === "astra";
  const mgtOn = () => tracker() === "traveller";
  const cairnOn = () => tracker() === "cairn";
  // Fate Core and Fate Accelerated: conflicts by shifts, stress and consequences (electron/fateCombat.cjs).
  const fateOn = () => tracker() === "fate";
  const fc = require("./fateCombat.cjs").createFateCombat({ table, state, record: (entry) => record(entry), find: (id) => find(id), mustGM: (seat) => mustGM(seat), targetsOf: (entry) => targetsOf(entry), changed: () => changed(), owner: (entry) => owner(entry) });
  // Ironsworn and Starforged: foes are ranked progress tracks, characters have health 0-5 and initiative (in control).
  const ironOn = () => tracker() === "ironsworn";
  // Cairn: morale checks made this fight, by faction ({ first, half }).
  const moraleDone = {};
  // The 2d6 games: Apeira Astra and Traveller share the tracker's rolls.
  const twoSix = () => astraOn() || mgtOn();
  // Traveller: a creature's Endurance, Strength and Dexterity (null: an animal's Hits).
  const physicalOf = (entry) => {
    if (!rm) return null;
    const linked = record(entry);
    if (linked?.type === "character") return Object.fromEntries(rm.PHYSICAL.map((stat) => [stat, num(linked.data?.characteristics?.[stat]?.score, 0)]));
    return linked ? rm.npcScores(linked.data) : null;
  };
  const d35 = () => tracker() === "3.5e";
  const d2e = () => tracker() === "2e";
  const dbf = () => tracker() === "basic";
  // A game defined by its books (packGame.cjs): its definition, or null.
  const pgGame = () => require("./packGame.cjs").gameNamed(table().ruleset?.());
  const pg = () => Boolean(pgGame());
  const investigator = () => pgGame()?.profile === "investigator";
  const customPg = () => pgGame()?.profile === "custom";
  // The old-school tracker (Basic Fantasy's attacks, damage, saves, morale) for either game: Basic Fantasy's rules, or
  // the generic ones read with the campaign's books (a pack game's classes, monsters and tables).
  const oldReady = () => Promise.all([rbfReady, rpgReady]);
  const ob = () => {
    const game = pgGame();
    if (!game) return rbf;
    const lib = require("./packGame.cjs").libOf(table(), game);
    return {
      derive: (data) => rpg.derive(data, lib),
      npcStats: (data) => rpg.npcStats(data, lib),
      saveKey: (key) => rpg.saveKey(game, key),
      SAVE_NAMES: Object.fromEntries((game.saves ?? game.combat?.saves ?? []).map((row) => [row.key, row.label])),
      savesFor: () => game.normalMan?.saves ?? {},
    };
  };
  // A game that acts lowest initiative first (its manifest's initiativeOrder: 2E): the order and effect counts read it turned over.
  const lowFirst = () => registry?.rulesetFor(table().ruleset?.() ?? "").initiativeOrder === "low";
  const rank = (value) => (lowFirst() ? -value : value);

  function changed() {
    onChange();
  }

  async function options() {
    const { engine } = await siege();
    const game = siegeGame(table().records);
    return { engine, game, options: engine.gameOptions(game) };
  }

  function record(entry) {
    return entry.recordId ? table().records.get(entry.recordId) : null;
  }

  // FG's condition immunities: a condition the creature is immune to (its record's condition immunities, "poisoned,
  // frightened", or an effect's IMMUNE: frightened) is left out of an effect put on it; an effect of nothing else
  // is not put on, and the chat says [IMMUNE].
  function withoutImmune(entry, effect) {
    if (!effect) return effect;
    const conditions = spellParse?.CONDITIONS ?? [];
    const immune = new Set([...typeList(record(entry)?.data?.conditionimmunities), ...(entry.effects ?? []).flatMap((item) => livePartsOf(item).map((part) => /^\s*IMMUNE\s*:\s*(.+)$/i.exec(part)?.[1] ?? "").flatMap(typeList))]);
    if (!immune.size) return effect;
    const parts = String(effect.label).split(";").map((part) => part.trim()).filter(Boolean);
    const blocked = parts.filter((part) => conditions.includes(part.toLowerCase()) && immune.has(part.toLowerCase()));
    if (!blocked.length) return effect;
    table().say(`Effect ['${blocked.join("; ")}'] -> [to ${entry.name}] [IMMUNE]`, "Combat", Boolean(effect.gmOnly || entry.hidden));
    const kept = parts.filter((part) => !blocked.includes(part));
    return kept.length ? { ...effect, label: kept.join("; ") } : null;
  }

  // FG's Apply: after a roll, the effects that counted on it and go after a roll or a single use come off; after the
  // whole action (its damage, a save), those that go after the action too.
  function spendApplied(entry, end = false) {
    const used = entry?.id ? usedNow.get(entry.id) : null;
    if (!used?.size) return;
    const gone = (entry.effects ?? []).filter((effect) => used.has(effect.id) && (effect.apply === "roll" || effect.apply === "once" || (end && effect.apply === "action")));
    if (gone.length) {
      entry.effects = entry.effects.filter((effect) => !gone.includes(effect));
      table().say(`[EFFECT] ${gone.map((effect) => effect.label.split(";")[0].trim()).join(", ")} on ${entry.name}: used`, "Combat", Boolean(entry.hidden));
    }
    for (const effect of gone) used.delete(effect.id);
    if (end) usedNow.delete(entry.id);
  }
  // A roll's result once its creatures' effects that counted are spent (the games whose rolls do not spend their own).
  async function spending(entries, result, end = true) {
    const value = await result;
    for (const entry of [].concat(entries)) if (entry) spendApplied(entry, end);
    changed();
    return value;
  }

  // An effect the tracker puts on by itself (no GM seat needed).
  function putEffect(entry, label, duration = 0, gmOnly = false, targets = [], held = null, extra = {}) {
    const active = state.entries.find((item) => item.id === state.active);
    const effect = withoutImmune(entry, cleanEffect({ label, duration, gmOnly, init: active ? active.initresult : entry.initresult, targets, ...(held ?? {}), ...extra, total: duration }));
    if (effect) entry.effects.push(effect);
    return effect;
  }

  // KrakenKrits.onAttackResult / resolve: on a natural 20 or 1, roll the CK's
  // table and apply its result (effects on the tracker, real damage rolls,
  // a mark on the attacker's next damage roll); what cannot be kept is told
  // to the GM. forced: { table, roll } for tests.
  async function resolveKrit(kind, source, target, ranged, opts, forced) {
    await kritsReady;
    const settings = krits.cleanSettings(state.krits);
    const isPC = source && record(source)?.type === "character";
    if (!forced) {
      if (source && !isPC && settings.npc === "no") return null;
      const chance = settings[kind === "crit" ? "crit" : "fumble"];
      if (chance === "off" || (chance === "half" && table().dice.roll("1d2").total !== 1) || (chance === "third" && table().dice.roll("1d3").total !== 1)) return null;
    }
    const key = forced?.table ?? krits.pickTable(kind, settings.mode, ranged);
    const chart = krits.TABLES[key];
    if (!chart) return null;
    const roll = Number(forced?.roll) || (chart.die > 1 ? table().dice.roll(`1d${chart.die}`).total : 1);
    const row = krits.findRow(chart, roll);
    if (!row) return null;
    const out = await applyKrit(row[4], kind, source, target, settings, opts);
    const nameOf = (entry) => entry?.name ?? "?";
    const tag = kind === "fumble" ? "[KRAKEN FUMBLE]" : "[KRAKEN CRITICAL]";
    const extra = row[3] && row[3] !== row[2] ? ` ${row[3]}` : "";
    table().say(`${tag} ${nameOf(source)}: ${chart.name} d${chart.die} = ${roll}: ${row[2]}.${extra}${out.length ? `\n[APPLIED] ${out.join("; ")}` : ""}`, "Combat", settings.show === "gm");
    changed();
    return { kind, table: key, roll, title: row[2], applied: out };
  }

  // A krit's parts put on the tracker (or, with Apply results off, only said):
  // effects, damage rolls, a mark on the attacker's next damage roll, instant
  // death, a save or else (2E), notes for the GM.
  async function applyKrit(parts, kind, source, target, settings, opts) {
    const auto = settings.auto !== "no";
    const out = [];
    const nameOf = (entry) => entry?.name ?? "?";
    for (const fx of parts) {
      const who = fx.who === "a" ? source : fx.who === "v" ? target : kind === "fumble" ? source : target;
      if (fx.save && who) {
        if (auto && d2e()) {
          const saved = await save2e(who, fx.save, 0, "Combat", "Kraken Krit");
          if (saved.success) out.push(`${nameOf(who)} saves`);
          else out.push(...(await applyKrit([{ ...fx.fail, who: fx.who }], kind, source, target, settings, opts)));
        } else out.push(`(${nameOf(who)} saves vs. ${fx.save} or ${fx.fail?.effect ?? "worse"})`);
      }
      if (fx.effect) {
        if (auto && who) {
          putEffect(who, fx.effect, fx.dur ?? 0);
          out.push(`${fx.effect} -> ${nameOf(who)}`);
        } else out.push(`(${nameOf(who)}: ${fx.effect})`);
      }
      if (fx.dmg) {
        if (auto && who) {
          const rolled = table().roll(String(fx.dmg), `[DAMAGE] Kraken Krit: ${fx.title ?? "extra damage"}`, source?.name ?? "Combat", Boolean(who.hidden));
          await applyWounds(who, Math.max(1, rolled.total), `[DAMAGE] Kraken Krit: ${fx.title ?? "extra damage"}`, opts);
        } else out.push(`(${nameOf(who)} takes ${fx.dmg} damage)`);
      }
      if (fx.mark !== undefined && source) {
        const label = krits.markLabel(fx.mark);
        if (auto) {
          putEffect(source, label, 1);
          out.push(`${label} (next damage roll)`);
        } else out.push(`(${label})`);
      }
      if (fx.death) {
        if (settings.death === "apply" && auto && who) {
          // Down to the dead threshold (C&C: -10 hit points), not a heap of wounds.
          const now = vitals(who);
          await applyWounds(who, Math.max(1, now.hp - thresholds(opts).dead - now.wounds), "[DAMAGE] Kraken Krit: instant death", opts);
          out.push(`INSTANT DEATH -> ${nameOf(who)}`);
        } else out.push(`GM: INSTANT DEATH for ${nameOf(who)} if you allow it (Settings: instant death results)`);
      }
      if (fx.note) out.push(`GM: ${fx.note}`);
    }
    return out;
  }

  // AD&D 2E: a natural 20 that hits rolls the GM's Krits & Fumbles book's
  // "Critical Hit" table, a natural 1 its "Fumble"; a complication rolls the
  // table for the attack's kind (slashing, piercing, bludgeoning, missile,
  // natural), and what its words say is applied. No such book active: none.
  // forced (tests): { entryRoll, kind, roll }.
  async function resolveKrit2e(kind, source, target, swing, forced) {
    await Promise.all([kritsReady, k2eReady]);
    const settings = krits.cleanSettings(state.krits);
    const isPC = source && record(source)?.type === "character";
    if (!forced) {
      if (source && !isPC && settings.npc === "no") return null;
      const chance = settings[kind === "crit" ? "crit" : "fumble"];
      if (chance === "off" || (chance === "half" && table().dice.roll("1d2").total !== 1) || (chance === "third" && table().dice.roll("1d3").total !== 1)) return null;
    }
    const found = k2e.findTables(table().bookTables?.() ?? []);
    if (!k2e.hasTables(found)) return null;
    const { options: opts } = await options();
    // A table of one row ("d1") needs no roll.
    const dieRoll = (formula) => (/^1d1$/.test(formula) ? 1 : table().dice.roll(formula).total);
    const lines = [];
    const entry = found[kind];
    let matching = !entry;
    let roll = 0;
    let title = "";
    if (entry) {
      roll = Number(forced?.entryRoll) || dieRoll(k2e.dieOf(entry));
      const row = k2e.rowOf(entry, roll);
      title = row?.title ?? "";
      lines.push(`${entry.name} ${k2e.dieOf(entry).replace(/^1d/, "d")} = ${roll}: ${title || "?"}.`);
      matching = k2e.rollsMatching(row?.text);
    }
    let applied = [];
    let sub = 0;
    if (matching) {
      const attackKind = forced?.kind ?? k2e.attackKind({ name: swing?.name, type: swing?.type, dmgtype: swing?.dmgtype, npc: Boolean(swing?.npc) });
      const chart = found[`${kind}_${attackKind}`];
      if (chart) {
        sub = Number(forced?.roll) || dieRoll(k2e.dieOf(chart));
        const row = k2e.rowOf(chart, sub);
        if (row) {
          title = row.title;
          lines.push(`${chart.name} ${k2e.dieOf(chart).replace(/^1d/, "d")} = ${sub}: ${row.title}. ${row.text}`);
          // The row's text is said once; what the tracker cannot keep is the GM's.
          const parts = k2e.effectsOf(row.title, row.text, kind).map((fx) => (fx.note ? { note: "the rest is yours to rule" } : fx));
          applied = await applyKrit(parts, kind, source, target, settings, opts);
        }
      }
    }
    const tag = kind === "fumble" ? "[KRAKEN FUMBLE]" : "[KRAKEN CRITICAL]";
    table().say(`${tag} ${source?.name ?? "?"}${target && kind === "crit" ? ` -> ${target.name}` : ""}: ${lines.join(" ")}${applied.length ? `\n[APPLIED] ${applied.join("; ")}` : ""}`, "Combat", settings.show === "gm");
    changed();
    return { kind, roll, sub, title, applied };
  }

  // AD&D 2E turning undead: the turner's level (a cleric's; a paladin's - 2
  // from 3rd) against each undead's row; one d20 for all, 2d6 undead affected,
  // the weakest first (D*: 2d4 more). Turned undead flee for 3d4 rounds;
  // destroyed ones die. undeadIds: the undead to turn (else the turner's
  // targets, else every undead foe in the fight). forced (tests): { roll, count, level }.
  // Turning's words: a hidden creature's lines to the GM alone (its line begins with its name).
  function sayTurning(head, lines, undead, tail = "") {
    const hidden = undead.filter((entry) => entry.hidden).map((entry) => entry.name);
    const secret = (line) => hidden.some((name) => line.startsWith(`${name} (`) || line.startsWith(`${name}:`));
    table().say(`${head}\n${lines.filter((line) => !secret(line)).join("\n")}${tail}`, "Combat", false);
    if (lines.some(secret)) table().say(`${head}\n${lines.filter(secret).join("\n")}`, "Combat", true);
  }
  async function turnUndead(turnerId, recordId, undeadIds, seat, forced) {
    if (pg()) return turnUndeadPg(turnerId, recordId, undeadIds, seat, forced);
    if (dbf()) return turnUndeadBf(turnerId, recordId, undeadIds, seat, forced);
    await r2eReady;
    if (!d2e()) throw new Error("Turning undead is AD&D 2E's (and Basic Fantasy's).");
    const turner = recordId ? state.entries.find((entry) => entry.recordId === String(recordId)) : find(turnerId);
    if (!turner) throw new Error("The turner is not in the fight.");
    const linked = record(turner);
    if (seat.role !== "dm" && linked?.owner !== seat.name) throw new Error("Turn undead with your own character.");
    const level = linked?.type === "character" ? r2e.turnLevel(r2e.derive(linked.data)) : num(forced?.level, 0);
    if (level < 1) throw new Error(`${turner.name} cannot turn undead (a cleric, or a paladin from 3rd level).`);
    mustAct(turner);
    const alive = (entry) => health(entry).status !== "Dead";
    const rowOf = (entry) => r2e.undeadRow(entry.name, record(entry)?.data ?? {});
    const named = Array.isArray(undeadIds) && undeadIds.length ? undeadIds.map((id) => state.entries.find((entry) => entry.id === String(id))).filter(Boolean) : null;
    const picked = named ?? (targetsOf(turner).length ? targetsOf(turner) : state.entries.filter((entry) => entry.faction === "foe"));
    const undead = picked.filter((entry) => alive(entry) && rowOf(entry) !== null).sort((a, b) => rowOf(a) - rowOf(b));
    if (undead.length === 0) throw new Error("No undead to turn: target them first.");
    const rolled = forced?.roll ? { total: Number(forced.roll) } : table().roll("1d20", `[TURN UNDEAD] ${turner.name} (level ${level})`, linked?.name ?? "Combat", false, { by: turner.name });
    let count = Number(forced?.count) || table().dice.roll("2d6").total;
    let bonus = false;
    const { options: opts } = await options();
    const lines = [];
    for (const entry of undead) {
      const row = rowOf(entry);
      const result = r2e.turnAgainst(level, row);
      const type = r2e.UNDEAD[row][0];
      if (result.impossible) {
        lines.push(`${entry.name} (${type}): beyond ${turner.name}'s power`);
        continue;
      }
      if (!result.auto && rolled.total < result.need) {
        lines.push(`${entry.name} (${type}): unaffected (needs ${result.need})`);
        continue;
      }
      if (count <= 0) {
        lines.push(`${entry.name} (${type}): not reached`);
        continue;
      }
      if (result.more && !bonus) {
        bonus = true;
        count += table().dice.roll("2d4").total;
      }
      count -= 1;
      if (result.destroy) {
        const now = vitals(entry);
        await applyWounds(entry, Math.max(1, now.hp - now.wounds), `[TURN UNDEAD] ${turner.name} destroys ${entry.name}`, opts);
        lines.push(`${entry.name} (${type}): DESTROYED`);
      } else {
        const rounds = table().dice.roll("3d4").total;
        putEffect(entry, "Turned (flees the turner)", rounds);
        lines.push(`${entry.name} (${type}): TURNED for ${rounds} rounds${result.need ? ` (needed ${result.need})` : ""}`);
      }
    }
    sayTurning(`[TURN UNDEAD] ${turner.name}, turning as a level ${level} cleric: d20 = ${rolled.total}.`, lines, undead);
    changed();
    return { level, roll: rolled.total, results: lines };
  }

  // SiegeChar.fireAmmunition: a ranged weapon with an ammunition type fires
  // one of the readied (else carried) ammunition of that type. false: none left.
  function fireAmmunition(recordRow, item, opts) {
    const type = String(item.ammotype ?? "").trim().toLowerCase();
    if (!type || String(item.attacktype ?? "").toLowerCase() !== "ranged") return { ok: true };
    const inventory = recordRow.data.inventorylist ?? {};
    const left = (row) => Math.max(0, num(row.count, 1)) * Math.max(1, num(row.ammoperunit, 1)) - num(row.ammoused, 0);
    const choices = Object.entries(inventory).filter(([, row]) => String(row?.subtype ?? "").toLowerCase() === "ammunition" && String(row.ammotype ?? "").trim().toLowerCase() === type && left(row) > 0);
    const pick = choices.find(([, row]) => num(row.carried, 1) === 2) ?? choices.find(([, row]) => num(row.carried, 1) === 1);
    if (String(opts.SIEGE_AMMO_TRACK ?? "on").toLowerCase() === "off" || table().options?.().bookkeeping?.ammo === false) return { ok: true, ammo: pick?.[1]?.name };
    if (!pick) {
      table().say(`${item.name}: no ${type} left to fire.`, "Combat");
      return { ok: false };
    }
    const [key, row] = pick;
    const per = Math.max(1, num(row.ammoperunit, 1));
    let used = num(row.ammoused, 0) + 1;
    let count = num(row.count, 1);
    if (used >= per) {
      count = Math.max(0, count - 1);
      used = 0;
    }
    table().records.update(recordRow.id, { data: { inventorylist: { [key]: { count, ammoused: used } } } }, table().seat);
    const remaining = count * per - used;
    table().say(`${item.name}: fired ${row.name}, ${remaining} left.`, "Combat");
    table().bookkeeping?.tally(recordRow.id, key, String(row.name), 1);
    return { ok: true, ammo: row.name, left: remaining };
  }

  // ActionSpellResistance.getResistance: the creature's spell resistance (a
  // qualified entry, with notes, counts only once the referee enables it); a
  // character's worn items can give it, the highest counting.
  function spellResistance(entry) {
    const data = record(entry)?.data ?? {};
    let sr = Math.max(num(data.spellresistance, 0), num(entry.sr, 0));
    if (String(data.srnotes ?? "").trim() && num(data.srenabled, 0) !== 1) return 0;
    if (record(entry)?.type === "character") for (const item of Object.values(data.inventorylist ?? {})) if (num(item?.carried, 0) === 2) sr = Math.max(sr, num(item.spellresistance, 0));
    return Math.max(0, sr);
  }

  // A character's entry reads its sheet; an NPC's keeps its own numbers.
  function vitals(entry) {
    const linked = record(entry);
    if (linked && linked.type === "starship") {
      const data = linked.data ?? {};
      return { hp: num(data.hull?.max, 1), wounds: num(data.hull?.damage, 0), temp: 0, ac: num(data.armour, 0) };
    }
    if (linked && linked.type === "character") {
      const data = linked.data ?? {};
      if (customPg() && rpgExpr) {
        const game = pgGame();
        const hc = game.combat.health;
        const ctx = { ...data, data, $tables: game.lookupTables ?? {} };
        const acVal = num(rpgExpr.evalExpr(hc.armor, ctx), entry.ac);
        if (hc.damageMode === "pool-cascade" && hc.cascadePaths.length && hc.maxPaths.length === hc.cascadePaths.length) {
          const maxSum = hc.maxPaths.reduce((s, p) => s + Math.max(0, num(rpgExpr.getPath(data, p), 0)), 0);
          const curSum = hc.cascadePaths.reduce((s, p) => s + Math.max(0, num(rpgExpr.getPath(data, p), 0)), 0);
          return { hp: maxSum, wounds: Math.max(0, maxSum - curSum), temp: 0, ac: acVal };
        }
        const hpMax = Math.max(1, Math.round(num(rpgExpr.evalExpr(hc.max, ctx), num(data.hp?.total, 1))));
        const curWounds = Math.max(0, Math.round(num(rpgExpr.getPath(data, hc.woundsPath), num(data.hp?.wounds, 0))));
        return { hp: hpMax, wounds: curWounds, temp: Math.max(0, num(data.hp?.temp, 0)), ac: acVal };
      }
      return { hp: Number(data.hp?.total) || 0, wounds: Number(data.hp?.wounds) || 0, temp: Math.max(0, Number(data.hp?.temp) || 0), ac: data.ac?.total !== undefined && data.ac?.total !== null && data.ac?.total !== "" && Number.isFinite(Number(data.ac.total)) ? Number(data.ac.total) : entry.ac };
    }
    return { hp: entry.hp, wounds: entry.wounds, temp: 0, ac: entry.ac };
  }

  function thresholds(opts) {
    return { dead: num(opts?.SIEGE_HP_DEAD, -10), dying: num(opts?.SIEGE_HP_DYING, -7) };
  }

  let cachedThresholds = { dead: -10, dying: -7 };
  // Where a creature is dying and dead: the game's own (its hooks' thresholds), else the table's options (SIEGE's).
  function thresholdsFor(entry) {
    if (record(entry)?.type === "starship") return { dead: 0, dying: 0 };
    const own = plays().thresholds;
    if (own) return own(record(entry), () => vitals(entry), table().ruleset?.());
    return cachedThresholds;
  }
  // Cairn: a creature's STR now (a character's from its sheet), and its state.
  function cairnStr(entry) {
    const linked = record(entry);
    if (linked?.type === "character") return { str: num(linked.data?.attributes?.str?.score, 0), max: num(linked.data?.attributes?.str?.max, 0) };
    const max = rc ? rc.npcStats(linked?.data ?? {}).str : num(linked?.data?.str, 10);
    return { str: Math.max(0, max - entry.strLoss), max };
  }
  function healthCairn(entry) {
    const { hp, wounds } = vitals(entry);
    const linked = record(entry);
    const percent = hp > 0 ? Math.min(100, Math.round((wounds / hp) * 100)) : 100;
    const { str } = cairnStr(entry);
    if (str <= 0) return { status: "Dead", percent: 100, color: "#404040" };
    if (linked?.type === "character") {
      if (linked.data?.critical === "dying") return { status: "Dying", percent: 100, color: "#C00000" };
      if (linked.data?.critical === "stable") return { status: "Stable", percent: 100, color: "#6C2DC7" };
    } else if (entry.critical === "dead") return { status: "Dead", percent: 100, color: "#404040" };
    else if (entry.critical === "routed") return { status: "Routed", percent: 100, color: "#6C2DC7" };
    if (hasCondition(entry, "Fleeing")) return { status: "Fleeing", percent, color: "#C08000" };
    if (wounds <= 0) return { status: "Healthy", percent: 0, color: "#00C000" };
    if (hp - wounds <= 0) return { status: "No HP", percent: 100, color: "#E06000" };
    return { status: "Wounded", percent, color: "#C0C000" };
  }
  function health(entry) {
    if (fateOn()) return fc.health(entry);
    if (cairnOn()) return healthCairn(entry);
    if (ironOn()) return healthIron(entry);
    const { hp, wounds } = vitals(entry);
    if (!geometry) return { status: "Healthy", percent: 0, color: "#00C000" };
    const shown = table().options?.() ?? {};
    const status = geometry.healthStatus(hp, wounds, thresholdsFor(entry), { categories: shown.woundCategories, colors: shown.healthColors });
    if (record(entry)?.type === "starship") return status.status === "Dead" ? { ...status, status: "Destroyed" } : status;
    // The game's own names for the states (its hooks' status: 5E's death saves, 3.5E's Disabled, Apeira Astra's Down...).
    const own = plays().status;
    if (own) return own(status, entry, { name: table().ruleset?.(), wounds, deathSaves: () => deathSaves(entry), physical: () => physicalOf(entry), bodyState: (scores, hurt) => rm.bodyState(scores, hurt) });
    return status;
  }
  function deathSaves(entry) {
    const linked = record(entry);
    return linked?.type === "character" ? { success: num(linked.data?.deathsaves?.success, 0), failure: num(linked.data?.deathsaves?.failure, 0) } : entry.deathsaves;
  }
  function setDeathSaves(entry, saves) {
    const linked = record(entry);
    if (linked?.type === "character") table().records.update(linked.id, { data: { deathsaves: saves } }, table().seat);
    else entry.deathsaves = saves;
  }

  // --- The turn steps, undone (Back, Round back) -------------------------------
  // Each step (Next turn, Next round, a turn given by hand) keeps what the
  // tracker was before it and after it; undone, the differences it made are
  // reversed on the tracker as it is now, so whatever happened since (an
  // attack, damage by hand, an effect added) stays. Kept for this sitting.
  const steps = [];
  let stepping = 0;
  const MAX_STEPS = 40;
  function stepSnapshot() {
    return {
      round: state.round,
      active: state.active,
      resume: state.resume ? { ...state.resume } : null,
      entries: Object.fromEntries(
        state.entries.map((entry) => {
          const life = vitals(entry);
          return [entry.id, { wounds: life.wounds, temp: life.temp, saves: { ...(deathSaves(entry) ?? { success: 0, failure: 0 }) }, stabilized: Boolean(entry.stabilized), bleedRound: entry.bleedRound ?? -1, targets: [...(entry.targets ?? [])], effects: entry.effects.map((effect) => ({ ...effect })), delayed: Boolean(entry.delayed), initresult: entry.initresult, actingNow: entry.actingNow ?? null, actedRound: entry.actedRound ?? null }];
        }),
      ),
    };
  }
  async function asStep(label, run) {
    if (stepping > 0) return run();
    const before = stepSnapshot();
    stepping += 1;
    try {
      const result = await run();
      steps.push({ label, before, after: stepSnapshot() });
      if (steps.length > MAX_STEPS) steps.shift();
      return result;
    } finally {
      stepping -= 1;
    }
  }
  // A creature's wounds (and a character's temporary hit points) set back, where they are kept.
  function setVitals(entry, wounds, temp) {
    const linked = record(entry);
    if (linked && linked.type === "character") table().records.update(linked.id, { data: { hp: { wounds: Math.max(0, wounds), ...(temp !== undefined ? { temp: Math.max(0, temp) } : {}) } } }, table().seat);
    else if (linked && linked.type === "starship") table().records.update(linked.id, { data: { hull: { damage: Math.max(0, wounds) } } }, table().seat);
    else entry.wounds = Math.max(0, wounds);
  }
  // One step undone: what it did, reversed; what came after it kept.
  function undoStep(step) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const restored = [];
    for (const entry of state.entries) {
      const was = step.before.entries[entry.id];
      const then = step.after.entries[entry.id];
      if (!was || !then) continue;
      const now = vitals(entry);
      const woundsBy = then.wounds - was.wounds;
      const tempBy = then.temp - was.temp;
      if (woundsBy !== 0 || tempBy !== 0) {
        setVitals(entry, now.wounds - woundsBy, tempBy !== 0 ? now.temp - tempBy : undefined);
        if (woundsBy > 0) restored.push(`${entry.name} +${woundsBy} HP`);
      }
      if (!same(deathSaves(entry), then.saves) || !same(was.saves, then.saves)) {
        if (same(deathSaves(entry), then.saves)) setDeathSaves(entry, { ...was.saves });
      }
      if (Boolean(entry.stabilized) === then.stabilized) entry.stabilized = was.stabilized;
      if ((entry.bleedRound ?? -1) === then.bleedRound) entry.bleedRound = was.bleedRound;
      // Delay and Act now: back as they were.
      if (Boolean(entry.delayed) === then.delayed) entry.delayed = was.delayed || undefined;
      if (entry.initresult === then.initresult) entry.initresult = was.initresult;
      if ((entry.actingNow ?? null) === then.actingNow) entry.actingNow = was.actingNow ?? undefined;
      if ((entry.actedRound ?? null) === then.actedRound) entry.actedRound = was.actedRound ?? undefined;
      if (!entry.delayed) delete entry.delayed;
      if (!entry.actingNow) delete entry.actingNow;
      if (entry.actedRound === undefined) delete entry.actedRound;
      if (same(entry.targets ?? [], then.targets) && !same(was.targets, then.targets)) entry.targets = [...was.targets];
      // Effects: those the step ended come back; durations it counted down go back up; any it added go.
      for (const effect of was.effects) {
        const after = then.effects.find((item) => item.id === effect.id);
        const current = entry.effects.find((item) => item.id === effect.id);
        if (!after && !current) {
          entry.effects.push({ ...effect });
          restored.push(`${effect.label.split(";")[0].trim()} on ${entry.name}`);
        } else if (after && current && after.duration !== effect.duration) current.duration += effect.duration - after.duration;
      }
      for (const effect of then.effects) if (!was.effects.some((item) => item.id === effect.id)) entry.effects = entry.effects.filter((item) => item.id !== effect.id);
    }
    state.round = step.before.round;
    state.active = step.before.active;
    state.resume = step.before.resume ? { ...step.before.resume } : null;
    return restored;
  }
  function undoSay(label, restored) {
    const entry = state.entries.find((item) => item.id === state.active);
    table().say(`[${label}] Round ${state.round}${entry ? `, ${entry.name}'s turn` : ""}${restored.length ? `. Restored: ${restored.join(", ")}` : ""}`, "Combat", Boolean(entry?.hidden));
  }

  function sorted() {
    return [...state.entries].sort(order);
  }

  function find(id) {
    const entry = state.entries.find((item) => item.id === id);
    if (!entry) throw new Error(`No one on the tracker is ${id}.`);
    return entry;
  }

  function owner(entry) {
    return record(entry)?.owner ?? "";
  }

  function mustGM(seat) {
    if (seat.role !== "dm") throw new Error("Only the GM can run the combat tracker.");
  }

  // SiegeCore turn skipping: unconscious enemies (or everyone, by option).
  function skips(entry, opts) {
    // Delayed: out of the order until its Act now.
    if (entry.delayed) return true;
    if (hiddenSkip(entry)) return true;
    // The table's option (Settings > Combat: skip the dead and the unconscious) wins over the game's own.
    const mode = String(table().options?.().skipDead ?? opts?.SIEGE_SKIP_UNCONSCIOUS ?? "enemies").toLowerCase();
    // Fate: the taken out and the conceded are out of the conflict.
    if (fateOn()) return fc.skips(entry);
    // The game's own rule (its hooks' skips: Apeira Astra's Down, Cairn's Critical Damage...): true or false, or null for the table's rule below.
    const own = plays().skips?.(entry, { status: () => health(entry).status, round: state.round });
    if (own === true || own === false) return own;
    if (mode !== "enemies" && mode !== "all") return false;
    const status = health(entry).status;
    // The dead: a creature's corpse has no turn (no ongoing damage on it); a
    // character keeps its turn (FG) unless the option says everyone.
    if (status === "Dead") return mode === "all" || record(entry)?.type !== "character";
    if (status !== "Unconscious") return false;
    return mode === "all" || entry.faction !== "friend";
  }
  // FG's skip hidden (CTSH): a creature hidden from the players has no turn of its own.
  function hiddenSkip(entry) {
    return Boolean(table().options?.().skipHidden && entry.hidden);
  }

  // The tracker's order: initiative high to low, then name, then id.
  function order(a, b) {
    return rank(b.initresult) - rank(a.initresult) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  }

  // Effect durations: an effect counts down when initiative passes its count
  // going from `from` to `to` (descending): from > effect.init >= to.
  function passInitiative(from, to) {
    for (const entry of state.entries) {
      const due = entry.effects.filter((effect) => effect.duration > 0 && !effect.paused && rank(effect.init) < from && rank(effect.init) >= to);
      if (!due.length) continue;
      const kept = tickEffects(due, 1, tickOptions(entry));
      entry.effects = entry.effects.filter((effect) => !due.includes(effect) || kept.includes(effect));
    }
  }
  // How effects count down for this game: its round's length, the warning's time, chat.
  function tickOptions(who) {
    const roundSeconds = rulesetActions()?.roundSeconds ?? 6;
    return { name: who.name, hidden: Boolean(who.hidden), roundSeconds, say: (line, secret) => table().say(line, "Combat", secret), warnAt: (total) => (effectsLib ? effectsLib.warnAt(total, roundSeconds) : Math.max(1, Math.round(total / 10))) };
  }
  // At the end of a creature's turn, a repeated save (FG's SAVEOE: "SAVEOE: DC 13
  // wisdom"): saved, the effect ends; failed, what its FAIL: parts say comes on
  // (2024 Sleep: Incapacitated, then Unconscious for the rest of the spell).
  async function endOfTurnSaves(entry) {
    for (const effect of [...entry.effects]) {
      const parts = effect.label.split(";").map((part) => part.trim());
      const stop = parts.findIndex((part) => /^fail\s*:/i.test(part));
      const live = stop < 0 ? parts : parts.slice(0, stop);
      const saveoe = live.find((part) => /^saveoe\s*:/i.test(part));
      if (!saveoe || effect.paused || effect.inactive) continue;
      const dc = Number(/dc\s*(\d+)/i.exec(saveoe)?.[1] ?? 0);
      const stat = (/(strength|dexterity|constitution|intelligence|wisdom|charisma|fortitude|reflex|will)/i.exec(saveoe)?.[1] ?? "").toLowerCase();
      if (!dc || !stat) continue;
      const result = await api.save(entry.id, stat, dc, entry.name, live[0]);
      const name = live[0];
      if (result?.success) {
        entry.effects = entry.effects.filter((item) => item !== effect);
        table().say(`${entry.name} shakes off ${name}.`, "Combat", Boolean(entry.hidden));
      } else if (stop >= 0) {
        const after = parts.slice(stop + 1).filter((part) => part && !/^inherit$/i.test(part) && !/^fail\s*:/i.test(part));
        const keep = live.filter((part, index) => index === 0 || /^\(c\)$|^note\s*:/i.test(part));
        effect.label = [...keep, ...after].join("; ");
        table().say(`${entry.name} fails to shake off ${name}: ${after.join(", ") || "it holds"}.`, "Combat", Boolean(entry.hidden));
      }
    }
  }

  async function startTurn(entry, opts) {
    const secret = entry.hidden;
    // Its reaction comes back as its turn starts.
    delete entry.reacted;
    // FG 5E's recharge: each spent power marked "Recharge N" (or N-6) rolls a d6 at the start of its turn; N or more, it is back.
    for (const name of [...(entry.spent ?? [])]) {
      const at = /recharge\s*(\d)/i.exec(name);
      if (!at) continue;
      const rolled = table().roll("1d6", `[RECHARGE] ${entry.name}: ${name}`, "Combat", true);
      if (rolled.total >= Number(at[1])) {
        entry.spent = entry.spent.filter((item) => item !== name);
        table().say(`[RECHARGE] ${entry.name}: ${name} is ready again (${rolled.total}).`, "Combat", true);
      }
    }
    if (entry.spent && !entry.spent.length) delete entry.spent;
    // A turn passes: templates of instant spells come off the map.
    table().onTurn?.();
    // FG's turn notice (RSHE): the creature's effects with it, all or its conditions; the GM's line with every
    // one, the players' (an ally's) without the GM's own.
    const notice = String(table().options?.().turnEffects ?? "conditions");
    const listed = (forPlayers) =>
      notice === "off"
        ? []
        : entry.effects
            .filter((effect) => !effect.paused && (!forPlayers || !effect.gmOnly))
            .filter((effect) => notice === "all" || livePartsOf(effect).some((part) => (spellParse?.CONDITIONS ?? []).includes(part.trim().toLowerCase())))
            .map((effect) => effect.label);
    const gmEffects = listed(false);
    const playerEffects = entry.faction === "friend" ? listed(true) : [];
    const turnLine = (effects, name = entry.name) => `[TURN] ${name}${effects.length ? `\n    ${effects.join("\n    ")}` : ""}`;
    // Players know an unidentified creature by its token's name (FG's nonid_name): their line says that.
    const known = secret ? "" : unidentifiedName(entry);
    if (secret || (gmEffects.join("|") === playerEffects.join("|") && !known)) table().say(turnLine(gmEffects), "Combat", secret);
    else {
      table().say(turnLine(gmEffects), "Combat", true);
      table().say(turnLine(playerEffects, known || entry.name), "Combat", false, { playersOnly: true });
    }
    // 5E's house rule (FG's HRST, on by default): a dying character rolls its death save as its turn starts.
    if (five() && !bleeds() && table().houseRule?.("HRST") && record(entry)?.type === "character" && health(entry).status === "Dying" && !entry.stabilized && num(deathSaves(entry)?.failure, 0) < 3) {
      await deathSave(entry.id, table().seat).catch(() => undefined);
    }
    // 2E: what it rolled initiative with (a weapon's INIT), said as its turn starts, then cleared.
    if (entry.inititem) {
      table().say(`[INIT] ${entry.name}: ${entry.inititem}`, "Combat", secret);
      delete entry.inititem;
    }
    // Ongoing damage (CoreRPG's DMGO: "Severed artery; DMGO: 1d12") at the start of the turn.
    for (const effect of entry.effects) {
      for (const part of livePartsOf(effect)) {
        const match = /^\s*DMGO\s*:\s*([0-9d+\- ]+)\s*$/i.exec(part);
        if (!match) continue;
        const rolled = table().roll(match[1].replace(/\s+/g, ""), `[DAMAGE] Ongoing damage (${effect.label.split(";")[0].trim()})`, "Combat", secret);
        // C&C: at least 1 (CoreRPG's minimum damage); 5E: at least 0.
        const ongoing = five() ? Math.max(0, rolled.total) : Math.max(1, rolled.total);
        if (ongoing > 0) await applyWounds(entry, ongoing, "[DAMAGE] Ongoing damage", opts);
      }
    }
    // 3.5E: a dying creature has 10% each turn to become stable, else loses a hit point.
    if (d35() && health(entry).status === "Dying" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      entry.bleedRound = state.round;
      const chance = table().roll("1d100", `[STABILIZE] ${entry.name} (10%)`, "Combat", entry.hidden);
      if (chance.total <= 10) {
        entry.stabilized = true;
        table().say(`${entry.name} becomes stable: unconscious, no longer losing hit points.`, "Combat", entry.hidden);
        changed();
      } else await applyWounds(entry, 1, "[DAMAGE] Dying", opts);
    }
    // 2E: a dying character loses a hit point each round until the wounds are bound.
    if (d2e() && health(entry).status === "Dying" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      entry.bleedRound = state.round;
      await applyWounds(entry, 1, "[DAMAGE] Dying", opts);
    }
    // Descending Darkness: a dying character loses a Health at its turn, once a round.
    if (bleeds() && health(entry).status === "Dying" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      entry.bleedRound = state.round;
      await applyWounds(entry, 1, "[DAMAGE] Bleeding out", opts);
    }
    // The dying bleed at the start of their turn, once a round.
    if (String(opts?.SIEGE_NEGATIVE_HP_BLEED ?? "off").toLowerCase() === "on" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      const { hp, wounds } = vitals(entry);
      const current = hp - wounds;
      const { dead, dying } = thresholds(opts);
      if (current <= dying && current > dead) {
        entry.bleedRound = state.round;
        await applyWounds(entry, 1, "[DAMAGE] Negative HP bleeding", opts);
      }
    }
  }

  // Ironsworn: a foe's health is its progress track (each point of damage a mark of progress by its rank,
  // enough to fill it defeats it); a character's is health 0-5 (past 0, momentum).
  function healthIron(entry) {
    const linked = record(entry);
    if (linked?.type === "character") {
      const health = Math.max(0, Math.min(5, num(linked.data?.meters?.health, 5)));
      const percent = Math.round(((5 - health) / 5) * 100);
      return health === 0 ? { status: "Down", percent: 100, color: "#6C2DC7" } : health === 5 ? { status: "Healthy", percent: 0, color: "#00C000" } : { status: "Wounded", percent, color: health <= 2 ? "#E06000" : "#C0C000" };
    }
    const iron = entry.iron ?? { ticks: 0 };
    if (iron.defeated) return { status: "Defeated", percent: 100, color: "#404040" };
    const boxes = Math.min(10, Math.floor(num(iron.ticks, 0) / 4));
    return { status: boxes ? `Progress ${boxes}/10` : "Fresh", percent: boxes * 10, color: boxes >= 6 ? "#E06000" : boxes ? "#C0C000" : "#00C000" };
  }
  async function applyIron(entry, delta, why) {
    const linked = record(entry);
    if (linked?.type === "character") {
      const rules = await import(pathToFileURL(path.join(__dirname, "..", "shared", "ironsworn", "rules.mjs")).href);
      const next = delta > 0 ? rules.suffer(linked.data, "health", delta).data : rules.adjust(linked.data, "health", -delta);
      table().records.update(linked.id, { data: rules.derive(next) }, table().seat, { replace: true });
      table().say(`${why} -> ${entry.name}: ${delta > 0 ? `${delta} harm` : `+${-delta} health`} (health ${rules.derive(next).meters.health}/5)`, "Combat", entry.hidden);
    } else {
      const iron = entry.iron ?? { rank: "dangerous", ticks: 0 };
      const per = { troublesome: 12, dangerous: 8, formidable: 4, extreme: 2, epic: 1 }[iron.rank] ?? 8;
      const ticks = Math.max(0, Math.min(40, iron.ticks + delta * per));
      entry.iron = { ...iron, ticks, defeated: delta > 0 && ticks >= 40 ? true : delta < 0 ? false : iron.defeated };
      table().say(`${why} -> ${entry.name}: ${Math.abs(delta)} ${delta > 0 ? "harm (progress marked)" : "progress cleared"}, ${Math.floor(ticks / 4)}/10${entry.iron.defeated ? ": out of the fight" : ""}`, "Combat", entry.hidden);
    }
    changed();
  }

  // Damage ends the effects that end on damage (Sleep: the sleeper wakes).
  function wakeOnDamage(entry) {
    const gone = entry.effects.filter((effect) => effect.ends === "damage" || /(^|;)\s*note\s*:\s*ends on damage/i.test(effect.label));
    if (!gone.length) return;
    entry.effects = entry.effects.filter((effect) => !gone.includes(effect));
    table().say(`${entry.name} takes damage: ${gone.map((effect) => effect.label.split(";")[0].trim()).join(", ")} ends.`, "Combat", Boolean(entry.hidden));
  }
  async function applyWounds(entry, delta, why, opts) {
    if (delta > 0) wakeOnDamage(entry);
    // Fate: damage is a hit of that many shifts; healing clears the stress.
    if (fateOn()) return delta > 0 ? fc.hit(entry, delta, fc.kindNow(), "") : fc.clearStress(entry);
    if (cairnOn()) return applyCairn(entry, delta, why, opts);
    if (ironOn()) return applyIron(entry, delta, why);
    const linked = record(entry);
    const wasDead = health(entry).status === "Dead";
    let before = vitals(entry);
    // Concentration's DC is from the whole blow, what temporary hit points took too.
    const blow = delta;
    // 5E: temporary hit points take damage first (FG's d20 health); healing does not restore them.
    if (five() && delta > 0 && before.temp > 0 && linked?.type === "character") {
      const soaked = Math.min(before.temp, delta);
      table().records.update(linked.id, { data: { hp: { temp: before.temp - soaked } } }, table().seat);
      delta -= soaked;
      if (delta <= 0) {
        table().say(`${why} -> ${entry.name}: ${soaked} (temporary hit points, ${before.temp - soaked} left)`, "Combat", entry.hidden);
        changed();
        await concentrationCheck(entry, soaked);
        return;
      }
      before = vitals(entry);
    }
    const taken = delta;
    const wasStable = entry.stabilized;
    let wounds = before.wounds + delta;
    // Damage ends being stable (steadied, three death-save successes, healed in the
    // dying range): at or below 0 the creature is dying again.
    if (delta > 0) entry.stabilized = false;
    if (linked?.type === "starship") {
      // A ship: its hull, 0 to its hull points.
      if (delta < 0 && before.wounds > before.hp) wounds = before.hp + delta;
      wounds = Math.max(0, Math.min(before.hp, wounds));
    } else if (dbf() || pg()) {
      // Basic Fantasy (and the old games defined by their books): hit points stop at 0 (dead); healing cannot raise the dead.
      wounds = Math.max(0, Math.min(before.hp, wounds));
    } else if (mgtOn()) {
      // Traveller: no damage past the body's total (all three at 0).
      if (delta < 0 && before.wounds > before.hp) wounds = before.hp + delta;
      wounds = Math.max(0, Math.min(before.hp, wounds));
    } else if (astraOn()) {
      const character = linked?.type === "character";
      const grit = character ? Math.max(1, num(linked.data?.characteristics?.grit?.score, 7)) : 0;
      if (delta < 0 && before.wounds > before.hp) wounds = before.hp + delta;
      wounds = Math.max(0, Math.min(before.hp + grit, wounds));
    } else if (five()) {
      const character = linked?.type === "character";
      // Healing a Dying character starts from 0 hit points; their death saves are cleared.
      if (delta < 0 && before.wounds > before.hp) wounds = before.hp + delta;
      if (bleeds()) {
        // Descending Darkness: Health runs below 0 (the dying bleed to minus their maximum).
        wounds = Math.max(0, Math.min(character ? before.hp * 2 : before.hp, wounds));
      } else {
        // D&D 5E: hit points stop at 0.
        wounds = Math.max(0, Math.min(before.hp, wounds));
      }
      if (delta < 0 && wounds < before.hp) {
        setDeathSaves(entry, { success: 0, failure: 0 });
        entry.stabilized = false;
      }
      if (!bleeds() && delta > 0 && character) {
        const current = before.hp - before.wounds;
        const saves = deathSaves(entry);
        if (current > 0) {
          // Dropped to 0: what is left over of at least the maximum kills outright.
          if (delta - current >= before.hp) setDeathSaves(entry, { success: 0, failure: 3 });
        } else if (delta >= before.hp) {
          // At 0, damage of at least the maximum kills outright.
          setDeathSaves(entry, { success: 0, failure: 3 });
        } else {
          // Damage at 0 is a failed death save, a critical hit two (FG 5E). A stable
          // character (its saves reset when it became stable) is dying again.
          const stable = wasStable || saves.success >= 3;
          setDeathSaves(entry, { success: stable ? 0 : saves.success, failure: Math.min(3, (stable ? 0 : saves.failure) + (opts?.critical ? 2 : 1)) });
        }
      }
    }
    if (linked && linked.type === "character" && customPg()) {
      await oldReady();
      const game = pgGame();
      const hc = game.combat.health;
      const nextData = structuredClone(linked.data ?? {});
      if (hc.damageMode === "pool-cascade" && hc.cascadePaths.length && hc.maxPaths.length === hc.cascadePaths.length) {
        let rem = delta;
        if (rem > 0) {
          for (let i = 0; i < hc.cascadePaths.length && rem > 0; i += 1) {
            const cur = Math.max(0, num(rpgExpr.getPath(nextData, hc.cascadePaths[i]), 0));
            const take = Math.min(cur, rem);
            rpgExpr.setPath(nextData, hc.cascadePaths[i], cur - take);
            rem -= take;
          }
        } else if (rem < 0) {
          let heal = -rem;
          for (let i = hc.cascadePaths.length - 1; i >= 0 && heal > 0; i -= 1) {
            const cur = Math.max(0, num(rpgExpr.getPath(nextData, hc.cascadePaths[i]), 0));
            const max = Math.max(0, num(rpgExpr.getPath(nextData, hc.maxPaths[i]), 0));
            const add = Math.min(Math.max(0, max - cur), heal);
            rpgExpr.setPath(nextData, hc.cascadePaths[i], cur + add);
            heal -= add;
          }
        }
        table().records.update(linked.id, { data: ob().derive(nextData) }, table().seat, { replace: true });
      } else {
        rpgExpr.setPath(nextData, hc.woundsPath, wounds);
        table().records.update(linked.id, { data: ob().derive(nextData) }, table().seat, { replace: true });
      }
    } else if (linked && linked.type === "character") table().records.update(linked.id, { data: { hp: { wounds } } }, table().seat);
    else if (linked && linked.type === "starship") table().records.update(linked.id, { data: { hull: { damage: wounds }, state: wounds >= before.hp ? "Destroyed" : wounds > 0 ? "Damaged" : "Intact" } }, table().seat);
    else entry.wounds = wounds;
    cachedThresholds = thresholds(opts);
    const status = health(entry).status;
    const current = before.hp - wounds;
    table().say(`${why} -> ${entry.name}: ${delta >= 0 ? delta : -delta} (${status}${entry.faction === "friend" ? `, HP ${current}/${before.hp}` : ""})`, "Combat", entry.hidden);
    changed();
    if (!wasDead && status === "Dead" && entry.faction === "foe" && linked?.type !== "character" && !entry.xpClaimed) {
      const xpField = registry?.rulesetFor?.(table().ruleset?.() ?? "")?.encounter?.xp ?? "xp";
      const rawXp = xpField.split(".").reduce((value, key) => value?.[key], linked?.data ?? {});
      const foeXp = Math.max(0, Math.round(Number(String(rawXp ?? "").replace(/,/g, "")) || 0));
      if (foeXp > 0) {
        entry.xpClaimed = true;
        await require("./party.cjs").earnXP(table(), { id: `foe-${entry.id}`, kind: "encounters", name: `Defeated ${entry.name}`, xp: foeXp, from: "Combat" }).catch(() => undefined);
      }
    }
    if (taken > 0 && d2e()) breakCasting(entry);
    if (taken > 0) await concentrationCheck(entry, blow);
  }
  // A creature hit while casting (2E's "Casting <spell>; (C)", from a spell's initiative): the spell is lost.
  function breakCasting(entry) {
    const held = entry.effects.filter((effect) => /^Casting .*\(C\)/.test(effect.label));
    if (!held.length) return;
    entry.effects = entry.effects.filter((effect) => !held.includes(effect));
    for (const effect of held) table().say(`[CONCENTRATION] ${entry.name} is hit: ${effect.label.split(";")[0].trim()} is lost.`, "Combat", entry.hidden);
    changed();
  }

  // --- Concentration (5E family) ---------------------------------------------
  // The caster's record id and the spell held, if any.
  function concentrating(entry) {
    const linked = record(entry);
    if (!five() || linked?.type !== "character") return null;
    const spell = String(linked.data?.concentration ?? "").trim();
    return spell ? { recordId: linked.id, spell } : null;
  }
  // Ends a caster's concentration: the sheet's spell cleared and every effect it holds gone.
  function endConcentration(recordId, why) {
    const linked = table().records.get(recordId);
    const spell = String(linked?.data?.concentration ?? "").trim();
    if (linked && spell) table().records.update(linked.id, { data: { concentration: "" } }, table().seat);
    const removed = dropHeld(recordId);
    if (spell || removed) table().say(`${linked?.name ?? "?"} loses concentration${spell ? ` on ${spell}` : ""}${why ? ` (${why})` : ""}.`, "Combat", Boolean(state.entries.find((entry) => entry.recordId === recordId)?.hidden));
    changed();
  }
  // Removes the effects a caster's concentration holds; how many went.
  function dropHeld(recordId) {
    let removed = 0;
    for (const entry of state.entries) {
      const kept = entry.effects.filter((effect) => !(effect.by === recordId && effect.conc));
      removed += entry.effects.length - kept.length;
      entry.effects = kept;
    }
    return removed;
  }
  // Damage to a concentrating caster: falling ends it; otherwise a Constitution
  // save, DC 10 or half the damage if higher, rolled in chat; a failure ends it.
  async function concentrationCheck(entry, taken) {
    const held = concentrating(entry);
    if (!held) return;
    if (["Dying", "Unconscious", "Dead"].includes(health(entry).status)) {
      endConcentration(held.recordId, health(entry).status.toLowerCase());
      return;
    }
    const dc = Math.max(10, Math.floor(taken / 2));
    const saved = await save5e(entry, "constitution", dc, "Combat", `Concentration: ${held.spell}`);
    spendApplied(entry, true);
    if (!saved.success) endConcentration(held.recordId, "failed save");
  }

  // --- Starships ----------------------------------------------------------------
  // A ship's weapon fired at the ship it targets: 2d6 + the gunner's task DM
  // (else -3) + the weapon's DM + fire control (sensors and computer, less
  // their criticals) + the range's DM, against 8. A hit does the weapon's dice
  // + the Effect - the target's armour (less AP) to its hull; an Effect of 6+
  // that does damage is a critical hit (2d6: the system, one more severity).
  async function shipAttack(shipId, weaponKey, targetId, range, seat, from, arc = "") {
    await rsReady;
    const ships = require("./starships.cjs");
    const source = find(shipId);
    const ship = record(source);
    if (ship?.type !== "starship") throw new Error("That is not a ship on the tracker.");
    const data = rs.derive(ship.data);
    const weapon = data.weapons[weaponKey];
    if (!weapon) throw new Error("No such weapon on that ship.");
    if (weapon.disabled) throw new Error(`${weapon.name} is disabled.`);
    if (health(source).status === "Destroyed") throw new Error(`${ship.name} is destroyed.`);
    const gunner = weapon.gunner ? table().records.get(weapon.gunner) : null;
    if (seat.role !== "dm" && (!gunner || gunner.owner !== seat.name)) throw new Error("Only the weapon's gunner (or the GM) fires it.");
    const target = targetId ? find(targetId) : targetsOf(source)[0];
    if (!target) throw new Error("Target a ship first.");
    // "By the map": the two ships' tokens, the squares between them as a band.
    if (!range || String(range).toLowerCase() === "map") {
      const squares = shipDistance(source, target);
      if (squares === null) throw new Error("Both ships need tokens on the map for its range (or give the range band).");
      range = rs.bandForSquares(squares);
    }
    if (rs.rangeIndex(range) > rs.rangeIndex(weapon.range)) throw new Error(`${weapon.name} reaches ${weapon.range} at most.`);
    const useSsd = Boolean(arc) && String(arc).toLowerCase() !== "classic";
    const overheat = useSsd && data.ssd?.heat && data.ssd.heat.used >= data.ssd.heat.threshold ? -2 : 0;
    const crew = await ships.stationDm(table(), "gunner", weapon.gunner);
    const band = rs.RANGES[rs.rangeIndex(range)][0];
    const dm = crew.dm + weapon.dm + data.fireControl + rs.rangeDm(band) + effectBonus(source, "ATK") + overheat;
    const rolled = table().act(`2d6${dm ? `${dm > 0 ? "+" : ""}${dm}` : ""}`, "attack");
    const effect = rolled.total - 8;
    const hit = effect >= 0;
    const name = from || crew.who?.name || ship.name;
    // Track weapon firing heat on the shooter's SSD when tactical arc combat is active.
    if (useSsd && typeof rs.weaponHeat === "function" && data.ssd?.heat) {
      const heatCost = rs.weaponHeat(weapon.name);
      const nextSsd = structuredClone(data.ssd);
      nextSsd.heat.used = Math.min(nextSsd.heat.max, nextSsd.heat.used + heatCost);
      table().records.update(ship.id, { data: rs.derive({ ...ship.data, ssd: nextSsd }) }, table().seat, { replace: true });
    }
    table().postRoll(rolled, `[SHIP ATTACK] ${ship.name}: ${weapon.name} (${crew.who ? crew.label : "no gunner"}) [${band}${rs.rangeDm(band) ? ` ${rs.signed(rs.rangeDm(band))}` : ""}${overheat ? ", OVERHEAT -2" : ""}] [${hit ? "HIT" : "MISS"} ${rolled.total} vs 8, Effect ${rs.signed(effect)}] -> [at ${target.name}]`, name, Boolean(target.hidden), { result: hit ? "HIT" : "MISS", by: ship.name, against: 8, target: target.name });
    if (!hit) {
      changed();
      return { hit: false, total: rolled.total, effect };
    }
    const struck = record(target);
    const damage = table().roll(rs.diceOf(weapon.damage), `[SHIP DAMAGE] ${weapon.name} -> [at ${target.name}]`, name, Boolean(target.hidden), { by: ship.name });
    const { options: opts } = await options();
    let amount = 0;
    let ssdReport = null;
    if (useSsd && struck?.type === "starship" && typeof rs.applySsdHit === "function") {
      const raw = Math.max(0, damage.total + effect);
      const hitArc = String(arc).toLowerCase() === "auto" ? struck.data?.ssd?.facing ?? "fore" : String(arc).toLowerCase();
      const res = rs.applySsdHit(struck.data, hitArc, raw, weapon.ap);
      // Persist shields/armour/structure bubbles & any hull breach without double-counting hull damage (applyWounds updates hull).
      const synced = rs.derive({ ...res.data, hull: { ...res.data.hull, damage: struck.data?.hull?.damage ?? 0 } });
      table().records.update(struck.id, { data: synced }, table().seat, { replace: true });
      amount = res.hullDamage;
      ssdReport = { arc: res.arc, shieldHit: res.shieldHit, armourHit: res.armourHit, structureHit: res.structureHit, breachedCompartment: res.breachedCompartment, shieldDown: res.shieldDown };
      const arcLabel = res.arc[0].toUpperCase() + res.arc.slice(1);
      const parts = [];
      if (res.shieldHit) parts.push(`${res.shieldHit} Shields`);
      if (res.armourHit) parts.push(`${res.armourHit} Armour`);
      if (res.hullDamage) parts.push(`${res.hullDamage} Hull`);
      const compLabel = rs.SSD_COMPARTMENTS?.find((c) => c.key === res.breachedCompartment)?.label ?? res.breachedCompartment;
      table().say(`[SSD IMPACT] ${target.name} (${arcLabel} arc): ${parts.join(", ") || "0 damage"}${res.shieldDown ? " — SHIELDS DOWN!" : ""}${res.breachedCompartment ? ` — HULL BREACH IN ${compLabel.toUpperCase()}!` : ""}`, "Combat", Boolean(target.hidden));
      if (amount > 0) await applyWounds(target, amount, `[SHIP DAMAGE] ${weapon.name} (${arcLabel} arc, past shields & armour)`, opts);
    } else {
      const armour = Math.max(0, vitals(target).ac - weapon.ap);
      amount = Math.max(0, damage.total + effect - armour);
      if (amount > 0) await applyWounds(target, amount, `[SHIP DAMAGE] ${weapon.name} (+${effect} Effect${armour ? `, -${armour} armour` : ""})`, opts);
      else table().say(`[SHIP DAMAGE] ${weapon.name} -> ${target.name}: stopped by its armour`, "Combat", Boolean(target.hidden));
    }
    let critical = null;
    const struckNow = record(target);
    if (effect >= 6 && amount > 0 && struckNow?.type === "starship" && health(target).status !== "Destroyed") {
      const where = table().dice.roll("2d6").total;
      const [, system, label] = rs.criticalFor(where);
      const severity = Math.min(6, num(struckNow.data?.criticals?.[system], 0) + 1);
      const update = { criticals: { ...(struckNow.data?.criticals ?? {}), [system]: severity } };
      // A weapon critical: a weapon of the target's disabled (destroyed from severity 2).
      if (system === "weapon") {
        const live = Object.entries(struckNow.data?.weapons ?? {}).filter(([, item]) => !item.disabled);
        if (live.length) update.weapons = { ...struckNow.data.weapons, [live[0][0]]: { ...live[0][1], disabled: true } };
      }
      table().records.update(struckNow.id, { data: rs.derive({ ...struckNow.data, ...update }) }, table().seat, { replace: true });
      critical = { roll: where, system, severity };
      table().say(`[CRITICAL HIT] ${target.name}: ${label} (2d6 = ${where}), severity ${severity}: ${rs.CRITICAL_WORDS[system](severity)}.`, "Combat", Boolean(target.hidden));
      // A hull critical: its severity in dice of more hull damage.
      if (system === "hull") {
        const more = table().roll(`${severity}d6`, `[SHIP DAMAGE] ${target.name}: hull critical`, "Combat", Boolean(target.hidden));
        await applyWounds(target, more.total, "[SHIP DAMAGE] hull critical", opts);
      }
    }
    if (table().options?.().clearTargets === "action") source.targets = [];
    changed();
    return { hit: true, total: rolled.total, effect, damage: amount, critical, ...(ssdReport ? { ssd: ssdReport } : {}) };
  }

  // The name players know a creature by while unidentified (its token's, FG's nonid_name), else "".
  function unidentifiedName(entry) {
    try {
      const map = table().map;
      if (!map?.scene?.()) return "";
      const token = map.tokens().find((item) => item.id === entry.tokenId) ?? map.tokens().find((item) => entry.recordId && item.recordId === entry.recordId);
      return String(token?.unidentified ?? "");
    } catch {
      return "";
    }
  }

  // Melee reach (in scene distance units, usually feet) for a melee attack on a tactical map.
  // Medium/Small/Tiny: 1 square (5 ft, adjacent); Large ("L" or 2x2 token): 2 squares (10 ft);
  // Huge: 3 squares (15 ft); Gargantuan/Colossal: 4 squares (20 ft). Reach weapons add +1 square (+5 ft).
  const REACH_WEAPON = /\b(spear|longspear|pike|halberd|glaive|guisarme|ranseur|lance|polearm|whip|trident|pole\s*axe|bardiche|bill|fauchard|lucern|partisan|spetum|voulge|naginata|javelin)\b/i;
  function meleeReachUnits(plan, source, attackerToken, step) {
    const sizeText = String(record(source)?.data?.size ?? "").trim().toLowerCase();
    let baseSquares = Math.max(1, Math.round(Number(attackerToken?.squares) || 1));
    if (/^(gargantuan|colossal|g|c)$/.test(sizeText)) baseSquares = Math.max(baseSquares, 4);
    else if (/^(huge|h)$/.test(sizeText)) baseSquares = Math.max(baseSquares, 3);
    else if (/^(large|l)$/.test(sizeText)) baseSquares = Math.max(baseSquares, 2);
    let reach = baseSquares * step;
    const text = [plan.name, plan.properties, plan.item?.properties, plan.item?.notes, plan.item?.range, plan.reach].filter(Boolean).join(" ");
    const explicit = /\breach\s*[:=]?\s*(\d+)\b/i.exec(text);
    if (explicit) reach = Math.max(reach, Number(explicit[1]) || reach);
    else if (/\breach\b/i.test(text) || REACH_WEAPON.test(String(plan.name ?? ""))) reach += step;
    return reach;
  }
  function checkMeleeReach(plan, source) {
    if (plan.type !== "melee" || !source) return;
    const map = table().map;
    const scene = map?.scene?.();
    if (!scene) return;
    const targets = (source.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id)).filter(Boolean);
    if (!targets.length) return;
    const tokens = map.tokens();
    const tokenOf = (entry) => tokens.find((token) => token.id === entry.tokenId) ?? tokens.find((token) => entry.recordId && token.recordId === entry.recordId);
    const attackerToken = tokenOf(source);
    if (!attackerToken) return;
    const step = Math.max(1, Number(scene.grid?.distance) || 5);
    const units = String(scene.grid?.units || "ft").trim() || "ft";
    const reach = meleeReachUnits(plan, source, attackerToken, step);
    for (const target of targets) {
      const targetToken = tokenOf(target);
      if (!targetToken) continue;
      const gapSquares = shipDistance(source, target);
      if (gapSquares === null) continue;
      const dist = (gapSquares + 1) * step;
      if (dist > reach) {
        const message = `${plan.actor}'s ${plan.name} cannot reach ${target.name} (${dist} ${units} away; melee reach ${reach} ${units}).`;
        table().say(message, "Combat");
        throw new Error(message);
      }
      if (typeof map.canReach === "function" && !map.canReach(attackerToken, targetToken)) {
        const message = `${plan.actor}'s ${plan.name} is blocked by a wall or closed door from reaching ${target.name}.`;
        table().say(message, "Combat");
        throw new Error(message);
      }
    }
  }

  // The squares between two creatures' tokens on the open map (null: one has none).
  function shipDistance(a, b) {
    const map = table().map;
    if (!map?.scene?.()) return null;
    const tokens = map.tokens();
    const tokenOf = (entry) => tokens.find((token) => token.id === entry.tokenId) ?? tokens.find((token) => entry.recordId && token.recordId === entry.recordId);
    const [one, two] = [tokenOf(a), tokenOf(b)];
    if (!one || !two) return null;
    const [p, q] = [map.squareOf(one), map.squareOf(two)];
    // Edge to edge: a big ship's token is several squares across.
    const gap = (from, size, to, other) => Math.max(0, Math.max(to - (from + size), from - (to + other)));
    return Math.max(gap(p.col, one.squares ?? 1, q.col, two.squares ?? 1), gap(p.row, one.squares ?? 1, q.row, two.squares ?? 1));
  }
  function shipView(ship, seat) {
    const data = ship.data ?? {};
    const nameOf = (id) => (id ? table().records.get(id)?.name ?? "" : "");
    const ownerOf = (id) => (id ? table().records.get(id)?.owner ?? "" : "");
    return {
      record: ship.id,
      thrust: num(data.thrust, 0),
      criticals: data.criticals ?? {},
      weapons: Object.entries(data.weapons ?? {}).map(([key, weapon]) => ({ key, name: weapon.name, damage: weapon.damage, range: weapon.range, gunner: weapon.gunner ?? "", gunnerName: nameOf(weapon.gunner), mine: seat.role === "player" && ownerOf(weapon.gunner) === seat.name, disabled: Boolean(weapon.disabled) })),
    };
  }

  // --- Traveller ----------------------------------------------------------------
  // A Traveller's weapon (its sheet's attacks, worked out from its current
  // characteristics) or an NPC's (its weapons, by their place in the list).
  function weaponMgt(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const attacks = rm.derive(linked.data).attacks;
      const attack = attacks[key] ?? Object.values(attacks).find((item) => item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon.");
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, ap: attack.ap, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attacks = rm.npcStats(record(entry)?.data ?? {}).attacks;
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, ap: attack.ap, entry };
  }

  // --- Cairn -------------------------------------------------------------------
  // Damage that got past Armor (or healing, negative): HP first, then STR;
  // a STR save with the new score against Critical Damage; HP to exactly 0
  // from above a Scar (a PC's); STR 0 dead. opts.by: the attacker's entry
  // (its Critical Damage effect is told when the target fails).
  async function applyCairn(entry, delta, why, opts = {}) {
    await rcReady;
    const linked = record(entry);
    const character = linked?.type === "character";
    const before = vitals(entry);
    const wasDown = ["Dead", "Dying", "Stable", "Routed"].includes(health(entry).status);
    if (delta < 0) {
      const wounds = Math.max(0, before.wounds + delta);
      if (character) table().records.update(linked.id, { data: { hp: { wounds } } }, table().seat);
      else entry.wounds = wounds;
      table().say(`${why} -> ${entry.name}: ${-delta} (HP ${before.hp - wounds}/${before.hp})`, "Combat", entry.hidden);
      changed();
      return;
    }
    const { str } = cairnStr(entry);
    const result = rc.applyDamage({ hp: Math.max(0, before.hp - before.wounds), str, armor: 0 }, delta);
    const wounds = before.wounds + result.hpLost;
    if (character) {
      const attributes = structuredClone(linked.data.attributes ?? {});
      attributes.str = { ...(attributes.str ?? {}), score: result.strAfter };
      table().records.update(linked.id, { data: { hp: { wounds }, attributes } }, table().seat);
    } else {
      entry.wounds = wounds;
      entry.strLoss += result.strLoss;
    }
    const parts = [`HP ${result.hpAfter}/${before.hp}`, ...(result.strLoss ? [`STR -${result.strLoss} (now ${result.strAfter})`] : [])];
    table().say(`${why} -> ${entry.name}: ${result.dealt}${entry.faction === "friend" || character ? ` (${parts.join(", ")})` : ""}`, "Combat", entry.hidden);
    // A PC's HP taken to exactly 0: a Scar, by the HP lost.
    if (character && result.scar) await require("./cairn.cjs").scarCairn(table(), linked, result.scar, "Combat");
    if (result.dead) table().say(`${entry.name} ${character ? "dies" : record(entry)?.data?.detachment ? "is destroyed" : "dies"} (STR 0).`, "Combat", entry.hidden);
    else if (result.save) {
      const rolled = table().dice.roll("1d20");
      const die = rolled.terms?.[0]?.rolls?.[0] ?? rolled.total;
      const passed = rc.saveResult(die, result.strAfter);
      table().postRoll(rolled, `[SAVE] ${entry.name}: STR ${result.strAfter} against Critical Damage [${passed ? "SUCCESS" : "FAILURE"} ${die} vs ${result.strAfter}]`, "Combat", Boolean(entry.hidden), { result: passed ? "SUCCESS" : "FAILURE", by: entry.name, against: result.strAfter });
      const doomed = character && num(table().records.get(linked.id)?.data?.doomed, 0);
      if (doomed) {
        // Doomed (Scar 12): a failed save is a horrible death; a pass, 3d6 for max HP.
        const data = structuredClone(table().records.get(linked.id).data);
        data.doomed = 0;
        if (!passed) {
          data.attributes.str.score = 0;
          table().say(`${entry.name} was Doomed, and dies horribly.`, "Combat");
        } else {
          const roll = table().roll("3d6", `[SCAR] Doomed: ${entry.name} survives`, "Combat");
          table().say(`${entry.name} cheats death: ${rc.applyGrowth(data, { to: "hp", how: "higher", value: roll.total })}.`, "Combat");
        }
        table().records.update(linked.id, { data: rc.derive(data) }, table().seat, { replace: true });
      } else if (!passed) {
        if (character) {
          table().records.update(linked.id, { data: { critical: "dying" } }, table().seat);
          table().say(`[CRITICAL DAMAGE] ${entry.name} can do nothing but crawl weakly, grasping for life: aid (bandages) stabilizes; untreated, death within the hour.`, "Combat", entry.hidden);
        } else {
          entry.critical = record(entry)?.data?.detachment ? "routed" : "dead";
          table().say(`[CRITICAL DAMAGE] ${entry.name} ${entry.critical === "routed" ? "is routed: the detachment breaks up" : "is defeated"}.`, "Combat", entry.hidden);
        }
        // The attacker's own Critical Damage effect ("The Night Cat begins to eat the target").
        const special = String(record(opts.by)?.data?.critical ?? "").trim();
        if (special) table().say(`[CRITICAL DAMAGE] ${opts.by.name}: ${special}`, "Combat", Boolean(opts.by.hidden));
      }
    }
    changed();
    const now = health(entry).status;
    // Morale: enemies (not PCs) at their first casualty and at half; a lone foe at 0 HP.
    if (!character && entry.faction !== "friend") {
      const side = state.entries.filter((item) => item.faction === entry.faction && record(item)?.type !== "character");
      if (!wasDown && ["Dead", "Routed"].includes(now)) await moraleCheck(entry.faction, false);
      else if (side.length === 1 && result.hpAfter === 0 && before.hp - before.wounds > 0 && now !== "Dead") await moraleRoll(entry, "a lone foe at 0 HP");
    }
  }
  // A creature's WIL save to stand (a detachment's or a lone foe's own; a group with a leader may use the leader's WIL).
  async function moraleRoll(entry, why, wil = null) {
    const linked = record(entry);
    const score = wil ?? (rc ? rc.npcStats(linked?.data ?? {}).wil : 10);
    const rolled = table().dice.roll("1d20");
    const die = rolled.terms?.[0]?.rolls?.[0] ?? rolled.total;
    const stands = rc.saveResult(die, score);
    table().postRoll(rolled, `[MORALE] ${entry.name}: WIL ${score} (${why}) [${stands ? "SUCCESS" : "FAILURE"} ${die} vs ${score}]`, "Combat", Boolean(entry.hidden), { result: stands ? "STANDS" : "FLEES", by: entry.name, against: score });
    if (!stands && !hasCondition(entry, "Fleeing")) entry.effects.push(cleanEffect({ label: "Fleeing", duration: 0 }));
    changed();
    return { name: entry.name, stands, roll: die, wil: score };
  }
  // The side's morale when it is due (or now, forced): each one still standing saves WIL.
  async function moraleCheck(faction, force) {
    const side = state.entries.filter((item) => item.faction === faction && record(item)?.type !== "character");
    const fallen = side.filter((item) => ["Dead", "Routed"].includes(health(item).status)).length;
    const done = (moraleDone[faction] ??= {});
    const due = force ? ["asked"] : rc.moraleDue({ size: side.length, fallen, done });
    const out = [];
    for (const which of due) {
      if (which !== "asked") done[which] = true;
      const why = which === "first" ? "the first casualty" : which === "half" ? "half their number fallen" : "the GM asks";
      for (const item of side.filter((member) => !["Dead", "Routed", "Fleeing"].includes(health(member).status))) out.push(await moraleRoll(item, why));
    }
    return out;
  }
  function weaponCairn(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const attack = linked.data.attacks?.[key] ?? (key === "unarmed" ? { name: "Unarmed", damage: "d4" } : null);
      if (!attack) throw new Error("No such weapon: ready it (on the body or in hand) first.");
      return { actor: linked.name, name: String(attack.name), damage: String(attack.damage), blast: num(attack.blast, 0), ignoresArmor: num(attack.ignoresarmor, 0), entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attacks = rc.npcStats(record(entry)?.data ?? {}).attacks;
    const attack = attacks.find((item) => item.key === String(key)) ?? attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    return { actor: entry.name, name: attack.name, damage: attack.damage, blast: attack.blast, ignoresArmor: attack.ignoresarmor, entry };
  }
  // An attack: it always hits. Its die (impaired d4, enhanced d12; a
  // detachment's attacks on individuals are enhanced and blast, an
  // individual's on a detachment impaired unless blast), less the target's
  // Armor. A blast rolls for each target; else the first target only.
  async function attackCairn(plan, from, { mode = "" } = {}) {
    await rcReady;
    const source = plan.entry;
    const status = source ? health(source).status : "";
    if (["Dead", "Dying", "Stable", "Routed"].includes(status)) throw new Error(`${source.name} is ${status.toLowerCase()} and cannot attack.`);
    const sourceDetachment = source && record(source)?.type !== "character" && num(record(source)?.data?.detachment, 0);
    const blast = Boolean(plan.blast) || Boolean(sourceDetachment);
    const all = targetsOf(source);
    const targets = blast ? all : all.slice(0, 1);
    const results = [];
    const modeFor = (target) => {
      if (mode === "impaired" || mode === "enhanced") return mode;
      if (sourceDetachment && !num(record(target)?.data?.detachment, 0)) return "enhanced";
      if (!blast && target && record(target)?.type !== "character" && num(record(target)?.data?.detachment, 0)) return "impaired";
      return "";
    };
    if (targets.length === 0) {
      const formula = rc.damageFormula(plan.damage, modeFor(null));
      const roll = table().roll(formula, `[ATTACK] ${plan.name} (${formula}${blast ? ", blast" : ""})`, from, false, { result: "NO TARGET", by: plan.actor });
      results.push({ total: roll.total, target: null });
      return results;
    }
    let shared = null;
    for (const target of targets) {
      const how = modeFor(target);
      const formula = rc.damageFormula(plan.damage, how);
      // A blast rolls for each target; one target, one roll.
      const rolled = !blast && shared ? shared : table().act(formula, "damage");
      shared = rolled;
      const armor = plan.ignoresArmor ? 0 : Math.min(rc.MAX_ARMOR, Math.max(0, vitals(target).ac));
      const dealt = Math.max(0, rolled.total - armor);
      table().postRoll(rolled, `[ATTACK] ${plan.name} (${formula}${how ? `, ${how}` : ""}${blast ? ", blast" : ""}) [DAMAGE ${rolled.total}${armor ? ` - ${armor} Armor = ${dealt}` : ""}] -> [at ${target.name}]`, from, Boolean(target.hidden), { result: dealt > 0 ? "HIT" : "ARMOR", by: plan.actor, target: target.name });
      if (dealt > 0) await applyCairn(target, dealt, `[DAMAGE] ${plan.name}`, { by: source });
      else table().say(`[DAMAGE] ${plan.name} -> ${target.name}: stopped by Armor`, "Combat", Boolean(target.hidden));
      results.push({ target: target.name, total: rolled.total, armor, damage: dealt, mode: how || "normal" });
    }
    if (source && table().options?.().clearTargets === "action") source.targets = [];
    changed();
    return results;
  }
  // Several attackers on one foe: every damage die rolled, the single highest kept.
  async function attackTogetherCairn(ids, targetId, seat, from) {
    mustGM(seat);
    await rcReady;
    const target = find(targetId);
    const rolls = [];
    for (const id of ids) {
      const entry = find(id);
      const linked = record(entry);
      const plan = linked?.type === "character" ? weaponCairn({ recordId: linked.id }, Object.keys(linked.data.attacks ?? {}).find((key) => key !== "unarmed") ?? "unarmed", seat) : weaponCairn({ entryId: entry.id }, "0", seat);
      if (["Dead", "Dying", "Stable", "Routed"].includes(health(entry).status)) continue;
      const formula = rc.damageFormula(plan.damage, num(record(target)?.data?.detachment, 0) && !plan.blast ? "impaired" : "");
      const rolled = table().roll(formula, `[ATTACK] ${entry.name}: ${plan.name} (${formula}) -> [at ${target.name}]`, from, Boolean(target.hidden), { by: entry.name, target: target.name });
      rolls.push({ name: entry.name, weapon: plan.name, total: rolled.total, ignoresArmor: plan.ignoresArmor });
    }
    if (rolls.length === 0) throw new Error("No one able to attack.");
    const best = rolls.reduce((top, item) => (item.total > top.total ? item : top), rolls[0]);
    const armor = best.ignoresArmor ? 0 : Math.min(rc.MAX_ARMOR, Math.max(0, vitals(target).ac));
    const dealt = Math.max(0, best.total - armor);
    table().say(`[DAMAGE] Together at ${target.name}: the highest is ${best.total} (${best.name}'s ${best.weapon})${armor ? `, - ${armor} Armor` : ""}.`, "Combat", Boolean(target.hidden));
    if (dealt > 0) await applyCairn(target, dealt, `[DAMAGE] ${best.weapon}`, { by: find(ids.find((id) => find(id).name === best.name)) });
    changed();
    return { rolls, kept: best.total, damage: dealt };
  }
  // A save in a fight: d20 at or under STR (now), DEX or WIL.
  async function saveCairnEntry(entry, stat, from) {
    await rcReady;
    const key = require("./cairn.cjs").statKey(stat);
    if (!rc.STATS.includes(key)) throw new Error("Save which: str, dex or wil?");
    const linked = record(entry);
    const score = key === "str" ? cairnStr(entry).str : linked?.type === "character" ? num(linked.data?.attributes?.[key]?.score, 0) : rc.npcStats(linked?.data ?? {})[key];
    const rolled = table().dice.roll("1d20");
    const die = rolled.terms?.[0]?.rolls?.[0] ?? rolled.total;
    const success = rc.saveResult(die, score);
    table().postRoll(rolled, `[SAVE] ${rc.SHORT[key]} ${score} [${success ? "SUCCESS" : "FAILURE"} ${die} vs ${score}]`, from || entry.name, Boolean(entry.hidden), { result: success ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
    return { name: entry.name, total: die, score, success };
  }

  // --- Apeira Astra -------------------------------------------------------------
  function weaponAstra(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const attack = linked.data.attacks?.[key] ?? (linked.data.inventorylist?.[key] && ra ? ra.weaponAttack(linked.data, linked.data.inventorylist[key]) : null);
      if (!attack) throw new Error("No such weapon.");
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attack = ra.npcAttacks(record(entry)?.data)[key];
    if (!attack) throw new Error("No such attack.");
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, entry };
  }
  async function attackAstra(plan, from) {
    await raReady;
    const source = plan.entry;
    // Down (0 Stamina) is out of the fight; the dead do not act (Traveller: the unconscious neither).
    const state0 = source ? health(source).status : "";
    if (state0 === "Down" || state0 === "Dead" || state0 === "Unconscious") throw new Error(`${source.name} is ${state0.toLowerCase()} and cannot attack.`);
    const atk = plan.bonus + effectBonus(source, "ATK");
    const formula = `2d6${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK")}`;
    const results = [];
    const targets = targetsOf(source);
    // A new attack forgets the last one's hits; with no targets, the next damage lands on whoever is targeted then.
    if (source) source.effectOn = targets.length ? {} : null;
    if (targets.length === 0) {
      const roll = table().roll(formula, `[ATTACK] ${plan.name}`, from, false, { result: "NO TARGET", by: plan.actor });
      results.push({ total: roll.total, hit: null, effect: roll.total - 8 });
    }
    for (const target of targets) {
      const rolled = table().act(formula, "attack");
      const effect = rolled.total - 8;
      const hit = effect >= 0;
      const armour = Math.max(0, vitals(target).ac - num(plan.ap, 0));
      table().postRoll(rolled, `[ATTACK] ${plan.name} [${hit ? "HIT" : "MISS"} ${rolled.total} vs 8, Effect ${effect >= 0 ? "+" : ""}${effect}]${hit && armour ? ` [ARMOUR ${armour}${plan.ap ? `, AP ${plan.ap}` : ""}]` : ""} -> [at ${target.name}]`, from, Boolean(target.hidden), { result: hit ? "HIT" : "MISS", by: plan.actor, against: 8, target: target.name });
      if (source && hit) source.effectOn[target.id] = effect;
      results.push({ target: target.name, total: rolled.total, hit, effect });
    }
    changed();
    return results;
  }
  // The damage: the weapon's dice once, then each target hit takes it plus the
  // attack's Effect, less its armour.
  async function damageAstra(plan, from, opts) {
    const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG");
    const formula = `${plan.damage.replace(/\s+/g, "")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`;
    const hitOn = plan.entry?.effectOn ?? null;
    const targets = targetsOf(plan.entry).filter((target) => !hitOn || target.id in hitOn);
    const card = newCard("damage", "", plan.name);
    const roll = table().roll(formula, `[DAMAGE] ${plan.name}`, from, false, { by: plan.actor, card: card.id });
    card.total = Math.max(0, roll.total);
    const out = [];
    for (const target of targets) {
      const effect = Math.max(0, num(hitOn?.[target.id], 0));
      // Armour's protection, less the weapon's AP (Traveller).
      const armour = Math.max(0, vitals(target).ac - num(plan.ap, 0));
      const amount = Math.max(0, roll.total + effect - armour);
      if (amount > 0) await landOn(card, target, amount, `[DAMAGE] ${plan.name}${effect ? ` (+${effect} Effect)` : ""}${armour ? ` (-${armour} armour)` : ""}`, opts);
      else table().say(`[DAMAGE] ${plan.name} -> ${target.name}: stopped by armour`, "Combat", Boolean(target.hidden));
      out.push({ target: target.name, damage: amount });
    }
    if (plan.entry) plan.entry.effectOn = null;
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    changed();
    return { total: roll.total, targets: out };
  }
  // A characteristic check in a fight (2d6 + its modifier + cl's shift, against 8).
  // A Traveller NPC's DM: its Endurance, Strength or Dexterity as the damage has left it.
  function mgtNpcDm(entry, linked, key) {
    const scores = rm.npcScores(linked?.data);
    if (!scores) return 0;
    const now = rm.PHYSICAL.includes(key) ? rm.physicalNow(scores, vitals(entry).wounds)[key] : scores[key];
    return rm.dm(now ?? 7);
  }
  async function saveAstra(entry, stat, shift, from) {
    await Promise.all([raReady, rmReady]);
    const linked = record(entry);
    const rules = mgtOn() ? rm : ra;
    const key = mgtOn() ? String(stat ?? "").toLowerCase().slice(0, 3) : String(stat ?? "").toLowerCase();
    // Traveller: a character's DM from its current characteristic (a wounded Strength is weaker).
    const modifier = linked?.type === "character" ? num((mgtOn() ? rm.derive(linked.data) : linked.data)?.characteristics?.[key]?.dm, 0) : mgtOn() ? mgtNpcDm(entry, linked, key) : num(ra.dm(linked?.data?.characteristics?.[key]?.score ?? 7), 0);
    const total = modifier + num(shift, 0) + effectBonus(entry, "SAVE");
    const rolled = table().act(`2d6${total ? `${total > 0 ? "+" : ""}${total}` : ""}`, "check");
    const success = rolled.total >= 8;
    table().postRoll(rolled, `[CHECK] ${rules.STAT_NAMES[key] ?? key} [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs 8]`, from || entry.name, Boolean(entry.hidden), { result: success ? "SUCCESS" : "FAILURE", by: entry.name, against: 8 });
    return { total: rolled.total, success };
  }

  // --- D&D 3.5E ---------------------------------------------------------------
  // A creature's attack: a character's weapon (its sheet's attacks: every
  // iterative bonus, damage, threat range and multiplier) or an NPC's (its
  // block's attacks, by their place in the list, or by name).
  const splitDamage = (text) => /^(\d*d\d+)([+-]\d+)?$/.exec(String(text ?? "").replace(/\s+/g, ""));
  function weapon35(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const data = r35.derive(linked.data);
      const attack = data.attacks?.[key] ?? Object.values(data.attacks ?? {}).find((item) => item.item === key || item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon.");
      const dice = splitDamage(attack.damage);
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonuses[0], bonuses: attack.bonuses, damage: dice ? dice[1] : attack.damage, damageBonus: dice?.[2] ? Number(dice[2]) : 0, crit: attack.crit, dmgtype: attack.dmgtype, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attacks = r35.npcStats(record(entry)?.data ?? {}).attacks;
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    const dice = splitDamage(attack.damage);
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonuses[0] ?? 0, bonuses: attack.bonuses, damage: dice ? dice[1] : attack.damage, damageBonus: dice?.[2] ? Number(dice[2]) : 0, crit: attack.crit, dmgtype: "", entry };
  }
  // One attack roll per target (or, a full attack, one per iterative bonus at
  // the first target): a natural 20 hits, a natural 1 misses; a threat (the
  // weapon's range) that hits is confirmed by a second roll against the same
  // AC; the damage roll that follows multiplies for a confirmed critical.
  async function attack35(plan, from, { full = false } = {}) {
    await r35Ready;
    const source = plan.entry;
    mustAct(source);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = targetsOf(source);
    const bonuses = full ? plan.bonuses ?? [plan.bonus] : [plan.bonus];
    const range = num(plan.crit?.range, 20);
    const mult = Math.max(2, num(plan.crit?.mult, 2));
    const formulaFor = (bonus, target) => {
      const atk = bonus + effectBonus(source, "ATK", target);
      return `1d20${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK", target)}`;
    };
    const results = [];
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      for (const [index, bonus] of bonuses.entries()) {
        const roll = table().roll(formulaFor(bonus, null), `[ATTACK]${kind} ${plan.name}${bonuses.length > 1 ? ` #${index + 1}` : ""}`, from, false, { result: "NO TARGET", by: plan.actor });
        results.push({ total: roll.total, hit: null, natural: natural(roll) });
      }
      changed();
      return results;
    }
    // A full attack goes at the first target; a single attack at each target.
    const swings = full ? bonuses.map((bonus) => ({ bonus, target: targets[0] })) : targets.map((target) => ({ bonus: plan.bonus, target }));
    for (const [index, { bonus, target }] of swings.entries()) {
      const ac = vitals(target).ac + effectBonus(target, "AC");
      const rolled = table().act(formulaFor(bonus, target), "attack");
      const die = natural(rolled);
      const hit = die === 20 || (die !== 1 && rolled.total >= ac);
      let crit = false;
      let confirm = null;
      if (hit && die >= range) {
        confirm = table().act(formulaFor(bonus, target), "attack");
        const confirmDie = natural(confirm);
        crit = confirmDie === 20 || (confirmDie !== 1 && confirm.total >= ac);
      }
      const verdict = crit ? `CRITICAL HIT x${mult}` : die === 1 ? "AUTOMATIC MISS" : hit ? (confirm ? "HIT (threat not confirmed)" : "HIT") : "MISS";
      const label = `[ATTACK]${kind} ${plan.name}${full && swings.length > 1 ? ` #${index + 1}` : ""} [AC ${ac}] [${verdict} ${rolled.total} vs ${ac}]${confirm ? ` [CONFIRM ${confirm.total}]` : ""} -> [at ${target.name}]`;
      postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: crit ? "CRITICAL" : hit ? "HIT" : "MISS", by: plan.actor, against: ac, target: target.name }, plan.entry, target);
      if (source) {
        const now = crit ? { crit: mult } : hit ? "hit" : "miss";
        // A full attack's hits on one target add up: each hit is its own damage roll.
        const before = source.hitOn[target.id];
        source.hitOn[target.id] = full ? [...(Array.isArray(before) ? before : []), now] : now;
      }
      results.push({ target: target.name, total: rolled.total, ac, hit, crit, natural: die, ...(confirm ? { confirm: confirm.total } : {}) });
    }
    dropMissed(source, new Set(swings.map((swing) => swing.target.id)).size);
    changed();
    return results;
  }
  // Damage after an attack: on each target it hit (each hit of a full attack
  // its own roll), a confirmed critical rolled as many times as its multiplier
  // (dice and bonuses alike); at least 1. With no attack since the last
  // damage, it lands once on every target.
  async function damage35(plan, from, opts) {
    mustAct(plan.entry);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const baseFor = (target) => {
      const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG", target);
      return `${plan.damage.replace(/\s+/g, "")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}${effectDice(plan.entry, "DMG", target)}`;
    };
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    if (plan.entry) plan.entry.hitOn = null;
    const rolls = [];
    let total = 0;
    const rollOne = async (target, crit) => {
      const base = baseFor(target);
      // A critical multiplies the weapon's damage and bonuses; extra dice from effects (a flaming weapon's 1d6) once.
      const extra = effectDice(plan.entry, "DMG", target);
      const core = extra && base.endsWith(extra) ? base.slice(0, -extra.length) : base;
      const formula = crit ? `${Array(crit).fill(core).join("+")}${core === base ? "" : extra}` : base;
      // A damage card for the roll (FG's: x2, half, none), as 5E's.
      const card = newCard("damage", plan.dmgtype, plan.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${plan.name}${crit ? ` [CRITICAL x${crit}]` : ""}${plan.dmgtype ? ` [TYPE: ${plan.dmgtype}]` : ""}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
      const amount = Math.max(1, roll.total);
      total += amount;
      card.total = amount;
      if (target) await landOn(card, target, amount, `[DAMAGE] ${plan.name}${crit ? " [CRITICAL]" : ""}`, opts);
      else publish(card);
      rolls.push({ target: target?.name ?? null, amount, crit: Boolean(crit) });
    };
    if (all.length === 0) await rollOne(null, 0);
    const missed = [];
    for (const target of all) {
      const hits = hitOn ? [].concat(hitOn[target.id] ?? "miss") : ["hit"];
      const landed = hits.filter((hit) => hit !== "miss");
      if (landed.length === 0) {
        missed.push(target.name);
        table().say(`[DAMAGE]${kind} ${plan.name} -> ${target.name}: the attack missed`, "Combat", Boolean(target.hidden));
      }
      for (const hit of landed) await rollOne(target, typeof hit === "object" ? hit.crit : 0);
    }
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    changed();
    return { total, rolls, targets: [...new Set(rolls.map((roll) => roll.target).filter(Boolean))], missed };
  }
  // A saving throw: Fortitude, Reflex or Will (or the ability each uses), d20 +
  // its bonus + SAVE effects against a DC; a natural 20 always saves, a 1 fails.
  async function save35(entry, statIn, dcIn, from, castName) {
    await r35Ready;
    const stat = String(statIn ?? "").toLowerCase();
    const save = r35.SAVES[stat] ? stat : Object.entries(r35.SAVES).find(([, ability]) => ability === stat)?.[0] ?? { fort: "fortitude", ref: "reflex" }[stat];
    if (!save) throw new Error("Pick a save: fortitude, reflex or will.");
    const dc = Math.max(0, Math.round(num(dcIn, 0)));
    const linked = record(entry);
    const base = linked?.type === "character" ? num(r35.derive(linked.data).saves[save].total, 0) : linked ? num(r35.npcStats(linked.data).saves[save], 0) : 0;
    const modifier = base + effectBonus(entry, "SAVE");
    const rolled = table().act(`1d20${modifier ? `${modifier > 0 ? "+" : ""}${modifier}` : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    const die = natural(rolled);
    const success = dc > 0 ? die === 20 || (die !== 1 && rolled.total >= dc) : null;
    const name = r35.SAVE_NAMES[save];
    const label = `[SAVE] ${castName ? `${castName} (${name})` : name}${dc ? ` [DC ${dc}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${dc}]` : ""}`;
    table().postRoll(rolled, label, from ?? entry.name, Boolean(entry.hidden), { ...(dc ? { result: success ? "SAVED" : "FAILED" } : {}), by: entry.name });
    return { name: entry.name, success, total: rolled.total, dc, save };
  }

  // --- AD&D 2E ----------------------------------------------------------------
  // A creature's attacks: a character's weapons (its sheet's: THAC0, to-hit,
  // damage to Small/Medium and to Large) or an NPC's (its block's attacks, by
  // their place in the list, or by name). A full round: an NPC's every attack
  // (claw, claw, bite), a character's weapon as often as its rate (a warrior's
  // 3/2: twice every other round).
  function weapon2e(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const data = r2e.derive(linked.data);
      // A plain attack (the sheet's THAC0): d20 and nothing else, no weapon's modifiers; a punch's damage if it lands.
      const basic = key === "basic" ? { name: "Attack", tohit: 0, damage: data.attacks?.unarmed?.damage ?? "1d2", damagelarge: data.attacks?.unarmed?.damagelarge ?? "1d2", type: "melee", dmgtype: "B" } : null;
      const attack = basic ?? data.attacks?.[key] ?? Object.values(data.attacks ?? {}).find((item) => item.item === key || item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon.");
      const swing = { name: attack.name, tohit: attack.tohit, damage: attack.damage, damagelarge: attack.damagelarge, type: attack.type, dmgtype: attack.dmgtype ?? "" };
      const times = attack.rate === "2/1" ? 2 : attack.rate === "3/2" && state.round % 2 === 0 ? 2 : 1;
      return { actor: linked.name, name: attack.name, type: attack.type, thaco: data.thaco, swing, swings: Array(times).fill(swing), damage: attack.damage, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const stats = r2e.npcStats(record(entry)?.data ?? {});
    const attacks = stats.attacks.length ? stats.attacks : [{ name: "Attack", tohit: 0, damage: "1d6", damagelarge: "1d6", type: "melee" }];
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    const swingOf = (item) => ({ name: item.name, tohit: item.tohit, damage: item.damage, damagelarge: item.damagelarge, type: item.type, dmgtype: item.dmgtype ?? "", npc: true });
    return { actor: entry.name, name: attack.name, type: attack.type, thaco: entry.recordId ? stats.thaco : num(entry.thaco, 20), swing: swingOf(attack), swings: attacks.map(swingOf), damage: attack.damage, entry };
  }
  // A target's size for a weapon's damage: a creature's block says Large (L, H, G); characters are Small or Medium.
  function large2e(target) {
    const linked = record(target);
    return linked && linked.type !== "character" ? r2e.isLarge(linked.data?.size) : false;
  }
  // One roll per target (a full round: each attack at the first target): d20
  // + to-hit + ATK effects against THAC0 - AC (AC effects lower the AC); a
  // natural 20 hits, a natural 1 misses.
  async function attack2e(plan, from, { full = false } = {}) {
    await r2eReady;
    const source = plan.entry;
    mustAct(source);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = targetsOf(source);
    const formulaFor = (swing, target) => {
      // GRANTATK: a krit left the target open (+2 to the next attack against it).
      const atk = num(swing.tohit, 0) + effectBonus(source, "ATK", target) + (target ? effectBonus(target, "GRANTATK") : 0);
      return `1d20${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK", target)}`;
    };
    const swingsFor = full ? plan.swings : [plan.swing];
    const results = [];
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      for (const [index, swing] of swingsFor.entries()) {
        const roll = table().roll(formulaFor(swing, null), `[ATTACK]${kind} ${swing.name}${swingsFor.length > 1 ? ` #${index + 1}` : ""} [THAC0 ${plan.thaco}]`, from, false, { result: "NO TARGET", by: plan.actor });
        const krit = natural(roll) === 1 ? await resolveKrit2e("fumble", source, null, swing) : null;
        results.push({ total: roll.total, hit: null, natural: natural(roll), ...(krit ? { krit } : {}) });
      }
      changed();
      return results;
    }
    const rounds = full ? swingsFor.map((swing) => ({ swing, target: targets[0] })) : targets.map((target) => ({ swing: plan.swing, target }));
    for (const [index, { swing, target }] of rounds.entries()) {
      const ac = vitals(target).ac - effectBonus(target, "AC");
      const need = plan.thaco - ac;
      const rolled = table().act(formulaFor(swing, target), "attack");
      const die = natural(rolled);
      const hit = die === 20 || (die !== 1 && rolled.total >= need);
      const verdict = die === 20 ? "AUTOMATIC HIT" : die === 1 ? "AUTOMATIC MISS" : hit ? "HIT" : "MISS";
      const label = `[ATTACK]${kind} ${swing.name}${full && rounds.length > 1 ? ` #${index + 1}` : ""} [THAC0 ${plan.thaco}] [AC ${ac}] [${verdict} ${rolled.total} vs ${need}] -> [at ${target.name}]`;
      postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: hit ? "HIT" : "MISS", by: plan.actor, against: need, target: target.name }, plan.entry, target);
      if (source) {
        const now = hit ? { name: swing.name, damage: swing.damage, damagelarge: swing.damagelarge } : "miss";
        const before = source.hitOn[target.id];
        source.hitOn[target.id] = [...(Array.isArray(before) ? before : []), now];
      }
      const krit = die === 20 && hit ? await resolveKrit2e("crit", source, target, swing) : die === 1 ? await resolveKrit2e("fumble", source, target, swing) : null;
      results.push({ target: target.name, total: rolled.total, ac, need, hit, natural: die, ...(krit ? { krit } : {}) });
    }
    changed();
    return results;
  }
  // Damage after an attack: each hit its own roll, the weapon's damage to the
  // target's size (Large, or Small and Medium) + DMG effects, at least 1. With
  // no attack since the last damage, it lands once on every target.
  async function damage2e(plan, from, opts) {
    await r2eReady;
    mustAct(plan.entry);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    if (plan.entry) plan.entry.hitOn = null;
    const rolls = [];
    let total = 0;
    await kritsReady;
    const rollOne = async (target, swing) => {
      const big = target ? large2e(target) : false;
      const dice = String((big ? swing.damagelarge : swing.damage) || swing.damage).replace(/\s+/g, "");
      const bonus = effectBonus(plan.entry, "DMG", target);
      let formula = `${dice}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}${effectDice(plan.entry, "DMG", target)}`;
      // A critical's mark (maximum damage, an extra die) changes the next hit's roll and is used up.
      let tag = "";
      const mark = plan.entry?.effects.find((effect) => krits.isMark(effect.label));
      if (mark) {
        const marked = krits.markedFormula(dice, bonus, mark.label);
        if (marked) [formula, tag] = [marked.formula, ` ${marked.tag}`];
        plan.entry.effects = plan.entry.effects.filter((effect) => effect !== mark);
      }
      const card = newCard("damage", swing.dmgtype ?? plan.dmgtype ?? "", swing.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${swing.name}${target ? ` [${big ? "LARGE" : "S/M"}] -> [at ${target.name}]` : ""}${tag}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
      const amount = Math.max(1, roll.total);
      total += amount;
      card.total = amount;
      if (target) await landOn(card, target, amount, `[DAMAGE] ${swing.name}`, opts);
      else publish(card);
      rolls.push({ target: target?.name ?? null, amount, large: big });
    };
    if (all.length === 0) await rollOne(null, plan.swing);
    const missed = [];
    for (const target of all) {
      const hits = hitOn ? [].concat(hitOn[target.id] ?? "miss") : [plan.swing];
      const landed = hits.filter((hit) => hit !== "miss");
      if (landed.length === 0) {
        missed.push(target.name);
        table().say(`[DAMAGE]${kind} ${plan.name} -> ${target.name}: the attack missed`, "Combat", Boolean(target.hidden));
      }
      for (const hit of landed) await rollOne(target, hit);
    }
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    changed();
    return { total, rolls, targets: [...new Set(rolls.map((roll) => roll.target).filter(Boolean))], missed };
  }
  // A saving throw: d20 + the modifier given + SAVE effects, at or above the
  // creature's number for that save.
  async function save2e(entry, statIn, modIn, from, castName) {
    await r2eReady;
    const save = r2e.saveKey(statIn);
    const linked = record(entry);
    const target = linked?.type === "character" ? num(r2e.derive(linked.data).saves[save].total, 20) : linked ? num(r2e.npcStats(linked.data).saves[save], 20) : r2e.savesFor("warrior", 1)[save];
    const modifier = Math.round(num(modIn, 0)) + effectBonus(entry, "SAVE");
    const rolled = table().act(`1d20${modifier ? `${modifier > 0 ? "+" : ""}${modifier}` : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    const success = rolled.total >= target;
    const name = r2e.SAVE_NAMES[save];
    const label = `[SAVE] ${castName ? `${castName} (${name})` : name} [NEEDS ${target}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${target}]`;
    table().postRoll(rolled, label, from ?? entry.name, Boolean(entry.hidden), { result: success ? "SAVED" : "FAILED", by: entry.name });
    return { name: entry.name, success, total: rolled.total, target, save };
  }

  // --- Basic Fantasy ---------------------------------------------------------
  // A creature's attacks: a character's ready weapons (its sheet's: the attack
  // bonus + Strength or Dexterity, the weapon's dice + Strength), or a
  // monster's (its block's attacks: claw, claw, bite, each at the attack
  // bonus for its hit dice), by their place in the list or by name.
  function weaponBf(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const data = ob().derive(linked.data);
      const attack = data.attacks?.[key] ?? Object.values(data.attacks ?? {}).find((item) => item.item === key || item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon: ready one on the sheet's Inventory.");
      const swing = { name: attack.name, bonus: attack.bonus, damage: attack.damage, type: attack.type === "missile" ? "ranged" : "melee", ...(attack.thac0 !== undefined ? { thac0: attack.thac0 } : {}) };
      return { actor: linked.name, name: attack.name, type: swing.type, swing, swings: [swing], damage: attack.damage, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const stats = ob().npcStats(record(entry)?.data ?? {});
    const attacks = record(entry) ? stats.attacks : [{ name: "Attack", bonus: num(entry.ab, 1), damage: "1d6" }];
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    const swingOf = (item) => ({ name: item.name, bonus: item.bonus, damage: item.damage, type: "melee", npc: true, ...(item.thac0 !== undefined ? { thac0: item.thac0 } : {}) });
    return { actor: entry.name, name: attack.name, type: "melee", swing: swingOf(attack), swings: attacks.filter((item) => item.damage).map(swingOf), damage: attack.damage, entry };
  }

  function weaponInvestigator(who, key, seat) {
    const entry = who.recordId ? state.entries.find((row) => row.recordId === who.recordId) ?? null : find(who.entryId);
    const linked = who.recordId ? table().records.get(who.recordId) : record(entry);
    if (!linked) throw new Error("There is no investigator or NPC record for this attack.");
    if (who.recordId && seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your investigator.");
    if (!who.recordId) mustGM(seat);
    const data = linked.type === "character" ? ob().derive(linked.data) : linked.data;
    const attacks = data.attacks ?? {};
    const swing = attacks[key] ?? Object.values(attacks)[Number(key)] ?? Object.values(attacks).find((attack) => String(attack.name).toLowerCase() === String(key).toLowerCase());
    if (!swing) throw new Error("No such investigator attack.");
    const damageBonus = data.damageBonus ?? "0";
    return { actor: linked.name, name: swing.name, record: linked, entry, swing, damage: swing.damage, damageBonus };
  }

  function attackInvestigator(plan, from, { difficulty, bonusDice } = {}) {
    mustAct(plan.entry);
    const targets = targetsOf(plan.entry);
    const { rollInvestigator } = require("./packGame.cjs");
    if (plan.entry) plan.entry.hitOn = targets.length ? {} : null;
    const results = (targets.length ? targets : [null]).map((target) => {
      const outcome = rollInvestigator(table(), { score: num(plan.swing.chance, 0), label: `[ATTACK] ${plan.name}`, dc: difficulty, bonus: bonusDice, from, secret: Boolean(target?.hidden), target: target?.name });
      const malfunction = plan.swing.malfunction && outcome.total >= Number(plan.swing.malfunction);
      if (malfunction) table().say(`[MALFUNCTION] ${plan.name}`, from, Boolean(target?.hidden));
      const hit = outcome.success && !malfunction;
      if (target) plan.entry.hitOn[target.id] = hit ? { weapon: plan.name, result: outcome.result, difficulty } : "miss";
      return { ...outcome, hit: target ? hit : null, malfunction: Boolean(malfunction), ...(target ? { opponent: target.name } : {}) };
    });
    changed();
    return results;
  }

  async function damageInvestigator(plan, from, opts) {
    mustAct(plan.entry);
    const { investigatorDamage } = require("../shared/packgame/investigator.mjs");
    const targets = targetsOf(plan.entry);
    const marks = plan.entry?.hitOn;
    const rolls = [];
    for (const target of targets.length ? targets : [null]) {
      const mark = target ? marks?.[target.id] : null;
      if ((target && marks && !mark) || mark === "miss" || (mark && mark.weapon !== plan.name)) continue;
      const extreme = mark?.result === "critical" || (mark?.result === "extreme" && !(plan.swing.impales && Number(mark.difficulty) === 3));
      const formula = investigatorDamage(plan.damage, plan.damageBonus, extreme, plan.swing.impales,
        (dice) => table().roll(dice, `[DAMAGE BONUS] ${plan.name} (halve the result)`, from, Boolean(target?.hidden)).total);
      if (!formula) throw new Error(`Resolve the printed damage for ${plan.name}: ${plan.damage}.`);
      const roll = table().roll(formula, `[DAMAGE] ${plan.name}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden));
      const armor = target ? num(record(target)?.data?.armor, 0) : 0;
      const amount = Math.max(0, Math.floor(roll.total) - armor);
      if (target && amount) await applyWounds(target, amount, `[DAMAGE] ${plan.name}`, opts);
      rolls.push({ target: target?.name ?? null, amount });
    }
    if (plan.entry) {
      plan.entry.hitOn = null;
      if (table().options?.().clearTargets === "action") plan.entry.targets = [];
    }
    changed();
    return { total: rolls.reduce((sum, roll) => sum + roll.amount, 0), rolls };
  }
  // Universal custom ruleset pack combat (profile: "custom", shared/packgame/custom.mjs).
  function weaponCustom(who, key, seat) {
    const game = pgGame();
    const entry = who.entryId ? find(who.entryId) : state.entries.find((item) => item.recordId === who.recordId) ?? null;
    const linked = who.recordId ? table().records.get(who.recordId) : entry ? record(entry) : null;
    if (!linked) throw new Error("There is no character or NPC record for this attack.");
    if (who.recordId && seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
    const data = linked.type === "character" ? ob().derive(linked.data) : linked.data;
    const list = linked.type === "character" ? rpgExpr.getPath(data, game.combat.attack.attacksPath) ?? {} : ob().npcStats(data).attacks;
    const entries = Array.isArray(list) ? list.map((a, i) => [String(i), a]) : Object.entries(list ?? {});
    const found = entries.find(([k, a]) => k === String(key) || String(a?.name ?? "").toLowerCase() === String(key ?? "").toLowerCase())?.[1] ?? entries[Number(key)]?.[1];
    if (!found) throw new Error(`No such attack "${key}".`);
    return { actor: linked.name, name: String(found.name ?? "Attack"), type: String(found.type ?? "melee"), swing: found, damage: String(found.damage ?? "1d6"), damageBonus: num(found.damageBonus, 0), entry, record: linked };
  }
  async function attackCustom(plan, from, attackOptions = {}) {
    await oldReady();
    mustAct(plan.entry);
    const game = pgGame();
    const atkCfg = game.combat.attack;
    const targets = targetsOf(plan.entry);
    const actorData = plan.record?.type === "character" ? ob().derive(plan.record.data) : plan.record?.data ?? {};
    if (plan.entry) plan.entry.hitOn = targets.length ? {} : null;
    const results = [];
    for (const target of targets.length ? targets : [null]) {
      const targetRec = target ? record(target) : null;
      const tVitals = target ? vitals(target) : { ac: 10, hp: 0, wounds: 0 };
      const tAc = tVitals.ac + (target ? (atkCfg.descending ? -1 : 1) * effectBonus(target, "AC") : 0);
      const tArmor = targetRec?.type === "npc" ? ob().npcStats(targetRec.data).armor : tAc;
      const targetCtx = target ? { name: target.name, ac: tAc, armor: tArmor, hp: tVitals.hp, wounds: tVitals.wounds } : { name: "", ac: 10, armor: 0, hp: 0, wounds: 0 };
      const effBonus = effectBonus(plan.entry, "ATK", target) + (target ? effectBonus(target, "GRANTATK") : 0);
      const ask = { bonus: (Number(attackOptions.bonus) || 0) + effBonus, advantage: attackOptions.advantage, dc: attackOptions.dc };
      const rollPlan = rpgCustom.planCustomRoll(actorData, "attack", ask, game, {
        rule: { ...atkCfg, tag: "ATTACK", label: plan.name },
        weapon: plan.swing,
        row: plan.swing,
        target: targetCtx,
      });
      const formula = `${rollPlan.formula}${effectDice(plan.entry, "ATK", target)}`;
      const rolled = table().act(formula, "attack", "", { under: rollPlan.mode === "roll-under" });
      const out = rpgCustom.resolveCustomRoll(rollPlan, rolled);
      const natHit = Number.isFinite(atkCfg.naturalHit) && out.natural === atkCfg.naturalHit;
      const natMiss = Number.isFinite(atkCfg.naturalMiss) && out.natural === atkCfg.naturalMiss;
      const hit = natHit || (!natMiss && out.success);
      const verdict = natHit ? "CRITICAL HIT" : natMiss ? "AUTOMATIC MISS" : out.verdict;
      const words = `${out.summary}${target ? ` -> [at ${target.name}]` : ""}`;
      table().postRoll(rolled, words, from, Boolean(target?.hidden), { result: hit ? "HIT" : "MISS", by: plan.actor, ...(out.target !== undefined ? { against: out.target } : {}), ...(target ? { target: target.name } : {}) });
      if (target && plan.entry) {
        plan.entry.hitOn[target.id] = hit ? { weapon: plan.name, damage: plan.damage, margin: out.margin, critical: natHit, verdict } : "miss";
      }
      results.push({ ...(target ? { target: target.name } : {}), total: out.total, targetNumber: out.target, margin: out.margin, hit: target ? hit : hit, verdict, natural: out.natural });
    }
    changed();
    return results;
  }
  async function damageCustom(plan, from, opts) {
    await oldReady();
    mustAct(plan.entry);
    const game = pgGame();
    const atkCfg = game.combat.attack;
    const dmgCfg = game.combat.damage;
    const targets = targetsOf(plan.entry);
    const marks = plan.entry?.hitOn;
    const actorData = plan.record?.type === "character" ? ob().derive(plan.record.data) : plan.record?.data ?? {};
    const rolls = [];
    for (const target of targets.length ? targets : [null]) {
      const mark = target ? marks?.[target.id] : null;
      if ((target && marks && !mark) || mark === "miss" || (mark && mark.weapon && mark.weapon !== plan.name)) continue;
      const marginAdd = atkCfg.addMarginToDamage && mark && Number.isFinite(mark.margin) ? Math.max(0, mark.margin) : 0;
      const cfgBonus = Math.round(num(rpgExpr.evalExpr(dmgCfg.bonus, { ...actorData, data: actorData, weapon: plan.swing, margin: mark?.margin ?? 0, $tables: game.lookupTables ?? {} }), 0));
      const bonus = num(plan.damageBonus, 0) + cfgBonus + marginAdd + effectBonus(plan.entry, "DMG", target);
      const formula = `${String(plan.damage).replace(/\s+/g, "")}${bonus ? signedNum(bonus) : ""}${effectDice(plan.entry, "DMG", target)}`;
      const card = newCard("damage", plan.swing.dmgtype ?? "", plan.name);
      const roll = table().roll(formula, `[DAMAGE] ${plan.name}${marginAdd ? ` [EFFECT +${marginAdd}]` : ""}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
      let amount = roll.total;
      if (target && dmgCfg.armorSubtracts) {
        const targetRec = record(target);
        const armor = targetRec?.type === "npc" ? ob().npcStats(targetRec.data).armor : vitals(target).ac;
        const ap = Math.max(0, num(plan.swing.ap, 0));
        const effectiveArmor = Math.max(0, armor - ap);
        amount = Math.max(0, amount - effectiveArmor);
      } else {
        amount = Math.max(dmgCfg.minDamage, amount);
      }
      card.total = amount;
      if (target && amount > 0) await landOn(card, target, amount, `[DAMAGE] ${plan.name}`, opts);
      else if (target) table().say(`[DAMAGE] ${plan.name} -> ${target.name}: 0 (absorbed by armor)`, from, Boolean(target.hidden));
      else publish(card);
      rolls.push({ target: target?.name ?? null, amount });
    }
    if (plan.entry) {
      plan.entry.hitOn = null;
      if (table().options?.().clearTargets === "action") plan.entry.targets = [];
    }
    changed();
    return { total: rolls.reduce((sum, r) => sum + r.amount, 0), rolls };
  }
  async function saveCustom(entry, statIn, modIn, from, castName) {
    await oldReady();
    const game = pgGame();
    const linked = record(entry);
    const data = linked?.type === "character" ? ob().derive(linked.data) : linked?.data ?? {};
    const saveKey = String(statIn ?? "").trim().toLowerCase();
    const bonus = Math.round(num(modIn, 0)) + effectBonus(entry, "SAVE");
    const rollRule = game.rolls?.save ?? { die: "1d20", mode: "roll-over", modifier: "mod", target: "10", tag: "SAVE" };
    const plan = rpgCustom.planCustomRoll(data, "save", { key: saveKey, attribute: saveKey, bonus }, game, { rule: rollRule });
    const rolled = table().act(`${plan.formula}${effectDice(entry, "SAVE")}`, castName ? "none" : "save", "", { under: plan.mode === "roll-under" });
    const out = rpgCustom.resolveCustomRoll(plan, rolled);
    table().postRoll(rolled, `${castName ? `${castName}: ` : ""}${out.summary}`, from ?? entry.name, Boolean(entry.hidden), { result: out.success ? "SAVED" : "FAILED", by: entry.name });
    return { name: entry.name, success: out.success, total: out.total, target: out.target, save: saveKey, verdict: out.verdict };
  }
  // One roll per target (a full round: each of a monster's attacks at the
  // first target): d20 + bonus + ATK effects at or above the target's AC +
  // its AC effects; a natural 20 hits, a natural 1 misses.
  async function attackBf(plan, from, { full = false } = {}) {
    await oldReady();
    const source = plan.entry;
    mustAct(source);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = targetsOf(source);
    const formulaFor = (swing, target) => {
      const atk = num(swing.bonus, 0) + effectBonus(source, "ATK", target) + (target ? effectBonus(target, "GRANTATK") : 0);
      return `1d20${atk ? signedNum(atk) : ""}${effectDice(source, "ATK", target)}`;
    };
    const swingsFor = full ? plan.swings : [plan.swing];
    const results = [];
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      for (const [index, swing] of swingsFor.entries()) {
        const roll = table().roll(formulaFor(swing, null), `[ATTACK]${kind} ${swing.name}${swingsFor.length > 1 ? ` #${index + 1}` : ""}`, from, false, { result: "NO TARGET", by: plan.actor });
        results.push({ total: roll.total, hit: null, natural: natural(roll) });
      }
      changed();
      return results;
    }
    const rounds = full ? swingsFor.map((swing) => ({ swing, target: targets[0] })) : targets.map((target) => ({ swing: plan.swing, target }));
    for (const [index, { swing, target }] of rounds.entries()) {
      // A game defined by its books: descending AC (an AC effect lowers it), the roll needed THAC0 - AC; its naturals.
      const game = pgGame();
      const ac = vitals(target).ac + (game?.armorClass.descending ? -1 : 1) * effectBonus(target, "AC");
      const need = game ? rpg.hitNumber(game, { thac0: num(swing.thac0, 20) }, ac) : ac;
      const [autoHit, autoMiss] = game ? [game.attack.naturalHit, game.attack.naturalMiss] : [20, 1];
      const rolled = table().act(formulaFor(swing, target), "attack");
      const die = natural(rolled);
      const hit = die === autoHit || (die !== autoMiss && rolled.total >= need);
      const verdict = die === autoHit ? "AUTOMATIC HIT" : die === autoMiss ? "AUTOMATIC MISS" : hit ? "HIT" : "MISS";
      table().postRoll(rolled, `[ATTACK]${kind} ${swing.name}${full && rounds.length > 1 ? ` #${index + 1}` : ""} [AC ${ac}]${game && game.attack.by === "thac0" ? ` [THAC0 ${num(swing.thac0, 20)}: NEEDS ${need}]` : ""} [${verdict} ${rolled.total} vs ${need}] -> [at ${target.name}]`, from, Boolean(target.hidden), { result: hit ? "HIT" : "MISS", by: plan.actor, against: need, target: target.name });
      if (source) {
        const before = source.hitOn[target.id];
        source.hitOn[target.id] = [...(Array.isArray(before) ? before : []), hit ? { name: swing.name, damage: swing.damage } : "miss"];
      }
      results.push({ target: target.name, total: rolled.total, ac, need, hit, natural: die });
    }
    changed();
    return results;
  }
  // Damage after an attack: each hit its own roll (+ DMG effects), at least
  // 1. With no attack since the last damage, it lands once on every target.
  async function damageBf(plan, from, opts) {
    await oldReady();
    mustAct(plan.entry);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    if (plan.entry) plan.entry.hitOn = null;
    const rolls = [];
    let total = 0;
    const rollOne = async (target, swing) => {
      const bonus = effectBonus(plan.entry, "DMG", target);
      const formula = `${String(swing.damage).replace(/\s+/g, "")}${bonus ? signedNum(bonus) : ""}${effectDice(plan.entry, "DMG", target)}`;
      const card = newCard("damage", swing.dmgtype ?? "", swing.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${swing.name}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
      const amount = Math.max(1, roll.total);
      total += amount;
      card.total = amount;
      if (target) await landOn(card, target, amount, `[DAMAGE] ${swing.name}`, opts);
      else publish(card);
      rolls.push({ target: target?.name ?? null, amount });
    };
    if (all.length === 0) await rollOne(null, plan.swing);
    const missed = [];
    for (const target of all) {
      // A dropped attack roll marks a plain "hit": the weapon's own swing.
      const hits = (hitOn ? [].concat(hitOn[target.id] ?? "miss") : [plan.swing]).map((hit) => (hit === "hit" || hit === "crit" ? plan.swing : hit));
      const landed = hits.filter((hit) => hit && hit !== "miss" && hit.damage);
      if (landed.length === 0) {
        missed.push(target.name);
        table().say(`[DAMAGE]${kind} ${plan.name} -> ${target.name}: the attack missed`, "Combat", Boolean(target.hidden));
      }
      for (const hit of landed) await rollOne(target, hit);
    }
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    changed();
    return { total, rolls, targets: [...new Set(rolls.map((roll) => roll.target).filter(Boolean))], missed };
  }
  // A saving throw: d20 + the modifier given + SAVE effects at or above the
  // number (a character's sheet; a monster's by its "save as"); a natural 1
  // fails and a natural 20 saves.
  async function saveBf(entry, statIn, modIn, from, castName) {
    await oldReady();
    const save = ob().saveKey(statIn);
    const linked = record(entry);
    const target = linked?.type === "character" ? num(ob().derive(linked.data).saves[save].total, 20) : linked ? num(ob().npcStats(linked.data).saves[save], 20) : num(ob().savesFor("fighter", 1)[save], 20);
    const modifier = Math.round(num(modIn, 0)) + effectBonus(entry, "SAVE");
    const rolled = table().act(`1d20${modifier ? signedNum(modifier) : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    const die = natural(rolled);
    const [pass, fail] = pg() ? [pgGame().save.naturalPass, pgGame().save.naturalFail] : [20, 1];
    const success = die === pass || (die !== fail && rolled.total >= target);
    const name = ob().SAVE_NAMES[save];
    table().postRoll(rolled, `[SAVE] ${castName ? `${castName} (${name})` : `vs. ${name}`} [NEEDS ${target}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${target}]${die === 1 || die === 20 ? ` [NATURAL ${die}]` : ""}`, from ?? entry.name, Boolean(entry.hidden), { result: success ? "SAVED" : "FAILED", by: entry.name });
    return { name: entry.name, success, total: rolled.total, target, save };
  }
  // Morale: 2d6 at or under the score stands; over it, the creature loses its
  // nerve (an effect the GM sees). A score of 12 never fails. A character's
  // (a retainer's) is its Loyalty. bonus: the GM's adjustment (at most +-2).
  async function morale(entryId, bonus, seat) {
    if (d2e()) return morale2e(entryId, bonus, seat);
    await oldReady();
    mustGM(seat);
    if (!dbf() && !pg()) throw new Error("Morale checks are Basic Fantasy's.");
    if (customPg()) {
      const game = pgGame();
      const mor = game.combat.morale;
      if (!mor && !game.rolls?.morale) throw new Error(`${game.name} does not use morale checks.`);
      const entry = find(entryId);
      const linked = record(entry);
      const base = linked?.type === "character" ? num(ob().derive(linked.data).loyalty, 7) : linked ? ob().npcStats(linked.data).morale : 7;
      if (!base) throw new Error(`${entry.name} has no morale score.`);
      const die = typeof mor === "object" && mor?.die ? mor.die : "2d6";
      const atMost = typeof mor === "object" ? mor?.atMost !== false : true;
      const score = Math.max(2, Math.min(12, base + Math.max(-2, Math.min(2, Math.round(num(bonus, 0))))));
      const rolled = table().dice.roll(die);
      const stands = score >= 12 || (atMost ? rolled.total <= score : rolled.total >= score);
      table().postRoll(rolled, `[MORALE] ${entry.name} [MORALE ${score}] [${stands ? "STANDS" : "BREAKS"} ${rolled.total} vs ${score}]`, "Combat", Boolean(entry.hidden), { result: stands ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
      if (!stands) putEffect(entry, "Morale broken (flees or surrenders)", 0, false);
      changed();
      return { name: entry.name, total: rolled.total, score, stands };
    }
    const entry = find(entryId);
    const linked = record(entry);
    const base = linked?.type === "character" ? num(ob().derive(linked.data).loyalty, 7) : linked ? ob().npcStats(linked.data).morale : 7;
    if (!base) throw new Error(`${entry.name} has no morale score.`);
    const score = base >= 12 ? 12 : Math.max(2, Math.min(12, base + Math.max(-2, Math.min(2, Math.round(num(bonus, 0))))));
    const rolled = table().dice.roll(pg() ? pgGame().morale.die : "2d6");
    const stands = score >= 12 || (pg() && !pgGame().morale.atMost ? rolled.total >= score : rolled.total <= score);
    table().postRoll(rolled, `[MORALE] ${entry.name} [MORALE ${score}] [${stands ? "STANDS" : "BREAKS"} ${rolled.total} vs ${score}]`, "Combat", Boolean(entry.hidden), { result: stands ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
    if (!stands) putEffect(entry, "Morale broken (flees or surrenders)", 0, false);
    changed();
    return { name: entry.name, total: rolled.total, score, stands };
  }
  // AD&D 2E morale (DMG): 2d10 against the creature's morale rating (its block's "Average (8-10)": the first number,
  // modifiers added); over it, it breaks: flees or surrenders. A rating of 19 or more never breaks (Fearless).
  function morale2e(entryId, bonus, seat) {
    mustGM(seat);
    const entry = find(entryId);
    const linked = record(entry);
    const rating = Number(/(\d+)/.exec(String(linked?.data?.morale ?? ""))?.[1] ?? 0);
    if (!rating) throw new Error(`${entry.name} has no morale rating.`);
    const score = Math.max(2, Math.min(20, rating + Math.max(-10, Math.min(10, Math.round(num(bonus, 0))))));
    const rolled = table().dice.roll("2d10");
    const stands = score >= 19 || rolled.total <= score;
    table().postRoll(rolled, `[MORALE] ${entry.name} [MORALE ${score}] [${stands ? "STANDS" : "BREAKS"} ${rolled.total} vs ${score}]`, "Combat", Boolean(entry.hidden), { result: stands ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
    if (!stands) putEffect(entry, "Morale broken (flees or surrenders)", 0, false);
    changed();
    return { name: entry.name, total: rolled.total, score, stands };
  }
  // Turning the undead: the cleric's level against each undead's row (its
  // type, else its hit dice); one d20 for all; 2d6 hit dice of undead
  // affected, the weakest first (at least one creature if the roll works);
  // T turned (flees for 2d4 turns: an effect in rounds), D damaged 1d8 a
  // cleric level (destroyed at 0, the rest turned). forced (tests): { roll, count, damage, level }.
  async function turnUndeadBf(turnerId, recordId, undeadIds, seat, forced) {
    await rbfReady;
    const turner = recordId ? state.entries.find((entry) => entry.recordId === String(recordId)) : find(turnerId);
    if (!turner) throw new Error("The turner is not in the fight.");
    const linked = record(turner);
    if (seat.role !== "dm" && linked?.owner !== seat.name) throw new Error("Turn undead with your own character.");
    const level = linked?.type === "character" ? num(rbf.derive(linked.data).turn, 0) : num(forced?.level, 0);
    if (level < 1) throw new Error(`${turner.name} cannot turn undead (a Cleric).`);
    mustAct(turner);
    const alive = (entry) => health(entry).status !== "Dead";
    const rowOf = (entry) => rbf.undeadRow(entry.name, record(entry)?.data ?? {});
    const named = Array.isArray(undeadIds) && undeadIds.length ? undeadIds.map((id) => state.entries.find((entry) => entry.id === String(id))).filter(Boolean) : null;
    const picked = named ?? (targetsOf(turner).length ? targetsOf(turner) : state.entries.filter((entry) => entry.faction === "foe"));
    const undead = picked.filter((entry) => alive(entry) && rowOf(entry) !== null).sort((a, b) => rowOf(a) - rowOf(b));
    if (undead.length === 0) throw new Error("No undead to turn: target them first.");
    const rolled = forced?.roll ? { total: Number(forced.roll) } : table().roll("1d20", `[TURN UNDEAD] ${turner.name} (Cleric ${level})`, linked?.name ?? "Combat", false, { by: turner.name });
    let pool = Number(forced?.count) || table().dice.roll("2d6").total;
    const startPool = pool;
    const { options: opts } = await options();
    const lines = [];
    let affected = 0;
    let failed = false;
    let damage = null;
    for (const entry of undead) {
      const row = rowOf(entry);
      const result = rbf.turnAgainst(level, row);
      const type = rbf.UNDEAD[row];
      if (result.impossible) {
        lines.push(`${entry.name} (${type}): beyond ${turner.name}'s power`);
        failed = true;
        continue;
      }
      if (!result.auto && rolled.total < result.need) {
        lines.push(`${entry.name} (${type}): unaffected (needs ${result.need})`);
        failed = true;
        continue;
      }
      const hd = Math.max(1, rbf.hitDiceOf(record(entry)?.data?.hd).level || row + 1);
      if (affected > 0 && hd > pool) {
        lines.push(`${entry.name} (${type}): not reached (${pool} hit dice left)`);
        continue;
      }
      pool -= hd;
      affected += 1;
      if (result.damage) {
        damage ??= Number(forced?.damage) || table().dice.roll(`${level}d8`).total;
        const now = vitals(entry);
        const left = now.hp - now.wounds;
        await applyWounds(entry, Math.min(damage, Math.max(1, left)), `[TURN UNDEAD] ${turner.name} damages ${entry.name}`, opts);
        if (health(entry).status === "Dead") {
          lines.push(`${entry.name} (${type}): DESTROYED (${damage} damage)`);
          continue;
        }
      }
      const turns = table().dice.roll("2d4").total;
      // A turn is ten minutes: its rounds by the game's own round (Basic Fantasy's 10 seconds: 60 a turn).
      putEffect(entry, `Turned (flees the cleric for ${turns} turns)`, Math.round((turns * 600) / (rulesetActions()?.roundSeconds ?? 60)));
      lines.push(`${entry.name} (${type}): TURNED for ${turns} turns${result.need ? ` (needed ${result.need})` : ""}${result.damage ? ` after ${damage} damage` : ""}`);
    }
    sayTurning(`[TURN UNDEAD] ${turner.name}, a level ${level} Cleric: d20 = ${rolled.total}, 2d6 = ${startPool} hit dice.`, lines, undead, failed ? `\n${turner.name} may not turn undead again for one turn.` : "");
    changed();
    return { level, roll: rolled.total, hitDice: startPool, affected, results: lines };
  }

  // Turning the undead in a game defined by its books: the turner's class row at its level (from the books) against each
  // undead's kind; one roll (the game's die) for all; its affected dice of hit dice, the weakest first (at least one
  // creature when the roll works). A number: that or more turns; T: turned; D: destroyed. forced (tests): { roll, count }.
  async function turnUndeadPg(turnerId, recordId, undeadIds, seat, forced) {
    await rpgReady;
    const game = pgGame();
    const turner = recordId ? state.entries.find((entry) => entry.recordId === String(recordId)) : find(turnerId);
    if (!turner) throw new Error("The turner is not in the fight.");
    const linked = record(turner);
    if (seat.role !== "dm" && linked?.owner !== seat.name) throw new Error("Turn undead with your own character.");
    const data = linked?.type === "character" ? ob().derive(linked.data) : null;
    if (!data?.turning) throw new Error(`${turner.name} cannot turn undead.`);
    mustAct(turner);
    const alive = (entry) => health(entry).status !== "Dead";
    const kindOf = (entry) => rpg.undeadKind(game, record(entry)?.data ?? {}, entry.name);
    const hdOf = (entry) => Math.max(0.5, rpg.hitDiceOf(record(entry)?.data?.hd).level);
    const named = Array.isArray(undeadIds) && undeadIds.length ? undeadIds.map((id) => state.entries.find((entry) => entry.id === String(id))).filter(Boolean) : null;
    const picked = named ?? (targetsOf(turner).length ? targetsOf(turner) : state.entries.filter((entry) => entry.faction === "foe"));
    const undead = picked.filter((entry) => alive(entry) && kindOf(entry)).sort((a, b) => hdOf(a) - hdOf(b));
    if (undead.length === 0) throw new Error("No undead to turn: target them first.");
    const rolled = forced?.roll ? { total: Number(forced.roll) } : table().roll(game.turning.die, `[TURN UNDEAD] ${turner.name} (${data.className} ${data.level})`, linked?.name ?? "Combat", false, { by: turner.name });
    // A "D+" against any of them: the turn reaches more hit dice (BECMI: 3d6 instead of 2d6).
    // The strongest mark against any of them: D# (BECMI 4d6) over D+ (3d6) over the usual dice.
    const marks = undead.map((entry) => rpg.turnAgainst(data.turning, kindOf(entry)).mark).filter(Boolean);
    const mark = marks.includes("D#") ? "D#" : marks.includes("D+") ? "D+" : "";
    const plus = Boolean(mark && game.turning.affectedBy?.[mark]);
    const affectedDie = plus ? game.turning.affectedBy[mark] : game.turning.affected;
    let pool = Number(forced?.count) || table().dice.roll(affectedDie).total;
    const startPool = pool;
    const { options: opts } = await options();
    const lines = [];
    let affected = 0;
    for (const entry of undead) {
      const kind = kindOf(entry);
      const result = rpg.turnAgainst(data.turning, kind);
      if (!result.can) {
        lines.push(`${entry.name}: beyond ${turner.name}'s power`);
        continue;
      }
      if (!result.auto && rolled.total < result.need) {
        lines.push(`${entry.name}: unaffected (needs ${result.need})`);
        continue;
      }
      const hd = hdOf(entry);
      if (affected > 0 && hd > pool) {
        lines.push(`${entry.name}: not reached (${pool} hit dice left)`);
        continue;
      }
      pool -= hd;
      affected += 1;
      if (result.auto === "destroyed") {
        const now = vitals(entry);
        await applyWounds(entry, Math.max(1, now.hp - now.wounds), `[TURN UNDEAD] ${turner.name} destroys ${entry.name}`, opts);
        lines.push(`${entry.name}: DESTROYED`);
        continue;
      }
      const rounds = game.turning.duration ? table().dice.roll(game.turning.duration).total : 0;
      putEffect(entry, `Turned (flees ${turner.name})`, rounds);
      lines.push(`${entry.name}: TURNED${rounds ? ` for ${rounds} rounds` : ""}${result.need ? ` (needed ${result.need})` : ""}`);
    }
    sayTurning(`[TURN UNDEAD] ${turner.name}, ${data.className} ${data.level}: ${game.turning.die} = ${rolled.total}, ${affectedDie}${plus ? ` (${mark})` : ""} = ${startPool} hit dice.`, lines, undead);
    changed();
    return { level: data.level, roll: rolled.total, hitDice: startPool, affected, results: lines };
  }

  // --- D&D 5E -----------------------------------------------------------------
  // A creature's attack: a character's weapon (its sheet's attacks) or an NPC's action.
  function weapon5e(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const attack = linked.data.attacks?.[key] ?? (linked.data.inventorylist?.[key] ? r5.weaponAttack(linked.data, linked.data.inventorylist[key]) : null);
      if (!attack) throw new Error("No such weapon.");
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.dice ?? attack.damage, damageBonus: num(attack.damageBonus, 0), dmgtype: attack.dmgtype, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attack = r5.npcAttacks(record(entry)?.data)[key];
    if (!attack) throw new Error("No such attack.");
    const dice = /^(\d*d\d+)([+-]\d+)?$/.exec(attack.damage);
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: dice ? dice[1] : attack.damage, damageBonus: dice?.[2] ? Number(dice[2]) : 0, dmgtype: attack.dmgtype, extra: attack.extra ?? [], entry };
  }
  function targetsOf(entry) {
    return (entry?.targets ?? []).map((id) => state.entries.find((item) => item.id === id)).filter(Boolean);
  }
  // FG's Remove on miss (RMMT): after an attack, the targets it missed come off the attacker's targets; "multi"
  // (FG's default) only when the attack had more than one, "on" always, "off" never.
  function dropMissed(source, count) {
    const mode = String(table().options?.().removeOnMiss ?? "multi");
    if (!source?.hitOn || mode === "off" || (mode === "multi" && count < 2)) return [];
    const missed = Object.entries(source.hitOn).filter(([, result]) => [].concat(result).every((one) => one === "miss")).map(([id]) => id);
    if (missed.length) source.targets = (source.targets ?? []).filter((id) => !missed.includes(id));
    return missed;
  }
  // Allies stand on the caster's side; everyone else is not (a neutral is no ally).
  const allied = (caster, target) => Boolean(caster && target && (caster === target || caster.faction === target.faction));
  // Foes face each other: friends and foes (a neutral is neither, so a buff may still go to it).
  const hostile = (caster, target) => Boolean(caster && target && caster !== target && ((caster.faction === "friend" && target.faction === "foe") || (caster.faction === "foe" && target.faction === "friend")));
  // Who a spell lands on, from its words (shared/actions/parse.mjs): a buff or
  // healing only on the caster's side (a foe never gets Bless), a harmful spell
  // "on creatures of your choice" only on the others, an area's damage on
  // everyone inside (friendly fire); then at most `cap` of them (Bless 3, +1 a
  // slot level above), the first picked first. Says who was left out and why.
  function pickTargets(caster, targets, parsed, { cap = 0, name = "", say = "Combat", area = false } = {}) {
    if (!parsed || !caster) return targets;
    const who = parsed.targets?.who ?? "any";
    const dropped = [];
    let kept = targets.filter((target) => {
      const ally = allied(caster, target);
      const ok = who === "ally" ? !hostile(caster, target) : who === "enemy" && area ? !ally : true;
      if (!ok) dropped.push(`${target.name} (${who === "ally" ? "a foe" : "an ally"})`);
      return ok;
    });
    if (cap > 0 && kept.length > cap) {
      for (const target of kept.slice(cap)) dropped.push(`${target.name} (only ${cap})`);
      kept = kept.slice(0, cap);
    }
    if (dropped.length) table().say(`${name}: not on ${dropped.join(", ")}`, say, Boolean(caster.hidden));
    return kept;
  }
  // A spell's record and its words read (area, saves, who it lands on): a 5E
  // spell by its name in the campaign's books, else a character's or NPC's power.
  function spellOf(who, spellName) {
    const npcEntry = typeof who === "object" && who?.entryId ? state.entries.find((entry) => entry.id === who.entryId) : null;
    const caster = npcEntry ? record(npcEntry) : table().records.get(typeof who === "object" ? who.recordId : who);
    const power = caster?.data?.powers?.[spellName];
    const spell = power ? { name: power.name, data: power } : table().records.list({ type: "spell" }).find((item) => String(item.name).toLowerCase() === String(spellName ?? "").toLowerCase()) ?? table().records.list({ type: "spelldesc" }).find((item) => String(item.name).toLowerCase() === String(spellName ?? "").toLowerCase());
    if (!spell) return null;
    const game = rulesetGame();
    const parsed = spellParse ? spellParse.parseSpell({ name: spell.name, ...(spell.data ?? {}) }, game ? { game } : {}) : null;
    const casterEntry = npcEntry ?? (caster ? state.entries.find((entry) => entry.recordId === caster.id) : null) ?? null;
    return { spell, parsed, caster, casterEntry };
  }
  // The campaign's game declaration (shared/<id>/actions.mjs, on its manifest).
  const rulesetActions = () => registry?.rulesetFor(table().ruleset?.() ?? "").actions ?? null;
  // The campaign's game words for the parser.
  const rulesetGame = () => rulesetActions()?.game ?? "";
  // 5E conditions (FG's 5E): a creature that drops to 0 gets Unconscious, so the
  // Dying, the stable and the dead count as unconscious; these cannot act, and
  // attacks against them (and the Paralyzed, Petrified, Stunned) have advantage.
  const FROZEN = ["paralyzed", "petrified", "stunned", "unconscious"];
  function downStatus(entry) {
    return entry ? ["Dying", "Unconscious", "Dead"].includes(health(entry).status) : false;
  }
  function frozen(entry) {
    return downStatus(entry) || FROZEN.some((name) => hasCondition(entry, name));
  }
  function mustAct(entry) {
    if (entry && (dbf() || pg())) {
      if (health(entry).status === "Dead") throw new Error(`${entry.name} is dead and cannot act.`);
      if (investigator() && ["Dying", "Unconscious"].includes(health(entry).status)) throw new Error(`${entry.name} is unconscious and cannot act.`);
      const why = ["paralyzed", "petrified", "stunned", "unconscious", "helpless", "held", "asleep", "turned", "surprised"].find((name) => hasCondition(entry, name));
      if (why) throw new Error(`${entry.name} is ${why} and cannot act.`);
      return;
    }
    if (entry && d2e()) {
      const status = health(entry).status;
      if (["Dying", "Unconscious", "Dead"].includes(status)) throw new Error(`${entry.name} is ${status.toLowerCase()} and cannot act.`);
      const why = ["paralyzed", "petrified", "stunned", "unconscious", "helpless", "held"].find((name) => hasCondition(entry, name));
      if (why) throw new Error(`${entry.name} is ${why} and cannot act.`);
      return;
    }
    if (entry && d35()) {
      const status = health(entry).status;
      if (["Dying", "Stable", "Dead"].includes(status)) throw new Error(`${entry.name} is ${status.toLowerCase()} and cannot act.`);
      const why = ["paralyzed", "petrified", "stunned", "unconscious", "helpless"].find((name) => hasCondition(entry, name));
      if (why) throw new Error(`${entry.name} is ${why} and cannot act.`);
      return;
    }
    if (!entry || !five()) return;
    const status = health(entry).status;
    const why = ["Dying", "Unconscious", "Dead"].includes(status) ? status : [...FROZEN, "incapacitated"].find((name) => hasCondition(entry, name));
    if (why) throw new Error(`${entry.name} is ${why.toLowerCase()} and cannot act.`);
  }
  // The d20 a roll kept (with advantage, the higher of two).
  const natural = (rolled) => {
    const term = rolled.terms[0];
    return term.kept ? term.rolls.find((_, i) => term.kept[i]) : term.rolls[0];
  };
  // A 5E attack's advantage and disadvantage (FG 5E's: effects, conditions, range): the attacker's ADVATK and
  // DISATK, the target's GRANTADVATK and GRANTDISATK (each may name melee or ranged), the conditions (an
  // attacker blinded, frightened, poisoned, prone or restrained has disadvantage, an invisible one advantage; a
  // target blinded, paralyzed, petrified, restrained, stunned or unconscious grants advantage, an invisible one
  // disadvantage, a prone one advantage within 5 feet and disadvantage beyond), the house rule that a ranged attack
  // next to an enemy has disadvantage (HRFFM), and 2014 Exhaustion 3+. Both cancel out.
  function attackEdge(source, target, plan) {
    const ranged = plan.type === "ranged";
    const notes = [];
    let adv = false;
    let dis = false;
    const tagged = (entry, tag, against) => {
      let hit = false;
      for (const effect of entry?.effects ?? []) {
        if (!effectAppliesTo(effect, against)) continue;
        const matched = livePartsOf(effect).some((part) => {
          const match = new RegExp("^\\s*" + tag + "\\s*(?::\\s*(.*))?$", "i").exec(part);
          if (!match) return false;
          const only = String(match[1] ?? "").trim().toLowerCase();
          return !only || (ranged ? /ranged/.test(only) : /melee/.test(only)) || !/melee|ranged/.test(only);
        });
        if (matched) {
          hit = true;
          markUsed(entry, effect);
        }
      }
      return hit;
    };
    if (tagged(source, "ADVATK", target) || tagged(target, "GRANTADVATK", source)) adv = true;
    if (tagged(source, "DISATK", target) || tagged(target, "GRANTDISATK", source)) dis = true;
    if (["blinded", "frightened", "poisoned", "prone", "restrained"].some((name) => hasCondition(source, name))) dis = true;
    if (hasCondition(source, "invisible")) adv = true;
    if (target) {
      if (frozen(target) || ["blinded", "restrained"].some((name) => hasCondition(target, name))) adv = true;
      if (hasCondition(target, "invisible")) dis = true;
      if (hasCondition(target, "prone")) {
        const near = source ? shipDistance(source, target) : null;
        if ((near ?? (ranged ? 2 : 0)) <= 0) adv = true;
        else dis = true;
      }
    }
    // A ranged attack with an enemy (not incapacitated) within 5 feet, unless a feat says otherwise.
    if (ranged && source && !hasCondition(source, "invisible") && table().houseRule?.("HRFFM")) {
      const feats = JSON.stringify(record(source)?.data?.feats ?? []).toLowerCase();
      const spell = plan.spell === true;
      const exempt = (spell ? /spell sniper/.test(feats) : /sharpshooter/.test(feats)) || /crossbow expert/.test(feats);
      const menaced = state.entries.some((other) => other !== source && other.faction !== source.faction && other.faction !== "neutral" && !frozen(other) && !hasCondition(other, "incapacitated") && shipDistance(source, other) === 0);
      if (menaced && !exempt) {
        dis = true;
        notes.push("[RANGED ATTACK NEXT TO ENEMY]");
      }
    }
    // 2014 rules: Exhaustion 3 or more gives disadvantage on attacks.
    if (source && table().houseRule?.("GAVE") === "2014" && !table().houseRule?.("HREX") && num(record(source)?.data?.exhaustion, 0) >= 3) dis = true;
    return { advantage: adv && !dis, disadvantage: dis && !adv, notes };
  }
  // FG's Show results to players (SHRR): on; pc, when an ally is the source or the target; pconly, when both are
  // (no target counts as an ally); off. A hidden target's results are never shown. FG's Show GM rolls (REVL): off
  // makes the GM's creatures' rolls the GM's alone.
  function resultsShown(source, target) {
    const opt = String(table().options?.().resultsToPlayers ?? "on");
    const friendly = (entry) => !entry || entry.faction === "friend";
    const shown = opt === "off" ? false : opt === "pc" ? friendly(source) || friendly(target) : opt === "pconly" ? friendly(source) && friendly(target) : true;
    return shown && !target?.hidden;
  }
  function gmSecret(entry) {
    return table().options?.().revealGmRolls === false && Boolean(entry) && record(entry)?.type !== "character";
  }
  // A roll with its result: everyone's, or the GM's full line and the players' without the result.
  function postResult(rolled, label, plain, from, secret, extra, source, target) {
    if (secret || resultsShown(source, target)) return table().postRoll(rolled, label, from, secret, extra);
    table().postRoll(rolled, label, from, true, extra);
    return table().postRoll(rolled, plain, from, false, { by: extra?.by, playersOnly: true });
  }
  // A character's FG weapon options (its sheet's weapon block): critrange or critdicebonus, melee or ranged.
  function weaponOption(plan, option, fallback) {
    const sheet = plan.entry ? record(plan.entry)?.data : null;
    const value = Number(sheet?.weapon?.[option]?.[plan.type === "ranged" ? "ranged" : "melee"]);
    return Number.isFinite(value) && value !== 0 ? value : fallback;
  }
  async function attack5e(plan, from) {
    await r5Ready;
    const source = plan.entry;
    mustAct(source);
    const formulaFor = (target, advantage, disadvantage = false) => {
      const atk = plan.bonus + effectBonus(source, "ATK", target);
      return `${advantage ? "2d20kh1" : disadvantage ? "2d20kl1" : "1d20"}${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK", target)}`;
    };
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const results = [];
    const targets = targetsOf(source);
    // A new attack forgets the last one's hits and criticals (FG clears its crit state here).
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      const roll = table().roll(formulaFor(null, false), `[ATTACK]${kind} ${plan.name}`, from, false, { result: "NO TARGET", by: plan.actor });
      results.push({ total: roll.total, hit: null, natural: natural(roll) });
    }
    for (const target of targets) {
      const ac = vitals(target).ac + effectBonus(target, "AC");
      // FG's advantage and disadvantage on this attack (effects, conditions, range, house rules).
      const edge = attackEdge(source, target, plan);
      const advantage = edge.advantage;
      const rolled = table().act(formulaFor(target, advantage, edge.disadvantage), "attack");
      const die = natural(rolled);
      // FG's weapon options: a character's critical range (Champion's 19-20), melee and ranged apart.
      const critOn = weaponOption(plan, "critrange", 20);
      let crit = die >= Math.max(2, Math.min(20, critOn));
      const hit = crit || (die !== 1 && rolled.total >= ac);
      // FG: a hit on a Paralyzed or Unconscious creature within 5 feet is a critical
      // (Kraken takes a melee attack as within 5 feet).
      const converted = hit && !crit && plan.type === "melee" && (downStatus(target) || hasCondition(target, "unconscious") || hasCondition(target, "paralyzed"));
      if (converted) crit = true;
      const verdict = crit ? "CRITICAL HIT" : die === 1 ? "AUTOMATIC MISS" : hit ? "HIT" : "MISS";
      const label = `[ATTACK]${kind} ${plan.name}${advantage ? " [ADVANTAGE]" : edge.disadvantage ? " [DISADVANTAGE]" : ""}${edge.notes.length ? ` ${edge.notes.join(" ")}` : ""} [AC ${ac}] [${verdict} ${rolled.total} vs ${ac}]${converted ? " [CONVERTED TO CRIT]" : ""} -> [at ${target.name}]`;
      postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: crit ? "CRITICAL" : hit ? "HIT" : "MISS", by: plan.actor, against: ac, target: target.name }, plan.entry, target);
      if (source) source.hitOn[target.id] = crit ? "crit" : hit ? "hit" : "miss";
      results.push({ target: target.name, total: rolled.total, ac, hit, crit, natural: die, advantage, disadvantage: edge.disadvantage });
    }
    dropMissed(source, results.length);
    for (const entry of [source, ...targets]) spendApplied(entry);
    changed();
    return results;
  }
  // 5E damage types against a creature: its record's damage immunities,
  // resistances and vulnerabilities (FG 5E's NPC fields, "fire; bludgeoning,
  // piercing, and slashing from nonmagical attacks"; the qualifier is not
  // checked) and its effects' IMMUNE: / RESIST: / VULN: components. Immune 0,
  // resistant half (rounded down), vulnerable double; "all" names every type.
  function typeList(value) {
    return String(value ?? "")
      .toLowerCase()
      .split(/[;,]|\band\b/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  function damageTaken(target, amount, type) {
    const kind = String(type ?? "").trim().toLowerCase().replace(/[^a-z]/g, "");
    if (!kind || amount <= 0) return { amount, note: "" };
    const data = record(target)?.data ?? {};
    const lists = { immune: typeList(data.damageimmunities), resist: typeList(data.damageresistances), vuln: typeList(data.damagevulnerabilities) };
    for (const effect of target.effects ?? []) {
      for (const part of livePartsOf(effect)) {
        const match = /^\s*(IMMUNE|RESIST|VULN)\s*:\s*(.+)$/i.exec(part);
        if (match) lists[match[1].toLowerCase()].push(...typeList(match[2]));
      }
    }
    const names = (list) => list.some((item) => item === "all" || new RegExp(`\\b${kind}\\b`).test(item));
    if (names(lists.immune)) return { amount: 0, note: ` [IMMUNE ${kind}]` };
    let out = amount;
    const notes = [];
    if (names(lists.resist)) {
      out = Math.floor(out / 2);
      notes.push(`RESISTED ${kind}`);
    }
    if (names(lists.vuln)) {
      out *= 2;
      notes.push(`VULNERABLE ${kind}`);
    }
    return { amount: out, note: notes.map((note) => ` [${note}]`).join("") };
  }
  // --- Damage cards (Foundry's chat damage card on FG's automatic results) ---
  // A damage or healing roll keeps a card: each creature it landed on, what it
  // took after its save, resistance, immunity or vulnerability, and the
  // multiplier used. The GM's buttons on the card (x0, x1/2, x1, x2, heal) set
  // what a creature takes now: only the difference is applied. With the table's
  // autoApply off (Foundry's way), nothing lands until a button is pressed.
  const cards = new Map();
  function newCard(kind, type, name) {
    const card = { id: newId("card"), kind, type: String(type ?? "").toLowerCase(), name, total: 0, auto: table().options?.().autoApply !== false, targets: [] };
    cards.set(card.id, card);
    if (cards.size > 60) cards.delete(cards.keys().next().value);
    return card;
  }
  function cardView(card) {
    return { kind: card.kind, type: card.type, name: card.name, total: card.total, auto: card.auto, targets: card.targets.map((row) => ({ ...row })) };
  }
  function publish(card) {
    table().cardUpdate?.(card.id, cardView(card));
  }
  // Healing that the tracker's rules allow (the dead are not healed; at most the wounds).
  async function healBy(entry, amount, why) {
    if (health(entry).status === "Dead") return 0;
    const { wounds } = vitals(entry);
    const value = Math.min(Math.max(0, Math.round(amount)), wounds);
    const wasDying = health(entry).status === "Dying";
    // Healed while dying (3.5E, 2E, C&C): it stops bleeding, as the tracker's Heal box makes it (5E has death saves).
    if (value > 0 && !five() && wasDying) entry.stabilized = true;
    if (value > 0) await applyWounds(entry, -value, why, {});
    // 5E's house rule (FG's HRHE): brought back from dying, a character gains Exhaustion levels.
    const levels = five() ? Number(table().houseRule?.("HRHE")) : NaN;
    const linked = record(entry);
    if (value > 0 && wasDying && levels > 0 && linked?.type === "character" && health(entry).status !== "Dying") {
      const next = Math.min(6, num(linked.data?.exhaustion, 0) + levels);
      table().records.update(linked.id, { data: { exhaustion: next } }, table().seat);
      table().say(`${entry.name} comes back from dying: Exhaustion ${next}.`, "Combat", entry.hidden);
    }
    return value;
  }
  // 5E's system shock (FG 5E's, from massive damage): a DC 15 Constitution save; on a failure a d10:
  // 1 drops to 0 hit points, 2-3 to 0 but stable, 4-5 stunned until its next turn, 6-7 no reactions and
  // disadvantage on attacks and checks, 8+ no reactions (each for one round; the GM's alone for a foe).
  async function systemShock(target) {
    const entry = state.entries.find((item) => item.id === target.id) ?? target;
    const saved = await save5e(entry, "constitution", 15, "Combat", "System Shock").catch(() => null);
    if (!saved || saved.success) return;
    const rolled = table().roll("1d10", `[SYSTEM SHOCK RESULT] ${entry.name}`, "Combat", Boolean(entry.hidden), { by: entry.name });
    const gmOnly = entry.faction !== "friend";
    const die = rolled.total;
    if (die <= 3) {
      const { hp, wounds, temp } = vitals(entry);
      // What is left, temporary hit points counted (so none left over to kill it outright).
      const left = num(hp, 0) - (num(wounds, 0) - num(temp, 0));
      if (left > 0) await applyWounds(entry, left, "[SYSTEM SHOCK]", {});
      if (die >= 2) entry.stabilized = true;
      for (const name of ["Unconscious", "Prone"]) if (!hasCondition(entry, name)) putEffect(entry, name, 0, gmOnly);
      table().say(`${entry.name}: system shock, ${die >= 2 ? "dropped to 0 hit points, but stable" : "dropped to 0 hit points"}.`, "Combat", Boolean(entry.hidden));
    } else {
      const label = die <= 5 ? "System Shock; Stunned" : die <= 7 ? "System Shock; NOTE: No reactions; DISATK; DISCHK" : "System Shock; NOTE: No reactions";
      putEffect(entry, label, 1, gmOnly);
      table().say(`${entry.name}: system shock, ${die <= 5 ? "stunned" : die <= 7 ? "no reactions, and disadvantage on attacks and checks" : "no reactions"} for a round.`, "Combat", Boolean(entry.hidden));
    }
    changed();
  }
  // One creature's share of a card's roll: amount after its save (half, or the
  // whole), then its resistances by type; applied now unless the card waits.
  // Damage a card put on a creature, as it landed: a creature's wounds stop at its maximum (5E, Basic
  // Fantasy, Traveller, Apeira Astra), so a 12 on a 5 HP orc is 5 taken, and its card's x1/2 then
  // takes 6 against those 5 (it stays dead) rather than handing back the 6 it never took.
  async function woundsLanded(target, amount, why, opts) {
    const worn = (v) => num(v.wounds, 0) - num(v.temp, 0);
    const was = vitals(target);
    await applyWounds(target, amount, why, opts);
    const moved = worn(vitals(state.entries.find((item) => item.id === target.id) ?? target)) - worn(was);
    // 5E's massive damage house rule (FG's HRMD): damage of at least half its hit points that does not go past 0.
    const hp = num(was.hp, 0);
    if (five() && hp > 0 && amount >= hp / 2 && worn(was) + amount <= hp && table().houseRule?.("HRMD")) await systemShock(target);
    // A creature with no hit points to count (wounds kept elsewhere, a game's own characteristics): what was asked.
    return num(was.hp, 0) > 0 ? moved : amount;
  }
  // The temporary hit points a creature lost since `was` (a card keeps them, to give them back first).
  const tempLost = (target, was) => Math.max(0, num(was, 0) - num(vitals(state.entries.find((item) => item.id === target.id) ?? target).temp, 0));
  async function landOn(card, target, amount, why, opts = {}, { save } = {}) {
    const dealt = card.kind === "heal" ? { amount: Math.max(0, amount), note: "" } : damageTaken(target, Math.max(0, amount), card.type);
    const row = { id: target.id, name: target.name, base: Math.max(0, amount), taken: 0, mult: null, note: dealt.note.trim(), ...(save ? { save } : {}), ...(target.hidden ? { hidden: true } : {}) };
    card.targets = [...card.targets.filter((item) => item.id !== target.id), row];
    if (card.auto) {
      if (card.kind === "heal") row.taken = -(await healBy(target, dealt.amount, why));
      else if (dealt.amount > 0) {
        const tempWas = vitals(target).temp;
        row.taken = await woundsLanded(target, dealt.amount, `${why}${dealt.note}`, opts);
        row.temp = tempLost(target, tempWas);
      } else table().say(`${why} -> ${target.name}: no damage${dealt.note}`, "Combat", Boolean(target.hidden));
      row.mult = 1;
    }
    publish(card);
    // What the roll dealt (the card keeps what actually landed, for its buttons).
    return card.kind === "heal" ? -row.taken : row.mult === 1 ? dealt.amount : 0;
  }
  // A card's button: what this creature takes now (mult 0, 0.5, 1, 2; "heal": the
  // roll heals it instead). A creature not on the card yet (the GM's chosen) joins it.
  async function applyCard(cardId, targetId, mult) {
    const card = cards.get(String(cardId));
    if (!card) throw new Error("That roll is too old to apply from its card: drag it onto the creature instead.");
    const target = find(targetId);
    let row = card.targets.find((item) => item.id === target.id);
    if (!row) {
      row = { id: target.id, name: target.name, base: card.total, taken: 0, mult: null, note: "", ...(target.hidden ? { hidden: true } : {}) };
      card.targets.push(row);
    }
    const heal = mult === "heal" || card.kind === "heal";
    const times = mult === "heal" ? 1 : Math.max(0, Number(mult) || 0);
    let want;
    if (heal) want = -Math.round(row.base * (mult === "heal" ? 1 : times));
    else {
      const dealt = damageTaken(target, Math.floor(row.base * times), card.type);
      want = dealt.amount;
      row.note = dealt.note.trim();
    }
    const delta = want - row.taken;
    // What it now carries from this card is what actually landed (wounds stop at the maximum).
    let taken = want;
    if (delta > 0) {
      // Healing taken back is its wounds again, not damage (no waking, no concentration save, no system shock).
      const unheal = row.taken < 0 && !fateOn() && !cairnOn() && !ironOn() ? Math.min(delta, -row.taken) : 0;
      let unhealed = 0;
      if (unheal > 0) {
        // Its wounds stop at its hit points (it may have been hurt again since).
        const now = vitals(target);
        const back = Math.max(0, Math.min(num(now.hp, 0) > 0 ? num(now.hp, 0) : Infinity, now.wounds + unheal) - now.wounds);
        unhealed = back;
        setVitals(target, now.wounds + back);
        table().say(`[HEAL] ${card.name} (from its card) -> ${target.name}: ${back} taken back`, "Combat", Boolean(target.hidden));
      }
      taken = row.taken + unhealed;
      if (delta > unheal) {
        const tempWas = vitals(target).temp;
        taken += await woundsLanded(target, delta - unheal, `[DAMAGE] ${card.name} (from its card)`, {});
        row.temp = num(row.temp, 0) + tempLost(target, tempWas);
      }
    } else if (delta < 0) {
      // More healing (capped at its wounds), or damage taken back.
      if (want < 0 && row.taken <= 0) taken = row.taken - (await healBy(target, -delta, `[HEAL] ${card.name} (from its card)`));
      else {
        // Damage taken back: its wounds first, then the temporary hit points it took (they took the blow first).
        const back = Math.min(-delta, Math.max(0, row.taken));
        const tempBack = Math.max(0, Math.min(num(row.temp, 0), back - Math.max(0, row.taken - num(row.temp, 0))));
        taken = row.taken - tempBack;
        if (-delta > tempBack) taken += await woundsLanded(target, delta + tempBack, `[HEAL] ${card.name} (from its card)`, {});
        if (tempBack > 0) {
          const now = vitals(target);
          setVitals(target, now.wounds, now.temp + tempBack);
          row.temp = num(row.temp, 0) - tempBack;
          table().say(`[HEAL] ${card.name} (from its card) -> ${target.name}: ${tempBack} temporary hit points back`, "Combat", Boolean(target.hidden));
        }
      }
    }
    row.taken = taken;
    row.mult = mult === "heal" ? "heal" : times;
    publish(card);
    changed();
    return cardView(card);
  }
  // Doubles every die in a formula (a critical hit): 1d8+3 -> 2d8+3.
  const doubled = (formula) => formula.replace(/(\d*)d(\d+)/g, (_, count, sides) => `${(Number(count) || 1) * 2}d${sides}`);
  // Damage after an attack lands only on the targets it hit (FG's attack-then-damage
  // action); a critical doubles the dice for the targets it critted. With no attack
  // since the last damage, it lands on every target. 5E's damage is at least 0.
  // The attacker's DMG effects add to it (Silver Brand: 2d6), those aimed at a
  // creature only against it (Hunter's Quarry); a critical doubles their dice too.
  async function damage5e(plan, from, opts) {
    mustAct(plan.entry);
    // FG 5E's fixed NPC damage (NPCD "fixed"): an NPC's dice become their average, half the die and every second die
    // one more (2d6 is 7), counted across the roll; a critical's extra dice are still rolled.
    const fixedNpc = table().houseRule?.("NPCD") === "fixed" && record(plan.entry)?.type !== "character";
    const fixedOf = (formula) => {
      let count = 0;
      return formula.replace(/(\d*)d(\d+)/gi, (_whole, times, sides) => {
        let sum = 0;
        for (let i = 0; i < Math.max(1, Number(times) || 1); i++) {
          count += 1;
          sum += Math.floor(Number(sides) / 2) + (count % 2 === 0 ? 1 : 0);
        }
        return String(sum);
      });
    };
    const diceOnly = (formula) => (formula.match(/[+-]?\d*d\d+/gi) ?? []).join("").replace(/^\+/, "");
    const baseFor = (target, crit = false) => {
      const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG", target);
      const own = plan.damage.replace(/\s+/g, "");
      const dice = fixedNpc ? `${fixedOf(own)}${crit && diceOnly(own) ? `+${diceOnly(own)}` : ""}` : own;
      return `${dice}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}${effectDice(plan.entry, "DMG", target)}`;
    };
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    const missed = hitOn ? all.filter((target) => !(target.id in hitOn) || hitOn[target.id] === "miss") : [];
    const landed = all.filter((target) => !missed.includes(target));
    if (plan.entry) plan.entry.hitOn = null;
    // A miss is a result: kept to the GM when results are hidden from players.
    for (const target of missed) table().say(`[DAMAGE]${kind} ${plan.name} -> ${target.name}: the attack missed`, "Combat", Boolean(target.hidden) || !resultsShown(plan.entry, target));
    // One roll for each different damage: critted or not, and each target's own effects.
    const groups = [];
    for (const target of landed) {
      const crit = hitOn?.[target.id] === "crit";
      // FG's extra crit dice (Brutal Critical, Savage Attacker): that many more of the weapon's first die on a critical.
      const extra = crit ? Math.max(0, Math.round(weaponOption(plan, "critdicebonus", 0))) : 0;
      const firstDie = /\d*d(\d+)/i.exec(plan.damage ?? "")?.[1];
      const formula = (crit ? (fixedNpc ? baseFor(target, true) : doubled(baseFor(target))) : baseFor(target)) + (extra && firstDie ? `+${extra}d${firstDie}` : "");
      const group = groups.find((item) => item.crit === crit && item.formula === formula);
      if (group) group.targets.push(target);
      else groups.push({ crit, formula, targets: [target] });
    }
    groups.sort((a, b) => a.crit - b.crit);
    // No targets at all: the roll alone, for the table to apply.
    if (all.length === 0) groups.push({ crit: false, formula: baseFor(null), targets: [] });
    let total = 0;
    let anyCrit = false;
    for (const group of groups) {
      const formula = group.formula;
      const card = newCard("damage", plan.dmgtype, plan.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${plan.name}${group.crit ? " [CRITICAL]" : ""}${fixedNpc ? " [FIXED]" : ""}${plan.dmgtype ? ` [TYPE: ${plan.dmgtype}]` : ""}`, from, gmSecret(plan.entry), { by: plan.actor, card: card.id });
      const amount = Math.max(0, roll.total);
      card.total = amount;
      total = Math.max(total, amount);
      anyCrit ||= group.crit;
      for (const target of group.targets) await landOn(card, target, amount, `[DAMAGE] ${plan.name}`, { ...opts, critical: group.crit });
      if (!group.targets.length) publish(card);
      // FG's other damage of the hit (a dragon's bite: 2d6 fire beside its piercing), each type on its own: rolled for
      // the same targets (its dice doubled on a critical), resistances by its own type.
      for (const part of plan.extra ?? []) {
        const partCard = newCard("damage", part.type, plan.name);
        const partFormula = group.crit ? (fixedNpc ? `${fixedOf(part.dice)}+${diceOnly(part.dice)}` : doubled(part.dice)) : fixedNpc ? fixedOf(part.dice) : part.dice;
        const partRoll = table().roll(partFormula, `[DAMAGE]${kind} ${plan.name}${group.crit ? " [CRITICAL]" : ""} [TYPE: ${part.type}]`, from, gmSecret(plan.entry), { by: plan.actor, card: partCard.id });
        const partAmount = Math.max(0, partRoll.total);
        partCard.total = partAmount;
        total = Math.max(total, amount + partAmount);
        for (const target of group.targets) await landOn(partCard, target, partAmount, `[DAMAGE] ${plan.name}`, { ...opts, critical: group.crit });
        if (!group.targets.length) publish(partCard);
      }
    }
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    spendApplied(plan.entry, true);
    changed();
    return { total, crit: anyCrit, targets: landed.map((target) => target.name), missed: missed.map((target) => target.name) };
  }
  function saveBonus5e(entry, stat) {
    const linked = record(entry);
    if (linked?.type === "character") return num(linked.data?.abilities?.[stat]?.save, 0);
    return linked ? r5.npcSave(linked.data, stat) : 0;
  }
  // A saving throw against a DC (cl is the DC for 5E); effects' SAVE bonuses and dice count.
  async function save5e(entry, statIn, dcIn, from, castName, { silent = false, advantage: chosen = "" } = {}) {
    await r5Ready;
    // "dex" as Map Studio's traps (and players) write it: the ability it stands for.
    const short = String(statIn ?? "").trim().toLowerCase();
    const stat = STATS.find((name) => name === short || (short.length >= 3 && name.startsWith(short))) ?? short;
    if (!STATS.includes(stat)) throw new Error("Pick an ability.");
    const dc = Math.max(0, Math.round(num(dcIn, 0)));
    const modifier = saveBonus5e(entry, stat) + effectBonus(entry, "SAVE");
    const linked = record(entry);
    const shaken = linked?.type === "character" ? r5.dreadAdvantage(linked.data, "save", stat, chosen) : { advantage: chosen, dread: false };
    const tagged = (tag) => {
      let hit = false;
      for (const effect of entry?.effects ?? []) {
        const matched = livePartsOf(effect).some((part) => {
          const m = new RegExp("^\\s*" + tag + "\\s*(?::\\s*(.*))?$", "i").exec(part);
          if (!m) return false;
          const only = String(m[1] ?? "").trim().toLowerCase();
          return !only || only.includes(stat) || only.includes(stat.slice(0, 3));
        });
        if (matched) {
          hit = true;
          markUsed(entry, effect);
        }
      }
      return hit;
    };
    let adv = shaken.advantage === "advantage" || tagged("ADVSAV");
    let dis = shaken.advantage === "disadvantage" || tagged("DISSAV") || (stat === "dexterity" && hasCondition(entry, "restrained"));
    const advantage = adv && !dis ? "advantage" : dis && !adv ? "disadvantage" : "";
    const d20 = advantage === "advantage" ? "2d20kh1" : advantage === "disadvantage" ? "2d20kl1" : "1d20";
    const rolled = table().act(`${d20}${modifier ? `${modifier > 0 ? "+" : ""}${modifier}` : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    // Paralyzed, Petrified, Stunned and Unconscious (the Dying and the stable too)
    // creatures fail Strength and Dexterity saves automatically.
    const autoFail = (stat === "strength" || stat === "dexterity") && frozen(entry);
    const success = dc > 0 ? !autoFail && rolled.total >= dc : autoFail ? false : null;
    const name = `${stat[0].toUpperCase()}${stat.slice(1)}`;
    const label = `[SAVE] ${castName ? `${castName} (${name})` : name}${shaken.dread ? " [DREAD]" : ""}${advantage ? ` [${advantage.toUpperCase()}]` : ""}${autoFail ? " [AUTOMATIC FAILURE]" : ""}${dc ? ` [DC ${dc}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${dc}]` : ""}`;
    if (!silent) postResult(rolled, label, `[SAVE] ${castName ? `${castName} (${name})` : name}`, from ?? entry.name, Boolean(entry.hidden) || gmSecret(entry), { ...(dc ? { result: success ? "SAVED" : "FAILED" } : {}), by: entry.name }, entry, null);
    return { name: entry.name, success, total: rolled.total, dc };
  }
  // A 5E spell (the SRD's actions as FG keeps them): a slot of its level spent
  // (a cantrip none), then for each target its attack roll or save, damage
  // (cantrips scale at 5th, 11th and 17th; half on a save where the spell says
  // so), healing (+ the casting modifier where FG's heal says base) and its effect.
  async function cast5e(who, spellName, seat, from, castOpts = {}) {
    await r5Ready;
    const npcEntry = typeof who === "object" && who?.entryId ? find(who.entryId) : null;
    if (npcEntry) mustGM(seat);
    const caster = npcEntry ? record(npcEntry) : table().records.get(typeof who === "object" ? who.recordId : who);
    if (!caster) throw new Error("No such caster.");
    if (!npcEntry && seat.role !== "dm" && caster.owner !== seat.name) throw new Error("That is not your character.");
    const spell = table().records.list({ type: "spell" }).find((item) => String(item.name).toLowerCase() === String(spellName ?? "").toLowerCase());
    if (!spell) throw new Error(`No spell ${spellName} in this campaign's books.`);
    const data = caster.data ?? {};
    const level = Math.max(0, Math.round(num(spell.data?.level, 0)));
    const casterEntry = npcEntry ?? state.entries.find((entry) => entry.recordId === caster.id) ?? null;
    mustAct(casterEntry);
    // An effect aimed at a creature (Hunter's Quarry) needs one targeted, before a slot is spent.
    if (casterEntry && !targetsOf(casterEntry).length && Object.values(spell.data?.actions ?? {}).some((row) => row?.type === "effect" && row.targeting === "self" && row.targeted)) throw new Error(`Target the creature for ${spell.name} first.`);
    const isCharacter = caster.type === "character";
    if (isCharacter && Array.isArray(data.spells) && data.spells.length && !data.spells.some((name) => String(name).toLowerCase() === spell.name.toLowerCase())) throw new Error(`${caster.name} does not have ${spell.name}.`);
    // A slot: the spell's level, else the lowest free one above it.
    let slotLevel = level;
    // A multiclass warlock's Pact Magic is a pool of its own (pactslots): the spell slots first, then the pact's.
    let pool = "slots";
    if (isCharacter && level > 0) {
      // FG's upcast: the slot chosen (its level or higher), else the lowest free one.
      const wanted = Math.round(num(castOpts.slot, 0));
      if (wanted && wanted < level) throw new Error(`${spell.name} needs a level ${level} slot or higher.`);
      const freeIn = (key) => Object.entries(data[key] ?? {}).map(([at, slot]) => [Number(at.slice(1)), slot]).filter(([at, slot]) => (wanted ? at === wanted : at >= level) && num(slot.used, 0) < num(slot.max, 0)).sort((a, b) => a[0] - b[0])[0];
      const freeRegular = freeIn("slots");
      const freePact = freeIn("pactslots");
      // Prefer whichever pool has the lower free slot level (regular slots win ties).
      const usePact = Boolean(freePact && (!freeRegular || freePact[0] < freeRegular[0]));
      const free = usePact ? freePact : freeRegular;
      if (!free) throw new Error(wanted ? `${caster.name} has no level ${wanted} slot left.` : `${caster.name} has no spell slot of level ${level} or higher left.`);
      if (usePact) pool = "pactslots";
      slotLevel = free[0];
    }
    const spendSlot = () => {
      if (!isCharacter || level <= 0) return;
      const slot = table().records.get(caster.id)?.data?.[pool]?.[`l${slotLevel}`] ?? {};
      table().records.update(caster.id, { data: { [pool]: { [`l${slotLevel}`]: { used: num(slot.used, 0) + 1 } } } }, table().seat);
    };
    const holds = isCharacter && /concentration/i.test(String(spell.data?.duration ?? ""));
    const castStat = isCharacter ? data.spellcasting?.stat : null;
    const castMod = isCharacter ? num(data.abilities?.[castStat]?.bonus, 0) : 0;
    // 5E's house rule (FG's HRSE): Exhaustion lowers the caster's spell save DC as it does a d20 test (2024: -2 a
    // level; or the per-level house rule).
    const tired = table().houseRule?.("HRSE") ? num(data.exhaustion, 0) : 0;
    const perLevel = Number(table().houseRule?.("HREX")) || (table().houseRule?.("GAVE") === "2014" ? 0 : -2);
    const dc = (isCharacter ? num(data.spellcasting?.dc, 10) : Number(/spell save DC (\d+)/i.exec(JSON.stringify(data))?.[1] ?? 12)) + tired * perLevel;
    const attackBonus = isCharacter ? num(data.spellcasting?.attack, 0) : Number(/([+-]\d+) to hit with spell attacks/i.exec(JSON.stringify(data))?.[1] ?? 4);
    const charLevel = isCharacter ? num(data.level, 1) : Math.max(1, Number(/^(\d+)/.exec(String(data.hd ?? "").replace(/[()]/g, ""))?.[1] ?? 1));
    const tiers = 1 + (charLevel >= 5) + (charLevel >= 11) + (charLevel >= 17);
    await actionsReady;
    const parsed = spellParse.parseSpell({ name: spell.name, ...(spell.data ?? {}) }, { game: "5e" });
    // A spell its book gave no actions: read from its words, as FG's 5E parser does.
    let actions = Object.values(spell.data?.actions ?? {}).filter((item) => item && typeof item === "object");
    if (!actions.some((item) => item.type !== "cast")) actions = spellParse.toFg5eActions(parsed);
    const castRow = actions.find((item) => item.type === "cast") ?? {};
    const saveRow = actions.find((item) => item.type === "powersave");
    const attackRow = actions.find((item) => item.type === "attack");
    const damageRow = actions.find((item) => item.type === "damage");
    const healRow = actions.find((item) => item.type === "heal");
    const effectRow = actions.find((item) => item.type === "effect");
    const say = from ?? caster.name;
    // Damage or healing dice, scaled: a cantrip by the caster's level, an upcast by its extra slot levels.
    // Each part's terms are signed ("1d8", "-2"), so a part with no dice and a minus bonus joins as "1d8-2".
    const diceOf = (list, stat) => {
      const terms = [];
      for (const part of Object.values(list ?? {})) {
        if (!part || typeof part !== "object") continue;
        let count = Number(/^(\d*)d/.exec(String(part.dice ?? ""))?.[1] || 1);
        const sides = Number(/d(\d+)/.exec(String(part.dice ?? ""))?.[1] ?? 0);
        if (part.scalestat === "cantrip") count *= tiers;
        if (part.scalestat === "upcast" && slotLevel > level) count += (slotLevel - level) * Number(/^(\d*)d/.exec(String(part.scaledice ?? ""))?.[1] || 1);
        const bonus = Math.round(num(part.bonus, 0) + (stat && part.stat === "base" ? castMod : 0));
        if (sides) terms.push(`${count}d${sides}`);
        if (bonus) terms.push(bonus > 0 ? `+${bonus}` : `${bonus}`);
      }
      const formula = terms.map((term, index) => (index === 0 || /^[+-]/.test(term) ? term : `+${term}`)).join("").replace(/^\+/, "");
      return formula || "0";
    };
    // Every formula the cast rolls is checked before the slot goes (a bad one refuses the cast, the slot kept).
    const { parse } = require("./dice.cjs");
    for (const formula of [healRow && diceOf(healRow.heallist, true), damageRow && diceOf(damageRow.damagelist)].filter(Boolean)) {
      try {
        parse(formula);
      } catch (error) {
        throw new Error(`${spell.name}'s dice (${formula}) cannot be rolled: ${error instanceof Error ? error.message : error}`);
      }
    }
    spendSlot();
    // A concentration spell: the caster holds it (one at a time; the new one ends the
    // last, and the effects the last one put on the tracker go with it).
    const held = holds ? { by: caster.id, conc: spell.name } : null;
    if (holds) {
      if (String(table().records.get(caster.id)?.data?.concentration ?? "").trim()) endConcentration(caster.id, `casting ${spell.name}`);
      else dropHeld(caster.id);
      table().records.update(caster.id, { data: { concentration: spell.name } }, table().seat);
    }
    table().say(`[CAST] ${spell.name}${level > 0 ? ` (level ${slotLevel} slot)` : " (cantrip)"}${saveRow ? ` [${String(saveRow.savetype).toUpperCase()} DC ${dc}]` : ""}`, say, Boolean(casterEntry?.hidden));
    const damageType = Object.values(damageRow?.damagelist ?? {})[0]?.type ?? "";
    // How many it may take: its cast's count (no cap for an area or darts), one more a slot level above where it says so.
    const extra = slotLevel > level && (castRow.targetscalestat === "upcast" || parsed.targets?.upcast) ? slotLevel - level : 0;
    const cap = !parsed.area && castRow.targeting !== "multihit" && num(castRow.targetingval, 0) > 1 && (castRow.targeting ?? "targets") === "targets" ? num(castRow.targetingval, 0) + extra : 0;
    const picked = targetsOf(casterEntry);
    const targets = pickTargets(casterEntry, picked, parsed, { cap, name: spell.name, say, area: Boolean(castOpts.fromTemplate) });
    const out = [];
    const minutes = (row) => Math.round(num(row?.durmod, 0) * (row?.durunit === "day" ? 14400 : row?.durunit === "hour" ? 600 : row?.durunit === "minute" ? 10 : 1));
    if (healRow) {
      const formula = diceOf(healRow.heallist, true);
      const card = newCard("heal", "", spell.name);
      const roll = table().roll(formula, `[HEAL] ${spell.name}`, say, Boolean(casterEntry?.hidden), { by: caster.name, card: card.id });
      card.total = Math.max(0, roll.total);
      for (const target of targets.length ? targets : casterEntry ? [casterEntry] : []) {
        await landOn(card, target, roll.total, "[HEAL]");
        out.push({ target: target.name, heal: roll.total });
      }
    }
    // Magic Missile: darts that always hit, one roll each, shared across the targets.
    if (castRow.targeting === "multihit" && damageRow) {
      const darts = num(castRow.targetingval, 3) + (castRow.targetscalestat === "upcast" || castRow.allowupcast ? Math.max(0, slotLevel - level) : 0);
      for (let dart = 0; dart < darts && targets.length; dart++) {
        const target = targets[dart % targets.length];
        const card = newCard("damage", damageType, `${spell.name} (dart ${dart + 1})`);
        const roll = table().roll(diceOf(damageRow.damagelist), `[DAMAGE] ${spell.name} (dart ${dart + 1})${damageType ? ` [TYPE: ${damageType}]` : ""}`, say, Boolean(target.hidden), { by: caster.name, card: card.id });
        card.total = Math.max(0, roll.total);
        const taken = await landOn(card, target, roll.total, `[DAMAGE] ${spell.name}`);
        out.push({ target: target.name, damage: taken });
      }
    } else {
      let shared = null;
      let sharedCard = null;
      for (const target of targets) {
        let landed = true;
        let half = false;
        let crit = false;
        if (attackRow) {
          // Route spell attacks through attackEdge() so Poisoned, Blinded, Prone, Restrained,
          // Invisible, ADVATK/DISATK, GRANTADVATK/GRANTDISATK, Exhaustion, and HRFFM/Spell Sniper all apply.
          const atkType = String(attackRow.atktype ?? "ranged").toLowerCase() === "melee" ? "melee" : "ranged";
          const edge = attackEdge(casterEntry, target, { type: atkType, spell: true });
          const advantage = edge.advantage;
          const disadvantage = edge.disadvantage;
          // The caster's attack effects count, as on a weapon attack (Bless's d4, Bane's -d4).
          const atk = attackBonus + (casterEntry ? effectBonus(casterEntry, "ATK", target) : 0);
          const d20 = advantage ? "2d20kh1" : disadvantage ? "2d20kl1" : "1d20";
          const rolled = table().act(`${d20}${atk >= 0 ? "+" : ""}${atk}${casterEntry ? effectDice(casterEntry, "ATK", target) : ""}`, "attack");
          const die = natural(rolled);
          const ac = vitals(target).ac + effectBonus(target, "AC");
          landed = die === 20 || (die !== 1 && rolled.total >= ac);
          crit = die === 20;
          const converted = landed && !crit && atkType === "melee" && (downStatus(target) || hasCondition(target, "unconscious") || hasCondition(target, "paralyzed"));
          if (converted) crit = true;
          const edgeTags = [advantage ? "[ADVANTAGE]" : disadvantage ? "[DISADVANTAGE]" : "", ...edge.notes].filter(Boolean).join(" ");
          table().postRoll(rolled, `[ATTACK] (${atkType[0].toUpperCase()}) ${spell.name}${edgeTags ? ` ${edgeTags}` : ""} [AC ${ac}] [${crit ? "CRITICAL HIT" : landed ? "HIT" : "MISS"} ${rolled.total} vs ${ac}]${converted ? " [CONVERTED TO CRIT]" : ""} -> [at ${target.name}]`, say, Boolean(target.hidden), { result: crit ? "CRITICAL" : landed ? "HIT" : "MISS", by: caster.name, against: ac, target: target.name });
        }
        if (saveRow) {
          const saved = await save5e(target, String(saveRow.savetype ?? "dexterity").toLowerCase(), dc, null, spell.name);
          if (saved.success) {
            half = saveRow.onmissdamage === "half";
            landed = half;
          }
        }
        if (damageRow && landed) {
          // One damage roll for an area (as FG), each target its own when it was an attack.
          let formula = diceOf(damageRow.damagelist);
          if (crit) formula = doubled(formula);
          const fresh = attackRow || !shared;
          const card = fresh ? newCard("damage", damageType, spell.name) : sharedCard;
          const roll = fresh ? table().roll(formula, `[DAMAGE] ${spell.name}${crit ? " [CRITICAL]" : ""} [TYPE: ${damageType}]`, say, Boolean(casterEntry?.hidden || (attackRow && target.hidden)), { by: caster.name, card: card.id }) : shared;
          card.total = Math.max(0, roll.total);
          if (!attackRow) {
            shared = roll;
            sharedCard = card;
          }
          const amount = await landOn(card, target, half ? Math.floor(roll.total / 2) : Math.max(0, roll.total), `[DAMAGE] ${spell.name}${half ? " (half)" : ""}`, { critical: crit }, { save: saveRow ? (half ? "half" : "failed") : undefined });
          out.push({ target: target.name, damage: amount, half });
        }
        const helps = effectRow && effectsLib.toneOf(String(effectRow.label ?? "")) === "good";
        if (effectRow && effectRow.targeting !== "self" && (saveRow ? !landed || half ? false : true : landed) && (!helps || !hostile(casterEntry, target))) {
          const label = String(effectRow.label ?? spell.name).replace(/\[SDC\]/g, `DC ${dc}`);
          putEffect(target, label, minutes(effectRow), false, [], held, { source: caster.name, ...(parsed.endsOnDamage ? { ends: "damage" } : {}) });
          out.push({ target: target.name, effect: label, rounds: minutes(effectRow) });
        }
      }
      // An effect on the caster's allies with no save and no targets (Bless with none picked): the caster.
      // An effect on the caster (FG's self targeting: Silver Brand), aimed at the
      // caster's targets where the row says so (Hunter's Quarry on its quarry).
      if (effectRow && effectRow.targeting === "self" && casterEntry) {
        const aimed = effectRow.targeted ? targets.map((target) => target.id) : [];
        putEffect(casterEntry, String(effectRow.label ?? spell.name), minutes(effectRow), false, aimed, held);
        out.push({ target: casterEntry.name, effect: effectRow.label, ...(aimed.length ? { against: targets.map((target) => target.name) } : {}) });
      } else if (effectRow && !saveRow && picked.length === 0 && casterEntry) {
        putEffect(casterEntry, String(effectRow.label ?? spell.name), minutes(effectRow), false, [], held);
        out.push({ target: casterEntry.name, effect: effectRow.label });
      }
    }
    // The effects that counted on the cast (the caster's attack, the targets' saves and AC) are spent.
    for (const entry of [casterEntry, ...targets]) if (entry) spendApplied(entry, true);
    if (casterEntry && table().options?.().clearTargets === "action") casterEntry.targets = [];
    changed();
    return out;
  }
  // --- Spells read from their words (D&D 3.5E, AD&D 2E and OSRIC, Basic Fantasy) ---
  // A book's spell record (3.5E's Effect, Area, Save and words; 2E's AOE, Save
  // and FG 2E actions; Basic Fantasy's words) cast at the caster's targets: a
  // slot of its level spent where the sheet keeps them, each target's save (3.5E
  // against 10 + spell level + the casting modifier; 2E and Basic Fantasy save
  // vs. spell / Spells), damage per caster level to its maximum (one roll for an
  // area, half or nothing on a save as the spell says), healing, and its effect
  // on those who failed (or everyone, with no save), for its duration in this
  // game's rounds; an effect that ends on damage (Sleep) is marked so.
  const CLASS_SHORT = { wizard: "wiz", sorcerer: "sor", cleric: "clr", druid: "drd", bard: "brd", paladin: "pal", ranger: "rgr", "magic-user": "magic-user", "magic user": "magic-user", illusionist: "ill" };
  function textSpellLevel(spellData, data) {
    if (Number.isFinite(Number(spellData.level))) return Math.max(0, Math.round(Number(spellData.level)));
    const levels = [...String(spellData.level ?? "").matchAll(/([A-Za-z/ -]+?)\s+(\d)/g)].map(([, names, level]) => ({ names: names.toLowerCase(), level: Number(level) }));
    // Basic Fantasy keeps one class by name (className), and its spells say "Cleric 2" whole.
    const classes = (data.classes ?? (data.className ? [{ name: data.className }] : [])).map((item) => String(item.name ?? "").toLowerCase());
    const mine = levels.find((row) => classes.some((name) => row.names.includes(CLASS_SHORT[name] ?? name.slice(0, 3)) || name.includes(row.names.trim())));
    return mine?.level ?? (levels.length ? Math.min(...levels.map((row) => row.level)) : 1);
  }
  async function castText(who, spellName, seat, from, castOpts = {}) {
    await actionsReady;
    const npcEntry = typeof who === "object" && who?.entryId ? find(who.entryId) : null;
    if (npcEntry) mustGM(seat);
    const found = spellOf(who, spellName);
    if (!found) throw new Error(`No spell ${spellName} in this campaign's books.`);
    const { spell, parsed, caster, casterEntry } = found;
    if (!caster) throw new Error("No such caster.");
    if (!npcEntry && seat.role !== "dm" && caster.owner !== seat.name) throw new Error("That is not your character.");
    mustAct(casterEntry);
    const data = caster.data ?? {};
    const isCharacter = caster.type === "character";
    const level = textSpellLevel(spell.data ?? {}, data);
    const casterLevel = isCharacter ? Math.max(1, Math.max(num(data.level, 0), ...(data.classes ?? []).map((item) => num(item.level, 0)))) : Math.max(1, Number(/^(\d+)/.exec(String(data.hd ?? data.hitdice ?? "").replace(/[()]/g, ""))?.[1] ?? 1));
    // A memorized copy (2E, once the character memorizes spells): cast from one, refused when none is left.
    const memo = isCharacter && data.spellrows ? Object.entries(data.spellrows) : [];
    let memorized = null;
    if (memo.some(([, row]) => num(row?.memorized, 0) > 0)) {
      const [key, row] = memo.find(([, item]) => String(item?.name ?? "").toLowerCase() === spell.name.toLowerCase()) ?? [];
      if (!row || num(row.memorized, 0) <= num(row.cast, 0)) throw new Error(`${caster.name} has no ${spell.name} memorized${row && num(row.memorized, 0) ? " left today" : ""}.`);
      memorized = { key, row };
    }
    // A slot of its level (3.5E: spellcasting.used by level, from level 0: its cantrips and orisons are spells a day
    // too; 2E: each class's row, from 1st level, the row of the spell's kind (a mage's spell from the mage's row);
    // Basic Fantasy from 1st level). The slot is checked before anything is spent: a refused cast loses nothing.
    const cast = data.spellcasting;
    const fromZero = isCharacter && cast && !Array.isArray(cast) && !dbf() && !pg();
    const spellcastingNext = (() => {
      if (!isCharacter || !cast || (level <= 0 && !fromZero)) return null;
      const rows = Array.isArray(cast) ? cast : [cast];
      const index = fromZero ? level : level - 1;
      const has = (item) => num(item?.perday?.[index], 0) > num(item?.used?.[index], 0);
      // 2E: a spell's own kind first (arcane: a wizard's school; divine: a priest's sphere), else any row with one left.
      const kind = spell.data?.sphere ? "divine" : spell.data?.school ? "arcane" : "";
      const ofKind = kind ? rows.filter((item) => item?.kind === kind) : [];
      const row = (ofKind.length ? ofKind : rows).find(has);
      if (!row) throw new Error(`${caster.name} has no level ${level} spell left today.`);
      const used = [...(row.used ?? [])];
      used[index] = num(used[index], 0) + 1;
      return Array.isArray(cast) ? cast.map((item) => (item === row ? { ...item, used } : item)) : { ...row, used };
    })();
    if (memorized) table().records.update(caster.id, { data: { spellrows: { ...data.spellrows, [memorized.key]: { ...memorized.row, cast: num(memorized.row.cast, 0) + 1 } } } }, table().seat);
    if (spellcastingNext) table().records.update(caster.id, { data: { spellcasting: spellcastingNext } }, table().seat);
    const say = from ?? caster.name;
    const decl = rulesetActions();
    const dc = decl?.saves?.dc === "spell" ? 10 + level + num(data.spellcasting?.dc, 10) - 10 : 0;
    table().say(`[CAST] ${spell.name} (level ${level}) at caster level ${casterLevel}${parsed.save ? ` [${parsed.save.kind.toUpperCase()}${dc ? ` DC ${dc}` : ""}${parsed.save.effect !== "negates" ? ` ${parsed.save.effect}` : " negates"}]` : ""}`, say, Boolean(casterEntry?.hidden));
    const cap = !parsed.area && num(parsed.targets?.count, 0) > 1 ? num(parsed.targets.count, 0) : 0;
    const picked = targetsOf(casterEntry);
    let targets = pickTargets(casterEntry, picked, parsed, { cap, name: spell.name, say, area: Boolean(castOpts.fromTemplate) });
    // No targets: a heal or a buff with no one picked lands on the caster.
    if (!targets.length && casterEntry && (parsed.heal || (parsed.effect && parsed.beneficial)) ) targets = [casterEntry];
    // 3.5E spell resistance (the spell's "Spell Resistance: Yes"; harmless ones aside): the caster's caster level
    // check, d20 + caster level, against each target's SR; under it, the spell does nothing to that target.
    if (d35() && /^\s*yes/i.test(String(spell.data?.sr ?? spell.data?.spellresistance ?? "")) && !/harmless/i.test(String(spell.data?.sr ?? ""))) {
      const kept = [];
      for (const target of targets) {
        const sr = target === casterEntry ? 0 : spellResistance(target);
        if (sr <= 0) {
          kept.push(target);
          continue;
        }
        const rolled = table().roll(`1d20+${casterLevel}`, `[SPELL RESISTANCE] ${spell.name} vs SR ${sr} -> [${target.name}]`, say, Boolean(target.hidden), { by: caster.name });
        const affects = rolled.total >= sr;
        table().say(`${spell.name} ${affects ? "overcomes" : "is resisted by"} ${target.name}'s spell resistance (${rolled.total} vs SR ${sr}).`, "Combat", Boolean(target.hidden));
        if (affects) kept.push(target);
      }
      targets = kept;
    }
    // Dice per caster level, to the spell's maximum: "1d6 per level (maximum 10d6)".
    const diceFor = (part) => {
      if (!part) return "";
      const base = /^(\d*)d(\d+)$/.exec(String(part.dice ?? ""));
      if (!base) return String(part.dice ?? "");
      let count = Number(base[1] || 1);
      if (part.perLevel) {
        const max = Number(/^(\d+)d/.exec(String(part.max ?? ""))?.[1] ?? 0);
        count = count * casterLevel;
        if (max) count = Math.min(count, max);
      }
      return `${count}d${base[2]}${part.bonus ? (part.bonus > 0 ? `+${part.bonus}` : part.bonus) : ""}`;
    };
    const out = [];
    const saved = new Map();
    if (parsed.save && parsed.save.effect !== "none" && !parsed.save.harmless) {
      for (const target of targets) {
        if (target === casterEntry) continue;
        const result = await api.save(target.id, parsed.save.kind, decl?.saves?.dc === "spell" ? dc : 0, target.name, spell.name);
        saved.set(target.id, Boolean(result?.success));
      }
    }
    const damage = parsed.damage?.[0];
    if (damage) {
      const card = newCard("damage", damage.type, spell.name);
      const roll = table().roll(diceFor(damage), `[DAMAGE] ${spell.name}${damage.type ? ` [TYPE: ${damage.type}]` : ""}`, say, false, { by: caster.name, card: card.id });
      card.total = Math.max(0, roll.total);
      for (const target of targets) {
        if (target === casterEntry && !parsed.area) continue;
        const save = saved.get(target.id);
        if (save && parsed.save.effect !== "half") {
          table().say(`${target.name} saves: no damage from ${spell.name}.`, "Combat", Boolean(target.hidden));
          continue;
        }
        const taken = await landOn(card, target, save ? Math.floor(roll.total / 2) : roll.total, `[DAMAGE] ${spell.name}${save ? " (half)" : ""}`, {}, { save: save === undefined ? undefined : save ? "half" : "failed" });
        out.push({ target: target.name, damage: taken, half: Boolean(save) });
      }
    }
    if (parsed.heal) {
      const bonus = parsed.heal.perLevel ? Math.min(casterLevel, parsed.heal.maxBonus || casterLevel) : num(parsed.heal.bonus, 0);
      const card = newCard("heal", "", spell.name);
      const roll = table().roll(`${parsed.heal.dice}${bonus ? `+${bonus}` : ""}`, `[HEAL] ${spell.name}`, say, false, { by: caster.name, card: card.id });
      card.total = Math.max(0, roll.total);
      for (const target of targets) out.push({ target: target.name, heal: await landOn(card, target, roll.total, "[HEAL]") });
    }
    if (parsed.effect) {
      const roundSeconds = decl?.roundSeconds ?? 6;
      const span = parsed.effect.duration;
      // A turn is ten minutes in every game that counts them (Basic Fantasy's 10-second rounds: 60 to a turn).
      const unitSeconds = { round: roundSeconds, minute: 60, turn: 600, hour: 3600, day: 86400 }[span?.unit] ?? 0;
      const rounds = span && unitSeconds ? Math.max(1, Math.round((num(span.value, 1) * (span.perLevel ? casterLevel : 1) * unitSeconds) / roundSeconds)) : 0;
      for (const target of targets) {
        if (saved.get(target.id)) continue;
        if (parsed.beneficial && hostile(casterEntry, target)) continue;
        putEffect(target, parsed.effect.label, rounds, false, [], null, { source: caster.name, ...(parsed.endsOnDamage ? { ends: "damage" } : {}) });
        table().say(`Effect ['${parsed.effect.label}'] -> [to ${target.name}]${rounds ? ` for ${rounds} round${rounds === 1 ? "" : "s"}` : ""}`, "Combat", Boolean(target.hidden));
        out.push({ target: target.name, effect: parsed.effect.label, rounds });
      }
    }
    if (casterEntry && table().options?.().clearTargets === "action") casterEntry.targets = [];
    changed();
    return { spell: spell.name, level, casterLevel, saves: [...saved].map(([id, success]) => ({ target: find(id).name, success })), results: out };
  }
  // Healing from a spell: the tracker's own heal (a Dying character starts from 0).
  async function this_heal(entry, amount) {
    if (health(entry).status === "Dead") return;
    const { wounds } = vitals(entry);
    await applyWounds(entry, -Math.min(Math.max(0, Math.round(amount)), wounds), "[HEAL]", {});
  }
  // A death saving throw (5E): d20, 10 or more a success; a 20 regains 1 hit
  // point; a 1 is two failures. Three successes: stable; three failures: dead.
  async function deathSave(entryId, seat) {
    const entry = find(entryId);
    if (bleeds()) throw new Error("Descending Darkness does not use death saves: the dying bleed until someone steadies them.");
    if (seat.role !== "dm" && owner(entry) !== seat.name) throw new Error("You roll your own death saves.");
    if (health(entry).status !== "Dying") throw new Error(`${entry.name} is not dying.`);
    const roll = table().roll("1d20", `[DEATH SAVE] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden, { by: entry.name });
    const die = roll.total;
    const saves = deathSaves(entry);
    if (die === 20) {
      const { hp } = vitals(entry);
      setDeathSaves(entry, { success: 0, failure: 0 });
      const linked = record(entry);
      if (linked?.type === "character") table().records.update(linked.id, { data: { hp: { wounds: hp - 1 } } }, table().seat);
      else entry.wounds = entry.hp - 1;
      table().say(`${entry.name} rolls a natural 20 and regains 1 hit point.`, "Combat", entry.hidden);
    } else {
      const next = die >= 10 ? { ...saves, success: saves.success + 1 } : { ...saves, failure: Math.min(3, saves.failure + (die === 1 ? 2 : 1)) };
      setDeathSaves(entry, next);
      if (next.failure >= 3) table().say(`${entry.name} has died.`, "Combat", entry.hidden);
      else if (next.success >= 3) {
        entry.stabilized = true;
        table().say(`${entry.name} is stable.`, "Combat", entry.hidden);
      }
    }
    changed();
    return { die, deathsaves: deathSaves(entry), status: health(entry).status };
  }

  // Descending Darkness: steadying the dying. An ally (a character's record,
  // else the GM's call) rolls Wisdom against 12; a success and they are
  // stable (unconscious until healed).
  async function stabilize(entryId, helperRecordId, seat) {
    const entry = find(entryId);
    if (health(entry).status !== "Dying") throw new Error(`${entry.name} is not dying.`);
    // 2E: binding the wounds stops the bleeding, no roll.
    if (d2e()) {
      const helper = helperRecordId ? table().records.get(String(helperRecordId)) : null;
      if (helper && seat.role !== "dm" && helper.owner !== seat.name) throw new Error("Bind their wounds with your own character.");
      if (!helper && seat.role !== "dm") throw new Error("Which of your characters binds their wounds?");
      entry.stabilized = true;
      table().say(`${helper?.name ?? "Someone"} binds ${entry.name}'s wounds: unconscious, no longer dying.`, "Combat", entry.hidden);
      changed();
      return { success: true, status: health(entry).status };
    }
    const helper = helperRecordId ? table().records.get(String(helperRecordId)) : null;
    if (helper && seat.role !== "dm" && helper.owner !== seat.name) throw new Error("Steady them with your own character.");
    if (!helper && seat.role !== "dm") throw new Error("Which of your characters steadies them?");
    const wis = helper ? num(helper.data?.abilities?.wisdom?.bonus, 0) : 0;
    const shaken = helper && r5 ? r5.dreadAdvantage(helper.data, "check", "wisdom", "") : { advantage: "", dread: false };
    const rolled = table().dice.roll(`${shaken.dread ? "2d20kl1" : "1d20"}${wis ? (wis > 0 ? `+${wis}` : wis) : ""}`);
    const ok = rolled.total >= 12;
    table().postRoll(rolled, `[CHECK] Wisdom: steadying ${entry.name}${shaken.dread ? " [DREAD] [DISADVANTAGE]" : ""} [DC 12] [${ok ? "SUCCESS" : "FAILURE"} ${rolled.total} vs 12]`, helper?.name ?? "Combat", entry.hidden, { by: helper?.name ?? "Combat", result: ok ? "SUCCESS" : "FAILURE", against: 12 });
    if (ok) {
      entry.stabilized = true;
      table().say(`${entry.name} is steadied: unconscious, no longer bleeding.`, "Combat", entry.hidden);
    }
    changed();
    return { total: rolled.total, success: ok, status: health(entry).status };
  }

  const api = {
    ready: Promise.all([geometryReady, actionsReady]),
    sorted,
    deathSave,
    stabilize,
    turnUndead,
    shipAttack,
    ruleset5e: five,
    // Ironsworn: a foe's rank and progress, set by electron/ironsworn.cjs (its moves and the GM's buttons).
    ironState(id, patch) {
      const entry = find(id);
      entry.iron = cleanEntry({ iron: { ...(entry.iron ?? {}), ...(patch ?? {}) } }).iron;
      changed();
      return entry.iron;
    },
    // What a seat sees of the tracker. The GM sees everything; players do not
    // see hidden entries or GM-only effects, and see foes' health as a status.
    viewFor(seat) {
      const byId = new Map(state.entries.map((item) => [item.id, item]));
      // An effect aimed at creatures, named as the seat knows them (a player: not the hidden, an unidentified one by that name).
      const aimedLabel = (label, targets, seat) => {
        const names = (targets ?? []).map((tid) => byId.get(tid)).map((item) => (!item ? "?" : seat.role === "dm" ? item.name : item.hidden ? null : unidentifiedName(item) || item.name)).filter((name) => name !== null);
        return names.length ? `${label} [-> ${names.join(", ")}]` : label;
      };
      const opts = table().options?.() ?? {};
      // FG's turn order for players (CTSI): everyone's initiative (on), the allies' alone (friend), or none (off);
      // those shown first by initiative, the rest after them, allies first, by name.
      const order = seat.role === "dm" ? "on" : String(opts.turnOrder ?? "on");
      const initShown = (entry) => seat.role === "dm" || order === "on" || (order === "friend" && entry.faction === "friend");
      let shown = sorted().filter((entry) => seat.role === "dm" || !entry.hidden);
      if (order !== "on") {
        const known = shown.filter(initShown);
        const rest = shown.filter((entry) => !initShown(entry)).sort((a, b) => (a.faction === "friend") !== (b.faction === "friend") ? (a.faction === "friend" ? -1 : 1) : a.name.localeCompare(b.name));
        shown = [...known, ...rest];
      }
      const shownIds = new Set(shown.map((entry) => entry.id));
      return {
        round: state.round,
        active: shownIds.has(state.active) ? state.active : null,
        entries: shown.map((entry) => {
          const rec = record(entry);
          const isChar = rec?.type === "character";
          const isNpc = rec?.type === "npc";
          const { hp, wounds, temp, ac } = vitals(entry);
          // What players see of a creature's health follows the token option (Settings > Tokens): off
          // none, a dot its status words, a bar the share left too, numbers the hit points.
          // FG's tracker health for players (SHPC for allies, default detailed; SHNPC for the rest, default status):
          // detailed the hit points, status the words (a bar too where the token option shows one), off nothing.
          const tracker = String((entry.faction === "friend" ? opts.ctHealthPc : opts.ctHealthNpc) ?? (entry.faction === "friend" ? "detailed" : "status"));
          const tokenShows = String((isChar ? opts.healthPc : opts.healthNpc) ?? "dot");
          // Hidden by either option is hidden: off wins over the tracker's detailed.
          const shows = seat.role === "dm" ? "numbers" : tracker === "off" || tokenShows === "off" ? "off" : tracker === "detailed" || tokenShows === "numbers" ? "numbers" : /^bar/.test(tokenShows) ? tokenShows : "dot";
          const status = shows === "off" ? { status: "", percent: 0, color: "" } : health(entry);
          const numbers = shows === "numbers";
          const bar = !numbers && /^bar/.test(shows) && hp > 0 ? Math.max(0, Math.min(1, (hp - wounds) / hp)) : undefined;
          const entryOwner = owner(entry);
          const d2eTurns = d2e() && r2e && isChar ? r2e.turnLevel(r2e.derive(rec.data)) : 0;
          const bfTurns = dbf() && rbf && isChar ? num(rbf.derive(rec.data).turn, 0) : 0;
          const bfNpc = dbf() && rbf && seat.role === "dm" && isNpc ? rbf.npcStats(rec.data) : null;
          const pgDerived = pg() && rpg && isChar ? ob().derive(rec.data) : null;
          const pgTurns = pgDerived ? num(pgDerived.turn, 0) : 0;
          const pgNpc = pg() && rpg && seat.role === "dm" && isNpc ? ob().npcStats(rec.data) : null;
          return {
            id: entry.id,
            recordId: entry.recordId,
            tokenId: entry.tokenId,
            // FG's unidentified name: players see what its token is called until the GM identifies it.
            name: seat.role === "dm" ? entry.name : unidentifiedName(entry) || entry.name,
            faction: entry.faction,
            initresult: initShown(entry) ? entry.initresult : undefined,
            init: seat.role === "dm" ? entry.init : undefined,
            hidden: entry.hidden,
            owner: entryOwner,
            mine: seat.role === "player" && entryOwner === seat.name,
            health: status,
            ...(bar !== undefined ? { bar } : {}),
            ...(entry.delayed ? { delayed: true } : {}),
            ...(entry.reacted && (seat.role === "dm" || entryOwner === seat.name) ? { reacted: true } : {}),
            ...(seat.role === "dm" && entry.spent?.length ? { spent: entry.spent } : {}),
            ...(numbers ? { hp, wounds, ...(seat.role === "dm" || entry.faction === "friend" ? { ac } : {}), ...(temp ? { temp } : {}) } : {}),
            effects: entry.effects.filter((effect) => seat.role === "dm" || !effect.gmOnly).map(({ id, label, duration, targets, icon, source, total, paused, gmOnly, inactive, skip, apply, units }) => ({ id, label: aimedLabel(label, targets, seat), duration, ...(icon ? { icon } : {}), ...(source ? { source } : {}), ...(total ? { total } : {}), ...(paused ? { paused } : {}), ...(gmOnly ? { gmOnly } : {}), ...(inactive ? { inactive } : {}), ...(skip ? { skip } : {}), ...(apply ? { apply } : {}), ...(units ? { units } : {}) })),
            targets: seat.role === "dm" || entryOwner === seat.name ? entry.targets.filter((id) => shownIds.has(id)) : [],
            ...(five() ? { deathsaves: isChar || numbers ? deathSaves(entry) : undefined } : {}),
            // A ship: its weapons (and who mans them), Thrust, criticals.
            ...(rec?.type === "starship" ? { ship: shipView(rec, seat) } : {}),
            // 2E: the level a cleric (or a paladin from 3rd) turns undead at.
            ...(d2eTurns > 0 ? { turns: d2eTurns } : {}),
            // Ironsworn: a foe's rank and progress; a character's initiative (in control) and momentum.
            ...(ironOn() ? { iron: isChar ? { control: Boolean(rec.data?.control), momentum: num(rec.data?.momentum, 0), health: num(rec.data?.meters?.health, 0), spirit: num(rec.data?.meters?.spirit, 0) } : { ...(entry.iron ?? { rank: "dangerous", ticks: 0 }), harm: ["troublesome", "dangerous", "formidable", "extreme", "epic"].indexOf(entry.iron?.rank ?? "dangerous") + 1 } } : {}),
            ...(cairnOn() && (numbers || seat.role === "dm") ? { cairn: { ...cairnStr(entry), detachment: !isChar && rc ? rc.npcStats(rec?.data ?? {}).detachment : 0, lostTurn: entry.lostTurn } } : {}),
            // Basic Fantasy: a Cleric turns undead at its level; a monster's morale (the GM's).
            ...(bfTurns > 0 ? { turns: bfTurns } : {}),
            ...(bfNpc ? { morale: bfNpc.morale } : {}),
            // A game defined by its books: the same, from its classes' turning rows and its monsters' lines.
            ...(pgTurns > 0 ? { turns: pgTurns, className: pgDerived.className } : {}),
            ...(pgNpc ? { morale: pgNpc.morale } : {}),
            // Fate: stress boxes, consequences, a hit to absorb, taken out or conceded.
            ...(fateOn() ? { fate: fc.view(entry, seat) } : {}),
            attacks:
              fateOn() && seat.role === "dm" && isNpc
                ? fc.attacksFor(entry)
                : cairnOn() && seat.role === "dm" && isNpc && rc
                ? rc.npcStats(rec.data).attacks.map((attack) => ({ key: attack.key, name: attack.name, bonus: 0, damage: `${attack.damage}${attack.blast ? " blast" : ""}${attack.ignoresarmor ? " ignores armor" : ""}` }))
                : bfNpc
                ? bfNpc.attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.bonus, damage: attack.damage }))
                : pgNpc
                ? pgNpc.attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.bonus, damage: attack.damage }))
                : mgtOn() && seat.role === "dm" && isNpc && rm
                ? rm.npcStats(rec.data).attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.bonus, damage: `${attack.damage}${attack.ap ? ` AP ${attack.ap}` : ""}` }))
                : d2e() && seat.role === "dm" && isNpc && r2e
                ? (() => {
                    const stats = r2e.npcStats(rec.data);
                    return stats.attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.tohit, thaco: stats.thaco, damage: `${attack.damage}${attack.damagelarge && attack.damagelarge !== attack.damage ? ` / ${attack.damagelarge} L` : ""}` }));
                  })()
                : d35() && seat.role === "dm" && record(entry)?.type === "npc" && r35
                ? r35.npcStats(record(entry).data).attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.bonuses[0] ?? 0, bonuses: attack.bonuses, damage: `${attack.damage}${attack.crit.range < 20 || attack.crit.mult > 2 ? ` (${attack.crit.range < 20 ? `${attack.crit.range}-20` : "20"}/x${attack.crit.mult})` : ""}${attack.extra ? ` ${attack.extra}` : ""}`.trim() }))
                : five() && seat.role === "dm" && record(entry)?.type === "npc" && r5
                ? Object.entries(r5.npcAttacks(record(entry).data)).map(([key, attack]) => ({ key, name: attack.name, bonus: attack.bonus, damage: [`${attack.damage} ${attack.dmgtype}`.trim(), ...(attack.extra ?? []).map((part) => `${part.dice} ${part.type}`)].join(" + ") }))
                : seat.role === "dm" && record(entry)?.type === "npc"
                ? Object.entries(record(entry).data?.attacks ?? {}).map(([key, attack]) => ({ key, name: String(attack.name ?? "Attack"), bonus: num(record(entry).data?.bth, 0) + num(attack.bth, 0), damage: String(attack.damage ?? "") }))
                : undefined,
            powers:
              seat.role === "dm" && record(entry)?.type === "npc"
                ? Object.entries(record(entry).data?.powers ?? {})
                    .filter(([, power]) => power && typeof power === "object" && (power.damage || power.heal || power.save || power.failedeffect || power.effect || power.actions))
                    .map(([key, power]) => ({ key, name: String(power.name ?? "Power"), uses: num(power.uses, 0), used: num(entry.used?.[key], 0), damage: String(power.damage ?? ""), save: String(power.save ?? "") }))
                : undefined,
          };
        }),
      };
    },
    entries: () => state.entries,
    health,
    vitals,
    // Adds a character, an NPC record, or a plain creature.
    async add(input, seat) {
      mustGM(seat);
      const { engine, options: opts } = await options();
      cachedThresholds = thresholds(opts);
      const source = input.recordId ? table().records.get(input.recordId) : null;
      if (input.recordId && !source) throw new Error(`No record ${input.recordId}.`);
      if (source?.type === "character" && state.entries.some((entry) => entry.recordId === source.id)) {
        return state.entries.find((entry) => entry.recordId === source.id);
      }
      const added = [];
      const count = Math.min(100, Math.max(1, Math.round(num(input.count, 1))));
      for (let index = 0; index < count; index += 1) {
        let hp = Math.max(0, Math.round(num(input.hp, 0)));
        // Basic Fantasy: a monster's hit dice rolled for its hit points (d8 each; "1d4 HP" as written), at least 1.
        // A game defined by its books: a creature's printed hit points (Orcus's 620, an adventure's kobold's 4) when
        // the record gives them, else its hit dice rolled.
        if (pg() && source && source.type === "npc" && !hp && num(source.data?.hp, 0) > 0) hp = Math.round(num(source.data.hp, 0));
        if ((dbf() || pg()) && source && source.type === "npc" && !hp) {
          await oldReady();
          const stats = ob().npcStats(source.data);
          const dice = String(stats.dice ?? "").trim();
          try {
            hp = Math.max(1, /d/.test(dice) ? table().dice.roll(dice).total : stats.hp || num(dice, 1));
          } catch {
            hp = stats.hp;
          }
        }
        const npc5 = fateOn() && source && source.type !== "character" ? fc.setup(source) : pg() && source && source.type !== "character" ? (await oldReady(), ob().npcStats(source.data)) : dbf() && source && source.type !== "character" ? (await rbfReady, rbf.npcStats(source.data)) : d2e() && source && source.type !== "character" ? (await r2eReady, r2e.npcStats(source.data)) : d35() && source && source.type !== "character" ? (await r35Ready, r35.npcStats(source.data)) : astraOn() && source && source.type !== "character" ? (await raReady, ra.npcStats(source.data)) : mgtOn() && source && source.type !== "character" ? (await rmReady, rm.npcStats(source.data)) : cairnOn() && source && source.type !== "character" ? (await rcReady, rc.npcStats(source.data)) : five() && source && source.type !== "character" ? (await r5Ready, r5.npcStats(source.data)) : null;
        if (npc5 && !hp) hp = npc5.hp;
        // FG's "NPC hit points" option (HRNH): listed (each game's own rule, the default), roll (the
        // hit dice rolled every time), max (the most they can be). Only where the record names its dice.
        const npcHp = table().options?.().npcHp;
        if (source && source.type === "npc" && !num(input.hp, 0) && (npcHp === "roll" || npcHp === "max")) {
          const words = [source.data?.hd, source.data?.hitdice, source.data?.hp, source.data?.hitpoints].map((value) => (typeof value === "object" && value ? JSON.stringify(value) : String(value ?? ""))).join(" ");
          const dice = /(\d*)d(\d+)\s*(?:([+-])\s*(\d+))?/i.exec(words);
          if (dice) {
            const count = Number(dice[1] || 1);
            const sides = Number(dice[2]);
            const bonus = dice[4] ? (dice[3] === "-" ? -1 : 1) * Number(dice[4]) : 0;
            hp = Math.max(1, npcHp === "max" ? count * sides + bonus : table().dice.roll(`${count}d${sides}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`).total);
          }
        }
        if (source?.type === "starship") hp = Math.max(1, num(source.data?.hull?.max, 1));
        if (source && source.type !== "character" && !hp) {
          // SiegeCore getNPCHitPoints: the listed total, else the hit dice rolled (at least 1).
          hp = Math.round(num(source.data?.hptotal, 0));
          // The dice, else the printed hit dice: "9 (d8)" is 9d8, a bare "12" 12d8 (C&C's d8), "1 HP" is 1.
          const printed = String(source.data?.hdtext ?? "").trim();
          const fixed = /^(\d+)\s*hp\b/i.exec(printed);
          if (hp <= 0 && !/\d*d\d+/i.test(String(source.data?.hd ?? "")) && fixed) hp = Number(fixed[1]);
          const fromText = /^(\d+)\s*\(\s*d(\d+)\s*\)/i.exec(printed) ?? (/^(\d+)$/.test(printed) ? [printed, printed, "8"] : null);
          const dice = String(source.data?.hd ?? "").trim() || (fromText ? `${fromText[1]}d${fromText[2]}` : "");
          if (hp <= 0 && /\d*d\d+/i.test(dice)) {
            try {
              hp = Math.max(1, table().dice.roll(dice.replace(/\s+/g, "")).total);
            } catch {
              hp = 1;
            }
          }
        }
        const base = text(input.name, source?.name ?? "Creature").slice(0, 50);
        const entry = cleanEntry({
          recordId: source?.id ?? null,
          tokenId: input.tokenId ?? null,
          name: base,
          faction: input.faction ?? (source?.type === "character" ? "friend" : "foe"),
          init: num(input.init, npc5 ? npc5.init : five() || twoSix() || d35() || d2e() || dbf() || pg() ? 0 : num(source?.data?.initiative?.misc, 0)),
          hp,
          ac: num(input.ac, source?.type === "starship" ? num(source.data?.armour, 0) : npc5 ? npc5.ac : num(source?.data?.ac?.total, twoSix() ? 0 : 10)),
          hidden: Boolean(input.hidden),
        });
        // FG's NPC numbering (the table's option): append (the same name twice numbers them all),
        // random (an unused number from 1 to 20 or more), off (the names as they are).
        const numbering = table().options?.().npcNumbering ?? "append";
        if (source?.type !== "character" && numbering === "random") {
          const used = new Set(state.entries.filter((item) => item.name.replace(/ \d+$/, "") === base).map((item) => Number(/ (\d+)$/.exec(item.name)?.[1] ?? 0)));
          const top = Math.max(20, used.size * 3);
          let pickN = 0;
          for (let tries = 0; tries < 60 && (!pickN || used.has(pickN)); tries += 1) pickN = table().dice.roll(`1d${top}`).total;
          if (used.has(pickN)) for (pickN = 1; used.has(pickN); pickN += 1);
          entry.name = `${base} ${pickN}`;
        } else if (source?.type !== "character" && numbering !== "off") {
          const same = state.entries.filter((item) => item.name === base || item.name.replace(/ \d+$/, "") === base);
          if (same.length > 0) {
            let high = Math.max(0, ...same.map((item) => Number(/ (\d+)$/.exec(item.name)?.[1] ?? 0)));
            for (const item of same) if (!/ \d+$/.test(item.name)) item.name = `${base} ${++high}`;
            entry.name = `${base} ${++high}`;
          }
        }
        // Ironsworn: a foe's rank from its record (its own, or the input's).
        if (ironOn() && source?.type !== "character") entry.iron = cleanEntry({ iron: { rank: input.rank ?? source?.data?.rank ?? "dangerous", ticks: 0 } }).iron;
        state.entries.push(entry);
        added.push(entry);
        // A side given for a creature with a token: the token takes it too.
        if (input.faction && entry.tokenId) table().syncTokenFaction?.(entry);
        // What its token carried out of the fight (a lit torch) comes with it.
        const carried = entry.tokenId ? table().takeTokenEffects?.(entry.tokenId) : null;
        if (carried?.length) entry.effects.push(...carried.map(cleanEffect).filter(Boolean));
      }
      void engine;
      changed();
      return added.length === 1 ? added[0] : added;
    },
    update(id, patch, seat) {
      mustGM(seat);
      const entry = find(id);
      const wasFaction = entry.faction;
      const wasHidden = entry.hidden;
      for (const key of ["name", "faction", "init", "initresult", "hp", "wounds", "ac", "hidden", "tokenId"]) {
        if (patch[key] === undefined) continue;
        const next = cleanEntry({ ...entry, [key]: patch[key] });
        entry[key] = next[key];
      }
      // The tracker's faction and its token's are one (FG's friend/foe on both).
      if (entry.faction !== wasFaction) table().syncTokenFaction?.(entry);
      // FG's reveal: the tracker's eye shows (or hides) its token on the map too.
      if (entry.hidden !== wasHidden) table().syncTokenHidden?.(entry);
      changed();
      return entry;
    },
    // The sheet's concentration cleared outside a fight's own rules (the sheet,
    // the cards' End, a long rest): the effects it held go with it.
    concentrationCleared(recordId) {
      const removed = dropHeld(recordId);
      if (removed) changed();
      return removed;
    },
    remove(id, seat) {
      mustGM(seat);
      const index = state.entries.findIndex((entry) => entry.id === id);
      if (index < 0) throw new Error(`No one on the tracker is ${id}.`);
      const [gone] = state.entries.splice(index, 1);
      // The one whose turn it is leaves: its place is kept, so the next turn goes
      // to whoever followed it this round, and effects are not counted again.
      if (state.active === gone.id) {
        state.active = null;
        state.resume = { initresult: gone.initresult, name: gone.name, id: gone.id };
      }
      for (const entry of state.entries) entry.targets = entry.targets.filter((id) => id !== gone.id);
      // Its effects stay on its token (a torch still burns), its targets go.
      if (gone.tokenId && gone.effects.length) table().giveTokenEffects?.(gone.tokenId, gone.effects);
      changed();
    },
    // Rolls initiative: one entry ("a player may roll their own"), every NPC, or everyone.
    // Every initiative cleared (FG's Clear All Initiatives): no results, no weapons, everyone may roll again.
    clearInit(seat) {
      if (seat.role !== "dm") throw new Error("Only the GM clears initiative.");
      for (const entry of state.entries) {
        entry.initresult = 0;
        delete entry.inititem;
        delete entry.initrolled;
      }
      changed();
    },
    // extra: { weapon } (a sheet's weapon row: initiative with that weapon, where the game takes it).
    async rollInit(which, seat, extra = {}) {
      const pick =
        which === "npcs" ? state.entries.filter((entry) => record(entry)?.type !== "character") : which === "pcs" ? state.entries.filter((entry) => record(entry)?.type === "character") : which === "all" ? state.entries : [find(which)];
      if (pick.length === 0) throw new Error(which === "pcs" ? "No characters are in the fight." : "No one to roll for.");
      if (seat.role !== "dm" && (pick.length !== 1 || owner(pick[0]) !== seat.name)) throw new Error("You can roll initiative for your own character.");
      // Group initiative (the table's option, FG's): one roll for each kind of creature, its copies sharing it.
      const copies = [];
      let leaders = pick;
      if (pick.length > 1 && table().options?.().initGroup === "kind") {
        const seen = new Map();
        leaders = [];
        for (const entry of pick) {
          const key = record(entry)?.type === "character" ? "" : entry.recordId ? `r:${entry.recordId}` : `n:${entry.name.replace(/ \d+$/, "").toLowerCase()}`;
          if (key && seen.has(key)) copies.push([entry, seen.get(key)]);
          else {
            if (key) seen.set(key, entry);
            leaders.push(entry);
          }
        }
      }
      // One roll a side (the table's option, FG 2E's PC versus NPC): the characters and their friends one plain die,
      // their foes another; a tie goes to the characters.
      if (pick.length > 1 && table().options?.().initGroup === "sides") {
        const die = Math.max(2, Math.round(num(registry?.rulesetFor(table().ruleset?.() ?? "").initiativeDie, num((await options()).options?.SIEGE_INIT_DIE, 10))));
        const ours = (entry) => record(entry)?.type === "character" || entry.faction === "friend";
        const pcs = table().roll(`1d${die}`, "[INIT] The party's side", seat.role === "dm" ? "Combat" : seat.name, false).total;
        let foes = table().roll(`1d${die}`, "[INIT] Their foes' side", seat.role === "dm" ? "Combat" : seat.name, true).total;
        if (foes === pcs) foes = lowFirst() ? pcs + 1 : pcs - 1;
        for (const entry of pick) {
          entry.initresult = ours(entry) ? pcs : foes;
          delete entry.inititem;
        }
        changed();
        return;
      }
      const rolled = await this.rollInitFor(leaders, seat, pick.length === 1 ? extra : {});
      if (copies.length) {
        for (const [copy, leader] of copies) copy.initresult = leader.initresult;
        changed();
      }
      return rolled;
    },
    // The initiative of these entries, by the game's rule (rollInit's dice).
    async rollInitFor(pick, seat, extra = {}) {
      const { engine, game, options: opts } = await options();
      const die = Math.max(2, Math.round(num(opts?.SIEGE_INIT_DIE, 10)));
      // A game with no initiative (Forged in the Dark: the action roll decides who acts) says so.
      if (plays().noInitiative) throw new Error(plays().noInitiative);
      // SiegeCore rollTrackerInit: the die, the initiative attribute's bonus
      // (SIEGE_INIT_STAT; none adds nothing) and the entry's own bonus.
      // Fate: no dice, the turn order by a skill (Notice; FAE Quick), or Empathy (Careful) in a mental conflict.
      if (fateOn()) return fc.initiative(pick, seat);
      if (ironOn()) {
        // Ironsworn: no initiative dice: those with the initiative (in control) first, then the rest.
        for (const entry of pick) entry.initresult = record(entry)?.type === "character" ? (record(entry).data?.control ? 3 : 2) : 1;
        changed();
        return;
      }
      if (cairnOn()) {
        // Cairn: the PCs act first, then their opponents (sides, not dice); in
        // the first round each PC saves DEX to act, and loses that turn on a failure.
        await rcReady;
        for (const entry of pick) {
          const linked = record(entry);
          if (linked?.type === "character" || entry.faction === "friend") {
            entry.initresult = 2;
            const score = linked?.type === "character" ? num(linked.data?.attributes?.dex?.score, 10) : rc.npcStats(linked?.data ?? {}).dex;
            const rolled = table().dice.roll("1d20");
            const die = rolled.terms?.[0]?.rolls?.[0] ?? rolled.total;
            const acts = rc.saveResult(die, score);
            entry.lostTurn = acts ? 0 : Math.max(1, state.round);
            table().postRoll(rolled, `[INIT] ${entry.name}: DEX ${score} to act in the first round [${acts ? "SUCCESS" : "FAILURE: loses this turn"} ${die} vs ${score}]`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden, { result: acts ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
          } else {
            entry.initresult = 1;
            entry.lostTurn = 0;
          }
        }
        changed();
        return;
      }
      if (twoSix()) {
        // Apeira Astra: 2d6 + Reflex modifier + Tactics; Traveller: 2d6 + the better of DEX and INT DM (a creature's from its record).
        await rmReady;
        for (const entry of pick) {
          const linked = record(entry);
          let bonus = linked?.type === "character" ? num((mgtOn() ? rm.derive(linked.data) : linked.data)?.initiative?.total, 0) : entry.init;
          // A ship: the pilot's task DM + its Thrust.
          if (linked?.type === "starship") bonus = (await require("./starships.cjs").stationDm(table(), "pilot", linked.data?.crew?.pilot)).dm + num(linked.data?.thrust, 0) + num(entry.init, 0);
          const roll = table().roll(`2d6${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
          entry.initresult = roll.total;
        }
        changed();
        return;
      }
      if (dbf() || pg()) {
        // Basic Fantasy: d6 + the Dexterity bonus (+1 a Halfling), the highest first; a monster's own bonus (0).
        // A game defined by its books: its die and the ability it names (or custom combat.initiative).
        await oldReady();
        for (const entry of pick) {
          const linked = record(entry);
          if (customPg()) {
            const game = pgGame();
            const ic = game.combat.initiative;
            const data = linked?.type === "character" ? ob().derive(linked.data) : linked?.data ?? {};
            const ctx = { ...data, data, entry, $tables: game.lookupTables ?? {} };
            if (ic.fixed) {
              entry.initresult = Math.round(num(rpgExpr.evalExpr(ic.fixed, ctx), entry.init)) + effectBonus(entry, "INIT");
            } else {
              const baseBonus = linked?.type === "character" ? Math.round(num(rpgExpr.evalExpr(ic.bonus, ctx), 0)) : entry.init;
              const bonus = baseBonus + effectBonus(entry, "INIT");
              const roll = table().roll(`${ic.die}${effectDice(entry, "INIT")}${bonus ? signedNum(bonus) : ""}`, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
              entry.initresult = roll.total;
            }
            continue;
          }
          const bonus = (linked?.type === "character" ? num(ob().derive(linked.data).initiative.total, 0) : entry.init) + effectBonus(entry, "INIT");
          if (investigator()) entry.initresult = linked?.type === "character" ? bonus : num(linked?.data?.abilities?.dex?.score, bonus);
          else {
            const roll = table().roll(`${pg() ? pgGame().initiative.die : "1d6"}${effectDice(entry, "INIT")}${bonus ? signedNum(bonus) : ""}`, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
            entry.initresult = roll.total;
          }
        }
        changed();
        return;
      }
      if (d2e()) {
        // 2E: d10 + modifiers (the ruleset's initiativeOf: a weapon's speed factor, else the sheet's
        // own: the Dexterity reaction adjustment off), the lowest first.
        await r2eReady;
        for (const entry of pick) {
          const linked = record(entry);
          const character = linked?.type === "character";
          // A player rolls once a round (FG 2E); again only on purpose (force), and the table is told. The GM any time.
          if (character && seat.role !== "dm" && entry.initrolled && !extra.force) throw new Error(`${entry.name} has rolled initiative this round. Hold Shift to roll again (the table is told).`);
          // A spell's initiative: its casting time (the book's castinitiative), and the caster is Casting it until its turn.
          const spell = extra.spell ? table().records.list({ type: "spell" }).find((item) => item.name.toLowerCase() === String(extra.spell).toLowerCase()) : null;
          if (extra.spell && !spell) throw new Error(`No ${extra.spell} in the active books.`);
          const own = spell ? { bonus: num(spell.data?.castinitiative, 0), item: spell.name } : character ? r2e.initiativeOf(r2e.derive(linked.data), String(extra.weapon ?? "")) : { bonus: linked?.type === "npc" ? r2e.npcInitiativeOf(linked.data) : entry.init, item: "" };
          // INIT effects (numbers and dice) add to it.
          const bonus = own.bonus + effectBonus(entry, "INIT");
          const roll = table().roll(`1d10${effectDice(entry, "INIT")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`, `[INIT] ${entry.name}${own.item ? ` [MOD: ${own.item}]` : ""}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
          if (character && seat.role !== "dm" && entry.initrolled) table().say(`${entry.name} rolls initiative again.`, "Combat");
          entry.initresult = roll.total;
          if (spell) {
            // Casting until it goes off (FG 2E): hit before then, the spell is lost (breakCasting).
            entry.effects = entry.effects.filter((effect) => !/^Casting .*\(C\)/.test(effect.label));
            const casting = cleanEffect({ label: `Casting ${spell.name}; (C)`, duration: 1, init: entry.initresult });
            if (casting) entry.effects.push(casting);
          }
          // Only a player's own roll counts (the GM's rolls for the table, as FG's tracker menu, do not).
          if (character && seat.role !== "dm") entry.initrolled = true;
          if (own.item) entry.inititem = own.item;
          else delete entry.inititem;
        }
        changed();
        return;
      }
      if (five() || d35()) {
        // FG 5E and 3.5E: d20 + the initiative bonus + INIT effects.
        for (const entry of pick) {
          const linked = record(entry);
          const bonus = (linked?.type === "character" ? num(linked.data?.initiative?.total, 0) : entry.init) + effectBonus(entry, "INIT");
          const roll = table().roll(`1d20${effectDice(entry, "INIT")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
          entry.initresult = roll.total;
        }
        changed();
        return;
      }
      const stat = String(opts?.SIEGE_INIT_STAT ?? "").toLowerCase();
      for (const entry of pick) {
        const score = record(entry)?.data?.attributes?.[stat]?.score;
        const bonus = entry.init + (score != null ? engine.abilityBonus(score, game) : 0) + effectBonus(entry, "INIT");
        const extraDice = effectDice(entry, "INIT");
        const formula = bonus === 0 ? `1d${die}${extraDice}` : `1d${die}${extraDice}${bonus > 0 ? "+" : ""}${bonus}`;
        const roll = table().roll(formula, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
        entry.initresult = roll.total;
      }
      changed();
    },
    // Next turn (CombatManager.nextActor). A player may end their own turn.
    async next(seat) {
      return asStep("turn", () => this.nextStep(seat));
    },
    async nextStep(seat) {
      const { options: opts } = await options();
      cachedThresholds = thresholds(opts);
      const list = sorted();
      if (list.length === 0) throw new Error("No one is on the tracker.");
      const active = list.find((entry) => entry.id === state.active) ?? null;
      if (seat.role !== "dm" && (!active || owner(active) !== seat.name)) throw new Error("It is not your turn.");
      // The table's option: a creature's targets clear when its turn ends.
      if (active && table().options?.().clearTargets === "turn") active.targets = [];
      // FG's skip once: an effect skipped counts from this turn on.
      for (const entry of state.entries) for (const effect of entry.effects ?? []) if (effect.skip) delete effect.skip;
      // Repeated saves at the end of its turn (2024 Sleep, Hold Person).
      if (active && state.round > 0) await endOfTurnSaves(active);
      // The active entry was removed mid-turn: carry on after its place.
      const resume = !active && state.resume && state.round > 0 ? state.resume : null;
      // Act now: the order goes on after the one it cut in after.
      const cut = active?.actingNow ? list.find((entry) => entry.id === active.actingNow) ?? null : null;
      if (active) delete active.actingNow;
      const at = cut ?? active;
      const index = at ? list.indexOf(at) : resume ? list.filter((entry) => order(resume, entry) > 0).length - 1 : -1;
      const from = at ? rank(at.initresult) : resume ? rank(resume.initresult) : Infinity;
      let nextIndex = -1;
      for (let i = index + 1; i < list.length; i += 1) {
        if (list[i] === active || list[i].actedRound === state.round) continue;
        if (!skips(list[i], opts)) {
          nextIndex = i;
          break;
        }
        table().say(`[TURN] ${list[i].name}`, "Combat", true);
      }
      if (nextIndex >= 0) {
        const upcoming = list[nextIndex];
        // Entering Round 1 from Round 0 starts combat without expiring pre-combat 1-round effects.
        if (state.round > 0) passInitiative(from, rank(upcoming.initresult));
        state.active = upcoming.id;
        state.resume = null;
        if (state.round === 0) {
          state.round = 1;
          table().say(`[ROUND ${state.round}]`, "Combat");
        }
        await startTurn(upcoming, opts);
      } else {
        await this.nextRoundStep({ role: "dm", name: "Combat" }, opts);
      }
      changed();
    },
    // A new round (CombatManager.nextRound): the rest of the round passes,
    // "[ROUND n]", and the first actor starts.
    async nextRound(seat, known) {
      mustGM(seat);
      return asStep("round", () => this.nextRoundStep(seat, known));
    },
    async nextRoundStep(seat, known) {
      const opts = known ?? (await options()).options;
      const list = sorted();
      const active = list.find((entry) => entry.id === state.active) ?? null;
      // The rest of the round passes from the active entry's count (or the removed one's place).
      // Before round 1 begins (wasRound === 0), do not expire pre-combat 1-round effects.
      const wasRound = state.round;
      const resume = !active && state.resume && wasRound > 0 ? state.resume : null;
      if (wasRound > 0) passInitiative(active ? rank(active.initresult) : resume ? rank(resume.initresult) : Infinity, -Infinity);
      state.active = null;
      state.resume = null;
      state.round += 1;
      table().say(`[ROUND ${state.round}]`, "Combat");
      // Starship Tactical SSD round tick: open hull breaches drain O2; reactors cool down.
      if (state.round > 1 && typeof rs?.tickSsdRound === "function") {
        for (const entry of state.entries) {
          const rec = record(entry);
          if (rec?.type !== "starship" || health(entry).status === "Destroyed") continue;
          const ticked = rs.tickSsdRound(rec.data);
          if (ticked.openBreaches > 0 || ticked.cooled > 0) {
            table().records.update(rec.id, { data: ticked.data }, table().seat, { replace: true });
            if (ticked.openBreaches > 0) {
              table().say(`[LIFE SUPPORT] ${rec.name}: ${ticked.openBreaches} unsealed hull breach${ticked.openBreaches > 1 ? "es" : ""} -> O2 ${ticked.oxygenLeft}/${ticked.data.ssd.oxygen.max}${ticked.oxygenLeft <= 0 ? " — OXYGEN DEPLETED!" : ""}.`, "Combat", Boolean(entry.hidden));
            }
          }
        }
      }
      // A new round: everyone may roll initiative again.
      for (const entry of state.entries) delete entry.initrolled;
      // FG's house rule: everyone rolls initiative again each round (the GM rolls for all).
      if (table().options?.().initEachRound && state.round > 1) await this.rollInit("all", { role: "dm", name: "Combat" });
      // FG's "stop at round start": the new round waits for the GM's next click before anyone acts.
      if (table().options?.().roundStop && state.round > 1) {
        changed();
        return;
      }
      const first = sorted().find((entry) => !skips(entry, opts));
      if (first) {
        if (wasRound > 0) passInitiative(Infinity, rank(first.initresult));
        state.active = first.id;
        await startTurn(first, opts);
      }
      changed();
    },
    // The GM's corrections (FG's round counter and turn arrow): the turn
    // before this one (the last of the round before, from the first), the
    // round back by one, or the turn given to anyone. A turn's start (ongoing
    // damage, durations) is not run again, so a correction costs nothing twice.
    previous(seat) {
      mustGM(seat);
      const step = steps.pop();
      if (step) {
        const restored = undoStep(step);
        undoSay("BACK", restored);
        changed();
        return { round: state.round, active: state.active, undone: step.label, restored };
      }
      const list = sorted();
      if (list.length === 0) throw new Error("No one is on the tracker.");
      const at = list.findIndex((entry) => entry.id === state.active);
      if (at > 0) state.active = list[at - 1].id;
      else if (state.round > 1) {
        state.round -= 1;
        state.active = list[list.length - 1].id;
        table().say(`[ROUND ${state.round}] (back)`, "Combat");
      } else throw new Error("This is the first turn of the fight.");
      state.resume = null;
      const entry = list.find((item) => item.id === state.active);
      table().say(`[TURN] ${entry.name} (back)`, "Combat", entry.hidden);
      changed();
      return { round: state.round, active: state.active };
    },
    // FG's round counter typed in: the number alone (a slip put right), forwards or back; nothing is counted down or undone.
    setRound(round, seat) {
      mustGM(seat);
      if (state.round === 0) throw new Error("The fight has not started.");
      const next = Math.round(Number(round));
      if (!Number.isFinite(next) || next < 1 || next > 9999) throw new Error("A round is a number from 1.");
      state.round = next;
      table().say(`[ROUND] Round ${next} (set by the GM)`, "Combat", false);
      changed();
      return { round: state.round };
    },
    // FG's menu: delete the foes (faction foe) or everyone not friendly (foes, neutrals and those without a side).
    removeFaction(which, seat) {
      mustGM(seat);
      const gone = state.entries.filter((entry) => (which === "nonfriend" ? entry.faction !== "friend" : entry.faction === which)).map((entry) => entry.id);
      for (const id of gone) api.remove(id, seat);
      return { removed: gone.length };
    },
    // FG's menu: clear every effect on the tracker (the GM's own too).
    clearEffects(seat) {
      mustGM(seat);
      let cleared = 0;
      for (const entry of state.entries) {
        cleared += entry.effects.length;
        entry.effects = [];
      }
      changed();
      return { cleared };
    },
    roundBack(seat) {
      mustGM(seat);
      if (state.round <= 1) throw new Error("This is the first round.");
      const target = state.round - 1;
      if (steps.length && steps.some((step) => step.before.round <= target)) {
        const restored = [];
        while (steps.length && state.round > target) restored.push(...undoStep(steps.pop()));
        undoSay("ROUND BACK", restored);
        changed();
        return { round: state.round, active: state.active, restored };
      }
      state.round -= 1;
      table().say(`[ROUND ${state.round}] (back)`, "Combat");
      changed();
      return { round: state.round, active: state.active };
    },
    // Delay (the active creature's row): it leaves the order and the turn passes on; its owner or the GM.
    // FG's Next Round menu: advance 5, 10, 15 or 20 rounds at once (each round as Next round has it).
    async advanceRounds(count, seat) {
      mustGM(seat);
      const rounds = Math.max(1, Math.min(100, Math.round(num(count, 1))));
      for (let step = 0; step < rounds; step++) await this.nextRound(seat);
      return { round: state.round };
    },
    // FG's Wnd and Tmp typed on a row: the wounds (a character's on its sheet) and a character's temporary hit points,
    // set as they are typed (no damage or healing rules run).
    setHealth(id, patch, seat) {
      mustGM(seat);
      const entry = find(id);
      const now = vitals(entry);
      const wounds = patch.wounds === undefined ? now.wounds : Math.max(0, Math.round(num(patch.wounds, now.wounds)));
      const temp = patch.temp === undefined ? undefined : Math.max(0, Math.round(num(patch.temp, 0)));
      setVitals(entry, wounds, temp);
      changed();
      return vitals(entry);
    },
    // FG's initiative dragged onto another row: the two swap places.
    swapInitiative(id, otherId, seat) {
      mustGM(seat);
      const a = find(id);
      const b = find(otherId);
      [a.initresult, b.initresult] = [b.initresult, a.initresult];
      changed();
      return { [a.name]: a.initresult, [b.name]: b.initresult };
    },
    // FG 5E's [USED] on an NPC's action: spent (on) or ready again.
    spendAction(id, name, on, seat) {
      mustGM(seat);
      const entry = find(id);
      const action = text(name, "").slice(0, 120);
      if (!action) throw new Error("Which action?");
      const list = new Set(entry.spent ?? []);
      if (on) list.add(action);
      else list.delete(action);
      entry.spent = [...list];
      if (!entry.spent.length) delete entry.spent;
      changed();
      return { spent: entry.spent ?? [] };
    },
    // FG 5E's React? box: the GM or the creature's owner marks its reaction spent (or back).
    reaction(id, on, seat) {
      const entry = find(id);
      if (seat.role !== "dm" && owner(entry) !== seat.name) throw new Error("That is not yours.");
      if (on) entry.reacted = true;
      else delete entry.reacted;
      changed();
      return entry;
    },
    // FG's Clear Expiring Effects: every effect with rounds left comes off (those without a duration stay).
    clearTimedEffects(seat) {
      mustGM(seat);
      let removed = 0;
      for (const entry of state.entries) {
        const before = entry.effects.length;
        entry.effects = entry.effects.filter((effect) => !(num(effect.duration, 0) > 0));
        removed += before - entry.effects.length;
      }
      changed();
      return { removed };
    },
    async delay(id, seat) {
      const entry = find(id);
      if (seat.role !== "dm" && owner(entry) !== seat.name) throw new Error("That is not yours to delay.");
      if (state.active !== entry.id) throw new Error(`${entry.name} can delay only on its own turn.`);
      // One step (Back undoes it whole): it waits, and the turn passes on.
      await asStep("delay", async () => {
        entry.delayed = true;
        table().say(`[DELAY] ${entry.name} waits.`, "Combat", Boolean(entry.hidden));
        await this.nextStep({ role: "dm", name: "Combat" });
      });
      return entry;
    },
    // Act now: a delayed creature takes its turn at once, after the one acting now; its initiative becomes theirs.
    async actNow(id, seat) {
      const entry = find(id);
      if (seat.role !== "dm" && owner(entry) !== seat.name) throw new Error("That is not yours.");
      if (!entry.delayed) throw new Error(`${entry.name} is not delaying.`);
      await asStep("act now", async () => {
        const now = state.entries.find((item) => item.id === state.active) ?? null;
        // The one it cuts in after has had its turn: its repeated saves at the end of it.
        if (now && now !== entry && state.round > 0) await endOfTurnSaves(now);
        delete entry.delayed;
        if (now) {
          entry.initresult = now.initresult;
          entry.actingNow = now.id;
        }
        state.active = entry.id;
        state.resume = null;
        if (state.round === 0) state.round = 1;
        // It has had its turn this round: the order does not come round to it again (a tie at its new initiative).
        entry.actedRound = state.round;
        table().say(`[ACT NOW] ${entry.name}`, "Combat", Boolean(entry.hidden));
        const { options: opts } = await options();
        await startTurn(entry, opts);
      });
      changed();
      return entry;
    },
    setTurn(id, seat) {
      mustGM(seat);
      find(id);
      let result = null;
      asStep("set", () => {
        result = this.setTurnStep(id, seat);
      }).catch(() => undefined);
      return result;
    },
    setTurnStep(id, seat) {
      const entry = find(id);
      state.active = entry.id;
      state.resume = null;
      if (state.round === 0) {
        state.round = 1;
        table().say(`[ROUND ${state.round}]`, "Combat");
      }
      table().say(`[TURN] ${entry.name}`, "Combat", entry.hidden);
      changed();
      return { round: state.round, active: state.active };
    },
    // Ends the fight: the round goes to 0; optionally the NPCs leave.
    end(seat, { removeNpcs = false } = {}) {
      mustGM(seat);
      steps.length = 0;
      state.round = 0;
      state.active = null;
      state.resume = null;
      if (removeNpcs) {
        // The NPCs leave the tracker; what is on them stays on their tokens.
        for (const entry of state.entries) if (record(entry)?.type !== "character" && entry.tokenId && entry.effects.length) table().giveTokenEffects?.(entry.tokenId, entry.effects);
        state.entries = state.entries.filter((entry) => record(entry)?.type === "character");
      }
      // The fight's round markers and pending attack results go with it (bleeding
      // counts from round 1 again in the next fight).
      for (const entry of state.entries) {
        entry.initresult = 0;
        entry.bleedRound = -1;
        entry.hitOn = null;
        entry.effectOn = null;
        entry.lostTurn = 0;
        // Delay and Act now are this fight's: no one waits, or has had its turn, in the next; nor has rolled
        // initiative (a player's roll is not refused as a second one) or spent its reaction.
        delete entry.delayed;
        delete entry.actingNow;
        delete entry.actedRound;
        delete entry.initrolled;
        delete entry.inititem;
        delete entry.reacted;
      }
      for (const key of Object.keys(moraleDone)) delete moraleDone[key];
      // Bookkeeping: whoever shot is told what ammunition can be picked up.
      table().bookkeeping?.fightOver();
      // Fate: the conflict is over: everyone's stress clears (consequences stay), the out come back.
      if (fateOn()) return fc.endConflict().then(() => changed());
      changed();
    },
    // Fate: a hit absorbed as its player chooses (choice: { plan, box, consequences, names } or { out: true }).
    absorb(id, choice, seat) {
      if (!fateOn()) throw new Error("Absorbing shifts is Fate's.");
      return fc.absorb(String(id ?? ""), choice ?? {}, seat);
    },
    // Fate: conceding before being taken out (a fate point, and one a consequence taken).
    concede(id, seat) {
      if (!fateOn()) throw new Error("Conceding is Fate's.");
      return fc.concede(String(id ?? ""), seat);
    },
    // Morale, by the campaign's game. AD&D 2E: one creature's 2d10 at or under its rating. Basic Fantasy: one creature's 2d6 at or
    // under its score (bonus: the GM's adjustment). Cairn: the side's WIL saves
    // now (id: that creature alone; faction: everyone of it still standing).
    async morale(idOrFaction, bonus, seat) {
      if (dbf() || pg() || d2e()) return morale(String(idOrFaction), Number(bonus) || 0, seat);
      mustGM(seat);
      if (!cairnOn()) throw new Error("Morale is Basic Fantasy's, AD&D 2E's and Cairn's.");
      await rcReady;
      const one = state.entries.find((entry) => entry.id === idOrFaction);
      if (one) return [await moraleRoll(one, "the GM asks")];
      return moraleCheck(FACTIONS.includes(idOrFaction) ? idOrFaction : "foe", true);
    },
    // Cairn: several attackers at one foe, the highest die kept.
    attackTogether(ids, targetId, seat, from) {
      if (!cairnOn()) throw new Error("Attacking together is Cairn's.");
      return attackTogetherCairn((Array.isArray(ids) ? ids : []).map(String).slice(0, 20), String(targetId ?? ""), seat, from);
    },
    addEffect(id, input, seat) {
      mustGM(seat);
      const entry = find(id);
      const active = state.entries.find((item) => item.id === state.active);
      const asked = cleanEffect({ ...inRounds(input, rulesetActions()?.roundSeconds ?? 6), init: active ? active.initresult : entry.initresult });
      if (!asked) throw new Error("What effect?");
      const effect = withoutImmune(entry, asked);
      if (!effect) {
        changed();
        return { immune: true, label: asked.label };
      }
      entry.effects.push(effect);
      table().say(`Effect ['${effect.label}'] -> [to ${entry.name}]`, "Combat", effect.gmOnly || entry.hidden);
      changed();
      return effect;
    },
    removeEffect(id, effectId, seat) {
      mustGM(seat);
      const entry = find(id);
      entry.effects = entry.effects.filter((effect) => effect.id !== effectId);
      changed();
    },
    // A damage card's button (the GM's): what that creature takes now.
    async applyCard(cardId, targetId, mult, seat) {
      mustGM(seat);
      return applyCard(cardId, targetId, mult);
    },
    // A chat roll dropped on a creature (FG's drop of a chat result, the GM's):
    // damage with its type (resistances count), healing, or an attack total
    // against its AC (the effects' AC too); the roll's own result, no new roll.
    async dropRoll(targetId, roll, seat) {
      mustGM(seat);
      const target = find(targetId);
      const { options: opts } = await options();
      const name = text(roll?.name, "Roll").slice(0, 80);
      if (roll?.kind === "attack") {
        if (d2e() || twoSix() || cairnOn() || fateOn() || ironOn()) throw new Error("A dropped attack is compared with AC in the games that roll d20 + bonus against it: here, attack from the tracker or the sheet.");
        const total = Math.round(num(roll.total, 0));
        const die = Math.round(num(roll.natural, 0));
        const ac = vitals(target).ac + effectBonus(target, "AC");
        const crit = die === 20;
        const hit = crit || (die !== 1 && total >= ac);
        table().say(`[ATTACK] ${name} -> ${target.name}: ${crit ? "CRITICAL HIT" : hit ? "HIT" : "MISS"} (${total} vs AC ${ac})`, "Combat", Boolean(target.hidden));
        // The attacker's next damage lands on this creature only if it hit (FG's attack-then-damage).
        const source = roll.by ? state.entries.find((entry) => entry.name === roll.by) : null;
        if (source) source.hitOn = { ...(source.hitOn ?? {}), [target.id]: crit ? "crit" : hit ? "hit" : "miss" };
        changed();
        return { hit, crit, ac, total };
      }
      const amount = Math.max(0, Math.round(num(roll?.total, 0)));
      if (roll?.kind === "heal") {
        const healed = await healBy(target, amount, `[HEAL] ${name}`);
        changed();
        return { healed };
      }
      const dealt = damageTaken(target, amount, roll?.type);
      if (dealt.amount > 0) await applyWounds(target, dealt.amount, `[DAMAGE] ${name}${dealt.note}`, opts);
      else table().say(`[DAMAGE] ${name} -> ${target.name}: no damage${dealt.note}`, "Combat", Boolean(target.hidden));
      changed();
      return { damage: dealt.amount, note: dealt.note.trim() };
    },
    // The Effects list's own hands (electron/effects.cjs checks who may): an effect
    // put on, taken off or changed (put out, relit, its time or words), no GM check here.
    putOn(id, input) {
      const entry = find(id);
      const active = state.entries.find((item) => item.id === state.active);
      const asked = cleanEffect({ ...inRounds(input, rulesetActions()?.roundSeconds ?? 6), id: undefined, init: active ? active.initresult : entry.initresult });
      if (!asked) throw new Error("What effect?");
      const effect = withoutImmune(entry, asked);
      if (!effect) return { immune: true, label: asked.label };
      entry.effects.push(effect);
      changed();
      return effect;
    },
    takeOff(id, effectId) {
      const entry = find(id);
      const gone = entry.effects.find((effect) => effect.id === effectId);
      if (!gone) throw new Error("That effect is gone.");
      entry.effects = entry.effects.filter((effect) => effect !== gone);
      changed();
      return gone;
    },
    changeEffect(id, effectId, patch) {
      const entry = find(id);
      const effect = entry.effects.find((item) => item.id === effectId);
      if (!effect) throw new Error("That effect is gone.");
      const next = cleanEffect({ ...effect, ...patch, id: effect.id });
      if (!next) throw new Error("An effect needs words.");
      Object.keys(effect).forEach((key) => delete effect[key]);
      Object.assign(effect, next);
      changed();
      return effect;
    },
    owner: (entry) => owner(entry),
    async damage(id, amount, seat) {
      mustGM(seat);
      const { options: opts } = await options();
      const value = Math.round(num(amount, 0));
      if (value <= 0) throw new Error("How much damage?");
      // As any damage (5E's massive damage house rule reads it too).
      await woundsLanded(find(id), value, "[DAMAGE]", opts);
    },
    async heal(id, amount, seat) {
      mustGM(seat);
      const { options: opts } = await options();
      const entry = find(id);
      // Fate: healing on the tracker clears the stress (consequences recover on the sheet).
      if (fateOn()) return fc.clearStress(entry);
      let value = Math.round(num(amount, 0));
      if (value <= 0) throw new Error("How much healing?");
      const { hp, wounds } = vitals(entry);
      const current = hp - wounds;
      const { dead, dying } = five() || d35() || d2e() || dbf() || pg() ? thresholdsFor(entry) : thresholds(opts);
      if (twoSix()) {
        if (health(entry).status === "Dead") {
          table().say("Healing cannot restore the dead.", "Combat", true);
          return;
        }
        await applyWounds(entry, -Math.min(value, wounds), "[HEAL]", opts);
        return;
      }
      if (five() && health(entry).status === "Dead") {
        table().say("Healing cannot restore a dead creature. Explicit revival is required.", "Combat", true);
        return;
      }
      if (five()) {
        // As any healing (5E's exhaustion from dying house rule reads it too).
        await healBy(entry, value, "[HEAL]");
        return;
      }
      if (current <= dead) {
        table().say("Healing cannot restore a dead creature. Explicit revival is required.", "Combat", true);
        return;
      }
      if (String(opts?.SIEGE_NEGATIVE_HEAL_CAP ?? "off").toLowerCase() === "on" && current < 0 && current >= -6) value = Math.min(value, Math.max(wounds - hp, 0));
      if (current <= dying && current > dead) entry.stabilized = true;
      value = Math.min(value, wounds);
      if (value <= 0) {
        changed();
        return;
      }
      await applyWounds(entry, -value, "[HEAL]", opts);
      if (vitals(entry).wounds <= 0) entry.stabilized = false;
    },
    // Targets: the GM sets any entry's; a player sets their own character's.
    target(sourceId, targetId, on, seat) {
      const source = find(sourceId);
      if (seat.role !== "dm" && owner(source) !== seat.name) throw new Error("You can target only with your own character.");
      // A player cannot target a creature hidden from them.
      if (on && seat.role !== "dm" && find(targetId).hidden) throw new Error(`No creature ${targetId}.`);
      find(targetId);
      source.targets = source.targets.filter((id) => id !== targetId);
      if (on) source.targets.push(targetId);
      changed();
      return source.targets;
    },
    // Everyone on the tracker whose token lies within radius feet of a point (a
    // Sleep or a fireball's area): the source's targets become them. faction
    // "foe", "friend" or "neutral" narrows it; the source is never its own target.
    targetArea(sourceId, { x, y, radius, faction = null }, seat, tokenAt) {
      const source = find(sourceId);
      if (seat.role !== "dm" && owner(source) !== seat.name) throw new Error("You can target only with your own character.");
      const reach = Math.max(0, num(radius, 0));
      const inside = state.entries.filter((entry) => {
        if (entry.id === source.id || (faction && entry.faction !== faction)) return false;
        // A player's area never reaches a creature hidden from them.
        if (seat.role !== "dm" && entry.hidden) return false;
        // The dead are no one's target.
        if (health(entry).status === "Dead") return false;
        const token = tokenAt(entry);
        return token && Math.hypot(token.x - x, token.y - y) <= reach + 1e-6;
      });
      source.targets = inside.map((entry) => entry.id);
      changed();
      return inside.map((entry) => entry.name);
    },
    // Clears the source's targets: all, or only its side's ("friend") or the other side's ("foe").
    clearTargets(sourceId, seat, faction = null) {
      const source = find(sourceId);
      if (seat.role !== "dm" && owner(source) !== seat.name) throw new Error("You can clear only your own targets.");
      if (faction === "friend" || faction === "foe") {
        const want = faction === "friend" ? source.faction : otherSide(source.faction);
        source.targets = source.targets.filter((id) => state.entries.find((entry) => entry.id === id)?.faction !== want);
      } else source.targets = [];
      changed();
      return source.targets;
    },
    // FG's target friendlies / target foes (the map toolbar): every creature of
    // the source's side (itself too, so a blessing can take the caster), or of
    // the other side (friends and foes face each other; neutrals are targeted
    // by hand). The dead are left out, and for a player the hidden. onMap: only
    // creatures with a token on the map the toolbar belongs to.
    targetFaction(sourceId, faction, seat, onMap = () => true) {
      const source = find(sourceId);
      if (seat.role !== "dm" && owner(source) !== seat.name) throw new Error("You can target only with your own character.");
      const want = faction === "friend" ? source.faction : otherSide(source.faction);
      const picked = state.entries.filter((entry) => entry.faction === want && (faction === "friend" || entry.id !== source.id) && health(entry).status !== "Dead" && (seat.role === "dm" || !entry.hidden) && onMap(entry));
      source.targets = [...source.targets.filter((id) => state.entries.find((entry) => entry.id === id)?.faction !== want), ...picked.map((entry) => entry.id)].slice(0, 100);
      changed();
      return picked.map((entry) => entry.name);
    },
    // Several creatures targeted at once (a box dragged in target mode, a
    // template's area): they become the targets, or join them (add).
    targetIds(sourceId, ids, seat, add = false) {
      const source = find(sourceId);
      if (seat.role !== "dm" && owner(source) !== seat.name) throw new Error("You can target only with your own character.");
      const picked = ids.map((id) => state.entries.find((entry) => entry.id === id)).filter((entry) => entry && (seat.role === "dm" || !entry.hidden));
      source.targets = [...new Set([...(add ? source.targets : []), ...picked.map((entry) => entry.id)])].slice(0, 100);
      changed();
      return picked.map((entry) => entry.name);
    },
    // An attack (SiegeCore ActionAttack): d20 + the attack's bonus + ATK effects,
    // one roll per target against its AC + AC effects; equal hits.
    // who: { recordId } for a character (weapon: inventory key), or { entryId }
    // for an NPC (weapon: its attacks key).
    async attack(who, weaponKey, seat, from, attackOptions = {}) {
      const { engine, game, options: opts } = await options();
      const plan = this.weapon(who, weaponKey, engine, game, opts, seat);
      const source = plan.entry;
      checkMeleeReach(plan, source);
      if (investigator()) return attackInvestigator(plan, from, attackOptions);
      if (customPg()) return spending([source, ...(source?.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id))], attackCustom(plan, from, attackOptions), false);
      // Bookkeeping: a launcher's ammunition spent (a shot a swing), the attack refused with none left.
      const shot = await table().bookkeeping?.fire(plan, weaponKey, attackOptions);
      if (shot && !shot.ok) return [{ refused: shot.reason }];
      if (fateOn()) return fc.attack(plan, from, attackOptions);
      if (cairnOn()) return attackCairn(plan, from, attackOptions);
      const rolledOn = [source, ...(source?.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id))];
      if (twoSix()) return spending(rolledOn, attackAstra(plan, from), false);
      if (five()) return attack5e(plan, from);
      if (d35()) return spending(rolledOn, attack35(plan, from, attackOptions), false);
      if (d2e()) return spending(rolledOn, attack2e(plan, from, attackOptions), false);
      if (dbf() || pg()) return spending(rolledOn, attackBf(plan, from, attackOptions), false);
      if (plan.item && plan.record) {
        const fired = fireAmmunition(plan.record, plan.item, opts);
        if (!fired.ok) return [{ refused: `no ${plan.item.ammotype} left` }];
      }
      const atk = plan.bonus + effectBonus(source, "ATK");
      const formula = `1d20${atk >= 0 ? "+" : ""}${atk}`;
      const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
      const targets = (source?.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id)).filter(Boolean);
      const results = [];
      const natural = (roll) => roll?.terms?.[0]?.rolls?.[0];
      // CKG Chapter 17: a natural 20 is a critical hit, a natural 1 a fumble.
      // (A natural 20 that still misses the AC is no critical.)
      const krit = async (roll, target, hit = true) => {
        const die = natural(roll);
        if (die === 20 && target && hit) return resolveKrit("crit", source, target, plan.type === "ranged", opts);
        if (die === 1) return resolveKrit("fumble", source, target, plan.type === "ranged", opts);
        return null;
      };
      if (targets.length === 0) {
        const roll = table().roll(formula, `[ATTACK]${kind} ${plan.name}`, from, false, { result: "NO TARGET", by: plan.actor });
        const result = await krit(roll, null);
        results.push({ total: roll.total, hit: null, natural: natural(roll), ...(result ? { krit: result } : {}) });
      }
      for (const target of targets) {
        const ac = vitals(target).ac + effectBonus(target, "AC");
        const rolled = table().act(formula, "attack");
        const hit = rolled.total >= ac;
        const label = `[ATTACK]${kind} ${plan.name} [AC ${ac}] [${hit ? "HIT" : "MISS"} ${rolled.total} vs ${ac}] -> [at ${target.name}]`;
        postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: hit ? "HIT" : "MISS", by: plan.actor, against: ac, target: target.name }, plan.entry, target);
        const result = await krit(rolled, target, hit);
        results.push({ target: target.name, total: rolled.total, ac, hit, natural: natural(rolled), ...(result ? { krit: result } : {}) });
      }
      for (const entry of [source, ...targets]) if (entry) spendApplied(entry);
      return results;
    },
    // Damage (CoreRPG ActionDamage): the weapon's dice + its damage bonus + the
    // damage attribute (SIEGE_MELEE_DMG_STAT / SIEGE_RANGED_DMG_STAT) + DMG
    // effects, rolled once and applied to every target.
    async damageRoll(who, weaponKey, seat, from) {
      const { engine, game, options: opts } = await options();
      cachedThresholds = thresholds(opts);
      const plan = this.weapon(who, weaponKey, engine, game, opts, seat);
      if (fateOn()) throw new Error("In Fate an attack's shifts are its harm: Attack rolls both sides.");
      if (!plan.damage) throw new Error(`${plan.name} has no damage.`);
      checkMeleeReach(plan, plan.entry);
      if (investigator()) return damageInvestigator(plan, from, opts);
      if (customPg()) return spending(plan.entry, damageCustom(plan, from, opts));
      if (cairnOn()) throw new Error("In Cairn attacks always hit: Attack rolls the damage and takes off the Armor.");
      if (twoSix()) return spending(plan.entry, damageAstra(plan, from, opts));
      if (five()) return damage5e(plan, from, opts);
      if (d35()) return spending(plan.entry, damage35(plan, from, opts));
      if (d2e()) return spending(plan.entry, damage2e(plan, from, opts));
      if (dbf() || pg()) return spending(plan.entry, damageBf(plan, from, opts));
      const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG");
      let formula = `${plan.damage.replace(/\s+/g, "")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`;
      const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
      const targets = (plan.entry?.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id)).filter(Boolean);
      // A critical's mark (maximum, an extra die, doubled...) changes this roll and is used up.
      await kritsReady;
      let tag = "";
      const mark = plan.entry?.effects.find((effect) => krits.isMark(effect.label));
      if (mark) {
        const marked = krits.markedFormula(plan.damage, bonus, mark.label);
        if (marked) {
          formula = marked.formula;
          tag = ` ${marked.tag}`;
        }
        plan.entry.effects = plan.entry.effects.filter((effect) => effect !== mark);
        changed();
      }
      const card = newCard("damage", plan.dmgtype, plan.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${plan.name}${plan.dmgtype ? ` [TYPE: ${plan.dmgtype}]` : ""}${tag}`, from, false, { by: plan.actor, card: card.id });
      // CoreRPG: damage is at least 1 when dice were rolled.
      const amount = Math.max(1, roll.total);
      card.total = amount;
      for (const target of targets) await landOn(card, target, amount, `[DAMAGE] ${plan.name}`, opts);
      if (!targets.length) publish(card);
      spendApplied(plan.entry, true);
      // The table's option: targets clear once the attack's damage is rolled.
      if (plan.entry && table().options?.().clearTargets === "action") {
        plan.entry.targets = [];
        changed();
      }
      return { total: amount, targets: targets.map((target) => target.name) };
    },
    // What a creature attacks with, and its numbers.
    weapon(who, weaponKey, engine, game, opts, seat) {
      // A character's tracker row is its character: its sheet's weapons (an NPC's row reads its block's attacks).
      if (who?.entryId && !who.recordId) {
        const row = state.entries.find((entry) => entry.id === who.entryId);
        const linked = row?.recordId ? table().records.get(row.recordId) : null;
        if (linked?.type === "character") who = { recordId: linked.id };
      }
      if (fateOn()) return fc.weapon(who, weaponKey, seat);
      if (ironOn()) throw new Error("Ironsworn has no attack rolls: make a move (Strike, Clash) from the sheet against a foe, or mark its progress.");
      if (cairnOn()) return weaponCairn(who, weaponKey, seat);
      if (mgtOn()) return weaponMgt(who, weaponKey, seat);
      if (astraOn()) return weaponAstra(who, weaponKey, seat);
      if (five()) return weapon5e(who, weaponKey, seat);
      if (d35()) return weapon35(who, weaponKey, seat);
      if (d2e()) return weapon2e(who, weaponKey, seat);
      if (investigator()) {
        if (!rpg) throw new Error("Investigator rules are still loading.");
        return weaponInvestigator(who, weaponKey, seat);
      }
      if (customPg()) {
        if (!rpg || !rpgExpr) throw new Error("Custom ruleset rules are still loading.");
        return weaponCustom(who, weaponKey, seat);
      }
      if (dbf() || pg()) return weaponBf(who, weaponKey, seat);
      if (who.recordId) {
        const record = table().records.get(who.recordId);
        if (!record || record.type !== "character") throw new Error("No such character.");
        if (seat.role !== "dm" && record.owner !== seat.name) throw new Error("That is not your character.");
        const item = record.data.inventorylist?.[weaponKey];
        if (!item || !String(item.damage ?? "").trim()) throw new Error("No such weapon.");
        const type = String(item.attacktype ?? "melee").toLowerCase() === "ranged" ? "ranged" : "melee";
        const stat = String(opts[type === "ranged" ? "SIEGE_RANGED_DMG_STAT" : "SIEGE_MELEE_DMG_STAT"] ?? "none").toLowerCase();
        const score = record.data.attributes?.[stat]?.score;
        return {
          actor: record.name,
          name: String(item.name),
          type,
          bonus: num(record.data.attack?.[type]?.total, num(record.data.bth, 0)) + num(item.bthbonus, 0),
          damage: String(item.damage),
          damageBonus: num(item.dmgbonus, 0) + (score != null ? engine.abilityBonus(score, game) : 0),
          dmgtype: String(item.dmgtype ?? ""),
          entry: state.entries.find((entry) => entry.recordId === record.id) ?? null,
          item,
          record,
        };
      }
      mustGM(seat);
      const entry = find(who.entryId);
      const record = entry.recordId ? table().records.get(entry.recordId) : null;
      const attack = record?.data?.attacks?.[weaponKey];
      if (!attack) throw new Error("No such attack.");
      return {
        actor: entry.name,
        name: String(attack.name ?? "Attack"),
        type: String(attack.attacktype ?? "melee").toLowerCase() === "ranged" ? "ranged" : "melee",
        bonus: num(record.data.bth, 0) + num(attack.bth, 0),
        damage: String(attack.damage ?? ""),
        damageBonus: num(attack.dmgbonus, 0),
        dmgtype: String(attack.dmgtype ?? ""),
        entry,
      };
    },
    // A save (SiegeCore ActionSiege, type save): d20 + the attribute bonus +
    // level + SAVE effects against CB (12 prime, 18 not) + CL. An NPC's level
    // is its hit dice and its primes its primeset (physical, mental, both).
    // FG's NPC power clauses: a save asked of a creature's targets for one of its actions is remembered against that
    // action, so its damage lands halved or not at all on those who saved ("half as much damage on a successful
    // one") and its condition only on those who failed.
    notePowerSave(sourceId, power, targetId, success, half) {
      const source = find(sourceId);
      if (!source.powerSaves || source.powerSaves.power !== power) source.powerSaves = { power, half: Boolean(half), results: {} };
      source.powerSaves.results[targetId] = Boolean(success);
      if (half) source.powerSaves.half = true;
    },
    async powerDamage(sourceId, { power, formula, type }, seat, from = "Combat") {
      mustGM(seat);
      const source = find(sourceId);
      const name = String(power ?? "").slice(0, 80) || "Damage";
      const kind = String(type ?? "").toLowerCase().replace(/[^a-z]/g, "");
      if (!/^[\dd+\-\s]+$/i.test(String(formula ?? "")) || !/\d/.test(String(formula ?? ""))) throw new Error("What damage?");
      const saves = source.powerSaves?.power === name ? source.powerSaves : null;
      const card = newCard("damage", kind, name);
      const roll = table().roll(String(formula).replace(/\s+/g, ""), `[DAMAGE] ${name}${kind ? ` [TYPE: ${kind}]` : ""}`, from, gmSecret(source), { by: source.name, card: card.id });
      const amount = Math.max(0, roll.total);
      card.total = amount;
      const targets = targetsOf(source);
      for (const target of targets) {
        const saved = saves ? saves.results[target.id] : undefined;
        const taken = saved ? (saves.half ? Math.floor(amount / 2) : 0) : amount;
        if (saved && !saves.half) {
          table().say(`[DAMAGE] ${name} -> ${target.name}: saved, no damage`, "Combat", Boolean(target.hidden) || !resultsShown(source, target));
          continue;
        }
        await landOn(card, target, taken, `[DAMAGE] ${name}${saved ? " (half)" : ""}`, {}, { save: saves ? (saved ? "half" : "failed") : undefined });
      }
      if (!targets.length) publish(card);
      changed();
      return { total: amount, targets: targets.map((target) => target.name) };
    },
    powerEffect(sourceId, { power, effect }, seat) {
      mustGM(seat);
      const source = find(sourceId);
      const name = String(power ?? "");
      const saves = source.powerSaves?.power === name ? source.powerSaves : null;
      const landed = [];
      for (const target of targetsOf(source)) {
        if (saves?.results[target.id]) continue;
        const made = this.addEffect(target.id, effect, seat);
        if (!made?.immune) landed.push(target.name);
      }
      return { effect: String(effect?.label ?? ""), on: landed };
    },
    async save(entryId, stat, cl, from, castName, advantage = "") {
      // Fate: a creature's skill (or approach) rolled, against cl as the opposition when given.
      if (fateOn()) return fc.rollEntry(find(entryId), String(stat ?? ""), cl, from);
      if (cairnOn()) return saveCairnEntry(find(entryId), stat, from);
      if (twoSix()) return spending(find(entryId), saveAstra(find(entryId), stat, cl, from));
      if (d35()) return spending(find(entryId), save35(find(entryId), stat, cl, from, castName));
      if (d2e()) return spending(find(entryId), save2e(find(entryId), stat, cl, from, castName));
      if (customPg()) return spending(find(entryId), saveCustom(find(entryId), stat, cl, from, castName));
      if (dbf() || pg()) return spending(find(entryId), saveBf(find(entryId), stat, cl, from, castName));
      if (five()) {
        const saved = await save5e(find(entryId), stat, cl, from, castName, { advantage: ["advantage", "disadvantage"].includes(advantage) ? advantage : "" });
        spendApplied(find(entryId), true);
        changed();
        return saved;
      }
      const { engine, game, options: opts } = await options();
      // "dex" as Map Studio's traps write it: the attribute it stands for.
      const short = String(stat ?? "").trim().toLowerCase();
      stat = STATS.find((name) => name === short || (short.length >= 3 && name.startsWith(short))) ?? stat;
      if (!STATS.includes(stat)) throw new Error("Pick an attribute.");
      const entry = find(entryId);
      const linked = record(entry);
      const data = linked?.data ?? {};
      let score = 10;
      let prime = false;
      let level = 0;
      if (linked?.type === "character") {
        score = num(data.attributes?.[stat]?.score, 10);
        prime = num(data.attributes?.[stat]?.prime, 0) === 1;
        level = num(data.level, 0);
      } else {
        const set = String(data.primeset ?? "").toLowerCase();
        prime = set === "both" || (set === "physical" && PHYSICAL.has(stat)) || (set === "mental" && !PHYSICAL.has(stat));
        level = Number(/^(\d+)/.exec(String(data.hd ?? ""))?.[1] ?? 0);
      }
      const bonus = siegeEffect(entry, stat, true);
      const addLevel = String(opts.SIEGE_ADD_LEVEL ?? "on").toLowerCase() === "on";
      const modifier = engine.abilityBonus(score, game) + (addLevel ? level : 0) + bonus;
      const rolled = table().act(`1d20${modifier >= 0 ? "+" : ""}${modifier}`, castName ? "none" : "save");
      // The modifier box's numbers count in the verdict as on the card.
      const added = (rolled.mods ?? []).reduce((sum, mod) => sum + (Number(mod.value) || 0), 0);
      const result = engine.check({ d20: natural(rolled), score, prime, level, addLevel, cl: Math.round(num(cl, 0)), bonus: bonus + added }, game);
      const label = `[SAVE] ${castName ? `${castName} (${stat[0].toUpperCase()}${stat.slice(1)})` : `${stat[0].toUpperCase()}${stat.slice(1)}`} (${prime ? "Prime" : "Secondary"}) [CB ${result.cb} CL ${Math.round(num(cl, 0))} CC ${result.cc}]${bonus ? ` [EFFECT ${bonus > 0 ? "+" : ""}${bonus}]` : ""} [${result.success ? "SUCCESS" : "FAILURE"} ${result.total} vs ${result.cc}]`;
      table().postRoll(rolled, label, from ?? entry.name, Boolean(entry.hidden), { result: result.success ? "SAVED" : "FAILED", by: entry.name });
      spendApplied(entry, true);
      return { name: entry.name, success: result.success, total: result.total, cc: result.cc };
    },
    // Casts one action of a character's power (SiegePowerActions with
    // SiegePowerResolution): a slot of the power's level is spent
    // (SIEGE_SLOTS_SPEND); targets roll their save against the caster level;
    // damage is one roll for everyone (each missile its own), halved or
    // cancelled for those who saved; an effect lands on those who failed;
    // healing goes to the targets, or the caster with none.
    async cast(who, powerKey, actionKey, seat, from, castOpts = {}) {
      if (five()) return cast5e(who, powerKey, seat, from, castOpts);
      // A book's spell by name in a game that reads its spells' words (3.5E, 2E, Basic Fantasy), not a sheet's power.
      {
        await actionsReady;
        const casterRecord = typeof who === "object" && who?.entryId ? record(find(who.entryId)) : table().records.get(typeof who === "object" ? who.recordId : who);
        const reads = ["text", "fg2e"].includes(rulesetActions()?.spells ?? "");
        if (reads && !casterRecord?.data?.powers?.[powerKey]) return castText(who, powerKey, seat, from, castOpts);
      }
      const { engine, game, options: opts } = await options();
      cachedThresholds = thresholds(opts);
      // An NPC casts from its tracker entry: its caster level is its hit dice,
      // and a power with uses per day counts them on the entry.
      const npcEntry = typeof who === "object" && who?.entryId ? find(who.entryId) : null;
      if (npcEntry) mustGM(seat);
      const caster = npcEntry ? record(npcEntry) : table().records.get(typeof who === "object" ? who.recordId : who);
      if (!caster || (!npcEntry && caster.type !== "character")) throw new Error(npcEntry ? "That creature has no record to cast from." : "No such character.");
      if (!npcEntry && seat.role !== "dm" && caster.owner !== seat.name) throw new Error("That is not your character.");
      const resolved = caster.data.powers?.[powerKey]
        ? [powerKey, caster.data.powers[powerKey]]
        : Object.entries(caster.data.powers ?? {}).find(([, item]) => item && String(item.name ?? "").toLowerCase() === String(powerKey ?? "").toLowerCase());
      const resolvedKey = resolved?.[0] ?? powerKey;
      const power = resolved?.[1];
      if (!power) throw new Error("No such power.");
      if (npcEntry && num(power.uses, 0) > 0) {
        const used = num(npcEntry.used?.[resolvedKey], 0);
        if (used >= num(power.uses, 0)) throw new Error(`${npcEntry.name} has used ${power.name} ${used === 1 ? "once" : `${used} times`} today.`);
      }
      if (actionKey && !power.actions?.[actionKey]) throw new Error("No such action.");
      // A daily use goes once the cast is known to be a real one.
      if (npcEntry && num(power.uses, 0) > 0) npcEntry.used = { ...(npcEntry.used ?? {}), [resolvedKey]: num(npcEntry.used?.[resolvedKey], 0) + 1 };
      // A power with actions casts its first action unless one is named, as FG's
      // first cast button (Cure Light Wounds: Cure (living), not all three at once).
      let fromPower = null;
      if (!actionKey) {
        const first = Object.entries(power.actions ?? {}).find(([, item]) => item && typeof item === "object" && (item.effect || item.damage || item.heal || item.failedeffect));
        if (first) {
          actionKey = first[0];
          // The power's own scaling (missiles a level, caps) under the action's.
          fromPower = Object.fromEntries(["repeatbase", "repeatevery", "repeatstart", "repeatincrement", "scalecap", "dmgtype", "save", "saveeffect", "effectduration"].filter((key) => power[key] !== undefined && power[key] !== "").map((key) => [key, power[key]]));
        }
      }
      // A power with no actions casts from its own fields (SiegePower's power-level damage, heal, save).
      const action = actionKey
        ? { ...(fromPower ?? {}), ...power.actions[actionKey] }
        : { name: power.name, damage: power.damage, heal: power.heal, dmgtype: power.dmgtype, save: power.save, saveeffect: power.saveeffect, effect: power.effect, failedeffect: power.failedeffect, failedduration: power.failedduration };
      const casterLevel = npcEntry ? Math.max(1, num(caster.data.level, 0) || Number(/^(\d+)/.exec(String(caster.data.hd ?? ""))?.[1] ?? 1)) : Math.max(1, num(caster.data.level, 1));
      const cap = num(action.scalecap ?? power.scalecap, 0);
      if (action.damage) action.damage = levelDice(action.damage, casterLevel, cap);
      if (action.heal) action.heal = levelDice(action.heal, casterLevel, cap);
      const level = Math.round(num(power.level, 0));
      // Spend the slot.
      if (!npcEntry && String(opts.SIEGE_SLOTS_SPEND ?? "on").toLowerCase() !== "off" && !power.packagesource && !num(power.noslot, 0)) {
        const slot = caster.data.slots?.[`l${level}`];
        if (slot) {
          if (num(slot.used, 0) >= num(slot.max, 0)) throw new Error(`No level ${level} spells left today.`);
          table().records.update(caster.id, { data: { slots: { [`l${level}`]: { used: num(slot.used, 0) + 1 } } } }, table().seat);
        }
      }
      const entry = npcEntry ?? state.entries.find((item) => item.recordId === caster.id) ?? null;
      const self = action.effecttarget === "self";
      let targets = self || !entry ? [] : entry.targets.map((id) => state.entries.find((item) => item.id === id)).filter(Boolean);
      // Who it lands on, from its words (a blessing only on allies; an area's "creatures of your choice" spare them).
      if (spellParse && targets.length) targets = pickTargets(entry, targets, spellParse.parseSpell({ name: power.name, ...power, ...action }, { game: "cnc" }), { name: power.name, say: from, area: Boolean(castOpts.fromTemplate) });
      if ((action.heal && targets.length === 0) || self) targets = entry ? [entry] : [];
      const actionName = action.name && action.name !== power.name ? `${power.name}: ${action.name}` : power.name;
      const shownTargets = targets.filter((t) => !t.hidden);
      table().say(`[CAST] ${actionName}${power.powertype ? ` (${power.powertype})` : ""} at caster level ${casterLevel}${shownTargets.length ? ` -> [at ${shownTargets.map((t) => t.name).join(", ")}]` : ""}`, from);
      // Spell resistance (SiegePowerResolution, srmode on): a target with
      // spell resistance rolls a plain d20; under it, the spell does nothing to it.
      const srMode = String(action.srmode || power.srmode || "").toLowerCase();
      if (srMode === "on") {
        const kept = [];
        for (const target of targets) {
          const sr = target === entry ? 0 : spellResistance(target);
          if (sr <= 0) {
            kept.push(target);
            continue;
          }
          const rolled = table().dice.roll("1d20");
          const die = rolled.terms[0].rolls[0];
          const affects = die >= sr;
          table().postRoll(rolled, `[SPELL RESISTANCE] vs SR ${sr} [${affects ? "Spell affects target" : "Spell resisted"} ${die} vs SR ${sr}] -> [${target.name}]`, target.name, Boolean(target.hidden), { result: affects ? "AFFECTED" : "RESISTED", by: target.name });
          if (affects) kept.push(target);
        }
        targets = kept;
      }
      // Saves.
      const saveStat = String(action.save || power.save || "").toLowerCase();
      const saveEffect = String(action.saveeffect || power.saveeffect || "").toLowerCase();
      const saved = new Map();
      if (STATS.includes(saveStat) && saveEffect !== "none") {
        for (const target of targets) {
          if (target === entry) continue;
          saved.set(target.id, (await this.save(target.id, saveStat, casterLevel, target.name, power.name)).success);
        }
      }
      // Damage: one roll per missile (or once for an area), shared out.
      const results = [];
      if (String(action.damage ?? "").trim()) {
        const count = repeats(action, casterLevel);
        const rolls = [];
        for (let i = 0; i < count; i += 1) {
          const rolled = table().roll(String(action.damage).replace(/\s+/g, ""), `[DAMAGE] ${actionName}${count > 1 ? ` (${i + 1} of ${count})` : ""}${action.dmgtype ? ` [TYPE: ${action.dmgtype}]` : ""}`, from);
          rolls.push(Math.max(1, rolled.total));
        }
        // An area spell (no repeats) hits every target with the one roll; missiles go round the targets.
        const hits = new Map();
        if (count === 1) for (const target of targets) hits.set(target.id, rolls[0]);
        else rolls.forEach((value, index) => targets.length && hits.set(targets[index % targets.length].id, (hits.get(targets[index % targets.length].id) ?? 0) + value));
        for (const target of targets) {
          let amount = hits.get(target.id) ?? 0;
          if (!amount) continue;
          if (saved.get(target.id)) amount = saveEffect === "half" ? Math.floor(amount / 2) : saveEffect === "negates" ? 0 : amount;
          if (amount > 0) await applyWounds(target, amount, `[DAMAGE] ${power.name}${saved.get(target.id) && saveEffect === "half" ? " [HALF]" : ""}`, opts);
          else table().say(`${target.name} saves: no damage from ${power.name}.`, "Combat", Boolean(target.hidden));
          results.push({ target: target.name, damage: amount });
        }
      }
      // Healing.
      if (String(action.heal ?? "").trim()) {
        const rolled = table().roll(String(action.heal).replace(/\s+/g, ""), `[HEAL] ${actionName}`, from);
        for (const target of targets) {
          await this.heal(target.id, Math.max(1, rolled.total), { role: "dm", name: "Combat" });
          results.push({ target: target.name, heal: rolled.total });
        }
      }
      // The failed effect (Paralyzed, Petrified): on each target that failed its
      // save, for its failed duration, unless "IMMUNE: <word>" matches.
      if (String(action.failedeffect ?? "").trim() && saved.size > 0) {
        const label = String(action.failedeffect).trim();
        const rounds = failedRounds(String(action.failedduration ?? ""), num(opts.SIEGE_ROUND_SECONDS, 0));
        for (const target of targets) {
          if (saved.get(target.id) !== false) continue;
          const names = `${label} ${power.name}`.toLowerCase();
          const immune = target.effects.some((effect) => effect.label.split(";").some((part) => {
            const match = /^\s*IMMUNE\s*:\s*(.*)$/i.exec(part);
            return match ? match[1].split(",").some((word) => word.trim().length > 2 && names.includes(word.trim().toLowerCase())) : false;
          }));
          if (immune) {
            table().say(`${target.name} is immune to ${label}.`, "Combat", Boolean(target.hidden));
            continue;
          }
          putEffect(target, label, rounds);
          table().say(`Effect ['${label}'] -> [to ${target.name}]${rounds ? ` for ${rounds} round${rounds === 1 ? "" : "s"}` : ""}`, "Combat", Boolean(target.hidden));
          results.push({ target: target.name, effect: label, rounds });
        }
        changed();
      }
      // The effect, on those who did not save.
      if (String(action.effect ?? "").trim()) {
        const label = String(action.effect).replace(/\{CL:(\d+)\}/g, (_, cap) => String(Math.min(casterLevel, Number(cap)))).replace(/\{CL\}/g, String(casterLevel));
        const rounds = num(action.effectduration, 0) || durationRounds(power.duration, casterLevel, num(opts.SIEGE_ROUND_SECONDS, 10));
        const active = state.entries.find((item) => item.id === state.active);
        const landed = [];
        const resisted = [];
        for (const target of targets) {
          if (saved.get(target.id)) {
            resisted.push(target.name);
            continue;
          }
          const effect = withoutImmune(target, cleanEffect({ label, duration: rounds, init: active ? active.initresult : entry?.initresult ?? 0 }));
          if (!effect) {
            resisted.push(`${target.name} (immune)`);
            continue;
          }
          target.effects.push(effect);
          landed.push(target.name);
        }
        // A hidden creature's part is said to the GM alone.
        const hiddenNames = new Set(targets.filter((t) => t.hidden).map((t) => t.name));
        const sayApart = (names, words) => {
          const secret = names.filter((name) => hiddenNames.has(name.replace(/ \(immune\)$/, "")));
          const open = names.filter((name) => !secret.includes(name));
          if (open.length) table().say(words(open), "Combat");
          if (secret.length) table().say(words(secret), "Combat", true);
        };
        sayApart(landed, (names) => `Effect ['${label}'] -> [to ${names.join(", ")}]${rounds ? ` for ${rounds} round${rounds === 1 ? "" : "s"}` : ""}`);
        sayApart(resisted, (names) => `${power.name}: no effect on ${names.join(", ")} (saved).`);
        results.push(...landed.map((name) => ({ target: name, effect: label, rounds })));
        changed();
      }
      if (entry && table().options?.().clearTargets === "action") entry.targets = [];
      changed();
      return { power: power.name, action: action.name ?? "", casterLevel, saves: [...saved].map(([id, success]) => ({ target: find(id).name, success })), results };
    },
    // The CK's critical and fumble choices.
    async krits(changes, seat) {
      await kritsReady;
      if (changes && Object.keys(changes).length) {
        mustGM(seat);
        state.krits = krits.cleanSettings({ ...krits.cleanSettings(state.krits), ...changes });
        changed();
      }
      return { settings: krits.cleanSettings(state.krits), options: krits.OPTIONS, tables: Object.fromEntries(Object.entries(krits.TABLES).map(([key, chart]) => [key, chart.name])) };
    },
    // /krakenkrits crit|fumble: a result for one tracker entry against another.
    async kritTest(kind, sourceId, targetId, seat, forced) {
      mustGM(seat);
      const { options: opts } = await options();
      cachedThresholds = thresholds(opts);
      // 2E: the GM's Krits & Fumbles book's tables (forced: { entryRoll, kind, roll }).
      if (d2e()) return resolveKrit2e(kind === "fumble" ? "fumble" : "crit", find(sourceId), targetId ? find(targetId) : null, { name: forced?.weapon ?? "", type: forced?.ranged ? "ranged" : "melee" }, forced ?? {});
      return resolveKrit(kind === "fumble" ? "fumble" : "crit", find(sourceId), targetId ? find(targetId) : null, false, opts, forced);
    },
    round: () => state.round,
    active: () => state.active,
    persisted: () => JSON.parse(JSON.stringify(state)),
    // Game time passes outside the turn order (the calendar moved on): every
    // creature's effects count it down in rounds of this game's length.
    passTime(minutes) {
      const roundSeconds = rulesetActions()?.roundSeconds ?? 6;
      const rounds = Math.floor((Math.max(0, num(minutes, 0)) * 60) / roundSeconds);
      if (rounds <= 0) return 0;
      for (const entry of state.entries) entry.effects = tickEffects(entry.effects, rounds, tickOptions(entry));
      changed();
      return rounds;
    },
    // A spell's area and who casts it (a template's size and its caster), read
    // from the spell's data and words; instant: its template goes at the next turn.
    spellInfo(who, power) {
      const found = spellOf(who, power);
      if (!found) return null;
      const { spell, parsed, casterEntry } = found;
      const duration = String(spell.data?.duration ?? "");
      const instant = /instant/i.test(duration) || (!duration && !parsed?.effect && !parsed?.concentration);
      return { name: spell.name, area: parsed?.area ?? null, instant, casterEntry, who: parsed?.targets?.who ?? "any" };
    },
    // The same count for effects kept on a token out of the fight.
    tickList(list, rounds, who) {
      return tickEffects(list, rounds, tickOptions(who));
    },
    // Active tracker effect modifiers for sheet-initiated rolls (check5e, check35):
    // applies SAVE:, CHECK:, SKILL:, INIT: bonuses/dice, ADVSAV/DISSAV, ADVCHK/DISCHK,
    // Poisoned (check/skill dis), Restrained (Dex save dis), and frozen() Str/Dex save auto-fail.
    rollModifiers(recordId, kind, key = "") {
      const entry = state.entries.find((item) => item.recordId === recordId);
      if (!entry) return { bonus: 0, dice: "", advantage: false, disadvantage: false, autoFail: false };
      const tag = kind === "save" ? "SAVE" : kind === "skill" ? "SKILL" : kind === "init" ? "INIT" : "CHECK";
      const stat = String(key ?? "").toLowerCase();
      let bonus = effectBonus(entry, tag);
      let dice = effectDice(entry, tag);
      if (kind === "skill") {
        bonus += effectBonus(entry, "CHECK");
        dice += effectDice(entry, "CHECK");
      }
      const tagged = (want) =>
        (entry.effects ?? []).some((effect) =>
          livePartsOf(effect).some((part) => {
            const m = new RegExp("^\\s*" + want + "\\s*(?::\\s*(.*))?$", "i").exec(part);
            if (!m) return false;
            const only = String(m[1] ?? "").trim().toLowerCase();
            return !only || !stat || only.includes(stat) || (stat.length >= 3 && only.includes(stat.slice(0, 3)));
          }),
        );
      let advantage = false;
      let disadvantage = false;
      let autoFail = false;
      if (kind === "save") {
        if (tagged("ADVSAV")) advantage = true;
        if (tagged("DISSAV") || (stat === "dexterity" && hasCondition(entry, "restrained"))) disadvantage = true;
        if ((stat === "strength" || stat === "dexterity") && frozen(entry)) autoFail = true;
      } else if (kind === "check" || kind === "skill" || kind === "init") {
        if (tagged("ADVCHK") || (kind === "skill" && tagged("ADVSKILL")) || (kind === "init" && tagged("ADVINIT"))) advantage = true;
        if (tagged("DISCHK") || (kind === "skill" && tagged("DISSKILL")) || (kind === "init" && tagged("DISINIT")) || hasCondition(entry, "poisoned")) disadvantage = true;
      }
      return { bonus, dice, advantage, disadvantage, autoFail };
    },
    roundSeconds: () => rulesetActions()?.roundSeconds ?? 6,
  };
  return api;
}

module.exports = { createCombat, cleanEffect, inRounds };
