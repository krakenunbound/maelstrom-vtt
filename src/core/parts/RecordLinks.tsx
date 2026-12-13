import type { Part } from "../../../shared/rulesets/types";
import { at, useSheet, type Row } from "../sheet/context";
import { useWindows } from "../../ui/Windows";
import { slotDrag } from "../../ui/linkDrag";
import { FormattedText } from "../../books/Records";
import { useId } from "react";

// The records the character's words name (its race, its classes, its kit), each a link to the
// campaign's record of that type and name: a click opens it, a drag carries it (a quick slot, a note).
export function Links({ spec }: { spec: Extract<Part, { part: "links" }> }) {
  const sheet = useSheet();
  const windows = useWindows();
  const plain = (text: string) => text.replace(/\(.*?\)/g, "").trim().toLowerCase();
  const groups = spec.items
    .map((item) => {
      const value = at(sheet.data, item.path);
      const names = (typeof value === "string" ? [value] : Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value) : [])
        .map((entry) => (typeof entry === "string" ? entry : entry && typeof entry === "object" ? String((entry as Row)[item.field ?? "name"] ?? "") : ""))
        .map((name) => name.trim())
        .filter(Boolean);
      const types = Array.isArray(item.type) ? item.type : [item.type];
      const candidates = Object.values(sheet.session.records).filter((record) => types.includes(record.type));
      // Its very name first ("Magic Initiate (Cleric)"), then without what is in brackets.
      const named = (name: string) => candidates.find((record) => record.name.trim().toLowerCase() === name.toLowerCase()) ?? candidates.find((record) => plain(record.name) === plain(name));
      // An entry inside a record (a class's feature, a race's trait): in the record its brackets or the character name
      // first ("Second Wind (Fighter 1)": the Fighter's).
      const entryOf = (name: string) => {
        const hint = [...name.matchAll(/\(([^)]*)\)/g)].map((match) => plain(match[1].replace(/\d+/g, ""))).concat(item.prefer ? [plain(String(at(sheet.data, item.prefer) ?? ""))] : []);
        const found = candidates
          .map((record) => {
            const list = (record.data as Row | undefined)?.[item.within ?? ""];
            const entry = list && typeof list === "object" ? Object.values(list as Record<string, Row>).find((row) => row && plain(String(row.name ?? "")) === plain(name)) : undefined;
            return entry ? { record, entry } : null;
          })
          .filter((hit): hit is { record: (typeof candidates)[number]; entry: Row } => hit !== null);
        return found.find((hit) => hint.includes(plain(hit.record.name))) ?? found[0] ?? null;
      };
      return { item, names: names.map((name) => (item.within ? { name, record: entryOf(name)?.record, entry: entryOf(name)?.entry } : { name, record: named(name), entry: undefined })) };
    })
    .filter((group) => group.names.length);
  if (!groups.length) return null;
  return (
    <div className="cc-links" data-links={spec.hook}>
      {spec.label ? <h4>{spec.label}</h4> : null}
      {groups.map(({ item, names }) => (
        <p key={item.label} className="cc-inline">
          <b>{item.label}</b>
          {names.map(({ name, record, entry }) =>
            record && entry ? (
              <EntryLink key={name} name={name} text={String(entry.text ?? "")} record={record} />
            ) : record ? (
              <button key={name} type="button" className="cc-link" data-link-record={record.id} title={`Open ${record.name}`} onClick={() => windows.open("record", record.name, record.id)} {...slotDrag({ kind: "record", record: record.id, label: record.name })}>
                {name}
              </button>
            ) : (
              <span key={name} title="No record of it in the campaign's active books">
                {name}
              </span>
            ),
          )}
        </p>
      ))}
    </div>
  );
}
// FG's link to a feature or a trait (inside its class's or race's record): its own text in a popover, the record
// it is in a click away.
function EntryLink({ name, text, record }: { name: string; text: string; record: { id: string; name: string } }) {
  const windows = useWindows();
  const id = useId();
  // No Popover API (an older browser): the link opens the record the text is in.
  if (!("popover" in HTMLElement.prototype)) {
    return (
      <button type="button" className="cc-link" data-link-entry={name} title={`${name}: from ${record.name}`} onClick={() => windows.open("record", record.name, record.id)} {...slotDrag({ kind: "record", record: record.id, label: record.name })}>
        {name}
      </button>
    );
  }
  return (
    <>
      <button type="button" className="cc-link" popoverTarget={id} data-link-entry={name} title={`${name}: from ${record.name}`} {...slotDrag({ kind: "record", record: record.id, label: record.name })}>
        {name}
      </button>
      <div id={id} popover="auto" className="entry-popover" data-entry-popover={name}>
        <h4>{name.replace(/\s*\([^)]*\)\s*$/, "")}</h4>
        <FormattedText text={text} />
        <button type="button" className="cc-link" onClick={() => windows.open("record", record.name, record.id)}>
          Open {record.name}
        </button>
      </div>
    </>
  );
}
