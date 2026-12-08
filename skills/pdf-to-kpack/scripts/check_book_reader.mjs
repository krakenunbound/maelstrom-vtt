import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const [repo, artifact] = process.argv.slice(2);
if (!repo || !artifact) {
  console.error("Usage: node check_book_reader.mjs <Maelstrom checkout> <pack file>");
  process.exit(2);
}

const require = createRequire(import.meta.url);
const { createBookShelf } = require(resolve(repo, "electron/books.cjs"));
const { readPack } = require(resolve(repo, "electron/packs.cjs"));
const { records, info } = readPack(resolve(artifact));
const folder = dirname(resolve(artifact));
const shelf = createBookShelf({ folder: join(folder, "no-modules"), packsFolder: folder });
const book = shelf.list().find((item) => item.name === info.name);
assert(book?.hasBook, "The book is absent from Books.");
const contents = shelf.contents(book.id);
const entries = contents.chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages));
assert(entries.length > 0, "The book has an empty contents list.");

const pageIds = new Set(entries.map((entry) => entry.id));
assert.equal(pageIds.size, entries.length, "The contents list has duplicate page IDs.");
const pageRecords = records.filter((record) => record.type === "refpage");
if (pageRecords.length > 0 && !entries.some((e) => e.id.startsWith("~"))) {
  assert(entries.length <= pageRecords.length, "The contents list has more entries than page records.");
}

const readPictures = new Set();
const localLinks = new Set();
const crossBookLinks = new Set();
const otherPageIds = new Map();
for (const entry of entries) {
  const page = shelf.page(book.id, entry.id);
  assert(page.blocks.length, `Empty page: ${page.name}`);
  for (const block of page.blocks) {
    const html = [block.html, block.html2].filter(Boolean).join("\n");
    // Flag truly unresolved dead links, while allowing valid cross-folder external-book links (data-needs-book)
    const deadLinks = [...html.matchAll(/<span class="book-link dead"([^>]*)>/g)].filter((m) => !m[1].includes("data-needs-book="));
    assert.equal(deadLinks.length, 0, `Unresolved link on ${page.name}`);
    if (block.file && !readPictures.has(block.file)) {
      assert(shelf.picture(book.id, block.file)?.bytes.length, `Missing image: ${block.file}`);
      readPictures.add(block.file);
    }
    for (const match of html.matchAll(/data-book="([^"]+)"[^>]*data-page="([^"]+)"/g)) {
      const targetBook = match[1].replace(/&amp;/g, "&");
      const targetPage = match[2];
      if (targetBook === book.id) localLinks.add(targetPage);
      else crossBookLinks.add(`${targetBook}|${targetPage}`);
    }
  }
}
for (const id of localLinks) assert(pageIds.has(id), `Page link is absent from the book contents: ${id}`);
for (const pair of crossBookLinks) {
  const [targetBook, targetPage] = pair.split("|");
  if (!otherPageIds.has(targetBook)) {
    const other = shelf.contents(targetBook);
    otherPageIds.set(targetBook, new Set(other.chapters.flatMap((c) => c.sections.flatMap((s) => s.pages.map((p) => p.id)))));
  }
  assert(otherPageIds.get(targetBook).has(targetPage), `Cross-book page link missing: ${targetPage} in ${targetBook}`);
}

const tables = records.filter((record) => record.type === "tables" || record.type === "table");
for (const table of tables) {
  const found = shelf.record(book.id, table.data.fgPath);
  assert(found?.data?.tablerows, `Unresolved rollable table: ${table.name}`);
}

console.log(`Maelstrom Books read ${entries.length} pages, ${readPictures.size} images, ${localLinks.size} local + ${crossBookLinks.size} cross-book page links, and ${tables.length} rollable tables.`);
