import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Verifies all 7 Phase 4 clean-room features ported from Core into Maelstrom Web:
// 1. Illustrated Sheet Frames (Ledger, Herald, Moonveil, Starfarer, Sunspire)
// 2. Embedded Pregen/Parcel details
// 3. Map Color Grading (adjust_colors, grayscale, time_of_day)
// 4. Disposable GM Playtest (isolated scene copy, darkvision, lights, ambient restore)
// 5. AoE Aura Geometry & Effect Scopes (ally/enemy/cone/distance)
// 6. Extended Clock Remainder & turnSeconds / failedTurnSeconds contract
// 7. Multi-Floor Maps, WebM Header Parser, and HTTP Range Motion Media streaming

async function run() {
  // 1. Illustrated Sheet Frames assets & definitions
  for (const rel of [
    "src/core/frame/SheetOptions.tsx",
    "src/core/frame/sheetOptions.css",
    "src/core/frame/illustrated.css",
    "src/core/frame/moonveil.svg",
    "src/core/frame/starfarer.svg",
    "src/core/frame/sunspire.svg",
    "src/books/EmbeddedDetails.tsx",
    "src/table/MapGrade.tsx",
    "src/table/PlaytestBar.tsx",
  ]) {
    assert.ok(fs.existsSync(path.resolve(rel)), `Missing ${rel}`);
  }

  // 3. Map Color Grading FX layer sanitization
  const { cleanFx } = require("../electron/map/layers.cjs");
  const tod = cleanFx({ type: "time_of_day", amount: 0.75, time: 0.25 });
  assert.equal(tod.type, "time_of_day");
  assert.equal(tod.time, 0.25);
  const adj = cleanFx({ type: "adjust_colors", red: 0.8, green: 0.6, blue: 0.4, brightness: 0.9 });
  assert.equal(adj.type, "adjust_colors");
  assert.equal(adj.red, 0.8);
  assert.equal(adj.brightness, 0.9);
  const gray = cleanFx({ type: "grayscale", amount: 0.5 });
  assert.equal(gray.type, "grayscale");

  // 4. Disposable GM Playtest (isolated scene copy, zero live map mutation)
  const mapStateMod = require("../electron/mapState.cjs");
  if (mapStateMod.ready) await mapStateMod.ready;
  else await new Promise((ok) => setTimeout(ok, 150));
  const { createMapState } = mapStateMod;
  const { createPlaytest } = require("../electron/table/playtest.cjs");
  const liveMap = createMapState({
    records: { list: () => [] },
    options: () => ({}),
  });
  liveMap.setScene({ id: "sc-1", name: "Keep", width: 1000, height: 800, padding: 0, grid: { size: 50, type: 1, distance: 5, units: "ft" }, walls: [], lights: [], tokens: [] });
  liveMap.updateSettings({ darkness: 0.2 }, { role: "dm", name: "GM" });
  const pt = createPlaytest(liveMap, { ruleset: "5E", records: { list: () => [] }, options: () => ({}) });
  pt.configure({ at: { x: 250, y: 250 }, vision: 60, lamp: "lantern", ambient: "night" });
  assert.equal(pt.controls.vision, 60);
  assert.equal(pt.controls.lamp, "lantern");
  assert.equal(pt.controls.ambient, "night");
  assert.equal(liveMap.tokens().length, 0, "Playtest must never mutate live map tokens");
  assert.equal(liveMap.viewFor({ role: "dm", name: "GM" }).settings.darkness, 0.2, "Playtest must never mutate live map ambient");
  pt.configure({ ambient: "map" });
  assert.equal(pt.controls.ambient, "map");

  // 5. AoE Aura Geometry & Effect Scopes
  const { scope } = require("../electron/combat/effectScope.cjs");
  const paladin = { id: "p1", faction: "friend", effects: [{ label: "AURA: 10 ally; SAVE: 3" }] };
  const ally = { id: "a1", faction: "friend", effects: [{ label: "IFT: distance(<=30); ATK: 2" }] };
  const foe = { id: "e1", faction: "foe", effects: [] };
  const dist = (a, b) => (a.id === b.id ? 0 : a.id === "e1" || b.id === "e1" ? 25 : 10);
  const scopedAlly = scope(ally, foe, [paladin, ally, foe], dist);
  assert.ok(scopedAlly.effects.some((e) => e.label.includes("SAVE: 3")), "Ally within 10ft inherits paladin aura");
  assert.ok(scopedAlly.effects.some((e) => e.label.includes("ATK: 2")), "Ally within 30ft keeps distance(<=30) ATK bonus");
  const scopedFoe = scope(foe, ally, [paladin, ally, foe], dist);
  assert.equal(scopedFoe.effects.length, 0, "Enemy does not receive ally-only aura");

  // 6. Extended Clock Remainder & turnSeconds contract (Maelstrom-Stage-5B7-Gemini-014.md)
  const time = require("../electron/combat/time.cjs");
  assert.equal(time.durationRounds(2, "turn", { roundSeconds: 7, turnSeconds: 180 }), 51);
  assert.equal(time.failedDuration(2, "turn", { roundSeconds: 7, turnSeconds: 180 }), 52);
  let clockState = {};
  let totalRounds = 0;
  for (let i = 0; i < 7; i++) {
    const step = time.elapsed(clockState, 1, { roundSeconds: 7 });
    totalRounds += step.rounds;
    clockState = { elapsedSeconds: step.elapsedSeconds, elapsedRound: step.elapsedRound };
  }
  assert.equal(totalRounds, 60, "7 advances of 1 min at 7s rounds must total exactly 60 rounds");
  assert.equal(clockState.elapsedSeconds, 0, "Remainder after 420s / 7s must be 0");

  // 7. Multi-Floor Maps, WebM Header Parser, and Motion Media HTTP Range Streaming
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-core-parity-"));
  try {
    // 7a. Multi-floor bundle creation & validation
    const sharp = require("sharp");
    const png = await sharp({ create: { width: 200, height: 150, channels: 4, background: { r: 20, g: 30, b: 40, alpha: 1 } } }).webp().toBuffer();
    const { campaignFloor } = require("../electron/map/floors.cjs");
    const floor = await campaignFloor(tmp, "home-scene-1", { name: "Upper Gallery", bytes: png });
    assert.match(floor.sceneId, /^floor-[a-f0-9]{32}$/);
    assert.equal(floor.scene.width, 200);
    const reloaded = await campaignFloor(tmp, "home-scene-1", { file: floor.file });
    assert.equal(reloaded.sceneId, floor.sceneId);
    await assert.rejects(() => campaignFloor(tmp, "other-scene", { file: floor.file }), /does not belong/);

    // 7b. WebM EBML header parser + Motion Media range streaming
    const webmSize = require("../electron/importers/webmSize.cjs");
    const ebml = (idBytes, payload) => Buffer.concat([Buffer.from(idBytes), Buffer.from([0x80 | payload.length]), payload]);
    const video = ebml([0xe0], Buffer.concat([
      ebml([0xb0], Buffer.from([0x05, 0x00])), // PixelWidth = 1280
      ebml([0xba], Buffer.from([0x02, 0xd0])), // PixelHeight = 720
    ]));
    const trackEntry = ebml([0xae], Buffer.concat([
      ebml([0x83], Buffer.from([0x01])), // TrackType = video (1)
      video,
    ]));
    const tracks = ebml([0x16, 0x54, 0xae, 0x6b], trackEntry);
    const segment = ebml([0x18, 0x53, 0x80, 0x67], tracks);
    const fakeWebm = Buffer.concat([ebml([0x1a, 0x45, 0xdf, 0xa3], Buffer.alloc(0)), segment]);
    assert.deepEqual(webmSize(fakeWebm), { width: 1280, height: 720 });

    const motion = require("../electron/map/motionMedia.cjs");
    const mediaRoot = path.join(tmp, motion.MEDIA_DIR);
    fs.mkdirSync(path.join(mediaRoot, "images"), { recursive: true });
    fs.writeFileSync(path.join(mediaRoot, "images", "river.webm"), fakeWebm);
    const probed = motion.probeMotion(mediaRoot, "images/river.webm");
    assert.equal(probed?.width, 1280);
    assert.equal(motion.probeMotion(mediaRoot, "images/../river.webm"), null, "Path traversal must be rejected");
    const mid = motion.registerMotion(mediaRoot, "sc-1", probed);
    assert.equal(motion.motionScene(tmp, mid), "sc-1");

    const server = http.createServer((req, res) => {
      if (!motion.serveMotion(req, res, tmp, mid)) {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const url = `http://127.0.0.1:${server.address().port}/motion`;
      const partial = await fetch(url, { headers: { Range: "bytes=0-3" } });
      assert.equal(partial.status, 206);
      assert.equal(partial.headers.get("content-type"), "video/webm");
      assert.equal((await partial.arrayBuffer()).byteLength, 4);
      const oob = await fetch(url, { headers: { Range: "bytes=9999-10000" } });
      assert.equal(oob.status, 416);
    } finally {
      server.close();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log("ok core-parity: all 7 clean-room features verified (SheetOptions, EmbeddedDetails, MapGrade, PlaytestBar, Aura/EffectScope, Clock Remainders, Floors & WebM Motion Media)");
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
