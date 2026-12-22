import type { ChatLine, DamageCard, RollResult, Session } from "../../session/useSession";
import { FATE_SIDES, fateFace, type DiceLook } from "../../dice/diceStore";
import { ladder } from "../../../shared/fate/rules.mjs";
import { DieShape } from "../icons";

// Strip outcome/verdict tags from a roll's label while its 3D dice are still bouncing
// so the chat card never spoils HIT/MISS/CRITICAL/SAVED/FAILED/totals before the dice settle.
function pendingRollLabel(label: string): string {
  return label
    .replace(
      /\s*\[(CRITICAL(?:\s+HIT)?|AUTOMATIC\s+(?:HIT|MISS)|HIT|MISS|SAVED?|FAILED?|SUCCESS|FAILURE|SUCCEED|STYLE|STANDS|BREAKS|FLEES|NATURAL\s+\d+|CONVERTED\s+TO\s+CRIT|DAMAGE\s+\d[^[\]]*|ARMOU?R\s+\d[^[\]]*|FUMBLE|BOTCH|HALF|RESISTED|PASSED)\b[^[\]]*\]/gi,
      "",
    )
    .replace(/\s*:\s*(CRITICAL(?:\s+HIT)?|AUTOMATIC\s+(?:HIT|MISS)|HIT|MISS|SAVED?|FAILED?|SUCCESS|FAILURE)\b.*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// A roll as FG shows it in chat: what it was for, each die (dropped dice
// faded), the modifier, and the total. While its dice are still rolling on
// the table it shows only what was rolled (with verdicts & totals hidden).
// The dice on a card wear the roller's set (the look the roll carries).
export function RollCard({ roll: given, pending = false }: { roll: RollResult; pending?: boolean }) {
  // A roll with no dice listed (a one-row table's, a "d1"; or one saved before rolls carried their dice) is drawn
  // as its total alone, never a broken card that takes the window with it.
  const roll = Array.isArray(given.terms) ? given : { ...given, terms: [] };
  const look = (roll as { look?: DiceLook }).look;
  const hasTableBody = Boolean(roll.tableText || roll.tableColumns?.length);
  const tableHeader = roll.tableName ? `[TABLE] ${roll.tableName}` : roll.label;
  if (pending) {
    const cleanLabel = hasTableBody ? tableHeader : roll.label ? pendingRollLabel(roll.label) : "";
    return (
      <span className="roll-card rolling" data-rolling="true">
        {cleanLabel ? <span className="roll-label">{cleanLabel}</span> : null}
        <span className="roll-dice">
          {roll.terms.flatMap((term, index) =>
            term.kind === "dice"
              ? term.rolls.map((_, die) => (
                  <span key={`${index}-${die}`} className="die spinning">
                    <DieShape sides={(term as { fate?: boolean }).fate ? 6 : term.sides} size={28} label="" look={look} />
                  </span>
                ))
              : [],
          )}
        </span>
        <span className="roll-formula">{roll.formula}</span>
        <span className="roll-pending-tag" aria-label="Rolling">…</span>
      </span>
    );
  }
  const fate = roll.terms.some((term) => term.kind === "dice" && (term as { fate?: boolean }).fate);
  const shownTotal = roll.displayTotal !== undefined ? roll.displayTotal : roll.total;
  const badgeText = roll.outcomeLabel || roll.result || "";
  const badgeTone =
    roll.outcomeTone ||
    (badgeText === "HIT" || badgeText === "SAVED" || badgeText === "SUCCEED" || badgeText === "STYLE" || badgeText === "SUCCESS"
      ? "hit"
      : badgeText === "MISS" || badgeText === "FAILED" || badgeText === "FAIL" || badgeText === "FAILURE"
        ? "miss"
        : "none");
  const toneClass = badgeTone === "success" ? "hit" : badgeTone === "fail" ? "miss" : badgeTone;
  const displayLabel = hasTableBody ? tableHeader : roll.label;
  return (
    <span className="roll-card" data-total={shownTotal}>
      {displayLabel ? <span className="roll-label">{displayLabel}</span> : null}
      <span className="roll-dice">
        {roll.terms.map((term, index) =>
          term.kind === "number" ? (
            <span key={index} className="roll-mod">
              {term.sign < 0 ? "−" : "+"}
              {term.value}
            </span>
          ) : (
            term.rolls.map((value, die) => (
              <span key={`${index}-${die}`} className={term.kept[die] ? "die" : "die dropped"} title={(term as { fate?: boolean }).fate ? "dF" : `d${term.sides}`} data-fate-die={(term as { fate?: boolean }).fate ? value : undefined}>
                <DieShape sides={(term as { fate?: boolean }).fate ? 6 : term.sides} size={28} label={(term as { fate?: boolean }).fate ? fateFace(value) : value} look={look} />
              </span>
            ))
          ),
        )}
      </span>
      <span className="roll-formula">{roll.formula}</span>
      {roll.diceBadges?.length ? (
        <span className="roll-badges" aria-label="Roll breakdown">
          {roll.diceBadges.map((b, idx) => (
            <span key={`${b.label}-${idx}`} className={b.chosen ? "roll-badge chosen" : "roll-badge"}>
              {b.label} {b.value}
            </span>
          ))}
        </span>
      ) : null}
      {roll.mods?.length ? (
        // What the modifier box and its keys added (FG lists them in the roll's words).
        <span className="roll-mods" aria-label="Modifiers">
          {roll.mods.map((mod, index) => (
            <span key={index} data-mod-key={mod.key ?? undefined}>
              {mod.value !== undefined ? `${mod.value > 0 ? "+" : ""}${mod.value} ` : ""}
              {mod.label || "Modifier"}
            </span>
          ))}
        </span>
      ) : null}
      {badgeText ? <span className={`roll-result ${toneClass}`} data-outcome-tone={badgeTone}>{badgeText}</span> : null}
      {roll.luckBonus ? <span className="roll-badge chosen" title={`+${roll.luckBonus} from Luck`}>+{roll.luckBonus} Luck</span> : null}
      {fate ? (
        // Fate: the total on the ladder (Good +3), as the rules read it.
        <b className="roll-total" data-ladder={ladder(shownTotal)} title={ladder(shownTotal)}>
          {shownTotal > 0 ? `+${shownTotal}` : shownTotal}
        </b>
      ) : (
        <b className="roll-total">{shownTotal}</b>
      )}
      {hasTableBody ? (
        <div className="roll-table-result">
          {roll.tableColumns && roll.tableColumns.length > 1 ? (
            roll.tableColumns.map((col, idx) => (
              <div key={idx} className="roll-table-col">
                {col.label ? <strong>{col.label}:</strong> : null}
                <span>{col.text}</span>
              </div>
            ))
          ) : (
            <div className="roll-table-col">{roll.tableColumns?.[0]?.text || roll.tableText}</div>
          )}
        </div>
      ) : null}
    </span>
  );
}

// A chat line as a drop on a creature: a damage or healing roll (its type from
// "[TYPE: fire]", its card when it has one), an attack (its total and d20), or an
// effect line ("Effect ['Bless; ATK: 1d4'] -> [to Mira]": its words).
export type RollDrop = { kind: "damage" | "heal" | "attack" | "effect"; total?: number; type?: string; natural?: number; name: string; by?: string; card?: string; label?: string };
export function rollDrop(line: ChatLine): RollDrop | null {
  const roll = line.roll;
  if (roll) {
    const label = roll.label ?? "";
    const name = label.replace(/^\[[A-Z]+\]\s*(\([A-Z]\)\s*)?/, "").replace(/\s*\[.*$/, "").replace(/\s*->.*$/, "").trim() || "Roll";
    if (/^\[DAMAGE\]/i.test(label)) return { kind: "damage", total: Number(roll.total) || 0, type: /\[TYPE:\s*([a-z ,]+)\]/i.exec(label)?.[1]?.trim() ?? "", name, by: roll.by, ...(roll.card ? { card: roll.card } : {}) };
    if (/^\[HEAL\]/i.test(label)) return { kind: "heal", total: Number(roll.total) || 0, name, by: roll.by, ...(roll.card ? { card: roll.card } : {}) };
    if (/^\[ATTACK\]/i.test(label)) return { kind: "attack", total: Number(roll.total) || 0, natural: (() => { const die = roll.terms?.find((term) => term.kind === "dice"); return die && die.kind === "dice" ? die.rolls.find((_, index) => die.kept[index] !== false) : undefined; })(), name, by: roll.by };
    return null;
  }
  const effect = /^Effect \['(.+)'\] -> \[to /.exec(line.text ?? "");
  return effect ? { kind: "effect", label: effect[1], name: effect[1].split(";")[0] } : null;
}

// Foundry's damage card under a damage or healing roll: each creature it landed on,
// what it took (its save, resistance), and for the GM the buttons that set what it
// takes now (x0, x1/2, x1, x2, heal): only the difference lands.
const MULTS: [number | "heal", string, string][] = [
  [0, "×0", "Takes nothing (undo)"],
  [0.5, "½", "Half: the save succeeded after all, or resistance"],
  [1, "×1", "The roll as it is"],
  [2, "×2", "Double: vulnerability, or a critical"],
  ["heal", "♥", "Heals by the roll instead"],
];
export function DamageCardRows({ card, cardId, session }: { card: DamageCard; cardId: string; session: Session }) {
  const gm = session.role === "dm";
  if (!card.targets.length) return null;
  return (
    <ul className={card.auto ? "damage-card" : "damage-card waiting"} data-card={cardId} aria-label={`${card.name}: ${card.kind === "heal" ? "healing" : "damage"} by creature`}>
      {card.targets.map((row) => (
        <li key={row.id} data-card-target={row.name}>
          <span className="damage-card-name">{row.name}</span>
          {row.save ? <span className={`damage-card-save ${row.save}`}>{row.save === "half" ? "saved: half" : row.save === "failed" ? "failed save" : row.save}</span> : null}
          {row.note ? <span className="damage-card-note">{row.note.replace(/[[\]]/g, "").toLowerCase()}</span> : null}
          <b className={row.taken < 0 ? "damage-card-taken heal" : "damage-card-taken"} title={row.mult === null ? "Waiting: press a button to apply it" : row.taken < 0 ? `Healed ${-row.taken}` : `Took ${row.taken}`}>
            {row.mult === null ? "—" : row.taken < 0 ? `+${-row.taken}` : `−${row.taken}`}
          </b>
          {gm ? (
            <span className="damage-card-buttons" role="group" aria-label={`What ${row.name} takes`}>
              {MULTS.map(([mult, text, title]) => (
                <button key={String(mult)} type="button" className={row.mult === mult ? "on" : ""} aria-pressed={row.mult === mult} title={title} data-mult={String(mult)} onClick={() => session.ct("apply-card", { card: cardId, targetId: row.id, mult })}>
                  {text}
                </button>
              ))}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function formulaOf(dice: number[]) {
  const counts = new Map<number, number>();
  for (const sides of dice) counts.set(sides, (counts.get(sides) ?? 0) + 1);
  return [...counts].map(([sides, count]) => `${count}d${sides === FATE_SIDES ? "F" : sides}`).join("+");
}
