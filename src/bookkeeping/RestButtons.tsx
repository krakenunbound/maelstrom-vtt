import { useState } from "react";
import type { Session } from "../session/useSession";
import { Icon } from "../ui/icons";

// The rests a game declares (shared/<id>/bookkeeping.mjs rest): Short rest (5E: how many Hit Point
// Dice to spend) and Long rest, for one character (recordId) or, for the GM, the whole party
// (party: the calendar moves on by the rest). The host plays them (electron/bookkeeping.cjs rest).
export type CustomRestDecl = { id: string; label: string; gmOnly?: boolean; hours?: number };

export function RestButtons({ session, recordId, rests, customRests = [], hitDice = null, party = false, onError = () => undefined, onDone }: { session: Session; recordId?: string; rests?: { short?: unknown; long?: unknown } | null; customRests?: CustomRestDecl[]; hitDice?: number | null; party?: boolean; onError?: (text: string) => void; onDone?: (text: string) => void }) {
  const [dice, setDice] = useState(1);
  const [busy, setBusy] = useState(false);
  const visibleCustom = (customRests ?? []).filter((item) => item?.id && (!item.gmOnly || session.role === "dm"));
  const hasShort = Boolean(rests?.short);
  const hasLong = Boolean(rests?.long && session.role === "dm");
  const maxDice = hitDice !== null ? Math.max(0, hitDice) : 0;
  const effectiveDice = hitDice !== null ? Math.min(Math.max(0, Math.round(dice)), maxDice) : 0;
  if (!hasShort && !hasLong && visibleCustom.length === 0) return null;
  const go = (kind: string, label?: string) => {
    setBusy(true);
    void session
      .rest(party ? null : (recordId ?? null), kind, kind === "short" && hitDice !== null && !party ? { hitDice: effectiveDice } : {})
      .then((result) => {
        onError("");
        onDone?.(party ? `The party takes ${label ? label : `a ${kind} rest`}${Number(result.hours) ? `: ${result.hours} hour${Number(result.hours) === 1 ? "" : "s"} pass` : ""}.` : "");
      })
      .catch((error: unknown) => onError(error instanceof Error ? error.message : String(error)))
      .finally(() => setBusy(false));
  };
  return (
    <div className="supplies-row rest-buttons" aria-label={party ? "Rest the party" : "Rest"}>
      <Icon name="moon" size={14} title="Rest" />
      {hasShort ? (
        <>
          {hitDice !== null && !party ? (
            <label className="rest-dice" title="Hit Point Dice to spend on the short rest">
              <input type="number" min={0} max={maxDice} value={effectiveDice} onChange={(event) => setDice(Math.min(maxDice, Math.max(0, Math.round(Number(event.target.value) || 0))))} aria-label="Hit Point Dice to spend" />
              <small className="hint">of {hitDice} HD</small>
            </label>
          ) : null}
          <button type="button" className="supplies-act" data-action={party ? "party-short-rest" : "short-rest"} disabled={busy} onClick={() => go("short")} title={party ? "Every party member takes a short rest; the clock moves on" : "A short rest by the game's rules"}>
            Short rest
          </button>
        </>
      ) : null}
      {/* A long rest is the GM's to call: players see Short rest only. */}
      {hasLong ? (
        <button type="button" className="supplies-act" data-action={party ? "party-long-rest" : "long-rest"} disabled={busy} onClick={() => go("long")} title={party ? "Every party member takes a long rest (a ration each); the clock moves on" : "A long rest by the game's rules (a ration eaten)"}>
          Long rest
        </button>
      ) : null}
      {visibleCustom.map((item) => (
        <button key={item.id} type="button" className="supplies-act" data-action={party ? `party-rest-${item.id}` : `rest-${item.id}`} disabled={busy} onClick={() => go(item.id, item.label)} title={item.label}>
          {item.label}
        </button>
      ))}
    </div>
  );
}
