import { diceStore } from "../dice/diceStore";
import { healthColor } from "../ui/accessibility";
import { useWindows } from "../ui/Windows";
import { useState, useSyncExternalStore } from "react";
import { has, rulesetFor } from "../../shared/rulesets/registry.mjs";
import { Picture } from "../characters/ArtPicker";
import type { CombatEntry, Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { TOKEN_DRAG } from "../ui/linkDrag";
import { FateLine } from "./FateLine";
import { CreatureDetails } from "./CreatureDetails";
import { CT_EFFECT_AIM_DRAG, EffectsDrawer } from "./EffectsDrawer";
import { BuffBar } from "../effects/BuffBar";

const CT_TARGET_DRAG = "application/x-maelstrom-ct-target";
import { ACTION_DRAG, carriesCreatureDrop, dropOnCreature, SET_FACTION_DRAG, type ActionDrop } from "../effects/drops";
import { TrackerButtons, wordsOf, textOfWords } from "../core/tracker/actions";
import { ProgressBoxes } from "../core/parts/ProgressBoxes";
import { RANK_NAMES, RANKS } from "../../shared/ironsworn/rules.mjs";
import { ConfirmButton, NumberBox } from "./TrackerControls";

// The save box of a game whose manifest names none (C&C's six attributes against a CL).
const CORE_SAVES = { keys: ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"], modLabel: "CL", modAria: "Save CL", button: "Roll save" };

const FACTION_LABEL = { friend: "Friend", neutral: "Neutral", foe: "Foe", none: "No side" } as const;
// FG's faction button: a click moves it on, foe to neutral to friend to none.
const FACTION_NEXT = { foe: "neutral", neutral: "friend", friend: "none", none: "foe" } as const;

// AD&D 2E's five saving throws.
const SAVE_LABELS: Record<string, string> = { death: "Death Ray or Poison", wands: "Magic Wands", paralysis: "Paralysis or Petrify", spells: "Spells",paralyzation:"Paralyzation, Poison, Death", rod: "Rod, Staff, Wand", petrification: "Petrification, Polymorph", breath: "Breath Weapon", spell: "Spell", str: "STR check", dex: "DEX check", end: "END check", int: "INT check", edu: "EDU check", soc: "SOC check", brawn: "Brawn check", reflex: "Reflex check", grit: "Grit check", intellect: "Intellect check", training: "Training check", presence: "Presence check" };

function focusToken(tokenId: string | null) {
  if (tokenId) window.dispatchEvent(new CustomEvent("kraken:focus-token", { detail: tokenId }));
}

// One row: whose turn, initiative, the creature, its defence and health,
// and its effects. The GM edits it in place.
export function CombatRow({ entry, session, active }: { entry: CombatEntry; session: Session; active: boolean }) {
  // FG's EFFSHORT (this person's): an effect as its first part, * when there is more, [T] when targeted.
  const effectsShort = useSyncExternalStore(diceStore.subscribe, diceStore.settings).effectsShort !== false;
  // Its health colour, as the colour-blind-safe palette when this person chose it (re-read as the setting changes, above).
  const hpColor = healthColor(entry.health);
  const effectText = (item: { label: string }) => {
    if (!effectsShort) return item.label;
    // A targeted effect's label ends with its targets ("[-> Goblin]").
    const targeted = /\s*\[-> [^\]]*\]$/.exec(item.label);
    const base = targeted ? item.label.slice(0, targeted.index) : item.label;
    const parts = base.split(";").map((part) => part.trim()).filter(Boolean);
    return `${parts[0] ?? base}${parts.length > 1 ? "*" : ""}${targeted ? " [T]" : ""}`;
  };
  const gm = session.role === "dm";
  const [amount, setAmount] = useState("");
  const windows = useWindows();
  const [open, setOpen] = useState(false);
  const [panels, setPanels] = useState({ targets: false, footprint: false, offense: false, defense: false, effects: false });
  const togglePanel = (key: keyof typeof panels) => setPanels((cur) => ({ ...cur, [key]: !cur[key] }));
  const toggleSettings = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setPanels((cur) => ({ ...cur, footprint: true, offense: true, defense: true, effects: true }));
    } else {
      setPanels({ targets: false, footprint: false, offense: false, defense: false, effects: false });
    }
  };
  const showTargets = panels.targets;
  const showFootprint = panels.footprint;
  const showOffense = panels.offense;
  const showDefense = panels.defense;
  const showEffects = panels.effects;
  const [dragOver, setDragOver] = useState(false);
  const [saveStat, setSaveStat] = useState("wisdom");
  // The GM's save box: the stats the game saves with, the modifier's word, the button (its manifest's tracker.saves).
  const saves = rulesetFor(session.ruleset).tracker?.saves ?? CORE_SAVES;
  const saveChoices = saves.keys;
  const saveChoice = saveChoices.includes(saveStat) ? saveStat : saveChoices[saveChoices.length - 1];
  const [saveCl, setSaveCl] = useState("0");
  const record = entry.recordId ? session.records[entry.recordId] : null;
  // A player's own character (the one that steadies a dying ally in Descending Darkness).
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const myCharacterId = gm ? "" : (Object.values(session.records).find((item) => item.type === "character" && item.owner === me)?.id ?? "");
  // The game's tracker (its manifest): its row buttons, its initiative's words, its attacks.
  const manifest = rulesetFor(session.ruleset);
  const tracker = manifest.tracker;
  const scope = { session, gm, myCharacterId, entry };
  const portrait = typeof record?.data?.portrait === "string" ? (record.data.portrait as string) : null;
  const tokenArt = session.map.tokens.find((token) => token.id === entry.tokenId || (entry.recordId && token.recordId === entry.recordId))?.art;
  // Who aims at this creature (the GM sees everyone's; a player their own creatures'), each in its token's colour.
  const aimers = session.combat.entries
    .filter((item) => item.targets?.includes(entry.id))
    .map((item) => ({ id: item.id, name: item.name, color: session.map.tokens.find((token) => token.id === item.tokenId || (item.recordId && token.recordId === item.recordId))?.color || "#ff5a4d" }));
  const apply = (kind: "damage" | "heal") => {
    const value = Number(amount);
    if (value > 0) session.ct(kind, { id: entry.id, amount: value });
    setAmount("");
  };

  return (
    <li
      className={["ct-row", `faction-${entry.faction}`, active ? "active" : "", entry.hidden ? "hidden-entry" : "", aimers.length ? "targeted" : "", dragOver ? "drop-over" : ""].filter(Boolean).join(" ")}
      data-ct={entry.id}
      data-targeted={aimers.length || undefined}
      // Ctrl+click a row targets that creature (or drops it), as on its token (FG's tracker targeting).
      onClickCapture={(event) => {
        if (!(event.ctrlKey || event.metaKey) || (event.target as HTMLElement).closest("input, select, textarea")) return;
        event.preventDefault();
        event.stopPropagation();
        session.ct("target", { targetId: entry.id });
      }}
      // The GM drags a creature onto the map: its token goes where it falls (FG's tracker to the map).
      draggable={gm}
      onDragStart={(event) => {
        if (!gm || (event.target as HTMLElement).closest("input, button:not(.ct-face)")) return;
        event.dataTransfer.setData("application/x-kraken-ct", entry.id);
        event.dataTransfer.setData(TOKEN_DRAG, JSON.stringify({ name: entry.name, record: entry.recordId ?? null, ct: entry.id, art: entry.recordId ? session.recordArtUrl(entry.recordId, "token") : "" }));
        event.dataTransfer.effectAllowed = "copyMove";
      }}
      // A damage or healing roll from chat dropped here applies to this creature (FG's drop on the tracker).
      onDragOver={(event) => {
        const types = [...event.dataTransfer.types];
        const ok =
          carriesCreatureDrop(types) ||
          (gm &&
            types.some(
              (type) =>
                type === "application/x-kraken-damage" ||
                type === "application/x-kraken-turn" ||
                type === "application/x-kraken-init" ||
                type === SET_FACTION_DRAG ||
                type === CT_TARGET_DRAG ||
                type === CT_EFFECT_AIM_DRAG,
            ));
        if (ok) {
          event.preventDefault();
          if (!dragOver) setDragOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(event) => {
        setDragOver(false);
        // Dragging a creature's target crosshair onto this row toggles this row as a target.
        const aimerId = gm ? event.dataTransfer.getData(CT_TARGET_DRAG) : "";
        if (aimerId) {
          event.preventDefault();
          event.stopPropagation();
          if (aimerId !== entry.id) session.ct("target", { sourceId: aimerId, targetId: entry.id });
          return;
        }
        // Dragging an effect's target crosshair onto this row aims that effect specifically at this combatant.
        const effAimRaw = gm ? event.dataTransfer.getData(CT_EFFECT_AIM_DRAG) : "";
        if (effAimRaw) {
          event.preventDefault();
          event.stopPropagation();
          try {
            const payload = JSON.parse(effAimRaw) as { entryId: string; effectId: string };
            const ownerEntry = session.combat.entries.find((e) => e.id === payload.entryId);
            const eff = ownerEntry?.effects.find((ef) => ef.id === payload.effectId);
            if (ownerEntry && eff) {
              const cur = eff.targets ?? [];
              const next = cur.includes(entry.id) ? cur : [...cur, entry.id];
              session.ct("effect-update", { id: ownerEntry.id, effectId: eff.id, patch: { targets: next } });
            }
          } catch {
            /* ignore malformed payload */
          }
          return;
        }
        // A side's icon from the tracker's foot: this creature's side (as its side chip's click, all at once).
        const side = gm ? event.dataTransfer.getData(SET_FACTION_DRAG) : "";
        if (side === "friend" || side === "neutral" || side === "foe") {
          event.preventDefault();
          event.stopPropagation();
          if (side !== entry.faction) session.ct("update", { id: entry.id, patch: { faction: side } });
          return;
        }
        // An effect from the Effects list, a chat roll (by its type: damage, healing, an attack), a sheet's action.
        if (carriesCreatureDrop([...event.dataTransfer.types])) {
          event.preventDefault();
          event.stopPropagation();
          dropOnCreature(event.dataTransfer, { entryId: entry.id }, { ct: session.ct, effects: session.effects, entryOfRecord: (recordId) => session.combat.entries.find((item) => item.recordId === recordId)?.id }, gm);
          return;
        }
        // Another creature's initiative dropped here: the two swap (FG's).
        const swap = event.dataTransfer.getData("application/x-kraken-init");
        if (gm && swap) {
          event.preventDefault();
          event.stopPropagation();
          if (swap !== entry.id) session.ct("swap-init", { id: swap, otherId: entry.id });
          return;
        }
        // The turn arrow dropped here: their turn now.
        const turn = event.dataTransfer.getData("application/x-kraken-turn");
        if (gm && turn) {
          event.preventDefault();
          event.stopPropagation();
          if (turn !== entry.id) session.ct("set-turn", { id: entry.id });
          return;
        }
        const raw = event.dataTransfer.getData("application/x-kraken-damage");
        if (!gm || !raw) return;
        event.preventDefault();
        event.stopPropagation();
        try {
          const roll = JSON.parse(raw) as { amount: number; heal?: boolean };
          if (roll.amount > 0) session.ct(roll.heal ? "heal" : "damage", { id: entry.id, amount: roll.amount });
        } catch {
          /* not a roll */
        }
      }}
    >
      <div className="ct-main">
        {gm ? (
          // FG's turn arrow: the GM drags it to anyone, or clicks here, to make it their turn.
          <button
            type="button"
            className={active ? "ct-turn on" : "ct-turn"}
            data-action="set-turn"
            aria-label={active ? `${entry.name}'s turn` : `Make it ${entry.name}'s turn`}
            title={active ? "Their turn: drag the arrow to someone else to make it theirs" : "Make it their turn"}
            draggable={active}
            onDragStart={(event) => {
              event.stopPropagation();
              event.dataTransfer.setData("application/x-kraken-turn", entry.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            onClick={() => !active && session.ct("set-turn", { id: entry.id })}
          >
            {active ? <Icon name="next" size={16} /> : null}
          </button>
        ) : (
          <span className="ct-turn" aria-label={active ? "Their turn" : undefined}>
            {active ? <Icon name="next" size={16} /> : null}
          </span>
        )}
        {entry.initCard ? (
          <span
            className={`ct-init-card${/[♥♦★]/.test(entry.initCard) ? " red" : ""}${/joker/i.test(entry.initCard) ? " joker" : ""}`}
            data-init-card={entry.initCard}
            title={`Action Card: ${entry.initCard} (value ${entry.initresult})`}
          >
            {entry.initCard}
          </span>
        ) : gm ? (
          <>
            <input
              className="ct-init"
              aria-label={`${entry.name} initiative`}
              type="number"
              value={entry.initresult}
              onChange={(event) => session.ct("update", { id: entry.id, patch: { initresult: Number(event.target.value) || 0 } })}
            />
            {/* FG's initiative dragged onto another row: the two swap. */}
            <span
              className="ct-init-swap"
              draggable
              title="Drag onto another creature to swap initiative"
              aria-label={`${entry.name}: swap initiative`}
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.setData("application/x-kraken-init", entry.id);
                event.dataTransfer.effectAllowed = "move";
              }}
            >
              ⇅
            </span>
          </>
        ) : (
          <span className="ct-init">{entry.initresult}</span>
        )}
        <button type="button" className="ct-face" draggable={gm} title={gm ? "Click to find on the map; drag onto the map to place or move its token" : "Find on the map"} onClick={() => focusToken(entry.tokenId ?? session.map.tokens.find((token) => token.recordId === entry.recordId)?.id ?? null)}>
          {portrait ? (
            <Picture session={session} id={portrait} alt="" still />
          ) : tokenArt ? (
            <img src={tokenArt} alt="" draggable={false} />
          ) : record && record.type === "npc" && (record.data.token || record.data.picture) ? (
            <img src={session.recordArtUrl(record.id)} alt="" draggable={false} onError={(event) => (event.currentTarget.style.display = "none")} />
          ) : (
            <span>{entry.name.slice(0, 1)}</span>
          )}
        </button>
        <span className="ct-name">
          <b>
            {entry.name}
            {aimers.length ? (
              <span className="ct-targeted" title={`Targeted by ${aimers.map((aimer) => aimer.name).join(", ")}`} aria-label={`Targeted by ${aimers.map((aimer) => aimer.name).join(", ")}`}>
                {aimers.slice(0, 4).map((aimer) => (
                  <i key={aimer.id} style={{ color: aimer.color }} />
                ))}
              </span>
            ) : null}
          </b>
          <small>
            {gm ? (
              <button type="button" className={`ct-faction faction-${entry.faction}`} data-action="faction-cycle" title="Click to change its side: foe, neutral, friend, none" aria-label={`${FACTION_LABEL[entry.faction]}: change side`} onClick={() => session.ct("update", { id: entry.id, patch: { faction: FACTION_NEXT[entry.faction] } })}>
                <i aria-hidden="true" />
                {FACTION_LABEL[entry.faction]}
              </button>
            ) : (
              FACTION_LABEL[entry.faction]
            )}
            {entry.hidden ? " · hidden" : ""}
          </small>
        </span>
        <BuffBar session={session} at={{ entryId: entry.id }} compact />
        {entry.ac !== undefined && !entry.fate && !entry.iron ? (
          <span className="ct-stat" title="Armour class">
            <Icon name="shield" size={14} />
            {entry.ac}
          </span>
        ) : null}
        {entry.customCols?.length
          ? entry.customCols.map((col, idx) => (
              <span key={`${col.label}-${idx}`} className="ct-stat ct-custom-col" data-ct-col={col.label} title={`${col.label}: ${col.value}`} style={col.color ? { color: col.color } : undefined}>
                <small>{col.label}</small> {col.value}
              </span>
            ))
          : null}
        {entry.cairn ? (
          // Cairn: STR now (damage past HP comes off it); a detachment is marked.
          <span className="ct-stat" data-cairn-str={entry.cairn.str} title={`STR ${entry.cairn.str} of ${entry.cairn.max}${entry.cairn.detachment ? " · a detachment" : ""}${entry.cairn.lostTurn ? " · loses the first turn (failed DEX save)" : ""}`}>
            STR {entry.cairn.str}
            {entry.cairn.detachment ? " ⚑" : ""}
          </span>
        ) : null}
        {entry.iron && entry.iron.rank ? (
          // Ironsworn: a foe is its rank and its progress track (harm marks it), not hit points.
          <span className="ct-iron" data-iron-rank={entry.iron.rank} data-iron-ticks={entry.iron.ticks ?? 0}>
            {gm ? (
              <select className="cc-field" value={entry.iron.rank} aria-label={`${entry.name} rank`} title={`Inflicts ${entry.iron.harm ?? 2} harm`} onChange={(event) => void session.ironsworn("foe-rank", "", { target: entry.id, rank: event.target.value })}>
                {(RANKS as string[]).map((rank) => (
                  <option key={rank} value={rank}>
                    {RANK_NAMES[rank as keyof typeof RANK_NAMES]}
                  </option>
                ))}
              </select>
            ) : (
              <small>{RANK_NAMES[entry.iron.rank as keyof typeof RANK_NAMES]}</small>
            )}
            <ProgressBoxes ticks={entry.iron.ticks ?? 0} label={`${entry.name}'s progress`} />
            {gm && !entry.iron.defeated ? (
              <>
                <button type="button" data-action="foe-mark" aria-label={`Mark progress on ${entry.name}`} title="Mark progress (one harm, by its rank)" onClick={() => void session.ironsworn("foe-mark", "", { target: entry.id, times: 1 })}>
                  +
                </button>
                <select
                  className="cc-field"
                  value=""
                  aria-label={`${entry.name} inflicts harm on`}
                  title={`Inflict its harm (${entry.iron.harm ?? 2}) on a character: health down, then Endure Harm`}
                  data-action="foe-inflict"
                  onChange={(event) => event.target.value && void session.ironsworn("inflict", "", { target: entry.id, id: event.target.value })}
                >
                  <option value="">Harm…</option>
                  {session.combat.entries
                    .filter((item) => item.iron && !item.iron.rank && item.recordId)
                    .map((item) => (
                      <option key={item.id} value={item.recordId ?? ""}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </>
            ) : null}
          </span>
        ) : entry.iron ? (
          // Ironsworn: a character's initiative (in control) and momentum.
          <span className="ct-iron" data-iron-control={entry.iron.control ? "1" : "0"} title={tracker?.control?.title}>
            <b className={entry.iron.control ? "iron-on" : ""}>{entry.iron.control ? tracker?.control?.on : tracker?.control?.off}</b>
            <small> · momentum {entry.iron.momentum ?? 0} · health {entry.iron.health ?? 0} · spirit {entry.iron.spirit ?? 0}</small>
          </span>
        ) : null}
        {entry.iron ? (
          <span className="ct-status" style={{ "--ct-health": hpColor } as React.CSSProperties}>
            {entry.health.status}
          </span>
        ) : entry.hp !== undefined && !entry.fate ? (
          <span className="ct-stat ct-hp" title={`${entry.health.status}: ${(entry.hp ?? 0) - (entry.wounds ?? 0)} of ${entry.hp}${entry.temp ? `, ${entry.temp} temporary` : ""}`} style={{ "--ct-health": hpColor } as React.CSSProperties}>
            <Icon name="heart" size={14} />
            {(entry.hp ?? 0) - (entry.wounds ?? 0)}/{entry.hp}
            {entry.temp ? <span className="ct-temp"> (+{entry.temp})</span> : null}
          </span>
        ) : entry.health.status ? (
          <span className="ct-status" style={{ "--ct-health": hpColor } as React.CSSProperties}>
            {entry.health.status}
            {entry.bar !== undefined ? (
              // The share of its hit points left (the GM's Settings show players a bar).
              <span className="ct-bar" role="meter" aria-label={`${entry.name}'s health`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(entry.bar * 100)}>
                <span style={{ width: `${Math.round(entry.bar * 100)}%`, background: hpColor }} />
              </span>
            ) : null}
          </span>
        ) : null}
        {entry.concentrating ? (
          <span className="ct-conc-badge" data-concentrating={entry.concentrating} title={`Concentrating on ${entry.concentrating}${gm || entry.mine ? " (click to end)" : ""}`}>
            <span className="ct-conc-tag">C: {entry.concentrating}</span>
            {gm || entry.mine ? (
              <button
                type="button"
                className="ct-conc-drop"
                aria-label={`End ${entry.name}'s concentration on ${entry.concentrating}`}
                onClick={(event) => {
                  event.stopPropagation();
                  session.ct("update", { id: entry.id, patch: { concentration: "" } });
                }}
              >
                ×
              </button>
            ) : null}
          </span>
        ) : null}
        {entry.delayed ? (
          <span className="ct-delayed" title="Delaying: out of the order until Act now">
            Delaying
          </span>
        ) : null}
        {(gm || entry.mine) && session.combat.active === entry.id && !entry.delayed ? (
          // FG's and Foundry's Delay: this creature waits; the turn passes on.
          <button type="button" className="ct-delay" data-action="delay" title="Delay: wait, out of the order, and act later with Act now" aria-label={`${entry.name}: delay`} onClick={() => session.ct("delay", { id: entry.id })}>
            <Icon name="hourglass" size={15} />
          </button>
        ) : null}
        {(gm || entry.mine) && entry.delayed ? (
          <button type="button" className="ct-act-now play-button" data-action="act-now" title="Act now: take the turn at once, after the one acting; this becomes its initiative" aria-label={`${entry.name}: act now`} onClick={() => session.ct("act-now", { id: entry.id })}>
            <Icon name="next" size={15} />
          </button>
        ) : null}
        {tracker?.reaction && (gm || entry.mine) ? (
          // FG 5E's React? box: its reaction spent this round; it comes back as its turn starts.
          <label className="ct-reaction" title={tracker.reaction.title}>
            <input type="checkbox" checked={Boolean(entry.reacted)} data-action="reaction" aria-label={`${entry.name}: ${tracker.reaction.label}`} onChange={(event) => session.ct("reaction", { id: entry.id, on: event.target.checked })} />
            {tracker.reaction.label}
          </label>
        ) : null}
        {/* The game's row buttons (a dying character's save, Turn undead on the cleric's turn, an NPC's morale), as its manifest lists them. */}
        <TrackerButtons actions={tracker?.rowActions} scope={scope} className="ct-death-save" />
        {gm ? (
          <span className="ct-tools">
            <button type="button" aria-label={entry.hidden ? `Show ${entry.name} to players` : `Hide ${entry.name} from players`} title={entry.hidden ? "Show to players" : "Hide from players"} onClick={() => session.ct("update", { id: entry.id, patch: { hidden: !entry.hidden } })}>
              <Icon name={entry.hidden ? "eye-off" : "eye"} size={15} />
            </button>
            <button
              type="button"
              className={panels.targets ? "ct-sec-btn on" : "ct-sec-btn"}
              data-ct-toggle="targets"
              aria-pressed={panels.targets}
              aria-label={`Targeting for ${entry.name}`}
              title={`Targeting (${entry.targets.length}) — click to view/edit targets; drag onto another row to target`}
              draggable
              onDragStart={(e) => {
                e.stopPropagation();
                e.dataTransfer.setData(CT_TARGET_DRAG, entry.id);
                e.dataTransfer.effectAllowed = "link";
              }}
              onClick={() => togglePanel("targets")}
            >
              <Icon name="target" size={15} />
              {entry.targets.length > 0 ? <em className="ct-sec-count">{entry.targets.length}</em> : null}
            </button>
            {record?.type === "npc" ? (
              <>
                <button
                  type="button"
                  className={showFootprint ? "ct-sec-btn on" : "ct-sec-btn"}
                  data-ct-toggle="footprint"
                  aria-pressed={showFootprint}
                  aria-label={`Footprint and reach for ${entry.name}`}
                  title="Footprint & Reach (space and reach on the map)"
                  onClick={() => togglePanel("footprint")}
                >
                  <Icon name="fit" size={15} />
                </button>
                <button
                  type="button"
                  className={showOffense ? "ct-sec-btn on" : "ct-sec-btn"}
                  data-ct-toggle="offense"
                  aria-pressed={showOffense}
                  aria-label={`Offense and attacks for ${entry.name}`}
                  title="Offense, clickable attacks, AoO, and special abilities"
                  onClick={() => togglePanel("offense")}
                >
                  <Icon name="combat" size={15} />
                </button>
                <button
                  type="button"
                  className={showDefense ? "ct-sec-btn on" : "ct-sec-btn"}
                  data-ct-toggle="defense"
                  aria-pressed={showDefense}
                  aria-label={`Defense and saves for ${entry.name}`}
                  title="Defense, AC breakdown, clickable saves, and special qualities"
                  onClick={() => togglePanel("defense")}
                >
                  <Icon name="shield" size={15} />
                </button>
              </>
            ) : null}
            <button
              type="button"
              className={showEffects ? "ct-sec-btn on" : "ct-sec-btn"}
              data-ct-toggle="effects"
              aria-pressed={showEffects}
              aria-label={`Effects and timers for ${entry.name}`}
              title={`Effects & Timers (${entry.effects.length}) — click to manage durations, tick timing, and targets`}
              onClick={() => togglePanel("effects")}
            >
              <Icon name="flask" size={15} />
              {entry.effects.length > 0 ? <em className="ct-sec-count">{entry.effects.length}</em> : null}
            </button>
            <button type="button" className={open ? "ct-sec-btn on" : "ct-sec-btn"} aria-label={`More actions for ${entry.name}`} title="Full inspector & vitals (HP, AC, damage/heal, saves, remove)" aria-expanded={open} onClick={toggleSettings}>
              <Icon name="settings" size={15} />
            </button>
          </span>
        ) : entry.mine ? (
          <span className="ct-tools">
            <button type="button" title={tracker?.initiative?.ownTitle ?? "Roll my initiative"} onClick={(event) => session.ct("init", { which: entry.id, ...(event.shiftKey ? { force: true } : {}) })}>
              {tracker?.initiative?.own ?? "d10"}
            </button>
          </span>
        ) : null}
      </div>
      {entry.fate ? <FateLine entry={entry} session={session} /> : null}
      {entry.targets.length > 0 || (gm && (entry.attacks?.length || entry.powers?.length)) ? (
        <div className="ct-actions">
          {(() => {
            const dragAction = (payload: ActionDrop) => (event: React.DragEvent) => {
              event.stopPropagation();
              event.dataTransfer.setData(ACTION_DRAG, JSON.stringify(payload));
              event.dataTransfer.effectAllowed = "copy";
            };
            return (
              <>
                {gm && entry.attacks?.length ? (
                  <span className="ct-actions-label" aria-hidden="true">
                    <Icon name="combat" size={12} /> Attacks
                  </span>
                ) : null}
                {tracker?.attacks
                  ? entry.attacks?.map((attack) => {
                      // Attacks that always hit (Cairn): the die less Armor, with the game's die modes beside it.
                      const style = tracker.attacks!;
                      const words = { ...scope, entry: attack as unknown as CombatEntry };
                      return (
                        <span key={attack.key} className="ct-attack" {...{ [`data-${style.attr}`]: attack.key }}>
                          <button type="button" className="ct-atk-hit" data-action={style.hook} draggable onDragStart={dragAction({ kind: "attack", entryId: entry.id, weapon: attack.key })} onClick={() => session.ct("attack", { id: entry.id, weapon: attack.key })} title={`${textOfWords(style.title, words)} (or drag onto a creature/token)`}>
                            {wordsOf(style.label, words)}
                          </button>
                          {style.modes.map((mode) => (
                            <button key={mode.mode} type="button" className="ct-atk-full" data-mode={mode.mode} draggable onDragStart={dragAction({ kind: "attack", entryId: entry.id, weapon: attack.key, mode: mode.mode })} onClick={() => session.ct("attack", { id: entry.id, weapon: attack.key, mode: mode.mode })} title={`${mode.title} (or drag onto a creature/token)`}>
                              {mode.label}
                            </button>
                          ))}
                        </span>
                      );
                    })
                  : entry.attacks?.map((attack) => (
                  <span key={attack.key} className="ct-attack">
                    <button
                      type="button"
                      className="ct-atk-hit"
                      draggable
                      onDragStart={dragAction({ kind: "attack", entryId: entry.id, weapon: attack.key })}
                      onClick={() => session.ct("attack", { id: entry.id, weapon: attack.key })}
                      title={`${attack.thaco !== undefined ? `${attack.name}: attack (THAC0 ${attack.thaco}${attack.bonus ? `, ${attack.bonus > 0 ? "+" : ""}${attack.bonus} to hit` : ""})` : `${attack.name}: attack`} — click to roll on targets, or drag onto any creature/token`}
                    >
                      {attack.thaco !== undefined ? (
                        <>
                          {attack.name}
                          {attack.bonus ? ` ${attack.bonus > 0 ? "+" : ""}${attack.bonus}` : ""}
                        </>
                      ) : (
                        <>
                          {attack.name} {attack.bonus >= 0 ? "+" : ""}
                          {attack.bonus}
                        </>
                      )}
                    </button>
                    {attack.damage ? (
                      <button type="button" className="ct-atk-dmg" draggable onDragStart={dragAction({ kind: "damage", entryId: entry.id, weapon: attack.key })} onClick={() => session.ct("damage-roll", { id: entry.id, weapon: attack.key })} title={`${attack.name}: damage — click or drag onto a creature/token`}>
                        {attack.damage}
                      </button>
                    ) : null}
                    {attack.bonuses && attack.bonuses.length > 1 ? (
                      <button type="button" className="ct-atk-full" data-full-attack={attack.key} draggable onDragStart={dragAction({ kind: "attack", entryId: entry.id, weapon: attack.key, full: true })} onClick={() => session.ct("attack", { id: entry.id, weapon: attack.key, full: true })} title={`${attack.name}: full attack (${attack.bonuses.map((bonus) => (bonus >= 0 ? `+${bonus}` : bonus)).join("/")}) — click or drag onto a creature/token`}>
                        Full
                      </button>
                    ) : null}
                  </span>
                ))}
                {has(manifest, "multiAttack") && gm && (entry.attacks?.length ?? 0) > 1 ? (
                  // A creature's whole round (claw, claw, bite) at its first target (2E, Basic Fantasy).
                  <span className="ct-attack">
                    <button type="button" className="ct-atk-full" data-full-attack="all" draggable onDragStart={dragAction({ kind: "attack", entryId: entry.id, weapon: "0", full: true })} onClick={() => session.ct("attack", { id: entry.id, weapon: "0", full: true })} title="Every attack this round — click or drag onto a creature/token">
                      All attacks
                    </button>
                  </span>
                ) : null}
                {entry.powers?.map((power) => (
                  <span key={power.key} className="ct-attack ct-power">
                    <button
                      type="button"
                      data-action="npc-cast"
                      disabled={power.uses > 0 && power.used >= power.uses}
                      draggable={!(power.uses > 0 && power.used >= power.uses)}
                      onDragStart={dragAction({ kind: "cast", entryId: entry.id, power: power.key })}
                      onClick={() => session.ct("cast", { id: entry.id, power: power.key })}
                      title={`${power.name}: use it on ${entry.name}'s targets, or drag onto any creature/token${power.save ? ` (save: ${power.save})` : ""}${power.uses ? `; ${power.uses - power.used} of ${power.uses} left today` : ""}`}
                    >
                      ✦ {power.name}
                      {power.uses ? ` ${power.uses - power.used}/${power.uses}` : ""}
                    </button>
                  </span>
                ))}
              </>
            );
          })()}
          {entry.targets.map((id) => {
            const target = session.combat.entries.find((item) => item.id === id);
            return target ? (
              <span key={id} className="ct-target" title={`${entry.name} is targeting ${target.name}`}>
                Target → {target.name}
                {gm || entry.mine ? (
                  <button type="button" aria-label={`Drop ${target.name}`} onClick={() => session.ct("target", { sourceId: entry.id, targetId: target.id, on: false })}>
                    ×
                  </button>
                ) : null}
              </span>
            ) : null;
          })}
        </div>
      ) : null}
      {entry.effects.length > 0 ? (
        <div className="ct-effects">
          {entry.effects.map((item) => (
            <span key={item.id} className={["ct-effect", item.inactive ? "inactive" : "", item.skip ? "skip" : ""].filter(Boolean).join(" ")} data-effect-state={item.inactive ? "inactive" : item.skip ? "skip" : "active"} title={`${item.duration ? `${item.duration} round${item.duration === 1 ? "" : "s"} left` : "Until removed"}${item.apply ? ` · goes after ${item.apply === "roll" ? "one roll" : item.apply === "action" ? "one action" : "a single use"}` : ""}`}>
              {/* FG's effect state: active, inactive (kept, counting for nothing), skipped once (from the next turn). */}
              {gm ? (
                <button type="button" className="ct-effect-state" aria-label={`${item.label}: ${item.inactive ? "inactive" : item.skip ? "skipped once" : "active"}`} title={item.inactive ? "Inactive: click to skip it once" : item.skip ? "Skipped once (counts from the next turn): click to make it active" : "Active: click to make it inactive"} onClick={() => session.effects("update", { to: { entryId: entry.id }, effectId: item.id, patch: item.inactive ? { inactive: false, skip: true } : item.skip ? { skip: false } : { inactive: true } })}>
                  {item.inactive ? "○" : item.skip ? "◐" : "●"}
                </button>
              ) : null}
              <span title={item.label} data-effect-text>{effectText(item)}</span>
              {/* Human-readable duration (8h, 1h, 10m, 5 rds), with exact rounds in the hover tooltip. */}
              {item.duration ? (() => {
                const secs = Math.max(1, Number((rulesetFor(session.ruleset).actions as { roundSeconds?: number } | undefined)?.roundSeconds) || 6);
                const totalSecs = item.duration * secs;
                if (item.units) {
                  const unitSecs = ({ minute: 60, hour: 3600, day: 86400 } as const)[item.units];
                  const factor = Math.max(1, Math.round(unitSecs / secs));
                  if (totalSecs >= unitSecs) return <small>{Math.ceil(item.duration / factor)}{({ minute: "m", hour: "h", day: "d" } as const)[item.units]}</small>;
                }
                if (totalSecs >= 86400) {
                  const d = Math.floor(totalSecs / 86400);
                  const h = Math.floor((totalSecs % 86400) / 3600);
                  return <small>{h ? `${d}d ${h}h` : `${d}d`}</small>;
                }
                if (totalSecs >= 3600) {
                  const h = Math.floor(totalSecs / 3600);
                  const m = Math.floor((totalSecs % 3600) / 60);
                  return <small>{m ? `${h}h ${m}m` : `${h}h`}</small>;
                }
                if (totalSecs >= 60) return <small>{Math.ceil(totalSecs / 60)}m</small>;
                return <small>{item.duration} {item.duration === 1 ? "rd" : "rds"}</small>;
              })() : null}
              {gm ? (
                <button type="button" aria-label={`Remove ${item.label}`} onClick={() => session.ct("effect-remove", { id: entry.id, effectId: item.id })}>
                  ×
                </button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
      {gm && (showTargets || showFootprint || showOffense || showDefense || showEffects || open) ? (
        <div className="ct-more">
          {showTargets ? (
            <div className="ct-drawer ct-targets-drawer" data-ct-section="targets" aria-label="Targeting">
              <div className="ct-drawer-head">
                <span className="ct-creature-title">
                  <Icon name="target" size={13} /> Targets ({entry.targets.length})
                </span>
                <div className="ct-drawer-actions">
                  <select
                    aria-label={`Add target for ${entry.name}`}
                    value=""
                    onChange={(e) => {
                      if (e.target.value) session.ct("target", { sourceId: entry.id, targetId: e.target.value, on: true });
                    }}
                  >
                    <option value="">+ Target combatant…</option>
                    {session.combat.entries
                      .filter((other) => other.id !== entry.id && !entry.targets.includes(other.id))
                      .map((other) => (
                        <option key={other.id} value={other.id}>
                          {other.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="ghost"
                    disabled={!session.combat.active || session.combat.active === entry.id}
                    title="Have the active creature target this combatant"
                    onClick={() => session.ct("target", { sourceId: session.combat.active, targetId: entry.id })}
                  >
                    Active → Here
                  </button>
                  {entry.targets.length > 0 ? (
                    <button type="button" className="ghost" title="Clear all targets" onClick={() => session.ct("clear-targets", { id: entry.id })}>
                      Clear all
                    </button>
                  ) : null}
                </div>
              </div>
              {entry.targets.length > 0 ? (
                <div className="ct-target-list">
                  {entry.targets.map((tid) => {
                    const target = session.combat.entries.find((e) => e.id === tid);
                    return (
                      <span key={tid} className="ct-target">
                        {target?.name ?? tid}
                        <button type="button" aria-label={`Untarget ${target?.name ?? tid}`} onClick={() => session.ct("target", { sourceId: entry.id, targetId: tid, on: false })}>
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="hint ct-empty-hint">No targets selected — pick one above or drag the crosshair icon onto another combatant.</p>
              )}
            </div>
          ) : null}

          {record?.type === "npc" && (showFootprint || showOffense || showDefense) ? (
            showFootprint && showOffense && showDefense ? (
              <CreatureDetails
                session={session}
                recordId={record.id}
                name={entry.name}
                spent={entry.spent ?? []}
                onSpend={(action, on) => session.ct("spend", { id: entry.id, action, on })}
                entryId={entry.id}
                attacks={(entry.attacks ?? []) as { key: string; name: string; bonus?: number; damage?: string }[]}
                targets={entry.targets ?? []}
                section="all"
                reacted={Boolean(entry.reacted)}
                aooUsed={entry.aooUsed ?? 0}
                aooMax={entry.aooMax ?? 1}
              />
            ) : (
              <>
                {showFootprint ? (
                  <CreatureDetails session={session} recordId={record.id} name={entry.name} entryId={entry.id} section="footprint" />
                ) : null}
                {showOffense ? (
                  <CreatureDetails
                    session={session}
                    recordId={record.id}
                    name={entry.name}
                    spent={entry.spent ?? []}
                    onSpend={(action, on) => session.ct("spend", { id: entry.id, action, on })}
                    entryId={entry.id}
                    attacks={(entry.attacks ?? []) as { key: string; name: string; bonus?: number; damage?: string }[]}
                    targets={entry.targets ?? []}
                    section="offense"
                    reacted={Boolean(entry.reacted)}
                    aooUsed={entry.aooUsed ?? 0}
                    aooMax={entry.aooMax ?? 1}
                  />
                ) : null}
                {showDefense ? (
                  <CreatureDetails
                    session={session}
                    recordId={record.id}
                    name={entry.name}
                    entryId={entry.id}
                    targets={entry.targets ?? []}
                    section="defense"
                  />
                ) : null}
              </>
            )
          ) : null}

          {showEffects ? <EffectsDrawer session={session} entry={entry} /> : null}

          {open ? (
            <>
              {record?.type === "character" ? (
                <button type="button" data-action="open-sheet" onClick={() => windows.open("sheet", record.name, record.id)}>
                  <Icon name="scroll" size={14} /> Sheet
                </button>
              ) : null}
              <form
                className="ct-adjust"
                onSubmit={(event) => {
                  event.preventDefault();
                  apply("damage");
                }}
              >
                <input aria-label="Amount" type="number" min={0} value={amount} placeholder="0" onChange={(event) => setAmount(event.target.value)} />
                <button type="submit" className="danger">
                  Damage
                </button>
                <button type="button" onClick={() => apply("heal")}>
                  Heal
                </button>
              </form>
              <div className="ct-adjust">
                <select aria-label="Save" value={saveChoice} onChange={(event) => setSaveStat(event.target.value)}>
                  {saveChoices.map((stat) => (
                    <option key={stat} value={stat}>
                      {SAVE_LABELS[stat] ?? `${stat[0].toUpperCase() + stat.slice(1)} save`}
                    </option>
                  ))}
                </select>
                <label>
                  {saves.modLabel}
                  <input type="number" value={saveCl} onChange={(event) => setSaveCl(event.target.value)} style={{ width: "3.6rem" }} aria-label={saves.modAria} />
                </label>
                <button type="button" onClick={() => session.ct("save", { id: entry.id, attribute: saveChoice, cl: Number(saveCl) || 0 })}>
                  {saves.button}
                </button>
              </div>
              <div className="ct-adjust">
                <label>
                  Bonus
                  <NumberBox value={entry.init ?? 0} onSet={(init) => session.ct("update", { id: entry.id, patch: { init } })} width="3.6rem" />
                </label>
                <label>
                  Wounds
                  <NumberBox value={entry.wounds ?? 0} onSet={(wounds) => session.ct("set-health", { id: entry.id, wounds })} width="3.6rem" />
                </label>
                <label>
                  Temp
                  <NumberBox value={entry.temp ?? 0} onSet={(temp) => session.ct("set-health", { id: entry.id, temp })} width="3.6rem" />
                </label>
                {entry.recordId && session.records[entry.recordId]?.type === "character" ? null : (
                  <>
                    <label>
                      HP
                      <NumberBox value={entry.hp ?? 0} onSet={(hp) => session.ct("update", { id: entry.id, patch: { hp } })} width="4rem" />
                    </label>
                    <label>
                      AC
                      <NumberBox value={entry.ac ?? 10} onSet={(ac) => session.ct("update", { id: entry.id, patch: { ac } })} width="3.6rem" />
                    </label>
                  </>
                )}
                <select aria-label="Faction" value={entry.faction} onChange={(event) => session.ct("update", { id: entry.id, patch: { faction: event.target.value } })}>
                  <option value="friend">Friend</option>
                  <option value="neutral">Neutral</option>
                  <option value="foe">Foe</option>
                  <option value="none">Unknown</option>
                </select>
                <button type="button" onClick={(event) => session.ct("init", { which: entry.id, ...(event.shiftKey ? { force: true } : {}) })}>
                  Roll init
                </button>
                <ConfirmButton className="danger" action="remove-entry" label={<><Icon name="trash" size={14} /> Remove</>} ask={`Remove ${entry.name}`} onConfirm={() => session.ct("remove", { id: entry.id })} />
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
