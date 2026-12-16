"use strict";
// Headless KPACK v3 / game.json v2 Converter & Verifier (@maelstrom/kpack-tools)
// Zero Electron, zero sharp, zero OS registry lookups, zero implicit global folders.
// Works both in-repo (resolving single-source modules from ../../electron & ../../shared)
// and in the standalone packaged artifact (resolving bundled ./runtime/).

process.env.KPACK_TOOLS_HEADLESS = "1";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { strFromU8 } = require("fflate");

const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
const VERSION = PKG.version;
const CONTRACT_VERSION = "kpack-v3/game-v2";
const ADAPTER_VERSIONS = {
  fg: "fg-adapter@1.1.0",
  foundry: "foundry-adapter@1.1.0",
  kpack: "kpack-native@3.0.0",
};

// Locate single-source runtime modules: bundled ./runtime/ in standalone artifact, else repo ../../electron + ../../shared
const isBundled = fs.existsSync(path.join(__dirname, "runtime", "packs.cjs"));
const runtimeDir = isBundled ? path.join(__dirname, "runtime") : path.join(__dirname, "..", "..", "electron");
const sharedDir = isBundled ? path.join(__dirname, "runtime", "shared") : path.join(__dirname, "..", "..", "shared");

const packs = require(path.join(runtimeDir, "packs.cjs"));
const fgModule = require(path.join(runtimeDir, "importers", "fgModule.cjs"));
const fgMaps = require(path.join(runtimeDir, "importers", "fgMaps.cjs"));
const fgSanitizer = require(path.join(runtimeDir, "importers", "fgSanitizer.cjs"));
const foundryModule = require(path.join(runtimeDir, "importers", "foundryModule.cjs"));

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function archiveDigest(filePath) {
  return sha256Buffer(fs.readFileSync(filePath));
}

// Deterministic canonical JSON serialization (sorts object keys, preserves array order and all values including 0/false/"")
function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

// Deterministic source content digest over sorted relative paths + file sizes + SHA-256 hashes
function sourceDigest(sourcePath) {
  const full = path.resolve(String(sourcePath));
  const stat = fs.statSync(full);
  if (stat.isFile()) {
    return sha256Buffer(fs.readFileSync(full));
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile()) files.push(p);
    }
  };
  walk(full);
  files.sort((a, b) => a.localeCompare(b));
  const h = crypto.createHash("sha256");
  for (const file of files) {
    const rel = path.relative(full, file).replaceAll("\\", "/");
    const bytes = fs.readFileSync(file);
    h.update(rel);
    h.update("\0");
    h.update(String(bytes.length));
    h.update("\0");
    h.update(sha256Buffer(bytes));
    h.update("\n");
  }
  return h.digest("hex");
}

// Semantic pack digest: sorted member names + media SHA-256s + canonical JSON
// excluding only documented volatile timestamp fields (manifest.made).
function semanticDigest(packPath) {
  const full = path.resolve(String(packPath));
  const entries = packs.readEntries(full, () => true);
  const names = Object.keys(entries).sort();
  const h = crypto.createHash("sha256");
  const mediaDigests = {};
  for (const name of names) {
    const bytes = entries[name];
    h.update(name);
    h.update("\0");
    if (name === "kraken-pack.json") {
      const m = JSON.parse(strFromU8(bytes));
      const clean = { ...m };
      delete clean.made;
      h.update(canonicalJson(clean));
    } else if (name === "records.json" || name === "navigation.json" || name === "game.json" || name === "ruleset.json") {
      h.update(canonicalJson(JSON.parse(strFromU8(bytes))));
    } else {
      const digest = sha256Buffer(bytes);
      mediaDigests[name] = digest;
      h.update(digest);
    }
    h.update("\n");
  }
  return { semanticDigest: h.digest("hex"), mediaDigests };
}

function hasInsensitiveFile(dir, target) {
  try {
    const lower = target.toLowerCase();
    return fs.readdirSync(dir).some((entry) => entry.toLowerCase() === lower);
  } catch {
    return false;
  }
}

function peekZipKind(zipFile) {
  try {
    const names = [];
    packs.readEntries(zipFile, (name) => {
      names.push(name.replaceAll("\\", "/"));
      return false;
    });
    const lower = names.map((n) => n.toLowerCase());
    if (lower.includes("kraken-pack.json")) return "kpack";
    if (lower.includes("dice.json")) return "kpack-dice";
    if (lower.includes("definition.xml")) return "fg-module";
    if (lower.some((n) => n === "module.json" || /^[^/]+\/module\.json$/.test(n))) return "foundry-module";
    if (lower.some((n) => n === "bundle.json" || /^[^/]+\/bundle\.json$/.test(n))) return "map-bundle";
    if (lower.some((n) => n === "world.json" || /^[^/]+\/world\.json$/.test(n))) return "foundry-world";
    return "zip-unknown";
  } catch {
    return "unknown";
  }
}

function describeFgHeadless(sourceOrMod) {
  const mod = typeof sourceOrMod === "string" ? fgModule.readModule(sourceOrMod) : sourceOrMod;
  const { info, records, images } = mod;
  const hasBook = records.some((r) => r.type === "refpage" || (r.type === "refindex" && r.data?.chapters));
  const cover =
    images.find((p) => /(?:^|\/)(?:cover|thumbnail|title|front)\.(png|webp|jpe?g)$/i.test(p)) ??
    images.find((p) => /\.(png|webp|jpe?g)$/i.test(p)) ??
    "";
  return {
    name: info.name,
    title: info.displayName || info.name,
    ruleset: info.ruleset || "",
    category: info.category || "Other",
    cover,
    hasBook,
  };
}

// Strict payload-walking path resolver (preserves 0, false, ""; rejects missing child suffixes)
function resolvePayloadPath(pathMap, rawTarget) {
  const target = String(rawTarget ?? "").trim().toLowerCase();
  if (!target) return { ok: true, kind: "empty" };
  const exact =
    pathMap.get(target) ??
    (target.startsWith("reference.") ? pathMap.get(target.slice(10)) : pathMap.get(`reference.${target}`));
  if (exact) return { ok: true, kind: "exact", record: exact };

  const parts = target.split(".");
  for (let i = parts.length - 1; i >= 1; i--) {
    const prefix = parts.slice(0, i).join(".");
    const parent =
      pathMap.get(prefix) ??
      (prefix.startsWith("reference.") ? pathMap.get(prefix.slice(10)) : pathMap.get(`reference.${prefix}`));
    if (!parent || !parent.data || typeof parent.data !== "object") continue;
    let cur = parent.data;
    let matched = true;
    for (const seg of parts.slice(i)) {
      if (!cur || typeof cur !== "object") {
        matched = false;
        break;
      }
      let next;
      let found = false;
      const tryObj = (obj) => {
        if (!obj || typeof obj !== "object") return false;
        if (Object.prototype.hasOwnProperty.call(obj, seg)) {
          next = obj[seg];
          return next !== undefined;
        }
        const key = Object.keys(obj).find((k) => k.toLowerCase() === seg);
        if (key !== undefined && obj[key] !== undefined) {
          next = obj[key];
          return true;
        }
        return false;
      };
      if (tryObj(cur)) {
        found = true;
      } else if (cur.category && typeof cur.category === "object") {
        const cats = Array.isArray(cur.category) ? cur.category : [cur.category];
        for (const cat of cats) {
          if (tryObj(cat)) {
            found = true;
            break;
          }
        }
      }
      if (!found) {
        matched = false;
        break;
      }
      cur = next;
    }
    if (matched) return { ok: true, kind: "nested", record: parent, value: cur };
  }
  return { ok: false, kind: "missing", target };
}

function collectRecordLinks(value, out) {
  if (!value) return;
  if (typeof value === "string") {
    if (value.includes("recordname=")) {
      for (const m of value.matchAll(/recordname\s*=\s*["']([^"']+)["']/gi)) {
        out.push(m[1].replace(/&amp;/g, "&"));
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectRecordLinks(item, out);
    return;
  }
  if (typeof value === "object") {
    if (typeof value.recordname === "string" && value.recordname.trim()) {
      // In FG XML, a windowreference/resultlink with an explicitly empty `class` ("") is an unbound/inactive slot.
      if (!("class" in value) || String(value.class ?? "").trim() !== "") {
        out.push(value.recordname.replace(/&amp;/g, "&"));
      }
    }
    for (const [k, v] of Object.entries(value)) {
      if (k === "fgPath" || k === "sourcePath" || k === "sidecarPath" || k === "scene") continue;
      collectRecordLinks(v, out);
    }
  }
}

function inspect(targetPath, { maxDepth = 4, maxItems = 2000 } = {}) {
  const full = path.resolve(String(targetPath ?? "").trim());
  if (!fs.existsSync(full)) return { exists: false, path: full, kind: "missing" };
  const stat = fs.statSync(full);
  const ext = path.extname(full).toLowerCase();

  if (stat.isFile()) {
    if (ext === ".kpack") {
      try {
        const m = packs.readManifest(full);
        return { exists: true, path: full, kind: "kpack", name: m.name, title: m.title || m.name, ruleset: m.ruleset, version: m.version, records: m.records, digest: archiveDigest(full) };
      } catch (err) {
        return { exists: true, path: full, kind: "kpack-invalid", error: err.message };
      }
    }
    if (ext === ".mod") {
      return { exists: true, path: full, kind: "fg-module", title: path.basename(full, ".mod"), sourceDigest: sourceDigest(full) };
    }
    if (ext === ".zip") {
      const zipKind = peekZipKind(full);
      return { exists: true, path: full, kind: zipKind, title: path.basename(full, ".zip"), sourceDigest: sourceDigest(full) };
    }
    return { exists: true, path: full, kind: "unsupported", title: path.basename(full) };
  }

  if (hasInsensitiveFile(full, "base.xml")) return { exists: true, path: full, kind: "fg-ruleset", title: path.basename(full), unsupported: true };
  if (hasInsensitiveFile(full, "extension.xml")) return { exists: true, path: full, kind: "fg-extension", title: path.basename(full), unsupported: true };
  if (hasInsensitiveFile(full, "definition.xml")) {
    return { exists: true, path: full, kind: "fg-module-folder", title: path.basename(full), sourceDigest: sourceDigest(full) };
  }
  if (hasInsensitiveFile(full, "module.json")) {
    const m = JSON.parse(fs.readFileSync(path.join(full, "module.json"), "utf8"));
    const sys = (m.relationships?.systems ?? [])[0]?.id ?? (m.packs ?? []).find((p) => p.system)?.system ?? "";
    const mapped = foundryModule.SYSTEM_RULESET[sys] ?? (sys || "Any");
    return { exists: true, path: full, kind: "foundry-module", id: m.id ?? path.basename(full), title: m.title || path.basename(full), system: sys, ruleset: packs.krakenRuleset(mapped), sourceDigest: sourceDigest(full) };
  }
  if (hasInsensitiveFile(full, "world.json")) return { exists: true, path: full, kind: "foundry-world", title: path.basename(full) };
  if (hasInsensitiveFile(full, "campaign.xml")) return { exists: true, path: full, kind: "fg-campaign", title: path.basename(full) };

  const candidates = [];
  const unsupported = [];
  const SKIP = new Set(["node_modules", ".git", "__macosx", "cache", "backups", "logs", "vault"]);
  const walk = (dir, depth) => {
    if (depth > maxDepth || candidates.length >= maxItems) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP.has(entry.name.toLowerCase())) continue;
        if (hasInsensitiveFile(child, "base.xml") || hasInsensitiveFile(child, "extension.xml")) {
          unsupported.push({ path: child, kind: hasInsensitiveFile(child, "base.xml") ? "fg-ruleset" : "fg-extension" });
          continue;
        }
        if (hasInsensitiveFile(child, "definition.xml") || hasInsensitiveFile(child, "module.json")) {
          candidates.push(inspect(child));
          continue;
        }
        walk(child, depth + 1);
      } else if (/\.(mod|kpack|zip)$/i.test(entry.name)) {
        const res = inspect(child);
        if (["fg-module", "foundry-module", "kpack"].includes(res.kind)) candidates.push(res);
        else unsupported.push(res);
      }
    }
  };
  walk(full, 0);
  return { exists: true, path: full, kind: "folder", candidates, unsupported };
}

function verify(packPath, { maxEntries = 50000, maxTotalUncompressedBytes = 2 * 1024 * 1024 * 1024 } = {}) {
  const full = path.resolve(String(packPath ?? "").trim());
  if (!fs.existsSync(full)) throw new Error(`Pack not found: ${full}`);
  const errors = [];
  const warnings = [];
  const findings = [];
  const addFinding = (severity, code, locator, message, remediation = "") => {
    findings.push({ severity, code, locator, message, ...(remediation ? { remediation } : {}) });
    if (severity === "Blocked") errors.push(message);
    else warnings.push(message);
  };

  // Pre-scan ZIP central directory BEFORE inflating any entry to enforce entry count, path safety, and uncompressed byte limits.
  const entrySet = new Set();
  const entryLower = new Map();
  let entryCount = 0;
  let totalUncompressed = 0;
  try {
    packs.readEntries(full, () => false, {
      inspectMeta: ({ name, uncompressed }) => {
        entryCount += 1;
        totalUncompressed += Number(uncompressed) || 0;
        const raw = String(name ?? "");
        const clean = raw.replaceAll("\\", "/");
        if (clean.startsWith("/") || /^[a-zA-Z]:/.test(clean) || clean.split("/").includes("..")) {
          addFinding("Blocked", "ARCHIVE_UNSAFE_PATH", raw, `Unsafe archive member path "${raw}".`, "Rebuild archive with safe relative paths.");
        }
        const lower = clean.toLowerCase();
        if (entrySet.has(clean)) {
          addFinding("Blocked", "ARCHIVE_DUPLICATE_ENTRY", clean, `Duplicate archive member "${clean}".`);
        }
        entrySet.add(clean);
        if (!entryLower.has(lower)) entryLower.set(lower, []);
        entryLower.get(lower).push(clean);
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      health: "error",
      status: "Blocked",
      file: full,
      contractVersion: CONTRACT_VERSION,
      converterVersion: VERSION,
      errors: [msg],
      warnings: [],
      findings: [{ severity: "Blocked", code: "ARCHIVE_UNREADABLE", locator: path.basename(full), message: msg }],
    };
  }

  if (entryCount > maxEntries) {
    addFinding("Blocked", "ARCHIVE_TOO_MANY_ENTRIES", path.basename(full), `Archive has ${entryCount} entries (limit ${maxEntries}).`);
  }
  if (totalUncompressed > maxTotalUncompressedBytes) {
    addFinding("Blocked", "ARCHIVE_SIZE_EXCEEDED", path.basename(full), `Archive uncompressed size (${totalUncompressed} bytes) exceeds limit (${maxTotalUncompressedBytes} bytes).`);
  }
  if (errors.length > 0) {
    return {
      ok: false,
      health: "error",
      status: "Blocked",
      file: full,
      contractVersion: CONTRACT_VERSION,
      converterVersion: VERSION,
      archiveEntries: entryCount,
      totalUncompressedBytes: totalUncompressed,
      errors,
      warnings,
      findings,
    };
  }

  let manifest;
  let read;
  try {
    manifest = packs.readManifest(full);
    read = packs.readPack(full);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      health: "error",
      status: "Blocked",
      file: full,
      contractVersion: CONTRACT_VERSION,
      converterVersion: VERSION,
      errors: [msg],
      warnings: [],
      findings: [{ severity: "Blocked", code: "ARCHIVE_UNREADABLE", locator: path.basename(full), message: msg }],
    };
  }

  if (!manifest.name) addFinding("Blocked", "MANIFEST_NO_NAME", "kraken-pack.json", "Manifest is missing 'name'.");
  if (!manifest.ruleset) addFinding("Review", "MANIFEST_NO_RULESET", "kraken-pack.json", "Manifest has no 'ruleset' (defaults to Any).");
  if (manifest.thumbnail && !entrySet.has(manifest.thumbnail) && !entryLower.has(manifest.thumbnail.toLowerCase())) {
    addFinding("Review", "MEDIA_MISSING_THUMBNAIL", manifest.thumbnail, `Thumbnail "${manifest.thumbnail}" listed in manifest is missing from archive.`);
  }
  if (entrySet.has("game.json") && entrySet.has("ruleset.json")) {
    addFinding("Blocked", "GAME_DUPLICATE_DEFINITION", "game.json", "Archive contains both game.json and ruleset.json; supply only one.", "Remove ruleset.json and keep game.json.");
  }

  const navigation = Array.isArray(read.navigation) ? read.navigation : [];
  const pathMap = new Map();
  for (const r of [...read.records, ...navigation]) {
    const p = String(r?.data?.fgPath ?? "").split("@")[0].toLowerCase();
    if (p && !pathMap.has(p)) pathMap.set(p, r);
  }
  const modLower = String(manifest.name ?? "").toLowerCase();

  const seenIds = new Set();
  const byType = {};
  const byGroup = {};
  let missingMedia = 0;
  let ambiguousMedia = 0;
  let emptyTables = 0;
  let brokenInternalLinks = 0;
  const brokenLinks = [];
  const externalDependencies = new Set();

  const checkMedia = (val, locator) => {
    if (typeof val !== "string" || !val.trim()) return;
    const at = val.indexOf("@");
    const owner = at >= 0 ? val.slice(at + 1).trim().toLowerCase() : "";
    if (owner && owner !== "*" && owner !== modLower) {
      externalDependencies.add(val.slice(at + 1).trim());
      return;
    }
    const core = (at >= 0 ? val.slice(0, at) : val).replaceAll("\\", "/").replace(/^\/+/, "");
    if (!/\.(png|jpe?g|webp|gif|webm|mp4|ogg|mp3|wav|m4a)$/i.test(core)) return;
    if (entrySet.has(core)) return;
    const ci = entryLower.get(core.toLowerCase()) ?? [];
    if (ci.length === 1) {
      addFinding("Review", "MEDIA_CASE_REPAIR", locator, `Media reference "${core}" only matched case-insensitively to "${ci[0]}".`);
      return;
    }
    if (ci.length > 1) {
      ambiguousMedia += 1;
      addFinding("Blocked", "MEDIA_AMBIGUOUS_CASE", locator, `Ambiguous case-folded media match for "${core}": ${ci.join(", ")}.`);
      return;
    }
    missingMedia += 1;
  };

  for (const r of read.records) {
    if (!r || typeof r !== "object") {
      addFinding("Blocked", "RECORD_INVALID", "records.json", "Found non-object record in records.json.");
      continue;
    }
    if (!r.id) addFinding("Blocked", "RECORD_NO_ID", r.name || "?", `Record "${r.name || "?"}" is missing id.`);
    else if (seenIds.has(r.id)) addFinding("Blocked", "RECORD_DUPLICATE_ID", r.id, `Duplicate record id "${r.id}".`);
    else seenIds.add(r.id);

    byType[r.type || "unknown"] = (byType[r.type || "unknown"] ?? 0) + 1;
    const grp = String(r.data?.fgCategory ?? "").trim();
    if (grp) byGroup[grp] = (byGroup[grp] ?? 0) + 1;

    if (r.type === "tables" || r.type === "table") {
      // Only check rollable tables (type "tables", or having dice/tablerows);
      // FG HTML reference prose charts (type "table" with formatted data.text and no dice/rows) are not empty roll tables.
      const isProseChart = r.type === "table" && r.data?.dice === undefined && r.data?.tablerows === undefined && Boolean(String(r.data?.text ?? "").trim());
      if (!isProseChart && Object.keys(r.data?.tablerows ?? {}).length === 0) emptyTables += 1;
    }
    const locator = r.id || r.name || "record";
    checkMedia(r.data?.picture, locator);
    checkMedia(r.data?.token, locator);
    checkMedia(r.data?.portrait, locator);
    const layers = r.data?.image?.layers?.layer;
    for (const layer of Array.isArray(layers) ? layers : layers ? [layers] : []) {
      checkMedia(layer?.bitmap, locator);
    }
    // Validate optional versioned data.scene projection if present
    if (r.data?.scene) {
      const s = r.data.scene;
      if (s.sceneVersion !== 1 || s.coordSpace !== "top-left-px") {
        addFinding("Blocked", "SCENE_UNSUPPORTED_PROJECTION", locator, `Unsupported data.scene projection (version=${s.sceneVersion}, coordSpace=${s.coordSpace}).`);
      } else if (!Number.isFinite(s.width) || !Number.isFinite(s.height) || s.width <= 0 || s.height <= 0) {
        addFinding("Blocked", "SCENE_INVALID_DIMENSIONS", locator, `Invalid data.scene dimensions (${s.width}x${s.height}).`);
      } else if (s.bitmap) {
        checkMedia(s.bitmap, `${locator}:scene`);
      }
    }
    const refs = [];
    collectRecordLinks(r.data, refs);
    for (const ref of refs) {
      const at = ref.indexOf("@");
      const target = (at >= 0 ? ref.slice(0, at) : ref).trim();
      const owner = at >= 0 ? ref.slice(at + 1).trim() : "";
      const ownerLower = owner.toLowerCase();
      if (ownerLower && ownerLower !== "*" && ownerLower !== modLower) {
        externalDependencies.add(owner);
        continue;
      }
      // Ignore external web URLs (FG <link class="url" recordname="https://...">),
      // FG relative XML dot-paths ("..", "....weaponlist.id-00001.itemnote"), FG virtual view classes,
      // and FG campaign-export intra-character `charsheet.*` links embedded inside pregencharsheet records.
      if (!target || /^\.+/.test(target) || /^(?:https?:|mailto:|ftp:)/i.test(ref.trim()) || /^[a-z0-9_]+_view\./i.test(target)) continue;
      if (r.type === "pregencharsheet" && /^charsheet\./i.test(target)) continue;
      const resolved = resolvePayloadPath(pathMap, target);
      if (!resolved.ok && ownerLower !== "*") {
        brokenInternalLinks += 1;
        brokenLinks.push({ from: locator, target: ref });
      }
    }
  }

  for (const nav of navigation) {
    const locator = nav?.id || nav?.name || "navigation";
    const refs = [];
    collectRecordLinks(nav?.data, refs);
    for (const ref of refs) {
      const at = ref.indexOf("@");
      const target = (at >= 0 ? ref.slice(0, at) : ref).trim();
      const owner = at >= 0 ? ref.slice(at + 1).trim() : "";
      const ownerLower = owner.toLowerCase();
      if (ownerLower && ownerLower !== "*" && ownerLower !== modLower) {
        externalDependencies.add(owner);
        continue;
      }
      // Ignore external web URLs, FG relative XML parent/dot-paths ("..", "."), and FG virtual view classes.
      if (!target || /^\.+/.test(target) || /^(?:https?:|mailto:|ftp:)/i.test(ref.trim()) || /^[a-z0-9_]+_view\./i.test(target)) continue;
      const resolved = resolvePayloadPath(pathMap, target);
      if (!resolved.ok && ownerLower !== "*") {
        brokenInternalLinks += 1;
        brokenLinks.push({ from: locator, target: ref });
      }
    }
  }

  const sidecars = manifest.from?.report?.sidecars;
  if (sidecars && (sidecars.expectedPairs !== sidecars.synthesized || (sidecars.issues?.length ?? 0) > 0)) {
    addFinding("Review", "SIDECAR_RECONCILE_MISMATCH", "manifest.from.report.sidecars", `Sidecar reconciliation mismatch: ${sidecars.synthesized}/${sidecars.expectedPairs} synthesized.`);
  }
  if (missingMedia > 0) addFinding("Review", "MEDIA_MISSING", "records.json", `${missingMedia} record media reference(s) missing from pack archive.`);
  if (emptyTables > 0) addFinding("Review", "TABLE_EMPTY", "records.json", `${emptyTables} roll table(s) have 0 rows.`);
  if (brokenInternalLinks > 0) {
    addFinding("Review", "LINK_BROKEN_INTERNAL", brokenLinks[0]?.from || "records.json", `${brokenInternalLinks} internal link(s) point to missing record paths (e.g. ${brokenLinks[0]?.target}).`);
  }

  let gameCheck = null;
  if ((entrySet.has("game.json") || entrySet.has("ruleset.json")) && !(entrySet.has("game.json") && entrySet.has("ruleset.json"))) {
    const gameEntry = packs.readEntries(full, ["game.json", "ruleset.json"]);
    const rawBytes = gameEntry["game.json"] ?? gameEntry["ruleset.json"];
    try {
      const gameJson = JSON.parse(Buffer.from(rawBytes).toString("utf8"));
      if (gameJson.name && manifest.ruleset && gameJson.name !== manifest.ruleset) {
        addFinding("Blocked", "GAME_RULESET_MISMATCH", "game.json", `game.json name ("${gameJson.name}") does not match manifest ruleset ("${manifest.ruleset}").`);
      }
      gameCheck = { present: true, id: gameJson.id, name: gameJson.name, version: gameJson.version, profile: gameJson.profile };
    } catch (error) {
      addFinding("Blocked", "GAME_INVALID_JSON", "game.json", `Invalid game.json: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const { semanticDigest: semDigest, mediaDigests } = semanticDigest(full);

  const ok = errors.length === 0;
  const health = !ok ? "error" : warnings.length > 0 ? "warnings" : "clean";
  const status = !ok ? "Blocked" : warnings.length > 0 ? "Review" : "Pass";
  return {
    ok,
    health,
    status,
    file: full,
    contractVersion: CONTRACT_VERSION,
    converterVersion: VERSION,
    packDigest: archiveDigest(full),
    semanticDigest: semDigest,
    name: manifest.name,
    title: manifest.title,
    ruleset: manifest.ruleset,
    version: manifest.version,
    records: read.records.length,
    navigation: navigation.length,
    byType,
    byGroup,
    archiveEntries: entrySet.size,
    mediaCount: Object.keys(mediaDigests).length,
    mediaDigests,
    missingMedia,
    ambiguousMedia,
    emptyTables,
    brokenInternalLinks,
    brokenLinks: brokenLinks.slice(0, 100),
    externalDependencies: [...externalDependencies].sort(),
    game: gameCheck,
    embeddedReport: manifest.from?.report ?? null,
    errors,
    warnings,
    findings,
  };
}

function compile(sourcePath, { outDir, fileName = "", projectScene = true, onProgress = () => {}, signal = null } = {}) {
  const t0 = Date.now();
  const full = path.resolve(String(sourcePath ?? "").trim());
  if (!fs.existsSync(full)) throw new Error(`Source not found: ${full}`);
  if (!outDir) throw new Error("Explicit outDir is required in headless compile().");
  const destRoot = path.resolve(String(outDir));
  fs.mkdirSync(destRoot, { recursive: true });
  const checkCancel = () => {
    if (signal?.aborted) throw new Error("Compilation cancelled.");
  };
  checkCancel();
  onProgress({ phase: "inspect", path: full });
  const info = inspect(full);
  const srcDigest = sourceDigest(full);

  let made;
  let adapterVersion = ADAPTER_VERSIONS.kpack;
  if (info.kind === "fg-module" || info.kind === "fg-module-folder") {
    adapterVersion = ADAPTER_VERSIONS.fg;
    onProgress({ phase: "parse", kind: info.kind });
    const mod = fgModule.readModule(full);
    checkCancel();
    if (projectScene) {
      onProgress({ phase: "project-scenes" });
      const names = new Map();
      for (const r of mod.records) {
        const at = String(r.data?.fgPath ?? "").replace(/@.*$/, "");
        if (at && typeof r.name === "string") names.set(at, r.name);
      }
      for (const r of mod.records) {
        if (r.type !== "image") continue;
        const projected = fgMaps.projectScene(r, full, mod.info.name, names);
        if (projected) r.data.scene = projected;
      }
    }
    const deps = new Set();
    const modLower = String(mod.info.name ?? "").toLowerCase();
    for (const r of [...mod.records, ...(mod.navigation ?? [])]) {
      const refs = [];
      collectRecordLinks(r.data, refs);
      for (const ref of refs) {
        const at = ref.indexOf("@");
        if (at >= 0) {
          const owner = ref.slice(at + 1).trim();
          if (owner && owner !== "*" && owner.toLowerCase() !== modLower) deps.add(owner);
        }
      }
    }
    onProgress({ phase: "pack" });
    made = packs.makePack(full, {
      read: () => mod,
      describe: () => describeFgHeadless(mod),
      folder: destRoot,
      fileName,
      onProgress: (p) => {
        checkCancel();
        onProgress({ phase: "pack-media", ...p });
      },
      from: {
        kind: "fg-module",
        name: mod.info.name,
        ruleset: mod.info.ruleset || "",
        sourceDigest: srcDigest,
        converterVersion: VERSION,
        adapterVersion,
        contractVersion: CONTRACT_VERSION,
        dependencies: [...deps].sort(),
        ...(mod.report ? { report: mod.report } : {}),
      },
    });
  } else if (info.kind === "foundry-module") {
    adapterVersion = ADAPTER_VERSIONS.foundry;
    onProgress({ phase: "parse", kind: info.kind });
    made = foundryModule.makeFoundryPack(full, {
      folder: destRoot,
      ...(fileName ? { fileName } : {}),
      from: {
        sourceDigest: srcDigest,
        converterVersion: VERSION,
        adapterVersion,
        contractVersion: CONTRACT_VERSION,
      },
      onProgress: (p) => {
        checkCancel();
        onProgress({ phase: "pack-media", ...p });
      },
    });
  } else if (info.kind === "kpack") {
    const m = packs.readManifest(full);
    const targetDir = packs.gameFolder(destRoot, m.ruleset || "Any");
    fs.mkdirSync(targetDir, { recursive: true });
    const safeOutName = fileName ? packs.fileName(path.basename(String(fileName).replaceAll("\\", "/")).replace(/\.kpack$/i, "")) : path.basename(full);
    const dest = path.join(targetDir, safeOutName);
    if (path.resolve(full) !== path.resolve(dest)) {
      fs.copyFileSync(full, `${dest}.part`);
      fs.renameSync(`${dest}.part`, dest);
    }
    made = { file: dest, name: m.name, title: m.title, ruleset: m.ruleset, records: m.records };
  } else {
    throw new Error(`Unsupported source kind "${info.kind}" for "${full}".`);
  }

  checkCancel();
  onProgress({ phase: "verify", file: made.file });
  const verification = verify(made.file);
  const elapsedMs = Date.now() - t0;
  return {
    ok: verification.ok,
    status: verification.status,
    file: made.file,
    name: made.name,
    title: made.title,
    ruleset: made.ruleset,
    sourceDigest: srcDigest,
    packDigest: verification.packDigest,
    semanticDigest: verification.semanticDigest,
    converterVersion: VERSION,
    adapterVersion,
    contractVersion: CONTRACT_VERSION,
    elapsedMs,
    verification,
  };
}

async function ruleset(action, input = {}) {
  const act = String(action ?? "").trim().toLowerCase();
  const defMod = await import(pathToFileURL(path.join(sharedDir, "packgame", "definition.mjs")).href);
  const manifestMod = await import(pathToFileURL(path.join(sharedDir, "packgame", "manifest.mjs")).href);
  if (act === "validate" || act === "smoke") {
    let raw = input.game ?? null;
    if (!raw && input.path) {
      const p = path.resolve(String(input.path));
      if (packs.isPack(p)) {
        const found = packs.readEntries(p, ["game.json", "ruleset.json"]);
        if (found["game.json"] && found["ruleset.json"]) {
          throw new Error("Pack contains both game.json and ruleset.json; supply only one.");
        }
        const bytes = found["game.json"] ?? found["ruleset.json"];
        if (!bytes) throw new Error("Pack does not contain game.json or ruleset.json.");
        raw = JSON.parse(Buffer.from(bytes).toString("utf8"));
      } else if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
        const hasGame = fs.existsSync(path.join(p, "game.json"));
        const hasRuleset = fs.existsSync(path.join(p, "ruleset.json"));
        if (hasGame && hasRuleset) throw new Error("Folder contains both game.json and ruleset.json; supply only one.");
        const candidate = hasGame ? path.join(p, "game.json") : hasRuleset ? path.join(p, "ruleset.json") : "";
        if (!candidate) throw new Error("Folder does not contain game.json or ruleset.json.");
        raw = JSON.parse(fs.readFileSync(candidate, "utf8"));
      } else {
        raw = JSON.parse(fs.readFileSync(p, "utf8"));
      }
    }
    if (!raw || typeof raw !== "object") throw new Error("Provide 'game' or 'path'.");
    const parsed = defMod.readGame(raw);
    const manifest = manifestMod.manifestOf(parsed);
    const tabs = manifest.sheet?.tabs ?? manifest.tabs ?? [];
    let smoke = null;
    if (act === "smoke") {
      const customMod = await import(pathToFileURL(path.join(sharedDir, "packgame", "custom.mjs")).href);
      const base = parsed.profile === "custom" ? customMod.deriveCustom(structuredClone(parsed.defaults ?? {}), { game: parsed }) : structuredClone(parsed.defaults ?? {});
      smoke = { derivedKeys: Object.keys(base ?? {}), tabCount: tabs.length, rollCount: Object.keys(parsed.rolls ?? {}).length };
    }
    return { ok: true, action: act, id: parsed.id, name: parsed.name, version: parsed.version, profile: parsed.profile, tabs: tabs.map((t) => t.id || t.label), ...(smoke ? { smoke } : {}) };
  }
  throw new Error(`Unsupported ruleset action "${action}". Use: validate, smoke.`);
}

module.exports = {
  VERSION,
  CONTRACT_VERSION,
  ADAPTER_VERSIONS,
  inspect,
  compile,
  verify,
  ruleset,
  sourceDigest,
  archiveDigest,
  semanticDigest,
  resolvePayloadPath,
};
