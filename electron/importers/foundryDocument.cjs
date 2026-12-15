"use strict";
// One Foundry VTT document exported with its sheet's "Export Data" (a .json file: an Actor, an Item or a
// JournalEntry; the dnd5e system's actors and items) made a Maelstrom record:
//   JournalEntry   -> story (each text page a header and its text; Foundry's HTML kept as the record's formatted text)
//   Item           -> item (name, type, cost, weight, description; a weapon's damage and properties, armor's AC)
//   Actor npc      -> npc in the 5E NPC record's fields, each attack worded as the SRD's ("Melee Attack Roll: +4,
//                     reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.") so the tracker rolls it
//   Actor character-> a 5E character spec (one class only), built by the host from the campaign's books
// Both the current layout (system, items' activities, damage.base) and the older one (data, damage.parts) are read.
// Plain functions: the host's import (content.cjs foundryImport) and its check.
const fs = require("node:fs");
const path = require("node:path");
const { richText, actorToNpc } = require("./foundryModule.cjs");
const formattedPath = fs.existsSync(path.join(__dirname, "..", "shared", "text", "formatted.mjs"))
  ? "../shared/text/formatted.mjs"
  : "../../shared/text/formatted.mjs";
const { sanitizeFormatted, FORMATTED_TAGS, plainOf } = require(formattedPath);

const list = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : v == null ? [] : [v]);
const num = (v, d = 0) => (v === "" || v === null || v === undefined ? d : Number.isFinite(Number(v)) ? Number(v) : d);
const signed = (n) => (n >= 0 ? `+${n}` : String(n));
const mod = (score) => Math.floor((num(score, 10) - 10) / 2);
const title = (t) => String(t ?? "").replace(/\b\w/g, (c) => c.toUpperCase());
const clip = (t, max = 120) => String(t ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

const ABILITY = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };
const SKILL = { acr: "Acrobatics", ani: "Animal Handling", arc: "Arcana", ath: "Athletics", dec: "Deception", his: "History", ins: "Insight", itm: "Intimidation", inv: "Investigation", med: "Medicine", nat: "Nature", prc: "Perception", prf: "Performance", per: "Persuasion", rel: "Religion", slt: "Sleight of Hand", ste: "Stealth", sur: "Survival" };
const ITEM_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack"]);
const ACTOR_TYPES = new Set(["npc", "character", "vehicle", "group", "encounter"]);

// The document's own fields: "system" since Foundry v10, "data" before.
const sys = (doc) => (doc?.system && typeof doc.system === "object" ? doc.system : doc?.data && typeof doc.data === "object" ? doc.data : {});
// An older export, read as the current one is (its items too).
const modern = (doc) => ({ ...doc, system: sys(doc), items: list(doc.items).map((item) => ({ ...item, system: sys(item) })) });

// Foundry's rich text as the record's formatted text: its own conversion (headings, lists, links' labels), then
// every tag the record's text does not keep unwrapped (its words kept), scripts and styles dropped, and the host's
// sanitizer last.
function formatted(html) {
  const words = String(html ?? "")
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const converted = richText(words, (_uuid, label) => label || "")
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g, (tag, name) => (FORMATTED_TAGS[name.toLowerCase()] ? tag : ""))
    .replace(/&nbsp;/g, " ");
  return sanitizeFormatted(converted).trim();
}

function kindOf(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return "";
  const type = String(doc.type ?? "");
  if (Array.isArray(doc.pages) || (typeof doc.content === "string" && !doc.system && !doc.type)) return "journal";
  if (ACTOR_TYPES.has(type) || sys(doc).abilities) return "actor";
  if (type) return "item";
  return "";
}

// --- JournalEntry -> story ----------------------------------------------------------------------------------
function journalToStory(doc) {
  const problems = [];
  const blocks = [];
  const pages = Array.isArray(doc.pages) ? [...doc.pages].sort((a, b) => num(a.sort) - num(b.sort)) : [{ type: "text", name: doc.name, text: { content: doc.content } }];
  for (const page of pages) {
    const type = String(page.type ?? "text");
    if (type !== "text") {
      problems.push(`${page.name || "A page"}: a ${type} page is not brought over.`);
      continue;
    }
    if (pages.length > 1 && page.name) blocks.push({ kind: "header", text: clip(page.name) });
    const text = formatted(page.text?.content ?? page.content ?? "");
    if (text) blocks.push({ kind: "text", text });
  }
  if (!blocks.length) blocks.push({ kind: "text", text: "<p></p>" });
  return { type: "story", name: clip(doc.name) || "Imported story", data: { chapter: "", order: 0, blocks }, problems };
}

// --- Item -> item ---------------------------------------------------------------------------------------------
const PROPERTY = { ada: "Adamantine", amm: "Ammunition", fin: "Finesse", fir: "Firearm", foc: "Focus", hvy: "Heavy", lgt: "Light", lod: "Loading", mgc: "Magical", rch: "Reach", rel: "Reload", ret: "Returning", sil: "Silvered", spc: "Special", thr: "Thrown", two: "Two-Handed", ver: "Versatile" };
const WEAPON_KIND = { simpleM: "Simple Melee Weapons", simpleR: "Simple Ranged Weapons", martialM: "Martial Melee Weapons", martialR: "Martial Ranged Weapons", natural: "Natural Weapons", improv: "Improvised Weapons", siege: "Siege Weapons" };
const ARMOR_KIND = { light: "Light Armor", medium: "Medium Armor", heavy: "Heavy Armor", shield: "Shield" };
const CONSUMABLE = { potion: "Potion", scroll: "Scroll", wand: "Wand", rod: "Rod", ammo: "Adventuring Gear", food: "Adventuring Gear", poison: "Adventuring Gear", trinket: "Adventuring Gear" };
// Properties: a list (current: ["fin", "lgt"]), or a map of flags (older: { fin: true }).
const propertiesOf = (s) => (Array.isArray(s.properties) ? s.properties : Object.entries(s.properties ?? {}).filter(([, on]) => on === true).map(([key]) => key)).map(String);
const priceOf = (s) => {
  const price = s.price;
  const value = price && typeof price === "object" ? price.value : price;
  if (!(num(value) > 0)) return "";
  return `${num(value).toLocaleString("en-US")} ${String((price && typeof price === "object" && price.denomination) || "gp").toLowerCase()}`;
};
const weightOf = (s) => num(s.weight && typeof s.weight === "object" ? s.weight.value : s.weight, 0);
// A damage as dice and type ("1d8", "slashing"): the current damage.base, else the older parts' first.
function baseDamage(s) {
  const base = s.damage?.base;
  if (base && num(base.number) > 0 && num(base.denomination) > 0) return { dice: `${base.number}d${base.denomination}`, type: list(base.types)[0] ?? "", bonus: String(base.bonus ?? "") };
  const part = list(s.damage?.parts)[0];
  if (Array.isArray(part) && part[0]) return { dice: String(part[0]).replace(/\s*\+\s*@mod\b/g, "").trim(), type: String(part[1] ?? ""), bonus: /@mod/.test(String(part[0])) ? "@mod" : "" };
  return null;
}

function itemToItem(doc) {
  const item = modern(doc);
  const s = item.system;
  const problems = [];
  if (!ITEM_TYPES.has(item.type)) problems.push(`A ${item.type || "document"} is not an item Maelstrom keeps; brought over as gear.`);
  const kind = String(s.type?.value ?? s.armor?.type ?? s.consumableType ?? s.weaponType ?? "");
  const props = propertiesOf(s);
  const data = { name: clip(item.name) || "Imported item", type: "Adventuring Gear", subtype: "", cost: priceOf(s), weight: weightOf(s), rarity: s.rarity ? title(String(s.rarity).replace(/([a-z])([A-Z])/g, "$1 $2")) : "", description: formatted(s.description?.value ?? s.description ?? "") };
  if (item.type === "weapon") {
    data.type = "Weapon";
    data.subtype = WEAPON_KIND[s.type?.value ?? s.weaponType] ?? "";
    const damage = baseDamage(s);
    if (damage) data.damage = `${damage.dice} ${title(damage.type)}`.trim();
    const range = s.range && (num(s.range.value) > 0 || num(s.range.long) > 0) && (props.includes("amm") || props.includes("thr")) ? ` (Range ${num(s.range.value)}/${num(s.range.long) || num(s.range.value)})` : "";
    const versatile = s.damage?.versatile && typeof s.damage.versatile === "object" && num(s.damage.versatile.denomination) > 0 ? ` (${s.damage.versatile.number || 1}d${s.damage.versatile.denomination})` : typeof s.damage?.versatile === "string" && s.damage.versatile ? ` (${s.damage.versatile.replace(/\s*\+\s*@mod\b/g, "")})` : "";
    data.properties = props.filter((key) => PROPERTY[key] && key !== "mgc").map((key) => `${PROPERTY[key]}${key === "ver" ? versatile : key === "amm" || key === "thr" ? range : ""}`).join(", ");
    data.bonus = num(s.magicalBonus ?? s.attack?.bonus, 0);
  } else if (item.type === "equipment" && ARMOR_KIND[kind]) {
    data.type = "Armor";
    data.subtype = ARMOR_KIND[kind];
    data.ac = num(s.armor?.value, kind === "shield" ? 2 : 10);
    data.dexbonus = kind === "shield" ? "-" : kind === "heavy" ? "No" : num(s.armor?.dex, 0) > 0 ? `Max ${num(s.armor.dex)}` : kind === "medium" ? "Max 2" : "Yes";
    if (num(s.strength) > 0) data.strength = String(s.strength);
    data.stealth = props.includes("stealthDisadvantage") || s.stealth === true ? "Disadvantage" : "-";
    data.bonus = num(s.armor?.magicalBonus, 0);
  } else if (item.type === "equipment") {
    data.type = "Wondrous Item";
    data.subtype = title(kind);
  } else if (item.type === "consumable") {
    data.type = CONSUMABLE[kind] ?? "Adventuring Gear";
    if (kind === "ammo") data.subtype = "Ammunition";
  } else if (item.type === "tool") data.type = "Tools";
  else if (item.type === "loot") data.type = ["gem", "art", "treasure"].includes(kind) ? "Treasure" : "Adventuring Gear";
  if (props.includes("mgc") || (s.rarity && !/^(common|mundane|)$/i.test(String(s.rarity)))) data.ismagic = 1;
  if (props.includes("mgc") || s.attunement) data.properties = [data.properties, s.attunement ? "Requires Attunement" : ""].filter(Boolean).join(", ") || data.properties;
  if (num(s.quantity) > 1) data.count = num(s.quantity);
  for (const key of Object.keys(data)) if (data[key] === "" && !["description", "cost"].includes(key)) delete data[key];
  return { type: "item", name: data.name, data, problems };
}

// --- Actor (npc) -> npc ------------------------------------------------------------------------------------------
// The words the tracker reads for an attack (shared/dnd5e/rules.mjs npcAttacks).
const ATTACK_WORDS = /(Melee or Ranged|Melee|Ranged)\s*(?:Weapon |Spell )?Attack(?: Roll)?\s*:\s*[+-]\d+/i;
// A formula's average ("1d6 + 2" -> 5).
function average(formula) {
  let total = 0;
  for (const [, sign, count, die, flat] of String(formula).replace(/\s+/g, "").matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    const value = die ? Math.floor((num(count || 1) * (num(die) + 1)) / 2) : num(flat);
    total += sign === "-" ? -value : value;
  }
  return total;
}
// An attack worded as the SRD's, from the item's numbers (current activities or the older actionType).
function attackWords(item, actor, prof) {
  const s = item.system;
  const activities = list(s.activities);
  const attack = activities.find((a) => a.type === "attack");
  const kind = attack?.attack?.type?.value ?? { mwak: "melee", msak: "melee", rwak: "ranged", rsak: "ranged" }[s.actionType];
  if (!attack && !kind && item.type !== "weapon") return "";
  const props = propertiesOf(s);
  const ranged = kind === "ranged" || /R$/.test(String(s.type?.value ?? s.weaponType ?? ""));
  const mods = Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((k) => [k, mod(actor.system.abilities?.[k]?.value)]));
  const chosen = attack?.attack?.ability || s.ability || "";
  const key = chosen && chosen !== "none" && mods[chosen] !== undefined ? chosen : props.includes("fin") ? (mods.dex > mods.str ? "dex" : "str") : ranged ? "dex" : "str";
  const magic = num(s.magicalBonus, 0);
  const bonus = mods[key] + (attack?.attack?.flat ? 0 : prof) + num(attack?.attack?.bonus ?? s.attackBonus, 0) + magic;
  // The hit's damage: the weapon's own (with the ability's bonus) and the attack's further parts.
  const parts = [];
  const plus = (n) => (n ? ` ${n > 0 ? "+" : "-"} ${Math.abs(n)}` : "");
  const base = baseDamage(s);
  // A weapon's damage adds its ability's bonus (and its magic); other damage only when it says @mod.
  const baseBonus = (item.type === "weapon" || base?.bonus === "@mod" ? mods[key] + magic : 0) + num(base?.bonus, 0);
  if (base && attack?.damage?.includeBase !== false) parts.push({ formula: `${base.dice}${plus(baseBonus)}`, type: base.type });
  for (const part of list(attack?.damage?.parts)) if (num(part.number) > 0 && num(part.denomination) > 0) parts.push({ formula: `${part.number}d${part.denomination}${plus(num(part.bonus))}`, type: list(part.types)[0] ?? "" });
  for (const part of list(s.damage?.parts).slice(1)) if (Array.isArray(part) && part[0]) parts.push({ formula: String(part[0]).replace(/@mod/g, String(mods[key])), type: String(part[1] ?? "") });
  const reach = num(s.range?.reach, 0) || (props.includes("rch") ? 10 : 5);
  const where = ranged ? `range ${num(s.range?.value, 30)}${num(s.range?.long) ? `/${num(s.range.long)}` : ""} ft.` : `reach ${reach} ft.`;
  const hit = parts.length ? parts.map((part, index) => `${index ? "plus " : ""}${average(part.formula)} (${part.formula}) ${title(part.type)} damage`.replace(/\s+damage$/, " damage").replace(/\)\s+damage/, ") damage")).join(" ") : "";
  return `${ranged ? "Ranged" : "Melee"} Attack Roll: ${signed(bonus)}, ${where}${hit ? ` Hit: ${hit}.` : ""}`;
}

function npcToNpc(doc) {
  const actor = modern(doc);
  const problems = [];
  const data = actorToNpc(actor, () => "", () => true);
  delete data.picture;
  delete data.token;
  // A proficient save: its proficiency bonus over the ability's (the 5E NPC's savemodifier, which its saves roll with).
  const profBonus = Math.max(2, Math.floor((Math.max(1, num(actor.system.details?.cr, 1)) - 1) / 4) + 2);
  for (const [key, stat] of Object.entries(ABILITY)) if (data.abilities?.[stat]) data.abilities[stat].savemodifier = num(actor.system.abilities?.[key]?.proficient, 0) > 0 ? profBonus : 0;
  data.name = clip(data.name) || "Imported creature";
  if (data.text) data.text = formatted(data.text);
  // Each attack in the SRD's words, ahead of the item's own text where that text does not say it already.
  for (const item of actor.items) {
    const words = attackWords(item, actor, profBonus);
    if (!words) continue;
    const row = ["actions", "bonusactions", "reactions", "legendaryactions", "lairactions", "traits"].map((group) => Object.values(data[group] ?? {}).find((entry) => entry.name === item.name)).find(Boolean);
    // An item with no words of its own: the attack alone (not the importer's stand-in line after it).
    const own = plainOf(String(item.system?.description?.value ?? "")).trim();
    if (row && !ATTACK_WORDS.test(row.desc ?? "")) row.desc = own ? [words, row.desc].filter(Boolean).join(" ") : words;
    else if (!row) {
      data.actions ??= {};
      data.actions[`id-${String(Object.keys(data.actions).length + 1).padStart(5, "0")}`] = { name: item.name, desc: words };
    }
  }
  // Links left in the entries' words (Foundry's @UUID enricher): their labels.
  for (const group of ["traits", "actions", "bonusactions", "reactions", "legendaryactions", "lairactions"])
    for (const row of Object.values(data[group] ?? {})) row.desc = String(row.desc ?? "").replace(/@UUID\[[^\]]+\]\{([^}]*)\}/g, "$1").replace(/@UUID\[([^\]]+)\]/g, (_, uuid) => String(uuid).split(".").pop() ?? "");
  // An AC dnd5e works out on screen (not flat): the armour worn and a shield, else 10 + Dexterity.
  const ac = actor.system.attributes?.ac ?? {};
  if (!num(ac.flat) && !num(ac.value)) {
    const dex = mod(actor.system.abilities?.dex?.value);
    const kindOfArmor = (item) => String(item.system.type?.value ?? item.system.armor?.type ?? "");
    const worn = actor.items.filter((item) => item.type === "equipment" && item.system.equipped !== false);
    const armor = worn.find((item) => ["light", "medium", "heavy"].includes(kindOfArmor(item)));
    const shield = worn.filter((item) => kindOfArmor(item) === "shield").reduce((sum, item) => sum + num(item.system.armor?.value, 2) + num(item.system.armor?.magicalBonus, 0), 0);
    if (armor) {
      const kind = kindOfArmor(armor);
      const cap = kind === "medium" ? num(armor.system.armor?.dex, 0) || 2 : num(armor.system.armor?.dex, 0) || 99;
      const dexBonus = kind === "heavy" ? 0 : Math.min(dex, cap);
      data.ac = num(armor.system.armor?.value, 10) + num(armor.system.armor?.magicalBonus, 0) + dexBonus + shield;
      data.actext = `(${[armor.name, shield ? "shield" : ""].filter(Boolean).join(", ").toLowerCase()})`;
    } else {
      data.ac = 10 + dex + shield;
      if (!shield) problems.push("Armor Class: 10 + Dexterity (the export names no armour; check it).");
    }
  }
  return { type: "npc", name: data.name, data, problems };
}

// --- Actor (character) -> a 5E character spec -----------------------------------------------------------------
// Simple only: one class (no multiclass), its subclass, species and background by name; scores as Foundry has them;
// the gear by name with its count (the books' own items, else the item as exported); coins; spells by name.
function characterSpec(doc) {
  const actor = modern(doc);
  const s = actor.system;
  const classes = actor.items.filter((item) => item.type === "class");
  if (classes.length !== 1) throw new Error(classes.length ? `${actor.name} has ${classes.length} classes: a multiclass character is not imported (only a character of one class is).` : `${actor.name} has no class: only a character of one class is imported.`);
  const klass = classes[0];
  const named = (type) => actor.items.find((item) => item.type === type)?.name ?? "";
  const gear = actor.items.filter((item) => ITEM_TYPES.has(item.type) && item.type !== "class").map((item) => ({ name: clip(item.name), count: Math.max(1, Math.round(num(item.system.quantity, 1))), item: itemToItem(item).data }));
  const coins = Object.fromEntries(Object.entries(s.currency ?? {}).filter(([, amount]) => num(amount) > 0).map(([coin, amount]) => [coin.toUpperCase(), Math.round(num(amount))]));
  return {
    name: clip(actor.name) || "Imported character",
    class: clip(klass.name),
    level: Math.max(1, Math.min(20, Math.round(num(klass.system.levels, 1)))),
    subclass: named("subclass"),
    species: named("race") || named("species"),
    background: named("background"),
    scores: Object.fromEntries(Object.entries(ABILITY).map(([key, stat]) => [stat, Math.round(num(s.abilities?.[key]?.value, 10))])),
    gear,
    coins,
    spells: actor.items.filter((item) => item.type === "spell").map((item) => clip(item.name)),
    // Foundry's skills (1 proficient, 2 expertise, 0.5 half) and hit points, laid on the built sheet.
    skillProfs: Object.fromEntries(
      Object.entries(s.skills ?? {})
        .filter(([key]) => SKILL[key])
        .map(([key, row]) => {
          const val = num(row?.value, 0);
          return [SKILL[key], val === 0.5 ? 0.5 : Math.round(val)];
        }),
    ),
    hpMax: Math.round(num(s.attributes?.hp?.max, 0)),
    alignment: clip(s.details?.alignment ?? "", 40),
    notes: plainOf(formatted(s.details?.biography?.value ?? "")).slice(0, 8000),
  };
}

// The JSON text of an export: { kind: "story" | "item" | "npc", record: { type, name, data }, problems } or
// { kind: "character", spec }.
function fromFoundry(input) {
  let doc = input;
  if (typeof input === "string") {
    try {
      doc = JSON.parse(input);
    } catch {
      throw new Error("That is not a Foundry export: the file is not JSON.");
    }
  }
  const kind = kindOf(doc);
  // An Actor or Item of another Foundry system (pf2e, swade...) is not read as dnd5e's.
  const system = String(doc?._stats?.systemId ?? "");
  if (kind && kind !== "journal" && system && system !== "dnd5e") throw new Error(`That is a ${system} export: only the dnd5e system's actors and items are imported (journals from any system).`);
  if (kind === "journal") {
    const { problems, ...record } = journalToStory(doc);
    return { kind: "story", record, problems };
  }
  if (kind === "item") {
    if (doc.type === "spell" || doc.type === "feat" || doc.type === "class" || doc.type === "subclass" || doc.type === "background" || doc.type === "race") throw new Error(`A Foundry ${doc.type} is not imported (an Item that is gear: weapon, equipment, consumable, tool, loot or container).`);
    const { problems, ...record } = itemToItem(doc);
    return { kind: "item", record, problems };
  }
  if (kind === "actor") {
    if (doc.type === "character") return { kind: "character", spec: characterSpec(doc), problems: [] };
    if (doc.type && doc.type !== "npc") throw new Error(`A Foundry ${doc.type} actor is not imported (an npc or a character).`);
    const { problems, ...record } = npcToNpc(doc);
    return { kind: "npc", record, problems };
  }
  throw new Error("That is not a Foundry export of an Actor, Item or JournalEntry.");
}

module.exports = { fromFoundry, formatted, kindOf };
