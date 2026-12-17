import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "../session/useSession";
import { Icon } from "./icons";
import { FoldersWindow } from "./FoldersWindow";
import { CampaignWindow } from "./CampaignWindow";
import { SystemDataFoldersPanel, SystemExportImportPanel, SystemGettingStartedPanel, SystemLicensesPanel } from "./settings/SystemPanels";
import { GM } from "./gmTitle";

type SystemTab = "performance" | "guides" | "folders" | "backups" | "logs";

export const DOC_USER_GUIDE_ID = "Maelstrom VTT User and GM Guide";
export const DOC_CREATOR_MANUAL_ID = "Maelstrom VTT Module and Creator Manual";

type MetricSample = {
  ts: number;
  cpuPercent: number;
  cpuCores: number;
  cpuModel: string;
  appCpuPercent: number;
  memUsedMB: number;
  memTotalMB: number;
  appMemMB: number;
  gpuName: string;
  gpuPercent: number | null;
  vramUsedMB: number | null;
  vramTotalMB: number | null;
  gpuTempC: number | null;
  platform: string;
  versions: { app: string; electron: string; chrome: string; node: string };
  fps: number;
};

const MAX_POINTS = 32;

function fmtGB(mb: number) {
  return `${(mb / 1024).toFixed(1)} GB`;
}

function toneFor(pct: number, invert = false) {
  if (invert) {
    if (pct <= 35) return "hot";
    if (pct <= 60) return "warn";
    return "ok";
  }
  if (pct >= 85) return "hot";
  if (pct >= 65) return "warn";
  return "ok";
}

function Sparkline({ values, max = 100, color }: { values: number[]; max?: number; color: string }) {
  if (values.length < 2) {
    return (
      <svg className="sys-spark" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="26" x2="120" y2="26" stroke={color} strokeOpacity="0.25" strokeWidth="1.5" />
      </svg>
    );
  }
  const step = 120 / (MAX_POINTS - 1);
  const startX = 120 - (values.length - 1) * step;
  const pts = values.map((v, i) => {
    const x = startX + i * step;
    const clamped = Math.max(0, Math.min(max, v));
    const y = 26 - (clamped / (max || 1)) * 22;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `${startX.toFixed(1)},27 ${pts.join(" ")} 120,27`;
  return (
    <svg className="sys-spark" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={area} fill={color} fillOpacity="0.16" />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MeterCard({
  label,
  value,
  sub,
  percent,
  history,
  color,
  max = 100,
  invertTone = false,
}: {
  label: string;
  value: string;
  sub?: string;
  percent: number | null;
  history: number[];
  color: string;
  max?: number;
  invertTone?: boolean;
}) {
  const pct = percent === null ? null : Math.max(0, Math.min(100, Math.round(percent)));
  const tone = pct === null ? "idle" : toneFor(pct, invertTone);
  return (
    <div className={`sys-card tone-${tone}`}>
      <div className="sys-card-head">
        <span className="sys-card-label">{label}</span>
        <strong className="sys-card-val">{value}</strong>
      </div>
      {pct !== null ? (
        <div className="sys-bar" aria-hidden="true">
          <div className="sys-bar-fill" style={{ width: `${pct}%`, background: color }} />
        </div>
      ) : null}
      <Sparkline values={history} max={max} color={color} />
      {sub ? <small className="sys-card-sub">{sub}</small> : null}
    </div>
  );
}

function webglRendererName(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "") : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.width = 0;
    canvas.height = 0;
    return name;
  } catch {
    return "";
  }
}

function PerformancePanel({ session }: { session: Session }) {
  const api = window.kraken;
  const gm = session.role === "dm";
  const [paused, setPaused] = useState(false);
  const [sample, setSample] = useState<MetricSample | null>(null);
  const [saveDiag, setSaveDiag] = useState<{ gen?: number; unsaved?: boolean; journalBytes?: number; savedAt?: number | null; error?: string } | null>(null);
  const [hist, setHist] = useState<{ cpu: number[]; ram: number[]; appRam: number[]; gpu: number[]; vram: number[]; fps: number[] }>({
    cpu: [],
    ram: [],
    appRam: [],
    gpu: [],
    vram: [],
    fps: [],
  });
  const glNameRef = useRef<string>("");
  const fpsRef = useRef(60);

  // Measure live FPS ONLY while this panel is mounted, unpaused, and tab is visible.
  useEffect(() => {
    if (paused) return;
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      frames++;
      if (now - last >= 1000) {
        fpsRef.current = Math.round((frames * 1000) / (now - last));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    const onVis = () => {
      if (!document.hidden && !raf) {
        frames = 0;
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    if (!document.hidden) raf = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      cancelAnimationFrame(raf);
    };
  }, [paused]);

  const poll = useCallback(async () => {
    if (!glNameRef.current) glNameRef.current = webglRendererName();
    if (gm) {
      session.requestDiagnostics();
      const cid = session.hostInfo?.campaignId;
      if (api?.manageCampaign && cid) {
        void api
          .manageCampaign({ action: "status", id: cid })
          .then((st) => setSaveDiag(st as { gen?: number; unsaved?: boolean; journalBytes?: number; savedAt?: number | null; error?: string }))
          .catch(() => undefined);
      }
    }
    if (api?.systemMetrics) {
      try {
        const res = await api.systemMetrics();
        const full: MetricSample = { ...res, gpuName: res.gpuName || glNameRef.current, fps: fpsRef.current };
        setSample(full);
        const ramPct = full.memTotalMB > 0 ? Math.round((full.memUsedMB / full.memTotalMB) * 100) : 0;
        const vramPct = full.vramTotalMB && full.vramUsedMB !== null ? Math.round((full.vramUsedMB / full.vramTotalMB) * 100) : null;
        setHist((prev) => ({
          cpu: [...prev.cpu.slice(-(MAX_POINTS - 1)), full.cpuPercent],
          ram: [...prev.ram.slice(-(MAX_POINTS - 1)), ramPct],
          appRam: [...prev.appRam.slice(-(MAX_POINTS - 1)), full.appMemMB],
          gpu: full.gpuPercent !== null ? [...prev.gpu.slice(-(MAX_POINTS - 1)), full.gpuPercent] : prev.gpu,
          vram: vramPct !== null ? [...prev.vram.slice(-(MAX_POINTS - 1)), vramPct] : prev.vram,
          fps: [...prev.fps.slice(-(MAX_POINTS - 1)), full.fps],
        }));
      } catch {
        /* ignore transient IPC error */
      }
      return;
    }
    // Browser player fallback: FPS + JS heap memory
    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    const usedMB = perfMem ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024)) : 0;
    const totalMB = perfMem ? Math.round(perfMem.jsHeapSizeLimit / (1024 * 1024)) : 0;
    const fallback: MetricSample = {
      ts: Date.now(),
      cpuPercent: 0,
      cpuCores: navigator.hardwareConcurrency || 0,
      cpuModel: "Browser session",
      appCpuPercent: 0,
      memUsedMB: usedMB,
      memTotalMB: totalMB,
      appMemMB: usedMB,
      gpuName: glNameRef.current,
      gpuPercent: null,
      vramUsedMB: null,
      vramTotalMB: null,
      gpuTempC: null,
      platform: navigator.platform || "Browser",
      versions: { app: __KRAKEN_VERSION__, electron: "", chrome: "", node: "" },
      fps: fpsRef.current,
    };
    setSample(fallback);
    setHist((prev) => ({
      ...prev,
      appRam: usedMB ? [...prev.appRam.slice(-(MAX_POINTS - 1)), usedMB] : prev.appRam,
      fps: [...prev.fps.slice(-(MAX_POINTS - 1)), fallback.fps],
    }));
  }, [api]);

  // Poll every 2 seconds ONLY while this Performance tab is mounted and unpaused.
  useEffect(() => {
    if (paused) return;
    void poll();
    const id = window.setInterval(() => void poll(), 2000);
    return () => window.clearInterval(id);
  }, [paused, poll]);

  const ramPct = sample && sample.memTotalMB > 0 ? Math.round((sample.memUsedMB / sample.memTotalMB) * 100) : null;
  const vramPct = sample && sample.vramTotalMB && sample.vramUsedMB !== null ? Math.round((sample.vramUsedMB / sample.vramTotalMB) * 100) : null;
  const appRamMax = Math.max(1024, ...hist.appRam, sample?.appMemMB ?? 0);

  return (
    <div className="sys-perf">
      <div className="sys-perf-bar">
        <span className="hint">
          <Icon name="activity" size={14} /> Samples every 2s only while open — zero overhead when closed.
        </span>
        <button type="button" className="ghost" data-action="sys-pause" onClick={() => setPaused((p) => !p)}>
          <Icon name={paused ? "play" : "pause"} size={13} /> {paused ? "Resume" : "Pause"}
        </button>
      </div>

      <div className="sys-grid">
        {api?.systemMetrics ? (
          <>
            <MeterCard
              label="CPU"
              value={sample ? `${sample.cpuPercent}%` : "…"}
              percent={sample?.cpuPercent ?? null}
              history={hist.cpu}
              color="#e6a838"
              sub={sample ? `Maelstrom ${sample.appCpuPercent}% · ${sample.cpuCores} threads` : undefined}
            />
            <MeterCard
              label="System RAM"
              value={sample && ramPct !== null ? `${ramPct}%` : "…"}
              percent={ramPct}
              history={hist.ram}
              color="#4f9de0"
              sub={sample ? `${fmtGB(sample.memUsedMB)} / ${fmtGB(sample.memTotalMB)}` : undefined}
            />
            <MeterCard
              label="Maelstrom Memory"
              value={sample ? `${sample.appMemMB} MB` : "…"}
              percent={sample && sample.memTotalMB > 0 ? Math.round((sample.appMemMB / sample.memTotalMB) * 100) : null}
              history={hist.appRam}
              max={appRamMax}
              color="#8d6ee6"
              sub="Main + Renderer + GPU processes"
            />
            <MeterCard
              label="GPU"
              value={sample?.gpuPercent !== null && sample?.gpuPercent !== undefined ? `${sample.gpuPercent}%` : "Active"}
              percent={sample?.gpuPercent ?? null}
              history={hist.gpu}
              color="#39b885"
              sub={sample ? `${sample.gpuTempC !== null ? `${sample.gpuTempC}°C · ` : ""}${sample.gpuName || "Hardware accelerated"}` : undefined}
            />
            <MeterCard
              label="VRAM"
              value={vramPct !== null ? `${vramPct}%` : "—"}
              percent={vramPct}
              history={hist.vram}
              color="#df6b42"
              sub={sample && sample.vramUsedMB !== null && sample.vramTotalMB ? `${fmtGB(sample.vramUsedMB)} / ${fmtGB(sample.vramTotalMB)}` : "Live VRAM telemetry requires NVIDIA GPU"}
            />
            <MeterCard
              label="Frame Rate"
              value={sample ? `${sample.fps} FPS` : "…"}
              percent={sample ? Math.min(100, Math.round((sample.fps / 60) * 100)) : null}
              history={hist.fps}
              max={120}
              invertTone
              color="#d6aa5c"
              sub="Tabletop UI & 3D dice render rate"
            />
          </>
        ) : (
          <>
            <MeterCard
              label="Frame Rate"
              value={sample ? `${sample.fps} FPS` : "…"}
              percent={sample ? Math.min(100, Math.round((sample.fps / 60) * 100)) : null}
              history={hist.fps}
              max={120}
              invertTone
              color="#d6aa5c"
              sub="Browser render rate"
            />
            <MeterCard
              label="Tab JS Heap"
              value={sample && sample.appMemMB ? `${sample.appMemMB} MB` : "—"}
              percent={sample && sample.memTotalMB ? Math.round((sample.appMemMB / sample.memTotalMB) * 100) : null}
              history={hist.appRam}
              max={appRamMax}
              color="#8d6ee6"
              sub={sample?.gpuName || "WebGL active"}
            />
          </>
        )}
      </div>

      {gm && (session.diagnostics || saveDiag) ? (
        <div className="sys-meta" data-gm-diagnostics="" style={{ flexDirection: "column", alignItems: "stretch", gap: 6, marginTop: 10 }}>
          <strong>Table &amp; Host Diagnostics (GM only)</strong>
          {saveDiag ? (
            <span>
              <b>Save state:</b> {saveDiag.error ? saveDiag.error : saveDiag.unsaved ? "Pending changes" : "Saved"} · <b>Gen:</b> {saveDiag.gen ?? 0} · <b>Journal:</b> {((saveDiag.journalBytes ?? 0) / 1024).toFixed(1)} KiB
              {saveDiag.savedAt ? ` · Last save ${new Date(saveDiag.savedAt).toLocaleTimeString()}` : ""}
            </span>
          ) : null}
          {session.diagnostics ? (
            <span>
              <b>Connected seats ({session.diagnostics.seats.length}):</b>{" "}
              {session.diagnostics.seats.map((s) => `${s.name} (${s.role === "dm" ? "GM" : "Player"}, queue ${(s.queuedBytes / 1024).toFixed(1)} KiB${s.ready ? "" : ", syncing"})`).join(" · ")}
            </span>
          ) : null}
        </div>
      ) : null}

      {sample ? (
        <div className="sys-meta">
          <span>
            <b>Maelstrom VTT</b> v{sample.versions.app || __KRAKEN_VERSION__}
          </span>
          {sample.cpuModel && api?.systemMetrics ? (
            <span>
              <b>CPU:</b> {sample.cpuModel}
            </span>
          ) : null}
          {sample.gpuName ? (
            <span>
              <b>GPU:</b> {sample.gpuName}
            </span>
          ) : null}
          <span>
            <b>OS:</b> {sample.platform}
          </span>
          {sample.versions.electron ? (
            <span>
              <b>Runtime:</b> Electron {sample.versions.electron} · Chromium {sample.versions.chrome} · Node {sample.versions.node}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function GuidesPanel({ session, onOpenBook }: { session: Session; onOpenBook?: (id: string, title: string) => void }) {
  const gm = session.role === "dm";
  const [opening, setOpening] = useState("");
  const openManual = async (id: string, title: string) => {
    setOpening(id);
    try {
      if (gm && !session.bookShelf.active.includes(id)) {
        session.activateBook(id, true);
      }
      onOpenBook?.(id, title);
    } finally {
      setOpening("");
    }
  };
  return (
    <div className="sys-guides">
      <p className="hint" style={{ marginTop: 0 }}>
        Maelstrom&apos;s built-in manuals load automatically into <b>Books</b> for every ruleset, or open them right here in one click.
      </p>
      <div className="sys-guide-grid">
        <div className="sys-guide-card">
          <div className="sys-guide-head">
            <Icon name="book" size={18} />
            <div>
              <b>Maelstrom VTT — User &amp; GM Guide</b>
              <small>For GMs &amp; Players · 22 chapters</small>
            </div>
          </div>
          <p>Quickstart, hosting &amp; Maelstrom Cloud, maps &amp; dynamic lighting, combat tracker, weapon grip/drop, character wizards, dice, sound, party sheet, bookkeeping, and shortcuts.</p>
          <button type="button" className="primary" data-action="open-user-guide" disabled={opening === DOC_USER_GUIDE_ID} onClick={() => void openManual(DOC_USER_GUIDE_ID, "Maelstrom VTT — User & GM Guide")}>
            <Icon name="book" size={14} /> {opening === DOC_USER_GUIDE_ID ? "Opening…" : "Open User & GM Guide"}
          </button>
        </div>

        {gm ? (
          <div className="sys-guide-card">
            <div className="sys-guide-head">
              <Icon name="package" size={18} />
              <div>
                <b>Module, Rulebook &amp; Creator Manual</b>
                <small>GM &amp; Author Reference · 8 chapters</small>
              </div>
            </div>
            <p>Step-by-step DM Manual for building &amp; exporting your own modules in-app (<b>Modules → Export</b>), editing Book pages, Map Studio, hand-authoring <code>.kpack</code> books, custom rulesets (<code>game.json</code>), and AI agent tools.</p>
            <button type="button" className="primary" data-action="open-creator-manual" disabled={opening === DOC_CREATOR_MANUAL_ID} onClick={() => void openManual(DOC_CREATOR_MANUAL_ID, "Maelstrom VTT — Module, Rulebook & Creator Manual")}>
              <Icon name="book" size={14} /> {opening === DOC_CREATOR_MANUAL_ID ? "Opening…" : "Open Creator Manual"}
            </button>
          </div>
        ) : null}
      </div>

      {gm ? <SystemGettingStartedPanel /> : null}

      <div className="sys-meta">
        <span>
          <b>Online Wiki:</b>{" "}
          <a href="https://krakenunbound.github.io/maelstrom-vtt/" target="_blank" rel="noopener noreferrer">
            krakenunbound.github.io/maelstrom-vtt
          </a>
        </span>
        <span>
          <b>DM Module Manual:</b>{" "}
          <a href="https://krakenunbound.github.io/maelstrom-vtt/making-your-own-module.html" target="_blank" rel="noopener noreferrer">
            Making your own module
          </a>
        </span>
        <span>
          <b>Creator Guides:</b>{" "}
          <a href="https://krakenunbound.github.io/maelstrom-vtt/creator-guide.html" target="_blank" rel="noopener noreferrer">
            Creator &amp; ruleset hub
          </a>
        </span>
      </div>
    </div>
  );
}

export function SystemWindow({ session, tabRequest, onOpenBook }: { session: Session; tabRequest?: { tab: SystemTab; seq: number } | null; onOpenBook?: (id: string, title: string) => void }) {
  const gm = session.role === "dm";
  const [tab, setTab] = useState<SystemTab>(tabRequest?.tab ?? "performance");
  useEffect(() => {
    if (tabRequest) setTab(tabRequest.tab);
  }, [tabRequest]);

  const tabs: { id: SystemTab; label: string; gmOnly?: boolean }[] = [
    { id: "performance", label: "Performance" },
    { id: "guides", label: "Guides & Help" },
    { id: "folders", label: "Folders & Content", gmOnly: true },
    { id: "backups", label: "Save & Backups", gmOnly: true },
    { id: "logs", label: "Logs & Info" },
  ];
  const visible = tabs.filter((t) => !t.gmOnly || gm);
  const active: SystemTab = visible.some((t) => t.id === tab) ? tab : "performance";

  return (
    <div className="settings-window system-window" data-window="system">
      <div className="settings-tabs" role="tablist" aria-label="System">
        {visible.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={active === t.id} className={active === t.id ? "active" : ""} data-system-tab={t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="settings-body">
        {active === "performance" ? <PerformancePanel session={session} /> : null}
        {active === "guides" ? <GuidesPanel session={session} onOpenBook={onOpenBook} /> : null}
        {active === "folders" && gm ? (
          <>
            <FoldersWindow />
            <SystemDataFoldersPanel />
          </>
        ) : null}
        {active === "backups" && gm ? (
          <>
            <CampaignWindow campaignId={session.hostInfo?.campaignId ?? ""} leave={session.leave} />
            <SystemExportImportPanel session={session} />
          </>
        ) : null}
        {active === "logs" ? (
          <>
            {gm ? <SystemGettingStartedPanel /> : null}
            <div className="settings-tools-row" style={{ marginBottom: 12 }}>
              {window.kraken?.openLogs ? (
                <button type="button" className="settings-button" data-setting="open-logs" title="Open Maelstrom's log files for troubleshooting or bug reports" onClick={() => void window.kraken?.openLogs?.()}>
                  <Icon name="scroll" size={15} /> Open logs folder
                </button>
              ) : (
                <p className="hint">{GM("Logs are stored on the GM's Maelstrom desktop app.")}</p>
              )}
              {window.kraken?.openKrakenFolder ? (
                <button type="button" className="settings-button" data-setting="kraken-folder" title="Open your Maelstrom VTT content folder" onClick={() => void window.kraken?.openKrakenFolder?.("")}>
                  <Icon name="folder" size={15} /> Open Maelstrom folder
                </button>
              ) : null}
            </div>
            <SystemLicensesPanel />
          </>
        ) : null}
      </div>
    </div>
  );
}
