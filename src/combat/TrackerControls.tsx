import { useState, type ReactNode } from "react";

// A button that asks once before it acts (FG's second click), with a Cancel to change your mind.
export function ConfirmButton({ label, ask, onConfirm, className = "", disabled = false, action }: { label: ReactNode; ask: string; onConfirm: () => void; className?: string; disabled?: boolean; action?: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" className={className} disabled={disabled} data-action={action} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <span className="ct-confirm" role="group" aria-label={ask}>
      <button
        type="button"
        className="danger"
        data-action={action ? `${action}-yes` : undefined}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {ask}
      </button>
      <button type="button" className="ghost" data-action={action ? `${action}-no` : undefined} onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}

// A number typed into the tracker: sent when it is left or on Enter, never a keystroke at a time (clearing
// HP to retype it would otherwise read as Dead and leave a death marker). Not a number: the old one back.
export function NumberBox({ value, onSet, width }: { value: number; onSet: (value: number) => void; width: string }) {
  const [draft, setDraft] = useState(String(value));
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setDraft(String(value));
  }
  const commit = () => {
    const next = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(next) && next !== value) onSet(next);
    else setDraft(String(value));
  };
  return <input type="number" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && commit()} style={{ width }} />;
}

// FG's round counter: typed in (Enter or leaving the box), forwards or back.
export function RoundBox({ round, onSet }: { round: number; onSet: (round: number) => void }) {
  const [draft, setDraft] = useState(String(round));
  const [was, setWas] = useState(round);
  if (was !== round) {
    setWas(round);
    setDraft(String(round));
  }
  const commit = () => {
    const next = Math.round(Number(draft));
    if (Number.isFinite(next) && next >= 1 && next !== round) onSet(next);
    else setDraft(String(round));
  };
  return (
    <label className="ct-round-box">
      Round{" "}
      <input type="number" min={1} value={draft} aria-label="Round" data-action="set-round" title="Type a round to put the counter right (nothing is undone)" onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && commit()} />
    </label>
  );
}
