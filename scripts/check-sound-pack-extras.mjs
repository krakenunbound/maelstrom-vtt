// What a sound pack carries besides its sounds, and who may name one: build-sound-packs.mjs writes --author into the
// manifest, puts the source's CREDITS.txt and triggers.json at the pack's top and refuses Maelstrom's own pack names
// (Music, Ambience, SFX, Chat Triggers, Placeholder: any case) unless --official; the in-app maker
// (kraken_sound_pack_maker) does the same with its credits and triggers and takes a new creature's or weapon's folder
// (sfx/Monsters/<Name>/Attack, sfx/Weapons/<Name>/Hit) but not a stray one; the library lists a pack's credits; the
// table plays a pack's triggers before the GM's (a pack taken out takes them along), the GM switches one off and on
// (kraken_sound triggers pack, or the Chat triggers tab's message), kept with the campaign; the GM adds a rule of
// their own (kraken_sound triggers add, or the tab's Add), first in the list.
import "./loopback.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createSoundLibrary } = require("../electron/sounds.cjs");
const { createSoundPackMaker } = require("../electron/soundPackMaker.cjs");
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { SOUND_PACKS } = await import("../shared/sound/packs.mjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const put = (root, id, text) => {
  mkdirSync(path.dirname(path.join(root, id)), { recursive: true });
  writeFileSync(path.join(root, id), text);
};
const build = (source, out, ...flags) => spawnSync(process.execPath, ["scripts/build-sound-packs.mjs", ...(flags[0] === "--official" ? [flags.shift()] : []), source, out, ...flags], { encoding: "utf8" });

// 1. The build script: author, credits and triggers in; Maelstrom's own names refused unless --official.
const source = mkdtempSync(path.join(tmpdir(), "mvtt-spx-src-"));
const packs = mkdtempSync(path.join(tmpdir(), "mvtt-spx-packs-"));
put(source, "sfx/Weapons/Raygun/Hit/zap-1.mp3", "zap");
put(source, "sfx/Effects/Howl/howl-1.mp3", "howl");
put(source, "CREDITS.txt", "sfx/Weapons/Raygun/Hit/zap-1.mp3 | Zap | Test Author | CC0 | https://example.invalid/zap\n");
put(source, "triggers.json", JSON.stringify([
  { id: "raygun-hit", name: "Raygun", on: "damage", match: "raygun", result: "any", sound: "sfx/Weapons/Raygun/Hit" },
  { id: "howl", name: "A howl", on: "text", match: "wolfhowl", result: "any", sound: "sfx/Effects/Howl" },
  { id: "door", name: "Doors", on: "door", match: "", result: "any", sound: "sfx/Effects/Howl" },
]));
const made = build(source, packs, "--name", "Howling Night", "--author", "Test Author", "--blurb", "Howls");
assert(made.status === 0, `the pack is built: ${made.stderr}`);
const built = JSON.parse(made.stdout.trim().split("\n").pop());
assert(built.credits === "CREDITS.txt" && built.triggers === 2 && built.skippedCount === 0, `its credits and triggers go in: ${made.stdout}`);
for (const name of ["Music", "ambience", "SFX", "Sound Effects", "Chat Triggers", "chat-triggers", "Placeholder"]) {
  const refused = build(source, packs, "--name", name);
  assert(refused.status !== 0 && /Maelstrom's own sound packs/.test(refused.stderr), `${name} is refused: ${refused.status} ${refused.stderr}`);
}
// --official (a switch, before the folders too) builds one of them.
const official = build(source, packs, "--official", "--name", "Placeholder");
assert(official.status === 0 && readdirSync(packs).includes("Maelstrom-Sounds-Placeholder.kpack"), `--official builds it: ${official.stderr}`);
rmSync(path.join(packs, "Maelstrom-Sounds-Placeholder.kpack"));
const library = createSoundLibrary({ folder: mkdtempSync(path.join(tmpdir(), "mvtt-spx-none-")), packs });
const pack = library.packs().find((item) => item.name === "Howling Night");
assert(pack && pack.author === "Test Author" && /Test Author \| CC0/.test(pack.credits) && pack.triggers === 2, `the library reads its author, credits and triggers: ${JSON.stringify(pack)}`);
const rules = library.packTriggers();
assert(rules.length === 2 && rules.every((item) => item.id.startsWith("pack:howling-night:") && item.pack === "Howling Night") && !rules.some((item) => item.on === "door"), `its triggers, named for the pack, no door rule: ${JSON.stringify(rules)}`);
console.log("ok build: author, credits and triggers in; Maelstrom's own names refused unless --official");

// 2. The in-app maker: new creature and weapon folders, credits and triggers, Maelstrom's own names refused.
const root = mkdtempSync(path.join(tmpdir(), "mvtt-spx-maker-"));
const makerPacks = path.join(root, "Sound Packs");
const maker = createSoundPackMaker({ draft: path.join(root, "draft"), packs: makerPacks, official: SOUND_PACKS.flatMap((item) => [item.file, item.title]) });
const sound = (text) => ({ name: `${text}.mp3`, bytes: new Uint8Array(Buffer.from(`ID3 ${text}`)) });
for (const folder of ["sfx/Monsters/Banshee/Attack", "sfx/Monsters/Banshee/Death", "sfx/Animals/Moose/Hurt", "sfx/Weapons/Raygun/Hit", "sfx/Weapons/Raygun/Crit"]) {
  assert(maker.add(folder, [sound(folder.split("/").slice(-2).join("-"))]).added.length === 1, `${folder} is taken`);
}
for (const folder of ["sfx/Weapons/Raygun", "sfx/Monsters/Banshee/Roar", "sfx/Monsters/Banshee", "sfx/Weapons/Raygun/Hit/Extra", "sfx/Spellz/Fire/Hit"]) {
  let error = "";
  try {
    maker.add(folder, [sound("x")]);
  } catch (caught) {
    error = caught.message;
  }
  assert(/not a folder Maelstrom listens for/.test(error), `${folder} is refused: ${error || "taken"}`);
}
maker.set({ name: "Banshee Night", author: "Test GM", credits: "sfx/Monsters/Banshee/Attack | Wail | Test GM | own work", triggers: [{ name: "Raygun", on: "damage", match: "raygun", sound: "sfx/Weapons/Raygun/Hit" }, { name: "Door", on: "door", sound: "sfx/Doors" }] });
let state = maker.state();
assert(/Wail/.test(state.credits) && state.triggers.length === 1, `the draft keeps its credits and its triggers (no door rule): ${JSON.stringify({ credits: state.credits, triggers: state.triggers })}`);
for (const name of ["music", "Sound Effects", "Maelstrom-Sounds-SFX", "placeholder"]) {
  maker.set({ name });
  let error = "";
  try {
    await maker.make();
  } catch (caught) {
    error = caught.message;
  }
  assert(/Maelstrom's own packs/.test(error), `${name} is refused by the maker: ${error || "made"}`);
}
maker.set({ name: "Banshee Night" });
const done = await maker.make();
const makerLibrary = createSoundLibrary({ folder: mkdtempSync(path.join(tmpdir(), "mvtt-spx-none-")), packs: makerPacks });
const mine = makerLibrary.packs()[0];
assert(done.sounds === 5 && /Wail/.test(mine.credits) && mine.triggers === 1, `the made pack carries its credits and triggers: ${JSON.stringify(mine)}`);
assert(require("../electron/soundTriggers.cjs").creatureFolder("Banshee 2", makerLibrary) === "sfx/Monsters/Banshee", "the new creature is found by name");
// The agent's tool: credits and triggers by set; [] and "" take them out.
const ctx = { soundPackMaker: { run: (action, input) => maker.run(action, input, { paths: true }) } };
const tool = async (name, args, context = ctx) => JSON.parse((await callTool(name, args, context)).content[0].text);
state = await tool("kraken_sound_pack_maker", { action: "set", credits: "", triggers: [] });
assert(!state.credits && state.triggers.length === 0, "the tool takes them out");
console.log("ok maker: new creature and weapon folders, credits and triggers, Maelstrom's own names refused");

// 3. The table: a pack's triggers play first, the GM switches them off and on (kept), and adds a rule of their own.
function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const lines = [];
    const events = [];
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === "chat") lines.push(msg);
      events.push(msg);
      if (msg.type === "ok") resolve({ ws, lines, events, send: (body) => ws.send(JSON.stringify(body)) });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
const server = createTableServer({ sounds: library, saved: { options: { soundRepeat: 0 } } });
const { port, hostToken } = await server.listen({ port: 0, password: "" });
const gm = await connect(port, { name: "GM", hostToken });
const table = { table: () => server };
const said = async (words) => {
  gm.send({ type: "chat", text: words });
  await settle();
  return gm.lines.filter((line) => line.text === words).at(-1)?.sound ?? "";
};
try {
  const listed = await tool("kraken_sound", { action: "triggers" }, table);
  const howl = listed.packTriggers.find((item) => item.match === "wolfhowl");
  assert(howl?.enabled && listed.triggers.length > 100, `the packs' triggers are listed beside the GM's: ${JSON.stringify(listed.packTriggers)}`);
  assert((await said("a wolfhowl rises")).startsWith("sfx/Effects/Howl/"), "a pack's trigger plays its sound");
  // Off from the Chat triggers tab (its message), then on again from the tool.
  gm.send({ type: "sound-triggers", pack: { id: howl.id, enabled: false } });
  await settle();
  assert(gm.events.some((msg) => msg.type === "sound-triggers" && msg.packTriggers?.some((item) => item.id === howl.id && !item.enabled)), "the GM's window hears it is off");
  assert(!(await said("another wolfhowl")), "switched off, it is silent");
  assert(server.persisted().soundPackTriggers[howl.id] === false, "kept with the campaign");
  const again = createTableServer({ sounds: library, saved: server.persisted() });
  assert(again.agent.packTriggers().find((item) => item.id === howl.id).enabled === false, "a campaign opened again keeps it off");
  const on = await tool("kraken_sound", { action: "triggers", pack: { id: howl.id, enabled: true } }, table);
  assert(on.packTriggers.find((item) => item.id === howl.id).enabled, "the tool switches it on");
  assert((await said("a third wolfhowl")).startsWith("sfx/Effects/Howl/"), "on again, it plays");
  // The GM's own rule, from the tool (the tab's Add sends the whole list with it first): first, so it wins.
  const before = server.agent.triggers().length;
  const added = await tool("kraken_sound", { action: "triggers", add: { name: "Bell", on: "text", match: "ding", sound: "sfx/Weapons/Raygun/Hit" } }, table);
  assert(added.triggers.length === before + 1 && added.triggers[0].name === "Bell" && added.triggers[0].id.startsWith("own-") && added.triggers[0].enabled, `the new rule comes first: ${JSON.stringify(added.triggers[0])}`);
  assert((await said("ding ding")).startsWith("sfx/Weapons/Raygun/Hit/"), "the GM's new rule plays");
  // A pack taken out takes its rules with it.
  rmSync(built.pack);
  library.forget();
  assert(server.agent.packTriggers().length === 0 && !(await said("a last wolfhowl")), "its pack gone, its rules are too");
  console.log("ok table: a pack's triggers play first, switched off and on and kept; the GM's own rule added first");
} finally {
  gm.ws.close();
  await server.close?.();
}
console.log("SOUND_PACK_EXTRAS_OK");
// Sockets finish closing before the exit (Windows aborts on a handle still closing).
await new Promise((resolve) => setTimeout(resolve, 200));
process.exit(0);
