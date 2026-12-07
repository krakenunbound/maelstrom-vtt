// FG's module export (/export, scripts/manager_export.lua): the campaign's own records, whole kinds or chosen ones,
// written into a Maelstrom pack (.kpack, Maelstrom's module) in the packs folder, under the game's folder, so any
// campaign of that game (or of any game) can make it active as a book.
//  - records keep the kinds a book's records have: the campaign's story becomes story entries (its pages as text),
//    its encounters, parcels and tables the book's, characters pregenerated characters
//  - links between exported records (an encounter's creatures, a table's results, links in text) point into the
//    pack; links to anything else are kept as they are
//  - a campaign image (a map) goes in with its picture (the one Map Studio painted, if any), its walls, doors, lights
//    and grid as the table keeps them: the other campaign opens it as the same map
//  - an NPC's or item's own pictures (its portrait, token, picture: a book's or the art library's) go in with it, so
//    the other campaign has them; other pictures stay where they are (a story's): the pack names them
//  - a story's read-aloud blocks (frame boxed or sea) are kept as read-aloud text (<frame>)
//  - the name, title, category, author; for this game or any game; whether the players may read it
// A pack this did not make (a converted book) is never written over.
const fs = require("fs");
const path = require("path");
const { zipSync, strToU8 } = require("fflate");
const packs = require("./packs.cjs");

// The kinds a campaign record may be exported as, and what each is kept as in the book (shared/packs/exportable.mjs).
const { BOOK_TYPE, EXPORTABLE: KINDS } = require("../shared/packs/exportable.mjs");
const EXPORTABLE = new Set(KINDS);
const FROM = "campaign-export";

const escape = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// A story's pages as FG's formatted text: text as it is, a header as a heading, pictures and pages named.
function storyText(data) {
  if (!Array.isArray(data.blocks)) return String(data.text ?? "");
  return data.blocks
    .map((block) => {
      if (block.kind === "header") return `<h>${escape(block.text)}</h>`;
      if (block.kind === "separator") return "<p>* * *</p>";
      const words = [block.text, block.kind === "columns" ? block.text2 : ""].filter(Boolean).join("");
      const linked = block.link?.label ? `<p><i>${escape(block.link.label)}</i></p>` : "";
      // A read-aloud block (the Story Editor's boxed or sea frame) stays read aloud in the book: <frame>.
      const readAloud = ["boxed", "sea"].includes(String(block.frame ?? "")) && words.trim() && !/<frame\b/i.test(words);
      return `${linked}${readAloud ? `<frame>${words}</frame>` : words}`;
    })
    .join("");
}

/**
 * maps: a campaign image's record id -> { bytes, ext, width, height, walls, lights, grid } (the host's mapForExport).
 * art: an NPC's or item's record id -> { picture | token | portrait: { reference, bytes, ext } } (the host's pictureForExport).
 * @param {{ records: any[]; maps?: Map<string, any>; art?: Map<string, Record<string, { reference: string; bytes: Uint8Array; ext: string }>>; name: string; title?: string; category?: string; author?: string; ruleset: string; anyGame?: boolean; forPlayers?: boolean; folder?: string }} input
 */
function exportPack({ records, maps = new Map(), art = new Map(), name, title, category, author, ruleset, anyGame = false, forPlayers = false, folder = packs.packFolder() }) {
  const packName = String(name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 100);
  if (!packName) throw new Error("Give the module a name.");
  const chosen = records.filter((record) => EXPORTABLE.has(record.type) && !record.source);
  if (!chosen.length) throw new Error("Nothing to export: choose some of the campaign's own records.");
  const game = anyGame ? "Any" : ruleset;
  const home = packs.gameFolder(folder, game);
  const target = path.join(home, packs.fileName(packName));
  if (fs.existsSync(target)) {
    let made = "";
    try {
      made = packs.readManifest(target).from?.kind ?? "";
    } catch {
      /* not a pack Maelstrom can read: not this one's either */
    }
    if (made !== FROM) throw new Error(`There is already a book ${path.basename(target)} that was not exported from a campaign: choose another name.`);
  }
  const bookId = path.basename(target, packs.EXTENSION);
  const prefix = packName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "export";
  // Each record's place in the pack, by kind: npc.id-00001@<name>.
  const counts = {};
  const placed = chosen.map((record) => {
    const type = BOOK_TYPE[record.type] ?? record.type;
    counts[type] = (counts[type] ?? 0) + 1;
    return { record, type, fgPath: `${type}.id-${String(counts[type]).padStart(5, "0")}@${packName}` };
  });
  // Links to exported records point into the pack: a record name (an encounter's creature, a table's result)
  // becomes its path; a Maelstrom link to a record opens the book's record.
  const fgById = new Map();
  const encodedById = new Map();
  for (const { record, fgPath } of placed) {
    fgById.set(record.id, fgPath);
    encodedById.set(encodeURIComponent(record.id), encodeURIComponent(`"record":"${bookId}|${fgPath}"`));
  }
  const ENCODED_PREFIX = encodeURIComponent('"record":"');
  const rewrite = (json) => {
    if (!fgById.size) return json;
    let out = json;
    if (out.includes('"recordname":"') || out.includes('"record":"')) {
      out = out.replace(/"(recordname|record)":"([^"\\]*)"/g, (match, key, id) => {
        const fgPath = fgById.get(id);
        if (!fgPath) return match;
        return key === "recordname" ? `"recordname":"${fgPath}"` : `"record":"${bookId}|${fgPath}"`;
      });
    }
    if (out.includes(ENCODED_PREFIX)) {
      out = out.replace(/%22record%22%3A%22([^"\\]*?)%22/g, (match, encId) => encodedById.get(encId) ?? match);
    }
    return out;
  };
  // The pictures of the maps, by their file in the pack.
  /** @type {Record<string, Uint8Array>} */
  const pictures = {};
  const used = new Set();
  // A picture's file in the pack, by what the record named (every goblin's one token is one file).
  const artFiles = new Map();
  const stemOf = (text, fallback) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || fallback;
  const out = placed.map(({ record, type, fgPath }) => {
    let { fgPath: _old, ...data } = record.data ?? {};
    if (record.type === "story") data.text = storyText(data);
    for (const [key, picture] of Object.entries(art.get(record.id) ?? {})) {
      let file = artFiles.get(picture.reference);
      if (!file) {
        const folder = key === "token" ? "tokens" : "images";
        const stem = stemOf(String(picture.reference).split("@")[0].split("/").pop().replace(/\.[a-z0-9]+$/i, ""), key);
        file = `${folder}/${stem}${picture.ext}`;
        for (let n = 2; used.has(file); n += 1) file = `${folder}/${stem}-${n}${picture.ext}`;
        used.add(file);
        artFiles.set(picture.reference, file);
        pictures[file] = picture.bytes;
      }
      data[key] = file;
    }
    const map = record.type === "image" ? maps.get(record.id) : null;
    if (record.type === "image") {
      if (!map) throw new Error(`The picture of ${record.name} was not found.`);
      // Its picture in the pack as a book's map is kept (FG's image record: one picture layer and the grid), and
      // the walls, lights and grid as the table keeps them (data.kraken: they come in the first time it opens).
      const stem = stemOf(record.name, "map");
      let file = `images/${stem}${map.ext}`;
      for (let n = 2; used.has(file); n += 1) file = `images/${stem}-${n}${map.ext}`;
      used.add(file);
      pictures[file] = map.bytes;
      const size = Math.max(1, Math.round(Number(map.grid?.size) || 100));
      data = {
        name: record.name,
        image: { grid: "on", gridsize: `${size},${size}`, gridoffset: "0,0", layers: { layer: [{ name: record.name, id: "0", parentid: "-1", type: "image", bitmap: file }] } },
        kraken: { walls: map.walls ?? [], lights: map.lights ?? [], ...(map.grid ? { grid: map.grid } : {}) },
      };
    }
    return {
      id: `${prefix}:${fgPath.split("@")[0]}`,
      type,
      name: record.name,
      visibility: forPlayers ? "all" : "gm",
      source: packName,
      data: JSON.parse(rewrite(JSON.stringify({ ...data, fgPath, fgCategory: String(record.data?.category ?? data.fgCategory ?? "") }))),
    };
  });
  const hasStory = out.some((record) => record.type === "encounter");
  const manifest = {
    format: packs.FORMAT,
    version: packs.VERSION,
    name: packName,
    title: String(title ?? "").trim().slice(0, 120) || packName,
    category: String(category ?? "").trim().slice(0, 60) || "Campaign Exports",
    ruleset: game,
    // A players' book is a book they may read; else an adventure (its story) or the GM's book.
    kind: forPlayers ? "rules" : hasStory ? "adventure" : "other",
    forPlayers: Boolean(forPlayers),
    thumbnail: "",
    contents: packs.contentsOf(out),
    author: String(author ?? "").trim().slice(0, 120),
    cover: "",
    hasBook: false,
    hasStory,
    records: out.length,
    pictures: Object.keys(pictures),
    made: new Date().toISOString(),
    from: { kind: FROM, ruleset: "" },
  };
  fs.mkdirSync(home, { recursive: true });
  const temporary = `${target}.part`;
  // Pictures stored as they are (already compressed); the description and records deflated.
  const entries = { "kraken-pack.json": strToU8(JSON.stringify(manifest, null, 1)), "records.json": strToU8(JSON.stringify(out)) };
  for (const [file, bytes] of Object.entries(pictures)) entries[file] = [bytes, { level: 0 }];
  fs.writeFileSync(temporary, zipSync(entries, { level: 6 }));
  fs.renameSync(temporary, target);
  return { file: target, book: bookId, name: packName, ruleset: game, records: out.length, maps: placed.filter(({ record }) => record.type === "image").length, pictures: Object.keys(pictures).length, contents: manifest.contents };
}

module.exports = { exportPack, EXPORTABLE, BOOK_TYPE };
