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
      if (kind === "story" && typeof data.text !== "string" && !data.blocks && !data.subchapter) problems.push(`story "${row.name}": no text`);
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
          if (book === null && want.path) problems.push(`table "${table.name}": rolls on ${want.path}, which no book here has${want.path.includes("@") ? ` (needs ${want.path.split("@").slice(1).join("@")})` : ""}`);
          else if (book !== null && book !== name) needs.set(book, (needs.get(book) ?? 0) + 1);
        }
      }
    }
  }
  if (needs.size) counts.needs = Object.fromEntries(needs);
  if (problems.length) failed += 1;
  console.log(`${problems.length ? "FAIL" : "ok"} ${name}: ${JSON.stringify(counts)}${problems.length ? `\n  ${problems.slice(0, 12).join("\n  ")}${problems.length > 12 ? `\n  ...and ${problems.length - 12} more` : ""}` : ""}`);
}
process.exit(failed ? 1 : 0);
