#!/usr/bin/env node
// Reusable adventure .kpack enricher: extracts prose treasure from story entries
// into structured treasureparcels, unique item records, rollable loot tables,
// and clickable story/book links — creating a canonical source-of-truth .kpack
// that works across Maelstrom Web, Maelstrom Core, and ruleset translations.
//
// Usage:
//   node scripts/enrich-kpack-parcels.mjs <path-to.kpack> [--dry-run] [--no-items] [--no-links]

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { extractParcelsFromStories } from "../shared/books/extractParcels.mjs";

const require = createRequire(import.meta.url);
const { unzipSync, zipSync, strFromU8, strToU8 } = require("fflate");

function slugOf(text, used) {
  const base = String(text ?? "parcel")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "parcel";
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

export function enrichKpackFile(kpackPath, { dryRun = false, addItems = true, addLinks = true } = {}) {
  const abs = path.resolve(kpackPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const raw = new Uint8Array(fs.readFileSync(abs));
  const files = unzipSync(raw);
  if (!files["records.json"]) throw new Error("Not a valid .kpack (missing records.json).");

  const manifest = files["kraken-pack.json"] ? JSON.parse(strFromU8(files["kraken-pack.json"])) : {};
  const records = JSON.parse(strFromU8(files["records.json"]));
  if (!Array.isArray(records)) throw new Error("Expected records.json to be an array.");

  const bookTitle = manifest.title || manifest.name || path.basename(abs, ".kpack");
  // Derive the @ModuleName suffix already used by existing fgPath records so internal links resolve identically.
  const existingAt = records
    .map((r) => String(r.data?.fgPath ?? ""))
    .find((p) => p.includes("@"))
    ?.split("@")
    .slice(1)
    .join("@");
  const bookRef = existingAt || manifest.name || bookTitle;

  const existingParcelNames = new Set(
    records
      .filter((r) => r.type === "treasureparcels" || r.type === "treasureparcel")
      .map((r) => String(r.name ?? "").toLowerCase()),
  );
  const existingItemKeys = new Set(
    records
      .filter((r) => r.type === "item")
      .map((r) => String(r.name ?? "").toLowerCase()),
  );
  const existingTableNames = new Set(
    records
      .filter((r) => r.type === "tables" || r.type === "table")
      .map((r) => String(r.name ?? "").toLowerCase()),
  );

  const stories = records
    .filter((r) => r.type === "encounter")
    .map((r) => ({
      id: r.id,
      name: r.name,
      category: String(r.data?.fgCategory ?? ""),
      text: String(r.data?.text ?? ""),
      fgPath: String(r.data?.fgPath ?? ""),
    }));

  const proposals = extractParcelsFromStories(stories);
  const usedParcelSlugs = new Set();
  const usedItemSlugs = new Set();
  const usedTableSlugs = new Set();

  const addedParcels = [];
  const addedItems = [];
  const addedTables = [];
  const linksByStoryPath = new Map();

  for (const prop of proposals) {
    if (existingParcelNames.has(prop.name.toLowerCase())) continue;
    existingParcelNames.add(prop.name.toLowerCase());

    const pSlug = slugOf(prop.name, usedParcelSlugs);
    const pFgPath = `treasureparcels.${pSlug}@${bookRef}`;
    const parcelRecord = {
      id: `parcel_${pSlug}`,
      type: "treasureparcels",
      name: prop.name,
      visibility: "gm",
      source: bookTitle,
      data: {
        fgPath: pFgPath,
        ...(prop.category ? { fgCategory: prop.category } : {}),
        ...(prop.description ? { description: prop.description } : {}),
        coinlist: prop.coinlist,
        itemlist: prop.itemlist,
      },
    };
    addedParcels.push(parcelRecord);

    const storyLinks = linksByStoryPath.get(prop.storyPath) ?? [];
    storyLinks.push(
      `<link class="treasureparcel" recordname="${escapeXml(pFgPath)}"><b>Parcel: </b>${escapeXml(prop.name)}</link>`,
    );

    if (addItems) {
      for (const item of Object.values(prop.itemlist)) {
        const key = String(item.name ?? "").toLowerCase();
        if (!key || existingItemKeys.has(key)) continue;
        // Promote magic items and distinctive named treasures/valuables into the adventure's Items list
        existingItemKeys.add(key);
        const iSlug = slugOf(item.name, usedItemSlugs);
        const iFgPath = `item.${iSlug}@${bookRef}`;
        addedItems.push({
          id: `item_${iSlug}`,
          type: "item",
          name: item.name,
          visibility: "gm",
          source: bookTitle,
          data: {
            fgPath: iFgPath,
            fgCategory: item.type === "Magic Item" ? "Magic Items" : "Treasure",
            type: item.type || "Treasure",
            ...(item.subtype ? { subtype: item.subtype } : {}),
            ...(item.cost ? { cost: item.cost } : {}),
            isidentified: item.isidentified === 0 ? 0 : 1,
            ...(item.nonid_name ? { nonid_name: item.nonid_name } : {}),
            text: `<p>${escapeXml(item.description || `Found in ${prop.name}.`)}</p>`,
          },
        });
      }
    }

    for (const tbl of prop.tables ?? []) {
      if (existingTableNames.has(tbl.name.toLowerCase())) continue;
      existingTableNames.add(tbl.name.toLowerCase());
      const tSlug = slugOf(tbl.name, usedTableSlugs);
      const tFgPath = `tables.${tSlug}@${bookRef}`;
      const tablerows = {};
      tbl.rows.forEach((row, idx) => {
        tablerows[`id-${String(idx + 1).padStart(5, "0")}`] = {
          fromrange: row.fromrange,
          torange: row.torange,
          results: { "id-00001": { result: row.result } },
        };
      });
      addedTables.push({
        id: `table_${tSlug}`,
        type: "tables",
        name: tbl.name,
        visibility: "gm",
        source: bookTitle,
        data: {
          fgPath: tFgPath,
          ...(prop.category ? { fgCategory: prop.category } : {}),
          dice: tbl.dice,
          tablerows,
        },
      });
      storyLinks.push(
        `<link class="table" recordname="${escapeXml(tFgPath)}"><b>Table: </b>${escapeXml(tbl.name)}</link>`,
      );
    }

    if (prop.storyPath) linksByStoryPath.set(prop.storyPath, storyLinks);
  }

  let linkedStories = 0;
  let linkedPages = 0;
  if (addLinks && linksByStoryPath.size > 0) {
    // Map story name -> links so matching refpages also get clickable parcel links
    const linksByName = new Map();
    for (const rec of records) {
      if (rec.type === "encounter" && rec.data?.fgPath && linksByStoryPath.has(rec.data.fgPath)) {
        const links = linksByStoryPath.get(rec.data.fgPath);
        linksByName.set(String(rec.name ?? "").toLowerCase(), links);
        const existing = String(rec.data.text ?? "");
        if (!existing.includes('class="treasureparcel"')) {
          rec.data.text = `${existing}\n<linklist>\n\t${links.join("\n\t")}\n</linklist>`;
          linkedStories++;
        }
      }
    }
    for (const rec of records) {
      if (rec.type !== "refpage") continue;
      const links = linksByName.get(String(rec.name ?? "").toLowerCase());
      if (!links) continue;
      const blocks = rec.data?.blocks;
      if (blocks && typeof blocks === "object") {
        const keys = Object.keys(blocks);
        const already = keys.some((k) => String(blocks[k]?.text ?? "").includes('class="treasureparcel"'));
        if (!already) {
          const nextIdx = keys.length + 1;
          const nextKey = `id-${String(nextIdx).padStart(5, "0")}`;
          blocks[nextKey] = {
            blocktype: "text",
            text: `<linklist>\n\t${links.join("\n\t")}\n</linklist>`,
          };
          linkedPages++;
        }
      }
    }
  }

  const nextRecords = [...records, ...addedParcels, ...addedItems, ...addedTables];
  const counts = {};
  for (const r of nextRecords) counts[r.type] = (counts[r.type] || 0) + 1;

  const summary = {
    file: abs,
    title: bookTitle,
    dryRun,
    scannedStories: stories.length,
    addedParcels: addedParcels.length,
    addedItems: addedItems.length,
    addedTables: addedTables.length,
    linkedStories,
    linkedPages,
    counts,
  };

  if (!dryRun && (addedParcels.length > 0 || addedItems.length > 0 || addedTables.length > 0)) {
    const backupDir = path.join(path.dirname(abs), ".parcel-backup");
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

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("enrich-kpack-parcels.mjs")) {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith("--"));
  if (!target) {
    console.error("Usage: node scripts/enrich-kpack-parcels.mjs <path-to.kpack> [--dry-run] [--no-items] [--no-links]");
    process.exit(1);
  }
  const result = enrichKpackFile(target, {
    dryRun: args.includes("--dry-run"),
    addItems: !args.includes("--no-items"),
    addLinks: !args.includes("--no-links"),
  });
  console.log(JSON.stringify(result, null, 2));
}
