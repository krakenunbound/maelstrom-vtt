const crypto = require("crypto");
const path = require("path");
const { pathToFileURL } = require("url");

const rulesetHooks = require("./rulesetHooks.cjs");

// Shared tracker state, permissions, effects and turn order. Combat mechanics are
// supplied by each host ruleset (see docs/combat-rulesets.md).
// Critical hits and fumbles (KrakenKrits, built into SiegeCore).
const krits = require("../shared/siege/krits.mjs");
let spellParse = null;
let effectsLib = null;
let registry = null;
const actionsReady = Promise.all([
  import(pathToFileURL(path.join(__dirname, "..", "shared", "rulesets", "registry.mjs")).href).then((module) => (registry = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "actions", "parse.mjs")).href).then((module) => (spellParse = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "actions", "effects.mjs")).href).then((module) => (effectsLib = module)),
]);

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
    ...(raw.preset ? { preset: text(raw.preset, "").slice(0, 40) } : {}),
    ...(num(raw.burn, 0) > 0 ? { burn: Math.round(num(raw.burn, 0)) } : {}),
    ...(num(raw.litAt, 0) > 0 ? { litAt: Math.round(num(raw.litAt, 0)) } : {}),
    ...(raw.spent && typeof raw.spent === "object" && text(raw.spent.key, "")
      ? { spent: { key: text(raw.spent.key, "").slice(0, 80), name: text(raw.spent.name, "").slice(0, 80), by: Math.max(1, Math.round(num(raw.spent.by, 1))) } }
      : {}),
    ...(raw.paused ? { paused: true } : {}),
    ...(raw.warned ? { warned: true } : {}),
    // FG's effect state: inactive (kept, counting for nothing), or skipped once (counting from the next turn on).
    ...(raw.inactive ? { inactive: true } : {}),
    ...(raw.skip ? { skip: true } : {}),
    // FG's Apply: gone after the one roll it counts on, the action (an attack and its damage), or a single use.
    ...(["roll", "action", "once"].includes(raw.apply) ? { apply: raw.apply } : {}),
    // Duration units: the rounds are kept, the unit shown (a minute is 10 rounds).
    ...(["minute", "hour", "day"].includes(raw.units) ? { units: raw.units } : {}),
    // Timer phase: start of turn (default) vs end of turn.
    ...(raw.tickAt === "end" ? { tickAt: "end" } : {}),
    // Initiative anchor: source/caster init (default), bearer's own turn ("target"), or fixed numeric count ("fixed").
    ...(["target", "fixed"].includes(raw.anchor) ? { anchor: raw.anchor } : {}),
    // Optional weapon / attack-type / target scoping for critical & fumble effects and marks.
    ...(raw.weapon ? { weapon: text(raw.weapon, "").slice(0, 80) } : {}),
    ...(["melee", "ranged"].includes(raw.attackType) ? { attackType: raw.attackType } : {}),
    ...(raw.targetId ? { targetId: text(raw.targetId, "").slice(0, 40) } : {}),
  };
}
// An effect's duration in rounds from a number of its units (FG's: minutes, hours, days),
// honoring the active ruleset's round length (6s in 5E/3.5E, 10s in C&C/BFRPG, 60s in AD&D 2E).
const time = require("./combat/time.cjs");
const effectScope = require("./combat/effectScope.cjs");
const SECONDS_IN = { minute: 60, hour: 3600, day: 86400, turn: 600 };
function inRounds(input, gameOrSeconds = 6) {
  if (!input || typeof input !== "object" || !SECONDS_IN[input.units] || input.inRounds) return input;
  const game = typeof gameOrSeconds === "object" && gameOrSeconds ? gameOrSeconds : { roundSeconds: Math.max(1, num(gameOrSeconds, 6)) };
  const convert = (value) => time.durationRounds(value, input.units, game);
  return { ...input, duration: convert(input.duration), ...(num(input.total, 0) > 0 ? { total: convert(input.total) } : {}), inRounds: true };
}
// The effects with an Apply limit that counted on a roll, by creature, until that roll (or action) is done.
const usedNow = new Map();
function markUsed(entry, effect) {
  if (!effect.apply || !entry?.id) return;
  if (!usedNow.has(entry.id)) usedNow.set(entry.id, new Set());
  usedNow.get(entry.id).add(effect.id);
}

// Whether an effect counts on a roll against `against` (an entry, or none) and optional weapon/attack-type context.
function effectAppliesTo(effect, against, context = null) {
  if (effect.targets?.length && !(against && effect.targets.includes(against.id))) return false;
  if (effect.weapon && context?.weapon) {
    if (effect.weapon.trim().toLowerCase() !== String(context.weapon).trim().toLowerCase()) return false;
  }
  if (effect.attackType && context?.attackType) {
    if (effect.attackType !== context.attackType) return false;
  }
  return true;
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
    temp: Math.max(0, Math.round(num(raw.temp, 0))),
    ac: Math.round(num(raw.ac, 10)),
    ...(typeof raw.concentration === "string" && raw.concentration.trim() ? { concentration: raw.concentration.trim().slice(0, 80) } : {}),
    hidden: Boolean(raw.hidden),
    stabilized: Boolean(raw.stabilized),
    bleedRound: Math.round(num(raw.bleedRound, -1)),
    ...(num(raw.aooUsed, 0) > 0 ? { aooUsed: Math.max(0, Math.round(num(raw.aooUsed, 0))) } : {}),
    ...(num(raw.aooMax, 0) > 0 ? { aooMax: Math.max(1, Math.round(num(raw.aooMax, 1))) } : {}),
    effects: (Array.isArray(raw.effects) ? raw.effects : []).map(cleanEffect).filter(Boolean).slice(0, 50),
    // An NPC's powers used today (FG's per-day uses on the tracker's copy).
    used: raw.used && typeof raw.used === "object" ? Object.fromEntries(Object.entries(raw.used).slice(0, 60).map(([key, value]) => [String(key).slice(0, 60), Math.max(0, Math.round(num(value, 0)))])) : {},
    // Who this creature has targeted (FG's targets on the tracker).
    targets: (Array.isArray(raw.targets) ? raw.targets : []).map((id) => text(id, "")).filter(Boolean).slice(0, 100),

    hitOn: raw.hitOn && typeof raw.hitOn === "object" ? Object.fromEntries(Object.entries(raw.hitOn).slice(0, 20).filter(([, value]) => ["hit", "crit", "miss"].includes(value)).map(([key, value]) => [String(key).slice(0, 40), value])) : null,
    ...rulesetHooks.restoreCombatFields(raw, { num, text }),

    // Delay (the tracker row's Delay): out of the order until its Act now; actingNow: the entry it cut in after.
    ...(raw.delayed ? { delayed: true } : {}),
    // FG 5E's React? box: its reaction spent this round (back at the start of its turn).
    ...(raw.reacted ? { reacted: true } : {}),
    // FG 5E's [USED] on an NPC's action (a recharge power: Fire Breath (Recharge 5-6)), by its name.
    ...(Array.isArray(raw.spent) && raw.spent.length ? { spent: [...new Set(raw.spent.map((name) => text(name, "").slice(0, 120)).filter(Boolean))].slice(0, 40) } : {}),
    // 2E: the weapon its initiative was rolled with (FG's inititem), and that a player has rolled this round.
    ...(typeof raw.inititem === "string" && raw.inititem ? { inititem: raw.inititem.slice(0, 60) } : {}),
    ...(typeof raw.initCard === "string" && raw.initCard ? { initCard: raw.initCard.slice(0, 24) } : {}),
    ...(raw.initrolled ? { initrolled: true } : {}),
    ...(typeof raw.actingNow === "string" ? { actingNow: raw.actingNow.slice(0, 40) } : {}),
    ...(Number.isFinite(Number(raw.actedRound)) && raw.actedRound !== null && raw.actedRound !== undefined ? { actedRound: Number(raw.actedRound) } : {}),

    deathsaves: raw.deathsaves && typeof raw.deathsaves === "object" ? { success: Math.min(3, Math.max(0, Math.round(num(raw.deathsaves.success, 0)))), failure: Math.min(3, Math.max(0, Math.round(num(raw.deathsaves.failure, 0)))) } : { success: 0, failure: 0 },

  };
}

// 5E: the dice an effect adds to a tag ("Bless; ATK: 1d4; SAVE: 1d4" gives "+1d4").
// A damage effect may name its type after the dice ("DMG: 2d6 radiant").
function effectDice(entry, tag, against, context = null) {
  const out = [];
  for (const effect of entry?.effects ?? []) {
    if (!effectAppliesTo(effect, against, context)) continue;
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
// gives ATK 1, AC -2 (effect components, numeric ones only).

function effectBonus(entry, tag, against, opts = {}) {
  const { peek = false, weapon = "", attackType = "" } = opts ?? {};
  const context = weapon || attackType ? { weapon, attackType } : null;
  let total = 0;
  for (const effect of entry?.effects ?? []) {
    if (!effectAppliesTo(effect, against, context)) continue;
    for (const part of livePartsOf(effect)) {
      const match = /^\s*([A-Z]+)\s*:\s*([+-]?\d+)(?:\s+[a-z][a-z ,]*)?\s*$/i.exec(part);
      if (match && match[1].toUpperCase() === tag && Number(match[2])) {
        total += Number(match[2]);
        if (!peek) markUsed(entry, effect);
      }
    }
  }
  return total;
}

const SHORT_TYPE = { melee: "M", ranged: "R" };
const STATS = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];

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
    // The GM's critical and fumble choices (null: defaults).
    krits: raw.krits && typeof raw.krits === "object" ? raw.krits : null,
    ...(raw.kritsExtra && typeof raw.kritsExtra === "object" ? { kritsExtra: raw.kritsExtra } : {}),
    round: Math.max(0, Math.round(num(raw.round, 0))),
    active: raw.active ? text(raw.active, "") : null,
    // Where the turn stood when the active entry left the tracker (its sort
    // key): the next turn goes to whoever followed it, in the same round.
    resume: raw.resume && typeof raw.resume === "object" ? { initresult: Math.round(num(raw.resume.initresult, 0)), name: text(raw.resume.name, ""), id: text(raw.resume.id, "") } : null,
    ...(Array.isArray(raw.deck) ? { deck: raw.deck.map((n) => Math.round(Number(n))).filter((n) => Number.isInteger(n) && n >= 0 && n < 54) } : {}),
    ...(raw.deckReshuffle ? { deckReshuffle: true } : {}),
    entries: (Array.isArray(raw.entries) ? raw.entries : []).map(cleanEntry).filter(Boolean).slice(0, 200),
  };
}

// Standard 54-card Action Deck (2♣..A♠ + Black/Red Jokers) for card-based initiative systems.
const CARD_RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const CARD_SUITS = ["♣", "♦", "♥", "♠"];
function cardInfo(code) {
  if (code === 53) return { code, value: 63, label: "Joker ★", joker: true, suit: "red" };
  if (code === 52) return { code, value: 62, label: "Joker (B)", joker: true, suit: "black" };
  const rank = Math.floor(code / 4);
  const suit = code % 4;
  return { code, value: (rank + 2) * 4 + suit, label: `${CARD_RANKS[rank]}${CARD_SUITS[suit]}`, joker: false, suit: CARD_SUITS[suit] };
}

// table: the table server's agent handle (records, roll, say, map).
function createCombat({ saved, table, onChange = () => undefined, combatFor = rulesetHooks.combatFor }) {
  const state = savedCombat(saved);
  // Resolve on use. A table can change games or load a pack after construction.
  // Factories are shared, but their mutable combat state belongs to this tracker.
  const instances = new Map();
  function plays() {
    const name = table().ruleset?.();
    const spec = combatFor(name);
    if (instances.get(name)?.spec !== spec) {
      instances.set(name, { spec, rules: { ...spec, ...spec.create(services) } });
    }
    return instances.get(name).rules;
  }
  function action(key) {
    const fn = plays()[key];
    if (typeof fn !== "function") throw new Error("This ruleset does not support " + key + ".");
    return fn;
  }
  const bleeds = () => Boolean(plays().bleeds?.(table().ruleset?.()));
  // A game that acts lowest initiative first (its manifest's initiativeOrder: 2E): the order and effect counts read it turned over.
  const lowFirst = () => registry?.rulesetFor(table().ruleset?.() ?? "").initiativeOrder === "low";
  const rank = (value) => (lowFirst() ? -value : value);

  function changed() {
    onChange();
  }

  const options = async () => plays().loadOptions?.() ?? { options: {} };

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

  // Check whether a creature currently wears armor or carries a shield, so
  // armor-splitting / shield-severing results never apply to unarmored or shieldless targets.
  const SHIELD_WORD = /\b(shield|buckler|targe|pavise)\b/i;
  const ARMOR_WORD = /\b(armor|armour|mail|plate|leather|studded|padded|hide|scale|splint|banded|brigandine|ring ?mail|breastplate|hauberk|cuirass|chain|half[- ]plate|full[- ]plate|field plate|elven chain)\b/i;
  function hasWornGear(entry, req) {
    if (!entry) return false;
    const linked = record(entry);
    const data = linked?.data ?? {};
    if (linked?.type === "character") {
      const items = Object.values(data.inventorylist ?? {}).filter((item) => item && typeof item === "object" && num(item.carried, 0) === 2);
      if (req === "shield") {
        return items.some((item) => /shield/i.test(String(item.subtype ?? "")) || SHIELD_WORD.test(String(item.name ?? "")));
      }
      if (req === "armor") {
        return items.some((item) => {
          if (/shield/i.test(String(item.subtype ?? "")) || SHIELD_WORD.test(String(item.name ?? ""))) return false;
          if (/armor/i.test(String(item.type ?? "")) || /armor/i.test(String(item.subtype ?? ""))) return true;
          return ARMOR_WORD.test(String(item.name ?? ""));
        });
      }
      return false;
    }
    const blob = [data.armor, data.armortype, data.acnotes, data.equipment, data.gear, data.treasure, data.notes, data.description]
      .filter((v) => typeof v === "string" && v.trim())
      .join(" ");
    if (req === "shield") return SHIELD_WORD.test(blob);
    if (req === "armor") {
      if (/\b(unarmored|no armor|natural armor)\b/i.test(blob) && !ARMOR_WORD.test(blob.replace(/\b(unarmored|no armor|natural armor)\b/gi, ""))) return false;
      return ARMOR_WORD.test(blob);
    }
    return false;
  }

  const pendingKrits = new Map();
  function fallbackKritParts(kind, title = "") {
    const label = `Kraken ${title || (kind === "fumble" ? "Fumble" : "Critical")}`;
    return kind === "fumble"
      ? [{ effect: `${label} (fallback); AC: -1`, dur: 1, who: "a" }]
      : [{ dmg: "1d4", title: `${title || "Critical"} (fallback)`, who: "v" }];
  }

  function describeKritParts(parts, kind, source, target, context = {}) {
    const nameOf = (entry) => entry?.name ?? "?";
    const list = [];
    for (const fx of parts ?? []) {
      const who = fx.who === "a" ? source : fx.who === "v" ? target : kind === "fumble" ? source : target;
      if (fx.friendlyFire) { list.push(`DM ruling (friendly fire): ${fx.note ?? "ally adjacent check"}`); continue; }
      if (fx.save) list.push(`${nameOf(who)} saves vs. ${fx.save} or ${fx.fail?.effect ?? "worse"}`);
      if (fx.effect) {
        const scoped = fx.weaponScoped && context.weapon ? ` [${context.weapon}]` : "";
        const req = fx.requires && who && !hasWornGear(who, fx.requires) ? ` (no ${fx.requires} -> fallback)` : "";
        list.push(`${fx.effect}${scoped} -> ${nameOf(who)}${req}`);
      }
      if (fx.dmg) list.push(`${nameOf(who)} takes ${fx.dmg} damage`);
      if (fx.mark !== undefined) list.push(`${krits.markLabel(fx.mark)}${context.weapon ? ` (${context.weapon})` : ""}`);
      if (fx.death) list.push(`INSTANT DEATH check for ${nameOf(who)}`);
      if (fx.note) list.push(`GM: ${fx.note}`);
    }
    return list;
  }

  // Queue a pending critical/fumble proposal for GM approval ("Ask DM first") and post a GM-only chat card.
  function queueKritApproval({ kind, title, lines, parts, source, target, context = {}, settings, opts }) {
    const id = newId("krit");
    const proposal = {
      id,
      kind,
      title: String(title || (kind === "fumble" ? "Fumble" : "Critical Hit")),
      lines: Array.isArray(lines) ? lines.slice() : [String(lines ?? "")].filter(Boolean),
      parts: Array.isArray(parts) ? parts : [],
      sourceId: source?.id ?? null,
      sourceName: source?.name ?? "?",
      targetId: target?.id ?? null,
      targetName: target?.name ?? null,
      weapon: String(context.weapon ?? ""),
      attackType: String(context.attackType ?? ""),
      show: settings.show,
      opts,
      status: "pending",
      revealed: false,
      proposed: describeKritParts(parts, kind, source, target, context),
    };
    pendingKrits.set(id, proposal);
    if (pendingKrits.size > 40) pendingKrits.delete(pendingKrits.keys().next().value);
    const tag = kind === "fumble" ? "[KRAKEN FUMBLE · APPROVAL]" : "[KRAKEN CRITICAL · APPROVAL]";
    const summary = `${tag} ${proposal.sourceName}${proposal.targetName && kind === "crit" ? ` -> ${proposal.targetName}` : ""}: ${proposal.lines.join(" ")}`;
    table().say(summary, "Combat", true, {
      kritApproval: {
        id: proposal.id,
        kind: proposal.kind,
        title: proposal.title,
        attacker: proposal.sourceName,
        target: proposal.targetName,
        weapon: proposal.weapon,
        lines: proposal.lines,
        proposed: proposal.proposed,
        status: "pending",
        revealed: false,
      },
    });
    changed();
    return { kind, title: proposal.title, pendingId: id, pending: true, applied: [] };
  }

  async function kritDecide(id, decision, seat) {
    mustGM(seat);
    const proposal = pendingKrits.get(String(id ?? ""));
    if (!proposal) throw new Error("That critical/fumble approval is no longer pending.");
    const actionName = ["apply", "substitute", "reveal", "skip"].includes(decision) ? decision : "";
    if (!actionName) throw new Error("Choose apply, substitute, reveal, or skip.");
    const source = proposal.sourceId ? state.entries.find((e) => e.id === proposal.sourceId) ?? null : null;
    const target = proposal.targetId ? state.entries.find((e) => e.id === proposal.targetId) ?? null : null;
    const settings = krits.cleanSettings(state.krits);
    const context = { weapon: proposal.weapon, attackType: proposal.attackType };
    const tag = proposal.kind === "fumble" ? "[KRAKEN FUMBLE]" : "[KRAKEN CRITICAL]";
    let applied = [];
    if (actionName === "apply") {
      if (proposal.status !== "pending") throw new Error("That critical/fumble was already decided.");
      applied = await applyKrit(proposal.parts, proposal.kind, source, target, { ...settings, auto: "yes" }, proposal.opts ?? {}, context);
      proposal.status = "applied";
      const secret = settings.show === "gm";
      if (!secret) proposal.revealed = true;
      table().say(`${tag} ${proposal.sourceName}${proposal.targetName && proposal.kind === "crit" ? ` -> ${proposal.targetName}` : ""}: ${proposal.lines.join(" ")}${applied.length ? `\n[APPLIED] ${applied.join("; ")}` : ""}`, "Combat", secret);
    } else if (actionName === "substitute") {
      if (proposal.status !== "pending") throw new Error("That critical/fumble was already decided.");
      const fallback = fallbackKritParts(proposal.kind, proposal.title);
      applied = await applyKrit(fallback, proposal.kind, source, target, { ...settings, auto: "yes" }, proposal.opts ?? {}, context);
      proposal.status = "substituted";
      const secret = settings.show === "gm";
      if (!secret) proposal.revealed = true;
      table().say(`${tag} ${proposal.sourceName}${proposal.targetName && proposal.kind === "crit" ? ` -> ${proposal.targetName}` : ""}: ${proposal.title} (DM fallback).${applied.length ? `\n[APPLIED] ${applied.join("; ")}` : ""}`, "Combat", secret);
    } else if (actionName === "reveal") {
      if (!proposal.revealed) {
        proposal.revealed = true;
        table().say(`${tag} ${proposal.sourceName}${proposal.targetName && proposal.kind === "crit" ? ` -> ${proposal.targetName}` : ""}: ${proposal.lines.join(" ")}`, "Combat", false);
      }
    } else if (actionName === "skip") {
      if (proposal.status !== "pending") throw new Error("That critical/fumble was already decided.");
      proposal.status = "skipped";
    }
    table().kritApprovalUpdate?.(proposal.id, { status: proposal.status, revealed: proposal.revealed, applied });
    changed();
    return { id: proposal.id, status: proposal.status, revealed: proposal.revealed, applied };
  }

  // KrakenKrits.onAttackResult / resolve: on a natural 20 or 1, roll the CK's
  // table and apply its result (effects on the tracker, real damage rolls,
  // a mark on the attacker's next damage roll); what cannot be kept is told
  // to the GM. forced: { table, roll } for tests.
  async function resolveKrit(kind, source, target, ranged, opts, forced, context = {}) {
    if (!forced) {
      const mod = await resolveModuleKritDetailed(
        kind,
        source,
        target,
        { type: ranged ? "ranged" : "melee", name: context.weapon ?? "", dmgtype: context.dmgtype ?? "" },
        opts,
      );
      if (mod.handled) return mod.result;
    }
    const settings = krits.cleanSettings(state.krits);
    const extra = krits.cleanExtra(state.kritsExtra);
    const isPC = source && record(source)?.type === "character";
    if (!forced) {
      if (extra.enabled === "off") return null;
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
    const extraText = row[3] && row[3] !== row[2] ? ` ${row[3]}` : "";
    const lineText = `${chart.name} d${chart.die} = ${roll}: ${row[2]}.${extraText}`;
    if (settings.auto === "ask" && row[4]?.length) {
      return { table: key, roll, ...queueKritApproval({ kind, title: row[2], lines: [lineText], parts: row[4], source, target, context, settings, opts }) };
    }
    const out = await applyKrit(row[4], kind, source, target, settings, opts, context);
    const nameOf = (entry) => entry?.name ?? "?";
    const tag = kind === "fumble" ? "[KRAKEN FUMBLE]" : "[KRAKEN CRITICAL]";
    table().say(`${tag} ${nameOf(source)}: ${lineText}${out.length ? `\n[APPLIED] ${out.join("; ")}` : ""}`, "Combat", settings.show === "gm");
    changed();
    return { kind, table: key, roll, title: row[2], applied: out };
  }

  // Shared "first attack per round only" fumble gate across all rulesets.
  // Must be called once per swing (whether it hits, misses, or fumbles) so a
  // normal first attack consumes the attacker's fumble-eligible swing for the round.
  function canFumbleSwing(source, swingIndex = 0) {
    const extra = krits.cleanExtra(state.kritsExtra);
    if (extra.multiFumble !== "first") return true;
    if (!source) return swingIndex === 0;
    if (state.round > 0) {
      const first = source.attackedRound !== state.round;
      source.attackedRound = state.round;
      return first;
    }
    return swingIndex === 0;
  }

  // Generic module-driven Crits & Fumbles roller for any ruleset with an active
  // Crits & Fumbles .kpack ("Critical Hit", "Fumble", and "Critical Hit - <Kind>" / "Fumble - <Kind>").
  function pickModuleAttackKind(swing = {}, npc = false) {
    const type = String(swing?.type ?? "").toLowerCase();
    const name = String(swing?.name ?? "").toLowerCase();
    const dmg = String(swing?.dmgtype ?? "").toLowerCase();
    // 1. Sci-fi energy / ballistic weapons (explicit damage or weapon name)
    if (/\b(laser|plasma|fusion|stunner|arc|blaster|beam|thermal|energy|gauss|pulse|disruptor|ion|phaser)\b/.test(`${name} ${dmg}`)) return "energy";
    if (/\b(rifle|pistol|shotgun|carbine|smg|autogun|revolver|snub|gun|cannon|machinegun|ballistic|submachine|autocannon|autorifle|shotpistol)\b/.test(`${name} ${dmg}`)) return "ballistic";
    // 2. Spell attacks
    if (/\bspell\b/.test(type)) return "spell";
    // 3. Ranged / missile weapons (handles compound bow names like longbow/shortbow/crossbow)
    if (
      /ranged|missile/.test(type) ||
      /(?:^|[\s-]|long|short|cross|recurve|comp(?:osite)?\s*|great|hand|heavy|light)bow\b/.test(name) ||
      /(?:sling|dart|javelin|thrown|blowgun|shuriken|chakram|boomerang|bolas|pilum|atlatl)\b|\b(arrow|bolt)\b/.test(name)
    ) {
      return "missile";
    }
    // 4. Explicit melee damage type always overrides weapon-name heuristics
    if (/\b(slash|slashing)\b|^s\b/.test(dmg)) return "slashing";
    if (/\b(pierc|piercing|punctur|thrust)\b|^p\b/.test(dmg)) return "piercing";
    if (/\b(blud|bludgeon|crush|impact|bash)\b|^b\b/.test(dmg)) return "bludgeoning";
    // 5. Melee weapon-name heuristics (supports compound names like quarterstaff, longsword, battleaxe, warhammer)
    if (/(?:sword|axe|blade|glaive|scimitar|falchion|cutlass|katana|wakizashi|halberd|sabre|saber|scythe|sickle|kukri|khopesh|cleaver|hatchet|machete|claymore|flamberge|zweihander|nodachi|guisarme|bardiche|voulge|whip)\b/.test(name)) return "slashing";
    if (/(?:spear|dagger|rapier|lance|pike|trident|stiletto|knife|estoc|dirk|kris|poniard|ranseur|spetum|partisan|harpoon|bayonet|bodkin|katar)\b|\b(?:war\s+|heavy\s+|light\s+|ice\s+)?pick\b|\b(?:sai|awl)\b/.test(name)) return "piercing";
    if (/(?:mace|club|hammer|flail|staff|maul|morningstar|cudgel|baton|truncheon|blackjack|scepter|nunchaku|tonfa|kanabo|tetsubo|shillelagh|cestus|gauntlet|knuckles)\b|\b(?:rod|sap|bo)\b/.test(name)) return "bludgeoning";
    // 6. Natural / unarmed attacks
    if (/\b(claw|claws|bite|horn|horns|gore|tail|sting|stinger|tentacle|talon|talons|hoof|hooves|slam|fist|punch|kick|unarmed|beak|tusk|tusks|fang|fangs|pincer|mandible|pseudopod|constrict|wing|trample|headbutt)\b/.test(name) || npc) return "natural";
    return /melee/.test(type) ? "melee" : "unknown";
  }

  function parseModuleKritEffects(title, text, kind) {
    const fx = [];
    const label = `Kraken ${title || (kind === "fumble" ? "Fumble" : "Critical")}`;
    const words = String(text ?? "");
    const whoDefault = kind === "fumble" ? "a" : "v";
    const dmgMatch = /\b(?:add|deals?|takes?|suffers?)\s+(?:an extra\s+)?(\d+d\d+(?:[+-]\d+)?|\d+)\s+(?:extra\s+)?(?:bleed\s+|bonus\s+)?damage\b/i.exec(words);
    if (dmgMatch) fx.push({ dmg: dmgMatch[1], title: title || label, who: /\battacker\b|\bshooter\b|\bwielder\b/i.test(words) ? "a" : whoDefault });
    if (/\bknocked prone\b|\bfalls? prone\b/i.test(words)) fx.push({ effect: "Prone", dur: 0, who: /\battacker\b|\bshooter\b|\bwielder\b/i.test(words) ? "a" : whoDefault });
    const acMatch = /(-?\d+)\s*(?:penalty\s+to\s+AC|to\s+AC|AC\s+penalty)/i.exec(words);
    if (acMatch) fx.push({ effect: `${label}; AC: -${Math.abs(Number(acMatch[1]))}`, dur: 1, who: whoDefault });
    const atkMatch = /(-?\d+)\s*(?:penalty\s+to\s+attack|on\s+(?:its|their|next)\s+attack|DM\s*-?\d+)/i.exec(words);
    if (atkMatch) fx.push({ effect: `${label}; ATK: -${Math.abs(Number(atkMatch[1]))}`, dur: 1, who: whoDefault });
    if (/\bdisadvantage on (?:its|their|the)?\s*next attack\b/i.test(words)) fx.push({ effect: `${label}; DISATK`, dur: 1, who: whoDefault });
    if (/\badvantage on (?:its|their|the)?\s*next attack\b/i.test(words)) fx.push({ effect: `${label}; ADVATK`, dur: 1, who: "a" });
    if (fx.length === 0) fx.push({ note: words || title });
    return fx;
  }

  async function resolveModuleKritDetailed(kind, source, target, swing = {}, opts = {}, forced = null) {
    const bookTables = table().bookTables?.() ?? [];
    const byName = new Map();
    for (const r of bookTables) {
      if (!r?.data?.tablerows) continue;
      const n = String(r?.name ?? r?.data?.name ?? "").trim().toLowerCase();
      if (/^(critical hit|fumble)(\s*-\s*.+)?$/i.test(n) && !byName.has(n)) byName.set(n, r);
    }
    if (!byName.size) return { handled: false, result: null };
    const prefix = kind === "fumble" ? "fumble" : "critical hit";
    const entryTable = byName.get(prefix);
    const kindKey = pickModuleAttackKind(swing, Boolean(source && record(source)?.type === "npc"));
    const candidates = [
      kindKey !== "unknown" ? `${prefix} - ${kindKey}` : "",
      kindKey === "natural" ? `${prefix} - natural attack` : "",
      kindKey === "missile" ? `${prefix} - ranged` : "",
      kindKey === "energy" || kindKey === "ballistic" ? `${prefix} - ranged` : "",
      kindKey === "slashing" || kindKey === "piercing" || kindKey === "bludgeoning" ? `${prefix} - melee` : "",
    ].filter(Boolean);
    // Never fall back to an arbitrary first subtable by insertion order; if the weapon's
    // category has no matching subtable, keep the neutral entry table result for GM review.
    const specificTable = candidates.map((k) => byName.get(k)).find(Boolean) ?? null;
    if (!entryTable && !specificTable) return { handled: false, result: null };

    // From this point on, a matching module table owns this event: even if disabled,
    // NPC-excluded, or the chance check fails, do NOT fall back to built-in CKG tables.
    const settings = krits.cleanSettings(state.krits);
    const extra = krits.cleanExtra(state.kritsExtra);
    const isPC = source && record(source)?.type === "character";
    if (!forced) {
      if (extra.enabled === "off") return { handled: true, result: null };
      if (source && !isPC && settings.npc === "no") return { handled: true, result: null };
      const chance = settings[kind === "crit" ? "crit" : "fumble"];
      if (chance === "off" || (chance === "half" && table().dice.roll("1d2").total !== 1) || (chance === "third" && table().dice.roll("1d3").total !== 1)) {
        return { handled: true, result: null };
      }
    }

    const rollTableRecord = (rec, forcedRoll) => {
      const rowsList = Object.values(rec.data.tablerows ?? {}).filter((r) => r && typeof r === "object");
      const maxRange = Math.max(1, ...rowsList.map((r) => Number(r.torange) || 0));
      const diceExpr = /^\d*d\d+$/i.test(String(rec.data.dice ?? "").trim()) ? String(rec.data.dice).trim().replace(/^d/i, "1d") : `1d${maxRange}`;
      const rolled = Number(forcedRoll) || table().dice.roll(diceExpr).total;
      const row = rowsList.find((r) => rolled >= Number(r.fromrange) && rolled <= Number(r.torange));
      if (!row) return null;
      const cells = Object.values(row.results ?? {})
        .map((c) => String(c?.result ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      return { table: rec.name, dice: diceExpr, roll: rolled, title: cells[0] ?? rec.name, text: cells.slice(1).join(" ") || cells[0] || "" };
    };

    const lines = [];
    let ambiguousNote = "";
    let picked = entryTable ? rollTableRecord(entryTable, forced?.roll) : null;
    if (picked) {
      lines.push(`${picked.table} (${picked.dice} = ${picked.roll}): ${picked.title}.${picked.text && picked.text !== picked.title ? ` ${picked.text}` : ""}`);
      if (/roll the matching|roll on the matching/i.test(picked.text)) {
        if (specificTable) {
          const sub = rollTableRecord(specificTable, forced?.subRoll);
          if (sub) {
            picked = sub;
            lines.push(`${sub.table} (${sub.dice} = ${sub.roll}): ${sub.title}.${sub.text && sub.text !== sub.title ? ` ${sub.text}` : ""}`);
          }
        } else {
          ambiguousNote = `GM review: ambiguous weapon category (${swing?.name || "unspecified"}) — choose the matching ${prefix} subtable manually.`;
        }
      }
    } else if (specificTable) {
      picked = rollTableRecord(specificTable, forced?.roll);
      if (picked) lines.push(`${picked.table} (${picked.dice} = ${picked.roll}): ${picked.title}.${picked.text && picked.text !== picked.title ? ` ${picked.text}` : ""}`);
    }
    if (!picked) return { handled: true, result: null };

    const parts = parseModuleKritEffects(picked.title, picked.text, kind);
    if (ambiguousNote) parts.push({ note: ambiguousNote });
    const context = { weapon: swing?.name ?? "", attackType: swing?.type ?? "", dmgtype: swing?.dmgtype ?? "" };
    if (settings.auto === "ask") {
      return { handled: true, result: { table: picked.table, roll: picked.roll, ...queueKritApproval({ kind, title: picked.title, lines, parts, source, target, context, settings, opts }) } };
    }
    const out = await applyKrit(parts, kind, source, target, settings, opts, context);
    const tag = kind === "fumble" ? "[KRAKEN FUMBLE]" : "[KRAKEN CRITICAL]";
    table().say(`${tag} ${source?.name ?? "?"}: ${lines.join(" — ")}${out.length ? `\n[APPLIED] ${out.join("; ")}` : ""}`, "Combat", settings.show === "gm");
    changed();
    return { handled: true, result: { kind, table: picked.table, roll: picked.roll, title: picked.title, applied: out, ...(ambiguousNote ? { ambiguous: true } : {}) } };
  }

  async function resolveModuleKrit(kind, source, target, swing = {}, opts = {}, forced = null) {
    return (await resolveModuleKritDetailed(kind, source, target, swing, opts, forced)).result;
  }

  // A krit's parts put on the tracker (or, with Apply results off, only said):
  // effects, damage rolls, a mark on the attacker's next damage roll, instant
  // death, a save or else (2E), notes for the GM.
  async function applyKrit(parts, kind, source, target, settings, opts, context = {}) {
    const auto = settings.auto !== "no";
    const secret = settings.show === "gm";
    const extra = krits.cleanExtra(state.kritsExtra);
    const out = [];
    const nameOf = (entry) => entry?.name ?? "?";
    for (const fx of parts) {
      const who = fx.who === "a" ? source : fx.who === "v" ? target : kind === "fumble" ? source : target;
      if (fx.friendlyFire) {
        if (extra.friendlyFire === "off" && fx.fallback) {
          out.push(...(await applyKrit([fx.fallback], kind, source, target, settings, opts, context)));
        } else {
          out.push(`GM: ${fx.note ?? "friendly fire check"}`);
        }
        continue;
      }
      if (fx.requires && who && !hasWornGear(who, fx.requires)) {
        out.push(`${nameOf(who)} has no ${fx.requires}`);
        if (fx.fallback) {
          out.push(...(await applyKrit([fx.fallback], kind, source, target, settings, opts, context)));
        }
        continue;
      }
      if (fx.save && who) {
        if (auto && plays().criticalSave) {
          const saved = await plays().criticalSave(who, fx.save, secret);
          if (saved.success) out.push(`${nameOf(who)} saves`);
          else out.push(...(await applyKrit([{ ...fx.fail, who: fx.who }], kind, source, target, settings, opts, context)));
        } else out.push(`(${nameOf(who)} saves vs. ${fx.save} or ${fx.fail?.effect ?? "worse"})`);
      }
      if (fx.effect) {
        const effectExtra = {
          ...(fx.apply ? { apply: fx.apply } : {}),
          ...(fx.attackType ? { attackType: fx.attackType } : {}),
          ...(fx.weaponScoped && context.weapon ? { weapon: context.weapon } : {}),
        };
        const label =
          fx.weaponScoped && context.weapon && !fx.effect.toLowerCase().includes(context.weapon.toLowerCase())
            ? fx.effect.replace(/^([^;]+)/, `$1 (${context.weapon})`)
            : fx.effect;
        if (auto && who) {
          putEffect(who, label, fx.dur ?? 0, Boolean(secret), [], null, effectExtra);
          out.push(`${label} -> ${nameOf(who)}`);
        } else out.push(`(${nameOf(who)}: ${label})`);
      }
      if (fx.dmg) {
        if (auto && who) {
          const rolled = table().roll(String(fx.dmg), `[DAMAGE] Kraken Krit: ${fx.title ?? "extra damage"}`, source?.name ?? "Combat", Boolean(who.hidden || secret));
          await applyWounds(who, Math.max(1, rolled.total), `[DAMAGE] Kraken Krit: ${fx.title ?? "extra damage"}`, opts, secret);
        } else out.push(`(${nameOf(who)} takes ${fx.dmg} damage)`);
      }
      if (fx.mark !== undefined && source) {
        const label = krits.markLabel(fx.mark);
        const markMeta = {
          ...(context.weapon ? { weapon: context.weapon } : {}),
          ...(target?.id ? { targetId: target.id } : {}),
        };
        if (auto) {
          putEffect(source, label, 1, Boolean(secret), [], null, markMeta);
          out.push(`${label}${context.weapon ? ` (${context.weapon})` : ""} (next damage roll)`);
        } else out.push(`(${label})`);
      }
      if (fx.death) {
        if (settings.death === "apply" && auto && who) {
          // Down to the dead threshold (C&C: -10 hit points), not a heap of wounds.
          const now = vitals(who);
          await applyWounds(who, Math.max(1, now.hp - thresholds(opts).dead - now.wounds), "[DAMAGE] Kraken Krit: instant death", opts, secret);
          out.push(`INSTANT DEATH -> ${nameOf(who)}`);
        } else out.push(`GM: INSTANT DEATH for ${nameOf(who)} if you allow it (Settings: instant death results)`);
      }
      if (fx.note) out.push(`GM: ${fx.note}`);
    }
    return out;
  }

  // Turning's words: a hidden creature's lines to the GM alone (its line begins with its name).
  function sayTurning(head, lines, undead, tail = "") {
    const hidden = undead.filter((entry) => entry.hidden).map((entry) => entry.name);
    const secret = (line) => hidden.some((name) => line.startsWith(`${name} (`) || line.startsWith(`${name}:`));
    table().say(`${head}\n${lines.filter((line) => !secret(line)).join("\n")}${tail}`, "Combat", false);
    if (lines.some(secret)) table().say(`${head}\n${lines.filter(secret).join("\n")}`, "Combat", true);
  }

  // ActionSpellResistance.getResistance: the creature's spell resistance (a
  // qualified entry, with notes, counts only once the referee enables it); a
  // character's worn items can give it, the highest counting.
  function spellResistance(entry) {
    const data = record(entry)?.data ?? {};
    const sqText = `${data.specialqualities ?? ""} ${data.sq ?? ""}`;
    const sqSr = num(/\b(?:spell\s+resistance|sr)\s+(\d+)/i.exec(sqText)?.[1], 0);
    let sr = Math.max(num(data.spellresistance, 0), num(data.sr, 0), sqSr, num(entry.sr, 0));
    if (String(data.srnotes ?? "").trim() && num(data.srenabled, 0) !== 1) return 0;
    if (record(entry)?.type === "character") for (const item of Object.values(data.inventorylist ?? {})) if (num(item?.carried, 0) === 2) sr = Math.max(sr, num(item.spellresistance, 0));
    return Math.max(0, sr);
  }

  function vitals(entry) {
    const linked = record(entry);
    if (linked && linked.type === "starship") {
      const data = linked.data ?? {};
      return { hp: num(data.hull?.max, 1), wounds: num(data.hull?.damage, 0), temp: 0, ac: num(data.armour, 0) };
    }
    if (linked && linked.type === "character") {
      const data = linked.data ?? {};
      const custom = plays().vitals?.(entry, data);
      if (custom) return custom;
      return { hp: Number(data.hp?.total) || 0, wounds: Number(data.hp?.wounds) || 0, temp: Math.max(0, Number(data.hp?.temp) || 0), ac: data.ac?.total !== undefined && data.ac?.total !== null && data.ac?.total !== "" && Number.isFinite(Number(data.ac.total)) ? Number(data.ac.total) : entry.ac };
    }
    return { hp: entry.hp, wounds: entry.wounds, temp: Math.max(0, num(entry.temp, 0)), ac: entry.ac };
  }

  function isDescendingAc() {
    const d = plays().descendingAc;
    return typeof d === "function" ? Boolean(d()) : Boolean(d);
  }

  function effectiveAc(entry, against = null, { peek = false, ranged = false } = {}) {
    const base = vitals(entry).ac;
    const descending = isDescendingAc();
    let ac = base;
    let minAc = descending ? Infinity : 0;
    const linked = record(entry);
    for (const effect of entry?.effects ?? []) {
      if (!effectAppliesTo(effect, against)) continue;
      for (const part of livePartsOf(effect)) {
        const m = /^\s*(BASEAC|MINAC|BAC|BRANGEAC)\s*:\s*([+-]?\d+)\s*$/i.exec(part);
        if (!m) continue;
        const tag = m[1].toUpperCase();
        const val = Number(m[2]);
        if (tag === "BASEAC" && val > 0 && !descending) {
          const rawArmor = linked?.data?.ac?.armor;
          const armorName = String(rawArmor ?? "").trim();
          const armored = Boolean(armorName && armorName !== "0" && armorName !== "Unarmored Defense");
          if (!armored) {
            const rawDex = linked?.data?.ac?.dex;
            const dexBonus = linked?.data?.abilities?.dexterity?.bonus ?? linked?.data?.attributes?.dexterity?.bonus;
            const dexScore = Number(linked?.data?.abilities?.dexterity?.score ?? linked?.data?.attributes?.dexterity?.score ?? 10);
            const dexMod = rawDex !== undefined && rawDex !== null && rawDex !== "" && Number.isFinite(Number(rawDex))
              ? Number(rawDex)
              : dexBonus !== undefined && dexBonus !== null && dexBonus !== "" && Number.isFinite(Number(dexBonus))
                ? Number(dexBonus)
                : Math.floor((dexScore - 10) / 2);
            const shield = Number(linked?.data?.ac?.shield ?? 0) || 0;
            const misc = Number(linked?.data?.ac?.misc ?? 0) || 0;
            ac = Math.max(ac, val + dexMod + shield + misc);
            if (!peek) markUsed(entry, effect);
          }
        } else if (tag === "MINAC" && val > 0 && !descending) {
          minAc = Math.max(minAc, val);
          if (!peek) markUsed(entry, effect);
        } else if (descending && (tag === "BAC" || (tag === "BRANGEAC" && ranged))) {
          const dexAdj = Number(linked?.data?.ac?.dex ?? linked?.data?.abilities?.dexterity?.defenseadj ?? 0) || 0;
          const shield = Number(linked?.data?.ac?.shield ?? 0) || 0;
          const misc = Number(linked?.data?.ac?.misc ?? 0) || 0;
          const candidate = val - shield + dexAdj + misc;
          if (candidate < ac) {
            ac = candidate;
            if (!peek) markUsed(entry, effect);
          }
        }
      }
    }
    const bonus = effectBonus(entry, "AC", against, { peek });
    if (descending) return Math.min(minAc, ac - bonus);
    return Math.max(minAc, ac + bonus);
  }

  function thresholds(opts) {
    return plays().woundLimits?.(opts) ?? { dead: -10, dying: -7 };
  }

  let cachedThresholds = { dead: -10, dying: -7 };
  // Where a creature is dying and dead: the game's own (its hooks' thresholds), else the table's options (SIEGE's).
  function thresholdsFor(entry) {
    if (record(entry)?.type === "starship") return { dead: 0, dying: 0 };
    const own = plays().thresholds;
    if (own) return own(record(entry), () => vitals(entry), table().ruleset?.());
    return cachedThresholds;
  }

  function reshuffleDeck() {
    state.deck = Array.from({ length: 54 }, (_, i) => i);
    delete state.deckReshuffle;
    return state.deck.length;
  }
  function drawCard() {
    if (!Array.isArray(state.deck) || state.deck.length === 0) reshuffleDeck();
    const idx = state.deck.length === 1 ? 0 : Math.max(0, Math.min(state.deck.length - 1, table().dice.roll(`1d${state.deck.length}`).total - 1));
    const [code] = state.deck.splice(idx, 1);
    return cardInfo(code);
  }

  function health(entry) {
    if (plays().health) {
      const ownHealth = plays().health(entry);
      if (ownHealth) return ownHealth;
    }
    const { hp, wounds } = vitals(entry);
    if (!geometry) return { status: "Healthy", percent: 0, color: "#00C000" };
    const shown = table().options?.() ?? {};
    const status = geometry.healthStatus(hp, wounds, thresholdsFor(entry), { categories: shown.woundCategories, colors: shown.healthColors });
    if (record(entry)?.type === "starship") return status.status === "Dead" ? { ...status, status: "Destroyed" } : status;
    // The game's own names for the states (its hooks' status: 5E's death saves, 3.5E's Disabled, Apeira Astra's Down...).
    const own = plays().status;
    if (own) return own(status, entry, { name: table().ruleset?.(), wounds, deathSaves: () => deathSaves(entry), physical: () => plays().physicalOf(entry), bodyState: (scores, hurt) => plays().bodyState(scores, hurt) });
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
    const nextWounds = Math.max(0, wounds);
    if (linked && linked.type === "character") {
      if (plays().writeWounds) {
        const cur = vitals(entry).wounds;
        void plays().writeWounds(linked, nextWounds, nextWounds - cur);
      } else {
        table().records.update(linked.id, { data: { hp: { wounds: nextWounds, ...(temp !== undefined ? { temp: Math.max(0, temp) } : {}) } } }, table().seat);
      }
    } else if (linked && linked.type === "starship") table().records.update(linked.id, { data: { hull: { damage: nextWounds } } }, table().seat);
    else {
      entry.wounds = nextWounds;
      if (temp !== undefined) entry.temp = Math.max(0, Math.round(num(temp, 0)));
    }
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
    const mode = String(table().options?.().skipDead ?? plays().skipMode?.(opts) ?? "enemies").toLowerCase();
    // Fate: the taken out and the conceded are out of the conflict.
    if (plays().skipTurn) return plays().skipTurn(entry);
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
  function effectTickInit(entry, effect) {
    return effect.anchor === "target" ? entry.initresult : effect.init;
  }
  function passInitiative(from, to) {
    for (const entry of state.entries) {
      const due = entry.effects.filter(
        (effect) =>
          effect.duration > 0 &&
          !effect.paused &&
          effect.tickAt !== "end" &&
          rank(effectTickInit(entry, effect)) < from &&
          rank(effectTickInit(entry, effect)) >= to,
      );
      if (!due.length) continue;
      const kept = tickEffects(due, 1, tickOptions(entry));
      entry.effects = entry.effects.filter((effect) => !due.includes(effect) || kept.includes(effect));
    }
  }
  function tickEndOfTurnEffects(active) {
    if (!active) return;
    for (const entry of state.entries) {
      const due = entry.effects.filter((effect) => {
        if (effect.duration <= 0 || effect.paused || effect.tickAt !== "end") return false;
        if (effect.anchor === "target") return entry.id === active.id;
        return rank(effect.init) === rank(active.initresult);
      });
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
  // Repeated saves at start (SAVES:) or end (SAVEOE:) of a creature's turn.
  // Saved: the effect ends; failed: any FAIL: escalation parts come on.
  async function runRepeatedSaves(entry, tag) {
    const tagRe = tag === "SAVES" ? /^saves\s*:/i : /^saveoe\s*:/i;
    for (const effect of [...entry.effects]) {
      const parts = effect.label.split(";").map((part) => part.trim());
      const stop = parts.findIndex((part) => /^fail\s*:/i.test(part));
      const live = stop < 0 ? parts : parts.slice(0, stop);
      const clause = live.find((part) => tagRe.test(part));
      if (!clause || effect.paused || effect.inactive) continue;
      const dc = Number(/dc\s*(\d+)/i.exec(clause)?.[1] ?? 0);
      const stat = (/(strength|dexterity|constitution|intelligence|wisdom|charisma|fortitude|reflex|will)/i.exec(clause)?.[1] ?? "").toLowerCase();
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
  async function endOfTurnSaves(entry) {
    return runRepeatedSaves(entry, "SAVEOE");
  }

  async function startTurn(entry, opts) {
    const secret = entry.hidden;
    // Its reaction and opportunity attacks refresh as its turn starts.
    delete entry.reacted;
    delete entry.aooUsed;
    plays().refresh?.(entry);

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

    await plays().beforeEffects?.(entry, secret);

    // Start-of-turn repeated saves (SAVES: DC 13 wisdom).
    await runRepeatedSaves(entry, "SAVES");

    // Start-of-turn regeneration (REGEN: 10 or REGEN: 10 fire, acid — suppressed if hit by those types since last turn).
    const tookSince = new Set(Array.isArray(entry.tookTypes) ? entry.tookTypes : []);
    entry.tookTypes = [];
    for (const effect of [...entry.effects]) {
      for (const part of livePartsOf(effect)) {
        const reg = /^\s*REGEN\s*:\s*([0-9d+\- ]+?)(?:\s+([a-z][a-z ,]*))?\s*$/i.exec(part);
        if (!reg) continue;
        const suppressors = reg[2] ? typeList(reg[2]).map((s) => s.replace(/[^a-z]/g, "")).filter(Boolean) : [];
        const blockedBy = suppressors.find((t) => tookSince.has(t));
        if (blockedBy) {
          table().say(`[REGEN] ${entry.name}'s regeneration is suppressed by ${blockedBy} damage.`, "Combat", secret);
          continue;
        }
        if (health(entry).status === "Dead") continue;
        const formula = reg[1].replace(/\s+/g, "");
        const amount = /^\d+$/.test(formula)
          ? Number(formula)
          : Math.max(0, table().roll(formula, `[REGEN] Regeneration (${effect.label.split(";")[0].trim()})`, "Combat", secret).total);
        if (amount > 0) await healBy(entry, amount, "[REGEN] Regeneration");
      }
    }

    // Ongoing damage (DMGO: "Burning; DMGO: 1d6 fire" or "Severed artery; DMGO: 1d12") at the start of the turn.
    for (const effect of [...entry.effects]) {
      for (const part of livePartsOf(effect)) {
        const match = /^\s*DMGO\s*:\s*([0-9d+\- ]+?)(?:\s+([a-z][a-z ,]*))?\s*$/i.exec(part);
        if (!match) continue;
        const dmgType = String(match[2] ?? "").trim().toLowerCase();
        const rolled = table().roll(match[1].replace(/\s+/g, ""), `[DAMAGE] Ongoing damage (${effect.label.split(";")[0].trim()})${dmgType ? ` [TYPE: ${dmgType}]` : ""}`, "Combat", secret);
        // C&C: at least 1 (minimum damage); 5E: at least 0.
        const rawOngoing = Math.max(plays().minimumOngoing ?? 1, rolled.total);
        const dealt = dmgType ? damageTaken(entry, rawOngoing, dmgType) : { amount: rawOngoing, note: "" };
        if (dealt.amount > 0) {
          recordDamageTypes(entry, dmgType);
          await applyWounds(entry, dealt.amount, `[DAMAGE] Ongoing damage${dealt.note}`, opts);
        } else if (dmgType) {
          table().say(`[DAMAGE] Ongoing damage -> ${entry.name}: no damage${dealt.note}`, "Combat", secret);
        }
      }
    }
    await plays().onTurn?.(entry, opts);

  }

  // Damage ends the effects that end on damage (Sleep: the sleeper wakes).
  function wakeOnDamage(entry) {
    const gone = entry.effects.filter((effect) => effect.ends === "damage" || /(^|;)\s*note\s*:\s*ends on damage/i.test(effect.label));
    if (!gone.length) return;
    entry.effects = entry.effects.filter((effect) => !gone.includes(effect));
    table().say(`${entry.name} takes damage: ${gone.map((effect) => effect.label.split(";")[0].trim()).join(", ")} ends.`, "Combat", Boolean(entry.hidden));
  }
  async function applyWounds(entry, delta, why, opts, secret = false) {
    if (delta > 0) wakeOnDamage(entry);
    if (plays().applyWounds) return plays().applyWounds(entry, delta, why, opts, secret);
    const linked = record(entry);
    const wasDead = health(entry).status === "Dead";
    let before = vitals(entry);
    // Concentration's DC is from the whole blow, what temporary hit points took too.
    const blow = delta;
    if (plays().absorbDamage) {
      delta = await plays().absorbDamage(entry, linked, before, delta, why);
      if (delta == null) return;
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
    } else if (plays().adjustWounds) {
      wounds = plays().adjustWounds({ entry, before, linked, delta, opts, wasStable, wounds });
    }
    if (linked?.type === "character" && plays().writeWounds) await plays().writeWounds(linked, wounds, delta);
    else if (linked?.type === "character") table().records.update(linked.id, { data: { hp: { wounds } } }, table().seat);
    else if (linked && linked.type === "starship") table().records.update(linked.id, { data: { hull: { damage: wounds }, state: wounds >= before.hp ? "Destroyed" : wounds > 0 ? "Damaged" : "Intact" } }, table().seat);
    else entry.wounds = wounds;
    cachedThresholds = thresholds(opts);
    const status = health(entry).status;
    const current = before.hp - wounds;
    table().say(`${why} -> ${entry.name}: ${delta >= 0 ? delta : -delta} (${status}${entry.faction === "friend" ? `, HP ${current}/${before.hp}` : ""})`, "Combat", Boolean(entry.hidden || secret));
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
    if (taken > 0) await plays().onDamage?.(entry, blow);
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
    if (entry) plays().mustAct?.(entry);
  }
  // The d20 a roll kept (with advantage, the higher of two).
  const natural = (rolled) => {
    const term = rolled.terms[0];
    return term.kept ? term.rolls.find((_, i) => term.kept[i]) : term.rolls[0];
  };

  function rollD20(pick, seat) {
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

  function typeList(value) {
    return String(value ?? "")
      .toLowerCase()
      .split(/[;,]|\band\b/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  const DAMAGE_QUALIFIERS = new Set(["magic", "magical", "nonmagical", "silver", "silvered", "adamantine", "coldiron", "cold-iron"]);
  function parseIncomingDamageType(rawType) {
    const raw = String(rawType ?? "").toLowerCase();
    const tokens = raw.split(/[,;+/]|\band\b|\s+/).map((t) => t.replace(/[^a-z!-]/g, "")).filter(Boolean);
    const isMagic = tokens.some((t) => t === "magic" || t === "magical");
    const isSilver = tokens.some((t) => t === "silver" || t === "silvered");
    const isAdamantine = tokens.some((t) => t === "adamantine");
    const kinds = tokens.filter((t) => !DAMAGE_QUALIFIERS.has(t) && !t.startsWith("!") && /^[a-z]+$/.test(t));
    return { kind: kinds[0] ?? "", kinds, isMagic, isSilver, isAdamantine };
  }
  function recordDamageTypes(target, rawType) {
    const { kinds } = parseIncomingDamageType(rawType);
    if (!kinds.length || !target) return;
    if (!Array.isArray(target.tookTypes)) target.tookTypes = [];
    for (const k of kinds) if (!target.tookTypes.includes(k)) target.tookTypes.push(k);
  }
  // Semicolon-separated clauses preserve FG/5E qualifiers across commas in the same clause,
  // e.g. "fire; bludgeoning, piercing, and slashing from nonmagical attacks that aren't silvered"
  // or effect syntax "RESIST: bludgeoning, slashing, !magic" / "IMMUNE: piercing, !silver".
  function clauseMatchesDamage(clauseRaw, incoming) {
    const clause = String(clauseRaw ?? "").toLowerCase().trim();
    if (!clause || !incoming.kind) return false;
    const nonmagical = /\bnon[-\s]?magic(al)?\b|!\s*magic(al)?\b/i.test(clause);
    const notSilver = /\b(not|aren'?t|are\s+not|except)\s+silver(ed)?\b|\bnon[-\s]?silver(ed)?\b|!\s*silver(ed)?\b/i.test(clause);
    const notAdamantine = /\b(not|aren'?t|are\s+not|except)\s+adamantine\b|\bnon[-\s]?adamantine\b|!\s*adamantine\b/i.test(clause);
    if (nonmagical && incoming.isMagic) return false;
    if (notSilver && incoming.isSilver) return false;
    if (notAdamantine && incoming.isAdamantine) return false;
    const cleaned = clause
      .replace(/!\s*(magic(al)?|silver(ed)?|adamantine)\b/gi, "")
      .replace(/\b(from|that|aren'?t|are\s+not|not|except|non[-\s]?magic(al)?|attacks?|weapons?|silver(ed)?|adamantine)\b/gi, " ");
    const parts = cleaned.split(/[,]|\band\b/).map((p) => p.trim()).filter(Boolean);
    return parts.some((item) => item === "all" || incoming.kinds.some((k) => new RegExp(`\\b${k}\\b`).test(item)));
  }
  function damageTaken(target, amount, type) {
    const incoming = parseIncomingDamageType(type);
    if (!incoming.kind || amount <= 0) return { amount, note: "" };
    const data = record(target)?.data ?? {};
    const splitClauses = (value) => String(value ?? "").split(";").map((s) => s.trim()).filter(Boolean);
    const lists = { immune: splitClauses(data.damageimmunities), resist: splitClauses(data.damageresistances), vuln: splitClauses(data.damagevulnerabilities) };
    for (const effect of target.effects ?? []) {
      for (const part of livePartsOf(effect)) {
        const match = /^\s*(IMMUNE|RESIST|VULN)\s*:\s*(.+)$/i.exec(part);
        if (match) lists[match[1].toLowerCase()].push(...splitClauses(match[2]));
      }
    }
    const matches = (list) => list.some((clause) => clauseMatchesDamage(clause, incoming));
    if (matches(lists.immune)) return { amount: 0, note: ` [IMMUNE ${incoming.kind}]` };
    let out = amount;
    const notes = [];
    if (matches(lists.resist)) {
      out = Math.floor(out / 2);
      notes.push(`RESISTED ${incoming.kind}`);
    }
    if (matches(lists.vuln)) {
      out *= 2;
      notes.push(`VULNERABLE ${incoming.kind}`);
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
    if (value > 0 && !plays().handlesStabilization && wasDying) entry.stabilized = true;
    if (value > 0) await applyWounds(entry, -value, why, {});
    plays().onHeal?.(entry, value, wasDying);
    return value;
  }
  async function woundsLanded(target, amount, why, opts) {
    const worn = (v) => num(v.wounds, 0) - num(v.temp, 0);
    const was = vitals(target);
    await applyWounds(target, amount, why, opts);
    const moved = worn(vitals(state.entries.find((item) => item.id === target.id) ?? target)) - worn(was);
    await plays().afterHit?.(target, amount, was, worn(was));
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
        recordDamageTypes(target, card.type);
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
  // Apply multiple damage-type components of a single hit (e.g. piercing + fire) as ONE combined
  // wound/death-save/massive-damage/concentration resolution while publishing each type's card.
  async function landMany(parts, target, why, opts = {}) {
    const items = parts.map(({ card, amount }) => {
      const base = Math.max(0, amount);
      const dealt = damageTaken(target, base, card.type);
      const row = { id: target.id, name: target.name, base, taken: 0, mult: null, note: dealt.note.trim(), ...(target.hidden ? { hidden: true } : {}) };
      card.targets = [...card.targets.filter((item) => item.id !== target.id), row];
      return { card, dealt, row };
    });
    const auto = items.some((p) => p.card.auto);
    if (auto) {
      let totalDealt = 0;
      const notes = [];
      for (const p of items) {
        if (p.dealt.amount > 0) {
          recordDamageTypes(target, p.card.type);
          totalDealt += p.dealt.amount;
        }
        if (p.dealt.note.trim()) notes.push(p.dealt.note.trim());
        p.row.mult = 1;
      }
      if (totalDealt > 0) {
        const tempWas = vitals(target).temp;
        const landedTotal = await woundsLanded(target, totalDealt, `${why}${notes.length ? ` ${notes.join(" ")}` : ""}`, opts);
        const tempTotal = tempLost(target, tempWas);
        let remTaken = landedTotal;
        let remTemp = tempTotal;
        for (const p of items) {
          const share = Math.min(remTaken, p.dealt.amount);
          p.row.taken = share;
          remTaken -= share;
          const tShare = Math.min(remTemp, p.dealt.amount);
          p.row.temp = tShare;
          remTemp -= tShare;
        }
      } else {
        table().say(`${why} -> ${target.name}: no damage${notes.length ? ` ${notes.join(" ")}` : ""}`, "Combat", Boolean(target.hidden));
      }
    }
    for (const p of items) publish(p.card);
    return items.reduce((sum, p) => sum + (p.row.mult === 1 ? p.dealt.amount : 0), 0);
  }
  // A card's button: what this creature takes now (mult 0, 0.5, 1, 2; "heal": the
  // roll heals it instead). A creature not on the card yet (the GM's chosen) joins it.
  async function applyCard(cardId, targetId, mult) {
    const card = cards.get(String(cardId));
    if (!card) throw new Error("That roll is too old to apply from its card: drag it onto the creature instead.");
    const target = find(targetId);
    let row = card.targets.find((item) => item.id === target.id);
    if (!row) {
      // Some rulesets compute the base per defender. Keep it fixed for subsequent multiplier changes.
      const base = card.baseFor ? card.baseFor(target) : card.total;
      row = { id: target.id, name: target.name, base, taken: 0, mult: null, note: "", ...(target.hidden ? { hidden: true } : {}) };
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
      const unheal = row.taken < 0 && !plays().applyWounds ? Math.min(delta, -row.taken) : 0;
      if (unheal > 0) {
        // Its wounds stop at its hit points (it may have been hurt again since).
        const now = vitals(target);
        const back = Math.max(0, Math.min(num(now.hp, 0) > 0 ? num(now.hp, 0) : Infinity, now.wounds + unheal) - now.wounds);
        setVitals(target, now.wounds + back);
        table().say(`[HEAL] ${card.name} (from its card) -> ${target.name}: ${back} taken back`, "Combat", Boolean(target.hidden));
      }
      // At the HP cap only part of the healing may be reversible. Retire the
      // whole cancelled portion so it cannot become extra damage on the next edit.
      taken = row.taken + unheal;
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
    if (spellData.level !== "" && spellData.level !== null && spellData.level !== undefined && Number.isFinite(Number(spellData.level))) {
      return Math.max(0, Math.round(Number(spellData.level)));
    }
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
    const fromZero = isCharacter && cast && !Array.isArray(cast) && !plays().oneBasedSlots;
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
    if (plays().spellTargets) targets = plays().spellTargets(spell, targets, casterEntry, casterLevel, say, caster);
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
      const perLvlUnit = num(parsed.heal.bonus, 1);
      const bonus = parsed.heal.perLevel ? Math.min(casterLevel * perLvlUnit, parsed.heal.maxBonus || casterLevel * perLvlUnit) : num(parsed.heal.bonus, 0);
      const formula = parsed.heal.dice ? `${parsed.heal.dice}${bonus ? `+${bonus}` : ""}` : String(Math.max(1, bonus));
      const card = newCard("heal", "", spell.name);
      const roll = table().roll(formula, `[HEAL] ${spell.name}`, say, false, { by: caster.name, card: card.id });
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
  // A ruleset may provide first aid for a dying participant.

  async function stabilize(entryId, helperRecordId, seat) {
    const entry = find(entryId);
    if (health(entry).status !== "Dying") throw new Error(`${entry.name} is not dying.`);
    return action("stabilize")(entry, helperRecordId, seat);
  }

  const api = {
    ready: Promise.all([geometryReady, actionsReady]),
    sorted,
    deathSave: (...args) => action("deathSave")(...args),
    stabilize,
    turnUndead: (...args) => action("turnUndead")(...args),
    shipAttack: (...args) => action("shipAttack")(...args),
    ironState: (id, patch) => action("ironState")(id, patch),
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
        ...(Array.isArray(state.deck) ? { deckCount: state.deck.length } : {}),
        entries: shown.map((entry) => {
          const rec = record(entry);
          const isChar = rec?.type === "character";
          const isNpc = rec?.type === "npc";
          const { hp, wounds, temp } = vitals(entry);
          const ac = effectiveAc(entry, null, { peek: true });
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
          const rules = plays();
          const concentrating = isChar ? String(rec?.data?.concentration ?? "").trim() : String(entry.concentration ?? "").trim();
          return {
            id: entry.id,
            recordId: entry.recordId,
            tokenId: entry.tokenId,
            // FG's unidentified name: players see what its token is called until the GM identifies it.
            name: seat.role === "dm" ? entry.name : unidentifiedName(entry) || entry.name,
            faction: entry.faction,
            initresult: initShown(entry) ? entry.initresult : undefined,
            ...(initShown(entry) && entry.initCard ? { initCard: entry.initCard } : {}),
            init: seat.role === "dm" ? entry.init : undefined,
            hidden: entry.hidden,
            owner: entryOwner,
            mine: seat.role === "player" && entryOwner === seat.name,
            health: status,
            ...(bar !== undefined ? { bar } : {}),
            ...(entry.delayed ? { delayed: true } : {}),
            ...(entry.reacted && (seat.role === "dm" || entryOwner === seat.name) ? { reacted: true } : {}),
            ...(seat.role === "dm" && entry.aooUsed ? { aooUsed: entry.aooUsed } : {}),
            ...(seat.role === "dm" && entry.aooMax ? { aooMax: entry.aooMax } : {}),
            ...(concentrating && (seat.role === "dm" || entry.faction === "friend" || entryOwner === seat.name) ? { concentrating } : {}),
            ...(seat.role === "dm" && entry.spent?.length ? { spent: entry.spent } : {}),
            ...(numbers ? { hp, wounds, ...(seat.role === "dm" || entry.faction === "friend" ? { ac } : {}), ...(temp ? { temp } : {}) } : {}),
            effects: entry.effects
              .filter((effect) => seat.role === "dm" || !effect.gmOnly)
              .map(({ id, label, duration, init, targets, icon, source, total, paused, gmOnly, inactive, skip, apply, units, tickAt, anchor, ends }) => ({
                id,
                label: aimedLabel(label, targets, seat),
                ...(seat.role === "dm" ? { rawLabel: label, init } : {}),
                duration,
                ...(seat.role === "dm" && targets?.length ? { targets } : {}),
                ...(icon ? { icon } : {}),
                ...(source ? { source } : {}),
                ...(total ? { total } : {}),
                ...(paused ? { paused } : {}),
                ...(gmOnly ? { gmOnly } : {}),
                ...(inactive ? { inactive } : {}),
                ...(skip ? { skip } : {}),
                ...(apply ? { apply } : {}),
                ...(units ? { units } : {}),
                ...(tickAt ? { tickAt } : {}),
                ...(anchor ? { anchor } : {}),
                ...(ends ? { ends } : {}),
              })),
            targets: seat.role === "dm" || entryOwner === seat.name ? entry.targets.filter((id) => shownIds.has(id)) : [],
            // A ship: its weapons (and who mans them), Thrust, criticals.
            ...(rec?.type === "starship" && rules.shipView ? { ship: rules.shipView(rec, seat) } : {}),
            ...rules.view?.(entry, rec, { seat, isChar, numbers }),
            // Only the GM receives a creature's attack plans and morale.
            ...(seat.role === "dm" && isNpc ? rules.npcView?.(entry, rec) : {}),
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
      const { options: opts } = await options();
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

        const rules = plays();
        if (source?.type === "npc" && !hp && rules.rollHp) hp = rules.rollHp(source);
        const npc = source && source.type !== "character" ? rules.setup?.(source) : null;
        if (npc && !hp) hp = npc.hp;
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
          init: num(input.init, npc ? npc.init : rules.initialBonus?.(source) ?? 0),
          hp,
          ac: num(input.ac, source?.type === "starship" ? num(source.data?.armour, 0) : npc ? npc.ac : num(source?.data?.ac?.total, rules.defaultAC ?? 10)),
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

        rules.initialize?.(entry, source, input);
        state.entries.push(entry);
        added.push(entry);
        // A side given for a creature with a token: the token takes it too.
        if (input.faction && entry.tokenId) table().syncTokenFaction?.(entry);
        // What its token carried out of the fight (a lit torch) comes with it.
        const carried = entry.tokenId ? table().takeTokenEffects?.(entry.tokenId) : null;
        if (carried?.length) entry.effects.push(...carried.map(cleanEffect).filter(Boolean));
      }
      changed();
      return added.length === 1 ? added[0] : added;
    },
    update(id, patch, seat) {
      mustGM(seat);
      const entry = find(id);
      const wasFaction = entry.faction;
      const wasHidden = entry.hidden;
      for (const key of ["name", "faction", "init", "initresult", "hp", "wounds", "temp", "ac", "hidden", "tokenId", "concentration", "aooUsed", "aooMax"]) {
        if (patch[key] === undefined) continue;
        if (key === "aooUsed") {
          const val = Math.max(0, Math.round(num(patch.aooUsed, 0)));
          if (val > 0) entry.aooUsed = val;
          else delete entry.aooUsed;
          continue;
        }
        if (key === "aooMax") {
          const val = Math.max(1, Math.round(num(patch.aooMax, 1)));
          entry.aooMax = val;
          continue;
        }
        if (key === "concentration") {
          const val = text(patch.concentration, "").trim().slice(0, 80);
          const linked = record(entry);
          if (linked?.type === "character") {
            table().records.update(linked.id, { data: { concentration: val } }, table().seat);
            if (!val) dropHeld(linked.id);
          } else {
            if (val) entry.concentration = val;
            else {
              delete entry.concentration;
              dropHeld(entry.id);
            }
          }
          continue;
        }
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
        delete entry.initCard;
        delete entry.initrolled;
      }
      changed();
    },
    // extra: { weapon } (a sheet's weapon row: initiative with that weapon, where the game takes it).
    async rollInit(which, seat, extra = {}) {
      if (plays().noInitiative) throw new Error(plays().noInitiative);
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
        const customFormula = plays().initiativeFormula?.();
        const die = Math.max(2, Math.round(num(registry?.rulesetFor(table().ruleset?.() ?? "").initiativeDie, num(plays().initiativeDie?.((await options()).options), 10))));
        const formula = customFormula || `1d${die}`;
        const ours = (entry) => record(entry)?.type === "character" || entry.faction === "friend";
        const pcs = table().roll(formula, "[INIT] The party's side", seat.role === "dm" ? "Combat" : seat.name, false).total;
        let foes = table().roll(formula, "[INIT] Their foes' side", seat.role === "dm" ? "Combat" : seat.name, true).total;
        if (foes === pcs) foes = lowFirst() ? pcs + 1 : pcs - 1;
        for (const entry of pick) {
          entry.initresult = ours(entry) ? pcs : foes;
          delete entry.inititem;
          delete entry.initCard;
        }
        changed();
        return;
      }
      const rolled = await this.rollInitFor(leaders, seat, pick.length === 1 ? extra : {});
      if (copies.length) {
        for (const [copy, leader] of copies) {
          copy.initresult = leader.initresult;
          if (leader.initCard) copy.initCard = leader.initCard;
          else delete copy.initCard;
        }
        changed();
      }
      return rolled;
    },
    // The initiative of these entries, by the game's rule (rollInit's dice).
    async rollInitFor(pick, seat, extra = {}) {
      if (plays().noInitiative) throw new Error(plays().noInitiative);
      return action("initiative")(pick, seat, extra);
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
      // Repeated saves and end-of-turn timers at the end of the active creature's turn.
      if (active && state.round > 0) {
        await endOfTurnSaves(active);
        tickEndOfTurnEffects(active);
      }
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
      plays().onRound?.();

      // A new round: everyone may roll initiative again.
      for (const entry of state.entries) delete entry.initrolled;
      if (state.deckReshuffle) {
        reshuffleDeck();
        table().say("[INIT] Action Deck reshuffled.", "Combat");
      }
      // FG's house rule (or rulesets like card-based initiative): re-roll/re-deal each round.
      if ((table().options?.().initEachRound || plays().initEachRound?.()) && state.round > 1 && !plays().noInitiative) {
        await this.rollInit("all", { role: "dm", name: "Combat" });
      }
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

        plays().resetEntry?.(entry);
        // Delay and Act now are this fight's: no one waits, or has had its turn, in the next; nor has rolled
        // initiative (a player's roll is not refused as a second one) or spent its reaction.
        delete entry.delayed;
        delete entry.actingNow;
        delete entry.actedRound;
        delete entry.initrolled;
        delete entry.inititem;
        delete entry.reacted;
      }
      plays().reset?.();
      // Bookkeeping: whoever shot is told what ammunition can be picked up.
      table().bookkeeping?.fightOver();
      // Fate: the conflict is over: everyone's stress clears (consequences stay), the out come back.
      if (plays().endConflict) return plays().endConflict().then(() => changed());
      changed();
    },
    // Fate: a hit absorbed as its player chooses (choice: { plan, box, consequences, names } or { out: true }).
    absorb(id, choice, seat) {
      return action("absorb")(String(id ?? ""), choice ?? {}, seat);
    },
    // Fate: conceding before being taken out (a fate point, and one a consequence taken).
    concede(id, seat) {
      return action("concede")(String(id ?? ""), seat);
    },
    // Morale, by the campaign's game. AD&D 2E: one creature's 2d10 at or under its rating. Basic Fantasy: one creature's 2d6 at or
    // under its score (bonus: the GM's adjustment). Cairn: the side's WIL saves
    // now (id: that creature alone; faction: everyone of it still standing).
    async morale(idOrFaction, bonus, seat) {
      return action("morale")(String(idOrFaction), Number(bonus) || 0, seat);
    },
    // Cairn: several attackers at one foe, the highest die kept.
    attackTogether(ids, targetId, seat, from) {
      return action("attackTogether")((Array.isArray(ids) ? ids : []).map(String).slice(0, 20), String(targetId ?? ""), seat, from);
    },
    addEffect(id, input, seat) {
      mustGM(seat);
      const entry = find(id);
      const active = state.entries.find((item) => item.id === state.active);
      const defaultInit = active ? active.initresult : entry.initresult;
      const explicitInit = input?.init !== undefined && input?.init !== "" && Number.isFinite(Number(input.init)) ? Number(input.init) : defaultInit;
      const asked = cleanEffect({ ...inRounds(input, rulesetActions()?.roundSeconds ?? 6), init: explicitInit });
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
    updateEffect(id, effectId, patch, seat) {
      mustGM(seat);
      const entry = find(id);
      const idx = entry.effects.findIndex((effect) => effect.id === effectId);
      if (idx < 0) throw new Error("Effect not found.");
      const current = entry.effects[idx];
      const merged = { ...current, ...(patch && typeof patch === "object" ? patch : {}), id: current.id };
      if (patch?.label !== undefined && !String(patch.label).trim()) merged.label = current.label;
      if (patch?.targets !== undefined && (!Array.isArray(patch.targets) || !patch.targets.length)) delete merged.targets;
      if (patch?.tickAt === "start") delete merged.tickAt;
      if (patch?.anchor === "source") delete merged.anchor;
      if (patch?.apply === "") delete merged.apply;
      if (patch?.ends === "") delete merged.ends;
      if (patch?.inactive === false) delete merged.inactive;
      if (patch?.skip === false) delete merged.skip;
      if (patch?.paused === false) delete merged.paused;
      const updated = cleanEffect(merged);
      if (!updated) throw new Error("Invalid effect update.");
      entry.effects[idx] = updated;
      changed();
      return updated;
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
        if (!plays().attackVsAC) throw new Error("A dropped attack is compared with AC in the games that roll d20 + bonus against it: here, attack from the tracker or the sheet.");
        const total = Math.round(num(roll.total, 0));
        const die = Math.round(num(roll.natural, 0));
        const ac = effectiveAc(target);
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
      const entry = find(id);
      if (seat.role !== "dm" && owner(entry) !== seat.name) throw new Error("Only the GM can adjust other creatures' health.");
      const { options: opts } = await options();
      const value = Math.round(num(amount, 0));
      if (value <= 0) throw new Error("How much damage?");
      // As any damage (5E's massive damage house rule reads it too).
      await woundsLanded(entry, value, "[DAMAGE]", opts);
    },
    async heal(id, amount, seat) {
      const entry = find(id);
      if (seat.role !== "dm" && owner(entry) !== seat.name) throw new Error("Only the GM can adjust other creatures' health.");
      const { options: opts } = await options();
      if (plays().clearStress) return plays().clearStress(entry);
      let value = Math.round(num(amount, 0));
      if (value <= 0) throw new Error("How much healing?");
      const { hp, wounds } = vitals(entry);
      const current = hp - wounds;
      if (plays().heal) return plays().heal(entry, value, opts);
      const { dead, dying } = plays().thresholds ? thresholdsFor(entry) : thresholds(opts);
      if (current <= dead) {
        table().say("Healing cannot restore a dead creature. Explicit revival is required.", "Combat", true);
        return;
      }
      if (plays().capHealing) value = plays().capHealing(value, current, opts);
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
    // Resolve the weapon and check reach and ammunition before applying the game's attack.

    async attack(who, weaponKey, seat, from, attackOptions = {}) {
      const { engine, game, options: opts } = await options();
      const plan = this.weapon(who, weaponKey, engine, game, opts, seat);
      const source = plan.entry;
      checkMeleeReach(plan, source);
      const rules = plays();
      if (!rules.ownAmmo?.()) {
        const shot = await table().bookkeeping?.fire(plan, weaponKey, attackOptions);
        if (shot && !shot.ok) return [{ refused: shot.reason }];
      }
      const rolledOn = [source, ...(source?.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id))];
      return action("attack")(plan, from, attackOptions, rolledOn, opts);
    },

    async damageRoll(who, weaponKey, seat, from) {
      const { engine, game, options: opts } = await options();
      cachedThresholds = thresholds(opts);
      const plan = this.weapon(who, weaponKey, engine, game, opts, seat);
      if (plays().damageError) throw new Error(plays().damageError);
      if (!plan.damage) throw new Error(`${plan.name} has no damage.`);
      checkMeleeReach(plan, plan.entry);
      return action("damage")(plan, from, opts);
    },
    // What a creature attacks with, and its numbers.
    weapon(who, weaponKey, engine, game, opts, seat) {
      // A character's tracker row is its character: its sheet's weapons (an NPC's row reads its block's attacks).
      if (who?.entryId && !who.recordId) {
        const row = state.entries.find((entry) => entry.id === who.entryId);
        const linked = row?.recordId ? table().records.get(row.recordId) : null;
        if (linked?.type === "character") who = { recordId: linked.id };
      }
      return action("weapon")(who, weaponKey, seat, engine, game, opts);
    },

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
      return action("save")(find(entryId), stat, cl, from, castName, advantage);
    },

    async cast(who, powerKey, actionKey, seat, from, castOpts = {}) {
      if (plays().cast) return plays().cast(who, powerKey, seat, from, castOpts);
      // Book spells and sheet actions can coexist in the same game.
      {
        await actionsReady;
        const casterRecord = typeof who === "object" && who?.entryId ? record(find(who.entryId)) : table().records.get(typeof who === "object" ? who.recordId : who);
        const reads = plays().readsSpellText?.(rulesetActions());
        if (reads && !casterRecord?.data?.powers?.[powerKey]) return castText(who, powerKey, seat, from, castOpts);
      }
      const { options: opts } = await options();
      cachedThresholds = thresholds(opts);
      return castPower(who, powerKey, actionKey, seat, from, castOpts, opts);

    },
    // The GM's critical and fumble choices, with active Crits & Fumbles module detection.
    async krits(changes, seat) {
      if (changes && Object.keys(changes).length) {
        mustGM(seat);
        const nextSettings = { ...krits.cleanSettings(state.krits) };
        const nextExtra = { ...krits.cleanExtra(state.kritsExtra) };
        const presetKey = typeof changes.preset === "string" && krits.PRESETS?.[changes.preset] ? changes.preset : "";
        if (presetKey) {
          Object.assign(nextSettings, krits.PRESETS[presetKey].settings);
          Object.assign(nextExtra, krits.PRESETS[presetKey].extra);
        }
        let manualTweak = false;
        for (const [k, v] of Object.entries(changes)) {
          if (k === "preset") continue;
          if (k in krits.OPTIONS) {
            nextSettings[k] = v;
            if (["crit", "fumble", "auto", "death"].includes(k)) manualTweak = true;
          } else if (k in krits.EXTRA_OPTIONS) {
            nextExtra[k] = v;
            if (["multiFumble", "friendlyFire", "breakage", "magicBreakage", "injuries"].includes(k)) manualTweak = true;
          }
        }
        if (manualTweak && !presetKey) nextExtra.preset = "custom";
        state.krits = krits.cleanSettings(nextSettings);
        state.kritsExtra = krits.cleanExtra(nextExtra);
        changed();
      }
      const rs = String(table().ruleset?.() ?? "");
      const bookTables = table().bookTables?.() ?? [];
      const rulesetSource = plays().kritSource?.(bookTables, rs) ?? null;
      let source = rulesetSource;
      if (!source) {
        const genericMatched = bookTables.filter((r) => {
          const n = String(r?.name ?? r?.data?.name ?? "").trim().toLowerCase();
          return r?.data?.tablerows && /^(critical hit|fumble)(\s*-\s*.+)?$/i.test(n);
        });
        const hasCrit = genericMatched.some((r) => /^critical hit/i.test(String(r?.name ?? r?.data?.name ?? "").trim()));
        const hasFumble = genericMatched.some((r) => /^fumble/i.test(String(r?.name ?? r?.data?.name ?? "").trim()));
        const isCnc = !rs || /^castles\s*&\s*crusades$/i.test(rs);
        if (hasCrit || hasFumble) {
          const books = [...new Set(genericMatched.map((r) => String(r?.source ?? "").trim()).filter(Boolean))];
          source = {
            kind: "module",
            ruleset: rs,
            book: books[0] || "Active Crits & Fumbles module",
            books,
            tableCount: genericMatched.length,
            tables: genericMatched.map((r) => String(r?.name ?? r?.data?.name ?? "")).filter(Boolean),
            hasCrit,
            hasFumble,
            ...(isCnc && (!hasCrit || !hasFumble) ? { ckgFallback: !hasCrit ? "crit" : "fumble" } : {}),
          };
        } else if (isCnc) {
          const books = [...new Set(bookTables.map((r) => String(r?.source ?? "").trim()).filter(Boolean))];
          const ckg = books.find((b) => /castle keeper/i.test(b)) || "";
          source = {
            kind: "ckg",
            ruleset: rs || "Castles & Crusades",
            book: ckg || "Castle Keeper's Guide (Chapter 17)",
            books: ckg ? [ckg] : [],
            tableCount: Object.keys(krits.TABLES).length,
            tables: Object.values(krits.TABLES).map((t) => t.name),
            hasCrit: true,
            hasFumble: true,
          };
        } else {
          source = { kind: "none", ruleset: rs, book: "", books: [], tableCount: 0, tables: [], hasCrit: false, hasFumble: false };
        }
      }
      return {
        settings: krits.cleanSettings(state.krits),
        extra: krits.cleanExtra(state.kritsExtra),
        options: krits.OPTIONS,
        extraOptions: krits.EXTRA_OPTIONS,
        presets: krits.PRESETS,
        tables: Object.fromEntries(Object.entries(krits.TABLES).map(([key, chart]) => [key, chart.name])),
        source,
      };
    },
    kritDecide,
    // /krakenkrits crit|fumble: a result for one tracker entry against another.
    async kritTest(kind, sourceId, targetId, seat, forced) {
      mustGM(seat);
      const { options: opts } = await options();
      cachedThresholds = thresholds(opts);
      // 2E: the GM's Krits & Fumbles book's tables (forced: { entryRoll, kind, roll }).
      if (plays().critical) return plays().critical(kind === "fumble" ? "fumble" : "crit", find(sourceId), targetId ? find(targetId) : null, { name: forced?.weapon ?? "", type: forced?.ranged ? "ranged" : "melee" }, forced ?? {});
      return resolveKrit(kind === "fumble" ? "fumble" : "crit", find(sourceId), targetId ? find(targetId) : null, false, opts, forced, { weapon: forced?.weapon ?? "", attackType: forced?.ranged ? "ranged" : "melee" });
    },
    round: () => state.round,
    active: () => state.active,
    vitals: (entry) => vitals(entry),
    persisted: () => JSON.parse(JSON.stringify(state)),
    // Game time passes outside the turn order (the calendar moved on): every
    // creature's effects count it down in rounds of this game's length,
    // preserving sub-round second remainders across advances and restarts.
    passTime(minutes) {
      const step = time.elapsed(state, minutes, rulesetActions());
      state.elapsedSeconds = step.elapsedSeconds;
      state.elapsedRound = step.elapsedRound;
      if (step.rounds <= 0) {
        if (step.elapsedSeconds > 0) changed();
        return 0;
      }
      for (const entry of state.entries) entry.effects = tickEffects(entry.effects, step.rounds, tickOptions(entry));
      changed();
      return step.rounds;
    },
    auraStep(token, range) {
      if (typeof range === "function") effectScope.moved(token, state.entries, range);
    },
    scopedEntry(entry, against = null, range = null) {
      return effectScope.scope(entry, against, state.entries, range);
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
    roundSeconds: () => time.roundLength(rulesetActions()),
  };
  // Table-scoped operations available to trusted host rulesets.
  const services = {
    actionsReady,
    get spellParse() { return spellParse; },
    get effectsLib() { return effectsLib; },
    FACTIONS, FROZEN, SHORT_TYPE, STATS, applyKrit, applyWounds, bleeds, canFumbleSwing, changed, cleanEffect,
    cleanEntry, deathSaves, downStatus, drawCard, dropHeld, dropMissed, effectAppliesTo, effectBonus, effectiveAc,
    effectDice, find, frozen, gmSecret, hasCondition, hasWornGear, healBy, health, hostile, krits, landOn, landMany,
    livePartsOf, markUsed, mustGM, natural, newCard, num, options, owner, pickTargets, postResult,
    publish, putEffect, queueKritApproval, record, reshuffleDeck, resolveKrit, resolveModuleKrit, resultsShown, rollD20, rulesetActions, sayTurning,
    setDeathSaves, shipDistance, signedNum, spellResistance, spendApplied, spending, state, table,
    targetsOf, thresholds, vitals, withoutImmune,
  };
  const castPower = require("./combat/powers.cjs").create(services, api);
  return api;
}

module.exports = { createCombat, cleanEffect, inRounds };
