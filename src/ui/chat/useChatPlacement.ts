import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { cssRect, cssX, cssY, pageZoom } from "../pageZoom";

// How big the chat is in the main window (stretched from its top-right corner), in this browser.
type ChatSize = { w: number; h: number } | null;
function chatSize(): ChatSize {
  try {
    const saved = JSON.parse(window.localStorage.getItem("kraken-chat-size") ?? "null");
    return saved && Number.isFinite(saved.w) && Number.isFinite(saved.h) ? saved : null;
  } catch {
    return null;
  }
}

// The dock stays mounted as chat moves between the table and a separate window.
export function useChatPlacement(dock: RefObject<HTMLElement | null>, out: Window | null, chatOpts: { pinned: boolean; onTop: boolean }) {
  const [size, setSize] = useState<ChatSize>(chatSize);
  const [chatPos, setChatPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("kraken-chat-pos") ?? "null");
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { x: saved.x, y: saved.y };
    } catch {
      /* default bottom-left */
    }
    return null;
  });

  const stretchCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => stretchCleanup.current?.(), []);

  // Clamp remembered chat size/position when the viewport shrinks (e.g. laptop, high DPI, or mobile).
  useEffect(() => {
    if (out) return;
    const clampToViewport = () => {
      const parent = cssRect(dock.current?.parentElement ?? null);
      const maxW = Math.max(260, Math.round((parent?.width ?? window.innerWidth / pageZoom()) - 24));
      const maxH = Math.max(220, Math.round((parent?.height ?? window.innerHeight / pageZoom()) - 24));
      setSize((cur) => {
        if (!cur) return cur;
        const w = Math.min(maxW, Math.max(260, cur.w));
        const h = Math.min(maxH, Math.max(220, cur.h));
        return w === cur.w && h === cur.h ? cur : { w, h };
      });
      setChatPos((cur) => {
        if (!cur || !dock.current) return cur;
        const rect = cssRect(dock.current);
        const w = rect?.width ?? 320;
        const h = rect?.height ?? 320;
        const x = Math.round(Math.min(Math.max(8, cur.x), Math.max(8, maxW + 16 - w)));
        const y = Math.round(Math.min(Math.max(8, cur.y), Math.max(8, maxH + 16 - h)));
        return x === cur.x && y === cur.y ? cur : { x, y };
      });
    };
    clampToViewport();
    window.addEventListener("resize", clampToViewport);
    return () => window.removeEventListener("resize", clampToViewport);
  }, [out, dock]);
  // Stretch the chat from its top-right corner: up for taller, right for wider.
  const stretch = (event: React.PointerEvent) => {
    if (event.button !== 0 || !dock.current || chatOpts.pinned) return;
    event.preventDefault();
    event.stopPropagation();
    stretchCleanup.current?.();
    const captureEl = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    const pointerId = event.pointerId;
    try {
      captureEl?.setPointerCapture?.(pointerId);
    } catch {
      // Synthetic pointer events may not support capture.
    }
    document.documentElement.classList.add("window-dragging");
    // In CSS pixels (a player's UI scale zooms the page).
    const rect = cssRect(dock.current);
    const room = cssRect(dock.current.parentElement);
    const originX = chatPos ? chatPos.x : rect && room ? Math.round(rect.left - room.left) : 8;
    const originY = chatPos ? chatPos.y : rect && room ? Math.round(rect.top - room.top) : 8;
    const start = {
      x: cssX(event.clientX),
      y: cssY(event.clientY),
      w: dock.current.offsetWidth,
      h: dock.current.offsetHeight,
      bottom: originY + dock.current.offsetHeight,
      originX,
      detached: Boolean(chatPos),
    };
    let rafId = 0;
    let pending: { w: number; h: number; y?: number } | null = null;
    let lastPos: { x: number; y: number } | null = null;
    const flush = () => {
      rafId = 0;
      if (!pending) return;
      const next = pending;
      pending = null;
      setSize({ w: next.w, h: next.h });
      if (next.y !== undefined) {
        lastPos = { x: start.originX, y: next.y };
        setChatPos(lastPos);
      }
    };
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      if (moveEvent.pointerType === "mouse" && (moveEvent.buttons & 1) === 0) {
        up();
        return;
      }
      const maxW = (room?.width ?? window.innerWidth / pageZoom()) - 24;
      const maxH = (room?.height ?? window.innerHeight / pageZoom()) - 24;
      const w = Math.round(Math.min(maxW, Math.max(280, start.w + cssX(moveEvent.clientX) - start.x)));
      const wantedH = Math.round(Math.max(220, start.h - (cssY(moveEvent.clientY) - start.y)));
      if (start.detached) {
        // Keep the bottom edge fixed when dragging the top-right grip upward so the chat expands UP, not down.
        const minTop = 8;
        const nextY = Math.round(Math.max(minTop, Math.min(start.bottom - 220, start.bottom - wantedH)));
        const h = Math.round(Math.min(maxH, start.bottom - nextY));
        pending = { w, h, y: nextY };
      } else {
        const h = Math.round(Math.min(maxH, wantedH));
        pending = { w, h };
      }
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    };
    const onPointerEnd = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      up();
    };
    const cleanup = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (pending) {
        setSize({ w: pending.w, h: pending.h });
        if (pending.y !== undefined) {
          lastPos = { x: start.originX, y: pending.y };
          setChatPos(lastPos);
        }
        pending = null;
      }
      try {
        if (captureEl?.hasPointerCapture?.(pointerId)) captureEl.releasePointerCapture(pointerId);
      } catch {
        // Already released.
      }
      document.documentElement.classList.remove("window-dragging");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      window.removeEventListener("blur", up);
      if (stretchCleanup.current === cleanup) stretchCleanup.current = null;
    };
    const up = () => {
      cleanup();
      if (lastPos) {
        try {
          window.localStorage.setItem("kraken-chat-pos", JSON.stringify(lastPos));
        } catch {
          /* ignore */
        }
      }
      setSize((now) => {
        try {
          window.localStorage.setItem("kraken-chat-size", JSON.stringify(now));
        } catch {
          /* only this browser forgets */
        }
        return now;
      });
    };
    stretchCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    window.addEventListener("blur", up);
  };
  const resetSize = () => {
    if (chatOpts.pinned) return;
    setSize(null);
    try {
      window.localStorage.removeItem("kraken-chat-size");
    } catch {
      /* nothing kept */
    }
  };
  const resetPos = () => {
    if (chatOpts.pinned) return;
    setChatPos(null);
    try {
      window.localStorage.removeItem("kraken-chat-pos");
    } catch {
      /* nothing kept */
    }
  };
  const dragChat = (event: React.PointerEvent) => {
    if (event.button !== 0 || out || chatOpts.pinned || !dock.current) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const rect = cssRect(dock.current);
    const parent = cssRect(dock.current.parentElement);
    if (!rect || !parent) return;
    const startX = cssX(event.clientX);
    const startY = cssY(event.clientY);
    const originX = rect.left - parent.left;
    const originY = rect.top - parent.top;
    const w = rect.width;
    const h = rect.height;
    let latest = { x: Math.round(originX), y: Math.round(originY) };
    const onMove = (ev: PointerEvent) => {
      const maxX = Math.max(8, parent.width - w - 8);
      const maxY = Math.max(8, parent.height - h - 8);
      latest = {
        x: Math.round(Math.min(maxX, Math.max(8, originX + cssX(ev.clientX) - startX))),
        y: Math.round(Math.min(maxY, Math.max(8, originY + cssY(ev.clientY) - startY))),
      };
      setChatPos(latest);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        window.localStorage.setItem("kraken-chat-pos", JSON.stringify(latest));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // The two other docks share the space left by a resized, anchored chat.
  // A detached or freely positioned window no longer owns the bottom left.
  const anchored = !out && !chatPos;
  useLayoutEffect(() => {
    const desktop = dock.current?.parentElement;
    if (!anchored || !size || !desktop) return;
    desktop.style.setProperty("--chat-width", size.w + "px");
    desktop.style.setProperty("--chat-height", size.h + "px");
    return () => {
      desktop.style.removeProperty("--chat-width");
      desktop.style.removeProperty("--chat-height");
    };
  }, [anchored, size]);

  const dockStyle: React.CSSProperties | undefined = out
    ? undefined
    : {
        ...(size ? { width: size.w, height: size.h } : {}),
        ...(chatPos ? { left: chatPos.x, top: chatPos.y, bottom: "auto" } : {}),
        ...(chatOpts.onTop ? { zIndex: 1200 } : {}),
      };

  return { anchored, dockStyle, dragChat, stretch, resetSize, resetPos };
}
