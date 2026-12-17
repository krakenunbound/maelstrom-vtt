"use strict";
// A Foundry VTT module (an installed folder in Foundry's Data/modules, or its .zip) made a Maelstrom pack
// (.kpack): what a GM bought for Foundry comes with them. Its compendium packs (LevelDB, read without Foundry)
// give the records, an Adventure's contents unpacked:
//   Scene        -> image (a map): its Foundry scene kept whole (walls, doors, lights, sounds, notes, tiles,
//                   regions, floors), read by the table as an Adventure Bundler scene is (fgMaps imageScene)
//   JournalEntry -> encounter (story), a record per page, in the journal's order
//   Actor (npc)  -> npc in the 5E sheet's fields; (character) -> npc too, for now
//   Item         -> item
//   RollTable    -> tables
// Media keep their paths in the module (modules/<id>/images/x.webp -> images/x.webp), the pack's own files.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { unzipSync } = require("fflate");
const { modulePacks } = require("./foundryPack.cjs");
const { adapterFor, convertSystemDoc } = require("./foundrySystems.cjs");

const SYSTEM_RULESET = { dnd5e: "5E", D35E: "3.5E", ars: "2E", pf2e: "PF2E", pf1: "PFRPG", pf1e: "PFRPG", ose: "OSE", "castles-and-crusades": "SiegeCore", siegecore: "SiegeCore", cnc: "SiegeCore", swade: "SWADE", "cyberpunk-red-core": "CPRED", mgt2e: "MGT2", twodsix: "MGT2", cairn: "Cairn", "foundry-ironsworn": "Ironsworn", "foundry-starforged": "Starforged", starforged: "Starforged", "fate-core-official": "Fate Core", ModularFate: "Fate Core", "blades-in-the-dark": "Forged in the Dark", basicfantasyrpg: "Basic Fantasy" };

const slug = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "x";
const stripTags = (html) => String(html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();

// A module given as a folder or a zip: its folder (a zip is unpacked to a temporary folder first).
function moduleFolder(source) {
  if (fs.statSync(source).isDirectory()) return { folder: source, done: () => undefined };
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "maelstrom-foundry-"));
  const resolvedRoot = path.resolve(folder) + path.sep;
  let totalBytes = 0;
  let entryCount = 0;
  try {
    const files = unzipSync(new Uint8Array(fs.readFileSync(source)), {
      filter: (entry) => {
        entryCount += 1;
        if (entryCount > 50000) throw new Error("Foundry zip exceeds maximum entry count (50,000).");
        totalBytes += entry.originalSize || 0;
        if (totalBytes > 2 * 1024 * 1024 * 1024) throw new Error("Foundry zip exceeds maximum uncompressed size (2 GiB).");
        const clean = entry.name.replaceAll("\\", "/");
        if (clean.startsWith("/") || /^[a-zA-Z]:/.test(clean) || clean.split("/").includes("..")) {
          throw new Error(`Unsafe archive path in Foundry zip: ${entry.name}`);
        }
        return !entry.name.endsWith("/");
      },
    });
    for (const [name, bytes] of Object.entries(files)) {
      if (name.endsWith("/")) continue;
      const clean = name.replaceAll("\\", "/");
      const target = path.resolve(folder, clean);
      if (!target.startsWith(resolvedRoot)) throw new Error(`Archive path escapes extraction folder: ${name}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }
    const findManifestFile = (dir) => {
      try {
        const hit = fs.readdirSync(dir).find((n) => n.toLowerCase() === "module.json");
        return hit ? path.join(dir, hit) : "";
      } catch {
        return "";
      }
    };
    // A zip of the module's folder: the folder with module.json in it (case-insensitive).
    const inner = findManifestFile(folder)
      ? folder
      : fs
          .readdirSync(folder, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => path.join(folder, e.name))
          .find((p) => Boolean(findManifestFile(p)));
    if (!inner) throw new Error("That zip holds no Foundry module (no module.json).");
    return { folder: inner, done: () => fs.rmSync(folder, { recursive: true, force: true }) };
  } catch (err) {
    fs.rmSync(folder, { recursive: true, force: true });
    throw err;
  }
}

// Foundry's inline rolls as Maelstrom's (shared/text/inlineRolls.mjs draws "[[/r 1d20+3 #Label]]" as a roll chip):
// [[/r 1d20]], [[/gmr 2d6 # flavour]]{Label}, [[1d4+1]], @Roll[1d6]{Label}. A formula with Foundry's data in it
// (@abilities.str.mod) has no numbers here: its label, or its words.
// The same characters inlineRolls.mjs's FORMULA takes: a formula it would not draw stays words.
const ROLL_FORMULA = /^[\d\s+\-dkhlx!rocsfmina%<>=]+$/i;
function inlineRoll(formula, label = "") {
  const [dice, flavour = ""] = String(formula ?? "").split("#");
  const words = String(label || flavour).trim();
  const clean = dice.trim();
  if (!clean || !ROLL_FORMULA.test(clean) || !/d/i.test(clean)) return words || clean;
  return `[[/r ${clean}${words ? ` #${words}` : ""}]]`;
}
// dnd5e's enrichers as actionLinks.mjs reads them: "[[/save dex 15]]", "[[/damage 2d6 fire]]". Their key=value
// form ([[/save ability=dex dc=15]], [[/check skill=perception dc=12]], [[/damage formula=2d6 type=fire]]) is
// written that way; one with nothing to roll (an activity's: [[/damage activity=x]]) is its label or words.
function actionLink(command, args, label = "") {
  const kind = command.toLowerCase() === "healing" ? "heal" : command.toLowerCase();
  const named = Object.fromEntries([...String(args).matchAll(/(\w+)=(\S+)/g)].map((m) => [m[1].toLowerCase(), m[2]]));
  const loose = String(args).replace(/\w+=\S+/g, " ").trim().split(/\s+/).filter(Boolean);
  const tail = label ? `{${label}}` : "";
  if (kind === "award") return `[[/award ${String(args).trim()}]]${tail}`;
  if (kind === "damage" || kind === "heal") {
    const formula = named.formula ?? loose.find((word) => /d\d/i.test(word) && ROLL_FORMULA.test(word));
    if (!formula || !ROLL_FORMULA.test(formula)) return label || "";
    const type = named.type ?? loose.find((word) => /^[a-z]+$/i.test(word) && !/^(average|extended)$/i.test(word)) ?? "";
    return `[[/${kind} ${formula}${type ? ` ${type}` : ""}]]${tail}`;
  }
  const word = (named.skill ?? named.ability ?? loose.find((w) => /^[a-z]+$/i.test(w) && !/^passive$/i.test(w)) ?? "").split(/[|,]/)[0];
  const dc = named.dc ?? loose.find((w) => /^\d+$/.test(w)) ?? "";
  if (!word) return label || (dc ? `DC ${dc}` : "");
  // A passive check ([[/check ins dc=14 passive]]) says so beside its button.
  const passive = loose.some((w) => /^passive$/i.test(w)) ? " (passive)" : "";
  return `[[/${kind} ${word}${/^\d+$/.test(dc) ? ` ${dc}` : ""}]]${tail}${passive}`;
}

// Foundry's Rich Text as the small markup Maelstrom's records keep (p, h, b, i, u, list, table, frame, link).
// link(uuid, label): a link's markup; picture(src, alt): an <img>'s (a picture link), "" when it is not the module's.
function richText(html, link, picture = () => "") {
  let text = String(html ?? "");
  // @UUID[Compendium.mod.pack.Type.id]{Label} and @UUID[JournalEntry.id.JournalEntryPage.id]{Label}: links; the
  // older @Actor[id]{Label}, @JournalEntry[id], @Compendium[mod.pack.id]{Label} too.
  text = text.replace(/@UUID\[([^\]]+)\](?:\{([^}]*)\})?/g, (_, uuid, label) => link(uuid, label));
  text = text.replace(/@(Actor|Item|JournalEntry|RollTable|Scene|Compendium)\[([^\]]+)\](?:\{([^}]*)\})?/g, (_, kind, id, label) => link(kind === "Compendium" ? `Compendium.${id}` : `${kind}.${id}`, label));
  text = text.replace(/@Roll\[([^\]]+)\](?:\{([^}]*)\})?/g, (_, formula, label) => inlineRoll(formula, label));
  text = text.replace(/\[\[\/(?:r|roll|gmr|br|sr|pr|publicroll|gmroll|blindroll|selfroll)\s+([^\]]+?)\]\](?:\{([^}]*)\})?/g, (_, formula, label) => inlineRoll(formula, label));
  // dnd5e's checks, saves, damage, healing and awards stay as Foundry wrote them: Maelstrom draws them as buttons
  // (shared/text/actionLinks.mjs).
  text = text.replace(/\[\[([^\]]+)\]\](?:\{([^}]*)\})?/g, (whole, inner, label) => {
    // (and the rolls just made: "[[/r 1d20 #Luck]]")
    if (/^\s*\/r\b/i.test(inner)) return whole;
    const action = /^\s*\/(check|save|skill|damage|heal|healing|award)\b\s*(.*)$/i.exec(inner);
    if (action) return actionLink(action[1], action[2], label);
    if (/^\s*\//.test(inner) || /^\s*lookup\b/i.test(inner)) return label || inner.replace(/^\s*\/\w+\s*/, "").replace(/^\s*lookup\s+/i, "");
    return inlineRoll(inner, label);
  });
  // A picture in the text: a link to it (Maelstrom's records keep pictures as links, as Fantasy Grounds' do).
  text = text.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = /\bsrc\s*=\s*"([^"]*)"|\bsrc\s*=\s*'([^']*)'/i.exec(tag);
    const alt = /\b(?:alt|title)\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? "";
    return src ? picture(src[1] ?? src[2] ?? "", alt) : "";
  });
  text = text
    .replace(/<h[1-6][^>]*>/gi, "<h>").replace(/<\/h[1-6]>/gi, "</h>")
    .replace(/<(strong)\b[^>]*>/gi, "<b>").replace(/<\/strong>/gi, "</b>")
    .replace(/<(em)\b[^>]*>/gi, "<i>").replace(/<\/em>/gi, "</i>")
    .replace(/<(ul|ol)\b[^>]*>/gi, "<list>").replace(/<\/(ul|ol)>/gi, "</list>")
    .replace(/<(blockquote|aside)\b[^>]*>/gi, "<frame>").replace(/<\/(blockquote|aside)>/gi, "</frame>")
    .replace(/<section\b[^>]*class="[^"]*(boxed|read-aloud|readaloud)[^"]*"[^>]*>/gi, "<frame>")
    .replace(/<th\b[^>]*>/gi, "<td><b>").replace(/<\/th>/gi, "</b></td>")
    .replace(/<(thead|tbody|tfoot|colgroup|col|figure|figcaption|div|span|section|article|header|footer)\b[^>]*>/gi, "")
    .replace(/<\/(thead|tbody|tfoot|colgroup|col|figure|figcaption|div|span|section|article|header|footer)>/gi, "")
    .replace(/<(p|li|tr|td|table|b|i|u|h|list|frame)\b[^>]*>/gi, "<$1>")
    .replace(/<hr\b[^>]*>/gi, "");
  // A picture's paragraph break left empty paragraphs behind.
  return text.replace(/<p>\s*<\/p>/g, "").trim();
}

// --- dnd5e actors and items ---------------------------------------------------------------------------
const ABILITY = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };
const SIZE = { tiny: "Tiny", sm: "Small", med: "Medium", lg: "Large", huge: "Huge", grg: "Gargantuan" };
const SKILL = { acr: "Acrobatics", ani: "Animal Handling", arc: "Arcana", ath: "Athletics", dec: "Deception", his: "History", ins: "Insight", itm: "Intimidation", inv: "Investigation", med: "Medicine", nat: "Nature", prc: "Perception", prf: "Performance", per: "Persuasion", rel: "Religion", slt: "Sleight of Hand", ste: "Stealth", sur: "Survival" };
const crText = (cr) => (cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : cr == null ? "" : String(cr));
const CR_XP = { 0: 10, 0.125: 25, 0.25: 50, 0.5: 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000, 24: 62000, 25: 75000, 26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000 };
const mod = (score) => Math.floor((Number(score) - 10) / 2);
const signed = (n) => (n >= 0 ? `+${n}` : String(n));
const list = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : v == null ? [] : [v]);
const traitList = (trait) => [...list(trait?.value), ...(trait?.custom ? String(trait.custom).split(";").map((s) => s.trim()).filter(Boolean) : [])].join(", ");

// dnd5e's live text (2024 statblocks): Foundry fills these in on screen from the creature's numbers; the pack
// keeps the words a book prints. ctx: { actor, item, prof, mods }.
const TITLE = (t) => String(t ?? "").replace(/\b\w/g, (c) => c.toUpperCase());
function damageText(parts, ctx, mod) {
  return parts.map((part) => {
    const number = Number(part.number) || 0;
    const den = Number(part.denomination) || 0;
    const bonusRaw = String(part.bonus ?? "").trim();
    const bonus = bonusRaw === "@mod" ? mod : Number(bonusRaw) || 0;
    const average = Math.floor((number * (den + 1)) / 2) + bonus;
    const dice = number && den ? `${number}d${den}` : "";
    const formula = [dice, bonus ? `${bonus > 0 ? "+" : "-"} ${Math.abs(bonus)}` : ""].filter(Boolean).join(" ");
    return `${average} (${formula || average}) ${TITLE(list(part.types)[0] ?? "")} damage`.replace(/\s+damage$/, " damage");
  }).join(" plus ");
}
function enrich(html, ctx) {
  const { actor, item, prof, mods } = ctx;
  const sys = item?.system ?? {};
  const activities = list(sys.activities);
  const activityOf = (id) => (id ? activities.find((a) => a._id === id) : null) ?? activities.find((a) => a.type === "attack" || a.type === "save") ?? activities[0] ?? {};
  const meleeRanged = String(sys.type?.value ?? "").toLowerCase();
  const ranged = /r$|ranged/.test(meleeRanged) || Number(sys.range?.value) > 0 && !sys.range?.reach;
  const props = list(sys.properties);
  const attackAbility = (act) => act?.attack?.ability || (props.includes("fin") ? (mods.dex > mods.str ? "dex" : "str") : ranged ? "dex" : "str");
  const attack = activities.find((a) => a.type === "attack");
  const abilityKey = attackAbility(attack);
  const mod = mods[abilityKey] ?? 0;
  const parts = () => {
    const act = attack ?? activityOf();
    const base = act?.damage?.includeBase !== false && sys.damage?.base?.number ? [{ ...sys.damage.base, bonus: sys.damage.base.bonus || "@mod" }] : [];
    return [...base, ...list(act?.damage?.parts)];
  };
  const saveDc = (act) => {
    const dc = act?.save?.dc ?? {};
    if (Number(dc.value) > 0 && !dc.formula) return Number(dc.value);
    const key = dc.calculation && dc.calculation !== "spellcasting" ? dc.calculation : actor.system?.attributes?.spellcasting || "con";
    return 8 + prof + (mods[key] ?? 0);
  };
  return String(html ?? "")
    .replace(/&(?:amp;)?Reference\[([^\]\s]+)[^\]]*\](?:\{([^}]*)\})?/g, (_, name, label) => label || TITLE(name))
    .replace(/\[\[([^\]]+)\]\](?:\{([^}]*)\})?/g, (whole, inner, label) => {
      if (label) return label;
      const words = inner.trim();
      const act = activityOf(/activity=(\S+)/.exec(words)?.[1]);
      if (/^\/attack\b/.test(words)) {
        const bonus = mod + prof + (Number(attack?.attack?.bonus) || 0);
        const reach = Number(sys.range?.reach) || 5;
        return ranged ? `Ranged Attack Roll: ${signed(bonus)}, range ${sys.range?.value ?? 30}${sys.range?.long ? `/${sys.range.long}` : ""} ft` : `Melee Attack Roll: ${signed(bonus)}, reach ${reach} ft`;
      }
      // A save ("[[/save activity=x]]", "[[/save dex 15]]"): its DC and ability, as a book prints it.
      if (/^\/save\b/.test(words)) {
        const given = /^\/save\s+(str|dex|con|int|wis|cha)\w*(?:\s+(?:dc\s*)?(\d+))?/i.exec(words);
        // A save whose activity the item does not hold: no numbers made up.
        if (!given && !act?.save) return "";
        const ability = given?.[1]?.toLowerCase() ?? list(act?.save?.ability)[0] ?? "";
        const name = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" }[ability] ?? "";
        return `DC ${given?.[2] ?? saveDc(act)}${name ? ` ${name}` : ""}`;
      }
      if (/^\/damage\b/.test(words)) {
        const all = act?.type === "save" ? list(act.damage?.parts) : parts();
        const text = damageText(all, ctx, mod);
        // The book's own words follow a short one ("[[/damage average]] damage"): not said twice.
        return /extended/.test(words) && act?.type !== "save" ? `Hit: ${text}` : text.replace(/ damage$/, "");
      }
      if (/^\/item\s+\.?(\S+)/.test(words)) {
        const id = /^\/item\s+\.?(\S+)/.exec(words)[1];
        return (actor.items ?? []).find((i) => i._id === id)?.name ?? id;
      }
      if (/^lookup\s+@name/.test(words)) return /lowercase/.test(words) ? String(actor.name).toLowerCase() : actor.name;
      if (/^lookup\s+@save\.dc/.test(words)) return String(saveDc(act));
      if (/^lookup\s+@range\.value/.test(words)) return String(act?.range?.value ?? sys.range?.value ?? 5);
      const passive = /^lookup\s+@skills\.(\w+)\.passive/.exec(words);
      if (passive) {
        const skill = actor.system?.skills?.[passive[1]] ?? {};
        return String(10 + (mods[skill.ability ?? "str"] ?? 0) + Math.round((Number(skill.value) || 0) * prof));
      }
      // Any other lookup: a field of the attack, the item or the creature (@target.affects.special, @activation.condition).
      const field = /^lookup\s+@([\w.]+)/.exec(words);
      if (field) {
        const at = (root) => field[1].split(".").reduce((v, k) => (v == null ? v : v[k]), root);
        const found = [at(act), at(sys), at(actor.system)].find((v) => v != null && typeof v !== "object" && String(v) !== "");
        return found == null ? "" : String(found);
      }
      const roll = /^\/(?:r|roll|gmr|br|sr|pr|publicroll)\s+(.+)$/.exec(words);
      if (roll) return inlineRoll(roll[1]);
      if (ROLL_FORMULA.test(words) && /d/i.test(words)) return inlineRoll(words);
      return words.replace(/^lookup\s+/, "");
    });
}

function parseCrNumber(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const s = String(raw ?? "").trim();
  if (!s) return 0;
  const frac = /^(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (frac && Number(frac[2]) > 0) return Number(frac[1]) / Number(frac[2]);
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function actorToNpc(actor, media, placeholder = () => false, link = (uuid, label) => label || "", inText = () => "") {
  const s = actor.system ?? {};
  const abilities = {};
  for (const [key, name] of Object.entries(ABILITY)) {
    const score = Number(s.abilities?.[key]?.value ?? 10);
    abilities[name] = { score, bonus: mod(score) };
  }
  const crVal = parseCrNumber(s.details?.cr);
  const prof = Math.max(2, Math.floor((Math.max(1, crVal || 1) - 1) / 4) + 2);
  const dex = abilities.dexterity.bonus;
  const ac = Number(s.attributes?.ac?.flat ?? s.attributes?.ac?.value) || 10 + dex;
  const move = s.attributes?.movement ?? {};
  const units = move.units || "ft";
  const speed = ["walk", "burrow", "climb", "fly", "swim"].filter((k) => Number(move[k]) > 0).map((k) => (k === "walk" ? `${move[k]} ${units}.` : `${k} ${move[k]} ${units}.`)).join(", ") + (move.hover ? " (hover)" : "");
  const senseBits = ["darkvision", "blindsight", "tremorsense", "truesight"].filter((k) => Number(s.attributes?.senses?.[k]) > 0).map((k) => `${k} ${s.attributes.senses[k]} ${s.attributes.senses.units || "ft"}.`);
  const wis = abilities.wisdom.bonus;
  const perception = s.skills?.prc;
  const passive = 10 + wis + (perception?.value ? Math.round(Number(perception.value) * prof) : 0);
  const skills = Object.entries(s.skills ?? {}).filter(([, v]) => Number(v?.value) > 0).map(([k, v]) => `${SKILL[k] ?? k} ${signed(mod(s.abilities?.[v.ability]?.value ?? 10) + Math.round(Number(v.value) * prof))}`).join(", ");
  const saves = Object.entries(s.abilities ?? {}).filter(([, v]) => Number(v?.proficient) > 0).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} ${signed(mod(v.value) + prof)}`).join(", ");
  const groups = { actions: {}, bonusactions: {}, reactions: {}, legendaryactions: {}, traits: {}, lairactions: {} };
  let n = 0;
  for (const item of actor.items ?? []) {
    if (!["weapon", "feat", "consumable", "equipment"].includes(item.type) || (item.type === "equipment" && !list(item.system?.activities).length)) continue;
    const activation = list(item.system?.activities)[0]?.activation?.type ?? item.system?.activation?.type ?? "";
    const group = activation === "bonus" ? "bonusactions" : activation === "reaction" ? "reactions" : activation === "legendary" ? "legendaryactions" : activation === "lair" ? "lairactions" : activation === "action" || item.type === "weapon" ? "actions" : "traits";
    const mods = Object.fromEntries(Object.keys(ABILITY).map((k) => [k, mod(s.abilities?.[k]?.value ?? 10)]));
    let desc = stripTags(enrich(item.system?.description?.value, { actor, item, prof, mods }));
    if (!desc && item.type === "weapon") {
      const attack = list(item.system?.activities).find((a) => a.type === "attack");
      const ability = item.system?.properties?.includes?.("fin") ? Math.max(abilities.strength.bonus, dex) : item.system?.type?.value?.includes?.("R") ? dex : abilities.strength.bonus;
      const parts = list(item.system?.damage?.base ? [item.system.damage.base] : []).map((d) => `${d.number ?? 1}d${d.denomination ?? 6}${ability ? ` + ${ability}` : ""} ${list(d.types)[0] ?? ""}`.trim());
      desc = `${attack ? "Weapon Attack" : "Attack"}: ${signed(ability + prof)} to hit. Hit: ${parts.join(" plus ") || "damage as the weapon"}.`;
    }
    groups[group][`id-${String(++n).padStart(5, "0")}`] = { name: item.name, desc };
  }
  const data = {
    name: actor.name,
    abilities,
    ac,
    hp: Number(s.attributes?.hp?.max ?? s.attributes?.hp?.value ?? 1),
    hd: s.attributes?.hp?.formula ? `(${s.attributes.hp.formula})` : "",
    speed: speed || "30 ft.",
    senses: [...senseBits, `passive Perception ${passive}`].join(", "),
    languages: traitList(s.traits?.languages),
    cr: crText(crVal || s.details?.cr),
    xp: CR_XP[crVal] ?? 0,
    size: SIZE[s.traits?.size] ?? "Medium",
    type: [s.details?.type?.value, s.details?.type?.subtype ? `(${s.details.type.subtype})` : ""].filter(Boolean).join(" "),
    alignment: s.details?.alignment ?? "",
    skills,
    savingthrows: saves,
    damageimmunities: traitList(s.traits?.di),
    damageresistances: traitList(s.traits?.dr),
    damagevulnerabilities: traitList(s.traits?.dv),
    conditionimmunities: traitList(s.traits?.ci),
    text: richText(s.details?.biography?.value ?? "", link, inText),
    ...Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, Object.keys(v).length ? v : undefined]).filter(([, v]) => v)),
  };
  // A picture three or more creatures share is a placeholder (MAD's FoundryToken disc): Maelstrom's own creature art instead.
  const picture = placeholder(actor.img) ? "" : media(actor.img);
  const token = placeholder(actor.prototypeToken?.texture?.src) ? "" : media(actor.prototypeToken?.texture?.src);
  if (picture) data.picture = picture;
  if (token) data.token = token;
  return data;
}

const ITEM_TYPE = { weapon: "Weapon", equipment: "Armor", consumable: "Adventuring Gear", tool: "Tools", loot: "Treasure", container: "Adventuring Gear", backpack: "Adventuring Gear" };
function itemData(item, media, link, inText = () => "") {
  const s = item.system ?? {};
  const price = s.price?.value ? `${s.price.value} ${s.price.denomination || "gp"}` : "";
  const data = { name: item.name, type: ITEM_TYPE[item.type] ?? "Adventuring Gear", subtype: s.type?.value ?? "", cost: price, weight: Number(s.weight?.value ?? s.weight ?? 0) || 0, description: richText(s.description?.value, link, inText), rarity: s.rarity ?? "" };
  if (s.properties?.includes?.("mgc") || (s.rarity && s.rarity !== "common")) data.ismagic = 1;
  const picture = media(item.img);
  if (picture) data.picture = picture;
  return data;
}

// dnd5e spells as Maelstrom's 5E spell records (the fields games/srd-5e's spells keep).
const SCHOOL = { abj: "Abjuration", con: "Conjuration", div: "Divination", enc: "Enchantment", evo: "Evocation", ill: "Illusion", nec: "Necromancy", trs: "Transmutation" };
const ACTIVATION = { action: "action", bonus: "bonus action", reaction: "reaction", minute: "minute", hour: "hour", day: "day", legendary: "legendary action", special: "special" };
const DURATION = { inst: "Instantaneous", perm: "Until dispelled", spec: "Special", round: "round", turn: "turn", minute: "minute", hour: "hour", day: "day", month: "month", year: "year" };
const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;
function spellData(item, media, link, picture) {
  const s = item.system ?? {};
  const props = new Set(list(s.properties).map(String));
  const old = s.components ?? {};
  const has = (key, short) => props.has(key) || old[key] === true || props.has(short);
  const activation = s.activation?.type ? s.activation : list(s.activities)[0]?.activation ?? {};
  const word = ACTIVATION[activation.type] ?? String(activation.type ?? "");
  const castingtime = word ? (["action", "bonus action", "reaction"].includes(word) ? `${Number(activation.value) > 1 ? activation.value : 1} ${word}` : ["minute", "hour", "day"].includes(word) ? plural(Number(activation.value) || 1, word) : TITLE(word)) : "";
  const r = s.range ?? {};
  const range = r.units === "self" ? "Self" : r.units === "touch" ? "Touch" : r.units === "spec" ? "Special" : r.units === "any" ? "Unlimited" : r.value ? `${r.value} ${r.units === "mi" ? (Number(r.value) === 1 ? "mile" : "miles") : "feet"}` : "";
  const d = s.duration ?? {};
  const time = ["inst", "perm", "spec"].includes(d.units) ? DURATION[d.units] : d.units ? plural(Number(d.value) || 1, DURATION[d.units] ?? d.units) : "";
  const concentration = has("concentration") || props.has("concentration");
  const materials = String(s.materials?.value ?? "").trim();
  const components = [has("vocal", "V") ? "V" : "", has("somatic", "S") ? "S" : "", has("material", "M") ? `M${materials ? ` (${materials})` : ""}` : ""].filter(Boolean).join(", ");
  const data = {
    name: item.name,
    level: Number(s.level) || 0,
    school: SCHOOL[s.school] ?? TITLE(s.school ?? ""),
    castingtime,
    range,
    components,
    duration: concentration && time ? `Concentration, up to ${time}` : time,
    ritual: has("ritual") ? 1 : 0,
    description: richText(s.description?.value, link, picture),
    __category: Number(s.level) ? `Level ${s.level}` : "Cantrips",
  };
  const pic = media(item.img);
  if (pic) data.picture = pic;
  return data;
}
// dnd5e features (feats, class and creature features) as feat records (name, prerequisite, text).
const FEATURE_KIND = { feat: "Feats", class: "Class Features", subclass: "Class Features", race: "Racial Traits", background: "Background Features", monster: "Creature Features", supernaturalGift: "Supernatural Gifts", enchantment: "Enchantments" };
function featData(item, media, link, picture) {
  const s = item.system ?? {};
  const kind = s.type?.value ?? "";
  const data = { name: item.name, prerequisite: String(s.requirements ?? s.prerequisites?.items?.join?.(", ") ?? "").trim(), text: richText(s.description?.value, link, picture), __category: FEATURE_KIND[kind] ?? "Features" };
  if (!data.prerequisite) delete data.prerequisite;
  // A feat's category, as the 5E wizard offers feats by it (General, Origin, Fighting Style, Epic Boon).
  const category = { general: "General", origin: "Origin", fightingStyle: "Fighting Style", epicBoon: "Epic Boon" }[s.type?.subtype];
  if (category) data.category = category;
  const pic = media(item.img);
  if (pic) data.picture = pic;
  return data;
}

// A dnd5e character actor as a book's pregenerated character (pregencharsheet), in Fantasy Grounds 5E's character
// sheet fields: the 5E character wizard takes it whole (shared/dnd5e/fgcharacter.mjs reads it, rules.derive works
// out its numbers).
const COINS = ["pp", "gp", "ep", "sp", "cp"];
const GEAR = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack"]);
function characterSheet(actor, media, link) {
  const s = actor.system ?? {};
  const items = actor.items ?? [];
  const rows = (array) => Object.fromEntries(array.map((row, index) => [`id-${String(index + 1).padStart(5, "0")}`, row]));
  const classes = items.filter((item) => item.type === "class");
  const subclassOf = (cls) => items.find((item) => item.type === "subclass" && (item.system?.classIdentifier ?? "") === (cls.system?.identifier ?? slug(cls.name)))?.name ?? "";
  const named = (type) => items.find((item) => item.type === type)?.name ?? "";
  const kindOf = (item) => item.system?.type?.value ?? "";
  const hpTotal = Math.max(1, Number(s.attributes?.hp?.max ?? s.attributes?.hp?.value) || 1);
  const rawHpVal = Number(s.attributes?.hp?.value);
  const hpWounds = Number.isFinite(rawHpVal) ? Math.max(0, hpTotal - rawHpVal) : 0;
  const hpTemp = Math.max(0, Number(s.attributes?.hp?.temp ?? 0) || 0);
  const sheet = {
    ruleset: "dnd5e",
    name: actor.name,
    racename: named("race") || String(s.details?.race ?? ""),
    background: named("background") || String(s.details?.background ?? ""),
    alignment: String(s.details?.alignment ?? ""),
    exp: Number(s.details?.xp?.value) || 0,
    abilities: Object.fromEntries(Object.entries(ABILITY).map(([key, name]) => [name, { score: Number(s.abilities?.[key]?.value ?? 10), saveprof: Number(s.abilities?.[key]?.proficient) > 0 ? 1 : 0 }])),
    classes: rows(classes.map((cls) => ({ name: cls.name, level: Number(cls.system?.levels) || 1, hddie: String(cls.system?.hd?.denomination ?? cls.system?.hitDice ?? "d8"), ...(subclassOf(cls) ? { specialization: subclassOf(cls) } : {}) }))),
    hp: { total: hpTotal, wounds: hpWounds, ...(hpTemp ? { temporary: hpTemp } : {}) },
    speed: { base: Number(s.attributes?.movement?.walk) || 30 },
    skilllist: rows(Object.entries(s.skills ?? {}).filter(([, v]) => Number(v?.value) > 0).map(([key, v]) => ({ name: SKILL[key] ?? key, prof: Number(v.value) }))),
    languagelist: rows(list(s.traits?.languages?.value).map((name) => ({ name: TITLE(name) }))),
    featlist: rows(items.filter((item) => item.type === "feat" && kindOf(item) === "feat").map((item) => ({ name: item.name }))),
    featurelist: rows(items.filter((item) => item.type === "feat" && ["class", "subclass", ""].includes(kindOf(item))).map((item) => ({ name: item.name }))),
    traitlist: rows(items.filter((item) => item.type === "feat" && kindOf(item) === "race").map((item) => ({ name: item.name }))),
    inventorylist: rows(items.filter((item) => GEAR.has(item.type)).map((item) => ({ name: item.name, count: Number(item.system?.quantity) || 1, weight: Number(item.system?.weight?.value ?? item.system?.weight) || 0, ...(item.system?.price?.value ? { cost: `${item.system.price.value} ${item.system.price.denomination || "gp"}` } : {}), carried: item.system?.equipped ? 2 : 1 }))),
    powers: rows(items.filter((item) => item.type === "spell").map((item) => ({ name: item.name, group: "Spells", level: Number(item.system?.level) || 0, prepared: Number(item.system?.level) && (item.system?.prepared || item.system?.preparation?.prepared) ? 1 : 0 }))),
    coins: rows(COINS.filter((coin) => Number(s.currency?.[coin]) > 0).map((coin) => ({ name: coin.toUpperCase(), amount: Number(s.currency[coin]) }))),
    notes: stripTags(richText(s.details?.biography?.value ?? "", (uuid, label) => label || "")),
  };
  const picture = media(actor.img);
  const token = media(actor.prototypeToken?.texture?.src);
  if (picture) sheet.picture = picture;
  if (token) sheet.token = token;
  return sheet;
}

// Any other system: the fields every Foundry document has (name, picture, description, its own type), not dnd5e's.
// Every text a document of another system keeps (its description, biography, notes), each once.
const descriptionOf = (doc) => [...new Set([doc.system?.description?.value, doc.system?.description, doc.system?.details?.biography?.value, doc.system?.details?.publicNotes, doc.system?.biography, doc.system?.notes].filter((t) => typeof t === "string" && t.trim()))].join("");
function genericData(doc, media, link, picture, textKey = "text") {
  const html = descriptionOf(doc);
  const data = { name: doc.name, type: TITLE(doc.type ?? ""), [textKey]: richText(typeof html === "string" ? html : "", link, picture) };
  const pic = media(doc.img);
  const token = media(doc.prototypeToken?.texture?.src);
  if (pic) data.picture = pic;
  if (token) data.token = token;
  return data;
}

// A Foundry system as Maelstrom's game (packs.cjs files it by this name); the games Maelstrom has.
const MVTT_GAMES = new Set(["5E", "3.5E", "PFRPG", "2E", "SiegeCore", "MGT2", "Cairn", "Ironsworn", "Starforged", "Basic Fantasy", "Fate Core", "Fate Accelerated", "Forged in the Dark", "Any"]);
const SPELL_TYPES = new Set(["spell", "power", "ritual", "psionicPower"]);
const FEATURE_TYPES = new Set(["feat", "feature", "ability", "talent", "action", "trait", "edge", "hindrance", "classFeature", "special"]);
const CHARACTER_TYPES = new Set(["character", "pc", "player", "hero"]);

// --- the module -----------------------------------------------------------------------------------------
// A plain picture, one colour, width x height: a 1-bit palette PNG (a few kilobytes even for a big scene), so a
// map whose art is all in tiles has a background the size of the scene to lay them on.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function plainPng(width, height, colour = "#000000") {
  const w = Math.max(1, Math.min(16384, Math.round(width) || 1));
  const h = Math.max(1, Math.min(16384, Math.round(height) || 1));
  const hex = /^#?([0-9a-f]{6})$/i.exec(String(colour ?? ""))?.[1] ?? "000000";
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 1; // bit depth
  header[9] = 3; // palette
  const raw = Buffer.alloc((1 + Math.ceil(w / 8)) * h); // every row: filter 0, then palette index 0 throughout
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("PLTE", Buffer.from(hex, "hex")), chunk("IDAT", require("node:zlib").deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function readFoundryModule(source) {
  const { folder, done } = moduleFolder(source);
  try {
    const manifestName = fs.readdirSync(folder).find((n) => n.toLowerCase() === "module.json") ?? "module.json";
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, manifestName), "utf8"));
    const moduleId = manifest.id ?? manifest.name ?? path.basename(folder);
    const name = String(manifest.title ?? moduleId).replace(/\s*\|\s*The MAD Cartographer$/i, "").trim() || moduleId;
    const system = (manifest.relationships?.systems ?? [])[0]?.id ?? (manifest.packs ?? []).find((p) => p.system)?.system ?? "";
    const label = name;
    const fileExists = (rel) => fs.existsSync(path.join(folder, rel));
    // Index the module's own files by basename so scenes still resolve when a creator moves a file into a subfolder.
    const byBase = new Map();
    const indexDir = (dir, relBase = "") => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "packs" || entry.name.startsWith(".")) continue;
        const r = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) indexDir(path.join(dir, entry.name), r);
        else {
          const b = entry.name.toLowerCase();
          if (!byBase.has(b)) byBase.set(b, r);
          // Also match stem ignoring 70ppi vs 140ppi suffix when creator swapped webp resolution
          const stem = b.replace(/-(?:70|140|300)ppi.*$/, "");
          if (stem && !byBase.has(`stem:${stem}`)) byBase.set(`stem:${stem}`, r);
        }
      }
    };
    indexDir(folder);
    // A Foundry media path as the pack's own path (only the module's own files are carried).
    const media = (src) => {
      if (!src || typeof src !== "string") return "";
      let rel = src;
      try {
        rel = decodeURIComponent(src);
      } catch {
        /* kept as it is */
      }
      rel = rel.replace(/^\/+/, "");
      const prefix = `modules/${moduleId}/`;
      if (rel.startsWith(prefix)) rel = rel.slice(prefix.length);
      if (fileExists(rel)) return rel;
      const base = path.posix.basename(rel).toLowerCase();
      if (byBase.has(base)) return byBase.get(base);
      const stem = base.replace(/-(?:70|140|300)ppi.*$/, "");
      return byBase.get(`stem:${stem}`) ?? "";
    };
    const dnd5e = !system || system === "dnd5e";
    const sysAdapter = dnd5e ? "dnd5e" : adapterFor(system);
    const ruleset = SYSTEM_RULESET[system] ?? (system || "Any");
    // What did not come over, for the GM (makeFoundryPack's answer, the pack's manifest): never silent.
    const report = { game: { system: system || "", ruleset, hasGame: MVTT_GAMES.has(ruleset), adapter: sysAdapter || "generic" }, skipped: [], playlists: [], otherModules: {}, deadLinks: 0, picturesElsewhere: [], pages: [], filedAsItems: [], scenesWithoutPicture: [], plainBackgrounds: [] };
    // Files made for the pack (not in the module): plain backgrounds for scenes whose art is all in tiles.
    const generated = {};
    if (!report.game.hasGame) report.game.note = `Maelstrom has no game for the Foundry system "${system}": the pack is filed under ${ruleset} and shows in no campaign until there is one. Its creatures, items and spells keep only their name, picture, description and type.`;
    else if (!dnd5e && !sysAdapter) report.game.note = `Foundry system "${system}": creatures, items and spells keep their name, picture, description and type (not the system's own numbers).`;
    // Every document of every pack, an Adventure's contents unpacked; packs Foundry v10 and older kept as NeDB
    // files are read too. Older documents (v9: "data", not "system"; a journal's text with no pages) as v11's.
    const modern = (doc) => {
      const out = doc.system || !doc.data || typeof doc.data !== "object" ? { ...doc } : { ...doc, system: doc.data };
      if (Array.isArray(out.items)) out.items = out.items.map(modern);
      if (out.pages === undefined && typeof out.content === "string") out.pages = [{ _id: "text", name: out.name, type: "text", sort: 0, text: { content: out.content } }];
      // Older scenes keep a tile's and a token's picture in img, not texture.src.
      const textured = (part) => (part && !part.texture?.src && typeof part.img === "string" ? { ...part, texture: { ...(part.texture ?? {}), src: part.img } } : part);
      for (const key of ["tiles", "tokens"]) if (Array.isArray(out[key])) out[key] = out[key].map(textured);
      return out;
    };
    const docs = { scenes: [], journal: [], actors: [], items: [], tables: [], playlists: [] };
    const seenIds = { scenes: new Set(), journal: new Set(), actors: new Set(), items: new Set(), tables: new Set(), playlists: new Set() };
    const take = (collection, doc) => {
      if (!docs[collection]) return;
      const m = modern(doc);
      let id = String(m._id || `doc-${docs[collection].length + 1}`);
      if (seenIds[collection].has(id)) {
        let suffix = 2;
        while (seenIds[collection].has(`${id}-${suffix}`)) suffix += 1;
        id = `${id}-${suffix}`;
      }
      seenIds[collection].add(id);
      m._id = id;
      docs[collection].push(m);
    };
    for (const pack of modulePacks(folder, manifest)) {
      if (pack.skipped) {
        report.skipped.push({ pack: pack.label || pack.name, type: pack.type, why: pack.skipped });
        continue;
      }
      for (const { collection, doc } of pack.docs) {
        if (collection === "adventures") for (const k of ["scenes", "journal", "actors", "items", "tables", "playlists"]) for (const d of doc[k] ?? []) take(k, d);
        else take(collection, doc);
      }
    }
    // Each actor's and item's kind of record (a character, a creature; a spell, a feature, gear).
    const actorType = (a) => (CHARACTER_TYPES.has(a.type) ? "pregencharsheet" : "npc");
    // dnd5e: a feat (type feat, or none) is a feat record the 5E wizard offers; a class, race, background or creature
    // feature is a special ability (Character options, never offered as a feat).
    const itemType = (i) => (SPELL_TYPES.has(i.type) ? "spell" : FEATURE_TYPES.has(i.type) ? (dnd5e && i.type === "feat" && !["", "feat"].includes(i.system?.type?.value ?? "") ? "specialability" : "feat") : "item");
    // Record paths, so links and pins find their records (as FG modules' records are found: path@book).
    const pathOf = new Map();
    for (const a of docs.actors) pathOf.set(`Actor.${a._id}`, `${actorType(a)}.${a._id}`);
    for (const i of docs.items) pathOf.set(`Item.${i._id}`, `${itemType(i)}.${i._id}`);
    for (const t of docs.tables) pathOf.set(`RollTable.${t._id}`, `tables.${t._id}`);
    for (const s of docs.scenes) pathOf.set(`Scene.${s._id}`, `image.${s._id}`);
    for (const j of docs.journal) {
      const pages = [...(j.pages ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      if (pages[0]) pathOf.set(`JournalEntry.${j._id}`, `encounter.${j._id}-${pages[0]._id}`);
      for (const p of pages) pathOf.set(`JournalEntry.${j._id}.JournalEntryPage.${p._id}`, `encounter.${j._id}-${p._id}`);
    }
    // Each record's name by its path (a map pin with no label of its own shows what it opens).
    const nameOf = new Map();
    for (const a of docs.actors) nameOf.set(`${actorType(a)}.${a._id}`, a.name);
    for (const j of docs.journal) for (const p of j.pages ?? []) nameOf.set(`encounter.${j._id}-${p._id}`, p.name);
    // A record path by a document's id alone (older links name only the id: @Compendium[mod.pack.id]).
    const byId = new Map();
    for (const [key, at] of pathOf) {
      const id = key.split(".").pop();
      if (!byId.has(id)) byId.set(id, at);
    }
    const target = (uuid) => {
      const tail = String(uuid).replace(/^Compendium\.[^.]+\.[^.]+\./, "");
      return pathOf.get(tail) ?? pathOf.get(tail.replace(/\.JournalEntryPage\..*$/, "")) ?? (/^Compendium\./.test(uuid) && !otherModule(uuid) ? byId.get(tail.split(".").pop()) : null) ?? null;
    };
    function otherModule(uuid) {
      const owner = /^Compendium\.([^.]+)\./.exec(String(uuid))?.[1];
      return owner && owner !== moduleId ? owner : "";
    }
    const link = (uuid, label2) => {
      const at = target(uuid);
      const words = label2 || String(uuid).split(".").pop();
      if (at) return `<link class="${at.split(".")[0]}" recordname="${at}@${label}">${words}</link>`;
      // Into another module or a system's compendium: its words, and where it led (that content is not this pack's).
      const owner = otherModule(uuid);
      if (owner) {
        report.otherModules[owner] = (report.otherModules[owner] ?? 0) + 1;
        return `${words} <i>(in ${owner === system ? `the ${owner} system's compendium` : `the Foundry module ${owner}`})</i>`;
      }
      report.deadLinks += 1;
      return words;
    };
    // A picture in a page's text: a picture link when it is the module's own file (the pack carries it), else its
    // place in the report.
    const picture = (src, alt) => {
      const rel = media(src);
      if (!rel) {
        if (src && report.picturesElsewhere.length < 50 && !report.picturesElsewhere.includes(src)) report.picturesElsewhere.push(src);
        return "";
      }
      const words = String(alt || "").trim() || path.basename(rel).replace(/\.[^.]+$/, "");
      // A picture link opens an image record (books.cjs): one per picture, in the Images list as a handout.
      // (its path's words, and a short hash: two long paths alike in their first words are two pictures)
      const hash = require("node:crypto").createHash("sha1").update(rel).digest("hex").slice(0, 8);
      if (!pictureRecords.has(rel)) pictureRecords.set(rel, { path: `image.pic-${slug(path.basename(rel).replace(/\.[^.]+$/, "")).slice(0, 40)}-${hash}`, name: words });
      return `<link class="imagewindow" recordname="${pictureRecords.get(rel).path}@${label}">${words}</link>`;
    };
    const pictureRecords = new Map();
    const recordId = (p) => `${slug(label)}:${p}`;
    const records = [];
    const add = (type, p, recordName, data) => records.push({ id: recordId(p), type, name: recordName, visibility: "gm", source: label, data: { ...data, fgPath: `${p}@${label}` } });

    // Journals: a story entry per page, in the journal's order, filed under the journal.
    for (const j of docs.journal) {
      const pages = [...(j.pages ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      // A link relative to its journal (@UUID[.pageId]{...}): another page of the same journal.
      const linkHere = (uuid, label2) => link(String(uuid).startsWith(".") ? `JournalEntry.${j._id}.JournalEntryPage.${String(uuid).replace(/^\.(JournalEntryPage\.)?/, "")}` : uuid, label2);
      pages.forEach((page, index) => {
        let text = "";
        const link = linkHere;
        if (page.type === "text") text = richText(page.text?.content, link, picture);
        else if (page.type === "image") {
          const shown = picture(page.src, page.name);
          text = `${shown ? `<p>${shown}</p>` : ""}${page.image?.caption ? `<p>${page.image.caption}</p>` : ""}`;
        } else if (page.type === "video") text = `<p>${page.name} (a video in the original: ${media(page.src) || page.src || ""})</p>`;
        else if (page.type === "map") text = richText(page.text?.content ?? "", link, picture);
        else {
          // A PDF or a page of a module's own kind: its name, and its place in the report.
          text = richText(page.text?.content ?? "", link, picture) || `<p>${page.name} (a ${page.type} page in the original${page.src ? `: ${media(page.src) || page.src}` : ""})</p>`;
          report.pages.push({ page: `${j.name}: ${page.name}`, type: page.type });
        }
        const p = `encounter.${j._id}-${page._id}`;
        add("encounter", p, page.name, { name: page.name, text, __category: j.name, order: index });
      });
    }
    // Creatures.
    const shared = new Map();
    for (const a of docs.actors) for (const src of new Set([a.img, a.prototypeToken?.texture?.src].filter(Boolean))) shared.set(src, (shared.get(src) ?? 0) + 1);
    const placeholder = (src) => !src || (shared.get(src) ?? 0) >= 3 || /mystery-man|FoundryToken/i.test(src);
    // Creatures as NPCs, characters as a book's pregenerated characters; dnd5e's in the 5E sheet's fields, supported
    // non-5E systems through foundrySystems.cjs adapters, any unknown system's by common Foundry fields.
    const sysHelpers = { media, placeholder, link, picture, richText };
    for (const a of docs.actors) {
      const type = actorType(a);
      const data = dnd5e
        ? (type === "pregencharsheet" ? characterSheet(a, media, link) : actorToNpc(a, media, placeholder, link, picture))
        : (convertSystemDoc(system, type, a, sysHelpers) ?? (type === "pregencharsheet" ? { ...genericData(a, media, link, picture, "notes"), game: `foundry:${system}` } : genericData(a, media, link, picture)));
      add(type, `${type}.${a._id}`, a.name, data);
    }
    // Items: spells and features as records of their own, the rest as items.
    for (const i of docs.items) {
      const type = itemType(i);
      const data = dnd5e
        ? (type === "spell" ? spellData(i, media, link, picture) : type === "feat" || type === "specialability" ? featData(i, media, link, picture) : itemData(i, media, link, picture))
        : (convertSystemDoc(system, type, i, sysHelpers) ?? genericData(i, media, link, picture, type === "feat" || type === "specialability" ? "text" : "description"));
      if (dnd5e && ["class", "subclass", "background", "race"].includes(i.type)) report.filedAsItems.push(`${i.name} (${i.type})`);
      add(type, `${type}.${i._id}`, i.name, data);
    }
    // The pictures the text shows: an image record each, so its picture link opens it.
    for (const [rel, picked] of pictureRecords) add("image", picked.path, picked.name, { name: picked.name, fgCategory: "Pictures", image: { layers: { layer: [{ name: picked.name, id: "0", parentid: "-1", type: "image", bitmap: rel }] } } });
    // Playlists: Maelstrom keeps no record of a playlist; their tracks in the module's folder travel in the pack and
    // join the GM's sound library when it is made active (docs/kpack-format.md). Listed for the GM.
    for (const playlist of docs.playlists) {
      const sounds = (playlist.sounds ?? []).filter((sound) => sound && typeof sound === "object");
      report.playlists.push({ name: playlist.name, tracks: sounds.length, inPack: sounds.filter((sound) => media(sound.path)).length });
    }
    // Tables.
    for (const t of docs.tables) {
      const rows = {};
      [...(t.results ?? [])].sort((a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0)).forEach((r, index) => {
        // v13 keeps a result's name and its description, older ones its text: every one there is kept.
        const words = [...new Set([r.name, r.description, r.text].map((t) => stripTags(t ?? "")).filter(Boolean))].join(": ");
        rows[`id-${String(index + 1).padStart(5, "0")}`] = { fromrange: r.range?.[0] ?? index + 1, torange: r.range?.[1] ?? index + 1, results: { "id-00001": { result: words, resultlink: { class: "", recordname: "" } } } };
      });
      const dice = /^\s*(\d*d\d+)\s*$/i.exec(String(t.formula ?? ""))?.[1] ?? String(t.formula ?? "");
      add("tables", `tables.${t._id}`, t.name, { name: t.name, description: stripTags(t.description), dice, mod: 0, output: "chat", resultscols: 1, labelcol1: "Result", tablerows: rows });
    }
    // Maps: each Foundry floor with its own picture a map of its own; the scene kept whole for the table.
    for (const s of docs.scenes) {
      // A scene with no picture of its own keeps its art in a tile as big as the map (one that changes, as the
      // Dragon Pit's colours, or moves, as the Whirlpool's video): that tile, the one shown, is the map's picture.
      const onLevel = (thing, id) => !id || !Array.isArray(thing?.levels) || !thing.levels.length || thing.levels.includes(id);
      const coveringTile = (id) =>
        (s.tiles ?? [])
          .filter((tile) => onLevel(tile, id) && Number(tile.width) >= 0.95 * s.width && Number(tile.height) >= 0.95 * s.height && media(tile.texture?.src))
          .sort((a, b) => Number(Boolean(a.hidden)) - Number(Boolean(b.hidden)) || (a.elevation ?? 0) - (b.elevation ?? 0) || (a.sort ?? 0) - (b.sort ?? 0))[0] ?? null;
      // Every Foundry 14 level is a floor (its walls, lights and tiles with it). Its picture: its own; one with none
      // of its own (an upper floor drawn as tiles over the one below) the nearest picture below it, else the
      // scene's; else a tile as big as the map.
      const sceneOwn = media(s.background?.src ?? s.img);
      const all = (s.levels ?? []).length ? s.levels : [{ _id: "", name: s.name }];
      const height = (level) => Number(level.elevation?.bottom ?? 0);
      // Each level's own picture: its background, else (no scene picture) a tile as big as the map on it.
      const ownPicture = all.map((level) => {
        const src = media(level.background?.src);
        if (src) return { src, baseTile: "" };
        if (sceneOwn) return { src: sceneOwn, baseTile: "" };
        const tile = coveringTile(level._id);
        return tile ? { src: media(tile.texture.src), baseTile: tile._id } : null;
      });
      // No picture on any floor, the art all in smaller tiles (the Whirlpool's four quarters): a plain background the
      // scene's size and colour, made for the pack, the tiles laid on it as image layers.
      const plain = (level) => {
        if (!(s.tiles ?? []).some((t) => onLevel(t, level._id) && media(t.texture?.src ?? t.img))) return null;
        const name = `maelstrom/backgrounds/${s._id}${level._id ? `-${level._id}` : ""}.png`;
        generated[name] = plainPng(s.width, s.height, s.backgroundColor);
        report.plainBackgrounds.push(level.name && level.name !== s.name ? `${s.name} · ${level.name}` : s.name);
        return { src: name, baseTile: "" };
      };
      // A level with none: the nearest level's below it, else above (a basement drawn under the ground floor).
      const nearest = (index) => {
        const here = height(all[index]);
        const others = all.map((level, at) => ({ at, h: height(level) })).filter(({ at }) => at !== index && ownPicture[at]);
        const below = others.filter(({ h }) => h <= here).sort((a, b) => b.h - a.h)[0];
        const above = others.filter(({ h }) => h > here).sort((a, b) => a.h - b.h)[0];
        const found = below ?? above;
        return found ? { src: ownPicture[found.at].src, baseTile: "" } : null;
      };
      const floors = all
        .map((level, index) => {
          const picture = ownPicture[index] ?? nearest(index) ?? plain(level);
          const background = level.background?.src ? level.background : s.background ?? {};
          return picture ? { _id: level._id, name: level.name ?? s.name, background: { ...background, src: picture.src }, baseTile: picture.baseTile } : null;
        })
        .filter(Boolean);
      if (!floors.length) report.scenesWithoutPicture.push(s.name);
      floors.forEach((level, index) => {
        const src = level.background.src;
        const onFloor = (thing) => thing?._id !== level.baseTile && onLevel(thing, level._id);
        const foundryScene = {
          _id: s._id + (index ? `-${level._id}` : ""),
          name: floors.length > 1 ? `${s.name} · ${level.name}` : s.name,
          width: s.width, height: s.height, padding: s.padding ?? 0, backgroundColor: s.backgroundColor ?? "#000000",
          grid: s.grid, environment: s.environment, darkness: s.darkness,
          background: { ...(s.background ?? {}), ...(level.background ?? {}), src },
          walls: (s.walls ?? []).filter(onFloor),
          lights: (s.lights ?? []).filter(onFloor),
          sounds: (s.sounds ?? []).filter(onFloor).map((sound) => ({ ...sound, path: media(sound.path) })).filter((sound) => sound.path),
          notes: [
            ...(s.notes ?? []).filter(onFloor).map((note) => {
              const at = note.entryId ? target(note.pageId ? `JournalEntry.${note.entryId}.JournalEntryPage.${note.pageId}` : `JournalEntry.${note.entryId}`) : null;
              return { ...note, krakenLink: at ? `${at}@${label}` : null, text: String(note.text ?? "").trim() || (at ? nameOf.get(at) ?? "" : "") };
            }),
            // Monk's Active Tiles: a tile that opens a journal page when clicked is a pin on that tile to the same page.
            ...(s.tiles ?? []).filter(onFloor).flatMap((tile) =>
              (tile.flags?.["monks-active-tiles"]?.actions ?? [])
                .filter((action) => action.action === "openjournal" && action.data?.entity?.id)
                .map((action) => {
                  const entry = String(action.data.entity.id).replace(/^JournalEntry\./, "");
                  const at = target(action.data.page ? `JournalEntry.${entry}.JournalEntryPage.${action.data.page}` : `JournalEntry.${entry}`);
                  return at ? { _id: `tile-${tile._id}`, x: Number(tile.x) + Number(tile.width) / 2, y: Number(tile.y) + Number(tile.height) / 2, iconSize: 40, krakenLink: `${at}@${label}`, text: nameOf.get(at) ?? action.data.entity.name ?? "" } : null;
                })
                .filter(Boolean),
            ),
          ],
          tiles: (s.tiles ?? []).filter(onFloor).map((tile) => ({ ...tile, texture: { ...(tile.texture ?? {}), src: media(tile.texture?.src) } })).filter((tile) => tile.texture.src),
          // Foundry 14's floor change (a region on two floors, the stairs): on each floor's map a teleport to the
          // same place on the other floor's map (the nearest floor by height when it spans more).
          regions: (s.regions ?? []).filter(onFloor).map((region) => {
            if (!(region.behaviors ?? []).some((b) => b.type === "changeLevel" && !b.disabled)) return region;
            const here = Number((s.levels ?? []).find((l) => l._id === level._id)?.elevation?.bottom ?? 0);
            const others = floors
              .map((floor, at) => ({ floor, at }))
              .filter(({ floor }) => floor._id && floor._id !== level._id && (region.levels ?? []).includes(floor._id))
              .sort((a, b) => Math.abs(Number((s.levels ?? []).find((l) => l._id === a.floor._id)?.elevation?.bottom ?? 0) - here) - Math.abs(Number((s.levels ?? []).find((l) => l._id === b.floor._id)?.elevation?.bottom ?? 0) - here));
            const shape = (region.shapes ?? [])[0];
            if (!others.length || !shape) return null;
            const centre = shape.type === "rectangle" ? { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 } : (() => {
              const pts = shape.points ?? [];
              const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
              return { x: xs.reduce((a, b) => a + b, 0) / (xs.length || 1), y: ys.reduce((a, b) => a + b, 0) / (ys.length || 1) };
            })();
            const to = others[0];
            return { _id: `stairs-${region._id}`, name: `Stairs to ${to.floor.name}`, shapes: region.shapes, behaviors: [{ type: "teleportToken" }], flags: { kraken: { toPath: `image.${s._id}${to.at ? `-${to.floor._id}` : ""}`, x: Math.round(centre.x), y: Math.round(centre.y) } } };
          }).filter(Boolean),
          drawings: (s.drawings ?? []).filter(onFloor),
          tokens: (s.tokens ?? []).filter(onFloor).map((token) => ({ ...token, texture: { ...(token.texture ?? {}), src: media(token.texture?.src) }, krakenRecord: token.actorId && pathOf.get(`Actor.${token.actorId}`)?.startsWith("npc.") ? `${pathOf.get(`Actor.${token.actorId}`)}@${label}` : null })),
        };
        const gridSize = Number(typeof s.grid === "number" ? s.grid : s.grid?.size) || 100;
        const gridType = Number(typeof s.grid === "number" ? (s.gridType ?? 1) : (s.grid?.type ?? s.gridType ?? 1));
        add("image", `image.${foundryScene._id}`, foundryScene.name, {
          name: foundryScene.name,
          fgCategory: "Maps",
          image: { grid: gridType ? "on" : "off", gridsize: `${gridSize},${gridSize}`, layers: { layer: [{ name: foundryScene.name, id: "0", parentid: "-1", type: "image", bitmap: src }] } },
          foundryScene,
        });
      });
    }
    return {
      info: { name: label, displayName: label, ruleset, author: (manifest.authors ?? []).map((a) => a.name).filter(Boolean).join(", "), foundry: { id: moduleId, version: manifest.version, system } },
      records,
      folder,
      done,
      counts: { scenes: docs.scenes.length, journals: docs.journal.length, actors: docs.actors.length, items: docs.items.length, tables: docs.tables.length, playlists: docs.playlists.length },
      report,
      generated,
    };
  } catch (error) {
    done();
    throw error;
  }
}

// Make the pack (packs.cjs makePack writes it beside the GM's other packs, in its game's folder).
function makeFoundryPack(source, options = {}) {
  const packs = require("../packs.cjs");
  const read = readFoundryModule(source);
  try {
    const defaultName = read.info.displayName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 100);
    const baseFrom = { kind: "foundry-module", name: read.info.foundry.id, version: read.info.foundry.version, system: read.info.foundry.system, report: read.report };
    const made = packs.makePack(read.folder, {
      ...options,
      read: () => ({ info: read.info, records: read.records }),
      describe: () => ({ title: read.info.displayName, category: read.counts.journals ? "Adventures" : "Maps", hasBook: false }),
      fileName: options.fileName ? String(options.fileName) : defaultName,
      from: { ...baseFrom, ...(options.from && typeof options.from === "object" ? options.from : {}) },
      extra: read.generated,
    });
    return { ...made, counts: read.counts, report: read.report };
  } finally {
    read.done();
  }
}

// The importer's report as short lines for the GM (Modules > Packs > From Foundry VTT, kraken_packs foundry).
function reportLines(report) {
  if (!report) return [];
  const lines = [];
  if (report.game?.note) lines.push(report.game.note);
  for (const pack of report.skipped ?? []) lines.push(`Pack "${pack.pack}" not read: ${pack.why}.`);
  if (report.playlists?.length) lines.push(`${report.playlists.length} playlist${report.playlists.length === 1 ? "" : "s"} (${report.playlists.map((p) => p.name).slice(0, 3).join(", ")}): no playlist in Maelstrom; the tracks in the module join your sound library when the pack is made active.`);
  const others = Object.entries(report.otherModules ?? {});
  if (others.length) lines.push(`Links into other modules kept as words: ${others.map(([id, n]) => `${id} (${n})`).join(", ")}.`);
  if (report.picturesElsewhere?.length) lines.push(`${report.picturesElsewhere.length} picture${report.picturesElsewhere.length === 1 ? "" : "s"} in the text from outside the module left out.`);
  if (report.pages?.length) lines.push(`${report.pages.length} page${report.pages.length === 1 ? "" : "s"} of another kind (${[...new Set(report.pages.map((p) => p.type))].join(", ")}) kept as their names.`);
  if (report.plainBackgrounds?.length) lines.push(`Scenes whose art is all in smaller tiles, made maps on a plain background of their size (the tiles laid on it): ${report.plainBackgrounds.slice(0, 5).join(", ")}.`);
  if (report.scenesWithoutPicture?.length) lines.push(`Scenes with no picture of the module's own and no tile as big as the map, not made maps: ${report.scenesWithoutPicture.slice(0, 5).join(", ")}.`);
  if (report.filedAsItems?.length) lines.push(`Classes, races and backgrounds filed as items: ${report.filedAsItems.slice(0, 5).join(", ")}${report.filedAsItems.length > 5 ? "..." : ""}.`);
  return lines;
}

module.exports = { reportLines, readFoundryModule, makeFoundryPack, richText, actorToNpc, characterSheet, itemData, spellData, featData, enrich, inlineRoll, moduleFolder, SYSTEM_RULESET };
