import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createRequire } from "node:module";
import { zipSync, unzipSync, strToU8 } from "fflate";

const require = createRequire(import.meta.url);
const { cleanBookFixFlags, toggleBookFixFlag, inspectBookFixes, applyBookFixes } = require("../electron/bookFixes.cjs");
const { createMapState } = require("../electron/mapState.cjs");
const { savedOptions } = require("../electron/table/options.cjs");

function makeSampleKpack(dir) {
  const file = path.join(dir, "Test Adventure.kpack");
  const manifest = {
    format: "kraken-pack",
    version: 3,
    name: "Test Adventure",
    title: "Test Adventure (5E)",
    ruleset: "D&D 5E",
    kind: "adventure",
    hasBook: true,
    records: 4,
  };
  const records = [
    {
      id: "test:image.id-00001",
      type: "image",
      name: "Crypt Level 1",
      visibility: "gm",
      source: "Test Adventure",
      data: {
        name: "Crypt Level 1",
        fgPath: "image.id-00001@Test Adventure",
        kraken: {
          walls: [
            { id: "w1", x1: 0, y1: 0, x2: 100, y2: 0, kind: "wall", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 0, ds: 0, toggle: "none", threshold: null, hidden: false },
            { id: "d1", x1: 100, y1: 0, x2: 150, y2: 0, kind: "door", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 1, ds: 0, toggle: "none", threshold: null, hidden: false },
            { id: "d2", x1: 150, y1: 0, x2: 200, y2: 0, kind: "door", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 1, ds: 0, toggle: "none", threshold: null, hidden: false },
            { id: "s1", x1: 200, y1: 0, x2: 250, y2: 0, kind: "secret", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 2, ds: 0, toggle: "gm", threshold: null, hidden: false },
          ],
          lights: [
            { id: "l1", x: 50, y: 50, bright: 20, dim: 40, color: "#ffb347", on: true },
          ],
          regions: [
            { id: "r1", kind: "trap", name: "Dart Trap", note: "DC 13", points: [10, 10, 40, 10, 40, 40, 10, 40] },
          ],
        },
      },
    },
    {
      id: "test:reference.refmanualdata.id-00001",
      type: "refpage",
      name: "Entry Hall",
      visibility: "gm",
      source: "Test Adventure",
      data: {
        name: "Entry Hall",
        fgPath: "reference.refmanualdata.id-00001@Test Adventure",
        blocks: {
          "id-00001": { blocktype: "text", frame: "", text: "<p>Old typo prose.</p>" },
        },
      },
    },
    {
      id: "test:npc.id-00001",
      type: "npc",
      name: "Skeleton Guard",
      visibility: "gm",
      source: "Test Adventure",
      data: { fgPath: "npc.id-00001@Test Adventure", ac: 13, hp: 13 },
    },
    {
      id: "test:npc.id-00002",
      type: "npc",
      name: "Crypt Boss",
      visibility: "gm",
      source: "Test Adventure",
      data: { fgPath: "npc.id-00002@Test Adventure", ac: 16, hp: 90 },
    },
  ];
  const bytes = zipSync({
    "kraken-pack.json": strToU8(JSON.stringify(manifest, null, 2)),
    "records.json": strToU8(JSON.stringify(records)),
  });
  fs.writeFileSync(file, Buffer.from(bytes));
  return { file, manifest, records };
}

test("modulePlaytest option defaults to off and persists only when enabled", () => {
  assert.equal(savedOptions({}).modulePlaytest, undefined);
  assert.equal(savedOptions({ modulePlaytest: false }).modulePlaytest, undefined);
  assert.equal(savedOptions({ modulePlaytest: true }).modulePlaytest, true);
});

test("setDoorDefault updates wall.ds separately from live setDoor play clicks", async () => {
  const map = createMapState({ saved: {}, records: { get: () => null, list: () => [] } });
  await map.ready;
  const gm = { role: "dm", name: "GM" };
  map.setScene({
    id: "scene-1",
    name: "Crypt",
    width: 500,
    height: 500,
    grid: { size: 50, type: 1, distance: 5, units: "ft" },
    walls: [
      { id: "d1", x1: 0, y1: 0, x2: 50, y2: 0, door: 1, ds: 0, sight: 20, move: 20 },
      { id: "d2", x1: 50, y1: 0, x2: 100, y2: 0, door: 1, ds: 0, sight: 20, move: 20 },
    ],
    lights: [],
    tokens: [],
    regions: [],
  });
  // Live play click on d2 changes runtime doors only, NOT wall.ds
  map.setDoor("d2", 1, gm);
  assert.equal(map.rawState().doors["scene-1"].d2, 1);
  assert.equal(map.rawState().walls["scene-1"].find((w) => w.id === "d2").ds, 0);

  // Module Playtest starting-state fix on d1 updates wall.ds to 1 (Open)
  map.setDoorDefault("d1", 1, gm);
  assert.equal(map.rawState().walls["scene-1"].find((w) => w.id === "d1").ds, 1);
  assert.equal(map.rawState().doors["scene-1"].d1, undefined);
  const view = map.viewFor(gm, "tok");
  assert.equal(view.doors.find((d) => d.id === "d1").defaultState, 1);
  assert.equal(view.doors.find((d) => d.id === "d1").state, 1);
  assert.equal(view.doors.find((d) => d.id === "d2").defaultState, 0);
  assert.equal(view.doors.find((d) => d.id === "d2").state, 1);
});

test("inspect & apply cherry-picks structural fixes, strips secret found/play state, keeps unchecked campaign tweaks, and creates .kpack.bak", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-book-fixes-"));
  try {
    const { file } = makeSampleKpack(dir);
    const originalBytes = fs.readFileSync(file);
    const bookInfo = { id: "Test Adventure", name: "Test Adventure", title: "Test Adventure (5E)" };
    const sceneId = "fg-test-adventure-crypt-level-1";

    // Simulate campaign map state with BOTH structural fixes AND party-specific play state
    const mapState = {
      frames: { [sceneId]: { image: "image.id-00001", module: "Test Adventure", width: 500, height: 500, base: { x: 0, y: 0 } } },
      walls: {
        [sceneId]: [
          { id: "w1", x1: 0, y1: 0, x2: 120, y2: 0, kind: "wall", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 0, ds: 0, toggle: "none", threshold: null, hidden: false },
          { id: "d1", x1: 100, y1: 0, x2: 150, y2: 0, kind: "door", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 1, ds: 0, toggle: "none", threshold: null, hidden: false },
          { id: "d2", x1: 150, y1: 0, x2: 200, y2: 0, kind: "door", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 1, ds: 0, toggle: "none", threshold: null, hidden: false },
          // Secret door marked found during play — MUST be stripped when promoted!
          { id: "s1", x1: 200, y1: 0, x2: 250, y2: 0, kind: "secret", sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 2, ds: 0, toggle: "gm", threshold: null, hidden: false, found: true },
        ],
      },
      // Party opened BOTH d1 (prose says open!) and d2 (party kicked it open during play)
      doors: { [sceneId]: { d1: 1, d2: 1 } },
      lights: { [sceneId]: [{ id: "l1", x: 50, y: 50, bright: 20, dim: 40, color: "#ffb347", on: false }] },
      // Party disabled the Dart Trap — leave UNCHECKED so book keeps the trap!
      regions: { [sceneId]: [] },
      // Play state that must NEVER touch the book:
      tokens: { [sceneId]: [{ id: "tok1", name: "Bob the Fighter", x: 50, y: 50 }] },
      explored: { [sceneId]: { Alice: [[0, 0, 100, 0, 100, 100]] } },
      drawings: { [sceneId]: [{ id: "dr1", points: [0, 0, 10, 10] }] },
    };

    const bookEdits = new Map([
      ["Test Adventure|id-00001", { name: "Entry Hall (Fixed)", blocks: [{ kind: "text", frame: "", text: "<p>Corrected prose.</p>" }] }],
    ]);

    const campaignRecords = [
      // Book NPC fixed (AC bug fix) -> will be promoted
      { id: "rec-skel", type: "npc", name: "Skeleton Guard", source: "Test Adventure", data: { fgPath: "npc.id-00001@Test Adventure", ac: 14, hp: 13 } },
      // Book NPC nerfed for this specific party -> left UNCHECKED!
      { id: "rec-boss", type: "npc", name: "Crypt Boss", source: "Test Adventure", data: { fgPath: "npc.id-00002@Test Adventure", ac: 12, hp: 45 } },
      // Campaign-only homebrew NPC -> MUST never appear in inspect!
      { id: "rec-home", type: "npc", name: "Party Mascot Goblin", source: "", data: { ac: 10, hp: 7 } },
    ];

    let flags = {};
    flags = toggleBookFixFlag(flags, { book: "Test Adventure", kind: "map", key: sceneId, layer: "walls", on: true });
    flags = toggleBookFixFlag(flags, { book: "Test Adventure", kind: "page", key: "id-00001", on: true });
    assert.deepEqual(cleanBookFixFlags(flags)["Test Adventure"].maps[sceneId], ["walls"]);

    const inspected = inspectBookFixes({ bookId: "Test Adventure", bookFile: file, bookInfo, mapState, bookEdits, records: campaignRecords, flags });
    assert.equal(inspected.writable, true);
    assert.equal(inspected.maps.length, 1);
    assert.equal(inspected.maps[0].layers.find((l) => l.key === "walls")?.flagged, true);
    assert.equal(inspected.maps[0].layers.find((l) => l.key === "regions")?.flagged, false);
    assert.equal(inspected.maps[0].doorStates.length, 2);
    assert.equal(inspected.pages.length, 1);
    assert.equal(inspected.pages[0].flagged, true);
    // Campaign-only NPC excluded!
    assert.equal(inspected.records.length, 2);
    assert.ok(!inspected.records.some((r) => r.id === "rec-home"));

    // Promote ONLY: walls + d1 starting open + page id-00001 + Skeleton Guard
    // Leave UNCHECKED: d2 (party opened it), lights, disabled trap region, nerfed Crypt Boss
    const applied = applyBookFixes({
      bookId: "Test Adventure",
      bookFile: file,
      bookInfo,
      selection: {
        maps: [{ sceneId, layers: ["walls"], doorStates: ["d1"] }],
        pages: ["id-00001"],
        records: ["rec-skel"],
      },
      mapState,
      bookEdits,
      records: campaignRecords,
      flags,
    });

    assert.equal(applied.mapsUpdated, 1);
    assert.equal(applied.doorsUpdated, 1);
    assert.equal(applied.pagesUpdated, 1);
    assert.equal(applied.recordsUpdated, 1);
    assert.equal(applied.backupFile, "Test Adventure.kpack.bak");

    // Verify automatic .kpack.bak matches exact pre-patch bytes
    assert.deepEqual(fs.readFileSync(`${file}.bak`), originalBytes);

    // Inspect the patched .kpack directly
    const patchedEntries = unzipSync(new Uint8Array(fs.readFileSync(file)));
    const patchedRecords = JSON.parse(Buffer.from(patchedEntries["records.json"]).toString("utf8"));
    const imgRec = patchedRecords.find((r) => r.type === "image");
    assert.equal(imgRec.data.kraken.walls.find((w) => w.id === "w1").x2, 120);
    assert.equal(imgRec.data.kraken.walls.find((w) => w.id === "d1").ds, 1); // promoted Open!
    assert.equal(imgRec.data.kraken.walls.find((w) => w.id === "d2").ds, 0); // NOT promoted — stays Closed!
    assert.equal(imgRec.data.kraken.walls.find((w) => w.id === "s1").found, undefined); // secret door `found` stripped!
    assert.equal(imgRec.data.kraken.lights[0].on, true); // unchecked light untouched
    assert.equal(imgRec.data.kraken.regions.length, 1); // unchecked Dart Trap preserved!
    assert.equal(imgRec.data.kraken.tokens, undefined); // play state NEVER written!

    const pageRec = patchedRecords.find((r) => r.type === "refpage");
    assert.equal(pageRec.name, "Entry Hall (Fixed)");
    assert.equal(pageRec.data.blocks["id-00001"].text, "<p>Corrected prose.</p>");
    assert.equal(bookEdits.has("Test Adventure|id-00001"), false); // cleared promoted override

    const skelRec = patchedRecords.find((r) => r.data.fgPath.startsWith("npc.id-00001"));
    const bossRec = patchedRecords.find((r) => r.data.fgPath.startsWith("npc.id-00002"));
    assert.equal(skelRec.data.ac, 14); // promoted fix!
    assert.equal(bossRec.data.hp, 90); // unchecked party nerf untouched in book!

    // Fresh campaign loads patched map cleanly via mapState.seed()
    const freshMap = createMapState({ saved: {}, records: { get: () => null, list: () => [] } });
    await freshMap.ready;
    freshMap.seed(sceneId, { own: imgRec.data.kraken });
    assert.equal(freshMap.rawState().walls[sceneId].find((w) => w.id === "d1").ds, 1);
    assert.equal(freshMap.rawState().walls[sceneId].find((w) => w.id === "d2").ds, 0);
    assert.equal(freshMap.rawState().regions[sceneId].length, 1);
    assert.equal(freshMap.rawState().tokens[sceneId], undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
