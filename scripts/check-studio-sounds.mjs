// Map Studio's Sounds at the table (electron/studio/krakenBridge.cjs, electron/mapState.cjs fromStudio):
// a sound placed in Map Studio reaches the scene's placed sounds on Save to Kraken; the table's
// sounds open in Map Studio and come back the same; a sound placed at the table survives a save
// from a project that never held the table's sounds; Map Studio's checks clean a project's sounds;
// an export's walls.json lists them.
import "./loopback.mjs";
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const bridge = require("../electron/studio/krakenBridge.cjs");
const assets = require("../electron/studio/assets.cjs");
const { bookWalls } = require("../electron/studio/agentTools.cjs");
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await assets.configure({ dataDir: mkdtempSync(path.join(tmpdir(), "kraken-studio-sounds-")) });
await assets.whenReady();
const sharp = require("sharp");
const picture = await assets.imageImport(await sharp({ create: { width: 1400, height: 1000, channels: 3, background: "#334433" } }).png().toBuffer(), "Cave");

// A padded scene: the grid's origin is not the picture's corner.
const scene = { id: "cave", name: "Cave", width: 1400, height: 1000, padding: 0.25, grid: { size: 70, distance: 5, type: 1 }, tokens: [] };
const origin = bridge.originOf(scene);
const server = createTableServer({});
await server.listen({ port: 0, password: "" });
try {
  const map = server.agent.map;
  map.setScene(JSON.parse(JSON.stringify(scene)));
  const open = (studio = map.studioView().studio) => bridge.projectFor({ view: { ...map.studioView(), studio }, pictureId: picture.id, size: { width: 1400, height: 1000 }, name: "Cave" });
  const save = (project) => map.fromStudio({ ...bridge.masterFrom(project, map.scene()), project });

  // 1. Placed at the table: opens in Map Studio at the picture's point.
  const drips = map.addMapSound({ sound: "ambience/Cave/drips.ogg", name: "Drips", x: origin.x + 140, y: origin.y + 210, radius: 20, volume: 0.5 }, server.agent.seat);
  let project = open();
  assert(project.sounds.length === 1 && project.sounds[0].id === drips.id && project.sounds[0].x === 140 && project.sounds[0].y === 210 && project.sounds[0].radius === 20 && project.sounds[0].volume === 0.5, `the table's sound opens in Map Studio: ${JSON.stringify(project.sounds)}`);

  // 2. Placed in Map Studio: Save to Kraken puts it in the scene's sounds, with the table's own.
  project.sounds.push({ id: "s-wind", name: "Wind", sound: "ambience/Weather/wind.ogg", x: 700, y: 350, radius: 40, volume: 0.9, on: false });
  project = assets.validateProject(JSON.parse(JSON.stringify(project)));
  const counts = save(project);
  assert(counts.sounds === 2, `Save to Kraken counts the sounds: ${JSON.stringify(counts)}`);
  const wind = map.mapSounds().find((s) => s.id === "s-wind");
  assert(wind && wind.x === origin.x + 700 && wind.y === origin.y + 350 && wind.radius === 40 && wind.volume === 0.9 && wind.on === false && wind.sound === "ambience/Weather/wind.ogg", `Map Studio's sound at the table: ${JSON.stringify(wind)}`);
  assert(map.mapSounds().some((s) => s.id === drips.id && s.x === drips.x), "the table's sound is kept with its id");
  assert(server.persisted().map.sounds.cave.length === 2, "the scene's sounds are saved");
  assert(map.studioView().studio?.soundsKept === true, "the table now keeps Map Studio's sounds");

  // 3. Round trip: opened again, the same two; saved again, the same at the table.
  const again = open();
  assert(JSON.stringify(again.sounds.map((s) => [s.id, s.x, s.y, s.radius, s.volume, s.on ?? true])) === JSON.stringify([[drips.id, 140, 210, 20, 0.5, true], ["s-wind", 700, 350, 40, 0.9, false]]), `round trip: ${JSON.stringify(again.sounds)}`);
  const before = JSON.stringify(map.mapSounds());
  save(again);
  assert(JSON.stringify(map.mapSounds()) === before, "saved again, the table's sounds are unchanged");

  // 4. Deleted in Map Studio (a project that holds the table's sounds): gone at the table.
  const less = open();
  less.sounds = less.sounds.filter((s) => s.id !== "s-wind");
  save(less);
  assert(map.mapSounds().length === 1 && map.mapSounds()[0].id === drips.id, `a sound deleted in Map Studio goes: ${JSON.stringify(map.mapSounds())}`);

  // 5. A table-placed sound survives a Map Studio save with none: a project that never held the table's
  // sounds (saved before Map Studio placed sounds, or a floor's own map), with an empty list or none at all.
  const other = { ...scene, id: "hall", name: "Hall" };
  map.setScene(JSON.parse(JSON.stringify(other)));
  const bell = map.addMapSound({ sound: "ambience/Town/bell.ogg", x: 500, y: 500 }, server.agent.seat);
  const old = { version: 1, name: "Hall", width: 1400, height: 1000, grid: 70, walls: [], lights: [], effects: [], regions: [], objects: [] };
  save(assets.validateProject(JSON.parse(JSON.stringify(old))));
  assert(map.mapSounds().length === 1 && map.mapSounds()[0].id === bell.id, `the table's sound survives a save with none: ${JSON.stringify(map.mapSounds())}`);
  const { sounds: _none, ...noKey } = old;
  save(noKey);
  assert(map.mapSounds().length === 1, "and a project with no sounds at all");
  // ...and Map Studio opens it next time (its project kept, the table's sound brought in).
  const kept = open();
  assert(kept.sounds.length === 1 && kept.sounds[0].id === bell.id && kept.soundsSeen === true, `the kept project opens with the table's sound: ${JSON.stringify(kept.sounds)}`);

  // ...while a project with no stamp that placed a sound itself and then deleted it takes it away (an agent's new map).
  const made = { ...old, name: "Made" };
  map.setScene(JSON.parse(JSON.stringify({ ...scene, id: "made", name: "Made" })));
  save(assets.validateProject({ ...made, sounds: [{ id: "s-fire", sound: "ambience/Fire/crackle.ogg", x: 70, y: 70 }] }));
  assert(map.mapSounds().length === 1, "the made map's sound at the table");
  save(assets.validateProject({ ...made, sounds: [] }));
  assert(map.mapSounds().length === 0, `deleted in Map Studio, gone from the table: ${JSON.stringify(map.mapSounds())}`);

  // 6. Map Studio's checks: sounds cleaned (radius, volume clamped), a sound with no sound refused, at most 60.
  const cleaned = assets.validateProject({ ...old, sounds: [{ id: "a", sound: "ambience/x.ogg", x: 10.4, y: 20.6, radius: 2, volume: 3 }] }).sounds[0];
  assert(cleaned.radius === 5 && cleaned.volume === 1 && cleaned.x === 10 && cleaned.y === 21 && cleaned.name === "x.ogg", `a sound cleaned: ${JSON.stringify(cleaned)}`);
  let refused = 0;
  for (const bad of [[{ x: 1, y: 1 }], Array.from({ length: 61 }, (_, i) => ({ sound: "a/b", x: i, y: 0 }))]) {
    try {
      assets.validateProject({ ...old, sounds: bad });
    } catch {
      refused += 1;
    }
  }
  assert(refused === 2, "a sound with no sound, and over 60 sounds, are refused");

  // 7. Export: the walls.json lists the sounds.
  const exported = bookWalls({ ...old, sounds: again.sounds });
  assert(exported.sounds.length === 2 && exported.sounds[1].sound === "ambience/Weather/wind.ogg" && exported.sounds[1].radius === 40 && exported.sounds[1].on === false, `export lists the sounds: ${JSON.stringify(exported.sounds)}`);
  console.log("ok studio sounds: placed in Map Studio they reach the table's scene, round-trip with ids, a deletion goes, a table-placed sound survives a save with none; checked and exported");
} finally {
  await server.stop();
}
