// Builds Maelstrom VTT's two built-in documentation books in games/packs/Any/:
//   1. Maelstrom VTT User and GM Guide.kpack        (forPlayers: true,  autoLoad: true)
//   2. Maelstrom VTT Module and Creator Manual.kpack (forPlayers: false, autoLoad: true)
// Both books use ruleset "Any" and autoLoad: true so they load automatically in every
// campaign and every ruleset (including Worldbuilding) and are also accessible in one
// click from the System -> Guides & Help menu and the top bar's "?" button.
//
// Run: node scripts/build-doc-packs.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { zipSync, strToU8, unzipSync, strFromU8 } from "fflate";
import assert from "node:assert/strict";
import sharp from "sharp";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const wikiDir = path.join(root, "docs", "wiki");
const shotsDir = path.join(root, "docs", "screenshots");
const coversDir = path.join(wikiDir, "covers");
const outDir = path.join(root, "games", "packs", "Any");
const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;

const USER_GUIDE_NAME = "Maelstrom VTT User and GM Guide";
const CREATOR_MANUAL_NAME = "Maelstrom VTT Module and Creator Manual";

const BOOKS = [
  {
    name: USER_GUIDE_NAME,
    title: "Maelstrom VTT — User & GM Guide",
    order: "01",
    forPlayers: true,
    coverSrc: path.join(coversDir, "user-guide-cover.webp"),
    chapters: [
      {
        name: "Getting Started",
        sections: [
          { name: "Welcome & Overview", files: ["index.md", "quickstart.md", "tutorials.md"] },
          { name: "Installing, Joining & Hosting", files: ["installing-and-updates.md", "players-joining.md", "hosting-and-inviting.md", "campaigns-and-backups.md"] },
        ],
      },
      {
        name: "Maps, Vision & Combat",
        sections: [
          { name: "Maps, Tokens & Lighting", files: ["maps-and-scenes.md", "tokens-vision-and-lighting.md"] },
          { name: "Combat, Targeting & Effects", files: ["combat-tracker.md", "targeting-and-effects.md"] },
        ],
      },
      {
        name: "Characters, Dice & Play",
        sections: [
          { name: "Sheets, Dice & Supported Games", files: ["character-sheets-and-wizards.md", "dice-and-chat.md", "games.md"] },
          { name: "Books, Story, Bookkeeping & Sound", files: ["records-books-and-packs.md", "story-notes-and-handouts.md", "bookkeeping-and-rest.md", "sound-and-music.md"] },
        ],
      },
      {
        name: "Settings, Shortcuts & Help",
        sections: [
          { name: "Settings, System & Reference", files: ["settings.md", "keyboard-and-mouse.md", "troubleshooting-and-faq.md", "release-notes.md"] },
        ],
      },
    ],
  },
  {
    name: CREATOR_MANUAL_NAME,
    title: "Maelstrom VTT — Module, Rulebook & Creator Manual",
    order: "02",
    forPlayers: false,
    coverSrc: path.join(coversDir, "creator-manual-cover.webp"),
    chapters: [
      {
        name: "Creating Modules & Maps In-App",
        sections: [
          { name: "DM Manual & Map Studio", files: ["making-your-own-module.md", "map-studio.md"] },
        ],
      },
      {
        name: "Authoring Books & Custom Rulesets",
        sections: [
          { name: "Creator Guide & Pack Format", files: ["creator-guide.md", "books-and-modules-guide.md"] },
          { name: "Custom Ruleset Packs (game.json)", files: ["building-a-ruleset.md", "pack-dice-and-characters.md", "ruleset-reference.md"] },
        ],
      },
      {
        name: "Assets, Themes & AI Agents",
        sections: [
          { name: "Dice, Sound, Art, Themes & AI Tools", files: ["dice-sound-art-and-theming.md", "ai-agent-tools.md"] },
        ],
      },
    ],
  },
];

// Build a lookup from wiki filename -> { bookName, pageKey, title } so every internal
// markdown link resolves as a live Book Reader link (even across the two manuals!).
const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const pageIdFor = (file) => `p_${file.replace(/\.md$/i, "").replace(/[^a-z0-9]+/gi, "_").toLowerCase()}`;

const fileLookup = new Map();
for (const book of BOOKS) {
  for (const ch of book.chapters) {
    for (const sec of ch.sections) {
      for (const file of sec.files) {
        const full = path.join(wikiDir, file);
        if (!fs.existsSync(full)) continue;
        const raw = fs.readFileSync(full, "utf8");
        const title = /^#\s+(.+)$/m.exec(raw)?.[1]?.trim() || file.replace(/\.md$/, "");
        fileLookup.set(file, { bookName: book.name, pageId: pageIdFor(file), title });
      }
    }
  }
}

const escXml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function renderInline(tokens, currentBook) {
  if (!Array.isArray(tokens)) return "";
  let out = "";
  for (const tok of tokens) {
    if (tok.type === "text") {
      out += tok.tokens ? renderInline(tok.tokens, currentBook) : escXml(tok.text);
    } else if (tok.type === "strong") {
      out += `<b>${renderInline(tok.tokens, currentBook)}</b>`;
    } else if (tok.type === "em") {
      out += `<i>${renderInline(tok.tokens, currentBook)}</i>`;
    } else if (tok.type === "codespan") {
      out += `<code>${escXml(tok.text)}</code>`;
    } else if (tok.type === "br") {
      out += "<br/>";
    } else if (tok.type === "escape") {
      out += escXml(tok.text);
    } else if (tok.type === "del") {
      out += renderInline(tok.tokens, currentBook);
    } else if (tok.type === "link") {
      const label = renderInline(tok.tokens, currentBook) || escXml(tok.text || tok.href);
      const href = String(tok.href || "").trim();
      if (/^https?:\/\//i.test(href)) {
        out += `<link class="url" recordname="${escXml(href)}">${label}</link>`;
      } else {
        const cleanFile = path.basename(href.split("#")[0]);
        const target = fileLookup.get(cleanFile);
        if (target) {
          const rec = `reference.refmanualdata.${target.pageId}@${target.bookName}`;
          out += `<link class="reference_manualtextwide" recordname="${escXml(rec)}">${label}</link>`;
        } else {
          out += `<b>${label}</b>`;
        }
      }
    } else if (tok.type === "image") {
      // Inline image handled at block level when standalone; fallback to caption text
      out += escXml(tok.text || "");
    } else if (tok.raw) {
      out += escXml(tok.raw);
    }
  }
  return out;
}

function renderList(token, currentBook) {
  const items = token.items.map((item) => {
    const parts = [];
    for (const sub of item.tokens || []) {
      if (sub.type === "text") parts.push(sub.tokens ? renderInline(sub.tokens, currentBook) : escXml(sub.text));
      else if (sub.type === "paragraph") parts.push(renderInline(sub.tokens, currentBook));
      else if (sub.type === "list") parts.push(renderList(sub, currentBook));
      else if (sub.type === "code") parts.push(`<code>${escXml(sub.text)}</code>`);
      else if (sub.raw) parts.push(escXml(sub.raw.trim()));
    }
    return `<li>${parts.join(" ")}</li>`;
  });
  return `<list>${items.join("")}</list>`;
}

function renderTable(token, currentBook) {
  const headCells = (token.header || []).map((cell) => `<td><b>${renderInline(cell.tokens, currentBook)}</b></td>`).join("");
  const bodyRows = (token.rows || [])
    .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell.tokens, currentBook)}</td>`).join("")}</tr>`)
    .join("");
  return `<table><tr>${headCells}</tr>${bodyRows}</table>`;
}

function mdToBlocks(md, bookName, usedShots) {
  const tokens = marked.lexer(md, { gfm: true });
  const blocks = {};
  let order = 0;
  let xmlBuf = "";

  const flushText = () => {
    const trimmed = xmlBuf.trim();
    if (!trimmed) {
      xmlBuf = "";
      return;
    }
    order++;
    const key = `id-${String(order).padStart(5, "0")}`;
    blocks[key] = { blocktype: "singletext", order, text: trimmed };
    xmlBuf = "";
  };

  for (const tok of tokens) {
    if (tok.type === "space" || tok.type === "hr") continue;
    // Skip top-level H1 (it's already the page title)
    if (tok.type === "heading" && tok.depth === 1) continue;
    if (tok.type === "heading") {
      xmlBuf += `<h>${renderInline(tok.tokens, bookName)}</h>`;
      continue;
    }
    // Standalone screenshot paragraph -> dedicated Book Reader image block
    if (tok.type === "paragraph" && tok.tokens?.length === 1 && tok.tokens[0].type === "image") {
      const img = tok.tokens[0];
      const fileName = path.basename(String(img.href || ""));
      const srcPath = path.join(shotsDir, fileName);
      if (fileName && fs.existsSync(srcPath)) {
        flushText();
        const zipImg = `images/${fileName.replace(/\.[^.]+$/, ".webp")}`;
        usedShots.set(zipImg, srcPath);
        order++;
        const key = `id-${String(order).padStart(5, "0")}`;
        blocks[key] = {
          blocktype: "image",
          order,
          caption: String(img.text || ""),
          align: "center",
          scale: 100,
          image: { layers: { layer: { bitmap: zipImg } } },
        };
        continue;
      }
    }
    if (tok.type === "paragraph") {
      const inner = renderInline(tok.tokens, bookName).trim();
      if (inner) xmlBuf += `<p>${inner}</p>`;
      continue;
    }
    if (tok.type === "blockquote") {
      const innerParts = [];
      for (const sub of tok.tokens || []) {
        if (sub.type === "paragraph") innerParts.push(renderInline(sub.tokens, bookName));
        else if (sub.type === "list") innerParts.push(renderList(sub, bookName));
        else if (sub.raw) innerParts.push(escXml(sub.raw.trim()));
      }
      if (innerParts.length) xmlBuf += `<frame>${innerParts.join("<br/>")}</frame>`;
      continue;
    }
    if (tok.type === "list") {
      xmlBuf += renderList(tok, bookName);
      continue;
    }
    if (tok.type === "table") {
      xmlBuf += renderTable(tok, bookName);
      continue;
    }
    if (tok.type === "code") {
      xmlBuf += `<pre><code>${escXml(tok.text)}</code></pre>`;
      continue;
    }
  }
  flushText();
  return blocks;
}

async function buildBook(spec) {
  const bookSlug = slug(spec.name);
  const records = [];
  const usedShots = new Map();
  const chaptersObj = {};
  let pageCount = 0;

  spec.chapters.forEach((ch, ci) => {
    const chKey = `chapter_${String(ci).padStart(3, "0")}`;
    const subchapters = {};
    ch.sections.forEach((sec, si) => {
      const secKey = `sub_${String(si).padStart(3, "0")}`;
      const refpages = {};
      sec.files.forEach((file, pi) => {
        const full = path.join(wikiDir, file);
        if (!fs.existsSync(full)) return;
        const raw = fs.readFileSync(full, "utf8");
        const info = fileLookup.get(file);
        const pageId = info.pageId;
        const pageKey = `page_${String(pi).padStart(3, "0")}`;
        const blocks = mdToBlocks(raw, spec.name, usedShots);
        const keywords = [info.title, ch.name, sec.name, file.replace(/\.md$/, "").replace(/-/g, " ")].join(" ").toLowerCase();

        refpages[pageKey] = {
          name: info.title,
          keywords,
          listlink: {
            class: "reference_manualtextwide",
            recordname: `reference.refmanualdata.${pageId}@${spec.name}`,
          },
        };
        records.push({
          id: `${bookSlug}:reference.refmanualdata.${pageId}`,
          type: "refpage",
          name: info.title,
          visibility: spec.forPlayers ? "all" : "gm",
          source: spec.name,
          data: {
            name: info.title,
            fgPath: `reference.refmanualdata.${pageId}@${spec.name}`,
            keywords,
            blocks,
          },
        });
        pageCount++;
      });
      subchapters[secKey] = { name: sec.name, refpages };
    });
    chaptersObj[chKey] = { name: ch.name, subchapters };
  });

  records.unshift({
    id: `${bookSlug}:reference.refmanualindex`,
    type: "refindex",
    name: "refmanualindex",
    visibility: spec.forPlayers ? "all" : "gm",
    source: spec.name,
    data: {
      fgPath: `reference.refmanualindex@${spec.name}`,
      chapters: chaptersObj,
    },
  });

  const zipFiles = {};
  const pictures = [];

  // Cover & 256px square thumbnail
  const coverBytes = new Uint8Array(fs.readFileSync(spec.coverSrc));
  const thumbBytes = new Uint8Array(
    await sharp(spec.coverSrc).resize(256, 256, { fit: "cover", position: "center" }).webp({ quality: 82 }).toBuffer(),
  );
  zipFiles["images/cover.webp"] = [coverBytes, { level: 0 }];
  zipFiles["thumbnail.webp"] = [thumbBytes, { level: 0 }];
  pictures.push("images/cover.webp", "thumbnail.webp");

  // Screenshots (resized to max 1100px wide WebP so packs stay nimble)
  for (const [zipImg, srcPath] of usedShots) {
    const imgBytes = new Uint8Array(
      await sharp(srcPath).resize({ width: 1100, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
    );
    zipFiles[zipImg] = [imgBytes, { level: 0 }];
    pictures.push(zipImg);
  }

  const manifest = {
    format: "kraken-pack",
    version: 3,
    name: spec.name,
    title: spec.title,
    ruleset: "Any",
    kind: "tools",
    group: "Maelstrom Documentation",
    order: spec.order,
    thumbnail: "thumbnail.webp",
    cover: "images/cover.webp",
    category: "Documentation",
    author: "Maelstrom VTT",
    hasBook: true,
    hasStory: false,
    forPlayers: spec.forPlayers,
    autoLoad: true,
    records: records.length,
    contents: { pages: pageCount },
    pictures,
    made: new Date().toISOString(),
    from: { kind: "wiki-docs", version },
  };

  zipFiles["kraken-pack.json"] = strToU8(JSON.stringify(manifest, null, 2));
  zipFiles["records.json"] = strToU8(JSON.stringify(records));

  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${spec.name}.kpack`);
  if (process.argv[2] === "--check") {
    const saved = unzipSync(fs.readFileSync(outFile));
    const current = JSON.parse(strFromU8(saved["kraken-pack.json"]));
    // Build timestamps may differ even when the wiki and the books agree.
    assert.deepEqual({ ...current, made: manifest.made }, manifest, "Stale metadata for " + spec.name);
    assert.deepEqual(Object.keys(saved).sort(), Object.keys(zipFiles).sort(), spec.name);
    for (const [key, value] of Object.entries(zipFiles)) {
      if (key === "kraken-pack.json") continue;
      const data = Array.isArray(value) ? value[0] : value;
      assert.ok(Buffer.from(saved[key]).equals(data), "Stale " + key + " in " + spec.name + ". Run npm run docs:build.");
    }
    console.log("Checked " + spec.name + " (" + pageCount + " pages).");
    return;
  }
  const zipped = zipSync(zipFiles, { level: 6 });
  fs.writeFileSync(outFile, zipped);
  console.log(`packed ${path.basename(outFile)}: ${pageCount} pages, ${pictures.length} pictures, ${(zipped.length / 1e6).toFixed(2)} MB (Any, autoLoad)`);
}

for (const spec of BOOKS) {
  await buildBook(spec);
}
