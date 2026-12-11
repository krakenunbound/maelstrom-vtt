// A Race, Background or Class record dropped on a 5E character sheet, applied with the choices the character wizard
// asks (FG's CharSpeciesManager / CharBackgroundManager / CharClassManager drop: a race's name, traits, size, speed and
// senses; its ancestry asked when it has more than one; what the record gives added, never what an old one gave taken
// away). The questions and their options are the wizard's own (shared/dnd5e/wizard.mjs speciesInfo, backgroundInfo,
// classInfo, expandDecisions, decisionOptions); the items go in as the wizard's commit puts them (rules.mjs
// inventoryAdder), so a race, background and class applied to a character of bare scores give what the wizard builds.
// Plain functions: the sheet's dialog (src/characters/ApplyDialog.tsx) asks applyPlan, the host (electron/dnd5e.cjs
// apply5e) checks the choices again and applies them with applyChoices.
//   choices: { [decision id]: value } as the wizard keeps them, and "ancestry" (a race's), "kit" (a kit's letter, or
//   "equipment" / "wealth" for a Legacy class), "kitpick:<key>" (a Legacy kit's picks, kits2014.mjs legacyKitItems).
import { STATS, SKILLS, skillKey, mod, hitDie, classSaves, martialClass, abilityAdjustments, toughnessOf, inventoryAdder, derive, profileFor } from "./rules.mjs";
import { speciesInfo, backgroundInfo, classInfo, ancestriesOf, subclassesOf, is2024, expandDecisions, decisionOptions, backgroundFixedIncreases, mainCurrency, kitText, wealthRoll } from "./wizard.mjs";
import { legacyKit, backgroundKit2014, legacyKitItems } from "./kits2014.mjs";

const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const find = (list, name) => (list ?? []).find((record) => same(record.name, name)) ?? null;
const list = (value) => (Array.isArray(value) ? value.map(String) : []);
const classRows = (data) => Object.entries(data?.packages ?? {}).filter(([, pkg]) => pkg && String(pkg.packagetype).toLowerCase() === "class");
const proficient = (data) => Object.entries(data?.skills ?? {}).filter(([, row]) => num(row?.prof) > 0).map(([key]) => key);

/** The kind a record is applied as: race (a race or a subrace), background or class; null for anything else. */
export const applyKind = (type) => (type === "race" || type === "race_subrace" ? "race" : type === "background" ? "background" : type === "class" ? "class" : null);

// The race and its ancestry: a subrace dropped brings its race; a race with one ancestry takes it (FG's), with more asks.
function raceParts(source, lib, choices) {
  if (source.type === "race_subrace") return { species: find(lib.species, source.data?.race), ancestry: source, ancestries: [] };
  const ancestries = ancestriesOf(source, lib.ancestries ?? []);
  const ancestry = ancestries.length === 1 ? ancestries[0] : find(ancestries, choices.ancestry);
  return { species: source, ancestry, ancestries: ancestries.length > 1 ? ancestries : [] };
}
// The fixed increases of the character's Legacy race (and subrace) that a 2024 background takes the place of: none
// when the background now there is a 2024 one already (they were never added), or the background applied is Legacy.
function legacyRaceIncreases(data, lib, bg) {
  if (!bg?.is2024 || is2024(find(lib.backgrounds, data.background))) return {};
  const species = find(lib.species, data.species || data.race);
  if (!species || is2024(species)) return {};
  const ancestry = data.ancestry ? find(ancestriesOf(species, lib.ancestries ?? []), data.ancestry) : null;
  return Object.fromEntries(Object.entries(speciesInfo(species, ancestry).increases).filter(([, n]) => n));
}
const legacyKitPicks = (choices) => Object.fromEntries(Object.entries(choices).filter(([key]) => key.startsWith("kitpick:")).map(([key, value]) => [key.slice(8), value]));

/**
 * What applying `source` to the character asks: { kind, name, decisions [{ id, type, label, options, ... }], kits,
 * legacyKit, wealthRoll, replaces, multiclass, refused, notes }. choices: those made so far (they open follow-on
 * decisions: a subrace's traits, an option's +2 and +1, a subclass's features).
 */
export function applyPlan(data, source, lib, choices = {}) {
  const kind = applyKind(source?.type);
  const plan = { kind, name: String(source?.name ?? ""), decisions: [], kits: [], legacyKit: null, wealthRoll: "", replaces: "", multiclass: false, refused: "", notes: [] };
  if (!kind) return { ...plan, refused: "A 5E sheet takes a race, background or class (and items, feats and spells)." };
  const have = proficient(data);
  const ctx = { feats: lib.feats ?? [], subclasses: lib.subclasses ?? [], spells: lib.spells ?? [], knownSpells: list(data.spells), takenFeats: list(data.feats), knownLanguages: list(data.languages) };
  if (kind === "race") {
    const { species, ancestry, ancestries } = raceParts(source, lib, choices);
    if (!species) return { ...plan, refused: `No race ${source.data?.race ?? ""} for ${source.name} in this campaign's books.` };
    plan.name = ancestry ? `${species.name} (${ancestry.name})` : species.name;
    const was = String(data.species || data.race || "");
    if (was && !same(was, species.name)) plan.replaces = was;
    if (ancestries.length) plan.decisions.push({ id: "ancestry", type: "ancestry", label: "Select Subrace", options: ancestries.map((item) => item.name) });
    const kin = speciesInfo(species, ancestry);
    // A 2024 background gives the ability increases: a Legacy race's own are not counted (the wizard's updateAbilities).
    const bg2024 = is2024(find(lib.backgrounds, data.background));
    const asked = expandDecisions(kin.decisions, choices, { page: "species" }).filter((item) => !(bg2024 && /^(asi|asioption)$/.test(item.type)));
    const all = [...plan.decisions, ...asked];
    plan.decisions = all.map((item) => (item.type === "ancestry" ? item : { ...item, options: decisionOptions(item, { ...ctx, decisions: all, choices, fixedSkills: [...kin.skills.base, ...have], knownLanguages: [...kin.languages.base, ...ctx.knownLanguages] }) }));
    if (plan.replaces) plan.notes.push(`${plan.replaces} is replaced as the Race; what it gave stays on the sheet.`);
    else if (was) plan.notes.push(`The character is already ${was}: applying it again adds what it gives once more.`);
    return plan;
  }
  if (kind === "background") {
    const bg = backgroundInfo(source, lib.items ?? []);
    const was = String(data.background ?? "");
    if (was && !same(was, source.name)) plan.replaces = was;
    const asked = expandDecisions(bg.decisions, choices, { page: "background", backgroundAbilities: bg.abilities });
    plan.decisions = asked.map((item) => ({ ...item, options: decisionOptions(item, { ...ctx, decisions: asked, choices, fixedSkills: [...bg.skills.base, ...have], knownLanguages: [...bg.languages.base, ...ctx.knownLanguages], takenFeats: [...ctx.takenFeats, ...(bg.feat ? [bg.feat] : [])] }) }));
    plan.kits = bg.kits.map((kit) => ({ letter: kit.letter, text: kitText(kit, mainCurrency(profileFor(data).id)) }));
    if (plan.kits.length) plan.decisions.push({ id: "kit", type: "kit", label: "Starting Equipment", options: plan.kits.map((kit) => kit.letter) });
    else if (!bg.is2024) plan.legacyKit = backgroundKit2014(source.data?.equipment, lib.items ?? []);
    if (plan.replaces) plan.notes.push(`${plan.replaces} is replaced as the Background; what it gave stays on the sheet.`);
    else if (was) plan.notes.push(`The character already has the ${was} background: applying it again adds what it gives once more.`);
    // A 2024 background gives the ability increases: a Legacy race's own fixed ones come off (the wizard counts only one).
    const off = legacyRaceIncreases(data, lib, bg);
    if (Object.keys(off).length) plan.notes.push(`The ${data.species || data.race} race's own increases (${Object.entries(off).map(([stat, n]) => `${stat.slice(0, 3).toUpperCase()} +${n}`).join(", ")}) come off: this background gives the increases instead.`);
    return plan;
  }
  // A class: the first one at level 1; another is a level more (the sheet's level up: its Classes' Take a level).
  const classes = classRows(data);
  if (classes.length) {
    plan.multiclass = true;
    if (classes.some(([, pkg]) => same(pkg.name, source.name))) plan.notes.push(`${source.name}: one level more.`);
    return plan;
  }
  const subclassId = Object.keys(choices).find((id) => id.startsWith("class:") && id.endsWith(":subclass"));
  const subclass = subclassId ? find(subclassesOf(source, lib.subclasses ?? []), choices[subclassId]) : null;
  const klass = classInfo(source, 1, subclass);
  const asked = expandDecisions(klass.decisions, choices, { page: "class" });
  const chosenSkills = asked.filter((item) => item.type === "skill").map((item) => skillKey(choices[item.id])).filter((key) => SKILLS[key]);
  plan.decisions = asked.map((item) => ({ ...item, options: decisionOptions(item, { ...ctx, decisions: asked, choices, classRecord: source, fixedSkills: have, haveSkills: [...new Set([...have, ...chosenSkills])] }) }));
  plan.kits = klass.kits.map((kit) => ({ letter: kit.letter, text: kitText(kit, mainCurrency(profileFor(data).id)) }));
  if (plan.kits.length) plan.decisions.push({ id: "kit", type: "kit", label: "Starting Equipment", options: plan.kits.map((kit) => kit.letter) });
  else {
    plan.legacyKit = legacyKit(source, lib.items ?? []);
    plan.wealthRoll = klass.wealthRoll;
    const options = [...(plan.legacyKit ? ["equipment"] : []), ...(wealthRoll(plan.wealthRoll) ? ["wealth"] : [])];
    if (options.length > 1) plan.decisions.push({ id: "kit", type: "kit", label: "Starting Equipment", options });
  }
  return plan;
}

/**
 * What is still to choose (a decision without an allowed answer; a Legacy kit's open picks), as words. A decision
 * with nothing to offer (an Origin feat with no feats in the active books) does not hold the rest up.
 */
export function openChoices(plan, choices = {}) {
  const open = plan.decisions.filter((item) => item.options.length > 0 && !item.options.includes(choices[item.id])).map((item) => item.label);
  const usesKit = plan.legacyKit && (plan.kind === "background" || !plan.decisions.some((item) => item.id === "kit") || choices.kit === "equipment");
  if (usesKit) open.push(...legacyKitItems(plan.legacyKit, legacyKitPicks(choices), []).open);
  return open;
}

// Adds to a list of words, each once.
const addWords = (have, more) => [...new Set([...list(have), ...more.map(String)].filter(Boolean))];
// Armor (or weapons) as one line: the parts given, "None" dropped while there is another.
const joinParts = (parts, dropNone) => {
  const kept = parts.filter((part) => part && (!dropNone || part !== "None"));
  return kept.join(", ") || parts.find(Boolean) || "";
};
// The coin added to its row (a new row when the character has none of it).
function addCoin(data, coin, amount) {
  if (!(amount > 0)) return;
  const coins = (data.coins = { ...(data.coins ?? {}) });
  const row = Object.entries(coins).find(([, item]) => same(item?.name, coin));
  if (row) coins[row[0]] = { ...row[1], amount: num(row[1].amount) + amount };
  else {
    let n = 1;
    while (coins[`id-${String(n).padStart(5, "0")}`]) n += 1;
    coins[`id-${String(n).padStart(5, "0")}`] = { name: coin, amount };
  }
}
const raise = (data, increases) => {
  for (const [stat, n] of Object.entries(increases)) if (STATS.includes(stat) && n) data.abilities[stat] = { ...(data.abilities[stat] ?? {}), score: num(data.abilities[stat]?.score, 10) + n };
};
const asiFrom = (decisions, choices, prefix) => {
  const out = {};
  for (const item of decisions) if (item.type === "asi" && item.id.startsWith(prefix) && choices[item.id]) out[String(choices[item.id]).toLowerCase()] = (out[String(choices[item.id]).toLowerCase()] ?? 0) + (item.adj ?? 1);
  return out;
};
const picked = (plan, choices, type) => plan.decisions.filter((item) => item.type === type).map((item) => choices[item.id]).filter(Boolean);

/**
 * The character with `source` applied: { data (worked out again), summary [what was added, as words] }. Throws when
 * a choice is missing or not allowed (the same check as the dialog's). wealth: a Legacy class's starting wealth, rolled
 * by the host when choices.kit is "wealth".
 */
export function applyChoices(input, source, lib, choices = {}, { wealth = 0 } = {}) {
  const plan = applyPlan(input, source, lib, choices);
  if (plan.refused) throw new Error(plan.refused);
  if (plan.multiclass) throw new Error(`${source.name}: the character already has a class; another level (or a new class) is a level up (Level up on the sheet, kraken_level_up with the class's name).`);
  const open = openChoices(plan, choices);
  if (open.length) throw new Error(`Still to choose: ${open.join(", ")}.`);
  const data = structuredClone(input);
  data.abilities = { ...(data.abilities ?? {}) };
  data.skills = { ...(data.skills ?? {}) };
  data.proficiencylist = { ...(data.proficiencylist ?? {}) };
  data.inventorylist = { ...(data.inventorylist ?? {}) };
  const add = inventoryAdder(data.inventorylist, lib.items ?? []);
  const coin = mainCurrency(profileFor(data).id);
  const hasClass = classRows(data).length > 0;
  const level = hasClass ? Math.max(1, num(derive(data).level, 1)) : 0;
  const conBefore = mod(num(data.abilities.constitution?.score, 10));
  const summary = [];
  const giveSkills = (keys, prof = 1) => {
    for (const key of keys) if (SKILLS[key]) data.skills[key] = { ...(data.skills[key] ?? {}), prof: Math.max(num(data.skills[key]?.prof), prof) };
  };
  const decisionSkills = (type) => picked(plan, choices, type).map(skillKey).filter((key) => SKILLS[key]);

  if (plan.kind === "race") {
    const { species, ancestry } = raceParts(source, lib, choices);
    const kin = speciesInfo(species, ancestry);
    const bg2024 = is2024(find(lib.backgrounds, data.background));
    const increases = abilityAdjustments(species);
    if (!bg2024) {
      for (const [stat, n] of Object.entries(kin.increases)) increases[stat] = (increases[stat] ?? 0) + n;
      for (const [stat, n] of Object.entries(asiFrom(plan.decisions, choices, "species:"))) increases[stat] = (increases[stat] ?? 0) + n;
    }
    raise(data, increases);
    data.species = data.race = species.name;
    if (ancestry) data.ancestry = ancestry.name;
    else delete data.ancestry;
    data.size = String(choices["species:size"] ?? kin.size ?? "Medium");
    data.speed = species.data?.speed ? String(species.data.speed).replace(/\s*feet/i, " ft.") : `${kin.speed ?? 30} ft.`;
    if (kin.darkvision) {
      const rest = String(data.senses ?? "").split(/,\s*/).filter((part) => part && !/darkvision/i.test(part));
      data.senses = [`Darkvision ${kin.darkvision} ft`, ...rest].join(", ");
    }
    data.traits = [...list(data.traits), ...kin.traits.map((trait) => String(trait.name))];
    data.languages = addWords(data.languages, [...kin.languages.base, ...picked(plan, choices, "language")]);
    giveSkills([...kin.skills.base, ...decisionSkills("skill")]);
    data.proficiencylist.tools = addWords(data.proficiencylist.tools, picked(plan, choices, "toolprof"));
    data.proficiencylist.armor = joinParts([String(data.proficiencylist.armor ?? ""), ...kin.armor], true);
    data.proficiencylist.weapons = joinParts([String(data.proficiencylist.weapons ?? ""), ...kin.weapons], false);
    data.feats = addWords(data.feats, picked(plan, choices, "feat"));
    data.spells = addWords(data.spells, [...(kin.spells ?? []), ...picked(plan, choices, "cantrip")]);
    // Toughness (a hill dwarf's hit point a level): the new race's in place of the old's, for every level had.
    const perLevel = toughnessOf(species) || toughnessOf(ancestry);
    const oldPerLevel = num(data.hpperlevel);
    data.hpperlevel = perLevel;
    if (hasClass && perLevel !== oldPerLevel) data.hp = { ...(data.hp ?? {}), total: num(data.hp?.total) + (perLevel - oldPerLevel) * level };
    const raised = Object.entries(increases).filter(([, n]) => n).map(([stat, n]) => `${stat.slice(0, 3).toUpperCase()} ${n > 0 ? "+" : ""}${n}`);
    summary.push(`Race ${plan.name}`, ...(raised.length ? [raised.join(", ")] : []), `${data.size}, speed ${data.speed}`, ...(kin.darkvision ? [`darkvision ${kin.darkvision} ft`] : []), ...(kin.traits.length ? [`traits: ${kin.traits.map((trait) => trait.name).join(", ")}`] : []));
  } else if (plan.kind === "background") {
    const bg = backgroundInfo(source, lib.items ?? []);
    raise(data, Object.fromEntries(Object.entries(legacyRaceIncreases(data, lib, bg)).map(([stat, n]) => [stat, -n])));
    data.background = source.name;
    if (bg.is2024) raise(data, { ...asiFrom(plan.decisions, choices, "background:"), ...backgroundFixedIncreases(choices["background:asioption"] ?? "", bg.abilities) });
    const skills = [...bg.skills.base, ...decisionSkills("skill")];
    giveSkills(skills);
    const tools = [...bg.tools.base, ...picked(plan, choices, "toolprof")];
    data.proficiencylist.tools = addWords(data.proficiencylist.tools, tools);
    const languages = [...bg.languages.base, ...picked(plan, choices, "language")];
    data.languages = addWords(data.languages, languages);
    const feats = [...(bg.feat ? [bg.feat] : []), ...picked(plan, choices, "feat")];
    data.feats = addWords(data.feats, feats);
    data.features = addWords(data.features, bg.features.map((name) => `${name} (${source.name})`));
    const kit = bg.kits.find((item) => item.letter === choices.kit);
    for (const item of kit?.items ?? []) add(item.name, item.count, item.data);
    let gold = kit?.wealth ?? 0;
    if (!bg.kits.length) {
      if (plan.legacyKit) for (const item of legacyKitItems(plan.legacyKit, legacyKitPicks(choices), lib.items ?? []).items) add(item.name, item.count, item.data);
      gold += bg.gold;
    }
    addCoin(data, coin, gold);
    summary.push(`Background ${source.name}`, ...(skills.length ? [`skills: ${skills.map((key) => SKILLS[key]?.[0] ?? key).join(", ")}`] : []), ...(tools.length ? [`tools: ${tools.join(", ")}`] : []), ...(languages.length ? [`languages: ${languages.join(", ")}`] : []), ...(feats.length ? [`feat: ${feats.join(", ")}`] : []), ...(bg.features.length ? [`feature: ${bg.features.join(", ")}`] : []), ...(kit ? [`kit ${kit.letter}: ${kitText(kit, coin)}`] : gold ? [`${gold} ${coin}`] : []));
  } else {
    // The first class, at level 1 (buildFromSpec's: saves, proficiencies, its level 1 features, hit points).
    const subclassId = plan.decisions.find((item) => item.type === "subclass")?.id;
    const subclass = subclassId ? find(subclassesOf(source, lib.subclasses ?? []), choices[subclassId]) : null;
    const klass = classInfo(source, 1, subclass);
    const die = hitDie(source);
    for (const stat of classSaves(source)) data.abilities[stat] = { ...(data.abilities[stat] ?? {}), saveprof: 1 };
    const skills = decisionSkills("skill");
    giveSkills(skills);
    giveSkills(decisionSkills("expertise"), 2);
    data.proficiencies = { ...(data.proficiencies ?? {}), martial: martialClass(source) };
    data.proficiencylist.armor = joinParts([klass.armor, String(data.proficiencylist.armor ?? "")], true);
    data.proficiencylist.weapons = joinParts([klass.weapons, String(data.proficiencylist.weapons ?? "")], false);
    const classTools = [...(klass.toolsList?.base ?? []), ...picked(plan, choices, "toolprof")];
    if (classTools.length) data.proficiencylist.tools = joinParts([...classTools, String(data.proficiencylist.tools ?? "")], false);
    data.features = addWords(data.features, klass.features.map((feature) => `${feature.name} (${feature.subclass || source.name} ${feature.level})`));
    data.feats = addWords(data.feats, picked(plan, choices, "feat"));
    if (subclass) data.subclass = subclass.name;
    let n = 1;
    while (data.packages?.[`id-${String(n).padStart(5, "0")}`]) n += 1;
    data.packages = { ...(data.packages ?? {}), [`id-${String(n).padStart(5, "0")}`]: { name: source.name, packagetype: "Class", level: 1, hitdie: die, ...(subclass ? { subclass: subclass.name } : {}), ...(!is2024(source) ? { legacy: true } : {}) } };
    data.level = 1;
    data.hitdice = { ...(data.hitdice ?? {}), die, total: 1, used: 0 };
    data.hp = { ...(data.hp ?? {}), total: Math.max(1, die + mod(num(data.abilities.constitution?.score, 10)) + num(data.hpperlevel)), wounds: num(data.hp?.wounds) };
    const kit = klass.kits.find((item) => item.letter === choices.kit);
    for (const item of kit?.items ?? []) add(item.name, item.count, item.data);
    addCoin(data, coin, kit?.wealth ?? 0);
    const useWealth = needsWealth(plan, choices);
    if (!klass.kits.length && !useWealth && plan.legacyKit) for (const item of legacyKitItems(plan.legacyKit, legacyKitPicks(choices), lib.items ?? []).items) add(item.name, item.count, item.data);
    if (useWealth) addCoin(data, coin, Math.max(0, Math.round(num(wealth))));
    summary.push(`Class ${source.name} 1${subclass ? ` (${subclass.name})` : ""}`, `d${die} hit die, ${data.hp.total} hit points`, `saves: ${classSaves(source).map((stat) => stat.slice(0, 3).toUpperCase()).join(", ")}`, ...(skills.length ? [`skills: ${skills.map((key) => SKILLS[key]?.[0] ?? key).join(", ")}`] : []), ...(kit ? [`kit ${kit.letter}: ${kitText(kit, coin)}`] : useWealth ? [`${Math.round(num(wealth))} ${coin}`] : []));
  }
  // A higher Constitution modifier gives a hit point more for every level had (levelUp5e's).
  const conGain = mod(num(data.abilities.constitution?.score, 10)) - conBefore;
  if (hasClass && conGain) data.hp = { ...(data.hp ?? {}), total: num(data.hp?.total) + conGain * level };
  return { data: derive(data), summary, plan };
}

/** Whether the host rolls a Legacy class's starting wealth for these choices (its dice: plan.wealthRoll). */
export const needsWealth = (plan, choices = {}) => plan.kind === "class" && !plan.multiclass && !plan.kits.length && Boolean(wealthRoll(plan.wealthRoll)) && (choices.kit === "wealth" || !plan.legacyKit);
