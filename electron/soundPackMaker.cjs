const fs = require("fs");
const path = require("path");
const { createSoundLibrary, SOUND_KINDS } = require("./sounds.cjs");

// The GM's sound pack maker (the Sound window's Make a pack, kraken_sound_pack_maker): sounds dropped into the
// folders Maelstrom listens for (soundCatalog's soundFolders, so a chat trigger, a door or a trap finds them), or
// into a folder of the GM's own under music, ambience, voices or sound effects; then a name, and one .kpack in
// Documents/Maelstrom VTT/Sound Packs, laid out as Maelstrom's own packs are (scripts/build-sound-set.mjs).
// The draft is a folder the GM can see (Sound Packs/Make a pack, one folder per category: sounds dropped there in
// Explorer count, as do those dropped on the window). Making the pack leaves the folder as it is (a sound moved
// there may be the GM's only copy); Start again empties it.

// Where the GM may make folders of their own (a chat trigger listens only at its own folder). A new creature's
// folder (sfx/Monsters/<Name>/Attack, Hurt, Death; sfx/Animals the same) is found from a creature's name, and a new
// weapon's (sfx/Weapons/<Name>/Attack, Hit, Crit, Fumble) plays from a trigger (the pack's own triggers.json, or the
// GM's Chat triggers): each only at its last folder, so the library and the triggers read it as theirs.
const OWN = [
  { prefix: "music", depth: 2 },
  { prefix: "ambience", depth: 2 },
  { prefix: "oneshots", depth: 2 },
  { prefix: "sfx/Effects", depth: 3 },
  { prefix: "sfx/Monsters", depth: 4, exact: true, last: ["Attack", "Hurt", "Death"] },
  { prefix: "sfx/Animals", depth: 4, exact: true, last: ["Attack", "Hurt", "Death"] },
  { prefix: "sfx/Weapons", depth: 4, exact: true, last: ["Attack", "Hit", "Crit", "Fumble"] },
];
// The pack's own files at its top: its credits and its chat-trigger rules.
const CREDITS_FILE = "CREDITS.txt";
const CREDITS = ["CREDITS.txt", "CREDITS.md", "credits.txt", "credits.md"];
const TRIGGERS_FILE = "triggers.json";
const MAX_CREDITS = 20000;
// Maelstrom's own packs' names, case, spaces, dashes and the Maelstrom-Sounds- prefix aside (shared/sound/packs.mjs).
const plain = (text) => String(text ?? "").replace(/\.kpack$/i, "").replace(/^maelstrom[-\s_]*sounds[-\s_]*/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
// The sections the folders are shown in, in order.
const SECTIONS = [
  { id: "music", title: "Music", test: (folder) => folder.startsWith("music/") },
  { id: "ambience", title: "Ambience", test: (folder) => folder.startsWith("ambience/") },
  { id: "effects", title: "Sound effects", test: (folder) => /^sfx\/(Effects|Doors|Windows)\//.test(folder) },
  { id: "triggers", title: "Chat triggers", test: (folder) => folder.startsWith("sfx/") },
  { id: "voices", title: "Voices", test: (folder) => folder.startsWith("oneshots/") },
];
const MAX_ENTRIES = 60000;
const MAX_BYTES = 4 * 1024 * 1024 * 1024 - 64 * 1024 * 1024;

const clean = (part) => String(part ?? "").replace(/[^\w .()&'-]+/g, "_").trim();
const sectionOf = (folder) => SECTIONS.find((section) => section.test(folder))?.id ?? "effects";
const slug = (text) => clean(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sounds";

function createSoundPackMaker({ draft, packs, official = [], onMade = () => {} }) {
  // Allow scanning past sounds.cjs's 20,000-entry default so make()'s 60,000-entry cap is authoritative without silent truncation.
  const library = createSoundLibrary({ folder: draft, maxFiles: MAX_ENTRIES + 1 });
  const metaFile = path.join(draft, "pack.json");
  const catalog = () => require("./soundCatalog.cjs").soundFolders();

  const meta = () => {
    try {
      return { name: "", author: "", blurb: "", ...JSON.parse(fs.readFileSync(metaFile, "utf8")) };
    } catch {
      return { name: "", author: "", blurb: "" };
    }
  };
  // A folder a sound may go in: one Maelstrom listens for, or the GM's own under music, ambience, voices or effects.
  function folderOf(wanted) {
    const parts = String(wanted ?? "").split(/[\\/]+/).map(clean).filter((part) => part && part !== "." && part !== "..");
    const folder = parts.join("/");
    if (!SOUND_KINDS.includes(parts[0])) throw new Error(`A sound goes in a folder under ${SOUND_KINDS.join(", ")}.`);
    if (catalog().some((item) => item.folder === folder)) return folder;
    const own = OWN.find((item) => folder.startsWith(`${item.prefix}/`) && (item.exact ? parts.length === item.depth && item.last.includes(parts.at(-1)) : parts.length >= item.depth));
    if (!own) throw new Error(`${folder} is not a folder Maelstrom listens for; a folder of your own goes under music, ambience, oneshots or sfx/Effects, a new creature's at sfx/Monsters/<Name>/Attack (Hurt, Death), a new weapon's at sfx/Weapons/<Name>/Attack (Hit, Crit, Fumble).`);
    return folder;
  }
  // The draft's credits (plain text) and chat-trigger rules, kept beside its sounds.
  const creditsFile = () => CREDITS.map((name) => path.join(draft, name)).find((file) => fs.existsSync(file)) ?? "";
  const credits = () => {
    try {
      return creditsFile() ? fs.readFileSync(creditsFile(), "utf8").replace(/\r\n?/g, "\n").slice(0, MAX_CREDITS).trim() : "";
    } catch {
      return "";
    }
  };
  const triggers = () => {
    try {
      const list = JSON.parse(fs.readFileSync(path.join(draft, TRIGGERS_FILE), "utf8"));
      return (require("./soundTriggers.cjs").cleanTriggers(Array.isArray(list) ? list : list?.triggers) ?? []).filter((item) => item.on !== "door");
    } catch {
      return [];
    }
  };
  const isOfficial = (name, file) => official.some((one) => plain(one) === plain(name) || plain(one) === plain(file)) || ["placeholder"].includes(plain(name));
  const fileName = (name) => `${clean(name).replace(/\.kpack$/i, "") || "My Sounds"}.kpack`;

  function state() {
    // Read the folder again: the GM may have dropped sounds into it in Explorer.
    library.forget();
    const files = library.list();
    const bytes = files.reduce((sum, item) => sum + (fs.statSync(library.file(item.id).path).size || 0), 0);
    const folders = new Map();
    for (const item of files) {
      const folder = `${item.kind}/${item.group}`;
      if (!folders.has(folder)) folders.set(folder, []);
      folders.get(folder).push({ id: item.id, name: item.name });
    }
    const { name, author, blurb } = meta();
    const file = name ? fileName(name) : "";
    return {
      name,
      author,
      blurb,
      file,
      exists: Boolean(file) && fs.existsSync(path.join(packs, file)),
      credits: credits(),
      triggers: triggers(),
      sounds: files.length,
      mb: Math.round((bytes / 1048576) * 10) / 10,
      folders: [...folders].map(([folder, list]) => ({ folder, section: sectionOf(folder), files: list })),
      packsFolder: packs,
    };
  }

  // The folders to fill, by section: every folder Maelstrom listens for (what goes in it, what plays it), then the
  // GM's own folders already in the draft. Accepts an already-computed state to avoid scanning disk twice.
  function categories(currentState = null) {
    const known = catalog().map(({ folder, what, plays, core }) => ({ folder, what, plays, core: Boolean(core), section: sectionOf(folder) }));
    const own = (currentState ?? state())
      .folders.filter((item) => !known.some((one) => one.folder === item.folder))
      .map((item) => ({ folder: item.folder, what: "A folder of your own", plays: "the GM", core: false, own: true, section: item.section }));
    return { sections: SECTIONS.map(({ id, title }) => ({ id, title })), own: OWN.map((item) => item.prefix), folders: [...known, ...own] };
  }

  // files: [{ name, bytes }] (dropped in the window), or paths (the agent's tool, or the window's Add files).
  const MAX_ADD_BATCH = 500;
  function add(folder, files, { paths = false } = {}) {
    const where = folderOf(folder);
    const [kind, ...group] = where.split("/");
    const added = [];
    const refused = [];
    const allFiles = Array.isArray(files) ? files : [];
    for (let i = 0; i < allFiles.length; i += 1) {
      const file = allFiles[i];
      const label = path.basename(typeof file === "string" ? file : String(file?.name ?? "?"));
      if (i >= MAX_ADD_BATCH) {
        refused.push(`${label}: At most ${MAX_ADD_BATCH} files can be added at once.`);
        continue;
      }
      try {
        if (typeof file === "string") {
          if (!paths) throw new Error("A file from the window comes with its bytes.");
          added.push(library.addFile(kind, group.join("/"), file).id);
        } else added.push(library.add(kind, group.join("/"), String(file?.name ?? ""), file?.bytes).id);
      } catch (error) {
        refused.push(`${label}: ${error.message}`);
      }
    }
    return { added, refused, state: state() };
  }

  function remove(ids) {
    for (const id of [].concat(ids ?? [])) {
      const at = library.file(String(id));
      if (!at?.path) continue;
      fs.rmSync(at.path, { force: true });
      // Empty folders go with their last sound.
      for (let dir = path.dirname(at.path); dir.startsWith(draft) && dir !== draft; dir = path.dirname(dir)) {
        if (fs.readdirSync(dir).length) break;
        fs.rmdirSync(dir);
      }
    }
    library.forget();
    return state();
  }

  function set(input = {}) {
    const next = { ...meta() };
    for (const key of ["name", "author", "blurb"]) if (input[key] !== undefined) next[key] = String(input[key]).slice(0, key === "blurb" ? 400 : 80).trim();
    fs.mkdirSync(draft, { recursive: true });
    fs.writeFileSync(metaFile, JSON.stringify(next, null, 1));
    // credits: the pack's CREDITS.txt (one line per sound that is not your own); "" takes it out.
    if (input.credits !== undefined) {
      const words = String(input.credits).replace(/\r\n?/g, "\n").slice(0, MAX_CREDITS).trim();
      for (const name of CREDITS) fs.rmSync(path.join(draft, name), { force: true });
      if (words) fs.writeFileSync(path.join(draft, CREDITS_FILE), `${words}\n`);
    }
    // triggers: the pack's chat-trigger rules ({ name, on, match, result, sound }); [] takes them out.
    if (input.triggers !== undefined) {
      const cleaned = require("./soundTriggers.cjs").cleanTriggers(input.triggers);
      if (!cleaned) throw new Error("A pack's triggers are a list of { name, on, match, result, sound }.");
      const kept = cleaned.filter((item) => item.on !== "door");
      if (kept.length) fs.writeFileSync(path.join(draft, TRIGGERS_FILE), JSON.stringify(kept, null, 1));
      else fs.rmSync(path.join(draft, TRIGGERS_FILE), { force: true });
    }
    return state();
  }

  function clear() {
    fs.rmSync(draft, { recursive: true, force: true });
    library.forget();
    return state();
  }

  // A folder of the draft on disk (made if need be), to open in Explorer and drop sounds into.
  function dir(folder) {
    const where = path.join(draft, ...folderOf(folder).split("/"));
    fs.mkdirSync(where, { recursive: true });
    return where;
  }

  // The bytes of one drafted sound (the window's preview).
  function bytes(id) {
    const at = library.file(String(id));
    if (!at?.path) throw new Error("No such sound in the pack.");
    return { mime: at.mime, bytes: fs.readFileSync(at.path) };
  }

  // The pack, written into the Sound Packs folder; the draft's folder stays as it is (to change and make again).
  async function make({ replace = false } = {}) {
    const info = meta();
    if (!info.name) throw new Error("Name the pack first.");
    const file = fileName(info.name);
    if (isOfficial(info.name, file)) throw new Error(`${file} is one of Maelstrom's own packs: choose another name.`);
    const target = path.join(packs, file);
    if (fs.existsSync(target) && !replace) {
      const error = new Error(`There is already a ${file}. Replace it?`);
      error.code = "exists";
      throw error;
    }
    const items = library.list();
    if (!items.length) throw new Error("Drop some sounds into its folders first.");
    if (items.length > MAX_ENTRIES) throw new Error(`A pack holds at most ${MAX_ENTRIES} sounds.`);
    const sizes = items.map((item) => fs.statSync(library.file(item.id).path).size);
    if (sizes.reduce((a, b) => a + b, 0) > MAX_BYTES) throw new Error("A pack holds at most 4 GB: split it in two.");
    const groups = {};
    for (const item of items) groups[`${item.kind}/${item.group}`] = (groups[`${item.kind}/${item.group}`] ?? 0) + 1;
    const manifest = {
      format: "kraken-pack",
      kind: "sound-pack",
      id: slug(info.name),
      name: info.name,
      title: info.name,
      blurb: info.blurb || `${items.length} sounds`,
      author: info.author || "",
      made: new Date().toISOString(),
      sounds: items.length,
      groups,
    };
    const { zipWriter } = require("../shared/zipWriter.mjs");
    fs.mkdirSync(packs, { recursive: true });
    const zip = zipWriter(target);
    try {
      zip.add("kraken-pack.json", Buffer.from(JSON.stringify(manifest, null, 2)));
      const words = credits();
      if (words) zip.add(CREDITS_FILE, Buffer.from(`${words}\n`));
      const rules = triggers();
      if (rules.length) zip.add(TRIGGERS_FILE, Buffer.from(JSON.stringify(rules, null, 1)));
      for (const item of items) {
        zip.add(item.id, library.file(item.id).path);
        // A big pack never holds up the table: one sound, then the others' turn.
        await new Promise((resolve) => setImmediate(resolve));
      }
      const done = zip.end();
      onMade(target);
      return { file: target, name: info.name, sounds: items.length, folders: Object.keys(groups).length, mb: Math.round((done.bytes / 1048576) * 10) / 10 };
    } catch (error) {
      fs.rmSync(`${target}.part`, { force: true });
      throw error;
    }
  }

  // One entry for the window and the agent's tool alike.
  async function run(action, input = {}, options = {}) {
    if (action === "init") {
      const current = state();
      return { state: current, categories: categories(current) };
    }
    if (action === "categories") return categories();
    if (action === "add") return add(input.folder, input.files, options);
    if (action === "remove") return remove(input.ids ?? input.id);
    if (action === "set") return set(input);
    if (action === "clear") return clear();
    if (action === "bytes") return bytes(input.id);
    if (action === "dir") return { folder: folderOf(input.folder), path: dir(input.folder) };
    if (action === "make") return make({ replace: input.replace === true });
    return state();
  }

  return { run, state, categories, add, remove, set, clear, make, folderOf, dir };
}

module.exports = { createSoundPackMaker };
