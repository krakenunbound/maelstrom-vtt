"use strict";
// Unified Migration & Verification Service powering:
//   - Backend IPC (for the Migrate to Maelstrom UI hub)
//   - MCP Agent Tools (kraken_migrate_scan, kraken_migrate_campaign, kraken_pack_import,
//     kraken_pack_verify, kraken_pack_repair, kraken_ruleset_tools)
//   - Automated verification suites
//
// Auto-detects any VTT file/folder (FG .mod / unpacked module / FG campaign, Foundry module /
// zip / Foundry world, Adventure Bundler map zip, UVTT / DD2VTT, Dungeondraft pack, .kpack,
// PDF) — strictly read-only on external VTT folders, never decrypting encrypted vaults.

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const packs = require("../packs.cjs");
const fgModule = require("./fgModule.cjs");
const fgCampaign = require("./fgCampaign.cjs");
const foundryModule = require("./foundryModule.cjs");
const foundryWorld = require("./foundryWorld.cjs");
const foundryData = require("../foundryData.cjs");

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

function installedPackIndex() {
  const index = new Set();
  const root = packs.packFolder();
  const walk = (dir, depth = 0) => {
    if (depth > 3 || !fs.existsSync(dir)) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (/\.kpack$/i.test(entry.name)) {
        index.add(entry.name.replace(/\.kpack$/i, "").toLowerCase());
        try {
          const m = packs.readManifest(full);
          if (m?.title) index.add(String(m.title).trim().toLowerCase());
          if (m?.name) index.add(String(m.name).trim().toLowerCase());
        } catch {
          /* ignore */
        }
      }
    }
  };
  walk(root);
  return index;
}

const SKIP_DIRS = new Set(["node_modules", ".git", ".vscode", "__macosx", "cache", "backups", "backup", "logs", "vault", "temp", "tmp"]);

function enrichItem(item, installedSet) {
  if (!item || !item.exists) return item;
  const titleKey = String(item.title || item.name || "").trim().toLowerCase();
  const baseKey = path.basename(item.path, path.extname(item.path)).trim().toLowerCase();
  const installed = Boolean(installedSet && (installedSet.has(titleKey) || installedSet.has(baseKey)));
  const meta = {
    "fg-module": { category: "books", kindLabel: "Fantasy Grounds .mod", actionLabel: "Convert to .kpack", importable: true },
    "fg-module-folder": { category: "books", kindLabel: "Unpacked FG module", actionLabel: "Convert to .kpack", importable: true },
    "foundry-module": { category: "books", kindLabel: "Foundry VTT module", actionLabel: "Convert to .kpack", importable: true },
    "kpack": { category: "books", kindLabel: "Maelstrom .kpack book", actionLabel: "Install pack", importable: true },
    "kpack-dice": { category: "packs", kindLabel: "Maelstrom Dice pack", actionLabel: "Install dice pack", importable: true },
    "kpack-sound": { category: "packs", kindLabel: "Maelstrom Sound pack", actionLabel: "Install sound pack", importable: true },
    "kpack-art": { category: "packs", kindLabel: "Maelstrom Art pack", actionLabel: "Install art pack", importable: true },
    "fg-campaign": { category: "campaigns", kindLabel: "Fantasy Grounds campaign", actionLabel: "Import campaign", importable: true },
    "foundry-world": { category: "campaigns", kindLabel: "Foundry VTT world", actionLabel: "Import world", importable: true },
    "roll20-export": { category: "campaigns", kindLabel: "Roll20 campaign export", actionLabel: "Import campaign", importable: true },
    "uvtt-map": { category: "maps", kindLabel: "Universal VTT map", actionLabel: "Add to campaign maps", importable: true },
    "map-bundle": { category: "maps", kindLabel: "Foundry map bundle", actionLabel: "Open map bundle", importable: false, hint: "Use Open a map bundle… at the table to load map bundles." },
    "dungeondraft-pack": { category: "maps", kindLabel: "Dungeondraft art pack", actionLabel: "Link for Map Studio", importable: true },
    "fg-character-xml": { category: "characters", kindLabel: "Fantasy Grounds character XML", actionLabel: "Import in Characters", importable: false, hint: "Open Characters > Import inside a campaign to import character sheets." },
    "ddb-character": { category: "characters", kindLabel: "D&D Beyond 5E character", actionLabel: "Import in Characters", importable: false, hint: "Open Characters > Import inside a 5E campaign to import D&D Beyond sheets." },
    "foundry-document": { category: "characters", kindLabel: "Foundry actor/item JSON", actionLabel: "Import in Characters", importable: false, hint: "Open Characters > Import inside a campaign to import Foundry JSON." },
    "pdf": { category: "info", kindLabel: "PDF rulebook/adventure", actionLabel: "AI PDF workflow", importable: false, hint: "PDF books convert best with the AI pdf-to-kpack workflow (not automatic)." },
  }[item.kind];
  if (!meta) return item;
  const showInstalled = (meta.category === "books" && item.kind !== "kpack-invalid") ? installed : false;
  return { ...item, ...meta, alreadyInstalled: showInstalled };
}

function readFgDefinitionFast(dir) {
  try {
    const entries = fs.readdirSync(dir);
    const defName = entries.find((e) => e.toLowerCase() === "definition.xml");
    if (!defName) return null;
    const raw = fs.readFileSync(path.join(dir, defName), "utf8").slice(0, 8192);
    const pick = (tag) => {
      const m = raw.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
      return m ? m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : "";
    };
    const title = pick("displayname") || pick("name") || path.basename(dir);
    const ruleset = pick("ruleset");
    const author = pick("author");
    return { title, ruleset, author };
  } catch {
    return null;
  }
}

function isRealFgCampaignDir(dir) {
  if (hasInsensitiveFile(dir, "base.xml") || hasInsensitiveFile(dir, "extension.xml") || hasInsensitiveFile(dir, "definition.xml")) return false;
  if (hasInsensitiveFile(dir, "campaign.xml")) return true;
  if (hasInsensitiveFile(dir, "db.xml")) {
    try {
      const entries = fs.readdirSync(dir);
      const dbName = entries.find((e) => e.toLowerCase() === "db.xml");
      if (!dbName) return false;
      const head = fs.readFileSync(path.join(dir, dbName), "utf8").slice(0, 4096);
      return /<(charsheet|encounter|image|npc|item|notes|combattracker|partysheet|battle|tables|story)\b/i.test(head);
    } catch {
      return false;
    }
  }
  return false;
}

function classifySinglePath(targetPath, installedSet = null) {
  const full = path.resolve(String(targetPath ?? "").trim());
  if (!fs.existsSync(full)) return { exists: false, path: full, kind: "missing" };
  const stat = fs.statSync(full);
  const ext = path.extname(full).toLowerCase();

  if (stat.isFile()) {
    if (ext === ".kpack") {
      try {
        const m = packs.readManifest(full);
        const k = String(m.kind || "").toLowerCase();
        const kind = k === "dice-pack" ? "kpack-dice" : k === "sound-pack" ? "kpack-sound" : k === "art-pack" ? "kpack-art" : "kpack";
        return enrichItem({ exists: true, path: full, kind, title: m.title || m.name || path.basename(full, ".kpack"), ruleset: m.ruleset, records: m.records, version: m.version, from: m.from }, installedSet);
      } catch (error) {
        if (peekZipKind(full) === "kpack-dice") {
          return enrichItem({ exists: true, path: full, kind: "kpack-dice", title: path.basename(full, ".kpack"), ruleset: "Any" }, installedSet);
        }
        return { exists: true, path: full, kind: "kpack-invalid", title: path.basename(full), error: error.message };
      }
    }
    if (ext === ".mod") {
      try {
        const books = require("../books.cjs");
        const desc = books.describe(full);
        return enrichItem({ exists: true, path: full, kind: "fg-module", title: desc?.title || path.basename(full, ".mod"), fgRuleset: desc?.ruleset || "", ruleset: packs.krakenRuleset(desc?.ruleset || ""), hasBook: Boolean(desc?.hasBook), hasStory: Boolean(desc?.hasStory) }, installedSet);
      } catch (error) {
        return enrichItem({ exists: true, path: full, kind: "fg-module", title: path.basename(full, ".mod"), warning: error.message }, installedSet);
      }
    }
    if (ext === ".zip") {
      const zipKind = peekZipKind(full);
      return enrichItem({ exists: true, path: full, kind: zipKind, title: path.basename(full, ".zip") }, installedSet);
    }
    if (ext === ".dd2vtt" || ext === ".uvtt" || ext === ".df2vtt") {
      return enrichItem({ exists: true, path: full, kind: "uvtt-map", title: path.basename(full, ext) }, installedSet);
    }
    if (ext === ".dungeondraft_pack") {
      return enrichItem({ exists: true, path: full, kind: "dungeondraft-pack", title: path.basename(full, ext) }, installedSet);
    }
    if (ext === ".pdf") {
      return enrichItem({ exists: true, path: full, kind: "pdf", title: path.basename(full, ext) }, installedSet);
    }
    if (ext === ".xml") {
      try {
        const head = fs.readFileSync(full, "utf8").slice(0, 2048);
        if (/<character\b/i.test(head) && !/<(modulestate|campaign|includefile|announcement|properties)\b/i.test(head)) {
          return enrichItem({ exists: true, path: full, kind: "fg-character-xml", title: path.basename(full, ext) }, installedSet);
        }
      } catch {
        /* ignore */
      }
      return { exists: true, path: full, kind: "xml", title: path.basename(full, ext) };
    }
    if (ext === ".json") {
      try {
        const raw = JSON.parse(fs.readFileSync(full, "utf8"));
        if (raw && (raw.system || raw.data) && raw.name && raw.type) return enrichItem({ exists: true, path: full, kind: "foundry-document", title: raw.name, docType: raw.type }, installedSet);
        if (raw?.format === "maelstrom-game") return { exists: true, path: full, kind: "ruleset-definition", title: raw.name };
        if (raw?.data?.classes && raw?.data?.stats && raw?.data?.name) return enrichItem({ exists: true, path: full, kind: "ddb-character", title: raw.data.name }, installedSet);
        if (raw?.schema_version && (raw?.handouts || raw?.characters || raw?.pages)) return enrichItem({ exists: true, path: full, kind: "roll20-export", title: raw.name || path.basename(full, ext) }, installedSet);
      } catch {
        /* ignore */
      }
      return { exists: true, path: full, kind: "json", title: path.basename(full, ext) };
    }
    return { exists: true, path: full, kind: "unknown", title: path.basename(full) };
  }

  // Directory classification
  // Skip internal FG ruleset/extension Lua+XML directories (not directly importable modules/campaigns)
  if (hasInsensitiveFile(full, "base.xml")) {
    return { exists: true, path: full, kind: "fg-ruleset", title: path.basename(full), skipInFolder: true };
  }
  if (hasInsensitiveFile(full, "extension.xml")) {
    return { exists: true, path: full, kind: "fg-extension", title: path.basename(full), skipInFolder: true };
  }
  if (hasInsensitiveFile(full, "definition.xml")) {
    const fast = readFgDefinitionFast(full);
    return enrichItem({ exists: true, path: full, kind: "fg-module-folder", title: fast?.title || path.basename(full), fgRuleset: fast?.ruleset || "", ruleset: packs.krakenRuleset(fast?.ruleset || "") }, installedSet);
  }
  if (isRealFgCampaignDir(full)) {
    const meta = fgCampaign.readCampaignMeta(full);
    return enrichItem({ exists: true, path: full, kind: "fg-campaign", title: meta.name || path.basename(full), ...meta }, installedSet);
  }
  if (hasInsensitiveFile(full, "world.json")) {
    const meta = foundryWorld.readWorldMeta(full);
    return enrichItem({ exists: true, path: full, kind: "foundry-world", ...meta }, installedSet);
  }
  if (hasInsensitiveFile(full, "module.json")) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(full, "module.json"), "utf8"));
      const sys = (m.relationships?.systems ?? [])[0]?.id ?? (m.packs ?? []).find((p) => p.system)?.system ?? "";
      const mapped = foundryModule.SYSTEM_RULESET[sys] ?? (sys || "Any");
      return enrichItem({ exists: true, path: full, kind: "foundry-module", id: m.id ?? path.basename(full), title: m.title || path.basename(full), system: sys, ruleset: packs.krakenRuleset(mapped), packs: (m.packs ?? []).map((p) => p.type) }, installedSet);
    } catch (error) {
      return enrichItem({ exists: true, path: full, kind: "foundry-module", title: path.basename(full), warning: error.message }, installedSet);
    }
  }
  if (hasInsensitiveFile(full, "kraken-pack.json")) {
    return { exists: true, path: full, kind: "kpack-source", title: path.basename(full) };
  }
  return null;
}

function classifyPath(targetPath, { maxDepth = 4, maxItems = 2000 } = {}) {
  const full = path.resolve(String(targetPath ?? "").trim());
  if (!fs.existsSync(full)) return { exists: false, path: full, kind: "missing" };
  const installedSet = installedPackIndex();
  const direct = classifySinglePath(full, installedSet);
  if (direct) return direct;

  // Generic folder: smart recursive scan (stops descending into self-contained modules/campaigns/worlds/rulesets)
  const items = [];
  const seen = new Set();
  const RECOGNIZED_FILE_KINDS = new Set([
    "fg-module", "foundry-module", "kpack", "kpack-dice", "kpack-sound", "kpack-art",
    "roll20-export", "uvtt-map", "map-bundle", "dungeondraft-pack",
    "fg-character-xml", "ddb-character", "foundry-document", "pdf",
  ]);
  const walk = (dir, depth) => {
    if (depth > maxDepth || items.length >= maxItems) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (items.length >= maxItems) break;
      if (entry.name.startsWith(".")) continue;
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
        const found = classifySinglePath(child, installedSet);
        if (found) {
          if (!found.skipInFolder && !seen.has(found.path)) {
            seen.add(found.path);
            items.push({ ...found, relPath: path.relative(full, found.path).replaceAll("\\", "/") });
          }
          continue; // Self-contained unit — don't recurse into its internal assets/scripts
        }
        walk(child, depth + 1);
      } else if (/\.(mod|zip|kpack|dd2vtt|df2vtt|uvtt|dungeondraft_pack|pdf|xml|json)$/i.test(entry.name)) {
        const found = classifySinglePath(child, installedSet);
        if (found && RECOGNIZED_FILE_KINDS.has(found.kind) && !seen.has(found.path)) {
          seen.add(found.path);
          items.push({ ...found, relPath: path.relative(full, found.path).replaceAll("\\", "/") });
        }
      }
    }
  };
  walk(full, 0);

  const catOrder = { books: 0, campaigns: 1, packs: 2, maps: 3, characters: 4, info: 5 };
  items.sort((a, b) => (catOrder[a.category] ?? 9) - (catOrder[b.category] ?? 9) || String(a.title || a.name || "").localeCompare(String(b.title || b.name || "")));

  const summary = { books: 0, campaigns: 0, packs: 0, maps: 0, characters: 0, info: 0, importable: 0 };
  for (const item of items) {
    if (item.category && summary[item.category] !== undefined) summary[item.category] += 1;
    if (item.importable) summary.importable += 1;
  }
  return { exists: true, path: full, kind: "folder", title: path.basename(full) || full, itemCount: items.length, truncated: items.length >= maxItems, summary, items };
}

function scanEnvironment({ targetPath = "", fgDataDir = fgModule.fgDataFolder(), foundryDataDir = foundryData.foundryDataFolder().folder } = {}) {
  if (targetPath && String(targetPath).trim()) {
    const classified = classifyPath(targetPath);
    if (classified.kind === "fg-campaign") return { ...classified, details: fgCampaign.inspectFgCampaign(classified.path) };
    if (classified.kind === "foundry-world") return { ...classified, details: foundryWorld.inspectFoundryWorld(classified.path) };
    return classified;
  }
  const fgModulesDir = path.join(fgDataDir, "modules");
  const fgMods = fs.existsSync(fgModulesDir)
    ? fs.readdirSync(fgModulesDir).filter((n) => /\.mod$/i.test(n) || (fs.statSync(path.join(fgModulesDir, n)).isDirectory() && hasInsensitiveFile(path.join(fgModulesDir, n), "definition.xml"))).map((n) => classifyPath(path.join(fgModulesDir, n)))
    : [];
  const fgCamps = fgCampaign.listFgCampaigns(fgDataDir);
  const fWorlds = foundryWorld.listFoundryWorlds(foundryDataDir);
  const foundryModulesDir = path.join(foundryDataDir, "modules");
  const foundryMods = fs.existsSync(foundryModulesDir)
    ? fs.readdirSync(foundryModulesDir, { withFileTypes: true }).filter((e) => e.isDirectory() && hasInsensitiveFile(path.join(foundryModulesDir, e.name), "module.json")).map((e) => classifyPath(path.join(foundryModulesDir, e.name)))
    : [];
  return {
    kind: "environment-scan",
    fantasyGrounds: {
      dataFolder: fgDataDir,
      exists: fs.existsSync(fgDataDir),
      modulesCount: fgMods.length,
      modules: fgMods,
      campaignsCount: fgCamps.campaigns.length,
      campaigns: fgCamps.campaigns,
    },
    foundryVtt: {
      dataFolder: foundryDataDir,
      exists: fs.existsSync(foundryDataDir),
      modulesCount: foundryMods.length,
      modules: foundryMods,
      worldsCount: fWorlds.worlds.length,
      worlds: fWorlds.worlds,
    },
  };
}

function importCampaign(sourcePath, options = {}) {
  const full = path.resolve(String(sourcePath ?? "").trim());
  const info = classifyPath(full);
  if (!info.exists) throw new Error(`Path does not exist: ${full}`);
  if (info.kind === "fg-campaign") return fgCampaign.importFgCampaign(full, options);
  if (info.kind === "foundry-world") return foundryWorld.importFoundryWorld(full, options);
  if (info.kind === "roll20-export") return require("./roll20Import.cjs").importRoll20File(full, options);
  throw new Error(`"${full}" is "${info.kind}", not an FG campaign (campaign.xml/db.xml), Foundry world (world.json), or Roll20 export.`);
}

// Structured .kpack verifier (manifest, records, links, media files, roll tables, embedded reports).
function verifyPack(packPath) {
  const full = path.resolve(String(packPath ?? "").trim());
  if (!fs.existsSync(full)) throw new Error(`Pack not found: ${full}`);
  const errors = [];
  const warnings = [];

  let manifest;
  let read;
  try {
    manifest = packs.readManifest(full);
    read = packs.readPack(full);
  } catch (error) {
    return { ok: false, health: "error", file: full, errors: [error instanceof Error ? error.message : String(error)], warnings: [] };
  }

  // Index all entries inside the zip
  const entrySet = new Set();
  const entryLower = new Map();
  packs.readEntries(full, (name) => {
    const clean = name.replaceAll("\\", "/");
    entrySet.add(clean);
    entryLower.set(clean.toLowerCase(), clean);
    return false;
  });

  if (!manifest.name) errors.push("Manifest is missing 'name'.");
  if (!manifest.ruleset) warnings.push("Manifest has no 'ruleset' (will default to Any).");
  if (manifest.thumbnail && !entrySet.has(manifest.thumbnail) && !entryLower.has(manifest.thumbnail.toLowerCase())) {
    warnings.push(`Thumbnail "${manifest.thumbnail}" listed in manifest is missing from archive.`);
  }

  const seenIds = new Set();
  const byType = {};
  let missingMedia = 0;
  let emptyTables = 0;
  let brokenInternalLinks = 0;
  const ownPaths = new Set();
  for (const r of read.records) {
    const p = String(r?.data?.fgPath ?? "").split("@")[0].toLowerCase();
    if (p) ownPaths.add(p);
  }
  const modLower = String(manifest.name ?? "").toLowerCase();

  const checkMedia = (val) => {
    if (typeof val !== "string" || !val.trim()) return;
    const at = val.indexOf("@");
    const owner = at >= 0 ? val.slice(at + 1).trim().toLowerCase() : "";
    if (owner && owner !== "*" && owner !== modLower) return;
    const core = (at >= 0 ? val.slice(0, at) : val).replaceAll("\\", "/").replace(/^\/+/, "");
    if (!/\.(png|jpe?g|webp|gif|webm|mp4|ogg|mp3|wav|m4a)$/i.test(core)) return;
    if (!entrySet.has(core) && !entryLower.has(core.toLowerCase())) missingMedia += 1;
  };

  for (const r of read.records) {
    if (!r || typeof r !== "object") {
      errors.push("Found non-object record in records.json.");
      continue;
    }
    if (!r.id) errors.push(`Record "${r.name || "?"}" is missing an id.`);
    else if (seenIds.has(r.id)) errors.push(`Duplicate record id "${r.id}".`);
    else seenIds.add(r.id);

    byType[r.type || "unknown"] = (byType[r.type || "unknown"] ?? 0) + 1;

    if (r.type === "tables" || r.type === "table") {
      const rowCount = Object.keys(r.data?.tablerows ?? {}).length;
      if (rowCount === 0) emptyTables += 1;
    }
    checkMedia(r.data?.picture);
    checkMedia(r.data?.token);
    checkMedia(r.data?.portrait);
    const layers = r.data?.image?.layers?.layer;
    for (const layer of Array.isArray(layers) ? layers : layers ? [layers] : []) {
      checkMedia(layer?.bitmap);
    }
    const text = typeof r.data?.text === "string" ? r.data.text : typeof r.data?.description === "string" ? r.data.description : "";
    if (text.includes("recordname=")) {
      for (const m of text.matchAll(/recordname\s*=\s*["']([^"']+)["']/gi)) {
        const ref = m[1].replace(/&amp;/g, "&");
        const at = ref.indexOf("@");
        const target = (at >= 0 ? ref.slice(0, at) : ref).toLowerCase();
        const owner = at >= 0 ? ref.slice(at + 1).trim().toLowerCase() : "";
        if ((!owner || owner === modLower) && target && !ownPaths.has(target) && !ownPaths.has(target.replace(/^reference\./, ""))) {
          brokenInternalLinks += 1;
        }
      }
    }
  }

  if (missingMedia > 0) warnings.push(`${missingMedia} record media reference(s) missing from pack archive.`);
  if (emptyTables > 0) warnings.push(`${emptyTables} roll table(s) have 0 rows.`);
  if (brokenInternalLinks > 0) warnings.push(`${brokenInternalLinks} internal link(s) point to missing record paths.`);

  // Validate game.json if this pack defines a ruleset
  let gameCheck = null;
  if (entrySet.has("game.json") || entrySet.has("ruleset.json")) {
    const gameEntry = packs.readEntries(full, ["game.json", "ruleset.json"]);
    const rawBytes = gameEntry["game.json"] ?? gameEntry["ruleset.json"];
    try {
      const gameJson = JSON.parse(Buffer.from(rawBytes).toString("utf8"));
      if (gameJson.name && manifest.ruleset && gameJson.name !== manifest.ruleset) {
        errors.push(`game.json name ("${gameJson.name}") does not match manifest ruleset ("${manifest.ruleset}").`);
      }
      gameCheck = { present: true, id: gameJson.id, name: gameJson.name, version: gameJson.version, profile: gameJson.profile };
    } catch (error) {
      errors.push(`Invalid game.json: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const ok = errors.length === 0;
  const health = !ok ? "error" : warnings.length > 0 ? "warnings" : "clean";
  return {
    ok,
    health,
    file: full,
    name: manifest.name,
    title: manifest.title,
    ruleset: manifest.ruleset,
    version: manifest.version,
    records: read.records.length,
    byType,
    archiveEntries: entrySet.size,
    missingMedia,
    emptyTables,
    brokenInternalLinks,
    game: gameCheck,
    embeddedReport: manifest.from?.report ?? null,
    errors,
    warnings,
  };
}

// Ruleset v2 scaffold & validator for rapid new-game onboarding (zero engine edits!)
async function rulesetTools(action, input = {}) {
  const act = String(action ?? "").trim().toLowerCase();
  const defMod = await import(pathToFileURL(path.join(__dirname, "..", "..", "shared", "packgame", "definition.mjs")).href);
  const manifestMod = await import(pathToFileURL(path.join(__dirname, "..", "..", "shared", "packgame", "manifest.mjs")).href);

  if (act === "scaffold") {
    const name = String(input.name || "").trim();
    if (!name) throw new Error("Give a game 'name' (e.g. 'Calvin & Hobbes RPG').");
    const id = String(input.id || name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 28) || "customgame");
    const diceTray = Array.isArray(input.diceTray) && input.diceTray.length ? input.diceTray : ["d20", "d12", "d10", "d8", "d6", "d4"];
    const attributes = Array.isArray(input.attributes) && input.attributes.length
      ? input.attributes
      : [
          { key: "brawn", label: "Brawn", default: 10 },
          { key: "agility", label: "Agility", default: 10 },
          { key: "wits", label: "Wits", default: 10 },
          { key: "spirit", label: "Spirit", default: 10 },
        ];
    const defaults = {
      name: "",
      level: 1,
      hp: { current: 10, max: 10 },
      defense: 10,
      attributes: Object.fromEntries(attributes.map((a) => [a.key, { score: Number(a.default) || 10 }])),
      inventory: {},
      notes: "",
    };
    const game = {
      format: "maelstrom-game",
      version: 2,
      profile: "custom",
      id,
      name,
      blurb: String(input.blurb || `${name} ruleset pack for Maelstrom VTT.`),
      dice: { tray: diceTray },
      defaults,
      derive: [
        { set: "hp.max", expr: "max(1, hp.max)" },
      ],
      rolls: {
        check: {
          label: "Attribute Check",
          dice: String(input.coreDie || "1d20"),
          compare: String(input.compare || "gte"),
          defaultTarget: Number(input.defaultTarget) || 12,
        },
      },
      combat: {
        initiative: { dice: String(input.initDie || "1d20"), mod: "0" },
        hpPath: "hp.current",
        hpMaxPath: "hp.max",
        acPath: "defense",
      },
      sheet: {
        blank: true,
        tabs: [
          {
            id: "main",
            label: "Main",
            parts: [
              { kind: "text", label: "Name", into: "name", free: true },
              { kind: "number", label: "Level", into: "level" },
              { kind: "number", label: "HP", into: "hp.current" },
              { kind: "number", label: "Max HP", into: "hp.max" },
              { kind: "number", label: "Defense", into: "defense" },
              ...attributes.map((a) => ({ kind: "number", label: a.label, into: `attributes.${a.key}.score`, roll: "check" })),
            ],
          },
          {
            id: "notes",
            label: "Notes",
            parts: [{ kind: "notes", label: "Notes", into: "notes" }],
          },
        ],
      },
    };
    if (input.outDir) {
      const dir = path.resolve(String(input.outDir));
      fs.mkdirSync(dir, { recursive: true });
      const packMeta = { format: "kraken-pack", version: 3, name: `${name} Core Rules`, title: `${name} Core Rules`, kind: "rules", ruleset: name, category: "Rulebooks", author: String(input.author || ""), records: 0, pictures: [] };
      fs.writeFileSync(path.join(dir, "kraken-pack.json"), JSON.stringify(packMeta, null, 2));
      fs.writeFileSync(path.join(dir, "game.json"), JSON.stringify(game, null, 2));
      fs.writeFileSync(path.join(dir, "records.json"), "[]\n");
      return { ok: true, action: "scaffold", outDir: dir, game };
    }
    return { ok: true, action: "scaffold", game };
  }

  if (act === "validate" || act === "smoke") {
    let raw = input.game ?? null;
    if (!raw && input.path) {
      const p = path.resolve(String(input.path));
      if (packs.isPack(p)) {
        const found = packs.readEntries(p, ["game.json", "ruleset.json"]);
        const bytes = found["game.json"] ?? found["ruleset.json"];
        if (!bytes) throw new Error("Pack does not contain game.json or ruleset.json.");
        raw = JSON.parse(Buffer.from(bytes).toString("utf8"));
      } else if (fs.statSync(p).isDirectory()) {
        const candidate = fs.existsSync(path.join(p, "game.json")) ? path.join(p, "game.json") : path.join(p, "ruleset.json");
        raw = JSON.parse(fs.readFileSync(candidate, "utf8"));
      } else {
        raw = JSON.parse(fs.readFileSync(p, "utf8"));
      }
    }
    if (!raw || typeof raw !== "object") throw new Error("Provide 'game' JSON object or 'path' to game.json / pack folder / .kpack.");
    const parsed = defMod.readGame(raw);
    const manifest = manifestMod.manifestOf(parsed);
    const warnings = [];
    if (!parsed.dice?.tray?.length) warnings.push("No dice.tray declared; default polyhedral tray will be used.");
    const manifestTabs = manifest.sheet?.tabs ?? manifest.tabs ?? [];
    let smoke = null;
    if (act === "smoke") {
      const customMod = await import(pathToFileURL(path.join(__dirname, "..", "..", "shared", "packgame", "custom.mjs")).href);
      const baseSheet = parsed.profile === "custom" ? customMod.deriveCustom(structuredClone(parsed.defaults ?? {}), { game: parsed }) : structuredClone(parsed.defaults ?? {});
      smoke = { derivedKeys: Object.keys(baseSheet ?? {}), tabCount: manifestTabs.length, rollCount: Object.keys(parsed.rolls ?? {}).length };
    }
    return {
      ok: true,
      action: act,
      id: parsed.id,
      name: parsed.name,
      version: parsed.version,
      profile: parsed.profile,
      tabs: manifestTabs.map((t) => t.id || t.label),
      warnings,
      ...(smoke ? { smoke } : {}),
    };
  }

  throw new Error(`Unknown ruleset action "${action}". Use: scaffold, validate, smoke.`);
}

module.exports = { classifyPath, scanEnvironment, importCampaign, verifyPack, rulesetTools };
