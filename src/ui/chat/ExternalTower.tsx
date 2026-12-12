import { usePreviewed } from "../pickerPreview";
import { useEffect, useRef, useState } from "react";
import type { Session } from "../../session/useSession";
import { diceStore } from "../../dice/diceStore";
import { TowerArt, towerLook } from "../TowerArt";
import { agentCommands } from "../agentCommands";
import { Icon } from "../icons";
import { useWindows } from "../Windows";
import { cssX, cssY, pageZoom } from "../pageZoom";

// The chat window (FG's, bottom left): the log, a line to type in, the dice
// tray (click dice to gather a pool, then roll), the modifier box, and the
// dice tower (a roll only the GM sees).
// Where this screen keeps the tower apart from the chat (by screen, not by
// table), and whether it is locked there (it cannot be dragged).
const TOWER_PLACE = "kraken-tower-place";
type TowerPlace = { x: number; y: number; locked: boolean };

// In CSS pixels: a player's UI scale (the page's zoom) makes the screen that many CSS pixels wider.
const towerFits = (x: number, y: number, w = 80, h = 100) => ({ x: Math.round(Math.min(Math.max(0, window.innerWidth / pageZoom() - w), Math.max(0, x))), y: Math.round(Math.min(Math.max(0, window.innerHeight / pageZoom() - h), Math.max(0, y))) });

// FG's dice tower: text dropped on it goes to the GM as a whisper (a note passed under the table).
export const towerTextDrop = (session: Session) => ({
  onDragOver: (event: React.DragEvent) => {
    if ([...event.dataTransfer.types].includes("text/plain") && ![...event.dataTransfer.types].some((type) => type.startsWith("text/kraken") || type.startsWith("application/x-kraken"))) event.preventDefault();
  },
  onDrop: (event: React.DragEvent) => {
    const words = event.dataTransfer.getData("text/plain").trim();
    if (!words || [...event.dataTransfer.types].some((type) => type.startsWith("text/kraken") || type.startsWith("application/x-kraken"))) return;
    event.preventDefault();
    session.sendChat(words.slice(0, 2000), { to: ["GM"] });
  },
});

function towerPlace(): TowerPlace {
  try {
    const saved = JSON.parse(window.localStorage.getItem(TOWER_PLACE) ?? "null");
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { ...towerFits(saved.x, saved.y), locked: saved.locked === true };
  } catch {
    /* the default place */
  }
  return { ...towerFits(window.innerWidth / pageZoom() - 300, window.innerHeight / pageZoom() - 190), locked: false };
}
function keepTowerPlace(place: TowerPlace) {
  try {
    window.localStorage.setItem(TOWER_PLACE, JSON.stringify(place));
  } catch {
    /* this visit only */
  }
}

// The dice tower standing on the table: a click turns it on or off, a drag
// moves it (kept on this screen) unless it is locked, dice dropped on it go in,
// and a right-click opens its menu beside it: on or off, lock or unlock, fix it
// at x,y; the GM's also change its look (for everyone) or dock it in the chat.
export function ExternalTower({ session, on, drop, title, towerRef, onToggle }: { session: Session; on: boolean; drop: boolean; title: string; towerRef: React.RefObject<HTMLButtonElement | null>; onToggle: () => void }) {
  const [place, setPlaceState] = useState(towerPlace);
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [at, setAt] = useState({ x: "", y: "" });
  const windows = useWindows();
  const gm = session.role === "dm";
  const style = usePreviewed("towerStyle", session.options.towerStyle) || "stone";
  const towerScale = Math.min(2.5, Math.max(0.5, Number(session.options.towerScale) || 1));
  const picture = towerLook(style) ? "" : session.decalUrl(style, "tower");
  const litPicture = picture ? session.decalUrl(style.replace(/(\.[a-z0-9]+)$/i, " lit$1"), "tower") : "";
  const towerSize = Math.round((picture ? 104 : 80) * towerScale);
  const towerHeight = Math.round(towerSize * 1.25);
  useEffect(() => {
    setPlaceState((current) => {
      const fitted = towerFits(current.x, current.y, towerSize, towerHeight);
      return fitted.x === current.x && fitted.y === current.y ? current : { ...current, ...fitted };
    });
  }, [towerSize, towerHeight]);
  const placeRef = useRef(place);
  const setPlace = (next: TowerPlace) => {
    placeRef.current = next;
    setPlaceState(next);
    keepTowerPlace(next);
  };
  const live = useRef({ on, onToggle, setPlace });
  live.current = { on, onToggle, setPlace };
  placeRef.current = place;
  // The agent's hands on it (kraken_tower), as this menu.
  useEffect(
    () =>
      agentCommands.register("tower", (command) => {
        if (command.kind !== "tower") return null;
        const current = live.current;
        const xy = Number.isFinite(command.x) && Number.isFinite(command.y) ? towerFits(Number(command.x), Number(command.y)) : null;
        let lit = current.on;
        if (command.action === "lock") current.setPlace({ ...(xy ?? placeRef.current), locked: true });
        else if (command.action === "unlock") current.setPlace({ ...placeRef.current, locked: false });
        else if (command.action === "place") {
          if (!xy) throw new Error("Give x and y (screen pixels).");
          current.setPlace({ ...placeRef.current, ...xy });
        } else if ((command.action === "on" && !current.on) || (command.action === "off" && current.on)) {
          current.onToggle();
          lit = !lit;
        }
        const shown = placeRef.current;
        return { x: shown.x, y: shown.y, locked: shown.locked, on: lit };
      }),
    [],
  );
  // The menu closes on a click elsewhere, or Escape.
  useEffect(() => {
    if (!menu) return;
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest(".tower-menu")) return;
      setMenu(null);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", away);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", away);
    };
  }, [menu]);
  const dragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanup.current?.(), []);
  const grab = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    dragCleanup.current?.();
    const start = { x: cssX(event.clientX), y: cssY(event.clientY), left: place.x, top: place.y };
    let moved = false;
    let last = place;
    const move = (next: PointerEvent) => {
      // Locked: it stays where it is (a click still turns it on or off).
      if (place.locked) return;
      if (!moved && Math.hypot(cssX(next.clientX) - start.x, cssY(next.clientY) - start.y) < 5) return;
      moved = true;
      setDragging(true);
      last = { ...towerFits(start.left + cssX(next.clientX) - start.x, start.top + cssY(next.clientY) - start.y, towerSize, towerHeight), locked: false };
      setPlaceState(last);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      if (dragCleanup.current === cleanup) dragCleanup.current = null;
    };
    const cancel = () => {
      cleanup();
      setDragging(false);
    };
    const up = () => {
      cleanup();
      setDragging(false);
      if (!moved) return onToggle();
      setPlace(last);
    };
    dragCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };
  const openMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    setAt({ x: String(place.x), y: String(place.y) });
    // Beside it: to its right, or to its left near the screen's right edge.
    const right = place.x + towerSize + 12;
    setMenu({ x: right + 230 > window.innerWidth / pageZoom() ? Math.max(4, place.x - 236) : right, y: Math.min(window.innerHeight / pageZoom() - 270, Math.max(4, place.y)) });
  };
  const fixAt = () => {
    const x = Number(at.x);
    const y = Number(at.y);
    if (at.x.trim() === "" || at.y.trim() === "" || !Number.isFinite(x) || !Number.isFinite(y)) return;
    setPlace({ ...towerFits(x, y), locked: true });
    setMenu(null);
  };
  const choose = (run: () => void) => () => {
    run();
    setMenu(null);
  };
  return (
    <>
      <button
        type="button"
        ref={towerRef}
        className={["tower", "tower-external", on ? "on" : "", drop ? "drop" : "", dragging ? "dragging" : "", place.locked ? "locked" : ""].filter(Boolean).join(" ")}
        data-action="tower-external"
        data-locked={place.locked ? "true" : "false"}
        aria-pressed={on}
        aria-label={on ? "Dice tower on" : "Dice tower off"}
        title={`${title}; ${place.locked ? "locked in place" : "drag it to move it"}; right-click for its menu`}
        style={{ left: place.x, top: place.y }}
        onPointerDown={grab}
        onContextMenu={openMenu}
        {...(session.role === "dm" ? {} : towerTextDrop(session))}
      >
        <TowerArt on={on} busy={drop} style={style} picture={picture} litPicture={litPicture} size={towerSize} />
        {place.locked ? (
          <span className="tower-lock" aria-hidden="true">
            <Icon name="lock" size={11} />
          </span>
        ) : null}
      </button>
      {menu ? (
        <div className="tower-menu" role="menu" aria-label="Dice tower" style={{ left: menu.x, top: menu.y }}>
          <button type="button" role="menuitem" data-action="tower-toggle" onClick={choose(onToggle)}>
            {on ? "Turn the tower off" : "Turn the tower on"}
          </button>
          <button type="button" role="menuitem" data-action="tower-lock" onClick={choose(() => setPlace({ ...place, locked: !place.locked }))}>
            {place.locked ? "Unlock (drag it again)" : "Lock it where it stands"}
          </button>
          <div className="tower-at">
            <span>Fix it at</span>
            <input type="number" aria-label="x" data-field="tower-x" value={at.x} onChange={(event) => setAt({ ...at, x: event.target.value })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && fixAt()} />
            <input type="number" aria-label="y" data-field="tower-y" value={at.y} onChange={(event) => setAt({ ...at, y: event.target.value })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && fixAt()} />
            <button type="button" className="ghost" data-action="tower-fix" title="Put it there and lock it" onClick={fixAt}>
              Set
            </button>
          </div>
          {gm ? (
            <>
              <hr />
              <div className="tower-at" onClick={(event) => event.stopPropagation()}>
                <span>Size</span>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={towerScale}
                  aria-label="Dice tower size"
                  data-field="tower-size"
                  style={{ width: 96 }}
                  onChange={(event) => session.setTableOptions({ towerScale: Number(event.target.value) })}
                />
                <span>{Math.round(towerScale * 100)}%</span>
              </div>
              <button type="button" role="menuitem" data-action="tower-look" onClick={choose(() => windows.open("towers", "Dice Tower"))}>
                Change its look…
              </button>
              <button
                type="button"
                role="menuitem"
                data-action="tower-dock"
                onClick={choose(() => {
                  diceStore.update({ towerExternalLocal: null });
                  session.setTableOptions({ towerExternal: false });
                })}
              >
                Dock it in the chat
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
