import type { Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { useWindows } from "../ui/Windows";
import { clausesOf, type Clause } from "./clauses";

// FG's combat tracker sections for a creature (the GM's): space and reach,
// offense, defense, and each trait and action as a name that opens its text
// in place (FG opens a window for each). The whole record is one click away.
type Row = { name?: unknown; desc?: unknown };
const SPACE: Record<string, number> = { tiny: 2.5, small: 5, medium: 5, large: 10, huge: 15, gargantuan: 20 };
const LISTS: [string, string][] = [
  ["traits", "Traits"],
  ["actions", "Actions"],
  ["bonusactions", "Bonus actions"],
  ["reactions", "Reactions"],
  ["legendaryactions", "Legendary actions"],
  ["lairactions", "Lair actions"],
];
const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const rowsOf = (value: unknown): { name: string; desc: string }[] =>
  value && typeof value === "object"
    ? Object.values(value as Record<string, Row>)
        .filter((row) => row && typeof row === "object" && text(row.name))
        .map((row) => ({ name: text(row.name), desc: text(row.desc) }))
    : [];

// Extract 3.5e/PF1e special abilities from HTML text blocks like:
//   <p><b>Paralysis (Ex): </b>Those hit by a ghoul's bite...</p>
// Skips generic non-ability callouts (Skills, Combat, Tactics).
function textAbilitiesOf(raw: unknown): { name: string; desc: string }[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const out: { name: string; desc: string }[] = [];
  const skip = /^(skills?|combat|tactics|feats?|ecology|environment|organization|treasure|advancement)$/i;
  const re = /<p[^>]*>\s*<(?:b|strong)>\s*([^<]+?)\s*<\/(?:b|strong)>\s*([\s\S]*?)<\/p>/gi;
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    const rawName = m[1].replace(/:\s*$/, "").trim();
    if (!rawName || skip.test(rawName)) continue;
    // Keep explicit (Ex)/(Su)/(Sp) abilities, or any bold-headed combat/ability paragraph.
    const desc = m[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (desc) out.push({ name: rawName, desc });
  }
  return out;
}

// Parse 3.5e spacereach strings like "5 ft./5 ft." or "10 ft./10 ft. (15 ft. with whip)".
function parseSpaceReach(value: unknown): { space: number; reach: number } {
  const s = text(value);
  const m = /(\d+(?:\.\d+)?)\s*ft\.?\s*\/\s*(\d+(?:\.\d+)?)\s*ft/i.exec(s);
  if (m) return { space: Number(m[1]) || 0, reach: Number(m[2]) || 0 };
  return { space: 0, reach: 0 };
}

function sizeWordOf(data: Record<string, unknown>): string {
  const explicit = text(data.size);
  if (explicit) return explicit;
  const first = text(data.type).split(/\s+/)[0] ?? "";
  return SPACE[first.toLowerCase()] ? first : "";
}

type Attack = { key: string; name: string };
export function CreatureDetails({ session, recordId, name, spent = [], onSpend, entryId, attacks = [], targets = [] }: { session: Session; recordId: string; name: string; spent?: string[]; onSpend?: (action: string, on: boolean) => void; entryId?: string; attacks?: Attack[]; targets?: string[] }) {
  const windows = useWindows();
  const record = session.records[recordId];
  if (!record || record.type !== "npc") return null;
  const data = record.data ?? {};
  // FG's clause rolls: a piece of an action's words rolled in place. An attack or its damage goes through the
  // tracker (the creature's own attack of that name: its targets, their AC, the damage landing); healing is rolled;
  // a save is asked of each of its targets against the DC.
  const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  // afterSave: the clause comes after the action's save (a bite's poison), so it is not the attack's own damage.
  const play = (rowName: string, clause: Clause, afterSave = false) => {
    const own = attacks.find((attack) => attack.name.toLowerCase().startsWith(rowName.toLowerCase().replace(/\s*\(.*$/, "")));
    if (clause.kind === "attack") return own && entryId ? session.ct("attack", { id: entryId, weapon: own.key }) : session.roll(`1d20${signed(clause.bonus)}`, `[ATTACK] ${rowName}`, "", false, "public", name);
    // On the tracker: the creature's own attack of that name rolls its damage; any other damage of an action (a breath)
    // lands on its targets, halved or not at all for those who saved against this action.
    if (clause.kind === "damage") {
      if (own && entryId && !afterSave) return session.ct("damage-roll", { id: entryId, weapon: own.key });
      if (entryId) return session.ct("power-damage", { id: entryId, power: rowName, formula: clause.formula, damageType: clause.damageType });
      return session.roll(clause.formula, `[DAMAGE${clause.damageType ? ` (${clause.damageType})` : ""}] ${rowName}`, "", false, "public", name);
    }
    if (clause.kind === "heal") return session.roll(clause.formula, `[HEAL] ${rowName}`, "", false, "public", name);
    // A condition: on its targets that failed this action's save (all of them without one).
    if (clause.kind === "effect") return entryId ? session.ct("power-effect", { id: entryId, power: rowName, effect: { label: clause.condition, duration: clause.duration ?? 0, ...(clause.units ? { units: clause.units } : {}) } }) : undefined;
    for (const target of targets) session.ct("save", { id: target, attribute: clause.stat, cl: clause.dc, ...(entryId ? { source: entryId, power: rowName, half: Boolean(clause.half) } : {}) });
  };
  const describe = (clause: Clause) =>
    clause.kind === "attack" ? `Roll the attack (d20 ${signed(clause.bonus)})` : clause.kind === "damage" ? `Roll the damage (${clause.formula}${clause.damageType ? ` ${clause.damageType}` : ""})` : clause.kind === "heal" ? `Roll the healing (${clause.formula})` : clause.kind === "effect" ? (entryId ? `Put ${clause.condition}${clause.duration ? ` (${clause.duration}${clause.units ? ` ${clause.units}` : " round"}${clause.duration === 1 ? "" : "s"})` : ""} on its targets that failed this action's save` : "Add it to the combat tracker to put this on its targets") : targets.length ? `Ask its ${targets.length} target${targets.length === 1 ? "" : "s"} for a DC ${clause.dc} ${clause.stat} save${clause.half ? " (half damage on a success)" : ""}` : "Target someone to ask for this save";
  const actions = rowsOf(data.actions);
  // Reach & space: explicit numeric fields, else 3.5e spacereach ("5 ft./5 ft."), else size / action text.
  const srParsed = parseSpaceReach(data.spacereach);
  const sizeWord = sizeWordOf(data);
  const reaches = actions.map((row) => Number(/reach (\d+)\s*ft/i.exec(row.desc)?.[1])).filter(Number.isFinite);
  const space = Number(data.space) || srParsed.space || SPACE[sizeWord.toLowerCase()] || 0;
  const reach = Number(data.reach) || srParsed.reach || (reaches.length ? Math.max(...reaches) : space ? 5 : 0);
  // FG's space and reach, set on the tracker (the record's own, read by the map's reach ring).
  const setNumber = (field: "space" | "reach", value: string) => void session.op({ op: "update", id: record.id, patch: { data: { [field]: Math.max(0, Math.min(200, Number(value) || 0)) } } }).catch(() => undefined);
  const hasExplicitInit = data.init !== undefined && data.init !== "" && Number.isFinite(Number(data.init));
  const dex = Number((data.abilities as Record<string, { bonus?: number }> | undefined)?.dexterity?.bonus ?? 0);
  const init = hasExplicitInit ? Number(data.init) : dex + Number((data.initiative as { misc?: number } | undefined)?.misc ?? 0);
  const fields = (pairs: [string, string][]) => pairs.filter(([, value]) => value && value !== "-");
  const atkLine = text(data.atk) || text(data.attacks);
  const fullAtkLine = text(data.fullatk);
  const offense = fields([
    ["Init", signed(init)],
    ["BAB/Grp", text(data.babgrp)],
    ["Speed", text(data.speed)],
    ["Attack", atkLine],
    ["Full Attack", fullAtkLine && fullAtkLine !== atkLine ? fullAtkLine : ""],
    ["Special Attacks", text(data.specialattacks)],
    ["Senses", text(data.senses)],
    ["Skills", text(data.skills)],
    ["Feats", text(data.feats)],
    ["Languages", text(data.languages)],
    ["CR", text(data.cr)],
  ]);
  const has35Saves =
    data.fortitudesave !== undefined || data.reflexsave !== undefined || data.willsave !== undefined;
  const saveButtons: { key: "fortitude" | "reflex" | "will"; label: string; bonus: number }[] = has35Saves
    ? [
        { key: "fortitude", label: "Fort", bonus: Number(data.fortitudesave) || 0 },
        { key: "reflex", label: "Ref", bonus: Number(data.reflexsave) || 0 },
        { key: "will", label: "Will", bonus: Number(data.willsave) || 0 },
      ]
    : [];
  const defense = fields([
    ["AC", [text(data.ac), text(data.actext)].filter(Boolean).join(" ")],
    ["Hit points", [text(data.hp), text(data.hd) ? `(${text(data.hd)})` : ""].filter(Boolean).join(" ")],
    ["Saves", has35Saves ? "" : text(data.savingthrows)],
    ["Defensive Abilities", text(data.defensiveabilities)],
    ["Special Qualities", text(data.specialqualities) || text(data.sq)],
    ["DR", text(data.dr)],
    ["SR", text(data.sr)],
    ["Aura", text(data.aura)],
    ["Resistant", text(data.damageresistances) || text(data.resist)],
    ["Immune", text(data.damageimmunities) || text(data.immune)],
    ["Vulnerable", text(data.damagevulnerabilities) || text(data.weaknesses)],
    ["Condition immune", text(data.conditionimmunities)],
  ]);
  const lists = LISTS.map(([key, label]) => [label, rowsOf(data[key])] as const).filter(([, rows]) => rows.length > 0);
  if (!lists.length) {
    const parsedAbilities = textAbilitiesOf(data.text);
    if (parsedAbilities.length) lists.push(["Special Abilities", parsedAbilities] as const);
  }
  return (
    <div className="ct-creature" data-creature-details={recordId}>
      <div className="ct-creature-head">
        {space ? (
          <span className="ct-creature-chip" title="Space and reach (feet)">
            <Icon name="fit" size={13} /> {sizeWord || "Space"}{" "}
            <input type="number" className="tiny" min={0} step={2.5} defaultValue={space} key={`s${space}`} aria-label={`${name}'s space in feet`} data-field="ct-space" onBlur={(event) => Number(event.target.value) !== space && setNumber("space", event.target.value)} /> ft · reach{" "}
            <input type="number" className="tiny" min={0} step={5} defaultValue={reach} key={`r${reach}`} aria-label={`${name}'s reach in feet`} data-field="ct-reach" onBlur={(event) => Number(event.target.value) !== reach && setNumber("reach", event.target.value)} /> ft
          </span>
        ) : null}
        <button type="button" className="ghost" data-action="open-creature" title={`Open ${name}'s record (its whole stat block)`} onClick={() => windows.open("record", record.name, record.id)}>
          <Icon name="open" size={13} /> Record
        </button>
      </div>
      {offense.length ? (
        <dl className="ct-creature-part" aria-label="Offense">
          <dt className="ct-creature-title">
            <Icon name="damage" size={13} /> Offense
          </dt>
          {offense.map(([label, value]) => (
            <dd key={label}>
              <b>{label}</b> {value}
            </dd>
          ))}
        </dl>
      ) : null}
      {defense.length || saveButtons.length ? (
        <dl className="ct-creature-part" aria-label="Defense">
          <dt className="ct-creature-title">
            <Icon name="shield" size={13} /> Defense
          </dt>
          {saveButtons.length ? (
            <dd key="saves-35">
              <b>Saves</b>{" "}
              {saveButtons.map((s, idx) => (
                <span key={s.key}>
                  {idx > 0 ? ", " : ""}
                  <button
                    type="button"
                    className="ct-clause"
                    data-clause="save"
                    title={`Roll ${name}'s ${s.label} save (1d20 ${signed(s.bonus)})`}
                    onClick={() =>
                      entryId
                        ? session.ct("save", { id: entryId, attribute: s.key, cl: 0 })
                        : session.roll(`1d20${signed(s.bonus)}`, `[SAVE] ${s.label}`, "", false, "public", name)
                    }
                  >
                    {s.label} {signed(s.bonus)}
                  </button>
                </span>
              ))}
            </dd>
          ) : null}
          {defense.map(([label, value]) => (
            <dd key={label}>
              <b>{label}</b> {value}
            </dd>
          ))}
        </dl>
      ) : null}
      {lists.map(([label, rows]) => (
        <div key={label} className="ct-creature-part" aria-label={label}>
          <span className="ct-creature-title">{label}</span>
          {rows.map((row) => (
            <details key={row.name} className="ct-trait" data-trait={row.name}>
              <summary>
                {row.name}
                {/* FG 5E's [USED]: a recharge power (a d6 at its turn brings it back) or one with uses a day. */}
                {onSpend && /recharge|\/\s*day/i.test(row.name) ? (
                  <button type="button" className={spent.includes(row.name) ? "ct-used on" : "ct-used"} data-action="spend" aria-pressed={spent.includes(row.name)} title={spent.includes(row.name) ? "Used: click when it is ready again" : "Mark it used"} onClick={(event) => {
                    event.preventDefault();
                    onSpend(row.name, !spent.includes(row.name));
                  }}>
                    {spent.includes(row.name) ? "[USED]" : "use"}
                  </button>
                ) : null}
              </summary>
              <p>
                {row.desc
                  ? clausesOf(row.desc).map((piece, index, pieces) =>
                      piece.clause ? (
                        <button key={index} type="button" className="ct-clause" data-clause={piece.clause.kind} title={describe(piece.clause)} onClick={() => void play(row.name, piece.clause as Clause, pieces.slice(0, index).some((before) => before.clause?.kind === "save"))}>
                          {piece.text}
                        </button>
                      ) : (
                        <span key={index}>{piece.text}</span>
                      ),
                    )
                  : "No text."}
              </p>
            </details>
          ))}
        </div>
      ))}
    </div>
  );
}
