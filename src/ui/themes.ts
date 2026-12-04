import maelstromWp from "../assets/theme-wallpapers/maelstrom.webp";
import parchmentWp from "../assets/theme-wallpapers/parchment.webp";
import wizardsSanctumWp from "../assets/theme-wallpapers/wizards-sanctum.webp";
import dungeonWp from "../assets/theme-wallpapers/dungeon.webp";
import gothicWp from "../assets/theme-wallpapers/gothic.webp";
import emberWp from "../assets/theme-wallpapers/ember.webp";
import abyssWp from "../assets/theme-wallpapers/abyss.webp";
import arcaneWp from "../assets/theme-wallpapers/arcane.webp";
import ironWp from "../assets/theme-wallpapers/iron.webp";
import modernLightWp from "../assets/theme-wallpapers/modern-light.webp";

// Full table themes: colour palettes, window frames, corner ornaments, painted
// seamless desktop wallpapers, surface textures, and typography (styled in
// src/desktop.css under :root[data-theme]).
export type TableTheme = {
  id: string;
  label: string;
  mode: "dark" | "light";
  blurb: string;
  accent: string;
  panel: string;
  edge: string;
  wallpaper: string;
  tileSize: number;
  decal: string;
  towerStyle: string;
};

export const TABLE_THEMES: TableTheme[] = [
  { id: "", label: "Maelstrom", mode: "dark", blurb: "Obsidian & hammered gold", accent: "#d2a15a", panel: "#171a20", edge: "#3a3226", wallpaper: maelstromWp, tileSize: 384, decal: "kraken", towerStyle: "kraken/01 Kraken Lighthouse.png" },
  { id: "parchment", label: "Dry Parchment", mode: "light", blurb: "Warm vellum & sepia ink", accent: "#8c4e1f", panel: "#efe3c6", edge: "#b59563", wallpaper: parchmentWp, tileSize: 512, decal: "kraken/AD&D/Dungeon Map.webp", towerStyle: "kraken/05 Elven Birch.png" },
  { id: "wizards-desk", label: "Wizard's Sanctum", mode: "dark", blurb: "Walnut wood & brass clasps", accent: "#e0b464", panel: "#21160f", edge: "#5c4028", wallpaper: wizardsSanctumWp, tileSize: 448, decal: "kraken/Skull and Tome.webp", towerStyle: "kraken/02 Wizard Spire.png" },
  { id: "dungeon", label: "Dungeon Stone", mode: "dark", blurb: "Flagstone masonry & torchlight", accent: "#df9747", panel: "#1b1d21", edge: "#464a52", wallpaper: dungeonWp, tileSize: 384, decal: "kraken/D&D 3.5e/Dungeon Door.webp", towerStyle: "kraken/03 Dwarven Forge.png" },
  { id: "gothic", label: "Gothic Horror", mode: "dark", blurb: "Obsidian, iron & velvet crimson", accent: "#c94a59", panel: "#140e12", edge: "#4a242c", wallpaper: gothicWp, tileSize: 384, decal: "kraken/D&D 3.5e/Iron Grimoire.webp", towerStyle: "kraken/04 Haunted Belfry.png" },
  { id: "ember", label: "Hearth & Tavern", mode: "dark", blurb: "Oak planks & hearth amber", accent: "#f08a3a", panel: "#1c1310", edge: "#5a3220", wallpaper: emberWp, tileSize: 448, decal: "kraken/Dragon Seal.webp", towerStyle: "kraken/06 Dragon Skull.png" },
  { id: "abyss", label: "Kraken Ocean", mode: "dark", blurb: "Pelagic teal & sea brass", accent: "#4fd1c5", panel: "#0f1c23", edge: "#1f4a52", wallpaper: abyssWp, tileSize: 384, decal: "kraken/Kraken Compass.webp", towerStyle: "kraken/01 Kraken Lighthouse.png" },
  { id: "arcane", label: "Arcane Tome", mode: "dark", blurb: "Starlit indigo & astral runes", accent: "#b58cf5", panel: "#17121f", edge: "#4a3570", wallpaper: arcaneWp, tileSize: 512, decal: "kraken/Arcane Circle.webp", towerStyle: "kraken/02 Wizard Spire.png" },
  { id: "iron", label: "Starship HUD", mode: "dark", blurb: "Brushed titanium & cyan telemetry", accent: "#58d5f7", panel: "#121820", edge: "#2a4559", wallpaper: ironWp, tileSize: 448, decal: "kraken/Sci-Fi/Circuit d20.webp", towerStyle: "kraken/01 Kraken Lighthouse.png" },
  { id: "modern-light", label: "Modern Light", mode: "light", blurb: "Crisp daylight slate & ivory", accent: "#2b628c", panel: "#f4f6f9", edge: "#c3cdd9", wallpaper: modernLightWp, tileSize: 512, decal: "kraken/Floating Keep.webp", towerStyle: "kraken/05 Elven Birch.png" },
];

export function themeInfoOf(themeId: string): TableTheme {
  return TABLE_THEMES.find((item) => item.id === themeId) ?? TABLE_THEMES[0];
}

export const LIGHT_THEMES = new Set(["parchment", "modern-light"]);

export function isLightTheme(theme: string): boolean {
  return LIGHT_THEMES.has(theme);
}

// A fitting default suggestion when the GM clicks "Match this game".
export function suggestedThemeForRuleset(rulesetId: string): string {
  switch (rulesetId) {
    case "mgt2":
    case "astra":
    case "starforged":
    case "swd6":
    case "swn":
      return "iron";
    case "coc":
    case "packcoc":
    case "forged":
    case "cairn":
      return "gothic";
    case "adnd2e":
    case "becmi":
    case "packbecmi":
    case "cnc":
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
