import type { DetailBox, StatBlockSpec } from "../../../shared/rulesets/types";
import { at, holds, nodesOf, num, signed, textOf, useSheet, type Row, type Scope } from "../sheet/context";
import { FieldView } from "./FieldView";
import { RollButton } from "./RollButton";

// Scores in rows (FG's ability block): a short name, a column per value, a roll.
export function StatBlock({ spec }: { spec: StatBlockSpec }) {
  return (
    <section className={`${spec.base ?? "cc-panel five-abilities"}${spec.className ? ` ${spec.className}` : ""}`} aria-label={spec.label}>
      <StatRows spec={spec} />
    </section>
  );
}
function StatRows({ spec }: { spec: StatBlockSpec }) {
  const sheet = useSheet();
  return (
    <>
      {spec.heading ? (
        <h4>
          {spec.heading.text}
          {spec.heading.hint ? (
            <>
              {" "}
              <small className="hint">{spec.heading.hint}</small>
            </>
          ) : null}
        </h4>
      ) : spec.head === false ? null : (
        <div className={spec.headClass ?? "five-ability-head"}>
          <span />
          {spec.columns.map((column) => (
            <small key={column.label}>{column.label}</small>
          ))}
          {spec.roll ? <small>{spec.roll.column}</small> : null}
        </div>
      )}
      {spec.rows.map((row) => {
        const scope: Scope = { data: sheet.data, extra: { key: row.key, label: row.label, short: row.short ?? row.label } };
        return (
          <div key={row.key} className={spec.rowClass ?? "five-ability"} {...{ [`data-${spec.hook}`]: row.key }} title={spec.rowTitle ? textOf(spec.rowTitle, scope, sheet.modifiers) : undefined}>
            {spec.nameSmall ? (
              // The name with a small after it while its condition holds, written as JSX wrote "STR {hurt ? <small> : null}".
              <b title={row.label}>
                {row.short ?? row.label}{" "}
                {holds(spec.nameSmall.when, scope, sheet) ? (
                  <small className={spec.nameSmall.className} {...(spec.nameSmall.attr ? { [`data-${spec.nameSmall.attr}`]: row.key } : {})}>
                    {nodesOf(spec.nameSmall.text, scope, sheet.modifiers)}
                  </small>
                ) : null}
              </b>
            ) : spec.plain ? (
              <b>{row.short ?? row.label}</b>
            ) : (
              <b title={row.label}>{row.short ?? row.label}</b>
            )}
            {spec.columns.map((column) => {
              if ("roll" in column) return <RollButton key={column.label} roll={column.roll} scope={scope} className="cc-bonus" />;
              const field = <FieldView spec={{ ...column.field, path: column.path.replace("{key}", row.key) }} scope={scope} />;
              if (!column.wrap) return <FieldView key={column.label} spec={{ ...column.field, path: column.path.replace("{key}", row.key) }} scope={scope} />;
              // A field in a span, with a second one after it while its condition holds (2E's 18/76 Strength).
              return (
                <span key={column.label} className={column.wrap}>
                  {field}
                  {column.extra && holds(column.extra.when, scope, sheet) ? (
                    <>
                      {column.extra.before}
                      <FieldView spec={column.extra.field} scope={scope} />
                    </>
                  ) : null}
                </span>
              );
            })}
            {spec.roll ? <RollButton roll={spec.roll} scope={scope} className="cc-bonus" /> : null}
            {spec.rowNote ? <small className={spec.rowNote.className}>{sheet.formats[spec.rowNote.format]?.((at(sheet.data, spec.rowNote.row.replace("{key}", row.key)) ?? {}) as Row, row.key)}</small> : null}
            {spec.rowBoxes?.boxes[row.key]?.length ? <DetailBoxes boxes={spec.rowBoxes.boxes[row.key]} row={(at(sheet.data, spec.rowBoxes.row.replace("{key}", row.key)) ?? {}) as Row} rowKey={row.key} /> : null}
          </div>
        );
      })}
      {spec.inner ? (
        <div className={spec.inner.base} aria-label={spec.inner.label}>
          <StatRows spec={spec.inner} />
        </div>
      ) : null}
      {spec.notes
        ? ((at(sheet.data, spec.notes) ?? []) as string[]).map((note) => (
            <p key={note} className="hint">
              {note}
            </p>
          ))
        : null}
    </>
  );
}

// A row's small read-only boxes (2E's Hit, Dmg, Allow beside Strength): the label above, the value under it.
function detailText(value: unknown, format: DetailBox["format"]) {
  if (format === "text") return String(value ?? "") || "—";
  const n = num(value);
  if (format === "signed") return signed(n);
  if (format === "percent") return `${n}%`;
  if (format === "all") return n >= 99 ? "All" : String(n);
  if (format === "dash") return n ? String(n) : "—";
  return String(n);
}

function DetailBoxes({ boxes, row, rowKey }: { boxes: DetailBox[]; row: Row; rowKey: string }) {
  const sheet = useSheet();
  return (
    <span className="cc-details">
      {boxes.map((box) => (
        <span key={box.path} className="cc-detail" title={box.title ?? box.label}>
          <small>{box.label}</small>
          {box.roll ? (
            // A value that is a roll (2E's Bend Bars): the button rolls it, the value is its target.
            <button type="button" className="cc-detail-roll" data-detail={box.path} data-action="roll-detail" disabled={!sheet.editable} title={box.roll.title ?? `Roll ${box.label}`} onClick={() => sheet.act(box.roll!.action, { key: `${rowKey}.${box.path}` })}>
              {detailText(at(row, box.path), box.format)}
            </button>
          ) : (
            <b data-detail={box.path}>{detailText(at(row, box.path), box.format)}</b>
          )}
        </span>
      ))}
    </span>
  );
}
