"use strict";
// Foundry VTT live world importer (Data/worlds/<id>/ -> Maelstrom VTT campaign).
// Reads world.json and data/{actors,items,scenes,journal,tables,playlists,folders}
// (both v11+ LevelDB directories and v10 NeDB .db files) purely read-only using
// foundryPack.cjs + leveldb.cjs — never locking or modifying Foundry's files.
//
// Produces a complete, immediately playable Maelstrom campaign:
//   - Auto-detected ruleset via SYSTEM_RULESET (including pf1 -> PFRPG, castles-and-crusades -> C&C, etc.)
//   - PCs (character/pc/hero actors) -> character records wired into the Party Sheet
//   - NPCs -> npc records mapped through dnd5e or foundrySystems.cjs multi-system adapters
//   - JournalEntries -> story (encounter) records preserving folder names & @UUID links
//   - Items / Spells / Feats -> item / spell / feat records
//   - RollTables -> tables records
//   - Scenes -> campaign maps with walls, doors, lights, notes/pins, tiles, regions, tokens,
//     copying referenced images into Documents/Maelstrom VTT/Campaigns/<name>/Maps and Assets
//   - Atomic save + initial verified backup so Campaign Health Check starts 100% green

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const campaigns = require("../campaigns.cjs");
const campaignAssets = require("../campaignAssets.cjs");
const packs = require("../packs.cjs");
const foundryData = require("../foundryData.cjs");
const { readPack } = require("./foundryPack.cjs");
const foundryModule = require("./foundryModule.cjs");
const { adapterFor, convertSystemDoc } = require("./foundrySystems.cjs");

const WORLD_COLLECTIONS = [
  { name: "actors", type: "Actor" },
  { name: "items", type: "Item" },
  { name: "scenes", type: "Scene" },
  { name: "journal", type: "JournalEntry" },
  { name: "tables", type: "RollTable" },
  { name: "playlists", type: "Playlist" },
  { name: "folders", type: "Folder" },
];

const CHARACTER_TYPES = new Set(["character", "pc", "player", "hero"]);
const SPELL_TYPES = new Set(["spell", "power", "ritual", "psionicPower"]);
const FEATURE_TYPES = new Set(["feat", "feature", "ability", "talent", "action", "trait", "edge", "hindrance", "classFeature", "special"]);
const stripTags = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function modernDoc(doc) {
  const out = doc.system || !doc.data || typeof doc.data !== "object" ? { ...doc } : { ...doc, system: doc.data };
  if (Array.isArray(out.items)) out.items = out.items.map(modernDoc);
  if (out.pages === undefined && typeof out.content === "string") {
    out.pages = [{ _id: "text", name: out.name, type: "text", sort: 0, text: { content: out.content } }];
  }
  const textured = (part) => (part && !part.texture?.src && typeof part.img === "string" ? { ...part, texture: { ...(part.texture ?? {}), src: part.img } } : part);
  for (const key of ["tiles", "tokens"]) if (Array.isArray(out[key])) out[key] = out[key].map(textured);
  return out;
}

function readWorldMeta(folder) {
  const file = path.join(folder, "world.json");
  if (!fs.existsSync(file)) return null;
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  const system = String(manifest.system ?? manifest.relationships?.systems?.[0]?.id ?? "").trim();
  const mapped = foundryModule.SYSTEM_RULESET[system] ?? (system || "Any");
  const krakenRuleset = packs.krakenRuleset(mapped);
  const stat = fs.statSync(file);
  return {
    id: String(manifest.id ?? manifest.name ?? path.basename(folder)),
    title: String(manifest.title ?? manifest.id ?? path.basename(folder)),
    folder: path.resolve(folder),
    system,
    ruleset: krakenRuleset || "Worldbuilding",
    coreVersion: String(manifest.coreVersion ?? manifest.compatibility?.verified ?? ""),
    description: stripTags(manifest.description ?? ""),
    modifiedAt: stat.mtimeMs,
  };
}

function listFoundryWorlds(dataDir = foundryData.foundryDataFolder().folder) {
  const root = path.join(dataDir, "worlds");
  if (!fs.existsSync(root)) return { folder: root, worlds: [] };
  const worlds = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const meta = readWorldMeta(path.join(root, entry.name));
    if (meta) worlds.push(meta);
  }
  return { folder: root, worlds: worlds.sort((a, b) => b.modifiedAt - a.modifiedAt) };
}

function readWorldCollection(worldFolder, colName, type) {
  const dataDir = path.join(worldFolder, "data");
  const ldbDir = path.join(dataDir, colName);
  const nedbFile = path.join(dataDir, `${colName}.db`);
  if (fs.existsSync(ldbDir) && fs.statSync(ldbDir).isDirectory()) {
    const hasDb = fs.existsSync(path.join(ldbDir, "CURRENT")) || fs.readdirSync(ldbDir).some((f) => /\.(log|ldb|sst)$/i.test(f));
    if (hasDb) return readPack(ldbDir, type).map((r) => modernDoc(r.doc));
  }
  if (fs.existsSync(nedbFile) && fs.statSync(nedbFile).isFile()) {
    return readPack(nedbFile, type).map((r) => modernDoc(r.doc));
  }
  return [];
}

function parseFoundryWorld(worldFolder) {
  const meta = readWorldMeta(worldFolder);
  if (!meta) throw new Error(`"${worldFolder}" is not a Foundry VTT world folder (no world.json).`);
  const docs = {};
  const warnings = [];
  for (const { name, type } of WORLD_COLLECTIONS) {
    try {
      docs[name] = readWorldCollection(worldFolder, name, type);
    } catch (error) {
      docs[name] = [];
      warnings.push(`Could not read ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const folderById = new Map((docs.folders ?? []).map((f) => [f._id, f.name]));
  return { meta, docs, folderById, warnings };
}

function inspectFoundryWorld(worldFolder) {
  const parsed = parseFoundryWorld(worldFolder);
  const actors = parsed.docs.actors ?? [];
  const characters = actors.filter((a) => CHARACTER_TYPES.has(a.type)).length;
  const npcs = actors.length - characters;
  return {
    kind: "foundry-world",
    ...parsed.meta,
    adapter: !parsed.meta.system || parsed.meta.system === "dnd5e" ? "dnd5e" : adapterFor(parsed.meta.system) || "generic",
    counts: {
      characters,
      npcs,
      scenes: (parsed.docs.scenes ?? []).length,
      journals: (parsed.docs.journal ?? []).length,
      items: (parsed.docs.items ?? []).length,
      tables: (parsed.docs.tables ?? []).length,
      playlists: (parsed.docs.playlists ?? []).length,
    },
    warnings: parsed.warnings,
  };
}

function uniqueCampaignName(campaignFile, baseName) {
  const existing = new Set(campaigns.read(campaignFile).map((c) => c.name.toLowerCase()));
  const clean = String(baseName || "Imported Foundry World").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim().slice(0, 72) || "Imported Foundry World";
  if (!existing.has(clean.toLowerCase())) return clean;
  for (let n = 2; n < 100; n++) {
    const candidate = `${clean} (${n})`;
    if (!existing.has(candidate.toLowerCase())) return candidate;
  }
  return `${clean} ${Date.now()}`;
}

function resolveFoundryAsset(src, worldFolder, foundryDataDir) {
  if (!src || typeof src !== "string" || /^https?:\/\//i.test(src)) return "";
  let rel = src;
  try {
    rel = decodeURIComponent(src);
  } catch {
    /* keep raw */
  }
  rel = rel.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!rel || /^[a-zA-Z]:/.test(rel) || rel.split("/").includes("..")) return "";
  const roots = [
    worldFolder,
    foundryDataDir || "",
    path.dirname(path.dirname(path.resolve(worldFolder))),
  ].filter(Boolean);
  for (const root of roots) {
    const resolvedRoot = path.resolve(root) + path.sep;
    const candidate = path.resolve(root, rel);
    if (!candidate.startsWith(resolvedRoot)) continue;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return "";
}

function importFoundryWorld(worldFolder, { campaignFile, name = "", foundryDataDir = "", ownMapsFolderFor = null, ownAssetsFolderFor = null, dryRun = false } = {}) {
  if (dryRun) return { dryRun: true, ...inspectFoundryWorld(worldFolder) };
  if (!campaignFile) throw new Error("campaignFile is required to import a campaign.");

  const parsed = parseFoundryWorld(worldFolder);
  const { meta, docs, folderById, warnings } = parsed;
  const dataRoot = foundryDataDir || path.dirname(path.dirname(path.resolve(worldFolder)));

  const targetName = uniqueCampaignName(campaignFile, name || meta.title);
  const created = campaigns.create(campaignFile, { name: targetName, ruleset: meta.ruleset });
  const mapsDir = ownMapsFolderFor ? ownMapsFolderFor(created) : "";
  const assetsDir = ownAssetsFolderFor ? ownAssetsFolderFor(created) : "";

  const copiedMaps = new Map();
  const copiedAssets = new Map();
  const missingAssets = [];

  const copyMapFile = (src) => {
    if (!src) return "";
    if (copiedMaps.has(src)) return copiedMaps.get(src);
    const resolved = resolveFoundryAsset(src, worldFolder, dataRoot);
    if (!resolved || !mapsDir) {
      if (src && !/^(icons|systems)\//i.test(src) && missingAssets.length < 50) missingAssets.push(src);
      return "";
    }
    fs.mkdirSync(mapsDir, { recursive: true });
    const base = path.basename(resolved).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
    let destName = base;
    for (let n = 2; fs.existsSync(path.join(mapsDir, destName)) && !fs.readFileSync(path.join(mapsDir, destName)).equals(fs.readFileSync(resolved)); n++) {
      const ext = path.extname(base);
      destName = `${path.basename(base, ext)} (${n})${ext}`;
    }
    if (!fs.existsSync(path.join(mapsDir, destName))) fs.copyFileSync(resolved, path.join(mapsDir, destName));
    copiedMaps.set(src, destName);
    return destName;
  };

  const copyAsset = (src, kind = "tokens") => {
    if (!src) return "";
    const key = `${kind}:${src}`;
    if (copiedAssets.has(key)) return copiedAssets.get(key);
    const resolved = resolveFoundryAsset(src, worldFolder, dataRoot);
    if (!resolved || !assetsDir) return "";
    try {
      const added = campaignAssets.add(assetsDir, kind, path.basename(resolved), fs.readFileSync(resolved));
      copiedAssets.set(key, added.id);
      return added.id;
    } catch {
      return "";
    }
  };

  const dnd5e = !meta.system || meta.system === "dnd5e";
  const records = [];
  const characterIds = [];
  const counts = {};
  const idMap = new Map();

  // Pre-register IDs so internal @UUID links resolve cleanly
  for (const a of docs.actors ?? []) {
    const isChar = CHARACTER_TYPES.has(a.type);
    const recId = isChar ? `char-${a._id}` : `fw-npc-${a._id}`;
    idMap.set(`Actor.${a._id}`, { id: recId, type: isChar ? "character" : "npc" });
  }
  for (const j of docs.journal ?? []) {
    const pages = [...(j.pages ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    if (pages[0]) idMap.set(`JournalEntry.${j._id}`, { id: `fw-story-${j._id}-${pages[0]._id}`, type: "story" });
    for (const p of pages) idMap.set(`JournalEntry.${j._id}.JournalEntryPage.${p._id}`, { id: `fw-story-${j._id}-${p._id}`, type: "story" });
  }
  for (const s of docs.scenes ?? []) idMap.set(`Scene.${s._id}`, { id: `fw-map-${s._id}`, type: "image" });
  for (const t of docs.tables ?? []) idMap.set(`RollTable.${t._id}`, { id: `fw-table-${t._id}`, type: "tables" });
  for (const i of docs.items ?? []) {
    const kind = SPELL_TYPES.has(i.type) ? "spell" : FEATURE_TYPES.has(i.type) ? "feat" : "item";
    idMap.set(`Item.${i._id}`, { id: `fw-${kind}-${i._id}`, type: kind });
  }

  const link = (uuid, label) => {
    const clean = String(uuid ?? "").replace(/^Compendium\.[^.]+\.[^.]+\./, "");
    const hit = idMap.get(clean);
    const words = label || clean.split(".").pop();
    if (hit) return `<link class="${hit.type}" recordname="${hit.id}">${words}</link>`;
    return words;
  };
  const media = (src) => copyAsset(src, "tokens");
  const portraitMedia = (src) => copyAsset(src, "portraits");
  const placeholder = (src) => !src || /mystery-man|FoundryToken/i.test(src);
  const picture = () => "";
  const sysHelpers = { media, placeholder, link, picture, richText: foundryModule.richText };

  // 1. Actors (PCs & NPCs)
  for (const actor of docs.actors ?? []) {
    const isChar = CHARACTER_TYPES.has(actor.type);
    const recId = isChar ? `char-${actor._id}` : `fw-npc-${actor._id}`;
    let data;
    if (isChar) {
      if (dnd5e && typeof foundryModule.characterSheet === "function") {
        data = foundryModule.characterSheet(actor, media, link);
      } else if (dnd5e) {
        const s = actor.system ?? {};
        const AB = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };
        const hpTotal = Math.max(1, Number(s.attributes?.hp?.max ?? s.attributes?.hp?.value) || 1);
        const rawHpVal = Number(s.attributes?.hp?.value);
        const hpWounds = Number.isFinite(rawHpVal) ? Math.max(0, hpTotal - rawHpVal) : 0;
        const hpTemp = Math.max(0, Number(s.attributes?.hp?.temp ?? 0) || 0);
        data = {
          ruleset: "dnd5e",
          name: actor.name,
          race: (actor.items ?? []).find((i) => i.type === "race")?.name ?? String(s.details?.race ?? ""),
          background: (actor.items ?? []).find((i) => i.type === "background")?.name ?? String(s.details?.background ?? ""),
          alignment: String(s.details?.alignment ?? ""),
          abilities: Object.fromEntries(Object.entries(AB).map(([k, full]) => [full, { score: Number(s.abilities?.[k]?.value ?? 10) }])),
          hp: { total: hpTotal, wounds: hpWounds, ...(hpTemp ? { temporary: hpTemp } : {}) },
          notes: stripTags(s.details?.biography?.value ?? ""),
        };
      } else {
        data = convertSystemDoc(meta.system, "pregencharsheet", actor, sysHelpers) ?? { name: actor.name, notes: stripTags(actor.system?.details?.biography?.value ?? actor.system?.biography ?? "") };
      }
      if (!data.ruleset) {
        const { rulesetFor } = require("../../shared/rulesets/registry.mjs");
        data.ruleset = rulesetFor(created.ruleset).id;
      }
      const por = portraitMedia(actor.img);
      const tok = media(actor.prototypeToken?.texture?.src);
      if (por) data.portrait = por;
      if (tok) data.token = tok;
      characterIds.push(recId);
    } else {
      data = dnd5e
        ? foundryModule.actorToNpc(actor, media, placeholder, link, picture)
        : (convertSystemDoc(meta.system, "npc", actor, sysHelpers) ?? { name: actor.name, text: foundryModule.richText(actor.system?.details?.biography?.value ?? actor.system?.description?.value ?? "", link, picture) });
    }
    const folderName = folderById.get(actor.folder) ?? "";
    if (folderName) data.fgCategory = folderName;
    records.push({ id: recId, type: isChar ? "character" : "npc", name: actor.name, visibility: Number(actor?.ownership?.default ?? 0) >= 2 ? "all" : "gm", data });
    counts[isChar ? "character" : "npc"] = (counts[isChar ? "character" : "npc"] ?? 0) + 1;
  }

  // 2. Journals -> Campaign Story entries (World > Story > Campaign)
  let storyOrder = 0;
  for (const j of docs.journal ?? []) {
    const pages = [...(j.pages ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    const category = folderById.get(j.folder) || j.name;
    pages.forEach((page) => {
      const blocks = [];
      if (page.type === "image" && page.src) {
        const imgFile = copyMapFile(page.src);
        if (imgFile) {
          blocks.push({ kind: "link", link: { kind: "picture", book: "@own", file: imgFile, label: page.image?.caption || page.name || j.name } });
        }
        if (page.image?.caption) blocks.push({ kind: "text", text: `<p>${page.image.caption}</p>` });
      }
      if (!blocks.length) {
        const text = page.type === "text" ? foundryModule.richText(page.text?.content ?? "", link, picture) : `<p>${page.name}</p>`;
        blocks.push({ kind: "text", text });
      }
      records.push({
        id: `fw-story-${j._id}-${page._id}`,
        type: "story",
        name: pages.length > 1 ? `${j.name}: ${page.name}` : page.name || j.name,
        visibility: "gm",
        data: { chapter: category, order: storyOrder++, blocks },
      });
      counts.story = (counts.story ?? 0) + 1;
    });
  }

  // 3. Items / Spells / Feats
  for (const item of docs.items ?? []) {
    const type = SPELL_TYPES.has(item.type) ? "spell" : FEATURE_TYPES.has(item.type) ? "feat" : "item";
    const data = dnd5e
      ? (type === "spell" && foundryModule.spellData
          ? foundryModule.spellData(item, media, link, picture)
          : type === "feat" && foundryModule.featData
            ? foundryModule.featData(item, media, link, picture)
            : foundryModule.itemData
              ? foundryModule.itemData(item, media, link, picture)
              : { name: item.name, type: item.type, description: foundryModule.richText(item.system?.description?.value ?? "", link, picture) })
      : (convertSystemDoc(meta.system, type, item, sysHelpers) ?? { name: item.name, type: item.type, description: foundryModule.richText(item.system?.description?.value ?? "", link, picture) });
    const folderName = folderById.get(item.folder) ?? "";
    if (folderName) data.fgCategory = folderName;
    records.push({ id: `fw-${type}-${item._id}`, type, name: item.name, visibility: "gm", data });
    counts[type] = (counts[type] ?? 0) + 1;
  }

  // 4. RollTables
  for (const t of docs.tables ?? []) {
    const tableRows = {};
    [...(t.results ?? [])].sort((a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0)).forEach((r, idx) => {
      const words = [...new Set([r.name, r.description, r.text].map((x) => stripTags(x ?? "")).filter(Boolean))].join(": ");
      tableRows[`id-${String(idx + 1).padStart(5, "0")}`] = { fromrange: r.range?.[0] ?? idx + 1, torange: r.range?.[1] ?? idx + 1, results: { "id-00001": { result: words, resultlink: { class: "", recordname: "" } } } };
    });
    records.push({
      id: `fw-table-${t._id}`,
      type: "tables",
      name: t.name,
      visibility: "gm",
      data: { name: t.name, description: stripTags(t.description), dice: String(t.formula ?? "1d20"), mod: 0, output: "chat", resultscols: 1, labelcol1: "Result", tablerows: tableRows },
    });
    counts.tables = (counts.tables ?? 0) + 1;
  }

  // 5. Scenes -> Campaign Own Maps (Images > This campaign + pre-seeded LOS walls/grid)
  const ownMapImages = [];
  const mapWalls = {};
  const mapSight = {};
  const mapSettings = {};
  const ownSceneIdOf = (file) =>
    `own-${String(file).toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;
  for (const s of docs.scenes ?? []) {
    const bgSrc = s.background?.src ?? s.img ?? "";
    const localFile = copyMapFile(bgSrc);
    if (localFile) ownMapImages.push({ book: "@own", file: localFile, name: s.name });
    const gridSize = Number(typeof s.grid === "number" ? s.grid : s.grid?.size) || 100;
    const gridType = Number(typeof s.grid === "number" ? (s.gridType ?? 1) : (s.grid?.type ?? s.gridType ?? 1));
    if (localFile) {
      const sceneId = ownSceneIdOf(localFile);
      if (Array.isArray(s.walls) && s.walls.length) {
        mapWalls[sceneId] = s.walls
          .filter((w) => Array.isArray(w?.c) && w.c.length >= 4)
          .map((w, idx) => ({
            id: w._id || `fw-${idx + 1}`,
            x1: w.c[0],
            y1: w.c[1],
            x2: w.c[2],
            y2: w.c[3],
            kind: w.door === 2 ? "secret" : w.door === 1 ? "door" : "wall",
            move: w.move ?? 20,
            sight: w.sight ?? 20,
            light: w.light ?? 20,
            door: w.door ?? 0,
          }));
        mapSight[sceneId] = true;
      }
      mapSettings[sceneId] = { grid: { size: gridSize, show: Boolean(gridType) } };
    }
    const foundryScene = {
      _id: s._id,
      name: s.name,
      width: s.width,
      height: s.height,
      padding: s.padding ?? 0,
      backgroundColor: s.backgroundColor ?? "#000000",
      grid: s.grid,
      environment: s.environment,
      darkness: s.darkness,
      background: { ...(s.background ?? {}), src: localFile || bgSrc },
      walls: s.walls ?? [],
      lights: s.lights ?? [],
      notes: s.notes ?? [],
      tiles: (s.tiles ?? []).map((tile) => ({ ...tile, texture: { ...(tile.texture ?? {}), src: copyMapFile(tile.texture?.src) || tile.texture?.src } })),
      regions: s.regions ?? [],
      drawings: s.drawings ?? [],
      tokens: (s.tokens ?? []).map((tok) => ({ ...tok, texture: { ...(tok.texture ?? {}), src: media(tok.texture?.src) || tok.texture?.src } })),
    };
    records.push({
      id: `fw-map-${s._id}`,
      type: "image",
      name: s.name,
      visibility: "gm",
      data: {
        ...(localFile ? { own: true, file: localFile, category: "Maps" } : {}),
        name: s.name,
        fgCategory: folderById.get(s.folder) || "Maps",
        image: { grid: gridType ? "on" : "off", gridsize: `${gridSize},${gridSize}`, layers: { layer: [{ name: s.name, id: "0", parentid: "-1", type: "image", bitmap: localFile || bgSrc }] } },
        foundryScene,
      },
    });
    counts.image = (counts.image ?? 0) + 1;
  }

  // 6. Wire PCs into Party Sheet
  if (characterIds.length > 0) {
    records.push({
      id: "party",
      type: "party",
      name: "Party",
      visibility: "all",
      data: {
        members: characterIds,
        parcel: { coins: {}, items: {} },
        quests: {},
        encounters: {},
        awards: {},
        order: { marching: [...characterIds], watches: {} },
      },
    });
  }

  const hasMapExtras = Object.keys(mapWalls).length > 0 || Object.keys(mapSettings).length > 0;
  const state = {
    records,
    books: { active: [], shared: [], images: [] },
    ...(hasMapExtras ? { map: { walls: mapWalls, sight: mapSight, settings: mapSettings } } : {}),
  };
  campaigns.writeState(campaignFile, created.id, state, { records: true });

  try {
    campaigns.backup(campaignFile, { id: created.id, reason: "import", label: `Imported from Foundry: ${meta.title}` });
  } catch {
    /* non-fatal */
  }

  const allWarnings = [...warnings, ...missingAssets.map((a) => `Missing asset: ${a}`)];

  return {
    ok: true,
    kind: "foundry-world",
    campaign: created,
    system: meta.system,
    adapter: dnd5e ? "dnd5e" : adapterFor(meta.system) || "generic",
    counts,
    totalRecords: records.length,
    characters: characterIds.length,
    maps: copiedMaps.size,
    copiedMaps: copiedMaps.size,
    copiedAssets: copiedAssets.size,
    missingAssets,
    warnings: allWarnings,
  };
}

module.exports = { listFoundryWorlds, inspectFoundryWorld, importFoundryWorld, readWorldMeta };
