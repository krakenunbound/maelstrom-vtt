import { categoryOf, categoryOrder } from "../../shared/records/categorize.mjs";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { castsSpell as castsBy, spellCasters } from "../../shared/rulesets/summary.mjs";
import { useEffect, useMemo, useState } from "react";
import type { BookInfo, Session, TableRecord } from "../session/useSession";
import { Icon } from "../ui/icons";
import { linkFrom, SLOT_DRAG, slotDrag } from "../ui/linkDrag";
import { openUnlocked, ShareMenu, useRecordMenu } from "./RecordEditor";
import { GM } from "../ui/gmTitle";
import { NOT_LISTED, listOf, LISTS, plainField, FIELD_FILTERS, shared, crValue, PAGE_SIZE, listIcon, listLabel, recordMeta, shortBookLabel, recordFor } from "./records/catalog";
import { isJsonFile, FoundryImportButton, NpcImport, ItemImport, RaceImport } from "./records/Imports";
import { ItemForge } from "./records/ItemForge";

export { listOf, listLabel, sidebarLists } from "./records/catalog";
export { BookRecordWindow, RecordWindow } from "./records/RecordWindow";
export { FormattedText } from "./records/FormattedText";

export function RecordsWindow({ session, onOpen, only: asked }: { session: Session; onOpen: (record: TableRecord) => void; only?: string }) {
  // "item|Armor & Shields": a list opened on one of its types (a book's equipment table).
  // "spell||Cleric": the Spells list for one class.
  const [only, startType = "", startClass = ""] = asked?.includes("|") ? asked.split("|") : [asked];
  const gm = session.role === "dm";
  const all = useMemo(() => Object.values(session.records).filter((record) => !NOT_LISTED.has(record.type)), [session.records]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const record of all) map.set(listOf(record), (map.get(listOf(record)) ?? 0) + 1);
    return map;
  }, [all]);
  const lists = [...LISTS.filter((item) => counts.has(item.id)).map((item) => item.id), ...[...counts.keys()].filter((id) => !LISTS.some((item) => item.id === id)).sort()];
  const [chosen, setChosen] = useState("");
  const list = only ?? (lists.includes(chosen) ? chosen : lists[0] ?? "");
  const [search, setSearch] = useState("");
  const [sharedOnly, setSharedOnly] = useState(false);
  const [status, setStatus] = useState("");
  const [newName, setNewName] = useState("");
  const wanted = search.trim().toLowerCase();
  // View / sort mode: clean A-Z ("letter") by default across all rulesets, with one-click By CR, By Level, By Type, By Book.
  const [viewMode, setViewMode] = useState<"letter" | "type" | "cr" | "level" | "book" | "group">("letter");
  // Unified top Group filter: "" = All, "uncat" = Uncategorized campaign records, "book:<name>", or "group:<name>".
  const [groupFilter, setGroupFilter] = useState("");
  const [manageGroups, setManageGroups] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  const [typeWanted, setTypeWanted] = useState(startType);
  // Spells: by school, and by the class that casts them.
  const [schoolWanted, setSchoolWanted] = useState("");
  const [classWanted, setClassWanted] = useState(startClass);
  const [fieldWanted, setFieldWanted] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);

  // Another list: its own types and books, so the filters start again.
  useEffect(() => {
    setTypeWanted(startType);
    setGroupFilter("");
    setSchoolWanted("");
    setFieldWanted({});
    setClassWanted(startClass);
    setViewMode("letter");
    setPage(1);
  }, [list, startType, startClass]);

  const inList = useMemo(() => all.filter((record) => listOf(record) === list).map((record) => ({ record, ...categoryOf(record), book: record.source || "Campaign" })), [all, list]);
  const typed = inList.some((row) => ["item", "npc", "spell", "spelldesc"].includes(row.record.type));
  const spells = inList.some((row) => row.record.type === "spell" || row.record.type === "spelldesc");
  const hasCr = list === "npc" && inList.some((row) => plainField("cr")((row.record.data ?? {}) as Record<string, unknown>) !== "");

  // Which classes cast a spell: as the campaign's game declares it (its manifest's spells.casters).
  const game = rulesetFor(session.ruleset ?? "");
  const spellClasses = (record: TableRecord) => spellCasters(game, record);
  const castsSpell = (name: string, record: TableRecord) => castsBy(game, name, record);
  // A player sees the spells their own characters' classes cast, and none if they cast none.
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const myClasses = useMemo(
    () => (gm ? [] : session.roster.filter((entry) => entry.owner === me).flatMap((entry) => entry.classes.split(/\s*\/\s*/).map((name) => name.replace(/\d+/g, "").trim()).filter(Boolean))),
    [gm, session.roster, me],
  );
  const mine = (record: TableRecord) => gm || myClasses.some((name) => castsSpell(name, record));
  const schoolNames = useMemo(() => (spells ? [...new Set(inList.map((row) => row.sub).filter(Boolean))].sort() : []), [inList, spells]);
  const classNames = useMemo(() => (spells ? [...new Set(inList.filter((row) => mine(row.record)).flatMap((row) => spellClasses(row.record)))].sort() : []), [inList, spells, myClasses]);
  const groupNames = (session.options.groupNames ?? {})[list] ?? [];
  const recordGroups = session.options.recordGroups ?? {};
  const groupOf = (record: TableRecord) => (groupNames.includes(recordGroups[record.id] ?? "") ? recordGroups[record.id] : "");
  const setGroups = (names: string[], moves: Record<string, string | null> = {}) => {
    const nextGroups = { ...recordGroups };
    for (const [id, name] of Object.entries(moves)) {
      if (name) nextGroups[id] = name;
      else delete nextGroups[id];
    }
    session.setTableOptions({ groupNames: { ...(session.options.groupNames ?? {}), [list]: names }, recordGroups: nextGroups } as never);
  };

  const bookWanted = groupFilter.startsWith("book:") ? groupFilter.slice(5) : "";
  const customGroupWanted = groupFilter.startsWith("group:") ? groupFilter.slice(6) : groupFilter === "uncat" ? "-" : "";

  const [activeBooks, setActiveBooks] = useState<string[]>([]);
  const shelfKey = `${session.bookShelf.active.join("|")}/${session.bookShelf.shared.join("|")}@${session.contentAt}`;
  useEffect(() => {
    let alive = true;
    session
      .bookFetch<{ books: BookInfo[] }>("list")
      .then(({ books }) => {
        if (!alive) return;
        const loaded = books
          .filter((book) => (gm ? book.active : book.shared))
          .filter((book) => !/^Maelstrom VTT\s+[—-]/i.test(book.title || book.name))
          .map((book) => book.title || book.name)
          .filter(Boolean);
        setActiveBooks(loaded);
      })
      .catch(() => {
        if (alive) setActiveBooks([]);
      });
    return () => {
      alive = false;
    };
  }, [session.bookFetch, gm, shelfKey]);

  const typeCounts = useMemo(() => {
    const countsMap = new Map<string, number>();
    for (const row of inList) if (row.category && (!bookWanted || row.book === bookWanted)) countsMap.set(row.category, (countsMap.get(row.category) ?? 0) + 1);
    return [...countsMap].sort((a, b) => categoryOrder(a[0], b[0]));
  }, [inList, bookWanted]);
  const bookCounts = useMemo(() => {
    const countsMap = new Map<string, number>();
    for (const row of inList) countsMap.set(row.book, (countsMap.get(row.book) ?? 0) + 1);
    return countsMap;
  }, [inList]);
  const bookNames = useMemo(() => {
    const names = new Set<string>(inList.map((row) => row.book));
    if (gm) names.add("Campaign");
    for (const title of activeBooks) names.add(title);
    return [...names].sort((a, b) => (a === "Campaign" ? -1 : b === "Campaign" ? 1 : a.localeCompare(b)));
  }, [inList, activeBooks, gm]);

  // The record-field filters this list has (two values or more among its records).
  const fieldFilters = (FIELD_FILTERS[list] ?? [])
    .map((filter) => ({ filter, values: [...new Set(inList.map((row) => filter.value((row.record.data ?? {}) as Record<string, unknown>)).filter(Boolean))].sort(filter.order ?? ((a, b) => a.localeCompare(b))) }))
    .filter((item) => item.values.length > 1);

  const picked = useMemo(() => {
    return inList
      .filter((row) => !customGroupWanted || (customGroupWanted === "-" ? !groupOf(row.record) && !row.record.source : groupOf(row.record) === customGroupWanted))
      .filter((row) => fieldFilters.every(({ filter }) => !fieldWanted[filter.key] || filter.value((row.record.data ?? {}) as Record<string, unknown>) === fieldWanted[filter.key]))
      .filter((row) => (!wanted || row.record.name.toLowerCase().includes(wanted) || row.book.toLowerCase().includes(wanted)) && (!sharedOnly || shared(row.record)) && (!typeWanted || row.category === typeWanted) && (!bookWanted || row.book === bookWanted))
      .filter((row) => !spells || ((!schoolWanted || row.sub === schoolWanted) && (!classWanted || castsSpell(classWanted, row.record) || spellClasses(row.record).includes(classWanted)) && mine(row.record)))
      .sort((a, b) => {
        if (viewMode === "cr") {
          const ca = crValue(plainField("cr")((a.record.data ?? {}) as Record<string, unknown>));
          const cb = crValue(plainField("cr")((b.record.data ?? {}) as Record<string, unknown>));
          if (ca !== cb) return ca - cb;
        } else if (viewMode === "level") {
          const la = categoryOrder(a.category, b.category);
          if (la !== 0) return la;
        } else if (viewMode === "type") {
          const ct = categoryOrder(a.category || a.book, b.category || b.book);
          if (ct !== 0) return ct;
        } else if (viewMode === "book") {
          const cb = a.book === b.book ? 0 : a.book === "Campaign" ? -1 : b.book === "Campaign" ? 1 : a.book.localeCompare(b.book);
          if (cb !== 0) return cb;
        }
        return a.record.name.localeCompare(b.record.name);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inList, customGroupWanted, fieldWanted, wanted, sharedOnly, typeWanted, bookWanted, spells, schoolWanted, classWanted, viewMode, recordGroups, groupNames]);

  const totalPages = Math.max(1, Math.ceil(picked.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  useEffect(() => {
    setPage(1);
  }, [wanted, groupFilter, typeWanted, schoolWanted, classWanted, fieldWanted, sharedOnly, viewMode]);

  const pageSlice = picked.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // Build display sections from the current page slice.
  const sections = useMemo(() => {
    if (viewMode === "letter") {
      return [{ head: "", items: pageSlice }];
    }
    const map = new Map<string, typeof pageSlice>();
    for (const row of pageSlice) {
      let head = "";
      if (viewMode === "cr") {
        const cr = plainField("cr")((row.record.data ?? {}) as Record<string, unknown>);
        head = cr ? `CR ${cr}` : "No CR";
      } else if (viewMode === "level" || viewMode === "type") {
        head = row.category || row.book;
      } else if (viewMode === "group") {
        head = groupOf(row.record) || "Uncategorized";
      } else {
        head = row.book;
      }
      let bucket = map.get(head);
      if (!bucket) map.set(head, (bucket = []));
      bucket.push(row);
    }
    return [...map.entries()].map(([head, items]) => ({ head, items }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageSlice, viewMode, recordGroups, groupNames]);

  const recordMenu = useRecordMenu(session);
  const iconName = listIcon(list);

  // A Foundry export made the campaign's record (a story, an item, an NPC, a 5E character), then opened.
  const importFoundry = (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      setStatus(`${file.name}: too big (8 MB at most).`);
      return;
    }
    void file.text().then((text) =>
      session
        .content<TableRecord & { kind?: string; problems?: string[] }>("foundry-import", { text })
        .then((made) => {
          setStatus(`${file.name}: ${made.name} made (${made.kind ?? made.type}).${made.problems?.length ? ` ${made.problems.join(" ")}` : ""}`);
          if (made.id) onOpen(made);
        })
        .catch((error: unknown) => setStatus(`${file.name}: ${error instanceof Error ? error.message : String(error)}`)),
    );
  };

  return (
    <div className={only ? "records-window single" : "records-window"} data-window="records" data-records-only={only}>
      {only ? null : <nav className="records-lists" aria-label="Lists">
        {lists.length === 0 ? <p className="hint">{gm ? "Nothing yet: make a book active (Modules) or add NPCs and items." : GM("The GM has shared nothing yet.")}</p> : null}
        {lists.map((id) => (
          <button key={id} type="button" className={id === list ? "on" : ""} aria-pressed={id === list} data-records-list={id} onClick={() => setChosen(id)}>
            {listLabel(id)} <small>{counts.get(id)}</small>
          </button>
        ))}
      </nav>}
      <section className="records-main">
        {/* TOP: Index mode buttons (By Letter, By CR/Level, By Type, By Book) + unified Group filter */}
        <div className="records-top">
          <div className="records-modes" role="toolbar" aria-label="Sort and group mode">
            <button type="button" className={viewMode === "letter" ? "on" : "ghost"} aria-pressed={viewMode === "letter"} data-records-mode="letter" title="Clean alphabetical A–Z list" onClick={() => setViewMode("letter")}>
              By Letter
            </button>
            {hasCr ? (
              <button type="button" className={viewMode === "cr" ? "on" : "ghost"} aria-pressed={viewMode === "cr"} data-records-mode="cr" title="Sort and group by Challenge Rating" onClick={() => setViewMode("cr")}>
                By CR
              </button>
            ) : null}
            {spells ? (
              <button type="button" className={viewMode === "level" ? "on" : "ghost"} aria-pressed={viewMode === "level"} data-records-mode="level" title="Sort and group by Spell Level" onClick={() => setViewMode("level")}>
                By Level
              </button>
            ) : null}
            {typed ? (
              <button type="button" className={viewMode === "type" ? "on" : "ghost"} aria-pressed={viewMode === "type"} data-records-mode="type" data-action="records-group" title="Group by category / type" onClick={() => setViewMode(viewMode === "type" ? "letter" : "type")}>
                By Type
              </button>
            ) : null}
            {bookNames.length > 1 ? (
              <button type="button" className={viewMode === "book" ? "on" : "ghost"} aria-pressed={viewMode === "book"} data-records-mode="book" title="Group by source book" onClick={() => setViewMode("book")}>
                By Book
              </button>
            ) : null}
            {groupNames.length > 0 ? (
              <button type="button" className={viewMode === "group" ? "on" : "ghost"} aria-pressed={viewMode === "group"} data-action="records-by-group" title="Group by your custom groups" onClick={() => setViewMode(viewMode === "group" ? "letter" : "group")}>
                By Group
              </button>
            ) : null}
          </div>

          <div className="records-group-bar">
            <label className="records-group-label" htmlFor={`grp-${list}`}>
              Group
            </label>
            <select id={`grp-${list}`} aria-label="Group" data-filter="book" value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)}>
              <option value="">(All)</option>
              <option value="uncat">(Uncategorized)</option>
              {bookNames.map((name) => (
                <option key={`book:${name}`} value={`book:${name}`}>
                  {name} ({bookCounts.get(name) ?? 0})
                </option>
              ))}
              {groupNames.length > 0 ? (
                <optgroup label="Custom Groups">
                  {groupNames.map((name) => (
                    <option key={`group:${name}`} value={`group:${name}`}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            {gm && list ? (
              <button type="button" className={manageGroups ? "on" : "ghost"} aria-pressed={manageGroups} title="Manage custom groups (add, delete, or drag records into groups)" aria-label="Manage groups" onClick={() => setManageGroups(!manageGroups)}>
                <Icon name="pen" size={14} />
              </button>
            ) : null}
          </div>

          {gm && list && manageGroups ? (
            <div className="records-groups cc-inline" aria-label="Groups">
              {groupNames.map((name) => (
                <span
                  key={name}
                  className={customGroupWanted === name ? "records-group-chip on" : "records-group-chip"}
                  data-group={name}
                  title={`${name}: drop a record here to put it in; click to show only it`}
                  onClick={() => setGroupFilter(customGroupWanted === name ? "" : `group:${name}`)}
                  onDragOver={(event) => {
                    if ([...event.dataTransfer.types].includes(SLOT_DRAG)) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    const link = linkFrom(event);
                    if (link?.kind !== "record" || !link.record) return;
                    event.preventDefault();
                    setGroups(groupNames, { [link.record]: name });
                  }}
                >
                  {name}
                  <button type="button" className="ghost" aria-label={`Remove the group ${name}`} title="Remove the group (its records become uncategorized)" onClick={(event) => {
                    event.stopPropagation();
                    if (customGroupWanted === name) setGroupFilter("");
                    setGroups(groupNames.filter((item) => item !== name), Object.fromEntries(Object.entries(recordGroups).filter(([, group]) => group === name).map(([id]) => [id, null])));
                  }}>
                    ×
                  </button>
                </span>
              ))}
              <form onSubmit={(event) => {
                event.preventDefault();
                const name = newGroup.trim().slice(0, 40);
                if (name && !groupNames.includes(name)) setGroups([...groupNames, name]);
                setNewGroup("");
              }}>
                <input value={newGroup} onChange={(event) => setNewGroup(event.target.value)} placeholder="New group" aria-label="New group" />
                <button type="submit" disabled={!newGroup.trim()} data-action="records-new-group">
                  + Group
                </button>
              </form>
            </div>
          ) : null}
        </div>

        {status ? (
          <p className="hint" role="status">
            {status}
          </p>
        ) : null}

        {/* MAIN LIST: Draggable left icon | Name + inline info | Right book title + share/book icon */}
        <div
          className="records-list"
          onDragOver={(event) => {
            if (gm && ((list && [...event.dataTransfer.types].includes(SLOT_DRAG)) || [...event.dataTransfer.types].includes("Files"))) event.preventDefault();
          }}
          onDrop={(event) => {
            const json = gm ? [...(event.dataTransfer.files ?? [])].find(isJsonFile) : undefined;
            if (json) {
              event.preventDefault();
              importFoundry(json);
              return;
            }
            if (!gm || !list) return;
            const link = linkFrom(event);
            const record = link?.kind === "record" && link.record ? session.records[link.record] : null;
            if (record) {
              event.preventDefault();
              if (record.source && listOf(record) === list) void recordMenu.actions.copyToCampaign(record).catch((error: unknown) => setStatus(error instanceof Error ? error.message : String(error)));
              else setStatus(record.source ? `${record.name} belongs in another list.` : `${record.name} is already the campaign's.`);
              return;
            }
            const file = event.dataTransfer.files?.[0];
            if (!file) return;
            event.preventDefault();
            const request = ({ npc: "npc-import", race: "race-import", item: "item-import" } as const)[list as "npc" | "race" | "item"];
            if (!request || !(/^text\//.test(file.type) || /\.(txt|md|text)$/i.test(file.name))) {
              setStatus("Drop a text file of stat blocks on NPCs, of races on Races, or of items on Items.");
              return;
            }
            void file.text().then((text) =>
              session
                .content<TableRecord & { made?: TableRecord[]; problems?: string[] }>(request, request === "item-import" ? (/\|/.test(text) ? { list: text, text: "" } : { list: "", text }) : { text })
                .then((made) => {
                  const first = made.made?.[0] ?? (made.id ? made : null);
                  setStatus(`${file.name}: ${made.made ? `${made.made.length} made` : `${made.name} made`}.${made.problems?.length ? ` ${made.problems.join(" ")}` : ""}`);
                  if (first) onOpen(first);
                })
                .catch((error: unknown) => setStatus(error instanceof Error ? error.message : String(error))),
            );
          }}
        >
          {sections.map(({ head, items }) => (
            <section key={head || "all"} data-records-book={head || bookNames[0] || "All"}>
              {head ? <h4>{head}</h4> : null}
              {items.map((row) => {
                const { record, category, sub, book } = row;
                const drag = slotDrag({ kind: "record", record: record.id, label: record.name });
                const meta = recordMeta(record, category, sub);
                return (
                  <div key={record.id} className="records-row" data-record-row={record.id} onContextMenu={gm ? (event) => recordMenu.show(event, record) : undefined}>
                    <span
                      className="records-drag-icon"
                      role="button"
                      tabIndex={-1}
                      data-record-link={record.id}
                      title={`Drag ${record.name} anywhere (quick slot, map, combat tracker, sheet, note, story) or click to open`}
                      onClick={() => onOpen(record)}
                      {...drag}
                    >
                      <Icon name={iconName} size={13} />
                    </span>
                    <button
                      type="button"
                      className="records-name"
                      title={gm ? `Open ${record.name} (right-click: ${record.source ? "Copy to campaign, Revert" : "Duplicate, Delete"})` : `Open ${record.name}`}
                      onClick={() => onOpen(record)}
                      {...drag}
                    >
                      <span className="records-title">{record.name}</span>
                      {meta ? <span className="records-meta">{meta}</span> : null}
                    </button>
                    {typeof record.data.version === "string" && record.data.version ? (
                      <span className="records-version" data-record-version={record.data.version} title={`Written for the ${record.data.version} rules`}>
                        {record.data.version}
                      </span>
                    ) : null}
                    <span className="records-source" title={book}>
                      {shortBookLabel(book)}
                    </span>
                    {gm ? (
                      <ShareMenu session={session} record={record} />
                    ) : record.source ? (
                      <span className="records-book-badge" title={`From ${book}`}>
                        <Icon name="book" size={13} />
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ))}
          {list && picked.length === 0 ? <p className="hint" data-records-empty>{sharedOnly ? "Nothing in this list is shared." : wanted ? "Nothing by that name." : bookWanted === "Campaign" ? `No custom ${listLabel(list).toLowerCase()} in this campaign yet.` : bookWanted ? `No ${listLabel(list).toLowerCase()} in ${bookWanted}.` : spells && !gm && inList.length > 0 ? (myClasses.length ? "Your character's class casts none of these spells." : "Take a character first: you see the spells its class casts.") : gm ? "None in this campaign or its active books: make one with New, or make another book active (Modules)." : GM("The GM has shared nothing here yet.")}</p> : null}
          {recordMenu.element}
        </div>

        {/* PAGINATION BAR */}
        {picked.length > 0 ? (
          <div className="records-pager" aria-label="Pagination">
            <span className="records-pager-count">
              {totalPages > 1 ? `Page ${safePage} of ${totalPages} · ${picked.length} items` : `${picked.length} item${picked.length === 1 ? "" : "s"}`}
            </span>
            {totalPages > 1 ? (
              <span className="records-pager-btns">
                <button type="button" className="ghost" disabled={safePage <= 1} aria-label="First page" title="First page" onClick={() => setPage(1)}>
                  «
                </button>
                <button type="button" className="ghost" disabled={safePage <= 1} aria-label="Previous page" title="Previous page" onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  ‹
                </button>
                <button type="button" className="ghost" disabled={safePage >= totalPages} aria-label="Next page" title="Next page" onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                  ›
                </button>
                <button type="button" className="ghost" disabled={safePage >= totalPages} aria-label="Last page" title="Last page" onClick={() => setPage(totalPages)}>
                  »
                </button>
              </span>
            ) : null}
          </div>
        ) : null}

        {/* BOTTOM: Labeled Filter rows (CR, Type, School, Class...) + Search & Actions */}
        <div className="records-foot">
          <div className="records-filters">
            {fieldFilters.map(({ filter, values }) => (
              <label key={filter.key} className="records-filter-row">
                <span className="records-filter-label">
                  <Icon name="search" size={12} /> {filter.label}
                </span>
                <select aria-label={filter.label} data-filter={filter.key} value={fieldWanted[filter.key] ?? ""} onChange={(event) => setFieldWanted((now) => ({ ...now, [filter.key]: event.target.value }))} title={`Filter by ${filter.label}`}>
                  <option value="">{filter.all}</option>
                  {values.map((value) => (
                    <option key={value} value={value}>
                      {filter.show ? filter.show(value) : value}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {typeCounts.length > 1 ? (
              <label className="records-filter-row">
                <span className="records-filter-label">
                  <Icon name="search" size={12} /> Type
                </span>
                <select aria-label="Type" data-filter="type" value={typeWanted} onChange={(event) => setTypeWanted(event.target.value)} title="Filter by type">
                  <option value="">All types</option>
                  {typeCounts.map(([name, count]) => (
                    <option key={name} value={name}>
                      {name} ({count})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {schoolNames.length > 1 ? (
              <label className="records-filter-row">
                <span className="records-filter-label">
                  <Icon name="search" size={12} /> School
                </span>
                <select aria-label="School" data-filter="school" value={schoolWanted} onChange={(event) => setSchoolWanted(event.target.value)} title="Filter by school of magic">
                  <option value="">All schools</option>
                  {schoolNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {classNames.length > 1 ? (
              <label className="records-filter-row">
                <span className="records-filter-label">
                  <Icon name="search" size={12} /> Class
                </span>
                <select aria-label="Class" data-filter="class" value={classWanted} onChange={(event) => setClassWanted(event.target.value)} title="Filter by spellcasting class">
                  <option value="">All classes</option>
                  {classNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <div className="records-search-bar">
            <span className="records-search-wrap">
              <Icon name="search" size={14} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or book…" aria-label="Search the list" />
            </span>
            {gm ? (
              <button type="button" className={sharedOnly ? "on" : "ghost"} aria-pressed={sharedOnly} data-action="records-shared-only" title="Filter by sharing mode" onClick={() => setSharedOnly(!sharedOnly)}>
                {sharedOnly ? "Shared" : "All"}
              </button>
            ) : null}
            {gm ? <FoundryImportButton onFile={importFoundry} /> : null}
          </div>

          {gm && only ? (
            <form
              className="records-new cc-inline"
              onSubmit={(event) => {
                event.preventDefault();
                const name = newName.trim();
                if (!name) return;
                void session
                  .op({ op: "create", input: recordFor(only, name) })
                  .then((id) => {
                    setNewName("");
                    if (id) openUnlocked.add(String(id));
                    if (id) onOpen({ id: String(id), name, type: only } as TableRecord);
                  })
                  .catch((error) => setStatus(error instanceof Error ? error.message : "Could not make that."));
              }}
            >
              <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={`New ${listLabel(only).replace(/s$/, "")}`} aria-label={`New ${listLabel(only).replace(/s$/, "")} name`} />
              <button type="submit" data-action="record-new" title={`Make a new ${listLabel(only).replace(/s$/, "").toLowerCase()}`} disabled={!newName.trim()}>
                <Icon name="plus" size={15} /> New
              </button>
            </form>
          ) : null}
          {gm && list === "npc" && rulesetFor(session.ruleset ?? "").id === "dnd5e" ? <NpcImport session={session} onMade={(record) => onOpen(record)} /> : null}
          {gm && list === "item" && rulesetFor(session.ruleset ?? "").itemImport ? <ItemImport session={session} onMade={(record) => onOpen(record)} /> : null}
          {gm && list === "race" && rulesetFor(session.ruleset ?? "").raceImport ? <RaceImport session={session} onMade={(record) => onOpen(record)} /> : null}
          {gm && (list === "item" || list === "itemtemplate") && rulesetFor(session.ruleset ?? "").forge ? <ItemForge session={session} onMade={(record) => onOpen(record)} /> : null}
        </div>
      </section>
    </div>
  );
}
