// Builds a Maelstrom sound pack (electron/sounds.cjs reads it in place from Documents/Maelstrom VTT/Sound Packs) from a
// folder laid out as the app listens for: <kind>/<group>/<file>, kinds sfx, ambience, music, oneshots
// (sfx/Weapons/Sword/Hit/swing-1.mp3, ambience/Cave/drip.ogg). docs/sound-folders.md lists the folders.
//   node scripts/build-sound-packs.mjs <source folder> <out folder> [--name "My Weapons"] [--id my-weapons] [--blurb "..."] [--author "..."] [--official]
// The pack is <out>/Maelstrom-Sounds-<Name>.kpack: a stored zip with kraken-pack.json { kind: "sound-pack", ... }.
// The source folder's own CREDITS.txt (or CREDITS.md) and triggers.json (chat-trigger rules: a list of { name, on,
// match, result, sound }) go in at the pack's top. Anything else not a sound under one of the four kinds is left out
// (and listed). Maelstrom's own pack names (Music, Ambience, SFX, Chat Triggers, Placeholder) are refused unless
// --official says this is one of them.
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { zipWriter } from "../shared/zipWriter.mjs";
import { isOfficialSoundPack } from "../shared/sound/packs.mjs";

const require = createRequire(import.meta.url);
const KINDS = ["sfx", "ambience", "music", "oneshots"];
const AUDIO = /\.(mp3|ogg|oga|wav|m4a|webm|flac|opus)$/i;
const CREDITS = /^credits\.(txt|md)$/i;
const SWITCHES = new Set(["--official"]);
const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const [source, out] = args.filter((arg, i) => !arg.startsWith("--") && !(args[i - 1]?.startsWith("--") && !SWITCHES.has(args[i - 1])));
if (!source || !out) {
  console.error('node scripts/build-sound-packs.mjs <source folder> <out folder> [--name "My Weapons"] [--id my-weapons] [--blurb "..."] [--author "..."] [--official]');
  process.exit(2);
}
const name = flag("name") ?? path.basename(path.resolve(source));
const id = flag("id") ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const file = path.join(out, `Maelstrom-Sounds-${name.replace(/[^\w&' -]+/g, "").trim().replace(/\s+/g, "-")}.kpack`);
// A pack named like one of Maelstrom's own: the start screen would take it for that pack (installed, never downloaded).
if (isOfficialSoundPack(name, path.basename(file)) && !args.includes("--official")) {
  console.error(`"${name}" is the name of one of Maelstrom's own sound packs (${path.basename(file)}): choose another name.`);
  process.exit(1);
}

const found = [];
const skipped = [];
const extras = [];
const walk = (dir, rel) => {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    const id = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(full, id);
    else if (AUDIO.test(entry.name) && KINDS.includes(id.split("/")[0]) && id.split("/").length >= 2) found.push([id, full]);
    else if (!rel && CREDITS.test(entry.name) && !extras.some(([name]) => CREDITS.test(name))) extras.push([entry.name, full]);
    else if (!rel && entry.name === "triggers.json") extras.push([entry.name, full]);
    else skipped.push(id);
  }
};
walk(path.resolve(source), "");
if (!found.length) {
  console.error(`No sounds under ${source}: put them in sfx/, ambience/, music/ or oneshots/ folders.`);
  process.exit(1);
}
// The rules as the app reads them (a broken file stops the build rather than shipping silent triggers).
const rules = extras.find(([entry]) => entry === "triggers.json");
let triggers = 0;
if (rules) {
  let list;
  try {
    list = JSON.parse(readFileSync(rules[1], "utf8"));
  } catch (error) {
    console.error(`triggers.json is not JSON: ${error.message}`);
    process.exit(1);
  }
  const cleaned = require("../electron/soundTriggers.cjs").cleanTriggers(Array.isArray(list) ? list : list?.triggers);
  if (!cleaned) {
    console.error("triggers.json is a list of { name, on, match, result, sound }.");
    process.exit(1);
  }
  triggers = cleaned.filter((item) => item.on !== "door").length;
}
mkdirSync(out, { recursive: true });
const groups = new Map();
for (const [entry] of found) groups.set(entry.split("/").slice(0, -1).join("/"), (groups.get(entry.split("/").slice(0, -1).join("/")) ?? 0) + 1);
const zip = zipWriter(file);
const manifest = { format: "kraken-pack", kind: "sound-pack", id, name, title: name, blurb: flag("blurb") ?? "", author: flag("author") ?? "", made: new Date().toISOString(), sounds: found.length, groups: Object.fromEntries(groups) };
zip.add("kraken-pack.json", Buffer.from(JSON.stringify(manifest, null, 2)));
// The credits go in under their one name (CREDITS.txt or CREDITS.md), whatever case the source had.
for (const [entry, full] of extras) zip.add(CREDITS.test(entry) ? `CREDITS.${entry.split(".").pop().toLowerCase()}` : entry, full);
let bytes = 0;
for (const [entry, full] of found) {
  zip.add(entry, full);
  bytes += statSync(full).size;
}
const done = zip.end();
console.log(JSON.stringify({ pack: file, sounds: found.length, folders: groups.size, credits: extras.some(([entry]) => CREDITS.test(entry)) ? `CREDITS.${extras.find(([entry]) => CREDITS.test(entry))[0].split(".").pop().toLowerCase()}` : "", triggers, mb: Math.round((done.bytes / 1048576) * 10) / 10, skipped: skipped.slice(0, 20), skippedCount: skipped.length }));
