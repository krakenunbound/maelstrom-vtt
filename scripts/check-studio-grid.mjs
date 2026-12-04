// Squares on any grid: an offset grid, and cells that are not square (width and height unlinked).
// Map Studio's agent (studio/web/agent.js, agent-grid.js, agent-rooms.js, agent-play.js) counts [x, y]
// along the map's own grid: x cell widths and y cell heights from where its lines start, so whole numbers
// are its corners, as the editor draws them; read-backs, render's region and floor landings the same. At
// the table, kraken_wall cells, kraken_region rect and kraken_mask cells are corners of the grid as the
// GM set it (electron/mapState.cjs squareCorner): its offset and each cell's own height; a hex grid is
// refused (points instead).
import "./loopback.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- Map Studio: a grid 50 x 80 px a cell, its lines starting at (10, 20) ---------------------------------
const project = { version: 1, name: "Offset", width: 1010, height: 820, grid: 50, gridY: 80, gridOffset: { x: 10, y: 20 }, objects: [], walls: [], lights: [], effects: [], regions: [], layers: [{ id: "objects", name: "Objects", visible: true }] };
const element = () => ({ addEventListener() {}, querySelector: () => null, click() {}, getContext: () => null, style: {} });
const calls = {};
const context = vm.createContext({ console, structuredClone, crypto, performance, setTimeout, localStorage: { getItem: () => null, setItem() {} } });
context.window = context;
context.addEventListener = () => {};
context.document = { querySelector: element, createElement: element, addEventListener() {} };
const art = { id: "crate", name: "Crate", width: 256, height: 256, gridSize: 256, sourcePack: "Kraken Map Art", category: "images/Furniture" };
context.KrakenStudio = {
  project,
  assets: [art],
  snapshot() {},
  save() {},
  draw() {},
  loaded: async () => {},
  flat: async () => "data:image/png;base64,AA",
  image: () => ({ decode: async () => {} }),
  artworkSize: (a) => ({ w: (a.width * project.grid) / a.gridSize, h: (a.height * project.grid) / a.gridSize }),
  validate: (p) => p,
  replace(p) {
    Object.assign(project, p);
  },
};
context.KrakenEditorCore = { visibilityPolygon: () => [] };
context.KrakenLayers = { ensure() {} };
context.KrakenRegions = { add: (points, options) => ((calls.region = points), { id: "r1", kind: options.kind, name: options.name ?? "" }) };
context.KrakenLighting = {
  LIGHTS: { torch: {} },
  add: (x, y, preset) => {
    const light = { id: `l${project.lights.length + 1}`, x, y, preset, bright: 20, dim: 40 };
    project.lights.push(light);
    return light;
  },
  normalizeLight: (l) => l,
};
context.KrakenOpenings = { cut: (a, b) => ((calls.opening = [a, b]), { cut: true }) };
context.KrakenTrace = { sampleWall: (a, b) => ((calls.trace = [a, b]), { sampled: true }) };
for (const file of ["los.js", "atlas-model.js", "agent-grid.js", "agent-rooms.js", "agent-play.js", "agent.js"]) vm.runInContext(readFileSync(new URL(`../studio/web/${file}`, import.meta.url), "utf8"), context, { filename: file });
const studio = async (action, args = {}) => {
  const made = await context.KrakenStudioAgent.run(action, args);
  if (!made.ok) throw new Error(`${action}: ${made.error}`);
  return made.value;
};

// A wall from corner (1, 1) to corner (3, 1) and down to (3, 2): on the grid's lines.
const wall = await studio("wall", { points: [[1, 1], [3, 1], [3, 2]] });
const drawn = project.walls.find((w) => w.id === wall.wall);
assert(same(drawn.points, [60, 100, 160, 100, 160, 180]), `a wall's corners are the grid's: ${JSON.stringify(drawn.points)}`);
// A box of squares: a region from (1, 1), 2 wide and 1 high.
await studio("region", { kind: "trap", rect: { x: 1, y: 1, width: 2, height: 1 }, name: "Plate" });
assert(same(calls.region, [60, 100, 160, 100, 160, 180, 60, 180]), `a region's box on the grid: ${JSON.stringify(calls.region)}`);
// Art placed in the middle of square (1, 1), 2 squares by 1.
const placed = await studio("place", { art: "Crate", at: [1.5, 1.5], width: 2, height: 1 });
const crate = project.objects.find((o) => o.id === placed.id);
assert(crate.x === 35 && crate.y === 100 && crate.width === 100 && crate.height === 80, `art in a square, sized in cells: ${JSON.stringify(crate)}`);
const light = await studio("light", { at: [2.5, 0.5] });
assert(project.lights.find((l) => l.id === light.id).x === 135 && project.lights.find((l) => l.id === light.id).y === 60, "a light in the middle of square (2, 0)");
// Read back in the same squares.
const map = await studio("map", {});
assert(same(map.squares, [20.2, 10.25]) && map.gridY === 80 && same(map.gridOffset, { x: 10, y: 20 }), `the map's size in cells and its grid: ${JSON.stringify([map.squares, map.gridY, map.gridOffset])}`);
assert(same(map.walls.find((w) => w.id === wall.wall).points, [[1, 1], [3, 1], [3, 2]]), `walls read back in squares: ${JSON.stringify(map.walls)}`);
assert(same(map.objects.find((o) => o.id === placed.id).at, [1.5, 1.5]) && same(map.objects.find((o) => o.id === placed.id).size, [2, 1]), "art read back in squares");
assert(same(map.lights.find((l) => l.id === light.id).at, [2.5, 0.5]), "lights read back in squares");
// render's region: the box in the picture's pixels; a floor landing in map pixels.
const shot = await studio("render", { view: "picture", region: { x: 1, y: 1, width: 2, height: 1 } });
assert(same(shot.crop, { x: 60, y: 100, width: 100, height: 80 }), `render's region on the grid: ${JSON.stringify(shot.crop)}`);
const upper = await studio("atlas", { operation: "add_floor", name: "Upper" });
const floor = upper.levels.find((l) => l.name === "Upper").id;
const linked = await studio("atlas", { operation: "link", a: { level: "ground", at: [1.5, 1.5] }, b: { level: floor, at: [2.5, 2.5] } });
assert(linked.stairs[0].a.x === 85 && linked.stairs[0].a.y === 140 && linked.stairs[0].b.x === 135 && linked.stairs[0].b.y === 220, `stairs' landings on the grid: ${JSON.stringify(linked.stairs[0])}`);
// The Rooms tool's and the play test's points, the same.
await studio("cut_opening", { from: [1, 1], to: [2, 1], kind: "door" });
assert(same(calls.opening, [{ x: 60, y: 100 }, { x: 110, y: 100 }]), `an opening on the grid: ${JSON.stringify(calls.opening)}`);
await studio("trace_sample", { from: [1, 1], to: [1, 2] });
assert(same(calls.trace, [{ x: 60, y: 100 }, { x: 60, y: 180 }]), `the trace's points on the grid: ${JSON.stringify(calls.trace)}`);
console.log("ok Map Studio's squares follow the grid's offset and its cells' height");

// --- The table: a scene whose grid is offset (10, 20), 50 wide and 80 high a cell --------------------------
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const server = createTableServer({});
await server.listen({ port: 0, password: "" });
try {
  const ctx = { table: () => server };
  const tool = async (name, args) => {
    const result = await callTool(name, args, ctx);
    if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
    return JSON.parse(result.content[0].text);
  };
  const table = server.agent.map;
  table.setScene({ id: "hall", name: "Hall", width: 1000, height: 800, padding: 0, grid: { size: 50, distance: 5, type: 1 }, tokens: [], walls: [], lights: [] });
  table.updateSettings({ grid: { size: 50, sizeY: 80, offsetX: 10, offsetY: 20 } }, server.agent.seat);
  const walls = await tool("kraken_wall", { action: "add", cells: [[1, 1], [3, 1], [3, 2]] });
  assert(same(walls.walls.map((w) => [w.x1, w.y1, w.x2, w.y2]), [[60, 100, 160, 100], [160, 100, 160, 180]]), `kraken_wall cells: corners of the grid as set: ${JSON.stringify(walls.walls.map((w) => [w.x1, w.y1, w.x2, w.y2]))}`);
  const region = await tool("kraken_region", { action: "add", kind: "difficult", name: "Mud", rect: { col: 1, row: 1, cols: 2, rows: 1 } });
  assert(same(region.points, [60, 100, 160, 100, 160, 180, 60, 180]), `kraken_region rect: its squares on the grid as set: ${JSON.stringify(region.points)}`);
  // The squares the table's own tools use agree: the middle of square (1, 1) is inside the region.
  const middle = table.squareCenter(1, 1, 1);
  assert(middle.x === 85 && middle.y === 140, `the table's square centre: ${JSON.stringify(middle)}`);
  await tool("kraken_mask", { action: "reveal", cells: [[1, 1]] });
  assert(same(table.mask().shapes.at(-1).points, [60, 100, 110, 100, 110, 180, 60, 180]), `kraken_mask cells: whole squares on the grid: ${JSON.stringify(table.mask().shapes.at(-1))}`);
  // A hex grid has no square corners: refused, points asked for.
  table.updateSettings({ grid: { type: "hexrow" } }, server.agent.seat);
  let refused = null;
  try {
    await tool("kraken_wall", { action: "add", cells: [[0, 0], [1, 0]] });
  } catch (error) {
    refused = error.message;
  }
  assert(/hex/.test(refused ?? ""), `cells on a hex grid are refused: ${refused}`);
  console.log("ok kraken_wall cells, kraken_region rect and kraken_mask cells follow the grid's offset and its cells' height");
} finally {
  await server.close?.();
}
console.log("STUDIO_GRID_OK");
process.exit(0);
