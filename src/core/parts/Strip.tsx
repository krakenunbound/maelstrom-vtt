import { Fragment } from "react";
import type { Part, Path } from "../../../shared/rulesets/types";
import { Icon } from "../../ui/icons";
import { Field } from "../fields/Field";
import { at, fill, holds, nodesOf, num, rows, signed, textOf, useSheet, type Scope } from "../sheet/context";
import { levelUpWith } from "../../characters/LevelUpDialog";

// The strip over every tab (FG's level and experience line): the level and its level-up (the owner once the
// experience is there, the GM any time), a level per class, the experience, values, the next roll's DC or modifier.
export function Strip({ spec }: { spec: Extract<Part, { part: "strip" }> }) {
  const sheet = useSheet();
  const { data, editable, gm, session, record, modifiers } = sheet;
  return (
    <section className={spec.className ?? "cc-panel cc-row five-strip"}>
      {spec.items.map((item, index) => {
        const ready = (exp: Path, next: Path) => num(at(data, next)) > 0 && num(at(data, exp)) >= num(at(data, next));
        switch (item.kind) {
          case "level": {
            const level = num(at(data, item.path)) || (item.atLeast ?? 0);
            const scope: Scope = { data };
            const xpReady = ready(item.exp, item.next);
            const classMax = num(at(data, "maxlevel"));
            const cap = classMax > 0 ? Math.min(Number(item.max), classMax) : Number(item.max);
            const canAdvance = editable && (xpReady || gm) && level < cap;
            return (
              <span key={index} className="cc-inline" title={item.hint ? fill(item.hint, scope) : undefined}>
                <b>Level</b> <span className="cc-num" data-stat="level">{level}</span>
                {canAdvance ? (
                  <button
                    type="button"
                    className={xpReady ? "cc-levelup ready cc-levelup-ready" : "cc-levelup"}
                    data-action="level-up"
                    data-level-ready={xpReady ? "1" : undefined}
                    aria-label={xpReady ? `Level up to ${level + 1}` : "Level up"}
                    title={xpReady ? `Ready for Level ${level + 1}! Click to open the Level-Up Wizard.` : textOf(item.title, scope, modifiers)}
                    onClick={() => levelUpWith(session, record.id)}
                  >
                    {xpReady ? <>↑ Level Up!</> : <Icon name="add" size={14} />}
                  </button>
                ) : null}
              </span>
            );
          }
          case "levels":
            return (
              <Fragment key={index}>
                {rows(at(data, item.path)).map(([, row]) => {
                  const scope: Scope = { row, data: {} };
                  const name = String(row.name);
                  return (
                    <span key={name} className="cc-inline" title={textOf(item.title, scope, modifiers)}>
                      <b>{name}</b> <span className="cc-num" data-stat={`level-${sheet.formats[item.hook]?.(row) ?? ""}`}>{num(row.level)}</span>
                      {editable && (ready(item.exp, item.next) || gm) && num(row.level) < item.max ? (
                        <button type="button" className="cc-levelup" data-action="level-up" data-level-class={name} aria-label={`Level up ${name}`} title={textOf(item.buttonTitle, scope, modifiers)} onClick={() => levelUpWith(session, record.id, name)}>
                          <Icon name="add" size={14} />
                        </button>
                      ) : null}
                    </span>
                  );
                })}
              </Fragment>
            );
          case "xp": {
            const field = <Field value={num(at(data, item.path))} number editable={item.edit === "gm" ? gm : editable} label={item.label} onSave={(value) => sheet.change(item.path, Number(value) || 0)} />;
            const scope: Scope = { data };
            return (
              <span key={index} className="cc-inline cc-xp">
                {item.shown ? (
                  // The experience as a number and its next, the GM's field after them, and a note (Basic Fantasy's).
                  <>
                    <b>{item.word ?? "XP"}</b>
                    {" "}
                    <span className="cc-num" data-stat={item.shown.hook}>
                      {num(at(data, item.path))}
                    </span>
                    {" / "}
                    <span className="cc-num">{num(at(data, item.next ?? "")) || "—"}</span>
                    {gm ? field : null}
                    {item.note && holds(item.note.when, scope, sheet) ? <small className="hint">{nodesOf(item.note.text, scope, modifiers)}</small> : null}
                  </>
                ) : item.next ? (
                  <>
                    <b>{item.word ?? "XP"}</b> {field} / <span className="cc-num">{num(at(data, item.next)) || "—"}</span>
                  </>
                ) : (
                  <>
                    <b>{item.word ?? "XP"}</b> {field}
                  </>
                )}
              </span>
            );
          }
          case "hint":
            return (
              <span key={index} className="hint">
                {item.text}
              </span>
            );
          case "value":
            return (
              <span key={index} className="cc-inline" title={item.title}>
                <b>{item.label}</b>{" "}
                {item.action ? (
                  <button type="button" className="cc-num cc-num-roll" data-stat={item.hook} data-action={`roll-${item.hook}`} disabled={!sheet.editable} title={item.title} onClick={(event) => sheet.act(item.action!, { shift: event.shiftKey })}>
                    {item.format === "signed" ? signed(num(at(data, item.path))) : num(at(data, item.path))}
                  </button>
                ) : (
                  <span className="cc-num" data-stat={item.hook}>{item.format === "signed" ? signed(num(at(data, item.path))) : num(at(data, item.path))}</span>
                )}
              </span>
            );
          case "modifier": {
            const input = <input type="number" className={item.input ?? "cc-field number"} value={num(modifiers[item.key])} min={item.min} max={item.max} aria-label={item.aria} style={item.width ? { width: `${item.width}em` } : undefined} onChange={(event) => sheet.setModifier(item.key, Number(event.target.value) || 0)} />;
            return (
              <label key={index} className="cc-inline" title={item.title}>
                {item.plain ? (
                  <>
                    {`${item.label} `}
                    {input}
                  </>
                ) : (
                  <>
                    <b>{item.label}</b> {input}
                  </>
                )}
              </label>
            );
          }
          case "choice": {
            // In a labelled box the box carries the title, as "<label title><b>Task</b><select>" did.
            const select = (
              <select key={index} className="cc-field" aria-label={item.aria} title={item.label ? undefined : item.title} value={String(modifiers[item.key] ?? "")} onChange={(event) => sheet.setModifier(item.key, item.number ? Number(event.target.value) : event.target.value)}>
                {item.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            );
            return item.label ? (
              <label key={index} className="cc-inline" title={item.title}>
                <b>{item.label}</b>
                {select}
              </label>
            ) : (
              select
            );
          }
        }
      })}
    </section>
  );
}
