#!/usr/bin/env node
// Build 4 standalone, OGL v1.0a-compliant bundled D&D 3.5E SRD books in games/packs/D&D 3.5E/
// combining pristine 3.5E SRD Open Game Content with the Kraken's own local ComfyUI artwork
// and fresh dark-leather-and-gold covers.
//
// Usage: node scripts/build-srd35-packs.mjs

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const { unzipSync, zipSync, strFromU8, strToU8 } = require("fflate");

const SRC_DIR = "C:\\Users\\The Kraken\\Documents\\Maelstrom VTT\\Packs\\D&D 3.5E";
const BK_DIR = path.join(SRC_DIR, ".enrich-backup");
const OUT_DIR = path.resolve("F:\\Maelstrom VTT Web\\games\\packs\\D&D 3.5E");
const BRAIN_DIR = "C:\\Users\\The Kraken\\.gemini\\antigravity\\brain\\2ede2ac4-263a-46a7-8aef-aed74ad8182b";

const COVERS = {
  basic: path.join(BRAIN_DIR, "srd_35_basic_rules_cover_v2_1796682356998.jpg"),
  spells: path.join(BRAIN_DIR, "srd_35_spells_cover_1796682320250.jpg"),
  magic: path.join(BRAIN_DIR, "srd_3_5_magic_items_cover_1796682330869.jpg"),
  monsters: path.join(BRAIN_DIR, "srd35_monsters_cover_1796682322197.jpg"),
};

fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------- Helpers ----------

const escXml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const slug = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";

const norm = (s) =>
  String(s ?? "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/gi, "")
    .toLowerCase();

const byOrder = (obj) =>
  Object.entries(obj && typeof obj === "object" ? obj : {})
    .filter(([, v]) => v && typeof v === "object")
    .sort((a, b) => (Number(a[1].order) || 0) - (Number(b[1].order) || 0) || a[0].localeCompare(b[0]));

const COMPRESSED = /\.(png|webp|jpe?g|gif|webm|mp4|ogg|mp3|wav|m4a)$/i;

const LIST_OF = {
  refpage: "pages", npc: "npcs", item: "items", spell: "spells", spelldesc: "spells",
  encounter: "story", story: "story", battle: "encounters", treasureparcels: "parcels",
  table: "tables", tables: "tables", image: "images", class: "classes", race: "races",
  feat: "feats", skill: "skills", specialability: "other", license: "other",
  lists: "other", spelllists: "other", refindex: "other",
};

function readZip(filePath) {
  const z = unzipSync(fs.readFileSync(filePath));
  const manifest = JSON.parse(strFromU8(z["kraken-pack.json"]));
  const records = JSON.parse(strFromU8(z["records.json"]));
  return { zip: z, manifest, records };
}

function sourcePack(fileName) {
  const bk = path.join(BK_DIR, fileName);
  return readZip(fs.existsSync(bk) ? bk : path.join(SRC_DIR, fileName));
}

async function optimizeWebp(buf, { maxWidth, maxHeight, quality = 78, cropLeft = 0 }) {
  let img = sharp(buf);
  const meta = await img.metadata();
  if (cropLeft > 0 && meta.width > cropLeft + 100) {
    img = img.extract({ left: cropLeft, top: 0, width: meta.width - cropLeft, height: meta.height });
  }
  return img
    .resize({ width: maxWidth, height: maxHeight, fit: "inside", withoutEnlargement: true })
    .webp({ quality })
    .toBuffer();
}

async function makeCovers(coverFile, cropLeft = 0) {
  const raw = fs.readFileSync(coverFile);
  const thumb = await optimizeWebp(raw, { maxWidth: 360, maxHeight: 540, quality: 82, cropLeft });
  const full = await optimizeWebp(raw, { maxWidth: 720, maxHeight: 1080, quality: 82, cropLeft });
  return { thumb, full };
}

// Re-home old FG SRD module names inside any string/record to the new standalone SRD 3.5 names
const REHOME_MAP = [
  [/@3\.5E Basic Rules\b/gi, "@SRD 3.5 Basic Rules"],
  [/@3\.5E Spells\b/gi, "@SRD 3.5 Spells"],
  [/@3\.5E Magic Items\b/gi, "@SRD 3.5 Magic Items"],
  [/@3\.5E Monsters\b/gi, "@SRD 3.5 Monsters"],
];

function rehomeString(s) {
  if (typeof s !== "string") return s;
  let out = s;
  for (const [re, rep] of REHOME_MAP) out = out.replace(re, rep);
  // Strip any stale FG branding
  out = out.replace(/Fantasy\s+Grounds(?:\s+(?:Unity|II|Classic))?/gi, "Maelstrom VTT");
  out = out.replace(/\bFGU\b/g, "Maelstrom VTT");
  return out;
}

function rehomeObject(obj) {
  if (!obj || typeof obj !== "object") return;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string") obj[k] = rehomeString(v);
    else if (v && typeof v === "object") rehomeObject(v);
  }
}

// Prune/unwrap any dead pre-existing FG SRD links (e.g. Rogue bleedingattack, spelllists maddeningscream, lists armorrhinohide)
function sanitizeOwnLinks(records, packName) {
  const valid = new Set(records.map((r) => String(r.data?.fgPath || "").split("@")[0]).filter(Boolean));
  const byNorm = new Map();
  for (const r of records) {
    const inner = String(r.data?.fgPath || "").split("@")[0];
    if (inner && r.name) byNorm.set(`${r.type}:${norm(r.name)}`, inner);
  }
  const cleanStr = (str) => {
    if (typeof str !== "string" || !str.includes("<link")) return str;
    return str.replace(/<link\s+([^>]*?)recordname="([^"]+)"([^>]*)>([\s\S]*?)<\/link>/gi, (full, a, rn, b, label) => {
      const [inner, mod] = rn.replace(/&amp;/g, "&").split("@");
      if (mod && mod !== "*" && mod !== packName) return full;
      if (valid.has(inner)) return full;
      return label; // unwrap dead local FG link to clean prose
    });
  };
  const walk = (obj) => {
    if (!obj || typeof obj !== "object") return;
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === "string") {
        obj[k] = cleanStr(v);
      } else if (v && typeof v === "object") {
        // Check list / spelllist link entries
        const rn = v.link?.recordname || v.listlink?.recordname;
        if (typeof rn === "string") {
          const [inner, mod] = rn.split("@");
          if ((!mod || mod === "*" || mod === packName) && !valid.has(inner)) {
            // Try matching by name (e.g. armorrhinohide -> rhinohide)
            const alt = byNorm.get(`item:${norm(v.name || "")}`) || byNorm.get(`spelldesc:${norm(v.name || "")}`);
            if (alt) {
              if (v.link) v.link.recordname = `${alt}@${packName}`;
              if (v.listlink) v.listlink.recordname = `${alt}@${packName}`;
              continue;
            }
            delete obj[k];
            continue;
          }
        }
        walk(v);
      }
    }
  };
  for (const r of records) walk(r.data);
}

// Full OGL v1.0a license text with Section 15 copyright attribution
function buildOglLicenseXml(packTitle) {
  return [
    `<h>Open Game Content &amp; Product Identity</h>`,
    `<p>All rules mechanics, statistics, spells, feats, skills, equipment, magic items, and creatures in <b>${escXml(packTitle)}</b> are Open Game Content derived from the System Reference Document 3.5 (Copyright 2000–2003 Wizards of the Coast, Inc.) under the terms of the Open Game License Version 1.0a.</p>`,
    `<p>All original cover illustrations, creature portraits, tokens, item icons, and VTT formatting are original works created by The Kraken for Maelstrom VTT. <i>The Kraken</i> (1830) by Alfred, Lord Tennyson (1809–1892) is in the public domain.</p>`,
    `<h>OPEN GAME LICENSE Version 1.0a</h>`,
    `<p>The following text is the property of Wizards of the Coast, Inc. and is Copyright 2000 Wizards of the Coast, Inc ("Wizards"). All Rights Reserved.</p>`,
    `<p><b>1. Definitions:</b> (a) "Contributors" means the copyright and/or trademark owners who have contributed Open Game Content; (b) "Derivative Material" means copyrighted material including derivative works and translations (including into other computer languages), potation, modification, correction, addition, extension, upgrade, improvement, compilation, abridgment or other form in which an existing work may be recast, transformed or adapted; (c) "Distribute" means to reproduce, license, rent, lease, sell, broadcast, publicly display, transmit or otherwise distribute; (d) "Open Game Content" means the game mechanic and includes the methods, procedures, processes and routines to the extent such content does not embody the Product Identity and is an enhancement over the prior art and any additional content clearly identified as Open Game Content by the Contributor, and means any work covered by this License, including translations and derivative works under copyright law, but specifically excludes Product Identity; (e) "Product Identity" means product and product line names, logos and identifying marks including trade dress; artifacts; creatures characters; stories, storylines, plots, thematic elements, dialogue, incidents, language, artwork, symbols, designs, depictions, likenesses, formats, poses, concepts, themes and graphic, photographic and other visual or audio representations; names and descriptions of characters, spells, enchantments, personalities, teams, personas, likenesses and special abilities; places, locations, environments, creatures, equipment, magical or supernatural abilities or effects, logos, symbols, or graphic designs; and any other trademark or registered trademark clearly identified as Product identity by the owner of the Product Identity, and which specifically excludes the Open Game Content; (f) "Trademark" means the logos, names, mark, sign, motto, designs that are used by a Contributor to identify itself or its products or the associated products contributed to the Open Game License by the Contributor; (g) "Use", "Used" or "Using" means to use, Distribute, copy, edit, format, modify, translate and otherwise create Derivative Material of Open Game Content; (h) "You" or "Your" means the licensee in terms of this agreement.</p>`,
    `<p><b>2. The License:</b> This License applies to any Open Game Content that contains a notice indicating that the Open Game Content may only be Used under and in terms of this License. You must affix such a notice to any Open Game Content that you Use. No terms may be added to or subtracted from this License except as described by the License itself. No other terms or conditions may be applied to any Open Game Content distributed using this License.</p>`,
    `<p><b>3. Offer and Acceptance:</b> By Using the Open Game Content You indicate Your acceptance of the terms of this License.</p>`,
    `<p><b>4. Grant and Consideration:</b> In consideration for agreeing to use this License, the Contributors grant You a perpetual, worldwide, royalty-free, non-exclusive license with the exact terms of this License to Use, the Open Game Content.</p>`,
    `<p><b>5. Representation of Authority to Contribute:</b> If You are contributing original material as Open Game Content, You represent that Your Contributions are Your original creation and/or You have sufficient rights to grant the rights conveyed by this License.</p>`,
    `<p><b>6. Notice of License Copyright:</b> You must update the COPYRIGHT NOTICE portion of this License to include the exact text of the COPYRIGHT NOTICE of any Open Game Content You are copying, modifying or distributing, and You must add the title, the copyright date, and the copyright holder's name to the COPYRIGHT NOTICE of any original Open Game Content you Distribute.</p>`,
    `<p><b>7. Use of Product Identity:</b> You agree not to Use any Product Identity, including as an indication as to compatibility, except as expressly licensed in another, independent Agreement with the owner of each element of that Product Identity. You agree not to indicate compatibility or co-adaptability with any Trademark or Registered Trademark in conjunction with a work containing Open Game Content except as expressly licensed in another, independent Agreement with the owner of such Trademark or Registered Trademark. The use of any Product Identity in Open Game Content does not constitute a challenge to the ownership of that Product Identity. The owner of any Product Identity used in Open Game Content shall retain all rights, title and interest in and to that Product Identity.</p>`,
    `<p><b>8. Identification:</b> If you distribute Open Game Content You must clearly indicate which portions of the work that you are distributing are Open Game Content.</p>`,
    `<p><b>9. Updating the License:</b> Wizards or its designated Agents may publish updated versions of this License. You may use any authorized version of this License to copy, modify and distribute any Open Game Content originally distributed under any version of this License.</p>`,
    `<p><b>10. Copy of this License:</b> You MUST include a copy of this License with every copy of the Open Game Content You Distribute.</p>`,
    `<p><b>11. Use of Contributor Credits:</b> You may not market or advertise the Open Game Content using the name of any Contributor unless You have written permission from the Contributor to do so.</p>`,
    `<p><b>12. Inability to Comply:</b> If it is impossible for You to comply with any of the terms of this License with respect to some or all of the Open Game Content due to statute, judicial order, or governmental regulation then You may not Use any Open Game Material so affected.</p>`,
    `<p><b>13. Termination:</b> This License will terminate automatically if You fail to comply with all terms herein and fail to cure such breach within 30 days of becoming aware of the breach. All sublicenses shall survive the termination of this License.</p>`,
    `<p><b>14. Reformation:</b> If any provision of this License is held to be unenforceable, such provision shall be reformed only to the extent necessary to make it enforceable.</p>`,
    `<p><b>15. COPYRIGHT NOTICE:</b><br/>Open Game License v 1.0a Copyright 2000, Wizards of the Coast, Inc.<br/>System Reference Document Copyright 2000–2003, Wizards of the Coast, Inc.; Authors Jonathan Tweet, Monte Cook, Skip Williams, Rich Baker, Andy Collins, David Noonan, Rich Redman, Bruce R. Cordell, John D. Rateliff, Thomas Reid, James Wyatt, based on original material by E. Gary Gygax and Dave Arneson.<br/>${escXml(packTitle)} (Maelstrom VTT Edition) Artwork &amp; Layout Copyright 2026, The Kraken.</p>`,
  ].join("\n");
}

// Book builder helper
function createBookBuilder(packName) {
  const packSlug = slug(packName);
  const chapters = {};
  const pages = [];
  let chSeq = 0;
  let pageSeq = 0;

  function addChapter(name) {
    const chKey = `ch-${String(++chSeq).padStart(3, "0")}`;
    const chObj = { name, order: chSeq, subchapters: {} };
    chapters[chKey] = chObj;
    let scSeq = 0;
    return {
      addSection(scName) {
        const scKey = `sc-${String(++scSeq).padStart(3, "0")}`;
        const scObj = { name: scName, order: scSeq, refpages: {} };
        chObj.subchapters[scKey] = scObj;
        let pgSeq = 0;
        return {
          addPage(pageName, blocks, keywords = "") {
            const pId = `p${String(++pageSeq).padStart(4, "0")}`;
            const fgPath = `reference.refmanualdata.${pId}@${packName}`;
            const pgKey = `pg-${String(++pgSeq).padStart(4, "0")}`;
            scObj.refpages[pgKey] = {
              name: pageName,
              order: pgSeq,
              keywords: keywords || pageName.toLowerCase(),
              listlink: { class: "reference_manualtextwide", recordname: `reference.refmanualdata.${pId}` },
            };
            pages.push({
              id: `${packSlug}:reference.refmanualdata.${pId}`,
              type: "refpage",
              name: pageName,
              visibility: "all",
              source: packName,
              data: { name: pageName, blocks, fgPath },
            });
            return fgPath;
          },
        };
      },
    };
  }

  function buildRefIndex() {
    return {
      id: `${packSlug}:reference.refmanualindex`,
      type: "refindex",
      name: packName,
      visibility: "all",
      source: packName,
      data: { chapters, fgPath: `reference.refmanualindex@${packName}` },
    };
  }

  return { addChapter, buildRefIndex, pages };
}

function imgBlock(order, bitmap, caption = "") {
  const b = {
    blocktype: "image",
    align: "center",
    order,
    scale: 100,
    image: { color: "#FFFFFFFF", layers: { layer: { name: path.basename(bitmap), id: "0", parentid: "-1", type: "image", bitmap } } },
  };
  if (caption) b.caption = caption;
  return b;
}

function textBlock(order, text, frame = "") {
  const b = { blocktype: "singletext", align: "left", order, text };
  if (frame) b.frame = frame;
  return b;
}

function sideBlock(order, text, bitmap, caption = "") {
  const b = {
    blocktype: "imageright",
    align: "left,right",
    order,
    scale: 90,
    text,
    image: { color: "#FFFFFFFF", layers: { layer: { name: path.basename(bitmap), id: "0", parentid: "-1", type: "image", bitmap } } },
  };
  if (caption) b.caption = caption;
  return b;
}

function writeKpack(fileName, { name, title, category, author, records, media }) {
  const contents = {};
  for (const r of records) {
    const k = LIST_OF[r.type] ?? "other";
    contents[k] = (contents[k] ?? 0) + 1;
  }
  const pictures = Object.keys(media).filter((k) => /\.(webp|png|jpe?g|gif)$/i.test(k)).sort();
  const manifest = {
    format: "kraken-pack",
    version: 3,
    name,
    title: title || name,
    category,
    ruleset: "D&D 3.5E",
    kind: "rules",
    group: category,
    order: name.toLowerCase(),
    thumbnail: "thumbnail.webp",
    cover: "thumbnail.webp",
    author,
    hasBook: true,
    hasStory: false,
    records: records.length,
    contents,
    pictures,
    made: new Date().toISOString(),
  };

  const outZip = {};
  for (const [k, bytes] of Object.entries(media)) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    outZip[k] = COMPRESSED.test(k) ? [u8, { level: 0 }] : [u8, { level: 6 }];
  }
  outZip["kraken-pack.json"] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }];
  outZip["records.json"] = [strToU8(JSON.stringify(records)), { level: 6 }];

  const outFile = path.join(OUT_DIR, fileName);
  const tmp = `${outFile}.tmp`;
  fs.writeFileSync(tmp, zipSync(outZip));
  fs.renameSync(tmp, outFile);
  const mb = (fs.statSync(outFile).size / 1048576).toFixed(2);
  console.log(`BUILT ${fileName.padEnd(28)} | ${mb.padStart(6)} MB | records=${records.length} | media=${pictures.length}`);
}

function ensureParagraphs(str) {
  if (!str) return "";
  const s = String(str).trim();
  if (!s) return "";
  if (/<(p|h|list|table|frame|linklist)\b/i.test(s)) return s;
  return s
    .split(/\n{2,}/)
    .map((chunk) => `<p>${escXml(chunk.trim()).replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
}

// ---------- Load Source Art Packs (User's Own ComfyUI Art from PHB v1 & DMG v1) ----------

console.log("Loading Kraken ComfyUI art archives (PHB v1 & DMG v1)...");
const phbArtZip = unzipSync(fs.readFileSync(path.join(SRC_DIR, "D&D 3.5e Player's Handbook v1.kpack")));
const dmgArtZip = unzipSync(fs.readFileSync(path.join(SRC_DIR, "D&D 3.5e Dungeon Master's Guide v1.kpack")));

async function pickArt(zipObj, relPath, maxW = 720, quality = 78) {
  const bytes = zipObj[relPath];
  if (!bytes) return null;
  return optimizeWebp(Buffer.from(bytes), { maxWidth: maxW, maxHeight: maxW, quality });
}

// ---------- 1. Build SRD 3.5 Basic Rules.kpack ----------

async function buildBasicRules() {
  const packName = "SRD 3.5 Basic Rules";
  const packSlug = slug(packName);
  const src = sourcePack("3.5E-basicrules.kpack");
  const covers = await makeCovers(COVERS.basic, 18); // crop 18px left edge to remove tiny spine artifact
  const media = {
    "thumbnail.webp": covers.thumb,
    "images/cover.webp": covers.full,
  };

  // Copy user's 165 item icons from 3.5E-basicrules
  for (const [k, bytes] of Object.entries(src.zip)) {
    if (k.startsWith("images/item/") && k.endsWith(".webp")) {
      media[k] = bytes;
    }
  }

  // Mine Kraken's ComfyUI art from PHB v1 & DMG v1
  const introArt = await pickArt(dmgArtZip, "images/chapter-one-running-the-game/describing-action.webp", 860, 80);
  if (introArt) media["images/art/intro-adventurers.webp"] = introArt;

  const classArtMap = new Map();
  for (const clsName of ["Barbarian", "Bard", "Cleric", "Druid", "Fighter", "Monk", "Paladin", "Ranger", "Rogue", "Sorcerer", "Wizard"]) {
    const buf = await pickArt(phbArtZip, `images/chapter-three-classes/${clsName}.webp`, 580, 78);
    if (buf) {
      const dest = `images/classes/${clsName.toLowerCase()}.webp`;
      media[dest] = buf;
      classArtMap.set(clsName.toLowerCase(), dest);
    }
  }

  const raceArtMap = new Map();
  const racesHero = await pickArt(phbArtZip, "images/Races.webp", 720, 78);
  if (racesHero) media["images/art/races.webp"] = racesHero;
  for (const [rName, phbKey] of [["gnome", "images/Gnomes.webp"], ["halfling", "images/Halflings.webp"]]) {
    const buf = await pickArt(phbArtZip, phbKey, 560, 78);
    if (buf) {
      const dest = `images/art/${rName}.webp`;
      media[dest] = buf;
      raceArtMap.set(rName, dest);
    }
  }
  const phbImgs = Object.keys(phbArtZip);
  for (const rName of ["dwarf", "elf", "half-elf", "half-orc", "human"]) {
    const hit = phbImgs.find((k) => new RegExp(`(?:^|/)${rName}s?\\.webp$`, "i").test(k));
    if (hit) {
      const buf = await pickArt(phbArtZip, hit, 560, 78);
      if (buf) {
        const dest = `images/art/${rName}.webp`;
        media[dest] = buf;
        raceArtMap.set(rName, dest);
      }
    }
  }

  for (const [key, srcKey] of [
    ["weapons", "images/chapter-seven-equipment/Weapons.webp"],
    ["armor", "images/chapter-seven-equipment/Heavy Armor.webp"],
    ["gear", "images/chapter-seven-equipment/Adventuring Gear.webp"],
    ["skills", "images/chapter-four-skills/Spellcraft.webp"],
    ["feats", "images/chapter-five-feats/Dodge Spell.webp"],
  ]) {
    const buf = await pickArt(phbArtZip, srcKey, 720, 78);
    if (buf) media[`images/art/${key}.webp`] = buf;
  }

  // Re-home playable records
  const playable = [];
  for (const r of src.records) {
    if (r.type === "license") continue; // we add fresh OGL v1.0a license below
    const copy = JSON.parse(JSON.stringify(r));
    copy.source = packName;
    copy.visibility = "all";
    rehomeObject(copy.data);
    const innerPath = String(copy.data?.fgPath || `${copy.type}.${slug(copy.name)}`).split("@")[0];
    copy.data.fgPath = `${innerPath}@${packName}`;
    copy.id = `${packSlug}:${innerPath}`;
    playable.push(copy);
  }

  // Add license record
  const oglXml = buildOglLicenseXml(packName);
  playable.push({
    id: `${packSlug}:reference.license`,
    type: "license",
    name: "Open Game License v1.0a",
    visibility: "all",
    source: packName,
    data: { name: "Open Game License v1.0a", text: oglXml, fgPath: `reference.license@${packName}` },
  });

  // Build full readable Book
  const book = createBookBuilder(packName);

  const chIntro = book.addChapter("Introduction");
  const scFront = chIntro.addSection("Front Matter");
  scFront.addPage("Cover", { "id-00001": imgBlock(1, "images/cover.webp", packName) });
  const introBlocks = {};
  let io = 1;
  if (media["images/art/intro-adventurers.webp"]) {
    introBlocks[`id-0000${io}`] = imgBlock(io++, "images/art/intro-adventurers.webp", "Adventurers planning their next delve");
  }
  introBlocks[`id-0000${io}`] = textBlock(
    io++,
    `<h>SRD 3.5 Basic Rules</h>` +
    `<p>Welcome to the <b>SRD 3.5 Basic Rules</b> for Maelstrom VTT. This book contains the core Open Game Content player and GM reference material from the 3.5 System Reference Document: all <b>7 core races</b>, <b>11 base classes</b>, <b>36 skills</b>, <b>110 feats</b>, <b>267 pieces of weapons, armor, and adventuring gear</b>, and <b>31 special abilities</b>.</p>` +
    `<p>Every race, class, skill, feat, and equipment entry includes a clickable, draggable badge you can open directly or drag onto character sheets, Notes, or your Quick Access bar. Pair this volume with <b>SRD 3.5 Spells</b>, <b>SRD 3.5 Magic Items</b>, and <b>SRD 3.5 Monsters</b> for a complete 3.5E tabletop library.</p>`
  );
  scFront.addPage("Introduction", introBlocks);
  scFront.addPage("Open Game License v1.0a", { "id-00001": textBlock(1, oglXml) });

  // Races
  const races = playable.filter((r) => r.type === "race").sort((a, b) => a.name.localeCompare(b.name));
  const chRaces = book.addChapter("Races");
  const scRaces = chRaces.addSection("Core Races");
  if (media["images/art/races.webp"]) {
    scRaces.addPage("Races Overview", {
      "id-00001": imgBlock(1, "images/art/races.webp", "Core Races"),
      "id-00002": textBlock(2, `<p>Select a race below to read its traits or drag its record onto a character sheet.</p><linklist>${races.map((r) => `<link class="race" recordname="${escXml(r.data.fgPath)}">${escXml(r.name)}</link>`).join("")}</linklist>`),
    });
  }
  for (const r of races) {
    const traitsXml = byOrder(r.data.racialtraits)
      .map(([, t]) => `${t.text ? ensureParagraphs(t.text) : `<h>${escXml(t.name)}</h>`}`)
      .join("\n");
    const body = `<linklist><link class="race" recordname="${escXml(r.data.fgPath)}">${escXml(r.name)}</link></linklist>\n${ensureParagraphs(r.data.text)}\n${traitsXml}`;
    const art = raceArtMap.get(r.name.toLowerCase());
    scRaces.addPage(r.name, { "id-00001": art ? sideBlock(1, body, art, r.name) : textBlock(1, body) });
  }

  // Classes
  const classes = playable.filter((r) => r.type === "class").sort((a, b) => a.name.localeCompare(b.name));
  const chClasses = book.addChapter("Classes");
  const scClasses = chClasses.addSection("Base Classes");
  for (const c of classes) {
    const d = c.data;
    const statsRows = [
      ["Hit Die", d.hitdie],
      ["Base Attack Bonus", d.bab],
      ["Saves", `Fort ${d.fort || "—"}, Ref ${d.ref || "—"}, Will ${d.will || "—"}`],
      ["Skill Points / Level", d.skillranks],
      ["Starting Wealth", d.startingwealth],
      ["Class Skills", d.classskills],
    ].filter(([, v]) => v);
    const statsTable = `<table>${statsRows.map(([k, v]) => `<tr><td><b>${escXml(k)}</b></td><td>${escXml(v)}</td></tr>`).join("")}</table>`;
    const featsXml = Object.values(d.classfeatures || {})
      .filter((f) => f && typeof f === "object")
      .sort((a, b) => (Number(a.level) || 0) - (Number(b.level) || 0) || String(a.name || "").localeCompare(String(b.name || "")))
      .map((f) => `<h>${escXml(f.name)}${f.level ? ` (Level ${f.level})` : ""}</h>\n${ensureParagraphs(f.text)}`)
      .join("\n");
    const body = `<linklist><link class="class" recordname="${escXml(d.fgPath)}">${escXml(c.name)}</link></linklist>\n${statsTable}\n${ensureParagraphs(d.text)}\n${featsXml}`;
    const art = classArtMap.get(c.name.toLowerCase());
    scClasses.addPage(c.name, { "id-00001": art ? sideBlock(1, body, art, c.name) : textBlock(1, body) });
  }

  // Skills
  const skills = playable.filter((r) => r.type === "skill").sort((a, b) => a.name.localeCompare(b.name));
  const chSkills = book.addChapter("Skills");
  const scSkills = chSkills.addSection("Skill Descriptions");
  if (media["images/art/skills.webp"]) {
    scSkills.addPage("Skills Overview", {
      "id-00001": imgBlock(1, "images/art/skills.webp", "Skills"),
      "id-00002": textBlock(2, `<p>All 36 core SRD skills:</p><linklist>${skills.map((s) => `<link class="skill" recordname="${escXml(s.data.fgPath)}">${escXml(s.name)} (${escXml(s.data.ability || "—")})</link>`).join("")}</linklist>`),
    });
  }
  for (const s of skills) {
    const d = s.data;
    const meta = `<p><b>Key Ability:</b> ${escXml(d.ability || "None")}${d.trained ? " · <b>Trained Only</b>" : ""}${d.armorcheckpenalty ? " · <b>Armor Check Penalty</b>" : ""}</p>`;
    const body = `<linklist><link class="skill" recordname="${escXml(d.fgPath)}">${escXml(s.name)}</link></linklist>\n${meta}\n${ensureParagraphs(d.text)}`;
    scSkills.addPage(s.name, { "id-00001": textBlock(1, body) });
  }

  // Feats
  const feats = playable.filter((r) => r.type === "feat").sort((a, b) => a.name.localeCompare(b.name));
  const chFeats = book.addChapter("Feats");
  const scFeatIntro = chFeats.addSection("Overview");
  const featOverviewBlocks = {};
  let fo = 1;
  if (media["images/art/feats.webp"]) featOverviewBlocks[`id-0000${fo}`] = imgBlock(fo++, "images/art/feats.webp", "Feats");
  featOverviewBlocks[`id-0000${fo}`] = textBlock(fo++, `<p>All ${feats.length} core SRD feats:</p><linklist>${feats.map((f) => `<link class="feat" recordname="${escXml(f.data.fgPath)}">${escXml(f.name)}${f.data.type ? ` [${escXml(f.data.type)}]` : ""}</link>`).join("")}</linklist>`);
  scFeatIntro.addPage("Feats Index", featOverviewBlocks);

  const featsByType = new Map();
  for (const f of feats) {
    const t = String(f.data.type || "General").trim();
    if (!featsByType.has(t)) featsByType.set(t, []);
    featsByType.get(t).push(f);
  }
  for (const [fType, list] of [...featsByType.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sc = chFeats.addSection(`${fType} Feats`);
    for (const f of list) {
      const d = f.data;
      const parts = [
        `<linklist><link class="feat" recordname="${escXml(d.fgPath)}">${escXml(f.name)}</link></linklist>`,
        d.summary ? `<p><i>${escXml(d.summary)}</i></p>` : "",
        d.prerequisites ? `<p><b>Prerequisites:</b> ${escXml(d.prerequisites)}</p>` : "",
        d.benefit ? ensureParagraphs(d.benefit) : "",
        d.normal ? `<p><b>Normal:</b> ${escXml(d.normal)}</p>` : "",
        d.special ? `<p><b>Special:</b> ${escXml(d.special)}</p>` : "",
      ].filter(Boolean);
      sc.addPage(`${f.name}${d.type ? ` [${d.type}]` : ""}`, { "id-00001": textBlock(1, parts.join("\n")) });
    }
  }

  // Equipment
  const items = playable.filter((r) => r.type === "item").sort((a, b) => a.name.localeCompare(b.name));
  const chEquip = book.addChapter("Equipment");
  const groups = new Map();
  for (const it of items) {
    const grp = String(it.data.type || "Goods and Services").trim();
    if (!groups.has(grp)) groups.set(grp, []);
    groups.get(grp).push(it);
  }
  const groupArt = { Weapon: "images/art/weapons.webp", Armor: "images/art/armor.webp", "Goods and Services": "images/art/gear.webp" };
  for (const [grp, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sc = chEquip.addSection(grp);
    const subGroups = new Map();
    for (const it of list) {
      const sub = String(it.data.subtype || grp).trim();
      if (!subGroups.has(sub)) subGroups.set(sub, []);
      subGroups.get(sub).push(it);
    }
    let firstSub = true;
    for (const [sub, sublist] of [...subGroups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const blocks = {};
      let bo = 1;
      if (firstSub && groupArt[grp] && media[groupArt[grp]]) {
        blocks[`id-0000${bo}`] = imgBlock(bo++, groupArt[grp], grp);
        firstSub = false;
      }
      const rows = sublist.map((it) => {
        const d = it.data;
        const extra = [d.damage && `Dmg ${d.damage}`, d.critical && `Crit ${d.critical}`, d.ac && `AC +${d.ac}`, d.weight && `${d.weight} lb.`].filter(Boolean).join(" · ");
        return `<tr><td><link class="item" recordname="${escXml(d.fgPath)}">${escXml(it.name)}</link></td><td>${escXml(d.cost || "—")}</td><td>${escXml(extra || "—")}</td></tr>`;
      });
      const details = sublist
        .filter((it) => it.data.description && String(it.data.description).replace(/<[^>]+>/g, "").trim().length > 2)
        .map((it) => `<h>${escXml(it.name)}</h>\n${ensureParagraphs(it.data.description)}`)
        .join("\n");
      blocks[`id-0000${bo}`] = textBlock(
        bo++,
        `<table><tr><td><b>Item</b></td><td><b>Cost</b></td><td><b>Stats</b></td></tr>${rows.join("")}</table>\n${details}`
      );
      sc.addPage(sub, blocks);
    }
  }

  // Special Abilities
  const specAb = playable.filter((r) => r.type === "specialability").sort((a, b) => a.name.localeCompare(b.name));
  if (specAb.length) {
    const chSpec = book.addChapter("Special Abilities");
    const scSpec = chSpec.addSection("Special Abilities & Conditions");
    for (const sa of specAb) {
      const body = `<linklist><link class="specialability" recordname="${escXml(sa.data.fgPath)}">${escXml(sa.name)}</link></linklist>\n${ensureParagraphs(sa.data.text)}`;
      scSpec.addPage(sa.name, { "id-00001": textBlock(1, body) });
    }
  }

  const allRecords = [book.buildRefIndex(), ...book.pages, ...playable];
  sanitizeOwnLinks(allRecords, packName);
  writeKpack("SRD 3.5 Basic Rules.kpack", {
    name: packName,
    category: "SRD 3.5",
    author: "Wizards of the Coast (3.5E SRD) · Art by The Kraken",
    records: allRecords,
    media,
  });
}

// ---------- 2. Build SRD 3.5 Spells.kpack ----------

async function buildSpells() {
  const packName = "SRD 3.5 Spells";
  const packSlug = slug(packName);
  const src = sourcePack("3.5E-spells.kpack");
  const covers = await makeCovers(COVERS.spells);
  const media = {
    "thumbnail.webp": covers.thumb,
    "images/cover.webp": covers.full,
  };

  const spellArt1 = await pickArt(phbArtZip, "images/chapter-eleven-spells/Chapter Eleven Spells.webp", 820, 78);
  if (spellArt1) media["images/art/spells-hero.webp"] = spellArt1;
  const spellArt2 = await pickArt(phbArtZip, "images/chapter-ten-magic/Chapter Ten Magic.webp", 820, 78);
  if (spellArt2) media["images/art/magic-hero.webp"] = spellArt2;

  const playable = [];
  for (const r of src.records) {
    if (r.type === "license") continue;
    const copy = JSON.parse(JSON.stringify(r));
    copy.source = packName;
    copy.visibility = "all";
    rehomeObject(copy.data);
    const innerPath = String(copy.data?.fgPath || `${copy.type}.${slug(copy.name)}`).split("@")[0];
    copy.data.fgPath = `${innerPath}@${packName}`;
    copy.id = `${packSlug}:${innerPath}`;
    playable.push(copy);
  }

  const oglXml = buildOglLicenseXml(packName);
  playable.push({
    id: `${packSlug}:reference.license`,
    type: "license",
    name: "Open Game License v1.0a",
    visibility: "all",
    source: packName,
    data: { name: "Open Game License v1.0a", text: oglXml, fgPath: `reference.license@${packName}` },
  });

  const book = createBookBuilder(packName);
  const chIntro = book.addChapter("Introduction");
  const scFront = chIntro.addSection("Front Matter");
  scFront.addPage("Cover", { "id-00001": imgBlock(1, "images/cover.webp", packName) });
  const introBlocks = {};
  let io = 1;
  if (media["images/art/spells-hero.webp"]) introBlocks[`id-0000${io}`] = imgBlock(io++, "images/art/spells-hero.webp", "Arcane and Divine Magic");
  introBlocks[`id-0000${io}`] = textBlock(
    io++,
    `<h>SRD 3.5 Spells</h>` +
    `<p>This compendium contains all <b>606 Open Game Content spells</b> from the 3.5 System Reference Document, organized both by <b>Class &amp; Domain Spell List</b> and alphabetically from <b>A to Z</b>. Click any sapphire spell badge to inspect its full statblock, or drag it directly onto a character's spellbook, Note, or Quick Access slot.</p>`
  );
  scFront.addPage("Introduction", introBlocks);
  scFront.addPage("Open Game License v1.0a", { "id-00001": textBlock(1, oglXml) });

  // Class Spell Lists
  const spellLists = playable.filter((r) => r.type === "spelllists").sort((a, b) => String(a.data?.description || a.name).localeCompare(String(b.data?.description || b.name)));
  if (spellLists.length) {
    const chLists = book.addChapter("Class Spell Lists");
    const scLists = chLists.addSection("Spells by Class & Domain");
    let firstList = true;
    for (const sl of spellLists) {
      const title = String(sl.data?.description || sl.name);
      const parts = [];
      for (const [, grp] of Object.entries(sl.data?.groups || {}).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))) {
        if (!grp || typeof grp !== "object") continue;
        const links = Object.values(grp.spells || {})
          .filter((sp) => sp?.link?.recordname)
          .sort((a, b) => String(a.name || a.link.recordname).localeCompare(String(b.name || b.link.recordname)))
          .map((sp) => {
            const rn = rehomeString(sp.link.recordname);
            const fullRn = rn.includes("@") ? rn : `${rn}@${packName}`;
            const spRec = playable.find((x) => x.data?.fgPath === fullRn);
            const label = spRec?.name || sp.name || rn.split(".").pop();
            return `<link class="spelldesc" recordname="${escXml(fullRn)}">${escXml(label)}</link>`;
          });
        if (!links.length) continue;
        parts.push(`<h>${escXml(grp.description || "Spells")}</h>\n<linklist>${links.join("")}</linklist>`);
      }
      const blocks = {};
      let bo = 1;
      if (firstList && media["images/art/magic-hero.webp"]) {
        blocks[`id-0000${bo}`] = imgBlock(bo++, "images/art/magic-hero.webp", "Spellcasting");
        firstList = false;
      }
      blocks[`id-0000${bo}`] = textBlock(bo++, parts.join("\n") || "<p>No spells listed.</p>");
      scLists.addPage(title, blocks);
    }
  }

  // Spells A-Z (one page per spell grouped into letter sections!)
  const spells = playable.filter((r) => r.type === "spelldesc").sort((a, b) => a.name.localeCompare(b.name));
  const byLetter = new Map();
  for (const sp of spells) {
    const ltr = (sp.name[0] || "#").toUpperCase().replace(/[^A-Z]/, "#");
    if (!byLetter.has(ltr)) byLetter.set(ltr, []);
    byLetter.get(ltr).push(sp);
  }
  const chAZ = book.addChapter("Spells A–Z");
  for (const [ltr, list] of [...byLetter.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sc = chAZ.addSection(ltr);
    for (const sp of list) {
      const d = sp.data;
      const metaLines = [
        d.school ? `<i>${escXml(d.school)}</i>` : "",
        d.level ? `<b>Level:</b> ${escXml(d.level)}` : "",
        d.components ? `<b>Components:</b> ${escXml(d.components)}` : "",
        d.castingtime ? `<b>Casting Time:</b> ${escXml(d.castingtime)}` : "",
        d.range ? `<b>Range:</b> ${escXml(d.range)}` : "",
        d.effect ? `<b>Effect/Target/Area:</b> ${escXml(d.effect)}` : "",
        d.duration ? `<b>Duration:</b> ${escXml(d.duration)}` : "",
        d.save ? `<b>Saving Throw:</b> ${escXml(d.save)}` : "",
        d.sr ? `<b>Spell Resistance:</b> ${escXml(d.sr)}` : "",
      ].filter(Boolean);
      const body =
        `<linklist><link class="spelldesc" recordname="${escXml(d.fgPath)}">${escXml(sp.name)}</link></linklist>\n` +
        `<p>${metaLines.join("<br/>")}</p>\n` +
        ensureParagraphs(d.description);
      sc.addPage(sp.name, { "id-00001": textBlock(1, body) });
    }
  }

  const allRecords = [book.buildRefIndex(), ...book.pages, ...playable];
  sanitizeOwnLinks(allRecords, packName);
  writeKpack("SRD 3.5 Spells.kpack", {
    name: packName,
    category: "SRD 3.5",
    author: "Wizards of the Coast (3.5E SRD) · Art by The Kraken",
    records: allRecords,
    media,
  });
}

// ---------- 3. Build SRD 3.5 Magic Items.kpack ----------

async function buildMagicItems() {
  const packName = "SRD 3.5 Magic Items";
  const packSlug = slug(packName);
  const src = sourcePack("3.5E-magicitems.kpack");
  const covers = await makeCovers(COVERS.magic);
  const media = {
    "thumbnail.webp": covers.thumb,
    "images/cover.webp": covers.full,
  };

  // Mine magic item chapter illustrations & item icons from DMG v1
  const catArtSrc = {
    Armor: "images/chapter-seven-magic-items/specific-armors.webp",
    Weapons: "images/chapter-seven-magic-items/Specific Weapons.webp",
    Potions: "images/chapter-seven-magic-items/Potions.webp",
    Rings: "images/chapter-seven-magic-items/Rings.webp",
    Rods: "images/chapter-seven-magic-items/Construction of a Rod.webp",
    Staffs: "images/chapter-seven-magic-items/Staff of Frost.webp",
    "Wondrous Items": "images/chapter-seven-magic-items/Crystal Ball.webp",
    "Minor Artifacts": "images/chapter-seven-magic-items/Deck of Many Things.webp",
    "Cursed Items": "images/chapter-seven-magic-items/Helm of Brilliance.webp",
  };
  const catArtDest = {};
  for (const [k, srcPath] of Object.entries(catArtSrc)) {
    const buf = await pickArt(dmgArtZip, srcPath, 720, 78);
    if (buf) {
      const dest = `images/art/${slug(k)}.webp`;
      media[dest] = buf;
      catArtDest[k] = dest;
    }
  }
  const heroArt = await pickArt(dmgArtZip, "images/chapter-seven-magic-items/header.webp", 820, 78);
  if (heroArt) media["images/art/magic-items-hero.webp"] = heroArt;

  // Build normalized lookup of DMG v1 images/item/*.webp icons
  const dmgItemIcons = new Map();
  for (const k of Object.keys(dmgArtZip)) {
    if (k.startsWith("images/item/") && k.endsWith(".webp")) {
      dmgItemIcons.set(norm(path.basename(k, ".webp")), k);
    }
  }

  const playable = [];
  for (const r of src.records) {
    if (r.type === "license") continue;
    const copy = JSON.parse(JSON.stringify(r));
    copy.source = packName;
    copy.visibility = "all";
    rehomeObject(copy.data);
    const innerPath = String(copy.data?.fgPath || `${copy.type}.${slug(copy.name)}`).split("@")[0];
    copy.data.fgPath = `${innerPath}@${packName}`;
    copy.id = `${packSlug}:${innerPath}`;

    // Attach matching Kraken item icon from DMG v1 if available
    if (copy.type === "item") {
      const baseName = String(copy.name || "").replace(/\s*\([^)]*\)\s*$/, "").replace(/\s*\+\d+\s*$/, "").trim();
      const iconSrc = dmgItemIcons.get(norm(copy.name)) || dmgItemIcons.get(norm(baseName));
      if (iconSrc) {
        if (!media[iconSrc]) media[iconSrc] = dmgArtZip[iconSrc];
        copy.data.picture = iconSrc;
      }
    }
    playable.push(copy);
  }

  const oglXml = buildOglLicenseXml(packName);
  playable.push({
    id: `${packSlug}:reference.license`,
    type: "license",
    name: "Open Game License v1.0a",
    visibility: "all",
    source: packName,
    data: { name: "Open Game License v1.0a", text: oglXml, fgPath: `reference.license@${packName}` },
  });

  const book = createBookBuilder(packName);
  const chIntro = book.addChapter("Introduction");
  const scFront = chIntro.addSection("Front Matter");
  scFront.addPage("Cover", { "id-00001": imgBlock(1, "images/cover.webp", packName) });
  const introBlocks = {};
  let io = 1;
  if (media["images/art/magic-items-hero.webp"]) introBlocks[`id-0000${io}`] = imgBlock(io++, "images/art/magic-items-hero.webp", "Magic Items");
  introBlocks[`id-0000${io}`] = textBlock(
    io++,
    `<h>SRD 3.5 Magic Items</h>` +
    `<p>This compendium contains all <b>1,342 Open Game Content magic items</b> from the 3.5 System Reference Document — magic armor and shields, magic weapons, potions and oils, rings, rods, scrolls, staffs, wands, wondrous items, cursed items, and artifacts. Click any bronze item badge to open its card, or drag it straight into a character's inventory, Treasure Parcel, or Quick Access bar.</p>`
  );
  scFront.addPage("Introduction", introBlocks);
  scFront.addPage("Open Game License v1.0a", { "id-00001": textBlock(1, oglXml) });

  // Group items cleanly by category (matching SRD lists where available)
  const listByNorm = new Map();
  for (const lr of playable.filter((r) => r.type === "lists")) {
    listByNorm.set(norm(lr.name), lr);
  }
  const items = playable.filter((r) => r.type === "item").sort((a, b) => a.name.localeCompare(b.name));
  const byType = new Map();
  for (const it of items) {
    const t = String(it.data.type || "Wondrous Item").trim();
    if (!byType.has(t)) byType.set(t, []);
    byType.get(t).push(it);
  }

  for (const [catName, catItems] of [...byType.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ch = book.addChapter(catName);
    const sc = ch.addSection(catName);
    // Category intro page if SRD list overview or art exists
    const listRec = listByNorm.get(norm(catName)) || listByNorm.get(norm(catName + "s"));
    const artFile = catArtDest[catName] || catArtDest[catName + "s"] || Object.entries(catArtDest).find(([k]) => catName.toLowerCase().includes(k.toLowerCase()))?.[1];
    if (listRec || artFile) {
      const blocks = {};
      let bo = 1;
      if (artFile) blocks[`id-0000${bo}`] = imgBlock(bo++, artFile, catName);
      if (listRec?.data?.description) blocks[`id-0000${bo}`] = textBlock(bo++, ensureParagraphs(listRec.data.description));
      sc.addPage(`${catName} Overview`, blocks);
    }

    // Group items into clean alphabetical pages (~15–25 items per letter page) so browsing 1,342 items is fast and crisp
    const byLtr = new Map();
    for (const it of catItems) {
      const ltr = (it.name[0] || "#").toUpperCase().replace(/[^A-Z]/, "#");
      if (!byLtr.has(ltr)) byLtr.set(ltr, []);
      byLtr.get(ltr).push(it);
    }
    for (const [ltr, list] of [...byLtr.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const entries = list.map((it) => {
        const d = it.data;
        const meta = [
          d.aura ? `<b>Aura:</b> ${escXml(d.aura)}` : "",
          d.cl ? `<b>CL:</b> ${escXml(d.cl)}` : "",
          d.cost ? `<b>Price:</b> ${escXml(d.cost)}` : "",
          d.prerequisites ? `<b>Prerequisites:</b> ${escXml(d.prerequisites)}` : "",
        ].filter(Boolean);
        return (
          `<h>${escXml(it.name)}</h>\n` +
          `<linklist><link class="item" recordname="${escXml(d.fgPath)}">${escXml(it.name)}</link></linklist>\n` +
          (meta.length ? `<p>${meta.join(" · ")}</p>\n` : "") +
          ensureParagraphs(d.description)
        );
      });
      sc.addPage(`${catName} (${ltr})`, { "id-00001": textBlock(1, entries.join("\n")) });
    }
  }

  const allRecords = [book.buildRefIndex(), ...book.pages, ...playable];
  sanitizeOwnLinks(allRecords, packName);
  writeKpack("SRD 3.5 Magic Items.kpack", {
    name: packName,
    category: "SRD 3.5",
    author: "Wizards of the Coast (3.5E SRD) · Art by The Kraken",
    records: allRecords,
    media,
  });
}

// ---------- 4. Build SRD 3.5 Monsters.kpack (with "The Kraken Wakes" + ComfyUI Portraits & Tokens!) ----------

async function buildMonsters() {
  const packName = "SRD 3.5 Monsters";
  const packSlug = slug(packName);
  const src = sourcePack("3.5E-monsters.kpack");
  const covers = await makeCovers(COVERS.monsters);
  const media = {
    "thumbnail.webp": covers.thumb,
    "images/cover.webp": covers.full,
  };

  // Mine The Kraken Wakes artwork from DMG v1!
  const krakenLogo = await pickArt(dmgArtZip, "images/front-matter/kraken-logo.webp", 760, 82);
  if (krakenLogo) media["images/front-matter/kraken-logo.webp"] = krakenLogo;

  // Optimize all monster portraits & tokens from 3.5E-monsters.kpack in parallel batches
  console.log("Optimizing 3.5E monster portraits & tokens (ComfyUI artwork) via sharp...");
  const mediaKeys = Object.keys(src.zip).filter((k) => (k.startsWith("images/portraits/") || k.startsWith("tokens/")) && /\.(webp|png|jpe?g)$/i.test(k));
  const BATCH = 24;
  for (let i = 0; i < mediaKeys.length; i += BATCH) {
    const slice = mediaKeys.slice(i, i + BATCH);
    await Promise.all(
      slice.map(async (k) => {
        const isToken = k.startsWith("tokens/");
        const buf = await optimizeWebp(Buffer.from(src.zip[k]), {
          maxWidth: isToken ? 200 : 540,
          maxHeight: isToken ? 200 : 540,
          quality: isToken ? 76 : 74,
        });
        media[k] = buf;
      })
    );
  }
  console.log(`Optimized ${mediaKeys.length} creature portraits & tokens.`);

  const playable = [];
  for (const r of src.records) {
    const copy = JSON.parse(JSON.stringify(r));
    copy.source = packName;
    copy.visibility = "gm";
    rehomeObject(copy.data);
    const innerPath = String(copy.data?.fgPath || `${copy.type}.${slug(copy.name)}`).split("@")[0];
    copy.data.fgPath = `${innerPath}@${packName}`;
    copy.id = `${packSlug}:${innerPath}`;
    // Point librarylink cleanly to own path
    if (copy.data.librarylink?.recordname) {
      copy.data.librarylink.recordname = innerPath;
    }
    // Verify picture / token exist in media
    if (copy.data.picture && !media[copy.data.picture]) delete copy.data.picture;
    if (copy.data.token && !media[copy.data.token]) delete copy.data.token;
    if (copy.data.token3Dflat && !media[copy.data.token3Dflat]) delete copy.data.token3Dflat;
    playable.push(copy);
  }

  const krakenNpc = playable.find((r) => r.type === "npc" && /^kraken$/i.test(r.name));
  const krakenLink = krakenNpc
    ? `<link class="npc" recordname="${escXml(krakenNpc.data.fgPath)}">Kraken</link>`
    : "Kraken";

  const oglXml = buildOglLicenseXml(packName);
  playable.push({
    id: `${packSlug}:reference.license`,
    type: "license",
    name: "Open Game License v1.0a",
    visibility: "all",
    source: packName,
    data: { name: "Open Game License v1.0a", text: oglXml, fgPath: `reference.license@${packName}` },
  });

  const book = createBookBuilder(packName);
  const chIntro = book.addChapter("Introduction");
  const scFront = chIntro.addSection("Front Matter");
  scFront.addPage("Cover", { "id-00001": imgBlock(1, "images/cover.webp", packName) });

  // THE KRAKEN WAKES — Alfred, Lord Tennyson (1830) + Kraken artwork + live Kraken link!
  const krakenPoem = [
    `<h>The Kraken</h>`,
    `<h>Alfred, Lord Tennyson</h>`,
    `<h>1809 – 1892</h>`,
    `<p><i>Below the thunders of the upper deep,</i></p>`,
    `<p><i>Far, far beneath in the abysmal sea,</i></p>`,
    `<p><i>His ancient, dreamless, uninvaded sleep</i></p>`,
    `<p><i>The ${krakenLink} sleepeth: faintest sunlights flee</i></p>`,
    `<p><i>About his shadowy sides; above him swell</i></p>`,
    `<p><i>Huge sponges of millennial growth and height;</i></p>`,
    `<p><i>And far away into the sickly light,</i></p>`,
    `<p><i>From many a wondrous grot and secret cell</i></p>`,
    `<p><i>Unnumbered and enormous polypi</i></p>`,
    `<p><i>Winnow with giant arms the slumbering green.</i></p>`,
    `<p><i>There hath he lain for ages, and will lie</i></p>`,
    `<p><i>Battening upon huge sea worms in his sleep,</i></p>`,
    `<p><i>Until the latter fire shall heat the deep;</i></p>`,
    `<p><i>Then once by man and angels to be seen,</i></p>`,
    `<p><i>In roaring he shall rise and on the surface die.</i></p>`,
  ].join("\n");
  scFront.addPage("The Kraken Wakes", {
    "id-00001": media["images/front-matter/kraken-logo.webp"]
      ? sideBlock(1, krakenPoem, "images/front-matter/kraken-logo.webp", "The Kraken")
      : textBlock(1, krakenPoem),
  });

  scFront.addPage("Introduction", {
    "id-00001": textBlock(
      1,
      `<h>SRD 3.5 Monsters</h>` +
      `<p>This bestiary contains all <b>574 Open Game Content creatures</b> from the 3.5 System Reference Document, complete with original creature portraits and matching battlemap tokens. Click any crimson <b>NPC</b> badge to open its full interactive combat statblock, or drag it straight onto the Combat Tracker, an Encounter, or the map.</p>`
    ),
  });
  scFront.addPage("Open Game License v1.0a", { "id-00001": textBlock(1, oglXml) });

  // Monsters A-Z (side-by-side portrait + crimson NPC card + formatted statblock + text!)
  const npcs = playable.filter((r) => r.type === "npc").sort((a, b) => a.name.localeCompare(b.name));
  const byLetter = new Map();
  for (const n of npcs) {
    const ltr = (n.name[0] || "#").toUpperCase().replace(/[^A-Z]/, "#");
    if (!byLetter.has(ltr)) byLetter.set(ltr, []);
    byLetter.get(ltr).push(n);
  }
  const chMonsters = book.addChapter("Monsters");
  for (const [ltr, list] of [...byLetter.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sc = chMonsters.addSection(ltr);
    for (const n of list) {
      const d = n.data;
      const statRows = [
        ["Type", d.type],
        ["Hit Dice", d.hd ? `${d.hd}${d.hp ? ` (${d.hp} hp)` : ""}` : d.hp ? `${d.hp} hp` : ""],
        ["Initiative", d.init !== undefined && d.init !== "" ? String(d.init) : ""],
        ["Speed", d.speed],
        ["Armor Class", d.ac],
        ["Base Attack/Grapple", d.babgrp],
        ["Attack", d.atk],
        ["Full Attack", d.fullatk],
        ["Space/Reach", d.spacereach],
        ["Special Attacks", d.specialattacks],
        ["Special Qualities", d.specialqualities],
        ["Saves", [d.fortitudesave !== undefined && `Fort ${d.fortitudesave}`, d.reflexsave !== undefined && `Ref ${d.reflexsave}`, d.willsave !== undefined && `Will ${d.willsave}`].filter(Boolean).join(", ")],
        ["Abilities", [d.strength && `Str ${d.strength}`, d.dexterity && `Dex ${d.dexterity}`, d.constitution && `Con ${d.constitution}`, d.intelligence && `Int ${d.intelligence}`, d.wisdom && `Wis ${d.wisdom}`, d.charisma && `Cha ${d.charisma}`].filter(Boolean).join(", ")],
        ["Skills", d.skills],
        ["Feats", d.feats],
        ["Environment", d.environment],
        ["Organization", d.organization],
        ["Challenge Rating", d.cr !== undefined && d.cr !== "" ? String(d.cr) : ""],
        ["Treasure", d.treasure],
        ["Alignment", d.alignment],
        ["Advancement", d.advancement],
      ].filter(([, v]) => v && String(v).trim());

      const statTable = `<table>${statRows.map(([k, v]) => `<tr><td><b>${escXml(k)}:</b></td><td>${escXml(v)}</td></tr>`).join("")}</table>`;
      const body =
        `<linklist><link class="npc" recordname="${escXml(d.fgPath)}">NPC: ${escXml(n.name)}</link></linklist>\n` +
        `${statTable}\n` +
        ensureParagraphs(d.text);

      const blocks = {
        "id-00001": d.picture && media[d.picture]
          ? sideBlock(1, body, d.picture, n.name)
          : textBlock(1, body),
      };
      sc.addPage(n.name, blocks);
    }
  }

  const allRecords = [book.buildRefIndex(), ...book.pages, ...playable];
  sanitizeOwnLinks(allRecords, packName);
  writeKpack("SRD 3.5 Monsters.kpack", {
    name: packName,
    category: "SRD 3.5",
    author: "Wizards of the Coast (3.5E SRD) · Art by The Kraken",
    records: allRecords,
    media,
  });
}

await buildBasicRules();
await buildSpells();
await buildMagicItems();
await buildMonsters();
console.log("\nAll 4 bundled SRD 3.5 books built cleanly in", OUT_DIR);
