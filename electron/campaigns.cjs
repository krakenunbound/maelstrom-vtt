const fs = require("fs");
const journal = require("./saving/journal.cjs");
const crypto = require("crypto");
const path = require("path");

function clean(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, max);
}

function asCampaign(value) {
  if (!value || typeof value !== "object") return null;
  const name = clean(value.name, 80);
  const id = String(value.id ?? "").replace(/[^a-f0-9]/gi, "").slice(0, 32);
  if (!name || !id) return null;
  const port = Number(value.port);
  const played = Number(value.playedAt);
  return {
    id,
    name,
    ruleset: clean(value.ruleset, 40) || "Worldbuilding",
    createdAt: Number(value.createdAt) || Date.now(),
    playedAt: Number.isFinite(played) && played > 0 ? played : null,
    port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 47300,
    // The name and table settings the GM plays under in this campaign, kept from the last Play.
    gmName: clean(value.gmName, 24),
    password: typeof value.password === "string" ? clean(value.password, 100) : "",
    lan: typeof value.lan === "boolean" ? value.lan : true,
    cloud: typeof value.cloud === "boolean" ? value.cloud : false,
    upnp: typeof value.upnp === "boolean" ? value.upnp : true,
    listed: typeof value.listed === "boolean" ? value.listed : false,
  };
}

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isCampaignsDoc = (value) => isPlainObject(value) && Array.isArray(value.campaigns);
const isStateDoc = (value) => isPlainObject(value) && (!("records" in value) || Array.isArray(value.records));
const isRecordsDoc = (value) => Array.isArray(value);
const hashText = (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);

// A saved file, read safely: missing is nothing (null); damaged or wrong-shaped
// (a crash, power cut, or malformed JSON) falls back to the copy kept before the
// last save; if all existing copies are damaged, it is an error, never an empty
// campaign that the next save would write over the real one.
function readJson(target, valid = () => true) {
  const backup = `${target}.bak`;
  let sawAny = false;
  for (const candidate of [target, backup]) {
    let text;
    try {
      text = fs.readFileSync(candidate, "utf8");
      sawAny = true;
    } catch (error) {
      if (error && error.code === "ENOENT") continue;
      throw new Error(`Kraken could not read ${path.basename(candidate)} (${error?.code ?? error}); close whatever has it open and try again.`);
    }
    try {
      const parsed = JSON.parse(text);
      if (valid(parsed)) return parsed;
    } catch {
      /* damaged: fall back to the copy from before the last save */
    }
  }
  if (sawAny || fs.existsSync(target) || fs.existsSync(backup)) throw new Error(`${target} is damaged and has no good copy; nothing was changed.`);
  return null;
}

function read(file) {
  const parsed = readJson(file, isCampaignsDoc);
  const rows = Array.isArray(parsed?.campaigns) ? parsed.campaigns : [];
  return rows.map(asCampaign).filter(Boolean);
}

function write(file, campaigns) {
  writeAtomic(file, JSON.stringify({ campaigns }), { valid: isCampaignsDoc });
}

// A campaign's own maps live in a folder named after it (Documents/Maelstrom VTT/Campaigns/<name>): two campaigns
// whose names give the same folder (Windows does not tell case apart) would share their maps, so names are unique.
const folderKey = (name) => String(name ?? "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").trim().toLowerCase();
function mustBeFree(campaigns, name, exceptId = "") {
  const taken = campaigns.find((campaign) => campaign.id !== exceptId && folderKey(campaign.name) === folderKey(name));
  if (taken) throw new Error(`Another campaign is called ${taken.name}: give this one a name of its own.`);
}
function create(file, input) {
  const name = clean(input?.name, 80);
  if (!name) throw new Error("Name the campaign.");
  mustBeFree(read(file), name);
  const campaign = {
    id: crypto.randomBytes(8).toString("hex"),
    name,
    ruleset: clean(input?.ruleset, 40) || "Worldbuilding",
    createdAt: Date.now(),
    playedAt: null,
    port: 47300,
    gmName: "",
    password: "",
    lan: true,
    cloud: false,
    upnp: true,
    listed: false,
  };
  const campaigns = read(file);
  campaigns.unshift(campaign);
  write(file, campaigns);
  return campaign;
}

function touch(file, input) {
  const campaigns = read(file);
  const found = campaigns.find((campaign) => campaign.id === String(input?.id ?? ""));
  if (!found) return null;
  found.playedAt = Date.now();
  const port = Number(input?.port);
  if (Number.isInteger(port) && port >= 1 && port <= 65535) found.port = port;
  const gmName = clean(input?.gmName, 24);
  if (gmName) found.gmName = gmName;
  if (typeof input?.password === "string") found.password = clean(input.password, 100);
  if (typeof input?.lan === "boolean") found.lan = input.lan;
  if (typeof input?.cloud === "boolean") found.cloud = input.cloud;
  if (typeof input?.upnp === "boolean") found.upnp = input.upnp;
  if (typeof input?.listed === "boolean") found.listed = input.listed;
  write(file, campaigns);
  return found;
}

// A campaign's ruleset, changed (it decides the books and the sheets).
function setRuleset(file, input) {
  const campaigns = read(file);
  const found = campaigns.find((campaign) => campaign.id === String(input?.id ?? ""));
  if (!found) throw new Error("That campaign is missing.");
  const ruleset = clean(input?.ruleset, 40);
  if (!ruleset) throw new Error("Give the ruleset.");
  found.ruleset = ruleset;
  write(file, campaigns);
  return found;
}

// Each campaign keeps its table in <userData>/campaigns/<id>/:
// state.json (view, chat, tokens and doors) and bundle.zip (the opened adventure).
function folder(file, id) {
  const safe = String(id ?? "").replace(/[^a-f0-9]/gi, "").slice(0, 32);
  if (!safe) throw new Error("Unknown campaign.");
  return path.join(path.dirname(file), "campaigns", safe);
}

function exists(file, id) {
  return read(file).some((campaign) => campaign.id === String(id ?? ""));
}

function fileIsValidJson(target, valid) {
  if (!valid) return true;
  try {
    return Boolean(valid(JSON.parse(fs.readFileSync(target, "utf8"))));
  } catch {
    return false;
  }
}

// Written whole to a temporary file and flushed to the disk, then swapped in;
// the last good file stays beside it as <name>.bak until the next save (never
// rotating a malformed target over a valid .bak).
function writeAtomic(target, data, { backup = true, valid = null } = {}) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp`;
  const handle = fs.openSync(temp, "w");
  try {
    fs.writeFileSync(handle, data);
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  if (backup && fs.existsSync(target)) {
    const bak = `${target}.bak`;
    const shouldRotate = !valid || fileIsValidJson(target, valid) || !fs.existsSync(bak) || !fileIsValidJson(bak, valid);
    if (shouldRotate) fs.renameSync(target, bak);
  }
  fs.renameSync(temp, target);
}

function readCandidate(filePath, valid) {
  let text;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return { exists: false, ok: false };
    throw new Error(`Kraken could not read ${path.basename(filePath)} (${error?.code ?? error}); close whatever has it open and try again.`);
  }
  try {
    const parsed = JSON.parse(text);
    if (valid(parsed)) return { exists: true, ok: true, value: parsed, hash: hashText(text) };
  } catch {
    /* malformed */
  }
  return { exists: true, ok: false };
}

// Records live in records.json, apart from state.json, so that imported books
// are only rewritten when records change, not on every chat line. Paired
// generations stage new records first and commit via state.json's atomic rename
// so an interrupted save never mixes one generation's state with another's records.
// The host spreads this onto the next save. JSON never persists it.
// Preserve the files we recovered from until a fresh pair is safe.
const recovery = Symbol("campaign recovery");
function needsCheckpoint(file, id, state) {
  return !state._gen || Boolean(state[recovery]) || fs.existsSync(path.join(folder(file, id), journal.name));
}
function readState(file, id) {
  return journal.recover(folder(file, id), readSnapshot(file, id));
}
function readSnapshot(file, id) {
  const dir = folder(file, id);
  const seen = new Map();
  function read(name, valid) {
    if (!seen.has(name)) seen.set(name, readCandidate(path.join(dir, name), valid));
    return seen.get(name);
  }
  const primary = read("state.json", isStateDoc);
  let damagedRecords = false;
  for (const name of ["state.json", "state.json.bak"]) {
    const doc = read(name, isStateDoc);
    // No state at all is normal for a new campaign or a legacy records-only save.
    const empty = name === "state.json.bak" && !primary.exists && !doc.exists;
    if (!doc.ok && !empty) continue;
    const state = doc.value ?? {};
    const hash = state._recordsHash;
    const backup = !empty && name === "state.json.bak";
    const staged = typeof state._recordsFile === "string" && /^records\.g\d+\.json$/.test(state._recordsFile) ? state._recordsFile : "";
    // An older inline snapshot is already complete.
    if (!hash && Array.isArray(state.records)) {
      if (backup) state[recovery] = { backup, generation: primary.value?._gen };
      return state;
    }
    const candidates = [...(staged ? [staged] : []), "records.json", "records.json.bak"];
    let sawFile = false;
    for (const candidate of candidates) {
      const records = read(candidate, isRecordsDoc);
      sawFile ||= records.exists;
      if (!records.ok || (hash && records.hash !== hash)) continue;
      if (backup || candidate !== "records.json") {
        state[recovery] = { backup, candidate, generation: primary.value?._gen };
      }
      return { ...state, records: records.value };
    }
    if (!hash && !staged && !sawFile) return state;
    damagedRecords = true;
  }
  const fileName = damagedRecords ? "records.json" : "state.json";
  throw new Error(path.join(dir, fileName) + " is damaged and has no good copy matching a saved campaign; nothing was changed.");
}

function cleanStagedRecords(dir, keep = "") {
  try {
    for (const entry of fs.readdirSync(dir)) {
      if (entry !== keep && /^records\.g\d+\.json(\.tmp)?$/.test(entry)) fs.rmSync(path.join(dir, entry), { force: true });
    }
  } catch {
    /* ignore cleanup errors */
  }
}

function writeState(file, id, state, { records = true } = {}) {
  const dir = folder(file, id);
  fs.mkdirSync(dir, { recursive: true });
  const { records: rows, _recordsFile: _oldStaged, [recovery]: recovered, ...rest } = state;
  const statePath = path.join(dir, "state.json");
  const recordsPath = path.join(dir, "records.json");
  const writingRecords = Boolean((records || recovered || state[journal.replayed]?.records) && Array.isArray(rows));
  let prevGen = Number.isInteger(rest._gen) ? rest._gen : 0;
  let recordsHash = typeof rest._recordsHash === "string" ? rest._recordsHash : "";
  if (!prevGen || (!writingRecords && !recordsHash)) {
    const existing = readCandidate(statePath, isStateDoc);
    if (existing.ok) {
      if (!prevGen && Number.isInteger(existing.value._gen)) prevGen = existing.value._gen;
      if (!writingRecords && !recordsHash && typeof existing.value._recordsHash === "string") recordsHash = existing.value._recordsHash;
    }
  }
  // Do not reuse an interrupted generation's staging path.
  const gen = Math.max(prevGen, Number.isInteger(recovered?.generation) ? recovered.generation : 0) + 1;

  let stagedName = "";
  if (writingRecords) {
    const recordsJson = JSON.stringify(rows);
    recordsHash = hashText(recordsJson);
    stagedName = `records.g${gen}.json`;
    // 1. Stage new records into a generation-scoped file without touching records.json yet.
    writeAtomic(path.join(dir, stagedName), recordsJson, { backup: false });
  }

  // 2. Atomically publish state.json pointing at the committed records hash (and staged file if written).
  //    If interrupted before this rename, state.json and records.json both remain at the previous generation.
  //    If interrupted after this rename, readState resolves records.g<gen>.json matching _recordsHash.
  const nextState = {
    ...rest,
    _gen: gen,
    ...(recordsHash ? { _recordsHash: recordsHash } : {}),
    ...(stagedName ? { _recordsFile: stagedName } : {}),
  };
  writeAtomic(statePath, JSON.stringify(nextState), { backup: !recovered?.backup, valid: isStateDoc });

  // 3. Promote staged records.g<gen>.json into records.json (rotating only a valid prior records.json to .bak).
  if (stagedName) {
    const stagedPath = path.join(dir, stagedName);
    const bakPath = `${recordsPath}.bak`;
    if (recovered?.candidate !== "records.json.bak" && fs.existsSync(recordsPath)) {
      const shouldRotate = fileIsValidJson(recordsPath, isRecordsDoc) || !fs.existsSync(bakPath) || !fileIsValidJson(bakPath, isRecordsDoc);
      if (shouldRotate) fs.renameSync(recordsPath, bakPath);
    }
    fs.renameSync(stagedPath, recordsPath);
    cleanStagedRecords(dir);
  }
  // This is the only commit point that may retire a journal. The new
  // generation already includes its rows even if cleanup is interrupted.
  fs.rmSync(path.join(dir, journal.name), { force: true });
  delete state[journal.replayed];
  if (recovered) delete state[recovery];
  return { _gen: gen, ...(recordsHash ? { _recordsHash: recordsHash } : {}) };
}

function readBundle(file, id) {
  try {
    return fs.readFileSync(path.join(folder(file, id), "bundle.zip"));
  } catch {
    return null;
  }
}

function writeBundle(file, id, bytes) {
  writeAtomic(path.join(folder(file, id), "bundle.zip"), bytes, { backup: false });
}

// The campaign's own adventure removed (a book's maps are never kept in it).
function removeBundle(file, id) {
  fs.rmSync(path.join(folder(file, id), "bundle.zip"), { force: true });
}

// --- Managing campaigns: rename, duplicate, export, delete, backups ---------------
// Map Studio's pictures for a campaign's images live beside the campaigns, by id (backend.cjs studioPictureFile).
function picturesFolder(file, id) {
  return path.join(path.dirname(file), "studio", "pictures", String(id).replace(/[^\w.-]/g, "_"));
}
function find(campaigns, id) {
  const found = campaigns.find((campaign) => campaign.id === String(id ?? ""));
  if (!found) throw new Error("That campaign is missing.");
  return found;
}

function rename(file, input) {
  const campaigns = read(file);
  const found = find(campaigns, input?.id);
  const name = clean(input?.name, 80);
  if (!name) throw new Error("Name the campaign.");
  mustBeFree(campaigns, name, found.id);
  found.name = name;
  write(file, campaigns);
  return found;
}

// A folder copied, file by file (leaving out backups and half-written files).
function copyFolder(from, to, skip = () => false) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip(entry.name)) continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) copyFolder(source, target, skip);
    else if (entry.isFile()) fs.copyFileSync(source, target);
  }
}
const scratch = (name) => name === "backups" || name === "hosting.lock" || /\.(tmp|bak)$/.test(name) || /^records\.g\d+\.json$/.test(name);

// A copy under a new name: its table, records, adventure and Map Studio pictures.
function duplicate(file, input) {
  const campaigns = read(file);
  const found = find(campaigns, input?.id);
  // A name asked for must be free; the default "(copy)" is numbered until it is.
  let name = clean(input?.name, 80);
  if (name) mustBeFree(campaigns, name);
  else {
    // The base is cut to leave room for the number, so a long name still finds a free one.
    const named = (suffix) => `${found.name.slice(0, 80 - suffix.length).trimEnd()}${suffix}`;
    name = named(" (copy)");
    for (let n = 2; campaigns.some((campaign) => folderKey(campaign.name) === folderKey(name)); n++) name = named(` (copy ${n})`);
  }
  const copy = { ...found, id: crypto.randomBytes(8).toString("hex"), name, createdAt: Date.now(), playedAt: null };
  copyFolder(folder(file, found.id), folder(file, copy.id), scratch);
  copyFolder(picturesFolder(file, found.id), picturesFolder(file, copy.id));
  campaigns.unshift(copy);
  write(file, campaigns);
  return copy;
}

// Out of the list; its folders are handed back for the recycle bin (the window's process puts them there).
function remove(file, input) {
  const campaigns = read(file);
  const found = find(campaigns, input?.id);
  write(file, campaigns.filter((campaign) => campaign.id !== found.id));
  return { removed: found, folders: [folder(file, found.id), picturesFolder(file, found.id)].filter((dir) => fs.existsSync(dir)) };
}

// One .zip of the campaign: campaign.json (its card), its table, records, adventure and Map Studio pictures.
function exportZip(file, input) {
  const { zipSync } = require("fflate");
  const found = find(read(file), input?.id);
  const entries = { "campaign.json": Buffer.from(JSON.stringify({ kraken: "campaign", version: 1, ...found }, null, 1)) };
  const add = (from, prefix) => {
    if (!fs.existsSync(from)) return;
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      if (scratch(entry.name)) continue;
      const source = path.join(from, entry.name);
      if (entry.isDirectory()) add(source, `${prefix}${entry.name}/`);
      else if (entry.isFile()) entries[`${prefix}${entry.name}`] = fs.readFileSync(source);
    }
  };
  add(folder(file, found.id), "campaign/");
  add(picturesFolder(file, found.id), "studio/");
  // Its own maps (Documents/Maelstrom VTT/Campaigns/<name>), which its image records name by file.
  if (input?.maps) add(String(input.maps), "maps/");
  const bytes = Buffer.from(zipSync(entries, { level: 6 }));
  const target = String(input?.path ?? "");
  if (!target) throw new Error("Where should the .zip go?");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
  return { campaign: found.name, path: target, bytes: bytes.length };
}

// A campaign exported as a .zip (exportZip) brought back as a new campaign: its table (campaign/), Map Studio's
// pictures (studio/) and its own maps (maps/, into mapsFolder(name)). A name already used is numbered
// ("Name (imported)", "Name (imported 2)"). Paths that would leave their folder are refused.
function importZip(file, input) {
  const { unzipSync } = require("fflate");
  let entries;
  try {
    entries = unzipSync(new Uint8Array(input?.bytes ?? []));
  } catch {
    throw new Error("That is not a campaign .zip (it could not be opened).");
  }
  let meta = null;
  try {
    meta = JSON.parse(Buffer.from(entries["campaign.json"] ?? []).toString("utf8"));
  } catch {
    meta = null;
  }
  if (!meta || meta.kraken !== "campaign") throw new Error("That .zip is not a Maelstrom campaign (it has no campaign.json): export one from a campaign's menu.");
  const campaigns = read(file);
  const base = clean(meta.name, 70) || "Imported campaign";
  let name = base;
  for (let n = 1; campaigns.some((campaign) => folderKey(campaign.name) === folderKey(name)); n++) {
    const suffix = ` (imported${n > 1 ? ` ${n}` : ""})`;
    name = `${base.slice(0, 80 - suffix.length).trimEnd()}${suffix}`;
  }
  const campaign = { id: crypto.randomBytes(8).toString("hex"), name, ruleset: clean(meta.ruleset, 40) || "Worldbuilding", createdAt: Date.now(), playedAt: null, port: Number(meta.port) || 47300, gmName: clean(meta.gmName, 24) };
  const places = { "campaign/": folder(file, campaign.id), "studio/": picturesFolder(file, campaign.id), "maps/": input?.mapsFolder ? String(input.mapsFolder(name)) : "" };
  let files = 0;
  for (const [entry, bytes] of Object.entries(entries)) {
    const prefix = Object.keys(places).find((start) => entry.startsWith(start));
    if (!prefix || !places[prefix] || entry.endsWith("/")) continue;
    const rest = entry.slice(prefix.length);
    const target = path.resolve(places[prefix], rest);
    if (!rest || rest.split(/[\\/]/).includes("..") || !target.startsWith(path.resolve(places[prefix]) + path.sep)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
    files += 1;
  }
  if (!files) throw new Error("That campaign .zip has nothing in it.");
  campaigns.unshift(campaign);
  write(file, campaigns);
  return { campaign, files };
}

// Rolling backups: a copy of the campaign's files (its adventure linked, not copied, while it is the same file),
// in <campaign>/backups/<time>-<why>/; the newest ten are kept.
const KEEP_BACKUPS = 10;
const BACKUP_FILES = ["state.json", "records.json", "bundle.zip", journal.name];
function backupsFolder(file, id) {
  return path.join(folder(file, id), "backups");
}
function backups(file, input) {
  const found = find(read(file), input?.id);
  const dir = backupsFolder(file, found.id);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{13}-[a-z-]+$/.test(entry.name))
    .map((entry) => {
      const [at, ...why] = entry.name.split("-");
      const files = BACKUP_FILES.filter((name) => fs.existsSync(path.join(dir, entry.name, name)));
      const bytes = files.reduce((sum, name) => sum + fs.statSync(path.join(dir, entry.name, name)).size, 0);
      // The GM's own name for it ("Before the dragon"), when they gave one.
      let label = "";
      try {
        label = fs.readFileSync(path.join(dir, entry.name, "label.txt"), "utf8").trim().slice(0, 80);
      } catch {
        /* none */
      }
      return { id: entry.name, at: Number(at), reason: why.join("-"), files, bytes, ...(label ? { label } : {}) };
    })
    .sort((a, b) => b.at - a.at);
}
function backup(file, input) {
  const found = find(read(file), input?.id);
  const source = folder(file, found.id);
  const present = BACKUP_FILES.filter((name) => fs.existsSync(path.join(source, name)));
  if (!present.length) return null;
  const reason = String(input?.reason ?? "manual").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 20) || "manual";
  let at = Date.now();
  while (fs.existsSync(path.join(backupsFolder(file, found.id), `${at}-${reason}`))) at += 1;
  const dir = path.join(backupsFolder(file, found.id), `${at}-${reason}`);
  fs.mkdirSync(dir, { recursive: true });
  const label = clean(input?.label, 80);
  if (label) fs.writeFileSync(path.join(dir, "label.txt"), label);
  for (const name of present) {
    const from = path.join(source, name);
    const to = path.join(dir, name);
    // The adventure is written whole each time (a new file), so a hard link keeps this one's bytes for free.
    if (name === "bundle.zip") {
      try {
        fs.linkSync(from, to);
        continue;
      } catch {
        /* another disk, or no links: copied */
      }
    }
    fs.copyFileSync(from, to);
  }
  // Map Studio's painted pictures go too (pictures/; an empty one means "none"), linked like the adventure:
  // Map Studio writes each picture as a new file, so a link keeps this backup's bytes.
  const pictures = picturesFolder(file, found.id);
  fs.mkdirSync(path.join(dir, "pictures"), { recursive: true });
  if (fs.existsSync(pictures)) {
    for (const entry of fs.readdirSync(pictures, { withFileTypes: true })) {
      if (!entry.isFile() || scratch(entry.name)) continue;
      const from = path.join(pictures, entry.name);
      const to = path.join(dir, "pictures", entry.name);
      try {
        fs.linkSync(from, to);
      } catch {
        fs.copyFileSync(from, to);
      }
    }
  }
  // The campaign's own folders beside it (its Maps: the GM's maps and handouts; its Assets: tokens and portraits),
  // when the caller names them (also: { maps, assets }): linked file by file, as the pictures.
  for (const [name, source] of Object.entries(input?.also ?? {})) {
    if (!source || !fs.existsSync(source)) continue;
    const walk = (from, to) => {
      fs.mkdirSync(to, { recursive: true });
      for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        if (scratch(entry.name)) continue;
        if (entry.isDirectory()) walk(path.join(from, entry.name), path.join(to, entry.name));
        else if (entry.isFile()) {
          try {
            fs.linkSync(path.join(from, entry.name), path.join(to, entry.name));
          } catch {
            fs.copyFileSync(path.join(from, entry.name), path.join(to, entry.name));
          }
        }
      }
    };
    walk(source, path.join(dir, "own", name));
  }
  // Only a scheduled or starting backup applies the hosted campaign's
  // retention policy. An offline manual copy or restore must never prune
  // a campaign configured to keep more than the default number of copies.
  if (reason === "play" || reason === "hourly") {
    const count = Number.isInteger(input?.retention) && input.retention >= 1 ? input.retention : KEEP_BACKUPS;
    const automatic = backups(file, { id: found.id }).filter(item => item.reason !== "manual");
    for (const old of automatic.slice(count)) {
      fs.rmSync(path.join(backupsFolder(file, found.id), old.id), { recursive: true, force: true });
    }
  }
  return backups(file, { id: found.id }).find((item) => item.id === `${at}-${reason}`) ?? null;
}
// A backup put back: what is there now is backed up first ("before-restore"), so a restore can be undone.
function restore(file, input) {
  const found = find(read(file), input?.id);
  const chosen = backups(file, { id: found.id }).find((item) => item.id === String(input?.backup ?? ""));
  if (!chosen) throw new Error("No such backup.");
  // The chosen backup is kept while the before-restore one is made (it may be the oldest of ten).
  backup(file, { id: found.id, reason: "before-restore", also: input?.also });
  const dir = path.join(backupsFolder(file, found.id), chosen.id);
  const target = folder(file, found.id);
  cleanStagedRecords(target);
  for (const name of BACKUP_FILES) {
    const from = path.join(dir, name);
    const to = path.join(target, name);
    if (fs.existsSync(from)) {
      const temp = `${to}.tmp`;
      fs.copyFileSync(from, temp);
      fs.renameSync(temp, to);
      fs.rmSync(`${to}.bak`, { force: true });
    } else {
      // Not in the backup (an older save kept records inside state.json): not left to win over it, nor its .bak.
      fs.rmSync(to, { force: true });
      fs.rmSync(`${to}.bak`, { force: true });
    }
  }
  // Map Studio's pictures as they were; a backup from before pictures were kept leaves today's alone.
  const pictures = path.join(dir, "pictures");
  if (fs.existsSync(pictures)) {
    const live = picturesFolder(file, found.id);
    fs.rmSync(live, { recursive: true, force: true });
    fs.mkdirSync(live, { recursive: true });
    for (const name of fs.readdirSync(pictures)) fs.copyFileSync(path.join(pictures, name), path.join(live, name));
  }
  // The campaign's own folders as they were (a backup from before they were kept leaves today's alone).
  for (const [name, live] of Object.entries(input?.also ?? {})) {
    const kept = path.join(dir, "own", name);
    if (!live || !fs.existsSync(kept)) continue;
    fs.rmSync(live, { recursive: true, force: true });
    fs.cpSync(kept, live, { recursive: true });
  }
  return { restored: chosen, campaign: found.name };
}

module.exports = { needsCheckpoint, folderKey, read, create, touch, setRuleset, exists, readState, writeState, readBundle, writeBundle, removeBundle, folder, picturesFolder, copyFolder, rename, duplicate, remove, exportZip, importZip, backups, backup, restore };
