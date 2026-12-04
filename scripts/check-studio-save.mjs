// Save to Maelstrom from Map Studio: the editor's button (studio/web/kraken.js) and the agent's kraken
// action (agent.js kraken_save, kraken_map_studio kraken) share one save (studio/web/kraken-save.js), so
// a map with floors saves every floor and encounter state as its own map, joined by its stairs, from
// either. Map Studio's time of day (ambient) is carried to the scene's darkness on the table
// (krakenBridge.cjs masterFrom, mapState.cjs fromStudio), only when it changes, so the editor's saves as
// it goes never undo a darkness the GM set at the table since.
import "./loopback.mjs";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// --- 1. The shared save, run by the agent's kraken_save in a stand-in page ---------------------------
const posts = [];
async function fetch(url, init = {}) {
  const body = init.body ? JSON.parse(init.body) : null;
  posts.push({ url, body });
  const answer = url === "/api/kraken/floor" ? { token: `floor-${posts.length}`, file: `${body.name}.webp`, sceneId: `own-${body.name}` } : { saved: true, walls: (body?.project?.walls ?? []).length, lights: 0, fx: 0 };
  return { ok: true, json: async () => answer };
}
const blank = (name) => ({ version: 1, name, width: 1000, height: 800, grid: 100, objects: [], walls: [], lights: [], effects: [], regions: [], layers: [] });
const project = blank("Keep");
const context = vm.createContext({ console, structuredClone, fetch, crypto, setTimeout });
context.window = context;
context.KrakenStudio = {
  project,
  loaded: async () => {},
  validate: (p) => JSON.parse(JSON.stringify(p)),
  flat: async (options = {}) => `data:image/png;base64,${Buffer.from(String(options.project?.name ?? "live")).toString("base64")}`,
};
context.document = { querySelector: () => null };
for (const file of ["atlas-model.js", "kraken-save.js", "agent.js"]) vm.runInContext(readFileSync(new URL(`../studio/web/${file}`, import.meta.url), "utf8"), context, { filename: file });
const agent = (action, args) => context.KrakenStudioAgent.run(action, args);

// No floors: one save into the token's map.
let made = await agent("kraken_save", { token: "home", homeScene: "own-keep" });
assert(made.ok, `kraken_save: ${made.error}`);
assert(made.value.floors === 1 && posts.length === 1 && posts[0].url === "/api/kraken/save" && posts[0].body.token === "home", `one map, one save: ${JSON.stringify(posts.map((p) => [p.url, p.body.token]))}`);
console.log("ok a map without floors: one save into the open map");

// Two floors joined by stairs, and an encounter state on the upper floor.
const M = context.KrakenAtlasModel;
M.ensure(project);
project.walls.push({ id: "w1", type: "wall", points: [0, 0, 100, 0], flags: [] });
project.atlas.levels.push({ id: "upper", name: "Upper floor", elevation: 10, states: [{ id: "after", name: "After the fight", patch: null }], base: { ...blank("x"), walls: [{ id: "w2", type: "wall", points: [0, 100, 200, 100], flags: [] }] } });
project.atlas.stairs.push({ id: "s1", name: "Stairs", a: { level: "ground", x: 150, y: 150 }, b: { level: "upper", x: 250, y: 350 } });
posts.length = 0;
made = await agent("kraken_save", { token: "home", homeScene: "own-keep" });
assert(made.ok, `kraken_save with floors: ${made.error}`);
const floors = posts.filter((p) => p.url === "/api/kraken/floor");
const saves = posts.filter((p) => p.url === "/api/kraken/save");
assert(made.value.floors === 3, `three maps (ground, upper, upper after the fight): ${JSON.stringify(made.value)}`);
assert(floors.length === 2 && floors.every((p) => p.body.token === "home" && p.body.image.startsWith("data:image/png")), `each other floor made a map of its own: ${JSON.stringify(floors.map((p) => p.body.name))}`);
assert(saves.length === 3, `every floor saved: ${saves.length}`);
const home = saves.find((p) => p.body.token === "home");
assert(home && home.body.project.atlas && home.body.project.krakenHome === "ground/", "the open map keeps the whole project, saved as the ground floor");
const homeStairs = home.body.project.regions.find((r) => r.kind === "teleport");
assert(homeStairs && homeStairs.to.sceneId === "own-Keep · Upper floor" && homeStairs.to.x === 250 && homeStairs.to.y === 350, `the ground floor's stairs lead to the upper floor's map: ${JSON.stringify(homeStairs)}`);
const upper = saves.find((p) => p.body.project.name === "Keep · Upper floor");
const upperStairs = upper.body.project.regions.find((r) => r.kind === "teleport");
assert(upper.body.token !== "home" && upperStairs.to.sceneId === "own-keep" && upperStairs.to.x === 150 && !upper.body.project.atlas, `the upper floor's own map, its stairs back home: ${JSON.stringify(upperStairs)}`);
assert(project.krakenFloors["upper/"]?.file === "Keep · Upper floor.webp", "the project keeps which map each floor is");
console.log("ok a map with floors: every floor and encounter state saved, joined by their stairs");

// Saved again: the floors' maps are found by their file, not made again from a picture.
posts.length = 0;
await agent("kraken_save", { token: "home", homeScene: "own-keep" });
assert(posts.filter((p) => p.url === "/api/kraken/floor").every((p) => p.body.file && p.body.image === ""), "saved again: each floor's map found by its file");
// fresh (into a new scene): the open project's links to its floors' maps are left as they are.
const links = JSON.stringify(project.krakenFloors);
posts.length = 0;
await agent("kraken_save", { token: "new", homeScene: "scene-new", fresh: true });
assert(posts.filter((p) => p.url === "/api/kraken/floor").every((p) => p.body.image.startsWith("data:")) && JSON.stringify(project.krakenFloors) === links, "a fresh save makes new floor maps and keeps the project's links");
console.log("ok saved again finds the floors' maps; a fresh save makes its own");

// The editor's button goes through the same save.
const button = readFileSync(new URL("../studio/web/kraken.js", import.meta.url), "utf8");
assert(button.includes("window.KrakenSave.save(") && !/function saveFloors/.test(button), "the Save to Maelstrom button uses kraken-save.js");
const tool = readFileSync(new URL("../electron/studio/agentTools.cjs", import.meta.url), "utf8");
assert(/"kraken_save"/.test(tool), "the agent's kraken action saves through kraken_save");
console.log("ok the button and the agent's kraken action share the save");

// --- 2. Time of day to the table's darkness -----------------------------------------------------------
const { createTableServer } = require("../electron/tableServer.cjs");
const bridge = require("../electron/studio/krakenBridge.cjs");
const assets = require("../electron/studio/assets.cjs");
await assets.configure({ dataDir: mkdtempSync(path.join(tmpdir(), "kraken-studio-save-")) });
await assets.whenReady();
const server = createTableServer({});
await server.listen({ port: 0, password: "" });
try {
  const map = server.agent.map;
  map.setScene({ id: "yard", name: "Yard", width: 1000, height: 800, padding: 0, grid: { size: 100, distance: 5, type: 1 }, tokens: [] });
  const save = (p) => map.fromStudio({ ...bridge.masterFrom(p, map.scene()), project: p });
  const dusk = assets.validateProject({ ...blank("Yard"), ambient: { preset: "dusk" } });
  const counts = save(dusk);
  assert(map.settings().darkness === assets.darkness(dusk) && counts.darkness === assets.darkness(dusk), `dusk in Map Studio is the scene's darkness: ${map.settings().darkness}`);
  // The GM sets darkness at the table; Map Studio saves by itself with the same time of day: kept.
  map.updateSettings({ darkness: 0.1 }, server.agent.seat);
  save(dusk);
  assert(map.settings().darkness === 0.1, `the GM's darkness stays while the time of day is unchanged: ${map.settings().darkness}`);
  // Night in Map Studio: the table's darkness follows.
  const night = assets.validateProject({ ...blank("Yard"), ambient: { preset: "night" } });
  save(night);
  assert(map.settings().darkness === 1, `night: darkness 1 (${map.settings().darkness})`);
  // Time of day taken away: the scene's own darkness again.
  save(assets.validateProject(blank("Yard")));
  assert(map.settings().darkness === null, `no time of day: the scene's own darkness (${map.settings().darkness})`);
  console.log("ok Map Studio's time of day is the scene's darkness, when it changes");
} finally {
  await server.close?.();
}
console.log("STUDIO_SAVE_OK");
process.exit(0);
