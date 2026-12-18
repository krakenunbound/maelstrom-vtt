import { ModuleExport } from "./ModuleExport";
import { ModuleSets } from "./ModuleSets";
import { PromoteFixesModal } from "./PromoteFixesModal";
import { Fragment, useEffect, useMemo, useState } from "react";
import { shelfTree } from "../../shared/packs/organize.mjs";
import type { BookInfo, Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { slotDrag } from "../ui/linkDrag";
import { PacksPanel } from "./Packs";
import { SmartImportPanel } from "./SmartImportPanel";
import { GM } from "../ui/gmTitle";
import { useBookWindows } from "./reader/useBookWindows";
import { useWindows } from "../ui/Windows";
import { type ShelfKind } from "./reader/bookLinks";
import { BookFindHits } from "./reader/BookSearch";

export { spotOf, usePictureActions, ImagesWindow, PictureWindow } from "./reader/pictures";
export { type MenuItem, useContextMenu } from "./reader/useContextMenu";
export { matchSound } from "./reader/bookSounds";
export { useBookWindows } from "./reader/useBookWindows";
export { startBookLinkDrag } from "./reader/bookLinks";
export { BookWindow } from "./reader/BookWindow";
export { BookPageWindow } from "./reader/BookPageWindow";

export function BooksWindow({ session, onOpenAdventure, start = "books" }: { session: Session; onOpenAdventure?: () => void; start?: "books" | "activation" | "packs" | "import" }) {
  const gm = session.role === "dm";
  const windows = useWindows();
  const { openBook } = useBookWindows();
  const [list, setList] = useState<BookInfo[] | null>(null);
  const [ruleset, setRuleset] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [promoteBook, setPromoteBook] = useState<{ id: string; title: string } | null>(null);
  const playtestMode = Boolean(gm && session.options.modulePlaytest);
  // Search inside books: the words of every page and record of every book this seat may read, not only titles.
  const [inside, setInside] = useState(false);
  // Two windows, as FG's: Modules (the GM's: Activation, every module that
  // fits the ruleset, and Packs) and Books (only the campaign's active books;
  // a player, only those the GM opened to them).
  const modules = start !== "books";
  const [tab, setTab] = useState<"books" | "activation" | "import" | "packs" | "export">(start);
  // Packs and smart folder imports run in the GM's desktop host app.
  const canPack = gm && typeof window !== "undefined" && Boolean(window.kraken?.packs);
  const canImport = gm && typeof window !== "undefined" && Boolean(window.kraken?.migrate);
  const shelfKey = `${session.bookShelf.active.join("|")}/${session.bookShelf.shared.join("|")}@${session.contentAt}`;
  const loadBooks = (refresh = false) =>
    session
      .bookFetch<{ books: BookInfo[]; ruleset: string }>("list", refresh ? { refresh: "1" } : {})
      .then((result) => {
        setList(result.books);
        setRuleset(result.ruleset);
        setError("");
      })
      .catch((reason: Error) => setError(reason.message));
  useEffect(() => {
    void loadBooks(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.bookFetch, shelfKey]);
  const refreshBooks = async () => {
    setRefreshing(true);
    try {
      await window.kraken?.contentRefresh?.();
      await loadBooks(true);
    } finally {
      setRefreshing(false);
    }
  };
  const activation = gm && tab === "activation";
  const shown = useMemo(() => {
    const wanted = search.toLowerCase();
    return (list ?? []).filter((item) => (activation || (item.hasBook && (!gm || item.active))) && (!wanted || `${item.title} ${item.category} ${item.ruleset}`.toLowerCase().includes(wanted)));
  }, [list, search, activation, gm]);
  // Filed as kind > group > book > its parts (shared/packs/organize.mjs), each kind with its icon.
  const tree = useMemo(() => shelfTree(shown) as ShelfKind[], [shown]);
  // The kind opened (its books' covers), "" the kinds' tiles; a kind that no longer has books goes back to the tiles.
  const [openKind, setOpenKind] = useState("");
  // The covers straight away, no kind tiles: in Books (the campaign's active books), or a shelf of a dozen or fewer, or of one kind.
  const direct = !activation || shown.length <= 12 || tree.length === 1;
  useEffect(() => {
    if (openKind && !tree.some((kind) => kind.id === openKind)) setOpenKind("");
  }, [tree, openKind]);
  const empty = !gm
    ? GM("The GM has not shared any books yet.")
    : search
      ? "No book has that name."
      : activation
        ? "No books for this campaign's game yet: add packs (Folders, or Modules > Packs)."
        : "No books are active in this campaign yet. Make them active in Modules.";
  return (
    <div className="books-window">
      {!modules && (gm || session.bookShelf.shared.includes("__campaign__")) ? (
        <div className="books-campaign-bar">
          <button
            type="button"
            className="books-campaign-btn"
            data-action="open-campaign-book"
            title="Open or build this campaign's own illustrated Campaign Book"
            onClick={() => openBook("__campaign__", "Campaign Book")}
          >
            <Icon name="book" size={15} /> Campaign Book
          </button>
          {gm ? (
            <button
              type="button"
              className="ghost"
              data-action="books-export-module"
              title="Export your Campaign Book and campaign records as a reusable .kpack module (/export)"
              onClick={() => windows.open("export", "Module Export")}
            >
              <Icon name="export" size={14} /> Export .kpack
            </button>
          ) : null}
        </div>
      ) : null}
      {gm && modules ? (
        <div className="books-top">
          <div className="sound-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "activation"} className={tab === "activation" ? "dice-chip on" : "dice-chip"} data-books-tab="activation" onClick={() => setTab("activation")}>
              Activation
            </button>
            {canImport ? (
              <button type="button" role="tab" aria-selected={tab === "import"} className={tab === "import" ? "dice-chip on" : "dice-chip"} data-books-tab="import" title="Point at any folder or file (FG, Foundry, Roll20, UVTT, .kpack) and Maelstrom figures it out" onClick={() => setTab("import")}>
                Import
              </button>
            ) : null}
            {canPack ? (
              <button type="button" role="tab" aria-selected={tab === "packs"} className={tab === "packs" ? "dice-chip on" : "dice-chip"} data-books-tab="packs" title="Your books in Maelstrom's own files (.kpack), to use on any computer" onClick={() => setTab("packs")}>
                Packs
              </button>
            ) : null}
            <button type="button" role="tab" aria-selected={tab === "export"} className={tab === "export" ? "dice-chip on" : "dice-chip"} data-books-tab="export" title="The campaign's own records as a module another campaign makes active" onClick={() => setTab("export")}>
              Export
            </button>
          </div>
          <div className="books-top-actions">
            {tab === "activation" && canImport ? (
              <button type="button" className="ghost" data-action="books-import-open" title="Point at any folder or file — Maelstrom auto-detects and converts books, modules, maps, and campaigns" onClick={() => setTab("import")}>
                <Icon name="open" size={15} /> Import / Convert…
              </button>
            ) : null}
            {tab === "activation" && window.kraken?.openKrakenFolder ? (
              <button type="button" className="ghost" data-action="books-packs-folder" title="Open Documents/Maelstrom VTT/Packs to drop .kpack books into" onClick={() => void window.kraken?.openKrakenFolder?.("packs")}>
                <Icon name="open" size={15} /> Packs folder
              </button>
            ) : null}
            {tab === "activation" ? (
              <button type="button" className="ghost" data-action="books-refresh" disabled={refreshing} title="Re-read Documents/Maelstrom VTT/Packs for newly added books without restarting" onClick={() => void refreshBooks()}>
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
            ) : null}
            {onOpenAdventure ? (
              <button type="button" className="ghost" data-launch="adventure" title="Open a prepared map bundle (.zip, or a zip holding several) on the table. You can also drop one on the table." onClick={onOpenAdventure}>
                <Icon name="open" size={15} /> Open a map bundle…
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {gm && tab === "import" && canImport ? (
        <SmartImportPanel
          session={session}
          campaignRuleset={ruleset}
          onOpenBook={openBook}
          onDone={() => void loadBooks(true)}
        />
      ) : null}
      {gm && tab === "packs" && canPack ? <PacksPanel ruleset={ruleset} /> : null}
      {gm && tab === "export" ? <ModuleExport session={session} /> : null}
      {activation ? <ModuleSets session={session} /> : null}
      {gm && (tab === "import" || tab === "packs" || tab === "export") ? null : activation ? (
        <p className="hint books-intro" title={GM("A Player's Handbook starts open to the players. Adventures are the GM's alone: show the players their pictures and maps from the book instead.")}>
          The modules for {ruleset || "this campaign's game"}. <b>Active</b> puts a book in this campaign; <b>Players</b> lets the players read it too. {GM("Adventures stay the GM's.")}
        </p>
      ) : null}
      <div className="books-list" role="list" hidden={(gm && (tab === "import" || tab === "packs" || tab === "export")) || (inside && !modules)}>
        {error ? <p className="hint">{error}</p> : null}
        {list && shown.length === 0 ? <p className="hint">{empty}</p> : null}
        {!list && !error ? <p className="hint">Gathering the books…</p> : null}
        {/* As FG's library: the kinds as tiles; a kind opened shows its books as covers, by series; a search shows
            every book that matches, whatever its kind. */}
        {list && shown.length > 0 && !search && !openKind && !direct ? (
          <div className="books-kinds" role="list">
            {tree.map((kind) => (
              <button key={kind.id} type="button" role="listitem" className="books-kind-tile" data-kind={kind.id} title={kind.hint} onClick={() => setOpenKind(kind.id)}>
                <Icon name={kind.icon} size={40} />
                <b>{kind.label}</b>
                <small>{kind.count}</small>
              </button>
            ))}
          </div>
        ) : null}
        {list && shown.length > 0 && (search || openKind || direct) ? (
          <div className="books-shelf">
            {!search && !direct ? (
              <div className="books-shelf-top">
                <button type="button" className="books-back-btn" data-action="books-back" title="Back to all categories" onClick={() => setOpenKind("")}>
                  <span className="books-back-arrow" aria-hidden="true">&#8592;</span> Back
                </button>
                <b>{tree.find((kind) => kind.id === openKind)?.label ?? ""}</b>
              </div>
            ) : null}
            {tree
              .filter((kind) => search || direct || kind.id === openKind)
              .map((kind) => [
                // With every kind on one page (Books, a short shelf, a search): each kind under its own heading.
                search || direct ? (
                  <h3 key={`${kind.id}-head`} className="books-kind-head" data-kind={kind.id}>
                    <Icon name={kind.icon} size={18} /> {kind.label}
                  </h3>
                ) : null,
                ...kind.groups.map((group) => (
                  <section key={`${kind.id}/${group.name}`} className="books-series" data-group={group.name}>
                    {group.name ? <h4>{group.name}</h4> : null}
                    <div className="books-grid" role="list">
                      {group.books.map((book) => (
                        <Fragment key={book.item.id}>
                          {tile(book.item, false)}
                          {book.parts.map((part) => (
                            <Fragment key={part.item.id}>{tile(part.item, true)}</Fragment>
                          ))}
                        </Fragment>
                      ))}
                    </div>
                  </section>
                )),
              ])}
          </div>
        ) : null}
      </div>
      {inside && !modules ? <BookFindHits session={session} query={search} /> : null}
      <div className="books-search-row" hidden={gm && (tab === "import" || tab === "packs" || tab === "export")}>
        <input type="search" className="books-search" placeholder={inside && !modules ? "Search inside books" : "Search"} aria-label={inside && !modules ? "Search inside books" : "Search books"} value={search} onChange={(event) => setSearch(event.target.value)} />
        {!modules ? (
          <button type="button" className={inside ? "ghost books-inside on" : "ghost books-inside"} data-action="books-search-inside" aria-pressed={inside} title={inside ? "Searching inside the books (click to search their titles)" : "Search inside books: the words of every page and record"} aria-label="Search inside books" onClick={() => setInside((on) => !on)}>
            <Icon name="search" size={15} />
          </button>
        ) : null}
      </div>
      {promoteBook ? (
        <PromoteFixesModal
          session={session}
          bookId={promoteBook.id}
          bookTitle={promoteBook.title}
          onClose={() => setPromoteBook(null)}
          onDone={() => void loadBooks(true)}
        />
      ) : null}
    </div>
  );
  // A book as FG's library shows it: its cover, its title under it, and (Activation) whether it is in use.
  function tile(item: BookInfo, part: boolean) {
    const off = activation && !item.active;
    return (
      <div key={item.id} className={`books-tile${off ? " off" : ""}${part ? " part" : ""}${item.active ? " is-active" : ""}`} role="listitem">
        <button
          type="button"
          className={off ? "books-open inactive" : "books-open"}
          data-book={item.id}
          data-pack={item.pack ? "1" : undefined}
          title={off ? `${item.title}: make it active to open it (an inactive book's pages, pictures and maps are off limits)` : `${item.title}${item.author ? ` (${item.author})` : ""}${item.pack ? " · Maelstrom pack" : ""}${item.hasBook ? "" : ": no book to read, its pictures and tokens"}`}
          onClick={() => (!activation || item.active) && openBook(item.id, item.title)}
          {...(!activation || item.active ? slotDrag({ kind: "book", book: item.id, label: item.title }) : {})}
        >
          {item.cover ? <img src={`${session.bookUrl("cover", item.id)}${session.contentAt ? `&v=${session.contentAt}` : ""}`} alt="" loading="lazy" /> : <span className="books-cover-none"><Icon name="book" size={32} /></span>}
          <span className="books-tile-name">{item.title}</span>
        </button>
        {activation ? (
          <span className="books-ticks">
            <label title="Use it in this campaign">
              <input type="checkbox" checked={item.active} data-activate={item.id} onChange={(event) => session.activateBook(item.id, event.target.checked)} /> Active
            </label>
            {item.hasBook && !item.adventure ? (
              <label title={item.forPlayers ? "A players' book" : GM("The GM's book (it may hold spoilers)")}>
                <input type="checkbox" checked={item.shared} disabled={!item.active} data-players={item.id} onChange={(event) => session.shareBook(item.id, event.target.checked)} /> Players
              </label>
            ) : item.adventure ? (
              <span className="books-gm-only" title={GM("An adventure is the GM's alone; show the players its pictures and maps")}>
                {GM("GM only")}
              </span>
            ) : null}
            {playtestMode && item.active && item.pack ? (() => {
              const f = session.bookFixFlags[item.id] ?? session.bookFixFlags[item.name] ?? session.bookFixFlags[item.title];
              const count = f ? Object.values(f.maps ?? {}).reduce((s, l) => s + l.length, 0) + (f.pages?.length ?? 0) + (f.records?.length ?? 0) : 0;
              return (
                <button
                  type="button"
                  className="ghost"
                  data-promote-book={item.id}
                  title="Module Playtest Mode: review and promote structural fixes from this campaign back into this .kpack"
                  style={{ fontSize: 11, padding: "2px 6px", marginTop: 4 }}
                  onClick={() => setPromoteBook({ id: item.id, title: item.title })}
                >
                  Promote fixes{count > 0 ? ` (${count})` : "…"}
                </button>
              );
            })() : null}
          </span>
        ) : gm && item.shared ? (
          <span className="books-players" title="The players may read it (Activation)">
            Players
          </span>
        ) : null}
      </div>
    );
  }
}
