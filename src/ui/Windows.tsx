import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import anchorMark from "../assets/maelstrom-mark.webp";
import type { QuickSlot } from "../session/useSession";
import { slotDrag } from "./QuickSlots";
import { BRAND } from "../../shared/brand.mjs";
import { Icon } from "./icons";
import { markDocking, openPopOut, PopOutResizeHandles, PopOutWindow, screenOffset, type ScreenPlace } from "./PopOut";
import { cssRect, cssX, cssY, pageZoom } from "./pageZoom";
import { getUiScale } from "./chatCommands";

// Floating windows over the desktop, as FG's: opened from the sidebar, moved
// by the title bar, resized from the corner, brought forward on a click.
// Each kind remembers where it was (in this browser). A window dragged past
// the edge of the main window, or sent out with its pop-out button, becomes a
// window of its own that can go on another monitor.

export type WindowKind = "folders" | "campaign" | "system" | "theater" | "assets" | "studio" | "imagelist" | "assistant" | "characters" | "party" | "combat" | "players" | "sheet" | "settings" | "themes" | "decals" | "wallpapers" | "gmicons" | "towers" | "deathmarkers" | "calendar" | "effects" | "clocks" | "motd" | "krits" | "library" | "dice" | "sound" | "books" | "book" | "bookpage" | "images" | "picture" | "notes" | "note" | "charselect" | "records" | "record" | "adventure" | "story" | "map" | "cards" | "ships" | "bookrecord" | "oracles" | "delve" | "sessionlog" | "readaloud";
type Placement = { x: number; y: number; w: number; h: number; out?: ScreenPlace | null; pinned?: boolean; onTop?: boolean };
// minimized: tucked away to the tray (still open: its state kept), brought back from the tray or its sidebar button.
export type OpenWindow = { key: string; kind: WindowKind; title: string; payload?: string; z: number; popped: boolean; minimized?: boolean } & Placement;

const DEFAULTS: Record<WindowKind, Placement> = {
  assistant: { x: 860, y: 60, w: 460, h: 700 },
  characters: { x: 404, y: 50, w: 940, h: 800 },
  sheet: { x: 404, y: 50, w: 860, h: 820 },
  party: { x: 404, y: 56, w: 760, h: 770 },
  // At the table's left edge, over the chat: the map's window opens to its right (firstPlace).
  combat: { x: 8, y: 50, w: 640, h: 560 },
  players: { x: 404, y: 100, w: 480, h: 360 },
  folders: { x: 404, y: 90, w: 460, h: 520 },
  campaign: { x: 404, y: 80, w: 460, h: 620 },
  system: { x: 404, y: 64, w: 700, h: 660 },
  // Opens right of Chat and below the top-center Stage banner so neither is covered by default.
  theater: { x: 404, y: 108, w: 900, h: 680 },
  // Compact, comfortable default for the tabbed Settings hub (right of Chat, never near full screen).
  settings: { x: 404, y: 64, w: 720, h: 700 },
  themes: { x: 404, y: 70, w: 620, h: 580 },
  decals: { x: 404, y: 70, w: 720, h: 600 },
  wallpapers: { x: 404, y: 80, w: 720, h: 600 },
  dice: { x: 404, y: 56, w: 600, h: 780 },
  gmicons: { x: 404, y: 90, w: 640, h: 520 },
  towers: { x: 404, y: 100, w: 640, h: 520 },
  deathmarkers: { x: 404, y: 80, w: 680, h: 720 },
  calendar: { x: 404, y: 60, w: 980, h: 640 },
  effects: { x: 404, y: 80, w: 640, h: 640 },
  clocks: { x: 404, y: 70, w: 720, h: 520 },
  motd: { x: 404, y: 120, w: 520, h: 480 },
  readaloud: { x: 420, y: 70, w: 560, h: 420 },
  sessionlog: { x: 404, y: 90, w: 640, h: 640 },
  krits: { x: 404, y: 110, w: 600, h: 440 },
  ships: { x: 140, y: 40, w: 960, h: 780 },
  oracles: { x: 404, y: 70, w: 560, h: 680 },
  delve: { x: 404, y: 80, w: 560, h: 620 },
  // Beside the Party Sheet (characters are dragged from here onto it) and below the live Stage banner.
  charselect: { x: 960, y: 112, w: 560, h: 420 },
  records: { x: 404, y: 65, w: 560, h: 660 },
  adventure: { x: 404, y: 80, w: 420, h: 620 },
  story: { x: 480, y: 90, w: 560, h: 640 },
  record: { x: 420, y: 90, w: 520, h: 600 },
  bookrecord: { x: 460, y: 110, w: 520, h: 600 },
  imagelist: { x: 404, y: 70, w: 640, h: 680 },
  studio: { x: 30, y: 40, w: 1500, h: 900 },
  assets: { x: 160, y: 60, w: 980, h: 700 },
  library: { x: 404, y: 80, w: 620, h: 640 },
  sound: { x: 404, y: 70, w: 620, h: 640 },
  // Wide and tall enough to show the first row of module covers and their Active/Players checkboxes without clipping.
  books: { x: 404, y: 64, w: 620, h: 740 },
  book: { x: 150, y: 44, w: 1120, h: 780 },
  bookpage: { x: 480, y: 90, w: 620, h: 660 },
  images: { x: 190, y: 56, w: 960, h: 720 },
  picture: { x: 560, y: 70, w: 720, h: 600 },
  notes: { x: 404, y: 80, w: 420, h: 480 },
  note: { x: 700, y: 70, w: 420, h: 620 },
  // Ability cards: wide and low, a hand along the bottom of the table.
  cards: { x: 240, y: 250, w: 1000, h: 560 },
  // The map (FG's image window): as big as the desktop leaves room for.
  map: { x: 12, y: 52, w: 1600, h: 1100 },
};
// Kinds that stay in the main window (none now: the map pops out as the rest do).
const STAYS_IN: WindowKind[] = [];
// Kinds that open tall enough to show all they hold (a short list), never cut off with a scroll bar.
const FIT_CONTENT: WindowKind[] = ["players", "folders", "campaign"];
// Kinds that stay behind every other window: the map, so a window put on top of it is never hidden by it.
const AT_BACK: WindowKind[] = ["map"];
// Where a kind opens the first time: the map fills the desktop between the menu bar and the sidebar.
function firstPlace(kind: WindowKind): Placement {
  if (kind === "map" && typeof document !== "undefined") {
    const surface = cssRect(document.querySelector(".desktop-surface"));
    // The table's right side, the left column kept for the combat tracker and the chat (a wide screen; a narrow one
    // gets the whole table). Behind every window is the map's other place, chosen from its title bar.
    const left = surface && surface.width >= 1500 ? DEFAULTS.combat.x + DEFAULTS.combat.w + 8 : 6;
    if (surface && surface.width > 200 && surface.height > 200) return { x: Math.round(surface.left + left), y: Math.round(surface.top + 6), w: Math.round(surface.width - left - 6), h: Math.round(surface.height - 12) };
  }
  // A first opening stays left of the sidebar (Character Selection at its usual spot covered the sidebar's
  // buttons on a screen under ~1800 px); where the person moves it later is theirs.
  const place = DEFAULTS[kind];
  if (typeof document !== "undefined" && place) {
    const surface = cssRect(document.querySelector(".desktop-surface"));
    if (kind === "charselect" && surface) {
      // Fit the first roster beside chat on smaller screens. Remembered placements
      // bypass firstPlace so a player's own choice still wins.
      const chat = cssRect(document.querySelector(".desktop > .chat-dock[data-anchored]"));
      if (chat) {
        const available = Math.floor(surface.right - chat.right - 20);
        const w = Math.min(place.w, Math.max(340, available));
        return { ...place, w, x: Math.min(place.x, Math.round(surface.right - w - 10)) };
      }
    }
    if (surface && surface.width > 400 && place.x + place.w > surface.right - 6) return { ...place, x: Math.max(Math.round(surface.left), Math.round(surface.right - place.w - 10)) };
  }
  return place;
}

// What in a window's title bar is a control of its own, not a handle to move the window by.
const CONTROLS = "button, input, select, textarea, a, label, [role=button], [role=menu], [role=menuitem], [contenteditable=true], [data-no-drag]";

// Whether the map fills the table behind the windows (kept per screen; a window of its own until chosen).
function readBackdrop() {
  try {
    return window.localStorage.getItem("kraken-map-backdrop") === "1";
  } catch {
    return false;
  }
}

// The height of a window's own title bar, which a window of its own does not need.
const TITLE = 34;

// Where a window was left, kept per kind (Modules, the Books window opened
// at Activation, is a window of its own, apart from Books).
const memoryOf = (kind: WindowKind, payload?: string) => (kind === "books" && payload === "activation" ? "modules" : kind);
function remembered(kind: WindowKind, payload?: string): Placement {
  try {
    const saved = JSON.parse(window.localStorage.getItem(`kraken-window:${memoryOf(kind, payload)}`) ?? "null");
    // A window of its own last seen minimized (parked by Windows at -32000), or opened in a plain browser tab
    // (where auto-popups are blocked or hidden behind the IDE/browser), opens inside the desktop instead.
    const parked = !window.kraken || (saved?.out && (saved.out.sx <= -30000 || saved.out.sy <= -30000));
    if (saved && [saved.x, saved.y, saved.w, saved.h].every((value) => Number.isFinite(value))) {
      return { x: saved.x, y: saved.y, w: saved.w, h: saved.h, out: parked ? null : (saved.out ?? null), ...(saved.pinned ? { pinned: true } : {}), ...(saved.onTop ? { onTop: true } : {}) };
    }
  } catch {
    /* no memory: defaults */
  }
  return firstPlace(kind);
}

function remember(kind: WindowKind, placement: Placement, payload?: string) {
  try {
    window.localStorage.setItem(
      `kraken-window:${memoryOf(kind, payload)}`,
      JSON.stringify({ x: placement.x, y: placement.y, w: placement.w, h: placement.h, out: placement.out ?? null, ...(placement.pinned ? { pinned: true } : {}), ...(placement.onTop ? { onTop: true } : {}) }),
    );
  } catch {
    /* only the position is lost */
  }
}

type Manager = {
  windows: OpenWindow[];
  open: (kind: WindowKind, title: string, payload?: string) => void;
  // from: the window whose button this is (Settings' Dice): that window aside, a window on top closes.
  toggle: (kind: WindowKind, title: string, payload?: string, from?: string) => void;
  close: (key: string) => void;
  focus: (key: string) => void;
  // Tucked away to the tray, and back where it was, in front.
  minimize: (key: string) => void;
  setTitle: (key: string, title: string) => void;
  restore: (key: string) => void;
  // keep false: where it is shown only (squeezed onto a smaller screen), not where the person put it.
  move: (key: string, placement: Partial<Placement>, keep?: boolean) => void;
  isOpen: (kind: WindowKind) => boolean;
  // Out to a window of its own (at that place on the screen), and back in.
  // Pin to position (locks window in place & remembers it) and Always on top (floats above other windows / OS windows).
  togglePin: (key: string) => void;
  toggleOnTop: (key: string) => void;
  popOut: (key: string, place?: ScreenPlace) => boolean;
  dockBack: (key: string) => void;
  popup: (key: string) => Window | undefined;
};

const WindowContext = createContext<Manager | null>(null);
// A window's title bar has room for its content's own tools (the map's toolbars), so they sit on
// the window's edge, not over what it shows. null: no title bar (the map behind every window).
const WindowSlot = createContext<HTMLElement | null>(null);
export const useWindowSlot = () => useContext(WindowSlot);

export function useWindows(): Manager {
  const manager = useContext(WindowContext);
  if (!manager) throw new Error("useWindows outside WindowProvider");
  return manager;
}

export function WindowProvider({ children }: { children: ReactNode }) {
  const [windows, setWindows] = useState<OpenWindow[]>([]);
  const top = useRef(10);
  const popups = useRef(new Map<string, Window>());

  // Windows of their own go when the table does.
  useEffect(() => {
    const all = popups.current;
    const closeAll = () => all.forEach((child) => child.close());
    window.addEventListener("pagehide", closeAll);
    return () => {
      window.removeEventListener("pagehide", closeAll);
      closeAll();
      all.clear();
    };
  }, []);

  // A kind last left in a window of its own opens there again, if the browser lets it.
  const place = useCallback((key: string, title: string, placement: Placement): { popped: boolean } & Placement => {
    if (placement.out) {
      const existing = popups.current.get(key);
      const child = existing && !existing.closed ? existing : openPopOut(title, placement.out);
      if (child) {
        popups.current.set(key, child);
        return { ...placement, popped: true };
      }
    }
    return { ...fitToScreen(placement), out: null, popped: false };
  }, []);

  const focus = useCallback((key: string) => {
    setWindows((current) => {
      const target = current.find((item) => item.key === key);
      if (!target || (AT_BACK.includes(target.kind) && !target.onTop)) return current;
      const highest = current.reduce((max, item) => (item.z > max ? item.z : max), 0);
      if (target.z >= highest) return current;
      return current.map((item) => (item.key === key ? { ...item, z: ++top.current } : item));
    });
  }, []);
  const zFor = (kind: WindowKind) => (AT_BACK.includes(kind) ? 0 : ++top.current);

  const open = useCallback(
    (kind: WindowKind, title: string, payload?: string) => {
      const key = payload ? `${kind}:${payload}` : kind;
      const existing = windows.find((item) => item.key === key);
      if (existing?.popped) {
        const child = popups.current.get(key);
        if (child && !child.closed) {
          if (existing.title !== title) setWindows((current) => current.map((item) => (item.key === key ? { ...item, title } : item)));
          showPopOut(child);
          return;
        }
        popups.current.delete(key);
        setWindows((current) => current.map((item) => (item.key === key ? { ...item, title, popped: false, out: null, minimized: false, z: AT_BACK.includes(item.kind) && !item.onTop ? item.z : ++top.current } : item)));
        return;
      }
      if (existing) {
        setWindows((current) => current.map((item) => (item.key === key ? { ...item, title, minimized: false, z: AT_BACK.includes(item.kind) && !item.onTop ? item.z : ++top.current } : item)));
        return;
      }
      // Opened here, not in a state update, so the browser sees the click that asked for it.
      const saved = remembered(kind, payload);
      const offset = windows.filter((item) => item.kind === kind).length * 28;
      const out = saved.out ? { ...saved.out, sx: saved.out.sx + offset, sy: saved.out.sy + offset } : null;
      const placed = place(key, title, { ...saved, x: saved.x + offset, y: saved.y + offset, out });
      setWindows((current) =>
        current.some((item) => item.key === key)
          ? current.map((item) => (item.key === key ? { ...item, title, minimized: false } : item))
          : [...current, { key, kind, title, payload, z: zFor(kind), ...placed }],
      );
    },
    [windows, place],
  );

  const close = useCallback((key: string) => {
    popups.current.get(key)?.close();
    popups.current.delete(key);
    setWindows((current) => current.filter((item) => item.key !== key));
  }, []);

  const minimize = useCallback((key: string) => {
    setWindows((current) => current.map((item) => (item.key === key && !item.popped ? { ...item, minimized: true } : item)));
  }, []);
  const restore = useCallback((key: string) => {
    setWindows((current) => current.map((item) => (item.key === key ? { ...item, minimized: false, z: AT_BACK.includes(item.kind) && !item.onTop ? item.z : ++top.current } : item)));
  }, []);

  const toggle = useCallback(
    (kind: WindowKind, title: string, payload?: string, from?: string) => {
      const key = payload ? `${kind}:${payload}` : kind;
      const existing = windows.find((item) => item.key === key);
      const effZ = (item: OpenWindow) => (item.onTop ? 1000 : 100) + item.z;
      // On top: in front of every window but the one whose button this is (a click on it raised that one).
      const highest = Math.max(0, ...windows.filter((item) => item.key !== from && !item.minimized && !item.popped).map(effZ));
      // Tucked away: its button brings it back, in front.
      if (existing?.minimized) {
        restore(key);
        return;
      }
      // Out in a window of its own: the button closes it, as it closes any
      // window (a window of its own out of sight never holds the button);
      // minimized, the button brings it back instead.
      if (existing?.popped) {
        const child = popups.current.get(key);
        const ask = window.kraken?.popOutMinimized;
        if (child && !child.closed && ask) void ask(child.name).then((minimized) => (minimized ? showPopOut(child) : close(key)));
        else close(key);
        return;
      }
      if (existing && (effZ(existing) >= highest || (AT_BACK.includes(existing.kind) && !existing.onTop))) {
        close(key);
        return;
      }
      if (existing) {
        focus(key);
        return;
      }
      const placed = place(key, title, remembered(kind, payload));
      setWindows((current) => (current.some((item) => item.key === key) ? current : [...current, { key, kind, title, payload, z: zFor(kind), ...placed }]));
    },
    [windows, place, close, focus, restore],
  );

  const move = useCallback((key: string, placement: Partial<Placement>, keep = true) => {
    setWindows((current) =>
      current.map((item) => {
        if (item.key !== key) return item;
        const next = { ...item, ...placement };
        if (keep) remember(item.kind, next, item.payload);
        return next;
      }),
    );
  }, []);

  const popOut = useCallback(
    (key: string, at?: ScreenPlace) => {
      const item = windows.find((entry) => entry.key === key);
      if (!item || STAYS_IN.includes(item.kind)) return false;
      // Once: a drag past the edge asks on every move until the window's state catches up.
      const open = popups.current.get(key);
      if (item.popped || (open && !open.closed)) return true;
      const scale = window.kraken ? getUiScale() : pageZoom();
      const offset = screenOffset(scale);
      const out = at ?? { sx: Math.round(offset.x + item.x * scale), sy: Math.round(offset.y + item.y * scale), w: Math.round(item.w * scale), h: Math.max(200, Math.round((item.h - TITLE) * scale)) };
      const child = openPopOut(item.title, out);
      if (!child) return false;
      popups.current.set(key, child);
      setWindows((current) => current.map((entry) => (entry.key === key ? { ...entry, popped: true, out } : entry)));
      remember(item.kind, { ...item, out }, item.payload);
      return true;
    },
    [windows],
  );

  const dockBack = useCallback((key: string) => {
    const child = popups.current.get(key);
    popups.current.delete(key);
    const scale = window.kraken ? getUiScale() : pageZoom();
    const offset = screenOffset(scale);
    // Back in the main window, converting OS DIPs back into CSS pixels.
    const at =
      child && !child.closed
        ? {
            x: Math.round((child.screenX - offset.x) / scale),
            y: Math.round((child.screenY - offset.y) / scale),
            w: Math.round(window.kraken ? child.innerWidth : child.innerWidth / scale),
            h: Math.round((window.kraken ? child.innerHeight : child.innerHeight / scale) + TITLE),
          }
        : null;
    // Mark as docking BEFORE closing so child's pagehide never fires onClosed() and deletes the window.
    markDocking(child);
    setWindows((current) =>
      current.map((item) => {
        if (item.key !== key) return item;
        const from = at ?? item;
        const next = { ...item, ...fitToScreen({ x: from.x, y: from.y, w: Math.max(320, from.w), h: Math.max(220, from.h) }), popped: false, out: null, z: ++top.current };
        remember(item.kind, next, item.payload);
        return next;
      }),
    );
    child?.close();
  }, []);

  const setTitle = useCallback((key: string, title: string) => {
    setWindows((current) => {
      const idx = current.findIndex((item) => item.key === key);
      if (idx < 0 || current[idx].title === title) return current;
      const next = current.slice();
      next[idx] = { ...current[idx], title };
      return next;
    });
  }, []);

  const togglePin = useCallback((key: string) => {
    setWindows((current) =>
      current.map((item) => {
        if (item.key !== key) return item;
        const next = { ...item, pinned: !item.pinned };
        remember(item.kind, next, item.payload);
        const child = popups.current.get(key);
        if (child && !child.closed) void window.kraken?.popOutPin?.(child.name, Boolean(next.pinned));
        return next;
      }),
    );
  }, []);

  const toggleOnTop = useCallback((key: string) => {
    setWindows((current) =>
      current.map((item) => {
        if (item.key !== key) return item;
        const onTop = !item.onTop;
        const next = { ...item, onTop, z: onTop ? ++top.current : item.z };
        remember(item.kind, next, item.payload);
        const child = popups.current.get(key);
        if (child && !child.closed) void window.kraken?.popOutOnTop?.(child.name, onTop);
        return next;
      }),
    );
  }, []);

  const value = useMemo<Manager>(
    () => ({
      windows,
      open,
      toggle,
      close,
      focus,
      minimize,
      restore,
      move,
      togglePin,
      toggleOnTop,
      popOut,
      dockBack,
      setTitle,
      popup: (key) => popups.current.get(key),
      isOpen: (kind) => windows.some((item) => item.kind === kind),
    }),
    [windows, open, toggle, close, focus, minimize, restore, move, togglePin, toggleOnTop, popOut, dockBack, setTitle],
  );
  return <WindowContext.Provider value={value}>{children}</WindowContext.Provider>;
}

// A window of its own to the front, restored first if it was minimized (focus alone leaves it minimized).
function showPopOut(child: Window | undefined) {
  if (!child || child.closed) return;
  const show = window.kraken?.popOutShow;
  if (show) void show(child.name).then((shown) => shown || child.focus());
  else child.focus();
}

function fitToScreen(place: Placement): Placement {
  // In CSS pixels: clamp strictly inside the visible desktop surface (left of the sidebar, below the menubar,
  // and clear of the bottom Quick Slots + minimized tray) so no window hangs off the recording monitor.
  const zoom = typeof window === "undefined" ? 1 : pageZoom();
  const winW = typeof window === "undefined" ? 1400 : window.innerWidth / zoom;
  const winH = typeof window === "undefined" ? 900 : window.innerHeight / zoom;
  const surface = typeof document !== "undefined" ? cssRect(document.querySelector(".desktop-surface")) : null;
  const left = surface && surface.width > 200 ? Math.max(6, Math.round(surface.left + 6)) : 6;
  const right = surface && surface.width > 200 ? Math.round(surface.right - 8) : Math.round(winW - 10);
  const top = surface && surface.height > 200 ? Math.max(52, Math.round(surface.top + 8)) : 52;
  // The bottom bar may use two rows. Its measured top accounts for both UI
  // scales and a horizontal scrollbar when chat has been stretched very wide.
  const bar = typeof document !== "undefined" ? cssRect(document.querySelector('.quick-slots[data-dock="bottom"]')) : null;
  const bottom = Math.max(top + 240, Math.floor(Math.min(winH - 86, bar ? bar.top - 10 : winH)));
  const maxW = Math.max(320, right - left);
  const maxH = Math.max(240, bottom - top);
  const w = Math.min(place.w, maxW);
  const h = Math.min(place.h, maxH);
  return { w, h, x: Math.min(Math.max(left, place.x), Math.max(left, right - w)), y: Math.min(Math.max(top, place.y), Math.max(top, bottom - h)) };
}

// One window's frame: a title bar to drag, pop-out and close buttons, a resize
// corner. Dragged past the edge of the main window it pops out, and keeps
// following the pointer until it is let go.
// The anchor a record's window carries (FG's link icon): dragged anywhere that takes a link.
type ResizeDir = "se" | "sw" | "ne" | "nw" | "e" | "s" | "w";

function resizeBounds() {
  const zoom = typeof window === "undefined" ? 1 : pageZoom();
  const winW = typeof window === "undefined" ? 1400 : window.innerWidth / zoom;
  const winH = typeof window === "undefined" ? 900 : window.innerHeight / zoom;
  const surface = typeof document !== "undefined" ? cssRect(document.querySelector(".desktop-surface")) : null;
  const minX = surface && surface.width > 200 ? Math.max(4, Math.round(surface.left + 4)) : 4;
  const maxRight = surface && surface.width > 200 ? Math.round(surface.right - 4) : Math.round(winW - 6);
  const minY = surface && surface.height > 200 ? Math.max(44, Math.round(surface.top + 4)) : 44;
  const maxBottom = Math.max(minY + 240, Math.round(winH - 12));
  return { minX, maxRight, minY, maxBottom, maxW: Math.max(320, maxRight - minX), maxH: Math.max(220, maxBottom - minY) };
}

function clampResize(place: Placement, dir: ResizeDir, dx: number, dy: number): Partial<Placement> {
  const MIN_W = 320;
  const MIN_H = 220;
  const bounds = resizeBounds();
  let x = place.x;
  let y = place.y;
  let w = place.w;
  let h = place.h;

  if (dir === "se" || dir === "ne" || dir === "e") {
    const maxWFromX = Math.max(MIN_W, Math.min(bounds.maxW, bounds.maxRight - x));
    w = Math.round(Math.min(maxWFromX, Math.max(MIN_W, place.w + dx)));
  } else if (dir === "sw" || dir === "nw" || dir === "w") {
    const right = place.x + place.w;
    const minLeft = Math.max(bounds.minX, right - bounds.maxW);
    const nextX = Math.round(Math.min(right - MIN_W, Math.max(minLeft, place.x + dx)));
    x = nextX;
    w = Math.round(right - nextX);
  }

  if (dir === "se" || dir === "sw" || dir === "s") {
    const maxHFromY = Math.max(MIN_H, Math.min(bounds.maxH, bounds.maxBottom - y));
    h = Math.round(Math.min(maxHFromY, Math.max(MIN_H, place.h + dy)));
  } else if (dir === "ne" || dir === "nw") {
    const bottom = place.y + place.h;
    const minTop = Math.max(bounds.minY, bottom - bounds.maxH);
    const nextY = Math.round(Math.min(bottom - MIN_H, Math.max(minTop, place.y + dy)));
    y = nextY;
    h = Math.round(bottom - nextY);
  }

  return { x, y, w, h };
}

export function FloatingWindow({ item, children, link }: { item: OpenWindow; children: ReactNode; link?: QuickSlot | null }) {
  const { focus, move, close, popOut, dockBack, popup, minimize, togglePin, toggleOnTop } = useWindows();
  const drag = useRef<{
    mode: "move" | "size";
    dir?: ResizeDir;
    pointerId: number;
    startX: number;
    startY: number;
    grabX: number;
    grabY: number;
    place: Placement;
  } | null>(null);
  const dragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanup.current?.(), []);
  const live = useRef({ item, move, popOut, popup });
  live.current = { item, move, popOut, popup };

  // A window that shows all it holds: grown on opening until nothing is cut off (as far as the screen allows).
  const body = useRef<HTMLDivElement | null>(null);
  // The title bar's room for the content's own tools (useWindowSlot).
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (item.popped || !FIT_CONTENT.includes(item.kind) || !body.current) return;
    const element = body.current;
    const short = element.scrollHeight - element.clientHeight;
    if (short > 1) move(item.key, fitToScreen({ ...item, h: item.h + short + 2 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.key, item.popped]);

  useEffect(() => {
    if (item.popped) return;
    // The main window resized: the window fitted from where it was put (kept), not from where a smaller screen
    // squeezed it, and that squeeze is not kept (a window opened before the app is maximized comes back to its place).
    const onResize = () => {
      // Never fight an active user move/resize drag (prevents snap-back strobing loops).
      if (drag.current) return;
      const now = live.current.item;
      // Multi-instance windows (notes, records, sheets) share one remembered(kind) slot, so keep each window's live position on resize.
      const base = now.key !== now.kind && now.payload !== "activation" ? now : remembered(now.kind, now.payload);
      move(now.key, fitToScreen({ ...now, x: base.x, y: base.y, w: base.w, h: base.h }), false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [item.key, item.kind, item.payload, item.popped, move]);

  // The drag is followed on the whole main window, so it carries on after the
  // frame has left the page for a window of its own.
  // The content's tools are drawn into the title bar from its own side (a portal): their presses reach the title bar's
  // handlers only as the page's own events. Pressed on the toolbar's empty space, not a control, the window moves.
  const beginRef = useRef<(event: PointerEvent) => void>(() => undefined);
  useEffect(() => {
    if (!slot || item.popped) return;
    const press = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (target === slot || target.closest(CONTROLS)) return;
      beginRef.current(event);
    };
    slot.addEventListener("pointerdown", press);
    return () => slot.removeEventListener("pointerdown", press);
  }, [slot, item.popped]);
  const begin = (mode: "move" | "size", dir: ResizeDir = "se") => (event: React.PointerEvent | PointerEvent) => {
    if (event.button !== 0) return;
    if (mode === "move" && (event.target as HTMLElement).closest("button")) return;
    if (live.current.item.pinned) {
      focus(item.key);
      return;
    }
    event.preventDefault();
    if (mode === "size") event.stopPropagation();
    focus(item.key);
    dragCleanup.current?.();
    const captureEl = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    const pointerId = event.pointerId;
    try {
      captureEl?.setPointerCapture?.(pointerId);
    } catch {
      // Synthetic or cross-origin pointer events may not support capture.
    }
    const nowItem = live.current.item;
    drag.current = {
      mode,
      dir,
      pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabX: event.clientX - nowItem.x,
      grabY: event.clientY - nowItem.y,
      place: { x: nowItem.x, y: nowItem.y, w: nowItem.w, h: nowItem.h },
    };
    document.documentElement.classList.add("window-dragging");
    let rafId = 0;
    let pendingPatch: Partial<Placement> | null = null;
    const flushPatch = () => {
      rafId = 0;
      const patch = pendingPatch;
      pendingPatch = null;
      if (!patch || !drag.current) return;
      live.current.move(live.current.item.key, patch, false);
    };
    const schedulePatch = (patch: Partial<Placement>) => {
      pendingPatch = patch;
      if (!rafId) rafId = window.requestAnimationFrame(flushPatch);
    };
    const during = (moveEvent: PointerEvent) => {
      const current = drag.current;
      if (!current || moveEvent.pointerId !== current.pointerId) return;
      // Guard against dropped pointerup (cursor left viewport, hit taskbar, or trackpad lift):
      // if the primary mouse button is no longer pressed, end the drag immediately so it can never run away.
      if (moveEvent.pointerType === "mouse" && (moveEvent.buttons & 1) === 0) {
        finish();
        return;
      }
      const { item: now, popOut: out, popup: child } = live.current;
      if (current.mode === "size") {
        const dx = cssX(moveEvent.clientX - current.startX);
        const dy = cssY(moveEvent.clientY - current.startY);
        schedulePatch(clampResize(current.place, current.dir ?? "se", dx, dy));
        return;
      }
      if (now.popped) {
        child(now.key)?.moveTo(moveEvent.screenX - current.grabX, moveEvent.screenY - current.grabY);
        return;
      }
      const outside = moveEvent.clientX <= 0 || moveEvent.clientY <= 0 || moveEvent.clientX >= window.innerWidth - 1 || moveEvent.clientY >= window.innerHeight - 1;
      const scale = window.kraken ? getUiScale() : 1;
      if (outside && out(now.key, { sx: moveEvent.screenX - current.grabX, sy: moveEvent.screenY - current.grabY, w: Math.round(now.w * scale), h: Math.max(200, Math.round((now.h - TITLE) * scale)) })) return;
      // Not held inside the main window: only the title bar has to stay in reach.
      schedulePatch({
        // The pointer's travel and the screen in CSS pixels (a player's UI scale zooms the page).
        x: Math.round(Math.min(Math.max(80 - now.w, current.place.x + cssX(moveEvent.clientX - current.startX)), window.innerWidth / pageZoom() - 80)),
        y: Math.round(Math.min(Math.max(0, current.place.y + cssY(moveEvent.clientY - current.startY)), window.innerHeight / pageZoom() - 40)),
      });
    };
    const onPointerEnd = (endEvent: PointerEvent) => {
      if (drag.current && endEvent.pointerId !== drag.current.pointerId) return;
      finish();
    };
    const onVisibility = () => {
      if (document.hidden) finish();
    };
    const cleanup = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (pendingPatch && drag.current) {
        live.current.move(live.current.item.key, pendingPatch, false);
        pendingPatch = null;
      }
      try {
        if (captureEl?.hasPointerCapture?.(pointerId)) captureEl.releasePointerCapture(pointerId);
      } catch {
        // Already released or unmounted.
      }
      document.documentElement.classList.remove("window-dragging");
      drag.current = null;
      window.removeEventListener("pointermove", during);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      window.removeEventListener("blur", finish);
      document.removeEventListener("visibilitychange", onVisibility);
      if (dragCleanup.current === cleanup) dragCleanup.current = null;
    };
    const finish = () => {
      const was = drag.current;
      cleanup();
      if (was && !live.current.item.popped) {
        const now = live.current.item;
        remember(now.kind, now, now.payload);
      }
    };
    dragCleanup.current = cleanup;
    window.addEventListener("pointermove", during);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    window.addEventListener("blur", finish);
    document.addEventListener("visibilitychange", onVisibility);
  };
  beginRef.current = begin("move");

  // FG's image back panel and Foundry's canvas: a map may fill the table behind every window (this screen's choice).
  const [backdrop, setBackdrop] = useState(() => item.kind === "map" && readBackdrop());
  const [surface, setSurface] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!backdrop) return;
    const measure = () => {
      // In CSS pixels: a player's UI scale is the page's zoom (the box is measured zoomed, the window's sizes are not).
      const box = cssRect(document.querySelector(".desktop-surface"));
      if (box && box.width > 100) setSurface({ x: box.left, y: box.top, w: box.width, h: box.height });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [backdrop]);
  const setBack = (on: boolean) => {
    setBackdrop(on);
    try {
      window.localStorage.setItem("kraken-map-backdrop", on ? "1" : "0");
    } catch {
      /* remembered for this sitting only */
    }
  };

  const child = item.popped ? popup(item.key) : undefined;
  // Keep popped-out OS windows synced with this window's Always-on-top & Pin-to-position toggles.
  useEffect(() => {
    if (!item.popped || !child || child.closed) return;
    const sync = () => {
      if (child.closed) return;
      void window.kraken?.popOutOnTop?.(child.name, Boolean(item.onTop));
      void window.kraken?.popOutPin?.(child.name, Boolean(item.pinned));
    };
    sync();
    // Apply again after Electron registers the newly opened child window in popOutWindows.
    const t = window.setTimeout(sync, 180);
    return () => window.clearTimeout(t);
  }, [item.popped, child, item.onTop, item.pinned]);
  if (backdrop && !item.popped && surface) {
    return (
      <section className="window window-backdrop" data-window={item.kind} data-backdrop="on" aria-label={`${item.title} (behind every window)`} style={{ left: surface.x, top: surface.y, width: surface.w, height: surface.h, zIndex: 1 }}>
        <div className="window-backdrop-controls">
          {link ? (
            <img
              className="window-anchor"
              src={anchorMark}
              alt=""
              data-window-anchor={item.key}
              title={`${link.label}: drag this to link it anywhere (a quick slot, a note, chat)`}
              onPointerDown={(event) => event.stopPropagation()}
              {...slotDrag(link)}
            />
          ) : null}
          <button type="button" className="window-close" data-action="map-window" title="Back into a window of its own" aria-label={`${item.title}: back into a window`} onClick={() => setBack(false)}>
            <Icon name="dock" size={15} />
          </button>
          <button type="button" className="window-close" aria-label={`Close ${item.title}`} onClick={() => close(item.key)}>
            <Icon name="close" size={15} />
          </button>
        </div>
        <div className="window-body">{children}</div>
      </section>
    );
  }
  if (item.popped && child) {
    const frameless = Boolean(window.kraken);
    return (
      <PopOutWindow child={child} title={`${item.title} · ${BRAND.short}`} onClosed={() => close(item.key)} onPlaced={(out) => { if (!live.current.item.pinned) move(item.key, { out }); }}>
        <section className="window popped" data-window={item.kind} data-frameless={frameless ? "true" : undefined} data-pinned={item.pinned ? "true" : undefined} data-ontop={item.onTop ? "true" : undefined} aria-label={item.title}>
          <header className="popout-bar">
            {link ? (
              <img
                className="window-anchor"
                src={anchorMark}
                alt=""
                data-window-anchor={item.key}
                title={`${link.label}: drag this to link it anywhere (a quick slot, the party sheet, the combat tracker, a note, a story entry, chat)`}
                onPointerDown={(event) => event.stopPropagation()}
                {...slotDrag(link)}
              />
            ) : null}
            <span>{item.title}</span>
            <div className="window-tools" ref={setSlot} />
            <button
              type="button"
              className={item.pinned ? "window-close on" : "window-close"}
              data-action="window-pin"
              aria-pressed={Boolean(item.pinned)}
              title={item.pinned ? "Pinned in place: click to unlock position & size" : "Pin to position: locks this window where it sits"}
              aria-label={item.pinned ? `Unpin ${item.title}` : `Pin ${item.title} to position`}
              onClick={() => togglePin(item.key)}
            >
              <Icon name="pin" size={15} />
            </button>
            <button
              type="button"
              className={item.onTop ? "window-close on" : "window-close"}
              data-action="window-ontop"
              aria-pressed={Boolean(item.onTop)}
              title={item.onTop ? "Always on top (on): click to let other windows cover it" : "Always on top: keeps this window above all others"}
              aria-label={`Always on top: ${item.title}`}
              onClick={() => toggleOnTop(item.key)}
            >
              <Icon name="ontop" size={15} />
            </button>
            <button type="button" className="window-close" title="Back into the main window" aria-label={`Put ${item.title} back in the main window`} onClick={() => dockBack(item.key)}>
              <Icon name="dock" size={16} />
            </button>
            {frameless ? (
              <>
                <span className="popout-win-sep" aria-hidden="true" />
                <button type="button" className="window-close" data-action="popout-minimize" title="Minimize" aria-label={`Minimize ${item.title}`} onClick={() => void window.kraken?.popOutMinimize?.(child.name)}>
                  <Icon name="minimize" size={15} />
                </button>
                {item.pinned ? null : (
                  <button type="button" className="window-close" data-action="popout-maximize" title="Maximize / Restore" aria-label={`Maximize ${item.title}`} onClick={() => void window.kraken?.popOutMaximize?.(child.name)}>
                    <Icon name="maximize" size={13} />
                  </button>
                )}
                <button type="button" className="window-close popout-btn-close" data-action="popout-close" title="Close" aria-label={`Close ${item.title}`} onClick={() => close(item.key)}>
                  <Icon name="close" size={16} />
                </button>
              </>
            ) : null}
          </header>
          <div className="window-body">
            <WindowSlot.Provider value={slot}>{children}</WindowSlot.Provider>
          </div>
          {frameless ? <PopOutResizeHandles child={child} disabled={Boolean(item.pinned)} /> : null}
        </section>
      </PopOutWindow>
    );
  }

  return (
    <section
      className={item.pinned ? "window pinned" : "window"}
      data-window={item.kind}
      data-pinned={item.pinned ? "true" : undefined}
      data-ontop={item.onTop ? "true" : undefined}
      role="dialog"
      aria-label={item.title}
      data-minimized={item.minimized ? "true" : undefined}
      // Minimized: out of sight, its content kept as it was (a map's walls half drawn, a sheet's tab).
      style={{ left: item.x, top: item.y, width: item.w, height: item.h, zIndex: (item.onTop ? 1000 : 100) + item.z, ...(item.minimized ? { display: "none" } : {}) }}
      onPointerDown={() => focus(item.key)}
    >
      <header
        className="window-title"
        onPointerDown={begin("move")}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest(CONTROLS)) return;
          if (!item.pinned) move(item.key, fitToScreen(firstPlace(item.kind)));
        }}
      >
        {link ? (
          <img
            className="window-anchor"
            src={anchorMark}
            alt=""
            data-window-anchor={item.key}
            title={`${link.label}: drag this to link it anywhere (a quick slot, the party sheet, the combat tracker, a note, a story entry, chat)`}
            onPointerDown={(event) => event.stopPropagation()}
            {...slotDrag(link)}
          />
        ) : null}
        <span>{item.title}</span>
        {/* A window's own tools in its title bar (the map's toolbar): its controls keep their presses; the bar's empty
            space between them still moves the window, as the rest of the title does. */}
        <div
          className="window-tools"
          ref={setSlot}
          onPointerDown={(event) => {
            if ((event.target as HTMLElement).closest(CONTROLS)) event.stopPropagation();
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        />
        {item.kind === "map" ? (
          <button type="button" className="window-close" data-action="map-backdrop" title="Behind every window: the map fills the table" aria-label={`${item.title}: behind every window`} onClick={() => setBack(true)}>
            <Icon name="map" size={16} />
          </button>
        ) : null}
        <button
          type="button"
          className={item.pinned ? "window-close on" : "window-close"}
          data-action="window-pin"
          aria-pressed={Boolean(item.pinned)}
          title={item.pinned ? "Pinned in place: click to unlock position & size" : "Pin to position: locks this window where it sits"}
          aria-label={item.pinned ? `Unpin ${item.title}` : `Pin ${item.title} to position`}
          onClick={() => togglePin(item.key)}
        >
          <Icon name="pin" size={15} />
        </button>
        <button
          type="button"
          className={item.onTop ? "window-close on" : "window-close"}
          data-action="window-ontop"
          aria-pressed={Boolean(item.onTop)}
          title={item.onTop ? "Always on top (on): click to let other windows cover it" : "Always on top: keeps this window above all others"}
          aria-label={`Always on top: ${item.title}`}
          onClick={() => toggleOnTop(item.key)}
        >
          <Icon name="ontop" size={15} />
        </button>
        <button type="button" className="window-close" data-action="window-minimize" title="Minimize: tucked away to the tray below; click it there, or its sidebar button, to bring it back" aria-label={`Minimize ${item.title}`} onClick={() => minimize(item.key)}>
          <Icon name="minimize" size={16} />
        </button>
        {STAYS_IN.includes(item.kind) ? null : (
          <button type="button" className="window-close" title="Out to a window of its own (for another monitor)" aria-label={`Pop out ${item.title}`} onClick={() => popOut(item.key)}>
            <Icon name="popout" size={16} />
          </button>
        )}
        <button type="button" className="window-close" aria-label={`Close ${item.title}`} onClick={() => close(item.key)}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="window-body" ref={body}>
        <WindowSlot.Provider value={slot}>{children}</WindowSlot.Provider>
      </div>
      {item.pinned ? null : (
        <>
          <div className="window-resize-edge window-resize-e" onPointerDown={begin("size", "e")} aria-hidden="true" />
          <div className="window-resize-edge window-resize-s" onPointerDown={begin("size", "s")} aria-hidden="true" />
          <div className="window-resize-edge window-resize-w" onPointerDown={begin("size", "w")} aria-hidden="true" />
          <div className="window-resize window-resize-se" onPointerDown={begin("size", "se")} aria-hidden="true" />
          <div className="window-resize-corner window-resize-sw" onPointerDown={begin("size", "sw")} aria-hidden="true" />
          <div className="window-resize-corner window-resize-ne" onPointerDown={begin("size", "ne")} aria-hidden="true" />
          <div className="window-resize-corner window-resize-nw" onPointerDown={begin("size", "nw")} aria-hidden="true" />
        </>
      )}
    </section>
  );
}

// Each kind's icon on its chip in the tray.
const TRAY_ICON: Partial<Record<WindowKind, Parameters<typeof Icon>[0]["name"]>> = {
  map: "map", studio: "pen", book: "book", bookpage: "book", books: "book", bookrecord: "book", story: "book", adventure: "book", record: "book", records: "book",
  sheet: "character", characters: "character", charselect: "character", party: "party", players: "players", combat: "combat",
  settings: "settings", folders: "folder", sound: "music", assistant: "sparkle", calendar: "calendar", notes: "chat", note: "chat", effects: "flask",
  clocks: "hourglass", dice: "d20", towers: "tower", readaloud: "chat", library: "map", imagelist: "map", images: "map", picture: "map", sessionlog: "book",
};
// Where the GM left the tray (null: just above the quick slots).
function readTrayPlace(): { x: number; y: number } | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem("kraken-window-tray") ?? "null");
    return saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : null;
  } catch {
    return null;
  }
}

// The tray of minimized windows: a chip for each (its icon and name), a click
// brings it back where it was, in front. More chips, a wider tray (it wraps);
// dragged by its grip, it stays where it is put.
export function WindowTray() {
  const { windows, restore } = useWindows();
  const tucked = windows.filter((item) => item.minimized);
  const [place, setPlace] = useState(readTrayPlace);
  const tray = useRef<HTMLElement | null>(null);
  const grabCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => grabCleanup.current?.(), []);
  if (!tucked.length) return null;
  const grab = (event: React.PointerEvent) => {
    if (event.button !== 0 || !tray.current) return;
    event.preventDefault();
    grabCleanup.current?.();
    // All in CSS pixels (a player's UI scale zooms the page).
    const box = cssRect(tray.current);
    const parent = cssRect(tray.current.offsetParent) ?? { left: 0, top: 0, width: window.innerWidth / pageZoom(), height: window.innerHeight / pageZoom() };
    const grip = { x: cssX(event.clientX) - box.left, y: cssY(event.clientY) - box.top };
    const at = (x: number, y: number) => ({ x: Math.round(Math.min(Math.max(0, x - parent.left - grip.x), parent.width - 60)), y: Math.round(Math.min(Math.max(0, y - parent.top - grip.y), parent.height - 30)) });
    let last = at(cssX(event.clientX), cssY(event.clientY));
    const move = (moveEvent: PointerEvent) => {
      last = at(cssX(moveEvent.clientX), cssY(moveEvent.clientY));
      setPlace(last);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (grabCleanup.current === cleanup) grabCleanup.current = null;
    };
    const up = () => {
      cleanup();
      try {
        window.localStorage.setItem("kraken-window-tray", JSON.stringify(last));
      } catch {
        /* kept for this sitting only */
      }
    };
    grabCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  return (
    <nav ref={tray} className={place ? "window-tray moved" : "window-tray"} aria-label="Minimized windows" style={place ? { left: place.x, top: place.y } : undefined}>
      <span className="window-tray-grip" title="Drag to move the tray (double-click: back above the quick slots)" aria-hidden="true" onPointerDown={grab} onDoubleClick={() => (setPlace(null), window.localStorage.removeItem("kraken-window-tray"))}>
        ⋮⋮
      </span>
      {tucked.map((item) => (
        <button key={item.key} type="button" className="window-tray-chip" data-window-chip={item.key} title={`Bring back ${item.title}`} onClick={() => restore(item.key)}>
          <Icon name={TRAY_ICON[item.kind] ?? "popout"} size={14} />
          <span>{item.title}</span>
        </button>
      ))}
    </nav>
  );
}
