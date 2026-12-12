import { ArtChoice } from "../ArtPicker";
import { BINARY_GENDERS, randomGender, randomizeBio } from "../bioRandom";
import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { mod, signed, SKILLS, skillKey, STATS } from "../../../shared/dnd5e/rules.mjs";
import { Icon } from "../../ui/icons";
import { type Wizard5eState } from "./useWizard5e";
import { type Stat, SHORT } from "./shared";

export function FinishPage({
  session, words, coins, main, speciesName, className, level, choices, name, setName, art, setArt, busy,
  problem, details, setDetails, rollingDetail, ancestryRecord, kin, bg, subclassName, klass, chosen, total,
  detailTables, rollDetail, skillsHave, totals, inventory, gearSpent, left, equipmentAlert, warnings, finish,
}: Wizard5eState["commit"]) {
  return (
    <>
      {warnings.length || equipmentAlert ? (
        <>
          <Plate>WARNINGS</Plate>
          <ul className="ccw-panel w5-warnings" data-warnings>
            {warnings.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
            {equipmentAlert ? <li>Select Equipment Choice</li> : null}
          </ul>
        </>
      ) : null}
      <Plate>SAVE</Plate>
      <div className="ccw-panel">
        <div className="ccw-row">
          <label>
            Name <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" />
          </label>
          <button type="button" className="ccw-button" data-action="wizard-finish" disabled={busy || !className} title={className ? "Make the character" : "Choose a class first"} onClick={() => void finish()}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
        <ArtChoice session={session} race={speciesName} cls={className} gender={details.gender ?? ""} value={art} onChange={setArt} />
        {problem ? <p className="ccw-warn">{problem}</p> : null}
      </div>
      <Plate>
        DETAILS{" "}
        <button
          type="button"
          className="ccw-button"
          data-action="randomize-details"
          onClick={() => {
            const bio = randomizeBio({ race: speciesName });
            setName(bio.name);
            setDetails((c) => ({ ...c, gender: bio.gender, age: bio.age, height: bio.height, weight: bio.weight, deity: bio.deity, alignment: bio.alignment }));
          }}
        >
          Randomize All
        </button>
      </Plate>
      <div className="ccw-panel w5-details" data-details>
        <div className="w5-details-grid">
          <label>
            Gender{" "}
            <span className="ccw-inline-roll">
              <select value={details.gender ?? ""} onChange={(event) => setDetails({ ...details, gender: event.target.value })} data-detail="gender">
                <option value="">—</option>
                {BINARY_GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <button type="button" className="ccw-step" title="Roll Male or Female" onClick={() => setDetails((c) => ({ ...c, gender: randomGender() }))}>
                🎲
              </button>
            </span>
          </label>
          {(
            [
              ["age", "Age"],
              ["height", "Height"],
              ["weight", "Weight"],
              ["deity", "Deity"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label} <input value={details[key] ?? ""} onChange={(event) => setDetails({ ...details, [key]: event.target.value })} data-detail={key} />
            </label>
          ))}
          <label>
            Alignment{" "}
            <select value={details.alignment ?? ""} onChange={(event) => setDetails({ ...details, alignment: event.target.value })} data-detail="alignment">
              <option value="" />
              {["Lawful Good", "Neutral Good", "Chaotic Good", "Lawful Neutral", "Neutral", "Chaotic Neutral", "Lawful Evil", "Neutral Evil", "Chaotic Evil", "Unaligned"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
        </div>
        {(
          [
            ["personalitytraits", "Personality traits"],
            ["ideals", "Ideals"],
            ["bonds", "Bonds"],
            ["flaws", "Flaws"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="w5-detail-text">
            <span className="w5-detail-label">
              {label}
              {detailTables[key] ? (
                <button type="button" className="ccw-button" data-roll-detail={key} disabled={Boolean(rollingDetail)} title={`Roll on ${detailTables[key]} (the roll goes to chat)`} onClick={() => rollDetail(key)}>
                  {rollingDetail === key ? "Rolling…" : <Icon name="d20" size={16} title="Roll" />}
                </button>
              ) : null}
            </span>
            <textarea rows={2} value={details[key] ?? ""} onChange={(event) => setDetails({ ...details, [key]: event.target.value })} data-detail={key} aria-label={label} />
          </div>
        ))}
      </div>
      <Plate>SUMMARY</Plate>
      <div className="ccw-panel w5-summary" data-summary>
        <div className="ccw-badges">
          {STATS.map((stat: Stat) => (
            <div key={stat} className="ccw-badge" data-badge={stat}>
              <span className="ccw-badge-label">{SHORT[stat]}</span>
              <b className="ccw-badge-total" data-final={stat}>
                {total(stat)}
              </b>
              <span className="ccw-badge-mod">{signed(mod(total(stat)))}</span>
            </div>
          ))}
        </div>
        <p>
          <b>{words.species}:</b> {kin ? `${kin.name}${ancestryRecord ? ` (${ancestryRecord.name})` : ""}` : "—"} · <b>Background:</b> {bg?.name ?? "—"} · <b>Class:</b> {klass ? `${klass.name} ${level}${subclassName ? ` (${subclassName})` : ""}` : "—"}
        </p>
        <p>
          <b>Speed:</b> {kin ? `${kin.speed} ft.` : "—"} · <b>Size:</b> {choices["species:size"] ?? kin?.size ?? "—"} {kin?.darkvision ? <> · <b>Senses:</b> Darkvision {kin.darkvision}</> : null}
        </p>
        <p>
          <b>Skills:</b> {[...new Set([...skillsHave, ...chosen("skill", "class").map(skillKey)])].map((key) => SKILLS[key as keyof typeof SKILLS]?.[0] ?? key).join(", ") || "—"}
        </p>
        <p>
          <b>Languages:</b> {[...(kin?.languages.base ?? []), ...(bg?.languages.base ?? []), ...chosen("language")].join(", ") || "—"}
        </p>
        <p>
          <b>Feats:</b> {[bg?.feat, ...chosen("feat")].filter(Boolean).join(", ") || "—"}
        </p>
        <p>
          <b>Proficiencies:</b> {[klass?.armor ? `Armor: ${klass.armor}` : "", klass?.weapons ? `Weapons: ${klass.weapons}` : "", [...new Set([...(bg?.tools.base ?? []), ...(klass?.toolsList?.base ?? []), ...chosen("toolprof")])].length ? `Tools: ${[...new Set([...(bg?.tools.base ?? []), ...(klass?.toolsList?.base ?? []), ...chosen("toolprof")])].join(", ")}` : ""].filter(Boolean).join("; ") || "—"}
        </p>
        <p>
          <b>Features:</b> {(klass?.features ?? []).map((feature) => feature.name).join(", ") || "—"}
        </p>
        <p>
          <b>Equipment:</b> {inventory.map(([itemName, count]) => (count > 1 ? `${count} ${itemName}` : itemName)).join(", ") || "—"} · {coins.filter((coin) => (gearSpent > 0 ? left[coin] : totals[coin])).map((coin) => `${gearSpent > 0 ? left[coin] : totals[coin]} ${coin}`).join(", ") || `0 ${main}`}
        </p>
      </div>
    </>
  );
}
