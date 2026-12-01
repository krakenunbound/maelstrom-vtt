// Castles & Crusades class weapon & armor usability rules, parsed from a class
// package's "WEAPONS:" and "ARMOR:" summary lines.

export function plainHtml(html) {
  return String(html ?? "")
    .replace(/<\/(?:p|div)>/gi, "\n\n")
    .replace(/<\/(?:h|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li>/gi, "  - ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const TWO_HANDED_RE = /\b(two[- ]?handed|greatsword|great\s+sword|greataxe|great\s+axe|greatclub|great\s+club|bastard|claymore|flamberge|zweihander|polearm|halberd|glaive|pike|guisarme|voulge|ranseur|spetum|partisan|lucerne|bardiche|bill|fauchard|bec\s+de\s+corbin|naginata|poleaxe|pole\s+axe|quarterstaff|longbow|heavy\s+crossbow|arbalest|arquebus|musket|lance|maul)\b/i;
const POLEARM_RE = /\b(polearm|halberd|glaive|pike|guisarme|voulge|ranseur|spetum|partisan|lucerne|bardiche|bill|fauchard|bec\s+de\s+corbin|naginata|poleaxe|pole\s+axe|awl\s+pike|lochaber|military\s+fork|trident|ranseur|spetum|voulge)\b/i;
const METAL_ARMOR_RE = /\b(plate|chain|scale|ring|mail|breastplate|steel|iron|bronze|splint|banded|metal|brigandine|hauberk|cuirass|lamellar)\b/i;

function isTwoHandedWeapon(item) {
  if (Number(item?.hands) === 2) return true;
  const name = String(item?.name ?? "");
  return TWO_HANDED_RE.test(name);
}

function isOneHandedWeapon(item) {
  const name = String(item?.name ?? "");
  if (isTwoHandedWeapon(item)) return false;
  // Bows and crossbows are listed separately when allowed.
  if (/\b(?:bow|crossbow)\b/i.test(name)) return false;
  return true;
}

function words(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/\(any\)|\(.*?\)/g, "")
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map((word) => (word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word));
}

function fits(entries, itemName, kind = "weapon") {
  if (entries === null) return true;
  if (entries.length === 0) return false;
  const have = words(itemName);
  const compactName = String(itemName ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return entries.some((entry) => {
    if (kind === "weapon" && /^polearms?$/.test(entry)) return POLEARM_RE.test(itemName);
    const want = words(entry);
    if (want.length === 0) return false;
    if (want.every((word) => have.some((item) => item === word || item.endsWith(word) || word.endsWith(item) || (word.length >= 3 && item.startsWith(word))))) {
      return true;
    }
    const compactWant = want.join("");
    return compactWant.length >= 4 && compactName.includes(compactWant);
  });
}

function extractLine(text, label) {
  const re = new RegExp(`\\b${label}:\\s*([^\\n|]*?)(?=\\s+(?:(?:PRIME ATTRIBUTE|ALIGNMENT|WEAPONS|ARMOR|ABILITIES|MAGIC|SPELLS|HIT DIE):|Description\\b|Archetype\\b)|\\n|\\||$)`, "i");
  return re.exec(text)?.[1]?.trim() ?? "";
}

function parseRule(raw, kind) {
  const value = String(raw ?? "").trim();
  const base = { allow: null, deny: [], maxWeight: null, oneHanded: false, denyMetal: false, explicitNone: false };
  if (!value || /^see\s+(?:below|text|description|above|special)\b/i.test(value)) return base;
  if (/^none\b/i.test(value)) return { ...base, allow: [], explicitNone: true };

  // Extract optional weight cap ("under 3 lbs.").
  const wtMatch = /\bunder\s+(\d+(?:\.\d+)?)\s*lbs?\.?/i.exec(value);
  if (wtMatch) base.maxWeight = Number(wtMatch[1]);

  // Extract exclusion clauses ("; cannot use crossbows", "no crossbows").
  const deny = [];
  for (const match of value.matchAll(/\b(?:cannot\s+use|no)\s+([^.;]+)/gi)) {
    const chunk = match[1].trim();
    if (/^non[- ]?metal/i.test(chunk)) continue;
    for (const part of chunk.split(/,|\band\b|\bor\b/i)) {
      const cleaned = part.trim().toLowerCase().replace(/\s+(?:weapons?|armor|only)\b/g, "").trim();
      if (cleaned) deny.push(cleaned);
    }
  }
  base.deny = deny;

  if (kind === "armor" && /\bnon[- ]?metal\b/i.test(value)) base.denyMetal = true;

  // Strip trailing semicolon clauses (restrictions/notes) for the positive list.
  const main = value.split(";")[0].replace(/\bcannot\s+use\b.*$/i, "").trim();
  if (!main || /^any\b/i.test(main) || /^all\b$/i.test(main) || /^see\s+(?:below|text|description|above|special)\b/i.test(main)) {
    return base;
  }

  const normalized = main
    .replace(/^special,\s*/i, "")
    .replace(/light\s+or\s+heavy\s+(\w+)/gi, "$1")
    .replace(/\b(wooden|wood|iron|steel|metal|stone)\s+or\s+(wooden|wood|iron|steel|metal|stone)\s+/gi, "");

  const allow = [];
  for (const rawPart of normalized.split(/,|\band\b|\bor\b|&/i)) {
    let part = rawPart.trim().toLowerCase();
    if (!part) continue;
    // Strip leading qualifiers like "only", "all", "iron", "wooden", "stone".
    part = part.replace(/^(?:(?:only|all|iron|wooden|wood|stone|steel|metal)\s+)+/i, "").trim();
    if (!part) continue;
    if (kind === "weapon" && /^one[- ]?handed(?:\s+weapons?)?$/i.test(part)) {
      base.oneHanded = true;
      continue;
    }
    // Strip trailing filler words ("leather armor" -> "leather", "padded only" -> "padded").
    part = part.replace(/\s+only\b/g, "").replace(/\s+(?:armor|weapons?)\b/g, "").trim();
    if (!part || /^one[- ]?handed$/i.test(part)) {
      if (kind === "weapon" && /^one[- ]?handed$/i.test(part)) base.oneHanded = true;
      continue;
    }
    allow.push(part);
  }

  if (allow.length === 0 && !base.oneHanded) return base;
  return { ...base, allow };
}

/**
 * @param {Record<string, unknown> | null | undefined} cls
 * @param {Record<string, unknown>[] | null} [catalog]
 * @returns {(item: Record<string, unknown>) => boolean}
 */
export function usableBy(cls, catalog = null) {
  const text = plainHtml(cls?.text);
  const weaponsRule = parseRule(extractLine(text, "WEAPONS"), "weapon");
  const armorRule = parseRule(extractLine(text, "ARMOR"), "armor");

  const checkWeapon = (item, rule) => {
    const name = String(item?.name ?? "");
    if (rule.deny.length > 0) {
      if (/arrow/i.test(name) && fits(rule.deny, "bow", "weapon")) return false;
      if (/bolt/i.test(name) && fits(rule.deny, "crossbow", "weapon")) return false;
      if (fits(rule.deny, name, "weapon")) return false;
    }
    if (rule.maxWeight !== null) {
      const weight = Number(item?.weight);
      if (Number.isFinite(weight) && weight > rule.maxWeight) return false;
    }
    // Arrows and bolts follow bows and crossbows.
    if (/arrow/i.test(name)) return rule.allow === null ? true : fits(rule.allow, "bow", "weapon");
    if (/bolt/i.test(name)) return rule.allow === null ? true : fits(rule.allow, "crossbow", "weapon");
    if (rule.allow === null) return true;
    if (rule.oneHanded && isOneHandedWeapon(item)) return true;
    return fits(rule.allow, name, "weapon");
  };

  // Defensive fallback: if a class is not restricted to "None" weapons, never let
  // unusual prose wipe out every weapon in the loaded catalog.
  let effectiveWeapons = weaponsRule;
  if (!weaponsRule.explicitNone && Array.isArray(catalog)) {
    const catalogWeapons = catalog.filter((item) => String(item?.type ?? "").toLowerCase() === "weapon");
    if (catalogWeapons.length > 0 && !catalogWeapons.some((item) => checkWeapon(item, weaponsRule))) {
      effectiveWeapons = { ...weaponsRule, allow: null, oneHanded: false };
    }
  }

  return (item) => {
    const type = String(item?.type ?? "").toLowerCase();
    const subtype = String(item?.subtype ?? "").toLowerCase();
    const name = String(item?.name ?? "");
    if (type === "weapon") return checkWeapon(item, effectiveWeapons);
    if (type === "armor" || subtype === "shield" || subtype === "helm") {
      if (armorRule.explicitNone) return false;
      if (armorRule.denyMetal && METAL_ARMOR_RE.test(name)) return false;
      if (armorRule.allow === null) return true;
      if (armorRule.allow.length === 0) return false;
      if (subtype === "shield" || subtype === "helm") return true;
      return fits(armorRule.allow, name, "armor");
    }
    return true;
  };
}
