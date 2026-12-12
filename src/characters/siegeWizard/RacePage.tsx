import { raceLanguages } from "../siege";
import { type WizardState } from "./useWizard";
import { Plate, RACE_ART, artKey, ART_BASE, type Row, num, signed, STAT_NAME, sourceOf, Card, plain, PickList } from "./shared";

export function RacePage({
  races, raceName, race, chooseRace,
}: WizardState["race"]) {
  return (
    race ? (
      <>
        <Plate
          action={
            <button type="button" className="ccw-change" data-action="change-race" onClick={() => chooseRace(null)}>
              Change Race
            </button>
          }
        >
          {String(race.name).toUpperCase()}
        </Plate>
        <div className="ccw-chosen">
          {RACE_ART.has(artKey(String(race.name))) ? <img className="ccw-portrait" src={`${ART_BASE}/races/${artKey(String(race.name))}.webp`} alt="" /> : null}
          <div className="ccw-chosen-info">
            <h3>{String(race.name)}</h3>
            <p>
              Attribute modifiers:{" "}
              {Object.entries((race.attrmods as Row) ?? {})
                .filter(([, mod]) => num(mod))
                .map(([stat, mod]) => `${signed(num(mod))} ${STAT_NAME[stat] ?? stat}`)
                .join(", ") || "None"}
            </p>
            {race.speed ? <p>Move: {String(race.speed)}</p> : null}
            <p>Extra primes to choose: {num(race.primechoice)}</p>
            <p>Languages: {(raceLanguages(race) as string[]).join(", ") || "—"}</p>
            <p>Source: {sourceOf(race)}</p>
          </div>
        </div>
        <Plate>Traits</Plate>
        {Object.values((race.abilities as Record<string, Row>) ?? {})
          .filter((row) => row && typeof row === "object")
          .sort((a, b) => String(a.name).localeCompare(String(b.name)))
          .map((row) => (
            <Card key={String(row.name)} title={String(row.name)} text={plain(row.text)} />
          ))}
      </>
    ) : (
      <>
        <Plate>Races</Plate>
        <PickList rows={races} chosen={raceName} kind="race" onPick={chooseRace} />
      </>
    )
  );
}
