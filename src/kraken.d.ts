import type { MapScene } from "./table/MapView";

export type KrakenCampaign = {
  id: string;
  name: string;
  ruleset: string;
  createdAt: number;
  playedAt: number | null;
  port: number;
  // The GM's name and table settings in this campaign, from the last Play.
  gmName?: string;
  password?: string;
  lan?: boolean;
  cloud?: boolean;
  upnp?: boolean;
  listed?: boolean;
  hasRecovery?: boolean;
  cloudUrl?: string;
};

export type KrakenNetwork = {
  v4: string[];
  v6: string[];
  externalV4: string;
  externalV6: string;
};

export type KrakenHostInfo = {
  port: number;
  hostToken: string;
  addresses: string[];
  v6?: string[];
  externalV4?: string;
  externalV6?: string;
  // The router's port opened by itself (UPnP or NAT-PMP), when asked; the invite links.
  upnp?: KrakenUpnp | null;
  invite?: KrakenInvite | null;
  // The table on maelstromvtt.com's Find a game list, when the GM listed it.
  listed?: KrakenListing | null;
};
// listed: the site has it; reachable: the site could open the table's port (only those are shown to players).
export type KrakenListing = { id: string; listed: boolean; pending?: boolean; reachable?: boolean; address?: string; error?: string };
// A game on maelstromvtt.com's Find a game list.
export type ArtPackState = {
  folder: string;
  packs: { id: string; file: string; title: string; blurb: string; mb: number; installed: boolean; local?: boolean }[];
  downloading: { id: string; percent: number; queued: string[] } | null;
  done: string[];
  failed: { id: string; reason: string }[];
};
export type LobbyGame = { id: string; gm: string; campaign: string; ruleset: string; locked: boolean; players: number; version: string };
export type KrakenUpnp = { ok: boolean; method: string; external?: string; error?: string };
// Links that seat a player: the table's password in the #fragment (never sent to the server).
export type KrakenInvite = { internet: string; lan: string[]; local: string; upnp?: KrakenUpnp | null; listed?: KrakenListing | null };

export type KrakenAssistantProvider = { id: string; name: string; placeholder: string; env: string; hasKey: boolean; keyFrom: string | null };
export type KrakenAssistantStatus = { busy: boolean; provider: string; model: string; base: string; log: never[]; hasKey: boolean; keyFrom: string | null; providers: KrakenAssistantProvider[] };
export type KrakenAssistantApi = {
  status: () => Promise<KrakenAssistantStatus>;
  ask: (text: string) => Promise<unknown>;
  stop: () => Promise<unknown>;
  reset: () => Promise<unknown>;
  setKey: (key: string, provider?: string) => Promise<KrakenAssistantStatus>;
  settings: (patch: { provider?: string; model?: string; base?: string }) => Promise<KrakenAssistantStatus>;
  models: () => Promise<string[]>;
  onEvent: (handler: (event: never) => void) => () => void;
};
export type KrakenPackRow = {
  id: string;
  name: string;
  title: string;
  category: string;
  ruleset: string;
  fgRuleset: string;
  hasBook: boolean;
  pack: { file: string; current: boolean } | null;
  state: "" | "making" | "waiting" | "failed";
  packOnly?: boolean;
};
export type KrakenPacksView = {
  folder: string;
  books: KrakenPackRow[];
  making: { id: string; done?: number; total?: number; waiting: number } | null;
  made: { id: string; title: string; records: number; pictures: number; bytes: number; at: number }[];
  failed: { id: string; error: string; at: number }[];
};
export type PackConversionReport = {
  status: string;
  records: number;
  byType: Record<string, number>;
  mediaCount: number;
  navigation: number;
  archiveEntries: number;
  missingMedia: number;
  ambiguousMedia: number;
  emptyTables: number;
  brokenInternalLinks: number;
  brokenLinks: { from: string; target: string }[];
  externalDependencies: string[];
  healed: string[];
  warnings: string[];
  errors: string[];
  file?: string;
  skipped?: boolean;
};
export type KrakenPacksApi = {
  view: (input?: { ruleset?: string }) => Promise<KrakenPacksView>;
  make: (ids: string[]) => Promise<{ queued: string[]; waiting: number }>;
  // Foundry VTT's modules on this computer, and making packs of them (electron/importers/foundryModule.cjs).
  foundry?: () => Promise<{ folder: string; modules: { id: string; title: string; packs: string[]; system: string; made: boolean; state: string; notes?: string[] }[] }>;
  makeFoundry?: (ids: string[]) => Promise<{ queued: string[]; waiting: number }>;
  openFolder: () => Promise<string>;
  onEvent: (handler: (event: { id: string; ok: boolean; name?: string; title?: string; ruleset?: string; status?: string; skipped?: boolean; file?: string; warnings?: string[]; report?: PackConversionReport | null; error?: string }) => void) => () => void;
};
export type KrakenApi = {
  getPathForFile?: (file: File) => string;
  assistant?: KrakenAssistantApi;
  packs?: KrakenPacksApi;
  addresses: () => Promise<string[]>;
  network: () => Promise<KrakenNetwork>;
  campaigns: () => Promise<KrakenCampaign[]>;
  restoreRecovery?: (id: string) => Promise<{ ok: boolean }>;
  saveCampaign: (input: { name: string; ruleset: string }) => Promise<KrakenCampaign>;
  touchCampaign: (input: { id: string; port: number; gmName?: string; password?: string; lan?: boolean; cloud?: boolean; upnp?: boolean; listed?: boolean }) => Promise<KrakenCampaign | null>;
  setCampaignRuleset: (input: { id: string; ruleset: string }) => Promise<KrakenCampaign>;
  rulesetLogos?: () => Promise<{ folder: string; logos: Record<string, string> }>;
  packGames?: () => Promise<Record<string, unknown>[]>;
  installedGames?: () => Promise<string[]>;
  ownGames?: () => Promise<string[]>;
  artPacks?: () => Promise<ArtPackState>;
  artPacksDownload?: (ids: string[]) => Promise<ArtPackState>;
  soundPacks?: () => Promise<ArtPackState>;
  soundPacksDownload?: (ids: string[]) => Promise<ArtPackState>;
  // The GM's sound pack maker (Sound window, Make a pack): the draft, its folders, and making the .kpack.
  soundPackMaker?: {
    (action: "init"): Promise<{ state: SoundPackDraft; categories: SoundPackCategories }>;
    (action: "state" | "set" | "clear" | "remove", input?: { name?: string; author?: string; blurb?: string; credits?: string; ids?: string[] }): Promise<SoundPackDraft>;
    (action: "categories"): Promise<SoundPackCategories>;
    (action: "add", input: { folder: string; files: { name: string; bytes: Uint8Array }[] }): Promise<SoundPackAdded>;
    (action: "bytes", input: { id: string }): Promise<{ mime: string; bytes: Uint8Array }>;
    (action: "make", input?: { replace?: boolean }): Promise<{ file: string; name: string; sounds: number; folders: number; mb: number }>;
  };
  soundPackOpen?: (folder: string) => Promise<string>;
  studioUrl?: () => Promise<{ url: string }>;
  updater?: {
    state: () => Promise<UpdaterState>;
    download: () => Promise<UpdaterState>;
    install: () => Promise<UpdaterState>;
    onEvent: (handler: (state: UpdaterState) => void) => () => void;
  };
  studioSettings?: (input?: { dungeondraftFolders?: string[]; packFolders?: string[]; fgDataFolder?: string; foundryDataFolder?: string }) => Promise<StudioSettings>;
  studioPickFolder?: (kind: "dd" | "pack" | "fg" | "foundry") => Promise<string | null>;
  studioOpenImage?: (input: { sceneId: string; name: string; picture: Uint8Array }) => Promise<{ url: string }>;
  onStudioSaved?: (handler: (event: { sceneId: string; picture: boolean }) => void) => () => void;
  copy: (text: string) => Promise<boolean | void>;
  startHost: (options: { port: number; password: string; lan: boolean; cloud: boolean; upnp?: boolean; listed?: boolean; gmName?: string; campaignId?: string }) => Promise<KrakenHostInfo>;
  invite?: () => Promise<KrakenInvite | null>;
  launchLink?: () => Promise<{ address: string; port: number } | null>;
  lobbyGames?: () => Promise<{ ok: boolean; error?: string; games?: LobbyGame[] }>;
  lobbyStatus?: (ids: string[]) => Promise<{ ok: boolean; error?: string; games?: (LobbyGame & { online: boolean; reachable: boolean })[] }>;
  lobbyJoin?: (id: string) => Promise<{ ok: boolean; error?: string; address?: string; port?: number }>;
  tableProbe?: (tables: { address: string; port: number }[]) => Promise<boolean[]>;
  onSaveHealth?: (receive: (message: { id: string; error: string }) => void) => () => void;
  manageCampaign?: (input: { saving?: Record<string, number>; action: "status" | "ack-recovery" | "saving" | "save" | "rename" | "duplicate" | "export" | "import" | "delete" | "backups" | "backup" | "restore" | "health" | "repair" | "folder"; id?: string; name?: string; backup?: string; label?: string; bytes?: Uint8Array; open?: boolean; fixes?: string[] }) => Promise<unknown>;
  saveCharacterExport?: (input: { folder: string; name: string; text: string }) => Promise<{ path: string; folder: string; file: string; relative: string }>;
  openLogs?: () => Promise<unknown>;
  systemMetrics?: () => Promise<{
    ts: number;
    cpuPercent: number;
    cpuCores: number;
    cpuModel: string;
    appCpuPercent: number;
    memUsedMB: number;
    memTotalMB: number;
    appMemMB: number;
    gpuName: string;
    gpuPercent: number | null;
    vramUsedMB: number | null;
    vramTotalMB: number | null;
    gpuTempC: number | null;
    platform: string;
    versions: { app: string; electron: string; chrome: string; node: string };
  }>;
  stopHost: () => Promise<void>;
  setSceneImage: (bytes: ArrayBuffer, mime: string, stage?: boolean) => Promise<string | void>;
  preloadSceneImage: (bytes: ArrayBuffer, mime: string) => Promise<number>;
  ownPictureAdd: (name: string, bytes: ArrayBuffer, category?: "Maps" | "Handouts" | "Images") => Promise<{ file: string; id: string | null; name: string; category?: string }>;
  campaignAssetAdd: (kind: "tokens" | "portraits", name: string, bytes: ArrayBuffer) => Promise<{ kind: string; file: string; id: string }>;
  setTokenArt: (list: { id: string; bytes: ArrayBuffer; mime: string }[], keep?: boolean) => Promise<void>;
  campaignView: (id: string) => Promise<{ view: KrakenView | null; hasBundle: boolean }>;
  campaignBundle: (id: string) => Promise<Uint8Array | null>;
  saveBundle: (id: string, bytes: Uint8Array | null) => Promise<void>;
  popOutShow?: (name: string) => Promise<boolean>;
  // The GM app's UI scale: its windows' own zoom (pop-outs and Map Studio too).
  setUiScale?: (factor: number) => void;
  popOutMinimized?: (name: string) => Promise<boolean>;
  popOutOnTop?: (name: string, on: boolean) => Promise<boolean>;
  popOutPin?: (name: string, on: boolean) => Promise<boolean>;
  popOutMinimize?: (name: string) => Promise<boolean>;
  popOutMaximize?: (name: string) => Promise<boolean>;
  popOutClose?: (name: string) => Promise<boolean>;
  popOutBounds?: (name: string) => Promise<{ sx: number; sy: number; w: number; h: number } | null>;
  popOutResizeStart?: (name: string) => Promise<{
    bounds: { x: number; y: number; width: number; height: number };
    cursor: { x: number; y: number };
    workArea: { x: number; y: number; width: number; height: number };
  } | null>;
  popOutResizeStep?: (payload: {
    name: string;
    dir: "se" | "sw" | "ne" | "nw" | "e" | "s" | "w";
    startBounds: { x: number; y: number; width: number; height: number };
    startCursor: { x: number; y: number };
    workArea: { x: number; y: number; width: number; height: number };
  }) => void;
  fullScreen?: () => Promise<boolean>;
  saveView: (id: string, view: KrakenView | null) => Promise<void>;
  pickDecal: (kind?: "decal" | "wallpaper" | "gmicon" | "tile" | "tower") => Promise<KrakenDecal | null>;
  addDecal: (name: string, bytes: Uint8Array, kind?: "decal" | "wallpaper" | "gmicon" | "tile" | "tower") => Promise<KrakenDecal>;
  openDecalFolder: (kind?: "decal" | "wallpaper" | "gmicon" | "tile" | "tower") => Promise<string>;
  openKrakenFolder?: (kind?: "" | "dice" | "towers" | "gmicons" | "decals" | "wallpapers" | "packs" | "artpacks" | "soundpacks" | "tokens" | "portraits") => Promise<string>;
  // The GM's Folders window.
  contentFolders?: () => Promise<{ root: string; folders: { kind: string; label: string; path: string; files: number }[] }>;
  contentAdd?: (kind: string, files: { name: string; bytes: Uint8Array }[]) => Promise<{ added: string[]; refused: string[] }>;
  contentRefresh?: () => Promise<{ root: string; folders: { kind: string; label: string; path: string; files: number }[] }>;
  contentOpen?: (kind: string) => Promise<string>;
  pickContentRoot?: () => Promise<{ root: string; folders: { kind: string; label: string; path: string; files: number }[] } | null>;
  customThemesList?: () => Promise<unknown[]>;
  customThemesSave?: (list: unknown[]) => Promise<unknown[]>;
  pickSounds: (kind: string, group: string) => Promise<KrakenSound[]>;
  addSound: (kind: string, group: string, name: string, bytes: Uint8Array) => Promise<KrakenSound>;
  // A module's sound kept for good, never added twice (the same name and size there already).
  keepSound?: (kind: string, group: string, name: string, bytes: Uint8Array) => Promise<KrakenSound | null>;
  openSoundFolder: () => Promise<string>;
  migrate?: {
    scan: (input?: { path?: string }) => Promise<any>;
    importCampaign: (input: { path: string; name?: string; dryRun?: boolean }) => Promise<any>;
    importPack: (input: { path: string }) => Promise<any>;
    verifyPack: (input: { path: string }) => Promise<any>;
    ruleset: (input: Record<string, unknown>) => Promise<any>;
    pick: (mode?: "file" | "folder") => Promise<string | null>;
  };
  onAgentCommand: (handler: (command: KrakenAgentCommand) => Promise<unknown>) => () => void;
};

// Map Studio's asset pack folders, and whether each is there.
// fgDataFolder, foundryDataFolder: the GM's choices ("" = found by itself); fgData, foundryData: the folders in use and
// where they came from (env: KRAKEN_FG_DATA, setting, fg: Fantasy Grounds' own setting, default).
export type DataFolderInUse = { folder: string; from: "env" | "setting" | "fg" | "foundry" | "default" };
export type StudioSettings = { dungeondraftFolders: string[]; packFolders: string[]; fgDataFolder?: string; foundryDataFolder?: string; fgData?: DataFolderInUse; foundryData?: DataFolderInUse; found: Record<string, boolean> };

// Kraken's updater: looked for once at launch; off from the source; what it found.
export type UpdaterState = { status: "idle" | "off" | "checking" | "current" | "available" | "downloading" | "ready" | "installing" | "error"; current: string; version?: string; notes?: string; percent?: number; error?: string | null; reason?: string };

export type KrakenAgentCommand =
  | { kind: "host"; campaignId: string; port: number; password: string; internet?: boolean; upnp?: boolean; listed?: boolean }
  | { kind: "leave" }
  | { kind: "open-adventure"; name: string; bytes: Uint8Array }
  | { kind: "scenes"; adventure?: string; scene?: string; preload?: string }
  | { kind: "quick-map"; id: string; party: string; enemies: string; image?: { book: string; file?: string; own?: boolean }; bytes?: Uint8Array; name?: string }
  | { kind: "deck-plan"; ship: { id: string; name: string; data: Record<string, unknown> } }
  | { kind: "windows"; action: "list" | "open" | "close" | "popout" | "dock" | "minimize" | "restore"; window?: string; record?: string }
  | { kind: "sidebar"; action: "list" | "state" | "fold" | "press"; state?: number; group?: string; folded?: boolean; entry?: string }
  | { kind: "dice-settings"; patch: DiceSettingsPatch }
  | { kind: "quickslots"; action: "press"; index: number }
  | { kind: "quickslots"; action: "page"; page: number }
  | { kind: "quickslots"; action: "bar"; dock?: "bottom" | "top" | "left" | "right"; locked?: boolean; upright?: boolean }
  | { kind: "token-hud"; token?: string; full?: boolean; close?: boolean }
  | { kind: "tower"; action: "view" | "lock" | "unlock" | "place" | "on" | "off"; x?: number; y?: number }
  | { kind: "getting-started"; action: "state" | "open" | "dismiss" | "tick" | "tour" | "tour-close"; step?: string; stop?: number }
  // A player's own Getting started (its card and tour on the player's screen): from their Settings > You.
  | { kind: "player-getting-started"; action: "state" | "open" | "dismiss" | "tour" | "tour-close"; stop?: number }
  | { kind: "image"; action: "open" | "make" | "play" | "test" | "preview" | "close" | "studio"; book?: string; name?: string; file?: string; own?: boolean; on?: boolean };

export type DiceSettingsPatch = { show?: boolean; sound?: boolean; volume?: number; preset?: string; body?: string; accent?: string; ink?: string; design?: string; material?: string; font?: string; effect?: string; crit?: boolean; pips?: boolean; set?: "mine" | "npc" | "damage"; same?: boolean; color?: string; turnSound?: boolean; turnBanner?: boolean; readAloud?: boolean; whisperSound?: boolean; manualDice?: boolean; turnFocus?: "on" | "select" | "off"; tokenFloats?: boolean; speechBubbles?: boolean; textSize?: number; reduceMotion?: "system" | "on" | "off"; colorSafe?: boolean; character?: string; resolve?: boolean; base?: Partial<import("./dice/diceStore").DiceLook> | null };

export type KrakenSound = { id: string; kind: string; group: string; name: string };

export type KrakenDecal = { id: string; name: string; group: string; ruleset?: string };

// The campaign's table map (its adventure and scene), and whether the GM closed its window.
export type KrakenView = { adventure: string; sceneId: string; closed?: boolean };

export type KrakenHandle = {
  publish: (scene: MapScene) => Promise<void>;
  sendChat: (text: string) => void;
  moveToken: (id: string, x: number, y: number, snap?: boolean) => void;
  placeToken: (recordId: string | null, x?: number, y?: number, name?: string) => void;
  setDoor: (id: string, state?: number) => void;
  roll: (formula: string, label?: string) => void;
  op: (message: never) => Promise<string>;
  snapshot: () => {
    role: "dm" | "player" | null;
    selfId: string | null;
    players: { id: string; name: string; role: "dm" | "player" }[];
    map: import("./session/useSession").TableMap;
    chat: { id: string; from: string; text: string; at: number }[];
    sceneName: string | null;
    records: { id: string; type: string; name: string; owner: string; visibility: string | string[]; data: unknown }[];
  };
};

declare global {
  interface Window {
    kraken?: KrakenApi;
    __kraken?: KrakenHandle;
  }
}

export {};

export type SoundPackDraft = {
  name: string;
  author: string;
  blurb: string;
  file: string;
  exists: boolean;
  credits: string;
  triggers: { id: string; name: string; on: string; match: string; result: string; sound: string }[];
  sounds: number;
  mb: number;
  folders: { folder: string; section: string; files: { id: string; name: string }[] }[];
  packsFolder: string;
};
export type SoundPackCategories = {
  sections: { id: string; title: string }[];
  own: string[];
  folders: { folder: string; what: string; plays: string; core: boolean; own?: boolean; section: string }[];
};
export type SoundPackAdded = { added: string[]; refused: string[]; state: SoundPackDraft };
