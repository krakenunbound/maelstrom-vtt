// Read-aloud boxes in packs made from a PDF before the guide said `<frame>`: the earlier guide (docs/kpack-format.md
// and docs/becmi-packs.md until 1.0.1) told converters to put boxed read-aloud text in a `blue` page frame ("or
// `grey`"). A page frame is decoration and gets no Read aloud button, so those boxes are written again in the
// read-aloud form: the block's text inside `<frame>`, its page frame dropped (skills/pdf-to-kpack section 6.2).
// Only what that guide marked is touched:
//   - only packs whose manifest says they were made from a PDF (from.kind "pdf"); never a Fantasy Grounds, Foundry
//     or exported pack, whose blue and grey frames are the book's own decoration;
//   - a `blue` block always (the guide's read-aloud frame); a `grey` block only in an adventure with no `blue` block
//     (the guide's alternative; a rules book's grey boxes are its notes, and a pack using both kept grey for those);
//   - never a sidebar or any other frame, and never a block that already holds a `<frame>`.
// The old pack is kept in <its folder>/.repair-backup.
//   node scripts/repair-read-aloud.mjs <pack.kpack | folder> [more...] [--dry]
//   npm run repair-read-aloud -- "<pack.kpack>" --dry
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { zipWriter } from "../shared/zipWriter.mjs";

const require = createRequire(import.meta.url);
const { readEntries } = require("../electron/packs.cjs");

const dry = process.argv.includes("--dry");
const given = process.argv.slice(2).filter((arg) => arg !== "--dry");
if (!given.length) {
  console.log('Usage: node scripts/repair-read-aloud.mjs <pack.kpack | folder> [more...] [--dry]');
  process.exit(2);
}
const walk = (at) => (statSync(at).isDirectory() ? readdirSync(at, { withFileTypes: true }).flatMap((entry) => (entry.name.startsWith(".") ? [] : entry.isDirectory() ? walk(path.join(at, entry.name)) : /\.kpack$/i.test(entry.name) ? [path.join(at, entry.name)] : [])) : [at]);
const blocksOf = (record) => Object.values(record?.data?.blocks && typeof record.data.blocks === "object" ? record.data.blocks : {}).filter((block) => block && typeof block === "object");
const holdsFrame = (text) => /<frame\b/i.test(String(text ?? ""));

const report = [];
for (const pack of given.flatMap(walk)) {
  const head = readEntries(pack, ["kraken-pack.json", "records.json"]);
  if (!head["kraken-pack.json"] || !head["records.json"]) {
    report.push({ pack: path.basename(pack), skipped: "not a pack with records" });
    continue;
  }
  const manifest = JSON.parse(Buffer.from(head["kraken-pack.json"]).toString("utf8"));
  if (manifest.from?.kind !== "pdf") continue;
  const records = JSON.parse(Buffer.from(head["records.json"]).toString("utf8"));
  const all = records.flatMap(blocksOf);
  const frames = new Set(["blue"]);
  if (manifest.kind === "adventure" && !all.some((block) => block.frame === "blue")) frames.add("grey");
  const changed = {};
  for (const block of all) {
    if (!frames.has(block.frame) || typeof block.text !== "string" || !block.text.trim() || holdsFrame(block.text)) continue;
    changed[block.frame] = (changed[block.frame] ?? 0) + 1;
    block.text = `<frame>${block.text.trim()}</frame>`;
    delete block.frame;
  }
  const count = Object.values(changed).reduce((sum, n) => sum + n, 0);
  if (!count) continue;
  report.push({ pack: path.basename(pack), readAloud: changed });
  if (dry) continue;
  const backups = path.join(path.dirname(pack), ".repair-backup");
  mkdirSync(backups, { recursive: true });
  const backup = path.join(backups, path.basename(pack));
  if (!existsSync(backup)) copyFileSync(pack, backup);
  const names = [];
  readEntries(pack, (name) => (names.push(name), false));
  const target = `${pack}.repair`;
  const writer = zipWriter(target);
  writer.add("kraken-pack.json", Buffer.from(JSON.stringify({ ...manifest, repaired: new Date().toISOString() })));
  writer.add("records.json", Buffer.from(JSON.stringify(records)));
  const rest = names.filter((name) => name !== "kraken-pack.json" && name !== "records.json");
  for (let at = 0; at < rest.length; at += 50) {
    const batch = readEntries(pack, rest.slice(at, at + 50));
    for (const name of rest.slice(at, at + 50)) if (batch[name]) writer.add(name, Buffer.from(batch[name]));
  }
  writer.end();
  renameSync(target, pack);
}
console.log(JSON.stringify({ dry, packs: report }, null, 1));
