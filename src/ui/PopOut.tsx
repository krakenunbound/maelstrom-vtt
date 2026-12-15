import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CUSTOM_THEME_PROPS } from "./customThemes";

// A real window of the operating system, outside the main one, so a panel can
// sit on another monitor. Its content is rendered here (a portal), so it shares
// the session with the main window; the main window's styles are copied in.

export type ScreenPlace = { sx: number; sy: number; w: number; h: number };

let serial = 0;
const activePopOuts = new Set<Window>();
const dockingPopOuts = new WeakSet<Window>();
let recentPopOut: { win: Window; at: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => {
    recentPopOut = null;
  }, true);
}

/** Mark a pop-out window as intentionally docking back so its closing pagehide never deletes the window. */
export function markDocking(w: Window | null | undefined) {
  if (w) dockingPopOuts.add(w);
}

/** Live list of currently open popped-out child windows (Books, Sheets, Maps, Chat, etc.). */
export function openPopOuts(): Window[] {
  const list: Window[] = [];
  for (const w of activePopOuts) {
    if (w.closed) activePopOuts.delete(w);
    else list.push(w);
  }
  return list;
}

/** Returns the popped-out OS window the user clicked inside moments ago (only when positioned outside mainWindow, e.g. on another monitor). */
export function activeCallerPopOut(): Window | null {
  if (!recentPopOut || recentPopOut.win.closed || Date.now() - recentPopOut.at >= 2500) return null;
  const w = recentPopOut.win;
  if (isInsideMainWindow({ sx: w.screenX, sy: w.screenY, w: w.outerWidth, h: w.outerHeight })) return null;
  return w;
}

/** Compute screen bounds for a sibling pop-out window centered cleanly over the pop-out it was opened from. */
export function placeOverPopOut(caller: Window, width: number, height: number): ScreenPlace {
  const w = Math.max(360, Math.round(width));
  const h = Math.max(260, Math.round(height));
  const sx = Math.round(caller.screenX + (caller.outerWidth - w) / 2);
  const sy = Math.round(caller.screenY + Math.max(36, (caller.outerHeight - h) / 2));
  return { sx, sy, w, h };
}

export type ScreenBox = { left: number; top: number; right: number; bottom: number };

/** True when a pop-out's screen center sits over the main app window (same monitor) rather than on another monitor. */
export function isInsideMainWindow(place: ScreenPlace): boolean {
  const cx = place.sx + place.w / 2;
  const cy = place.sy + place.h / 2;
  return cx >= window.screenX && cx <= window.screenX + window.outerWidth && cy >= window.screenY && cy <= window.screenY + window.outerHeight;
}

/** Convert a docked CSS-pixel window box into OS screen DIP coordinates. */
export function dockedScreenRect(box: { x: number; y: number; w: number; h: number }, scale: number): ScreenBox {
  const origin = screenOffset(scale);
  return {
    left: origin.x + box.x * scale,
    top: origin.y + box.y * scale,
    right: origin.x + (box.x + box.w) * scale,
    bottom: origin.y + (box.y + box.h) * scale,
  };
}

/** OS screen DIP coordinates of a live popped-out child window. */
export function popOutScreenRect(child: Window): ScreenBox {
  return { left: child.screenX, top: child.screenY, right: child.screenX + child.outerWidth, bottom: child.screenY + child.outerHeight };
}

/** True when two screen-space rectangles overlap by more than `margin` DIPs in both axes. */
export function boxesOverlap(a: ScreenBox, b: ScreenBox, margin = 12): boolean {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > margin && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > margin;
}

/** Screen-space top-left (in OS DIPs) of a window's web viewport, accounting for native titlebar/borders and Electron zoomFactor. */
export function clientOrigin(w: Window, zoom = 1): { x: number; y: number } {
  const clientDipW = w.innerWidth * zoom;
  const clientDipH = w.innerHeight * zoom;
  const borderX = Math.max(0, Math.round((w.outerWidth - clientDipW) / 2));
  const chromeY = Math.max(0, Math.round(w.outerHeight - clientDipH));
  // Windows adds a bottom shadow border equal to borderX; frameless popouts have topY = 0 (chromeY === borderX),
  // while native-chrome windows have topY = titlebar height (chromeY - borderX).
  const topY = Math.max(0, chromeY - borderX);
  return { x: w.screenX + borderX, y: w.screenY + topY };
}

function copyStyles(from: Document, to: Document) {
  const clone = (node: Node) => {
    if (node instanceof HTMLStyleElement || (node instanceof HTMLLinkElement && node.rel === "stylesheet")) {
      to.head.appendChild(to.importNode(node, true));
    }
  };
  from.head.childNodes.forEach(clone);
  // The dev server adds and replaces styles as files change.
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      change.addedNodes.forEach(clone);
      if (change.type === "characterData" || change.type === "childList") {
        const target = change.target instanceof HTMLStyleElement ? change.target : change.target.parentNode;
        if (target instanceof HTMLStyleElement) {
          const twin = [...to.head.querySelectorAll("style")].find((style) => style.dataset.viteDevId === target.dataset.viteDevId);
          if (twin && target.dataset.viteDevId) twin.textContent = target.textContent;
        }
      }
    }
  });
  observer.observe(from.head, { childList: true, subtree: true, characterData: true });
  return observer;
}

// Opens the window at once (call it while handling a click or a drag, or a
// browser may block it). Returns null when it is blocked.
export function openPopOut(title: string, place: ScreenPlace): Window | null {
  serial += 1;
  // Keep popped-out windows from hanging off the edges of the screen they open on.
  const availLeft = (window.screen as Screen & { availLeft?: number }).availLeft ?? 0;
  const availTop = (window.screen as Screen & { availTop?: number }).availTop ?? 0;
  const availW = window.screen.availWidth || 1280;
  const availH = window.screen.availHeight || 800;
  const w = Math.min(Math.max(320, Math.round(place.w)), Math.max(320, availW - 24));
  const h = Math.min(Math.max(240, Math.round(place.h)), Math.max(240, availH - 48));
  let sx = Math.round(place.sx);
  let sy = Math.round(place.sy);
  // If the saved position is on the current monitor (or partially straddling it), clamp fully inside its work area.
  const onThisMonitor = sx + w > availLeft && sx < availLeft + availW && sy + h > availTop && sy < availTop + availH;
  if (onThisMonitor) {
    sx = Math.min(Math.max(availLeft + 8, sx), Math.max(availLeft + 8, availLeft + availW - w - 8));
    sy = Math.min(Math.max(availTop + 8, sy), Math.max(availTop + 8, availTop + availH - h - 8));
  }
  const features = `popup=yes,width=${w},height=${h},left=${sx},top=${sy}`;
  const child = window.open("", `kraken-popout-${serial}`, features);
  if (!child) return null;
  const doc = child.document;
  doc.title = title;
  const base = doc.createElement("base");
  base.href = document.baseURI;
  doc.head.appendChild(base);
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) doc.head.appendChild(doc.importNode(icon, true));
  doc.documentElement.style.colorScheme = document.documentElement.style.colorScheme || "dark";
  if (document.documentElement.dataset.theme) doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  if (document.documentElement.dataset.frame) doc.documentElement.dataset.frame = document.documentElement.dataset.frame;
  if (document.documentElement.style.zoom) doc.documentElement.style.zoom = document.documentElement.style.zoom;
  if (document.documentElement.style.fontSize) doc.documentElement.style.fontSize = document.documentElement.style.fontSize;
  if (document.documentElement.dataset.reduceMotion) doc.documentElement.dataset.reduceMotion = document.documentElement.dataset.reduceMotion;
  if (document.documentElement.dataset.colorSafe) doc.documentElement.dataset.colorSafe = document.documentElement.dataset.colorSafe;
  doc.body.className = "popout-body";
  return child;
}

export function PopOutWindow({
  child,
  title,
  onClosed,
  onPlaced,
  children,
}: {
  child: Window;
  title: string;
  onClosed: () => void;
  onPlaced: (place: ScreenPlace) => void;
  children: ReactNode;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const handlers = useRef({ onClosed, onPlaced });
  handlers.current = { onClosed, onPlaced };

  useEffect(() => {
    const doc = child.document;
    const observer = copyStyles(document, doc);
    // Keep theme, color-scheme, UI scale, and accessibility attributes synced live to popped-out windows.
    const syncRoot = () => {
      for (const attr of ["theme", "frame", "reduceMotion", "colorSafe"] as const) {
        const val = document.documentElement.dataset[attr];
        if (val) doc.documentElement.dataset[attr] = val;
        else delete doc.documentElement.dataset[attr];
      }
      doc.documentElement.style.colorScheme = document.documentElement.style.colorScheme || "dark";
      doc.documentElement.style.zoom = document.documentElement.style.zoom || "";
      doc.documentElement.style.fontSize = document.documentElement.style.fontSize || "";
      for (const prop of CUSTOM_THEME_PROPS) {
        const val = document.documentElement.style.getPropertyValue(prop);
        if (val) doc.documentElement.style.setProperty(prop, val);
        else doc.documentElement.style.removeProperty(prop);
      }
    };
    syncRoot();
    const rootObs = new MutationObserver(syncRoot);
    rootObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-frame", "data-reduce-motion", "data-color-safe", "style"] });
    activePopOuts.add(child);
    const markActive = () => {
      recentPopOut = { win: child, at: Date.now() };
    };
    child.addEventListener("pointerdown", markActive, true);
    child.addEventListener("focus", markActive);
    const container = doc.createElement("div");
    container.className = "popout-root";
    doc.body.appendChild(container);
    setHost(container);

    let closing = false;
    let last = "";
    let resizeTimer: number | null = null;
    const record = (place: ScreenPlace | null) => {
      if (closing || !place) return;
      if (place.sx <= -30000 || place.sy <= -30000 || place.w < 200 || place.h < 150) return;
      const key = JSON.stringify(place);
      if (key !== last) {
        last = key;
        handlers.current.onPlaced(place);
      }
    };
    const sample = () => {
      if (closing) return;
      if (child.closed) {
        window.clearInterval(watch);
        handlers.current.onClosed();
        return;
      }
      if (child.document.visibilityState === "hidden") return;
      // In the Electron desktop app, read true unzoomed OS DIPs from the main process so UI scale
      // (< 100%) never inflates child.innerWidth/innerHeight on every reopen.
      const askBounds = window.kraken?.popOutBounds;
      if (askBounds) {
        void askBounds(child.name).then((bounds) => record(bounds)).catch(() => undefined);
        return;
      }
      record({ sx: child.screenX, sy: child.screenY, w: child.innerWidth, h: child.innerHeight });
    };
    // Windows have no "moved" event: look where it is now and then, and capture resizes promptly.
    const watch = window.setInterval(sample, 700);
    const onResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(sample, 120);
    };
    child.addEventListener("resize", onResize);
    const onGone = () => {
      if (!closing && !dockingPopOuts.has(child)) handlers.current.onClosed();
    };
    child.addEventListener("pagehide", onGone);
    // Closing the window is for whoever opened it (see closePopOuts).
    return () => {
      closing = true;
      activePopOuts.delete(child);
      window.clearInterval(watch);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      observer.disconnect();
      rootObs.disconnect();
      child.removeEventListener("pointerdown", markActive, true);
      child.removeEventListener("focus", markActive);
      if (recentPopOut?.win === child) recentPopOut = null;
      child.removeEventListener("resize", onResize);
      child.removeEventListener("pagehide", onGone);
      setHost(null);
      container.remove();
      doc.head.querySelectorAll("style, link[rel=stylesheet]").forEach((node) => node.remove());
    };
  }, [child]);

  useEffect(() => {
    child.document.title = title;
  }, [child, title]);

  return host ? createPortal(children, host) : null;
}

// Opening a pop-out: the main window's offset on the screen, to turn a place
// in the page into a place on the screen (accounting for UI scale / Electron zoomFactor).
export function screenOffset(zoom = 1) {
  return clientOrigin(window, zoom);
}

type PopOutResizeDir = "se" | "sw" | "e" | "s" | "w";

/**
 * Generous, easy-to-grab corner and edge resize handles for frameless Electron pop-out windows.
 * Resizes in OS DIP space via main-process `screen.getCursorScreenPoint()` so UI scale, DPI,
 * and window-origin shifts can never cause strobing or runaway fullscreen loops.
 */
export function PopOutResizeHandles({ child, disabled }: { child: Window; disabled?: boolean }) {
  const cleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanupRef.current?.(), []);

  if (disabled || !window.kraken?.popOutResizeStart || !window.kraken?.popOutResizeStep) return null;

  const begin = (dir: PopOutResizeDir) => (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || child.closed) return;
    const startApi = window.kraken?.popOutResizeStart;
    const stepApi = window.kraken?.popOutResizeStep;
    if (!startApi || !stepApi) return;

    event.preventDefault();
    event.stopPropagation();
    cleanupRef.current?.();

    const captureEl = event.currentTarget;
    const pointerId = event.pointerId;
    try {
      captureEl.setPointerCapture(pointerId);
    } catch {
      /* synthetic or cross-window pointer events may not support capture */
    }

    let active = true;
    let rafId = 0;
    let session: {
      bounds: { x: number; y: number; width: number; height: number };
      cursor: { x: number; y: number };
      workArea: { x: number; y: number; width: number; height: number };
    } | null = null;

    child.document.documentElement.classList.add("window-dragging");

    const flush = () => {
      rafId = 0;
      if (!active || !session || child.closed) return;
      stepApi({
        name: child.name,
        dir,
        startBounds: session.bounds,
        startCursor: session.cursor,
        workArea: session.workArea,
      });
    };

    const schedule = () => {
      if (!active || !session || rafId) return;
      rafId = child.requestAnimationFrame(flush);
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (!active || moveEvent.pointerId !== pointerId) return;
      if (moveEvent.pointerType === "mouse" && (moveEvent.buttons & 1) === 0) {
        finish();
        return;
      }
      schedule();
    };

    const onEnd = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      finish();
    };

    const onVisibility = () => {
      if (child.document.hidden) finish();
    };

    const finish = () => {
      if (!active) return;
      active = false;
      if (rafId) {
        child.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      try {
        if (captureEl.hasPointerCapture(pointerId)) captureEl.releasePointerCapture(pointerId);
      } catch {
        /* already released */
      }
      try {
        child.document.documentElement.classList.remove("window-dragging");
      } catch {
        /* child already closed */
      }
      child.removeEventListener("pointermove", onMove);
      child.removeEventListener("pointerup", onEnd);
      child.removeEventListener("pointercancel", onEnd);
      child.removeEventListener("blur", finish);
      child.document.removeEventListener("visibilitychange", onVisibility);
      if (cleanupRef.current === finish) cleanupRef.current = null;
    };

    cleanupRef.current = finish;
    child.addEventListener("pointermove", onMove);
    child.addEventListener("pointerup", onEnd);
    child.addEventListener("pointercancel", onEnd);
    child.addEventListener("blur", finish);
    child.document.addEventListener("visibilitychange", onVisibility);

    void startApi(child.name)
      .then((info) => {
        if (!active) return;
        if (!info) {
          finish();
          return;
        }
        session = info;
        schedule();
      })
      .catch(() => finish());
  };

  return (
    <>
      <div className="window-resize-edge window-resize-e" onPointerDown={begin("e")} aria-hidden="true" />
      <div className="window-resize-edge window-resize-s" onPointerDown={begin("s")} aria-hidden="true" />
      <div className="window-resize-edge window-resize-w" onPointerDown={begin("w")} aria-hidden="true" />
      <div className="window-resize window-resize-se" onPointerDown={begin("se")} aria-hidden="true" />
      <div className="window-resize-corner window-resize-sw" onPointerDown={begin("sw")} aria-hidden="true" />
    </>
  );
}
