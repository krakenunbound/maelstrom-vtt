import type { RollSpec, StepSpec } from "../../../shared/rulesets/types";
import { Icon } from "../../ui/icons";
import { fill, holds, nodesOf, textOf, useSheet, type Scope } from "../sheet/context";
import { ACTION_DRAG } from "../../effects/drops";

// An attack or damage button drags onto a creature (FG's drag of a sheet's action onto a
// token or tracker row): there it is rolled against that creature alone (src/effects/drops.ts).
export function actionDrag(call: unknown, recordId: string, key: string, editable: boolean) {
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

// A button that sends an action (rest, a growth roll, + and - on a count).
export function StepButton({ spec, scope }: { spec: StepSpec; scope?: Scope }) {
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
export function rollKindOf(hook: string | undefined, action: unknown): RollKind {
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
export function rollIconOf(kind: RollKind): string | null {
  if (kind === "init") return "bolt";
  if (kind === "attack" || kind === "full-attack") return "sword";
  if (kind === "damage") return "damage";
  if (kind === "save") return "shield";
  if (kind === "cast") return "wand";
  return null;
}

export function RollButton({ roll, scope, className: base }: { roll: RollSpec; scope: Scope; className?: string }) {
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
export function rollLabel(text: string | string[]) {
  return text === "Roll" || text === "d20" ? <Icon name="d20" size={16} title="Roll" /> : text;
}
