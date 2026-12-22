import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import anchorMark from "../assets/maelstrom-mark.webp";
import type { QuickSlot } from "../session/useSession";
import { tellUser } from "./Ask";
import { slotDrag } from "./linkDrag";
import { BRAND } from "../../shared/brand.mjs";
import { Icon } from "./icons";
import { activeCallerPopOut, boxesOverlap, dockedScreenRect, isInsideMainWindow, markDocking, openPopOut, placeOverPopOut, popOutScreenRect, PopOutResizeHandles, PopOutWindow, screenOffset, type ScreenBox, type ScreenPlace } from "./PopOut";
import { cssRect, cssX, cssY, pageZoom } from "./pageZoom";
import { getUiScale } from "./chatCommands";
import { type WindowKind, type Placement, type OpenWindow, STAYS_IN, FIT_CONTENT, AT_BACK, firstPlace, readBackdrop, TITLE, remembered, remember, fitToScreen, type ResizeDir, clampResize } from "./windowPlacement";

// Floating windows over the desktop, as FG's: opened from the sidebar, moved
// by the title bar, resized from the corner, brought forward on a click.
// Each kind remembers where it was (in this browser). A window dragged past
// the edge of the main window, or sent out with its pop-out button, becomes a
// window of its own that can go on another monitor.

export type { WindowKind, OpenWindow } from "./windowPlacement";
// What in a window's title bar is a control of its own, not a handle to move the window by.
const CONTROLS = "button, input, select, textarea, a, label, [role=button], [role=menu], [role=menuitem], [contenteditable=true], [data-no-drag]";

type Manager = {
  windows: OpenWindow[];
  open: (kind: WindowKind, title: string, payload?: string, raise?: boolean) => void;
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
  const windowsRef = useRef<OpenWindow[]>(windows);
  windowsRef.current = windows;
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

  // Convert a popped-out window's OS screen rect into docked CSS pixels inside mainWindow.
  const screenToDocked = useCallback((place: ScreenPlace, fallback: Placement): Placement => {
    const scale = window.kraken ? getUiScale() : pageZoom();
    const offset = screenOffset(scale);
    return fitToScreen({
      ...fallback,
      x: Math.round((place.sx - offset.x) / scale),
      y: Math.round((place.sy - offset.y) / scale),
      w: Math.max(320, Math.round(place.w / scale)),
      h: Math.max(220, Math.round(place.h / scale) + TITLE),
      out: null,
    });
  }, []);

  // Dock any popped-out OS child windows sitting over `rect` on mainWindow's monitor so newly opened
  // or clicked docked windows are NEVER trapped behind a popped-out OS window (Win32 owned windows
  // always float above mainWindow). Pop-outs on another monitor do not overlap and stay untouched.
  const dockOverlapping = useCallback((rect: ScreenBox, excludeKey?: string): Map<string, Placement> => {
    const docked = new Map<string, Placement>();
    const scale = window.kraken ? getUiScale() : pageZoom();
    const offset = screenOffset(scale);
    for (const item of windowsRef.current) {
      if (!item.popped || item.key === excludeKey || item.onTop) continue;
      const child = popups.current.get(item.key);
      if (!child || child.closed) continue;
      if (!boxesOverlap(popOutScreenRect(child), rect)) continue;
      const at: Placement = fitToScreen({
        ...item,
        x: Math.round((child.screenX - offset.x) / scale),
        y: Math.round((child.screenY - offset.y) / scale),
        w: Math.max(320, Math.round(window.kraken ? child.innerWidth : child.innerWidth / scale)),
        h: Math.max(220, Math.round((window.kraken ? child.innerHeight : child.innerHeight / scale) + TITLE)),
        out: null,
      });
      markDocking(child);
      popups.current.delete(item.key);
      remember(item.kind, at, item.payload);
      child.close();
      docked.set(item.key, at);
    }
    return docked;
  }, []);

  const hasOverlappingPopOut = useCallback((box: { x: number; y: number; w: number; h: number }, excludeKey?: string): boolean => {
    const scale = window.kraken ? getUiScale() : pageZoom();
    const rect = dockedScreenRect(box, scale);
    for (const item of windowsRef.current) {
      if (!item.popped || item.key === excludeKey || item.onTop) continue;
      const child = popups.current.get(item.key);
      if (child && !child.closed && boxesOverlap(popOutScreenRect(child), rect)) return true;
    }
    return false;
  }, []);

  // A kind last left on ANOTHER monitor opens popped out there again. A stale `out` remembered inside
  // mainWindow's own monitor opens docked at those exact coordinates so it never traps newly spawned
  // mainWindow dialogs behind an OS child window.
  const place = useCallback(
    (key: string, title: string, placement: Placement, kind?: WindowKind, payload?: string, allowInsidePopOut = false): { popped: boolean } & Placement => {
      if (placement.out) {
        if (!allowInsidePopOut && isInsideMainWindow(placement.out)) {
          const docked = screenToDocked(placement.out, placement);
          if (kind) remember(kind, docked, payload);
          return { ...docked, out: null, popped: false };
        }
        const existing = popups.current.get(key);
        const child = existing && !existing.closed ? existing : openPopOut(title, placement.out);
        if (child) {
          popups.current.set(key, child);
          return { ...placement, popped: true };
        }
      }
      return { ...fitToScreen(placement), out: null, popped: false };
    },
    [screenToDocked],
  );

  const compactZ = (list: OpenWindow[]): OpenWindow[] => {
    if (top.current <= 70) return list;
    const positive = list.filter((w) => w.z > 0).sort((a, b) => a.z - b.z);
    const rank = new Map<string, number>();
    positive.forEach((w, idx) => rank.set(w.key, idx + 1));
    top.current = positive.length;
    return list.map((w) => (w.z > 0 ? { ...w, z: rank.get(w.key) ?? 1 } : w));
  };

  const focus = useCallback(
    (key: string) => {
      const target = windowsRef.current.find((item) => item.key === key);
      if (!target || (AT_BACK.includes(target.kind) && !target.onTop && target.z === 0)) return;
      const scale = window.kraken ? getUiScale() : pageZoom();
      const docked = !target.popped ? dockOverlapping(dockedScreenRect(target, scale), key) : new Map<string, Placement>();
      setWindows((current) => {
        const liveTarget = current.find((item) => item.key === key);
        if (!liveTarget || (AT_BACK.includes(liveTarget.kind) && !liveTarget.onTop && liveTarget.z === 0)) return current;
        const highest = current.reduce((max, item) => (item.z > max ? item.z : max), 0);
        if (liveTarget.z >= highest && docked.size === 0) return current;
        const underZ = docked.size ? ++top.current : 0;
        const nextZ = ++top.current;
        return compactZ(
          current.map((item) => {
            const d = docked.get(item.key);
            if (d) return { ...item, ...d, popped: false, out: null, z: underZ };
            return item.key === key ? { ...item, z: nextZ } : item;
          }),
        );
      });
    },
    [dockOverlapping],
  );
  const zFor = (kind: WindowKind, raise = false) => (AT_BACK.includes(kind) && !raise ? 0 : ++top.current);

  const open = useCallback(
    (kind: WindowKind, title: string, payload?: string, raise = false) => {
      const key = payload ? `${kind}:${payload}` : kind;
      const existing = windowsRef.current.find((item) => item.key === key);
      const shouldRaise = raise || !AT_BACK.includes(kind);
      // If the user clicked a link from inside a popped-out OS window (e.g. a popped-out Book on Monitor 2),
      // open the linked window as a sibling pop-out centered right on top of it so it is never
      // trapped behind the popped-out window inside mainWindow, and nothing disappears into the back.
      // Exclude the live tabletop "map" so dual-monitor DMs don't have their main battle map yanked off Monitor 1.
      const callerPop = shouldRaise && kind !== "map" && !STAYS_IN.includes(kind) ? activeCallerPopOut() : null;
      const scale = window.kraken ? getUiScale() : pageZoom();
      if (existing?.popped) {
        const child = popups.current.get(key);
        if (child && !child.closed) {
          if (existing.title !== title) setWindows((current) => current.map((item) => (item.key === key ? { ...item, title } : item)));
          showPopOut(child);
          return;
        }
        popups.current.delete(key);
        const docked = shouldRaise ? dockOverlapping(dockedScreenRect(existing, scale), key) : new Map<string, Placement>();
        const underZ = docked.size ? ++top.current : 0;
        const nextZ = !shouldRaise && !existing.onTop ? existing.z : ++top.current;
        setWindows((current) =>
          current.map((item) => {
            const d = docked.get(item.key);
            if (d) return { ...item, ...d, popped: false, out: null, z: underZ };
            return item.key === key ? { ...item, title, popped: false, out: null, minimized: false, z: nextZ } : item;
          }),
        );
        return;
      }
      if (existing) {
        if (callerPop) {
          const out = placeOverPopOut(callerPop, existing.w, existing.h);
          const child = openPopOut(title, out);
          if (child) {
            popups.current.set(key, child);
            setWindows((current) => current.map((item) => (item.key === key ? { ...item, title, minimized: false, popped: true, out, z: ++top.current } : item)));
            showPopOut(child);
            return;
          }
        }
        const docked = shouldRaise ? dockOverlapping(dockedScreenRect(existing, scale), key) : new Map<string, Placement>();
        const underZ = docked.size ? ++top.current : 0;
        const nextZ = !shouldRaise && !existing.onTop ? existing.z : ++top.current;
        setWindows((current) =>
          current.map((item) => {
            const d = docked.get(item.key);
            if (d) return { ...item, ...d, popped: false, out: null, z: underZ };
            return item.key === key ? { ...item, title, minimized: false, z: nextZ } : item;
          }),
        );
        return;
      }
      // Opened here, not in a state update, so the browser sees the click that asked for it.
      const saved = remembered(kind, payload);
      const offset = windowsRef.current.filter((item) => item.kind === kind).length * 28;
      const out = saved.out
        ? { ...saved.out, sx: saved.out.sx + offset, sy: saved.out.sy + offset }
        : callerPop
          ? placeOverPopOut(callerPop, saved.w, saved.h)
          : null;
      const placed = place(key, title, { ...saved, x: saved.x + offset, y: saved.y + offset, out }, kind, payload, Boolean(callerPop));
      const docked = !placed.popped && shouldRaise ? dockOverlapping(dockedScreenRect(placed, scale), key) : new Map<string, Placement>();
      const underZ = docked.size ? ++top.current : 0;
      const nextZ = zFor(kind, raise);
      setWindows((current) => {
        const mapped = docked.size
          ? current.map((item) => {
              const d = docked.get(item.key);
              return d ? { ...item, ...d, popped: false, out: null, z: underZ } : item;
            })
          : current;
        return compactZ(
          mapped.some((item) => item.key === key)
            ? mapped.map((item) => (item.key === key ? { ...item, title, minimized: false, z: !shouldRaise && !item.onTop ? item.z : ++top.current } : item))
            : [...mapped, { key, kind, title, payload, z: nextZ, ...placed }],
        );
      });
      if (placed.popped) {
        const child = popups.current.get(key);
        if (child && !child.closed) showPopOut(child);
      }
    },
    [place, dockOverlapping],
  );

  const close = useCallback((key: string) => {
    popups.current.get(key)?.close();
    popups.current.delete(key);
    setWindows((current) => current.filter((item) => item.key !== key));
  }, []);

  const minimize = useCallback((key: string) => {
    setWindows((current) => current.map((item) => (item.key === key && !item.popped ? { ...item, minimized: true } : item)));
  }, []);
  const restore = useCallback(
    (key: string) => {
      const target = windowsRef.current.find((item) => item.key === key);
      const scale = window.kraken ? getUiScale() : pageZoom();
      const docked = target && !target.popped && (!AT_BACK.includes(target.kind) || target.onTop) ? dockOverlapping(dockedScreenRect(target, scale), key) : new Map<string, Placement>();
      const underZ = docked.size ? ++top.current : 0;
      const nextZ = target && AT_BACK.includes(target.kind) && !target.onTop ? target.z : ++top.current;
      setWindows((current) =>
        current.map((item) => {
          const d = docked.get(item.key);
          if (d) return { ...item, ...d, popped: false, out: null, z: underZ };
          return item.key === key ? { ...item, minimized: false, z: nextZ } : item;
        }),
      );
    },
    [dockOverlapping],
  );

  const toggle = useCallback(
    (kind: WindowKind, title: string, payload?: string, from?: string) => {
      const key = payload ? `${kind}:${payload}` : kind;
      const existing = windowsRef.current.find((item) => item.key === key);
      const effZ = (item: OpenWindow) => (item.onTop ? 1000 : 100) + item.z;
      // On top: in front of every window but the one whose button this is (a click on it raised that one).
      const highest = Math.max(0, ...windowsRef.current.filter((item) => item.key !== from && !item.minimized && !item.popped).map(effZ));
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
      // If a popped-out window is covering this docked window on mainWindow, raise it on top instead of closing it.
      if (existing && !hasOverlappingPopOut(existing, key) && (effZ(existing) >= highest || (AT_BACK.includes(existing.kind) && !existing.onTop))) {
        close(key);
        return;
      }
      if (existing) {
        focus(key);
        return;
      }
      const placed = place(key, title, remembered(kind, payload), kind, payload);
      const scale = window.kraken ? getUiScale() : pageZoom();
      const docked = !placed.popped && !AT_BACK.includes(kind) ? dockOverlapping(dockedScreenRect(placed, scale), key) : new Map<string, Placement>();
      const underZ = docked.size ? ++top.current : 0;
      const nextZ = zFor(kind);
      setWindows((current) => {
        const mapped = docked.size
          ? current.map((item) => {
              const d = docked.get(item.key);
              return d ? { ...item, ...d, popped: false, out: null, z: underZ } : item;
            })
          : current;
        return mapped.some((item) => item.key === key) ? mapped : [...mapped, { key, kind, title, payload, z: nextZ, ...placed }];
      });
      if (placed.popped) {
        const child = popups.current.get(key);
        if (child && !child.closed) showPopOut(child);
      }
    },
    [place, close, focus, restore, dockOverlapping, hasOverlappingPopOut],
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

// One window's frame: a title bar to drag, pop-out and close buttons, a resize
// corner. Dragged past the edge of the main window it pops out, and keeps
// following the pointer until it is let go.
// The anchor a record's window carries (FG's link icon): dragged anywhere that takes a link.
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
    if (short > 1) move(item.key, fitToScreen({ ...item, h: item.h + short + 2 }), false);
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
    window.addEventListener("kraken:ui-scale", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("kraken:ui-scale", onResize);
    };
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
  const pinHintAt = useRef(0);
  const begin = (mode: "move" | "size", dir: ResizeDir = "se") => (event: React.PointerEvent | PointerEvent) => {
    if (event.button !== 0) return;
    if (mode === "move" && (event.target as HTMLElement).closest("button")) return;
    if (live.current.item.pinned) {
      focus(item.key);
      const now = Date.now();
      if (now - pinHintAt.current > 2500) {
        pinHintAt.current = now;
        tellUser(`${live.current.item.title} is pinned in place — click the Pin icon in its title bar to unlock.`);
      }
      const header = event.currentTarget instanceof HTMLElement ? event.currentTarget.closest(".window") : null;
      const pinBtn = header?.querySelector<HTMLElement>('[data-action="window-pin"]');
      if (pinBtn) {
        pinBtn.classList.remove("pin-nudge");
        void pinBtn.offsetWidth;
        pinBtn.classList.add("pin-nudge");
      }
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
    const initScale = window.kraken ? getUiScale() : 1;
    drag.current = {
      mode,
      dir,
      pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabX: Math.round((cssX(event.clientX) - nowItem.x) * initScale),
      grabY: Math.round((cssY(event.clientY) - nowItem.y) * initScale),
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
      // Only auto-popout when genuinely dragged >= 24px outside mainWindow's outer screen bounds
      // (e.g. onto a second monitor), never when merely bumping the edge of a maximized single monitor.
      const outside =
        moveEvent.screenX < window.screenX - 24 ||
        moveEvent.screenX > window.screenX + window.outerWidth + 24 ||
        moveEvent.screenY < window.screenY - 24 ||
        moveEvent.screenY > window.screenY + window.outerHeight + 24;
      const scale = window.kraken ? getUiScale() : 1;
      if (outside && out(now.key, { sx: moveEvent.screenX - current.grabX, sy: moveEvent.screenY - current.grabY, w: Math.round(now.w * scale), h: Math.max(200, Math.round((now.h - TITLE) * scale)) })) return;
      // Keep the title bar below the menubar and wide enough inside the viewport that close/pin controls stay reachable.
      const zoom = pageZoom();
      const maxX = Math.max(8, window.innerWidth / zoom - 140);
      const minX = Math.min(0, 140 - now.w);
      const maxY = Math.max(44, window.innerHeight / zoom - 44);
      schedulePatch({
        x: Math.round(Math.min(Math.max(minX, current.place.x + cssX(moveEvent.clientX - current.startX)), maxX)),
        y: Math.round(Math.min(Math.max(44, current.place.y + cssY(moveEvent.clientY - current.startY)), maxY)),
      });
    };
    const onPointerEnd = (endEvent: PointerEvent) => {
      if (drag.current && endEvent.pointerId !== drag.current.pointerId) return;
      finish();
    };
    const onVisibility = () => {
      if (document.hidden) finish();
    };
    const onBlur = () => {
      // Popping out onto another monitor steals focus from mainWindow; keep dragging while popped.
      if (!live.current.item.popped) finish();
    };
    const cleanup = (): Partial<Placement> | null => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      const flushed = pendingPatch;
      if (flushed && drag.current) {
        live.current.move(live.current.item.key, flushed, false);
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
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      if (dragCleanup.current === cleanup) dragCleanup.current = null;
      return flushed;
    };
    const finish = () => {
      const was = drag.current;
      const flushed = cleanup();
      if (was && !live.current.item.popped) {
        const now = live.current.item;
        remember(now.kind, flushed ? { ...now, ...flushed } : now, now.payload);
      }
    };
    dragCleanup.current = cleanup;
    window.addEventListener("pointermove", during);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    window.addEventListener("blur", onBlur);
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
      <section className="window window-backdrop" data-window={item.kind} data-backdrop="on" data-minimized={item.minimized ? "true" : undefined} aria-label={`${item.title} (behind every window)`} style={{ left: surface.x, top: surface.y, width: surface.w, height: surface.h, zIndex: 1, ...(item.minimized ? { display: "none" } : {}) }}>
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
      // Z-order tiers (with .window-layer unstacked): background map (8) < Chat (12) < Sidebar (15) < Topbar (25)
      // < normal windows (31..260) < Always-on-top windows (301..380) < Quick Slots (400) < Context menus/Toasts (960+).
      style={{
        left: item.x,
        top: item.y,
        width: item.w,
        height: item.h,
        zIndex: item.kind === "map" && !item.onTop && item.z === 0 ? 8 : (item.onTop ? 300 : 30) + Math.min(item.z, item.onTop ? 80 : 230),
        ...(item.minimized ? { display: "none" } : {}),
      }}
      // Capture phase so clicking ANY child (even map editor panels, pins, anchors, or buttons that stopPropagation)
      // always raises this window to the front cleanly.
      onPointerDownCapture={() => focus(item.key)}
    >
      <header
        className="window-title"
        onPointerDown={begin("move")}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest(CONTROLS)) return;
          if (!item.pinned) move(item.key, fitToScreen(firstPlace(item.kind, item.payload)));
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
          <button type="button" className="window-close" data-action="window-popout" title="Out to a window of its own (for another monitor)" aria-label={`Pop out ${item.title}`} onClick={() => popOut(item.key)}>
            <Icon name="popout" size={16} />
          </button>
        )}
        <button type="button" className="window-close" title="Close" aria-label={`Close ${item.title}`} onClick={() => close(item.key)}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="window-body" ref={body}>
        <WindowSlot.Provider value={slot}>{children}</WindowSlot.Provider>
      </div>
      {item.pinned ? null : (
        <>
          <div className="window-resize-edge window-resize-n" onPointerDown={begin("size", "n")} aria-hidden="true" />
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
  map: "map", imageprep: "map", studio: "pen", book: "book", bookpage: "book", books: "book", bookrecord: "book", story: "book", adventure: "book", record: "book", records: "book",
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
