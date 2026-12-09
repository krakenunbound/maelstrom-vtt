import { coinWorth } from "../../../shared/party/worth.mjs";
import { Fragment, type ComponentType } from "react";
import type { BoxSpec, DetailBox, Part, Path, RollSpec, StatBlockSpec, StepSpec } from "../../../shared/rulesets/types";
import { Icon } from "../../ui/icons";
import { Field } from "../fields/Field";
import { at, fill, holds, nodesOf, num, rows, signed, textOf, useSheet, type Format, type Row, type Scope } from "../sheet/context";
import { FieldView, LabelledField } from "./FieldView";
import { ACTION_DRAG } from "../../effects/drops";
import { Supplies } from "../../bookkeeping/Supplies";
import { CONTAINERS, packedOrder, packingLoop } from "../../../shared/bookkeeping/bookkeeping.mjs";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import { useState } from "react";
import { useWindows } from "../../ui/Windows";
import { slotDrag } from "../../ui/QuickSlots";
import { FormattedText } from "../../books/Records";
import { levelUpWith } from "../../characters/LevelUpDialog";
import { useId } from "react";

// An attack or damage button drags onto a creature (FG's drag of a sheet's action onto a
// token or tracker row): there it is rolled against that creature alone (src/effects/drops.ts).
function actionDrag(call: unknown, recordId: string, key: string, editable: boolean) {
  const ct = call && typeof call === "object" && "ct" in call ? String((call as { ct: unknown }).ct) : "";
  const kind = ct === "attack" ? "attack" : ct === "damage-roll" ? "damage" : "";
  if (!kind || !editable) return {};
  return {
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.setData(ACTION_DRAG, JSON.stringify({ kind, recordId, weapon: key }));
      event.dataTransfer.effectAllowed = "copy";
    },
  };
}
export type { Format };

// The core parts a manifest arranges on a sheet's tabs (docs/core-ui-design.md
// 4.2): a stat block, derived boxes, a list, coins, load, notes, advancement,
// a heading or a hint, a row of parts side by side, and a game's own part
// (custom) where nothing here fits. Each writes the shared look (the five-*
// and cc-* styles every sheet uses) and the data-* hooks the manifest names.

// A game's own part: given its props, and (inside a list or skills row) the row and its key.
export type CustomPart = ComponentType<{ props?: Record<string, unknown>; row?: Row; rowKey?: string }>;

export function PartView({ spec, custom, formats }: { spec: Part; custom: Record<string, CustomPart>; formats: Record<string, Format> }) {
  const sheet = useSheet();
  const scope: Scope = { data: sheet.data };
  if (spec.gm && !sheet.gm) return null;
  if (!holds(spec.when, scope, sheet)) return null;
  switch (spec.part) {
    case "row":
      return (
        <div className={spec.className}>
          {spec.parts.map((part, index) => (
            <PartView key={index} spec={part} custom={custom} formats={formats} />
          ))}
        </div>
      );
    case "statBlock":
      return <StatBlock spec={spec} />;
    case "derived":
      return <Derived spec={spec} custom={custom} />;
    case "strip":
      return <Strip spec={spec} />;
    case "links":
      return <Links spec={spec} />;
    case "tags": {
      const words = spec.from.flatMap((path) => {
        const value = at(sheet.data, path);
        return Array.isArray(value) ? value.map(String) : typeof value === "string" ? [value] : [];
      }).filter(Boolean);
      return words.length ? (
        <p className="five-list" data-list={spec.hook}>
          <b>{spec.label}:</b> {words.join(", ")}
        </p>
      ) : null;
    }
    case "list":
      return <List spec={spec} formats={formats} />;
    case "coins":
      return <Coins spec={spec} />;
    case "load":
      return <Load spec={spec} />;
    case "notes":
      return spec.section ? (
        <section className={spec.section.className} aria-label={spec.section.aria}>
          {spec.fields.map((field) => (
            <LabelledField key={field.path} spec={field} scope={scope} />
          ))}
        </section>
      ) : spec.className ? (
        <div className={spec.className}>
          {spec.fields.map((field) => (
            <LabelledField key={field.path} spec={field} scope={scope} />
          ))}
        </div>
      ) : (
        <>
          {spec.fields.map((field) => (
            <LabelledField key={field.path} spec={field} scope={scope} />
          ))}
        </>
      );
    case "advancement":
      return (
        <p className="cc-inline" title={spec.title}>
          {spec.rolls.map((roll) => (
            <StepButton key={roll.hook} spec={roll} />
          ))}
        </p>
      );
    case "heading": {
      // A heading given as nodes is written exactly as they are (its own space before the hint).
      const space = typeof spec.text === "string" ? " " : null;
      return (
        <h4>
          {typeof spec.text === "string" ? spec.text : nodesOf(spec.text, scope, sheet.modifiers)}
          {spec.targets ? (
            <>
              {space}
              {sheet.targets.length ? <small className="hint">at {sheet.targets.join(", ")}</small> : <small className="hint">Ctrl+click a token to target it</small>}
            </>
          ) : spec.hint ? (
            <>
              {space}
              <small className="hint">{nodesOf(spec.hint, scope, sheet.modifiers)}</small>
            </>
          ) : null}
        </h4>
      );
    }
    case "hint":
      return <p className={spec.plain ? undefined : "hint"}>{nodesOf(spec.text, scope, sheet.modifiers)}</p>;
    case "skills":
      return <Skills spec={spec} custom={custom} />;
    case "track":
      return <Track spec={spec} />;
    case "button":
      return <StepButton spec={spec} />;
    case "custom": {
      const Custom = custom[spec.component];
      return Custom ? <Custom props={spec.props} /> : null;
    }
    case "supplies":
      return <Supplies />;
  }
}

// A button that sends an action (rest, a growth roll, + and - on a count).
function StepButton({ spec, scope }: { spec: StepSpec; scope?: Scope }) {
  const sheet = useSheet();
  const here = scope ?? { data: sheet.data };
  return (
    <button type="button" className={spec.className} aria-label={spec.aria} data-action={spec.hook} title={spec.title?.includes("{") ? fill(spec.title, here) : spec.title} disabled={spec.disabled ? holds(spec.disabled, here, sheet) : false} onClick={() => sheet.act(spec.action)}>
      {spec.label}
    </button>
  );
}

// Semantic roll category for color-coding and iconography across all ruleset sheets.
type RollKind = "init" | "attack" | "full-attack" | "damage" | "save" | "skill" | "cast" | "";
function rollKindOf(hook: string | undefined, action: unknown): RollKind {
  const h = (hook ?? "").toLowerCase();
  const ct = action && typeof action === "object" && "ct" in action ? String((action as { ct: unknown }).ct).toLowerCase() : "";
  const r = action && typeof action === "object" && "roll" in action ? String((action as { roll: unknown }).roll).toLowerCase() : "";
  if (h === "init" || h === "roll-init" || h === "spell-init" || ct === "init" || r === "init") return "init";
  if (h === "full-attack") return "full-attack";
  if (h === "attack" || ct === "attack") return "attack";
  if (h === "damage" || ct === "damage-roll") return "damage";
  if (h === "roll-save" || r === "save") return "save";
  if (h === "cast" || ct === "cast") return "cast";
  if (h === "roll-skill" || h === "roll-proficiency" || r === "skill" || r === "proficiency") return "skill";
  return "";
}
function rollIconOf(kind: RollKind): string | null {
  if (kind === "init") return "bolt";
  if (kind === "attack" || kind === "full-attack") return "sword";
  if (kind === "damage") return "damage";
  if (kind === "save") return "shield";
  if (kind === "cast") return "wand";
  return null;
}

function RollButton({ roll, scope, className: base }: { roll: RollSpec; scope: Scope; className?: string }) {
  // cc-roll: a small die on the corner of every roll button that shows its number (docs/core-ui-design.md 8.1).
  const className = `${roll.className ?? base ?? ""} cc-roll`.trim();
  const sheet = useSheet();
  const key = String(scope.extra?.key ?? "");
  // What goes as the roll's key: the row's key, or (send) a skill's name.
  const sent = roll.send ? textOf(roll.send, scope, sheet.modifiers) : key;
  const off = !sheet.editable || (roll.disabled ? holds(roll.disabled, scope, sheet) : false);
  const kind = rollKindOf(roll.hook, roll.action);
  const icon = roll.icon === "die" ? "d20" : kind === "save" ? "shield" : null;
  return (
    <button
      type="button"
      className={className}
      disabled={off}
      title={roll.title ? textOf(roll.title, scope, sheet.modifiers) : undefined}
      aria-label={roll.aria ? textOf(roll.aria, scope, sheet.modifiers) : undefined}
      data-roll-kind={kind || undefined}
      {...{ [`data-${roll.hook}`]: key }}
      onClick={() => sheet.editable && sheet.act(roll.action, { key: sent })}
    >
      {icon ? (
        <>
          <Icon name={icon} size={icon === "d20" ? 16 : 12} /> <span className="cc-roll-label">{nodesOf(roll.label, scope, sheet.modifiers)}</span>
        </>
      ) : (
        nodesOf(roll.label, scope, sheet.modifiers)
      )}
    </button>
  );
}

// A button that only says it rolls ("Roll", "d20") shows a d20 instead of the word (the user's ask: dice, not text).
function rollLabel(text: string | string[]) {
  return text === "Roll" || text === "d20" ? <Icon name="d20" size={16} title="Roll" /> : text;
}

// Scores in rows (FG's ability block): a short name, a column per value, a roll.
function StatBlock({ spec }: { spec: StatBlockSpec }) {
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
// The records the character's words name (its race, its classes, its kit), each a link to the
// campaign's record of that type and name: a click opens it, a drag carries it (a quick slot, a note).
function Links({ spec }: { spec: Extract<Part, { part: "links" }> }) {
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

// A record's rows each with a field, a name and a roll (thief abilities): "{name}" and the others from the row.
// Fixed rows (every skill of the game): each row's data at path.{key}, named by its label and note.
function Skills({ spec, custom }: { spec: Extract<Part, { part: "skills" }>; custom: Record<string, CustomPart> }) {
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

// Boxes to tick off: a row for each count in max (a spell level's slots); a click ticks up to that box, or back to it.
// each: one such block per row of a list (a 2E character's casting classes), its max and used in the row.
function Track({ spec }: { spec: Extract<Part, { part: "track" }> }) {
  const sheet = useSheet();
  if (spec.each)
    return (
      <>
        {rows(at(sheet.data, spec.each)).map(([key, row]) => (
          <TrackBlock key={String(row.class ?? key)} spec={spec} scope={{ row, data: sheet.data }} node={row} base={`${spec.each}.${key}.${spec.used}`} />
        ))}
      </>
    );
  return <TrackBlock spec={spec} scope={{ data: sheet.data }} node={sheet.data} base={spec.used} />;
}
function TrackBlock({ spec, scope, node, base }: { spec: Extract<Part, { part: "track" }>; scope: Scope; node: Row; base: string }) {
  const sheet = useSheet();
  // A count of null shows no row; 0 shows none, or (zero) a row saying so.
  const maxes = ((): (number | null)[] => {
    const max = at(node, spec.max);
    return Array.isArray(max) ? max.map((value) => (value === null ? null : num(value))) : [num(max)];
  })();
  const usedOf = (index: number) => {
    const used = at(node, spec.used);
    return num(Array.isArray(used) ? used[index] : used);
  };
  const first = spec.first ?? 1;
  return (
    <div className={spec.className} {...(spec.attr ? { [`data-${spec.attr.name}`]: textOf(spec.attr.value, scope, sheet.modifiers) } : {})}>
      {spec.intro ? <p className="hint">{nodesOf(spec.intro, scope, sheet.modifiers)}</p> : null}
      {maxes.map((max, index) =>
        max !== null && (max > 0 || spec.zero) ? (
          <div key={index} className={spec.rowClass} {...{ [`data-${spec.rowHook}`]: index + first }}>
            <b>{spec.labels[index]}</b>
            {Array.from({ length: max }, (_, slot) => {
              const used = usedOf(index);
              return <button key={slot} type="button" className={slot < used ? "used" : ""} disabled={!sheet.editable} aria-label={textOf(spec.aria, { row: scope.row, data: sheet.data, extra: { label: spec.labels[index], n: slot + 1 } }, sheet.modifiers)} onClick={() => sheet.change(`${base}.${index}`, slot < used ? slot : slot + 1)} />;
            })}
            {max === 0 ? <small className="hint">{spec.zero}</small> : null}
          </div>
        ) : null,
      )}
      {spec.empty && maxes.every((max) => !max) ? <p className="hint">{spec.empty}</p> : null}
    </div>
  );
}

// Big derived boxes (HP, Armor, Fatigue): a number from the host's derive(), small fields beside it, + and -.
function Derived({ spec, custom }: { spec: Extract<Part, { part: "derived" }>; custom: Record<string, CustomPart> }) {
  const sheet = useSheet();
  const scope: Scope = { data: sheet.data };
  return (
    <section className={`cc-panel five-defence${spec.className ? ` ${spec.className}` : ""}`}>
      {spec.boxes.map((box, index) => {
        if (!holds(box.when, scope, sheet)) return null;
        if ("custom" in box) {
          // A game's own box (Descending Darkness's Dread, 5E's death saves).
          const Custom = custom[box.custom];
          return Custom ? <Custom key={box.custom} /> : null;
        }
        return <DerivedBox key={`${box.label}-${index}`} box={box} />;
      })}
      {spec.hint !== undefined ? <p className="hint">{textOf(spec.hint, scope, sheet.modifiers)}</p> : null}
    </section>
  );
}
// Damage or healing in one step under the hit points (docs/core-ui-design.md 8.1): an amount, then Damage (onto the
// wounds, temporary points first) or Heal (off the wounds, not below none). Each is an edit through the host's whitelist.
function QuickHp({ minus, plus }: { minus: Path; plus?: Path }) {
  const sheet = useSheet();
  const [amount, setAmount] = useState("");
  const n = Math.max(0, Math.round(Number(amount) || 0));
  const apply = (damage: boolean) => {
    if (!n) return;
    const wounds = num(at(sheet.data, minus));
    const temp = plus ? num(at(sheet.data, plus)) : 0;
    const absorbed = damage ? Math.min(temp, n) : 0;
    const changes = damage ? [...(absorbed && plus ? [{ path: plus, value: temp - absorbed }] : []), ...(n > absorbed ? [{ path: minus, value: wounds + n - absorbed }] : [])] : [{ path: minus, value: Math.max(0, wounds - n) }];
    void sheet.session.editCharacter(sheet.record.id, changes);
    setAmount("");
  };
  return (
    <span className="cc-inline cc-quick-hp">
      <input className="cc-field number" type="number" min={0} inputMode="numeric" aria-label="Damage or healing" placeholder="0" value={amount} onChange={(event) => setAmount(event.target.value)} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && apply(true)} />
      <button type="button" data-action="hp-damage" disabled={!n} title="Take this much damage" onClick={() => apply(true)}>
        Damage
      </button>
      <button type="button" data-action="hp-heal" disabled={!n} title="Heal this much" onClick={() => apply(false)}>
        Heal
      </button>
    </span>
  );
}
function DerivedBox({ box }: { box: BoxSpec }) {
  const sheet = useSheet();
  const scope: Scope = { data: sheet.data };
  const value = num(at(sheet.data, box.path)) + (box.sum ?? []).reduce((total, path) => total + num(at(sheet.data, path)), 0);
  const shown = box.show === "remaining" ? value + (box.plus ? num(at(sheet.data, box.plus)) : 0) - num(at(sheet.data, box.minus ?? "")) : value;
  const warn = box.warn && (box.warn.atZero ? shown <= 0 : holds(box.warn.when, scope, sheet));
  const hook = box.hook ? { "data-stat": box.hook } : {};
  // The first state the shown number is in (Dead, Dying, Stable, Disabled).
  const state = box.states?.find((item) => (item.atMost === undefined || shown <= item.atMost) && (item.under === undefined || shown < item.under) && (item.equals === undefined || shown === item.equals) && holds(item.when, scope, sheet));
  const lines = (box.lines ?? []).map((line, index) => (
    <span key={index} className="cc-inline">
      {line.items.map((item, place) => (
        <Fragment key={place}>
          {`${place ? (line.sep ?? " ") : ""}${item.before} `}
          {"field" in item ? <FieldView spec={item.field} scope={scope} /> : <b {...(item.hook ? { "data-stat": item.hook } : {})}>{num(at(sheet.data, item.value))}</b>}
        </Fragment>
      ))}
    </span>
  ));
  return (
    <div className="five-big" title={box.title ? textOf(box.title, scope, sheet.modifiers) : undefined} {...(box.attr ? { [`data-${box.attr.name}`]: box.attr.value } : {})}>
      <small>{Array.isArray(box.label) ? box.label.map((word, index) => <Fragment key={index}>{word}</Fragment>) : box.label}</small>
      {box.show === "shield" ? (
        <span className="cc-shield" {...hook}>
          {shown}
        </span>
      ) : box.show === "text" ? (
        <span {...hook} style={{ color: box.dangerWhen && holds(box.dangerWhen, scope, sheet) ? "#c0392b" : undefined }}>
          {typeof box.text === "string" || box.text === undefined ? fill(box.text ?? "", scope) : nodesOf(box.text, scope, sheet.modifiers)}
        </span>
      ) : box.show === "field" && box.field ? (
        <span {...hook}>
          <FieldView spec={box.field} scope={scope} />
          {box.suffix}
        </span>
      ) : (
        <span {...hook} style={{ color: (box.danger && shown <= 0) || (box.dangerWhen && holds(box.dangerWhen, scope, sheet)) ? "#c0392b" : undefined }}>
          {box.show === "remaining" ? (
            <>
              {shown} / {value}
            </>
          ) : box.format === "signed" ? (
            signed(shown)
          ) : box.suffix ? (
            <>
              {shown}
              {box.suffix}
            </>
          ) : (
            shown
          )}
        </span>
      )}
      {box.show === "remaining" && value > 0 ? (
        // A health bar under current / max (the number above says it; the bar is for the eye).
        <span className={`cc-hp-bar${shown <= value / 4 ? " low" : ""}`} aria-hidden="true">
          <i style={{ inlineSize: `${Math.max(0, Math.min(100, (shown / value) * 100))}%` }} />
        </span>
      ) : null}
      {box.note ? <small className="hint">{textOf(box.note, scope, sheet.modifiers)}</small> : null}
      {box.fields?.length ? (
        <span className="cc-inline">
          {box.fields.map((field) => (
            <FieldWithWord key={field.path} field={field} scope={scope} />
          ))}
        </span>
      ) : null}
      {box.quick && box.show === "remaining" && box.minus && sheet.editable ? <QuickHp minus={box.minus} plus={box.plus} /> : null}
      {box.fold && box.lines?.length ? (
        // The box's rarely changed lines behind a gear, opened when wanted (a compact sheet).
        <details className="cc-box-fold">
          <summary title="Details" aria-label="Details">
            <Icon name="settings" size={13} />
          </summary>
          {lines}
        </details>
      ) : (
        lines
      )}
      {state ? (
        <span className="hint" data-status={state.status}>
          {state.text}
        </span>
      ) : null}
      {box.warn && warn ? (
        <span className="hint" {...(box.warn.attr ? { [`data-${box.warn.attr.name}`]: box.warn.attr.value } : {})}>
          {typeof box.warn.text === "string" ? box.warn.text : textOf(box.warn.text, scope, sheet.modifiers)}
        </span>
      ) : null}
      {box.steps?.length && sheet.editable ? (
        <span className="cc-inline">
          {box.steps.map((step) => (
            <StepButton key={step.hook} spec={step} />
          ))}
        </span>
      ) : null}
      {box.actions?.length ? (
        <span className="cc-inline cc-box-actions">
          {box.actions
            .filter((action) => holds(action.when, scope, sheet))
            .map((action) => {
              const kind = rollKindOf(action.hook, action.action);
              const icon = rollIconOf(kind);
              const content = rollLabel(nodesOf(action.label, scope, sheet.modifiers));
              return (
                <button
                  key={action.hook}
                  type="button"
                  className={action.className ?? "cc-roll-die"}
                  data-action={action.hook}
                  data-roll-kind={kind || undefined}
                  disabled={!sheet.editable}
                  title={action.title ? textOf(action.title, scope, sheet.modifiers) : undefined}
                  onClick={(event) => sheet.act(action.action, { shift: event.shiftKey })}
                  {...actionDrag(action.action, sheet.record.id, "", sheet.editable)}
                >
                  {icon ? <Icon name={icon} size={13} /> : null}
                  <span>{content}</span>
                </button>
              );
            })}
        </span>
      ) : null}
    </div>
  );
}
function FieldWithWord({ field, scope }: { field: NonNullable<BoxSpec["fields"]>[number]; scope: Scope }) {
  return (
    <>
      {field.before ? `${field.before} ` : null}
      <FieldView spec={field} scope={scope} />{" "}
    </>
  );
}

// A list of the record's id-* rows (FG's windowlist): a leading select or check, the name and
// its details, the row's buttons, drop it; a line to add one; a sheet-wide choice its buttons read.
// Containers on the inventory (the GM asked for better than FG's typed location): a backpack, sack or
// bag of holding takes an item dragged onto it; an item in one says so (x takes it out); a container is
// dropped or picked up in one click, its contents with it (their weight follows, bookkeeping.mjs).
// An inventory row dragged ("<character id>|<row key>"): into a container, or into the party's stash.
export const INVENTORY_DRAG = "application/x-kraken-inventory";
// An item dragged out of the party's stash (its stash id): onto a character's inventory, it is theirs.
export const STASH_DRAG = "application/x-kraken-stash";
const containerOf = (item: Row) => Number(item.capacity) > 0 || CONTAINERS.some((kind: { match: string }) => new RegExp(kind.match, "i").test(String(item.name ?? "")));

function List({ spec, formats }: { spec: Extract<Part, { part: "list" }>; formats: Record<string, Format> }) {
  const sheet = useSheet();
  const { editable, modifiers } = sheet;
  // Only where the game's host takes an item's location (its manifest's edit whitelist).
  const packs = spec.path === "inventorylist" && (rulesetFor(sheet.session.ruleset ?? "").edit?.string ?? []).includes("inventorylist.*.location");
  // Packed items under their container, a container in another under that one (depth: how deep).
  const tree = packs ? (packedOrder(rulesetFor(sheet.session.ruleset ?? "").bookkeeping ?? null, sheet.data) as [string, Row, number][]) : [];
  const depthOf = new Map(tree.map(([key, , depth], index) => [key, { depth, index }]));
  const listed = rows(at(sheet.data, spec.path));
  const items = packs ? [...listed].sort((a, b) => (depthOf.get(a[0])?.index ?? 0) - (depthOf.get(b[0])?.index ?? 0)) : listed;
  // Would packing this row in that container put it inside itself or inside what it holds?
  const loops = (key: string, bag: string) => bag.trim().toLowerCase() === String((listed.find(([other]) => other === key)?.[1] ?? {}).name ?? "").trim().toLowerCase() || Boolean(packingLoop(sheet.data, [{ path: `inventorylist.${key}.location`, value: bag }]));
  const [over, setOver] = useState("");
  const modifier = spec.modifier ? <ModifierView spec={spec.modifier} /> : null;
  // The containers on this list (backpacks, sacks...), for an item's Put in.
  const bagNames = packs ? items.filter(([, item]) => containerOf(item)).map(([, item]) => String(item.name ?? "").trim()).filter(Boolean) : [];
  return (
    <>
      {spec.label ? <h4>{spec.label}</h4> : null}
      {modifier && spec.modifier?.place === "top" ? modifier : null}
      <ul
        className={`${spec.className ?? "five-items"}${spec.head && items.length ? " has-head" : ""}`}
        {...(spec.count ? { [`data-${spec.count}`]: items.length } : {})}
        {...(spec.path === "inventorylist" && editable
          ? {
              onDragOver: (event: React.DragEvent) => {
                if (event.dataTransfer.types.includes(STASH_DRAG)) event.preventDefault();
              },
              onDrop: (event: React.DragEvent) => {
                const id = event.dataTransfer.getData(STASH_DRAG);
                if (!id) return;
                event.preventDefault();
                event.stopPropagation();
                sheet.session.partyStash({ action: "take", id, character: sheet.record.id });
              },
            }
          : {})}
      >
        {spec.head && items.length ? (
          <li className={`cc-list-head${spec.head.actions?.length ? " has-action-heads" : ""}`} aria-hidden="true">
            {spec.select ? <small className="h-select">{spec.head.select ?? ""}</small> : null}
            {(spec.fields ?? []).map((field, index) => (
              <small key={field.path} className={`h-field${field.kind === "grip" ? " h-grip" : ""}`}>
                {spec.head?.fields?.[index] ?? ""}
              </small>
            ))}
            <small className="h-name">{spec.head.name}</small>
            {spec.head.actions?.length ? (
              <span className="h-actions">
                {spec.head.actions.map((label) => (
                  <small key={label} className="h-action">
                    {label}
                  </small>
                ))}
              </span>
            ) : null}
            {spec.head.end ? <small className="h-end">{spec.head.end}</small> : null}
          </li>
        ) : null}
        {items.map(([key, item]) => {
          const scope: Scope = { row: item, extra: { key }, data: sheet.data };
          const name = String(at(item, spec.name.path) ?? spec.name.else ?? "");
          // A row's details read the row alone (as an FG list item's fields): an item with no "ac" never shows the character's.
          const own: Scope = { row: item, extra: { key }, data: {} };
          const details = (spec.details ?? []).filter((detail) => holds(detail.when, own, sheet)).map((detail) => (detail.format ? (formats[detail.format]?.(item) ?? "") : fill(detail.text ?? "", own))).filter(Boolean);
          const title = spec.name.title?.map((path) => String(at(item, path) ?? "")).find(Boolean) ?? (spec.name.title ? "" : undefined);
          const words = (
            <>
              {spec.name.bold ? <b>{name}</b> : name}
              {spec.name.after !== undefined ? textOf(spec.name.after, own, modifiers) : null}
              {/* A list with details always has their line (empty or not), as every list on the hand-made sheets did, unless hideEmpty. */}
              {spec.small ? (
                <>
                  {" "}
                  <small className="hint">{nodesOf(spec.small, own, modifiers)}</small>
                </>
              ) : spec.details && spec.hideEmpty && !details.length ? (
                <> </>
              ) : spec.details ? (
                <>
                  {" "}
                  <small className="hint">{details.join(spec.sep ?? " · ")}</small>
                </>
              ) : null}
            </>
          );
          // Small words after the name or after the buttons (2E's "(nonproficient)", 3.5E's critical range).
          const smalls = (place: "name" | "end") =>
            (spec.smalls ?? [])
              .filter((item) => item.place === place && holds(item.when, scope, sheet))
              .map((item, index) => (
                <small key={`${place}-${index}`} className="hint" title={item.title} {...(item.attr ? { [`data-${item.attr.name}`]: item.attr.value } : {})}>
                  {nodesOf(item.text, scope, modifiers)}
                </small>
              ));
          const container = packs && containerOf(item);
          const inside = packs ? String(item.location ?? "").trim() : "";
          // Carried unless it says otherwise (FG's carried: 0 not carried, 1 carried, 2 equipped).
          const held = item.carried === undefined || item.carried === "" ? 1 : num(item.carried);
          const bag = spec.path === "inventorylist" && editable
            ? {
                draggable: true,
                onDragStart: (event: React.DragEvent) => {
                  if ((event.target as HTMLElement).closest?.("button, input, select")) return;
                  event.dataTransfer.setData(INVENTORY_DRAG, `${sheet.record.id}|${key}`);
                  event.dataTransfer.effectAllowed = "move";
                },
                ...(packs && container
                  ? {
                      onDragOver: (event: React.DragEvent) => {
                        if (!event.dataTransfer.types.includes(INVENTORY_DRAG)) return;
                        event.preventDefault();
                        setOver(key);
                      },
                      onDragLeave: () => setOver(""),
                      onDrop: (event: React.DragEvent) => {
                        setOver("");
                        const [record, moved] = event.dataTransfer.getData(INVENTORY_DRAG).split("|");
                        if (record !== sheet.record.id || !moved || moved === key || loops(moved, name)) return;
                        event.preventDefault();
                        event.stopPropagation();
                        sheet.change(`${spec.path}.${moved}.location`, name);
                      },
                    }
                  : {}),
              }
            : {};
          const droppedWeapon = spec.path === "attacks" && item.hands !== undefined && num(item.hands) === 0;
          return (
            <li key={key} {...(spec.hook ? { [`data-${spec.hook}`]: key } : {})} {...bag} {...(inside ? { style: { "--depth": Math.max(1, depthOf.get(key)?.depth ?? 1) } as React.CSSProperties, "data-depth": Math.max(1, depthOf.get(key)?.depth ?? 1) } : {})} className={[container ? "is-container" : "", over === key ? "drop-over" : "", inside ? "in-container" : "", droppedWeapon ? "is-dropped" : ""].filter(Boolean).join(" ") || undefined} {...(container ? { "data-container": name } : {})}>
              {spec.select ? <FieldView spec={spec.select} scope={scope} base={`${spec.path}.${key}`} /> : null}
              {(spec.fields ?? [])
                .filter((field) => holds(field.when, own, sheet))
                .map((field) => (
                  <FieldView key={field.path} spec={field} scope={scope} base={`${spec.path}.${key}`} />
                ))}
              {spec.path === "inventorylist" && typeof item.picture === "string" && item.picture ? <img className="item-thumb" src={sheet.session.recordArtUrl(sheet.record.id, "portrait", key)} alt="" loading="lazy" draggable={false} onError={(event) => (event.currentTarget.style.display = "none")} /> : null}
              {spec.check ? (
                <label className="cc-inline">
                  <FieldView spec={spec.check} scope={scope} base={`${spec.path}.${key}`} /> {words}
                </label>
              ) : spec.name.flat ? (
                <span className="cc-row-name">{words}</span>
              ) : (
                <span className="cc-row-name" title={title}>{words}</span>
              )}
              {droppedWeapon ? <small className="cc-dropped-tag">Dropped</small> : null}
              {smalls("name")}
              <span className="cc-row-actions">
                {(spec.rowActions ?? [])
                  .filter((action) => holds(action.when, scope, sheet))
                  .map((action) => {
                    const kind = rollKindOf(action.hook, action.action);
                    const icon = rollIconOf(kind);
                    return (
                      <button
                        key={action.hook}
                        type="button"
                        className={action.className}
                        data-action={action.hook}
                        data-roll-kind={kind || undefined}
                        disabled={!editable || droppedWeapon}
                        title={droppedWeapon ? "Dropped — click Pick up to use this weapon again" : action.title ? textOf(action.title, scope, modifiers) : undefined}
                        onClick={(event) => sheet.act(action.action, { key, shift: event.shiftKey })}
                        {...actionDrag(action.action, sheet.record.id, key, editable && !droppedWeapon)}
                      >
                        {icon ? <Icon name={icon} size={13} /> : null}
                        <span>{rollLabel(nodesOf(action.label, scope, modifiers))}</span>
                      </button>
                    );
                  })}
              </span>
              {smalls("end")}
              {inside ? (
                <span className="in-bag" data-in-container={inside} title={`In the ${inside}`}>
                  in {inside}
                  {editable ? (
                    <button type="button" className="ghost" aria-label={`Take ${name} out of the ${inside}`} onClick={() => sheet.change(`${spec.path}.${key}.location`, "")}>
                      ×
                    </button>
                  ) : null}
                </span>
              ) : null}
              {packs && editable && !inside && bagNames.some((bag) => !loops(key, bag)) ? (
                // Put in a container (as dragging it onto one): it goes where the container goes.
                <select className="cc-field put-in" aria-label={`Put ${name} in a container`} title="Put it in a container: dropped and picked up with it" value="" data-action="put-in" onChange={(event) => event.target.value && sheet.change(`${spec.path}.${key}.location`, event.target.value)}>
                  <option value="">Put in…</option>
                  {bagNames.filter((bag) => !loops(key, bag)).map((bag) => (
                    <option key={bag} value={bag}>
                      {bag}
                    </option>
                  ))}
                </select>
              ) : null}
              {container && editable ? (
                <button type="button" className="ghost bag-toggle" data-action={held > 0 ? "container-drop" : "container-pickup"} title={held > 0 ? `Drop the ${name}: what is packed in it is dropped with it` : `Pick the ${name} up again, and what is packed in it`} onClick={() => sheet.change(`${spec.path}.${key}.carried`, held > 0 ? 0 : 1)}>
                  <Icon name={held > 0 ? "leave" : "hand"} size={13} /> {held > 0 ? "Drop" : "Pick up"}
                </button>
              ) : null}
              {editable && spec.remove ? (
                <button type="button" className="ghost" title={spec.remove.title} aria-label={textOf(spec.remove.aria, scope, modifiers)} onClick={() => (spec.remove?.action ? sheet.act(spec.remove.action, { key }) : sheet.change(`${spec.path}.${key}`, null))}>
                  ×
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {spec.empty && items.length === 0 ? <p className="hint">{spec.empty}</p> : null}
      {editable && spec.add ? (
        <AddLine add={spec.add} before={spec.modifier?.place === "bottom" ? modifier : null} />
      ) : null}
    </>
  );
}
function AddLine({ add, before }: { add: NonNullable<Extract<Part, { part: "list" }>["add"]>; before: React.ReactNode }) {
  const sheet = useSheet();
  const line = (
    <label className={before ? "cc-labelled grow" : "cc-labelled"}>
      <Field value="" editable={sheet.editable} label={add.label} onSave={(value) => value.trim() && sheet.act(add.action, { value })} />
      <small>{add.note}</small>
    </label>
  );
  return before ? (
    <p className="cc-inline">
      {before}
      {line}
    </p>
  ) : (
    line
  );
}
function ModifierView({ spec }: { spec: NonNullable<Extract<Part, { part: "list" }>["modifier"]> }) {
  const sheet = useSheet();
  const value = sheet.modifiers[spec.key];
  return spec.kind === "check" ? (
    <label className="cc-inline" title={spec.title}>
      <input type="checkbox" checked={Boolean(value)} onChange={(event) => sheet.setModifier(spec.key, event.target.checked)} /> {spec.label}
    </label>
  ) : (
    <label className="cc-inline" title={spec.title}>
      <select className="cc-field" aria-label={spec.label} value={String(value ?? "")} onChange={(event) => sheet.setModifier(spec.key, event.target.value)}>
        {(spec.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

// The strip over every tab (FG's level and experience line): the level and its level-up (the owner once the
// experience is there, the GM any time), a level per class, the experience, values, the next roll's DC or modifier.
function Strip({ spec }: { spec: Extract<Part, { part: "strip" }> }) {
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
            return (
              <span key={index} className="cc-inline" title={item.hint ? fill(item.hint, scope) : undefined}>
                <b>Level</b> <span className="cc-num" data-stat="level">{level}</span>
                {editable && (ready(item.exp, item.next) || gm) && level < Number(item.max) ? (
                  <button type="button" className="cc-levelup" data-action="level-up" title={textOf(item.title, scope, modifiers)} onClick={() => levelUpWith(session, record.id)}>
                    <Icon name="add" size={14} />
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
                        <button type="button" className="cc-levelup" data-action="level-up" data-level-class={name} title={textOf(item.buttonTitle, scope, modifiers)} onClick={() => levelUpWith(session, record.id, name)}>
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
              <span key={index} className="cc-inline">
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

// FG's currency values: what the coins are worth in the first coin, when the GM gave values.
function CoinWorth({ coins }: { coins: { name: string; amount: number }[] }) {
  const sheet = useSheet();
  const options = sheet.session.options;
  const worth = coinWorth(coins, options.currencyInfo);
  const first = (options.currencies?.length ? options.currencies : rulesetFor(sheet.session.ruleset ?? "").party?.currency)?.[0] ?? "";
  return worth === null ? null : (
    <span className="hint coin-worth" data-coin-worth={worth}>
      Worth {worth} {first}
    </span>
  );
}

// The coins (FG's coin list): an amount to type per coin.
function Coins({ spec }: { spec: Extract<Part, { part: "coins" }> }) {
  const sheet = useSheet();
  const coins = rows(at(sheet.data, spec.path));
  const none = spec.none && !coins.some(([, coin]) => new RegExp(spec.none?.unless ?? "", "i").test(String(coin.name ?? spec.none?.unless)));
  // FG's own currency rows (gems, trade bars, a country's coin): named, counted, taken out again.
  const add = () => {
    const next = coins.reduce((most, [key]) => Math.max(most, Number(key.replace(/\D/g, "")) || 0), 0) + 1;
    const key = `id-${String(next).padStart(5, "0")}`;
    sheet.change(`${spec.path}.${key}.name`, "New coin");
    sheet.change(`${spec.path}.${key}.custom`, 1);
  };
  return (
    <div className={spec.className ?? "five-coins"}>
      {coins.map(([key, coin]) =>
        spec.add && num(coin.custom) ? (
          <span key={key} className="cc-inline coin-own" data-coin-own={String(coin.name ?? "")}>
            <Field value={num(coin.amount)} number editable={sheet.editable} label={`${String(coin.name ?? "Coin")} amount`} onSave={(value) => sheet.change(`${spec.path}.${key}.amount`, Number(value) || 0)} />
            <Field value={String(coin.name ?? "")} editable={sheet.editable} label="Its name" onSave={(value) => sheet.change(`${spec.path}.${key}.name`, String(value).slice(0, 30))} />
            {sheet.editable ? (
              <button type="button" className="ghost icon-button" title={`Take ${String(coin.name ?? "it")} out`} aria-label={`Take ${String(coin.name ?? "it")} out`} onClick={() => sheet.change(`${spec.path}.${key}`, null)}>
                ×
              </button>
            ) : null}
          </span>
        ) : (
          <CoinLine key={key} spec={spec} coin={coin} at={`${spec.path}.${key}.amount`} />
        ),
      )}
      {none ? <span className="hint">{spec.none?.text}</span> : null}
      <CoinWorth coins={coins.map(([, coin]) => ({ name: String(coin.name ?? ""), amount: num(coin.amount) }))} />
      {spec.add && sheet.editable ? (
        <button type="button" className="ghost" data-action="coin-add" title="Another currency (gems, trade bars, a country's coin)" onClick={add}>
          + Coin
        </button>
      ) : null}
    </div>
  );
}

// One coin: its amount and its word (the coin's name, or the game's fixed word), the word after the field or before it.
function CoinLine({ spec, coin, at: path }: { spec: Extract<Part, { part: "coins" }>; coin: Row; at: string }) {
  const sheet = useSheet();
  const field = <Field value={num(coin.amount)} number editable={sheet.editable} label={spec.aria ? textOf(spec.aria, { row: coin, data: sheet.data }, sheet.modifiers) : `${String(coin.name ?? "GP")} coins`} onSave={(value) => sheet.change(path, Number(value) || 0)} />;
  const word = spec.word ?? (spec.upper ? String(coin.name).toUpperCase() : String(coin.name ?? "gp").toLowerCase());
  return spec.before ? (
    <label className="cc-inline">
      {`${word} `}
      {field}
    </label>
  ) : spec.word ? (
    // A fixed word is one text node with its space (as "<Field /> credits" wrote it).
    <label className="cc-inline">
      {field}
      {` ${word}`}
    </label>
  ) : (
    <label className="cc-inline">
      {field} {word}
    </label>
  );
}

// Load (Cairn's slots): what is used of what there is, and its breakdown.
function Load({ spec }: { spec: Extract<Part, { part: "load" }> }) {
  const sheet = useSheet();
  const used = num(at(sheet.data, spec.used));
  return (
    <p className="cc-inline" {...{ [`data-${spec.hook}`]: used }}>
      <b>
        Slots {used} / {spec.total}
      </b>
      <small className="hint">{fill(spec.text, { data: sheet.data })}</small>
    </p>
  );
}
