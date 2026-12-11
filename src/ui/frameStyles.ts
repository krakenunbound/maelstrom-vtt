// Handcrafted window frame & corner ornament styles inspired by classic VTT / Fantasy Grounds themes.
// Each style pairs a 4-corner SVG ornament (masked in CSS with `var(--brass)` so custom Accent colors
// tint the ornaments automatically) with a matching inset border band in `src/desktop.css`.

export type FrameStyleInfo = {
  id: string;
  label: string;
  blurb: string;
  /** Top-left corner SVG markup (48x48 viewBox) rendered in the Themes picker preview tile. */
  cornerSvg: string;
};

export const FRAME_STYLES: FrameStyleInfo[] = [
  {
    id: "",
    label: "Theme default",
    blurb: "Follows the active base theme",
    cornerSvg: "",
  },
  {
    id: "flourish",
    label: "Gilded Filigree",
    blurb: "Classic medallion & finial rules",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><path d='M0 0H24C20 3 17 6 16.5 10C12 10.5 10 12.5 10 16.5C6 17 3 20 0 24Z' fill='currentColor'/><circle cx='12' cy='12' r='8' fill='none' stroke='currentColor' stroke-width='2.2'/><circle cx='12' cy='12' r='3.4' fill='currentColor'/><path d='M23 5.5H48M5.5 23V48' fill='none' stroke='currentColor' stroke-width='1.8'/><path d='M48 5.5q4 0 4 4M5.5 48q0 4 4 4' fill='none' stroke='currentColor' stroke-width='1.4'/><circle cx='35' cy='5.5' r='1.8' fill='currentColor'/><circle cx='5.5' cy='35' r='1.8' fill='currentColor'/></svg>`,
  },
  {
    id: "celtic",
    label: "Celtic Knotwork",
    blurb: "Braided loops & trefoil corner",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><path d='M4 4H46M4 4V46M9 9H34M9 9V34' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round'/><path d='M6 16C6 8 16 8 16 16C16 24 6 24 6 16ZM16 6C24 6 24 16 16 16C8 16 8 6 16 6Z' fill='none' stroke='currentColor' stroke-width='2.2'/><path d='M26 4C30 4 30 10 26 10C22 10 22 4 26 4ZM4 26C4 30 10 30 10 26C10 22 4 22 4 26Z' fill='none' stroke='currentColor' stroke-width='1.9'/><circle cx='46' cy='4' r='2.2' fill='currentColor'/><circle cx='4' cy='46' r='2.2' fill='currentColor'/></svg>`,
  },
  {
    id: "gothic",
    label: "Gothic Cathedral",
    blurb: "Pointed lancet & fleur-de-lis",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><path d='M0 0H46L41 5H15L22 12L14 14L12 22L5 15V41L0 46Z' fill='currentColor'/><path d='M16 16L27 27M21 15C24 18 24 22 20 23M15 21C18 24 22 24 23 20' fill='none' stroke='currentColor' stroke-width='2.1' stroke-linecap='round'/><path d='M28 5L31 2L34 5L31 8Z M5 28L8 31L5 34L2 31Z' fill='currentColor'/></svg>`,
  },
  {
    id: "scrollwork",
    label: "Sylvan Vine",
    blurb: "Elven leaf curls & botanical scrolls",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><path d='M3 48C3 28 8 16 16 10C22 5 34 3 49 3' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round'/><path d='M8 34C14 34 17 28 13 24C9 20 5 25 9 28M34 8C34 14 28 17 24 13C20 9 25 5 28 9' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'/><path d='M4 4C11 4 15 8 15 15C8 15 4 11 4 4Z' fill='currentColor'/><path d='M24 3C28 0 32 2 30 6C27 7 25 6 24 3ZM3 24C0 28 2 32 6 30C7 27 6 25 3 24Z' fill='currentColor'/><circle cx='49' cy='3' r='2' fill='currentColor'/><circle cx='3' cy='49' r='2' fill='currentColor'/></svg>`,
  },
  {
    id: "woodcut",
    label: "Classic Manuscript",
    blurb: "Old-school boxed double ink & fleuron",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><rect x='3' y='3' width='16' height='16' fill='none' stroke='currentColor' stroke-width='2.2'/><rect x='7' y='7' width='8' height='8' fill='none' stroke='currentColor' stroke-width='1.5'/><path d='M11 8.5L13.5 11L11 13.5L8.5 11Z' fill='currentColor'/><path d='M19 6H50M19 11H44M6 19V50M11 19V44' fill='none' stroke='currentColor' stroke-width='1.8'/><path d='M44 11L47 8.5L50 11L47 13.5Z M11 44L13.5 47L11 50L8.5 47Z' fill='currentColor'/></svg>`,
  },
  {
    id: "clasp",
    label: "Tome Clasps",
    blurb: "Brass book-corner clasps & rivets",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><path d='M0 0H42V7H12L7 12V42H0Z' fill='currentColor'/><circle cx='18' cy='3.5' r='1.7' fill='none' stroke='currentColor' stroke-width='1'/><circle cx='34' cy='3.5' r='1.5' fill='none' stroke='currentColor' stroke-width='1'/></svg>`,
  },
  {
    id: "rivets",
    label: "Ironbound Plates",
    blurb: "Forged dungeon brackets & bolts",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><path d='M0 0H36V10H10V36H0Z' fill='currentColor'/></svg>`,
  },
  {
    id: "runic",
    label: "Dwarven Runestone",
    blurb: "Chiseled key-fret & angular runes",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><path d='M3 3H50V9H34V5H24V13H44V17H17V44H13V24H5V34H9V50H3Z' fill='currentColor'/><path d='M9 9H15V15H9Z' fill='none' stroke='currentColor' stroke-width='1.8'/><path d='M27 8L30 5L33 8L30 11Z M8 27L11 30L8 33L5 30Z' fill='currentColor'/></svg>`,
  },
  {
    id: "nautical",
    label: "Kraken & Rope",
    blurb: "Maritime compass & brass porthole",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><circle cx='13' cy='13' r='9.5' fill='none' stroke='currentColor' stroke-width='2.4'/><path d='M13 5L15 11L21 13L15 15L13 21L11 15L5 13L11 11Z' fill='currentColor'/><path d='M23 6H48M23 11H42M6 23V48M11 23V42' fill='none' stroke='currentColor' stroke-width='1.8'/><path d='M26 4L30 12M32 4L36 12M38 4L42 12M4 26L12 30M4 32L12 36M4 38L12 42' fill='none' stroke='currentColor' stroke-width='1.6' stroke-linecap='round'/></svg>`,
  },
  {
    id: "artdeco",
    label: "Art Deco / Pulp",
    blurb: "1920s stepped sunburst & pinstripes",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><path d='M2 2H50V5H16V9H36V12H12V36H9V16H5V50H2Z' fill='currentColor'/><path d='M12 12L26 26M12 12L28 19M12 12L19 28' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'/><rect x='6' y='6' width='7' height='7' fill='currentColor'/></svg>`,
  },
  {
    id: "hud",
    label: "Starship HUD",
    blurb: "Chamfered sci-fi telemetry brackets",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 44'><path d='M0 0H38L32 5H5V32L0 38Z' fill='currentColor'/><rect x='9' y='9' width='10' height='2.2' fill='currentColor'/><rect x='9' y='9' width='2.2' height='10' fill='currentColor'/></svg>`,
  },
  {
    id: "clean",
    label: "Minimal Modern",
    blurb: "Slim clean border, no corner art",
    cornerSvg: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 44'><path d='M3 32V9A6 6 0 0 1 9 3H32' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round'/></svg>`,
  },
];

export const FRAME_STYLE_IDS = new Set(FRAME_STYLES.map((f) => f.id).filter(Boolean));

export function frameStyleInfoOf(id?: string): FrameStyleInfo {
  return FRAME_STYLES.find((f) => f.id === (id ?? "")) ?? FRAME_STYLES[0];
}

export function applyFrameStyleToRoot(root: HTMLElement, frameStyle?: string) {
  const clean = typeof frameStyle === "string" && FRAME_STYLE_IDS.has(frameStyle) ? frameStyle : "";
  if (clean) root.dataset.frame = clean;
  else delete root.dataset.frame;
}
