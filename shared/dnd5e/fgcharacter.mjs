// A Fantasy Grounds 5E character (its XML, read: the <character> node) as a Maelstrom 5E sheet, as FG's own
// /importchar brings one in whole: classes and levels (its subclass, hit dice spent), scores and saving throw
// proficiencies, skills (proficient, expertise, half; a skill's own ability), languages, proficiencies, feats, features,
// traits, spells (prepared), spell slots used, limited-use powers (resources), gear (weapons' proficiency and hands),
// coins, hit points and dice, AC and speed details, the description. The numbers are then worked out again
// (rules.derive), so they follow Maelstrom's rules from the same choices.
// And back: a Maelstrom 5E sheet as FG 5E's character XML (toFg5eXml), the fields where FG's 5E charsheet keeps them.
import { SKILLS, derive, weaponAttack, weaponInfo, spellSlug as slugOf } from "./rules.mjs";

const num = (value, fallback = 0) => (Number.isFinite(Number(value)) && value !== "" && value !== null ? Number(value) : fallback);
const rows = (node) => Object.values(node && typeof node === "object" ? node : {}).filter((row) => row && typeof row === "object");
const names = (node) => [...new Set(rows(node).map((row) => String(row.name ?? "").trim()).filter(Boolean))];
const STATS = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const isStat = (value) => STATS.includes(String(value ?? ""));
const id = (n) => `id-${String(n).padStart(5, "0")}`;

/** Is this FG character a 5E one (its abilities with saving throw proficiencies, its classes)? */
export function isFg5eCharacter(character) {
  return Boolean(character && typeof character === "object" && character.abilities?.strength && (character.classes || character.skilllist) && !character.attributes);
}

/**
 * @param {Record<string, any>} ch FG's character node
 * @param {{ skillKey: (name: string) => string; spellSlug: (name: string) => string; rulesetId: string }} rules
 */
export function fromFg5eCharacter(ch, rules) {
  const classes = rows(ch.classes);
  const packages = Object.fromEntries(
    classes.map((row, index) => [
      id(index + 1),
      {
        name: String(row.name ?? ""),
        packagetype: "Class",
        level: Math.max(1, Math.round(num(row.level, 1))),
        hitdie: num(/d(\d+)/.exec(String(row.hddie ?? ""))?.[1], 8),
        ...(row.specialization ? { subclass: String(row.specialization) } : {}),
        ...(classes.length > 1 ? { hdused: Math.max(0, Math.round(num(row.hdused))) } : {}),
      },
    ]),
  );
  const level = classes.reduce((sum, row) => sum + Math.max(1, Math.round(num(row.level, 1))), 0) || Math.max(1, Math.round(num(ch.level, 1)));
  const abilities = Object.fromEntries(STATS.map((stat) => [stat, { score: num(ch.abilities?.[stat]?.score, 10), saveprof: num(ch.abilities?.[stat]?.saveprof) > 0 ? 1 : 0 }]));
  const skills = {};
  for (const row of rows(ch.skilllist)) {
    const key = rules.skillKey(row.name);
    const prof = Math.round(num(row.prof));
    // FG's ability per skill: kept when it is not the skill's own.
    const stat = isStat(row.stat) && SKILLS[key] && SKILLS[key][1] !== row.stat ? String(row.stat) : "";
    if (key && (prof > 0 || num(row.misc) || stat)) skills[key] = { prof: Math.max(0, prof), ...(num(row.misc) ? { misc: num(row.misc) } : {}), ...(stat ? { stat } : {}) };
  }
  // FG's proficiency rows: "Armor: Light armor", "Weapon: Daggers", "Tool: Playing Card Set".
  const proficiencylist = { armor: [], weapons: [], tools: [] };
  for (const name of names(ch.proficiencylist)) {
    const match = /^(armor|weapons?|tools?)\s*:\s*(.+)$/i.exec(name);
    const kind = match ? (/^armor/i.test(match[1]) ? "armor" : /^weapon/i.test(match[1]) ? "weapons" : "tools") : "tools";
    proficiencylist[kind].push((match ? match[2] : name).trim());
  }
  // Spells: the powers in a "Spells (...)" group; those prepared ticked (not cantrips: FG ticks every new power of a
  // preparing caster's group, cantrips too).
  const powers = rows(ch.powers);
  const spellRows = powers.filter((row) => /^spells/i.test(String(row.group ?? "")));
  const spells = [...new Set(spellRows.map((row) => String(row.name ?? "").trim()).filter(Boolean))];
  const prepared = Object.fromEntries(spellRows.filter((row) => (row.level === undefined || num(row.level) > 0) && num(row.prepared) > 0).map((row) => [rules.spellSlug(String(row.name)), 1]));
  // FG's other powers with uses (Rage 3 a long rest, Second Wind 1 a short rest): Maelstrom's class resources.
  const resourceRows = powers.filter((row) => !/^spells/i.test(String(row.group ?? "")) && num(row.prepared) > 0 && String(row.name ?? "").trim());
  const resources = Object.fromEntries(resourceRows.map((row, index) => [id(index + 1), { name: String(row.name).trim(), max: Math.round(num(row.prepared)), used: Math.round(num(row.cast)), period: row.usesperiod === "enc" ? "short" : "long" }]));
  const languages = names(ch.languagelist).filter((name) => !/^choice$/i.test(name));
  const used = classes.reduce((sum, row) => sum + Math.max(0, Math.round(num(row.hdused))), 0);
  const text = (value) => (typeof value === "string" ? value : "");
  const own = (key) => text(ch[key]);
  // FG's AC Dex cap: "" (full), max2, max3, no.
  const dexbonus = text(ch.defenses?.ac?.dexbonus);
  const dexcap = dexbonus === "no" ? "none" : /^max(\d)$/.exec(dexbonus)?.[1] ?? "";
  const stat2 = isStat(ch.defenses?.ac?.stat2) ? String(ch.defenses.ac.stat2) : "";
  const hdstat = isStat(ch.hp?.hdstat) && ch.hp.hdstat !== "constitution" ? String(ch.hp.hdstat) : "";
  const hdstat2 = isStat(ch.hp?.hdstat2) ? String(ch.hp.hdstat2) : "";
  const weapons = rows(ch.weaponlist);
  const weaponOf = (key) => weapons.find((item) => String(item.shortcut?.recordname ?? "").endsWith(`inventorylist.${key}`));
  const inventory = Object.entries(ch.inventorylist && typeof ch.inventorylist === "object" ? ch.inventorylist : {}).filter(([, row]) => row && typeof row === "object");
  // FG's hands on a weapon row (0 one hand, 1 two hands, 2 off hand): Maelstrom's 1, 2, 3.
  const attacks = Object.fromEntries(inventory.map(([key]) => [key, num(weaponOf(key)?.handling)]).filter(([, handling]) => handling > 0).map(([key, handling]) => [key, { hands: handling + 1 }]));
  const pick = (node, keys) => Object.fromEntries(keys.filter((key) => node && typeof node[key] === "object").map((key) => [key, Object.fromEntries(Object.entries(node[key]).filter(([, value]) => typeof value === "number"))]));
  const data = {
    ruleset: rules.rulesetId,
    name: String(ch.name ?? "").trim() || "Imported character",
    level,
    // FG: race "Halfling (Lightfoot)", racename "Halfling", subracename "Lightfoot".
    species: String(ch.racename || ch.race || ""),
    race: String(ch.racename || ch.race || ""),
    ...(own("subracename") ? { ancestry: own("subracename") } : {}),
    background: own("background"),
    alignment: own("alignment"),
    deity: own("deity"),
    gender: own("gender"),
    age: own("age"),
    height: own("height"),
    weight: own("weight"),
    size: own("size") || "Medium",
    senses: own("senses"),
    ...Object.fromEntries(["appearance", "personalitytraits", "ideals", "bonds", "flaws", "playername", "concentration"].filter((key) => own(key)).map((key) => [key, own(key)])),
    ...(text(ch.defenses?.special) ? { specialdefenses: text(ch.defenses.special) } : {}),
    ...(num(ch.hpperlevel) ? { hpperlevel: num(ch.hpperlevel) } : {}),
    ...(ch.dread !== undefined ? { dread: num(ch.dread) } : {}),
    exp: num(ch.exp),
    inspiration: num(ch.inspiration),
    abilities,
    skills,
    proficiencylist: Object.fromEntries(Object.entries(proficiencylist).map(([kind, list]) => [kind, list])),
    languages,
    feats: names(ch.featlist),
    features: names(ch.featurelist),
    traits: names(ch.traitlist),
    packages,
    ...(classes[0]?.specialization ? { subclass: String(classes[0].specialization) } : {}),
    hitdice: { die: num(classes[0] && /d(\d+)/.exec(String(classes[0].hddie ?? ""))?.[1], 8), total: level, used, ...(hdstat ? { stat: hdstat } : {}), ...(hdstat2 ? { stat2: hdstat2 } : {}), ...(num(ch.hp?.hdmod) ? { misc: num(ch.hp.hdmod) } : {}) },
    hp: { total: Math.max(1, num(ch.hp?.total, 1)), wounds: Math.max(0, num(ch.hp?.wounds)), ...(num(ch.hp?.temporary) ? { temp: num(ch.hp.temporary) } : {}) },
    deathsaves: { success: num(ch.hp?.deathsavesuccess), failure: num(ch.hp?.deathsavefail) },
    ...(num(ch.defenses?.ac?.misc) || dexcap || stat2 ? { ac: { misc: num(ch.defenses?.ac?.misc), ...(dexcap ? { dexcap } : {}), ...(stat2 ? { stat2 } : {}) } } : {}),
    ...(num(ch.initiative?.misc) ? { initiative: { misc: num(ch.initiative.misc) } } : {}),
    speed: `${num(ch.speed?.base, 30)} ft.`,
    ...(num(ch.speed?.misc) ? { speedmisc: num(ch.speed.misc) } : {}),
    ...(text(ch.speed?.special) ? { speedspecial: text(ch.speed.special) } : {}),
    ...(ch.weapon && typeof ch.weapon === "object" ? { weapon: pick(ch.weapon, ["critrange", "critdicebonus"]) } : {}),
    ...(ch.attunement && typeof ch.attunement === "object" ? { attunement: { class: num(ch.attunement.class), misc: num(ch.attunement.misc) } } : {}),
    // FG's own keys kept (its weapon rows point at them); each weapon's proficient tick (FG: proficient unless unticked).
    inventorylist: Object.fromEntries(
      inventory.map(([key, row]) => {
        const weapon = weaponOf(key);
        return [key, { ...Object.fromEntries(Object.entries(row).filter(([field]) => !["locked", "shortcut"].includes(field))), ...(weapon ? { prof: weapon.prof === 0 ? 0 : 1 } : {}) }];
      }),
    ),
    ...(Object.keys(attacks).length ? { attacks } : {}),
    coins: Object.fromEntries(rows(ch.coins).map((row, index) => [id(index + 1), { name: String(row.name ?? ""), amount: num(row.amount) }])),
    spells,
    prepared,
    ...(resourceRows.length ? { resources } : {}),
    notes: own("notes"),
  };
  // Spell slots (FG's powermeta): those used, and a maximum above the class's own (a feat, an item) as extra. A lone
  // Warlock's Pact Magic slots are Maelstrom's slots; a multiclass Warlock's its pact slots.
  const meta = ch.powermeta && typeof ch.powermeta === "object" ? ch.powermeta : null;
  if (meta) {
    const base = derive(data);
    const read = (prefix, fresh) =>
      Object.fromEntries(
        Object.entries(fresh ?? {}).map(([key, slot]) => {
          const row = meta[`${prefix}${key.slice(1)}`] ?? {};
          const extra = row.max === undefined ? 0 : Math.round(num(row.max)) - slot.max;
          return [key, { ...(extra ? { extra } : {}), used: Math.max(0, Math.round(num(row.used))) }];
        }),
      );
    const lonePact = base.spellcasting?.pact && !base.pactslots;
    data.slots = read(lonePact ? "pactmagicslots" : "spellslots", base.slots);
    if (base.pactslots) data.pactslots = read("pactmagicslots", base.pactslots);
  }
  return data;
}

// --- Out: FG 5E's character XML ---

const N = (value) => ({ $t: "number", v: num(value) });
const S = (value) => ({ $t: "string", v: String(value ?? "") });
const D = (value) => ({ $t: "dice", v: String(value ?? "") });
const W = (cls, recordname) => ({ $t: "windowreference", cls, recordname });
const escapeXml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// FG's formatted text: markup kept as it is (read from FG's own XML); plain words made a paragraph each.
const F = (value) => ({ $t: "formattedtext", v: /^\s*<(p|h|list|table|b|i|u|frame|linklist)\b/.test(String(value)) ? String(value) : String(value).split(/\n+/).map((line) => `<p>${escapeXml(line)}</p>`).join("") });
const list = (items) => Object.fromEntries(items.map((item, index) => [id(index + 1), item]));
const textOf = (value) => (Array.isArray(value) ? value.map((row) => (row && typeof row === "object" ? row.name : row)) : value && typeof value === "object" ? Object.values(value).map((row) => row?.name ?? row) : value ? [value] : []).map((row) => String(row ?? "").trim()).filter(Boolean);
// Any value of an item (FG's own item fields, as the book had them): numbers and words, nested ones too.
function plain(value, key = "") {
  if (typeof value === "number") return N(value);
  if (typeof value === "string") return key === "description" || key === "text" ? F(value) : S(value);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const out = {};
    for (const [field, inner] of Object.entries(value)) {
      const node = plain(inner, field);
      if (node) out[field] = node;
    }
    return out;
  }
  return null;
}
const ITEM_SKIP = new Set(["picture", "fgPath", "prof", "attunable", "token", "portrait"]);

/**
 * A Maelstrom 5E character as FG 5E's <character> node (typed values).
 * @param {{ name: string; data: Record<string, any> }} record
 * @param {{ spells?: { name: string; data?: Record<string, any> }[] }} [options] the campaign's spells (their level, school, words)
 */
export function toFg5eCharacter(record, { spells: library = [] } = {}) {
  const data = derive(structuredClone(record.data ?? {}));
  const classRows = Object.entries(data.packages ?? {}).filter(([, pkg]) => String(pkg?.packagetype).toLowerCase() === "class");
  const single = classRows.length <= 1;
  const classes = list(
    classRows.map(([, pkg]) => ({
      name: S(pkg.name),
      level: N(single ? data.level : pkg.level),
      hddie: D(`1d${num(pkg.hitdie, num(data.hitdice?.die, 8))}`),
      hdused: N(single ? data.hitdice?.used : pkg.hdused),
      ...(pkg.subclass || (single && data.subclass) ? { specialization: S(pkg.subclass || data.subclass) } : {}),
    })),
  );
  const dex = data.abilities.dexterity.bonus;
  const cap = String(data.ac?.dexcap ?? "");
  const dexbonus = cap === "none" ? "no" : /^\d$/.test(cap) ? `max${cap}` : "";
  const dexUsed = dexbonus === "no" ? 0 : dexbonus ? Math.min(dex, Number(cap)) : dex;
  const second = num(data.ac?.stat2bonus);
  const shield = num(data.ac?.shield);
  const acMisc = num(data.ac?.misc);
  const skilllist = list(Object.entries(data.skills ?? {}).map(([, skill]) => ({ name: S(skill.name), stat: S(skill.stat), prof: N(skill.prof), misc: N(skill.misc), total: N(skill.total) })));
  // Weapons (FG's Actions tab): one row a way of attacking with an item, pointing at it.
  const weaponlist = [];
  for (const [key, attack] of Object.entries(data.attacks ?? {})) {
    const itemKey = key.replace(/-thrown$/, "");
    const item = data.inventorylist?.[itemKey];
    if (!item) continue;
    const info = weaponInfo(item);
    const plainAttack = weaponAttack({ ...data, prof: 0 }, item, { hands: attack.hands ?? 1, thrown: Boolean(attack.thrown) });
    const prof = attack.bonus !== plainAttack?.bonus ? 1 : 0;
    weaponlist.push({
      name: S(item.name),
      type: N(attack.thrown ? 2 : attack.type === "ranged" ? 1 : 0),
      properties: S(item.properties ?? ""),
      attackstat: S(""),
      attackbonus: N(item.bonus),
      prof: N(prof),
      handling: N(Math.max(0, num(attack.hands, 1) - 1)),
      isidentified: N(1),
      damagelist: list([{ dice: D(info.damage?.dice ?? attack.dice), stat: S("base"), bonus: N(item.bonus), type: S(attack.dmgtype ?? "") }]),
      shortcut: W("item", `....inventorylist.${itemKey}`),
    });
  }
  const inventorylist = Object.fromEntries(
    Object.entries(data.inventorylist ?? {}).map(([key, item]) => [key, plain(Object.fromEntries(Object.entries(item).filter(([field]) => !ITEM_SKIP.has(field))))]),
  );
  // Spells (FG's powers in a Spells group), each with its level and words from the campaign's spell when it has it.
  const prepared = data.prepared ?? {};
  const spellRecord = (name) => library.find((spell) => String(spell?.name ?? "").toLowerCase() === String(name).toLowerCase());
  const powers = [];
  for (const name of Array.isArray(data.spells) ? data.spells : []) {
    const known = spellRecord(name)?.data ?? {};
    const power = { name: S(name), group: S("Spells"), prepared: N(prepared[slugOf(String(name))] ? 1 : 0), cast: N(0) };
    if (known.level !== undefined) power.level = N(known.level);
    for (const field of ["school", "castingtime", "range", "components", "duration", "source"]) if (typeof known[field] === "string") power[field] = S(known[field]);
    if (known.ritual !== undefined) power.ritual = N(known.ritual);
    if (typeof known.description === "string") power.description = F(known.description);
    powers.push(power);
  }
  // Class resources (Rage, Second Wind): FG's powers with uses, back on a short rest (enc) or a long one.
  for (const resource of Object.values(data.resources ?? {})) powers.push({ name: S(resource.name), group: S("Features"), prepared: N(resource.max), cast: N(resource.used), usesperiod: S(resource.period === "short" ? "enc" : "") });
  const powergroup = [];
  if (powers.some((power) => power.group.v === "Spells")) powergroup.push({ name: S("Spells"), ...(data.spellcasting?.stat ? { stat: S(data.spellcasting.stat) } : {}), ...(Object.keys(prepared).length ? { castertype: S("memorization") } : {}) });
  if (powers.some((power) => power.group.v === "Features")) powergroup.push({ name: S("Features") });
  // Spell slots (FG's powermeta): a lone Warlock's are Pact Magic.
  const powermeta = {};
  const lonePact = data.spellcasting?.pact && !data.pactslots;
  for (const [prefix, slots] of [[lonePact ? "pactmagicslots" : "spellslots", data.slots], ["pactmagicslots", lonePact ? null : data.pactslots]])
    for (const [key, slot] of Object.entries(slots ?? {})) powermeta[`${prefix}${key.slice(1)}`] = { max: N(slot.max), used: N(slot.used) };
  const proficiencies = ["armor", "weapons", "tools"].flatMap((kind) => textOf(data.proficiencylist?.[kind]).map((name) => ({ name: S(`${kind === "armor" ? "Armor" : kind === "weapons" ? "Weapons" : "Tools"}: ${name}`) })));
  const species = String(data.species || data.race || "");
  const ancestry = String(data.ancestry ?? "");
  const raceLine = !ancestry ? species : ancestry.toLowerCase().includes(species.toLowerCase()) ? ancestry : `${species} (${ancestry})`;
  const words = (key) => (typeof data[key] === "string" && data[key] ? { [key]: S(data[key]) } : {});
  return {
    name: S(record.name ?? data.name),
    race: S(raceLine),
    racename: S(species),
    ...(data.ancestry ? { subracename: S(data.ancestry) } : {}),
    ...Object.assign({}, ...["background", "alignment", "deity", "gender", "age", "height", "weight", "size", "senses", "appearance", "personalitytraits", "ideals", "bonds", "flaws", "notes", "playername", "concentration"].map(words)),
    level: N(data.level),
    exp: N(data.exp),
    expneeded: N(data.expnext),
    inspiration: N(data.inspiration),
    profbonus: N(data.prof),
    perception: N(data.passive),
    ...(num(data.hpperlevel) ? { hpperlevel: N(data.hpperlevel) } : {}),
    ...(data.dread !== undefined ? { dread: N(data.dread) } : {}),
    abilities: Object.fromEntries(STATS.map((stat) => [stat, { score: N(data.abilities[stat].score), bonus: N(data.abilities[stat].bonus), save: N(data.abilities[stat].save), saveprof: N(data.abilities[stat].saveprof) }])),
    classes,
    hp: {
      total: N(data.hp.total),
      wounds: N(data.hp.wounds),
      temporary: N(data.hp.temp),
      deathsavesuccess: N(data.deathsaves?.success),
      deathsavefail: N(data.deathsaves?.failure),
      ...(data.hitdice?.stat ? { hdstat: S(data.hitdice.stat) } : {}),
      ...(data.hitdice?.stat2 ? { hdstat2: S(data.hitdice.stat2) } : {}),
      ...(num(data.hitdice?.misc) ? { hdmod: N(data.hitdice.misc) } : {}),
    },
    defenses: {
      // FG's AC: 10 + armor + shield + Dex (capped) + a second ability + misc; armor is what the rest leaves.
      ac: { total: N(data.ac.total), armor: N(data.ac.total - 10 - shield - dexUsed - second - acMisc), shield: N(shield), misc: N(acMisc), dexbonus: S(dexbonus), ...(data.ac?.stat2 ? { stat2: S(data.ac.stat2) } : {}) },
      ...(data.specialdefenses ? { special: S(data.specialdefenses) } : {}),
    },
    initiative: { total: N(data.initiative?.total), misc: N(data.initiative?.misc) },
    speed: { base: N(num(/\d+/.exec(String(data.speed ?? ""))?.[0], 30)), total: N(data.speedtotal), armor: N(data.speedarmor), misc: N(data.speedmisc), ...(data.speedspecial ? { special: S(data.speedspecial) } : {}) },
    skilllist,
    weaponlist: list(weaponlist),
    inventorylist,
    coins: Object.fromEntries(Object.entries(data.coins ?? {}).map(([key, coin]) => [key, { name: S(coin.name), amount: N(coin.amount) }])),
    languagelist: list(textOf(data.languages).map((name) => ({ name: S(name) }))),
    proficiencylist: list(proficiencies),
    featlist: list(textOf(data.feats).map((name) => ({ name: S(name) }))),
    featurelist: list(textOf(data.features).map((name) => ({ name: S(name) }))),
    traitlist: list(textOf(data.traits).map((name) => ({ name: S(name) }))),
    powergroup: list(powergroup),
    powers: list(powers),
    powermeta,
    ...(data.weapon && typeof data.weapon === "object" ? { weapon: plain(data.weapon) } : {}),
    attunement: { class: N(data.attunement?.class), misc: N(data.attunement?.misc) },
  };
}

function writeNode(tag, node, depth) {
  const pad = "\t".repeat(depth);
  if (!node || typeof node !== "object") return "";
  if (node.$t === "windowreference") return `${pad}<${tag} type="windowreference">\n${pad}\t<class>${escapeXml(node.cls)}</class>\n${pad}\t<recordname>${escapeXml(node.recordname)}</recordname>\n${pad}</${tag}>\n`;
  if (node.$t === "formattedtext") return `${pad}<${tag} type="formattedtext">${node.v}</${tag}>\n`;
  if (node.$t === "number") return `${pad}<${tag} type="number">${Number.isFinite(node.v) ? node.v : 0}</${tag}>\n`;
  // FG writes a line break in a plain text field as the two characters \n.
  if (node.$t) return `${pad}<${tag} type="${node.$t}">${escapeXml(node.v).replace(/\r?\n/g, "\\n")}</${tag}>\n`;
  const safe = /^[A-Za-z_][\w.-]*$/.test(tag) ? tag : `id-${tag.replace(/\W/g, "")}`;
  return `${pad}<${safe}>\n${Object.entries(node).map(([key, value]) => writeNode(key, value, depth + 1)).join("")}${pad}</${safe}>\n`;
}

/** A Maelstrom 5E character as the XML file FG 5E's character import reads. */
export function toFg5eXml(record, options = {}) {
  return `<?xml version="1.0" encoding="utf-8"?>\n<root version="5.1" release="11|CoreRPG:8">\n${writeNode("character", toFg5eCharacter(record, options), 1)}</root>\n`;
}

// --- In: Foundry VTT dnd5e actor JSON ---
const FOUNDRY_5E_SKILLS = {
  acr: "acrobatics", ani: "animalhandling", arc: "arcana", ath: "athletics", dec: "deception",
  his: "history", ins: "insight", itm: "intimidation", inv: "investigation", med: "medicine",
  nat: "nature", prc: "perception", prf: "performance", per: "persuasion", rel: "religion",
  slt: "sleightofhand", ste: "stealth", sur: "survival",
};

const stripHtml5e = (value) =>
  String(value ?? "")
    .replace(/<\/p>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export function isFoundry5eCharacter(actor) {
  if (!actor || typeof actor !== "object") return false;
  const sys = actor.system ?? actor.data;
  if (!sys || typeof sys !== "object") return false;
  return Boolean(sys.abilities?.str && (sys.skills?.prc || sys.attributes?.hp || Array.isArray(actor.items)));
}

export function fromFoundry5eCharacter(actor, rules) {
  const sys = actor.system ?? actor.data ?? {};
  const items = Array.isArray(actor.items) ? actor.items : [];
  const itemSys = (it) => it.system ?? it.data ?? {};
  const str = (v) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

  const classItems = items.filter((it) => it.type === "class");
  const subclassItems = items.filter((it) => it.type === "subclass");
  const packages = Object.fromEntries(
    classItems.map((it, index) => {
      const d = itemSys(it);
      const clsId = str(d.identifier || it.name).toLowerCase();
      const sub = subclassItems.find((s) => str(itemSys(s).classIdentifier).toLowerCase() === clsId) ?? (index === 0 ? subclassItems[0] : null);
      const hd = num(/d(\d+)/i.exec(str(d.hitDice ?? d.hd?.denomination ?? ""))?.[1], 8);
      return [
        id(index + 1),
        {
          name: str(it.name),
          packagetype: "Class",
          level: Math.max(1, Math.round(num(d.levels ?? d.level, 1))),
          hitdie: hd,
          ...(sub ? { subclass: str(sub.name) } : {}),
          ...(classItems.length > 1 && num(d.hitDiceUsed) ? { hdused: Math.max(0, Math.round(num(d.hitDiceUsed))) } : {}),
        },
      ];
    }),
  );
  const level = classItems.reduce((sum, it) => sum + Math.max(1, Math.round(num(itemSys(it).levels ?? itemSys(it).level, 1))), 0) || Math.max(1, Math.round(num(sys.details?.level, 1)));

  const shortKey = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
  const abilities = Object.fromEntries(
    STATS.map((stat) => {
      const node = sys.abilities?.[shortKey[stat]] ?? sys.abilities?.[stat] ?? {};
      return [stat, { score: num(node.value ?? node.score, 10), saveprof: num(node.proficient, 0) > 0 ? 1 : 0 }];
    }),
  );

  const skills = {};
  for (const [k, row] of Object.entries(sys.skills ?? {})) {
    if (!row || typeof row !== "object") continue;
    const key = FOUNDRY_5E_SKILLS[k.toLowerCase()] ?? rules.skillKey(k);
    const profVal = num(row.value, 0);
    // Foundry: 0 none, 0.5 half, 1 prof, 2 expertise -> Maelstrom: 0, 3 (half), 1 (prof), 2 (exp)
    const prof = profVal >= 2 ? 2 : profVal >= 1 ? 1 : profVal > 0 ? 3 : 0;
    if (key && prof > 0) skills[key] = { prof };
  }

  const listTrait = (node) => {
    if (!node) return [];
    const vals = Array.isArray(node.value) ? node.value : node.value && typeof node.value === "object" ? Object.values(node.value) : [];
    const custom = str(node.custom).split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    return [...new Set([...vals.map((v) => str(v)), ...custom].filter(Boolean))];
  };
  const proficiencylist = {
    armor: listTrait(sys.traits?.armorProf),
    weapons: listTrait(sys.traits?.weaponProf),
    tools: listTrait(sys.traits?.toolProf),
  };
  const languages = listTrait(sys.traits?.languages);

  const spellItems = items.filter((it) => it.type === "spell");
  const spells = [...new Set(spellItems.map((it) => str(it.name)).filter(Boolean))];
  const prepared = Object.fromEntries(
    spellItems
      .filter((it) => {
        const d = itemSys(it);
        return num(d.level, 0) > 0 && (d.preparation?.prepared === true || d.prepared === 1 || d.prepared === true);
      })
      .map((it) => [rules.spellSlug(str(it.name)), 1]),
  );

  const feats = [];
  const features = [];
  const traits = [];
  const hasMonk = classItems.some((c) => /monk/i.test(str(c.name)));
  const hasBarb = classItems.some((c) => /barbarian/i.test(str(c.name)));
  for (const it of items.filter((r) => r.type === "feat")) {
    const d = itemSys(it);
    const ft = str(d.type?.value || d.requirements).toLowerCase();
    let name = str(it.name);
    if (/^unarmored defense$/i.test(name)) {
      if (hasMonk) name = "Unarmored Defense (Monk)";
      else if (hasBarb) name = "Unarmored Defense (Barbarian)";
    }
    if (ft === "feat") feats.push(name);
    else if (ft === "race" || ft === "species") traits.push(name);
    else features.push(name);
  }

  const monkLvl = classItems.reduce((s, c) => (/monk/i.test(str(c.name)) ? s + Math.max(1, num(itemSys(c).levels ?? itemSys(c).level, 1)) : s), 0);
  const monkDie = monkLvl >= 17 ? "1d10" : monkLvl >= 11 ? "1d8" : monkLvl >= 5 ? "1d6" : "1d4";

  const WEAPON_PROP_NAMES = {
    amm: "ammunition", fin: "finesse", hvy: "heavy", lgt: "light", lod: "loading",
    rch: "reach", spc: "special", thr: "thrown", two: "two-handed", ver: "versatile",
    ada: "adamantine", fir: "firearm", mgc: "magical", ret: "returning", sil: "silvered",
  };
  const WEAPON_SUBTYPES = {
    simpleM: "Simple Melee", simpleR: "Simple Ranged",
    martialM: "Martial Melee", martialR: "Martial Ranged",
    natural: "Natural", improv: "Improvised", siege: "Siege",
  };
  const GEAR = new Set(["weapon", "equipment", "consumable", "tool", "loot", "backpack", "container"]);
  const inventorylist = {};
  let idx = 1;
  for (const it of items.filter((r) => GEAR.has(r.type))) {
    const d = itemSys(it);
    const isWep = it.type === "weapon";
    const rawSub = str(d.type?.value || d.weaponType || d.armor?.type);
    const isArm = it.type === "equipment" && (num(d.armor?.value, 0) > 0 || ["light", "medium", "heavy", "shield"].includes(rawSub.toLowerCase()));
    const baseDmg = d.damage?.base;
    let rawDmg = d.damage?.parts?.[0]?.[0] ?? "";
    if (!rawDmg && baseDmg) {
      if (baseDmg.custom?.enabled && str(baseDmg.custom.formula)) rawDmg = str(baseDmg.custom.formula);
      else if (baseDmg.number && baseDmg.denomination) rawDmg = `${baseDmg.number}d${baseDmg.denomination}${str(baseDmg.bonus) ? (str(baseDmg.bonus).startsWith("-") || str(baseDmg.bonus).startsWith("+") ? str(baseDmg.bonus) : `+${str(baseDmg.bonus)}`) : ""}`;
    }
    rawDmg = str(rawDmg).replace(/@scale\.monk\.die\b/gi, monkDie);
    const dmgType = str(d.damage?.parts?.[0]?.[1] ?? (Array.isArray(baseDmg?.types) ? baseDmg.types[0] : ""));
    const rawProps = Array.isArray(d.properties) ? d.properties : d.properties && typeof d.properties === "object" ? Object.entries(d.properties).filter(([, v]) => v).map(([k]) => k) : [];
    const propList = rawProps.map((p) => {
      const low = String(p).toLowerCase();
      const full = WEAPON_PROP_NAMES[low] ?? String(p);
      if (full === "versatile" && d.damage?.versatile?.number && d.damage?.versatile?.denomination) {
        return `versatile (${d.damage.versatile.number}d${d.damage.versatile.denomination})`;
      }
      return full;
    });
    const props = propList.join(", ");
    const normSub = WEAPON_SUBTYPES[rawSub] ?? rawSub;
    inventorylist[id(idx++)] = {
      name: str(it.name),
      type: isWep ? "Weapon" : isArm ? "Armor" : "Adventuring Gear",
      subtype: normSub,
      count: Math.max(1, num(d.quantity, 1)),
      weight: num(d.weight?.value ?? d.weight, 0),
      carried: d.equipped === true ? 2 : 1,
      ...(isWep && rawDmg ? { damage: `${str(rawDmg).replace(/\s*\+\s*@mod/gi, "").trim()}${dmgType ? ` ${dmgType}` : ""}` } : {}),
      ...(isWep && props ? { properties: props } : {}),
      ...(isWep && num(d.magicalBonus ?? d.attackBonus, 0) ? { bonus: num(d.magicalBonus ?? d.attackBonus, 0) } : {}),
      ...(isWep ? { prof: d.proficient === 0 || d.proficient === false || d.proficient === null ? 0 : 1 } : {}),
      ...(isArm && num(d.armor?.value, 0) ? { ac: num(d.armor.value, 0) } : {}),
      ...(isArm && d.armor?.dex !== undefined && d.armor?.dex !== null && d.armor?.dex !== "" ? { dexbonus: num(d.armor.dex, 0) === 0 ? "No" : `Max ${d.armor.dex}` } : {}),
      description: stripHtml5e(d.description?.value ?? d.description ?? ""),
    };
  }

  const curr = sys.currency ?? {};
  const coins = Object.fromEntries(
    ["pp", "gp", "ep", "sp", "cp"]
      .filter((c) => num(curr[c], 0) > 0)
      .map((c, i) => [id(i + 1), { name: c, amount: num(curr[c], 0) }]),
  );

  const details = sys.details ?? {};
  const isFoundryId = (v) => typeof v === "string" && /^[A-Za-z0-9]{16}$/.test(v);
  const raceItem = (details.race ? items.find((it) => it._id && it._id === details.race) : null) ?? items.find((it) => it.type === "race" || it.type === "species");
  const bgItem = (details.background ? items.find((it) => it._id && it._id === details.background) : null) ?? items.find((it) => it.type === "background");
  const raceName = str(raceItem?.name || details.race?.name || (isFoundryId(details.race) ? "" : details.race));
  const bgName = str(bgItem?.name || details.background?.name || (isFoundryId(details.background) ? "" : details.background));
  const hpMax = Math.max(1, num(sys.attributes?.hp?.max, num(sys.attributes?.hp?.value, 1)));
  const hpVal = num(sys.attributes?.hp?.value, hpMax);

  return {
    ruleset: rules.rulesetId,
    name: str(actor.name) || "Imported character",
    level,
    species: raceName,
    race: raceName,
    background: bgName,
    alignment: str(details.alignment),
    deity: str(details.faith || details.deity),
    gender: str(details.gender),
    age: str(details.age),
    height: str(details.height),
    weight: str(details.weight),
    size: str(sys.traits?.size) || "Medium",
    appearance: stripHtml5e(details.appearance ?? ""),
    personalitytraits: stripHtml5e(details.trait ?? ""),
    ideals: stripHtml5e(details.ideal ?? ""),
    bonds: stripHtml5e(details.bond ?? ""),
    flaws: stripHtml5e(details.flaw ?? ""),
    exp: num(details.xp?.value ?? details.xp, 0),
    inspiration: sys.attributes?.inspiration ? 1 : 0,
    abilities,
    skills,
    proficiencylist,
    languages,
    feats: [...new Set(feats)],
    features: [...new Set(features)],
    traits: [...new Set(traits)],
    packages,
    ...(subclassItems[0] ? { subclass: str(subclassItems[0].name) } : {}),
    hitdice: { die: num(/d(\d+)/i.exec(str(classItems[0] && itemSys(classItems[0]).hitDice))?.[1], 8), total: level, used: classItems.reduce((s, c) => s + num(itemSys(c).hitDiceUsed, 0), 0) },
    hp: { total: hpMax, wounds: Math.max(0, hpMax - hpVal), ...(num(sys.attributes?.hp?.temp, 0) ? { temp: num(sys.attributes.hp.temp, 0) } : {}) },
    deathsaves: { success: num(sys.attributes?.death?.success, 0), failure: num(sys.attributes?.death?.failure, 0) },
    speed: `${num(sys.attributes?.movement?.walk, 30)} ft.`,
    inventorylist,
    coins,
    spells,
    prepared,
    notes: stripHtml5e(details.biography?.value ?? details.biography ?? ""),
  };
}
