import { useState } from "react";
import type { CombatEntry, Session, TrackedEffect } from "../session/useSession";
import { Icon } from "../ui/icons";

export const CT_EFFECT_AIM_DRAG = "application/x-maelstrom-effect-aim";

const APPLY_CYCLE: ("all" | "roll" | "action" | "once")[] = ["all", "roll", "action", "once"];
const APPLY_LABEL: Record<string, string> = { all: "Ongoing", roll: "1 Roll", action: "1 Action", once: "1 Use" };
const ANCHOR_CYCLE: ("source" | "target" | "fixed")[] = ["source", "target", "fixed"];
const ANCHOR_LABEL: Record<string, string> = { source: "Caster", target: "Bearer", fixed: "Fixed" };
const ANCHOR_HINT: Record<string, string> = {
  source: "Timer anchored to the caster's / source's initiative count — click to switch to Bearer or Fixed",
  target: "Timer anchored to this combatant's own turn — click to switch to Fixed or Caster",
  fixed: "Timer anchored to the fixed initiative number typed here — click to switch to Caster or Bearer",
};

function statusOf(item: TrackedEffect): "on" | "skip" | "paused" {
  if (item.inactive || item.paused) return "paused";
  if (item.skip) return "skip";
  return "on";
}

function nextStatusPatch(item: TrackedEffect): Record<string, unknown> {
  const cur = statusOf(item);
  if (cur === "on") return { skip: true, inactive: false, paused: false };
  if (cur === "skip") return { skip: false, inactive: true, paused: false };
  return { skip: false, inactive: false, paused: false };
}

export function EffectsDrawer({ session, entry }: { session: Session; entry: CombatEntry }) {
  const [label, setLabel] = useState("");
  const [rounds, setRounds] = useState("");
  const [initAt, setInitAt] = useState("");
  const [gmOnly, setGmOnly] = useState(false);
  const [onTargets, setOnTargets] = useState(false);
  const [ends, setEnds] = useState("");
  const [units, setUnits] = useState("");
  const [apply, setApply] = useState("");
  const [tickAt, setTickAt] = useState<"start" | "end">("start");
  const [anchor, setAnchor] = useState<"source" | "target" | "fixed">("source");

  const update = (effectId: string, patch: Record<string, unknown>) =>
    session.ct("effect-update", { id: entry.id, effectId, patch });

  const nameOf = (id: string) => session.combat.entries.find((e) => e.id === id)?.name ?? id;

  return (
    <div className="ct-drawer ct-effects-drawer" data-ct-section="effects" aria-label="Effects and timers">
      <div className="ct-drawer-head">
        <span className="ct-creature-title">
          <Icon name="flask" size={13} /> Effects &amp; Timers ({entry.effects.length})
        </span>
      </div>

      {entry.effects.length > 0 ? (
        <ul className="ct-effect-rows">
          {entry.effects.map((item) => {
            const state = statusOf(item);
            const curApply = (item.apply || "all") as "all" | "roll" | "action" | "once";
            const nextApply = APPLY_CYCLE[(APPLY_CYCLE.indexOf(curApply) + 1) % APPLY_CYCLE.length];
            const curAnchor = (item.anchor || "source") as "source" | "target" | "fixed";
            const nextAnchor = ANCHOR_CYCLE[(ANCHOR_CYCLE.indexOf(curAnchor) + 1) % ANCHOR_CYCLE.length];
            const curTick = item.tickAt === "end" ? "end" : "start";
            const displayInit = curAnchor === "target" ? entry.initresult : (item.init ?? entry.initresult);
            const rawText = item.rawLabel ?? item.label;

            return (
              <li key={item.id} className={`ct-effect-row state-${state}`} data-effect-row={item.id}>
                <div className="ct-effect-flags">
                  <button
                    type="button"
                    className={`ct-pill-btn state-${state}`}
                    title={
                      state === "on"
                        ? "Active — click to skip next tick, or click again to pause"
                        : state === "skip"
                          ? "Skipped once (activates next turn) — click to pause"
                          : "Paused / inactive — click to re-enable"
                    }
                    onClick={() => update(item.id, nextStatusPatch(item))}
                  >
                    {state === "on" ? "On" : state === "skip" ? "Skip 1" : "Off"}
                  </button>
                  <button
                    type="button"
                    className={`ct-pill-btn ${item.gmOnly ? "gm-only" : "visible"}`}
                    title={item.gmOnly ? "Hidden from players (GM only) — click to show to table" : "Visible to players — click to hide from players"}
                    onClick={() => update(item.id, { gmOnly: !item.gmOnly })}
                  >
                    {item.gmOnly ? "GM" : "Table"}
                  </button>
                  <button
                    type="button"
                    className="ct-pill-btn scope"
                    title="How long modifiers apply: Ongoing, 1 Roll, 1 Action, or 1 Use — click to cycle"
                    onClick={() => update(item.id, { apply: nextApply === "all" ? "" : nextApply })}
                  >
                    {APPLY_LABEL[curApply]}
                  </button>
                </div>

                <input
                  type="text"
                  className="ct-effect-text"
                  aria-label="Effect label"
                  defaultValue={rawText}
                  key={`${item.id}-${rawText}`}
                  onBlur={(e) => {
                    const next = e.target.value.trim();
                    if (next && next !== rawText) update(item.id, { label: next });
                  }}
                  onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && e.currentTarget.blur()}
                />

                <div className="ct-effect-timing">
                  <label className="ct-mini-num" title="Remaining duration in rounds (0 = indefinite)">
                    <span>Dur</span>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      defaultValue={item.duration}
                      key={`${item.id}-d-${item.duration}`}
                      aria-label={`${rawText} duration in rounds`}
                      onBlur={(e) => {
                        const v = Math.max(0, Math.round(Number(e.target.value) || 0));
                        if (v !== item.duration) update(item.id, { duration: v });
                      }}
                    />
                  </label>
                  <label className="ct-mini-num" title="Initiative count where this timer decrements">
                    <span>@Init</span>
                    <input
                      type="number"
                      defaultValue={displayInit}
                      key={`${item.id}-i-${displayInit}-${curAnchor}`}
                      disabled={curAnchor === "target"}
                      aria-label={`${rawText} tick initiative`}
                      onBlur={(e) => {
                        const v = Math.round(Number(e.target.value) || 0);
                        if (v !== displayInit) update(item.id, { init: v, anchor: "fixed" });
                      }}
                    />
                  </label>
                  <div className="ct-effect-modes">
                    <button
                      type="button"
                      className={`ct-pill-btn mode-${curTick}`}
                      title={
                        curTick === "start"
                          ? "Decrements at the start of the turn — click to switch to End of Turn"
                          : "Decrements at the end of the turn — click to switch to Start of Turn"
                      }
                      onClick={() => update(item.id, { tickAt: curTick === "start" ? "end" : "start" })}
                    >
                      {curTick === "start" ? "Start" : "End"}
                    </button>
                    <button
                      type="button"
                      className={`ct-pill-btn anchor-${curAnchor}`}
                      title={ANCHOR_HINT[curAnchor]}
                      onClick={() => update(item.id, { anchor: nextAnchor })}
                    >
                      {ANCHOR_LABEL[curAnchor]}
                    </button>
                  </div>
                  <button
                    type="button"
                    className={`ct-icon-chip${item.targets?.length ? " on" : ""}`}
                    draggable
                    title={
                      item.targets?.length
                        ? `Aimed at ${item.targets.map(nameOf).join(", ")} — drag onto any combatant to add/retarget, or click to clear`
                        : "Drag onto any combatant in the tracker to aim this effect only at that target"
                    }
                    aria-label={`Aim ${rawText} at a target`}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.setData(CT_EFFECT_AIM_DRAG, JSON.stringify({ entryId: entry.id, effectId: item.id, label: rawText }));
                      e.dataTransfer.effectAllowed = "link";
                    }}
                    onClick={() => item.targets?.length && update(item.id, { targets: [] })}
                  >
                    <Icon name="target" size={13} />
                  </button>
                  <button
                    type="button"
                    className="ct-icon-chip danger"
                    title={`Remove ${rawText}`}
                    aria-label={`Remove ${rawText}`}
                    onClick={() => session.ct("effect-remove", { id: entry.id, effectId: item.id })}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
                {item.targets?.length ? (
                  <div className="ct-effect-aimed">
                    <small>Only vs:</small> {item.targets.map(nameOf).join(", ")}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint ct-empty-hint">No active effects on {entry.name}.</p>
      )}

      <form
        className="ct-adjust ct-effect-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (!label.trim()) return;
          session.ct("effect", {
            id: entry.id,
            effect: {
              label: label.trim(),
              duration: Number(rounds) || 0,
              ...(initAt !== "" && Number.isFinite(Number(initAt)) ? { init: Number(initAt) } : {}),
              ...(gmOnly ? { gmOnly: true } : {}),
              ...(onTargets && entry.targets.length ? { targets: entry.targets } : {}),
              ...(ends ? { ends } : {}),
              ...(units ? { units } : {}),
              ...(apply ? { apply } : {}),
              ...(tickAt === "end" ? { tickAt: "end" } : {}),
              ...(anchor !== "source" ? { anchor } : {}),
            },
          });
          setLabel("");
          setRounds("");
          setInitAt("");
        }}
      >
        <input aria-label="Effect" value={label} placeholder="Effect, e.g. Flat-Footed or Bless; ATK: 1" onChange={(e) => setLabel(e.target.value)} />
        <input aria-label="Lasts" type="number" min={0} value={rounds} placeholder="rnds" onChange={(e) => setRounds(e.target.value)} style={{ width: "3.8rem" }} />
        <select aria-label="Units" value={units} onChange={(e) => setUnits(e.target.value)} data-field="ct-effect-units">
          <option value="">rounds</option>
          <option value="minute">minutes</option>
          <option value="hour">hours</option>
          <option value="day">days</option>
        </select>
        <input aria-label="Tick Init" type="number" value={initAt} placeholder="@init" title="Initiative count where this effect ticks down (blank = current active initiative)" onChange={(e) => setInitAt(e.target.value)} style={{ width: "3.8rem" }} />
        <select aria-label="Tick phase" value={tickAt} onChange={(e) => setTickAt(e.target.value as "start" | "end")} title="When the timer counts down">
          <option value="start">Turn start</option>
          <option value="end">Turn end</option>
        </select>
        <select aria-label="Timer anchor" value={anchor} onChange={(e) => setAnchor(e.target.value as "source" | "target" | "fixed")} title="Which initiative count drives the timer">
          <option value="source">Caster init</option>
          <option value="target">Bearer init</option>
          <option value="fixed">Fixed init</option>
        </select>
        <select aria-label="Apply" value={apply} onChange={(e) => setApply(e.target.value)} data-field="ct-effect-apply" title="Modifier duration scope">
          <option value="">Ongoing</option>
          <option value="roll">One roll</option>
          <option value="action">One action</option>
          <option value="once">Single use</option>
        </select>
        <select aria-label="Effect ends" value={ends} onChange={(e) => setEnds(e.target.value)}>
          <option value="">Ends by rounds</option>
          <option value="damage">When hurt</option>
          <option value="short">On a short or long rest</option>
          <option value="long">On a long rest</option>
        </select>
        <label title="Only visible to GM">
          <input type="checkbox" checked={gmOnly} onChange={(e) => setGmOnly(e.target.checked)} aria-label="GM only" /> GM only
        </label>
        <label title="Only applies to rolls against this creature's current targets">
          <input type="checkbox" checked={onTargets} disabled={!entry.targets.length} onChange={(e) => setOnTargets(e.target.checked)} aria-label="On its targets" /> On its targets
        </label>
        <button type="submit">
          <Icon name="flask" size={14} /> Add effect
        </button>
      </form>
    </div>
  );
}
