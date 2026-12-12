import { useEffect, useState } from "react";
import type { QuickSlot, Session } from "../../session/useSession";
import { useWindows } from "../../ui/Windows";
import { slotDrag } from "../../ui/linkDrag";
import { useBookWindows } from "./useBookWindows";

// A hit of the search inside books (electron/bookSearch.cjs): a page, a record (a story entry too) or a picture, with
// a few words around the match (at, length: where it is in them; -1 when only the name matched).
type BookFindHit = { book: string; bookTitle: string; kind: "page" | "record" | "picture"; page?: string; path?: string; file?: string; type: string; name: string; match: "name" | "text"; snippet: string; at: number; length: number };
export function BookFindHits({ session, query }: { session: Session; query: string }) {
  const { openBook, openRecord, openPicture } = useBookWindows();
  const windows = useWindows();
  const [found, setFound] = useState<{ query: string; total: number; results: BookFindHit[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = query.trim();
  // Asked a moment after the typing stops; a slower answer for words no longer wanted is dropped.
  useEffect(() => {
    if (wanted.length < 2) {
      setFound(null);
      return;
    }
    let wantedStill = true;
    const timer = setTimeout(() => {
      session
        .bookFetch<{ query: string; total: number; results: BookFindHit[] }>("find", { q: wanted })
        .then((answer) => {
          if (!wantedStill) return;
          setFound(answer);
          setFailed(false);
        })
        .catch(() => wantedStill && setFailed(true));
    }, 250);
    return () => {
      wantedStill = false;
      clearTimeout(timer);
    };
  }, [wanted, session.bookFetch, session.bookShelf.active.join("|"), session.bookShelf.shared.join("|")]);
  const open = (hit: BookFindHit) => {
    if (hit.kind === "page" && hit.page) openBook(hit.book, hit.bookTitle, hit.page);
    // An adventure's story entry opens as the Library opens it (the GM's Story window); any other record, its window.
    else if (hit.kind === "record" && hit.path && hit.type === "encounter" && session.role === "dm") windows.open("story", hit.name, hit.path);
    else if (hit.kind === "record" && hit.path) openRecord(hit.book, hit.path, hit.name);
    else if (hit.kind === "picture" && hit.file) openPicture({ book: hit.book, file: hit.file, name: hit.name });
  };
  const slotOf = (hit: BookFindHit): QuickSlot =>
    hit.kind === "page" ? { kind: "book", book: hit.book, page: hit.page, label: hit.name } : hit.kind === "picture" ? { kind: "picture", book: hit.book, file: hit.file ?? "", label: hit.name } : { kind: "record", record: `${hit.book}|${hit.path ?? ""}`, label: hit.name };
  const KIND_WORD: Record<BookFindHit["kind"], string> = { page: "Page", record: "Record", picture: "Picture" };
  return (
    <div className="books-find" aria-live="polite">
      {wanted.length < 2 ? <p className="hint">Type two letters or more to search the words of every book{session.role === "dm" ? " active in this campaign" : " open to you"}.</p> : null}
      {failed ? <p className="hint">The books could not be searched.</p> : null}
      {wanted.length >= 2 && !found && !failed ? <p className="hint">Searching the books…</p> : null}
      {wanted.length >= 2 && found ? (
        found.results.length ? (
          <>
            {found.total > found.results.length ? <p className="hint">The first {found.results.length} of {found.total}: more words narrow it.</p> : null}
            <ul className="book-text-hits books-find-hits" aria-label="Found inside the books">
              {found.results.map((hit) => (
                <li key={`${hit.book}|${hit.kind}|${hit.page ?? hit.path ?? hit.file}`}>
                  <button type="button" className="book-page-link" data-find-kind={hit.kind} onClick={() => open(hit)} {...slotDrag(slotOf(hit))}>
                    <b>{hit.name || KIND_WORD[hit.kind]}</b>
                    <small className="books-find-where">
                      {hit.bookTitle} · {hit.kind === "record" ? hit.type || KIND_WORD.record : KIND_WORD[hit.kind]}
                    </small>
                    {hit.snippet ? (
                      <small className="books-find-snippet">
                        {hit.at >= 0 ? (
                          <>
                            {hit.snippet.slice(0, hit.at)}
                            <mark>{hit.snippet.slice(hit.at, hit.at + hit.length)}</mark>
                            {hit.snippet.slice(hit.at + hit.length)}
                          </>
                        ) : (
                          hit.snippet
                        )}
                      </small>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="hint">No book holds those words.</p>
        )
      ) : null}
    </div>
  );
}
