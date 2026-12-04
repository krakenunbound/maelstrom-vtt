// Repair packs made from Fantasy Grounds modules with the converter as it is now, keeping what was added to them since
// (creature and item art, purchased maps, shop prices, extra records). For each pack whose module is on this computer:
//   - each record is read again from the module; the pack's own value is kept unless it is damaged (a character lost
//     to the wrong encoding; FG's written line break left as the two characters; a CDATA wrapper left in text; a
//     decimal comma read as 0; repeated elements kept as one, a map's pins; formatted text taken apart into fields)
//     or missing (a field the converter used to drop), where the module's is taken;
//   - records the converter used to miss (a section it did not read: 3.5E weapons, armour, magic items) are added; a
//     section kept as one lump, or a record kept as fragments, is replaced by its records;
//   - the records keep their ids (campaigns link to them), every picture in the pack is kept, and pictures the new
//     records need from the module are added.
// The old pack is kept in <its folder>/.repair-backup. Run check-fg-conversion on it after.
//   node scripts/repair-packs.mjs <module.mod> <pack.kpack> [more pairs...] [--dry]
import { copyFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { zipWriter } from "../shared/zipWriter.mjs";

const require = createRequire(import.meta.url);
const { readEntries, contentsOf } = require("../electron/packs.cjs");
const { readModule } = require("../electron/importers/fgModule.cjs");

const args = process.argv.slice(2).filter((arg) => arg !== "--dry");
const dry = process.argv.includes("--dry");
const KEEP = /\.(png|webp|jpe?g|gif|webm|mp4|ogg|mp3|wav|m4a)$/i;
const bare = (fgPath) => String(fgPath ?? "").split("@")[0];
const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);

// A pack's value that was damaged on the way in, which the module's replaces.
function damaged(old, fresh) {
  // a character lost to the wrong encoding, FG's written line break, a CDATA wrapper left in the text
  if (typeof old === "string" && typeof fresh === "string") return [/�/, /\\n/, /<!\[CDATA\[|\]\]>/].some((mark) => mark.test(old) && !mark.test(fresh));
  // a number the old converter read as 0 (a decimal comma: "0,5")
  if (old === 0 && typeof fresh === "number" && fresh !== 0) return true;
  // repeated elements the old converter kept only the last of (a map's pins: several <shortcut>): the module's list
  if (Array.isArray(fresh) && !Array.isArray(old)) return true;
  // formatted text the old converter took apart into fields ({ p, list: { li } }): the module's text, whole
  return isObject(old) && typeof fresh === "string" && /<[a-z]/i.test(fresh);
}
const changes = { kept: 0, repaired: 0, added: 0 };
function merge(old, fresh) {
  if (old === undefined) {
    changes.added += 1;
    return fresh;
  }
  if (damaged(old, fresh)) {
    changes.repaired += 1;
    return fresh;
  }
  if (isObject(old) && isObject(fresh)) {
    const out = { ...old };
    for (const [key, value] of Object.entries(fresh)) out[key] = merge(old[key], value);
    return out;
  }
  changes.kept += 1;
  return old;
}

const report = [];
for (let i = 0; i + 1 < args.length; i += 2) {
  const [mod, pack] = [args[i], args[i + 1]];
  const names = [];
  readEntries(pack, (name) => (names.push(name), false));
  const head = readEntries(pack, ["kraken-pack.json", "records.json"]);
  const manifest = JSON.parse(Buffer.from(head["kraken-pack.json"]).toString("utf8"));
  const oldRecords = JSON.parse(Buffer.from(head["records.json"]).toString("utf8"));
  const fresh = readModule(mod).records;
  const book = manifest.name;
  const byPath = new Map(oldRecords.map((record) => [bare(record.data?.fgPath), record]));
  const freshPaths = new Set(fresh.map((record) => bare(record.data?.fgPath)));
  for (const key of Object.keys(changes)) changes[key] = 0;
  const out = [];
  const usedOld = new Set();
  let addedRecords = 0;
  for (const record of fresh) {
    const old = byPath.get(bare(record.data?.fgPath));
    if (old) {
      usedOld.add(old);
      out.push({ ...old, name: damaged(old.name, record.name) ? record.name : old.name, data: merge(old.data, record.data) });
    } else {
      addedRecords += 1;
      out.push({ id: record.id, type: record.type, name: record.name, visibility: record.visibility, source: record.source ?? book, data: record.data });
    }
  }
  // The pack's own records the module does not have (added maps, art): kept, unless the module now reads them as
  // records of their own (a section kept as one lump, "reference.weapon"; a record kept as fragments, "license.text").
  let dropped = 0;
  for (const old of oldRecords) {
    if (usedOld.has(old)) continue;
    // A list's own flag the converter once read as a record (<pregencharsheet><public />: a "public" record).
    if (old.data?.value === true && Object.keys(old.data).every((key) => ["value", "fgPath", "fgCategory"].includes(key))) {
      dropped += 1;
      continue;
    }
    const at = bare(old.data?.fgPath);
    const lump = [...freshPaths].some((fresh) => fresh.startsWith(`${at}.`));
    const fragment = [...freshPaths].some((fresh) => at.startsWith(`${fresh}.`));
    if (at && (lump || fragment)) {
      dropped += 1;
      continue;
    }
    out.push(old);
  }
  // Pictures the module has that the pack lacks (a section's pictures it did not read before).
  const have = new Set(names);
  const modNames = [];
  readEntries(mod, (name) => (modNames.push(name), false));
  const extra = modNames.filter((name) => KEEP.test(name) && !have.has(name));
  report.push({ pack: path.basename(pack), records: `${oldRecords.length} -> ${out.length}`, added: addedRecords, dropped, fields: { ...changes }, pictures: extra.length });
  if (dry) continue;
  const backups = path.join(path.dirname(pack), ".repair-backup");
  mkdirSync(backups, { recursive: true });
  const backup = path.join(backups, path.basename(pack));
  if (!existsSync(backup)) copyFileSync(pack, backup);
  const pictures = [...new Set([...(manifest.pictures ?? []), ...extra])];
  const nextManifest = { ...manifest, records: out.length, ...(manifest.contents ? { contents: contentsOf(out) } : {}), pictures, repaired: new Date().toISOString() };
  const target = `${pack}.repair`;
  const writer = zipWriter(target);
  writer.add("kraken-pack.json", Buffer.from(JSON.stringify(nextManifest)));
  writer.add("records.json", Buffer.from(JSON.stringify(out)));
  const rest = names.filter((name) => name !== "kraken-pack.json" && name !== "records.json");
  for (let at = 0; at < rest.length; at += 50) {
    const batch = readEntries(pack, rest.slice(at, at + 50));
    for (const name of rest.slice(at, at + 50)) if (batch[name]) writer.add(name, Buffer.from(batch[name]));
  }
  for (let at = 0; at < extra.length; at += 50) {
    const batch = readEntries(mod, extra.slice(at, at + 50));
    for (const name of extra.slice(at, at + 50)) if (batch[name]) writer.add(name, Buffer.from(batch[name]));
  }
  writer.end();
  renameSync(target, pack);
  report[report.length - 1].mb = Math.round(statSync(pack).size / 1e5) / 10;
}
console.log(JSON.stringify(report, null, 1));
