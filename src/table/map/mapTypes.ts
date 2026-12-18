import { type BackgroundFit } from "../../foundry/geometry";
import { type SceneLight, type SceneMarker, type SceneRegion, type SceneWall } from "../../foundry/sceneObjects";
import type { CalendarView, DecalItem, MapToken, Ping, Float, Bubble, PictureKind, SceneLightRecord, TableMap, TableRecord, TemplateAsk } from "../../session/useSession";
import { type OverlayToken } from "../SceneOverlay";
import { type SceneSettingsPatch } from "../SceneSettings";
import type { CombatVfxEvent, TableCombatVfxOptions } from "../combatVfxPrefs";
import type { Session } from "../../session/useSession";
import { type TokenShape } from "../tokenShape";

export type MapScene = {
  id: string;
  name: string;
  width: number;
  height: number;
  padding: number;
  backgroundColor: string;
  grid: {
    size: number;
    type: number;
    color: string;
    alpha: number;
    distance: number;
    units: string;
    offsetX?: number;
    offsetY?: number;
    // A cell's height when the GM unlinked width and height.
    sizeY?: number;
  };
  // The scene's own grid, under the GM's settings.
  baseGrid?: MapScene["grid"];
  imageUrl: string | null;
  // The picture is a video (an animated map, .webm or .mp4).
  video?: boolean;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  anchorX: number;
  anchorY: number;
  fit: BackgroundFit;
  walls: SceneWall[];
  darkness: number;
  // FG's ambient light (its colour, how dark it leaves the map, where it falls).
  ambient?: import("../../foundry/importBundle").SceneAmbient | null;
  lights: SceneLight[];
  tokens: OverlayToken[];
  markers: SceneMarker[];
  regions: SceneRegion[];
  // A bundle's tiles, the first time the scene is shown (the host keeps them as image layers).
  tiles?: import("../../foundry/importBundle").SceneTile[];
};

export type Camera = { x: number; y: number; scale: number };

export type Point = { x: number; y: number };

export type MapActions = {
  // A record's picture (a character's token or portrait, a creature's from its module), from the host.
  recordArtUrl?: (recordId: string, kind?: "token" | "portrait") => string;
  placeToken: (recordId: string | null, x?: number, y?: number, name?: string, extra?: Record<string, unknown>) => void;
  // The combat tracker's entries (a damage roll dropped on a token finds its creature).
  combat?: { entries: { id: string; tokenId?: string | null; recordId?: string | null }[] };
  moveToken: (id: string, x: number, y: number, snap?: boolean, via?: Point[]) => void;
  moveTokens?: (moves: { id: string; x: number; y: number }[], snap?: boolean) => void;
  removeToken: (id: string) => void;
  setDoor: (id: string, state?: number) => void;
  // Module Playtest Mode: set a door's default starting state (wall.ds: 0 closed, 1 open, 2 locked).
  setDoorDefault?: (id: string, state: number) => void;
  // Module Playtest Mode: book-fix flags & promotion helpers forwarded from session.
  setBookFixFlag?: Session["setBookFixFlag"];
  inspectBookFixes?: Session["inspectBookFixes"];
  applyBookFixes?: Session["applyBookFixes"];
  bookFixFlags?: Session["bookFixFlags"];
  options?: Session["options"];
  // What a door is made of (wood, metal, rusty, oiled, grate; "" plain): every side of it.
  setDoorKind?: (id: string, kind: string) => void;
  // The GM's own open and close sounds for a door (its right-click menu), over its kind's.
  setDoorSounds?: (id: string, sounds: { open?: string; close?: string }) => void;
  setSight: (on: boolean) => void;
  setLocked: (on: boolean) => void;
  updateToken: (id: string, patch: Partial<Pick<MapToken, "name" | "hidden" | "squares" | "faction" | "owner" | "vision" | "facing" | "unidentified" | "senses" | "elevation" | "flipX" | "flipY" | "locked" | "auras" | "bar2">> & { light?: string | MapToken["light"]; artScale?: number | null; forRecord?: boolean }) => void;
  updateSettings: (patch: SceneSettingsPatch) => void;
  placeLight: (light: Partial<SceneLightRecord> & { preset?: string }) => void;
  updateLight: (id: string, patch: Partial<SceneLightRecord>) => void;
  removeLight: (id: string) => void;
  ping: (x: number, y: number, alert?: boolean) => void;
  // The GM pulls every player's map to a place (its centre and how much shows, map pixels).
  pullView?: (view: { x: number; y: number; width: number; height: number }) => void;
  // This seat's ruler, shown to the table as it is drawn (none: let go).
  ruler?: (points: number[]) => void;
  // The GM's Reset explored (a player's name, "" everyone).
  resetExplored?: (player: string) => void;
  // Undo a token's last move; the GM's approval of moves asked for while movement is locked.
  undoMove?: (id: string) => void;
  approveMoves?: (ids: string[] | "all", accept: boolean) => void;
  // The walk a drag would take (the host's, round the walls).
  tokenRoute?: (id: string, x: number, y: number) => Promise<{ points: Point[]; routed: boolean; blocked?: boolean }>;
  // A trap's rolls, applied, let go, shown or hidden; a secret door found (the GM's).
  trap?: (action: string, payload?: Record<string, unknown>) => void;
  doorFound?: (id: string, on: boolean) => void;
  // The GM's sounds placed on the map, and the sound library to pick from.
  mapSound?: (action: string, payload?: Record<string, unknown>) => void;
  soundList?: () => Promise<import("../../session/useSession").SoundLibrary>;
  shareMap?: (to?: string[]) => void;
  // The GM's player vision preview (the players' view of this map, or one selected token's eyes alone).
  visionPreview?: (on: boolean, tokenId?: string) => void;
  // The GM's disposable play test controls (test player token, darkvision, light source, scene ambient).
  playtest?: (on: boolean, at?: { x: number; y: number }, opts?: { lamp?: string; vision?: number; ambient?: string; place?: boolean }) => void;
  draw: (points: number[], color: string | null, width: number, shape?: DrawShape, fade?: boolean) => void;
  updateDrawing?: (id: string, points: number[]) => void;
  eraseDrawing: (id: string) => void;
  clearDrawings: () => void;
  removeDeathMarker?: (id: string) => void;
  clearDeathMarkers?: () => void;
  ct: (action: string, payload?: Record<string, unknown>) => void;
  bookkeeping?: Session["bookkeeping"];
  // The Effects list's actions (useSession.effects): apply, remove, update, snuff, relight.
  effects?: (action: string, payload?: Record<string, unknown>) => void;
  // Area templates by hand: place, move, remove, clear (useSession.template).
  template?: (action: string, payload?: Record<string, unknown>) => void;
  // The GM's map editor.
  wall?: (action: string, payload?: Record<string, unknown>) => void;
  mask?: (action: string, payload?: Record<string, unknown>) => void;
  label?: (action: string, payload?: Record<string, unknown>) => void;
  mapGroup?: (action: string, payload?: Record<string, unknown>) => void;
  paint?: (payload: Record<string, unknown>) => void;
  fx?: (action: string, payload?: Record<string, unknown>) => void;
  tile?: (action: string, payload?: Record<string, unknown>) => void;
  region?: (action: string, payload?: Record<string, unknown>) => void;
  decalList?: (kind?: PictureKind, refresh?: boolean) => Promise<DecalItem[]>;
  decalUrl?: (id: string, kind?: PictureKind) => string;
  mapUndo?: () => void;
  libraryAction?: (action: string, payload?: Record<string, unknown>) => void;
  bookFetch?: Session["bookFetch"];
  // A book's picture by address (a book picture dropped on the map with the Images tab open), and the GM's sound
  // commands (a sound pin played for the table).
  bookUrl?: Session["bookUrl"];
  soundCommand?: Session["soundCommand"];
  soundscape?: Session["soundscape"];
};

// What a left-drag does on the map: pan it, measure, ping, draw, erase, target, or place an area template.
export type Tool = "pan" | "measure" | "ping" | "draw" | "erase" | "target" | "template";

// What a drag with the pen draws: a free line, or a shape from where it starts to where it ends
// (a circle from its centre, a cone from its point), measured as it is drawn.
export type DrawShape = "free" | "line" | "arrow" | "rect" | "circle" | "cone";

// group: the other picked tokens dragged with it (their places when the drag began).
// start: the token's centre; grab: where the pointer pressed; at: the pointer now.
// The token goes where its centre would be moved by the pointer's own travel.
// waypoints: where the token goes through on its way (Space while dragging; Backspace takes the last off).
export type Drag = { pointerId: number; id: string; start: Point; grab: Point; at: Point; moved: boolean; snap: boolean; squares: number; group?: { id: string; x: number; y: number; squares: number; w?: number; h?: number }[]; waypoints?: Point[] };

// A ruler: where it starts, its waypoints (a left click or Space while measuring), the pointer.
export type Measure = { pointerId: number; start: Point; at: Point; waypoints: Point[]; left?: boolean; viaTool?: boolean };

// full: the whole menu (the ring's gear); else the ring round the token.
export type Menu = { id: string; left: number; top: number; full?: boolean };

export type MapViewProps = {
  calendar?: CalendarView | null;
  combatVfx?: CombatVfxEvent[];
  combatVfxOptions?: Partial<TableCombatVfxOptions>;
  // The GM pulled the players' maps here (a player's screen glides to it).
  viewPull?: import("../../session/useSession").ViewPull | null;
  // The GM's read-aloud, as a speech bubble over the map.
  readAloud?: import("../../session/useSession").ReadAloud | null;
  onReadAloudDone?: () => void;
  // The GM's own screen (also while it is drawn as a player's: a play test, the player vision preview).
  gmSeat?: boolean;
  // FG's image opened unlocked: its editor open from the start.
  startEditing?: boolean;
  // Compact Rust-style image strip for private prep images/maps (clean title bar + collapsible tool rows).
  imageTools?: { main: import("react").ReactNode; editor: import("react").ReactNode };
  scene: MapScene;
  gm?: boolean;
  map: TableMap;
  records?: TableRecord[];
  pings?: Ping[];
  // Damage and healing floating off tokens (scrolling combat text).
  floats?: Float[];
  // Words spoken as a character or creature, over its token.
  bubbles?: Bubble[];
  notice?: string | null;
  actions: MapActions;
  // Tokens this seat's creatures have targeted (a reticle shows on them).
  targeted?: string[];
  // For each targeted token, the colours of those aiming at it (the GM sees everyone's).
  targeters?: Record<string, string[]>;
  // Each creature's line to each of its targets, in its token's colour: the range between them.
  targetLinks?: { from: string; to: string; color: string; ranges?: { normal: number; long: number } | null }[];
  // An area spell waiting for its template on this screen (the host asked), and its end.
  templateAsk?: TemplateAsk | null;
  onTemplateDone?: () => void;
  // Token effects: animated, icons only, or none (the GM's setting).
  fxMode?: "full" | "icons" | "off";
  // The GM's token look for every seat (FG's TFAC, TASG, INITIND): the facing arrow, how much of its squares a
  // token's picture fills, the mark on the token whose turn it is.
  tokenLook?: { facing: boolean; fill: number; initIndicator: "glow" | "ring" | "off"; shape?: TokenShape };
  // This seat's name (a player rubs out only their own lines).
  me?: string;
  // Module Playtest Mode (GM-only, off by default): unlocks door starting-state fixes & Promote Fixes to Book.
  modulePlaytest?: boolean;
};
