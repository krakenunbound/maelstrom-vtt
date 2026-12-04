// kraken_map_studio open takes what the editor's Open menu takes: a project (.json, .kraken.zip), a map
// picture (PNG, JPEG, WebP: made a map as Open > Map picture makes it, studio/web/open-picture.js) and a
// Universal VTT map (.dd2vtt, .df2vtt, .uvtt: its picture, grid, walls, doors and lights, through
// electron/studio/uvtt.cjs as the editor's import). electron/studio/agentTools.cjs openFile, and the
// page's open_picture in a stand-in page.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const assets = require("../electron/studio/assets.cjs");
const { openFile } = require("../electron/studio/agentTools.cjs");
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const temp = mkdtempSync(path.join(tmpdir(), "kraken-studio-open-"));
await assets.configure({ dataDir: path.join(temp, "data") });
await assets.whenReady();
const png = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: "#445566" } }).png().toBuffer();

// A picture: added to the library, the map made from it in the page.
writeFileSync(path.join(temp, "Crypt 70px.png"), await png(1400, 700));
const picture = await openFile(path.join(temp, "Crypt 70px.png"), assets);
assert(picture.picture?.id && picture.picture.width === 1400 && picture.picture.height === 700, `a picture joins the library: ${JSON.stringify(picture)}`);
writeFileSync(path.join(temp, "Crypt.webp"), await sharp(await png(500, 400)).webp().toBuffer());
assert((await openFile(path.join(temp, "Crypt.webp"), assets)).picture?.width === 500, "a WebP picture too");

// A Universal VTT map: its picture, grid, walls, doors and lights.
const uvtt = {
  format: 0.3, resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 4, y: 2 }, pixels_per_grid: 50 },
  line_of_sight: [[{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }]], objects_line_of_sight: [],
  portals: [{ bounds: [{ x: 1, y: 2 }, { x: 2, y: 2 }], closed: true }],
  lights: [{ position: { x: 2, y: 1 }, range: 4, intensity: 1, color: "ffffaa66", shadows: true }],
  environment: { baked_lighting: false, ambient_light: "ff202040" },
  image: (await png(200, 100)).toString("base64"),
};
for (const ext of ["dd2vtt", "df2vtt", "uvtt"]) {
  writeFileSync(path.join(temp, `Cellar.${ext}`), JSON.stringify(uvtt));
  const opened = await openFile(path.join(temp, `Cellar.${ext}`), assets);
  assert(opened.refresh && opened.project.width === 200 && opened.project.grid === 50 && opened.project.walls.some((w) => w.type === "door") && opened.project.lights.length === 1, `a .${ext} opens with its walls, door and light: ${JSON.stringify(opened.project).slice(0, 300)}`);
  assert(assets.getAsset(opened.project.objects[0].assetId), `the .${ext}'s picture joins the library`);
}
// Still: a project's .json; anything else is refused.
writeFileSync(path.join(temp, "Plain.json"), JSON.stringify({ project: { version: 1, name: "Plain", width: 100, height: 100, grid: 50, objects: [], walls: [] } }));
assert((await openFile(path.join(temp, "Plain.json"), assets)).project.name === "Plain", "a project's .json");
writeFileSync(path.join(temp, "notes.txt"), "x");
let refused = null;
try {
  await openFile(path.join(temp, "notes.txt"), assets);
} catch (error) {
  refused = error.message;
}
assert(/picture/.test(refused ?? ""), `a .txt is refused: ${refused}`);
console.log("ok openFile takes a picture, a Universal VTT map and a project");

// The page: open_picture makes the map Open > Map picture makes (the picture locked on its layer, the grid guessed).
const opened = [];
const context = vm.createContext({ console, structuredClone, crypto });
context.window = context;
context.document = { querySelector: () => null };
context.KrakenStudio = {
  project: { version: 1, grid: 100, width: 100, height: 100, objects: [], walls: [], lights: [], effects: [], layers: [] },
  addAsset() {},
  blank: () => ({ version: 1, name: "New map", width: 3000, height: 2000, grid: 100, objects: [], walls: [], lights: [], effects: [], layers: [] }),
  openDocument(p) {
    opened.push(p);
    context.KrakenStudio.project = p;
  },
  switchMode() {},
};
for (const file of ["open-picture.js", "agent-grid.js", "agent.js"]) vm.runInContext(readFileSync(new URL(`../studio/web/${file}`, import.meta.url), "utf8"), context, { filename: file });
let made = await context.KrakenStudioAgent.run("open_picture", { asset: picture.picture, file: "Crypt 70px.png" });
assert(made.ok, `open_picture: ${made.error}`);
const map = opened.at(-1);
assert(map.name === "Crypt 70px" && map.grid === 70 && map.width === 1400 && map.wallGridSnap === true && made.value.gridKnown === true, `the map from the picture, its grid from the name: ${JSON.stringify({ name: map.name, grid: map.grid, snap: map.wallGridSnap })}`);
assert(map.objects.length === 1 && map.objects[0].assetId === picture.picture.id && map.objects[0].layer === "map" && map.layers[0].locked === true, "the picture locked on the Map picture layer");
made = await context.KrakenStudioAgent.run("open_picture", { asset: { id: "x", width: 333, height: 211 }, file: "odd.png" });
assert(made.ok && opened.at(-1).grid === 50 && made.value.gridKnown === false, "no evidence of the squares: 50 px, gridKnown false");
made = await context.KrakenStudioAgent.run("open_picture", { asset: { id: "x", width: 333, height: 211 }, file: "odd.png", grid: 37, name: "Odd map" });
assert(made.ok && opened.at(-1).grid === 37 && opened.at(-1).name === "Odd map", "a grid and name given are used");
const shell = readFileSync(new URL("../studio/web/shell.js", import.meta.url), "utf8");
assert(shell.includes("window.KrakenOpenPicture") && !/function guessGrid/.test(shell), "the editor's Open > Map picture makes its map the same way");
console.log("ok open_picture makes the map the editor's Open > Map picture makes");
console.log("STUDIO_OPEN_OK");
