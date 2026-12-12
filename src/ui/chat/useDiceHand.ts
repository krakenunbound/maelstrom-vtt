import { useEffect, useRef, useState, type RefObject } from "react";
import type { Session } from "../../session/useSession";
import { setThrow } from "../../dice/diceStore";
import { screenOffset } from "../PopOut";
import { cssX, cssY } from "../pageZoom";
import { formulaOf } from "./rollCards";

type HandOptions = {
  session: Pick<Session, "quickSlots" | "setQuickSlots">;
  dock: RefObject<HTMLElement | null>;
  tower: boolean;
  pool: number[];
  setPool: (dice: number[]) => void;
  setMenu: (menu: null) => void;
  rollDice: (dice: number[], inTower: boolean, from?: { x: number; y: number }) => void;
};

export function useDiceHand({ session, dock, tower, pool, setPool, setMenu, rollDice }: HandOptions) {
  // The dice in the hand while a die is dragged from the tray. Only what they are
  // (and whether they are over the tower) is state; where they are is moved on
  // the element itself, so a drag never draws the chat again on every move.
  const [ghost, setGhost] = useState<{ x: number; y: number; sides: number | null; overTower: boolean; held?: number[] } | null>(null);
  // Dice held in the hand (FG's: right-click a die, pick how many): they follow
  // the pointer until a click throws them, drops them in the tower, or puts
  // them on a quick slot; a right-click or Escape puts them back.
  const [held, setHeld] = useState<number[] | null>(null);
  const ghostEl = useRef<HTMLSpanElement | null>(null);
  // The dice in the hand ride in the top layer, as the rolling dice do: over every window, panel and menu.
  const holding = Boolean(ghost);
  useEffect(() => {
    const element = ghostEl.current;
    if (!holding || !element || typeof element.showPopover !== "function") return;
    try {
      if (element.matches(":popover-open")) element.hidePopover();
      element.showPopover();
    } catch {
      // Fallback: .dice-ghost sits at z-index 2147483646.
    }
  }, [holding]);
  const dragged = useRef(false);

  // A quick slot under the pointer (the bar is in the main window).
  const slotAt = (view: Window, x: number, y: number) => {
    if (view !== window) return -1;
    const slot = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-quick-slot]");
    return slot ? Number(slot.dataset.quickSlot) : -1;
  };
  // Dice kept on a quick slot: a click on it rolls them again.
  const keepOnSlot = (index: number, dice: number[]) => {
    // The modifier box stays: a slot's dice read it when they are rolled.
    const formula = formulaOf(dice);
    session.setQuickSlots(session.quickSlots.map((slot, at) => (at === index ? { kind: "dice", formula, label: formula } : slot)));
    setPool([]);
  };
  // How fast the hand was moving as it let go, in screens a second: from the
  // pointer's recent samples on the screen (so a popped-out chat on another monitor
  // throws as the docked one does). Walks backwards from release and preserves
  // peak flick momentum in the last ~85 ms so lifting the mouse button doesn't
  // kill a fast throw, while a slow drag stays genuinely gentle.
  const handSpeed = (samples: { x: number; y: number; t: number }[], screenX: number, screenY: number) => {
    const now = performance.now();
    const recent = samples.filter((s) => now - s.t <= 120);
    const pts = [...recent, { x: screenX, y: screenY, t: now }];
    if (pts.length < 2) return { vx: 0, vy: 0 };
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    // Find the last point with actual motion (in case the finger paused 15-30ms while lifting the button).
    let endIdx = pts.length - 1;
    while (endIdx > 1 && Math.hypot(pts[endIdx].x - pts[endIdx - 1].x, pts[endIdx].y - pts[endIdx - 1].y) < 1.5 && now - pts[endIdx - 1].t <= 55) {
      endIdx -= 1;
    }
    const end = pts[endIdx];
    // Walk backwards from `end` to get a clean 25-75ms release window (not the oldest 140ms wind-up sample).
    let startIdx = endIdx - 1;
    while (startIdx > 0 && end.t - pts[startIdx].t < 30) startIdx -= 1;
    const start = pts[startIdx];
    const dt = Math.max(0.014, (end.t - start.t) / 1000);
    let vx = (end.x - start.x) / dt / w;
    let vy = (end.y - start.y) / dt / h;
    // Also check peak segment speed in the last 85ms; if the user whipped the mouse fast right before release,
    // keep that momentum along the release direction.
    let bestSpeed = Math.hypot(vx, vy);
    let bestVx = vx;
    let bestVy = vy;
    for (let i = pts.length - 1; i >= 1; i--) {
      if (now - pts[i].t > 85) break;
      for (let j = i - 1; j >= 0; j--) {
        const segDt = (pts[i].t - pts[j].t) / 1000;
        if (segDt < 0.012) continue;
        if (segDt > 0.06) break;
        const svx = (pts[i].x - pts[j].x) / segDt / w;
        const svy = (pts[i].y - pts[j].y) / segDt / h;
        const spd = Math.hypot(svx, svy);
        if (spd > bestSpeed) {
          bestSpeed = spd;
          bestVx = svx;
          bestVy = svy;
        }
        break;
      }
    }
    const releaseSpeed = Math.hypot(vx, vy);
    if (bestSpeed > releaseSpeed * 1.15 && bestSpeed > 0.2) {
      // Blend toward peak flick speed while respecting the final release direction when aligned.
      const dot = releaseSpeed > 0.05 ? (vx * bestVx + vy * bestVy) / (releaseSpeed * bestSpeed) : 1;
      if (dot > 0.35) {
        const dirX = releaseSpeed > 0.15 ? vx / releaseSpeed : bestVx / bestSpeed;
        const dirY = releaseSpeed > 0.15 ? vy / releaseSpeed : bestVy / bestSpeed;
        const target = releaseSpeed + (bestSpeed - releaseSpeed) * 0.85;
        vx = dirX * target;
        vy = dirY * target;
      }
    }
    return { vx, vy };
  };
  const sample = (samples: { x: number; y: number; t: number }[], event: PointerEvent) => {
    const now = performance.now();
    samples.push({ x: event.screenX, y: event.screenY, t: now });
    while (samples.length > 2 && now - samples[0].t > 140) samples.shift();
  };
  // Not thrown after all: dropped back on the dice tray (or a right-click, or Escape). Let go anywhere else, over the
  // table, a window or the chat, and they roll: a still hand tosses them gently, a swing keeps its speed.
  const putBack = (view: Window, clientX: number, clientY: number) => Boolean(view.document.elementFromPoint(clientX, clientY)?.closest(".dice-tray"));
  // Thrown on the table from a point: toward the middle when let go without a throw.
  const throwFrom = (view: Window, screenX: number, screenY: number, clientX: number, clientY: number, vx = 0, vy = 0) => {
    const offset = view === window ? { x: screenX - clientX, y: screenY - clientY } : screenOffset();
    const x = Math.min(0.98, Math.max(0.02, (screenX - offset.x) / window.innerWidth));
    const y = Math.min(0.98, Math.max(0.02, (screenY - offset.y) / window.innerHeight));
    // A still hand: they tumble gently out toward the middle. Any swing at all keeps its own speed.
    if (Math.hypot(vx, vy) < 0.05) {
      const dx = 0.5 - x;
      const dy = 0.45 - y;
      const length = Math.hypot(dx, dy) || 1;
      vx = (dx / length) * 0.3;
      vy = (dy / length) * 0.3;
    }
    setThrow({ x, y, vx, vy });
  };
  // The hand follows the pointer; letting go of the button says where the dice go.
  useEffect(() => {
    if (!held) return;
    const view = dock.current?.ownerDocument.defaultView ?? window;
    let frame = 0;
    let last = { x: 0, y: 0 };
    const samples: { x: number; y: number; t: number }[] = [];
    const overTower = (x: number, y: number) => Boolean(view.document.elementFromPoint(x, y)?.closest(".tower"));
    const place = () => {
      frame = 0;
      const element = ghostEl.current;
      if (element) {
        element.style.left = `${cssX(last.x)}px`;
        element.style.top = `${cssY(last.y)}px`;
      }
      const nowOver = overTower(last.x, last.y);
      setGhost((current) => (current && current.overTower !== nowOver ? { ...current, overTower: nowOver } : current));
    };
    const move = (event: PointerEvent) => {
      sample(samples, event);
      last = { x: event.clientX, y: event.clientY };
      if (!frame) frame = view.requestAnimationFrame(place);
    };
    const done = () => {
      setHeld(null);
      setGhost(null);
    };
    // Pressing the button grips the dice and does nothing else; letting go
    // throws them (FG), as fast and as far as the hand was swinging then.
    let gripped = -1;
    const down = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      gripped = event.button;
    };
    const up = (event: PointerEvent) => {
      // Only the release of a press made while holding them (not the menu's own click).
      if (gripped !== event.button) return;
      gripped = -1;
      event.preventDefault();
      event.stopPropagation();
      done();
      // A right-click puts them back.
      if (event.button !== 0) return;
      const slot = slotAt(view, event.clientX, event.clientY);
      if (slot >= 0) return keepOnSlot(slot, held);
      if (overTower(event.clientX, event.clientY)) return rollDice(held, true, { x: event.clientX, y: event.clientY });
      const { vx, vy } = handSpeed(samples, event.screenX, event.screenY);
      if (putBack(view, event.clientX, event.clientY)) return;
      throwFrom(view, event.screenX, event.screenY, event.clientX, event.clientY, vx, vy);
      rollDice(held, tower, { x: event.clientX, y: event.clientY });
    };
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") done();
    };
    view.addEventListener("pointermove", move, true);
    view.addEventListener("pointerdown", down, true);
    view.addEventListener("pointerup", up, true);
    view.addEventListener("click", swallow, true);
    view.addEventListener("contextmenu", swallow, true);
    view.addEventListener("keydown", key);
    return () => {
      if (frame) view.cancelAnimationFrame(frame);
      view.removeEventListener("pointermove", move, true);
      view.removeEventListener("pointerdown", down, true);
      view.removeEventListener("pointerup", up, true);
      view.removeEventListener("keydown", key);
      // The click (or right-click) that put them down goes by first.
      view.setTimeout(() => {
        view.removeEventListener("click", swallow, true);
        view.removeEventListener("contextmenu", swallow, true);
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);
  const pickUp = (dice: number[], at: { x: number; y: number }) => {
    setMenu(null);
    setPool([]);
    setHeld(dice);
    setGhost({ x: at.x, y: at.y, sides: null, overTower: false, held: dice });
  };

  // FG's tray: drag a die (or the pool) out and let go to throw it the way
  // the hand moved, or drop it on the dice tower. A click adds it to the pool.
  const startDrag = (event: React.PointerEvent, sides: number | null) => {
    if (event.button !== 0) return;
    const view = event.currentTarget.ownerDocument.defaultView ?? window;
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    // Where the hand was, on the screen (so a popped-out chat on another
    // monitor throws onto the table as the docked one does).
    const samples: { x: number; y: number; t: number }[] = [];
    const overTower = (x: number, y: number) => Boolean(view.document.elementFromPoint(x, y)?.closest(".tower"));
    let over = false;
    let frame = 0;
    let last = { x: startX, y: startY };
    // Once a frame at most: the ghost moved, and the tower asked about.
    const place = () => {
      frame = 0;
      const element = ghostEl.current;
      if (element) {
        element.style.left = `${cssX(last.x)}px`;
        element.style.top = `${cssY(last.y)}px`;
      }
      const nowOver = overTower(last.x, last.y);
      if (nowOver !== over) {
        over = nowOver;
        setGhost((current) => (current ? { ...current, overTower: nowOver } : current));
      }
    };
    const move = (moveEvent: PointerEvent) => {
      if (!dragging && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 10) {
        dragging = true;
        over = overTower(moveEvent.clientX, moveEvent.clientY);
        setGhost({ x: moveEvent.clientX, y: moveEvent.clientY, sides, overTower: over });
      }
      if (!dragging) return;
      sample(samples, moveEvent);
      last = { x: moveEvent.clientX, y: moveEvent.clientY };
      if (!frame) frame = view.requestAnimationFrame(place);
    };
    const up = (upEvent: PointerEvent) => {
      if (frame) view.cancelAnimationFrame(frame);
      view.removeEventListener("pointermove", move);
      view.removeEventListener("pointerup", up);
      view.removeEventListener("pointercancel", up);
      setGhost(null);
      if (!dragging) return;
      dragged.current = true;
      view.setTimeout(() => (dragged.current = false), 0);
      const dice = sides ? [...pool, sides] : pool;
      const slot = slotAt(view, upEvent.clientX, upEvent.clientY);
      if (slot >= 0) {
        keepOnSlot(slot, dice);
        return;
      }
      if (overTower(upEvent.clientX, upEvent.clientY)) {
        rollDice(dice, true, { x: upEvent.clientX, y: upEvent.clientY });
        return;
      }
      // Thrown on the table (the main window's): the dice leave the hand there, that fast.
      const { vx, vy } = handSpeed(samples, upEvent.screenX, upEvent.screenY);
      if (putBack(view, upEvent.clientX, upEvent.clientY)) return;
      throwFrom(view, upEvent.screenX, upEvent.screenY, upEvent.clientX, upEvent.clientY, vx, vy);
      rollDice(dice, tower, { x: upEvent.clientX, y: upEvent.clientY });
    };
    view.addEventListener("pointermove", move);
    view.addEventListener("pointerup", up);
    view.addEventListener("pointercancel", up);
  };

  return { ghost, ghostEl, dragged, pickUp, startDrag };
}
