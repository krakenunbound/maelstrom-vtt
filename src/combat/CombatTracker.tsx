import { RestParty } from "../bookkeeping/RestParty";
import { useState, useSyncExternalStore } from "react";
import { speakingAs } from "../ui/chat/voice";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { PANELS } from "../rulesets";
import type { Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { TurnTimer } from "./TurnTimer";
import { SET_FACTION_DRAG } from "../effects/drops";
import { TrackerButtons } from "../core/tracker/actions";
import { CombatRow } from "./CombatRow";
import { ConfirmButton, RoundBox } from "./TrackerControls";

// FG's combat tracker: the round, everyone in initiative order with the
// active one marked, and the GM's controls along the bottom.
export function CombatTracker({ session }: { session: Session }) {
  // A game may replace the tracker with a window of its own, as FG 2E's CTA (Forged in the Dark has no initiative: its Score panel).
  const Replaced = PANELS[rulesetFor(session.ruleset).tracker?.replace ?? ""];
  if (Replaced) return <Replaced session={session} />;
  return <InitiativeTracker session={session} />;
}
function InitiativeTracker({ session }: { session: Session }) {
  const gm = session.role === "dm";
  const { combat } = session;
  // The game's tracker (its manifest): the roll-all button's words, header controls and buttons.
  const tracker = rulesetFor(session.ruleset).tracker;
  const [search, setSearch] = useState("");
  const [count, setCount] = useState(1);
  const [place, setPlace] = useState(true);
  const [dropping, setDropping] = useState(false);
  const npcs = Object.values(session.records)
    .filter((record) => record.type === "npc" && (!search || record.name.toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 60);
  const mine = combat.entries.find((entry) => entry.mine && entry.id === combat.active);
  // The header's own buttons act on: a player's own creature (the one whose turn it is first); the GM's, whose turn it is.
  // A player with several characters: the one they speak as (the chat's identity), else their first.
  const speaking = useSyncExternalStore(speakingAs.subscribe, speakingAs.get);
  const ownEntry = gm ? combat.entries.find((entry) => entry.id === combat.active) : (mine ?? combat.entries.find((entry) => entry.mine && entry.name === speaking) ?? combat.entries.find((entry) => entry.mine));

  return (
    <div
      className={dropping ? "combat-tracker dropping" : "combat-tracker"}
      data-round={combat.round}
      onDragOver={(event) => {
        if (!gm || ![...event.dataTransfer.types].includes("application/x-kraken-record")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        setDropping(false);
        const recordId = event.dataTransfer.getData("application/x-kraken-record");
        if (!gm || !recordId) return;
        event.preventDefault();
        session.ct("add", { recordId, count: 1, place });
      }}
    >
      <header className="ct-head">
        <span className="ct-round" data-round={combat.round}>
          {gm && combat.round > 1 ? (
            <button type="button" className="ghost ct-round-step" data-action="round-back" title="Round back: undo the turn changes back to the last turn of the round before (effects that ran out come back, ongoing damage is healed)" aria-label="Round back" onClick={() => session.ct("round-back")}>
              ‹
            </button>
          ) : null}
          <Icon name="flag" size={16} /> {gm && combat.round > 0 ? <RoundBox round={combat.round} onSet={(round) => session.ct("set-round", { round })} /> : combat.round > 0 ? `Round ${combat.round}` : "Not started"}
          {gm && combat.round > 0 ? (
            <button type="button" className="ghost ct-round-step" data-action="round-next" title="Next round: the rest of this round passes, and the first in the order starts" aria-label="Next round" onClick={() => session.ct("round")}>
              ›
            </button>
          ) : null}
        </span>
        {/* The turn timer (Settings > Combat): the active creature's time left, the same on every seat. */}
        <TurnTimer timer={combat.timer} />
        {ownEntry && tracker?.ownActions?.length ? (
          // The ruleset's buttons for the viewer's own creature (a player's character; the GM's, whose turn it is).
          <span className="ct-own" aria-label={`${ownEntry.name}'s actions`}>
            <small className="ct-own-name">{ownEntry.name}</small>
            <TrackerButtons actions={tracker.ownActions} scope={{ session, gm, myCharacterId: "", entry: ownEntry }} className="ct-own-button" />
          </span>
        ) : null}
        {gm ? (
          <span className="ct-head-tools">
            <button type="button" onClick={() => session.ct("init", { which: "npcs" })} disabled={combat.entries.length === 0}>
              Roll NPC init
            </button>
            <button type="button" data-action="init-pcs" title="Roll the characters' initiative" onClick={() => session.ct("init", { which: "pcs" })} disabled={combat.entries.length === 0}>
              Roll PC init
            </button>
            <button type="button" className="ghost" data-action="init-clear" title="Clear everyone's initiative (and who has rolled this round)" onClick={() => session.ct("init-clear")} disabled={combat.entries.length === 0}>
              Clear init
            </button>
            <button type="button" data-action="init-all" onClick={() => session.ct("init", { which: "all" })} disabled={combat.entries.length === 0} title={tracker?.initiative?.rollAllTitle}>
              {tracker?.initiative?.rollAll ?? "Roll all"}
            </button>
            {(tracker?.headerParts ?? []).map((ref) => {
              const Part = PANELS[ref];
              return Part ? <Part key={ref} session={session} /> : null;
            })}
            <TrackerButtons actions={tracker?.headerActions} scope={{ session, gm, myCharacterId: "" }} />
            {combat.round > 0 ? (
              <button type="button" data-action="prev-turn" title="Back: undo the last turn change (effects that ran out come back, ongoing damage is healed); what happened during the turn stays" onClick={() => session.ct("prev")}>
                <span className="flip"><Icon name="next" size={14} /></span> Back
              </button>
            ) : null}
            <button type="button" className="play-button" data-action="next-turn" onClick={() => session.ct("next")} disabled={combat.entries.length === 0}>
              {combat.round > 0 ? "Next turn" : "Start combat"} <Icon name="next" size={14} />
            </button>
          </span>
        ) : mine ? (
          <button type="button" className="play-button" onClick={() => session.ct("next")}>
            End my turn <Icon name="next" size={14} />
          </button>
        ) : null}
      </header>
      <ol className="ct-list">
        {combat.entries.length === 0 ? <li className="hint">No one is in the fight yet.</li> : null}
        {combat.entries.map((entry) => (
          <CombatRow key={entry.id} entry={entry} session={session} active={entry.id === combat.active} />
        ))}
      </ol>
      {gm ? (
        <footer className="ct-foot">
          <div className="ct-add">
            <input type="search" placeholder="Add creature (e.g. Goblin 7hp 15ac)" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search NPCs" list="ct-npcs" />
            <datalist id="ct-npcs">
              {npcs.map((record) => (
                <option key={record.id} value={record.name} />
              ))}
            </datalist>
            <input type="number" min={1} max={20} value={count} onChange={(event) => setCount(Math.max(1, Number(event.target.value) || 1))} aria-label="How many" style={{ width: "3.6rem" }} />
            <label className="check">
              <input type="checkbox" checked={place} onChange={(event) => setPlace(event.target.checked)} /> tokens
            </label>
            <button
              type="button"
              onClick={() => {
                const raw = search.trim();
                if (!raw) return;
                const match = Object.values(session.records).find((record) => record.type === "npc" && record.name.toLowerCase() === raw.toLowerCase());
                if (match) session.ct("add", { recordId: match.id, count, place });
                else {
                  // Zero-prep quick syntax: "Goblin 7hp 15ac" or "Bandit hp 11 ac 12".
                  let hp = 1;
                  let ac = 10;
                  let clean = raw;
                  clean = clean.replace(/\b(?:hp\s*[:=]?\s*(\d+)|(\d+)\s*hp)\b/i, (_, a, b) => {
                    hp = Math.max(1, Number(a ?? b) || 1);
                    return "";
                  });
                  clean = clean.replace(/\b(?:ac\s*[:=]?\s*(\d+)|(\d+)\s*ac)\b/i, (_, a, b) => {
                    ac = Math.max(0, Number(a ?? b) || 10);
                    return "";
                  });
                  const name = clean.replace(/\s+/g, " ").trim() || raw;
                  session.ct("add", { entry: { name, faction: "foe", hp, ac }, count, place });
                }
                setSearch("");
              }}
            >
              <Icon name="plus" size={14} /> Add
            </button>
            <button type="button" onClick={() => session.ct("add-party")}>
              Add the party
            </button>
          </div>
          <div className="ct-add">
            <button type="button" onClick={() => session.ct("round")} disabled={combat.round === 0}>
              Next round
            </button>
            {/* FG's Next round menu: several rounds at once (a long rest of the fight's clock, a spell running out). */}
            <select aria-label="Advance rounds" data-action="advance-rounds" value="" disabled={combat.round === 0} onChange={(event) => event.target.value && session.ct("advance-rounds", { count: Number(event.target.value) })}>
              <option value="">Advance…</option>
              {[5, 10, 15, 20].map((count) => (
                <option key={count} value={count}>
                  {count} rounds
                </option>
              ))}
            </select>
            <button type="button" onClick={() => session.ct("end", { removeNpcs: false })} disabled={combat.round === 0}>
              End combat
            </button>
            <ConfirmButton className="danger" action="clear-npcs" label="Clear NPCs" ask="End and remove every NPC" disabled={combat.entries.length === 0} onConfirm={() => session.ct("end", { removeNpcs: true })} />
            <ConfirmButton action="remove-foes" label="Delete foes" ask="Delete every foe" disabled={!combat.entries.some((entry) => entry.faction === "foe")} onConfirm={() => session.ct("remove-faction", { faction: "foe" })} />
            <ConfirmButton action="remove-nonfriend" label="Delete non-friendly" ask="Delete all but friends" disabled={!combat.entries.some((entry) => entry.faction !== "friend")} onConfirm={() => session.ct("remove-faction", { faction: "nonfriend" })} />
            <ConfirmButton action="clear-effects" label="Clear effects" ask="Take off every effect" disabled={!combat.entries.some((entry) => entry.effects.length > 0)} onConfirm={() => session.ct("clear-effects")} />
            {/* FG's faction chips: drag one onto the map, the whole side goes there in formation. */}
            <span className="ct-faction-chips" aria-label="Drag a side onto the map">
              {(["friend", "neutral", "foe"] as const).map((side) => (
                <span key={side} className={`ct-faction-chip ${side}`} draggable data-faction={side} title={`Drag onto the map: every ${side} in formation`} onDragStart={(event) => {
                  event.dataTransfer.setData("application/x-kraken-faction", side);
                  event.dataTransfer.effectAllowed = "copy";
                }}>
                  {side === "friend" ? "Friends" : side === "neutral" ? "Neutral" : "Foes"}
                </span>
              ))}
            </span>
            {/* A side's icon: drag it onto a creature's row or its token, and that creature is on that side. */}
            <span className="ct-side-icons" role="group" aria-label="Drag a side onto a creature">
              {(["friend", "neutral", "foe"] as const).map((side) => (
                <span
                  key={side}
                  className={`ct-side-icon ${side}`}
                  draggable
                  data-set-faction={side}
                  title={`Drag onto a creature's row or token: it becomes ${side === "foe" ? "a foe" : side === "friend" ? "a friend" : "neutral"}`}
                  aria-label={`Make ${side}`}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(SET_FACTION_DRAG, side);
                    event.dataTransfer.effectAllowed = "copy";
                  }}
                >
                  <Icon name={`side-${side}`} size={16} />
                </span>
              ))}
            </span>
            {/* FG's Clear Expiring Effects: those with rounds left go; lasting ones stay. */}
            <ConfirmButton action="clear-timed-effects" label="Clear timed effects" ask="Take off every effect with rounds left" disabled={!combat.entries.some((entry) => entry.effects.some((effect) => (effect.duration ?? 0) > 0))} onConfirm={() => session.ct("clear-timed-effects")} />
            {/* FG's show or hide every NPC at once (all but the friends). */}
            {(() => {
              const others = combat.entries.filter((entry) => entry.faction !== "friend");
              const anyShown = others.some((entry) => !entry.hidden);
              return (
                <button type="button" data-action="npcs-visibility" disabled={!others.length} title={anyShown ? "Hide every creature but the friends from the players" : "Show every creature to the players"} onClick={() => others.filter((entry) => Boolean(entry.hidden) !== anyShown).forEach((entry) => session.ct("update", { id: entry.id, patch: { hidden: anyShown } }))}>
                  <Icon name={anyShown ? "eye-off" : "eye"} size={14} /> {anyShown ? "Hide all creatures" : "Show all creatures"}
                </button>
              );
            })()}
          </div>
          {/* The fight is over: the party may rest (the calendar moves on). */}
          {combat.round === 0 ? <RestParty session={session} className="ct-add ct-rest" /> : null}
        </footer>
      ) : null}
    </div>
  );
}
