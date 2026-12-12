import { STATS } from "../siege";
import { type WizardState } from "./useWizard";
import { Plate, type Method, POINT_BUY_MAX, type Stat, STAT_NAME, POINT_BUY_COST, signed } from "./shared";

export function AbilitiesPage({
  wizardOpts, allowedMethods, method, rolledOnce, base, selectMethod, rolling, dragging, setDragging, picked,
  setPicked, methodRow, raceMod, rollAbilities, pbSpent, adjustPointBuy, swap, badge,
}: WizardState["abilities"]) {
  return (
    <>
      <Plate>Attribute Scores</Plate>
      <div className="ccw-panel">
        <div className="ccw-row">
          <label>
            Method{" "}
            <select value={method} disabled={wizardOpts.rollLock && rolledOnce} onChange={(event) => selectMethod(event.target.value as Method)} aria-label="Attribute method">
              {allowedMethods.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {methodRow.kind === "roll" ? (
            <button type="button" className="ccw-button" onClick={() => void rollAbilities()} disabled={rolling === "attr" || (wizardOpts.rollLock && rolledOnce)} data-action="roll-abilities">
              {rolling === "attr" ? "Rolling…" : wizardOpts.rollLock && rolledOnce ? "Rolled (locked)" : "Roll All"}
            </button>
          ) : null}
          {methodRow.kind === "pointbuy" ? (
            <span data-points>
              Points left: <b>{POINT_BUY_MAX - pbSpent}</b> / {POINT_BUY_MAX}
            </span>
          ) : null}
          <span className="hint">{methodRow.kind === "pointbuy" ? "Spend up to 27 points (scores 8–15)." : methodRow.arrange ? "Drag or click two scores to swap them." : "In order: the scores stay where they fall."}</span>
        </div>
        <div className="ccw-badges">{(STATS as readonly Stat[]).map((stat) => badge(stat))}</div>
        <Plate>Base</Plate>
        <div className="ccw-slots">
          {(STATS as readonly Stat[]).map((stat) =>
            methodRow.kind === "pointbuy" ? (
              <span key={stat} className="ccw-slot readonly" data-stat={stat}>
                <button type="button" className="ccw-step" aria-label={`Lower ${STAT_NAME[stat]}`} disabled={(base[stat] ?? 8) <= 8} onClick={() => adjustPointBuy(stat, -1)}>
                  −
                </button>
                <span>{base[stat] ?? 8}</span>
                <button type="button" className="ccw-step" aria-label={`Raise ${STAT_NAME[stat]}`} disabled={(base[stat] ?? 8) >= 15 || pbSpent - (POINT_BUY_COST[base[stat] ?? 8] ?? 0) + (POINT_BUY_COST[(base[stat] ?? 8) + 1] ?? 99) > POINT_BUY_MAX} onClick={() => adjustPointBuy(stat, 1)}>
                  +
                </button>
              </span>
            ) : (
              <span
                key={stat}
                className={`ccw-slot${dragging && dragging !== stat ? " target" : ""}${picked === stat ? " picked" : ""}`}
                data-stat={stat}
                role="button"
                tabIndex={0}
                onClick={() => {
                  // Click one score, then another, to swap them (the same as dragging).
                  if (!methodRow.arrange || base[stat] === undefined) return;
                  if (picked && picked !== stat) {
                    swap(picked, stat);
                    setPicked(null);
                  } else setPicked(picked === stat ? null : stat);
                }}
                draggable={methodRow.arrange && base[stat] !== undefined}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/kraken-score", stat);
                  setDragging(stat);
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(event) => {
                  if (dragging && methodRow.arrange) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = (event.dataTransfer.getData("text/kraken-score") || dragging) as Stat;
                  setDragging(null);
                  if (from) swap(from, stat);
                }}
                title={methodRow.arrange ? "Drag onto another score to swap them" : ""}
              >
                {base[stat] ?? ""}
              </span>
            ),
          )}
        </div>
        <Plate>Race</Plate>
        <div className="ccw-slots">
          {(STATS as readonly Stat[]).map((stat) => (
            <span key={stat} className="ccw-slot readonly">
              {raceMod(stat) ? signed(raceMod(stat)) : ""}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
