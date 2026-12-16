#!/usr/bin/env node
// Reusable adventure .kpack enricher: converts inline dice-headed HTML tables
// in story entries & book pages into structured rollable `tables` records,
// creates linked random `battle` encounters when rows reference NPCs, and adds
// clickable inline `Table: ...` links alongside each table.
//
// Usage:
//   node scripts/enrich-kpack-tables.mjs <path-to.kpack> [--dry-run]

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { unzipSync, zipSync, strFromU8, strToU8 } = require("fflate");

const DICE_HEAD = /^(?:1?d\d+|2d\d+|d%|%|roll|die)$/i;
const RANGE_CELL = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/;

function slugOf(text, used) {
  const base =
    String(text ?? "table")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "table";
  let slug = base;
  let n = 2;
  while (used.has(slug)) slug = `${base}_${n++}`;
  used.add(slug);
  return slug;
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripTags(html) {
  return String(html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseCountExpr(text) {
  const s = String(text ?? "").trim();
  const dice = /^(\d*d\d+(?:\s*[+-]\s*\d+)?)\b/i.exec(s);
  if (dice) return dice[1].replace(/\s+/g, "").toLowerCase();
  const range = /^(\d+)\s*[-–—]\s*(\d+)\b/.exec(s);
  if (range) {
    const lo = Number(range[1]);
    const hi = Number(range[2]);
    if (hi > lo) return `1d${hi - lo + 1}${lo > 1 ? `+${lo - 1}` : ""}`;
    return String(lo);
  }
  const num = /^(\d+)\b/.exec(s);
  return num ? num[1] : "1";
}

function singularize(word) {
  const w = word.toLowerCase().trim();
  if (w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.endsWith("ves")) return w.slice(0, -3) + "f";
  if (w.endsWith("es") && /(?:sh|ch|x|z|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

function extractInlineLink(cellHtml) {
  const m = /<link\s+[^>]*class="([^"]*)"[^>]*recordname="([^"]*)"[^>]*>([\s\S]*?)<\/link>/i.exec(cellHtml);
  if (!m) return null;
  return {
    class: m[1].trim(),
    recordname: m[2].replace(/&amp;/g, "&").trim(),
    label: stripTags(m[3]),
  };
}

function extractPageNpcLinks(storyHtml) {
  const out = [];
  for (const m of storyHtml.matchAll(/<link\s+[^>]*class="npc"[^>]*recordname="([^"]*)"[^>]*>([\s\S]*?)<\/link>/gi)) {
    const recordname = m[1].replace(/&amp;/g, "&").trim();
    const label = stripTags(m[2]).replace(/^NPC:\s*/i, "").trim();
    if (recordname && label) out.push({ recordname, label });
  }
  return out;
}

function matchNpcForRow(cellText, cellLink, pageNpcs, packNpcsByNorm, bookRef) {
  // 1. If the row has an inline NPC link, prefer matching local pack NPC if same creature, else keep inline link.
  if (cellLink && cellLink.class.toLowerCase() === "npc") {
    const normLabel = singularize(cellLink.label);
    const localMatch =
      pageNpcs.find((n) => n.recordname.endsWith(`@${bookRef}`) && (n.label.toLowerCase().includes(normLabel) || normLabel.includes(n.label.toLowerCase().split(",")[0]))) ??
      packNpcsByNorm.get(normLabel);
    if (localMatch) return { name: localMatch.name || localMatch.label, recordname: localMatch.recordname, token: localMatch.token || "" };
    return { name: cellLink.label, recordname: cellLink.recordname, token: "" };
  }
  // 2. Match against NPCs explicitly linked on this same story page (e.g. "Ogre", "Dire Rat" on Moathouse Dungeon).
  const lower = cellText.toLowerCase();
  // Skip pure atmospheric/non-combat noise entries.
  if (/^(?:thumping|moaning|distant rattling|nothing|no encounter|empty|quiet|wind|echo)/i.test(lower)) return null;
  for (const npc of pageNpcs) {
    const base = npc.label.toLowerCase().split(",")[0].trim();
    const words = base.split(/\s+/).filter((w) => w.length >= 3);
    if (lower.includes(base) || (words.length >= 2 && words.every((w) => lower.includes(w) || lower.includes(w + "s")))) {
      const packHit = packNpcsByNorm.get(singularize(base));
      return { name: npc.label, recordname: npc.recordname, token: packHit?.token || "" };
    }
    // Special alias: "giant (dire) rats" -> "Dire Rat"
    if (base === "dire rat" && /dire\)\s*rats?|giant\s*\(dire\)\s*rats?/i.test(lower)) {
      const packHit = packNpcsByNorm.get("dire rat");
      return { name: npc.label, recordname: npc.recordname, token: packHit?.token || "" };
    }
  }
  return null;
}

function extractDiceTablesFromHtml(html) {
  const found = [];
  for (const m of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const tableHtml = m[0];
    const trs = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    if (trs.length < 3) continue;
    const headerCells = [...trs[0][1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripTags(c[1]));
    if (headerCells.length < 2) continue;
    const firstHead = headerCells[0].replace(/\s+/g, "");
    if (!DICE_HEAD.test(firstHead)) continue;
    const dice = /^%$|^d%$/i.test(firstHead) ? "d100" : /^\d*d\d+$/i.test(firstHead) ? firstHead.toLowerCase() : "";
    const labels = headerCells.slice(1).map((h, i) => h || `Column ${i + 1}`);
    const rows = [];
    for (let i = 1; i < trs.length; i += 1) {
      const cellMatches = [...trs[i][1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)];
      if (cellMatches.length < 2) continue;
      const rangeStr = stripTags(cellMatches[0][1]);
      const rm = RANGE_CELL.exec(rangeStr);
      if (!rm) continue;
      const from = Number(rm[1]);
      let to = rm[2] ? Number(rm[2]) : from;
      if (to === 0 && from > 0 && /^d100$/i.test(dice)) to = 100;
      if (to < from) to = from;
      const cells = labels.map((_, idx) => {
        const rawCell = cellMatches[idx + 1]?.[1] ?? "";
        return {
          text: stripTags(rawCell),
          link: extractInlineLink(rawCell),
        };
      });
      rows.push({ from, to, cells });
    }
    if (rows.length >= 2) {
      found.push({ dice, labels, rows });
    }
  }
  return found;
}

export function enrichKpackTables(kpackPath, { dryRun = false } = {}) {
  const abs = path.resolve(kpackPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const files = unzipSync(new Uint8Array(fs.readFileSync(abs)));
  if (!files["records.json"]) throw new Error("Not a valid .kpack (missing records.json).");

  const manifest = files["kraken-pack.json"] ? JSON.parse(strFromU8(files["kraken-pack.json"])) : {};
  const records = JSON.parse(strFromU8(files["records.json"]));
  const bookTitle = manifest.title || manifest.name || path.basename(abs, ".kpack");
  const existingAt = records
    .map((r) => String(r.data?.fgPath ?? ""))
    .find((p) => p.includes("@"))
    ?.split("@")
    .slice(1)
    .join("@");
  const bookRef = existingAt || manifest.name || bookTitle;

  const existingTableNames = new Set(
    records.filter((r) => r.type === "tables" || r.type === "table").map((r) => String(r.name ?? "").toLowerCase()),
  );
  const existingBattleNames = new Set(
    records.filter((r) => r.type === "battle" || r.type === "battlerandom").map((r) => String(r.name ?? "").toLowerCase()),
  );

  // Index local NPCs for clean local linking.
  const packNpcsByNorm = new Map();
  for (const r of records) {
    if (r.type !== "npc") continue;
    const fgPath = String(r.data?.fgPath ?? "");
    if (!fgPath) continue;
    const entry = { name: r.name, recordname: fgPath, token: String(r.data?.token ?? "") };
    const normFull = singularize(r.name);
    const normBase = singularize(r.name.split(",")[0]);
    if (!packNpcsByNorm.has(normFull)) packNpcsByNorm.set(normFull, entry);
    if (!packNpcsByNorm.has(normBase)) packNpcsByNorm.set(normBase, entry);
  }

  const usedTableSlugs = new Set();
  const usedBattleSlugs = new Set();
  const addedTables = [];
  const addedBattles = [];
  const linksByStoryPath = new Map();
  const linksByStoryName = new Map();

  for (const rec of records) {
    if (rec.type !== "encounter") continue;
    const html = String(rec.data?.text ?? "");
    if (!/<table\b/i.test(html)) continue;
    const tables = extractDiceTablesFromHtml(html);
    if (!tables.length) continue;

    const pageNpcs = extractPageNpcLinks(html);
    const storyPath = String(rec.data?.fgPath ?? "");
    const category = String(rec.data?.fgCategory ?? "");

    tables.forEach((tbl, tIdx) => {
      const col0 = tbl.labels[0] || "";
      const tableName =
        tables.length > 1 && col0 && !rec.name.toLowerCase().includes(col0.toLowerCase())
          ? `${rec.name} — ${col0}`
          : tables.length > 1
            ? `${rec.name} (${tIdx + 1})`
            : rec.name;

      if (existingTableNames.has(tableName.toLowerCase())) return;
      existingTableNames.add(tableName.toLowerCase());

      const isEncounterTable =
        /encounter|terrain|swamp|river|summon/i.test(`${tableName} ${col0}`) ||
        tbl.rows.some((row) => row.cells.some((c) => c.link?.class?.toLowerCase() === "npc"));

      const tablerows = {};
      let linkedEncountersInTable = 0;

      tbl.rows.forEach((row, rIdx) => {
        const results = {};
        row.cells.forEach((cell, cIdx) => {
          let resultlink = cell.link ? { class: cell.link.class, recordname: cell.link.recordname } : undefined;
          if (isEncounterTable && cIdx === 0) {
            const matchedNpc = matchNpcForRow(cell.text, cell.link, pageNpcs, packNpcsByNorm, bookRef);
            if (matchedNpc) {
              const countExpr = parseCountExpr(cell.text);
              const encName = `${tableName}: ${matchedNpc.name}`;
              const bSlug = slugOf(`rt_${encName}_${row.from}`, usedBattleSlugs);
              const bFgPath = `battle.${bSlug}@${bookRef}`;
              if (!existingBattleNames.has(encName.toLowerCase())) {
                existingBattleNames.add(encName.toLowerCase());
                addedBattles.push({
                  id: `battle_${bSlug}`,
                  type: "battle",
                  name: encName,
                  visibility: "gm",
                  source: bookTitle,
                  data: {
                    fgPath: bFgPath,
                    ...(category ? { fgCategory: `${category} — Random Encounters` } : { fgCategory: "Random Encounters" }),
                    npclist: {
                      "id-00001": {
                        name: matchedNpc.name,
                        count: countExpr,
                        ...( /d/i.test(countExpr) ? { expr: countExpr } : {} ),
                        faction: "foe",
                        link: { class: "npc", recordname: matchedNpc.recordname },
                        ...(matchedNpc.token ? { token: matchedNpc.token } : {}),
                      },
                    },
                  },
                });
                resultlink = { class: "battle", recordname: bFgPath };
                linkedEncountersInTable += 1;
              }
            }
          }
          results[`id-${String(cIdx + 1).padStart(5, "0")}`] = {
            result: cell.text,
            ...(resultlink ? { resultlink } : {}),
          };
        });
        tablerows[`id-${String(rIdx + 1).padStart(5, "0")}`] = {
          fromrange: row.from,
          torange: row.to,
          results,
        };
      });

      const tSlug = slugOf(`rt_${tableName}`, usedTableSlugs);
      const tFgPath = `tables.${tSlug}@${bookRef}`;
      const labelFields = {};
      tbl.labels.forEach((lbl, idx) => {
        labelFields[`labelcol${idx + 1}`] = lbl;
      });

      addedTables.push({
        id: `table_${tSlug}`,
        type: "tables",
        name: tableName,
        visibility: "gm",
        source: bookTitle,
        data: {
          fgPath: tFgPath,
          ...(category ? { fgCategory: category } : {}),
          dice: tbl.dice,
          mod: 0,
          resultscols: tbl.labels.length,
          ...labelFields,
          ...(isEncounterTable && linkedEncountersInTable > 0 ? { output: "encounter" } : {}),
          tablerows,
        },
      });

      const linkXml = `<link class="tables" recordname="${escapeXml(tFgPath)}"><b>Table: </b>${escapeXml(tableName)}${tbl.dice ? ` (${escapeXml(tbl.dice)})` : ""}</link>`;
      if (storyPath) {
        const list = linksByStoryPath.get(storyPath) ?? [];
        list.push(linkXml);
        linksByStoryPath.set(storyPath, list);
      }
      const byName = linksByStoryName.get(rec.name.toLowerCase()) ?? [];
      byName.push(linkXml);
      linksByStoryName.set(rec.name.toLowerCase(), byName);
    });
  }

  let linkedStories = 0;
  let linkedPages = 0;
  for (const rec of records) {
    if (rec.type === "encounter") {
      const links = linksByStoryPath.get(String(rec.data?.fgPath ?? ""));
      if (!links?.length) continue;
      const txt = String(rec.data?.text ?? "");
      const fresh = links.filter((l) => !txt.includes(l));
      if (!fresh.length) continue;
      // Insert clickable Table link(s) cleanly right before the first <table> so the readable table stays intact.
      const linkBlock = `<linklist>\n\t${fresh.join("\n\t")}\n</linklist>\n`;
      const idx = txt.search(/<table\b/i);
      rec.data.text = idx >= 0 ? `${txt.slice(0, idx)}${linkBlock}${txt.slice(idx)}` : `${txt}\n${linkBlock}`;
      linkedStories += 1;
    } else if (rec.type === "refpage") {
      const links = linksByStoryName.get(String(rec.name ?? "").toLowerCase());
      if (!links?.length) continue;
      const blocks = rec.data?.blocks;
      if (!blocks || typeof blocks !== "object") continue;
      const allText = Object.values(blocks).map((b) => String(b?.text ?? "")).join("\n");
      const fresh = links.filter((l) => !allText.includes(l));
      if (!fresh.length) continue;
      const linkBlock = `<linklist>\n\t${fresh.join("\n\t")}\n</linklist>\n`;
      // Prefer placing right before the first <table> in the matching text block so it shows right above the table.
      let placed = false;
      for (const blk of Object.values(blocks)) {
        if (typeof blk?.text === "string" && /<table\b/i.test(blk.text)) {
          const i = blk.text.search(/<table\b/i);
          blk.text = `${blk.text.slice(0, i)}${linkBlock}${blk.text.slice(i)}`;
          placed = true;
          break;
        }
      }
      if (!placed) {
        const nextIdx = Object.keys(blocks).length + 1;
        blocks[`id-${String(nextIdx).padStart(5, "0")}`] = { blocktype: "text", text: linkBlock };
      }
      linkedPages += 1;
    }
  }

  const nextRecords = [...records, ...addedTables, ...addedBattles];
  const counts = {};
  for (const r of nextRecords) counts[r.type] = (counts[r.type] || 0) + 1;

  const summary = {
    file: abs,
    title: bookTitle,
    dryRun,
    addedTables: addedTables.length,
    addedBattles: addedBattles.length,
    linkedStories,
    linkedPages,
    tables: addedTables.map((t) => ({ name: t.name, dice: t.data.dice, output: t.data.output || "chat", rows: Object.keys(t.data.tablerows).length })),
    counts,
  };

  if (!dryRun && (addedTables.length > 0 || addedBattles.length > 0)) {
    const backupDir = path.join(path.dirname(abs), ".table-backup");
    fs.mkdirSync(backupDir, { recursive: true });
    const backupPath = path.join(backupDir, `${path.basename(abs, ".kpack")}.${Date.now()}.kpack`);
    fs.copyFileSync(abs, backupPath);
    summary.backupPath = backupPath;

    if (files["kraken-pack.json"]) {
      manifest.counts = counts;
      manifest.enrichedAt = new Date().toISOString();
      files["kraken-pack.json"] = strToU8(JSON.stringify(manifest, null, 2));
    }
    files["records.json"] = strToU8(JSON.stringify(nextRecords));

    const outBytes = zipSync(files, { level: 6 });
    const tmp = `${abs}.writing`;
    fs.writeFileSync(tmp, outBytes);
    fs.renameSync(tmp, abs);
  }

  return summary;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("enrich-kpack-tables.mjs")) {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith("--"));
  if (!target) {
    console.error("Usage: node scripts/enrich-kpack-tables.mjs <path-to.kpack> [--dry-run]");
    process.exit(1);
  }
  const result = enrichKpackTables(target, { dryRun: args.includes("--dry-run") });
  console.log(JSON.stringify(result, null, 2));
}
