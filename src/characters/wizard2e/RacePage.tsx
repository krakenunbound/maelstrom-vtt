import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { RACES, raceKey, signed } from "../../../shared/adnd2e/rules.mjs";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";
import { titled, Lore, SHORT } from "./shared";

export function RacePage({
  session, abilities, race, chooseRace, known,
}: Wizard2eState["race"]) {
  return (
    race ? (
      <>
        <Plate
          action={
            <button type="button" className="ccw-change" data-action="change-race" onClick={() => chooseRace("")}>
              Change Race...
            </button>
          }
        >
          {race.toUpperCase()}
        </Plate>
        <div className="ccw-panel">
          {(() => {
            const row = RACES[raceKey(race) as keyof typeof RACES] as { adjust: Record<string, number>; movement: number; infravision: number; multi: string[] };
            return (
              <>
                <p>Ability adjustments: {Object.entries(row.adjust).map(([stat, change]) => `${signed(change)} ${titled(stat)}`).join(", ") || "None"}</p>
                <p>Movement {row.movement}; infravision {row.infravision ? `${row.infravision} feet` : "none"}.</p>
                <p>Languages known: {known.join(", ")}</p>
                <p>Multi-classes: {row.multi.join(", ") || "none (humans dual-class instead)"}</p>
              </>
            );
          })()}
        </div>
        <Lore session={session} title="About this Race" top="getRaceDescTop" below="getRaceDescBelow" image="getRaceImage" args={[race]} />
      </>
    ) : (
      <>
        <Plate>Races</Plate>
        <div className="ccw-picklist">
          {Object.values(RACES)
            .filter((item) => !W.raceBlocked(item.name, abilities))
            .map((item) => (
              <div key={item.name} className="ccw-pick">
                <button type="button" className="ccw-add" aria-label={`Choose ${item.name}`} data-race={item.name} onClick={() => chooseRace(item.name)}>
                  +
                </button>
                <span className="ccw-pick-name">{item.name}</span>
                <span className="ccw-pick-source">{Object.entries(item.adjust as Record<string, number>).map(([stat, change]) => `${signed(change)} ${SHORT[stat]}`).join(", ") || "-"}</span>
              </div>
            ))}
        </div>
      </>
    )
  );
}
