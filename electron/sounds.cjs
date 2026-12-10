const fs = require("fs");
const path = require("path");

// The GM's sounds, in Kraken's assets folder (assets/sounds in the app's
// data), by kind and then by folder, as Syrinscape's sets are:
//   oneshots/   short sounds the GM plays by hand (a door, a chest, a scream)
//   sfx/        sound effects the chat sets off (sfx/Weapons/Sword/Hit/...)
//   ambience/   loops that play under the game (ambience/Forest at Night/...)
//   music/      music
// A folder is a group: playing it picks one of its sounds at random, so a
// sword hit is not the same every time. Ids are paths inside the folder,
// only ever looked up in the index.
// builtin: the table's own sounds shipped with the app (dice moments: crits,
// fumbles, initiative, saves, surprise, turns, levels), in the same layout.
// packs: the sound packs' folder (Documents/Maelstrom VTT/Sound Packs): each
// .kpack (kind "sound-pack") holds <kind>/<group>/<file> entries, read in
// place, with the same ids a loose file there would have. A pack's sound wins
// over the app's, and a sound of the GM's with the same path wins over both.

const KINDS = ["oneshots", "sfx", "ambience", "music"];
const AUDIO = { ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".webm": "audio/webm", ".flac": "audio/flac", ".opus": "audio/ogg" };
const MAX_BYTES = 200 * 1024 * 1024;
const MAX_FILES = 20000;

const mimeOf = (name) => AUDIO[path.extname(name).toLowerCase()] ?? null;
// A pack's own files at its top: its credits (CREDITS.txt or CREDITS.md) and its chat-trigger rules (triggers.json).
const CREDITS = ["CREDITS.txt", "CREDITS.md", "credits.txt", "credits.md"];
const MAX_CREDITS = 20000;
const MAX_PACK_TRIGGERS = 200;
function packText(pack, name, limit) {
  const info = pack.entries.get(name);
  if (!info || info.size > limit * 4) return "";
  try {
    return String(require("./artPacks.cjs").read(pack.file, name) ?? "").slice(0, limit);
  } catch {
    return "";
  }
}
function creditsOf(pack) {
  // (A pack zipped by hand may spell it Credits.txt.)
  const name = CREDITS.find((one) => pack.entries.has(one)) ?? [...pack.entries.keys()].find((one) => /^credits\.(txt|md)$/i.test(one));
  return name ? packText(pack, name, MAX_CREDITS).replace(/\r\n?/g, "\n").trim() : "";
}
const packTriggerCache = new Map();
function triggersOf(pack) {
  const info = pack.entries.get("triggers.json");
  if (!info) return [];
  const key = `${pack.file}|${info.size}|${info.header ?? ""}|${pack.manifest?.made ?? ""}`;
  if (packTriggerCache.has(key)) return packTriggerCache.get(key);
  let list = [];
  try {
    list = JSON.parse(packText(pack, "triggers.json", 400000));
  } catch {
    list = [];
  }
  const own = String(pack.manifest?.id || path.basename(pack.file, path.extname(pack.file))).slice(0, 60);
  const name = String(pack.manifest?.name || own).slice(0, 80);
  // A pack plays chat lines only: a door's sound is the map's (its kind's folders), never a pack's rule.
  const cleaned = (require("./soundTriggers.cjs").cleanTriggers(Array.isArray(list) ? list : list?.triggers) ?? [])
    .filter((item) => item.on !== "door")
    .slice(0, MAX_PACK_TRIGGERS)
    .map((item) => ({ ...item, id: `pack:${own}:${item.id}`, pack: name }));
  packTriggerCache.set(key, cleaned);
  return cleaned;
}
// Punctuated spoken lines from the catalog, keyed by stripped alphanumerics so filenames like
// "this-isn-t-over-1.mp3" or "this-isnt-over-female.mp3" display with proper capitalization and punctuation.
let voiceLinesByKey = null;
const VOICE_LINE_ALIASES = {
  didyoureallythinkyoucouldstopme: "Did you really think you could stop me?",
  weaklittlehumans: "Weak little humans!",
  heehee: "Hee hee!",
  hmmminteresting: "Hmm. Interesting.",
};
function voiceLineMap() {
  if (voiceLinesByKey) return voiceLinesByKey;
  voiceLinesByKey = { ...VOICE_LINE_ALIASES };
  try {
    for (const [, , lines] of require("./soundCatalog.cjs").VOICES ?? []) {
      for (const line of lines) voiceLinesByKey[line.toLowerCase().replace(/[^a-z0-9]+/g, "")] = line;
    }
  } catch {
    /* keep aliases */
  }
  return voiceLinesByKey;
}
function formatVoiceFallback(text) {
  let out = text
    .replace(/\b(isn|aren|wasn|weren|don|doesn|didn|can|won|wouldn|couldn|shouldn|haven|hasn|hadn)\s+t\b/gi, "$1't")
    .replace(/\b(you|we|they)\s+re\b/gi, "$1're")
    .replace(/\b(you|we|they|i|he|she|it|that|what|who)\s+ll\b/gi, "$1'll")
    .replace(/\b(i|you|we|they)\s+ve\b/gi, "$1've")
    .replace(/\b(let|that|it|he|she|there|here|what|who)\s+s\b/gi, "$1's")
    .replace(/\bi\s+m\b/gi, "I'm")
    .replace(/\bisnt\b/gi, "isn't")
    .replace(/\byoure\b/gi, "you're")
    .replace(/\byoull\b/gi, "you'll")
    .replace(/\blets\b/gi, "let's")
    .replace(/\bweve\b/gi, "we've")
    .replace(/\bthats\b/gi, "that's")
    .replace(/\bwhatll\b/gi, "what'll")
    .replace(/\bdont\b/gi, "don't")
    .replace(/\bcant\b/gi, "can't")
    .replace(/\bwont\b/gi, "won't")
    .replace(/\bi\b/g, "I");
  return out ? out[0].toUpperCase() + out.slice(1) : out;
}
function prettyName(file, kind) {
  const base = path.basename(file, path.extname(file));
  if (kind === "oneshots") {
    let stem = base;
    let suffix = "";
    const genderMatch = /[-_ ](female|male)$/i.exec(stem);
    if (genderMatch) {
      suffix = ` (${genderMatch[1][0].toUpperCase()}${genderMatch[1].slice(1).toLowerCase()})`;
      stem = stem.slice(0, genderMatch.index);
    } else {
      const numMatch = /[-_ ](\d+)$/.exec(stem);
      if (numMatch) {
        suffix = ` ${numMatch[1]}`;
        stem = stem.slice(0, numMatch.index);
      }
    }
    const key = stem.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const line = voiceLineMap()[key] || formatVoiceFallback(stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim());
    return `${line}${suffix}`.trim();
  }
  return base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function createSoundLibrary({ folder, builtin = "", packs = "", maxFiles = MAX_FILES }) {
  let index = null;
  let indexedAt = 0;
  let byGroup = null;
  let cachedPackTriggers = null;

  function scan() {
    if (index && Date.now() - indexedAt < 10000) return index;
    const items = new Map();
    const walk = (root, dir, depth) => {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (items.size >= maxFiles) return;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && depth < 6) walk(root, full, depth + 1);
        else if (entry.isFile() && mimeOf(entry.name)) {
          const id = path.relative(root, full).split(path.sep).join("/");
          const [kind, ...rest] = id.split("/");
          if (!KINDS.includes(kind) || rest.length === 0) continue;
          items.set(id, { id, kind, group: rest.slice(0, -1).join("/"), name: prettyName(entry.name, kind), file: full, mime: mimeOf(entry.name) });
        }
      }
    };
    if (builtin) walk(builtin, builtin, 0);
    if (packs) {
      for (const pack of require("./artPacks.cjs").packsIn(packs, "sound-pack")) {
        for (const [entry, info] of pack.entries) {
          if (items.size >= maxFiles) break;
          const [kind, ...rest] = entry.split("/");
          if (!KINDS.includes(kind) || rest.length < 1 || !mimeOf(entry) || !info.size) continue;
          items.set(entry, { id: entry, kind, group: rest.slice(0, -1).join("/"), name: prettyName(entry, kind), pack: pack.file, entry, size: info.size, mime: mimeOf(entry) });
        }
      }
    }
    walk(folder, folder, 0);
    // Index every group and its ancestor prefixes once so pick() is O(1) instead of scanning all sounds.
    const groups = new Map();
    const pushGroup = (key, item) => {
      let list = groups.get(key);
      if (!list) {
        list = [];
        groups.set(key, list);
      }
      list.push(item);
    };
    for (const item of items.values()) {
      const fullGroup = item.group ? `${item.kind}/${item.group}` : item.kind;
      pushGroup(fullGroup, item);
      let cut = fullGroup.lastIndexOf("/");
      while (cut > 0) {
        const parent = fullGroup.slice(0, cut);
        pushGroup(parent, item);
        cut = parent.lastIndexOf("/");
      }
    }
    index = items;
    byGroup = groups;
    indexedAt = Date.now();
    return index;
  }

  return {
    // Refresh (the GM's Folders window or Sound window): read the folder and sound packs again at the next look.
    forget() {
      index = null;
      byGroup = null;
      cachedPackTriggers = null;
      packTriggerCache.clear();
      require("./artPacks.cjs").forget?.();
    },
    folder,
    kinds: KINDS,
    list(kind) {
      return [...scan().values()]
        .filter((item) => !kind || item.kind === kind)
        .map(({ id, kind: itemKind, group, name }) => ({ id, kind: itemKind, group, name }))
        .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    },
    // The groups (folders) of a kind, with how many sounds each has.
    groups(kind) {
      const counts = new Map();
      for (const item of scan().values()) if (!kind || item.kind === kind) counts.set(`${item.kind}/${item.group}`, (counts.get(`${item.kind}/${item.group}`) ?? 0) + 1);
      return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => a.id.localeCompare(b.id));
    },
    has: (id) => scan().has(String(id)),
    // A sound by id, or one at random from a group ("sfx/Weapons/Sword/Hit"),
    // or from anything under it ("sfx/Weapons/Sword").
    pick(idOrGroup) {
      const wanted = String(idOrGroup ?? "").replace(/\/+$/, "");
      const all = scan();
      if (all.has(wanted)) return all.get(wanted);
      const inside = byGroup?.get(wanted);
      return inside?.length ? inside[Math.floor(Math.random() * inside.length)] : null;
    },
    // On disk ({ path, mime }) or inside a sound pack ({ pack, entry, mime }: artPacks.read gives its bytes).
    file(id) {
      const item = scan().get(String(id));
      if (!item) return null;
      return item.pack ? { pack: item.pack, entry: item.entry, mime: item.mime } : { path: item.file, mime: item.mime };
    },
    // The sound packs read (their file and manifest), for the GM's list: with the pack's own credits file (CREDITS.txt
    // or CREDITS.md at its top, as plain text) and how many chat-trigger rules it carries (triggers.json at its top).
    packs: () =>
      packs
        ? require("./artPacks.cjs")
            .packsIn(packs, "sound-pack")
            .map((pack) => ({ file: pack.file, ...pack.manifest, sounds: [...pack.entries.keys()].filter((name) => mimeOf(name)).length, credits: creditsOf(pack), triggers: triggersOf(pack).length }))
        : [],
    // The chat-trigger rules the packs carry, each named for its pack ({ ...trigger, id: "pack:<pack>:<id>", pack }).
    packTriggers: () => {
      if (!packs) return [];
      if (cachedPackTriggers) return cachedPackTriggers;
      cachedPackTriggers = require("./artPacks.cjs").packsIn(packs, "sound-pack").flatMap(triggersOf);
      return cachedPackTriggers;
    },
    // A sound file from anywhere, copied into a kind and group.
    add(kind, group, name, bytes) {
      if (!KINDS.includes(kind)) throw new Error(`A sound is one of: ${KINDS.join(", ")}.`);
      if (!mimeOf(String(name))) throw new Error("A sound is an .mp3, .ogg, .oga, .opus, .wav, .m4a, .webm or .flac file.");
      const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
      if (data.length === 0 || data.length > MAX_BYTES) throw new Error("That sound is empty or larger than 200 MB.");
      const parts = String(group ?? "").split(/[\\/]+/).map((part) => part.replace(/[^\w .()&'-]+/g, "_").trim()).filter((part) => part && part !== "." && part !== "..");
      const dir = path.join(folder, kind, ...parts);
      fs.mkdirSync(dir, { recursive: true });
      const safe = path.basename(String(name)).replace(/[^\w .()&'-]+/g, "_");
      let target = safe;
      // A second sound of the same name: "<name> (2)", from the cleaned name (never the raw one).
      for (let n = 2; fs.existsSync(path.join(dir, target)); n++) target = `${path.basename(safe, path.extname(safe))} (${n})${path.extname(safe)}`;
      fs.writeFileSync(path.join(dir, target), data);
      index = null;
      const id = [kind, ...parts, target].join("/");
      return { id, kind, group: parts.join("/"), name: prettyName(target, kind) };
    },
    // A module's sound kept in the library for good (a book made active, a map bundle opened): the
    // same file already there (its name and size in that folder) is not added twice.
    keep(kind, group, name, bytes) {
      if (!KINDS.includes(kind) || !mimeOf(String(name))) return null;
      const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
      const parts = String(group ?? "").split(/[\\/]+/).map((part) => part.replace(/[^\w .()&'-]+/g, "_").trim()).filter((part) => part && part !== "." && part !== "..");
      const safe = path.basename(String(name)).replace(/[^\w .()&'-]+/g, "_");
      const there = path.join(folder, kind, ...parts, safe);
      try {
        if (fs.existsSync(there) && fs.statSync(there).size === data.length) return { id: [kind, ...parts, safe].join("/"), kind, group: parts.join("/"), name: prettyName(safe, kind), kept: true };
      } catch {
        /* added below */
      }
      return this.add(kind, group, name, data);
    },
    addFile(kind, group, file) {
      return this.add(kind, group, path.basename(file), fs.readFileSync(file));
    },
  };
}

module.exports = { createSoundLibrary, SOUND_KINDS: KINDS };
