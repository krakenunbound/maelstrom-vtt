// The map editor's Select and Box tools: anything drawn on the map moves, the map picture stays.
//  - moveItems moves a mix of walls, lights, regions (traps, difficult terrain), pins and text,
//    and effects' painted areas (shapes and brush strokes) by dx, dy, in one undo step
//  - what was not picked stays; an effect with nothing painted (the whole map) is not moved
//  - kraken_map_move does the same for agents; only the GM moves things
// Run: node scripts/check-map-select.mjs
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { callTool } = require("../electron/agent/tools.cjs");
const { createMapState, geometryReady } = require("../electron/mapState.cjs");
const { createRecordStore } = require("../electron/records.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function refused(fn, pattern, message) {
  let error = "";
  try {
    fn();
  } catch (caught) {
    error = caught.message;
  }
  assert(error && (!pattern || pattern.test(error)), `${message}: ${error || "it was allowed"}`);
}
await geometryReady;

const scene = { id: "yard", name: "Yard", width: 1000, height: 800, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" }, lights: [], tokens: [], walls: [] };
const records = createRecordStore();
const gm = { role: "dm", name: "GM" };
const ann = { role: "player", name: "Ann" };
const map = createMapState({ saved: {}, records });
map.setScene(scene);

const [wallA, wallB] = map.addWalls({ points: [100, 100, 300, 100, 300, 300] }, gm);
const stay = map.addWalls({ points: [500, 500, 600, 500] }, gm)[0];
const torch = map.placeLight({ x: 200, y: 200, bright: 20, dim: 40 }, gm);
const garden = map.addRegion({ kind: "difficult", name: "Kitchen garden", points: [100, 400, 300, 400, 300, 600, 100, 600], cost: 2 }, gm);
const pin = map.addLabel({ text: "A1", x: 150, y: 150 }, gm);
const pond = map.addFx({ type: "water", mask: { use: true, mode: "inside", polygons: [[400, 100, 500, 100, 500, 200, 400, 200]], strokes: [{ width: 40, points: [400, 300, 450, 320] }] } }, gm);
const rain = map.addFx({ type: "rain" }, gm);

const result = map.moveItems({ walls: [wallA.id, wallB.id], lights: [torch.id], regions: [garden.id], labels: [pin.id], fx: [pond.id, rain.id] }, 25, -10, gm);
assert(JSON.stringify(result.moved) === JSON.stringify({ walls: 2, lights: 1, regions: 1, labels: 1, fx: 1 }), `everything picked moved, the whole-map rain not: ${JSON.stringify(result.moved)}`);

const view = map.viewFor(gm, "");
const wallNow = (id) => view.walls.find((wall) => wall.id === id);
assert(wallNow(wallA.id).x1 === 125 && wallNow(wallA.id).y1 === 90 && wallNow(wallB.id).x2 === 325 && wallNow(wallB.id).y2 === 290, `walls moved: ${JSON.stringify([wallNow(wallA.id), wallNow(wallB.id)])}`);
assert(wallNow(stay.id).x1 === 500 && wallNow(stay.id).y1 === 500, "a wall not picked stays");
const lightNow = view.sceneLights.find((light) => light.id === torch.id);
assert(lightNow.x === 225 && lightNow.y === 190, `the light moved: ${lightNow.x},${lightNow.y}`);
const gardenNow = view.regions.find((region) => region.id === garden.id);
assert(gardenNow.points.join() === "125,390,325,390,325,590,125,590" && gardenNow.cost === 2 && gardenNow.name === "Kitchen garden", `the region moved, kept as it was: ${JSON.stringify(gardenNow)}`);
const pinNow = view.labels.find((label) => label.id === pin.id);
assert(pinNow.x === 175 && pinNow.y === 140 && pinNow.text === "A1", `the pin moved: ${JSON.stringify(pinNow)}`);
const pondNow = view.fx.find((layer) => layer.id === pond.id);
assert(pondNow.mask.polygons[0].join() === "425,90,525,90,525,190,425,190" && pondNow.mask.strokes[0].points.join() === "425,290,475,310" && pondNow.mask.use, `the effect's painted area moved: ${JSON.stringify(pondNow.mask)}`);
assert(view.fx.find((layer) => layer.id === rain.id).mask.polygons.length === 0, "the whole-map rain has nothing to move");
console.log("ok walls, a light, a region, a pin and an effect's area move together; the rest stays");

// One undo puts every one of them back.
map.undo(gm);
const back = map.viewFor(gm, "");
assert(back.walls.find((wall) => wall.id === wallA.id).x1 === 100, "undo: the walls are back");
assert(back.sceneLights.find((light) => light.id === torch.id).x === 200, "undo: the light is back");
assert(back.regions.find((region) => region.id === garden.id).points[0] === 100, "undo: the region is back");
assert(back.labels.find((label) => label.id === pin.id).x === 150, "undo: the pin is back");
assert(back.fx.find((layer) => layer.id === pond.id).mask.polygons[0][0] === 400 && back.fx.find((layer) => layer.id === pond.id).mask.strokes[0].points[0] === 400, "undo: the effect's area is back");
console.log("ok one undo puts it all back");

// Painting an effect is not an undo step: undoing a later wall leaves the painting alone.
map.addWalls({ points: [700, 700, 800, 700] }, gm);
map.updateFx(pond.id, { mask: { use: true, mode: "inside", polygons: [[600, 600, 650, 600, 650, 650]], strokes: [] } }, gm);
map.undo(gm);
const painted = map.viewFor(gm, "").fx.find((layer) => layer.id === pond.id);
assert(painted.mask.polygons.length === 1 && painted.mask.polygons[0][0] === 600, `undoing a wall leaves an effect's new painting: ${JSON.stringify(painted.mask)}`);
console.log("ok undo after a wall leaves effect painting alone");

// Refusals: a player, nothing picked, bad numbers.
refused(() => map.moveItems({ walls: [wallA.id] }, 5, 5, ann), /GM/, "a player cannot move the map's things");
refused(() => map.moveItems({ walls: ["nope"] }, 5, 5, gm), /Nothing to move/, "nothing picked is refused");
refused(() => map.moveItems({ walls: [wallA.id] }, "left", 5, gm), /dx, dy/, "a move needs numbers");
console.log("ok players, nothing picked and bad numbers are refused");

// The agents' tool.
const ctx = { table: () => ({ agent: { map, seat: gm } }) };
const moved = JSON.parse((await callTool("kraken_map_move", { regions: [garden.id], lights: [torch.id], dx: -50, dy: 0 }, ctx)).content[0].text);
assert(moved.moved.regions === 1 && moved.moved.lights === 1 && moved.moved.walls === 0, `kraken_map_move: ${JSON.stringify(moved)}`);
assert(map.viewFor(gm, "").regions.find((region) => region.id === garden.id).points[0] === 50, "kraken_map_move moved the region");
console.log("ok kraken_map_move");
process.exit(0);
