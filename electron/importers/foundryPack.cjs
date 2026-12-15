"use strict";
// Foundry VTT's compendium packs as whole documents: a pack (a LevelDB folder, read by leveldb.cjs) keeps each
// document under "!<collection>!<id>", and each embedded one under "!<collection>.<sub>!<parentId>.<id>" (its
// parent lists the ids). The documents come back whole, their embedded collections filled in.
// Foundry v10 and older keep a pack as one NeDB file (packs/<name>.db): a JSON document a line, the last line of an
// id winning and a {"$$deleted": true} line removing it; its documents are whole already, and their collection is
// the pack's type in module.json (type, or entity before v10).
const fs = require("node:fs");
const { readDatabase } = require("./leveldb.cjs");

// A pack's document type (module.json packs[].type, or the older entity) as its collection name.
const COLLECTION = { Actor: "actors", Item: "items", JournalEntry: "journal", RollTable: "tables", Scene: "scenes", Adventure: "adventures", Playlist: "playlists", Macro: "macros", Cards: "cards" };

function readNedb(file, type) {
  const collection = COLLECTION[type] ?? String(type ?? "").toLowerCase();
  const byId = new Map();
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let doc;
    try {
      doc = JSON.parse(line);
    } catch {
      continue;
    }
    if (!doc || typeof doc !== "object" || !doc._id) continue;
    if (doc.$$deleted) byId.delete(doc._id);
    else byId.set(doc._id, doc);
  }
  return [...byId.values()].map((doc) => ({ collection, doc }));
}

// source: a LevelDB folder, or a NeDB .db file (type: its pack's document type).
function readPack(source, type = "") {
  if (fs.statSync(source).isFile()) return readNedb(source, type);
  const db = readDatabase(source);
  const byKey = new Map();
  for (const [key, value] of db) {
    try {
      byKey.set(key, JSON.parse(value.toString("utf8")));
    } catch {
      /* not a document */
    }
  }
  // Fill each document's embedded collections, deepest first is not needed: a lookup by key per id.
  const fill = (doc, collectionPath, idPath) => {
    for (const [field, value] of Object.entries(doc)) {
      if (!Array.isArray(value) || !value.length || !value.every((v) => typeof v === "string")) continue;
      const sub = `${collectionPath}.${field}`;
      const found = value.map((id) => byKey.get(`!${sub}!${[...idPath, id].join(".")}`));
      const present = found.filter(Boolean);
      if (!present.length) continue;
      doc[field] = present.map((child) => fill(child, sub, [...idPath, child._id]));
    }
    return doc;
  };
  const out = [];
  for (const [key, doc] of byKey) {
    const match = /^!([^.!]+)!([^.]+)$/.exec(key);
    if (match) out.push({ collection: match[1], doc: fill(doc, match[1], [match[2]]) });
  }
  return out;
}

// A module's packs as module.json lists them, each read (LevelDB folder or NeDB file), or why it was not:
// [{ name, label, type, path, docs: [{ collection, doc }] } | { ..., skipped: "why" }]. The gate
// (scripts/foundry-conversion.mjs) and the importer read a module the same way.
const READ_TYPES = new Set(["Adventure", "Scene", "JournalEntry", "Actor", "Item", "RollTable", "Playlist"]);
function modulePacks(folder, manifest) {
  const path = require("node:path");
  const out = [];
  for (const pack of manifest.packs ?? []) {
    const type = pack.type ?? pack.entity ?? "";
    const row = { name: pack.name ?? "", label: pack.label ?? pack.name ?? "", type, path: pack.path ?? "" };
    if (!READ_TYPES.has(type)) {
      out.push({ ...row, skipped: `${type || "an unknown kind"} packs are not read (macros, cards and module scripts have no place in a pack)` });
      continue;
    }
    // The manifest's path, else Foundry's own default: the LevelDB folder packs/<name>, or the older packs/<name>.db.
    const resolvedFolder = path.resolve(folder) + path.sep;
    const inside = (candidate) => Boolean(candidate) && path.resolve(candidate).startsWith(resolvedFolder);
    const given = pack.path ? path.resolve(folder, String(pack.path)) : "";
    const safeName = String(pack.name ?? "").replace(/[\\/]/g, "");
    // Foundry v11+ moves a "packs/x.db" pack into the LevelDB folder "packs/x" (the manifest may still say .db, the
    // old file left beside it): the folder first, as Foundry reads it.
    const candidates = [given.replace(/\.db$/i, ""), given, safeName ? path.resolve(folder, "packs", safeName) : "", safeName ? path.resolve(folder, "packs", `${safeName}.db`) : ""].filter(inside);
    const found = candidates.find((at) => fs.existsSync(at) && (fs.statSync(at).isDirectory() ? fs.existsSync(path.join(at, "CURRENT")) || fs.readdirSync(at).some((f) => /\.(log|ldb|sst)$/i.test(f)) : /\.db$/i.test(at)));
    if (!found) {
      out.push({ ...row, skipped: `its file is not in the module (module.json says "${pack.path ?? `packs/${pack.name}`}")` });
      continue;
    }
    try {
      out.push({ ...row, format: fs.statSync(found).isDirectory() ? "leveldb" : "nedb", docs: readPack(found, type) });
    } catch (error) {
      out.push({ ...row, skipped: `it could not be read: ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  return out;
}

module.exports = { readPack, modulePacks, COLLECTION };
