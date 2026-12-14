import { useEffect, useState } from "react";
import type { TurnTimer as Timer } from "../session/useSession";

// The seconds left on the turn timer (the table option turnTimer), from this browser's own clock.
export function secondsLeft(timer: Timer | undefined, now = Date.now()) {
  if (!timer?.endsAt) return null;
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

// The turn timer's ring: the time left of the active creature's turn, counting down; "Time" at zero.
// The host sends it with the tracker (electron/tableServer.cjs turnTimerState), the same on every seat.
export function TurnTimer({ timer, className = "" }: { timer: Timer | undefined; className?: string }) {
  const [left, setLeft] = useState<number | null>(() => secondsLeft(timer));
  useEffect(() => {
    const next = secondsLeft(timer);
    setLeft(next);
    if (next === null || next <= 0) return;
    const tick = window.setInterval(() => {
      const value = secondsLeft(timer);
      setLeft((prev) => (prev === value ? prev : value));
      if (value === null || value <= 0) window.clearInterval(tick);
    }, 250);
    return () => window.clearInterval(tick);
  }, [timer?.endsAt]);
  if (!timer || left === null) return null;
  const share = Math.round((left / Math.max(1, timer.seconds)) * 100);
  const words = left > 0 ? `${left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : left}` : "Time";
  const said = left > 0 ? `${left} seconds left of this turn${timer.endAtZero ? "; it ends at zero" : ""}` : "Time: this turn's time is up";
  return (
    <span className={`turn-timer ${left === 0 ? "up" : left <= Math.min(10, timer.seconds / 4) ? "low" : ""} ${className}`} data-turn-timer={left} title={said}>
      <span className="turn-timer-dial">
        <progress className="turn-timer-ring" value={share} max={100} aria-label="Turn timer" aria-valuetext={said} style={{ "--value": share } as React.CSSProperties} />
        {left > 0 ? <b aria-hidden="true">{words}</b> : null}
      </span>
      {left > 0 ? null : <strong aria-hidden="true">{words}</strong>}
    </span>
  );
}
