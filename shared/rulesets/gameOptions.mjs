// @ts-check
// A game's options (FG's Options window, game by game): the keyed entries of its manifest's settings (5E's house
// rules) and the options a game keeps beside its manifest (C&C's SiegeCore options, shared/cnc/options.mjs).
// One list for the host (houseRule), the Settings window's Game options and the agent's kraken_table_options.
// The GM's choices are kept with the campaign in the table options' rules (key -> value); an option with store
// "siegegame" is also written into the campaign's Game Settings record, where the SIEGE rules read it.
import { CNC_OPTIONS } from "../cnc/options.mjs";

/**
 * @typedef {{ value: string; label: string }} OptionChoice
 * @typedef {{ key: string; group?: string; label: string; hint?: string; kind: "toggle" | "select" | "number" | "checklist"; default: unknown; options?: (string | OptionChoice)[]; min?: number; max?: number; store?: "siegegame"; gmOnly?: boolean }} GameOption
 */

/** @type {Record<string, GameOption[]>} */
const BESIDE = { cnc: CNC_OPTIONS };

/** @param {{ id?: string; settings?: unknown[] } | null | undefined} manifest @returns {GameOption[]} */
export function gameOptionsFor(manifest) {
  if (!manifest) return [];
  const own = /** @type {GameOption[]} */ ((manifest.settings ?? []).filter((item) => item && typeof item === "object" && "key" in item));
  return [...own, ...(BESIDE[manifest.id ?? ""] ?? [])];
}

/** @param {GameOption} item */
export const choicesOf = (item) => (item.options ?? []).map((option) => (typeof option === "string" ? { value: option, label: option } : option));

// The option's value as the rules use it: the choice made (from the campaign), else its default; a toggle a
// boolean, a number clamped to its range, a select one of its choices.
/** @param {GameOption} item @param {unknown} chosen @returns {unknown} */
export function optionValue(item, chosen) {
  if (item.kind === "toggle") return typeof chosen === "boolean" ? chosen : Boolean(item.default);
  if (item.kind === "number") {
    const value = chosen === "" || chosen === null || chosen === undefined ? NaN : Number(chosen);
    const n = Number.isFinite(value) ? value : Number(item.default);
    return Math.max(item.min ?? -Infinity, Math.min(item.max ?? Infinity, Math.round(n)));
  }
  if (item.kind === "checklist") return chosen ?? item.default;
  const values = choicesOf(item).map((option) => option.value);
  const found = values.find((value) => value.toLowerCase() === String(chosen ?? "").toLowerCase());
  return chosen !== undefined && chosen !== null && found !== undefined ? found : item.default;
}

// A choice as it is kept (strings and booleans; a number as its text, as SiegeCore keeps it), or an error.
/** @param {GameOption} item @param {unknown} value @returns {string | boolean} */
export function cleanChoice(item, value) {
  if (item.kind === "toggle") {
    if (typeof value === "boolean") return value;
    if (value === "true" || value === "on") return true;
    if (value === "false" || value === "off") return false;
    throw new Error(`${item.key} (${item.label}) is on or off: true or false.`);
  }
  if (item.kind === "number") {
    const n = Number(value);
    if (value === "" || value === null || typeof value === "boolean" || !Number.isFinite(n)) throw new Error(`${item.key} (${item.label}) is a number${item.min !== undefined ? ` from ${item.min} to ${item.max}` : ""}.`);
    return String(optionValue(item, n));
  }
  const values = choicesOf(item).map((option) => option.value);
  const text = typeof value === "boolean" && values.includes("on") ? (value ? "on" : "off") : String(value ?? "");
  const found = values.find((choice) => choice.toLowerCase() === text.toLowerCase());
  if (found === undefined) throw new Error(`${item.key} (${item.label}) is one of: ${values.map((choice) => (choice === "" ? '""' : choice)).join(", ")}.`);
  return found;
}
