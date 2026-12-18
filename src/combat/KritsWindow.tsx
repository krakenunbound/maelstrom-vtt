import { useEffect } from "react";
import type { Session } from "../session/useSession";
import { EXTRA_OPTIONS, OPTIONS, PRESETS } from "../../shared/siege/krits.mjs";
import { SettingRow, SettingsSection, Toggle } from "../ui/SettingsParts";
import { useWindows } from "../ui/Windows";

// Effective complication odds shown beside the frequency picker so the GM knows
// the real per-attack probability (accounting for an optional d6 5-6 confirmation gate).
function oddsHint(value: string, hasConfirmGate: boolean): string {
  if (value === "off") return "Off";
  const mult = value === "half" ? 2 : value === "third" ? 3 : 1;
  const denom = 20 * mult * (hasConfirmGate ? 3 : 1);
  const pct = (100 / denom).toFixed(denom >= 100 ? 1 : 1);
  return `~1 in ${denom} attacks (${pct}%)`;
}

// Critical hits and fumbles, driven by the active Crits & Fumbles module for the
// campaign's ruleset (e.g. "Kraken's Krits & Fumbles 2E" in AD&D 2E, CKG Chapter 17
// in Castles & Crusades, or any ruleset's optional Crits & Fumbles .kpack activated
// under Modules -> Activation -> Tables & Tools).
export function KritsWindow({ session }: { session: Session }) {
  const windows = useWindows();
  // Re-query whenever active books or ruleset change so activating/deactivating
  // a Crits & Fumbles module in Modules updates this tab live.
  const activeBooksKey = [...(session.bookShelf?.active ?? [])].sort().join("|");

  useEffect(() => {
    session.ct("krits");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.ruleset, activeBooksKey]);

  const settings = session.krits;
  const extra = session.kritsExtra ?? {
    enabled: "on",
    preset: "classic",
    multiFumble: "first",
    friendlyFire: "ask",
    breakage: "normal",
    magicBreakage: "off",
    injuries: "off",
    arcane: "on",
    divine: "on",
    wildSurge: "on",
    discovery: "on",
  };
  const source = session.kritsSource;
  const rulesetLabel = source?.ruleset || session.ruleset || "this ruleset";

  if (!settings) {
    return (
      <div className="krits-window settings-window">
        <SettingsSection title="Crits & Fumbles">
          <p className="hint">Reading the table's settings…</p>
        </SettingsSection>
      </div>
    );
  }

  // No Crits & Fumbles module loaded for this ruleset: guide the GM to Modules -> Activation -> Tables & Tools.
  if (source && source.kind === "none") {
    return (
      <div className="krits-window settings-window">
        <SettingsSection
          title={`Crits & Fumbles (${rulesetLabel})`}
          note="Critical hit and fumble tables work like an optional per-ruleset module so each game uses tables designed for its own rules."
        >
          <div className="krits-empty-card" style={{ padding: "14px 16px", borderRadius: 8, border: "1px solid var(--panel-edge)", background: "var(--raise)", display: "flex", flexDirection: "column", gap: 10 }}>
            <strong>No Crits &amp; Fumbles module is loaded for {rulesetLabel}.</strong>
            <p className="hint" style={{ margin: 0 }}>
              Open <strong>Modules → Activation → Tables &amp; Tools</strong> and activate an optional Crits &amp; Fumbles book for {rulesetLabel}. Once active, its options will appear here automatically.
            </p>
            <div>
              <button
                type="button"
                className="accent"
                onClick={() => windows.open("books", "Modules", "activation")}
              >
                Open Modules → Activation
              </button>
            </div>
          </div>
        </SettingsSection>
      </div>
    );
  }

  const isCkg = source?.kind === "ckg";
  const hasConfirmGate = Boolean(source?.confirmGate);
  const hasCritTable = isCkg || source?.hasCrit !== false || source?.ckgFallback === "crit";
  const hasFumbleTable = isCkg || source?.hasFumble !== false || source?.ckgFallback === "fumble";
  const isPartialModule = source?.kind === "module" && (source.hasCrit === false || source.hasFumble === false);
  const isEnabled = extra.enabled !== "off";
  const currentPreset = extra.preset ?? "classic";
  const optionEntries = (Object.entries(OPTIONS) as [keyof typeof OPTIONS, (typeof OPTIONS)[keyof typeof OPTIONS]][]).filter(
    ([key]) => isCkg || Boolean(source?.ckgFallback) || key !== "mode",
  );
  const guardrailKeys: (keyof typeof EXTRA_OPTIONS)[] = ["multiFumble", "friendlyFire", "breakage", "magicBreakage", "injuries"];
  const systemKeys: (keyof typeof EXTRA_OPTIONS)[] = (["arcane", "divine", "wildSurge", "discovery"] as const).filter(
    (key) => !source?.systems || source.systems[key],
  );

  const isTwoSix = /traveller|mgt2/i.test(rulesetLabel);
  const partialNote = !isPartialModule
    ? ""
    : source?.ckgFallback
      ? ` This module provides ${source.hasCrit ? "Critical Hit" : "Fumble"} tables only; ${source.ckgFallback === "crit" ? "Critical Hits" : "Fumbles"} fall back to the built-in Castle Keeper's Guide.`
      : ` This module provides ${source?.hasCrit ? "Critical Hit" : "Fumble"} tables only (${source?.hasCrit ? "Fumbles" : "Critical Hits"} will not roll).`;
  const sectionNote = isCkg
    ? "On an attack a natural 20 is a critical hit and a natural 1 is a fumble (Castle Keeper's Guide, Chapter 17). The host rolls the table and applies the result on the combat tracker."
    : isTwoSix
      ? `Loaded from ${source?.book || "active Crits & Fumbles module"} (${source?.tableCount ?? 0} tables). On an Exceptional Success (Effect +6 or higher) or Exceptional Failure (Effect −6 or lower) on 2d6, the host rolls the loaded module's table for the attack type and applies or queues the result for Referee review.${partialNote}`
      : `Loaded from ${source?.book || "active Crits & Fumbles module"} (${source?.tableCount ?? 0} tables). On a natural 20 or 1, the host rolls the loaded module's table for the attack type and applies or queues the result for DM review.${partialNote}`;

  return (
    <div className="krits-window settings-window">
      <SettingsSection title={`Crits & Fumbles · ${rulesetLabel}`} note={sectionNote}>
        {source?.book ? (
          <div
            className="krits-source-pill"
            title={source.tables.length ? `Tables: ${source.tables.join(", ")}` : undefined}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              padding: "8px 12px",
              marginBottom: 8,
              borderRadius: 6,
              border: "1px solid var(--panel-edge)",
              background: "var(--raise)",
              fontSize: "0.86rem",
            }}
          >
            <span>
              <strong>Active module:</strong> {source.book} ({source.tableCount} {source.tableCount === 1 ? "table" : "tables"})
            </span>
            <button
              type="button"
              className="ghost"
              style={{ fontSize: "0.8rem", padding: "3px 8px" }}
              onClick={() => windows.open("books", "Modules", "activation")}
            >
              Manage Modules
            </button>
          </div>
        ) : null}

        <Toggle
          label="Enable Crits & Fumbles"
          hint="Turn critical hit and fumble table rolls on or off without losing your configured frequencies and guardrails."
          checked={isEnabled}
          setting="krits-enabled"
          onChange={(on) =>
            session.ct("krits", {
              settings: { enabled: on ? "on" : "off" },
            })
          }
        />

        {isEnabled ? (
          <>
            <SettingRow label="Preset" className="krits-row">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                {(Object.entries(PRESETS) as [keyof typeof PRESETS, (typeof PRESETS)[keyof typeof PRESETS]][]).map(([key, preset]) => (
                  <button
                    key={key}
                    type="button"
                    className={currentPreset === key ? "accent" : "ghost"}
                    data-krit-preset={key}
                    title={preset.note}
                    style={{ fontSize: "0.8rem", padding: "4px 10px" }}
                    onClick={() => session.ct("krits", { settings: { preset: key } })}
                  >
                    {preset.label}
                  </button>
                ))}
                {currentPreset === "custom" ? <span className="hint" style={{ fontSize: "0.78rem" }}>Custom</span> : null}
              </div>
            </SettingRow>

            {optionEntries.map(([key, spec]) => {
              const currentVal = settings[key] ?? spec.default;
              const missingTable = (key === "crit" && !hasCritTable) || (key === "fumble" && !hasFumbleTable);
              const ckgSide = (key === "crit" && source?.ckgFallback === "crit") || (key === "fumble" && source?.ckgFallback === "fumble");
              const hint = missingTable
                ? `No ${key === "crit" ? "Critical Hit" : "Fumble"} table in active module`
                : key === "crit" || key === "fumble"
                  ? `${oddsHint(currentVal, hasConfirmGate)}${ckgSide ? " · uses built-in CKG" : ""}`
                  : "";
              return (
                <SettingRow key={key} label={spec.label} hint={hint || undefined} className="krits-row">
                  <select
                    value={currentVal}
                    disabled={missingTable}
                    data-krit-option={key}
                    aria-label={spec.label}
                    title={spec.labels[spec.values.indexOf(currentVal)]}
                    onChange={(event) => session.ct("krits", { settings: { [key]: event.target.value } })}
                  >
                    {spec.values.map((value, index) => (
                      <option key={value} value={value}>
                        {spec.labels[index]}
                      </option>
                    ))}
                  </select>
                </SettingRow>
              );
            })}
          </>
        ) : null}
      </SettingsSection>

      {isEnabled ? (
        <SettingsSection
          title="Table Guardrails"
          note="Control multi-attack fumble pacing, friendly fire, gear breakage, and lingering injuries."
        >
          {guardrailKeys.map((key) => {
            const spec = EXTRA_OPTIONS[key];
            const currentVal = extra[key] ?? spec.default;
            return (
              <SettingRow key={key} label={spec.label} className="krits-row">
                <select
                  value={currentVal}
                  data-krit-option={key}
                  aria-label={spec.label}
                  title={spec.labels[spec.values.indexOf(currentVal)]}
                  onChange={(event) => session.ct("krits", { settings: { [key]: event.target.value } })}
                >
                  {spec.values.map((value, index) => (
                    <option key={value} value={value}>
                      {spec.labels[index]}
                    </option>
                  ))}
                </select>
              </SettingRow>
            );
          })}
        </SettingsSection>
      ) : null}

      {isEnabled && !isCkg && systemKeys.length > 0 ? (
        <SettingsSection
          title="Optional Module Systems"
          note="Enable or disable optional non-weapon tables included in this Crits & Fumbles book."
        >
          {systemKeys.map((key) => {
            const spec = EXTRA_OPTIONS[key];
            return (
              <Toggle
                key={key}
                label={spec.label}
                checked={(extra[key] ?? spec.default) !== "off"}
                setting={`krits-${key}`}
                onChange={(on) => session.ct("krits", { settings: { [key]: on ? "on" : "off" } })}
              />
            );
          })}
        </SettingsSection>
      ) : null}
    </div>
  );
}
