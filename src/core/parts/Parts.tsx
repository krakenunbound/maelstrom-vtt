import type { ComponentType } from "react";
import type { Part } from "../../../shared/rulesets/types";
import { at, fill, holds, nodesOf, num, rows, textOf, useSheet, type Format, type Row, type Scope } from "../sheet/context";
import { LabelledField } from "./FieldView";
import { Supplies } from "../../bookkeeping/Supplies";
import { StepButton } from "./RollButton";
import { StatBlock } from "./Stats";
import { Links } from "./RecordLinks";
import { Skills } from "./Skills";
import { Derived } from "./Derived";
import { List } from "./List";
import { Strip } from "./Strip";
import { Coins } from "./Coins";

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
