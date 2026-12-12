import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { signed, skillKey } from "../../../shared/dnd5e/rules.mjs";
import { type Wizard5eState } from "./useWizard5e";
import { Choose, Feature, titled, type Row, num, SHORT, type Stat } from "./shared";

export function ClassPage({
  profile, classes, spellsAll, skillConflict, speciesName, className, level, setLevel, spells, setSpells,
  spellFilter, setSpellFilter, classRecord, subclassName, klass, allowedClasses, decisions, decisionsUnder,
  open, caster, legacyClass, casterMod, slots, maxSpellLevel, counts, hasSpellcasting, available, pickClass,
}: Wizard5eState["class"]) {
  return (
    <>
      <Plate action={klass ? <button type="button" className="ccw-change" data-action="change-class" onClick={() => pickClass(null)}>Change Class</button> : null}>{klass ? `${klass.name.toUpperCase()}${subclassName ? ` (${subclassName})` : ""}` : "CLASSES"}</Plate>
      {!klass ? (
        <Choose records={classes} kind="class" onPick={(record) => pickClass(record)} blocked={(record) => (allowedClasses && !allowedClasses.includes(record.name.toLowerCase()) ? `not for ${/^[aeiou]/i.test(speciesName) ? "an" : "a"} ${speciesName}` : null)} />
      ) : (
        <>
          <div className="ccw-row ccw-panel">
            <b>Level</b>
            <button type="button" aria-label="Class level down" data-action="level-down" disabled={level <= 1} onClick={() => setLevel(level - 1)}>
              ◄
            </button>
            <span className="w5-level" data-class-level>{level}</span>
            <button type="button" aria-label="Class level up" data-action="level-up" disabled={level >= profile.maxLevel} onClick={() => setLevel(level + 1)}>
              ►
            </button>
            {allowedClasses && !allowedClasses.includes(className.toLowerCase()) ? <span className="ccw-warn">{/^[aeiou]/i.test(speciesName) ? "An" : "A"} {speciesName} cannot be {/^[aeiou]/i.test(className) ? "an" : "a"} {className}.</span> : null}
          </div>
          <div className="ccw-panel w5-features">
            <Feature
              title="Proficiencies"
              text={[`Saving Throws: ${klass.saves.map(titled).join(", ")}`, `Skills: ${String((((classRecord?.data.proficiencies ?? {}) as Row).skills as Row | undefined)?.text ?? "")}`, klass.armor ? `Armor: ${klass.armor}` : "", klass.weapons ? `Weapons: ${klass.weapons}` : "", klass.tools ? `Tools: ${klass.tools}` : ""].filter(Boolean).join(". ")}
              alert={open("class", "class:proficiencies")}
            >
              {decisions.class.some((item) => item.id.startsWith("class:proficiencies")) ? (
                <p className="w5-choice-hint">
                  Select your proficiencies from the drop-down boxes below.
                  {skillConflict?.targetTab === "class" ? (
                    <span className="w5-conflict-inline"> ({skillConflict.source} already grants {skillConflict.skills.join(", ")} — choose a different option.)</span>
                  ) : null}
                </p>
              ) : null}
              {decisionsUnder("class", "class:proficiencies")}
            </Feature>
            {klass.features.map((feature) => (
              <Feature key={feature.id} title={feature.name} level={feature.level} text={feature.text} alert={open("class", `${feature.id}:`)}>
                {decisionsUnder("class", `${feature.id}:`)}
              </Feature>
            ))}
          </div>
          {hasSpellcasting ? (
            <>
              <Plate>SPELLS</Plate>
              <div className="ccw-panel w5-spells">
                {(() => {
                  const pickedCantrips = spells.filter((spell) => !num(spellsAll.find((item) => item.name === spell)?.data.level)).length;
                  const pickedLeveled = spells.filter((spell) => num(spellsAll.find((item) => item.name === spell)?.data.level) > 0).length;
                  const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);
                  const levelRange = maxSpellLevel <= 1 ? "1st Level" : `1st–${ordinal(maxSpellLevel)} Level`;
                  const spellKindLabel =
                    counts.kind === "spellbook"
                      ? `${levelRange} Spellbook Spells`
                      : counts.kind === "known"
                        ? `${levelRange} Spells Known`
                        : `${levelRange} Prepared Spells`;
                  const slotSummary = Object.entries(slots)
                    .sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))
                    .map(([key, val]) => `${val.max} × ${ordinal(Number(key.slice(1)))}-level`)
                    .join(", ");
                  const classKey = skillKey(className);
                  const statLabel = caster ? SHORT[caster.stat as Stat] : "";
                  return (
                    <div className="w5-spell-guide">
                      <div className="w5-spell-guide-head">Please choose:</div>
                      <ul className="w5-spell-guide-list">
                        {counts.cantrips ? (
                          <li className={pickedCantrips >= counts.cantrips ? "done" : ""}>
                            <b data-count="cantrips">{counts.cantrips}</b> Cantrips — You have selected <b>{pickedCantrips}</b> out of <b>{counts.cantrips}</b> available
                          </li>
                        ) : null}
                        {counts.prepared ? (
                          <li className={pickedLeveled >= counts.prepared ? "done" : ""}>
                            <b data-count="prepared">{counts.prepared}</b> {spellKindLabel} — You have selected <b>{pickedLeveled}</b> out of <b>{counts.prepared}</b> available
                            {legacyClass && classKey === "wizard" && level > 1 ? ` (6 at 1st level + 2 per level gained)` : ""}
                          </li>
                        ) : null}
                      </ul>
                      <div className="w5-spell-meta">
                        {slotSummary ? (
                          <span>
                            <b>Spell Slots:</b> {slotSummary}
                          </span>
                        ) : null}
                        {legacyClass && classKey === "wizard" && counts.dailyPrepared != null && casterMod !== null ? (
                          <span>
                            <b>Prepare per Day:</b> {counts.dailyPrepared} ({statLabel} {signed(casterMod)} + Level {level})
                          </span>
                        ) : null}
                        {legacyClass && (classKey === "cleric" || classKey === "druid" || classKey === "paladin") && casterMod !== null ? (
                          <span>
                            <b>Prepared Formula:</b> {statLabel} {signed(casterMod)} + {classKey === "paladin" ? "½ Level" : `Level ${level}`} (updates if you change {statLabel} on Abilities)
                          </span>
                        ) : null}
                      </div>
                      {maxSpellLevel >= 2 ? (
                        <p className="hint w5-spell-note">
                          In 5E, spells {counts.kind === "spellbook" ? "in your spellbook" : counts.kind === "known" ? "known" : "prepared"} are a single shared pool across any spell level you can cast (not split by level — your Spell Slots above limit how many of each level you cast per rest).
                        </p>
                      ) : null}
                    </div>
                  );
                })()}
                <div className="ccw-filter">
                  <label>
                    Name <input value={spellFilter.name} aria-label="Spell name filter" onChange={(event) => setSpellFilter({ ...spellFilter, name: event.target.value })} />
                  </label>
                  {["", ...Array.from({ length: maxSpellLevel + 1 }, (_, index) => String(index))].map((value) => (
                    <button key={value || "all"} type="button" aria-pressed={spellFilter.level === value} data-spell-level={value || "all"} onClick={() => setSpellFilter({ ...spellFilter, level: value })}>
                      {value === "" ? "All" : value === "0" ? "Cantrips" : value}
                    </button>
                  ))}
                </div>
                <div className="w5-spell-lists">
                  <div>
                    <b>Spells</b>
                    {available
                      .filter((spell) => !spells.includes(spell.name) && (!spellFilter.level || String(num(spell.data.level)) === spellFilter.level) && spell.name.toLowerCase().includes(spellFilter.name.toLowerCase()))
                      .map((spell) => (
                        <div key={spell.id} className="ccw-pick">
                          <button type="button" className="ccw-add" title="Learn" aria-label={`Learn ${spell.name}`} data-learn-spell={spell.name} onClick={() => setSpells([...spells, spell.name])}>
                            +
                          </button>
                          <span>{spell.name}</span>
                          <small className="hint">{num(spell.data.level) ? `level ${num(spell.data.level)}` : "cantrip"}</small>
                        </div>
                      ))}
                  </div>
                  <div>
                    <b>Known</b>
                    {spells.map((spell) => (
                      <div key={spell} className="ccw-pick" data-known-spell={spell}>
                        <button type="button" className="ccw-add" title="Unlearn" aria-label={`Unlearn ${spell}`} onClick={() => setSpells(spells.filter((item) => item !== spell))}>
                          −
                        </button>
                        <span>{spell}</span>
                        <span />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </>
      )}
    </>
  );
}
