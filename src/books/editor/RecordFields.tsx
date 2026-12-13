import { useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Field } from "../../core/fields/Field";
import { RichText } from "../../core/fields/RichText";
import { Icon } from "../../ui/icons";
import { useOpenLink } from "../../ui/useOpenLink";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import { FormattedText } from "../records/FormattedText";

// --- The fields --------------------------------------------------------------------
const BOOKKEEPING = new Set(["name", "fgPath", "fgCategory", "version", "picture", "token", "locked", "public", "ccgen", "token3Dflat", "isidentified", "nonid_name", "nonid_notes", "text", "tablerows", "blocks", "npclist", "itemlist", "coinlist"]);

// A short key is an abbreviation (hp, ac, str): shown in capitals.
const labelOf = (key: string) => (key.length <= 3 ? key.toUpperCase() : key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase()));
type FieldDef = { path: string; label: string; kind: "text" | "number" | "textarea" | "select"; options?: { value: string; label: string }[] };

// The fields an editor shows: the game's manifest's for this kind, else the record's own and its kind's.
function fieldsOf(session: Session, record: TableRecord): FieldDef[] {
  const declared = rulesetFor(session.ruleset).records?.[record.type]?.fields;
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
