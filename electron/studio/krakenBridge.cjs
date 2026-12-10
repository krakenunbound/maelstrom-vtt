// Map Studio and Kraken's images: an image's master (its walls, doors,
// windows, lights and weather, kept in the campaign by its scene id) opened in
// Map Studio's editor, and the editor's work saved back into that master. What
// Map Studio paints (stamps, textures, the Wall tool's art, a generated floor)
// becomes the image's own picture, used wherever the image is shown.
//
// The first time, the project is made from the master: the picture as the
// map layer, Kraken's walls and lights in Map Studio's shapes. After a save,
// Map Studio's own project is kept with the master and opened as it was, its
// walls, lights and weather refreshed from the master when the GM changed them
// in Kraken since.
//
// Map Studio's shapes are FG's (occluders with flags, lights in feet, weather
// with FG's settings and masks); Kraken's are Foundry's (wall segments with
// senses). Saving reads Map Studio's walls the way Kraken reads a book's FG
// walls (electron/importers/fgMaps.cjs), keeping the kinds Map Studio knows.

const crypto = require("crypto");

// The grid's top-left in scene pixels (Foundry's padding), as shared/map/geometry.mjs works it out.
function originOf(scene) {
  const size = Number(scene?.grid?.size) || 100;
  const pad = Number(scene?.padding) || 0;
  return { x: Math.ceil((pad * scene.width) / size) * size, y: Math.ceil((pad * scene.height) / size) * size };
}
const round = (value) => Math.round(value * 10) / 10;
const uid = (prefix) => `${prefix}-${crypto.randomBytes(6).toString("hex")}`;

// --- walls --------------------------------------------------------------------

// Kraken's wall kinds as Map Studio's types (its own default flags for each).
const STUDIO_TYPE = { wall: "wall", terrain: "terrain", door: "door", secret: "secret", toggle: "toggle", window: "window", invisible: "invisible", illusion: "illusion", ethereal: "ethereal", shadow: "shadow" };
const TYPE_FLAGS = {
  wall: [],
  terrain: ["terrain"],
  door: ["toggleable"],
  secret: ["toggleable", "hidden"],
  toggle: ["toggleable", "hidden"],
  window: ["toggleable", "allow_vision"],
  invisible: ["allow_vision"],
  illusion: ["allow_move"],
  ethereal: ["allow_move"],
  shadow: ["shadow"],
};
function studioWalls(walls, origin) {
  return walls.map((wall) => {
    const type = STUDIO_TYPE[wall.kind] ?? "wall";
    const flags = new Set(TYPE_FLAGS[type]);
    if (wall.door > 0 && wall.ds === 1) flags.add("open");
    if (wall.door > 0 && wall.ds === 2) flags.add("locked");
    if (wall.dir === 1 || wall.dir === 2) flags.add("single_sided");
    if (wall.dir === 2) flags.add("counterclockwise");
    return {
      id: String(wall.id).slice(0, 80),
      type,
      points: [wall.x1 - origin.x, wall.y1 - origin.y, wall.x2 - origin.x, wall.y2 - origin.y].map(round),
      flags: [...flags],
      ...(wall.group ? { group: String(wall.group).slice(0, 80) } : {}),
      ...(wall.doorKind ? { doorKind: wall.doorKind } : {}),
      ...(wall.doorSounds ? { doorSounds: wall.doorSounds } : {}),
    };
  });
}
// Map Studio's walls as Kraken's segments: one per stretch of a wall's path.
function krakenWalls(walls, origin) {
  const out = [];
  for (const wall of walls ?? []) {
    const flags = new Set(wall.flags ?? []);
    const points = (wall.points ?? []).map(Number);
    if (flags.has("closed") && points.length >= 6) points.push(points[0], points[1]);
    const type = wall.type;
    // Map Studio's types Kraken keeps as they are; a pit (Kraken has none) stops movement only.
    const kind = { wall: "wall", terrain: "terrain", door: "door", secret: "secret", toggle: "toggle", window: "window", invisible: "invisible", illusion: "illusion", ethereal: "ethereal", shadow: "shadow", pit: "invisible" }[type] ?? (flags.has("toggleable") ? "door" : "wall");
    const door = kind === "door" ? 1 : kind === "secret" ? 2 : 0;
    const ds = door ? (flags.has("locked") ? 2 : flags.has("open") ? 1 : 0) : 0;
    const dir = flags.has("single_sided") ? (flags.has("counterclockwise") ? 2 : 1) : 0;
    // One stretch keeps its wall's id (the table keeps a door's state, and found and grouped doors, by it);
    // a path's stretches are numbered. Map Studio's "hidden" only hides a toggle from players: a terrain or
    // pit wall with it still blocks (a wall the GM switched off at the table stays off: fromStudio).
    const single = points.length === 4;
    const base = String(wall.id ?? uid("w")).slice(0, 60);
    // A door, window or toggle drawn as a path is one door: its stretches open as one.
    const grouped = !single && (door > 0 || kind === "window" || kind === "toggle") ? { group: base } : {};
    const extras = { ...(wall.doorKind ? { doorKind: wall.doorKind } : {}), ...(wall.doorSounds ? { doorSounds: wall.doorSounds } : {}) };
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [x1, y1, x2, y2] = [points[i] + origin.x, points[i + 1] + origin.y, points[i + 2] + origin.x, points[i + 3] + origin.y];
      if (x1 === x2 && y1 === y2) continue;
      out.push({ id: single ? base : `${base}-${i / 2}`, x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2), kind, door, ds, dir, ...grouped, ...extras });
    }
  }
  return out;
}

// --- lights -------------------------------------------------------------------

const LIGHT_ANIMATIONS = new Set(["flicker", "pulse", "torch", "flash", "strobe", "sweep"]);
// Kraken's light radii are in the scene's units (feet), as Map Studio's are.
function studioLights(lights, origin) {
  return lights.map((light) => ({
    id: String(light.id).slice(0, 80),
    ...(light.name ? { name: String(light.name).slice(0, 60) } : {}),
    ...(light.preset ? { preset: String(light.preset).slice(0, 32) } : {}),
    x: round(light.x - origin.x),
    y: round(light.y - origin.y),
    color: /^#[0-9a-f]{6}$/i.test(light.color) ? light.color : "#ffb347",
    strength: 100,
    bright: Math.max(0, Number(light.bright) || 0),
    dim: Math.max(Number(light.bright) || 0, Number(light.dim) || 0),
    ...(light.falloff != null ? { falloff: Math.min(100, Math.max(0, Math.round(Number(light.falloff)))) } : {}),
    ...(light.dimFalloff != null ? { dimFalloff: Math.min(100, Math.max(0, Math.round(Number(light.dimFalloff)))) } : {}),
    ...(LIGHT_ANIMATIONS.has(light.animation) ? { animation: light.animation, speed: Math.round(Number(light.speed ?? 0.5) * 100) } : {}),
    ...(light.on === false ? { on: false } : {}),
    ...(light.hidden ? { hidden: true } : {}),
    ...(Number.isFinite(Number(light.angle)) && Number(light.angle) > 0 && Number(light.angle) < 360 ? { angle: Number(light.angle), rotation: Number(light.rotation) || 0 } : {}),
    // Kraken's magical darkness is Map Studio's inverse light.
    ...(light.darkness ? { inverse: true } : {}),
  }));
}
function krakenLights(lights, origin) {
  return (lights ?? []).map((light) => ({
    id: String(light.id ?? uid("l")).slice(0, 80),
    ...(light.name ? { name: String(light.name).slice(0, 60) } : {}),
    ...(light.preset ? { preset: String(light.preset).slice(0, 32) } : {}),
    x: Number(light.x) + origin.x,
    y: Number(light.y) + origin.y,
    bright: Math.max(0, Number(light.bright) || 0),
    dim: Math.max(Number(light.bright) || 0, Number(light.dim) || 0),
    ...(light.falloff != null ? { falloff: Math.min(100, Math.max(0, Math.round(Number(light.falloff)))) } : {}),
    ...(light.dimFalloff != null ? { dimFalloff: Math.min(100, Math.max(0, Math.round(Number(light.dimFalloff)))) } : {}),
    color: /^#[0-9a-f]{6}$/i.test(light.color) ? light.color.toUpperCase() : "#FFB347",
    on: light.on !== false,
    ...(light.hidden ? { hidden: true } : {}),
    ...(Number.isFinite(Number(light.angle)) && Number(light.angle) > 0 && Number(light.angle) < 360 ? { angle: Number(light.angle), rotation: Number(light.rotation) || 0 } : {}),
    darkness: light.inverse === true,
    ...(LIGHT_ANIMATIONS.has(light.animation) ? { animation: light.animation, speed: Math.min(1, Math.max(0, (Number.isFinite(Number(light.speed)) ? Number(light.speed) : 50) / 100)) } : {}),
  }));
}

// --- weather ------------------------------------------------------------------

// Map Studio's effects (FG's) and Kraken's FX: the same weather, FG's settings
// for each kind of effect, and where it falls (a mask, drawn as polygons or strokes).
const TO_KRAKEN_FX = { rain: "rain", snow: "snow", blizzard: "blizzard", myst: "fog", fog: "fog", clouds: "clouds", water: "water", ocean: "water", ash: "ash", embers: "embers", leaves: "leaves", sand: "sand", storm: "storm" };
// Only the weather Map Studio can hold (assets.cjs FX_SETTINGS; mapState.cjs STUDIO_WEATHER): the table's own
// kinds (ash, embers, leaves, sand, storm) stay on the table, never in a project Map Studio would refuse to save.
const TO_STUDIO_FX = { rain: "rain", snow: "snow", blizzard: "blizzard", fog: "myst", clouds: "clouds", water: "water" };
const INTENSITY = { rain: "RainIntensity", snow: "SnowIntensity", water: "WaterIntensity", clouds: "CloudDensity", myst: "MystFade", blizzard: "BlizzardSize", ocean: "OceanDistortion", ash: "Intensity", embers: "Intensity", leaves: "Intensity", sand: "Intensity", storm: "RainIntensity" };
const SPEED = { rain: "RainSpeed", snow: "SnowSpeed", water: "WaterSpeed", clouds: "CloudSpeed", myst: "MystSpeed", blizzard: "BlizzardSpeed", ocean: "OceanSpeed", ash: "Speed", embers: "Speed", leaves: "Speed", sand: "Speed", storm: "RainSpeed" };
function krakenFx(effects, origin) {
  return (effects ?? [])
    .filter((effect) => TO_KRAKEN_FX[effect.type])
    .map((effect) => {
      const settings = effect.settings ?? {};
      // Its outline as Map Studio worked it out, else the mask's own shown polygons.
      const outline = Array.isArray(effect.polygons) && effect.polygons.length ? effect.polygons : (effect.mask?.ops ?? []).filter((op) => op.op === "show" && op.shape === "poly").map((op) => op.points);
      const polygons = outline.filter((points) => Array.isArray(points) && points.length >= 6).map((points) => points.map((value, index) => Number(value) + (index % 2 ? origin.y : origin.x)));
      const strokes = Array.isArray(effect.mask?.strokes)
        ? effect.mask.strokes.map((s) => ({ ...s, points: (s.points ?? []).map((value, index) => Number(value) + (index % 2 ? origin.y : origin.x)) }))
        : [];
      const mode = effect.mask?.mode === "outside" ? "outside" : "inside";
      const hasMask = effect.mask != null && (polygons.length > 0 || strokes.length > 0);
      return {
        id: String(effect.id ?? uid("fx")).slice(0, 40),
        name: String(effect.name ?? effect.type).slice(0, 40),
        type: TO_KRAKEN_FX[effect.type],
        intensity: Number(settings[INTENSITY[effect.type]] ?? 0.5),
        speed: Number(settings[SPEED[effect.type]] ?? 0.5),
        ...(effect.type === "rain" || effect.type === "storm" ? { direction: Math.round(((Number(settings.RainDirection ?? 0.7) % 1) + 1) % 1 * 360) } : {}),
        mask: { use: hasMask, mode, polygons, ...(strokes.length ? { strokes } : {}), ...(Number.isFinite(Number(effect.mask?.soft)) ? { soft: Number(effect.mask.soft) } : {}) },
        shown: effect.visible !== false,
        players: effect.players !== false,
      };
    });
}
function studioEffects(fx, origin) {
  return (fx ?? [])
    .filter((layer) => TO_STUDIO_FX[layer.type])
    .map((layer) => {
      const type = TO_STUDIO_FX[layer.type];
      const settings = {};
      if (INTENSITY[type]) settings[INTENSITY[type]] = Math.min(1, Math.max(0, Number(layer.intensity) || 0));
      if (SPEED[type]) settings[SPEED[type]] = Math.min(1, Math.max(0, Number(layer.speed) || 0));
      if (type === "rain" || type === "storm") settings.RainDirection = ((Number(layer.direction) || 0) % 360) / 360;
      const polygons = layer.mask?.use ? (layer.mask.polygons ?? []).map((points) => points.map((value, index) => round(Number(value) - (index % 2 ? origin.y : origin.x)))) : [];
      const strokes = layer.mask?.use && Array.isArray(layer.mask.strokes)
        ? layer.mask.strokes.map((s) => ({ ...s, points: (s.points ?? []).map((value, index) => round(Number(value) - (index % 2 ? origin.y : origin.x))) }))
        : [];
      const hasMask = polygons.length > 0 || strokes.length > 0;
      return {
        id: String(layer.id).slice(0, 40),
        type,
        name: String(layer.name || type).slice(0, 40),
        settings,
        visible: layer.shown !== false,
        players: layer.players !== false,
        mask: hasMask
          ? {
              base: "none",
              mode: layer.mask?.mode === "outside" ? "outside" : "inside",
              ops: polygons.map((points) => ({ op: "show", shape: "poly", points })),
              ...(strokes.length ? { strokes } : {}),
              ...(Number.isFinite(Number(layer.mask?.soft)) ? { soft: Number(layer.mask.soft) } : {}),
            }
          : null,
        // The outline Map Studio works out from the mask (kept with the effect).
        ...(polygons.length ? { polygons } : {}),
      };
    });
}

// --- the bridge ----------------------------------------------------------------

// What the GM opened (a token for the editor's page to name it by): the scene and its picture.
const sessions = new Map();

// A project for the editor from the image's master: Map Studio's own when it
// saved one (its walls, lights and weather the master's now), else made new.
function projectFor({ view, pictureId, size, name }) {
  const { scene, walls, lights, fx, vfxProps = [], studio, regions = [], sounds = [] } = view;
  const origin = originOf(scene);
  const grid = Number(scene.grid?.size) || 70;
  const kept = studio?.project && typeof studio.project === "object" ? JSON.parse(JSON.stringify(studio.project)) : null;
  const project = kept ?? {
    version: 1,
    name: String(name || scene.name || "Map").slice(0, 120),
    width: size.width,
    height: size.height,
    grid,
    gridOffset: { x: Number(scene.grid?.offsetX ?? 0) || 0, y: Number(scene.grid?.offsetY ?? 0) || 0 },
    gridDistance: Number(scene.grid?.distance) || 5,
    background: "#000000",
    layers: [
      { id: "map", name: "Map", visible: true, locked: true },
      { id: "objects", name: "Objects", visible: true, locked: false },
    ],
    objects: [{ id: "kraken-picture", assetId: pictureId, name: "Map picture", x: 0, y: 0, width: size.width, height: size.height, rotation: 0, visible: true, layer: "map", locked: true }],
    effects: [],
    regions: [],
  };
  // The master is the truth for what Kraken plays with: its grid as the GM set it too.
  const tableGrid = view.grid;
  if (tableGrid) {
    project.grid = Number(tableGrid.size) || project.grid;
    project.gridY = Number(tableGrid.sizeY) >= 10 ? Number(tableGrid.sizeY) : null;
    project.gridOffset = { x: Number(tableGrid.offsetX) || 0, y: Number(tableGrid.offsetY) || 0 };
    project.gridDistance = Number(tableGrid.distance) || 5;
    project.gridUnits = String(tableGrid.units || "ft").slice(0, 12);
    if (/^#[0-9a-f]{6}/i.test(String(tableGrid.color ?? ""))) project.gridColor = String(tableGrid.color).slice(0, 7);
    if (tableGrid.alpha != null && Number.isFinite(Number(tableGrid.alpha))) project.gridAlpha = Number(tableGrid.alpha);
    project.gridShow = tableGrid.show !== false;
    project.gridStyle = tableGrid.style || "solid";
    if (tableGrid.type) project.gridType = tableGrid.type;
  }
  project.walls = studioWalls(walls, origin);
  project.lights = studioLights(lights, origin);
  // The table's regions are the truth too (the GM may have changed one there);
  // a project saved before the table kept regions keeps its own.
  if (regions.length || !kept || studio?.regionsKept) project.regions = studioRegions(regions, origin);
  // The sounds placed on the table's map, the same way (the GM may have placed one there since).
  // soundsSeen: this project holds the table's sounds, so none left in it is none (a sound deleted in Map Studio goes).
  if (sounds.length || !kept || studio?.soundsKept) Object.assign(project, { sounds: studioSounds(sounds, origin), soundsSeen: true });
  if (vfxProps.length || !kept || studio?.vfxPropsKept) Object.assign(project, { vfxProps: studioVfxProps(vfxProps, origin), vfxPropsSeen: true });
  // Map Studio's own weather is richer (brush masks, FG's every setting): kept
  // while Kraken's FX are what it saved; else Kraken's FX as Map Studio's.
  // (Weather Map Studio cannot hold is left out of the comparison: the table keeps it.)
  const studioFx = fx.filter((layer) => TO_STUDIO_FX[layer.type]);
  if (!kept || JSON.stringify(krakenFx(kept.effects ?? [], origin).map(fxKey)) !== JSON.stringify(studioFx.map(fxKey))) project.effects = studioEffects(fx, origin);
  return project;
}
// What the table can change of a weather layer: its kind, mask, strength, speed, rain's direction and whether it shows.
const fxKey = (layer) => `${layer.type}|${layer.mask?.use ? layer.mask.polygons?.length : 0}|${Number(layer.intensity).toFixed(3)}|${Number(layer.speed).toFixed(3)}|${layer.type === "rain" ? Math.round(Number(layer.direction)) % 360 : ""}|${layer.shown !== false}`;

// Saved from the editor: the master's walls, lights, weather and regions, and the project.
function masterFrom(project, scene) {
  const origin = originOf(scene);
  // sounds: null when the project has no list; an empty one counts only where the table had Map Studio's sounds
  // (soundsKept) or the project held the table's (soundsSeen): mapState.cjs fromStudio.
  const sounds = Array.isArray(project.sounds) ? krakenSounds(project.sounds, origin) : null;
  const vfxProps = Array.isArray(project.vfxProps) ? krakenVfxProps(project.vfxProps, origin) : null;
  // Map Studio's time of day (its Lights panel's outdoor light) as the scene's darkness; null with none set.
  const darkness = project.ambient ? require("./assets.cjs").darkness(project) : null;
  return { walls: krakenWalls(project.walls, origin), lights: krakenLights(project.lights, origin), fx: krakenFx(project.effects, origin), vfxProps, regions: krakenRegions(project.regions, origin), sounds, darkness };
}

// --- regions ------------------------------------------------------------------
// Map Studio's Traps & regions (trap, pit, difficult terrain, teleport), played at
// the table (mapState.cjs): its points from the map's corner to the scene's.
const shiftPoints = (points, dx, dy) => (points ?? []).map((value, index) => round(Number(value) + (index % 2 === 0 ? dx : dy)));
function krakenRegions(regions, origin) {
  return (Array.isArray(regions) ? regions : []).map((region) => ({
    id: String(region.id ?? "").slice(0, 64),
    kind: region.kind,
    name: region.name,
    note: region.note ?? "",
    points: shiftPoints(region.points, origin.x, origin.y),
    ...(region.kind === "difficult" ? { cost: region.cost } : {}),
    ...(region.trap && (region.kind === "trap" || region.kind === "pit") ? { trap: region.trap } : {}),
    ...(region.kind === "teleport" ? { to: region.to && typeof region.to === "object" ? { ...region.to, x: Number(region.to.x) + origin.x, y: Number(region.to.y) + origin.y } : region.to ?? "" } : {}),
    ...(region.kind === "interior" ? { darkness: region.darkness ?? 0.92, windowLight: region.windowLight !== false, windowReach: region.windowReach ?? 20 } : {}),
  }));
}
function studioRegions(regions, origin) {
  return (regions ?? []).map((region) => ({
    id: String(region.id).slice(0, 64),
    kind: region.kind,
    name: region.name,
    note: region.note ?? "",
    points: shiftPoints(region.points, -origin.x, -origin.y),
    ...(region.kind === "difficult" ? { cost: region.cost } : {}),
    ...(region.trap && (region.kind === "trap" || region.kind === "pit") ? { trap: region.trap } : {}),
    ...(region.kind === "teleport" ? { to: region.to && typeof region.to === "object" ? { ...region.to, x: region.to.x - origin.x, y: region.to.y - origin.y } : region.to ?? "" } : {}),
    ...(region.kind === "interior" ? { darkness: region.darkness ?? 0.92, windowLight: region.windowLight !== false, windowReach: region.windowReach ?? 20 } : {}),
  }));
}

// --- sounds -------------------------------------------------------------------
// Map Studio's Sounds (studio/web/sounds.js) are the table's placed sounds (mapState.cjs
// cleanMapSound): the same fields, radius in feet; only their point moves by the grid's origin.
const soundOf = (s, dx, dy) => ({
  id: String(s.id ?? uid("s")).slice(0, 64),
  name: String(s.name ?? "").slice(0, 80),
  sound: String(s.sound ?? ""),
  x: Math.round(Number(s.x) + dx),
  y: Math.round(Number(s.y) + dy),
  radius: Number(s.radius),
  volume: Number(s.volume),
  ...(s.on === false ? { on: false } : {}),
});
const krakenSounds = (sounds, origin) => (Array.isArray(sounds) ? sounds : []).map((s) => soundOf(s, origin.x, origin.y));
const studioSounds = (sounds, origin) => (sounds ?? []).map((s) => soundOf(s, -origin.x, -origin.y));

// --- animated hazards & VFX props --------------------------------------------
// Map Studio's Hazards & Props (studio/web/hazards.js) share the exact shape of
// Maelstrom's mapState.cjs cleanVfxProp; only x/y (and dual-post x2/y2) shift by origin.
const vfxPropOf = (p, dx, dy) => ({
  id: String(p.id ?? uid("vfxp")).slice(0, 40),
  name: String(p.name ?? "").slice(0, 50),
  kind: String(p.kind ?? "fire-wheel"),
  x: Math.round(Number(p.x) + dx),
  y: Math.round(Number(p.y) + dy),
  ...(p.kind === "tesla-arc" && Number.isFinite(Number(p.x2)) && Number.isFinite(Number(p.y2))
    ? { x2: Math.round(Number(p.x2) + dx), y2: Math.round(Number(p.y2) + dy) }
    : {}),
  radius: Math.round(Number(p.radius) || 140),
  angle: Number(p.angle) || 0,
  speed: Number(p.speed) || 1,
  spokes: Number(p.spokes) || 4,
  cycle: Boolean(p.cycle),
  cycleSeconds: Number(p.cycleSeconds) || 4,
  phase: Number(p.phase) || 0,
  palette: String(p.palette || "fire"),
  active: p.active !== false,
  players: p.players !== false,
});
const krakenVfxProps = (props, origin) => (Array.isArray(props) ? props : []).map((p) => vfxPropOf(p, origin.x, origin.y));
const studioVfxProps = (props, origin) => (props ?? []).map((p) => vfxPropOf(p, -origin.x, -origin.y));

// Whether the project paints anything beyond the image's own picture (so its
// picture must be saved): objects other than the picture, or the picture moved.
function paintsArt(project) {
  return (project.objects ?? []).some((object) => object.id !== "kraken-picture" || object.x !== 0 || object.y !== 0 || object.visible === false || Number(object.rotation) || object.width !== project.width || object.height !== project.height);
}

function openSession(info) {
  const token = crypto.randomBytes(12).toString("hex");
  sessions.set(token, { ...info, at: Date.now() });
  // A GM opens a handful at most; the oldest go.
  if (sessions.size > 20) sessions.delete(sessions.keys().next().value);
  return token;
}
const session = (token) => sessions.get(String(token ?? "")) ?? null;

module.exports = { openSession, session, projectFor, masterFrom, paintsArt, studioWalls, krakenWalls, studioLights, krakenLights, studioEffects, krakenFx, krakenRegions, studioRegions, krakenSounds, studioSounds, krakenVfxProps, studioVfxProps, originOf };
