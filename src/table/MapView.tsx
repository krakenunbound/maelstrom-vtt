import { askText } from "../ui/Ask";
import { Icon } from "../ui/icons";
import { cssRect, cssX, cssY } from "../ui/pageZoom";
import { tilesInView, watchTiles, type MapTile as PictureTile, type TileSet } from "./mapTiles";
import { lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { diceStore, altHeld } from "../dice/diceStore";
import { ReadAloudBubble, useMapShown } from "../books/ReadAloudBubble";
import { MARKER_SETS, markerShapes } from "../../shared/map/deathMarkers.mjs";
import { backgroundRect, colorWithAlpha, gridStops, sceneFrame, type BackgroundFit, type SceneFrame } from "../foundry/geometry";
import { type SceneLight, type SceneMarker, type SceneRegion, type SceneWall } from "../foundry/sceneObjects";
import { rangeBand } from "../../shared/map/ranges.mjs";
import { diagonalRule, gridDistance, gridDistance3, gridFromSquare, gridKind, gridSizeY, pathDistance, gridOrigin, hexCorners, hexOf, LIGHT_PRESETS, snapCenter, withGrid } from "../../shared/map/geometry.mjs";
import type { CalendarView, DecalItem, EditWall, MapDoor, MapLabel, MapSeeing, MapTemplate, MapTile, MapToken, Ping, Float, Bubble, PictureKind, SceneLightRecord, TableMap, TableRecord, TemplateAsk, WallKind } from "../session/useSession";
import { matchSound, useBookWindows } from "../books/Books";
import { dropOnMap, pinClick, type DroppedLink } from "./mapDrops";
import { createPortal } from "react-dom";
import { useWindowSlot, useWindows } from "../ui/Windows";
import { MapEditor, kindColor, placePicture, type EditTab, type EditTool, type LabelStyle, type PaintStyle, type RegionDraft } from "./MapEditor";
import { Lighting } from "./Lighting";
import { FogOfWar } from "./FogOfWar";
import { fxMaskImage, fxMaskStyle } from "./fxMask";
import { SceneGraphics, SceneLegend, type OverlayToken } from "./SceneOverlay";
import { SceneSettings, type SceneSettingsPatch } from "./SceneSettings";
import { coveredSquares, outline, place as placeArea, toPixels } from "../../shared/actions/areas.mjs";
import { TokenBadges as EffectBadges, TokenFx, tokenFxClasses, type FxKey } from "./TokenFx";
import type { CombatVfxEvent, TableCombatVfxOptions } from "./combatVfxPrefs";
const CombatVfxLayer = lazy(() => import("./CombatVfxLayer"));
import { BuffBar } from "../effects/BuffBar";
import { carriesCreatureDrop, dropOnCreature, SET_FACTION_DRAG } from "../effects/drops";
import type { Session } from "../session/useSession";
import { RulerPath, SharedRulers, rulerPoints, speedBand, terrainCostAt, useRulerBroadcast, useRulerKeys } from "./Ruler";
import { TokenBadges } from "./TokenBadges";
import { useExplored } from "./explored";
import { TokenMenuExtras } from "./TokenMenuExtras";
import { TokenHud } from "./TokenHud";
import { startWhisper } from "../ui/ChatDock";
import { showSheetTab } from "../core/sheet/sheetTab";
import { ACT_TAB, actorFor, whisperTargetOf } from "./tokenRing";
import { agentCommands } from "../ui/agentCommands";
import { sound } from "../sound/soundEngine";
import { DarknessAreas } from "./DarknessAreas";
import { MoveApprovals, MoveRequestGhosts, RegionShapes, RevealedTraps, TokenPaths, TrapsSprung } from "./MovePlay";
import { MapSoundMarkers, MapSoundsPanel } from "./MapSounds";
import { DoorMenu } from "./DoorMenu";
import { MapVideo, isVideoScene } from "./MapVideo";
import { GM } from "../ui/gmTitle";
import { PinDefs, PinMedallion, pinKind } from "./MapPin";
import { reducedMotion, sideColor } from "../ui/accessibility";
import { EncounterPlacer } from "./EncounterPlacer";
import { HEX_POINTS, tokenShapeClass, type TokenShape } from "./tokenShape";
// three.js only loads when a scene has weather.
const EMPTY_INTERIORS: NonNullable<TableMap["interiors"]> = [];
const EMPTY_SEEING: MapSeeing[] = [];
const Weather = lazy(() => import("./Weather").then((module) => ({ default: module.Weather })));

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
  ambient?: import("../foundry/importBundle").SceneAmbient | null;
  lights: SceneLight[];
  tokens: OverlayToken[];
  markers: SceneMarker[];
  regions: SceneRegion[];
  // A bundle's tiles, the first time the scene is shown (the host keeps them as image layers).
  tiles?: import("../foundry/importBundle").SceneTile[];
};

type Camera = { x: number; y: number; scale: number };
// Where each scene was being looked at (this screen): the map put into a window of
// its own, or back, or drawn again, shows just what it showed, never framed anew.
const views = new Map<string, { camera: Camera; framed: string }>();
// A map opened afresh (not moved to another window) is framed anew: fitted and centred.
export function forgetView(sceneId: string) {
  views.delete(sceneId);
}
// A spot to open a map on (a book's link to a lair: FG's x, y from the picture's centre, y down; r its spread),
// taken by the map view the next time it frames that scene, at once when it is showing it already.
const focusWanted = new Map<string, { x: number; y: number; r: number }>();
const focusListeners = new Set<() => void>();
export function focusView(sceneId: string, at: { x: number; y: number; r: number }) {
  focusWanted.set(sceneId, at);
  views.delete(sceneId);
  for (const listener of focusListeners) listener();
}
// The GM's copied tokens (Ctrl+C), kept across scenes for a paste on another map.
const tokenClipboard: { items: { recordId: string | null; name: string; dx: number; dy: number }[] } = { items: [] };
type Point = { x: number; y: number };

const MIN_SCALE = 0.02;
const MAX_SCALE = 8;
// A player opens the map at a zoom where a square is this many screen pixels.
const PLAYER_SQUARE_PX = 64;

function fitCamera(viewWidth: number, viewHeight: number, frame: SceneFrame, mapWidth: number, mapHeight: number): Camera {
  const scale = Math.min(viewWidth / mapWidth, viewHeight / mapHeight) * 0.96;
  const centerX = frame.padX + mapWidth / 2;
  const centerY = frame.padY + mapHeight / 2;
  return { scale, x: viewWidth / 2 - centerX * scale, y: viewHeight / 2 - centerY * scale };
}

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

function initials(name: string): string {
  const words = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

// Pointer capture fails for a pointer the browser no longer tracks; the drag still works without it.
function capture(element: Element, pointerId: number) {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    /* keep going */
  }
}

export type MapActions = {
  // A record's picture (a character's token or portrait, a creature's from its module), from the host.
  recordArtUrl?: (recordId: string, kind?: "token" | "portrait") => string;
  placeToken: (recordId: string | null, x?: number, y?: number, name?: string) => void;
  // The combat tracker's entries (a damage roll dropped on a token finds its creature).
  combat?: { entries: { id: string; tokenId?: string | null; recordId?: string | null }[] };
  moveToken: (id: string, x: number, y: number, snap?: boolean, via?: Point[]) => void;
  moveTokens?: (moves: { id: string; x: number; y: number }[], snap?: boolean) => void;
  removeToken: (id: string) => void;
  setDoor: (id: string, state?: number) => void;
  // What a door is made of (wood, metal, rusty, oiled, grate; "" plain): every side of it.
  setDoorKind?: (id: string, kind: string) => void;
  // The GM's own open and close sounds for a door (its right-click menu), over its kind's.
  setDoorSounds?: (id: string, sounds: { open?: string; close?: string }) => void;
  setSight: (on: boolean) => void;
  setLocked: (on: boolean) => void;
  updateToken: (id: string, patch: Partial<Pick<MapToken, "name" | "hidden" | "squares" | "faction" | "owner" | "vision" | "facing" | "unidentified" | "senses" | "elevation">> & { light?: string | MapToken["light"]; artScale?: number | null; forRecord?: boolean }) => void;
  updateSettings: (patch: SceneSettingsPatch) => void;
  placeLight: (light: Partial<SceneLightRecord> & { preset?: string }) => void;
  updateLight: (id: string, patch: Partial<SceneLightRecord>) => void;
  removeLight: (id: string) => void;
  ping: (x: number, y: number) => void;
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
  soundList?: () => Promise<import("../session/useSession").SoundLibrary>;
  shareMap?: (to?: string[]) => void;
  // The GM's player vision preview (the players' view of this map, or one selected token's eyes alone).
  visionPreview?: (on: boolean, tokenId?: string) => void;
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
// What a left-drag does on the map: pan it, ping, draw, or rub a line out.
type Tool = "pan" | "ping" | "draw" | "erase" | "target" | "template";
// What a drag with the pen draws: a free line, or a shape from where it starts to where it ends
// (a circle from its centre, a cone from its point), measured as it is drawn.
export type DrawShape = "free" | "line" | "arrow" | "rect" | "circle" | "cone";
const DRAW_SHAPES: { id: DrawShape; name: string; glyph: string }[] = [
  { id: "free", name: "Free line", glyph: "M3 15c3-8 6 4 9-3s5 2 6-2" },
  { id: "line", name: "Straight line", glyph: "M4 16L16 4" },
  { id: "arrow", name: "Arrow: direction and aim", glyph: "M4 16L15 5M9 5h6v6" },
  { id: "rect", name: "Square", glyph: "M4 4h12v12H4z" },
  { id: "circle", name: "Circle (from its centre)", glyph: "M10 3a7 7 0 1 0 0.01 0z" },
  { id: "cone", name: "Cone (from its point)", glyph: "M3 10L17 4v12z" },
];
const SHAPED = new Set(["line", "arrow", "rect", "ellipse", "circle", "cone"]);
// A drawing as SVG: free lines, the GM's paint, and the shapes.
function drawingElement(line: { id?: string; color: string; width: number; points: number[]; shape?: string; fill?: string; fillAlpha?: number; alpha?: number }, extra: Record<string, unknown> = {}) {
  const common = { stroke: line.color, strokeWidth: line.width, strokeOpacity: line.alpha ?? 1, fill: line.fill ?? "none", fillOpacity: line.fill ? (line.fillAlpha ?? 0.5) : 0, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, ...extra };
  const [x1, y1, x2 = x1, y2 = y1] = line.points;
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (line.shape === "rect") return <rect {...common} x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} />;
  if (line.shape === "ellipse") return <ellipse {...common} cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} rx={Math.abs(x2 - x1) / 2} ry={Math.abs(y2 - y1) / 2} />;
  if (line.shape === "circle") return <circle {...common} cx={x1} cy={y1} r={length} />;
  if (line.shape === "cone") {
    // A cone as wide at its end as it is long (the d20 games' cone).
    const nx = length ? -(y2 - y1) / length : 0;
    const ny = length ? (x2 - x1) / length : 0;
    return <polygon {...common} points={[x1, y1, x2 + (nx * length) / 2, y2 + (ny * length) / 2, x2 - (nx * length) / 2, y2 - (ny * length) / 2].join(" ")} />;
  }
  if (line.shape === "arrow") {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = Math.max(line.width * 4, Math.min(length * 0.35, line.width * 9));
    const wing = (side: number) => [x2 - head * Math.cos(angle + side * 0.45), y2 - head * Math.sin(angle + side * 0.45)];
    return (
      <g {...extra}>
        <line {...common} {...{ "data-drawing": undefined }} x1={x1} y1={y1} x2={x2 - Math.cos(angle) * head * 0.6} y2={y2 - Math.sin(angle) * head * 0.6} />
        <polygon {...common} {...{ "data-drawing": undefined }} fill={line.color} fillOpacity={line.alpha ?? 1} points={[x2, y2, ...wing(1), ...wing(-1)].join(" ")} />
      </g>
    );
  }
  if (line.shape === "line") return <line {...common} x1={x1} y1={y1} x2={x2} y2={y2} />;
  if (line.shape === "poly") return <polygon {...common} points={line.points.join(" ")} />;
  return <polyline {...common} fill="none" points={line.points.join(" ")} />;
}
// A death marker's picture, in a 100 x 100 box (shared/map/deathMarkers.mjs draws every set).
export function DeathMarkerArt({ set, variant }: { set: string; variant: number }) {
  const found = MARKER_SETS.find((item) => item.id === set) ?? MARKER_SETS[0];
  const tint = found.tint;
  const dark = "#000000";
  const light = "#ffffff";
  const paint = (value: string | undefined) => (value === "tint" ? tint : value === "dark" ? dark : value === "light" ? light : value);
  return (
    <g className={found.kind === "blood" && found.id === "ichor" ? "marker-glow" : undefined}>
      {markerShapes(set, variant).map((shape, index) => (
        <path key={index} d={shape.d} fill={shape.fill === "none" ? "none" : paint(shape.fill)} fillOpacity={shape.opacity} stroke={shape.stroke ? paint(shape.stroke) : "none"} strokeWidth={shape.width ?? 0} strokeLinecap="round" fillRule="evenodd" />
      ))}
    </g>
  );
}
const DRAW_COLORS = ["#ffcc33", "#ff5a5a", "#5ad1ff", "#7dff7a", "#d38cff", "#ffffff", "#111111"];

// group: the other picked tokens dragged with it (their places when the drag began).
// start: the token's centre; grab: where the pointer pressed; at: the pointer now.
// The token goes where its centre would be moved by the pointer's own travel.
// waypoints: where the token goes through on its way (Space while dragging; Backspace takes the last off).
type Drag = { pointerId: number; id: string; start: Point; grab: Point; at: Point; moved: boolean; snap: boolean; squares: number; group?: { id: string; x: number; y: number; squares: number; w?: number; h?: number }[]; waypoints?: Point[] };
// A token's box on the map in pixels: its squares both ways, or its own width and height (a cart 2 x 1).
const tokenBox = (token: { squares: number; w?: number; h?: number }, unit: number) => ({ w: (token.w ?? token.squares) * unit, h: (token.h ?? token.squares) * unit });
// A ruler: where it starts, its waypoints (a left click or Space while measuring), the pointer.
type Measure = { pointerId: number; start: Point; at: Point; waypoints: Point[]; left?: boolean };
// full: the whole menu (the ring's gear); else the ring round the token.
type Menu = { id: string; left: number; top: number; full?: boolean };

// FG's doors: a door is one shape (its sides arrive as wall lines named
// fg-<door>-<n>, or share a group), drawn and clicked as one. A shape that
// closes on itself is a polygon; a single door line stays a line.
type DoorShape = { id: string; group: string; points: number[]; closed: boolean; cx: number; cy: number; state: number; secret: boolean; found: boolean; kind: string };
function doorShapes(doors: MapDoor[]): DoorShape[] {
  const groups = new Map<string, MapDoor[]>();
  for (const door of doors) {
    const key = door.group ?? door.id;
    groups.set(key, [...(groups.get(key) ?? []), door]);
  }
  return [...groups].map(([group, sides]) => {
    const order = (door: MapDoor) => Number(/-(\d+)$/.exec(door.id)?.[1] ?? 0);
    const list = [...sides].sort((a, b) => order(a) - order(b));
    const points = [list[0].x1, list[0].y1, ...list.flatMap((side) => [side.x2, side.y2])];
    const closed = list.length >= 3 && Math.hypot(points[0] - points[points.length - 2], points[1] - points[points.length - 1]) < 1;
    const xs = points.filter((_, index) => index % 2 === 0);
    const ys = points.filter((_, index) => index % 2 === 1);
    return {
      id: list[0].id,
      group,
      points: closed ? points.slice(0, -2) : points,
      closed,
      cx: (Math.min(...xs) + Math.max(...xs)) / 2,
      cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      state: list[0].state,
      secret: Boolean(list[0].secret),
      found: Boolean(list[0].found),
      kind: list[0].kind ?? "",
    };
  });
}

// A token list row's picture: the record's token, else its initials.
function TrayFace({ url, name }: { url: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={url && !failed ? "tray-chip has-art" : "tray-chip"}>
      {url && !failed ? <img src={url} alt="" draggable={false} onError={() => setFailed(true)} /> : initials(name)}
    </span>
  );
}

// Drawn again only when what it shows changes (its scene, the map, the records,
// pings, targets), not on every chat line or roll: the table's busiest parts
// (walls, lighting, animated tokens) live here.
// The map's toolbars: in the window's title bar when it has one, else over the map as before.
function HeadTools({ slot, children }: { slot: HTMLElement | null; children: React.ReactNode }) {
  return slot ? createPortal(children, slot) : <>{children}</>;
}

export const MapView = memo(MapViewInner);
// The GM's view pulls already followed (one per pull, whichever map window shows it).
const pullsSeen = { last: 0 };

// The image window's own choices, kept on this screen (not the table's).
function readFlag(key: string, fallback: boolean) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value === "1";
  } catch {
    return fallback;
  }
}
function keepFlag(key: string, on: boolean) {
  try {
    window.localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* this visit only */
  }
}

// The map editor's Select and Box tools: what is picked, by kind.
type PickKind = "walls" | "lights" | "regions" | "labels" | "fx";
type Picks = Record<PickKind, string[]>;
const NO_PICKS: Picks = { walls: [], lights: [], regions: [], labels: [], fx: [] };
const pickCount = (picks: Picks) => picks.walls.length + picks.lights.length + picks.regions.length + picks.labels.length + picks.fx.length;
function togglePick(picks: Picks, kind: PickKind, ids: string[], remove: boolean): Picks {
  const list = remove ? picks[kind].filter((id) => !ids.includes(id)) : [...new Set([...picks[kind], ...ids])];
  return { ...picks, [kind]: list };
}
function mergePicks(a: Picks, b: Picks): Picks {
  return { walls: [...new Set([...a.walls, ...b.walls])], lights: [...new Set([...a.lights, ...b.lights])], regions: [...new Set([...a.regions, ...b.regions])], labels: [...new Set([...a.labels, ...b.labels])], fx: [...new Set([...a.fx, ...b.fx])] };
}
function insidePolygon(point: { x: number; y: number }, points: number[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 2; i < points.length - 1; j = i, i += 2) {
    const [xi, yi, xj, yj] = [points[i], points[i + 1], points[j], points[j + 1]];
    if (yi > point.y !== yj > point.y && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}
function polygonArea(points: number[]): number {
  let sum = 0;
  for (let i = 0, j = points.length - 2; i < points.length - 1; j = i, i += 2) sum += points[j] * points[i + 1] - points[i] * points[j + 1];
  return Math.abs(sum / 2);
}
function nearPolyline(point: { x: number; y: number }, points: number[], reach: number): boolean {
  for (let i = 0; i + 1 < points.length; i += 2) {
    const [x1, y1] = [points[i], points[i + 1]];
    const [x2, y2] = i + 3 < points.length ? [points[i + 2], points[i + 3]] : [x1, y1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((point.x - x1) * dx + (point.y - y1) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(point.x - (x1 + t * dx), point.y - (y1 + t * dy)) <= reach) return true;
  }
  return false;
}

function MapViewInner({
  scene: sceneIn,
  gm = true,
  map,
  records = [],
  pings = [],
  floats = [],
  bubbles = [],
  notice = null,
  actions,
  targeted = [],
  targeters = {},
  targetLinks = [],
  templateAsk = null,
  onTemplateDone = () => undefined,
  fxMode = "full",
  tokenLook = { facing: true, fill: 0.8, initIndicator: "glow", shape: "circle" },
  me = "",
  startEditing = false,
  gmSeat = gm,
  readAloud = null,
  onReadAloudDone = () => undefined,
  viewPull = null,
  calendar = null,
  combatVfx = [],
  combatVfxOptions,
}: {
  calendar?: CalendarView | null;
  combatVfx?: CombatVfxEvent[];
  combatVfxOptions?: Partial<TableCombatVfxOptions>;
  // The GM pulled the players' maps here (a player's screen glides to it).
  viewPull?: import("../session/useSession").ViewPull | null;
  // The GM's read-aloud, as a speech bubble over the map.
  readAloud?: import("../session/useSession").ReadAloud | null;
  onReadAloudDone?: () => void;
  // The GM's own screen (also while it is drawn as a player's: a play test, the player vision preview).
  gmSeat?: boolean;
  // FG's image opened unlocked: its editor open from the start.
  startEditing?: boolean;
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
}) {
  // The scene with the GM's grid settings over its own (type, cell size, offset...).
  const scene = useMemo(
    () => withGrid({ ...sceneIn, grid: sceneIn.baseGrid ?? sceneIn.grid }, map.sceneId === sceneIn.id ? map.settings.grid : null) as MapScene,
    [sceneIn, map.sceneId, map.settings.grid],
  );
  const [tool, setTool] = useState<Tool>("pan");
  const bookWindows = useBookWindows();
  const windows = useWindows();
  // FG's double-click on a token: its sheet (a character, the GM's or its player's) or its record (the GM's).
  // The ring's Whisper and Act on it (tokenRing.ts): a player's character targets the token and its sheet opens at its
  // combat tab when the game's sheet has one.
  const whisperTarget = (token: MapToken) => whisperTargetOf(token, gm);
  const actOn = (token: MapToken): (() => void) | null => {
    const actor = actorFor(token, gm, me, tokens, records);
    if (!actor) return null;
    return () => {
      // As Ctrl+click: the target is the acting character's (its tracker entry, when it is in the fight).
      const actorToken = tokens.find((item) => item.mine && item.recordId === actor.id);
      if (!targeted.includes(token.id)) actions.ct("target", { tokenId: token.id, sourceId: actorToken ? entryFor(actorToken)?.id : undefined });
      showSheetTab(actor.id, ACT_TAB);
      windows.open("sheet", actor.name, actor.id);
    };
  };
  const openTokenRecord = (token: MapToken) => {
    const record = token.recordId ? records.find((item) => item.id === token.recordId) : null;
    if (!record) return;
    if (record.type === "character" && (gm || token.mine)) windows.open("sheet", record.name, record.id);
    else if (gm) windows.open("record", record.name, record.id);
  };
  // FG's reach underlay: a ring on hover, the creature's reach (an NPC's own or the longest "reach N ft." of its
  // actions; 5 ft else), in squares beyond its edge.
  const reachSquares = (token: MapToken) => {
    const record = token.recordId ? records.find((item) => item.id === token.recordId) : null;
    const data = (record?.data ?? {}) as Record<string, unknown>;
    const own = Number(/(\d+)/.exec(String(data.reach ?? ""))?.[1]);
    const fromActions = Object.values((data.actions ?? {}) as Record<string, { desc?: string }>)
      .map((row) => Number(/reach (\d+)\s*ft/i.exec(String(row?.desc ?? ""))?.[1]))
      .filter(Number.isFinite);
    const feet = Number.isFinite(own) && own > 0 ? own : fromActions.length ? Math.max(...fromActions) : 5;
    return feet / (scene.grid.distance > 0 ? scene.grid.distance : 5);
  };
  // A map pin (FG's shortcut): its story entry opens in the book; an encounter goes to the tracker.
  // Another map: its picture in the image window. Any other record (a story entry, a creature): its window.
  // A sound: the GM's plays for the table (a second click stops it), a player's on their own screen only.
  function playPinSound(id: string, kind: "oneshots" | "sfx" | "ambience" | "music", table: boolean) {
    if (sound.isPlaying(id)) {
      if (table) {
        if (kind === "ambience") for (const loop of (actions.soundscape?.ambience ?? []).filter((item) => item.id === id || item.id.startsWith(`${id}/`))) actions.soundCommand?.({ type: "ambience", action: "remove", id: loop.id });
        else if (kind === "music") actions.soundCommand?.({ type: "music", action: "stop" });
        else actions.soundCommand?.({ type: "sound-stop", id });
      }
      sound.stop(id);
      return;
    }
    if (!table) void sound.play(id, kind);
    else if (kind === "ambience") actions.soundCommand?.({ type: "ambience", action: "add", id });
    else if (kind === "music") actions.soundCommand?.({ type: "music", action: "play", id });
    else actions.soundCommand?.({ type: "sound-play", id });
  }
  function openPin(link: { kind: string; id: string }, text = "") {
    const click = pinClick(link, gm);
    if (click.do === "record") {
      windows.open(click.id.includes("|") ? "bookrecord" : "record", text || "Record", click.id);
      return;
    }
    if (click.do === "note") {
      windows.open("note", text || "Note", click.id);
      return;
    }
    if (click.do === "book") {
      if (click.page) bookWindows.openPage(click.book, click.page, text);
      else bookWindows.openBook(click.book, text || click.book);
      return;
    }
    if (click.do === "picture") {
      bookWindows.openPicture({ book: click.book, file: click.file, name: text || click.file.split("/").pop() || "Picture" });
      return;
    }
    if (click.do === "sound") {
      playPinSound(click.sound, click.kind, click.table);
      return;
    }
    if (click.do !== "fg") return;
    const [record, ...rest] = link.id.split("@");
    // A map made before pins dropped FG's "@*" (this module) kept it in front of the book's name.
    const module = rest.join("@").replace(/^\*@/, "");
    // FG's sound pin (a Sound: Context or sound set): Maelstrom's own sound of its name, for the table (the GM's).
    if (/^sound/.test(record)) {
      if (!gm) return;
      void Promise.all([actions.bookFetch?.<{ name: string }>("record", { book: module, path: `${record}@${module}` }).catch(() => null), actions.soundList?.()])
        .then(([found, library]) => {
          const name = found?.name || text;
          const id = library ? matchSound(name, "ambience", library.groups) || matchSound(name, "sfx", library.groups) : "";
          if (id) playPinSound(id, id.startsWith("ambience/") ? "ambience" : "sfx", true);
          else setHint(`No sound matches "${name}": drop one from the Sound window onto the map to make a sound pin.`);
        })
        .catch(() => undefined);
      return;
    }
    const page = /^reference\.refmanualdata\.([^.]+)$/.exec(record)?.[1];
    if (page) bookWindows.openPage(module, page, text);
    else if (/^encounter\./.test(record)) {
      if (gm) windows.open("story", text || "Story", `${record}@${module}`);
    } else if (/^image\./.test(record)) {
      void actions.bookFetch?.<{ name: string; data: { image?: { bitmap?: string; layers?: { layer?: unknown } } } }>("record", { book: module, path: `${record}@${module}` })
        .then((found) => {
          const layers = ([] as { type?: string; bitmap?: string }[]).concat((found.data.image?.layers?.layer as never) ?? []);
          const file = layers.find((layer) => layer.type === "image" && layer.bitmap)?.bitmap ?? found.data.image?.bitmap;
          if (file) bookWindows.openPicture({ book: module, file, name: found.name });
        })
        .catch(() => undefined);
    } else if (gm) bookWindows.openRecord(module, `${record}@${module}`, text);
  }
  // The GM's map editor (FG's image layer panel).
  const [editorOpen, setEditorOpen] = useState(startEditing);
  // An image opened unlocked (from a picture's lock): its editor opens.
  useEffect(() => {
    if (startEditing) setEditorOpen(true);
  }, [startEditing, sceneIn.id]);
  const [editTab, setEditTab] = useState<EditTab>("walls");
  const [editTool, setEditTool] = useState<EditTool>(null);
  const [wallKind, setWallKind] = useState<WallKind>("wall");
  const [regionDraft, setRegionDraft] = useState<RegionDraft>({ kind: "trap", name: "", note: "", damage: "2d6", damageType: "piercing", saveAttr: "dex", saveDc: "14", cost: 2, to: "" });
  const [tplMove, setTplMove] = useState<{ pointerId: number; id: string; start: Point; origX: number; origY: number; origAngle: number; rotate: boolean; x: number; y: number; angle: number } | null>(null);
  const buildRegionPayload = (points: number[]) => ({
    kind: regionDraft.kind,
    name: regionDraft.name.trim() || (regionDraft.kind === "difficult" ? "Difficult terrain" : regionDraft.kind[0].toUpperCase() + regionDraft.kind.slice(1)),
    note: regionDraft.note.trim(),
    points,
    ...(regionDraft.kind === "trap" || regionDraft.kind === "pit"
      ? {
          trap: {
            ...(regionDraft.damage.trim() ? { damage: regionDraft.damage.trim() } : {}),
            ...(regionDraft.damageType.trim() ? { damageType: regionDraft.damageType.trim() } : {}),
            ...(regionDraft.saveAttr.trim() ? { save: { attribute: regionDraft.saveAttr.trim(), ...(regionDraft.saveDc ? { dc: Number(regionDraft.saveDc) } : {}) } } : {}),
          },
        }
      : {}),
    ...(regionDraft.kind === "difficult" ? { cost: regionDraft.cost } : {}),
    ...(regionDraft.kind === "teleport" ? { to: regionDraft.to.trim() } : {}),
  });
  const interiorRegionPayload = (points: number[]) => {
    const count = (map.regions ?? []).filter((item) => item.kind === "interior").length;
    return { kind: "interior", name: count ? `Interior ${count + 1}` : "Interior", note: "", points, darkness: 0.92, windowLight: true, windowReach: 20 };
  };
  // Grid snap for walls is off unless the GM turns it on (kept on this screen): a
  // wall goes where it is drawn. Point snap (to the ends of walls) stays on.
  const [gridSnap, setGridSnapState] = useState(() => {
    try {
      return window.localStorage.getItem("kraken-wall-snap") === "on";
    } catch {
      return false;
    }
  });
  const setGridSnap = (on: boolean) => {
    setGridSnapState(on);
    try {
      window.localStorage.setItem("kraken-wall-snap", on ? "on" : "off");
    } catch {
      /* for this visit */
    }
  };
  // A box drawn by dragging (press, drag, let go), and walls or a corner being dragged.
  const boxDrag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [wallDrag, setWallDrag] = useState<{ pointerId: number; mode: "walls" | "corner"; ids: string[]; start: Point; at: Point; moved: boolean; snap?: boolean } | null>(null);
  const [wallBox, setWallBox] = useState<{ pointerId: number; start: Point; at: Point; add: boolean } | null>(null);
  // The map editor's Select (one thing) and Box (many) tools, on any tab: what is picked, and a
  // drag of it or a box being drawn. Walls, lights, regions, pins and text, effects' painted areas;
  // the map picture and tokens stay put.
  const [picks, setPicks] = useState<Picks>(NO_PICKS);
  const [pickDrag, setPickDrag] = useState<{ pointerId: number; start: Point; at: Point; moved: boolean } | null>(null);
  const [pickBox, setPickBox] = useState<{ pointerId: number; start: Point; at: Point; add: boolean } | null>(null);
  const [pointSnap, setPointSnap] = useState(true);
  const [selectedWalls, setSelectedWalls] = useState<string[]>([]);
  const [selectedLight, setSelectedLight] = useState<string | null>(null);
  const [lightPreset, setLightPreset] = useState("torch");
  const [lightStartOff, setLightStartOff] = useState(false);
  const [pending, setPending] = useState<number[]>([]);
  const [maskMode, setMaskMode] = useState<"reveal" | "hide">("reveal");
  // The mask's brush (FG's freehand mask): its width in map pixels.
  const [maskBrush, setMaskBrush] = useState(100);
  const [labelStyle, setLabelStyle] = useState<LabelStyle>({ text: "", font: "Bebas Neue", size: 1, color: "#ffffff", outline: { width: 2, color: "#000000" }, shadow: { offset: 0, blur: 0, color: "#000000" }, group: "", icon: "" });
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  // A pin or label the GM is dragging (FG): where it is now, until let go.
  const [labelDrag, setLabelDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);
  const labelDragged = useRef(false);
  const [paintStyle, setPaintStyle] = useState<PaintStyle>({ color: "#c0392b", width: 6, alpha: 1, fill: null, fillAlpha: 0.4, group: "" });
  const [selectedFx, setSelectedFx] = useState<string | null>(null);
  const [selectedVfxProp, setSelectedVfxProp] = useState<string | null>(null);
  const vfxPropDrag = useRef<{ id: string; end: 1 | 2; startX: number; startY: number; origX: number; origY: number } | null>(null);
  // The FX tab's brush: how wide it paints an effect's area, in map pixels.
  const [fxBrush, setFxBrush] = useState(90);
  // Image layers: the one selected in the Images tab, and a move or resize under way.
  const [selectedTile, setSelectedTile] = useState<string | null>(null);
  const tileDrag = useRef<{ pointerId: number; id: string; mode: "move" | "resize"; start: Point; tile: MapTile } | null>(null);
  const [tileDraft, setTileDraft] = useState<MapTile | null>(null);
  const paintStroke = useRef<{ pointerId: number; points: number[]; fx?: string; mask?: boolean } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [drawColor, setDrawColor] = useState<string | null>(null);
  const [stroke, setStroke] = useState<{ pointerId: number; points: number[]; shape?: DrawShape } | null>(null);
  // What the pen draws (kept on this screen), and a shape's handle being dragged.
  // FG's pointers: what is drawn now fades after a few seconds (an arrow, a circle, a cone shown to the table).
  const [fadeMode, setFadeMode] = useState(false);
  const [drawShape, setDrawShape] = useState<DrawShape>(() => {
    try {
      const kept = window.localStorage.getItem("kraken-draw-shape") as DrawShape | null;
      return kept && DRAW_SHAPES.some((item) => item.id === kept) ? kept : "free";
    } catch {
      return "free";
    }
  });
  // Who may move a token: the GM (also while their screen is drawn as a player's), its player, or (party movement
  // on) any player of the party.
  const canMove = (token: { mine?: boolean; party?: boolean }) => gm || gmSeat || Boolean(token.mine) || Boolean(token.party);
  // This seat's colour (Settings > You at the table): its drawings' colour unless another is picked.
  // This map on screen: a read-aloud shows over it (not floating over the table).
  useMapShown();
  const myColor = useSyncExternalStore(diceStore.subscribe, diceStore.settings).color ?? (gmSeat ? "#f4f1ea" : "#ffcc33");
  const [resizing, setResizing] = useState<{ pointerId: number; id: string; index: 0 | 1; points: number[] } | null>(null);
  const [found, setFound] = useState<{ id: string; at: number } | null>(null);
  const [hint, setHint] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const pan = useRef<{ id: number; x: number; y: number } | null>(null);
  // Fingers on the map (CSS pixels), and a two-finger pinch: where it began and the camera then.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; mid: { x: number; y: number }; camera: { x: number; y: number; scale: number } } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [measure, setMeasure] = useState<Measure | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // While the GM is in player vision preview, clicking a token sees strictly through that token's eyes;
  // clicking open ground returns to the party's combined view.
  useEffect(() => {
    if (!gmSeat || !map.previewing) return;
    const wanted = selected && map.tokens.some((token) => token.id === selected) ? selected : "";
    if ((map.previewTokenId ?? "") !== wanted) actions.visionPreview?.(true, wanted);
  }, [gmSeat, map.previewing, map.previewTokenId, map.tokens, selected, actions]);
  // Several tokens picked at once (Shift+click, or Shift+drag a box): dragged together.
  const [picked, setPicked] = useState<string[]>([]);
  const [box, setBox] = useState<{ pointerId: number; start: Point; at: Point; target?: boolean } | null>(null);
  // The Grid tab's draw tool: a square dragged over one square of the picture sets the grid's size and where it starts.
  const [gridDrag, setGridDrag] = useState<{ pointerId: number; start: Point; at: Point } | null>(null);
  // The Grid tab's Width x Height link: linked unless this map's cells have a height of their own.
  const [gridLinked, setGridLinked] = useState(true);
  const unlinkedHere = map.sceneId === sceneIn.id && map.settings.grid.sizeY != null;
  useEffect(() => {
    setGridLinked(!unlinkedHere);
  }, [sceneIn.id, unlinkedHere]);
  // The Area template tool: its shape, and the one being dragged out; where a spell's template is aimed.
  const [tplShape, setTplShape] = useState<MapTemplate["shape"]>("circle");
  const [tplDrag, setTplDrag] = useState<{ pointerId: number; start: Point; at: Point } | null>(null);
  const [aim, setAim] = useState<Point | null>(null);
  const templateAskRef = useRef(templateAsk);
  templateAskRef.current = templateAsk;
  const onTemplateDoneRef = useRef(onTemplateDone);
  onTemplateDoneRef.current = onTemplateDone;
  // Shift+wheel over a token turns it (FG's token orientation): set each render, read by the wheel handler.
  const turnRef = useRef<(tokenId: string, direction: number, fine: boolean) => boolean>(() => false);
  // Ctrl+wheel over a token: the GM sizes it, about a tenth a notch (a size sent but not yet back is built on).
  const sizeRef = useRef<(tokenId: string, direction: number) => boolean>(() => false);
  const sizing = useRef(new Map<string, { squares: number; at: number }>());
  const elevateRef = useRef<(tokenId: string, direction: number) => boolean>(() => false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [camera, setCamera] = useState<Camera>(() => views.get(sceneIn.id)?.camera ?? { x: 0, y: 0, scale: 0.1 });
  const [vpSize, setVpSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  // Where the pointer is on the map (a paste lands there), and whether it is over the map at all.
  const pointerWorld = useRef({ x: 0, y: 0 });
  const pointerOver = useRef(false);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const onMove = (event: PointerEvent) => {
      const box = cssRect(element);
      const current = cameraRef.current;
      pointerWorld.current = { x: (cssX(event.clientX) - box.left - current.x) / current.scale, y: (cssY(event.clientY) - box.top - current.y) / current.scale };
      pointerOver.current = true;
    };
    const onLeave = () => (pointerOver.current = false);
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerleave", onLeave);
    return () => {
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerleave", onLeave);
    };
  }, []);
  const [panning, setPanning] = useState(false);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  // FG's play mode, and Foundry's layers: the lines (walls, doors, windows)
  // show only while they are being edited (the map editor's Walls tab), the
  // light handles only on its Lights tab; the scene's counts sit in the
  // Walls tab, not over the map.
  const linesShown = gm && editorOpen && editTab === "walls";
  const [trayOpen, setTrayOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The image window's own controls (FG's): the tool strip shown or not (kept
  // on this screen; locked with it hidden, the picture alone), the navigation
  // pad (pan and zoom by buttons), and the map's pins shown or hidden.
  // In a window, the map's toolbars sit in its title bar (useWindowSlot), not over the map.
  const headSlot = useWindowSlot();
  const [stripOpen, setStripOpenState] = useState(() => readFlag("kraken-map-strip", true));
  const setStripOpen = (on: boolean) => {
    setStripOpenState(on);
    keepFlag("kraken-map-strip", on);
  };
  const [navOpen, setNavOpen] = useState(() => readFlag("kraken-map-nav", false));
  const [pinsShown, setPinsShown] = useState(() => readFlag("kraken-map-pins", true));
  // Every pin's size on this screen (Ctrl+wheel over the map, as FG's): kept between sessions.
  const [pinScale, setPinScale] = useState(() => {
    try {
      const value = Number(window.localStorage.getItem("kraken-pin-scale"));
      return value >= 0.4 && value <= 4 ? value : 1;
    } catch {
      return 1;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("kraken-pin-scale", String(pinScale));
    } catch {
      /* not kept: this session only */
    }
  }, [pinScale]);
  // Ctrl held over the map: the pointer says the wheel resizes pins (and the token under it).
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [lightMenu, setLightMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const [doorMenu, setDoorMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const lightDrag = useRef<{ pointerId: number; id: string } | null>(null);
  const frame = sceneFrame(scene);
  // Each FX layer's mask picture, made again only when its painted areas change.
  const fxMasks = useMemo(() => {
    const out = new Map<string, string>();
    for (const layer of map.fx ?? []) {
      const image = fxMaskImage(layer.mask, frame.worldWidth, frame.worldHeight);
      if (image) out.set(layer.id, image);
    }
    return out;
  }, [map.fx, frame.worldWidth, frame.worldHeight]);
  const size = scene.grid.size > 0 ? scene.grid.size : 100;
  // A cell's height: the width unless the GM unlinked them (Grid tab, Width x Height).
  const sizeY = gridSizeY(scene);
  // Tokens fill the smaller side of a cell, so they stay round in an unlinked grid.
  const tokenUnit = Math.min(size, sizeY);
  const gridSettings = map.sceneId === scene.id ? map.settings.grid : { show: true, alpha: null, color: null };
  const gridStroke = colorWithAlpha(gridSettings.color ?? scene.grid.color, gridSettings.alpha ?? scene.grid.alpha);
  const kindOfGrid = gridKind(scene);
  // Live proportional grid preview while dragging the Draw Grid tool: linked cells stay strict 1:1
  // squares (scaling uniformly as you drag) and the entire map grid updates in real time.
  const gridPreview = useMemo(() => {
    if (!gridDrag) return null;
    const rawW = Math.abs(gridDrag.at.x - gridDrag.start.x);
    const rawH = Math.abs(gridDrag.at.y - gridDrag.start.y);
    const side = Math.max(rawW, rawH);
    const w = gridLinked ? side : rawW;
    const h = gridLinked ? side : rawH;
    const end = gridLinked
      ? { x: gridDrag.start.x + (gridDrag.at.x >= gridDrag.start.x ? side : -side), y: gridDrag.start.y + (gridDrag.at.y >= gridDrag.start.y ? side : -side) }
      : gridDrag.at;
    const drawn = gridFromSquare(gridDrag.start, end, { x: frame.padX, y: frame.padY }, gridLinked);
    return { x: Math.min(gridDrag.start.x, end.x), y: Math.min(gridDrag.start.y, end.y), w, h, end, drawn };
  }, [gridDrag, gridLinked, frame.padX, frame.padY]);
  const gridSceneView = gridPreview?.drawn ? withGrid(scene, gridPreview.drawn) : scene;
  const liveGridSize = gridSceneView.grid.size > 0 ? gridSceneView.grid.size : 100;
  const liveGridSizeY = gridSizeY(gridSceneView);
  const showGridNow = gridSettings.show || Boolean(gridPreview?.drawn);
  const drawSquare = kindOfGrid === "square" && liveGridSize > 0 && showGridNow;
  const offX = ((Number(gridSceneView.grid.offsetX) || 0) % liveGridSize + liveGridSize) % liveGridSize;
  const offY = ((Number(gridSceneView.grid.offsetY) || 0) % liveGridSizeY + liveGridSizeY) % liveGridSizeY;
  const vertical = drawSquare ? gridStops(scene.width, liveGridSize).map((x) => x + offX).filter((x) => x <= scene.width) : [];
  const horizontal = drawSquare ? gridStops(scene.height, liveGridSizeY).map((y) => y + offY).filter((y) => y <= scene.height) : [];
  const gridDash = gridSettings.style === "dashed" ? `${6 / camera.scale} ${4 / camera.scale}` : gridSettings.style === "dotted" ? `${1 / camera.scale} ${4 / camera.scale}` : undefined;
  // Hex grids: one path of every hex over the scene (FG's hex rows and columns).
  const hexPath = useMemo(() => {
    if (!showGridNow || (kindOfGrid !== "hexrow" && kindOfGrid !== "hexcol")) return "";
    const origin = { x: frame.padX, y: frame.padY };
    const a = hexOf(gridSceneView, origin.x, origin.y);
    const b = hexOf(gridSceneView, origin.x + scene.width, origin.y + scene.height);
    const parts: string[] = [];
    const span = Math.abs(b.q - a.q) + Math.abs(b.r - a.r) + 4;
    if (span > 400) return "";
    for (let q = Math.min(a.q, b.q) - span; q <= Math.max(a.q, b.q) + span; q += 1) {
      for (let r = Math.min(a.r, b.r) - span; r <= Math.max(a.r, b.r) + span; r += 1) {
        const corners = hexCorners(gridSceneView, q, r);
        const cx = (corners[0] + corners[6]) / 2;
        const cy = (corners[1] + corners[7]) / 2;
        if (cx < origin.x - liveGridSize || cy < origin.y - liveGridSize || cx > origin.x + scene.width + liveGridSize || cy > origin.y + scene.height + liveGridSize) continue;
        parts.push(`M${corners.slice(0, 2).join(",")}L${corners.slice(2).join(" ")}Z`);
      }
    }
    return parts.join("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kindOfGrid, showGridNow, liveGridSize, gridSceneView.grid.offsetX, gridSceneView.grid.offsetY, scene.width, scene.height, frame.padX, frame.padY]);
  // The walls the GM sees: the table's own (editable) ONLY when the server map matches this scene, else this scene's own walls.
  const sameMap = map.sceneId === scene.id;
  const mapWalls = sameMap ? map.walls : undefined;
  const liveWalls = useMemo(
    () =>
      (mapWalls ?? []).map((wall: EditWall) => ({
        ...wall,
        category: (wall.kind === "secret" ? "secret" : wall.kind === "door" ? "door" : wall.kind === "window" ? "window" : wall.kind === "terrain" ? "terrain" : wall.kind === "invisible" ? "invisible" : wall.kind === "ethereal" || wall.kind === "illusion" ? "ethereal" : wall.kind === "shadow" ? "blank" : "normal") as SceneWall["category"],
      })),
    [mapWalls],
  );
  const wallsShown: SceneWall[] = mapWalls ? liveWalls : scene.walls;
  const backdrop = backgroundRect(scene, frame, natural);
  const strokeWidth = 1 / camera.scale;
  const units = scene.grid.units || "ft";
  const tokens = sameMap ? map.tokens : [];
  const doorStates = useMemo(() => Object.fromEntries((sameMap ? map.doors : []).map((door) => [door.id, door.state])), [sameMap, map.doors]);
  const vision = !gm ? (map.sceneId === scene.id ? map.vision : []) : null;
  const mine = tokens.filter((token) => token.mine);
  const hasPlayerSight = mine.length > 0 || tokens.some((token) => Boolean((token as { party?: boolean }).party)) || (vision !== null && vision.length > 0);
  const panCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => panCleanup.current?.(), []);

  // Areas a player has seen stay dimly shown after their tokens move on: the
  // host keeps them (saved with the campaign) and sends this seat its own.
  const exploredPolygons = useExplored(scene.id);

  useEffect(() => {
    setNatural(null);
    setImageFailed(false);
    setSelected(null);
    setMenu(null);
  }, [scene.id, scene.imageUrl]);

  // The first view of a scene: the GM sees all of it; a player starts on
  // their own token, close enough to see the squares.
  // A big map as tiles (mapTiles.ts): decoded and cut in a worker, the
  // coarsest level first, only the tiles in view drawn at the detail the zoom
  // needs (decoding a 4600x6400 picture on the window's thread stood it still
  // ~300 ms at every scene change). A small picture is drawn as it is.
  const [tileSet, setTileSet] = useState<TileSet | null>(null);
  // An animated map: a video, not tiles; its first frame the still (MapVideo.tsx).
  const videoMap = isVideoScene(scene);
  const [videoStill, setVideoStill] = useState<string | null>(null);
  const lightingImage = useMemo(
    () =>
      scene.imageUrl && !imageFailed && (!videoMap || videoStill)
        ? { url: videoMap ? (videoStill as string) : scene.imageUrl, left: backdrop.left, top: backdrop.top, width: backdrop.width, height: backdrop.height }
        : null,
    [scene.imageUrl, imageFailed, videoMap, videoStill, backdrop.left, backdrop.top, backdrop.width, backdrop.height],
  );
  useEffect(() => {
    setTileSet(null);
    if (!scene.imageUrl || videoMap) return;
    return watchTiles(scene.imageUrl, (set) => {
      setTileSet(set);
      if (set.width > 0) setNatural({ width: set.width, height: set.height });
    });
  }, [scene.imageUrl, videoMap]);
  const framedFor = useRef(views.get(sceneIn.id)?.framed ?? "");
  // The camera as the last fit set it (null once the GM pans or zooms it away).
  const fitted = useRef<Camera | null>(null);
  // The view kept as it changes, for when the map moves to another window.
  // Not the placeholder it starts with: framed in this very commit, the camera set is not here yet, and kept with the
  // framing it would come back at 10% and never be framed again (the map moved behind every window, or back).
  const placeholder = useRef(camera);
  useEffect(() => {
    if (camera === placeholder.current && !views.has(scene.id)) return;
    if (framedFor.current.startsWith(`${scene.id}|`)) views.set(scene.id, { camera, framed: framedFor.current });
  }, [camera, scene.id]);
  // A focus asked for while this map is showing: framed again at once.
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    const listener = () => setFocusTick((tick) => tick + 1);
    focusListeners.add(listener);
    return () => void focusListeners.delete(listener);
  }, []);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const apply = () => {
      const rect = cssRect(element);
      if (rect.width < 10 || rect.height < 10) return;
      // Opened on a spot (a book's map link): centred on it, zoomed to show it and a few squares round it.
      const at = focusWanted.get(scene.id);
      if (at && gm) {
        focusWanted.delete(scene.id);
        const frame = sceneFrame(scene);
        const point = { x: frame.padX + scene.width / 2 + at.x, y: frame.padY + scene.height / 2 + at.y };
        const span = 2 * (Math.max(0, at.r) + 4 * size);
        const whole = fitCamera(rect.width, rect.height, frame, scene.width, scene.height).scale;
        framedFor.current = `${scene.id}|focus`;
        fitted.current = null;
        setCamera(centeredOn(rect, point, Math.max(whole, Math.min(1.5, Math.min(rect.width, rect.height) / span))));
        return;
      }
      const own = mine[0];
      const key = `${scene.id}|${own ? "token" : "fit"}`;
      // Fitted, and not moved since: the window took its size (it opens, it is resized), fitted again to it.
      const untouched = fitted.current !== null && fitted.current === cameraRef.current;
      if (untouched && framedFor.current === `${scene.id}|fit` && (gm || !own)) {
        const refit = fitCamera(rect.width, rect.height, sceneFrame(scene), scene.width, scene.height);
        fitted.current = refit;
        setCamera(refit);
        return;
      }
      if (framedFor.current === key || (framedFor.current.startsWith(`${scene.id}|`) && !own)) return;
      framedFor.current = key;
      if (!gm && own) setCamera(centeredOn(rect, own, PLAYER_SQUARE_PX / size));
      else {
        const first = fitCamera(rect.width, rect.height, sceneFrame(scene), scene.width, scene.height);
        fitted.current = first;
        setCamera(first);
      }
    };
    apply();
    // Watched from the window the map is in (its own, on another monitor, tells of its size only to its own observer).
    const Observer = (element.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver ?? ResizeObserver;
    const observer = new Observer(() => {
      const box = cssRect(element);
      if (box) setVpSize((cur) => (cur.w === box.width && cur.h === box.height ? cur : { w: box.width, h: box.height }));
      apply();
    });
    const initBox = cssRect(element);
    if (initBox) setVpSize((cur) => (cur.w === initBox.width && cur.h === initBox.height ? cur : { w: initBox.width, h: initBox.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [scene.id, scene.width, scene.height, scene.padding, scene.grid.size, gm, mine[0]?.id, focusTick]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // Alt+wheel over a token raises or lowers it (elevation), for the GM or its player.
      if (altHeld(event) && !event.shiftKey) {
        const over = (event.target as HTMLElement | null)?.closest?.("[data-token]")?.getAttribute("data-token");
        const step = -Math.sign(event.deltaY || event.deltaX);
        if (over && step && elevateRef.current(over, step)) return;
      }
      if (event.ctrlKey && !event.shiftKey && !altHeld(event)) {
        const over = (event.target as HTMLElement | null)?.closest?.("[data-token]")?.getAttribute("data-token");
        const step = -Math.sign(event.deltaY || event.deltaX);
        if (over && step && sizeRef.current(over, step)) return;
        // Anywhere else on the map: every pin bigger or smaller (FG's Ctrl+wheel), not the map's zoom.
        if (step) {
          setPinScale((current) => Math.round(Math.min(4, Math.max(0.4, current * (step > 0 ? 1.15 : 1 / 1.15))) * 100) / 100);
          return;
        }
      }
      if (event.shiftKey) {
        const over = (event.target as HTMLElement | null)?.closest?.("[data-token]")?.getAttribute("data-token");
        const turn = Math.sign(event.deltaY || event.deltaX);
        if (over && turn && turnRef.current(over, turn, event.ctrlKey || altHeld(event))) return;
      }
      const rect = cssRect(element);
      const pointerX = cssX(event.clientX) - rect.left;
      const pointerY = cssY(event.clientY) - rect.top;
      // Proportional to the wheel, so a mouse notch and a trackpad both feel right.
      const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
      const factor = Math.exp(-Math.max(-300, Math.min(300, delta)) * 0.0022);
      setCamera((current) => {
        const scale = clampScale(current.scale * factor);
        const worldX = (pointerX - current.x) / current.scale;
        const worldY = (pointerY - current.y) / current.scale;
        return { scale, x: pointerX - worldX * scale, y: pointerY - worldY * scale };
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);
  useEffect(() => {
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    const track = (event: KeyboardEvent) => setCtrlHeld(event.ctrlKey);
    const off = () => setCtrlHeld(false);
    view.addEventListener("keydown", track);
    view.addEventListener("keyup", track);
    view.addEventListener("blur", off);
    return () => {
      view.removeEventListener("keydown", track);
      view.removeEventListener("keyup", track);
      view.removeEventListener("blur", off);
    };
  }, []);

  // Keyboard: arrows move the selected token a square, Delete removes it (GM),
  // H hides or shows it (GM), Escape lets go.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select") || target.isContentEditable)) return;
      if (!viewport.current?.offsetParent) return;
      const token = tokens.find((item) => item.id === selected);
      if (event.key === "Escape") {
        setSelected(null);
        setPicked([]);
        setPicks(NO_PICKS);
        setMenu(null);
        if (templateAskRef.current) {
          onTemplateDoneRef.current();
          setAim(null);
        }
        return;
      }
      // Ctrl+Z (map editor closed): the selected token's last move back; a player's own token if none is selected.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !editorOpen && actions.undoMove) {
        const undoing = token && (gm || token.mine) ? token : gm ? null : mine.find((item) => item.undo);
        if (undoing?.undo) {
          event.preventDefault();
          actions.undoMove(undoing.id);
        }
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (gm && mod && editorOpen && editTab === "walls" && pointerOver.current && key === "a") {
        event.preventDefault();
        const allIds = (map.walls ?? []).map((wall) => wall.id);
        setEditTool("select");
        setSelectedWalls(allIds);
        return;
      }
      // The GM's select all, copy and paste of tokens (Foundry's), while the pointer is over the map
      // (so Ctrl+A in the chat still selects its words). Paste puts the copies at the pointer, as laid out.
      if (gm && mod && !editorOpen && pointerOver.current && ["a", "c", "v"].includes(key)) {
        if (key === "a") {
          event.preventDefault();
          setPicked(tokens.map((item) => item.id));
          setSelected(tokens[0]?.id ?? null);
        } else if (key === "c") {
          const list = picked.length ? tokens.filter((item) => picked.includes(item.id)) : token ? [token] : [];
          if (list.length) tokenClipboard.items = list.map((item) => ({ recordId: item.recordId ?? null, name: item.name, dx: item.x - list[0].x, dy: item.y - list[0].y }));
        } else if (tokenClipboard.items.length) {
          event.preventDefault();
          const at = pointerWorld.current;
          for (const item of tokenClipboard.items) actions.placeToken(item.recordId, at.x + item.dx, at.y + item.dy, item.name);
        }
        return;
      }
      // + and - zoom about the middle of the view (Foundry's Zoom In / Zoom Out).
      if (!mod && (event.key === "+" || event.key === "=" || event.key === "-")) {
        const box = cssRect(viewport.current);
        if (!box) return;
        event.preventDefault();
        const factor = event.key === "-" ? 1 / 1.25 : 1.25;
        setCamera((current) => {
          const scale = clampScale(current.scale * factor);
          const midX = box.width / 2;
          const midY = box.height / 2;
          return { scale, x: midX - ((midX - current.x) / current.scale) * scale, y: midY - ((midY - current.y) / current.scale) * scale };
        });
        return;
      }
      // Arrows, or the number pad with its diagonals (7 9 1 3), whatever Num Lock says.
      const step =
        { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ??
        { Numpad7: [-1, -1], Numpad8: [0, -1], Numpad9: [1, -1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad1: [-1, 1], Numpad2: [0, 1], Numpad3: [1, 1] }[event.code];
      // Map editor, Select or Box tool: arrow keys nudge what is picked (1 px, Shift = 10 px).
      if (step && gm && editorOpen && (editTool === "pick" || editTool === "marquee") && pickCount(picks) > 0 && actions.wall && !mod) {
        event.preventDefault();
        const px = event.shiftKey ? 10 : 1;
        actions.wall("move-items", { ...picks, dx: step[0] * px, dy: step[1] * px });
        return;
      }
      // Map Editor → Walls: arrow keys nudge selected walls (1 px, Shift = 10 px) for pixel-perfect re-alignment.
      if (step && gm && editorOpen && editTab === "walls" && selectedWalls.length > 0 && actions.wall && !mod) {
        event.preventDefault();
        const px = event.shiftKey ? 10 : 1;
        actions.wall("move", { ids: selectedWalls, dx: step[0] * px, dy: step[1] * px });
        return;
      }
      // Nothing of this seat's selected: the keys pan the map (Foundry's Pan).
      if (step && (!token || !canMove(token))) {
        if (mod) return;
        event.preventDefault();
        setCamera((current) => ({ ...current, x: current.x + step[0] * 120, y: current.y + step[1] * 120 }));
        return;
      }
      if (!token || !canMove(token)) return;
      if (step) {
        event.preventDefault();
        const group = picked.includes(token.id) ? tokens.filter((item) => picked.includes(item.id) && canMove(item)) : [];
        if (group.length > 1 && actions.moveTokens) actions.moveTokens(group.map((item) => ({ id: item.id, x: item.x + step[0] * size, y: item.y + step[1] * sizeY })), true);
        else actions.moveToken(token.id, token.x + step[0] * size, token.y + step[1] * sizeY, true);
      } else if (gm && (event.key === "Delete" || event.key === "Backspace")) {
        // The picked tokens together (Shift+click, the box, Ctrl+A), else the selected one.
        for (const item of groupOf(token)) actions.removeToken(item.id);
        setSelected(null);
        setPicked([]);
      } else if (gm && event.key.toLowerCase() === "h") {
        for (const item of groupOf(token)) actions.updateToken(item.id, { hidden: !token.hidden });
      }
    };
    // The window the map is in: the main one, or its own on another monitor.
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    return () => view.removeEventListener("keydown", onKey);
  }, [tokens, selected, picked, gm, gmSeat, size, sizeY, actions, editorOpen, editTab, selectedWalls, map.walls, editTool, picks]);

  const focusRef = useRef({ tokens, lookAt });
  focusRef.current = { tokens, lookAt };
  useEffect(() => {
    const onFocus = (event: Event) => {
      const { tokens: list, lookAt: center } = focusRef.current;
      const token = list.find((item) => item.id === (event as CustomEvent<string>).detail);
      if (token) center(token);
    };
    // Centred and selected (FG's CMAT "select", at this person's turn).
    const onSelect = (event: Event) => {
      const { tokens: list, lookAt: center } = focusRef.current;
      const token = list.find((item) => item.id === (event as CustomEvent<string>).detail);
      if (!token) return;
      center(token);
      setSelected(token.id);
    };
    window.addEventListener("kraken:focus-token", onFocus);
    window.addEventListener("kraken:select-token", onSelect);
    return () => {
      window.removeEventListener("kraken:focus-token", onFocus);
      window.removeEventListener("kraken:select-token", onSelect);
    };
  }, []);

  function centeredOn(rect: DOMRect, point: Point, scale: number): Camera {
    const next = clampScale(scale);
    return { scale: next, x: rect.width / 2 - point.x * next, y: rect.height / 2 - point.y * next };
  }

  function zoomAboutCenter(factor: number) {
    const element = viewport.current;
    if (!element) return;
    const rect = cssRect(element);
    setCamera((current) => {
      const scale = clampScale(current.scale * factor);
      const worldX = (rect.width / 2 - current.x) / current.scale;
      const worldY = (rect.height / 2 - current.y) / current.scale;
      return { scale, x: rect.width / 2 - worldX * scale, y: rect.height / 2 - worldY * scale };
    });
  }

  // Pull the players to the GM's view (the toolbar's button, or Shift+click with the ping tool): the centre (or the
  // point clicked) and how much of the map shows here. Only the table's own map, shared, is pulled to.
  const canPull = gm && gmSeat && Boolean(actions.pullView) && !map.prep && map.sceneId === scene.id && !map.sceneHidden;
  function pullHere(point?: Point) {
    const element = viewport.current;
    if (!element || !canPull) return;
    const rect = cssRect(element);
    const width = rect.width / camera.scale;
    const height = rect.height / camera.scale;
    const centre = point ?? { x: (rect.width / 2 - camera.x) / camera.scale, y: (rect.height / 2 - camera.y) / camera.scale };
    actions.pullView?.({ x: Math.round(centre.x), y: Math.round(centre.y), width: Math.round(width), height: Math.round(height) });
  }
  // A player's map pulled by the GM: it glides there (at once with reduced motion), showing as much as the GM's did;
  // mid-drag, it says so instead, with a button to look.
  const [pullWaiting, setPullWaiting] = useState<import("../session/useSession").ViewPull | null>(null);
  const busyRef = useRef(false);
  busyRef.current = Boolean(drag) || panning;
  const glideFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(glideFrame.current), []);
  function glideTo(pull: import("../session/useSession").ViewPull) {
    const element = viewport.current;
    if (!element) return;
    cancelAnimationFrame(glideFrame.current);
    glideFrame.current = 0;
    const rect = cssRect(element);
    const scale = clampScale(Math.min(rect.width / pull.width, rect.height / pull.height));
    const target = { x: rect.width / 2 - pull.x * scale, y: rect.height / 2 - pull.y * scale, scale };
    const start = cameraRef.current;
    if (reducedMotion()) return setCamera(target);
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / 600);
      const ease = 1 - (1 - t) ** 3;
      setCamera({ x: start.x + (target.x - start.x) * ease, y: start.y + (target.y - start.y) * ease, scale: start.scale + (target.scale - start.scale) * ease });
      if (t < 1) glideFrame.current = requestAnimationFrame(step);
      else glideFrame.current = 0;
    };
    glideFrame.current = requestAnimationFrame(step);
  }
  useEffect(() => {
    // Each pull once, and only while it is news (a map window opened later does not replay an old one).
    if (!viewPull || gmSeat || viewPull.id <= pullsSeen.last || Date.now() - viewPull.at > 8000) return;
    pullsSeen.last = viewPull.id;
    if (busyRef.current) setPullWaiting(viewPull);
    else {
      setPullWaiting(null);
      glideTo(viewPull);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewPull?.id]);

  // The navigation pad: a step of a fifth of the view.
  function panBy(dx: number, dy: number) {
    const element = viewport.current;
    if (!element) return;
    const rect = cssRect(element);
    setCamera((current) => ({ ...current, x: current.x + dx * rect.width * 0.2, y: current.y + dy * rect.height * 0.2 }));
  }

  function fit() {
    const element = viewport.current;
    if (!element) return;
    const rect = cssRect(element);
    setCamera(fitCamera(rect.width, rect.height, frame, scene.width, scene.height));
  }

  function lookAt(token: MapToken, close = false) {
    const element = viewport.current;
    if (!element) return;
    setSelected(token.id);
    // Found from the toolbar: close in (a square about 110 px), so a lost player sees just where they are.
    setCamera((current) => centeredOn(cssRect(element), token, close ? 110 / size : Math.max(current.scale, PLAYER_SQUARE_PX / size)));
    if (close) {
      setFound({ id: token.id, at: Date.now() });
      window.setTimeout(() => setFound((current) => (current && Date.now() - current.at >= 1900 ? null : current)), 2000);
    }
  }
  function findMine() {
    const token = tokens.find((item) => item.id === selected && (gm || item.mine)) ?? mine[0];
    if (token) {
      lookAt(token, true);
      setHint("");
    } else {
      setHint(gm ? "Select a token first." : "Your token is not on this map.");
      window.setTimeout(() => setHint(""), 3000);
    }
  }
  // The nearest line this seat may rub out, within a few screen pixels.
  function lineAt(point: Point) {
    const reach = 10 / camera.scale;
    let best: { id: string; distance: number } | null = null;
    for (const line of map.drawings ?? []) {
      if (!gm && line.by !== me) continue;
      const [ax, ay, bx = ax, by = ay] = line.points;
      const inside =
        line.shape === "circle"
          ? Math.hypot(point.x - ax, point.y - ay) <= Math.hypot(bx - ax, by - ay)
          : line.shape === "rect" || line.shape === "cone" || line.shape === "ellipse"
            ? point.x >= Math.min(ax, bx) - reach && point.x <= Math.max(ax, bx) + reach && point.y >= Math.min(ay, by) - reach && point.y <= Math.max(ay, by) + reach
            : false;
      if (inside && (!best || best.distance > 0)) best = { id: line.id, distance: 0 };
      for (let index = 0; index + 3 < line.points.length; index += 2) {
        const [x1, y1, x2, y2] = line.points.slice(index, index + 4);
        const length = Math.hypot(x2 - x1, y2 - y1) || 1;
        const along = Math.max(0, Math.min(1, ((point.x - x1) * (x2 - x1) + (point.y - y1) * (y2 - y1)) / (length * length)));
        const distance = Math.hypot(point.x - (x1 + along * (x2 - x1)), point.y - (y1 + along * (y2 - y1))) - line.width / 2;
        if (distance < reach && (!best || distance < best.distance)) best = { id: line.id, distance };
      }
    }
    return best?.id ?? null;
  }

  // Alt+wheel over a token: up or down a grid unit (5 ft), for the GM or the token's player.
  elevateRef.current = (tokenId, direction) => {
    const token = tokens.find((item) => item.id === tokenId);
    if (!token || !(gm || token.mine)) return false;
    const unit = scene.grid.distance > 0 ? scene.grid.distance : 5;
    actions.updateToken(token.id, { elevation: Math.round(((token.elevation ?? 0) + direction * unit) * 10) / 10 });
    return true;
  };
  sizeRef.current = (tokenId, direction) => {
    const token = tokens.find((item) => item.id === tokenId);
    if (!token || !gm) return false;
    const pending = sizing.current.get(tokenId);
    const from = pending && Date.now() - pending.at < 1500 ? pending.squares : token.squares;
    const next = Math.min(50, Math.max(0.25, Math.round(from * (direction > 0 ? 1.1 : 1 / 1.1) * 20) / 20));
    if (next === from) return true;
    sizing.current.set(tokenId, { squares: next, at: Date.now() });
    actions.updateToken(token.id, { squares: next });
    return true;
  };
  // Shift+wheel over a token: a turn of 45 degrees (Ctrl or Alt: 15), for the GM or the token's player.
  turnRef.current = (tokenId, direction, fine) => {
    const token = tokens.find((item) => item.id === tokenId);
    if (!token || !(gm || token.mine)) return false;
    const step = fine ? 15 : 45;
    const next = ((Math.round(((token.facing ?? 0) + direction * step) / step) * step) % 360 + 360) % 360;
    actions.updateToken(token.id, { facing: next });
    return true;
  };

  // Image layers (FG's image layers, Foundry's tiles), in their order. An
  // "above" layer is faded on this screen while one of this seat's tokens (the
  // GM's: the selected one) is under it, as Foundry's roofs. In the Images tab
  // the GM picks, drags (Shift: no snapping) and resizes them from a corner.
  // Text on the map: the lit (FG's text with lighting on) under the darkness, the rest above it.
  const labelLayer = (list: MapLabel[], which: string) =>
    list.length ? (
          // Text on the map (FG's text layers): outlined, with a shadow; size in squares.
          <svg className="overlay labels" data-labels={which} width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
            <defs>
              <PinDefs />
              {list
                .filter((label) => label.shadow.blur > 0 || label.shadow.offset > 0)
                .map((label) => (
                  <filter key={`f-${label.id}`} id={`shadow-${label.id}`} x="-50%" y="-50%" width="200%" height="200%">
                    <feDropShadow dx={label.shadow.offset * size * 0.05} dy={label.shadow.offset * size * 0.05} stdDeviation={label.shadow.blur * size * 0.03} floodColor={label.shadow.color} />
                  </filter>
                ))}
            </defs>
            {list
              .filter((label) => (map.groups ?? []).find((group) => group.name === label.group)?.shown !== false)
              .filter((label) => pinsShown || !label.link)
              .map((shownLabel) => {
                const label = labelDrag && labelDrag.id === shownLabel.id ? { ...shownLabel, x: labelDrag.x, y: labelDrag.y } : shownLabel;
                // The GM drags pins always, and plain text while the editor's Text tab is open.
                const grabbable = gm && Boolean(actions.label) && (Boolean(label.link) || (editorOpen && editTab === "text"));
                const fontSize = label.size * size * 0.8;
                const anchor = label.anchor === "left" ? "start" : label.anchor === "right" ? "end" : "middle";
                const baseline = label.anchor === "top" ? "hanging" : label.anchor === "bottom" ? "auto" : "central";
                const icon = { pin: "📍", trap: "⚠", door: "🚪", chest: "🧰" }[label.icon as "pin"] ?? "";
                // A pin (a link, or the pin icon): silent medallion on the map; its label appears only on hover or drag.
                if (label.link || label.icon === "pin") {
                  const kind = pinKind(label.link, records);
                  const r = size * 0.3 * pinScale;
                  return (
                    <g key={label.id} className={["map-pin", grabbable ? "grabbable" : "", labelDrag?.id === label.id ? "lifted" : ""].filter(Boolean).join(" ")} transform={`rotate(${label.rotation} ${label.x} ${label.y})`} opacity={label.hidden ? 0.45 : 1} data-label={label.id} data-label-text={label.text} data-pin-kind={kind} style={!picking && (label.link || grabbable) ? { pointerEvents: "auto", cursor: grabbable ? (labelDrag?.id === label.id ? "grabbing" : "grab") : "pointer" } : undefined} onPointerEnter={() => setHoveredPin(label.id)} onPointerLeave={() => setHoveredPin((cur) => (cur === label.id ? null : cur))} onPointerDown={!picking && (label.link || grabbable) ? (event) => (grabbable ? grabLabel(event, shownLabel) : event.stopPropagation()) : undefined} onClick={!picking && label.link ? () => !labelDragged.current && openPin(label.link as { kind: string; id: string }, label.text) : undefined} filter={label.shadow.blur > 0 || label.shadow.offset > 0 ? `url(#shadow-${label.id})` : undefined}>
                      <g transform={`translate(${label.x} ${label.y})`}>
                        <PinMedallion kind={kind} r={r} shared={gm && Boolean(label.public)} />
                      </g>
                      {gm && editorOpen && selectedLabel === label.id ? <circle cx={label.x} cy={label.y - r * 1.55} r={r * 1.4} fill="none" stroke="#ff9f1a" strokeWidth={3 / camera.scale} /> : null}
                    </g>
                  );
                }
                return (
                  <g key={label.id} transform={`rotate(${label.rotation} ${label.x} ${label.y})`} opacity={label.hidden ? 0.45 : 1} data-label={label.id} data-label-text={label.text} style={!picking && (label.link || grabbable) ? { pointerEvents: "auto", cursor: grabbable ? (labelDrag?.id === label.id ? "grabbing" : "grab") : "pointer" } : undefined} onPointerDown={!picking && (label.link || grabbable) ? (event) => (grabbable ? grabLabel(event, shownLabel) : event.stopPropagation()) : undefined} onClick={!picking && label.link ? () => !labelDragged.current && openPin(label.link as { kind: string; id: string }, label.text) : undefined} filter={label.shadow.blur > 0 || label.shadow.offset > 0 ? `url(#shadow-${label.id})` : undefined}>
                    <text x={label.x} y={label.y} textAnchor={anchor} dominantBaseline={baseline} fontFamily={`"${label.font}", Cinzel, sans-serif`} fontSize={fontSize} fill={label.color} stroke={label.outline.width > 0 ? label.outline.color : "none"} strokeWidth={label.outline.width * fontSize * 0.04} paintOrder="stroke" strokeLinejoin="round">
                      {icon ? `${icon} ` : ""}
                      {label.text}
                    </text>
                    {gm && editorOpen && selectedLabel === label.id ? <circle cx={label.x} cy={label.y} r={fontSize * 0.7} fill="none" stroke="#ff9f1a" strokeWidth={3 / camera.scale} /> : null}
                  </g>
                );
              })}
            {(() => {
              const activeId = labelDrag?.id ?? hoveredPin;
              if (!activeId || !pinsShown) return null;
              const shown = list.find((l) => l.id === activeId && (l.link || l.icon === "pin") && l.text);
              if (!shown) return null;
              const label = labelDrag && labelDrag.id === shown.id ? { ...shown, x: labelDrag.x, y: labelDrag.y } : shown;
              const r = size * 0.3 * pinScale;
              const words = Math.max(label.size * size * 0.8 * pinScale, 14 / camera.scale);
              const flipLeft = label.x > scene.width * 0.72;
              const tx = flipLeft ? label.x - r * 1.45 : label.x + r * 1.45;
              const ty = label.y - r * 1.55;
              return (
                <text key={`hover-${label.id}`} className="map-pin-hover-label" x={tx} y={ty} textAnchor={flipLeft ? "end" : "start"} dominantBaseline="central" fontFamily={`"${label.font}", Cinzel, sans-serif`} fontSize={words} fill="#f8f2e4" stroke="rgba(12, 10, 8, 0.94)" strokeWidth={words * 0.22} paintOrder="stroke" strokeLinejoin="round" style={{ pointerEvents: "none" }}>
                  {label.text}
                </text>
              );
            })()}
          </svg>
    ) : null;
  function tileLayer(level: "below" | "above" | "unlit") {
    // "unlit": the tiles no darkness dims (FG's layers that ignore lights), drawn above the lighting.
    const list = (map.sceneId === scene.id ? map.tiles ?? [] : []).filter((tile) => (level === "unlit" ? Boolean(tile.unlit) && tile.level !== "above" : tile.level === level && !(level === "below" && tile.unlit)) && (!tile.group || (map.groups ?? []).find((group) => group.name === tile.group)?.shown !== false));
    if (!list.length) return null;
    // Image layers stay put under the Select and Box tools: the click goes to what is drawn on the map.
    const editing = gm && editorOpen && editTab === "images" && !picking;
    const watchers = tokens.filter((token) => (gm ? token.id === selected : token.mine));
    return list.map((shown) => {
      const tile = tileDraft && tileDraft.id === shown.id ? tileDraft : shown;
      const under = level === "above" && watchers.some((token) => token.x >= tile.x && token.x <= tile.x + tile.width && token.y >= tile.y && token.y <= tile.y + tile.height);
      const opacity = tile.alpha * (tile.hidden ? 0.45 : 1) * (under ? 0.25 : 1);
      const picked = editing && selectedTile === tile.id;
      return (
        <div
          key={tile.id}
          className={["map-tile", picked ? "picked" : "", tile.hidden ? "hidden" : "", editing ? "editing" : ""].filter(Boolean).join(" ")}
          data-tile={tile.id}
          data-tile-level={tile.level}
          data-tile-faded={under ? "1" : "0"}
          style={{ left: tile.x, top: tile.y, width: tile.width, height: tile.height, opacity, transform: `rotate(${tile.rotation}deg)`, pointerEvents: editing ? "auto" : "none" }}
          onPointerDown={
            editing
              ? (event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  setSelectedTile(tile.id);
                  const point = worldAt(cssX(event.clientX), cssY(event.clientY));
                  if (!point || tile.locked) return;
                  capture(event.currentTarget, event.pointerId);
                  tileDrag.current = { pointerId: event.pointerId, id: tile.id, mode: "move", start: point, tile: shown };
                }
              : undefined
          }
        >
          {tile.scroll ? (
            // Tile Scroll's moving water or clouds: the picture repeated, drifting one tile's length a cycle.
            <div
              className="map-tile-scroll"
              role="img"
              aria-label={tile.name}
              style={{
                backgroundImage: `url("${tile.url}")`,
                transform: `scale(${tile.flipX ? -1 : 1}, ${tile.flipY ? -1 : 1})`,
                animationDuration: `${Math.max(2, 1 / tile.scroll.speed).toFixed(1)}s`,
                ["--scroll-x" as string]: `${Math.round(Math.cos((tile.scroll.direction * Math.PI) / 180) * tile.width)}px`,
                ["--scroll-y" as string]: `${Math.round(Math.sin((tile.scroll.direction * Math.PI) / 180) * tile.height)}px`,
              }}
            />
          ) : (
            <img
              src={tile.url}
              alt={tile.name}
              draggable={false}
              className={tile.spin ? "map-tile-spin" : undefined}
              style={{
                transform: `scale(${tile.flipX ? -1 : 1}, ${tile.flipY ? -1 : 1})`,
                // Tile Scroll's turning fan or wheel: a whole turn in 360 / its degrees a second.
                ...(tile.spin ? { animationDuration: `${(360 / Math.abs(tile.spin)).toFixed(2)}s`, animationDirection: tile.spin < 0 ? "reverse" : "normal" } : {}),
              }}
            />
          )}
          {picked && !tile.locked ? (
            <span
              className="map-tile-grip"
              title="Drag to resize (Shift keeps its shape)"
              style={{ width: 14 / camera.scale, height: 14 / camera.scale }}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.stopPropagation();
                const point = worldAt(cssX(event.clientX), cssY(event.clientY));
                if (!point) return;
                capture(event.currentTarget, event.pointerId);
                tileDrag.current = { pointerId: event.pointerId, id: tile.id, mode: "resize", start: point, tile: shown };
              }}
            />
          ) : null}
        </div>
      );
    });
  }

  // The GM drags a pin or label to move it; a click without a drag still opens a pin.
  function grabLabel(event: React.PointerEvent, label: { id: string; x: number; y: number }) {
    event.stopPropagation();
    if (!gm || !actions.label || event.button !== 0) return;
    const start = worldAt(cssX(event.clientX), cssY(event.clientY));
    if (!start) return;
    const offset = { x: label.x - start.x, y: label.y - start.y };
    const from = { x: cssX(event.clientX), y: cssY(event.clientY) };
    const view = event.currentTarget.ownerDocument.defaultView ?? window;
    let moved = false;
    const at = (clientX: number, clientY: number) => {
      const point = worldAt(clientX, clientY);
      return point ? { x: Math.round(point.x + offset.x), y: Math.round(point.y + offset.y) } : null;
    };
    const move = (moveEvent: PointerEvent) => {
      if (!moved && Math.hypot(cssX(moveEvent.clientX) - from.x, cssY(moveEvent.clientY) - from.y) < 5) return;
      moved = true;
      const point = at(cssX(moveEvent.clientX), cssY(moveEvent.clientY));
      if (point) setLabelDrag({ id: label.id, ...point });
    };
    const up = (upEvent: PointerEvent) => {
      view.removeEventListener("pointermove", move);
      view.removeEventListener("pointerup", up);
      view.removeEventListener("pointercancel", up);
      if (!moved) return setLabelDrag(null);
      labelDragged.current = true;
      view.setTimeout(() => (labelDragged.current = false), 0);
      const point = at(cssX(upEvent.clientX), cssY(upEvent.clientY));
      if (point) actions.label?.("update", { id: label.id, patch: point });
      // Kept where it was dropped until the table says so.
      view.setTimeout(() => setLabelDrag((current) => (current?.id === label.id ? null : current)), 600);
    };
    view.addEventListener("pointermove", move);
    view.addEventListener("pointerup", up);
    view.addEventListener("pointercancel", up);
  }

  function worldAt(clientX: number, clientY: number): Point | null {
    const element = viewport.current;
    if (!element) return null;
    const rect = cssRect(element);
    const current = cameraRef.current;
    return { x: (clientX - rect.left - current.x) / current.scale, y: (clientY - rect.top - current.y) / current.scale };
  }

  function viewCenter(): Point | null {
    const element = viewport.current;
    if (!element) return null;
    const rect = cssRect(element);
    return worldAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  // The table's diagonal rule (the scene's, else the campaign's): 1, 1.5 or raw.
  const diagonal = map.settings.diagonalRule ?? "1";
  function distanceLabel(from: Point, to: Point): string {
    return `${gridDistance(scene, from, to, diagonalRule(diagonal))} ${units}`;
  }

  // Wall points snap to the grid's corners (hex corners on a hex grid) and to
  // existing wall ends (FG's Grid Snap and Point Snap); Shift draws free.
  function snapPoint(point: Point, snapping: boolean, leaveOut: string[] = []): Point {
    const round = (value: number) => Math.round(value * 10) / 10;
    if (snapping && pointSnap) {
      const reach = 10 / camera.scale;
      let best: Point | null = null;
      let bestDistance = reach;
      for (const wall of map.walls ?? []) {
        if (leaveOut.includes(wall.id)) continue;
        for (const end of [
          { x: wall.x1, y: wall.y1 },
          { x: wall.x2, y: wall.y2 },
        ]) {
          const distance = Math.hypot(end.x - point.x, end.y - point.y);
          if (distance < bestDistance) {
            best = end;
            bestDistance = distance;
          }
        }
      }
      if (best) return best;
    }
    if (snapping && gridSnap) {
      if (kindOfGrid === "square") {
        const origin = gridOrigin(scene);
        const half = size / 2;
        const halfY = sizeY / 2;
        // Corners and the middle of each side (Foundry's half-square snap).
        return { x: round(Math.round((point.x - origin.x) / half) * half + origin.x), y: round(Math.round((point.y - origin.y) / halfY) * halfY + origin.y) };
      }
      if (kindOfGrid === "hexrow" || kindOfGrid === "hexcol") {
        const { q, r } = hexOf(scene, point.x, point.y);
        const corners = hexCorners(scene, q, r);
        let best = { x: point.x, y: point.y };
        let bestDistance = Infinity;
        for (let i = 0; i < 12; i += 2) {
          const distance = Math.hypot(corners[i] - point.x, corners[i + 1] - point.y);
          if (distance < bestDistance) {
            best = { x: round(corners[i]), y: round(corners[i + 1]) };
            bestDistance = distance;
          }
        }
        return best;
      }
    }
    return { x: round(point.x), y: round(point.y) };
  }
  // Where a drag puts the walls: a corner snaps (to other walls' ends, or the
  // grid when it is on); walls moved keep their shape, their first end snapped.
  function movedWalls(drag: { mode: "walls" | "corner"; ids: string[]; start: Point; at: Point; snap?: boolean }) {
    const allowSnap = drag.snap !== false;
    if (drag.mode === "corner") {
      const leaveOut = (map.walls ?? []).filter((wall) => (Math.abs(wall.x1 - drag.start.x) < 0.6 && Math.abs(wall.y1 - drag.start.y) < 0.6) || (Math.abs(wall.x2 - drag.start.x) < 0.6 && Math.abs(wall.y2 - drag.start.y) < 0.6)).map((wall) => wall.id);
      const to = snapPoint(drag.at, allowSnap, leaveOut);
      return { dx: to.x - drag.start.x, dy: to.y - drag.start.y, to };
    }
    const first = (map.walls ?? []).find((wall) => drag.ids.includes(wall.id));
    let dx = drag.at.x - drag.start.x;
    let dy = drag.at.y - drag.start.y;
    if (first && allowSnap) {
      const landed = snapPoint({ x: first.x1 + dx, y: first.y1 + dy }, true, drag.ids);
      dx = landed.x - first.x1;
      dy = landed.y - first.y1;
    }
    return { dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10, to: drag.at };
  }
  // Exact segment-vs-AABB intersection so dragging a marquee box selects every wall inside or crossing the box.
  function wallHitsBox(wall: EditWall, left: number, top: number, right: number, bottom: number): boolean {
    const inside = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;
    if (inside(wall.x1, wall.y1) || inside(wall.x2, wall.y2)) return true;
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    let t0 = 0;
    let t1 = 1;
    for (const [p, q] of [
      [-dx, wall.x1 - left],
      [dx, right - wall.x1],
      [-dy, wall.y1 - top],
      [dy, bottom - wall.y1],
    ]) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }
  // A door drawn as a box or shape is one door (FG's): its sides share a group.
  function doorGroupFor(kind: string): { group?: string } {
    return kind === "door" || kind === "secret" ? { group: `door-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` } : {};
  }
  // A door's sides go together: picking one picks the whole door.
  // --- the Select and Box tools -------------------------------------------------
  const picking = Boolean(gm && editorOpen && (editTool === "pick" || editTool === "marquee"));
  // What is under a point. The open tab's own kind comes first (a trap on the Regions tab even with a
  // pin or a wall inside it; a light on Lights; a wall on Walls; a pin or text on Text); then small
  // things (a light, a pin or text, a wall); then the smallest region or effect area that holds it
  // (so a trap inside a courtyard is picked, not the courtyard).
  function itemAt(point: Point): { kind: PickKind; id: string } | null {
    const reach = 12 / camera.scale;
    const finders: Record<"lights" | "labels" | "walls" | "areas", () => { kind: PickKind; id: string } | null> = {
      lights: () => {
        let best: { kind: PickKind; id: string } | null = null;
        let bestDistance = reach;
        for (const light of map.sceneLights ?? []) {
          const distance = Math.hypot(light.x - point.x, light.y - point.y);
          if (distance < bestDistance) [best, bestDistance] = [{ kind: "lights", id: light.id }, distance];
        }
        return best;
      },
      labels: () => {
        const label = (map.labels ?? []).find((item) => Math.hypot(item.x - point.x, item.y - point.y) < Math.max(size * item.size * 0.6, reach));
        return label ? { kind: "labels", id: label.id } : null;
      },
      walls: () => {
        const wall = wallAt(point);
        return wall ? { kind: "walls", id: wall } : null;
      },
      areas: () => areaAt(point, reach),
    };
    const first = ({ regions: "areas", fx: "areas", lights: "lights", walls: "walls", text: "labels" } as Record<string, keyof typeof finders>)[editTab];
    const order: (keyof typeof finders)[] = [...(first ? [first] : []), ...(["lights", "labels", "walls", "areas"] as const).filter((kind) => kind !== first)];
    for (const kind of order) {
      const found = finders[kind]();
      if (found) return found;
    }
    return null;
  }
  // The smallest region, else the smallest effect area, holding a point (effects first on the FX tab).
  function areaAt(point: Point, reach: number): { kind: PickKind; id: string } | null {
    let region: { id: string; area: number } | null = null;
    for (const item of map.regions ?? []) {
      if (!insidePolygon(point, item.points)) continue;
      const area = polygonArea(item.points);
      if (!region || area < region.area) region = { id: item.id, area };
    }
    let effect: { id: string; area: number } | null = null;
    for (const layer of map.fx ?? []) {
      const polygon = (layer.mask?.polygons ?? []).find((points) => insidePolygon(point, points));
      const area = polygon ? polygonArea(polygon) : (layer.mask?.strokes ?? []).some((stroke) => nearPolyline(point, stroke.points, stroke.width / 2 + reach)) ? Infinity : null;
      if (area !== null && (!effect || area < effect.area)) effect = { id: layer.id, area };
    }
    const regionHit = region ? { kind: "regions" as const, id: region.id } : null;
    const effectHit = effect ? { kind: "fx" as const, id: effect.id } : null;
    return editTab === "fx" ? effectHit ?? regionHit : regionHit ?? effectHit;
  }
  // A box picks every wall it touches, and lights, pins, text and areas wholly inside it.
  function picksInBox(left: number, top: number, right: number, bottom: number): Picks {
    const inside = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;
    const allInside = (points: number[]) => points.length >= 2 && points.every((value, index) => (index % 2 === 0 ? value >= left && value <= right : value >= top && value <= bottom));
    return {
      walls: withDoorSides((map.walls ?? []).filter((wall) => wallHitsBox(wall, left, top, right, bottom)).map((wall) => wall.id)),
      lights: (map.sceneLights ?? []).filter((light) => inside(light.x, light.y)).map((light) => light.id),
      regions: (map.regions ?? []).filter((region) => allInside(region.points)).map((region) => region.id),
      labels: (map.labels ?? []).filter((label) => inside(label.x, label.y)).map((label) => label.id),
      fx: (map.fx ?? [])
        .filter((layer) => (layer.mask?.polygons?.length || layer.mask?.strokes?.length) && (layer.mask.polygons ?? []).every(allInside) && (layer.mask.strokes ?? []).every((stroke) => allInside(stroke.points)))
        .map((layer) => layer.id),
    };
  }
  // The picked things as they are, or where the drag is taking them: orange outlines and rings.
  function pickOverlay() {
    const dx = pickDrag?.moved ? pickDrag.at.x - pickDrag.start.x : 0;
    const dy = pickDrag?.moved ? pickDrag.at.y - pickDrag.start.y : 0;
    const shift = (points: number[]) => points.map((value, index) => (index % 2 === 0 ? value + dx : value + dy)).join(" ");
    const stroke = 3 / camera.scale;
    const ring = 14 / camera.scale;
    const color = "#ff9f1a";
    return (
      <g className="pick-overlay" data-picked={pickCount(picks)}>
        {(map.walls ?? [])
          .filter((wall) => picks.walls.includes(wall.id))
          .map((wall) => (
            <line key={`pw-${wall.id}`} x1={wall.x1 + dx} y1={wall.y1 + dy} x2={wall.x2 + dx} y2={wall.y2 + dy} stroke={color} strokeWidth={6 / camera.scale} strokeLinecap="round" opacity={0.85} data-picked-wall={wall.id} />
          ))}
        {(map.regions ?? [])
          .filter((region) => picks.regions.includes(region.id))
          .map((region) => (
            <polygon key={`pr-${region.id}`} points={shift(region.points)} fill="rgba(255, 159, 26, 0.18)" stroke={color} strokeWidth={stroke} strokeDasharray={`${8 / camera.scale} ${5 / camera.scale}`} data-picked-region={region.id} />
          ))}
        {(map.fx ?? [])
          .filter((layer) => picks.fx.includes(layer.id))
          .map((layer) => (
            <g key={`pf-${layer.id}`} data-picked-fx={layer.id}>
              {(layer.mask?.polygons ?? []).map((points, index) => (
                <polygon key={index} points={shift(points)} fill="rgba(255, 159, 26, 0.12)" stroke={color} strokeWidth={stroke} strokeDasharray={`${4 / camera.scale} ${4 / camera.scale}`} />
              ))}
              {(layer.mask?.strokes ?? []).map((line, index) => (
                <polyline key={`s${index}`} points={shift(line.points)} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={line.width} strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </g>
          ))}
        {(map.sceneLights ?? [])
          .filter((light) => picks.lights.includes(light.id))
          .map((light) => (
            <circle key={`pl-${light.id}`} cx={light.x + dx} cy={light.y + dy} r={ring} fill="none" stroke={color} strokeWidth={stroke} data-picked-light={light.id} />
          ))}
        {(map.labels ?? [])
          .filter((label) => picks.labels.includes(label.id))
          .map((label) => (
            <circle key={`pp-${label.id}`} cx={label.x + dx} cy={label.y + dy} r={ring} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={`${3 / camera.scale} ${3 / camera.scale}`} data-picked-label={label.id} />
          ))}
        {pickBox ? (
          <rect
            x={Math.min(pickBox.start.x, pickBox.at.x)}
            y={Math.min(pickBox.start.y, pickBox.at.y)}
            width={Math.abs(pickBox.at.x - pickBox.start.x)}
            height={Math.abs(pickBox.at.y - pickBox.start.y)}
            fill="rgba(255, 159, 26, 0.08)"
            stroke={color}
            strokeWidth={1.5 / camera.scale}
            strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`}
            data-pick-box
          />
        ) : null}
      </g>
    );
  }
  function withDoorSides(ids: string[]): string[] {
    const walls = map.walls ?? [];
    const groupOf = (wall: EditWall) => wall.group ?? /^(fg-.+)-\d+$/.exec(wall.id)?.[1] ?? null;
    const groups = new Set(walls.filter((wall) => ids.includes(wall.id)).map(groupOf).filter(Boolean));
    return [...new Set([...ids, ...walls.filter((wall) => groups.has(groupOf(wall))).map((wall) => wall.id)])];
  }
  // A wall end near a point (to drag a corner).
  function cornerAt(point: Point): Point | null {
    const reach = 9 / camera.scale;
    let best: Point | null = null;
    let bestDistance = reach;
    for (const wall of map.walls ?? [])
      for (const end of [
        { x: wall.x1, y: wall.y1 },
        { x: wall.x2, y: wall.y2 },
      ]) {
        const distance = Math.hypot(end.x - point.x, end.y - point.y);
        if (distance < bestDistance) {
          best = end;
          bestDistance = distance;
        }
      }
    return best;
  }
  function wallAt(point: Point): string | null {
    let best: string | null = null;
    let bestDistance = 8 / camera.scale;
    for (const wall of map.walls ?? []) {
      const dx = wall.x2 - wall.x1;
      const dy = wall.y2 - wall.y1;
      const length = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((point.x - wall.x1) * dx + (point.y - wall.y1) * dy) / length));
      const distance = Math.hypot(point.x - (wall.x1 + t * dx), point.y - (wall.y1 + t * dy));
      if (distance < bestDistance) {
        best = wall.id;
        bestDistance = distance;
      }
    }
    return best;
  }
  // One more painted area for the chosen effect's mask (the areas add up; the mask turns on).
  function paintFxArea(area: { polygon: number[] } | { stroke: { width: number; points: number[] } }) {
    const layer = (map.fx ?? []).find((item) => item.id === selectedFx);
    if (!layer || !actions.fx) return;
    // A double-click leaves its corner twice: the same corner once.
    const corners: number[] = [];
    if ("polygon" in area) {
      for (let i = 0; i + 1 < area.polygon.length; i += 2) {
        const [x, y] = [area.polygon[i], area.polygon[i + 1]];
        if (corners.length < 2 || corners[corners.length - 2] !== x || corners[corners.length - 1] !== y) corners.push(x, y);
      }
    }
    const polygons = "polygon" in area ? [...layer.mask.polygons, corners] : layer.mask.polygons;
    const strokes = "stroke" in area ? [...(layer.mask.strokes ?? []), area.stroke] : layer.mask.strokes ?? [];
    actions.fx("update", { id: layer.id, patch: { mask: { use: true, polygons, strokes } } });
  }
  function finishShape() {
    if (editTab === "fx" && editTool === "poly" && pending.length >= 6 && selectedFx) {
      paintFxArea({ polygon: pending });
      setPending([]);
      setHover(null);
      return;
    }
    if (editTab === "paint" && editTool === "poly" && pending.length >= 6 && actions.paint) {
      actions.paint({ shape: "poly", points: pending, color: paintStyle.color, width: paintStyle.width, alpha: paintStyle.alpha, ...(paintStyle.fill ? { fill: paintStyle.fill, fillAlpha: paintStyle.fillAlpha } : {}), ...(paintStyle.group ? { group: paintStyle.group } : {}) });
      setPending([]);
      setHover(null);
      return;
    }
    if (editTab === "mask" && editTool === "poly" && pending.length >= 6 && actions.mask) actions.mask(maskMode, { points: pending });
    else if (editTab === "regions" && editTool === "poly" && pending.length >= 6 && actions.region) actions.region("add", { region: buildRegionPayload(pending) });
    else if (editTab === "lights" && editTool === "poly" && pending.length >= 6 && actions.region) actions.region("add", { region: interiorRegionPayload(pending) });
    else if (editTab === "walls" && editTool === "poly" && pending.length >= 6 && actions.wall) actions.wall("add", { wall: { points: pending, closed: true, kind: wallKind, ...doorGroupFor(wallKind) } });
    setPending([]);
    setHover(null);
  }
  // Esc ends a chain, Enter closes a shape, Delete removes the selection, Ctrl+Z undoes.
  // The handler is this render's (through a ref), so Enter uses the mask mode,
  // paint style and effect chosen now, not those when the editor opened.
  const editorKey = useRef<(event: KeyboardEvent) => void>(() => undefined);
  editorKey.current = (event: KeyboardEvent) => {
    if ((event.target as HTMLElement)?.closest?.("input, textarea, select")) return;
    if (event.key === "Escape") {
      setPending([]);
      setHover(null);
    } else if (event.key === "Enter") finishShape();
    else if ((event.key === "Delete" || event.key === "Backspace") && editTab === "text" && selectedLabel && actions.label) {
      actions.label("remove", { id: selectedLabel });
      setSelectedLabel(null);
    } else if ((event.key === "Delete" || event.key === "Backspace") && selectedWalls.length && actions.wall) {
      actions.wall("remove", { ids: selectedWalls });
      setSelectedWalls([]);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && actions.mapUndo) {
      event.preventDefault();
      actions.mapUndo();
    }
  };
  useEffect(() => {
    if (!gm || !editorOpen) return;
    const onKey = (event: KeyboardEvent) => editorKey.current(event);
    const view = viewport.current?.ownerDocument.defaultView ?? window;
    view.addEventListener("keydown", onKey);
    return () => view.removeEventListener("keydown", onKey);
  }, [gm, editorOpen]);
  useEffect(() => {
    setPending([]);
    setHover(null);
  }, [editTool, editorOpen]);
  // Another scene: nothing half-made or chosen on the last one carries over
  // (a wall chain's points, chosen walls, tokens, lights, text, effects, images).
  useEffect(() => {
    setPending([]);
    setHover(null);
    setWallDrag(null);
    setWallBox(null);
    setPicks(NO_PICKS);
    setPickDrag(null);
    setPickBox(null);
    setSelectedWalls([]);
    setSelectedLight(null);
    setSelectedLabel(null);
    setSelectedFx(null);
    setSelectedTile(null);
    setTileDraft(null);
    tileDrag.current = null;
    paintStroke.current = null;
    boxDrag.current = null;
    setStroke(null);
    setDrag(null);
    setMeasure(null);
    setPicked([]);
    setBox(null);
    setGridDrag(null);
  }, [scene.id]);

  // The ruler measured now (square centres), shown to everyone on the map as it moves.
  // A right-click that has not left its square (a menu opened) is no ruler, here or for the table.
  const measureRaw = measure ? rulerPoints(scene, measure.start, measure.waypoints, measure.at) : null;
  const measurePoints = measureRaw && (measureRaw.length > 4 || measureRaw[0] !== measureRaw[2] || measureRaw[1] !== measureRaw[3]) ? measureRaw : null;
  useRulerBroadcast(map.sceneId === scene.id && !map.prep ? measurePoints : null, actions.ruler);
  useRulerKeys(viewport, measure ? { add: () => setMeasure((current) => (current ? { ...current, waypoints: [...current.waypoints, current.at].slice(0, 30) } : current)), undo: () => setMeasure((current) => (current ? { ...current, waypoints: current.waypoints.slice(0, -1) } : current)) } : null);
  const placeable = records.filter((record) => record.type === "character" && (gm || record.owner === me));
  const dragging = drag ? tokens.find((token) => token.id === drag.id) : null;
  const dragTo = drag ? { x: drag.start.x + drag.at.x - drag.grab.x, y: drag.start.y + drag.at.y - drag.grab.y } : null;
  // The token under a point: the top-most one (the last drawn), as a click finds it.
  const tokenAt = (at: Point | null) => {
    if (!at) return null;
    for (let index = tokens.length - 1; index >= 0; index -= 1) {
      const token = tokens[index];
      const box = tokenBox(token, tokenUnit);
      if (Math.abs(at.x - token.x) <= box.w / 2 && Math.abs(at.y - token.y) <= box.h / 2) return token;
    }
    return null;
  };
  // The agent's right-click (kraken_token_hud): a token's ring opened (by id or name), its full menu, or closed.
  const hudLive = useRef({ tokens, camera, gm });
  hudLive.current = { tokens, camera, gm };
  useEffect(
    () =>
      agentCommands.register("token-hud", (command) => {
        if (command.kind !== "token-hud") return null;
        if (command.close) {
          setMenu(null);
          return { open: null };
        }
        const { tokens: all, camera: view, gm: isGm } = hudLive.current;
        const wanted = String(command.token ?? "").toLowerCase();
        const token = all.find((item) => item.id === command.token) ?? all.find((item) => item.name.toLowerCase() === wanted);
        if (!token) throw new Error(`No token "${command.token}" on the map shown.`);
        if (!isGm && !token.mine) throw new Error(`${token.name} is not yours.`);
        setSelected(token.id);
        setMenu({ id: token.id, left: token.x * view.scale + view.x, top: token.y * view.scale + view.y, full: Boolean(command.full) });
        return { open: token.id, name: token.name, full: Boolean(command.full) };
      }),
    [],
  );
  // The GM hears the placed sounds as a player would, from the selected token or else the middle of the view (no
  // walls muffle them: the GM hears the whole table). Players' are worked out by the host.
  const gmListener = (() => {
    if (!gm) return null;
    const chosen = tokens.find((item) => item.id === selected);
    if (chosen) return { x: chosen.x, y: chosen.y };
    const box = cssRect(viewport.current);
    return box ? { x: (box.width / 2 - camera.x) / camera.scale, y: (box.height / 2 - camera.y) / camera.scale } : null;
  })();
  const gmHeardKey = gmListener ? `${Math.round(gmListener.x / 10)},${Math.round(gmListener.y / 10)}` : "";
  useEffect(() => {
    // The vision preview is a player's view (no mapSounds): the host says what it hears then.
    if (!gm || !gmListener || !Array.isArray(map.mapSounds)) return;
    const perFoot = size / (scene.grid.distance > 0 ? scene.grid.distance : 5);
    const heard = (map.mapSounds ?? [])
      .filter((item) => item.on)
      .map((item) => {
        const reach = item.radius * perFoot;
        const distance = Math.hypot(gmListener.x - item.x, gmListener.y - item.y);
        return { id: item.id, sound: item.sound, gain: reach > 0 && distance < reach ? Math.round(item.volume * (1 - distance / reach) * 100) / 100 : 0 };
      })
      .filter((item) => item.gain > 0.01);
    sound.setPlaced(heard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gm, gmHeardKey, map.mapSounds, size, scene.grid.distance]);
  useEffect(() => (gm ? () => sound.setPlaced([]) : undefined), [gm]);
  // The tokens an action on this one also reaches: every picked token when it is one of them, else it alone.
  const groupOf = (token: MapToken) => (picked.length > 1 && picked.includes(token.id) ? tokens.filter((item) => picked.includes(item.id)) : [token]);
  // A token's combat tracker entry: the one tied to that very token, else (a
  // token placed before the fight) the first for its record.
  const entryFor = (hit: MapToken | null) => {
    if (!hit) return null;
    const entries = actions.combat?.entries ?? [];
    return entries.find((item) => item.tokenId === hit.id) ?? (hit.recordId ? entries.find((item) => item.recordId === hit.recordId) : undefined) ?? null;
  };
  const ghost = drag && dragTo && drag.moved ? (drag.snap ? snapCenter(scene, dragTo.x, dragTo.y, dragging ?? drag.squares) : dragTo) : null;
  // A token's drag: Space drops a waypoint where the token would land, Backspace takes the last one off.
  useRulerKeys(
    viewport,
    drag?.moved && !drag.group?.length
      ? {
          add: () =>
            setDrag((current) => {
              if (!current) return current;
              const to = { x: current.start.x + current.at.x - current.grab.x, y: current.start.y + current.at.y - current.grab.y };
              const point = current.snap ? snapCenter(scene, to.x, to.y, dragging ?? current.squares) : to;
              return { ...current, waypoints: [...(current.waypoints ?? []), point].slice(0, 30) };
            }),
          undo: () => setDrag((current) => (current ? { ...current, waypoints: (current.waypoints ?? []).slice(0, -1) } : current)),
        }
      : null,
  );
  // The walk the drop would take (no waypoints, snapped, one token): asked of the host as the square under the pointer
  // changes, so the drag shows the way round the walls that the move will take.
  const [route, setRoute] = useState<{ key: string; points: Point[] } | null>(null);
  const routeKey = drag && ghost && drag.snap && !drag.group?.length && !(drag.waypoints ?? []).length && drag.squares <= 1 ? `${drag.id}|${Math.round(ghost.x)}|${Math.round(ghost.y)}` : "";
  useEffect(() => {
    if (!routeKey || !drag || !ghost || !actions.tokenRoute) return;
    let live = true;
    actions
      .tokenRoute(drag.id, ghost.x, ghost.y)
      .then((answer) => live && setRoute({ key: routeKey, points: answer.points }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The dragged token's path: where it starts, its waypoints (or the walk round the walls), where it lands.
  const routed = route && route.key === routeKey && route.points.length > 2 ? route.points : null;
  const dragPath = drag && ghost ? (routed ?? [drag.start, ...(drag.waypoints ?? []), ghost]).flatMap((point) => [point.x, point.y]) : [];
  // Who targets with Ctrl+click or the target toolbar:
  // - For the GM during active combat: ALWAYS the creature whose turn it currently is (undefined -> host uses combat.active),
  //   so having another token (like a PC) selected on the map never makes that PC accidentally target itself!
  // - Outside active combat (or for a player): the selected token's creature if this seat controls it and it is not the clicked target.
  const targeterId = (clickedTokenId?: string) => {
    const activeToken = tokens.find((item) => item.active);
    if (gm && activeToken) return undefined;
    const token = selected ? tokens.find((item) => item.id === selected) : null;
    if (!token || !(gm || token.mine)) return undefined;
    if (clickedTokenId && token.id === clickedTokenId) return undefined;
    return entryFor(token)?.id;
  };
  // The grid in the terms the area module uses (feet a square, pixels a square, its corner).
  const gridInfo = { gridPx: size, gridPxY: sizeY, originX: gridOrigin(scene).x, originY: gridOrigin(scene).y, feetPerSquare: Number(scene.grid.distance) > 0 ? Number(scene.grid.distance) : 5, gridless: gridKind(scene) === "none" };
  // A spell's template asked for: shown at once beside its caster (then it follows the mouse), and
  // put away after a minute and a half if it is never placed, so a later click does not cast it.
  useEffect(() => {
    if (!templateAsk) return;
    const caster = tokens.find((token) => token.id === templateAsk.casterTokenId);
    if (caster) setAim({ x: caster.x + size * 3, y: caster.y });
    const timer = window.setTimeout(() => {
      onTemplateDoneRef.current();
      setAim(null);
    }, 90000);
    return () => window.clearTimeout(timer);
    // Once per request: the caster's place when it came.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateAsk]);
  // A spell's template where it is aimed now (the caster's token for cones, lines and emanations).
  const askedShape = (() => {
    if (!templateAsk || !aim) return null;
    const caster = tokens.find((token) => token.id === templateAsk.casterTokenId) ?? null;
    return { ...placeArea(templateAsk.area, caster, aim.x, aim.y, gridInfo), color: templateAsk.color, label: templateAsk.name } as Omit<MapTemplate, "id" | "by" | "width"> & { width?: number };
  })();
  // A template dragged out by hand: a circle's radius, a cone's or line's length, a square's side, to 5-foot steps.
  const draggedShape = (() => {
    if (!tplDrag) return null;
    const feet = (px: number) => Math.max(gridInfo.feetPerSquare, Math.round(px / size) * gridInfo.feetPerSquare);
    const dx = tplDrag.at.x - tplDrag.start.x;
    const dy = tplDrag.at.y - tplDrag.start.y;
    const reach = tplShape === "square" ? Math.max(Math.abs(dx), Math.abs(dy)) * 2 : Math.hypot(dx, dy);
    return { shape: tplShape, x: Math.round(tplDrag.start.x), y: Math.round(tplDrag.start.y), size: feet(reach), width: 5, angle: Math.round((Math.atan2(dy, dx) * 180) / Math.PI), color: myColor, label: "" };
  })();
  // A ruler from one token to another: how much higher the second stands.
  const riseOf = (points: number[]) => {
    const from = tokenAt({ x: points[0], y: points[1] });
    const to = tokenAt({ x: points[points.length - 2], y: points[points.length - 1] });
    return from && to && from !== to ? (to.elevation ?? 0) - (from.elevation ?? 0) : 0;
  };

  // What a press on the map does now, shown by the pointer: the hand pans; a
  // crosshair draws, pings, aims an area or draws walls; the arrow picks.
  const editing = gm && editorOpen && editTool;
  const pointerMode = editing ? (editTool === "select" ? "select" : "place") : tool === "pan" ? "pan" : tool === "erase" ? "erase" : "place";
  return (
    <div
      className={panning ? "viewport dragging" : "viewport"}
      data-ctrl={ctrlHeld ? "1" : undefined}
      ref={viewport}
      tabIndex={-1}
      data-pointer={pointerMode}
      data-scene={scene.name}
      data-gm={gm ? "true" : "false"}
      data-sight={map.sight ? "on" : "off"}
      onContextMenu={(event) => event.preventDefault()}
      // Touch (a tablet player, docs/feature-parity.md S10): one finger pans or drags a token as the mouse does;
      // a second finger turns it into a pinch that zooms about the fingers' midpoint. Seen before any token's own
      // handler, so a finger on a token still joins the pinch.
      onPointerDownCapture={(event) => {
        if (event.pointerType !== "touch") return;
        touches.current.set(event.pointerId, { x: cssX(event.clientX), y: cssY(event.clientY) });
        if (touches.current.size !== 2) return;
        const element = viewport.current;
        if (!element) return;
        const rect = cssRect(element);
        const [a, b] = [...touches.current.values()];
        pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top }, camera: cameraRef.current };
        // The first finger's pan or token drag gives way to the pinch.
        pan.current = null;
        setPanning(false);
        setDrag(null);
        setMeasure(null);
        capture(event.currentTarget, event.pointerId);
        event.stopPropagation();
      }}
      onPointerMoveCapture={(event) => {
        if (event.pointerType !== "touch" || !touches.current.has(event.pointerId)) return;
        touches.current.set(event.pointerId, { x: cssX(event.clientX), y: cssY(event.clientY) });
        const start = pinch.current;
        const element = viewport.current;
        if (!start || touches.current.size < 2 || !element) return;
        event.stopPropagation();
        const rect = cssRect(element);
        const [a, b] = [...touches.current.values()];
        const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
        const scale = clampScale(start.camera.scale * (Math.hypot(a.x - b.x, a.y - b.y) / start.distance));
        // The map point under the fingers when the pinch began stays under them as they move apart and drag.
        const worldX = (start.mid.x - start.camera.x) / start.camera.scale;
        const worldY = (start.mid.y - start.camera.y) / start.camera.scale;
        setCamera({ scale, x: mid.x - worldX * scale, y: mid.y - worldY * scale });
      }}
      onPointerUpCapture={(event) => {
        if (event.pointerType !== "touch") return;
        touches.current.delete(event.pointerId);
        if (touches.current.size < 2) pinch.current = null;
      }}
      onPointerCancelCapture={(event) => {
        // A drag the system took away (a touch turned into a scroll, the window lost): cancel active pointer gestures cleanly.
        const pid = event.pointerId;
        if (drag && drag.pointerId === pid) setDrag(null);
        if (pan.current?.id === pid) {
          pan.current = null;
          setPanning(false);
        }
        if (measure?.pointerId === pid) setMeasure(null);
        if (stroke?.pointerId === pid) setStroke(null);
        if (box?.pointerId === pid) setBox(null);
        if (tplDrag?.pointerId === pid) setTplDrag(null);
        if (tplMove?.pointerId === pid) setTplMove(null);
        if (wallDrag?.pointerId === pid) setWallDrag(null);
        if (wallBox?.pointerId === pid) setWallBox(null);
        if (pickDrag?.pointerId === pid) setPickDrag(null);
        if (pickBox?.pointerId === pid) setPickBox(null);
        if (gridDrag?.pointerId === pid) setGridDrag(null);
        if (resizing?.pointerId === pid) setResizing(null);
        if (boxDrag.current?.pointerId === pid) boxDrag.current = null;
        if (tileDrag.current?.pointerId === pid) {
          tileDrag.current = null;
          setTileDraft(null);
        }
        if (paintStroke.current?.pointerId === pid) paintStroke.current = null;
        if (event.pointerType !== "touch") return;
        touches.current.delete(pid);
        if (touches.current.size < 2) pinch.current = null;
      }}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest(".map-controls, .map-corner, .map-nav, .legend, .token-tray, .token-menu, .token-hud, .scene-settings, .map-editor, .vision-preview-bar")) return;
        // A left click while measuring (only while right button is actually held) drops a waypoint there.
        if (measure && event.button === 0) {
          if ((event.buttons & 2) === 2) {
            // From the ruler as it is now, not as this render saw it (two presses can come before a redraw).
            setMeasure((current) => (current ? { ...current, waypoints: [...current.waypoints, current.at].slice(0, 30) } : current));
            return;
          }
          setMeasure(null);
        }
        setMenu(null);
        setLightMenu(null);
        setDoorMenu(null);
        // Middle-mouse drag pans the map from any tool (standard VTT / FG pan).
        if (event.button === 1) {
          event.preventDefault();
          panCleanup.current?.();
          const view = event.currentTarget.ownerDocument.defaultView ?? window;
          const startPan = { id: event.pointerId, x: cssX(event.clientX), y: cssY(event.clientY) };
          pan.current = startPan;
          setPanning(true);
          const onMove = (moveEv: PointerEvent) => {
            if (!pan.current || pan.current.id !== moveEv.pointerId) return;
            const dx = cssX(moveEv.clientX) - pan.current.x;
            const dy = cssY(moveEv.clientY) - pan.current.y;
            pan.current.x = cssX(moveEv.clientX);
            pan.current.y = cssY(moveEv.clientY);
            setCamera((cam) => ({ ...cam, x: cam.x + dx, y: cam.y + dy }));
          };
          const cleanup = () => {
            view.removeEventListener("pointermove", onMove);
            view.removeEventListener("pointerup", onEnd);
            view.removeEventListener("pointercancel", onEnd);
            if (panCleanup.current === cleanup) panCleanup.current = null;
          };
          const onEnd = (endEv: PointerEvent) => {
            if (pan.current && pan.current.id !== endEv.pointerId) return;
            pan.current = null;
            setPanning(false);
            cleanup();
          };
          panCleanup.current = cleanup;
          view.addEventListener("pointermove", onMove);
          view.addEventListener("pointerup", onEnd);
          view.addEventListener("pointercancel", onEnd);
          return;
        }
        if (event.button === 2) {
          // A spell's template being placed: a right-click puts it away (as Escape does).
          if (templateAsk) {
            onTemplateDone();
            setAim(null);
            return;
          }
          // The GM's right-click on a death marker takes it away.
          const marker = gm ? (event.target as Element).closest?.("[data-death-marker]") : null;
          if (marker) {
            actions.removeDeathMarker?.(marker.getAttribute("data-death-marker") ?? "");
            return;
          }
          // A right-click on a template takes it away (its placer's, or any for the GM).
          const held = (event.target as Element).closest?.("[data-template]");
          if (held) {
            actions.template?.("remove", { id: held.getAttribute("data-template") ?? "" });
            return;
          }
          // Right-drag measures, as FG's pointer does.
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          capture(event.currentTarget, event.pointerId);
          setMeasure({ pointerId: event.pointerId, start: point, at: point, waypoints: [] });
          return;
        }
        if (event.button !== 0) return;
        if (templateAsk) {
          // The spell's template goes where it is aimed: the host targets everyone inside and casts.
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) actions.ct("cast", { ...(templateAsk.recordId ? { recordId: templateAsk.recordId } : { id: templateAsk.id }), power: templateAsk.power, ...(templateAsk.slot ? { slot: templateAsk.slot } : {}), template: { x: Math.round(point.x), y: Math.round(point.y) } });
          onTemplateDone();
          setAim(null);
          return;
        }
        if (tool === "template") {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          capture(event.currentTarget, event.pointerId);
          setTplDrag({ pointerId: event.pointerId, start: point, at: point });
          return;
        }
        if (tool === "target") {
          // Target mode (FG's): a drag draws a box; every creature inside becomes a target
          // of the selected creature (else your own, the GM's: whose turn it is). Shift adds.
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          capture(event.currentTarget, event.pointerId);
          setBox({ pointerId: event.pointerId, start: point, at: point, target: true });
          return;
        }
        setSelected(null);
        if (event.shiftKey && tool === "pan" && !(gm && editorOpen && editTool)) {
          // Shift+drag on the map: a box that picks the tokens in it (yours; the GM's: any).
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          capture(event.currentTarget, event.pointerId);
          setBox({ pointerId: event.pointerId, start: point, at: point });
          return;
        }
        setPicked([]);
        if (picking) {
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!raw) return;
          const hit = itemAt(raw);
          const has = hit ? picks[hit.kind].includes(hit.id) : false;
          if (hit && event.shiftKey) {
            // Shift+click adds it, or takes it out.
            setPicks((current) => togglePick(current, hit.kind, hit.kind === "walls" ? withDoorSides([hit.id]) : [hit.id], has));
            return;
          }
          if (hit && (has || editTool === "pick")) {
            // A click picks it (a door's sides together); pressing on something picked drags all that is picked.
            if (!has) setPicks(togglePick(NO_PICKS, hit.kind, hit.kind === "walls" ? withDoorSides([hit.id]) : [hit.id], false));
            capture(event.currentTarget, event.pointerId);
            setPickDrag({ pointerId: event.pointerId, start: raw, at: raw, moved: false });
            return;
          }
          if (editTool === "marquee") {
            capture(event.currentTarget, event.pointerId);
            setPickBox({ pointerId: event.pointerId, start: raw, at: raw, add: event.shiftKey });
            return;
          }
          setPicks(NO_PICKS);
          return;
        }
        if (gm && editorOpen && editTool === "grid" && editTab === "grid") {
          // Draw the grid: from one corner of a square in the picture to the opposite corner.
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          capture(event.currentTarget, event.pointerId);
          setGridDrag({ pointerId: event.pointerId, start: point, at: point });
          return;
        }
        if (gm && editorOpen && editTool && editTab === "fx" && actions.fx && selectedFx) {
          // The FX layer's mask: the GM paints its areas, as many as wanted:
          // a rectangle (two clicks), a shape (its corners, double-click to
          // close) or the brush (drag along a river, round a pond).
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!raw) return;
          const point = { x: Math.round(raw.x), y: Math.round(raw.y) };
          if (editTool === "free") {
            capture(event.currentTarget, event.pointerId);
            paintStroke.current = { pointerId: event.pointerId, points: [point.x, point.y], fx: selectedFx };
            setStroke({ pointerId: -1, points: [point.x, point.y] });
          } else if (editTool === "rect") {
            if (pending.length >= 2) {
              const [x1, y1] = pending;
              paintFxArea({ polygon: [x1, y1, point.x, y1, point.x, point.y, x1, point.y] });
              setPending([]);
            } else setPending([point.x, point.y]);
          } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
          return;
        }
        if (gm && editorOpen && editTool && editTab === "paint" && actions.paint) {
          // The GM's paint: freehand by dragging; lines, rectangles, ellipses by two clicks; shapes by corners.
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!raw) return;
          const point = { x: Math.round(raw.x), y: Math.round(raw.y) };
          const style = { color: paintStyle.color, width: paintStyle.width, alpha: paintStyle.alpha, ...(paintStyle.fill ? { fill: paintStyle.fill, fillAlpha: paintStyle.fillAlpha } : {}), ...(paintStyle.group ? { group: paintStyle.group } : {}) };
          if (editTool === "free") {
            capture(event.currentTarget, event.pointerId);
            paintStroke.current = { pointerId: event.pointerId, points: [point.x, point.y] };
            setStroke({ pointerId: -1, points: [point.x, point.y] });
          } else if (editTool === "line" || editTool === "rect" || editTool === "ellipse") {
            if (pending.length >= 2) {
              actions.paint({ ...style, shape: editTool, points: [pending[0], pending[1], point.x, point.y] });
              setPending([]);
            } else setPending([point.x, point.y]);
          } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
          return;
        }
        if (gm && editorOpen && editTool && editTab === "text" && actions.label) {
          // Text: place it, drop the next number, or select a label.
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!raw) return;
          if (editTool === "select") {
            const near = (map.labels ?? []).find((label) => Math.hypot(label.x - raw.x, label.y - raw.y) < Math.max(size * label.size * 0.6, 12 / camera.scale));
            setSelectedLabel(near?.id ?? null);
          } else if (editTool === "number") actions.label("add", { label: { ...labelStyle, text: "#", x: Math.round(raw.x), y: Math.round(raw.y), numbering: true, group: labelStyle.group || "Numbers" } });
          else if (editTool === "text") {
            if (!labelStyle.text.trim()) setHint("Type the text in the Text tab first.");
            else actions.label("add", { label: { ...labelStyle, x: Math.round(raw.x), y: Math.round(raw.y) } });
          }
          return;
        }
        if (gm && editorOpen && editTool && editTab === "mask" && actions.mask) {
          // The mask: a rectangle, a shape or whole squares, revealed or hidden again.
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!raw) return;
          const point = snapPoint(raw, !event.shiftKey);
          if (editTool === "free") {
            // The brush: drag to reveal (or hide) along the stroke.
            capture(event.currentTarget, event.pointerId);
            paintStroke.current = { pointerId: event.pointerId, points: [Math.round(raw.x), Math.round(raw.y)], mask: true };
            setStroke({ pointerId: -1, points: [Math.round(raw.x), Math.round(raw.y)] });
            return;
          }
          if (editTool === "cell") {
            const corner = gridOrigin(scene);
            const col = Math.floor((raw.x - corner.x) / size);
            const row = Math.floor((raw.y - corner.y) / sizeY);
            const x = corner.x + col * size;
            const y = corner.y + row * sizeY;
            actions.mask(maskMode, { points: [x, y, x + size, y, x + size, y + sizeY, x, y + sizeY] });
          } else if (editTool === "rect") {
            if (pending.length >= 2) {
              const [x1, y1] = pending;
              actions.mask(maskMode, { points: [x1, y1, point.x, y1, point.x, point.y, x1, point.y] });
              setPending([]);
            } else setPending([point.x, point.y]);
          } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
          return;
        }
        if (gm && editorOpen && editTool && (editTab === "regions" || (editTab === "lights" && (editTool === "rect" || editTool === "poly"))) && actions.region) {
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!raw) return;
          const point = snapPoint(raw, !event.shiftKey);
          const payload = (pts: number[]) => (editTab === "lights" ? interiorRegionPayload(pts) : buildRegionPayload(pts));
          if (editTool === "rect") {
            if (pending.length >= 2) {
              const [x1, y1] = pending;
              actions.region("add", { region: payload([x1, y1, point.x, y1, point.x, point.y, x1, point.y]) });
              setPending([]);
            } else setPending([point.x, point.y]);
          } else if (editTool === "poly") setPending((current) => [...current, point.x, point.y]);
          return;
        }
        if (gm && editorOpen && editTool && actions.wall && (editTab === "walls" || (editTab === "lights" && editTool === "light"))) {
          const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!raw) return;
          const point = snapPoint(raw, !event.shiftKey);
          if (editTool === "select") {
            const id = wallAt(raw);
            // When multiple distinct walls/groups are selected (e.g. Select All or marquee box), clicking any
            // selected wall drags the entire selection together instead of tearing one vertex loose.
            // A single wall or single grouped door box still lets corner handles resize individual corners.
            const selectedGroups = new Set(
              (map.walls ?? [])
                .filter((wall) => selectedWalls.includes(wall.id))
                .map((wall) => wall.group ?? /^(fg-.+)-\d+$/.exec(wall.id)?.[1] ?? wall.id),
            );
            if (id && selectedGroups.size > 1 && selectedWalls.includes(id) && !event.shiftKey) {
              capture(event.currentTarget, event.pointerId);
              setWallDrag({ pointerId: event.pointerId, mode: "walls", ids: selectedWalls, start: raw, at: raw, moved: false, snap: !event.shiftKey });
              return;
            }
            // A corner (a wall end) dragged moves every wall end there; a wall dragged moves the picked walls.
            const corner = event.shiftKey ? null : cornerAt(raw);
            if (corner) {
              capture(event.currentTarget, event.pointerId);
              setWallDrag({ pointerId: event.pointerId, mode: "corner", ids: [], start: corner, at: corner, moved: false, snap: true });
              return;
            }
            if (id) {
              const next = event.shiftKey
                ? selectedWalls.includes(id)
                  ? selectedWalls.filter((item) => item !== id)
                  : withDoorSides([...selectedWalls, id])
                : selectedWalls.includes(id)
                  ? selectedWalls
                  : withDoorSides([id]);
              setSelectedWalls(next);
              if (!event.shiftKey && next.includes(id)) {
                capture(event.currentTarget, event.pointerId);
                setWallDrag({ pointerId: event.pointerId, mode: "walls", ids: next, start: raw, at: raw, moved: false, snap: true });
              }
            } else {
              // Dragging on empty space in Select mode draws a marquee selection box to pick multiple walls at once.
              capture(event.currentTarget, event.pointerId);
              setWallBox({ pointerId: event.pointerId, start: raw, at: raw, add: event.shiftKey });
            }
          } else if (editTool === "light") {
            actions.placeLight({ x: Math.round(raw.x), y: Math.round(raw.y), preset: lightPreset, ...(lightStartOff ? { on: false } : {}) });
          } else if (editTool === "line") {
            // Point to point: each click adds a wall from the last point (FG's line, Foundry's chain).
            if (pending.length >= 2) actions.wall("add", { wall: { points: [pending[0], pending[1], point.x, point.y], kind: wallKind } });
            setPending([point.x, point.y]);
          } else if (editTool === "rect") {
            // Drag the box (press, drag, let go) or click its two corners.
            if (pending.length >= 2) {
              const [x1, y1] = pending;
              actions.wall("add", { wall: { points: [x1, y1, point.x, y1, point.x, point.y, x1, point.y], closed: true, kind: wallKind, ...doorGroupFor(wallKind) } });
              setPending([]);
            } else {
              setPending([point.x, point.y]);
              capture(event.currentTarget, event.pointerId);
              boxDrag.current = { pointerId: event.pointerId, x: cssX(event.clientX), y: cssY(event.clientY) };
            }
          } else if (editTool === "poly") {
            setPending((current) => [...current, point.x, point.y]);
          }
          return;
        }
        if (tool !== "pan") {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          if (tool === "ping") {
            actions.ping(point.x, point.y);
            // Shift+ping: the players' maps are pulled there too.
            if (event.shiftKey) pullHere(point);
          }
          else if (tool === "erase") {
            const id = lineAt(point);
            if (id) actions.eraseDrawing(id);
          } else {
            capture(event.currentTarget, event.pointerId);
            const handle = (event.target as Element).closest?.("[data-handle]");
            const held = handle ? (map.drawings ?? []).find((line) => line.id === handle.getAttribute("data-handle-of")) : null;
            if (held) setResizing({ pointerId: event.pointerId, id: held.id, index: handle?.getAttribute("data-handle") === "1" ? 1 : 0, points: held.points.slice(0, 4) });
            else setStroke({ pointerId: event.pointerId, points: [Math.round(point.x), Math.round(point.y)], shape: drawShape });
          }
          return;
        }
        event.preventDefault();
        panCleanup.current?.();
        capture(event.currentTarget, event.pointerId);
        const panView = event.currentTarget.ownerDocument.defaultView ?? window;
        pan.current = { id: event.pointerId, x: cssX(event.clientX), y: cssY(event.clientY) };
        setPanning(true);
        // Track pan movement on the window (main or popped-out) so dragging never stalls in popout portals or outside the element.
        const onPanMove = (moveEv: PointerEvent) => {
          const cur = pan.current;
          if (!cur || cur.id !== moveEv.pointerId) return;
          const dx = cssX(moveEv.clientX) - cur.x;
          const dy = cssY(moveEv.clientY) - cur.y;
          cur.x = cssX(moveEv.clientX);
          cur.y = cssY(moveEv.clientY);
          setCamera((cam) => ({ ...cam, x: cam.x + dx, y: cam.y + dy }));
        };
        const cleanupPan = () => {
          panView.removeEventListener("pointermove", onPanMove);
          panView.removeEventListener("pointerup", onPanEnd);
          panView.removeEventListener("pointercancel", onPanEnd);
          if (panCleanup.current === cleanupPan) panCleanup.current = null;
        };
        const onPanEnd = (endEv: PointerEvent) => {
          if (pan.current && pan.current.id !== endEv.pointerId) return;
          pan.current = null;
          setPanning(false);
          cleanupPan();
        };
        panCleanup.current = cleanupPan;
        panView.addEventListener("pointermove", onPanMove);
        panView.addEventListener("pointerup", onPanEnd);
        panView.addEventListener("pointercancel", onPanEnd);
      }}
      onPointerMove={(event) => {
        if (templateAsk) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setAim(point);
        }
        if (tplMove && tplMove.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) {
            if (tplMove.rotate) {
              const angle = (Math.atan2(point.y - tplMove.origY, point.x - tplMove.origX) * 180) / Math.PI;
              setTplMove({ ...tplMove, angle: Math.round(angle) });
            } else {
              setTplMove({ ...tplMove, x: Math.round(tplMove.origX + (point.x - tplMove.start.x)), y: Math.round(tplMove.origY + (point.y - tplMove.start.y)) });
            }
          }
          return;
        }
        if (tplDrag && tplDrag.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setTplDrag({ ...tplDrag, at: point });
          return;
        }
        if (box && box.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setBox({ ...box, at: point });
          return;
        }
        if (gridDrag && gridDrag.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setGridDrag({ ...gridDrag, at: point });
          return;
        }
        if (tileDrag.current && tileDrag.current.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          const { start, tile, mode } = tileDrag.current;
          const dx = point.x - start.x;
          const dy = point.y - start.y;
          if (mode === "move") {
            // Snaps its corner to the grid unless Shift is held.
            let x = tile.x + dx;
            let y = tile.y + dy;
            if (!event.shiftKey && gridSnap && size > 0) {
              const corner = gridOrigin(scene);
              x = corner.x + Math.round((x - corner.x) / (size / 2)) * (size / 2);
              y = corner.y + Math.round((y - corner.y) / (sizeY / 2)) * (sizeY / 2);
            }
            setTileDraft({ ...tile, x: Math.round(x), y: Math.round(y) });
          } else {
            // The corner handle: Shift keeps the picture's shape.
            let width = Math.max(8, tile.width + dx);
            let height = Math.max(8, tile.height + dy);
            if (event.shiftKey) height = (width * tile.height) / tile.width;
            if (!event.shiftKey && gridSnap && size > 0) {
              width = Math.max(size / 2, Math.round(width / (size / 2)) * (size / 2));
              height = Math.max(sizeY / 2, Math.round(height / (sizeY / 2)) * (sizeY / 2));
            }
            setTileDraft({ ...tile, width: Math.round(width), height: Math.round(height) });
          }
          return;
        }
        if (paintStroke.current && paintStroke.current.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          const current = paintStroke.current;
          const [lastX, lastY] = current.points.slice(-2);
          if (point && Math.hypot(point.x - lastX, point.y - lastY) > 3 / camera.scale && current.points.length < 3990) {
            current.points.push(Math.round(point.x), Math.round(point.y));
            setStroke({ pointerId: -1, points: [...current.points] });
          }
          return;
        }
        if (wallBox && wallBox.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setWallBox((cur) => (cur ? { ...cur, at: point } : null));
          return;
        }
        if (pickBox && pickBox.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setPickBox((cur) => (cur ? { ...cur, at: point } : null));
          return;
        }
        if (pickDrag && pickDrag.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setPickDrag((cur) => (cur ? { ...cur, at: point, moved: cur.moved || Math.hypot(point.x - cur.start.x, point.y - cur.start.y) > 4 / camera.scale } : null));
          return;
        }
        if (wallDrag && wallDrag.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setWallDrag({ ...wallDrag, at: point, snap: !event.shiftKey, moved: wallDrag.moved || Math.hypot(point.x - wallDrag.start.x, point.y - wallDrag.start.y) > 4 / camera.scale });
          return;
        }
        if (gm && editorOpen && (pending.length >= 2 || (editTab === "walls" && (editTool === "line" || editTool === "rect" || editTool === "poly")) || ((editTab === "lights" || editTab === "regions") && (editTool === "rect" || editTool === "poly")) || ((editTab === "fx" || editTab === "mask") && (editTool === "free" || editTool === "rect" || editTool === "poly")))) {
          // Where the next point goes (snapped), shown before it is placed.
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setHover(editTool === "free" ? { x: Math.round(point.x), y: Math.round(point.y) } : snapPoint(point, !event.shiftKey));
        }
        if (lightDrag.current && lightDrag.current.pointerId === event.pointerId) return;
        if (drag && drag.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (!point) return;
          // Pointer to pointer: a plain click on a big token (its centre away from the pointer) is not a move.
          const moved = drag.moved || Math.hypot(point.x - drag.grab.x, point.y - drag.grab.y) > size * 0.2;
          setDrag({ ...drag, at: point, moved, snap: !altHeld(event) });
          return;
        }
        if (measure && measure.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          // The left button pressed while the right is held comes as a move (one pointer): a waypoint.
          const left = (event.buttons & 1) === 1;
          // From the ruler as it is now: the left press and its release can both come before a redraw.
          if (point) setMeasure((current) => (current ? { ...current, at: point, left, waypoints: left && !current.left ? [...current.waypoints, point].slice(0, 30) : current.waypoints } : current));
          return;
        }
        if (resizing && resizing.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) {
            const next = [...resizing.points];
            next[resizing.index * 2] = Math.round(point.x);
            next[resizing.index * 2 + 1] = Math.round(point.y);
            setResizing({ ...resizing, points: next });
          }
          return;
        }
        if (stroke && stroke.pointerId === event.pointerId && stroke.shape && stroke.shape !== "free") {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) setStroke({ ...stroke, points: [stroke.points[0], stroke.points[1], Math.round(point.x), Math.round(point.y)] });
          return;
        }
        if (stroke && stroke.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          const [lastX, lastY] = stroke.points.slice(-2);
          if (point && Math.hypot(point.x - lastX, point.y - lastY) > 3 / camera.scale && stroke.points.length < 3990) setStroke({ ...stroke, points: [...stroke.points, Math.round(point.x), Math.round(point.y)] });
          return;
        }
        // Panning is tracked directly on the window (onPanMove) so we do not double-apply deltas here.
      }}
      onPointerUp={(event) => {
        if (gridDrag && gridDrag.pointerId === event.pointerId) {
          setGridDrag(null);
          const end = gridPreview?.end ?? gridDrag.at;
          const drawn = gridFromSquare(gridDrag.start, end, { x: frame.padX, y: frame.padY }, gridLinked);
          if (!drawn) {
            setHint("Drag from one corner of a square in the picture to the opposite corner.");
            return;
          }
          actions.updateSettings({ grid: { size: drawn.size, sizeY: drawn.sizeY, offsetX: drawn.offsetX, offsetY: drawn.offsetY } });
          setHint(drawn.sizeY ? `Grid set: ${drawn.size} × ${drawn.sizeY} px cells.` : `Grid set: ${drawn.size} px squares.`);
          return;
        }
        if (tplMove && tplMove.pointerId === event.pointerId) {
          const moved = tplMove;
          setTplMove(null);
          if (moved.rotate) {
            if (moved.angle !== moved.origAngle) actions.template?.("move", { id: moved.id, patch: { angle: moved.angle } });
          } else if (Math.hypot(moved.x - moved.origX, moved.y - moved.origY) > 2) {
            actions.template?.("move", { id: moved.id, patch: { x: moved.x, y: moved.y } });
          }
          return;
        }
        if (tplDrag && tplDrag.pointerId === event.pointerId) {
          const shape = draggedShape;
          setTplDrag(null);
          // Placed, the creatures inside become the targets of the selected creature (else yours, the GM's: whose turn it is).
          if (shape && Math.hypot(tplDrag.at.x - tplDrag.start.x, tplDrag.at.y - tplDrag.start.y) * camera.scale > 6) actions.template?.("place", { template: shape, target: true, id: targeterId() });
          return;
        }
        if (boxDrag.current && boxDrag.current.pointerId === event.pointerId) {
          const start = boxDrag.current;
          boxDrag.current = null;
          // Dragged far enough, the box is drawn where the drag ended; a click leaves its first corner for a second click.
          if (Math.hypot(cssX(event.clientX) - start.x, cssY(event.clientY) - start.y) > 6 && pending.length >= 2 && actions.wall) {
            const raw = worldAt(cssX(event.clientX), cssY(event.clientY));
            if (raw) {
              const point = snapPoint(raw, !event.shiftKey);
              const [x1, y1] = pending;
              if (Math.abs(point.x - x1) > 1 && Math.abs(point.y - y1) > 1) actions.wall("add", { wall: { points: [x1, y1, point.x, y1, point.x, point.y, x1, point.y], closed: true, kind: wallKind, ...doorGroupFor(wallKind) } });
              setPending([]);
              setHover(null);
            }
          }
          return;
        }
        if (pickBox && pickBox.pointerId === event.pointerId) {
          const dragged = pickBox;
          setPickBox(null);
          if (Math.hypot(dragged.at.x - dragged.start.x, dragged.at.y - dragged.start.y) * camera.scale < 5) {
            if (!dragged.add) setPicks(NO_PICKS);
            return;
          }
          const inside = picksInBox(Math.min(dragged.start.x, dragged.at.x), Math.min(dragged.start.y, dragged.at.y), Math.max(dragged.start.x, dragged.at.x), Math.max(dragged.start.y, dragged.at.y));
          setPicks((current) => (dragged.add ? mergePicks(current, inside) : inside));
          return;
        }
        if (pickDrag && pickDrag.pointerId === event.pointerId) {
          const drag = pickDrag;
          setPickDrag(null);
          if (!drag.moved || !actions.wall) return;
          const dx = Math.round(drag.at.x - drag.start.x);
          const dy = Math.round(drag.at.y - drag.start.y);
          if (dx || dy) actions.wall("move-items", { ...picks, dx, dy });
          return;
        }
        if (wallBox && wallBox.pointerId === event.pointerId) {
          const dragged = wallBox;
          setWallBox(null);
          if (Math.hypot(dragged.at.x - dragged.start.x, dragged.at.y - dragged.start.y) * camera.scale < 5) {
            if (!dragged.add) setSelectedWalls([]);
            return;
          }
          const left = Math.min(dragged.start.x, dragged.at.x);
          const right = Math.max(dragged.start.x, dragged.at.x);
          const top = Math.min(dragged.start.y, dragged.at.y);
          const bottom = Math.max(dragged.start.y, dragged.at.y);
          const inside = (map.walls ?? []).filter((wall) => wallHitsBox(wall, left, top, right, bottom)).map((wall) => wall.id);
          const grouped = withDoorSides(inside);
          setSelectedWalls((current) => (dragged.add ? [...new Set([...current, ...grouped])] : grouped));
          return;
        }
        if (wallDrag && wallDrag.pointerId === event.pointerId) {
          const drag = wallDrag;
          setWallDrag(null);
          if (!drag.moved || !actions.wall) return;
          const moved = movedWalls(drag);
          if (drag.mode === "corner") actions.wall("move-point", { from: drag.start, to: moved.to });
          else actions.wall("move", { ids: drag.ids, dx: moved.dx, dy: moved.dy });
          return;
        }
        if (box && box.pointerId === event.pointerId && box.target) {
          setBox(null);
          if (Math.hypot(box.at.x - box.start.x, box.at.y - box.start.y) * camera.scale < 6) return;
          actions.ct("target-box", { id: targeterId(), x1: Math.round(box.start.x), y1: Math.round(box.start.y), x2: Math.round(box.at.x), y2: Math.round(box.at.y), add: event.shiftKey });
          return;
        }
        if (box && box.pointerId === event.pointerId) {
          const left = Math.min(box.start.x, box.at.x);
          const right = Math.max(box.start.x, box.at.x);
          const top = Math.min(box.start.y, box.at.y);
          const bottom = Math.max(box.start.y, box.at.y);
          const inside = tokens.filter((token) => canMove(token) && token.x >= left && token.x <= right && token.y >= top && token.y <= bottom).map((token) => token.id);
          setPicked((current) => [...new Set([...current, ...inside])]);
          if (inside.length) setSelected(inside[0]);
          setBox(null);
          return;
        }
        if (tileDrag.current && tileDrag.current.pointerId === event.pointerId) {
          const { id, tile } = tileDrag.current;
          tileDrag.current = null;
          if (tileDraft && tileDraft.id === id && (tileDraft.x !== tile.x || tileDraft.y !== tile.y || tileDraft.width !== tile.width || tileDraft.height !== tile.height)) {
            actions.tile?.("update", { id, patch: { x: tileDraft.x, y: tileDraft.y, width: tileDraft.width, height: tileDraft.height } });
          }
          setTileDraft(null);
          return;
        }
        if (paintStroke.current && paintStroke.current.pointerId === event.pointerId && paintStroke.current.mask) {
          actions.mask?.(maskMode, { points: paintStroke.current.points, width: maskBrush });
          paintStroke.current = null;
          setStroke(null);
          return;
        }
        if (paintStroke.current && paintStroke.current.pointerId === event.pointerId && paintStroke.current.fx) {
          paintFxArea({ stroke: { width: fxBrush, points: paintStroke.current.points } });
          paintStroke.current = null;
          setStroke(null);
          return;
        }
        if (paintStroke.current && paintStroke.current.pointerId === event.pointerId) {
          const points = paintStroke.current.points.length >= 4 ? paintStroke.current.points : [...paintStroke.current.points, paintStroke.current.points[0] + 1, paintStroke.current.points[1] + 1];
          actions.paint?.({ points, color: paintStyle.color, width: paintStyle.width, alpha: paintStyle.alpha, ...(paintStyle.group ? { group: paintStyle.group } : {}) });
          paintStroke.current = null;
          setStroke(null);
          return;
        }
        if (lightDrag.current && lightDrag.current.pointerId === event.pointerId) {
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) actions.updateLight(lightDrag.current.id, { x: Math.round(point.x), y: Math.round(point.y) });
          lightDrag.current = null;
          return;
        }
        if (drag && drag.pointerId === event.pointerId) {
          if (drag.moved && drag.group?.length && actions.moveTokens) {
            // The others move as far as the one held; each snaps and is stopped by walls on its own.
            const target = dragTo ?? drag.start;
            const lead = ghost ?? target;
            const dx = lead.x - drag.start.x;
            const dy = lead.y - drag.start.y;
            actions.moveTokens([{ id: drag.id, x: target.x, y: target.y }, ...drag.group.map((item) => ({ id: item.id, x: item.x + dx, y: item.y + dy }))], !altHeld(event));
          } else if (drag.moved && dragTo) actions.moveToken(drag.id, dragTo.x, dragTo.y, !altHeld(event), drag.waypoints);
          setDrag(null);
          return;
        }
        if (measure && measure.pointerId === event.pointerId) {
          // Letting go of the left button alone keeps measuring; the right ends it.
          if ((event.buttons & 2) === 2) {
            setMeasure((current) => (current ? { ...current, left: false } : current));
            return;
          }
          setMeasure(null);
          return;
        }
        if (resizing && resizing.pointerId === event.pointerId) {
          actions.updateDrawing?.(resizing.id, resizing.points);
          setResizing(null);
          return;
        }
        if (stroke && stroke.pointerId === event.pointerId) {
          const shaped = stroke.shape && stroke.shape !== "free";
          // A click is a dot: a short line where it was (a shape needs a drag).
          if (shaped && (stroke.points.length < 4 || Math.hypot(stroke.points[2] - stroke.points[0], stroke.points[3] - stroke.points[1]) < 4 / camera.scale)) {
            setStroke(null);
            return;
          }
          const points = stroke.points.length >= 4 ? stroke.points : [...stroke.points, stroke.points[0] + 1, stroke.points[1] + 1];
          actions.draw(points, drawColor, Math.max(2, Math.round(4 / camera.scale)), stroke.shape ?? "free", fadeMode);
          setStroke(null);
          return;
        }
        if (pan.current?.id === event.pointerId) {
          pan.current = null;
          setPanning(false);
        }
      }}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest(".map-controls, .map-corner, .map-nav, .legend, .token-tray, .token, .token-menu, .token-hud, .scene-settings, .light-handle, .map-editor, .vision-preview-bar")) return;
        if (gm && editorOpen && editTool && editTool !== "select" && editTool !== "light") {
          finishShape();
          return;
        }
        const point = worldAt(cssX(event.clientX), cssY(event.clientY));
        // A double-click on a token (the map holds the pointer, so it arrives here): its sheet or record, not a ping.
        const onToken = tokenAt(point);
        if (onToken?.recordId) {
          openTokenRecord(onToken);
          return;
        }
        if (point) actions.ping(point.x, point.y);
      }}
      onDragOver={(event) => {
        if (gm && editorOpen && editTab === "images" && [...event.dataTransfer.types].includes("Files")) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        // (A link from a quick slot, a book or the Sound window: the GM's, as a pin or a sound on the map.)
        if (["application/x-kraken-record", "application/x-kraken-ct", "application/x-kraken-faction", "application/x-kraken-damage", "application/x-kraken-card", SET_FACTION_DRAG, ...(gm ? ["text/kraken-slot", "text/kraken-sound"] : [])].some((type) => [...event.dataTransfer.types].includes(type)) || carriesCreatureDrop([...event.dataTransfer.types])) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onDrop={(event) => {
        if (gm && editorOpen && editTab === "images" && event.dataTransfer.files.length && !event.dataTransfer.types.includes("text/kraken-slot") && window.kraken) {
          // A picture file dropped on the map: into the tile library, then onto the map where it fell (not a new map).
          event.preventDefault();
          event.stopPropagation();
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          for (const file of [...event.dataTransfer.files].slice(0, 10)) {
            void file
              .arrayBuffer()
              .then((bytes) => window.kraken!.addDecal(file.name, new Uint8Array(bytes), "tile"))
              .then((made) => placePicture(made.id, actions.decalUrl ? actions.decalUrl(made.id, "tile") : "", point, (tile) => actions.tile?.("add", { tile }), made.name))
              .catch((error) => setHint(error instanceof Error ? error.message : String(error)));
          }
          return;
        }
        // An ability card dropped on a creature's token (or open ground for AoE templates):
        // that creature becomes the only target, then the spell is cast or the weapon attacks.
        const card = event.dataTransfer.getData("application/x-kraken-card");
        if (card) {
          event.preventDefault();
          event.stopPropagation();
          const at = worldAt(cssX(event.clientX), cssY(event.clientY));
          const hit = tokenAt(at);
          const target = entryFor(hit);
          let used: { recordId: string; entryId: string; kind: string; name: string; powerKey?: string; slot?: number; weapon: string; item?: string; use?: boolean; spent?: boolean; id?: string };
          try {
            used = JSON.parse(card) as typeof used;
          } catch {
            return; // not a card
          }
          {
            const refuse = (why: string) => {
              setHint(why);
              window.setTimeout(() => setHint((now) => (now === why ? "" : now)), 4000);
            };
            if (used.kind === "item" && used.use) {
              if (!hit) refuse("Drop the item on a creature's token.");
              else {
                setHint("");
                void actions.bookkeeping?.(used.recordId, "use", { item: used.item || used.name }).catch(() => undefined);
                window.dispatchEvent(new CustomEvent("kraken-card-used", { detail: used.id ?? "" }));
              }
            } else if (used.kind !== "spell" && used.kind !== "weapon") {
              refuse("Turn that card over to read or use it from the hand.");
            } else if (used.kind === "spell" && used.spent) {
              refuse(`No spell slot left for ${used.name}.`);
            } else if (!used.entryId) refuse("Your character is not in the fight: add them to the combat tracker first.");
            else if (!hit && used.kind === "spell" && at) {
              // A spell dropped on open ground: its area's template there (a Fireball's centre), then cast at everyone inside.
              setHint("");
              actions.ct("cast", { recordId: used.recordId, power: used.powerKey || used.name, ...(used.slot ? { slot: used.slot } : {}), template: { x: Math.round(at.x), y: Math.round(at.y) } });
              window.dispatchEvent(new CustomEvent("kraken-card-used", { detail: used.id ?? "" }));
            } else if (!target) refuse(hit ? `${hit.name} is not on the combat tracker.` : "Drop the card on a creature's token.");
            else {
              setHint("");
              actions.ct("clear-targets", { id: used.entryId });
              actions.ct("target", { sourceId: used.entryId, targetId: target.id, on: true });
              if (used.kind === "spell") actions.ct("cast", { recordId: used.recordId, power: used.powerKey || used.name, ...(used.slot ? { slot: used.slot } : {}) });
              else actions.ct("attack", { recordId: used.recordId, weapon: used.weapon });
              window.dispatchEvent(new CustomEvent("kraken-card-used", { detail: used.id ?? "" }));
            }
          }
          return;
        }
        // A damage or healing roll from chat, an effect, or a CT/sheet action dropped on a creature's token.
        if (carriesCreatureDrop([...event.dataTransfer.types])) {
          event.preventDefault();
          event.stopPropagation();
          const hit = tokenAt(worldAt(cssX(event.clientX), cssY(event.clientY)));
          if (!hit) {
            setHint("Drop it on a creature's token.");
            return;
          }
          dropOnCreature(event.dataTransfer, { tokenId: hit.id, entryId: entryFor(hit)?.id }, { ct: actions.ct, effects: actions.effects, entryOfRecord: (recordId) => actions.combat?.entries.find((item) => item.recordId === recordId)?.id }, gmSeat);
          return;
        }
        const damage = event.dataTransfer.getData("application/x-kraken-damage");
        if (damage && gmSeat) {
          event.preventDefault();
          event.stopPropagation();
          const at = worldAt(cssX(event.clientX), cssY(event.clientY));
          const hit = tokenAt(at);
          const entry = entryFor(hit);
          try {
            const roll = JSON.parse(damage) as { amount: number; heal?: boolean };
            if (entry && roll.amount > 0) actions.ct(roll.heal ? "heal" : "damage", { id: entry.id, amount: roll.amount });
            else setHint(hit ? `${hit.name} is not on the combat tracker.` : "Drop it on a creature's token.");
          } catch {
            /* not a roll */
          }
          return;
        }
        // A side's icon from the combat tracker dropped on a token (the GM's): that token's side, as its menu's.
        const side = event.dataTransfer.getData(SET_FACTION_DRAG);
        if (side && gmSeat) {
          event.preventDefault();
          event.stopPropagation();
          const hit = tokenAt(worldAt(cssX(event.clientX), cssY(event.clientY)));
          if (!hit) setHint("Drop it on a creature's token.");
          else if (["friend", "neutral", "foe"].includes(side) && hit.faction !== side) actions.updateToken(hit.id, { faction: side as "friend" | "neutral" | "foe" });
          return;
        }
        // A side from the combat tracker (FG's faction chip): all of it in formation where it fell.
        const faction = event.dataTransfer.getData("application/x-kraken-faction");
        if (faction && gmSeat) {
          event.preventDefault();
          event.stopPropagation();
          const at = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (at) actions.ct("place-faction", { faction, x: at.x, y: at.y });
          return;
        }
        // A creature from the combat tracker (the GM's): its token where it fell.
        const entryId = event.dataTransfer.getData("application/x-kraken-ct");
        if (entryId && gmSeat) {
          event.preventDefault();
          event.stopPropagation();
          const at = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (at) actions.ct("place-token", { id: entryId, x: at.x, y: at.y });
          return;
        }
        // A character, NPC, or party token dragged from a character sheet, party sheet, or Characters list:
        // checked BEFORE text/kraken-slot so dragging a sheet's portrait/token places the token instead of a pin!
        const recordId = event.dataTransfer.getData("application/x-kraken-record");
        if (recordId) {
          event.preventDefault();
          event.stopPropagation();
          const point = worldAt(cssX(event.clientX), cssY(event.clientY));
          if (point) actions.placeToken(recordId, point.x, point.y);
          return;
        }
        // A link dragged onto the map (the GM's): a campaign record or note, a book page or picture, a sound
        // (mapDrops.ts says what each makes): a clickable map pin, a sound placed on the map, or an image layer.
        const slotRaw = event.dataTransfer.getData("text/kraken-slot") || (() => {
          // The Sound window's drag carries the sound as its own type too.
          try {
            const ref = JSON.parse(event.dataTransfer.getData("text/kraken-sound")) as { sound?: string; kind?: string; label?: string };
            return ref.sound ? JSON.stringify({ kind: "sound", sound: ref.sound, soundKind: ref.kind, label: ref.label }) : "";
          } catch {
            return "";
          }
        })();
        if (slotRaw && gm && actions.label) {
          let dropped: DroppedLink | null = null;
          try {
            dropped = JSON.parse(slotRaw) as DroppedLink;
          } catch {
            /* not a link */
          }
          const made = dropOnMap(dropped, { imagesTab: editorOpen && editTab === "images" && Boolean(window.kraken) });
          if (made.do !== "none" || made.why) {
            event.preventDefault();
            event.stopPropagation();
            const at = worldAt(cssX(event.clientX), cssY(event.clientY));
            if (made.do === "none") setHint(made.why);
            else if (at && made.do === "pin") actions.label("add", { label: { x: Math.round(at.x), y: Math.round(at.y), text: made.text, icon: "pin", size: 0.7, link: made.link } });
            else if (at && made.do === "map-sound") actions.mapSound?.("add", { sound: { sound: made.sound, x: Math.round(at.x), y: Math.round(at.y), name: made.name } });
            else if (at && made.do === "tile") {
              // The book's picture into the tile library, then onto the map where it fell (as a picture file dropped here).
              const url = actions.bookUrl?.("picture", made.book, made.file) ?? "";
              void fetch(url)
                .then((response) => {
                  if (!response.ok) throw new Error(`${made.name} could not be read.`);
                  return response.arrayBuffer();
                })
                .then((bytes) => window.kraken!.addDecal(made.file.split("/").pop() || made.name, new Uint8Array(bytes), "tile"))
                .then((tile) => placePicture(tile.id, actions.decalUrl ? actions.decalUrl(tile.id, "tile") : "", at, (layer) => actions.tile?.("add", { tile: layer }), made.name))
                .catch((error) => setHint(error instanceof Error ? error.message : String(error)));
            }
            return;
          }
        }
      }}
    >
      <div
        className="world"
        data-scale={camera.scale}
        style={{
          width: frame.worldWidth,
          height: frame.worldHeight,
          background: scene.backgroundColor,
          transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
        }}
      >
        {scene.imageUrl && !imageFailed && tileSet && tileSet.levels.length > 0 && natural ? (
          (() => {
            // The tiles in view, at the zoom's detail, over the whole map at its coarsest (no gaps while they decode).
            const bx = backdrop.width / tileSet.width;
            const by = backdrop.height / tileSet.height;
            const rect = cssRect(viewport.current);
            const toPicture = (sx: number, sy: number) => ({ x: ((sx - camera.x) / camera.scale - backdrop.left) / bx, y: ((sy - camera.y) / camera.scale - backdrop.top) / by });
            const a = toPicture(0, 0);
            const b = toPicture(rect?.width ?? 4000, rect?.height ?? 4000);
            const coarsest = tileSet.levels[0].tiles;
            const shown = tilesInView(tileSet, camera.scale * bx, { left: a.x, top: a.y, right: b.x, bottom: b.y });
            const place = (tile: PictureTile) => ({ left: backdrop.left + tile.x * bx, top: backdrop.top + tile.y * by, width: tile.width * bx, height: tile.height * by });
            return (
              <div className="map-picture" data-width={tileSet.width} data-height={tileSet.height} data-ready={tileSet.done ? "true" : "false"} data-tiles={shown.length} aria-label={scene.name}>
                {coarsest.map((tile) => (
                  <img key={`c${tile.x},${tile.y}`} className="map-tile-under" src={tile.url} alt="" draggable={false} decoding="async" style={place(tile)} />
                ))}
                {shown.filter((tile) => tile.level > 0).map((tile) => (
                  <img key={`${tile.level}:${tile.x},${tile.y}`} src={tile.url} alt="" draggable={false} decoding="async" style={place(tile)} />
                ))}
              </div>
            );
          })()
        ) : null}
        {scene.imageUrl && !imageFailed && tileSet?.done && tileSet.levels.length === 0 ? (
          <img
            src={scene.imageUrl}
            decoding="async"
            alt={scene.name}
            draggable={false}
            style={{ left: backdrop.left, top: backdrop.top, width: backdrop.width, height: backdrop.height }}
            onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            onError={() => setImageFailed(true)}
          />
        ) : null}
        {videoMap && scene.imageUrl && !imageFailed ? <MapVideo url={scene.imageUrl} name={scene.name} rect={backdrop} onNatural={setNatural} onStill={setVideoStill} onFailed={() => setImageFailed(true)} /> : null}
        {tileLayer("below")}
        {drawSquare ? (
          <svg
            className="grid"
            width={scene.width}
            height={scene.height}
            viewBox={`0 0 ${scene.width} ${scene.height}`}
            style={{ left: frame.padX, top: frame.padY }}
          >
            {vertical.map((x) => (
              <line key={`v${x}`} x1={x} y1={0} x2={x} y2={scene.height} stroke={gridPreview?.drawn ? "rgba(255, 200, 96, 0.72)" : gridStroke} strokeWidth={strokeWidth * (gridSettings.thickness ?? 1)} strokeDasharray={gridDash} />
            ))}
            {horizontal.map((y) => (
              <line key={`h${y}`} x1={0} y1={y} x2={scene.width} y2={y} stroke={gridPreview?.drawn ? "rgba(255, 200, 96, 0.72)" : gridStroke} strokeWidth={strokeWidth * (gridSettings.thickness ?? 1)} strokeDasharray={gridDash} />
            ))}
          </svg>
        ) : null}
        {hexPath ? (
          <svg className="grid hex" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} style={{ left: 0, top: 0 }} data-grid="hex">
            <defs>
              <clipPath id="hex-clip">
                <rect x={frame.padX} y={frame.padY} width={scene.width} height={scene.height} />
              </clipPath>
            </defs>
            <path d={hexPath} fill="none" stroke={gridPreview?.drawn ? "rgba(255, 200, 96, 0.72)" : gridStroke} strokeWidth={strokeWidth * (gridSettings.thickness ?? 1)} strokeDasharray={gridDash} clipPath="url(#hex-clip)" />
          </svg>
        ) : null}
        <SceneGraphics
          worldWidth={frame.worldWidth}
          worldHeight={frame.worldHeight}
          walls={gm ? wallsShown : []}
          lights={[]}
          tokens={[]}
          markers={gm ? scene.markers : []}
          // The map file's own regions, only until the table has its copy of them (seeded from these on
          // first open): after that the table's regions are drawn (RegionShapes), moved and removed, and
          // drawing the file's too left a stale box where a moved region had been.
          regions={gm && !(map.sceneId === scene.id && Array.isArray(map.regions)) ? scene.regions : []}
          scale={camera.scale}
          showWalls={linesShown}
          showLights={false}
          showCreatures={false}
          doorStates={doorStates}
          onToggleDoor={(wallId) => actions.setDoor(wallId)}
          doorsInert={Boolean((gm && editorOpen && editTab === "walls" && editTool) || picking)}
        />
        {labelLayer((map.labels ?? []).filter((label) => label.lit), "lit")}
        {map.sceneId === scene.id ? (
          <Lighting
            width={frame.worldWidth}
            height={frame.worldHeight}
            darkness={map.darkness}
            ambient={map.ambient ?? null}
            interiors={map.interiors ?? EMPTY_INTERIORS}
            lights={map.lights}
            seeing={gm ? EMPTY_SEEING : map.seeing}
            gm={gm}
            twilight={!gm && Boolean(map.twilight)}
            image={lightingImage}
          />
        ) : null}
        {tileLayer("unlit")}
        {map.sceneId === scene.id ? <DarknessAreas areas={map.darkAreas} through={map.trueSeeing} gm={gm} width={frame.worldWidth} height={frame.worldHeight} /> : null}
        {labelLayer((map.labels ?? []).filter((label) => !label.lit), "above")}
        {map.mask?.on ? (
          // FG's mask: black for players but where revealed; a tint for the GM.
          <svg className={gm ? "overlay mask-overlay gm" : "overlay mask-overlay"} width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} data-mask={map.mask.shapes.length}>
            <defs>
              <mask id="kraken-map-mask">
                <rect x={0} y={0} width={frame.worldWidth} height={frame.worldHeight} fill="white" />
                {map.mask.shapes.map((shape) =>
                  shape.width ? (
                    <polyline key={shape.id} points={(shape.points.length === 2 ? [...shape.points, ...shape.points] : shape.points).join(" ")} fill="none" stroke={shape.mode === "reveal" ? "black" : "white"} strokeWidth={shape.width} strokeLinecap="round" strokeLinejoin="round" />
                  ) : (
                    <polygon key={shape.id} points={shape.points.join(" ")} fill={shape.mode === "reveal" ? "black" : "white"} />
                  ),
                )}
              </mask>
            </defs>
            <rect x={0} y={0} width={frame.worldWidth} height={frame.worldHeight} fill={gm ? "rgba(120, 20, 160, 0.35)" : "#000"} mask="url(#kraken-map-mask)" />
          </svg>
        ) : null}
        {gm && editorOpen ? (
          <svg className="overlay edit-overlay" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} data-editing={editTool ?? ""}>
            {picking ? pickOverlay() : null}
            {editTab === "walls"
              ? (mapWalls ?? [])
                  .filter((wall) => selectedWalls.includes(wall.id))
                  .map((wall) => (
                    <line key={`sel-${wall.id}`} x1={wall.x1} y1={wall.y1} x2={wall.x2} y2={wall.y2} stroke="#ff9f1a" strokeWidth={6 / camera.scale} strokeLinecap="round" opacity={0.85} data-selected-wall={wall.id} />
                  ))
              : null}
            {editTab === "walls"
              ? (mapWalls ?? []).map((wall) => (
                  <g key={`end-${wall.id}`}>
                    <circle cx={wall.x1} cy={wall.y1} r={3 / camera.scale} fill={kindColor(wall.kind)} />
                    <circle cx={wall.x2} cy={wall.y2} r={3 / camera.scale} fill={kindColor(wall.kind)} />
                    {wall.hidden ? <line x1={wall.x1} y1={wall.y1} x2={wall.x2} y2={wall.y2} stroke="#ff4444" strokeWidth={2 / camera.scale} strokeDasharray={`${4 / camera.scale} ${4 / camera.scale}`} /> : null}
                  </g>
                ))
              : null}
            {editTab === "mask" && stroke ? <polyline points={(stroke.points.length === 2 ? [...stroke.points, ...stroke.points] : stroke.points).join(" ")} fill="none" stroke={maskMode === "reveal" ? "rgba(255, 255, 255, 0.35)" : "rgba(120, 20, 160, 0.45)"} strokeWidth={maskBrush} strokeLinecap="round" strokeLinejoin="round" data-mask-brush /> : null}
            {editTab === "fx"
              ? (() => {
                  // The chosen effect's painted areas, outlined while the FX tab is open; the brush as it paints.
                  const layer = (map.fx ?? []).find((item) => item.id === selectedFx);
                  const line = { fill: "rgba(90, 200, 255, 0.12)", stroke: "#5ac8ff", strokeWidth: 2 / camera.scale, strokeDasharray: `${8 / camera.scale} ${5 / camera.scale}` };
                  return (
                    <g className="fx-areas" data-fx-areas={layer ? layer.mask.polygons.length + (layer.mask.strokes?.length ?? 0) : 0}>
                      {(layer?.mask.polygons ?? []).map((points, index) => (
                        <polygon key={`p${index}`} points={points.join(" ")} {...line} />
                      ))}
                      {(layer?.mask.strokes ?? []).map((item, index) => (
                        <polyline key={`s${index}`} points={(item.points.length === 2 ? [...item.points, ...item.points] : item.points).join(" ")} fill="none" stroke="rgba(90, 200, 255, 0.32)" strokeWidth={item.width} strokeLinecap="round" strokeLinejoin="round" />
                      ))}
                      {stroke ? <polyline points={(stroke.points.length === 2 ? [...stroke.points, ...stroke.points] : stroke.points).join(" ")} fill="none" stroke="rgba(90, 200, 255, 0.55)" strokeWidth={fxBrush} strokeLinecap="round" strokeLinejoin="round" /> : null}
                      {editTool === "free" && hover ? <circle cx={hover.x} cy={hover.y} r={fxBrush / 2} fill="rgba(90, 200, 255, 0.14)" stroke="#5ac8ff" strokeWidth={2 / camera.scale} strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`} /> : null}
                    </g>
                  );
                })()
              : null}
            {editTab === "lights"
              ? (map.regions ?? [])
                  .filter((region) => region.kind === "interior" && region.points.length >= 6)
                  .map((region) => {
                    let sx = 0;
                    let sy = 0;
                    const n = region.points.length / 2;
                    for (let i = 0; i < region.points.length; i += 2) {
                      sx += region.points[i];
                      sy += region.points[i + 1];
                    }
                    return (
                      <g key={`int-${region.id}`} className="interior-edit-zone" opacity={region.on ? 0.95 : 0.35}>
                        <polygon points={region.points.join(" ")} fill="rgba(90, 128, 224, 0.14)" stroke="#8ab4ff" strokeWidth={2.5 / camera.scale} strokeDasharray={`${8 / camera.scale} ${5 / camera.scale}`} />
                        <text x={sx / n} y={sy / n} textAnchor="middle" dominantBaseline="central" fontSize={13 / camera.scale} fill="#cfe0ff" stroke="#0b0d14" strokeWidth={3 / camera.scale} paintOrder="stroke">
                          {region.name || "Interior"}
                        </text>
                      </g>
                    );
                  })
              : null}
            {wallBox ? (
              <rect
                className="wall-marquee"
                data-wall-marquee
                x={Math.min(wallBox.start.x, wallBox.at.x)}
                y={Math.min(wallBox.start.y, wallBox.at.y)}
                width={Math.abs(wallBox.at.x - wallBox.start.x)}
                height={Math.abs(wallBox.at.y - wallBox.start.y)}
                fill="rgba(255, 159, 26, 0.14)"
                stroke="#ff9f1a"
                strokeWidth={2 / camera.scale}
                strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`}
              />
            ) : null}
            {wallDrag && wallDrag.moved
              ? (() => {
                  // The walls as they will land.
                  const { dx, dy, to } = movedWalls(wallDrag);
                  const near = (a: number, b: number) => Math.abs(a - b) < 0.6;
                  return (map.walls ?? [])
                    .filter((wall) => (wallDrag.mode === "walls" ? wallDrag.ids.includes(wall.id) : (near(wall.x1, wallDrag.start.x) && near(wall.y1, wallDrag.start.y)) || (near(wall.x2, wallDrag.start.x) && near(wall.y2, wallDrag.start.y))))
                    .map((wall) => {
                      const end = (x: number, y: number) => (wallDrag.mode === "walls" ? { x: x + dx, y: y + dy } : near(x, wallDrag.start.x) && near(y, wallDrag.start.y) ? to : { x, y });
                      const a = end(wall.x1, wall.y1);
                      const b = end(wall.x2, wall.y2);
                      return <line key={`drag-${wall.id}`} className="wall-dragging" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={kindColor(wall.kind)} strokeWidth={4 / camera.scale} strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`} strokeLinecap="round" />;
                    });
                })()
              : null}
            {gridPreview ? (
              // The proportional cell being drawn (1:1 square when linked) over the live full-map grid preview.
              <g className="grid-draw" data-grid-draw>
                <rect x={gridPreview.x} y={gridPreview.y} width={gridPreview.w} height={gridPreview.h} fill="rgba(255, 210, 120, 0.18)" stroke="#ffb02e" strokeWidth={2.5 / camera.scale} strokeDasharray={`${6 / camera.scale} ${4 / camera.scale}`} />
                <text x={gridPreview.x + gridPreview.w + 6 / camera.scale} y={gridPreview.y + 14 / camera.scale} fontSize={14 / camera.scale} fill="#ffb02e" stroke="#000" strokeWidth={3 / camera.scale} paintOrder="stroke">
                  {gridLinked ? `${Math.round(gridPreview.w)} × ${Math.round(gridPreview.w)} px` : `${Math.round(gridPreview.w)} × ${Math.round(gridPreview.h)} px`}
                </text>
              </g>
            ) : null}
            {(editTab === "walls" && (editTool === "line" || editTool === "rect" || editTool === "poly")) || ((editTab === "lights" || editTab === "regions") && (editTool === "rect" || editTool === "poly"))
              ? hover ? (
                  // Where the next point goes, before it is placed.
                  <g className="wall-aim" data-aim={`${hover.x},${hover.y}`}>
                    <circle cx={hover.x} cy={hover.y} r={6 / camera.scale} fill="none" stroke="#ffffff" strokeWidth={2 / camera.scale} />
                    <circle cx={hover.x} cy={hover.y} r={2 / camera.scale} fill={editTab === "lights" ? "#8ab4ff" : kindColor(wallKind)} />
                  </g>
                ) : null
              : null}
            {pending.length >= 2 ? (
              <>
                <polyline points={[...pending, ...(hover ? [hover.x, hover.y] : [])].join(" ")} fill="none" stroke={editTab === "lights" ? "#8ab4ff" : kindColor(wallKind)} strokeWidth={3 / camera.scale} strokeDasharray={`${8 / camera.scale} ${4 / camera.scale}`} />
                {editTool === "rect" && hover ? <rect x={Math.min(pending[0], hover.x)} y={Math.min(pending[1], hover.y)} width={Math.abs(hover.x - pending[0])} height={Math.abs(hover.y - pending[1])} fill={editTab === "lights" ? "rgba(90, 128, 224, 0.14)" : "none"} stroke={editTab === "lights" ? "#8ab4ff" : kindColor(wallKind)} strokeWidth={3 / camera.scale} /> : null}
              </>
            ) : null}
          </svg>
        ) : null}
        {/* GM light bulbs: in play mode, a one-click lightbulb turns any placed torch/sconce on or off; in Map Editor -> Lights, drag to move or click to edit. */}
        {gm && map.sceneLights.length > 0
          ? map.sceneLights.map((light, index) => {
              const editingLights = editorOpen && editTab === "lights";
              const per = size / (scene.grid.distance > 0 ? scene.grid.distance : 5);
              const label = light.name || (light.preset ? LIGHT_PRESETS[light.preset as keyof typeof LIGHT_PRESETS]?.name : "") || "Light";
              const selectedNow = editingLights && light.id === selectedLight;
              return (
                <div
                  key={light.id}
                  className={["light-handle", light.on ? "on" : "off", editingLights ? "editing" : "play-bulb", selectedNow ? "selected" : "", picking ? "picking" : ""].filter(Boolean).join(" ")}
                  data-light={light.id}
                  title={
                    editingLights
                      ? `${index + 1}. ${label}: bright ${light.bright} ${units}, dim ${light.dim} ${units}${light.on ? "" : " (off)"}${light.hidden ? " (hidden)" : ""}. Drag to move, click to edit, right-click for menu.`
                      : `${index + 1}. ${label} (${light.on ? "Lit" : "Off"}) — Click to turn ${light.on ? "off" : "on"}, right-click to edit.`
                  }
                  style={{
                    left: light.x,
                    top: light.y,
                    width: (editingLights ? 22 : 20) / camera.scale,
                    height: (editingLights ? 22 : 20) / camera.scale,
                    ["--reach" as string]: `${light.dim * per * 2}px`,
                    ["--bulb-color" as string]: light.color,
                  }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.stopPropagation();
                    if (editingLights) {
                      setSelectedLight(light.id);
                      if (viewport.current) capture(viewport.current, event.pointerId);
                      lightDrag.current = { pointerId: event.pointerId, id: light.id };
                    } else {
                      actions.updateLight(light.id, { on: !light.on });
                    }
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = cssRect(viewport.current);
                    if (rect) setLightMenu({ id: light.id, left: cssX(event.clientX) - rect.left, top: cssY(event.clientY) - rect.top });
                  }}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M10 2.2a5.2 5.2 0 0 0-3.1 9.4c.6.5 1.1 1.2 1.1 2h4c0-.8.5-1.5 1.1-2A5.2 5.2 0 0 0 10 2.2Z" fill={light.on ? light.color : "rgba(22,26,34,0.85)"} stroke={light.on ? "#fff8dc" : "#9aa3b2"} strokeWidth="1.5" strokeLinejoin="round" />
                    <path d="M8.2 15.8h3.6M8.9 17.9h2.2" stroke={light.on ? "#fff8dc" : "#9aa3b2"} strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </div>
              );
            })
          : null}
        {/* Doors in play (FG): no lines; a door is one shape. Hovered, the whole
            shape lights up and its door shows, closed or open; a click opens or
            closes all of it. Players see the doors they can see; the GM every
            one, when the walls are not being edited (Line of Sight). */}
        {/* The GM looking as a player (the vision preview, a play test) sees and uses the doors the characters see. */}
        {(gm ? !linesShown : hasPlayerSight || !map.sight || gmSeat) ? (
          <svg className={gm ? "overlay doors" : "overlay doors seen"} width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
            {doorShapes(map.doors).map((door) => {
              const open = door.state === 1;
              const locked = door.state === 2;
              // Screen-consistent door/window hover glyph (~15x25px / 20x20px on screen) so large grid cells
              // or deep zoom never supersize the icon or engulf the room in a giant hover stroke.
              const icon = 0.85 / camera.scale;
              return (
                <g
                  key={door.id}
                  className={["player-door", door.secret ? "secret" : "", door.found ? "found" : "", locked ? "locked" : ""].filter(Boolean).join(" ")}
                  data-door={door.id}
                  data-door-group={door.group}
                  data-state={door.state}
                  onPointerDown={(event) => {
                    if (gm && editorOpen && editTool && editTab !== "walls") return;
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    if (gm && editorOpen && editTool && editTab !== "walls") return;
                    event.stopPropagation();
                    actions.setDoor(door.id);
                  }}
                  // The GM's right-click: the door's menu (what it is made of, its own open and close sounds; a secret door found or hidden).
                  onContextMenu={gm ? (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = cssRect(viewport.current);
                    if (rect) setDoorMenu({ id: door.id, left: cssX(event.clientX) - rect.left, top: cssY(event.clientY) - rect.top });
                  } : undefined}
                >
                  <title>{`${locked ? (gm ? `Locked ${door.kind === "window" ? "window" : "door"}. Right-click to unlock.` : `Locked ${door.kind === "window" ? "window" : "door"}`) : open ? `Open ${door.kind === "window" ? "window" : "door"}. Click to close.` : `Closed ${door.kind === "window" ? "window" : "door"}. Click to open.`}${gm && door.secret ? (door.found ? " Found: the players see it." : " Secret: the players do not see it.") : ""}${gm ? " Right-click for lock & sounds" + (door.secret ? " or to mark it found." : ".") : ""}`}</title>
                  {door.closed ? (
                    <polygon className="door-shape" points={door.points.join(" ")} strokeWidth={open ? 0 : 4 / camera.scale} />
                  ) : (
                    <polyline className="door-shape line" points={door.points.join(" ")} strokeWidth={14 / camera.scale} />
                  )}
                  <g className="door-icon" data-door-icon={door.kind === "window" ? "window" : "door"} transform={`translate(${door.cx} ${door.cy}) scale(${icon})`}>
                    {door.kind === "window" ? (
                      <>
                        <rect x={-12} y={-12} width={24} height={24} rx={2} fill={locked ? "#e07a6a" : open ? "#b7e4ff" : "#dceeff"} stroke="#1b1d22" strokeWidth={1.8} />
                        <line x1={0} y1={-12} x2={0} y2={12} stroke="#1b1d22" strokeWidth={1.6} />
                        <line x1={-12} y1={0} x2={12} y2={0} stroke="#1b1d22" strokeWidth={1.6} />
                        {open ? <path d="M-12 -12 L-4 -8 L-4 8 L-12 12 Z" fill="rgba(255,255,255,0.55)" stroke="#1b1d22" strokeWidth={1.2} /> : null}
                      </>
                    ) : (
                      <>
                        <rect x={-9} y={-15} width={18} height={30} rx={1.5} fill={locked ? "#e07a6a" : "#f2f2f0"} stroke="#1b1d22" strokeWidth={1.6} />
                        {open ? <path d="M-9 -15 L3 -11 L3 13 L-9 15 Z" fill="#cfd2d8" stroke="#1b1d22" strokeWidth={1.4} /> : null}
                        <circle cx={open ? 0 : 5} cy={1} r={1.4} fill="#1b1d22" />
                      </>
                    )}
                  </g>
                </g>
              );
            })}
          </svg>
        ) : null}
        {(map.templates?.length ?? 0) > 0 || askedShape || draggedShape ? (
          <svg className="overlay templates" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} aria-label="Area templates">
            {[...(map.templates ?? []).map((template) => {
              const moving = tplMove && tplMove.id === template.id;
              return { ...template, ...(moving ? { x: tplMove.x, y: tplMove.y, angle: tplMove.angle } : {}), key: template.id, live: true };
            }), ...(askedShape ? [{ ...askedShape, width: askedShape.width ?? 5, key: "aim", live: false }] : []), ...(draggedShape ? [{ ...draggedShape, key: "drag", live: false }] : [])].map((template) => {
              const shape = toPixels(template, size, gridInfo.feetPerSquare);
              const mine = gm || gmSeat || template.key === "aim" || template.key === "drag" || ("by" in template && template.by === me);
              return (
                <g key={template.key} className={template.live ? "area-template" : "area-template aiming"} data-template={template.live ? template.key : undefined} data-shape={template.shape} style={{ color: template.color }}>
                  {gridInfo.gridless
                    ? null
                    : coveredSquares(shape, gridInfo, 900).map((cell, index) => <rect key={index} className="area-square" x={cell.x - size / 2} y={cell.y - sizeY / 2} width={size} height={sizeY} />)}
                  <path
                    className="area-outline"
                    d={outline(shape)}
                    style={{ pointerEvents: template.live && mine ? "all" : "none", cursor: template.live && mine ? "grab" : undefined, strokeWidth: Math.max(2, 2.5 / camera.scale) }}
                    onPointerDown={
                      template.live && mine
                        ? (event) => {
                            if (event.button !== 0 || templateAsk || tool === "template") return;
                            const point = worldAt(cssX(event.clientX), cssY(event.clientY));
                            if (!point) return;
                            event.stopPropagation();
                            capture(viewport.current!, event.pointerId);
                            setTplMove({
                              pointerId: event.pointerId,
                              id: template.key,
                              start: point,
                              origX: template.x,
                              origY: template.y,
                              origAngle: template.angle ?? 0,
                              rotate: event.shiftKey && (template.shape === "cone" || template.shape === "line"),
                              x: template.x,
                              y: template.y,
                              angle: template.angle ?? 0,
                            });
                          }
                        : undefined
                    }
                  >
                    {template.live ? <title>{`${template.label || "Template"}${mine ? " (drag to move, Shift+drag to rotate, right-click to remove)" : ""}`}</title> : null}
                  </path>
                  {template.label ? (
                    // A circle's or square's name goes under it: effects on tokens inside (Sleep's Zzz) drift upwards.
                    <text
                      className="area-label"
                      x={shape.x}
                      y={template.shape === "circle" || template.shape === "square" ? shape.y + shape.size * (template.shape === "square" ? 0.5 : 1) + 6 / camera.scale : shape.y - 8 / camera.scale}
                      dominantBaseline={template.shape === "circle" || template.shape === "square" ? "hanging" : undefined}
                      style={{ fontSize: Math.max(12, 13 / camera.scale) }}
                    >
                      {template.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        ) : null}
        {(map.deathMarkers?.length ?? 0) > 0 ? (
          <svg className="overlay death-markers" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
            {(map.deathMarkers ?? []).map((marker) => {
              const span = size * marker.size * 1.15;
              return (
                <g key={marker.id} onContextMenu={(event) => {
                    if (!gm) return;
                    event.preventDefault();
                    event.stopPropagation();
                    actions.removeDeathMarker?.(marker.id);
                  }} data-death-marker={marker.id} data-marker-set={marker.set} transform={`translate(${marker.x - span / 2} ${marker.y - span / 2}) scale(${span / 100}) rotate(${marker.rotation} 50 50)`}>
                  {gm ? <title>{`${marker.name || "A creature"} died here. Right-click to remove`}</title> : marker.name ? <title>{marker.name}</title> : null}
                  <DeathMarkerArt set={marker.set} variant={marker.variant} />
                </g>
              );
            })}
          </svg>
        ) : null}
        {gm ? <RegionShapes regions={map.regions} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} reveal={(id, on) => actions.trap?.("reveal", { region: id, on })} /> : <RevealedTraps traps={map.traps} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} />}
        {gm && (settingsOpen || (editorOpen && editTab === "lights")) ? <MapSoundMarkers sounds={map.mapSounds} perFoot={size / (scene.grid.distance > 0 ? scene.grid.distance : 5)} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} /> : null}
        <TokenPaths tokens={tokens} scene={scene} diagonal={diagonal} units={units} terrain={map.terrain} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} />
        <MoveRequestGhosts requests={map.moveRequests} tokens={tokens} width={frame.worldWidth} height={frame.worldHeight} scale={camera.scale} />
        {tokens.map((token) => {
          // Locked, a player still drags: the move goes to the GM to approve. The GM drags any token, also while their
          // screen is drawn as a player's (the player vision preview, a play test), to see what the token sees as it moves.
          const canDrag = canMove(token);
          const box = tokenBox(token, tokenUnit);
          // Its ring, letters and signs by its shorter side (a cart 2 x 1's are a square's).
          const span = Math.min(box.w, box.h);
          const isDragged = drag?.id === token.id && drag.moved;
          return (
            <div
              key={token.id}
              className={["token", ...tokenFxClasses((token.effects?.fx ?? []) as FxKey[], fxMode), token.sensed ? "token-sensed" : "", token.held ? "token-held" : "", canDrag ? "token-draggable" : "", token.mine ? "token-mine" : "", token.active && tokenLook.initIndicator !== "off" ? (tokenLook.initIndicator === "ring" ? "token-active token-active-ring" : "token-active") : "", targeted.includes(token.id) ? "token-targeted" : "", selected === token.id ? "token-selected" : "", picked.includes(token.id) ? "token-picked" : "", token.hidden ? "token-hidden" : "", token.dead ? "token-dead" : "", isDragged ? "token-lifted" : "", token.w ? "token-rect" : "", tokenShapeClass(tokenLook.shape ?? "circle", Boolean(token.art))]
                .filter(Boolean)
                .join(" ")}
              data-token={token.id}
              data-name={token.name}
              data-record={token.recordId ?? ""}
              title={token.hidden ? `${token.name} (hidden from players)` : token.name}
              style={{ left: token.x - box.w / 2, top: token.y - box.h / 2, width: box.w, height: box.h }}
              onDoubleClick={(event) => {
                if (!token.recordId) return;
                event.stopPropagation();
                openTokenRecord(token);
              }}
              onPointerDown={(event) => {
                if (event.button === 2) return;
                // Laying a template (by hand, or a spell's): the press is the map's, even on a token.
                if (event.button === 0 && (tool === "template" || templateAsk || picking || (gm && editorOpen && editTool && (editTab === "fx" || editTab === "mask" || editTab === "paint" || editTab === "lights" || editTab === "regions")))) return;
                event.stopPropagation();
                setMenu(null);
                // Ctrl+click targets (FG): with your character, or for the GM the creature whose turn it is.
                if (event.button === 0 && (event.ctrlKey || event.metaKey || tool === "target")) {
                  actions.ct("target", { tokenId: token.id, sourceId: targeterId(token.id) });
                  return;
                }
                setSelected(token.id);
                if (event.button === 0 && event.shiftKey) {
                  // Shift+click picks it too, or lets it go.
                  if (canDrag) setPicked((current) => (current.includes(token.id) ? current.filter((id) => id !== token.id) : [...current, token.id]));
                  return;
                }
                const group = picked.includes(token.id) ? tokens.filter((item) => item.id !== token.id && picked.includes(item.id) && canMove(item)) : [];
                if (!picked.includes(token.id)) setPicked([]);
                if (event.button !== 0 || !canDrag) return;
                const point = worldAt(cssX(event.clientX), cssY(event.clientY));
                if (!point) return;
                if (viewport.current) capture(viewport.current, event.pointerId);
                setDrag({ pointerId: event.pointerId, id: token.id, start: { x: token.x, y: token.y }, grab: point, at: point, moved: false, snap: !altHeld(event), squares: token.squares, group: group.map((item) => ({ id: item.id, x: item.x, y: item.y, squares: item.squares, w: item.w, h: item.h })) });
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                // A player's ring on a token not theirs: target, Whisper and Act on it only (TokenHud).
                const rect = cssRect(viewport.current);
                if (rect) setMenu({ id: token.id, left: cssX(event.clientX) - rect.left, top: cssY(event.clientY) - rect.top });
                if (gm || gmSeat || token.mine) setSelected(token.id);
              }}
            >
              <div
                className="token-disc"
                style={{
                  width: `${tokenLook.fill * 100}%`,
                  height: `${tokenLook.fill * 100}%`,
                  borderColor: sideColor(token.color, Boolean(token.owner)),
                  borderWidth: Math.max(2, span * 0.05),
                  // A picture shows on the map itself (a creature cut out on a transparent ground reads as it is, not on a
                  // dark disc); no picture: the token's colour.
                  background: token.art ? "transparent" : sideColor(token.color, Boolean(token.owner)),
                  fontSize: span * tokenLook.fill * 0.38,
                }}
              >
                {(() => {
                  const content = token.art && token.artScale ? null : token.art && token.video ? (
                  <video src={token.art} autoPlay loop muted playsInline style={token.facing != null ? { transform: `rotate(${token.facing}deg)` } : undefined} />
                ) : token.art ? (
                  <>
                    {/* A picture that will not load (deleted since): the token's letters, never a broken image. */}
                    <img
                      key={token.art}
                      src={token.art}
                      alt=""
                      draggable={false}
                      style={token.facing != null ? { transform: `rotate(${token.facing}deg)` } : undefined}
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                        event.currentTarget.nextElementSibling?.removeAttribute("hidden");
                      }}
                    />
                    <span hidden>{initials(token.name)}</span>
                  </>
                ) : (
                  <span>{initials(token.name)}</span>
                );
                  // The hexagon: the picture cut to it by a frame that does not turn with the token's facing, and its ring
                  // drawn over it (a picture's transparent ground shows the map, as in the circle).
                  if (tokenShapeClass(tokenLook.shape ?? "circle", Boolean(token.art)) !== "token-shape-hex") return content;
                  const ring = sideColor(token.color, Boolean(token.owner));
                  return (
                    <>
                      <div className="token-hex-art" style={{ background: token.art ? "transparent" : ring }}>
                        {content}
                      </div>
                      <svg className="token-hex-ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <polygon points={HEX_POINTS} fill="none" stroke={ring} strokeWidth={Math.max(2, span * 0.05)} vectorEffect="non-scaling-stroke" />
                      </svg>
                    </>
                  );
                })()}
              </div>
              {token.art && token.artScale ? (
                // A picture at its own scale (an animated top-down token): over the ring, centred, unclipped, its
                // transparency and animation as they are; turned with the token's facing.
                <div className="token-art-free" data-art-scale={token.artScale} style={{ width: span * tokenLook.fill * token.artScale, height: span * tokenLook.fill * token.artScale, transform: `translate(-50%, -50%)${token.facing != null ? ` rotate(${token.facing}deg)` : ""}` }}>
                  {token.video ? <video src={token.art} autoPlay loop muted playsInline /> : <img src={token.art} alt="" draggable={false} />}
                </div>
              ) : null}
              {token.effects ? <TokenFx fx={token.effects.fx as FxKey[]} span={span} mode={fxMode} /> : null}
              {token.effects && fxMode !== "off" ? <EffectBadges badges={token.effects.badges.map((badge) => ({ ...badge, tone: badge.tone as "good" | "bad" | "neutral" }))} span={span} show={token.effectsShow} /> : null}
              {token.facing != null && tokenLook.facing ? (
                <i className="token-facing" data-facing={token.facing} style={{ transform: `rotate(${token.facing}deg)` }} aria-hidden>
                  <b style={{ borderBottomColor: sideColor(token.color, Boolean(token.owner)), borderWidth: `0 ${span * 0.09}px ${span * 0.13}px` }} />
                </i>
              ) : null}
              {targeted.includes(token.id) || targeters[token.id]?.length ? (
                <svg className="target-reticle" viewBox="0 0 100 100" aria-label={`Targeted${(targeters[token.id]?.length ?? 0) > 1 ? ` by ${targeters[token.id].length}` : ""}`} data-targeters={(targeters[token.id] ?? []).length}>
                  {(targeters[token.id]?.length ? targeters[token.id] : ["#ff5a4d"]).slice(0, 4).map((color, index) => (
                    <circle key={index} cx="50" cy="50" r={44 - index * 6} style={{ stroke: color }} />
                  ))}
                  <path d="M50 0v18M50 82v18M0 50h18M82 50h18" style={{ stroke: targeters[token.id]?.[0] }} />
                </svg>
              ) : null}
              <TokenBadges token={token} span={span} labelSize={Math.max(size * 0.2, 12 / camera.scale)} units={units} />
              {/* FG's reach underlay on hover: the GM's for every creature, a player's for friends and their own. */}
              {gm || token.mine || token.faction === "friend" ? (
                <i className="token-reach hover-only" aria-hidden style={{ width: span + 2 * reachSquares(token) * tokenUnit, height: span + 2 * reachSquares(token) * tokenUnit }} />
              ) : null}
            </div>
          );
        })}
        {tileLayer("above")}
        {drag && ghost && dragging && drag.group?.length
          ? drag.group.map((item) => (
              <div key={`ghost-${item.id}`} className="token-ghost" data-group-ghost={item.id} style={{ left: item.x + ghost.x - drag.start.x - tokenBox(item, tokenUnit).w / 2, top: item.y + ghost.y - drag.start.y - tokenBox(item, tokenUnit).h / 2, width: tokenBox(item, tokenUnit).w, height: tokenBox(item, tokenUnit).h }} />
            ))
          : null}
        {box ? (
          <div className={box.target ? "pick-box target-box" : "pick-box"} style={{ left: Math.min(box.start.x, box.at.x), top: Math.min(box.start.y, box.at.y), width: Math.abs(box.at.x - box.start.x), height: Math.abs(box.at.y - box.start.y), borderWidth: 2 / camera.scale }} />
        ) : null}
        {drag && ghost && dragging ? (
          <>
            <div
              className="token-ghost"
              style={{ left: ghost.x - tokenBox(dragging, tokenUnit).w / 2, top: ghost.y - tokenBox(dragging, tokenUnit).h / 2, width: tokenBox(dragging, tokenUnit).w, height: tokenBox(dragging, tokenUnit).h }}
            />
            <svg className="overlay measure" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
              {/* Each square walked, lit by how far it is against the creature's speed: within it, within a dash, past both. */}
              {(() => {
                const speed = (records.find((record) => record.id === dragging.recordId)?.data as { speed?: unknown } | undefined)?.speed;
                if (!/\d/.test(String(speed ?? "")) || kindOfGrid !== "square") return null;
                const squaresWalked: { x: number; y: number; band: string | undefined }[] = [];
                for (let index = 2; index < dragPath.length; index += 2) {
                  const prior = { x: dragPath[index - 2], y: dragPath[index - 1] };
                  const point = { x: dragPath[index], y: dragPath[index + 1] };
                  // A straight leg: every square along it.
                  const steps = Math.max(Math.round(Math.abs(point.x - prior.x) / size), Math.round(Math.abs(point.y - prior.y) / sizeY), 1);
                  for (let step = 1; step <= steps; step += 1) {
                    const at = snapCenter(scene, prior.x + ((point.x - prior.x) * step) / steps, prior.y + ((point.y - prior.y) * step) / steps, 1);
                    const walked = pathDistance(scene, [...dragPath.slice(0, index), at.x, at.y], diagonalRule(diagonal), terrainCostAt(map.terrain)).total;
                    squaresWalked.push({ ...at, band: speedBand(walked, speed) });
                  }
                }
                return squaresWalked.map((square, index) => (
                  <rect key={index} x={square.x - size / 2} y={square.y - sizeY / 2} width={size} height={sizeY} fill={square.band === "walk" ? "#3fbf5a" : square.band === "dash" ? "#e0c040" : "#d0493a"} fillOpacity={0.28} data-walk-square={square.band} />
                ));
              })()}
              <polyline points={dragPath.join(" ")} fill="none" stroke="#ffd36b" strokeWidth={Math.max(3 / camera.scale, size * 0.05)} strokeLinecap="round" strokeLinejoin="round" />
              {(drag.waypoints ?? []).map((point, index) => (
                <circle key={index} cx={point.x} cy={point.y} r={Math.max(4 / camera.scale, size * 0.08)} fill="#ffd36b" data-drag-waypoint={index} />
              ))}
            </svg>
            <span className="measure-label" data-speed={speedBand(pathDistance(scene, dragPath, diagonalRule(diagonal), terrainCostAt(map.terrain)).total, (records.find((record) => record.id === dragging.recordId)?.data as { speed?: unknown } | undefined)?.speed)} style={{ left: ghost.x, top: ghost.y - (drag.squares * tokenUnit) / 2, fontSize: 15 / camera.scale }}>
              {pathDistance(scene, dragPath, diagonalRule(diagonal), terrainCostAt(map.terrain)).total} {units}
            </span>
          </>
        ) : null}
        {measure && measurePoints ? <RulerPath scene={scene} points={measurePoints} color={myColor} diagonal={diagonal} scale={camera.scale} units={units} width={frame.worldWidth} height={frame.worldHeight} terrain={map.terrain} riseOf={riseOf} /> : null}
        <SharedRulers sceneId={scene.id} scene={scene} diagonal={diagonal} scale={camera.scale} units={units} width={frame.worldWidth} height={frame.worldHeight} terrain={map.terrain} riseOf={riseOf} />
        {(map.drawings?.length ?? 0) > 0 || stroke || resizing ? (
          <svg className="overlay drawings" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`}>
            {(map.drawings ?? [])
              .filter((line) => !line.group || (map.groups ?? []).find((group) => group.name === line.group)?.shown !== false)
              .map((line) => {
                const shown = resizing?.id === line.id ? { ...line, points: resizing.points } : line;
                return <g key={line.id}>{drawingElement(shown, { "data-drawing": line.id, "data-shape": line.shape ?? "free", "data-by": line.by })}</g>;
              })}
            {stroke && !(editorOpen && editTab === "fx")
              ? drawingElement({ color: drawColor ?? myColor, width: Math.max(2, Math.round(4 / camera.scale)), points: stroke.points, shape: stroke.shape && stroke.shape !== "free" ? stroke.shape : undefined, ...(stroke.shape === "rect" || stroke.shape === "circle" || stroke.shape === "cone" ? { fill: drawColor ?? myColor, fillAlpha: 0.15 } : {}) }, { opacity: 0.85, "data-drawing-now": stroke.shape ?? "free" })
              : null}
            {tool === "draw"
              ? (map.drawings ?? [])
                  .filter((line) => (gm || line.by === me) && SHAPED.has(line.shape ?? "") && line.points.length >= 4)
                  .flatMap((line) => {
                    const points = resizing?.id === line.id ? resizing.points : line.points;
                    return [0, 1].map((index) => <circle key={`${line.id}-${index}`} className="draw-handle" data-handle={index} data-handle-of={line.id} cx={points[index * 2]} cy={points[index * 2 + 1]} r={Math.max(5, 7 / camera.scale)} fill="#fff" stroke={line.color} strokeWidth={Math.max(1.5, 2.5 / camera.scale)} />);
                  })
              : null}
          </svg>
        ) : null}
        {stroke && stroke.shape && stroke.shape !== "free" && stroke.points.length >= 4 ? (
          <span className="measure-label draw-measure" style={{ left: stroke.points[2], top: stroke.points[3], fontSize: 15 / camera.scale }}>
            {stroke.shape === "circle" ? "radius " : ""}
            {distanceLabel({ x: stroke.points[0], y: stroke.points[1] }, { x: stroke.points[2], y: stroke.points[3] })}
          </span>
        ) : null}
        {found
          ? (() => {
              const token = tokens.find((item) => item.id === found.id);
              return token ? <div key={found.at} className="found-ring" style={{ left: token.x, top: token.y, width: size * 3, height: size * 3 }} /> : null;
            })()
          : null}
        {/* A ping: a bright dot in the person's colour, three rings going out from it and a
            beam of light, never smaller on screen than about 180 px however far out the map is. */}
        {/* Range lines: from each creature to each of its targets, an arrow in the attacker's colour and
            the distance between them by the table's measuring rule (height counts, big creatures from their edges). */}
        {targetLinks.length ? (
          <svg className="overlay target-lines" width={frame.worldWidth} height={frame.worldHeight} viewBox={`0 0 ${frame.worldWidth} ${frame.worldHeight}`} aria-label="Range to targets">
            {targetLinks.map((link) => {
              const from = tokens.find((item) => item.id === link.from);
              const to = tokens.find((item) => item.id === link.to);
              if (!from || !to) return null;
              const length = Math.hypot(to.x - from.x, to.y - from.y);
              if (length < 1) return null;
              const ux = (to.x - from.x) / length;
              const uy = (to.y - from.y) / length;
              const startGap = (from.squares * tokenUnit) / 2;
              const endGap = (to.squares * tokenUnit) / 2 + Math.max(2, 3 / camera.scale);
              if (length <= startGap + endGap) return null;
              const x1 = from.x + ux * startGap;
              const y1 = from.y + uy * startGap;
              const x2 = to.x - ux * endGap;
              const y2 = to.y - uy * endGap;
              const line = Math.max(2.5, 3.5 / camera.scale);
              const head = Math.max(12, 16 / camera.scale);
              const per = Number(scene.grid.distance) > 0 ? Number(scene.grid.distance) : 5;
              // Edge to edge for creatures bigger than a square (5E's reach and range).
              const centres = gridDistance3(scene, from, to, diagonalRule(diagonal), (to.elevation ?? 0) - (from.elevation ?? 0));
              const feet = Math.max(per, Math.round((centres - ((from.squares - 1) / 2 + (to.squares - 1) / 2) * per) * 10) / 10);
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              const font = Math.max(13, 15 / camera.scale);
              // Within its weapons' normal range, at long range, or beyond them all (when its record says).
              const band = rangeBand(link.ranges ?? null, feet);
              return (
                <g key={`${link.from}-${link.to}`} className={`target-line${band === "out" ? " out-of-range" : band === "long" ? " long-range" : ""}`} data-range={band} data-target-line={`${link.from}>${link.to}`} data-distance={feet} style={{ color: link.color }}>
                  <line x1={x1} y1={y1} x2={x2 - ux * head * 0.8} y2={y2 - uy * head * 0.8} stroke="rgba(0,0,0,0.55)" strokeWidth={line + 3 / camera.scale} strokeLinecap="round" />
                  <line x1={x1} y1={y1} x2={x2 - ux * head * 0.8} y2={y2 - uy * head * 0.8} stroke="currentColor" strokeWidth={line} strokeLinecap="round" strokeDasharray={`${line * 4} ${line * 2.5}`} />
                  <polygon points={`${x2},${y2} ${x2 - ux * head - uy * head * 0.55},${y2 - uy * head + ux * head * 0.55} ${x2 - ux * head + uy * head * 0.55},${y2 - uy * head - ux * head * 0.55}`} fill="currentColor" stroke="rgba(0,0,0,0.6)" strokeWidth={Math.max(1, 1.5 / camera.scale)} />
                  <text x={midX} y={midY} dy={-font * 0.6} textAnchor="middle" className="target-line-label" style={{ fontSize: font }}>
                    {feet} {units}
                    {band === "out" ? ` · out of range (${link.ranges?.long})` : band === "long" ? ` · long range` : ""}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : null}
        {bubbles.map((item) => {
          const token = tokens.find((candidate) => candidate.recordId === item.recordId);
          if (!token) return null;
          const span = token.squares * tokenUnit;
          return (
            <div key={item.id} className={`token-bubble ${item.kind}`} data-bubble={token.id} style={{ left: token.x, top: token.y - span / 2, fontSize: Math.max(13, 14 / camera.scale) }}>
              {item.kind === "emote" ? <em>{item.text}</em> : item.text}
            </div>
          );
        })}
        {floats.map((item) => {
          const token = tokens.find((candidate) => candidate.id === item.tokenId);
          if (!token) return null;
          const span = token.squares * tokenUnit;
          return (
            <div key={item.id} className={item.amount < 0 ? "token-float hurt" : "token-float healed"} data-float={item.tokenId} style={{ left: token.x, top: token.y - span / 2, fontSize: Math.max(18, (size * 0.42)) }} aria-hidden="true">
              {item.amount > 0 ? `+${item.amount}` : `−${-item.amount}`}
            </div>
          );
        })}
        {pings.map((item) => {
          const reach = Math.max(size * 3, 180 / camera.scale);
          return (
            <div key={item.id} className="ping" data-ping-from={item.from} style={{ left: item.x, top: item.y, width: reach, height: reach, ["--ping" as string]: item.color, ["--ping-line" as string]: `${Math.max(3, 5 / camera.scale)}px` }}>
              <i className="ping-beam" />
              <i className="ping-ring" />
              <i className="ping-ring" />
              <i className="ping-ring" />
              <i className="ping-dot" />
              <span style={{ fontSize: 15 / camera.scale }}>{item.from}</span>
            </div>
          );
        })}
        {vision ? (
          <FogOfWar width={frame.worldWidth} height={frame.worldHeight} softness={Math.max(4, size * 0.22)} explored={exploredPolygons} vision={vision} />
        ) : null}
      </div>

      <Suspense fallback={null}>
        <CombatVfxLayer
          camera={camera}
          sceneId={scene.id}
          gridSize={size}
          gridDistance={scene.grid.distance || 5}
          events={combatVfx}
          mapVfxProps={map.sceneId === scene.id ? (map.vfxProps ?? []) : []}
          vision={vision}
          tableOptions={combatVfxOptions}
          sampleOrigin={tokens[0] ? { x: tokens[0].x, y: tokens[0].y } : { x: frame.worldWidth * 0.38, y: frame.worldHeight * 0.5 }}
          sampleTarget={tokens[1] ? { x: tokens[1].x, y: tokens[1].y } : tokens[0] ? { x: tokens[0].x + size * 3, y: tokens[0].y } : { x: frame.worldWidth * 0.62, y: frame.worldHeight * 0.5 }}
        />
      </Suspense>
      {gm && editorOpen && editTab === "fx" && (map.vfxProps?.length ?? 0) > 0 ? (
        <svg
          className="overlay vfx-prop-handles"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 14 }}
          aria-label="Animated hazard handles"
        >
          {(map.vfxProps ?? []).map((prop) => {
            const x1 = camera.x + prop.x * camera.scale;
            const y1 = camera.y + prop.y * camera.scale;
            const x2 = prop.x2 !== undefined ? camera.x + prop.x2 * camera.scale : null;
            const y2 = prop.y2 !== undefined ? camera.y + prop.y2 * camera.scale : null;
            const sel = prop.id === selectedVfxProp;
            const startDrag = (end: 1 | 2) => (ev: React.PointerEvent) => {
              ev.preventDefault();
              ev.stopPropagation();
              setSelectedVfxProp(prop.id);
              const origX = end === 1 ? prop.x : (prop.x2 ?? prop.x);
              const origY = end === 1 ? prop.y : (prop.y2 ?? prop.y);
              vfxPropDrag.current = { id: prop.id, end, startX: ev.clientX, startY: ev.clientY, origX, origY };
              const onMove = (me: PointerEvent) => {
                const d = vfxPropDrag.current;
                if (!d) return;
                const nx = Math.round(d.origX + (me.clientX - d.startX) / Math.max(0.05, camera.scale));
                const ny = Math.round(d.origY + (me.clientY - d.startY) / Math.max(0.05, camera.scale));
                actions.fx?.("prop-update", { id: d.id, patch: d.end === 1 ? { x: nx, y: ny } : { x2: nx, y2: ny } });
              };
              const onUp = () => {
                vfxPropDrag.current = null;
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
              };
              window.addEventListener("pointermove", onMove);
              window.addEventListener("pointerup", onUp);
            };
            return (
              <g key={prop.id}>
                {x2 !== null && y2 !== null ? (
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={sel ? "#f0c96e" : "#6be0ff"} strokeWidth={1.8} strokeDasharray="5 4" opacity={0.85} />
                ) : null}
                <circle
                  cx={x1}
                  cy={y1}
                  r={sel ? 11 : 9}
                  fill={sel ? "#f0c96e" : "rgba(20,24,34,0.88)"}
                  stroke="#f0c96e"
                  strokeWidth={2.2}
                  style={{ pointerEvents: "auto", cursor: "grab" }}
                  data-vfx-handle={prop.id}
                  onPointerDown={startDrag(1)}
                >
                  <title>{`${prop.name || prop.kind} (drag to move)`}</title>
                </circle>
                {sel ? (
                  <text
                    x={x1 + 15}
                    y={y1 + 4}
                    fill="#f8e8b8"
                    stroke="rgba(10,12,18,0.92)"
                    strokeWidth={3.5}
                    paintOrder="stroke"
                    fontSize={12}
                    fontWeight={600}
                    style={{ pointerEvents: "none", userSelect: "none" }}
                  >
                    {prop.name || prop.kind}
                  </text>
                ) : null}
                {x2 !== null && y2 !== null ? (
                  <circle
                    cx={x2}
                    cy={y2}
                    r={sel ? 10 : 8}
                    fill={sel ? "#6be0ff" : "rgba(20,24,34,0.88)"}
                    stroke="#6be0ff"
                    strokeWidth={2.2}
                    style={{ pointerEvents: "auto", cursor: "grab" }}
                    data-vfx-handle-end={prop.id}
                    onPointerDown={startDrag(2)}
                  >
                    <title>{`${prop.name || prop.kind} — Post 2 (drag to move)`}</title>
                  </circle>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}

      {(() => {
        if (map.sceneId !== scene.id || (vision !== null && vision.length === 0)) return null;
        const activeFx = (map.fx ?? []).filter((layer) => layer.shown && (!layer.group || (map.groups ?? []).find((group) => group.name === layer.group)?.shown !== false));
        const hasSceneWeather = map.settings.weather.type !== "none";
        if (activeFx.length === 0 && !hasSceneWeather) return null;
        // Restrict every weather WebGL canvas strictly to the visible map bounds (clamped to the viewport)
        // so zero rain/clouds/snow spill into the void and zero GPU memory is wasted off-map.
        const box = vpSize.w > 0 && vpSize.h > 0 ? vpSize : (() => { const r = cssRect(viewport.current); return { w: r?.width ?? 0, h: r?.height ?? 0 }; })();
        const mapL = camera.x + backdrop.left * camera.scale;
        const mapT = camera.y + backdrop.top * camera.scale;
        const mapR = mapL + backdrop.width * camera.scale;
        const mapB = mapT + backdrop.height * camera.scale;
        const clipL = Math.max(0, Math.floor(mapL));
        const clipT = Math.max(0, Math.floor(mapT));
        const clipR = box.w > 0 ? Math.min(Math.ceil(box.w), Math.ceil(mapR)) : Math.ceil(mapR);
        const clipB = box.h > 0 ? Math.min(Math.ceil(box.h), Math.ceil(mapB)) : Math.ceil(mapB);
        const clipW = Math.max(0, clipR - clipL);
        const clipH = Math.max(0, clipB - clipT);
        if (clipW <= 0 || clipH <= 0) return null;
        // When LOS vision is active (player view or Play Test / Vision Preview), clip weather
        // strictly to the player's live vision polygons so rain/snow/lightning never renders over Fog of War.
        let visionClip: string | undefined;
        if (vision !== null) {
          const parts: string[] = [];
          for (const poly of vision) {
            if (!poly || poly.length < 6) continue;
            let d = `M${(camera.x + poly[0] * camera.scale).toFixed(1)} ${(camera.y + poly[1] * camera.scale).toFixed(1)}`;
            for (let i = 2; i + 1 < poly.length; i += 2) {
              d += ` L${(camera.x + poly[i] * camera.scale).toFixed(1)} ${(camera.y + poly[i + 1] * camera.scale).toFixed(1)}`;
            }
            parts.push(d + " Z");
          }
          if (!parts.length) return null;
          visionClip = `path("${parts.join(" ")}")`;
        }
        const weatherRect = { left: clipL, top: clipT, width: clipW, height: clipH };
        const localCam = { x: camera.x - clipL, y: camera.y - clipT, scale: camera.scale };
        return (
          <div className="weather-vision-clip" style={{ position: "absolute", inset: 0, zIndex: 7, pointerEvents: "none", ...(visionClip ? { clipPath: visionClip } : {}) }}>
            {activeFx.map((layer) => {
              const image = fxMasks.get(layer.id);
              const masked = image ? fxMaskStyle(image, frame.worldWidth, frame.worldHeight, localCam) : undefined;
              return (
                <Suspense key={layer.id} fallback={null}>
                  <Weather type={layer.type} intensity={layer.intensity} direction={layer.direction} amount={layer.amount} speed={layer.speed} camera={localCam} rect={weatherRect} mask={masked} />
                </Suspense>
              );
            })}
            {hasSceneWeather ? (
              <Suspense fallback={null}>
                <Weather type={map.settings.weather.type} intensity={map.settings.weather.intensity} direction={map.settings.weather.direction} camera={localCam} rect={weatherRect} />
              </Suspense>
            ) : null}
          </div>
        );
      })()}

      {menu
        ? (() => {
            const token = tokens.find((item) => item.id === menu.id);
            if (!token) return null;
            if (!menu.full) {
              const cellDistance = scene.grid.distance > 0 ? scene.grid.distance : 5;
              return (
                <TokenHud
                  token={token}
                  left={token.x * camera.scale + camera.x}
                  top={token.y * camera.scale + camera.y}
                  size={token.squares * tokenUnit * camera.scale}
                  gm={gm}
                  entryId={entryFor(token)?.id ?? null}
                  group={groupOf(token)}
                  entryOf={(item) => entryFor(item)?.id ?? null}
                  targeted={targeted.includes(token.id)}
                  units={units}
                  cellDist={cellDistance}
                  actions={actions}
                  onMore={() => setMenu({ ...menu, full: true })}
                  onClose={() => setMenu(null)}
                  onSheet={token.recordId && (gm || token.mine) ? () => openTokenRecord(token) : null}
                  whisperTo={whisperTarget(token)}
                  onWhisper={startWhisper}
                  onAct={actOn(token)}
                />
              );
            }
            const vw = cssRect(viewport.current)?.width ?? 900;
            const vh = cssRect(viewport.current)?.height ?? 700;
            const mLeft = Math.max(8, Math.min(menu.left, vw - 250));
            const mTop = Math.max(8, Math.min(menu.top, vh - 340));
            const cellDist = scene.grid.distance > 0 ? scene.grid.distance : 5;
            return (
              <div className="token-menu" role="menu" style={{ left: mLeft, top: mTop }} onPointerDown={(event) => event.stopPropagation()}>
                <strong>{token.name}</strong>
                <label className="token-menu-row">
                  Light
                  <select
                    value={token.light ? Object.entries(LIGHT_PRESETS).find(([, preset]) => preset.name === token.light?.name)?.[0] ?? "custom" : "none"}
                    onChange={(event) => actions.updateToken(token.id, { light: event.target.value })}
                  >
                    <option value="none">None</option>
                    {Object.entries(LIGHT_PRESETS).map(([key, preset]) => (
                      <option key={key} value={key}>
                        {preset.name} ({preset.bright * cellDist}/{preset.dim * cellDist} {units})
                      </option>
                    ))}
                    {token.light && !Object.values(LIGHT_PRESETS).some((preset) => preset.name === token.light?.name) ? <option value="custom">{token.light.name}</option> : null}
                  </select>
                </label>
                {gm ? (
                  <label className="token-menu-row">
                    Sees in the dark
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={token.vision ?? token.seesFt}
                      onChange={(event) => actions.updateToken(token.id, { vision: event.target.value === "" ? null : Number(event.target.value) })}
                      style={{ width: "4.5rem" }}
                    />
                    ft
                  </label>
                ) : null}
                <TokenMenuExtras session={actions as unknown as Session} token={token} gm={gm} recordSenses={String((records.find((record) => record.id === token.recordId)?.data as { senses?: unknown } | undefined)?.senses ?? "")} units={units} update={(patch) => actions.updateToken(token.id, patch)} undo={actions.undoMove ? () => actions.undoMove?.(token.id) : undefined} />
                {gm ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      actions.ct("add", token.recordId ? { recordId: token.recordId } : { entry: { name: token.name, faction: token.faction === "none" ? "foe" : token.faction, hp: 1, ac: 10, tokenId: token.id } });
                      setMenu(null);
                    }}
                  >
                    Add to combat
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    actions.ct("target", { tokenId: token.id });
                    setMenu(null);
                  }}
                >
                  {targeted.includes(token.id) ? "Drop target" : "Target (Ctrl+click)"}
                </button>
                {gm || token.mine ? (
                  // Its effects (the buff bar): put out a torch, take one off, + puts one on.
                  <div className="token-menu-effects" role="group" aria-label={`${token.name}'s effects`}>
                    <BuffBar session={actions as unknown as Session} at={{ tokenId: token.id }} />
                  </div>
                ) : null}
                {gm ? (
                  <button type="button" role="menuitem" onClick={() => groupOf(token).forEach((item) => actions.updateToken(item.id, { hidden: !token.hidden }))}>
                    {token.hidden ? "Show to players" : "Hide from players"}
                  </button>
                ) : null}
                {gm ? (
                  <div className="token-menu-row">
                    Size
                    {[1, 2, 3, 4].map((squares) => (
                      <button key={squares} type="button" aria-pressed={token.squares === squares} onClick={() => groupOf(token).forEach((item) => actions.updateToken(item.id, { squares }))}>
                        {squares}
                      </button>
                    ))}
                    {/* Any size in squares (a tiny creature's half, a gargantuan's 6 or more). */}
                    <input
                      key={`size-${token.id}-${token.squares}`}
                      type="number"
                      min={0.25}
                      max={50}
                      step={0.25}
                      defaultValue={token.squares}
                      aria-label="Size in squares"
                      title="Any size in squares (0.25 to 50)"
                      data-token-size
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
                      }}
                      onBlur={(event) => {
                        const squares = Number(event.currentTarget.value);
                        if (Number.isFinite(squares) && squares >= 0.25 && squares <= 50 && squares !== token.squares) groupOf(token).forEach((item) => actions.updateToken(item.id, { squares }));
                      }}
                    />
                  </div>
                ) : null}
                {gm ? (
                  <div className="token-menu-row">
                    {(["friend", "neutral", "foe"] as const).map((faction) => (
                      <button key={faction} type="button" aria-pressed={token.faction === faction} onClick={() => groupOf(token).forEach((item) => actions.updateToken(item.id, { faction }))}>
                        {faction}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    for (const item of groupOf(token)) actions.removeToken(item.id);
                    setPicked([]);
                    setMenu(null);
                  }}
                >
                  {groupOf(token).length > 1 ? `Remove ${groupOf(token).length} from map` : "Remove from map"}
                </button>
              </div>
            );
          })()
        : null}

      {doorMenu && gm
        ? (() => {
            const door = map.doors.find((item) => item.id === doorMenu.id);
            if (!door) return null;
            const vw = cssRect(viewport.current)?.width ?? 900;
            const vh = cssRect(viewport.current)?.height ?? 700;
            const dLeft = Math.max(8, Math.min(doorMenu.left, vw - 260));
            const dTop = Math.max(8, Math.min(doorMenu.top, vh - 280));
            return <DoorMenu door={door} left={dLeft} top={dTop} list={actions.soundList} setDoor={actions.setDoor} setKind={actions.setDoorKind} setSounds={actions.setDoorSounds} setFound={actions.doorFound} onClose={() => setDoorMenu(null)} />;
          })()
        : null}

      {lightMenu
        ? (() => {
            const light = map.sceneLights.find((item) => item.id === lightMenu.id);
            if (!light) return null;
            const vw = cssRect(viewport.current)?.width ?? 900;
            const vh = cssRect(viewport.current)?.height ?? 700;
            const lLeft = Math.max(8, Math.min(lightMenu.left, vw - 250));
            const lTop = Math.max(8, Math.min(lightMenu.top, vh - 300));
            return (
              <div className="token-menu" role="menu" style={{ left: lLeft, top: lTop }} onPointerDown={(event) => event.stopPropagation()}>
                <strong>{light.name || (light.preset ? LIGHT_PRESETS[light.preset as keyof typeof LIGHT_PRESETS]?.name : "") || "Light"}</strong>
                <button
                  type="button"
                  onClick={() => {
                    setEditorOpen(true);
                    setEditTab("lights");
                    setSelectedLight(light.id);
                    setLightMenu(null);
                  }}
                >
                  Edit in Map Editor
                </button>
                <label className="token-menu-row">
                  Bright
                  <input type="number" min={0} step={5} value={light.bright} onChange={(event) => actions.updateLight(light.id, { bright: Number(event.target.value) })} style={{ width: "4.5rem" }} />
                  {units}
                </label>
                <label className="token-menu-row">
                  Dim
                  <input type="number" min={0} step={5} value={light.dim} onChange={(event) => actions.updateLight(light.id, { dim: Number(event.target.value) })} style={{ width: "4.5rem" }} />
                  {units}
                </label>
                <label className="token-menu-row">
                  Colour
                  <input type="color" value={light.color.slice(0, 7)} onChange={(event) => actions.updateLight(light.id, { color: event.target.value })} />
                </label>
                <button type="button" onClick={() => actions.updateLight(light.id, { on: !light.on })}>
                  {light.on ? "Turn off" : "Turn on"}
                </button>
                <button type="button" onClick={() => actions.updateLight(light.id, { hidden: !light.hidden })}>
                  {light.hidden ? "Let players see it" : "Hide from players"}
                </button>
                <button type="button" data-action="light-darkness" aria-pressed={Boolean(light.darkness)} onClick={() => actions.updateLight(light.id, { darkness: !light.darkness })} title="Magical darkness (the Darkness spell): nothing in it is lit or seen by darkvision; truesight, Devil's Sight and blindsight see in it">
                  {light.darkness ? "Make it light again" : "Make it magical darkness"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    actions.removeLight(light.id);
                    setLightMenu(null);
                  }}
                >
                  Remove light
                </button>
                <button type="button" onClick={() => setLightMenu(null)}>
                  Done
                </button>
              </div>
            );
          })()
        : null}

      {settingsOpen && (gm || gmSeat) ? (
        <SceneSettings
          map={map}
          calendar={calendar}
          gridDefaults={{ alpha: scene.grid.alpha, color: scene.grid.color }}
          onSettings={actions.updateSettings}
          onSight={actions.setSight}
          onLocked={actions.setLocked}
          onResetExplored={actions.resetExplored}
          onClose={() => setSettingsOpen(false)}
        >
          <MapSoundsPanel sounds={map.mapSounds ?? []} units={units} list={actions.soundList} act={actions.mapSound} viewCenter={viewCenter} />
        </SceneSettings>
      ) : null}

      {placeable.length > 0 || mine.length > 0 ? (
        <aside className={trayOpen ? "token-tray" : "token-tray closed"} onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" className="tray-toggle" onClick={() => setTrayOpen(!trayOpen)} aria-expanded={trayOpen}>
            {trayOpen ? "Tokens ▾" : "Tokens ▸"}
          </button>
          {trayOpen ? (
            <>
              <ul>
                {placeable.map((record) => {
                  const onMap = tokens.find((token) => token.recordId === record.id);
                  const canPlace = gm || record.owner !== "";
                  return (
                    <li
                      key={record.id}
                      data-tray={record.id}
                      draggable={canPlace && !onMap}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("application/x-kraken-record", record.id);
                        event.dataTransfer.effectAllowed = "copy";
                      }}
                      title={onMap ? "On the map: click to find it" : "Drag onto the map, or click to place it in the middle of the view"}
                      onClick={() => {
                        if (onMap) lookAt(onMap);
                        else {
                          const center = viewCenter();
                          actions.placeToken(record.id, center?.x, center?.y);
                        }
                      }}
                    >
                      <TrayFace url={actions.recordArtUrl?.(record.id) ?? ""} name={record.name} />
                      <span className="tray-name">{record.name}</span>
                      <span className="tray-state">{onMap ? "on map" : "place"}</span>
                    </li>
                  );
                })}
              </ul>
              {gm ? (
                <button
                  type="button"
                  className="tray-add"
                  onClick={async () => {
                    const name = await askText("Token name", "Monster");
                    const center = viewCenter();
                    if (name) actions.placeToken(null, center?.x, center?.y, name);
                  }}
                >
                  Add a token
                </button>
              ) : null}
            </>
          ) : null}
        </aside>
      ) : null}

      <ReadAloudBubble now={readAloud} onDone={onReadAloudDone} />
      <HeadTools slot={headSlot}>
        <div className="map-corner" role="toolbar" aria-label="Image">
        {gm ? (
          <button type="button" className={editorOpen ? "tool on" : "tool"} data-action="map-editor" aria-pressed={editorOpen} aria-label={editorOpen ? "Unlocked: editing. Lock it" : "Locked. Unlock to edit"} title={editorOpen ? "Unlocked: editing (line of sight, doors, windows, lights, masks, paint, text, grid, weather). Lock it to play." : "Locked: playing. Unlock to edit it: walls, doors, lights, paint and more, the same image wherever it is opened."} onClick={() => setEditorOpen(!editorOpen)}>
            <Icon name={editorOpen ? "unlock" : "lock"} />
          </button>
        ) : null}
        {gmSeat ? (
            <button
            type="button"
            className={map.previewing ? "tool on" : "tool"}
            data-action="vision-preview"
            aria-pressed={Boolean(map.previewing)}
            aria-label="Player vision preview"
            title={map.previewing ? "Player vision preview on: you see what the players see (click any token to see through its eyes alone, or click empty ground for the whole party). Click to return to the GM view." : "Player vision preview: see what the players see (click any token to see through its eyes)"}
            onClick={() => actions.visionPreview?.(!map.previewing, !map.previewing && selected ? selected : "")}
          >
            <Icon name="eye" />
          </button>
        ) : null}
        <button type="button" className={stripOpen ? "tool on" : "tool"} data-action="map-tools" aria-pressed={stripOpen} aria-label="Tools" title={stripOpen ? "Hide the tools (the picture alone)" : "Show the tools: zoom to fit, navigation, draw, erase, ping" + (gm || gmSeat ? ", player vision preview, pins, lighting, lock movement" : "")} onClick={() => setStripOpen(!stripOpen)}>
          <Icon name="sliders" />
        </button>
      </div>
      </HeadTools>
      {navOpen ? (
        <div className="map-nav" role="group" aria-label="Navigation">
          <button type="button" className="tool" aria-label="Zoom in" onClick={() => zoomAboutCenter(1.25)}>
            <Icon name="zoom-in" size={16} />
          </button>
          <button type="button" className="tool" aria-label="Pan up" data-nav="up" onClick={() => panBy(0, -1)}>
            ▲
          </button>
          <button type="button" className="tool" aria-label="Zoom out" onClick={() => zoomAboutCenter(1 / 1.25)}>
            <Icon name="zoom-out" size={16} />
          </button>
          <button type="button" className="tool" aria-label="Pan left" data-nav="left" onClick={() => panBy(-1, 0)}>
            ◀
          </button>
          <button type="button" className="tool" aria-label="Pan down" data-nav="down" onClick={() => panBy(0, 1)}>
            ▼
          </button>
          <button type="button" className="tool" aria-label="Pan right" data-nav="right" onClick={() => panBy(1, 0)}>
            ▶
          </button>
        </div>
      ) : null}
      <HeadTools slot={headSlot}>
      {stripOpen ? (
      <div className="map-controls map-toolbar" role="toolbar" aria-label="Map tools">
        <div className="tool-group">
          <button type="button" className="tool" onClick={() => zoomAboutCenter(1 / 1.25)} aria-label="Zoom out" title="Zoom out">
            <Icon name="zoom-out" />
          </button>
          <span className="zoom-readout">{Math.round(camera.scale * 100)}%</span>
          <button type="button" className="tool" onClick={() => zoomAboutCenter(1.25)} aria-label="Zoom in" title="Zoom in">
            <Icon name="zoom-in" />
          </button>
          <button type="button" className="tool" onClick={fit} aria-label="Fit" title="See the whole map">
            <Icon name="fit" />
          </button>
          <button type="button" className={navOpen ? "tool on" : "tool"} data-action="map-nav" aria-pressed={navOpen} aria-label="Navigation" title="Navigation: buttons to pan and zoom (without the mouse)" onClick={() => (setNavOpen(!navOpen), keepFlag("kraken-map-nav", !navOpen))}>
            <Icon name="nav" />
          </button>
          <button type="button" className="tool find" data-action="find-token" onClick={findMine} aria-label={gm ? "Find the selected token" : "Find my token"} title={gm ? "Centre and zoom on the selected token" : "Where am I? Centre and zoom on my token"}>
            <Icon name="locate" />
          </button>
          {canPull ? (
            <button type="button" className="tool" data-action="pull-view" onClick={() => pullHere()} aria-label="Pull players to my view" title="Pull players to my view: every player's map glides to what you see now (Shift+click with the ping tool pulls them to that spot)">
              <Icon name="players" />
            </button>
          ) : null}
        </div>
        <div className="tool-group" role="radiogroup" aria-label="What a drag does">
          {(
            [
              ["pan", "hand", "Move the map (drag)"],
              ["ping", "ping", "Ping: click to show everyone a spot, in your colour"],
              ["draw", "pen", "Draw on the map, for everyone"],
              ["erase", "eraser", gm ? "Rub out a line (any)" : "Rub out one of your lines"],
              ["target", "target", GM("Target mode: click a creature to target it (or not), drag a box to target every creature in it (Shift adds); with the selected creature, else yours (the GM's: whose turn it is)")],
              ["template", "template", "Area template: pick a shape and drag it out on the map; creatures inside become your targets"],
            ] as const
          ).map(([id, icon, title]) => (
            <button key={id} type="button" className={tool === id ? "tool on" : "tool"} role="radio" aria-checked={tool === id} aria-label={title} title={id === "draw" && !gm && map.settings?.playerDrawing === false ? "Drawing is off on this map (the GM's)" : title} data-tool={id} disabled={id === "draw" && !gm && map.settings?.playerDrawing === false} onClick={() => {
              setTool(id);
              if (id !== "pan") {
                setEditTool(null);
                setPending([]);
              }
            }}>
              <Icon name={icon} />
            </button>
          ))}

          {tool === "template" ? (
            <span className="draw-shapes" role="radiogroup" aria-label="Template shape">
              {(
                [
                  ["circle", "Circle (a sphere, a radius): drag from its centre", "M10 3a7 7 0 1 0 .01 0Z"],
                  ["cone", "Cone: drag from its point the way it goes", "M3 10 17 4v12Z"],
                  ["line", "Line (5 feet wide): drag from where it starts", "M3 9h14v2H3Z"],
                  ["square", "Square (a cube): drag from its centre", "M4 4h12v12H4z"],
                ] as const
              ).map(([id, name, glyph]) => (
                <button key={id} type="button" role="radio" aria-checked={tplShape === id} className={tplShape === id ? "tool on" : "tool"} title={name} aria-label={name.split(":")[0]} data-template-shape={id} onClick={() => setTplShape(id)}>
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                    <path d={glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                </button>
              ))}
              {(gm || gmSeat) && (map.templates?.length ?? 0) > 0 ? (
                <button type="button" className="tool" data-action="clear-templates" aria-label="Clear every template" title="Clear every template on this map" onClick={() => actions.template?.("clear")}>
                  <Icon name="trash" />
                </button>
              ) : null}
            </span>
          ) : null}
          {tool === "draw" ? (
            <span className="draw-shapes" role="radiogroup" aria-label="What to draw">
              {DRAW_SHAPES.map((item) => (
                <button key={item.id} type="button" role="radio" aria-checked={drawShape === item.id} className={drawShape === item.id ? "tool on" : "tool"} title={item.name} aria-label={item.name} data-draw-shape={item.id} onClick={() => {
                  setDrawShape(item.id);
                  try {
                    window.localStorage.setItem("kraken-draw-shape", item.id);
                  } catch {
                    /* this visit only */
                  }
                }}>
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                    <path d={item.glyph} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ))}
              <button type="button" className={fadeMode ? "tool on" : "tool"} aria-pressed={fadeMode} data-action="pointer-mode" title={fadeMode ? "Pointer: what you draw now fades after a few seconds (click: drawings that stay)" : "Drawings stay (click: a pointer that fades after a few seconds)"} aria-label="Pointer (fades)" onClick={() => setFadeMode((on) => !on)}>
                <Icon name="target" size={16} />
              </button>
            </span>
          ) : null}
          {tool === "draw" ? (
            <span className="draw-colors" aria-label="Line colour">
              <button type="button" className={drawColor === null ? "swatch mine on" : "swatch mine"} title="Your own colour" aria-label="Your own colour" onClick={() => setDrawColor(null)}>
                ●
              </button>
              {DRAW_COLORS.map((color) => (
                <button key={color} type="button" className={drawColor === color ? "swatch on" : "swatch"} style={{ background: color }} aria-label={`Colour ${color}`} data-color={color} onClick={() => setDrawColor(color)} />
              ))}
            </span>
          ) : null}
          {gm && (map.deathMarkers?.length ?? 0) > 0 ? (
            <button type="button" className="tool" data-action="clear-death-markers" aria-label="Clear the death markers" title="Clear the death markers on this map (right-click one to remove just it)" onClick={() => actions.clearDeathMarkers?.()}>
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 3c-4 0-6 3-6 6 0 2 1 3 2 4v2h8v-2c1-1 2-2 2-4 0-3-2-6-6-6Zm-2.5 6a1.2 1.4 0 1 0 0.1 0Zm5 0a1.2 1.4 0 1 0 0.1 0ZM3 17l14-14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>
          ) : null}
          {gm && (map.drawings?.length ?? 0) > 0 ? (
            <button type="button" className="tool" data-action="clear-drawings" aria-label="Clear every drawing" title="Clear every drawing" onClick={actions.clearDrawings}>
              <Icon name="trash" />
            </button>
          ) : null}
        </div>
        <div className="tool-group" role="group" aria-label="Targeting">
          {(
            [
              ["target-friend", "target-faction", { faction: "friend" }, "Target all friendlies: every creature on your side on this map (yourself too)"],
              ["target-foe", "target-faction", { faction: "foe" }, "Target all foes: every creature on the other side on this map"],
              ["target-clear-friend", "clear-targets", { faction: "friend" }, "Clear friendly targets"],
              ["target-clear-foe", "clear-targets", { faction: "foe" }, "Clear enemy targets"],
              ["target-clear", "clear-targets", {}, "Clear all targets"],
            ] as const
          ).map(([icon, action, extra, title]) => (
            <button key={icon} type="button" className="tool" data-action={icon} aria-label={title.split(":")[0]} title={title} onClick={() => actions.ct(action, { id: targeterId(), ...extra })}>
              <Icon name={icon} />
            </button>
          ))}
        </div>
        {gm || gmSeat ? (
          <div className="tool-group">
            <button type="button" className="tool" data-action="map-share" aria-label="Share with players" title="Share with players: the map opens on every player's screen, even where it was closed" onClick={() => actions.shareMap?.()}>
              <Icon name="share" />
            </button>
            <ShareWith players={((actions as unknown as { players?: { name: string; role: string }[] }).players ?? []).filter((seat) => seat.role === "player").map((seat) => seat.name)} onShare={(to) => actions.shareMap?.(to)} />
            <button type="button" className={pinsShown ? "tool on" : "tool"} data-action="map-pins" aria-pressed={pinsShown} aria-label="Pins" title={pinsShown ? "Pins shown (the map's shortcuts to its story and encounters): click to hide them" : "Pins hidden: click to show the map's shortcuts"} onClick={() => (setPinsShown(!pinsShown), keepFlag("kraken-map-pins", !pinsShown))}>
              <Icon name="flag" />
            </button>
            <button type="button" className={settingsOpen ? "tool on" : "tool"} data-action="scene-settings" aria-pressed={settingsOpen} aria-label="Scene" onClick={() => setSettingsOpen(!settingsOpen)} title="Scene: lighting, players, grid and weather">
              <Icon name="settings" />
            </button>
            <button
              type="button"
              className="tool"
              data-action="add-light"
              aria-label="Add light"
              title="Put a torch-bright light in the middle of the view; drag it, right-click to change it"
              onClick={() => {
                const center = viewCenter();
                if (center) actions.placeLight({ x: center.x, y: center.y, preset: "torch", color: "#FFB347" });
              }}
            >
              <Icon name="sun" />
            </button>
            <button type="button" className={map.sight ? "tool on" : "tool"} data-action="sight" aria-pressed={map.sight} aria-label={map.sight ? "Line of sight on (click to reveal whole map)" : "Whole map revealed (click to restore line of sight)"} onClick={() => actions.setSight(!map.sight)} title={map.sight ? "Line of sight on: map stays black until tokens are placed, and players only see what their tokens see. Click to reveal the whole map to players." : "Whole map revealed to players: click to restore line of sight and blackout."}>
              {/* Walls, not an eye: the eye is the player vision preview (the map window's corner), a different thing. */}
              <Icon name="walls" />
            </button>
            <button type="button" className={map.locked ? "tool on" : "tool"} data-action="lock" aria-pressed={map.locked} aria-label={map.locked ? "Movement locked" : "Lock movement"} onClick={() => actions.setLocked(!map.locked)} title={map.locked ? "Movement locked: players cannot move their tokens (click to unlock)" : "Lock movement: click to prevent players from moving their tokens"}>
              <Icon name={map.locked ? "footprints-locked" : "footprints"} />
            </button>
          </div>
        ) : map.locked ? (
          <span className="lock-note" title={GM("The GM has locked token movement")}>
            <Icon name="lock" size={14} /> Movement locked
          </span>
        ) : null}
      </div>
      ) : null}
      </HeadTools>
      <EncounterPlacer worldAt={worldAt} gm={gmSeat} />
      {templateAsk ? (
        <p className="map-toast template-ask" role="status" data-template-ask={templateAsk.name}>
          {`${templateAsk.name}: click where its ${templateAsk.area.label ? templateAsk.area.label.toLowerCase() : "area"} goes (it points from your token where it starts from you). Everyone inside is its target. Escape or right-click: put it away.`}
        </p>
      ) : null}
      {hint ? (
        <p className="map-toast" role="status">
          {hint}
        </p>
      ) : null}
      {gmSeat && map.previewing ? (() => {
        const activeToken = map.previewTokenId ? map.tokens.find((token) => token.id === map.previewTokenId) ?? null : null;
        const senseLabel = activeToken ? (activeToken.senses?.trim() || (activeToken.seesFt > 0 ? `Darkvision ${activeToken.seesFt} ${units}` : "Normal sight")) : "";
        return (
          <div className="vision-preview-bar" role="status" data-vision-preview={activeToken ? activeToken.id : "party"}>
            <Icon name="eye" size={14} />
            {activeToken ? (
              <>
                <span>
                  Viewing as <strong>{activeToken.name}</strong>
                  <small className="vision-sense">{senseLabel}</small>
                </span>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setSelected(null);
                    actions.visionPreview?.(true, "");
                  }}
                >
                  All party
                </button>
              </>
            ) : (
              <span>Player vision (all party) · click a token to see through its eyes</span>
            )}
            <button type="button" className="ghost" onClick={() => actions.visionPreview?.(false)}>
              Exit
            </button>
          </div>
        );
      })() : null}
      {!gm && map.sceneId === scene.id && map.spoiled?.length ? (
        // C&C: bright light spoils deepvision and darkvision.
        <p className="map-chip spoiled" role="status" data-spoiled={map.spoiled.length}>
          Bright light spoils your {map.spoiled.length > 1 ? "tokens'" : ""} darkvision: you see only what the light shows.
        </p>
      ) : null}
      {!gm && !gmSeat && map.sight && !hasPlayerSight ? (
        <p className="map-chip map-blackout-hint" role="status">
          {placeable.length > 0 ? "Your token is not on this map yet. Open Tokens (top left) to place it, or wait for the GM." : GM("Waiting for the GM to place your token on the map.")}
        </p>
      ) : null}
      {gm && editorOpen && actions.wall && actions.mapUndo ? (
        <MapEditor
          map={map}
          calendar={calendar}
          tab={editTab}
          setTab={(next) => {
            setEditTab(next);
            setPending([]);
            setHover(null);
          }}
          tool={editTool}
          setTool={(next) => {
            setEditTool(next);
            setPending([]);
            if (next) setTool("pan");
            // A drawing tool lets go of the picked walls (else the next wall type picked would change them).
            if (next && next !== "select") setSelectedWalls([]);
            // Leaving Select and Box lets go of what they picked.
            if (next !== "pick" && next !== "marquee") setPicks(NO_PICKS);
          }}
          kind={wallKind}
          setKind={setWallKind}
          snap={gridSnap}
          setSnap={setGridSnap}
          gridLinked={gridLinked}
          setGridLinked={setGridLinked}
          pointSnap={pointSnap}
          setPointSnap={setPointSnap}
          selected={selectedWalls}
          setSelected={setSelectedWalls}
          picked={pickCount(picks)}
          clearPicks={() => setPicks(NO_PICKS)}
          nudgePicks={(dx, dy) => actions.wall?.("move-items", { ...picks, dx, dy })}
          selectedLight={selectedLight}
          setSelectedLight={setSelectedLight}
          focusLight={(target) => {
            const element = viewport.current;
            if (!element) return;
            setCamera((current) => centeredOn(cssRect(element), target, Math.max(current.scale, PLAYER_SQUARE_PX / size)));
          }}
          lightPreset={lightPreset}
          setLightPreset={setLightPreset}
          lightStartOff={lightStartOff}
          setLightStartOff={setLightStartOff}
          gridScene={scene.baseGrid ?? sceneIn.grid}
          maskMode={maskMode}
          setMaskMode={setMaskMode}
          maskBrush={maskBrush}
          setMaskBrush={setMaskBrush}
          labelStyle={labelStyle}
          setLabelStyle={setLabelStyle}
          paintStyle={paintStyle}
          setPaintStyle={setPaintStyle}
          selectedFx={selectedFx}
          setSelectedFx={setSelectedFx}
          selectedVfxProp={selectedVfxProp}
          setSelectedVfxProp={setSelectedVfxProp}
          fxBrush={fxBrush}
          setFxBrush={setFxBrush}
          selectedTile={selectedTile}
          setSelectedTile={setSelectedTile}
          viewCenter={() => viewCenter()}
          tilePictures={(refresh) => (actions.decalList ? actions.decalList("tile", refresh) : Promise.resolve([]))}
          tileUrl={(id) => (actions.decalUrl ? actions.decalUrl(id, "tile") : "")}
          regionDraft={regionDraft}
          setRegionDraft={setRegionDraft}
          selectedLabel={selectedLabel}
          actions={{ tile: actions.tile ?? (() => undefined), fx: actions.fx ?? (() => undefined), clearDrawings: actions.clearDrawings, label: actions.label ?? (() => undefined), mapGroup: actions.mapGroup ?? (() => undefined), mask: actions.mask ?? (() => undefined), wall: actions.wall, setDoor: actions.setDoor, setDoorKind: actions.setDoorKind ?? (() => undefined), region: actions.region, mapUndo: actions.mapUndo, updateSettings: actions.updateSettings, updateLight: actions.updateLight, removeLight: actions.removeLight }}
          onClose={() => setEditorOpen(false)}
          summary={<SceneLegend walls={wallsShown} lights={map.lights} tokens={(map.tokens.length ? map.tokens : scene.tokens) as OverlayToken[]} markers={scene.markers} regions={scene.regions} />}
        />
      ) : null}
      {gm || gmSeat ? (
        <MoveApprovals
          requests={map.moveRequests}
          approve={actions.approveMoves}
          onFocus={(point) => {
            const rect = viewport.current ? cssRect(viewport.current) : null;
            if (rect) setCamera((current) => centeredOn(rect, point, current.scale));
          }}
        />
      ) : null}
      {gm ? <TrapsSprung held={map.held} act={actions.trap} /> : null}
      {notice ? (
        <p className="map-toast" role="status">
          {notice}
        </p>
      ) : null}
      {pullWaiting ? (
        <p className="map-toast pull-toast" role="status" data-pull-waiting={pullWaiting.from}>
          {pullWaiting.from} is showing everyone a spot.{" "}
          <button type="button" className="ghost" data-action="pull-look" onClick={() => { setPullWaiting(null); glideTo(pullWaiting); }}>
            Look
          </button>{" "}
          <button type="button" className="ghost" aria-label="Not now" title="Not now" onClick={() => setPullWaiting(null)}>
            ×
          </button>
        </p>
      ) : null}
      <p className="map-hint">Drag to pan · wheel to zoom · right-drag to measure (left click or Space: a waypoint) · double-click (or the ping tool) to ping · Ctrl+click a token to target it{gm || mine.length > 0 ? " · arrows move the selected token · Space while dragging a token: a waypoint" : ""}</p>
      {imageFailed || !scene.imageUrl ? <p className="map-note">This scene has no background image.</p> : null}
    </div>
  );
}

// FG's share with chosen players: the map opens for those ticked alone (the others see none).
function ShareWith({ players, onShare }: { players: string[]; onShare: (to: string[]) => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  if (!players.length) return null;
  return (
    <details className="tool-share-with">
      <summary className="tool" aria-label="Share with chosen players" title="Share with chosen players">
        <Icon name="share" size={14} />
        <small>…</small>
      </summary>
      <div className="tool-share-list" role="group" aria-label="Share with">
        {players.map((name) => (
          <label key={name}>
            <input type="checkbox" checked={chosen.includes(name)} onChange={(event) => setChosen((list) => (event.target.checked ? [...list, name] : list.filter((item) => item !== name)))} /> {name}
          </label>
        ))}
        <button type="button" data-action="map-share-to" disabled={!chosen.length} onClick={(event) => {
          onShare(chosen);
          (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
        }}>
          Share with them
        </button>
      </div>
    </details>
  );
}
