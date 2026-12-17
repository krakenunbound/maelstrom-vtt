const crypto = require("crypto");
const { prepareModule } = require("../importers/fgModule.cjs");
const { toHtml } = require("../books.cjs");
const { text, num } = require("./values.cjs");

const CAMPAIGN_BOOK = "__campaign__";

function renderStandalone(blocks) {
  return blocks.map((block) => ({
    ...block,
    ...(typeof block.text === "string" && block.kind !== "header" ? { html: toHtml(block.text, () => null) } : {}),
    ...(typeof block.text2 === "string" ? { html2: toHtml(block.text2, () => null) } : {}),
  }));
}

function createBookPages({ saved, onChange, books, clients, shelf, canRead, cleanSlot, seatOf, send, getRecords }) {
  // Book pages the GM changed (FG's reference page unlocked and edited), kept with the campaign, never in the
  // book's own file: "book|page" -> { name, blocks }. Every seat that may read the book reads the changed page.
  const BLOCK_KINDS = ["text", "twocol", "header", "picture", "textpic", "links"];
  const { sanitizeFormatted } = require("../../shared/text/formatted.mjs");
  const cleanPageBlock = (raw, index) => {
    if (!raw || typeof raw !== "object" || !BLOCK_KINDS.includes(raw.kind)) return null;
    const id = /^[\w-]{1,24}$/.test(String(raw.id ?? "")) ? String(raw.id) : `e${index}${crypto.randomBytes(3).toString("hex")}`;
    const words = (value) => sanitizeFormatted(typeof value === "string" ? value : "", 100000);
    const picture = () => ({
      file: text(raw.file, "").slice(0, 300),
      ...(text(raw.sourceBook, "") ? { sourceBook: text(raw.sourceBook, "").slice(0, 200) } : {}),
      caption: text(raw.caption, "").slice(0, 200),
      name: text(raw.name, "").slice(0, 200),
      scale: Math.min(200, Math.max(10, Math.round(num(raw.scale, 100) / 10) * 10)),
    });
    if (raw.kind === "text") return { id, kind: "text", text: words(raw.text), frame: /^[a-z0-9]{0,20}$/.test(String(raw.frame ?? "")) ? String(raw.frame ?? "") : "" };
    if (raw.kind === "twocol") return { id, kind: "twocol", text: words(raw.text), text2: words(raw.text2) };
    if (raw.kind === "header") return { id, kind: "header", text: text(raw.text, "").slice(0, 200) };
    if (raw.kind === "picture") return { id, kind: "picture", ...picture(), align: ["left", "right", "center"].includes(raw.align) ? raw.align : "center" };
    if (raw.kind === "textpic") return { id, kind: "textpic", ...picture(), side: raw.side === "left" ? "left" : "right", text: words(raw.text) };
    return { id, kind: "links", links: (Array.isArray(raw.links) ? raw.links : []).map((link) => cleanSlot(link)).filter(Boolean).slice(0, 60) };
  };
  const PAGE_ID = /^[~\w.-]{1,120}$/;
  const NEW_PAGE = /^new-[a-z0-9]{4,16}$/;
  const cleanChapters = (value, mint = false) =>
    (Array.isArray(value) ? value : []).slice(0, 200).map((chapter) => ({
      name: text(chapter?.name, "").slice(0, 200),
      sections: (Array.isArray(chapter?.sections) ? chapter.sections : []).slice(0, 300).map((section) => ({
        name: text(section?.name, "").slice(0, 200),
        pages: (Array.isArray(section?.pages) ? section.pages : [])
          .slice(0, 1000)
          .map((page) => ({ id: mint && !page?.id ? `new-${crypto.randomBytes(4).toString("hex")}` : String(page?.id ?? ""), name: text(page?.name, "").slice(0, 200) }))
          .filter((page) => PAGE_ID.test(page.id)),
      })),
    }));
  const MAX_PAGE_BLOCKS = 300;
  const bookContents = new Map(
    Object.entries(saved.bookContents && typeof saved.bookContents === "object" ? saved.bookContents : {})
      .map(([book, chapters]) => [book, cleanChapters(chapters)]),
  );
  const pagesIn = (chapters) => chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages));
  // O(1) page lookup by book -> Map<pageId, pageRef> so pageFor() and searchBook() never re-flatten contents in O(N^2).
  const pageIndexByBook = new Map();
  const rebuildPageIndex = (book, chapters) => {
    const map = new Map();
    for (const chapter of chapters ?? []) {
      for (const section of chapter.sections ?? []) {
        for (const p of section.pages ?? []) map.set(p.id, p);
      }
    }
    pageIndexByBook.set(book, map);
    return map;
  };
  for (const [book, chapters] of bookContents) rebuildPageIndex(book, chapters);
  const listedPageOf = (book, pageId) => pageIndexByBook.get(book)?.get(pageId) ?? null;
  // Never silently discard persisted edited pages on reload.
  const bookEdits = new Map(
    Object.entries(saved.bookEdits && typeof saved.bookEdits === "object" ? saved.bookEdits : {})
      .map(([key, page]) => [key, { name: text(page?.name, "").slice(0, 200), blocks: (Array.isArray(page?.blocks) ? page.blocks : []).map(cleanPageBlock).filter(Boolean) }]),
  );
  // set: the page as the GM made it (its name and blocks); revert: back to the book's own page.
  function setBookPage(change) {
    const book = text(change?.book, "").slice(0, 200);
    const page = text(change?.page, "").slice(0, 120);
    if (!book || !page) throw new Error("Which book and page?");
    const key = `${book}|${page}`;
    const listed = listedPageOf(book, page);
    // A page the GM added has no book's own page to go back to: it goes back to empty.
    if (change?.action === "revert" && NEW_PAGE.test(page)) bookEdits.set(key, { name: listed?.name ?? bookEdits.get(key)?.name ?? "", blocks: [] });
    else if (change?.action === "revert") bookEdits.delete(key);
    else if (change?.action === "set") {
      const rawBlocks = Array.isArray(change.blocks) ? change.blocks : [];
      if (rawBlocks.length > MAX_PAGE_BLOCKS) {
        throw new Error(`That page has ${rawBlocks.length} blocks (maximum is ${MAX_PAGE_BLOCKS}). Split long content across another page.`);
      }
      const blocks = rawBlocks.map(cleanPageBlock).filter(Boolean);
      const size = JSON.stringify(blocks).length;
      if (size > 900000) throw new Error("That page is too long to keep.");
      const name = text(change.name, "").slice(0, 200);
      bookEdits.set(key, { name, blocks });
      // Its new name in the contents too, when the GM changed those.
      if (listed && name && listed.name !== name) {
        listed.name = name;
        for (const [ws, client] of clients) if (client.joined && canRead(client, book)) send(ws, { type: "book-contents-edited", book });
      }
    } else throw new Error("set or revert.");
    for (const [ws, client] of clients) if (client.joined && canRead(client, book)) send(ws, { type: "book-page-edited", book, page });
    onChange("bookText");
    return { book, page, edited: bookEdits.has(key) };
  }
  // A changed page as a seat reads it: its words as HTML in its book, links to what the seat may not see left out.
  const editedPageFor = (client, book, page) => {
    const kept = bookEdits.get(`${book}|${page}`);
    if (!kept) return null;
    const seat = seatOf(client);
    const visibleLink = (link) => {
      if (client.role === "dm") return true;
      if (!["sheet", "note", "record"].includes(link.kind) || link.record.includes("|")) return true;
      const records = getRecords();
      const record = records.get(link.record);
      return Boolean(record) && records.seenBy(record, seat);
    };
    const blocks = kept.blocks.map((block) => (block.kind === "links" ? { ...block, links: block.links.filter(visibleLink) } : block));
    const rendered = book === CAMPAIGN_BOOK || !books?.render ? renderStandalone(blocks) : books.render(book, blocks);
    return { book, id: page, name: kept.name, edited: true, blocks: rendered };
  };
  // A page as a seat reads it: the GM's change, else the book's own; named as the contents name it.
  const pageFor = (client, book, page) => {
    const listed = listedPageOf(book, page);
    if (book === CAMPAIGN_BOOK) {
      const found = editedPageFor(client, book, page) ?? { book, id: page, name: listed?.name ?? "New Page", edited: true, blocks: [] };
      return listed?.name ? { ...found, name: listed.name } : found;
    }
    const found = editedPageFor(client, book, page) ?? books.page(book, page);
    return listed?.name ? { ...found, name: listed.name } : found;
  };
  // A book's contents as the GM changed them (FG's contents unlocked: pages added, renamed, moved and taken out,
  // chapters and sections too), kept with the campaign: book -> [{ name, sections: [{ name, pages: [{ id, name }] }] }].
  // A page added here is "new-..." (a page with no id is given one) and starts empty.
  // Every page of a book whose words hold the query (case aside): its id, name and the words around it.
  const searchBook = (client, book, query) => {
    const wanted = String(query ?? "").trim().toLowerCase().slice(0, 80);
    if (wanted.length < 2) return { results: [] };
    const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
    const results = [];
    for (const ref of pagesIn(contentsFor(book).chapters ?? [])) {
      const kept = bookEdits.get(`${book}|${ref.id}`);
      let blocks = null;
      if (kept) {
        blocks = kept.blocks;
      } else if (book === CAMPAIGN_BOOK) {
        blocks = [];
      } else {
        try {
          blocks = books.page(book, ref.id)?.blocks ?? [];
        } catch {
          continue;
        }
      }
      if (!blocks.length && !ref.name.toLowerCase().includes(wanted)) continue;
      const parts = [ref.name];
      for (const block of blocks) {
        if (block.text) parts.push(block.text);
        if (block.html) parts.push(block.html);
        if (block.html2) parts.push(block.html2);
        if (block.text2) parts.push(block.text2);
        if (block.caption) parts.push(block.caption);
      }
      const words = parts.map(plain).join(" ");
      const at = words.toLowerCase().indexOf(wanted);
      if (at < 0) continue;
      results.push({ page: ref.id, name: ref.name, snippet: `${at > 40 ? "…" : ""}${words.slice(Math.max(0, at - 40), at + wanted.length + 60).trim()}…` });
      if (results.length >= 40) break;
    }
    return { results };
  };
  // The words of every book the seat may read (the GM: the campaign's active books; a player: those shared with
  // them), pages and records, accents and case aside, ranked, at most 50 (electron/bookSearch.cjs). A page the GM
  // changed is searched as the seat reads it.
  const bookSearch = books?.textEntries ? require("../bookSearch.cjs").createBookSearch(books) : null;
  const findInBooks = async (client, query, limit = 50) => {
    if (!bookSearch) return { query: String(query ?? ""), total: 0, results: [] };
    const ids = [...shelf.active].filter((id) => canRead(client, id));
    for (const id of ids) {
      const file = books.file?.(id);
      if (file) await prepareModule(file);
    }
    const { plainText } = require("../books.cjs");
    const edited = (book) => {
      const found = new Map();
      for (const [key, page] of bookEdits) {
        if (!key.startsWith(`${book}|`)) continue;
        const words = page.blocks.flatMap((block) => [block.text, block.text2, block.caption]).filter((value) => typeof value === "string").map(plainText).join(" ");
        found.set(key.slice(book.length + 1), { name: page.name, text: words });
      }
      return found;
    };
    // Only the seat's books, checked again after the wait (one made inactive or unshared meanwhile is left out).
    return bookSearch.search(ids.filter((id) => shelf.active.has(id) && canRead(client, id)), query, { limit, edited });
  };
  const contentsFor = (book) => {
    if (book === CAMPAIGN_BOOK) {
      const records = getRecords();
      const pictures = records
        .list({ type: "image" })
        .filter((rec) => !rec.source && typeof rec.data?.file === "string" && rec.data.file)
        .map((rec) => ({
          name: rec.name,
          category: String(rec.data?.category ?? "Campaign"),
          file: String(rec.data.file),
          sourceBook: rec.data?.own ? "@own" : String(rec.data?.book ?? ""),
        }));
      const chapters = (bookContents.get(CAMPAIGN_BOOK) ?? []).map((chapter) => ({
        ...chapter,
        sections: chapter.sections.map((section) => ({
          ...section,
          pages: section.pages.map((page) => ({ ...page, keywords: "" })),
        })),
      }));
      return {
        id: CAMPAIGN_BOOK,
        name: "Campaign Book",
        title: "Campaign Book",
        category: "Campaign",
        ruleset: "",
        author: "",
        hasBook: true,
        hasStory: true,
        cover: "",
        active: true,
        shared: shelf.shared.has(CAMPAIGN_BOOK),
        edited: true,
        chapters,
        pictures,
        assets: [],
      };
    }
    const own = books.contents(book);
    const chapters = bookContents.get(book);
    if (!chapters) return own;
    const keywords = new Map(own.chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages)).map((page) => [page.id, page.keywords]));
    return {
      ...own,
      edited: true,
      chapters: chapters.map((chapter) => ({ ...chapter, sections: chapter.sections.map((section) => ({ ...section, pages: section.pages.map((page) => ({ ...page, keywords: keywords.get(page.id) ?? "" })) })) })),
    };
  };
  function setBookContents(change) {
    const book = text(change?.book, "").slice(0, 200);
    if (!book) throw new Error("Which book?");
    const before = pagesIn(bookContents.get(book) ?? []);
    const own = () => {
      if (book === CAMPAIGN_BOOK) return [];
      try {
        return pagesIn(books.contents(book).chapters);
      } catch {
        return [];
      }
    };
    const namesBefore = new Map((before.length ? before : own()).map((page) => [page.id, page.name]));
    let after = [];
    if (change?.action === "revert") {
      bookContents.delete(book);
      pageIndexByBook.delete(book);
    } else if (change?.action === "set") {
      const chapters = cleanChapters(change.chapters, true);
      const seen = new Set();
      for (const chapter of chapters) for (const section of chapter.sections) section.pages = section.pages.filter((page) => !seen.has(page.id) && seen.add(page.id));
      if (JSON.stringify(chapters).length > 900000) throw new Error("Those contents are too long to keep.");
      bookContents.set(book, chapters);
      rebuildPageIndex(book, chapters);
      after = pagesIn(chapters);
      // A page added here starts empty; one renamed here has its new name on the page too.
      for (const page of after) {
        const kept = bookEdits.get(`${book}|${page.id}`);
        if (kept) kept.name = page.name;
        else if (NEW_PAGE.test(page.id)) bookEdits.set(`${book}|${page.id}`, { name: page.name, blocks: [] });
      }
    } else throw new Error("set or revert.");
    // A page the GM added and took out again is gone.
    const still = new Set(after.map((page) => page.id));
    for (const page of before) if (NEW_PAGE.test(page.id) && !still.has(page.id)) bookEdits.delete(`${book}|${page.id}`);
    // A page whose name changed is read again where it is open.
    const renamed = (bookContents.has(book) ? after : own()).filter((page) => namesBefore.has(page.id) && namesBefore.get(page.id) !== page.name);
    for (const [ws, client] of clients)
      if (client.joined && canRead(client, book)) {
        send(ws, { type: "book-contents-edited", book });
        for (const page of renamed) send(ws, { type: "book-page-edited", book, page: page.id });
      }
    onChange("bookText");
    return { book, edited: bookContents.has(book), pages: after.map((page) => ({ id: page.id, name: page.name })) };
  }

  return { bookContents, bookEdits, setBookPage, pageFor, searchBook, findInBooks, contentsFor, setBookContents };
}

module.exports = { createBookPages };
