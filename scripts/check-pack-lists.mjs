// A converted pack is usable, not only counted: every record its lists show (FG's sidebar lists: story, images and
// maps, NPCs, encounters, parcels, tables) opens from the list (found by its path, with its fields), a parcel holds its
// items or coins, a table's rows roll on a die (its own, or the one its rows make), and a table that rolls on another
// (FG's "[Other table]") finds it among the pack's or an active book's. Run it on any pack, from any conversion.
//   node scripts/check-pack-lists.mjs <pack.kpack | book folder> [more...]   (no argument: Ghosts of Saltmarsh)
import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const library = require("../electron/library.cjs");
const { tableFormula } = await import("../shared/tables/roll.mjs");
const { readModule } = require("../electron/importers/fgModule.cjs");
const { readManifest } = require("../electron/packs.cjs");

// The tables of a pack and of the packs beside it, by name and by FG path; which book holds the one wanted.
const shelves = new Map();
// A table's path without its book, "reference." too (an older copy of a book linked "tables.x"; Maelstrom finds it).
const bare = (value) => String(value ?? "").replace(/@.*$/, "").replace(/^reference\./, "");
function tablesOf(file) {
  if (!shelves.has(file)) {
    const records = readModule(file).records.filter((record) => record.data?.tablerows);
    // The book its records name (FG's module name, "@DD Dungeon Masters Guide"), which a link names it by.
    const book = String(records[0]?.data?.fgPath ?? "").split("@").slice(1).join("@");
    shelves.set(file, { book, names: new Set(records.map((record) => record.name.toLowerCase())), paths: new Set(records.map((record) => bare(record.data.fgPath))) });
  }
  return shelves.get(file);
}
// Every record path of a pack (all types), and the book it names: what a link anywhere in a book may open.
const books = new Map();
function pathsOf(file) {
  if (!books.has(file)) {
    const records = readModule(file).records;
    const book = String(records.find((record) => record.data?.fgPath)?.data?.fgPath ?? "").split("@").slice(1).join("@");
    books.set(file, { book, paths: new Set(records.map((record) => String(record.data?.fgPath ?? "").replace(/@.*$/, ""))) });
  }
  return books.get(file);
}
// Does a link open something: a record of this book (no book named, "@*", or this book's name) or of the book it
// names among those beside it. A link to a part of a record ("npc.goblin.inventorylist.id-00001") opens its record.
// FG's relative links ("....inventorylist.id-00002", "..") and empty ones open their own record.
// Not records: web links, a Syrinscape sound ("ss|3005|mood||Peaceful Village"), FG's own window views
// (class_spell_view.bard: a class's spell list as FG draws it).
const NOT_RECORDS = /^(url|urlembed|imagewindow_url|filelink)$|_view$|^sound/;
function linkOpens(file, link, siblings) {
  const recordname = String(link.recordname ?? "").trim();
  if (!recordname || recordname.startsWith(".") || recordname.includes("|") || NOT_RECORDS.test(String(link.class ?? "")) || /^[a-z_]+_view\./.test(recordname)) return true;
  const [where, ...rest] = recordname.split("@");
  const named = rest.join("@").trim();
  const opens = (pack) => {
    const { paths } = pathsOf(pack);
    const parts = where.split(".");
    // "tables.x" and "reference.tables.x" are the same record (an older copy of a book), as books.cjs findRecord reads them
    for (let end = parts.length; end >= 2; end -= 1) {
      const at = parts.slice(0, end).join(".");
      if (paths.has(at) || paths.has(at.replace(/^reference\./, "")) || paths.has(`reference.${at}`)) return true;
    }
    return false;
  };
  if (!named || named === pathsOf(file).book) return opens(file);
  // "@*" (FG: any book open): this one, then the game's other books here, as Maelstrom finds it (books.cjs).
  if (named === "*") return opens(file) || siblings.some((pack) => pack !== file && opens(pack)) ? true : "needs another book of this game";
  const other = siblings.find((pack) => pathsOf(pack).book === named);
  return other ? opens(other) || "elsewhere" : `needs ${named}`;
}

// Every link a record holds: a field that is one ({ class, recordname }), and each <link> in its formatted text.
function linksIn(value, out = []) {
  if (typeof value === "string") {
    for (const match of value.matchAll(/<link\b[^>]*>/g)) {
      const attribute = (name) => new RegExp(`${name}="([^"]*)"`).exec(match[0])?.[1] ?? "";
      out.push({ class: attribute("class"), recordname: attribute("recordname").replace(/&amp;/g, "&") });
    }
  } else if (Array.isArray(value)) value.forEach((item) => linksIn(item, out));
  else if (value && typeof value === "object") {
    if (typeof value.recordname === "string" && "class" in value) out.push({ class: value.class, recordname: value.recordname });
    else for (const item of Object.values(value)) linksIn(item, out);
  }
  return out;
}

// A link with no book ("tables.id-03639") is its own book's; one naming a book ("...@DD Dungeon Masters Guide") is only
// that book's (books number their tables alike). A bracketed name may be any book's, as FG finds it by name.
function tableHome(file, want) {
  const named = want.path ? want.path.split("@").slice(1).join("@").trim() : "";
  const has = (pack) => (want.name ? tablesOf(pack).names.has(want.name.toLowerCase()) : tablesOf(pack).paths.has(bare(want.path)) && (!named || named === "*" || tablesOf(pack).book === named));
  if (has(file)) return path.basename(file).replace(/\.kpack$/i, "");
  if (want.path && !named) return null;
  const folder = path.dirname(file);
  for (const other of readdirSync(folder).filter((entry) => entry.toLowerCase().endsWith(".kpack")).map((entry) => path.join(folder, entry))) {
    if (other !== file && has(other)) return path.basename(other).replace(/\.kpack$/i, "");
  }
  return null;
}

const home = process.env.KRAKEN_PACKS ?? path.join(process.env.USERPROFILE ?? process.env.HOME ?? "", "Documents", "Kraken VTT", "Packs");
const given = process.argv.slice(2);
const packs = given.length ? given : [path.join(home, "D&D 5E", "DD Ghosts of Saltmarsh.kpack")];
let failed = 0;
for (const file of packs) {
  if (!existsSync(file)) {
    console.log(`skip ${file}: not on this computer`);
    continue;
  }
  library.useShelf(() => file);
  const name = path.basename(file).replace(/\.kpack$/i, "");
  const problems = [];
  const counts = {};
  // A PDF conversion wrote every page, link and table itself: what is missing is its mistake. A pack made from an FG
  // module holds what the module holds (check-fg-conversion proves it), so a gap the module itself has (a link to a
  // record it never wrote, a story entry with no text, a table that rolls on one no book has) is the module's own: FG
  // shows the same. Those are said (source), not failed.
  const fromPdf = /pdf/i.test(JSON.stringify(readManifest(file).from ?? {}));
  const source = [];
  const gap = (line) => (fromPdf ? problems : source).push(line);
  for (const kind of ["story", "image", "npc", "battle", "parcel", "table"]) {
    let rows = [];
    try {
      rows = library.list(name, kind);
    } catch (error) {
      problems.push(`${kind}: the list does not read (${error.message})`);
      continue;
    }
    counts[kind] = rows.length;
    for (const row of rows) {
      let record;
      try {
        record = library.find(name, row.path);
      } catch (error) {
        problems.push(`${kind} "${row.name}": does not open (${error.message})`);
        continue;
      }
      const data = record.data ?? {};
      if (!record.name) problems.push(`${kind} ${row.path}: no name`);
      if (kind === "parcel" && !Object.keys(data.itemlist ?? {}).length && !Object.keys(data.coinlist ?? {}).length) problems.push(`parcel "${row.name}": holds nothing`);
      if (kind === "table") {
        const rowsIn = Object.values(data.tablerows ?? {});
        if (!rowsIn.length) problems.push(`table "${row.name}": no rows`);
        else if (!tableFormula(data)) problems.push(`table "${row.name}": no die to roll`);
      }
      if (kind === "story" && typeof data.text !== "string" && !data.blocks && !data.subchapter) gap(`story "${row.name}": no text`);
    }
  }
  // A table that rolls on another ("[Treasure Hoard: Challenge 0-4]", or a link): found in this pack or, as FG's "Requires
  // DMG module open" says, in another book on this computer, which the campaign must have active.
  const needs = new Map();
  for (const table of readModule(file).records.filter((record) => record.data?.tablerows)) {
    for (const row of Object.values(table.data.tablerows)) {
      for (const result of Object.values(row?.results ?? {})) {
        const wanted = [...String(result?.result ?? "").matchAll(/\[([^\]]+)\]/g)].map((match) => ({ name: match[1].trim() })).filter(({ name }) => !/^[\s\d+\-*/()dD%,]+x?$/.test(name));
        // FG's empty link ("......", a row left linking nothing) is no roll.
        if (/^tables?$/.test(String(result?.resultlink?.class ?? "")) && !/^\.*$/.test(String(result.resultlink.recordname ?? ""))) wanted.push({ path: String(result.resultlink.recordname) });
        for (const want of wanted) {
          const book = tableHome(file, want);
          // A bracketed word that names no table ("[True]", "[sword]") is the row's text, as FG leaves it; a link
          // to a table no book here has is a roll that cannot happen (the book it names is not on this computer).
          if (book === null && want.path) gap(`table "${table.name}": rolls on ${want.path}, which no book here has${want.path.includes("@") ? ` (needs ${want.path.split("@").slice(1).join("@")})` : ""}`);
          else if (book !== null && book !== name) needs.set(book, (needs.get(book) ?? 0) + 1);
        }
      }
    }
  }
  if (needs.size) counts.needs = Object.fromEntries(needs);
  // Every link in every record opens something (a story's text, an encounter's creatures, a parcel's items, a map's
  // pins): one that opens nothing is the "I click it and nothing happens" the GM finds at the table.
  const siblings = readdirSync(path.dirname(file)).filter((entry) => entry.toLowerCase().endsWith(".kpack")).map((entry) => path.join(path.dirname(file), entry));
  const dead = new Map();
  const missingBooks = new Map();
  for (const record of readModule(file).records) {
    for (const link of linksIn(record.data)) {
      const opens = linkOpens(file, link, siblings);
      if (opens === true || opens === "elsewhere") continue;
      if (typeof opens === "string") missingBooks.set(opens, [...(missingBooks.get(opens) ?? []), link.recordname]);
      else if (!dead.has(record.name)) dead.set(record.name, link.recordname);
    }
  }
  for (const [recordName, recordname] of dead) gap(`"${recordName}": a link opens nothing (${recordname})`);
  if (source.length) counts.source = `${source.length} gaps the module has itself (first: ${source.slice(0, 2).join("; ")})`;
  // links to a book not on this computer: how many, and the first few (they open once that book is here and active)
  if (missingBooks.size) counts.linksNeed = Object.fromEntries([...missingBooks].map(([book, links]) => [book.replace(/^needs /, ""), `${links.length}: ${[...new Set(links)].slice(0, 4).join(", ")}`]));
  if (problems.length) failed += 1;
  console.log(`${problems.length ? "FAIL" : "ok"} ${name}: ${JSON.stringify(counts)}${problems.length ? `\n  ${problems.slice(0, 12).join("\n  ")}${problems.length > 12 ? `\n  ...and ${problems.length - 12} more` : ""}` : ""}`);
}
process.exit(failed ? 1 : 0);
