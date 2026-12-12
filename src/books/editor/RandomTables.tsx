import { useState } from "react";
import type { QuickSlot, Session, TableRecord } from "../../session/useSession";
import { Field } from "../../core/fields/Field";
import { Icon } from "../../ui/icons";
import { hasLink, linkFrom } from "../../ui/linkDrag";
import { GM } from "../../ui/gmTitle";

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
  const target = book ? { book, path: record.data.fgPath ?? record.id } : { id: record.id };
  const roll = () =>
    session
      .content<{ result: string; roll: number; parcel?: string; story?: string; encounter?: string }>("table-roll", { action: "roll", ...target, column, hide, ...(gm && output ? { output } : {}) })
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
