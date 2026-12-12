import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { QuickSlot, Session } from "../session/useSession";
import { Icon } from "./icons";
import { useWindows } from "./Windows";
import { useBookWindows } from "../books/Books";
import { sound } from "../sound/soundEngine";
import { MediaPlayerDocked, mediaPlayerStore } from "../sound/MediaPlayer";
import { chatRunner } from "./chatRunner";
import { agentCommands } from "./agentCommands";
import { cssRect, cssX, cssY } from "./pageZoom";

// Quick slots: a bar along the bottom of the table, ten things this seat
// keeps at hand (a book, or a page of one; a picture or map; a character's
// sheet; dice; a chat line such as /roll 4d6k3), used again with a click or
// its function key (F1-F12). Drag a link onto a slot, drop dice on it from the
// tray (or put down dice held in the hand), or drag a line from the chat's
// entry. A right-click opens the slot's menu: use it, rename it, or clear it.
// The host keeps each seat's own, with the campaign.
export const SLOT_DRAG = "text/kraken-slot";
// A random table's result dragged from its window (into the chat's entry, its words).
export const TABLE_RESULT_DRAG = "application/x-kraken-table-result";
// A character or creature as a token (from the Party Sheet, the tracker): {name, record, ct, art (its token picture's address)}. Map Studio's
// Play test reads it (it cannot look the record up), and puts that token where it is dropped.
export const TOKEN_DRAG = "application/x-kraken-token";

// What a thing gives a drag, so it can be dropped on a quick slot, into a
// note or a story: the same link everywhere.
export function slotDrag(slot: QuickSlot) {
  return {
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.stopPropagation();
      // Only the link: a window's anchor is a picture, and the browser would carry its file too (dropped on the
      // table, that file became a map of the anchor, shared to the players).
      event.dataTransfer.clearData();
      event.dataTransfer.setData(SLOT_DRAG, JSON.stringify(slot));
      // A sound goes into a book's story as well.
      if (slot.kind === "sound") event.dataTransfer.setData("text/kraken-sound", JSON.stringify({ sound: slot.sound, kind: slot.soundKind, label: slot.label }));
      // A character (or an NPC, a campaign record) goes onto the combat tracker, the party sheet or the map as well.
      // (A book's own record, "book|path", is not the campaign's: it does not.)
      if ((slot.kind === "sheet" || slot.kind === "record") && !slot.record.includes("|")) event.dataTransfer.setData("application/x-kraken-record", slot.record);
      event.dataTransfer.effectAllowed = "copyMove";
    },
  };
}

export const LINK_ICON: Record<QuickSlot["kind"], string> = { book: "book", picture: "map", sheet: "character", sound: "sound", note: "chat", record: "shield", dice: "tower", macro: "scroll", window: "dock", scene: "map" };
// A link read from a drop, if it is one.
export function linkFrom(event: React.DragEvent): QuickSlot | null {
  try {
    const link = JSON.parse(event.dataTransfer.getData(SLOT_DRAG)) as QuickSlot;
    return link && typeof link.kind === "string" ? link : null;
  } catch {
    return null;
  }
}
export const hasLink = (event: React.DragEvent) => [...event.dataTransfer.types].includes(SLOT_DRAG);
// A chat command dragged as text (the words selected in the chat's entry, as
// FG's macro): a slot takes it as a macro.
function macroFrom(event: React.DragEvent): QuickSlot | null {
  const text = event.dataTransfer.getData("text/plain").trim();
  return /^\/\S/.test(text) && text.length <= 300 ? { kind: "macro", text, label: text.slice(0, 80) } : null;
}

// Opens a link, wherever it was dropped: a book at its page, a picture, a
// sheet, a note; a sound plays (for the table, from the GM; here, for a player).
export function useOpenLink(session: Session) {
  const windows = useWindows();
  const { openBook, openPage, openPicture } = useBookWindows();
  return (link: QuickSlot) => {
    if (link.kind === "book") {
      if (link.page) openPage(link.book, link.page, link.label);
      else openBook(link.book, link.label);
    }
    else if (link.kind === "picture") {
      // A book map dragged without an image file path (e.g. a scene name) opens as that book's interactive map.
      if (session.role === "dm" && link.book && link.file && !/\.[a-z0-9]{2,5}$/i.test(link.file)) {
        window.dispatchEvent(new CustomEvent("kraken:open-scene", { detail: { adventure: link.book, scene: link.file } }));
      } else {
        openPicture({ book: link.book, file: link.file, name: link.label });
      }
    }
    else if (link.kind === "sheet") windows.open("sheet", link.label, link.record);
    else if (link.kind === "note") windows.open("note", link.label, link.record);
    // A book's own record ("book|path"): its window in the book; a campaign record: its own.
    else if (link.kind === "record") windows.open(link.record.includes("|") ? "bookrecord" : "record", link.label, link.record);
    // Dice and macros run as the chat would run them (who speaks, the tower).
    else if (link.kind === "dice") {
      // Its label too ([DAMAGE] fire, a roll's own name), unless it is only the formula again.
      const label = link.label && link.label !== link.formula ? link.label : "";
      if (chatRunner.run) chatRunner.run(`/roll ${link.formula}${label ? ` #${label}` : ""}`);
      else session.roll(link.formula, label, "", false, "public", "");
    } else if (link.kind === "macro") chatRunner.run?.(link.text);
    // A desktop window (Cards, Notes, the party sheet...): opened, or brought forward.
    else if (link.kind === "window") windows.open(link.window as never, link.title, link.payload);
    // A map back on the table (the GM's app opens its adventure again if another is open).
    else if (link.kind === "scene") {
      if (session.role === "dm") window.dispatchEvent(new CustomEvent("kraken:open-scene", { detail: { adventure: link.adventure, scene: link.scene } }));
    }
    else if (link.kind === "sound") {
      if (sound.isPlaying(link.sound)) {
        if (session.role === "dm") stopSoundForTable(session, link.sound, link.soundKind);
        sound.stop(link.sound);
      } else if (session.role === "dm") playSoundForTable(session, link.sound, link.soundKind);
      else {
        const resolved = link.soundKind === "ambience" || link.soundKind === "music" || link.soundKind === "oneshots" || link.soundKind === "sfx" ? link.soundKind : "sfx";
        void sound.play(link.sound, resolved);
      }
    }
  };
}
export function playSoundForTable(session: Session, id: string, kind: string) {
  const resolved = kind === "ambience" || kind === "music" ? kind : id.split("/")[0];
  if (resolved === "ambience") session.soundCommand({ type: "ambience", action: "add", id });
  else if (resolved === "music") session.soundCommand({ type: "music", action: "play", id });
  else session.soundCommand({ type: "sound-play", id });
}
export function stopSoundForTable(session: Session, id: string, kind: string) {
  const resolved = kind === "ambience" || kind === "music" ? kind : id.split("/")[0];
  if (resolved === "ambience") for (const loop of session.soundscape.ambience.filter((item) => item.id === id || item.id.startsWith(`${id}/`))) session.soundCommand({ type: "ambience", action: "remove", id: loop.id });
  else if (resolved === "music") session.soundCommand({ type: "music", action: "stop" });
  else session.soundCommand({ type: "sound-stop", id });
}

// Where the bar sits: docked (centred along the bottom) or undocked at a
// place of this screen's choosing, kept on this screen.
const PLACE_KEY = "kraken-quickslots-place";
type Place = { x: number; y: number } | null;
function readPlace(): Place {
  try {
    const value = JSON.parse(window.localStorage.getItem(PLACE_KEY) ?? "null");
    return value && Number.isFinite(value.x) && Number.isFinite(value.y) ? value : null;
  } catch {
    return null;
  }
}
function keepPlace(place: Place) {
  try {
    if (place) window.localStorage.setItem(PLACE_KEY, JSON.stringify(place));
    else window.localStorage.removeItem(PLACE_KEY);
  } catch {
    /* this screen only */
  }
}

// How the bar stands (this screen's choice, as the dice tower's): docked along an edge (the bottom, the
// top, or upright on the left or right) when it has no place of its own; locked (no drag); upright when loose.
// Pages of slots (as an MMO's action bars): four pages of twelve, each seat on its own page (this browser's).
export const SLOTS_PER_PAGE = 12;
export const SLOT_PAGES = 4;
const PAGE_KEY = "kraken-quickslots-page";
function readPage() {
  try {
    const value = Number(window.localStorage.getItem(PAGE_KEY));
    return Number.isInteger(value) && value >= 0 && value < SLOT_PAGES ? value : 0;
  } catch {
    return 0;
  }
}

const STYLE_KEY = "kraken-quickslots-style";
type DockSide = "bottom" | "top" | "left" | "right";
type BarStyle = { dock: DockSide; locked: boolean; upright: boolean };
function readStyle(): BarStyle {
  try {
    const value = JSON.parse(window.localStorage.getItem(STYLE_KEY) ?? "null");
    if (value && typeof value === "object") return { dock: ["top", "left", "right"].includes(value.dock) ? value.dock : "bottom", locked: value.locked === true, upright: value.upright === true };
  } catch {
    /* the default */
  }
  return { dock: "bottom", locked: false, upright: false };
}
function keepStyle(style: BarStyle) {
  try {
    window.localStorage.setItem(STYLE_KEY, JSON.stringify(style));
  } catch {
    /* this screen only */
  }
}
const DOCK_WORDS: Record<DockSide, string> = { bottom: "Dock along the bottom", top: "Dock along the top", left: "Dock upright on the left", right: "Dock upright on the right" };

const USE_LABEL: Record<QuickSlot["kind"], string> = { book: "Open", picture: "Open", sheet: "Open", note: "Open", record: "Open", sound: "Play", dice: "Roll", macro: "Run", window: "Open", scene: "Open" };

// Both menus live in the top layer, outside the scrolling toolbar. Open below a
// click near the top edge and refit when the menu changes into a wider editor.
function useSlotMenu(point: Place) {
  const ref = useRef<HTMLDivElement>(null);
  const x = point?.x;
  const y = point?.y;
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu || x === undefined || y === undefined) return;
    if (!menu.matches(":popover-open")) menu.showPopover?.();
    const fit = () => {
      const width = cssX(window.innerWidth);
      const height = cssY(window.innerHeight);
      menu.style.maxWidth = (width - 16) + "px";
      menu.style.maxHeight = (height - 16) + "px";
      const top = y >= menu.offsetHeight + 8 ? y - menu.offsetHeight : y + 4;
      menu.style.left = Math.max(8, Math.min(x - 10, width - menu.offsetWidth - 8)) + "px";
      menu.style.top = Math.max(8, Math.min(top, height - menu.offsetHeight - 8)) + "px";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(menu);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [x, y]);
  return ref;
}

export function QuickSlots({ session }: { session: Session }) {
  const openLink = useOpenLink(session);
  const [over, setOver] = useState(-1);
  // A slot's right-click menu (where it opened), rename, or custom dice/macro editor.
  const [menu, setMenu] = useState<{ index: number; x: number; y: number; rename?: string; edit?: { kind: "dice" | "macro"; label: string; value: string } } | null>(null);
  const [place, setPlace] = useState<Place>(readPlace);
  const [style, setStyleState] = useState<BarStyle>(readStyle);
  const setStyle = (patch: Partial<BarStyle>) =>
    setStyleState((now) => {
      const next = { ...now, ...patch };
      keepStyle(next);
      return next;
    });
  // The grip's right-click menu (where it opened): dock it to an edge, lock it, stand it upright.
  const [gripMenu, setGripMenu] = useState<{ x: number; y: number } | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const slots = session.quickSlots;
  const set = (index: number, slot: QuickSlot | null) => session.setQuickSlots(Array.from({ length: Math.max(slots.length, SLOTS_PER_PAGE * SLOT_PAGES) }, (_, at) => (at === index ? slot : (slots[at] ?? null))));
  // The page shown: its twelve slots, F1-F12 using them.
  const [page, setPageState] = useState(readPage);
  const setPage = (next: number) => {
    const value = ((next % SLOT_PAGES) + SLOT_PAGES) % SLOT_PAGES;
    setPageState(value);
    try {
      window.localStorage.setItem(PAGE_KEY, String(value));
    } catch {
      /* only this browser forgets */
    }
  };
  const first = page * SLOTS_PER_PAGE;
  const shown = Array.from({ length: SLOTS_PER_PAGE }, (_, at) => slots[first + at] ?? null);
  const open = openLink;
  // F1-F12 use the slots, as in other virtual tabletops; a key whose slot is empty is left to the browser
  // (F5 reloads, F11 is full screen).
  const live = useRef({ slots, open, setStyle, setPlace, page, setPage });
  live.current = { slots, open, setStyle, setPlace, page, setPage };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat) return;
      const fkey = /^F([1-9]|1[0-2])$/.exec(event.key);
      if (!fkey) return;
      const index = Number(fkey[1]) - 1;
      const slot = live.current.slots[live.current.page * SLOTS_PER_PAGE + index];
      // F11 with no slot: full screen, as in a browser (the GM's app has no browser to do it).
      if (!slot && index === 10 && window.kraken?.fullScreen) {
        event.preventDefault();
        void window.kraken.fullScreen();
        return;
      }
      if (!slot) return;
      event.preventDefault();
      live.current.open(slot);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  // The agent's press (kraken_quickslots press): the slot used as a click uses it.
  useEffect(
    () =>
      agentCommands.register("quickslots", (command) => {
        if (command.kind !== "quickslots") return null;
        // Where the bar stands (kraken_quickslots dock / locked / upright), as the grip's menu.
        if (command.action === "bar") {
          const patch: Partial<BarStyle> = {};
          if (command.dock) {
            patch.dock = command.dock;
            live.current.setPlace(null);
            keepPlace(null);
          }
          if (typeof command.locked === "boolean") patch.locked = command.locked;
          if (typeof command.upright === "boolean") patch.upright = command.upright;
          live.current.setStyle(patch);
          return { ...readStyle(), ...patch };
        }
        // The page the bar shows (kraken_quickslots page: 1-4).
        if (command.action === "page") {
          live.current.setPage(command.page);
          return { page: command.page + 1 };
        }
        const slot = live.current.slots[command.index];
        if (!slot) throw new Error(`Quick slot F${(command.index % SLOTS_PER_PAGE) + 1} on page ${Math.floor(command.index / SLOTS_PER_PAGE) + 1} is empty.`);
        live.current.open(slot);
        return { used: command.index, slot };
      }),
    [],
  );
  // The menu closes on a click elsewhere, or Escape.
  useEffect(() => {
    if (!menu) return;
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest(".quick-slot-menu")) return;
      setMenu(null);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", away);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", away);
    };
  }, [menu]);
  const menuSlot = menu ? slots[menu.index] : null;
  const menuRef = useSlotMenu(menu);
  // Inside the table area, whatever the window's size.
  const clamp = (x: number, y: number) => {
    const parent = bar.current?.offsetParent as HTMLElement | null;
    const width = bar.current?.offsetWidth ?? 0;
    const height = bar.current?.offsetHeight ?? 0;
    if (!parent) return { x, y };
    return { x: Math.max(0, Math.min(parent.clientWidth - width, x)), y: Math.max(0, Math.min(parent.clientHeight - height, y)) };
  };
  useEffect(() => {
    if (!place) return;
    const refit = () => setPlace((current) => (current ? clamp(current.x, current.y) : current));
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place === null]);
  // Drag the grip: the bar comes off the dock and goes where it is put.
  const dragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanup.current?.(), []);
  const grab = (event: React.PointerEvent) => {
    const element = bar.current;
    if (!element || event.button !== 0) return;
    // Locked: no drag, and no text selected by the attempt.
    if (style.locked) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    dragCleanup.current?.();
    // Where it is on screen (docked, it is centred by a transform that offsetLeft leaves out), so it stays under the pointer.
    // In CSS pixels (a player's UI scale zooms the page).
    const box = cssRect(element), parent = cssRect(element.offsetParent) ?? { left: 0, top: 0 };
    const start = { x: cssX(event.clientX), y: cssY(event.clientY), left: box.left - parent.left, top: box.top - parent.top };
    let moved: Place = null;
    const move = (next: PointerEvent) => {
      moved = clamp(start.left + cssX(next.clientX) - start.x, start.top + cssY(next.clientY) - start.y);
      setPlace(moved);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (dragCleanup.current === cleanup) dragCleanup.current = null;
    };
    const up = () => {
      cleanup();
      if (moved) keepPlace(moved);
    };
    dragCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const dock = (side: DockSide = style.dock) => {
    setPlace(null);
    keepPlace(null);
    setStyle({ dock: side });
  };
  // The grip's menu closes on a click elsewhere, or Escape.
  const gripMenuRef = useSlotMenu(gripMenu);
  useEffect(() => {
    if (!gripMenu) return;
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest(".quick-slots-grip-menu")) return;
      setGripMenu(null);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", away);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", away);
    };
  }, [gripMenu]);
  const docked = !place;
  const upright = docked ? style.dock === "left" || style.dock === "right" : style.upright;
  const mediaLayout = useSyncExternalStore(mediaPlayerStore.subscribe, mediaPlayerStore.layout);
  const mediaDockOver = useSyncExternalStore(mediaPlayerStore.subscribe, mediaPlayerStore.dockHover);
  return (
    <div ref={bar} className={`${place ? "quick-slots undocked" : "quick-slots"}${upright ? " upright" : ""}${mediaDockOver ? " media-dock-over" : ""}`} role="toolbar" aria-label="Quick slots" aria-orientation={upright ? "vertical" : "horizontal"} data-docked={place ? "false" : "true"} data-dock={place ? undefined : style.dock} data-locked={style.locked ? "true" : undefined} style={place ? { left: place.x, top: place.y } : undefined}>
      <span
        className="quick-slots-grip"
        title={style.locked ? "Locked here (right-click: unlock, or dock it to an edge)" : `${place ? "Drag to move the quick slots" : "Drag to undock and move the quick slots"}; double-click: dock; right-click: dock it to an edge, lock it, stand it upright`}
        aria-label="Move quick slots"
        data-action="quickslots-move"
        onPointerDown={grab}
        onDoubleClick={() => !style.locked && dock()}
        onContextMenu={(event) => {
          event.preventDefault();
          setGripMenu({ x: cssX(event.clientX), y: cssY(event.clientY) });
        }}
      >
        <i />
        <i />
        <i />
      </span>
      <span className="quick-slots-pager" data-quick-page={page + 1} onWheel={(event) => setPage(page + (event.deltaY > 0 ? 1 : -1))}>
        <button type="button" title="Previous page of slots (or the mouse wheel here)" aria-label="Previous slot page" data-action="quickslots-page-up" onClick={() => setPage(page - 1)}>
          <Icon name="chevron-up" size={14} />
        </button>
        <b title={`Slot page ${page + 1} of ${SLOT_PAGES}`} aria-live="polite">{page + 1}</b>
        <button type="button" title="Next page of slots (or the mouse wheel here)" aria-label="Next slot page" data-action="quickslots-page-down" onClick={() => setPage(page + 1)}>
          <Icon name="chevron-down" size={14} />
        </button>
      </span>
      {shown.map((slot, at) => {
        const index = first + at;
        return (
        <button
          key={index}
          type="button"
          className={`quick-slot${slot ? " full" : ""}${over === index ? " over" : ""}`}
          data-quick-slot={index}
          title={slot ? `${slot.label}${slot.kind === "macro" ? ` (${slot.text})` : slot.kind === "dice" && slot.label !== slot.formula ? ` (${slot.formula})` : ""}: click or press F${at + 1}; right-click to edit or clear` : `Right-click to add a dice roll or macro, or drag anything here (F${at + 1})`}
          {...(slot ? slotDrag(slot) : {})}
          aria-label={slot ? `Open ${slot.label}` : `Empty quick slot ${at + 1}, page ${page + 1}`}
          onClick={() => slot && open(slot)}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ index, x: cssX(event.clientX), y: cssY(event.clientY) });
          }}
          onDragOver={(event) => {
            const types = [...event.dataTransfer.types];
            if (!types.includes(SLOT_DRAG) && !types.includes("text/plain")) return;
            event.preventDefault();
            setOver(index);
          }}
          onDragLeave={() => setOver((current) => (current === index ? -1 : current))}
          onDrop={(event) => {
            event.preventDefault();
            setOver(-1);
            const slot = linkFrom(event) ?? macroFrom(event);
            if (slot) set(index, slot);
          }}
        >
          {slot ? (
            <>
              <Icon name={LINK_ICON[slot.kind] ?? "book"} size={16} />
              <span>{slot.label}</span>
            </>
          ) : (
            <span className="quick-slot-number">F{at + 1}</span>
          )}
        </button>
        );
      })}
      <MediaPlayerDocked session={session} upright={upright} />
      {gripMenu ? (
        <div ref={gripMenuRef} {...({ popover: "manual" } as object)} className="quick-slot-menu quick-slots-grip-menu tray-menu" role="menu" aria-label="Quick slots: where the bar stands">
          <span className="quick-slot-menu-head">Quick slots</span>
          {(["bottom", "top", "left", "right"] as DockSide[]).map((side) => (
            <button key={side} type="button" role="menuitemradio" aria-checked={docked && style.dock === side} data-bar-action={`dock-${side}`} onClick={() => (setGripMenu(null), dock(side))}>
              {DOCK_WORDS[side]}
            </button>
          ))}
          {!docked ? (
            <button type="button" role="menuitemcheckbox" aria-checked={style.upright} data-bar-action="upright" onClick={() => (setGripMenu(null), setStyle({ upright: !style.upright }))}>
              {style.upright ? "Lay it flat" : "Stand it upright"}
            </button>
          ) : null}
          <button type="button" role="menuitemcheckbox" aria-checked={style.locked} data-bar-action="lock" onClick={() => (setGripMenu(null), setStyle({ locked: !style.locked }))}>
            {style.locked ? "Unlock (drag it again)" : "Lock it where it is"}
          </button>
          {session.role === "dm" ? (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={!mediaLayout.hidden}
              data-bar-action="media-player"
              onClick={() => (setGripMenu(null), mediaPlayerStore.update({ hidden: !mediaLayout.hidden, ...(mediaLayout.hidden ? { docked: true } : {}) }))}
            >
              {mediaLayout.hidden ? "Show media player" : "Hide media player"}
            </button>
          ) : null}
        </div>
      ) : null}
      {menu ? (
        <div ref={menuRef} {...({ popover: "manual" } as object)} className="quick-slot-menu tray-menu" role="menu" aria-label={`Quick slot F${(menu.index % SLOTS_PER_PAGE) + 1}`}>
          <span className="quick-slot-menu-head">{menuSlot ? menuSlot.label : `Quick slot F${(menu.index % SLOTS_PER_PAGE) + 1}`}</span>
          {menu.edit ? (
            <form
              className="quick-slot-rename quick-slot-edit"
              onSubmit={(event) => {
                event.preventDefault();
                const value = menu.edit!.value.trim().slice(0, 200);
                if (!value) return;
                const label = menu.edit!.label.trim().slice(0, 80) || value.slice(0, 40);
                if (menu.edit!.kind === "dice") set(menu.index, { kind: "dice", formula: value, label });
                else set(menu.index, { kind: "macro", text: value, label });
                setMenu(null);
              }}
            >
              <select aria-label="Slot type" value={menu.edit.kind} onChange={(event) => setMenu({ ...menu, edit: { ...menu.edit!, kind: event.target.value as "dice" | "macro" } })}>
                <option value="dice">Dice roll</option>
                <option value="macro">Chat macro</option>
              </select>
              <input aria-label="Label" placeholder="Label (e.g. Fireball)" value={menu.edit.label} maxLength={80} onChange={(event) => setMenu({ ...menu, edit: { ...menu.edit!, label: event.target.value } })} />
              <input autoFocus aria-label={menu.edit.kind === "dice" ? "Dice formula" : "Chat command or text"} placeholder={menu.edit.kind === "dice" ? "e.g. 8d6 or 1d20+5" : "e.g. /emote draws a sword"} value={menu.edit.value} maxLength={200} onChange={(event) => setMenu({ ...menu, edit: { ...menu.edit!, value: event.target.value } })} />
              <button type="submit" data-slot-action="edit-save">
                Save
              </button>
            </form>
          ) : menu.rename !== undefined && menuSlot ? (
            <form
              className="quick-slot-rename"
              onSubmit={(event) => {
                event.preventDefault();
                const label = (menu.rename ?? "").trim().slice(0, 80);
                if (label) set(menu.index, { ...menuSlot, label });
                setMenu(null);
              }}
            >
              <input autoFocus aria-label="The slot's name" value={menu.rename} maxLength={80} onChange={(event) => setMenu({ ...menu, rename: event.target.value })} />
              <button type="submit" data-slot-action="rename-save">
                Save
              </button>
            </form>
          ) : menuSlot ? (
            <>
              <button type="button" role="menuitem" data-slot-action="use" onClick={() => (setMenu(null), open(menuSlot))}>
                {USE_LABEL[menuSlot.kind] ?? "Open"}
              </button>
              <button type="button" role="menuitem" data-slot-action="rename" onClick={() => setMenu({ ...menu, rename: menuSlot.label })}>
                Rename…
              </button>
              {menuSlot.kind === "dice" || menuSlot.kind === "macro" ? (
                <button
                  type="button"
                  role="menuitem"
                  data-slot-action="edit"
                  onClick={() => setMenu({ ...menu, edit: { kind: menuSlot.kind, label: menuSlot.label, value: menuSlot.kind === "dice" ? menuSlot.formula : menuSlot.text } })}
                >
                  Edit {menuSlot.kind === "dice" ? "roll" : "macro"}…
                </button>
              ) : null}
              <button type="button" role="menuitem" data-slot-action="clear" className="danger" onClick={() => (setMenu(null), set(menu.index, null))}>
                Clear this slot
              </button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" data-slot-action="new-dice" onClick={() => setMenu({ ...menu, edit: { kind: "dice", label: "", value: "1d20" } })}>
                New dice roll…
              </button>
              <button type="button" role="menuitem" data-slot-action="new-macro" onClick={() => setMenu({ ...menu, edit: { kind: "macro", label: "", value: "" } })}>
                New chat macro…
              </button>
            </>
          )}
        </div>
      ) : null}
      {place ? (
        <button type="button" className="quick-slots-dock" title="Dock the quick slots back along their edge" aria-label="Dock quick slots" data-action="quickslots-dock" onClick={() => dock()}>
          <Icon name="dock" size={14} />
        </button>
      ) : null}
    </div>
  );
}
