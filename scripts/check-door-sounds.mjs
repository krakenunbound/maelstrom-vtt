// Doors by what they are made of (shared/map/doors.mjs): the GM sets a door's
// kind (the map editor's Door kind, the door-kind message, kraken_door kind;
// every side of a door), Foundry's door sound is read on import, and opening or
// closing a door plays that kind's sound for every seat (a plain door's, then
// the hand-played door effects, when the kind has none) with the line
// "<character> opens the rusty metal door" in chat: the player's character, the
// GM's voice, else the GM ("GM opens the door"); a
// secret door no player has found is heard and read by the GM alone.
import "./loopback.mjs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { WebSocket } from "ws";
import { cleanDoorKind, doorKindFromFoundry, doorSoundFolders, doorWords, DOOR_KINDS } from "../shared/map/doors.mjs";
import { readWalls } from "../src/foundry/sceneObjects.ts";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { createSoundLibrary } = require("../electron/sounds.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { catalog } = require("../electron/soundCatalog.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// The words and the sound folders.
assert(doorWords("open", "rusty") === "opens the rusty metal door", doorWords("open", "rusty"));
assert(doorWords("close", "") === "closes the door", doorWords("close", ""));
assert(doorWords("open", "grate") === "opens the metal grate", doorWords("open", "grate"));
assert(cleanDoorKind("Wood") === "wood" && cleanDoorKind("stone") === "", "kinds are ours only");
assert(JSON.stringify(doorSoundFolders("rusty", "open")) === JSON.stringify(["sfx/Doors/Rusty/Open", "sfx/Doors/Plain/Open", "sfx/Effects/Doors/Iron Door", "sfx/Effects/Doors/Wooden Door"]), JSON.stringify(doorSoundFolders("rusty", "open")));
assert(doorSoundFolders("", "close")[0] === "sfx/Doors/Plain/Close", "a plain door's close");
assert(doorSoundFolders("", "open", true)[0] === "sfx/Effects/Secret Door", "a secret door with no kind grinds open");
// Every kind's Open and Close (and the plain door's) is a folder the catalogue lists, so kraken_sound folders and docs/sound-folders.md name them.
const made = new Set(catalog().map((item) => item.group));
for (const folder of ["Plain", ...DOOR_KINDS.map((item) => item.folder)]) for (const word of ["Open", "Close"]) assert(made.has(`sfx/Doors/${folder}/${word}`), `the catalogue lists sfx/Doors/${folder}/${word}`);
// Foundry's door sounds: only those that name one of ours.
assert(doorKindFromFoundry("industrialCreaky") === "rusty" && doorKindFromFoundry("jail") === "grate" && doorKindFromFoundry("woodBasic") === "wood" && doorKindFromFoundry("jailHeavy") === "grate" && doorKindFromFoundry("slidingMetalHeavy") === "metal" && doorKindFromFoundry("stoneBasic") === "" && doorKindFromFoundry(undefined) === "", "Foundry's door sounds");
const foundry = readWalls([
  { _id: "fd1", c: [0, 0, 0, 50], door: 1, ds: 0, doorSound: "industrialCreaky" },
  { _id: "fd2", c: [0, 50, 0, 100], door: 1, ds: 0, doorSound: "magicDoor" },
  { _id: "fw", c: [0, 100, 0, 150], door: 0, doorSound: "metal" },
]);
assert(foundry[0].doorKind === "rusty" && foundry[1].doorKind === undefined && foundry[2].doorKind === undefined, `Foundry's walls read: ${JSON.stringify(foundry.map((wall) => wall.doorKind))}`);

// A sound library with sounds for a rusty door's opening and a plain door's closing only.
function wav() {
  const data = Buffer.alloc(1600);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(16000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
const work = mkdtempSync(path.join(tmpdir(), "kraken-doors-"));
for (const group of ["sfx/Doors/Rusty/Open", "sfx/Doors/Plain/Close", "sfx/Doors/Plain/Open", "sfx/Effects/Secret Door"]) {
  mkdirSync(path.join(work, ...group.split("/")), { recursive: true });
  writeFileSync(path.join(work, ...group.split("/"), "one.wav"), wav());
}
const sounds = createSoundLibrary({ folder: work });

function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      inbox.push(msg);
      if (msg.type === "ok") resolve({ ws, inbox, send: (body) => ws.send(JSON.stringify(body)) });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
}
async function waitFor(seat, test, label) {
  const start = Date.now();
  while (Date.now() - start < 3000) {
    const found = seat.inbox.find(test);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`waiting for ${label}`);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
const folderOf = (id) => String(id ?? "").split("/").slice(0, -1).join("/");
const doorLines = (seat) => seat.inbox.filter((msg) => msg.type === "chat" && msg.door);
const soundsHeard = (seat) => seat.inbox.filter((msg) => msg.type === "sound").map((msg) => folderOf(msg.id));

// A Foundry door wall as the GM's import publishes it (readWalls, Foundry's door sound read).
const foundryWall = (id, x1, y1, x2, y2, doorSound) => readWalls([{ _id: id, c: [x1, y1, x2, y2], door: 1, ds: 0, doorSound }])[0];
// A room with a door box (FG's door: four sides, one door), a plain door, and a secret door.
const box = [
  [240, 100, 260, 100],
  [260, 100, 260, 150],
  [260, 150, 240, 150],
  [240, 150, 240, 100],
].map(([x1, y1, x2, y2], n) => ({ id: `fg-9-${n}`, x1, y1, x2, y2, sight: 20, light: 20, sound: 20, move: 20, dir: 0, door: 1, ds: 0 }));
const scene = {
  id: "doorhall",
  name: "Door hall",
  width: 500,
  height: 300,
  padding: 0,
  backgroundColor: "#000",
  grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" },
  lights: [],
  tokens: [],
  walls: [
    { id: "w1", x1: 250, y1: 0, x2: 250, y2: 100, sight: 20, move: 20, door: 0, ds: 0 },
    ...box,
    { id: "w2", x1: 250, y1: 150, x2: 250, y2: 200, sight: 20, move: 20, door: 0, ds: 0 },
    { id: "plain", x1: 250, y1: 200, x2: 250, y2: 250, sight: 20, move: 20, door: 1, ds: 0 },
    // A Foundry door that says it is metal (readWalls: doorSound "metal"), and one with a kind that is not ours.
    { ...foundryWall("fmetal", 450, 0, 450, 50, "metal") },
    { id: "fodd", x1: 450, y1: 50, x2: 450, y2: 100, sight: 20, move: 20, door: 1, ds: 0, doorKind: "stone" },
    { id: "secret", x1: 250, y1: 250, x2: 250, y2: 300, sight: 20, move: 20, door: 2, ds: 0 },
  ],
};

const server = createTableServer({ sounds });
const tool = async (name, args) => JSON.parse((await callTool(name, args, { table: () => server })).content[0].text);
const sockets = [];
try {
  const { port, hostToken } = await server.listen({ port: 0, password: "" });
  const gm = await connect(port, { name: "GM", hostToken });
  const ann = await connect(port, { name: "Ann" });
  sockets.push(gm.ws, ann.ws);
  gm.send({ type: "scene", scene });
  await waitFor(ann, (msg) => msg.type === "map" && msg.sceneId === "doorhall", "Ann's map");
  const agent = server.agent;
  const aldric = agent.records.create({ type: "character", name: "Aldric", owner: "Ann", visibility: "owner", data: {} }, agent.seat);
  agent.records.create({ type: "character", name: "Brynn", owner: "Ann", visibility: "owner", data: {} }, agent.seat);
  await tool("kraken_token_place", { recordId: aldric.id, col: 3, row: 2 });

  // The import's door kinds came through the scene's publish to the table (and only ours).
  const imported = (await tool("kraken_wall", { action: "list" })).walls ?? [];
  assert(imported.find((wall) => wall.id === "fmetal")?.doorKind === "metal", `the Foundry door is metal at the table: ${JSON.stringify(imported.find((wall) => wall.id === "fmetal"))}`);
  assert(!imported.find((wall) => wall.id === "fodd")?.doorKind, "a kind not ours is dropped");
  // The GM sets the door box's kind by one side (the map editor's door-kind message): every side has it.
  gm.send({ type: "door-kind", id: "fg-9-2", kind: "rusty" });
  await settle();
  const walls = (await tool("kraken_wall", { action: "list" })).walls ?? [];
  const sides = walls.filter((wall) => wall.id.startsWith("fg-9-"));
  assert(sides.length === 4 && sides.every((wall) => wall.doorKind === "rusty"), `every side of the door is rusty: ${JSON.stringify(sides.map((wall) => [wall.id, wall.doorKind]))}`);
  // A player cannot; a kind that is not ours is refused; the tool sets it too, and "" makes it plain again.
  ann.send({ type: "door-kind", id: "plain", kind: "metal" });
  await waitFor(ann, (msg) => msg.type === "error" && /Only the GM/.test(msg.reason), "a player cannot set a door's kind");
  let refused = "";
  await tool("kraken_door", { id: "plain", kind: "stone" }).catch((error) => (refused = error.message));
  assert(/wood, metal, rusty, oiled, grate/.test(refused), `stone refused: ${refused || "it was taken"}`);
  const setByTool = await tool("kraken_door", { id: "plain", kind: "wood" });
  assert(setByTool.kind === "wood", `kraken_door kind: ${JSON.stringify(setByTool)}`);
  assert((await tool("kraken_door", { id: "plain", kind: "" })).kind === "", "a plain door again");

  // Ann opens the rusty door (speaking as Aldric): "Aldric opens the rusty metal door", its sound, for every seat.
  ann.send({ type: "door", id: "fg-9-0", as: "Aldric" });
  const opened = await waitFor(gm, (msg) => msg.type === "chat" && msg.door?.action === "open", "the GM reads the open line");
  assert(opened.from === "Aldric" && opened.text === "opens the rusty metal door" && opened.kind === "emote", `the line: ${JSON.stringify(opened)}`);
  assert(folderOf(opened.sound) === "sfx/Doors/Rusty/Open", `the rusty door's own sound: ${opened.sound}`);
  const annOpened = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.action === "open", "Ann reads it too");
  assert(annOpened.sound === opened.sound, "Ann hears the same sound with the line");
  // She closes it, naming no one: her character nearest the door (Aldric, the one with a token). Rusty has no Close: the plain door's.
  ann.send({ type: "door", id: "fg-9-1" });
  const closed = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.action === "close", "the close line");
  assert(closed.from === "Aldric" && closed.text === "closes the rusty metal door", `close line: ${JSON.stringify(closed)}`);
  assert(folderOf(closed.sound) === "sfx/Doors/Plain/Close", `no rusty close sound: the plain door's: ${closed.sound}`);
  // She cannot speak as a character not hers: the line names hers.
  ann.send({ type: "door", id: "plain", as: "Orc King" });
  const plainLine = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.id === "plain", "the plain door's line");
  assert(plainLine.from === "Aldric" && plainLine.text === "opens the door", `a plain door: ${JSON.stringify(plainLine)}`);
  assert(folderOf(plainLine.sound) === "sfx/Doors/Plain/Open", `the plain door's open: ${plainLine.sound}`);

  // The GM's own sounds for one door (its right-click menu, the door-sounds message): a sound for opening, a folder for
  // closing, played over its kind's; a player cannot set them; kraken_door openSound/closeSound "" goes back to its kind's.
  gm.send({ type: "door-sounds", id: "plain", open: "sfx/Effects/Secret Door/one.wav", close: "sfx/Doors/Rusty/Open" });
  const gmMap = await waitFor(gm, (msg) => msg.type === "map" && msg.doors?.some((door) => door.id === "plain" && door.doorSounds?.close), "the GM's map shows the door's own sounds");
  assert(gmMap.doors.find((door) => door.id === "plain").doorSounds.open === "sfx/Effects/Secret Door/one.wav", "the open sound kept");
  ann.send({ type: "door-sounds", id: "plain", open: "sfx/Doors/Plain/Open" });
  await waitFor(ann, (msg) => msg.type === "error" && /Only the GM sets a door's sounds/.test(msg.reason), "a player cannot set a door's sounds");
  const ownMark = doorLines(ann).length;
  ann.send({ type: "door", id: "plain" });
  const ownClose = await waitFor(ann, (msg) => doorLines(ann).length > ownMark && msg.type === "chat" && msg.door?.id === "plain" && msg.door?.action === "close", "the door's own close");
  assert(folderOf(ownClose.sound) === "sfx/Doors/Rusty/Open", `the door's own close folder: ${ownClose.sound}`);
  ann.send({ type: "door", id: "plain" });
  const ownOpen = await waitFor(ann, (msg) => msg !== plainLine && msg.type === "chat" && msg.door?.id === "plain" && msg.door?.action === "open" && doorLines(ann).length > ownMark + 1, "the door's own open");
  assert(ownOpen.sound === "sfx/Effects/Secret Door/one.wav", `the door's own open sound: ${ownOpen.sound}`);
  const cleared = await tool("kraken_door", { id: "plain", openSound: "", closeSound: "" });
  assert(cleared.sounds.open === "" && cleared.sounds.close === "", `back to its kind's: ${JSON.stringify(cleared)}`);
  assert(!(await tool("kraken_wall", { action: "list" })).walls.find((wall) => wall.id === "plain").doorSounds, "no own sounds left on the wall");
  // (Kept with the campaign: checked at the end.)
  await tool("kraken_door", { id: "fg-9-1", closeSound: "sfx/Doors/Plain/Close" });

  // Door sounds are a trigger of the Sound window's like any other: switched off, a door is silent (its line still told).
  const triggers = (await tool("kraken_sound", { action: "triggers" })).triggers;
  const doorTrigger = triggers.find((item) => item.on === "door");
  assert(doorTrigger && doorTrigger.enabled && doorTrigger.sound === "sfx/Doors", `the doors' trigger, on by default: ${JSON.stringify(doorTrigger)}`);
  await tool("kraken_sound", { action: "triggers", triggers: triggers.map((item) => (item.on === "door" ? { ...item, enabled: false } : item)) });
  ann.send({ type: "door", id: "plain" });
  const silent = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.id === "plain" && msg.door?.action === "close" && msg !== ownClose, "the silent close line");
  assert(silent.text === "closes the door" && !silent.sound, `the door trigger off: the line, no sound (${JSON.stringify(silent)})`);
  await tool("kraken_sound", { action: "triggers", triggers });
  ann.send({ type: "door", id: "plain" });
  const heard = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.id === "plain" && msg.door?.action === "open" && msg !== plainLine && msg !== ownOpen, "the open line again");
  assert(folderOf(heard.sound) === "sfx/Doors/Plain/Open", `on again, the door is heard: ${heard.sound}`);

  // The GM's own plain click: "GM closes the door" for everyone, with its sound.
  gm.send({ type: "door", id: "plain" });
  const gmLine = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.id === "plain" && msg.door?.action === "close" && msg.from === "GM", "the GM's click writes its line");
  assert(gmLine.text === "closes the door" && !gmLine.secret, `the GM's line: ${JSON.stringify(gmLine)}`);
  assert(folderOf(gmLine.sound) === "sfx/Doors/Plain/Close", `the GM closed it, heard: ${gmLine.sound}`);
  await waitFor(gm, (msg) => msg.type === "chat" && msg.id === gmLine.id, "the GM reads the line too");
  // The GM speaking as a creature: the line names it.
  gm.send({ type: "door", id: "plain", as: "Orc King" });
  const orcLine = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.id === "plain" && msg.from === "Orc King", "the GM's voice opens it");
  assert(orcLine.text === "opens the door", orcLine.text);
  // The GM speaking as a hidden creature: Ann hears the door, only the GM reads who.
  const lurker = agent.records.create({ type: "npc", name: "Lurker", data: {} }, agent.seat);
  await tool("kraken_token_place", { recordId: lurker.id, col: 6, row: 4, hidden: true });
  const beforeLurk = { heard: soundsHeard(ann).length, lines: doorLines(ann).length };
  gm.send({ type: "door", id: "plain", as: "Lurker" });
  const lurkLine = await waitFor(gm, (msg) => msg.type === "chat" && msg.door?.id === "plain" && msg.from === "Lurker", "the GM reads the hidden creature's line");
  assert(lurkLine.secret && !lurkLine.sound, `the hidden creature's line is the GM's: ${JSON.stringify(lurkLine)}`);
  await waitFor(ann, () => soundsHeard(ann).length > beforeLurk.heard, "Ann hears the door the hidden creature closed");
  await settle();
  assert(doorLines(ann).length === beforeLurk.lines, "Ann does not read who closed it");
  // The agent's kraken_door with as writes the line; without it only the sound.
  await tool("kraken_door", { id: "fg-9-3", state: "open", as: "Brynn" });
  const agentLine = await waitFor(ann, (msg) => msg.type === "chat" && msg.door?.id === "fg-9-3", "the agent's line");
  assert(agentLine.from === "Brynn" && agentLine.text === "opens the rusty metal door", JSON.stringify(agentLine));
  // Locking a closed door is no open or close: no sound, no line.
  await tool("kraken_door", { id: "fg-9-3", state: "closed" });
  await settle();
  const quietFrom = soundsHeard(ann).length;
  await tool("kraken_door", { id: "fg-9-3", state: "locked" });
  await settle();
  assert(soundsHeard(ann).length === quietFrom, "locking sounds nothing");

  // A secret door no player has found: the GM alone hears and reads it.
  const annHeard = soundsHeard(ann).length;
  const annLines = doorLines(ann).length;
  await tool("kraken_door", { id: "secret", state: "open", as: "Orc King" });
  const secretLine = await waitFor(gm, (msg) => msg.type === "chat" && msg.door?.id === "secret", "the GM reads the secret door's line");
  assert(secretLine.secret && folderOf(secretLine.sound) === "sfx/Effects/Secret Door", `secret: ${JSON.stringify(secretLine)}`);
  await settle();
  assert(soundsHeard(ann).length === annHeard && doorLines(ann).length === annLines, "Ann neither hears nor reads the secret door");

  // Audit 1128-131: the table's map with Share off (or shared with other players): the GM alone hears and reads its doors.
  for (const share of [() => agent.shareMap(false), () => agent.shareMap(true, ["Zed"])]) {
    share();
    await settle();
    const offHeard = soundsHeard(ann).length;
    const offLines = doorLines(ann).length;
    await tool("kraken_door", { id: "fmetal", state: "open", as: "Orc King" });
    const lines = doorLines(gm).length;
    await waitFor(gm, () => doorLines(gm).slice(Math.max(0, lines - 1)).some((msg) => msg.door?.id === "fmetal" && msg.door?.action === "open"), "the GM reads the unshared map's door");
    await settle();
    assert(soundsHeard(ann).length === offHeard && doorLines(ann).length === offLines, "Ann neither hears nor reads a door on a map not shown to her");
    await tool("kraken_door", { id: "fmetal", state: "closed" });
    agent.shareMap(true);
    await settle();
  }
  // Shared with Ann (her name in any case) and Zed: she reads and hears its door.
  agent.shareMap(true, ["ann", "Zed"]);
  await settle();
  const sharedLines = doorLines(ann).length;
  await tool("kraken_door", { id: "fmetal", state: "open", as: "Orc King" });
  await waitFor(ann, () => doorLines(ann).length > sharedLines && doorLines(ann).at(-1).door?.id === "fmetal", "Ann reads the door of a map shared with her");
  assert(doorLines(ann).at(-1).sound && !doorLines(ann).at(-1).secret, `with its sound: ${JSON.stringify(doorLines(ann).at(-1))}`);
  await tool("kraken_door", { id: "fmetal", state: "closed" });
  agent.shareMap(true);
  await settle();

  // The same map open in the GM's own image window (not shared): the GM's click there writes the GM's line with its
  // sound, for the GM alone (no player is on that map).
  gm.send({ type: "scene", scene: { ...scene, id: "doorprep", name: "Door prep" }, prep: true });
  await settle();
  const prepHeard = soundsHeard(ann).length;
  const prepLines = doorLines(ann).length;
  gm.send({ type: "door", id: "plain" });
  const prepLine = await waitFor(gm, (msg) => msg.type === "chat" && msg.door?.id === "plain" && msg.door?.action === "open" && msg.secret, "the GM's door in the image window");
  assert(prepLine.from === "GM" && prepLine.text === "opens the door" && folderOf(prepLine.sound) === "sfx/Doors/Plain/Open", `the GM's window: ${JSON.stringify(prepLine)}`);
  await settle();
  assert(soundsHeard(ann).length === prepHeard && doorLines(ann).length === prepLines, "Ann neither hears nor reads a door on a map she is not on");

  // The door's kind and its own sounds are kept with the campaign.
  const saved = server.persisted();
  const reopened = createTableServer({ saved, sounds });
  reopened.agent.map.setScene(JSON.parse(JSON.stringify(scene)));
  assert(reopened.agent.map.walls().filter((wall) => wall.id.startsWith("fg-9-")).every((wall) => wall.doorKind === "rusty" && wall.doorSounds?.close === "sfx/Doors/Plain/Close"), "the kind and the door's own sounds are saved with the map");
  console.log("ok door sounds: kinds set by side, tool and editor message; Foundry's door sounds read; rusty, plain and secret sounds and lines; the GM's click and voice; the GM's own image window (the GM alone); a door's own open and close sounds; saved");
} finally {
  for (const ws of sockets) ws.close();
  await server.close?.();
}
process.exit(0);
