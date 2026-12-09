import { useState } from "react";
import { SSD_ARCS, SSD_COMPARTMENTS } from "../../shared/starships/rules.mjs";

// Interactive BattleTech / MechWarrior-style Starship Tactical SSD:
// 4-facing concentric bubble paper-doll (Shields -> Armour -> Structure),
// pilot facing rolls, engineer shield diversion, Fuel & Heat gauges, and
// Oxygen + Compartment Bulkhead Seals.

export type SsdTrack = { max: number; filled?: number; used?: number; threshold?: number };
export type SsdArc = { shields: SsdTrack; armour: SsdTrack; structure: SsdTrack };
export type SsdData = {
  facing: string;
  arcs: Record<string, SsdArc>;
  fuel: SsdTrack;
  heat: SsdTrack;
  oxygen: SsdTrack;
  compartments: Record<string, { breached: boolean; sealed: boolean }>;
};

type Props = {
  ssd: SsdData;
  gm: boolean;
  canHelm: boolean;
  canEngineer: boolean;
  onEdit: (changes: { path: string; value: unknown }[]) => void;
};

const ARC_META = SSD_ARCS as { key: string; label: string; compartment: string }[];
const COMP_META = SSD_COMPARTMENTS as { key: string; label: string; arc: string }[];

function Bubbles({
  max,
  filled,
  kind,
  editable,
  label,
  threshold,
  invertFill,
  onSet,
}: {
  max: number;
  filled: number;
  kind: "shield" | "armour" | "structure" | "fuel" | "heat" | "oxygen";
  editable: boolean;
  label: string;
  threshold?: number;
  invertFill?: boolean;
  onSet?: (next: number) => void;
}) {
  const count = Math.max(1, Math.min(24, max));
  return (
    <span className={`ssd-bubbles ssd-kind-${kind}`} role="group" aria-label={label}>
      {Array.from({ length: count }, (_, idx) => {
        // invertFill=true for Heat (0 = empty, filled = hot rising left->right);
        // default (Shields/Armour/Structure/Fuel/O2): intact bubbles lit left->right, damaged/spent darkened from right->left.
        const isSpent = invertFill ? idx < filled : idx >= count - filled;
        const isHot = kind === "heat" && threshold !== undefined && idx + 1 >= threshold;
        const isWarn = kind === "heat" && threshold !== undefined && idx + 1 >= Math.floor(threshold * 0.6) && !isHot;
        const clickVal = () => {
          if (!onSet) return;
          if (invertFill) {
            const target = idx + 1;
            onSet(filled === target ? target - 1 : target);
          } else {
            // Clicking bubble index toggles damage up to this bubble from the right.
            const targetSpent = count - idx;
            onSet(filled === targetSpent ? targetSpent - 1 : targetSpent);
          }
        };
        return (
          <button
            key={idx}
            type="button"
            disabled={!editable}
            className={`ssd-dot${isSpent ? " spent" : " intact"}${isHot ? " hot" : ""}${isWarn ? " warn" : ""}`}
            title={
              invertFill
                ? `${label}: ${idx + 1}/${count}${isHot ? " (OVERHEAT)" : ""}`
                : `${label}: ${count - filled}/${count} intact`
            }
            onClick={clickVal}
          />
        );
      })}
    </span>
  );
}

export function ShipTacticalSSD({ ssd, gm, canHelm, canEngineer, onEdit }: Props) {
  const [divertFrom, setDivertFrom] = useState("aft");
  const [divertTo, setDivertTo] = useState("fore");
  const [testArc, setTestArc] = useState("fore");
  const [testDmg, setTestDmg] = useState("6");

  const fuelLeft = Math.max(0, (ssd.fuel.max || 1) - (ssd.fuel.used || 0));
  const fuelPct = fuelLeft / Math.max(1, ssd.fuel.max || 1);
  const heatUsed = ssd.heat.used || 0;
  const heatThresh = ssd.heat.threshold || 9;
  const overheating = heatUsed >= heatThresh;
  const oxyLeft = Math.max(0, (ssd.oxygen.max || 1) - (ssd.oxygen.used || 0));
  const openBreaches = COMP_META.filter((c) => ssd.compartments[c.key]?.breached && !ssd.compartments[c.key]?.sealed).length;

  const arcPct = (key: string) => {
    const a = ssd.arcs[key];
    if (!a) return 0;
    return Math.max(0, (a.shields.max - (a.shields.filled || 0)) / Math.max(1, a.shields.max));
  };

  const renderArc = (arcKey: string) => {
    const meta = ARC_META.find((a) => a.key === arcKey)!;
    const arc = ssd.arcs[arcKey];
    if (!arc) return null;
    const presenting = ssd.facing === arcKey;
    const shLeft = arc.shields.max - (arc.shields.filled || 0);
    const arLeft = arc.armour.max - (arc.armour.filled || 0);
    const stLeft = arc.structure.max - (arc.structure.filled || 0);
    const breached = Boolean(ssd.compartments[meta.compartment]?.breached);
    return (
      <div
        key={arcKey}
        className={`ssd-arc ssd-arc-${arcKey}${presenting ? " presenting" : ""}${shLeft === 0 ? " shields-down" : ""}${breached ? " breached" : ""}`}
        data-ssd-arc={arcKey}
      >
        <div className="ssd-arc-head">
          <b>{meta.label}</b>
          {presenting ? <span className="ssd-pill presenting">PRESENTING</span> : null}
          {shLeft === 0 ? <span className="ssd-pill down">SHD DOWN</span> : null}
          {!presenting && canHelm ? (
            <button
              type="button"
              className="ghost ssd-mini"
              data-action={`ssd-roll-${arcKey}`}
              title={`Roll ship to present ${meta.label} shields (-1 Fuel)`}
              disabled={fuelLeft < 1 && !gm}
              onClick={() => onEdit([{ path: "ssd.roll", value: { facing: arcKey, fuelCost: 1 } }])}
            >
              Roll here (-1 Fuel)
            </button>
          ) : null}
        </div>
        <div className="ssd-layer">
          <span className="ssd-tag shield">SHD</span>
          <Bubbles
            max={arc.shields.max}
            filled={arc.shields.filled || 0}
            kind="shield"
            editable={gm}
            label={`${meta.label} shields`}
            onSet={(v) => onEdit([{ path: `ssd.arcs.${arcKey}.shields.filled`, value: v }])}
          />
          <small className="ssd-count">{shLeft}/{arc.shields.max}</small>
        </div>
        <div className="ssd-layer">
          <span className="ssd-tag armour">ARM</span>
          <Bubbles
            max={arc.armour.max}
            filled={arc.armour.filled || 0}
            kind="armour"
            editable={gm}
            label={`${meta.label} armour`}
            onSet={(v) => onEdit([{ path: `ssd.arcs.${arcKey}.armour.filled`, value: v }])}
          />
          <small className="ssd-count">{arLeft}/{arc.armour.max}</small>
        </div>
        <div className="ssd-layer">
          <span className="ssd-tag structure">STR</span>
          <Bubbles
            max={arc.structure.max}
            filled={arc.structure.filled || 0}
            kind="structure"
            editable={gm}
            label={`${meta.label} structure`}
            onSet={(v) => onEdit([{ path: `ssd.arcs.${arcKey}.structure.filled`, value: v }])}
          />
          <small className="ssd-count">{stLeft}/{arc.structure.max}</small>
        </div>
      </div>
    );
  };

  return (
    <section className="ship-ssd" data-ship-ssd>
      <header className="ssd-topbar">
        <div>
          <h4>Tactical Systems Display (SSD)</h4>
          <small className="hint">
            Outer cyan = Shields · Middle amber = Armour · Inner red = Structure &amp; Breaches
          </small>
        </div>
        <div className="ssd-top-actions">
          {gm ? (
            <>
              <select className="cc-field" value={testArc} aria-label="Direct hit arc" onChange={(e) => setTestArc(e.target.value)}>
                {ARC_META.map((a) => (
                  <option key={a.key} value={a.key}>{a.label}</option>
                ))}
              </select>
              <input
                className="cc-field ssd-dmg-in"
                type="number"
                min={1}
                max={99}
                value={testDmg}
                aria-label="Direct hit damage"
                onChange={(e) => setTestDmg(e.target.value)}
              />
              <button
                type="button"
                data-action="ssd-apply-hit"
                title="Route incoming damage outside-in through Shields -> Armour -> Structure"
                onClick={() => onEdit([{ path: "ssd.hit", value: { arc: testArc, damage: Number(testDmg) || 1 } }])}
              >
                Apply Hit
              </button>
              <button
                type="button"
                className="ghost"
                data-action="ssd-tick"
                title="Advance 1 round: open breaches drain O2; reactor vents 2 heat"
                onClick={() => onEdit([{ path: "ssd.tick", value: true }])}
              >
                Tick Round
              </button>
              <button
                type="button"
                className="ghost"
                data-action="ssd-repair-all"
                title="Restore all shields, armour, structure, fuel, oxygen, and compartments"
                onClick={() => onEdit([{ path: "ssd.repairAll", value: true }])}
              >
                Drydock
              </button>
            </>
          ) : null}
        </div>
      </header>

      {/* 4-Arc Paper-Doll Schematic */}
      <div className="ssd-schematic">
        <div className="ssd-slot-fore">{renderArc("fore")}</div>
        <div className="ssd-slot-port">{renderArc("port")}</div>

        {/* Center Live Starship Hull & Shield Arc SVG */}
        <div className="ssd-hull-svg-wrap" title={`Presenting ${ssd.facing.toUpperCase()} arc`}>
          <svg viewBox="0 0 180 180" className="ssd-hull-svg" aria-label="Starship directional shield schematic">
            {/* Outer directional shield arcs */}
            <path
              d="M 42 36 A 74 74 0 0 1 138 36"
              className={`ssd-svg-arc${ssd.facing === "fore" ? " active" : ""}`}
              style={{ opacity: Math.max(0.12, arcPct("fore")) }}
            />
            <path
              d="M 36 138 A 74 74 0 0 1 36 42"
              className={`ssd-svg-arc${ssd.facing === "port" ? " active" : ""}`}
              style={{ opacity: Math.max(0.12, arcPct("port")) }}
            />
            <path
              d="M 144 42 A 74 74 0 0 1 144 138"
              className={`ssd-svg-arc${ssd.facing === "starboard" ? " active" : ""}`}
              style={{ opacity: Math.max(0.12, arcPct("starboard")) }}
            />
            <path
              d="M 138 144 A 74 74 0 0 1 42 144"
              className={`ssd-svg-arc${ssd.facing === "aft" ? " active" : ""}`}
              style={{ opacity: Math.max(0.12, arcPct("aft")) }}
            />
            {/* Ship Hull Silhouette */}
            <polygon
              points="90,26 112,58 134,88 128,128 110,144 104,134 76,134 70,144 52,128 46,88 68,58"
              className="ssd-svg-hull"
            />
            <line x1="90" y1="30" x2="90" y2="132" className="ssd-svg-spine" />
            <line x1="56" y1="88" x2="124" y2="88" className="ssd-svg-spine" />
            {/* Compartment status beacons inside the hull */}
            {[
              ["bridge", 90, 56],
              ["crew", 68, 86],
              ["cargo", 112, 86],
              ["medbay", 74, 108],
              ["airlock", 106, 108],
              ["engineering", 90, 124],
            ].map(([key, cx, cy]) => {
              const st = ssd.compartments[String(key)];
              const cls = st?.sealed ? "sealed" : st?.breached ? "breached" : "ok";
              return <circle key={String(key)} cx={Number(cx)} cy={Number(cy)} r={5.5} className={`ssd-svg-node ${cls}`} />;
            })}
            <text x="90" y="16" textAnchor="middle" className="ssd-svg-lbl">FORE</text>
            <text x="90" y="173" textAnchor="middle" className="ssd-svg-lbl">AFT</text>
          </svg>
        </div>

        <div className="ssd-slot-starboard">{renderArc("starboard")}</div>
        <div className="ssd-slot-aft">{renderArc("aft")}</div>
      </div>

      {/* Engineer Shield Power Diversion */}
      {canEngineer ? (
        <div className="ssd-divert-bar">
          <span><b>Divert Shields</b></span>
          <select className="cc-field" value={divertFrom} aria-label="Divert shields from" onChange={(e) => setDivertFrom(e.target.value)}>
            {ARC_META.map((a) => (
              <option key={a.key} value={a.key}>From {a.label}</option>
            ))}
          </select>
          <span>→</span>
          <select className="cc-field" value={divertTo} aria-label="Divert shields to" onChange={(e) => setDivertTo(e.target.value)}>
            {ARC_META.map((a) => (
              <option key={a.key} value={a.key}>To {a.label}</option>
            ))}
          </select>
          <button
            type="button"
            data-action="ssd-divert"
            disabled={divertFrom === divertTo}
            onClick={() => onEdit([{ path: "ssd.divert", value: { from: divertFrom, to: divertTo, amount: 2 } }])}
          >
            Shift 2 Bubbles (+1 Heat)
          </button>
        </div>
      ) : null}

      {/* Ship-Wide Resource Gauges: Fuel, Heat, Oxygen */}
      <div className="ssd-gauges">
        <div className={`ssd-gauge${fuelLeft === 0 ? " crit" : fuelPct <= 0.25 ? " warn" : ""}`} data-ssd-gauge="fuel">
          <div className="ssd-gauge-head">
            <b>Fuel</b>
            <span>{fuelLeft} / {ssd.fuel.max}</span>
            {fuelLeft === 0 ? <span className="ssd-pill down">BINGO FUEL</span> : fuelPct <= 0.25 ? <span className="ssd-pill warn">LOW FUEL</span> : null}
          </div>
          <Bubbles
            max={ssd.fuel.max}
            filled={ssd.fuel.used || 0}
            kind="fuel"
            editable={gm}
            label="Fuel bubbles"
            onSet={(v) => onEdit([{ path: "ssd.fuel.used", value: v }])}
          />
          {canHelm || canEngineer ? (
            <div className="ssd-gauge-btns">
              <button type="button" className="ghost ssd-mini" data-action="ssd-burn-1" disabled={fuelLeft < 1 && !gm} onClick={() => onEdit([{ path: "ssd.burnFuel", value: { amount: 1, reason: "Maneuver burn" } }])}>
                Maneuver -1
              </button>
              <button type="button" className="ghost ssd-mini" data-action="ssd-burn-2" disabled={fuelLeft < 2 && !gm} onClick={() => onEdit([{ path: "ssd.burnFuel", value: { amount: 2, reason: "System transit" } }])}>
                Transit -2
              </button>
              <button type="button" className="ghost ssd-mini" data-action="ssd-burn-4" disabled={fuelLeft < 4 && !gm} onClick={() => onEdit([{ path: "ssd.burnFuel", value: { amount: 4, reason: "Skein / Jump" } }])}>
                Jump -4
              </button>
              <button type="button" className="ghost ssd-mini" data-action="ssd-refuel" disabled={fuelLeft >= ssd.fuel.max} onClick={() => onEdit([{ path: "ssd.refuel", value: "full" }])}>
                Refuel
              </button>
            </div>
          ) : null}
        </div>

        <div className={`ssd-gauge${overheating ? " crit" : ""}`} data-ssd-gauge="heat">
          <div className="ssd-gauge-head">
            <b>Reactor Heat</b>
            <span>{heatUsed} / {ssd.heat.max}</span>
            {overheating ? <span className="ssd-pill down">OVERHEAT (-2 ATK)</span> : null}
          </div>
          <Bubbles
            max={ssd.heat.max}
            filled={heatUsed}
            kind="heat"
            threshold={heatThresh}
            invertFill
            editable={gm}
            label="Reactor heat bubbles"
            onSet={(v) => onEdit([{ path: "ssd.heat.used", value: v }])}
          />
          {canEngineer ? (
            <div className="ssd-gauge-btns">
              <button type="button" className="ghost ssd-mini" data-action="ssd-vent-heat" disabled={heatUsed <= 0} onClick={() => onEdit([{ path: "ssd.ventHeat", value: 3 }])}>
                Vent Heat (-3)
              </button>
            </div>
          ) : null}
        </div>

        <div className={`ssd-gauge${oxyLeft <= 3 || openBreaches > 0 ? " crit" : ""}`} data-ssd-gauge="oxygen">
          <div className="ssd-gauge-head">
            <b>Oxygen (O₂)</b>
            <span>{oxyLeft} / {ssd.oxygen.max}</span>
            {openBreaches > 0 ? <span className="ssd-pill down">LEAKING -{openBreaches}/RD</span> : null}
            {oxyLeft === 0 ? <span className="ssd-pill down">VACUUM!</span> : null}
          </div>
          <Bubbles
            max={ssd.oxygen.max}
            filled={ssd.oxygen.used || 0}
            kind="oxygen"
            editable={gm}
            label="Oxygen bubbles"
            onSet={(v) => onEdit([{ path: "ssd.oxygen.used", value: v }])}
          />
        </div>
      </div>

      {/* Compartments & Bulkhead Seals */}
      <div className="ssd-compartments" data-ssd-compartments>
        <div className="ssd-comp-head">
          <b>Compartments &amp; Bulkhead Seals</b>
          <small className="hint">Sealing a breached bulkhead stops O₂ loss immediately, but isolates that section (Vac Suit required inside).</small>
        </div>
        <div className="ssd-comp-grid">
          {COMP_META.map((c) => {
            const st = ssd.compartments[c.key] ?? { breached: false, sealed: false };
            const stateClass = st.sealed ? "sealed" : st.breached ? "breached" : "ok";
            const statusText = st.sealed
              ? st.breached
                ? "SEALED (BREACHED · VACUUM)"
                : "SEALED (ISOLATED)"
              : st.breached
                ? "HULL BREACH! (-1 O₂/rd)"
                : "Pressurized";
            return (
              <div key={c.key} className={`ssd-comp ${stateClass}`} data-ssd-comp={c.key}>
                <div className="ssd-comp-title">
                  <b>{c.label}</b>
                  <span className={`ssd-comp-status ${stateClass}`}>{statusText}</span>
                </div>
                <div className="ssd-comp-actions">
                  {canEngineer || canHelm ? (
                    <button
                      type="button"
                      className={st.breached && !st.sealed ? "" : "ghost ssd-mini"}
                      data-action={`ssd-seal-${c.key}`}
                      onClick={() => onEdit([{ path: "ssd.sealBulkhead", value: { compartment: c.key, sealed: !st.sealed } }])}
                    >
                      {st.sealed ? "Unseal" : "Seal Bulkhead"}
                    </button>
                  ) : null}
                  {st.breached && canEngineer ? (
                    <button
                      type="button"
                      className="ghost ssd-mini"
                      data-action={`ssd-patch-${c.key}`}
                      onClick={() => onEdit([{ path: "ssd.patchBreach", value: c.key }])}
                    >
                      Patch
                    </button>
                  ) : null}
                  {gm && !st.breached ? (
                    <button
                      type="button"
                      className="ghost ssd-mini"
                      data-action={`ssd-breach-${c.key}`}
                      onClick={() => onEdit([{ path: `ssd.compartments.${c.key}.breached`, value: true }])}
                    >
                      Breach
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
