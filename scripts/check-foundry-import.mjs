// A Foundry VTT module made a Maelstrom pack (electron/importers/foundryModule.cjs, leveldb.cjs, foundryPack.cjs):
// a small module made here (its pack a LevelDB write-ahead log, as Foundry writes one) with a scene (walls, a
// door, a light, a sound, a note to a journal page, a tile), a journal of two pages, a dnd5e creature in the 2024
// style (its attack's numbers worked out from its scores), an item and a roll table; then made a .kpack and read
// back as the table reads a book's maps. Licensed modules are never in the repository: given module ids (in
// Foundry's Data/modules) on the command line, those are converted too, on this computer only.
//   node scripts/check-foundry-import.mjs [module id...]
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const { readFoundryModule, makeFoundryPack } = require("../electron/importers/foundryModule.cjs");
const { readDatabase, snappy } = require("../electron/importers/leveldb.cjs");
const { fgModuleBundle } = require("../electron/importers/fgMaps.cjs");

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

// Snappy: a literal, then a copy of it.
assert(snappy(Buffer.from([0x0a, 0x10, 0x61, 0x62, 0x63, 0x64, 0x65, 0x09, 0x05])).toString() === "abcdeabcde", "snappy: a literal and a copy");

// A LevelDB log of one batch (puts), as Foundry's classic-level writes one.
function varint(n) {
  const out = [];
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return Buffer.from(out);
}
function logOf(entries) {
  const head = Buffer.alloc(12);
  head.writeBigUInt64LE(1n, 0);
  head.writeUInt32LE(entries.length, 8);
  const parts = [head];
  for (const [key, value] of entries) {
    const k = Buffer.from(key);
    const v = Buffer.from(JSON.stringify(value));
    parts.push(Buffer.from([1]), varint(k.length), k, varint(v.length), v);
  }
  const batch = Buffer.concat(parts);
  // One record a block (each under 32 KB here): checksum (not checked), length, type 1 (full).
  const record = Buffer.alloc(7);
  record.writeUInt16LE(batch.length, 4);
  record[6] = 1;
  return Buffer.concat([record, batch]);
}

const root = mkdtempSync(path.join(tmpdir(), "maelstrom-foundry-check-"));
const mod = path.join(root, "test-adventure");
mkdirSync(path.join(mod, "images"), { recursive: true });
mkdirSync(path.join(mod, "audio"), { recursive: true });
mkdirSync(path.join(mod, "packs", "content"), { recursive: true });
await sharp({ create: { width: 1000, height: 800, channels: 3, background: "#334455" } }).webp().toFile(path.join(mod, "images", "Crypt Map.webp"));
await sharp({ create: { width: 200, height: 200, channels: 4, background: "#aa3300" } }).png().toFile(path.join(mod, "images", "roof.png"));
await sharp({ create: { width: 256, height: 256, channels: 3, background: "#225522" } }).webp().toFile(path.join(mod, "images", "ghoul.webp"));
writeFileSync(path.join(mod, "audio", "drip.ogg"), Buffer.from("OggS"));
writeFileSync(path.join(mod, "module.json"), JSON.stringify({ id: "test-adventure", title: "Test Adventure", authors: [{ name: "Tester" }], relationships: { systems: [{ id: "dnd5e" }] }, packs: [{ name: "content", path: "packs/content", type: "Adventure" }] }));
const adventure = {
  _id: "adv1",
  name: "Test Adventure",
  scenes: [
    {
      _id: "scn1", name: "01. The Crypt", width: 1000, height: 800, padding: 0.25, grid: { size: 100, type: 1, distance: 5, units: "ft" },
      levels: [{ _id: "lvl0", name: "The Crypt", background: { src: "modules/test-adventure/images/Crypt%20Map.webp" } }],
      walls: [{ _id: "w1", c: [300, 200, 600, 200], door: 0, sight: 20, light: 20, move: 20, sound: 20 }, { _id: "w2", c: [600, 200, 600, 300], door: 1, ds: 0, sight: 20, light: 20, move: 20, sound: 20 }],
      lights: [{ _id: "l1", x: 500, y: 400, config: { bright: 10, dim: 20, color: "#ff8800", animation: { type: "torch" } } }],
      sounds: [{ _id: "s1", x: 400, y: 400, radius: 20, path: "modules/test-adventure/audio/drip.ogg", volume: 0.5 }],
      notes: [{ _id: "n1", x: 450, y: 350, entryId: "jrn1", pageId: "pg2", text: "", iconSize: 40 }],
      tiles: [
        { _id: "t1", x: 700, y: 500, width: 200, height: 200, elevation: 20, texture: { src: "modules/test-adventure/images/roof.png" }, flags: { "tile-scroll": { enableRotate: true, scrollSpeed: 60 } } },
        // Monk's Active Tiles: clicked, it opens the introduction.
        { _id: "t2", x: 100, y: 100, width: 100, height: 100, texture: { src: "modules/test-adventure/images/roof.png" }, flags: { "monks-active-tiles": { trigger: ["click"], actions: [{ action: "openjournal", data: { entity: { id: "JournalEntry.jrn1", name: "The Crypt" }, page: "pg1" } }] } } },
      ],
      tokens: [],
    },
    // Two floors (Foundry 14's levels) and stairs between them (a floor change on both).
    {
      _id: "scn2", name: "02. The Tower", width: 1000, height: 800, padding: 0, grid: { size: 100, type: 1, distance: 5, units: "ft" },
      levels: [
        { _id: "low", name: "Ground", elevation: { bottom: 0, top: 9 }, background: { src: "modules/test-adventure/images/Crypt%20Map.webp" } },
        { _id: "high", name: "Upstairs", elevation: { bottom: 10, top: 19 }, background: { src: "modules/test-adventure/images/ghoul.webp" } },
      ],
      walls: [{ _id: "w9", c: [0, 0, 100, 0], levels: ["high"], sight: 20, light: 20, move: 20, sound: 20 }],
      regions: [{ _id: "st1", name: "", levels: ["low", "high"], shapes: [{ type: "rectangle", x: 200, y: 200, width: 100, height: 100 }], behaviors: [{ type: "changeLevel" }] }],
      lights: [], sounds: [], notes: [], tiles: [], tokens: [],
    },
  ],
  journal: [
    {
      _id: "jrn1", name: "The Crypt",
      pages: [
        { _id: "pg1", name: "Introduction", type: "text", sort: 1, text: { content: "<h2>Below the Chapel</h2><p>The <strong>ghouls</strong> wait. See @UUID[JournalEntry.jrn1.JournalEntryPage.pg2]{the vault}.</p>" } },
        { _id: "pg2", name: "1. The Vault", type: "text", sort: 2, text: { content: "<blockquote><p>A cold draft.</p></blockquote><ul><li>Bones</li></ul>" } },
      ],
    },
  ],
  actors: [
    {
      _id: "act1", name: "Ghoul", type: "npc", img: "modules/test-adventure/images/ghoul.webp",
      system: {
        abilities: { str: { value: 13 }, dex: { value: 15 }, con: { value: 10 }, int: { value: 7 }, wis: { value: 10 }, cha: { value: 6 } },
        attributes: { ac: { flat: 12 }, hp: { max: 22, formula: "5d8" }, movement: { walk: 30, units: "ft" }, senses: { darkvision: 60, units: "ft" } },
        details: { cr: 1, type: { value: "undead" }, alignment: "Chaotic Evil" },
        traits: { size: "med", languages: { value: ["common"] }, ci: { value: ["charmed"] } },
        skills: {},
      },
      items: [
        { _id: "it1", name: "Claws", type: "weapon", system: { type: { value: "natural" }, damage: { base: { number: 2, denomination: 4, types: ["slashing"] } }, range: {}, properties: [], activities: { a1: { type: "attack", attack: {}, damage: { includeBase: true, parts: [] }, activation: { type: "action" } } }, description: { value: "<p>[[/attack extended]]. [[/damage average extended]]. The target has the &amp;Reference[Paralyzed] condition.</p>" } } },
      ],
    },
  ],
  items: [{ _id: "itm1", name: "Silver Key", type: "loot", img: "", system: { price: { value: 5, denomination: "gp" }, weight: { value: 0.1 }, description: { value: "<p>Opens the vault.</p>" } } }],
  tables: [{ _id: "tab1", name: "Crypt Sounds", formula: "1d4", results: [{ range: [1, 2], description: "Dripping." }, { range: [3, 4], description: "A moan." }] }],
};
writeFileSync(path.join(mod, "packs", "content", "000003.log"), logOf([["!adventures!adv1", adventure]]));
writeFileSync(path.join(mod, "packs", "content", "CURRENT"), "MANIFEST-000001\n");

// The pack, read without Foundry.
const db = readDatabase(path.join(mod, "packs", "content"));
assert(db.size === 1 && JSON.parse(db.get("!adventures!adv1")).name === "Test Adventure", "the pack's log is read");

const read = readFoundryModule(mod);
read.done();
const types = Object.fromEntries(["image", "encounter", "npc", "item", "tables"].map((t) => [t, read.records.filter((r) => r.type === t).length]));
assert(JSON.stringify(types) === JSON.stringify({ image: 3, encounter: 2, npc: 1, item: 1, tables: 1 }), `the records: ${JSON.stringify(types)}`);
assert(read.info.ruleset === "5E" && read.info.name === "Test Adventure", `a dnd5e module is a 5E book: ${JSON.stringify(read.info)}`);
const intro = read.records.find((r) => r.name === "Introduction");
assert(/<h>Below the Chapel<\/h>/.test(intro.data.text) && /<b>ghouls<\/b>/.test(intro.data.text) && /<link class="encounter" recordname="encounter\.jrn1-pg2@Test Adventure">the vault<\/link>/.test(intro.data.text), `story text and its link: ${intro.data.text}`);
assert(/<frame>/.test(read.records.find((r) => r.name === "1. The Vault").data.text), "boxed text is a frame (read aloud)");
const ghoul = read.records.find((r) => r.type === "npc").data;
assert(ghoul.ac === 12 && ghoul.hp === 22 && ghoul.cr === "1" && ghoul.abilities.dexterity.bonus === 2 && /darkvision 60/.test(ghoul.senses) && ghoul.conditionimmunities === "charmed", `the ghoul's numbers: ${JSON.stringify(ghoul).slice(0, 300)}`);
assert(ghoul.actions["id-00001"].desc === "Melee Attack Roll: +3, reach 5 ft. Hit: 6 (2d4 + 1) Slashing damage. The target has the Paralyzed condition.", `the claws worked out: ${ghoul.actions["id-00001"].desc}`);
assert(ghoul.picture === "images/ghoul.webp", "its portrait is the pack's own file (one creature: not a shared placeholder)");
const key = read.records.find((r) => r.type === "item").data;
assert(key.cost === "5 gp" && key.weight === 0.1, `the item: ${JSON.stringify(key)}`);
const table = read.records.find((r) => r.type === "tables").data;
assert(table.dice === "1d4" && table.tablerows["id-00002"].fromrange === 3 && table.tablerows["id-00002"].results["id-00001"].result === "A moan.", `the table: ${JSON.stringify(table)}`);
const scene = read.records.find((r) => r.name === "01. The Crypt").data.foundryScene;
assert(scene.background.src === "images/Crypt Map.webp" && scene.walls.length === 2 && scene.sounds[0].path === "audio/drip.ogg" && scene.tiles[0].texture.src === "images/roof.png", `the map's parts: ${JSON.stringify(scene).slice(0, 300)}`);
assert(scene.notes[0].krakenLink === "encounter.jrn1-pg2@Test Adventure" && scene.notes[0].text === "1. The Vault", "a note links to its page, named by it");
assert(scene.notes[1]?.krakenLink === "encounter.jrn1-pg1@Test Adventure" && scene.notes[1].text === "Introduction" && scene.notes[1].x === 150, `a tile clicked open to a page is a pin on it: ${JSON.stringify(scene.notes[1])}`);
// The tower's two floors: a map each, the upstairs walls on the upstairs map, the stairs on both leading to the other.
const ground = read.records.find((r) => r.name === "02. The Tower · Ground").data.foundryScene;
const upstairs = read.records.find((r) => r.name === "02. The Tower · Upstairs").data.foundryScene;
assert(ground.walls.length === 0 && upstairs.walls.length === 1, "each floor's map has its own walls");
assert(ground.regions[0]?.flags?.kraken?.toPath === "image.scn2-high" && upstairs.regions[0]?.flags?.kraken?.toPath === "image.scn2" && ground.regions[0].flags.kraken.x === 250, `the stairs lead to the other floor: ${JSON.stringify([ground.regions, upstairs.regions])}`);

// Made a pack, and its map read as the table reads a book's.
const made = makeFoundryPack(mod, { folder: path.join(root, "packs") });
assert(made.ruleset === "D&D 5E" && existsSync(made.file) && made.records === 8, `the pack: ${JSON.stringify(made)}`);
const bundle = fgModuleBundle(made.file);
assert(bundle.scenes.length === 3 && bundle.scenes[0].walls === 2 && bundle.scenes[0].lights === 1, `the table's maps: ${JSON.stringify(bundle.scenes)}`);
const extras = Object.values(bundle.extras)[0];
assert(extras.pins.length === 2 && extras.pins[0].text === "1. The Vault" && extras.pins[0].link.id === "encounter.jrn1-pg2@Test Adventure", `the map pin: ${JSON.stringify(extras.pins)}`);
// The stairs on the table: a teleport to the other floor's scene.
const { unzipSync, strFromU8 } = await import("fflate");
const bundled = JSON.parse(strFromU8(unzipSync(bundle.bytes, { filter: (f) => f.name === "bundle.json" })["bundle.json"])).adventureData.scenes;
const groundScene = bundled.find((s) => /Ground/.test(s.name));
const upId = bundled.find((s) => /Upstairs/.test(s.name))._id;
assert(groundScene.regions[0].flags.kraken.to.sceneId === upId, `the table's stairs go to the upstairs scene: ${JSON.stringify(groundScene.regions)}`);
console.log(`ok foundry import: a module's pack (LevelDB log) read without Foundry; ${made.records} records (map, story with links and read-aloud, a 2024 creature's attack worked out, item, table); its map on the table with walls, light, sound, roof and a pin to its page`);

// The GM's own Foundry modules, by id (this computer only; licensed content is never in the repository).
const data = process.env.FOUNDRY_DATA || path.join(process.env.LOCALAPPDATA || "", "FoundryVTT", "Data");
for (const id of process.argv.slice(2)) {
  const local = readFoundryModule(path.join(data, "modules", id));
  local.done();
  const maps = local.records.filter((r) => r.type === "image").length;
  console.log(`ok ${id}: ${local.records.length} records (${maps} maps) from ${JSON.stringify(local.counts)}`);
}
