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
const sha256File = (filePath) => crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
let APP_VERSION = "";
try {
  APP_VERSION = String(require("../package.json").version || "");
} catch {
  APP_VERSION = "";
}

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
// Takes a pre-upgrade backup first when the campaign already has saved files so migrations are always reversible.
function setRuleset(file, input) {
  const campaigns = read(file);
  const found = campaigns.find((campaign) => campaign.id === String(input?.id ?? ""));
  if (!found) throw new Error("That campaign is missing.");
  const ruleset = clean(input?.ruleset, 40);
  if (!ruleset) throw new Error("Give the ruleset.");
  if (found.ruleset !== ruleset) {
    try {
      backup(file, { id: found.id, reason: "pre-upgrade", label: `Before switching from ${found.ruleset} to ${ruleset}` });
    } catch {
      /* new campaign with no saved state yet */
    }
  }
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
// rotating a malformed target over a valid .bak). Cleans up .tmp on disk-full
// or write failure so partial files never consume remaining space.
function writeAtomic(target, data, { backup = true, valid = null } = {}) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp`;
  let handle = null;
  try {
    handle = fs.openSync(temp, "w");
    try {
      fs.writeFileSync(handle, data);
      fs.fsyncSync(handle);
    } finally {
      fs.closeSync(handle);
      handle = null;
    }
    if (backup && fs.existsSync(target)) {
      const bak = `${target}.bak`;
      const shouldRotate = !valid || fileIsValidJson(target, valid) || !fs.existsSync(bak) || !fileIsValidJson(bak, valid);
      if (shouldRotate) fs.renameSync(target, bak);
    }
    fs.renameSync(temp, target);
  } catch (error) {
    try {
      if (fs.existsSync(temp)) fs.rmSync(temp, { force: true });
    } catch {
      /* ignore cleanup error */
    }
    if (error && error.code === "ENOSPC") {
      throw Object.assign(
        new Error(`Disk is full (ENOSPC) while saving ${path.basename(target)}. Free up disk space; your previous save was left untouched.`),
        { code: "ENOSPC", cause: error },
      );
    }
    throw error;
  }
}

function readCandidate(filePath, valid) {
  let text;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return { exists: false, ok: false };
    throw Object.assign(
      new Error(`Kraken could not read ${path.basename(filePath)} (${error?.code ?? error}); close whatever has it open and try again.`),
      { code: error?.code, ioError: true, cause: error },
    );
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
  throw Object.assign(
    new Error(path.join(dir, fileName) + " is damaged and has no good copy matching a saved campaign; nothing was changed."),
    { damaged: true },
  );
}

// Resolve canonical state.json + records.json bytes when a campaign has an interrupted
// staged generation (records.gN.json), fallback to .bak, or an un-checkpointed journal.
// Returns null if the campaign has no save files yet or is already canonical on disk.
function canonicalSnapshotFiles(file, id) {
  const dir = folder(file, id);
  const hasAny = ["state.json", "state.json.bak", "records.json", "records.json.bak"].some((n) => fs.existsSync(path.join(dir, n)));
  if (!hasAny) return null;
  const state = readState(file, id);
  if (!needsCheckpoint(file, id, state)) return null;
  const { records: rows, _recordsFile: _staged, [recovery]: _rec, [journal.replayed]: _rep, ...rest } = state;
  const files = {};
  let recordsHash = typeof rest._recordsHash === "string" ? rest._recordsHash : "";
  if (Array.isArray(rows)) {
    const recordsJson = JSON.stringify(rows);
    recordsHash = hashText(recordsJson);
    files["records.json"] = Buffer.from(recordsJson, "utf8");
  }
  const cleanState = {
    ...rest,
    ...(recordsHash ? { _recordsHash: recordsHash } : {}),
  };
  files["state.json"] = Buffer.from(JSON.stringify(cleanState), "utf8");
  return files;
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
  // Always read the on-disk state.json generation so a prior Step-3 rename failure never reuses an in-use staging file.
  const existing = readCandidate(statePath, isStateDoc);
  if (existing.ok) {
    if (Number.isInteger(existing.value._gen)) prevGen = Math.max(prevGen, existing.value._gen);
    if (!writingRecords && !recordsHash && typeof existing.value._recordsHash === "string") recordsHash = existing.value._recordsHash;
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
  let canonical = null;
  try {
    canonical = canonicalSnapshotFiles(file, found.id);
  } catch {
    /* keep raw copy behavior if live state is damaged */
  }
  const destDir = folder(file, copy.id);
  copyFolder(folder(file, found.id), destDir, (entryName) => scratch(entryName) || Boolean(canonical && (entryName === "state.json" || entryName === "records.json" || entryName === journal.name)));
  if (canonical) {
    fs.mkdirSync(destDir, { recursive: true });
    for (const [entryName, bytes] of Object.entries(canonical)) {
      writeAtomic(path.join(destDir, entryName), bytes, { backup: false });
    }
  }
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
  let canonical = null;
  try {
    canonical = canonicalSnapshotFiles(file, found.id);
  } catch {
    /* keep raw zip behavior if live state is damaged */
  }
  const entries = { "campaign.json": Buffer.from(JSON.stringify({ kraken: "campaign", version: 1, ...found }, null, 1)) };
  const add = (from, prefix, skipCanonical = false) => {
    if (!fs.existsSync(from)) return;
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      if (scratch(entry.name)) continue;
      if (skipCanonical && canonical && (entry.name === "state.json" || entry.name === "records.json" || entry.name === journal.name)) continue;
      const source = path.join(from, entry.name);
      if (entry.isDirectory()) add(source, `${prefix}${entry.name}/`, false);
      else if (entry.isFile()) entries[`${prefix}${entry.name}`] = fs.readFileSync(source);
    }
  };
  add(folder(file, found.id), "campaign/", true);
  if (canonical) {
    for (const [entryName, bytes] of Object.entries(canonical)) {
      entries[`campaign/${entryName}`] = bytes;
    }
  }
  add(picturesFolder(file, found.id), "studio/");
  // Its own maps (Documents/Maelstrom VTT/Campaigns/<name>), which its image records name by file.
  if (input?.maps) add(String(input.maps), "maps/");
  const bytes = Buffer.from(zipSync(entries, { level: 6 }));
  const target = String(input?.path ?? "");
  if (!target) throw new Error("Where should the .zip go?");
  writeAtomic(target, bytes, { backup: false });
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
// in <campaign>/backups/<time>-<why>/ with a SHA-256 manifest.json; the newest ten automatic copies are kept.
const KEEP_BACKUPS = 10;
const BACKUP_FILES = ["state.json", "records.json", "bundle.zip", journal.name];
function backupsFolder(file, id) {
  return path.join(folder(file, id), "backups");
}

// Stat-keyed verification cache so listing backups never synchronously re-hashes 100+ MiB of unchanged bundles.
// Explicit verifyBackup() and pre-restore checks pass { force: true } to re-read and re-hash from disk.
const backupVerifyCache = new Map();
function backupDirFingerprint(dir) {
  const parts = [];
  const statTag = (name) => {
    const target = path.join(dir, name);
    try {
      const s = fs.statSync(target);
      return `${name}:${s.size}:${Math.round(s.mtimeMs)}:${s.ino}`;
    } catch {
      return `${name}:missing`;
    }
  };
  parts.push(statTag("manifest.json"));
  const manifestPath = path.join(dir, "manifest.json");
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (isPlainObject(manifest?.files)) {
        for (const name of Object.keys(manifest.files)) parts.push(statTag(name));
      }
    } catch {
      parts.push("manifest:invalid");
    }
  }
  for (const name of BACKUP_FILES) parts.push(statTag(name));
  return parts.join("|");
}

// Verify a single backup folder's integrity (manifest SHA-256 checksums for core + media + JSON structure + records hash + journal).
function verifyBackupDir(dir, id = path.basename(dir), { force = false } = {}) {
  const resolvedDir = path.resolve(dir);
  const fp = backupDirFingerprint(resolvedDir);
  if (!force) {
    const cached = backupVerifyCache.get(resolvedDir);
    if (cached && cached.fp === fp) return { ...cached.result, id };
  }
  const issues = [];
  let hasManifest = false;
  let appVersion = "";
  let manifestVersion = 0;
  let stateReadable = false;
  let recordsReadable = false;
  const manifestPath = path.join(dir, "manifest.json");
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (!isPlainObject(manifest) || !isPlainObject(manifest.files)) {
        issues.push("manifest.json has invalid structure");
      } else {
        hasManifest = true;
        manifestVersion = Number(manifest.version) || 1;
        appVersion = typeof manifest.appVersion === "string" ? manifest.appVersion : "";
        for (const [name, meta] of Object.entries(manifest.files)) {
          const target = path.resolve(dir, name);
          if (!target.startsWith(resolvedDir + path.sep)) {
            issues.push(`invalid manifest path ${name}`);
            continue;
          }
          if (!fs.existsSync(target)) {
            issues.push(`missing file ${name}`);
            continue;
          }
          const stat = fs.statSync(target);
          if (Number.isFinite(meta?.bytes) && stat.size !== meta.bytes) {
            issues.push(`${name} size mismatch (${stat.size} vs ${meta.bytes})`);
            continue;
          }
          if (typeof meta?.sha256 === "string" && sha256File(target) !== meta.sha256) {
            issues.push(`${name} checksum mismatch (corrupted bytes)`);
          }
        }
      }
    } catch {
      issues.push("manifest.json is corrupted JSON");
    }
  }
  const statePath = path.join(dir, "state.json");
  const recordsPath = path.join(dir, "records.json");
  let stateDoc = null;
  if (fs.existsSync(statePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
      if (!isStateDoc(parsed)) issues.push("state.json is not a valid campaign state");
      else {
        stateDoc = parsed;
        stateReadable = true;
      }
    } catch {
      issues.push("state.json is corrupted JSON");
    }
  } else if (!fs.existsSync(recordsPath)) {
    issues.push("backup contains neither state.json nor records.json");
  }
  if (fs.existsSync(recordsPath)) {
    try {
      const raw = fs.readFileSync(recordsPath, "utf8");
      const parsed = JSON.parse(raw);
      if (!isRecordsDoc(parsed)) issues.push("records.json is not a valid records list");
      else {
        recordsReadable = true;
        if (stateDoc?._recordsHash && hashText(raw) !== stateDoc._recordsHash) {
          issues.push("records.json does not match state.json generation hash");
        }
      }
    } catch {
      issues.push("records.json is corrupted JSON");
    }
  } else if (stateDoc?._recordsHash && !Array.isArray(stateDoc.records)) {
    issues.push("records.json is missing for state.json generation");
  } else if (stateReadable) {
    recordsReadable = true;
  }
  if (stateDoc && fs.existsSync(path.join(dir, journal.name))) {
    try {
      journal.recover(dir, structuredClone(stateDoc));
    } catch (error) {
      issues.push(error instanceof Error ? error.message : "changes.journal is corrupted");
    }
  }
  const salvageable = stateReadable && recordsReadable;
  const result = {
    id,
    ok: issues.length === 0,
    integrity: issues.length === 0 ? "ok" : "corrupted",
    verified: hasManifest && issues.length === 0,
    manifestVersion,
    salvageable,
    appVersion,
    issues,
  };
  if (backupVerifyCache.size > 500) backupVerifyCache.clear();
  backupVerifyCache.set(resolvedDir, { fp, result });
  return result;
}

function verifyBackup(file, id, backupId) {
  const found = find(read(file), id);
  const safeId = path.basename(String(backupId ?? ""));
  const dir = path.join(backupsFolder(file, found.id), safeId);
  if (!safeId || !fs.existsSync(dir)) throw new Error("No such backup.");
  return verifyBackupDir(dir, safeId, { force: true });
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
      const entryDir = path.join(dir, entry.name);
      const files = BACKUP_FILES.filter((name) => fs.existsSync(path.join(entryDir, name)));
      const bytes = files.reduce((sum, name) => sum + fs.statSync(path.join(entryDir, name)).size, 0);
      // The GM's own name for it ("Before the dragon"), when they gave one.
      let label = "";
      try {
        label = fs.readFileSync(path.join(entryDir, "label.txt"), "utf8").trim().slice(0, 80);
      } catch {
        /* none */
      }
      const check = verifyBackupDir(entryDir, entry.name);
      return {
        id: entry.name,
        at: Number(at),
        reason: why.join("-"),
        files,
        bytes,
        integrity: check.integrity,
        verified: check.verified,
        salvageable: check.salvageable,
        ...(check.appVersion ? { appVersion: check.appVersion } : {}),
        ...(check.issues.length ? { issues: check.issues } : {}),
        ...(label ? { label } : {}),
      };
    })
    .sort((a, b) => b.at - a.at);
}
function backup(file, input) {
  const found = find(read(file), input?.id);
  const source = folder(file, found.id);
  const present = BACKUP_FILES.filter((name) => fs.existsSync(path.join(source, name)));
  const hasAnyState = present.length > 0 || fs.existsSync(path.join(source, "state.json.bak"));
  if (!hasAnyState) return null;
  let canonical = null;
  try {
    canonical = canonicalSnapshotFiles(file, found.id);
  } catch {
    /* fall back to raw files if live state cannot be canonicalized */
  }
  const reason = String(input?.reason ?? "manual").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 20) || "manual";
  let at = Date.now();
  while (fs.existsSync(path.join(backupsFolder(file, found.id), `${at}-${reason}`))) at += 1;
  const dir = path.join(backupsFolder(file, found.id), `${at}-${reason}`);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const label = clean(input?.label, 80);
    if (label) fs.writeFileSync(path.join(dir, "label.txt"), label);
    const manifestFiles = {};
    const namesToWrite = new Set(present);
    if (canonical) {
      for (const key of Object.keys(canonical)) namesToWrite.add(key);
      namesToWrite.delete(journal.name);
    }
    for (const name of namesToWrite) {
      const from = path.join(source, name);
      const to = path.join(dir, name);
      if (canonical && canonical[name]) {
        writeAtomic(to, canonical[name], { backup: false });
      } else if (name === "bundle.zip") {
        // bundle.zip is written atomically as a new file on every change, so a hard link keeps its bytes free.
        try {
          fs.linkSync(from, to);
        } catch {
          fs.copyFileSync(from, to);
        }
      } else {
        fs.copyFileSync(from, to);
      }
      manifestFiles[name] = { bytes: fs.statSync(to).size, sha256: sha256File(to) };
    }
    // Map Studio's painted pictures go too (pictures/; an empty one means "none").
    // Copy mutable image files independently so external in-place edits can never corrupt a snapshot.
    const pictures = picturesFolder(file, found.id);
    fs.mkdirSync(path.join(dir, "pictures"), { recursive: true });
    if (fs.existsSync(pictures)) {
      for (const entry of fs.readdirSync(pictures, { withFileTypes: true })) {
        if (!entry.isFile() || scratch(entry.name)) continue;
        const from = path.join(pictures, entry.name);
        const to = path.join(dir, "pictures", entry.name);
        fs.copyFileSync(from, to);
        const rel = `pictures/${entry.name}`;
        manifestFiles[rel] = { bytes: fs.statSync(to).size, sha256: sha256File(to) };
      }
    }
    // The campaign's own folders beside it (Maps and Assets): copied independently and checksummed in manifest.json.
    for (const [name, src] of Object.entries(input?.also ?? {})) {
      if (!src || !fs.existsSync(src)) continue;
      const walk = (from, to, relPrefix) => {
        fs.mkdirSync(to, { recursive: true });
        for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
          if (scratch(entry.name)) continue;
          const nextFrom = path.join(from, entry.name);
          const nextTo = path.join(to, entry.name);
          const nextRel = `${relPrefix}/${entry.name}`;
          if (entry.isDirectory()) walk(nextFrom, nextTo, nextRel);
          else if (entry.isFile()) {
            fs.copyFileSync(nextFrom, nextTo);
            manifestFiles[nextRel] = { bytes: fs.statSync(nextTo).size, sha256: sha256File(nextTo) };
          }
        }
      };
      walk(src, path.join(dir, "own", name), `own/${name}`);
    }
    // Publish manifest.json LAST so an interrupted backup is never treated as verified.
    writeAtomic(
      path.join(dir, "manifest.json"),
      JSON.stringify({ version: 2, at, reason, ...(APP_VERSION ? { appVersion: APP_VERSION } : {}), files: manifestFiles }, null, 1),
      { backup: false },
    );
  } catch (error) {
    // Never leave a half-written backup folder behind on ENOSPC or I/O error.
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    throw error;
  }
  // Only a scheduled or starting backup applies the hosted campaign's
  // retention policy. Prune by directory timestamp metadata without re-verifying every sibling bundle.
  if (reason === "play" || reason === "hourly") {
    const count = Number.isInteger(input?.retention) && input.retention >= 1 ? input.retention : KEEP_BACKUPS;
    const bRoot = backupsFolder(file, found.id);
    const automatic = fs
      .readdirSync(bRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d{13}-[a-z-]+$/.test(entry.name))
      .map((entry) => {
        const [stamp, ...why] = entry.name.split("-");
        return { id: entry.name, at: Number(stamp), reason: why.join("-") };
      })
      .filter((item) => item.reason !== "manual" && item.reason !== "pre-upgrade")
      .sort((a, b) => b.at - a.at);
    for (const old of automatic.slice(count)) {
      const oldPath = path.join(bRoot, old.id);
      backupVerifyCache.delete(path.resolve(oldPath));
      fs.rmSync(oldPath, { recursive: true, force: true });
    }
  }
  const createdId = `${at}-${reason}`;
  const files = BACKUP_FILES.filter((name) => fs.existsSync(path.join(dir, name)));
  const bytes = files.reduce((sum, name) => sum + fs.statSync(path.join(dir, name)).size, 0);
  let label = "";
  try {
    label = fs.readFileSync(path.join(dir, "label.txt"), "utf8").trim().slice(0, 80);
  } catch {
    /* none */
  }
  const check = verifyBackupDir(dir, createdId);
  return {
    id: createdId,
    at,
    reason,
    files,
    bytes,
    integrity: check.integrity,
    verified: check.verified,
    salvageable: check.salvageable,
    ...(check.appVersion ? { appVersion: check.appVersion } : {}),
    ...(check.issues.length ? { issues: check.issues } : {}),
    ...(label ? { label } : {}),
  };
}

// Quarantine damaged live files into <campaign>/damaged-<ts>/ so nothing is ever lost during disaster recovery.
// When strict is true (the default), any copy failure aborts and cleans up the partial folder rather than proceeding.
function quarantineDamaged(dir, { strict = true, also = null, pictures = "" } = {}) {
  let at = Date.now();
  while (fs.existsSync(path.join(dir, `damaged-${at}`))) at += 1;
  const stamp = `damaged-${at}`;
  const out = path.join(dir, stamp);
  fs.mkdirSync(out, { recursive: true });
  try {
    for (const name of fs.readdirSync(dir)) {
      if (name === "backups" || name.startsWith("damaged-") || name === "hosting.lock") continue;
      const src = path.join(dir, name);
      const stat = fs.statSync(src);
      if (stat.isFile()) {
        fs.copyFileSync(src, path.join(out, name));
      } else if (stat.isDirectory()) {
        copyFolder(src, path.join(out, name));
      }
    }
    if (pictures && fs.existsSync(pictures)) {
      copyFolder(pictures, path.join(out, "pictures"));
    }
    for (const [name, src] of Object.entries(also ?? {})) {
      if (src && fs.existsSync(src)) copyFolder(src, path.join(out, "own", name));
    }
  } catch (error) {
    if (strict) {
      try { fs.rmSync(out, { recursive: true, force: true }); } catch { /* ignore */ }
      throw Object.assign(
        new Error(`Could not quarantine existing campaign files before recovery (${error?.message ?? error}). Live files were left untouched.`),
        { code: error?.code, ioError: true, cause: error },
      );
    }
  }
  return stamp;
}

// Replace a live directory transactionally via a verified sibling staging folder.
// If copying fails, the live folder is never removed or modified.
function replaceDirTransactionally(srcDir, liveDir) {
  const parent = path.dirname(liveDir);
  const base = path.basename(liveDir);
  fs.mkdirSync(parent, { recursive: true });
  const nonce = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const stageDir = path.join(parent, `.${base}.restore-stage-${nonce}`);
  const oldDir = path.join(parent, `.${base}.restore-old-${nonce}`);
  try {
    fs.mkdirSync(stageDir, { recursive: true });
    copyFolder(srcDir, stageDir);
  } catch (error) {
    try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { /* ignore */ }
    throw error;
  }
  const hadLive = fs.existsSync(liveDir);
  try {
    if (hadLive) fs.renameSync(liveDir, oldDir);
    fs.renameSync(stageDir, liveDir);
  } catch (error) {
    try {
      if (!fs.existsSync(liveDir) && fs.existsSync(oldDir)) fs.renameSync(oldDir, liveDir);
    } catch { /* ignore rollback error */ }
    try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { /* ignore */ }
    throw error;
  }
  if (hadLive) {
    try { fs.rmSync(oldDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// A backup put back: verified FIRST so a corrupted backup can never overwrite a live campaign;
// what is there now is backed up first ("before-restore"), so a restore can be undone.
function restore(file, input) {
  const found = find(read(file), input?.id);
  const safeId = path.basename(String(input?.backup ?? ""));
  const chosen = backups(file, { id: found.id }).find((item) => item.id === safeId);
  if (!chosen) throw new Error("No such backup.");
  const dir = path.join(backupsFolder(file, found.id), chosen.id);
  const recheck = verifyBackupDir(dir, chosen.id, { force: true });
  if (!recheck.ok) {
    const label = chosen.label || chosen.id;
    throw new Error(`Cannot restore backup "${label}" because it failed integrity verification (${(recheck.issues || []).join("; ")}). Your current campaign files were left untouched.`);
  }
  const target = folder(file, found.id);
  // Preserve current live campaign BEFORE touching a single live file.
  // Never confuse a transient I/O or backup-copy failure with damaged campaign data.
  if (input?.skipBeforeRestore !== true && fs.existsSync(target)) {
    let liveHealthy = false;
    try {
      readState(file, found.id);
      liveHealthy = true;
    } catch (readErr) {
      if (readErr?.ioError || (!readErr?.damaged && readErr?.code && readErr.code !== "ENOENT")) {
        throw new Error(`Cannot read current campaign before restore (${readErr.message}). Your current campaign files were left untouched.`);
      }
    }
    if (liveHealthy) {
      let safety = null;
      try {
        safety = backup(file, { id: found.id, reason: "before-restore", also: input?.also });
      } catch (backupErr) {
        throw new Error(`Cannot create safety backup before restore (${backupErr instanceof Error ? backupErr.message : backupErr}). Your current campaign files were left untouched.`);
      }
      if (!safety || safety.integrity !== "ok") {
        throw new Error("Safety backup before restore could not be verified. Your current campaign files were left untouched.");
      }
    } else {
      quarantineDamaged(target, { strict: true, also: input?.also, pictures: picturesFolder(file, found.id) });
    }
  }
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
    replaceDirTransactionally(pictures, picturesFolder(file, found.id));
  }
  // The campaign's own folders as they were (a backup from before they were kept leaves today's alone).
  for (const [name, live] of Object.entries(input?.also ?? {})) {
    const kept = path.join(dir, "own", name);
    if (!live || !fs.existsSync(kept)) continue;
    replaceDirTransactionally(kept, live);
  }
  return { restored: chosen, campaign: found.name };
}

// Automatic disaster recovery: when primary + .bak saves are both damaged, preserve the damaged files
// under damaged-<ts>/ and restore the newest verified intact backup with a plain-English explanation.
function recoverFromBackup(file, id, { also, cause = "" } = {}) {
  const found = find(read(file), id);
  const all = backups(file, { id: found.id });
  const skipped = all.filter((item) => item.integrity !== "ok");
  // Prefer checksum-verified snapshots over unverified legacy backups.
  const best = all.find((item) => item.integrity === "ok" && item.verified) ?? all.find((item) => item.integrity === "ok") ?? null;
  if (!best) {
    return {
      ok: false,
      skippedCorrupted: skipped.length,
      explanation: skipped.length
        ? `Primary campaign files are damaged and all ${skipped.length} backup(s) failed integrity verification. Damaged files were left untouched.`
        : "Primary campaign files are damaged and no verified backups exist. Damaged files were left untouched.",
    };
  }
  const target = folder(file, found.id);
  const quarantined = fs.existsSync(target) ? quarantineDamaged(target, { strict: true, also, pictures: picturesFolder(file, found.id) }) : "";
  restore(file, { id: found.id, backup: best.id, also, skipBeforeRestore: true });
  const whenStr = new Date(best.at).toLocaleString();
  const labelPart = best.label ? `"${best.label}" (${whenStr})` : `${whenStr}`;
  const kindPart = best.verified ? "verified backup" : "legacy unverified backup";
  const skippedPart = skipped.length ? ` Skipped ${skipped.length} corrupted backup(s).` : "";
  const explanation = `Primary campaign save was damaged${cause ? ` (${cause})` : ""}. Maelstrom preserved the damaged files in ${quarantined || "the campaign folder"} and automatically recovered from ${kindPart} ${labelPart}.${skippedPart}`;
  return { ok: true, backup: best, quarantined, skippedCorrupted: skipped.length, explanation };
}

module.exports = { needsCheckpoint, folderKey, read, create, touch, setRuleset, exists, readState, writeState, readBundle, writeBundle, removeBundle, folder, picturesFolder, copyFolder, rename, duplicate, remove, exportZip, importZip, backups, backup, verifyBackup, verifyBackupDir, restore, recoverFromBackup, isStateDoc, isRecordsDoc };
