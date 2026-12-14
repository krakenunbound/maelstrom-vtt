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
    case "rating":
      return <RatingPart spec={spec} />;
    case "clock":
      return <ClockPart spec={spec} />;
    case "custom": {
      const Custom = custom[spec.component];
      return Custom ? <Custom props={spec.props} /> : null;
    }
    case "supplies":
      return <Supplies />;
  }
}

// Interactive dot-rating bar (0..max pips): clicking a dot sets that rating (clicking the current highest dot steps down by 1).
function RatingPart({ spec }: { spec: Extract<Part, { part: "rating" }> }) {
  const sheet = useSheet();
  const max = Math.max(1, Math.min(12, spec.max ?? 5));
  const min = Math.max(0, spec.min ?? 0);
  const current = Math.max(min, Math.min(max, num(at(sheet.data, spec.path))));
  const scope: Scope = { data: sheet.data };
  return (
    <div className={spec.className ? `pack-rating ${spec.className}` : "pack-rating"} data-rating={spec.hook ?? spec.path} data-rating-value={current} role="group" aria-label={spec.label ?? spec.path}>
      {spec.label ? <span className="pack-rating-label">{spec.label}</span> : null}
      <span className="pack-rating-pips">
        {Array.from({ length: max }, (_, idx) => {
          const pip = idx + 1;
          const filled = pip <= current;
          const next = filled && pip === current ? Math.max(min, pip - 1) : pip;
          return (
            <button
              key={pip}
              type="button"
              className={filled ? "pack-pip filled" : "pack-pip"}
              disabled={!sheet.editable}
              aria-label={`${spec.label ?? spec.path} ${pip} of ${max}`}
              aria-pressed={filled}
              onClick={() => sheet.change(spec.path, next)}
            />
          );
        })}
      </span>
      {spec.note ? <small className="hint">{textOf(spec.note, scope, sheet.modifiers)}</small> : null}
    </div>
  );
}

// Interactive segmented progress clock (4/6/8/10/12 wedges): click increments (+1, wraps to 0), right-click decrements (-1).
function ClockPart({ spec }: { spec: Extract<Part, { part: "clock" }> }) {
  const sheet = useSheet();
  const segments = Math.max(2, Math.min(12, spec.segments ?? 6));
  const current = Math.max(0, Math.min(segments, num(at(sheet.data, spec.path))));
  const scope: Scope = { data: sheet.data };
  const r = 20;
  const cx = 24;
  const cy = 24;
  const step = (value: number) => {
    if (!sheet.editable) return;
    sheet.change(spec.path, value);
  };
  const wedge = (index: number) => {
    const a0 = (index / segments) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((index + 1) / segments) * Math.PI * 2 - Math.PI / 2;
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
  };
  return (
    <div className={spec.className ? `pack-clock ${spec.className}` : "pack-clock"} data-clock={spec.hook ?? spec.path} data-clock-value={current}>
      <button
        type="button"
        className="pack-clock-btn"
        disabled={!sheet.editable}
        aria-label={`${spec.label ?? spec.path}: ${current} of ${segments}`}
        title={sheet.editable ? "Click to advance clock, right-click to step back" : `${current}/${segments}`}
        onClick={() => step(current >= segments ? 0 : current + 1)}
        onContextMenu={(event) => {
          event.preventDefault();
          step(current <= 0 ? segments : current - 1);
        }}
      >
        <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
          {Array.from({ length: segments }, (_, i) => (
            <path key={i} d={wedge(i)} className={i < current ? "pack-clock-wedge filled" : "pack-clock-wedge"} style={i < current && spec.color ? { fill: spec.color } : undefined} />
          ))}
          <circle cx={cx} cy={cy} r={r} className="pack-clock-ring" />
        </svg>
      </button>
      <span className="pack-clock-meta">
        {spec.label ? <b>{spec.label}</b> : null}
        <small>{current}/{segments}</small>
        {spec.note ? <small className="hint">{textOf(spec.note, scope, sheet.modifiers)}</small> : null}
      </span>
    </div>
  );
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
