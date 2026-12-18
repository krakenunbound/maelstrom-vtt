import { doorKindFromFoundry } from "../../shared/map/doors.mjs";
// Categories follow Foundry's Wall#getWallCategory order and colors.
export type WallCategory =
  | "blank"
  | "invisible"
  | "terrain"
  | "window"
  | "ethereal"
  | "door"
  | "secret"
  | "normal";

export type SceneWall = {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  light: number;
  sight: number;
  sound: number;
  move: number;
  dir: number;
  door: number;
  ds: number;
  // What the door is made of, from Foundry's door sound (shared/map/doors.mjs); absent when it names none of ours.
  doorKind?: string;
  // Foundry's proximity threshold for sight, in scene units (null: none).
  threshold: number | null;
  category: WallCategory;
};

export type SceneLight = {
  id: string;
  x: number;
  y: number;
  brightPx: number;
  dimPx: number;
  bright: number;
  dim: number;
  units: string;
  color: string;
  hidden: boolean;
  // Its animation, as the table draws one (Foundry's many, each as the nearest of the table's), and how fast (0..1).
  animation?: string;
  speed?: number;
};

// Foundry's light animations as the table's: torch and flame flicker, the pulsing kinds pulse, the swelling kinds
// (dome, emanation, sunburst, wave) swell, smoke and fog drift, ghostly lights fade, stars twinkle, colour cycles.
const LIGHT_ANIMATION: Record<string, string> = {
  torch: "torch", flame: "torch", flicker: "flicker", pulse: "pulse", energy: "pulse", hexa: "pulse", grid: "pulse", siren: "flash", revolving: "pulse", vortex: "pulse",
  dome: "wave", emanation: "wave", sunburst: "wave", wave: "wave", witchwave: "wave", fog: "fog", smokepatch: "fog", roiling: "fog", ghost: "ghost",
  starlight: "twinkle", fairy: "twinkle", chroma: "chroma", rainbowswirl: "chroma", radialrainbow: "chroma",
};

export type SceneToken = {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  disposition: number;
  hidden: boolean;
  imageName: string | null;
  image: Uint8Array | null;
};

export type SceneMarker = {
  id: string;
  x: number;
  y: number;
  text: string;
  kind: "note" | "trap";
};

export type SceneRegion = {
  id: string;
  name: string;
  trap: boolean;
  polygons: number[][];
  // What it does at the table (Foundry's behaviours or .kpack regions): a trap (Pause Game), a pit,
  // difficult terrain (Modify Movement Cost) or a teleport (Teleport Token).
  kind?: "trap" | "pit" | "difficult" | "teleport" | null;
  note?: string;
  cost?: number;
  // A teleport's destination (another region's name, same-scene {x, y}, or cross-floor {sceneId, x, y}) and behaviour options.
  to?: string | { sceneId?: string; x: number; y: number };
  teleport?: {
    scope?: "single" | "region" | "nearby";
    radius?: number;
    trigger?: "enter" | "door-close" | "manual";
    rotate?: 0 | 90 | 180 | 270;
    preserveRelative?: boolean;
    silent?: boolean;
    syncDoors?: boolean;
    clearFog?: boolean;
    blackoutSeconds?: number;
  };
};

export const CATEGORY_COLOR: Record<WallCategory, string> = {
  door: "#6666EE",
  ethereal: "#CA81FF",
  invisible: "#77E7E8",
  normal: "#FFFFBB",
  secret: "#A612D4",
  terrain: "#81B90C",
  window: "#C7D8FF",
  blank: "#555555",
};

export const CATEGORY_LABEL: Record<WallCategory, string> = {
  normal: "Walls",
  window: "Windows",
  invisible: "See-through",
  terrain: "Terrain",
  ethereal: "LOS only",
  door: "Doors",
  secret: "Secret doors",
  blank: "Blank",
};

export const CATEGORY_HINT: Record<WallCategory, string> = {
  normal: "Blocks sight and movement",
  window: "Sight depends on distance",
  invisible: "Sight passes, movement is blocked",
  terrain: "Limited sight",
  ethereal: "Blocks sight, movement passes",
  door: "Click to open or close",
  secret: "Hidden door. Click to open or close",
  blank: "Blocks nothing",
};

const SENSE_LABEL: Record<number, string> = {
  0: "passes",
  10: "limited",
  20: "blocked",
  30: "proximity",
  40: "distance",
};

export function classifyWall(wall: {
  sight: number;
  light: number;
  sound: number;
  move: number;
  door: number;
}): WallCategory {
  if (wall.sight === 0) return wall.light + wall.sound + wall.move === 0 ? "blank" : "invisible";
  if (wall.sight === 10) return "terrain";
  if (wall.sight === 30 || wall.sight === 40) return "window";
  if (wall.move === 0) return "ethereal";
  if (wall.door === 1) return "door";
  if (wall.door === 2) return "secret";
  return "normal";
}

export function wallStroke(category: WallCategory, doorState: number): string {
  if (category === "door") {
    if (doorState === 1) return "#66CC66";
    if (doorState === 2) return "#EE4444";
  }
  if (category === "secret") {
    if (doorState === 1) return "#7C1A9B";
    if (doorState === 2) return "#EE4444";
  }
  return CATEGORY_COLOR[category];
}

export function nextDoorState(doorState: number): number {
  return doorState === 1 ? 0 : 1;
}

export function senseLabel(value: number): string {
  return SENSE_LABEL[value] ?? String(value);
}

function doorWord(doorState: number): string {
  if (doorState === 1) return "open";
  if (doorState === 2) return "locked";
  return "closed";
}

export function wallTitle(wall: SceneWall, doorState: number): string {
  const senses = `Sight ${senseLabel(wall.sight)}, light ${senseLabel(wall.light)}, sound ${senseLabel(wall.sound)}, movement ${senseLabel(wall.move)}.`;
  if (wall.door === 2) return `${CATEGORY_LABEL[wall.category]}. ${senses} Secret door ${doorWord(doorState)}.`;
  if (wall.door === 1) return `${CATEGORY_LABEL[wall.category]}. ${senses} Door ${doorWord(doorState)}.`;
  return `${CATEGORY_LABEL[wall.category]}. ${senses}`;
}

export function countCategories(walls: SceneWall[]): Record<WallCategory, number> {
  const counts: Record<WallCategory, number> = {
    blank: 0,
    invisible: 0,
    terrain: 0,
    window: 0,
    ethereal: 0,
    door: 0,
    secret: 0,
    normal: 0,
  };
  for (const wall of walls) counts[wall.category] += 1;
  return counts;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function feetToPixels(feet: number, grid: { size: number; distance: number }): number {
  if (!(grid.distance > 0)) return 0;
  return (feet / grid.distance) * grid.size;
}

export function readWalls(value: unknown): SceneWall[] {
  if (!Array.isArray(value)) return [];
  const walls: SceneWall[] = [];
  for (const [index, entry] of value.entries()) {
    const wall = asRecord(entry);
    if (!wall) continue;
    const coords = Array.isArray(wall.c) ? wall.c.filter((item) => typeof item === "number") : [];
    if (coords.length < 4) continue;
    const sight = asNumber(wall.sight, 20);
    const light = asNumber(wall.light, 20);
    const sound = asNumber(wall.sound, 20);
    const move = asNumber(wall.move, 20);
    const door = asNumber(wall.door, 0);
    walls.push({
      id: asString(wall._id, `wall-${index}`),
      x1: coords[0] ?? 0,
      y1: coords[1] ?? 0,
      x2: coords[2] ?? 0,
      y2: coords[3] ?? 0,
      light,
      sight,
      sound,
      move,
      dir: asNumber(wall.dir, 0),
      door,
      ds: asNumber(wall.ds, 0),
      threshold: (() => {
        const value = asRecord(wall.threshold)?.sight;
        return typeof value === "number" && value > 0 ? value : null;
      })(),
      category: classifyWall({ sight, light, sound, move, door }),
      ...(door > 0 && doorKindFromFoundry(wall.doorSound) ? { doorKind: doorKindFromFoundry(wall.doorSound) } : {}),
    });
  }
  return walls;
}

export function readLights(
  value: unknown,
  grid: { size: number; distance: number; units: string },
): SceneLight[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    const light = asRecord(entry);
    if (!light) return [];
    const config = asRecord(light.config) ?? light;
    const bright = asNumber(config.bright, asNumber(light.bright, 0));
    const dim = asNumber(config.dim, asNumber(light.dim, 0));
    const colorValue = config.color ?? light.color;
    const color = typeof colorValue === "string" && colorValue.startsWith("#") ? colorValue : "#ffb347";
    return [
      {
        id: asString(light._id, `light-${index}`),
        x: asNumber(light.x, 0),
        y: asNumber(light.y, 0),
        bright,
        dim,
        brightPx: feetToPixels(bright, grid),
        dimPx: feetToPixels(dim, grid),
        units: grid.units,
        color,
        hidden: light.hidden === true,
        ...(() => {
          const animation = asRecord(config.animation);
          const type = LIGHT_ANIMATION[asString(animation?.type, "")];
          // Foundry's speed is 1 to 10.
          return type ? { animation: type, speed: Math.min(1, Math.max(0, (asNumber(animation?.speed, 5) - 1) / 9)) } : {};
        })(),
      },
    ];
  });
}

export function tokenImageName(value: unknown): string | null {
  const token = asRecord(value);
  if (!token) return null;
  const texture = asRecord(token.texture);
  const src = asString(texture?.src) || asString(token.img);
  return src || null;
}

export function readTokens(value: unknown, gridSize: number): SceneToken[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    const token = asRecord(entry);
    if (!token) return [];
    const imageName = tokenImageName(token);
    return [
      {
        id: asString(token._id, `token-${index}`),
        name: asString(token.name, "Creature"),
        x: asNumber(token.x, 0),
        y: asNumber(token.y, 0),
        width: asNumber(token.width, 1) * gridSize,
        height: asNumber(token.height, 1) * gridSize,
        disposition: asNumber(token.disposition, 0),
        hidden: token.hidden === true,
        imageName,
        image: null,
      },
    ];
  });
}

function isTrap(text: string): boolean {
  return /trap/i.test(text);
}

export function readMarkers(notes: unknown, drawings: unknown): SceneMarker[] {
  const markers: SceneMarker[] = [];
  if (Array.isArray(notes)) {
    for (const [index, entry] of notes.entries()) {
      const note = asRecord(entry);
      if (!note) continue;
      const text = asString(note.text) || asString(note.name) || "Note";
      markers.push({
        id: asString(note._id, `note-${index}`),
        x: asNumber(note.x, 0),
        y: asNumber(note.y, 0),
        text,
        kind: isTrap(text) ? "trap" : "note",
      });
    }
  }
  if (Array.isArray(drawings)) {
    for (const [index, entry] of drawings.entries()) {
      const drawing = asRecord(entry);
      if (!drawing) continue;
      const text = asString(drawing.text);
      if (!isTrap(text)) continue;
      markers.push({
        id: asString(drawing._id, `drawing-${index}`),
        x: asNumber(drawing.x, 0),
        y: asNumber(drawing.y, 0),
        text,
        kind: "trap",
      });
    }
  }
  return markers;
}

export function readRegions(value: unknown): SceneRegion[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    const region = asRecord(entry);
    if (!region) return [];
    const name = asString(region.name, "Region");
    const polygons: number[][] = [];
    if (Array.isArray(region.polygons)) {
      for (const poly of region.polygons) {
        const points = Array.isArray(poly) ? poly.filter((item): item is number => typeof item === "number") : [];
        if (points.length >= 6) polygons.push(points);
      }
    }
    if (Array.isArray(region.shapes)) {
      for (const shape of region.shapes) {
        const record = asRecord(shape);
        const points = Array.isArray(record?.points) ? record.points.filter((item) => typeof item === "number") : [];
        if (points.length >= 6) polygons.push(points);
        else if (record?.type === "rectangle") {
          const x = asNumber(record.x, 0);
          const y = asNumber(record.y, 0);
          const width = asNumber(record.width, 0);
          const height = asNumber(record.height, 0);
          if (width > 0 && height > 0) polygons.push([x, y, x + width, y, x + width, y + height, x, y + height]);
        }
      }
    }
    // Its explicit kind (.kpack) or behaviours (Foundry) say what it does; else its name.
    const rawKind = asString(region.kind, "");
    const explicitKind = rawKind === "trap" || rawKind === "pit" || rawKind === "difficult" || rawKind === "teleport" ? rawKind : null;
    const types = (Array.isArray(region.behaviors) ? region.behaviors : []).map((behavior) => asString(asRecord(behavior)?.type, "")).filter(Boolean);
    const kind = explicitKind ?? (types.includes("teleportToken") ? "teleport" : types.includes("pauseGame") ? (/pit/i.test(name) ? "pit" : "trap") : types.includes("modifyMovementCost") || /difficult/i.test(name) ? "difficult" : /pit/i.test(name) ? "pit" : isTrap(name) ? "trap" : null);
    const krakenFlags = asRecord(asRecord(region.flags)?.kraken);
    const rawTo = region.to ?? krakenFlags?.to;
    const toObj = asRecord(rawTo);
    const destination =
      typeof rawTo === "string" && rawTo.trim()
        ? { to: rawTo.trim() }
        : toObj && Number.isFinite(Number(toObj.x)) && Number.isFinite(Number(toObj.y))
          ? { to: { ...(typeof toObj.sceneId === "string" && toObj.sceneId ? { sceneId: toObj.sceneId } : {}), x: asNumber(toObj.x, 0), y: asNumber(toObj.y, 0) } }
          : {};
    const rawTp = asRecord(region.teleport) ?? asRecord(krakenFlags?.teleport);
    const teleportOpt = rawTp
      ? {
          teleport: {
            ...(rawTp.scope === "single" || rawTp.scope === "region" || rawTp.scope === "nearby" ? { scope: rawTp.scope as "single" | "region" | "nearby" } : {}),
            ...(typeof rawTp.radius === "number" && Number.isFinite(rawTp.radius) ? { radius: rawTp.radius } : {}),
            ...(rawTp.trigger === "enter" || rawTp.trigger === "door-close" || rawTp.trigger === "manual" ? { trigger: rawTp.trigger as "enter" | "door-close" | "manual" } : {}),
            ...(rawTp.rotate === 90 || rawTp.rotate === 180 || rawTp.rotate === 270 ? { rotate: rawTp.rotate as 90 | 180 | 270 } : {}),
            ...(rawTp.preserveRelative ? { preserveRelative: true } : {}),
            ...(rawTp.silent ? { silent: true } : {}),
            ...(rawTp.syncDoors ? { syncDoors: true } : {}),
            ...(rawTp.clearFog ? { clearFog: true } : {}),
            ...(typeof rawTp.blackoutSeconds === "number" && Number.isFinite(rawTp.blackoutSeconds) && rawTp.blackoutSeconds > 0 ? { blackoutSeconds: rawTp.blackoutSeconds } : {}),
          },
        }
      : {};
    const note = typeof region.note === "string" && region.note ? { note: region.note } : {};
    const cost = typeof region.cost === "number" && Number.isFinite(region.cost) ? { cost: region.cost } : {};
    return [{ id: asString(region._id ?? region.id, `region-${index}`), name, trap: Boolean(region.trap) || kind === "trap" || kind === "pit" || isTrap(name), polygons, kind, ...note, ...cost, ...destination, ...teleportOpt }];
  });
}

export function baseName(name: string): string {
  const parts = name.replaceAll("\\", "/").split("/");
  return parts[parts.length - 1] ?? name;
}
