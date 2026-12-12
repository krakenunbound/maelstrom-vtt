import { type WizardState } from "./useWizard";
import { Plate, plain } from "./shared";

export function SpellsPage({
  className, level, spellSearch, setSpellSearch, spellLevel, setSpellLevel, readSpell, setReadSpell,
  setSpellList, cls, castsSpells, secondCaster, castsSecond, onSecond, listDay, listChoices, listSpells,
  picksAt, toggleSpell,
}: WizardState["spells"]) {
  return (
    <>
      <Plate>Spells</Plate>
      <div className="ccw-panel">
        {castsSecond ? (
          <div className="ccw-row">
            {castsSpells ? (
              <button type="button" className="ccw-button" aria-pressed={!onSecond} data-spell-list="main" onClick={() => setSpellList("main")}>
                {String(cls?.spellclass ?? className)}
              </button>
            ) : null}
            <button type="button" className="ccw-button" aria-pressed={onSecond} data-spell-list="second" onClick={() => setSpellList("second")}>
              {String(secondCaster?.spellclass ?? "Second class")}
            </button>
          </div>
        ) : null}
        <p>
          <b>
            Spells per day at level {level}:{" "}
            {Object.entries(listDay)
              .filter(([, count]) => count > 0)
              .map(([n, count]) => `${n === "0" ? "0-level" : `level ${n}`}: ${count}`)
              .join(", ")}
          </b>
        </p>
        <p>Choose your starting spells:</p>
        {Object.entries(listDay)
          .filter(([, count]) => count > 0)
          .map(([n, count]) => (
            <p key={n} className="ccw-plan">
              {n === "0" ? "0-level" : `Level ${n}`}: {picksAt(Number(n))} of {count} spells selected{count - picksAt(Number(n)) > 0 ? ` - ${count - picksAt(Number(n))} more available` : ""}
            </p>
          ))}
        <div className="ccw-row">
          <label>
            Search <input value={spellSearch} onChange={(event) => setSpellSearch(event.target.value)} aria-label="Spell search" />
          </label>
          <label>
            Level{" "}
            <select value={spellLevel} onChange={(event) => setSpellLevel(event.target.value)} aria-label="Spell level">
              <option value="all">All levels</option>
              {Object.entries(listDay)
                .filter(([, count]) => count > 0)
                .map(([n]) => (
                  <option key={n} value={n}>
                    {n === "0" ? "0-level" : `Level ${n}`}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="ccw-spells">
          {listChoices
            .filter((choice) => (spellLevel === "all" || String(choice.level) === spellLevel) && String(choice.power.name).toLowerCase().includes(spellSearch.toLowerCase()))
            .map((choice) => {
              const name = String(choice.power.name);
              return (
                <div key={name} className="ccw-spell">
                  <input type="checkbox" checked={listSpells.includes(name)} onChange={() => toggleSpell(name, choice.level)} aria-label={`Spell ${name}`} />
                  <span className="ccw-spell-level">{choice.level}</span>
                  <button type="button" className="ccw-pick-name" onClick={() => setReadSpell(readSpell === name ? "" : name)}>
                    {name}
                  </button>
                  {readSpell === name ? <p className="ccw-reading">{plain(choice.power.description ?? choice.power.text ?? choice.power.shortdescription) || "No text."}</p> : null}
                </div>
              );
            })}
        </div>
      </div>
    </>
  );
}
