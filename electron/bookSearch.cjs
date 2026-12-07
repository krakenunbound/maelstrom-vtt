// The search inside every active book: each book's pages and records as plain words (books.cjs textEntries), folded
// once (lower case, accents off) and kept per book until its file changes. A search reads only the books it is given
// (the seat's: tableServer.cjs passes those it may read), a book at a time with a pause between, so the table never
// waits; hits are ranked (a name before words in the text) and cut to a limit, each with a few words around it.

// One character folded to one character (so a folded text's places are its words' places): accents off, lower case.
const folded = new Map();
function foldChar(char) {
  let done = folded.get(char);
  if (done === undefined) {
    const plain = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    done = plain.length === 1 ? plain : plain.length ? plain[0] : char;
    folded.set(char, done);
  }
  return done;
}
function fold(text) {
  return String(text ?? "")
    .normalize("NFC")
    .replace(/[^\x00-\x7f]/g, foldChar)
    .toLowerCase();
}

const SNIPPET_BEFORE = 50;
const SNIPPET_AFTER = 90;
// A few words around a match (at, length: in the text), cut at spaces; at and length again in the snippet.
function snippetOf(text, at, length) {
  if (at < 0) {
    const cut = text.length > SNIPPET_AFTER + SNIPPET_BEFORE ? text.lastIndexOf(" ", SNIPPET_AFTER + SNIPPET_BEFORE) : text.length;
    const end = cut > 0 ? cut : Math.min(text.length, SNIPPET_AFTER + SNIPPET_BEFORE);
    return { snippet: `${text.slice(0, end)}${end < text.length ? "…" : ""}`, at: -1, length: 0 };
  }
  let start = Math.max(0, at - SNIPPET_BEFORE);
  if (start > 0) {
    const space = text.indexOf(" ", start);
    if (space >= 0 && space < at) start = space + 1;
  }
  let end = Math.min(text.length, at + length + SNIPPET_AFTER);
  if (end < text.length) {
    const space = text.lastIndexOf(" ", end);
    if (space > at + length) end = space;
  }
  const before = start > 0 ? "…" : "";
  return { snippet: `${before}${text.slice(start, end)}${end < text.length ? "…" : ""}`, at: at - start + before.length, length };
}

const MAX_KEPT_BOOKS = 16;
const KIND_ORDER = { page: 0, record: 1, picture: 2 };
const NUMERIC_COMPARE = new Intl.Collator(undefined, { numeric: true }).compare;

function compareHits(a, b) {
  return (
    a.rank - b.rank ||
    KIND_ORDER[a.entry.kind] - KIND_ORDER[b.entry.kind] ||
    b.count - a.count ||
    NUMERIC_COMPARE(a.entry.name, b.entry.name) ||
    a.seq - b.seq
  );
}

function createBookSearch(shelf) {
  const kept = new Map(); // book id -> { stamp, title, entries (with folded name and text) } (LRU capped)
  const building = new Map();
  const withFolds = (entry) => {
    const name = String(entry.name ?? "").normalize("NFC");
    const text = String(entry.text ?? "").normalize("NFC");
    return { ...entry, name, text, foldedName: fold(name), foldedText: fold(text) };
  };
  // A book's index: kept, or read again when its file changed.
  function indexOf(id) {
    const stamp = shelf.stampOf(id);
    const have = kept.get(id);
    if (have && have.stamp === stamp) {
      kept.delete(id);
      kept.set(id, have);
      return have;
    }
    const read = shelf.textEntries(id);
    const index = { stamp: read.stamp ?? stamp, title: read.title, entries: read.entries.map(withFolds) };
    kept.delete(id);
    kept.set(id, index);
    while (kept.size > MAX_KEPT_BOOKS) kept.delete(kept.keys().next().value);
    return index;
  }
  // The index after a pause (another seat's message is answered first); one build at a time per book.
  function indexLater(id) {
    if (building.has(id)) return building.get(id);
    const done = new Promise((resolve, reject) =>
      setImmediate(() => {
        try {
          resolve(indexOf(id));
        } catch (error) {
          reject(error);
        }
      }),
    ).finally(() => building.delete(id));
    building.set(id, done);
    return done;
  }
  // ids: the books to search (only those the seat may read). edited(id): the pages the GM changed in that book,
  // page id -> { name, text } (plain words), read instead of the book's own. A query of fewer than two letters finds nothing.
  async function search(ids, query, { limit = 50, edited = null } = {}) {
    const wanted = fold(String(query ?? "").replace(/\s+/g, " ").trim()).slice(0, 80);
    if (wanted.length < 2) return { query: String(query ?? ""), total: 0, results: [] };
    const cap = Math.max(1, Math.min(200, Number(limit) || 50));
    const top = [];
    let total = 0;
    for (const id of ids) {
      let index;
      try {
        index = await indexLater(id);
      } catch {
        continue;
      }
      const changed = edited?.(id) ?? null;
      const entries = changed?.size ? [...index.entries.filter((entry) => !(entry.kind === "page" && changed.has(entry.page))), ...[...changed].map(([page, words]) => withFolds({ kind: "page", page, type: "page", name: words.name, text: words.text }))] : index.entries;
      for (const entry of entries) {
        const inName = entry.foldedName.indexOf(wanted);
        const inText = entry.foldedText.indexOf(wanted);
        if (inName < 0 && inText < 0) continue;
        const rank = inName < 0 ? 3 : entry.foldedName === wanted ? 0 : inName === 0 ? 1 : 2;
        let count = 0;
        for (let at = inText; at >= 0 && count < 20; at = entry.foldedText.indexOf(wanted, at + wanted.length)) count++;
        const hit = { id, title: index.title, entry, rank, count, inText, seq: total++ };
        // Maintain a bounded sorted top-K list instead of sorting all hits before slicing.
        if (top.length === cap && compareHits(hit, top[cap - 1]) >= 0) continue;
        let lo = 0;
        let hi = top.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (compareHits(hit, top[mid]) < 0) hi = mid;
          else lo = mid + 1;
        }
        top.splice(lo, 0, hit);
        if (top.length > cap) top.pop();
      }
    }
    const results = top.map(({ id, title, entry, rank, inText }) => ({
      book: id,
      bookTitle: title,
      kind: entry.kind,
      ...(entry.kind === "page" ? { page: entry.page } : entry.kind === "picture" ? { file: entry.file } : { path: entry.path }),
      type: entry.type,
      name: entry.name,
      match: rank < 3 ? "name" : "text",
      ...snippetOf(entry.text, inText, wanted.length),
    }));
    return { query: String(query ?? ""), total, results };
  }
  return {
    search,
    // Forget a book's index (or every one).
    forget: (id) => (id === undefined ? kept.clear() : kept.delete(id)),
  };
}

module.exports = { createBookSearch, fold, snippetOf };
