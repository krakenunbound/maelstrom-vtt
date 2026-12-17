"use strict";
// Fantasy Grounds live campaign importer (campaigns/<name>/ -> Maelstrom VTT campaign).
// Reads campaign.xml, db.xml (with fgSanitizer self-healing), modulestate.xml, and
// campaign images/, tokens/, portraits/ — read-only, never modifying FG's folder.
//
// Produces a complete, immediately playable Maelstrom campaign:
//   - Auto-detected ruleset & unique campaign name
//   - PCs (<charsheet>) imported as character records & wired into the Party Sheet
//   - Story (<encounter>), Notes (<notes>), Homebrew NPCs (<npc>), Items (<item>),
//     Spells (<spell>), Encounters (<battle>), Treasure Parcels (<treasureparcels>),
//     Quests (<quest>), Tables (<tables>), and Campaign Maps (<image> + walls/lights/pins)
//   - Campaign images copied into Documents/Maelstrom VTT/Campaigns/<name>/Maps
//   - Campaign tokens & portraits copied into Documents/Maelstrom VTT/Campaigns/<name>/Assets
//   - Active FG modules matched to installed .kpack books and auto-activated
//   - Atomic save + initial verified backup so Campaign Health Check starts 100% green

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DOMParser, XMLSerializer } = require("@xmldom/xmldom");
const { strFromU8 } = require("fflate");
const campaigns = require("../campaigns.cjs");
const campaignAssets = require("../campaignAssets.cjs");
const packs = require("../packs.cjs");
const fgModule = require("./fgModule.cjs");
const { sanitizeXml, healMediaReferences } = require("./fgSanitizer.cjs");

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|webm|mp4)$/i;
const ASSET_EXT = /\.(png|jpe?g|webp|webm)$/i;

function elements(node) {
  const out = [];
  for (let child = node?.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) out.push(child);
  }
  return out;
}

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

function parseXmlHealed(rawText, healedOut = []) {
  const attempt = (input) => {
    const errors = [];
    const doc = new DOMParser({
      errorHandler: { warning: () => undefined, error: (m) => errors.push(m), fatalError: (m) => errors.push(m) },
    }).parseFromString(input.replace(/^\uFEFF/, ""), "text/xml");
    return { doc, errors };
  };
  let res = attempt(rawText);
  if (res.doc?.documentElement && res.errors.length === 0) return res.doc.documentElement;
  const { xml, healed } = sanitizeXml(rawText);
  res = attempt(xml);
  if (res.doc?.documentElement && res.errors.length === 0) {
    healedOut.push(...healed);
    return res.doc.documentElement;
  }
  const fatal = [];
  const tolerant = new DOMParser({
    errorHandler: { warning: () => undefined, error: () => undefined, fatalError: (m) => fatal.push(m) },
  }).parseFromString(xml, "text/xml");
  if (tolerant?.documentElement && fatal.length === 0) {
    healedOut.push(...healed);
    if (res.errors.length) healedOut.push({ kind: "xml-recovery", count: res.errors.length, note: res.errors[0] });
    return tolerant.documentElement;
  }
  throw new Error(`Could not parse FG campaign XML: ${res.errors[0] ?? "empty"}`);
}

function innerXml(node) {
  const serializer = new XMLSerializer();
  let text = "";
  for (let child = node.firstChild; child; child = child.nextSibling) {
    text += child.nodeType === 4 ? child.data : serializer.serializeToString(child);
  }
  return text.trim();
}

const LIST_TAGS = new Set(["layer", "occluder", "light", "stroke", "path", "shortcut", "points"]);
function convertNode(node) {
  const type = node.getAttribute("type");
  const kids = elements(node);
  if (type === "number") {
    const value = Number((node.textContent || "").trim().replace(/^(-?\d*),(\d+)$/, "$1.$2"));
    return Number.isFinite(value) ? value : 0;
  }
  if (type === "formattedtext" || (type === "string" && kids.length)) return innerXml(node);
  if (type === "windowreference") {
    const ref = {};
    for (const kid of kids) ref[kid.tagName] = (kid.textContent || "").trim();
    return ref;
  }
  if (type === "string" && kids.length === 0) return (node.textContent || "").replace(/\\n/g, "\n");
  if (type && kids.length === 0) return node.textContent || "";
  if (kids.length === 0) {
    const text = (node.textContent || "").trim();
    return text === "" ? true : text;
  }
  const out = {};
  for (const kid of kids) {
    const value = convertNode(kid);
    if (!LIST_TAGS.has(kid.tagName)) out[kid.tagName] = value;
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

function findFileInsensitive(dir, targetName) {
  if (!fs.existsSync(dir)) return "";
  const exact = path.join(dir, targetName);
  if (fs.existsSync(exact) && fs.statSync(exact).isFile()) return exact;
  const lower = targetName.toLowerCase();
  try {
    const hit = fs.readdirSync(dir).find((e) => e.toLowerCase() === lower);
    if (hit) {
      const full = path.join(dir, hit);
      if (fs.statSync(full).isFile()) return full;
    }
  } catch {
    /* ignore */
  }
  return "";
}

function listFilesRecursive(root, extRegex) {
  if (!root || !fs.existsSync(root)) return [];
  const out = [];
  const walk = (dir, relBase) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile() && (!extRegex || extRegex.test(entry.name))) out.push({ rel, full });
    }
  };
  walk(root, "");
  return out;
}

function readCampaignMeta(folder) {
  const xmlPath = findFileInsensitive(folder, "campaign.xml");
  const dbPath = findFileInsensitive(folder, "db.xml");
  if (!xmlPath && !dbPath) return null;
  let ruleset = "";
  let gmName = "";
  if (xmlPath) {
    try {
      const root = parseXmlHealed(xmlText(fs.readFileSync(xmlPath)));
      const get = (tag) => (elements(root).find((n) => n.tagName.toLowerCase() === tag)?.textContent ?? "").trim();
      ruleset = get("ruleset");
      gmName = get("username");
    } catch {
      /* fallback */
    }
  }
  const krakenRuleset = ruleset ? packs.krakenRuleset(ruleset) : "Worldbuilding";
  const stat = fs.statSync(dbPath || xmlPath);
  return {
    id: path.basename(folder),
    name: path.basename(folder),
    folder: path.resolve(folder),
    fgRuleset: ruleset,
    ruleset: krakenRuleset,
    gmName,
    hasDb: Boolean(dbPath),
    hasImages: fs.existsSync(path.join(folder, "images")),
    hasTokens: fs.existsSync(path.join(folder, "tokens")),
    hasPortraits: fs.existsSync(path.join(folder, "portraits")),
    modifiedAt: stat.mtimeMs,
  };
}

function listFgCampaigns(fgDataDir = fgModule.fgDataFolder()) {
  const root = path.join(fgDataDir, "campaigns");
  if (!fs.existsSync(root)) return { folder: root, campaigns: [] };
  const found = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const meta = readCampaignMeta(path.join(root, entry.name));
    if (meta) found.push(meta);
  }
  return { folder: root, campaigns: found.sort((a, b) => b.modifiedAt - a.modifiedAt) };
}

function readModuleState(folder) {
  const file = findFileInsensitive(folder, "modulestate.xml");
  if (!file) return [];
  try {
    const root = parseXmlHealed(xmlText(fs.readFileSync(file)));
    const out = [];
    for (const mod of elements(root)) {
      if (mod.tagName.toLowerCase() !== "module") continue;
      const name = mod.getAttribute("name") || "";
      const loaded = elements(mod).some((c) => c.tagName.toLowerCase() === "loaded");
      const allow = elements(mod).some((c) => c.tagName.toLowerCase() === "allow");
      if (name && loaded) out.push({ name, players: allow });
    }
    return out;
  } catch {
    return [];
  }
}

// Section map from FG campaign db.xml top-level tags -> MVTT campaign record types.
// Note: FG campaign <encounter> maps to MVTT's campaign "story" record (World > Story).
const CAMPAIGN_SECTIONS = {
  charsheet: "character",
  npc: "npc",
  encounter: "story",
  notes: "note",
  item: "item",
  spell: "spell",
  battle: "battle",
  battlerandom: "battlerandom",
  treasureparcels: "treasureparcels",
  quest: "quest",
  tables: "tables",
  image: "image",
  storytemplate: "storytemplate",
  location: "location",
  vehicle: "vehicle",
  effects: "effect",
};

// C&C ability modifier table (SIEGE standard: 1=-3, 2-3=-2, 4-5=-2, 6-8=-1, 9-12=0, 13-15=+1, 16-17=+2, 18-19=+3)
function cncAbilityBonus(score) {
  const s = Number(score);
  if (!Number.isFinite(s)) return 0;
  if (s <= 1) return -4;
  if (s <= 3) return -3;
  if (s <= 5) return -2;
  if (s <= 8) return -1;
  if (s <= 12) return 0;
  if (s <= 15) return 1;
  if (s <= 17) return 2;
  if (s <= 19) return 3;
  return Math.floor((s - 12) / 2);
}

// Normalize & derive an imported FG character so sheets display Class, Check bonuses, Melee/Ranged, and AC breakdown immediately.
function normalizeFgCharacter(fields, krakenRuleset) {
  const out = structuredClone(fields);
  const { rulesetFor } = require("../../shared/rulesets/registry.mjs");
  const targetRulesetId = rulesetFor(krakenRuleset).id;
  if (!out.ruleset && targetRulesetId) out.ruleset = targetRulesetId;
  if (targetRulesetId === "dnd5e") {
    const hpTotal = Math.max(1, Number(out.hp?.total ?? out.hp?.max ?? out.hp ?? 1) || 1);
    const hpWounds = Math.max(0, Number(out.hp?.wounds ?? 0) || 0);
    const hpTemp = Math.max(0, Number(out.hp?.temporary ?? out.hp?.temp ?? 0) || 0);
    out.hp = { ...(typeof out.hp === "object" && out.hp ? out.hp : {}), total: hpTotal, wounds: hpWounds, ...(hpTemp ? { temporary: hpTemp } : {}) };
  }
  const isCnc = /castles\s*&\s*crusades|siege/i.test(String(krakenRuleset ?? ""));
  if (isCnc) {
    // C&C sheet header (cnc.classes) reads `packages` entries with packagetype === "class"
    const clsName = String(out.class || out.classname || (typeof out.classes === "string" ? out.classes : "")).trim();
    if (clsName) {
      out.classes = out.classes || clsName;
      const pkgs = out.packages && typeof out.packages === "object" ? { ...out.packages } : {};
      const hasClassPkg = Object.values(pkgs).some((p) => p && typeof p === "object" && String(p.packagetype ?? "").toLowerCase() === "class");
      if (!hasClassPkg) {
        pkgs["id-class-00001"] = { name: clsName, packagetype: "class", level: Math.max(1, Number(out.level) || 1) };
      }
      out.packages = pkgs;
    }
    const STATS = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
    const srcAttrs = out.attributes && typeof out.attributes === "object"
      ? out.attributes
      : out.abilities && typeof out.abilities === "object"
        ? out.abilities
        : {};
    out.attributes = { ...srcAttrs };
    let chosen = 0;
    for (const stat of STATS) {
      const row = { ...(out.attributes[stat] ?? {}) };
      row.score = Number(row.score ?? 10);
      row.prime = Number(row.prime ?? 0) ? 1 : 0;
      row.bonus = cncAbilityBonus(row.score);
      if (row.prime) chosen += 1;
      out.attributes[stat] = row;
    }
    out.primes = { ...(out.primes ?? {}), chosen };
    const strMod = out.attributes.strength.bonus;
    const dexMod = out.attributes.dexterity.bonus;
    const bth = Number(out.bth ?? 0) || 0;
    out.bth = bth;
    out.initiative = { ...(out.initiative ?? {}), bonus: dexMod + (Number(out.initiative?.misc) || 0) };
    out.attack = { ...(out.attack ?? {}) };
    out.attack.melee = { ...(out.attack.melee ?? {}), attr: strMod, total: bth + strMod + (Number(out.attack.melee?.misc) || 0) };
    out.attack.ranged = { ...(out.attack.ranged ?? {}), attr: dexMod, total: bth + dexMod + (Number(out.attack.ranged?.misc) || 0) };
    const acTotal = Number(out.ac?.total ?? out.ac ?? 10 + dexMod);
    out.ac = {
      ...(typeof out.ac === "object" && out.ac ? out.ac : {}),
      total: acTotal,
      dex: dexMod,
      flatfooted: Number(out.ac?.flatfooted ?? acTotal - Math.max(dexMod, 0)),
      touch: Number(out.ac?.touch ?? 10 + dexMod),
    };
  }
  return out;
}

const ownSceneIdOf = (file) =>
  `own-${String(file).toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;

// Read PNG/JPEG/WebP dimensions synchronously using fgMaps.pictureSize so FG centered occluders translate cleanly.
function imageDimensions(filePath) {
  try {
    const { pictureSize } = require("./fgMaps.cjs");
    return pictureSize(fs.readFileSync(filePath));
  } catch {
    return null;
  }
}

// Extract MVTT wall segments from an FG <image> record's layers/occluders (FG uses centered Y-up coordinates + layer matrix offset).
function extractFgMapWalls(imageData, dims) {
  const rawLayers = imageData?.image?.layers?.layer;
  const layers = Array.isArray(rawLayers) ? rawLayers : rawLayers ? [rawLayers] : [];
  const baseLayer = layers.find((l) => l && l.type === "image" && l.bitmap) ?? layers.find((l) => l && l.bitmap);
  const matrix = String(baseLayer?.matrix ?? "").split(",").map(Number);
  const baseX = matrix.length === 16 && Number.isFinite(matrix[12]) ? matrix[12] : 0;
  const baseY = matrix.length === 16 && Number.isFinite(matrix[13]) ? matrix[13] : 0;
  const cx = (dims?.width ?? 1000) / 2;
  const cy = (dims?.height ?? 1000) / 2;
  const flag = (v) => v === true || String(v ?? "").toLowerCase() === "true" || String(v ?? "") === "1";
  const walls = [];
  for (const layer of layers) {
    const rawOcc = layer?.occluders?.occluder;
    const occs = Array.isArray(rawOcc) ? rawOcc : rawOcc ? [rawOcc] : [];
    for (const occ of occs) {
      const nums = String(occ?.points ?? "").split(",").map((s) => Number(s.trim())).filter(Number.isFinite);
      if (nums.length < 4) continue;
      const isToggle = flag(occ?.toggleable) || flag(occ?.door);
      const isHidden = flag(occ?.hidden);
      const isOpen = flag(occ?.open);
      const allowVision = flag(occ?.allow_vision);
      const allowMove = flag(occ?.allow_move);
      const isTerrain = flag(occ?.terrain) || flag(occ?.single_sided);
      const isWindow = isToggle && allowVision && !allowMove;
      const isSecret = isToggle && isHidden;
      const isDoor = isToggle && !isWindow;
      const closed = flag(occ?.closed) || flag(occ?.closedpolygon);
      const pts = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        pts.push([Math.round(cx + nums[i] - baseX), Math.round(cy - (nums[i + 1] - baseY))]);
      }
      const addSeg = (a, b) => {
        if (a[0] === b[0] && a[1] === b[1]) return;
        walls.push({
          id: `fgw-${walls.length + 1}`,
          x1: a[0],
          y1: a[1],
          x2: b[0],
          y2: b[1],
          kind: isSecret ? "secret" : isWindow ? "window" : isDoor ? "door" : isTerrain ? "terrain" : allowMove && !allowVision ? "ethereal" : "wall",
          move: allowMove ? 0 : 20,
          sight: allowVision ? 0 : isTerrain ? 10 : 20,
          light: allowVision ? 0 : isTerrain ? 10 : 20,
          door: isSecret ? 2 : isDoor ? 1 : 0,
          ...(isToggle && isOpen ? { ds: 1 } : {}),
        });
      };
      for (let i = 0; i + 1 < pts.length; i++) addSeg(pts[i], pts[i + 1]);
      if (closed && pts.length > 2) addSeg(pts[pts.length - 1], pts[0]);
    }
  }
  return walls;
}

function collectSectionNodes(sectionNode) {
  const out = [];
  const isFlag = (n) => !elements(n).length && !(n.textContent || "").trim();
  for (const child of elements(sectionNode)) {
    if (isFlag(child)) continue;
    if (child.tagName.toLowerCase() === "category") {
      const category = child.getAttribute("name") || "";
      for (const inner of elements(child)) {
        if (!isFlag(inner)) out.push({ node: inner, category });
      }
    } else {
      out.push({ node: child, category: "" });
    }
  }
  return out;
}

function parseFgCampaign(folder) {
  const meta = readCampaignMeta(folder);
  if (!meta) throw new Error(`"${folder}" is not a Fantasy Grounds campaign folder (no campaign.xml or db.xml).`);
  const dbPath = findFileInsensitive(folder, "db.xml");
  const xmlHealed = [];
  const counts = {};
  const records = [];
  const characterIds = [];
  let motd = "";
  let calendarInfo = null;

  const imagesFiles = listFilesRecursive(path.join(folder, "images"), IMAGE_EXT);
  const tokenFiles = listFilesRecursive(path.join(folder, "tokens"), ASSET_EXT);
  const portraitFiles = listFilesRecursive(path.join(folder, "portraits"), ASSET_EXT);
  const allMediaRel = [
    ...imagesFiles.map((f) => `images/${f.rel}`),
    ...tokenFiles.map((f) => `tokens/${f.rel}`),
    ...portraitFiles.map((f) => `portraits/${f.rel}`),
  ];

function resolveFgVisibility(node, fields) {
  let explicitPublic = false;
  let explicitPrivate = false;
  let owner = "";
  const sharedWith = [];
  for (const child of elements(node)) {
    const childTag = child.tagName.toLowerCase();
    if (childTag === "public") {
      const rawText = String(child.textContent ?? "").trim().toLowerCase();
      if (rawText === "" || rawText === "1" || rawText === "true") explicitPublic = true;
      else if (rawText === "0" || rawText === "false") explicitPrivate = true;
    } else if (childTag === "holder") {
      const holderName = String(child.getAttribute("name") ?? "").trim();
      const holderOwner = String(child.getAttribute("owner") ?? "").trim().toLowerCase() === "true";
      if (holderOwner && holderName) {
        if (!owner) owner = holderName;
      } else if (!holderOwner && holderName === "") {
        explicitPublic = true;
      } else if (!holderOwner && holderName) {
        if (!sharedWith.includes(holderName)) sharedWith.push(holderName);
      }
    }
  }
  if (!explicitPublic && !explicitPrivate) {
    if (fields.public === true || fields.public === 1 || fields.public === "1") explicitPublic = true;
    else if (fields.public === false || fields.public === 0 || fields.public === "0") explicitPrivate = true;
  }
  if (explicitPrivate) return { owner, visibility: owner ? "owner" : "gm" };
  if (explicitPublic) return { owner, visibility: "all" };
  if (sharedWith.length > 0) return { owner, visibility: sharedWith };
  if (owner) return { owner, visibility: "owner" };
  return { owner: "", visibility: "gm" };
}

  if (dbPath) {
    const root = parseXmlHealed(xmlText(fs.readFileSync(dbPath)), xmlHealed);
    for (const section of elements(root)) {
      const tag = section.tagName.toLowerCase();
      if (tag === "motd") {
        const data = convertNode(section);
        motd = typeof data?.text === "string" ? data.text : typeof data === "string" ? data : "";
        continue;
      }
      if (tag === "calendar") {
        const cal = convertNode(section);
        if (cal?.current && typeof cal.current === "object") {
          const parsedHour = Number(cal.current.hour);
          const parsedMinute = Number(cal.current.minute);
          calendarInfo = {
            year: Number.isFinite(Number(cal.current.year)) ? Math.round(Number(cal.current.year)) : 1,
            month: Math.max(1, Number(cal.current.month) || 1),
            day: Math.max(1, Number(cal.current.day) || 1),
            hour: Number.isFinite(parsedHour) ? Math.min(23, Math.max(0, Math.round(parsedHour))) : 8,
            minute: Number.isFinite(parsedMinute) ? Math.min(59, Math.max(0, Math.round(parsedMinute))) : 0,
          };
        }
        continue;
      }
      const recordType = CAMPAIGN_SECTIONS[tag];
      if (!recordType) continue;
      let order = 0;
      for (const { node, category } of collectSectionNodes(section)) {
        const raw = convertNode(node);
        let fields = raw && typeof raw === "object" ? raw : { value: raw };
        if (recordType === "npc") fields = fgModule.siegeNpc(fields);
        else if (recordType === "item") fields = fgModule.priced(fields);
        else if (recordType === "character") fields = normalizeFgCharacter(fields, meta.ruleset);
        const recName = typeof fields.name === "string" && fields.name.trim() ? fields.name.trim() : node.tagName;
        const id = recordType === "character"
          ? `char-${node.tagName}-${crypto.randomBytes(3).toString("hex")}`
          : `fg-${recordType}-${node.tagName}-${crypto.randomBytes(3).toString("hex")}`;
        const access = resolveFgVisibility(node, fields);
        let data;
        if (recordType === "story") {
          const html = typeof fields.text === "string" ? fields.text : "";
          data = { chapter: category || "", order: order++, blocks: [{ kind: "text", text: html }], fgSource: fields };
        } else {
          data = {
            ...fields,
            ...(category ? { fgCategory: category } : {}),
            ...(recordType === "character" ? { fgImportId: node.tagName } : {}),
          };
        }
        records.push({
          id,
          type: recordType,
          name: recName,
          ...(access.owner ? { owner: access.owner } : {}),
          visibility: access.visibility,
          data,
        });
        if (recordType === "character") characterIds.push(id);
        counts[recordType] = (counts[recordType] ?? 0) + 1;
      }
    }
  }

  const { mediaHealed, missingMedia } = healMediaReferences(records, allMediaRel, meta.name);
  const activeModules = readModuleState(folder);

  return {
    meta,
    records,
    characterIds,
    counts,
    motd,
    calendarInfo,
    activeModules,
    files: { images: imagesFiles, tokens: tokenFiles, portraits: portraitFiles },
    diagnostics: {
      xmlHealed,
      mediaHealedCount: mediaHealed.length,
      missingMediaCount: missingMedia.length,
      missingMedia: missingMedia.slice(0, 25),
    },
  };
}

function inspectFgCampaign(folder) {
  const parsed = parseFgCampaign(folder);
  return {
    kind: "fg-campaign",
    ...parsed.meta,
    counts: parsed.counts,
    totalRecords: parsed.records.length,
    characters: parsed.characterIds.length,
    assets: {
      images: parsed.files.images.length,
      tokens: parsed.files.tokens.length,
      portraits: parsed.files.portraits.length,
    },
    activeModules: parsed.activeModules,
    diagnostics: parsed.diagnostics,
  };
}

function uniqueCampaignName(campaignFile, baseName) {
  const existing = new Set(campaigns.read(campaignFile).map((c) => c.name.toLowerCase()));
  const clean = String(baseName || "Imported FG Campaign").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim().slice(0, 72) || "Imported FG Campaign";
  if (!existing.has(clean.toLowerCase())) return clean;
  for (let n = 2; n < 100; n++) {
    const candidate = `${clean} (${n})`;
    if (!existing.has(candidate.toLowerCase())) return candidate;
  }
  return `${clean} ${Date.now()}`;
}

function importFgCampaign(folder, { campaignFile, name = "", books = null, ownMapsFolderFor = null, ownAssetsFolderFor = null, dryRun = false } = {}) {
  const parsed = parseFgCampaign(folder);
  if (dryRun) return { dryRun: true, ...inspectFgCampaign(folder) };
  if (!campaignFile) throw new Error("campaignFile is required to import a campaign.");

  const targetName = uniqueCampaignName(campaignFile, name || parsed.meta.name);
  const created = campaigns.create(campaignFile, { name: targetName, ruleset: parsed.meta.ruleset });

  const mapsDir = ownMapsFolderFor ? ownMapsFolderFor(created) : "";
  const assetsDir = ownAssetsFolderFor ? ownAssetsFolderFor(created) : "";

  // 1. Copy campaign images into Maps folder and tokens/portraits into Assets folder
  const copiedImages = [];
  const copiedTokens = new Map();
  const copiedPortraits = new Map();

  if (mapsDir && parsed.files.images.length) {
    fs.mkdirSync(mapsDir, { recursive: true });
    const usedNames = new Set();
    for (const img of parsed.files.images) {
      let destName = img.rel.replaceAll("/", "_");
      if (usedNames.has(destName.toLowerCase())) {
        const ext = path.extname(destName);
        const stem = ext ? destName.slice(0, -ext.length) : destName;
        const hash = crypto.createHash("sha256").update(img.rel).digest("hex").slice(0, 6);
        let candidate = `${stem}_${hash}${ext}`;
        let n = 2;
        while (usedNames.has(candidate.toLowerCase())) candidate = `${stem}_${hash}_${n++}${ext}`;
        destName = candidate;
      }
      usedNames.add(destName.toLowerCase());
      const dest = path.join(mapsDir, destName);
      fs.copyFileSync(img.full, dest);
      copiedImages.push({ rel: `images/${img.rel}`, file: destName });
    }
  }
  if (assetsDir) {
    for (const tok of parsed.files.tokens) {
      try {
        const added = campaignAssets.add(assetsDir, "tokens", path.basename(tok.full), fs.readFileSync(tok.full));
        copiedTokens.set(`tokens/${tok.rel}`.toLowerCase(), added.id);
      } catch {
        /* skip non-image or invalid file */
      }
    }
    for (const por of parsed.files.portraits) {
      try {
        const added = campaignAssets.add(assetsDir, "portraits", path.basename(por.full), fs.readFileSync(por.full));
        copiedPortraits.set(`portraits/${por.rel}`.toLowerCase(), added.id);
      } catch {
        /* skip non-image or invalid file */
      }
    }
  }

  // Rewrite token/portrait references on imported records to @campaign/... art ids where copied,
  // convert FG <image> records into native @own campaign map records, and seed LOS walls/grid into state.map.
  const imageByRel = new Map(copiedImages.map((x) => [x.rel.toLowerCase(), x]));
  const mapWalls = {};
  const mapSight = {};
  const mapSettings = {};

  const rewriteRefs = (obj) => {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      for (const item of obj) rewriteRefs(item);
      return;
    }
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (typeof val === "string") {
        const clean = val.split("@")[0].replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
        if (key === "token" && copiedTokens.has(clean)) obj[key] = copiedTokens.get(clean);
        else if (key === "portrait" && copiedPortraits.has(clean)) obj[key] = copiedPortraits.get(clean);
        else if (key === "bitmap" && imageByRel.has(clean)) obj[key] = imageByRel.get(clean).file;
      } else if (val && typeof val === "object") {
        rewriteRefs(val);
      }
    }
  };
  for (const rec of parsed.records) {
    rewriteRefs(rec.data);
    if (rec.type === "image") {
      const rawLayers = rec.data?.image?.layers?.layer;
      const layerList = Array.isArray(rawLayers) ? rawLayers : rawLayers ? [rawLayers] : [];
      const imageLayer =
        layerList.find((l) => l && l.type === "image" && typeof l.bitmap === "string" && l.bitmap) ??
        layerList.find((l) => l && typeof l.bitmap === "string" && l.bitmap);
      const file = typeof imageLayer?.bitmap === "string" ? imageLayer.bitmap : "";
      if (file && mapsDir && fs.existsSync(path.join(mapsDir, file))) {
        rec.data.own = true;
        rec.data.file = file;
        rec.data.category = "Maps";
        const sceneId = ownSceneIdOf(file);
        const dims = imageDimensions(path.join(mapsDir, file));
        const walls = extractFgMapWalls(rec.data, dims);
        if (walls.length > 0) {
          mapWalls[sceneId] = walls;
          mapSight[sceneId] = true;
        }
        const gs = parseInt(String(rec.data?.image?.gridsize ?? "").split(",")[0], 10);
        if (Number.isFinite(gs) && gs >= 16) {
          mapSettings[sceneId] = { grid: { size: gs, show: String(rec.data?.image?.grid ?? "on") !== "off" } };
        }
      }
    }
  }

  // 2. Wire imported PCs into the Party Sheet record
  const records = [...parsed.records];
  if (parsed.characterIds.length > 0) {
    records.push({
      id: "party",
      type: "party",
      name: "Party",
      visibility: "all",
      data: {
        members: parsed.characterIds,
        parcel: { coins: {}, items: {} },
        quests: {},
        encounters: {},
        awards: {},
        order: { marching: [...parsed.characterIds], watches: {} },
      },
    });
  }

  // 3. Match FG's active modules against installed Maelstrom .kpack books
  const activatedBooks = [];
  const unmatchedModules = [];
  const playerBooks = [];
  if (books && parsed.activeModules.length) {
    const installed = books.files().filter((b) => b.pack);
    const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    for (const mod of parsed.activeModules) {
      const want = norm(mod.name);
      const hit = installed.find((b) => norm(b.name) === want || norm(b.title) === want || norm(b.id) === want);
      if (hit) {
        activatedBooks.push(hit.id);
        if (mod.players) playerBooks.push(hit.id);
      } else {
        unmatchedModules.push(mod.name);
      }
    }
  } else {
    for (const mod of parsed.activeModules) unmatchedModules.push(mod.name);
  }

  // 4. Write atomic state.json + records.json
  // Keep copied map inventory separate from the player handout shelf (books.images).
  // Only explicitly shared public image records belong on the player handout shelf.
  const sharedHandouts = [];
  for (const rec of parsed.records) {
    if (rec.type === "image" && rec.data?.own && rec.data?.file && (rec.visibility === "all" || Array.isArray(rec.visibility))) {
      sharedHandouts.push({
        book: "@own",
        file: rec.data.file,
        name: rec.name || path.basename(rec.data.file, path.extname(rec.data.file)),
        ...(Array.isArray(rec.visibility) ? { to: rec.visibility } : {}),
      });
    }
  }
  const hasMapExtras = Object.keys(mapWalls).length > 0 || Object.keys(mapSettings).length > 0;
  let savedCal = null;
  if (parsed.calendarInfo) {
    const { calendarFor, calendarOf } = require("../../shared/calendars.mjs");
    const calDef = calendarOf(calendarFor(created.ruleset));
    const months = Array.isArray(calDef?.months) ? calDef.months : [];
    const targetMonth = Math.max(1, Math.min(months.length || 12, parsed.calendarInfo.month || 1));
    let dayIndex = 0;
    for (let m = 0; m < targetMonth - 1; m++) {
      dayIndex += Number(months[m]?.days) || 30;
    }
    dayIndex += Math.max(0, (parsed.calendarInfo.day || 1) - 1);
    savedCal = {
      id: calDef.id,
      year: parsed.calendarInfo.year,
      day: dayIndex,
      hour: parsed.calendarInfo.hour,
      minute: parsed.calendarInfo.minute,
    };
  }
  const state = {
    records,
    books: {
      active: activatedBooks,
      shared: playerBooks,
      images: sharedHandouts,
    },
    ...(hasMapExtras ? { map: { walls: mapWalls, sight: mapSight, settings: mapSettings } } : {}),
    ...(parsed.motd ? { options: { motd: { text: String(parsed.motd), links: [] } } } : {}),
    ...(savedCal ? { calendar: savedCal } : {}),
  };
  campaigns.writeState(campaignFile, created.id, state, { records: true });

  // 5. Create initial verified backup so Campaign Health Check starts clean & recoverable
  try {
    campaigns.backup(campaignFile, { id: created.id, reason: "import", label: `Imported from FG: ${parsed.meta.name}` });
  } catch {
    /* non-fatal if backup dir unavailable */
  }

  const warnings = [
    ...parsed.diagnostics.missingMedia.map((m) => `Missing media: ${m}`),
    ...unmatchedModules.map((m) => `Unmatched FG module: ${m}`),
  ];

  return {
    ok: true,
    kind: "fg-campaign",
    campaign: created,
    counts: parsed.counts,
    totalRecords: records.length,
    characters: parsed.characterIds.length,
    maps: copiedImages.length,
    copiedAssets: {
      images: copiedImages.length,
      tokens: copiedTokens.size,
      portraits: copiedPortraits.size,
    },
    activatedBooks,
    unmatchedModules,
    warnings,
    diagnostics: parsed.diagnostics,
  };
}

module.exports = { listFgCampaigns, inspectFgCampaign, importFgCampaign, readCampaignMeta };
