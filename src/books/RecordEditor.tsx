import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { QuickSlot, Session, TableRecord, Visibility } from "../session/useSession";
import { Field } from "../core/fields/Field";
import { RichText } from "../core/fields/RichText";
import { Icon } from "../ui/icons";
import { hasLink, LINK_ICON, linkFrom, slotDrag, useOpenLink } from "../ui/QuickSlots";
import { useWindows } from "../ui/Windows";
import { manifestOf } from "../rulesets/index";
import { FormattedText } from "./Records";
import { READ_FRAMES, ReadAloudButton } from "./readAloud";
import { useContextMenu, type MenuItem } from "./Books";
import { GM } from "../ui/gmTitle";
import { encounterPlacing, spotsWanted } from "../table/encounterPlacing";
import { mapWindow } from "../table/imageWindow";
import { QuickMapPanel } from "./QuickMapPanel";

// Editing the campaign's records, as FG's record windows do once their lock
// is open: the GM's (or the owner's) pencil in the window's header, then the
// record's fields (the game's manifest names them, records.<type>.fields;
// else the fields it and its kind's other records carry), its text in the
// core's editor. The kinds the core knows have their own window: a random
// table (rolled from any window, its rows and columns edited), a story with
// its pages, an encounter, a treasure parcel, a quest. FG's right-click
// Duplicate and Delete (with Undo), Copy to campaign for a book's record,
// and the eye's menu: share with everyone, with some players, or none.

// --- Shared with whom -----------------------------------------------------------

export const isShared = (record: TableRecord) => record.visibility === "all";
export const sharedWith = (record: TableRecord): string[] => (Array.isArray(record.visibility) ? record.visibility : []);
// The players the GM can share with: those seated, those holding a character, those it is shared with now.
export function playerNames(session: Session, record?: TableRecord) {
  const names = new Map<string, string>();
  const add = (name: string) => name && !names.has(name.toLowerCase()) && names.set(name.toLowerCase(), name);
  for (const seat of session.players) if (seat.role === "player") add(seat.name);
  for (const entry of session.roster) add(entry.owner);
  if (record) for (const name of sharedWith(record)) add(name);
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
export const shareWords = (record: TableRecord) =>
  isShared(record) ? "Shared with everyone" : sharedWith(record).length ? `Shared with ${sharedWith(record).join(", ")}` : record.visibility === "owner" && record.owner ? `${record.owner}'s` : GM("The GM's alone");
export function shareRecord(session: Session, record: TableRecord, visibility: Visibility) {
  return session.op({ op: "update", id: record.id, patch: { visibility } });
}
// One more player for a record (a row dropped on their portrait, FG's share with one).
export function shareWithPlayer(session: Session, record: TableRecord, name: string) {
  if (isShared(record) || sharedWith(record).some((item) => item.toLowerCase() === name.toLowerCase())) return Promise.resolve(record.id);
  return shareRecord(session, record, [...sharedWith(record), name]);
}

// A player's portrait as a drop place (the GM's): a record, a note or a story
// dragged onto it is shared with that player; a picture is shown to them.
export function shareDrop(session: Session, player: string) {
  return {
    onDragOver: (event: React.DragEvent) => {
      // A link to share, or words (a number) to whisper to them (FG's text dropped on a portrait).
      if (!hasLink(event) && ![...event.dataTransfer.types].includes("text/plain")) return;
      event.preventDefault();
      event.currentTarget.classList.add("share-drop");
    },
    onDragLeave: (event: React.DragEvent) => event.currentTarget.classList.remove("share-drop"),
    onDrop: (event: React.DragEvent) => {
      event.currentTarget.classList.remove("share-drop");
      const link = linkFrom(event);
      if (!link) {
        const words = event.dataTransfer.getData("text/plain").trim().slice(0, 500);
        if (!words) return;
        event.preventDefault();
        session.sendChat(words, { to: [player] });
        return;
      }
      event.preventDefault();
      if (link.kind === "picture") return session.showImage(link.book, link.file, link.label, [player]);
      const record = link.kind === "record" || link.kind === "note" ? session.records[link.record] : null;
      if (record) void shareWithPlayer(session, record, player);
    },
  };
}

// The eye (FG's sharing icon) and its menu: everyone, each player, the GM alone.
export function ShareMenu({ session, record, words = false }: { session: Session; record: TableRecord; words?: boolean }) {
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const names = playerNames(session, record);
  const some = sharedWith(record);
  // A record of a book shared with the players: they see it through the book (the host marks it viaBook).
  const viaBook = Boolean((record as { viaBook?: boolean }).viaBook);
  const on = isShared(record) || some.length > 0 || viaBook;
  const toggle = (name: string) => {
    const has = some.some((item) => item.toLowerCase() === name.toLowerCase());
    const next = has ? some.filter((item) => item.toLowerCase() !== name.toLowerCase()) : [...some, name];
    void shareRecord(session, record, next.length ? next : "gm");
  };
  return (
    <>
      <button
        type="button"
        className={isShared(record) || viaBook ? "records-share on" : some.length ? "records-share some" : "records-share"}
        data-action="record-share"
        aria-pressed={on}
        aria-haspopup="menu"
        title={viaBook ? "The players see it: its book is shared with them (Modules > Players)" : `${shareWords(record)}: click to choose who sees it`}
        {...({ popovertarget: menuId } as object)}
      >
        <Icon name={on ? "eye" : "eye-off"} size={15} />
        {words ? ` ${isShared(record) ? "Shared" : some.length ? `With ${some.join(", ")}` : "Share with the players"}` : null}
      </button>
      <div
        ref={menu}
        id={menuId}
        className="context-menu share-menu"
        {...({ popover: "auto" } as object)}
        role="menu"
        aria-label={`Share ${record.name}`}
        data-share-menu={record.id}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
          const at = items.indexOf(document.activeElement as HTMLButtonElement);
          items[(at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
        }}
      >
        <button type="button" role="menuitemradio" aria-checked={isShared(record)} data-share="all" onClick={() => (void shareRecord(session, record, "all"), menu.current?.hidePopover())}>
          <Icon name="eye" size={14} /> Everyone
        </button>
        {names.length ? <hr /> : null}
        {names.map((name) => (
          <button key={name} type="button" role="menuitemcheckbox" aria-checked={some.some((item) => item.toLowerCase() === name.toLowerCase())} data-share-player={name} onClick={() => toggle(name)}>
            <Icon name="character" size={14} /> {name}
          </button>
        ))}
        <hr />
        <button type="button" role="menuitemradio" aria-checked={!on} data-share="gm" onClick={() => (void shareRecord(session, record, "gm"), menu.current?.hidePopover())}>
          <Icon name="eye-off" size={14} />{GM(" GM only")}
        </button>
      </div>
    </>
  );
}

// --- Copies, deleting, undo -----------------------------------------------------

// A record deleted a moment ago, its Undo shown at the bottom of the desktop.
const undo = (() => {
  let last: { record: TableRecord; at: number } | null = null;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => last,
    set(value: typeof last) {
      last = value;
      for (const listener of listeners) listener();
    },
  };
})();
// Records to open with their lock open (one just made with New or Duplicate).
export const openUnlocked = new Set<string>();

export function useRecordActions(session: Session) {
  const windows = useWindows();
  const open = (id: string, name: string) => {
    openUnlocked.add(id);
    windows.open("record", name, id);
  };
  const duplicate = async (record: TableRecord) => {
    const made = await session.content<TableRecord>("record-copy", { id: record.id });
    open(made.id, made.name);
    return made;
  };
  // A book's record (read from its page, or an active book's) as the campaign's own.
  // unlock: FG's lock on a book's record: the campaign's copy is made and opens with its lock open.
  const copyToCampaign = async (record: TableRecord, book?: string, { unlock = false }: { unlock?: boolean } = {}) => {
    const path = typeof record.data.fgPath === "string" ? record.data.fgPath : "";
    const made = await session.content<TableRecord>("record-copy", session.records[record.id] ? { id: record.id, name: record.name } : { book, path });
    // Unlocked: the campaign's copy opens with its lock open, to change at once.
    if (unlock) openUnlocked.add(made.id);
    open(made.id, made.name);
    return made;
  };
  const remove = async (record: TableRecord) => {
    await session.op({ op: "delete", id: record.id });
    windows.close(`record:${record.id}`);
    undo.set({ record, at: Date.now() });
  };
  // FG's Revert: a book's record as its book has it, the GM's changes dropped.
  const revert = (record: TableRecord) => session.content<TableRecord>("record-revert", { id: record.id });
  const items = (record: TableRecord): MenuItem[] => [
    { label: "Open", icon: "open", run: () => windows.open("record", record.name, record.id) },
    ...(record.source ? [{ label: "Copy to campaign", icon: "import", run: () => void copyToCampaign(record) }] : [{ label: "Duplicate", icon: "plus", run: () => void duplicate(record) }]),
    ...(record.source && typeof record.data.fgPath === "string" ? [{ label: "Revert to the book's", icon: "undo", run: () => void revert(record) }] : []),
    ...(record.source ? [] : [{ label: "Delete", icon: "trash", run: () => void remove(record) }]),
  ];
  return { open, duplicate, copyToCampaign, revert, remove, items };
}

// The Undo for the last delete, for a few seconds (the GM's desktop).
export function UndoToast({ session }: { session: Session }) {
  const last = useSyncExternalStore(undo.subscribe, undo.get);
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => undo.set(null), 8000);
    return () => clearTimeout(timer);
  }, [last]);
  if (!last) return null;
  const { record } = last;
  return (
    <div className="undo-toast" role="status" data-undo={record.id}>
      <span>{record.name} deleted.</span>
      <button
        type="button"
        data-action="record-undo"
        onClick={() => {
          undo.set(null);
          void session.op({ op: "create", input: { id: record.id, type: record.type, name: record.name, owner: record.owner, visibility: record.visibility, data: record.data, ...(record.source ? { source: record.source } : {}) } as never });
        }}
      >
        Undo
      </button>
    </div>
  );
}

// --- The fields --------------------------------------------------------------------

const BOOKKEEPING = new Set(["name", "fgPath", "fgCategory", "version", "picture", "token", "locked", "public", "ccgen", "token3Dflat", "isidentified", "nonid_name", "nonid_notes", "text", "tablerows", "blocks", "npclist", "itemlist", "coinlist"]);
// A short key is an abbreviation (hp, ac, str): shown in capitals.
const labelOf = (key: string) => (key.length <= 3 ? key.toUpperCase() : key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase()));
type FieldDef = { path: string; label: string; kind: "text" | "number" | "textarea" | "select"; options?: { value: string; label: string }[] };
// The fields an editor shows: the game's manifest's for this kind, else the record's own and its kind's.
function fieldsOf(session: Session, record: TableRecord): FieldDef[] {
  const declared = manifestOf(session.ruleset).records?.[record.type]?.fields;
  if (declared?.length) return declared.map((field) => ({ path: field.path, label: typeof field.label === "string" ? field.label : labelOf(field.path), kind: field.kind === "number" || field.kind === "textarea" || field.kind === "select" ? field.kind : "text", options: field.options }));
  const seen = new Map<string, { count: number; number: boolean }>();
  const look = (data: Record<string, unknown>, weight: number) => {
    for (const [key, value] of Object.entries(data)) {
      if (BOOKKEEPING.has(key) || (typeof value !== "string" && typeof value !== "number")) continue;
      if (typeof value === "string" && /<\/?(p|h|list|table|frame)\b/.test(value)) continue;
      const was = seen.get(key) ?? { count: 0, number: typeof value === "number" };
      seen.set(key, { count: was.count + weight, number: was.number && typeof value === "number" });
    }
  };
  look(record.data ?? {}, 1000);
  Object.values(session.records)
    .filter((other) => other.type === record.type && other.id !== record.id)
    .slice(0, 60)
    .forEach((other) => look(other.data ?? {}, 1));
  return [...seen]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 24)
    .map(([path, info]) => ({ path, label: labelOf(path), kind: info.number ? "number" : "text" }));
}
const valueAt = (data: Record<string, unknown>, path: string) => path.split(".").reduce<unknown>((value, key) => (value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined), data);
const patchAt = (path: string, value: unknown) => path.split(".").reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Record<string, unknown>;

// The core's record editor: the name, the fields, a field of the GM's own, the text.
export function RecordFields({ session, record }: { session: Session; record: TableRecord }) {
  const openLink = useOpenLink(session);
  const [extra, setExtra] = useState<string[]>([]);
  const [newField, setNewField] = useState("");
  const fields = fieldsOf(session, record);
  const save = (path: string, value: unknown) => void session.op({ op: "update", id: record.id, patch: { data: patchAt(path, value) } });
  const all = [...fields, ...extra.filter((path) => !fields.some((field) => field.path === path)).map((path) => ({ path, label: labelOf(path), kind: "text" as const }))];
  const text = typeof record.data.text === "string" ? record.data.text : "";
  return (
    <div className="record-editor" data-record-editor={record.id}>
      <dl className="record-fields editing">
        <dt>Name</dt>
        <dd>
          <Field value={record.name} editable label="Name" onSave={(value) => void session.op({ op: "update", id: record.id, patch: { name: value } })} />
        </dd>
        {all.map((field) => (
          <FieldRow key={field.path} field={field} value={valueAt(record.data, field.path)} onSave={(value) => save(field.path, value)} />
        ))}
      </dl>
      <form
        className="records-new cc-inline"
        onSubmit={(event) => {
          event.preventDefault();
          const key = newField.trim().replace(/\s+/g, "_").replace(/[^A-Za-z0-9_]/g, "").toLowerCase();
          if (key && !BOOKKEEPING.has(key)) setExtra([...extra, key]);
          setNewField("");
        }}
      >
        <input value={newField} onChange={(event) => setNewField(event.target.value)} placeholder="Another field (its name)" aria-label="Another field's name" />
        <button type="submit" data-action="record-add-field" disabled={!newField.trim()} title="Add a field to this record">
          <Icon name="plus" size={14} /> Field
        </button>
      </form>
      <h4>Description</h4>
      <RichText value={text} editable label="Description" onSave={(value) => save("text", value)} onOpen={openLink} read={<FormattedText text={text} onOpen={openLink} />} />
    </div>
  );
}
function FieldRow({ field, value, onSave }: { field: FieldDef; value: unknown; onSave: (value: unknown) => void }) {
  return (
    <>
      <dt>{field.label}</dt>
      <dd>
        {field.kind === "select" && field.options ? (
          <select aria-label={field.label} value={String(value ?? "")} onChange={(event) => onSave(event.target.value)}>
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <Field value={value} editable label={field.label} number={field.kind === "number"} area={field.kind === "textarea"} onSave={(text) => onSave(field.kind === "number" ? Number(text) || 0 : text)} />
        )}
      </dd>
    </>
  );
}

// FG's Identified toggle on an item (the GM's), with what the players see instead.
export function IdentifyBar({ session, record }: { session: Session; record: TableRecord }) {
  const identified = !(record.data.isidentified === 0 || record.data.isidentified === "0");
  return (
    <div className="identify-bar" data-identify={identified ? "on" : "off"}>
      <label title="Unidentified, the players see only its unidentified name and notes">
        <input type="checkbox" data-action="record-identified" checked={identified} onChange={(event) => void session.content("identify", { id: record.id, on: event.target.checked })} /> Identified
      </label>
      {identified ? null : (
        <>
          <Field value={record.data.nonid_name ?? ""} editable label="Unidentified name" onSave={(value) => void session.content("identify", { id: record.id, on: false, name: value })} />
          <Field value={record.data.nonid_notes ?? ""} editable area label="Unidentified notes" onSave={(value) => void session.content("identify", { id: record.id, on: false, notes: value })} />
        </>
      )}
    </div>
  );
}

// --- Random tables -----------------------------------------------------------------

// A result's link (FG's resultlink: a record, or another table) is kept with its words through every edit.
type ResultLink = { class: string; recordname: string };
type Row = { from: number; to: number; results: string[]; links: (ResultLink | null)[] };
function rowsOf(data: Record<string, unknown>): Row[] {
  const columns = Math.max(1, Number(data.resultscols) || 1);
  return Object.entries((data.tablerows ?? {}) as Record<string, { fromrange?: number; torange?: number; results?: Record<string, { result?: string; resultlink?: ResultLink }> }>)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([, row]) => {
      const keys = Object.keys(row.results ?? {}).sort();
      const at = (index: number) => row.results?.[keys[index]];
      return {
        from: Number(row.fromrange) || 0,
        to: Number(row.torange) || Number(row.fromrange) || 0,
        results: Array.from({ length: columns }, (_, index) => String(at(index)?.result ?? "")),
        links: Array.from({ length: columns }, (_, index) => (at(index)?.resultlink?.recordname ? at(index)!.resultlink! : null)),
      };
    });
}
const labelsOf = (data: Record<string, unknown>) => Array.from({ length: Math.max(1, Number(data.resultscols) || 1) }, (_, index) => String(data[`labelcol${index + 1}`] ?? (index === 0 ? "Result" : "")));

// FG's table roll from its window, on the host's dice: a column, the GM's eyes only.
export function TableRollBar({ session, record, book }: { session: Session; record: TableRecord; book?: string }) {
  const gm = session.role === "dm";
  const labels = labelsOf(record.data);
  const [column, setColumn] = useState("");
  const [hide, setHide] = useState(Number(record.data.hiderollresults) === 1);
  // FG's table output: the chat alone, or a new story, parcel or encounter made of the results too.
  const [output, setOutput] = useState(String(record.data.output ?? ""));
  const [last, setLast] = useState("");
  const inCampaign = Boolean(session.records[record.id]);
  const roll = () =>
    session
      .content<{ result: string; roll: number; parcel?: string; story?: string; encounter?: string }>("table-roll", { action: "roll", ...(inCampaign ? { id: record.id } : { data: record.data, name: record.name, book }), column, hide, ...(gm && output ? { output } : {}) })
      .then((result) => setLast(`${result.roll}: ${result.result}${result.story ? " (a new story)" : result.parcel ? " (a new parcel)" : result.encounter ? " (a new encounter)" : ""}`))
      .catch((error) => setLast(error instanceof Error ? error.message : "Could not roll that."));
  return (
    <div className="table-roll-bar" data-table-roll={record.id}>
      <button type="button" className="primary" data-action="table-roll" title="Roll on this table (the result goes to chat)" onClick={() => void roll()}>
        <Icon name="tower" size={15} /> Roll
      </button>
      {labels.length > 1 ? (
        <select aria-label="Column" value={column} onChange={(event) => setColumn(event.target.value)}>
          <option value="">Every column</option>
          {labels.map((label, index) => (
            <option key={index} value={String(index + 1)}>
              {label || `Column ${index + 1}`}
            </option>
          ))}
        </select>
      ) : null}
      {gm ? (
        <select aria-label="Output" data-action="table-output" value={output} onChange={(event) => setOutput(event.target.value)} title="Where the results go besides the chat">
          <option value="">Chat</option>
          <option value="story">A new story</option>
          <option value="parcel">A new parcel</option>
          <option value="encounter">A new encounter</option>
        </select>
      ) : null}
      {gm ? (
        <label title={GM("The roll and its result for the GM alone")}>
          <input type="checkbox" data-action="table-hide" checked={hide} onChange={(event) => setHide(event.target.checked)} />{GM(" GM only")}
        </label>
      ) : null}
      {last ? <small className="hint" role="status">{last}</small> : null}
    </div>
  );
}

// FG's table window, unlocked: the die, the modifier, the columns and their labels, every row's range and results.
export function TableEditor({ session, record }: { session: Session; record: TableRecord }) {
  const rows = rowsOf(record.data);
  const labels = labelsOf(record.data);
  const edit = (change: Record<string, unknown>) => void session.content("table-roll", { action: "edit", id: record.id, ...change });
  const wire = (next: Row[]) => next.map((row) => ({ from: row.from, to: row.to, results: row.results.map((result, column) => ({ result, ...(row.links[column] ? { resultlink: row.links[column] } : {}) })) }));
  const setRows = (next: Row[]) => edit({ rows: wire(next) });
  const resize = (count: number) => rows.map((row) => ({ ...row, results: Array.from({ length: count }, (_, index) => row.results[index] ?? ""), links: Array.from({ length: count }, (_, index) => row.links[index] ?? null) }));
  // A record or a table dropped on a result: its link (FG's resultlink), rolled or carried by the chat card.
  const linkCell = (index: number, column: number, link: QuickSlot) => {
    const target = link.kind === "record" ? session.records[link.record] : null;
    if (!target) return;
    setRows(rows.map((item, at) => (at === index ? { ...item, links: item.links.map((cell, c) => (c === column ? { class: target.type, recordname: target.id } : cell)), results: item.results.map((cell, c) => (c === column && !cell ? target.name : cell)) } : item)));
  };
  return (
    <div className="table-editor" data-table-editor={record.id}>
      <div className="cc-inline">
        <label>
          Die <Field value={record.data.dice ?? ""} editable label="Die" onSave={(value) => edit({ dice: value })} />
        </label>
        <label>
          Modifier <Field value={record.data.mod ?? 0} editable number label="Modifier" onSave={(value) => edit({ mod: Number(value) || 0 })} />
        </label>
        <label>
          Columns <Field value={labels.length} editable number label="Columns" onSave={(value) => edit({ resultscols: Math.max(1, Math.min(30, Number(value) || 1)), rows: wire(resize(Math.max(1, Math.min(30, Number(value) || 1)))) })} />
        </label>
        <label title={GM("Its rolls for the GM alone")}>
          <input type="checkbox" checked={Number(record.data.hiderollresults) === 1} onChange={(event) => edit({ hiderollresults: event.target.checked ? 1 : 0 })} /> Hide rolls
        </label>
      </div>
      <table className="record-table editing">
        <thead>
          <tr>
            <th>From</th>
            <th>To</th>
            {labels.map((label, index) => (
              <th key={index}>
                <Field value={label} editable label={`Column ${index + 1} label`} onSave={(value) => edit({ labels: labels.map((item, at) => (at === index ? value : item)) })} />
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} data-table-row={index}>
              <td>
                <Field value={row.from} editable number label={`Row ${index + 1} from`} onSave={(value) => setRows(rows.map((item, at) => (at === index ? { ...item, from: Number(value) || 0 } : item)))} />
              </td>
              <td>
                <Field value={row.to} editable number label={`Row ${index + 1} to`} onSave={(value) => setRows(rows.map((item, at) => (at === index ? { ...item, to: Number(value) || 0 } : item)))} />
              </td>
              {row.results.map((result, column) => (
                <td
                  key={column}
                  data-table-cell={`${index}-${column}`}
                  title="Drop a record or a table here to link it"
                  onDragOver={(event) => {
                    if (hasLink(event)) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    const link = linkFrom(event);
                    if (!link) return;
                    event.preventDefault();
                    linkCell(index, column, link);
                  }}
                >
                  <Field value={result} editable label={`Row ${index + 1} result ${column + 1}`} onSave={(value) => setRows(rows.map((item, at) => (at === index ? { ...item, results: item.results.map((cell, c) => (c === column ? value : cell)) } : item)))} />
                  {row.links[column] ? (
                    <span className="table-cell-link" data-result-link={row.links[column]!.recordname}>
                      <Icon name="shield" size={12} /> {session.records[row.links[column]!.recordname]?.name ?? row.links[column]!.class}
                      <button type="button" className="ghost" aria-label={`Unlink row ${index + 1} result ${column + 1}`} title="Unlink" onClick={() => setRows(rows.map((item, at) => (at === index ? { ...item, links: item.links.map((cell, c) => (c === column ? null : cell)) } : item)))}>
                        ×
                      </button>
                    </span>
                  ) : null}
                </td>
              ))}
              <td>
                <button type="button" className="ghost" aria-label={`Remove row ${index + 1}`} title="Remove this row" onClick={() => setRows(rows.filter((_, at) => at !== index))}>
                  <Icon name="trash" size={13} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        data-action="table-add-row"
        onClick={() => {
          const next = (rows.at(-1)?.to ?? 0) + 1;
          setRows([...rows, { from: next, to: next, results: labels.map(() => ""), links: labels.map(() => null) }]);
        }}
      >
        <Icon name="plus" size={14} /> Row
      </button>
    </div>
  );
}

// FG's Import Table: pasted rows into a new table.
// FG's story templates: words with [Table name] (or [Table name|column]), [1d6] and [2x] rolled into a new story.
export function StoryTemplate({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("");
  const [status, setStatus] = useState("");
  return (
    <details className="table-import">
      <summary>From a template</summary>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="The story's name" aria-label="Story from a template: its name" />
      <textarea value={template} onChange={(event) => setTemplate(event.target.value)} placeholder={["The tavern is called [Tavern Names].", "", "Tonight [1d4] [Patrons] drink here."].join(String.fromCharCode(10))} aria-label="The template" rows={6} />
      <button
        type="button"
        data-action="story-generate"
        disabled={!template.trim()}
        onClick={() =>
          void session
            .content<TableRecord>("story", { action: "generate", name: name.trim(), template })
            .then((record) => {
              setStatus("");
              onMade(record);
            })
            .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not make it."))
        }
      >
        Generate
      </button>
      {status ? <p className="hint" role="status">{status}</p> : null}
    </details>
  );
}

export function TableImport({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [delimiter, setDelimiter] = useState("");
  const [header, setHeader] = useState(false);
  const [ranges, setRanges] = useState(true);
  const [status, setStatus] = useState("");
  return (
    <details className="table-import">
      <summary>Import a table (paste it)</summary>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="The table's name" aria-label="Imported table's name" />
      <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder={"1-2  Goblins\n3  An ogre\n4-6  Nothing"} aria-label="The table, pasted" rows={6} />
      <div className="cc-inline">
        <select aria-label="Data type" value={delimiter} onChange={(event) => setDelimiter(event.target.value)}>
          <option value="">Simple (two spaces between columns)</option>
          <option value=",">Delimited: comma</option>
          <option value="|">Delimited: pipe</option>
          <option value=":">Delimited: colon</option>
          <option value=";">Delimited: semicolon</option>
        </select>
        {delimiter ? (
          <>
            <label>
              <input type="checkbox" checked={header} onChange={(event) => setHeader(event.target.checked)} /> Column headers in the first row
            </label>
            <label>
              <input type="checkbox" checked={ranges} onChange={(event) => setRanges(event.target.checked)} /> Ranges in the first column
            </label>
          </>
        ) : null}
        <button
          type="button"
          data-action="table-import"
          disabled={!text.trim()}
          onClick={() =>
            void session
              .content<TableRecord>("table-roll", { action: "import", name, text, delimiter, header, ranges })
              .then((made) => {
                setText("");
                setName("");
                setStatus("");
                onMade(made);
              })
              .catch((error) => setStatus(error instanceof Error ? error.message : "Could not import that."))
          }
        >
          Import
        </button>
      </div>
      {status ? <p className="hint" role="status">{status}</p> : null}
    </details>
  );
}

// --- Drop places -----------------------------------------------------------------

export function DropZone({ accepts, onLink, children, label }: { accepts: (link: QuickSlot) => boolean; onLink: (link: QuickSlot) => void; children: ReactNode; label: string }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={over ? "record-drop dropping" : "record-drop"}
      data-record-drop={label}
      onDragOver={(event) => {
        if (!hasLink(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false);
        const link = linkFrom(event);
        if (!link || !accepts(link)) return;
        event.preventDefault();
        onLink(link);
      }}
    >
      {children}
    </div>
  );
}
const linkRecord = (link: QuickSlot) => (link.kind === "record" || link.kind === "sheet" || link.kind === "note" ? link.record : "");

// --- The story -----------------------------------------------------------------------

type BlockKind = "text" | "columns" | "header" | "image" | "imageleft" | "imageright" | "page" | "separator";
type Block = { kind: BlockKind; text?: string; text2?: string; link?: QuickSlot | null; frame?: string; color?: string; style?: string };
const blocksOf = (record: TableRecord): Block[] => (Array.isArray(record.data.blocks) ? (record.data.blocks as Block[]) : typeof record.data.text === "string" ? [{ kind: "text", text: record.data.text }] : []);

// The frames a page can have (the host keeps only these, and books' own names); boxed and sea are read aloud.
const STORY_FRAMES: { id: string; label: string }[] = [
  { id: "", label: "No frame" },
  { id: "parchment", label: "Parchment" },
  { id: "boxed", label: "Read aloud" },
  { id: "sea", label: "Read aloud (sea)" },
  { id: "sidebar", label: "Sidebar" },
  { id: "note", label: "Note" },
  { id: "warning", label: "Warning" },
  { id: "stone", label: "Stone" },
  { id: "picture", label: "Gilded" },
];
const STORY_COLOURS = ["", "#2a1f14", "#14202a", "#1d2a17", "#2a1420", "#2b2716", "#1c1c22"];
const SEPARATOR_STYLES = [
  { id: "scroll", label: "Scrollwork" },
  { id: "knot", label: "Knot" },
  { id: "rule", label: "Double rule" },
  { id: "stars", label: "Stars" },
];
const readAloudFrame = (frame?: string) => Boolean(frame) && (frame === "boxed" || frame === "sea" || READ_FRAMES.has(frame ?? ""));
const plainOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";

// A small drawing of each kind of page, for the buttons that add one.
function BlockGlyph({ kind }: { kind: BlockKind }) {
  const line = (y: number, x1 = 3, x2 = 21) => <path key={`${y}-${x1}`} d={`M${x1} ${y}H${x2}`} />;
  const picture = (x: number, w: number) => <rect key={`pic-${x}`} x={x} y={5} width={w} height={10} rx={1} />;
  const parts: Record<BlockKind, ReactNode> = {
    text: [line(6), line(10), line(14), line(18, 3, 15)],
    columns: [line(6, 3, 11), line(10, 3, 11), line(14, 3, 11), line(6, 13, 21), line(10, 13, 21), line(14, 13, 21)],
    header: [<rect key="h" x={3} y={7} width={18} height={6} rx={1} fill="currentColor" />, line(17, 3, 15)],
    image: [picture(3, 18), line(19, 7, 17)],
    imageleft: [picture(3, 8), line(6, 13, 21), line(10, 13, 21), line(14, 13, 21)],
    imageright: [picture(13, 8), line(6, 3, 11), line(10, 3, 11), line(14, 3, 11)],
    page: [<path key="p" d="M6 3h9l4 4v14H6Z" />, line(11, 9, 16), line(15, 9, 16)],
    separator: [line(12, 2, 9), line(12, 15, 22), <path key="d" d="M12 9l3 3-3 3-3-3Z" fill="currentColor" />],
  };
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
      {parts[kind]}
    </svg>
  );
}
const ADD_KINDS: { kind: BlockKind; title: string }[] = [
  { kind: "text", title: "A page of text" },
  { kind: "columns", title: "Two columns of text" },
  { kind: "header", title: "A heading" },
  { kind: "image", title: "A picture (drop one on it)" },
  { kind: "imageleft", title: "A picture on the left, text beside it" },
  { kind: "imageright", title: "Text with a picture on the right" },
  { kind: "separator", title: "A separator line" },
];
const newBlock = (kind: BlockKind): Block =>
  kind === "separator"
    ? { kind, style: "scroll" }
    : kind === "header"
      ? { kind, text: "Heading" }
      : kind === "columns"
        ? { kind, text: "", text2: "" }
        : kind === "image" || kind === "page"
          ? { kind, link: null }
          : kind === "text"
            ? { kind, text: "" }
            : { kind, text: "", link: null };

// A story record (with pages, as a book's): text, two columns, headings, pictures alone or beside text,
// book pages and separators, each in a frame and colour of the GM's choosing. Locked, it reads as a book.
export function StoryView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const openLink = useOpenLink(session);
  const fromRecord = blocksOf(record);
  // What this window last sent, until the record comes back with it: the next edit builds on it, so two quick edits
  // (a colour, then a separator) never send the first one's page back without it.
  const sent = useRef<{ blocks: Block[]; at: number } | null>(null);
  if (sent.current && (JSON.stringify(fromRecord) === JSON.stringify(sent.current.blocks) || Date.now() - sent.current.at > 10000)) sent.current = null;
  const blocks = sent.current?.blocks ?? fromRecord;
  // The newest at the moment of a click (a handler from the render before the last send reads it, not its own copy).
  const latest = () => sent.current?.blocks ?? blocksOf(recordRef.current);
  const recordRef = useRef(record);
  recordRef.current = record;
  const [, redraw] = useState(0);
  const [styling, setStyling] = useState<number | null>(null);
  const setBlocks = (next: Block[]) => {
    sent.current = { blocks: next, at: Date.now() };
    redraw((n) => n + 1);
    void session.content("story", { action: "set", id: record.id, blocks: next });
  };
  const change = (index: number, patch: Partial<Block>) => setBlocks(latest().map((item, at) => (at === index ? { ...item, ...patch } : item)));
  const move = (index: number, by: number) => {
    const next = [...latest()];
    const [block] = next.splice(index, 1);
    next.splice(Math.max(0, Math.min(next.length, index + by)), 0, block);
    setBlocks(next);
  };
  const words = (block: Block, index: number, key: "text" | "text2", label: string) => (
    <RichText value={block[key] ?? ""} editable={editable} label={`Page ${index + 1} ${label}`} onSave={(text) => change(index, { [key]: text })} onOpen={openLink} read={<FormattedText text={block[key] ?? ""} onOpen={openLink} />} />
  );
  const picture = (block: Block, index: number) =>
    block.link ? (
      <figure {...slotDrag(block.link)}>
        {block.link.kind === "picture" ? <img src={session.bookUrl("picture", block.link.book, block.link.file)} alt={block.link.label} loading="lazy" onClick={() => openLink(block.link!)} /> : null}
        <figcaption>
          <button type="button" className="note-chip-open" onClick={() => openLink(block.link!)} title={`Open ${block.link.label}`}>
            <Icon name={LINK_ICON[block.link.kind] ?? "book"} size={13} /> {block.link.label}
          </button>
        </figcaption>
      </figure>
    ) : editable ? (
      <DropZone label={`page ${index + 1} picture`} accepts={(link) => link.kind === "picture" || (block.kind === "page" && link.kind === "book")} onLink={(link) => change(index, { link })}>
        <span className="hint">Drop a picture here{block.kind === "page" ? " (or a book page)" : ""}</span>
      </DropZone>
    ) : null;
  return (
    <div className="story-view" data-story-view={record.id}>
      {editable ? (
        <div className="cc-inline">
          <label>
            Chapter <Field value={record.data.chapter ?? ""} editable label="Chapter" onSave={(value) => void session.content("story", { action: "set", id: record.id, chapter: value })} />
          </label>
          <label>
            Order <Field value={record.data.order ?? 0} editable number label="Order" onSave={(value) => void session.content("story", { action: "set", id: record.id, order: Number(value) || 0 })} />
          </label>
        </div>
      ) : record.data.chapter ? (
        <p className="hint">{String(record.data.chapter)}</p>
      ) : null}
      {blocks.map((block, index) => (
        <section
          key={index}
          className={`story-block ${block.kind}${block.frame ? ` framed ${block.frame}` : ""}${editable ? " editing" : ""}`}
          data-story-block={index}
          data-story-kind={block.kind}
          style={block.color ? { backgroundColor: block.color } : undefined}
        >
          {readAloudFrame(block.frame) && block.kind !== "separator" ? (
            <ReadAloudButton text={() => [block.kind === "header" ? (block.text ?? "") : plainOf(block.text ?? ""), plainOf(block.text2 ?? "")].filter(Boolean).join("\n\n")} title={record.name} />
          ) : null}
          {block.kind === "separator" ? (
            <div className={`story-separator ${block.style ?? "scroll"}`} role="separator" />
          ) : block.kind === "header" ? (
            editable ? (
              <h3 className="story-header">
                <Field value={block.text ?? ""} editable wide label={`Page ${index + 1} heading`} onSave={(text) => change(index, { text: String(text) })} />
              </h3>
            ) : (
              <h3 className="story-header">{block.text}</h3>
            )
          ) : block.kind === "text" ? (
            words(block, index, "text", "text")
          ) : block.kind === "columns" ? (
            <div className="story-columns">
              {words(block, index, "text", "left column")}
              {words(block, index, "text2", "right column")}
            </div>
          ) : block.kind === "imageleft" || block.kind === "imageright" ? (
            <div className="story-beside">
              {picture(block, index)}
              {words(block, index, "text", "text")}
            </div>
          ) : (
            picture(block, index)
          )}
          {editable ? (
            <div className="story-block-tools">
              {block.kind === "separator" ? (
                <select aria-label={`Page ${index + 1} separator`} data-action="story-separator" value={block.style ?? "scroll"} onChange={(event) => change(index, { style: event.target.value })}>
                  {SEPARATOR_STYLES.map((style) => (
                    <option key={style.id} value={style.id}>
                      {style.label}
                    </option>
                  ))}
                </select>
              ) : (
                <button type="button" className={styling === index ? "ghost on" : "ghost"} data-action="story-style" aria-label={`Page ${index + 1} frame and colour`} title="Frame and colour" aria-expanded={styling === index} onClick={() => setStyling(styling === index ? null : index)}>
                  <Icon name="template" size={13} />
                </button>
              )}
              <button type="button" className="ghost" aria-label={`Move page ${index + 1} up`} title="Up" disabled={index === 0} onClick={() => move(index, -1)}>
                ↑
              </button>
              <button type="button" className="ghost" aria-label={`Move page ${index + 1} down`} title="Down" disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>
                ↓
              </button>
              <button type="button" className="ghost" aria-label={`Remove page ${index + 1}`} title="Remove this page" onClick={() => setBlocks(latest().filter((_, at) => at !== index))}>
                <Icon name="trash" size={13} />
              </button>
            </div>
          ) : null}
          {editable && styling === index && block.kind !== "separator" ? (
            <div className="story-style" data-story-style={index}>
              <div className="story-frames" role="radiogroup" aria-label="Frame">
                {STORY_FRAMES.map((frame) => (
                  <button
                    key={frame.id || "none"}
                    type="button"
                    role="radio"
                    aria-checked={(block.frame ?? "") === frame.id}
                    className={`story-frame-pick${frame.id ? ` framed ${frame.id}` : ""}${(block.frame ?? "") === frame.id ? " on" : ""}`}
                    data-frame={frame.id || "none"}
                    onClick={() => change(index, { frame: frame.id || undefined })}
                  >
                    {frame.label}
                  </button>
                ))}
              </div>
              <div className="story-colours" role="radiogroup" aria-label="Colour">
                {STORY_COLOURS.map((colour) => (
                  <button
                    key={colour || "none"}
                    type="button"
                    role="radio"
                    aria-checked={(block.color ?? "") === colour}
                    aria-label={colour ? `Colour ${colour}` : "No colour"}
                    className={`swatch${(block.color ?? "") === colour ? " on" : ""}`}
                    data-colour={colour || "none"}
                    style={colour ? { background: colour } : undefined}
                    onClick={() => change(index, { color: colour || undefined })}
                  >
                    {colour ? "" : "∅"}
                  </button>
                ))}
                <label className="you-other" title="Any colour">
                  <input type="color" aria-label="Pick a colour" value={block.color ?? "#2a1f14"} onChange={(event) => change(index, { color: event.target.value })} />
                </label>
              </div>
            </div>
          ) : null}
        </section>
      ))}
      {editable ? (
        <DropZone
          label="story"
          accepts={() => true}
          onLink={(link) =>
            setBlocks([...latest(), link.kind === "picture" ? { kind: "image", link } : link.kind === "book" ? { kind: "page", link } : { kind: "text", text: `<p><link class="kraken" recordname="kraken:${encodeURIComponent(JSON.stringify(link))}">${link.label.replace(/[<>&]/g, "")}</link></p>` }])
          }
        >
          <div className="story-add" role="group" aria-label="Add a page">
            {ADD_KINDS.map((item) => (
              <button key={item.kind} type="button" className="story-add-kind" data-action={item.kind === "text" ? "story-add-text" : `story-add-${item.kind}`} title={item.title} aria-label={item.title} onClick={() => setBlocks([...latest(), newBlock(item.kind)])}>
                <BlockGlyph kind={item.kind} />
              </button>
            ))}
          </div>
          <span className="hint">or drop a picture, a book page or any link here for a page of its own</span>
        </DropZone>
      ) : null}
    </div>
  );
}

// --- Encounters -----------------------------------------------------------------------

type NpcRow = { name?: string; count?: string | number; faction?: string; unidentified?: string; isidentified?: number | string; token?: string; link?: { recordname?: string } };
const FACTIONS = ["foe", "neutral", "friend"] as const;
const FACTION_WORDS: Record<string, string> = { foe: "Foe", neutral: "Neutral", friend: "Friend" };
export function EncounterView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const windows = useWindows();
  const openLink = useOpenLink(session);
  const [status, setStatus] = useState("");
  const [xp, setXp] = useState<number | null>(null);
  // Each creature's challenge rating and its record to open (the host reads them from the creature, a book's too).
  const [crs, setCrs] = useState<Record<string, string>>({});
  const [npcs, setNpcs] = useState<Record<string, string>>({});
  const rows = Object.entries((record.data.npclist ?? {}) as Record<string, NpcRow>).sort(([a], [b]) => a.localeCompare(b));
  // A book's encounter (opened from its list or a page): read, run and ended as the book has it; its lock makes the
  // campaign's copy to change.
  const fgPath = typeof record.data.fgPath === "string" ? record.data.fgPath : "";
  const fromBook = !session.records[record.id] && Boolean(fgPath);
  const act = (action: string, more: Record<string, unknown> = {}) =>
    session
      .content<Record<string, unknown>>("encounter", { action, ...(fromBook ? { path: fgPath } : { id: record.id }), ...more })
      .then((result) => {
        if (action === "xp") {
          setXp(Number(result.xp) || 0);
          setCrs((result.crs as Record<string, string>) ?? {});
          setNpcs((result.npcs as Record<string, string>) ?? {});
        }
        if (action === "run") setStatus(`On the tracker: ${(result.added as string[]).join(", ")}.`);
        if (action === "place") setStatus(`${result.placed} spots kept for ${result.scene}.`);
        if (action === "end") setStatus(`${result.xp} XP to award on the party sheet.`);
        if (action === "generate") {
          setStatus(`Generated: ${(result.rolled as string[]).join(", ") || "no one came"}.`);
          windows.open("record", String(result.name), String(result.id));
        }
      })
      .catch((error) => setStatus(error instanceof Error ? error.message : "Could not do that."));
  // FG's placement: a click on the map for each creature in turn (src/table/EncounterPlacer.tsx draws it).
  const [quickOpen, setQuickOpen] = useState(false);
  const pickSpots = () => {
    const steps = rows.flatMap(([key, row]) => Array.from({ length: spotsWanted(row.count) }, () => ({ row: key, name: String(row.name ?? "Creature") })));
    encounterPlacing.start({
      encounter: record.name,
      steps,
      place: (step, x, y, first) => session.content("encounter", { action: "spots", id: record.id, spots: { [step.row]: [{ x, y }] }, add: !first }),
    });
    setStatus("Click a square on the map for each creature in turn.");
    mapWindow.front?.();
  };
  const linked = rows.map(([, row]) => String(row.link?.recordname ?? "")).join("|");
  useEffect(() => void act("xp"), [linked, rows.map(([, row]) => row.count).join("|")]);
  // A row's token: its book's picture ("tokens/displacerbeast.png@DD MM Monster Manual"), else its creature's.
  const tokenUrl = (row: NpcRow, key: string) => {
    const token = String(row.token ?? "");
    const file = token.split("@")[0];
    const book = token.split("@").slice(1).join("@").trim() || fgPath.split("@").slice(1).join("@");
    if (file && book) return session.bookUrl("picture", book, file);
    return npcs[key] && !npcs[key].includes("|") ? session.recordArtUrl(npcs[key], "token") : "";
  };
  const linkOf = (row: NpcRow, key: string) => ({ kind: "record" as const, record: npcs[key] || String(row.link?.recordname ?? ""), label: String(row.name ?? "") });
  // FG 5E's encounter CR and XP: the record's own, else what its creatures make.
  const cr = String(record.data.cr ?? "");
  const exp = record.data.exp !== undefined && record.data.exp !== "" ? Number(record.data.exp) : xp;
  const identified = (row: NpcRow) => !row.unidentified && Number(row.isidentified ?? 1) !== 0;
  const faction = (row: NpcRow) => (FACTIONS as readonly string[]).includes(String(row.faction)) ? String(row.faction) : "foe";
  return (
    <div className="encounter-view" data-encounter={record.id}>
      <div className="encounter-totals">
        <span data-encounter-total-cr={cr}>
          <b>CR</b> {cr || "–"}
        </span>
        <span data-encounter-total-xp={exp ?? ""} title={xp !== null && exp !== xp ? `Its creatures make ${xp} XP` : undefined}>
          <b>XP</b> {exp ?? "…"}
        </span>
      </div>
      <table className="record-table encounter-npcs">
        <thead>
          <tr>
            <th aria-label="Token" />
            <th>#</th>
            <th>Name</th>
            {Object.values(crs).some(Boolean) ? <th title="Challenge rating">CR</th> : null}
            <th>Faction</th>
            <th title="Ticked, the players know what it is; else they see the name you give it until they find out">Identified</th>
            {editable ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, row]) => (
            <tr key={key} data-encounter-row={key}>
              <td className="encounter-token">{tokenUrl(row, key) ? <img src={tokenUrl(row, key)} alt="" loading="lazy" {...slotDrag(linkOf(row, key))} /> : <Icon name="character" size={18} />}</td>
              <td>
                {/* The count: a number, or dice (1d4+1, $PC) rolled when it goes on the tracker. */}
                <input
                  type="text"
                  className="encounter-count"
                  aria-label={`How many ${row.name}`}
                  data-encounter-count={key}
                  readOnly={!editable}
                  defaultValue={String(row.count ?? 1)}
                  key={`${key}-${row.count}`}
                  onBlur={(event) => editable && event.target.value.trim() !== String(row.count ?? 1) && void act("set-npc", { row: key, count: event.target.value.trim() || "1" })}
                  onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()}
                />
              </td>
              <td>
                <button type="button" className="record-link" data-encounter-npc={key} title={`Open ${row.name}`} disabled={!npcs[key]} onClick={() => openLink(linkOf(row, key))} {...slotDrag(linkOf(row, key))}>
                  {row.name}
                </button>
              </td>
              {Object.values(crs).some(Boolean) ? <td data-encounter-cr={crs[key] ?? ""}>{crs[key] ?? ""}</td> : null}
              <td>
                <button
                  type="button"
                  className={`encounter-faction faction-${faction(row)}`}
                  data-encounter-faction={key}
                  disabled={!editable}
                  title={`${FACTION_WORDS[faction(row)]}${editable ? ": click for the next" : ""}`}
                  aria-label={`${row.name} faction: ${FACTION_WORDS[faction(row)]}`}
                  onClick={() => void act("set-npc", { row: key, faction: FACTIONS[(FACTIONS.indexOf(faction(row) as (typeof FACTIONS)[number]) + 1) % FACTIONS.length] })}
                >
                  <span className="faction-dot" /> {FACTION_WORDS[faction(row)]}
                </button>
              </td>
              <td className="encounter-identity">
                <input
                  type="checkbox"
                  aria-label={`${row.name} identified`}
                  data-encounter-identified={key}
                  checked={identified(row)}
                  disabled={!editable}
                  onChange={(event) => void act("set-npc", { row: key, unidentified: event.target.checked ? "" : `Unknown ${String(row.name ?? "creature").toLowerCase()}`.slice(0, 48) })}
                />
                {identified(row) ? null : editable ? (
                  <Field value={row.unidentified ?? ""} editable label={`${row.name} players see`} onSave={(value) => void act("set-npc", { row: key, unidentified: value })} />
                ) : (
                  <span className="hint">{row.unidentified || "Unidentified"}</span>
                )}
              </td>
              {editable ? (
                <td>
                  <button type="button" className="ghost" aria-label={`Remove ${row.name}`} title="Remove" onClick={() => void act("remove-npc", { row: key })}>
                    <Icon name="trash" size={13} />
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {editable ? (
        <DropZone label="encounter" accepts={(link) => link.kind === "record" && session.records[link.record]?.type === "npc"} onLink={(link) => void act("add-npc", { npc: linkRecord(link) })}>
          <span className="hint">Drop NPCs here (from the NPCs list). A count may be dice (1d4+1), rolled when they go on the tracker.</span>
        </DropZone>
      ) : null}
      <div className="cc-inline">
        <button type="button" data-action="encounter-run" title="Its creatures onto the combat tracker (counts rolled), hidden at their spots on this map" onClick={() => void act("run")}>
          <Icon name="combat" size={14} /> Add to tracker
        </button>
        <button type="button" data-action="encounter-place" title="Keep where its creatures' tokens stand on this map now: the next Add to tracker puts them there (none on the map: its hidden tokens go on the spots it keeps here)" onClick={() => void act("place")}>
          <Icon name="map" size={14} /> Place on this map
        </button>
        {!fromBook && editable ? (
          <>
            <button type="button" className="ghost" data-action="encounter-pick-spots" aria-label="Pick spots" title="Pick spots on this map: click a square for each creature in turn (its hidden token goes there); the encounter keeps them for this map. Escape or right-click stops" disabled={rows.length === 0} onClick={pickSpots}>
              <Icon name="target" size={14} />
            </button>
            <button type="button" className="ghost" data-action="encounter-quick-map" aria-label="Quick map" aria-pressed={quickOpen} title="Quick map: a picture made a map and opened on the table, the party and the enemies placed in the zones you pick" onClick={() => setQuickOpen(!quickOpen)}>
              <Icon name="image" size={14} />
            </button>
          </>
        ) : null}
        <button type="button" data-action="encounter-end" title="Its XP onto the party sheet, to award there" onClick={() => void act("end")}>
          <Icon name="flag" size={14} /> End encounter
        </button>
        <button type="button" data-action="encounter-generate" title="A new encounter of this one, every count rolled now (1d4+1, $PC the party's size), a creature that comes to 0 left out" onClick={() => void act("generate")}>
          <Icon name="sparkle" size={14} /> Generate
        </button>
      </div>
      {quickOpen && !fromBook && editable ? (
        <QuickMapPanel
          session={session}
          encounter={record.id}
          onDone={(done) => {
            setQuickOpen(false);
            setStatus(done);
          }}
        />
      ) : null}
      {status ? <p className="hint" role="status">{status}</p> : null}
    </div>
  );
}

// --- Treasure parcels ------------------------------------------------------------------

export function ParcelView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const [status, setStatus] = useState("");
  const currency = session.options.currencies?.length ? session.options.currencies : (manifestOf(session.ruleset).party?.currency ?? ["GP"]);
  const [coin, setCoin] = useState(currency[0] ?? "GP");
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  const items = Object.entries((record.data.itemlist ?? {}) as Record<string, { name?: string; count?: number; isidentified?: number; nonid_name?: string }>).sort(([a], [b]) => a.localeCompare(b));
  const coins = Object.entries((record.data.coinlist ?? {}) as Record<string, { description?: string; amount?: number }>);
  const characters = useMemo(() => Object.values(session.records).filter((item) => item.type === "character"), [session.records]);
  // A book's parcel (an adventure's treasure, opened from its story or a page): shown as the book has it, and
  // handed to the party sheet's parcel as the Library's Parcels list does; it is not the campaign's to change.
  const fgPath = typeof record.data.fgPath === "string" ? record.data.fgPath : "";
  const fromBook = !session.records[record.id] && Boolean(fgPath);
  const act = (action: string, more: Record<string, unknown> = {}, done = "") =>
    (fromBook && action === "party" ? Promise.resolve(session.libraryAction("parcel", { module: fgPath.split("@").slice(1).join("@"), path: fgPath })) : session.content("parcel", { action, id: record.id, ...more }))
      .then(() => setStatus(done))
      .catch((error) => setStatus(error instanceof Error ? error.message : "Could not do that."));
  return (
    <div className="parcel-view" data-parcel={record.id}>
      <h4>Items</h4>
      <ul className="parcel-items">
        {items.length === 0 ? <li className="hint">No items.</li> : null}
        {items.map(([key, item]) => (
          <li key={key} data-parcel-item={key}>
            {editable ? (
              // FG's count: how many of it the parcel holds.
              <input type="number" className="parcel-count" min={1} max={9999} aria-label={`How many ${item.name}`} data-parcel-count={key} defaultValue={item.count || 1} key={`${key}-${item.count}`} onBlur={(event) => Number(event.target.value) !== (item.count || 1) && void act("count", { key, count: Number(event.target.value) })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()} />
            ) : item.count && item.count > 1 ? (
              `${item.count} × `
            ) : (
              ""
            )}
            {item.name}
            {item.isidentified === 0 ? <small className="hint"> (unidentified: {item.nonid_name || "Unidentified item"})</small> : null}
            {editable ? (
              <>
                <label className="hint" title="Identified">
                  <input type="checkbox" checked={item.isidentified !== 0} onChange={(event) => void session.content("identify", { id: record.id, item: key, on: event.target.checked })} /> Identified
                </label>
                <button type="button" className="ghost" aria-label={`Remove ${item.name}`} onClick={() => void act("remove", { key })}>
                  <Icon name="trash" size={13} />
                </button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <h4>Coins</h4>
      <ul className="parcel-coins">
        {coins.length === 0 ? <li className="hint">No coins.</li> : null}
        {coins.map(([key, row]) => (
          <li key={key}>
            {row.amount} {row.description}
            {editable ? (
              <button type="button" className="ghost" aria-label={`Remove ${row.description}`} onClick={() => void act("remove", { key, coin: true })}>
                <Icon name="trash" size={13} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {editable ? (
        <>
          <DropZone label="parcel" accepts={(link) => link.kind === "record" && session.records[link.record]?.type === "item"} onLink={(link) => void act("add", { item: linkRecord(link) })}>
            <span className="hint">Drop items here (from the Items list)</span>
          </DropZone>
          <form
            className="cc-inline"
            onSubmit={(event) => {
              event.preventDefault();
              if (Number(amount) > 0) void act("add", { coin, amount: Number(amount) }).then(() => setAmount(""));
            }}
          >
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="numeric" placeholder="Amount" aria-label="Coin amount" />
            <select aria-label="Coin" value={coin} onChange={(event) => setCoin(event.target.value)}>
              {currency.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <button type="submit" data-action="parcel-add-coin" disabled={!(Number(amount) > 0)}>
              <Icon name="coins" size={14} /> Add
            </button>
          </form>
        </>
      ) : null}
      <div className="cc-inline">
        <button type="button" data-action="parcel-party" title="Into the party sheet's parcel, to hand out" onClick={() => void act("party", {}, "On the party sheet's parcel.")}>
          <Icon name="party" size={14} /> To the party sheet
        </button>
        {fromBook ? null : (
          <>
        <select aria-label="Give to" value={to} onChange={(event) => setTo(event.target.value)}>
          <option value="">Give to a character…</option>
          {characters.map((character) => (
            <option key={character.id} value={character.id}>
              {character.name}
            </option>
          ))}
        </select>
        <button type="button" data-action="parcel-character" disabled={!to} title="Its items into that character's gear, its coins into the purse" onClick={() => void act("character", { character: to }, "Given.")}>
          Give
        </button>
          </>
        )}
      </div>
      {status ? <p className="hint" role="status">{status}</p> : null}
    </div>
  );
}

// --- Quests -----------------------------------------------------------------------------

export function QuestView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const openLink = useOpenLink(session);
  const [status, setStatus] = useState("");
  const text = typeof record.data.text === "string" ? record.data.text : "";
  const set = (change: Record<string, unknown>) => void session.content("quest", { action: "set", id: record.id, ...change });
  return (
    <div className="quest-view" data-quest={record.id}>
      <div className="cc-inline">
        <label>
          XP {editable ? <Field value={record.data.xp ?? 0} editable number label="Quest XP" onSave={(value) => set({ xp: Number(value) || 0 })} /> : String(record.data.xp ?? 0)}
        </label>
        <label>
          Status{" "}
          {editable ? (
            <select aria-label="Quest status" value={String(record.data.status ?? "open")} onChange={(event) => set({ status: event.target.value })}>
              <option value="open">Open</option>
              <option value="done">Done</option>
            </select>
          ) : (
            String(record.data.status ?? "open")
          )}
        </label>
      </div>
      <RichText value={text} editable={editable} label="Quest text" onSave={(value) => set({ text: value })} onOpen={openLink} read={<FormattedText text={text} onOpen={openLink} />} />
      {session.role === "dm" ? (
        <button type="button" data-action="quest-party" title="Onto the party sheet's XP tab, to award there" onClick={() => void session.content("quest", { action: "party", id: record.id }).then(() => setStatus("On the party sheet."))}>
          <Icon name="party" size={14} /> To the party sheet
        </button>
      ) : null}
      {status ? <p className="hint" role="status">{status}</p> : null}
    </div>
  );
}

// --- Shops ---------------------------------------------------------------------------------------------------
// A shop (electron/shop.cjs): the GM stocks it with the campaign's items (dropped from a list), its prices changed
// by a percent and what it pays for an item sold to it; shared with players as any record. The prices and stock come
// from the host (an unidentified item's price too), in the game's coins; a player buys for their own character, the
// GM for anyone and sells a character's item back to it.
type ShopRow = { key: string; name: string; price: number | null; priceText: string; stock: number | null };
type ShopOpen = { name: string; markup: number; sellPercent: number; money: string; items: ShopRow[]; purseText?: string };
export function ShopView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const gm = session.role === "dm";
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const characters = useMemo(() => Object.values(session.records).filter((item) => item.type === "character" && (gm || String(item.owner ?? "").toLowerCase() === me.toLowerCase())), [session.records, gm, me]);
  const [character, setCharacter] = useState("");
  const buyer = characters.some((item) => item.id === character) ? character : (characters[0]?.id ?? "");
  const [view, setView] = useState<ShopOpen | null>(null);
  const [status, setStatus] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selling, setSelling] = useState("");
  const pickId = useId();
  // session.content is stable (the session object itself is new each render).
  const content = session.content;
  const buyerData = buyer ? session.records[buyer]?.data : null;
  useEffect(() => {
    let current = true;
    content<ShopOpen>("shop", { action: "open", id: record.id, ...(buyer ? { character: buyer } : {}) })
      .then((open) => current && setView(open))
      .catch((error: unknown) => current && setStatus(error instanceof Error ? error.message : "Could not open the shop."));
    return () => {
      current = false;
    };
    // The shop's data and the buyer's purse change: opened again.
  }, [content, record.id, record.data, buyer, buyerData]);
  const act = (body: Record<string, unknown>, done = "") =>
    session
      .content<ShopOpen>("shop", { id: record.id, ...body })
      .then((open) => {
        if (open?.items) setView(open);
        setStatus(done);
      })
      .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not do that."));
  const gear = Object.entries(((buyer ? session.records[buyer]?.data.inventorylist : null) ?? {}) as Record<string, { name?: string; count?: number; cost?: string }>);
  const sellRow = gear.find(([key]) => key === selling);
  return (
    <div className="shop-view parcel-view" data-shop={record.id}>
      {editable ? (
        <div className="cc-inline">
          <label>
            Prices %{" "}
            <Field value={Number(record.data.markup ?? 0)} editable number label="Price change, percent (+20 dearer, -10 cheaper)" onSave={(value) => void act({ action: "set", markup: Number(value) || 0 })} />
          </label>
          <label>
            Buys at %{" "}
            <Field value={Number(record.data.sellPercent ?? 50)} editable number label="What the shop pays for an item sold to it, percent of its cost" onSave={(value) => void act({ action: "set", sellPercent: Number(value) || 0 })} />
          </label>
        </div>
      ) : null}
      {characters.length ? (
        <div className="cc-inline">
          <label htmlFor={pickId}>For</label>
          <select id={pickId} value={buyer} onChange={(event) => setCharacter(event.target.value)} data-shop-character>
            {characters.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          {view?.purseText ? (
            <span className="hint" data-shop-purse title="Their purse">
              <Icon name="coins" size={13} /> {view.purseText}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="hint">{gm ? "No characters to buy for." : "You have no character to buy for."}</p>
      )}
      <h4>For sale</h4>
      <ul className="parcel-items shop-items">
        {view && view.items.length === 0 ? <li className="hint">Nothing for sale.</li> : null}
        {(view?.items ?? []).map((item) => {
          const count = counts[item.key] ?? 1;
          const out = item.stock !== null && item.stock < 1;
          return (
            <li key={item.key} data-shop-item={item.key}>
              <span className="shop-name">{item.name}</span> <b className="shop-price">{item.priceText}</b>{" "}
              <small className="hint" title="In stock">
                {item.stock === null ? "" : `(${item.stock} left)`}
              </small>
              {editable ? (
                <>
                  <input type="number" className="parcel-count" min={0} max={9999} aria-label={`How many ${item.name} in stock (empty: as many as wanted)`} title="In stock (empty: as many as wanted)" defaultValue={item.stock ?? ""} key={`${item.key}-${item.stock}`} onBlur={(event) => event.target.value !== String(item.stock ?? "") && void act({ action: "item", key: item.key, stock: event.target.value === "" ? null : Number(event.target.value) })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()} />
                  <button type="button" className="ghost" aria-label={`Remove ${item.name}`} title="Remove" onClick={() => void act({ action: "remove", key: item.key })}>
                    <Icon name="trash" size={13} />
                  </button>
                </>
              ) : null}
              {buyer ? (
                <>
                  <input type="number" className="parcel-count" min={1} max={99} aria-label={`How many ${item.name} to buy`} value={count} onChange={(event) => setCounts({ ...counts, [item.key]: Math.max(1, Math.min(99, Math.round(Number(event.target.value) || 1))) })} />
                  <button type="button" data-action="shop-buy" aria-label={`Buy ${item.name}`} title={out ? "None left" : item.price === null ? "No price" : `Buy for ${characters.find((c) => c.id === buyer)?.name ?? ""}`} disabled={out || item.price === null} onClick={() => void act({ action: "buy", key: item.key, character: buyer, count }, `Bought ${item.name}.`)}>
                    <Icon name="coins" size={14} />
                  </button>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {editable ? (
        <DropZone label="shop" accepts={(link) => link.kind === "record" && session.records[link.record]?.type === "item"} onLink={(link) => void act({ action: "add", item: linkRecord(link) })}>
          <span className="hint">Drop items here (from the Items list) to sell them</span>
        </DropZone>
      ) : null}
      {gm && buyer && gear.length ? (
        // The GM sells a character's item to the shop, at the shop's percent of its cost.
        <form
          className="cc-inline"
          onSubmit={(event) => {
            event.preventDefault();
            if (sellRow) void act({ action: "sell", character: buyer, key: selling }, `Sold ${sellRow[1].name}.`).then(() => setSelling(""));
          }}
        >
          <select aria-label="Sell an item of theirs to the shop" value={selling} onChange={(event) => setSelling(event.target.value)} data-shop-sell-item>
            <option value="">Sell to the shop…</option>
            {gear.map(([key, item]) => (
              <option key={key} value={key}>
                {item.name}
                {item.count && item.count > 1 ? ` (${item.count})` : ""}
                {item.cost ? ` · ${item.cost}` : ""}
              </option>
            ))}
          </select>
          <button type="submit" data-action="shop-sell" disabled={!sellRow} aria-label="Sell" title={`Sell one at ${view?.sellPercent ?? 50}% of its cost`}>
            <Icon name="export" size={14} />
          </button>
        </form>
      ) : null}
      {status ? (
        <p className="hint" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

// The core's kinds, each its own window.
export const CORE_VIEWS: Record<string, (props: { session: Session; record: TableRecord; editable: boolean }) => ReactNode> = { story: StoryView, battle: EncounterView, treasureparcel: ParcelView, treasureparcels: ParcelView, quest: QuestView, shop: ShopView };

// A row's right-click menu (FG's: Duplicate, Delete; a book's record, Copy to campaign).
export function useRecordMenu(session: Session) {
  const actions = useRecordActions(session);
  const menu = useContextMenu();
  return { element: menu.element, show: (event: React.MouseEvent, record: TableRecord) => menu.show(event, actions.items(record)), actions };
}
