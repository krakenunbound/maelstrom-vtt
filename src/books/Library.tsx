import { useEffect, useRef, useState } from "react";
import { markInlineRolls } from "../ui/InlineRolls";
import { enhanceInlineTables } from "../ui/inlineTables";
import { useReadAloudFrames } from "./readAloud";
import type { BookInfo, LibraryItem, QuickSlot, Session, TableRecord } from "../session/useSession";
import { Icon } from "../ui/icons";
import { linkFrom, SLOT_DRAG, slotDrag } from "../ui/linkDrag";
import { useOpenLink } from "../ui/useOpenLink";
import { linkOfRecordname } from "../../shared/text/formatted.mjs";
import { useWindows } from "../ui/Windows";
import { ShareMenu, StoryTemplate, TableImport, useRecordMenu } from "./RecordEditor";
import { imageWindow } from "../table/imageWindow";
import { spotOf } from "./reader/pictures";
import { useBookWindows } from "./reader/useBookWindows";

// FG's Library for the GM's adventures: each kind in its own tab (Maps,
// Encounters, NPCs, Parcels, Tables), for one adventure or all the active
// ones. A map is seen first (its picture, here, for the GM's eyes only), then
// put on the table or shown to the players as a picture; encounters to the
// combat tracker and the map, NPCs to the tracker, parcels to the party,
// tables rolled.
export type Kind = "map" | "battle" | "npc" | "parcel" | "table" | "story";
const TABS: [Kind, string][] = [
  ["map", "Maps"],
  ["battle", "Encounters"],
  ["npc", "NPCs"],
  ["parcel", "Parcels"],
  ["table", "Tables"],
];
const ALL = "*";

export function LibraryWindow({ session, openMaps }: { session: Session; openMaps: (bytes: Uint8Array, name: string) => Promise<unknown> }) {
  const [modules, setModules] = useState<BookInfo[]>([]);
  const [module, setModule] = useState("");
  const [kind, setKind] = useState<Kind>("map");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [preview, setPreview] = useState<{ book: BookInfo; item: LibraryItem } | null>(null);
  // A click on a row's name opens it in a window of its own (a parcel, an encounter, a creature, a table).
  const { openRecord } = useBookWindows();
  useEffect(() => {
    session
      .bookFetch<{ books: BookInfo[] }>("list")
      .then(({ books }) => {
        // Only the campaign's active adventures (an inactive book's content is off limits).
        const adventures = books.filter((book) => book.adventure && book.active);
        setModules(adventures);
        setModule((current) => current || adventures.find((book) => book.active)?.name || adventures[0]?.name || "");
      })
      .catch(() => setModules([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // All: every active adventure.
  const active = modules;
  const shown = module === ALL ? modules : modules.filter((book) => book.name === module);
  useEffect(() => {
    for (const book of shown) session.libraryAction("list", { module: book.name, kind, search });
    setPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module, kind, search, modules.length]);
  const toTable = async (book: BookInfo, only = "") => {
    setStatus(only ? `Putting ${only} on the table…` : "Opening the maps…");
    try {
      await openMaps(await session.fgMaps(book.name, only), `${book.name}.zip`);
      setStatus(only ? `${only} is on the table (the players see it).` : "The maps are on the table (the scene list switches between them).");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not open the maps.");
    }
  };
  const single = module !== ALL ? shown[0] : null;
  return (
    <div className="library-window">
      <div className="library-head">
        <label>
          Module{" "}
          <select value={module} onChange={(event) => setModule(event.target.value)} aria-label="Library module">
            {modules.length > 1 ? <option value={ALL}>All{active.length ? " active adventures" : " adventures"}</option> : null}
            {modules.map((book) => (
              <option key={book.id} value={book.name}>
                {book.title || book.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" data-action="library-maps" disabled={!single} title={single ? "Put every map of this adventure on the table: pictures, walls, doors, lights, FX and pins" : "Choose one adventure"} onClick={() => single && void toTable(single)}>
          All maps to the table
        </button>
      </div>
      <nav className="library-tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={kind === id} data-library-tab={id} onClick={() => setKind(id)}>
            {label}
          </button>
        ))}
        <input value={search} placeholder="Search" onChange={(event) => setSearch(event.target.value)} aria-label="Library search" />
      </nav>
      {status ? <p className="hint">{status}</p> : null}
      {modules.length === 0 ? <p className="hint empty-state"><b>No adventure is active</b>Make one active in Modules.</p> : null}
      {preview ? (
        <figure className="library-preview" data-library-preview={preview.item.name}>
          <img src={session.bookUrl("picture", preview.book.id, preview.item.file ?? "")} alt={preview.item.name} />
          <figcaption>
            <b>{preview.item.name}</b> <small className="hint">{preview.book.title || preview.book.name} · only you see this</small>
            <span className="library-preview-actions">
              <button type="button" data-action="library-map-open" title="Open it on the table, with its walls, doors, lights and pins (the players see it)" onClick={() => void toTable(preview.book, preview.item.name)}>
                Put on the table
              </button>
              <button type="button" data-action="library-map-show" title="Show the players this picture alone (a tab on their screens)" onClick={() => (session.showImage(preview.book.id, preview.item.file ?? "", preview.item.name), setStatus(`The players see ${preview.item.name} as a picture.`))}>
                Show the players the picture
              </button>
              <button type="button" data-action="library-map-edit" title="Unlock: open it in the image window to edit (only you see it), the same image wherever it is opened" onClick={() => void imageWindow.open?.({ book: preview.book.name, name: preview.item.name }).catch((error: Error) => setStatus(error.message))}>
                Unlock to edit
              </button>
              <button type="button" className="ghost" onClick={() => setPreview(null)}>
                Close
              </button>
            </span>
          </figcaption>
        </figure>
      ) : null}
      <div className="library-list">
        {shown.map((book) => {
          const items = session.library[`${book.name}|${kind}`] ?? [];
          const groups = new Map<string, typeof items>();
          for (const item of items) groups.set(item.category || "", [...(groups.get(item.category || "") ?? []), item]);
          return (
            <section key={book.id} data-library-module={book.name}>
              {module === ALL ? <h4 className="library-module">{book.title || book.name}</h4> : null}
              {[...groups].map(([category, list]) => (
                <div key={category}>
                  {category ? <h5>{category}</h5> : null}
                  {kind === "map" ? (
                    <div className="library-maps">
                      {list.map((item) => (
                        <button key={item.path} type="button" className={preview?.item.path === item.path ? "library-map on" : "library-map"} data-library-item={item.name} data-action="library-map" title={`See ${item.name}`} onClick={() => setPreview({ book, item })}>
                          <img src={session.bookUrl("picture", book.id, item.file ?? "")} alt="" loading="lazy" />
                          <span>
                            {item.name}
                            {item.summary ? <small className="hint"> {item.summary}</small> : null}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    list.map((item) => (
                      <div key={item.path} className="library-row" data-library-item={item.name}>
                        <button type="button" className="library-open" data-action="library-open" title={`Open ${item.name}`} onClick={() => openRecord(book.id, item.path, item.name)}>
                          <b>{item.name}</b>
                          <small className="hint"> {item.npcs ?? item.summary ?? ""}</small>
                        </button>
                        {kind === "battle" ? (
                          <button type="button" data-action="library-battle" title="Onto the combat tracker; on the open map, tokens where the book placed them (hidden)" onClick={() => session.libraryAction("battle", { path: item.path })}>
                            ⚔ Add
                          </button>
                        ) : kind === "npc" ? (
                          <button type="button" data-action="library-npc" title="Onto the combat tracker" onClick={() => session.libraryAction("npc", { path: item.path })}>
                            ⚔ Add
                          </button>
                        ) : kind === "parcel" ? (
                          <button type="button" data-action="library-parcel" title="Into the party sheet's parcel, to hand out" onClick={() => session.libraryAction("parcel", { path: item.path })}>
                            → Party
                          </button>
                        ) : (
                          <button type="button" data-action="library-table" title="Roll it (the result goes to chat)" onClick={() => session.libraryAction("table", { path: item.path })}>
                            🎲 Roll
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              ))}
              {items.length === 0 && module !== ALL ? <p className="hint empty-state">Nothing of this kind in this adventure.</p> : null}
            </section>
          );
        })}
        {module === ALL && shown.every((book) => !(session.library[`${book.name}|${kind}`] ?? []).length) ? <p className="hint empty-state">Nothing of this kind in the active adventures.</p> : null}
      </div>
    </div>
  );
}

// The sidebar's Encounters, Parcels and Tables (FG's Campaign lists): every
// active adventure's, each under the adventure's name, as FG lists an active
// module's records under the module. The same actions as the Library's.
const LABELS: Record<Kind, string> = { map: "Maps", battle: "Encounters", npc: "NPCs", parcel: "Parcels", table: "Tables", story: "Story" };

// The campaign's own records of the kind, above the adventures' (FG lists the
// campaign's first): New makes one (opened to fill in), a row opens it, is
// dragged as a link, and has FG's right-click Duplicate and Delete.
const CAMPAIGN_TYPES: Partial<Record<Kind, string>> = { battle: "battle", parcel: "treasureparcel", table: "table", story: "story" };
const NEW_INPUT: Record<string, (session: Session, name: string) => Promise<TableRecord>> = {
  battle: (session, name) => session.content<TableRecord>("encounter", { action: "create", name }),
  treasureparcel: (session, name) => session.content<TableRecord>("parcel", { action: "create", name }),
  table: (session, name) => session.content<TableRecord>("table-roll", { action: "create", name, dice: "d6", data: { tablerows: { "id-00001": { fromrange: 1, torange: 6, results: { "id-00001": { result: "" } } } } } }),
  story: (session, name) => session.content<TableRecord>("story", { action: "create", name }),
};
function CampaignRecords({
  session,
  type,
  label,
  search,
  customGroup,
  recordGroups,
  groupNames,
  onAssignGroup,
}: {
  session: Session;
  type: string;
  label: string;
  search: string;
  customGroup: string;
  recordGroups: Record<string, string>;
  groupNames: string[];
  onAssignGroup?: (recordId: string, groupName: string) => void;
}) {
  const windows = useWindows();
  const menu = useRecordMenu(session);
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  const wanted = search.trim().toLowerCase();
  const groupOf = (record: TableRecord) => (groupNames.includes(recordGroups[record.id] ?? "") ? recordGroups[record.id] : "");
  const rows = Object.values(session.records)
    .filter((record) => record.type === type && !record.source && (!wanted || record.name.toLowerCase().includes(wanted)))
    .filter((record) => !customGroup || (customGroup === "-" ? !groupOf(record) : groupOf(record) === customGroup))
    .sort((a, b) => String(a.data.chapter ?? "").localeCompare(String(b.data.chapter ?? "")) || (Number(a.data.order) || 0) - (Number(b.data.order) || 0) || a.name.localeCompare(b.name));
  const chapters = new Map<string, TableRecord[]>();
  for (const record of rows) chapters.set(String(record.data.chapter ?? ""), [...(chapters.get(String(record.data.chapter ?? "")) ?? []), record]);
  const made = (record: TableRecord) => {
    if (customGroup && customGroup !== "-" && onAssignGroup) onAssignGroup(record.id, customGroup);
    menu.actions.open(record.id, record.name);
  };
  return (
    <section data-records-book={customGroup && customGroup !== "-" ? customGroup : "Campaign"} data-campaign-list={type}>
      <h4>{customGroup === "-" ? "Campaign (Uncategorized)" : customGroup ? customGroup : "Campaign"}</h4>
      <form
        className="records-new cc-inline"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          void NEW_INPUT[type](session, name.trim())
            .then((record) => {
              setName("");
              made(record);
            })
            .catch((error) => setStatus(error instanceof Error ? error.message : "Could not make that."));
        }}
      >
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder={`New ${label.replace(/s$/, "").toLowerCase()}`} aria-label={`New ${label.replace(/s$/, "").toLowerCase()} name`} />
        <button type="submit" data-action="campaign-new" disabled={!name.trim()} title={`Make a new ${label.replace(/s$/, "").toLowerCase()}${customGroup && customGroup !== "-" ? ` in ${customGroup}` : ""}`}>
          <Icon name="plus" size={15} /> New
        </button>
      </form>
      {type === "table" ? <TableImport session={session} onMade={made} /> : null}
      {type === "story" ? <StoryTemplate session={session} onMade={made} /> : null}
      {status ? <p className="hint" role="status">{status}</p> : null}
      {rows.length === 0 ? <p className="hint">{customGroup && customGroup !== "-" ? `No ${label.toLowerCase()} in ${customGroup} yet.` : "None of the campaign's own yet."}</p> : null}
      {[...chapters].map(([chapter, list]) => (
        <div key={chapter}>
          {chapter ? <h5 className="records-category">{chapter}</h5> : null}
          {list.map((record) => {
            const drag = slotDrag({ kind: "record", record: record.id, label: record.name });
            const grp = groupOf(record);
            return (
              <div key={record.id} className="records-row" data-record-row={record.id} onContextMenu={(event) => menu.show(event, record)}>
                <span className="records-drag-icon" role="button" tabIndex={-1} title={`Drag ${record.name} anywhere or click to open`} onClick={() => windows.open("record", record.name, record.id)} {...drag}>
                  <Icon name={type === "table" ? "table" : type === "battle" ? "encounter" : type === "treasureparcel" ? "coins" : type === "story" ? "scroll" : "bookmark"} size={13} />
                </span>
                <button type="button" className="records-name" title={`Open ${record.name} (right-click: Duplicate, Delete)`} onClick={() => windows.open("record", record.name, record.id)} {...drag}>
                  <span className="records-title">{record.name}</span>
                </button>
                <span className="records-source" title={grp || "Campaign"}>{grp || "Campaign"}</span>
                <ShareMenu session={session} record={record} />
                {type === "table" ? (
                  <button
                    type="button"
                    data-action="campaign-table-roll"
                    title="Roll this table"
                    onClick={() =>
                      void session
                        .content<{ generated?: { id: string; name: string } }>("table-roll", { action: "roll", id: record.id })
                        .then((res) => {
                          if (res?.generated?.id) windows.open("record", res.generated.name, res.generated.id);
                        })
                        .catch(() => undefined)
                    }
                  >
                    🎲 Roll
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ))}
      {menu.element}
    </section>
  );
}

export function AdventureList({ session, kind, onStory }: { session: Session; kind: Kind; onStory?: (path: string, name: string) => void }) {
  const windows = useWindows();
  // A click on its name opens it (FG's list: a parcel, an encounter, a creature, a table in a window of its own).
  const { openRecord } = useBookWindows();
  const [modules, setModules] = useState<BookInfo[] | null>(null);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [manageGroups, setManageGroups] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const gm = session.role === "dm";
  const groupKey = CAMPAIGN_TYPES[kind] ?? kind;
  const groupNames = (session.options.groupNames ?? {})[groupKey] ?? [];
  const recordGroups = session.options.recordGroups ?? {};
  const setGroups = (names: string[], moves: Record<string, string | null> = {}) => {
    const nextGroups = { ...recordGroups };
    for (const [id, name] of Object.entries(moves)) {
      if (name) nextGroups[id] = name;
      else delete nextGroups[id];
    }
    session.setTableOptions({ groupNames: { ...(session.options.groupNames ?? {}), [groupKey]: names }, recordGroups: nextGroups } as never);
  };
  const customGroupWanted = groupFilter.startsWith("group:") ? groupFilter.slice(6) : groupFilter === "uncat" ? "-" : "";
  const campaignType = CAMPAIGN_TYPES[kind];
  const campaignCount = campaignType ? Object.values(session.records).filter((r) => r.type === campaignType && !r.source).length : 0;
  const customGroupCounts = new Map<string, number>();
  if (campaignType) {
    for (const r of Object.values(session.records)) {
      if (r.type !== campaignType || r.source) continue;
      const g = recordGroups[r.id];
      if (g && groupNames.includes(g)) customGroupCounts.set(g, (customGroupCounts.get(g) ?? 0) + 1);
    }
  }
  type ParcelProposal = {
    key: string;
    name: string;
    description: string;
    coinlist: Record<string, { description: string; amount: number | string }>;
    itemlist: Record<string, Record<string, unknown>>;
    summary: string;
    tables?: { name: string; dice: string; rows: { fromrange: number; torange: number; result: string }[] }[];
  };
  const [scanBusy, setScanBusy] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const [scanResults, setScanResults] = useState<{ scannedStories: number; proposals: ParcelProposal[] } | null>(null);
  const [scanPicked, setScanPicked] = useState<Record<string, boolean>>({});
  const shelfKey = `${session.bookShelf.active.join("|")}@${session.contentAt}`;
  useEffect(() => {
    session
      .bookFetch<{ books: BookInfo[] }>("list")
      // Every active module's (a rulebook's tables and creatures too, as FG's lists: the DMG's 100 gp Gemstones);
      // the story only from adventures.
      .then(({ books }) =>
        setModules(
          books
            .filter((book) => book.active && !/^Maelstrom VTT\s+[—-]/i.test(book.title || book.name) && (kind !== "story" || book.adventure))
            .sort((a, b) => (a.title || a.name).localeCompare(b.title || b.name)),
        ),
      )
      .catch(() => setModules([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, shelfKey]);
  useEffect(() => {
    for (const book of modules ?? []) session.libraryAction("list", { module: book.name, kind, search });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modules, kind, search]);
  const label = LABELS[kind];
  const shownModules = (modules ?? []).filter((book) => !groupFilter || groupFilter === `book:${book.name}`);
  const showCampaign = Boolean(CAMPAIGN_TYPES[kind]) && (!groupFilter || groupFilter === "campaign" || groupFilter === "uncat" || groupFilter.startsWith("group:"));
  const scanStoryParcels = async () => {
    setScanBusy(true);
    setScanStatus("");
    try {
      const targetModule = groupFilter === "campaign" ? "campaign" : groupFilter.startsWith("book:") ? groupFilter.slice(5) : "";
      const res = await session.content<{ scannedStories: number; proposals: ParcelProposal[] }>("parcel", {
        action: "scan-story",
        module: targetModule,
        modules: (modules ?? []).map((b) => b.name),
      });
      setScanResults(res);
      setScanPicked(Object.fromEntries((res.proposals ?? []).map((p) => [p.key, true])));
      if (!res.proposals?.length) setScanStatus(`Scanned ${res.scannedStories} story entries — no prose treasure found.`);
    } catch (err) {
      setScanStatus(err instanceof Error ? err.message : "Could not scan story entries.");
    } finally {
      setScanBusy(false);
    }
  };
  const createScannedParcels = async () => {
    if (!scanResults) return;
    const chosen = scanResults.proposals.filter((p) => scanPicked[p.key]);
    if (!chosen.length) return;
    setScanBusy(true);
    setScanStatus("");
    try {
      const res = await session.content<{ createdParcels: { id: string; name: string }[]; createdTables: { id: string; name: string }[] }>("parcel", {
        action: "create-batch",
        parcels: chosen,
      });
      const pCount = res.createdParcels?.length ?? 0;
      const tCount = res.createdTables?.length ?? 0;
      setScanStatus(`Created ${pCount} parcel${pCount === 1 ? "" : "s"}${tCount ? ` and ${tCount} loot table${tCount === 1 ? "" : "s"}` : ""} in Campaign.`);
      setScanResults(null);
    } catch (err) {
      setScanStatus(err instanceof Error ? err.message : "Could not create parcels.");
    } finally {
      setScanBusy(false);
    }
  };
  const chosenCount = scanResults ? scanResults.proposals.filter((p) => scanPicked[p.key]).length : 0;
  return (
    <div className="records-window single adventure-list" data-adventure-list={kind}>
      <section className="records-main">
        <div className="records-top">
          <div className="records-group-bar">
            <label className="records-group-label" htmlFor={`adv-grp-${kind}`}>
              Group
            </label>
            <select id={`adv-grp-${kind}`} aria-label="Group" data-filter="book" value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)}>
              <option value="">(All)</option>
              {CAMPAIGN_TYPES[kind] ? <option value="uncat">(Uncategorized)</option> : null}
              {CAMPAIGN_TYPES[kind] ? <option value="campaign">Campaign ({campaignCount})</option> : null}
              {(modules ?? []).map((book) => (
                <option key={`book:${book.name}`} value={`book:${book.name}`}>
                  {book.title || book.name} ({(session.library[`${book.name}|${kind}`] ?? []).length})
                </option>
              ))}
              {groupNames.length > 0 ? (
                <optgroup label="Custom Groups">
                  {groupNames.map((name) => (
                    <option key={`group:${name}`} value={`group:${name}`}>
                      {name} ({customGroupCounts.get(name) ?? 0})
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            {gm && CAMPAIGN_TYPES[kind] ? (
              <button
                type="button"
                className={manageGroups ? "on" : "ghost"}
                aria-pressed={manageGroups}
                data-action="adv-manage-groups"
                title="Create, rename, or delete custom groups (drop campaign rows onto a group to move them)"
                aria-label="Manage groups"
                onClick={() => setManageGroups(!manageGroups)}
              >
                <Icon name="pen" size={14} />
              </button>
            ) : null}
            {kind === "parcel" ? (
              <button
                type="button"
                className="ghost"
                data-action="scan-story-parcels"
                disabled={scanBusy}
                title="Scan prose story entries in the selected adventure (or all active adventures) to extract coins, gems, magic items, and loot lists into treasure parcels"
                onClick={() => void scanStoryParcels()}
              >
                <Icon name="sparkle" size={14} /> {scanBusy ? "Scanning…" : "Scan story for parcels"}
              </button>
            ) : null}
          </div>
          {gm && CAMPAIGN_TYPES[kind] && manageGroups ? (
            <div className="records-groups cc-inline" aria-label="Groups">
              {groupNames.map((name) => (
                <span
                  key={name}
                  className={customGroupWanted === name ? "records-group-chip on" : "records-group-chip"}
                  data-group={name}
                  title={`${name}: click to filter, double-click to rename, or drop a campaign item here`}
                  onClick={() => renamingGroup !== name && setGroupFilter(customGroupWanted === name ? "" : `group:${name}`)}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    setRenamingGroup(name);
                    setRenameDraft(name);
                  }}
                  onDragOver={(event) => {
                    if ([...event.dataTransfer.types].includes(SLOT_DRAG)) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    const link = linkFrom(event);
                    if (link?.kind !== "record" || !link.record || !session.records[link.record]) return;
                    event.preventDefault();
                    setGroups(groupNames, { [link.record]: name });
                  }}
                >
                  {renamingGroup === name ? (
                    <input
                      autoFocus
                      value={renameDraft}
                      aria-label={`Rename group ${name}`}
                      style={{ width: "10em" }}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => {
                        const next = renameDraft.trim().slice(0, 40);
                        setRenamingGroup(null);
                        if (!next || next === name || groupNames.includes(next)) return;
                        const renamedNames = groupNames.map((g) => (g === name ? next : g));
                        const moves = Object.fromEntries(Object.entries(recordGroups).filter(([, g]) => g === name).map(([id]) => [id, next]));
                        setGroups(renamedNames, moves);
                        if (customGroupWanted === name) setGroupFilter(`group:${next}`);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                        if (e.key === "Escape") setRenamingGroup(null);
                      }}
                    />
                  ) : (
                    name
                  )}
                  <button
                    type="button"
                    className="ghost"
                    aria-label={`Rename group ${name}`}
                    title="Rename group"
                    onClick={(event) => {
                      event.stopPropagation();
                      setRenamingGroup(name);
                      setRenameDraft(name);
                    }}
                  >
                    <Icon name="pen" size={11} />
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    aria-label={`Remove the group ${name}`}
                    title="Remove group (its records become uncategorized)"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (customGroupWanted === name) setGroupFilter("");
                      setGroups(groupNames.filter((item) => item !== name), Object.fromEntries(Object.entries(recordGroups).filter(([, group]) => group === name).map(([id]) => [id, null])));
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const next = newGroup.trim().slice(0, 40);
                  if (next && !groupNames.includes(next)) {
                    setGroups([...groupNames, next]);
                    setGroupFilter(`group:${next}`);
                  }
                  setNewGroup("");
                }}
              >
                <input value={newGroup} onChange={(event) => setNewGroup(event.target.value)} placeholder="New group" aria-label="New group" />
                <button type="submit" disabled={!newGroup.trim()} data-action="adv-new-group">
                  + Group
                </button>
              </form>
            </div>
          ) : null}
        </div>
        {scanStatus ? (
          <p className="hint" role="status" style={{ margin: "6px 10px 2px" }}>
            {scanStatus}
          </p>
        ) : null}
        {kind === "parcel" && scanResults && scanResults.proposals.length > 0 ? (
          <section className="parcel-scan-review" data-parcel-scan style={{ margin: "6px 10px", padding: "10px", border: "1px solid var(--brass-dim)", borderRadius: "6px", background: "var(--panel-2)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
              <strong>
                Found {scanResults.proposals.length} parcel{scanResults.proposals.length === 1 ? "" : "s"} across {scanResults.scannedStories} story entries
              </strong>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <button type="button" className="ghost" onClick={() => setScanPicked(Object.fromEntries(scanResults.proposals.map((p) => [p.key, true])))}>
                  Select all
                </button>
                <button type="button" className="ghost" onClick={() => setScanPicked({})}>
                  Clear
                </button>
                <button type="button" disabled={scanBusy || chosenCount === 0} data-action="create-scanned-parcels" onClick={() => void createScannedParcels()}>
                  Create {chosenCount} parcel{chosenCount === 1 ? "" : "s"}
                </button>
                <button type="button" className="ghost" onClick={() => setScanResults(null)}>
                  Close
                </button>
              </div>
            </div>
            <div style={{ maxHeight: "240px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "4px" }}>
              {scanResults.proposals.map((p) => (
                <label key={p.key} style={{ display: "flex", alignItems: "flex-start", gap: "8px", padding: "4px 6px", borderRadius: "4px", background: "var(--panel)", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={Boolean(scanPicked[p.key])}
                    onChange={(e) => setScanPicked((cur) => ({ ...cur, [p.key]: e.target.checked }))}
                    style={{ marginTop: "3px" }}
                  />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <b style={{ display: "block" }}>
                      {p.name}
                      {p.tables?.length ? <small style={{ marginLeft: "6px", color: "var(--brass)" }}>+{p.tables.length} table</small> : null}
                    </b>
                    <small className="hint" style={{ display: "block" }}>{p.summary}</small>
                  </span>
                </label>
              ))}
            </div>
          </section>
        ) : null}
        <div className="records-head">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" aria-label={`Search ${label}`} />
        </div>
        <div className="records-list">
          {showCampaign ? (
            <CampaignRecords
              session={session}
              type={CAMPAIGN_TYPES[kind]!}
              label={label}
              search={search}
              customGroup={customGroupWanted}
              recordGroups={recordGroups}
              groupNames={groupNames}
              onAssignGroup={(recordId, groupName) => setGroups(groupNames, { [recordId]: groupName })}
            />
          ) : null}
          {modules && modules.length === 0 ? <p className="hint empty-state"><b>{kind === "story" ? "No adventure is active" : "No module is active"}</b>Tick one under Modules.</p> : null}
          {shownModules.map((book) => {
            const items = session.library[`${book.name}|${kind}`] ?? [];
            const groups = new Map<string, typeof items>();
            for (const item of items) groups.set(item.category || "", [...(groups.get(item.category || "") ?? []), item]);
            return (
              <section key={book.id} data-records-book={book.name}>
                <h4>{book.title || book.name}</h4>
                {items.length === 0 ? <p className="hint empty-state">No {label.toLowerCase()}{search ? " by that name" : " in this adventure"}.</p> : null}
                {[...groups].map(([category, list]) => (
                  <div key={category}>
                    {category ? <h5 className="records-category">{category}</h5> : null}
                    {list.map((item) => {
                      const bookLabel = (book.title || book.name).replace(/^Pathfinder\s+RPG\s*-\s*/i, "").replace(/^Pathfinder\s+/i, "PF ");
                      const itemIcon = kind === "table" ? "table" : kind === "battle" ? "encounter" : kind === "parcel" ? "coins" : kind === "story" ? "scroll" : kind === "npc" ? "skull" : "bookmark";
                      const drag = slotDrag({ kind: "record", record: `${book.id}|${item.path}`, label: item.name });
                      return (
                      <div key={item.path} className="records-row library-row" data-library-item={item.name}>
                        <span
                          className="records-drag-icon"
                          role="button"
                          tabIndex={-1}
                          title={`Drag ${item.name} anywhere or click to open`}
                          onClick={() => (kind === "story" ? onStory?.(item.path, item.name) : openRecord(book.id, item.path, item.name))}
                          {...drag}
                        >
                          <Icon name={itemIcon} size={13} />
                        </span>
                        {kind === "story" ? (
                          <button type="button" className="records-name" data-action="library-story" title={`Read ${item.name}`} onClick={() => onStory?.(item.path, item.name)} {...drag}>
                            <span className="records-title">{item.name}</span>
                          </button>
                        ) : (
                          <button type="button" className="records-name" data-action="library-open" title={`Open ${item.name}`} onClick={() => openRecord(book.id, item.path, item.name)} {...drag}>
                            <span className="records-title">{item.name}</span>
                            {item.npcs || item.summary ? <span className="records-meta">{item.npcs ?? item.summary}</span> : null}
                          </button>
                        )}
                        <span className="records-source" title={book.title || book.name}>{bookLabel}</span>
                        {kind === "story" ? null : kind === "battle" && item.random ? (
                          // FG's random encounter: Generate makes an encounter of it, every count rolled now.
                          <button type="button" data-action="library-generate" title="Generate an encounter: every count rolled now ($PC the party's size), opened to run" onClick={() => void session.content<{ id: string; name: string }>("encounter", { action: "generate", path: item.path }).then((made) => windows.open("record", made.name, made.id)).catch(() => undefined)}>
                            🎲 Generate
                          </button>
                        ) : kind === "battle" ? (
                          <button type="button" data-action="library-battle" title="Onto the combat tracker; on the open map, tokens where the book placed them (hidden)" onClick={() => session.libraryAction("battle", { path: item.path })}>
                            ⚔ Add
                          </button>
                        ) : kind === "npc" ? (
                          <button type="button" data-action="library-npc" title="Onto the combat tracker" onClick={() => session.libraryAction("npc", { path: item.path })}>
                            ⚔ Add
                          </button>
                        ) : kind === "parcel" ? (
                          <button type="button" data-action="library-parcel" title="Into the party sheet's parcel, to hand out" onClick={() => session.libraryAction("parcel", { path: item.path })}>
                            → Party
                          </button>
                        ) : (
                          <button type="button" data-action="library-table" title="Roll it (the result goes to chat)" onClick={() => session.libraryAction("table", { path: item.path })}>
                            🎲 Roll
                          </button>
                        )}
                      </div>
                      );
                    })}
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// One story entry (FG's story record), read by the GM: its text from the module.
export function StoryWindow({ session, path: opened }: { session: Session; path: string }) {
  // The entry shown: the one it opened with, then wherever its arrows step to.
  const [path, setPath] = useState(opened);
  const module = path.split("@").slice(1).join("@");
  useEffect(() => {
    session.libraryAction("story", { module, path });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  const entry = session.library[`${module}|story:${path}`]?.[0];
  // Its boxed text, read aloud by the GM.
  const storyText = useRef<HTMLDivElement>(null);
  useReadAloudFrames(storyText, [entry?.html], entry?.name);
  // Its dice as roll chips, and dice-headed HTML tables as one-click Rollable Tables.
  useEffect(() => {
    markInlineRolls(storyText.current);
    enhanceInlineTables(storyText.current, {
      session,
      pageName: entry?.name,
      onOpen: (id, name) => windows.open("record", name, id),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.html, entry?.name]);
  const windows = useWindows();
  const [status, setStatus] = useState("");
  // The window's title follows the entry it shows (including when stepping back to the opened entry).
  useEffect(() => {
    if (entry?.name) windows.setTitle(`story:${opened}`, entry.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.name]);
  // Its links, as a book page's: a page (here or in another book), a picture or map, a record (the battle, the treasure).
  const { openBook, openPicture, openRecord, openItems, openSpells } = useBookWindows();
  const openLink = useOpenLink(session);
  const follow = (event: React.MouseEvent) => {
    const link = (event.target as HTMLElement).closest("a.book-link") as HTMLAnchorElement | null;
    if (!link || link.classList.contains("sound")) return;
    event.preventDefault();
    if (link.classList.contains("url")) {
      if (/^https?:\/\//i.test(link.href)) window.open(link.href, "_blank", "noopener,noreferrer");
      return;
    }
    const target = link.dataset;
    // A Maelstrom link in the words: what it links to opens.
    const dropped = target.kraken ? (linkOfRecordname(target.kraken) as QuickSlot | null) : null;
    if (dropped) openLink(dropped);
    else if (target.items) openItems(target.items);
    else if (target.spells) openSpells(target.spells);
    else if (target.page && target.book) openBook(target.book, target.book, target.page);
    else if (target.file && target.book) openPicture({ book: target.book, file: target.file, name: target.name || link.textContent || "Picture" }, spotOf(target.at));
    else if (target.record && target.book) openRecord(target.book, target.record, target.name || link.textContent || "Record");
  };
  const step = (to: { path: string } | null | undefined) => {
    if (!to) return;
    setStatus("");
    setPath(to.path);
  };
  // The entry as the campaign's own story record, to change and share (the adventure's stays as it is).
  const copy = () =>
    session
      .content<TableRecord>("story", { action: "copy", path })
      .then((record) => windows.open("record", record.name, record.id))
      .catch((error) => setStatus(error instanceof Error ? error.message : "Could not copy that."));
  return (
    <div className="record-window story-window" data-story={path}>
      {entry ? (
        <>
          <button type="button" className="story-copy" data-action="story-copy" title="Copy it into the campaign's story, to change it and share it with the players" onClick={() => void copy()}>
            <Icon name="import" size={15} /> Copy to campaign
          </button>
          {status ? <p className="hint" role="status">{status}</p> : null}
          <h3>{entry.name}</h3>
          {entry.category ? <p className="hint">{entry.category}</p> : null}
          <div className="book-text" ref={storyText} onClick={follow} dangerouslySetInnerHTML={{ __html: entry.html ?? "" }} />
          <nav className="book-turn story-turn">
            <button type="button" data-action="story-prev" disabled={!entry.prev} aria-label="Previous entry" onClick={() => step(entry.prev)}>
              ‹ {entry.prev?.name ?? ""}
            </button>
            <button type="button" data-action="story-next" disabled={!entry.next} aria-label="Next entry" onClick={() => step(entry.next)}>
              {entry.next?.name ?? ""} ›
            </button>
          </nav>
        </>
      ) : (
        <p className="hint">Reading…</p>
      )}
    </div>
  );
}
