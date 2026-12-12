import { categoryOf, categoryOrder } from "../../shared/records/categorize.mjs";
import { tableFormula } from "../../shared/tables/roll.mjs";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { castsSpell as castsBy, spellCasters } from "../../shared/rulesets/summary.mjs";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { inlineRollNodes } from "../ui/InlineRolls";
import type { QuickSlot, Session, TableRecord } from "../session/useSession";
import { Icon } from "../ui/icons";
import { linkFrom, SLOT_DRAG, slotDrag, TABLE_RESULT_DRAG, useOpenLink } from "../ui/QuickSlots";
import { recordLabel, statblockFor } from "../rulesets/statblocks";
import { useBookWindows, useContextMenu, usePictureActions } from "./Books";
import { ReadAloudButton } from "./readAloud";
import { decodeEntities, isFormatted, linkOfRecordname } from "../../shared/text/formatted.mjs";
import { LinkChip } from "../core/fields/RichText";
import { CORE_VIEWS, DropZone, IdentifyBar, openUnlocked, RecordFields, ShareMenu, TableEditor, TableRollBar, useRecordActions, useRecordMenu } from "./RecordEditor";
import { GM } from "../ui/gmTitle";
import { askVoice } from "../ui/chat/voice";

// FG's campaign lists (the sidebar's Campaign and Character groups, each a
// master index): the records of this campaign and its active books, a list per
// kind, grouped by category. The GM sees them all and shares one with the
// players or hides it again (FG's Share and Unshare, and the list's sharing
// icon); the All / Shared button shows only what is shared. A player sees only
// what is shared with them (FG's player lists), read only. A name opens the
// record; it is a link (drag it to a quick slot, a note or a story).

// The lists, in FG's order: what a record's type (and, for C&C's packages, its
// package type) is listed under.
const LISTS: { id: string; label: string; group: string }[] = [
  { id: "npc", label: "NPCs", group: "Campaign" },
  { id: "item", label: "Items", group: "Campaign" },
  { id: "itemtemplate", label: "Item Templates", group: "Campaign" },
  { id: "background", label: "Backgrounds", group: "Character" },
  { id: "class", label: "Classes", group: "Character" },
  { id: "class_specialization", label: "Subclasses", group: "Character" },
  { id: "feat", label: "Feats", group: "Character" },
  { id: "skill", label: "Skills", group: "Character" },
  { id: "race", label: "Races", group: "Character" },
  { id: "race_subrace", label: "Subraces", group: "Character" },
  { id: "spell", label: "Spells", group: "Character" },
  // Forged in the Dark: the playbooks and the crew types.
  { id: "playbook", label: "Playbooks", group: "Character" },
  { id: "crewtype", label: "Crew Types", group: "Character" },
  { id: "siegepackage:class", label: "Classes", group: "Character" },
  { id: "siegepackage:race", label: "Races", group: "Character" },
  { id: "siegepackage", label: "Packages", group: "Character" },
  { id: "siegepower", label: "Spells", group: "Character" },
  // Fate: the skills (FAE's approaches) and stunts.
  { id: "fateskill", label: "Skills", group: "Character" },
  { id: "fatestunt", label: "Stunts", group: "Character" },
  // Ironsworn and Starforged (their Reference books).
  { id: "ironmove", label: "Moves", group: "Character" },
  { id: "ironasset", label: "Assets", group: "Character" },
  { id: "ironoracle", label: "Oracles", group: "Campaign" },
  { id: "irondelve", label: "Delve Themes and Domains", group: "Campaign" },
  // The core's own kinds (the campaign's story, tables, quests, encounters and parcels).
  { id: "story", label: "Story", group: "Campaign" },
  { id: "table", label: "Tables", group: "Campaign" },
  { id: "quest", label: "Quests", group: "Campaign" },
  { id: "battle", label: "Encounters", group: "Campaign" },
  { id: "treasureparcel", label: "Parcels", group: "Campaign" },
  { id: "shop", label: "Shops", group: "Campaign" },
  // FG's Vehicles (ships and wagons, starships and tanks) and Locations (places, with what is in them).
  { id: "vehicle", label: "Vehicles", group: "Campaign" },
  { id: "location", label: "Locations", group: "World" },
];
// Not lists: what has its own window (characters, the party, notes) or is the game's own setup.

// FG's list filters from a record's own fields (5E's spell level and ritual, an NPC's CR, an item's rarity and
// attunement): each shown only when the list's records hold two values or more of it; no game is named here.
type FieldFilter = { key: string; label: string; all: string; value: (data: Record<string, unknown>) => string; show?: (value: string) => string; order?: (a: string, b: string) => number };
const plainField = (key: string) => (data: Record<string, unknown>) => String(data[key] ?? "").replace(/<[^>]+>/g, "").trim();
const crValue = (value: string) => (/^\d+\/\d+$/.test(value) ? Number(value.split("/")[0]) / Number(value.split("/")[1]) : Number(value) || 0);
const FIELD_FILTERS: Record<string, FieldFilter[]> = {
  spell: [
    { key: "level", label: "Level", all: "All levels", value: plainField("level"), show: (value) => (value === "0" ? "Cantrips" : `Level ${value}`), order: (a, b) => Number(a) - Number(b) },
    { key: "ritual", label: "Ritual", all: "Ritual or not", value: (data) => (/^(1|yes|true)$/i.test(String(data.ritual ?? "")) || /ritual/i.test(String(data.castingtime ?? "")) ? "Ritual" : "Not a ritual") },
  ],
  npc: [{ key: "cr", label: "CR", all: "Every CR", value: plainField("cr"), show: (value) => `CR ${value}`, order: (a, b) => crValue(a) - crValue(b) }],
  item: [
    { key: "rarity", label: "Rarity", all: "Every rarity", value: (data) => String(data.rarity ?? "").replace(/\(.*\)/, "").replace(/<[^>]+>/g, "").trim() },
    { key: "attunement", label: "Attunement", all: "Attunement or not", value: (data) => (String(data.rarity ?? "") ? (/attunement/i.test(`${String(data.rarity ?? "")} ${String(data.description ?? "")}`) ? "Requires attunement" : "No attunement") : "") },
  ],
};

const NOT_LISTED = new Set(["character", "party", "note", "siegegame", "fatetable"]);

// A new record for a list: its type, and for C&C's Classes and Races the package's kind.
// A new vehicle or location starts with FG's fields, to fill in.
const STARTER: Record<string, Record<string, string | number>> = {
  // FG 5E's vehicle record (record_vehicle.xml): type, size, cost, crew, cargo; AC and its words, hit points, the damage and mishap thresholds, speed; resistances and immunities.
  vehicle: { type: "", size: "", cost: "", crew: "", cargo: "", ac: 0, actext: "", hp: 0, damagethreshold: 0, mishapthreshold: 0, speed: "", damageresistances: "", damageimmunities: "", conditionimmunities: "", text: "" },
  // FG's location (CoreRPG record_location.xml): a place, its type, its words and the GM's notes; the places inside it are links in its text.
  location: { type: "", text: "", gmnotes: "" },
  // A shop (electron/shop.cjs): its prices changed by a percent, what it pays for an item sold to it, its items.
  shop: { markup: 0, sellPercent: 50 },
};
function recordFor(list: string, name: string) {
  const [type, kind] = list.split(":");
  return { type, name, visibility: "gm" as const, data: kind ? { packagetype: kind[0].toUpperCase() + kind.slice(1) } : { ...(STARTER[type] ?? {}) } };
}
// A record a book's page links to (FG opens it from the book): the campaign's
// copy when the book is active (its live record), else the book's own.
export function BookRecordWindow({ session, book, path }: { session: Session; book: string; path: string }) {
  const active = session.bookShelf.active.includes(book);
  const live = Object.values(session.records).find((item) => item.data?.fgPath === path);
  const [read, setRead] = useState<TableRecord | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    setRead(null);
    setProblem("");
    if (!active || live) return;
    let current = true;
    session
      .bookFetch<{ id: string; type: string; name: string; source: string; data: Record<string, unknown> }>("record", { book, path })
      .then((found) => current && setRead({ id: found.id, type: found.type, name: found.name, source: found.source, data: found.data, owner: "", visibility: "gm" } as unknown as TableRecord))
      .catch((error) => current && setProblem(error instanceof Error ? error.message : String(error)));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, path, active, Boolean(live)]);
  if (!active) return <p className="hint record-window">This book is no longer active or shared with you.</p>;
  if (live) return <RecordWindow session={session} id={live.id} />;
  if (problem) return <p className="hint record-window">{problem}</p>;
  if (!read) return <p className="hint record-window">Opening…</p>;
  return <RecordWindow session={session} id={read.id} record={read} book={book} />;
}

// FG's grouped list (a 5E book's Armor Table, Weapons Table): sections, each a
// table of its items' short fields, an item's name its link.
type GroupRow = { name: string; link: string; cells: Record<string, string> };
function groupsOf(data: Record<string, unknown>) {
  const groupsIn = data.groups;
  if (!groupsIn || typeof groupsIn !== "object") return null;
  const groups = Object.keys(groupsIn as object)
    .sort()
    .map((key) => {
      const group = (groupsIn as Record<string, Record<string, unknown>>)[key] ?? {};
      const listKey = Object.keys(group).find((name) => group[name] && typeof group[name] === "object" && name !== "link");
      const rowsIn = (listKey ? group[listKey] : {}) as Record<string, Record<string, unknown>>;
      const rows: GroupRow[] = Object.values(rowsIn)
        .filter((row) => row && typeof row === "object")
        .map((row) => ({
          name: String(row.name ?? ""),
          link: String((row.link as { recordname?: string } | undefined)?.recordname ?? ""),
          cells: Object.fromEntries(Object.entries(row).filter(([name, value]) => name !== "name" && name !== "link" && (typeof value === "string" || typeof value === "number")).map(([name, value]) => [name, String(value)])),
        }));
      const columns = [...new Set(rows.flatMap((row) => Object.keys(row.cells)))];
      return { title: String(group.description ?? ""), columns, rows };
    })
    .filter((group) => group.rows.length);
  return groups.length ? groups : null;
}

// An FG table (its column labels, die and rows of results), as FG's table window shows it.
const TABLE_FIELDS = /^(tablerows|labelcol[0-9]+|resultscols|dice|mod|hiderollresults|output|table_positionoffset|description)$/;
function tableOf(data: Record<string, unknown>) {
  const rowsIn = data.tablerows;
  if (!rowsIn || typeof rowsIn !== "object") return null;
  const columns = Math.max(1, Number(data.resultscols) || 1);
  const labels = Array.from({ length: columns }, (_, index) => String(data[`labelcol${index + 1}`] ?? (columns === 1 ? "Result" : "")));
  const rows = Object.values(rowsIn as Record<string, { fromrange?: number; torange?: number; results?: Record<string, { result?: string }> }>)
    .map((row) => ({ from: Number(row.fromrange) || 0, to: Number(row.torange) || Number(row.fromrange) || 0, results: Object.keys(row.results ?? {}).sort().map((key) => String(row.results?.[key]?.result ?? "")) }))
    .sort((a, b) => a.from - b.from);
  // The die as the roll works it out when the table names none (FG's DMG tables: 1d10 from rows 1 to 10), so the
  // window shows it and every row's range, as FG's does.
  return { dice: String(data.dice ?? "").trim() || tableFormula(data), labels, rows };
}

export function listOf(record: TableRecord) {
  if (record.type === "siegepackage") {
    const kind = String(record.data.packagetype ?? "").toLowerCase();
    if (kind === "class" || kind === "race") return `siegepackage:${kind}`;
  }
  return record.type;
}
function listLabel(id: string) {
  return LISTS.find((item) => item.id === id)?.label ?? id.replace(/^siegepackage:/, "").replace(/[_-]+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

// Shared: with everyone, or with some of the players.
const shared = (record: TableRecord) => record.visibility === "all" || (Array.isArray(record.visibility) && record.visibility.length > 0);
const PAGE_SIZE = 50;

// Icon shown on the left circular drag-link handle of every record row and open record page.
function listIcon(id: string): string {
  const base = id.split(":")[0];
  switch (base) {
    case "npc":
      return "skull";
    case "item":
    case "itemtemplate":
      return "bag";
    case "spell":
    case "spelldesc":
      return "wand";
    case "feat":
    case "specialability":
    case "fatestunt":
      return "crown";
    case "class":
    case "class_specialization":
    case "race":
    case "race_subrace":
    case "background":
    case "skill":
    case "siegepackage":
    case "playbook":
      return "character";
    case "table":
    case "tables":
      return "table";
    case "battle":
    case "battlerandom":
      return "encounter";
    case "treasureparcel":
      return "coins";
    case "story":
      return "scroll";
    case "vehicle":
      return "ship";
    case "location":
      return "map";
    default:
      return "bookmark";
  }
}

// Concise secondary summary shown inline on each record row (CR + type, level + school, cost, hit die...).
function recordMeta(record: TableRecord, category: string, sub: string): string {
  const d = (record.data ?? {}) as Record<string, unknown>;
  const clean = (v: unknown) => String(v ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  switch (record.type) {
    case "npc": {
      const cr = clean(d.cr);
      const parts = [cr ? `CR ${cr}` : "", category && category !== "Creatures" ? (sub ? `${category} · ${sub}` : category) : ""].filter(Boolean);
      return parts.join(" · ");
    }
    case "item": {
      const cost = clean(d.cost);
      const kind = sub && sub !== "Magic" ? sub : category && category !== "Other Items" ? category : "";
      const parts = [kind, sub === "Magic" ? "Magic" : "", cost && cost !== "-" ? cost : ""].filter(Boolean);
      return parts.join(" · ");
    }
    case "spell":
    case "spelldesc": {
      const parts = [category && category !== "Spells" ? category : "", sub].filter(Boolean);
      return parts.join(" · ");
    }
    case "feat": {
      const t = clean(d.type);
      return t && t !== "-" ? t : "";
    }
    case "class": {
      const hd = clean(d.hitdie);
      const bab = clean(d.bab);
      return [hd, bab ? `BAB ${bab}` : ""].filter(Boolean).join(" · ");
    }
    case "race": {
      const size = clean(d.size);
      const speed = clean(d.speed);
      return [size, speed].filter(Boolean).join(" · ");
    }
    case "table":
    case "tables": {
      const dice = clean(d.dice);
      return dice || "";
    }
    default:
      return sub || "";
  }
}

// Short readable book label for the right column of a record row (full title shown on hover).
function shortBookLabel(source: string): string {
  return source.replace(/^Pathfinder\s+RPG\s*-\s*/i, "").replace(/^Pathfinder\s+/i, "PF ");
}

// The lists the sidebar shows in a group (FG's Campaign and Character
// categories): those this table has records for, in FG's order.
// A game's own word for a list (its manifest's records: Descending Darkness calls species "Kin").
export function sidebarLists(records: Record<string, TableRecord>, group: string, ruleset = "") {
  const present = new Set<string>();
  for (const record of Object.values(records)) if (!NOT_LISTED.has(record.type)) present.add(listOf(record));
  return LISTS.filter((item) => item.group === group && present.has(item.id)).map((item) => ({ id: item.id, label: recordLabel(ruleset, item.id) ?? item.label }));
}
export { listLabel };

// only: the sidebar's list (one window a list, as FG's); without it, every
// list with a button for each.
// FG 5E's equipment table windows by link class: the Items list's type each opens on (as electron/books.cjs).
const EQUIPMENT_TABLES: Record<string, string> = {
  reference_armortable: "Armor & Shields",
  reference_weapontable: "Weapons",
  reference_adventuringgeartable: "Adventuring Gear",
  reference_mountsandotheranimalstable: "Mounts & Vehicles",
  reference_waterbornevehiclestable: "Mounts & Vehicles",
};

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

  const typeCounts = useMemo(() => {
    const countsMap = new Map<string, number>();
    for (const row of inList) if (row.category && (!bookWanted || row.book === bookWanted)) countsMap.set(row.category, (countsMap.get(row.category) ?? 0) + 1);
    return [...countsMap].sort((a, b) => categoryOrder(a[0], b[0]));
  }, [inList, bookWanted]);
  const bookNames = useMemo(() => [...new Set(inList.map((row) => row.book))].sort((a, b) => (a === "Campaign" ? -1 : b === "Campaign" ? 1 : a.localeCompare(b))), [inList]);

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
                  {name}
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
          {list && picked.length === 0 ? <p className="hint" data-records-empty>{sharedOnly ? "Nothing in this list is shared." : wanted ? "Nothing by that name." : spells && !gm && inList.length > 0 ? (myClasses.length ? "Your character's class casts none of these spells." : "Take a character first: you see the spells its class casts.") : gm ? "None in this campaign or its active books: make one with New, or make another book active (Modules)." : GM("The GM has shared nothing here yet.")}</p> : null}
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

// FG's formatted text, as elements: only the tags FG's text uses, never raw
// HTML (a record's text comes from a module or another seat).
const TAGS: Record<string, string> = { p: "p", b: "b", strong: "b", i: "i", em: "i", u: "u", h: "h4", list: "ul", ul: "ul", ol: "ol", li: "li", table: "table", tr: "tr", td: "td", th: "th", frame: "blockquote", linklist: "ul", listlink: "ul", sup: "sup", sub: "sub" };
// A link in a record's text: followed when the record is a book's (onLink), else shown as its words;
// a Kraken link (a chip the editor made: a page, a picture, a sound...) opens with onOpen.
type OnLink = (linkClass: string, recordname: string, words: string) => void;
type OnOpen = (link: QuickSlot) => void;
function nodes(parent: Node, key = "n", onLink?: OnLink, onOpen?: OnOpen): ReactNode[] {
  const out: ReactNode[] = [];
  parent.childNodes.forEach((child, index) => {
    const id = `${key}.${index}`;
    // Words, with their dice as roll chips ([[1d20+3]], 2d6 + 3) and FG's standalone \r line breaks.
    if (child.nodeType === 3 || child.nodeType === 4) {
      const text = (child.nodeValue ?? "").replace(/\r\n/g, "\n");
      if (text.includes("\r")) {
        const parts = text.split("\r");
        parts.forEach((part, partIndex) => {
          if (partIndex > 0) out.push(<br key={`${id}.br.${partIndex}`} />);
          if (part) out.push(...inlineRollNodes(part, `${id}.${partIndex}`));
        });
      } else out.push(...inlineRollNodes(text, id));
    }
    if (child.nodeType !== 1) return;
    const tag = (child as Element).tagName.toLowerCase();
    if (tag === "br") return void out.push(<br key={id} />);
    const inner = nodes(child, id, onLink, onOpen);
    if (tag === "frameid") {
      return void out.push(<strong key={id} className="frame-speaker">{inner}</strong>);
    }
    if (tag === "link") {
      const element = child as Element;
      const words = element.textContent?.trim() || "Link";
      const cls = element.getAttribute("class") ?? "";
      const recname = element.getAttribute("recordname") ?? "";
      const kraken = linkOfRecordname(recname);
      if (kraken) return void out.push(onOpen ? <LinkChip key={id} link={kraken as QuickSlot} words={words} onOpen={onOpen} /> : <span key={id} className="rt-chip">{words}</span>);
      const kind = cls.toLowerCase() === "tables" ? "table" : cls.toLowerCase() === "reference_manualtextwide" ? "page" : cls.toLowerCase() === "imagewindow" ? "picture" : (cls.toLowerCase() || "record");
      const [inner, mod] = recname.split("@");
      const dragSlot: QuickSlot | null = mod && inner
        ? (/^reference\.refmanualdata\.([^.]+)$/.test(inner)
            ? { kind: "book", book: mod, page: inner.replace(/^reference\.refmanualdata\./, ""), label: words }
            : { kind: "record", record: `${mod}|${recname}`, label: words })
        : null;
      return void out.push(
        onLink ? (
          <a
            key={id}
            href="#"
            className="record-link book-link"
            data-kind={kind}
            title={`Open ${words}${dragSlot ? " · Drag to a Note or Quick Slot" : ""}`}
            {...(dragSlot ? slotDrag(dragSlot) : {})}
            onClick={(event) => (event.preventDefault(), onLink(cls, recname, words))}
          >
            {words}
          </a>
        ) : (
          <span key={id} className="record-link">{words}</span>
        ),
      );
    }
    const html = TAGS[tag];
    if (!html) return void out.push(<Fragment key={id}>{inner}</Fragment>);
    // A list of links: one row a link (the spaces between them are not rows).
    if (tag === "linklist" || tag === "listlink") return void out.push(<ul key={id}>{inner.filter((item) => typeof item !== "string" || item.trim()).map((item, n) => <li key={n}>{item}</li>)}</ul>);
    // FG's boxed text (read-aloud): the GM reads it to the table with a click.
    if (tag === "frame") {
      const el = child as Element;
      const speakerEl = Array.from(el.children).find((c) => c.tagName.toLowerCase() === "frameid");
      const speaker = speakerEl?.textContent?.trim() || undefined;
      const body = Array.from(el.childNodes)
        .filter((n) => n !== speakerEl)
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
      return void out.push(
        <blockquote key={id} className="read-aloud-frame">
          <ReadAloudButton text={() => body || (el.textContent ?? "")} title={speaker} />
          {inner}
        </blockquote>,
      );
    }
    const Tag = html as "p";
    out.push(tag === "table" ? <table key={id}><tbody>{inner}</tbody></table> : <Tag key={id}>{inner}</Tag>);
  });
  return out;
}
export function FormattedText({ text, onLink, onOpen }: { text: string; onLink?: OnLink; onOpen?: OnOpen }) {
  // The newest handlers, so links drawn once still open windows as they are now.
  const handlers = useRef({ onLink, onOpen });
  handlers.current = { onLink, onOpen };
  const content = useMemo(() => {
    // An old note's plain words: a paragraph a line, with its rolls as chips.
    if (!isFormatted(text)) return decodeEntities(text).split("\n").map((line, index) => <p key={index}>{inlineRollNodes(line, String(index))}</p>);
    const xml = new DOMParser().parseFromString(`<root>${text}</root>`, "application/xml");
    const root = xml.getElementsByTagName("parsererror").length ? new DOMParser().parseFromString(text, "text/html").body : xml.documentElement;
    const link: OnLink | undefined = onLink ? (...args) => handlers.current.onLink?.(...args) : undefined;
    const open: OnOpen | undefined = onOpen ? (slot) => handlers.current.onOpen?.(slot) : undefined;
    return nodes(root, "n", link, open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, Boolean(onLink), Boolean(onOpen)]);
  return <div className="formatted-text">{content}</div>;
}

// The fields a record window leaves out: FG's bookkeeping, or shown on their own.
const HIDDEN = new Set(["name", "fgPath", "fgCategory", "version", "picture", "public", "token", "isidentified", "locked", "ccgen", "nonid_name", "nonidentified", "abilities", "packagetype", "token3Dflat", "text"]);
const LABELS: Record<string, string> = { savingthrows: "Saving throws", abilityadjust: "Ability increases", castingtime: "Casting time", ac: "AC", hp: "Hit points", hd: "Hit dice", cr: "Challenge", xp: "XP", acbonus: "AC bonus", bth: "BtH", subtype: "Subtype", damagetype: "Damage type" };
const labelOf = (key: string) => LABELS[key] ?? key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());
const isText = (value: unknown) => typeof value === "string" && /<\/?(p|b|i|h|list|li|table|frame|linklist|listlink)\b/.test(value);
const STATS = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];

// One record, read only (FG's record window as a player sees it; the GM's
// with the share button). Its short fields as a table, a creature's abilities
// in a row, its actions and traits as lists, its text as FG wrote it.
export function RecordWindow({ session, id, record: given, book }: { session: Session; id: string; record?: TableRecord; book?: string }) {
  const record = given ?? session.records[id];
  const { openBook, openPicture, openRecord, openItems, openSpells } = useBookWindows();
  // A book's record, or the campaign's copy of one: its links go where the book's own do (a page, a picture or
  // map, or another record of the book). The copy's book: the module its fgPath names.
  const linkBook = book ?? (record?.source ? String(record.data?.fgPath ?? "").split("@").slice(1).join("@") : "");
  const onLink: OnLink | undefined = linkBook
    ? (linkClass, recordname, words) => {
        // FG 5E's equipment tables (Armor Table...): the Items list on that type.
        const itemTable = EQUIPMENT_TABLES[linkClass];
        if (itemTable) return openItems(itemTable);
        const spellClass = linkClass === "reference_colindex" ? /\.spelllists\.([^.@]+)/.exec(recordname)?.[1] : "";
        if (spellClass) return openSpells(spellClass.charAt(0).toUpperCase() + spellClass.slice(1));
        const [inner, moduleName] = recordname.split("@");
        const sameBook = !moduleName || (given?.source && moduleName === given.source) || String(given?.id ?? "").endsWith(`@${moduleName}`);
        const page = /^reference\.refmanualdata\.([^.]+)$/.exec(inner);
        if (book && sameBook && page) return openBook(book, given?.source ?? "Book", page[1]);
        if (book && sameBook && !/^image\./.test(inner) && linkClass !== "imagewindow") return openRecord(book, `${inner}@${String(given?.id ?? "").split("@").slice(1).join("@")}`, words);
        void session
          .bookFetch<{ book: string; page?: string; file?: string; record?: string; name?: string }>("link", { book: linkBook, class: linkClass, recordname })
          .then((target) => {
            if (target.page) openBook(target.book, target.book, target.page);
            else if (target.file) openPicture({ book: target.book, file: target.file, name: target.name || words });
            else if (target.record) openRecord(target.book, target.record, target.name || words);
          })
          .catch(() => setStatus(`${words}: not found in its book.`));
      }
    : undefined;
  // FG's lock: shut, the record is read; open (the pencil), it is edited. A new record opens with it open.
  const [unlocked, setUnlocked] = useState(() => openUnlocked.delete(id));
  const actions = useRecordActions(session);
  const openLink = useOpenLink(session);
  const [status, setStatus] = useState("");
  const pictureActions = usePictureActions(session);
  const pictureMenu = useContextMenu();
  if (!record) return <p className="hint record-window">This is not shown to you any more.</p>;
  // A record read from a book (a page's link) is the book's: shown, not shared or edited.
  const gm = session.role === "dm" && !given;
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  // The GM, or the record's owner (records.cjs canEdit), edits the campaign's own records.
  const canEdit = !given && (session.role === "dm" || (record.owner !== "" && record.owner === me));
  const editing = canEdit && unlocked;
  const CoreView = CORE_VIEWS[record.type];
  const data = record.data ?? {};
  const fields: [string, string][] = [];
  const texts: [string, string][] = [];
  const lists: [string, { name: string; desc: string }[]][] = [];
  for (const [key, value] of Object.entries(data)) {
    // FG's bookkeeping as values: a list it keeps elsewhere (true), an unused number (0).
    if ((data.tablerows && TABLE_FIELDS.test(key)) || (data.groups && (key === "groups" || key === "description")) || HIDDEN.has(key) || value === null || value === undefined || value === "" || value === true || value === 0) continue;
    if (isText(value)) texts.push([key, String(value)]);
    else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") fields.push([key, String(value === false ? "No" : value)]);
    else if (typeof value === "object") {
      const rows = Object.values(value as Record<string, unknown>).filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && typeof (row as { name?: unknown }).name === "string");
      if (rows.length && rows.every((row) => typeof row.desc === "string" || typeof row.description === "string" || typeof row.text === "string"))
        lists.push([key, rows.map((row) => ({ name: String(row.name), desc: String(row.desc ?? row.description ?? row.text ?? "") }))]);
    }
  }
  // An NPC's description (FG's text), first; and its portrait from its book.
  const npc = record.type === "npc";
  // The game's own block for an NPC, the GM's (Traveller's), instead of the core's fields.
  const Block = gm && npc ? statblockFor(session.ruleset, "npc") : null;
  // The campaign's own record's text (its editor's Description) too, and a book's story entry's (a map pin's
  // room: FG keeps its whole text there).
  if (typeof data.text === "string" && data.text.trim()) texts.unshift(["description", data.text]);
  // A creature's portrait, an item's or a vehicle's picture (each from its own book).
  const pictured = npc || record.type === "item" || record.type === "itemtemplate" || record.type === "vehicle";
  // A creature with none of its own may have one of its kind from the character art (the host's; hidden if none).
  const portrait = pictured && (data.picture || data.token || npc) ? session.recordArtUrl(record.id, "portrait") : "";
  // The picture's file in its book ("mm/images/Goblin.webp@B2 ..."), to open full size and share.
  const pictureRef = String(data.picture || data.token || "");
  const pictureBook = pictureRef.split("@")[1]?.trim() || record.source || "";
  const pictureOf = portrait && pictureBook && !pictureRef.startsWith("art:") ? { book: pictureBook, file: pictureRef.split("@")[0], name: record.name } : null;
  const table = tableOf(data);
  const grouped = groupsOf(data);
  const abilities = data.abilities && typeof data.abilities === "object" ? (data.abilities as Record<string, { score?: number; bonus?: number } | undefined>) : null;
  return (
    <article className="record-window" data-record={record.id}>
      {portrait ? (
        // Its picture: click to see it full size; right-click to share it with the players (all or one).
        <img
          className="record-portrait"
          data-record-portrait
          src={portrait}
          alt={record.name}
          title={pictureOf ? "Click to see it full size; right-click to share it" : record.name}
          draggable={false}
          onClick={pictureOf ? () => pictureActions.toPictures(pictureOf) : undefined}
          onContextMenu={pictureOf ? (event) => pictureMenu.show(event, pictureActions.items(pictureOf, "book")) : undefined}
          onError={(event) => (event.currentTarget.style.display = "none")}
        />
      ) : null}
      {pictureMenu.element}
      <header>
        <span
          className="records-drag-icon record-header-link"
          title={`Drag ${record.name} anywhere (quick slot, map, combat tracker, sheet, note, story)`}
          {...slotDrag({ kind: "record", record: record.id, label: record.name })}
        >
          <Icon name={listIcon(listOf(record))} size={14} />
        </span>
        <h3 {...slotDrag({ kind: "record", record: record.id, label: record.name })}>{record.name}</h3>
        <span className="record-source-pill" title={record.source || "Campaign"}>
          <Icon name="book" size={12} /> {record.source ? shortBookLabel(record.source) : "Campaign"}
        </span>
        <small className="hint">
          {listLabel(listOf(record))}
          {typeof data.fgCategory === "string" ? ` · ${data.fgCategory}` : ""}
        </small>
        <span className="record-tools">
          {canEdit && !Block ? (
            <button type="button" className={editing ? "records-lock on" : "records-lock"} data-action="record-lock" aria-pressed={editing} title={editing ? "Lock it (done editing)" : "Unlock it to edit"} aria-label={editing ? "Lock" : "Edit"} onClick={() => setUnlocked(!editing)}>
              <Icon name={editing ? "unlock" : "pen"} size={15} />
            </button>
          ) : session.role === "dm" && given && !Block ? (
            // FG's lock on a module's record: unlocked, it is edited (the campaign keeps its own copy; the book stays as it is).
            <button type="button" className="records-lock" data-action="record-lock" aria-pressed={false} title="Unlock it to edit (your changes stay with this campaign; the book stays as it is)" aria-label="Edit" onClick={() => void actions.copyToCampaign(record, book, { unlock: true }).catch((error) => setStatus(error instanceof Error ? error.message : "Could not unlock that."))}>
              <Icon name="pen" size={15} />
            </button>
          ) : null}
          {gm ? <ShareMenu session={session} record={record} words /> : null}
          {/* FG's Send to chat: the record's link in the chat; the GM's also posts its text as the players know it. */}
          <button type="button" className="ghost" data-action="record-to-chat" title={gm ? "Send to chat: its link and its text, as the players know it" : "Send to chat: its link"} aria-label="Send to chat" onClick={() => session.sendChat("", { link: { kind: "record", record: record.id, label: record.name }, ...(gm ? { share: true } : {}) })}>
            <Icon name="chat" size={15} />
          </button>
          {gm && npc ? (
            // FG's Speak as: the GM's chat speaks (and rolls) as this creature.
            <button type="button" className="ghost" data-action="record-speak-as" title={`Speak as ${record.name} in chat`} aria-label={`Speak as ${record.name}`} onClick={() => askVoice.set(record.name)}>
              <Icon name="emote" size={15} />
            </button>
          ) : null}
          {session.role === "dm" && (given || record.source) ? (
            <button
              type="button"
              data-action="record-copy-campaign"
              title="Copy it into the campaign, to change it there (the book's stays as it is)"
              onClick={() => void actions.copyToCampaign(record, book).catch((error) => setStatus(error instanceof Error ? error.message : "Could not copy that."))}
            >
              <Icon name="import" size={15} /> Copy to campaign
            </button>
          ) : null}
          {gm && !record.source ? (
            <>
              <button type="button" className="ghost" data-action="record-duplicate" title="Duplicate: a copy, named (copy)" aria-label="Duplicate" onClick={() => void actions.duplicate(record)}>
                <Icon name="plus" size={15} />
              </button>
              <button type="button" className="ghost" data-action="record-delete" title="Delete (Undo comes up for a moment)" aria-label="Delete" onClick={() => void actions.remove(record)}>
                <Icon name="trash" size={15} />
              </button>
            </>
          ) : null}
        </span>
      </header>
      {status ? <p className="hint" role="status">{status}</p> : null}
      {gm && record.type === "item" && !record.source ? <IdentifyBar session={session} record={record} /> : null}
      {table ? <TableRollBar session={session} record={record} book={book} /> : null}
      {CoreView ? (
        <CoreView session={session} record={record} editable={editing} />
      ) : editing && !Block ? (
        table ? <TableEditor session={session} record={record} /> : <RecordFields session={session} record={record} />
      ) : (
      <>
      {Block ? <Block session={session} record={record} /> : null}
      {grouped
        ? grouped.map((group, index) => (
            <section key={index} className="record-grouped" data-record-group={group.title}>
              {group.title ? <h4>{group.title}</h4> : null}
              <table className="record-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    {group.columns.map((column) => (
                      <th key={column}>{labelOf(column)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      <td>
                        {row.link && onLink ? (
                          <a href="#" className="record-link" onClick={(event) => (event.preventDefault(), onLink("", row.link.replace(/@\*$/, ""), row.name))}>
                            {row.name}
                          </a>
                        ) : (
                          row.name
                        )}
                      </td>
                      {group.columns.map((column) => (
                        <td key={column}>{row.cells[column] ?? ""}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        : null}
      {table ? (
        <table className="record-table" data-record-table>
          <thead>
            <tr>
              {table.dice ? <th>{table.dice}</th> : null}
              {table.labels.map((label, index) => (
                <th key={index}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr
                key={index}
                draggable
                data-table-row={index}
                title="Drag this result into chat, a note or a field of a sheet"
                onDragStart={(event) => {
                  // A result dragged into the chat's entry goes into the line being typed.
                  const said = row.results.filter(Boolean).join(" · ");
                  event.dataTransfer.setData(TABLE_RESULT_DRAG, said);
                  event.dataTransfer.setData("text/plain", said);
                  event.dataTransfer.effectAllowed = "copy";
                }}
              >
                {table.dice ? <td className="record-table-roll">{row.from === row.to ? row.from : `${row.from}-${row.to}`}</td> : null}
                {row.results.map((result, column) => (
                  <td key={column}>{result}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {Block ? null : abilities && STATS.some((stat) => abilities[stat]) ? (
        <div className="record-abilities">
          {STATS.map((stat) => (
            <span key={stat}>
              <b>{stat.slice(0, 3).toUpperCase()}</b> {abilities[stat]?.score ?? "-"}
              {abilities[stat]?.bonus !== undefined ? ` (${Number(abilities[stat]?.bonus) >= 0 ? "+" : ""}${abilities[stat]?.bonus})` : ""}
            </span>
          ))}
        </div>
      ) : null}
      {fields.length && !Block ? (
        <dl className="record-fields">
          {fields.map(([key, value]) => (
            <Fragment key={key}>
              <dt>{labelOf(key)}</dt>
              <dd>{value}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
      {lists.map(([key, rows]) => (
        <section key={key} className="record-list">
          <h4>{labelOf(key)}</h4>
          {rows.map((row, index) => (
            <p key={index}>
              <b>{row.name}.</b> {isText(row.desc) ? <FormattedText text={row.desc} onLink={onLink} /> : row.desc}
            </p>
          ))}
        </section>
      ))}
      {(Block ? [] : texts).map(([key, value]) => (
        <section key={key} className="record-text">
          {texts.length > 1 || key !== "description" ? <h4>{labelOf(key)}</h4> : null}
          <FormattedText text={value} onLink={onLink} onOpen={openLink} />
        </section>
      ))}
      </>
      )}
    </article>
  );
}

// A Foundry VTT export ("Export Data": an Actor, Item or JournalEntry as .json), picked from the computer; the
// same as dropping the file on the lists.
const isJsonFile = (file: File) => file.type === "application/json" || /\.json$/i.test(file.name);
function FoundryImportButton({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="ghost" data-action="foundry-import" aria-label="Import from Foundry" title="Import from Foundry: an Actor, Item or Journal Entry exported with Foundry's Export Data (.json); or drop the file on the list" onClick={() => input.current?.click()}>
        <Icon name="import" size={15} />
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}

// FG's Import NPC from text: a 5E stat block pasted (2014 or 2024), a campaign NPC made of it and opened.
function NpcImport({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  return (
    <details className="table-import npc-import">
      <summary>Import from a stat block (paste it)</summary>
      <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste a 5E stat block: its name on the first line, then size, type and alignment, AC, HP, the abilities…" aria-label="The stat block, pasted" rows={8} />
      <button
        type="button"
        data-action="npc-import"
        disabled={!text.trim()}
        onClick={() =>
          void session
            .content<TableRecord & { problems?: string[] }>("npc-import", { text })
            .then((record) => {
              setStatus(record.problems?.length ? `Made ${record.name}. Not found: ${record.problems.join(" ")}` : `Made ${record.name}.`);
              setText("");
              onMade(record);
            })
            .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not read that."))
        }
      >
        Import
      </button>
      {status ? <p className="hint" role="status">{status}</p> : null}
    </details>
  );
}

// FG's Item Forge: base items and templates (item templates, or items and spells used as them) merged by the
// game's forge rules into new campaign items. Drag records onto Base items or Templates, or pick them by name.
const FORGE_TYPES = ["item", "itemtemplate", "spell"];
const BONUS_CHOICE = /,?\s*\+1,\s*\+2,?\s*or\s*\+3$/i;
function ItemForge({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [bases, setBases] = useState<string[]>([]);
  const [templates, setTemplates] = useState<string[]>([]);
  const [bonus, setBonus] = useState(1);
  const [status, setStatus] = useState("");
  // The names to pick from (an active book's thousand and more), made only while the forge is open.
  const [open, setOpen] = useState(false);
  const own = useId();
  const byName = useMemo(
    () => new Map(open ? Object.values(session.records).filter((record) => FORGE_TYPES.includes(record.type)).map((record) => [`${record.name}${record.source ? ` (${record.source})` : ""}`, record]) : []),
    [open, session.records],
  );
  const accepts = (link: QuickSlot) => link.kind === "record" && FORGE_TYPES.includes(session.records[link.record]?.type ?? "");
  const add = (set: (fn: (list: string[]) => string[]) => void, id: string) => set((list) => (list.includes(id) ? list : [...list, id].slice(0, 20)));
  const choice = templates.some((id) => BONUS_CHOICE.test(session.records[id]?.name ?? ""));
  const slot = (label: string, ids: string[], set: typeof setBases, which: string, spellsToo: boolean) => (
    <DropZone label={which} accepts={(link) => accepts(link) && link.kind === "record" && (spellsToo || session.records[link.record]?.type !== "spell")} onLink={(link) => link.kind === "record" && add(set, link.record)}>
      <div className="forge-slot" data-forge={which}>
        <strong>{label}</strong>
        {ids.length ? (
          <ul>
            {ids.map((id) => (
              <li key={id}>
                <span className="records-name" {...slotDrag({ kind: "record", record: id, label: session.records[id]?.name ?? id })}>{session.records[id]?.name ?? id}</span>
                <button type="button" className="ghost" title="Take out" aria-label={`Take ${session.records[id]?.name ?? "it"} out`} onClick={() => set((list) => list.filter((other) => other !== id))}>
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">{spellsToo ? "Drop templates, magic items or spells here" : "Drop items here"}</p>
        )}
        <form
          className="cc-inline"
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem("pick") as HTMLInputElement;
            const record = byName.get(input.value);
            if (!record || (!spellsToo && record.type === "spell")) return setStatus(`No ${spellsToo ? "item, template or spell" : "item"} named ${input.value}.`);
            add(set, record.id);
            input.value = "";
          }}
        >
          <label htmlFor={`${own}-${which}`} className="sr-only">
            Add to {label} by name
          </label>
          <input id={`${own}-${which}`} name="pick" list={`${own}-names`} placeholder="Name…" autoComplete="off" data-forge-pick={which} />
          <button type="submit" title={`Add to ${label}`} aria-label={`Add to ${label}`}>
            <Icon name="plus" />
          </button>
        </form>
      </div>
    </DropZone>
  );
  return (
    <details className="table-import item-forge" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Item Forge</summary>
      <datalist id={`${own}-names`} data-forge-names="">
        {[...byName.keys()].map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="forge-slots">
        {slot("Base items", bases, setBases, "bases", false)}
        {slot("Templates", templates, setTemplates, "templates", true)}
      </div>
      <div className="cc-inline">
        {choice ? (
          <label>
            Bonus{" "}
            <select value={bonus} onChange={(event) => setBonus(Number(event.target.value))} data-forge="bonus">
              <option value={1}>+1</option>
              <option value={2}>+2</option>
              <option value={3}>+3</option>
            </select>
          </label>
        ) : null}
        <button
          type="button"
          data-action="item-forge"
          disabled={!templates.length || (!bases.length && templates.length < 2)}
          onClick={() =>
            void session
              .content<{ made: TableRecord[]; problems: string[] }>("item-forge", { base: bases, templates, bonus })
              .then(({ made, problems }) => {
                setStatus(`Forged ${made.map((record) => record.name).join(", ")}.${problems.length ? ` ${problems.join(" ")}` : ""}`);
                if (made[0]) onMade(made[0]);
              })
              .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not forge that."))
          }
        >
          Forge
        </button>
        <button type="button" className="ghost" data-action="item-forge-reset" disabled={!bases.length && !templates.length} onClick={() => (setBases([]), setTemplates([]), setStatus(""))}>
          Reset
        </button>
      </div>
      <p className="hint" role="status">
        {status}
      </p>
    </details>
  );
}

// FG's race import: a race pasted as text, a campaign race (and its subraces) made of it and opened.
function RaceImport({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const own = useId();
  return (
    <details className="table-import race-import">
      <summary>Import a race (paste it)</summary>
      <label htmlFor={own} className="sr-only">
        The race, pasted
      </label>
      <textarea id={own} value={text} onChange={(event) => setText(event.target.value)} placeholder={"Paste a race: its name on the first line, its description, then \u201c<Race> Traits\u201d and each trait (Darkvision. You have\u2026); subraces after (High Elf, or Drow Traits)"} rows={8} />
      <button
        type="button"
        data-action="race-import"
        disabled={!text.trim()}
        onClick={() =>
          void session
            .content<TableRecord & { subraces?: TableRecord[]; problems?: string[] }>("race-import", { text })
            .then((record) => {
              const subs = record.subraces?.length ? ` and ${record.subraces.map((sub) => sub.name).join(", ")}` : "";
              setStatus(`Made ${record.name}${subs}.${record.problems?.length ? ` ${record.problems.join(" ")}` : ""}`);
              setText("");
              onMade(record);
            })
            .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not read that."))
        }
      >
        Import
      </button>
      <p className="hint" role="status">
        {status}
      </p>
    </details>
  );
}

// FG's Import Item: a table of items and their descriptions, or magic items as the books print them, made into
// campaign items (the first opened).
function ItemImport({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [list, setList] = useState("");
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const own = useId();
  return (
    <details className="table-import item-import">
      <summary>Import items (paste them)</summary>
      <label htmlFor={`${own}-text`}>Magic items as printed, or the table's descriptions</label>
      <textarea id={`${own}-text`} value={text} onChange={(event) => setText(event.target.value)} placeholder={"Flame Tongue\nWeapon (Any Melee Weapon), Rare (Requires Attunement)\nWhile holding this magic weapon\u2026"} rows={7} />
      <label htmlFor={`${own}-list`}>A table of items (optional)</label>
      <textarea id={`${own}-list`} value={list} onChange={(event) => setList(event.target.value)} placeholder={"Weapon\nMartial Melee Weapons\nName | Damage | Properties | Mastery | Weight | Cost\nLongsword | 1d8 Slashing | Versatile (1d10) | Sap | 3 lb. | 15 GP"} rows={5} />
      <button
        type="button"
        data-action="item-import"
        disabled={!text.trim() && !list.trim()}
        onClick={() =>
          void session
            .content<{ made: TableRecord[]; problems: string[] }>("item-import", { list, text })
            .then(({ made, problems }) => {
              setStatus(`Made ${made.length} item${made.length === 1 ? "" : "s"}: ${made.map((record) => record.name).join(", ")}.${problems.length ? ` ${problems.join(" ")}` : ""}`);
              setList("");
              setText("");
              if (made[0]) onMade(made[0]);
            })
            .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not read that."))
        }
      >
        Import
      </button>
      <p className="hint" role="status">
        {status}
      </p>
    </details>
  );
}
