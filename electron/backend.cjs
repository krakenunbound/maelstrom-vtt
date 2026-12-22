// Kraken's backend: everything the GM's app does that is not its window — the
// table server (players, maps, chat, dice), the campaigns and their saving,
// the libraries (art, decals, sounds, books), the agent bridge and the DM
// assistant. It runs in a process of its own (Electron's utility process), so
// nothing it does, however heavy (a module unpacked, a big map read), can
// freeze the window: the window's process only draws and forwards.
//
// The window's process (main.cjs) calls in with { type: "call", id, name, args }
// and is answered { type: "result", id, ok, value | error }. This process asks
// the window's process for what only it can do (the window, a dialog's file,
// the assistant's key) with { type: "ask", id, op, payload }, answered
// { type: "answer", id, ok, value | error }; and tells it of events
// ({ type: "event", channel, payload }: the assistant's progress).
const fs = require("fs");
const https = require("https");
const path = require("path");
const { createTableServer, eachAddress } = require("./tableServer.cjs");
const { createArtLibrary, defaultRoots } = require("./artLibrary.cjs");
const campaignAssets = require("./campaignAssets.cjs");
const { createDecalLibrary } = require("./decals.cjs");
const { createSoundLibrary } = require("./sounds.cjs");
const { createBookShelf } = require("./books.cjs");
const { fgDataFolder, fgDataFolderInfo, setFgDataFolder } = require("./importers/fgModule.cjs");
const packs = require("./packs.cjs");
const campaigns = require("./campaigns.cjs");
const { openPort } = require("./portMapping.cjs");
const lobby = require("./lobby.cjs");
const relayClient = require("./relayClient.cjs");
const { startAgentServer } = require("./agent/mcpServer.cjs");
const assistantModule = require("./assistant.cjs");

const port = process.parentPort;
const USER_DATA = process.env.KRAKEN_USER_DATA;
const APP_DIR = path.join(__dirname, "..");
const VERSION = process.env.KRAKEN_VERSION || "0.0.0";
if (!USER_DATA) throw new Error("The backend needs KRAKEN_USER_DATA.");
// What goes wrong in this process is kept in <userData>/logs/backend.log (Settings > Open logs).
const backendLog = require("./logFile.cjs").createLog(path.join(USER_DATA, "logs"), "backend");
// Persistent human-readable conversion log for every FG / Foundry / Roll20 / .kpack import (<userData>/logs/conversions.log).
const conversionLog = require("./logFile.cjs").createLog(path.join(USER_DATA, "logs"), "conversions");
backendLog.capture();
// Something no handler caught: logged (capture's monitor), the hosted campaign saved, and the table goes on.
process.on("uncaughtException", (error) => {
  console.error("uncaught", error);
  try {
    if (typeof flushCampaign === "function") flushCampaign();
  } catch {
    /* saving is best-effort here */
  }
});
process.on("unhandledRejection", (error) => console.error("unhandled rejection", error));

// --- Asking the window's process -------------------------------------------
let asked = 0;
const asks = new Map();
function ask(op, payload, timeout = 60000) {
  const id = ++asked;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      asks.delete(id);
      reject(new Error("The app window did not answer."));
    }, timeout + 2000);
    asks.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    port.postMessage({ type: "ask", id, op, payload, timeout });
  });
}
const emit = (channel, payload) => port.postMessage({ type: "event", channel, payload });

function campaignFile() {
  return path.join(USER_DATA, "campaigns.json");
}

let networkCache = { at: 0, v4: [], v6: [], externalV4: "", externalV6: "" };
function fetchText(url) {
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: 2500 }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve(res.statusCode === 200 ? Buffer.concat(chunks).toString("utf8").trim() : ""));
    });
    req.on("error", () => resolve(""));
    req.on("timeout", () => {
      req.destroy();
      resolve("");
    });
  });
}
function ipv4(value) {
  if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) return "";
  return value.split(".").map(Number).every((part) => part <= 255) ? value : "";
}
function ipv6(value) {
  return /^[0-9a-f:]+$/i.test(value) && value.includes(":") ? value : "";
}
async function networkSnapshot() {
  const local = eachAddress();
  if (Date.now() - networkCache.at < 60000 && networkCache.v4.join() === local.v4.join()) return { ...networkCache, v4: local.v4, v6: local.v6 };
  const [externalV4, externalV6] = await Promise.all([fetchText("https://api.ipify.org"), fetchText("https://api6.ipify.org")]);
  networkCache = { at: Date.now(), v4: local.v4, v6: local.v6, externalV4: ipv4(externalV4), externalV6: ipv6(externalV6) };
  return networkCache;
}

let table = null;

// --- The libraries ------------------------------------------------------------
// Background decals: Kraken's own, the GM's assets folder (shared by every
// campaign; a picture the GM picks is copied in), and FG's decals.
let decalLibrary = null;
let wallpaperLibrary = null;
let gmIconLibrary = null;
let soundLibrary = null;
let bookShelf = null;
// The GM's books: the FG modules on this computer, read in place, and the
// GM's Kraken packs (Documents/Maelstrom VTT/Packs), which need no FG at all.
// A test's own shelf of modules (KRAKEN_BOOKS) has its own packs folder too, never the GM's.
if (!process.env.KRAKEN_PACKS && process.env.KRAKEN_BOOKS) process.env.KRAKEN_PACKS = path.join(USER_DATA, "packs");
function books() {
  // The GM's books are their packs (and those Maelstrom ships); FG's modules folder is read only to make packs from
  // (Modules > Packs), never put on the shelf by itself. A test's own shelf (KRAKEN_BOOKS) lists its modules.
  if (!bookShelf) bookShelf = createBookShelf({ folder: process.env.KRAKEN_BOOKS || (() => path.join(fgDataFolder(), "modules")), cache: path.join(USER_DATA, "books-index.json"), also: [packs.BUNDLED, path.join(APP_DIR, "games", "modules")], packsFolder: packs.packFolder(), modulesShown: Boolean(process.env.KRAKEN_BOOKS) });
  return bookShelf;
}

// Games defined by their books (shared/packgame, docs/pack-games.md): every pack with a game.json teaches Maelstrom
// its game, registered here (the campaign screen offers it, a table of it plays it). A definition that does not read
// is left out, with its reason in the log. Returns the definitions read.
function packGames() {
  const found = [];
  for (const info of books().list()) {
    if (!info.game) continue;
    try {
      const manifest = require("../shared/packgame/register.mjs").registerPackGame(info.game);
      found.push({ ...manifest.packGame, book: info.name });
    } catch (error) {
      console.error(`${info.name}: its game.json was not read: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return found;
}

// Kraken packs made from the GM's FG modules, one at a time in a worker
// thread: the books of a ruleset in Kraken's own files, to take to any
// computer. packsView: each FG module (of a ruleset, or all) and its pack.
const packJob = { queue: [], current: null, progress: null, made: [], failed: [] };
const FG_BACKUP = /\.bak[-.\w]*$|\.mod\.|_retired|backup/i;
function packsView({ ruleset = "" } = {}) {
  const files = books().files();
  // Kraken's own books (shipped, as packs) are not the GM's to make.
  const bundled = [path.join(APP_DIR, "games", "modules"), packs.BUNDLED].map((folder) => path.resolve(folder));
  const ours = (item) => bundled.some((folder) => path.resolve(item.file).startsWith(folder));
  const packsByName = new Map(files.filter((item) => item.pack && !ours(item)).map((item) => [item.name, item]));
  const modules = files.filter((item) => !item.pack && !FG_BACKUP.test(item.file) && !ours(item));
  const fits = (kraken) => !ruleset || kraken === ruleset || kraken === "Any";
  const rows = modules
    .map((item) => {
      const pack = packsByName.get(item.name);
      const kraken = packs.krakenRuleset(item.ruleset);
      return {
        id: item.id,
        name: item.name,
        title: item.title,
        category: item.category,
        ruleset: kraken,
        fgRuleset: item.ruleset,
        hasBook: item.hasBook,
        pack: pack ? { file: path.basename(pack.file), current: (pack.mtime ?? 0) + 1000 >= (item.mtime ?? 0) && packs.packCurrent(pack.file) } : null,
        state: packJob.current === item.id ? "making" : packJob.queue.includes(item.id) ? "waiting" : packJob.failed.find((failed) => failed.id === item.id) ? "failed" : "",
      };
    })
    .filter((row) => fits(row.ruleset));
  // Packs with no FG module here (made on another computer).
  const only = [...packsByName.values()].filter((pack) => !modules.some((item) => item.name === pack.name) && fits(pack.kraken)).map((pack) => ({ id: pack.id, name: pack.name, title: pack.title, category: pack.category, ruleset: pack.kraken, fgRuleset: pack.ruleset, hasBook: pack.hasBook, pack: { file: path.basename(pack.file), current: true }, state: "", packOnly: true }));
  return {
    folder: packs.packFolder(),
    books: [...rows, ...only].sort((a, b) => a.ruleset.localeCompare(b.ruleset) || a.title.localeCompare(b.title)),
    making: packJob.current ? { id: packJob.current, ...packJob.progress, waiting: packJob.queue.length } : null,
    made: packJob.made.slice(-20),
    failed: packJob.failed.slice(-20),
  };
}
function makePacks(ids) {
  const files = books().files();
  const wanted = (Array.isArray(ids) ? ids : [ids]).map(String);
  const queued = [];
  for (const id of wanted) {
    const found = files.find((item) => !item.pack && (item.id === id || item.name === id || item.title === id));
    let queueId = found?.id ?? "";
    if (!queueId) {
      // Also accept a direct path to any .mod file or unpacked FG module folder anywhere on disk.
      if (fs.existsSync(id)) {
        const stat = fs.statSync(id);
        const isUnpacked = stat.isDirectory() && fs.readdirSync(id).some((entry) => /^definition\.xml$/i.test(entry));
        const isMod = stat.isFile() && /\.mod$/i.test(id);
        if (!isUnpacked && !isMod) throw new Error(`"${id}" is not a Fantasy Grounds .mod file or unpacked module folder (no definition.xml).`);
        queueId = `fgpath:${path.resolve(id)}`;
      } else {
        throw new Error(`No module "${id}" on this computer.`);
      }
    }
    if (packJob.current === queueId || packJob.queue.includes(queueId)) continue;
    packJob.failed = packJob.failed.filter((failed) => failed.id !== queueId);
    packJob.queue.push(queueId);
    queued.push(queueId);
  }
  setImmediate(nextPack);
  return { queued, waiting: packJob.queue.length + (packJob.current ? 1 : 0) };
}
// Foundry VTT's own data folder (its modules: what the GM bought for Foundry), as Foundry keeps it on this
// computer: the folder the GM named in Settings (foundryDataFolder), else Foundry's own data path setting, else its
// default place (foundryData.cjs).
function foundryDataFolder() {
  return require("./foundryData.cjs").foundryDataFolder({ given: studioSettings().foundryDataFolder }).folder;
}
// The GM's Foundry modules that hold content (scenes, journals, actors, items, tables or an adventure), and
// whether each is a pack here already.
function foundryModulesView() {
  const folder = path.join(foundryDataFolder(), "modules");
  const made = new Map(books().files().filter((item) => item.pack).map((item) => [String(item.title ?? item.name).toLowerCase(), item]));
  const rows = [];
  let entries = [];
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    return { folder, modules: [] };
  }
  for (const entry of entries) {
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(folder, entry.name, "module.json"), "utf8"));
      const content = (manifest.packs ?? []).filter((pack) => ["Scene", "JournalEntry", "Actor", "Item", "RollTable", "Adventure"].includes(pack.type));
      if (!content.length) continue;
      const title = String(manifest.title ?? entry.name).replace(/\s*\|\s*The MAD Cartographer$/i, "").trim();
      const words = { Adventure: "an adventure", Scene: "maps", JournalEntry: "journals", Actor: "creatures", Item: "items", RollTable: "tables" };
      // What its pack could not bring over (skipped packs, playlists, links out...), from the pack's own manifest.
      const notes = require("./importers/foundryModule.cjs").reportLines(made.get(title.toLowerCase())?.foundryReport);
      rows.push({ id: entry.name, title, packs: [...new Set(content.map((pack) => words[pack.type]))], system: (manifest.relationships?.systems ?? [])[0]?.id ?? (manifest.packs ?? []).find((pack) => pack.system)?.system ?? "", made: made.has(title.toLowerCase()), notes, state: packJob.current === `foundry:${entry.name}` ? "making" : packJob.queue.includes(`foundry:${entry.name}`) ? "waiting" : "" });
    } catch {
      /* not a module Maelstrom can read */
    }
  }
  return { folder, modules: rows.sort((a, b) => a.title.localeCompare(b.title)) };
}
// Foundry modules made packs (one at a time, with the FG books, off the backend's thread): by id in Foundry's
// Data/modules, or a folder or .zip anywhere.
function makeFoundryPacks(ids) {
  const queued = [];
  for (const given of (Array.isArray(ids) ? ids : [ids]).map(String)) {
    const file = fs.existsSync(given) ? given : path.join(foundryDataFolder(), "modules", given);
    if (!fs.existsSync(file)) throw new Error(`No Foundry module "${given}" on this computer.`);
    const id = `foundry:${fs.existsSync(given) ? given : path.basename(file)}`;
    if (packJob.current === id || packJob.queue.includes(id)) continue;
    packJob.failed = packJob.failed.filter((failed) => failed.id !== id);
    packJob.queue.push(id);
    queued.push(id);
  }
  setImmediate(nextPack);
  return { queued, waiting: packJob.queue.length + (packJob.current ? 1 : 0) };
}
function nextPack() {
  if (packJob.current || packJob.queue.length === 0) return;
  const id = packJob.queue.shift();
  const foundry = id.startsWith("foundry:") ? id.slice(8) : null;
  const fgPath = id.startsWith("fgpath:") ? id.slice(7) : null;
  const found = foundry
    ? { file: fs.existsSync(foundry) ? foundry : path.join(foundryDataFolder(), "modules", foundry) }
    : fgPath
      ? (fs.existsSync(fgPath) ? { file: fgPath } : null)
      : books().files().find((item) => !item.pack && item.id === id);
  if (!found) return setImmediate(nextPack);
  packJob.current = id;
  packJob.progress = { done: 0, total: 0 };
  const { Worker } = require("worker_threads");
  const worker = new Worker(path.join(__dirname, "packWorker.cjs"), { workerData: { file: found.file, folder: packs.packFolder(), ...(foundry ? { foundry: found.file } : {}) } });
  const summarizeVerification = (check, extra = {}) => {
    if (!check && !extra.error) return null;
    const embedded = check?.embeddedReport ?? null;
    const healed = [];
    const healedText = (item) => (typeof item === "string" ? item : item?.note ? String(item.note) : item?.from && item?.to ? `Repaired ${item.from} -> ${item.to}` : String(item));
    if (Array.isArray(embedded?.xmlHealed)) healed.push(...embedded.xmlHealed.slice(0, 12).map(healedText));
    if (Array.isArray(embedded?.xmlRepairs)) healed.push(...embedded.xmlRepairs.slice(0, 12).map(healedText));
    if (Array.isArray(embedded?.repairs)) healed.push(...embedded.repairs.slice(0, 12).map(healedText));
    if (Array.isArray(embedded?.healed)) healed.push(...embedded.healed.slice(0, 12).map(healedText));
    if (Number(embedded?.mediaHealedCount) > 0) healed.push(`Resolved ${embedded.mediaHealedCount} case-mismatched media path${embedded.mediaHealedCount === 1 ? "" : "s"}.`);
    if (Number(embedded?.healedCount) > 0 && healed.length === 0) healed.push(`Auto-healed ${embedded.healedCount} XML / path issue${embedded.healedCount === 1 ? "" : "s"}.`);
    if (Number(embedded?.caseFixedMedia) > 0) healed.push(`Resolved ${embedded.caseFixedMedia} case-mismatched media path${embedded.caseFixedMedia === 1 ? "" : "s"}.`);
    return {
      status: check?.status || (extra.error ? "Blocked" : "Pass"),
      records: Number(check?.records) || 0,
      byType: check?.byType && typeof check.byType === "object" ? check.byType : {},
      mediaCount: Number(check?.mediaCount) || 0,
      navigation: Number(check?.navigation) || 0,
      archiveEntries: Number(check?.archiveEntries) || 0,
      missingMedia: Array.isArray(check?.missingMedia) ? check.missingMedia.length : Number(check?.missingMedia) || 0,
      ambiguousMedia: Array.isArray(check?.ambiguousMedia) ? check.ambiguousMedia.length : Number(check?.ambiguousMedia) || 0,
      emptyTables: Array.isArray(check?.emptyTables) ? check.emptyTables.length : Number(check?.emptyTables) || 0,
      brokenInternalLinks: Number(check?.brokenInternalLinks) || 0,
      brokenLinks: Array.isArray(check?.brokenLinks)
        ? check.brokenLinks.slice(0, 50).map((item) =>
            typeof item === "string"
              ? { from: "", target: item }
              : { from: String(item?.from ?? ""), target: String(item?.target ?? "") },
          )
        : [],
      externalDependencies: Array.isArray(check?.externalDependencies) ? check.externalDependencies.slice(0, 20) : [],
      healed: [...new Set(healed)].slice(0, 20),
      warnings: Array.isArray(check?.warnings) ? check.warnings.slice(0, 50) : [],
      errors: Array.isArray(check?.errors) ? check.errors.slice(0, 50) : extra.error ? [String(extra.error)] : [],
      file: extra.file || check?.file || "",
      skipped: Boolean(extra.skipped),
    };
  };
  let answered = false;
  const finish = (ok, value, failedMeta = null) => {
    if (answered) return;
    answered = true;
    if (ok) packJob.made.push({ id, ...value, at: Date.now() });
    else packJob.failed.push({ id, error: String(value), at: Date.now() });
    packJob.current = null;
    packJob.progress = null;
    books().refresh();
    if (packJob.queue.length === 0) contentRefresh();
    const check = ok ? value?.verification : failedMeta?.verification;
    const report = summarizeVerification(check, {
      file: ok ? value?.file : undefined,
      skipped: Boolean(ok && value?.skipped),
      error: ok ? undefined : String(value),
    });
    const logLevel = !ok ? "error" : report?.status === "Review" ? "warn" : "info";
    const typeCounts = Object.entries(report?.byType ?? {})
      .filter(([, n]) => Number(n) > 0)
      .map(([k, n]) => `${k}=${n}`)
      .join(", ");
    conversionLog.write(
      logLevel,
      `[${report?.status || (ok ? "Pass" : "Blocked")}] ${ok ? (value?.title || value?.name || id) : id}${value?.skipped ? " (up to date)" : ""} | source=${found.file}${report?.file ? ` | out=${report.file}` : ""} | records=${report?.records ?? 0}${typeCounts ? ` (${typeCounts})` : ""} | media=${report?.mediaCount ?? 0}${report?.warnings?.length ? ` | warnings: ${report.warnings.join(" ; ")}` : ""}${report?.errors?.length ? ` | errors: ${report.errors.join(" ; ")}` : ""}`,
    );
    emit("packs-event", {
      id,
      ok,
      name: ok ? value?.name : failedMeta?.name,
      title: ok ? value?.title : failedMeta?.title,
      ruleset: ok ? value?.ruleset : failedMeta?.ruleset,
      status: ok ? value?.status : "Blocked",
      skipped: Boolean(ok && value?.skipped),
      file: ok ? value?.file : undefined,
      warnings: report?.warnings ?? [],
      report,
      error: ok ? undefined : String(value),
    });
    setImmediate(nextPack);
  };
  worker.on("message", (message) => {
    if (message?.progress) packJob.progress = message.progress;
    else if (message?.ok) finish(true, message.made);
    else if (message && message.ok === false) finish(false, message.error, message);
  });
  worker.once("error", (error) => finish(false, error?.message ?? error));
  worker.once("exit", (code) => finish(false, `The pack maker stopped (${code}).`));
}
// The GM's sounds (one-shots, effects, ambience, music), shared by every campaign.
function sounds() {
  if (!soundLibrary) soundLibrary = createSoundLibrary({ folder: path.join(USER_DATA, "assets", "sounds"), builtin: path.join(APP_DIR, "sounds"), packs: require("./kfolders.cjs").folderOf("soundpacks") });
  return soundLibrary;
}
// Kraken's folders in Documents/Maelstrom VTT (kfolders.cjs), made with their
// guides before any library reads them; what the app's data folder held before is copied in.
const kraken = (() => {
  const folders = require("./kfolders.cjs");
  const legacy = { decals: path.join(USER_DATA, "assets", "decals"), wallpapers: path.join(USER_DATA, "assets", "wallpapers"), gmicons: path.join(USER_DATA, "assets", "gm-icons"), towers: path.join(USER_DATA, "assets", "towers") };
  return { ...folders, folderOf: (kind) => (folders.ready({ legacy }), folders.folderOf(kind)) };
})();
// The GM's chat pictures: the Kraken GM Icon set and the GM's own.
function gmIcons() {
  if (!gmIconLibrary) gmIconLibrary = createDecalLibrary({ folder: kraken.folderOf("gmicons"), builtin: path.join(APP_DIR, "dist", "gm-icons"), own: [] });
  return gmIconLibrary;
}
// The GM's own dice tower pictures (a tower look for the table), shared by every campaign.
let towerLibrary = null;
function towers() {
  if (!towerLibrary) {
    towerLibrary = createDecalLibrary({ folder: kraken.folderOf("towers"), builtin: path.join(APP_DIR, "dist", "towers"), own: [] });
    // A picture named "<name> lit" is <name>'s look when the tower is on (FG's dice tower on and off): not a look of its own.
    const list = towerLibrary.list.bind(towerLibrary);
    towerLibrary.list = () => list().filter((item) => !/ lit\.[a-z]+$/i.test(item.id));
  }
  return towerLibrary;
}
// Dice packs: more dice sets for every seat, from Documents/Maelstrom VTT/Dice.
let dicePackLibrary = null;
function dicePacks() {
  if (!dicePackLibrary) dicePackLibrary = require("./dicePacks.cjs").createDicePacks({ folder: kraken.folderOf("dice"), lookOf: require("./tableServer.cjs").diceLook });
  return dicePackLibrary;
}
// Players' accounts and everyone's own settings: one for every campaign this GM runs.
let accountStore = null;
let prefsStore = null;
function prefs() {
  if (!prefsStore) prefsStore = require("./prefs.cjs").createPrefsStore(path.join(USER_DATA, "prefs.json"), require("./tableServer.cjs").diceLook);
  return prefsStore;
}
function accounts() {
  if (!accountStore) accountStore = require("./accounts.cjs").createAccountStore(path.join(USER_DATA, "accounts.json"));
  return accountStore;
}
// Kraken's own portraits and tokens (a race and class set, round tokens made
// from them), in the assets folder beside the GM's FG collection; by race.
// The character art library shipped with the app (portrait and token pairs by race, class and gender;
// docs/character-art.md): beside the app's resources when installed, games/characters when run from the repository.
// KRAKEN_NO_ART_FOLDERS (tests): no art folders, as an installed copy has none (its art comes from the art packs).
function characterArtDir() {
  if (process.env.KRAKEN_NO_ART_FOLDERS) return "";
  const installed = process.resourcesPath ? path.join(process.resourcesPath, "characters") : "";
  return installed && fs.existsSync(path.join(installed, "manifest.json")) ? installed : path.join(APP_DIR, "games", "characters");
}
// Creature art shipped with the app (games/creatures: a portrait and token per creature, named after it; the GM's
// own 3.5e Monster Manual art): beside the app when installed, like the character art.
function creatureArtDir() {
  if (process.env.KRAKEN_NO_ART_FOLDERS) return path.join(USER_DATA, "no-creature-art");
  const installed = process.resourcesPath ? path.join(process.resourcesPath, "creatures") : "";
  return installed && fs.existsSync(installed) ? installed : path.join(APP_DIR, "games", "creatures");
}
function krakenArtRoots() {
  const assets = path.join(USER_DATA, "assets");
  return [
    { dir: path.join(assets, "portraits"), kind: "portrait", group: "Maelstrom", prefix: "kraken/portraits/" },
    { dir: path.join(assets, "tokens"), kind: "token", group: "Maelstrom", prefix: "kraken/tokens/" },
    // Kraken's own games' heroes, shipped with the app: a portrait and token
    // for each kin and class (Descending Darkness) and Origin and Path (Apeira
    // Astra), so a tester's new character has one with nothing else installed.
    { dir: path.join(APP_DIR, "games", "portraits"), kind: "portrait", group: "Maelstrom", prefix: "kraken-games/portraits/" },
    { dir: path.join(APP_DIR, "games", "tokens"), kind: "token", group: "Maelstrom", prefix: "kraken-games/tokens/" },
    { dir: path.join(creatureArtDir(), "portraits"), kind: "portrait", group: "Creatures", prefix: "creatures/portraits/" },
    { dir: path.join(creatureArtDir(), "tokens"), kind: "token", group: "Creatures", prefix: "creatures/tokens/" },
    // The GM's own, in Documents/Maelstrom VTT (Tokens, Tokens/Party, Portraits): every campaign's pickers.
    { dir: kraken.folderOf("tokens"), kind: "token", group: "My tokens", prefix: "mine/tokens/" },
    { dir: kraken.folderOf("portraits"), kind: "portrait", group: "My portraits", prefix: "mine/portraits/" },
  ];
}
// Image layers' pictures (map tiles): the GM's assets folder, shared by every
// campaign; a module's or bundle's pictures are copied in once, named by content.
let tileLibrary = null;
function tiles() {
  if (!tileLibrary) tileLibrary = createDecalLibrary({ folder: path.join(USER_DATA, "assets", "tiles"), own: [], hashNames: true });
  return tileLibrary;
}
// The GM's own choices that follow them into every campaign (the GM icon), on this computer.
function preferencesFile() {
  return path.join(USER_DATA, "preferences.json");
}
let prefsCache = null;
function preferences() {
  if (prefsCache) return prefsCache;
  try {
    prefsCache = JSON.parse(fs.readFileSync(preferencesFile(), "utf8")) ?? {};
  } catch {
    prefsCache = {};
  }
  return prefsCache;
}
function savePreference(key, value) {
  const next = { ...preferences(), [key]: value };
  try {
    // Whole or not at all: a crash mid-write never leaves half a file.
    const temp = `${preferencesFile()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(next));
    fs.renameSync(temp, preferencesFile());
    prefsCache = next;
  } catch {
    /* the campaign still has it */
  }
}
// The desktop's wallpapers (FG's desktop theme): Kraken's own, one per game, and the GM's own.
function wallpapers() {
  if (!wallpaperLibrary) wallpaperLibrary = createDecalLibrary({ folder: kraken.folderOf("wallpapers"), builtin: path.join(APP_DIR, "dist", "wallpapers"), own: [], named: true });
  return wallpaperLibrary;
}
function decals() {
  if (!decalLibrary) decalLibrary = createDecalLibrary({ folder: kraken.folderOf("decals"), builtin: path.join(APP_DIR, "dist", "decals"), fgData: () => fgDataFolder() });
  return decalLibrary;
}
const libraryOf = (kind) => (kind === "wallpaper" ? wallpapers() : kind === "gmicon" ? gmIcons() : kind === "tile" ? tiles() : kind === "tower" ? towers() : decals());

// --- The campaign being hosted --------------------------------------------------
const { createSaver } = require("./saving/saver.cjs");
let hosted = null;
function flushCampaign() {
  return hosted?.saver.checkpoint(true) ?? true;
}
function markDirtyFor(owned, kind, event) {
  if (!owned || hosted !== owned) return;
  if (kind === "options") {
    const icon = table?.agent?.options?.().gmIcon;
    if (typeof icon === "string" && icon !== preferences().gmIcon) savePreference("gmIcon", icon);
  }
  return owned.saver.change(kind, event);
}
function markDirty(kind, event) {
  return markDirtyFor(hosted, kind, event);
}
function closeCampaign(onlyOwned = null) {
  if (!hosted || (onlyOwned && hosted !== onlyOwned)) return;
  const current = hosted;
  hosted = null;
  current.saver.close();
  try {
    if (current.lock && Number(fs.readFileSync(current.lock, "utf8").split(" ")[0]) === process.pid) fs.rmSync(current.lock, { force: true });
  } catch {
    /* already gone */
  }
}
const { runBackupWorker } = require("./saving/backupWorker.cjs");
function backupCampaign(id, reason, retention) {
  try {
    return campaigns.backup(campaignFile(), { id, reason, retention, also: campaignOwnFolders(id) });
  } catch (error) {
    console.error("Could not back up the campaign", error);
    return null;
  }
}
function backupCampaignScheduled(id, retention, opts) {
  if (opts?.sync) return backupCampaign(id, "hourly", retention);
  return runBackupWorker({ file: campaignFile(), id, reason: "hourly", retention, also: campaignOwnFolders(id) }).catch(() => false);
}
function openCampaign(id) {
  closeCampaign();
  if (!id) return null;
  if (!campaigns.exists(campaignFile(), id)) throw new Error("That campaign is missing.");
  // One copy of the app hosts a campaign at a time (two would each save over the other): a lock file with this
  // process's id, in the campaign's folder while it is hosted; one left by a copy that is gone is taken over.
  const lock = path.join(campaigns.folder(campaignFile(), id), "hosting.lock");
  try {
    // "<pid> <boot time>": a lock from before the computer restarted is stale whatever its pid.
    const [holderText, bootText] = fs.readFileSync(lock, "utf8").split(" ");
    const holder = Number(holderText);
    const sameBoot = Math.abs(Number(bootText) - (Date.now() - require("os").uptime() * 1000)) < 120000;
    if (holder && holder !== process.pid && sameBoot) {
      let alive = false;
      try {
        process.kill(holder, 0);
        alive = true;
      } catch (error) {
        alive = error?.code === "EPERM";
      }
      if (alive) throw Object.assign(new Error("That campaign is open in another copy of Maelstrom VTT: close it there first."), { held: true });
    }
  } catch (error) {
    if (error?.held) throw error;
  }
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, `${process.pid} ${Math.round(Date.now() - require("os").uptime() * 1000)}`);
  try {
    const file = campaignFile();
    let state;
    let autoRecoveryNotice = "";
    try {
      state = campaigns.readState(file, id);
    } catch (readErr) {
      // Only trigger automatic disaster recovery for genuinely damaged data, never for transient I/O or lock errors.
      if (readErr?.ioError || (!readErr?.damaged && readErr?.code && readErr.code !== "ENOENT")) {
        throw readErr;
      }
      // Automatic disaster recovery: if primary + .bak saves are both damaged, preserve the damaged
      // files under damaged-<ts>/ and recover from the newest verified intact backup with a clear explanation.
      const recovered = campaigns.recoverFromBackup(file, id, {
        also: campaignOwnFolders(id),
        cause: readErr instanceof Error ? readErr.message : String(readErr),
      });
      if (!recovered.ok) {
        throw new Error(`${readErr instanceof Error ? readErr.message : readErr} ${recovered.explanation}`);
      }
      autoRecoveryNotice = recovered.explanation;
      console.warn("campaign auto-recovery:", autoRecoveryNotice);
      state = campaigns.readState(file, id);
    }
    // Pre-upgrade safety snapshot when opening a legacy pre-generation save for the first time.
    if (!state._gen && fs.existsSync(path.join(campaigns.folder(file, id), "state.json"))) {
      try {
        campaigns.backup(file, { id, reason: "pre-upgrade", label: "Before save-format upgrade", also: campaignOwnFolders(id) });
      } catch {
        /* non-fatal */
      }
    }
    const saver = createSaver({
      file, id, state, table: () => table,
      notify: error => emit("campaign-save-health", { id, error }),
      backup: (retention, opts) => backupCampaignScheduled(id, retention, opts),
      recoveryNotice: autoRecoveryNotice,
    });
    // Resolve torn appends and any interrupted record promotion before
    // letting a new session append or make its starting backup.
    if (campaigns.needsCheckpoint(file, id, state) && !saver.checkpoint(true)) {
      saver.dispose();
      throw new Error("Could not finish recovery. Check disk space and campaign folder permissions before hosting.");
    }
    hosted = { id, saver, lock, get state() { return saver.state; } };
    if (!backupCampaign(id, "play", saver.status().saving.retention)) saver.backupFailed();
    if (autoRecoveryNotice) emit("campaign-save-health", { id, error: autoRecoveryNotice });
    return saver.state;
  } catch (error) {
    fs.rmSync(lock, { force: true });
    throw error;
  }
}
// A campaign's ruleset is chosen before it is hosted (it decides its books).
function setCampaignRuleset(input) {
  if (hosted && hosted.id === String(input?.id ?? "")) throw new Error("Leave the table first: a campaign's ruleset is changed before it is hosted.");
  return campaigns.setRuleset(campaignFile(), input);
}
function requireHosted(id) {
  if (!hosted || hosted.id !== String(id ?? "")) throw new Error("That campaign is not being hosted.");
  return hosted;
}
// A new host call can arrive while old sockets are still draining. Wait for
// the same close so it cannot release the next table's saver, art or relay.
let hostEpoch = 0;
let closingTable = null;
function stopTable(bumpEpoch = true) {
  if (bumpEpoch) hostEpoch += 1;
  return closingTable ??= closeTable().finally(() => { closingTable = null; });
}
async function closeTable() {
  // stop() archives the chat synchronously. Capture that session metadata
  // before releasing the host and waiting for the sockets to close.
  const stopping = table?.stop();
  hosted?.saver.close();
  table = null;
  hostArt = null;
  await stopping;
  closeCampaign();
  bookShelf?.releaseBooks();
  require("./importers/fgModule.cjs").releaseModuleCaches();
  invite = null;
  // Off the Find a game list at once.
  const listed = listing;
  listing = null;
  if (listed) await listed.stop().catch(() => undefined);
  // Close the outbound cloud relay tunnel.
  const activeRelay = relay;
  relay = null;
  if (activeRelay) await activeRelay.stop().catch(() => undefined);
  // The port opened on the router is closed again.
  const mapping = portMapping;
  portMapping = null;
  if (mapping) await Promise.race([mapping.remove().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 3000))]);
}
// The port the router opened for this table (portMapping.cjs), and the invite links (the password in the #fragment,
// which a browser never sends to the server; the join page reads it).
let portMapping = null;
let invite = null;
// The table's listing on maelstromvtt.com's Find a game list (lobby.cjs), when the GM ticked it.
let listing = null;
// Outbound cloud relay tunnel (relayClient.cjs): internet hosting with zero port forwarding.
let relay = null;
function inviteFor({ port, password, lan, internet, relayUrl }) {
  const frag = password ? `#pw=${encodeURIComponent(password)}` : "";
  const link = (host) => `http://${host}:${port}/${frag}`;
  const internetLink = relayUrl ? `${relayUrl.replace(/\/+$/, "")}/${frag}` : internet ? link(internet) : "";
  return { internet: internetLink, lan: lan.map(link), local: link("127.0.0.1") };
}
function plain(error) {
  if (error && error.code === "EADDRINUSE") return "That port is already in use.";
  return error instanceof Error ? error.message : "Could not host.";
}
const bytesOf = (value) => (value == null ? Buffer.alloc(0) : Buffer.isBuffer(value) ? value : Buffer.from(value));

// Kraken Map Studio (studio/web, its server electron/studio/server.cjs): the
// map maker, started the first time its window opens, on 127.0.0.1 only. Its
// port stays the same from run to run (47821, else another), so its own saved
// tabs and autosave (kept by address in the window) are found again.
let studioServer = null;
// Where Map Studio's asset packs are (the GM's, set in Settings; nothing is
// assumed): Dungeondraft pack folders, and folders of art packs (.mod) beyond
// FG's modules folder. Kept in settings.json in the studio folder.
const STUDIO_SETTINGS = () => path.join(USER_DATA, "studio", "settings.json");
// The same file keeps the GM's Fantasy Grounds and Foundry data folders (Settings > Table & Tools; "" = found by
// itself): electron/studioSettings.cjs.
const studioSettingsLib = require("./studioSettings.cjs");
let studioSettingsCache = null;
function studioSettingsFile() {
  if (studioSettingsCache) return studioSettingsCache;
  try {
    studioSettingsCache = JSON.parse(fs.readFileSync(STUDIO_SETTINGS(), "utf8")) ?? {};
  } catch {
    studioSettingsCache = {};
  }
  return studioSettingsCache;
}
const studioSettings = () => studioSettingsLib.readSettings(studioSettingsFile());
// What Settings shows: the choices, the folders in use (and where they came from), and which are there.
function studioSettingsView() {
  const now = studioSettings();
  const fg = fgDataFolderInfo();
  // Foundry's: the GM's choice, else Foundry's own data path setting (Config/options.json), else its usual place.
  const foundry = require("./foundryData.cjs").foundryDataFolder({ given: now.foundryDataFolder });
  const all = [...now.dungeondraftFolders, ...now.packFolders, fg.folder, foundry.folder];
  return { ...now, fgData: { folder: fg.folder, from: fg.from }, foundryData: { folder: foundry.folder, from: foundry.from === "settings" ? "setting" : foundry.from }, found: Object.fromEntries(all.map((folder) => [folder, fs.existsSync(folder)])) };
}
function writeAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

// Changed by the GM: kept, and Map Studio's library read again with them.
// The Fantasy Grounds data folder: the books' modules folder, the decals' FG folders and Map Studio's FG art follow it.
async function setStudioSettings(input) {
  const now = studioSettings();
  // Whatever else the file keeps stays (foundryDataFolder was once dropped here).
  const next = studioSettingsLib.mergeSettings(studioSettingsFile(), input);
  writeAtomic(STUDIO_SETTINGS(), JSON.stringify(next, null, 1));
  studioSettingsCache = next;
  const fgChanged = next.fgDataFolder !== now.fgDataFolder;
  if (fgChanged) {
    setFgDataFolder(next.fgDataFolder);
    contentRefresh();
  }
  if (studioServer) {
    const studio = studioAssets();
    const { config } = studio;
    await studio.configure({ ...config, ddFolders: next.dungeondraftFolders, packFolders: next.packFolders, fgDataFolder: fgDataFolder() });
  }
  return studioSettingsView();
}
// The GM's Fantasy Grounds data folder, as they left it.
setFgDataFolder(studioSettings().fgDataFolder);
async function studioUrl() {
  if (!studioServer) {
    const { createStudioServer } = require("./studio/server.cjs");
    const options = {
      webRoot: path.join(APP_DIR, "studio", "web"),
      packsDir: path.join(APP_DIR, "studio", "packs"),
      examplesDir: path.join(APP_DIR, "studio", "examples"),
      dataDir: path.join(USER_DATA, "studio"),
      fgDataFolder: fgDataFolder(),
      // The GM's Dungeondraft asset folders: settings.json in the studio folder ({ "dungeondraftFolders": [...] }).
      ddFolders: studioSettings().dungeondraftFolders,
      packFolders: studioSettings().packFolders,
      // Maelstrom's art packs (Documents/Maelstrom VTT/Art Packs): those that carry map art join the library.
      artPacksDir: kraken.folderOf("artpacks"),
    };
    options.kraken = { open: studioOpen, save: studioSave, pick: studioPick, adopt: studioAdopt, floor: studioFloor, sounds: () => sounds().list("ambience") };
    studioServer = createStudioServer({ ...options, port: 47821 }).catch(() => createStudioServer({ ...options, port: 0 }));
    studioServer.catch(() => {
      studioServer = null;
    });
  }
  const server = await studioServer;
  return { url: server.url };
}

// An image opened in Map Studio from Kraken (its image window or the table):
// the master the GM has open now. Its picture (from the GM's window) goes into
// Map Studio's library; a token names it for the editor's page.
const bridge = () => require("./studio/krakenBridge.cjs");
const studioAssets = () => require("./studio/assets.cjs");
// A Map Studio session's master: the image open in the image window, or (scene) one of
// the campaign's own maps by its scene, whether it is open anywhere or not.
function openMaster(sceneId, scene = null) {
  if (!table || !hosted) throw new Error("Host the campaign first: Map Studio saves into its images.");
  if (scene) return table.agent.map.studioView(scene);
  const view = table.agent.map.studioView();
  if (!view || (sceneId && view.scene.id !== sceneId)) throw new Error("That image is no longer open in Maelstrom: open it again, then Map Studio.");
  return view;
}
async function studioOpenImage({ sceneId, name, picture }) {
  const { url } = await studioUrl();
  const view = openMaster(sceneId);
  const studio = studioAssets();
  await studio.whenReady();
  const asset = await studio.imageImport(Buffer.from(picture), String(name || view.scene.name || "Map picture"));
  const token = bridge().openSession({ sceneId: view.scene.id, name: String(name || view.scene.name || ""), pictureId: asset.id, size: { width: asset.width, height: asset.height }, campaignId: hosted.id });
  return { url: `${url}/?kraken=${token}` };
}
// Where Map Studio's Open dialogs start: the hosted campaign's own maps folder,
// Documents/Maelstrom VTT/Campaigns/<campaign>/Maps (made when first asked for);
// with no campaign hosted, Documents/Maelstrom VTT/Maps.
// Documents/Maelstrom VTT/Campaigns/<name> ("" when the name has no usable letters).
function campaignNamedFolder(campaignName) {
  const name = String(campaignName ?? "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").trim().slice(0, 80);
  return name ? path.join(kraken.root(), "Campaigns", name) : "";
}
// A campaign's own folders beside its save (its Maps and Assets), for its backups.
function campaignOwnFolders(id) {
  const found = campaigns.read(campaignFile()).find((item) => item.id === id);
  const named = campaignNamedFolder(found?.name);
  return named ? { maps: path.join(named, "Maps"), assets: path.join(named, "Assets") } : {};
}
function campaignMapsFolder() {
  const found = hosted ? campaigns.read(campaignFile()).find((item) => item.id === hosted.id) : null;
  const named = campaignNamedFolder(found?.name);
  kraken.ready?.();
  const folder = named ? path.join(named, "Maps") : path.join(kraken.root(), "Maps");
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}
// The campaign's own tokens and portraits (campaignAssets.cjs): Documents/Maelstrom VTT/Campaigns/<campaign>/Assets,
// beside its Maps; with no campaign, Documents/Maelstrom VTT/Assets.
let hostArt = null;
function campaignAssetsFolder(campaignId = hosted?.id) {
  const found = campaignId ? campaigns.read(campaignFile()).find((item) => item.id === campaignId) : null;
  const named = campaignNamedFolder(found?.name);
  return named ? path.join(named, "Assets") : path.join(kraken.root(), "Assets");
}
// A token or portrait of the GM's kept by the hosted campaign (dropped on its kind in Assets, or kraken_campaign_assets).
function campaignAssetAdd(kind, name, bytes) {
  if (!table || !hosted) throw new Error("Host the campaign first: its assets are kept in its own folder.");
  const made = campaignAssets.add(campaignAssetsFolder(), kind, name, bytes);
  // Read again now (the library looks at most every 30 seconds): the pickers list it at once.
  const id = hostArt?.idOf(made.path) ?? made.id;
  return { kind: made.kind, file: made.file, id };
}
// The campaign's assets by kind: tokens and portraits (art ids), and images (its own pictures, book "@own").
function campaignAssetList(kind) {
  if (!table || !hosted) throw new Error("Host the campaign first.");
  const kinds = kind ? [String(kind).toLowerCase()] : ["tokens", "portraits", "images"];
  const result = {};
  for (const which of kinds) {
    if (which === "images" || which === "image") {
      result.images = table.agent.records
        .list({ type: "image" })
        .filter((record) => record.data?.own && typeof record.data?.file === "string")
        .map((record) => ({ id: record.id, name: record.name, file: record.data.file, category: record.data.category || "Images", show: { book: "@own", file: record.data.file } }));
    } else {
      const which2 = which.endsWith("s") ? which : `${which}s`;
      result[which2] = campaignAssets.list(campaignAssetsFolder(), which2).map(({ file, id, name, video }) => ({ id, name, file, video }));
    }
  }
  return { folder: campaignAssetsFolder(), ...result };
}
// Map Studio asks for a file (a map picture, or a project): Maelstrom's own dialog,
// opened in that folder (a web page's file picker starts wherever it last was).
async function studioPick(kind) {
  const filters = kind === "project" ? [{ name: "Map Studio project or Universal VTT map", extensions: ["json", "zip", "dd2vtt", "df2vtt", "uvtt", "dungeondraft_map"] }] : [{ name: "Map picture", extensions: ["png", "jpg", "jpeg", "webp"] }];
  // The dialog is the app window's (this process has none); the GM may take their time.
  const file = await ask("pick", { title: kind === "project" ? "Open a project file" : "Open a map picture", defaultPath: campaignMapsFolder(), filters }, 30 * 60000);
  if (!file) return null;
  return { name: path.basename(file), bytes: fs.readFileSync(file), file };
}
// Map Studio opened a picture of the GM's: it becomes one of the campaign's own maps,
// as FG's: its file in the campaign's Maps folder, a record in Campaign > Images,
// opened in the image window, and Map Studio working on that one master (Save to
// Kraken, and its saves as it goes), so it is the same map wherever it is opened.
// A picture of the GM's kept by the campaign: its file in the campaign's Maps folder and a record in Images (the
// same picture keeps its file). A handout dropped on Images, or a map Map Studio opened.
function normalizePictureCategory(value) {
  const s = String(value ?? "").trim().toLowerCase();
  if (s === "map" || s === "maps") return "Maps";
  if (s === "handout" || s === "handouts") return "Handouts";
  if (s === "image" || s === "images" || s === "picture" || s === "pictures") return "Images";
  return "";
}
function ownPictureAdd({ name, bytes, category = "" }) {
  if (!table || !hosted) throw new Error("Not hosting.");
  const folder = campaignMapsFolder();
  const base = path.basename(String(name || "Map.png")).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
  const ext = (path.extname(base) || ".png").toLowerCase();
  const stem = path.basename(base, path.extname(base)).slice(0, 80) || "Map";
  // The same picture already there keeps its file (and so its master); another of the same name gets a number,
  // and so does one whose scene id another map already has (Keep.png and Keep.webp, Lower_Keep and Lower-Keep).
  const sceneOf = (name) => `own-${name.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;
  const others = fs.readdirSync(folder).filter((name) => /\.(png|jpe?g|webp)$/i.test(name));
  const taken = (name) => others.some((other) => other !== name && sceneOf(other) === sceneOf(name));
  let file = `${stem}${ext}`;
  for (let n = 2; (fs.existsSync(path.join(folder, file)) && !fs.readFileSync(path.join(folder, file)).equals(bytes)) || taken(file); n++) file = `${stem} (${n})${ext}`;
  if (!fs.existsSync(path.join(folder, file))) fs.writeFileSync(path.join(folder, file), bytes);
  const records = table.agent.records;
  const normCategory = normalizePictureCategory(category);
  const known = records.list({ type: "image" }).find((record) => record.data?.own && record.data?.file === file);
  const title = stem.replace(/[_-]+/g, " ").trim() || "Map";
  let record = known;
  if (record && normCategory && record.data?.category !== normCategory) {
    record = records.update(record.id, { data: { ...record.data, category: normCategory } }, table.agent.seat) ?? record;
  }
  if (!record) {
    record = records.create({ type: "image", name: title, visibility: "gm", data: { own: true, file, ...(normCategory ? { category: normCategory } : {}) } }, table.agent.seat);
  }
  return { file, record, sceneOf };
}
async function studioAdopt({ name, bytes }) {
  if (!table || !hosted) return null;
  const { file, record, sceneOf } = ownPictureAdd({ name, bytes, category: "Maps" });
  // Map Studio works on the map's master by its scene (as the table's /table/own-map names it):
  // nothing else opens (the image window shows it when the GM opens it from Images).
  const meta = await require("sharp")(bytes, { limitInputPixels: 200_000_000 }).metadata();
  const id = sceneOf(file);
  const grid = table.agent.map.gridOf(id);
  const scene = { id, name: record.name, width: meta.width, height: meta.height, padding: 0, grid };
  const { url } = await studioUrl();
  const studio = studioAssets();
  await studio.whenReady();
  const asset = await studio.imageImport(bytes, scene.name);
  const token = bridge().openSession({ sceneId: id, scene, name: scene.name, pictureId: asset.id, size: { width: asset.width, height: asset.height }, campaignId: hosted.id });
  return { url: `${url}/?kraken=${token}`, token, file, sceneId: id, record: record.id };
}
// A floor (or an encounter state) of a map with floors, opened from the map Map Studio works on: its own
// map in the campaign (Campaign > Images), made from its picture the first time, found by its file after.
async function studioFloor({ token, file, name, bytes }) {
  sameCampaign(bridge().session(token));
  const folder = campaignMapsFolder();
  const kept = file && !/[\\/]/.test(file) && fs.existsSync(path.join(folder, file)) ? fs.readFileSync(path.join(folder, file)) : null;
  const made = await studioAdopt(kept ? { name: file, bytes: kept } : { name: `${String(name || "Floor").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 70)}.webp`, bytes });
  if (!made) throw new Error("Host the campaign first: Map Studio saves into its images.");
  return { token: made.token, file: made.file, sceneId: made.sceneId };
}
// A Map Studio session works on the campaign it was opened from, and only while that one is hosted.
function sameCampaign(found) {
  if (!found) throw new Error("Open the image in Map Studio from Maelstrom again.");
  if (!hosted || !table || found.campaignId !== hosted.id) throw new Error("This Map Studio tab belongs to another campaign: open the image in Map Studio from the campaign being played.");
  return found;
}
async function studioOpen(token) {
  const found = sameCampaign(bridge().session(token));
  const view = openMaster(found.sceneId, found.scene ?? null);
  return { project: bridge().projectFor({ view, pictureId: found.pictureId, size: found.size, name: found.name }), kraken: { scene: view.scene.name, sceneId: view.scene.id } };
}
// Map Studio's pictures for an image, kept with the GM's data by campaign and scene.
const studioPictureFile = (campaignId, picture) => path.join(USER_DATA, "studio", "pictures", String(campaignId).replace(/[^\w.-]/g, "_"), String(picture?.file ?? "").replace(/[^\w.-]/g, "_"));
async function studioSave(token, project, image) {
  const found = sameCampaign(bridge().session(token));
  const view = openMaster(found.sceneId, found.scene ?? null);
  const master = bridge().masterFrom(project, view.scene);
  let picture = null;
  // Art painted on the map: the rendered map is the image's picture now.
  if (bridge().paintsArt(project)) {
    const match = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(image);
    if (!match) throw new Error("Map Studio sent no picture of the map.");
    picture = { file: `${view.scene.id.replace(/[^\w.-]/g, "_")}.webp`, version: Date.now(), width: project.width, height: project.height };
    const target = studioPictureFile(found.campaignId, picture);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // A new file swapped in, never written over: a backup's link to the old picture keeps its bytes.
    await require("sharp")(Buffer.from(match[2], "base64"), { limitInputPixels: 200_000_000 }).webp({ quality: 92 }).toBuffer().then((bytes) => fs.writeFileSync(`${target}.tmp`, bytes));
    fs.renameSync(`${target}.tmp`, target);
  }
  // The GM may have changed campaigns while the picture was written: nothing goes into another one.
  sameCampaign(found);
  // No art painted now: the map's own picture again (not the last painted one); the grid as Map Studio lined it up.
  const counts = table.agent.map.fromStudio({ ...master, project, picture: picture ?? false, of: found.scene ?? null, grid: { size: project.grid, sizeY: project.gridY ?? null, offsetX: project.gridOffset?.x, offsetY: project.gridOffset?.y, distance: project.gridDistance, units: project.gridUnits, color: project.gridColor, alpha: project.gridAlpha, show: project.gridShow, style: project.gridStyle } });
  emit("studio-saved", { sceneId: view.scene.id, picture: Boolean(picture) });
  return { saved: true, ...counts, picture: Boolean(picture) };
}
// The picture Map Studio painted for a scene of the hosted campaign, if any.
function studioPicture(sceneId) {
  if (!table || !hosted) return null;
  const picture = table.agent.map.studioPicture?.(sceneId) ?? table.agent.tableMap?.studioPicture?.(sceneId);
  if (!picture?.file) return null;
  try {
    return fs.readFileSync(studioPictureFile(hosted.id, picture));
  } catch {
    return null;
  }
}

// The GM's own pictures for the rulesets on the campaign screen (a game's logo
// from their own books, say): assets/rulesets/<ruleset>.png in their data,
// never shipped. Keyed by the ruleset's name in letters and digits only.
const RULESET_PICTURE = { ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml" };
function rulesetLogos() {
  const folder = path.join(USER_DATA, "assets", "rulesets");
  fs.mkdirSync(folder, { recursive: true });
  const logos = {};
  for (const name of fs.readdirSync(folder)) {
    const type = RULESET_PICTURE[path.extname(name).toLowerCase()];
    if (!type) continue;
    const file = path.join(folder, name);
    if (fs.statSync(file).size > 2 * 1024 * 1024) continue;
    const key = path.basename(name, path.extname(name)).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (key) logos[key] = `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
  }
  return { folder, logos };
}

// --- The GM's Folders window ------------------------------------------------------------------
// Maelstrom's folders, each with what goes in it: books and modules (Packs), dice, dice towers, GM icons,
// background decals, wallpapers, sounds, and the hosted campaign's own maps.
const CONTENT_KINDS = [
  { kind: "packs", label: "Books & modules (.kpack)", accept: /\.kpack$/i },
  { kind: "sounds", label: "Sounds & music", accept: /\.(ogg|oga|opus|mp3|wav|m4a|flac|webm)$/i },
  { kind: "maps", label: "This campaign's maps", accept: /\.(png|jpe?g|webp|dd2vtt|df2vtt|uvtt)$/i },
  { kind: "dice", label: "Dice", accept: /\.(kpack|zip)$/i },
  { kind: "towers", label: "Dice towers", accept: /\.(png|webp|jpe?g|gif)$/i },
  { kind: "gmicons", label: "GM icons", accept: /\.(png|webp|jpe?g|gif)$/i },
  { kind: "decals", label: "Background decals", accept: /\.(png|webp|jpe?g|gif)$/i },
  { kind: "wallpapers", label: "Wallpapers", accept: /\.(png|webp|jpe?g|gif)$/i },
  { kind: "artpacks", label: "Art packs (.kpack)", accept: /\.kpack$/i },
  { kind: "soundpacks", label: "Sound packs (.kpack)", accept: /\.kpack$/i },
  { kind: "tokens", label: "Tokens", accept: /\.(png|webp|jpe?g|gif|webm)$/i },
  { kind: "portraits", label: "Portraits", accept: /\.(png|webp|jpe?g|gif|webm)$/i },
];
function contentFolder(kind) {
  if (kind === "sounds") return sounds().folder;
  if (kind === "maps") return hosted ? campaignMapsFolder() : "";
  return kraken.folderOf(kind);
}
// What a folder holds that Maelstrom reads (its packs, for Packs); never a hidden or backup folder's files.
function countIn(folder, kind = "") {
  try {
    return fs
      .readdirSync(folder, { recursive: true })
      .map(String)
      .filter((name) => !name.split(/[\\/]/).some((part) => part.startsWith(".")) && (kind === "packs" ? /\.kpack$/i.test(name) : kind === "dice" ? /\.(kpack|zip)$/i.test(name) && !/[\\/]/.test(name) : !/\.(md|txt|json|tmp|part)$/i.test(name) && /\.[a-z0-9]+$/i.test(name))).length;
  } catch {
    return 0;
  }
}
function contentFolders() {
  kraken.ready?.();
  return {
    root: kraken.root(),
    folders: CONTENT_KINDS.map(({ kind, label }) => {
      const dir = contentFolder(kind);
      return { kind, label, path: dir, files: dir ? countIn(dir, kind) : 0 };
    }).filter((item) => item.path),
  };
}
// A pack goes into its game's folder (Packs/<game>), as its own manifest says.
function packHome(bytes) {
  try {
    const { unzipSync } = require("fflate");
    const files = unzipSync(new Uint8Array(bytes), { filter: (entry) => entry.name === "kraken-pack.json" });
    const about = JSON.parse(Buffer.from(files["kraken-pack.json"]).toString("utf8"));
    const game = String(about.ruleset || "Any").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "Any";
    return path.join(kraken.folderOf("packs"), game);
  } catch {
    throw new Error("That is not a Maelstrom pack (.kpack) that can be read.");
  }
}
function contentAdd(kind, files) {
  const spec = CONTENT_KINDS.find((item) => item.kind === kind);
  if (!spec) throw new Error("Drop it on one of the folders.");
  const base = contentFolder(kind);
  if (!base) throw new Error("Host a campaign first: its maps go in its own folder.");
  const added = [];
  const refused = [];
  for (const file of files.slice(0, 200)) {
    const name = path.basename(String(file?.name ?? "")).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
    const bytes = bytesOf(file?.bytes);
    if (!name || !spec.accept.test(name) || !bytes.length) {
      refused.push(name || "(no name)");
      continue;
    }
    const folder = kind === "packs" ? packHome(bytes) : base;
    fs.mkdirSync(folder, { recursive: true });
    // Written whole first, then put in place: a half-copied pack is never read.
    fs.writeFileSync(path.join(folder, `${name}.part`), bytes);
    fs.renameSync(path.join(folder, `${name}.part`), path.join(folder, name));
    added.push(path.relative(kraken.root(), path.join(folder, name)));
  }
  contentRefresh();
  return { added, refused };
}
// Everything read again: the books and packs, sounds, art, decals, dice; the table hears of it, nobody is sent away.
// Maelstrom's art packs (shared/art/packs.mjs): which are in Documents/Maelstrom VTT/Art Packs, and downloads of more
// (the start screen's Art packs, kraken_art_packs), one at a time, each to a .part file named when whole.
const artDownload = { queue: [], current: null, percent: 0, done: [], failed: [] };
function artPackState() {
  const { ART_PACKS } = require("../shared/art/packs.mjs");
  const folder = require("./kfolders.cjs").folderOf("artpacks");
  // The art already here as loose folders (run from the repository, or a copy that shipped with it): that pack's art is
  // in place without its .kpack, so it is not asked for.
  const characters = characterArtDir();
  const local = {
    monsters: fs.existsSync(path.join(creatureArtDir(), "portraits")),
    characters: Boolean(characters) && fs.existsSync(path.join(characters, "manifest.json")),
  };
  return {
    folder,
    packs: ART_PACKS.map((pack) => {
      const loose = pack.id === "monsters" ? local.monsters : local.characters;
      return { ...pack, installed: loose || fs.existsSync(path.join(folder, pack.file)), ...(loose ? { local: true } : {}) };
    }),
    downloading: artDownload.current ? { id: artDownload.current, percent: artDownload.percent, queued: [...artDownload.queue] } : null,
    done: [...artDownload.done],
    failed: [...artDownload.failed],
  };
}
// The bytes of a URL into a file, following GitHub's redirects; progress as a share of the whole.
function fetchToFile(url, file, onProgress, hops = 0) {
  return new Promise((resolve, reject) => {
    const request = (url.startsWith("http:") ? require("http") : https).get(url, { headers: { "User-Agent": "Maelstrom VTT" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 6) {
        res.resume();
        resolve(fetchToFile(new URL(res.headers.location, url).toString(), file, onProgress, hops + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`the download answered ${res.statusCode}`));
        return;
      }
      const total = Number(res.headers["content-length"]) || 0;
      let got = 0;
      const out = fs.createWriteStream(file);
      res.on("data", (chunk) => {
        got += chunk.length;
        if (total) onProgress(Math.floor((got / total) * 100));
      });
      res.pipe(out);
      out.on("finish", () => resolve());
      out.on("error", reject);
      res.on("error", reject);
    });
    request.on("error", reject);
  });
}
async function runArtDownloads() {
  if (artDownload.current) return;
  const { ART_PACKS, ART_URL } = require("../shared/art/packs.mjs");
  const folder = require("./kfolders.cjs").folderOf("artpacks");
  fs.mkdirSync(folder, { recursive: true });
  while (artDownload.queue.length) {
    const id = artDownload.queue.shift();
    const pack = ART_PACKS.find((item) => item.id === id);
    // Already here: its .kpack, or the same art as loose folders.
    if (!pack || artPackState().packs.find((item) => item.id === id)?.installed) continue;
    artDownload.current = id;
    artDownload.percent = 0;
    const part = path.join(folder, `${pack.file}.part`);
    try {
      await fetchToFile(process.env.KRAKEN_ART_URL ? `${process.env.KRAKEN_ART_URL}/${pack.file}` : `${ART_URL}/${pack.file}`, part, (percent) => (artDownload.percent = percent));
      fs.renameSync(part, path.join(folder, pack.file));
      artDownload.done.push(id);
    } catch (error) {
      fs.rmSync(part, { force: true });
      artDownload.failed.push({ id, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  artDownload.current = null;
  artDownload.percent = 0;
}
// ids: the packs to get (any already there are skipped). Returns at once; the state shows the progress.
function downloadArtPacks(ids) {
  const { ART_PACKS } = require("../shared/art/packs.mjs");
  const wanted = (Array.isArray(ids) ? ids : []).map(String).filter((id) => ART_PACKS.some((pack) => pack.id === id));
  if (!wanted.length) throw new Error(`Which art packs? ${ART_PACKS.map((pack) => pack.id).join(", ")}.`);
  artDownload.failed = artDownload.failed.filter((item) => !wanted.includes(item.id));
  for (const id of wanted) if (!artDownload.queue.includes(id) && artDownload.current !== id) artDownload.queue.push(id);
  void runArtDownloads();
  return artPackState();
}

// Maelstrom's sound packs (shared/sound/packs.mjs): which are in Documents/Maelstrom VTT/Sound Packs, and downloads of
// more (the start screen's Sound packs, kraken_sound_packs), one at a time, each to a .part file named when whole.
const soundDownload = { queue: [], current: null, percent: 0, done: [], failed: [] };
// The GM's sound pack maker (the Sound window's Make a pack, kraken_sound_pack_maker): its draft in the app's data.
let soundPackMakerOne = null;
function soundPackMaker() {
  if (!soundPackMakerOne) {
    const { SOUND_PACKS } = require("../shared/sound/packs.mjs");
    const packs = require("./kfolders.cjs").folderOf("soundpacks");
    // In the Sound Packs folder, where the GM can drop sounds into it (a draft from before, in the app's data, moves there).
    const draft = path.join(packs, "Make a pack");
    const before = path.join(USER_DATA, "sound-pack-draft");
    try {
      if (fs.existsSync(before) && !fs.existsSync(draft)) {
        fs.mkdirSync(packs, { recursive: true });
        fs.renameSync(before, draft);
      }
    } catch {
      /* a new draft, then */
    }
    soundPackMakerOne = require("./soundPackMaker.cjs").createSoundPackMaker({
      draft,
      packs,
      official: SOUND_PACKS.flatMap((pack) => [pack.file, pack.title]),
      onMade: () => sounds().forget(),
    });
  }
  return soundPackMakerOne;
}
function soundPackState() {
  const { SOUND_PACKS } = require("../shared/sound/packs.mjs");
  const folder = require("./kfolders.cjs").folderOf("soundpacks");
  return {
    folder,
    packs: SOUND_PACKS.map((pack) => ({ ...pack, installed: fs.existsSync(path.join(folder, pack.file)) })),
    downloading: soundDownload.current ? { id: soundDownload.current, percent: soundDownload.percent, queued: [...soundDownload.queue] } : null,
    done: [...soundDownload.done],
    failed: [...soundDownload.failed],
  };
}
async function runSoundDownloads() {
  if (soundDownload.current) return;
  const { SOUND_PACKS, SOUND_URL } = require("../shared/sound/packs.mjs");
  const folder = require("./kfolders.cjs").folderOf("soundpacks");
  fs.mkdirSync(folder, { recursive: true });
  while (soundDownload.queue.length) {
    const id = soundDownload.queue.shift();
    const pack = SOUND_PACKS.find((item) => item.id === id);
    if (!pack || soundPackState().packs.find((item) => item.id === id)?.installed) continue;
    soundDownload.current = id;
    soundDownload.percent = 0;
    const part = path.join(folder, `${pack.file}.part`);
    try {
      await fetchToFile(process.env.KRAKEN_SOUND_URL ? `${process.env.KRAKEN_SOUND_URL}/${pack.file}` : `${SOUND_URL}/${pack.file}`, part, (percent) => (soundDownload.percent = percent));
      fs.renameSync(part, path.join(folder, pack.file));
      soundDownload.done.push(id);
      soundLibrary?.forget?.();
      table?.agent?.contentChanged?.();
    } catch (error) {
      fs.rmSync(part, { force: true });
      soundDownload.failed.push({ id, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  soundDownload.current = null;
  soundDownload.percent = 0;
}
function downloadSoundPacks(ids) {
  const { SOUND_PACKS } = require("../shared/sound/packs.mjs");
  const wanted = (Array.isArray(ids) ? ids : []).map(String).filter((id) => SOUND_PACKS.some((pack) => pack.id === id));
  if (!wanted.length) throw new Error(`Which sound packs? ${SOUND_PACKS.map((pack) => pack.id).join(", ")}.`);
  soundDownload.failed = soundDownload.failed.filter((item) => !wanted.includes(item.id));
  for (const id of wanted) if (!soundDownload.queue.includes(id) && soundDownload.current !== id) soundDownload.queue.push(id);
  void runSoundDownloads();
  return soundPackState();
}

function contentRefresh() {
  require("./artPacks.cjs").forget?.();
  books().refresh();
  for (const library of [soundLibrary, wallpapers(), decals(), gmIcons(), towers(), dicePacks(), tiles()]) {
    try {
      library?.forget?.();
      library?.refresh?.();
    } catch {
      /* a library that cannot be read again is read at its next look */
    }
  }
  table?.agent?.contentChanged?.();
  // Map Studio's library too, when it is open (an art pack with map art dropped in Art Packs).
  if (studioServer) studioAssets().configure({ ...studioAssets().config }).catch(() => {});
  return contentFolders();
}

// The campaign menu's actions, for the start screen and the agent alike.
// Never the campaign being played for delete or restore; it is saved first for the rest.
async function manageCampaign(input) {
  const file = campaignFile();
  const action = String(input.action ?? "");
  const id = String(input.id ?? "");
  const playing = hosted && hosted.id === id;
  // A campaign exported as a .zip, brought back as a new one (its bytes: the window read the file).
  if (action === "import") {
    if (!input.bytes) throw new Error("Choose a campaign .zip to import.");
    return campaigns.importZip(file, { bytes: input.bytes, mapsFolder: (name) => campaignNamedFolder(name) });
  }
  // Saved when (the table's Save & Backups window): the campaign being played's last save, and whether a change waits.
  if (action === "status") return playing ? hosted.saver.status() : { playing: false, savedAt: null, gen: 0, unsaved: false, recoveryNotice: "" };
  if (action === "ack-recovery") return playing ? hosted.saver.ackRecoveryNotice() : { ok: true };
  if (action === "saving") return requireHosted(id).saver.configure(input.saving);
  // FG's /save, from the window's Save button: now, and said when (with durable generation id).
  if (action === "save") {
    if (!playing) throw new Error("That campaign is not being played: it was saved when it was left.");
    if (!flushCampaign()) throw new Error("Not saved: the campaign could not be written to the disk. Check the drive, then try again.");
    return { savedAt: hosted.state.savedAt, gen: hosted.state._gen ?? 0 };
  }
  if (playing && (action === "delete" || action === "restore")) throw new Error("Leave the table first: that campaign is being played.");
  if (playing && (action === "duplicate" || action === "export")) {
    if (!flushCampaign()) throw new Error("The campaign could not be saved to the disk first, so the copy would be out of date. Check the drive, then try again.");
  }
  // The campaign's own maps live in Documents/Maelstrom VTT/Campaigns/<its name>/Maps: they go with it.
  const before = campaigns.read(file).find((item) => item.id === id);
  // Two campaigns named alike from before names were kept unique share that folder: it is then copied, never moved or trashed.
  const sharesFolder = Boolean(before) && campaigns.read(file).some((item) => item.id !== id && campaigns.folderKey(item.name) === campaigns.folderKey(before.name));
  if (action === "rename") {
    const renamed = campaigns.rename(file, { id, name: input.name });
    const from = before ? campaignNamedFolder(before.name) : "";
    const to = campaignNamedFolder(renamed.name);
    if (from && to && from !== to && fs.existsSync(from)) {
      // Moved; copied instead when the new name's folder exists or something has the old one open.
      try {
        if (fs.existsSync(to) || sharesFolder) throw new Error("exists or shared");
        fs.renameSync(from, to);
      } catch {
        campaigns.copyFolder(from, to);
      }
    }
    return renamed;
  }
  if (action === "duplicate") {
    const copy = campaigns.duplicate(file, { id, name: input.name });
    const from = before ? campaignNamedFolder(before.name) : "";
    const to = campaignNamedFolder(copy.name);
    if (from && to && fs.existsSync(from) && !fs.existsSync(to)) campaigns.copyFolder(from, to);
    return copy;
  }
  if (action === "export") {
    const found = campaigns.read(file).find((item) => item.id === id);
    if (!found) throw new Error("That campaign is missing.");
    const target = input.path ? String(input.path) : path.join(kraken.root(), "Exports", `${found.name.replace(/[^\w .()-]/g, "_").trim() || "campaign"}.zip`);
    return campaigns.exportZip(file, { id, path: target, maps: campaignNamedFolder(found.name) });
  }
  if (action === "delete") {
    if (!campaigns.exists(file, id)) throw new Error("That campaign is missing.");
    // To the recycle bin first (the window's process does it), never gone for good; off the list only once it is there.
    // Its own maps' folder (Documents/Maelstrom VTT/Campaigns/<name>) goes too, so a new campaign of that name starts empty.
    const folders = [campaigns.folder(file, id), campaigns.picturesFolder(file, id), before && !sharesFolder ? campaignNamedFolder(before.name) : ""].filter((dir) => dir && fs.existsSync(dir));
    await ask("shell", { action: "trash", paths: folders });
    const { removed } = campaigns.remove(file, { id });
    return { deleted: removed.name, trashed: folders.length };
  }
  if (action === "backups") return { backups: campaigns.backups(file, { id }) };
  // Asked for by the GM: no backup made is said, with why (the automatic ones stay quiet).
  if (action === "backup") {
    if (playing) {
      if (!flushCampaign()) throw new Error("No backup made: the campaign could not be saved to the disk first. Check the drive, then try again.");
    }
    const made = campaigns.backup(file, { id, reason: "manual", retention: playing ? hosted.saver.status().saving.retention : undefined, label: input.label, also: campaignOwnFolders(id) });
    if (!made) throw new Error("No backup made: this campaign has nothing saved yet (host it once).");
    return { backup: made };
  }
  if (action === "restore") return campaigns.restore(file, { id, backup: input.backup, also: campaignOwnFolders(id) });
  if (action === "health") {
    const { inspectCampaignHealth } = require("./campaignHealth.cjs");
    const own = campaignOwnFolders(id);
    const liveState = playing && table ? { ...hosted.state, ...table.persisted({ includeRecords: true }) } : null;
    return inspectCampaignHealth({
      file,
      id,
      books: bookShelf,
      art: playing ? hostArt : null,
      sounds: soundLibrary,
      ownMapsFolder: own.maps || "",
      ownAssetsFolder: own.assets || "",
      liveState,
    });
  }
  if (action === "repair") {
    const { repairCampaignHealth } = require("./campaignHealth.cjs");
    const own = campaignOwnFolders(id);
    if (playing) flushCampaign();
    return repairCampaignHealth({
      file,
      id,
      fixes: Array.isArray(input.fixes) ? input.fixes : null,
      also: own,
      playing: Boolean(playing),
      books: bookShelf,
      art: playing ? hostArt : null,
      sounds: soundLibrary,
      ownMapsFolder: own.maps || "",
      ownAssetsFolder: own.assets || "",
    });
  }
  if (action === "folder") {
    const dir = campaigns.folder(file, id);
    fs.mkdirSync(dir, { recursive: true });
    if (input.open !== false) await ask("shell", { action: "open", path: dir });
    return { folder: dir };
  }
  throw new Error("action is status, save, rename, duplicate, export, import, delete, backups, backup, restore, health, repair or folder.");
}

// --- What the window's process may call -------------------------------------------
const calls = {
  addresses: () => eachAddress().v4,
  network: () => networkSnapshot(),
  campaigns: () => {
    const recDir = path.join(path.dirname(campaignFile()), "recovery");
    const cloudBase = (process.env.KRAKEN_LOBBY_URL || "https://maelstromvtt.com").replace(/\/+$/, "");
    return campaigns.read(campaignFile()).map((item) => ({
      ...item,
      hasRecovery: fs.existsSync(path.join(recDir, `${item.id}.json`)),
      cloudUrl: `${cloudBase}/t/${lobby.identity(preferences, savePreference, item.id).id}/`,
    }));
  },
  "restore-recovery": (input) => {
    const id = String(input?.id ?? "").replace(/[^\w-]/g, "");
    if (!id) throw new Error("No campaign selected.");
    if (hosted && hosted.id === id) throw new Error("Leave the table first before restoring a crash-recovery copy for this campaign.");
    const recFile = path.join(path.dirname(campaignFile()), "recovery", `${id}.json`);
    if (!fs.existsSync(recFile)) throw new Error("No recovery file found for this campaign.");
    let state;
    try {
      state = JSON.parse(fs.readFileSync(recFile, "utf8"));
    } catch {
      throw new Error("The crash-recovery file is damaged and could not be parsed. Your campaign was left untouched.");
    }
    if (!campaigns.isStateDoc(state)) {
      throw new Error("The crash-recovery file does not contain a valid campaign state. Your campaign was left untouched.");
    }
    try {
      campaigns.backup(campaignFile(), { id, reason: "before-recovery", label: "Before applying crash recovery", also: campaignOwnFolders(id) });
    } catch {
      /* primary may already be damaged or empty */
    }
    campaigns.writeState(campaignFile(), id, state, { records: true });
    fs.rmSync(recFile, { force: true });
    return { ok: true };
  },
  "save-campaign": (input) => campaigns.create(campaignFile(), input),
  "touch-campaign": (input) => campaigns.touch(campaignFile(), input),
  "campaign-ruleset": (input) => setCampaignRuleset(input),
  "ruleset-logos": () => rulesetLogos(),
  // The games the GM's packs define (the campaign screen lists them with the built-in ones).
  "pack-games": () => packGames(),
  // The games whose books are installed (the campaign screen offers only these); KRAKEN_ALL_GAMES (tests): every one.
  // Maelstrom's art packs: which are installed, and downloads of more (the start screen's Art packs).
  "art-packs": () => artPackState(),
  "art-packs-download": (input) => downloadArtPacks(input?.ids),
  // Maelstrom's sound packs: which are installed, and downloads of more (the start screen's Sound packs).
  "sound-packs": () => soundPackState(),
  "sound-packs-download": (input) => downloadSoundPacks(input?.ids),
  // The window's Make a pack: files come with their bytes, never as paths the page names.
  "sound-pack-maker": (action, input) => soundPackMaker().run(String(action ?? "state"), input ?? {}),
  // One of its folders on disk (a category the maker knows, never a path the page names), for Explorer.
  "sound-pack-maker-dir": async (folder) => (await soundPackMaker().run("dir", { folder })).path,
  "installed-games": () => {
    packGames();
    const names = require("../shared/rulesets/registry.mjs").CAMPAIGN_RULESETS.slice();
    if (process.env.KRAKEN_ALL_GAMES) return names;
    return require("./books.cjs").installedGames(books().list(), names);
  },
  // The games the GM's own books make playable (not only Maelstrom's shipped ones): the start screen names a game
  // by what is installed (5E with only the shipped SRD is "5e SRD").
  "own-games": () => {
    const shipped = [path.join(APP_DIR, "games", "modules"), packs.BUNDLED].map((folder) => path.resolve(folder));
    const own = books().list().filter((info) => !shipped.some((folder) => path.resolve(String(books().file(info.id) ?? "")).startsWith(folder)));
    return require("./books.cjs").installedGames(own, require("../shared/rulesets/registry.mjs").CAMPAIGN_RULESETS.slice());
  },
  "studio-url": () => studioUrl(),
  "studio-open-image": (input) => studioOpenImage(input ?? {}),
  "studio-settings": (input) => (input ? setStudioSettings(input) : studioSettingsView()),
  async "start-host"(options) {
    const wanted = Number(options?.port);
    const password = String(options?.password ?? "");
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > 65535) throw new Error("Port must be from 1 to 65535.");
    if (!options?.lan && !options?.cloud) throw new Error("Turn on LAN or Internet.");
    const myEpoch = ++hostEpoch;
    await stopTable(false);
    const gone = () => Object.assign(new Error("Hosting was stopped while the table opened."), { superseded: true });
    if (hostEpoch !== myEpoch) throw gone();
    const campaignId = typeof options?.campaignId === "string" ? options.campaignId : "";
    const saved = openCampaign(campaignId) ?? {};
    const ownedHosted = hosted;
    const dataFolder = fgDataFolder();
    const ruleset = campaigns.read(campaignFile()).find((item) => item.id === campaignId)?.ruleset ?? "";
    // The games the packs define, known before the table opens (a campaign of one plays it).
    packGames();
    // Brand-new campaigns (never saved yet — no saved.options on disk) start with their ruleset's
    // matching tabletop theme, decal, dice tower, and GM icon. Once a campaign has saved options,
    // every GM change sticks across restarts and never reverts to the ruleset default.
    if (!saved.options) {
      const { rulesetFor } = require("../shared/rulesets/registry.mjs");
      const { rulesetThemeProfile } = require("../shared/rulesetThemes.mjs");
      const profile = rulesetThemeProfile(rulesetFor(ruleset)?.id ?? "", ruleset);
      const nextOpts = { theme: profile.theme };
      if (profile.decal === "kraken" || decals().has(profile.decal)) nextOpts.decal = profile.decal;
      if (towers().has(profile.towerStyle)) nextOpts.towerStyle = profile.towerStyle;
      if (gmIcons().has(profile.gmIcon)) nextOpts.gmIcon = profile.gmIcon;
      saved.options = nextOpts;
    }
    // The GM's icon follows them when a campaign still has none.
    const remembered = preferences().gmIcon;
    if (typeof remembered === "string" && !(saved.options && "gmIcon" in saved.options)) saved.options = { ...(saved.options ?? {}), gmIcon: remembered };
    // The Session Log's archive: each sitting's chat in the campaign's folder (chat-logs/<session>.json).
    const logs = campaignId ? path.join(campaigns.folder(campaignFile(), campaignId), "chat-logs") : path.join(USER_DATA, "chat-logs");
    const archive = {
      save: (id, lines) => {
        writeAtomic(path.join(logs, `${String(id).replace(/[^\w-]/g, "")}.json`), JSON.stringify(lines));
      },
      read: (id) => {
        try {
          return JSON.parse(fs.readFileSync(path.join(logs, `${String(id).replace(/[^\w-]/g, "")}.json`), "utf8"));
        } catch {
          return null;
        }
      },
    };
    // The players' own portraits and tokens (each from their computer), kept with the campaign, by player.
    const playerArt = campaignId ? path.join(campaigns.folder(campaignFile(), campaignId), "player-art") : path.join(USER_DATA, "player-art");
    const playerRoots = ["portrait", "token"].map((kind) => ({ dir: path.join(playerArt, `${kind}s`), kind, group: "Players", prefix: `players/${kind}s/` }));
    // The campaign's own tokens and portraits (Assets > This campaign): the GM's pickers list them, players get them in use.
    hostArt = createArtLibrary({ base: dataFolder, roots: [...playerRoots, ...campaignAssets.artRoots(campaignAssetsFolder(campaignId)), ...defaultRoots(dataFolder), ...krakenArtRoots()], characters: { dir: characterArtDir(), ruleset, packs: require("./kfolders.cjs").folderOf("artpacks") } });
    const next = createTableServer({ saved, archive, ruleset, onChange: (kind, event) => markDirtyFor(ownedHosted, kind, event), playerArt: { folder: (kind) => path.join(playerArt, `${kind}s`) }, art: hostArt, decals: decals(), wallpapers: wallpapers(), gmIcons: gmIcons(), towers: towers(), dicePacks: dicePacks(), tiles: tiles(), sounds: sounds(), books: books(), accounts: accounts(), prefs: prefs(), studioPicture: (sceneId) => studioPicture(sceneId), ownMaps: { folder: () => campaignMapsFolder() } });
    let startedRelay = null;
    let startedListing = null;
    let startedMapping = null;
    try {
      const info = await next.listen({ port: wanted, password });
      if (hostEpoch !== myEpoch) {
        await next.stop().catch(() => undefined);
        throw gone();
      }
      table = next;
      if (ownedHosted && hosted === ownedHosted) ownedHosted.port = info.port;
      // LAN-only hosting returns as soon as the listener is ready; skip external IP discovery unless Internet/cloud is enabled.
      const net = options?.cloud ? await networkSnapshot() : { ...eachAddress(), externalV4: "", externalV6: "" };
      if (table !== next || hostEpoch !== myEpoch) throw gone();
      // Internet play: connect through Maelstrom Cloud Relay first (outbound HTTPS/WSS — zero port forwarding or UPnP needed!).
      // Falls back to UPnP direct port mapping only if the cloud relay could not be reached.
      let upnp = null;
      let relayUrl = "";
      let relayId = "";
      let relayKey = "";
      if (options?.cloud) {
        const ident = lobby.identity(preferences, savePreference, campaignId);
        relayId = ident.id;
        relayKey = ident.key;
        startedRelay = relayClient.startRelay({
          id: relayId,
          key: relayKey,
          port: info.port,
          relaySecret: info.relaySecret,
          onConnect: () => listing?.refresh?.(),
        });
        const relayReady = await startedRelay.ready;
        if (table !== next || hostEpoch !== myEpoch) {
          await startedRelay.stop().catch(() => undefined);
          throw gone();
        }
        if (relayReady.ok) {
          relay = startedRelay;
          relayUrl = startedRelay.url;
          upnp = { ok: true, method: "Maelstrom Cloud", external: relayUrl, error: "" };
        } else {
          relay = startedRelay;
          if (options?.upnp) {
            const opening = openPort(info.port);
            const mapped = await Promise.race([opening, new Promise((resolve) => setTimeout(() => resolve({ ok: false, late: true, error: "The router took too long to answer." }), 9000))]);
            if (table !== next || hostEpoch !== myEpoch) {
              if (mapped.ok) mapped.remove?.().catch(() => undefined);
              else if (mapped.late) opening.then((done) => done?.ok && done.remove?.().catch(() => undefined)).catch(() => undefined);
              throw gone();
            }
            if (mapped.ok) {
              startedMapping = mapped;
              portMapping = mapped;
            } else if (mapped.late)
              opening
                .then((done) => {
                  if (!done?.ok) return;
                  if (table === next && hostEpoch === myEpoch && !portMapping) portMapping = done;
                  else done.remove?.().catch(() => undefined);
                })
                .catch(() => undefined);
            upnp = { ok: mapped.ok, method: mapped.method ?? "", external: mapped.external ?? "", error: mapped.error ?? "" };
          }
        }
      }
      const externalV4 = net.externalV4 || upnp?.external || "";
      invite = inviteFor({ port: info.port, password, lan: options?.lan ? info.addresses : [], internet: options?.cloud ? externalV4 : "", relayUrl });
      // Find a game: internet tables only; never waited for (the invite card reads how it went).
      let listed = null;
      if (options?.listed && options?.cloud) {
        const campaignName = campaigns.read(campaignFile()).find((item) => item.id === campaignId)?.name ?? "";
        const gm = String(options?.gmName ?? "").trim() || "GM";
        const id = relayId || lobby.identity(preferences, savePreference, campaignId).id;
        const key = relayKey || lobby.identity(preferences, savePreference, campaignId).key;
        startedListing = lobby.startListing({
          id,
          key,
          listing: () => ({
            gm,
            campaign: campaignName,
            ruleset,
            locked: Boolean(password),
            players: next.playerCount(),
            port: info.port,
            version: VERSION,
            relay: Boolean(relay?.connected()),
          }),
        });
        listing = startedListing;
        listed = listing.status();
      }
      return { ...info, v6: net.v6, externalV4, externalV6: net.externalV6, upnp, invite, listed };
    } catch (error) {
      // Stopped meanwhile: stopTable has closed this table and its campaign (another may be opening now).
      if (error?.superseded) throw error;
      if (table === next) table = null;
      hostArt = null;
      invite = null;
      await next.stop().catch(() => undefined);
      if (startedListing) {
        if (listing === startedListing) listing = null;
        await startedListing.stop().catch(() => undefined);
      }
      if (startedRelay) {
        if (relay === startedRelay) relay = null;
        await startedRelay.stop().catch(() => undefined);
      }
      if (startedMapping) {
        if (portMapping === startedMapping) portMapping = null;
        await Promise.race([startedMapping.remove?.().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 3000))]);
      }
      closeCampaign(ownedHosted);
      throw new Error(plain(error));
    }
  },
  "stop-host": () => stopTable(),
  // Join a Game's lists (lobby.cjs): the games hosted now, past games' state, a listed game's address.
  "lobby-games": () => lobby.get("/api/lobby/games"),
  "lobby-status": (ids) => lobby.get(`/api/lobby/status?ids=${(Array.isArray(ids) ? ids : []).map((id) => encodeURIComponent(String(id))).join(",")}`),
  "lobby-join": (id) => lobby.get(`/api/lobby/join?id=${encodeURIComponent(String(id ?? ""))}`),
  "table-probe": async (tables) =>
    Promise.all(
      (Array.isArray(tables) ? tables.slice(0, 20) : []).map((table) => {
        const port = Number(table?.port);
        const address = String(table?.address ?? "");
        return address && Number.isInteger(port) && port > 0 && port < 65536 ? lobby.probe(address, port) : false;
      }),
    ),
  // The invite links of the table being hosted (and whether the router opened its port).
  invite: () => (table && invite ? { ...invite, upnp: relay?.connected() ? { ok: true, method: "Maelstrom Cloud" } : portMapping ? { ok: true, method: portMapping.method } : null, listed: listing ? listing.status() : null } : null),
  "campaign-view": (id) => {
    const current = requireHosted(id);
    return { view: current.state.view ?? null, hasBundle: Boolean(campaigns.readBundle(campaignFile(), id)) };
  },
  "campaign-bundle": (id) => {
    requireHosted(id);
    return campaigns.readBundle(campaignFile(), id);
  },
  "save-bundle": (id, bytes) => {
    requireHosted(id);
    // null: the campaign keeps no adventure of its own (a book's maps are read from the book).
    if (bytes === null) return campaigns.removeBundle(campaignFile(), id);
    const buffer = bytesOf(bytes);
    if (buffer.length === 0) throw new Error("That adventure was empty.");
    campaigns.writeBundle(campaignFile(), id, buffer);
  },
  "save-view": (id, view) => {
    const current = requireHosted(id);
    const adventure = typeof view?.adventure === "string" ? view.adventure.slice(0, 200) : "";
    const sceneId = typeof view?.sceneId === "string" ? view.sceneId.slice(0, 80) : "";
    current.state.view = adventure ? { adventure, sceneId, ...(view?.closed ? { closed: true } : {}) } : null;
    markDirty();
  },
  "set-token-art": (list, keep) => {
    if (!table) throw new Error("Not hosting.");
    table.setTokenArt((Array.isArray(list) ? list : []).map((item) => ({ id: item?.id, mime: item?.mime, bytes: item?.bytes ? bytesOf(item.bytes) : null })), keep === true);
  },
  // A picture from anywhere (the window's process asked the GM for the file), copied into the assets folder.
  "decal-add-file": (kind, file) => libraryOf(kind).addFile(String(file)),
  "decal-add": (name, bytes, kind) => libraryOf(kind).add(String(name ?? ""), bytesOf(bytes)),
  "sound-add-files": (kind, group, files) => (Array.isArray(files) ? files : []).map((file) => sounds().addFile(String(kind), String(group ?? ""), String(file))),
  "sound-add": (kind, group, name, bytes) => sounds().add(String(kind), String(group ?? ""), String(name ?? ""), bytesOf(bytes)),
  // A module's sound kept for good (a map bundle's music): not added twice.
  "sound-keep": (kind, group, name, bytes) => sounds().keep(String(kind), String(group ?? ""), String(name ?? ""), bytesOf(bytes)),
  "sound-folder": () => {
    fs.mkdirSync(sounds().folder, { recursive: true });
    return sounds().folder;
  },
  // The GM's Folders window: where each kind of thing goes, how many are there, to open or drop files on.
  "content-folders": () => contentFolders(),
  // Files dropped on one of them: copied in, then everything read again (the table stays up).
  "content-add": (kind, files) => contentAdd(String(kind ?? ""), Array.isArray(files) ? files : []),
  "content-refresh": () => contentRefresh(),
  "content-set-root": (dir) => {
    const clean = String(dir ?? "").trim();
    if (!clean) throw new Error("Choose a folder.");
    kraken.setRoot(clean);
    kraken.ready({
      legacy: {
        decals: path.join(USER_DATA, "assets", "decals"),
        wallpapers: path.join(USER_DATA, "assets", "wallpapers"),
        gmicons: path.join(USER_DATA, "assets", "gm-icons"),
        towers: path.join(USER_DATA, "assets", "towers"),
      },
    });
    bookShelf = null;
    decalLibrary = null;
    wallpaperLibrary = null;
    gmIconLibrary = null;
    towerLibrary = null;
    dicePackLibrary = null;
    soundLibrary = null;
    return contentRefresh();
  },
  // A folder of Documents/Maelstrom VTT (kfolders.cjs), to open: "" is the top.
  "kraken-folder": (kind) => {
    // One of Kraken's own folders by its kind, never a path the page names (it would be made and opened).
    if (kind && !Object.hasOwn(kraken.FOLDERS, String(kind))) throw new Error(`No Kraken folder for ${String(kind).slice(0, 40)}.`);
    const folder = kind ? kraken.folderOf(String(kind)) : (kraken.folderOf("dice"), kraken.root());
    fs.mkdirSync(folder, { recursive: true });
    return folder;
  },
  "decal-folder": (kind) => {
    const folder = libraryOf(kind).folder;
    fs.mkdirSync(folder, { recursive: true });
    return folder;
  },
  "set-scene-image": (bytes, mime, stage = false) => {
    if (!table) throw new Error("Not hosting.");
    const buffer = bytesOf(bytes);
    if (buffer.length > 80 * 1024 * 1024) throw new Error("Map image is too large.");
    return table.setImage(buffer, typeof mime === "string" ? mime : "", { stage: stage === true });
  },
  // Preload for players: the next map's picture to every player's browser now (tableServer preloadImage).
  "preload-scene-image": (bytes, mime) => {
    if (!table) throw new Error("Not hosting.");
    const buffer = bytesOf(bytes);
    if (buffer.length > 80 * 1024 * 1024) throw new Error("Map image is too large.");
    return table.preloadImage(buffer, typeof mime === "string" ? mime : "");
  },
  // A picture of the GM's added to Images (map, handout, or image): its file kept by the campaign, and its record.
  "own-picture-add": (name, bytes, category) => {
    const buffer = bytesOf(bytes);
    if (!buffer.length || buffer.length > 80 * 1024 * 1024) throw new Error("That picture is empty or too large.");
    if (!/\.(png|jpe?g|webp)$/i.test(String(name ?? ""))) throw new Error("A PNG, JPEG or WebP picture, please.");
    const made = ownPictureAdd({ name: String(name), bytes: buffer, category });
    return { file: made.file, id: made.record?.id ?? null, name: made.record?.name ?? made.file, category: made.record?.data?.category ?? "Images" };
  },
  // A token or portrait of the GM's dropped on its kind in Assets > This campaign: kept by the campaign.
  "campaign-asset-add": (kind, name, bytes) => campaignAssetAdd(String(kind ?? ""), String(name ?? ""), bytesOf(bytes)),
  "assistant-status": () => assistantStatus(),
  "assistant-ask": (text) => assistant.ask(String(text ?? "")),
  "assistant-stop": () => assistant.stop(),
  "assistant-reset": () => assistant.reset(),
  // The key the GM typed (kept encrypted by the window's process): known here for this run.
  "assistant-typed-key": (key, provider = "anthropic") => {
    const cleaned = String(key ?? "").trim().replace(/^bearer\s+/i, "").replace(/^["']+|["']+$/g, "").replace(/[\r\n]+/g, "").trim();
    typedKeys[assistantModule.PROVIDERS[provider] ? provider : "anthropic"] = cleaned;
    return assistantStatus();
  },
  // The GM's choice of provider, model and (another OpenAI-style service) its address.
  "assistant-settings": (patch) => setAssistantChoice(patch),
  // The models the chosen provider offers this key.
  "assistant-models": () => assistant.models(),
  hosting: () => Boolean(table || hosted),
  // The start screen's campaign menu (and kraken_campaigns): rename, duplicate, export, delete, backups, open its folder.
  "campaign-manage": (input) => manageCampaign(input ?? {}),
  // Character export: routes directly into Documents/Maelstrom VTT/Exports/Characters/<Ruleset & Version>/<file>.
  "character-export": (input) => {
    const safeSegment = (value, fallback) =>
      String(value ?? "")
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
        .replace(/^\.+|\.+$/g, "")
        .trim()
        .slice(0, 120) || fallback;
    const folder = safeSegment(input?.folder, "Characters");
    const file = safeSegment(input?.name, "character.kraken.json");
    const text = String(input?.text ?? "");
    const dir = path.join(kraken.root(), "Exports", "Characters", folder);
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, file);
    fs.writeFileSync(target, text, "utf8");
    return { path: target, folder: dir, file, relative: `Exports/Characters/${folder}/${file}` };
  },
  // The logs folder (Settings > Open logs): the window's process opens it.
  "logs-folder": () => {
    fs.mkdirSync(backendLog.folder, { recursive: true });
    return backendLog.folder;
  },
  packs: (input) => packsView(input ?? {}),
  "packs-make": (ids) => makePacks(ids),
  "packs-foundry": () => foundryModulesView(),
  "packs-foundry-make": (ids) => makeFoundryPacks(ids),
  // Unified migration & onboarding (Migrate to Maelstrom hub + MCP tools):
  "migrate-scan": (input) => require("./importers/migrateService.cjs").scanEnvironment({ targetPath: input?.path ?? "", fgDataDir: require("./importers/fgModule.cjs").fgDataFolder(), foundryDataDir: foundryDataFolder() }),
  "migrate-campaign": (input) => {
    const svc = require("./importers/migrateService.cjs");
    const result = svc.importCampaign(input?.path, {
      campaignFile: campaignFile(),
      name: input?.name ?? "",
      books: books(),
      foundryDataDir: foundryDataFolder(),
      ownMapsFolderFor: (c) => {
        const named = campaignNamedFolder(c.name);
        return named ? path.join(named, "Maps") : "";
      },
      ownAssetsFolderFor: (c) => {
        const named = campaignNamedFolder(c.name);
        return named ? path.join(named, "Assets") : "";
      },
      dryRun: Boolean(input?.dryRun),
    });
    return result;
  },
  "migrate-pack-verify": (input) => require("./importers/migrateService.cjs").verifyPack(input?.path),
  "migrate-pack-import": async (input) => {
    const svc = require("./importers/migrateService.cjs");
    const info = svc.classifyPath(input?.path);
    if (!info.exists) throw new Error(`Path not found: ${info.path}`);
    if (info.kind === "fg-module" || info.kind === "fg-module-folder") return { kind: info.kind, title: info.title, ruleset: info.ruleset, ...makePacks([info.path]) };
    if (info.kind === "foundry-module") return { kind: info.kind, title: info.title, ruleset: info.ruleset, ...makeFoundryPacks([info.path]) };
    if (info.kind === "kpack" || info.kind === "kpack-dice" || info.kind === "kpack-sound" || info.kind === "kpack-art") {
      let check = null;
      if (info.kind === "kpack") {
        const kpackTools = require("../packages/kpack-tools/index.cjs");
        check = kpackTools.verify(info.path);
        if (!check.ok || check.status === "Blocked") {
          throw new Error(check.errors?.[0] || `Pack "${info.title || path.basename(info.path)}" is Blocked by safety/integrity verification.`);
        }
      }
      const targetDir =
        info.kind === "kpack-dice"
          ? kraken.folderOf("dice")
          : info.kind === "kpack-sound"
            ? kraken.folderOf("soundpacks")
            : info.kind === "kpack-art"
              ? kraken.folderOf("artpacks")
              : packs.gameFolder(packs.packFolder(), info.ruleset || "Any");
      fs.mkdirSync(targetDir, { recursive: true });
      const dest = path.join(targetDir, path.basename(info.path));
      if (path.resolve(info.path) !== path.resolve(dest)) {
        fs.copyFileSync(info.path, `${dest}.part`);
        fs.renameSync(`${dest}.part`, dest);
      }
      contentRefresh();
      return {
        kind: info.kind,
        installed: dest,
        name: check?.name || info.name || info.title,
        title: info.title,
        ruleset: info.ruleset || "Any",
        status: check?.status || "Pass",
        warnings: check?.warnings?.slice(0, 50) ?? [],
        report: check
          ? {
              status: check.status || "Pass",
              records: Number(check.records) || 0,
              byType: check.byType ?? {},
              mediaCount: Number(check.mediaCount) || 0,
              navigation: Number(check.navigation) || 0,
              archiveEntries: Number(check.archiveEntries) || 0,
              missingMedia: Array.isArray(check.missingMedia) ? check.missingMedia.length : Number(check.missingMedia) || 0,
              ambiguousMedia: Array.isArray(check.ambiguousMedia) ? check.ambiguousMedia.length : Number(check.ambiguousMedia) || 0,
              emptyTables: Array.isArray(check.emptyTables) ? check.emptyTables.length : Number(check.emptyTables) || 0,
              brokenInternalLinks: Number(check.brokenInternalLinks) || 0,
              brokenLinks: Array.isArray(check.brokenLinks)
                ? check.brokenLinks.slice(0, 50).map((item) =>
                    typeof item === "string"
                      ? { from: "", target: item }
                      : { from: String(item?.from ?? ""), target: String(item?.target ?? "") },
                  )
                : [],
              externalDependencies: Array.isArray(check.externalDependencies) ? check.externalDependencies.slice(0, 20) : [],
              healed: [],
              warnings: Array.isArray(check.warnings) ? check.warnings.slice(0, 50) : [],
              errors: Array.isArray(check.errors) ? check.errors.slice(0, 50) : [],
              file: dest,
              skipped: false,
            }
          : null,
      };
    }
    if (info.kind === "dungeondraft-pack") {
      const folder = path.dirname(info.path);
      const current = studioSettings().dungeondraftFolders ?? [];
      if (!current.some((f) => path.resolve(f).toLowerCase() === path.resolve(folder).toLowerCase())) {
        await setStudioSettings({ dungeondraftFolders: [...current, folder] });
      }
      return { kind: info.kind, installed: folder, title: info.title, note: "Linked folder for Map Studio." };
    }
    if (info.kind === "uvtt-map") {
      const mapsDir = hosted ? campaignMapsFolder() : "";
      if (!mapsDir) throw new Error("Open a campaign first to import Universal VTT maps into it.");
      fs.mkdirSync(mapsDir, { recursive: true });
      const dest = path.join(mapsDir, path.basename(info.path));
      if (path.resolve(info.path) !== path.resolve(dest)) {
        fs.copyFileSync(info.path, `${dest}.part`);
        fs.renameSync(`${dest}.part`, dest);
      }
      contentRefresh();
      return { kind: info.kind, installed: dest, title: info.title };
    }
    throw new Error(`Unsupported pack source kind "${info.kind}" for "${info.path}".`);
  },
  "migrate-ruleset": (input) => require("./importers/migrateService.cjs").rulesetTools(input?.action, input ?? {}),
  // The packs folder (made if new): the window's process opens it.
  "packs-folder": () => {
    fs.mkdirSync(packs.packFolder(), { recursive: true });
    return packs.packFolder();
  },
  // Quitting: the table saved and stopped.
  quit: () => stopTable(),
};

// --- The agent bridge and the DM assistant ------------------------------------
const agentContext = {
  table: () => table,
  hosting: () => (hosted && table ? { campaignId: hosted.id, port: hosted.port ?? null } : null),
  campaigns: {
    list: () => campaigns.read(campaignFile()),
    create: (input) => campaigns.create(campaignFile(), input),
    setRuleset: (input) => setCampaignRuleset(input),
    manage: (input) => manageCampaign(input ?? {}),
  },
  // Kraken's logs: the last lines of the backend's and the window's, and where they are.
  logs: (lines = 80) => {
    const windowLog = require("./logFile.cjs").createLog(backendLog.folder, "window");
    return { folder: backendLog.folder, backend: backendLog.tail(lines), window: windowLog.tail(lines) };
  },
  openLogs: () => ask("shell", { action: "open", path: (fs.mkdirSync(backendLog.folder, { recursive: true }), backendLog.folder) }),
  ui: (command, timeout) => ask("ui", command, timeout ?? 60000),
  // A picture of the GM's kept by the campaign (kraken_books picture-add), as one dropped on Images.
  ownPictureAdd: (name, bytes, category) => {
    const made = ownPictureAdd({ name, bytes, category });
    return { file: made.file, id: made.record?.id ?? null, name: made.record?.name ?? made.file, category: made.record?.data?.category ?? "Images", show: { book: "@own", file: made.file } };
  },
  // The campaign's own assets (kraken_campaign_assets): tokens and portraits as art ids, maps/handouts/images as its own pictures.
  campaignAssets: {
    list: (kind) => campaignAssetList(kind),
    add: (kind, name, bytes) => {
      const which = String(kind ?? "").toLowerCase();
      if (which === "images" || which === "image" || which === "maps" || which === "map" || which === "handouts" || which === "handout") {
        // As a picture dropped on Images: a PNG, JPEG or WebP, 80 MB at most.
        if (!/\.(png|jpe?g|webp)$/i.test(String(name ?? ""))) throw new Error("An image is a PNG, JPEG or WebP picture.");
        if (!bytes?.length || bytes.length > 80 * 1024 * 1024) throw new Error("That picture is empty or too large.");
        const norm = normalizePictureCategory(which) || "Images";
        const made = ownPictureAdd({ name, bytes, category: norm });
        return { kind: norm.toLowerCase(), file: made.file, id: made.record?.id ?? null, category: norm, show: { book: "@own", file: made.file } };
      }
      return campaignAssetAdd(which, name, bytes);
    },
  },
  // The window itself (a screenshot, its text, a script in it): done by the window's process.
  windowOp: (op, payload) => ask("window", { op, ...payload }),
  // Kraken's updater (in the main process): its state, a download, an install.
  updater: (action) => ask("updater", { action }),
  assistant: () => assistant,
  packs: { view: (input) => packsView(input ?? {}), make: (ids) => makePacks(ids), job: () => packJob, foundry: () => foundryModulesView(), makeFoundry: (ids) => makeFoundryPacks(ids) },
  migrate: {
    scan: (input) => calls["migrate-scan"](input),
    campaign: (input) => calls["migrate-campaign"](input),
    packImport: (input) => calls["migrate-pack-import"](input),
    packVerify: (input) => calls["migrate-pack-verify"](input),
    ruleset: (input) => calls["migrate-ruleset"](input),
  },
  // The GM's Folders window: Maelstrom's folders, and everything in them read again with the table running.
  folders: { list: () => contentFolders(), refresh: () => contentRefresh(), data: (input) => (input ? setStudioSettings(input) : studioSettingsView()) },
  // Maelstrom's art packs (kraken_art_packs): the start screen's list and downloads.
  artPacks: { state: () => artPackState(), download: (ids) => downloadArtPacks(ids) },
  // Maelstrom's sound packs (kraken_sound_packs): the start screen's list and downloads.
  soundPacks: { state: () => soundPackState(), download: (ids) => downloadSoundPacks(ids) },
  // The GM's own sound packs (kraken_sound_pack_maker): the agent names files on this computer by path.
  soundPackMaker: { run: (action, input) => soundPackMaker().run(action, input, { paths: true }) },
  // Map Studio's asset pack folders (Settings > Map Studio art).
  // Map Studio's agent tools (kraken_map_studio, electron/studio/agentTools.cjs): an action of the editor
  // (studio/web/agent.js, in the GM's Map Studio window), and the editor's Save to Kraken into the open image.
  studio: {
    settings: (input) => (input ? setStudioSettings(input) : calls["studio-settings"]()),
    async page(action, args, timeout = 180000) {
      const { url } = await studioUrl();
      const answer = await ask("studio", { url, action, args }, timeout);
      if (!answer?.ok) throw new Error(answer?.error || "Map Studio did not answer.");
      return answer.value;
    },
    assets: () => studioAssets(),
    // Save to Kraken from the agent (kraken_map_studio kraken): a session on the image open now (the image window's,
    // else the table's map), saved into by the editor's own Save to Maelstrom (kraken-save.js) through studioSave.
    saveSession(size) {
      const view = openMaster();
      const token = bridge().openSession({ sceneId: view.scene.id, name: view.scene.name, pictureId: null, size: { width: size.width, height: size.height }, campaignId: hosted.id });
      return { token, scene: { id: view.scene.id, name: view.scene.name } };
    },
    folder: () => path.join(USER_DATA, "studio", "agent"),
  },
};

// The DM assistant (GM only): the key from the environment or .env.local, or
// one the GM typed into its window (kept encrypted by the window's process).
// Each provider's key, and the GM's choice of provider, model (and a service's address), kept between runs.
const typedKeys = {};
function assistantKey(provider = assistantChoice().provider) {
  if (typedKeys[provider]) return { key: typedKeys[provider], from: "app" };
  return assistantModule.envKey(APP_DIR, provider);
}
const assistantChoiceFile = () => path.join(USER_DATA, "assistant.json");
function assistantChoice() {
  try {
    const saved = JSON.parse(fs.readFileSync(assistantChoiceFile(), "utf8"));
    return { provider: assistantModule.PROVIDERS[saved.provider] ? saved.provider : "anthropic", model: String(saved.model ?? ""), base: String(saved.base ?? "") };
  } catch {
    return { provider: "anthropic", model: "", base: "" };
  }
}
function setAssistantChoice(patch) {
  const next = { ...assistantChoice(), ...(patch && typeof patch === "object" ? patch : {}) };
  if (!assistantModule.PROVIDERS[next.provider]) throw new Error("No such provider.");
  // Another provider: its own model, chosen from its list.
  if (patch?.provider && patch.provider !== assistantChoice().provider && patch.model === undefined) next.model = "";
  writeAtomic(assistantChoiceFile(), JSON.stringify({ provider: next.provider, model: String(next.model).slice(0, 200), base: String(next.base).slice(0, 300) }));
  return assistantStatus();
}
const assistant = assistantModule.createAssistant({
  ctx: agentContext,
  settings: () => assistantChoice(),
  key: (provider) => assistantKey(provider)?.key ?? null,
  makeClient: (key) => {
    const Anthropic = require("@anthropic-ai/sdk").default;
    return new Anthropic({ apiKey: key });
  },
  onEvent: (event) => emit("assistant-event", event),
});
function assistantStatus() {
  const choice = assistantChoice();
  const found = assistantKey(choice.provider);
  const providers = Object.entries(assistantModule.PROVIDERS).map(([id, provider]) => {
    const key = assistantKey(id);
    // A local AI needs no key.
    return { id, name: provider.name, placeholder: provider.placeholder, env: provider.env[0] ?? "", hasKey: Boolean(key) || id === "custom", keyFrom: key?.from ?? null };
  });
  // A local service (Ollama, LM Studio) may need no key.
  return { ...assistant.view(), hasKey: Boolean(found) || choice.provider === "custom", keyFrom: found?.from ?? null, providers };
}

// --- Messages ---------------------------------------------------------------------
port.on("message", async (event) => {
  const message = event.data;
  if (!message || typeof message !== "object") return;
  if (message.type === "answer") {
    const wait = asks.get(message.id);
    if (!wait) return;
    asks.delete(message.id);
    if (message.ok) wait.resolve(message.value);
    else wait.reject(new Error(String(message.error || "The app could not do that.")));
    return;
  }
  if (message.type !== "call") return;
  const run = calls[message.name];
  try {
    if (!run) throw new Error(`No such call: ${message.name}`);
    const value = await run(...(Array.isArray(message.args) ? message.args : []));
    port.postMessage({ type: "result", id: message.id, ok: true, value });
  } catch (error) {
    port.postMessage({ type: "result", id: message.id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});

(async () => {
  try {
    const agentPort = process.env.KRAKEN_AGENT_PORT === undefined ? undefined : Number(process.env.KRAKEN_AGENT_PORT);
    await startAgentServer(agentContext, { version: VERSION, ...(Number.isInteger(agentPort) ? { port: agentPort } : {}) });
  } catch (error) {
    console.error("agent bridge did not start", error instanceof Error ? error.message : error);
  }
  port.postMessage({ type: "ready" });
})();
