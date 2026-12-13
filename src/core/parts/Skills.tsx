import type { Part } from "../../../shared/rulesets/types";
import { at, holds, rows, textOf, useSheet, type Row, type Scope } from "../sheet/context";
import { FieldView } from "./FieldView";
import { RollButton } from "./RollButton";
import type { CustomPart } from "./Parts";

// A record's rows each with a field, a name and a roll (thief abilities): "{name}" and the others from the row.
// Fixed rows (every skill of the game): each row's data at path.{key}, named by its label and note.
export function Skills({ spec, custom }: { spec: Extract<Part, { part: "skills" }>; custom: Record<string, CustomPart> }) {
  const sheet = useSheet();
  const fixed = spec.rows;
  const list: [string, Row, { label: string; note?: string } | null][] = fixed ? fixed.map((item) => [item.key, (at(sheet.data, `${spec.path}.${item.key}`) ?? {}) as Row, item]) : rows(at(sheet.data, spec.path)).map(([key, row]) => [key, row, null]);
  // Rows in order of a field (a skill's name), as a hand-made sheet sorted them.
  if (spec.sort) list.sort((a, b) => String(at(a[1], spec.sort ?? "")).localeCompare(String(at(b[1], spec.sort ?? ""))));
  const More = spec.more ? custom[spec.more] : null;
  const body = (
    <>
      {spec.head ? (
        <div className={spec.head.className}>
          {spec.head.labels.map((label) => (
            <small key={label}>{label}</small>
          ))}
        </div>
      ) : null}
      {list.map(([key, row, named]) => {
        const scope: Scope = { row, extra: named ? { key, label: named.label, note: named.note ?? "" } : { key }, data: sheet.data };
        return (
          <div key={key} className={spec.rowClass ? textOf(spec.rowClass, scope, sheet.modifiers) : "five-skill"} {...{ [`data-${spec.hook}`]: key }} title={spec.rowTitle ? textOf(spec.rowTitle, scope, sheet.modifiers) : undefined}>
            <FieldView spec={spec.field} scope={scope} base={`${spec.path}.${key}`} />
            {named ? (
              <span>
                {spec.mark ? (holds(spec.mark.when, scope, sheet) ? spec.mark.text : "") : null}
                {named.label} <small className="hint">{named.note}</small>
              </span>
            ) : spec.note !== undefined || More ? (
              // The name, a small hint after it (its characteristic) and a game's own words (Astra's tricks).
              <span>
                {String(at(row, spec.name ?? "name") ?? "")} <small className="hint">{textOf(spec.note, scope, sheet.modifiers)}</small>
                {More ? <More row={row} rowKey={key} /> : null}
              </span>
            ) : (
              <span>{String(at(row, spec.name ?? "name") ?? "")}</span>
            )}
            {(spec.after ?? []).map((field) => (
              <FieldView key={field.path} spec={field} scope={scope} base={`${spec.path}.${key}`} />
            ))}
            <RollButton roll={spec.roll} scope={scope} className="cc-bonus" />
            {sheet.editable && spec.remove ? (
              <button type="button" className="ghost" title={spec.remove.title} aria-label={textOf(spec.remove.aria, scope, sheet.modifiers)} onClick={() => sheet.change(`${spec.path}.${key}`, null)}>
                ×
              </button>
            ) : null}
          </div>
        );
      })}
      {spec.empty && list.length === 0 ? <p className="hint">{spec.empty}</p> : null}
    </>
  );
  return spec.className ? <div className={spec.className}>{body}</div> : body;
}
