import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";
import { plain } from "./shared";

export function WeaponsPage({
  cls, kit, weapons, specialize, build, weaponSlots, weaponsUsed, weaponList, toggleWeapon, toggleSpecialize,
  needClass,
}: Wizard2eState["weapons"]) {
  return (
    !cls ? (
      needClass("your weapon proficiency slots")
    ) : (
      <>
        <Plate>Weapon Proficiencies</Plate>
        <div className="ccw-panel">
          <p data-weapon-slots={`${weaponsUsed}/${weaponSlots}`}>
            Weapon slots used: {weaponsUsed} / {weaponSlots} - only weapons your class and kit may use are listed
          </p>
          {W.kitWeaponNote(kit) ? <p className="hint">{W.kitWeaponNote(kit)}</p> : null}
          {weaponList.length === 0 ? <p className="hint">No weapons to choose: your class and kit allow none.</p> : null}
          {weaponList.map((weapon) => (
            <div key={weapon} className={weapons.includes(weapon) ? "ccw-pick on" : "ccw-pick"}>
              <input type="checkbox" checked={weapons.includes(weapon)} aria-label={`Weapon proficiency ${weapon}`} onChange={() => toggleWeapon(weapon)} />
              <span className="ccw-pick-name">
                {weapon}
                {specialize === weapon ? " (specialized)" : ""}
              </span>
              {W.canSpecialize(build) ? (
                <button type="button" aria-pressed={specialize === weapon} aria-label={`Specialize in ${weapon}`} disabled={!weapons.includes(weapon)} title="Fighter weapon specialization (+1 hit, +2 damage; uses 1 extra weapon slot)" onClick={() => toggleSpecialize(weapon)}>
                  Spec
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      </>
    )
  );
}

export function NonweaponPage({
  cls, reading, setReading, nwps, nwpSlots, nwpList, nwpUsed, toggleNwp, needClass,
}: Wizard2eState["nonweapon"]) {
  return (
    !cls ? (
      needClass("your nonweapon proficiency slots")
    ) : (
      <>
        <Plate>Nonweapon Proficiencies</Plate>
        <div className="ccw-panel">
          <p data-nwp-slots={`${nwpUsed}/${nwpSlots}`}>
            Nonweapon slots used: {nwpUsed} / {nwpSlots}
          </p>
          {nwpList.map((item) => (
            <div key={item.name} className={nwps.includes(item.name) ? "ccw-pick on" : "ccw-pick"}>
              <input type="checkbox" checked={nwps.includes(item.name)} aria-label={`Nonweapon proficiency ${item.name}`} onChange={() => toggleNwp(item.name)} />
              <button type="button" className="ccw-pick-name" disabled={!item.data} onClick={() => setReading(reading === item.name ? "" : item.name)}>
                {item.name}
              </button>
              <span className="ccw-pick-source">{W.nwpCost(item.name)} slot{W.nwpCost(item.name) > 1 ? "s" : ""}</span>
              {reading === item.name && item.data ? <p className="ccw-reading">{plain(item.data.text) || "No text."}</p> : null}
            </div>
          ))}
        </div>
      </>
    )
  );
}

export function LanguagesPage({
  race, languages, languageCount, known, toggleLanguage,
}: Wizard2eState["languages"]) {
  return (
    !race ? (
      <p className="ccw-panel">Choose a race first so the wizard knows your starting languages.</p>
    ) : (
      <>
        <Plate>Languages</Plate>
        <div className="ccw-panel">
          <p>Known (racial): {known.join(", ")}</p>
          <p>
            Extra languages (Intelligence): {languages.length} / {languageCount}
          </p>
          <div className="ccw-row">
            {(W.languageCatalog(race) as string[]).map((item) => (
              <label key={item}>
                <input type="checkbox" checked={languages.includes(item)} aria-label={`Language ${item}`} disabled={!languages.includes(item) && languages.length >= languageCount} onChange={() => toggleLanguage(item)} /> {item}
              </label>
            ))}
          </div>
        </div>
      </>
    )
  );
}
