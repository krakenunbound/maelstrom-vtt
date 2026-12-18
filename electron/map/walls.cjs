// Host map walls, doors, windows, overlay alignment, and Map Studio geometry sync.
const crypto = require("crypto");
const doorKinds = require("../../shared/map/doors.mjs");
const { MAX_WALLS } = require("./savedMap.cjs");
const { text, num } = require("./values.cjs");
const { cleanLight } = require("./tokens.cjs");
const { cleanLabel } = require("./annotations.cjs");
const { cleanSettings, cleanFx, cleanVfxProp } = require("./layers.cjs");
const { cleanRegion, MAX_REGIONS, cleanMapSound, MAX_MAP_SOUNDS } = require("./regions.cjs");

// A wall the GM drew or imported: Foundry's senses (0 none, 10 limited, 20
// normal, 30 proximity, 40 distance), with FG's kinds.
const SENSES = [0, 10, 20, 30, 40];

// Walls an image may hold from Map Studio (unified with savedMap MAX_WALLS).
const MAX_WALLS_STUDIO = MAX_WALLS;

// Weather Map Studio can hold (krakenBridge.cjs TO_STUDIO_FX); any other kind stays as the table had it.
const STUDIO_WEATHER = new Set(["rain", "snow", "blizzard", "fog", "clouds", "water"]);

// The door a wall is part of (FG's door is one shape, its sides Kraken's wall
// lines: "fg-<door>-<n>", or an explicit group): one state, opened as one.
function doorGroup(wall) {
  if (typeof wall.group === "string" && wall.group) return wall.group;
  const match = /^(fg-.+)-\d+$/.exec(String(wall.id ?? ""));
  return match ? match[1] : wall.id;
}

const isWindowWall = (wall) => wall.kind === "window" || (wall.door === 1 && wall.sight === 0 && wall.move > 0);

function cleanWall(raw, geometry = null) {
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

function createMapWalls(ctx) {
  const {
    state,
    onDoor,
    onDoorClosed,
    getScene,
    getGeometry,
    cleanWallBound,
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
  } = ctx;

  return {
    // A secret door found (FG: the GM shows it): the players see it and use it as a door; hidden again on off.
    setFound(wallId, on, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM shows a secret door.");
      const wall = wallsHere().find((item) => item.id === wallId);
      if (!wall) throw new Error(`No door ${wallId}.`);
      // Every side of it (a door drawn as a box, or FG's door shape, is one door).
      const group = doorGroup(wall);
      for (const item of wallsHere())
        if (item === wall || doorGroup(item) === group) {
          if (on) item.found = true;
          else delete item.found;
        }
      changed();
      return { door: wallId, found: Boolean(on) };
    },
    // Sets a door's starting/default state (wall.ds: 0 closed, 1 open, 2 locked) for Module Playtest fixes,
    // separate from clicking a door during live play.
    setDoorDefault(wallId, wanted, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM changes a door's starting state.");
      const next = Number(wanted);
      if (![0, 1, 2].includes(next)) throw new Error("Starting state must be closed (0), open (1), or locked (2).");
      const wall = wallsHere().find((item) => item.id === wallId && (item.door > 0 || (item.toggle && item.toggle !== "none")));
      if (!wall) throw new Error(`No door ${wallId}.`);
      const group = doorGroup(wall);
      const doors = doorsHere();
      for (const item of wallsHere()) {
        if (item === wall || doorGroup(item) === group) {
          item.ds = next;
          delete doors[item.id];
        }
      }
      changed();
      return { door: wallId, defaultState: next };
    },
    // Opens, closes or locks a door. Players may open and close doors they can
    // see; they cannot unlock a locked door or use a secret one.
    // as: who opened it (a player's character, the GM's voice), for the chat line (onDoor).
    setDoor(wallId, wanted, seat, as = "") {
      const scene = getScene();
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
      if (wall.door > 0 && current === 1 && next === 0 && typeof onDoorClosed === "function") onDoorClosed(wall, seat);
      return next;
    },
    // What a door or window is made of (doors: wood, metal, rusty, oiled, grate; windows: hinged, sliding, shutters; "" plain): every side of it.
    setDoorKind(wallId, kind, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM sets what a door or window is made of.");
      if (!getScene()) throw new Error("No scene is open.");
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
        list[index] = cleanWallBound({ ...rest, ...(wanted ? { doorKind: wanted } : {}) });
        sides += 1;
      });
      changed({ editor: true });
      return { id: wallId, kind: wanted, sides };
    },
    // The GM's own open and close sounds for a door or window (a library sound id or folder each; "" its kind's): every side of it.
    setDoorSounds(wallId, wanted, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM sets a door's sounds.");
      if (!getScene()) throw new Error("No scene is open.");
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
        list[index] = cleanWallBound({ ...rest, ...(next ? { doorSounds: next } : {}) });
        sides += 1;
      });
      changed({ editor: true });
      return { id: wallId, sounds: next ?? { open: "", close: "" }, sides };
    },
    // Walls (the GM's map editor): drawn as chains of segments, changed, removed, undone.
    walls: () => wallsHere(),
    // Map Studio (electron/studio/krakenBridge.cjs): the open image's master as
    // the editor needs it, and the editor's work written back into it. The
    // walls, lights and weather replace the image's own; tokens, labels, paint
    // and image layers made in Kraken stay.
    studioView(of = null) {
      const scene = getScene();
      // A map's master by its scene (one of the campaign's own maps), open anywhere or not; grid: the whole
      // grid as the GM set it (Map Studio opens with it: the table's grid is the truth).
      if (of && of.id !== scene?.id) return { scene: of, grid: fullGrid(of), walls: state.walls[of.id] ?? [], lights: state.lights[of.id] ?? [], fx: state.fx[of.id] ?? [], vfxProps: state.vfxProps[of.id] ?? [], regions: state.regions[of.id] ?? [], sounds: state.sounds[of.id] ?? [], studio: state.studio[of.id] ?? null };
      if (!scene) return null;
      return { scene, grid: fullGrid(scene), walls: wallsHere(), lights: lightsHere(), fx: fxHere(), vfxProps: vfxPropsHere(), regions: regionsHere(), sounds: soundsHere(), studio: state.studio[scene.id] ?? null };
    },
    // picture: the painted picture; false: Map Studio paints nothing now (the base picture again); null: unchanged.
    // grid: the square size and offset Map Studio lined up with the picture.
    fromStudio({ walls = [], lights = [], fx = [], vfxProps = null, regions = null, sounds = null, project = null, picture = null, of = null, grid = null, darkness = null }) {
      const scene = getScene();
      // Into the open scene, or (of) a map's master that is not open now: the same master wherever it is shown.
      const open = scene;
      const target = of ?? scene;
      if (!target) throw new Error("No scene is open.");
      // What the table knows of a wall that Map Studio does not (found, grouped, switched off) stays with its id.
      const oldWalls = new Map((state.walls[target.id] ?? []).map((wall) => [wall.id, wall]));
      state.walls[target.id] = walls
        .map(cleanWallBound)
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
          const changedKeys = Object.fromEntries(keys.filter((key) => String(next[key] ?? "") !== String(now[key] ?? "")).map((key) => [key, next[key]]));
          state.settings[target.id] = cleanSettings({ ...old, grid: { ...(old.grid ?? {}), ...changedKeys } });
        }
      }
      if (open && open.id === target.id) liveScene();
      changed({ editor: true });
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
      const scene = getScene();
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
        const wall = cleanWallBound({ ...fields, x1: points[i], y1: points[i + 1], x2: points[i + 2], y2: points[i + 3] });
        if (wall) {
          list.push(wall);
          made.push(wall);
        }
      }
      if (made.length) delete state.wallsCleared[scene.id];
      changed({ editor: true });
      return made;
    },
    updateWalls(ids, patch, seat) {
      const geometry = getGeometry();
      if (seat.role !== "dm") throw new Error("Only the GM can change walls.");
      const list = wallsHere();
      const wanted = new Set(ids);
      const found = list.filter((wall) => wanted.has(wall.id));
      if (found.length === 0) throw new Error("No such wall.");
      remember("change walls");
      // A new kind brings its senses unless they are given too.
      const fromKind = patch.kind && geometry?.WALL_KINDS?.[patch.kind] ? { ...geometry.WALL_KINDS[patch.kind], toggle: geometry.WALL_KINDS[patch.kind].toggle ?? "none" } : {};
      for (const wall of found) {
        const cleaned = cleanWallBound({ ...wall, ...fromKind, ...patch, id: wall.id });
        if (cleaned) list[list.indexOf(wall)] = cleaned;
      }
      changed({ editor: true });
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
      for (const wall of found) {
        const cleaned = cleanWallBound({ ...wall, x1: wall.x1 + shift[0], y1: wall.y1 + shift[1], x2: wall.x2 + shift[0], y2: wall.y2 + shift[1] });
        if (cleaned) list[list.indexOf(wall)] = cleaned;
      }
      changed({ editor: true });
      return list.filter((wall) => wanted.has(wall.id));
    },
    // The map editor's Select tool: any mix of walls, lights, regions, pins and text, and effects'
    // painted areas moved together by dx, dy (scene pixels), as one undo step. The map picture stays.
    // picks: { walls, lights, regions, labels, fx } (arrays of ids; any may be left out).
    moveItems(picks, dx, dy, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can move things on the map.");
      if (!getScene()) throw new Error("No scene is open.");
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
      for (const wall of walls) replace(wallList, wall, cleanWallBound({ ...wall, x1: wall.x1 + sx, y1: wall.y1 + sy, x2: wall.x2 + sx, y2: wall.y2 + sy }));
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
      changed({ editor: true });
      return { moved };
    },
    // Shift all walls and optionally lights, regions, and map labels/pins together to re-align an offset map overlay.
    shiftOverlay(dx, dy, options, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can shift map overlays.");
      if (!getScene()) throw new Error("No scene is open.");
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
          const cleaned = cleanWallBound({ ...w, x1: w.x1 + sx, y1: w.y1 + sy, x2: w.x2 + sx, y2: w.y2 + sy });
          if (cleaned) walls[i] = cleaned;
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
      changed({ editor: true });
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
        const clean = cleanWallBound(next);
        if (clean) list[list.indexOf(wall)] = clean;
      }
      changed({ editor: true });
      return touched.map((wall) => list.find((item) => item.id === wall.id)).filter(Boolean);
    },
    removeWalls(ids, seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM can remove walls.");
      const wanted = new Set(ids);
      const list = wallsHere();
      if (!list.some((wall) => wanted.has(wall.id))) throw new Error("No such wall.");
      remember("remove walls");
      state.walls[scene.id] = list.filter((wall) => !wanted.has(wall.id));
      if (state.walls[scene.id].length === 0) state.wallsCleared[scene.id] = true;
      for (const id of wanted) delete doorsHere()[id];
      liveScene();
      changed({ editor: true });
    },
    clearWalls(seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM can clear the walls.");
      if (!scene) return;
      remember("clear walls");
      state.walls[scene.id] = [];
      state.wallsCleared[scene.id] = true;
      state.doors[scene.id] = {};
      liveScene();
      changed({ editor: true });
    },
    // Splits a wall at a point (FG's razor).
    splitWall(id, x, y, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change walls.");
      const list = wallsHere();
      const wall = list.find((item) => item.id === id);
      if (!wall) throw new Error("No such wall.");
      remember("split wall");
      const first = cleanWallBound({ ...wall, id: undefined, x2: x, y2: y });
      const second = cleanWallBound({ ...wall, id: undefined, x1: x, y1: y });
      if (!first || !second) throw new Error("Split it somewhere along the wall.");
      list.splice(list.indexOf(wall), 1, first, second);
      changed({ editor: true });
      return [first, second];
    },
    // Foundry's Close all doors: every door and window shut (locks kept).
    closeDoors(seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can close every door.");
      const doors = doorsHere();
      for (const wall of wallsHere()) if (wall.door > 0 || (wall.toggle && wall.toggle !== "none")) doors[wall.id] = (wall.id in doors ? doors[wall.id] : wall.ds) === 2 ? 2 : 0;
      changed();
    },
  };
}

module.exports = { doorGroup, isWindowWall, cleanWall, createMapWalls };
