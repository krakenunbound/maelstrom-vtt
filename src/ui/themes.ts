// Full table themes: colour palettes, window frames, corner ornaments, surface
// textures, and typography (styled in src/desktop.css under :root[data-theme]).
export type TableTheme = {
  id: string;
  label: string;
  mode: "dark" | "light";
  blurb: string;
  accent: string;
  panel: string;
  edge: string;
};

export const TABLE_THEMES: TableTheme[] = [
  { id: "", label: "Maelstrom", mode: "dark", blurb: "Obsidian & hammered gold", accent: "#d2a15a", panel: "#171a20", edge: "#3a3226" },
  { id: "parchment", label: "Dry Parchment", mode: "light", blurb: "Warm vellum & sepia ink", accent: "#8c4e1f", panel: "#efe3c6", edge: "#b59563" },
  { id: "wizards-desk", label: "Wizard's Desk", mode: "dark", blurb: "Walnut wood & brass clasps", accent: "#e0b464", panel: "#21160f", edge: "#5c4028" },
  { id: "dungeon", label: "Dungeon Stone", mode: "dark", blurb: "Flagstone masonry & torchlight", accent: "#df9747", panel: "#1b1d21", edge: "#464a52" },
  { id: "gothic", label: "Gothic Horror", mode: "dark", blurb: "Obsidian, iron & velvet crimson", accent: "#c94a59", panel: "#140e12", edge: "#4a242c" },
  { id: "ember", label: "Hearth & Tavern", mode: "dark", blurb: "Oak planks & hearth amber", accent: "#f08a3a", panel: "#1c1310", edge: "#5a3220" },
  { id: "abyss", label: "Kraken Ocean", mode: "dark", blurb: "Pelagic teal & sea brass", accent: "#4fd1c5", panel: "#0f1c23", edge: "#1f4a52" },
  { id: "arcane", label: "Arcane Tome", mode: "dark", blurb: "Starlit indigo & astral runes", accent: "#b58cf5", panel: "#17121f", edge: "#4a3570" },
  { id: "iron", label: "Starship HUD", mode: "dark", blurb: "Brushed titanium & cyan telemetry", accent: "#58d5f7", panel: "#121820", edge: "#2a4559" },
  { id: "modern-light", label: "Modern Light", mode: "light", blurb: "Crisp daylight slate & ivory", accent: "#2b628c", panel: "#f4f6f9", edge: "#c3cdd9" },
];

export const LIGHT_THEMES = new Set(["parchment", "modern-light"]);

export function isLightTheme(theme: string): boolean {
  return LIGHT_THEMES.has(theme);
}

// A fitting default suggestion when the GM clicks "Match this game".
export function suggestedThemeForRuleset(rulesetId: string): string {
  switch (rulesetId) {
    case "mgt2":
    case "starforged":
    case "swd6":
    case "swn":
      return "iron";
    case "coc":
    case "forged":
    case "cairn":
      return "gothic";
    case "adnd2e":
    case "becmi":
    case "cc":
      return "parchment";
    case "bfrpg":
    case "dnd35":
      return "dungeon";
    case "fate":
      return "modern-light";
    case "dnd5e":
    case "ironsworn":
      return "wizards-desk";
    default:
      return "";
  }
}
