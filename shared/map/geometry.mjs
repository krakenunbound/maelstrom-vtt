// Map rules shared by the host and the browser: the grid, token footprints,
// distances, walls that stop movement, and line of sight. Positions are world
// coordinates (Foundry's padded scene origin); a token's x, y is its centre.

// The picture starts at the padded scene origin (see src/foundry/geometry.ts sceneFrame).
export function sceneOrigin(scene) {
  const size = gridSize(scene);
  return {
    x: Math.ceil(scene.padding * scene.width * (1 / size)) * size,
    y: Math.ceil(scene.padding * scene.height * (1 / size)) * size,
  };
}

// The grid starts there too, moved by the GM's offset (FG's Adjust Position).
export function gridOrigin(scene) {
  const origin = sceneOrigin(scene);
  return { x: origin.x + (Number(scene?.grid?.offsetX) || 0), y: origin.y + (Number(scene?.grid?.offsetY) || 0) };
}

export function gridSize(scene) {
  const size = Number(scene?.grid?.size);
  return size > 0 ? size : 100;
}

// A square grid's cell height: grid.sizeY when the GM unlinked width and height
// (the Grid tab's Width x Height), else the width (square cells). Lights, sight
// and spell areas keep to the width's scale, so they stay round.
export function gridSizeY(scene) {
  const height = Number(scene?.grid?.sizeY);
  return height > 0 && gridKind(scene) === "square" ? height : gridSize(scene);
}

// The grid's kind from Foundry's type: 0 none, 1 square, 2-3 hex rows
// (pointy-topped), 4-5 hex columns (flat-topped).
export function gridKind(scene) {
  const type = Number(scene?.grid?.type ?? 1);
  if (type === 0) return "none";
  if (type === 2 || type === 3) return "hexrow";
  if (type === 4 || type === 5) return "hexcol";
  return "square";
}
const KIND_TYPE = { none: 0, square: 1, hexrow: 2, hexcol: 4 };

// The grid drawn over one square of the picture (the map editor's Grid draw
// tool, kraken_scene_settings grid.square): a box from one corner of a square to
// the opposite corner gives the square's size and where the grid's lines start,
// from the picture's top-left corner (`picture`, in the same pixels as the box).
// Linked (the default), squares stay square: a box nearly square averages its
// sides, else its longer side counts, and sizeY is null. Unlinked, the box is
// the cell: its width is size, its height sizeY. Null when the box is too small
// to be a square (under 10 px).
export function gridFromSquare(a, b, picture = { x: 0, y: 0 }, linked = true) {
  const width = Math.abs(b.x - a.x);
  const height = Math.abs(b.y - a.y);
  if (!(width >= 10 && height >= 10)) return null;
  const round = (value) => Math.min(1000, Math.round(value * 10) / 10);
  const size = round(linked ? (Math.abs(width - height) / Math.max(width, height) < 0.15 ? (width + height) / 2 : Math.max(width, height)) : width);
  const sizeY = linked ? null : round(height);
  const start = (value, cell) => Math.round((((value % cell) + cell) % cell) * 10) / 10;
  return { size, sizeY, offsetX: start(Math.min(a.x, b.x) - picture.x, size), offsetY: start(Math.min(a.y, b.y) - picture.y, sizeY ?? size) };
}

// The scene with the GM's grid settings over its own (FG's Grid tab: type,
// cell size, offset, colour, opacity, distance): what the rules and the map use.
export function withGrid(scene, settings) {
  if (!scene || !settings) return scene;
  const grid = { ...scene.grid };
  if (settings.type && KIND_TYPE[settings.type] !== undefined) grid.type = KIND_TYPE[settings.type];
  if (Number(settings.size) >= 10) grid.size = Number(settings.size);
  // Width x Height unlinked: the cell's own height; linked, square again.
  if (Number(settings.sizeY) >= 10) grid.sizeY = Number(settings.sizeY);
  else delete grid.sizeY;
  if (settings.offsetX != null) grid.offsetX = Number(settings.offsetX) || 0;
  if (settings.offsetY != null) grid.offsetY = Number(settings.offsetY) || 0;
  if (settings.color) grid.color = settings.color;
  if (settings.alpha != null) grid.alpha = Number(settings.alpha);
  if (Number(settings.distance) > 0) grid.distance = Number(settings.distance);
  if (settings.units) grid.units = settings.units;
  return { ...scene, grid };
}

// Hexes (size: the distance between neighbouring centres, flat side to flat
// side): the nearest centre, and hex steps between two points.
function hexAxes(scene) {
  const size = gridSize(scene);
  const radius = size / Math.sqrt(3);
  return { size, radius, columns: gridKind(scene) === "hexcol" };
}
function cubeRound(q, r) {
  let x = q;
  let z = r;
  let y = -x - z;
  let rx = Math.round(x);
  let ry = Math.round(y);
  let rz = Math.round(z);
  const dx = Math.abs(rx - x);
  const dy = Math.abs(ry - y);
  const dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { q: rx, r: rz };
}
export function hexOf(scene, x, y) {
  const { radius, columns } = hexAxes(scene);
  const origin = gridOrigin(scene);
  const px = x - origin.x;
  const py = y - origin.y;
  return columns ? cubeRound(((2 / 3) * px) / radius, ((-1 / 3) * px + (Math.sqrt(3) / 3) * py) / radius) : cubeRound(((Math.sqrt(3) / 3) * px - (1 / 3) * py) / radius, ((2 / 3) * py) / radius);
}
export function hexCenter(scene, q, r) {
  const { radius, columns } = hexAxes(scene);
  const origin = gridOrigin(scene);
  return columns ? { x: origin.x + radius * 1.5 * q, y: origin.y + radius * Math.sqrt(3) * (r + q / 2) } : { x: origin.x + radius * Math.sqrt(3) * (q + r / 2), y: origin.y + radius * 1.5 * r };
}
export function hexCorners(scene, q, r) {
  const { radius, columns } = hexAxes(scene);
  const c = hexCenter(scene, q, r);
  const out = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i + (columns ? 0 : 30));
    out.push(c.x + radius * Math.cos(angle), c.y + radius * Math.sin(angle));
  }
  return out;
}

/** @typedef {number | { w?: number, h?: number, squares?: number }} TokenSize */
// A token's footprint in squares, { w, h }: from a size in squares (square), or { w, h } (a cart 2 x 1, a long
// serpent 4 x 1), or a token ({ squares, w?, h? }).
/** @param {TokenSize | null | undefined} size @returns {{ w: number, h: number }} */
export function footprint(size) {
  if (size && typeof size === "object") {
    const n = Number(size.squares) > 0 ? Number(size.squares) : 1;
    return { w: Number(size.w) > 0 ? Number(size.w) : n, h: Number(size.h) > 0 ? Number(size.h) : n };
  }
  const n = Number(size) > 0 ? Number(size) : 1;
  return { w: n, h: n };
}

// The centre a token of `squares` squares (or a footprint { w, h }) snaps to when dropped at x, y: its footprint lines
// up with the grid, as FG and Foundry snap tokens. On a hex grid a size-2 token stands on the corner three hexes
// share (Foundry's), a size-1 or size-3 on a hex's centre (size 3: that hex and its ring).
/** @param {any} scene @param {number} x @param {number} y @param {TokenSize} [squares] */
export function snapCenter(scene, x, y, squares = 1) {
  const kind = gridKind(scene);
  const { w, h } = footprint(squares);
  if (kind === "hexrow" || kind === "hexcol") {
    const { q, r } = hexOf(scene, x, y);
    if (Math.max(w, h) === 2) {
      const corners = hexCorners(scene, q, r);
      let best = null;
      for (let i = 0; i < corners.length; i += 2) {
        const d = Math.hypot(corners[i] - x, corners[i + 1] - y);
        if (!best || d < best.d) best = { x: corners[i], y: corners[i + 1], d };
      }
      return { x: best.x, y: best.y };
    }
    return hexCenter(scene, q, r);
  }
  if (kind === "none") return { x, y };
  const size = gridSize(scene);
  const sizeY = gridSizeY(scene);
  const origin = gridOrigin(scene);
  const span = Math.max(1, w) * size;
  const spanY = Math.max(1, h) * sizeY;
  const left = Math.round((x - span / 2 - origin.x) / size) * size + origin.x;
  const top = Math.round((y - spanY / 2 - origin.y) / sizeY) * sizeY + origin.y;
  return { x: left + span / 2, y: top + spanY / 2 };
}

// Whether a wall that stops movement cuts through a token's rectangle (w x h squares) centred on at. Its edges are
// pulled in a tenth of a square, so a cart snapped beside a wall on a grid line is not stopped by it.
/** @param {any} scene @param {any[]} walls @param {any} doors @param {{x:number,y:number}} at @param {TokenSize} squares */
export function footprintBlocked(scene, walls, doors, at, squares) {
  const { w, h } = footprint(squares);
  const size = gridSize(scene);
  const sizeY = gridSizeY(scene);
  const inset = Math.min(size, sizeY) * 0.1;
  const hw = Math.max(1, (Math.max(1, w) * size) / 2 - inset);
  const hh = Math.max(1, (Math.max(1, h) * sizeY) / 2 - inset);
  const x0 = at.x - hw;
  const x1 = at.x + hw;
  const y0 = at.y - hh;
  const y1 = at.y + hh;
  const inside = (px, py) => px > x0 && px < x1 && py > y0 && py < y1;
  const edges = [
    [x0, y0, x1, y0],
    [x1, y0, x1, y1],
    [x1, y1, x0, y1],
    [x0, y1, x0, y0],
  ];
  for (const wall of walls) {
    if (!blocksMove(wall, doors)) continue;
    if (inside(wall.x1, wall.y1) || inside(wall.x2, wall.y2)) return true;
    if (edges.some(([ax, ay, bx, by]) => crossing(ax, ay, bx, by, wall.x1, wall.y1, wall.x2, wall.y2) !== null)) return true;
  }
  return false;
}

// Squares a creature of a given space (feet) fills, FG's calcTokenSpace:
// rounded up to a quarter square, never under a quarter.
export function tokenSquares(space, unitsPerSquare = 5) {
  const feet = Number(space);
  if (!(feet > 0) || !(unitsPerSquare > 0)) return 1;
  return Math.max(Math.ceil((feet / unitsPerSquare) * 4) / 4, 0.25);
}

// Distance from a to b in the scene's units. diagonal is FG's distance
// multiplier for a diagonal step (HRDD): 1 counts every square as one,
// 1.5 is the 5-10-5 variant, "raw" is a straight-line measure.
/** @param {any} scene @param {any} a @param {any} b @param {number | string} [diagonalIn] @param {any} [rest] */
export function gridDistance(scene, a, b, diagonalIn = 1) {
  const size = gridSize(scene);
  const per = Number(scene?.grid?.distance) > 0 ? Number(scene.grid.distance) : 5;
  const kind = gridKind(scene);
  // A gridless map measures a straight line.
  const diagonal = kind === "none" ? "raw" : diagonalIn;
  if ((kind === "hexrow" || kind === "hexcol") && diagonal !== "raw") {
    const from = hexOf(scene, a.x, a.y);
    const to = hexOf(scene, b.x, b.y);
    const steps = (Math.abs(from.q - to.q) + Math.abs(from.q + from.r - to.q - to.r) + Math.abs(from.r - to.r)) / 2;
    return Math.round(steps * per * 10) / 10;
  }
  const sizeY = gridSizeY(scene);
  const dx = Math.abs(Math.round((b.x - a.x) / size));
  const dy = Math.abs(Math.round((b.y - a.y) / sizeY));
  let squares;
  if (diagonal === "raw") squares = Math.hypot((b.x - a.x) / size, (b.y - a.y) / sizeY);
  else if (diagonal === 1.5) squares = Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2);
  else squares = Math.max(dx, dy);
  return Math.round(squares * per * 10) / 10;
}

// The diagonal rule as the table keeps it ("1", "1.5", "raw"): the value gridDistance takes.
export function diagonalRule(value) {
  if (value === "raw") return "raw";
  return Number(value) === 1.5 ? 1.5 : 1;
}

// A path's length, leg by leg, in the scene's units: points are [x, y, x, y,
// ...] (square centres), diagonal the rule. Under 1.5 the 5-10-5 count runs
// on across the legs (the second diagonal of the whole path costs double,
// whichever leg it is on), as FG and the d20 games count a turn's movement.
// costAt(x, y), if given, is what entering that square costs (difficult
// terrain 2, else 1); the walk then goes square by square.
/** @param {any} scene @param {number[]} points @param {number | string | unknown} [diagonal] @param {((x: number, y: number) => number) | null} [costAt] */
export function pathDistance(scene, points, diagonal = 1, costAt = null) {
  const rule = diagonalRule(diagonal);
  const size = gridSize(scene);
  const sizeY = gridSizeY(scene);
  const per = Number(scene?.grid?.distance) > 0 ? Number(scene.grid.distance) : 5;
  const kind = gridKind(scene);
  const hex = kind === "hexrow" || kind === "hexcol";
  const legs = [];
  let parity = 0;
  for (let index = 0; index + 3 < points.length; index += 2) {
    const a = { x: points[index], y: points[index + 1] };
    const b = { x: points[index + 2], y: points[index + 3] };
    let squares;
    if (hex || rule === "raw" || kind === "none") {
      // Hexes and a straight-line measure: the leg's own length; terrain sampled along it.
      const flat = gridDistance(scene, a, b, rule) / per;
      if (costAt && flat > 0) {
        const steps = Math.max(1, Math.round(flat));
        let cost = 0;
        for (let step = 1; step <= steps; step += 1) cost += Number(costAt(a.x + ((b.x - a.x) * step) / steps, a.y + ((b.y - a.y) * step) / steps)) || 1;
        squares = (flat * cost) / steps;
      } else squares = flat;
    } else {
      const dx = Math.round((b.x - a.x) / size);
      const dy = Math.round((b.y - a.y) / sizeY);
      const n = Math.max(Math.abs(dx), Math.abs(dy));
      squares = 0;
      let last = { col: 0, row: 0 };
      for (let step = 1; step <= n; step += 1) {
        const at = { col: Math.round((dx * step) / n), row: Math.round((dy * step) / n) };
        const diagonalStep = at.col !== last.col && at.row !== last.row;
        let cost = 1;
        if (diagonalStep && rule === 1.5) {
          cost = parity === 1 ? 2 : 1;
          parity = 1 - parity;
        }
        squares += cost * (costAt ? Number(costAt(a.x + at.col * size, a.y + at.row * sizeY)) || 1 : 1);
        last = at;
      }
    }
    legs.push(Math.round(squares * per * 10) / 10);
  }
  return { legs, total: Math.round(legs.reduce((sum, leg) => sum + leg, 0) * 10) / 10 };
}

// A distance with height in it (elevation in the scene's units, as FG's and
// Foundry's token elevation): the climb counts as a third axis, by the same rule.
/** @param {any} scene @param {any} a @param {any} b @param {number | string} [diagonal] @param {any} [rest] */
export function gridDistance3(scene, a, b, diagonal = 1, rise = 0) {
  const flat = gridDistance(scene, a, b, diagonal);
  const up = Math.abs(Number(rise) || 0);
  if (!up) return flat;
  // A gridless map measures a straight line, as gridDistance does.
  const rule = gridKind(scene) === "none" ? "raw" : diagonalRule(diagonal);
  const per = Number(scene?.grid?.distance) > 0 ? Number(scene.grid.distance) : 5;
  if (rule === "raw") return Math.round(Math.hypot(flat, up) * 10) / 10;
  const climb = Math.round(up / per);
  const across = Math.round(flat / per);
  // Rule 1: the longer of the two; 1.5: the shorter counts half again (5-10-5).
  const squares = rule === 1.5 ? Math.max(across, climb) + Math.floor(Math.min(across, climb) / 2) : Math.max(across, climb);
  return Math.round(squares * per * 10) / 10;
}

// Foundry wall senses: 0 none, 10 limited, 20 normal, 30 proximity, 40 distance.
// doorState: 0 closed, 1 open, 2 locked.
// A door, a window or a toggle wall (FG's toggleable) that is open now.
export function doorOpen(wall, doors) {
  if (!(wall.door > 0) && !(wall.toggle && wall.toggle !== "none")) return false;
  const state = doors && wall.id in doors ? doors[wall.id] : wall.ds;
  return state === 1;
}

// FG's hidden occluder: a wall toggled off blocks nothing.
const off = (wall, doors) => Boolean(wall.hidden) || doorOpen(wall, doors);

export function blocksMove(wall, doors) {
  return Number(wall.move) !== 0 && !off(wall, doors);
}

// Whether a wall can block a sense at all (Foundry: sense NONE never does, an
// open door never does; closed shutters block both sight and light). sense: "sight" (default) or "light".
export function blocksSight(wall, doors, sense = "sight") {
  if (off(wall, doors)) return false;
  if (wall.doorKind === "shutters") return true;
  return Number(wall[sense] ?? wall.sight) !== 0;
}

// The wall kinds the GM draws, FG's names with Foundry's senses (sight,
// light, sound, move: 0 none, 10 limited, 20 normal, 30 proximity; door: 1
// door, 2 secret). A window sees through (FG), or only close up (Foundry,
// windowStyle "proximity").
export const WALL_KINDS = {
  wall: { sight: 20, light: 20, sound: 20, move: 20, door: 0 },
  terrain: { sight: 10, light: 10, sound: 10, move: 20, door: 0 },
  door: { sight: 20, light: 20, sound: 20, move: 20, door: 1 },
  secret: { sight: 20, light: 20, sound: 20, move: 20, door: 2 },
  toggle: { sight: 20, light: 20, sound: 20, move: 20, door: 0, toggle: "gm" },
  window: { sight: 0, light: 0, sound: 20, move: 20, door: 0, toggle: "players" },
  illusion: { sight: 20, light: 20, sound: 0, move: 0, door: 0 },
  invisible: { sight: 0, light: 0, sound: 0, move: 20, door: 0 },
  ethereal: { sight: 20, light: 20, sound: 0, move: 0, door: 0 },
  shadow: { sight: 0, light: 20, sound: 0, move: 0, door: 0 },
};

// Foundry's Edge#orientPoint: which side of a -> b the point is on.
// 1 left, 2 right, 0 on the line.
function side(wall, point) {
  const orientation = (wall.y1 - point.y) * (wall.x2 - point.x) - (wall.x1 - point.x) * (wall.y2 - point.y);
  if (orientation === 0) return 0;
  return orientation < 0 ? 1 : 2;
}

function distanceToWall(point, wall) {
  return distanceToSegment(point.x, point.y, wall.x1, wall.y1, wall.x2, wall.y2);
}

// The walls that shape what a viewer at origin sees, as Foundry's clockwise
// sweep chooses them (_testEdgeInclusion): no sight-less walls or open doors,
// none collinear with the viewer, no one-way wall seen from its open side,
// and proximity / distance walls only when their threshold says so.
// Limited walls come back marked: sight passes the first and stops at the second.
export function sightEdges(origin, walls, doors, distancePixels = 1, externalRadius = 0, sense = "sight") {
  const edges = [];
  for (const wall of walls) {
    if (!blocksSight(wall, doors, sense)) continue;
    const where = side(wall, origin);
    if (!where) continue;
    if (wall.dir && where === Number(wall.dir)) continue;
    const sight = Number(wall[sense] ?? wall.sight);
    if (sight >= 30 && wall.threshold > 0) {
      const reach = wall.threshold * distancePixels;
      const d = distanceToWall(origin, wall);
      if (sight === 30 ? Math.max(d - externalRadius, 0) < reach : d + externalRadius > reach) continue;
    }
    edges.push({ x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2, limited: sight === 10 });
  }
  return edges;
}

// Where along a -> b (0..1) it first crosses segment c -> d, or null. A ray
// aimed at a wall's end counts as hitting it: without the slack (END_SLACK of
// the wall's length) floating point can put a corner just off both walls that
// meet there, and the ray runs on through the corner (a spike out of the room).
const END_SLACK = 1e-7;
function crossing(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qx = cx - ax;
  const qy = cy - ay;
  const t = (qx * sy - qy * sx) / denom;
  const u = (qx * ry - qy * rx) / denom;
  if (t < 0 || t > 1 || u < -END_SLACK || u > 1 + END_SLACK) return null;
  return t;
}

// The first wall that stops a token moving in a straight line, as a fraction of the move.
export function firstBlock(walls, doors, from, to) {
  let best = null;
  for (const wall of walls) {
    if (!blocksMove(wall, doors)) continue;
    const t = crossing(from.x, from.y, to.x, to.y, wall.x1, wall.y1, wall.x2, wall.y2);
    if (t !== null && t > 1e-6 && (best === null || t < best)) best = t;
  }
  return best;
}

// How many walls that stop sound stand between two points (Foundry's sound
// sense; an open door stops nothing): a placed sound is muffled through them.
export function soundWalls(walls, doors, from, to) {
  let count = 0;
  for (const wall of walls) {
    if (!blocksSight(wall, doors, "sound")) continue;
    const t = crossing(from.x, from.y, to.x, to.y, wall.x1, wall.y1, wall.x2, wall.y2);
    if (t !== null && t > 1e-6 && t < 1 - 1e-6) count += 1;
  }
  return count;
}

// A move on a square grid as it is walked: square by square from one centre to another, round the walls and closed
// doors in the way (never cutting a corner past a wall), counted by the table's diagonal rule (1: every square 5 ft;
// 1.5: every second diagonal 10 ft) and costAt(x, y) for difficult ground. The shortest such walk (A*), as square
// centres, first and last included; null when no walk reaches it (or it is not a square grid). limit: squares tried.
/** @param {any} scene @param {any[]} walls @param {any} doors @param {{x:number,y:number}} from @param {{x:number,y:number}} to @param {{ diagonal?: unknown, costAt?: ((x: number, y: number) => number) | null, limit?: number }} [options] */
export function routeSquares(scene, walls, doors, from, to, { diagonal = 1, costAt = null, limit = 6000 } = {}) {
  if (gridKind(scene) !== "square") return null;
  const rule = diagonalRule(diagonal);
  const size = gridSize(scene);
  const sizeY = gridSizeY(scene);
  const origin = gridOrigin(scene);
  const cellOf = (point) => ({ col: Math.floor((point.x - origin.x) / size), row: Math.floor((point.y - origin.y) / sizeY) });
  const centre = (col, row) => ({ x: origin.x + (col + 0.5) * size, y: origin.y + (row + 0.5) * sizeY });
  const a = cellOf(from);
  const b = cellOf(to);
  if (a.col === b.col && a.row === b.row) return [centre(a.col, a.row)];
  const moving = walls.filter((wall) => blocksMove(wall, doors));
  const open = new Map();
  const clear = (c1, r1, c2, r2) => {
    const key = c1 < c2 || (c1 === c2 && r1 < r2) ? `${c1},${r1},${c2},${r2}` : `${c2},${r2},${c1},${r1}`;
    let free = open.get(key);
    if (free === undefined) {
      free = firstBlock(moving, doors, centre(c1, r1), centre(c2, r2)) === null;
      open.set(key, free);
    }
    return free;
  };
  // The walk's cost so far, in squares; under 1.5 which diagonal comes next (the state carries it).
  const heuristic = (col, row) => {
    const dx = Math.abs(col - b.col);
    const dy = Math.abs(row - b.row);
    return rule === 1.5 ? Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2) : Math.max(dx, dy);
  };
  const keyOf = (col, row, parity) => `${col},${row},${parity}`;
  const best = new Map([[keyOf(a.col, a.row, 0), 0]]);
  const came = new Map();
  const queue = [{ col: a.col, row: a.row, parity: 0, cost: 0, score: heuristic(a.col, a.row) }];
  // On the map's picture only (never round a wall by its far side off the map), and not wandering far.
  const pad = 40;
  const corner = sceneOrigin(scene);
  const picture = { minCol: Math.floor((corner.x - origin.x) / size), maxCol: Math.ceil((corner.x + Number(scene.width || 0) - origin.x) / size) - 1, minRow: Math.floor((corner.y - origin.y) / sizeY), maxRow: Math.ceil((corner.y + Number(scene.height || 0) - origin.y) / sizeY) - 1 };
  const box = {
    minCol: Math.max(picture.minCol, Math.min(a.col, b.col) - pad),
    maxCol: Math.min(picture.maxCol, Math.max(a.col, b.col) + pad),
    minRow: Math.max(picture.minRow, Math.min(a.row, b.row) - pad),
    maxRow: Math.min(picture.maxRow, Math.max(a.row, b.row) + pad),
  };
  if (b.col < box.minCol || b.col > box.maxCol || b.row < box.minRow || b.row > box.maxRow) return null;
  let tried = 0;
  while (queue.length && tried < limit) {
    // The cheapest by score (the queue stays small: a linear pick is quick enough for a drag).
    let at = 0;
    for (let index = 1; index < queue.length; index += 1) if (queue[index].score < queue[at].score || (queue[index].score === queue[at].score && queue[index].cost > queue[at].cost)) at = index;
    const node = queue[at];
    queue[at] = queue[queue.length - 1];
    queue.pop();
    const nodeKey = keyOf(node.col, node.row, node.parity);
    if (node.cost > (best.get(nodeKey) ?? Infinity)) continue;
    if (node.col === b.col && node.row === b.row) {
      const path = [];
      let key = nodeKey;
      while (key) {
        const [col, row] = key.split(",").map(Number);
        path.push(centre(col, row));
        key = came.get(key);
      }
      return path.reverse();
    }
    tried += 1;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        if (!dx && !dy) continue;
        const col = node.col + dx;
        const row = node.row + dy;
        if (col < box.minCol || col > box.maxCol || row < box.minRow || row > box.maxRow) continue;
        const diagonalStep = dx !== 0 && dy !== 0;
        if (!clear(node.col, node.row, col, row)) continue;
        // A diagonal does not squeeze past a wall's corner: both squares beside it are open to it too.
        if (diagonalStep && (!clear(node.col, node.row, col, node.row) || !clear(node.col, node.row, node.col, row) || !clear(col, node.row, col, row) || !clear(node.col, row, col, row))) continue;
        let step = 1;
        let parity = node.parity;
        if (diagonalStep && rule === 1.5) {
          step = parity === 1 ? 2 : 1;
          parity = 1 - parity;
        }
        const place = centre(col, row);
        // A hair more for a diagonal: of walks that count the same, the straighter one (no zigzag on screen).
        const cost = node.cost + step * (costAt ? Number(costAt(place.x, place.y)) || 1 : 1) + (diagonalStep ? 0.001 : 0);
        const key = keyOf(col, row, parity);
        if (cost >= (best.get(key) ?? Infinity)) continue;
        best.set(key, cost);
        came.set(key, nodeKey);
        queue.push({ col, row, parity, cost, score: cost + heuristic(col, row) });
      }
    }
  }
  return null;
}

// Where a dragged token ends up: its snapped drop point, or, when a wall is in
// the way, the last square before the wall along its path (its start when
// none is free). snap false keeps the exact point (Alt held).
// squares: its size, or its footprint { w, h } (a cart 2 x 1): then no wall may cut through its rectangle either.
/** @param {any} scene @param {any[]} walls @param {any} doors @param {{x:number,y:number}} from @param {{x:number,y:number}} to @param {TokenSize} [squares] @param {{ snap?: boolean, collide?: boolean }} [options] */
export function settleMove(scene, walls, doors, from, to, squares = 1, { snap = true, collide = true } = {}) {
  const place = (point) => (snap ? snapCenter(scene, point.x, point.y, squares) : point);
  const rect = squares && typeof squares === "object";
  const clear = (point) => firstBlock(walls, doors, from, point) === null && !(rect && footprintBlocked(scene, walls, doors, point, squares));
  const target = place(to);
  if (!collide || clear(target)) return { ...target, blocked: false };
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.min(gridSize(scene), gridSizeY(scene)) / 4;
  for (let along = length; along > 0; along -= step) {
    const f = along / length;
    const candidate = place({ x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f });
    if (clear(candidate)) return { ...candidate, blocked: true };
  }
  return { x: from.x, y: from.y, blocked: true };
}

// The area a viewer at origin can see: a polygon [x0, y0, x1, y1, ...] bounded
// by the walls that block sight and the rectangle bounds {x, y, width, height}
// (Foundry clips sight to the scene rectangle, not its padding).
// distancePixels: pixels per scene unit, for wall thresholds; externalRadius:
// the viewer's own radius (half a token), as Foundry's token vision uses.
export function visibilityPolygon(origin, walls, doors, bounds, distancePixels = 1, externalRadius = 0, sense = "sight", radius = 0, cone = null) {
  let { x: bx, y: by, width: bw, height: bh } = bounds;
  // Outside the scene's rectangle (a token parked beside the map, in its padding) sees nothing: the
  // rays would run round the outside of the box and close over the whole map, walls and all.
  if (!(origin.x >= bx && origin.x <= bx + bw && origin.y >= by && origin.y <= by + bh)) return [];
  // A light reaches only so far: its square around it, inside the scene.
  if (radius > 0) {
    const left = Math.max(bx, origin.x - radius);
    const top = Math.max(by, origin.y - radius);
    const right = Math.min(bx + bw, origin.x + radius);
    const bottom = Math.min(by + bh, origin.y + radius);
    if (right > left && bottom > top) {
      bx = left;
      by = top;
      bw = right - left;
      bh = bottom - top;
    }
  }
  const segments = [];
  segments.push([bx, by, bx + bw, by, false], [bx + bw, by, bx + bw, by + bh, false], [bx + bw, by + bh, bx, by + bh, false], [bx, by + bh, bx, by, false]);
  const inBox = (x1, y1, x2, y2) => !(Math.max(x1, x2) < bx || Math.min(x1, x2) > bx + bw || Math.max(y1, y2) < by || Math.min(y1, y2) > by + bh);
  for (const edge of sightEdges(origin, walls, doors, distancePixels, externalRadius, sense)) if (inBox(edge.x1, edge.y1, edge.x2, edge.y2)) segments.push([edge.x1, edge.y1, edge.x2, edge.y2, edge.limited]);
  const anyLimited = segments.some((segment) => segment[4]);
  // Each corner once (chained walls share their ends), three rays round it.
  const angles = [];
  const corners = new Set();
  for (const [x1, y1, x2, y2] of segments) {
    for (const [px, py] of [
      [x1, y1],
      [x2, y2],
    ]) {
      const key = `${Math.round(px * 4)},${Math.round(py * 4)}`;
      if (corners.has(key)) continue;
      corners.add(key);
      const angle = Math.atan2(py - origin.y, px - origin.x);
      angles.push(angle - 1e-4, angle, angle + 1e-4);
    }
  }
  angles.sort((a, b) => a - b);
  // A cone (FG's light angle and rotation): only the rays inside it, from its
  // first edge round to its last, and the light itself as the first point.
  let rays = angles;
  if (cone && cone.angle < 360) {
    const start = cone.from;
    const span = (cone.angle * Math.PI) / 180;
    const rel = (angle) => ((angle - start) % (Math.PI * 2) + Math.PI * 4) % (Math.PI * 2);
    // Add intermediate arc rays every ~15° so wide beams (bullseye lantern, flashlight, headlamp) keep a true circular outer arc in open space.
    const steps = Math.max(2, Math.ceil(cone.angle / 15));
    const arcRays = [];
    for (let i = 1; i < steps; i += 1) arcRays.push(start + (span * i) / steps);
    const inner = [...angles.filter((angle) => rel(angle) > 1e-6 && rel(angle) < span - 1e-6), ...arcRays].sort((a, b) => rel(a) - rel(b));
    rays = [start, ...inner, start + span];
  }
  const reach = (bw + bh) * 4;
  // Many walls: a grid of cells over the area, each listing the walls in it,
  // so a ray tests only the walls in the cells it crosses.
  const many = segments.length > 120;
  const cells = Math.max(8, Math.min(96, Math.round(Math.sqrt(segments.length) * 1.5)));
  const cw = bw / cells;
  const ch = bh / cells;
  const grid = many ? Array.from({ length: cells * cells }, () => []) : null;
  if (grid) {
    segments.forEach((segment, index) => {
      const [x1, y1, x2, y2] = segment;
      // A hair wider, so a wall ending on a cell's edge is listed in the cells on both sides.
      const px = cw * 1e-6;
      const py = ch * 1e-6;
      const c0 = Math.max(0, Math.min(cells - 1, Math.floor((Math.min(x1, x2) - px - bx) / cw)));
      const c1 = Math.max(0, Math.min(cells - 1, Math.floor((Math.max(x1, x2) + px - bx) / cw)));
      const r0 = Math.max(0, Math.min(cells - 1, Math.floor((Math.min(y1, y2) - py - by) / ch)));
      const r1 = Math.max(0, Math.min(cells - 1, Math.floor((Math.max(y1, y2) + py - by) / ch)));
      for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) grid[r * cells + c].push(index);
    });
  }
  const stamp = new Int32Array(segments.length);
  let ray = 0;
  const points = cone && cone.angle < 360 ? [Math.round(origin.x), Math.round(origin.y)] : [];
  let last = NaN;
  for (const angle of rays) {
    if (Math.abs(angle - last) < 1e-7) continue;
    last = angle;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const ex = origin.x + dx * reach;
    const ey = origin.y + dy * reach;
    let nearest = 1;
    let lim1 = Infinity;
    let lim2 = Infinity;
    const test = (index) => {
      const [x1, y1, x2, y2, isLimited] = segments[index];
      const t = crossing(origin.x, origin.y, ex, ey, x1, y1, x2, y2);
      if (t === null) return;
      if (isLimited) {
        if (t < lim1) {
          lim2 = lim1;
          lim1 = t;
        } else if (t < lim2) {
          lim2 = t;
        }
      } else if (t < nearest) nearest = t;
    };
    if (!grid) for (let index = 0; index < segments.length; index += 1) test(index);
    else {
      // Amanatides & Woo: walk the cells along the ray, nearest first.
      ray += 1;
      let c = Math.max(0, Math.min(cells - 1, Math.floor((origin.x - bx) / cw)));
      let r = Math.max(0, Math.min(cells - 1, Math.floor((origin.y - by) / ch)));
      const stepC = dx > 0 ? 1 : -1;
      const stepR = dy > 0 ? 1 : -1;
      const tDeltaC = dx !== 0 ? Math.abs(cw / (dx * reach)) : Infinity;
      const tDeltaR = dy !== 0 ? Math.abs(ch / (dy * reach)) : Infinity;
      let tMaxC = dx !== 0 ? (bx + (c + (dx > 0 ? 1 : 0)) * cw - origin.x) / (dx * reach) : Infinity;
      let tMaxR = dy !== 0 ? (by + (r + (dy > 0 ? 1 : 0)) * ch - origin.y) / (dy * reach) : Infinity;
      for (let guard = 0; guard < cells * 2 + 4; guard += 1) {
        for (const index of grid[r * cells + c]) {
          if (stamp[index] === ray) continue;
          stamp[index] = ray;
          test(index);
        }
        const leave = Math.min(tMaxC, tMaxR);
        if (Math.min(nearest, lim2) <= leave) break;
        if (tMaxC < tMaxR) {
          c += stepC;
          tMaxC += tDeltaC;
        } else {
          r += stepR;
          tMaxR += tDeltaR;
        }
        if (c < 0 || r < 0 || c >= cells || r >= cells) break;
      }
    }
    if (lim2 < nearest) nearest = lim2;
    points.push(Math.round(origin.x + (ex - origin.x) * nearest), Math.round(origin.y + (ey - origin.y) * nearest));
  }
  return points;
}

// What a viewer at origin sees on a scene: clipped to the scene rectangle,
// with wall thresholds in the scene's units.
export function sceneSight(scene, origin, doors, externalRadius = 0, sense = "sight", radius = 0, cone = null) {
  const offset = sceneOrigin(scene);
  const per = Number(scene?.grid?.distance) > 0 ? Number(scene.grid.distance) : 5;
  return visibilityPolygon(origin, scene.walls ?? [], doors, { x: offset.x, y: offset.y, width: scene.width, height: scene.height }, gridSize(scene) / per, externalRadius, sense, radius, cone);
}

export function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
    const xi = polygon[i];
    const yi = polygon[i + 1];
    const xj = polygon[j];
    const yj = polygon[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Whether two polygons [x0, y0, ...] overlap by more than a touch: a corner
// of one inside the other (more than `margin` from its sides), or two of
// their sides crossing properly. Polygons that only share a wall line (two
// rooms either side of it) do not overlap. Two that are the same outline do
// not either: test a point known inside one (a light's own place) as well.
export function polygonsOverlap(a, b, margin = 1) {
  if (!a || !b || a.length < 6 || b.length < 6) return false;
  const box = (p) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      if (p[i] < x0) x0 = p[i];
      if (p[i] > x1) x1 = p[i];
      if (p[i + 1] < y0) y0 = p[i + 1];
      if (p[i + 1] > y1) y1 = p[i + 1];
    }
    return [x0, y0, x1, y1];
  };
  const ba = box(a);
  const bb = box(b);
  if (ba[2] < bb[0] || bb[2] < ba[0] || ba[3] < bb[1] || bb[3] < ba[1]) return false;
  const deepIn = (x, y, polygon) => {
    if (!pointInPolygon(x, y, polygon)) return false;
    for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) if (distanceToSegment(x, y, polygon[j], polygon[j + 1], polygon[i], polygon[i + 1]) <= margin) return false;
    return true;
  };
  for (let i = 0; i < a.length; i += 2) if (deepIn(a[i], a[i + 1], b)) return true;
  for (let i = 0; i < b.length; i += 2) if (deepIn(b[i], b[i + 1], a)) return true;
  for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
    for (let k = 0, l = b.length - 2; k < b.length; l = k, k += 2) {
      if (properCrossing(a[j], a[j + 1], a[i], a[i + 1], b[l], b[l + 1], b[k], b[k + 1])) return true;
    }
  }
  return false;
}
// Two segments crossing in both their middles (not at an end, not along each other).
function properCrossing(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return false;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / denom;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / denom;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

// Whether any of these polygons shows point x, y. A point on a polygon's
// edge (a door in the wall that bounds the view) counts within `slack`.
export function seen(x, y, polygons, slack = 0) {
  for (const polygon of polygons) {
    if (pointInPolygon(x, y, polygon)) return true;
    if (slack > 0) {
      // A distant edge cannot touch the token's sight tolerance. Keep the
      // original distance test on every candidate, including the boundary.
      const left = x - slack, right = x + slack, top = y - slack, bottom = y + slack;
      for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
        const ax = polygon[j], bx = polygon[i];
        if ((ax < left && bx < left) || (ax > right && bx > right)) continue;
        const ay = polygon[j + 1], by = polygon[i + 1];
        if ((ay < top && by < top) || (ay > bottom && by > bottom)) continue;
        if (distanceToSegment(x, y, ax, ay, bx, by) <= slack) return true;
      }
    }
  }
  return false;
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = dx * dx + dy * dy;
  const t = length > 0 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / length)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// SiegeCore's health status (onHealthStatus): dead at -10 current hit points,
// dying at -7, unconscious at 0, else CoreRPG's wounded / heavy by percent.
// The token dot colour follows CoreRPG's token health gradient.
// display: FG's wound categories (simple: Wounded, Heavy; detailed: Light, Moderate, Heavy, Critical at each
// quarter) and its health colours (gradient, or tiered: one colour a category).
export function healthStatus(total, wounds, { dead = -10, dying = -7 } = {}, { categories = "simple", colors = "gradient" } = {}) {
  const hp = Number(total) || 0;
  const hurt = Number(wounds) || 0;
  const percent = hp > 0 ? Math.min(Math.max(hurt / hp, 0), 1) : 0;
  let status;
  if (hurt <= 0) status = "Healthy";
  else if (hp <= 0) status = "Dead";
  else if (hp - hurt <= dead) status = "Dead";
  else if (hp - hurt <= dying) status = "Dying";
  else if (hp - hurt <= 0) status = "Unconscious";
  else if (categories === "detailed") status = percent >= 0.75 ? "Critical" : percent >= 0.5 ? "Heavy" : percent >= 0.25 ? "Moderate" : "Light";
  else status = percent >= 0.5 ? "Heavy" : "Wounded";
  return { status, percent, color: colors === "tiered" ? TIER_COLOR[status] ?? healthColor(status, percent) : healthColor(status, percent) };
}
// FG's tiered token health colours, one a category.
const TIER_COLOR = { Healthy: "#00C000", Wounded: "#80C000", Light: "#80C000", Moderate: "#FFC000", Heavy: "#FF6000", Critical: "#FF0000", Dead: "#404040", Dying: "#404040", Unconscious: "#6C2DC7" };

const STATUS_COLOR = { Dead: "#404040", Dying: "#404040", Unconscious: "#6C2DC7" };

function healthColor(status, percent) {
  if (STATUS_COLOR[status]) return STATUS_COLOR[status];
  if (percent >= 1) return "#C0C0C0";
  if (percent <= 0) return "#00C000";
  const top = [0, 192, 0];
  const mid = [255, 192, 0];
  const bottom = [255, 0, 0];
  const [from, to, grade] = percent >= 0.5 ? [mid, bottom, (percent - 0.5) * 2] : [top, mid, percent * 2];
  const channel = (i) => Math.floor(to[i] * grade + from[i] * (1 - grade) + 0.5);
  return `#${[0, 1, 2].map((i) => channel(i).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

// --- Light and darkness -------------------------------------------------------
// Darkness at or above this level (0 day .. 1 pitch black), players see only
// lit areas and what their darkvision reaches.
export const NEEDS_LIGHT = 0.5;

// CoreRPG's token light presets (VisionManager), bright and dim in squares.
// Colours are warmer than CoreRPG's near-white so flame reads as flame.
export const LIGHT_PRESETS = {
  candle: { name: "Candle", bright: 1, dim: 2, color: "#FFBD63", intensity: 40, falloff: 75, dimFalloff: 80, animation: "flicker", speed: 0.6 },
  lamp: { name: "Lamp", bright: 3, dim: 9, color: "#FFB054", intensity: 55, falloff: 65, dimFalloff: 75, animation: "flicker", speed: 0.35 },
  torch: { name: "Torch", bright: 4, dim: 8, color: "#FF9B3D", intensity: 62, falloff: 60, dimFalloff: 65, animation: "torch", speed: 0.45 },
  campfire: { name: "Campfire", bright: 4, dim: 8, color: "#FFA856", intensity: 70, falloff: 55, dimFalloff: 65, animation: "torch", speed: 0.5 },
  lantern: { name: "Lantern", bright: 6, dim: 12, color: "#FFCA7A", intensity: 76, falloff: 45, dimFalloff: 60 },
  bullseye: { name: "Bullseye lantern", bright: 12, dim: 24, color: "#FFD690", intensity: 84, falloff: 35, dimFalloff: 55, angle: 60 },
  lighthouse: { name: "Lighthouse beam", bright: 16, dim: 28, color: "#FFF2C8", intensity: 95, falloff: 25, dimFalloff: 50, angle: 35, animation: "sweep", speed: 0.35 },
  light: { name: "Light spell", bright: 4, dim: 8, color: "#EBF0FF", intensity: 80, falloff: 35, dimFalloff: 55 },
};

// How far a character sees in complete darkness, in feet, from its senses line: Darkvision and C&C's Deepvision
// ("in shades of gray", PHB), and AD&D's Infravision (heat, no colour). "Darkvision 60 ft.", "Darkvision (60 ft.)"
// and "Darkvision: 60" alike. 0 for none.
export function sensesRange(senses) {
  const text = String(senses ?? "").toLowerCase();
  let best = 0;
  for (const match of text.matchAll(/(darkvision|deepvision|infravision)\s*(?:\(|:)?\s*(\d+)/g)) best = Math.max(best, Number(match[2]));
  return best;
}

// Every sense in a senses line, in feet (0: none), as the d20 games write
// them ("Darkvision 60 ft., Blindsight 10 ft., passive Perception 12"):
// darkvision (C&C's deepvision too) sees in the dark; blindsight perceives
// what is near without sight; tremorsense feels what touches the ground;
// truesight and the warlock's Devil's Sight (120 ft) see in magical darkness.
export function parseSenses(senses) {
  // A curly apostrophe (Devil’s Sight, as books print it) reads as a straight one.
  const text = String(senses ?? "").toLowerCase().replace(/[‘’]/g, "'");
  const range = (pattern) => {
    let best = 0;
    for (const match of text.matchAll(pattern)) best = Math.max(best, Number(match[1]) || 0);
    return best;
  };
  return {
    darkvision: sensesRange(text),
    blindsight: range(/(?:blindsight|blindsense)\s*(?:\(|:)?\s*(\d+)/g),
    tremorsense: range(/tremorsense\s*(?:\(|:)?\s*(\d+)/g),
    truesight: range(/truesight\s*(?:\(|:)?\s*(\d+)/g),
    devilsight: /devil'?s sight/.test(text) ? Math.max(120, range(/devil'?s sight\s*(\d+)/g)) : 0,
  };
}

// --- Explored areas (fog of war) ----------------------------------------------
// The areas a player has seen, with new views added: one already known (the
// same, or inside one known) adds nothing, and known ones inside a new one give
// way to it, so a long crawl keeps every room; only past the cap do the oldest
// go. Returns the same array when nothing was added. The host keeps these.
export const EXPLORED_CAP = 400;
function polygonKey(points) {
  let hash = 0;
  for (const value of points) hash = (hash * 31 + Math.round(value)) | 0;
  return `${points.length}:${hash}`;
}
function polygonBox(points) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let index = 0; index + 1 < points.length; index += 2) {
    x0 = Math.min(x0, points[index]);
    x1 = Math.max(x1, points[index]);
    y0 = Math.min(y0, points[index + 1]);
    y1 = Math.max(y1, points[index + 1]);
  }
  return [x0, y0, x1, y1];
}
function polygonInside(inner, innerBox, outer, outerBox) {
  if (innerBox[0] < outerBox[0] || innerBox[1] < outerBox[1] || innerBox[2] > outerBox[2] || innerBox[3] > outerBox[3]) return false;
  for (let index = 0; index + 1 < inner.length; index += 2) if (!pointInPolygon(inner[index], inner[index + 1], outer)) return false;
  return true;
}
const boxCache = new WeakMap();
function cachedPolygonBox(points) {
  let box = boxCache.get(points);
  if (!box) {
    box = polygonBox(points);
    boxCache.set(points, box);
  }
  return box;
}
export function mergeExplored(known, views) {
  let out = known;
  const keys = new Set(known.map(polygonKey));
  for (const raw of views) {
    if (!Array.isArray(raw) || raw.length < 6) continue;
    // Kept to whole pixels: a campaign holds many of them.
    const view = raw.map((value) => Math.round(value));
    // Compare whole polygons: a door opened from the same spot gives a view
    // that starts like the old one but reaches further.
    const key = polygonKey(view);
    if (keys.has(key)) continue;
    const box = cachedPolygonBox(view);
    const boxes = out.map(cachedPolygonBox);
    if (out.some((item, index) => polygonInside(view, box, item, boxes[index]))) continue;
    out = [...out.filter((item, index) => !polygonInside(item, boxes[index], view, box)), view];
    keys.add(key);
  }
  if (out.length > EXPLORED_CAP) out = out.slice(out.length - EXPLORED_CAP);
  return out;
}

// Twilight Vision (elves, PHB): colour and detail under starlight, moonlight
// or torchlight, but no sight in complete darkness.
export function hasTwilightVision(senses) {
  return /twilight vision|low-light vision/i.test(String(senses ?? ""));
}

// Shared beam predicate: inside radius, directional beam cone (if angle < 360), and line-of-sight polygon.
function inLightBeam(x, y, light, radius) {
  if (!(radius > 0)) return false;
  const dx = x - light.x;
  const dy = y - light.y;
  const dist = Math.hypot(dx, dy);
  if (dist > radius) return false;
  if (dist > 1e-6 && light.angle != null && light.angle < 360) {
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const rot = Number(light.rotation) || 0;
    const diff = Math.abs((((deg - rot) % 360) + 540) % 360 - 180);
    if (diff > light.angle / 2) return false;
  }
  return !light.polygon || pointInPolygon(x, y, light.polygon);
}

// Whether a light's bright light reaches point (inside its bright radius, beam cone, and line of sight).
export function brightlyLit(x, y, lights) {
  for (const light of lights) {
    if (inLightBeam(x, y, light, light.brightPx)) return true;
  }
  return false;
}

// Whether any light reaches point: inside its dim radius, directional beam cone (if any), and its own line of sight.
export function lit(x, y, lights) {
  for (const light of lights) {
    if (inLightBeam(x, y, light, light.dimPx)) return true;
  }
  return false;
}

// Ramer-Douglas-Peucker simplification for flat [x1, y1, x2, y2, ...] polylines (used by Alt freehand wall tracing).
export function simplifyPolyline(flat, epsilon = 5) {
  if (!Array.isArray(flat) || flat.length < 6) return Array.isArray(flat) ? [...flat] : [];
  const count = Math.floor(flat.length / 2);
  const keep = new Uint8Array(count);
  keep[0] = 1;
  keep[count - 1] = 1;
  const eps = Math.max(0.5, Number(epsilon) || 5);
  const segDist = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  const stack = [[0, count - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    if (j <= i + 1) continue;
    const ax = flat[i * 2];
    const ay = flat[i * 2 + 1];
    const bx = flat[j * 2];
    const by = flat[j * 2 + 1];
    let best = -1;
    let at = -1;
    for (let k = i + 1; k < j; k += 1) {
      const d = segDist(flat[k * 2], flat[k * 2 + 1], ax, ay, bx, by);
      if (d > best) {
        best = d;
        at = k;
      }
    }
    if (best > eps && at > i && at < j) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  const out = [];
  for (let i = 0; i < count; i += 1) {
    if (keep[i]) out.push(Math.round(flat[i * 2]), Math.round(flat[i * 2 + 1]));
  }
  return out;
}
