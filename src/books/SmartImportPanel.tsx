import { useEffect, useMemo, useRef, useState } from "react";
import type { BookInfo, Session } from "../session/useSession";
import type { PackConversionReport } from "../kraken";
import { Icon } from "../ui/icons";
import "./smart-import.css";

type RowStatus = {
  tone: "ok" | "warn" | "err" | "busy";
  text: string;
  title?: string;
  bookId?: string;
  bookTitle?: string;
  hasBook?: boolean;
  active?: boolean;
  report?: PackConversionReport | null;
  campaignSummary?: { characters?: number; totalRecords?: number; maps?: number; warnings?: string[] } | null;
};

const TYPE_LABELS: Record<string, [string, string]> = {
  refpage: ["page", "pages"],
  refindex: ["index", "indexes"],
  story: ["story", "stories"],
  encounter: ["story entry", "story entries"],
  battle: ["encounter", "encounters"],
  battlerandom: ["random encounter", "random encounters"],
  npc: ["NPC", "NPCs"],
  item: ["item", "items"],
  spell: ["spell", "spells"],
  power: ["power", "powers"],
  feat: ["feat", "feats"],
  skill: ["skill", "skills"],
  class: ["class", "classes"],
  race: ["race", "races"],
  background: ["background", "backgrounds"],
  image: ["map/image", "maps/images"],
  tables: ["table", "tables"],
  treasureparcels: ["parcel", "parcels"],
  quest: ["quest", "quests"],
  note: ["note", "notes"],
  pregencharsheet: ["pregen", "pregens"],
  character: ["character", "characters"],
  vehicle: ["vehicle", "vehicles"],
};

function labelForType(type: string, count: number): string {
  const pair = TYPE_LABELS[type.toLowerCase()];
  if (pair) return `${count} ${count === 1 ? pair[0] : pair[1]}`;
  return `${count} ${type}`;
}

function summarizeTypeChips(byType: Record<string, number> | undefined, limit = 6): string[] {
  if (!byType) return [];
  return Object.entries(byType)
    .filter(([k, n]) => k !== "refindex" && Number(n) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, limit)
    .map(([k, n]) => labelForType(k, Number(n)));
}

function shortFileName(filePath?: string): string {
  if (!filePath) return "";
  const parts = String(filePath).split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export type ScannedItem = {
  exists?: boolean;
  path: string;
  relPath?: string;
  kind: string;
  title?: string;
  name?: string;
  ruleset?: string;
  fgRuleset?: string;
  system?: string;
  category?: "books" | "campaigns" | "packs" | "maps" | "characters" | "info";
  kindLabel?: string;
  actionLabel?: string;
  importable?: boolean;
  alreadyInstalled?: boolean;
  hint?: string;
  warning?: string;
  error?: string;
  details?: { characters?: number; totalRecords?: number };
};

export type ScanResult = ScannedItem & {
  itemCount?: number;
  truncated?: boolean;
  summary?: { books: number; campaigns: number; packs: number; maps: number; characters: number; info: number; importable: number };
  items?: ScannedItem[];
};

const CATEGORY_LABELS: Record<string, string> = {
  books: "Books & Modules",
  campaigns: "Campaigns & Worlds",
  packs: "Dice, Sound & Art Packs",
  maps: "Maps & Map Packs",
  characters: "Characters & Documents",
  info: "Other Recognized Files",
};

const CATEGORY_ORDER = ["books", "campaigns", "packs", "maps", "characters", "info"];

function isCampaignKind(kind: string) {
  return kind === "fg-campaign" || kind === "foundry-world" || kind === "roll20-export";
}

function itemsFromScan(result: ScanResult | null): ScannedItem[] {
  if (!result || !result.exists) return [];
  if (result.kind === "folder") return result.items ?? [];
  return [result];
}

export function SmartImportPanel({
  session,
  campaignRuleset = "",
  onOpenBook,
  onDone,
  onCampaignImported,
  initialResult,
  showDropzone = true,
  showQuickScans = true,
}: {
  session?: Session;
  campaignRuleset?: string;
  onOpenBook?: (bookId: string, title: string) => void;
  onDone?: () => void;
  onCampaignImported?: (campaignId: string) => void;
  initialResult?: ScanResult | null;
  showDropzone?: boolean;
  showQuickScans?: boolean;
}) {
  const api = window.kraken?.migrate;
  const packsApi = window.kraken?.packs;
  const [scan, setScan] = useState<ScanResult | null>(initialResult ?? null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [rowStatus, setRowStatus] = useState<Record<string, RowStatus>>({});
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [statusFilter, setStatusFilter] = useState<"" | "ok" | "warn" | "err">("");
  const [filter, setFilter] = useState("");
  const [rulesetFilter, setRulesetFilter] = useState("");
  const [hideInstalled, setHideInstalled] = useState(false);
  const [autoActivate, setAutoActivate] = useState(Boolean(session));
  const autoActivateRef = useRef(autoActivate);
  autoActivateRef.current = autoActivate;
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [banner, setBanner] = useState<{ tone: "ok" | "warn" | "err"; text: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [envFolders, setEnvFolders] = useState<{ fg?: string; foundry?: string }>({});
  const [making, setMaking] = useState<{ id: string; done?: number; total?: number; waiting?: number } | null>(null);

  useEffect(() => {
    if (initialResult !== undefined) {
      applyScanResult(initialResult);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialResult]);

  useEffect(() => {
    if (!api || !showQuickScans) return;
    let live = true;
    void api
      .scan({})
      .then((res) => {
        if (!live) return;
        setEnvFolders({
          fg: res?.fantasyGrounds?.exists ? res.fantasyGrounds.dataFolder : undefined,
          foundry: res?.foundryVtt?.exists ? res.foundryVtt.dataFolder : undefined,
        });
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      live = false;
    };
  }, [api, showQuickScans]);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const syncBookActivation = async (rawPath: string, bookName: string, bookTitle: string, baseTone: "ok" | "warn", baseText: string, warnTitle?: string) => {
    const activeSession = sessionRef.current;
    if (!activeSession) return;
    try {
      const res = await activeSession.bookFetch<{ books: BookInfo[]; ruleset: string }>("list", { refresh: "1" });
      const needleName = bookName.trim().toLowerCase();
      const needleTitle = bookTitle.trim().toLowerCase();
      const hit = res.books.find(
        (b) =>
          (needleName && (b.name?.toLowerCase() === needleName || b.id?.toLowerCase() === needleName)) ||
          (needleTitle && b.title?.toLowerCase() === needleTitle),
      );
      if (!hit) return;
      let isActive = Boolean(hit.active);
      if (autoActivateRef.current && !isActive) {
        activeSession.activateBook(hit.id, true);
        isActive = true;
      }
      setRowStatus((prev) => {
        const matchKey = Object.keys(prev).find((k) => k.toLowerCase() === rawPath.toLowerCase()) || rawPath;
        const existing = prev[matchKey];
        return {
          ...prev,
          [matchKey]: {
            ...existing,
            tone: baseTone,
            text: isActive ? `${baseText} · Active` : baseText,
            title: warnTitle,
            bookId: hit.id,
            bookTitle: hit.title || hit.name,
            hasBook: Boolean(hit.hasBook),
            active: isActive,
          },
        };
      });
      onDoneRef.current?.();
    } catch {
      /* shelf refresh optional */
    }
  };

  useEffect(() => {
    if (!packsApi) return;
    let live = true;
    const poll = () => {
      void packsApi
        .view({ ruleset: "" })
        .then((v) => {
          if (!live) return;
          setMaking(v?.making ?? null);
          if (!v?.making) onDoneRef.current?.();
        })
        .catch(() => {
          /* ignore */
        });
    };
    const off = packsApi.onEvent((ev) => {
      if (ev?.id) {
        const rawPath = ev.id.startsWith("fgpath:") ? ev.id.slice(7) : ev.id.startsWith("foundry:") ? ev.id.slice(8) : "";
        if (rawPath) {
          const report = ev.report ?? null;
          const warnCount = report?.warnings?.length ?? ev.warnings?.length ?? 0;
          const errCount = report?.errors?.length ?? (ev.ok ? 0 : 1);
          const baseTone: "ok" | "warn" | "err" = !ev.ok ? "err" : ev.status === "Review" ? "warn" : "ok";
          const baseText = !ev.ok
            ? `✕ Failed${errCount > 0 ? ` (${errCount})` : ""}`
            : ev.skipped
              ? warnCount > 0
                ? `⚠ Up to date (${warnCount} warning${warnCount === 1 ? "" : "s"})`
                : "✓ Up to date"
              : ev.status === "Review"
                ? `⚠ Review (${warnCount} warning${warnCount === 1 ? "" : "s"})`
                : "✓ Pass";
          const warnTitle = report?.warnings?.length
            ? report.warnings.join("\n")
            : ev.warnings?.length
              ? ev.warnings.join("\n")
              : ev.error;
          setRowStatus((prev) => {
            const matchKey = Object.keys(prev).find((k) => k.toLowerCase() === rawPath.toLowerCase());
            if (!matchKey) return prev;
            return {
              ...prev,
              [matchKey]: { ...prev[matchKey], tone: baseTone, text: baseText, title: warnTitle, report },
            };
          });
          // Auto-expand details when a conversion has warnings or errors so the GM sees why immediately.
          if (baseTone === "warn" || baseTone === "err") {
            setExpandedRows((prev) => ({ ...prev, [rawPath]: true }));
          }
          if (ev.ok && (ev.name || ev.title)) {
            void syncBookActivation(rawPath, ev.name || "", ev.title || "", baseTone === "warn" ? "warn" : "ok", baseText, warnTitle);
          }
        }
      }
      poll();
    });
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packsApi]);

  const isMaking = Boolean(making);
  useEffect(() => {
    if (!packsApi || !isMaking) return;
    let live = true;
    const timer = window.setInterval(() => {
      void packsApi
        .view({ ruleset: "" })
        .then((v) => {
          if (!live) return;
          setMaking(v?.making ?? null);
          if (!v?.making) onDoneRef.current?.();
        })
        .catch(() => {
          /* ignore */
        });
    }, 1000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [packsApi, isMaking]);

  const applyScanResult = (res: ScanResult | null) => {
    setScan(res);
    setRowStatus({});
    setExpandedRows({});
    setStatusFilter("");
    setBanner(null);
    setFilter("");
    setRulesetFilter("");
    const list = itemsFromScan(res);
    const newImportable = list.filter((item) => item.importable && !item.alreadyInstalled);
    const nextSel: Record<string, boolean> = {};
    // For small folders (<= 20 new items), pre-select them for 1-click import;
    // for huge archives (hundreds of books), let the GM filter or click Select new.
    if (newImportable.length <= 20) {
      for (const item of newImportable) nextSel[item.path] = true;
    }
    setSelected(nextSel);
  };

  const scanPath = async (targetPath: string) => {
    if (!api || !targetPath) return;
    setScanning(true);
    setBanner(null);
    try {
      const res = await api.scan({ path: targetPath });
      applyScanResult(res);
      if (res?.kind === "folder" && (!res.items || res.items.length === 0)) {
        setBanner({ tone: "warn", text: `Scanned "${targetPath}" and found no supported Fantasy Grounds, Foundry VTT, Roll20, Universal VTT, or Maelstrom files inside.` });
      }
    } catch (error) {
      setBanner({ tone: "err", text: error instanceof Error ? error.message : "Could not scan that folder or file." });
    } finally {
      setScanning(false);
    }
  };

  const pick = async (mode: "folder" | "file") => {
    if (!api) return;
    const picked = await api.pick(mode);
    if (picked) await scanPath(picked);
  };

  const allItems = useMemo(() => itemsFromScan(scan), [scan]);

  const rulesetOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of allItems) {
      if (item.ruleset) set.add(item.ruleset);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [allItems]);

  const statusCounts = useMemo(() => {
    let ok = 0;
    let warn = 0;
    let err = 0;
    let busy = 0;
    for (const st of Object.values(rowStatus)) {
      if (st.tone === "ok") ok += 1;
      else if (st.tone === "warn") warn += 1;
      else if (st.tone === "err") err += 1;
      else if (st.tone === "busy") busy += 1;
    }
    return { ok, warn, err, busy, total: ok + warn + err + busy };
  }, [rowStatus]);

  const hadBusyRef = useRef(false);
  useEffect(() => {
    if (isMaking || statusCounts.busy > 0) {
      hadBusyRef.current = true;
      return;
    }
    if (hadBusyRef.current && statusCounts.total > 0) {
      hadBusyRef.current = false;
      const parts: string[] = [];
      if (statusCounts.ok > 0) parts.push(`${statusCounts.ok} clean`);
      if (statusCounts.warn > 0) parts.push(`${statusCounts.warn} needs review`);
      if (statusCounts.err > 0) parts.push(`${statusCounts.err} failed`);
      const tone: "ok" | "warn" | "err" = statusCounts.err > 0 ? "err" : statusCounts.warn > 0 ? "warn" : "ok";
      setBanner({
        tone,
        text:
          tone === "ok"
            ? `✓ Finished (${parts.join(", ")}) — click any row badge to inspect what was converted.`
            : `Finished (${parts.join(", ")}) — see the expanded conversion details below.`,
      });
    }
  }, [isMaking, statusCounts.busy, statusCounts.err, statusCounts.ok, statusCounts.total, statusCounts.warn]);

  const isRowExpanded = (itemPath: string) => {
    if (expandedRows[itemPath] !== undefined) return expandedRows[itemPath];
    const lower = itemPath.toLowerCase();
    const hit = Object.keys(expandedRows).find((k) => k.toLowerCase() === lower);
    return hit ? expandedRows[hit] : false;
  };
  const toggleRowExpanded = (itemPath: string) => {
    const next = !isRowExpanded(itemPath);
    setExpandedRows((prev) => {
      const copy = { ...prev };
      const lower = itemPath.toLowerCase();
      for (const k of Object.keys(copy)) {
        if (k.toLowerCase() === lower) delete copy[k];
      }
      copy[itemPath] = next;
      return copy;
    });
  };

  const visibleItems = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return allItems.filter((item) => {
      if (hideInstalled && item.alreadyInstalled) return false;
      if (rulesetFilter && item.ruleset !== rulesetFilter) return false;
      if (statusFilter && rowStatus[item.path]?.tone !== statusFilter) return false;
      if (q && !`${item.title ?? ""} ${item.name ?? ""} ${item.kindLabel ?? ""} ${item.ruleset ?? ""} ${item.relPath ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allItems, filter, rulesetFilter, hideInstalled, statusFilter, rowStatus]);

  const grouped = useMemo(() => {
    const map = new Map<string, ScannedItem[]>();
    for (const item of visibleItems) {
      const cat = item.category || "info";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(item);
    }
    return CATEGORY_ORDER.filter((cat) => map.has(cat)).map((cat) => ({ cat, label: CATEGORY_LABELS[cat] ?? cat, items: map.get(cat)! }));
  }, [visibleItems]);

  const selectedItems = useMemo(() => allItems.filter((item) => item.importable && selected[item.path]), [allItems, selected]);

  const importOne = async (item: ScannedItem) => {
    if (!api) return false;
    try {
      if (isCampaignKind(item.kind)) {
        const res = await api.importCampaign({ path: item.path });
        const extraMissing = Array.isArray((res as { missingAssets?: string[] }).missingAssets) ? (res as { missingAssets: string[] }).missingAssets.map((m) => `Missing asset: ${m}`) : [];
        const rawWarns = Array.isArray(res.warnings) ? res.warnings : [];
        const warns = [...new Set([...rawWarns, ...extraMissing])];
        const mapCount = res.maps ?? (res as { copiedMaps?: number }).copiedMaps ?? (res as { copiedAssets?: { images?: number } }).copiedAssets?.images ?? 0;
        const tone: "ok" | "warn" = warns.length > 0 ? "warn" : "ok";
        setRowStatus((prev) => ({
          ...prev,
          [item.path]: {
            tone,
            text: tone === "warn" ? `⚠ Imported (${warns.length} warning${warns.length === 1 ? "" : "s"})` : `✓ Imported`,
            campaignSummary: { characters: res.characters ?? 0, totalRecords: res.totalRecords ?? 0, maps: mapCount, warnings: warns },
          },
        }));
        if (warns.length > 0) setExpandedRows((prev) => ({ ...prev, [item.path]: true }));
        if (res.campaign?.id) onCampaignImported?.(res.campaign.id);
      } else {
        const res = await api.importPack({ path: item.path });
        const report = (res.report ?? null) as PackConversionReport | null;
        const warnCount = report?.warnings?.length ?? res.warnings?.length ?? 0;
        const isQueued = !res.installed && Boolean(res.queued?.length);
        const tone: "ok" | "warn" | "busy" = isQueued ? "busy" : res.status === "Review" ? "warn" : "ok";
        const label = res.installed
          ? res.note || (res.status === "Review" ? `⚠ Review (${warnCount} warning${warnCount === 1 ? "" : "s"})` : "✓ Pass")
          : res.queued?.length
            ? "⏳ Converting…"
            : "⏳ Queued";
        const warnTitle = report?.warnings?.length ? report.warnings.join("\n") : res.warnings?.length ? res.warnings.join("\n") : undefined;
        setRowStatus((prev) => ({ ...prev, [item.path]: { tone, text: label, title: warnTitle, report } }));
        if (tone === "warn") setExpandedRows((prev) => ({ ...prev, [item.path]: true }));
        if (res.installed && item.kind === "kpack") {
          void syncBookActivation(item.path, res.name || item.title || "", res.title || item.title || "", tone === "warn" ? "warn" : "ok", label, warnTitle);
        }
        if (res.queued?.length && packsApi) {
          void packsApi.view({ ruleset: "" }).then((v) => setMaking(v?.making ?? null));
        }
      }
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed";
      setRowStatus((prev) => ({
        ...prev,
        [item.path]: {
          tone: "err",
          text: "✕ Failed",
          title: msg,
          report: {
            status: "Blocked",
            records: 0,
            byType: {},
            mediaCount: 0,
            navigation: 0,
            archiveEntries: 0,
            missingMedia: 0,
            ambiguousMedia: 0,
            emptyTables: 0,
            brokenInternalLinks: 0,
            brokenLinks: [],
            externalDependencies: [],
            healed: [],
            warnings: [],
            errors: [msg],
          },
        },
      }));
      setExpandedRows((prev) => ({ ...prev, [item.path]: true }));
      return false;
    }
  };

  const runBatch = async (targets: ScannedItem[]) => {
    if (!api || targets.length === 0) return;
    setImporting(true);
    setBanner(null);
    let okCount = 0;
    let failCount = 0;
    let queuedCount = 0;
    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      setProgressText(`Importing ${i + 1} of ${targets.length}: ${item.title || item.name || item.path}…`);
      const ok = await importOne(item);
      if (ok) {
        okCount += 1;
        if (item.kind === "fg-module" || item.kind === "fg-module-folder" || item.kind === "foundry-module") queuedCount += 1;
      } else {
        failCount += 1;
      }
    }
    setProgressText("");
    setImporting(false);
    await window.kraken?.contentRefresh?.();
    onDone?.();
    if (failCount === 0) {
      setBanner({
        tone: "ok",
        text: queuedCount > 0
          ? `Started ${okCount} import${okCount === 1 ? "" : "s"} (${queuedCount} converting into .kpack in the background — books appear automatically on the Activation tab when finished).`
          : `Imported ${okCount} item${okCount === 1 ? "" : "s"} successfully.`,
      });
    } else {
      setBanner({
        tone: "warn",
        text: `Finished with ${okCount} succeeded and ${failCount} failed. Check the highlighted rows below.`,
      });
    }
  };

  if (!api) return null;

  const setAll = (mode: "new" | "all" | "none") => {
    const next: Record<string, boolean> = {};
    if (mode !== "none") {
      for (const item of visibleItems) {
        if (!item.importable) continue;
        if (mode === "all" || !item.alreadyInstalled) next[item.path] = true;
      }
    }
    setSelected(next);
  };

  return (
    <div className="smart-import" data-smart-import>
      {showDropzone ? (
        <div
          className={dragOver ? "smart-import-drop over" : "smart-import-drop"}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
            const droppedPath = file ? window.kraken?.getPathForFile?.(file) || file.path || "" : "";
            if (droppedPath) void scanPath(droppedPath);
          }}
        >
          <div className="smart-import-drop-copy">
            <b>Point at any folder or drop files here — Maelstrom figures out what’s inside</b>
            <small>
              Auto-detects Fantasy Grounds (.mod, unpacked books, live campaigns), Foundry VTT (modules, .zip, live worlds), Roll20 exports, Universal VTT maps, Dungeondraft packs, and Maelstrom .kpack files (books, dice, sound, art).
            </small>
          </div>
          <div className="smart-import-actions">
            <button type="button" data-action="smart-import-folder" disabled={scanning || importing} onClick={() => void pick("folder")}>
              <Icon name="open" size={15} /> {scanning ? "Scanning…" : "Choose Folder…"}
            </button>
            <button type="button" className="ghost" data-action="smart-import-file" disabled={scanning || importing} onClick={() => void pick("file")}>
              Choose File…
            </button>
            {showQuickScans && envFolders.fg ? (
              <button type="button" className="ghost" data-action="smart-import-fg" disabled={scanning || importing} title={envFolders.fg} onClick={() => void scanPath(envFolders.fg!)}>
                Scan Fantasy Grounds
              </button>
            ) : null}
            {showQuickScans && envFolders.foundry ? (
              <button type="button" className="ghost" data-action="smart-import-foundry" disabled={scanning || importing} title={envFolders.foundry} onClick={() => void scanPath(envFolders.foundry!)}>
                Scan Foundry VTT
              </button>
            ) : null}
            {window.kraken?.openLogs ? (
              <button type="button" className="ghost" data-action="smart-import-logs" title="Open the Maelstrom Logs folder (includes conversions.log)" onClick={() => void window.kraken?.openLogs?.()}>
                Conversion Log
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {progressText ? <div className="smart-import-banner">{progressText}</div> : null}
      {making ? (
        <div className="smart-import-banner" data-smart-import-making>
          Converting pack in background{making.total ? `: ${making.done ?? 0} of ${making.total} assets` : "…"}
          {making.waiting ? ` (${making.waiting} more queued)` : ""}
        </div>
      ) : null}
      {banner ? (
        <div className={`smart-import-banner ${banner.tone}`} role="status" data-smart-import-status>
          {banner.text}
        </div>
      ) : null}

      {scan && allItems.length > 0 ? (
        <>
          <div className="smart-import-path" data-smart-import-scanned={scan.path}>
            Scanned: <b>{scan.path}</b>
            {scan.truncated ? " (showing first 500 matches)" : ""}
          </div>

          <div className="smart-import-toolbar">
            <div className="smart-import-summary">
              {scan.summary?.books ? <span className="smart-import-chip">{scan.summary.books} book{scan.summary.books === 1 ? "" : "s"}</span> : null}
              {scan.summary?.campaigns ? <span className="smart-import-chip">{scan.summary.campaigns} campaign{scan.summary.campaigns === 1 ? "" : "s"}</span> : null}
              {scan.summary?.packs ? <span className="smart-import-chip">{scan.summary.packs} pack{scan.summary.packs === 1 ? "" : "s"}</span> : null}
              {scan.summary?.maps ? <span className="smart-import-chip">{scan.summary.maps} map{scan.summary.maps === 1 ? "" : "s"}</span> : null}
              {scan.summary?.characters ? <span className="smart-import-chip muted">{scan.summary.characters} character file{scan.summary.characters === 1 ? "" : "s"}</span> : null}
              {scan.summary?.info ? <span className="smart-import-chip muted">{scan.summary.info} PDF/other</span> : null}
              {statusCounts.total > 0 ? (
                <span className="smart-import-outcomes" role="group" aria-label="Conversion status filter">
                  {statusCounts.ok > 0 ? (
                    <button type="button" className={`smart-outcome-pill ok${statusFilter === "ok" ? " active" : ""}`} onClick={() => setStatusFilter((v) => (v === "ok" ? "" : "ok"))} title="Filter to clean conversions">
                      ✓ {statusCounts.ok} Clean
                    </button>
                  ) : null}
                  {statusCounts.warn > 0 ? (
                    <button type="button" className={`smart-outcome-pill warn${statusFilter === "warn" ? " active" : ""}`} onClick={() => setStatusFilter((v) => (v === "warn" ? "" : "warn"))} title="Filter to conversions needing review">
                      ⚠ {statusCounts.warn} Review
                    </button>
                  ) : null}
                  {statusCounts.err > 0 ? (
                    <button type="button" className={`smart-outcome-pill err${statusFilter === "err" ? " active" : ""}`} onClick={() => setStatusFilter((v) => (v === "err" ? "" : "err"))} title="Filter to failed conversions">
                      ✕ {statusCounts.err} Failed
                    </button>
                  ) : null}
                  {statusCounts.busy > 0 ? <span className="smart-outcome-pill busy">⏳ {statusCounts.busy} Converting</span> : null}
                </span>
              ) : null}
            </div>
            {allItems.length > 3 ? (
              <>
                <input
                  type="search"
                  className="smart-import-filter"
                  placeholder="Filter discovered items…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                {rulesetOptions.length > 1 ? (
                  <select aria-label="Filter by game" value={rulesetFilter} onChange={(e) => setRulesetFilter(e.target.value)}>
                    <option value="">All games ({rulesetOptions.length})</option>
                    {rulesetOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                ) : null}
                {allItems.some((item) => item.alreadyInstalled) ? (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.8rem", cursor: "pointer" }}>
                    <input type="checkbox" checked={hideInstalled} onChange={(e) => setHideInstalled(e.target.checked)} /> Hide installed
                  </label>
                ) : null}
              </>
            ) : null}
            {allItems.some((item) => item.importable) ? (
              <div className="smart-import-actions">
                {session ? (
                  <label
                    style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.8rem", cursor: "pointer" }}
                    title={`Automatically activate imported books that fit ${campaignRuleset || "this campaign"} so they are ready to use right away`}
                  >
                    <input type="checkbox" checked={autoActivate} data-smart-auto-activate onChange={(e) => setAutoActivate(e.target.checked)} /> Auto-activate
                  </label>
                ) : null}
                <button type="button" className="ghost" onClick={() => setAll("new")} disabled={importing}>
                  Select new
                </button>
                <button type="button" className="ghost" onClick={() => setAll("all")} disabled={importing}>
                  All
                </button>
                <button type="button" className="ghost" onClick={() => setAll("none")} disabled={importing}>
                  None
                </button>
                <button
                  type="button"
                  data-action="smart-import-run"
                  disabled={importing || selectedItems.length === 0}
                  onClick={() => void runBatch(selectedItems)}
                >
                  {importing ? "Importing…" : `Import ${selectedItems.length} Selected`}
                </button>
              </div>
            ) : null}
          </div>

          <div className="smart-import-list" role="list">
            {grouped.map((group) => (
              <div key={group.cat} className="smart-import-group">
                <h4>
                  {group.label} <span className="smart-import-chip muted">{group.items.length}</span>
                </h4>
                {group.items.map((item) => {
                  const st = rowStatus[item.path];
                  const title = item.title || item.name || item.path;
                  const rpt = st?.report ?? null;
                  const camp = st?.campaignSummary ?? null;
                  const hasReport = Boolean(rpt || camp);
                  const open = hasReport && isRowExpanded(item.path);
                  const typeSummary = rpt ? summarizeTypeChips(rpt.byType, 5) : [];
                  return (
                    <div key={item.path} className={`smart-import-entry${st ? ` state-${st.tone}` : ""}`} role="listitem" data-smart-item-kind={item.kind} data-smart-item-state={st?.tone ?? "idle"}>
                      <div className="smart-import-row">
                        {item.importable ? (
                          <input
                            type="checkbox"
                            checked={Boolean(selected[item.path])}
                            disabled={importing}
                            aria-label={`Select ${title}`}
                            onChange={(e) => setSelected((prev) => ({ ...prev, [item.path]: e.target.checked }))}
                          />
                        ) : null}
                        <div className="smart-import-row-info">
                          <div className="smart-import-row-title">
                            <b>{title}</b>
                            <span className="smart-import-chip muted">{item.kindLabel || item.kind}</span>
                            {item.ruleset ? <span className="smart-import-chip">{item.ruleset}</span> : null}
                            {item.alreadyInstalled ? <span className="smart-import-chip done">Installed</span> : null}
                          </div>
                          <small className="smart-import-row-meta">
                            {item.relPath ? `${item.relPath}` : item.path}
                            {item.details?.characters !== undefined ? ` · ${item.details.characters} PCs` : ""}
                            {item.details?.totalRecords !== undefined ? ` · ${item.details.totalRecords} records` : ""}
                            {item.hint ? ` · ${item.hint}` : ""}
                            {item.warning ? ` · Note: ${item.warning}` : ""}
                          </small>
                          {rpt && (rpt.records > 0 || rpt.mediaCount > 0) ? (
                            <small className="smart-import-row-counts" data-smart-row-counts>
                              Converted: <b>{rpt.records}</b> record{rpt.records === 1 ? "" : "s"}
                              {typeSummary.length > 0 ? ` (${typeSummary.join(" · ")})` : ""}
                              {rpt.mediaCount > 0 ? ` · ${rpt.mediaCount} media file${rpt.mediaCount === 1 ? "" : "s"}` : ""}
                            </small>
                          ) : camp ? (
                            <small className="smart-import-row-counts" data-smart-row-counts>
                              Imported: <b>{camp.characters ?? 0}</b> PCs · <b>{camp.totalRecords ?? 0}</b> records{camp.maps ? ` · ${camp.maps} maps` : ""}
                            </small>
                          ) : null}
                        </div>
                        {st ? (
                          <div className="smart-import-actions">
                            {hasReport ? (
                              <button
                                type="button"
                                className={`smart-import-state-btn ${st.tone}`}
                                data-action="smart-import-details"
                                aria-expanded={open}
                                title={st.title || "Click to inspect conversion details"}
                                onClick={() => toggleRowExpanded(item.path)}
                              >
                                {st.text} <span aria-hidden="true">{open ? "▴" : "▾"}</span>
                              </button>
                            ) : (
                              <span className={`smart-import-row-state ${st.tone}`} title={st.title || ""}>
                                {st.text}
                              </span>
                            )}
                            {st.bookId && !st.active && session ? (
                              <button
                                type="button"
                                className="ghost"
                                data-action="smart-import-activate"
                                onClick={() => {
                                  session.activateBook(st.bookId!, true);
                                  setRowStatus((prev) => ({
                                    ...prev,
                                    [item.path]: { ...prev[item.path], active: true, text: `${prev[item.path].text} · Active` },
                                  }));
                                  onDone?.();
                                }}
                              >
                                Activate
                              </button>
                            ) : null}
                            {st.bookId && st.active && st.hasBook && onOpenBook ? (
                              <button
                                type="button"
                                className="ghost"
                                data-action="smart-import-open-book"
                                onClick={() => onOpenBook(st.bookId!, st.bookTitle || title)}
                              >
                                Open
                              </button>
                            ) : null}
                          </div>
                        ) : item.importable ? (
                          <button
                            type="button"
                            className="ghost"
                            disabled={importing}
                            onClick={() => void runBatch([item])}
                          >
                            {item.alreadyInstalled ? "Re-import" : item.actionLabel || "Import"}
                          </button>
                        ) : null}
                      </div>
                      {open && rpt ? <ConversionReportCard report={rpt} /> : null}
                      {open && !rpt && camp ? (
                        <div className="smart-import-report" data-smart-report>
                          <div className="smart-report-section">
                            <strong>Campaign Summary</strong>
                            <div className="smart-report-chips">
                              <span className="smart-import-chip">{camp.characters ?? 0} characters</span>
                              <span className="smart-import-chip">{camp.totalRecords ?? 0} total records</span>
                              {camp.maps ? <span className="smart-import-chip">{camp.maps} maps</span> : null}
                            </div>
                          </div>
                          {camp.warnings?.length ? (
                            <div className="smart-report-box warn">
                              <strong>Warnings ({camp.warnings.length})</strong>
                              <ul>
                                {camp.warnings.map((w, idx) => (
                                  <li key={idx}>{w}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="smart-import-empty">
          Choose any folder (like a Fantasy Grounds data folder, an unpacked books folder, a Foundry folder, or a Downloads folder) and Maelstrom will scan it and show everything ready to convert or install.
        </div>
      )}
    </div>
  );
}

function ConversionReportCard({ report }: { report: PackConversionReport }) {
  const [copied, setCopied] = useState(false);
  const allTypeChips = summarizeTypeChips(report.byType, 20);
  const groupedBrokenLinks = (() => {
    const counts = new Map<string, { from: string; target: string; count: number }>();
    for (const raw of report.brokenLinks ?? []) {
      const from = typeof raw === "string" ? "" : String(raw?.from ?? "");
      const target = typeof raw === "string" ? raw : String(raw?.target ?? "");
      const key = `${from}→${target}`;
      const hit = counts.get(key);
      if (hit) hit.count += 1;
      else counts.set(key, { from, target, count: 1 });
    }
    return [...counts.values()];
  })();
  const missingMediaCount = Array.isArray(report.missingMedia) ? report.missingMedia.length : Number(report.missingMedia) || 0;
  const emptyTablesCount = Array.isArray(report.emptyTables) ? report.emptyTables.length : Number(report.emptyTables) || 0;
  const copyReport = () => {
    const lines: string[] = [
      `Status: ${report.status}${report.skipped ? " (already up to date)" : ""}`,
      ...(report.file ? [`Output: ${report.file}`] : []),
      `Records: ${report.records} (${allTypeChips.join(", ")})`,
      `Media files: ${report.mediaCount} | Navigation entries: ${report.navigation}`,
    ];
    if (report.errors.length) lines.push("", `Errors (${report.errors.length}):`, ...report.errors.map((e) => `- ${e}`));
    if (report.warnings.length) lines.push("", `Warnings (${report.warnings.length}):`, ...report.warnings.map((w) => `- ${w}`));
    if (groupedBrokenLinks.length) lines.push("", `Unresolved Internal Links:`, ...groupedBrokenLinks.map((l) => `- ${l.from ? `${l.from} -> ` : ""}${l.target}${l.count > 1 ? ` (x${l.count})` : ""}`));
    if (report.healed.length) lines.push("", `Auto-Healed:`, ...report.healed.map((h) => `- ${h}`));
    if (report.externalDependencies.length) lines.push("", `External Book References: ${report.externalDependencies.join(", ")}`);
    void navigator.clipboard?.writeText(lines.join("\n")).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };
  return (
    <div className="smart-import-report" data-smart-report>
      <div className="smart-report-section">
        <div className="smart-report-head">
          <strong>What Was Found &amp; Converted</strong>
          <div className="smart-import-actions">
            {report.file ? <code className="smart-report-file">{shortFileName(report.file)}</code> : null}
            <button type="button" className="ghost" data-action="smart-import-copy-report" onClick={copyReport}>
              {copied ? "Copied!" : "Copy Report"}
            </button>
          </div>
        </div>
        <div className="smart-report-chips">
          <span className="smart-import-chip">{report.records} total record{report.records === 1 ? "" : "s"}</span>
          {report.mediaCount > 0 ? <span className="smart-import-chip">{report.mediaCount} media file{report.mediaCount === 1 ? "" : "s"}</span> : null}
          {report.navigation > 0 ? <span className="smart-import-chip">{report.navigation} nav entries</span> : null}
          {report.skipped ? <span className="smart-import-chip done">Already up to date (unchanged)</span> : null}
          {allTypeChips.map((chip) => (
            <span key={chip} className="smart-import-chip muted">
              {chip}
            </span>
          ))}
        </div>
      </div>

      {report.errors.length > 0 ? (
        <div className="smart-report-box err" data-smart-report-errors>
          <strong>Blocking Errors ({report.errors.length})</strong>
          <ul>
            {report.errors.map((err, idx) => (
              <li key={idx}>{String(err)}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {report.warnings.length > 0 ? (
        <div className="smart-report-box warn" data-smart-report-warnings>
          <strong>Review Warnings ({report.warnings.length})</strong>
          <ul>
            {report.warnings.map((w, idx) => (
              <li key={idx}>{String(w)}</li>
            ))}
          </ul>
          {missingMediaCount > 0 ? <small>Missing media references: {missingMediaCount}</small> : null}
          {emptyTablesCount > 0 ? <small>Empty rollable tables: {emptyTablesCount}</small> : null}
          <small>The book converted and is ready to play — warnings usually reflect upstream publisher omissions (e.g. a separate token pack or deleted link in the original module).</small>
        </div>
      ) : null}

      {groupedBrokenLinks.length > 0 ? (
        <div className="smart-report-box warn" data-smart-report-links>
          <strong>Unresolved Internal Links ({report.brokenInternalLinks || groupedBrokenLinks.reduce((s, x) => s + x.count, 0)})</strong>
          <div className="smart-report-tags">
            {groupedBrokenLinks.map((lnk, idx) => (
              <code key={idx}>
                {lnk.from ? `${lnk.from.split(":").pop()} → ` : ""}
                {lnk.target || "(empty)"}
                {lnk.count > 1 ? ` (×${lnk.count})` : ""}
              </code>
            ))}
          </div>
        </div>
      ) : null}

      {report.healed.length > 0 ? (
        <div className="smart-report-box info">
          <strong>Auto-Healed During Conversion ({report.healed.length})</strong>
          <ul>
            {report.healed.map((h, idx) => (
              <li key={idx}>{String(h)}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {report.externalDependencies.length > 0 ? (
        <div className="smart-report-box info">
          <strong>External Book References ({report.externalDependencies.length})</strong>
          <small>Activate these books too if you want cross-book links inside this module to open:</small>
          <div className="smart-report-tags">
            {report.externalDependencies.map((dep) => (
              <span key={dep} className="smart-import-chip muted">
                {String(dep)}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {report.errors.length === 0 && report.warnings.length === 0 ? (
        <div className="smart-report-box ok" data-smart-report-clean>
          <strong>✓ Clean conversion</strong> — All records, links, and media verified with zero warnings.
        </div>
      ) : null}
    </div>
  );
}
