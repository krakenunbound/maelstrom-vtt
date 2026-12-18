import type { MapScene } from "../table/MapView";

// The GM pulled the players' maps here: a centre and how much of the map shows (map pixels).
export type ViewPull = { id: number; x: number; y: number; width: number; height: number; from: string; at: number };

// The map as the host shows it to this seat (electron/mapState.cjs viewFor).
export type TokenHealth = { status: string; percent: number; color: string };
export type MapToken = {
  id: string;
  recordId: string | null;
  name: string;
  x: number;
  y: number;
  squares: number;
  // Width and height in squares, for a token that is not square (a cart 2 x 1); none: squares both ways.
  w?: number;
  h?: number;
  // The GM's: its own picture's art id, and the folder (or wildcard) its record's tokens pick theirs from at random.
  artId?: string;
  randomArt?: string;
  owner: string;
  faction: "friend" | "neutral" | "foe" | "none";
  color: string;
  hidden: boolean;
  mine: boolean;
  active?: boolean;
  health: TokenHealth | null;
  // Dead on the field (a creature, not a friend): drawn faded over its death marker.
  dead?: boolean;
  art?: string;
  video?: boolean;
  // Its picture's scale (an animated top-down token drawn larger, over its ring); none: it fills its disc.
  artScale?: number;
  light: { name: string; bright: number; dim: number; color: string } | null;
  vision: number | null;
  seesFt: number;
  // Degrees clockwise from up; null: not turned.
  facing?: number | null;
  flipX?: boolean;
  flipY?: boolean;
  locked?: boolean;
  auras?: { radius: number; color: string; gmOnly?: boolean; label?: string }[];
  bar2?: { value: number; max: number; color: string; label?: string };
  // FG's token options, as the host chose for this seat: how health and the name are drawn.
  healthShow?: "bar" | "barhover" | "dot" | "dothover" | "off";
  namesShow?: "off" | "hover" | "always";
  // How its effects are signed for this seat (FG's TGME, TNPCE, TPCE): icons, on hover, one mark, a mark on hover, off.
  effectsShow?: "on" | "hover" | "mark" | "markhover" | "off";
  // Another player's token this seat may move (the GM's party vision and movement).
  party?: boolean;
  // Height in the scene's units (0: on the ground).
  elevation?: number;
  // The GM's: the name players see instead, and the token's own senses line.
  unidentified?: string;
  noSight?: boolean; // gives its owner no sight (the GM's)
  sightAngle?: number; // its sight cone in degrees on its facing (360: all round; the GM's)
  senses?: string;
  // Felt by tremorsense alone (a player's view): its shape, not a sight of it.
  sensed?: boolean;
  // A trap holds it: it waits for the GM.
  held?: boolean;
  // The GM's and its owner's: moves that can be undone, and this turn's path ([x, y, ...]) on the tracker.
  undo?: number;
  path?: number[];
  // What its effects show (shared/actions/effects.mjs visualOf): condition visuals and badges.
  effects?: { fx: string[]; badges: { icon: string; title: string; tone: string; rounds?: number }[]; list?: TrackedEffect[] };
};

// A sound placed on the map (radius in feet).
export type MapSound = { id: string; name: string; sound: string; x: number; y: number; radius: number; volume: number; on: boolean };

// A player's move waiting for the GM while movement is locked (FG's TokenMoveManager).
export type MoveRequest = {
  id: string;
  name: string;
  by: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  via?: { x: number; y: number }[];
  at: number;
  distance?: number;
  units?: string;
  baseSpeed?: number | null;
  effectiveSpeed?: number | null;
  speedNote?: string;
  status?: "ok" | "warn" | "bad";
};

// A region of the map, the GM's (Map Studio's Traps & regions, a bundle's Foundry regions).
export type TeleportInfo = { scope?: "single" | "region" | "nearby"; radius?: number; trigger?: "enter" | "door-close" | "manual"; rotate?: 0 | 90 | 180 | 270; preserveRelative?: boolean; silent?: boolean; syncDoors?: boolean; clearFog?: boolean; blackoutSeconds?: number };
export type MapRegion = { id: string; kind: "trap" | "pit" | "difficult" | "teleport" | "interior"; name: string; note: string; points: number[]; on: boolean; cost?: number; to?: string | { x: number; y: number; sceneId?: string }; teleport?: TeleportInfo; revealed?: boolean; trap?: TrapInfo; darkness?: number; windowLight?: boolean; windowReach?: number };

// What a trap does when it springs (Map Studio's Traps & regions): auto roll or apply, else the GM rolls.
export type TrapInfo = { damage?: string; damageType?: string; save?: { attribute: string; dc?: number }; half?: boolean; effect?: { label: string; duration?: number }; auto?: "roll" | "apply" };

// A token a trap holds, for the GM's Traps sprung strip: the trap and what has been rolled so far.
export type HeldToken = { tokenId: string; name: string; held: { region: string; name: string; at: number; save?: { success: boolean | null; total: number }; damage?: { total: number } }; region: MapRegion | null };

// An effect on a creature as its owner and the GM see it (the tracker's, or a token's out of the fight):
// its words, rounds left of `total`, put out for now (a light), its picture, who put it on.
export type TrackedEffect = {
  id: string;
  label: string;
  rawLabel?: string;
  duration: number;
  init?: number;
  targets?: string[];
  total?: number;
  paused?: boolean;
  icon?: string;
  source?: string;
  gmOnly?: boolean;
  inactive?: boolean;
  skip?: boolean;
  apply?: "roll" | "action" | "once";
  units?: "minute" | "hour" | "day";
  tickAt?: "start" | "end";
  anchor?: "source" | "target" | "fixed";
  ends?: "damage" | "short" | "long";
};

// An area template on the map (a spell's sphere, cone, line or cube): world pixels for
// its origin, feet for its size; angle: degrees clockwise from east.
export type MapTemplate = { id: string; shape: "circle" | "cone" | "line" | "square"; x: number; y: number; size: number; width: number; angle: number; spread?: number; color: string; label: string; by: string; attach?: string; turn?: boolean; entryId?: string };

// The host asks this screen to place a spell's template (an area spell cast with no targets).
export type TemplateAsk = { power: string; slot?: number; recordId: string | null; id: string | null; name: string; area: { shape: MapTemplate["shape"]; size: number; width?: number; origin: "point" | "self"; attach?: boolean; spread?: number; label?: string }; casterTokenId: string; color: string };

// A light shining now, with its own line of sight (pixels).
export type MapLight = { id: string; x: number; y: number; brightPx: number; dimPx: number; brightFt?: number; color: string; polygon: number[] | null; animation?: string; speed?: number; angle?: number; rotation?: number; intensity?: number; falloff?: number; dimFalloff?: number; bounceCut?: number };

// A player's token seeing in the dark (darkvision), pixels.
export type MapSeeing = { x: number; y: number; radiusPx: number; polygon: number[] | null; colour?: boolean };

// A light placed on the scene, as the GM edits it (radii in feet).
export type SceneLightRecord = { id: string; name?: string; preset?: string; x: number; y: number; bright: number; dim: number; intensity?: number; falloff?: number; dimFalloff?: number; color: string; on: boolean; hidden: boolean; angle?: number; rotation?: number; animation?: string; speed?: number; darkness?: boolean };
export type MapSettings = {
  darkness: number | null;
  grid: { show: boolean; alpha: number | null; color: string | null; type?: "square" | "hexrow" | "hexcol" | "none" | null; size?: number | null; sizeY?: number | null; offsetX?: number | null; offsetY?: number | null; distance?: number | null; units?: string | null; style?: string; thickness?: number };
  weather: { type: import("../table/Weather").WeatherType; intensity: number; direction: number };
  // This scene's diagonal rule (null: the campaign's), and the rule in force ("1", "1.5", "raw").
  diagonal?: string | null;
  diagonalRule?: string;
  // Sync outdoor lighting (darkness, tint, window sunlight) to the campaign's Game Calendar clock.
  clockLight?: boolean;
  // Players may draw on this map (null: the map's own); in a view, what holds now.
  playerDrawing?: boolean | null;
};
export type MapDoor = { id: string; group?: string; x1: number; y1: number; x2: number; y2: number; state: number; defaultState?: number; secret?: boolean; found?: boolean; kind?: string; doorKind?: string; doorSounds?: { open?: string; close?: string } };

// A wall in the GM's map editor (FG's kinds with Foundry's senses).
export type WallKind = "wall" | "terrain" | "door" | "secret" | "toggle" | "window" | "illusion" | "invisible" | "ethereal" | "shadow" | "custom";
export type EditWall = { id: string; x1: number; y1: number; x2: number; y2: number; kind: WallKind; sight: number; light: number; sound: number; move: number; dir: number; door: number; ds: number; toggle: "none" | "gm" | "players"; threshold: number | null; hidden: boolean; group?: string; doorKind?: string };
export type MapVfxPropKind =
  | "fire-wheel"
  | "flame-jet"
  | "spike-trap"
  | "tesla-arc"
  | "saw-blade"
  | "portal"
  | "brazier"
  | "steam-vent"
  | "geyser"
  | "rune-circle";

export type MapVfxProp = {
  id: string;
  name: string;
  kind: MapVfxPropKind;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radius: number;
  angle: number;
  speed: number;
  spokes: number;
  cycle: boolean;
  cycleSeconds: number;
  phase: number;
  palette: string;
  active: boolean;
  players: boolean;
  // Host-computed LOS/wall clip polygon [x0, y0, ...] (so hazards stop cleanly at walls & closed doors).
  clip?: number[];
  // For tesla-arc: true when a solid wall or closed door breaks the line between the two coils.
  arcBlocked?: boolean;
};

export type TableMap = {
  sceneId: string | null;
  frame?: { image: string; module: string; width: number; height: number; base?: { x: number; y: number } } | null;
  // The GM's: the image open privately in the image window (its scene id), whether a play test runs,
  // whether the player vision preview is on, and whether the table map is held back from the players.
  prep?: string | null;
  testing?: boolean;
  test?: { placing: boolean; id: string; lamp: string; vision: number; ambient: string };
  previewing?: boolean;
  // View as: the player or single token whose eyes the preview is ("": every player's).
  previewAs?: string;
  previewTokenId?: string;
  sceneHidden?: boolean;
  tokens: MapToken[];
  doors: MapDoor[];
  vision: number[][] | null;
  sight: boolean;
  locked: boolean;
  darkness: number;
  // FG's ambient light: a tint, and the areas it lights (to its own darkness; the rest at the scene's).
  ambient?: { color: string | null; darkness: number; areas: number[][] } | null;
  // Interior / Roof shadow zones: keep indoor rooms dark while outdoor daylight pours through exterior windows & open doors.
  interiors?: { id: string; points: number[]; darkness: number }[];
  lights: MapLight[];
  seeing: MapSeeing[];
  // Magical darkness reaching this seat's view, and where its truesight sees through it.
  darkAreas?: MapSeeing[];
  trueSeeing?: MapSeeing[];
  // This player's tokens have twilight vision (C&C elves).
  twilight?: boolean;
  // This player's tokens whose darkvision a bright light spoils now (C&C).
  spoiled?: string[];
  sceneLights: SceneLightRecord[];
  settings: MapSettings;
  templates?: MapTemplate[];
  drawings?: MapDrawing[];
  // Where creatures died (FG's death markers): drawn under the tokens, for everyone.
  deathMarkers?: DeathMarker[];
  // The GM's: the scene's walls as the table keeps them.
  walls?: EditWall[];
  // FG's mask: on, and the shapes that reveal or hide again, in order.
  mask?: MapMask | null;
  labels?: MapLabel[];
  groups?: MapGroup[];
  fx?: MapFx[];
  vfxProps?: MapVfxProp[];
  tiles?: MapTile[];
  // Difficult terrain (Map Studio's regions): what measuring through it costs.
  terrain?: import("../table/Ruler").TerrainArea[];
  // Moves waiting for the GM (a player: their own), and the GM's regions.
  moveRequests?: MoveRequest[];
  // The GM: tokens traps hold. A player: the traps the GM has shown them (their outline alone).
  held?: HeldToken[];
  traps?: { id: string; kind: string; points: number[] }[];
  regions?: MapRegion[];
  // The GM's sounds placed on the map.
  mapSounds?: MapSound[];
};

// An image layer (FG's image layers, Foundry's tiles): url is where this seat loads it.
export type MapTile = { id: string; name: string; src: string; url: string; x: number; y: number; width: number; height: number; rotation: number; alpha: number; flipX: boolean; flipY: boolean; level: "below" | "above"; hidden: boolean; locked?: boolean; group: string; unlit?: boolean; spin?: number; scroll?: { direction: number; speed: number } };

// Text on the map (FG's text layers): labels, numbers, pins.
export type MapLabel = { id: string; x: number; y: number; text: string; font: string; size: number; color: string; rotation: number; anchor: string; outline: { width: number; color: string }; shadow: { offset: number; blur: number; color: string }; hidden: boolean; group: string; number: number | null; icon: string; link: { kind: string; id: string } | null; lit?: boolean; public?: boolean };
export type MapGroup = { name: string; shown?: boolean; players?: boolean; locked?: boolean; nextNumber?: number; prefix?: string };
export type LibraryItem = { path: string; name: string; category: string; npcs?: string; random?: boolean; summary?: string; html?: string; file?: string; map?: boolean; prev?: { path: string; name: string } | null; next?: { path: string; name: string } | null };
export type MapMask = { on: boolean; shapes: { id: string; mode: "reveal" | "hide"; points: number[]; width?: number }[] };
export type Ping = { id: number; x: number; y: number; from: string; color: string; alert?: boolean };

// Damage (negative) or healing floating off a token for a moment (the host's scrolling combat text).
export type Float = { id: number; tokenId: string; amount: number };

// What a character or creature says, in a bubble over its token for a moment (FG's speech on the map, Foundry's chat bubbles).
export type Bubble = { id: number; recordId: string; text: string; kind: string };

export type DeathMarker = { id: string; x: number; y: number; set: string; variant: number; rotation: number; size: number; name: string };
export type MapDrawing = { id: string; by: string; color: string; width: number; points: number[]; shape?: "line" | "arrow" | "rect" | "ellipse" | "circle" | "cone" | "poly"; fill?: string; fillAlpha?: number; alpha?: number; group?: string };

// An FX layer (FG's FX tab).
export type MapFx = { id: string; name: string; type: import("../table/Weather").WeatherType | "adjust_colors" | "grayscale" | "time_of_day"; amount: number; intensity: number; speed: number; direction: number; red?: number; green?: number; blue?: number; brightness?: number; time?: number; mask: { use: boolean; mode: "inside" | "outside"; polygons: number[][]; strokes?: { width: number; points: number[] }[]; soft?: number }; group: string; players: boolean; shown: boolean };
export const EMPTY_MAP: TableMap = { sceneId: null, tokens: [], doors: [], vision: null,
  sight: false,
  locked: false,
  darkness: 0,
  lights: [],
  seeing: [],
  sceneLights: [],
  settings: { darkness: null, grid: { show: true, alpha: null, color: null }, weather: { type: "none", intensity: 0.5, direction: 250 } },
};

export type NetScene = {
  id: string;
  name: string;
  width: number;
  height: number;
  padding: number;
  backgroundColor: string;
  grid: MapScene["grid"];
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  anchorX?: number;
  anchorY?: number;
  fit?: MapScene["fit"];
  lights: MapScene["lights"];
  image: string | null;
  video?: boolean;
};

export function toPlayerScene(payload: NetScene, origin: string): MapScene {
  return {
    id: payload.id,
    name: payload.name,
    width: payload.width,
    height: payload.height,
    padding: payload.padding,
    backgroundColor: payload.backgroundColor,
    grid: payload.grid,
    imageUrl: payload.image ? `${origin}${payload.image}` : null,
    video: Boolean(payload.video),
    offsetX: payload.offsetX,
    offsetY: payload.offsetY,
    scaleX: payload.scaleX,
    scaleY: payload.scaleY,
    anchorX: payload.anchorX ?? 0,
    anchorY: payload.anchorY ?? 0,
    fit: payload.fit ?? "fill",
    walls: [],
    darkness: 0,
    lights: payload.lights ?? [],
    markers: [],
    regions: [],
    tokens: [],
  };
}
