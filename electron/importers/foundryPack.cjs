"use strict";
// Foundry VTT's compendium packs as whole documents: a pack (a LevelDB folder, read by leveldb.cjs) keeps each
// document under "!<collection>!<id>", and each embedded one under "!<collection>.<sub>!<parentId>.<id>" (its
// parent lists the ids). The documents come back whole, their embedded collections filled in.
const { readDatabase } = require("./leveldb.cjs");

function readPack(folder) {
  const db = readDatabase(folder);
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
      if (!found.every(Boolean)) continue;
      doc[field] = found.map((child) => fill(child, sub, [...idPath, child._id]));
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

module.exports = { readPack };
