// The GM's sound pack maker (electron/soundPackMaker.cjs, the Sound window's Make a pack, kraken_sound_pack_maker):
// sounds go only into folders Maelstrom listens for or the GM's own under music, ambience, voices and effects; the
// pack it makes is read by the sound library as Maelstrom's own packs are (ids, groups, pick, bytes); Maelstrom's
// own pack names are refused, an existing pack is replaced only when asked; a sound put straight into a folder of the
// draft on disk counts; the draft stays once made (a moved sound may be the GM's only copy), Start again empties it.
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const { createSoundPackMaker } = require("../electron/soundPackMaker.cjs");
const { createSoundLibrary } = require("../electron/sounds.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const rejects = async (fn, pattern, message) => {
  try {
    await fn();
  } catch (error) {
    assert(pattern.test(error.message), `${message}: ${error.message}`);
    return error;
  }
  throw new Error(`${message}: no error`);
};

const root = mkdtempSync(path.join(tmpdir(), "maelstrom-pack-maker-"));
const packs = path.join(root, "Sound Packs");
const draft = path.join(root, "draft");
let made = 0;
const maker = createSoundPackMaker({ draft, packs, official: ["Maelstrom-Sounds-Music.kpack"], onMade: () => made++ });
const sound = (text) => ({ name: `${text}.mp3`, bytes: new Uint8Array(Buffer.from(`ID3 ${text}`)) });

// 1. The folders to fill: every folder Maelstrom listens for, in sections.
const { sections, folders } = maker.categories();
assert(sections.map((item) => item.id).join() === "music,ambience,effects,triggers,voices", "five sections");
assert(folders.find((item) => item.folder === "sfx/Weapons/Sword/Hit")?.section === "triggers", "a sword's hit is a chat trigger's folder");
assert(folders.find((item) => item.folder === "sfx/Doors/Wood/Open")?.section === "effects", "a door's folder is an effect");
console.log(`ok categories: ${folders.length} folders in ${sections.length} sections`);

// 2. Sounds in: listened-for folders, the GM's own folders, nothing else.
maker.add("sfx/Weapons/Sword/Hit", [sound("clang"), sound("clang"), sound("thud")]);
maker.add("music/My Campaign Theme", [sound("theme")]);
maker.add("sfx/Effects/Wind Chimes", [sound("chime")]);
const odd = maker.add("sfx/Weapons/Sword/Hit", [{ name: "notes.txt", bytes: new Uint8Array([1]) }]);
assert(odd.refused.length === 1 && odd.added.length === 0, "a file that is not a sound is refused");
await rejects(() => maker.add("sfx/Weapons/Raygun", [sound("zap")]), /not a folder Maelstrom listens for/, "a made-up trigger folder is refused");
await rejects(() => maker.add("../../evil", [sound("x")]), /folder under/, "a path out of the pack is refused");
await rejects(() => maker.add("music", [sound("x")]), /not a folder|folder of your own/, "a sound needs a folder, not a kind");
const paths = maker.add("sfx/Weapons/Sword/Hit", [path.join(root, "nope.mp3")]);
assert(paths.refused.length === 1, "a path from the window is refused");
let state = maker.state();
assert(state.sounds === 5, `five sounds drafted: ${state.sounds}`);
assert(state.folders.find((item) => item.folder === "sfx/Weapons/Sword/Hit").files.length === 3, "a second clang.mp3 is kept as its own file");
assert(maker.categories().folders.some((item) => item.folder === "music/My Campaign Theme" && item.own), "the GM's own folder is listed");
const thud = state.folders.find((item) => item.folder === "sfx/Weapons/Sword/Hit").files.find((item) => item.name === "thud");
state = maker.remove(thud.id);
assert(state.sounds === 4, "a sound taken out");
// A folder on disk (the window's +): a sound put there in Explorer is in the draft; nowhere outside the draft.
const caveDir = maker.dir("ambience/Cave");
assert(caveDir.startsWith(draft) && existsSync(caveDir), `the Cave folder is made in the draft: ${caveDir}`);
writeFileSync(path.join(root, "drip.mp3"), "ID3 drip");
copyFileSync(path.join(root, "drip.mp3"), path.join(caveDir, "drip.mp3"));
assert(maker.state().folders.some((item) => item.folder === "ambience/Cave" && item.files.length === 1), "a sound dropped into the folder on disk counts at once");
await rejects(() => maker.dir("../../Windows"), /folder under/, "no folder outside the draft");
await rejects(() => maker.dir("sfx/Weapons/Raygun"), /not a folder Maelstrom listens for/, "nor one Maelstrom does not listen for");
state = maker.remove(maker.state().folders.find((item) => item.folder === "ambience/Cave").files[0].id);
assert(state.sounds === 4, "and taken out again");
console.log("ok drafting: listened-for and own folders only, names kept apart, sounds taken out");

// 3. Making it.
await rejects(() => maker.make(), /Name the pack/, "a pack needs a name");
maker.set({ name: "Maelstrom-Sounds-Music", author: "Test GM" });
await rejects(() => maker.make(), /Maelstrom's own packs/, "Maelstrom's own pack names are refused");
maker.set({ name: "Cinder Barrow Sounds", blurb: "Sounds for the barrow" });
const done = await maker.make();
assert(existsSync(done.file) && done.sounds === 4 && made === 1, "the pack is written");
assert(maker.state().sounds === 4 && maker.state().name === "Cinder Barrow Sounds", "the draft stays once made, to change and make again");
const library = createSoundLibrary({ folder: mkdtempSync(path.join(tmpdir(), "maelstrom-none-")), packs });
const pack = library.packs()[0];
assert(pack.kind === "sound-pack" && pack.name === "Cinder Barrow Sounds" && pack.author === "Test GM" && pack.sounds === 4, `its manifest: ${JSON.stringify(pack)}`);
assert(library.pick("sfx/Weapons/Sword/Hit")?.id.startsWith("sfx/Weapons/Sword/Hit/"), "a sword's hit plays from it");
assert(library.has("music/My Campaign Theme/theme.mp3") && library.has("sfx/Effects/Wind Chimes/chime.mp3"), "its own folders are read");
const at = library.file("music/My Campaign Theme/theme.mp3");
const bytes = require("../electron/artPacks.cjs").read(at.pack, at.entry);
assert(Buffer.from(bytes).toString() === "ID3 theme", "a sound's bytes are its own");
console.log("ok making: one .kpack the sound library reads, ids, folders and bytes intact");

// 4. A pack of that name already there: replaced only when asked.
maker.set({ name: "Cinder Barrow Sounds" });
maker.add("ambience/Barrow Wind", [sound("wind")]);
const exists = await rejects(() => maker.make(), /already a Cinder Barrow Sounds.kpack/, "an existing pack is not overwritten");
assert(exists.code === "exists" && maker.state().exists, "the window can ask to replace it");
const again = await maker.make({ replace: true });
assert(again.sounds === 5, "replaced when asked, the new sound in it");
maker.clear();
assert(maker.state().sounds === 0 && !maker.state().name && !existsSync(caveDir), "Start again empties the draft");
console.log("ok replacing: only when asked");

// 5. The agent's tool: the same maker, files by path.
writeFileSync(path.join(root, "roar.mp3"), "ID3 roar");
const ctx = { soundPackMaker: { run: (action, input) => maker.run(action, input, { paths: true }) } };
const tool = async (args) => JSON.parse((await callTool("kraken_sound_pack_maker", args, ctx)).content[0].text);
await tool({ action: "set", name: "Dragon Roars" });
const added = await tool({ action: "add", folder: "sfx/Monsters/Dragon/Attack", files: [path.join(root, "roar.mp3")] });
assert(added.added.length === 1, `the tool adds a file by its path: ${JSON.stringify(added)}`);
const list = await tool({ action: "categories", search: "dragon" });
assert(list.folders.length > 0 && list.folders.every((item) => /dragon/i.test(item.folder + item.what)), "the tool's categories search");
const viaTool = await tool({ action: "make" });
assert(viaTool.sounds === 1 && existsSync(viaTool.file), "the tool makes the pack");
console.log("ok tool: kraken_sound_pack_maker drafts and makes a pack");
process.exit(0);
