// A Foundry VTT module made a Maelstrom pack (electron/importers/foundryModule.cjs, leveldb.cjs, foundryPack.cjs):
// a small module made here (its pack a LevelDB write-ahead log, as Foundry writes one) with a scene (walls, a
// door, a light, a sound, a note to a journal page, a tile), a journal of two pages, a dnd5e creature in the 2024
// style (its attack's numbers worked out from its scores), an item and a roll table; then made a .kpack and read
// back as the table reads a book's maps. Licensed modules are never in the repository: given module ids (in
// Foundry's Data/modules) on the command line, those are converted too, on this computer only.
//   node scripts/check-foundry-import.mjs [module id...]
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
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
writeFileSync(
  path.join(mod, "module.json"),
  JSON.stringify({
    id: "test-adventure", title: "Test Adventure", authors: [{ name: "Tester" }], relationships: { systems: [{ id: "dnd5e" }] },
    packs: [
      { name: "content", path: "packs/content", type: "Adventure" },
      // Foundry v10 and older: a NeDB file, a JSON document a line.
      { name: "legacy", path: "packs/legacy.db", type: "Item" },
      // Never read (macros), and a pack the manifest names that is not there: both reported, never silent.
      { name: "macros", path: "packs/macros", type: "Macro" },
      { name: "gone", path: "packs/gone", type: "Item" },
    ],
  }),
);
writeFileSync(
  path.join(mod, "packs", "legacy.db"),
  [
    { _id: "old1", name: "Old Lantern", type: "loot", img: "", data: { price: { value: 1, denomination: "sp" }, weight: 1, description: { value: "<p>An old lantern.</p>" } } },
    { _id: "old2", name: "Broken Thing", type: "loot", data: {} },
    { _id: "old2", $$deleted: true },
    // The same id again later: the newer document wins.
    { _id: "old1", name: "Old Lantern", type: "loot", img: "", data: { price: { value: 2, denomination: "sp" }, weight: 1, description: { value: "<p>An old lantern, mended.</p>" } } },
  ].map((doc) => JSON.stringify(doc)).join("\n") + "\n",
);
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
        // A tile as older scenes keep it: its picture in img.
        { _id: "t3", x: 500, y: 100, width: 50, height: 50, img: "modules/test-adventure/images/roof.png" },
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
        // A floor with no picture of its own (drawn as tiles over the one below): the picture below it, its walls kept.
        { _id: "roof", name: "Roof", elevation: { bottom: 20, top: 29 } },
        // One below every picture (a cellar): the picture above it.
        { _id: "cellar", name: "Cellar", elevation: { bottom: -10, top: -1 } },
      ],
      walls: [{ _id: "w9", c: [0, 0, 100, 0], levels: ["high"], sight: 20, light: 20, move: 20, sound: 20 }, { _id: "w10", c: [0, 100, 100, 100], levels: ["roof"], sight: 20, light: 20, move: 20, sound: 20 }, { _id: "w11", c: [0, 200, 100, 200], levels: ["cellar"], sight: 20, light: 20, move: 20, sound: 20 }],
      regions: [{ _id: "st1", name: "", levels: ["low", "high"], shapes: [{ type: "rectangle", x: 200, y: 200, width: 100, height: 100 }], behaviors: [{ type: "changeLevel" }] }],
      lights: [], sounds: [], notes: [], tiles: [], tokens: [],
    },
    // Its art all in smaller tiles (MAD's Whirlpool: four quarters), no picture as big as the map: a plain background
    // of its size and colour is made for it, the tiles laid on it.
    {
      _id: "scn3", name: "03. The Pool", width: 1000, height: 800, padding: 0, backgroundColor: "#102030", grid: { size: 100, type: 1, distance: 5, units: "ft" },
      walls: [{ _id: "w20", c: [0, 0, 500, 0], sight: 20, light: 20, move: 20, sound: 20 }],
      lights: [], sounds: [], notes: [], tokens: [],
      tiles: [
        { _id: "q1", x: 0, y: 0, width: 500, height: 400, texture: { src: "modules/test-adventure/images/roof.png" } },
        { _id: "q2", x: 500, y: 0, width: 500, height: 400, texture: { src: "modules/test-adventure/images/roof.png" } },
      ],
    },
  ],
  journal: [
    {
      _id: "jrn1", name: "The Crypt",
      pages: [
        {
          _id: "pg1", name: "Introduction", type: "text", sort: 1,
          text: {
            content:
              "<h2>Below the Chapel</h2><p>The <strong>ghouls</strong> wait. See @UUID[JournalEntry.jrn1.JournalEntryPage.pg2]{the vault}.</p>" +
              // A picture of the module's own, one from elsewhere, inline rolls, a check, links out of and inside the module.
              '<p><img src="modules/test-adventure/images/ghoul.webp" alt="A ghoul"> <img src="worlds/home/hidden.webp"> Roll [[/r 1d20+2]]{Luck}, [[1d4]] and @Roll[2d6]{Fall}; then [[/check dex 15]]. An @UUID[Compendium.other-mod.monsters.Actor.zz9]{Owlbear} prowls; the @Actor[act1]{ghoul} waits.</p>',
          },
        },
        { _id: "pg2", name: "1. The Vault", type: "text", sort: 2, text: { content: "<blockquote><p>A cold draft.</p></blockquote><ul><li>Bones</li></ul><p>Dodge [[/save ability=dex dc=15]], spot [[/skill skill=perception dc=12]]{the trap}, take [[/r (1d6+2)*2]]{Double} and [[/damage activity=x1]]{the blast}. [[/check ins dc=14 passive]] notices; go @UUID[.pg1]{back up}.</p>" } },
        { _id: "pg3", name: "Handout", type: "pdf", sort: 3, src: "modules/test-adventure/handout.pdf" },
      ],
    },
  ],
  playlists: [{ _id: "pl1", name: "Crypt Ambience", sounds: [{ _id: "so1", name: "Drip", path: "modules/test-adventure/audio/drip.ogg" }] }],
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
    // A player character: a pregenerated character, not an NPC.
    {
      _id: "pc1", name: "Mira Vell", type: "character", img: "modules/test-adventure/images/roof.png",
      system: {
        abilities: { str: { value: 8 }, dex: { value: 14, proficient: 0 }, con: { value: 13 }, int: { value: 16, proficient: 1 }, wis: { value: 12, proficient: 1 }, cha: { value: 10 } },
        attributes: { hp: { value: 14, max: 14 }, movement: { walk: 30 } },
        details: { alignment: "Neutral Good", xp: { value: 900 }, biography: { value: "<p>A scholar of the crypt.</p>" } },
        skills: { arc: { value: 1 }, his: { value: 1 } },
        traits: { languages: { value: ["common", "elvish"] } },
        currency: { gp: 15, sp: 3 },
      },
      items: [
        { _id: "c1", name: "Wizard", type: "class", system: { levels: 3, identifier: "wizard", hd: { denomination: "d6" } } },
        { _id: "c2", name: "School of Evocation", type: "subclass", system: { classIdentifier: "wizard" } },
        { _id: "sp1", name: "Fire Bolt", type: "spell", system: { level: 0, school: "evo" } },
        { _id: "sp2", name: "Shield", type: "spell", system: { level: 1, school: "abj", preparation: { prepared: true } } },
        { _id: "f1", name: "Alert", type: "feat", system: { type: { value: "feat" } } },
        { _id: "f2", name: "Arcane Recovery", type: "feat", system: { type: { value: "class" } } },
        { _id: "w1", name: "Dagger", type: "weapon", system: { quantity: 2, weight: { value: 1 }, equipped: true } },
      ],
    },
  ],
  items: [
    { _id: "itm1", name: "Silver Key", type: "loot", img: "", system: { price: { value: 5, denomination: "gp" }, weight: { value: 0.1 }, description: { value: "<p>Opens the vault.</p>" } } },
    // A spell and a feature: records of their own kind.
    { _id: "spl1", name: "Grave Bolt", type: "spell", img: "", system: { level: 1, school: "nec", activation: { type: "action", value: 1 }, range: { value: 120, units: "ft" }, duration: { units: "inst" }, properties: ["vocal", "somatic"], description: { value: "<p>A bolt deals [[/r 3d4+3]] necrotic damage.</p>" } } },
    { _id: "ft1", name: "Crypt Warden", type: "feat", img: "", system: { type: { value: "feat", subtype: "general" }, requirements: "Wisdom 13", description: { value: "<p>You sense the restless dead.</p>" } } },
    { _id: "cf1", name: "Turn the Dead", type: "feat", img: "", system: { type: { value: "class" }, description: { value: "<p>The dead flee.</p>" } } },
  ],
  tables: [{ _id: "tab1", name: "Crypt Sounds", formula: "1d4", results: [{ range: [1, 2], name: "Drip", description: "Dripping." }, { range: [3, 4], description: "A moan." }] }],
};
writeFileSync(path.join(mod, "packs", "content", "000003.log"), logOf([["!adventures!adv1", adventure]]));
writeFileSync(path.join(mod, "packs", "content", "CURRENT"), "MANIFEST-000001\n");

// The pack, read without Foundry.
const db = readDatabase(path.join(mod, "packs", "content"));
assert(db.size === 1 && JSON.parse(db.get("!adventures!adv1")).name === "Test Adventure", "the pack's log is read");

const read = readFoundryModule(mod);
read.done();
const types = Object.fromEntries(["image", "encounter", "npc", "pregencharsheet", "item", "spell", "feat", "specialability", "tables"].map((t) => [t, read.records.filter((r) => r.type === t).length]));
assert(JSON.stringify(types) === JSON.stringify({ image: 7, encounter: 3, npc: 1, pregencharsheet: 1, item: 2, spell: 1, feat: 1, specialability: 1, tables: 1 }), `the records: ${JSON.stringify(types)}`);
assert(read.info.ruleset === "5E" && read.info.name === "Test Adventure", `a dnd5e module is a 5E book: ${JSON.stringify(read.info)}`);
const intro = read.records.find((r) => r.name === "Introduction");
assert(/<h>Below the Chapel<\/h>/.test(intro.data.text) && /<b>ghouls<\/b>/.test(intro.data.text) && /<link class="encounter" recordname="encounter\.jrn1-pg2@Test Adventure">the vault<\/link>/.test(intro.data.text), `story text and its link: ${intro.data.text}`);
assert(/<frame>/.test(read.records.find((r) => r.name === "1. The Vault").data.text), "boxed text is a frame (read aloud)");
const ghoul = read.records.find((r) => r.type === "npc").data;
assert(ghoul.ac === 12 && ghoul.hp === 22 && ghoul.cr === "1" && ghoul.abilities.dexterity.bonus === 2 && /darkvision 60/.test(ghoul.senses) && ghoul.conditionimmunities === "charmed", `the ghoul's numbers: ${JSON.stringify(ghoul).slice(0, 300)}`);
assert(ghoul.actions["id-00001"].desc === "Melee Attack Roll: +3, reach 5 ft. Hit: 6 (2d4 + 1) Slashing damage. The target has the Paralyzed condition.", `the claws worked out: ${ghoul.actions["id-00001"].desc}`);
assert(ghoul.picture === "images/ghoul.webp", "its portrait is the pack's own file (one creature: not a shared placeholder)");
const key = read.records.find((r) => r.name === "Silver Key").data;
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
const roof = read.records.find((r) => r.name === "02. The Tower · Roof")?.data.foundryScene;
assert(roof?.background.src === "images/ghoul.webp" && roof.walls.length === 1 && roof.walls[0]._id === "w10", `a floor with no picture of its own: the one below, its walls kept: ${JSON.stringify(roof)?.slice(0, 300)}`);
assert(ground.regions[0]?.flags?.kraken?.toPath === "image.scn2-high" && upstairs.regions[0]?.flags?.kraken?.toPath === "image.scn2" && ground.regions[0].flags.kraken.x === 250, `the stairs lead to the other floor: ${JSON.stringify([ground.regions, upstairs.regions])}`);

// Pictures in a page's text: the module's own a picture link to the pack's file; one from elsewhere reported.
const introText = intro.data.text;
assert(introText.includes('<link class="imagewindow" recordname="image.pic-ghoul-87faac78@Test Adventure">A ghoul</link>') && read.records.find((r) => r.name === "A ghoul")?.data.image.layers.layer[0].bitmap === "images/ghoul.webp" && !/hidden\.webp|<img/.test(introText), `a picture in the text: ${introText}`);
assert(read.report.picturesElsewhere.includes("worlds/home/hidden.webp"), `a picture outside the module is reported: ${JSON.stringify(read.report)}`);
// Inline rolls as Maelstrom's roll chips, a check as its action link (what the story renderer draws).
const { splitInlineRolls } = await import("../shared/text/inlineRolls.mjs");
const { splitActionLinks } = await import("../shared/text/actionLinks.mjs");
const rolls = splitInlineRolls(introText).filter((piece) => "formula" in piece).map((piece) => `${piece.formula}${piece.label ? ` ${piece.label}` : ""}`);
assert(["1d20+2 Luck", "1d4", "2d6 Fall"].every((roll) => rolls.includes(roll)), `inline rolls are roll chips: ${JSON.stringify(rolls)} in ${introText}`);
const checks = splitActionLinks(introText, [{ kind: "check", options: [{ value: "dexterity", label: "Dexterity" }] }]).filter((piece) => "action" in piece);
assert(checks.some((piece) => piece.action.type === "test" && piece.action.dc === 15), `a check is an action link: ${introText}`);
// dnd5e's key=value enrichers as the renderer reads them; a formula it does not draw, and an activity's damage with
// nothing to roll, their labels.
const vault = read.records.find((r) => r.name === "1. The Vault").data.text;
assert(vault.includes("[[/check ins 14]] (passive) notices") && vault.includes(`<link class="encounter" recordname="encounter.jrn1-pg1@Test Adventure">back up</link>`) && read.records.find((r) => r.name === "02. The Tower · Cellar")?.data.foundryScene.background.src === "images/Crypt Map.webp", `a passive check, a link relative to its journal, a cellar under the picture: ${vault}`);
assert(vault.includes("Dodge [[/save dex 15]]") && vault.includes("spot [[/skill perception 12]]{the trap}") && vault.includes("take Double and the blast."), `enrichers and odd rolls: ${vault}`);
// No Foundry markup left as words anywhere: every [[...]] in every record's text is a chip or a button.
const rolls5e = [
  { kind: "check", options: [{ value: "dexterity", label: "Dexterity" }] },
  { kind: "save", options: [{ value: "dexterity", label: "Dexterity" }] },
  { kind: "skill", options: [{ value: "perception", label: "Perception" }, { value: "insight", label: "Insight" }] },
];
for (const record of read.records) {
  for (const value of JSON.stringify(record.data).match(/"(?:[^"\\]|\\.)*\[\[(?:[^"\\]|\\.)*"/g) ?? []) {
    const text = JSON.parse(value);
    const left = splitActionLinks(text, rolls5e).flatMap((piece) => ("text" in piece ? splitInlineRolls(piece.text).filter((p) => "text" in p).map((p) => p.text) : []));
    assert(!left.some((words) => words.includes("[[")), `${record.name}: Foundry markup left as words: ${JSON.stringify(left)}`);
  }
}
assert(read.records.find((r) => r.name === "Turn the Dead")?.type === "specialability" && read.records.find((r) => r.name === "Crypt Warden")?.data.category === "General", "a class feature is a special ability (never a feat the wizard offers); a feat keeps its category");
assert(read.records.find((r) => r.name === "Crypt Sounds").data.tablerows["id-00001"].results["id-00001"].result === "Drip: Dripping.", "a result's name and description both kept");
assert(read.records.find((r) => r.name === "01. The Crypt").data.foundryScene.tiles.some((tile) => tile._id === "t3" && tile.texture.src === "images/roof.png"), "an older tile's picture (img) kept");
// Links: out of the module, its words and where it led; the older @Actor[id] form, a link to the record.
assert(introText.includes("Owlbear <i>(in the Foundry module other-mod)</i>") && read.report.otherModules["other-mod"] === 1, `a link into another module: ${introText}`);
assert(introText.includes('<link class="npc" recordname="npc.act1@Test Adventure">ghoul</link>'), `an @Actor[id] link: ${introText}`);
// A PDF page: its name, and reported.
assert(read.records.find((r) => r.name === "Handout")?.data.text.includes("pdf") && read.report.pages.some((p) => p.type === "pdf"), "a PDF page is named and reported");
// The NeDB pack: the newest line of an id, a deleted one gone; the v9 "data" read as "system".
const lantern = read.records.find((r) => r.name === "Old Lantern");
assert(lantern?.type === "item" && lantern.data.cost === "2 sp" && /mended/.test(lantern.data.description) && !read.records.some((r) => r.name === "Broken Thing"), `a NeDB pack: ${JSON.stringify(lantern)}`);
// Skipped packs are reported, never silent.
assert(read.report.skipped.length === 2 && read.report.skipped.some((s) => s.type === "Macro") && read.report.skipped.some((s) => /not in the module/.test(s.why)), `skipped packs: ${JSON.stringify(read.report.skipped)}`);
const lines = require("../electron/importers/foundryModule.cjs").reportLines(read.report);
assert(lines.some((line) => /Pack "macros" not read/.test(line)) && lines.some((line) => /Pack "gone" not read/.test(line)) && lines.some((line) => /playlist/.test(line)) && lines.some((line) => /other-mod \(1\)/.test(line)), `the GM is told: ${JSON.stringify(lines)}`);
assert(read.report.playlists[0]?.name === "Crypt Ambience" && read.report.playlists[0].tracks === 1 && read.report.playlists[0].inPack === 1, `playlists listed: ${JSON.stringify(read.report.playlists)}`);
// A spell and a feature as their own records, in the 5E fields.
const bolt = read.records.find((r) => r.type === "spell").data;
assert(bolt.level === 1 && bolt.school === "Necromancy" && bolt.castingtime === "1 action" && bolt.range === "120 feet" && bolt.components === "V, S" && bolt.duration === "Instantaneous" && bolt.description.includes("[[/r 3d4+3]]"), `the spell: ${JSON.stringify(bolt)}`);
const warden = read.records.find((r) => r.type === "feat").data;
assert(warden.prerequisite === "Wisdom 13" && /restless dead/.test(warden.text), `the feature: ${JSON.stringify(warden)}`);
// The character: a pregenerated character the 5E wizard takes whole (read as an import is, its numbers worked out).
const mira = read.records.find((r) => r.type === "pregencharsheet");
assert(mira?.name === "Mira Vell" && mira.data.picture === "images/roof.png", `the character: ${JSON.stringify(mira)}`);
const { fromFg5eCharacter } = await import("../shared/dnd5e/fgcharacter.mjs");
const rules5e = await import("../shared/dnd5e/rules.mjs");
const sheet = rules5e.derive(fromFg5eCharacter(mira.data, { skillKey: rules5e.skillKey, spellSlug: rules5e.spellSlug, rulesetId: "dnd5e" }));
const wizard = Object.values(sheet.packages ?? {})[0];
assert(sheet.abilities.intelligence.score === 16 && sheet.abilities.intelligence.saveprof === 1 && wizard?.name === "Wizard" && wizard.level === 3 && wizard.subclass === "School of Evocation", `its abilities and class: ${JSON.stringify(sheet).slice(0, 400)}`);
assert(sheet.hp.total === 14 && sheet.spells.includes("Fire Bolt") && sheet.spells.includes("Shield") && sheet.prepared.shield === 1 && sheet.feats.includes("Alert") && sheet.features.includes("Arcane Recovery"), `its hit points, spells and features: ${JSON.stringify({ hp: sheet.hp, spells: sheet.spells, prepared: sheet.prepared, feats: sheet.feats, features: sheet.features })}`);
assert(Object.values(sheet.inventorylist).some((row) => row.name === "Dagger" && row.count === 2) && Object.values(sheet.coins).some((row) => row.name === "GP" && row.amount === 15) && sheet.skills.arcana?.prof === 1 && sheet.languages.includes("Elvish"), `its gear, coins, skills and languages: ${JSON.stringify({ inv: sheet.inventorylist, coins: sheet.coins, skills: sheet.skills, languages: sheet.languages })}`);

// Made a pack, and its map read as the table reads a book's.
const made = makeFoundryPack(mod, { folder: path.join(root, "packs") });
assert(made.ruleset === "D&D 5E" && existsSync(made.file) && made.records === 18 && made.report.skipped.length === 2, `the pack: ${JSON.stringify(made)}`);
const bundle = fgModuleBundle(made.file);
// The tile-only scene: a map on a plain 1000 x 800 background of its colour (a PNG made for the pack), its two tiles and wall kept.
{
  const { unzipSync } = await import("fflate");
  const packed = unzipSync(new Uint8Array(readFileSync(made.file)));
  const plain = packed["maelstrom/backgrounds/scn3.png"];
  assert(plain && Buffer.from(plain).readUInt32BE(16) === 1000 && Buffer.from(plain).readUInt32BE(20) === 800 && Buffer.from(plain.slice(41, 44)).toString("hex") === "102030", `the plain background in the pack: ${plain ? Buffer.from(plain.slice(0, 48)).toString("hex") : "none"}`);
  assert(made.report.plainBackgrounds.join() === "03. The Pool" && !made.report.scenesWithoutPicture.includes("03. The Pool"), `reported as made on a plain background: ${JSON.stringify(made.report)}`);
}
assert(bundle.scenes.length === 6 && bundle.scenes[0].walls === 2 && bundle.scenes[0].lights === 1, `the table's maps: ${JSON.stringify(bundle.scenes)}`);
const extras = Object.values(bundle.extras)[0];
assert(extras.pins.length === 2 && extras.pins[0].text === "1. The Vault" && extras.pins[0].link.id === "encounter.jrn1-pg2@Test Adventure", `the map pin: ${JSON.stringify(extras.pins)}`);
// The stairs on the table: a teleport to the other floor's scene.
const { unzipSync, strFromU8 } = await import("fflate");
const bundled = JSON.parse(strFromU8(unzipSync(bundle.bytes, { filter: (f) => f.name === "bundle.json" })["bundle.json"])).adventureData.scenes;
const groundScene = bundled.find((s) => /Ground/.test(s.name));
const upId = bundled.find((s) => /Upstairs/.test(s.name))._id;
assert(groundScene.regions[0].flags.kraken.to.sceneId === upId, `the table's stairs go to the upstairs scene: ${JSON.stringify(groundScene.regions)}`);
console.log(`ok foundry import: a module's pack (LevelDB log) read without Foundry; ${made.records} records (map, story with links and read-aloud, a 2024 creature's attack worked out, item, table); its map on the table with walls, light, sound, roof and a pin to its page`);

// ---- The gate (npm run foundry-conversion): the pack against the module, field by field ----------------------------
const { spawnSync } = await import("node:child_process");
const { readEntries } = require("../electron/packs.cjs");
const { zipWriter } = await import("../shared/zipWriter.mjs");
const run = (script, ...args) => {
  const done = spawnSync(process.execPath, [path.join(import.meta.dirname, script), ...args], { encoding: "utf8" });
  return { code: done.status, out: `${done.stdout}${done.stderr}` };
};
// A copy of a pack with its records changed (and files added), as an older importer or the GM left one.
function rewritePack(from, to, change, extra = {}) {
  const names = [];
  readEntries(from, (name) => (names.push(name), false));
  const all = readEntries(from, names);
  const records = change(JSON.parse(Buffer.from(all["records.json"]).toString("utf8")));
  const writer = zipWriter(to);
  for (const name of names) writer.add(name, name === "records.json" ? Buffer.from(JSON.stringify(records)) : Buffer.from(all[name]));
  for (const [name, bytes] of Object.entries(extra)) writer.add(name, bytes);
  writer.end();
  return to;
}
// The pack's format and its lists (every record opens, tables roll, links open: the new kinds too).
const format = run("kpack-check.mjs", made.file);
const lists = run("check-pack-lists.mjs", made.file);
assert(format.code === 0 && lists.code === 0 && /^ok Test Adventure/m.test(lists.out), `kpack-check and pack-lists pass the pack (picture links open their image records):\n${format.out}\n${lists.out}`);
const passed = run("foundry-conversion.mjs", mod, made.file);
assert(passed.code === 0 && /^ok journal pages: 3 records/m.test(passed.out) && /^ok actors: 2 records/m.test(passed.out) && /^ok items: 5 records/m.test(passed.out) && /^ok scenes: 3 records/m.test(passed.out) && /^ok tables: 1 records/m.test(passed.out), `the gate passes the importer's pack:\n${passed.out}`);
assert(/^gap pack "macros"/m.test(passed.out) && /^gap playlists: 1/m.test(passed.out) && /^gap links into other modules.*: 1/m.test(passed.out) && /^gap pictures outside the module: 1/m.test(passed.out) && /^source pack "gone"/m.test(passed.out), `the gate names what has no place in a pack:\n${passed.out}`);
// What an older importer (or a broken one) made: a character as an NPC, a spell as an item, rolls flattened, a
// picture dropped, a wall and a page lost. Each is named, and the gate fails.
const older = (records) =>
  records
    .filter((r) => r.name !== "1. The Vault")
    .map((r) => {
      if (r.type === "pregencharsheet") return { ...r, id: r.id.replace("pregencharsheet.", "npc."), type: "npc", data: { ...r.data, fgPath: r.data.fgPath.replace("pregencharsheet.", "npc.") } };
      if (r.type === "spell") return { ...r, id: r.id.replace("spell.", "item."), type: "item", data: { name: r.name, description: "<p>A bolt deals 3d4+3 necrotic damage.</p>", fgPath: r.data.fgPath.replace("spell.", "item.") } };
      if (r.name === "Introduction") return { ...r, data: { ...r.data, text: r.data.text.replace(/\[\[\/r ([^\]#]+?)(?: #([^\]]*))?\]\]/g, "$2").replace(/<link class="imagewindow"[^>]*>[^<]*<\/link>/, "") } };
      if (r.name === "01. The Crypt") return { ...r, data: { ...r.data, foundryScene: { ...r.data.foundryScene, walls: r.data.foundryScene.walls.slice(1) } } };
      return r;
    });
const oldPack = rewritePack(made.file, path.join(root, "older.kpack"), older);
const failed = run("foundry-conversion.mjs", mod, oldPack);
assert(failed.code === 1 && /^FAIL journal pages/m.test(failed.out) && /MISSING records: 1/.test(failed.out) && /lost {3}picture in the text/.test(failed.out) && /lost {3}inline roll/.test(failed.out), `the gate fails a page lost, a picture and rolls dropped:\n${failed.out}`);
assert(/^FAIL actors/m.test(failed.out) && /change record type.*pregencharsheet.*npc/.test(failed.out) && /^FAIL items/m.test(failed.out) && /change record type.*spell.*item/.test(failed.out) && /^FAIL scenes/m.test(failed.out) && /lost {3}wall: 1/.test(failed.out), `the gate fails a character as an NPC, a spell as an item, a wall lost:\n${failed.out}`);
console.log("ok foundry conversion gate: the importer's pack passes (playlists, macro packs, other modules' links and outside pictures named as gaps); an older pack fails on each loss");

// ---- The repair (npm run repair-foundry-packs): the importer's fixes in, the GM's additions kept ----------------------
const gmArt = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#ccaa00" } }).webp().toBuffer();
const gmMap = { id: "test-adventure:image.gm-map", type: "image", name: "The GM's Map", visibility: "gm", source: "Test Adventure", data: { name: "The GM's Map", image: { layers: { layer: [{ bitmap: "images/gm-key.webp" }] } }, fgPath: "image.gm-map@Test Adventure" } };
const gmPack = rewritePack(made.file, path.join(root, "packs", "D&D 5E", "GM Copy.kpack"), (records) => [...older(records).map((r) => (r.name === "Silver Key" ? { ...r, data: { ...r.data, cost: "7 gp", bookcost: "5 gp", picture: "images/gm-key.webp", shopnote: "The GM's own" } } : r)), gmMap], { "images/gm-key.webp": gmArt });
const dryRun = run("repair-foundry-packs.mjs", mod, gmPack, "--dry");
const dryReport = JSON.parse(dryRun.out)[0];
assert(dryRun.code === 0 && dryReport.kindChanged === 2 && dryReport.added === 1 && dryReport.keptRecords === 1 && !existsSync(path.join(path.dirname(gmPack), ".repair-backup")), `the dry run says, changes nothing: ${dryRun.out}`);
const repaired = run("repair-foundry-packs.mjs", mod, gmPack);
assert(repaired.code === 0 && existsSync(path.join(path.dirname(gmPack), ".repair-backup", "GM Copy.kpack")), `the repair runs and keeps a backup: ${repaired.out}`);
const after = JSON.parse(Buffer.from(readEntries(gmPack, ["records.json"])["records.json"]).toString("utf8"));
const afterFiles = [];
readEntries(gmPack, (name) => (afterFiles.push(name), false));
const keyAfter = after.find((r) => r.name === "Silver Key");
assert(keyAfter.data.cost === "7 gp" && keyAfter.data.picture === "images/gm-key.webp" && keyAfter.data.shopnote === "The GM's own" && afterFiles.includes("images/gm-key.webp") && after.some((r) => r.name === "The GM's Map"), `the GM's price, picture, field, file and map are kept: ${JSON.stringify(keyAfter)}`);
assert(after.find((r) => r.name === "Mira Vell")?.type === "pregencharsheet" && !after.some((r) => r.type === "npc" && r.name === "Mira Vell") && after.find((r) => r.name === "Grave Bolt")?.type === "spell", "the importer's fixes arrive: the character is a character, the spell a spell");
assert(after.find((r) => r.name === "Introduction").data.text.includes("[[/r 1d20+2 #Luck]]") && after.some((r) => r.name === "1. The Vault"), "the rolls are back, the lost page too");
const afterGate = run("foundry-conversion.mjs", mod, gmPack);
assert(afterGate.code === 0, `the repaired pack passes the gate:\n${afterGate.out}`);
console.log("ok foundry repair: --dry changes nothing; the repair brings the importer's fixes and keeps the GM's price, picture, fields, files and records (backup kept); the gate passes it");

// ---- Another system (pf2e: Maelstrom has no such game): the common fields, and said so ---------------------------------
const pf = path.join(root, "pf-module");
mkdirSync(path.join(pf, "packs", "stuff"), { recursive: true });
mkdirSync(path.join(pf, "art"), { recursive: true });
await sharp({ create: { width: 64, height: 64, channels: 3, background: "#113355" } }).webp().toFile(path.join(pf, "art", "imp.webp"));
writeFileSync(path.join(pf, "module.json"), JSON.stringify({ id: "pf-module", title: "PF Test", relationships: { systems: [{ id: "pf2e" }] }, packs: [{ name: "stuff", path: "packs/stuff", type: "Adventure" }] }));
writeFileSync(path.join(pf, "packs", "stuff", "000003.log"), logOf([["!adventures!pfa", { _id: "pfa", name: "PF", actors: [{ _id: "imp1", name: "Imp", type: "npc", img: "modules/pf-module/art/imp.webp", system: { details: { publicNotes: "<p>A small fiend.</p>" }, abilities: { str: { mod: 1 } } } }, { _id: "hero1", name: "Valeros", type: "character", system: { details: { biography: { value: "<p>A fighter.</p>" } } } }], items: [{ _id: "sp9", name: "Daze", type: "spell", system: { description: { value: "<p>Cloud a mind.</p>" }, level: { value: 1 } } }, { _id: "ft9", name: "Power Attack", type: "action", system: { description: { value: "<p>Swing hard.</p>" } } }] }]]));
writeFileSync(path.join(pf, "packs", "stuff", "CURRENT"), "MANIFEST-000001\n");
const pfRead = readFoundryModule(pf);
pfRead.done();
const imp = pfRead.records.find((r) => r.name === "Imp");
assert(pfRead.info.ruleset === "PF2E" && pfRead.report.game.hasGame === false && /no game/.test(pfRead.report.game.note), `pf2e is said to have no game: ${JSON.stringify(pfRead.report.game)}`);
assert(imp.type === "npc" && imp.data.picture === "art/imp.webp" && /small fiend/.test(imp.data.text) && imp.data.type === "Npc" && imp.data.ac === undefined && imp.data.abilities === undefined, `a pf2e creature keeps the common fields, no dnd5e ones: ${JSON.stringify(imp.data)}`);
assert(pfRead.records.find((r) => r.name === "Valeros")?.type === "pregencharsheet" && pfRead.records.find((r) => r.name === "Daze")?.type === "spell" && pfRead.records.find((r) => r.name === "Power Attack")?.type === "feat", "a pf2e character, spell and action as their kinds");
const pfMade = makeFoundryPack(pf, { folder: path.join(root, "packs") });
const pfGate = run("foundry-conversion.mjs", pf, pfMade.file);
assert(pfGate.code === 0, `the gate passes a pf2e pack:\n${pfGate.out}`);
console.log("ok foundry other systems: a pf2e module's creature, character, spell and action keep name, picture, description and type; the report says Maelstrom has no pf2e game");

// The GM's own Foundry modules, by id (this computer only; licensed content is never in the repository).
const { foundryModulePath } = require("../electron/foundryData.cjs");
for (const id of process.argv.slice(2)) {
  const local = readFoundryModule(foundryModulePath(id));
  local.done();
  const maps = local.records.filter((r) => r.type === "image").length;
  console.log(`ok ${id}: ${local.records.length} records (${maps} maps) from ${JSON.stringify(local.counts)}`);
}
