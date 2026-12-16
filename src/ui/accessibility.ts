// Each person's own accessibility settings (Settings > You at the table >
// Accessibility), kept by the GM's app with their name like the rest of
// diceStore: how big the text is, less motion, and colours told apart without
// red and green. This puts them on the page's root: the text size as its font
// size (the sheets and windows are sized in rem, so they grow with it), the
// motion and the palette as attributes the CSS reads (data-reduce-motion,
// data-color-safe). Code that picks colours or plays effects asks here.
import { diceStore } from "../dice/diceStore";
import { installSmartTooltips } from "./smartTooltip";

export const TEXT_SIZE_MIN = 0.85;
export const TEXT_SIZE_MAX = 1.5;

const systemReduce = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

// Less motion on this screen: chosen, or this device asks for it and the person follows it (the default).
export function reducedMotion(): boolean {
  const choice = diceStore.settings().reduceMotion ?? "system";
  return choice === "on" || (choice === "system" && systemReduce());
}

export const colorSafe = () => diceStore.settings().colorSafe === true;

// Okabe and Ito's palette, told apart with every common colour-vision deficiency.
const SAFE = { blue: "#56B4E9", orange: "#E69F00", yellow: "#F0E442", vermillion: "#D55E00", purple: "#CC79A7", grey: "#BBBBBB" };
// The host's side colours (mapState.cjs FACTION_COLOR) and Foundry scenes' dispositions, as the safe set.
const FACTION_SAFE: Record<string, string> = { "#56b33f": SAFE.blue, "#e5c138": SAFE.yellow, "#a6a6a6": SAFE.yellow, "#c23741": SAFE.orange, "#f2f4f8": SAFE.grey, "#18a9d1": SAFE.purple };
const DISPOSITION_SAFE: Record<number, string> = { 1: SAFE.blue, 0: SAFE.yellow, [-1]: SAFE.orange, [-2]: SAFE.purple };

// A token's ring: a side's colour swapped for the safe one; a player's own colour stays theirs.
export function sideColor(color: string | undefined, owned = false): string | undefined {
  if (!color || owned || !colorSafe()) return color;
  return FACTION_SAFE[color.toLowerCase()] ?? color;
}

export function dispositionColor(disposition: number | undefined, normal: string): string {
  return colorSafe() ? DISPOSITION_SAFE[disposition ?? 0] ?? SAFE.yellow : normal;
}

// The mark on an enemy aimed at (its reticle and the lines to it).
export const foeTargetColor = (normal: string) => (colorSafe() ? SAFE.vermillion : normal);

// A health colour (the host's gradient or tiers) as the safe ramp: blue unhurt, orange to vermillion as it falls.
export function healthColor(health: { status?: string; percent?: number; color?: string } | null | undefined): string | undefined {
  if (!health || !colorSafe()) return health?.color;
  const status = (health.status ?? "").toLowerCase();
  if (status === "dead" || status === "dying") return "#404040";
  if (status === "unconscious" || status === "down") return SAFE.purple;
  // A share hurt, 0 to 1 (Ironsworn's tracker sends it as 0 to 100).
  const raw = Number(health.percent) || 0;
  const percent = Math.min(1, Math.max(0, raw > 1 ? raw / 100 : raw));
  if (status === "healthy" || percent <= 0) return SAFE.blue;
  if (percent >= 1) return "#C0C0C0";
  return percent >= 0.5 ? SAFE.vermillion : SAFE.orange;
}

// A share of hit points left (1 full, 0 none) as the safe ramp.
export function barColor(bar: number, normal: string): string {
  if (!colorSafe()) return normal;
  return bar <= 0 ? "#404040" : bar <= 0.5 ? SAFE.vermillion : bar < 1 ? SAFE.orange : SAFE.blue;
}

function apply() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const settings = diceStore.settings();
  const size = Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, Number(settings.textSize) || 1));
  // A share of the browser's own text size, so a person's browser setting still counts.
  if (size === 1) root.style.removeProperty("font-size");
  else root.style.setProperty("font-size", `${Math.round(size * 100)}%`);
  if (reducedMotion()) root.dataset.reduceMotion = "";
  else delete root.dataset.reduceMotion;
  if (settings.colorSafe === true) root.dataset.colorSafe = "";
  else delete root.dataset.colorSafe;
}

if (typeof window !== "undefined") {
  apply();
  installSmartTooltips();
  diceStore.subscribe(apply);
  window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener?.("change", apply);
}
