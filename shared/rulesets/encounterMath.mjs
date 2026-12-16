// @ts-check
// Clean-room ruleset encounter challenge rating (CR / EL) and XP calculations.
// Pure functions: no Node or browser dependencies so both host and client can share them.

/**
 * Parse a challenge rating string/number ("1/8", "1/3", "1/2", "2", "CR 4", "0.25") into a numeric CR.
 * Returns null if blank or unparseable.
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseCr(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 ? raw : null;
  const s = String(raw).trim();
  if (!s || s === "-" || s === "—" || s === "–") return null;
  const cleaned = s.replace(/^cr\s*/i, "").replace(/\(.*$/, "").trim();
  const frac = /^(\d+)\s*\/\s*(\d+)$/.exec(cleaned);
  if (frac) {
    const den = Number(frac[2]);
    return den > 0 ? Number(frac[1]) / den : null;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * Format a numeric CR / Encounter Level cleanly ("0", "1/8", "1/6", "1/4", "1/3", "1/2", "1", "2", ...).
 * @param {number | null | undefined} value
 * @returns {string}
 */
export function formatCr(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  if (value <= 0) return "0";
  if (value < 1) {
    if (value <= 0.14) return "1/8";
    if (value <= 0.19) return "1/6";
    if (value <= 0.28) return "1/4";
    if (value <= 0.39) return "1/3";
    if (value <= 0.65) return "1/2";
    return "1";
  }
  return String(Math.round(value));
}

/**
 * Estimate average numeric count for an encounter row ("3" -> 3, "1d4+2" -> 4.5, "2d4" -> 5, "$PC" -> partySize).
 * @param {unknown} raw
 * @param {number} [partySize=4]
 * @returns {number}
 */
export function effectiveCount(raw) {
  const s = String(raw ?? "1").trim();
  if (!s || /d/i.test(s) || /\$PC/i.test(s)) return 1;
  return Math.max(1, Number(s) || 1);
}

/**
 * Combined Encounter Level / CR using standard d20 doubling math:
 * - Fractional CRs (< 1) combine linearly up to CR 1 (e.g., 3x CR 1/3 = EL 1, 2x CR 1/2 = EL 1).
 * - CR >= 1 doubles power every +2 CR (2x CR N = EL N+2, 4x CR N = EL N+4).
 * @param {{ cr?: unknown; count?: unknown }[]} creatures
 * @param {number} [partySize=4]
 * @returns {number | null}
 */
export function combinedEncounterCr(creatures, partySize = 4) {
  let power = 0;
  let hasAny = false;
  for (const entry of creatures) {
    const cr = parseCr(entry.cr);
    if (cr === null) continue;
    const count = effectiveCount(entry.count ?? 1);
    if (count <= 0) continue;
    hasAny = true;
    if (cr <= 0) continue;
    const unit = cr < 1 ? cr : 2 ** ((cr - 1) / 2);
    power += unit * count;
  }
  if (!hasAny) return null;
  if (power <= 0) return 0;
  if (power < 1) return power;
  return 1 + 2 * Math.log2(power);
}

// D&D 5e SRD CR -> XP per monster
const DND5E_CR_XP = [
  [0, 10], [0.125, 25], [0.25, 50], [0.5, 100],
  [1, 200], [2, 450], [3, 700], [4, 1100], [5, 1800],
  [6, 2300], [7, 2900], [8, 3900], [9, 5000], [10, 5900],
  [11, 7200], [12, 8400], [13, 10000], [14, 11500], [15, 13000],
  [16, 15000], [17, 18000], [18, 20000], [19, 22000], [20, 25000],
  [21, 33000], [22, 41000], [23, 50000], [24, 62000], [25, 75000],
  [26, 90000], [27, 105000], [28, 120000], [29, 135000], [30, 155000],
];

// Pathfinder 1e CR -> XP per monster
const PFRPG_CR_XP = [
  [0, 0], [0.125, 50], [1 / 6, 65], [0.25, 100], [1 / 3, 135], [0.5, 200],
  [1, 400], [2, 600], [3, 800], [4, 1200], [5, 1600],
  [6, 2400], [7, 3200], [8, 4800], [9, 6400], [10, 9600],
  [11, 12800], [12, 19200], [13, 25600], [14, 38400], [15, 51200],
  [16, 76800], [17, 102400], [18, 153600], [19, 204800], [20, 307200],
  [21, 409600], [22, 614400], [23, 819200], [24, 1228800], [25, 1638400],
];

/** @param {number[][]} table @param {number} cr */
function lookupCrXp(table, cr) {
  let best = table[0];
  let bestDist = Math.abs(cr - best[0]);
  for (const row of table) {
    const d = Math.abs(cr - row[0]);
    if (d < bestDist) {
      best = row;
      bestDist = d;
    }
  }
  return best[1];
}

// D&D 3.5e DMG Table 2-6 multiplier for (CR - effectivePartyLevel), where effectivePartyLevel = max(3, APL).
// Base award for CR == effectivePartyLevel is 300 * effectivePartyLevel (total 4-PC encounter XP).
const DND35_DIFF_MULT = new Map([
  [-7, 1 / 12],
  [-6, 1 / 8],
  [-5, 1 / 6],
  [-4, 1 / 4],
  [-3, 1 / 3],
  [-2, 1 / 2],
  [-1, 2 / 3],
  [0, 1],
  [1, 1.5],
  [2, 2],
  [3, 3],
  [4, 4],
  [5, 6],
  [6, 8],
  [7, 12],
]);

/**
 * Total encounter XP for a single creature of `cr` in D&D 3.5e given an average party level.
 * Uses the standard 3.5e DMG Table 2-6 curve (total award to split among the party).
 * @param {number} cr
 * @param {number} partyLevel
 * @returns {number}
 */
export function dnd35CreatureXp(cr, partyLevel) {
  if (!Number.isFinite(cr) || cr <= 0) return 0;
  const effLevel = Math.max(3, Math.round(Number(partyLevel) || 3));
  // For Levels 1-3 (effLevel === 3), CR < 3 scales linearly at 300 * CR (CR 1 = 300, CR 1/2 = 150, CR 1/3 = 100, CR 2 = 600).
  if (effLevel === 3 && cr < 3) {
    return Math.round(300 * cr);
  }
  // For higher party levels vs fractional CR (< 1), scale relative to CR 1 award.
  if (cr < 1) {
    const cr1Award = dnd35CreatureXp(1, effLevel);
    return Math.round(cr1Award * cr);
  }
  const diff = Math.round(cr) - effLevel;
  if (diff <= -8 || diff >= 8) return 0;
  const mult = DND35_DIFF_MULT.get(diff);
  if (mult === undefined) return 0;
  return Math.round(300 * effLevel * mult);
}

/**
 * Compute encounter total CR and XP for a list of creatures across rulesets.
 * @param {{
 *   ruleset?: string;
 *   creatures: { cr?: unknown; xp?: unknown; count?: unknown }[];
 *   partyLevels?: number[];
 * }} params
 * @returns {{ cr: string; crValue: number | null; xp: number; partyLevel: number | null; xpMode: "fixed" | "party" | "baseline" }}
 */
export function calculateEncounterStats({ ruleset = "", creatures = [], partyLevels = [] }) {
  const rs = String(ruleset || "").toLowerCase();
  const is35 = /3\.5|35e|d20/.test(rs) && !/pf|pathfinder/.test(rs);
  const isPf1 = /pfrpg|pathfinder\s*1|pf1/i.test(rs) && !/2/.test(rs);
  const is5e = /5e|descending\s*darkness/i.test(rs);
  const validLevels = partyLevels.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0);
  const partySize = validLevels.length || 4;
  const avgPartyLevel = validLevels.length ? validLevels.reduce((a, b) => a + b, 0) / validLevels.length : null;
  const crValue = combinedEncounterCr(creatures, partySize);
  const cr = formatCr(crValue);

  let xp = 0;
  let xpMode = /** @type {"fixed" | "party" | "baseline"} */ ("fixed");

  if (is35) {
    // 3.5e RAW: XP depends on party APL. If PCs are in the party, use their APL; otherwise fall back to equal-level baseline.
    const refLevel = avgPartyLevel !== null ? avgPartyLevel : Math.max(3, Math.round(crValue ?? 3));
    xpMode = avgPartyLevel !== null ? "party" : "baseline";
    for (const c of creatures) {
      const count = effectiveCount(c.count ?? 1);
      const directXp = Number(String(c.xp ?? "").replace(/,/g, "")) || 0;
      const parsedCr = parseCr(c.cr);
      if (parsedCr !== null) {
        xp += dnd35CreatureXp(parsedCr, refLevel) * count;
      } else if (directXp > 0) {
        xp += directXp * count;
      }
    }
    xp = Math.round(xp);
  } else {
    for (const c of creatures) {
      const count = effectiveCount(c.count ?? 1);
      const directXp = Number(String(c.xp ?? "").replace(/,/g, "")) || 0;
      if (directXp > 0) {
        xp += directXp * count;
      } else {
        const parsedCr = parseCr(c.cr);
        if (parsedCr !== null) {
          if (is5e) xp += lookupCrXp(DND5E_CR_XP, parsedCr) * count;
          else if (isPf1) xp += lookupCrXp(PFRPG_CR_XP, parsedCr) * count;
        }
      }
    }
    xp = Math.round(xp);
  }

  return {
    cr,
    crValue,
    xp,
    partyLevel: avgPartyLevel !== null ? Math.round(avgPartyLevel * 10) / 10 : null,
    xpMode,
  };
}
