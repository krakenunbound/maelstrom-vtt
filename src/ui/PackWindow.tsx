import { useState } from "react";
import type { Session } from "../session/useSession";
import { manifestOf } from "../rulesets";
import { Icon } from "./icons";

// Declarative window declared by an external ruleset pack in game.json (`windows: [{ id, title, label, icon, description, actions }]`).
export function PackWindow({ session, windowId }: { session: Session; windowId: string }) {
  const manifest = manifestOf(session.ruleset);
  const spec = (manifest.windows ?? []).find((w) => w.id === windowId);
  const gm = session.role === "dm";
  const me = session.players.find((s) => s.id === session.selfId)?.name ?? "";
  const characters = Object.values(session.records).filter((r) => r.type === "character" && (gm || r.owner === me));
  const [selectedId, setSelectedId] = useState(() => characters[0]?.id ?? "");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  if (!spec) {
    return <p className="hint">This ruleset window is no longer available.</p>;
  }
  const activeId = characters.some((c) => c.id === selectedId) ? selectedId : (characters[0]?.id ?? "");
  const visibleActions = (spec.actions ?? []).filter((a) => !a.gmOnly || gm);

  const runAction = async (act: NonNullable<typeof spec.actions>[number]) => {
    setBusy(true);
    setStatus("");
    try {
      if (act.packAction) {
        const res = await session.packAction(activeId || null, act.packAction, {});
        setStatus(typeof res?.message === "string" && res.message ? res.message : `Ran ${act.label}.`);
      } else if (act.roll) {
        session.roll(act.roll, act.label);
        setStatus(`Rolled ${act.roll}.`);
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pack-window" data-pack-window={windowId}>
      <header className="pack-window-head">
        <h3>
          <Icon name={spec.icon || "bookmark"} size={16} /> {spec.title || spec.label}
        </h3>
        {spec.description ? <p className="hint">{spec.description}</p> : null}
      </header>
      {characters.length > 0 ? (
        <label className="pack-window-who">
          Character{" "}
          <select value={activeId} onChange={(e) => setSelectedId(e.target.value)} aria-label="Target character">
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {visibleActions.length > 0 ? (
        <ul className="pack-window-actions">
          {visibleActions.map((act, idx) => (
            <li key={act.id ?? act.packAction ?? idx}>
              <div className="pack-window-action-copy">
                <b>{act.label}</b>
                {act.description ? <small className="hint">{act.description}</small> : null}
              </div>
              <button
                type="button"
                className="play-button"
                data-pack-window-action={act.packAction ?? act.id ?? String(idx)}
                disabled={busy}
                onClick={() => void runAction(act)}
              >
                {act.roll ? `Roll ${act.roll}` : "Run"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">No actions configured for this window.</p>
      )}
      {status ? (
        <p className="hint pack-window-status" role="status">
          {status}
        </p>
      ) : null}
    </section>
  );
}
