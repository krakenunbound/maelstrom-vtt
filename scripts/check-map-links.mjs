// Links on the table's map (src/table/mapDrops.ts, MapView's drop and pin click): a sound dropped on the map makes a
// sound placed there (an ambience loop) or a sound pin; a book page makes a pin that opens the book at it; a book
// picture makes a pin that opens it (with the editor's Images tab open, an image layer); a record or note a pin as
// before. A sound pin's click plays for the table (the GM's) or on the player's own screen; a player sees the pin
// only when the GM made it public (kraken_label public), with its link; the table serves a folder's sound to a
// player's own screen (a pin or quick slot naming a folder). MapView accepts these drags (it ignored them).
import "./loopback.mjs";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { WebSocket } from "ws";
import { dropOnMap, pinClick } from "../src/table/mapDrops.ts";

const require = createRequire(import.meta.url);
// The table first: it loads the modules the map and records share.
const { createTableServer } = require("../electron/tableServer.cjs");
const { createMapState, geometryReady } = require("../electron/mapState.cjs");
const { createRecordStore } = require("../electron/records.cjs");
const { createSoundLibrary } = require("../electron/sounds.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const same = (a, b, message) => assert(JSON.stringify(a) === JSON.stringify(b), `${message}: ${JSON.stringify(a)}`);

// 1. What a drop makes.
same(dropOnMap({ kind: "sound", sound: "sfx/Effects/Bell", soundKind: "sfx", label: "Bell" }), { do: "pin", text: "Bell", link: { kind: "sound", id: "sfx/Effects/Bell" } }, "an effect dropped: a sound pin");
same(dropOnMap({ kind: "sound", sound: "oneshots/Guard/halt.mp3", soundKind: "oneshots" }), { do: "pin", text: "halt.mp3", link: { kind: "sound", id: "oneshots/Guard/halt.mp3" } }, "a voice dropped: a sound pin");
same(dropOnMap({ kind: "sound", sound: "ambience/Cave", soundKind: "ambience", label: "Cave" }), { do: "map-sound", sound: "ambience/Cave", name: "Cave" }, "an ambience loop dropped: a sound placed on the map");
same(dropOnMap({ kind: "sound", sound: "ambience/Cave/drip.ogg" }), { do: "map-sound", sound: "ambience/Cave/drip.ogg", name: "drip.ogg" }, "its kind from its id");
same(dropOnMap({ kind: "book", book: "B2", page: "id-0007", label: "The Caves" }), { do: "pin", text: "The Caves", link: { kind: "book", id: "B2|id-0007" } }, "a book page dropped: a pin to it");
same(dropOnMap({ kind: "picture", book: "B2", file: "images/map.jpg", label: "Caves map" }), { do: "pin", text: "Caves map", link: { kind: "picture", id: "B2|images/map.jpg" } }, "a book picture dropped: a pin to it");
same(dropOnMap({ kind: "picture", book: "B2", file: "images/map.jpg", label: "Caves map" }, { imagesTab: true }), { do: "tile", book: "B2", file: "images/map.jpg", name: "Caves map" }, "with the Images tab open: an image layer");
same(dropOnMap({ kind: "note", id: "n1", label: "Clue" }), { do: "pin", text: "Clue", link: { kind: "note", id: "n1" } }, "a note: a pin, as before");
same(dropOnMap({ kind: "record", record: "r1", label: "Orc" }), { do: "pin", text: "Orc", link: { kind: "record", id: "r1" } }, "a record: a pin, as before");
assert(dropOnMap({ kind: "sheet", record: "c1" }).do === "none" && dropOnMap(null).do === "none" && dropOnMap({ kind: "dice" }).do === "none", "a character (a token instead), dice and nothing make no pin");
const long = dropOnMap({ kind: "book", book: "B".repeat(100), page: "p".repeat(100) });
assert(long.do === "none" && long.why, "a link too long for a pin is refused, not cut short");
console.log("ok drops: sounds, book pages and pictures, notes and records");

// 2. What a pin's click does.
same(pinClick({ kind: "sound", id: "sfx/Effects/Bell" }, true), { do: "sound", sound: "sfx/Effects/Bell", kind: "sfx", table: true }, "the GM's click plays it for the table");
same(pinClick({ kind: "sound", id: "ambience/Cave" }, false), { do: "sound", sound: "ambience/Cave", kind: "ambience", table: false }, "a player's plays on their own screen");
same(pinClick({ kind: "book", id: "B2|id-0007" }, false), { do: "book", book: "B2", page: "id-0007" }, "a page pin opens the book there");
same(pinClick({ kind: "book", id: "B2" }, true), { do: "book", book: "B2", page: "" }, "a book pin opens the book");
same(pinClick({ kind: "picture", id: "B2|images/a|b.jpg" }, true), { do: "picture", book: "B2", file: "images/a|b.jpg" }, "a picture pin opens it");
same(pinClick({ kind: "note", id: "n1" }, false), { do: "note", id: "n1" }, "a note pin, as before");
same(pinClick({ kind: "fg", id: "soundcontext.id-1@B2" }, true), { do: "fg", id: "soundcontext.id-1@B2" }, "an FG pin goes the FG way");
console.log("ok clicks: a sound plays (the table's for the GM, one's own for a player), pages and pictures open");

// 3. A sound pin on the map: the GM's alone until made public, then a player's with its link.
await geometryReady;
const records = createRecordStore();
const gm = { role: "dm", name: "GM" };
const ann = { role: "player", name: "Ann" };
const map = createMapState({ saved: {}, records });
map.setScene({ id: "pins", name: "Pins", width: 500, height: 500, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" }, lights: [], tokens: [], walls: [] });
map.setSight(false);
const tool = async (args) => JSON.parse((await callTool("kraken_label", args, { table: () => ({ agent: { map, seat: gm } }) })).content[0].text);
const made = await tool({ action: "add", text: "Bell", x: 100, y: 100, icon: "pin", link: { kind: "sound", id: "sfx/Effects/Bell" } });
const pinId = made.id ?? map.labels().find((label) => label.text === "Bell")?.id;
await tool({ action: "add", text: "The Caves", x: 200, y: 100, icon: "pin", link: { kind: "book", id: "B2|id-0007" } });
const seen = () => map.viewFor(ann, "").labels;
assert(!seen().some((label) => label.text === "Bell"), "a player does not see the GM's sound pin");
await tool({ action: "update", id: pinId, public: true });
const shown = seen().find((label) => label.text === "Bell");
assert(shown?.link?.kind === "sound" && shown.link.id === "sfx/Effects/Bell", `made public, the player sees it with its sound: ${JSON.stringify(shown)}`);
assert(map.labels().find((label) => label.text === "The Caves")?.link?.id === "B2|id-0007", "a book page pin keeps its link");
// An ambience folder dropped (the Sound window drags folders): placed as the drop's map-sound message places it.
const drop = dropOnMap({ kind: "sound", sound: "ambience/Cave", soundKind: "ambience", label: "Cave" });
map.addMapSound({ sound: drop.sound, x: 120, y: 80, name: drop.name }, gm);
const placed = map.viewFor(gm, "").mapSounds?.find((item) => item.sound === "ambience/Cave");
assert(placed && placed.name === "Cave" && placed.x === 120, `an ambience folder is placed on the map: ${JSON.stringify(map.viewFor(gm, "").mapSounds)}`);
console.log("ok pins: a sound pin is the GM's until made public, then the player's with its sound; an ambience folder placed");

// 4. A folder's sound to a player's own screen.
const work = mkdtempSync(path.join(tmpdir(), "mvtt-map-links-"));
mkdirSync(path.join(work, "sfx", "Effects", "Bell"), { recursive: true });
writeFileSync(path.join(work, "sfx", "Effects", "Bell", "bell-1.mp3"), "ID3 bell");
const server = createTableServer({ sounds: createSoundLibrary({ folder: work }) });
const { port, hostToken } = await server.listen({ port: 0, password: "" });
const join = (body) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === "ok") resolve({ ws, assetToken: msg.assetToken ?? msg.you?.assetToken ?? msg.token });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...body })));
  });
const host = await join({ name: "GM", hostToken });
const player = await join({ name: "Ann" });
try {
  assert(player.assetToken, "the player has an asset token");
  const folder = await fetch(`http://127.0.0.1:${port}/sound/file?token=${player.assetToken}&id=${encodeURIComponent("sfx/Effects/Bell")}`);
  assert(folder.ok && (await folder.text()) === "ID3 bell", `a folder's sound is served to a player: ${folder.status}`);
  const none = await fetch(`http://127.0.0.1:${port}/sound/file?token=${player.assetToken}&id=${encodeURIComponent("sfx/Effects/Nothing")}`);
  assert(none.status === 404, "a folder with no sounds is not");
} finally {
  host.ws.close();
  player.ws.close();
  await server.close?.();
}
console.log("ok sound: a folder's sound reaches a player's own screen");

// 5. MapView takes these drags (the map's dragover let only records, tracker rows and cards through).
const view = readFileSync(new URL("../src/table/MapView.tsx", import.meta.url), "utf8");
const drops = readFileSync(new URL("../src/table/map/dropHandlers.ts", import.meta.url), "utf8");
const model = readFileSync(new URL("../src/table/map/useMapModel.ts", import.meta.url), "utf8");
const links = readFileSync(new URL("../src/table/map/useMapLinks.ts", import.meta.url), "utf8");
const over = drops.slice(drops.indexOf("onDragOver("), drops.indexOf("onDrop("));
assert(/text\/kraken-slot/.test(over) && /text\/kraken-sound/.test(over), "the map's dragover takes links and sounds (else the drop never comes)");
assert(view.includes("mapDropHandlers(model)") && /dropOnMap\(/.test(drops) && /useMapLinks\(/.test(model) && /pinClick\(/.test(links), "MapView acts on mapDrops' decisions");
console.log("MAP_LINKS_OK");
// Sockets finish closing before the exit (Windows aborts on a handle still closing).
await new Promise((resolve) => setTimeout(resolve, 200));
process.exit(0);
