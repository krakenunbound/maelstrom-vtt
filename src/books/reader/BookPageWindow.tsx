import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { BookContents, BookSoundRef, QuickSlot, Session, SoundLibrary } from "../../session/useSession";
import { linkOfRecordname } from "../../../shared/text/formatted.mjs";
import { useWindows } from "../../ui/Windows";
import { sound } from "../../sound/soundEngine";
import { useOpenLink } from "../../ui/useOpenLink";
import { useReadAloudFrames } from "../readAloud";
import { BookPageView } from "../BookPages";
import { useBookWindows } from "./useBookWindows";
import { usePictureActions, spotOf } from "./pictures";
import { useContextMenu } from "./useContextMenu";
import { NO_SOUNDS, startBookLinkDrag } from "./bookLinks";
import { matchSound, SOUND_DRAG, BookSound, stopForTable, playForTable, ShareButton } from "./bookSounds";

// One book page in a lightweight pop-out window of its own (opened from a map pin or a page's green icon):
// fetches only this single page for instant response, with Read Aloud, links, Prev/Next and "Open in Book".
export function BookPageWindow({ session, payload }: { session: Session; payload: string }) {
  const sep = payload.indexOf("|");
  const book = sep >= 0 ? payload.slice(0, sep) : payload;
  const initialPage = sep >= 0 ? payload.slice(sep + 1) : "";
  const gm = session.role === "dm";
  const windows = useWindows();
  const { openBook, openPage, openPicture, openRecord, openItems, openSpells } = useBookWindows();
  const openLink = useOpenLink(session);
  const actions = usePictureActions(session);
  const menu = useContextMenu();
  const [pageId, setPageId] = useState(initialPage);
  const [pageName, setPageName] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [contents, setContents] = useState<BookContents | null>(null);
  const [library, setLibrary] = useState<SoundLibrary | null>(null);
  const [soundDrop, setSoundDrop] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (gm) session.soundList().then(setLibrary).catch(() => setLibrary(null));
  }, [gm]);

  // Background fetch of contents for Prev/Next, inline pictures and the "Open in Book" title (never blocks the page).
  useEffect(() => {
    let wanted = true;
    session
      .bookFetch<BookContents>("contents", { book })
      .then((found) => {
        if (wanted) setContents(found);
      })
      .catch(() => undefined);
    return () => {
      wanted = false;
    };
  }, [book, session.bookFetch, session.bookContentsStamps[book]]);

  const pages = useMemo(() => contents?.chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages)) ?? [], [contents]);
  const currentIdx = pages.findIndex((item) => item.id === pageId);
  const prevPage = currentIdx > 0 ? pages[currentIdx - 1] : null;
  const nextPage = currentIdx >= 0 && currentIdx < pages.length - 1 ? pages[currentIdx + 1] : null;
  const currentRef = (currentIdx >= 0 ? pages[currentIdx] : null) ?? { id: pageId, name: pageName || pageId, keywords: "" };

  const goTo = (id: string, remember = true) => {
    if (remember && pageId && pageId !== id) setHistory((list) => [...list.slice(-49), pageId]);
    if (body.current) body.current.scrollTop = 0;
    setPageId(id);
  };
  const goBack = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory((list) => list.slice(0, -1));
    goTo(last, false);
  };

  // Keep the window title in sync as the page loads or steps via Prev/Next (without stealing focus/z-order).
  const handleName = (name: string) => {
    setPageName(name);
    if (name) windows.setTitle(`bookpage:${payload}`, name);
  };

  const soundsOf = (id: string) => session.bookSounds[`${book}|${id}`] ?? NO_SOUNDS;
  const linkSound = (link: HTMLElement): BookSoundRef | null => {
    const key = link.dataset.soundKey ?? "";
    const bound = soundsOf(pageId).links[key];
    if (bound) return bound;
    const kind = link.dataset.soundKind ?? "sfx";
    const found = library ? matchSound(link.dataset.soundName ?? link.textContent ?? "", kind, library.groups) : "";
    return found ? { sound: found, kind, label: found.split("/").pop() ?? found } : null;
  };
  useEffect(() => {
    for (const link of body.current?.querySelectorAll<HTMLElement>("a.book-link.sound") ?? []) {
      const ref = gm ? linkSound(link) : null;
      link.classList.toggle("bound", Boolean(ref));
      link.classList.toggle("none", gm && !ref);
      link.title = !gm ? "" : ref ? `Plays ${ref.sound} for the table (drop a sound here to change it)` : "No sound yet: drop one here from the Sound window";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, pageName, library, session.bookSounds, session.bookPageStamps, gm]);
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
  }, [nowPlaying, pageId, pageName, library, session.bookSounds, session.bookPageStamps, gm]);
  useEffect(() => {
    for (const link of body.current?.querySelectorAll<HTMLElement>("a.book-link.kraken-sound") ?? []) {
      const on = sound.isPlaying(link.dataset.soundId ?? "");
      link.classList.toggle("playing", on);
      link.title = on ? `Playing ${link.textContent ?? "it"}: click to stop it` : gm ? `Play ${link.textContent ?? "it"} for the table` : `Hear ${link.textContent ?? "it"}`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowPlaying, pageId, pageName, session.bookPageStamps, gm]);

  useReadAloudFrames(body, [pageId, pageName, session.bookPageStamps], contents?.name || book);

  const shownPicture = (file: string) => session.bookShelf.images.find((item) => item.book === book && item.file === file);
  const toggleShown = (file: string, name: string) => {
    const shown = shownPicture(file);
    if (shown) session.hideImage(shown.id);
    else session.showImage(book, file, name);
  };
  const dropSound = (event: React.DragEvent) => {
    if (!gm || !pageId) return;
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
    const link = target.closest<HTMLElement>("a.book-link.sound");
    if (link?.dataset.soundKey) {
      session.setBookSound({ book, page: pageId, action: "bind", key: link.dataset.soundKey, ...ref });
      return;
    }
    const block = target.closest<HTMLElement>("[data-block]");
    session.setBookSound({ book, page: pageId, action: "add", block: block ? Number(block.dataset.block) : -1, ...ref });
  };
  const inlineSounds = (onPage: string, block: number) =>
    gm
      ? soundsOf(onPage)
          .blocks.filter((item) => item.block === block)
          .map((item) => (
            <BookSound
              key={item.id}
              session={session}
              item={item}
              onRemove={() => session.setBookSound({ book, page: onPage, action: "remove", id: item.id })}
            />
          ))
      : null;

  const follow = (event: React.MouseEvent) => {
    const link = (event.target as HTMLElement).closest("a.book-link") as HTMLAnchorElement | null;
    if (!link) return;
    event.preventDefault();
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
    if (target.page && (target.book === book || target.book === contents?.name)) {
      goTo(target.page);
    } else if (target.page && target.book) {
      openPage(target.book, target.page, target.name || link.textContent || "Page");
    } else if (target.file && target.book) {
      openPicture({ book: target.book, file: target.file, name: target.name || link.textContent || "Picture" }, spotOf(target.at));
    } else if (target.record && target.book) {
      if (/^encounter\./.test(target.record) && gm) {
        windows.open("story", target.name || link.textContent || "Story", target.record.includes("@") ? target.record : `${target.record}@${target.book}`);
      } else {
        openRecord(target.book, target.record, target.name || link.textContent || "Record");
      }
    }
  };

  return (
    <article
      className={soundDrop ? "book-page book-page-popout sound-drop" : "book-page book-page-popout"}
      data-bookpage={payload}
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
      <BookPageView
        shared={{
          session,
          book,
          gm,
          pictures: contents?.pictures ?? [],
          openPicture,
          openInBook: (id) => openBook(book, contents?.name || book, id),
          pictureMenu: (event, picture) => menu.show(event, actions.items(picture, "book")),
          shareButton: (picture) => <ShareButton shared={Boolean(shownPicture(picture.file))} what={picture.name || "this picture"} onClick={() => toggleShown(picture.file, picture.name)} />,
          inlineSounds,
        }}
        pageRef={currentRef}
        onName={handleName}
      />
      {history.length > 0 || prevPage || nextPage ? (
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
      ) : null}
      {menu.element}
    </article>
  );
}
