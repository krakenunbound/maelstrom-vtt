// The D&D 5E character wizard's rules, after Fantasy Grounds' 5E wizard
// (charwizard/: manager_charwizard*.lua, CharBuildManager's text parsing).
// Plain functions (no DOM, no Node): the 5E wizard (src/characters/Wizard5e.tsx)
// asks them what a species, class and background offer and what is still to
// choose; the host's buildFromSpec (rules.mjs) uses them to build the same
// character from a spec. A record is "2024" when its data.version says so
// (FG reads the record, not the campaign option); otherwise it is read the
// Legacy (2014) way. Kraken's Descending Darkness books are read the same way,
// with their own coin (gold crowns).
import { SKILLS, STATS, skillKey } from "./constants.mjs";

const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const rows = (value) => (value && typeof value === "object" ? Object.values(value).filter((row) => row && typeof row === "object") : []);
export const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const simplify = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const titled = (word) => String(word ?? "").replace(/\b\w/g, (letter) => letter.toUpperCase());

// The tabs, in FG's order (a level up shows only Class and Commit).
export const TABS = ["species", "class", "abilities", "background", "equipment", "commit"];
export const TAB_LABEL = { species: "Race", class: "Class", abilities: "Abilities", background: "Background", equipment: "Equipment", commit: "Commit" };

export const is2024 = (record) => String(record?.data?.version ?? "") === "2024";
// A class's subclasses, of its own edition: a book with both a 2014 and a 2024 Life Domain offers a 2014 Cleric the
// 2014 one (its Disciple of Life at level 1). Each name once.
export function subclassesOf(cls, list = []) {
  const name = String(cls?.name ?? cls ?? "").toLowerCase();
  const all = list.filter((record) => String(record.data?.class ?? "").toLowerCase() === name);
  const edition = typeof cls === "object" && cls ? all.filter((record) => is2024(record) === is2024(cls)) : all;
  // Legacy (2014) FG modules (such as DD5E SRD Data) store subclasses nested inside class.data.abilities
  // rather than as standalone class_specialization records; surface them alongside standalone subclasses.
  const nested =
    typeof cls === "object" && cls && !is2024(cls)
      ? rows(cls.data?.abilities)
          .filter((item) => String(item.name ?? "").trim())
          .map((item) => ({ name: String(item.name).trim(), data: { class: cls.name, text: item.text ?? "", level: item.level, features: {} } }))
      : [];
  const seen = new Set();
  return [...(edition.length ? edition : all), ...nested].filter((record) => !seen.has(String(record.name).toLowerCase()) && seen.add(String(record.name).toLowerCase()));
}

// FG's convertSingleNumberTextToNumber.
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
export const countWord = (text, fallback = 0) => (/^\d+$/.test(String(text ?? "")) ? Number(text) : WORDS[String(text ?? "").toLowerCase()] ?? fallback);

// FG's parseOptionsFromString: split on " and ", " or ", commas.
export function parseOptions(text) {
  return String(text ?? "")
    .split(/\s+and\s+/i)
    .flatMap((part) => part.split(/\s+or\s+/i))
    .flatMap((part) => part.split(","))
    .map((part) => part.replace(/^\s*(and|or)\s+/i, "").trim())
    .filter(Boolean);
}
// parseOptionsFromText: up to the first period.
const parseOptionsText = (text) => parseOptions(String(text ?? "").split(".")[0]);
export const parseAbilities = (text) => parseOptions(text).map((word) => word.toLowerCase()).filter((word) => STATS.includes(word));
export const parseSizes = (text) => ["Medium", "Small", "Large"].filter((size) => String(text ?? "").includes(size));
const skillNames = (list) => list.map(skillKey).filter((key) => SKILLS[key]);
const allSkills = () => Object.keys(SKILLS);

// CharBuildManager.parseSkillsField (2024 and 2014): { base, options, picks } as skill keys.
export function parseSkillsField(text, version2024) {
  const s = String(text ?? "").trim();
  const result = (base, options, picks) => ({ base: skillNames(base), options: picks > 0 && options.length === 0 ? allSkills() : skillNames(options), picks });
  if (!s) return result([], [], 0);
  if (version2024) {
    let match = /Choose any (\w+) skills?/i.exec(s);
    if (match) return result([], [], countWord(match[1]));
    match = /Choose (\w+):/i.exec(s);
    if (match) return result([], parseOptions(s.replace(/Choose (\w+):/i, "")), countWord(match[1]));
    return result(parseOptions(s), [], 0);
  }
  let match = /Choose any (\w+)/i.exec(s);
  if (match) return result([], [], countWord(match[1]));
  for (const pattern of [/Choose (\w+) skills? from/i, /Choose (\w+) from among/i, /Choose (\w+) from/i, /Choose (\w+):/i]) {
    match = pattern.exec(s);
    if (match) return result([], parseOptionsText(s.slice(match.index + match[0].length)), countWord(match[1]));
  }
  for (const pattern of [/ plus (\w+) from among/i, / plus (\w+) of your choice from among/i, / plus your choice of (\w+) from among/i]) {
    match = pattern.exec(s);
    if (match) return result(parseOptionsText(s.slice(0, match.index)), parseOptionsText(s.slice(match.index + match[0].length)), countWord(match[1]));
  }
  match = / and one Intelligence, Wisdom, or Charisma skill of your choice/i.exec(s);
  if (match) return result(parseOptionsText(s.slice(0, match.index)), allSkills().filter((key) => ["intelligence", "wisdom", "charisma"].includes(SKILLS[key][1])), 1);
  return result(parseOptionsText(s), [], 0);
}

// CharBuildManager.getSkillsFromText2024: a species trait's skills (Keen Senses, Skillful).
export function skillsFromTrait2024(text) {
  const s = plain(text);
  const result = (base, options, picks) => ({ base: skillNames(base), options: picks > 0 && options.length === 0 ? allSkills() : skillNames(options), picks });
  let match = /[Pp]roficiency in the ([\w\s]+), ([\w\s]+),? or ([\w\s]+) skill/.exec(s);
  if (match) return result([], [match[1], match[2], match[3]], 1);
  match = /[Pp]roficiency in the ([\w\s]+) and ([\w\s]+) skills/.exec(s);
  if (match) return result([match[1], match[2]], [], 0);
  match = /[Pp]roficiency in the ([\w\s]+) skill/.exec(s);
  if (match) return result([match[1]], [], 0);
  match = /[Pp]roficiency (?:in|with) (\w+) skills? of your choice/.exec(s);
  if (match) return result([], [], countWord(match[1]));
  match = /[Pp]roficiency in (\w+) of these skills of your choice: ([\w\s,]+)/.exec(s);
  if (match) return result([], parseOptions(match[2]), countWord(match[1]));
  return result([], [], 0);
}

// CharBuildManager.parseToolsField: tools by kind from the books' items.
export function parseToolsField(text, version2024, items = []) {
  const s = String(text ?? "").trim();
  if (!s || /^none$/i.test(s)) return { base: [], options: [], picks: 0 };
  const kind = (...subtypes) => [...new Set(items.filter((item) => subtypes.some((sub) => simplify(item.data?.subtype) === simplify(sub)) && !/magic/i.test(String(item.data?.properties ?? ""))).map((item) => item.name))].sort();
  if (version2024) {
    let match = /Choose (\w+) Musical Instruments?/i.exec(s);
    if (match) return { base: [], options: kind("Musical Instrument"), picks: countWord(match[1]) };
    match = /Choose (\w+) types? of Artisan's Tools or Musical Instruments?/i.exec(s);
    if (match) return { base: [], options: kind("Artisan's Tools", "Musical Instrument"), picks: countWord(match[1]) };
    if (/Choose one kind of Musical Instrument/i.test(s)) return { base: [], options: kind("Musical Instrument"), picks: 1 };
    if (/Choose one kind of Artisan's Tools/i.test(s)) return { base: [], options: kind("Artisan's Tools"), picks: 1 };
    if (/Choose one kind of Gaming Set/i.test(s)) return { base: [], options: kind("Gaming Set"), picks: 1 };
    return { base: [s], options: [], picks: 0 };
  }
  const base = [];
  const options = [];
  let picks = 0;
  for (const part of parseOptions(s.replace(/, likely something native to your homeland/i, ""))) {
    const lower = part.toLowerCase();
    if (!picks) picks = /^\d+/.test(lower) ? Number(/\d+/.exec(lower)[0]) : countWord(lower.split(" ")[0]);
    if (/musical/.test(lower)) options.push(...kind("Musical Instrument"));
    else if (/gaming/.test(lower)) options.push(...kind("Gaming Set"));
    else if (/artisan/.test(lower)) options.push(...kind("Artisan's Tools"));
    else base.push(part);
  }
  return { base, options, picks: options.length ? picks || 1 : 0 };
}

// CharBuildManager.parseLanguagesField (2014 only; a 2024 background has none).
export function parseLanguagesField(text, version2024) {
  const s = String(text ?? "").trim();
  if (version2024 || !s || /^none$/i.test(s)) return { base: [], options: [], picks: 0 };
  let match = /Choose any (\w+)/i.exec(s);
  if (match) return { base: [], options: [], picks: countWord(match[1]) };
  match = /Choose (\w+) of/i.exec(s);
  if (match) return { base: [], options: parseOptionsText(s.slice(match.index + match[0].length)), picks: countWord(match[1]) };
  match = /(\w+) of your choice/i.exec(s);
  if (match) return { base: [], options: [], picks: countWord(match[1].toLowerCase()) };
  return { base: parseOptionsText(s), options: [], picks: 0 };
}

// GameSystem.languagestandard: a 2024 species gives Common and two of these.
export const EXOTIC_LANGUAGES = ["Abyssal", "Celestial", "Deep Speech", "Infernal", "Primordial", "Sylvan", "Undercommon"];
export const STANDARD_LANGUAGES = ["Common Sign Language", "Draconic", "Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc"];

// A decision: what the wizard asks (FG's decision windows).
//   { id, type: skill|expertise|language|toolprof|feat|asioption|asi|size|subclass|asiorfeat, label, options, adj?, category? }
const decision = (id, type, label, options = [], extra = {}) => ({ id, type, label, options, ...extra });
const DECISION_LABEL = {
  skill: "Select Skill",
  expertise: "Select Expertise",
  language: "Select Language",
  toolprof: "Select Tool Proficiency",
  feat: "Select Feat",
  size: "Select Size",
  subclass: "Select Subclass",
  asiorfeat: "Select Option",
  asioption: "Select Ability Score Option",
  cantrip: "Select Cantrip",
};
const picksOf = (prefix, type, picks, options, extra = {}) => Array.from({ length: picks }, (_, index) => decision(`${prefix}:${type}:${index}`, type, DECISION_LABEL[type], options, extra));

// The species: its fields and traits, and the decisions they leave (manager_charwizard_species.lua).
export function speciesInfo(species, ancestry) {
  if (!species) return null;
  const version = is2024(species);
  const traits = [...rows(species.data?.traits).map((trait) => ({ ...trait, from: species.name })), ...rows(ancestry?.data?.traits).map((trait) => ({ ...trait, from: ancestry?.name }))];
  const out = { name: species.name, is2024: version, size: "Medium", sizeOptions: [], speed: Number(/\d+/.exec(String(species.data?.speed ?? ""))?.[0] ?? 30), darkvision: 0, languages: { base: [], options: [], picks: 0 }, skills: { base: [] }, weapons: [], armor: [], spells: [], traits, decisions: [], feats: [], increases: {} };
  if (version) {
    const sizes = parseSizes(species.data?.size);
    if (sizes.length > 1) {
      out.sizeOptions = sizes;
      out.decisions.push(decision("species:size", "size", DECISION_LABEL.size, sizes));
    } else out.size = sizes[0] ?? "Medium";
    out.languages = { base: ["Common"], options: STANDARD_LANGUAGES, picks: 2 };
    out.decisions.push(...picksOf("species", "language", 2, STANDARD_LANGUAGES));
  } else {
    const sizeTrait = traits.find((trait) => /^size$/i.test(String(trait.name)));
    const sizeText = plain(sizeTrait?.text ?? species.data?.size ?? "").toLowerCase();
    if (/choice/.test(sizeText)) {
      out.sizeOptions = ["Small", "Medium"];
      out.decisions.push(decision("species:size", "size", DECISION_LABEL.size, out.sizeOptions));
    } else out.size = titled(/your size is (\w+)/.exec(sizeText)?.[1] ?? /you are (\w+)/.exec(sizeText)?.[1] ?? (parseSizes(species.data?.size)[0] || "Medium"));
    // A Legacy species' Ability Score Increase trait ("Your Constitution score increases by 2"). With
    // none (and no kin adjustments, Descending Darkness's way): +2/+1 or three +1s (handleMissingSpeciesASI).
    const asi = traits.filter((trait) => /abilityscoreincrease/.test(simplify(trait.name)));
    // A species whose increases are already its ability adjustments (a race imported as text) is not counted twice.
    const adjusted = {};
    for (const trait of asi) {
      const into = trait.from === species.name && species.data?.abilityadjust ? adjusted : out.increases;
      for (const match of plain(trait.text).matchAll(/(\w+) score increases by (\d+)/gi)) {
        const stat = match[1].toLowerCase();
        if (STATS.includes(stat)) into[stat] = (into[stat] ?? 0) + Number(match[2]);
      }
    }
    // "Your ability scores each increase by 1" (Human); "two other ability scores of your choice increase by 1" (Half-Elf).
    for (const trait of asi) {
      const text = plain(trait.text);
      const each = /ability scores each increase by (\d+)/i.exec(text);
      if (each) for (const stat of STATS) out.increases[stat] = (out.increases[stat] ?? 0) + Number(each[1]);
      const other = /(\w+) (?:other|different) ability scores? of your choice increases? by (\d+)/i.exec(text);
      if (other) {
        const opts = STATS.filter((stat) => !out.increases[stat] && !adjusted[stat]).map(titled);
        out.decisions.push(...picksOf("species:abilityscoreincrease", "asi", countWord(other[1]), opts, { adj: Number(other[2]) }));
      }
    }
    // Its languages ("Common and Dwarvish", "one extra language of your choice") and the skills its traits give
    // (an Elf's Keen Senses, a Half-Elf's Skill Versatility).
    const languageTrait = traits.find((trait) => /^languages$/i.test(String(trait.name)));
    if (languageTrait) {
      const text = plain(languageTrait.text).split(/\.\s/)[0];
      const known = ["Common", ...STANDARD_LANGUAGES, ...EXOTIC_LANGUAGES];
      out.languages.base = known.filter((language) => new RegExp(`\\b${language}\\b`, "i").test(text));
    }
    // A language of the player's choice, in the Languages trait or one of its own (a High Elf's Extra Language).
    for (const trait of traits) {
      const extra = /(\w+) (?:extra|other|additional) languages? of your choice/i.exec(plain(trait.text));
      if (!extra) continue;
      const known = ["Common", ...STANDARD_LANGUAGES, ...EXOTIC_LANGUAGES];
      const picks = countWord(extra[1]) || 1;
      out.languages.picks += picks;
      out.languages.options = known.filter((language) => !out.languages.base.includes(language));
      out.decisions.push(...picksOf(`species:${simplify(trait.name)}`, "language", picks, out.languages.options));
    }
    // Weapons and armor a trait gives ("You have proficiency with the longsword, shortsword, shortbow, and longbow",
    // an Elf's Weapon Training; "with light and medium armor", a Mountain Dwarf's).
    for (const trait of traits) {
      const given = /you have proficiency with (?:the )?([^.]+)\./i.exec(plain(trait.text))?.[1];
      if (!given || /tools?|supplies|kit/i.test(given)) continue;
      if (/armor/i.test(given)) out.armor.push(given.replace(/\s+armor$/i, " armor").trim());
      else out.weapons.push(...given.split(/,\s*(?:and\s+|or\s+)?|\s+and\s+/).map((part) => part.replace(/^(?:the|a|an)\s+/i, "").trim()).filter(Boolean));
    }
    // A cantrip of the player's choice from a class's list (a High Elf's: "one cantrip of your choice from the wizard
    // spell list"): offered from that class's cantrips.
    for (const trait of traits) {
      const cantrip = /(\w+) cantrips? of your choice from the (\w+) spell list/i.exec(plain(trait.text));
      if (cantrip) out.decisions.push(...picksOf(`species:${simplify(trait.name)}`, "cantrip", countWord(cantrip[1]) || 1, [], { list: titled(cantrip[2]) }));
      // An innate cantrip granted directly ("You know the thaumaturgy cantrip", Tiefling Infernal Legacy;
      // "You know the minor illusion cantrip", Forest Gnome; "You know the dancing lights cantrip", Drow).
      const innate = /you know the ([a-z][a-z\s'-]{2,30}?) cantrip\b/i.exec(plain(trait.text));
      if (innate && !out.spells.some((s) => s.toLowerCase() === innate[1].trim().toLowerCase())) out.spells.push(titled(innate[1].trim()));
    }
    for (const trait of traits) {
      const text = plain(trait.text);
      if (!/proficiency (?:in|with)[^.]*skill/i.test(text)) continue;
      const found = skillsFromTrait2024(text);
      out.skills.base.push(...found.base);
      if (found.picks > 0) out.decisions.push(...picksOf(`species:${simplify(trait.name)}`, "skill", found.picks, found.options));
    }
    if (!asi.length && species.data?.abilityadjust === undefined && species.data?.classes === undefined) out.decisions.push(decision("species:asioption", "asioption", DECISION_LABEL.asioption, ["Option 1: One +2, One +1", "Option 2: Three +1's"]));
  }
  for (const trait of traits) {
    const key = simplify(trait.name);
    const text = plain(trait.text);
    // A Legacy species' speed is its Speed trait's ("Your base walking speed is 25 feet"); a lineage's may change it
    // (a Wood Elf's Fleet of Foot: "increases to 35 feet").
    const walking = /(?:base (?:walking |land )?speed|walking speed) (?:is|increases to) (\d+) feet/i.exec(text);
    if (walking && !species.data?.speed) out.speed = Number(walking[1]);
    if (/darkvision/.test(key)) {
      const range = Number(/(\d+)/.exec(text)?.[1] ?? 0);
      if (range) out.darkvision = Math.max(out.darkvision, range);
    } else if (version && ["keensenses", "primalknowledge", "bonusproficiencies", "skillful", "skillversatility", "changelinginstincts", "bestialinstincts", "specializeddesign"].includes(key)) {
      const found = skillsFromTrait2024(text);
      out.skills.base.push(...found.base);
      if (found.picks > 0) out.decisions.push(...picksOf(`species:${key}`, "skill", found.picks, found.options));
    } else if (version && key === "versatile") {
      out.decisions.push(decision("species:feat", "feat", DECISION_LABEL.feat, [], { category: "Origin" }));
    } else if (!version && key === "toolproficiency" && /of your choice/i.test(text)) {
      // A Legacy species' tool of the player's choice ("artisan's tools of your choice: smith's tools, brewer's supplies, or mason's tools").
      const options = parseOptions(text.replace(/^[\s\S]*?of your choice:?/i, "").replace(/\.\s*$/, "")).map((part) => part.replace(/^(and|or)\s+/i, "").trim().replace(/(^|\s)\w/g, (letter) => letter.toUpperCase())).filter(Boolean);
      if (options.length > 1) out.decisions.push(...picksOf(`species:${key}`, "toolprof", 1, options));
    } else if (!version && /feat/.test(key) && /feat of your choice/i.test(text)) {
      out.decisions.push(decision("species:feat", "feat", DECISION_LABEL.feat, []));
    }
  }
  return out;
}

// The species' ancestries (FG: race_subrace records naming the species; a 2014 book's nested subraces are made such
// records when the book is read, electron/importers/fgModule.cjs).
export const ancestriesOf = (species, list = []) => (species ? list.filter((item) => simplify(item.data?.race) === simplify(species.name)) : []);

// The background (manager_charwizard_background.lua): ability options (2024),
// skills, tools, languages (2014), feat, starting kit options or gold (2014).
export function backgroundInfo(background, items = []) {
  if (!background) return null;
  const version = is2024(background);
  const data = background.data ?? {};
  const out = { name: background.name, is2024: version, abilities: version ? parseAbilities(data.abilities) : [], decisions: [], skills: parseSkillsField(data.skill, version), tools: parseToolsField(data.tool, version, items), languages: parseLanguagesField(data.languages, version), feat: String(data.feat ?? "").trim(), kits: kitOptions(data.equipmentlist), gold: 0, features: rows(data.features).map((feature) => feature.name) };
  if (version && String(data.abilities ?? "").trim()) out.decisions.push(decision("background:asioption", "asioption", DECISION_LABEL.asioption, ["Option 1: One +2, One +1", "Option 2: Three +1's"]));
  if (out.skills.picks > 0) out.decisions.push(...picksOf("background", "skill", out.skills.picks, out.skills.options));
  if (out.tools.picks > 0) out.decisions.push(...picksOf("background", "toolprof", out.tools.picks, out.tools.options));
  if (out.languages.picks > 0) out.decisions.push(...picksOf("background", "language", out.languages.picks, out.languages.options.length ? out.languages.options : STANDARD_LANGUAGES));
  if (!out.feat && version) out.decisions.push(decision("background:feat", "feat", DECISION_LABEL.feat, [], { category: "Origin" }));
  // A Legacy background's coin from its equipment text ("a pouch containing 10 gp").
  if (!out.kits.length) out.gold = Number(/(\d+)\s*g[pc]\b/i.exec(String(data.equipment ?? ""))?.[1] ?? 0);
  return out;
}

// The ability score choices a 2024 background's option opens (processBackgroundDecisionASIOption).
// A Legacy species without its own increases asks the same (prefix "species").
export function backgroundAsiDecisions(option, abilities, prefix = "background") {
  const opts = abilities.length ? abilities.map(titled) : STATS.map(titled);
  if (/option 1/i.test(option)) return [decision(`${prefix}:asi:0`, "asi", "Increase Ability Score +2", opts, { adj: 2 }), decision(`${prefix}:asi:1`, "asi", "Increase Ability Score +1", opts, { adj: 1 })];
  if (/option 2/i.test(option)) {
    if (abilities.length === 3) return [];
    return [0, 1, 2].map((index) => decision(`${prefix}:asi:${index}`, "asi", "Increase Ability Score +1", opts, { adj: 1 }));
  }
  return [];
}
// Option 2 with exactly three abilities: each +1 without asking.
export const backgroundFixedIncreases = (option, abilities) => (/option 2/i.test(option) && abilities.length === 3 ? Object.fromEntries(abilities.map((stat) => [stat, 1])) : {});

// A starting kit's options (a class's startingequipmentlist, a background's
// equipmentlist): [{ letter, items [{ name, count, data }], wealth }].
export function kitOptions(list) {
  return rows(list).map((option, index) => ({
    letter: "ABC"[index] ?? String(index + 1),
    items: rows(option.items).map((item) => {
      const { count, ...data } = item;
      delete data.fgPath;
      return { name: String(item.name ?? ""), count: Math.max(1, num(count, 1)), data };
    }),
    wealth: num(option.wealth, 0),
  }));
}
// As FG lists a 2024 kit: "A: Chain Mail, Greatsword, 8 Javelin, 4 GP".
export const kitText = (option, coin = "GP") => [...option.items.map((item) => (item.count > 1 ? `${item.count} ${item.name}` : item.name)), ...(option.wealth ? [`${option.wealth} ${coin}`] : [])].join(", ");

// FG's charwizard_starting_equipment: a Legacy (2014) class's starting wealth roll.
export const STARTING_WEALTH_2014 = { "anti paladin": "5d4x10", artificer: "5d4x10", barbarian: "5d4x10", bard: "5d4x10", cleric: "5d4x10", druid: "2d4x10", fighter: "5d4x10", monk: "5d4", paladin: "5d4x10", ranger: "5d4x10", rogue: "4d4x10", sorcerer: "3d4x10", warlock: "4d4x10", wizard: "4d4x10" };
// "5d4x10" -> { dice "5d4", times 10 } (the host rolls the dice; the wizard multiplies).
export function wealthRoll(text) {
  const match = /^(\d+d\d+)(?:\s*[x*]\s*(\d+))?$/i.exec(String(text ?? "").trim());
  return match ? { dice: match[1], times: Number(match[2] ?? 1) } : null;
}

// The class at a level (manager_charwizard_class.lua): proficiencies, the
// features it has by then (its subclass's too) and the decisions they ask.
const FEAT_FEATURES_2024 = { epicboon: "Epic Boon", versatile: "Origin", fightingstyle: "Fighting Style", additionalfightingstyle: "Fighting Style" };
export function classInfo(cls, level = 1, subclass, items = []) {
  if (!cls) return null;
  const version = is2024(cls);
  const prof = cls.data?.proficiencies ?? {};
  const text = (node) => String(node?.text ?? "").trim();
  const skills = parseSkillsField(text(prof.skills), version);
  const toolsList = parseToolsField(text(prof.tools), version, items);
  const out = {
    name: cls.name,
    is2024: version,
    saves: parseAbilities(text(prof.savingthrows)),
    armor: text(prof.armor),
    weapons: text(prof.weapons),
    tools: text(prof.tools),
    toolsList,
    skills,
    features: [],
    decisions: [],
    kits: kitOptions(cls.data?.startingequipmentlist),
    wealthRoll: STARTING_WEALTH_2014[String(cls.name).toLowerCase()] ?? "",
  };
  if (skills.picks > 0) out.decisions.push(...picksOf("class:proficiencies", "skill", skills.picks, skills.options));
  if (toolsList.picks > 0) out.decisions.push(...picksOf("class:proficiencies", "toolprof", toolsList.picks, toolsList.options));
  const subName = subclass?.name ?? "";
  const all = [...rows(cls.data?.features).map((feature) => ({ ...feature, subclass: String(feature.specialization ?? "").trim() })), ...rows(subclass?.data?.features).map((feature) => ({ ...feature, subclass: subName }))];
  const seen = new Set();
  for (const feature of all.sort((a, b) => num(a.level) - num(b.level))) {
    if (num(feature.level) > level) continue;
    if (feature.subclass && simplify(feature.subclass) !== simplify(subName)) continue;
    const name = String(feature.name ?? "");
    const key = simplify(name);
    const id = `class:${key}:${num(feature.level)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.features.push({ id, name, level: num(feature.level), text: plain(feature.text), subclass: feature.subclass || "" });
    if (/subclass$/.test(key) || num(feature.specializationchoice) > 0) out.decisions.push(decision(`${id}:subclass`, "subclass", DECISION_LABEL.subclass, [], { feature: name }));
    else if (key === "abilityscoreimprovement") out.decisions.push(decision(`${id}:asiorfeat`, "asiorfeat", DECISION_LABEL.asiorfeat, ["Ability Score Increase", "Feat"], { feature: name }));
    else if (key === "expertise") out.decisions.push(...picksOf(`${id}`, "expertise", 2, [], { feature: name }));
    else if (version && FEAT_FEATURES_2024[key]) out.decisions.push(decision(`${id}:feat`, "feat", DECISION_LABEL.feat, [], { feature: name, category: FEAT_FEATURES_2024[key] }));
    // A feature's armour or weapon proficiency (a Life Domain's "Bonus Proficiency": heavy armor).
    const gained = /(?:gain|have) proficiency with ([^.]*(?:armor|weapons))/i.exec(plain(feature.text))?.[1] ?? "";
    for (const part of gained.split(/,\s*|\s+and\s+/)) {
      const what = part.trim().toLowerCase();
      if (/armor$/.test(what) && !out.armor.toLowerCase().includes(what)) out.armor = [out.armor, what].filter(Boolean).join(", ");
      else if (/weapons$/.test(what) && !out.weapons.toLowerCase().includes(what)) out.weapons = [out.weapons, what].filter(Boolean).join(", ");
    }
  }
  return out;
}
// What an Ability Score Improvement's choice opens (handleASIOrFeatDecision, handleClassASIOptionDecision).
export function asiOrFeatDecisions(id, choice, option) {
  if (choice === "Feat") return [decision(`${id}:feat`, "feat", DECISION_LABEL.feat, [])];
  if (choice !== "Ability Score Increase") return [];
  const out = [decision(`${id}:asioption`, "asioption", "Select Ability Score Option", ["Option 1: One +2", "Option 2: Two +1's"])];
  const opts = STATS.map(titled);
  if (/option 1/i.test(option ?? "")) out.push(decision(`${id}:asi:0`, "asi", "Increase Ability Score +2", opts, { adj: 2 }));
  else if (/option 2/i.test(option ?? "")) out.push(decision(`${id}:asi:0`, "asi", "Increase Ability Score +1", opts, { adj: 1 }), decision(`${id}:asi:1`, "asi", "Increase Ability Score +1", opts, { adj: 1 }));
  return out;
}

// Abilities (manager_charwizard_abilities.lua): the methods, the standard
// array, point buy's 27 points (8 to 15), 4d6 drop the lowest, and manual entry.
export const METHODS = ["Standard Array", "Point Buy", "Dice Roll", "Manual"];
export const POINT_BUY_MAX = 27;
const COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const pointCost = (score) => (num(score) >= 15 ? 9 : COST[num(score)] ?? 0);
export const pointsSpent = (scores) => STATS.reduce((sum, stat) => sum + pointCost(scores[stat]), 0);
export const GEN_ROLL = "4d6d1";
// Swap any two ability scores (drag-and-drop or click-to-swap).
export function swapScores(scores, from, to) {
  if (!from || !to || from === to) return scores;
  return { ...scores, [from]: scores[to], [to]: scores[from] };
}
// Swap with the next ability right or left (handleAbilitySwapRight / Left).
export function swapAbility(scores, stat, direction) {
  const index = STATS.indexOf(stat);
  const other = STATS[index + (direction === "right" ? 1 : -1)];
  if (!other) return scores;
  return { ...scores, [stat]: scores[other], [other]: scores[stat] };
}

// Spells a class knows at a level (SRD 5.2.1 class tables; FG shows them as the counts to aim for).
const CANTRIPS = {
  bard: [2, 4, 10],
  cleric: [3, 4, 10],
  druid: [2, 4, 10],
  sorcerer: [4, 4, 10],
  warlock: [2, 4, 10],
  wizard: [3, 4, 10],
};
const PREPARED = {
  full: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  half: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
  sorcerer: [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  wizard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25],
};
// Legacy (2014 SRD 5.1) Spells Known tables; Wizard uses Spellbook (6 + 2 per level after 1st),
// Cleric/Druid prepare WIS mod + level, and Paladin prepares CHA mod + floor(level/2) from level 2.
const KNOWN_2014 = {
  bard: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
  sorcerer: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
  warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  ranger: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
};
/**
 * @param {string} className
 * @param {number} level
 * @param {{ legacy?: boolean, abilityMod?: number | null }} [options]
 */
export function spellCounts(className, level, { legacy = false, abilityMod = null } = {}) {
  const key = String(className ?? "").toLowerCase();
  const at = Math.min(20, Math.max(1, Math.round(num(level, 1))));
  const hasMod = abilityMod !== null && abilityMod !== undefined && Number.isFinite(Number(abilityMod));
  const m = hasMod ? Number(abilityMod) : null;
  // Legacy (2014) half-casters (Paladin, Ranger) do not gain Spellcasting until 2nd level.
  if (legacy && ["paladin", "ranger"].includes(key) && at < 2) return { cantrips: 0, prepared: 0, kind: "prepared" };
  const cantrip = CANTRIPS[key];
  const cantrips = cantrip ? cantrip[0] + (at >= cantrip[1] ? 1 : 0) + (at >= cantrip[2] ? 1 : 0) : 0;
  if (legacy) {
    if (key === "wizard") return { cantrips, prepared: 6 + 2 * (at - 1), dailyPrepared: m !== null ? Math.max(1, m + at) : null, kind: "spellbook" };
    if (key === "cleric" || key === "druid") return { cantrips, prepared: m !== null ? Math.max(1, m + at) : PREPARED.full[at - 1], kind: "prepared" };
    if (key === "paladin") return { cantrips: 0, prepared: m !== null ? Math.max(1, m + Math.floor(at / 2)) : PREPARED.half[at - 1], kind: "prepared" };
    if (KNOWN_2014[key]) return { cantrips, prepared: KNOWN_2014[key][at - 1], kind: "known" };
  }
  const table = ["paladin", "ranger"].includes(key) ? PREPARED.half : PREPARED[key] ?? (["bard", "cleric", "druid"].includes(key) ? PREPARED.full : null);
  return { cantrips, prepared: table ? table[at - 1] : 0, kind: "prepared" };
}
// The class's spells (a spell's source names the classes that cast it), up to the highest slot it has.
// A spell's source lists its classes ("Bard, Cleric Nature Domain, Druid"): a subclass's own spells ("Cleric Nature
// Domain") count only for that subclass, not for every Cleric.
export function classSpells(spells, className, maxLevel, subclassName = "") {
  const mine = [simplify(className), ...(subclassName ? [simplify(`${className} ${subclassName}`), simplify(subclassName)] : [])];
  const listed = (source) =>
    String(source)
      .split(/[,;]/)
      .some((part) => mine.includes(simplify(part)));
  return spells.filter((spell) => num(spell.data?.level) <= maxLevel && (!spell.data?.source || listed(spell.data.source))).sort((a, b) => num(a.data?.level) - num(b.data?.level) || a.name.localeCompare(b.name));
}

// The coins of a game (FG's CurrencyManager): 5E's five, Descending Darkness's gold crowns.
export const currenciesOf = (profileId) => (profileId === "descending" ? ["GC"] : ["PP", "GP", "EP", "SP", "CP"]);
export const mainCurrency = (profileId) => (profileId === "descending" ? "GC" : "GP");
// updateTotalWealth: the main coin is custom + rolled, or custom + class + background wealth.
export function totalWealth({ custom = {}, rolled = 0, classGold = 0, backgroundGold = 0, profileId = "dnd5e" }) {
  const main = mainCurrency(profileId);
  return Object.fromEntries(currenciesOf(profileId).map((coin) => [coin, num(custom[coin], 0) + (coin === main ? (rolled > 0 ? rolled : classGold + backgroundGold) : 0)]));
}
// Items bought in the wizard are paid for (FG gives them free): the purse in copper, the price
// taken off, what is left as the same coins where they still fit and the rest as GP, SP and CP.
// null when the purse is too thin. Descending Darkness's crowns count as gold.
const WORTH = { PP: 1000, GP: 100, GC: 100, EP: 50, SP: 10, CP: 1 };
export function purseValue(totals) {
  return Object.entries(totals ?? {}).reduce((sum, [coin, amount]) => sum + (WORTH[coin.toUpperCase()] ?? 0) * Math.max(0, num(amount, 0)), 0);
}
export function payFrom(totals, cost, profileId = "dnd5e") {
  const value = purseValue(totals);
  const price = Math.max(0, Math.round(num(cost, 0)));
  if (price > value) return null;
  // Nothing bought: the purse as it was (its electrum and all).
  if (price === 0) return { ...totals };
  let left = value - price;
  const out = Object.fromEntries(currenciesOf(profileId).map((coin) => [coin, 0]));
  const gold = mainCurrency(profileId);
  // Platinum stays platinum while it is not needed; electrum is changed.
  if ("PP" in out) {
    out.PP = Math.min(Math.max(0, num(totals?.PP, 0)), Math.floor(left / 1000));
    left -= out.PP * 1000;
  }
  out[gold] = Math.floor(left / 100);
  left -= out[gold] * 100;
  if ("SP" in out) {
    out.SP = Math.floor(left / 10);
    left -= out.SP * 10;
  }
  // A game whose only coin is gold (Descending Darkness's crowns): what is left under a crown is the change the shop keeps.
  if ("CP" in out) out.CP = left;
  return out;
}
// What the items bought cost, in copper; an item without a price is free.
export function gearCost(gear, items) {
  let total = 0;
  for (const [name, count = 1] of gear ?? []) {
    const item = (items ?? []).find((entry) => String(entry.name).toLowerCase() === String(name).toLowerCase());
    const match = /([\d.,]+)\s*(pp|gp|gc|ep|sp|cp)\b/i.exec(String(item?.data?.cost ?? ""));
    if (match) total += Math.round(Number(match[1].replace(/,/g, "")) * WORTH[match[2].toUpperCase()]) * Math.max(1, num(count, 1));
  }
  return total;
}

// Extra items (equipment_sub_additems.lua): mundane equipment only — excludes treasure, magic items, and DMG price ranges.
export const addableItem = (item) => {
  const data = item?.data ?? {};
  const type = String(data.type ?? "").trim();
  if (/^(treasure|wondrous item|woundrous item|ring|rod|scroll|wand|potion|staff|vehicle component|siege equipment)$/i.test(type)) return false;
  if (/magic/i.test(String(data.properties ?? ""))) return false;
  if (/\b(uncommon|rare|very rare|legendary|artifact|varies)\b/i.test(String(data.rarity ?? ""))) return false;
  if (num(data.bonus) > 0) return false;
  if (/\d\s*[-–]\s*[\d,]+/.test(String(data.cost ?? ""))) return false;
  if (/magic items/i.test(String(item?.source ?? ""))) return false;
  return true;
};
export const itemKind = (item) => (/^weapon$/i.test(String(item?.data?.type ?? "")) ? "weapon" : /^armor$/i.test(String(item?.data?.type ?? "")) ? "armor" : "gear");

// Every decision now open: the follow-on ones after their parent (an Ability Score Improvement's choice, a
// background's or a Legacy race's +2/+1 or three +1s); page "class" never opens a race's or background's options.
// The wizard and a race, class or background dropped on a sheet (shared/dnd5e/apply.mjs) both ask through this.
/** @param {any[]} list @param {Record<string, string>} [choices] @param {{ page?: string, backgroundAbilities?: string[] }} [options] */
export function expandDecisions(list, choices = {}, { page = "", backgroundAbilities = [] } = {}) {
  return list.flatMap((item) => {
    if (item.type === "asiorfeat") return [item, ...asiOrFeatDecisions(item.id, choices[item.id], choices[`${item.id}:asioption`])];
    if (item.type === "asioption" && page !== "class") {
      const prefix = item.id.split(":")[0];
      return [item, ...backgroundAsiDecisions(choices[item.id] ?? "", prefix === "background" ? backgroundAbilities : [], prefix)];
    }
    return [item];
  });
}

// A decision's options as the wizard offers them (refreshOverallDecision): what another choice of its kind took is
// gone; a feat from its category, not one already had; a subclass of the class; a race's cantrip from a class's
// list; expertise in a skill the character has; a skill or language not already given.
//   ctx: { decisions, choices, feats, subclasses, classRecord, spells, knownSpells, fixedSkills, haveSkills,
//          knownLanguages, takenFeats }
export function decisionOptions(item, ctx = {}) {
  const { decisions = [], choices = {}, feats = [], subclasses = [], classRecord = null, spells = [], knownSpells = [], fixedSkills = [], haveSkills = [], knownLanguages = [], takenFeats = [] } = ctx;
  if (item.type === "feat") {
    const taken = new Set([...takenFeats, ...decisions.filter((other) => other.type === "feat" && other.id !== item.id).map((other) => choices[other.id])].filter(Boolean));
    return feats.filter((feat) => feat.name !== "Ability Score Improvement" && (!item.category || String(feat.data?.category ?? "").toLowerCase() === item.category.toLowerCase()) && !taken.has(feat.name)).map((feat) => feat.name);
  }
  if (item.type === "subclass") return subclassesOf(classRecord, subclasses).map((record) => record.name);
  if (item.type === "cantrip") {
    const taken = [...knownSpells, ...decisions.filter((other) => other.type === "cantrip" && other.id !== item.id).map((other) => choices[other.id])];
    return classSpells(spells, item.list ?? "", 0).filter((spell) => !taken.includes(spell.name)).map((spell) => spell.name);
  }
  const group = (id) => id.split(":").slice(0, -1).join(":");
  const others = decisions.filter((other) => other.type === item.type && other.id !== item.id && (item.type !== "asi" || group(other.id) === group(item.id))).map((other) => choices[other.id]);
  if (item.type === "expertise") return haveSkills.filter((key) => !others.map(skillKey).includes(key)).map((key) => SKILLS[key]?.[0] ?? key);
  if (item.type === "skill") return item.options.filter((key) => !fixedSkills.includes(key) && !others.map(skillKey).includes(key)).map((key) => SKILLS[key]?.[0] ?? key);
  const known = item.type === "language" ? knownLanguages : [];
  return item.options.filter((option) => !others.includes(option) && !known.includes(option));
}
