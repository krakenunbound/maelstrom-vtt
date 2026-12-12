import { STATS } from "../siege";
import { type WizardState } from "./useWizard";
import { Plate, type Stat, STAT_NAME, signed } from "./shared";

export function PrimesPage({
  cls, final, forcedPrimes, primeFrom, primesAllowed, primes, togglePrime,
}: WizardState["primes"]) {
  return (
    <>
      <Plate>Prime Attributes</Plate>
      <div className="ccw-panel">
        <p>
          <b>
            Primes chosen: {primes.size} of {primesAllowed}
          </b>
        </p>
        {(STATS as readonly Stat[]).map((stat) => {
          const forced = forcedPrimes.includes(stat);
          return (
            <label key={stat} className="ccw-prime-row">
              <input type="checkbox" checked={primes.has(stat)} disabled={forced || !cls} onChange={(event) => togglePrime(stat, event.target.checked)} aria-label={`${stat} prime`} />
              <b>{STAT_NAME[stat]}</b>
              <span>{final(stat) ?? "—"}</span>
              <span className="hint">{forced ? `   (${primeFrom(stat)})` : ""}</span>
            </label>
          );
        })}
      </div>
    </>
  );
}

export function HitPointsPage({
  rolling, level, hp, hpCleared, cls, con, hpTotal, unsupported, hpPlan, maxFirstHp, rollHitPoints,
}: WizardState["hp"]) {
  return (
    <>
      <Plate>Hit Points</Plate>
      <div className="ccw-panel">
        <div className="ccw-row">
          {!(maxFirstHp && level === 1) ? (
            <button type="button" className="ccw-button" onClick={() => void rollHitPoints()} disabled={rolling === "hp"} data-action="roll-hp">
              {rolling === "hp" ? "Rolling…" : maxFirstHp ? `Roll Hit Points (Levels 2–${level})` : "Roll Hit Points"}
            </button>
          ) : (
            <span className="hint" data-max-hp-note>Full 1st-level hit die enabled by Castle Keeper</span>
          )}
          <b data-hp-total={hpTotal}>Total hit points: {hpTotal}</b>
        </div>
        {!cls ? <p>Choose a class first.</p> : null}
        {unsupported ? <p className="ccw-warn">{unsupported}</p> : null}
        {hpCleared ? <p className="ccw-warn">Your previous HP roll was cleared after a character change. Roll Hit Points again.</p> : null}
        {hpPlan.map((step, index) => (
          <p key={step.n} className="ccw-plan">
            Level {step.n}:&nbsp;&nbsp; {step.dice || ""} {step.flat ? signed(step.flat) : ""} {con && step.dice ? `${signed(con)} Con` : ""} {hp[index] !== undefined ? `  = ${hp[index]}` : ""}
          </p>
        ))}
      </div>
    </>
  );
}
