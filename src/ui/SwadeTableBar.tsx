import { useState } from "react";
import type { Session } from "../session/useSession";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import bennyChipImg from "../assets/swade/benny-chip.webp";
import cardBackImg from "../assets/swade/card-back.webp";

/** True only when the active campaign ruleset is Savage Worlds / card-initiative SWADE. */
export function isSwadeRuleset(ruleset: string): boolean {
  const name = String(ruleset ?? "").trim();
  if (/savage\s*worlds|\bswade\b|savage\s*rifts/i.test(name)) return true;
  const manifest = rulesetFor(name) as { id?: string; packGame?: { id?: string; combat?: { initiative?: { mode?: string } } } };
  if (manifest?.id === "packsavageworlds" || manifest?.packGame?.id === "packsavageworlds") return true;
  if (manifest?.packGame?.combat?.initiative?.mode === "cards") return true;
  return false;
}

/**
 * Ruleset-gated Savage Worlds / Savage Rifts tabletop bar beside the ModifierBox.
 * Strictly hidden unless a Savage Worlds / card-initiative ruleset is loaded.
 */
export function SwadeTableBar({ session }: { session: Session }) {
  const [awardOpen, setAwardOpen] = useState(false);

  if (!isSwadeRuleset(session.ruleset)) return null;

  const isGm = session.role === "dm";
  const myName = session.players.find((p) => p.id === session.selfId)?.name ?? "";
  const pcs = Object.values(session.records)
    .filter((r) => r.type === "character")
    .sort((a, b) => a.name.localeCompare(b.name));
  const ownPc = isGm ? null : pcs.find((r) => r.owner === myName) ?? null;

  // Multi-Action Penalty slot inside the seat's ModifierBox (0, -2, -4)
  const maIndex = session.modifiers.slots.findIndex((s) => s.label === "Multi-Action");
  const maValue = maIndex >= 0 ? session.modifiers.slots[maIndex].value : 0;
  const actionCount = maValue <= -4 ? 3 : maValue <= -2 ? 2 : 1;

  const cycleActions = () => {
    const nextVal = actionCount === 1 ? -2 : actionCount === 2 ? -4 : 0;
    if (maIndex >= 0) session.modify({ action: "remove", index: maIndex });
    if (nextVal !== 0) session.modify({ action: "add", value: nextVal, label: "Multi-Action" });
  };

  const rollRaiseDamage = () => {
    session.roll("1d6!", "Raise Bonus Damage", "RAISE DMG");
  };

  const rollRunDie = () => {
    const runDie = String((ownPc?.data as Record<string, unknown> | undefined)?.runDie ?? "d6").replace(/^1/, "");
    const pace = Number((ownPc?.data as Record<string, unknown> | undefined)?.pace ?? 6);
    if (ownPc) {
      session.roll(`1${runDie}+${Number.isFinite(pace) ? pace : 6}`, `${ownPc.name} Running Distance`, "RUN", false, "public", ownPc.name);
    } else {
      session.roll("1d6", "Running Die", "RUN");
    }
  };

  const gmBennies = Number.isFinite(Number(session.options?.gmBennies)) ? Math.max(0, Math.round(Number(session.options?.gmBennies))) : 2;
  const pcBennies = ownPc ? Math.max(0, Math.round(Number((ownPc.data as Record<string, unknown>)?.bennies ?? 0))) : 0;
  const deckCount = session.combat.deckCount ?? 54;
  const hasCombatants = session.combat.entries.length > 0;

  return (
    <div className="swade-bar" data-swade-bar aria-label="Savage Worlds table controls">
      <div className="swade-actions-col">
        <button
          type="button"
          className={`swade-btn swade-ma${actionCount > 1 ? " active" : ""}`}
          data-swade-actions={actionCount}
          title="Multi-Action Penalty: click to cycle 1 Action (0) → 2 Actions (-2) → 3 Actions (-4)"
          onClick={cycleActions}
        >
          {actionCount === 1 ? "1 Action" : actionCount === 2 ? "2 Actions (−2)" : "3 Actions (−4)"}
        </button>
        <div className="swade-quick-row">
          <button
            type="button"
            className="swade-btn swade-raise"
            data-swade-raise
            title="Roll exploding +1d6! Raise bonus damage"
            onClick={rollRaiseDamage}
          >
            +d6 DMG
          </button>
          <button
            type="button"
            className="swade-btn swade-run"
            data-swade-run
            title={ownPc ? `Roll Running Die + Pace for ${ownPc.name}` : "Roll Running Die (1d6)"}
            onClick={rollRunDie}
          >
            Run
          </button>
        </div>
      </div>

      {isGm ? (
        <div className="swade-benny-box" data-swade-gm-bennies={gmBennies}>
          <button
            type="button"
            className="swade-benny-chip"
            title={`GM Bennies (${gmBennies}) — click to spend 1 GM Benny`}
            disabled={gmBennies <= 0}
            onClick={() => session.swadeBenny({ action: "gm-spend" })}
          >
            <img src={bennyChipImg} alt="Benny" />
            <span className="swade-benny-count">{gmBennies}</span>
          </button>
          <div className="swade-benny-meta">
            <span className="swade-benny-label">GM Bennies</span>
            <div className="swade-benny-tools">
              <button type="button" className="swade-mini" title="Add 1 GM Benny" onClick={() => session.swadeBenny({ action: "gm-add" })}>+</button>
              <button type="button" className="swade-mini" title="Refresh GM Bennies (2 + Wild Cards)" onClick={() => session.swadeBenny({ action: "gm-reset" })}>↻</button>
              {pcs.length > 0 ? (
                <button
                  type="button"
                  className={`swade-mini swade-award-btn${awardOpen ? " on" : ""}`}
                  title="Award a Benny to a player character"
                  onClick={() => setAwardOpen((v) => !v)}
                >
                  ★
                </button>
              ) : null}
            </div>
          </div>
          {awardOpen && pcs.length > 0 ? (
            <div className="swade-award-pop" role="menu">
              <div className="swade-award-head">Award Benny</div>
              {pcs.map((pc) => {
                const count = Math.max(0, Math.round(Number((pc.data as Record<string, unknown>)?.bennies ?? 0)));
                return (
                  <button
                    key={pc.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      session.swadeBenny({ action: "award", recordId: pc.id });
                      setAwardOpen(false);
                    }}
                  >
                    <span>{pc.name}</span>
                    <small>{count}</small>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : ownPc ? (
        <div className="swade-benny-box" data-swade-pc-bennies={pcBennies}>
          <button
            type="button"
            className="swade-benny-chip"
            title={`${ownPc.name}'s Bennies (${pcBennies}) — click to spend 1 Benny`}
            disabled={pcBennies <= 0}
            onClick={() => session.swadeBenny({ action: "pc-spend", recordId: ownPc.id })}
          >
            <img src={bennyChipImg} alt="Benny" />
            <span className="swade-benny-count">{pcBennies}</span>
          </button>
          <div className="swade-benny-meta">
            <span className="swade-benny-label">Bennies</span>
            <span className="swade-benny-sub">{ownPc.name}</span>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        className="swade-deck-shoe"
        data-swade-deck={deckCount}
        disabled={!isGm || !hasCombatants}
        title={
          isGm
            ? hasCombatants
              ? `54-Card Action Deck (${deckCount} cards left) — click to Deal Action Cards`
              : `54-Card Action Deck (${deckCount} cards left) — add combatants to the Combat Tracker to deal`
            : `54-Card Action Deck (${deckCount} cards remaining)`
        }
        onClick={() => {
          if (isGm && hasCombatants) session.ct("init", { which: "all" });
        }}
      >
        <img src={cardBackImg} alt="Action Deck" />
        <span className="swade-deck-count">{deckCount}</span>
      </button>
    </div>
  );
}
