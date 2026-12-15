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

// Section map from FG campaign db.xml top-level tags -> MVTT record types
const CAMPAIGN_SECTIONS = {
  charsheet: "character",
  npc: "npc",
  encounter: "encounter",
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
          calendarInfo = {
            year: Number(cal.current.year) || 1,
            month: Number(cal.current.month) || 1,
            day: Number(cal.current.day) || 1,
            hour: Number(cal.current.hour) || 8,
            minute: Number(cal.current.minute) || 0,
          };
        }
        continue;
      }
      const recordType = CAMPAIGN_SECTIONS[tag];
      if (!recordType) continue;
      for (const { node, category } of collectSectionNodes(section)) {
        const raw = convertNode(node);
        const fields = raw && typeof raw === "object" ? raw : { value: raw };
        const recName = typeof fields.name === "string" && fields.name.trim() ? fields.name.trim() : node.tagName;
        const id = recordType === "character"
          ? `char-${node.tagName}-${crypto.randomBytes(3).toString("hex")}`
          : `fg-${recordType}-${node.tagName}-${crypto.randomBytes(3).toString("hex")}`;
        const isPublic = recordType === "character" || recordType === "note" || fields.public === true;
        const data = {
          ...fields,
          ...(category ? { fgCategory: category } : {}),
          ...(recordType === "character" ? { fgImportId: node.tagName } : {}),
        };
        records.push({
          id,
          type: recordType,
          name: recName,
          visibility: isPublic ? "all" : "gm",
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
    for (const img of parsed.files.images) {
      const destName = img.rel.replaceAll("/", "_");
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

  // Rewrite token/portrait references on imported records to @campaign/... art ids where copied
  const imageByRel = new Map(copiedImages.map((x) => [x.rel.toLowerCase(), x.file]));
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
        else if (key === "bitmap" && imageByRel.has(clean)) obj[key] = imageByRel.get(clean);
      } else if (val && typeof val === "object") {
        rewriteRefs(val);
      }
    }
  };
  for (const rec of parsed.records) rewriteRefs(rec.data);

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
  const state = {
    records,
    books: {
      active: activatedBooks,
      players: playerBooks,
      images: copiedImages.map((img) => ({ book: "@own", file: img.file, name: path.basename(img.file, path.extname(img.file)) })),
    },
    ...(parsed.motd ? { options: { motd: parsed.motd } } : {}),
    ...(parsed.calendarInfo ? { calendar: { date: parsed.calendarInfo } } : {}),
  };
  campaigns.writeState(campaignFile, created.id, state, { records: true });

  // 5. Create initial verified backup so Campaign Health Check starts clean & recoverable
  try {
    campaigns.backup(campaignFile, { id: created.id, reason: "import", label: `Imported from FG: ${parsed.meta.name}` });
  } catch {
    /* non-fatal if backup dir unavailable */
  }

  return {
    ok: true,
    kind: "fg-campaign",
    campaign: created,
    counts: parsed.counts,
    totalRecords: records.length,
    characters: parsed.characterIds.length,
    copiedAssets: {
      images: copiedImages.length,
      tokens: copiedTokens.size,
      portraits: copiedPortraits.size,
    },
    activatedBooks,
    unmatchedModules,
    diagnostics: parsed.diagnostics,
  };
}

module.exports = { listFgCampaigns, inspectFgCampaign, importFgCampaign, readCampaignMeta };
