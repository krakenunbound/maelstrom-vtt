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
import pathfinderChronicleWp from "../assets/theme-wallpapers/pathfinder-chronicle.webp";
import savageWorldsWp from "../assets/theme-wallpapers/savage-worlds.webp";
import cryptsAndKingdomsWp from "../assets/theme-wallpapers/crypts-and-kingdoms.webp";
import { rulesetThemeProfile } from "../../shared/rulesetThemes.mjs";
import { PRESETS, type DiceLook } from "../dice/diceStore";
import type { DicePackSet } from "../dice/dicePacks";

// Full table themes: colour palettes, window frames, corner ornaments, painted
// seamless desktop wallpapers, surface textures, decals, dice towers, GM icons,
// matching dice sets, and typography (styled in src/desktop.css under :root[data-theme]).
export type TableTheme = {
  id: string;
  label: string;
  mode: "dark" | "light";
  blurb: string;
  accent: string;
  panel: string;
  edge: string;
  text: string;
  muted: string;
  wallpaper: string;
  tileSize: number;
  wallpaperFit?: "cover" | "tile";
  frameStyle?: string;
  decal: string;
  towerStyle: string;
  gmIcon: string;
  diceSet: string;
  diceFallback: string;
};

export const TABLE_THEMES: TableTheme[] = [
  { id: "", label: "Maelstrom", mode: "dark", blurb: "Obsidian & hammered gold", accent: "#d2a15a", panel: "#171a20", edge: "#3a3226", text: "#ece7dc", muted: "#a39e93", wallpaper: maelstromWp, tileSize: 384, decal: "kraken", towerStyle: "kraken/01 Kraken Lighthouse.png", gmIcon: "kraken/01 The Kraken.png", diceSet: "Kraken Deep", diceFallback: "Classic Ruby" },
  { id: "parchment", label: "Dry Parchment", mode: "light", blurb: "Warm vellum & sepia ink · Classic Boxed Set", accent: "#8c4e1f", panel: "#efe3c6", edge: "#b59563", text: "#2a1d11", muted: "#665038", wallpaper: parchmentWp, tileSize: 512, decal: "kraken/AD&D/Dungeon Map.webp", towerStyle: "kraken/03 Dwarven Forge.png", gmIcon: "kraken/02 d20.png", diceSet: "1977 Boxed Set", diceFallback: "Classic Ruby" },
  { id: "wizards-desk", label: "Wizard's Sanctum", mode: "dark", blurb: "Walnut wood & brass clasps · D&D 5E", accent: "#e0b464", panel: "#21160f", edge: "#5c4028", text: "#f3e8d5", muted: "#b9a489", wallpaper: wizardsSanctumWp, tileSize: 448, decal: "kraken/D&D 5e/Kraken 5E.webp", towerStyle: "kraken/06 Dragon Skull.png", gmIcon: "kraken/05 Dragon Eye.png", diceSet: "Rose Window", diceFallback: "Rose Window" },
  { id: "dungeon", label: "Dungeon Stone", mode: "dark", blurb: "Flagstone masonry & torchlight · D&D 3.5E", accent: "#df9747", panel: "#1b1d21", edge: "#464a52", text: "#eae7e1", muted: "#9c9ea4", wallpaper: dungeonWp, tileSize: 384, decal: "kraken/D&D 3.5e/Dungeon Door.webp", towerStyle: "kraken/03 Dwarven Forge.png", gmIcon: "kraken/03 GM Screen.png", diceSet: "Rune Steel", diceFallback: "Rune Steel" },
  { id: "gothic", label: "Gothic Horror", mode: "dark", blurb: "Obsidian, iron & velvet crimson · Horror", accent: "#c94a59", panel: "#140e12", edge: "#4a242c", text: "#efe5e0", muted: "#ae989d", wallpaper: gothicWp, tileSize: 384, decal: "kraken/D&D 3.5e/Iron Grimoire.webp", towerStyle: "kraken/04 Haunted Belfry.png", gmIcon: "kraken/09 Skull and Candle.png", diceSet: "Abyssal Bronze", diceFallback: "Bloodstone" },
  { id: "ember", label: "Hearth & Tavern", mode: "dark", blurb: "Oak planks & hearth amber", accent: "#f08a3a", panel: "#1c1310", edge: "#5a3220", text: "#f4e6da", muted: "#b79c8a", wallpaper: emberWp, tileSize: 448, decal: "kraken/Dragon Seal.webp", towerStyle: "kraken/06 Dragon Skull.png", gmIcon: "kraken/04 Hooded Storyteller.png", diceSet: "Dragonhide", diceFallback: "Dragonhide" },
  { id: "abyss", label: "Kraken Ocean", mode: "dark", blurb: "Pelagic teal & sea brass", accent: "#4fd1c5", panel: "#0f1c23", edge: "#1f4a52", text: "#e3f3f2", muted: "#8eb3b5", wallpaper: abyssWp, tileSize: 384, decal: "kraken/Kraken Compass.webp", towerStyle: "kraken/01 Kraken Lighthouse.png", gmIcon: "kraken/01 The Kraken.png", diceSet: "Sea Glass", diceFallback: "Leviathan" },
  { id: "arcane", label: "Arcane Tome", mode: "dark", blurb: "Starlit indigo & astral runes", accent: "#b58cf5", panel: "#17121f", edge: "#4a3570", text: "#eee7f8", muted: "#a69cbe", wallpaper: arcaneWp, tileSize: 512, decal: "kraken/Arcane Circle.webp", towerStyle: "kraken/02 Wizard Spire.png", gmIcon: "kraken/08 Crystal Ball.png", diceSet: "Arcane Seal", diceFallback: "Arcane Seal" },
  { id: "iron", label: "Starship HUD", mode: "dark", blurb: "Brushed titanium & cyan telemetry · Sci-Fi", accent: "#58d5f7", panel: "#121820", edge: "#2a4559", text: "#e5f1f8", muted: "#8ba5b8", wallpaper: ironWp, tileSize: 448, decal: "kraken/Traveller 2e/Free Trader.webp", towerStyle: "kraken/08 Jump Core.png", gmIcon: "kraken/14 Star Navigator.png", diceSet: "Galaxy Trails", diceFallback: "Starfall" },
  { id: "modern-light", label: "Modern Light", mode: "light", blurb: "Crisp daylight slate & ivory", accent: "#2b628c", panel: "#f4f6f9", edge: "#c3cdd9", text: "#18212f", muted: "#536478", wallpaper: modernLightWp, tileSize: 512, decal: "kraken/Floating Keep.webp", towerStyle: "kraken/05 Elven Birch.png", gmIcon: "kraken/12 Hourglass of Fate.png", diceSet: "Classic Ruby", diceFallback: "Classic Ruby" },
  { id: "pathfinder-chronicle", label: "Chronicle & Compass", mode: "dark", blurb: "Crimson leather, antique brass & parchment · Pathfinder 1E", accent: "#e3b457", panel: "#211013", edge: "#6e3b38", text: "#f6ebd9", muted: "#c6ab96", wallpaper: pathfinderChronicleWp, tileSize: 512, decal: "kraken/D&D 3.5e/Iron Grimoire.webp", towerStyle: "kraken/02 Wizard Spire.png", gmIcon: "kraken/07 Quill and Scroll.png", diceSet: "Classic Ruby", diceFallback: "Gilded" },
  { id: "savage-worlds", label: "Savage Frontier & Rifts", mode: "dark", blurb: "Gunmetal plate, burnished amber & ley-line emerald · Savage Worlds / Rifts", accent: "#f0a83a", panel: "#15181d", edge: "#4e422e", text: "#f0ece2", muted: "#a4acb5", wallpaper: savageWorldsWp, tileSize: 448, wallpaperFit: "cover", decal: "kraken/Savage Worlds/Savage Rift Portal.webp", towerStyle: "kraken/08 Jump Core.png", gmIcon: "kraken/12 Hourglass of Fate.png", diceSet: "Rune Steel", diceFallback: "Classic Ruby" },
  { id: "crypts-and-kingdoms", label: "Crypts & Kingdoms", mode: "dark", blurb: "Forest emerald, antique bronze & aged parchment · Crypts & Kingdoms", accent: "#249216", panel: "#141816", edge: "#5a4a35", text: "#f1ece0", muted: "#a9a495", wallpaper: cryptsAndKingdomsWp, tileSize: 512, wallpaperFit: "tile", frameStyle: "nautical", decal: "kraken/Crypts & Kingdoms/Crypts & Kingdoms Crest.webp", towerStyle: "kraken/07 Stone Lighthouse.png", gmIcon: "kraken/15 Wizard Hat and Dice.png", diceSet: "Oak and Iron", diceFallback: "Oak and Iron" },
];

export function themeInfoOf(themeId: string): TableTheme {
  return TABLE_THEMES.find((item) => item.id === themeId) ?? TABLE_THEMES[0];
}

export const LIGHT_THEMES = new Set(["parchment", "modern-light"]);

export function isLightTheme(theme: string): boolean {
  return LIGHT_THEMES.has(theme);
}

// A fitting default theme id for a ruleset.
export function suggestedThemeForRuleset(rulesetId: string, rulesetName = ""): string {
  return rulesetThemeProfile(rulesetId, rulesetName).theme;
}

// Full ruleset theme profile (chrome, decal, tower, GM icon, matching dice set).
export function rulesetThemeFor(rulesetId: string, rulesetName = "") {
  const profile = rulesetThemeProfile(rulesetId, rulesetName);
  const theme = themeInfoOf(profile.theme);
  return { ...profile, label: theme.label, themeInfo: theme };
}

// Resolves a theme's dice set name against installed .kpack dice packs first, then built-in presets, then fallback.
export function resolveThemeDice(diceSet: string, diceFallback: string, packSets: DicePackSet[]): { name: string; look: DiceLook } | null {
  const findByName = (wanted: string) => {
    const low = wanted.trim().toLowerCase();
    if (!low) return null;
    const fromPack = packSets.find((s) => s.name.trim().toLowerCase() === low);
    if (fromPack) {
      const { name, family: _family, ...look } = fromPack;
      return { name, look };
    }
    const fromBuiltIn = PRESETS.find((s) => s.name.trim().toLowerCase() === low);
    if (fromBuiltIn) {
      const { name, ...look } = fromBuiltIn;
      return { name, look };
    }
    return null;
  };
  return findByName(diceSet) ?? findByName(diceFallback) ?? null;
}
