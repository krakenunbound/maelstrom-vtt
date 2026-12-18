import { useEffect, useMemo, useState } from "react";
import type { BookFixApplyResult, BookFixInspectResult, Session } from "../session/useSession";

// Module Playtest Mode: GM review dialog to cherry-pick structural fixes (maps, door defaults,
// book pages, book records) from the current campaign and write them back into the source .kpack.
export function PromoteFixesModal({
  session,
  bookId,
  bookTitle,
  focusSceneId,
  onClose,
  onDone,
}: {
  session: Pick<Session, "inspectBookFixes" | "applyBookFixes">;
  bookId: string;
  bookTitle?: string;
  focusSceneId?: string;
  onClose: () => void;
  onDone?: (result: BookFixApplyResult) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<BookFixInspectResult | null>(null);
  const [result, setResult] = useState<BookFixApplyResult | null>(null);

  // Checked sets: maps ("sceneId|layer"), doors ("sceneId|doorId"), pages (pageId), records (recordId)
  const [mapLayers, setMapLayers] = useState<Set<string>>(new Set());
  const [doorIds, setDoorIds] = useState<Set<string>>(new Set());
  const [pageIds, setPageIds] = useState<Set<string>>(new Set());
  const [recordIds, setRecordIds] = useState<Set<string>>(new Set());

  const seedFromData = (next: BookFixInspectResult, mode: "flagged" | "all" | "none" = "flagged") => {
    const ml = new Set<string>();
    const ps = new Set<string>();
    const rs = new Set<string>();
    for (const m of next.maps) {
      for (const l of m.layers) {
        if (mode === "all" || (mode === "flagged" && l.flagged)) ml.add(`${m.sceneId}|${l.key}`);
      }
    }
    for (const p of next.pages) {
      if (mode === "all" || (mode === "flagged" && p.flagged)) ps.add(p.pageId);
    }
    for (const r of next.records) {
      if (mode === "all" || (mode === "flagged" && r.flagged)) rs.add(r.id);
    }
    setMapLayers(ml);
    setDoorIds(new Set()); // Live door states are ALWAYS unchecked until explicitly picked
    setPageIds(ps);
    setRecordIds(rs);
  };

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      const inspected = await session.inspectBookFixes(bookId);
      setData(inspected);
      seedFromData(inspected, "flagged");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not inspect changes for this book.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  const totalItems = useMemo(() => {
    if (!data) return 0;
    return (
      data.maps.reduce((sum, m) => sum + m.layers.length + m.doorStates.length, 0) +
      data.pages.length +
      data.records.length
    );
  }, [data]);

  const selectedCount = mapLayers.size + doorIds.size + pageIds.size + recordIds.size;

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const apply = async () => {
    if (!data || applying || selectedCount === 0) return;
    setApplying(true);
    setError("");
    setResult(null);
    try {
      const mapByScene = new Map<string, { sceneId: string; layers: string[]; doorStates: string[] }>();
      for (const entry of mapLayers) {
        const sep = entry.indexOf("|");
        const sceneId = entry.slice(0, sep);
        const layer = entry.slice(sep + 1);
        const item = mapByScene.get(sceneId) ?? { sceneId, layers: [], doorStates: [] };
        item.layers.push(layer);
        mapByScene.set(sceneId, item);
      }
      for (const entry of doorIds) {
        const sep = entry.indexOf("|");
        const sceneId = entry.slice(0, sep);
        const doorId = entry.slice(sep + 1);
        const item = mapByScene.get(sceneId) ?? { sceneId, layers: [], doorStates: [] };
        item.doorStates.push(doorId);
        mapByScene.set(sceneId, item);
      }
      const applied = await session.applyBookFixes(bookId, {
        maps: [...mapByScene.values()],
        pages: [...pageIds],
        records: [...recordIds],
      });
      setResult(applied);
      onDone?.(applied);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update the book.");
    } finally {
      setApplying(false);
    }
  };

  const orderedMaps = useMemo(() => {
    if (!data) return [];
    if (!focusSceneId) return data.maps;
    return [...data.maps].sort((a, b) => (a.sceneId === focusSceneId ? -1 : b.sceneId === focusSceneId ? 1 : 0));
  }, [data, focusSceneId]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Promote fixes to ${data?.title || bookTitle || bookId}`}
      data-promote-fixes-modal={bookId}
      style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(0,0,0,0.68)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.target === event.currentTarget && !applying && onClose()}
    >
      <div
        style={{
          width: "min(680px, 95vw)",
          maxHeight: "86vh",
          display: "flex",
          flexDirection: "column",
          background: "var(--panel, #1e1812)",
          border: "1px solid var(--edge, #4a3b2a)",
          borderRadius: 10,
          boxShadow: "0 18px 48px rgba(0,0,0,0.65)",
          color: "var(--ink, #f4ece0)",
          overflow: "hidden",
        }}
      >
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid var(--edge, #4a3b2a)" }}>
          <div>
            <strong style={{ fontSize: 15 }}>Promote Fixes to Book</strong>
            <div style={{ fontSize: 12, color: "var(--muted, #b5a693)", marginTop: 2 }}>
              {data?.title || bookTitle || bookId}
              {data?.file ? ` · ${data.file}` : ""}
            </div>
          </div>
          <button type="button" className="ghost" aria-label="Close" disabled={applying} onClick={onClose}>
            ×
          </button>
        </header>

        <div style={{ padding: "12px 16px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, padding: "8px 10px", borderRadius: 6, background: "rgba(255,255,255,0.04)", border: "1px solid var(--edge, #4a3b2a)", color: "var(--muted, #c8baa5)" }}>
            <strong>Safe write-back:</strong> Tokens, fog of war, live door clicks, drawings, templates, secret door &ldquo;found&rdquo; flags, and campaign-only records are <b>never</b> written to a book. A <code>.kpack.bak</code> backup is created automatically before patching. Items you leave unchecked stay only in this campaign.
          </div>

          {error ? (
            <div role="alert" style={{ padding: "8px 10px", borderRadius: 6, background: "rgba(180,45,45,0.22)", border: "1px solid rgba(220,80,80,0.5)", fontSize: 12 }}>
              {error}
            </div>
          ) : null}

          {result ? (
            <div role="status" style={{ padding: "8px 10px", borderRadius: 6, background: "rgba(45,140,75,0.22)", border: "1px solid rgba(80,200,120,0.5)", fontSize: 12 }}>
              <strong>Book updated!</strong>{" "}
              {[
                result.mapsUpdated ? `${result.mapsUpdated} map${result.mapsUpdated === 1 ? "" : "s"} (${result.layersUpdated} layer${result.layersUpdated === 1 ? "" : "s"}${result.doorsUpdated ? `, ${result.doorsUpdated} door default${result.doorsUpdated === 1 ? "" : "s"}` : ""})` : "",
                result.pagesUpdated ? `${result.pagesUpdated} page${result.pagesUpdated === 1 ? "" : "s"}` : "",
                result.recordsUpdated ? `${result.recordsUpdated} record${result.recordsUpdated === 1 ? "" : "s"}` : "",
              ]
                .filter(Boolean)
                .join(", ")}
              . Backup saved as <code>{result.backupFile}</code>.
            </div>
          ) : null}

          {loading ? <p className="hint">Scanning campaign overrides against the source .kpack…</p> : null}

          {!loading && data && !data.writable ? (
            <p className="hint">{data.reason || "This book cannot be patched directly."}</p>
          ) : null}

          {!loading && data && data.writable && totalItems === 0 ? (
            <p className="hint">No pending structural map, page, or record fixes differ from this .kpack.</p>
          ) : null}

          {!loading && data && data.writable && totalItems > 0 ? (
            <>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <button type="button" className="ghost" style={{ fontSize: 12, padding: "3px 8px" }} onClick={() => seedFromData(data, "flagged")}>
                  Select flagged
                </button>
                <button type="button" className="ghost" style={{ fontSize: 12, padding: "3px 8px" }} onClick={() => seedFromData(data, "all")}>
                  Select all
                </button>
                <button type="button" className="ghost" style={{ fontSize: 12, padding: "3px 8px" }} onClick={() => seedFromData(data, "none")}>
                  Clear
                </button>
                <span style={{ fontSize: 12, color: "var(--muted, #b5a693)", marginLeft: "auto" }}>
                  {selectedCount} selected
                </span>
              </div>

              {orderedMaps.length > 0 ? (
                <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 13, color: "var(--accent, #d4a857)" }}>Maps ({orderedMaps.length})</h4>
                  {orderedMaps.map((m) => (
                    <div key={m.sceneId} style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--edge, #4a3b2a)", background: m.sceneId === focusSceneId ? "rgba(212,168,87,0.08)" : "rgba(0,0,0,0.18)" }}>
                      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                        {m.name} {m.sceneId === focusSceneId ? <span style={{ fontSize: 11, fontWeight: 400, color: "var(--accent, #d4a857)" }}>(Current map)</span> : null}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {m.layers.map((layer) => {
                          const key = `${m.sceneId}|${layer.key}`;
                          return (
                            <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                              <input type="checkbox" checked={mapLayers.has(key)} onChange={() => toggleSet(setMapLayers, key)} data-fix-item={key} />
                              <span>
                                <b>{layer.label}</b> — <span style={{ color: "var(--muted, #b5a693)" }}>{layer.summary}</span>
                              </span>
                              {layer.flagged ? (
                                <span style={{ marginLeft: "auto", fontSize: 10, padding: "1px 6px", borderRadius: 99, background: "rgba(212,168,87,0.22)", color: "var(--accent, #e5bf73)" }}>
                                  Flagged
                                </span>
                              ) : null}
                            </label>
                          );
                        })}
                        {m.doorStates.length > 0 ? (
                          <div style={{ marginTop: 4, paddingTop: 6, borderTop: "1px dashed rgba(255,255,255,0.12)" }}>
                            <div style={{ fontSize: 11, color: "var(--muted, #b5a693)", marginBottom: 4 }}>
                              Optional — live door states (unchecked by default; pick only doors that should start this way in every campaign):
                            </div>
                            {m.doorStates.map((d) => {
                              const key = `${m.sceneId}|${d.id}`;
                              return (
                                <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer", paddingLeft: 6 }}>
                                  <input type="checkbox" checked={doorIds.has(key)} onChange={() => toggleSet(setDoorIds, key)} data-fix-door={key} />
                                  <span>
                                    {d.label}: <b>{d.fromLabel} → {d.toLabel}</b>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </section>
              ) : null}

              {data.pages.length > 0 ? (
                <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <h4 style={{ margin: 0, fontSize: 13, color: "var(--accent, #d4a857)" }}>Book Pages ({data.pages.length})</h4>
                  <div style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--edge, #4a3b2a)", display: "flex", flexDirection: "column", gap: 5 }}>
                    {data.pages.map((p) => (
                      <label key={p.pageId} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                        <input type="checkbox" checked={pageIds.has(p.pageId)} onChange={() => toggleSet(setPageIds, p.pageId)} data-fix-page={p.pageId} />
                        <span>
                          <b>{p.name}</b>
                          {p.originalName && p.originalName !== p.name ? ` (was ${p.originalName})` : ""} —{" "}
                          <span style={{ color: "var(--muted, #b5a693)" }}>{p.blockCount} blocks</span>
                        </span>
                        {p.flagged ? (
                          <span style={{ marginLeft: "auto", fontSize: 10, padding: "1px 6px", borderRadius: 99, background: "rgba(212,168,87,0.22)", color: "var(--accent, #e5bf73)" }}>
                            Flagged
                          </span>
                        ) : null}
                      </label>
                    ))}
                  </div>
                </section>
              ) : null}

              {data.records.length > 0 ? (
                <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <h4 style={{ margin: 0, fontSize: 13, color: "var(--accent, #d4a857)" }}>Book Records ({data.records.length})</h4>
                  <div style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--edge, #4a3b2a)", display: "flex", flexDirection: "column", gap: 5 }}>
                    {data.records.map((r) => (
                      <label key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                        <input type="checkbox" checked={recordIds.has(r.id)} onChange={() => toggleSet(setRecordIds, r.id)} data-fix-record={r.id} />
                        <span>
                          <span style={{ textTransform: "uppercase", fontSize: 10, opacity: 0.75, marginRight: 6 }}>{r.type}</span>
                          <b>{r.name}</b>
                          {r.originalName && r.originalName !== r.name ? ` (was ${r.originalName})` : ""}
                        </span>
                        {r.flagged ? (
                          <span style={{ marginLeft: "auto", fontSize: 10, padding: "1px 6px", borderRadius: 99, background: "rgba(212,168,87,0.22)", color: "var(--accent, #e5bf73)" }}>
                            Flagged
                          </span>
                        ) : null}
                      </label>
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
        </div>

        <footer style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, padding: "10px 16px", borderTop: "1px solid var(--edge, #4a3b2a)" }}>
          <button type="button" className="ghost" disabled={applying} onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="play-button"
            data-action="apply-book-fixes"
            disabled={loading || applying || !data?.writable || selectedCount === 0}
            onClick={() => void apply()}
          >
            {applying ? "Updating .kpack…" : `Promote ${selectedCount} Fix${selectedCount === 1 ? "" : "es"} to Book`}
          </button>
        </footer>
      </div>
    </div>
  );
}
