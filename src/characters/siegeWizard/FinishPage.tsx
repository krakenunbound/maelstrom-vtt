import { ArtChoice } from "../ArtPicker";
import { BINARY_GENDERS, randomAppearance, randomDeity, randomGender, randomizeBio, randomName, randomPhysique } from "../bioRandom";
import { STATS } from "../siege";
import { type WizardState } from "./useWizard";
import { Plate, ART_BASE, type Stat, copper } from "./shared";

export function FinishPage({
  session, raceName, className, level, gold, cart, spells, details, setDetails, art, setArt, error, creating,
  cls, hpTotal, left, alignment, warnings, create, badge,
}: WizardState["finish"]) {
  return (
    <>
      <Plate>Warnings</Plate>
      <div className="ccw-panel">
        {warnings.length === 0 ? <p>Nothing left to do: the character is ready.</p> : null}
        {warnings.map((text) => (
          <p key={text} className="ccw-warning">
            <img src={`${ART_BASE}/alert.webp`} alt="" /> <b>WARNING</b> {text}
          </p>
        ))}
      </div>
      <Plate
        action={
          <button
            type="button"
            className="ccw-button"
            data-action="randomize-details"
            title="Randomize name, gender, alignment, deity, age, height, weight and appearance"
            onClick={() => setDetails((current) => ({ ...current, ...randomizeBio({ race: raceName, allowedAlignments: alignment.allowed }) }))}
          >
            Randomize All
          </button>
        }
      >
        Details
      </Plate>
      <div className="ccw-panel ccw-details">
        <ArtChoice session={session} race={raceName ?? ""} cls={className ?? ""} gender={details.gender ?? ""} value={art} onChange={setArt} />
        <label>
          Name{" "}
          <span className="ccw-inline-roll">
            <input value={details.name ?? ""} onChange={(event) => setDetails({ ...details, name: event.target.value })} aria-label="Character name" />
            <button type="button" className="ccw-step" title="Random name" aria-label="Randomize name" onClick={() => setDetails((c) => ({ ...c, name: randomName(raceName, c.gender ?? "") }))}>
              🎲
            </button>
          </span>
        </label>
        <label title={`Allowed: ${className || "any class"}: ${alignment.rule}`}>
          Alignment{" "}
          <select value={details.alignment ?? ""} onChange={(event) => setDetails({ ...details, alignment: event.target.value })} aria-label="alignment">
            <option value="">—</option>
            {alignment.allowed.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Deity{" "}
          <span className="ccw-inline-roll">
            <input value={details.deity ?? ""} onChange={(event) => setDetails({ ...details, deity: event.target.value })} aria-label="deity" />
            <button type="button" className="ccw-step" title="Random deity" aria-label="Randomize deity" onClick={() => setDetails((c) => ({ ...c, deity: randomDeity(c.alignment ?? "") }))}>
              🎲
            </button>
          </span>
        </label>
        <label>
          Gender{" "}
          <span className="ccw-inline-roll">
            <select value={details.gender ?? ""} onChange={(event) => setDetails({ ...details, gender: event.target.value })} aria-label="gender">
              <option value="">—</option>
              {BINARY_GENDERS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <button type="button" className="ccw-step" title="Roll Male or Female" aria-label="Randomize gender" onClick={() => setDetails((c) => ({ ...c, gender: randomGender() }))}>
              🎲
            </button>
          </span>
        </label>
        <div className="ccw-row">
          {(["age", "height", "weight"] as const).map((key) => (
            <label key={key}>
              {key[0].toUpperCase() + key.slice(1)} <input className="short" value={details[key] ?? ""} onChange={(event) => setDetails({ ...details, [key]: event.target.value })} aria-label={key} />
            </label>
          ))}
          <button type="button" className="ccw-step" title="Randomize age, height & weight" aria-label="Randomize physique" onClick={() => setDetails((c) => ({ ...c, ...randomPhysique(raceName, c.gender ?? "") }))}>
            🎲
          </button>
        </div>
        <label className="wide">
          Appearance{" "}
          <span className="ccw-inline-roll">
            <input value={details.appearance ?? ""} onChange={(event) => setDetails({ ...details, appearance: event.target.value })} aria-label="appearance" />
            <button type="button" className="ccw-step" title="Random appearance" aria-label="Randomize appearance" onClick={() => setDetails((c) => ({ ...c, appearance: randomAppearance() }))}>
              🎲
            </button>
          </span>
        </label>
        <label className="wide">
          Notes <textarea value={details.notes ?? ""} onChange={(event) => setDetails({ ...details, notes: event.target.value })} aria-label="notes" />
        </label>
      </div>
      <Plate>Create</Plate>
      <div className="ccw-panel">
        <button type="button" className="play-button ccw-create" onClick={() => void create()} disabled={creating} data-action="create-character">
          {creating ? "Creating…" : "Create Character"}
        </button>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <Plate>Summary</Plate>
      <div className="ccw-panel">
        <div className="ccw-badges">{(STATS as readonly Stat[]).map((stat) => badge(stat, true))}</div>
        <p>
          Name: {details.name || "-"}      Alignment: {details.alignment || "-"}
        </p>
        <p>
          Race: {raceName || "-"}      Class: {className || "-"} {cls ? level : ""}
        </p>
        <p>
          Hit points: {hpTotal || "-"}      Coin left: {gold === null ? "-" : copper(left)}      Items: {cart.map((entry) => `${entry.name}${entry.count > 1 ? ` x${entry.count}` : ""}`).join(", ") || "-"}      Spells: {spells.length}
        </p>
      </div>
    </>
  );
}
