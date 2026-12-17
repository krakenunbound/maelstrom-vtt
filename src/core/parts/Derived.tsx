import { Fragment, useState } from "react";
import type { BoxSpec, Part, Path } from "../../../shared/rulesets/types";
import { Icon } from "../../ui/icons";
import { at, fill, holds, nodesOf, num, signed, textOf, useSheet, type Scope } from "../sheet/context";
import { FieldView } from "./FieldView";
import { actionDrag, StepButton, rollKindOf, rollIconOf, rollLabel } from "./RollButton";
import type { CustomPart } from "./Parts";

// Big derived boxes (HP, Armor, Fatigue): a number from the host's derive(), small fields beside it, + and -.
export function Derived({ spec, custom }: { spec: Extract<Part, { part: "derived" }>; custom: Record<string, CustomPart> }) {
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
  const baseShown = box.show === "remaining" ? value + (box.plus ? num(at(sheet.data, box.plus)) : 0) - num(at(sheet.data, box.minus ?? "")) : value;
  // Reflect active Combat Tracker AC effects (e.g., Mage Armor, Shield, Shield of Faith, Barkskin) directly on the AC shield.
  const ctAc = box.hook === "ac" ? sheet.session.combat?.entries?.find((e) => e.recordId === sheet.record.id)?.ac : undefined;
  const acBuffed = typeof ctAc === "number" && Number.isFinite(ctAc) && ctAc !== baseShown;
  const shown = acBuffed ? ctAc : baseShown;
  const warn = box.warn && (box.warn.atZero ? shown <= 0 : holds(box.warn.when, scope, sheet));
  const hook = box.hook ? { "data-stat": box.hook, ...(acBuffed ? { "data-base-ac": baseShown } : {}) } : {};
  const boxTitle = acBuffed
    ? `Effective AC ${shown} (base ${baseShown}, modified by active effects)`
    : box.title
      ? textOf(box.title, scope, sheet.modifiers)
      : undefined;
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
    <div className="five-big" title={boxTitle} {...(box.attr ? { [`data-${box.attr.name}`]: box.attr.value } : {})}>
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
