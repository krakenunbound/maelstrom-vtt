import type { TableCombatVfxOptions } from "../table/combatVfxPrefs";
import type { QuickSlot } from "./chatTypes";

// afk: away (/afk); idle: no input for a while; hand: a raised hand; lost: the connection dropped, a reconnect awaited.
export type Seat = { id: string; name: string; role: "dm" | "player"; afk?: boolean; idle?: boolean; hand?: boolean; lost?: boolean };

// The GM's Ban list (kept with the campaign).
export type Ban = { name: string; address: string; at: number };

// A line drawn on the map, for everyone (by "" is the GM's).
export type CalendarNote = { id: string; year: number; day: number; by: string; color: string | null; text: string; shown: boolean; at: number };

// Progress clocks on the table (clocks.cjs) and the GM's Score panel (Forged in the Dark).
export type TableClock = { id: string; name: string; segments: number; filled: number; kind: string; shown: boolean; rival: string; after: string; note: string; locked: boolean };
export type ScoreState = { phase: "free" | "score" | "downtime"; position: string; effect: string; target: string; targetTier: number; plan: string; detail: string; engagement: { result: string; highest: number; dice: number; position: string } | null };
export type ClocksView = { clocks: TableClock[]; score: ScoreState };

// A holiday on its days (FG's): month 0-based, day 1-based, days long; builtin: the calendar's own, else the GM's.
export type CalendarHoliday = { id?: string; name: string; month: number; monthName?: string; day: number; days: number; builtin?: boolean };
export type CalendarView = { id: string; year: number; day: number; hour: number; minute: number; today: string; calendars: { id: string; name: string }[]; notes: CalendarNote[]; holidays?: CalendarHoliday[]; moons?: { name: string; phase: string; dayOfCycle: number; cycle: number }[] };

// The table's own options, set by the GM (electron/tableServer.cjs savedOptions).
export type SoundTrigger = { id: string; name: string; on: string; match: string; result: string; sound: string; enabled: boolean; pack?: string };

// A sound pack read (Documents/Maelstrom VTT/Sound Packs): its manifest, its sounds, its credits and how many triggers it carries.
export type SoundPackInfo = { file: string; id?: string; name?: string; title?: string; author?: string; blurb?: string; sounds: number; credits?: string; triggers?: number };

export type SoundItem = { id: string; kind: string; group: string; name: string };
export type SoundLibrary = { sounds: SoundItem[]; groups: { id: string; count: number }[]; folder: string; triggers?: SoundTrigger[]; packTriggers?: SoundTrigger[]; packs?: SoundPackInfo[] };

// Bookkeeping, each part the GM may switch off (electron/bookkeeping.cjs); variant: 5E variant encumbrance.
export type BookkeepingOptions = { ammo: boolean; consumables: boolean; rations: boolean; light: boolean; encumbrance: boolean; variant: boolean };
export type TorchTimerItem = { tokenId: string; name: string; light: string; totalMs: number; leftMs: number };
export type TorchesState = { items: TorchTimerItem[]; paused: boolean; syncedAt: number };
export type BookFixFlags = Record<string, { maps: Record<string, string[]>; pages: string[]; records: string[] }>;
export type BookFixMapLayer = { key: "walls" | "lights" | "settings" | "regions"; label: string; summary: string; flagged: boolean };
export type BookFixDoorState = { id: string; group: string; label: string; fromState: number; toState: number; fromLabel: string; toLabel: string };
export type BookFixMapEntry = { sceneId: string; fgPath: string; name: string; layers: BookFixMapLayer[]; doorStates: BookFixDoorState[] };
export type BookFixPageEntry = { pageId: string; name: string; originalName: string; blockCount: number; flagged: boolean };
export type BookFixRecordEntry = { id: string; fgPath: string; type: string; name: string; originalName: string; flagged: boolean };
export type BookFixInspectResult = {
  bookId: string;
  title: string;
  file?: string;
  writable: boolean;
  reason?: string;
  maps: BookFixMapEntry[];
  pages: BookFixPageEntry[];
  records: BookFixRecordEntry[];
};
export type BookFixApplySelection = {
  maps?: { sceneId: string; layers?: string[]; doorStates?: string[] }[];
  pages?: string[];
  records?: string[];
};
export type BookFixApplyResult = {
  mapsUpdated: number;
  layersUpdated: number;
  doorsUpdated: number;
  pagesUpdated: number;
  recordsUpdated: number;
  backupFile: string;
  flags: BookFixFlags;
};
export type TableOptions = { modulePlaytest?: boolean; gmBennies?: number; turnTimer?: number; turnTimerEnd?: boolean; torchTimer?: number; partyDetails?: boolean; partyCarried?: boolean; groupNames?: Record<string, string[]>; recordGroups?: Record<string, string>; partyVision?: boolean; decalFit?: "center" | "fill" | "fit"; partyShown?: "all" | "active"; healthGm?: string; effectsGm?: string; effectsNpc?: string; effectsPc?: string; facingIndicator?: boolean; tokenFill?: "80" | "100"; initIndicator?: "glow" | "ring" | "off"; tokenShape?: "circle" | "square" | "hex" | "none"; paused?: boolean; towerReveal: boolean; towerExternal?: boolean; towerStyle?: string; towerScale?: number; allowPlayerManualDice?: boolean; diceTray?: "all" | string[]; deathMarkers?: { on: boolean; default: string; byType: Record<string, string> }; motd?: { text: string; links: QuickSlot[] }; decal: string; wallpaper: string; wallpaperFit?: WallpaperFit; gmIcon: string; soundHidden: "off" | "combat" | "all"; soundRepeat: number; diceHold?: number; tokenEffects?: "full" | "icons" | "off"; combatVfx?: TableCombatVfxOptions; playerEffects?: "none" | "lights" | "conditions" | "all"; playerEffectsOn?: "party" | "self"; autoApply?: boolean; languages?: string[]; currencies?: string[]; currencyInfo?: Record<string, { weight?: number; value?: number }>; modifierPresets?: { label: string; value: number }[]; theme?: string; frameStyle?: string; themeColors?: { accent?: string; panel?: string; edge?: string; text?: string; muted?: string } | null; customThemeId?: string; bookkeeping?: BookkeepingOptions; wizard35?: Wizard35Options; wizard2e?: Wizard2eOptions; wizardCc?: WizardCcOptions; wizard5e?: Wizard5eOptions; wizardBf?: WizardBfOptions; xpMode?: "bank" | "immediate"; rules?: Record<string, string | boolean> };

// The D&D 3.5E character wizard's options (the GM's, as FG's KrakenCharWizard35E).
export type Wizard35Options = { methods: number[]; rollLock: boolean; lowReroll: boolean; vault: boolean };

// The AD&D 2E character wizard's options (the GM's): ability rolls once only, the PHB methods allowed, gold above 1st level.
export type Wizard2eOptions = { rollLock: boolean; methods: number[]; gold: "phb" | "perlevel" | "xlevel" };
export type WizardCcOptions = { methods: string[]; rollLock: boolean; maxHpFirstLevel?: boolean };
export type Wizard5eOptions = { methods: string[]; rollLock: boolean };
export type WizardBfOptions = { methods: string[]; rollLock: boolean; maxHpFirstLevel?: boolean };
export type DecalItem = { id: string; name: string; group: string; ruleset?: string };
export type WallpaperFit = "fill" | "fit" | "stretch" | "tile" | "center";
export type PictureKind = "decal" | "wallpaper" | "gmicon" | "tile" | "tower";

// The combat tracker as the host shows it to this seat (electron/combat.cjs viewFor).
// A character's face as everyone is told it (FG's character list).
// A player's account as the GM is shown it (never a password).
export type PlayerAccount = { name: string; createdAt: number; seenAt: number | null; devices: number; seated: boolean };
export type RosterEntry = { id: string; name: string; owner: string; released?: boolean; online: boolean; portrait: string | null; species: string; classes: string; level: number };
