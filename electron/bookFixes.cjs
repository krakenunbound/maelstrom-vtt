// Module Playtest Mode — inspect campaign fixes for a .kpack book and safely promote
// ONLY GM-selected structural fixes back into the source .kpack (with automatic .kpack.bak backup).
//
// Hard safety wall: live play state (tokens, explored fog of war, death markers, drawings,
// templates, manual masks, secret door "found" flags, combat tracker, chat, and campaign-only
// records) is NEVER inspected or written to a source book.
const fs = require("fs");
const path = require("path");
const { unzipSync, zipSync, strToU8 } = require("fflate");
const { krakenRecordname } = require("../shared/text/formatted.mjs");
const { releaseModuleCaches } = require("./importers/fgModule.cjs");
const { imageScene } = require("./importers/fgMaps.cjs");

const MAP_LAYERS = ["walls", "lights", "settings", "regions"];
const DOOR_STATE_LABEL = { 0: "Closed", 1: "Open", 2: "Locked" };

const escapeXml = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (text) => escapeXml(text).replace(/"/g, "&quot;");

function cleanBookFixFlags(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [bookId, entry] of Object.entries(raw).slice(0, 200)) {
    const id = String(bookId ?? "").trim().slice(0, 200);
    if (!id || !entry || typeof entry !== "object") continue;
    const maps = {};
    if (entry.maps && typeof entry.maps === "object" && !Array.isArray(entry.maps)) {
      for (const [sceneId, layers] of Object.entries(entry.maps).slice(0, 500)) {
        const sid = String(sceneId ?? "").trim().slice(0, 120);
        if (!sid || !Array.isArray(layers)) continue;
        const clean = [...new Set(layers.filter((l) => MAP_LAYERS.includes(String(l))))];
        if (clean.length) maps[sid] = clean;
      }
    }
    const pages = Array.isArray(entry.pages)
      ? [...new Set(entry.pages.map((p) => String(p ?? "").trim().slice(0, 120)).filter(Boolean))].slice(0, 500)
      : [];
    const records = Array.isArray(entry.records)
      ? [...new Set(entry.records.map((r) => String(r ?? "").trim().slice(0, 200)).filter(Boolean))].slice(0, 500)
      : [];
    if (Object.keys(maps).length || pages.length || records.length) {
      out[id] = { maps, pages, records };
    }
  }
  return out;
}

function toggleBookFixFlag(flags, { book, kind, key, layer, on }) {
  const bookId = String(book ?? "").trim().slice(0, 200);
  const itemKey = String(key ?? "").trim().slice(0, 200);
  if (!bookId || !itemKey) throw new Error("Missing book or item identifier.");
  const next = cleanBookFixFlags(flags);
  const entry = next[bookId] ?? { maps: {}, pages: [], records: [] };

  if (kind === "map") {
    const layersToToggle = layer && MAP_LAYERS.includes(String(layer)) ? [String(layer)] : [...MAP_LAYERS];
    const current = new Set(entry.maps[itemKey] ?? []);
    for (const l of layersToToggle) {
      if (on) current.add(l);
      else current.delete(l);
    }
    if (current.size) entry.maps[itemKey] = [...current];
    else delete entry.maps[itemKey];
  } else if (kind === "page") {
    const set = new Set(entry.pages);
    if (on) set.add(itemKey);
    else set.delete(itemKey);
    entry.pages = [...set];
  } else if (kind === "record") {
    const set = new Set(entry.records);
    if (on) set.add(itemKey);
    else set.delete(itemKey);
    entry.records = [...set];
  } else {
    throw new Error("Flag kind must be map, page, or record.");
  }

  if (Object.keys(entry.maps).length || entry.pages.length || entry.records.length) next[bookId] = entry;
  else delete next[bookId];
  return next;
}

// Strip runtime-only fields (like secret door `found: true`) before comparing or writing walls into a .kpack.
function sanitizeWallForBook(wall) {
  if (!wall || typeof wall !== "object") return null;
  const { found: _found, ...clean } = wall;
  return {
    id: String(clean.id ?? ""),
    x1: Math.round(Number(clean.x1 ?? 0) * 10) / 10,
    y1: Math.round(Number(clean.y1 ?? 0) * 10) / 10,
    x2: Math.round(Number(clean.x2 ?? 0) * 10) / 10,
    y2: Math.round(Number(clean.y2 ?? 0) * 10) / 10,
    kind: String(clean.kind ?? "wall"),
    sight: Number(clean.sight ?? 20),
    light: Number(clean.light ?? 20),
    sound: Number(clean.sound ?? 20),
    move: Number(clean.move ?? 20),
    dir: Number(clean.dir ?? 0),
    door: Number(clean.door ?? 0),
    ds: [0, 1, 2].includes(Number(clean.ds)) ? Number(clean.ds) : 0,
    toggle: String(clean.toggle ?? "none"),
    threshold: clean.threshold ?? null,
    hidden: Boolean(clean.hidden),
    ...(clean.group ? { group: String(clean.group) } : {}),
    ...(clean.doorKind ? { doorKind: String(clean.doorKind) } : {}),
    ...(clean.doorSounds ? { doorSounds: clean.doorSounds } : {}),
  };
}

function sanitizeLightForBook(light) {
  if (!light || typeof light !== "object") return null;
  return {
    id: String(light.id ?? ""),
    x: Math.round(Number(light.x ?? 0) * 10) / 10,
    y: Math.round(Number(light.y ?? 0) * 10) / 10,
    bright: Number(light.bright ?? 0),
    dim: Number(light.dim ?? 0),
    color: String(light.color ?? "#ffb347"),
    on: light.on !== false,
    ...(light.name ? { name: String(light.name) } : {}),
    ...(light.preset ? { preset: String(light.preset) } : {}),
    ...(light.animation ? { animation: String(light.animation), speed: Number(light.speed ?? 0.5) } : {}),
    ...(Number.isFinite(Number(light.alpha)) ? { alpha: Number(light.alpha) } : {}),
    ...(Number.isFinite(Number(light.angle)) ? { angle: Number(light.angle) } : {}),
    ...(Number.isFinite(Number(light.rotation)) ? { rotation: Number(light.rotation) } : {}),
  };
}

function sanitizeRegionForBook(region) {
  if (!region || typeof region !== "object") return null;
  const { revealed: _rev, triggered: _trig, ...rest } = region;
  return rest;
}

function sanitizeSettingsForBook(settings, sight) {
  const out = {};
  if (settings && typeof settings === "object") {
    if (settings.grid && typeof settings.grid === "object") out.grid = settings.grid;
    if (settings.darkness !== undefined && settings.darkness !== null) out.darkness = Number(settings.darkness);
    if (settings.ambient !== undefined) out.ambient = settings.ambient;
    if (settings.playerDrawing !== undefined && settings.playerDrawing !== null) out.playerDrawing = Boolean(settings.playerDrawing);
    if (settings.diagonal !== undefined && settings.diagonal !== null) out.diagonal = String(settings.diagonal);
  }
  if (typeof sight === "boolean") out.sight = sight;
  return out;
}

function normalizeJson(value) {
  if (value === null || value === undefined || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(normalizeJson);
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] === undefined) continue;
    out[key] = normalizeJson(value[key]);
  }
  return out;
}

const sameJson = (a, b) => JSON.stringify(normalizeJson(a)) === JSON.stringify(normalizeJson(b));

function doorGroupOf(wall) {
  if (typeof wall.group === "string" && wall.group) return wall.group;
  const match = /^(fg-.+)-\d+$/.exec(String(wall.id ?? ""));
  return match ? match[1] : String(wall.id ?? "");
}

function isDoorWall(wall) {
  return Boolean(wall && (Number(wall.door) > 0 || (wall.toggle && wall.toggle !== "none")));
}

function isKpackFile(bookFile) {
  return Boolean(bookFile && /\.kpack$/i.test(String(bookFile)) && fs.existsSync(bookFile));
}

function readKpack(bookFile) {
  if (!isKpackFile(bookFile)) throw new Error("Only .kpack books can receive promoted fixes.");
  const entries = unzipSync(new Uint8Array(fs.readFileSync(bookFile)));
  if (!entries["kraken-pack.json"] || !entries["records.json"]) {
    throw new Error(`${path.basename(bookFile)} is not a valid Maelstrom .kpack file.`);
  }
  const manifest = JSON.parse(Buffer.from(entries["kraken-pack.json"]).toString("utf8"));
  const records = JSON.parse(Buffer.from(entries["records.json"]).toString("utf8"));
  return { entries, manifest, records };
}

// Convert Campaign Book / Book Editor blocks back into native .kpack refpage blocks.
function editorBlocksToRefpageBlocks(blocks) {
  const out = {};
  let idx = 0;
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (!block || typeof block !== "object") continue;
    idx += 1;
    const key = `id-${String(idx).padStart(5, "0")}`;
    if (block.kind === "header") {
      out[key] = { blocktype: "header", text: String(block.text ?? "") };
    } else if (block.kind === "twocol") {
      out[key] = { blocktype: "dualtext", text: String(block.text ?? ""), text2: String(block.text2 ?? "") };
    } else if (block.kind === "picture") {
      out[key] = {
        blocktype: "image",
        align: String(block.align || "center"),
        picture: String(block.file || ""),
        caption: String(block.caption ?? ""),
        scale: Number(block.scale) || 100,
      };
    } else if (block.kind === "textpic") {
      const left = block.side === "left";
      out[key] = {
        blocktype: left ? "imageleft" : "imageright",
        align: left ? "right,left" : "left,right",
        picture: String(block.file || ""),
        caption: String(block.caption ?? ""),
        scale: Number(block.scale) || 100,
        text: String(block.text ?? ""),
      };
    } else if (block.kind === "links") {
      const items = (Array.isArray(block.links) ? block.links : [])
        .map((link) => {
          const rn = krakenRecordname(link);
          return `<link class="kraken" recordname="${escapeAttr(rn)}">${escapeXml(link.label || "Link")}</link>`;
        })
        .join("");
      out[key] = { blocktype: "text", frame: "", text: items ? `<linklist>${items}</linklist>` : "" };
    } else {
      out[key] = { blocktype: "text", frame: String(block.frame ?? ""), text: String(block.text ?? "") };
    }
  }
  return out;
}

function baselineMapFromRecord(record, bookFile, sceneId, label) {
  const kraken = record.data?.kraken && typeof record.data.kraken === "object" ? record.data.kraken : null;
  let scene = null;
  try {
    const built = imageScene(record, bookFile, sceneId, label);
    scene = built?.scene ?? null;
  } catch {
    scene = null;
  }
  const importWall = (wall) => {
    const fgWindow = wall.door === 1 && Number(wall.sight) === 0 && Number(wall.move) !== 0;
    return sanitizeWallForBook({
      ...wall,
      kind: wall.kind || (wall.door === 2 ? "secret" : fgWindow ? "window" : wall.door === 1 ? "door" : Number(wall.sight) === 10 ? "terrain" : Number(wall.sight) === 0 && Number(wall.move) !== 0 ? "invisible" : Number(wall.move) === 0 && Number(wall.sight) !== 0 ? "ethereal" : Number(wall.sight) === 30 ? "window" : "wall"),
      ...(fgWindow ? { door: 0, toggle: "players" } : {}),
    });
  };
  const walls = Array.isArray(kraken?.walls)
    ? kraken.walls.map(sanitizeWallForBook).filter(Boolean)
    : (scene?.walls ?? []).map(importWall).filter(Boolean);
  const lights = Array.isArray(kraken?.lights)
    ? kraken.lights.map(sanitizeLightForBook).filter(Boolean)
    : (scene?.lights ?? []).map((l) => sanitizeLightForBook({ ...l, on: !l.hidden })).filter(Boolean);
  const regions = Array.isArray(kraken?.regions)
    ? kraken.regions.map(sanitizeRegionForBook).filter(Boolean)
    : (scene?.regions ?? []).map(sanitizeRegionForBook).filter(Boolean);
  const baseSettings = kraken?.settings && typeof kraken.settings === "object"
    ? kraken.settings
    : kraken?.grid && typeof kraken.grid === "object"
      ? { grid: kraken.grid }
      : {};
  const settings = sanitizeSettingsForBook(baseSettings, typeof kraken?.sight === "boolean" ? kraken.sight : undefined);
  return { walls, lights, regions, settings };
}

function matchFrameToBook(frame, bookId, bookInfo, manifest) {
  if (!frame || typeof frame !== "object" || !frame.module) return false;
  const mod = String(frame.module).trim().toLowerCase();
  const candidates = new Set(
    [bookId, bookInfo?.id, bookInfo?.name, bookInfo?.title, manifest?.name, manifest?.title]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase()),
  );
  return candidates.has(mod);
}

function summarizeWallDiff(baseWalls, curWalls) {
  const baseById = new Map(baseWalls.map((w) => [w.id, w]));
  const curById = new Map(curWalls.map((w) => [w.id, w]));
  let added = 0;
  let removed = 0;
  let modified = 0;
  let dsChanged = 0;
  for (const [id, w] of curById) {
    const prev = baseById.get(id);
    if (!prev) added += 1;
    else if (!sameJson(prev, w)) {
      modified += 1;
      if (prev.ds !== w.ds) dsChanged += 1;
    }
  }
  for (const id of baseById.keys()) if (!curById.has(id)) removed += 1;
  const parts = [];
  if (added) parts.push(`+${added} added`);
  if (removed) parts.push(`-${removed} removed`);
  if (modified) parts.push(`${modified} edited`);
  if (dsChanged) parts.push(`${dsChanged} door starting state${dsChanged === 1 ? "" : "s"}`);
  return parts.join(", ") || "Walls & doors updated";
}

function summarizeLightDiff(baseLights, curLights) {
  const diff = curLights.length - baseLights.length;
  if (diff > 0) return `+${diff} light${diff === 1 ? "" : "s"} (${curLights.length} total)`;
  if (diff < 0) return `${diff} light${diff === -1 ? "" : "s"} (${curLights.length} total)`;
  return `${curLights.length} light${curLights.length === 1 ? "" : "s"} modified`;
}

function inspectBookFixes({ bookId, bookFile, bookInfo, mapState, bookEdits, records, flags = {} }) {
  if (!isKpackFile(bookFile)) {
    return { bookId, title: bookInfo?.title || bookId, writable: false, reason: "Only Maelstrom .kpack books can be updated directly.", maps: [], pages: [], records: [] };
  }
  const { manifest, records: packRecords } = readKpack(bookFile);
  const label = String(manifest.name || bookInfo?.name || bookId);
  const bookFlags = cleanBookFixFlags(flags)[bookId] ?? { maps: {}, pages: [], records: [] };

  // Index pack records by fgPath (with and without @Book)
  const packByPath = new Map();
  const packImageByPath = new Map();
  const packRefpageByKey = new Map();
  for (const rec of packRecords) {
    const fgPath = String(rec.data?.fgPath ?? "");
    const bare = fgPath.replace(/@.*$/, "");
    if (fgPath) packByPath.set(fgPath, rec);
    if (bare) packByPath.set(bare, rec);
    if (rec.type === "image" && bare) packImageByPath.set(bare, rec);
    if (rec.type === "refpage" && bare) {
      const m = /\.([^.]+)$/.exec(bare);
      if (m) packRefpageByKey.set(m[1], rec);
      packRefpageByKey.set(bare, rec);
    }
  }

  // 1. Maps belonging to this book
  const maps = [];
  const frames = mapState?.frames && typeof mapState.frames === "object" ? mapState.frames : {};
  for (const [sceneId, frame] of Object.entries(frames)) {
    if (!matchFrameToBook(frame, bookId, bookInfo, manifest)) continue;
    const imgKey = String(frame.image ?? "").replace(/@.*$/, "");
    const packRec = packImageByPath.get(imgKey);
    if (!packRec) continue;

    const base = baselineMapFromRecord(packRec, bookFile, sceneId, label);
    const curWalls = Array.isArray(mapState.walls?.[sceneId]) ? mapState.walls[sceneId].map(sanitizeWallForBook).filter(Boolean) : null;
    const curLights = Array.isArray(mapState.lights?.[sceneId]) ? mapState.lights[sceneId].map(sanitizeLightForBook).filter(Boolean) : null;
    const curRegions = Array.isArray(mapState.regions?.[sceneId]) ? mapState.regions[sceneId].map(sanitizeRegionForBook).filter(Boolean) : null;
    const hasCustomSettings = Boolean(mapState.settings?.[sceneId] || typeof mapState.sight?.[sceneId] === "boolean");
    const curSettings = hasCustomSettings ? sanitizeSettingsForBook(mapState.settings?.[sceneId], mapState.sight?.[sceneId]) : null;

    const flaggedLayers = new Set(bookFlags.maps[sceneId] ?? []);
    const layers = [];
    if (curWalls && !sameJson(base.walls, curWalls)) {
      layers.push({ key: "walls", label: "Walls, Doors & Starting States", summary: summarizeWallDiff(base.walls, curWalls), flagged: flaggedLayers.has("walls") });
    }
    if (curLights && !sameJson(base.lights, curLights)) {
      layers.push({ key: "lights", label: "Lights", summary: summarizeLightDiff(base.lights, curLights), flagged: flaggedLayers.has("lights") });
    }
    if (curSettings && Object.keys(curSettings).length && !sameJson(base.settings, curSettings)) {
      const parts = [];
      if (curSettings.grid) parts.push("grid");
      if (curSettings.darkness !== undefined) parts.push(`darkness ${Math.round(curSettings.darkness * 100)}%`);
      if (curSettings.ambient) parts.push("ambient lighting");
      if (typeof curSettings.sight === "boolean") parts.push(`LOS ${curSettings.sight ? "on" : "off"}`);
      layers.push({ key: "settings", label: "Grid & Lighting Settings", summary: parts.join(", ") || "Map settings updated", flagged: flaggedLayers.has("settings") });
    }
    if (curRegions && !sameJson(base.regions, curRegions)) {
      layers.push({ key: "regions", label: "Regions & Traps", summary: `${curRegions.length} region${curRegions.length === 1 ? "" : "s"} (was ${base.regions.length})`, flagged: flaggedLayers.has("regions") });
    }

    // Optional per-door live state differences (NEVER pre-checked; lets GM opt-in one open door as new starting default)
    const liveDoors = mapState.doors?.[sceneId] ?? {};
    const doorStates = [];
    const seenGroups = new Set();
    for (const wall of curWalls ?? base.walls) {
      if (!isDoorWall(wall)) continue;
      const grp = doorGroupOf(wall);
      if (seenGroups.has(grp)) continue;
      const liveState = wall.id in liveDoors ? liveDoors[wall.id] : wall.ds;
      if (liveState !== wall.ds) {
        seenGroups.add(grp);
        doorStates.push({
          id: wall.id,
          group: grp,
          label: `${wall.kind === "window" ? "Window" : wall.door === 2 ? "Secret Door" : "Door"} at (${Math.round((wall.x1 + wall.x2) / 2)}, ${Math.round((wall.y1 + wall.y2) / 2)})`,
          fromState: wall.ds,
          toState: liveState,
          fromLabel: DOOR_STATE_LABEL[wall.ds] ?? "Closed",
          toLabel: DOOR_STATE_LABEL[liveState] ?? "Open",
        });
      }
    }

    if (layers.length || doorStates.length) {
      maps.push({
        sceneId,
        fgPath: imgKey,
        name: packRec.name || sceneId,
        layers,
        doorStates,
      });
    }
  }

  // 2. Book Pages edited in this campaign
  const pages = [];
  const prefix = `${bookId}|`;
  const flaggedPages = new Set(bookFlags.pages);
  if (bookEdits instanceof Map) {
    for (const [editKey, edited] of bookEdits.entries()) {
      if (!editKey.startsWith(prefix)) continue;
      const pageId = editKey.slice(prefix.length);
      const packPage = packRefpageByKey.get(pageId);
      if (!packPage) continue;
      pages.push({
        pageId,
        name: edited.name || packPage.name || pageId,
        originalName: packPage.name || pageId,
        blockCount: Array.isArray(edited.blocks) ? edited.blocks.length : 0,
        flagged: flaggedPages.has(pageId),
      });
    }
  }

  // 3. Book-sourced Records modified in this campaign (NPCs, items, stories, tables, spells, etc.)
  const modRecords = [];
  const flaggedRecords = new Set(bookFlags.records);
  const allRecs = typeof records?.list === "function" ? records.list() : Array.isArray(records) ? records : [];
  for (const rec of allRecs) {
    // Hard wall: never include campaign-owned records (source === "") or image records (handled under Maps)
    if (!rec?.source || rec.type === "image") continue;
    const srcLower = String(rec.source).trim().toLowerCase();
    const matchesBook = [bookInfo?.name, manifest.name, bookInfo?.title, bookId]
      .filter(Boolean)
      .some((v) => String(v).trim().toLowerCase() === srcLower);
    if (!matchesBook) continue;
    const fgPath = String(rec.data?.fgPath ?? "");
    const bare = fgPath.replace(/@.*$/, "");
    const packRec = packByPath.get(fgPath) || packByPath.get(bare);
    if (!packRec) continue;
    if (rec.name === packRec.name && sameJson(rec.data ?? {}, packRec.data ?? {})) continue;
    modRecords.push({
      id: rec.id,
      fgPath: bare || fgPath,
      type: rec.type,
      name: rec.name,
      originalName: packRec.name,
      flagged: flaggedRecords.has(rec.id) || flaggedRecords.has(bare),
    });
  }

  return {
    bookId,
    title: manifest.title || bookInfo?.title || bookId,
    file: path.basename(bookFile),
    writable: true,
    maps,
    pages,
    records: modRecords,
  };
}

function applyBookFixes({ bookId, bookFile, bookInfo, selection, mapState, bookEdits, records, flags = {}, onClearPageEdit }) {
  if (!isKpackFile(bookFile)) throw new Error("Only Maelstrom .kpack books can receive promoted fixes.");
  const sel = selection && typeof selection === "object" ? selection : {};
  const mapSelections = Array.isArray(sel.maps) ? sel.maps : [];
  const pageSelections = new Set(Array.isArray(sel.pages) ? sel.pages.map(String) : []);
  const recordSelections = new Set(Array.isArray(sel.records) ? sel.records.map(String) : []);

  const hasAny =
    mapSelections.some((m) => (Array.isArray(m?.layers) && m.layers.length) || (Array.isArray(m?.doorStates) && m.doorStates.length)) ||
    pageSelections.size > 0 ||
    recordSelections.size > 0;
  if (!hasAny) throw new Error("Select at least one fix to promote to the book.");

  const { entries, manifest, records: packRecords } = readKpack(bookFile);
  const label = String(manifest.name || bookInfo?.name || bookId);

  const packByPath = new Map();
  const packImageByPath = new Map();
  const packRefpageByKey = new Map();
  for (const rec of packRecords) {
    const fgPath = String(rec.data?.fgPath ?? "");
    const bare = fgPath.replace(/@.*$/, "");
    if (fgPath) packByPath.set(fgPath, rec);
    if (bare) packByPath.set(bare, rec);
    if (rec.type === "image" && bare) packImageByPath.set(bare, rec);
    if (rec.type === "refpage" && bare) {
      const m = /\.([^.]+)$/.exec(bare);
      if (m) packRefpageByKey.set(m[1], rec);
      packRefpageByKey.set(bare, rec);
    }
  }

  const nextFlags = cleanBookFixFlags(flags);
  const summary = { mapsUpdated: 0, layersUpdated: 0, doorsUpdated: 0, pagesUpdated: 0, recordsUpdated: 0, backupFile: "" };

  // 1. Apply selected map layers & optional per-door starting states
  for (const item of mapSelections) {
    const sceneId = String(item?.sceneId ?? "");
    const chosenLayers = new Set((Array.isArray(item?.layers) ? item.layers : []).filter((l) => MAP_LAYERS.includes(String(l))));
    const chosenDoorIds = new Set((Array.isArray(item?.doorStates) ? item.doorStates : []).map(String));
    if (!sceneId || (!chosenLayers.size && !chosenDoorIds.size)) continue;
    const frame = mapState?.frames?.[sceneId];
    if (!frame || !matchFrameToBook(frame, bookId, bookInfo, manifest)) continue;
    const imgKey = String(frame.image ?? "").replace(/@.*$/, "");
    const packRec = packImageByPath.get(imgKey);
    if (!packRec) continue;

    const kraken = packRec.data?.kraken && typeof packRec.data.kraken === "object" ? { ...packRec.data.kraken } : {};
    let mapTouched = false;

    // Walls (or explicit door starting states)
    if (chosenLayers.has("walls") || chosenDoorIds.size > 0) {
      const base = baselineMapFromRecord(packRec, bookFile, sceneId, label);
      const sourceWalls = chosenLayers.has("walls") && Array.isArray(mapState.walls?.[sceneId])
        ? mapState.walls[sceneId].map(sanitizeWallForBook).filter(Boolean)
        : base.walls.map(sanitizeWallForBook).filter(Boolean);
      const liveDoors = mapState.doors?.[sceneId] ?? {};
      const optedGroups = new Set();
      for (const w of sourceWalls) {
        if (chosenDoorIds.has(w.id)) optedGroups.add(doorGroupOf(w));
      }
      const finalWalls = sourceWalls.map((w) => {
        if (chosenDoorIds.size > 0 && isDoorWall(w) && (chosenDoorIds.has(w.id) || optedGroups.has(doorGroupOf(w)))) {
          const live = w.id in liveDoors ? liveDoors[w.id] : w.ds;
          if ([0, 1, 2].includes(live) && live !== w.ds) {
            summary.doorsUpdated += 1;
            // Also update live campaign wall.ds so campaign stays aligned with the new default
            const liveWall = (mapState.walls?.[sceneId] ?? []).find((lw) => lw.id === w.id);
            if (liveWall) liveWall.ds = live;
            return { ...w, ds: live };
          }
        }
        return w;
      });
      kraken.walls = finalWalls;
      if (chosenLayers.has("walls")) summary.layersUpdated += 1;
      mapTouched = true;
    }

    if (chosenLayers.has("lights") && Array.isArray(mapState.lights?.[sceneId])) {
      kraken.lights = mapState.lights[sceneId].map(sanitizeLightForBook).filter(Boolean);
      summary.layersUpdated += 1;
      mapTouched = true;
    }

    if (chosenLayers.has("settings")) {
      const cleaned = sanitizeSettingsForBook(mapState.settings?.[sceneId], mapState.sight?.[sceneId]);
      if (Object.keys(cleaned).length) {
        kraken.settings = cleaned;
        if (cleaned.grid) kraken.grid = cleaned.grid;
        if (typeof cleaned.sight === "boolean") kraken.sight = cleaned.sight;
        summary.layersUpdated += 1;
        mapTouched = true;
      }
    }

    if (chosenLayers.has("regions") && Array.isArray(mapState.regions?.[sceneId])) {
      kraken.regions = mapState.regions[sceneId].map(sanitizeRegionForBook).filter(Boolean);
      summary.layersUpdated += 1;
      mapTouched = true;
    }

    if (mapTouched) {
      packRec.data = { ...(packRec.data ?? {}), kraken };
      summary.mapsUpdated += 1;
      // Clear promoted flags for this map's promoted layers
      if (nextFlags[bookId]?.maps?.[sceneId]) {
        const left = nextFlags[bookId].maps[sceneId].filter((l) => !chosenLayers.has(l));
        if (left.length) nextFlags[bookId].maps[sceneId] = left;
        else delete nextFlags[bookId].maps[sceneId];
      }
    }
  }

  // 2. Apply selected Book Page edits
  const promotedPages = [];
  if (bookEdits instanceof Map && pageSelections.size > 0) {
    for (const pageId of pageSelections) {
      const editKey = `${bookId}|${pageId}`;
      const edited = bookEdits.get(editKey);
      const packPage = packRefpageByKey.get(pageId);
      if (!edited || !packPage) continue;
      const newName = String(edited.name || packPage.name || pageId);
      packPage.name = newName;
      packPage.data = {
        ...(packPage.data ?? {}),
        name: newName,
        blocks: editorBlocksToRefpageBlocks(edited.blocks),
      };
      // Update page name in refindex too if present
      const pageFgPath = String(packPage.data?.fgPath ?? "");
      const pageBare = pageFgPath.replace(/@.*$/, "");
      for (const idxRec of packRecords) {
        if (idxRec.type !== "refindex") continue;
        const chapters = idxRec.data?.chapters || idxRec.data?.category?.chapters || {};
        for (const ch of Object.values(chapters)) {
          for (const sub of Object.values(ch?.subchapters || {})) {
            for (const entry of Object.values(sub?.refpages || {})) {
              const rn = String(entry?.listlink?.recordname ?? "");
              if (rn && (rn === pageFgPath || rn.replace(/@.*$/, "") === pageBare)) {
                entry.name = newName;
              }
            }
          }
        }
      }
      promotedPages.push(pageId);
      summary.pagesUpdated += 1;
      if (nextFlags[bookId]?.pages) {
        nextFlags[bookId].pages = nextFlags[bookId].pages.filter((p) => p !== pageId);
      }
    }
  }

  // 3. Apply selected Record edits (NPCs, items, stories, tables, spells, etc.)
  const allRecs = typeof records?.list === "function" ? records.list() : Array.isArray(records) ? records : [];
  const recById = new Map(allRecs.map((r) => [r.id, r]));
  for (const recId of recordSelections) {
    const rec = recById.get(recId);
    if (!rec || !rec.source || rec.type === "image") continue;
    const fgPath = String(rec.data?.fgPath ?? "");
    const bare = fgPath.replace(/@.*$/, "");
    const packRec = packByPath.get(fgPath) || packByPath.get(bare);
    if (!packRec) continue;
    packRec.name = rec.name;
    packRec.data = {
      ...structuredClone(rec.data ?? {}),
      ...(packRec.data?.fgPath ? { fgPath: packRec.data.fgPath } : {}),
    };
    summary.recordsUpdated += 1;
    if (nextFlags[bookId]?.records) {
      nextFlags[bookId].records = nextFlags[bookId].records.filter((r) => r !== recId && r !== bare);
    }
  }

  if (summary.mapsUpdated + summary.pagesUpdated + summary.recordsUpdated === 0) {
    throw new Error("None of the selected fixes matched records in this .kpack.");
  }

  // Automatic backup (.kpack.bak) before writing
  const backupFile = `${bookFile}.bak`;
  fs.copyFileSync(bookFile, backupFile);
  summary.backupFile = path.basename(backupFile);

  // Update manifest timestamp and re-zip atomically
  manifest.updated = new Date().toISOString();
  entries["kraken-pack.json"] = strToU8(JSON.stringify(manifest, null, 2));
  entries["records.json"] = strToU8(JSON.stringify(packRecords));
  const outBytes = zipSync(entries, { level: 6 });
  const tmpFile = `${bookFile}.tmp`;
  fs.writeFileSync(tmpFile, Buffer.from(outBytes));
  fs.renameSync(tmpFile, bookFile);

  // Clear promoted book page edits from campaign (leaving unchecked edits untouched!)
  for (const pageId of promotedPages) {
    if (typeof onClearPageEdit === "function") onClearPageEdit(bookId, pageId);
    else if (bookEdits instanceof Map) bookEdits.delete(`${bookId}|${pageId}`);
  }

  // Release module cache so subsequent opens read the updated .kpack immediately
  if (typeof releaseModuleCaches === "function") releaseModuleCaches();

  return {
    ...summary,
    flags: cleanBookFixFlags(nextFlags),
  };
}

module.exports = {
  MAP_LAYERS,
  cleanBookFixFlags,
  toggleBookFixFlag,
  inspectBookFixes,
  applyBookFixes,
};
