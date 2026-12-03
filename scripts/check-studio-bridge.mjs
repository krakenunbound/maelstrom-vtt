// Map Studio and Kraken's images (electron/studio/krakenBridge.cjs): an
// image's master made into a Map Studio project and saved back gives the same
// walls (every kind, doors open and locked, one-sided), lights and weather;
// the project passes Map Studio's own checks; a project painting art is told
// apart from one that only draws walls.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const bridge = require("../electron/studio/krakenBridge.cjs");
const assets = require("../electron/studio/assets.cjs");
const sharp = require("sharp");
const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
// Map Studio's library in a temp folder, with the map's picture in it.
await assets.configure({ dataDir: mkdtempSync(path.join(tmpdir(), "kraken-studio-bridge-")) });
await assets.whenReady();
const picture = await assets.imageImport(await sharp({ create: { width: 1400, height: 1000, channels: 3, background: "#334433" } }).png().toBuffer(), "Yard");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const scene = { id: "fg-test-yard", name: "Yard", width: 1400, height: 1000, padding: 0.25, grid: { size: 70, distance: 5 } };
const origin = bridge.originOf(scene);
assert(origin.x === 350 && origin.y === 280, `the grid's origin with padding (${JSON.stringify(origin)})`);
const kinds = ["wall", "terrain", "door", "secret", "window", "invisible", "illusion", "shadow", "toggle"];
const walls = kinds.map((kind, i) => ({ id: `w${i}`, x1: origin.x + 10 * i, y1: origin.y + 5, x2: origin.x + 10 * i + 40, y2: origin.y + 60, kind, door: kind === "door" ? 1 : kind === "secret" ? 2 : 0, ds: kind === "door" ? 1 : kind === "secret" ? 2 : 0, dir: i === 0 ? 2 : 0 }));
const lights = [{ id: "l1", x: origin.x + 100, y: origin.y + 200, bright: 20, dim: 40, color: "#FFAA33", on: true, animation: "flicker", speed: 0.5 }];
const fx = [{ id: "f1", name: "Rain", type: "rain", intensity: 0.4, speed: 0.6, direction: 90, mask: { use: true, mode: "inside", polygons: [[origin.x, origin.y, origin.x + 200, origin.y, origin.x + 200, origin.y + 200]] }, shown: true }];
const view = { scene, walls, lights, fx, studio: null };
const project = bridge.projectFor({ view, pictureId: picture.id, size: { width: picture.width, height: picture.height }, name: "Yard" });
assert(project.walls.length === kinds.length && project.walls[2].type === "door" && project.walls[2].flags.includes("open"), "walls as Map Studio's");
assert(project.walls[3].type === "secret" && project.walls[3].flags.includes("locked"), "a locked secret door");
assert(project.walls[8].type === "toggle", `a toggleable wall stays a toggleable wall, not a secret door (${project.walls[8].type})`);
// A book's secret door (games/lib/fg.mjs) is FG's hidden toggleable occluder, and reads back as secret.
{
  const { imageRecord } = await import("../games/lib/fg.mjs");
  const record = imageRecord({ name: "M", file: "m.webp", width: 100, height: 100, walls: [{ points: [0, 0, 50, 0], door: true, secret: true }, { points: [0, 10, 50, 10], door: true }] });
  const [hidden, plain] = record.image.layers.layer[0].occluders.occluder;
  assert(hidden.toggleable && hidden.hidden && plain.toggleable && !plain.hidden, `a book keeps its secret door hidden (${JSON.stringify([hidden, plain])})`);
}
assert(project.walls[0].flags.includes("single_sided") && project.walls[0].flags.includes("counterclockwise"), "a one-sided wall");
assert(project.walls[0].points[0] === 0 && project.walls[0].points[1] === 5, "points from the picture's corner");
// Map Studio's own checks accept it (with the picture known).
const checked = assets.validateProject(JSON.parse(JSON.stringify(project)));
assert(checked.walls.length === kinds.length, "Map Studio accepts the project");
// A trap's automation survives Map Studio's checks (Save to Kraken, a portable import).
{
  const spring = { damage: "2d6", damageType: "piercing", save: { attribute: "DEX", dc: 14 }, half: true, effect: { label: "Prone", duration: 1 }, auto: "apply" };
  const withTrap = assets.validateProject({ ...JSON.parse(JSON.stringify(project)), regions: [{ id: "t", kind: "trap", name: "Spikes", points: [0, 0, 70, 0, 70, 70], trap: spring }] });
  const kept = withTrap.regions[0].trap;
  assert(kept && kept.damage === "2d6" && kept.damageType === "piercing" && kept.save.attribute === "dex" && kept.save.dc === 14 && kept.half && kept.effect.label === "Prone" && kept.auto === "apply", `the trap keeps what it does: ${JSON.stringify(kept)}`);
}
const back = bridge.masterFrom(project, scene);
// Audit 063/065: a wall keeps its id through the round trip (doors' states are kept by it), and Map Studio's
// "hidden" on a terrain or toggle never switches a wall off.
assert(back.walls.every((wall, i) => wall.id === walls[i].id), `ids kept: ${back.walls.map((wall) => wall.id)}`);
assert(back.walls.every((wall) => !wall.hidden), "no wall comes back switched off");
for (const [i, wall] of walls.entries()) {
  const got = back.walls[i];
  for (const key of ["x1", "y1", "x2", "y2", "kind", "door", "ds", "dir"]) assert(got[key] === wall[key], `wall ${wall.kind} ${key}: ${got[key]} vs ${wall[key]}`);
}
assert(back.lights[0].x === lights[0].x && back.lights[0].bright === 20 && back.lights[0].dim === 40 && back.lights[0].animation === "flicker", "the light comes back");
assert(back.fx[0].type === "rain" && Math.abs(back.fx[0].intensity - 0.4) < 1e-9 && back.fx[0].mask.use, "the rain comes back masked");
// A door drawn as a path in Map Studio is one door at the table: its stretches share a group; a wall's do not.
{
  const segments = bridge.krakenWalls([{ id: "box", type: "door", points: [0, 0, 20, 0, 20, 20], flags: ["closed"] }, { id: "run", type: "wall", points: [0, 50, 40, 50, 40, 90], flags: [] }], { x: 0, y: 0 });
  const box = segments.filter((wall) => wall.id.startsWith("box-"));
  assert(box.length === 3 && box.every((wall) => wall.group === "box"), `a door's stretches open as one: ${JSON.stringify(box)}`);
  assert(segments.filter((wall) => wall.id.startsWith("run-")).every((wall) => !wall.group), "a wall's stretches have no group");
}
// Magical darkness is Map Studio's inverse light, both ways.
{
  const dark = bridge.projectFor({ view: { ...view, lights: [{ ...lights[0], id: "d1", darkness: true }] }, pictureId: picture.id, size: { width: 1400, height: 1000 } });
  assert(dark.lights[0].inverse === true, `a darkness light opens as an inverse light: ${JSON.stringify(dark.lights[0])}`);
  const saved = bridge.masterFrom({ ...dark, lights: [...dark.lights, { ...dark.lights[0], id: "l2", inverse: undefined }] }, scene);
  assert(saved.lights[0].darkness === true && saved.lights[1].darkness === false, `an inverse light saves as darkness, a plain one not: ${JSON.stringify(saved.lights)}`);
}
// Regions the GM removed at the table stay removed when Map Studio opens a project saved since the table kept them.
{
  const studio = { project: { ...project, regions: [{ id: "r", kind: "trap", name: "Trap", points: [0, 0, 10, 0, 10, 10] }] }, regionsKept: true };
  const reopened = bridge.projectFor({ view: { ...view, studio, regions: [] }, pictureId: picture.id, size: { width: 1400, height: 1000 } });
  assert(reopened.regions.length === 0, `removed regions do not come back: ${JSON.stringify(reopened.regions)}`);
}
// A teleport the table points at another scene comes back from Map Studio to the same point.
{
  const gate = [{ id: "g", kind: "teleport", name: "Gate", points: [origin.x, origin.y, origin.x + 70, origin.y, origin.x + 70, origin.y + 70], to: { sceneId: "other", x: 140, y: 210 } }];
  const to = bridge.krakenRegions(bridge.studioRegions(gate, origin), origin)[0].to;
  assert(to.sceneId === "other" && to.x === 140 && to.y === 210, `the other scene's point is kept: ${JSON.stringify(to)}`);
}
// Map Studio's weather is kept beside the table's own kinds; an edit at the table to its strength is not lost.
{
  const brush = { ...project.effects[0], brushes: "kept" };
  const studio = { project: { ...project, effects: [brush] } };
  const embers = { id: "e1", name: "Embers", type: "embers", intensity: 0.5, speed: 0.5, direction: 0, mask: { use: false, polygons: [] }, shown: true, players: true };
  const tableRain = bridge.masterFrom(project, scene).fx[0];
  const withEmbers = bridge.projectFor({ view: { ...view, studio, fx: [tableRain, embers] }, pictureId: picture.id, size: { width: 1400, height: 1000 } });
  assert(withEmbers.effects.length === 1 && withEmbers.effects[0].brushes === "kept", `the table's embers do not throw away Map Studio's rain: ${JSON.stringify(withEmbers.effects)}`);
  // ...and the project still saves: Map Studio refuses weather it has no settings for ("Unknown environmental effect").
  for (const type of ["ash", "embers", "leaves", "sand", "storm"]) {
    const opened = bridge.projectFor({ view: { ...view, studio: null, fx: [tableRain, { ...embers, id: type, type }] }, pictureId: picture.id, size: { width: 1400, height: 1000 } });
    assert(!opened.effects.some((e) => e.type === type), `the table's ${type} stays on the table`);
    assets.validateProject(JSON.parse(JSON.stringify({ ...opened, objects: [] })));
  }
  const edited = bridge.projectFor({ view: { ...view, studio, fx: [{ ...tableRain, intensity: 0.9 }] }, pictureId: picture.id, size: { width: 1400, height: 1000 } });
  assert(Math.abs(edited.effects[0].settings.RainIntensity - 0.9) < 1e-9, `the rain made stronger at the table opens stronger: ${JSON.stringify(edited.effects[0].settings)}`);
}
assert(!bridge.paintsArt(project), "walls alone paint no art");
assert(bridge.paintsArt({ ...project, objects: [...project.objects, { id: "stamp", assetId: "x", x: 5, y: 5, width: 10, height: 10 }] }), "a stamp paints art");
// Saved once: Map Studio's project is kept, its walls the master's.
const kept = bridge.projectFor({ view: { ...view, walls: walls.slice(0, 2), studio: { project: { ...project, name: "Kept", regions: [{ id: "r", kind: "trap", name: "Trap", points: [0, 0, 10, 0, 10, 10] }] } } }, pictureId: picture.id, size: { width: 1400, height: 1000 } });
assert(kept.name === "Kept" && kept.regions.length === 1 && kept.walls.length === 2, "a saved project opens as it was, with the master's walls");
// The painted picture in place of the book's, wherever the image is opened (the map bundle Kraken builds).
const { fgModuleBundle } = require("../electron/importers/fgMaps.cjs");
const { unzipSync, strFromU8 } = require("fflate");
const paintedBytes = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#aa3333" } }).webp().toBuffer();
const book = path.join("games", "modules", "The Empty Watchtower");
const plainBundle = fgModuleBundle(book, { only: ["The Watchtower Yard"], all: true });
const yardId = plainBundle.scenes[0].id;
const paintedBundle = fgModuleBundle(book, { only: ["The Watchtower Yard"], all: true, picture: (id) => (id === yardId ? paintedBytes : null) });
const files = unzipSync(new Uint8Array(paintedBundle.bytes));
const sceneJson = JSON.parse(strFromU8(files["bundle.json"])).adventureData.scenes[0];
assert(sceneJson.background.src.endsWith(".studio.webp") && files[sceneJson.background.src]?.length === paintedBytes.length, `the bundle's picture is the painted one (${sceneJson.background.src})`);
assert(plainBundle.scenes[0].walls === paintedBundle.scenes[0].walls, "the same map otherwise");
console.log(`ok studio bridge: painted picture used in the image's bundle; ${kinds.length} wall kinds, doors open/locked, one-sided walls, a light and masked rain round-trip; Map Studio accepts the project; saved projects kept`);
