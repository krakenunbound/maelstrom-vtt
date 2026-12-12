import { ArtChoice } from "../ArtPicker";
import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { STATS } from "../../../shared/adnd2e/rules.mjs";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";
import { titled, SHORT } from "./shared";

export function FinishPage({
  session, strPercent, race, cls, kit, alignment, gold, cart, name, setName, bio, setBio, art, setArt, error,
  creating, build, final, left, rollBio, rollAllBio, warnings, create,
}: Wizard2eState["commit"]) {
  return (
    <>
      <Plate>Warnings</Plate>
      <div className="ccw-panel">
        {warnings.length === 0 ? <p>Everything is chosen: the character is ready.</p> : <p>Still to do (you can create the character anyway; the sheet's notes will list it):</p>}
        {warnings.map((text) => (
          <p key={text} className="ccw-warning">
            - {text}
          </p>
        ))}
      </div>
      <Plate>Details</Plate>
      <div className="ccw-panel ccw-details">
        <ArtChoice session={session} race={race} cls={cls} gender={bio.gender ?? ""} value={art} onChange={setArt} />
        <label>
          Name <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" />
        </label>
        <p>
          Race: {race || "-"} · Class: {W.classComboLabel(build) || "-"}
          {kit ? ` (${kit.name})` : ""} · Alignment: {alignment || "-"}
        </p>
        <div className="ccw-row">
          <button type="button" data-action="roll-details" onClick={() => void rollAllBio()} disabled={!race}>
            Roll All Details
          </button>
        </div>
        {W.BIO_FIELDS.map((key: string) => (
          <label key={key} className={["personalitytraits", "ideals", "bonds", "flaws", "appearance", "notes"].includes(key) ? "wide" : ""}>
            {{ agemax: "Max age", personalitytraits: "Personality", ideals: "Ideals", bonds: "Bonds", flaws: "Flaws" }[key] ?? titled(key)}{" "}
            {key === "notes" ? <textarea value={bio[key] ?? ""} aria-label={key} onChange={(event) => setBio({ ...bio, [key]: event.target.value })} /> : <input value={bio[key] ?? ""} aria-label={key} onChange={(event) => setBio({ ...bio, [key]: event.target.value })} />}
            {W.bioRoll(key, race, bio.gender) && race ? (
              <button type="button" aria-label={`Roll ${key}`} onClick={() => void rollBio(key)}>
                ⚄
              </button>
            ) : null}
          </label>
        ))}
      </div>
      <Plate>Create</Plate>
      <div className="ccw-panel">
        <p className="ccw-plan">
          {STATS.map((stat) => `${SHORT[stat]} ${final(stat) ?? "-"}${stat === "strength" && final(stat) === 18 && strPercent ? `/${strPercent === 100 ? "00" : String(strPercent).padStart(2, "0")}` : ""}`).join("   ")}
        </p>
        {gold !== null ? <p>Gold left: {W.copperText(Math.max(0, left))}</p> : null}
        {cart.length ? <p>Items: {cart.map((row) => `${row.name}${row.count > 1 ? ` x${row.count}` : ""}`).join(", ")}</p> : null}
        <button type="button" className="play-button ccw-create" data-action="wizard-finish" disabled={creating} onClick={() => void create()}>
          {creating ? "Creating…" : "Create Character"}
        </button>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </>
  );
}
