import type { FieldSpec } from "../../../shared/rulesets/types";
import { Icon } from "../../ui/icons";
import { Field } from "../fields/Field";
import { at, fill, nodesOf, num, rows, textOf, useSheet, type Scope } from "../sheet/context";

// One field of a manifest (FG's stringfield / numberfield / combobox, bound to
// a path): shown, typed into, picked or ticked. An edit goes to the host's
// whitelist (session.editCharacter); a field with an action sends that instead.
export function FieldView({ spec, scope, base = "" }: { spec: FieldSpec; scope: Scope; base?: string }) {
  const sheet = useSheet();
  const { editable, change, act, modifiers } = sheet;
  const path = base ? `${base}.${spec.path}` : spec.path;
  const raw = at(scope.row ?? scope.data, spec.path);
  const value = raw === undefined || raw === null || raw === "" || (spec.zeroIsEmpty && num(raw) === 0) ? spec.default : raw;
  const label = textOf(spec.label, scope, modifiers);
  const title = spec.title ? textOf(spec.title, scope, modifiers) : undefined;
  // Who types: the owner and the GM, the GM only (edit: "gm"), or no one.
  const typing = spec.edit === "gm" ? sheet.gm : editable && spec.edit !== "never";
  const save = (next: unknown) => (spec.action ? act(spec.action, { key: scope.extra?.key === undefined ? undefined : String(scope.extra.key), value: next }) : change(path, next));
  switch (spec.kind) {
    case "number":
      // A viewer who may not type sees a number box (a skill's level), where the sheet says so.
      if (spec.locked === "num" && !typing) return <span className="cc-num">{num(value)}</span>;
      return <Field value={num(value)} number editable={typing} label={label} onSave={(text) => save(Number(text) || 0)} />;
    case "text":
      return <Field value={String(value ?? "")} editable={typing} label={label} className={spec.fieldClass} onSave={(text) => save(text)} />;
    case "textarea":
      return <Field value={spec.lines ? (Array.isArray(value) ? value.map(String).join("\n") : "") : spec.plain ? String(value ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : String(value ?? "")} area editable={typing} label={label} className={spec.fieldClass} onSave={(text) => save(text)} />;
    case "select":
      return (
        <select className="cc-field" value={spec.number ? num(value) : String(value ?? "")} disabled={!typing} aria-label={label} title={title} onChange={(event) => save(spec.number ? Number(event.target.value) : event.target.value)}>
          {(spec.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    case "check":
      return <input type="checkbox" checked={Boolean(num(value))} disabled={!typing} aria-label={label} title={title} onChange={(event) => save(spec.action ? event.target.checked : event.target.checked ? 1 : 0)} />;
    case "stepper": {
      const current = num(value);
      const step = spec.step && spec.step > 0 ? spec.step : 1;
      const min = spec.min ?? -Infinity;
      const max = spec.max ?? Infinity;
      return (
        <span className="cc-stepper" data-stepper={spec.hook ?? spec.path} title={title}>
          <button type="button" className="cc-stepper-btn" disabled={!typing || current - step < min} aria-label={`Decrease ${label}`} onClick={() => save(Math.max(min, current - step))}>
            −
          </button>
          <span className="cc-stepper-val" aria-label={label}>{current}</span>
          <button type="button" className="cc-stepper-btn" disabled={!typing || current + step > max} aria-label={`Increase ${label}`} onClick={() => save(Math.min(max, current + step))}>
            +
          </button>
        </span>
      );
    }
    case "step-die": {
      const steps = (spec.steps?.length ? spec.steps : ["d4", "d6", "d8", "d10", "d12"]).map(String);
      const curStr = String(value ?? steps[0] ?? "d4");
      const idx = Math.max(0, steps.findIndex((s) => s.toLowerCase() === curStr.toLowerCase()));
      const shown = steps[idx] ?? curStr;
      return (
        <span className="cc-step-die" data-step-die={spec.hook ?? spec.path} title={title}>
          <button type="button" className="cc-stepper-btn" disabled={!typing || idx <= 0} aria-label={`Step down ${label}`} onClick={() => save(steps[Math.max(0, idx - 1)])}>
            ‹
          </button>
          <span className="cc-step-die-val" aria-label={label}>{shown}</span>
          <button type="button" className="cc-stepper-btn" disabled={!typing || idx >= steps.length - 1} aria-label={`Step up ${label}`} onClick={() => save(steps[Math.min(steps.length - 1, idx + 1)])}>
            ›
          </button>
        </span>
      );
    }
    case "grip": {
      // Iconic weapon grip toggle (1H / 2H / Off-hand) + optional 1-click Drop / Pick up right on the Combat tab.
      const choices = (spec.options ?? [
        { value: "1", label: "1H" },
        { value: "2", label: "2H" },
      ]).map((opt) => ({ value: Number(opt.value), label: opt.label }));
      const rawNum = raw === undefined || raw === null || raw === "" ? (choices[0]?.value ?? 1) : num(raw);
      const dropped = Boolean(spec.allowDrop) && rawNum === 0;
      const currentIdx = Math.max(0, choices.findIndex((c) => c.value === rawNum));
      const active = choices[currentIdx] ?? { value: 1, label: "1H" };
      const next = dropped ? (choices[0] ?? { value: 1, label: "1H" }) : (choices[(currentIdx + 1) % choices.length] ?? active);
      const iconName = dropped ? "hand-1" : active.value === 2 ? "hand-2" : active.value === 3 ? "hand-off" : "hand-1";
      const badge = dropped ? "Pick up" : active.value === 2 ? "2H" : active.value === 3 ? "Off" : "1H";
      const fullLabel = dropped ? "Dropped — click to pick up (1-handed)" : `${active.label} — click to switch to ${next.label}`;
      return (
        <span className={`cc-grip-group${dropped ? " is-dropped" : ""}`}>
          <button
            type="button"
            className="cc-grip-btn"
            data-grip={dropped ? "dropped" : String(active.value)}
            disabled={!typing}
            aria-label={`${label}: ${dropped ? "Dropped" : active.label}`}
            title={title ? `${fullLabel} (${title})` : fullLabel}
            onClick={() => save(next.value)}
          >
            <Icon name={iconName} size={14} />
            <span>{badge}</span>
          </button>
          {spec.allowDrop && !dropped && typing ? (
            <button
              type="button"
              className="cc-drop-btn"
              data-action="weapon-drop"
              aria-label={`Drop ${label}`}
              title="Drop weapon (stays here dimmed so you can pick it back up in one click)"
              onClick={() => save(0)}
            >
              <Icon name="hand-drop" size={13} />
            </button>
          ) : null}
        </span>
      );
    }
    default: {
      // Shown only (readonly, or no kind): the value, with its hook and its colour.
      const attrs: Record<string, string> = {};
      if (spec.hook) attrs["data-stat"] = spec.hook;
      if (spec.attr) attrs[spec.attr] = String(value ?? "");
      const shown = spec.format
        ? (sheet.formats[spec.format]?.(scope.data, undefined, scope.data) ?? "")
        : spec.join
          ? rows(raw).map(([, row]) => fill(spec.join?.item ?? "", { row, data: {} })).join(spec.join.sep)
          : Array.isArray(spec.show)
            ? nodesOf(spec.show, scope, modifiers)
            : spec.show
            ? textOf(spec.show, scope, modifiers)
            : fill(`{${spec.path}}`, scope) || String(value ?? "");
      return (
        <span className={spec.className ? `cc-value ${spec.className}` : "cc-value"} title={title} style={spec.color ? { color: textOf(spec.color, scope, modifiers) } : undefined} {...attrs}>
          {shown}
        </span>
      );
    }
  }
}

// A field in its labelled box (FG's label under the field), unless it is bare.
export function LabelledField({ spec, scope, base, className = "cc-labelled" }: { spec: FieldSpec; scope: Scope; base?: string; className?: string }) {
  const { modifiers } = useSheet();
  if (spec.bare) return <FieldView spec={spec} scope={scope} base={base} />;
  return (
    <label className={spec.box?.className ? `${className} ${spec.box.className}` : className} {...boxAttrs(spec, scope, modifiers)}>
      <FieldView spec={spec} scope={scope} base={base} />
      <small>{noteOf(spec, scope, modifiers)}</small>
    </label>
  );
}
// The words under a labelled field: its note (a list: one text node each), else its label.
export function noteOf(spec: FieldSpec, scope: Scope, modifiers: Record<string, unknown>) {
  if (Array.isArray(spec.note)) return nodesOf(spec.note, scope, modifiers);
  return spec.note ?? textOf(spec.label, scope, modifiers);
}
// The labelled box's title and data-* (box.title, box.attr), none when the field gives none.
export function boxAttrs(spec: FieldSpec, scope: Scope, modifiers: Record<string, unknown>): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (spec.box?.title !== undefined) attrs.title = textOf(spec.box.title, scope, modifiers);
  if (spec.box?.attr) attrs[`data-${spec.box.attr.name}`] = textOf(spec.box.attr.value, scope, modifiers);
  return attrs;
}
