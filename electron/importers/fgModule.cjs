const fs = require("fs");
const os = require("os");
const path = require("path");
const { strFromU8 } = require("fflate");
const { DOMParser, XMLSerializer } = require("@xmldom/xmldom");
const packs = require("../packs.cjs");
const { sanitizeXml, healMediaReferences, buildFgReport } = require("./fgSanitizer.cjs");

// Reads a Fantasy Grounds module (.mod zip, or an unpacked folder) the user
// owns and turns its records into Kraken records. Nothing from the module is
// changed or shipped; the records keep FG's field names and shapes so a
// ruleset can read what its FG counterpart reads.
//
// FG layout: <root><TYPE><category?><RECORD>fields...</RECORD></category?></TYPE></root>
// db.xml holds GM content, client.xml content players may see.
//
// Field conversion (FG's type attribute):
//   number -> number, string/dice -> string, formattedtext -> its inner XML as
//   a string, windowreference -> { class, recordname }, no type with children
//   -> object, empty element -> true (a flag such as <public />).

// Roots holding navigation/index descriptors rather than ordinary sidebar records:
// preserved in module.navigation (and optional navigation.json in .kpack) so links
// to library.* and list.* resolve without polluting ordinary sidebar lists.
const NAVIGATION_ROOTS = new Set(["library", "list"]);

// Fantasy Grounds' data folder (its modules, campaigns, extensions, vault), the first of:
//   1. KRAKEN_FG_DATA (tests and scripts);
//   2. the GM's choice in Settings > Table & Tools (setFgDataFolder, kept in the studio folder's settings.json);
//   3. FG's own choice (its Data folder setting; on Windows the DataDir value of HKCU\Software\SmiteWorks\Fantasy
//      Grounds, read alone: that key holds the FG account too), when the folder is there;
//   4. FG's default on this system.
let chosenFgData = "";
function setFgDataFolder(folder) {
  chosenFgData = String(folder ?? "").trim();
}
// The DataDir line of `reg query ... /v DataDir` (REG_SZ, or REG_EXPAND_SZ with %VARIABLES%), without a trailing slash.
function parseFgDataDir(output, env = process.env) {
  const found = /^\s*DataDir\s+REG_(EXPAND_)?SZ\s+(.+?)\s*$/m.exec(String(output ?? ""));
  if (!found) return "";
  const value = found[1] ? found[2].replace(/%([^%]+)%/g, (whole, name) => env[name] ?? whole) : found[2];
  return value.replace(/[\\/]+$/, "");
}
let fgOwn;
function fgOwnDataFolder() {
  if (fgOwn !== undefined) return fgOwn;
  fgOwn = "";
  if (process.env.KPACK_TOOLS_HEADLESS === "1") return fgOwn;
  if (process.platform === "win32") {
    try {
      const output = require("child_process").execFileSync("reg", ["query", "HKCU\\Software\\SmiteWorks\\Fantasy Grounds", "/v", "DataDir"], { encoding: "utf8", windowsHide: true, timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
      fgOwn = parseFgDataDir(output);
    } catch {
      fgOwn = "";
    }
  }
  return fgOwn;
}
// Where the folder came from: env, setting, fg (FG's own setting) or default.
function fgDataFolderInfo() {
  if (process.env.KRAKEN_FG_DATA) return { folder: process.env.KRAKEN_FG_DATA, from: "env" };
  if (chosenFgData) return { folder: chosenFgData, from: "setting" };
  const own = fgOwnDataFolder();
  if (own && fs.existsSync(own)) return { folder: own, from: "fg" };
  return { folder: fgDefaultDataFolder(), from: "default" };
}
function fgDataFolder() {
  return fgDataFolderInfo().folder;
}
// Fantasy Grounds' default data folder on each system (the user may have moved it: see fgDataFolder).
function fgDefaultDataFolder() {
  const home = os.homedir();
  if (process.platform === "win32") return path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "SmiteWorks", "Fantasy Grounds");
  const candidates = process.platform === "darwin"
    ? [path.join(home, "SmiteWorks", "Fantasy Grounds"), path.join(home, "Library", "Application Support", "SmiteWorks", "Fantasy Grounds")]
    : [path.join(home, ".smiteworks", "fgdata"), path.join(home, "SmiteWorks", "Fantasy Grounds")];
  return candidates.find((dir) => fs.existsSync(dir)) ?? candidates[0];
}

function elements(node) {
  const out = [];
  for (let child = node.firstChild; child; child = child.nextSibling) if (child.nodeType === 1) out.push(child);
  return out;
}

function innerXml(node) {
  const serializer = new XMLSerializer();
  let text = "";
  // A CDATA section (a module written by a tool: <text type="formattedtext"><![CDATA[<p>...</p>]]>): its markup, as
  // FG reads it, never the <![CDATA[ ]]> wrapper.
  for (let child = node.firstChild; child; child = child.nextSibling) text += child.nodeType === 4 ? child.data : serializer.serializeToString(child);
  return text.trim();
}

// <shortcut>: an older module's map pins (image > shortcuts); <points>: each shape of a weather mask.
const LIST_TAGS = new Set(["layer", "occluder", "light", "stroke", "path", "shortcut", "points"]);

function convert(node) {
  const type = node.getAttribute("type");
  const kids = elements(node);
  if (type === "number") {
    // A decimal comma ("0,5" lb., written on a computer set to it) is the same number.
    const value = Number((node.textContent || "").trim().replace(/^(-?\d*),(\d+)$/, "$1.$2"));
    return Number.isFinite(value) ? value : 0;
  }
  // FG's formatted text; and a "string" field written with markup in it (a 5E class's starting equipment: <p> and a
  // <list> of <li>), which FG shows as formatted: kept whole, never taken apart into fields (that kept one <li>).
  if (type === "formattedtext" || (type === "string" && kids.length)) return innerXml(node);
  if (type === "windowreference") {
    const ref = {};
    for (const kid of kids) ref[kid.tagName] = (kid.textContent || "").trim();
    return ref;
  }
  // FG writes a line break in a plain text field as the two characters \n and shows it as a line break (an NPC's
  // Spellcasting trait, a spell's lines); read as FG shows it.
  if (type === "string" && kids.length === 0) return (node.textContent || "").replace(/\\n/g, "\n");
  if (type && kids.length === 0) return node.textContent || "";
  if (kids.length === 0) {
    const text = (node.textContent || "").trim();
    return text === "" ? true : text;
  }
  // An image's repeated elements (<layer>, <occluder>, <light>, <stroke>,
  // <path>) become a list. Anything else repeated keeps the last, as before
  // (a module may write a field twice: the PHB's Magic Missile repeatbase).
  const assignField = (target, parent, key, val) => {
    const previous = Object.hasOwn(target, key) && target[key];
    const isPlain = (x) => x && typeof x === "object" && !Array.isArray(x);
    if (parent.tagName === "groups" && isPlain(previous) && isPlain(val)) {
      // Combine disjoint group members while preserving last-write behavior on collisions.
      const merged = { ...previous, ...val };
      for (const part of ["index", "spells"]) {
        if (isPlain(previous[part]) && isPlain(val[part])) {
          merged[part] = { ...previous[part], ...val[part] };
        }
      }
      target[key] = merged;
    } else {
      target[key] = val;
    }
  };
  const out = {};
  for (const kid of kids) {
    // A loose formatted link list may follow the closing text element.
    // Keep its markup instead of flattening every link onto one scalar key.
    if (kid.tagName === "linklist" && !kid.getAttribute("type")) {
      const links = elements(kid);
      if (links.length && links.every((x) => x.tagName === "link" && x.hasAttribute("recordname"))) {
        const markup = `<linklist>${innerXml(kid)}</linklist>`;
        const field = typeof out.text === "string" ? "text" : "linklist";
        out[field] = (typeof out[field] === "string" ? out[field] : "") + markup;
        continue;
      }
    }
    const value = convert(kid);
    if (!LIST_TAGS.has(kid.tagName)) assignField(out, node, kid.tagName, value);
    else if (!(kid.tagName in out)) out[kid.tagName] = value;
    else if (Array.isArray(out[kid.tagName]) && out[`__list_${kid.tagName}`]) out[kid.tagName].push(value);
    else {
      out[kid.tagName] = [out[kid.tagName], value];
      out[`__list_${kid.tagName}`] = true;
    }
  }
  for (const key of Object.keys(out)) if (key.startsWith("__list_")) delete out[key];
  return out;
}

function parseXml(text, healedOut = null) {
  const tryParse = (input) => {
    const errors = [];
    const doc = new DOMParser({
      errorHandler: { warning: () => undefined, error: (message) => errors.push(message), fatalError: (message) => errors.push(message) },
    }).parseFromString(input.replace(/^\uFEFF/, ""), "text/xml");
    return { doc, errors };
  };
  let attempt = tryParse(text);
  if (attempt.doc?.documentElement && attempt.errors.length === 0) return attempt.doc.documentElement;
  // Self-heal common real-world FG XML defects (bare &, HTML entities, control bytes, <br>, bare <).
  const { xml: cleaned, healed } = sanitizeXml(text);
  attempt = tryParse(cleaned);
  if (attempt.doc?.documentElement && attempt.errors.length === 0) {
    if (healedOut && healed.length) healedOut.push(...healed);
    return attempt.doc.documentElement;
  }
  // If xmldom still produced a usable DOM with only non-fatal warnings after sanitization,
  // allow recovery only when the root tag matches <root> and fatal errors are absent.
  const fatal = [];
  const tolerant = new DOMParser({
    errorHandler: { warning: () => undefined, error: () => undefined, fatalError: (message) => fatal.push(message) },
  }).parseFromString(cleaned, "text/xml");
  if (tolerant?.documentElement && fatal.length === 0 && /^(root|definition)$/i.test(tolerant.documentElement.tagName)) {
    if (healedOut) {
      if (healed.length) healedOut.push(...healed);
      healedOut.push({ kind: "xml-recovery", count: attempt.errors.length, note: `Recovered from ${attempt.errors.length} non-fatal XML error${attempt.errors.length === 1 ? "" : "s"} (${attempt.errors[0]})` });
    }
    return tolerant.documentElement;
  }
  throw new Error(`Could not read the module's XML: ${attempt.errors[0] ?? "empty"}`);
}

// A module's files. xmlOnly: decompress just its XML (the records), not its
// pictures (most of a big module), though every name is still listed.
function readFiles(source, { xmlOnly = false } = {}) {
  const stat = fs.statSync(source);
  if (stat.isDirectory()) {
    const all = fs.readdirSync(source, { recursive: true }).map((item) => String(item).replaceAll("\\", "/"));
    const byLower = new Map(all.map((item) => [item.toLowerCase(), item]));
    const read = (name) => {
      const clean = String(name).replaceAll("\\", "/");
      const file = path.join(source, clean);
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return fs.readFileSync(file);
      const hit = byLower.get(clean.toLowerCase());
      if (hit) {
        const resolved = path.join(source, hit);
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return fs.readFileSync(resolved);
      }
      return null;
    };
    return { get: read, list: () => all };
  }
  const names = [];
  const zip = packs.readEntries(source, (name) => {
    names.push(name.replaceAll("\\", "/"));
    return !xmlOnly || /\.xml$/i.test(name);
  });
  const byName = new Map(Object.entries(zip).map(([name, bytes]) => [name.replaceAll("\\", "/"), bytes]));
  const byLower = new Map(Object.entries(zip).map(([name, bytes]) => [name.replaceAll("\\", "/").toLowerCase(), bytes]));
  return { get: (name) => byName.get(name) ?? byLower.get(String(name).toLowerCase()) ?? null, list: () => names };
}

function slug(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

// Collect the records under one root: direct children, or the children of
// <category> elements (FG flattens categories). Book pages sit one level
// deeper: reference.refmanualdata.<page> and reference.refmanualindex.
function rootRecords(root) {
  const out = [];
  // A root that is one record itself (FG's <license static="true">: its name, text and link are fields, each with
  // its type): the root, whole.
  const fields = elements(root);
  if (root.tagName !== "reference" && fields.length && fields.every((field) => field.getAttribute("type"))) return [{ node: root, category: "", whole: true }];
  if (root.tagName === "reference") {
    for (const container of elements(root)) {
      if (container.tagName === "refmanualdata") {
        // Pages, and pages kept in categories (FG flattens them: a 3.5E Monster Manual's creatures).
        for (const page of elements(container)) {
          if (page.tagName === "category") for (const inner of elements(page)) out.push({ node: inner, category: page.getAttribute("name") || "", type: "refpage", parent: "reference.refmanualdata" });
          else out.push({ node: page, category: "", type: "refpage", parent: "reference.refmanualdata" });
        }
      } else if (referenceType(container)) {
        // A section of records of one type (reference.spelldata), by category: each record on its own, in its group.
        const parent = `reference.${container.tagName}`;
        const type = referenceType(container);
        for (const record of elements(container)) {
          if (record.tagName === "category") for (const inner of elements(record)) out.push({ node: inner, category: record.getAttribute("name") || "", type, parent });
          else out.push({ node: record, category: "", type, parent });
        }
      } else out.push({ node: container, category: "", type: "refindex", parent: "reference" });
    }
    return out;
  }
  // A list's own flag (<pregencharsheet><public />...): an empty element, not a record.
  const flag = (node) => !elements(node).length && !(node.textContent || "").trim();
  for (const child of elements(root)) {
    if (flag(child)) continue;
    if (child.tagName === "category") {
      const category = child.getAttribute("name") || "";
      for (const record of elements(child)) if (!flag(record)) out.push({ node: record, category });
    } else out.push({ node: child, category: "" });
  }
  return out;
}

// Resolve "C&C Player's Handbook" to its file: a Kraken pack of that name
// (Documents/Maelstrom VTT/Packs), the GM's FG module (<FG data>/modules), or a
// book Kraken ships (games/modules). A pack is read unless the FG module it
// was made from is newer.
function moduleFile(given) {
  const folder = path.join(fgDataFolder(), "modules");
  const bundled = path.join(__dirname, "..", "..", "games", "modules");
  const fg = [path.join(folder, `${given}.mod`), path.join(folder, given), path.join(bundled, `${given}.mod`), path.join(bundled, given)].find((candidate) => fs.existsSync(candidate)) ?? null;
  return packs.preferPack(packs.packFor(given), fg);
}
function resolveModule(nameOrPath) {
  const given = String(nameOrPath || "").trim();
  if (!given) throw new Error("Give a module name or path.");
  if (fs.existsSync(given)) return given;
  const found = moduleFile(given);
  if (found) return found;
  throw new Error(`No book "${given}" in ${packs.packFolder()} or ${path.join(fgDataFolder(), "modules")}.`);
}

// Just the wanted top-level sections of a module's XML (<npc>, <item>...),
// found by a quick scan of its tags, so a big module's book pages (most of
// its XML) are not parsed when only its creatures and gear are wanted.
function pickRoots(xml, wanted) {
  const open = xml.indexOf("<root");
  const start = open < 0 ? -1 : xml.indexOf(">", open) + 1;
  if (start <= 0) return xml;
  const parts = [];
  let depth = 0;
  let sectionStart = -1;
  let sectionName = "";
  let at = start;
  while (at < xml.length) {
    const lt = xml.indexOf("<", at);
    if (lt < 0) break;
    const next = xml[lt + 1];
    if (next === "!" || next === "?") {
      // A comment, CDATA or declaration: skip over it whole.
      const close = xml.startsWith("<!--", lt) ? xml.indexOf("-->", lt) + 3 : xml.startsWith("<![CDATA[", lt) ? xml.indexOf("]]>", lt) + 3 : xml.indexOf(">", lt) + 1;
      at = close > lt ? close : xml.length;
      continue;
    }
    const gt = xml.indexOf(">", lt);
    if (gt < 0) break;
    if (next === "/") {
      depth -= 1;
      if (depth === 0 && sectionStart >= 0) {
        if (wanted.has(sectionName)) parts.push(xml.slice(sectionStart, gt + 1));
        sectionStart = -1;
      }
      if (depth < 0) break;
    } else {
      const selfClosing = xml[gt - 1] === "/";
      if (depth === 0) {
        sectionStart = lt;
        sectionName = /^<([\w.-]+)/.exec(xml.slice(lt, Math.min(gt + 1, lt + 80)))?.[1]?.toLowerCase() ?? "";
        if (selfClosing) {
          sectionStart = -1;
          at = gt + 1;
          continue;
        }
      }
      if (!selfClosing) depth += 1;
    }
    at = gt + 1;
  }
  return `<root>${parts.join("")}</root>`;
}

// An NPC written in the official C&C ruleset's fields (monsterac, monsterhd,
// monsteratk text: the B series) in SiegeCore's, as the tracker reads them:
// ac.total, hd "4d8", hptotal, bth = hit dice (C&C), primeset from the saves
// (P, M, P/M), attacks parsed from "Pole arm (1d10), Dagger (1d4)".
function siegeNpc(data) {
  if (data.ac || data.monsterac === undefined) return data;
  const out = { ...data };
  const ac = parseInt(String(data.monsterac), 10);
  if (Number.isFinite(ac)) out.ac = { total: ac };
  const hdText = String(data.monsterhd ?? data.hd ?? "");
  const hdMatch = /^(\d+)(?:([+-]\d+)\((d\d+)\)|\((d\d+)\)([+-]\d+)?|(d\d+)([+-]\d+)?)$/i.exec(hdText.replace(/\s+/g, ""));
  if (hdMatch) {
    const [, count, before, dieBefore, dieAfter, after, plain, bonus] = hdMatch;
    out.hd = count + (dieBefore || dieAfter || plain) + (before || after || bonus || "");
    if (!plain) {
      out.hdtext = hdText;
      out.bth = Number(count);
    }
  }
  const hp = Number(data.monsterhp ?? data.hp);
  if (hp > 0) out.hptotal = hp;
  const saves = String(data.saves ?? data.Saves ?? "").toUpperCase();
  out.primeset = saves.includes("P") && saves.includes("M") ? "both" : saves.includes("M") ? "mental" : saves.includes("P") ? "physical" : "";
  if (data.monstermove) out.speed = String(data.monstermove);
  if (data.monsterintelligence) out.intelligence = String(data.monsterintelligence);
  if (data.monsteralignment && !data.alignment) out.alignment = String(data.monsteralignment);
  if (data.sa) out.specialabilities = String(data.sa);
  out.attackstext = String(data.monsteratk ?? "");
  const attacks = {};
  let n = 1;
  // "2 claws (1d4), bite (1d8)", "Pole arm (1d10), Dagger (1d4)", "Sword (1d8) or bow (1d6)".
  for (const part of String(data.monsteratk ?? "").split(/,|\bor\b|\band\b/i)) {
    const match = /^\s*(?:(\d+)\s+)?([^()]+?)\s*\(([^)]*)\)/.exec(part);
    if (!match) continue;
    const damage = /\d*d\d+(?:\s*[+-]\s*\d+)?/i.exec(match[3])?.[0]?.replace(/\s+/g, "") ?? "";
    const name = match[2].trim().replace(/^./, (c) => c.toUpperCase());
    const ranged = /bow|crossbow|sling|javelin|dart|spit|breath/i.test(name);
    for (let i = 0; i < Math.max(1, Math.min(4, Number(match[1]) || 1)); i += 1) {
      attacks[`a${String(n).padStart(2, "0")}`] = { name: Number(match[1]) > 1 ? `${name.replace(/s$/, "")} ${i + 1}` : name, bth: 0, attacktype: ranged ? "ranged" : "melee", damage };
      n += 1;
    }
  }
  // "By weapon": a weapon of the CK's choosing, 1d6 until it is set.
  if (n === 1 && /by weapon/i.test(String(data.monsteratk ?? ""))) attacks.a01 = { name: "By Weapon", bth: 0, attacktype: "melee", damage: "1d6" }, (n = 2);
  if (n > 1) out.attacks = attacks;
  return out;
}

// Prices the books leave out (C&C gives none for a staff or a sling; 3.5E
// neither): Kraken's own, after 5E's where it has one, so every common item
// can be bought. A natural weapon (Fist) stays without one.
const KRAKEN_PRICES = {
  staff: "5 gp",
  sling: "1 sp",
  club: "1 sp",
  rock: "0 cp",
  "dust, bag of": "1 cp",
  "holy symbol, chalk": "1 cp",
  "bedroll, fur lining": "5 sp",
  jewelry: "10 gp",
  "jewelry (varied)": "10 gp",
  "signet ring": "15 gp",
  "liquor, cask": "25 gp",
};
function priced(item) {
  const name = String(item.name ?? "").trim().toLowerCase();
  const cost = String(item.cost ?? "").trim();
  if (!(name in KRAKEN_PRICES) || /^[\d.]+\s*(pp|gp|ep|sp|cp)$/i.test(cost)) return item;
  return { ...item, cost: KRAKEN_PRICES[name], ...(cost ? { bookcost: cost } : {}), krakenprice: 1 };
}

// Modules converted once, as Foundry's packs: a module's records (and the
// pictures it holds) kept on disk as JSON, by the module file's size and time
// and by this converter's own code, so reading one again takes milliseconds
// (C&C Monsters & Treasure: 7 s parsed, 12 ms from its copy). The folder is
// the app's (KRAKEN_MODULE_CACHE, else the backend's KRAKEN_USER_DATA); with
// none, modules are parsed each time.
const crypto = require("crypto");
const CONVERTER = crypto
  .createHash("sha1")
  .update(fs.readFileSync(__filename))
  .update(fs.readFileSync(path.join(__dirname, "fgSanitizer.cjs")))
  .digest("hex")
  .slice(0, 12);
function cacheFolder() {
  if (process.env.KRAKEN_MODULE_CACHE) return process.env.KRAKEN_MODULE_CACHE;
  return process.env.KRAKEN_USER_DATA ? path.join(process.env.KRAKEN_USER_DATA, "module-cache") : "";
}
const converted = new Map(); // cache file -> the read module, the last few
function cachedPath(file) {
  const folder = cacheFolder();
  if (!folder) return "";
  const stat = fs.statSync(file);
  const key = crypto.createHash("sha1").update(`${path.resolve(file)}|${stat.size}|${Math.round(stat.mtimeMs)}|${CONVERTER}`).digest("hex");
  return path.join(folder, `${key}.json`);
}
// The sections a record came from (its FG path's first part), for a reader that wants only some.
const sectionOf = (record) => String(record.data?.fgPath ?? "").split(/[.@]/)[0].toLowerCase();
// A record a reader wants: by its section, or by its type (a 3.5E book's
// classes come from its <reference> section as records of type "class").
const wantedRecord = (only, record) => only.has(sectionOf(record)) || only.has(record.type);
function readModule(nameOrPath, { only = null } = {}) {
  const file = resolveModule(nameOrPath);
  const cached = cachedPath(file);
  if (cached) {
    let whole = converted.get(cached);
    if (!whole && fs.existsSync(cached)) {
      try {
        whole = JSON.parse(fs.readFileSync(cached, "utf8"));
        whole.info.file = file;
      } catch {
        whole = null;
      }
    }
    if (!whole) {
      whole = parseModule(file, null);
      try {
        fs.mkdirSync(path.dirname(cached), { recursive: true });
        fs.writeFileSync(`${cached}.tmp`, JSON.stringify(whole));
        fs.renameSync(`${cached}.tmp`, cached);
      } catch {
        /* read again next time */
      }
    }
    converted.set(cached, whole);
    if (converted.size > 6) converted.delete(converted.keys().next().value);
    return only ? { ...whole, records: whole.records.filter((record) => wantedRecord(only, record)) } : whole;
  }
  return parseModule(file, only);
}

// A module made ready to read in milliseconds: converted in a worker thread
// (one module at a time) if its copy is not on disk yet, so the backend's own
// thread (the table server) never parses one. Resolves when it is ready.
let converting = Promise.resolve();
const preparing = new Map();
function prepareModule(nameOrPath) {
  let file;
  let cached;
  try {
    file = resolveModule(nameOrPath);
    cached = cachedPath(file);
  } catch {
    return Promise.resolve(false);
  }
  if (!cached || fs.existsSync(cached)) return Promise.resolve(true);
  if (preparing.has(cached)) return preparing.get(cached);
  const { Worker } = require("worker_threads");
  const done = (converting = converting.then(
    () =>
      new Promise((resolve) => {
        const worker = new Worker(path.join(__dirname, "convertWorker.cjs"), { workerData: { file } });
        worker.once("message", (message) => resolve(Boolean(message?.ok)));
        worker.once("error", () => resolve(false));
        worker.once("exit", () => resolve(fs.existsSync(cached)));
      }),
  )).finally(() => preparing.delete(cached));
  preparing.set(cached, done);
  return done;
}

// FG's 3.5E (and Pathfinder) rulebooks keep their classes, races, feats,
// skills, spells and gear under <reference> (reference.classes, by category),
// not as records of their own: each becomes a record of its type here
// (reference.classes.id-00001, type "class"), as a 5E book's are, so a
// campaign's activation and the 3.5E rules find them. FG's 2E books do the
// same in the "...data" sections its ruleset maps (reference.spelldata,
// reference.classdata...), and keep story text in reference.encounters and
// their "Story Reference" entries in reference.hiddenstory.
const REFERENCE_TYPES = {
  classes: "class", races: "race", feats: "feat", skills: "skill", spells: "spell", equipment: "item", tables: "table",
  classdata: "class", racedata: "race", skilldata: "skill", spelldata: "spell", npcdata: "npc", equipmentdata: "item", magicitemdata: "item", magicrefitemdata: "item",
  backgrounddata: "background", questdata: "quest", encounters: "encounter", hiddenstory: "hiddenstory",
  // FG's 5E store books (the 2014 PHB and DMG): feats, subclasses, the DMG's encounters, random encounters and story
  // templates.
  featdata: "feat", class_specializationdata: "class_specialization", battles: "battle", battlerandoms: "battlerandom", storytemplates: "storytemplate",
};
// Sections other books keep their records in under other names: 3.5E's weapons, armour, magic items and special
// abilities, Descending Darkness's items and creatures, a 5E book's pictures.
Object.assign(REFERENCE_TYPES, {
  weapon: "item", armor: "item", magicitems: "item", items: "item", specialabilities: "specialability",
  npc: "npc", npcs: "npc", backgrounds: "background", imagedata: "image",
});
// A section no list names that still holds records (each an element with its own <name>, maybe in categories): its
// records too, each of the section's own type ("traits" -> "trait"), never one lump. FG's sidebar lists (imagelists,
// equipmentlists...) and the book's own index are not records.
function referenceType(container) {
  if (REFERENCE_TYPES[container.tagName]) return REFERENCE_TYPES[container.tagName];
  if (/lists$|^refmanual/.test(container.tagName)) return null;
  const children = elements(container).flatMap((child) => (child.tagName === "category" ? elements(child) : [child]));
  const named = children.filter((child) => elements(child).some((field) => field.tagName === "name" && !elements(field).length));
  if (!children.length || named.length < children.length / 2) return null;
  return container.tagName.replace(/data$/, "").replace(/ies$/, "y").replace(/s$/, "") || null;
}
const REFERENCE_SECTION = new RegExp(String.raw`<reference[\s>][\s\S]*?<(${Object.keys(REFERENCE_TYPES).join("|")})[\s>]`);
function spreadReference(records) {
  const out = [];
  for (const record of records) {
    const match = record.type === "refindex" ? /^reference\.([a-z_]+)@(.*)$/.exec(String(record.data?.fgPath ?? "")) : null;
    const type = match ? REFERENCE_TYPES[match[1]] : null;
    if (!type) {
      out.push(record);
      continue;
    }
    const prefix = String(record.id).split(":")[0];
    const groups = [];
    const category = record.data.category;
    if (Array.isArray(category)) groups.push(...category.map((group) => ({ name: "", items: group })));
    else if (category && typeof category === "object") groups.push({ name: "", items: category });
    for (const [key, value] of Object.entries(record.data)) if (key !== "category" && key !== "fgPath" && value && typeof value === "object" && typeof value.name === "string") groups.push({ name: "", items: { [key]: value } });
    for (const group of groups) {
      for (const [key, value] of Object.entries(group.items ?? {})) {
        if (!value || typeof value !== "object" || typeof value.name !== "string") continue;
        const fgPath = `reference.${match[1]}.${key}`;
        out.push({ id: `${prefix}:${fgPath}`.slice(0, 160), type, name: value.name, visibility: record.visibility, source: record.source, data: { ...value, fgPath: `${fgPath}@${match[2]}` } });
      }
    }
  }
  return [...out, ...nestedSubraces(out)];
}
// FG's 2014 5E races keep their subraces inside the race (reference.racedata.dwarf.subraces.hilldwarf); a 2024 book
// has them as race_subrace records naming their race. Each nested one becomes such a record too, so every reader of
// the book (the wizard, the Races list, the character builder) finds Hill Dwarf as it finds a 2024 book's.
function nestedSubraces(records) {
  const have = new Set(records.filter((record) => record.type === "race_subrace").map((record) => `${String(record.data?.race ?? "").toLowerCase()}|${String(record.name).toLowerCase()}`));
  const out = [];
  for (const race of records) {
    if (race.type !== "race" || !race.data?.subraces || typeof race.data.subraces !== "object") continue;
    const [path, module] = String(race.data.fgPath ?? "").split("@");
    for (const [key, sub] of Object.entries(race.data.subraces)) {
      if (!sub || typeof sub !== "object" || typeof sub.name !== "string") continue;
      if (have.has(`${race.name.toLowerCase()}|${sub.name.toLowerCase()}`)) continue;
      const fgPath = `${path || "reference.racedata"}.subraces.${key}`;
      out.push({ id: `${race.id}.subraces.${key}`.slice(0, 160), type: "race_subrace", name: sub.name, visibility: race.visibility, source: race.source, data: { ...sub, race: race.name, fgPath: module ? `${fgPath}@${module}` : fgPath } });
    }
  }
  return out;
}

// Every text in a record with FG's written line break (the two characters \n) as a line break.
function lineBreaks(value) {
  if (typeof value === "string") return value.includes("\\n") ? value.replace(/\\n/g, "\n") : value;
  if (Array.isArray(value)) return value.map(lineBreaks);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, lineBreaks(item)]));
  return value;
}

// An XML file's text in the encoding it declares, as FG reads it: most FG modules say iso-8859-1 (a 3.5E book's
// "1½ times your Strength bonus"), read as Windows-1252 (its superset, as FG on Windows writes it); a file that
// says so but holds UTF-8 (written by a tool: "Hog’s Breath") is read as UTF-8, its own bytes.
function xmlText(bytes) {
  const head = Buffer.from(bytes.subarray(0, 200)).toString("latin1");
  const declared = (/encoding\s*=\s*["']([^"']+)["']/i.exec(head)?.[1] ?? "utf-8").toLowerCase();
  if (/^utf-?8$/.test(declared)) return strFromU8(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(/^(iso-8859-1|latin-?1|us-ascii|ascii)$/.test(declared) ? "windows-1252" : declared).decode(bytes);
  }
}

function parseModule(file, only) {
  // A Kraken pack: its records are already Kraken's, as JSON.
  if (packs.isPack(file)) {
    const pack = packs.readPack(file);
    // A pack made before the reader turned FG's \n into line breaks keeps the two characters: read them as FG shows them.
    pack.records = spreadReference(pack.records.map((record) => lineBreaks(record)));
    pack.navigation = only ? [] : (Array.isArray(pack.navigation) ? pack.navigation.map((record) => lineBreaks(record)) : []);
    return only ? { ...pack, records: pack.records.filter((record) => wantedRecord(only, record)) } : pack;
  }
  const files = readFiles(file, { xmlOnly: true });
  const definitionBytes = files.get("definition.xml");
  if (!definitionBytes) throw new Error("That is not a .mod module (no definition.xml).");
  const xmlHealed = [];
  const definition = parseXml(xmlText(definitionBytes), xmlHealed);
  const field = (tag) => {
    const found = elements(definition).find((node) => node.tagName === tag);
    return found ? (found.textContent || "").trim() : "";
  };
  const name = field("name") || path.basename(file, ".mod");
  const info = { name, displayName: field("displayname") || name, category: field("category") || "", ruleset: field("ruleset"), author: field("author"), file };
  // A name with no Latin letters or digits (Japanese, Russian...) gets a short hash of the whole name, so two
  // such books never share record ids (every other book keeps the ids its campaigns already link to).
  const plain = slug(name);
  const prefix = plain || `book-${crypto.createHash("sha1").update(String(name)).digest("hex").slice(0, 10)}`;
  const records = [];
  const navigation = [];
  const seen = new Set();
  const seenNav = new Set();
  // Precedence: db.xml (GM) first, then common.xml (shared), then client.xml (player).
  // Once a path is recorded from db.xml, later public files never overwrite or broaden its visibility.
  for (const [part, visibility] of [
    ["db.xml", "gm"],
    ["common.xml", "all"],
    ["client.xml", "all"],
  ]) {
    const bytes = files.get(part);
    if (!bytes) continue;
    const text = xmlText(bytes);
    // A 3.5E book keeps its classes, races, gear... under <reference>: that section too, when they are wanted.
    const wanted = only && [...only].some((type) => Object.values(REFERENCE_TYPES).includes(type)) && REFERENCE_SECTION.test(text) ? new Set([...only, "reference"]) : only;
    const preSanitized = wanted ? sanitizeXml(text).xml : text;
    const root = parseXml(wanted ? pickRoots(preSanitized, wanted) : text, xmlHealed);
    for (const typeNode of elements(root)) {
      const type = typeNode.tagName.toLowerCase();
      const isNav = NAVIGATION_ROOTS.has(type);
      if (isNav && only) continue;
      for (const { node, category, type: innerType, parent, whole } of rootRecords(typeNode)) {
        const fgPath = whole ? typeNode.tagName : `${parent ?? typeNode.tagName}.${node.tagName}`;
        const bucketSeen = isNav ? seenNav : seen;
        if (bucketSeen.has(fgPath)) continue;
        bucketSeen.add(fgPath);
        const data = convert(node);
        let converted = data && typeof data === "object" ? data : { value: data };
        // A contents record FG wraps whole in one <category> (refmanualindex > category > chapters): its chapters.
        if (!isNav && (innerType ?? type) === "refindex" && !converted.chapters && converted.category?.chapters) {
          const { category: wrapper, ...rest } = converted;
          converted = { ...rest, chapters: wrapper.chapters };
        }
        const kind = innerType ?? type;
        const fields = isNav ? converted : kind === "npc" ? siegeNpc(converted) : kind === "item" ? priced(converted) : converted;
        const isPublic = visibility === "all" || fields.public === true;
        const fullId = `${prefix}:${fgPath}`;
        const safeId = fullId.length <= 160 ? fullId : `${fullId.slice(0, 149)}-${crypto.createHash("sha1").update(fullId).digest("hex").slice(0, 10)}`;
        const entry = {
          id: safeId,
          type: innerType ?? type,
          name: typeof fields.name === "string" ? fields.name : node.tagName,
          visibility: isPublic ? "all" : "gm",
          source: name,
          data: { ...fields, fgPath: `${fgPath}@${name}`, ...(category ? { fgCategory: category } : {}) },
        };
        if (isNav) navigation.push(entry);
        else records.push(entry);
      }
    }
  }
  // Synthesize pregencharsheet collection descriptor when pregen records exist without an explicit list descriptor
  // (matches Core's navigation contract; visibility is "all" only when at least one pregen is public).
  if (!only && !seenNav.has("pregencharsheet") && records.some((r) => r.type === "pregencharsheet")) {
    const hasPublicPregen = records.some((r) => r.type === "pregencharsheet" && r.visibility === "all");
    seenNav.add("pregencharsheet");
    navigation.push({
      id: `${prefix}:pregencharsheet`.slice(0, 160),
      type: "list",
      name: "Pregenerated Characters",
      visibility: hasPublicPregen ? "all" : "gm",
      source: name,
      data: { name: "Pregenerated Characters", recordtype: "pregencharsheet", source: "pregencharsheet", fgPath: `pregencharsheet@${name}` },
    });
  }
  // Its media files: pictures, and the sounds, music and video a book's Assets play.
  const allEntries = files.list();
  const images = allEntries.filter((item) => /\.(png|jpe?g|webp|gif|webm|mp4|ogg|mp3|wav|m4a)$/i.test(item));
  // FG Unity map packs (no db.xml, or maps paired with images/<Map>.xml sidecars holding gridsize/gridoffset/occluders/lights):
  // synthesize real Maelstrom image records with collision-resistant identities and full field preservation (including 0 / false).
  const sidecarDiagnostics = { expectedPairs: 0, synthesized: 0, issues: [] };
  const wantImages = !only || only.has("image");
  if (wantImages) {
    const existingByBitmap = new Map();
    const recordLayer = (bm, entry) => {
      if (!bm) return;
      if (!existingByBitmap.has(bm)) existingByBitmap.set(bm, []);
      existingByBitmap.get(bm).push(entry);
    };
    for (const r of records) {
      if (r.type !== "image" || !r.data?.image || typeof r.data.image !== "object") continue;
      const rawLayers = r.data.image.layers?.layer;
      let foundLayer = false;
      for (const layer of Array.isArray(rawLayers) ? rawLayers : rawLayers ? [rawLayers] : []) {
        const bm = String(layer?.bitmap ?? "").split("@")[0].replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
        if (bm) {
          recordLayer(bm, { record: r, layer });
          foundLayer = true;
        }
      }
      if (!foundLayer && typeof r.data.image.bitmap === "string") {
        const bm = r.data.image.bitmap.split("@")[0].replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
        if (bm) recordLayer(bm, { record: r, layer: null });
      }
    }
    const xmlByStem = new Map();
    const xmlByStemExact = new Map();
    for (const entry of allEntries) {
      if (!/\.xml$/i.test(entry)) continue;
      const lower = entry.toLowerCase();
      if (lower === "definition.xml" || lower === "db.xml" || lower === "client.xml" || lower === "common.xml") continue;
      const stemExact = entry.replace(/\.xml$/i, "");
      const stemLower = lower.replace(/\.xml$/i, "");
      xmlByStemExact.set(stemExact, entry);
      if (!xmlByStem.has(stemLower)) xmlByStem.set(stemLower, []);
      xmlByStem.get(stemLower).push(entry);
    }
    const hasOwn = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined;
    for (const imgEntry of images) {
      if (!/\.(png|jpe?g|webp|gif)$/i.test(imgEntry)) continue;
      const lowerImg = imgEntry.toLowerCase();
      const stemExact = imgEntry.replace(/\.[^.]+$/, "");
      const stemLower = lowerImg.replace(/\.[^.]+$/, "");
      let sidecarPath = xmlByStemExact.get(stemExact) ?? null;
      if (!sidecarPath) {
        const candidates = xmlByStem.get(stemLower) ?? [];
        if (candidates.length === 1) sidecarPath = candidates[0];
        else if (candidates.length > 1) {
          sidecarDiagnostics.issues.push({ code: "SIDECAR_AMBIGUOUS", bitmap: imgEntry, candidates });
          continue;
        }
      }
      if (!sidecarPath) continue;
      // If db.xml already declares this image, merge the sidecar's LOS occluders, lights, ambient, and grid into it
      // rather than skipping the sidecar (FG Unity stores LOS/lighting in sidecar XMLs alongside db.xml image records).
      if (existingByBitmap.has(lowerImg)) {
        const sidecarBytes = files.get(sidecarPath);
        if (!sidecarBytes) continue;
        try {
          const sidecarRoot = parseXml(xmlText(sidecarBytes), xmlHealed);
          const sidecar = convert(sidecarRoot);
          if (!sidecar || typeof sidecar !== "object" || Object.keys(sidecar).length === 0) continue;
          for (const { record, layer } of existingByBitmap.get(lowerImg)) {
            const imgObj = record.data.image;
            for (const [k, v] of Object.entries(sidecar)) {
              if (k === "occluders" || k === "lights" || k === "layers") continue;
              if (v !== undefined && !hasOwn(imgObj, k)) imgObj[k] = v;
            }
            const target = layer ?? imgObj;
            if (hasOwn(sidecar, "occluders") && !hasOwn(target, "occluders")) target.occluders = sidecar.occluders;
            if (hasOwn(sidecar, "lights") && !hasOwn(target, "lights")) target.lights = sidecar.lights;
          }
        } catch (err) {
          sidecarDiagnostics.issues.push({ code: "SIDECAR_PARSE_ERROR", bitmap: imgEntry, sidecar: sidecarPath, message: err instanceof Error ? err.message : String(err) });
        }
        continue;
      }
      sidecarDiagnostics.expectedPairs += 1;
      const sidecarBytes = files.get(sidecarPath);
      if (!sidecarBytes) {
        sidecarDiagnostics.issues.push({ code: "SIDECAR_UNREADABLE", bitmap: imgEntry, sidecar: sidecarPath });
        continue;
      }
      try {
        const sidecarRoot = parseXml(xmlText(sidecarBytes), xmlHealed);
        const sidecar = convert(sidecarRoot);
        if (!sidecar || typeof sidecar !== "object" || Object.keys(sidecar).length === 0) {
          // Empty stub XML sidecars (e.g. SmiteWorks art-pack brush stubs containing only <root></root>)
          // carry no map/LOS/grid data and are not expected map records.
          sidecarDiagnostics.expectedPairs -= 1;
          continue;
        }
        const baseName = path.posix.basename(imgEntry).replace(/\.[^.]+$/, "");
        // Collision-resistant identity derived from the full relative path including extension
        const pathHash = crypto.createHash("sha1").update(imgEntry).digest("hex").slice(0, 10);
        const readable = slug(stemLower).slice(0, 36) || "map";
        const fgPath = `image.sidecar-${readable}-${pathHash}`;
        if (seen.has(fgPath)) {
          sidecarDiagnostics.issues.push({ code: "SIDECAR_DUPLICATE_ID", bitmap: imgEntry, fgPath });
          continue;
        }
        seen.add(fgPath);
        const imagePayload = {};
        for (const [k, v] of Object.entries(sidecar)) {
          if (k === "occluders" || k === "lights" || k === "layers") continue;
          if (v !== undefined) imagePayload[k] = v;
        }
        const primaryLayer = {
          name: baseName,
          type: "image",
          bitmap: `${imgEntry}@${name}`,
          ...(hasOwn(sidecar, "occluders") ? { occluders: sidecar.occluders } : {}),
          ...(hasOwn(sidecar, "lights") ? { lights: sidecar.lights } : {}),
        };
        if (hasOwn(sidecar, "layers") && sidecar.layers && typeof sidecar.layers === "object") {
          const existingLayers = Array.isArray(sidecar.layers.layer) ? sidecar.layers.layer : sidecar.layers.layer ? [sidecar.layers.layer] : [];
          imagePayload.layers = { ...sidecar.layers, layer: [primaryLayer, ...existingLayers] };
        } else {
          imagePayload.layers = { layer: primaryLayer };
        }
        records.push({
          id: `${prefix}:${fgPath}`.slice(0, 160),
          type: "image",
          name: baseName,
          visibility: "gm",
          source: name,
          data: {
            name: baseName,
            fgPath: `${fgPath}@${name}`,
            sourcePath: imgEntry,
            sidecarPath,
            image: imagePayload,
          },
        });
        sidecarDiagnostics.synthesized += 1;
      } catch (err) {
        sidecarDiagnostics.issues.push({ code: "SIDECAR_PARSE_ERROR", bitmap: imgEntry, sidecar: sidecarPath, message: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  const spread = spreadReference(records);
  const { mediaHealed, missingMedia } = healMediaReferences(spread, images, name);
  const report = buildFgReport({ moduleName: name, records: spread, navigation, fileList: images, xmlHealed, mediaHealed, missingMedia });
  if (sidecarDiagnostics.expectedPairs > 0 || sidecarDiagnostics.issues.length > 0) {
    report.sidecars = sidecarDiagnostics;
  }
  return { info, records: spread, navigation, images, report };
}

// Put a module's records into a campaign's record store, replacing any
// earlier import of the same module. only: just these record types.
// keep: add to what the store has of this module (records of the kinds read take their place by id), not
// replace it all.
function importModule(store, seat, nameOrPath, { only = null, keep = false } = {}) {
  const read = readModule(nameOrPath, { only });
  const { info, images } = read;
  const records = only ? read.records.filter((record) => only.has(record.type)) : read.records;
  if (!keep) for (const old of store.list({ source: info.name })) store.remove(old.id, seat);
  const counts = {};
  for (const record of records) {
    // One already there under this id (a creature the Library added from this
    // module before it was a book): the book's copy takes its place, same id.
    if (store.get(record.id)) store.remove(record.id, seat);
    store.create(record, seat);
    counts[record.type] = (counts[record.type] ?? 0) + 1;
  }
  return { module: info, records: records.length, counts, images: images.length };
}

function listModules() {
  const folder = path.join(fgDataFolder(), "modules");
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .filter((name) => name.toLowerCase().endsWith(".mod"))
    .map((name) => name.slice(0, -4));
}

// An FG XML file (an exported character, say) as JSON, with the same field conversion.
function convertXml(text) {
  return convert(parseXml(text));
}

// A picture a record names, read from inside its module: "images/mt-101.webp"
// (the record's own module) or "tokens/mt-ogre.webp@Other Module". Only that
// picture is unpacked (a module's maps can be hundreds of megabytes; unpacking
// all of it for one cover froze the app). Retain only requested entries, never
// entire archives. A near match keeps its actual MIME type in the same entry.
const pictures = new Map();
const MAX_PICTURE_BYTES = 64 * 1024 * 1024;
const MAX_PICTURES = 512;
let pictureBytes = 0;
// A book's media, as its Assets serve them (sounds and video to the GM; books.cjs media()).
const PICTURE_TYPES = { ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webm": "video/webm", ".mp4": "video/mp4", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4" };
// Whether a picture's path stays inside its module: no "..", no drive, no
// absolute path (a record's picture is words anyone may have written).
function insideModule(wanted) {
  return wanted !== "" && !/^[a-z]:/i.test(wanted) && !wanted.split("/").some((part) => part === ".." || part === ".");
}
// "<file>@<module>" names another module by its name only: a record's words
// never point at a folder or file of the GM's disk (only the module the record
// came from, set by the GM's import, may be a path).
function namedModule(name) {
  const given = String(name || "").trim();
  if (!given || /[\\/:]/.test(given) || given.startsWith(".")) throw new Error("Not a module name.");
  const found = moduleFile(given);
  if (found) return found;
  throw new Error(`No module "${given}".`);
}

const unescapeXmlEntities = (s) =>
  String(s ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

function isSameOwnModule(other, ownModule) {
  const o = unescapeXmlEntities(other).trim();
  const own = String(ownModule ?? "").trim();
  if (!o || !own) return false;
  if (o === own) return true;
  if (!fs.existsSync(own)) return false;
  const base = path.basename(own, path.extname(own));
  if (base.toLowerCase() === o.toLowerCase()) return true;
  if (packs.isPack(own)) {
    try {
      const m = packs.readManifest(own);
      if (String(m?.name ?? "").trim().toLowerCase() === o.toLowerCase()) return true;
    } catch {
      /* ignore */
    }
  } else if (fs.statSync(own).isDirectory()) {
    const defPath = path.join(own, "definition.xml");
    if (fs.existsSync(defPath)) {
      try {
        const m = /<name[^>]*>([^<]+)<\/name>/i.exec(fs.readFileSync(defPath, "utf8").slice(0, 4096));
        if (m && unescapeXmlEntities(m[1]).trim().toLowerCase() === o.toLowerCase()) return true;
      } catch {
        /* ignore */
      }
    }
  } else if (/\.mod$/i.test(own)) {
    try {
      const found = packs.readEntries(own, (n) => n.replaceAll("\\", "/").toLowerCase() === "definition.xml");
      const bytes = Object.values(found)[0];
      if (bytes) {
        const m = /<name[^>]*>([^<]+)<\/name>/i.exec(Buffer.from(bytes).toString("utf8").slice(0, 4096));
        if (m && unescapeXmlEntities(m[1]).trim().toLowerCase() === o.toLowerCase()) return true;
      }
    } catch {
      /* ignore */
    }
  }
  return false;
}

function modulePicture(reference, ownModule) {
  const parts = String(reference ?? "").split("@");
  if (parts.length > 2) return null;
  const [inner, other] = parts;
  const sameOwn = other ? isSameOwnModule(other, ownModule) : false;
  const moduleName = (other && !sameOwn ? other : ownModule || "").trim();
  let mime = PICTURE_TYPES[path.extname(inner).toLowerCase()];
  if (!inner || !moduleName || !mime) return null;
  const wanted = inner.replace(/^\/+/, "").replaceAll("\\", "/");
  if (!insideModule(wanted)) return null;
  let source;
  let stat;
  try {
    source = other && !sameOwn ? namedModule(other) : resolveModule(moduleName);
    stat = fs.statSync(source);
  } catch {
    return null;
  }
  const key = `${source}|${stat.size}|${stat.mtimeMs}|${wanted.toLowerCase()}`;
  const kept = pictures.get(key);
  if (kept) {
    pictures.delete(key);
    pictures.set(key, kept);
    return { bytes: Buffer.from(kept.bytes), mime: kept.mime };
  }
  let bytes = null;
  try {
    if (stat.isDirectory()) {
      const file = path.resolve(source, wanted);
      bytes = file.startsWith(path.resolve(source) + path.sep) && fs.existsSync(file) ? fs.readFileSync(file) : null;
    } else {
      const lower = wanted.toLowerCase();
      // Not at its path (a record naming "campaign/images/Sea-Hag.webp" for the book's "images/Sea Hag.webp"): the
      // one picture of the same name, its spaces, dashes and case aside.
      const loose = (name) => path.posix.basename(name.replaceAll("\\", "/").toLowerCase()).replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/g, "");
      const near = loose(wanted);
      let exact = null;
      const close = [];
      const found = packs.readEntries(source, (entry) => {
        const name = entry.replaceAll("\\", "/").toLowerCase();
        if (name === lower) {
          exact = entry;
          return true;
        }
        if (!exact && near && PICTURE_TYPES[path.extname(name)] && loose(name) === near) close.push(entry);
        return false;
      });
      // Of several, the one of the same kind of file (a .webp picture, not the .png token of that name).
      const sameKind = close.filter((name) => path.extname(name).toLowerCase() === path.extname(lower));
      const pick = exact ?? (close.length === 1 ? close[0] : sameKind.length === 1 ? sameKind[0] : null);
      if (!pick) return null;
      bytes = exact ? found[exact] : packs.readEntries(source, [pick])[pick];
      mime = PICTURE_TYPES[path.extname(pick).toLowerCase()] ?? mime;
    }
  } catch {
    return null;
  }
  if (!bytes) return null;
  if (bytes.length > MAX_PICTURE_BYTES) return { bytes: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length), mime };
  pictures.set(key, { bytes, mime });
  pictureBytes += bytes.length;
  while (pictureBytes > MAX_PICTURE_BYTES || pictures.size > MAX_PICTURES) {
    const [oldest, value] = pictures.entries().next().value;
    pictures.delete(oldest);
    pictureBytes -= value.bytes.length;
  }
  return { bytes: Buffer.from(bytes), mime };
}

function releaseModuleCaches() {
  converted.clear();
  pictures.clear();
  pictureBytes = 0;
}

// converterVersion: this reader's own version (its code's hash); a campaign whose book records were read by another
// reads them again (a newer reader makes 2014 subraces records of their own).
module.exports = { readModule, prepareModule, importModule, listModules, fgDataFolder, fgDataFolderInfo, setFgDataFolder, parseFgDataDir, fgDefaultDataFolder, convertXml, modulePicture, resolveModule, releaseModuleCaches, siegeNpc, priced, converterVersion: CONVERTER };
