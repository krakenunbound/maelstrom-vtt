import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { signed, SKILLS } from "../../../shared/dnd5e/rules.mjs";
import { plain } from "../../../shared/dnd5e/wizard.mjs";
import { type Wizard5eState } from "./useWizard5e";
import { Choose, SHORT, Feature, titled } from "./shared";

export function RacePage({
  words, speciesList, setAncestryName, choices, speciesRecord, ancestries, ancestryRecord, kin, kinAdjust,
  decisions, speciesAsi, decisionsUnder, open, pickSpecies,
}: Wizard5eState["species"]) {
  return (
    <>
      <Plate action={kin ? <button type="button" className="ccw-change" data-action="change-species" onClick={() => pickSpecies(null)}>Change {words.species}</button> : null}>{kin ? `${kin.name}${ancestryRecord ? ` (${ancestryRecord.name})` : ""}`.toUpperCase() : words.species.toUpperCase()}</Plate>
      {!kin ? (
        <Choose records={speciesList} kind="species" onPick={(record) => pickSpecies(record)} />
      ) : (
        <>
          {ancestries.length ? (
            ancestryRecord ? (
              <div className="ccw-row">
                <button type="button" data-action="change-ancestry" onClick={() => setAncestryName("")}>
                  Change Ancestry
                </button>
              </div>
            ) : (
              <>
                <Plate>ANCESTRY</Plate>
                <Choose records={ancestries} kind="ancestry" onPick={(record) => setAncestryName(record.name)} />
              </>
            )
          ) : null}
          <div className="ccw-panel w5-summary-bar">
            {Object.entries(speciesAsi).some(([, n]) => n !== 0) ? (
              <span>
                <b>Ability Bonuses:</b> {Object.entries(speciesAsi).filter(([, n]) => n !== 0).map(([stat, n]) => `${SHORT[stat]} ${signed(n)}`).join(", ")}
              </span>
            ) : null}
            <span>
              <b>Size:</b> {choices["species:size"] || kin.size}
            </span>
            <span>
              <b>Speed:</b> {kin.speed} ft.
            </span>
            {kin.darkvision ? (
              <span>
                <b>Darkvision:</b> {kin.darkvision} ft.
              </span>
            ) : null}
            {kin.languages.base.length ? (
              <span>
                <b>Default Languages:</b> {kin.languages.base.join(", ")}
              </span>
            ) : null}
            {kin.skills.base.length ? (
              <span>
                <b>Skills:</b> {kin.skills.base.map((key) => SKILLS[key as keyof typeof SKILLS]?.[0] ?? key).join(", ")}
              </span>
            ) : null}
            {kin.spells?.length ? (
              <span>
                <b>Innate Spells:</b> {kin.spells.join(", ")}
              </span>
            ) : null}
          </div>
          <div className="ccw-panel w5-features">
            <Feature title="Size" text={plain(kin.traits.find((trait) => /^size$/i.test(String(trait.name)))?.text ?? "") || String(speciesRecord?.data.size ?? kin.size)} alert={open("species", "species:size")}>
              {decisionsUnder("species", "species:size")}
            </Feature>
            <Feature title="Speed" text={`${kin.speed} feet`} />
            {kin.is2024 ? (
              <Feature title="Languages" text="Your character knows at least three languages: Common plus two languages you choose from the Standard Languages table." alert={open("species", "species:language")}>
                {decisionsUnder("species", "species:language")}
              </Feature>
            ) : null}
            {Object.keys(kinAdjust).length ? <Feature title="Ability Adjustments" text={Object.entries(kinAdjust).map(([stat, n]) => `${titled(stat)} ${signed(n)}`).join(", ")} /> : null}
            {decisions.species.some((item) => item.id.startsWith("species:asi")) ? (
              <Feature title="Ability Score Increase" alert={open("species", "species:asi")}>
                {decisionsUnder("species", "species:asi")}
              </Feature>
            ) : null}
            {kin.traits.filter((trait) => !/^(size|speed)$/i.test(String(trait.name))).map((trait) => {
              const key = String(trait.name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
              return (
                <Feature key={`${String(trait.from)}-${String(trait.name)}`} title={String(trait.name)} text={plain(trait.text)} alert={open("species", `species:${key}`) || (key === "versatile" && open("species", "species:feat"))}>
                  {decisionsUnder("species", `species:${key}:`)}
                  {key === "versatile" || /feat/.test(key) ? decisionsUnder("species", "species:feat") : null}
                </Feature>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
