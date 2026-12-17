// Module export (/export): the campaign's own records and Campaign Book chapters/pages,
// written into a Maelstrom pack (.kpack) in the packs folder under the game's folder, so any
// campaign of that game (or of any game) can activate it as a book.
//  - Campaign Book chapters, subchapters, pages, blocks, and embedded images become native refindex + refpage records
//  - Records keep the kinds a book's records have: stories, encounters, parcels, tables, NPCs, items, spells, characters
//  - Links between exported records and exported book pages are rewritten to point into the new pack
//  - Campaign images (maps) include their picture (painted if any), walls, doors, lights, and grid
//  - NPC/item portraits, tokens, pictures, and optional Cover/Thumbnail travel inside the pack
//  - A pack not created by campaign-export is never overwritten.
const fs = require("fs");
const path = require("path");
const { zipSync, strToU8 } = require("fflate");
const packs = require("./packs.cjs");
const { krakenRecordname } = require("../shared/text/formatted.mjs");

// The kinds a campaign record may be exported as, and what each is kept as in the book (shared/packs/exportable.mjs).
const { BOOK_TYPE, EXPORTABLE: KINDS } = require("../shared/packs/exportable.mjs");
const EXPORTABLE = new Set(KINDS);
const FROM = "campaign-export";

const escape = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (text) => escape(text).replace(/"/g, "&quot;");
// A story's pages as formatted text: text as it is, a header as a heading, pictures and pages named.
function storyText(data) {
  if (!Array.isArray(data.blocks)) return String(data.text ?? "");
  return data.blocks
    .map((block) => {
      if (block.kind === "header") return `<h>${escape(block.text)}</h>`;
      if (block.kind === "separator") return "<p>* * *</p>";
      const words = [block.text, block.kind === "columns" ? block.text2 : ""].filter(Boolean).join("");
      const linked = block.link?.label ? `<p><i>${escape(block.link.label)}</i></p>` : "";
      const readAloud = ["boxed", "sea"].includes(String(block.frame ?? "")) && words.trim() && !/<frame\b/i.test(words);
      return `${linked}${readAloud ? `<frame>${words}</frame>` : words}`;
    })
    .join("");
}

/**
 * maps: a campaign image's record id -> { bytes, ext, width, height, walls, lights, grid } (the host's mapForExport).
 * art: an NPC's or item's record id -> { picture | token | portrait: { reference, bytes, ext } } (the host's pictureForExport).
 * book: optional { chapters, pages } from table.campaignBookForExport().
 * bookPictures: optional Map<string, { bytes: Uint8Array; ext: string }> keyed by `${sourceBook || "@own"}|${file}`.
 * cover: optional { bytes: Uint8Array; ext: string }.
 */
function exportPack({
  records = [],
  maps = new Map(),
  art = new Map(),
  book = null,
  bookPictures = new Map(),
  cover = null,
  fileName = "",
  name,
  title,
  category,
  author,
  ruleset,
  anyGame = false,
  forPlayers = false,
  readOnly = false,
  recordViews = [],
  folder = packs.packFolder(),
}) {
  const packName = String(name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 100);
  if (!packName) throw new Error("Give the module a name.");
  const fileBase = String(fileName ?? "").replace(/[\u0000-\u001f]/g, "").replace(/\.kpack$/i, "").trim().slice(0, 100) || packName;
  const chosen = records.filter((record) => EXPORTABLE.has(record.type) && !record.source);
  const rawChapters = Array.isArray(book?.chapters) ? book.chapters : [];
  const rawBookPages = book?.pages && typeof book.pages === "object" ? book.pages : {};
  const bookPageList = rawChapters.flatMap((ch) => (ch.sections ?? []).flatMap((sec) => sec.pages ?? []));
  if (!chosen.length && !bookPageList.length) throw new Error("Nothing to export: choose records or include your Campaign Book.");

  const game = anyGame ? "Any" : ruleset;
  const home = packs.gameFolder(folder, game);
  const target = path.join(home, packs.fileName(fileBase));
  if (fs.existsSync(target)) {
    let made = "";
    try {
      made = packs.readManifest(target).from?.kind ?? "";
    } catch {
      /* not a pack Maelstrom can read: not this one's either */
    }
    if (made !== FROM) throw new Error(`There is already a book ${path.basename(target)} that was not exported from a campaign: choose another file name.`);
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

  // Assign stable refpage keys for every Campaign Book page.
  const pageKeyById = new Map();
  let pageCounter = 0;
  for (const ref of bookPageList) {
    if (!ref?.id || pageKeyById.has(ref.id)) continue;
    pageCounter += 1;
    pageKeyById.set(ref.id, `id-${String(pageCounter).padStart(5, "0")}`);
  }

  // Links to exported records and exported Campaign Book pages point into the new pack.
  const jsonEsc = (str) => JSON.stringify(String(str)).slice(1, -1);
  const fgById = new Map();
  const encodedById = new Map();
  for (const { record, fgPath } of placed) {
    fgById.set(record.id, fgPath);
    encodedById.set(encodeURIComponent(record.id), encodeURIComponent(`"record":"${jsonEsc(`${bookId}|${fgPath}`)}"`));
  }
  const ENCODED_PREFIX = encodeURIComponent('"record":"');
  const ENCODED_CAMP_BOOK = encodeURIComponent('"book":"__campaign__"');
  const rewrite = (json) => {
    let out = json;
    if (fgById.size) {
      if (out.includes('"recordname":"') || out.includes('"record":"')) {
        out = out.replace(/"(recordname|record)":"([^"\\]*)"/g, (match, key, id) => {
          const fgPath = fgById.get(id);
          if (!fgPath) return match;
          return key === "recordname" ? `"recordname":"${jsonEsc(fgPath)}"` : `"record":"${jsonEsc(`${bookId}|${fgPath}`)}"`;
        });
      }
      if (out.includes(ENCODED_PREFIX)) {
        out = out.replace(/%22record%22%3A%22([^"\\]*?)%22/g, (match, encId) => encodedById.get(encId) ?? match);
      }
    }
    if (pageKeyById.size && out.includes(ENCODED_CAMP_BOOK)) {
      out = out.replace(new RegExp(ENCODED_CAMP_BOOK, "g"), encodeURIComponent(`"book":"${jsonEsc(bookId)}"`));
      for (const [oldId, newKey] of pageKeyById) {
        const from = encodeURIComponent(`"page":"${oldId}"`);
        const to = encodeURIComponent(`"page":"${newKey}"`);
        if (out.includes(from)) out = out.split(from).join(to);
      }
    }
    return out;
  };

  /** @type {Record<string, Uint8Array>} */
  const pictures = {};
  const used = new Set();
  const artFiles = new Map();
  const stemOf = (text, fallback) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || fallback;
  const storePicture = (key, folderName, fallbackStem, picture) => {
    let file = artFiles.get(key);
    if (!file) {
      const stem = stemOf(String(key).split("@")[0].split("|").pop().split("/").pop().replace(/\.[a-z0-9]+$/i, ""), fallbackStem);
      const ext = picture.ext || ".webp";
      file = folderName ? `${folderName}/${stem}${ext}` : `${stem}${ext}`;
      for (let n = 2; used.has(file); n += 1) file = folderName ? `${folderName}/${stem}-${n}${ext}` : `${stem}-${n}${ext}`;
      used.add(file);
      artFiles.set(key, file);
      pictures[file] = picture.bytes;
    }
    return file;
  };

  // Optional cover / thumbnail image
  let coverFile = "";
  if (cover?.bytes) {
    const ext = cover.ext || ".webp";
    coverFile = `thumbnail${ext}`;
    used.add(coverFile);
    pictures[coverFile] = cover.bytes;
  }

  const out = placed.map(({ record, type, fgPath }) => {
    let { fgPath: _old, ...data } = record.data ?? {};
    if (record.type === "story") data.text = storyText(data);
    for (const [key, picture] of Object.entries(art.get(record.id) ?? {})) {
      data[key] = storePicture(picture.reference, key === "token" ? "tokens" : "images", key, picture);
    }
    const map = record.type === "image" ? maps.get(record.id) : null;
    if (record.type === "image") {
      if (!map) throw new Error(`The picture of ${record.name} was not found.`);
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

  // Native KPACK Reference Manual (refindex + refpage records) from the Campaign Book.
  let bookPagesCount = 0;
  if (rawChapters.length && pageKeyById.size) {
    const indexChapters = {};
    const emittedPages = new Set();
    rawChapters.forEach((chapter, cIdx) => {
      const subchapters = {};
      (chapter.sections ?? []).forEach((section, sIdx) => {
        const refpages = {};
        (section.pages ?? []).forEach((pageRef, pIdx) => {
          const pageKey = pageKeyById.get(pageRef.id);
          if (!pageKey) return;
          const pageData = rawBookPages[pageRef.id] ?? { name: pageRef.name, blocks: [] };
          const pageName = String(pageData.name || pageRef.name || "Untitled Page");
          const recordname = `reference.refmanualdata.${pageKey}@${packName}`;
          refpages[`id-${String(pIdx + 1).padStart(5, "0")}`] = {
            name: pageName,
            keywords: String(pageRef.keywords ?? ""),
            listlink: { class: "referencemanualpage", recordname },
          };
          if (emittedPages.has(pageKey)) return;
          emittedPages.add(pageKey);
          bookPagesCount += 1;

          const blocksObj = {};
          let bIdx = 0;
          for (const block of Array.isArray(pageData.blocks) ? pageData.blocks : []) {
            if (!block || typeof block !== "object") continue;
            bIdx += 1;
            const bKey = `id-${String(bIdx).padStart(5, "0")}`;
            if (block.kind === "header") {
              blocksObj[bKey] = { blocktype: "header", text: String(block.text ?? "") };
            } else if (block.kind === "twocol") {
              blocksObj[bKey] = { blocktype: "dualtext", text: String(block.text ?? ""), text2: String(block.text2 ?? "") };
            } else if (block.kind === "picture" || block.kind === "textpic") {
              let packedFile = "";
              if (block.file) {
                const picKey = `${block.sourceBook || "@own"}|${block.file}`;
                const foundPic = bookPictures.get(picKey);
                if (foundPic?.bytes) packedFile = storePicture(picKey, "images", "image", foundPic);
              }
              if (block.kind === "textpic") {
                const left = block.side === "left";
                blocksObj[bKey] = {
                  blocktype: left ? "imageleft" : "imageright",
                  align: left ? "right,left" : "left,right",
                  picture: packedFile,
                  caption: String(block.caption ?? ""),
                  scale: Number(block.scale) || 100,
                  text: String(block.text ?? ""),
                };
              } else {
                blocksObj[bKey] = {
                  blocktype: "image",
                  align: String(block.align || "center"),
                  picture: packedFile,
                  caption: String(block.caption ?? ""),
                  scale: Number(block.scale) || 100,
                };
              }
            } else if (block.kind === "links") {
              const items = (Array.isArray(block.links) ? block.links : [])
                .map((link) => {
                  const rn = krakenRecordname(link);
                  return `<link class="kraken" recordname="${escapeAttr(rn)}">${escape(link.label || "Link")}</link>`;
                })
                .join("");
              blocksObj[bKey] = { blocktype: "text", frame: "", text: items ? `<linklist>${items}</linklist>` : "" };
            } else {
              blocksObj[bKey] = { blocktype: "text", frame: String(block.frame ?? ""), text: String(block.text ?? "") };
            }
          }
          out.push({
            id: `${prefix}:reference.refmanualdata.${pageKey}`,
            type: "refpage",
            name: pageName,
            visibility: forPlayers ? "all" : "gm",
            source: packName,
            data: JSON.parse(rewrite(JSON.stringify({ name: pageName, fgPath: recordname, blocks: blocksObj }))),
          });
        });
        subchapters[`id-${String(sIdx + 1).padStart(5, "0")}`] = {
          name: String(section.name ?? ""),
          refpages,
        };
      });
      indexChapters[`id-${String(cIdx + 1).padStart(5, "0")}`] = {
        name: String(chapter.name || `Chapter ${cIdx + 1}`),
        subchapters,
      };
    });
    const indexPath = `reference.refmanualindex@${packName}`;
    out.push({
      id: `${prefix}:reference.refmanualindex`,
      type: "refindex",
      name: String(title ?? "").trim() || packName,
      visibility: forPlayers ? "all" : "gm",
      source: packName,
      data: { fgPath: indexPath, chapters: indexChapters },
    });
  }

  const hasStory = out.some((record) => record.type === "encounter");
  const cleanViews = Array.isArray(recordViews) ? recordViews.map((v) => String(v ?? "").trim()).filter(Boolean).slice(0, 40) : [];
  const manifest = {
    format: packs.FORMAT,
    version: packs.VERSION,
    name: packName,
    title: String(title ?? "").trim().slice(0, 120) || packName,
    category: String(category ?? "").trim().slice(0, 60) || "Campaign Exports",
    ruleset: game,
    kind: forPlayers ? "rules" : hasStory || bookPagesCount > 0 ? "adventure" : "other",
    forPlayers: Boolean(forPlayers),
    readOnly: Boolean(readOnly),
    ...(cleanViews.length ? { recordViews: cleanViews } : {}),
    thumbnail: coverFile,
    contents: packs.contentsOf(out),
    author: String(author ?? "").trim().slice(0, 120),
    cover: coverFile,
    hasBook: bookPagesCount > 0,
    hasStory,
    records: out.length,
    pictures: Object.keys(pictures),
    made: new Date().toISOString(),
    from: { kind: FROM, ruleset: "" },
  };
  fs.mkdirSync(home, { recursive: true });
  const temporary = `${target}.part`;
  const entries = { "kraken-pack.json": strToU8(JSON.stringify(manifest, null, 1)), "records.json": strToU8(JSON.stringify(out)) };
  for (const [file, bytes] of Object.entries(pictures)) entries[file] = [bytes, { level: 0 }];
  fs.writeFileSync(temporary, zipSync(entries, { level: 6 }));
  fs.renameSync(temporary, target);
  return {
    file: target,
    book: bookId,
    name: packName,
    ruleset: game,
    records: out.length,
    pages: bookPagesCount,
    maps: placed.filter(({ record }) => record.type === "image").length,
    pictures: Object.keys(pictures).length,
    contents: manifest.contents,
  };
}

module.exports = { exportPack, EXPORTABLE, BOOK_TYPE };
