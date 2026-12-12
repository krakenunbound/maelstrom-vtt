import { useId, useMemo, useState } from "react";
import type { QuickSlot, Session, TableRecord } from "../../session/useSession";
import { Icon } from "../../ui/icons";
import { slotDrag } from "../../ui/linkDrag";
import { DropZone } from "../RecordEditor";

// FG's Item Forge: base items and templates (item templates, or items and spells used as them) merged by the
// game's forge rules into new campaign items. Drag records onto Base items or Templates, or pick them by name.
const FORGE_TYPES = ["item", "itemtemplate", "spell"];
const BONUS_CHOICE = /,?\s*\+1,\s*\+2,?\s*or\s*\+3$/i;
export function ItemForge({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [bases, setBases] = useState<string[]>([]);
  const [templates, setTemplates] = useState<string[]>([]);
  const [bonus, setBonus] = useState(1);
  const [status, setStatus] = useState("");
  // The names to pick from (an active book's thousand and more), made only while the forge is open.
  const [open, setOpen] = useState(false);
  const own = useId();
  const byName = useMemo(
    () => new Map(open ? Object.values(session.records).filter((record) => FORGE_TYPES.includes(record.type)).map((record) => [`${record.name}${record.source ? ` (${record.source})` : ""}`, record]) : []),
    [open, session.records],
  );
  const accepts = (link: QuickSlot) => link.kind === "record" && FORGE_TYPES.includes(session.records[link.record]?.type ?? "");
  const add = (set: (fn: (list: string[]) => string[]) => void, id: string) => set((list) => (list.includes(id) ? list : [...list, id].slice(0, 20)));
  const choice = templates.some((id) => BONUS_CHOICE.test(session.records[id]?.name ?? ""));
  const slot = (label: string, ids: string[], set: typeof setBases, which: string, spellsToo: boolean) => (
    <DropZone label={which} accepts={(link) => accepts(link) && link.kind === "record" && (spellsToo || session.records[link.record]?.type !== "spell")} onLink={(link) => link.kind === "record" && add(set, link.record)}>
      <div className="forge-slot" data-forge={which}>
        <strong>{label}</strong>
        {ids.length ? (
          <ul>
            {ids.map((id) => (
              <li key={id}>
                <span className="records-name" {...slotDrag({ kind: "record", record: id, label: session.records[id]?.name ?? id })}>{session.records[id]?.name ?? id}</span>
                <button type="button" className="ghost" title="Take out" aria-label={`Take ${session.records[id]?.name ?? "it"} out`} onClick={() => set((list) => list.filter((other) => other !== id))}>
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">{spellsToo ? "Drop templates, magic items or spells here" : "Drop items here"}</p>
        )}
        <form
          className="cc-inline"
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem("pick") as HTMLInputElement;
            const record = byName.get(input.value);
            if (!record || (!spellsToo && record.type === "spell")) return setStatus(`No ${spellsToo ? "item, template or spell" : "item"} named ${input.value}.`);
            add(set, record.id);
            input.value = "";
          }}
        >
          <label htmlFor={`${own}-${which}`} className="sr-only">
            Add to {label} by name
          </label>
          <input id={`${own}-${which}`} name="pick" list={`${own}-names`} placeholder="Name…" autoComplete="off" data-forge-pick={which} />
          <button type="submit" title={`Add to ${label}`} aria-label={`Add to ${label}`}>
            <Icon name="plus" />
          </button>
        </form>
      </div>
    </DropZone>
  );
  return (
    <details className="table-import item-forge" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Item Forge</summary>
      <datalist id={`${own}-names`} data-forge-names="">
        {[...byName.keys()].map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="forge-slots">
        {slot("Base items", bases, setBases, "bases", false)}
        {slot("Templates", templates, setTemplates, "templates", true)}
      </div>
      <div className="cc-inline">
        {choice ? (
          <label>
            Bonus{" "}
            <select value={bonus} onChange={(event) => setBonus(Number(event.target.value))} data-forge="bonus">
              <option value={1}>+1</option>
              <option value={2}>+2</option>
              <option value={3}>+3</option>
            </select>
          </label>
        ) : null}
        <button
          type="button"
          data-action="item-forge"
          disabled={!templates.length || (!bases.length && templates.length < 2)}
          onClick={() =>
            void session
              .content<{ made: TableRecord[]; problems: string[] }>("item-forge", { base: bases, templates, bonus })
              .then(({ made, problems }) => {
                setStatus(`Forged ${made.map((record) => record.name).join(", ")}.${problems.length ? ` ${problems.join(" ")}` : ""}`);
                if (made[0]) onMade(made[0]);
              })
              .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not forge that."))
          }
        >
          Forge
        </button>
        <button type="button" className="ghost" data-action="item-forge-reset" disabled={!bases.length && !templates.length} onClick={() => (setBases([]), setTemplates([]), setStatus(""))}>
          Reset
        </button>
      </div>
      <p className="hint" role="status">
        {status}
      </p>
    </details>
  );
}
