import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Session, TorchTimerItem } from "../session/useSession";

// Live Torch Timer indicator in the top bar (shown when the GM enables Settings > Bookkeeping > Torch timer).
// Displays a burning torch icon, fuel gauge, and countdown for lit tokens on the current map; auto-extinguishes
// server-side when time hits zero. Clicking opens the list of all active light sources (with GM Relight / Snuff).
function formatLeft(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function TorchSvg({ low, lit }: { low: boolean; lit: boolean }) {
  return (
    <svg className={`torch-svg${lit ? " lit" : ""}${low ? " low" : ""}`} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      {lit ? (
        <>
          <path className="torch-flame-outer" d="M12 2c2.8 3.2 4.4 5.4 4.4 7.6 0 2.5-2 4.4-4.4 4.4s-4.4-1.9-4.4-4.4C7.6 7.4 9.2 5.2 12 2z" fill="#ff8a2a" />
          <path className="torch-flame-inner" d="M12 5.5c1.5 1.8 2.3 3.2 2.3 4.5 0 1.4-1 2.4-2.3 2.4S9.7 11.4 9.7 10c0-1.3.8-2.7 2.3-4.5z" fill="#ffe58a" />
        </>
      ) : null}
      <path d="M8.5 13.5h7l-1.3 2.5h-4.4l-1.3-2.5z" fill="#8b6f47" />
      <path d="M10.4 16h3.2l-.7 6h-1.8l-.7-6z" fill="#5e4326" />
    </svg>
  );
}

export function TorchTimer({ session }: { session: Session }) {
  const minutes = session.options.torchTimer === undefined ? 60 : session.options.torchTimer;
  const enabled = minutes > 0;
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const box = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number }>({ top: 44, right: 12 });
  const { items, paused, syncedAt } = session.torches;

  useEffect(() => {
    if (!enabled || items.length === 0 || paused) return;
    const onVis = () => {
      if (!document.hidden) setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVis);
    const id = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(id);
    };
  }, [enabled, items.length, paused]);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = box.current?.getBoundingClientRect();
      if (rect) setPos({ top: Math.round(rect.bottom + 6), right: Math.max(8, Math.round(window.innerWidth - rect.right)) });
    };
    place();
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.target instanceof Node && (box.current?.contains(event.target) || popover.current?.contains(event.target))) return;
      setOpen(false);
    };
    window.addEventListener("resize", place);
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  // Starts when someone lights a torch and disappears cleanly when no lights are burning.
  if (!enabled || items.length === 0) return null;

  const elapsed = paused ? 0 : Math.max(0, now - syncedAt);
  const live: (TorchTimerItem & { nowLeft: number; pct: number; low: boolean })[] = items.map((item) => {
    const nowLeft = Math.max(0, item.leftMs - elapsed);
    const pct = item.totalMs > 0 ? Math.min(100, Math.max(0, (nowLeft / item.totalMs) * 100)) : 0;
    const low = nowLeft > 0 && (nowLeft <= 10 * 60 * 1000 || pct <= 20);
    return { ...item, nowLeft, pct, low };
  });
  const urgent = live[0];
  const gm = session.role === "dm";

  return (
    <div className="torch-hud" ref={box} data-torch-timer="lit">
      <button
        type="button"
        className={["torch-pill", "lit", urgent.low ? "low" : "", paused ? "paused" : ""].filter(Boolean).join(" ")}
        data-action="torch-timer"
        aria-expanded={open}
        title={`${urgent.name}'s ${urgent.light}: ${formatLeft(urgent.nowLeft)} left${live.length > 1 ? ` (+${live.length - 1} more lit)` : ""}${paused ? " (paused)" : ""}`}
        onClick={() => setOpen((v) => !v)}
      >
        <TorchSvg lit low={urgent.low} />
        <span className="torch-bearer">{urgent.name}</span>
        <span className="torch-time">{formatLeft(urgent.nowLeft)}</span>
        <span className="torch-bar" aria-hidden="true">
          <i style={{ width: `${urgent.pct}%` }} />
        </span>
        {live.length > 1 ? <small className="torch-count">+{live.length - 1}</small> : null}
      </button>
      {open
        ? createPortal(
            <div className="torch-popover" ref={popover} role="dialog" aria-label="Active light sources" style={{ top: pos.top, right: pos.right }}>
              <header>
                <strong>Lit Torches &amp; Lights</strong>
                <small>{paused ? "Paused" : `${live.length} burning`}</small>
              </header>
              <ul>
                {live.map((item) => (
                  <li key={item.tokenId} className={item.low ? "low" : ""}>
                    <div className="torch-row-head">
                      <TorchSvg lit low={item.low} />
                      <span className="torch-row-name" title={`${item.name} — ${item.light}`}>
                        <b>{item.name}</b> <small>{item.light}</small>
                      </span>
                      <span className="torch-row-time">{formatLeft(item.nowLeft)}</span>
                    </div>
                    <div className="torch-row-meter">
                      <span className="torch-bar">
                        <i style={{ width: `${item.pct}%` }} />
                      </span>
                      {gm ? (
                        <span className="torch-row-actions">
                          <button type="button" className="ghost" title="Consume a fresh torch/oil from pack and reset burn timer" onClick={() => session.torchAction("relight", item.tokenId)}>
                            Relight
                          </button>
                          <button type="button" className="ghost" title="Extinguish this light" onClick={() => session.torchAction("snuff", item.tokenId)}>
                            Snuff
                          </button>
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
