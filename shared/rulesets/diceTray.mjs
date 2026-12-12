// Per-ruleset dice tray definitions shared by the client (ChatDock, Settings)
// and the host (tableServer option validation).
//
// Any built-in ruleset manifest or future pack-defined game.json can declare
// `dice.tray` (e.g. ["d6", "d6"] for two six-sided dice, ["dF"] for Fate,
// ["d6", "d10", "d100"] for Ironsworn/Starforged). Games that omit it get the
// standard seven polyhedral dice. GMs can always override per campaign in
// Settings -> Dice (Match this game / All dice / Custom selection), and any
// die not on the bar stays one right-click away under Custom Dice or /r.

export const FATE_SIDES = -3;
export const D66_SIDES = 66;

export const STANDARD_TRAY_IDS = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];
export const ALL_TRAY_IDS = ["d3", "d4", "d6", "d8", "d10", "d12", "d20", "d66", "d100", "dF"];

const ID_TO_SIDES = {
  d3: 3,
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
  d66: D66_SIDES,
  d100: 100,
  dF: FATE_SIDES,
};

const SIDES_TO_ID = {
  3: "d3",
  4: "d4",
  6: "d6",
  8: "d8",
  10: "d10",
  12: "d12",
  20: "d20",
  [D66_SIDES]: "d66",
  100: "d100",
  [FATE_SIDES]: "dF",
};

const CANONICAL_ORDER = new Map(ALL_TRAY_IDS.map((id, index) => [id, index]));

/**
 * Normalize a die token ("d6", "6", 6, "d%", "100", "dF", -3, "d66", 66) to a canonical tray die id.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeDieId(raw) {
  if (typeof raw === "number") return SIDES_TO_ID[raw] ?? null;
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;
  const low = s.toLowerCase();
  if (low === "df" || low === "f" || low === "fate") return "dF";
  if (low === "d%" || low === "%" || low === "d100" || low === "100") return "d100";
  const match = /^d?(\d+)$/.exec(low);
  if (!match) return null;
  return SIDES_TO_ID[Number(match[1])] ?? null;
}

/**
 * @param {string} id
 * @returns {number | null}
 */
export function dieIdToSides(id) {
  const norm = normalizeDieId(id);
  return norm ? ID_TO_SIDES[norm] ?? null : null;
}

/**
 * @param {number} sides
 * @returns {string}
 */
export function sidesToDieId(sides) {
  return SIDES_TO_ID[sides] ?? `d${sides}`;
}

/**
 * Deduplicate and filter a list of die specs to valid tray die ids (preserving author order).
 * @param {unknown} list
 * @returns {string[]}
 */
export function normalizeTrayList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = normalizeDieId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Clean a persisted GM diceTray table option ("all", string[], or undefined for "match game").
 * @param {unknown} value
 * @returns {"all" | string[] | undefined}
 */
export function cleanDiceTrayOption(value) {
  if (value === "all") return "all";
  if (Array.isArray(value)) {
    const list = normalizeTrayList(value);
    return list.length > 0 ? list : undefined;
  }
  return undefined;
}

/**
 * Default tray die ids declared by a ruleset manifest (or standard d4-d100 fallback).
 * @param {{ dice?: { tray?: unknown[]; extraTray?: unknown[] }; manualDie?: string } | null | undefined} manifest
 * @returns {string[]}
 */
export function defaultTrayIdsFor(manifest) {
  // A game describes physical slots in order. Two equal dice occupy two
  // slots. The GM's custom picker still selects distinct types of die.
  const slots = manifest?.dice?.tray;
  const explicit = Array.isArray(slots) ? slots.flatMap((slot) => normalizeDieId(slot) ?? []) : [];
  if (explicit.length > 0) return explicit;
  const extra = normalizeTrayList(manifest?.dice?.extraTray);
  if (extra.length > 0) return normalizeTrayList([...extra, ...STANDARD_TRAY_IDS]);
  return [...STANDARD_TRAY_IDS];
}

/**
 * Effective tray die ids for a table, applying any GM override ("all" or custom list).
 * @param {{ dice?: { tray?: unknown[]; extraTray?: unknown[] }; manualDie?: string } | null | undefined} manifest
 * @param {"all" | string[] | null | undefined} override
 * @returns {string[]}
 */
export function resolveTrayIdsFor(manifest, override) {
  const cleaned = cleanDiceTrayOption(override);
  if (cleaned === "all") {
    const combined = normalizeTrayList([...STANDARD_TRAY_IDS, ...defaultTrayIdsFor(manifest)]);
    return combined.sort((a, b) => (CANONICAL_ORDER.get(a) ?? 99) - (CANONICAL_ORDER.get(b) ?? 99));
  }
  if (Array.isArray(cleaned) && cleaned.length > 0) return cleaned;
  return defaultTrayIdsFor(manifest);
}

/**
 * Effective numeric sides array for ChatDock's dice tray buttons.
 * @param {{ dice?: { tray?: unknown[]; extraTray?: unknown[] }; manualDie?: string } | null | undefined} manifest
 * @param {"all" | string[] | null | undefined} override
 * @returns {number[]}
 */
export function resolveTraySidesFor(manifest, override) {
  return resolveTrayIdsFor(manifest, override)
    .map((id) => ID_TO_SIDES[id])
    .filter((sides) => typeof sides === "number");
}

/**
 * Suggested example roll formula for the chat box placeholder, matching the game's dice.
 * @param {{ id?: string; dice?: { tray?: unknown[]; extraTray?: unknown[] }; manualDie?: string } | null | undefined} manifest
 * @returns {string}
 */
export function chatRollExampleFor(manifest) {
  const ids = defaultTrayIdsFor(manifest);
  if (ids.includes("dF") && !ids.includes("d20")) return "/r 4dF+2";
  if (manifest?.id === "mgt2") return "/r 2d6+1 Astrogation";
  if (manifest?.id === "astra") return "/r 2d6+1";
  if (manifest?.id === "forged") return "/r 2d6";
  if (manifest?.id === "ironsworn") return "/r 1d6+2";
  if (manifest?.manualDie === "1d100" || (ids.includes("d100") && !ids.includes("d20"))) return "/r 1d100";
  if (!ids.includes("d20")) return `/r ${ids.filter((die) => die === ids[0]).length}${ids[0]}`;
  return "/r 1d20+2 Strength";
}
