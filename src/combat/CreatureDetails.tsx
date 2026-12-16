import type { ReactNode } from "react";
import type { Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { useWindows } from "../ui/Windows";
import { clausesOf, type Clause } from "./clauses";

// Modular GM Combat Tracker creature inspector:
//   - "footprint": Space & Reach (syncs to the map's reach ring)
//   - "offense":   Clickable Init, BAB/Grp, AoO & Reaction tracker, Speed, inline rollable Attack/Full Attack lines,
//                  Special Attacks, Skills, Feats, and expandable Traits/Actions/Special Abilities
//   - "defense":   Structured AC / Touch / Flat-Footed / CMD, clickable Fort/Ref/Will saves, SR, DR, Defensive Abilities,
//                  Special Qualities, Resistances, Immunities, Weaknesses
//   - "all":       All sections together (default)
type Row = { name?: unknown; desc?: unknown };
const SPACE: Record<string, number> = { fine: 0.5, diminutive: 1, tiny: 2.5, small: 5, medium: 5, large: 10, huge: 15, gargantuan: 20, colossal: 30 };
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
function textAbilitiesOf(raw: unknown): { name: string; desc: string }[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const out: { name: string; desc: string }[] = [];
  const skip = /^(skills?|combat|tactics|feats?|ecology|environment|organization|treasure|advancement)$/i;
  const re = /<p[^>]*>\s*<(?:b|strong)>\s*([^<]+?)\s*<\/(?:b|strong)>\s*([\s\S]*?)<\/p>/gi;
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    const rawName = m[1].replace(/:\s*$/, "").trim();
    if (!rawName || skip.test(rawName)) continue;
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

// Parse 3.5e/PF1e AC strings like "14 (+2 Dex, +2 natural), touch 12, flat-footed 12".
function parseAcBreakdown(acRaw: string): { ac: string; touch: string; flat: string; note: string } | null {
  const base = /^\s*(\d+)/.exec(acRaw)?.[1] ?? "";
  const touch = /\btouch\s+(\d+)/i.exec(acRaw)?.[1] ?? "";
  const flat = /\bflat-?footed\s+(\d+)/i.exec(acRaw)?.[1] ?? "";
  if (!base || (!touch && !flat)) return null;
  const note = /\(([^)]+)\)/.exec(acRaw)?.[1] ?? "";
  return { ac: base, touch, flat, note };
}

// Parse BAB/Grp strings like "+1/+2" or "+7/+7" to extract grapple/CMB bonus.
function parseGrpBonus(babgrp: string): number | null {
  const parts = babgrp.split("/").map((p) => p.trim());
  const raw = parts.length >= 2 ? parts[1] : parts[0];
  const m = /([+-]?\d+)/.exec(raw ?? "");
  return m ? Number(m[1]) : null;
}

export type CreatureSection = "all" | "footprint" | "offense" | "defense";
type Attack = { key: string; name: string; bonus?: number; damage?: string };

export function CreatureDetails({
  session,
  recordId,
  name,
  spent = [],
  onSpend,
  entryId,
  attacks = [],
  targets = [],
  section = "all",
  reacted = false,
  aooUsed = 0,
  aooMax = 1,
}: {
  session: Session;
  recordId: string;
  name: string;
  spent?: string[];
  onSpend?: (action: string, on: boolean) => void;
  entryId?: string;
  attacks?: Attack[];
  targets?: string[];
  section?: CreatureSection;
  reacted?: boolean;
  aooUsed?: number;
  aooMax?: number;
}) {
  const windows = useWindows();
  const record = session.records[recordId];
  if (!record || record.type !== "npc") return null;
  const data = record.data ?? {};
  const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

  const findAttack = (label: string) => {
    const clean = label
      .toLowerCase()
      .replace(/^\d+\s+/, "")
      .replace(/\s*\(.*$/, "")
      .replace(/\s+[+-]\d+.*$/, "")
      .replace(/s$/, "")
      .trim();
    if (!clean) return null;
    return (
      attacks.find((a) => {
        const an = a.name.toLowerCase().replace(/s$/, "").trim();
        return an === clean || an.startsWith(clean) || clean.startsWith(an);
      }) ?? null
    );
  };

  // Turn a 3.5e/PF1e attack text line like "Bite +2 melee (1d6+1 plus paralysis) and 2 claws +0 melee (1d3 plus paralysis)"
  // into inline clickable roll links so the DM can click/double-click right inside the stat text.
  const renderAttackLine = (line: string, isFull: boolean): ReactNode => {
    // Match "<Weapon> <+N(/+M)> [melee|ranged] [touch] (<damage...>)" segments.
    const re = /([A-Za-z0-9' -]+?)\s+([+-]\d+(?:\/[+-]\d+)*)((?:\s+(?:melee|ranged|touch|incorporeal))*)\s*\(([^)]+)\)/gi;
    const nodes: ReactNode[] = [];
    let last = 0;
    let idx = 0;
    for (let m = re.exec(line); m; m = re.exec(line)) {
      if (m.index > last) nodes.push(<span key={`t-${idx}`}>{line.slice(last, m.index)}</span>);
      const weaponText = m[1].trim();
      const bonusesText = m[2];
      const qualifiers = m[3] ?? "";
      const dmgText = m[4].trim();
      const firstBonus = Number(bonusesText.split("/")[0]) || 0;
      const matched = findAttack(weaponText);
      const diceMatch = /(\d+d\d+(?:\s*[+-]\s*\d+)?)/.exec(dmgText);
      const dmgFormula = diceMatch ? diceMatch[1].replace(/\s+/g, "") : "";
      const attackLabel = `${weaponText} ${bonusesText}${qualifiers}`;
      const rollHit = () => {
        if (matched && entryId) {
          session.ct("attack", { id: entryId, weapon: matched.key, ...(isFull && bonusesText.includes("/") ? { full: true } : {}) });
        } else {
          session.roll(`1d20${signed(firstBonus)}`, `[ATTACK] ${weaponText}`, "", false, "public", name);
        }
      };
      const rollDmg = () => {
        if (matched && entryId) {
          session.ct("damage-roll", { id: entryId, weapon: matched.key });
        } else if (dmgFormula) {
          session.roll(dmgFormula, `[DAMAGE] ${weaponText}`, "", false, "public", name);
        }
      };
      nodes.push(
        <span key={`a-${idx}`} className="ct-inline-atk-group">
          <button
            type="button"
            className="ct-inline-roll ct-inline-roll-atk"
            title={`Click to roll ${attackLabel} attack${targets.length ? ` against ${targets.length} target(s)` : ""}`}
            onClick={rollHit}
            onDoubleClick={rollHit}
          >
            {attackLabel}
          </button>
          {" ("}
          {dmgFormula || matched ? (
            <button
              type="button"
              className="ct-inline-roll ct-inline-roll-dmg"
              title={`Click to roll ${weaponText} damage (${dmgText})`}
              onClick={rollDmg}
              onDoubleClick={rollDmg}
            >
              {dmgText}
            </button>
          ) : (
            dmgText
          )}
          {")"}
        </span>,
      );
      last = m.index + m[0].length;
      idx += 1;
    }
    if (!nodes.length) return line;
    if (last < line.length) nodes.push(<span key="tail">{line.slice(last)}</span>);
    return nodes;
  };

  // Clause rolls inside traits/actions/special abilities.
  const play = (rowName: string, clause: Clause, afterSave = false) => {
    const own = attacks.find((attack) => attack.name.toLowerCase().startsWith(rowName.toLowerCase().replace(/\s*\(.*$/, "")));
    if (clause.kind === "attack") return own && entryId ? session.ct("attack", { id: entryId, weapon: own.key }) : session.roll(`1d20${signed(clause.bonus)}`, `[ATTACK] ${rowName}`, "", false, "public", name);
    if (clause.kind === "damage") {
      if (own && entryId && !afterSave) return session.ct("damage-roll", { id: entryId, weapon: own.key });
      if (entryId) return session.ct("power-damage", { id: entryId, power: rowName, formula: clause.formula, damageType: clause.damageType });
      return session.roll(clause.formula, `[DAMAGE${clause.damageType ? ` (${clause.damageType})` : ""}] ${rowName}`, "", false, "public", name);
    }
    if (clause.kind === "heal") return session.roll(clause.formula, `[HEAL] ${rowName}`, "", false, "public", name);
    if (clause.kind === "effect") return entryId ? session.ct("power-effect", { id: entryId, power: rowName, effect: { label: clause.condition, duration: clause.duration ?? 0, ...(clause.units ? { units: clause.units } : {}) } }) : undefined;
    for (const target of targets) session.ct("save", { id: target, attribute: clause.stat, cl: clause.dc, ...(entryId ? { source: entryId, power: rowName, half: Boolean(clause.half) } : {}) });
  };
  const describe = (clause: Clause) =>
    clause.kind === "attack" ? `Roll the attack (d20 ${signed(clause.bonus)})` : clause.kind === "damage" ? `Roll the damage (${clause.formula}${clause.damageType ? ` ${clause.damageType}` : ""})` : clause.kind === "heal" ? `Roll the healing (${clause.formula})` : clause.kind === "effect" ? (entryId ? `Put ${clause.condition}${clause.duration ? ` (${clause.duration}${clause.units ? ` ${clause.units}` : " round"}${clause.duration === 1 ? "" : "s"})` : ""} on its targets that failed this action's save` : "Add it to the combat tracker to put this on its targets") : targets.length ? `Ask its ${targets.length} target${targets.length === 1 ? "" : "s"} for a DC ${clause.dc} ${clause.stat} save${clause.half ? " (half damage on a success)" : ""}` : "Target someone to ask for this save";

  const actions = rowsOf(data.actions);
  const srParsed = parseSpaceReach(data.spacereach);
  const sizeWord = sizeWordOf(data);
  const reaches = actions.map((row) => Number(/reach (\d+)\s*ft/i.exec(row.desc)?.[1])).filter(Number.isFinite);
  const space = Number(data.space) || srParsed.space || SPACE[sizeWord.toLowerCase()] || 5;
  const reach = Number(data.reach) || srParsed.reach || (reaches.length ? Math.max(...reaches) : 5);
  const setNumber = (field: "space" | "reach", value: string) =>
    void session.op({ op: "update", id: record.id, patch: { data: { [field]: Math.max(0, Math.min(200, Number(value) || 0)) } } }).catch(() => undefined);

  const hasExplicitInit = data.init !== undefined && data.init !== "" && Number.isFinite(Number(data.init));
  const dex = Number((data.abilities as Record<string, { bonus?: number }> | undefined)?.dexterity?.bonus ?? 0);
  const init = hasExplicitInit ? Number(data.init) : dex + Number((data.initiative as { misc?: number } | undefined)?.misc ?? 0);
  const babgrp = text(data.babgrp);
  const grpBonus = babgrp ? parseGrpBonus(babgrp) : null;
  const fields = (pairs: [string, string][]) => pairs.filter(([, value]) => value && value !== "-");
  const atkLine = text(data.atk) || text(data.attacks);
  const fullAtkLine = text(data.fullatk);
  const offenseExtras = fields([
    ["Special Attacks", text(data.specialattacks)],
    ["Senses", text(data.senses)],
    ["Skills", text(data.skills)],
    ["Feats", text(data.feats)],
    ["Languages", text(data.languages)],
    ["CR", text(data.cr)],
  ]);

  const has35Saves = data.fortitudesave !== undefined || data.reflexsave !== undefined || data.willsave !== undefined;
  const saveButtons: { key: "fortitude" | "reflex" | "will"; label: string; bonus: number }[] = has35Saves
    ? [
        { key: "fortitude", label: "Fort", bonus: Number(data.fortitudesave) || 0 },
        { key: "reflex", label: "Ref", bonus: Number(data.reflexsave) || 0 },
        { key: "will", label: "Will", bonus: Number(data.willsave) || 0 },
      ]
    : [];
  const acText = [text(data.ac), text(data.actext)].filter(Boolean).join(" ");
  const acParts = parseAcBreakdown(acText);
  const cmdVal = text(data.cmd);
  const srVal = text(data.sr);
  const defense = fields([
    ["AC", acParts ? "" : acText],
    ["Hit points", [text(data.hp), text(data.hd) ? `(${text(data.hd)})` : ""].filter(Boolean).join(" ")],
    ["Saves", has35Saves ? "" : text(data.savingthrows)],
    ["Defensive Abilities", text(data.defensiveabilities)],
    ["Special Qualities", text(data.specialqualities) || text(data.sq)],
    ["DR", text(data.dr)],
    ["SR", srVal && srVal !== "0" ? srVal : ""],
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

  const showFootprint = section === "all" || section === "footprint";
  const showOffense = section === "all" || section === "offense";
  const showDefense = section === "all" || section === "defense";

  return (
    <div className="ct-creature" data-creature-details={recordId} data-creature-section={section}>
      {showFootprint ? (
        <div className="ct-creature-head">
          <span className="ct-creature-chip" title="Footprint and reach on the map (feet)">
            <Icon name="fit" size={13} /> {sizeWord || "Footprint"}{" "}
            <input type="number" className="tiny" min={0} step={2.5} defaultValue={space} key={`s${space}`} aria-label={`${name}'s space in feet`} data-field="ct-space" onBlur={(event) => Number(event.target.value) !== space && setNumber("space", event.target.value)} /> ft · reach{" "}
            <input type="number" className="tiny" min={0} step={5} defaultValue={reach} key={`r${reach}`} aria-label={`${name}'s reach in feet`} data-field="ct-reach" onBlur={(event) => Number(event.target.value) !== reach && setNumber("reach", event.target.value)} /> ft
          </span>
          {section === "all" ? (
            <button type="button" className="ghost" data-action="open-creature" title={`Open ${name}'s record (its whole stat block)`} onClick={() => windows.open("record", record.name, record.id)}>
              <Icon name="open" size={13} /> Record
            </button>
          ) : null}
        </div>
      ) : null}

      {showOffense ? (
        <div className="ct-creature-part ct-offense-block" aria-label="Offense">
          <div className="ct-creature-title">
            <Icon name="combat" size={13} /> Offense
          </div>
          <div className="ct-stat-strip">
            <button
              type="button"
              className="ct-inline-roll"
              title={`Roll ${name}'s initiative (1d20 ${signed(init)})`}
              onClick={() => (entryId ? session.ct("init", { which: entryId, force: true }) : session.roll(`1d20${signed(init)}`, `[INIT] ${name}`, "", false, "public", name))}
            >
              <b>Init</b> {signed(init)}
            </button>
            {babgrp ? (
              <button
                type="button"
                className="ct-inline-roll"
                title={grpBonus !== null ? `Roll ${name}'s Grapple / CMB check (1d20 ${signed(grpBonus)})` : `BAB / Grapple: ${babgrp}`}
                onClick={() => grpBonus !== null && session.roll(`1d20${signed(grpBonus)}`, `[GRAPPLE] ${name}`, "", false, "public", name)}
              >
                <b>BAB/Grp</b> {babgrp}
              </button>
            ) : null}
            {entryId ? (
              <span className="ct-aoo-box" title="Opportunity attacks spent / max per round (resets on turn start)">
                <b>AoO</b>
                <input
                  type="number"
                  className="tiny"
                  min={0}
                  max={20}
                  value={aooUsed}
                  aria-label={`${name} opportunity attacks used`}
                  onChange={(e) => session.ct("update", { id: entryId, patch: { aooUsed: Math.max(0, Number(e.target.value) || 0) } })}
                />
                /
                <input
                  type="number"
                  className="tiny"
                  min={1}
                  max={20}
                  value={aooMax}
                  aria-label={`${name} max opportunity attacks`}
                  onChange={(e) => session.ct("update", { id: entryId, patch: { aooMax: Math.max(1, Number(e.target.value) || 1) } })}
                />
              </span>
            ) : null}
            {entryId ? (
              <label className="ct-imm-box" title="Immediate / Reaction action spent this round (resets on turn start)">
                <input
                  type="checkbox"
                  checked={reacted}
                  onChange={(e) => session.ct("reaction", { id: entryId, on: e.target.checked })}
                />
                <span>Reaction used</span>
              </label>
            ) : null}
            {text(data.speed) ? (
              <span className="ct-inline-field">
                <b>Speed</b> {text(data.speed)}
              </span>
            ) : null}
          </div>
          {atkLine ? (
            <div className="ct-atk-line">
              <b>Attack</b> {renderAttackLine(atkLine, false)}
            </div>
          ) : null}
          {fullAtkLine && fullAtkLine !== atkLine ? (
            <div className="ct-atk-line">
              <b>Full Attack</b> {renderAttackLine(fullAtkLine, true)}
            </div>
          ) : null}
          {offenseExtras.length ? (
            <dl className="ct-creature-part ct-sub-dl">
              {offenseExtras.map(([label, value]) => (
                <dd key={label}>
                  <b>{label}</b> {value}
                </dd>
              ))}
            </dl>
          ) : null}
          {lists.map(([label, rows]) => (
            <div key={label} className="ct-creature-part ct-sub-list" aria-label={label}>
              <span className="ct-creature-title">{label}</span>
              {rows.map((row) => (
                <details key={row.name} className="ct-trait" data-trait={row.name}>
                  <summary>
                    {row.name}
                    {onSpend && /recharge|\/\s*day/i.test(row.name) ? (
                      <button
                        type="button"
                        className={spent.includes(row.name) ? "ct-used on" : "ct-used"}
                        data-action="spend"
                        aria-pressed={spent.includes(row.name)}
                        title={spent.includes(row.name) ? "Used: click when it is ready again" : "Mark it used"}
                        onClick={(event) => {
                          event.preventDefault();
                          onSpend(row.name, !spent.includes(row.name));
                        }}
                      >
                        {spent.includes(row.name) ? "[USED]" : "use"}
                      </button>
                    ) : null}
                  </summary>
                  <p>
                    {row.desc
                      ? clausesOf(row.desc).map((piece, index, pieces) =>
                          piece.clause ? (
                            <button
                              key={index}
                              type="button"
                              className="ct-clause"
                              data-clause={piece.clause.kind}
                              title={describe(piece.clause)}
                              onClick={() => void play(row.name, piece.clause as Clause, pieces.slice(0, index).some((before) => before.clause?.kind === "save"))}
                            >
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
      ) : null}

      {showDefense && (defense.length || saveButtons.length || acParts) ? (
        <div className="ct-creature-part ct-defense-block" aria-label="Defense">
          <div className="ct-creature-title">
            <Icon name="shield" size={13} /> Defense
          </div>
          {acParts ? (
            <div className="ct-stat-strip" title={acText}>
              <span className="ct-def-pill">
                <b>AC</b> {acParts.ac}
              </span>
              {acParts.touch ? (
                <span className="ct-def-pill">
                  <b>Touch</b> {acParts.touch}
                </span>
              ) : null}
              {acParts.flat ? (
                <span className="ct-def-pill">
                  <b>Flat-Footed</b> {acParts.flat}
                </span>
              ) : null}
              {cmdVal ? (
                <span className="ct-def-pill">
                  <b>CMD</b> {cmdVal}
                </span>
              ) : null}
              {acParts.note ? <small className="hint">({acParts.note})</small> : null}
            </div>
          ) : null}
          {saveButtons.length ? (
            <div className="ct-stat-strip">
              <b>Saves</b>
              {saveButtons.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className="ct-inline-roll"
                  data-clause="save"
                  title={`Click to roll ${name}'s ${s.label} save (1d20 ${signed(s.bonus)})`}
                  onClick={() =>
                    entryId
                      ? session.ct("save", { id: entryId, attribute: s.key, cl: 0 })
                      : session.roll(`1d20${signed(s.bonus)}`, `[SAVE] ${s.label}`, "", false, "public", name)
                  }
                >
                  {s.label} {signed(s.bonus)}
                </button>
              ))}
            </div>
          ) : null}
          {defense.length ? (
            <dl className="ct-creature-part ct-sub-dl">
              {defense.map(([label, value]) => (
                <dd key={label}>
                  <b>{label}</b> {value}
                </dd>
              ))}
            </dl>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
