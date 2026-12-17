"use strict";
// Roll20 / VTTES (R20Exporter) JSON importer -> Maelstrom VTT records & campaign.
// Supports VTTES campaign/character exports (schema_version >= 1 with characters,
// handouts, tables, pages/dynamic lighting walls, decks). Pure JS, read-only.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const campaigns = require("../campaigns.cjs");

const num = (v, d = 0) => (v === "" || v === null || v === undefined ? d : Number.isFinite(Number(v)) ? Number(v) : d);
const attrMap = (char) => {
  const out = {};
  for (const a of char?.attribs ?? []) {
    if (a?.name) out[String(a.name).toLowerCase()] = a;
  }
  return out;
};

function isRoll20Export(raw) {
  if (!raw || typeof raw !== "object") return false;
  if (raw.schema_version && (Array.isArray(raw.characters) || Array.isArray(raw.handouts) || Array.isArray(raw.pages) || Array.isArray(raw.tables))) return true;
  if (raw.schema_version && raw.character && typeof raw.character === "object") return true;
  return false;
}

function convertRoll20Character(char) {
  const attrs = attrMap(char);
  const val = (k, fallback = "") => (attrs[k]?.current !== undefined && attrs[k].current !== "" ? attrs[k].current : fallback);
  const isNpc = String(val("npc", "0")) === "1";
  const AB = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
  const abilities = Object.fromEntries(AB.map((k) => [k, { score: num(val(k, val(`${k}_base`, 10)), 10) }]));
  const hpMax = Math.max(1, num(attrs.hp?.max ?? val("npc_hpformula") ?? attrs.hp?.current, 10));
  const hpCur = num(attrs.hp?.current, hpMax);
  const ac = num(val("ac", val("npc_ac", 10)), 10);

  if (isNpc) {
    return {
      type: "npc",
      name: String(char.name || "NPC"),
      data: {
        name: String(char.name || "NPC"),
        abilities: Object.fromEntries(AB.map((k) => [k, { score: abilities[k].score, bonus: Math.floor((abilities[k].score - 10) / 2) }])),
        ac,
        hp: hpMax,
        speed: String(val("npc_speed", "30 ft.")),
        cr: String(val("npc_challenge", "")),
        type: String(val("npc_type", "")),
        text: String(char.bio || char.gmnotes || ""),
        sourceFormat: "roll20-vttes",
      },
    };
  }
  const hpWounds = Math.max(0, hpMax - hpCur);
  const hpTemp = Math.max(0, num(val("hp_temp", 0), 0));
  return {
    type: "character",
    name: String(char.name || "Character"),
    data: {
      ruleset: "dnd5e",
      name: String(char.name || "Character"),
      racename: String(val("race", "")),
      background: String(val("background", "")),
      alignment: String(val("alignment", "")),
      abilities,
      hp: { total: hpMax, wounds: hpWounds, ...(hpTemp ? { temporary: hpTemp } : {}) },
      ac: { total: ac },
      speed: { base: num(val("speed", 30), 30) },
      notes: String(char.bio || ""),
      sourceFormat: "roll20-vttes",
    },
  };
}

function convertRoll20PageToMap(page) {
  const gridPx = Math.round(num(page.snapping_increment, 1) * 70) || 70;
  const width = Math.round(num(page.width, 25) * 70);
  const height = Math.round(num(page.height, 25) * 70);
  // Extract Roll20 dynamic lighting paths (layer === "walls") into wall segments
  const walls = [];
  for (const p of page.paths ?? []) {
    if (p?.layer !== "walls") continue;
    let pts = [];
    try {
      pts = typeof p.path === "string" ? JSON.parse(p.path) : Array.isArray(p.path) ? p.path : [];
    } catch {
      continue;
    }
    const left = num(p.left, 0) - num(p.width, 0) / 2;
    const top = num(p.top, 0) - num(p.height, 0) / 2;
    const sx = num(p.scaleX, 1);
    const sy = num(p.scaleY, 1);
    let prev = null;
    let first = null;
    for (const seg of pts) {
      if (!Array.isArray(seg) || seg.length < 1) continue;
      const cmd = String(seg[0] ?? "").toUpperCase();
      if (cmd === "Z") {
        if (prev && first && (prev.x !== first.x || prev.y !== first.y)) {
          walls.push({ c: [prev.x, prev.y, first.x, first.y], move: 20, sight: 20, light: 20, door: 0 });
        }
        prev = first;
        continue;
      }
      // SVG path endpoints: M/L use [1,2], Q (quadratic) uses [3,4], C (cubic) uses [5,6].
      const xi = cmd === "C" && seg.length >= 7 ? 5 : cmd === "Q" && seg.length >= 5 ? 3 : 1;
      const yi = xi + 1;
      if (seg.length <= yi) continue;
      const x = Math.round(left + num(seg[xi], 0) * sx);
      const y = Math.round(top + num(seg[yi], 0) * sy);
      if (cmd === "M") {
        first = { x, y };
        prev = { x, y };
        continue;
      }
      if (prev && (cmd === "L" || cmd === "Q" || cmd === "C")) {
        if (prev.x !== x || prev.y !== y) {
          walls.push({ c: [prev.x, prev.y, x, y], move: 20, sight: 20, light: 20, door: 0 });
        }
      }
      if (!first) first = { x, y };
      prev = { x, y };
    }
  }
  return {
    type: "image",
    name: String(page.name || "Roll20 Map"),
    data: {
      name: String(page.name || "Roll20 Map"),
      fgCategory: "Maps",
      width,
      height,
      gridSize: gridPx,
      walls,
      sourceFormat: "roll20-vttes",
    },
  };
}

function importRoll20File(filePath, { campaignFile = "", name = "", ruleset = "D&D 5E", dryRun = false } = {}) {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!isRoll20Export(raw)) throw new Error("That file is not a Roll20 / VTTES JSON export.");

  const chars = Array.isArray(raw.characters) ? raw.characters : raw.character ? [raw.character] : [];
  const handouts = Array.isArray(raw.handouts) ? raw.handouts : [];
  const tables = Array.isArray(raw.tables) ? raw.tables : [];
  const pages = Array.isArray(raw.pages) ? raw.pages : [];

  const records = [];
  const characterIds = [];
  const counts = {};

  for (const ch of chars) {
    const converted = convertRoll20Character(ch);
    const id = `${converted.type === "character" ? "char" : "r20-npc"}-${crypto.randomBytes(4).toString("hex")}`;
    const controlledAll = typeof ch?.controlledby === "string" && ch.controlledby.split(",").map((s) => s.trim().toLowerCase()).includes("all");
    records.push({ id, type: converted.type, name: converted.name, visibility: converted.type === "character" && controlledAll ? "all" : "gm", data: converted.data });
    if (converted.type === "character") characterIds.push(id);
    counts[converted.type] = (counts[converted.type] ?? 0) + 1;
  }

  handouts.forEach((h, idx) => {
    const id = `r20-story-${crypto.randomBytes(4).toString("hex")}`;
    const body = [h.notes, h.gmnotes ? `<frame>${h.gmnotes}</frame>` : ""].filter(Boolean).join("\n");
    records.push({ id, type: "story", name: String(h.name || "Handout"), visibility: "gm", data: { chapter: "Roll20 Handouts", order: idx, blocks: [{ kind: "text", text: body }] } });
    counts.story = (counts.story ?? 0) + 1;
  });

  for (const t of tables) {
    const id = `r20-table-${crypto.randomBytes(4).toString("hex")}`;
    const items = Array.isArray(t.items) ? t.items : Object.values(t.items ?? {});
    const tablerows = {};
    let cursor = 1;
    items.forEach((it, idx) => {
      const weight = Math.max(1, num(it.weight, 1));
      tablerows[`id-${String(idx + 1).padStart(5, "0")}`] = {
        fromrange: cursor,
        torange: cursor + weight - 1,
        results: { "id-00001": { result: String(it.name ?? ""), resultlink: { class: "", recordname: "" } } },
      };
      cursor += weight;
    });
    const maxRoll = Math.max(1, cursor - 1);
    records.push({
      id,
      type: "tables",
      name: String(t.name || "Table"),
      visibility: "gm",
      data: { name: String(t.name || "Table"), dice: `1d${maxRoll}`, mod: 0, output: "chat", resultscols: 1, labelcol1: "Result", tablerows },
    });
    counts.tables = (counts.tables ?? 0) + 1;
  }

  for (const p of pages) {
    const mapRec = convertRoll20PageToMap(p);
    const id = `r20-map-${crypto.randomBytes(4).toString("hex")}`;
    records.push({ id, type: "image", name: mapRec.name, visibility: "gm", data: mapRec.data });
    counts.image = (counts.image ?? 0) + 1;
  }

  if (dryRun || !campaignFile) {
    return {
      ok: true,
      dryRun: Boolean(dryRun),
      kind: "roll20-export",
      counts,
      totalRecords: records.length,
      characters: characterIds.length,
      records: !campaignFile ? records : undefined,
    };
  }

  const baseName = String(name || raw.name || path.basename(filePath, ".json")).trim() || "Roll20 Campaign";
  const created = campaigns.create(campaignFile, { name: baseName, ruleset });
  if (characterIds.length > 0) {
    records.push({
      id: "party",
      type: "party",
      name: "Party",
      visibility: "all",
      data: { members: characterIds, parcel: { coins: {}, items: {} }, quests: {}, encounters: {}, awards: {}, order: { marching: [...characterIds], watches: {} } },
    });
  }
  campaigns.writeState(campaignFile, created.id, { records, books: { active: [], shared: [], images: [] } }, { records: true });
  try {
    campaigns.backup(campaignFile, { id: created.id, reason: "import", label: `Imported from Roll20: ${baseName}` });
  } catch {
    /* non-fatal */
  }
  return { ok: true, kind: "roll20-export", campaign: created, counts, totalRecords: records.length, characters: characterIds.length };
}

module.exports = { isRoll20Export, convertRoll20Character, convertRoll20PageToMap, importRoll20File };
