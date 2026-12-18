const fs = require("fs");
const os = require("os");
const path = require("path");
const { unzipSync, inflateSync, strFromU8, strToU8, Zip, ZipPassThrough, ZipDeflate } = require("fflate");

// Kraken packs: a book, an adventure or a rulebook in Kraken's own file, so it
// opens on any computer with Kraken and nothing else (no Fantasy Grounds, no
// .mod file). A pack is a zip named <book>.kpack holding:
//
//   kraken-pack.json   what it is: { format: "kraken-pack", version, name,
//                      title, category, ruleset (the Kraken ruleset it is
//                      for: "Castles & Crusades", "D&D 3.5E"...), author,
//                      cover, hasBook, records, pictures, made, from }
//   records.json       its records, as Kraken keeps them in a campaign:
//                      [{ id, type, name, visibility, source, data }]: the
//                      book's pages and contents, creatures, gear, spells,
//                      classes, races, story, encounters, treasure, tables,
//                      maps (an image record: its picture, grid, walls, doors
//                      and lights). Rich text is Kraken's small markup (p, h,
//                      b, i, u, list/li, table/tr/td, frame, link); a link
//                      names its target by the record's path and the pack's
//                      name ("npc.goblin@C&C Monsters & Treasure").
//   <pictures>         the book's pictures, maps and tokens, at the paths the
//                      records name ("images/map-1.webp", "tokens/ogre.webp").
//
// Packs live in one folder (Documents/Maelstrom VTT/Packs, or KRAKEN_PACKS):
// copy it to another computer and every book comes along. Kraken reads a pack
// wherever it reads a book (the Books window, activation into a campaign, the
// Library, maps with walls); when a book is both a pack and an FG module, the
// pack is read unless the module is newer.
//
// A pack is made from an FG module the GM owns (makePack): its records are
// read once by Kraken's importer and written as JSON; its pictures are copied
// as they are. A pack holds the GM's own books: it is never shipped with
// Kraken or put in its repository.

const MANIFEST = "kraken-pack.json";
const RECORDS = "records.json";
const NAVIGATION = "navigation.json";
const FORMAT = "kraken-pack";
// 2: a book's pages kept in categories (a 3.5E Monster Manual's creatures)
// and a rulebook's tables are read; a pack made before is remade from its module.
// 3 adds where a pack is filed (kind, group, order, parent), its thumbnail and what it holds (contents); a pack in
// format 2 is still current (those fields are worked out for it), only one below 2 is made again.
const VERSION = 3;
const CURRENT = 2;
const EXTENSION = ".kpack";

// Which Kraken ruleset an FG module's ruleset is for.
const KRAKEN_RULESET = {
  siegecore: "Castles & Crusades",
  cncrpg: "Castles & Crusades",
  "castles & crusades": "Castles & Crusades",
  "3.5e": "D&D 3.5E",
  "d&d 3.5e": "D&D 3.5E",
  pfrpg: "PFRPG",
  pf1: "PFRPG",
  pf1e: "PFRPG",
  pathfinder: "PFRPG",
  "pathfinder 1e": "PFRPG",
  "2e": "AD&D 2E",
  "ad&d 2e": "AD&D 2E",
  mgt2: "Traveller",
  mgt2e: "Traveller",
  traveller: "Traveller",
  "5e": "D&D 5E",
  "d&d 5e": "D&D 5E",
  descendingdarkness: "Descending Darkness",
  "descending darkness": "Descending Darkness",
  dd: "Descending Darkness",
  "apeira astra": "Apeira Astra",
  cairn: "Cairn",
  ironsworn: "Ironsworn",
  starforged: "Starforged",
  "basic fantasy": "Basic Fantasy",
  basicfantasy: "Basic Fantasy",
  "fate core": "Fate Core",
  "fate accelerated": "Fate Accelerated",
  "forged in the dark": "Forged in the Dark",
  any: "Any",
  corerpg: "Any",
  "": "Any",
};
const krakenRuleset = (fgRuleset) => KRAKEN_RULESET[String(fgRuleset ?? "").trim().toLowerCase()] ?? String(fgRuleset ?? "").trim();

function packFolder() {
  if (process.env.KRAKEN_PACKS) return process.env.KRAKEN_PACKS;
  if (fs.existsSync(path.join(__dirname, "kfolders.cjs"))) return require("./kfolders.cjs").folderOf("packs");
  return path.join(os.tmpdir(), "maelstrom-packs");
}
// Kraken's own games' books, shipped as packs like any other (games/packs,
// made from games/modules by npm run build-packs): the app holds no book of
// its own in any other form.
const BUNDLED = path.join(__dirname, "..", "games", "packs");
const isPack = (file) => String(file).toLowerCase().endsWith(EXTENSION);
// A book's file name, safe on every system (the pack keeps its own name inside).
const fileName = (name) => `${String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 120) || "Book"}${EXTENSION}`;

// ZIP64 replaces only the overflowing fields, in original field order.
// A small picture can be stored beyond the 4 GiB mark in a large module.
function entryLocation(directory, i, nameLength) {
  let uncompressed = directory.readUInt32LE(i + 24);
  let packed = directory.readUInt32LE(i + 20);
  let offset = directory.readUInt32LE(i + 42);
  if (uncompressed !== 0xffffffff && packed !== 0xffffffff && offset !== 0xffffffff) return { uncompressed, packed, offset };
  let pos = i + 46 + nameLength;
  const end = Math.min(directory.length, pos + directory.readUInt16LE(i + 30));
  while (pos + 4 <= end) {
    const kind = directory.readUInt16LE(pos);
    const next = pos + 4 + directory.readUInt16LE(pos + 2);
    if (next > end) break;
    if (kind === 1) {
      const fields = directory.subarray(pos + 4, next);
      let at = 0;
      if (uncompressed === 0xffffffff) {
        if (at + 8 > fields.length) throw new Error("Truncated ZIP64 uncompressed size.");
        uncompressed = Number(fields.readBigUInt64LE(at));
        at += 8;
      }
      if (packed === 0xffffffff) {
        if (at + 8 > fields.length) throw new Error("Truncated ZIP64 compressed size.");
        packed = Number(fields.readBigUInt64LE(at));
        at += 8;
      }
      if (offset === 0xffffffff) {
        if (at + 8 > fields.length) throw new Error("Truncated ZIP64 offset.");
        offset = Number(fields.readBigUInt64LE(at));
      }
      return { uncompressed, packed, offset };
    }
    pos = next;
  }
  throw new Error("Missing ZIP64 entry details.");
}

const DEFAULT_MAX_ENTRY_BYTES = 512 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024;

// Some entries of a pack (or any zip: an FG module), read from the zip's directory at its end: only
// those entries' bytes are read from disk, not the whole file (a pack is
// hundreds of megabytes of pictures; its description a few kilobytes).
function readEntries(file, names, { maxEntryBytes = DEFAULT_MAX_ENTRY_BYTES, maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES, inspectMeta = null } = {}) {
  const wanted = typeof names === "function" ? names : (name) => names.includes(name);
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const at = (length, position) => {
      if (!Number.isSafeInteger(length) || !Number.isSafeInteger(position) || position < 0 || length < 0 || length > size - position)
        throw new Error("Invalid pack entry bounds.");
      const buffer = Buffer.alloc(length);
      for (let read = 0; read < length;) {
        const count = fs.readSync(fd, buffer, read, length - read, position + read);
        if (!count) throw new Error("Incomplete pack entry.");
        read += count;
      }
      return buffer;
    };
    const tail = at(Math.min(size, 65557), Math.max(0, size - 65557));
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0 || end + 22 > tail.length) throw new Error("That is not a Maelstrom pack.");
    let length = tail.readUInt32LE(end + 12);
    let position = tail.readUInt32LE(end + 16);
    if (length === 0xffffffff || position === 0xffffffff) {
      const locatorPos = size - tail.length + end - 20;
      if (locatorPos < 0) throw new Error("Missing ZIP64 locator.");
      const locator = at(20, locatorPos);
      if (locator.readUInt32LE(0) !== 0x07064b50) throw new Error("Missing ZIP64 locator.");
      const zip64 = at(56, Number(locator.readBigUInt64LE(8)));
      if (zip64.readUInt32LE(0) !== 0x06064b50) throw new Error("Missing ZIP64 directory.");
      length = Number(zip64.readBigUInt64LE(40));
      position = Number(zip64.readBigUInt64LE(48));
    }
    const directory = at(length, position);
    const found = Object.create(null);
    let totalInflated = 0;
    for (let i = 0; i + 46 <= directory.length && directory.readUInt32LE(i) === 0x02014b50; ) {
      const nameLength = directory.readUInt16LE(i + 28);
      if (i + 46 + nameLength > directory.length) throw new Error("Truncated pack directory entry.");
      const name = directory.toString("utf8", i + 46, i + 46 + nameLength);
      const loc = entryLocation(directory, i, nameLength);
      if (inspectMeta) inspectMeta({ name, uncompressed: loc.uncompressed, packed: loc.packed });
      if (wanted(name)) {
        const method = directory.readUInt16LE(i + 10);
        if (method !== 8 && method !== 0) throw new Error("Unsupported pack compression.");
        if (loc.uncompressed > maxEntryBytes) throw new Error(`Pack entry "${name}" exceeds uncompressed size limit.`);
        if (totalInflated + loc.uncompressed > maxTotalBytes) throw new Error("Pack exceeds total uncompressed size limit.");
        const local = at(30, loc.offset);
        if (local.readUInt32LE(0) !== 0x04034b50) throw new Error("Invalid pack entry.");
        const data = at(loc.packed, loc.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28));
        const inflated = method === 8 ? inflateSync(data, loc.uncompressed > 0 ? { out: new Uint8Array(loc.uncompressed) } : undefined) : new Uint8Array(data.buffer, data.byteOffset, data.length);
        if (inflated.length > maxEntryBytes || totalInflated + inflated.length > maxTotalBytes) {
          throw new Error("Pack exceeds uncompressed size limit.");
        }
        totalInflated += inflated.length;
        found[name] = inflated;
      }
      i += 46 + nameLength + directory.readUInt16LE(i + 30) + directory.readUInt16LE(i + 32);
    }
    return found;
  } finally {
    fs.closeSync(fd);
  }
}

// The pack's own description (only that entry is read).
function readManifest(file) {
  const found = readEntries(file, [MANIFEST]);
  const bytes = found[MANIFEST];
  if (!bytes) throw new Error("That is not a Maelstrom pack (no kraken-pack.json).");
  const manifest = JSON.parse(strFromU8(bytes));
  if (manifest?.format !== FORMAT) throw new Error("That is not a Maelstrom pack.");
  if (Number(manifest.version) > VERSION) throw new Error("That pack was made by a newer Maelstrom: update Maelstrom to open it.");
  return manifest;
}

// A pack read whole (its description, records, and optional navigation descriptors; pictures stay packed).
function readPack(file) {
  const found = readEntries(file, [MANIFEST, RECORDS, NAVIGATION]);
  if (!found[MANIFEST]) throw new Error("That is not a Maelstrom pack (no kraken-pack.json).");
  const manifest = JSON.parse(strFromU8(found[MANIFEST]));
  if (manifest?.format !== FORMAT) throw new Error("That is not a Maelstrom pack.");
  if (Number(manifest.version) > VERSION) throw new Error("That pack was made by a newer Maelstrom: update Maelstrom to open it.");
  const records = found[RECORDS] ? JSON.parse(strFromU8(found[RECORDS])) : [];
  const navigation = found[NAVIGATION] ? JSON.parse(strFromU8(found[NAVIGATION])) : [];
  return {
    info: { name: manifest.name, displayName: manifest.title || manifest.name, ruleset: manifest.from?.ruleset ?? "", kraken: manifest.ruleset, author: manifest.author ?? "", file },
    manifest,
    records: Array.isArray(records) ? records : [],
    navigation: Array.isArray(navigation) ? navigation : [],
    images: Array.isArray(manifest.pictures) ? manifest.pictures : [],
  };
}

// The packs in the packs folder, by their book's name and by their file's
// name (without .kpack): each pack's description is read once, again only
// when its file changes.
const described = new Map(); // file -> { key, manifest }
function packIndex(folder = packFolder()) {
  const byName = new Map();
  let entries = [];
  // A folder per game (Packs/AD&D 2E...) with arbitrary nested category/series subfolders; never a hidden folder or the wizards'.
  // Read a level at a time (the shipped packs sit inside the app's archive, which lists one folder at a time).
  const walk = (dir, prefix, depth) => {
    let found;
    try {
      found = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of found) {
      if (entry.isFile() && isPack(entry.name)) entries.push(prefix + entry.name);
      else if (entry.isDirectory() && depth < 8 && !entry.name.startsWith(".") && entry.name !== "Wizards") walk(path.join(dir, entry.name), `${prefix}${entry.name}${path.sep}`, depth + 1);
    }
  };
  walk(folder, "", 0);
  if (!entries.length && !fs.existsSync(folder)) return byName;
  for (const entry of entries) {
    const file = path.join(folder, entry);
    try {
      const stat = fs.statSync(file);
      const key = `${stat.size}|${Math.round(stat.mtimeMs)}`;
      let known = described.get(file);
      if (known?.key !== key) {
        known = { key, manifest: readManifest(file) };
        described.set(file, known);
      }
      byName.set(known.manifest.name, file);
      byName.set(entry.slice(0, -EXTENSION.length), file);
      const base = path.basename(entry, EXTENSION);
      if (!byName.has(base)) byName.set(base, file);
    } catch {
      /* not a pack Kraken can read */
    }
  }
  return byName;
}
// The pack of a book's name (or file name) in the packs folder, if there is one.
// The GM's own packs first, then the ones Kraken ships.
// A book's name said the long or the short way: "Castles & Crusades Monsters and Treasure" is "C&C Monsters & Treasure".
const sameBook = (name) => String(name ?? "").toLowerCase().replace(/castles\s*(&|and)\s*crusades/g, "c&c").replace(/\band\b/g, "&").replace(/[^a-z0-9&]+/g, "");
function packFor(name) {
  const wanted = String(name ?? "").trim();
  const exact = packIndex().get(wanted) ?? packIndex(BUNDLED).get(wanted);
  if (exact) return exact;
  const key = sameBook(wanted);
  for (const index of [packIndex(), packIndex(BUNDLED)]) for (const [known, file] of index) if (sameBook(known) === key) return file;
  return null;
}
// A pack's format version (its manifest's), read once a file.
function packVersion(file) {
  try {
    const stat = fs.statSync(file);
    const key = `${stat.size}|${Math.round(stat.mtimeMs)}`;
    let known = described.get(file);
    if (known?.key !== key) {
      known = { key, manifest: readManifest(file) };
      described.set(file, known);
    }
    return Number(known.manifest.version) || 1;
  } catch {
    return 0;
  }
}
// Whether a pack is as Kraken makes them now (else its module is read, until the pack is made again).
const packCurrent = (file) => packVersion(file) >= CURRENT;
// The pack, unless the FG module it was made from is newer (the GM changed it
// since), or the pack was made by an older Kraken.
function preferPack(pack, module) {
  if (!pack) return module;
  if (!module) return pack;
  if (!packCurrent(pack)) return module;
  try {
    return fs.statSync(module).mtimeMs > fs.statSync(pack).mtimeMs + 1000 ? module : pack;
  } catch {
    return pack;
  }
}

// A module's files, as names (and sizes) and a reader for a batch of them.
function sourceFiles(source) {
  if (fs.statSync(source).isDirectory()) {
    const names = fs
      .readdirSync(source, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(source, path.join(entry.parentPath ?? entry.path, entry.name)).replaceAll("\\", "/"));
    return { names: names.map((name) => ({ name, size: fs.statSync(path.join(source, name)).size })), read: (batch) => Object.fromEntries(batch.map((name) => [name, new Uint8Array(fs.readFileSync(path.join(source, name)))])) };
  }
  const bytes = new Uint8Array(fs.readFileSync(source));
  const names = [];
  unzipSync(bytes, {
    filter: (entry) => {
      if (!entry.name.endsWith("/")) names.push({ name: entry.name, size: entry.originalSize });
      return false;
    },
  });
  return {
    names,
    read: (batch) => {
      const wanted = new Set(batch);
      return unzipSync(bytes, { filter: (entry) => wanted.has(entry.name) });
    },
  };
}
// What a pack carries of a module's files: its pictures, tokens and sounds, not FG's XML or scripts.
const KEEP = /\.(png|webp|jpe?g|gif|webm|mp4|ogg|mp3|wav|m4a)$/i;
const COMPRESSED = /\.(png|webp|jpe?g|gif|webm|mp4|ogg|mp3|m4a)$/i;

// Make a pack from an FG module (a .mod file or an unpacked folder). read: the
// importer's readModule; describe: the shelf's description of a module (its
// category, cover, whether it has a book). Writes <folder>/<name>.kpack (in
// place of an older one, only when whole) and says what it holds.
// What a pack holds, counted by the sidebar list each record shows in (docs/kpack-format.md "contents").
const LIST_OF = { refpage: "pages", npc: "npcs", item: "items", spell: "spells", spelldesc: "spells", encounter: "story", story: "story", storytemplate: "story", battle: "encounters", battlerandom: "encounters", treasureparcels: "parcels", treasureparcel: "parcels", table: "tables", tables: "tables", image: "images", quest: "quests", vehicle: "vehicles", location: "locations", class: "classes", race: "races", feat: "feats", skill: "skills", pregencharsheet: "characters", card: "cards", deck: "cards", note: "notes", effect: "effects" };
function contentsOf(records) {
  const counts = {};
  for (const record of records) {
    const list = LIST_OF[record.type] ?? "other";
    counts[list] = (counts[list] ?? 0) + 1;
  }
  return counts;
}
// A pack's folder: the game's own, inside the packs folder (Packs/AD&D 2E, Packs/Any...).
// A name of dots alone ("..") would be a folder outside it: Any.
const gameFolder = (folder, ruleset) => {
  const name = String(ruleset || "Any").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim();
  return path.join(folder, !name || /^\.+$/.test(name) ? "Any" : name);
};

// extra: files made for the pack that the source does not hold ({ name: bytes }: a Foundry scene's plain background).
function makePack(source, { read, describe, folder = packFolder(), onProgress = () => undefined, fileName = "", from = null, extra = {} } = {}) {
  const module = read(source);
  const about = describe(source) ?? {};
  const { info } = module;
  const home = gameFolder(folder, krakenRuleset(info.ruleset));
  fs.mkdirSync(home, { recursive: true });
  // fileName: sanitized so caller input can never traverse outside home.
  const rawBase = String(fileName || path.basename(source).replace(/\.mod$/i, "")).replace(/\.kpack$/i, "");
  const safeBase = path.basename(rawBase.replaceAll("\\", "/")).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 120) || "Book";
  const target = path.join(home, safeBase + EXTENSION);
  // The same pack left flat in the packs folder by an older Maelstrom: replaced by this one.
  const flat = path.join(folder, path.basename(target));
  const temporary = `${target}.${process.pid}.${Date.now()}.part`;
  const files = sourceFiles(source);
  const kept = files.names.filter((item) => KEEP.test(item.name));
  const hasClientXml = files.names.some((item) => /^client\.xml$/i.test(item.name));
  const hasDbXml = files.names.some((item) => /^db\.xml$/i.test(item.name));
  const records = module.records.map(({ id, type, name, visibility, source: from, data }) => ({ id, type, name, visibility, source: from, data }));
  const navigation = Array.isArray(module.navigation)
    ? module.navigation.map(({ id, type, name, visibility, source: from, data }) => ({ id, type, name, visibility, source: from, data }))
    : [];
  const manifest = {
    format: FORMAT,
    version: VERSION,
    name: info.name,
    title: info.displayName || about.title || info.name,
    category: about.category || "Other",
    ruleset: krakenRuleset(info.ruleset),
    // Where it is filed (shared/packs/organize.mjs worked it out from its category and title; edit to change).
    ...filing(info, about, records),
    // A client.xml-only module is explicitly a players' book (auto-checks Players when activated).
    ...(hasClientXml && !hasDbXml ? { forPlayers: true } : {}),
    // Its icon in the lists: the module's own thumbnail, else its cover.
    thumbnail: kept.find((item) => /^thumbnail\.(png|webp|jpe?g)$/i.test(item.name))?.name || about.cover || "",
    contents: contentsOf(records),
    author: info.author || "",
    cover: about.cover || "",
    hasBook: Boolean(about.hasBook),
    hasStory: records.some((record) => record.type === "encounter"),
    records: records.length,
    pictures: [...kept.map((item) => item.name), ...Object.keys(extra)],
    made: new Date().toISOString(),
    from: from ?? { kind: "fg-module", name: info.name, ruleset: info.ruleset || "", ...(module.report ? { report: module.report } : {}) },
  };
  const fd = fs.openSync(temporary, "w");
  let failed = null;
  let finished = false;
  const zip = new Zip((error, data, final) => {
    if (error) failed = error;
    else fs.writeSync(fd, data);
    if (final) finished = true;
  });
  const add = (name, bytes, deflate) => {
    const entry = deflate ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name);
    zip.add(entry);
    entry.push(bytes, true);
  };
  let promoted = false;
  try {
    add(MANIFEST, strToU8(JSON.stringify(manifest, null, 1)), true);
    add(RECORDS, strToU8(JSON.stringify(records)), true);
    if (navigation.length > 0) add(NAVIGATION, strToU8(JSON.stringify(navigation)), true);
    // The pictures in batches of about 64 MB, so a 400 MB module is never all unpacked at once.
    let batch = [];
    let size = 0;
    let done = 0;
    const flush = () => {
      if (!batch.length) return;
      const read = files.read(batch);
      for (const name of batch) if (read[name]) add(name, read[name], !COMPRESSED.test(name));
      done += batch.length;
      onProgress({ done, total: kept.length });
      batch = [];
      size = 0;
    };
    for (const item of kept) {
      batch.push(item.name);
      size += item.size;
      if (size > 64 * 1024 * 1024) flush();
    }
    flush();
    for (const [name, bytes] of Object.entries(extra)) add(name, bytes, !COMPRESSED.test(name));
    zip.end();
  } finally {
    fs.closeSync(fd);
    if (!promoted && (failed || !finished)) {
      try {
        fs.rmSync(temporary, { force: true });
      } catch {
        /* ignore cleanup error */
      }
    }
  }
  if (failed || !finished) {
    throw failed ?? new Error("The pack could not be written.");
  }
  try {
    fs.renameSync(temporary, target);
    promoted = true;
  } finally {
    if (!promoted) {
      try {
        fs.rmSync(temporary, { force: true });
      } catch {
        /* ignore cleanup error */
      }
    }
  }
  if (flat !== target && fs.existsSync(flat)) fs.rmSync(flat, { force: true });
  return { file: target, name: manifest.name, title: manifest.title, ruleset: manifest.ruleset, records: records.length, pictures: kept.length + Object.keys(extra).length, bytes: fs.statSync(target).size, ...(manifest.from?.report ? { report: manifest.from.report } : {}) };
}

// kind, group and order for a new pack, as the lists file it (no parent: that is found among the other packs).
function filing(info, about, records) {
  try {
    const modPath = fs.existsSync(path.join(__dirname, "shared", "packs", "organize.mjs"))
      ? "./shared/packs/organize.mjs"
      : "../shared/packs/organize.mjs";
    const { organize } = require(modPath);
    const placed = organize({ title: info.displayName || about.title || info.name, name: info.name, category: about.category || "", hasBook: Boolean(about.hasBook), hasStory: records.some((record) => record.type === "encounter") });
    return { kind: placed.kind, ...(placed.group ? { group: placed.group } : {}), order: placed.order };
  } catch {
    return {};
  }
}

module.exports = { BUNDLED, CURRENT, gameFolder, contentsOf, readEntries, packVersion, packCurrent, packFolder, isPack, fileName, readManifest, readPack, packFor, packIndex, preferPack, makePack, krakenRuleset, EXTENSION, FORMAT, VERSION };
