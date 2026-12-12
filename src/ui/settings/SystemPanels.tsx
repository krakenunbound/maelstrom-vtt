import { tellUser } from "../Ask";
import type { StudioSettings } from "../../kraken";
import { dicePacks } from "../../dice/dicePacks";
import { useEffect, useState } from "react";
import type { Session } from "../../session/useSession";
import { SettingsSection } from "../SettingsParts";
import { agentCommands } from "../agentCommands";
import { LicensesSection } from "../Licenses";

// Reusable System-level panels moved into the dedicated System window.
export function SystemDataFoldersPanel() {
  return (
    <>
      <SettingsSection title="Content root & refresh" setting="tools">
        <div className="settings-tools-row">
          {window.kraken?.pickContentRoot ? <ChangeContentFolderButton /> : null}
          {window.kraken?.contentRefresh ? <RefreshAllFoldersButton /> : null}
        </div>
      </SettingsSection>
      <StudioFoldersSetting />
      <DataFoldersSetting />
    </>
  );
}

export function SystemExportImportPanel({ session }: { session: Session }) {
  return (
    <SettingsSection title="Export & import table settings" setting="settings-backup">
      <div className="settings-tools-row">
        <button
          type="button"
          className="settings-button"
          data-setting="settings-export"
          title="Save the table's settings (house rules, combat, tokens, chat, look) as a file, to load into another campaign"
          onClick={() => {
            const { paused: _paused, ...kept } = session.options as Record<string, unknown>;
            const file = new Blob([JSON.stringify({ maelstromSettings: 1, options: kept }, null, 2)], { type: "application/json" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(file);
            link.download = "maelstrom-settings.json";
            link.click();
            URL.revokeObjectURL(link.href);
          }}
        >
          Export settings
        </button>
        <label className="settings-button" data-setting="settings-import" title="Load a settings file saved by Export settings (it replaces these settings)">
          Import settings
          <input
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void file.text().then((words) => {
                try {
                  const loaded = JSON.parse(words) as { maelstromSettings?: number; options?: Record<string, unknown> };
                  if (loaded.maelstromSettings !== 1 || !loaded.options || typeof loaded.options !== "object") throw new Error("not a settings file");
                  const { paused: _paused, ...options } = loaded.options;
                  session.setTableOptions(options as never);
                } catch {
                  void tellUser("That is not a Maelstrom settings file.");
                }
              });
            }}
          />
        </label>
      </div>
    </SettingsSection>
  );
}

export function SystemGettingStartedPanel() {
  return (
    <SettingsSection title="Getting started" setting="getting-started">
      <div className="settings-tools-row">
        <button type="button" className="settings-button" data-setting="getting-started-show" title="The Getting started card again, beside the sidebar: each step to set up a table, ticked as it is done" onClick={() => void agentCommands.run({ kind: "getting-started", action: "open" }).catch(() => undefined)}>
          Show the checklist again
        </button>
        <button type="button" className="settings-button" data-setting="getting-started-tour" title="A short tour of the table: the sidebar, the map, chat and dice, combat, the party and Settings" onClick={() => void agentCommands.run({ kind: "getting-started", action: "tour" }).catch(() => undefined)}>
          Take the tour
        </button>
      </div>
    </SettingsSection>
  );
}

export function SystemLicensesPanel() {
  return <LicensesSection />;
}

// Map Studio's asset packs (the GM's): the folders of Dungeondraft packs and
// of art packs (.mod) it reads. Nothing is assumed: each GM points at their
// own (Fantasy Grounds' modules folder is read anyway). Changed, Map Studio's
// library is read again.
function StudioFoldersSetting() {
  const kraken = window.kraken;
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void kraken?.studioSettings?.().then(setSettings).catch((reason: Error) => setError(reason.message));
  }, []);
  if (!kraken?.studioSettings) return null;
  const save = (patch: { dungeondraftFolders?: string[]; packFolders?: string[] }) =>
    void kraken.studioSettings?.(patch).then(setSettings).catch((reason: Error) => setError(reason.message));
  const lists: [keyof Pick<StudioSettings, "dungeondraftFolders" | "packFolders">, "dd" | "pack", string, string][] = [
    ["dungeondraftFolders", "dd", "Dungeondraft packs", "Folders holding .dungeondraft_pack files"],
    ["packFolders", "pack", "Art packs", "Folders holding art packs (.mod)"],
  ];
  return (
    <SettingsSection title="Map Studio art" setting="studio-folders">
      {error ? <p className="error">{error}</p> : null}
      {lists.map(([key, kind, label, hint]) => (
        <div key={key} className="studio-folder-list" data-studio-folders={key}>
          <span className="set-text">
            <span className="set-label">{label}</span>
            <span className="set-hint">{hint}.</span>
          </span>
          <div className="studio-folder-items">
          {(settings?.[key] ?? []).length === 0 ? <span className="set-hint">None yet.</span> : null}
          {(settings?.[key] ?? []).map((folder) => (
            <span key={folder} className={settings?.found[folder] === false ? "studio-folder missing" : "studio-folder"} data-folder={folder} title={settings?.found[folder] === false ? "This folder is not there" : folder}>
              {folder}
              <button type="button" aria-label={`Stop reading ${folder}`} onClick={() => save({ [key]: (settings?.[key] ?? []).filter((item) => item !== folder) })}>
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            data-action={`studio-add-${kind}`}
            title={hint}
            onClick={() => {
              void kraken.studioPickFolder?.(kind).then((folder) => {
                if (folder) save({ [key]: [...(settings?.[key] ?? []), folder] });
              });
            }}
          >
            Add a folder…
          </button>
          </div>
        </div>
      ))}
    </SettingsSection>
  );
}

// Where Fantasy Grounds and Foundry VTT keep their data on this computer (their modules, made into packs; FG's decals
// and art): found by themselves (FG's own Data folder setting, else its default), or a folder the GM chooses.
function DataFoldersSetting() {
  const kraken = window.kraken;
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void kraken?.studioSettings?.().then(setSettings).catch((reason: Error) => setError(reason.message));
  }, []);
  if (!kraken?.studioSettings) return null;
  const save = (patch: { fgDataFolder?: string; foundryDataFolder?: string }) =>
    void kraken.studioSettings?.(patch).then(setSettings).catch((reason: Error) => setError(reason.message));
  const FROM: Record<string, string> = { env: "set by KRAKEN_FG_DATA", setting: "your choice", fg: "Fantasy Grounds' own setting", foundry: "Foundry's own setting", default: "the usual place" };
  const rows: ["fgDataFolder" | "foundryDataFolder", "fgData" | "foundryData", "fg" | "foundry", string, string][] = [
    ["fgDataFolder", "fgData", "fg", "Fantasy Grounds data", "The folder holding Fantasy Grounds' modules, campaigns and extensions: books are made into packs from its modules"],
    ["foundryDataFolder", "foundryData", "foundry", "Foundry VTT data", "Foundry's Data folder, holding its modules, systems and worlds"],
  ];
  return (
    <SettingsSection title="Other programs' data folders" setting="data-folders">
      {error ? <p className="error">{error}</p> : null}
      {rows.map(([key, inUse, kind, label, hint]) => {
        const now = settings?.[inUse];
        const chosen = settings?.[key] ?? "";
        return (
          <div key={key} className="studio-folder-list" data-data-folder={kind}>
            <span className="set-text">
              <span className="set-label">{label}</span>
              <span className="set-hint">{hint}.</span>
            </span>
            <div className="studio-folder-items">
              {now ? (
                <span className={settings?.found[now.folder] === false ? "studio-folder missing" : "studio-folder"} data-folder={now.folder} data-from={now.from} title={settings?.found[now.folder] === false ? "This folder is not there" : `${now.folder} (${FROM[now.from] ?? now.from})`}>
                  {now.folder} <span className="set-hint">({FROM[now.from] ?? now.from})</span>
                  {chosen ? (
                    <button type="button" aria-label={`Find ${label} by itself`} data-action={`data-folder-auto-${kind}`} onClick={() => save({ [key]: "" })}>
                      ×
                    </button>
                  ) : null}
                </span>
              ) : null}
              <button
                type="button"
                data-action={`data-folder-pick-${kind}`}
                title={hint}
                onClick={() => {
                  void kraken.studioPickFolder?.(kind).then((folder) => {
                    if (folder) save({ [key]: folder });
                  });
                }}
              >
                Choose a folder…
              </button>
            </div>
          </div>
        );
      })}
    </SettingsSection>
  );
}

function ChangeContentFolderButton() {
  const [rootPath, setRootPath] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void window.kraken?.contentFolders?.().then((info) => {
      if (info?.root) setRootPath(info.root);
    }).catch(() => {});
  }, []);
  const pick = async () => {
    setBusy(true);
    try {
      const next = await window.kraken?.pickContentRoot?.();
      if (next?.root) {
        setRootPath(next.root);
        await dicePacks.refresh(true);
        tellUser(`Maelstrom content & assets folder is now:\n${next.root}\n\nRestart any hosted table to pick up moved campaigns or packs.`);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className="settings-button"
      data-setting="kraken-folder-change"
      disabled={busy}
      title={rootPath ? `Current content folder: ${rootPath}. Click to move or choose another folder on any drive.` : "Choose where Maelstrom VTT stores Packs, Dice, Art Packs, Sound Packs, Decals, and Wallpapers"}
      onClick={() => void pick()}
    >
      {busy ? "Updating…" : "Change Maelstrom folder…"}
    </button>
  );
}

function RefreshAllFoldersButton() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const refresh = async () => {
    setBusy(true);
    setDone(false);
    try {
      await window.kraken?.contentRefresh?.();
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className="settings-button"
      data-setting="kraken-folder-refresh"
      disabled={busy}
      title="Re-read every Maelstrom folder (books, dice, towers, decals, wallpapers, GM icons, sounds, tokens, portraits, art packs) without restarting"
      onClick={() => void refresh()}
    >
      {busy ? "Refreshing…" : done ? "Refreshed" : "Refresh all folders"}
    </button>
  );
}
