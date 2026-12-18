const path = require("path");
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
const { savedMap, MAX_WALLS } = require("./map/savedMap.cjs");
const { num } = require("./map/values.cjs");
const { snapshot, snapshotRows, restoreRows } = require("./map/history.cjs");
const { FACTION_COLOR, MAX_TOKENS, playerColor, cleanToken, randomArtPick, cleanLight } = require("./map/tokens.cjs");
const { cleanLabel, cleanGroup } = require("./map/annotations.cjs");
const { nearStroke, cleanMask, cleanSettings, cleanFx, MAX_TILES, cleanTile } = require("./map/layers.cjs");
const { cleanRegion, MAX_REGIONS } = require("./map/regions.cjs");
const { cleanWall: cleanWallWithGeometry, createMapWalls } = require("./map/walls.cjs");
const { presetLight: presetLightWithGeometry, createMapLighting } = require("./map/lighting.cjs");
const { createMapTemplates } = require("./map/templates.cjs");
const { createMapLayerOps } = require("./map/layersOps.cjs");
const { createMapVision } = require("./map/vision.cjs");
const { createMapMovement } = require("./map/movement.cjs");

const cleanWall = (raw) => cleanWallWithGeometry(raw, geometry);
const presetLight = (name, profiles = []) => presetLightWithGeometry(name, profiles, geometry);
function createMapState({ saved, records, onChange = () => undefined, hasArt = () => false, isVideoArt = () => false, hasPicture = () => false, artFor = () => null, creatureArtFor = () => null, artIds = () => [], random = Math.random, hasTile = () => true, combatFor = () => null, activeRecord = () => null, sharedWith = null, colorOf = playerColor, tableOptions = () => ({}), clockNow = () => null, onRegion = () => undefined, onDoor = () => undefined, onTracker = () => false, onFaction = () => undefined, onHidden = () => undefined }) {
  // One master per map: a second state (the GM's private image window) works on
  // the very same walls, lights, tokens, paint and effects as the table's.
  const state = sharedWith ? sharedWith.rawState() : savedMap(saved, cleanWall);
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
    const previous = ring.at(-1);
    ring.push({
      label,
      walls: snapshotRows(wallsHere(), previous?.walls),
      doors: { ...doorsHere() },
      mask: snapshot(maskHere(), previous?.mask),
      labels: snapshotRows(labelsHere(), previous?.labels),
      lights: snapshotRows(lightsHere(), previous?.lights),
      regions: snapshotRows(regionsHere(), previous?.regions),
      groups: snapshotRows(groupsHere(), previous?.groups),
      tiles: snapshotRows(tilesHere(), previous?.tiles),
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

  // Players may draw on this map: the GM's setting, else the map's own (FG's switch), else yes.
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

  const vision = createMapVision({
    state,
    records,
    visionCache,
    lastMerged,
    bumpExplored,
    combatFor,
    activeRecord,
    colorOf,
    tableOptions,
    onTracker,
    hasArt,
    isVideoArt,
    hasPicture,
    artFor,
    creatureArtFor,
    getScene: () => scene,
    getGeometry: () => geometry,
    getEffectsLib: () => effectsLib,
    getLighting: () => lighting,
    getTemplates: () => templates,
    getLayerOps: () => layerOps,
    getMovement: () => movement,
    diagonalNow,
    playerDrawingNow,
    masked,
    drawnUnderMask,
    tileOut,
    groupLets,
    logOf,
    wallsHere,
    doorsHere,
    tokensHere,
    settingsHere,
    maskHere,
    groupsHere,
    vfxPropsHere,
    drawingsHere,
    deathMarkersHere,
    fxHere,
    soundsHere,
    regionsHere,
    lightsHere,
    labelsHere,
    tilesHere,
    changed,
  });
  const { effectsOn, invisibleTo, polygonFor, viewFor, explore, exploredFor, exploredVersion, exploredPlayers, resetExplored } = vision;

  const lighting = createMapLighting({
    state,
    records,
    visionCache,
    clockNow,
    getScene: () => scene,
    getGeometry: () => geometry,
    getEffectsLib: () => effectsLib,
    getBookkeepingLib: () => bookkeepingLib,
    units,
    settingsHere,
    regionsHere,
    wallsHere,
    doorsHere,
    lightsHere,
    tokensHere,
    effectsOn,
  });
  const { darkness, lightProfiles, pixelsPerUnit, sightOn } = lighting;

  // A change to the map. The cached sight and light polygons depend only on
  // the walls, doors, grid and each viewer's or light's own place and reach
  // (all in their keys), so edits that touch none of the first three (a token
  // moved, a slider dragged) keep them: keepVision.
  function changed({ keepVision = false, editor = false } = {}) {
    if (!keepVision || visionCache.size > 4000) visionCache.clear();
    onChange(editor ? "editor" : "table");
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

  function findToken(id) {
    const token = tokensHere().find((item) => item.id === id);
    if (!token) throw new Error(`No token ${id} on this scene.`);
    return token;
  }

  const movement = createMapMovement({
    state,
    records,
    hasPicture,
    artIds,
    random,
    tableOptions,
    onRegion,
    onFaction,
    onHidden,
    getScene: () => scene,
    getGeometry: () => geometry,
    getBookkeepingLib: () => bookkeepingLib,
    presetLightBound: presetLight,
    lightProfiles,
    sightOn,
    effectsOn,
    polygonFor,
    masked,
    exploredFor,
    resetExplored,
    units,
    diagonalNow,
    squareCenter,
    squareOf,
    freeSpot,
    sceneCenter,
    logKey,
    logOf,
    tokensHere,
    enteredHere,
    markEntered,
    wallsHere,
    doorsHere,
    regionsHere,
    findToken,
    changed,
  });
  const { terrainCost } = movement;

  const templates = createMapTemplates({
    state,
    colorOf,
    onChange,
    getScene: () => scene,
    getGeometry: () => geometry,
    getAreas: () => areas,
    units,
    tokensHere,
    wallsHere,
    doorsHere,
    findToken,
    invisibleTo,
    masked,
    sightOn,
    changed,
  });

  const layerOps = createMapLayerOps({
    state,
    colorOf,
    hasTile,
    getScene: () => scene,
    getGeometry: () => geometry,
    presetLightBound: presetLight,
    pixelsPerUnit,
    playerDrawingNow,
    liveScene,
    remember,
    changed,
    wallsHere,
    doorsHere,
    tokensHere,
    soundsHere,
    regionsHere,
    settingsHere,
    drawingsHere,
    deathMarkersHere,
    lightsHere,
    fxHere,
    vfxPropsHere,
    tilesHere,
    findTile,
    labelsHere,
    groupsHere,
    groupOf,
    groupLocked,
    maskHere,
  });

  const wallsOps = createMapWalls({
    state,
    onDoor,
    onDoorClosed: (wall, seat) => movement.handleDoorClosed(wall, seat),
    getScene: () => scene,
    getGeometry: () => geometry,
    cleanWallBound: cleanWall,
    fullGrid,
    liveScene,
    remember,
    changed,
    wallsHere,
    doorsHere,
    lightsHere,
    fxHere,
    vfxPropsHere,
    regionsHere,
    soundsHere,
    labelsHere,
    viewFor,
  });

  return {
    ready: Promise.all([geometryReady, actionsReady]),
    scene: () => scene,
    units,
    ...templates,
    squareCenter,
    squareOf,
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
      lastMerged.clear();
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
          .flatMap((region) => (Array.isArray(region.polygons) ? region.polygons : []).map((points, index) => cleanRegion({ id: `${region.id}-${index}`.slice(0, 64), kind: region.kind ?? (region.trap ? "trap" : null), name: region.name, note: region.note ?? "", points, cost: region.cost, to: region.to, ...(region.teleport ? { teleport: region.teleport } : {}) })))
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
    ...movement,
    ...layerOps,
    ...wallsOps,
    darkness,
    diagonalNow,
    explore,
    exploredFor,
    exploredVersion,
    exploredPlayers,
    resetExplored,
    // A path measured as the ruler does: each leg and the whole, by this scene's rule.
    measure(points) {
      if (!scene) throw new Error("No scene is open.");
      return geometry.pathDistance(scene, points, diagonalNow(), terrainCost());
    },
    lightProfiles,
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
      // A map exported from a campaign or patched via Promote Fixes (its pack's image record keeps them):
      // its walls, lights, settings, regions, and sight as they were, the first time it opens here; after that the table's own.
      if (own && typeof own === "object") {
        if (!state.walls[id] && Array.isArray(own.walls)) state.walls[id] = own.walls.map(cleanWall).filter(Boolean).slice(0, MAX_WALLS);
        if (!state.lights[id] && Array.isArray(own.lights)) state.lights[id] = own.lights.map(cleanLight).filter(Boolean).slice(0, 500);
        if (!state.regions[id] && Array.isArray(own.regions)) state.regions[id] = own.regions.map(cleanRegion).filter(Boolean).slice(0, MAX_REGIONS);
        if (state.sight[id] === undefined && typeof own.sight === "boolean") state.sight[id] = own.sight;
        if (!state.settings[id]) {
          if (own.settings && typeof own.settings === "object") state.settings[id] = cleanSettings(own.settings);
          else if (own.grid && typeof own.grid === "object") state.settings[id] = cleanSettings({ grid: own.grid });
        }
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
    undo(seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can undo map edits.");
      if (!scene) throw new Error("No scene is open.");
      const ring = undoRing.get(scene.id) ?? [];
      const last = ring.pop();
      if (!last) throw new Error("Nothing to undo.");
      if (!ring.length) undoRing.delete(scene.id);
      const before = new Set(wallsHere().map((wall) => wall.id));
      state.walls[scene.id] = restoreRows(last.walls, cleanWall);
      // Door states: a wall the undo brings back gets the state it had (a
      // locked door comes back locked); one it takes away loses its state;
      // the doors that stay keep theirs (opened or closed since, in play).
      if (last.doors) {
        const doors = doorsHere();
        const after = new Set(state.walls[scene.id].map((wall) => wall.id));
        for (const id of before) if (!after.has(id)) delete doors[id];
        for (const id of after) if (!before.has(id) && id in last.doors) doors[id] = last.doors[id];
      }
      state.masks[scene.id] = cleanMask(JSON.parse(last.mask));
      state.labels[scene.id] = restoreRows(last.labels, cleanLabel);
      state.lights[scene.id] = restoreRows(last.lights, cleanLight);
      state.regions[scene.id] = restoreRows(last.regions, cleanRegion);
      state.groups[scene.id] = restoreRows(last.groups, cleanGroup);
      state.tiles[scene.id] = restoreRows(last.tiles, cleanTile);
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
      changed({ editor: true });
      return last.label;
    },
    persisted: () => JSON.parse(JSON.stringify(state)),
    rawState: () => state,
    // The GM's private window closed: no scene.
    clearScene() {
      scene = null;
      visionCache.clear();
      lastMerged.clear();
    },
  };
}

module.exports = { createMapState, playerColor, geometryReady, FACTION_COLOR, randomArtPick };
