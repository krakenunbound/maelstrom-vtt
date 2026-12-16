import type { ScreenPlace } from "./PopOut";
import { cssRect, pageZoom } from "./pageZoom";

export type WindowKind = "folders" | "campaign" | "system" | "theater" | "assets" | "studio" | "imagelist" | "assistant" | "characters" | "party" | "combat" | "players" | "sheet" | "settings" | "themes" | "decals" | "wallpapers" | "gmicons" | "towers" | "deathmarkers" | "calendar" | "effects" | "clocks" | "motd" | "krits" | "library" | "dice" | "sound" | "books" | "book" | "bookpage" | "images" | "picture" | "notes" | "note" | "charselect" | "records" | "record" | "adventure" | "story" | "imageprep" | "map" | "cards" | "ships" | "bookrecord" | "oracles" | "delve" | "sessionlog" | "readaloud" | "packwindow" | "export";
export type Placement = { x: number; y: number; w: number; h: number; out?: ScreenPlace | null; pinned?: boolean; onTop?: boolean };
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
  packwindow: { x: 420, y: 80, w: 540, h: 520 },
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
  export: { x: 300, y: 52, w: 880, h: 760 },
  book: { x: 150, y: 44, w: 1120, h: 780 },
  bookpage: { x: 480, y: 90, w: 620, h: 660 },
  images: { x: 190, y: 56, w: 960, h: 720 },
  picture: { x: 560, y: 70, w: 720, h: 600 },
  notes: { x: 404, y: 80, w: 420, h: 480 },
  note: { x: 700, y: 70, w: 420, h: 620 },
  // Ability cards: wide and low, a hand along the bottom of the table.
  cards: { x: 240, y: 250, w: 1000, h: 560 },
  // Private image/portrait opened from a book or Images list: comfortable centered frame on top of the book.
  imageprep: { x: 320, y: 74, w: 640, h: 600 },
  // The map (FG's image window): as big as the desktop leaves room for.
  map: { x: 12, y: 52, w: 1600, h: 1100 },
};
// Kinds that stay in the main window (none now: the map pops out as the rest do).
export const STAYS_IN: WindowKind[] = [];
// Kinds that open tall enough to show all they hold (a short list), never cut off with a scroll bar.
export const FIT_CONTENT: WindowKind[] = ["players", "folders", "campaign"];
// The live tabletop map stays behind Chat and floating windows so it never covers the chat dock or sheets on
// smaller screens; private images/portraits ("imageprep") and all other links open in the foreground window layer
// cleanly on top of any open book.
export const AT_BACK: WindowKind[] = ["map"];
// Where a kind opens the first time: the map fills the desktop between the menu bar and the sidebar.
export function firstPlace(kind: WindowKind, payload?: string): Placement {
  if (kind === "imageprep" && payload === "map") {
    if (typeof document !== "undefined") {
      const surface = cssRect(document.querySelector(".desktop-surface"));
      if (surface && surface.width > 420 && surface.height > 320) {
        const w = Math.min(1180, Math.round(surface.width - 48));
        const h = Math.min(760, Math.round(surface.height - 48));
        return { x: Math.round(surface.left + (surface.width - w) / 2), y: Math.round(surface.top + (surface.height - h) / 2), w, h };
      }
    }
    return { x: 180, y: 54, w: 1120, h: 740 };
  }
  if (kind === "imageprep" && typeof document !== "undefined") {
    const surface = cssRect(document.querySelector(".desktop-surface"));
    if (surface && surface.width > 360 && surface.height > 280) {
      const w = Math.min(640, Math.round(surface.width - 28));
      const h = Math.min(600, Math.round(surface.height - 28));
      return { x: Math.round(surface.left + (surface.width - w) / 2), y: Math.round(surface.top + (surface.height - h) / 2), w, h };
    }
  }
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
    if (surface && place.x >= 400) {
      const chat = cssRect(document.querySelector(".desktop > .chat-dock[data-anchored]"));
      if (chat && place.x < chat.right + 10) {
        const nudged = Math.round(chat.right + 12);
        if (nudged + place.w <= surface.right - 6) return { ...place, x: nudged };
      }
    }
    if (surface && surface.width <= 620) {
      const w = Math.max(240, Math.min(place.w, Math.round(surface.width - 12)));
      return { ...place, x: Math.round(surface.left + 6), w };
    }
    if (surface && surface.width > 400 && place.x + place.w > surface.right - 6) return { ...place, x: Math.max(Math.round(surface.left), Math.round(surface.right - place.w - 10)) };
  }
  return place;
}

// Whether the map fills the table behind the windows (kept per screen; a window of its own until chosen).
export function readBackdrop() {
  try {
    return window.localStorage.getItem("kraken-map-backdrop") === "1";
  } catch {
    return false;
  }
}

// The height of a window's own title bar, which a window of its own does not need.
export const TITLE = 34;

// Where a window was left, kept per kind (Modules, the Books window opened
// at Activation, is a window of its own, apart from Books).
const memoryOf = (kind: WindowKind, payload?: string) => (kind === "imageprep" && payload === "map" ? "map-preview" : kind === "books" && payload === "activation" ? "modules" : kind);
export function remembered(kind: WindowKind, payload?: string): Placement {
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
  return firstPlace(kind, payload);
}

export function remember(kind: WindowKind, placement: Placement, payload?: string) {
  try {
    window.localStorage.setItem(
      `kraken-window:${memoryOf(kind, payload)}`,
      JSON.stringify({ x: placement.x, y: placement.y, w: placement.w, h: placement.h, out: placement.out ?? null, ...(placement.pinned ? { pinned: true } : {}), ...(placement.onTop ? { onTop: true } : {}) }),
    );
  } catch {
    /* only the position is lost */
  }
}

export function fitToScreen(place: Placement): Placement {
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
  const availW = Math.max(220, right - left);
  const maxW = availW < 320 ? availW : Math.max(320, availW);
  const maxH = Math.max(220, bottom - top);
  const w = Math.min(place.w, maxW);
  const h = Math.min(place.h, maxH);
  return {
    w,
    h,
    x: Math.min(Math.max(left, place.x), Math.max(left, right - w)),
    y: Math.min(Math.max(top, place.y), Math.max(top, bottom - h)),
    ...(place.pinned ? { pinned: true } : {}),
    ...(place.onTop ? { onTop: true } : {}),
  };
}

export type ResizeDir = "se" | "sw" | "ne" | "nw" | "e" | "s" | "w";

function resizeBounds() {
  const zoom = typeof window === "undefined" ? 1 : pageZoom();
  const winW = typeof window === "undefined" ? 1400 : window.innerWidth / zoom;
  const winH = typeof window === "undefined" ? 900 : window.innerHeight / zoom;
  const surface = typeof document !== "undefined" ? cssRect(document.querySelector(".desktop-surface")) : null;
  const minX = surface && surface.width > 200 ? Math.max(4, Math.round(surface.left + 4)) : 4;
  const maxRight = surface && surface.width > 200 ? Math.round(surface.right - 4) : Math.round(winW - 6);
  const minY = surface && surface.height > 200 ? Math.max(44, Math.round(surface.top + 4)) : 44;
  const bar = typeof document !== "undefined" ? cssRect(document.querySelector('.quick-slots[data-dock="bottom"]')) : null;
  const maxBottom = Math.max(minY + 240, Math.floor(Math.min(winH - 12, bar ? bar.top - 8 : winH - 12)));
  const availW = Math.max(220, maxRight - minX);
  return { minX, maxRight, minY, maxBottom, maxW: availW < 320 ? availW : Math.max(320, availW), maxH: Math.max(220, maxBottom - minY) };
}

export function clampResize(place: Placement, dir: ResizeDir, dx: number, dy: number): Partial<Placement> {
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
