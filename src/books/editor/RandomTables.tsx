import { useEffect, useState } from "react";
import type { QuickSlot, Session, TableRecord } from "../../session/useSession";
import { Field } from "../../core/fields/Field";
import { Icon } from "../../ui/icons";
import { hasLink, linkFrom } from "../../ui/linkDrag";
import { useOpenLink } from "../../ui/useOpenLink";
import { useWindows } from "../../ui/Windows";
import { useBookWindows } from "../reader/useBookWindows";
import { listIcon } from "../records/catalog";
import { GM } from "../../ui/gmTitle";

// --- Random tables -----------------------------------------------------------------

// A result's link (a record, encounter, parcel, story, or nested table) is kept with its words through every edit.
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

function inferLinkClass(recordRef: string, session: Session): string {
  const rec = session.records[recordRef];
  if (rec) return rec.type;
  const path = recordRef.includes("|") ? recordRef.slice(recordRef.indexOf("|") + 1) : recordRef;
  if (/^(?:battle|battlerandom)\./i.test(path)) return "battle";
  if (/^(?:npc|reference\.npcdata)\./i.test(path)) return "npc";
  if (/^(?:item|reference\.equipmentdata|reference\.magicitemdata)\./i.test(path)) return "item";
  if (/^treasureparcels?\./i.test(path)) return "treasureparcel";
  if (/^tables?\./i.test(path)) return "table";
  if (/^encounter\./i.test(path)) return "story";
  return "record";
}

function linkDisplayName(link: ResultLink, session: Session, fallback = ""): string {
  const rec = session.records[link.recordname];
  if (rec) return rec.name;
  return fallback || link.class || "Record";
}

// Rollable table bar: Roll button, Visibility toggle (public vs GM-only), Custom dice + modifier, Output selector
// (Chat / Story / Parcel / Enc.) — persists settings on campaign tables and auto-opens generated result windows.
export function TableRollBar({ session, record, book }: { session: Session; record: TableRecord; book?: string }) {
  const windows = useWindows();
  const gm = session.role === "dm";
  const isCampaign = gm && !book && Boolean(session.records[record.id]) && !record.source;
  const isBookTable = Boolean(book || record.source);
  const initialHide = gm
    ? isBookTable
      ? true
      : record.data.hiderollresults === undefined || record.data.hiderollresults === ""
        ? true
        : Number(record.data.hiderollresults) === 1
    : false;
  const labels = labelsOf(record.data);
  const [column, setColumn] = useState("");
  const [hide, setHide] = useState(initialHide);
  const [customDice, setCustomDice] = useState(String(record.data.dice ?? ""));
  const [customMod, setCustomMod] = useState(String(Number(record.data.mod) || 0));
  // Table output: chat alone, or also generate and open a new story, parcel, or encounter window.
  const [output, setOutput] = useState(String(record.data.output ?? ""));
  const [last, setLast] = useState("");

  useEffect(() => {
    setHide(initialHide);
    setCustomDice(String(record.data.dice ?? ""));
    setCustomMod(String(Number(record.data.mod) || 0));
    setOutput(String(record.data.output ?? ""));
  }, [record.id, initialHide, record.data.dice, record.data.mod, record.data.output]);

  const persist = (patch: Record<string, unknown>) => {
    if (!isCampaign) return;
    void session.content("table-roll", { action: "edit", id: record.id, ...patch }).catch(() => undefined);
  };

  const target = book ? { book, path: record.data.fgPath ?? record.id } : { id: record.id };
  const roll = () => {
    const modNum = Number(customMod) || 0;
    return session
      .content<{ result: string; roll: number; parcel?: string; story?: string; encounter?: string; generated?: { id: string; name: string; type: string } }>("table-roll", {
        action: "roll",
        ...target,
        column,
        hide,
        ...(customDice.trim() ? { dice: customDice.trim() } : {}),
        ...(modNum !== (Number(record.data.mod) || 0) ? { mod: modNum } : {}),
        ...(gm ? { output } : {}),
      })
      .then((result) => {
        setLast(`${result.roll}: ${result.result}${result.story ? " (opened Story)" : result.parcel ? " (opened Parcel)" : result.encounter ? " (opened Encounter)" : ""}`);
        if (result.generated?.id) {
          windows.open("record", result.generated.name, result.generated.id);
        }
      })
      .catch((error) => setLast(error instanceof Error ? error.message : "Could not roll that."));
  };

  return (
    <div className="table-roll-bar" data-table-roll={record.id}>
      <button type="button" className="primary" data-action="table-roll" title="Roll on this table" onClick={() => void roll()}>
        <Icon name="tower" size={15} /> Roll
      </button>
      {gm ? (
        <button
          type="button"
          className={hide ? "on" : "ghost"}
          data-action="table-hide"
          aria-pressed={hide}
          title={hide ? GM("Hidden: roll & result visible to GM only (click for public)") : "Visible: roll & result shown to players (click for GM only)"}
          onClick={() => {
            const next = !hide;
            setHide(next);
            persist({ hiderollresults: next ? 1 : 0 });
          }}
        >
          <Icon name={hide ? "eye-off" : "eye"} size={14} /> {hide ? GM("GM only") : "Visible"}
        </button>
      ) : null}
      <label className="table-roll-custom" title="Custom dice expression (leave blank to auto-fit table rows)">
        <span>Dice</span>
        <input
          type="text"
          value={customDice}
          aria-label="Custom dice"
          data-action="table-dice"
          placeholder="auto"
          style={{ width: "5.2em" }}
          onChange={(event) => setCustomDice(event.target.value)}
          onBlur={() => persist({ dice: customDice.trim() })}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        />
      </label>
      <label className="table-roll-custom" title="Roll modifier">
        <span>Mod</span>
        <input
          type="number"
          value={customMod}
          aria-label="Roll modifier"
          data-action="table-mod"
          style={{ width: "3.8em" }}
          onChange={(event) => setCustomMod(event.target.value)}
          onBlur={() => persist({ mod: Number(customMod) || 0 })}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        />
      </label>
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
        <label className="table-roll-custom" title="Output destination for rolled results">
          <span>Output</span>
          <select
            aria-label="Output"
            data-action="table-output"
            value={output}
            onChange={(event) => {
              const next = event.target.value;
              setOutput(next);
              persist({ output: next });
            }}
          >
            <option value="">Chat</option>
            <option value="story">Story</option>
            <option value="parcel">Parcel</option>
            <option value="encounter">Enc.</option>
          </select>
        </label>
      ) : null}
      {last ? <small className="hint" role="status">{last}</small> : null}
    </div>
  );
}

// Unlocked table editor: ranges, columns, labels, and drop-to-link for Encounters, NPCs, Items, Parcels, Stories, and sub-tables.
export function TableEditor({ session, record }: { session: Session; record: TableRecord }) {
  const openLink = useOpenLink(session);
  const { openRecord } = useBookWindows();
  const rows = rowsOf(record.data);
  const labels = labelsOf(record.data);
  const edit = (change: Record<string, unknown>) => void session.content("table-roll", { action: "edit", id: record.id, ...change });
  const wire = (next: Row[]) => next.map((row) => ({ from: row.from, to: row.to, results: row.results.map((result, column) => ({ result, ...(row.links[column] ? { resultlink: row.links[column] } : {}) })) }));
  const setRows = (next: Row[]) => edit({ rows: wire(next) });
  const resize = (count: number) => rows.map((row) => ({ ...row, results: Array.from({ length: count }, (_, index) => row.results[index] ?? ""), links: Array.from({ length: count }, (_, index) => row.links[index] ?? null) }));

  // Any campaign or book record dropped on a result cell links it cleanly.
  const linkCell = (index: number, column: number, link: QuickSlot) => {
    if (link.kind !== "record" || !link.record) return;
    const cls = inferLinkClass(link.record, session);
    const label = session.records[link.record]?.name ?? link.label ?? "";
    setRows(
      rows.map((item, at) =>
        at === index
          ? {
              ...item,
              links: item.links.map((cell, c) => (c === column ? { class: cls, recordname: link.record } : cell)),
              results: item.results.map((cell, c) => (c === column && !cell.trim() ? label : cell)),
            }
          : item,
      ),
    );
  };

  const openLinked = (link: ResultLink, label: string) => {
    if (session.records[link.recordname]) {
      openLink({ kind: "record", record: link.recordname, label });
      return;
    }
    if (link.recordname.includes("|")) {
      const pipe = link.recordname.indexOf("|");
      openRecord(link.recordname.slice(0, pipe), link.recordname.slice(pipe + 1), label);
      return;
    }
    if (link.recordname.includes("@")) {
      const mod = link.recordname.split("@").slice(1).join("@");
      openRecord(mod, link.recordname, label);
    }
  };

  return (
    <div className="table-editor" data-table-editor={record.id}>
      <div className="cc-inline">
        <label>
          Description <Field value={record.data.description ?? ""} editable label="Description" onSave={(value) => edit({ description: value })} />
        </label>
        <label>
          Columns <Field value={labels.length} editable number label="Columns" onSave={(value) => {
            const count = Math.max(1, Math.min(30, Number(value) || 1));
            edit({ resultscols: count, rows: wire(resize(count)) });
          }} />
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
              {row.results.map((result, column) => {
                const cellLink = row.links[column];
                const cellIcon = cellLink ? listIcon(cellLink.class === "tables" ? "table" : cellLink.class === "battlerandom" ? "battle" : cellLink.class || "record") : "shield";
                return (
                  <td
                    key={column}
                    data-table-cell={`${index}-${column}`}
                    title="Drop an encounter, NPC, item, parcel, story, or table here to link it"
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
                    {cellLink ? (
                      <span className="table-cell-link" data-result-link={cellLink.recordname}>
                        <button
                          type="button"
                          className="record-link"
                          title={`Open ${linkDisplayName(cellLink, session, result)}`}
                          onClick={() => openLinked(cellLink, linkDisplayName(cellLink, session, result))}
                        >
                          <Icon name={cellIcon} size={12} /> {linkDisplayName(cellLink, session, result)}
                        </button>
                        <button type="button" className="ghost" aria-label={`Unlink row ${index + 1} result ${column + 1}`} title="Unlink" onClick={() => setRows(rows.map((item, at) => (at === index ? { ...item, links: item.links.map((cell, c) => (c === column ? null : cell)) } : item)))}>
                          ×
                        </button>
                      </span>
                    ) : null}
                  </td>
                );
              })}
              <td>
                <button type="button" className="ghost" aria-label={`Remove row ${index + 1}`} title="Remove this row" onClick={() => setRows(rows.filter((_, at) => at !== index))}>
                  <Icon name="trash" size={13} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cc-inline">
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
        <button
          type="button"
          className="ghost"
          data-action="table-add-col"
          onClick={() => {
            const count = Math.min(30, labels.length + 1);
            edit({ resultscols: count, labels: [...labels, `Column ${count}`], rows: wire(resize(count)) });
          }}
        >
          <Icon name="plus" size={14} /> Column
        </button>
        {labels.length > 1 ? (
          <button
            type="button"
            className="ghost"
            data-action="table-remove-col"
            onClick={() => {
              const count = Math.max(1, labels.length - 1);
              edit({ resultscols: count, labels: labels.slice(0, count), rows: wire(resize(count)) });
            }}
          >
            − Column
          </button>
        ) : null}
      </div>
    </div>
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
