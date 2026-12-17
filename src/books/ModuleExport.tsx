import { useEffect, useId, useMemo, useState, type DragEvent } from "react";
import { EXPORTABLE } from "../../shared/packs/exportable.mjs";
import type { QuickSlot, Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { hasLink, linkFrom, slotDrag } from "../ui/linkDrag";
import { DropZone } from "./RecordEditor";
import { useBookWindows } from "./reader/useBookWindows";

// Module export (/export): bundles the Campaign Book, campaign records (whole kinds or single records),
// cover/thumbnail, record view indexes, maps (with walls/lights/grid), and referenced art into a reusable .kpack.
const KIND_LABELS: Record<string, string> = {
  image: "Images & Maps",
  npc: "NPCs",
  item: "Items",
  itemtemplate: "Item Templates",
  spell: "Spells",
  vehicle: "Vehicles",
  character: "Pregenerated Characters",
  story: "Story",
  battle: "Encounters",
  treasureparcel: "Parcels",
  table: "Tables",
  quest: "Quests",
  location: "Locations",
  class: "Classes",
  class_specialization: "Subclasses",
  race: "Ancestries / Races",
  race_subrace: "Subraces",
  background: "Backgrounds",
  feat: "Feats",
  skill: "Skills",
};

const RECORD_VIEWS: { id: string; label: string }[] = [
  { id: "items-armor", label: "Items - Armor" },
  { id: "items-gear", label: "Items - Gear" },
  { id: "items-mounts", label: "Items - Mounts & Animals" },
  { id: "items-vehicles", label: "Items - Vehicles & Upgrades" },
  { id: "items-weapons", label: "Items - Weapons" },
  { id: "npcs-cr", label: "NPCs - By CR" },
  { id: "npcs-letter", label: "NPCs - By Letter" },
  { id: "npcs-type", label: "NPCs - By Type" },
  { id: "vehicles-type", label: "Vehicles - By Type" },
];

type CoverRef = { file: string; sourceBook: string; name: string };
type ExportInfo = {
  book: { chapters: number; pages: number; images: CoverRef[] };
  preflight: {
    dependencies: { id: string; name: string; type: string }[];
    unplacedEncounters: { id: string; name: string; placed: number; wanted: number }[];
    missingAssets: string[];
  };
  assets: { kind: "cover" | "map" | "book" | "art"; name: string; file: string; sourceBook: string }[];
};

const labelOf = (kind: string) => KIND_LABELS[kind] ?? kind.replace(/^./, (letter) => letter.toUpperCase());

function assetSrc(session: Session, file: string, sourceBook: string) {
  if (!file) return "";
  if (sourceBook === "@art" || file.startsWith("@campaign/")) return session.artUrl(file);
  if (sourceBook) return session.bookUrl("picture", sourceBook, file);
  return session.bookUrl("picture", "@own", file);
}

type SavedProfile = {
  fileName?: string;
  name?: string;
  title?: string;
  category?: string;
  author?: string;
  kinds?: string[];
  ids?: string[];
  recordViews?: string[];
  includeBook?: boolean;
  readOnly?: boolean;
  forPlayers?: boolean;
  anyGame?: boolean;
  cover?: CoverRef | null;
};

export function ModuleExport({ session }: { session: Session }) {
  const own = useId();
  const { openBook } = useBookWindows();
  const profileKey = `maelstrom-export-profile:${session.hostInfo?.campaignId || "local"}`;
  const saved = useMemo<SavedProfile>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(profileKey) ?? "{}") as SavedProfile;
    } catch {
      return {};
    }
  }, [profileKey]);

  const [fileName, setFileName] = useState(saved.fileName ?? "");
  const [name, setName] = useState(saved.name ?? "");
  const [title, setTitle] = useState(saved.title ?? "");
  const [category, setCategory] = useState(saved.category ?? "");
  const [author, setAuthor] = useState(saved.author ?? "");
  const [kinds, setKinds] = useState<string[]>(Array.isArray(saved.kinds) ? saved.kinds : []);
  const [ids, setIds] = useState<string[]>(Array.isArray(saved.ids) ? saved.ids : []);
  const [recordViews, setRecordViews] = useState<string[]>(Array.isArray(saved.recordViews) ? saved.recordViews : []);
  const [forPlayers, setForPlayers] = useState(Boolean(saved.forPlayers));
  const [includeBook, setIncludeBook] = useState(saved.forPlayers ? saved.includeBook === true : saved.includeBook !== false);
  const [readOnly, setReadOnly] = useState(Boolean(saved.readOnly));
  const [anyGame, setAnyGame] = useState(Boolean(saved.anyGame));
  const [cover, setCover] = useState<CoverRef | null>(saved.cover ?? null);
  const [coverDrop, setCoverDrop] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");
  const [info, setInfo] = useState<ExportInfo | null>(null);

  // Persist the campaign's export profile automatically so repeat exports take one click.
  useEffect(() => {
    try {
      const profile: SavedProfile = { fileName, name, title, category, author, kinds, ids, recordViews, includeBook, readOnly, forPlayers, anyGame, cover };
      window.localStorage.setItem(profileKey, JSON.stringify(profile));
    } catch {
      /* ignore quota errors */
    }
  }, [profileKey, fileName, name, title, category, author, kinds, ids, recordViews, includeBook, readOnly, forPlayers, anyGame, cover]);

  // The campaign's own records (not a book's), by kind.
  const counts = useMemo(() => {
    const out = new Map<string, number>();
    for (const record of Object.values(session.records)) {
      if (!record.source && EXPORTABLE.includes(record.type)) out.set(record.type, (out.get(record.type) ?? 0) + 1);
    }
    return out;
  }, [session.records]);

  const campaignImages = useMemo(() => {
    return Object.values(session.records)
      .filter((record) => !record.source && record.type === "image" && typeof (record.data as { file?: unknown })?.file === "string" && (record.data as { file?: string }).file)
      .map((record) => {
        const data = record.data as { file: string; own?: boolean; book?: string };
        return { name: record.name, file: data.file, sourceBook: data.own ? "@own" : data.book || "@own" };
      });
  }, [session.records]);

  const ownRecord = (link: QuickSlot) =>
    link.kind === "record" && Boolean(session.records[link.record]) && !session.records[link.record].source && EXPORTABLE.includes(session.records[link.record].type);

  const chosen = useMemo(() => ids.filter((id) => Boolean(session.records[id]) && !kinds.includes(session.records[id]?.type ?? "")), [ids, kinds, session.records]);
  const totalRecords = kinds.reduce((sum, kind) => sum + (counts.get(kind) ?? 0), 0) + chosen.length;
  const bookPages = info?.book.pages ?? 0;
  const bookChapters = info?.book.chapters ?? 0;
  const bookIncluded = includeBook && bookPages > 0;
  const canExport = Boolean((name.trim() || fileName.trim()) && (totalRecords > 0 || bookIncluded));

  const [allowIncomplete, setAllowIncomplete] = useState(false);
  const [preflightState, setPreflightState] = useState<"checking" | "verified" | "review" | "failed">("checking");
  const [preflightError, setPreflightError] = useState("");
  const [preflightRetry, setPreflightRetry] = useState(0);
  const bookStamp = session.bookContentsStamps["__campaign__"] ?? 0;
  const bookPageStamp = useMemo(() => {
    let max = 0;
    for (const [k, ts] of Object.entries(session.bookPageStamps ?? {})) {
      if (k.startsWith("__campaign__|") && ts > max) max = ts;
    }
    return max;
  }, [session.bookPageStamps]);
  const recordsStamp = useMemo(() => {
    let ownCount = 0;
    let hash = 0;
    for (const rec of Object.values(session.records)) {
      if (rec.source) continue;
      ownCount += 1;
      const d = rec.data as { file?: string; picture?: string; token?: string; portrait?: string } | undefined;
      const sig = `${rec.id}|${rec.name}|${d?.file ?? ""}|${d?.picture ?? ""}|${d?.token ?? ""}|${d?.portrait ?? ""}`;
      for (let i = 0; i < sig.length; i += 1) hash = ((hash << 5) - hash + sig.charCodeAt(i)) | 0;
    }
    return `${ownCount}:${hash}`;
  }, [session.records]);
  const coverKey = cover ? `${cover.sourceBook}|${cover.file}` : "";
  const selectionKey = `${kinds.join(",")}|${chosen.join(",")}|${includeBook ? 1 : 0}|${forPlayers ? 1 : 0}|${coverKey}|${bookStamp}|${bookPageStamp}|${recordsStamp}|${preflightRetry}`;

  useEffect(() => {
    let active = true;
    setPreflightState("checking");
    setPreflightError("");
    setAllowIncomplete(false);
    const timer = window.setTimeout(() => {
      void session
        .content<ExportInfo>("module-export-info", { types: kinds, ids: chosen, includeBook, forPlayers, cover })
        .then((res) => {
          if (!active) return;
          setInfo(res);
          const hasIssues =
            (res.preflight.dependencies?.length ?? 0) > 0 ||
            (res.preflight.unplacedEncounters?.length ?? 0) > 0 ||
            (res.preflight.missingAssets?.length ?? 0) > 0;
          setPreflightState(hasIssues ? "review" : "verified");
        })
        .catch((err: unknown) => {
          if (!active) return;
          setInfo(null);
          setPreflightState("failed");
          setPreflightError(err instanceof Error ? err.message : "Pre-flight check failed.");
        });
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  const allKindsList = useMemo(() => {
    const present = [...counts.keys()];
    const rest = EXPORTABLE.filter((k) => !counts.has(k));
    return [...present.sort((a, b) => labelOf(a).localeCompare(labelOf(b))), ...rest.sort((a, b) => labelOf(a).localeCompare(labelOf(b)))];
  }, [counts]);

  const selectAllKinds = () => setKinds([...counts.keys()]);
  const selectNoKinds = () => setKinds([]);

  const handleCoverDrop = (event: DragEvent) => {
    setCoverDrop(false);
    const link = linkFrom(event);
    if (!link) return;
    event.preventDefault();
    event.stopPropagation();
    if (link.kind === "picture") {
      setCover({ file: link.file, sourceBook: link.book || "@own", name: link.label || link.file });
      return;
    }
    if (link.kind === "record") {
      const rec = session.records[link.record];
      const data = (rec?.data ?? {}) as { file?: string; own?: boolean; book?: string };
      if (rec?.type === "image" && data.file) {
        setCover({ file: data.file, sourceBook: data.own ? "@own" : data.book || "@own", name: rec.name });
      }
    }
  };

  const autoIncludeDeps = () => {
    const deps = info?.preflight.dependencies ?? [];
    if (!deps.length) return;
    setIds((list) => {
      const merged = new Set(list);
      for (const d of deps) merged.add(d.id);
      return [...merged];
    });
  };

  const clearForm = () => {
    setFileName("");
    setName("");
    setTitle("");
    setCategory("");
    setAuthor("");
    setKinds([]);
    setIds([]);
    setRecordViews([]);
    setIncludeBook(true);
    setReadOnly(false);
    setAnyGame(false);
    setForPlayers(false);
    setCover(null);
    setStatus("");
    try {
      window.localStorage.removeItem(profileKey);
    } catch {
      /* ignore */
    }
  };

  const effectiveName = name.trim() || fileName.trim();
  const effectiveFile = fileName.trim() || name.trim();
  const deps = info?.preflight.dependencies ?? [];
  const unplaced = info?.preflight.unplacedEncounters ?? [];
  const missingAssets = info?.preflight.missingAssets ?? [];
  const assets = info?.assets ?? [];

  return (
    <form
      className="module-export"
      data-module-export=""
      onSubmit={(event) => {
        event.preventDefault();
        if (!canExport || exporting || preflightState === "checking" || preflightState === "failed" || (missingAssets.length > 0 && !allowIncomplete)) return;
        setExporting(true);
        setStatus("Writing .kpack module…");
        void session
          .content<{ file: string; records: number; pages?: number; maps?: number; pictures?: number; ruleset: string; omissions?: string[] }>("module-export", {
            fileName: effectiveFile,
            name: effectiveName,
            title: title.trim() || effectiveName,
            category: category.trim(),
            author: author.trim(),
            types: kinds,
            ids: chosen,
            includeBook,
            cover,
            readOnly,
            recordViews,
            anyGame,
            forPlayers,
            allowIncomplete,
          })
          .then((made) => {
            void session.bookFetch("list", { refresh: "1" }).catch(() => undefined);
            const parts = [
              `${made.records} record${made.records === 1 ? "" : "s"}`,
              made.pages ? `${made.pages} book page${made.pages === 1 ? "" : "s"}` : "",
              made.maps ? `${made.maps} map${made.maps === 1 ? "" : "s"}` : "",
              made.pictures ? `${made.pictures} asset${made.pictures === 1 ? "" : "s"}` : "",
            ].filter(Boolean);
            const omittedNote = made.omissions?.length ? ` Omitted ${made.omissions.length} missing asset${made.omissions.length === 1 ? "" : "s"}: ${made.omissions.slice(0, 3).join("; ")}.` : "";
            setStatus(`Exported ${parts.join(", ")} to ${made.file}. Ready to activate in Modules (${made.ruleset || "Any"}).${omittedNote}`);
          })
          .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not export."))
          .finally(() => setExporting(false));
      }}
    >
      <div className="module-export-header">
        <div className="module-export-fields">
          <label htmlFor={`${own}-file`}>File name</label>
          <div className="module-export-file-wrap">
            <input
              id={`${own}-file`}
              value={fileName}
              onChange={(event) => {
                const v = event.target.value;
                setFileName(v);
                if (!name) setName(v);
              }}
              maxLength={100}
              placeholder="the-goblin-den"
            />
            <span className="hint">.kpack</span>
          </div>
          <label htmlFor={`${own}-name`}>Module name</label>
          <input id={`${own}-name`} value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} placeholder="The Goblin Den" />
          <label htmlFor={`${own}-title`}>Display title</label>
          <input id={`${own}-title`} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="Same as module name" />
          <label htmlFor={`${own}-category`}>Category</label>
          <input id={`${own}-category`} value={category} onChange={(event) => setCategory(event.target.value)} maxLength={60} placeholder="Campaign Exports" />
          <label htmlFor={`${own}-author`}>Author</label>
          <input id={`${own}-author`} value={author} onChange={(event) => setAuthor(event.target.value)} maxLength={120} placeholder="Your name" />
        </div>

        <div
          className={coverDrop ? "module-export-cover dropping" : "module-export-cover"}
          data-export-cover=""
          onDragOver={(event) => {
            if (!hasLink(event)) return;
            event.preventDefault();
            setCoverDrop(true);
          }}
          onDragLeave={() => setCoverDrop(false)}
          onDrop={handleCoverDrop}
        >
          <span className="module-export-cover-label">Cover / Thumbnail</span>
          {cover ? (
            <div className="module-export-cover-preview">
              <img src={assetSrc(session, cover.file, cover.sourceBook)} alt={cover.name} />
              <div className="module-export-cover-meta">
                <span title={cover.file}>{cover.name}</span>
                <button type="button" className="ghost" aria-label="Clear cover" onClick={() => setCover(null)}>
                  <Icon name="close" size={12} />
                </button>
              </div>
            </div>
          ) : (
            <div className="module-export-cover-empty">
              <Icon name="image" size={26} />
              <span className="hint">Drop an image from Assets</span>
            </div>
          )}
          {campaignImages.length ? (
            <select
              aria-label="Pick a cover image"
              value={cover ? `${cover.sourceBook}|${cover.file}` : ""}
              onChange={(event) => {
                const picked = campaignImages.find((img) => `${img.sourceBook}|${img.file}` === event.target.value);
                setCover(picked ?? null);
              }}
            >
              <option value="">Pick campaign image…</option>
              {campaignImages.map((img) => (
                <option key={`${img.sourceBook}|${img.file}`} value={`${img.sourceBook}|${img.file}`}>
                  {img.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      <div className="module-export-flags">
        <label title="Manifest metadata flag marking this module as read-only for consumers that honor it">
          <input type="checkbox" checked={readOnly} onChange={(event) => setReadOnly(event.target.checked)} data-export-readonly="" /> Read-Only <small className="hint">(metadata)</small>
        </label>
        <label title="Players can read this module directly when activated">
          <input
            type="checkbox"
            checked={forPlayers}
            onChange={(event) => {
              const next = event.target.checked;
              setForPlayers(next);
              if (next) setIncludeBook(false);
            }}
            data-export-players=""
          />{" "}
          Player Module
        </label>
        <label title="Available in campaigns of any ruleset">
          <input type="checkbox" checked={anyGame} onChange={(event) => setAnyGame(event.target.checked)} data-export-any="" /> Any Ruleset (not only {session.ruleset || "this game"})
        </label>
      </div>

      <div className="module-export-book-card">
        <label className="module-export-book-toggle">
          <input type="checkbox" checked={includeBook} disabled={bookPages === 0} onChange={(event) => setIncludeBook(event.target.checked)} data-export-book="" />
          <span>
            <b>Campaign Book</b>{" "}
            <small className="hint">
              {bookPages > 0
                ? `(${bookChapters} chapter${bookChapters === 1 ? "" : "s"}, ${bookPages} page${bookPages === 1 ? "" : "s"} — ${forPlayers ? "opt-in: checked pages become player-readable" : "exported as a readable reference manual"})`
                : "(empty — add chapters & pages in Campaign Book)"}
            </small>
          </span>
        </label>
        <button type="button" className="ghost" onClick={() => openBook("__campaign__", "Campaign Book")}>
          <Icon name="book" size={14} /> Open Campaign Book
        </button>
      </div>

      <div className="module-export-columns">
        <section className="module-export-pane">
          <header className="module-export-pane-head">
            <button type="button" className="ghost" data-action="export-all-kinds" onClick={selectAllKinds}>
              All
            </button>
            <strong>Record Types</strong>
            <button type="button" className="ghost" data-action="export-no-kinds" onClick={selectNoKinds}>
              None
            </button>
          </header>
          <div className="module-export-checklist">
            {allKindsList.map((kind) => {
              const count = counts.get(kind) ?? 0;
              return (
                <label key={kind} className={count === 0 ? "muted" : undefined}>
                  <input
                    type="checkbox"
                    checked={kinds.includes(kind)}
                    disabled={count === 0 && !kinds.includes(kind)}
                    onChange={(event) => setKinds(event.target.checked ? [...kinds, kind] : kinds.filter((other) => other !== kind))}
                    data-export-kind={kind}
                  />{" "}
                  {labelOf(kind)} <small className="hint">({count})</small>
                </label>
              );
            })}
          </div>
          <DropZone label="export" accepts={ownRecord} onLink={(link) => link.kind === "record" && setIds((list) => (list.includes(link.record) ? list : [...list, link.record]))}>
            <div className="module-export-singles">
              <strong>Individual Records {chosen.length ? `(${chosen.length})` : ""}</strong>
              {ids.length ? (
                <ul>
                  {ids.map((id) => (
                    <li key={id}>
                      <span className="records-name" {...slotDrag({ kind: "record", record: id, label: session.records[id]?.name ?? id })}>
                        {session.records[id]?.name ?? id}
                      </span>
                      <button type="button" className="ghost" title="Remove" aria-label={`Remove ${session.records[id]?.name ?? "record"}`} onClick={() => setIds((list) => list.filter((other) => other !== id))}>
                        <Icon name="close" size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">Drop individual campaign records here to export only those.</p>
              )}
            </div>
          </DropZone>
        </section>

        <section className="module-export-pane">
          <header className="module-export-pane-head">
            <strong>Record Views <small className="hint">(manifest metadata)</small></strong>
          </header>
          <div className="module-export-checklist">
            {RECORD_VIEWS.map((view) => (
              <label key={view.id}>
                <input
                  type="checkbox"
                  checked={recordViews.includes(view.id)}
                  onChange={(event) => setRecordViews(event.target.checked ? [...recordViews, view.id] : recordViews.filter((other) => other !== view.id))}
                  data-export-view={view.id}
                />{" "}
                {view.label}
              </label>
            ))}
          </div>

          <div className="module-export-preflight" data-export-preflight={preflightState}>
            <strong>
              Pre-Flight Check{" "}
              <small className="hint">
                ({preflightState === "checking" ? "Checking…" : preflightState === "failed" ? "Failed" : preflightState === "review" ? "Review" : "Verified"})
              </small>
            </strong>
            {preflightState === "checking" ? <p className="hint">Checking linked records, tokens, and bundled assets…</p> : null}
            {preflightState === "failed" ? (
              <div className="module-export-warn danger">
                <span>{preflightError || "Pre-flight check failed."}</span>
                <button type="button" className="ghost" onClick={() => setPreflightRetry((n) => n + 1)}>
                  Retry check
                </button>
              </div>
            ) : null}
            {preflightState !== "checking" && preflightState !== "failed" && deps.length > 0 ? (
              <div className="module-export-warn">
                <span>
                  {deps.length} linked campaign record{deps.length === 1 ? "" : "s"} referenced but not selected ({deps.slice(0, 3).map((d) => d.name).join(", ")}
                  {deps.length > 3 ? ` +${deps.length - 3} more` : ""}).
                </span>
                <button type="button" className="ghost" data-action="export-include-deps" onClick={autoIncludeDeps}>
                  + Auto-include {deps.length}
                </button>
              </div>
            ) : null}
            {preflightState !== "checking" && preflightState !== "failed" && unplaced.length > 0 ? (
              <div className="module-export-warn">
                <span>
                  {unplaced.length} encounter{unplaced.length === 1 ? "" : "s"} have unplaced map tokens ({unplaced.slice(0, 2).map((u) => `${u.name} ${u.placed}/${u.wanted}`).join(", ")}).
                </span>
              </div>
            ) : null}
            {preflightState !== "checking" && preflightState !== "failed" && missingAssets.length > 0 ? (
              <div className="module-export-warn danger" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
                <span>{missingAssets[0]}{missingAssets.length > 1 ? ` (+${missingAssets.length - 1} more)` : ""}</span>
                <label style={{ fontSize: 12 }}>
                  <input type="checkbox" checked={allowIncomplete} onChange={(e) => setAllowIncomplete(e.target.checked)} data-export-allow-incomplete="" />{" "}
                  Export anyway with {missingAssets.length} missing asset{missingAssets.length === 1 ? "" : "s"} (omissions will be reported)
                </label>
              </div>
            ) : null}
            {preflightState === "verified" ? (
              <p className="hint module-export-ok">✓ Verified: no missing links or broken assets detected.</p>
            ) : null}
          </div>
        </section>
      </div>

      <section className="module-export-assets" data-export-assets="">
        <header className="module-export-pane-head">
          <strong>Bundled Assets ({assets.length})</strong>
          <span className="hint">Automatically included with exported records &amp; Campaign Book</span>
        </header>
        {assets.length ? (
          <div className="module-export-asset-strip">
            {assets.map((asset) => (
              <div key={`${asset.sourceBook}|${asset.file}`} className="module-export-asset-tile" title={`${asset.name} (${asset.kind})`}>
                <img src={assetSrc(session, asset.file, asset.sourceBook)} alt={asset.name} loading="lazy" />
                <span>{asset.name}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="hint">Select records, add a Campaign Book image, or drop a Cover to preview bundled assets.</p>
        )}
      </section>

      <p className="hint" data-export-audience={forPlayers ? "players" : "gm"} style={{ margin: "4px 0 0" }}>
        {forPlayers
          ? `Player-readable export: ${totalRecords} record${totalRecords === 1 ? "" : "s"}, ${bookIncluded ? bookPages : 0} Campaign Book page${bookIncluded && bookPages === 1 ? "" : "s"}, and ${assets.length} asset${assets.length === 1 ? "" : "s"} will be visible to players.`
          : `GM-only export: ${totalRecords} record${totalRecords === 1 ? "" : "s"}, ${bookIncluded ? bookPages : 0} Campaign Book page${bookIncluded && bookPages === 1 ? "" : "s"}, and ${assets.length} asset${assets.length === 1 ? "" : "s"}.`}
      </p>

      <footer className="module-export-footer">
        <button type="button" className="ghost" data-action="module-export-clear" onClick={clearForm}>
          Clear
        </button>
        <button type="submit" data-action="module-export" disabled={!canExport || exporting || preflightState === "checking" || preflightState === "failed" || (missingAssets.length > 0 && !allowIncomplete)}>
          <Icon name="export" size={15} />{" "}
          {exporting
            ? "Exporting…"
            : `Export .kpack${totalRecords || bookIncluded ? ` (${[bookIncluded ? `${bookPages} pg` : "", totalRecords ? `${totalRecords} rec` : ""].filter(Boolean).join(" + ")})` : ""}`}
        </button>
      </footer>
      {status ? (
        <p className="hint module-export-status" role="status">
          {status}
        </p>
      ) : null}
    </form>
  );
}
