import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { KrakenCampaign } from "../kraken";
import { hidePopoverSafe, showPopoverSafe } from "../ui/popoverSafe";
import "./campaign-menu.css";

// The start screen's menu for a campaign (the "more" button on its card, or a
// right-click): Rename, Duplicate, Export .zip, Backups (restore one), Open
// folder, Delete (to the recycle bin, after a confirm). The same actions as
// kraken_campaigns, through the same backend calls.
type Backup = { id: string; at: number; reason: string; files: string[]; bytes: number; label?: string; integrity?: "ok" | "corrupted"; verified?: boolean; issues?: string[] };
type HealthCheck = { id: string; category: string; severity: "ok" | "warning" | "critical"; title: string; detail: string; fix?: string };
type HealthReport = { status: "healthy" | "warnings" | "critical"; checkedAt: number; summary: string; checks: HealthCheck[]; repairable: string[] };
type Dialog = "rename" | "delete" | "backups" | "health" | null;
const REASONS: Record<string, string> = { play: "As it was played", hourly: "Scheduled", manual: "Backed up by hand", "before-restore": "Before a restore", "before-repair": "Before a repair", "before-recovery": "Before recovery", "pre-upgrade": "Before upgrade" };

export function CampaignMenu({ campaign, onChanged, onEdit, onError, open, onOpenChange, anchor }: { campaign: KrakenCampaign; onChanged: (select?: string) => void; onEdit?: () => void; onError: (message: string) => void; open: boolean; onOpenChange: (open: boolean) => void; anchor: { x: number; y: number } | null }) {
  const menu = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [which, setWhich] = useState<Dialog>(null);
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<Backup | null>(null);
  const [health, setHealth] = useState<HealthReport | null>(null);
  const [selectedFixes, setSelectedFixes] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const manage = window.kraken?.manageCampaign;

  useEffect(() => {
    const element = menu.current;
    if (!element) return;
    if (open && anchor) {
      element.style.left = `${Math.max(4, Math.min(anchor.x, window.innerWidth - 230))}px`;
      element.style.top = `${Math.max(4, Math.min(anchor.y, window.innerHeight - 280))}px`;
      showPopoverSafe(element);
      element.querySelector<HTMLButtonElement>("button")?.focus({ focusVisible: false } as FocusOptions);
    } else if (!open) hidePopoverSafe(element);
  }, [open, anchor]);
  useEffect(() => {
    if (which && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [which]);

  const run = async (action: "duplicate" | "export" | "folder" | "backup", after?: (value: unknown) => void) => {
    onOpenChange(false);
    try {
      const value = await manage?.({ action, id: campaign.id });
      after?.(value);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message.split(": Error: ").pop() ?? caught.message : "Could not do that.");
    }
  };
  const show = (next: Dialog) => {
    onOpenChange(false);
    setNote("");
    setConfirmRestore(null);
    setWhich(next);
    if (next === "backups") {
      setBackups(null);
      void manage?.({ action: "backups", id: campaign.id }).then((value) => setBackups((value as { backups: Backup[] }).backups)).catch((caught: Error) => setNote(caught.message));
    } else if (next === "health") {
      setHealth(null);
      setSelectedFixes([]);
      void manage?.({ action: "health", id: campaign.id }).then((value) => {
        const report = value as HealthReport;
        setHealth(report);
        setSelectedFixes(report.repairable ?? []);
      }).catch((caught: Error) => setNote(caught.message));
    }
  };
  const close = () => {
    dialog.current?.close();
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const list = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? list.length - 1 : (at + (event.key === "ArrowUp" ? -1 : 1) + list.length) % list.length;
    event.preventDefault();
    list[next]?.focus();
  };
  const rename = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    try {
      await manage?.({ action: "rename", id: campaign.id, name });
      close();
      onChanged();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message.split(": Error: ").pop() ?? "" : "Could not rename it.");
    }
  };
  const remove = async () => {
    try {
      await manage?.({ action: "delete", id: campaign.id });
      close();
      onChanged();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message.split(": Error: ").pop() ?? "" : "Could not delete it.");
    }
  };
  const restore = async (backup: Backup) => {
    try {
      await manage?.({ action: "restore", id: campaign.id, backup: backup.id });
      setConfirmRestore(null);
      setNote(`Restored the copy from ${new Date(backup.at).toLocaleString()}. What was there before is kept as a backup too.`);
      const value = (await manage?.({ action: "backups", id: campaign.id })) as { backups: Backup[] };
      setBackups(value.backups);
      onChanged(campaign.id);
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message.split(": Error: ").pop() ?? "" : "Could not restore it.");
    }
  };
  // Enter in an input method's composition (Chinese, Japanese, Korean) finishes the word, not the form.
  const composing = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
  };

  return (
    <>
      <div ref={menu} className="campaign-menu" popover="auto" onToggle={(event) => (event.nativeEvent as ToggleEvent).newState === "closed" && onOpenChange(false)}>
        <div role="menu" aria-label={`${campaign.name}`} onKeyDown={keys}>
          {onEdit ? (
            <button
              type="button"
              role="menuitem"
              data-menu="edit"
              onClick={() => {
                onOpenChange(false);
                onEdit();
              }}
            >
              Edit table…
            </button>
          ) : null}
          <button type="button" role="menuitem" data-menu="rename" onClick={() => show("rename")}>
            Rename…
          </button>
          <button type="button" role="menuitem" data-menu="duplicate" onClick={() => void run("duplicate", (value) => onChanged((value as KrakenCampaign).id))}>
            Duplicate
          </button>
          <button type="button" role="menuitem" data-menu="export" onClick={() => void run("export")}>
            Export .zip…
          </button>
          <button type="button" role="menuitem" data-menu="backups" onClick={() => show("backups")}>
            Backups and restore…
          </button>
          <button type="button" role="menuitem" data-menu="health" onClick={() => show("health")}>
            Health check…
          </button>
          <button type="button" role="menuitem" data-menu="folder" onClick={() => void run("folder")}>
            Open folder
          </button>
          <hr />
          <button type="button" role="menuitem" className="danger" data-menu="delete" onClick={() => show("delete")}>
            Delete…
          </button>
        </div>
      </div>
      {which ? (
        <dialog
          ref={dialog}
          className="campaign-dialog glass"
          aria-labelledby={`campaign-dialog-${campaign.id}`}
          data-dialog={which}
          onClose={() => {
            setWhich(null);
            setNote("");
          }}
        >
          {which === "rename" ? (
            <form onSubmit={(event) => void rename(event)}>
              <h2 id={`campaign-dialog-${campaign.id}`}>Rename the campaign</h2>
              <label className="field">
                <span>Name</span>
                <input name="name" defaultValue={campaign.name} maxLength={80} required autoFocus onKeyDown={composing} />
              </label>
              {note ? <p className="error" role="alert">{note}</p> : null}
              <div className="dialog-buttons">
                <button type="button" className="ghost" onClick={close}>
                  Cancel
                </button>
                <button type="submit" data-action="rename-save">
                  Rename
                </button>
              </div>
            </form>
          ) : which === "delete" ? (
            <div>
              <h2 id={`campaign-dialog-${campaign.id}`}>Delete {campaign.name}?</h2>
              <p>Its table, records, adventure, backups and Map Studio pictures go to the recycle bin, where you can get them back.</p>
              {note ? <p className="error" role="alert">{note}</p> : null}
              <div className="dialog-buttons">
                <button type="button" className="ghost" autoFocus onClick={close}>
                  Keep it
                </button>
                <button type="button" className="danger" data-action="delete-confirm" onClick={() => void remove()}>
                  Delete
                </button>
              </div>
            </div>
          ) : which === "health" ? (
            <div>
              <h2 id={`campaign-dialog-${campaign.id}`}>Health Check — {campaign.name}</h2>
              {health ? <p className="hint" data-health-status={health.status}>{health.summary}</p> : <p className="hint">Scanning campaign saves, backups, references, and assets…</p>}
              {note ? <p className="hint" role="status">{note}</p> : null}
              {health ? (
                <ul className="campaign-health-list">
                  {health.checks.map((item) => (
                    <li key={item.id} className={`health-item health-${item.severity}`} data-health-check={item.id}>
                      {item.fix ? (
                        <label style={{ display: "flex", gap: "8px", alignItems: "flex-start", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={selectedFixes.includes(item.fix)}
                            onChange={(event) => {
                              const fix = item.fix!;
                              setSelectedFixes((prev) => (event.target.checked ? [...new Set([...prev, fix])] : prev.filter((x) => x !== fix)));
                            }}
                          />
                          <span>
                            <b>{item.title}</b>
                            <small>{item.detail}</small>
                          </span>
                        </label>
                      ) : (
                        <>
                          <b>{item.title}</b>
                          <small>{item.detail}</small>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="dialog-buttons">
                {health && health.repairable.length > 0 ? (
                  <button
                    type="button"
                    data-action="health-repair"
                    disabled={selectedFixes.length === 0}
                    onClick={() =>
                      void manage?.({ action: "repair", id: campaign.id, fixes: selectedFixes })
                        .then((value) => {
                          const res = value as { repaired: string[]; health: HealthReport };
                          setHealth(res.health);
                          setSelectedFixes(res.health.repairable ?? []);
                          setNote(res.repaired?.length ? res.repaired.join(" ") : "No changes needed.");
                          onChanged(campaign.id);
                        })
                        .catch((caught: Error) => setNote(caught.message))
                    }
                  >
                    Apply {selectedFixes.length} selected fix{selectedFixes.length === 1 ? "" : "es"}
                  </button>
                ) : null}
                <button type="button" autoFocus onClick={close}>
                  Done
                </button>
              </div>
            </div>
          ) : (
            <div>
              <h2 id={`campaign-dialog-${campaign.id}`}>Backups of {campaign.name}</h2>
              <p className="hint">A copy is kept when you press Play and on schedule after changes. Settings &gt; Campaign controls the interval and number kept. Restoring first backs up the current campaign.</p>
              {note ? <p className="hint" role="status">{note}</p> : null}
              {backups === null ? (
                <p className="hint">Looking…</p>
              ) : backups.length === 0 ? (
                <p className="hint">No backups yet: the first is made when you press Play.</p>
              ) : (
                <ul className="backup-list">
                  {backups.map((backup) => {
                    const bad = backup.integrity === "corrupted";
                    return (
                      <li key={backup.id} data-backup={backup.id} data-integrity={backup.integrity ?? "ok"}>
                        <span>
                          <b>{backup.label || new Date(backup.at).toLocaleString()}</b>{" "}
                          <span className={`backup-badge ${bad ? "bad" : "ok"}`}>{bad ? "Corrupted" : backup.verified ? "Verified" : "Legacy (unverified)"}</span>
                          <small className="hint">
                            {" "}
                            {backup.label ? `${new Date(backup.at).toLocaleString()} · ` : ""}
                            {REASONS[backup.reason] ?? backup.reason} · {backup.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(backup.bytes / 1024))} KB` : `${(backup.bytes / 1024 / 1024).toFixed(1)} MB`}
                          </small>
                        </span>
                        {confirmRestore?.id === backup.id ? (
                          <span style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}>
                            <button type="button" className="danger" data-action="restore-confirm" onClick={() => void restore(backup)}>
                              Confirm restore
                            </button>
                            <button type="button" className="ghost" onClick={() => setConfirmRestore(null)}>
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button type="button" className="ghost" data-action="restore" disabled={bad} onClick={() => setConfirmRestore(backup)}>
                            Restore
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="dialog-buttons">
                <button
                  type="button"
                  className="ghost"
                  data-action="backup-now"
                  onClick={() =>
                    void manage?.({ action: "backup", id: campaign.id })
                      .then(() => manage?.({ action: "backups", id: campaign.id }))
                      .then((value) => setBackups((value as { backups: Backup[] }).backups))
                      .catch((caught: Error) => setNote(caught.message))
                  }
                >
                  Back up now
                </button>
                <button type="button" autoFocus onClick={close}>
                  Done
                </button>
              </div>
            </div>
          )}
        </dialog>
      ) : null}
    </>
  );
}
