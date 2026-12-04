// Repair packs made from Foundry VTT modules with the importer as it is now (electron/importers/foundryModule.cjs),
// keeping what was added to them since. Making a Foundry pack again (Modules > Packs > Make again, kraken_packs
// foundry-make) writes it new; this keeps:
//   - the pictures and tokens given to its records (a record's picture, token, token3d when the pack's differs);
//   - prices set on its items (cost, bookcost);
//   - any field a record has that the importer does not make, and every record the module does not have (maps
//     added with pack-maps.mjs, the GM's own records);
//   - every file in the pack; files of the module the new records need are added.
// Everything else comes from the module as the importer reads it now, so its fixes arrive (a character that was an
// NPC is a character, a spell that was an item a spell). A record is found by its Foundry id; it keeps its record id
// (campaigns link to it) unless its kind changed. The old pack is kept in <its folder>/.repair-backup. Run
// npm run foundry-conversion on it after.
//   node scripts/repair-foundry-packs.mjs <module folder, .zip or id> <pack.kpack> [more pairs...] [--dry]
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { zipWriter } from "../shared/zipWriter.mjs";

const require = createRequire(import.meta.url);
const { readEntries, contentsOf } = require("../electron/packs.cjs");
const { readFoundryModule } = require("../electron/importers/foundryModule.cjs");
const { foundryModulePath } = require("../electron/foundryData.cjs");

const args = process.argv.slice(2).filter((arg) => arg !== "--dry");
const dry = process.argv.includes("--dry");
if (args.length < 2 || args.length % 2) {
  console.error("Usage: node scripts/repair-foundry-packs.mjs <module folder, .zip or id> <pack.kpack> [more pairs...] [--dry]");
  process.exit(2);
}
const MEDIA = /\.(png|webp|jpe?g|gif|webm|mp4|ogg|mp3|wav|m4a)$/i;
// The GM's additions a pack's record keeps over the module's.
const KEEP_FIELDS = ["picture", "token", "token3d", "cost", "bookcost"];
const bare = (fgPath) => String(fgPath ?? "").split("@")[0];
// A record's Foundry id (its path less its kind: npc.abc -> abc, encounter.j1-p2 -> j1-p2).
const foundryId = (record) => bare(record.data?.fgPath).split(".").slice(1).join(".");
const given = (value) => value !== undefined && value !== null && value !== "";

const report = [];
for (let i = 0; i < args.length; i += 2) {
  const pack = args[i + 1];
  const fresh = readFoundryModule(foundryModulePath(args[i]));
  try {
    const names = [];
    readEntries(pack, (name) => (names.push(name), false));
    const head = readEntries(pack, ["kraken-pack.json", "records.json"]);
    const manifest = JSON.parse(Buffer.from(head["kraken-pack.json"]).toString("utf8"));
    const oldRecords = JSON.parse(Buffer.from(head["records.json"]).toString("utf8"));
    const byId = new Map(oldRecords.filter((record) => foundryId(record)).map((record) => [foundryId(record), record]));
    const counts = { updated: 0, added: 0, kindChanged: 0, keptFields: 0, keptRecords: 0 };
    const used = new Set();
    const out = [];
    for (const record of fresh.records) {
      const old = byId.get(foundryId(record));
      if (!old) {
        counts.added += 1;
        out.push(record);
        continue;
      }
      used.add(old);
      const data = { ...record.data };
      // A record of another kind now (an NPC become a character) keeps only the GM's pictures and prices.
      const sameKind = old.type === record.type;
      for (const [key, value] of Object.entries(old.data ?? {})) {
        if (KEEP_FIELDS.includes(key) ? given(value) && value !== data[key] : sameKind && !(key in data)) {
          data[key] = value;
          counts.keptFields += 1;
        }
      }
      if (!sameKind) counts.kindChanged += 1;
      if (JSON.stringify(data) !== JSON.stringify(old.data) || !sameKind) counts.updated += 1;
      out.push({ ...record, id: sameKind ? old.id : record.id, visibility: old.visibility ?? record.visibility, data });
    }
    // The pack's own records the module does not have: kept.
    for (const old of oldRecords) {
      if (used.has(old)) continue;
      counts.keptRecords += 1;
      out.push(old);
    }
    // The module's media the pack lacks (pictures the new records name).
    const have = new Set(names);
    const moduleFiles = readdirSync(fresh.folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(fresh.folder, path.join(entry.parentPath ?? entry.path, entry.name)).replaceAll("\\", "/"))
      .filter((name) => MEDIA.test(name) && !have.has(name));
    report.push({ pack: path.basename(pack), records: `${oldRecords.length} -> ${out.length}`, ...counts, pictures: moduleFiles.length, skipped: fresh.report.skipped.length });
    if (dry) continue;
    const backups = path.join(path.dirname(pack), ".repair-backup");
    mkdirSync(backups, { recursive: true });
    const backup = path.join(backups, path.basename(pack));
    if (!existsSync(backup)) copyFileSync(pack, backup);
    const nextManifest = {
      ...manifest,
      records: out.length,
      contents: contentsOf(out),
      hasStory: out.some((record) => record.type === "encounter"),
      pictures: [...new Set([...(manifest.pictures ?? []), ...moduleFiles, ...Object.keys(fresh.generated ?? {})])],
      ...(manifest.from ? { from: { ...manifest.from, report: fresh.report } } : {}),
      repaired: new Date().toISOString(),
    };
    const target = `${pack}.repair`;
    const writer = zipWriter(target);
    writer.add("kraken-pack.json", Buffer.from(JSON.stringify(nextManifest)));
    writer.add("records.json", Buffer.from(JSON.stringify(out)));
    const rest = names.filter((name) => name !== "kraken-pack.json" && name !== "records.json");
    for (let at = 0; at < rest.length; at += 50) {
      const batch = readEntries(pack, rest.slice(at, at + 50));
      for (const name of rest.slice(at, at + 50)) if (batch[name]) writer.add(name, Buffer.from(batch[name]));
    }
    for (const name of moduleFiles) writer.add(name, path.join(fresh.folder, name));
    // Files the importer made (a tile-only scene's plain background), the fresh ones.
    for (const [name, bytes] of Object.entries(fresh.generated ?? {})) if (!rest.includes(name)) writer.add(name, Buffer.from(bytes));
    writer.end();
    renameSync(target, pack);
    report[report.length - 1].mb = Math.round(statSync(pack).size / 1e5) / 10;
  } finally {
    fresh.done();
  }
}
console.log(JSON.stringify(report, null, 1));
