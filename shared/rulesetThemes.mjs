// Per-ruleset default tabletop themes shared by the client (Settings > Themes)
// and the host (new campaign defaults in electron/backend.cjs).
// Every piece (chrome theme, decal, dice tower, GM icon, dice set, chime) can
// still be customized individually afterwards in its own Settings tab.

export const RULESET_THEMES = {
  // 1970s / Classic Boxed Set D&D (BECMI, Basic Fantasy)
  becmi: {
    theme: "parchment",
    decal: "kraken/D&D/Knight and Dragon.webp",
    towerStyle: "kraken/03 Dwarven Forge.png",
    gmIcon: "kraken/02 d20.png",
    diceSet: "1977 Boxed Set",
    diceFallback: "Classic Ruby",
    chime: "turn-chime",
  },
  // AD&D 2E
  adnd2e: {
    theme: "parchment",
    decal: "kraken/AD&D 2e/Kraken 2E.webp",
    towerStyle: "kraken/02 Wizard Spire.png",
    gmIcon: "kraken/07 Quill and Scroll.png",
    diceSet: "1981 White Crayon",
    diceFallback: "Gilded",
    chime: "turn-chime",
  },
  // Castles & Crusades
  cnc: {
    theme: "parchment",
    decal: "kraken/Castles & Crusades/Kraken C&C.webp",
    towerStyle: "kraken/07 Stone Lighthouse.png",
    gmIcon: "kraken/10 Castle Tower.png",
    diceSet: "Ancient Bone",
    diceFallback: "Ancient Bone",
    chime: "turn-chime",
  },
  // Pathfinder 1E (PFRPG) — Chronicle & Compass (crimson leather, antique gold & warm parchment)
  pfrpg: {
    theme: "pathfinder-chronicle",
    decal: "kraken/D&D 3.5e/Iron Grimoire.webp",
    towerStyle: "kraken/02 Wizard Spire.png",
    gmIcon: "kraken/07 Quill and Scroll.png",
    diceSet: "Classic Ruby",
    diceFallback: "Gilded",
    chime: "turn-chime",
  },
  // D&D 3.5E
  dnd35: {
    theme: "dungeon",
    decal: "kraken/D&D 3.5e/Dungeon Door.webp",
    towerStyle: "kraken/03 Dwarven Forge.png",
    gmIcon: "kraken/03 GM Screen.png",
    diceSet: "Rune Steel",
    diceFallback: "Rune Steel",
    chime: "turn-chime",
  },
  // D&D 5E / Pathfinder 2e
  dnd5e: {
    theme: "wizards-desk",
    decal: "kraken/D&D 5e/Kraken 5E.webp",
    towerStyle: "kraken/06 Dragon Skull.png",
    gmIcon: "kraken/05 Dragon Eye.png",
    diceSet: "Rose Window",
    diceFallback: "Rose Window",
    chime: "turn-chime",
  },
  // Traveller (Mongoose 2e)
  mgt2: {
    theme: "iron",
    decal: "kraken/Traveller 2e/Free Trader.webp",
    towerStyle: "kraken/08 Jump Core.png",
    gmIcon: "kraken/14 Star Navigator.png",
    diceSet: "Galaxy Trails",
    diceFallback: "Starfall",
    chime: "turn-console",
  },
  // Other Sci-Fi (Apeira Astra, Starforged, SWD6, SWN)
  scifi: {
    theme: "iron",
    decal: "kraken/Sci-Fi/Circuit d20.webp",
    towerStyle: "kraken/08 Jump Core.png",
    gmIcon: "kraken/14 Star Navigator.png",
    diceSet: "Galaxy Trails",
    diceFallback: "Starfall",
    chime: "turn-console",
  },
  // Horror & Grimdark (Call of Cthulhu, Descending Darkness, Forged in the Dark, Cairn)
  horror: {
    theme: "gothic",
    decal: "kraken/D&D 3.5e/Iron Grimoire.webp",
    towerStyle: "kraken/04 Haunted Belfry.png",
    gmIcon: "kraken/09 Skull and Candle.png",
    diceSet: "Abyssal Bronze",
    diceFallback: "Bloodstone",
    chime: "turn-chime",
  },
  // Ironsworn
  ironsworn: {
    theme: "dungeon",
    decal: "kraken/Skull and Tome.webp",
    towerStyle: "kraken/07 Stone Lighthouse.png",
    gmIcon: "kraken/04 Hooded Storyteller.png",
    diceSet: "Rune Steel",
    diceFallback: "Rune Steel",
    chime: "turn-chime",
  },
  // Fate Core / Fate Accelerated
  fate: {
    theme: "modern-light",
    decal: "kraken/Floating Keep.webp",
    towerStyle: "kraken/05 Elven Birch.png",
    gmIcon: "kraken/12 Hourglass of Fate.png",
    diceSet: "Classic Ruby",
    diceFallback: "Classic Ruby",
    chime: "turn-chime",
  },
  // Savage Worlds Adventure Edition (SWADE) & Savage Rifts — Savage Frontier & Rifts (gunmetal, amber brass & ley-line emerald)
  savageworlds: {
    theme: "savage-worlds",
    decal: "kraken/Savage Worlds/Savage Rift Portal.webp",
    towerStyle: "kraken/08 Jump Core.png",
    gmIcon: "kraken/12 Hourglass of Fate.png",
    diceSet: "Rune Steel",
    diceFallback: "Classic Ruby",
    chime: "turn-chime",
  },
  // Crypts & Kingdoms — Emerald & Vellum (Dominic Amann's OSR aesthetic: forest emerald, aged parchment, antique bronze & Oak and Iron dice)
  cryptsandkingdoms: {
    theme: "crypts-and-kingdoms",
    decal: "kraken/Crypts & Kingdoms/Crypts & Kingdoms Crest.webp",
    towerStyle: "kraken/07 Stone Lighthouse.png",
    gmIcon: "kraken/15 Wizard Hat and Dice.png",
    diceSet: "Oak and Iron",
    diceFallback: "Oak and Iron",
    chime: "turn-chime",
  },
  // Fallback (Maelstrom default)
  default: {
    theme: "",
    decal: "kraken",
    towerStyle: "kraken/01 Kraken Lighthouse.png",
    gmIcon: "kraken/01 The Kraken.png",
    diceSet: "Kraken Deep",
    diceFallback: "Classic Ruby",
    chime: "turn-chime",
  },
};

export function isSciFiRuleset(rulesetId = "", rulesetName = "") {
  const id = String(rulesetId || "").toLowerCase();
  const name = String(rulesetName || "").toLowerCase();
  return (
    ["mgt2", "astra", "starforged", "swd6", "swn"].includes(id) ||
    /traveller|astra|starforged|star wars|stars without number|sci-fi|scifi|mothership|alien|cyberpunk/.test(name)
  );
}

export function rulesetThemeKey(rulesetId = "", rulesetName = "") {
  const id = String(rulesetId || "").toLowerCase();
  const name = String(rulesetName || "").toLowerCase();
  // Name checks first for shared manifests (Descending Darkness shares dnd5e; Starforged shares ironsworn)
  if (/descending darkness|cthulhu|horror|vampire|mothership|alien|delta green|mork borg/.test(name)) return "horror";
  if (/starforged/.test(name)) return "scifi";
  if (/traveller/.test(name) || id === "mgt2") return "mgt2";
  if (isSciFiRuleset(id, name)) return "scifi";
  if (/becmi|basic|bx|b\/x|od&d|1974|1977|1981|old[- ]school/.test(name) || ["becmi", "packbecmi", "bfrpg"].includes(id)) return "becmi";
  if (/ad&d|2e/.test(name) || id === "adnd2e") return "adnd2e";
  if (/\bpfrpg\b|pathfinder\s*1/i.test(name) || id === "packpfrpg" || id === "pfrpg") return "pfrpg";
  if (/3\.5/.test(name) || id === "dnd35") return "dnd35";
  if (/5e|pathfinder 2/.test(name) || id === "dnd5e") return "dnd5e";
  if (/castles/.test(name) || id === "cnc") return "cnc";
  if (["coc", "packcoc", "forged", "cairn"].includes(id) || /forged|blades|cairn/.test(name)) return "horror";
  if (id === "ironsworn" || /ironsworn/.test(name)) return "ironsworn";
  if (id === "packsavageworlds" || id === "savageworlds" || /savage\s*worlds|\bswade\b|savage\s*rifts/i.test(name)) return "savageworlds";
  if (id === "cryptsandkingdoms" || id === "packcryptsandkingdoms" || /crypts\s*&?\s*kingdoms/i.test(name)) return "cryptsandkingdoms";
  if (id === "fate" || /fate/.test(name)) return "fate";
  return "default";
}

export function rulesetThemeProfile(rulesetId = "", rulesetName = "") {
  return RULESET_THEMES[rulesetThemeKey(rulesetId, rulesetName)] ?? RULESET_THEMES.default;
}
