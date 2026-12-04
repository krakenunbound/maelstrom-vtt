// A GM's own Map Studio art pack is first-class (electron/studio/assets.cjs, studio/web/library-sort.js):
// its folders named after kinds sort it (Furniture, Effects & lights...), its Walls folder holds wall
// strips with their _end caps and its Paths folder paths, as in Maelstrom's own packs; a pack with no
// <gridsize> sidecars in the GM's pack folders is listed at an assumed 256 px a square, and says so (FG's
// modules folder still needs a sidecar, so FG's other picture modules stay out); art packs in the Art
// Packs folder whose kraken-pack.json has "mapArt": true join the library; a pack index from before
// is read again. Maelstrom's three packs sort exactly as before.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const { zipSync } = require("fflate");
const assets = require("../electron/studio/assets.cjs");
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const context = vm.createContext({});
vm.runInContext(readFileSync(new URL("../studio/web/library-sort.js", import.meta.url), "utf8"), context);
const L = context.KrakenLibrarySort;

const temp = mkdtempSync(path.join(tmpdir(), "kraken-studio-packs-"));
const webp = async (w, h) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 4, background: "#806040" } }).webp().toBuffer());
const sidecar = (grid) => new TextEncoder().encode(`<?xml version="1.0" encoding="utf-8"?><root><gridsize>${grid},${grid}</gridsize></root>`);
const zip = (files) => Buffer.from(zipSync(files, { level: 0 }));

// The GM's pack: kinds' folders, a wall strip and its cap, a path, no sidecars at all.
const gmFolder = path.join(temp, "Map Art");
mkdirSync(gmFolder, { recursive: true });
writeFileSync(path.join(gmFolder, "Mire Map Art.mod"), zip({
  "definition.xml": new TextEncoder().encode("<root><name>Mire Map Art</name></root>"),
  "images/Furniture/Eel trap.webp": await webp(256, 256),
  "images/Effects & lights/Peat brazier.webp": await webp(256, 256),
  "images/Plants & trees/Cattails.webp": await webp(256, 256),
  "images/Walls/Reed fence.webp": await webp(1024, 64),
  "images/Walls/Reed fence_end.webp": await webp(64, 64),
  "images/Paths/Boardwalk.webp": await webp(1024, 128),
}));
// The same kind of pack in FG's modules folder: no sidecar, so not a map-art pack there.
const fgData = path.join(temp, "FG");
mkdirSync(path.join(fgData, "modules"), { recursive: true });
writeFileSync(path.join(fgData, "modules", "Portraits.mod"), zip({ "images/Faces/Ann.webp": await webp(64, 64) }));
// Art packs: one with map art (a sidecar at 128), one without the flag.
const artPacks = path.join(temp, "Art Packs");
mkdirSync(artPacks, { recursive: true });
const manifest = (extra) => new TextEncoder().encode(JSON.stringify({ format: "kraken-pack", version: 3, kind: "art-pack", id: "mire", name: "Mire Folk Art", ...extra }));
writeFileSync(path.join(artPacks, "Mire Folk.kpack"), zip({ "kraken-pack.json": manifest({ mapArt: true }), "images/Furniture/Peat stool.webp": await webp(128, 128), "images/Furniture/Peat stool.xml": sidecar(128), "creatures/tokens/Bog Hag_Token.webp": await webp(64, 64) }));
writeFileSync(path.join(artPacks, "Faces Only.kpack"), zip({ "kraken-pack.json": manifest({ id: "faces" }), "images/Furniture/Reed chair.webp": await webp(128, 128) }));

// A pack index from before (the GM's pack once left out): read again.
const dataDir = path.join(temp, "data");
mkdirSync(path.join(dataDir, "cache"), { recursive: true });
const { statSync } = await import("node:fs");
const gmMod = path.join(gmFolder, "Mire Map Art.mod");
writeFileSync(path.join(dataDir, "cache", "pack-index.json"), JSON.stringify({ [gmMod]: { size: statSync(gmMod).size, mtimeMs: statSync(gmMod).mtimeMs, pictures: null } }));

await assets.configure({ dataDir, packsDir: path.resolve("studio/packs"), fgDataFolder: fgData, packFolders: [gmFolder], artPacksDir: artPacks });
await assets.whenReady();
const all = assets.assetListing().assets;
const of = (pack) => all.filter((a) => a.sourcePack === pack);
const named = (name) => all.find((a) => a.name === name);

// The GM's pack: listed though it has no sidecars, at 256 px a square, marked as assumed.
const mire = of("Mire Map Art");
assert(mire.length === 6, `the GM's pack without sidecars is listed (a pack index from before read again): ${mire.length}`);
assert(mire.every((a) => a.gridSize === 256 && a.gridAssumed === true), `its scale assumed, and marked: ${JSON.stringify(mire.map((a) => [a.name, a.gridSize, a.gridAssumed]))}`);
// Its folders are its kinds.
assert(L.kindOf(named("Eel trap")) === "Furniture" && L.kindOf(named("Peat brazier")) === "Effects & lights" && L.kindOf(named("Cattails")) === "Plants & trees", `kinds from the GM's folders: ${["Eel trap", "Peat brazier", "Cattails"].map((n) => L.kindOf(named(n)))}`);
// Its wall strip (no "brush" in its name) is wall art, its cap is found, its cap is not a wall; its path is a path.
assert(L.isWallArt(named("Reed fence")) && !L.isWallArt(named("Reed fence_end")), "the Walls folder's strip is wall art, its _end is not");
assert(L.capOf(named("Reed fence"), all)?.name === "Reed fence_end", "the strip's end cap is found");
assert(L.isPath(named("Boardwalk")) && L.isWallArt(named("Boardwalk")) && L.kindOf(named("Boardwalk")) === "Paths", "the Paths folder's strip is a path");
assert(!L.isWallArt(named("Eel trap")) && !L.isPath(named("Eel trap")), "a prop is neither");
console.log("ok a GM's pack: listed without sidecars at 256 px, its folders its kinds, walls with caps and paths detected");

// FG's modules folder: a picture module with no sidecar stays out.
assert(of("Portraits").length === 0, "FG's picture modules without sidecars stay out of the library");
// Art packs: the one with mapArt joins, at its sidecar's scale; the other does not.
const stool = named("Peat stool");
assert(stool && stool.sourcePack === "Mire Folk" && stool.gridSize === 128 && !stool.gridAssumed && L.kindOf(stool) === "Furniture", `an art pack's map art joins the library: ${JSON.stringify(stool)}`);
assert(of("Faces Only").length === 0 && !all.some((a) => /Bog Hag/.test(a.name)), "an art pack without mapArt adds nothing, and only images/ is map art");
console.log("ok art packs with mapArt join Map Studio's library; FG's modules folder still needs a sidecar");

// Maelstrom's own three packs sort exactly as before (kinds, wall art, paths, caps).
const BEFORE = {
  "Battle Map Forge": { kinds: { Objects: 52, "Doors & windows": 2, Floors: 6 }, wallArt: 0, paths: 0, caps: 0 },
  "Kraken Map Art": { kinds: { Furniture: 95, "Effects & lights": 22, "Plants & trees": 22, "Terrain & scatter": 27, "Shore & sea": 21, Floors: 23, "Ground & water": 26, Walls: 74, "Doors & windows": 18, Paths: 13 }, wallArt: 50, paths: 13, caps: 37 },
  "Maelstrom Assets": { kinds: { Walls: 32, Paths: 49, "Ground & water": 10, Floors: 10, "Shore & sea": 72, Objects: 65, "Plants & trees": 108, "Terrain & scatter": 111, Furniture: 59, Roofs: 9, "Doors & windows": 6, "Effects & lights": 8 }, wallArt: 65, paths: 49, caps: 16 },
};
for (const [pack, want] of Object.entries(BEFORE)) {
  const now = { kinds: {}, wallArt: 0, paths: 0, caps: 0 };
  for (const a of of(pack)) {
    now.kinds[L.kindOf(a)] = (now.kinds[L.kindOf(a)] ?? 0) + 1;
    if (L.isWallArt(a)) now.wallArt++;
    if (L.isPath(a)) now.paths++;
    if (L.capOf(a, all)) now.caps++;
  }
  const sorted = (o) => JSON.stringify({ ...o, kinds: Object.fromEntries(Object.entries(o.kinds).sort()) });
  assert(sorted(now) === sorted(want), `${pack} sorts as before: ${sorted(now)}`);
  assert(of(pack).every((a) => !a.gridAssumed), `${pack} keeps its own scale`);
}
console.log("ok Maelstrom's own packs sort as before");
console.log("STUDIO_PACKS_OK");
