import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// A real window of the operating system, outside the main one, so a panel can
// sit on another monitor. Its content is rendered here (a portal), so it shares
// the session with the main window; the main window's styles are copied in.

export type ScreenPlace = { sx: number; sy: number; w: number; h: number };

let serial = 0;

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
  if (document.documentElement.style.zoom) doc.documentElement.style.zoom = document.documentElement.style.zoom;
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
    // Keep theme, color-scheme, and UI scale synced live from the main window to popped-out windows.
    const syncRoot = () => {
      const theme = document.documentElement.dataset.theme;
      if (theme) doc.documentElement.dataset.theme = theme;
      else delete doc.documentElement.dataset.theme;
      doc.documentElement.style.colorScheme = document.documentElement.style.colorScheme || "dark";
      doc.documentElement.style.zoom = document.documentElement.style.zoom || "";
    };
    syncRoot();
    const rootObs = new MutationObserver(syncRoot);
    rootObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
    const container = doc.createElement("div");
    container.className = "popout-root";
    doc.body.appendChild(container);
    setHost(container);

    let closing = false;
    let last = "";
    // Windows have no "moved" event: look where it is now and then.
    const watch = window.setInterval(() => {
      if (child.closed) {
        window.clearInterval(watch);
        if (!closing) handlers.current.onClosed();
        return;
      }
      const place = { sx: child.screenX, sy: child.screenY, w: child.innerWidth, h: child.innerHeight };
      // Minimized, Windows parks a window at -32000: not a place to open it again.
      if (child.document.visibilityState === "hidden" || place.sx <= -30000 || place.sy <= -30000) return;
      const key = JSON.stringify(place);
      if (key !== last) {
        last = key;
        handlers.current.onPlaced(place);
      }
    }, 700);
    const onGone = () => {
      if (!closing) handlers.current.onClosed();
    };
    child.addEventListener("pagehide", onGone);
    // Closing the window is for whoever opened it (see closePopOuts).
    return () => {
      closing = true;
      window.clearInterval(watch);
      observer.disconnect();
      rootObs.disconnect();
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
// in the page into a place on the screen.
export function screenOffset() {
  return { x: window.screenX + Math.max(0, (window.outerWidth - window.innerWidth) / 2), y: window.screenY + Math.max(0, window.outerHeight - window.innerHeight) };
}
