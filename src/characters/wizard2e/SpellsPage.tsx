import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";
import { plain } from "./shared";

export function SpellsPage({
  abilities, cls, reading, setReading, spells, casterIndex, setCasterIndex, spellLevel, setSpellLevel,
  spellSchool, setSpellSchool, spellSearch, setSpellSearch, final, casters, caster, topSpell, slotsAt,
  usedAt, spellList, schools, toggleSpell, needClass,
}: Wizard2eState["spells"]) {
  return (
    !cls ? (
      needClass("your spells")
    ) : !caster || topSpell(caster) <= 0 ? (
      <p className="ccw-panel">This class casts no spells at the chosen level. Nothing to choose here.</p>
    ) : (
      <>
        <Plate>Spells</Plate>
        <div className="ccw-panel">
          {casters.length > 1 ? (
            <label>
              Caster:{" "}
              <select value={casterIndex} aria-label="Caster" onChange={(event) => setCasterIndex(Number(event.target.value))}>
                {casters.map((item, index) => (
                  <option key={item.key} value={index}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <p>{W.spellGuidance(caster, final("wisdom") ?? abilities.wisdom)}</p>
          <p>
            Spells per level (used / available):{" "}
            {Array.from({ length: topSpell(caster) }, (_, i) => i + 1).map((n) => (
              <span key={n} data-spell-level={n}>
                {" "}
                {W.ordinal(n)} {usedAt(caster, n)}/{slotsAt(caster, n)}
              </span>
            ))}
          </p>
          <div className="ccw-row">
            <label>
              Level{" "}
              <select value={spellLevel} onChange={(event) => setSpellLevel(event.target.value)} aria-label="Spell level">
                <option value="all">All</option>
                {Array.from({ length: topSpell(caster) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {W.ordinal(n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {caster.key === "wizard" || caster.key === "bard" ? "School:" : "Sphere:"}{" "}
              <select value={spellSchool} onChange={(event) => setSpellSchool(event.target.value)} aria-label="Spell school">
                <option value="">Any</option>
                {schools.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Search <input value={spellSearch} onChange={(event) => setSpellSearch(event.target.value)} aria-label="Spell search" />
            </label>
          </div>
          {spellList.length === 0 ? <p className="hint">No spells of your class and level in the active books.</p> : null}
          <div className="ccw-spells">
            {spellList
              .filter((spell) => (spellLevel === "all" || String(spell.level) === spellLevel) && (!spellSchool || spell.school.includes(spellSchool)) && spell.name.toLowerCase().includes(spellSearch.toLowerCase()))
              .map((spell) => (
                <div key={spell.name} className="ccw-spell">
                  <input type="checkbox" checked={spells.some((entry) => entry.name === spell.name && entry.caster === caster.key)} aria-label={`Spell ${spell.name}`} onChange={() => toggleSpell(spell)} />
                  <span className="ccw-spell-level">{spell.level}</span>
                  <button type="button" className="ccw-pick-name" onClick={() => setReading(reading === spell.name ? "" : spell.name)}>
                    {spell.name} <small className="hint">{spell.school}</small>
                  </button>
                  {reading === spell.name ? <p className="ccw-reading">{plain(spell.data.description ?? spell.data.text) || "No text."}</p> : null}
                </div>
              ))}
          </div>
        </div>
      </>
    )
  );
}
