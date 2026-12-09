// Pure Pathfinder 1E (PFRPG) character creation & calculation helpers shared
// by the client Character Wizard (src/characters/WizardPfrpg.tsx) and the host
// custom pack-game builder (shared/packgame/custom.mjs). Zero Node/DOM deps.

export const PF1_ABILITIES = [
  { key: "str", label: "Strength", short: "STR" },
  { key: "dex", label: "Dexterity", short: "DEX" },
  { key: "con", label: "Constitution", short: "CON" },
  { key: "int", label: "Intelligence", short: "INT" },
  { key: "wis", label: "Wisdom", short: "WIS" },
  { key: "cha", label: "Charisma", short: "CHA" },
];

export const PF1_ALIGNMENTS = [
  "Lawful Good",
  "Neutral Good",
  "Chaotic Good",
  "Lawful Neutral",
  "True Neutral",
  "Chaotic Neutral",
  "Lawful Evil",
  "Neutral Evil",
  "Chaotic Evil",
];

// Official PF1e Point Buy cost table (scores 7..18)
export const PF1_POINT_BUY_COSTS = {
  7: -4,
  8: -2,
  9: -1,
  10: 0,
  11: 1,
  12: 2,
  13: 3,
  14: 5,
  15: 7,
  16: 10,
  17: 13,
  18: 17,
};

export const PF1_STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

// Official PF1e Character Wealth by Level (GP) for starting above Level 1
export const PF1_WEALTH_BY_LEVEL = {
  1: 150,
  2: 1000,
  3: 3000,
  4: 6000,
  5: 10500,
  6: 16000,
  7: 23500,
  8: 33000,
  9: 46000,
  10: 62000,
  11: 82000,
  12: 108000,
  13: 140000,
  14: 185000,
  15: 240000,
  16: 315000,
  17: 410000,
  18: 530000,
  19: 685000,
  20: 880000,
};

export const PF1_SKILLS = [
  { key: "acrobatics", name: "Acrobatics", stat: "dex" },
  { key: "appraise", name: "Appraise", stat: "int" },
  { key: "bluff", name: "Bluff", stat: "cha" },
  { key: "climb", name: "Climb", stat: "str" },
  { key: "craft", name: "Craft", stat: "int" },
  { key: "diplomacy", name: "Diplomacy", stat: "cha" },
  { key: "disabledevice", name: "Disable Device", stat: "dex" },
  { key: "disguise", name: "Disguise", stat: "cha" },
  { key: "escapeartist", name: "Escape Artist", stat: "dex" },
  { key: "fly", name: "Fly", stat: "dex" },
  { key: "handleanimal", name: "Handle Animal", stat: "cha" },
  { key: "heal", name: "Heal", stat: "wis" },
  { key: "intimidate", name: "Intimidate", stat: "cha" },
  { key: "karcana", name: "Knowledge (Arcana)", stat: "int" },
  { key: "kdungeoneering", name: "Knowledge (Dungeoneering)", stat: "int" },
  { key: "klocal", name: "Knowledge (Local)", stat: "int" },
  { key: "knature", name: "Knowledge (Nature)", stat: "int" },
  { key: "kplanes", name: "Knowledge (Planes)", stat: "int" },
  { key: "kreligion", name: "Knowledge (Religion)", stat: "int" },
  { key: "linguistics", name: "Linguistics", stat: "int" },
  { key: "perception", name: "Perception", stat: "wis" },
  { key: "perform", name: "Perform", stat: "cha" },
  { key: "profession", name: "Profession", stat: "wis" },
  { key: "ride", name: "Ride", stat: "dex" },
  { key: "sensemotive", name: "Sense Motive", stat: "wis" },
  { key: "sleightofhand", name: "Sleight of Hand", stat: "dex" },
  { key: "spellcraft", name: "Spellcraft", stat: "int" },
  { key: "stealth", name: "Stealth", stat: "dex" },
  { key: "survival", name: "Survival", stat: "wis" },
  { key: "swim", name: "Swim", stat: "str" },
  { key: "umd", name: "Use Magic Device", stat: "cha" },
];

const KNOWLEDGE_KEYS = ["karcana", "kdungeoneering", "klocal", "knature", "kplanes", "kreligion"];

const ABILITY_MAP = {
  strength: "str",
  str: "str",
  dexterity: "dex",
  dex: "dex",
  constitution: "con",
  con: "con",
  intelligence: "int",
  int: "int",
  wisdom: "wis",
  wis: "wis",
  charisma: "cha",
  cha: "cha",
};

export const abilityMod = (score) => Math.floor((Number(score || 10) - 10) / 2);

const stripHtml = (s) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function pointBuySpent(abilities = {}) {
  let sum = 0;
  for (const { key } of PF1_ABILITIES) {
    const sc = Math.max(7, Math.min(18, Math.round(Number(abilities[key] ?? 10))));
    sum += PF1_POINT_BUY_COSTS[sc] ?? 0;
  }
  return sum;
}

// Parse racial ability adjustments, size, speed, traits & bonus feat/skill from a PF1 race record.
export function parseRace(raceRecord) {
  const name = String(raceRecord?.name ?? "Human").trim();
  const lowName = name.toLowerCase();
  const data = raceRecord?.data ?? {};
  const traitsObj = data.racialtraits && typeof data.racialtraits === "object" ? data.racialtraits : {};
  const traitRows = Object.values(traitsObj)
    .filter((t) => t && typeof t === "object")
    .map((t) => ({ name: String(t.name ?? "").trim(), text: stripHtml(t.text ?? "") }))
    .filter((t) => t.name || t.text);

  const fullText = `${stripHtml(data.text ?? "")} ${traitRows.map((t) => `${t.name}: ${t.text}`).join(" ")}`;
  const mods = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  let flexibleBonus = 0;

  // Look specifically in ability-score trait text first, then full text
  const abilityTrait = traitRows.find((t) => /ability score|attribute adjustment/i.test(t.name) || /\+\d\s+(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma|to one ability)/i.test(t.text));
  const abilitySource = abilityTrait?.text || fullText;

  if (/\+2\s+to\s+(?:one|any\s+one)\s+ability\s+score|select\s+one\s+ability\s+score\s+to\s+receive\s+a\s+\+2/i.test(abilitySource)) {
    flexibleBonus = 2;
  } else {
    const regex = /([+-]\d+)\s*(?:to\s+)?(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma|Str|Dex|Con|Int|Wis|Cha)\b/gi;
    let m;
    while ((m = regex.exec(abilitySource)) !== null) {
      const k = ABILITY_MAP[m[2].toLowerCase()];
      if (k && mods[k] === 0) mods[k] = Number(m[1]);
    }
  }

  // Fallback for core races if FG record only had short text
  if (!flexibleBonus && Object.values(mods).every((v) => v === 0)) {
    if (/^(human|half-elf|half-orc)$/i.test(lowName)) flexibleBonus = 2;
    else if (lowName === "dwarf") Object.assign(mods, { con: 2, wis: 2, cha: -2 });
    else if (lowName === "elf") Object.assign(mods, { dex: 2, int: 2, con: -2 });
    else if (lowName === "gnome") Object.assign(mods, { con: 2, cha: 2, str: -2 });
    else if (lowName === "halfling") Object.assign(mods, { dex: 2, cha: 2, str: -2 });
  }

  let size = "Medium";
  let sizeMod = 0;
  if (/\bsmall\s+(?:creature|size)\b/i.test(fullText) || /^(gnome|halfling|goblin|kobold|ratfolk|grippli|wayang)$/i.test(lowName)) {
    size = "Small";
    sizeMod = 1;
  } else if (/\blarge\s+(?:creature|size)\b/i.test(fullText)) {
    size = "Large";
    sizeMod = -1;
  }

  let speed = "30 ft.";
  const spMatch = /\bbase\s+speed\s+of\s+(\d+)\s*feet/i.exec(fullText);
  if (spMatch) speed = `${spMatch[1]} ft.`;
  else if (size === "Small" || lowName === "dwarf") speed = "20 ft.";

  const bonusFeat = lowName === "human" || /\bbonus\s+feat\b.*\b1st\s+level\b/i.test(fullText);
  const bonusSkillPerLevel = lowName === "human" || /\bskilled\b.*\badditional\s+skill\s+rank\b/i.test(fullText);

  return {
    name,
    mods,
    flexibleBonus,
    size,
    sizeMod,
    speed,
    bonusFeat,
    bonusSkillPerLevel,
    summary: cleanSummary(data.summary),
    traits: traitRows.filter((t) => t.name && !/attribute adjustment|medium|small|normal speed|slow speed/i.test(t.name)),
  };
}

const cleanSummary = (raw) => {
  const s = stripHtml(raw ?? "").slice(0, 260);
  return s === "-" || s === "—" ? "" : s;
};

const NPC_CLASSES = new Set(["adept", "aristocrat", "commoner", "expert", "warrior"]);
const PRESTIGE_CLASSES = new Set([
  "arcane archer", "arcane trickster", "assassin", "dragon disciple", "duelist",
  "eldritch knight", "loremaster", "mystic theurge", "pathfinder chronicler", "shadowdancer",
  "battle herald", "holy vindicator", "horizon walker", "master chymist", "master spy",
  "nature warden", "rage prophet", "stalwart defender", "technomancer",
]);

/** Classify a PF1 class record as playable | archetype | prestige | npc | companion. @param {any} classRecord */
export function classifyPfrpgClass(classRecord) {
  const name = String(classRecord?.name ?? "").trim();
  const low = name.toLowerCase();
  const data = classRecord?.data ?? {};
  const explicit = String(data.classtype ?? "").toLowerCase();
  const src = String(classRecord?.source ?? data.fgPath ?? "").toLowerCase();
  const cat = String(data.fgCategory ?? "").toLowerCase();

  if (explicit === "npc" || NPC_CLASSES.has(low)) return "npc";
  if (explicit === "prestige" || PRESTIGE_CLASSES.has(low)) return "prestige";
  if (/^eidolons?\s*-/i.test(name)) return "companion";
  if (src.includes("bestiary") || cat === "b1") return "companion";
  if (/^class\.id-\d+@pathfinder core rules/i.test(String(data.fgPath ?? "")) && !String(data.startingwealth ?? "").trim()) return "companion";
  if (/\s-\s/.test(name)) return "archetype";
  return "playable";
}

// Parse class hit die, BAB, Fort/Ref/Will, skill ranks, class skills, features & spellcasting from a PF1 class record.
export function parseClass(classRecord) {
  const name = String(classRecord?.name ?? "Fighter").trim();
  const lowName = name.toLowerCase();
  const data = classRecord?.data ?? {};
  const hdMatch = /d(\d+)/i.exec(String(data.hitdie ?? "d8"));
  const hitDie = hdMatch ? Number(hdMatch[1]) : 8;
  const babRate = String(data.bab ?? "Medium").trim();
  const fortRate = String(data.fort ?? "Bad").trim();
  const refRate = String(data.ref ?? "Bad").trim();
  const willRate = String(data.will ?? "Bad").trim();
  const skillRanks = Math.max(2, Number(data.skillranks) || 2);
  const classType = classifyPfrpgClass(classRecord);
  const startingWealth = String(data.startingwealth ?? "").trim();

  // Parse class skills into our PF1_SKILLS keys
  const rawSkills = String(data.classskills ?? "").toLowerCase();
  const classSkills = new Set();
  if (/knowledge\s*\(all/i.test(rawSkills)) {
    for (const k of KNOWLEDGE_KEYS) classSkills.add(k);
  }
  for (const sk of PF1_SKILLS) {
    const plain = sk.name.toLowerCase();
    if (rawSkills.includes(plain)) classSkills.add(sk.key);
    else if (sk.key.startsWith("k")) {
      const sub = plain.replace(/^knowledge\s*\(([^)]+)\)$/, "$1");
      if (new RegExp(`knowledge[^.]*\\b${sub}\\b`, "i").test(rawSkills)) classSkills.add(sk.key);
    }
  }

  // Parse class features with unlock level (FG keys often end in _1, _2, ..., or have a level field)
  const featObj = data.classfeatures && typeof data.classfeatures === "object" ? data.classfeatures : {};
  const allFeatures = Object.entries(featObj)
    .filter(([, f]) => f && typeof f === "object")
    .map(([k, f]) => {
      const lvlMatch = /_(\d+)$/.exec(k);
      const lvl = Number(f.level) || (lvlMatch ? Number(lvlMatch[1]) : 1);
      return { name: String(f.name ?? k).trim(), level: lvl, text: stripHtml(f.text ?? "").slice(0, 240) };
    })
    .filter((f) => f.name)
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  // Spellcasting progression heuristic (9-level full, 6-level partial, 4-level martial, or non-caster)
  const fullCasters = new Set(["wizard", "sorcerer", "cleric", "druid", "oracle", "witch", "arcanist", "shaman", "psychic"]);
  const sixCasters = new Set(["bard", "alchemist", "inquisitor", "magus", "summoner", "summoner (unchained)", "hunter", "investigator", "skald", "warpriest", "mesmerist", "occultist", "spiritualist"]);
  const fourCasters = new Set(["paladin", "ranger", "bloodrager", "antipaladin", "medium"]);
  let casterTier = "none";
  if (fullCasters.has(lowName)) casterTier = "full";
  else if (sixCasters.has(lowName)) casterTier = "six";
  else if (fourCasters.has(lowName)) casterTier = "four";
  else if (allFeatures.some((f) => /\bspells?\b|\balchemy\b/i.test(f.name))) casterTier = "six";

  return {
    name,
    hitDie,
    babRate,
    fortRate,
    refRate,
    willRate,
    skillRanks,
    classSkills,
    classType,
    startingWealth,
    casterTier,
    summary: cleanSummary(data.summary),
    featuresUpTo: (level) => allFeatures.filter((f) => f.level <= level),
    maxSpellLevelAt: (level) => {
      const L = Math.max(1, Math.min(20, Math.round(Number(level) || 1)));
      if (casterTier === "full") {
        // Sorcerer/Oracle get next level at 4,6,8...; Wizard/Cleric/Druid at 3,5,7...
        const spontaneous = lowName === "sorcerer" || lowName === "oracle" || lowName === "arcanist";
        if (spontaneous) return L < 4 ? 1 : Math.min(9, Math.floor(L / 2));
        return Math.min(9, Math.ceil(L / 2));
      }
      if (casterTier === "six") return Math.min(6, Math.max(1, Math.floor((L + 2) / 3)));
      if (casterTier === "four") return L < 4 ? 0 : Math.min(4, Math.floor((L - 1) / 3));
      return 0;
    },
  };
}

export function babFor(rate, level) {
  const L = Math.max(1, Math.min(20, Math.round(Number(level) || 1)));
  if (/fast|full/i.test(rate)) return L;
  if (/slow|poor/i.test(rate)) return Math.floor(L / 2);
  return Math.floor((L * 3) / 4);
}

export function saveBaseFor(rate, level) {
  const L = Math.max(1, Math.min(20, Math.round(Number(level) || 1)));
  return /good|high/i.test(rate) ? 2 + Math.floor(L / 2) : Math.floor(L / 3);
}

export function featSlotsFor(level, raceInfo, classInfo) {
  const L = Math.max(1, Math.min(20, Math.round(Number(level) || 1)));
  let total = 1 + Math.floor((L - 1) / 2); // 1, 3, 5, 7, 9, 11, 13, 15, 17, 19
  if (raceInfo?.bonusFeat) total += 1;
  if (/^fighter$/i.test(classInfo?.name ?? "")) {
    total += 1 + Math.floor(L / 2); // Fighter bonus combat feats at 1, 2, 4, 6, ...
  }
  return total;
}

export function parseCostGp(costStr) {
  const s = String(costStr ?? "").replace(/,/g, "").trim();
  const m = /(\d+(?:\.\d+)?)\s*(pp|gp|sp|cp)\b/i.exec(s);
  if (!m) return null;
  const val = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === "pp") return val * 10;
  if (unit === "gp") return val;
  if (unit === "sp") return val / 10;
  if (unit === "cp") return val / 100;
  return null;
}

export function parseStartingWealthAverage(wealthStr) {
  const s = String(wealthStr ?? "").replace(/\s+/g, "");
  const m = /(\d+)d(\d+)(?:x|\*)(\d+)/i.exec(s);
  if (!m) return 150;
  return Math.round(Number(m[1]) * ((Number(m[2]) + 1) / 2) * Number(m[3]));
}

/**
 * @param {any} [spec]
 * @param {any} [raceRec]
 * @param {any} [classRec]
 */
export function computePfrpgBuild(spec = {}, raceRec = null, classRec = null) {
  const level = Math.max(1, Math.min(20, Math.round(Number(spec.level) || 1)));
  const race = parseRace(raceRec ?? { name: spec.race || "Human" });
  const cls = parseClass(classRec ?? { name: spec.className || "Fighter" });
  const base = spec.abilities ?? {};
  const increases = spec.levelIncreases ?? {};
  const flexKey = race.flexibleBonus ? String(spec.racialBonusAbility || "str").toLowerCase() : "";

  /** @type {Record<string, { score: number, bonus: number }>} */
  const finalAbilities = {};
  for (const { key } of PF1_ABILITIES) {
    const raw = typeof base[key] === "object" ? Number(base[key]?.score ?? 10) : Number(base[key] ?? 10);
    const inc = Number(increases[key] ?? 0) || 0;
    const score = Math.max(3, Math.round(raw + (race.mods[key] || 0) + (key === flexKey ? race.flexibleBonus : 0) + inc));
    finalAbilities[key] = { score, bonus: abilityMod(score) };
  }

  const conMod = finalAbilities.con.bonus;
  const intMod = finalAbilities.int.bonus;
  const strMod = finalAbilities.str.bonus;
  const dexMod = finalAbilities.dex.bonus;
  const wisMod = finalAbilities.wis.bonus;

  // HP: Level 1 full Hit Die + Levels 2..L average (floor(HD/2) + 1) + Con mod per level + optional favored class HP
  const avgPerLevel = Math.floor(cls.hitDie / 2) + 1;
  const favoredHp = spec.favoredBonus === "skill" ? 0 : level;
  const favoredSkill = spec.favoredBonus === "skill" ? level : 0;
  const lv1Hp = Math.max(1, cls.hitDie + conMod);
  const laterHp = level > 1 ? (level - 1) * Math.max(1, avgPerLevel + conMod) : 0;
  const hpTotal = Math.max(level, lv1Hp + laterHp + favoredHp);

  const bab = babFor(cls.babRate, level);
  const fortBase = saveBaseFor(cls.fortRate, level);
  const refBase = saveBaseFor(cls.refRate, level);
  const willBase = saveBaseFor(cls.willRate, level);
  const cmb = bab + strMod - race.sizeMod;
  const cmd = 10 + bab + strMod + dexMod - race.sizeMod;

  const skillRanksPerLevel = Math.max(1, cls.skillRanks + intMod) + (race.bonusSkillPerLevel ? 1 : 0);
  const totalSkillBudget = skillRanksPerLevel * level + favoredSkill;
  const totalFeats = featSlotsFor(level, race, cls);
  const maxSpellLevel = cls.maxSpellLevelAt(level);
  const defaultGold = level > 1 ? PF1_WEALTH_BY_LEVEL[level] ?? 1000 : parseStartingWealthAverage(cls.startingWealth);

  return {
    level,
    race,
    cls,
    finalAbilities,
    hpTotal,
    bab,
    saves: {
      fort: { name: "Fortitude", stat: "con", base: fortBase, misc: 0, total: fortBase + conMod },
      ref: { name: "Reflex", stat: "dex", base: refBase, misc: 0, total: refBase + dexMod },
      will: { name: "Will", stat: "wis", base: willBase, misc: 0, total: willBase + wisMod },
    },
    cmb,
    cmd,
    totalSkillBudget,
    totalFeats,
    maxSpellLevel,
    defaultGold,
  };
}

export function spellMatchesClass(spellRecord, className, maxSpellLevel) {
  if (!className || maxSpellLevel <= 0) return null;
  const raw = String(spellRecord?.data?.level ?? "");
  if (!raw) return null;
  const normCls = className.toLowerCase().replace(/\s*\(unchained\)\s*/i, "").trim();
  for (const part of raw.split(",")) {
    const m = /([a-z/ \-]+?)\s+(\d+)\b/i.exec(part.trim());
    if (!m) continue;
    const names = m[1].toLowerCase().split("/").map((x) => x.trim());
    const lvl = Number(m[2]);
    if (lvl <= maxSpellLevel && names.some((n) => n === normCls || n.startsWith(normCls))) {
      return lvl;
    }
  }
  return null;
}
