import { useEffect, useState } from "react";
import { saveChoices, saveDefaults } from "../../../shared/save-policy.mjs";
import { SettingRow, SettingsSection } from "../SettingsParts";

type Policy = typeof saveDefaults;
type Status = { playing: boolean; saving: Policy; error: string; recoveryNotice?: string; gen?: number; savedAt: number | null; unsaved: boolean };
const rows: [keyof Policy, string, string][] = [
  ["combat", "Combat", "Tracker changes, combat damage and spell use."],
  ["editor", "Map editor", "Walls, lights, labels and map artwork."],
  ["table", "Table activity", "Movement, doors, chat and roll history."],
  ["consolidate", "Consolidate journal", "Merge saved changes into the campaign files."],
  ["backup", "Automatic backup", "Create a separate restore point after changes."],
  ["retention", "Automatic backups to keep", "Manual backups stay until you delete the campaign."],
];

export function SavingSettings({ id }: { id: string }) {
  const manage = window.kraken?.manageCampaign;
  const [policy, setPolicy] = useState<Policy>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!id || !manage) return;
    let live = true;
    void manage({ action: "status", id }).then(value => {
      const status = value as Status;
      if (live && status.playing) setPolicy(status.saving);
    }).catch(() => { if (live) setMessage("Could not read this campaign's settings."); });
    return () => { live = false; };
  }, [id, manage]);

  async function update(saving: Partial<Policy>) {
    if (!manage || busy) return;
    setBusy(true);
    try {
      const status = await manage({ action: "saving", id, saving }) as Status;
      setPolicy(status.saving);
      setMessage("Saving preferences updated for this campaign.");
    } catch {
      setMessage("Could not confirm this change. Check Save & Backups before leaving.");
    } finally {
      setBusy(false);
    }
  }

  if (!manage || !id) return <p className="hint">Host a campaign in the desktop app to change its saving schedule.</p>;
  return (
    <SettingsSection title="Saving & Recovery" setting="saving" note="Permanent character edits save immediately. Story, note, and book edits save after 2.5 seconds of typing inactivity (or every 12 seconds while continuously typing). Leaving normally saves all pending changes.">
      {policy && rows.map(([key, label, hint]) => (
        <SettingRow label={label} hint={hint} key={key}>
          <select aria-label={label} data-setting={"save-" + key} value={policy[key]} disabled={busy}
            onChange={event => void update({ [key]: Number(event.currentTarget.value) })}>
            {saveChoices[key].map(value => <option key={value} value={value}>{key === "retention" ? value : value + " min"}</option>)}
          </select>
        </SettingRow>
      ))}
      <p className="set-note">Longer intervals reduce writes. A crash can undo changes still waiting to save. Use Save now or /save before an important scene.</p>
      <button type="button" className="ghost" disabled={busy || !policy} data-action="reset-saving" onClick={() => void update(saveDefaults)}>Restore default intervals</button>
      <p className="set-note" role="status">{message}</p>
    </SettingsSection>
  );
}

// The host emits only changes in save health. No polling the disk or table.
export function SaveWarning({ id }: { id: string }) {
  const [error, setError] = useState("");
  const [recoveryNotice, setRecoveryNotice] = useState("");
  useEffect(() => {
    const api = window.kraken;
    let current = true;
    setError("");
    setRecoveryNotice("");
    const off = api?.onSaveHealth?.(message => {
      if (message.id === id) {
        current = false;
        setError(message.error);
      }
    });
    void api?.manageCampaign?.({ action: "status", id }).then(value => {
      if (!current) return;
      const st = value as Status;
      setError(st.error ?? "");
      setRecoveryNotice(st.recoveryNotice ?? "");
    }).catch(() => {});
    return () => { current = false; off?.(); };
  }, [id]);
  const dismissRecovery = () => {
    setRecoveryNotice("");
    void window.kraken?.manageCampaign?.({ action: "ack-recovery", id }).catch(() => {});
  };
  if (!error && !recoveryNotice) return null;
  return (
    <div role="alert" className="campaign-save-warning">
      {error ? <span>{error}</span> : null}
      {recoveryNotice ? (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, marginLeft: error ? 12 : 0 }}>
          <span>{recoveryNotice}</span>
          <button type="button" className="ghost" style={{ padding: "2px 8px", fontSize: 12 }} onClick={dismissRecovery}>
            Dismiss
          </button>
        </span>
      ) : null}
    </div>
  );
}
