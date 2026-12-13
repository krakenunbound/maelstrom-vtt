import { useState, useSyncExternalStore } from "react";
import { INSTRUCTIONS } from "../../../shared/dnd35/wizardText.mjs";

export type Page = "basics" | "race" | "class" | "languages" | "alignment" | "skills" | "feats" | "equipment" | "spells" | "details" | "commit";

export type LibRow = { key: string; name: string; data: Record<string, unknown>; source: string; path: string };

export const text = (html: unknown) =>
  String(html ?? "")
    .replace(/<\/p>|<\/h>/gi, "\n")
    .replace(/<li>/gi, "  - ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// Open or closed on every page at once (kept in this browser).
const instructions = (() => {
  let open = (() => {
    try {
      return window.localStorage.getItem("kraken-wizard35-instructions") !== "closed";
    } catch {
      return true;
    }
  })();
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => open,
    toggle() {
      open = !open;
      try {
        window.localStorage.setItem("kraken-wizard35-instructions", open ? "open" : "closed");
      } catch {
        /* this screen only */
      }
      for (const listener of listeners) listener();
    },
  };
})();

export function Instructions({ page }: { page: Page }) {
  const open = useSyncExternalStore(instructions.subscribe, instructions.get);
  const lines = String((INSTRUCTIONS as Record<string, string>)[page] ?? "").split("\n").filter(Boolean);
  return (
    <section className="ccw-instructions">
      <button type="button" className="ccw-plate" aria-expanded={open} onClick={instructions.toggle}>
        Instructions <span aria-hidden>{open ? "−" : "+"}</span>
      </button>
      {open ? (
        <div className="ccw-lore">
          {lines.filter((line) => !/^\d+\.\s/.test(line)).map((line, index) => (
            <p key={index}>{line}</p>
          ))}
          {lines.some((line) => /^\d+\.\s/.test(line)) ? (
            <ol>
              {lines.filter((line) => /^\d+\.\s/.test(line)).map((line, index) => (
                <li key={index}>{line.replace(/^\d+\.\s*/, "")}</li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
export function Card({ title, body }: { title: string; body: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={open ? "ccw-card open" : "ccw-card"}>
      <button type="button" className="ccw-card-title" disabled={!body} onClick={() => setOpen(!open)} aria-expanded={open}>
        <b>{title}</b> {body ? <span aria-hidden>{open ? "−" : "+"}</span> : null}
      </button>
      {open ? <p className="ccw-card-text">{body}</p> : null}
    </div>
  );
}
// A list of records to choose from, with FG's Source and Name filters.
export function PickList({ rows, kind, onPick, chosen, status }: { rows: LibRow[]; kind: string; onPick: (row: LibRow) => void; chosen?: string; status?: (row: LibRow) => { text: string; blocked: boolean; remove?: () => void } }) {
  const [source, setSource] = useState("(All)");
  const [name, setName] = useState("");
  const [reading, setReading] = useState("");
  const sources = ["(All)", ...[...new Set(rows.map((row) => row.source))].sort()];
  const shown = rows.filter((row) => (source === "(All)" || row.source === source) && row.name.toLowerCase().includes(name.toLowerCase()));
  return (
    <div className="ccw-picklist">
      <div className="ccw-filter">
        <label>
          Source
          <select value={source} onChange={(event) => setSource(event.target.value)} aria-label={`${kind} source`}>
            {sources.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Name
          <input value={name} onChange={(event) => setName(event.target.value)} aria-label={`${kind} name filter`} />
        </label>
      </div>
      {shown.map((row) => {
        const state = status?.(row);
        return (
          <div key={row.key} className={state?.blocked ? "ccw-pick blocked" : chosen === row.name || (state && /^Selected/.test(state.text)) ? "ccw-pick on" : "ccw-pick"}>
            <button type="button" className="ccw-add" title="Choose" aria-label={`Choose ${row.name}`} onClick={() => onPick(row)} {...{ [`data-${kind}`]: row.name }}>
              +
            </button>
            <button type="button" className="ccw-pick-name" title="Read it" onClick={() => setReading(reading === row.key ? "" : row.key)}>
              {row.name}
              {state?.text ? <small> - {state.text}</small> : null}
            </button>
            <span className="ccw-pick-source">
              {state?.remove ? (
                <button type="button" className="ccw-remove" aria-label={`Remove ${row.name}`} onClick={state.remove}>
                  −
                </button>
              ) : null}{" "}
              {row.source}
            </span>
            {reading === row.key ? <p className="ccw-reading">{text(row.data.text ?? row.data.benefit ?? row.data.description) || "No text."}</p> : null}
          </div>
        );
      })}
      {shown.length === 0 ? <p className="hint">Nothing matches.</p> : null}
    </div>
  );
}
