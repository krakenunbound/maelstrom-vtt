import { useEffect } from "react";
import type { Session } from "../session/useSession";
import { OPTIONS } from "../../shared/siege/krits.mjs";
import { SettingRow, SettingsSection, Toggle } from "../ui/SettingsParts";
import { useWindows } from "../ui/Windows";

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
  const isEnabled = settings.crit !== "off" || settings.fumble !== "off";
  const optionEntries = (Object.entries(OPTIONS) as [keyof typeof OPTIONS, (typeof OPTIONS)[keyof typeof OPTIONS]][]).filter(
    ([key]) => isCkg || key !== "mode",
  );

  const sectionNote = isCkg
    ? "On an attack a natural 20 is a critical hit and a natural 1 is a fumble (Castle Keeper's Guide, Chapter 17). The host rolls the table and applies the result on the combat tracker."
    : `Loaded from ${source?.book || "active Crits & Fumbles module"} (${source?.tableCount ?? 0} tables). On a natural 20 or 1, the host rolls the loaded module's table for the attack type and applies the result on the combat tracker.`;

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
          hint="Turn critical hit and fumble table rolls on or off for this campaign."
          checked={isEnabled}
          setting="krits-enabled"
          onChange={(on) =>
            session.ct("krits", {
              settings: on ? { crit: "always", fumble: "always" } : { crit: "off", fumble: "off" },
            })
          }
        />

        {isEnabled
          ? optionEntries.map(([key, spec]) => (
              <SettingRow key={key} label={spec.label} className="krits-row">
                <select
                  value={settings[key] ?? spec.default}
                  data-krit-option={key}
                  aria-label={spec.label}
                  title={spec.labels[spec.values.indexOf(settings[key] ?? spec.default)]}
                  onChange={(event) => session.ct("krits", { settings: { [key]: event.target.value } })}
                >
                  {spec.values.map((value, index) => (
                    <option key={value} value={value}>
                      {spec.labels[index]}
                    </option>
                  ))}
                </select>
              </SettingRow>
            ))
          : null}
      </SettingsSection>
    </div>
  );
}
