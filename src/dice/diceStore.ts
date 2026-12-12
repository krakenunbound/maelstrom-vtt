// 3D dice, the parts that need no three.js: this seat's dice settings, how
// its next roll is thrown, and which chat cards are still rolling (a card
// shows its result when its dice have landed, as FG's onDiceLanded).

import type { ChatLine, RollResult } from "../session/useSession";

// The design on the dice (the Gilded Die's six, and more), what they are made
// of, the numbers' lettering, and an effect that follows them as they roll.
export type DiceTheme =
  | "classic" | "dragonhide" | "starfall" | "bone" | "magma" | "leviathan" | "marble" | "swirl" | "speckle" | "wood" | "runes" | "stripes"
  // The Gilded Die's newer themes (gilded.ts draws them).
  | "aether" | "reliquary" | "rosewindow" | "gilded" | "emerald" | "frost" | "obsidian" | "bloodstone" | "arcane" | "void" | "hero"
  | "monster" | "wizard" | "bard" | "necromancer" | "goblin" | "wyrm" | "ghost" | "undead" | "traveller" | "mythos"
  // A dice pack's own picture on the faces (texture, and glowTexture: what shines), dicePacks.ts.
  | "picture";
// design: the theme's own finish (the Gilded Die's: its glass, metal or enamel, inner crystal, gems).
export type DiceMaterial = "plastic" | "glass" | "metal" | "pearl" | "stone" | "wood" | "design";
export type DiceEffect =
  | "none" | "sparkles" | "fire" | "frost" | "arcane" | "shadow" | "glow" | "aura" | "wisp" | "spark" | "embers" | "holy" | "charge" | "notes" | "ion"
  | "blood" | "leaves" | "slash" | "shuriken" | "arrows" | "caltrops" | "runes";
export type DiceFont = "classic" | "bold" | "runic" | "script" | "glow" | "metal" | "engrave";
// accent: the second colour of two-colour designs. crit: a natural 20 bursts gold, a 1 red.
// pips: a d6 shows pips, not numbers.
export const DIE_COLOR_KEYS = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"] as const;
export type DieColors = Partial<Record<(typeof DIE_COLOR_KEYS)[number], string>>;
export const DICE_INCLUSIONS = ["crystal", "nebula", "ember", "goldleaf", "kraken", "shards"] as const;
export type DiceInclusion = (typeof DICE_INCLUSIONS)[number];
export const DICE_EMBLEMS = ["axe", "lute", "sunburst", "paw", "swords", "palm", "shield", "arrows", "dagger", "flame", "eye", "spellbook"] as const;
export type DiceEmblem = (typeof DICE_EMBLEMS)[number];
export type DiceLook = { dieColors?: DieColors; inclusion?: DiceInclusion; emblem?: string; theme: DiceTheme; body: string; ink: string; accent: string; material: DiceMaterial; effect: DiceEffect; font: DiceFont; crit: boolean; pips?: boolean; texture?: string; glowTexture?: string };

export function sameDiceLook(a: DiceLook, b: DiceLook) {
  return (["theme", "body", "ink", "accent", "material", "effect", "font", "texture", "glowTexture", "inclusion", "emblem"] as const).every((key) => a[key] === b[key])
    && Boolean(a.pips) === Boolean(b.pips) && a.crit === b.crit
    && DIE_COLOR_KEYS.every((key) => a.dieColors?.[key] === b.dieColors?.[key]);
}

export const DESIGNS: { id: DiceTheme; name: string }[] = [
  { id: "classic", name: "Solid" },
  { id: "marble", name: "Marble" },
  { id: "swirl", name: "Swirl" },
  { id: "speckle", name: "Speckle" },
  { id: "stripes", name: "Stripes" },
  { id: "wood", name: "Wood grain" },
  { id: "runes", name: "Runes" },
  { id: "dragonhide", name: "Dragonhide" },
  { id: "starfall", name: "Starfall" },
  { id: "bone", name: "Bone" },
  { id: "magma", name: "Magma" },
  { id: "leviathan", name: "Leviathan" },
  { id: "aether", name: "Aether" },
  { id: "emerald", name: "Emerald" },
  { id: "frost", name: "Frostcrystal" },
  { id: "obsidian", name: "Obsidian" },
  { id: "void", name: "Voidglass" },
  { id: "ghost", name: "Ghost" },
  { id: "reliquary", name: "Reliquary" },
  { id: "rosewindow", name: "Rose window" },
  { id: "gilded", name: "Gilded" },
  { id: "bloodstone", name: "Bloodstone" },
  { id: "hero", name: "Champion" },
  { id: "monster", name: "Behemoth" },
  { id: "wyrm", name: "Wyrmscale" },
  { id: "undead", name: "Gravewrought" },
  { id: "arcane", name: "Arcane seal" },
  { id: "wizard", name: "Wizard" },
  { id: "bard", name: "Bard" },
  { id: "necromancer", name: "Necromancer" },
  { id: "goblin", name: "Goblin scrap" },
  { id: "traveller", name: "Imperial" },
  { id: "mythos", name: "Mythos" },
];
export const MATERIALS: { id: DiceMaterial; name: string }[] = [
  { id: "plastic", name: "Resin" },
  { id: "glass", name: "Glass" },
  { id: "metal", name: "Metal" },
  { id: "pearl", name: "Pearl" },
  { id: "stone", name: "Stone" },
  { id: "wood", name: "Wood" },
  { id: "design", name: "Its own" },
];
export const EFFECTS: { id: DiceEffect; name: string }[] = [
  { id: "none", name: "None" },
  { id: "sparkles", name: "Sparkles" },
  { id: "fire", name: "Fire" },
  { id: "frost", name: "Frost" },
  { id: "arcane", name: "Arcane" },
  { id: "shadow", name: "Shadow" },
  { id: "glow", name: "Glow" },
  { id: "aura", name: "Soft glow" },
  { id: "spark", name: "Sparks" },
  { id: "embers", name: "Embers" },
  { id: "wisp", name: "Ectoplasm" },
  { id: "holy", name: "Holy motes" },
  { id: "charge", name: "Charged orb" },
  { id: "notes", name: "Music" },
  { id: "ion", name: "Ion streak" },
  { id: "blood", name: "Blood splatter" },
  { id: "leaves", name: "Leaves" },
  { id: "slash", name: "Blade slash" },
  { id: "shuriken", name: "Ki stars" },
  { id: "arrows", name: "Arrows" },
  { id: "caltrops", name: "Caltrops" },
  { id: "runes", name: "Rune circle" },
];
export const FONTS: { id: DiceFont; name: string }[] = [
  { id: "classic", name: "Classic" },
  { id: "bold", name: "Bold" },
  { id: "runic", name: "Carved" },
  { id: "script", name: "Script" },
  { id: "glow", name: "Glowing" },
  { id: "metal", name: "Gilt" },
  { id: "engrave", name: "Engraved" },
];
// Where the dice leave the hand and how fast, as fractions of the window (per second).
export type DiceThrow = { x: number; y: number; vx: number; vy: number };

const set = (name: string, look: Partial<DiceLook> & Pick<DiceLook, "theme" | "body" | "ink">): { name: string } & DiceLook => ({
  name,
  accent: "#d8b46a",
  material: "plastic",
  effect: "none",
  font: "classic",
  crit: true,
  ...look,
});

// Ready-made sets: the Gilded Die's, in its five groups, and Kraken's own (SET_GROUPS says which).
export const SET_GROUPS: { name: string; sets: string[] }[] = [
  { name: "Cores", sets: ["Aether Core", "Emerald Cut", "Frostcrystal", "Obsidian Glass", "Voidglass", "Ghost"] },
  { name: "Relics", sets: ["Reliquary", "Rose Window", "Classic Ruby", "Gilded", "Bloodstone", "Champion"] },
  { name: "Wilds", sets: ["Dragonhide", "Wyrmscale", "Behemoth", "Ancient Bone", "Gravewrought", "Leviathan", "Magma Vein"] },
  { name: "Classes", sets: ["Arcane Seal", "Wizard", "Bard", "Necromancer", "Goblin Scrap"] },
  { name: "Worlds", sets: ["Starfall", "Imperial", "Mythos"] },
  { name: "Maelstrom", sets: ["Frost Glass", "Molten Gold", "Arcane Pearl", "Obsidian", "Carrara", "Oak and Iron", "Rune Steel", "Kraken Deep"] },
];
export const PRESETS: ({ name: string } & DiceLook)[] = [
  set("Aether Core", { theme: "aether", body: "#1c6dff", ink: "#e8944a", material: "design", effect: "aura", font: "metal" }),
  set("Reliquary", { theme: "reliquary", body: "#8a1c30", ink: "#f4f7fb", material: "design", effect: "spark", font: "metal" }),
  set("Rose Window", { theme: "rosewindow", body: "#f0d48a", ink: "#fff1b0", material: "design", effect: "aura", font: "metal" }),
  set("Classic Ruby", { theme: "classic", body: "#9d2136", ink: "#f9e7c1", material: "design", effect: "spark" }),
  set("Gilded", { theme: "gilded", body: "#e2b34a", ink: "#3a2412", material: "design", effect: "spark", font: "engrave" }),
  set("Emerald Cut", { theme: "emerald", body: "#12a265", ink: "#f8efb4", material: "design", effect: "aura", font: "metal" }),
  set("Frostcrystal", { theme: "frost", body: "#c5ecff", ink: "#123044", material: "design", effect: "frost" }),
  set("Obsidian Glass", { theme: "obsidian", body: "#12141c", ink: "#dbe7ff", material: "design", effect: "aura", font: "glow" }),
  set("Dragonhide", { theme: "dragonhide", body: "#245b3b", ink: "#f5d99d", material: "design", effect: "embers" }),
  set("Bloodstone", { theme: "bloodstone", body: "#4c1224", ink: "#ffd7a1", material: "design", effect: "spark", font: "metal" }),
  set("Ancient Bone", { theme: "bone", body: "#d8c49c", ink: "#3a281d", material: "design", effect: "wisp", font: "engrave" }),
  set("Leviathan", { theme: "leviathan", body: "#126d73", ink: "#dcfff5", material: "design", effect: "aura" }),
  set("Magma Vein", { theme: "magma", body: "#541d20", ink: "#ffd26f", material: "design", effect: "embers", font: "glow" }),
  set("Starfall", { theme: "starfall", body: "#101c4c", ink: "#e8f3ff", material: "design", effect: "sparkles", font: "glow" }),
  set("Arcane Seal", { theme: "arcane", body: "#1a0d36", ink: "#f0d78c", material: "design", effect: "charge", font: "glow" }),
  set("Voidglass", { theme: "void", body: "#0c0714", ink: "#ead9ff", material: "design", effect: "wisp", font: "glow" }),
  set("Champion", { theme: "hero", body: "#e7edf4", ink: "#8a5a18", material: "design", effect: "holy", font: "metal" }),
  set("Behemoth", { theme: "monster", body: "#3a1428", ink: "#ffd0b0", material: "design", effect: "embers" }),
  set("Wizard", { theme: "wizard", body: "#142044", ink: "#d7ecff", material: "design", effect: "charge", font: "glow" }),
  set("Bard", { theme: "bard", body: "#6e243f", ink: "#f0d78c", material: "design", effect: "notes", font: "metal" }),
  set("Necromancer", { theme: "necromancer", body: "#121610", ink: "#b6ff8a", material: "design", effect: "wisp", font: "glow" }),
  set("Goblin Scrap", { theme: "goblin", body: "#6a7340", ink: "#f3e7a2", material: "design", effect: "spark" }),
  set("Wyrmscale", { theme: "wyrm", body: "#1a120c", ink: "#f0c56a", material: "design", effect: "embers", font: "metal" }),
  set("Ghost", { theme: "ghost", body: "#d5fff4", ink: "#f4fffc", material: "design", effect: "wisp", font: "glow" }),
  set("Gravewrought", { theme: "undead", body: "#8a9078", ink: "#2a261c", material: "design", effect: "wisp", font: "engrave" }),
  set("Imperial", { theme: "traveller", body: "#8aa0a8", ink: "#d8fbff", material: "design", effect: "ion", font: "metal" }),
  set("Mythos", { theme: "mythos", body: "#10241c", ink: "#e7ff8a", material: "design", effect: "wisp", font: "glow" }),
  set("Frost Glass", { theme: "classic", body: "#9fd8ff", ink: "#ffffff", material: "glass", effect: "frost" }),
  set("Molten Gold", { theme: "classic", body: "#d9a63a", ink: "#3b1d05", material: "metal", effect: "fire", font: "bold" }),
  set("Arcane Pearl", { theme: "swirl", body: "#4b2a7a", accent: "#4fd6d0", ink: "#f4e9ff", material: "pearl", effect: "arcane", font: "runic" }),
  set("Obsidian", { theme: "classic", body: "#17121c", ink: "#c9a2ff", material: "glass", effect: "shadow" }),
  set("Carrara", { theme: "marble", body: "#ece8e1", accent: "#6d6a73", ink: "#1f2a44", material: "stone", font: "runic" }),
  set("Oak and Iron", { theme: "wood", body: "#8a5a2f", accent: "#3c2412", ink: "#f1dfb8", material: "wood", effect: "spark", font: "bold" }),
  set("Rune Steel", { theme: "runes", body: "#5a6470", accent: "#7fe7ff", ink: "#e9f6ff", material: "metal", effect: "arcane", font: "runic" }),
  set("Kraken Deep", { theme: "speckle", body: "#0f3b44", accent: "#4fd6d0", ink: "#f2d08d", effect: "sparkles" }),
];

// tray, roll: how big the tray's dice and the dice on the table are (FG's Tray and Roll sizes), 1 = 100%.
// npc, damage: FG's other dice sets, the GM's dice for the creatures they roll
// for, and the dice for damage rolls (anyone's); null is "as my dice".
// color: this person's colour on the map (their pings and their ink); null is the table's colour for their name.
// These are the user tier: kept by the GM's app under the person's name (prefs.cjs), so
// they follow them to any browser, past a reload, a restart and signing in again.
// readAloud: the GM's read-aloud also shown on this screen as a bubble (off: only in chat).
// turnCard: whose turn it is (a portrait card) for every turn. turnSound, turnBanner: when this person's turn comes round on the combat tracker, a chime, and a banner across the screen.
// FG's KALT: Alt held, unless this person has Alt off (another program's key).
export const altHeld = (event: { altKey: boolean }) => event.altKey && settings.useAlt !== false;
// A dice set's drag (FG's dice skin): its whole look.
export const DICE_LOOK_DRAG = "text/kraken-dice-look";
export type DiceSettings = { show: boolean; trails?: boolean; sound: boolean; volume: number; tray: number; roll: number; look: DiceLook; npc: DiceLook | null; damage: DiceLook | null; color: string | null; turnSound: boolean; turnBanner: boolean; turnCard?: boolean; readAloud?: boolean; whisperSound?: boolean; manualDice?: boolean; turnFocus?: "on" | "select" | "off"; tokenFloats?: boolean; speechBubbles?: boolean; speechSeconds?: number; useAlt?: boolean; effectsShort?: boolean; reopenWindows?: boolean; toastCombat?: number; toastInterface?: number; combatList?: number; themeOverride?: string; sheetStyle?: string; tokenEffectsLocal?: "" | "full" | "icons" | "off"; diceInChatLocal?: boolean | null; towerExternalLocal?: boolean | null; stageDisplayLocal?: "" | "show" | "dim" | "hide"; stageAutoHideMapLocal?: "" | "yes" | "no"; textSize?: number; reduceMotion?: "system" | "on" | "off"; colorSafe?: boolean; firstRun?: Record<string, { done?: string[]; hidden?: boolean }> };
export type DiceSet = "look" | "npc" | "damage";
type SettingsPatch = Partial<Omit<DiceSettings, "look" | "npc" | "damage">> & { look?: Partial<DiceLook>; npc?: Partial<DiceLook> | null; damage?: Partial<DiceLook> | null };
const { name: _first, ...firstLook } = PRESETS.find((preset) => preset.name === "Classic Ruby") ?? PRESETS[0];
const DEFAULTS: DiceSettings = { show: true, trails: true, sound: true, volume: 0.7, tray: 1, roll: 1, look: firstLook, npc: null, damage: null, color: null, turnSound: true, turnBanner: true };

// A look from another seat (or an older one) with whatever it leaves out filled in.
export function fullLook(look: Partial<DiceLook>): DiceLook {
  return { ...firstLook, theme: "classic", material: "plastic", effect: "none", font: "classic", crit: true, accent: "#d8b46a", pips: false, ...look } as DiceLook;
}


// The dice that can be drawn: d4 to d20, d66 as two d6s, and d100 as two d10s.
// d2 and d3 are thrown as a d6 numbered 1-2 three times or 1-3 twice, as real ones are.
export const SHAPED = new Set([2, 3, 4, 6, 8, 10, 12, 20, 66, 100]);
export const SIX_SIDED: Record<number, string[]> = { 2: ["1", "2", "1", "2", "1", "2"], 3: ["1", "2", "3", "1", "2", "3"] };
// A Fate die (dF): a d6 with two plus faces, two minus and two blank, a plus
// opposite each minus (the faces are in the d6's opposite pairs: 0-1, 2-3, 4-5).
export const FATE_FACES = ["+", "−", "+", "−", " ", " "];
// The tray's own number for a Fate die (its formula is dF) and Traveller D66 (d66).
export const FATE_SIDES = -3;
export const D66_SIDES = 66;
export const D66_TRAY_FACES = ["11", "22", "33", "44", "55", "66"];
export const fateFace = (value: number) => (value > 0 ? "+" : value < 0 ? "−" : " ");

function load(): DiceSettings {
  try {
    const saved = JSON.parse(window.localStorage.getItem("kraken-dice") ?? "null");
    if (saved && typeof saved === "object")
      return { ...DEFAULTS, ...saved, look: { ...DEFAULTS.look, ...(saved.look ?? {}) }, npc: saved.npc ? fullLook(saved.npc) : null, damage: saved.damage ? fullLook(saved.damage) : null, color: typeof saved.color === "string" ? saved.color : null };
  } catch {
    /* defaults */
  }
  return DEFAULTS;
}

let settings: DiceSettings = typeof window === "undefined" ? DEFAULTS : load();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const keep = () => {
  try {
    window.localStorage.setItem("kraken-dice", JSON.stringify(settings));
  } catch {
    /* only this browser forgets */
  }
};
// The GM's app, which keeps these for this person (set when the seat is taken).
let sink: ((patch: Record<string, unknown>) => void) | null = null;
const SERVER_KEYS = ["show", "trails", "sound", "volume", "tray", "roll", "look", "npc", "damage", "color", "turnSound", "turnBanner", "turnCard", "readAloud", "whisperSound", "manualDice", "turnFocus", "tokenFloats", "speechBubbles", "speechSeconds", "useAlt", "effectsShort", "reopenWindows", "toastCombat", "toastInterface", "combatList", "themeOverride", "sheetStyle", "tokenEffectsLocal", "diceInChatLocal", "towerExternalLocal", "stageDisplayLocal", "stageAutoHideMapLocal", "textSize", "reduceMotion", "colorSafe", "firstRun"] as const;
const forServer = (from: Partial<DiceSettings>) => Object.fromEntries(SERVER_KEYS.filter((key) => from[key] !== undefined).map((key) => [key, from[key]]));
function adopt(saved: Record<string, unknown>) {
  const look = saved.look && typeof saved.look === "object" ? fullLook(saved.look as Partial<DiceLook>) : DEFAULTS.look;
  const other = (value: unknown) => (value && typeof value === "object" ? fullLook(value as Partial<DiceLook>) : null);
  settings = {
    show: typeof saved.show === "boolean" ? saved.show : DEFAULTS.show,
    trails: typeof saved.trails === "boolean" ? saved.trails : true,
    sound: typeof saved.sound === "boolean" ? saved.sound : DEFAULTS.sound,
    volume: typeof saved.volume === "number" ? saved.volume : DEFAULTS.volume,
    tray: typeof saved.tray === "number" ? saved.tray : DEFAULTS.tray,
    roll: typeof saved.roll === "number" ? saved.roll : DEFAULTS.roll,
    look,
    npc: other(saved.npc),
    damage: other(saved.damage),
    color: typeof saved.color === "string" ? saved.color : null,
    turnSound: typeof saved.turnSound === "boolean" ? saved.turnSound : DEFAULTS.turnSound,
    // FG's Speech: Play sound on whisper (CWHR, on): a chime when a whisper comes to you.
    whisperSound: typeof saved.whisperSound === "boolean" ? saved.whisperSound : true,
    // FG's Dice: Manual entry (MANUALROLL, off): a roll asks for the faces of this person's own dice.
    manualDice: saved.manualDice === true,
    // FG's Turn: Token center and/or select (CMAT, on): at this person's turn the map centres on their token, or
    // centres and selects it.
    turnFocus: saved.turnFocus === "select" || saved.turnFocus === "off" ? saved.turnFocus : "on",
    // FG's Token: Combat actions (TOKEN_COMBAT) and Speech: Display location (CHATMAP): damage and healing
    // floating over tokens, and speech in bubbles over the speaker's token (else in the chat only).
    tokenFloats: saved.tokenFloats !== false,
    speechBubbles: saved.speechBubbles !== false,
    // FG's Speech: Map display duration: as long as it takes to read (0), or a set number of seconds.
    speechSeconds: [0, 3, 5, 10, 20].includes(Number(saved.speechSeconds)) ? Number(saved.speechSeconds) : 0,
    // FG's Input: Use Alt key for game actions (KALT, on): off, Alt does nothing at the table (another program's).
    useAlt: saved.useAlt !== false,
    // FG's Effect: Short summary display (EFFSHORT, on): a tracker row's effects as their first part (* when there is
    // more), their time and [T] when targeted.
    effectsShort: saved.effectsShort !== false,
    // FG's Desktop: Restore windows on start (WSAV, on): the windows open when this person left open again.
    reopenWindows: saved.reopenWindows !== false,
    // Combat actions and Interface actions: seconds a toast shows (0: none). Combat toasts are off by default: the chat already has every line.
    toastCombat: [0, 3, 5, 10].includes(Number(saved.toastCombat)) ? Number(saved.toastCombat) : 0,
    toastInterface: [0, 3, 5, 10].includes(Number(saved.toastInterface)) ? Number(saved.toastInterface) : 3,
    // FG's Desktop: Combat list size (DESKTOPCTSIZE, 6): the creatures shown in turn order during a fight (0: none).
    combatList: [0, 6, 8, 10, 12].includes(Number(saved.combatList)) ? Number(saved.combatList) : 6,
    turnBanner: typeof saved.turnBanner === "boolean" ? saved.turnBanner : DEFAULTS.turnBanner,
    ...(typeof saved.turnCard === "boolean" ? { turnCard: saved.turnCard } : {}),
    ...(typeof saved.readAloud === "boolean" ? { readAloud: saved.readAloud } : {}),
    ...(typeof saved.themeOverride === "string" ? { themeOverride: saved.themeOverride } : {}),
    // The look of character sheets on this person's screen (Settings > Themes): "" the standard sheet, "herald".
    ...(typeof saved.sheetStyle === "string" ? { sheetStyle: saved.sheetStyle } : {}),
    ...(saved.tokenEffectsLocal === "" || saved.tokenEffectsLocal === "full" || saved.tokenEffectsLocal === "icons" || saved.tokenEffectsLocal === "off" ? { tokenEffectsLocal: saved.tokenEffectsLocal } : {}),
    ...(typeof saved.diceInChatLocal === "boolean" || saved.diceInChatLocal === null ? { diceInChatLocal: saved.diceInChatLocal } : {}),
    ...(typeof saved.towerExternalLocal === "boolean" || saved.towerExternalLocal === null ? { towerExternalLocal: saved.towerExternalLocal } : {}),
    ...(saved.stageDisplayLocal === "" || saved.stageDisplayLocal === "show" || saved.stageDisplayLocal === "dim" || saved.stageDisplayLocal === "hide" ? { stageDisplayLocal: saved.stageDisplayLocal } : {}),
    ...(saved.stageAutoHideMapLocal === "" || saved.stageAutoHideMapLocal === "yes" || saved.stageAutoHideMapLocal === "no" ? { stageAutoHideMapLocal: saved.stageAutoHideMapLocal } : {}),
    // Accessibility (Settings > You at the table): text size (0.85 to 1.5 of the browser's), less motion (follow the
    // device, on, off), and the colour-blind-safe palette for sides and health.
    ...(typeof saved.textSize === "number" && saved.textSize >= 0.85 && saved.textSize <= 1.5 ? { textSize: saved.textSize } : {}),
    ...(saved.reduceMotion === "system" || saved.reduceMotion === "on" || saved.reduceMotion === "off" ? { reduceMotion: saved.reduceMotion } : {}),
    ...(typeof saved.colorSafe === "boolean" ? { colorSafe: saved.colorSafe } : {}),
    // The GM's Getting started checklist, per campaign: the steps done, and the card closed or shown again.
    ...(saved.firstRun && typeof saved.firstRun === "object" ? { firstRun: saved.firstRun as DiceSettings["firstRun"] } : {}),
  };
  keep();
  changed();
}

export const diceStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  settings: () => settings,
  update(patch: SettingsPatch) {
    // A set given parts starts from what it was, or from my dice.
    const other = (key: "npc" | "damage") => (patch[key] === undefined ? settings[key] : patch[key] === null ? null : { ...(settings[key] ?? settings.look), ...patch[key] });
    settings = { ...settings, ...patch, look: { ...settings.look, ...(patch.look ?? {}) }, npc: other("npc"), damage: other("damage") };
    keep();
    changed();
    // What changed goes to the GM's app, which keeps it under this person's name.
    const touched = Object.fromEntries(Object.keys(patch).map((key) => [key, settings[key as keyof DiceSettings]]));
    sink?.(forServer(touched as Partial<DiceSettings>));
  },
  // A seat taken: the person's own settings come from the GM's app. Someone it
  // keeps nothing for yet (their first sitting, or settings made before it kept
  // them) gives it what this browser has, so nothing they chose is lost.
  connect(send: (patch: Record<string, unknown>) => void, saved: unknown) {
    sink = send;
    if (saved && typeof saved === "object" && Object.keys(saved).length > 0) adopt(saved as Record<string, unknown>);
    else send(forServer(settings));
  },
  // The GM's app says what this person's settings are now (changed at another browser, or by the agent).
  adopt: (saved: unknown) => (saved && typeof saved === "object" ? adopt(saved as Record<string, unknown>) : undefined),
  disconnect() {
    sink = null;
    rolling.reset();
  },
};

// The character tier: a character's own dice, kept on its record (data.dice),
// used for every roll made as that character; null when it uses its player's dice.
export type CharacterDice = { look?: DiceLook; damage?: DiceLook };
export function characterDice(record: { data?: unknown } | null | undefined): CharacterDice | null {
  const dice = (record?.data as { dice?: { look?: Partial<DiceLook>; damage?: Partial<DiceLook> } } | undefined)?.dice;
  if (!dice || typeof dice !== "object" || (!dice.look && !dice.damage)) return null;
  return { ...(dice.look ? { look: fullLook(dice.look) } : {}), ...(dice.damage ? { damage: fullLook(dice.damage) } : {}) };
}

// --- How this seat's next roll is thrown ------------------------------------

let explicitThrow: { value: DiceThrow; at: number } | null = null;
let lastPress: { x: number; y: number; at: number } | null = null;

if (typeof window !== "undefined") {
  // A roll asked for by a click is thrown from where the click was, toward the middle.
  window.addEventListener("pointerdown", (event) => (lastPress = { x: event.clientX, y: event.clientY, at: performance.now() }), true);
}

// A die dragged from the tray and let go: thrown the way the hand moved.
export function setThrow(value: DiceThrow) {
  explicitThrow = { value, at: performance.now() };
  // How hard (screens a second), for checks.
  if (typeof document !== "undefined") document.documentElement.dataset.lastThrow = Math.hypot(value.vx, value.vy).toFixed(2);
}

function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

// What goes with a roll request: the throw and how this seat's dice look.
export function throwIntent(): { throw?: DiceThrow; look: DiceLook; looks?: { npc?: DiceLook; damage?: DiceLook } } {
  const now = performance.now();
  const look = settings.look;
  // The other sets go along (including empty when cleared, so the host drops any previous override).
  const looks = { looks: { ...(settings.npc ? { npc: settings.npc } : {}), ...(settings.damage ? { damage: settings.damage } : {}) } };
  if (explicitThrow && now - explicitThrow.at < 1500) {
    const value = explicitThrow.value;
    explicitThrow = null;
    return { throw: value, look, ...looks };
  }
  if (lastPress && now - lastPress.at < 2500 && typeof window !== "undefined") {
    const x = clamp(lastPress.x / window.innerWidth, 0.02, 0.98);
    const y = clamp(lastPress.y / window.innerHeight, 0.02, 0.98);
    const dx = 0.5 - x || 0.01;
    const dy = 0.45 - y || 0.01;
    const length = Math.hypot(dx, dy);
    return { throw: { x, y, vx: (dx / length) * 0.75, vy: (dy / length) * 0.75 }, look, ...looks };
  }
  return { look, ...looks };
}

// --- Cards still rolling ----------------------------------------------------

export function lineKey(line: ChatLine) {
  return `${line.at}|${line.id}|${line.roll?.label ?? ""}|${line.roll?.formula ?? ""}|${line.roll?.total ?? ""}`;
}

export function hasShapedDice(roll: RollResult) {
  return (roll.terms ?? []).some((term) => term.kind === "dice" && SHAPED.has(term.sides) && term.rolls.length > 0);
}

const pending = new Map<string, ReturnType<typeof setTimeout>>();
const queue: ChatLine[] = [];
const settledQueue: (() => void)[] = [];
const lineCallbacks = new Map<string, (() => void)[]>();
let settleTimer: ReturnType<typeof setTimeout> | undefined;
let lastPendingKey = "";
const pendingListeners = new Set<() => void>();
let layers = 0;
let version = 0;
const cancelSettlement = () => {
  clearTimeout(settleTimer);
  settleTimer = undefined;
};
function deliver(callbacks: (() => void)[]) {
  for (const fn of callbacks) {
    try {
      fn();
    } catch {
      /* a deferred UI update never blocks the rest */
    }
  }
}
// force: run what waits even with dice still in the air (it waited long enough: a window in the background throttles
// the dice, and a busy table keeps throwing; the table's state must not fall behind).
const flushSettled = (force = false) => {
  if ((pending.size > 0 && !force) || settledQueue.length === 0) return;
  cancelSettlement();
  deliver(settledQueue.splice(0));
};
const pendingChanged = () => {
  version += 1;
  pendingListeners.forEach((listener) => listener());
  flushSettled();
};

export const rolling = {
  subscribe(listener: () => void) {
    pendingListeners.add(listener);
    return () => pendingListeners.delete(listener);
  },
  version: () => version,
  has: (line: ChatLine) => pending.has(lineKey(line)),
  // Any dice still in the air (a damage roll landing while its wound line has already come).
  busy: () => pending.size > 0,
  // Drop all queued roll callbacks and fallback timers when leaving or switching tables
  // so an old campaign's dice never leak state into the next table (MVT-20261206-170).
  reset() {
    cancelSettlement();
    for (const handle of pending.values()) clearTimeout(handle);
    pending.clear();
    queue.length = 0;
    settledQueue.length = 0;
    lineCallbacks.clear();
    lastPendingKey = "";
    version += 1;
    pendingListeners.forEach((listener) => listener());
  },
  // Run now if no 3D dice are rolling; otherwise run in FIFO order the moment ALL active throws naturally stop.
  // Safety fallback at 12 seconds (matching arrived's cap) so a backgrounded window never hangs forever.
  whenSettled(fn: () => void) {
    if (pending.size === 0) {
      fn();
      return;
    }
    // One deadline for this batch. A timer from a finished batch must never
    // force the next batch to appear while its dice are still moving.
    settledQueue.push(fn);
    settleTimer ??= setTimeout(() => flushSettled(true), 12000);
    return () => {
      const index = settledQueue.indexOf(fn);
      if (index !== -1) settledQueue.splice(index, 1);
      if (!settledQueue.length) cancelSettlement();
    };
  },
  // Run now if this specific chat line's 3D dice have already stopped (or 3D dice are off);
  // otherwise run the moment this line's 3D dice naturally stop on the table.
  whenLineLanded(line: ChatLine, fn: () => void) {
    const key = lineKey(line);
    if (!pending.has(key)) {
      fn();
      return;
    }
    const list = lineCallbacks.get(key) ?? [];
    list.push(fn);
    lineCallbacks.set(key, list);
  },
  // Run now if the most recently thrown roll has already stopped; otherwise run the moment THAT throw stops
  // (so Attack 1's damage outcome is never delayed behind Attack 2's or Next Turn's dice).
  whenLastRollLanded(fn: () => void) {
    if (!lastPendingKey || !pending.has(lastPendingKey)) {
      fn();
      return;
    }
    const list = lineCallbacks.get(lastPendingKey) ?? [];
    list.push(fn);
    lineCallbacks.set(lastPendingKey, list);
  },
  // A roll arrived live: its dice are thrown, and its card waits for them.
  arrived(line: ChatLine) {
    if (!line.roll || !settings.show || layers === 0 || !hasShapedDice(line.roll)) return;
    const key = lineKey(line);
    if (!pending.has(key)) pending.set(key, setTimeout(() => rolling.landed(line), 12000));
    lastPendingKey = key;
    queue.push(line);
    pendingChanged();
  },
  landed(line: ChatLine) {
    const key = lineKey(line);
    const timer = pending.get(key);
    if (timer === undefined) return;
    clearTimeout(timer);
    pending.delete(key);
    const callbacks = lineCallbacks.get(key);
    if (callbacks) {
      lineCallbacks.delete(key);
      deliver(callbacks);
    }
    pendingChanged();
  },
  take(): ChatLine[] {
    return queue.splice(0, queue.length);
  },
  // The dice layer is there to throw them (it may fail: no WebGL).
  attach() {
    layers += 1;
    return () => {
      layers -= 1;
      if (layers === 0) {
        // A quality change can replace the renderer mid-roll. Complete those
        // results once. A session reset has already discarded its callbacks.
        for (const handle of pending.values()) clearTimeout(handle);
        pending.clear();
        queue.length = 0;
        const remaining = [...lineCallbacks.values()];
        lineCallbacks.clear();
        lastPendingKey = "";
        for (const list of remaining) deliver(list);
        pendingChanged();
      }
    };
  },
};

// A roll into the dice tower whose result this seat does not see: the dice
// still drop into the tower.
export type TowerDrop = { sides: number[]; from: DiceThrow; to: { x: number; y: number } };
const towerListeners = new Set<(drop: TowerDrop) => void>();
export const tower = {
  subscribe(listener: (drop: TowerDrop) => void) {
    towerListeners.add(listener);
    return () => towerListeners.delete(listener);
  },
  drop(drop: TowerDrop) {
    towerListeners.forEach((listener) => listener(drop));
  },
};

// A secret / behind-the-screen / Dice Tower roll seen by other seats as unmarked
// dark Shadow Dice rolling across the screen (no numbers, pips, or crit/fumble cues).
export type ShadowRoll = { sides: number[]; throw?: DiceThrow };
const shadowListeners = new Set<(roll: ShadowRoll) => void>();
export const shadow = {
  subscribe(listener: (roll: ShadowRoll) => void) {
    shadowListeners.add(listener);
    return () => shadowListeners.delete(listener);
  },
  throw(roll: ShadowRoll) {
    if (!settings.show || !roll.sides?.length) return;
    shadowListeners.forEach((listener) => listener(roll));
  },
};
