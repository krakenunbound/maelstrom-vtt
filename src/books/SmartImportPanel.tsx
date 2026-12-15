import { useEffect, useMemo, useRef, useState } from "react";
import type { BookInfo, Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import "./smart-import.css";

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
  const [rowStatus, setRowStatus] = useState<Record<string, { tone: "ok" | "warn" | "err"; text: string; title?: string; bookId?: string; bookTitle?: string; hasBook?: boolean; active?: boolean }>>({});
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
        return {
          ...prev,
          [matchKey]: {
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
          const baseTone: "ok" | "warn" | "err" = !ev.ok ? "err" : ev.status === "Review" ? "warn" : "ok";
          const baseText = !ev.ok
            ? ev.error || "Blocked / Failed"
            : ev.skipped
              ? "✓ Up to date"
              : ev.status === "Review"
                ? "⚠ Review"
                : "✓ Pass";
          const warnTitle = ev.warnings?.length ? ev.warnings.join("\n") : ev.error;
          setRowStatus((prev) => {
            const matchKey = Object.keys(prev).find((k) => k.toLowerCase() === rawPath.toLowerCase());
            if (!matchKey) return prev;
            return {
              ...prev,
              [matchKey]: { tone: baseTone, text: baseText, title: warnTitle },
            };
          });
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

  const visibleItems = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return allItems.filter((item) => {
      if (hideInstalled && item.alreadyInstalled) return false;
      if (rulesetFilter && item.ruleset !== rulesetFilter) return false;
      if (q && !`${item.title ?? ""} ${item.name ?? ""} ${item.kindLabel ?? ""} ${item.ruleset ?? ""} ${item.relPath ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allItems, filter, rulesetFilter, hideInstalled]);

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
        setRowStatus((prev) => ({ ...prev, [item.path]: { tone: "ok", text: `Imported (${res.characters ?? 0} PCs, ${res.totalRecords ?? 0} records)` } }));
        if (res.campaign?.id) onCampaignImported?.(res.campaign.id);
      } else {
        const res = await api.importPack({ path: item.path });
        const tone: "ok" | "warn" = res.status === "Review" ? "warn" : "ok";
        const label = res.installed
          ? res.note || (res.status === "Review" ? "⚠ Review" : "✓ Pass")
          : res.queued?.length
            ? "Converting…"
            : "Queued";
        const warnTitle = res.warnings?.length ? res.warnings.join("\n") : undefined;
        setRowStatus((prev) => ({ ...prev, [item.path]: { tone, text: label, title: warnTitle } }));
        if (res.installed && item.kind === "kpack") {
          void syncBookActivation(item.path, res.name || item.title || "", res.title || item.title || "", tone, label, warnTitle);
        }
        if (res.queued?.length && packsApi) {
          void packsApi.view({ ruleset: "" }).then((v) => setMaking(v?.making ?? null));
        }
      }
      return true;
    } catch (error) {
      setRowStatus((prev) => ({
        ...prev,
        [item.path]: { tone: "err", text: error instanceof Error ? error.message : "Failed" },
      }));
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
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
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
                  return (
                    <div key={item.path} className="smart-import-row" role="listitem" data-smart-item-kind={item.kind}>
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
                      </div>
                      {st ? (
                        <div className="smart-import-actions">
                          <span className={`smart-import-row-state ${st.tone}`} title={st.title || ""}>
                            {st.text}
                          </span>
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
