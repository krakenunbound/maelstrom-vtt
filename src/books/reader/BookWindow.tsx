import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { BookContents, BookSoundRef, QuickSlot, Session, SoundLibrary } from "../../session/useSession";
import { linkOfRecordname } from "../../../shared/text/formatted.mjs";
import { Icon } from "../../ui/icons";
import { sound } from "../../sound/soundEngine";
import { slotDrag } from "../../ui/linkDrag";
import { useOpenLink } from "../../ui/useOpenLink";
import { useReadAloudFrames } from "../readAloud";
import { BookPages, PAGE_TEMPLATES } from "../BookPages";
import { BookContentsEditor } from "../BookContents";
import { useWindows } from "../../ui/Windows";
import { useBookWindows, startAt, jumpListeners } from "./useBookWindows";
import { usePictureActions, spotOf } from "./pictures";
import { useContextMenu } from "./useContextMenu";
import { NO_SOUNDS, startBookLinkDrag } from "./bookLinks";
import { matchSound, SOUND_DRAG, BookSound, stopForTable, playForTable, ShareButton } from "./bookSounds";

export function BookWindow({ session, book }: { session: Session; book: string }) {
  const gm = session.role === "dm";
  const isCampaignBook = book === "__campaign__";
  const windows = useWindows();
  const { openBook, openPage, openPicture, openRecord, openItems, openSpells } = useBookWindows();
  const openLink = useOpenLink(session);
  const actions = usePictureActions(session);
  const menu = useContextMenu();
  const [contents, setContents] = useState<BookContents | null>(null);
  const [error, setError] = useState("");
  const [pageId, setPageId] = useState(startAt.get(book) ?? "");
  // The page being read now (the section's pages scroll as one; the contents follow it), and a jump asked for.
  const [reading, setReading] = useState("");
  const [jump, setJump] = useState(0);
  // FG's back after a link: the pages left, the newest last.
  const [history, setHistory] = useState<string[]>([]);
  const goTo = (id: string, remember = true) => {
    const from = reading || pageId;
    if (remember && from && from !== id) setHistory((list) => [...list.slice(-49), from]);
    const sameSection = sectionPages.some((item) => item.id === id);
    if (!sameSection && body.current) body.current.scrollTop = 0;
    setPageId(id);
    setReading(id);
    setJump((n) => n + 1);
  };
  const goBack = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory((list) => list.slice(0, -1));
    goTo(last, false);
  };
  // The words of every page searched (FG finds names and keywords; this reads the pages too).
  const [textHits, setTextHits] = useState<{ page: string; name: string; snippet: string }[] | null>(null);
  const [view, setView] = useState<"book" | "pictures">("book");
  // The contents' lock (the GM's): open, its chapters, sections and pages are changed in place.
  const [tocOpen, setTocOpen] = useState(isCampaignBook);
  const autoOpenedToc = useRef(false);
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const [library, setLibrary] = useState<SoundLibrary | null>(null);
  const [soundDrop, setSoundDrop] = useState(false);
  useEffect(() => {
    if (gm) session.soundList().then(setLibrary).catch(() => setLibrary(null));
  }, [gm]);
  // The page an element is in (the section's pages are on one scroll).
  const pageOfElement = (element: Element | null) => (element?.closest("[data-book-page]") as HTMLElement | null)?.dataset.bookPage ?? pageId;
  const soundsOf = (id: string) => session.bookSounds[`${book}|${id}`] ?? NO_SOUNDS;
  // A sound link's sound: the one the GM dropped on it, else Kraken's of that kind and name.
  const linkSound = (link: HTMLElement): BookSoundRef | null => {
    const key = link.dataset.soundKey ?? "";
    const bound = soundsOf(pageOfElement(link)).links[key];
    if (bound) return bound;
    const kind = link.dataset.soundKind ?? "sfx";
    const found = library ? matchSound(link.dataset.soundName ?? link.textContent ?? "", kind, library.groups) : "";
    return found ? { sound: found, kind, label: found.split("/").pop() ?? found } : null;
  };
  // Show on each sound link what it plays (or that it has no sound yet).
  useEffect(() => {
    for (const link of body.current?.querySelectorAll<HTMLElement>("a.book-link.sound") ?? []) {
      const ref = gm ? linkSound(link) : null;
      link.classList.toggle("bound", Boolean(ref));
      link.classList.toggle("none", gm && !ref);
      link.title = !gm ? "" : ref ? `Plays ${ref.sound} for the table (drop a sound here to change it)` : "No sound yet: drop one here from the Sound window";
    }
    // Only when the pages, their sounds or the library change (not on every change at the table).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, reading, library, session.bookSounds, session.bookPageStamps, gm]);
  // A sound link that is playing shows it, and says a click stops it.
  const nowPlaying = useSyncExternalStore(sound.subscribe, sound.playingNow);
  useEffect(() => {
    if (!gm) return;
    for (const link of body.current?.querySelectorAll<HTMLElement>("a.book-link.sound.bound") ?? []) {
      const ref = linkSound(link);
      const on = Boolean(ref && sound.isPlaying(ref.sound));
      link.classList.toggle("playing", on);
      if (ref) link.title = on ? `Playing ${ref.sound}: click to stop it` : `Plays ${ref.sound} for the table (drop a sound here to change it)`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowPlaying, pageId, reading, library, session.bookSounds, session.bookPageStamps, gm]);
  // A sound dropped into a page's words: its speaker turns to a stop square while it plays, here or for the table.
  useEffect(() => {
    for (const link of body.current?.querySelectorAll<HTMLElement>("a.book-link.kraken-sound") ?? []) {
      const on = sound.isPlaying(link.dataset.soundId ?? "");
      link.classList.toggle("playing", on);
      link.title = on ? `Playing ${link.textContent ?? "it"}: click to stop it` : gm ? `Play ${link.textContent ?? "it"} for the table` : `Hear ${link.textContent ?? "it"}`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowPlaying, pageId, reading, session.bookPageStamps, gm]);
  const dropSound = (event: React.DragEvent) => {
    if (!gm || !pageId) return;
    // Dropped on a page's links block (unlocked): that block takes it.
    if ((event.target as HTMLElement).closest("[data-book-links]")) return;
    let ref: BookSoundRef;
    try {
      ref = JSON.parse(event.dataTransfer.getData(SOUND_DRAG)) as BookSoundRef;
    } catch {
      return;
    }
    event.preventDefault();
    setSoundDrop(false);
    const target = event.target as HTMLElement;
    const onPage = pageOfElement(target);
    const link = target.closest<HTMLElement>("a.book-link.sound");
    if (link?.dataset.soundKey) {
      session.setBookSound({ book, page: onPage, action: "bind", key: link.dataset.soundKey, ...ref });
      return;
    }
    const block = target.closest<HTMLElement>("[data-block]");
    session.setBookSound({ book, page: onPage, action: "add", block: block ? Number(block.dataset.block) : -1, ...ref });
  };
  const inlineSounds = (onPage: string, block: number) =>
    gm
      ? soundsOf(onPage)
          .blocks.filter((item) => item.block === block)
          .map((item) => <BookSound key={item.id} session={session} item={item} onRemove={() => session.setBookSound({ book, page: onPage, action: "remove", id: item.id })} />)
      : null;
  // A slower answer for a book or page no longer wanted is dropped (quick clicks).
  useEffect(() => {
    let wantedStill = true;
    session
      .bookFetch<BookContents>("contents", { book })
      .then((found) => {
        if (!wantedStill) return;
        setContents(found);
        const all = found.chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages));
        if (!all.length && !found.edited && !isCampaignBook) setView("pictures");
        if (isCampaignBook && gm && !all.length && !autoOpenedToc.current) {
          autoOpenedToc.current = true;
          setTocOpen(true);
        }
        // The page open stays open, unless the GM took it out of the contents.
        setPageId((current) => (current && all.some((item) => item.id === current) ? current : all[0]?.id || ""));
      })
      .catch((reason: Error) => wantedStill && setError(reason.message));
    return () => {
      wantedStill = false;
    };
  }, [book, session.bookFetch, session.bookContentsStamps[book]]);
  const changeContents = (chapters: BookContents["chapters"]) => {
    // Shown at once; the host's answer (a fresh fetch) follows.
    setContents((current) => (current ? { ...current, chapters, edited: true } : current));
    return session.editBookContents({ book, action: "set", chapters }).catch((reason: Error) => setError(reason.message));
  };
  const startCampaignChapter = async (templateId = "") => {
    const id = `new-${[...crypto.getRandomValues(new Uint8Array(4))].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
    const tpl = PAGE_TEMPLATES.find((t) => t.id === templateId);
    const pageName = tpl ? tpl.label : "New Page";
    const nextChapters = [...(contents?.chapters ?? []), { name: "Chapter 1", sections: [{ name: "", pages: [{ id, name: pageName, keywords: "" }] }] }];
    await changeContents(nextChapters);
    if (tpl) {
      await session.editBookPage({
        book,
        page: id,
        action: "set",
        name: pageName,
        blocks: tpl.make(),
      });
    }
    setView("book");
    goTo(id);
  };
  // A link from another book asks for a page here (including when this book is popped out in its own window).
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  useEffect(() => {
    const onJump = (targetBook: string, page: string) => {
      if (targetBook !== book) return;
      startAt.delete(book);
      goToRef.current(page);
      setView("book");
    };
    jumpListeners.add(onJump);
    return () => {
      jumpListeners.delete(onJump);
    };
  }, [book]);
  useEffect(() => {
    const wanted = startAt.get(book);
    if (wanted) {
      startAt.delete(book);
      goTo(wanted);
      setView("book");
    }
  });
  const pages = useMemo(() => contents?.chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages)) ?? [], [contents]);
  const here = reading || pageId;
  // Active chapter & section for the FG-style breadcrumb header and keeping the active chapter expanded.
  const activeLocation = useMemo(() => {
    for (let ci = 0; ci < (contents?.chapters.length ?? 0); ci += 1) {
      const chapter = contents!.chapters[ci];
      for (const section of chapter.sections) {
        if (section.pages.some((item) => item.id === here)) {
          return { chapterKey: `${chapter.name}-${ci}`, chapter: chapter.name, section: section.name !== chapter.name ? section.name : "" };
        }
      }
    }
    return null;
  }, [contents, here]);
  const toggleChapter = (key: string) => setCollapsedChapters((prev) => ({ ...prev, [key]: !prev[key] }));
  // The section of the page asked for: its pages are read as one scroll.
  const sectionPages = useMemo(() => {
    for (const chapter of contents?.chapters ?? []) for (const section of chapter.sections) if (section.pages.some((item) => item.id === pageId)) return section.pages;
    return [];
  }, [contents, pageId]);
  // The bottom page-turn bar sits below the whole current section, so Previous/Next step across sections cleanly
  // (never getting trapped on a short last page inside the same scroll).
  const secFirst = sectionPages.length ? pages.findIndex((item) => item.id === sectionPages[0].id) : -1;
  const secLast = sectionPages.length ? pages.findIndex((item) => item.id === sectionPages[sectionPages.length - 1].id) : -1;
  const prevPage = secFirst > 0 ? pages[secFirst - 1] : null;
  const nextPage = secLast >= 0 && secLast < pages.length - 1 ? pages[secLast + 1] : null;
  // The pages' boxed text (FG's <frame>), read aloud by the GM.
  useReadAloudFrames(body, [sectionPages, session.bookPageStamps], contents?.name);
  const wanted = search.toLowerCase();
  const fits = (item: { name: string; keywords: string }) => !wanted || `${item.name} ${item.keywords}`.toLowerCase().includes(wanted);
  const shownPicture = (picBook: string, file: string) => session.bookShelf.images.find((item) => item.book === picBook && item.file === file);
  const toggleShown = (picBook: string, file: string, name: string) => {
    const shown = shownPicture(picBook, file);
    if (shown) session.hideImage(shown.id);
    else session.showImage(picBook, file, name);
  };
  const campaignBookShared = session.bookShelf.shared.includes("__campaign__");
  // Links in a page: another page (here or in another book), or a picture.
  const follow = (event: React.MouseEvent) => {
    const link = (event.target as HTMLElement).closest("a.book-link") as HTMLAnchorElement | null;
    if (!link) return;
    event.preventDefault();
    // A web link: the browser (a new tab; on the GM's app, the system's browser).
    if (link.classList.contains("url")) {
      if (/^https?:\/\//i.test(link.href)) window.open(link.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (link.classList.contains("sound")) {
      const ref = gm ? linkSound(link) : null;
      if (ref) {
        if (sound.isPlaying(ref.sound)) stopForTable(session, ref);
        else playForTable(session, ref);
      }
      return;
    }
    const target = link.dataset;
    // A Maelstrom link dropped on the page: what it links to opens.
    if (target.kraken) {
      const dropped = linkOfRecordname(target.kraken) as QuickSlot | null;
      if (dropped) openLink(dropped);
      return;
    }
    if (target.items) {
      openItems(target.items);
      return;
    }
    if (target.spells) {
      openSpells(target.spells);
      return;
    }
    if (target.page && target.book === book) {
      goTo(target.page);
      setView("book");
    } else if (target.page && target.book) openBook(target.book, target.book, target.page);
    else if (target.file && target.book) openPicture({ book: target.book, file: target.file, name: target.name || link.textContent || "Picture" }, spotOf(target.at));
    else if (target.record && target.book) openRecord(target.book, target.record, target.name || link.textContent || "Record");
  };
  if (error && !contents) return <p className="hint">{error}</p>;
  if (!contents) return <p className="hint">Opening the book…</p>;
  return (
    <div className="book-window">
      <div className="book-header-bar">
        <div className="sound-tabs book-tabs" role="tablist">
          {contents.chapters.length || contents.edited || gm ? (
            <button type="button" role="tab" aria-selected={view === "book"} className={view === "book" ? "dice-chip on" : "dice-chip"} data-book-view="book" onClick={() => setView("book")}>
              Book
            </button>
          ) : null}
          <button type="button" role="tab" aria-selected={view === "pictures"} className={view === "pictures" ? "dice-chip on" : "dice-chip"} data-book-view="pictures" onClick={() => setView("pictures")}>
            Images &amp; Maps <small>{contents.pictures.length}</small>
          </button>
          {gm && view === "book" ? (
            <button
              type="button"
              className={tocOpen ? "book-tool on book-toc-lock" : "book-tool book-toc-lock"}
              data-action="contents-lock"
              aria-pressed={tocOpen}
              title={tocOpen ? "Unlocked: add, rename, move and take out pages, sections and chapters. Click to lock the contents." : "Locked. Click to unlock the contents and change them."}
              aria-label={tocOpen ? "Lock the contents" : "Unlock the contents"}
              onClick={() => setTocOpen(!tocOpen)}
            >
              <Icon name={tocOpen ? "unlock" : "lock"} size={14} />
            </button>
          ) : null}
          {gm && isCampaignBook ? (
            <>
              <button
                type="button"
                className={campaignBookShared ? "dice-chip on" : "dice-chip"}
                data-action="campaign-book-share"
                title={campaignBookShared ? "Shared with players — click to make GM-only" : "Share this Campaign Book with players"}
                onClick={() => session.shareBook("__campaign__", !campaignBookShared)}
              >
                <Icon name="share" size={13} /> {campaignBookShared ? "Shared" : "Share"}
              </button>
              <button
                type="button"
                className="dice-chip"
                data-action="campaign-book-export"
                title="Export this Campaign Book and campaign records as a .kpack module (/export)"
                onClick={() => windows.open("export", "Module Export")}
              >
                <Icon name="export" size={13} /> Export .kpack
              </button>
            </>
          ) : null}
        </div>
        <div className="book-breadcrumb" aria-label="Current chapter">
          {view === "pictures" ? (
            <span>Images &amp; Maps ({contents.pictures.length})</span>
          ) : activeLocation ? (
            <>
              <strong>{activeLocation.chapter}</strong>
              {activeLocation.section ? <span className="book-breadcrumb-sep">›</span> : null}
              {activeLocation.section ? <span>{activeLocation.section}</span> : null}
            </>
          ) : null}
        </div>
        {view === "book" ? (
          <div className="book-header-nav" role="group" aria-label="Page navigation">
            <button type="button" className="book-nav-btn" disabled={!history.length} title="Back to the page you came from" aria-label="Back" onClick={goBack}>
              ↶
            </button>
            <button type="button" className="book-nav-btn" disabled={!prevPage} title={prevPage ? `Previous: ${prevPage.name}` : "No previous page"} aria-label="Previous section" onClick={() => prevPage && goTo(prevPage.id)}>
              ‹
            </button>
            <button type="button" className="book-nav-btn" disabled={!nextPage} title={nextPage ? `Next: ${nextPage.name}` : "No next page"} aria-label="Next section" onClick={() => nextPage && goTo(nextPage.id)}>
              ›
            </button>
          </div>
        ) : null}
      </div>
      <div className="book-split">
      <aside className="book-index">
        <div className="book-search-box">
          <input
            type="search"
            className="books-search"
            placeholder="Filter contents (Enter: search text)"
            aria-label="Search this book"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setTextHits(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing && search.trim().length > 1) {
                event.preventDefault();
                void session.bookFetch<{ results: { page: string; name: string; snippet: string }[] }>("search", { book, q: search.trim() }).then((found) => setTextHits(found.results)).catch(() => setTextHits([]));
              }
            }}
          />
          {/* The words of every page (Enter, or the button): the pages they are on, a few words around each. */}
          {search.trim().length > 1 ? (
            <button type="button" className="ghost book-text-search" data-action="book-text-search" title="Search the words of every page" onClick={() => void session.bookFetch<{ results: { page: string; name: string; snippet: string }[] }>("search", { book, q: search.trim() }).then((found) => setTextHits(found.results)).catch(() => setTextHits([]))}>
              Search the text
            </button>
          ) : null}
        </div>
        {textHits ? (
          <ul className="book-text-hits" aria-label="Pages with those words">
            {textHits.length ? (
              textHits.map((hit) => (
                <li key={hit.page}>
                  <button type="button" className="book-page-link" onClick={() => goTo(hit.page)}>
                    <b>{hit.name}</b>
                    <small className="hint">{hit.snippet}</small>
                  </button>
                </li>
              ))
            ) : (
              <li className="hint">No page holds those words.</li>
            )}
          </ul>
        ) : null}
        <div className="book-toc">
          {view === "book" && gm && tocOpen ? (
            <BookContentsEditor
              chapters={contents.chapters}
              here={here}
              edited={Boolean(contents.edited)}
              campaignBook={isCampaignBook}
              onChange={changeContents}
              onRevert={() => void session.editBookContents({ book, action: "revert" }).catch((reason: Error) => setError(reason.message))}
              onOpen={(id) => {
                goTo(id);
                setView("book");
              }}
            />
          ) : view === "book"
            ? contents.chapters.map((chapter, index) => {
                const sections = chapter.sections.map((section) => ({ ...section, pages: section.pages.filter(fits) })).filter((section) => section.pages.length);
                if (!sections.length) return null;
                const chapterKey = `${chapter.name}-${index}`;
                const collapsed = !wanted && Boolean(collapsedChapters[chapterKey]);
                return (
                  <div key={chapterKey} className={collapsed ? "book-chapter collapsed" : "book-chapter"}>
                    <h3>
                      <button
                        type="button"
                        className="book-chapter-toggle"
                        aria-expanded={!collapsed}
                        onClick={() => toggleChapter(chapterKey)}
                      >
                        <span className="book-chapter-caret" aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
                        <span>{chapter.name}</span>
                      </button>
                    </h3>
                    {collapsed ? null : sections.map((section, inner) => (
                      <div key={`${section.name}-${inner}`} className="book-section">
                        {section.name && section.name !== chapter.name ? <h4>{section.name}</h4> : null}
                        {section.pages.map((item) => (
                          <button key={item.id} type="button" className={item.id === here ? "book-page-link on" : "book-page-link"} aria-current={item.id === here ? "page" : undefined} data-page={item.id} onClick={() => goTo(item.id)} {...slotDrag({ kind: "book", book, page: item.id, label: item.name })}>
                            {item.name}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                );
              })
            : contents.pictures
                .filter((item) => !wanted || `${item.name} ${item.category}`.toLowerCase().includes(wanted))
                .map((item) => {
                  const picBook = item.sourceBook || book;
                  return (
                    <div key={`${picBook}|${item.file}`} className="book-picture-row">
                      <button
                        type="button"
                        className="book-page-link"
                        data-picture={item.file}
                        {...slotDrag({ kind: "picture", book: picBook, file: item.file, label: item.name })}
                        onClick={() => openPicture({ book: picBook, file: item.file, name: item.name })}
                        onContextMenu={(event) => menu.show(event, actions.items({ book: picBook, file: item.file, name: item.name }, "book"))}
                      >
                        {item.name}
                        {item.category ? <small>{item.category}</small> : null}
                      </button>
                      {gm ? <ShareButton shared={Boolean(shownPicture(picBook, item.file))} what={item.name} onClick={() => toggleShown(picBook, item.file, item.name)} /> : null}
                    </div>
                  );
                })}
        </div>
      </aside>
      <article
        className={soundDrop ? "book-page sound-drop" : "book-page"}
        ref={body}
        onClick={follow}
        onDragStart={startBookLinkDrag}
        onDragOver={(event) => {
          if (!gm || ![...event.dataTransfer.types].includes(SOUND_DRAG)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setSoundDrop(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSoundDrop(false);
        }}
        onDrop={dropSound}
      >
        {view === "pictures" ? (
          <p className="hint">Open a picture or map to see it{gm ? "; the share symbol shows it to the players, as a tab on their screens" : ""}.</p>
        ) : sectionPages.length ? (
          <>
            <BookPages
              key={sectionPages[0]?.id}
              tick={jump}
              shared={{
                session,
                book,
                gm,
                pictures: contents.pictures,
                openPicture,
                openPage: (id, name) => openPage(book, id, name),
                pictureMenu: (event, picture) => menu.show(event, actions.items(picture, "book")),
                shareButton: (picture) => <ShareButton shared={Boolean(shownPicture(picture.book || book, picture.file))} what={picture.name || "this picture"} onClick={() => toggleShown(picture.book || book, picture.file, picture.name)} />,
                inlineSounds,
              }}
              pages={sectionPages}
              focus={pageId}
              onVisible={setReading}
            />
            <nav className="book-turn">
              <button type="button" className="book-back" disabled={!history.length} aria-label="Back" title="Back to the page you came from" data-action="book-back" onClick={goBack}>
                ↶ Back
              </button>
              <button type="button" disabled={!prevPage} aria-label="Previous page" onClick={() => prevPage && goTo(prevPage.id)}>
                ‹ {prevPage ? prevPage.name : ""}
              </button>
              <button type="button" disabled={!nextPage} aria-label="Next page" onClick={() => nextPage && goTo(nextPage.id)}>
                {nextPage ? nextPage.name : ""} ›
              </button>
            </nav>
          </>
        ) : isCampaignBook && contents.chapters.length === 0 ? (
          <div className="campaign-book-welcome" data-campaign-book-empty="">
            <h2>Campaign Book</h2>
            <p className="hint">
              Build your own illustrated adventure or campaign guide from scratch. Add chapters, subchapters, pages, rich formatted text, read-aloud boxes, two-column layouts, tables, images dragged from Assets, and clickable links to encounters, NPCs, maps, parcels, and sounds.
            </p>
            {gm ? (
              <div className="campaign-book-starters">
                <button type="button" data-action="campaign-book-new-chapter" onClick={() => void startCampaignChapter()}>
                  <Icon name="plus" size={15} /> New Chapter
                </button>
                {PAGE_TEMPLATES.map((tpl) => (
                  <button key={tpl.id} type="button" className="ghost" onClick={() => void startCampaignChapter(tpl.id)}>
                    + {tpl.label}
                  </button>
                ))}
              </div>
            ) : (
              <p className="hint">No chapters have been added yet.</p>
            )}
          </div>
        ) : (
          <p className="hint">{pages.length === 0 ? "Select or add a page on the left to start writing." : "Opening the page…"}</p>
        )}
      </article>
      </div>
      {menu.element}
    </div>
  );
}
