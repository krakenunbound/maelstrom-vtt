import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "../session/useSession";
import { useWindows, type WindowKind } from "./Windows";
import { useBookWindows } from "../books/reader/useBookWindows";
import { Icon } from "./icons";

type SearchHit = {
  id: string;
  label: string;
  category: string;
  detail?: string;
  open: () => void;
};

// Global Quick Search / Command Palette (Ctrl+K): instant fuzzy search across
// campaign records, notes, books, and desktop windows.
export function QuickSearch({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        setOpen((was) => !was);
      } else if (event.key === "Escape" && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };
    const onTrigger = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("kraken:quick-search", onTrigger);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("kraken:quick-search", onTrigger);
    };
  }, [open]);

  if (!open) return null;
  return <QuickSearchDialog session={session} onClose={() => setOpen(false)} />;
}

function QuickSearchDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const [bookHits, setBookHits] = useState<SearchHit[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const windows = useWindows();
  const bookWindows = useBookWindows();
  const gm = session.role === "dm";

  useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const items = useMemo<SearchHit[]>(() => {
    const list: SearchHit[] = [];
    const quickWindows: { id: string; label: string; kind: WindowKind; title: string; gmOnly?: boolean }[] = [
      { id: "win-combat", label: "Combat Tracker", kind: "combat", title: "Combat Tracker" },
      { id: "win-party", label: "Party Sheet", kind: "party", title: "Party Sheet" },
      { id: "win-chars", label: "Character Selection", kind: "charselect", title: "Character Selection" },
      { id: "win-books", label: "Books & Modules", kind: "books", title: "Books" },
      { id: "win-notes", label: "Notes", kind: "notes", title: "Notes" },
      { id: "win-calendar", label: "Calendar", kind: "calendar", title: "Calendar" },
      { id: "win-sound", label: gm ? "Sound Sets" : "Audio & Volume", kind: "sound", title: gm ? "Sound Sets" : "Audio" },
      { id: "win-dice", label: "Dice & Skins", kind: "dice", title: "Dice" },
      { id: "win-themes", label: "Themes", kind: "themes", title: "Themes" },
      { id: "win-settings", label: "Settings", kind: "settings", title: "Settings" },
      { id: "win-log", label: "Session Log", kind: "sessionlog", title: "Session Log", gmOnly: true },
      { id: "win-stage", label: "Stage & Theater of the Mind", kind: "theater", title: "Stage & Theater of the Mind", gmOnly: true },
      { id: "win-effects", label: "Effects", kind: "effects", title: "Effects" },
      { id: "win-studio", label: "Map Studio", kind: "studio", title: "Map Studio", gmOnly: true },
      { id: "win-campaign", label: "Campaign Setup", kind: "campaign", title: "Campaign", gmOnly: true },
    ];
    list.push({
      id: "action-shortcuts",
      label: "Keyboard Shortcuts",
      category: "Help",
      detail: "Ctrl+/ or ?",
      open: () => window.dispatchEvent(new Event("kraken:shortcuts")),
    });
    if (gm) {
      list.push({
        id: "action-blank-map",
        label: "New Blank Grid Map",
        category: "Quick Map",
        detail: "Zero-prep tactical grid canvas",
        open: () => window.dispatchEvent(new Event("kraken:new-blank-map")),
      });
      for (const act of session.theater?.acts ?? []) {
        list.push({
          id: `act-${act.id}`,
          label: act.name,
          category: "Stage Act",
          detail: act.subtitle || "Launch Theater Stage Act",
          open: () => session.theaterCommand({ action: "live", id: act.id }),
        });
      }
    }
    for (const win of quickWindows) {
      if (win.gmOnly && !gm) continue;
      if (win.id === "win-effects" && !gm && session.options.playerEffects === "none") continue;
      list.push({ id: win.id, label: win.label, category: "Window", open: () => windows.open(win.kind, win.title) });
    }
    const books = gm ? session.bookShelf.active : session.bookShelf.shared;
    for (const book of books) {
      list.push({
        id: `book-${book}`,
        label: book,
        category: "Book",
        open: () => bookWindows.openBook(book, book),
      });
    }
    for (const record of Object.values(session.records)) {
      const kind = record.type === "character" ? "sheet" : record.type === "note" ? "note" : "record";
      const cat = record.type ? record.type[0].toUpperCase() + record.type.slice(1) : "Record";
      list.push({
        id: `rec-${record.id}`,
        label: record.name || "(Unnamed)",
        category: cat,
        detail: record.owner ? `Owner: ${record.owner}` : undefined,
        open: () => windows.open(kind, record.name || cat, record.id),
      });
    }
    return list;
  }, [session.records, session.bookShelf.active, session.bookShelf.shared, session.options.playerEffects, session.theater?.acts, gm, windows, bookWindows, session]);

  const deferredQuery = useDeferredValue(query);
  // Also search active books on demand when the user types 2+ characters.
  useEffect(() => {
    const q = deferredQuery.trim();
    const books = gm ? session.bookShelf.active : session.bookShelf.shared;
    if (q.length < 2 || !books.length) {
      setBookHits([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void session
        .bookFetch<{ hits?: { book: string; path: string; title?: string; name?: string; kind?: string }[] }>("search", { q, limit: "15" })
        .then((res) => {
          if (cancelled) return;
          const rows = Array.isArray(res?.hits) ? res.hits : [];
          setBookHits(
            rows.slice(0, 12).map((hit, idx) => ({
              id: `bookhit-${hit.book}-${hit.path}-${idx}`,
              label: hit.name || hit.title || hit.path,
              category: hit.kind ? `Book ${hit.kind}` : "Book Entry",
              detail: hit.book,
              open: () => {
                if (hit.kind && hit.kind !== "page") windows.open("bookrecord", hit.name || hit.title || hit.book, `${hit.book}|${hit.path}`);
                else bookWindows.openPage(hit.book, hit.path, hit.title || hit.book);
              },
            })),
          );
        })
        .catch(() => {
          if (!cancelled) setBookHits([]);
        });
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [deferredQuery, gm, session, windows, bookWindows]);

  const indexed = useMemo(
    () =>
      items.map((item) => ({
        item,
        labelLower: item.label.toLowerCase(),
        hay: `${item.label} ${item.category} ${item.detail ?? ""}`.toLowerCase(),
      })),
    [items],
  );
  const filtered = useMemo(() => {
    const terms = deferredQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return items.slice(0, 30);
    const q = terms[0];
    const local = indexed
      .filter((entry) => terms.every((term) => entry.hay.includes(term)))
      .sort((a, b) => {
        const aStarts = a.labelLower.startsWith(q) ? 0 : 1;
        const bStarts = b.labelLower.startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.labelLower.localeCompare(b.labelLower);
      })
      .slice(0, 30)
      .map((entry) => entry.item);
    return [...local, ...bookHits].slice(0, 40);
  }, [indexed, items, deferredQuery, bookHits]);

  const choose = (hit: SearchHit | undefined) => {
    if (!hit) return;
    onClose();
    hit.open();
  };

  return (
    <div className="quick-search-backdrop" role="presentation" onPointerDown={onClose}>
      <div className="quick-search-modal" role="dialog" aria-label="Quick search" data-quick-search onPointerDown={(event) => event.stopPropagation()}>
        <div className="quick-search-head">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            placeholder="Jump to a record, character, note, book, or window… (Esc to close)"
            aria-label="Quick search"
            onChange={(event) => {
              setQuery(event.target.value);
              setPicked(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setPicked((now) => (filtered.length ? (now + 1) % filtered.length : 0));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setPicked((now) => (filtered.length ? (now - 1 + filtered.length) % filtered.length : 0));
              } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                choose(filtered[picked] ?? filtered[0]);
              }
            }}
          />
          <kbd>Ctrl+K</kbd>
        </div>
        <div className="quick-search-list" role="listbox">
          {filtered.length === 0 ? (
            <p className="quick-search-empty">No matching records, books, or windows.</p>
          ) : (
            filtered.map((hit, index) => (
              <button
                key={hit.id}
                type="button"
                role="option"
                aria-selected={index === picked}
                className={index === picked ? "quick-search-hit on" : "quick-search-hit"}
                onMouseEnter={() => setPicked(index)}
                onClick={() => choose(hit)}
              >
                <span className="quick-search-cat">{hit.category}</span>
                <span className="quick-search-name">{hit.label}</span>
                {hit.detail ? <small className="quick-search-detail">{hit.detail}</small> : null}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
