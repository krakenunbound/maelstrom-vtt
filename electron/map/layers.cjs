const crypto = require("crypto");
const { text, num } = require("./values.cjs");

// A point within half a brush's width of its stroke (a line through points).
function nearStroke(x, y, points, half) {
  if (points.length === 2) return Math.hypot(x - points[0], y - points[1]) <= half;
  for (let index = 0; index + 3 < points.length; index += 2) {
    const [ax, ay, bx, by] = points.slice(index, index + 4);
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
    if (Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay))) <= half) return true;
  }
  return false;
}

// FG's mask: a global mask over the picture and shapes, in order, that
// reveal it or hide it again. Points are scene pixels.
function cleanMask(raw) {
  const value = raw && typeof raw === "object" ? raw : {};
  const shapes = (Array.isArray(value.shapes) ? value.shapes : [])
    .map((shape) => {
      if (!shape || !Array.isArray(shape.points)) return null;
      const points = shape.points.slice(0, 2000).map(Number);
      // FG's freehand mask: a brush stroke (its line and width in pixels), else a shape (its corners).
      const width = Math.round(Math.min(2000, Math.max(0, num(shape.width, 0))));
      if (points.length < (width ? 2 : 6) || points.length % 2 || !points.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7)) return null;
      return { id: text(shape.id, "").slice(0, 40) || crypto.randomBytes(5).toString("hex"), mode: shape.mode === "hide" ? "hide" : "reveal", points: points.map((n) => Math.round(n * 10) / 10), ...(width ? { width } : {}) };
    })
    .filter(Boolean)
    .slice(-1000);
  return { on: Boolean(value.on), shapes };
}

const WEATHER = ["none", "rain", "storm", "snow", "blizzard", "fog", "clouds", "sandstorm", "embers", "ash", "leaves", "water"];

function cleanSettings(raw) {
  const value = raw && typeof raw === "object" ? raw : {};
  const grid = value.grid && typeof value.grid === "object" ? value.grid : {};
  const weather = value.weather && typeof value.weather === "object" ? value.weather : {};
  const nullable = (value, clean) => (value == null || value === "" ? null : clean(value));
  return {
    darkness: value.darkness == null ? null : Math.min(1, Math.max(0, num(value.darkness, 0))),
    // Sync outdoor lighting (darkness, tint, window sunlight) to the campaign's Game Calendar clock.
    clockLight: Boolean(value.clockLight),
    // Players may draw on this map (null: the map's own, FG's switch; else yes).
    playerDrawing: typeof value.playerDrawing === "boolean" ? value.playerDrawing : null,
    // FG's Grid tab (null: the scene's own).
    grid: {
      show: grid.show !== false,
      alpha: grid.alpha == null ? null : Math.min(1, Math.max(0, num(grid.alpha, 0.2))),
      color: grid.color == null ? null : text(grid.color, "#000000").slice(0, 16),
      type: ["square", "hexrow", "hexcol", "none"].includes(grid.type) ? grid.type : null,
      size: nullable(grid.size, (size) => Math.min(1000, Math.max(10, num(size, 100)))),
      // Width x Height unlinked: the cell's height (null: square, linked).
      sizeY: nullable(grid.sizeY, (size) => Math.min(1000, Math.max(10, num(size, 100)))),
      offsetX: nullable(grid.offsetX, (offset) => Math.min(1000, Math.max(-1000, Math.round(num(offset, 0) * 10) / 10))),
      offsetY: nullable(grid.offsetY, (offset) => Math.min(1000, Math.max(-1000, Math.round(num(offset, 0) * 10) / 10))),
      distance: nullable(grid.distance, (distance) => Math.min(1000, Math.max(0.1, num(distance, 5)))),
      units: grid.units == null ? null : text(grid.units, "ft").slice(0, 12),
      style: ["solid", "dashed", "dotted"].includes(grid.style) ? grid.style : "solid",
      thickness: Math.min(8, Math.max(1, Math.round(num(grid.thickness, 1)))),
    },
    weather: {
      type: WEATHER.includes(weather.type) ? weather.type : "none",
      intensity: Math.min(1, Math.max(0, num(weather.intensity, 0.5))),
      direction: ((num(weather.direction, 250) % 360) + 360) % 360,
    },
    // This scene's diagonal rule ("1", "1.5", "raw"); null: the campaign's.
    diagonal: ["1", "1.5", "raw"].includes(String(value.diagonal)) ? String(value.diagonal) : null,
  };
}

// A line drawn on a scene, for everyone: who drew it, its colour and width
// (scene pixels), and its points (x, y, x, y, ...).
// A death marker: where a creature died, its set (shared/map/deathMarkers.mjs), which of the set's pictures, turned and sized.
function cleanDeathMarker(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) return null;
  return {
    id: text(raw.id, "") || crypto.randomBytes(5).toString("hex"),
    x: Math.round(x),
    y: Math.round(y),
    set: text(raw.set, "blood-red").slice(0, 40),
    variant: Math.max(0, Math.min(63, Math.round(num(raw.variant, 0)))),
    rotation: Math.round(num(raw.rotation, 0)) % 360,
    size: Math.min(3, Math.max(0.5, num(raw.size, 1))),
    name: text(raw.name, "").slice(0, 60),
  };
}
const MAX_DEATH_MARKERS = 300;
const TWO_POINT = new Set(["line", "arrow", "rect", "ellipse", "circle", "cone"]);
// How long a pointer (a fading drawing) stays: FG's pointers last a few seconds.
const POINTER_MS = 6000;
function cleanDrawing(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.points)) return null;
  const points = raw.points.slice(0, 4000).map(Number);
  if (points.length < 4 || points.length % 2 || !points.every((value) => Number.isFinite(value) && Math.abs(value) < 1e7)) return null;
  const color = /^#[0-9a-f]{6}$/i.test(String(raw.color)) ? String(raw.color) : "#ffcc33";
  const line = { id: text(raw.id, "") || crypto.randomBytes(6).toString("hex"), by: text(raw.by, "").slice(0, 24), color, width: Math.min(80, Math.max(1, num(raw.width, 6))), points: points.map((value) => Math.round(value * 10) / 10) };
  // The GM's paint (FG's Paint tab, Foundry's drawings): a shape, a fill, an opacity, a group.
  const shape = ["free", "line", "arrow", "rect", "ellipse", "circle", "cone", "poly"].includes(raw.shape) ? raw.shape : "free";
  if (shape !== "free") line.shape = shape;
  // A two-point shape (a line, an arrow, a square, a circle from its centre, a cone from its point) keeps two points.
  if (TWO_POINT.has(shape)) line.points = line.points.slice(0, 4);
  if (raw.fill && /^#[0-9a-f]{6}$/i.test(String(raw.fill))) {
    line.fill = String(raw.fill);
    line.fillAlpha = Math.min(1, Math.max(0, num(raw.fillAlpha, 0.5)));
  }
  if (raw.alpha != null) line.alpha = Math.min(1, Math.max(0.05, num(raw.alpha, 1)));
  if (raw.group) line.group = text(raw.group, "").slice(0, 40);
  return line;
}

// An FX layer (FG's FX tab): rain, snow, fog... with FG's sliders (0..1) and
// a mask it fills (inside) or leaves (outside). players false: the GM's only.
// The mask is the GM's painted areas, as many as wanted: shapes (polygons:
// rectangles, corners clicked) and brush strokes (a line of points with a
// width), all together; soft: how far its edge fades, in map pixels.
const FX_TYPES = ["rain", "storm", "snow", "blizzard", "fog", "clouds", "sandstorm", "embers", "ash", "leaves", "water", "adjust_colors", "grayscale", "time_of_day"];
function cleanFx(raw) {
  if (!raw || typeof raw !== "object") return null;
  const unit = (value, fallback) => Math.min(1, Math.max(0, num(value, fallback)));
  const polygons = (Array.isArray(raw.mask?.polygons) ? raw.mask.polygons : [])
    .map((points) => (Array.isArray(points) ? points.slice(0, 2000).map(Number) : []))
    .filter((points) => points.length >= 6 && points.length % 2 === 0 && points.every(Number.isFinite))
    .slice(0, 200);
  const strokes = (Array.isArray(raw.mask?.strokes) ? raw.mask.strokes : [])
    .map((stroke) => ({ width: Math.round(Math.min(800, Math.max(4, num(stroke?.width, 60)))), points: Array.isArray(stroke?.points) ? stroke.points.slice(0, 4000).map((value) => Math.round(Number(value))) : [] }))
    .filter((stroke) => stroke.points.length >= 2 && stroke.points.length % 2 === 0 && stroke.points.every(Number.isFinite))
    .slice(0, 200);
  const painted = polygons.length > 0 || strokes.length > 0;
  return {
    id: text(raw.id, "").slice(0, 40) || `fx-${crypto.randomBytes(5).toString("hex")}`,
    name: text(raw.name, "").slice(0, 40),
    type: FX_TYPES.includes(raw.type) ? raw.type : "rain",
    amount: unit(raw.amount, 1),
    intensity: unit(raw.intensity, 0.5),
    speed: unit(raw.speed, 0.5),
    direction: ((num(raw.direction, 250) % 360) + 360) % 360,
    mask: { use: Boolean(raw.mask?.use), mode: raw.mask?.mode === "outside" ? "outside" : "inside", polygons, strokes, soft: Math.round(Math.min(200, Math.max(0, num(raw.mask?.soft, 12)))) },
    group: text(raw.group, "").slice(0, 40),
    players: raw.players !== false,
    shown: raw.shown !== false,
    ...(raw.red != null ? { red: unit(raw.red, 0.5) } : {}),
    ...(raw.green != null ? { green: unit(raw.green, 0.5) } : {}),
    ...(raw.blue != null ? { blue: unit(raw.blue, 0.5) } : {}),
    ...(raw.brightness != null ? { brightness: unit(raw.brightness, 0.5) } : {}),
    ...(raw.time != null ? { time: ((num(raw.time, 0.5) % 1) + 1) % 1 } : {}),
  };
}

// Placeable animated map hazards & environmental VFX props (rotating fire-spoke hubs,
// wall flame jets, floor/wall spike traps, electric arc posts, spinning saw blades,
// arcane portals, braziers, steam/poison vents, lava/acid geysers, magic rune circles).
const VFX_PROP_KINDS = new Set([
  "fire-wheel",
  "flame-jet",
  "spike-trap",
  "tesla-arc",
  "saw-blade",
  "portal",
  "brazier",
  "steam-vent",
  "geyser",
  "rune-circle",
]);
const VFX_PROP_PALETTES = new Set(["fire", "cold", "lightning", "acid", "poison", "necrotic", "radiant", "arcane", "steel", "steam"]);
const DEFAULT_PROP_PALETTE = {
  "fire-wheel": "fire",
  "flame-jet": "fire",
  "spike-trap": "steel",
  "tesla-arc": "lightning",
  "saw-blade": "steel",
  portal: "arcane",
  brazier: "fire",
  "steam-vent": "steam",
  geyser: "fire",
  "rune-circle": "arcane",
};

function cleanVfxProp(raw) {
  if (!raw || typeof raw !== "object") return null;
  const kind = VFX_PROP_KINDS.has(raw.kind) ? raw.kind : "fire-wheel";
  const x = Math.round(num(raw.x, 400));
  const y = Math.round(num(raw.y, 400));
  const radius = Math.round(Math.min(1800, Math.max(24, num(raw.radius, 140))));
  const hasEnd = Number.isFinite(Number(raw.x2)) && Number.isFinite(Number(raw.y2));
  const x2 = hasEnd ? Math.round(Number(raw.x2)) : x + Math.round(radius * 1.5);
  const y2 = hasEnd ? Math.round(Number(raw.y2)) : y;
  return {
    id: text(raw.id, "").slice(0, 40) || `vfxp-${crypto.randomBytes(5).toString("hex")}`,
    name: text(raw.name, "").slice(0, 50),
    kind,
    x,
    y,
    ...(kind === "tesla-arc" ? { x2, y2 } : {}),
    radius,
    angle: ((Math.round(num(raw.angle, 0)) % 360) + 360) % 360,
    speed: Math.round(Math.min(3, Math.max(0.1, num(raw.speed, 1))) * 100) / 100,
    spokes: Math.round(Math.min(8, Math.max(2, num(raw.spokes, 4)))),
    cycle: Boolean(raw.cycle),
    cycleSeconds: Math.round(Math.min(20, Math.max(1.2, num(raw.cycleSeconds, 4))) * 10) / 10,
    phase: Math.round(Math.min(1, Math.max(0, num(raw.phase, 0))) * 100) / 100,
    palette: VFX_PROP_PALETTES.has(raw.palette) ? raw.palette : DEFAULT_PROP_PALETTE[kind] || "fire",
    active: raw.active !== false,
    players: raw.players !== false,
  };
}

// An image layer (FG's image layers, Foundry's tiles): a picture from the
// tile library (lib/<file>) placed on the map, in scene pixels from its
// top-left corner, turned about its centre. level below: under the tokens
// (FG); above: over them (Foundry's overhead tiles: roofs, tree tops), faded
// on a seat's screen while one of its tokens is under it. The list's order is
// the drawing order: first at the bottom.
const MAX_TILES = 300;
function cleanTile(raw) {
  if (!raw || typeof raw !== "object") return null;
  const src = text(raw.src, "").slice(0, 300);
  const width = num(raw.width, 0);
  const height = num(raw.height, 0);
  if (!src || !(width > 0) || !(height > 0)) return null;
  return {
    id: text(raw.id, "").slice(0, 40) || `tile-${crypto.randomBytes(5).toString("hex")}`,
    name: text(raw.name, "").slice(0, 60),
    src,
    x: Math.round(num(raw.x, 0) * 10) / 10,
    y: Math.round(num(raw.y, 0) * 10) / 10,
    width: Math.min(40000, Math.round(width * 10) / 10),
    height: Math.min(40000, Math.round(height * 10) / 10),
    rotation: ((Math.round(num(raw.rotation, 0)) % 360) + 360) % 360,
    alpha: Math.min(1, Math.max(0, num(raw.alpha, 1))),
    flipX: Boolean(raw.flipX),
    flipY: Boolean(raw.flipY),
    level: raw.level === "above" ? "above" : "below",
    hidden: Boolean(raw.hidden),
    locked: Boolean(raw.locked),
    // Never dimmed by the darkness (FG's layer that ignores lights).
    unlit: Boolean(raw.unlit),
    group: text(raw.group, "").slice(0, 40),
    // Turning (degrees a second) or scrolling (a direction in degrees, a share of the tile a second): Tile Scroll's.
    ...(Number.isFinite(Number(raw.spin)) && Number(raw.spin) !== 0 ? { spin: Math.max(-720, Math.min(720, Number(raw.spin))) } : {}),
    ...(raw.scroll && Number(raw.scroll.speed) > 0 ? { scroll: { direction: ((num(raw.scroll.direction, 0) % 360) + 360) % 360, speed: Math.min(1, num(raw.scroll.speed, 0)) } } : {}),
  };
}

module.exports = { nearStroke, cleanMask, cleanSettings, cleanDeathMarker, MAX_DEATH_MARKERS, TWO_POINT, POINTER_MS, cleanDrawing, cleanFx, cleanVfxProp, MAX_TILES, cleanTile };
