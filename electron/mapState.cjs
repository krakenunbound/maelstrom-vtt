const path = require("path");
const crypto = require("crypto");
const { pathToFileURL } = require("url");

// The map side of the table, kept by the host: tokens on each scene, door
// states, and whether line of sight is on. Players are sent only what their
// tokens can see (FG with line of sight on): other tokens and doors outside
// their view stay on the host.

let geometry = null;
const geometryReady = import(pathToFileURL(path.join(__dirname, "..", "shared", "map", "geometry.mjs")).href).then((module) => {
  geometry = module;
  return module;
});

// Area templates and effects (shared/actions): which tokens a template covers,
// what effects show on a token and the light they shed.
let areas = null;
let effectsLib = null;
// The lights a character's equipped things shed (shared/bookkeeping), by its game's declaration.
let bookkeepingLib = null;
const actionsReady = Promise.all([
  import(pathToFileURL(path.join(__dirname, "..", "shared", "actions", "areas.mjs")).href).then((module) => (areas = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "actions", "effects.mjs")).href).then((module) => (effectsLib = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "bookkeeping", "bookkeeping.mjs")).href).then((module) => (bookkeepingLib = module)),
]);
// An effect, as the tracker keeps it (combat.cjs): a token not in the fight carries its own (a torch lit while exploring).
const { cleanEffect } = require("./combat.cjs");
const doorKinds = require("../shared/map/doors.mjs");
const lightingLib = require("../shared/map/lighting.mjs");
// The rulesets (an item's light by its game): required when first needed, never while combat.cjs's import() of the
// same modules runs (Node: "not yet fully loaded").
let registryCache = null;
const registryOf = () => {
  try {
    return (registryCache ??= require("../shared/rulesets/registry.mjs"));
  } catch {
    return null;
  }
};
const MAX_TEMPLATES = 60;

// FG's faction colours (ColorManager token faction defaults).
const FACTION_COLOR = { friend: "#56B33F", neutral: "#A6A6A6", foe: "#C23741", none: "#18A9D1" };
const FACTIONS = Object.keys(FACTION_COLOR);
const PLAYER_COLORS = ["#d2a15a", "#6cb6ff", "#e07a6a", "#81b90c", "#ca81ff", "#77e7e8", "#ffb347", "#f4f1ea"];
const MAX_TOKENS = 400;

function text(value, fallback) {
  const raw = typeof value === "string" ? value : value == null ? "" : String(value);
  const clean = raw.replace(/[\u0000-\u001f]/g, "").trim();
  return clean || fallback;
}

function num(value, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// A player's colour stays the same from session to session.
function playerColor(name) {
  let hash = 0;
  for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PLAYER_COLORS[hash % PLAYER_COLORS.length];
}

// A token a trap or pit holds (only that token: the others go on): the region, its name, and the save and
// damage rolled for it so far. Released by the GM (or when the trap's automation has applied it).
function heldOf(raw) {
  if (!raw || typeof raw !== "object" || !raw.region) return null;
  return {
    region: text(raw.region, "").slice(0, 64),
    name: text(raw.name, "Trap").slice(0, 120),
    at: Math.round(num(raw.at, 0)),
    ...(raw.save && typeof raw.save === "object" ? { save: { success: raw.save.success === null || raw.save.success === undefined ? null : Boolean(raw.save.success), total: Math.round(num(raw.save.total, 0)) } } : {}),
    ...(raw.damage && typeof raw.damage === "object" ? { damage: { total: Math.max(0, Math.round(num(raw.damage.total, 0))) } } : {}),
  };
}
function cleanToken(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    id: text(raw.id, "").slice(0, 40) || `t-${crypto.randomBytes(6).toString("hex")}`,
    recordId: raw.recordId ? text(raw.recordId, "").slice(0, 160) : null,
    ...(heldOf(raw.held) ? { held: heldOf(raw.held) } : {}),
    sourceId: raw.sourceId ? text(raw.sourceId, "").slice(0, 80) : null,
    name: text(raw.name, "Token").slice(0, 48),
    x,
    y,
    squares: Math.min(50, Math.max(0.25, num(raw.squares, 1))),
    // Not square (a cart 2 x 1, a long serpent 4 x 1): its width and height in squares (squares is the larger).
    ...rectOf(raw.w, raw.h),
    // Its own picture from the art library (one picked at random from its record's folder when placed); "": none.
    ...(raw.artId ? { artId: text(raw.artId, "").slice(0, 400) } : {}),
    owner: text(raw.owner, "").slice(0, 24),
    faction: FACTIONS.includes(raw.faction) ? raw.faction : "none",
    hidden: Boolean(raw.hidden),
    // A carried light (feet; FG's LIGHT effect) and a sight range in the dark
    // (feet; null: from the character's senses).
    light: cleanCarried(raw.light),
    vision: raw.vision == null ? null : Math.min(1000, Math.max(0, num(raw.vision, 0))),
    // Which way it faces, degrees clockwise from up (FG's token orientation); null: not turned.
    facing: cleanFacing(raw.facing),
    // What players call it until it is known (FG's unidentified name); "": its name.
    unidentified: text(raw.unidentified, "").slice(0, 48),
    // Its picture's own scale (Foundry's texture scale): an animated top-down token drawn larger than its squares,
    // over its ring and unclipped (1: the picture fills its disc). The record's tokenScale when the token has none.
    ...(raw.artScale !== undefined && raw.artScale !== null && Number(raw.artScale) !== 1 ? { artScale: Math.min(4, Math.max(0.2, num(raw.artScale, 1))) } : {}),
    // How high it is, in the scene's units (FG's and Foundry's elevation): flying, on a ledge, under water.
    elevation: Math.round(Math.min(100000, Math.max(-100000, num(raw.elevation, 0))) * 10) / 10,
    // Its own senses line, over its character's ("Darkvision 60 ft, Blindsight 10 ft"); "": the record's.
    senses: text(raw.senses, "").slice(0, 200),
    // Its sight (docs/feature-parity.md M12): noSight, it shows its owner nothing (a mount, a statue the
    // player moves); sightAngle, a cone that wide centred on its facing (360 or none: all round).
    ...(raw.noSight ? { noSight: true } : {}),
    ...(sightAngleOf(raw.sightAngle) < 360 ? { sightAngle: sightAngleOf(raw.sightAngle) } : {}),
    // Effects on a creature that is not on the combat tracker (they move onto its entry when it joins).
    ...(Array.isArray(raw.effects) && raw.effects.length ? { effects: raw.effects.map(cleanEffect).filter(Boolean).slice(0, 30) } : {}),
  };
}

// A token's width and height in squares when it is not square ({} when it is, or none is given).
function rectOf(w, h) {
  const width = Math.min(50, Math.max(0.25, num(w, NaN)));
  const height = Math.min(50, Math.max(0.25, num(h, NaN)));
  return Number.isFinite(width) && Number.isFinite(height) && width !== height ? { w: width, h: height } : {};
}
// Its size as geometry takes it: its squares, or { w, h } for a token that is not square.
function sizeOf(token) {
  return token.w && token.h ? { w: token.w, h: token.h, squares: token.squares } : token.squares;
}
// Which picture of the art library a token placed from a record gets: one of those its pattern names, at random
// (Foundry's randomized wildcard images: ten goblins, not all alike). pattern: a folder ("tokens/Goblins") or a
// wildcard ("tokens/Goblins/goblin-*.webp", * and ? as in a file name); ids: the art library's. random: 0 to 1.
function randomArtPick(pattern, ids, random = Math.random) {
  const wanted = String(pattern ?? "").trim().replace(/\\/g, "/");
  if (!wanted) return null;
  const wild = /[*?]/.test(wanted);
  const folder = wanted.replace(/\/+$/, "").toLowerCase() + "/";
  const rule = wild ? new RegExp(`^${wanted.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")}$`, "i") : null;
  const fits = (ids ?? []).filter((id) => (rule ? rule.test(id) : String(id).toLowerCase().startsWith(folder)));
  if (!fits.length) return null;
  return fits[Math.min(fits.length - 1, Math.floor(random() * fits.length))];
}

// A sight cone's width in degrees, 10 to 360 (360: all round).
function sightAngleOf(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(360, Math.max(10, Math.round(n))) : 360;
}

// An area template on a scene (a Fireball's sphere): shape, its origin in
// world pixels, size and width in feet, the way it points (degrees clockwise
// from east), the placer's colour, its label, a token it moves with (an
// emanation), and whether it goes when the next turn starts (an instant spell's).
const TEMPLATE_SHAPES = ["circle", "cone", "line", "square"];
function cleanTemplate(raw) {
  if (!raw || typeof raw !== "object" || !TEMPLATE_SHAPES.includes(raw.shape)) return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  const size = Math.min(1000, Math.max(0, num(raw.size, 0)));
  if (!Number.isFinite(x) || !Number.isFinite(y) || size <= 0) return null;
  return {
    id: text(raw.id, "").slice(0, 40) || `tp-${crypto.randomBytes(5).toString("hex")}`,
    shape: raw.shape,
    x,
    y,
    size,
    width: Math.min(200, Math.max(1, num(raw.width, 5))),
    angle: ((num(raw.angle, 0) % 360) + 360) % 360,
    ...(num(raw.spread, 0) > 0 ? { spread: Math.min(360, num(raw.spread, 0)) } : {}),
    color: /^#[0-9a-fA-F]{6}$/.test(String(raw.color ?? "")) ? raw.color : "#ff9e3d",
    label: text(raw.label, "").slice(0, 80),
    by: text(raw.by, "").slice(0, 24),
    ...(raw.attach ? { attach: text(raw.attach, "").slice(0, 40) } : {}),
    ...(raw.turn ? { turn: true } : {}),
    ...(raw.entryId ? { entryId: text(raw.entryId, "").slice(0, 40) } : {}),
  };
}
function cleanFacing(value) {
  if (value == null || value === "") return null;
  const n = num(value, NaN);
  return Number.isFinite(n) ? ((Math.round(n) % 360) + 360) % 360 : null;
}

function cleanCarried(raw) {
  if (!raw || typeof raw !== "object") return null;
  const bright = Math.min(1000, Math.max(0, num(raw.bright, 0)));
  const dim = Math.min(1000, Math.max(bright, num(raw.dim, bright * 2)));
  if (dim <= 0) return null;
  const rawAngle = num(raw.angle, 360);
  const angle = rawAngle > 0 && rawAngle < 360 ? Math.min(360, Math.max(10, Math.round(rawAngle))) : 360;
  const preset = text(raw.preset, "").slice(0, 32);
  const animation = text(raw.animation, "").slice(0, 24);
  const speed = raw.speed == null ? null : Math.min(3, Math.max(0.1, num(raw.speed, 0.5)));
  const intensity = raw.intensity == null ? null : Math.min(100, Math.max(0, Math.round(num(raw.intensity, 62))));
  const falloff = raw.falloff == null ? null : Math.min(100, Math.max(0, Math.round(num(raw.falloff, 60))));
  const dimFalloff = raw.dimFalloff == null ? null : Math.min(100, Math.max(0, Math.round(num(raw.dimFalloff, 65))));
  return { name: text(raw.name, "Light").slice(0, 40), bright, dim, color: text(raw.color, "#FFF3E1").slice(0, 16), ...(angle < 360 ? { angle } : {}), ...(preset ? { preset } : {}), ...(intensity != null ? { intensity } : {}), ...(falloff != null ? { falloff } : {}), ...(dimFalloff != null ? { dimFalloff } : {}), ...(animation && animation !== "none" ? { animation, ...(speed != null ? { speed } : {}) } : {}) };
}

// A light on the scene (Foundry's ambient light), radii in scene units.
function cleanLight(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const bright = Math.min(1000, Math.max(0, num(raw.bright, 0)));
  const name = text(raw.name, "").slice(0, 60);
  const preset = text(raw.preset, "").slice(0, 32);
  const intensity = raw.intensity == null ? 62 : Math.min(100, Math.max(0, Math.round(num(raw.intensity, 62))));
  const falloff = raw.falloff == null ? 60 : Math.min(100, Math.max(0, Math.round(num(raw.falloff, 60))));
  const dimFalloff = raw.dimFalloff == null ? 65 : Math.min(100, Math.max(0, Math.round(num(raw.dimFalloff, 65))));
  return {
    id: text(raw.id, "").slice(0, 80) || `l-${crypto.randomBytes(6).toString("hex")}`,
    ...(name ? { name } : {}),
    ...(preset ? { preset } : {}),
    x,
    y,
    bright,
    dim: Math.min(2000, Math.max(bright, num(raw.dim, bright))),
    intensity,
    falloff,
    dimFalloff,
    color: text(raw.color, "#FFB347").slice(0, 16),
    on: raw.on !== false,
    hidden: Boolean(raw.hidden),
    // FG's Angle and Rotation (a lantern's or lighthouse's beam), Animation and Speed.
    angle: Math.min(360, Math.max(1, Math.round(num(raw.angle, 360)))),
    rotation: ((Math.round(num(raw.rotation, 0)) % 360) + 360) % 360,
    animation: ["none", "flicker", "pulse", "flash", "strobe", "torch", "sweep", "wave", "fog", "ghost", "twinkle", "chroma"].includes(raw.animation) ? raw.animation : "none",
    speed: Math.min(1, Math.max(0, num(raw.speed, 0.5))),
    // Magical darkness (the Darkness spell, Foundry's negative light): its dim
    // radius is dark whatever else lights it; darkvision does not see in it.
    darkness: Boolean(raw.darkness),
  };
}

// A wall the GM drew or imported: Foundry's senses (0 none, 10 limited, 20
// normal, 30 proximity, 40 distance), with FG's kinds.
const SENSES = [0, 10, 20, 30, 40];
// The door a wall is part of (FG's door is one shape, its sides Kraken's wall
// lines: "fg-<door>-<n>", or an explicit group): one state, opened as one.
function doorGroup(wall) {
  if (typeof wall.group === "string" && wall.group) return wall.group;
  const match = /^(fg-.+)-\d+$/.exec(String(wall.id ?? ""));
  return match ? match[1] : wall.id;
}

function cleanWall(raw) {
  if (!raw || typeof raw !== "object") return null;
  const coords = [raw.x1, raw.y1, raw.x2, raw.y2].map((value) => num(value, NaN));
  if (coords.some((value) => !Number.isFinite(value) || Math.abs(value) > 1e7)) return null;
  if (coords[0] === coords[2] && coords[1] === coords[3]) return null;
  const kinds = geometry?.WALL_KINDS ?? {};
  const kind = kinds[raw.kind] || ["wall", "terrain", "door", "secret", "toggle", "window", "illusion", "invisible", "ethereal", "shadow"].includes(raw.kind) ? raw.kind : "custom";
  const base = kinds[kind] ?? {};
  const sense = (key) => {
    const value = raw[key] ?? base[key] ?? 20;
    return SENSES.includes(Number(value)) ? Number(value) : 20;
  };
  return {
    id: text(raw.id, "").slice(0, 80) || `w-${crypto.randomBytes(6).toString("hex")}`,
    x1: Math.round(coords[0] * 10) / 10,
    y1: Math.round(coords[1] * 10) / 10,
    x2: Math.round(coords[2] * 10) / 10,
    y2: Math.round(coords[3] * 10) / 10,
    kind,
    sight: sense("sight"),
    light: sense("light"),
    sound: sense("sound"),
    move: [0, 20].includes(Number(raw.move ?? base.move ?? 20)) ? Number(raw.move ?? base.move ?? 20) : 20,
    dir: [0, 1, 2].includes(Number(raw.dir)) ? Number(raw.dir) : 0,
    door: [0, 1, 2].includes(Number(raw.door ?? base.door ?? 0)) ? Number(raw.door ?? base.door ?? 0) : 0,
    ds: [0, 1, 2].includes(Number(raw.ds)) ? Number(raw.ds) : 0,
    toggle: ["none", "gm", "players"].includes(raw.toggle) ? raw.toggle : (base.toggle ?? "none"),
    threshold: num(raw.threshold, 0) > 0 ? num(raw.threshold, 0) : null,
    hidden: Boolean(raw.hidden),
    // A secret door the GM has marked found: the players see it and use it as a door.
    ...(raw.found ? { found: true } : {}),
    // The door it is a side of (a door drawn as a box or shape opens as one, as FG's).
    ...(typeof raw.group === "string" && raw.group.trim() ? { group: raw.group.trim().slice(0, 60) } : {}),
    // What a door is made of (shared/map/doors.mjs): its sound and its words in chat.
    ...(doorKinds.cleanDoorKind(raw.doorKind) ? { doorKind: doorKinds.cleanDoorKind(raw.doorKind) } : {}),
    // The GM's own sounds for this door (a library sound or folder for opening, one for closing), over its kind's.
    ...(doorKinds.cleanDoorSounds(raw.doorSounds) ? { doorSounds: doorKinds.cleanDoorSounds(raw.doorSounds) } : {}),
  };
}
const MAX_WALLS = 5000;

// Text on the map (FG's text layers, Foundry's drawing text): a label, a
// number from the numbering tool, or a pin linked to a record. size is in
// squares (FG's units). group: the layer group (folder) it is in.
const FONTS = ["Bebas Neue", "Cinzel", "Georgia", "Signika", "Arial", "Courier New"];
const ANCHORS = ["center", "top", "bottom", "left", "right"];
function cleanLabel(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const words = text(raw.text, "").slice(0, 200);
  if (!words) return null;
  const color = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : fallback);
  return {
    id: text(raw.id, "").slice(0, 40) || `t-${crypto.randomBytes(5).toString("hex")}`,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    text: words,
    font: FONTS.includes(raw.font) ? raw.font : "Bebas Neue",
    size: Math.min(20, Math.max(0.05, num(raw.size, 1))),
    color: color(raw.color, "#ffffff"),
    rotation: ((num(raw.rotation, 0) % 360) + 360) % 360,
    anchor: ANCHORS.includes(raw.anchor) ? raw.anchor : "center",
    outline: { width: Math.min(10, Math.max(0, num(raw.outline?.width, 2))), color: color(raw.outline?.color, "#000000") },
    shadow: { offset: Math.min(10, Math.max(0, num(raw.shadow?.offset, 0))), blur: Math.min(10, Math.max(0, num(raw.shadow?.blur, 0))), color: color(raw.shadow?.color, "#000000") },
    hidden: Boolean(raw.hidden),
    group: text(raw.group, "").slice(0, 40),
    number: Number.isFinite(Number(raw.number)) && raw.number !== null && raw.number !== "" ? Math.round(Number(raw.number)) : null,
    icon: ["pin", "trap", "door", "chest", ""].includes(raw.icon) ? raw.icon : "",
    // Dark where the map is dark (FG's text with lighting on), else always readable.
    lit: Boolean(raw.lit),
    // A pin (a link, or the pin icon) is the GM's alone unless the GM makes it public.
    public: Boolean(raw.public),
    link: raw.link && typeof raw.link === "object" && raw.link.id ? { kind: text(raw.link.kind, "record").slice(0, 20), id: text(raw.link.id, "").slice(0, 160) } : null,
  };
}
// A layer group (FG's layer folder): what is in it is shown or not, seen by
// players or not, locked or not, all at once.
function cleanGroup(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = text(raw.name, "").slice(0, 40);
  if (!name) return null;
  return { name, shown: raw.shown !== false, players: raw.players !== false, locked: Boolean(raw.locked), nextNumber: Math.max(1, Math.round(num(raw.nextNumber, 1))), prefix: text(raw.prefix, "").slice(0, 6) };
}

// The drag (through waypoints) being moved now: its legs are logged under it.
let dragNow = "";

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
const FX_TYPES = ["rain", "storm", "snow", "blizzard", "fog", "clouds", "sandstorm", "embers", "ash", "leaves", "water"];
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

function savedMap(value) {
  const tokens = {};
  const doors = {};
  const sight = {};
  const locked = {};
  const settings = {};
  const lights = {};
  const drawings = {};
  const deathMarkers = {};
  const walls = {};
  const masks = {};
  const labels = {};
  const groups = {};
  const fx = {};
  const vfxProps = {};
  const tiles = {};
  const templates = {};
  const frames = value && typeof value === "object" && value.frames && typeof value.frames === "object" ? Object.fromEntries(Object.entries(value.frames).slice(0, 500)) : {};
  // The characters that have had a token on each scene (a player cannot take
  // theirs off and put it back somewhere else: the GM places it again).
  const entered = {};
  // Map Studio's project for an image (its editor's own record, kept so the
  // next open is exact) and the picture it painted (a file kept beside the
  // campaign: its name and version), by scene id.
  const studio = value && typeof value === "object" && value.studio && typeof value.studio === "object" ? Object.fromEntries(Object.entries(value.studio).slice(0, 500).filter(([, item]) => item && typeof item === "object")) : {};
  // What each player has seen of each scene (fog of war, FG's and Foundry's
  // explored areas): kept by the host, saved with the campaign, sent to that player alone.
  const explored = {};
  const regions = {};
  const sounds = {};
  if (!value || typeof value !== "object") return { tokens, doors, sight, locked, settings, lights, drawings, deathMarkers, walls, masks, labels, groups, fx, vfxProps, tiles, frames, entered, studio, explored, regions, sounds, templates };
  for (const [sceneId, list] of Object.entries(value.sounds ?? {}).slice(0, 500)) if (Array.isArray(list)) sounds[sceneId.slice(0, 80)] = list.map(cleanMapSound).filter(Boolean).slice(0, MAX_MAP_SOUNDS);
  for (const [sceneId, list] of Object.entries(value.regions ?? {}).slice(0, 500)) if (Array.isArray(list)) regions[sceneId.slice(0, 80)] = list.map(cleanRegion).filter(Boolean).slice(0, MAX_REGIONS);
  for (const [sceneId, row] of Object.entries(value.explored ?? {}).slice(0, 500)) {
    if (!row || typeof row !== "object") continue;
    explored[sceneId.slice(0, 80)] = Object.fromEntries(
      Object.entries(row)
        .slice(0, 40)
        .filter(([, list]) => Array.isArray(list))
        .map(([name, list]) => [name.slice(0, 24), list.filter((polygon) => Array.isArray(polygon) && polygon.length >= 6 && polygon.length <= 8000).map((polygon) => polygon.map((value) => Math.round(Number(value) || 0))).slice(-EXPLORED_KEPT)]),
    );
  }
  for (const [sceneId, list] of Object.entries(value.templates ?? {}).slice(0, 500)) if (Array.isArray(list)) templates[sceneId.slice(0, 80)] = list.map(cleanTemplate).filter(Boolean).slice(-MAX_TEMPLATES);
  for (const [sceneId, list] of Object.entries(value.deathMarkers ?? {}).slice(0, 500)) {
    if (Array.isArray(list)) deathMarkers[sceneId.slice(0, 80)] = list.map(cleanDeathMarker).filter(Boolean).slice(-MAX_DEATH_MARKERS);
  }
  for (const [sceneId, list] of Object.entries(value.entered ?? {}).slice(0, 500)) if (Array.isArray(list)) entered[sceneId.slice(0, 80)] = list.map((id) => text(id, "").slice(0, 160)).filter(Boolean).slice(0, 1000);
  for (const [sceneId, list] of Object.entries(value.tiles ?? {}).slice(0, 500)) if (Array.isArray(list)) tiles[sceneId.slice(0, 80)] = list.map(cleanTile).filter(Boolean).slice(0, MAX_TILES);
  for (const [sceneId, list] of Object.entries(value.fx ?? {}).slice(0, 500)) if (Array.isArray(list)) fx[sceneId.slice(0, 80)] = list.map(cleanFx).filter(Boolean).slice(0, 20);
  for (const [sceneId, list] of Object.entries(value.vfxProps ?? {}).slice(0, 500)) if (Array.isArray(list)) vfxProps[sceneId.slice(0, 80)] = list.map(cleanVfxProp).filter(Boolean).slice(0, 80);
  for (const [sceneId, list] of Object.entries(value.labels ?? {}).slice(0, 500)) if (Array.isArray(list)) labels[sceneId.slice(0, 80)] = list.map(cleanLabel).filter(Boolean).slice(0, 2000);
  for (const [sceneId, list] of Object.entries(value.groups ?? {}).slice(0, 500)) if (Array.isArray(list)) groups[sceneId.slice(0, 80)] = list.map(cleanGroup).filter(Boolean).slice(0, 100);
  for (const [sceneId, mask] of Object.entries(value.masks ?? {}).slice(0, 500)) masks[sceneId.slice(0, 80)] = cleanMask(mask);
  for (const [sceneId, list] of Object.entries(value.walls ?? {}).slice(0, 500)) {
    if (Array.isArray(list)) walls[sceneId.slice(0, 80)] = list.map(cleanWall).filter(Boolean).slice(0, MAX_WALLS);
  }
  for (const [sceneId, list] of Object.entries(value.tokens ?? {}).slice(0, 500)) {
    if (!Array.isArray(list)) continue;
    tokens[sceneId.slice(0, 80)] = list.map(cleanToken).filter(Boolean).slice(0, MAX_TOKENS);
  }
  for (const [sceneId, row] of Object.entries(value.doors ?? {}).slice(0, 500)) {
    if (!row || typeof row !== "object") continue;
    doors[sceneId.slice(0, 80)] = Object.fromEntries(
      Object.entries(row)
        .filter(([, state]) => [0, 1, 2].includes(state))
        .slice(0, 2000),
    );
  }
  for (const [sceneId, on] of Object.entries(value.sight ?? {}).slice(0, 500)) sight[sceneId.slice(0, 80)] = Boolean(on);
  for (const [sceneId, on] of Object.entries(value.locked ?? {}).slice(0, 500)) locked[sceneId.slice(0, 80)] = Boolean(on);
  for (const [sceneId, row] of Object.entries(value.settings ?? {}).slice(0, 500)) settings[sceneId.slice(0, 80)] = cleanSettings(row);
  for (const [sceneId, list] of Object.entries(value.lights ?? {}).slice(0, 500)) {
    if (Array.isArray(list)) lights[sceneId.slice(0, 80)] = list.map(cleanLight).filter(Boolean).slice(0, 500);
  }
  for (const [sceneId, list] of Object.entries(value.drawings ?? {}).slice(0, 500)) {
    if (Array.isArray(list)) drawings[sceneId.slice(0, 80)] = list.map(cleanDrawing).filter(Boolean).slice(-MAX_DRAWINGS);
  }
  const wallsCleared = {};
  const lightsCleared = {};
  for (const [sceneId, on] of Object.entries(value.wallsCleared ?? {}).slice(0, 500)) if (on) wallsCleared[sceneId.slice(0, 80)] = true;
  for (const [sceneId, on] of Object.entries(value.lightsCleared ?? {}).slice(0, 500)) if (on) lightsCleared[sceneId.slice(0, 80)] = true;
  return { tokens, doors, sight, locked, settings, lights, drawings, deathMarkers, walls, masks, labels, groups, fx, vfxProps, tiles, frames, entered, studio, explored, regions, sounds, templates, wallsCleared, lightsCleared };
}
// Explored areas kept per player and scene (geometry.mjs EXPLORED_CAP).
const EXPLORED_KEPT = 400;

// A region of the map (Map Studio's Traps & regions, a Foundry region): trap
// and pit spring when a player's token steps in (the token stops there, the
// GM is told, movement locks); difficult terrain costs more to cross;
// teleport moves whoever steps in to its destination (a point here, another
// region by name, or a point on another scene). Players are never sent the
// traps, pits and teleports, nor any note.
const REGION_KINDS = ["trap", "pit", "difficult", "teleport", "interior"];
// What a trap does when it springs (Map Studio's Traps & regions: studio/web/regions.js cleanTrap keeps the same):
// damage (dice), damageType, save {attribute, dc}, half (on a save), effect {label, duration}, auto: roll | apply.
function cleanTrap(raw) {
  if (!raw || typeof raw !== "object") return null;
  const words = (value, n) => String(value ?? "").trim().slice(0, n);
  const out = {};
  const damage = words(raw.damage, 40).replace(/\s+/g, "");
  if (damage && /^[0-9dDkKhHlL+\-*x/()]+$/.test(damage)) out.damage = damage;
  if (words(raw.damageType, 20)) out.damageType = words(raw.damageType, 20);
  const attribute = words(raw.save?.attribute, 20).toLowerCase();
  if (attribute) out.save = { attribute, ...(raw.save.dc !== null && raw.save.dc !== "" && Number.isFinite(Number(raw.save.dc)) ? { dc: Math.round(Math.min(99, Math.max(-20, Number(raw.save.dc)))) } : {}) };
  if (raw.half && out.save) out.half = true;
  if (words(raw.effect?.label, 60)) out.effect = { label: words(raw.effect.label, 60), ...(Number(raw.effect.duration) > 0 ? { duration: Math.min(1000, Math.round(Number(raw.effect.duration))) } : {}) };
  if (raw.auto === "roll" || raw.auto === "apply") out.auto = raw.auto;
  return Object.keys(out).length ? out : null;
}
function cleanRegion(raw) {
  if (!raw || typeof raw !== "object" || !REGION_KINDS.includes(raw.kind)) return null;
  const points = Array.isArray(raw.points) ? raw.points.map(Number).filter(Number.isFinite).slice(0, 2000) : [];
  if (points.length < 6 || points.length % 2) return null;
  const to = raw.to;
  return {
    id: text(raw.id, "").slice(0, 64) || `r-${crypto.randomBytes(5).toString("hex")}`,
    kind: raw.kind,
    name: text(raw.name, raw.kind === "difficult" ? "Difficult terrain" : raw.kind[0].toUpperCase() + raw.kind.slice(1)).slice(0, 120),
    note: typeof raw.note === "string" ? raw.note.slice(0, 4000) : "",
    points: points.map((value) => Math.round(value * 10) / 10),
    on: raw.on !== false,
    // Shown to the players by the GM (a trap found): they see its outline, never its note or what it does.
    ...(raw.revealed ? { revealed: true } : {}),
    ...((raw.kind === "trap" || raw.kind === "pit") && cleanTrap(raw.trap) ? { trap: cleanTrap(raw.trap) } : {}),
    ...(raw.kind === "difficult" ? { cost: Math.min(5, Math.max(1, num(raw.cost, 2))) } : {}),
    ...(raw.kind === "interior"
      ? {
          darkness: Math.min(1, Math.max(0, num(raw.darkness, 0.92))),
          windowLight: raw.windowLight !== false,
          windowReach: Math.min(100, Math.max(5, num(raw.windowReach, 20))),
        }
      : {}),
    ...(raw.kind === "teleport"
      ? {
          to:
            typeof to === "string"
              ? text(to, "").slice(0, 120)
              : to && typeof to === "object" && Number.isFinite(Number(to.x)) && Number.isFinite(Number(to.y))
                ? { x: Number(to.x), y: Number(to.y), ...(typeof to.sceneId === "string" && to.sceneId ? { sceneId: to.sceneId.slice(0, 80) } : {}) }
                : "",
        }
      : {}),
  };
}
const MAX_REGIONS = 300;

// A sound placed on the map (Foundry's ambient sound): a library sound that
// loops at a point, heard by players whose tokens are within its radius
// (feet), louder nearer, muffled by walls that stop sound.
function cleanMapSound(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  const sound = text(raw.sound, "").slice(0, 300);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !sound) return null;
  return {
    id: text(raw.id, "").slice(0, 64) || `s-${crypto.randomBytes(5).toString("hex")}`,
    name: text(raw.name, sound.split("/").pop() ?? "Sound").slice(0, 80),
    sound,
    x: Math.round(x),
    y: Math.round(y),
    radius: Math.min(1000, Math.max(5, num(raw.radius, 30))),
    volume: Math.min(1, Math.max(0, num(raw.volume, 0.8))),
    on: raw.on !== false,
  };
}
const MAX_MAP_SOUNDS = 60;
const MAX_DRAWINGS = 400;
const MAX_PLAYER_DRAWINGS = 60;

// A light from CoreRPG's presets (squares), in feet at 5 ft a square, or the
// game's own light profiles by name (SiegeCore: radius r is bright r, dim 2r).
function presetLight(name, profiles = []) {
  const key = String(name).toLowerCase();
  if (key === "none" || key === "") return null;
  const profile = profiles.find((item) => String(item.name).toLowerCase() === key);
  if (profile) return cleanCarried({ name: profile.name, bright: profile.radius, dim: profile.radius * 2, color: geometry.LIGHT_PRESETS[key.split(/[ ,]/)[0]]?.color ?? "#FFB45C" });
  const preset = geometry.LIGHT_PRESETS[key];
  if (!preset) return null;
  const base = cleanCarried({ name: preset.name, bright: preset.bright * 5, dim: preset.dim * 5, color: preset.color, ...(preset.angle && preset.angle < 360 ? { angle: preset.angle } : {}) });
  return base
    ? {
        ...base,
        preset: key,
        ...(preset.intensity != null ? { intensity: preset.intensity } : {}),
        ...(preset.falloff != null ? { falloff: preset.falloff } : {}),
        ...(preset.dimFalloff != null ? { dimFalloff: preset.dimFalloff } : {}),
        ...(preset.animation ? { animation: preset.animation } : {}),
        ...(preset.speed != null ? { speed: preset.speed } : {}),
      }
    : null;
}

// Walls an image may hold from Map Studio (FG maps run to many thousands of segments).
const MAX_WALLS_STUDIO = 20000;

// Weather Map Studio can hold (krakenBridge.cjs TO_STUDIO_FX); any other kind stays as the table had it.
const STUDIO_WEATHER = new Set(["rain", "snow", "blizzard", "fog", "clouds", "water"]);
function createMapState({ saved, records, onChange = () => undefined, hasArt = () => false, isVideoArt = () => false, hasPicture = () => false, artFor = () => null, creatureArtFor = () => null, artIds = () => [], random = Math.random, hasTile = () => true, combatFor = () => null, activeRecord = () => null, sharedWith = null, colorOf = playerColor, tableOptions = () => ({}), clockNow = () => null, onRegion = () => undefined, onDoor = () => undefined, onTracker = () => false, onFaction = () => undefined, onHidden = () => undefined }) {
  // One master per map: a second state (the GM's private image window) works on
  // the very same walls, lights, tokens, paint and effects as the table's.
  const state = sharedWith ? sharedWith.rawState() : savedMap(saved);
  state.explored = state.explored ?? {};
  // Counts that move on when a player's explored areas change ("*": anyone's), so each is sent only its own news (not saved).
  if (!("exploredVersions" in state)) Object.defineProperty(state, "exploredVersions", { value: new Map(), enumerable: false });
  const bumpExplored = (key) => {
    state.exploredVersions.set(key, (state.exploredVersions.get(key) ?? 0) + 1);
    state.exploredVersions.set("*", (state.exploredVersions.get("*") ?? 0) + 1);
  };
  // The last views merged for each player, so the same view is not merged again.
  const lastMerged = new Map();
  state.regions = state.regions ?? {};
  state.sounds = state.sounds ?? {};
  state.vfxProps = state.vfxProps ?? {};
  state.wallsCleared = state.wallsCleared ?? {};
  state.lightsCleared = state.lightsCleared ?? {};
  function soundsHere() {
    if (!scene) return [];
    state.sounds[scene.id] = state.sounds[scene.id] ?? [];
    return state.sounds[scene.id];
  }
  // What a player hears of the placed sounds: by their nearest token in reach,
  // fading to nothing at the edge; through walls that stop sound, quieter and muffled.
  function soundsHeard(listeners) {
    const per = pixelsPerUnit();
    const out = [];
    for (const placed of soundsHere()) {
      if (!placed.on) continue;
      let best = null;
      for (const token of listeners) {
        const reach = placed.radius * per;
        const distance = Math.hypot(token.x - placed.x, token.y - placed.y);
        if (distance > reach) continue;
        const walls = geometry.soundWalls(wallsHere(), doorsHere(), token, placed);
        const gain = placed.volume * (1 - distance / reach) * (walls ? 0.45 / walls : 1);
        if (!best || gain > best.gain) best = { gain, muffled: walls > 0 };
      }
      if (best && best.gain > 0.01) out.push({ id: placed.id, sound: placed.sound, gain: Math.round(best.gain * 100) / 100, ...(best.muffled ? { muffled: true } : {}) });
    }
    return out;
  }
  // Each token's moves, to undo and to draw this turn's path (not saved), and
  // the moves players asked for while movement is locked (FG's TokenMoveManager).
  if (!("moveLog" in state)) Object.defineProperty(state, "moveLog", { value: new Map(), enumerable: false });
  if (!("moveRequests" in state)) Object.defineProperty(state, "moveRequests", { value: new Map(), enumerable: false });
  const logKey = (token) => `${scene.id}|${token.id}`;
  const logOf = (token) => state.moveLog.get(logKey(token)) ?? [];
  let scene = null;
  const visionCache = new Map();
  // The last edits on each scene's walls, to undo (FG has none; Foundry Ctrl+Z).
  const undoRing = new Map();

  function wallsHere() {
    if (!scene) return [];
    state.walls[scene.id] = state.walls[scene.id] ?? [];
    return state.walls[scene.id];
  }
  // A map's whole grid: the GM's Grid tab over the scene's own (size, height, offset, measure, look).
  function fullGrid(target) {
    const set = state.settings[target?.id]?.grid ?? {};
    const base = target?.baseGrid ?? target?.grid ?? {};
    return {
      size: set.size ?? base.size ?? 100,
      sizeY: set.sizeY ?? null,
      offsetX: set.offsetX ?? base.offsetX ?? 0,
      offsetY: set.offsetY ?? base.offsetY ?? 0,
      distance: set.distance ?? base.distance ?? 5,
      units: set.units ?? base.units ?? "ft",
      color: set.color ?? base.color ?? null,
      alpha: set.alpha ?? base.alpha ?? null,
      show: set.show !== false,
      style: set.style ?? "solid",
    };
  }
  // The scene the rules see: its walls are the table's own, its grid the GM's.
  function liveScene() {
    if (!scene) return;
    scene.walls = wallsHere();
    // The scene's own grid is kept beside the GM's, so clearing a setting goes back to it.
    scene.baseGrid = scene.baseGrid ?? { ...scene.grid };
    scene.grid = geometry.withGrid({ grid: scene.baseGrid }, settingsHere().grid).grid;
  }
  function fxHere() {
    if (!scene) return [];
    state.fx[scene.id] = state.fx[scene.id] ?? [];
    return state.fx[scene.id];
  }
  function vfxPropsHere() {
    if (!scene) return [];
    state.vfxProps[scene.id] = state.vfxProps[scene.id] ?? [];
    return state.vfxProps[scene.id];
  }
  function tilesHere() {
    if (!scene) return [];
    state.tiles[scene.id] = state.tiles[scene.id] ?? [];
    return state.tiles[scene.id];
  }
  function findTile(id) {
    const tile = tilesHere().find((item) => item.id === id);
    if (!tile) throw new Error(`No image layer ${id} on this scene.`);
    return tile;
  }
  const groupLocked = (name) => Boolean(name && groupsHere().find((group) => group.name === name)?.locked);
  // The picture's address for a seat (served under its asset token).
  const tileOut = (tile, assetToken) => ({ ...tile, url: `/tile/file?token=${assetToken}&id=${encodeURIComponent(tile.src)}` });
  function labelsHere() {
    if (!scene) return [];
    state.labels[scene.id] = state.labels[scene.id] ?? [];
    return state.labels[scene.id];
  }
  function groupsHere() {
    if (!scene) return [];
    state.groups[scene.id] = state.groups[scene.id] ?? [];
    return state.groups[scene.id];
  }
  function groupOf(name) {
    if (!name) return null;
    let group = groupsHere().find((item) => item.name === name);
    if (!group) {
      group = cleanGroup({ name });
      groupsHere().push(group);
    }
    return group;
  }
  // What a seat sees of a thing in a group: the group shown, players allowed.
  const groupLets = (name, seat) => {
    const group = name ? groupsHere().find((item) => item.name === name) : null;
    if (!group) return true;
    return seat.role === "dm" ? true : group.shown && group.players;
  };
  function maskHere() {
    if (!scene) return cleanMask({});
    state.masks[scene.id] = state.masks[scene.id] ?? cleanMask({});
    return state.masks[scene.id];
  }
  // Under the mask for players: the mask is on and the last shape over the point does not reveal it.
  function masked(x, y) {
    const mask = maskHere();
    if (!mask.on) return false;
    let hidden = true;
    for (const shape of mask.shapes) if (shape.width ? nearStroke(x, y, shape.points, shape.width / 2) : geometry.pointInPolygon(x, y, shape.points)) hidden = shape.mode === "hide";
    return hidden;
  }
  // Every undoable edit snapshots the same things (walls with their door
  // states, mask, text, groups, image layers), so undoing one edit never
  // brings back another's leftovers.
  // Whether a drawing is wholly under the mask: every point of it (up to 64
  // spread along it) and the middle of its box.
  function drawnUnderMask(line) {
    if (!maskHere().on) return false;
    const points = line.points;
    const count = points.length / 2;
    const step = Math.max(1, Math.ceil(count / 64));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const x = points[i * 2];
      const y = points[i * 2 + 1];
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      if ((i % step === 0 || i === count - 1) && !masked(x, y)) return false;
    }
    return masked((x0 + x1) / 2, (y0 + y1) / 2);
  }
  function remember(label) {
    const ring = undoRing.get(scene.id) ?? [];
    ring.push({
      label,
      walls: JSON.parse(JSON.stringify(wallsHere())),
      doors: { ...doorsHere() },
      mask: JSON.parse(JSON.stringify(maskHere())),
      labels: JSON.parse(JSON.stringify(labelsHere())),
      lights: JSON.parse(JSON.stringify(lightsHere())),
      regions: JSON.parse(JSON.stringify(regionsHere())),
      groups: JSON.parse(JSON.stringify(groupsHere())),
      tiles: JSON.parse(JSON.stringify(tilesHere())),
      drawingGroups: drawingsHere().map((item) => [item.id, item.group]),
      fxGroups: fxHere().map((item) => [item.id, item.group]),
      // Effects' painted areas, only for a Select move (painting an effect is not an undo step,
      // so restoring them after any other edit would take that painting away).
      ...(label === "move selection" ? { fxMasks: fxHere().map((item) => [item.id, JSON.parse(JSON.stringify(item.mask ?? null))]) } : {}),
    });
    if (ring.length > 50) ring.shift();
    undoRing.set(scene.id, ring);
  }

  function tokensHere() {
    if (!scene) return [];
    state.tokens[scene.id] = state.tokens[scene.id] ?? [];
    return state.tokens[scene.id];
  }

  function enteredHere() {
    if (!scene) return [];
    state.entered[scene.id] = state.entered[scene.id] ?? [];
    return state.entered[scene.id];
  }
  function markEntered(recordId) {
    const list = enteredHere();
    if (!list.includes(recordId) && list.length < 1000) list.push(recordId);
  }

  function doorsHere() {
    if (!scene) return {};
    state.doors[scene.id] = state.doors[scene.id] ?? {};
    return state.doors[scene.id];
  }

  function settingsHere() {
    if (!scene) return cleanSettings({});
    state.settings[scene.id] = state.settings[scene.id] ?? cleanSettings({});
    return state.settings[scene.id];
  }

  // Outdoor lighting now: synced to the Game Calendar clock when clockLight is on, else the GM's darkness setting or scene default.
  function outdoorLighting() {
    const settings = settingsHere();
    if (settings.clockLight) {
      const clock = clockNow?.();
      if (clock && Number.isFinite(Number(clock.hour))) {
        return lightingLib.clockLighting(Number(clock.hour), Number(clock.minute) || 0);
      }
    }
    const d = settings.darkness == null ? (scene?.darkness ?? 0) : settings.darkness;
    const tint = settings.darkness == null && scene?.ambient?.color ? scene.ambient.color : null;
    return { darkness: d, tint, sunColor: null, phase: null };
  }
  function darkness() {
    return outdoorLighting().darkness;
  }
  function interiorZones() {
    return regionsHere().filter((region) => region.kind === "interior" && region.on);
  }
  function darkAt(x, y, outdoorDark, interiors) {
    let local = outdoorDark;
    for (const zone of interiors) {
      if (geometry.pointInPolygon(x, y, zone.points)) local = Math.max(local, zone.darkness ?? 0.92);
    }
    return local;
  }  // Players may draw on this map: the GM's setting, else the map's own (FG's switch), else yes.
  function playerDrawingNow() {
    const set = settingsHere().playerDrawing;
    return set == null ? scene?.playerDrawing !== false : set;
  }


  function deathMarkersHere() {
    if (!scene) return [];
    state.deathMarkers = state.deathMarkers ?? {};
    state.deathMarkers[scene.id] = state.deathMarkers[scene.id] ?? [];
    return state.deathMarkers[scene.id];
  }
  function drawingsHere() {
    if (!scene) return [];
    state.drawings[scene.id] = state.drawings[scene.id] ?? [];
    return state.drawings[scene.id];
  }

  function lightsHere() {
    if (!scene) return [];
    state.lights[scene.id] = state.lights[scene.id] ?? [];
    return state.lights[scene.id];
  }

  // The game's light profiles (SiegeCore Game Settings: Torch 40, lanterns...).
  function lightProfiles() {
    const game = records.list({ type: "siegegame" })[0];
    return Object.values(game?.data?.lightprofiles ?? {}).filter((row) => row && typeof row === "object" && Number(row.radius) > 0);
  }

  function pixelsPerUnit() {
    return geometry.gridSize(scene) / units();
  }

  // How far a token sees in the dark, in feet: its own setting, else its
  // character's senses (C&C deepvision, darkvision, twilight vision).
  function visionRange(token) {
    return sensesOf(token).darkvision;
  }

  // Every light shining now: the scene's lights that are on, and the lights
  // tokens carry. Each with its reach (pixels) and its own line of sight.
  function lightSources() {
    const per = pixelsPerUnit();
    const out = [];
    const add = (id, x, y, bright, dim, color, hidden, shape = {}) => {
      const reachPx = Math.max(bright, dim) * per;
      const isSweep = shape.animation === "sweep";
      const angle = shape.angle ?? 360;
      // A sweeping lighthouse beam uses a 360° wall-clipped polygon so walls shadow it dynamically at every angle as the cone rotates.
      const polyAngle = isSweep ? 360 : angle;
      const key = `L|${scene.id}|${Math.round(x)}|${Math.round(y)}|${Math.round(reachPx)}|${polyAngle}|${isSweep ? 0 : (shape.rotation ?? 0)}`;
      let polygon = visionCache.get(key);
      if (!polygon) {
        // A light's polygon reaches only as far as its dim light (and a little); a beam only its cone.
        const cone = polyAngle < 360 ? { angle: polyAngle, from: (((shape.rotation ?? 0) - polyAngle / 2) * Math.PI) / 180 } : null;
        polygon = geometry.sceneSight(scene, { x, y }, doorsHere(), 0, "light", reachPx * 1.05 + 1, cone);
        visionCache.set(key, polygon);
      }
      out.push({
        id,
        x,
        y,
        brightPx: bright * per,
        dimPx: dim * per,
        brightFt: bright,
        color,
        hidden,
        polygon,
        ...(shape.intensity != null ? { intensity: shape.intensity } : {}),
        ...(shape.falloff != null ? { falloff: shape.falloff } : {}),
        ...(shape.dimFalloff != null ? { dimFalloff: shape.dimFalloff } : {}),
        ...(shape.bounceCut != null ? { bounceCut: shape.bounceCut } : {}),
        ...(isSweep ? { angle: Math.min(359, Math.max(5, angle < 360 ? angle : 35)), rotation: shape.rotation ?? 0 } : {}),
        ...(shape.animation && shape.animation !== "none" ? { animation: shape.animation, speed: shape.speed } : {}),
      });
    };
    for (const light of lightsHere()) if (light.on && !light.hidden && !light.darkness) add(light.id, light.x, light.y, light.bright, light.dim, light.color, light.hidden, light);
    // A hidden token's light is marked hidden: it reaches the GM only.
    const coneOf = (token, angle) => (angle && angle < 360 ? { angle, rotation: (token.facing ?? 0) - 90 } : {});
    const flameAnim = (name) => (/torch|candle|lamp|lantern|campfire|brazier|fire|flare/i.test(String(name ?? "")) ? { animation: "torch", speed: 0.5 } : {});
    for (const token of tokensHere()) if (token.light) add(`token:${token.id}`, token.x, token.y, token.light.bright, token.light.dim, token.light.color, token.hidden, { ...flameAnim(token.light.name), ...(token.light.intensity != null ? { intensity: token.light.intensity } : {}), ...(token.light.falloff != null ? { falloff: token.light.falloff } : {}), ...(token.light.dimFalloff != null ? { dimFalloff: token.light.dimFalloff } : {}), ...(token.light.animation && token.light.animation !== "none" ? { animation: token.light.animation, speed: token.light.speed } : {}), ...coneOf(token, token.light.angle) });
    // Lights its effects shed (a torch, the Light spell, a directional flashlight or bullseye lantern): centred on the token, moving & rotating with it.
    const animated = (light) => ({ animation: light.animation === "flicker" ? "torch" : light.animation === "pulse" ? "pulse" : "none", speed: 0.5 });
    if (effectsLib) {
      for (const token of tokensHere()) {
        const effects = effectsOn(token);
        for (const effect of effects) {
          if (effect.paused) continue;
          const light = effectsLib.lightOf(effect.label);
          if (light && light.dim > 0) add(`fx:${token.id}:${effect.id}`, token.x, token.y, light.bright, light.dim, light.color, token.hidden, { ...animated(light), ...coneOf(token, light.angle) });
        }
        // And the lights its equipped things shed (a torch in hand): one the same as an effect on it
        // (the Torch lit from the Effects window, lit or put out) is that effect's, never twice.
        const items = itemLightsOf(token);
        if (!items.length) continue;
        const named = new Set(effects.map((effect) => effectsLib.nameOf(effect.label).toLowerCase()));
        for (const item of items) if (!named.has(item.name)) add(`item:${token.id}:${item.key}`, token.x, token.y, item.bright, item.dim, item.color, token.hidden, { ...animated(item), ...coneOf(token, item.angle) });
      }
    }
    // Automatic outdoor sunlight / moonlight spill inward through exterior windows & open exterior doors
    // whenever Interior/Roof shadow zones are present on the map.
    const interiors = interiorZones();
    if (interiors.length > 0) {
      const outdoor = outdoorLighting();
      const sun = lightingLib.outdoorSunSpec(outdoor.darkness, outdoor.sunColor);
      if (sun && sun.dimFactor > 0) {
        const doors = doorsHere();
        const allWalls = wallsHere();
        const openings = new Map();
        for (const wall of allWalls) {
          const isWin =
            wall.kind === "window" ||
            (wall.door === 1 && wall.sight === 0 && wall.move > 0) ||
            (wall.door === 0 && wall.sight === 0 && wall.light === 0 && wall.move > 0 && wall.kind !== "invisible");
          const isDoor = wall.door > 0 && !isWin;
          if (!isWin && !isDoor) continue;
          const st = wall.id in doors ? doors[wall.id] : wall.ds;
          const shuttered = isWin && wall.doorKind === "shutters" && st !== 1;
          // Exterior doors pass light only when open; closed shutters leak faint daytime light (none at night).
          if (shuttered && !(sun.shutterCut > 0)) continue;
          if (isDoor && st !== 1) continue;
          const group = doorGroup(wall);
          let entry = openings.get(group);
          if (!entry) {
            entry = { sides: [], shuttered };
            openings.set(group, entry);
          }
          entry.sides.push(wall);
          if (!shuttered) entry.shuttered = false;
        }
        const lightBlockers = allWalls.filter((w) => {
          if (!(w.light > 0)) return false;
          if (w.door > 0) {
            const st = w.id in doors ? doors[w.id] : w.ds;
            if (st === 1) return false;
          }
          return true;
        });
        const segHitT = (ax, ay, bx, by, cx, cy, dx, dy) => {
          const rx = bx - ax;
          const ry = by - ay;
          const sx = dx - cx;
          const sy = dy - cy;
          const denom = rx * sy - ry * sx;
          if (Math.abs(denom) < 1e-9) return null;
          const t = ((cx - ax) * sy - (cy - ay) * sx) / denom;
          const u = ((cx - ax) * ry - (cy - ay) * rx) / denom;
          if (t > 1e-4 && t < 1 - 1e-4 && u >= 0 && u <= 1) return t;
          return null;
        };
        const gridPx = geometry.gridSize(scene);
        const probeSteps = [Math.max(10, gridPx * 0.2), Math.max(18, gridPx * 0.45), Math.max(32, gridPx * 0.75)];
        for (const [group, entry] of openings) {
          const sides = entry.sides;
          let best = sides[0];
          let bestLen = 0;
          const pts = [];
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          for (const side of sides) {
            const len = Math.hypot(side.x2 - side.x1, side.y2 - side.y1);
            if (len > bestLen) {
              bestLen = len;
              best = side;
            }
            pts.push([side.x1, side.y1], [side.x2, side.y2]);
            if (side.x1 < minX) minX = side.x1;
            if (side.x1 > maxX) maxX = side.x1;
            if (side.x2 < minX) minX = side.x2;
            if (side.x2 > maxX) maxX = side.x2;
            if (side.y1 < minY) minY = side.y1;
            if (side.y1 > maxY) maxY = side.y1;
            if (side.y2 < minY) minY = side.y2;
            if (side.y2 > maxY) maxY = side.y2;
          }
          if (bestLen < 2) continue;
          let cx = (minX + maxX) / 2;
          let cy = (minY + maxY) / 2;
          const tx0 = (best.x2 - best.x1) / bestLen;
          const ty0 = (best.y2 - best.y1) / bestLen;
          const nx0 = -ty0;
          const ny0 = tx0;
          // Probe both axes across several distances so narrow windows in thick walls or slightly loose
          // Interior zone outlines are always recognized cleanly as exterior openings.
          let ix = 0;
          let iy = 0;
          let zone = null;
          outer: for (const [ax, ay] of [
            [nx0, ny0],
            [tx0, ty0],
          ]) {
            for (const step of probeSteps) {
              const inPlus = interiors.find((z) => geometry.pointInPolygon(cx + ax * step, cy + ay * step, z.points));
              const inMinus = interiors.find((z) => geometry.pointInPolygon(cx - ax * step, cy - ay * step, z.points));
              if (Boolean(inPlus) !== Boolean(inMinus)) {
                zone = inPlus || inMinus;
                ix = inPlus ? ax : -ax;
                iy = inPlus ? ay : -ay;
                break outer;
              }
            }
          }
          if (!zone || zone.windowLight === false) continue;
          const tx = -iy;
          const ty = ix;
          let minT = Infinity;
          let maxT = -Infinity;
          let minN = Infinity;
          let maxN = -Infinity;
          for (const [px, py] of pts) {
            const pt = (px - cx) * tx + (py - cy) * ty;
            const pn = (px - cx) * ix + (py - cy) * iy;
            if (pt < minT) minT = pt;
            if (pt > maxT) maxT = pt;
            if (pn < minN) minN = pn;
            if (pn > maxN) maxN = pn;
          }
          const midT = (minT + maxT) / 2;
          const midN = (minN + maxN) / 2;
          cx += tx * midT + ix * midN;
          cy += ty * midT + iy * midN;
          const width = Math.max(8, maxT - minT);
          const depth = Math.max(8, maxN - minN);
          // Find the exterior solid wall plane near the window jambs so the virtual light origin sits
          // cleanly OUTSIDE the wall, letting the real walls clip the sunbeam to the exact window width.
          const sideSet = new Set(sides);
          const maxWallShift = Math.max(16, depth * 0.65);
          let wallOut = 0;
          for (const w of lightBlockers) {
            if (sideSet.has(w)) continue;
            for (const [wx, wy] of [
              [w.x1, w.y1],
              [w.x2, w.y2],
            ]) {
              const dt = Math.abs((wx - cx) * tx + (wy - cy) * ty);
              if (dt > width * 0.5 + 18) continue;
              const dn = (wx - cx) * ix + (wy - cy) * iy;
              if (dn < wallOut && dn >= -maxWallShift) wallOut = dn;
            }
          }
          const pull = Math.max(6, Math.min(14, width * 0.15));
          let offsetOut = Math.abs(wallOut) + pull;
          let ox = cx - ix * offsetOut;
          let oy = cy - iy * offsetOut;
          // If an outdoor fence/wall lies immediately behind the pulled-back origin, pull closer so it never blocks the window.
          let blockedT = 1;
          for (const w of lightBlockers) {
            if (sideSet.has(w)) continue;
            const hit = segHitT(cx, cy, ox, oy, w.x1, w.y1, w.x2, w.y2);
            if (hit !== null && hit < blockedT) blockedT = hit;
          }
          if (blockedT < 1) {
            offsetOut = Math.max(Math.abs(wallOut) + 2, offsetOut * blockedT * 0.65);
            ox = cx - ix * offsetOut;
            oy = cy - iy * offsetOut;
          }
          const inAngle = (Math.atan2(iy, ix) * 180) / Math.PI;
          const jambHalf = (Math.atan2(Math.max(4, width * 0.5), Math.max(2, pull)) * 180) / Math.PI;
          const coneAngle = Math.min(174, Math.max(115, Math.round(jambHalf * 2 + 8)));
          const reach = zone.windowReach ?? 20;
          const offsetFt = offsetOut / per;
          if (!entry.shuttered) {
            const dimFt = Math.max(5, Math.round(reach * sun.dimFactor)) + offsetFt;
            const brightFt = sun.brightFactor > 0 ? Math.round(reach * sun.brightFactor) + offsetFt : 0;
            add(`sun:${group}`, ox, oy, brightFt, dimFt, sun.color, false, { angle: coneAngle, rotation: inAngle, falloff: 18, dimFalloff: 55 });
          }
          // Indirect bounced daylight inside the room: sunlight entering a window bounces off floors & walls
          // to softly illuminate the whole room (stopped cleanly by interior walls & closed doors), while
          // closed shutters during daytime still leak enough dim light to navigate.
          const bCut = entry.shuttered ? sun.shutterCut : sun.bounceCut;
          if (bCut > 0) {
            let bounceIn = Math.max(maxN + 4, 14);
            let bx = cx + ix * bounceIn;
            let by = cy + iy * bounceIn;
            let hitIn = 1;
            for (const w of lightBlockers) {
              if (sideSet.has(w)) continue;
              const hit = segHitT(cx, cy, bx, by, w.x1, w.y1, w.x2, w.y2);
              if (hit !== null && hit < hitIn) hitIn = hit;
            }
            if (hitIn < 1) {
              bounceIn = Math.max(4, bounceIn * hitIn * 0.5);
              bx = cx + ix * bounceIn;
              by = cy + iy * bounceIn;
            }
            const bDimFt = entry.shuttered ? Math.max(15, Math.round(reach * 0.85)) : Math.max(30, Math.round(reach * (sun.bounceFactor || 1.5)));
            const bBrightFt = entry.shuttered ? 0 : Math.round(reach * 0.75);
            add(`sunb:${group}`, bx, by, bBrightFt, bDimFt, sun.color, false, { falloff: 20, dimFalloff: 68, bounceCut: bCut });
          }
        }
      }
    }
    return out;
  }

  // The lights a token's character sheds from what it has equipped (shared/bookkeeping carriedLights),
  // each named as its preset (to match an effect); kept per sheet until the sheet changes.
  const itemLightCache = new WeakMap();
  function itemLightsOf(token) {
    const record = token.recordId ? records.get(token.recordId) : null;
    const data = record?.data;
    const registryLib = registryOf();
    if (!data?.inventorylist || !bookkeepingLib || !registryLib || !effectsLib) return [];
    if (itemLightCache.has(data)) return itemLightCache.get(data);
    const game = registryLib.rulesetOfRecord(data.ruleset);
    const presets = effectsLib.presetsFor(game?.actions ?? null);
    const out = [];
    for (const found of bookkeepingLib.carriedLights(game?.bookkeeping ?? null, data)) {
      const label = found.label ?? (presets.find((item) => item.id === found.preset) ?? effectsLib.LIGHTS.find((item) => item.id === found.preset))?.label;
      const light = label ? effectsLib.lightOf(label) : null;
      if (light && light.dim > 0) out.push({ key: found.key, name: effectsLib.nameOf(label).toLowerCase(), ...light });
    }
    itemLightCache.set(data, out);
    return out;
  }

  // Magical darkness on the scene now: each with its reach (pixels) and its own outline.
  function darknessSources() {
    const per = pixelsPerUnit();
    const out = [];
    for (const light of lightsHere()) {
      if (!light.on || !light.darkness) continue;
      const reachPx = Math.max(light.bright, light.dim) * per;
      const key = `D|${scene.id}|${Math.round(light.x)}|${Math.round(light.y)}|${Math.round(reachPx)}`;
      let polygon = visionCache.get(key);
      if (!polygon) {
        polygon = geometry.sceneSight(scene, { x: light.x, y: light.y }, doorsHere(), 0, "light", reachPx * 1.05 + 1, null);
        visionCache.set(key, polygon);
      }
      out.push({ id: light.id, x: light.x, y: light.y, radiusPx: reachPx, polygon, hidden: light.hidden });
    }
    // Darkness its effects carry (the Darkness spell on a creature or what it holds): centred on the
    // token and moving with it; a hidden token's reaches the GM only, as its light does.
    if (effectsLib) {
      for (const token of tokensHere()) {
        for (const effect of effectsOn(token)) {
          const feet = effect.paused ? 0 : effectsLib.darknessOf(effect.label);
          if (!(feet > 0)) continue;
          const reachPx = feet * per;
          const key = `D|${scene.id}|${Math.round(token.x)}|${Math.round(token.y)}|${Math.round(reachPx)}`;
          let polygon = visionCache.get(key);
          if (!polygon) {
            polygon = geometry.sceneSight(scene, { x: token.x, y: token.y }, doorsHere(), 0, "light", reachPx * 1.05 + 1, null);
            visionCache.set(key, polygon);
          }
          out.push({ id: `fx:${token.id}:${effect.id}`, x: token.x, y: token.y, radiusPx: reachPx, polygon, hidden: token.hidden });
        }
      }
    }
    return out;
  }

  // A token's senses (its own line, else its character's), in feet; its sight
  // in the dark set on the token wins over darkvision.
  function sensesOf(token) {
    const record = token.recordId ? records.get(token.recordId) : null;
    const parsed = geometry.parseSenses(token.senses || record?.data?.senses);
    // Games that keep sight in the dark as a number: AD&D 2E's infravision, Basic Fantasy's darkvision (in feet).
    const kept = Math.max(Number(record?.data?.infravision) || 0, Number(record?.data?.darkvision) || 0);
    return { ...parsed, darkvision: token.vision != null ? token.vision : Math.max(parsed.darkvision, kept) };
  }

  function sightOn() {
    if (!scene) return false;
    if (scene.id in state.sight) return state.sight[scene.id];
    // Every shared map starts with line of sight on (blacked out until the GM
    // places a player's token, or actively switches Reveal whole map on).
    return true;
  }

  // A change to the map. The cached sight and light polygons depend only on
  // the walls, doors, grid and each viewer's or light's own place and reach
  // (all in their keys), so edits that touch none of the first three (a token
  // moved, a slider dragged) keep them: keepVision.
  function changed({ keepVision = false } = {}) {
    if (!keepVision || visionCache.size > 4000) visionCache.clear();
    onChange();
  }

  // How a diagonal counts here: the scene's rule, else the campaign's (FG's HRDD).
  function diagonalNow() {
    return settingsHere().diagonal ?? tableOptions().diagonal ?? "1";
  }

  function regionsHere() {
    if (!scene) return [];
    state.regions[scene.id] = state.regions[scene.id] ?? [];
    return state.regions[scene.id];
  }
  // What entering a point costs (Map Studio's difficult terrain, cost 2 by
  // default), or null when the scene has none.
  function terrainCost() {
    const list = regionsHere().filter((region) => region.kind === "difficult" && region.on);
    if (!list.length) return null;
    return (x, y) => {
      let cost = 1;
      for (const region of list) if (region.cost > cost && geometry.pointInPolygon(x, y, region.points)) cost = region.cost;
      return cost;
    };
  }
  const terrainOut = () => regionsHere().filter((region) => region.kind === "difficult" && region.on).map((region) => ({ points: region.points, cost: region.cost }));
  const regionCentre = (region) => {
    const xs = region.points.filter((_, index) => index % 2 === 0);
    const ys = region.points.filter((_, index) => index % 2 === 1);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  };
  // Where a move from a to b first steps into a trap, pit or teleport it did not start in.
  function enteredRegion(a, b) {
    const list = regionsHere().filter((region) => region.on && region.kind !== "difficult" && region.kind !== "interior" && !geometry.pointInPolygon(a.x, a.y, region.points));
    if (!list.length) return null;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (geometry.gridSize(scene) / 4)));
    for (let step = 1; step <= steps; step += 1) {
      const at = { x: a.x + ((b.x - a.x) * step) / steps, y: a.y + ((b.y - a.y) * step) / steps };
      const region = list.find((item) => geometry.pointInPolygon(at.x, at.y, item.points));
      if (region) return { region, at };
    }
    return null;
  }
  // A token moved, as its mover may: stopped by walls (collide), at the edge of
  // a trap a player's token steps into (and held there until the GM lets it go), or sent on by a teleport. The move is
  // kept to undo and for this turn's path.
  function stepToken(token, to, seat, { snap, collide }) {
    const from = { x: token.x, y: token.y };
    // A player's token stays on the map's picture (off it, it would see past every wall); the GM may park one beside it.
    if (seat.role !== "dm") {
      const offset = geometry.sceneOrigin(scene);
      to = { ...to, x: Math.min(offset.x + scene.width, Math.max(offset.x, Number(to.x) || 0)), y: Math.min(offset.y + scene.height, Math.max(offset.y, Number(to.y) || 0)) };
    }
    const result = geometry.settleMove(scene, wallsHere(), doorsHere(), from, to, sizeOf(token), { snap, collide });
    let at = { x: result.x, y: result.y };
    let sprang = null;
    // A play test's token (an "@" seat) springs traps too, but never locks the table.
    const tester = String(seat.name ?? "").startsWith("@");
    if (seat.role !== "dm") {
      const hit = enteredRegion(from, at);
      if (hit) {
        sprang = hit.region;
        if (hit.region.kind === "teleport") {
          const dest = hit.region.to;
          const named = typeof dest === "string" && dest ? regionsHere().find((item) => item.name.toLowerCase() === dest.toLowerCase() && item !== hit.region) : null;
          if (dest && typeof dest === "object" && dest.sceneId && dest.sceneId !== scene.id) {
            // To another scene (one the table has opened before): the token goes there.
            const there = state.tokens[dest.sceneId];
            if (Array.isArray(there) && there.length < MAX_TOKENS) {
              tokensHere().splice(tokensHere().indexOf(token), 1);
              there.push({ ...token, x: dest.x, y: dest.y });
              state.moveLog.delete(logKey(token));
              // The GM is told, as for a teleport on this scene.
              onRegion({ region: sprang, token, seat, sceneId: scene.id });
              return { blocked: result.blocked, sprang, gone: dest.sceneId };
            }
          } else if (named || (dest && typeof dest === "object")) {
            const point = named ? regionCentre(named) : dest;
            at = geometry.snapCenter(scene, point.x, point.y, sizeOf(token));
          }
        } else {
          // A trap or pit: the token stops on the first square of it.
          const stop = geometry.snapCenter(scene, hit.at.x, hit.at.y, sizeOf(token));
          at = geometry.pointInPolygon(stop.x, stop.y, hit.region.points) ? stop : { x: Math.round(hit.at.x), y: Math.round(hit.at.y) };
          if (!tester) token.held = { region: hit.region.id, name: hit.region.name, at: Date.now() };
        }
      }
    }
    token.x = at.x;
    token.y = at.y;
    if (at.x !== from.x || at.y !== from.y) {
      // A drag through waypoints logs each leg under one drag, undone together.
      const log = [...logOf(token), { from, to: { ...at }, by: seat.name, ...(dragNow ? { drag: dragNow } : {}) }].slice(-200); // 200 steps: a long walk round walls undoes in one go (each step is a few numbers).
      state.moveLog.set(logKey(token), log);
    }
    if (sprang) onRegion({ region: sprang, token, seat, sceneId: scene.id });
    return { blocked: result.blocked, sprang };
  }
  // Effective movement speed of a token (base speed from race/class/NPC + encumbrance + exhaustion + immobilizing conditions).
  function tokenSpeedInfo(token) {
    const record = token?.recordId ? records.get(token.recordId) : null;
    const data = record?.data && typeof record.data === "object" ? record.data : null;
    const registryLib = registryOf();
    const game = data ? registryLib?.rulesetOfRecord?.(data.ruleset) : null;
    const rawSpeed = data?.speed ?? data?.movement ?? data?.walk ?? data?.spd ?? "";
    const speedMatch = /\d+/.exec(String(rawSpeed ?? ""));
    let base = speedMatch ? Number(speedMatch[0]) : null;
    const notes = [];
    let effective = base;
    // Encumbrance penalty (automatically accounts for carried items, containers, and dropped bags via bookkeeping.mjs).
    if (data && bookkeepingLib) {
      const switches = bookkeepingLib.switchesOf(tableOptions());
      const load = bookkeepingLib.encumbranceOf(game?.bookkeeping ?? null, data, switches);
      if (load && !load.off) {
        if (load.level?.base && !base) {
          base = load.level.base;
          effective = base;
        }
        if (load.level && load.level.speed !== null && load.level.speed !== undefined) {
          effective = load.level.speed;
          if (base !== null && effective < base) {
            notes.push(`${load.level.label} (${effective} ft)`);
          }
        } else if (load.max > 0 && load.used > load.max) {
          // Over absolute carrying capacity (5E standard rule when variant encumbrance is off): speed drops to 5 ft.
          effective = Math.min(effective ?? 5, 5);
          notes.push(`Over capacity (${load.used}/${load.max} ${load.unit})`);
        }
      }
    }
    // Exhaustion (5E: level 2–4 halves speed, level 5+ sets speed to 0).
    const exh = Number(data?.exhaustion ?? 0);
    if (Number.isFinite(exh) && exh >= 5 && effective !== null) {
      effective = 0;
      notes.push(`Exhaustion ${exh} (0 ft)`);
    } else if (Number.isFinite(exh) && exh >= 2 && effective !== null) {
      effective = Math.floor(effective / 2);
      notes.push(`Exhaustion ${exh} (half)`);
    }
    // Combat tracker conditions that zero or halve movement speed.
    const activeEffects = effectsOn(token).filter((e) => !e.paused);
    const labels = activeEffects.map((e) => String(e.label ?? "").toLowerCase());
    const stopCond = labels.find((l) => /\b(grappled|restrained|paralyzed|petrified|stunned|unconscious|incapacitated|prone\s*0)\b/.test(l));
    if (stopCond && effective !== null) {
      effective = 0;
      notes.push("Immobilized (0 ft)");
    } else if (labels.some((l) => /\bslow(ed)?\b/.test(l)) && effective !== null) {
      effective = Math.floor(effective / 2);
      notes.push("Slowed (half)");
    }
    return {
      baseSpeed: base,
      effectiveSpeed: effective,
      speedNote: base !== null ? (notes.length ? `Base ${base} ft · ${notes.join(", ")}` : `Base ${base} ft`) : "Speed unknown",
    };
  }
  function enrichMoveRequest(request) {
    const token = tokensHere().find((item) => item.id === request.id);
    const pts = [request.from, ...(request.via ?? []), request.to].flatMap((p) => [p.x, p.y]);
    const dist = scene && pts.length >= 4 ? geometry.pathDistance(scene, pts, geometry.diagonalRule(diagonalNow()), terrainCost()).total : 0;
    const unitLabel = String(scene?.grid?.units ?? "ft") || "ft";
    const speed = token ? tokenSpeedInfo(token) : { baseSpeed: null, effectiveSpeed: null, speedNote: "Speed unknown" };
    let status = "warn";
    if (speed.effectiveSpeed !== null) {
      if (speed.effectiveSpeed <= 0) status = dist > 0 ? "bad" : "ok";
      else if (dist <= speed.effectiveSpeed) status = "ok";
      else if (dist <= speed.effectiveSpeed * 2) status = "warn";
      else status = "bad";
    }
    return {
      ...request,
      distance: dist,
      units: unitLabel,
      baseSpeed: speed.baseSpeed,
      effectiveSpeed: speed.effectiveSpeed,
      speedNote: speed.speedNote,
      status,
    };
  }
  // A player's move while the GM has locked movement: asked for, until the GM says.
  function requestMove(token, to, seat) {
    const point = geometry.snapCenter(scene, to.x, to.y, sizeOf(token));
    const from = { x: token.x, y: token.y };
    // The walk round the walls, as the player's drag showed it: the GM sees it and Accept walks it.
    const route = Number(token.squares) <= 1 && !token.w && geometry.gridKind(scene) === "square" && geometry.firstBlock(wallsHere(), doorsHere(), from, point) !== null ? geometry.routeSquares(scene, wallsHere(), doorsHere(), from, point, { diagonal: diagonalNow(), costAt: terrainCost() }) : null;
    const req = { id: token.id, name: token.name, by: seat.name, from, to: point, ...(route && route.length > 2 ? { via: route.slice(1, -1) } : {}), at: Date.now() };
    state.moveRequests.set(logKey(token), req);
    return enrichMoveRequest(req);
  }
  function requestsHere() {
    if (!scene) return [];
    const prefix = `${scene.id}|`;
    return [...state.moveRequests].filter(([key]) => key.startsWith(prefix)).map(([, request]) => enrichMoveRequest(request));
  }

  function units() {
    return scene && scene.grid.distance > 0 ? scene.grid.distance : 5;
  }

  // The centre of a square (col, row) for a token that many squares wide (or { w, h }, or the token itself).
  function squareCenter(col, row, squares) {
    const size = geometry.gridSize(scene);
    const sizeY = geometry.gridSizeY(scene);
    const origin = geometry.gridOrigin(scene);
    const { w, h } = geometry.footprint(squares);
    return { x: origin.x + (col + w / 2) * size, y: origin.y + (row + h / 2) * sizeY };
  }

  function squareOf(token) {
    const size = geometry.gridSize(scene);
    const sizeY = geometry.gridSizeY(scene);
    const origin = geometry.gridOrigin(scene);
    const { w, h } = geometry.footprint(token);
    return { col: Math.round((token.x - origin.x) / size - w / 2), row: Math.round((token.y - origin.y) / sizeY - h / 2) };
  }

  // A free square near x, y for a new token: the drop point, else the nearest
  // unoccupied square reachable without crossing a wall or closed door (BFS inside
  // the same room), falling back to a simple spiral only if the room is full.
  function freeSpot(x, y, squares) {
    const size = geometry.gridSize(scene);
    const sizeY = geometry.gridSizeY(scene);
    const start = geometry.snapCenter(scene, x, y, squares);
    // A token covers its own rectangle (a cart 2 x 1 two squares); one square under its centre at least.
    const mine = geometry.footprint(squares);
    const taken = (point) =>
      tokensHere().some((token) => {
        const { w, h } = geometry.footprint(token);
        return Math.abs(token.x - point.x) < (Math.max(1, w) + Math.max(1, mine.w)) * size / 2 - size / 2 && Math.abs(token.y - point.y) < (Math.max(1, h) + Math.max(1, mine.h)) * sizeY / 2 - sizeY / 2;
      });
    if (!taken(start)) return start;
    const walls = wallsHere();
    const doors = doorsHere();
    if (walls.length > 0) {
      const origin = geometry.sceneOrigin(scene);
      const inside = (pt) => pt.x >= origin.x && pt.x <= origin.x + scene.width && pt.y >= origin.y && pt.y <= origin.y + scene.height;
      const canStep = (from, dx, dy) => {
        const to = { x: from.x + dx * size, y: from.y + dy * sizeY };
        if (!inside(to)) return false;
        if (geometry.firstBlock(walls, doors, from, to) !== null) return false;
        if (dx !== 0 && dy !== 0) {
          const midA = { x: from.x + dx * size, y: from.y };
          const midB = { x: from.x, y: from.y + dy * sizeY };
          if (geometry.firstBlock(walls, doors, from, midA) !== null || geometry.firstBlock(walls, doors, midA, to) !== null) return false;
          if (geometry.firstBlock(walls, doors, from, midB) !== null || geometry.firstBlock(walls, doors, midB, to) !== null) return false;
        }
        return true;
      };
      const dirs = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]];
      const seen = new Set(["0,0"]);
      const queue = [{ dx: 0, dy: 0, pt: start }];
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        if (Math.max(Math.abs(cur.dx), Math.abs(cur.dy)) >= 11) continue;
        for (const [sx, sy] of dirs) {
          const nx = cur.dx + sx;
          const ny = cur.dy + sy;
          const key = `${nx},${ny}`;
          if (seen.has(key)) continue;
          if (!canStep(cur.pt, sx, sy)) continue;
          const pt = { x: start.x + nx * size, y: start.y + ny * sizeY };
          seen.add(key);
          if (!taken(pt)) return pt;
          queue.push({ dx: nx, dy: ny, pt });
        }
      }
    }
    for (let ring = 1; ring < 12; ring += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const point = { x: start.x + dx * size, y: start.y + dy * sizeY };
          if (!taken(point)) return point;
        }
      }
    }
    return start;
  }

  function sceneCenter() {
    const origin = geometry.gridOrigin(scene);
    return { x: origin.x + scene.width / 2, y: origin.y + scene.height / 2 };
  }

  function canMove(token, seat) {
    return seat.role === "dm" || (token.owner !== "" && token.owner === seat.name) || partyToken(token, seat);
  }
  // FG's TPTY (Token: Party vision and movement): with the GM's switch on, a player sees through every
  // player's token and may move them all.
  function partyToken(token, seat) {
    return seat.role === "player" && Boolean(tableOptions().partyVision) && Boolean(token.owner) && !token.owner.startsWith("@");
  }

  // The effects on a token's creature: its tracker entry's while it is in the
  // fight, else the token's own.
  function effectsOn(token) {
    const tracked = combatFor(token.id, token.recordId);
    return tracked?.effects ?? token.effects ?? [];
  }
  // Can this seat see the token at all? An invisible creature is shown to its
  // owner and the GM only (as a shimmer); other players are not sent it.
  function invisibleTo(token, seat) {
    if (seat.role === "dm" || token.owner === seat.name || !effectsLib) return false;
    return effectsOn(token).some((effect) => !effect.paused && effectsLib.conditionsOf(effect.label).includes("invisible"));
  }
  // What its effects show (shared/actions/effects.mjs visualOf): the GM sees
  // every effect; a player sees all but the GM's secret ones on their own
  // creatures, and only the visible conditions on others (no numbers).
  function visualFor(token, seat) {
    if (!effectsLib) return null;
    const own = seat.role === "dm" || token.owner === seat.name;
    const list = effectsOn(token).filter((effect) => seat.role === "dm" || !effect.gmOnly).filter((effect) => own || effectsLib.conditionsOf(effect.label).length > 0 || effectsLib.lightOf(effect.label) || effectsLib.darknessOf(effect.label) > 0);
    const tracked = combatFor(token.id, token.recordId);
    const out = effectsLib.visualOf(list.map((effect) => (own ? effect : { label: effect.label, paused: effect.paused, icon: effect.icon })), { concentrating: own ? tracked?.concentrating : undefined });
    // Its owner and the GM get the effects themselves (the buff bar: remove, put out, relight).
    if (own && list.length) out.list = list.map(({ id, label, duration, total, paused, icon, source, gmOnly }) => ({ id, label, duration, ...(total ? { total } : {}), ...(paused ? { paused } : {}), ...(icon ? { icon } : {}), ...(source ? { source } : {}), ...(gmOnly ? { gmOnly } : {}) }));
    return out.fx.length || out.badges.length ? out : null;
  }

  // Health for the token's dot, from its record (FG's token health dot).
  function health(token) {
    const tracked = combatFor(token.id, token.recordId);
    if (tracked) return tracked.health;
    if (!token.recordId) return null;
    const record = records.get(token.recordId);
    const hp = record?.data?.hp;
    if (!hp || !(Number(hp.total) > 0)) return null;
    return geometry.healthStatus(hp.total, hp.wounds);
  }

  // Whether a token is a character's (a player's) for FG's token options, else the GM's creature.
  function isPc(token) {
    if (token.owner) return true;
    return Boolean(token.recordId && records.get(token.recordId)?.type === "character");
  }
  // FG's token options: what this seat is shown of a token's health (bar,
  // barhover, dot, dothover; off sends none to players) and its name (off:
  // only a player's own; an unidentified name replaces the real one).
  function tokenShows(token, seat) {
    const options = tableOptions();
    // numbers: a bar on the token (the tracker shows the numbers).
    const chosen = (isPc(token) ? options.healthPc : options.healthNpc) ?? "dot";
    const set = chosen === "numbers" ? "bar" : chosen;
    const names = options.names ?? "hover";
    const effects = String((seat.role === "dm" ? options.effectsGm : isPc(token) ? options.effectsPc : options.effectsNpc) ?? "on");
    if (seat.role === "dm") return { health: options.healthGm ?? "dot", names: names === "off" ? "hover" : names, name: token.name, effects };
    const own = token.owner !== "" && token.owner === seat.name;
    return { health: set, names, name: own ? token.name : names === "off" ? "" : token.unidentified || token.name, effects };
  }

  function movesOut(token) {
    const log = logOf(token);
    if (!log.length) return {};
    return { undo: log.length, ...(onTracker(token) ? { path: [log[0].from.x, log[0].from.y, ...log.flatMap((move) => [move.to.x, move.to.y])] } : {}) };
  }

  function publicToken(token, seat, assetToken) {
    const shows = tokenShows(token, seat);
    const out = {
      id: token.id,
      recordId: token.recordId,
      name: shows.name,
      // How health and the name are drawn on this seat (FG's token options).
      healthShow: shows.health,
      namesShow: shows.names,
      elevation: token.elevation ?? 0,
      // Held by a trap: it waits for the GM (its player sees so).
      ...(token.held ? { held: true } : {}),
      ...(seat.role === "dm" ? { unidentified: token.unidentified ?? "", senses: token.senses ?? "", noSight: Boolean(token.noSight), sightAngle: token.sightAngle ?? 360 } : {}),
      x: token.x,
      y: token.y,
      squares: token.squares,
      ...(token.w && token.h ? { w: token.w, h: token.h } : {}),
      // The GM's: its own picture's id, and the folder (or wildcard) its record's tokens pick theirs from at random.
      ...(seat.role === "dm" && token.artId ? { artId: token.artId } : {}),
      ...(seat.role === "dm" && token.recordId && records.get(token.recordId) && records.get(token.recordId).type !== "character" ? { randomArt: text(records.get(token.recordId).data?.tokenRandom, "") } : {}),
      // Its picture's scale: its own, else its record's (a creature's tokens all drawn alike).
      ...(() => {
        const scale = num(token.artScale ?? (token.recordId ? records.get(token.recordId)?.data?.tokenScale : null), 1);
        return scale !== 1 && scale > 0 ? { artScale: Math.min(4, Math.max(0.2, scale)) } : {};
      })(),
      owner: token.owner,
      faction: token.faction,
      // A player's token rings in the colour they chose (Settings > You at the table), as their pings and drawings.
      color: token.owner ? colorOf(token.owner) : FACTION_COLOR[token.faction],
      hidden: token.hidden,
      mine: seat.role === "player" && token.owner === seat.name,
      // Another player's token this seat may move too (party movement).
      ...(seat.role === "player" && token.owner !== seat.name && partyToken(token, seat) ? { party: true } : {}),
      health: shows.health === "off" ? null : health(token),
      // A creature dead on the field (not a friend or a character, as the death markers): drawn faded, so the marker
      // left under it shows. Sent whatever the health option (a body is plain to see).
      ...(token.faction !== "friend" && health(token)?.status === "Dead" ? { dead: true } : {}),
      // The GM's and its owner's: how many moves can be undone, and (on the
      // combat tracker) this turn's path, where it went since its turn began.
      ...(seat.role === "dm" || (token.owner !== "" && token.owner === seat.name) ? movesOut(token) : {}),
      // Whose turn it is on the combat tracker.
      active: Boolean(combatFor(token.id, token.recordId)?.active) || (token.recordId != null && token.recordId === activeRecord()),
      light: token.light,
      vision: token.vision,
      facing: token.facing ?? null,
      seesFt: visionRange(token),
    };
    const visual = visualFor(token, seat);
    // Effects off for this seat: no signs on the token (what can be seen, flames or a glow, stays).
    if (visual && shows.effects === "off") visual.badges = [];
    if (visual && (visual.fx.length || visual.badges.length || visual.list)) out.effects = visual;
    out.effectsShow = shows.effects;
    // A character's token picture, else its portrait (FG's token from the sheet).
    const data = token.recordId ? records.get(token.recordId)?.data : null;
    // A character with none of its own: its race and class's (Kraken's pair).
    // Its own picture first (one picked at random from its record's folder).
    const own = [token.artId, data?.token, data?.portrait].find((id) => typeof id === "string" && id && hasPicture(id));
    const picture = own ?? (data && records.get(token.recordId)?.type === "character" ? artFor(data) : null);
    if (picture) {
      out.art = `/art/file?token=${assetToken}&id=${encodeURIComponent(picture)}`;
      out.video = picture.toLowerCase().endsWith(".webm");
    } else if (token.sourceId && hasArt(token.sourceId)) {
      out.art = `/table/token?token=${assetToken}&id=${encodeURIComponent(token.sourceId)}`;
      // An animated token (a .webm with its transparency) plays on the map; a .gif or animated .webp plays as a picture.
      out.video = isVideoArt(token.sourceId);
    } else if (token.recordId && (data?.token || data?.picture) && records.get(token.recordId)?.type !== "character") {
      // An NPC's own token picture, from its module (an animated one plays).
      out.art = `/table/record-art?token=${assetToken}&record=${encodeURIComponent(token.recordId)}`;
      out.video = /\.webm(@|$)/i.test(String(data?.token || data?.picture || ""));
    } else if (token.recordId && records.get(token.recordId) && records.get(token.recordId).type !== "character") {
      // A creature with no picture of its own: one of its kind from the character art (a goblin's face for a goblin).
      const face = creatureArtFor(records.get(token.recordId));
      if (face) out.art = `/art/file?token=${assetToken}&id=${encodeURIComponent(face)}`;
    }
    return out;
  }

  function polygonFor(token) {
    const doors = doorsHere();
    // A sight cone on its facing (degrees clockwise from up; the cone's start measured clockwise from east).
    const angle = token.sightAngle && token.sightAngle < 360 ? token.sightAngle : 360;
    const cone = angle < 360 ? { angle, from: (((token.facing ?? 0) - 90 - angle / 2) * Math.PI) / 180 } : null;
    const key = `${scene.id}|${token.x}|${token.y}|${token.squares}|${token.w ?? ""}x${token.h ?? ""}|${angle}|${cone ? (token.facing ?? 0) : ""}`;
    let polygon = visionCache.get(key);
    if (!polygon) {
      const { w, h } = geometry.footprint(token);
      polygon = geometry.sceneSight(scene, { x: token.x, y: token.y }, doors, (Math.min(w, h) * geometry.gridSize(scene)) / 2, "sight", 0, cone);
      visionCache.set(key, polygon);
    }
    return polygon;
  }

  // What a seat is shown of the map now. The GM sees everything. A player
  // with tokens on a line-of-sight scene sees what those tokens see; a player
  // with none sees the whole map, as in FG.
  const isWindowWall = (wall) => wall.kind === "window" || (wall.door === 1 && wall.sight === 0 && wall.move > 0);
  function viewFor(seat, assetToken) {
    if (!scene) return { sceneId: null, tokens: [], doors: [], vision: null, sight: false, locked: false, darkness: 0, lights: [], seeing: [], settings: cleanSettings({}), sceneLights: [] };
    const locked = Boolean(state.locked[scene.id]);
    const settings = settingsHere();
    const outdoor = outdoorLighting();
    const dark = outdoor.darkness;
    const interiors = interiorZones();
    const sources = lightSources();
    const per = pixelsPerUnit();
    const doors = doorsHere();
    const all = tokensHere();
    // Doors, and windows and toggle walls players may open (FG's toggleable).
    const doorList = wallsHere()
      .filter((wall) => wall.door > 0 || wall.toggle === "players" || wall.toggle === "gm")
      .map((wall) => ({ id: wall.id, group: doorGroup(wall), x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2, secret: wall.door === 2 || wall.toggle === "gm", found: Boolean(wall.found), kind: isWindowWall(wall) ? "window" : wall.door > 0 ? "door" : wall.kind, state: wall.id in doors ? doors[wall.id] : wall.ds, ...(wall.doorKind ? { doorKind: wall.doorKind } : {}), ...(wall.doorSounds ? { doorSounds: wall.doorSounds } : {}) }));
    const mask = maskHere();
    const groups = groupsHere();
    // FG's ambient light: its tint always; its areas (where it falls, the rest at the scene's darkness) unless the GM
    // set the darkness by hand, which then holds everywhere.
    const ambientNow = settings.clockLight
      ? { color: outdoor.tint, darkness: dark, areas: [] }
      : scene.ambient
        ? { color: scene.ambient.color, darkness: scene.ambient.darkness, areas: settingsHere().darkness == null ? scene.ambient.areas ?? [] : [] }
        : null;
    const interiorsOut = interiors.map((z) => ({ id: z.id, points: z.points, darkness: z.darkness ?? 0.92 }));
    const walls = wallsHere();
    // Clip persistent animated hazards against solid walls & closed doors (sense "move":
    // walls, closed doors/shutters/windows, terrain & Walls of Force stop fire/steam/blades;
    // opening a door or window immediately lets the hazard shoot through).
    const vfxPropsOut = (() => {
      const list = vfxPropsHere();
      if (!list.length || !walls.length) return list;
      return list.map((prop) => {
        if (prop.kind === "tesla-arc") {
          const hit = geometry.firstBlock(walls, doors, { x: prop.x, y: prop.y }, { x: prop.x2, y: prop.y2 });
          const arcBlocked = hit !== null && hit > 1e-4 && hit < 1 - 1e-4;
          return arcBlocked ? { ...prop, arcBlocked: true } : prop;
        }
        const rad = Math.max(24, Number(prop.radius) || 140);
        const reach =
          prop.kind === "flame-jet" || prop.kind === "steam-vent"
            ? Math.ceil(rad * 2.15)
            : prop.kind === "fire-wheel" || prop.kind === "portal" || prop.kind === "rune-circle"
              ? Math.ceil(rad * 1.12)
              : Math.ceil(rad * 0.95);
        const key = `V|${scene.id}|${prop.x}|${prop.y}|${reach}`;
        let clip = visionCache.get(key);
        if (!clip) {
          clip = geometry.sceneSight(scene, { x: prop.x, y: prop.y }, doors, 0, "move", reach, null);
          visionCache.set(key, clip);
        }
        return clip.length >= 6 ? { ...prop, clip } : prop;
      });
    })();
    const shared = { sceneId: scene.id, sight: sightOn(), locked, darkness: dark, ambient: ambientNow, interiors: interiorsOut, settings: { grid: settings.grid, weather: settings.weather, darkness: settings.darkness, clockLight: settings.clockLight, diagonal: settings.diagonal, diagonalRule: diagonalNow(), playerDrawing: playerDrawingNow() }, drawings: drawingsHere(), deathMarkers: deathMarkersHere(), mask: mask.on || mask.shapes.length ? mask : null, groups, fx: fxHere(), vfxProps: vfxPropsOut, templates: templatesFor(seat) };
    const lightOut = (list) => list.map(({ id, x, y, brightPx, dimPx, brightFt, color, polygon, animation, speed, angle, rotation, intensity, falloff, dimFalloff, bounceCut }) => ({ id, x, y, brightPx, dimPx, ...(brightFt !== undefined ? { brightFt } : {}), color, polygon, ...(animation ? { animation, speed } : {}), ...(angle != null ? { angle, rotation: rotation ?? 0 } : {}), ...(intensity != null ? { intensity } : {}), ...(falloff != null ? { falloff } : {}), ...(dimFalloff != null ? { dimFalloff } : {}), ...(bounceCut != null ? { bounceCut } : {}) }));
    if (seat.role === "dm") {
      return {
        ...shared,
        tokens: all.map((token) => publicToken(token, seat, assetToken)),
        doors: doorList,
        vision: null,
        lights: lightOut(sources),
        // The sounds placed on the map (the GM hears them through the player vision preview).
        mapSounds: soundsHere(),
        sounds: [],
        // Moves players asked for while movement is locked, for the GM's approval strip.
        moveRequests: requestsHere(),
        // Tokens a trap holds, for the GM's Traps sprung strip: the trap, and the save and damage rolled so far.
        held: all.filter((token) => token.held).map((token) => ({ tokenId: token.id, name: token.name, held: token.held, region: regionsHere().find((region) => region.id === token.held.region) ?? null })),
        // Every region (traps and their notes too), and the difficult terrain the ruler counts.
        regions: regionsHere(),
        terrain: terrainOut(),
        darkAreas: darknessSources(),
        trueSeeing: [],
        seeing: [],
        sceneLights: lightsHere(),
        walls: wallsHere(),
        labels: labelsHere(),
        tiles: tilesHere().map((tile) => tileOut(tile, assetToken)),
      };
    }
    const shown = all.filter((token) => (!token.hidden && !invisibleTo(token, seat)) || (seat.looking && seat.tokenId && token.id === seat.tokenId));
    // Per-token vision preview (GM clicked a single token while previewing): see solely through that token's eyes.
    // Otherwise: Player vision preview shows every player's tokens at once, or a single player's own tokens.
    const unheldCharacter = (token) => seat.everyone && !token.owner && Boolean(token.recordId) && records.get?.(token.recordId)?.type === "character";
    const mine = seat.tokenId
      ? all.filter((token) => token.id === seat.tokenId)
      : shown.filter((token) => token.owner === seat.name || ((seat.everyone || partyToken(token, seat)) && token.owner && !token.owner.startsWith("@")) || unheldCharacter(token));
    // The tokens that see for their player: a token with no sight shows them nothing (all of them blind: nothing but themselves).
    const seers = mine.filter((token) => !token.noSight);
    // Line of sight on (the default for every shared map) or the GM's vision preview (seat.looking):
    // players only see what their placed tokens see. Without a token on the map, vision is [] (solid black)
    // until the GM places their token or actively reveals the whole map (setSight(false)).
    const vision = sightOn() || seat.looking ? seers.map(polygonFor) : null;
    const exploredOwner = seat.tokenId ? (mine[0]?.owner || "") : seat.name;
    const exploredCount = seat.everyone
      ? Object.values(state.explored[scene.id] ?? {}).reduce((sum, list) => sum + list.length, 0)
      : (state.explored[scene.id]?.[exploredOwner] ?? []).length;
    const blackedOut = Boolean(vision && vision.length === 0 && exploredCount === 0);
    const slack = geometry.gridSize(scene) * 0.05;
    // A hidden token's light neither reaches a player nor lights anything for them.
    const shining = sources.filter((light) => !light.hidden);
    // In the dark, a player sees only lit places and what their own tokens'
    // darkvision reaches (inside that token's line of sight).
    // C&C (PHB): bright light, such as a lantern's or a torch's, spoils deepvision
    // and darkvision: a token standing in a light's bright light sees only by light.
    const spoils = records.list({ type: "siegegame" }).length > 0;
    const spoiled = spoils && dark > 0 ? mine.filter((token) => visionRange(token) > 0 && geometry.brightlyLit(token.x, token.y, shining)).map((token) => token.id) : [];
    // Each token's senses: blindsight perceives what is near as darkvision does (and in
    // magical darkness); truesight and Devil's Sight see in magical darkness.
    const senses = new Map(mine.map((token) => [token.id, sensesOf(token)]));
    const seeing = seers
      .map((token, index) => {
        // Darkvision (a bright light spoils it in C&C); blindsight, truesight and Devil's Sight see in the dark too.
        const sense = senses.get(token.id);
        const dark = spoiled.includes(token.id) ? 0 : sense.darkvision;
        // Truesight and Devil's Sight see normally (in colour) in the dark; darkvision only in shades of grey.
        const colour = Math.max(sense.truesight, sense.devilsight) >= Math.max(dark, sense.blindsight);
        return { x: token.x, y: token.y, radiusPx: Math.max(dark, sense.blindsight, sense.truesight, sense.devilsight) * per, polygon: vision ? vision[index] : null, ...(colour ? { colour: true } : {}) };
      })
      .filter((item) => item.radiusPx > 0);
    const trueSeeing = seers
      .map((token, index) => {
        const sense = senses.get(token.id);
        return { x: token.x, y: token.y, radiusPx: Math.max(sense.truesight, sense.devilsight, sense.blindsight) * per, polygon: vision ? vision[index] : null };
      })
      .filter((item) => item.radiusPx > 0);
    const within = (list, x, y) => list.some((item) => Math.hypot(x - item.x, y - item.y) <= item.radiusPx && (!item.polygon || geometry.pointInPolygon(x, y, item.polygon)));
    // A darkness the GM keeps hidden darkens nothing for the players yet.
    const darkAreas = darknessSources().filter((area) => !area.hidden);
    // Tremorsense: what touches the ground within its reach, through walls, by a token on the ground.
    const tremor = mine.filter((token) => senses.get(token.id).tremorsense > 0 && !(token.elevation > 0));
    const felt = (token) => !(token.elevation > 0) && tremor.some((by) => by !== token && Math.hypot(by.x - token.x, by.y - token.y) <= senses.get(by.id).tremorsense * per);
    // Twilight vision: a moonlit night is like dusk, and dim light is enough.
    const twilight = mine.some((token) => token.recordId && geometry.hasTwilightVision(records.get(token.recordId)?.data?.senses));
    const needsLightAt = (x, y) => {
      if (mine.length === 0) return false;
      const localDark = interiors.length ? darkAt(x, y, dark, interiors) : dark;
      return twilight ? localDark >= 1 : localDark >= geometry.NEEDS_LIGHT;
    };
    // Inside FG's ambient areas the ambient light is enough to see by, when it is light enough.
    const ambientAreas = scene.ambient && !settings.clockLight && settingsHere().darkness == null && scene.ambient.darkness < geometry.NEEDS_LIGHT ? scene.ambient.areas ?? [] : [];
    const inAmbient = (x, y) => ambientAreas.some((points) => geometry.pointInPolygon(x, y, points));
    const visibleInDark = (x, y) =>
      mine.length > 0 && within(darkAreas, x, y) ? within(trueSeeing, x, y) : !needsLightAt(x, y) || geometry.lit(x, y, shining) || within(seeing, x, y) || inAmbient(x, y);
    // Nothing under the GM's mask reaches a player (FG: tokens under the mask are hidden), but their own tokens.
    const sighted = (token) => (!vision || geometry.seen(token.x, token.y, vision, slack)) && visibleInDark(token.x, token.y);
    const sensedOnly = new Set();
    const tokens = shown.filter((token) => {
      if (token.owner === seat.name || mine.includes(token)) return true;
      if (masked(token.x, token.y)) return false;
      if (sighted(token)) return true;
      if (!felt(token)) return false;
      sensedOnly.add(token.id);
      return true;
    });
    // A point a player can actually see right now: unmasked, strictly inside their LOS polygon (zero slack so
    // nothing leaks through a solid stone wall), and lit by light / darkvision / ambient.
    const pointInView = (x, y) => !masked(x, y) && (!vision || geometry.seen(x, y, vision, 0)) && visibleInDark(x, y);
    const exploredPolys = seat.everyone
      ? Object.values(state.explored[scene.id] ?? {}).flat()
      : (state.explored[scene.id]?.[exploredOwner] ?? []);
    const doorReachPx = geometry.gridSize(scene) * 1.35;
    // A door is clickable when it is lit in LOS, OR within arm's reach (~1 square) in LOS even in darkness
    // (you can feel a door right in front of you), OR already explored earlier. Distant unlit unexplored doors stay hidden.
    const doorVisibleAt = (x, y) => {
      if (masked(x, y)) return false;
      if (pointInView(x, y)) return true;
      if ((!vision || geometry.seen(x, y, vision, 0)) && mine.some((token) => Math.hypot(x - token.x, y - token.y) <= doorReachPx)) return true;
      return exploredPolys.some((poly) => geometry.pointInPolygon(x, y, poly));
    };
    // Doors: group multi-side FG door boxes and test only their actual faces (never tiny wall-thickness endcaps
    // peeking at a wall corner). Sample points along each face nudged 2px into each adjacent room.
    const doorGroups = new Map();
    for (const door of doorList) {
      if (door.secret && !door.found) continue;
      let list = doorGroups.get(door.group);
      if (!list) {
        list = [];
        doorGroups.set(door.group, list);
      }
      list.push(door);
    }
    const seenGroups = new Set();
    for (const [group, sides] of doorGroups) {
      const lengths = sides.map((side) => Math.hypot(side.x2 - side.x1, side.y2 - side.y1));
      const maxLen = Math.max(0, ...lengths);
      const visible = sides.some((side, index) => {
        const len = lengths[index];
        if (len < 1e-3) return false;
        // For 4-sided door boxes, skip thin endcaps that sit flush with an adjoining wall.
        if (sides.length > 2 && len < maxLen * 0.6) return false;
        const nx = -(side.y2 - side.y1) / len;
        const ny = (side.x2 - side.x1) / len;
        const eps = 2;
        for (const t of [0.3, 0.5, 0.7]) {
          const px = side.x1 + (side.x2 - side.x1) * t;
          const py = side.y1 + (side.y2 - side.y1) * t;
          if (doorVisibleAt(px + nx * eps, py + ny * eps) || doorVisibleAt(px - nx * eps, py - ny * eps)) return true;
        }
        return false;
      });
      if (visible) seenGroups.add(group);
    }
    const playerDoors = doorList.filter((door) => (!door.secret || door.found) && seenGroups.has(door.group));
    const pointExplored = (x, y) => pointInView(x, y) || (!masked(x, y) && exploredPolys.some((poly) => geometry.pointInPolygon(x, y, poly)));
    const tilePoints = (tile) => [
      [0.5, 0.5],
      [0.15, 0.15],
      [0.85, 0.15],
      [0.15, 0.85],
      [0.85, 0.85],
    ].map(([u, v]) => [tile.x + tile.width * u, tile.y + tile.height * v]);
    return {
      // A token felt by tremorsense alone is marked so (a shape, not a sight of it).
      tokens: tokens.map((token) => (sensedOnly.has(token.id) ? { ...publicToken(token, seat, assetToken), name: "", health: null, art: undefined, video: undefined, light: null, sensed: true } : publicToken(token, seat, assetToken))),
      ...shared,
      // The placed sounds they hear now, and how loud (never where they are).
      sounds: soundsHeard(mine),
      // Their own moves waiting for the GM (or ALL waiting moves when the GM is in Player Vision Preview!).
      moveRequests: seat.looking ? requestsHere() : requestsHere().filter((request) => request.by === seat.name),
      terrain: blackedOut ? [] : terrainOut(),
      ...(blackedOut ? { templates: [] } : {}),
      // The traps the GM has shown them: where they are, nothing of what they do.
      traps: blackedOut ? [] : regionsHere().filter((region) => region.revealed && (region.kind === "trap" || region.kind === "pit")).map(({ id, kind, points }) => ({ id, kind, points })),
      // Magical darkness reaching what the player sees, and where their truesight sees through it.
      darkAreas: darkAreas.filter((area) => !area.hidden && (!vision || mine.some((token) => Math.hypot(token.x - area.x, token.y - area.y) <= area.radiusPx) || vision.some((polygon) => geometry.polygonsOverlap(area.polygon, polygon)))).map(({ hidden: _hidden, ...area }) => area),
      trueSeeing,
      doors: playerDoors.map(({ secret, found, ...door }) => door),
      vision,
      // Only the lights that reach what the player sees now: a light's polygon
      // is the outline of its room, and an unseen room's outline is the GM's.
      lights: lightOut(vision ? shining.filter((light) => geometry.seen(light.x, light.y, vision) || mine.some((token) => geometry.pointInPolygon(token.x, token.y, light.polygon)) || vision.some((polygon) => geometry.polygonsOverlap(light.polygon, polygon))) : shining),
      seeing,
      twilight,
      // Tokens of this player whose darkvision a bright light spoils now.
      ...(spoiled.length ? { spoiled } : {}),
      sceneLights: [],
      // Labels: not hidden, in a group players see, strictly in LOS and lit (never behind walls or in darkness).
      // Paint in a group players may not see, and the GM's own FX, stay with the GM.
      // Paint wholly under the mask stays with the GM too (a player's own lines are theirs).
      drawings: blackedOut ? [] : drawingsHere().filter((line) => groupLets(line.group, seat) && (line.by === seat.name || !drawnUnderMask(line))),
      deathMarkers: blackedOut ? [] : deathMarkersHere().filter((marker) => pointInView(marker.x, marker.y)),
      fx: blackedOut ? [] : fxHere().filter((layer) => layer.players && layer.shown && groupLets(layer.group, seat)),
      vfxProps: blackedOut
        ? []
        : vfxPropsOut.filter((prop) => {
            if (!prop.players) return false;
            const originMasked = masked(prop.x, prop.y);
            if (originMasked && !(prop.kind === "tesla-arc" && !masked(prop.x2, prop.y2))) return false;
            if (!vision) return true;
            if (geometry.seen(prop.x, prop.y, vision)) return true;
            if (prop.kind === "tesla-arc" && geometry.seen(prop.x2, prop.y2, vision)) return true;
            if (prop.clip && prop.clip.length >= 6) {
              return mine.some((token) => geometry.pointInPolygon(token.x, token.y, prop.clip)) || vision.some((polygon) => geometry.polygonsOverlap(prop.clip, polygon));
            }
            return geometry.seen(prop.x, prop.y, vision, Math.max(24, Number(prop.radius) || 140));
          }),
      labels: blackedOut
        ? []
        : labelsHere()
            .filter((label) => !label.hidden && (label.public || (!label.link && label.icon !== "pin")) && groupLets(label.group, seat) && pointInView(label.x, label.y))
            .map((label) => (label.link && label.link.kind === "record" && !records.get(label.link.id, seat) ? { ...label, link: null } : label)),
      groups: groups.filter((group) => group.shown && group.players).map(({ name }) => ({ name })),
      // Image layers / placed assets: never hidden, never outside LOS/light (below-floor tiles stay visible once explored).
      tiles: blackedOut
        ? []
        : tilesHere()
            .filter((tile) => {
              if (tile.hidden || !groupLets(tile.group, seat)) return false;
              const pts = tilePoints(tile);
              if (pts.every(([px, py]) => masked(px, py))) return false;
              if (!vision) return true;
              const check = tile.level === "below" ? pointExplored : pointInView;
              return pts.some(([px, py]) => check(px, py));
            })
            .map(({ locked: _locked, ...tile }) => tileOut(tile, assetToken)),
    };
  }

  function findToken(id) {
    const token = tokensHere().find((item) => item.id === id);
    if (!token) throw new Error(`No token ${id} on this scene.`);
    return token;
  }

  function templatesHere() {
    if (!scene) return [];
    state.templates = state.templates ?? {};
    state.templates[scene.id] = state.templates[scene.id] ?? [];
    return state.templates[scene.id];
  }
  // A template where it is now: an emanation sits on its token.
  function placed(template) {
    if (!template.attach) return template;
    const token = tokensHere().find((item) => item.id === template.attach);
    return token ? { ...template, x: token.x, y: token.y } : template;
  }
  // Everyone sees the templates, but one on a token they are not shown.
  function templatesFor(seat) {
    const tokens = tokensHere();
    return templatesHere()
      .filter((template) => !template.attach || seat.role === "dm" || (() => {
        const token = tokens.find((item) => item.id === template.attach);
        return token && !token.hidden && !invisibleTo(token, seat);
      })())
      .map(placed);
  }
  // The tokens a template covers (shared/actions/areas.mjs: any square they fill
  // whose centre is inside; walls that stop movement stop it).
  function tokensInTemplate(template) {
    if (!scene || !areas) return [];
    const shape = areas.toPixels(placed(template), geometry.gridSize(scene), units());
    return areas.tokensIn(shape, tokensHere(), { gridPx: geometry.gridSize(scene), gridPxY: geometry.gridSizeY(scene), gridless: geometry.gridKind(scene) === "none", walls: wallsHere(), doors: doorsHere(), firstBlock: geometry.firstBlock });
  }

  return {
    ready: Promise.all([geometryReady, actionsReady]),
    scene: () => scene,
    units,
    // Area templates: placed by anyone (a player's in their colour), moved or
    // removed by their placer or the GM; the GM clears them all.
    templates: () => templatesHere().map(placed),
    placeTemplate(input, seat) {
      if (!scene) throw new Error("No scene is open.");
      const template = cleanTemplate({ ...input, id: undefined, by: seat.role === "dm" ? "" : seat.name, color: input?.color ?? seat.color ?? colorOf(seat.name) });
      if (!template) throw new Error("A template needs a shape (circle, cone, line, square), a place and a size.");
      if (template.attach && !tokensHere().some((token) => token.id === template.attach)) delete template.attach;
      const list = templatesHere();
      list.push(template);
      if (list.length > MAX_TEMPLATES) list.splice(0, list.length - MAX_TEMPLATES);
      changed({ keepVision: true });
      return placed(template);
    },
    moveTemplate(id, patch, seat) {
      const template = templatesHere().find((item) => item.id === id);
      if (!template) throw new Error("That template is gone.");
      if (seat.role !== "dm" && template.by !== seat.name) throw new Error("You can move only your own templates.");
      Object.assign(template, cleanTemplate({ ...template, ...patch, id: template.id, by: template.by }) ?? {});
      changed({ keepVision: true });
      return placed(template);
    },
    removeTemplate(id, seat) {
      const list = templatesHere();
      const template = list.find((item) => item.id === id);
      if (!template) throw new Error("That template is gone.");
      if (seat.role !== "dm" && template.by !== seat.name) throw new Error("You can remove only your own templates.");
      list.splice(list.indexOf(template), 1);
      changed({ keepVision: true });
      return template;
    },
    clearTemplates(seat, { turn = false } = {}) {
      if (!turn && seat.role !== "dm") throw new Error("Only the GM clears every template.");
      const list = templatesHere();
      const kept = list.filter((template) => turn && !template.turn);
      const gone = list.length - kept.length;
      if (gone) {
        state.templates[scene.id] = kept;
        changed({ keepVision: true });
      }
      return gone;
    },
    tokensInTemplate,
    // Where a spell's area goes when its caster (a token, or null) points at x, y (shared/actions/areas.mjs place).
    areaAt(area, token, x, y) {
      if (!scene || !areas) throw new Error("No scene is open.");
      const origin = geometry.gridOrigin(scene);
      return areas.place(area, token, num(x, 0), num(y, 0), { gridPx: geometry.gridSize(scene), gridPxY: geometry.gridSizeY(scene), originX: origin.x, originY: origin.y, feetPerSquare: units(), gridless: geometry.gridKind(scene) === "none" });
    },
    // A token's own effects (one not on the tracker): put on, changed, taken off, all taken (it joins the tracker).
    tokenEffects(id) {
      return findToken(id).effects ?? [];
    },
    setTokenEffects(id, list) {
      const token = findToken(id);
      const clean = (Array.isArray(list) ? list : []).map(cleanEffect).filter(Boolean).slice(0, 30);
      if (clean.length) token.effects = clean;
      else delete token.effects;
      changed({ keepVision: true });
      return token.effects ?? [];
    },
    // Game time passes for the effects on tokens out of the fight (the calendar): see tableServer. Every scene's tokens,
    // not only the open one's: a torch lit on a map the GM has put away burns down all the same.
    tokensWithEffects: () => Object.values(state.tokens ?? {}).flatMap((list) => (Array.isArray(list) ? list : [])).filter((token) => token.effects?.length),
    // A token's effects set where it stands, on whichever scene (the calendar's time passing).
    setEffectsOn(token, list) {
      const clean = (Array.isArray(list) ? list : []).map(cleanEffect).filter(Boolean).slice(0, 30);
      if (clean.length) token.effects = clean;
      else delete token.effects;
      if (tokensHere().includes(token)) changed({ keepVision: true });
      else onChange?.();
      return token.effects ?? [];
    },
    squareCenter,
    squareOf,
    canReach(from, to) {
      if (!scene || !sightOn() || !from || !to) return true;
      return geometry.firstBlock(wallsHere(), doorsHere(), from, to) === null;
    },
    squareSize: () => (scene ? geometry.gridSize(scene) : 0),
    // A grid corner (col, row: its top-left square's), on the grid as the GM set it: its offset, a cell's
    // width and (unlinked) its own height. Null on a hex grid (no square corners there); a map with its grid
    // turned off (none) still counts squares of its size.
    squareCorner(col, row) {
      if (!scene || geometry.gridKind(scene).startsWith("hex")) return null;
      const origin = geometry.gridOrigin(scene);
      return { x: origin.x + Number(col) * geometry.gridSize(scene), y: origin.y + Number(row) * geometry.gridSizeY(scene) };
    },
    // A new scene from the GM. Its Foundry tokens and lights become the
    // table's the first time it is shown; after that the table's own are kept.
    setScene(next) {
      scene = next;
      visionCache.clear();
      // The imported walls become the table's the first time; after that the table's own are kept.
      // A wall of the scene as the table keeps it: its kind from its senses (Foundry's walls, FG's read as them).
      const importWall = (wall) => {
        // FG windows are toggleable occluders that allow vision (sight 0) while blocking movement (move 20).
        const fgWindow = wall.door === 1 && Number(wall.sight) === 0 && Number(wall.move) !== 0;
        return cleanWall({
          ...wall,
          kind: wall.door === 2 ? "secret" : fgWindow ? "window" : wall.door === 1 ? "door" : Number(wall.sight) === 10 ? "terrain" : Number(wall.sight) === 0 && Number(wall.move) !== 0 ? "invisible" : Number(wall.move) === 0 && Number(wall.sight) !== 0 ? "ethereal" : Number(wall.sight) === 30 ? "window" : "wall",
          ...(fgWindow ? { door: 0, toggle: "players" } : {}),
          ...(Number(wall.sight) === 30 ? { sight: 30, light: Number(wall.light ?? 30), toggle: "none" } : {}),
        });
      };
      // The map's movement lock the first time it opens (FG's Token Movement Lock); the GM's choice after.
      if (state.locked[next.id] === undefined && next.tokenLock) state.locked[next.id] = true;
      // The imported walls become the table's the first time; after that the table's own are kept.
      // If a map was opened earlier when its pack had no walls (saving an empty []), and the pack is
      // later updated with walls, import them unless the GM explicitly cleared walls on this scene.
      const importWallsNow = !state.walls[next.id] || (state.walls[next.id].length === 0 && !state.wallsCleared[next.id] && (next.walls?.length ?? 0) > 0);
      if (importWallsNow) {
        state.walls[next.id] = (next.walls ?? []).map(importWall).filter(Boolean);
      } else {
        // Kept from a reading since put right (0.1.0-beta.1: a newer FG module's walls fell a whole picture off, its
        // terrain read as doors): when nearly all the imported walls kept are off the import by one and the same
        // amount, they become the import's (a door keeps whether it is open or locked); a wall the GM moved by hand is
        // not off by that amount and stays as it is.
        const fresh = new Map((next.walls ?? []).filter((wall) => wall?.id).map((wall) => [String(wall.id), wall]));
        const kept = state.walls[next.id].filter((wall) => fresh.has(wall.id));
        const deltaOf = (wall) => `${Math.round(wall.x1 - Number(fresh.get(wall.id).x1))},${Math.round(wall.y1 - Number(fresh.get(wall.id).y1))}`;
        const counts = new Map();
        for (const wall of kept) counts.set(deltaOf(wall), (counts.get(deltaOf(wall)) ?? 0) + 1);
        const [shift, many] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ["0,0", 0];
        if (shift !== "0,0" && kept.length >= 4 && many >= kept.length * 0.9) {
          state.walls[next.id] = state.walls[next.id]
            .map((wall) => {
              if (!fresh.has(wall.id) || deltaOf(wall) !== shift) return wall;
              const put = importWall(fresh.get(wall.id));
              return put ? { ...put, ...(put.door ? { ds: wall.ds } : {}) } : wall;
            })
            .filter(Boolean);
        }
      }
      liveScene();
      // A bundle's regions the first time (Foundry's: a Pause Game behaviour is a trap,
      // Modify Movement Cost difficult terrain, Teleport Token a teleport).
      if (!state.regions[next.id] || (state.regions[next.id].length === 0 && (next.regions?.length ?? 0) > 0)) {
        state.regions[next.id] = (Array.isArray(next.regions) ? next.regions : [])
          .flatMap((region) => (Array.isArray(region.polygons) ? region.polygons : []).map((points, index) => cleanRegion({ id: `${region.id}-${index}`.slice(0, 64), kind: region.kind ?? (region.trap ? "trap" : null), name: region.name, note: region.note ?? "", points, cost: region.cost, to: region.to })))
          .filter(Boolean)
          .slice(0, MAX_REGIONS);
      }
      if (!state.lights[next.id] || (state.lights[next.id].length === 0 && !state.lightsCleared[next.id] && (next.lights?.length ?? 0) > 0)) {
        state.lights[next.id] = (next.lights ?? [])
          .map((light) => cleanLight({ id: light.id, x: light.x, y: light.y, bright: light.bright, dim: light.dim, color: light.color, on: !light.hidden, ...(light.animation ? { animation: light.animation, speed: light.speed } : {}) }))
          .filter(Boolean);
      }
      if (!state.tokens[next.id]) {
        const size = geometry.gridSize(next);
        state.tokens[next.id] = next.tokens
          .map((token) =>
            cleanToken({
              id: `f-${token.id}`.slice(0, 40),
              sourceId: token.id,
              name: token.name,
              x: token.x + token.width / 2,
              y: token.y + token.height / 2,
              squares: Math.max(token.width, token.height) / size,
              w: token.width / size,
              h: token.height / size,
              faction: token.disposition === 1 ? "friend" : token.disposition === -1 ? "foe" : "neutral",
              hidden: token.hidden,
            }),
          )
          .filter(Boolean)
          .slice(0, MAX_TOKENS);
        onChange();
      }
    },
    tokens: () => tokensHere(),
    // A character given to another player, released or kept by the GM: its tokens on every map follow.
    reown(recordId, owner) {
      let changedAny = false;
      for (const list of Object.values(state.tokens)) {
        for (const token of list ?? []) {
          if (token && token.recordId === recordId && token.owner !== owner) {
            token.owner = owner;
            changedAny = true;
          }
        }
      }
      if (changedAny) changed();
      return changedAny;
    },
    viewFor,
    sightOn,
    setSight(on) {
      if (!scene) throw new Error("No scene is open.");
      state.sight[scene.id] = Boolean(on);
      changed();
    },
    // FG's token lock: players cannot move their tokens until the GM unlocks.
    lockedNow: () => Boolean(scene && state.locked[scene.id]),
    setLocked(on) {
      if (!scene) throw new Error("No scene is open.");
      state.locked[scene.id] = Boolean(on);
      changed({ keepVision: true });
    },
    // Places a token. A player may place only a character they own, once
    // (FG: a player drags their character onto a shared map), and only:
    // - while the GM has not locked token movement;
    // - on the map;
    // - on a line-of-sight scene where the party has tokens, where the party sees now;
    // - on one where the party has none, only if that character has never been
    //   on this map: once it has, the GM puts it back (no teleporting by
    //   taking a token off and dropping it somewhere new).
    place(input, seat) {
      if (!scene) throw new Error("No scene is open.");
      const record = input.recordId ? records.get(input.recordId, seat) : null;
      if (input.recordId && !record) throw new Error("You cannot place that.");
      const player = seat.role !== "dm";
      if (player && (!record || record.owner !== seat.name)) throw new Error("You can place only your own character.");
      const pc = record && record.type === "character";
      if (pc && !input.allowSecond) {
        const existing = tokensHere().find((token) => token.recordId === record.id);
        if (existing) return existing;
      }
      // The party's token (the party sheet's): one a map; dropped again, it moves there.
      if (record?.type === "party") {
        const existing = tokensHere().find((token) => token.recordId === record.id);
        if (existing) {
          if (Number.isFinite(input.x) && Number.isFinite(input.y)) {
            existing.x = input.x;
            existing.y = input.y;
            changed();
          }
          return existing;
        }
      }
      if (player && state.locked[scene.id]) throw new Error("The GM has locked token movement.");
      if (tokensHere().length >= MAX_TOKENS) throw new Error("This scene has too many tokens.");
      // A starship's by its tonnage; anyone else's by its space.
      // The party's token marks where the party is on a big map: a twelfth of the map's shorter side, so it shows.
      const partySize = () => Math.max(1, Math.round(Math.min(scene.width, scene.height) / 12 / Math.max(1, geometry.gridSize(scene))));
      const sized = record?.type === "starship" ? require("./starships.cjs").shipSquares(record.data?.tons) : record?.type === "party" ? partySize() : record ? geometry.tokenSquares(record.data?.space, units()) : 1;
      // Width and height in squares (a cart 2 x 1): not square, its squares is the larger.
      // One of them given: the other is its size in squares.
      const wantW = input.width ?? input.w;
      const wantH = input.height ?? input.h;
      const base = Math.min(50, Math.max(0.25, num(input.squares, sized)));
      const given = wantW !== undefined || wantH !== undefined;
      const rect = given ? rectOf(wantW ?? base, wantH ?? base) : {};
      const squares = rect.w ? Math.max(rect.w, rect.h) : given ? Math.min(50, Math.max(0.25, num(wantW ?? wantH, base))) : base;
      const size = rect.w ? { ...rect, squares } : squares;
      let point;
      if (Number.isFinite(input.col) && Number.isFinite(input.row)) point = squareCenter(input.col, input.row, size);
      else if (Number.isFinite(input.x) && Number.isFinite(input.y)) point = { x: input.x, y: input.y };
      else point = sceneCenter();
      point = freeSpot(point.x, point.y, size);
      if (player) {
        const offset = geometry.sceneOrigin(scene);
        if (!(point.x >= offset.x && point.y >= offset.y && point.x <= offset.x + scene.width && point.y <= offset.y + scene.height)) throw new Error("Place your token on the map.");
        if (sightOn()) {
          const party = tokensHere().filter((token) => token.owner !== "" && !token.hidden);
          if (party.length > 0) {
            if (!geometry.seen(point.x, point.y, party.map(polygonFor), 0)) throw new Error("Place your token where the party can see.");
          } else {
            throw new Error(record && enteredHere().includes(record.id) ? `${record.name} has been on this map: the GM places it again.` : "The GM places your token on this map first.");
          }
        }
      }
      // Its picture (the GM's): one named, else one at random from a folder or wildcard given, else from its record's.
      const pattern = seat.role === "dm" ? (input.randomArt ?? (record && record.type !== "character" ? record.data?.tokenRandom : null)) : null;
      const artId = seat.role === "dm" && typeof input.art === "string" && hasPicture(input.art) ? input.art : pattern ? randomArtPick(pattern, artIds(), random) : null;
      const token = cleanToken({
        recordId: record?.id ?? null,
        name: input.name || record?.name || "Token",
        x: point.x,
        y: point.y,
        squares,
        ...rect,
        ...(artId ? { artId } : {}),
        owner: pc ? record.owner : seat.role === "dm" ? text(input.owner, "") : seat.name,
        faction: input.faction ?? (pc ? "friend" : "foe"),
        hidden: seat.role === "dm" && Boolean(input.hidden),
        // What players call it until it is known (an encounter's unidentified creature).
        ...(seat.role === "dm" && input.unidentified ? { unidentified: text(input.unidentified, "") } : {}),
      });
      tokensHere().push(token);
      if (pc) markEntered(record.id);
      changed({ keepVision: true });
      return token;
    },
    // Moves a token. Players are stopped by walls and closed doors on a
    // line-of-sight scene; the GM is not (as in FG).
    move(id, to, seat, { snap = true, collide, routed = false } = {}) {
      if (!scene) throw new Error("No scene is open.");
      const token = findToken(id);
      if (!canMove(token, seat)) throw new Error("That is not your token.");
      if (seat.role !== "dm" && token.held) throw new Error(`${token.name}: The trap holds it: the GM decides what happens.`);
      if (seat.role !== "dm" && state.locked[scene.id] && !String(seat.name ?? "").startsWith("@")) {
        // Locked: the move becomes a request with its path on the GM's map (not a play test's token).
        const request = requestMove(token, to, seat);
        changed({ keepVision: true });
        return { token, blocked: false, requested: true, request };
      }
      const blockByWalls = collide ?? (seat.role !== "dm" && sightOn());
      // A square grid, snapped, a wall or a closed door across the straight line: the token walks round it square by
      // square (the shortest walk, as the drag showed it), its path kept as one move. None reaches it: a player is
      // stopped at the wall as before; the GM goes straight (FG's GM moves through walls). Alt: straight, as dropped.
      if (snap && !routed && Number(token.squares) <= 1 && !token.w && geometry.gridKind(scene) === "square") {
        const from = { x: token.x, y: token.y };
        const target = geometry.snapCenter(scene, Number(to.x), Number(to.y), 1);
        if (geometry.firstBlock(wallsHere(), doorsHere(), from, target) !== null) {
          const route = geometry.routeSquares(scene, wallsHere(), doorsHere(), from, target, { diagonal: diagonalNow(), costAt: terrainCost() });
          if (route && route.length > 2) return this.moveVia(id, route.slice(1), seat, { snap, collide, routed: true });
        }
      }
      const result = stepToken(token, to, seat, { snap, collide: blockByWalls });
      changed({ keepVision: true });
      return { token, ...result };
    },
    // The walk a move would take (the drag's preview, for a player who is never sent the walls): square centres round
    // the walls, or the straight line when nothing is in the way. Only the seat's own tokens.
    routeOf(id, to, seat) {
      if (!scene) throw new Error("No scene is open.");
      const token = findToken(id);
      if (!canMove(token, seat)) throw new Error("That is not your token.");
      const from = { x: token.x, y: token.y };
      const target = Number(token.squares) <= 1 && !token.w ? geometry.snapCenter(scene, num(to?.x, from.x), num(to?.y, from.y), 1) : { x: num(to?.x, from.x), y: num(to?.y, from.y) };
      if (geometry.gridKind(scene) !== "square" || Number(token.squares) > 1 || token.w || geometry.firstBlock(wallsHere(), doorsHere(), from, target) === null) return { points: [from, target], routed: false };
      const route = geometry.routeSquares(scene, wallsHere(), doorsHere(), from, target, { diagonal: diagonalNow(), costAt: terrainCost() });
      return route ? { points: route, routed: true } : { points: [from, target], routed: false, blocked: true };
    },
    // FG's waypoints: a drag through points in order, leg by leg, each leg stopped by walls, a trap, a teleport; the
    // move ends where a leg stops. Locked for a player: one request, to where it ends.
    moveVia(id, points, seat, options = {}) {
      // A drag has at most 31 points; a walk round the walls (routed) as many squares as it takes.
      const legs = (Array.isArray(points) ? points : []).slice(0, options.routed ? Infinity : 31).map((point) => ({ x: num(point?.x, NaN), y: num(point?.y, NaN) }));
      if (!legs.length || legs.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new Error("Where to?");
      if (seat.role !== "dm" && scene && state.locked[scene.id] && !String(seat.name ?? "").startsWith("@")) return this.move(id, legs.at(-1), seat, options);
      let done = null;
      // A leg that walks round a wall is part of the drag it is in: one drag, undone as one.
      const outer = dragNow;
      if (!outer) dragNow = crypto.randomBytes(4).toString("hex");
      try {
        for (const to of legs) {
          done = this.move(id, to, seat, options);
          if (done.requested || done.blocked || done.sprang || done.gone) break;
        }
      } finally {
        dragNow = outer;
      }
      return done;
    },
    // Several tokens at once (a group dragged together, a marching order):
    // every one must be the seat's to move; each is stopped by walls on its own.
    moveMany(moves, seat, { snap = true, collide } = {}) {
      if (!scene) throw new Error("No scene is open.");
      if (!Array.isArray(moves) || moves.length === 0) throw new Error("Which tokens?");
      if (moves.length > MAX_TOKENS) throw new Error("Too many tokens at once.");
      const list = moves.map((item) => ({ token: findToken(String(item.id)), to: { x: num(item.x, NaN), y: num(item.y, NaN) } }));
      if (list.some(({ to }) => !Number.isFinite(to.x) || !Number.isFinite(to.y))) throw new Error("Where to?");
      for (const { token } of list) if (!canMove(token, seat)) throw new Error(`${token.name} is not your token.`);
      if (seat.role !== "dm") for (const { token } of list) if (token.held) throw new Error(`${token.name}: The trap holds it: the GM decides what happens.`);
      if (seat.role !== "dm" && state.locked[scene.id] && !String(seat.name ?? "").startsWith("@")) {
        const requests = list.map(({ token, to }) => ({ token, blocked: false, requested: true, request: requestMove(token, to, seat) }));
        changed({ keepVision: true });
        return requests;
      }
      const blockByWalls = collide ?? (seat.role !== "dm" && sightOn());
      const out = [];
      for (const { token, to } of list) out.push({ token, ...stepToken(token, to, seat, { snap, collide: blockByWalls }) });
      changed({ keepVision: true });
      return out;
    },
    // Undo a move (Ctrl+Z, the token menu): a player their own token's last
    // move, if it was theirs; the GM any token's. Back where it came from.
    undoMove(id, seat) {
      if (!scene) throw new Error("No scene is open.");
      const token = findToken(id);
      const log = logOf(token);
      if (!log.length) throw new Error(`${token.name} has no move to undo.`);
      const last = log[log.length - 1];
      if (seat.role !== "dm") {
        if (!canMove(token, seat)) throw new Error("That is not your token.");
        if (last.by !== seat.name) throw new Error("Its last move was not yours.");
        if (state.locked[scene.id]) throw new Error("The GM has locked token movement.");
        if (token.held) throw new Error(`${token.name}: The trap holds it: the GM decides what happens.`);
      }
      // A drag through waypoints: all its legs.
      let first = log.length - 1;
      while (last.drag && first > 0 && log[first - 1].drag === last.drag) first -= 1;
      token.x = log[first].from.x;
      token.y = log[first].from.y;
      state.moveLog.set(logKey(token), log.slice(0, first));
      changed({ keepVision: true });
      return { token, undone: log.length };
    },
    // A token's turn begins on the combat tracker: its path starts again.
    clearPath(tokenId) {
      if (!scene) return;
      if (state.moveLog.delete(`${scene.id}|${tokenId}`)) changed({ keepVision: true });
    },
    path: (tokenId) => (scene ? (state.moveLog.get(`${scene.id}|${tokenId}`) ?? []).map((move) => ({ ...move })) : []),
    // The GM's approval of moves asked for while movement is locked: some (ids) or all, accepted or cancelled.
    approveMoves(ids, accept, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM approves moves.");
      if (!scene) throw new Error("No scene is open.");
      const wanted = requestsHere().filter((request) => ids === "all" || (Array.isArray(ids) && ids.includes(request.id)));
      const out = [];
      for (const request of wanted) {
        state.moveRequests.delete(`${scene.id}|${request.id}`);
        const token = tokensHere().find((item) => item.id === request.id);
        if (!token) continue;
        if (accept) {
          // The move as its player would make it: walls stop it, traps spring.
          const player = { role: "player", name: request.by };
          let result = { blocked: false };
          dragNow = crypto.randomBytes(4).toString("hex");
          try {
            for (const step of [...(request.via ?? []), request.to]) {
              result = stepToken(token, step, player, { snap: true, collide: sightOn() });
              if (result.blocked || result.sprang || result.gone) break;
            }
          } finally {
            dragNow = "";
          }
          out.push({ id: token.id, name: token.name, accepted: true, ...(result.blocked ? { blocked: true } : {}), ...(result.sprang ? { sprang: result.sprang.name } : {}) });
        } else out.push({ id: token.id, name: token.name, accepted: false });
      }
      changed({ keepVision: true });
      return out;
    },
    moveRequests: () => requestsHere(),
    // Sounds placed on the map (Foundry's ambient sounds): the GM's list, place, change, remove.
    mapSounds: () => soundsHere(),
    addMapSound(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM places sounds.");
      if (!scene) throw new Error("No scene is open.");
      const placed = cleanMapSound({ ...input, id: undefined });
      if (!placed) throw new Error("Give a sound and where (x, y).");
      if (soundsHere().length >= MAX_MAP_SOUNDS) throw new Error("This scene has too many sounds.");
      soundsHere().push(placed);
      changed({ keepVision: true });
      return placed;
    },
    updateMapSound(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM changes sounds.");
      const list = soundsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No sound ${id} on this map.`);
      const next = cleanMapSound({ ...list[index], ...patch, id });
      if (!next) throw new Error("That is not a sound.");
      list[index] = next;
      changed({ keepVision: true });
      return next;
    },
    removeMapSound(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM removes sounds.");
      const list = soundsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No sound ${id} on this map.`);
      list.splice(index, 1);
      changed({ keepVision: true });
    },
    soundsFor: (player) => soundsHeard(tokensHere().filter((token) => !token.hidden && token.owner === player)),
    // Regions (Map Studio's Traps & regions, Foundry's): the GM's list, add, change, remove.
    regions: () => regionsHere(),
    addRegion(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM makes regions.");
      if (!scene) throw new Error("No scene is open.");
      const region = cleanRegion({ ...input, id: undefined });
      if (!region) throw new Error("A region needs a kind (trap, pit, difficult, teleport) and three corners or more.");
      if (regionsHere().length >= MAX_REGIONS) throw new Error("This scene has too many regions.");
      regionsHere().push(region);
      changed({ keepVision: true });
      return region;
    },
    updateRegion(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM changes regions.");
      const list = regionsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No region ${id}.`);
      const next = cleanRegion({ ...list[index], ...patch, id });
      if (!next) throw new Error("That is not a region.");
      list[index] = next;
      changed({ keepVision: true });
      return next;
    },
    removeRegion(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM removes regions.");
      const list = regionsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No region ${id}.`);
      list.splice(index, 1);
      // Whoever it held goes free.
      for (const token of tokensHere()) if (token.held?.region === id) delete token.held;
      changed({ keepVision: true });
    },
    // A token a trap holds: the rolls made for it (save, damage), and let go (the GM, or the trap's automation).
    heldToken(tokenId) {
      const token = tokensHere().find((item) => item.id === tokenId);
      if (!token?.held) throw new Error("No trap holds that token.");
      return { token, region: regionsHere().find((region) => region.id === token.held.region) ?? null };
    },
    updateHeld(tokenId, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM decides what a trap does.");
      const { token } = this.heldToken(tokenId);
      token.held = heldOf({ ...token.held, ...patch });
      changed({ keepVision: true });
      return token.held;
    },
    release(tokenId, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM lets a token go.");
      const { token } = this.heldToken(tokenId);
      delete token.held;
      changed({ keepVision: true });
      return { token: token.id, released: true };
    },
    // A secret door found (FG: the GM shows it): the players see it and use it as a door; hidden again on off.
    setFound(wallId, on, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM shows a secret door.");
      const wall = wallsHere().find((item) => item.id === wallId);
      if (!wall) throw new Error(`No door ${wallId}.`);
      // Every side of it (a door drawn as a box, or FG's door shape, is one door).
      const group = doorGroup(wall);
      for (const item of wallsHere()) if (item === wall || doorGroup(item) === group) { if (on) item.found = true; else delete item.found; }
      changed();
      return { door: wallId, found: Boolean(on) };
    },
    canControl(id, seat) {
      const token = tokensHere().find((item) => item.id === id);
      return Boolean(token && (seat?.role === "dm" || canMove(token, seat)));
    },
    update(id, patch, seat) {
      const token = findToken(id);
      // A player may light or put out a light on their own token, and turn it; nothing else.
      if (seat.role !== "dm") {
        const keys = Object.keys(patch);
        if (!canMove(token, seat) || keys.some((key) => key !== "light" && key !== "facing" && key !== "elevation")) throw new Error("Only the GM can change tokens.");
      }
      if (patch.facing !== undefined) token.facing = cleanFacing(patch.facing);
      // Its picture's scale (the GM's): 1 (or null) back to filling its disc. forRecord: every token of its record
      // too (the record's tokenScale: the goblins placed later).
      if (patch.artScale !== undefined) {
        const scale = patch.artScale === null ? 1 : Math.min(4, Math.max(0.2, num(patch.artScale, 1)));
        if (scale === 1) delete token.artScale;
        else token.artScale = Math.round(scale * 100) / 100;
        if (patch.forRecord && token.recordId && records.get(token.recordId)) records.update(token.recordId, { data: { tokenScale: scale === 1 ? null : token.artScale } }, seat);
      }
      if (patch.elevation !== undefined) token.elevation = cleanToken({ x: 0, y: 0, elevation: patch.elevation }).elevation;
      if (patch.unidentified !== undefined) token.unidentified = text(patch.unidentified, "").slice(0, 48);
      if (patch.senses !== undefined) token.senses = text(patch.senses, "").slice(0, 200);
      if (patch.noSight !== undefined) {
        if (patch.noSight) token.noSight = true;
        else delete token.noSight;
      }
      if (patch.sightAngle !== undefined) {
        const angle = sightAngleOf(patch.sightAngle);
        if (angle < 360) token.sightAngle = angle;
        else delete token.sightAngle;
      }
      if (patch.light !== undefined) token.light = typeof patch.light === "string" ? presetLight(patch.light, lightProfiles()) : cleanCarried(patch.light);
      if (patch.vision !== undefined) token.vision = patch.vision == null ? null : Math.min(1000, Math.max(0, num(patch.vision, 0)));
      if (patch.name !== undefined) token.name = text(patch.name, token.name).slice(0, 48);
      const wasHidden = Boolean(token.hidden);
      if (patch.hidden !== undefined) token.hidden = Boolean(patch.hidden);
      if (patch.squares !== undefined) {
        // A size in squares makes it square again.
        token.squares = Math.min(50, Math.max(0.25, num(patch.squares, token.squares)));
        delete token.w;
        delete token.h;
      }
      if (patch.width !== undefined || patch.height !== undefined) {
        // Width and height in squares (a cart 2 x 1); the same both ways: square.
        const { w, h } = geometry.footprint(token);
        const width = Math.min(50, Math.max(0.25, num(patch.width, w)));
        const height = Math.min(50, Math.max(0.25, num(patch.height, h)));
        // On a square grid its top-left square stays where it was.
        const corner = geometry.gridKind(scene) === "square" ? squareOf(token) : null;
        token.squares = Math.max(width, height);
        if (width === height) {
          delete token.w;
          delete token.h;
        } else Object.assign(token, { w: width, h: height });
        if (corner) Object.assign(token, squareCenter(corner.col, corner.row, { w: width, h: height }));
      }
      // Its picture (the GM's): one from the art library ("" or null: its record's again).
      if (patch.art !== undefined) {
        if (patch.art && !hasPicture(String(patch.art))) throw new Error("No such picture in the art library.");
        if (patch.art) token.artId = String(patch.art).slice(0, 400);
        else delete token.artId;
      }
      // A folder or wildcard its picture is picked from at random: this token's picked again from it; forRecord: its
      // record's tokens placed from now on pick theirs from it too ("": off, back to the record's own picture).
      if (patch.randomArt !== undefined) {
        const pattern = text(patch.randomArt, "").trim().slice(0, 400);
        if (patch.forRecord && token.recordId && records.get(token.recordId)) records.update(token.recordId, { data: { tokenRandom: pattern || null } }, seat);
        const pick = pattern ? randomArtPick(pattern, artIds(), random) : null;
        if (pattern && !pick) throw new Error(`No pictures in the art library match ${pattern}.`);
        if (pick) token.artId = pick;
        else delete token.artId;
      }
      const wasFaction = token.faction;
      if (patch.faction !== undefined && FACTIONS.includes(patch.faction)) token.faction = patch.faction;
      if (patch.owner !== undefined) token.owner = text(patch.owner, "").slice(0, 24);
      changed({ keepVision: true });
      // Its tracker entry takes the same side (FG's friend/foe on both).
      if (token.faction !== wasFaction && token.faction !== "none") onFaction(token);
      // And is shown or hidden with it (FG's tracker visibility and the token are one).
      if (Boolean(token.hidden) !== wasHidden) onHidden(token);
      return token;
    },
    remove(id, seat) {
      const list = tokensHere();
      const token = findToken(id);
      if (!canMove(token, seat)) throw new Error("That is not your token.");
      if (seat.role !== "dm" && state.locked[scene.id]) throw new Error("The GM has locked token movement.");
      list.splice(list.indexOf(token), 1);
      state.moveLog.delete(logKey(token));
      state.moveRequests.delete(logKey(token));
      if (token.recordId && records.get(token.recordId)?.type === "character") markEntered(token.recordId);
      changed({ keepVision: true });
      return token;
    },
    // Opens, closes or locks a door. Players may open and close doors they can
    // see; they cannot unlock a locked door or use a secret one.
    // as: who opened it (a player's character, the GM's voice), for the chat line (onDoor).
    setDoor(wallId, wanted, seat, as = "") {
      if (!scene) throw new Error("No scene is open.");
      const wall = wallsHere().find((item) => item.id === wallId && (item.door > 0 || (item.toggle && item.toggle !== "none")));
      if (!wall) throw new Error(`No door ${wallId}.`);
      if (seat.role !== "dm" && wall.toggle === "gm" && !wall.found) throw new Error("Only the GM can open that.");
      const doors = doorsHere();
      const current = wallId in doors ? doors[wallId] : wall.ds;
      const next = wanted === undefined ? (current === 1 ? 0 : 1) : wanted;
      if (![0, 1, 2].includes(next)) throw new Error("A door is open, closed or locked.");
      if (seat.role !== "dm") {
        // A secret door is no door to them, until the GM has marked it found.
        if (wall.door === 2 && !wall.found) throw new Error("You cannot see a door there.");
        if (next === 2) throw new Error("Only the GM can lock a door.");
        const view = viewFor(seat, "");
        if (!view.doors.some((door) => door.id === wallId)) throw new Error("You cannot see that door.");
      }
      // A locked door or window cannot be swung open directly (even by the GM) — it must be unlocked first (wanted === 0).
      // Clicking a locked door or window rattles it and plays the locked sound instead.
      if (current === 2 && (seat.role !== "dm" || wanted !== 0)) {
        if (wanted !== 2 && (wall.door > 0 || wall.kind === "window")) {
          const group = doorGroup(wall);
          const sides = wallsHere().filter((side) => side.id === wallId || ((side.door > 0 || (side.toggle && side.toggle !== "none")) && doorGroup(side) === group));
          onDoor({ wall, kind: sides.map((side) => side.doorKind).find(Boolean) ?? "", sounds: sides.map((side) => side.doorSounds).find(Boolean) ?? null, from: 2, to: 2, action: "locked", seat, as: String(as ?? ""), secret: wall.door === 2 && !wall.found, sceneId: scene.id });
        }
        return current;
      }
      // Every side of the same door opens and closes with it.
      const group = doorGroup(wall);
      const sides = wallsHere().filter((side) => side.id === wallId || ((side.door > 0 || (side.toggle && side.toggle !== "none")) && doorGroup(side) === group));
      for (const side of sides) doors[side.id] = next;
      changed();
      // A door or window (not a GM toggle wall) opened or closed: its sound and its line (tableServer doorMoved).
      if ((wall.door > 0 || wall.kind === "window") && next !== current) onDoor({ wall, kind: sides.map((side) => side.doorKind).find(Boolean) ?? "", sounds: sides.map((side) => side.doorSounds).find(Boolean) ?? null, from: current, to: next, seat, as: String(as ?? ""), secret: wall.door === 2 && !wall.found, sceneId: scene.id });
      return next;
    },
    // What a door or window is made of (doors: wood, metal, rusty, oiled, grate; windows: hinged, sliding, shutters; "" plain): every side of it.
    setDoorKind(wallId, kind, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM sets what a door or window is made of.");
      if (!scene) throw new Error("No scene is open.");
      const wall = wallsHere().find((item) => item.id === wallId && (item.door > 0 || item.kind === "window"));
      if (!wall) throw new Error(`No door ${wallId}.`);
      const isWindow = isWindowWall(wall);
      const allowed = isWindow ? doorKinds.WINDOW_KINDS : doorKinds.DOOR_KINDS;
      const raw = String(kind ?? "").trim().toLowerCase();
      const wanted = raw && allowed.some((item) => item.kind === raw) ? raw : "";
      if (raw && !wanted) throw new Error(`A ${isWindow ? "window" : "door"} is ${allowed.map((item) => item.kind).join(", ")}, or "" for plain.`);
      const group = doorGroup(wall);
      const list = wallsHere();
      remember("door kind");
      let sides = 0;
      list.forEach((side, index) => {
        if (side.id !== wallId && !((side.door > 0 || side.kind === "window") && doorGroup(side) === group)) return;
        const { doorKind, ...rest } = side;
        list[index] = cleanWall({ ...rest, ...(wanted ? { doorKind: wanted } : {}) });
        sides += 1;
      });
      changed();
      return { id: wallId, kind: wanted, sides };
    },
    // The GM's own open and close sounds for a door or window (a library sound id or folder each; "" its kind's): every side of it.
    setDoorSounds(wallId, wanted, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM sets a door's sounds.");
      if (!scene) throw new Error("No scene is open.");
      const wall = wallsHere().find((item) => item.id === wallId && (item.door > 0 || item.kind === "window"));
      if (!wall) throw new Error(`No door ${wallId}.`);
      const current = wall.doorSounds ?? {};
      const next = doorKinds.cleanDoorSounds({ open: wanted?.open === undefined ? current.open : wanted.open, close: wanted?.close === undefined ? current.close : wanted.close });
      const group = doorGroup(wall);
      const list = wallsHere();
      remember("door sounds");
      let sides = 0;
      list.forEach((side, index) => {
        if (side.id !== wallId && !((side.door > 0 || side.kind === "window") && doorGroup(side) === group)) return;
        const { doorSounds, ...rest } = side;
        list[index] = cleanWall({ ...rest, ...(next ? { doorSounds: next } : {}) });
        sides += 1;
      });
      changed();
      return { id: wallId, sounds: next ?? { open: "", close: "" }, sides };
    },
    darkness,
    diagonalNow,
    // Fog of war on the host: a player's view now added to what they have seen
    // of this scene (true when that grew). Test and preview seats keep nothing.
    explore(player, vision) {
      if (!scene || !Array.isArray(vision) || !player || String(player).startsWith("@")) return false;
      const key = `${scene.id}|${player}`;
      const last = lastMerged.get(key);
      if (last && last.length === vision.length && last.every((polygon, index) => polygon === vision[index])) return false;
      lastMerged.set(key, vision);
      const row = (state.explored[scene.id] = state.explored[scene.id] ?? {});
      const known = row[player] ?? [];
      const merged = geometry.mergeExplored(known, vision);
      if (merged === known) return false;
      row[player] = merged;
      bumpExplored(key);
      return true;
    },
    // What a player has seen of this scene; "*" every player's together (the GM's vision preview).
    exploredFor(player) {
      const row = scene ? state.explored[scene.id] ?? {} : {};
      if (player === "*") return Object.values(row).flat();
      return row[player] ?? [];
    },
    exploredVersion: (player) => state.exploredVersions.get(player === "*" ? "*" : `${scene?.id}|${player}`) ?? 0,
    exploredPlayers: () => Object.keys((scene && state.explored[scene.id]) ?? {}),
    // The GM's Reset explored: one player's memory of this scene, or everyone's.
    resetExplored(player, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can reset what players have explored.");
      if (!scene) throw new Error("No scene is open.");
      const row = state.explored[scene.id] ?? {};
      if (player) delete row[player];
      else state.explored[scene.id] = {};
      for (const key of [...lastMerged.keys()]) if (key.startsWith(`${scene.id}|`) && (!player || key === `${scene.id}|${player}`)) lastMerged.delete(key);
      for (const name of player ? [player] : Object.keys(row)) bumpExplored(`${scene.id}|${name}`);
      bumpExplored(`${scene.id}|*reset`);
      changed({ keepVision: true });
      return { reset: player || "everyone" };
    },
    // A path measured as the ruler does: each leg and the whole, by this scene's rule.
    measure(points) {
      if (!scene) throw new Error("No scene is open.");
      return geometry.pathDistance(scene, points, diagonalNow(), terrainCost());
    },
    lightProfiles,
    settings: settingsHere,
    lights: lightsHere,
    // Scene settings: darkness, grid, weather (the GM's map settings).
    updateSettings(patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change the scene.");
      if (!scene) throw new Error("No scene is open.");
      const current = settingsHere();
      state.settings[scene.id] = cleanSettings({
        darkness: patch.darkness !== undefined ? patch.darkness : current.darkness,
        clockLight: patch.clockLight !== undefined ? Boolean(patch.clockLight) : current.clockLight,
        playerDrawing: patch.playerDrawing !== undefined ? patch.playerDrawing : current.playerDrawing,
        grid: { ...current.grid, ...(patch.grid ?? {}) },
        weather: { ...current.weather, ...(patch.weather ?? {}) },
        diagonal: patch.diagonal !== undefined ? patch.diagonal : current.diagonal,
      });
      liveScene();
      // The grid changes wall thresholds (sight polygons); darkness and weather do not.
      changed({ keepVision: !patch.grid });
      return state.settings[scene.id];
    },
    // Drawing on the map, for everyone: anyone draws; a player rubs out
    // their own lines, the GM anyone's, or clears them all.
    drawings: () => drawingsHere(),
    draw(input, seat) {
      if (!scene) throw new Error("No scene is open.");
      // Players draw free lines and shapes (line, arrow, square, circle, cone; a
      // faint fill in their colour); the GM's paint also has polygons, fills and groups.
      if (seat.role !== "dm" && !playerDrawingNow()) throw new Error("The GM has turned drawing off on this map.");
      const playerShape = ["line", "arrow", "rect", "circle", "cone"].includes(input?.shape) ? input.shape : undefined;
      const playerColor_ = input?.color ?? seat.color ?? colorOf(seat.name);
      const own = seat.role === "dm" ? input : { points: input?.points, color: input?.color, width: input?.width, shape: playerShape, ...(playerShape && playerShape !== "line" && playerShape !== "arrow" ? { fill: playerColor_, fillAlpha: 0.15 } : {}) };
      const line = cleanDrawing({ ...own, id: undefined, by: seat.role === "dm" ? "" : seat.name, color: input?.color ?? seat.color ?? colorOf(seat.name) });
      if (line?.group && groupsHere().find((group) => group.name === line.group)?.locked) throw new Error(`The group ${line.group} is locked.`);
      if (line?.group) groupOf(line.group);
      if (!line) throw new Error("A line needs two points or more.");
      const list = drawingsHere();
      // A player draws up to their own share and then their oldest line goes;
      // a player's lines never push out the GM's paint (or another player's).
      if (seat.role !== "dm") {
        const theirs = list.filter((item) => item.by === seat.name);
        if (theirs.length >= MAX_PLAYER_DRAWINGS) list.splice(list.indexOf(theirs[0]), 1);
        else if (list.length >= MAX_DRAWINGS) throw new Error("This map has as many drawings as it can hold: rub some out first.");
      }
      list.push(line);
      if (list.length > MAX_DRAWINGS) list.splice(0, list.length - MAX_DRAWINGS);
      changed({ keepVision: true });
      // FG's pointer: a shape everyone sees for a moment, then gone (a drawing that fades).
      if (input?.fade) {
        const sceneId = scene.id;
        setTimeout(() => {
          const drawings = state.drawings?.[sceneId];
          const at = Array.isArray(drawings) ? drawings.findIndex((item) => item.id === line.id) : -1;
          if (at >= 0) {
            drawings.splice(at, 1);
            changed({ keepVision: true });
          }
        }, POINTER_MS).unref?.();
      }
      return line;
    },
    // A shape's two points moved (its handles dragged): its drawer's, or the GM's any.
    reshape(id, points, seat) {
      const list = drawingsHere();
      const line = list.find((item) => item.id === id);
      if (!line) throw new Error("That drawing is gone.");
      if (seat.role !== "dm" && line.by !== seat.name) throw new Error("You can only change your own drawings.");
      if (!TWO_POINT.has(line.shape)) throw new Error("Only a line, arrow, square, circle or cone can be resized.");
      const next = cleanDrawing({ ...line, points });
      if (!next) throw new Error("A shape needs two points.");
      line.points = next.points;
      changed({ keepVision: true });
      return line;
    },
    erase(id, seat) {
      const list = drawingsHere();
      const at = list.findIndex((line) => line.id === id);
      if (at < 0) throw new Error("That line is gone.");
      if (seat.role !== "dm" && list[at].by !== seat.name) throw new Error("You can only rub out your own lines.");
      list.splice(at, 1);
      changed({ keepVision: true });
    },
    // Death markers: one left where a creature died (the table's hook), the GM's to place, remove or clear.
    deathMarkers: () => deathMarkersHere(),
    addDeathMarker(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM places death markers.");
      if (!scene) throw new Error("No scene is open.");
      const marker = cleanDeathMarker({ ...input, id: undefined });
      if (!marker) throw new Error("Where? Give x and y.");
      const list = deathMarkersHere();
      list.push(marker);
      if (list.length > MAX_DEATH_MARKERS) list.splice(0, list.length - MAX_DEATH_MARKERS);
      changed({ keepVision: true });
      return marker;
    },
    removeDeathMarker(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM removes death markers.");
      const list = deathMarkersHere();
      const at = list.findIndex((item) => item.id === id);
      if (at < 0) throw new Error("That marker is gone.");
      list.splice(at, 1);
      changed({ keepVision: true });
    },
    clearDeathMarkers(seat) {
      if (seat.role !== "dm") throw new Error("Only the GM clears death markers.");
      if (!scene) return;
      state.deathMarkers[scene.id] = [];
      changed({ keepVision: true });
    },
    clearDrawings(seat, who = null) {
      if (seat.role !== "dm") throw new Error("Only the GM can clear the drawings.");
      if (!scene) return;
      state.drawings[scene.id] = who === null ? [] : drawingsHere().filter((line) => line.by !== who);
      changed({ keepVision: true });
    },
    placeLight(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can place lights.");
      if (!scene) throw new Error("No scene is open.");
      const preset = typeof input.preset === "string" ? presetLight(input.preset) : null;
      const light = cleanLight({ color: "#FFB347", bright: 20, dim: 40, ...(preset ?? {}), ...input, id: undefined });
      if (!light) throw new Error("Where?");
      if (lightsHere().length >= 500) throw new Error("This scene has too many lights.");
      lightsHere().push(light);
      delete state.lightsCleared[scene.id];
      changed({ keepVision: true });
      return light;
    },
    updateLight(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change lights.");
      const list = lightsHere();
      const index = list.findIndex((light) => light.id === id);
      if (index < 0) throw new Error(`No light ${id}.`);
      list[index] = cleanLight({ ...list[index], ...patch, id });
      // A light's polygon is cached by its place, reach and cone: a slider keeps the rest.
      changed({ keepVision: true });
      return list[index];
    },
    removeLight(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove lights.");
      const list = lightsHere();
      const index = list.findIndex((light) => light.id === id);
      if (index < 0) throw new Error(`No light ${id}.`);
      list.splice(index, 1);
      if (list.length === 0) state.lightsCleared[scene.id] = true;
      changed({ keepVision: true });
    },
    // Walls (the GM's map editor): drawn as chains of segments, changed, removed, undone.
    walls: () => wallsHere(),
    // Map Studio (electron/studio/krakenBridge.cjs): the open image's master as
    // the editor needs it, and the editor's work written back into it. The
    // walls, lights and weather replace the image's own; tokens, labels, paint
    // and image layers made in Kraken stay.
    studioView(of = null) {
      // A map's master by its scene (one of the campaign's own maps), open anywhere or not; grid: the whole
      // grid as the GM set it (Map Studio opens with it: the table's grid is the truth).
      if (of && of.id !== scene?.id) return { scene: of, grid: fullGrid(of), walls: state.walls[of.id] ?? [], lights: state.lights[of.id] ?? [], fx: state.fx[of.id] ?? [], vfxProps: state.vfxProps[of.id] ?? [], regions: state.regions[of.id] ?? [], sounds: state.sounds[of.id] ?? [], studio: state.studio[of.id] ?? null };
      if (!scene) return null;
      return { scene, grid: fullGrid(scene), walls: wallsHere(), lights: lightsHere(), fx: fxHere(), vfxProps: vfxPropsHere(), regions: regionsHere(), sounds: soundsHere(), studio: state.studio[scene.id] ?? null };
    },
    // picture: the painted picture; false: Map Studio paints nothing now (the base picture again); null: unchanged.
    // grid: the square size and offset Map Studio lined up with the picture.
    fromStudio({ walls = [], lights = [], fx = [], vfxProps = null, regions = null, sounds = null, project = null, picture = null, of = null, grid = null, darkness = null }) {
      // Into the open scene, or (of) a map's master that is not open now: the same master wherever it is shown.
      const open = scene;
      const target = of ?? scene;
      if (!target) throw new Error("No scene is open.");
      // What the table knows of a wall that Map Studio does not (found, grouped, switched off) stays with its id.
      const oldWalls = new Map((state.walls[target.id] ?? []).map((wall) => [wall.id, wall]));
      state.walls[target.id] = walls
        .map(cleanWall)
        .filter(Boolean)
        .slice(0, MAX_WALLS_STUDIO)
        .map((wall) => {
          const old = oldWalls.get(wall.id);
          if (!old) return wall;
          // (A terrain or pit wall Map Studio itself once sent switched off is not kept off: that was a fault, audit 065.)
          const keepOff = old.hidden && wall.kind !== "terrain" && wall.kind !== "invisible";
          return { ...wall, ...(old.found ? { found: old.found } : {}), ...(old.group ? { group: old.group } : {}), ...(old.doorKind && !wall.doorKind ? { doorKind: old.doorKind } : {}), ...(old.doorSounds && !wall.doorSounds ? { doorSounds: old.doorSounds } : {}), ...(keepOff ? { hidden: old.hidden } : {}) };
        });
      // Map Studio's traps and regions play at the table.
      // One the GM switched off at the table stays off (the same id, else the same kind and name).
      if (Array.isArray(regions)) {
        const was = state.regions[target.id] ?? [];
        const off = (region) => was.some((old) => old.on === false && (old.id === region.id || (old.kind === region.kind && old.name === region.name)));
        // So does one the players have been shown (revealed), by the same match.
        const shown = (region) => was.some((old) => old.revealed && (old.id === region.id || (old.kind === region.kind && old.name === region.name)));
        state.regions[target.id] = regions
          .map(cleanRegion)
          .filter(Boolean)
          .slice(0, MAX_REGIONS)
          .map((region) => (off(region) ? { ...region, on: false } : region))
          .map((region) => (shown(region) && !("revealed" in region) ? { ...region, revealed: true } : region));
      }
      // Lights and weather: a light's settings the table has and Map Studio does not stay with its id; a weather
      // layer keeps who sees it and how its mask is used; a kind of weather Map Studio cannot hold is kept as it was.
      const oldLights = new Map((state.lights[target.id] ?? []).map((light) => [light.id, light]));
      state.lights[target.id] = lights.map((light) => ({ ...(oldLights.get(light.id) ?? {}), ...light })).map(cleanLight).filter(Boolean).slice(0, 500);
      const oldFx = state.fx[target.id] ?? [];
      const oldFxById = new Map(oldFx.map((item) => [item.id, item]));
      const keptFx = oldFx.filter((layer) => !STUDIO_WEATHER.has(layer.type));
      state.fx[target.id] = [
        ...fx.map((layer) => {
          const old = oldFxById.get(layer.id);
          if (!old) return layer;
          return {
            ...old,
            ...layer,
            group: layer.group !== undefined ? layer.group : old.group,
            amount: layer.amount !== undefined ? layer.amount : old.amount,
            direction: layer.direction !== undefined ? layer.direction : old.direction,
            players: old.players,
            mask: { ...old.mask, ...layer.mask, mode: old.mask?.mode ?? layer.mask?.mode },
          };
        }),
        ...keptFx,
      ]
        .map(cleanFx)
        .filter(Boolean)
        .slice(0, 20);
      const before = state.studio[target.id] ?? {};
      // Map Studio's time of day is the scene's darkness, when it changes there (the editor saves by itself after
      // each edit: a darkness the GM set at the table since stays until the time of day is changed again). Time
      // of day taken away in Map Studio: the scene's own darkness again.
      const ambientKey = (p) => (p?.ambient ? JSON.stringify(p.ambient) : null);
      const ambientNow = ambientKey(project);
      let darknessNow;
      if (ambientNow !== ambientKey(before.project)) {
        darknessNow = ambientNow && Number.isFinite(Number(darkness)) ? Math.min(1, Math.max(0, Number(darkness))) : null;
        state.settings[target.id] = cleanSettings({ ...(state.settings[target.id] ?? {}), darkness: darknessNow });
      }
      // Map Studio's sounds are the scene's placed sounds. None from a project that never held the table's sounds
      // (soundsSeen) on a map that has had none of Map Studio's (soundsKept) is none to say: the table's stay.
      const soundsNow = Array.isArray(sounds) && (sounds.length > 0 || before.soundsKept || project?.soundsSeen === true);
      if (soundsNow) state.sounds[target.id] = sounds.map(cleanMapSound).filter(Boolean).slice(0, MAX_MAP_SOUNDS);
      const vfxPropsNow = Array.isArray(vfxProps) && (vfxProps.length > 0 || before.vfxPropsKept || project?.vfxPropsSeen === true);
      if (vfxPropsNow) state.vfxProps[target.id] = vfxProps.map(cleanVfxProp).filter(Boolean).slice(0, 80);
      // regionsKept: the table has Map Studio's regions now (none left there is none, not an older project's); soundsKept/vfxPropsKept the same.
      state.studio[target.id] = { project, picture: picture === false ? null : picture ?? before.picture ?? null, saved: Date.now(), ...(Array.isArray(regions) || before.regionsKept ? { regionsKept: true } : {}), ...(soundsNow || before.soundsKept ? { soundsKept: true } : {}), ...(vfxPropsNow || before.vfxPropsKept ? { vfxPropsKept: true } : {}) };
      // Map Studio's grid (Grid & map size: size, height, offset, measure and look), where it differs from the map's.
      const size = Number(grid?.size);
      if (grid && Number.isFinite(size) && size >= 10 && size <= 1000) {
        const now = fullGrid(target);
        const next = { ...now, size, sizeY: Number(grid.sizeY) >= 10 ? Number(grid.sizeY) : null, offsetX: Number(grid.offsetX) || 0, offsetY: Number(grid.offsetY) || 0 };
        if (Number(grid.distance) > 0) next.distance = Number(grid.distance);
        if (grid.units) next.units = String(grid.units);
        if (/^#[0-9a-f]{6}$/i.test(String(grid.color ?? ""))) next.color = String(grid.color);
        if (grid.alpha != null && Number.isFinite(Number(grid.alpha))) next.alpha = Number(grid.alpha);
        if (typeof grid.show === "boolean") next.show = grid.show;
        if (["solid", "dashed", "dotted"].includes(grid.style)) next.style = grid.style;
        const keys = ["size", "sizeY", "offsetX", "offsetY", "distance", "units", "color", "alpha", "show", "style"];
        if (keys.some((key) => String(next[key] ?? "") !== String(now[key] ?? ""))) {
          const old = state.settings[target.id] ?? {};
          const changed = Object.fromEntries(keys.filter((key) => String(next[key] ?? "") !== String(now[key] ?? "")).map((key) => [key, next[key]]));
          state.settings[target.id] = cleanSettings({ ...old, grid: { ...(old.grid ?? {}), ...changed } });
        }
      }
      if (open && open.id === target.id) liveScene();
      changed();
      return { walls: state.walls[target.id].length, lights: state.lights[target.id].length, fx: state.fx[target.id].length, vfxProps: (state.vfxProps[target.id] ?? []).length, regions: (state.regions[target.id] ?? []).length, sounds: (state.sounds[target.id] ?? []).length, ...(darknessNow !== undefined ? { darkness: darknessNow } : {}) };
    },
    // A map's grid as the GM set it in the Grid tab (for one not open now: Map Studio working on its master).
    gridOf(sceneId) {
      const grid = state.settings[sceneId]?.grid ?? {};
      return { size: grid.size ?? 100, ...(grid.sizeY ? { sizeY: grid.sizeY } : {}), type: 1, distance: grid.distance ?? 5, units: grid.units ?? "ft", offsetX: grid.offsetX ?? 0, offsetY: grid.offsetY ?? 0, ...(grid.color ? { color: grid.color } : {}), ...(grid.alpha != null ? { alpha: grid.alpha } : {}) };
    },
    // A map's walls, doors, lights and grid as the table keeps them (a module export carries them).
    mapOf: (sceneId) => ({ walls: (state.walls[sceneId] ?? []).map((wall) => ({ ...wall })), lights: (state.lights[sceneId] ?? []).map((light) => ({ ...light })), grid: state.settings[sceneId]?.grid ? { ...state.settings[sceneId].grid } : null }),
    // The picture Map Studio painted for a scene (its file name and version), if any.
    studioPicture: (sceneId) => state.studio[sceneId]?.picture ?? null,
    addWalls(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can draw walls.");
      if (!scene) throw new Error("No scene is open.");
      const points = (Array.isArray(input.points) ? input.points : []).map(Number);
      if (points.length < 4 || points.length % 2 || !points.every(Number.isFinite)) throw new Error("A wall needs two points or more: [x1, y1, x2, y2, ...].");
      if (input.closed && points.length >= 6) points.push(points[0], points[1]);
      const list = wallsHere();
      if (list.length + points.length / 2 > MAX_WALLS) throw new Error("This scene has too many walls.");
      remember("add walls");
      const made = [];
      const { points: _points, closed: _closed, id: _id, ...fields } = input;
      for (let i = 0; i + 3 < points.length; i += 2) {
        const wall = cleanWall({ ...fields, x1: points[i], y1: points[i + 1], x2: points[i + 2], y2: points[i + 3] });
        if (wall) {
          list.push(wall);
          made.push(wall);
        }
      }
      if (made.length) delete state.wallsCleared[scene.id];
      changed();
      return made;
    },
    updateWalls(ids, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change walls.");
      const list = wallsHere();
      const wanted = new Set(ids);
      const found = list.filter((wall) => wanted.has(wall.id));
      if (found.length === 0) throw new Error("No such wall.");
      remember("change walls");
      // A new kind brings its senses unless they are given too.
      const fromKind = patch.kind && geometry?.WALL_KINDS?.[patch.kind] ? { ...geometry.WALL_KINDS[patch.kind], toggle: geometry.WALL_KINDS[patch.kind].toggle ?? "none" } : {};
      for (const wall of found) list[list.indexOf(wall)] = cleanWall({ ...wall, ...fromKind, ...patch, id: wall.id });
      changed();
      return list.filter((wall) => wanted.has(wall.id));
    },
    // Walls dragged: every one of them moved by dx, dy (scene pixels).
    moveWalls(ids, dx, dy, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can move walls.");
      const shift = [Number(dx), Number(dy)];
      if (!shift.every(Number.isFinite) || Math.max(Math.abs(shift[0]), Math.abs(shift[1])) > 1e6) throw new Error("Move by dx, dy in scene pixels.");
      const list = wallsHere();
      const wanted = new Set(ids);
      const found = list.filter((wall) => wanted.has(wall.id));
      if (found.length === 0) throw new Error("No such wall.");
      remember("move walls");
      for (const wall of found) list[list.indexOf(wall)] = cleanWall({ ...wall, x1: wall.x1 + shift[0], y1: wall.y1 + shift[1], x2: wall.x2 + shift[0], y2: wall.y2 + shift[1] });
      changed();
      return list.filter((wall) => wanted.has(wall.id));
    },
    // The map editor's Select tool: any mix of walls, lights, regions, pins and text, and effects'
    // painted areas moved together by dx, dy (scene pixels), as one undo step. The map picture stays.
    // picks: { walls, lights, regions, labels, fx } (arrays of ids; any may be left out).
    moveItems(picks, dx, dy, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can move things on the map.");
      if (!scene) throw new Error("No scene is open.");
      const [sx, sy] = [Number(dx), Number(dy)];
      if (![sx, sy].every(Number.isFinite) || Math.max(Math.abs(sx), Math.abs(sy)) > 1e6) throw new Error("Move by dx, dy in scene pixels.");
      const want = (key) => new Set(Array.isArray(picks?.[key]) ? picks[key].map(String).slice(0, 5000) : []);
      const ids = { walls: want("walls"), lights: want("lights"), regions: want("regions"), labels: want("labels"), fx: want("fx") };
      const walls = wallsHere().filter((item) => ids.walls.has(item.id));
      const lights = lightsHere().filter((item) => ids.lights.has(item.id));
      const regions = regionsHere().filter((item) => ids.regions.has(item.id));
      const labels = labelsHere().filter((item) => ids.labels.has(item.id));
      // An effect with nothing painted covers the whole map: there is nothing of it to move.
      const fx = fxHere().filter((item) => ids.fx.has(item.id) && (item.mask?.polygons?.length || item.mask?.strokes?.length));
      const moved = { walls: walls.length, lights: lights.length, regions: regions.length, labels: labels.length, fx: fx.length };
      const total = Object.values(moved).reduce((sum, n) => sum + n, 0);
      if (total === 0) throw new Error("Nothing to move: pick walls, lights, regions, pins or effects on this scene.");
      if (sx === 0 && sy === 0) return { moved };
      remember("move selection");
      const shiftPoints = (points) => points.map((value, index) => (index % 2 === 0 ? value + sx : value + sy));
      const replace = (list, item, next) => {
        if (next) list[list.indexOf(item)] = next;
      };
      const wallList = wallsHere();
      for (const wall of walls) replace(wallList, wall, cleanWall({ ...wall, x1: wall.x1 + sx, y1: wall.y1 + sy, x2: wall.x2 + sx, y2: wall.y2 + sy }));
      const lightList = lightsHere();
      for (const light of lights) replace(lightList, light, cleanLight({ ...light, x: light.x + sx, y: light.y + sy }));
      const regionList = regionsHere();
      for (const region of regions) replace(regionList, region, cleanRegion({ ...region, points: shiftPoints(region.points ?? []) }));
      const labelList = labelsHere();
      for (const label of labels) replace(labelList, label, cleanLabel({ ...label, x: label.x + sx, y: label.y + sy }));
      const fxList = fxHere();
      for (const layer of fx)
        replace(fxList, layer, cleanFx({ ...layer, mask: { ...layer.mask, polygons: (layer.mask.polygons ?? []).map(shiftPoints), strokes: (layer.mask.strokes ?? []).map((stroke) => ({ ...stroke, points: shiftPoints(stroke.points) })) } }));
      liveScene();
      changed();
      return { moved };
    },
    // Shift all walls and optionally lights, regions, and map labels/pins together to re-align an offset map overlay.
    shiftOverlay(dx, dy, options, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can shift map overlays.");
      if (!scene) throw new Error("No scene is open.");
      const shift = [Number(dx), Number(dy)];
      if (!shift.every(Number.isFinite) || Math.max(Math.abs(shift[0]), Math.abs(shift[1])) > 1e6) throw new Error("Shift by dx, dy in scene pixels.");
      if (shift[0] === 0 && shift[1] === 0) return { moved: 0 };
      const opts = options && typeof options === "object" ? options : {};
      const doWalls = opts.walls !== false;
      const doLights = Boolean(opts.lights);
      const doRegions = Boolean(opts.regions);
      const doLabels = Boolean(opts.labels);
      const walls = wallsHere();
      const lights = lightsHere();
      const regions = regionsHere();
      const labels = labelsHere();
      let moved = 0;
      if (doWalls) moved += walls.length;
      if (doLights) moved += lights.length;
      if (doRegions) moved += regions.length;
      if (doLabels) moved += labels.length;
      if (moved === 0) return { moved: 0 };
      remember("shift map overlay");
      const [sx, sy] = shift;
      if (doWalls && walls.length) {
        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          walls[i] = cleanWall({ ...w, x1: w.x1 + sx, y1: w.y1 + sy, x2: w.x2 + sx, y2: w.y2 + sy });
        }
      }
      if (doLights && lights.length) {
        for (let i = 0; i < lights.length; i++) {
          const l = lights[i];
          const cleaned = cleanLight({ ...l, x: l.x + sx, y: l.y + sy });
          if (cleaned) lights[i] = cleaned;
        }
      }
      if (doRegions && regions.length) {
        for (let i = 0; i < regions.length; i++) {
          const r = regions[i];
          const nextPts = Array.isArray(r.points) ? r.points.map((v, idx) => (idx % 2 === 0 ? v + sx : v + sy)) : [];
          const cleaned = cleanRegion({ ...r, points: nextPts });
          if (cleaned) regions[i] = cleaned;
        }
      }
      if (doLabels && labels.length) {
        for (let i = 0; i < labels.length; i++) {
          const lb = labels[i];
          const cleaned = cleanLabel({ ...lb, x: lb.x + sx, y: lb.y + sy });
          if (cleaned) labels[i] = cleaned;
        }
      }
      liveScene();
      changed();
      return { moved };
    },
    // A corner dragged: every wall end at (x, y) (of the given walls, or of any)
    // goes to (toX, toY), so the walls meeting there stay joined.
    movePoint(from, to, ids, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can move walls.");
      const [x, y, toX, toY] = [from?.x, from?.y, to?.x, to?.y].map(Number);
      if (![x, y, toX, toY].every(Number.isFinite)) throw new Error("A corner moves from x, y to toX, toY.");
      const list = wallsHere();
      const only = Array.isArray(ids) && ids.length ? new Set(ids) : null;
      const near = (a, b) => Math.abs(a - b) < 0.6;
      const touched = list.filter((wall) => (!only || only.has(wall.id)) && ((near(wall.x1, x) && near(wall.y1, y)) || (near(wall.x2, x) && near(wall.y2, y))));
      if (touched.length === 0) throw new Error("No wall ends there.");
      remember("move a wall corner");
      for (const wall of touched) {
        const next = { ...wall };
        if (near(wall.x1, x) && near(wall.y1, y)) Object.assign(next, { x1: toX, y1: toY });
        if (near(wall.x2, x) && near(wall.y2, y)) Object.assign(next, { x2: toX, y2: toY });
        const clean = cleanWall(next);
        if (clean) list[list.indexOf(wall)] = clean;
      }
      changed();
      return touched.map((wall) => list.find((item) => item.id === wall.id)).filter(Boolean);
    },
    removeWalls(ids, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove walls.");
      const wanted = new Set(ids);
      const list = wallsHere();
      if (!list.some((wall) => wanted.has(wall.id))) throw new Error("No such wall.");
      remember("remove walls");
      state.walls[scene.id] = list.filter((wall) => !wanted.has(wall.id));
      if (state.walls[scene.id].length === 0) state.wallsCleared[scene.id] = true;
      for (const id of wanted) delete doorsHere()[id];
      liveScene();
      changed();
    },
    clearWalls(seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can clear the walls.");
      if (!scene) return;
      remember("clear walls");
      state.walls[scene.id] = [];
      state.wallsCleared[scene.id] = true;
      state.doors[scene.id] = {};
      liveScene();
      changed();
    },
    // Splits a wall at a point (FG's razor).
    splitWall(id, x, y, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change walls.");
      const list = wallsHere();
      const wall = list.find((item) => item.id === id);
      if (!wall) throw new Error("No such wall.");
      remember("split wall");
      const first = cleanWall({ ...wall, id: undefined, x2: x, y2: y });
      const second = cleanWall({ ...wall, id: undefined, x1: x, y1: y });
      if (!first || !second) throw new Error("Split it somewhere along the wall.");
      list.splice(list.indexOf(wall), 1, first, second);
      changed();
      return [first, second];
    },
    // Foundry's Close all doors: every door and window shut (locks kept).
    closeDoors(seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can close every door.");
      const doors = doorsHere();
      for (const wall of wallsHere()) if (wall.door > 0 || (wall.toggle && wall.toggle !== "none")) doors[wall.id] = (wall.id in doors ? doors[wall.id] : wall.ds) === 2 ? 2 : 0;
      changed();
    },
    // An FG module's map, before it is first shown: its pins, FX layers and
    // grid offset, kept only when the scene has none of its own yet.
    seed(sceneId, { pins = [], fx = [], tiles = [], groups = [], gridOffset = null, legacyGridOffset = null, frame = null, own = null } = {}) {
      const id = String(sceneId).slice(0, 80);
      // If a book's map was replaced/upgraded with a different-sized image, clear stale cached walls, pins, lights,
      // and grid settings from the old picture so the upgraded map opens with its own aligned geometry.
      const prevFrame = state.frames[id];
      const nextW = frame ? num(frame.width, 0) : 0;
      const nextH = frame ? num(frame.height, 0) : 0;
      if (prevFrame && nextW > 0 && nextH > 0 && (prevFrame.width !== nextW || prevFrame.height !== nextH)) {
        delete state.walls[id];
        delete state.lights[id];
        delete state.labels[id];
        delete state.fx[id];
        delete state.tiles[id];
        delete state.groups[id];
        delete state.settings[id];
        delete state.doors[id];
        delete state.explored[id];
      }
      // A map exported from a campaign (its pack's image record keeps them): its walls, lights and grid as they were,
      // the first time it opens here; after that the table's own.
      if (own && typeof own === "object") {
        if (!state.walls[id] && Array.isArray(own.walls)) state.walls[id] = own.walls.map(cleanWall).filter(Boolean).slice(0, MAX_WALLS);
        if (!state.lights[id] && Array.isArray(own.lights)) state.lights[id] = own.lights.map(cleanLight).filter(Boolean).slice(0, 500);
        if (!state.settings[id] && own.grid && typeof own.grid === "object") state.settings[id] = cleanSettings({ grid: own.grid });
      }
      // Which FG image the scene came from, and its size: to place an encounter's tokens where FG had them.
      // base: the picture layer's place in FG (a newer module's origin is the picture's top left): encounters' spots are read from it.
      if (frame) state.frames[id] = { image: String(frame.image).slice(0, 160), module: String(frame.module).slice(0, 160), width: nextW, height: nextH, base: { x: num(frame.base?.x, 0), y: num(frame.base?.y, 0) } };
      if (state.labels[id]) {
        // Opened before 0.1.0-beta.1 put a newer module's map right: its pins linked "...@*@Book" and placed off by the
        // picture layer's place (frame.base). Each such pin the GM has not moved takes its link and place now.
        const base = frame?.base ?? { x: 0, y: 0 };
        const byLink = new Map(pins.filter((pin) => pin.link?.id).map((pin) => [pin.link.id, pin]));
        for (const label of state.labels[id]) {
          if (!label.link?.id) continue;
          const fixedId = label.link.id.replace(/@\*@/, "@");
          const pin = byLink.get(fixedId);
          if (!pin) continue;
          if (fixedId !== label.link.id) label.link = { ...label.link, id: fixedId };
          const wasAt = { x: Math.round(pin.x + num(base.x, 0)), y: Math.round(pin.y - num(base.y, 0)) };
          if ((base.x || base.y) && Math.abs(label.x - wasAt.x) <= 1 && Math.abs(label.y - wasAt.y) <= 1) {
            label.x = pin.x;
            label.y = pin.y;
            if (!label.text && pin.text) label.text = pin.text;
          }
        }
        // Opened before: the FG pins it lacks join it (an older module's map kept only its last pin until 0.1.0-beta.1);
        // the pins already there, and the GM's own, stay as they are.
        const have = new Set(state.labels[id].map((label) => label.link?.id).filter(Boolean));
        const missing = pins.filter((pin) => pin.link?.id && !have.has(pin.link.id)).map((pin) => cleanLabel({ ...pin, link: { kind: pin.link.kind, id: pin.link.id } })).filter(Boolean);
        if (missing.length) state.labels[id] = [...state.labels[id], ...missing].slice(0, 2000);
      } else {
        state.labels[id] = pins.map((pin) => cleanLabel({ ...pin, link: pin.link ? { kind: pin.link.kind, id: pin.link.id } : null })).filter(Boolean).slice(0, 2000);
        const names = [...new Set(state.labels[id].map((label) => label.group).filter(Boolean))];
        // Encounter pins are the GM's; map keys too, until the GM shares them. FG's own folders keep their settings.
        const own = groups.map(cleanGroup).filter(Boolean);
        state.groups[id] = [...own, ...names.filter((name) => !own.some((group) => group.name === name)).map((name) => cleanGroup({ name, players: false }))];
        // A group's numbers carry on after the module's.
        for (const group of state.groups[id]) {
          const top = Math.max(0, ...state.labels[id].filter((label) => label.group === group.name && label.number !== null).map((label) => label.number));
          if (top >= group.nextNumber) group.nextNumber = top + 1;
        }
      }
      if (!state.fx[id]) state.fx[id] = fx.map(cleanFx).filter(Boolean).slice(0, 20);
      else
        // A layer an older import kept with no mask (one shape was dropped: water over the whole map) takes the
        // module's mask; layers the GM masked, added or renamed are left as they are.
        for (const layer of state.fx[id]) {
          if (layer.mask.use || layer.mask.polygons.length || layer.mask.strokes.length) continue;
          const fresh = fx.map(cleanFx).find((item) => item && item.mask.use && item.name === layer.name && item.type === layer.type);
          if (fresh) layer.mask = fresh.mask;
        }
      if (!state.tiles[id] && tiles.length) {
        state.tiles[id] = tiles.map(cleanTile).filter(Boolean).slice(0, MAX_TILES);
        for (const name of new Set(state.tiles[id].map((tile) => tile.group).filter(Boolean))) if (!state.groups[id]?.some((group) => group.name === name)) (state.groups[id] = state.groups[id] ?? []).push(cleanGroup({ name }));
      }
      if (gridOffset && !state.settings[id]) state.settings[id] = cleanSettings({ grid: { offsetX: gridOffset.x, offsetY: gridOffset.y } });
      else if (gridOffset && legacyGridOffset) {
        // Opened before with the grid offset worked out from the picture's centre (wrong): put right, unless the GM moved it.
        const grid = state.settings[id].grid ?? {};
        if (grid.offsetX === legacyGridOffset.x && grid.offsetY === legacyGridOffset.y) state.settings[id] = cleanSettings({ ...state.settings[id], grid: { ...grid, offsetX: gridOffset.x, offsetY: gridOffset.y } });
      }
      onChange();
    },
    // The FG image the open scene came from (fgMaps), or null.
    frame: () => (scene ? state.frames[scene.id] ?? null : null),
    // FX layers (FG's FX tab): several at once, each with its own mask.
    fx: () => fxHere(),
    addFx(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can add effects.");
      if (!scene) throw new Error("No scene is open.");
      if (fxHere().length >= 20) throw new Error("This scene has enough effects.");
      const layer = cleanFx({ ...input, id: undefined });
      if (layer.group) groupOf(layer.group);
      fxHere().push(layer);
      changed({ keepVision: true });
      return layer;
    },
    updateFx(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change effects.");
      const list = fxHere();
      const index = list.findIndex((layer) => layer.id === id);
      if (index < 0) throw new Error(`No effect ${id}.`);
      list[index] = cleanFx({ ...list[index], ...patch, mask: { ...list[index].mask, ...(patch.mask ?? {}) }, id });
      if (list[index].group) groupOf(list[index].group);
      changed({ keepVision: true });
      return list[index];
    },
    removeFx(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove effects.");
      const list = fxHere();
      const index = list.findIndex((layer) => layer.id === id);
      if (index < 0) throw new Error(`No effect ${id}.`);
      list.splice(index, 1);
      changed({ keepVision: true });
    },
    vfxProps: () => vfxPropsHere(),
    addVfxProp(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can place animated map hazards.");
      if (!scene) throw new Error("No scene is open.");
      if (vfxPropsHere().length >= 80) throw new Error("Maximum of 80 animated hazards on this scene.");
      const prop = cleanVfxProp({ ...input, id: undefined });
      vfxPropsHere().push(prop);
      changed({ keepVision: true });
      return prop;
    },
    updateVfxProp(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change animated map hazards.");
      const list = vfxPropsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No hazard ${id}.`);
      list[index] = cleanVfxProp({ ...list[index], ...patch, id });
      changed({ keepVision: true });
      return list[index];
    },
    removeVfxProp(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove animated map hazards.");
      const list = vfxPropsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No hazard ${id}.`);
      list.splice(index, 1);
      changed({ keepVision: true });
    },
    // Image layers (FG's image layers, Foundry's tiles): add, change, order, remove.
    tiles: () => tilesHere(),
    addTile(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can add image layers.");
      if (!scene) throw new Error("No scene is open.");
      if (tilesHere().length >= MAX_TILES) throw new Error("This scene has enough image layers.");
      const tile = cleanTile({ ...input, id: undefined });
      if (!tile) throw new Error("An image layer needs a picture (src) and a width and height.");
      if (!hasTile(tile.src)) throw new Error(`No picture ${tile.src} in the tile library.`);
      if (groupLocked(tile.group)) throw new Error(`The group ${tile.group} is locked.`);
      if (tile.group) groupOf(tile.group);
      remember("add image layer");
      tilesHere().push(tile);
      changed({ keepVision: true });
      return tile;
    },
    updateTile(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change image layers.");
      const list = tilesHere();
      const tile = findTile(id);
      // A locked layer (or group) keeps its place and size; unlocking is always allowed.
      const moves = ["x", "y", "width", "height", "rotation", "flipX", "flipY", "src"].some((key) => patch[key] !== undefined);
      if (moves && (tile.locked || groupLocked(tile.group)) && patch.locked !== false) throw new Error(`The image layer ${tile.name || id} is locked.`);
      if (patch.src !== undefined && !hasTile(String(patch.src))) throw new Error(`No picture ${patch.src} in the tile library.`);
      remember("change image layer");
      const next = cleanTile({ ...tile, ...patch, id }) ?? tile;
      list[list.indexOf(tile)] = next;
      if (next.group) groupOf(next.group);
      changed({ keepVision: true });
      return next;
    },
    // FG's layer order: up, down, to the top, to the bottom (or to an index).
    orderTile(id, where, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can order image layers.");
      const list = tilesHere();
      const tile = findTile(id);
      const from = list.indexOf(tile);
      const to =
        where === "top" ? list.length - 1 : where === "bottom" ? 0 : where === "up" ? Math.min(list.length - 1, from + 1) : where === "down" ? Math.max(0, from - 1) : Number.isInteger(where) ? Math.min(list.length - 1, Math.max(0, where)) : NaN;
      if (!Number.isFinite(to)) throw new Error("Order it up, down, top, bottom or to an index.");
      remember("order image layers");
      list.splice(from, 1);
      list.splice(to, 0, tile);
      changed({ keepVision: true });
      return list.map((item) => item.id);
    },
    removeTile(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove image layers.");
      const list = tilesHere();
      const tile = findTile(id);
      if (tile.locked || groupLocked(tile.group)) throw new Error(`The image layer ${tile.name || id} is locked.`);
      remember("remove image layer");
      list.splice(list.indexOf(tile), 1);
      changed({ keepVision: true });
    },
    // Text on the map (FG's Text tab): labels, numbers and pins, in groups.
    labels: () => labelsHere(),
    groups: () => groupsHere(),
    addLabel(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can put text on the map.");
      if (!scene) throw new Error("No scene is open.");
      if (labelsHere().length >= 2000) throw new Error("This scene has too much text.");
      // Validate lock and label shape BEFORE creating a group or consuming a number
      // so a refused placement leaves nextNumber untouched (issued numbers are still never reused).
      const targetGroupName = input.numbering ? (text(input.group, "").slice(0, 40) || "Numbers") : text(input.group, "").slice(0, 40);
      const existingGroup = targetGroupName ? groupsHere().find((group) => group.name === targetGroupName) ?? null : null;
      if (existingGroup?.locked) throw new Error(`The group ${existingGroup.name} is locked.`);
      let words = input.text;
      let number = null;
      if (input.numbering) {
        const preview = existingGroup ?? cleanGroup({ name: targetGroupName });
        input = { ...input, group: preview.name };
        number = preview.nextNumber;
        words = `${preview.prefix}${number}`;
      }
      const label = cleanLabel({ ...input, text: words, number, id: undefined });
      if (!label) throw new Error("Text needs words and a place.");
      if (label.group && groupsHere().find((group) => group.name === label.group)?.locked) throw new Error(`The group ${label.group} is locked.`);
      remember("add text");
      if (label.group) {
        const group = groupOf(label.group);
        if (input.numbering) group.nextNumber = number + 1;
      }
      labelsHere().push(label);
      changed({ keepVision: true });
      return label;
    },
    updateLabel(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change text on the map.");
      const list = labelsHere();
      const index = list.findIndex((label) => label.id === id);
      if (index < 0) throw new Error(`No text ${id}.`);
      if (list[index].group && groupsHere().find((group) => group.name === list[index].group)?.locked) throw new Error(`The group ${list[index].group} is locked.`);
      remember("change text");
      list[index] = cleanLabel({ ...list[index], ...patch, id }) ?? list[index];
      if (list[index].group) groupOf(list[index].group);
      changed({ keepVision: true });
      return list[index];
    },
    removeLabel(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove text from the map.");
      const list = labelsHere();
      const index = list.findIndex((label) => label.id === id);
      if (index < 0) throw new Error(`No text ${id}.`);
      remember("remove text");
      list.splice(index, 1);
      changed({ keepVision: true });
    },
    // Renumbers a group from 1 (or start), in the order the numbers were placed.
    renumber(groupName, seat, start = 1) {
      if (seat.role !== "dm") throw new Error("Only the GM can renumber.");
      const group = groupOf(groupName || "Numbers");
      remember("renumber");
      let n = Math.max(1, Math.round(start));
      for (const label of labelsHere().filter((item) => item.group === group.name && item.number !== null).sort((a, b) => a.number - b.number)) {
        label.number = n;
        label.text = `${group.prefix}${n}`;
        n += 1;
      }
      group.nextNumber = n;
      changed({ keepVision: true });
      return group;
    },
    // A layer group (FG's folder): shown, players, locked, prefix; renamed or removed (its things leave it).
    updateGroup(name, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change groups.");
      const list = groupsHere();
      const existing = list.find((item) => item.name === name) ?? null;
      const base = existing ?? cleanGroup({ name });
      const next = cleanGroup({ ...base, ...patch, name: patch.name ?? base?.name });
      if (!next) throw new Error("A group needs a name.");
      remember("change group");
      const group = existing ?? groupOf(name);
      if (next.name !== group.name) for (const label of labelsHere()) if (label.group === group.name) label.group = next.name;
      if (next.name !== group.name) for (const tile of tilesHere()) if (tile.group === group.name) tile.group = next.name;
      if (next.name !== group.name) for (const line of drawingsHere()) if (line.group === group.name) line.group = next.name;
      if (next.name !== group.name) for (const layer of fxHere()) if (layer.group === group.name) layer.group = next.name;
      list[list.indexOf(group)] = next;
      changed({ keepVision: true });
      return next;
    },
    removeGroup(name, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove groups.");
      if (!scene) return;
      remember("remove group");
      state.groups[scene.id] = groupsHere().filter((group) => group.name !== name);
      for (const label of labelsHere()) if (label.group === name) label.group = "";
      for (const tile of tilesHere()) if (tile.group === name) tile.group = "";
      for (const line of drawingsHere()) if (line.group === name) delete line.group;
      for (const layer of fxHere()) if (layer.group === name) layer.group = "";
      changed({ keepVision: true });
    },
    // The mask (FG's Mask tab): on (Add Global Mask), off (Remove Global Mask),
    // a shape that reveals or hides again, clear, a shape removed.
    mask: () => maskHere(),
    setMask(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can mask the map.");
      if (!scene) throw new Error("No scene is open.");
      const mask = maskHere();
      remember("mask");
      if (input.action === "on") mask.on = true;
      else if (input.action === "off") mask.on = false;
      else if (input.action === "clear") mask.shapes = [];
      else if (input.action === "remove") mask.shapes = mask.shapes.filter((shape) => shape.id !== input.id);
      else if (input.action === "reveal" || input.action === "hide") {
        const shape = cleanMask({ shapes: [{ mode: input.action, points: input.points, width: input.width }] }).shapes[0];
        if (!shape) throw new Error(input.width ? "A brush stroke needs a point or more." : "A mask shape needs three points or more.");
        mask.shapes.push(shape);
        if (mask.shapes.length > 1000) mask.shapes.shift();
        mask.on = true;
      } else throw new Error("What should the mask do?");
      changed({ keepVision: true });
      return mask;
    },
    undo(seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can undo map edits.");
      if (!scene) throw new Error("No scene is open.");
      const ring = undoRing.get(scene.id) ?? [];
      const last = ring.pop();
      if (!last) throw new Error("Nothing to undo.");
      const before = new Set(wallsHere().map((wall) => wall.id));
      state.walls[scene.id] = last.walls.map(cleanWall).filter(Boolean);
      // Door states: a wall the undo brings back gets the state it had (a
      // locked door comes back locked); one it takes away loses its state;
      // the doors that stay keep theirs (opened or closed since, in play).
      if (last.doors) {
        const doors = doorsHere();
        const after = new Set(state.walls[scene.id].map((wall) => wall.id));
        for (const id of before) if (!after.has(id)) delete doors[id];
        for (const id of after) if (!before.has(id) && id in last.doors) doors[id] = last.doors[id];
      }
      if (last.mask) state.masks[scene.id] = cleanMask(last.mask);
      if (last.labels) state.labels[scene.id] = last.labels.map(cleanLabel).filter(Boolean);
      if (last.lights) state.lights[scene.id] = last.lights.map(cleanLight).filter(Boolean);
      if (last.regions) state.regions[scene.id] = last.regions.map(cleanRegion).filter(Boolean);
      if (last.groups) state.groups[scene.id] = last.groups.map(cleanGroup).filter(Boolean);
      if (last.tiles) state.tiles[scene.id] = last.tiles.map(cleanTile).filter(Boolean);
      // Paint and effects go back to the groups they were in by stable ID (even if updated/re-cleaned since).
      if (last.drawingGroups) {
        const byId = new Map(last.drawingGroups);
        for (const item of drawingsHere()) {
          if (!byId.has(item.id)) continue;
          const group = byId.get(item.id);
          if (group === undefined) delete item.group;
          else item.group = group;
        }
      }
      if (last.fxGroups) {
        const byId = new Map(last.fxGroups);
        for (const item of fxHere()) {
          if (!byId.has(item.id)) continue;
          item.group = byId.get(item.id) ?? "";
        }
      }
      if (last.fxMasks) {
        const byId = new Map(last.fxMasks);
        const list = fxHere();
        for (let i = 0; i < list.length; i++) {
          if (!byId.has(list[i].id) || !byId.get(list[i].id)) continue;
          const cleaned = cleanFx({ ...list[i], mask: byId.get(list[i].id) });
          if (cleaned) list[i] = cleaned;
        }
      }
      liveScene();
      changed();
      return last.label;
    },
    persisted: () => JSON.parse(JSON.stringify(state)),
    rawState: () => state,
    // The GM's private window closed: no scene.
    clearScene() {
      scene = null;
      visionCache.clear();
    },
  };
}

module.exports = { createMapState, playerColor, geometryReady, FACTION_COLOR, randomArtPick };
