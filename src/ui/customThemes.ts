import type { DiceLook } from "../dice/diceStore";
import type { WallpaperFit } from "../session/useSession";

export type ThemeColors = {
  accent?: string;
  panel?: string;
  edge?: string;
  text?: string;
  muted?: string;
};

export type CustomTheme = {
  id: string;
  name: string;
  blurb?: string;
  baseTheme: string;
  frameStyle?: string;
  themeColors?: ThemeColors | null;
  wallpaper: string;
  wallpaperFit?: WallpaperFit;
  decal: string;
  decalFit?: "center" | "fill" | "fit";
  gmIcon: string;
  towerStyle?: string;
  towerScale?: number;
  towerExternal?: boolean;
  diceLook?: DiceLook;
  playerColor?: string | null;
  sheetStyle?: "ledger" | "herald";
  savedAt: string;
};

const STORAGE_KEY = "maelstrom.customThemes.v1";

function readLocal(): CustomTheme[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as CustomTheme[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(list: CustomTheme[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* quota */
  }
}

export async function loadCustomThemes(): Promise<CustomTheme[]> {
  if (window.kraken?.customThemesList) {
    try {
      const remote = (await window.kraken.customThemesList()) as CustomTheme[];
      if (Array.isArray(remote)) {
        writeLocal(remote);
        return remote;
      }
    } catch {
      /* fallback */
    }
  }
  return readLocal();
}

export async function persistCustomThemes(list: CustomTheme[]): Promise<CustomTheme[]> {
  const trimmed = list.slice(0, 60);
  writeLocal(trimmed);
  if (window.kraken?.customThemesSave) {
    try {
      const saved = (await window.kraken.customThemesSave(trimmed)) as CustomTheme[];
      if (Array.isArray(saved)) return saved;
    } catch {
      /* fallback */
    }
  }
  return trimmed;
}

function parseHex(hex?: string): [number, number, number] | null {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function shiftHex(hex: string, delta: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${rgb.map((c) => clamp(c + delta).toString(16).padStart(2, "0")).join("")}`;
}

export const CUSTOM_THEME_PROPS = ["--brass", "--brass-dim", "--brass-soft", "--panel", "--panel-2", "--bar", "--btn-bg", "--panel-edge", "--line", "--text", "--muted"] as const;

export function clearThemeColorsFromRoot(root: HTMLElement) {
  for (const prop of CUSTOM_THEME_PROPS) root.style.removeProperty(prop);
}

export function applyThemeColorsToRoot(root: HTMLElement, colors?: ThemeColors | null) {
  clearThemeColorsFromRoot(root);
  if (!colors) return;
  const accentRgb = parseHex(colors.accent);
  if (colors.accent && accentRgb) {
    root.style.setProperty("--brass", colors.accent);
    root.style.setProperty("--brass-dim", shiftHex(colors.accent, -36));
    root.style.setProperty("--brass-soft", `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.16)`);
  }
  const panelRgb = parseHex(colors.panel);
  if (colors.panel && panelRgb) {
    const lum = 0.299 * panelRgb[0] + 0.587 * panelRgb[1] + 0.114 * panelRgb[2];
    const step = lum > 140 ? -12 : 12;
    root.style.setProperty("--panel", colors.panel);
    root.style.setProperty("--panel-2", shiftHex(colors.panel, step));
    root.style.setProperty("--bar", shiftHex(colors.panel, Math.round(step * 0.7)));
    root.style.setProperty("--btn-bg", shiftHex(colors.panel, Math.round(step * 1.3)));
  }
  if (colors.edge && parseHex(colors.edge)) {
    root.style.setProperty("--panel-edge", colors.edge);
    root.style.setProperty("--line", colors.edge);
  }
  if (colors.text && parseHex(colors.text)) {
    root.style.setProperty("--text", colors.text);
    if (!colors.muted || !parseHex(colors.muted)) {
      root.style.setProperty("--muted", `color-mix(in srgb, ${colors.text} 68%, transparent)`);
    }
  }
  if (colors.muted && parseHex(colors.muted)) {
    root.style.setProperty("--muted", colors.muted);
  }
}
