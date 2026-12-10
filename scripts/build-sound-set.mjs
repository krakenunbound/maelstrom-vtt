// Builds Maelstrom's four split sound packs (electron/sounds.cjs reads them in place from Documents/Maelstrom VTT/Sound Packs):
//   Maelstrom-Sounds-Music.kpack          music/*
//   Maelstrom-Sounds-Ambience.kpack       ambience/*
//   Maelstrom-Sounds-SFX.kpack            sfx/Effects/*, sfx/Doors/*, oneshots/*
//   Maelstrom-Sounds-Chat-Triggers.kpack  sfx/Weapons/*, sfx/Impacts/*, sfx/Spells/*, sfx/Body/*, sfx/Animals/*, sfx/Monsters/*
// Each is a stored zip (so long ambience and music tracks stream by byte range without unpacking).
//   node scripts/build-sound-set.mjs [out folder] [--source <folder>]
import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { zipWriter } from "../shared/zipWriter.mjs";

const AUDIO = /\.(mp3|ogg|oga|wav|m4a|webm|flac|opus)$/i;
const KINDS = new Set(["sfx", "ambience", "music", "oneshots"]);
const TRIGGER_GROUPS = new Set(["Weapons", "Impacts", "Spells", "Body", "Animals", "Monsters"]);

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const positional = args.filter((arg, i) => !arg.startsWith("--") && !args[i - 1]?.startsWith("--"));
const out = positional[0] ?? "release/sound-packs";
const source = path.resolve(flag("source") ?? "sound-packs/Placeholder");

const PACKS = [
  { id: "music", file: "Maelstrom-Sounds-Music.kpack", title: "Music", blurb: "Tavern, dance, exploration, battle and boss themes, bard songs and sea shanties, elven, dwarven, halfling and gnomish tunes, horror and sci-fi" },
  { id: "ambience", file: "Maelstrom-Sounds-Ambience.kpack", title: "Ambience", blurb: "Looping soundscapes for taverns, caves, dungeons, forests, cities, weather, seas and starships" },
  { id: "sfx", file: "Maelstrom-Sounds-SFX.kpack", title: "Sound Effects", blurb: "Doors, traps, treasure, horns, crowds, weather, sci-fi and NPC voices for the GM" },
  { id: "triggers", file: "Maelstrom-Sounds-Chat-Triggers.kpack", title: "Chat Triggers", blurb: "Automatic combat sounds for weapons, armour impacts, spells, wounds and creatures" },
];

function packFor(relPath) {
  const [kind, group] = relPath.split("/");
  if (kind === "music") return "music";
  if (kind === "ambience") return "ambience";
  if (kind === "sfx" && TRIGGER_GROUPS.has(group)) return "triggers";
  return "sfx";
}

const buckets = new Map(PACKS.map((pack) => [pack.id, []]));
const skipped = [];
const walk = (dir, rel) => {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    const id = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(full, id);
    else if (AUDIO.test(entry.name) && KINDS.has(id.split("/")[0]) && id.split("/").length >= 2) buckets.get(packFor(id)).push([id, full]);
    else skipped.push(id);
  }
};
walk(source, "");

mkdirSync(out, { recursive: true });
const made = new Date().toISOString();
const report = [];
for (const pack of PACKS) {
  const entries = buckets.get(pack.id);
  if (!entries.length) continue;
  const target = path.join(out, pack.file);
  const groups = new Map();
  for (const [entry] of entries) {
    const folder = entry.split("/").slice(0, -1).join("/");
    groups.set(folder, (groups.get(folder) ?? 0) + 1);
  }
  const zip = zipWriter(target);
  const manifest = {
    format: "kraken-pack",
    kind: "sound-pack",
    id: pack.id,
    name: `Maelstrom Sounds: ${pack.title}`,
    title: pack.title,
    blurb: pack.blurb,
    author: "The Kraken",
    made,
    sounds: entries.length,
    groups: Object.fromEntries(groups),
  };
  zip.add("kraken-pack.json", Buffer.from(JSON.stringify(manifest, null, 2)));
  for (const [entry, full] of entries) zip.add(entry, full);
  const done = zip.end();
  report.push({ id: pack.id, pack: pack.file, sounds: entries.length, folders: groups.size, mb: Math.max(1, Math.round(done.bytes / 1048576)), bytes: done.bytes });
}
console.log(JSON.stringify({ packs: report, skippedCount: skipped.length }, null, 2));
