import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { mod, signed, STATS } from "../../../shared/dnd5e/rules.mjs";
import { POINT_BUY_MAX, pointCost, swapScores } from "../../../shared/dnd5e/wizard.mjs";
import { Icon } from "../../ui/icons";
import { type Wizard5eState } from "./useWizard5e";
import { type Stat, SHORT } from "./shared";

export function AbilitiesPage({
  words, method, base, setBase, dragging, setDragging, picked, setPicked, misc, setMisc, rolling, bg,
  backgroundAsi, speciesAsi, classAsi, total, spent, wizard5eOpts, allowedMethods, rolledAbilities,
  changeMethod, rollAbilities,
}: Wizard5eState["abilities"]) {
  return (
    <>
      <Plate>ABILITY SCORES</Plate>
      <div className="ccw-panel">
        <div className="ccw-row">
          <label>
            Method{" "}
            <select value={method} disabled={wizard5eOpts.rollLock && rolledAbilities} aria-label="Ability method" onChange={(event) => changeMethod(event.target.value)}>
              <option value="" />
              {allowedMethods.map((item: string) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          {method === "Dice Roll" ? (
            <button type="button" className="ccw-button" data-action="roll-abilities" disabled={rolling || (wizard5eOpts.rollLock && rolledAbilities)} onClick={() => void rollAbilities()}>
              <Icon name="d20" size={16} />
              {rolling ? "Rolling…" : wizard5eOpts.rollLock && rolledAbilities ? "Rolled (locked)" : "Roll 4d6 drop lowest"}
            </button>
          ) : null}
          {method === "Point Buy" ? (
            <span data-points>
              Points Spent <b data-points-used>{spent}</b> / {POINT_BUY_MAX} ({POINT_BUY_MAX - spent} left)
            </span>
          ) : null}
          <span className="hint">
            {method === "Point Buy"
              ? "Spend up to 27 points (scores 8–15)."
              : method === "Manual"
                ? "Type scores directly, or drag two to swap."
                : method === "Standard Array" || method === "Dice Roll"
                  ? "Drag or click two scores to swap them."
                  : "Pick a method above to set your ability scores."}
          </span>
        </div>
        <div className="ccw-badges">
          {STATS.map((stat: Stat) => {
            const value = total(stat);
            return (
              <div key={stat} className="ccw-badge" data-ability={stat}>
                <span className="ccw-badge-label">{SHORT[stat]}</span>
                <b className="ccw-badge-total" data-total={stat}>
                  {method === "Dice Roll" && base[stat] === 0 && !speciesAsi[stat] && !backgroundAsi[stat] && !classAsi[stat] && !misc[stat] ? "" : value}
                </b>
                <span className="ccw-badge-mod">
                  {method === "Dice Roll" && base[stat] === 0 && !speciesAsi[stat] && !backgroundAsi[stat] && !classAsi[stat] && !misc[stat] ? "" : signed(mod(value))}
                </span>
              </div>
            );
          })}
        </div>
        <Plate>Base</Plate>
        <div className="ccw-slots">
          {STATS.map((stat: Stat) => {
            if (method === "Point Buy") {
              return (
                <span key={stat} className="ccw-slot readonly" data-stat={stat}>
                  <button type="button" className="ccw-step" aria-label={`${stat} down`} data-point={`${stat}:down`} disabled={base[stat] <= 8} onClick={() => setBase({ ...base, [stat]: base[stat] - 1 })}>
                    −
                  </button>
                  <span data-base={stat}>{base[stat]}</span>
                  <button type="button" className="ccw-step" aria-label={`${stat} up`} data-point={`${stat}:up`} disabled={base[stat] >= 15 || spent - pointCost(base[stat]) + pointCost(base[stat] + 1) > POINT_BUY_MAX} onClick={() => setBase({ ...base, [stat]: base[stat] + 1 })}>
                    +
                  </button>
                </span>
              );
            }
            if (method === "Manual") {
              return (
                <span
                  key={stat}
                  className={`ccw-slot${dragging && dragging !== stat ? " target" : ""}`}
                  data-stat={stat}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/kraken-score", stat);
                    setDragging(stat);
                  }}
                  onDragEnd={() => setDragging(null)}
                  onDragOver={(event) => {
                    if (dragging) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const from = (event.dataTransfer.getData("text/kraken-score") || dragging) as Stat;
                    setDragging(null);
                    if (from && from !== stat) setBase((now) => swapScores(now, from, stat) as Record<Stat, number>);
                  }}
                  title="Type a score, or drag onto another slot to swap"
                >
                  <input
                    type="number"
                    className="w5-slot-input"
                    min={1}
                    max={30}
                    value={base[stat]}
                    data-base={stat}
                    aria-label={`${stat} base`}
                    onChange={(event) => setBase({ ...base, [stat]: Math.max(0, Math.min(30, Number(event.target.value) || 0)) })}
                  />
                </span>
              );
            }
            const canSwap = Boolean(method) && (method !== "Dice Roll" || base[stat] > 0);
            return (
              <span
                key={stat}
                className={`ccw-slot${!canSwap ? " readonly" : ""}${dragging && dragging !== stat ? " target" : ""}${picked === stat ? " picked" : ""}`}
                data-stat={stat}
                data-base={stat}
                role={canSwap ? "button" : undefined}
                tabIndex={canSwap ? 0 : undefined}
                onClick={() => {
                  if (!canSwap) return;
                  if (picked && picked !== stat) {
                    setBase((now) => swapScores(now, picked, stat) as Record<Stat, number>);
                    setPicked(null);
                  } else setPicked(picked === stat ? null : stat);
                }}
                onKeyDown={(event) => {
                  if (!canSwap || (event.key !== "Enter" && event.key !== " ")) return;
                  event.preventDefault();
                  if (picked && picked !== stat) {
                    setBase((now) => swapScores(now, picked, stat) as Record<Stat, number>);
                    setPicked(null);
                  } else setPicked(picked === stat ? null : stat);
                }}
                draggable={canSwap}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/kraken-score", stat);
                  setDragging(stat);
                  setPicked(null);
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(event) => {
                  if (dragging && canSwap) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = (event.dataTransfer.getData("text/kraken-score") || dragging) as Stat;
                  setDragging(null);
                  if (from && from !== stat) setBase((now) => swapScores(now, from, stat) as Record<Stat, number>);
                }}
                title={canSwap ? "Drag onto another score (or click two scores) to swap" : ""}
              >
                {method === "Dice Roll" && base[stat] === 0 ? "" : base[stat]}
              </span>
            );
          })}
        </div>
        <Plate>{words.species}</Plate>
        <div className="ccw-slots">
          {STATS.map((stat: Stat) => (
            <span key={stat} className="ccw-slot readonly" data-from="species" data-adjust={speciesAsi[stat] ? stat : undefined}>
              {speciesAsi[stat] ? signed(speciesAsi[stat]) : ""}
            </span>
          ))}
        </div>
        {bg?.is2024 || STATS.some((stat) => backgroundAsi[stat]) ? (
          <>
            <Plate>Background</Plate>
            <div className="ccw-slots">
              {STATS.map((stat: Stat) => (
                <span key={stat} className="ccw-slot readonly" data-from="background">
                  {backgroundAsi[stat] ? signed(backgroundAsi[stat]) : ""}
                </span>
              ))}
            </div>
          </>
        ) : null}
        {STATS.some((stat) => classAsi[stat]) ? (
          <>
            <Plate>ASI</Plate>
            <div className="ccw-slots">
              {STATS.map((stat: Stat) => (
                <span key={stat} className="ccw-slot readonly" data-from="asi">
                  {classAsi[stat] ? signed(classAsi[stat]) : ""}
                </span>
              ))}
            </div>
          </>
        ) : null}
        <Plate>Misc</Plate>
        <div className="ccw-slots">
          {STATS.map((stat: Stat) => (
            <span key={stat} className="ccw-slot readonly">
              <input type="number" className="w5-slot-input" value={misc[stat]} aria-label={`${stat} misc`} onChange={(event) => setMisc({ ...misc, [stat]: Number(event.target.value) || 0 })} />
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
