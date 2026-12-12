import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { signed, STATS } from "../../../shared/adnd2e/rules.mjs";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { GM } from "../../ui/gmTitle";
import { type Wizard2eState } from "./useWizard2e";
import { SHORT } from "./shared";

export function AbilitiesPage({
  options, setMethod, abilities, strPercent, rolledAll, rolledPct, viPool, picked, setPicked, rolling,
  methodNow, methodRow, adjust, final, rollAll, rollOne, rollPercent, swap,
}: Wizard2eState["abilities"]) {
  return (
    <>
      <Plate>Ability Scores -- {W.methodLabel(methodNow)}</Plate>
      <div className="ccw-panel">
        <div className="ccw-row">
          <label>
            Method{" "}
            <select value={methodNow} aria-label="Ability method" disabled={Boolean(options.rollLock && rolledAll)} onChange={(event) => setMethod(Number(event.target.value))}>
              {(W.allowedMethods(options) as number[]).map((n) => (
                <option key={n} value={n}>
                  {W.methodLabel(n)}
                </option>
              ))}
            </select>
          </label>
          {options.rollLock && rolledAll ? null : (
            <button type="button" className="ccw-button" data-action="roll-abilities" disabled={rolling === "attr"} onClick={() => void rollAll()}>
              {rolling === "attr" ? "Rolling…" : "Roll All"}
            </button>
          )}
          <span className="hint">
            {methodNow === 6
              ? viPool.length
                ? `Method VI: click an ability's dice to add the largest die that fits (max 18). Unplaced dice: ${[...viPool].sort((a, b) => b - a).join("  ")}`
                : "Method VI: every ability starts at 8. Roll All rolls 7d6; then place each die into an ability with its dice (whole die, max 18)."
              : options.rollLock && rolledAll
                ? GM("Abilities rolled. The GM has locked re-rolls.")
                : methodRow.arrange
                  ? "Click one score, then another, to swap them (or drag)."
                  : "In order: the scores stay where they fall."}
          </span>
        </div>
        <div className="ccw-slots">
          {STATS.map((stat) => (
            <div key={stat} className="ccw-badge" data-badge={stat}>
              <span className="ccw-badge-label">{SHORT[stat]}</span>
              <span
                className={`ccw-slot${picked === stat ? " picked" : ""}`}
                data-stat={stat}
                data-score={abilities[stat] ?? 0}
                role="button"
                tabIndex={0}
                draggable={methodRow.arrange && Boolean(abilities[stat])}
                onDragStart={(event) => event.dataTransfer.setData("text/kraken-score", stat)}
                onDragOver={(event) => methodRow.arrange && event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  swap(event.dataTransfer.getData("text/kraken-score"), stat);
                }}
                onClick={() => {
                  if (!methodRow.arrange || !abilities[stat]) return;
                  if (picked && picked !== stat) {
                    swap(picked, stat);
                    setPicked(null);
                  } else setPicked(picked === stat ? null : stat);
                }}
              >
                {abilities[stat] || ""}
                {stat === "strength" && abilities.strength === 18 && strPercent ? <small>/{strPercent === 100 ? "00" : String(strPercent).padStart(2, "0")}</small> : null}
              </span>
              {methodRow.perAbility ? (
                <button type="button" className="ccw-add" aria-label={`Roll ${stat}`} data-roll-one={stat} disabled={Boolean(rolling)} onClick={() => void rollOne(stat)} title={methodNow === 6 ? "Place the largest die that fits" : "Roll this ability"}>
                  ⚄
                </button>
              ) : null}
              <span className="ccw-badge-mod" title="With the race's adjustment">
                {adjust[stat] && abilities[stat] ? `${signed(adjust[stat])} = ${final(stat)}` : ""}
              </span>
            </div>
          ))}
        </div>
        {abilities.strength === 18 ? (
          <div className="ccw-row">
            <b data-str-percent={strPercent}>{strPercent ? `18/${strPercent === 100 ? "00" : String(strPercent).padStart(2, "0")}` : "Strength 18: roll the exceptional percentage (it counts for a warrior)."}</b>
            {options.rollLock && rolledPct ? null : (
              <button type="button" className="ccw-button" data-action="roll-strength-percent" onClick={() => void rollPercent()}>
                Roll d100
              </button>
            )}
          </div>
        ) : null}
      </div>
    </>
  );
}
