// What a Foundry conversion lost: every document of a Foundry VTT module's compendium packs as Foundry keeps it (A),
// against the same record in its Maelstrom pack (B), field by field. A is read raw (foundryPack.cjs: the LevelDB
// folders and NeDB files, documents whole), not through the importer (foundryModule.cjs), so the importer's own
// losses show. The Foundry side of scripts/check-fg-conversion.py.
//
//   npm run foundry-conversion -- <module folder, .zip or id in Foundry's Data/modules> "<pack.kpack>" [--json out.json]
//
// Prints, per kind (journal pages, actors, items, tables, scenes): documents in A, records missing from B, and each
// field A has that B lost or changed (how many, with an example), most first: "ok" or "FAIL". "gap" lines are what
// Maelstrom has no place for (playlists, macro and card packs, links into other modules, pictures outside the
// module): the importer's report lists them, and they do not fail the gate. "source" lines are the module's own
// faults (a pack its manifest names that is not there). Exit 1 when anything is lost.
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { modulePacks } = require("../electron/importers/foundryPack.cjs");
const { moduleFolder } = require("../electron/importers/foundryModule.cjs");
const { readEntries } = require("../electron/packs.cjs");
const { foundryModulePath } = require("../electron/foundryData.cjs");

const args = process.argv.slice(2);
const jsonAt = args.indexOf("--json");
const outJson = jsonAt >= 0 ? args[jsonAt + 1] : null;
const [given, packFile] = args.filter((arg, index) => !arg.startsWith("--") && (jsonAt < 0 || index !== jsonAt + 1));
if (!given || !packFile) {
  console.error('Usage: npm run foundry-conversion -- <module folder, .zip or id> "<pack.kpack>" [--json out.json]');
  process.exit(2);
}

// The module: a folder or zip, else an id in Foundry's Data/modules (FOUNDRY_DATA, else the folder Maelstrom uses:
// the GM's setting, Foundry's own dataPath, Foundry's default).
let source;
try {
  source = foundryModulePath(given);
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
const { folder, done } = moduleFolder(source);
const manifest = JSON.parse(readFileSync(path.join(folder, "module.json"), "utf8"));
const moduleId = manifest.id ?? manifest.name ?? path.basename(folder);
const system = (manifest.relationships?.systems ?? [])[0]?.id ?? (manifest.packs ?? []).find((pack) => pack.system)?.system ?? "";
const dnd5e = !system || system === "dnd5e";

// ---- A: the module as Foundry keeps it --------------------------------------------------------------------------
const lost = new Map(); // kind -> field -> [paths]
const changed = new Map(); // kind -> field -> [[path, a, b]]
const missing = new Map(); // kind -> [paths]
const total = new Map();
const gaps = [];
const sources = [];
const note = (map, kind, field, value) => {
  if (!map.has(kind)) map.set(kind, new Map());
  const fields = map.get(kind);
  if (!fields.has(field)) fields.set(field, []);
  fields.get(field).push(value);
};
const modern = (doc) => {
  const out = doc.system || !doc.data || typeof doc.data !== "object" ? { ...doc } : { ...doc, system: doc.data };
  if (Array.isArray(out.items)) out.items = out.items.map(modern);
  if (out.pages === undefined && typeof out.content === "string") out.pages = [{ _id: "text", name: out.name, type: "text", sort: 0, text: { content: out.content } }];
  return out;
};
const docs = { scenes: [], journal: [], actors: [], items: [], tables: [], playlists: [] };
for (const pack of modulePacks(folder, manifest)) {
  if (pack.skipped) {
    if (/not in the module/.test(pack.skipped)) sources.push(`pack "${pack.label}": ${pack.skipped}`);
    else if (/could not be read/.test(pack.skipped)) note(missing, "packs", "", `${pack.label}: ${pack.skipped}`);
    else gaps.push(`pack "${pack.label}" (${pack.type}): ${pack.skipped}`);
    continue;
  }
  for (const { collection, doc } of pack.docs) {
    const put = (kind, d) => docs[kind]?.push(modern(d));
    if (collection === "adventures") for (const kind of Object.keys(docs)) for (const d of doc[kind] ?? []) put(kind, d);
    else put(collection, doc);
  }
}

// ---- B: the pack --------------------------------------------------------------------------------------------------
const head = readEntries(packFile, ["kraken-pack.json", "records.json"]);
const packManifest = JSON.parse(Buffer.from(head["kraken-pack.json"]).toString("utf8"));
const records = JSON.parse(Buffer.from(head["records.json"]).toString("utf8"));
const files = new Set();
readEntries(packFile, (name) => (files.add(name), false));
const bare = (fgPath) => String(fgPath ?? "").split("@")[0];
const byPath = new Map(records.map((record) => [bare(record.data?.fgPath), record]));
const book = packManifest.name;

// ---- comparing ------------------------------------------------------------------------------------------------------
const decode = (text) => String(text ?? "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
// Foundry's words as a reader sees them: links and rolls their labels (or their formula), pictures and markup gone.
function foundryWords(html) {
  const text = String(html ?? "")
    .replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, " $1 ")
    .replace(/@UUID\[[^\]]*\]/g, " ")
    .replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, " $1 ")
    .replace(/@\w+\[([^\]]*)\]/g, (_, inner) => (/^[\d\sd+\-*/()]+$/i.test(inner) ? ` ${inner} ` : " "))
    .replace(/\[\[[^\]]*\]\]\{([^}]*)\}/g, " $1 ")
    .replace(/\[\[\s*\/(?:r|roll|gmr|br|sr|pr|publicroll|gmroll|blindroll|selfroll)\s+([^\]]*)\]\]/g, " $1 ")
    .replace(/\[\[\s*(?:lookup|\/item)\b[^\]]*\]\]/gi, " ")
    // (an enricher's keys, "ability=dex dc=15", are not words a reader sees)
    .replace(/\[\[([^\]]*)\]\]/g, (_, inner) => ` ${inner.replace(/\b\w+=/g, " ")} `);
  return wordsOf(text);
}
const wordsOf = (text) => decode(String(text ?? "").replace(/<[^>]+>/g, " ")).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
// The words of A missing from B (by count: a word said twice must be there twice).
function lostWords(a, b) {
  const have = new Map();
  for (const word of b) have.set(word, (have.get(word) ?? 0) + 1);
  const out = [];
  for (const word of a) {
    const left = have.get(word) ?? 0;
    if (left > 0) have.set(word, left - 1);
    else out.push(word);
  }
  return out;
}
const textCheck = (kind, at, field, html, got) => {
  const gone = lostWords(foundryWords(html), wordsOf(got));
  if (gone.length) note(changed, kind, field, [at, `words ${JSON.stringify(gone.slice(0, 8).join(" "))}`, "missing"]);
};
const same = (kind, at, field, a, b) => {
  const norm = (value) => (typeof value === "number" ? String(value) : String(value ?? "").trim().toLowerCase());
  if (a === undefined || a === null || a === "") return;
  if (b === undefined || b === null || b === "") note(lost, kind, field, at);
  else if (norm(a) !== norm(b) && !(Number.isFinite(Number(a)) && Number(a) === Number(b))) note(changed, kind, field, [at, norm(a), norm(b)]);
};
// A Foundry media path as the pack's file (only the module's own files travel).
const mediaOf = (src) => {
  if (!src || typeof src !== "string") return "";
  let rel = src;
  try {
    rel = decodeURIComponent(src);
  } catch {
    /* as it is */
  }
  rel = rel.replace(/^\/+/, "");
  if (rel.startsWith(`modules/${moduleId}/`)) rel = rel.slice(`modules/${moduleId}/`.length);
  return existsSync(path.join(folder, rel)) ? rel : "";
};
const elsewhere = new Set();
const pictureCheck = (kind, at, field, src, got) => {
  if (!src) return;
  const rel = mediaOf(src);
  if (!rel) return void elsewhere.add(src);
  if (!files.has(rel)) note(lost, kind, `${field} (file in the pack)`, at);
  else if (got !== undefined && got !== rel) note(got ? changed : lost, kind, field, got ? [at, rel, got] : at);
};
const ids = new Set([...docs.actors, ...docs.items, ...docs.tables, ...docs.scenes, ...docs.journal].map((doc) => doc._id));
for (const j of docs.journal) for (const page of j.pages ?? []) ids.add(page._id);
let otherLinks = 0;

// Journal pages: a story record each, filed under the journal.
for (const j of docs.journal) {
  for (const page of j.pages ?? []) {
    const at = `encounter.${j._id}-${page._id}`;
    total.set("journal pages", (total.get("journal pages") ?? 0) + 1);
    const record = byPath.get(at);
    if (!record) {
      note(missing, "journal pages", "", at);
      continue;
    }
    const kind = "journal pages";
    same(kind, at, "name", page.name, record.name);
    same(kind, at, "journal", j.name, record.data.__category);
    const text = String(record.data.text ?? "");
    const html = page.text?.content ?? "";
    if (page.type === "text" || html) textCheck(kind, at, "text", html, text);
    // A picture link opens an image record of the pack: the pictures the text opens.
    const shown = new Set([...text.matchAll(/<link class="imagewindow" recordname="([^"@]+)@[^"]*"/g)].map((m) => [byPath.get(m[1])?.data?.image?.layers?.layer].flat()[0]?.bitmap).filter(Boolean));
    if (page.type === "image" && mediaOf(page.src) && !shown.has(mediaOf(page.src))) note(lost, kind, "image page picture", at);
    for (const img of html.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
      const rel = mediaOf(img[1]);
      if (!rel) elsewhere.add(img[1]);
      else if (!shown.has(rel) || !files.has(rel)) note(lost, kind, "picture in the text", at);
    }
    for (const link of html.matchAll(/@UUID\[([^\]]+)\]/g)) {
      const uuid = link[1];
      const owner = /^Compendium\.([^.]+)\./.exec(uuid)?.[1];
      const id = uuid.split(".").pop();
      if (owner && owner !== moduleId && !ids.has(id)) {
        otherLinks += 1;
        continue;
      }
      if (ids.has(id) && !new RegExp(`recordname="[^"]*${id}[^"]*@${book.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(text)) note(lost, kind, "link", [at, uuid].join(" "));
    }
    for (const roll of html.matchAll(/\[\[\s*(?:\/(?:r|roll|gmr|br|sr|pr|publicroll)\s+)?([\d\s+\-dkhlx!rocsfmina%<>=]+?)\s*(?:#[^\]]*)?\]\]|@Roll\[([^\]]+)\]/gi)) {
      const formula = (roll[1] ?? roll[2] ?? "").replace(/\s+/g, "");
      // (a formula Maelstrom's rolls do not draw, "(1d6+2)*2" or one with Foundry's data, stays words: no chip owed)
      if (!/d/i.test(formula) || !/^[\d+\-dkhlx!rocsfmina%<>=]+$/i.test(formula) || /^\s*\/(check|save|skill|damage|heal|award)/.test(roll[0])) continue;
      if (!text.replace(/\s+/g, "").includes(`[[/r${formula}`)) note(lost, kind, "inline roll", [at, formula].join(" "));
    }
  }
}

// Actors.
const CHARACTER_TYPES = new Set(["character", "pc", "player", "hero"]);
const shared = new Map();
for (const a of docs.actors) for (const src of new Set([a.img, a.prototypeToken?.texture?.src].filter(Boolean))) shared.set(src, (shared.get(src) ?? 0) + 1);
// The importer leaves out a picture three or more creatures share (a placeholder disc): not a loss.
const placeholder = (src) => !src || (shared.get(src) ?? 0) >= 3 || /mystery-man|FoundryToken/i.test(src);
for (const a of docs.actors) {
  const kind = "actors";
  total.set(kind, (total.get(kind) ?? 0) + 1);
  const type = CHARACTER_TYPES.has(a.type) ? "pregencharsheet" : "npc";
  const at = `${type}.${a._id}`;
  const record = byPath.get(at);
  if (!record) {
    const other = records.find((r) => bare(r.data?.fgPath).endsWith(`.${a._id}`));
    if (other) note(changed, kind, "record type", [at, type, other.type]);
    else note(missing, kind, "", at);
    continue;
  }
  const d = record.data;
  const s = a.system ?? {};
  same(kind, at, "name", a.name, record.name);
  if (type === "npc" && !placeholder(a.img)) pictureCheck(kind, at, "picture", a.img, d.picture);
  if (type === "pregencharsheet") pictureCheck(kind, at, "picture", a.img, d.picture);
  if (!dnd5e) {
    // Every text field the document has, each on its own.
    const fields = { "description": s.description?.value ?? s.description, "biography": s.details?.biography?.value, "public notes": s.details?.publicNotes, "biography text": s.biography, "notes": s.notes };
    for (const [field, html] of Object.entries(fields)) if (typeof html === "string" && html.trim()) textCheck(kind, at, field, html, d.text ?? d.notes ?? "");
    continue;
  }
  for (const [key, name] of Object.entries({ str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" })) same(kind, at, `abilities.${name}`, s.abilities?.[key]?.value, d.abilities?.[name]?.score);
  if (type === "npc") {
    same(kind, at, "hp", s.attributes?.hp?.max ?? s.attributes?.hp?.value, d.hp);
    same(kind, at, "ac", s.attributes?.ac?.flat ?? s.attributes?.ac?.value, d.ac);
    same(kind, at, "cr", s.details?.cr === undefined ? undefined : { 0.125: "1/8", 0.25: "1/4", 0.5: "1/2" }[s.details.cr] ?? String(s.details.cr), d.cr);
    const named = new Set(["actions", "bonusactions", "reactions", "legendaryactions", "traits", "lairactions"].flatMap((group) => Object.values(d[group] ?? {}).map((row) => row.name)));
    for (const item of a.items ?? []) {
      const counts = ["weapon", "feat", "consumable"].includes(item.type) || (item.type === "equipment" && Object.keys(item.system?.activities ?? {}).length);
      if (counts && !named.has(item.name)) note(lost, kind, "action or trait", [at, item.name].join(" "));
    }
    if (s.details?.biography?.value) textCheck(kind, at, "text", s.details.biography.value, d.text);
  } else {
    same(kind, at, "hp", s.attributes?.hp?.max ?? s.attributes?.hp?.value, d.hp?.total);
    const has = (node) => new Set(Object.values(node ?? {}).map((row) => row?.name));
    const classes = has(d.classes);
    const powers = has(d.powers);
    const gear = has(d.inventorylist);
    const levels = Object.fromEntries(Object.values(d.classes ?? {}).map((row) => [row.name, row.level]));
    for (const item of a.items ?? []) {
      if (item.type === "class") {
        if (!classes.has(item.name)) note(lost, kind, "class", [at, item.name].join(" "));
        else same(kind, at, `class level (${item.name})`, item.system?.levels, levels[item.name]);
      } else if (item.type === "spell" && !powers.has(item.name)) note(lost, kind, "spell", [at, item.name].join(" "));
      else if (["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack"].includes(item.type) && !gear.has(item.name)) note(lost, kind, "gear", [at, item.name].join(" "));
    }
  }
}

// Items: spells and features as records of their own.
const SPELL_TYPES = new Set(["spell", "power", "ritual", "psionicPower"]);
const FEATURE_TYPES = new Set(["feat", "feature", "ability", "talent", "action", "trait", "edge", "hindrance", "classFeature", "special"]);
for (const i of docs.items) {
  const kind = "items";
  total.set(kind, (total.get(kind) ?? 0) + 1);
  // (dnd5e: a class, race, background or creature feature is a special ability, a feat a feat)
  const type = SPELL_TYPES.has(i.type) ? "spell" : FEATURE_TYPES.has(i.type) ? (dnd5e && i.type === "feat" && !["", "feat"].includes(i.system?.type?.value ?? "") ? "specialability" : "feat") : "item";
  const at = `${type}.${i._id}`;
  const record = byPath.get(at);
  if (!record) {
    const other = records.find((r) => bare(r.data?.fgPath).endsWith(`.${i._id}`));
    if (other) note(changed, kind, "record type", [at, type, other.type]);
    else note(missing, kind, "", at);
    continue;
  }
  const d = record.data;
  const s = i.system ?? {};
  same(kind, at, "name", i.name, record.name);
  pictureCheck(kind, at, "picture", i.img, d.picture);
  const html = typeof s.description === "string" ? s.description : s.description?.value ?? "";
  textCheck(kind, at, "description", html, d.description ?? d.text ?? "");
  if (!dnd5e) continue;
  if (type === "spell") {
    same(kind, at, "level", Number(s.level) || 0, d.level);
    same(kind, at, "school", { abj: "abjuration", con: "conjuration", div: "divination", enc: "enchantment", evo: "evocation", ill: "illusion", nec: "necromancy", trs: "transmutation" }[s.school] ?? s.school, d.school);
  } else if (type === "item") {
    // A price the GM gave an item, the module's kept beside it (bookcost), is not a loss.
    const price = `${s.price?.value} ${s.price?.denomination || "gp"}`;
    if (s.price?.value && String(d.bookcost ?? "").toLowerCase() !== price.toLowerCase()) same(kind, at, "cost", price, d.cost);
    const weight = Number(s.weight?.value ?? s.weight) || 0;
    if (weight) same(kind, at, "weight", weight, d.weight);
  }
}

// Roll tables.
for (const t of docs.tables) {
  const kind = "tables";
  total.set(kind, (total.get(kind) ?? 0) + 1);
  const at = `tables.${t._id}`;
  const record = byPath.get(at);
  if (!record) {
    note(missing, kind, "", at);
    continue;
  }
  same(kind, at, "name", t.name, record.name);
  same(kind, at, "dice", String(t.formula ?? "").trim(), record.data.dice);
  const rows = Object.values(record.data.tablerows ?? {});
  for (const result of t.results ?? []) {
    // (each text the result has: its name, description, text)
    const words = [...new Set([result.name, result.description, result.text].filter((t) => typeof t === "string" && t.trim()).map((t) => wordsOf(t).join(" ")))].join(" ");
    const row = rows.find((r) => r.fromrange === result.range?.[0] && r.torange === result.range?.[1]);
    if (!row) note(lost, kind, "result (its range)", [at, JSON.stringify(result.range)].join(" "));
    else if (lostWords(wordsOf(words), wordsOf(row.results?.["id-00001"]?.result)).length) note(changed, kind, "result text", [at, wordsOf(words).join(" "), wordsOf(row.results?.["id-00001"]?.result).join(" ")]);
  }
}

// Scenes: a map record per floor (Foundry 14's levels), the scene's parts across them.
for (const s of docs.scenes) {
  const kind = "scenes";
  total.set(kind, (total.get(kind) ?? 0) + 1);
  const floors = records.filter((r) => r.type === "image" && (bare(r.data?.fgPath) === `image.${s._id}` || bare(r.data?.fgPath).startsWith(`image.${s._id}-`)));
  const at = `image.${s._id}`;
  if (!floors.length) {
    note(missing, kind, "", at);
    continue;
  }
  const scenes = floors.map((r) => r.data.foundryScene ?? {});
  const all = (field) => new Map(scenes.flatMap((scene) => (scene[field] ?? []).map((part) => [part._id, part])));
  same(kind, at, "grid size", s.grid?.size ?? s.grid, scenes[0].grid?.size ?? scenes[0].grid);
  for (const scene of scenes) if (!files.has(scene.background?.src)) note(lost, kind, "picture (file in the pack)", `${at} ${scene.name}`);
  const walls = all("walls");
  for (const wall of s.walls ?? []) {
    const got = walls.get(wall._id);
    if (!got) note(lost, kind, "wall", `${at} ${wall._id}`);
    else {
      for (const field of ["door", "ds", "sight", "move", "light", "sound"]) if ((wall[field] ?? 0) !== (got[field] ?? 0)) note(changed, kind, `wall ${field}`, [`${at} ${wall._id}`, String(wall[field]), String(got[field])]);
      if (JSON.stringify(wall.c) !== JSON.stringify(got.c)) note(changed, kind, "wall position", [`${at} ${wall._id}`, JSON.stringify(wall.c), JSON.stringify(got.c)]);
    }
  }
  const lights = all("lights");
  for (const light of s.lights ?? []) if (!lights.has(light._id)) note(lost, kind, "light", `${at} ${light._id}`);
  const notes = all("notes");
  for (const pin of s.notes ?? []) {
    const got = notes.get(pin._id);
    if (!got) note(lost, kind, "note (pin)", `${at} ${pin._id}`);
    else if (pin.entryId && ids.has(pin.pageId || pin.entryId) && !got.krakenLink) note(lost, kind, "note's page link", `${at} ${pin._id}`);
  }
  const sounds = all("sounds");
  for (const sound of s.sounds ?? []) if (mediaOf(sound.path) && !sounds.has(sound._id)) note(lost, kind, "ambient sound", `${at} ${sound._id}`);
  const tokens = all("tokens");
  for (const token of s.tokens ?? []) if (!tokens.has(token._id)) note(lost, kind, "token", `${at} ${token._id}`);
  // A tile as big as the map is the floor's picture when the scene has none of its own: not a tile there.
  const tiles = all("tiles");
  const pictures = new Set(scenes.map((scene) => scene.background?.src));
  for (const tile of s.tiles ?? []) if (mediaOf(tile.texture?.src ?? tile.img) && !tiles.has(tile._id) && !pictures.has(mediaOf(tile.texture?.src ?? tile.img))) note(lost, kind, "tile", `${at} ${tile._id}`);
}

if (docs.playlists.length) gaps.push(`playlists: ${docs.playlists.length} (${docs.playlists.map((p) => p.name).slice(0, 5).join(", ")}): Maelstrom keeps no playlist record; their tracks in the module travel in the pack and join the sound library when it is made active`);
if (otherLinks) gaps.push(`links into other modules or a system's compendium: ${otherLinks} (kept as their words with where they led)`);
if (elsewhere.size) gaps.push(`pictures outside the module: ${elsewhere.size} (e.g. ${[...elsewhere].slice(0, 3).join(", ")}): not the module's to carry`);
done();

// ---- the report ---------------------------------------------------------------------------------------------------
let bad = 0;
const report = {};
for (const kind of [...new Set([...total.keys(), ...missing.keys()])]) {
  const lines = [];
  const gone = [...(missing.get(kind)?.values() ?? [])].flat();
  if (gone.length) lines.push(`  MISSING records: ${gone.length} (e.g. ${JSON.stringify(gone.slice(0, 3))})`);
  for (const [field, list] of [...(lost.get(kind) ?? new Map())].sort((a, b) => b[1].length - a[1].length)) lines.push(`  lost   ${field}: ${list.length} records (e.g. ${list[0]})`);
  for (const [field, list] of [...(changed.get(kind) ?? new Map())].sort((a, b) => b[1].length - a[1].length)) {
    const [at, a, b] = list[0];
    lines.push(`  change ${field}: ${list.length} records (e.g. ${at}: Foundry ${JSON.stringify(a)} -> MVTT ${JSON.stringify(b)})`);
  }
  bad += lines.length ? 1 : 0;
  console.log(`${lines.length ? "FAIL" : "ok"} ${kind}: ${total.get(kind) ?? 0} records`);
  for (const line of lines.slice(0, 25)) console.log(line);
  if (lines.length > 25) console.log(`  ...and ${lines.length - 25} more fields`);
  report[kind] = { records: total.get(kind) ?? 0, missing: gone, lost: Object.fromEntries(lost.get(kind) ?? []), changed: Object.fromEntries(changed.get(kind) ?? []) };
}
for (const line of gaps) console.log(`gap ${line}`);
for (const line of sources) console.log(`source ${line}`);
if (outJson) writeFileSync(outJson, JSON.stringify({ report, gaps, sources }, null, 1));
process.exit(bad ? 1 : 0);
