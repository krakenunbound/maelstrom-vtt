import { askConfirm, tellUser } from "../ui/Ask";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BookBlock, BookPage, BookPageRef, BookSoundRef, QuickSlot, Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { hasLink, LINK_ICON, linkFrom, slotDrag } from "../ui/linkDrag";
import { useOpenLink } from "../ui/useOpenLink";
import { useWindows } from "../ui/Windows";
import { markInlineRolls } from "../ui/InlineRolls";
import { enhanceInlineTables } from "../ui/inlineTables";
import { RichText } from "../core/fields/RichText";
import { READ_FRAMES, ReadAloudButton } from "./readAloud";
import { PromoteFixesModal } from "./PromoteFixesModal";

// A book's pages as its reader shows them (FG's reference manual): every page of a section one after another,
// a bar between them, each with its link (dragged to a quick slot, a note, the story, a map pin) and, for the
// GM, a lock. Unlocked, a page is the GM's to change: its blocks (FG's six: text, two columns, a header, an
// image, an image with text beside it on the left or right) and links (sounds play on a click) are added,
// moved, resized and removed. The change is kept with the campaign, never in the book's own file.

const SOUND_DRAG = "text/kraken-sound";
export type PagePicture = { book: string; file: string; name: string };
export type Shared = {
  session: Session;
  book: string;
  gm: boolean;
  pictures: { name: string; file: string; sourceBook?: string }[];
  openPicture: (picture: PagePicture) => void;
  openPage?: (page: string, name: string) => void;
  openInBook?: (page: string) => void;
  pictureMenu: (event: React.MouseEvent, picture: PagePicture) => void;
  shareButton: (picture: PagePicture) => ReactNode;
  inlineSounds: (page: string, block: number) => ReactNode;
};

const BLOCK_FRAMES: { id: string; label: string }[] = [
  { id: "", label: "Plain" },
  { id: "boxed", label: "Read-aloud" },
  { id: "sidebar", label: "Sidebar" },
  { id: "parchment", label: "Parchment" },
  { id: "note", label: "Note" },
];

const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inlineMd = (s: string) =>
  escXml(s)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/__(.+?)__/g, "<u>$1</u>")
    .replace(/\*(.+?)\*/g, "<i>$1</i>");

export function markdownToBlocks(raw: string): BookBlock[] {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const blocks: BookBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trimEnd();
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const heading = /^#{1,3}\s+(.+)$/.exec(line.trim());
    if (heading) {
      blocks.push({ id: newId(), kind: "header", text: heading[1].trim() });
      i += 1;
      continue;
    }
    if (line.trim().startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const text = `<frame>${quoteLines.map((l) => `<p>${inlineMd(l)}</p>`).join("")}</frame>`;
      blocks.push({ id: newId(), kind: "text", frame: "boxed", text, html: "" });
      continue;
    }
    if (/^\|.+\|$/.test(line.trim())) {
      const tableLines: string[] = [];
      while (i < lines.length && /^\|.+\|$/.test(lines[i].trim())) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      const rows = tableLines
        .filter((r) => !/^\|[\s:|-]+\|$/.test(r))
        .map((r) => r.slice(1, -1).split("|").map((c) => c.trim()));
      if (rows.length) {
        const tableXml = `<table>${rows
          .map((cells, rIdx) => `<tr>${cells.map((c) => `<td>${rIdx === 0 ? `<b>${inlineMd(c)}</b>` : inlineMd(c)}</td>`).join("")}</tr>`)
          .join("")}</table>`;
        blocks.push({ id: newId(), kind: "text", frame: "", text: tableXml, html: "" });
      }
      continue;
    }
    if (/^[-*•]\s+/.test(line.trim())) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push({ id: newId(), kind: "text", frame: "", text: `<list>${items.map((it) => `<li>${inlineMd(it)}</li>`).join("")}</list>`, html: "" });
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\|.+\|$/.test(lines[i].trim())
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ id: newId(), kind: "text", frame: "", text: `<p>${inlineMd(para.join(" "))}</p>`, html: "" });
  }
  return blocks;
}

export const PAGE_TEMPLATES: { id: string; label: string; make: () => BookBlock[] }[] = [
  {
    id: "room",
    label: "Dungeon Room",
    make: () => [
      { id: newId(), kind: "header", text: "Area 1: Entry Chamber" },
      { id: newId(), kind: "text", frame: "boxed", text: "<frame><p>Describe what the characters immediately see, hear, and smell when they enter.</p></frame>", html: "" },
      { id: newId(), kind: "text", frame: "", text: "<h>Features &amp; Secrets</h><list><li><b>Lighting:</b> Dim torchlight.</li><li><b>Doors &amp; Exits:</b> Heavy oak door to the north (locked, DC 15).</li><li><b>Secrets:</b> Loose flagstone conceals a small stash.</li></list>", html: "" },
      { id: newId(), kind: "text", frame: "sidebar", text: "<h>GM Tactics &amp; Notes</h><p>Note how creatures react if alerted, plus any skill checks or traps.</p>", html: "" },
      { id: newId(), kind: "links", links: [] },
    ],
  },
  {
    id: "location",
    label: "Location / Town",
    make: () => [
      { id: newId(), kind: "header", text: "Location Overview" },
      { id: newId(), kind: "textpic", side: "right", file: "", caption: "Location map or artwork", name: "", scale: 100, text: "<p>Summarize the settlement's atmosphere, leadership, and current troubles.</p>", html: "" },
      { id: newId(), kind: "twocol", text: "<h>Points of Interest</h><list><li><b>The Tavern:</b> Rumors and lodging.</li><li><b>The Market:</b> Supplies and local traders.</li></list>", text2: "<h>Key Rumors</h><table><tr><td><b>1d4</b></td><td><b>Rumor</b></td></tr><tr><td>1</td><td>Strange lights seen on the ridge.</td></tr><tr><td>2</td><td>A merchant caravan went missing.</td></tr></table>", html: "", html2: "" },
      { id: newId(), kind: "links", links: [] },
    ],
  },
  {
    id: "npc",
    label: "NPC Dossier",
    make: () => [
      { id: newId(), kind: "header", text: "Character Name — Role / Title" },
      { id: newId(), kind: "textpic", side: "left", file: "", caption: "Portrait", name: "", scale: 100, text: "<p><b>Appearance:</b> Distinguishing features, clothing, and mannerisms.</p><p><b>Motivation:</b> What they want and what they fear.</p>", html: "" },
      { id: newId(), kind: "text", frame: "boxed", text: "<frame><p>\"Memorable opening line or signature quote.\"</p></frame>", html: "" },
      { id: newId(), kind: "links", links: [] },
    ],
  },
  {
    id: "session",
    label: "Session Prep",
    make: () => [
      { id: newId(), kind: "header", text: "Session Summary &amp; Strong Start" },
      { id: newId(), kind: "text", frame: "boxed", text: "<frame><p>Recap the previous session and drop the party right into the opening scene.</p></frame>", html: "" },
      { id: newId(), kind: "twocol", text: "<h>Key Scenes</h><list><li>Opening hook</li><li>Investigation / Travel</li><li>Climactic encounter</li></list>", text2: "<h>Secrets &amp; Clues</h><list><li>Clue 1</li><li>Clue 2</li><li>Clue 3</li></list>", html: "", html2: "" },
      { id: newId(), kind: "links", links: [] },
    ],
  },
];

// New blocks, as FG adds them (the six), and the GM's links.
const NEW_BLOCKS: { kind: string; icon: string; short: string; title: string; make: () => BookBlock }[] = [
  { kind: "text", icon: "block-text", short: "Text", title: "Rich text block", make: () => ({ kind: "text", text: "", html: "" }) },
  { kind: "twocol", icon: "block-twocol", short: "2 Columns", title: "Two columns of text", make: () => ({ kind: "twocol", text: "", text2: "", html: "", html2: "" }) },
  { kind: "header", icon: "block-header", short: "Heading", title: "Section heading", make: () => ({ kind: "header", text: "New Section" }) },
  { kind: "picture", icon: "block-image", short: "Image", title: "Full-width image", make: () => ({ kind: "picture", file: "", caption: "", name: "", scale: 100, align: "center" }) },
  { kind: "textpic-right", icon: "block-image-right", short: "Img Right", title: "Text with image on the right", make: () => ({ kind: "textpic", side: "right", file: "", caption: "", name: "", scale: 100, text: "", html: "" }) },
  { kind: "textpic-left", icon: "block-image-left", short: "Img Left", title: "Text with image on the left", make: () => ({ kind: "textpic", side: "left", file: "", caption: "", name: "", scale: 100, text: "", html: "" }) },
  { kind: "links", icon: "block-links", short: "Links", title: "Links & sounds box", make: () => ({ kind: "links", links: [] }) },
];
// What is kept (the host makes the HTML again from the words).
const toKeep = (block: BookBlock): BookBlock => {
  const { html: _html, html2: _html2, ...rest } = block as BookBlock & { html?: string; html2?: string };
  return rest as BookBlock;
};
const newId = () => `e${Math.random().toString(36).slice(2, 10)}`;

// Autosaving text input for Page Titles, Section Headings, and Image Captions:
// saves 500ms after typing pauses, on blur/Enter, and immediately on close/leave.
function AutoSaveInput({
  value,
  onSave,
  className,
  ariaLabel,
  placeholder,
  allowEmpty = false,
}: {
  value: string;
  onSave: (next: string) => void;
  className?: string;
  ariaLabel: string;
  placeholder?: string;
  allowEmpty?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [was, setWas] = useState(value);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const valueRef = useRef(value);
  valueRef.current = value;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const timerRef = useRef<number | null>(null);
  if (was !== value) {
    setWas(value);
    setDraft(value);
    draftRef.current = value;
  }
  const flush = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const next = allowEmpty ? draftRef.current : draftRef.current.trim();
    if ((allowEmpty || next) && next !== valueRef.current) onSaveRef.current(next);
  };
  useEffect(() => {
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    window.addEventListener("maelstrom:flush-editors", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("maelstrom:flush-editors", flush);
      flush();
    };
  }, []);
  return (
    <input
      className={className}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        draftRef.current = next;
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(flush, 500);
      }}
      onBlur={flush}
      onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && (event.target as HTMLInputElement).blur()}
    />
  );
}

export function BookPages({ shared, pages, focus, tick, onVisible }: { shared: Shared; pages: BookPageRef[]; focus: string; tick: number; onVisible: (page: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // The page asked for comes into view (from the contents, a link, the page turners), and stays there while the
  // pages above it come in (for a few seconds after the jump).
  const jumped = useRef(0);
  const bringIn = () => {
    if (!focus) return;
    const root = box.current?.closest<HTMLElement>(".book-page");
    if (focus === pages[0]?.id && root) {
      root.scrollTop = 0;
      return;
    }
    const element = box.current?.querySelector<HTMLElement>(`[data-book-page="${CSS.escape(focus)}"]`);
    if (element && root) {
      const top = element.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
      root.scrollTop = Math.max(0, Math.round(top - 8));
    } else {
      element?.scrollIntoView({ block: "start" });
    }
  };
  const loadedCount = useRef(0);
  useEffect(() => {
    jumped.current = Date.now();
    loadedCount.current = 0;
    bringIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, tick, pages]);
  // The reader's own scroll (wheel, keys, a press) ends the hold (ignore clicks on the page-turn bar itself).
  useEffect(() => {
    const root = box.current?.closest(".book-page");
    if (!root) return;
    const release = (event: Event) => {
      if (event.type === "pointerdown" && (event.target as Element | null)?.closest(".book-turn")) return;
      jumped.current = 0;
    };
    for (const type of ["wheel", "keydown", "pointerdown", "touchmove"]) root.addEventListener(type, release, { passive: true });
    return () => {
      for (const type of ["wheel", "keydown", "pointerdown", "touchmove"]) root.removeEventListener(type, release);
    };
  }, []);
  const loaded = () => {
    loadedCount.current += 1;
    if (Date.now() - jumped.current < 3000) bringIn();
    if (loadedCount.current >= pages.length) jumped.current = 0;
  };
  // The contents follow the page being read.
  useEffect(() => {
    const root = box.current?.closest(".book-page") ?? null;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() - jumped.current < 400) return;
        const top = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const id = (top?.target as HTMLElement | undefined)?.dataset.bookPage;
        if (id) onVisible(id);
      },
      { root, rootMargin: "0px 0px -70% 0px" },
    );
    for (const element of box.current?.querySelectorAll("[data-book-page]") ?? []) observer.observe(element);
    return () => observer.disconnect();
  }, [pages, onVisible]);
  return (
    <div className="book-pages" ref={box}>
      {pages.map((item, index) => (
        <div key={item.id}>
          {index > 0 ? <BookDivider /> : null}
          <BookPageView shared={shared} pageRef={item} onLoaded={loaded} />
        </div>
      ))}
    </div>
  );
}

// The bar between pages.
function BookDivider() {
  return (
    <div className="book-divider" aria-hidden>
      <i />
      <b />
      <i />
    </div>
  );
}

export function BookPageView({ shared, pageRef, onLoaded, onName }: { shared: Shared; pageRef: BookPageRef; onLoaded?: () => void; onName?: (name: string) => void }) {
  const { session, book, gm } = shared;
  const [page, setPage] = useState<BookPage | null>(null);
  const [error, setError] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [mdOpen, setMdOpen] = useState(false);
  const [mdDraft, setMdDraft] = useState("");
  const autoUnlocked = useRef("");
  const stamp = session.bookPageStamps[`${book}|${pageRef.id}`] ?? 0;
  useEffect(() => {
    let wanted = true;
    session
      .bookFetch<BookPage>("page", { book, page: pageRef.id })
      .then((found) => {
        if (!wanted) return;
        setPage(found);
        const key = `${book}|${pageRef.id}`;
        if (gm && found.blocks.length === 0 && (book === "__campaign__" || pageRef.id.startsWith("new-")) && autoUnlocked.current !== key) {
          autoUnlocked.current = key;
          setUnlocked(true);
        }
        if (found.name) onName?.(found.name);
        if (onLoaded) requestAnimationFrame(onLoaded);
      })
      .catch((reason: Error) => wanted && setError(reason.message));
    return () => {
      wanted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, pageRef.id, stamp, session.bookFetch]);
  if (error && !page) return <section className="book-page-sheet" data-book-page={pageRef.id}><p className="hint">{error}</p></section>;
  if (!page) return <section className="book-page-sheet loading" data-book-page={pageRef.id}><h2>{pageRef.name}</h2></section>;
  const editing = gm && unlocked;
  // Keep the page as it is now (the first change copies the book's page; its sounds come along as links).
  const keep = async (blocks: BookBlock[], name = page.name): Promise<boolean> => {
    const prev = page;
    let next = blocks;
    const sounds = session.bookSounds[`${book}|${page.id}`];
    if (!page.edited && sounds?.blocks.length) {
      next = [...blocks];
      const around = [...sounds.blocks].sort((a, b) => b.block - a.block);
      for (const item of around) next.splice(item.block + 1, 0, { id: newId(), kind: "links", links: [{ kind: "sound", sound: item.sound, soundKind: item.kind, label: item.label }] });
      for (const item of sounds.blocks) session.setBookSound({ book, page: page.id, action: "remove", id: item.id });
    }
    setError("");
    setPage({ ...page, name, blocks: next, edited: true });
    try {
      await session.editBookPage({ book, page: page.id, action: "set", name, blocks: next.map(toKeep) });
      return true;
    } catch (reason) {
      setPage(prev);
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    }
  };
  const change = (index: number, patch: Partial<BookBlock>) => void keep(page.blocks.map((block, at) => (at === index ? ({ ...block, ...patch } as BookBlock) : block)));
  const insert = (at: number, block: BookBlock) => {
    const next = [...page.blocks];
    next.splice(at, 0, { ...block, id: newId() });
    void keep(next);
  };
  const remove = (index: number) => void keep(page.blocks.filter((_, at) => at !== index));
  const move = (index: number, by: number) => {
    const to = Math.max(0, Math.min(page.blocks.length - 1, index + by));
    if (to === index) return;
    const next = [...page.blocks];
    const [block] = next.splice(index, 1);
    next.splice(to, 0, block);
    void keep(next);
  };
  return (
    <section className={editing ? "book-page-sheet unlocked" : "book-page-sheet"} data-book-page={page.id} data-edited={page.edited ? "true" : undefined}>
      <header className="book-page-head">
        <button
          type="button"
          className="book-page-anchor"
          data-action={shared.openPage ? "page-popout" : "page-open-book"}
          title={
            shared.openPage
              ? `${page.name}: click to pop out in its own window, or drag onto a map, quick slot, or note`
              : shared.openInBook
                ? `${page.name}: click to open in the full book, or drag onto a map, quick slot, or note`
                : `${page.name}: drag this page anywhere (a quick slot, a note, the story, a map)`
          }
          aria-label={shared.openPage ? `Pop out ${page.name} in its own window` : shared.openInBook ? `Open ${page.name} in the full book` : page.name}
          onClick={() => (shared.openPage ? shared.openPage(page.id, page.name) : shared.openInBook?.(page.id))}
          {...slotDrag({ kind: "book", book, page: page.id, label: page.name })}
        >
          <Icon name="bookmark" size={16} />
        </button>
        {editing ? (
          <AutoSaveInput className="book-page-title" ariaLabel="Page Title" placeholder="Page Title" value={page.name} onSave={(next) => void keep(page.blocks, next)} />
        ) : (
          <h2>{page.name}</h2>
        )}
        <span className="book-page-tools">
          {shared.openInBook ? (
            <button
              type="button"
              className="book-tool"
              data-action="page-in-book"
              title="Open this page in the full book"
              aria-label="Open this page in the full book"
              onClick={() => shared.openInBook?.(page.id)}
            >
              <Icon name="book" size={14} />
            </button>
          ) : null}
          {gm ? (
            <>
              {page.edited && book !== "__campaign__" ? (
                <>
                  {session.options.modulePlaytest ? (() => {
                    const isFlagged = Boolean(session.bookFixFlags[book]?.pages?.includes(page.id));
                    return (
                      <>
                        <button
                          type="button"
                          className={isFlagged ? "book-tool on" : "book-tool"}
                          data-action="page-flag-fix"
                          aria-pressed={isFlagged}
                          title={isFlagged ? "Flagged as a Book Fix (click to unflag)" : "Module Playtest Mode: flag this page edit as a Book Fix"}
                          onClick={() => void session.setBookFixFlag({ book, kind: "page", key: page.id, on: !isFlagged })}
                        >
                          {isFlagged ? "★" : "☆"}
                        </button>
                        <button
                          type="button"
                          className="book-tool"
                          data-action="page-promote-fixes"
                          title="Module Playtest Mode: promote flagged fixes back into this .kpack"
                          onClick={() => setPromoteOpen(true)}
                        >
                          ↑
                        </button>
                      </>
                    );
                  })() : null}
                  <button
                    type="button"
                    className="book-tool"
                    data-action="page-revert"
                    title="Back to the book's own page (your changes to it go)"
                    aria-label="Back to the book's own page"
                    onClick={() => void askConfirm(`Put "${page.name}" back as the book has it? Your changes to this page go.`, { ok: "Put it back", danger: true }).then((ok) => { if (ok) void session.editBookPage({ book, page: page.id, action: "revert" }); })}
                  >
                    <Icon name="undo" size={14} />
                  </button>
                </>
              ) : null}
              <button type="button" className={editing ? "book-tool on" : "book-tool"} data-action="page-lock" aria-pressed={editing} title={editing ? "Unlocked: change this page. Click to lock it." : "Locked. Click to unlock this page and change it."} aria-label={editing ? "Lock this page" : "Unlock this page"} onClick={() => setUnlocked(!unlocked)}>
                <Icon name={editing ? "unlock" : "lock"} size={14} />
              </button>
            </>
          ) : null}
        </span>
      </header>
      {promoteOpen ? (
        <PromoteFixesModal session={session} bookId={book} onClose={() => setPromoteOpen(false)} />
      ) : null}
      {editing ? (
        <div className="book-author-bar" role="toolbar" aria-label="Page authoring helpers">
          <select
            className="book-template-select"
            aria-label="Insert a page template"
            value=""
            onChange={(event) => {
              const tpl = PAGE_TEMPLATES.find((t) => t.id === event.target.value);
              if (tpl) void keep([...page.blocks, ...tpl.make()]);
            }}
          >
            <option value="">+ Insert Template…</option>
            {PAGE_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label}
              </option>
            ))}
          </select>
          <button type="button" className={mdOpen ? "ghost on" : "ghost"} data-action="page-md-import" onClick={() => setMdOpen((open) => !open)}>
            Import Markdown
          </button>
          <span className="hint">Drag images from Assets, or records &amp; sounds from any window</span>
        </div>
      ) : null}
      {editing && mdOpen ? (
        <div className="book-md-importer">
          <textarea
            rows={6}
            placeholder={"Paste Markdown notes here…\n# Heading\n> Read-aloud boxed text\n- Bullet item\n| Roll | Result |\n| 1 | Goblin ambush |"}
            value={mdDraft}
            onChange={(event) => setMdDraft(event.target.value)}
          />
          <div className="book-md-actions">
            <button
              type="button"
              disabled={!mdDraft.trim()}
              onClick={async () => {
                const parsed = markdownToBlocks(mdDraft);
                if (!parsed.length) return;
                const ok = await keep([...page.blocks, ...parsed]);
                if (ok) {
                  setMdDraft("");
                  setMdOpen(false);
                }
              }}
            >
              Insert Blocks
            </button>
            <button type="button" className="ghost" onClick={() => setMdOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {page.edited ? null : shared.inlineSounds(page.id, -1)}
      {editing && page.blocks.length > 0 ? <BetweenInserter onPick={(block) => insert(0, block)} /> : null}
      {page.blocks.map((block, index) => (
        <div key={block.id ?? index} className={`book-block kind-${block.kind}`} data-block={index}>
          {editing ? (
            <div className="book-block-tools" role="toolbar" aria-label="This block">
              <button type="button" className="book-tool danger" data-action="block-delete" title="Delete this block" aria-label="Delete this block" onClick={() => void askConfirm("Delete this block?", { ok: "Delete", danger: true }).then((ok) => { if (ok) void remove(index); })}>
                <Icon name="trash" size={13} />
              </button>
              <button type="button" className="book-tool" data-action="block-up" title="Move it up" aria-label="Move it up" disabled={index === 0} onClick={() => move(index, -1)}>
                <Icon name="chevron-up" size={13} />
              </button>
              <button type="button" className="book-tool" data-action="block-down" title="Move it down" aria-label="Move it down" disabled={index === page.blocks.length - 1} onClick={() => move(index, 1)}>
                <Icon name="chevron-down" size={13} />
              </button>
              {block.kind === "picture" || block.kind === "textpic" ? (
                <>
                  <button type="button" className="book-tool" data-action="image-bigger" title={`Bigger (${block.scale}%)`} aria-label="Make the image bigger" disabled={block.scale >= 200} onClick={() => change(index, { scale: Math.min(200, block.scale + 10) })}>
                    <Icon name="zoom-in" size={13} />
                  </button>
                  <button type="button" className="book-tool" data-action="image-smaller" title={`Smaller (${block.scale}%)`} aria-label="Make the image smaller" disabled={block.scale <= 10} onClick={() => change(index, { scale: Math.max(10, block.scale - 10) })}>
                    <Icon name="zoom-out" size={13} />
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
          <BlockView shared={shared} page={page} block={block} editing={editing} onChange={(patch) => change(index, patch)} />
          {page.edited ? null : shared.inlineSounds(page.id, index)}
          {editing && index < page.blocks.length - 1 ? <BetweenInserter onPick={(made) => insert(index + 1, made)} /> : null}
        </div>
      ))}
      {editing ? <Inserter onPick={(made) => insert(page.blocks.length, made)} /> : null}
      {page.blocks.length === 0 && !editing ? <p className="hint">{gm ? "An empty page: unlock it to add to it." : "An empty page."}</p> : null}
    </section>
  );
}

// Subtle hover divider between blocks: expands into the block picker only when clicked.
function BetweenInserter({ onPick }: { onPick: (block: BookBlock) => void }) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <div className="book-between-expanded">
        <Inserter
          compact
          onPick={(block) => {
            onPick(block);
            setOpen(false);
          }}
        />
        <button type="button" className="ghost book-between-close" title="Close" onClick={() => setOpen(false)}>
          ×
        </button>
      </div>
    );
  }
  return (
    <div className="book-between-add">
      <button type="button" className="book-between-btn" title="Insert a block here" onClick={() => setOpen(true)}>
        <Icon name="plus" size={11} /> Insert block
      </button>
    </div>
  );
}

// Primary bottom "+ Add Block" bar styled cleanly to match the active theme.
function Inserter({ onPick, compact = false }: { onPick: (block: BookBlock) => void; compact?: boolean }) {
  return (
    <div className={compact ? "book-inserter compact" : "book-inserter"} role="toolbar" aria-label="Add a block">
      {!compact ? <span className="book-inserter-label">Add block</span> : null}
      {NEW_BLOCKS.map((item) => (
        <button key={item.kind} type="button" className="book-insert" data-insert={item.kind} title={item.title} aria-label={`Add ${item.short}`} onClick={() => onPick(item.make())}>
          <Icon name={item.icon} size={15} />
          <span>{item.short}</span>
        </button>
      ))}
    </div>
  );
}

function BlockView({ shared, page, block, editing, onChange }: { shared: Shared; page: BookPage; block: BookBlock; editing: boolean; onChange: (patch: Partial<BookBlock>) => void }) {
  const openLink = useOpenLink(shared.session);
  const windows = useWindows();
  const words = (formatted: string | undefined, html: string, save: (text: string) => void, label: string, extraTools?: ReactNode) =>
    editing ? (
      <RichText className="book-edit-text" value={formatted ?? ""} editable label={label} placeholder="Click to write…" onSave={save} onOpen={openLink} extraTools={extraTools} read={<div dangerouslySetInnerHTML={{ __html: html }} />} />
    ) : (
      <div
        ref={(element) => {
          markInlineRolls(element);
          enhanceInlineTables(element, {
            session: shared.session,
            pageName: page.name,
            onOpen: (id, name) => windows.open("record", name, id),
          });
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  if (block.kind === "header") {
    return editing ? <AutoSaveInput className="book-header-edit" ariaLabel="Section Heading" placeholder="Section Heading" value={block.text} allowEmpty onSave={(text) => onChange({ text })} /> : <h3 className="book-header">{block.text}</h3>;
  }
  if (block.kind === "twocol") {
    return (
      <div className="book-twocol">
        <div className="book-text">{words(block.text, block.html, (text) => onChange({ text }), "Left column")}</div>
        <div className="book-text">{words(block.text2, block.html2, (text2) => onChange({ text2 }), "Right column")}</div>
      </div>
    );
  }
  if (block.kind === "picture") {
    return (
      <div className={`book-figure-row ${block.align}`}>
        <Picture shared={shared} page={page} block={block} editing={editing} onChange={onChange} />
      </div>
    );
  }
  if (block.kind === "textpic") {
    return (
      <div className={`book-textpic ${block.side}`}>
        <Picture shared={shared} page={page} block={block} editing={editing} onChange={onChange} />
        <div className="book-text">{words(block.text, block.html, (text) => onChange({ text }), "Text beside image")}</div>
      </div>
    );
  }
  if (block.kind === "links") return <LinksBlock shared={shared} block={block} editing={editing} onChange={onChange} />;
  // Text, boxed or not. "noframe" means plain unframed text.
  const rawFrame = (block.frame ?? "").trim();
  const frame = rawFrame.toLowerCase() === "noframe" ? "" : rawFrame;
  const isReadAloudBlock = Boolean(frame) && READ_FRAMES.has(frame) && !/<blockquote\b/i.test(block.html);
  const frameControl = editing ? (
    <label className="book-frame-picker" title="Block frame style">
      <span>Style</span>
      <select
        className="book-frame-select"
        aria-label="Block frame style"
        value={frame}
        onChange={(event) => onChange({ frame: event.target.value })}
      >
        {BLOCK_FRAMES.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  ) : undefined;
  return (
    <div className={frame ? `book-text framed ${frame}${isReadAloudBlock ? " read-aloud-frame" : ""}` : "book-text"}>
      {isReadAloudBlock && !editing ? <ReadAloudButton text={() => new DOMParser().parseFromString(block.html, "text/html").body.textContent ?? ""} title={page.name} /> : null}
      {words(block.text, block.html, (text) => onChange({ text }), "Page text", frameControl)}
    </div>
  );
}

// An image in a page: a click opens it (to share it, edit it, play test it), a right-click its menu. Unlocked,
// a picture of the book dropped on it (or picked from the book's pictures) is its picture.
function Picture({ shared, page, block, editing, onChange }: { shared: Shared; page: BookPage; block: Extract<BookBlock, { kind: "picture" | "textpic" }>; editing: boolean; onChange: (patch: Partial<BookBlock>) => void }) {
  const { session, book } = shared;
  const [over, setOver] = useState(false);
  // Its size: scale percent of its full size (its own width, or the page's when the picture is wider).
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const natural = naturalSize?.w ?? 0;
  const decorative = Boolean(naturalSize && (naturalSize.w < 110 || naturalSize.h < 96) && !block.caption);
  const width = natural ? `calc(min(${natural}px, 100%) * ${block.scale / 100})` : undefined;
  const picBook = block.sourceBook || book;
  const imgSrc = block.file ? (picBook === "@art" ? session.artUrl(block.file) : session.bookUrl("picture", picBook, block.file)) : "";
  const picture = { book: picBook, file: block.file, name: block.name || block.caption || page.name };
  const drop = editing
    ? {
        onDragOver: (event: React.DragEvent) => {
          if (!hasLink(event)) return;
          event.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (event: React.DragEvent) => {
          setOver(false);
          const link = linkFrom(event);
          if (!link) return;
          event.preventDefault();
          event.stopPropagation();
          if (link.kind === "picture") {
            onChange({
              file: link.file,
              sourceBook: link.book && link.book !== book ? link.book : "",
              name: link.label,
              caption: block.caption || link.label,
            });
            return;
          }
          if (link.kind === "record") {
            const rec = session.records[link.record];
            const data = (rec?.data ?? {}) as { file?: string; own?: boolean; book?: string };
            if (rec?.type === "image" && data.file) {
              const srcBook = data.own ? "@own" : data.book || rec.source || "";
              onChange({
                file: data.file,
                sourceBook: srcBook && srcBook !== book ? srcBook : "",
                name: rec.name || link.label,
                caption: block.caption || rec.name || link.label,
              });
              return;
            }
          }
          void tellUser("Drop any image or map from Assets, Images, or an active book.");
        },
      }
    : {};
  return (
    <figure className={`book-figure${over ? " dropping" : ""}${decorative ? " decorative" : ""}`} data-scale={block.scale} style={{ width }} {...drop} onContextMenu={block.file ? (event) => shared.pictureMenu(event, picture) : undefined}>
      {block.file ? (
        <button type="button" className="book-figure-open" data-figure={block.file} title={decorative ? picture.name : "Open this image: share it, edit it (walls, doors, lights), play test it"} onClick={() => shared.openPicture(picture)} {...slotDrag({ kind: "picture", book: picBook, file: block.file, label: picture.name })}>
          <img src={imgSrc} alt={block.caption} loading="lazy" style={natural ? { width: "100%" } : undefined} onLoad={(event) => setNaturalSize({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })} />
        </button>
      ) : editing ? (
        <div className="book-figure-empty">
          <Icon name="image" size={28} />
          <span>Drop any image from Assets or Images here, or pick one:</span>
          <select aria-label="Pick a picture" value="" onChange={(event) => {
            const found = shared.pictures.find((item) => `${item.sourceBook ?? ""}|${item.file}` === event.target.value);
            if (found) onChange({ file: found.file, sourceBook: found.sourceBook && found.sourceBook !== book ? found.sourceBook : "", name: found.name, caption: block.caption || found.name });
          }}>
            <option value="">Pick an image…</option>
            {shared.pictures.map((item) => (
              <option key={`${item.sourceBook ?? ""}|${item.file}`} value={`${item.sourceBook ?? ""}|${item.file}`}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {editing ? (
        <AutoSaveInput className="book-caption-edit" ariaLabel="Image Caption" placeholder="Caption" value={block.caption} allowEmpty onSave={(caption) => onChange({ caption })} />
      ) : block.caption ? (
        <figcaption>{block.caption}</figcaption>
      ) : null}
      {shared.gm && block.file && !editing && !decorative ? shared.shareButton(picture) : null}
    </figure>
  );
}

// Links kept in a page: anything dragged here (a handout, a creature, an encounter, another page, a sound...),
// opened with a click; a sound plays (for the table, from the GM).
function LinksBlock({ shared, block, editing, onChange }: { shared: Shared; block: Extract<BookBlock, { kind: "links" }>; editing: boolean; onChange: (patch: Partial<BookBlock>) => void }) {
  const openLink = useOpenLink(shared.session);
  const [over, setOver] = useState(false);
  const label = useMemo(() => ({ book: "Page", picture: "Picture", sheet: "Character", note: "Note", record: "Record", sound: "Sound", dice: "Dice", macro: "Chat", window: "Window" }) as Record<QuickSlot["kind"], string>, []);
  const accept = (event: React.DragEvent) => editing && (hasLink(event) || [...event.dataTransfer.types].includes(SOUND_DRAG));
  return (
    <div
      className={over ? "book-links dropping" : "book-links"}
      data-book-links
      onDragOver={(event) => {
        if (!accept(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false);
        if (!accept(event)) return;
        event.preventDefault();
        event.stopPropagation();
        let link = linkFrom(event);
        if (!link) {
          try {
            const ref = JSON.parse(event.dataTransfer.getData(SOUND_DRAG)) as BookSoundRef;
            link = { kind: "sound", sound: ref.sound, soundKind: ref.kind, label: ref.label };
          } catch {
            link = null;
          }
        }
        if (link) onChange({ links: [...block.links, link].slice(0, 60) });
      }}
    >
      {block.links.length === 0 ? <span className="hint">{editing ? "Drag links here: a handout, a creature, an encounter, a page, a sound (from the Sound window)." : ""}</span> : null}
      {block.links.map((link, index) => (
        <span key={`${link.kind}-${index}`} className={`book-link-row kind-${link.kind}`} data-book-link={link.kind} {...slotDrag(link)}>
          <button type="button" onClick={() => openLink(link)} title={link.kind === "sound" ? `Play ${link.label}` : `Open ${link.label}`}>
            <i className="book-link-icon">
              <Icon name={LINK_ICON[link.kind] ?? "book"} size={13} />
            </i>
            <b>{label[link.kind] ?? "Link"}:</b> {link.label}
          </button>
          {editing ? (
            <button type="button" className="book-tool danger" aria-label={`Take ${link.label} out`} title="Take it out" onClick={() => onChange({ links: block.links.filter((_, at) => at !== index) })}>
              ×
            </button>
          ) : null}
        </span>
      ))}
    </div>
  );
}
