import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { hideSmartTooltip } from "../ui/smartTooltip";
import "./migrate-modal.css";

type ScanEnv = {
  fantasyGrounds: {
    dataFolder: string;
    exists: boolean;
    modulesCount: number;
    modules: Array<{ path: string; title: string; kind: string; ruleset?: string }>;
    campaignsCount: number;
    campaigns: Array<{ id: string; name: string; folder: string; ruleset: string; hasDb: boolean }>;
  };
  foundryVtt: {
    dataFolder: string;
    exists: boolean;
    modulesCount: number;
    modules: Array<{ path: string; id?: string; title: string; system?: string; ruleset?: string }>;
    worldsCount: number;
    worlds: Array<{ id: string; title: string; folder: string; system: string; ruleset: string; coreVersion?: string }>;
  };
};

type MigrateTab = "campaigns" | "modules" | "drop";

export function MigrateModal({
  open,
  onClose,
  onCampaignImported,
}: {
  open: boolean;
  onClose: () => void;
  onCampaignImported: (campaignId: string) => void;
}) {
  const api = window.kraken?.migrate;
  const [tab, setTab] = useState<MigrateTab>("campaigns");
  const [env, setEnv] = useState<ScanEnv | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [status, setStatus] = useState<{ tone: "ok" | "warn" | "err"; text: string } | null>(null);
  const [inspected, setInspected] = useState<any>(null);
  const [dragOver, setDragOver] = useState(false);

  const loadScan = async () => {
    if (!api) return;
    setLoading(true);
    try {
      const res = await api.scan({});
      setEnv(res);
    } catch (error) {
      setStatus({ tone: "err", text: error instanceof Error ? error.message : "Could not scan VTT folders." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    hideSmartTooltip();
    setStatus(null);
    setInspected(null);
    void loadScan();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !api) return null;

  const totalCampaigns = (env?.fantasyGrounds.campaignsCount ?? 0) + (env?.foundryVtt.worldsCount ?? 0);
  const totalModules = (env?.fantasyGrounds.modulesCount ?? 0) + (env?.foundryVtt.modulesCount ?? 0);

  const importCampaignPath = async (sourcePath: string, label: string) => {
    setBusyKey(sourcePath);
    setStatus(null);
    try {
      const res = await api.importCampaign({ path: sourcePath });
      const healed = res?.diagnostics?.xmlHealed?.length ?? 0;
      const mapCount = res.copiedAssets?.images ?? res.copiedMaps ?? 0;
      const pieces = [
        `${res.characters ?? 0} PC${res.characters === 1 ? "" : "s"}`,
        `${res.totalRecords ?? 0} records`,
        mapCount ? `${mapCount} map${mapCount === 1 ? "" : "s"}` : "",
        healed > 0 ? `${healed} XML repair${healed === 1 ? "" : "s"} auto-healed` : "",
      ].filter(Boolean);
      setStatus({
        tone: res.unmatchedModules?.length || res.missingAssets?.length ? "warn" : "ok",
        text: `Imported "${res.campaign?.name || label}" (${res.campaign?.ruleset}): ${pieces.join(" · ")}.${res.unmatchedModules?.length ? ` Unmatched FG books: ${res.unmatchedModules.slice(0, 3).join(", ")}.` : ""}`,
      });
      if (res.campaign?.id) onCampaignImported(res.campaign.id);
    } catch (error) {
      setStatus({ tone: "err", text: error instanceof Error ? error.message : `Could not import "${label}".` });
    } finally {
      setBusyKey("");
    }
  };

  const importPackPath = async (sourcePath: string, label: string) => {
    setBusyKey(sourcePath);
    setStatus(null);
    try {
      const res = await api.importPack({ path: sourcePath });
      setStatus({
        tone: "ok",
        text: res.installed
          ? `Installed pack "${res.title || label}" (${res.ruleset || "Any"}) into your Packs folder.`
          : `Queued "${label}" (${res.kind}) for conversion into Documents/Maelstrom VTT/Packs.`,
      });
    } catch (error) {
      setStatus({ tone: "err", text: error instanceof Error ? error.message : `Could not import "${label}".` });
    } finally {
      setBusyKey("");
    }
  };

  const inspectPickedPath = async (picked: string) => {
    setBusyKey("scan");
    setStatus(null);
    try {
      const info = await api.scan({ path: picked });
      setInspected(info);
      setTab("drop");
    } catch (error) {
      setStatus({ tone: "err", text: error instanceof Error ? error.message : "Could not inspect that path." });
    } finally {
      setBusyKey("");
    }
  };

  const browse = async (mode: "file" | "folder") => {
    const picked = await api.pick(mode);
    if (picked) await inspectPickedPath(picked);
  };

  const changeVttFolder = async (which: "fg" | "foundry") => {
    const picked = await window.kraken?.studioPickFolder?.(which);
    if (!picked) return;
    await window.kraken?.studioSettings?.(which === "fg" ? { fgDataFolder: picked } : { foundryDataFolder: picked });
    await loadScan();
  };

  return createPortal(
    <div className="migrate-backdrop" data-migrate-modal role="dialog" aria-modal="true" aria-label="Migrate to Maelstrom VTT" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="migrate-dialog">
        <div className="migrate-head">
          <div>
            <h2>Migrate to Maelstrom VTT</h2>
            <p>Bring over live campaigns, worlds, books, and modules from Fantasy Grounds or Foundry VTT — read-only on your originals.</p>
          </div>
          <button type="button" className="migrate-close" aria-label="Close migration hub" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="migrate-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "campaigns"} className={tab === "campaigns" ? "migrate-tab active" : "migrate-tab"} data-migrate-tab="campaigns" onClick={() => setTab("campaigns")}>
            Campaigns &amp; Worlds <span className="migrate-count">{totalCampaigns}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === "modules"} className={tab === "modules" ? "migrate-tab active" : "migrate-tab"} data-migrate-tab="modules" onClick={() => setTab("modules")}>
            Books &amp; Modules <span className="migrate-count">{totalModules}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === "drop"} className={tab === "drop" ? "migrate-tab active" : "migrate-tab"} data-migrate-tab="drop" onClick={() => setTab("drop")}>
            Browse / Drop Any File
          </button>
        </div>

        <div className="migrate-body">
          <div
            className={dragOver ? "migrate-dropzone over" : "migrate-dropzone"}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
              if (file?.path) void inspectPickedPath(file.path);
            }}
          >
            <div className="migrate-dropzone-text">
              <b>Drop or browse any VTT file or folder</b>
              <span>Supports FG .mod, unpacked FG modules, FG campaigns, Foundry worlds/modules (.zip or folder), and .kpack</span>
            </div>
            <div className="migrate-actions">
              <button type="button" className="migrate-btn" data-migrate-browse="file" onClick={() => void browse("file")}>
                Browse File…
              </button>
              <button type="button" className="migrate-btn" data-migrate-browse="folder" onClick={() => void browse("folder")}>
                Browse Folder…
              </button>
            </div>
          </div>

          {status ? (
            <div className={`migrate-banner ${status.tone}`} role="status" data-migrate-status>
              {status.text}
            </div>
          ) : null}

          {tab === "campaigns" ? (
            <>
              <div>
                <div className="migrate-section-head">
                  <h3>Fantasy Grounds Campaigns</h3>
                  <button type="button" className="migrate-btn" onClick={() => void changeVttFolder("fg")}>
                    Change FG Folder…
                  </button>
                </div>
                <div className="migrate-path-hint">{env?.fantasyGrounds.dataFolder || "Scanning…"}</div>
                <div className="migrate-list" style={{ marginTop: 8 }}>
                  {loading && !env ? (
                    <div className="migrate-empty">Scanning Fantasy Grounds campaigns…</div>
                  ) : env?.fantasyGrounds.campaigns.length ? (
                    env.fantasyGrounds.campaigns.map((c) => (
                      <div key={c.folder} className="migrate-row" data-migrate-fg-campaign={c.name}>
                        <div className="migrate-row-info">
                          <b>{c.name}</b>
                          <small>{c.ruleset} · FG campaign{c.hasDb ? " (db.xml ready)" : ""}</small>
                        </div>
                        <button type="button" className="migrate-btn primary" disabled={Boolean(busyKey)} onClick={() => void importCampaignPath(c.folder, c.name)}>
                          {busyKey === c.folder ? "Importing…" : "Import Campaign"}
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="migrate-empty">No Fantasy Grounds campaigns found here. Use “Change FG Folder…” or “Browse Folder…” to select one anywhere on disk.</div>
                  )}
                </div>
              </div>

              <div>
                <div className="migrate-section-head">
                  <h3>Foundry VTT Worlds</h3>
                  <button type="button" className="migrate-btn" onClick={() => void changeVttFolder("foundry")}>
                    Change Foundry Folder…
                  </button>
                </div>
                <div className="migrate-path-hint">{env?.foundryVtt.dataFolder || "Scanning…"}</div>
                <div className="migrate-list" style={{ marginTop: 8 }}>
                  {env?.foundryVtt.worlds.length ? (
                    env.foundryVtt.worlds.map((w) => (
                      <div key={w.folder} className="migrate-row" data-migrate-foundry-world={w.id}>
                        <div className="migrate-row-info">
                          <b>{w.title}</b>
                          <small>{w.ruleset}{w.system ? ` (${w.system})` : ""}{w.coreVersion ? ` · Foundry v${w.coreVersion}` : ""}</small>
                        </div>
                        <button type="button" className="migrate-btn primary" disabled={Boolean(busyKey)} onClick={() => void importCampaignPath(w.folder, w.title)}>
                          {busyKey === w.folder ? "Importing…" : "Import World"}
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="migrate-empty">No Foundry VTT worlds found here. Use “Change Foundry Folder…” or “Browse Folder…” to pick a world folder.</div>
                  )}
                </div>
              </div>
            </>
          ) : null}

          {tab === "modules" ? (
            <>
              <div>
                <div className="migrate-section-head">
                  <h3>Fantasy Grounds Modules (.mod &amp; unpacked)</h3>
                  <button type="button" className="migrate-btn" onClick={() => void changeVttFolder("fg")}>
                    Change FG Folder…
                  </button>
                </div>
                <div className="migrate-list">
                  {env?.fantasyGrounds.modules.length ? (
                    env.fantasyGrounds.modules.map((m) => (
                      <div key={m.path} className="migrate-row">
                        <div className="migrate-row-info">
                          <b>{m.title}</b>
                          <small>{m.ruleset || "Any"} · {m.kind === "fg-module-folder" ? "Unpacked FG folder" : ".mod archive"}</small>
                        </div>
                        <button type="button" className="migrate-btn" disabled={Boolean(busyKey)} onClick={() => void importPackPath(m.path, m.title)}>
                          {busyKey === m.path ? "Queueing…" : "Make .kpack"}
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="migrate-empty">No FG modules detected in {env?.fantasyGrounds.dataFolder || "FG folder"}.</div>
                  )}
                </div>
              </div>

              <div>
                <div className="migrate-section-head">
                  <h3>Foundry VTT Modules</h3>
                  <button type="button" className="migrate-btn" onClick={() => void changeVttFolder("foundry")}>
                    Change Foundry Folder…
                  </button>
                </div>
                <div className="migrate-list">
                  {env?.foundryVtt.modules.length ? (
                    env.foundryVtt.modules.map((m) => (
                      <div key={m.path} className="migrate-row">
                        <div className="migrate-row-info">
                          <b>{m.title}</b>
                          <small>{m.ruleset || "Any"}{m.system ? ` (${m.system})` : ""}</small>
                        </div>
                        <button type="button" className="migrate-btn" disabled={Boolean(busyKey)} onClick={() => void importPackPath(m.path, m.title)}>
                          {busyKey === m.path ? "Queueing…" : "Make .kpack"}
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="migrate-empty">No Foundry modules detected in {env?.foundryVtt.dataFolder || "Foundry folder"}.</div>
                  )}
                </div>
              </div>
            </>
          ) : null}

          {tab === "drop" ? (
            inspected ? (
              <div className="migrate-row" data-migrate-inspected={inspected.kind}>
                <div className="migrate-row-info">
                  <b>{inspected.title || inspected.name || inspected.path}</b>
                  <small>
                    Detected: <b>{inspected.kind}</b>
                    {inspected.ruleset ? ` · ${inspected.ruleset}` : ""}
                    {inspected.details?.characters !== undefined ? ` · ${inspected.details.characters} PCs` : ""}
                    {inspected.details?.totalRecords !== undefined ? ` · ${inspected.details.totalRecords} records` : ""}
                  </small>
                </div>
                {inspected.kind === "fg-campaign" || inspected.kind === "foundry-world" ? (
                  <button type="button" className="migrate-btn primary" disabled={Boolean(busyKey)} onClick={() => void importCampaignPath(inspected.path, inspected.title || inspected.name)}>
                    Import Campaign
                  </button>
                ) : inspected.kind === "fg-module" || inspected.kind === "fg-module-folder" || inspected.kind === "foundry-module" || inspected.kind === "kpack" ? (
                  <button type="button" className="migrate-btn primary" disabled={Boolean(busyKey)} onClick={() => void importPackPath(inspected.path, inspected.title || inspected.name)}>
                    {inspected.kind === "kpack" ? "Install .kpack" : "Convert to .kpack"}
                  </button>
                ) : (
                  <button type="button" className="migrate-btn" onClick={() => void browse("folder")}>
                    Pick Another…
                  </button>
                )}
              </div>
            ) : (
              <div className="migrate-empty">Use “Browse File…”, “Browse Folder…”, or drag-and-drop above to inspect and import any FG/Foundry campaign, module, or .kpack.</div>
            )
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
