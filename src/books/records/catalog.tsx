import { tableFormula } from "../../../shared/tables/roll.mjs";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import type { TableRecord } from "../../session/useSession";
import { recordLabel } from "../../rulesets/statblocks";

// FG's campaign lists (the sidebar's Campaign and Character groups, each a
// master index): the records of this campaign and its active books, a list per
// kind, grouped by category. The GM sees them all and shares one with the
// players or hides it again (FG's Share and Unshare, and the list's sharing
// icon); the All / Shared button shows only what is shared. A player sees only
// what is shared with them (FG's player lists), read only. A name opens the
// record; it is a link (drag it to a quick slot, a note or a story).

// The lists, in FG's order: what a record's type (and, for C&C's packages, its
// package type) is listed under.
export const LISTS: { id: string; label: string; group: string }[] = [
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
export const plainField = (key: string) => (data: Record<string, unknown>) => String(data[key] ?? "").replace(/<[^>]+>/g, "").trim();
export const crValue = (value: string) => (/^\d+\/\d+$/.test(value) ? Number(value.split("/")[0]) / Number(value.split("/")[1]) : Number(value) || 0);
export const FIELD_FILTERS: Record<string, FieldFilter[]> = {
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

export const NOT_LISTED = new Set(["character", "party", "note", "siegegame", "fatetable"]);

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
export function recordFor(list: string, name: string, ruleset = "") {
  const [type, kind] = list.split(":");
  const packStarter = ruleset ? (rulesetFor(ruleset).records?.[type] as { starter?: Record<string, unknown> } | undefined)?.starter : undefined;
  return { type, name, visibility: "gm" as const, data: kind ? { packagetype: kind[0].toUpperCase() + kind.slice(1) } : { ...(STARTER[type] ?? {}), ...(packStarter ?? {}) } };
}

// FG's grouped list (a 5E book's Armor Table, Weapons Table): sections, each a
// table of its items' short fields, an item's name its link.
type GroupRow = { name: string; link: string; cells: Record<string, string> };
export function groupsOf(data: Record<string, unknown>) {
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

// A rollable table (its column labels, die and rows of results + optional record links).
export const TABLE_FIELDS = /^(tablerows|labelcol[0-9]+|resultscols|dice|mod|hiderollresults|output|table_positionoffset|description)$/;
export type TableCellLink = { class: string; recordname: string };
export function tableOf(data: Record<string, unknown>) {
  const rowsIn = data.tablerows;
  if (!rowsIn || typeof rowsIn !== "object") return null;
  const columns = Math.max(1, Number(data.resultscols) || 1);
  const labels = Array.from({ length: columns }, (_, index) => String(data[`labelcol${index + 1}`] ?? (columns === 1 ? "Result" : "")));
  const rows = Object.values(rowsIn as Record<string, { fromrange?: number; torange?: number; results?: Record<string, { result?: string; resultlink?: TableCellLink }> }>)
    .map((row) => {
      const keys = Object.keys(row.results ?? {}).sort();
      return {
        from: Number(row.fromrange) || 0,
        to: Number(row.torange) || Number(row.fromrange) || 0,
        results: Array.from({ length: columns }, (_, i) => String(row.results?.[keys[i]]?.result ?? "")),
        links: Array.from({ length: columns }, (_, i) => {
          const lnk = row.results?.[keys[i]]?.resultlink;
          return lnk?.recordname ? { class: String(lnk.class ?? ""), recordname: String(lnk.recordname) } : null;
        }),
      };
    })
    .sort((a, b) => a.from - b.from);
  // The die as the roll works it out when the table names none (e.g. 1d10 from rows 1 to 10).
  return { dice: String(data.dice ?? "").trim() || tableFormula(data), labels, rows };
}

export function listOf(record: TableRecord) {
  if (record.type === "siegepackage") {
    const kind = String(record.data.packagetype ?? "").toLowerCase();
    if (kind === "class" || kind === "race") return `siegepackage:${kind}`;
  }
  return record.type;
}
export function listLabel(id: string) {
  return LISTS.find((item) => item.id === id)?.label ?? id.replace(/^siegepackage:/, "").replace(/[_-]+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

// Shared: with everyone, or with some of the players.
export const shared = (record: TableRecord) => record.visibility === "all" || (Array.isArray(record.visibility) && record.visibility.length > 0);
export const PAGE_SIZE = 50;

// Icon shown on the left circular drag-link handle of every record row and open record page.
export function listIcon(id: string): string {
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
export function recordMeta(record: TableRecord, category: string, sub: string): string {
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
export function shortBookLabel(source: string): string {
  return source.replace(/^Pathfinder\s+RPG\s*-\s*/i, "").replace(/^Pathfinder\s+/i, "PF ");
}

// The lists the sidebar shows in a group (FG's Campaign and Character
// categories): those this table has records for, in FG's order.
// A game's own word for a list (its manifest's records: Descending Darkness calls species "Kin").
export function sidebarLists(records: Record<string, TableRecord>, group: string, ruleset = "") {
  const present = new Set<string>();
  for (const record of Object.values(records)) if (!NOT_LISTED.has(record.type)) present.add(listOf(record));
  const builtInIds = new Set(LISTS.map((item) => item.id));
  const out = LISTS.filter((item) => item.group === group && present.has(item.id)).map((item) => ({ id: item.id, label: recordLabel(ruleset, item.id) ?? item.label, icon: undefined as string | undefined }));
  const declared = ruleset ? rulesetFor(ruleset).records : undefined;
  if (declared && typeof declared === "object") {
    for (const [id, spec] of Object.entries(declared)) {
      if (!id || NOT_LISTED.has(id) || builtInIds.has(id)) continue;
      const specObj = spec && typeof spec === "object" ? (spec as { label?: string; group?: string; icon?: string }) : {};
      const itemGroup = specObj.group || "Character";
      if (itemGroup !== group) continue;
      out.push({
        id,
        label: specObj.label || (typeof spec === "string" ? spec : listLabel(id)),
        icon: specObj.icon,
      });
    }
  }
  return out;
}

// only: the sidebar's list (one window a list, as FG's); without it, every
// list with a button for each.
// FG 5E's equipment table windows by link class: the Items list's type each opens on (as electron/books.cjs).
export const EQUIPMENT_TABLES: Record<string, string> = {
  reference_armortable: "Armor & Shields",
  reference_weapontable: "Weapons",
  reference_adventuringgeartable: "Adventuring Gear",
  reference_mountsandotheranimalstable: "Mounts & Vehicles",
  reference_waterbornevehiclestable: "Mounts & Vehicles",
};
