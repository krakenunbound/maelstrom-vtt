// The campaign's own content, on the host: copies of records (FG's
// Duplicate, and Copy to campaign for a book's), the campaign's story (FG's
// story records, with pages), random tables (rolled, made, imported from
// pasted text), item identification, encounters (FG's battle records),
// treasure parcels and quests. Every action is one function taking the
// table's agent handle (what the GM and the agent act through), so the
// table's message and the agent's tool go the same way.
const { rollTable, flatResults, resultWords, parseTableText, isTable } = require("../shared/tables/roll.mjs");
const { calculateEncounterStats } = require("../shared/rulesets/encounterMath.mjs");
const { plainOf } = require("../shared/text/formatted.mjs");
const { unidentified, itemName } = require("./records.cjs");

const text = (value, max = 120) => String(value ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
const rows = (value) => Object.entries(value && typeof value === "object" ? value : {}).filter(([, row]) => row && typeof row === "object");
// The next free row key (one taken out leaves a gap, so the count alone may name a row still there).
const nextKey = (list) => {
  let n = Object.keys(list ?? {}).length + 1;
  while (`id-${String(n).padStart(5, "0")}` in (list ?? {})) n += 1;
  return `id-${String(n).padStart(5, "0")}`;
};
const must = (table, id, type) => {
  const record = table.records.get(String(id ?? ""));
  if (!record || (type && ![].concat(type).includes(record.type))) throw new Error(`No ${[].concat(type ?? "record").join(" or ")} ${id ?? ""}.`);
  return record;
};

// --- Copies -------------------------------------------------------------------

// FG's Duplicate (a campaign record, "(copy)") and Copy to campaign (a book's
// record, its own name, the book's path dropped so it is the campaign's own).
// A book keeps some kinds under FG's module section names (shared/packs/exportable.mjs BOOK_TYPE: a parcel is
// "treasureparcels", a table "tables"); copied into the campaign, each is the campaign's kind again, so its list and
// its window find it (any module's, every conversion's).
const CAMPAIGN_TYPE = { treasureparcels: "treasureparcel", tables: "table" };
const asCampaign = (record) => (CAMPAIGN_TYPE[record.type] ? { ...record, type: CAMPAIGN_TYPE[record.type] } : record);
async function copyRecord(table, { id, name, book, path }, readBook = table.readBookRecord) {
  if (book && path) {
    const found = await readBook?.(book, path);
    if (!found) throw new Error(`No record ${path} in ${book}.`);
    return table.records.duplicate("", table.seat, { name: name ?? found.name, record: asCampaign(found) });
  }
  const record = must(table, id);
  if (record.source && CAMPAIGN_TYPE[record.type]) return table.records.duplicate("", table.seat, { name: name ?? record.name, record: asCampaign(record) });
  return table.records.duplicate(record.id, table.seat, { name: name ?? (record.source ? record.name : `${record.name} (copy)`) });
}

// FG's Revert: a book's record as its book has it again, the GM's changes to it dropped.
async function revertRecord(table, { id }, readBook = table.readBookRecord) {
  const record = must(table, id);
  const bookPath = typeof record.data?.fgPath === "string" ? record.data.fgPath : "";
  if (!record.source || !bookPath) throw new Error(`${record.name} is the campaign's own: there is no book's to go back to.`);
  const found = await readBook?.(record.source, bookPath);
  if (!found) throw new Error(`${record.source} has no ${bookPath} now (is the book active?).`);
  return table.records.update(record.id, { name: found.name, data: found.data }, table.seat, { replace: true });
}

// --- Story --------------------------------------------------------------------
// A story record (FG's story, with the Story Template's pages): its chapter
// (the list's category), its order in it, and its pages in order: text (FG's
// formatted text), a picture (a link), or a book page (a link).

// Kinds: text; columns (two texts side by side); header (a title line); image, imageleft and
// imageright (a picture alone, or beside text); page (a book page); separator (a divider).
// A block may have a frame (one of FRAMES; books' own frame names too) and a background colour.
const BLOCK_KINDS = new Set(["text", "columns", "header", "image", "imageleft", "imageright", "page", "separator"]);
const FRAMES = new Set(["parchment", "boxed", "sea", "sidebar", "note", "warning", "stone", "picture", "text1", "text2", "text3", "text4", "text5", "book", "page", "pink", "blue", "brown", "green", "yellow"]);
const SEPARATORS = new Set(["scroll", "knot", "rule", "stars"]);
const LINKED = new Set(["image", "imageleft", "imageright", "page"]);
const WORDS = new Set(["text", "columns", "imageleft", "imageright"]);
function cleanBlocks(blocks) {
  return (Array.isArray(blocks) ? blocks : [])
    .slice(0, 200)
    .filter((block) => block && BLOCK_KINDS.has(block.kind))
    .map((block) => {
      const out = { kind: block.kind };
      if (block.kind === "separator") out.style = SEPARATORS.has(block.style) ? block.style : "scroll";
      else if (block.kind === "header") out.text = String(block.text ?? "").replace(/<[^>]*>/g, "").slice(0, 200);
      else if (WORDS.has(block.kind)) out.text = String(block.text ?? "");
      if (block.kind === "columns") out.text2 = String(block.text2 ?? "");
      if (LINKED.has(block.kind)) out.link = block.link && typeof block.link === "object" ? block.link : null;
      if (block.kind !== "separator" && FRAMES.has(block.frame)) out.frame = block.frame;
      if (block.kind !== "separator" && /^#[0-9a-f]{6}$/i.test(String(block.color ?? ""))) out.color = String(block.color).toLowerCase();
      return out;
    });
}
// FG's story templates: the template's words with each [Table name] (or [Table name|column]) rolled on that table,
// each [1d6] rolled, [2x] before a table rolling it that many times; the words a new story (the template stays).
function storyFromTemplate(table, args) {
  const template = String(args.template ?? "");
  if (!template.trim()) throw new Error("What template? Words with [Table name] in them.");
  let times = 1;
  const filled = template.replace(/\[([^\]\[]{1,80})\]/g, (whole, inside) => {
    const spec = String(inside).trim();
    const many = /^(\d{1,2})x$/i.exec(spec);
    if (many) {
      times = Math.min(20, Number(many[1]));
      return "";
    }
    if (/^[\d\s+\-dD*]+$/.test(spec) && /d/i.test(spec)) {
      try {
        return String(table.dice.roll(spec.replace(/\s+/g, "")).total);
      } catch {
        return whole;
      }
    }
    const [name, column] = spec.split("|").map((part) => part.trim());
    const target = findTable(table, { name });
    if (!target) return whole;
    const words = [];
    for (let step = 0; step < times; step++) {
      const roll = rollTable(target.data, { name: target.name, roll: (formula) => table.dice.roll(formula), find: (link) => findTable(table, link), ...(column ? { column } : {}) });
      words.push(plainOf(resultWords(roll)));
    }
    times = 1;
    return words.join(", ");
  });
  return storyAction(table, { action: "create", name: text(args.name) || "From a template", text: filled.split(/\n{2,}/).map((part) => `<p>${part.replace(/\n/g, "<br>")}</p>`).join("") });
}
function storyAction(table, args) {
  const action = String(args.action ?? "");
  if (action === "generate") return storyFromTemplate(table, args);
  if (action === "create") {
    const blocks = cleanBlocks(args.blocks ?? (args.text ? [{ kind: "text", text: args.text }] : [{ kind: "text", text: "" }]));
    return table.records.create({ type: "story", name: text(args.name) || "New story", visibility: args.visibility ?? "gm", data: { chapter: text(args.chapter, 80), order: Number(args.order) || 0, blocks } }, table.seat);
  }
  if (action === "copy") {
    // An adventure's story entry (FG's Story list, read from the module) as the campaign's own.
    const library = require("./library.cjs");
    const entry = library.find(library.moduleOf(String(args.path ?? "")), String(args.path ?? ""));
    const words = typeof entry.data.text === "string" ? entry.data.text : "";
    return table.records.create({ type: "story", name: text(args.name) || entry.name, visibility: "gm", data: { chapter: text(entry.data.fgCategory, 80), order: 0, blocks: [{ kind: "text", text: words }] } }, table.seat);
  }
  const record = must(table, args.id, "story");
  if (action === "set") {
    const data = {};
    if (args.chapter !== undefined) data.chapter = text(args.chapter, 80);
    if (args.order !== undefined) data.order = Number(args.order) || 0;
    if (args.blocks !== undefined) data.blocks = cleanBlocks(args.blocks);
    return table.records.update(record.id, { ...(args.name !== undefined ? { name: text(args.name) } : {}), data }, table.seat);
  }
  if (action === "add-block") {
    const blocks = cleanBlocks(record.data.blocks);
    const block = cleanBlocks([{ kind: args.kind ?? "text", text: args.text, text2: args.text2, link: args.link, frame: args.frame, color: args.color, style: args.style }])[0];
    if (!block) throw new Error("A page is text, columns, header, image, imageleft, imageright, page or separator.");
    const at = Number.isInteger(args.at) ? Math.max(0, Math.min(blocks.length, args.at)) : blocks.length;
    blocks.splice(at, 0, block);
    return table.records.update(record.id, { data: { blocks } }, table.seat);
  }
  if (action === "remove-block") {
    const blocks = cleanBlocks(record.data.blocks).filter((_, index) => index !== Number(args.at));
    return table.records.update(record.id, { data: { blocks } }, table.seat);
  }
  if (action === "set-block") {
    // One page changed: its words, its frame, its colour (null clears it), its separator style.
    const blocks = cleanBlocks(record.data.blocks);
    const at = Number(args.at);
    if (!blocks[at]) throw new Error(`No page ${at}.`);
    const next = { ...blocks[at] };
    for (const key of ["text", "text2", "link", "frame", "color", "style"]) if (args[key] !== undefined) next[key] = args[key];
    if (args.frame === "" || args.frame === null) delete next.frame;
    if (args.color === "" || args.color === null) delete next.color;
    blocks[at] = cleanBlocks([next])[0];
    return table.records.update(record.id, { data: { blocks } }, table.seat);
  }
  throw new Error("kraken_story does create, copy, set, add-block, set-block or remove-block.");
}

// --- Random tables ------------------------------------------------------------

const TABLE_TYPES = new Set(["table", "tables"]);
// A table by a link: a campaign record's id, a book path (FG's recordname), or a name.
// seat: a player's (only the campaign's tables shared with them); none, the GM's (the active books' too).
function findTable(table, link, seat = null) {
  const want = String(link?.recordname ?? link?.id ?? "").trim();
  const name = String(link?.name ?? "").trim().toLowerCase();
  const player = seat && seat.role !== "dm";
  const campaign = table.records.list(player ? { seat } : {}).filter((record) => isTable(record.data));
  // A book's table linked as an older copy of it kept it ("tables.x@DD Dungeon Masters Guide", where the book now has
  // "reference.tables.x"): the same table. Match exact id/fgPath and book-qualified links before unqualified fallbacks.
  const bare = (value) => String(value ?? "").replace(/@.*$/, "").replace(/^reference\./, "");
  const bookOf = (value) => {
    const at = String(value ?? "").indexOf("@");
    return at >= 0 ? String(value).slice(at + 1).trim().toLowerCase() : "";
  };
  const wantBook = bookOf(want);
  const wantBare = bare(want);
  const exactOf = (record) => Boolean(want && (record.id === want || record.data?.fgPath === want));
  const qualifiedOf = (record) => {
    if (!want || !wantBook) return false;
    if (bare(record.data?.fgPath) !== wantBare) return false;
    const recBook = bookOf(record.data?.fgPath) || String(record.source ?? "").trim().toLowerCase();
    return Boolean(recBook && (recBook === wantBook || recBook.includes(wantBook) || wantBook.includes(recBook)));
  };
  const fallbackOf = (record) => (want && !wantBook && bare(record.data?.fgPath) === wantBare) || (name && record.name.toLowerCase() === name);
  const bareAnyOf = (record) => Boolean(want && wantBook && bare(record.data?.fgPath) === wantBare);
  const books = table.bookTables?.(player ? { shared: true } : undefined) ?? [];
  // A player: the campaign's tables shared with them, then those of the books shared with them (a handbook's).
  const found =
    campaign.find(exactOf) ??
    books.find(exactOf) ??
    campaign.find(qualifiedOf) ??
    books.find(qualifiedOf) ??
    campaign.find(fallbackOf) ??
    books.find(fallbackOf) ??
    campaign.find(bareAnyOf) ??
    books.find(bareAnyOf);
  return found ? { name: found.name, data: found.data, id: found.id } : null;
}
// The table asked for: a record (id), a book's (path), or by name; a player only one they can see.
function tableTarget(table, args, seat) {
  // Older readers sent the entire table. For a book, accept only its
  // reference and always use the host's current copy and permissions.
  if (args.book) {
    const record = table.readTableRecord(String(args.book), String(args.path ?? args.data?.fgPath ?? ""), seat);
    if (!record || !isTable(record.data)) throw new Error("That table is no longer in this book.");
    return record;
  }
  // Standalone inline tables have no backing book or campaign record.
  if (args.data && isTable(args.data)) return { name: text(args.name) || "Table", data: args.data, id: "" };
  if (args.id) {
    const record = table.records.get(String(args.id), seat);
    if (!record || !isTable(record.data)) throw new Error(`No table ${args.id}.`);
    return { name: record.name, data: record.data, id: record.id };
  }
  if (args.path) {
    // An adventure's table (the Library's) is the GM's.
    if (seat && seat.role !== "dm") throw new Error("That table is the GM's.");
    const library = require("./library.cjs");
    const source = library.moduleOf(String(args.path));
    table.requireActiveBook(source);
    const record = library.find(source, String(args.path));
    return { name: record.name, data: record.data, id: record.id };
  }
  let found = findTable(table, { name: args.name }, seat);
  // A table a record the seat can see names as its own (a background's supporting tables of traits, ideals, bonds and
  // flaws, which the character wizard rolls): rolled from the active books, shared with the players or not. Only a
  // record the player did not write names one (their own note could name any of the GM's tables).
  if (!found && seat && seat.role !== "dm") {
    const wanted = String(args.name ?? "").trim().toLowerCase();
    const names = (record) => String(record.data?.supportingtables ?? "").split(",").some((item) => item.trim().toLowerCase() === wanted);
    const named = wanted !== "" && table.records.list({ seat }).some((record) => record.owner === "" && names(record));
    const book = named ? (table.bookTables?.() ?? []).find((record) => record.name.toLowerCase() === wanted) : null;
    if (book) found = { name: book.name, data: book.data, id: book.id };
  }
  if (!found) throw new Error(`No table called ${args.name ?? ""}.`);
  return found;
}
// Rolls a table on the host's dice (FG's table roll and /rollon): its card in
// chat with what it rolled, a result's link kept with it, linked tables
// rolled in turn; hide (or the table's "hide roll results"): the GM's alone.
// output "parcel" (or the table's own output): the results into a new
// treasure parcel (FG's table output to a parcel).
function rollOn(table, args, seat = table.seat, from = "GM") {
  const target = tableTarget(table, args, seat);
  const player = seat.role !== "dm";
  if (player && args.output) throw new Error("Only the GM rolls a table into a parcel, a story or an encounter.");
  const customMod = args.mod !== undefined && args.mod !== "" && Number.isFinite(Number(args.mod)) ? Number(args.mod) : null;
  const rollData = customMod !== null ? { ...target.data, mod: customMod } : target.data;
  let customDice = typeof args.dice === "string" && args.dice.trim() ? args.dice.trim() : undefined;
  if (customDice && customMod !== null && customMod !== 0 && !/[+-]\s*\d+\s*$/.test(customDice)) {
    customDice = `${customDice}${customMod > 0 ? "+" : ""}${customMod}`;
  }
  const secretOverride = !player && typeof args.hide === "boolean" ? args.hide : args.hide === true ? true : undefined;
  const roll = rollTable(rollData, { name: target.name, roll: (formula) => table.dice.roll(formula), find: (link) => findTable(table, link, seat), column: args.column, dice: customDice, secret: secretOverride });
  const post = (one) => {
    const links = one.results.filter((result) => result.link).map((result) => ({ class: result.link.class, recordname: result.link.recordname, name: plainOf(result.text) }));
    const words = plainOf(resultWords(one));
    const tableColumns = one.results
      .map((result) => ({ label: String(result.label ?? "").trim(), text: plainOf(result.text) }))
      .filter((item) => item.text);
    table.postRoll(one.rolled, `[TABLE] ${one.name} = ${one.total}: ${words}`, from, one.secret, {
      tableName: one.name,
      tableText: words.slice(0, 2000),
      ...(tableColumns.length ? { tableColumns } : {}),
      ...(links.length ? { links } : {}),
    });
    one.nested.forEach(post);
  };
  post(roll);
  const bookHint = String(args.book ?? "").trim() || String(target.data?.fgPath ?? "").split("@").slice(1).join("@");
  const output = player ? "" : String(args.output ?? target.data.output ?? "");
  const parcel = output === "parcel" ? parcelFromRoll(table, roll, bookHint) : null;
  // Table output to a story (the results as a new story's text) or an encounter (linked encounters or NPCs).
  const story = output === "story" ? storyFromRoll(table, roll, bookHint) : null;
  const encounter = output === "encounter" ? encounterFromRoll(table, roll, bookHint) : null;
  const generated = encounter
    ? { id: encounter.id, name: encounter.name, type: "battle" }
    : parcel
      ? { id: parcel.id, name: parcel.name, type: "treasureparcel" }
      : story
        ? { id: story.id, name: story.name, type: "story" }
        : null;
  // A hidden roll's results are the GM's: a player who rolled it is told only that it was rolled.
  if (player && roll.secret) return { table: target.name, secret: true };
  return { table: target.name, roll: roll.total, result: plainOf(resultWords(roll)), results: flatResults(roll).map((result) => ({ table: result.table, label: result.label, text: plainOf(result.text), link: result.link })), secret: roll.secret, ...(parcel ? { parcel: parcel.id } : {}), ...(story ? { story: story.id } : {}), ...(encounter ? { encounter: encounter.id } : {}), ...(generated ? { generated } : {}) };
}
function tableAction(table, args, seat = table.seat, from = "GM") {
  const action = String(args.action ?? "roll");
  if (action === "roll") return rollOn(table, args, seat, from);
  if (seat.role !== "dm") throw new Error("Only the GM makes and changes tables.");
  if (action === "create") {
    const data = { dice: text(args.dice, 40), mod: Number(args.mod) || 0, hiderollresults: 1, resultscols: 1, labelcol1: "Result", tablerows: {}, ...(args.data && typeof args.data === "object" ? args.data : {}) };
    return table.records.create({ type: "table", name: text(args.name) || "New table", visibility: args.visibility ?? "gm", data }, table.seat);
  }
  if (action === "import") {
    const data = parseTableText(String(args.text ?? "").slice(0, 200000), { delimiter: args.delimiter ?? "", header: args.header === true, ranges: args.ranges === true });
    if (!rows(data.tablerows).length) throw new Error("Nothing to import: paste the table's rows.");
    return table.records.create({ type: "table", name: text(args.name) || "Imported table", visibility: "gm", data: { dice: "", mod: 0, ...data } }, table.seat);
  }
  const record = must(table, args.id);
  if (!isTable(record.data) && !TABLE_TYPES.has(record.type)) throw new Error(`${record.name} is not a table.`);
  // edit: the whole table (rows, ranges, columns, die), as the table editor saves it.
  if (action === "edit") {
    const patch = {};
    for (const key of ["dice", "mod", "resultscols", "hiderollresults", "output", "description"]) if (args[key] !== undefined) patch[key] = args[key];
    if (args.labels) Object.assign(patch, ...[].concat(args.labels).slice(0, 30).map((label, index) => ({ [`labelcol${index + 1}`]: text(label, 80) })));
    if (args.rows) patch.tablerows = rowsFromList(args.rows);
    const data = { ...record.data, ...patch };
    return table.records.update(record.id, { ...(args.name !== undefined ? { name: text(args.name) } : {}), data }, table.seat, { replace: true });
  }
  throw new Error("kraken_table does roll, create, edit or import.");
}
// The editor's rows ([{ from, to, results: [text...] }]) as FG's tablerows.
function rowsFromList(list) {
  const out = {};
  [].concat(list).slice(0, 1000).forEach((row, index) => {
    const results = {};
    [].concat(row?.results ?? []).slice(0, 30).forEach((cell, at) => {
      const value = cell && typeof cell === "object" ? cell : { result: cell };
      results[`id-${String(at + 1).padStart(5, "0")}`] = { result: String(value.result ?? "").slice(0, 4000), ...(value.resultlink?.recordname ? { resultlink: { class: text(value.resultlink.class, 40), recordname: text(value.resultlink.recordname, 300) } } : {}) };
    });
    const from = Number(row?.from) || index + 1;
    out[`id-${String(index + 1).padStart(5, "0")}`] = { fromrange: from, torange: Number(row?.to) || from, results };
  });
  return out;
}

// --- Identification -----------------------------------------------------------
// FG's Identified toggle (the GM's): an item record, or an item in a
// character's gear or the party's parcel. Unidentified, the players see its
// unidentified name and notes only (records.cjs viewFor).
function identify(table, { id, item, on = true, name, notes }) {
  const record = must(table, id);
  const flag = on ? 1 : 0;
  const words = { ...(name !== undefined ? { nonid_name: text(name) } : {}), ...(notes !== undefined ? { nonid_notes: String(notes).slice(0, 4000) } : {}) };
  if (!item) {
    if (record.type !== "item") throw new Error(`${record.name} is not an item: name the item in it (item).`);
    return table.records.update(record.id, { data: { isidentified: flag, ...words } }, table.seat);
  }
  const key = String(item);
  const list = record.type === "party" ? "parcel" : "inventorylist";
  const holder = record.type === "party" ? record.data.parcel?.items : (record.type === "treasureparcel" || record.type === "treasureparcels") ? record.data.itemlist : record.data.inventorylist;
  const row = holder?.[key];
  if (!row) throw new Error(`No item ${key} in ${record.name}.`);
  const patch = row.item && typeof row.item === "object" ? { item: { isidentified: flag, ...words } } : { isidentified: flag, ...words };
  // The party's parcel also keeps its own Identified mark (party.cjs identifyParcel), which the players' parcel reads first.
  if (record.type === "party") patch.identified = flag;
  const data = record.type === "party" ? { parcel: { items: { [key]: patch } } } : (record.type === "treasureparcel" || record.type === "treasureparcels") ? { itemlist: { [key]: patch } } : { [list]: { [key]: patch } };
  return table.records.update(record.id, { data }, table.seat);
}

// --- Treasure parcels ---------------------------------------------------------
// A parcel (FG's treasure parcel): items (each the item's whole record, its
// identification kept) and coins in the game's money.
function newParcel(table, name) {
  return table.records.create({ type: "treasureparcel", name: text(name) || "Treasure", visibility: "gm", data: { itemlist: {}, coinlist: {} } }, table.seat);
}
// Resolve a table result link (campaign record id, "book|path", "path@Module", or relative path inside bookHint).
function resolveLinkedRecord(table, link, bookHint = "") {
  const raw = String(link?.recordname ?? "").replace(/@\*$/, "").trim();
  if (!raw) return null;
  const direct = table.records.get(raw);
  if (direct) return direct;
  let pathStr = raw;
  let mod = bookHint;
  if (raw.includes("|")) {
    const pipe = raw.indexOf("|");
    mod = raw.slice(0, pipe).trim() || mod;
    pathStr = raw.slice(pipe + 1).trim();
  }
  if (pathStr.includes("@")) {
    mod = pathStr.split("@").slice(1).join("@").trim() || mod;
  } else if (mod) {
    pathStr = `${pathStr}@${mod}`;
  }
  const live = table.records.list().find((r) => r.data?.fgPath === pathStr || r.data?.fgPath === raw);
  if (live) return live;
  if (pathStr.includes("@")) {
    try {
      const library = require("./library.cjs");
      return library.find(library.moduleOf(pathStr), pathStr);
    } catch {
      return null;
    }
  }
  return null;
}
// Parse a leading count or dice expression from a table result ("1d4+2 giant rats", "2d4 zombies", "1-2 bugbears", "3 Goblins").
function countExprFromText(words) {
  const s = String(words ?? "").trim();
  const dice = /^(\d*d\d+(?:\s*[+-]\s*\d+)?)\b/i.exec(s);
  if (dice) return dice[1].replace(/\s+/g, "");
  const range = /^(\d+)\s*[-–—]\s*(\d+)\b/.exec(s);
  if (range) {
    const lo = Number(range[1]);
    const hi = Number(range[2]);
    if (hi > lo) return `1d${hi - lo + 1}${lo > 1 ? `+${lo - 1}` : ""}`;
    return String(lo);
  }
  const num = /^(\d+)\b/.exec(s);
  return num ? num[1] : "1";
}
// A roll into a new story (output Story): each result a paragraph, preserving links and column labels.
function storyFromRoll(table, roll) {
  const lines = flatResults(roll).map((result) => {
    const prefix = result.label ? `<b>${plainOf(result.label)}:</b> ` : "";
    const label = plainOf(result.text);
    if (result.link?.recordname) {
      return `<p>${prefix}<link class="${text(result.link.class || "record", 40)}" recordname="${text(result.link.recordname, 300)}">${label || "Link"}</link></p>`;
    }
    return `<p>${prefix}${label}</p>`;
  });
  return storyAction(table, { action: "create", name: `[RESULT] ${roll.name}`, text: lines.join("") || "<p>-</p>" });
}
// A roll into a new encounter (output Enc.): supports both linked Encounters (battle/battlerandom, expanding their NPCs
// and rolling any dice counts) AND linked NPCs (rolling leading counts/dice from the result text).
function encounterFromRoll(table, roll, bookHint = "") {
  const library = require("./library.cjs");
  const npclist = {};
  let n = 0;
  for (const result of flatResults(roll)) {
    const record = result.link ? resolveLinkedRecord(table, result.link, bookHint) : null;
    if (!record) continue;
    if (record.type === "battle" || record.type === "battlerandom" || (record.data && typeof record.data.npclist === "object" && rows(record.data.npclist).length > 0)) {
      const srcBook = record.source || bookOf(record) || bookHint;
      for (const [, row] of rows(record.data?.npclist)) {
        const rolledCount = library.rollCount(table, row.expr || row.count);
        if (rolledCount <= 0) continue;
        const { expr: _expr, maplink: _maplink, ...kept } = row;
        const recName = String(row.link?.recordname ?? "");
        const link = row.link && srcBook && recName && !recName.includes("@") && !table.records.get(recName)
          ? { ...row.link, recordname: `${recName}@${srcBook}` }
          : row.link;
        n += 1;
        npclist[`id-${String(n).padStart(5, "0")}`] = { ...kept, count: String(rolledCount), ...(link ? { link } : {}) };
      }
      continue;
    }
    if (record.type === "npc") {
      const expr = countExprFromText(plainOf(result.text));
      const rolledCount = Math.max(1, library.rollCount(table, expr));
      const recLink = table.records.get(record.id) ? record.id : String(record.data?.fgPath ?? record.id);
      n += 1;
      npclist[`id-${String(n).padStart(5, "0")}`] = {
        name: record.name,
        count: String(rolledCount),
        faction: "foe",
        link: { class: "npc", recordname: recLink },
        ...(record.data?.token ? { token: String(record.data.token) } : {}),
      };
    }
  }
  const stats = encounterStats(table, { data: { npclist } });
  return table.records.create(
    {
      type: "battle",
      name: `[RESULT] ${roll.name}`,
      visibility: "gm",
      data: { npclist, ...(stats.cr ? { cr: stats.cr } : {}), ...(stats.xp ? { exp: stats.xp } : {}) },
    },
    table.seat,
  );
}
function parcelFromRoll(table, roll, bookHint = "") {
  const parcel = newParcel(table, `[RESULT] ${roll.name}`);
  const { rollAmount } = require("./library.cjs");
  for (const result of flatResults(roll)) {
    const record = result.link ? resolveLinkedRecord(table, result.link, bookHint) : null;
    if (record?.type === "item") {
      const itemData = { ...structuredClone(record.data ?? {}), name: record.name };
      delete itemData.fgPath;
      const list = table.records.get(parcel.id)?.data?.itemlist ?? {};
      table.records.update(parcel.id, { data: { itemlist: { [nextKey(list)]: { ...itemData, count: 1 } } } }, table.seat);
    } else if (isParcelRecord(record)) {
      for (const [, coin] of rows(record.data?.coinlist)) {
        const amt = rollAmount(table, coin.amount);
        if (amt > 0) addToParcel(table, parcel.id, { coin: String(coin.description ?? coin.name ?? "GP"), amount: amt });
      }
      for (const [, item] of rows(record.data?.itemlist)) {
        const list = table.records.get(parcel.id)?.data?.itemlist ?? {};
        const count = Math.max(1, rollAmount(table, item.count) || 1);
        table.records.update(parcel.id, { data: { itemlist: { [nextKey(list)]: { ...structuredClone(item), count } } } }, table.seat);
      }
    } else {
      const coin = /^\s*(\d+)\s*([a-z]{1,6})\s*$/i.exec(plainOf(result.text));
      if (coin) addToParcel(table, parcel.id, { coin: coin[2].toUpperCase(), amount: Number(coin[1]) });
      else if (plainOf(result.text) && plainOf(result.text) !== "-") addToParcel(table, parcel.id, { name: plainOf(result.text) });
    }
  }
  return table.records.get(parcel.id);
}
const isParcelRecord = (record) => Boolean(record && (record.type === "treasureparcel" || record.type === "treasureparcels"));
function mustParcel(table, id) {
  const record = must(table, id);
  if (!isParcelRecord(record)) throw new Error(`${record.name} is not a treasure parcel.`);
  return record;
}
function addToParcel(table, id, { item, name, count = 1, coin, amount }) {
  const parcel = mustParcel(table, id);
  if (coin) {
    const list = parcel.data.coinlist ?? {};
    const found = rows(list).find(([, row]) => String(row.description ?? "").toUpperCase() === String(coin).toUpperCase());
    const key = found?.[0] ?? nextKey(list);
    return table.records.update(parcel.id, { data: { coinlist: { [key]: { description: text(coin, 12).toUpperCase(), amount: (Number(found?.[1].amount) || 0) + (Number(amount) || 0) } } } }, table.seat);
  }
  const source = item ? must(table, item) : null;
  const data = source ? { ...structuredClone(source.data), name: source.name } : { name: text(name) || "Item" };
  delete data.fgPath;
  const list = parcel.data.itemlist ?? {};
  return table.records.update(parcel.id, { data: { itemlist: { [nextKey(list)]: { ...data, count: Math.max(1, Number(count) || 1) } } } }, table.seat);
}
// The parcel as the party sheet's parcel takes it (library.giveParcel's shape); an amount a book gives as dice
// ("2d6*100" cp) rolled now.
function parcelContents(table, parcel) {
  const { rollAmount } = require("./library.cjs");
  const coins = {};
  for (const [, coin] of rows(parcel.data.coinlist)) {
    const name = String(coin.description ?? coin.name ?? "GP").toUpperCase().slice(0, 6) || "GP";
    coins[name] = (coins[name] ?? 0) + rollAmount(table, coin.amount);
  }
  const items = rows(parcel.data.itemlist).map(([, item]) => ({ name: String(item.name ?? "Item"), count: Math.max(1, rollAmount(table, item.count) || 1), item }));
  return { coins, items, from: parcel.name };
}
async function parcelAction(table, args, from = "GM") {
  const action = String(args.action ?? "");
  const party = require("./party.cjs");
  if (action === "create") return newParcel(table, args.name);
  if (action === "scan-story") {
    const { extractParcelsFromStories } = require("../shared/books/extractParcels.mjs");
    const library = require("./library.cjs");
    const wantedMod = String(args.module ?? "").trim();
    const stories = [];
    if (!wantedMod || wantedMod === "campaign") {
      for (const rec of table.records.list({ type: "story" })) {
        if (rec.source) continue;
        stories.push({
          id: rec.id,
          name: rec.name,
          category: String(rec.data?.chapter ?? "Campaign"),
          text: String(rec.data?.text ?? ""),
          fgPath: "",
        });
      }
    }
    const modList = wantedMod && wantedMod !== "campaign"
      ? [wantedMod]
      : !wantedMod && Array.isArray(args.modules)
        ? args.modules.map((m) => String(m)).filter(Boolean)
        : [];
    for (const mod of modList) {
      let entries = [];
      try {
        entries = library.list(mod, "story");
      } catch {
        entries = [];
      }
      for (const entry of entries) {
        try {
          const rec = library.find(mod, entry.path);
          if (!rec) continue;
          stories.push({
            id: rec.id || entry.path,
            name: rec.name || entry.name,
            category: String(rec.data?.fgCategory ?? entry.category ?? mod),
            text: String(rec.data?.text ?? ""),
            fgPath: entry.path,
          });
        } catch {
          /* skip unreadable story entry */
        }
      }
    }
    const proposals = extractParcelsFromStories(stories);
    return { scannedStories: stories.length, proposals };
  }
  if (action === "create-batch") {
    const list = Array.isArray(args.parcels) ? args.parcels : [];
    const createdParcels = [];
    const createdTables = [];
    const existingNames = new Set(
      table.records
        .list({ type: "treasureparcel" })
        .filter((r) => !r.source)
        .map((r) => r.name.toLowerCase()),
    );
    for (const spec of list.slice(0, 300)) {
      const name = text(spec?.name, 140) || "Treasure Parcel";
      if (existingNames.has(name.toLowerCase())) continue;
      existingNames.add(name.toLowerCase());
      const coinlist = spec?.coinlist && typeof spec.coinlist === "object" ? spec.coinlist : {};
      const itemlist = spec?.itemlist && typeof spec.itemlist === "object" ? spec.itemlist : {};
      const description = text(spec?.description, 2000);
      const made = table.records.create(
        {
          type: "treasureparcel",
          name,
          visibility: "gm",
          data: {
            ...(description ? { description } : {}),
            coinlist,
            itemlist,
          },
        },
        table.seat,
      );
      createdParcels.push({ id: made.id, name: made.name });
      for (const tbl of Array.isArray(spec?.tables) ? spec.tables : []) {
        const tblName = text(tbl?.name, 140) || `${name} — Loot Table`;
        const tablerows = {};
        (Array.isArray(tbl?.rows) ? tbl.rows : []).forEach((row, idx) => {
          tablerows[`id-${String(idx + 1).padStart(5, "0")}`] = {
            fromrange: Number(row.fromrange) || idx + 1,
            torange: Number(row.torange) || idx + 1,
            results: { "id-00001": { result: text(row.result, 400) } },
          };
        });
        const madeTbl = table.records.create(
          {
            type: "table",
            name: tblName,
            visibility: "gm",
            data: { dice: text(tbl?.dice, 24) || "1d6", tablerows },
          },
          table.seat,
        );
        createdTables.push({ id: madeTbl.id, name: madeTbl.name });
      }
    }
    return { createdParcels, createdTables };
  }
  const parcel = mustParcel(table, args.id);
  if (action === "add") return addToParcel(table, parcel.id, args);
  if (action === "remove") return table.records.update(parcel.id, { data: { [args.coin ? "coinlist" : "itemlist"]: { [String(args.key)]: null } } }, table.seat);
  // FG's count on a parcel's item row.
  if (action === "count") {
    if (!parcel.data?.itemlist?.[String(args.key)]) throw new Error("No such item in the parcel.");
    return table.records.update(parcel.id, { data: { itemlist: { [String(args.key)]: { count: Math.max(1, Math.min(9999, Math.round(Number(args.count) || 1))) } } } }, table.seat);
  }
  // To the party sheet's parcel (FG: a parcel dropped on the party sheet), to hand out from there.
  if (action === "party") return party.addToParcel(table, parcelContents(table, parcel));
  // To one character (FG: a parcel dropped on a sheet): its items into the gear, its coins added.
  if (action === "character") return party.giveTo(table, must(table, args.character, "character"), parcelContents(table, parcel), from);
  throw new Error("kraken_parcel does create, add, remove, party or character.");
}

// --- Encounters ---------------------------------------------------------------
// Extract a character's total level from standard character sheet fields (level or summed classes).
function characterLevelOf(record) {
  const data = record?.data ?? {};
  const direct = Number(data.level);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const classes = data.classes;
  if (classes && typeof classes === "object") {
    let sum = 0;
    for (const row of Object.values(classes)) {
      if (row && typeof row === "object") {
        const lvl = Number(row.level);
        if (Number.isFinite(lvl) && lvl > 0) sum += lvl;
      }
    }
    if (sum > 0) return sum;
  }
  return 0;
}
// Active party PC levels (Party Sheet members first, else friendly PCs on the Combat Tracker).
function partyLevelsOf(table) {
  const levels = [];
  try {
    const { PARTY_ID } = require("./party.cjs");
    const partyRec = table.records.get(PARTY_ID);
    const memberIds = Array.isArray(partyRec?.data?.members) ? partyRec.data.members : [];
    for (const id of memberIds) {
      const rec = table.records.get(id);
      if (rec?.type === "character") {
        const lvl = characterLevelOf(rec);
        if (lvl > 0) levels.push(lvl);
      }
    }
  } catch {
    /* party sheet not initialized yet */
  }
  if (!levels.length && typeof table.combat?.entries === "function") {
    for (const entry of table.combat.entries()) {
      const rec = entry?.recordId ? table.records.get(entry.recordId) : null;
      if (rec?.type === "character") {
        const lvl = characterLevelOf(rec);
        if (lvl > 0) levels.push(lvl);
      }
    }
  }
  return levels;
}
function readPath(obj, field) {
  return String(field || "").split(".").reduce((value, key) => value?.[key], obj ?? {});
}
function encounterStats(table, battle) {
  const { rulesetFor } = require("../shared/rulesets/registry.mjs");
  const rsName = table.ruleset?.() ?? "";
  const enc = rulesetFor(rsName).encounter ?? {};
  const xpField = enc.xp ?? "xp";
  const crField = enc.cr ?? "cr";
  const creatures = [];
  for (const [, row] of rows(battle.data?.npclist)) {
    const npc = npcOf(table, row, bookOf(battle));
    const data = npc?.data ?? {};
    const cr = readPath(data, crField) ?? data.cr ?? data.challenge ?? "";
    const xp = readPath(data, xpField) ?? data.xp ?? data.exp ?? "";
    creatures.push({ cr, xp, count: row.expr || row.count || 1 });
  }
  return calculateEncounterStats({ ruleset: rsName, creatures, partyLevels: partyLevelsOf(table) });
}
function encounterXp(table, battle) {
  return encounterStats(table, battle).xp;
}
// An encounter row's creature: the campaign's, else its book's (an active book's encounter: its creatures are the
// book's, or another book's, "reference.npcdata.displacerbeast@DD MM Monster Manual"; one named without a book is the
// encounter's own book's).
function npcOf(table, row, book = "") {
  const linked = String(row.link?.recordname ?? "").replace(/@\*$/, "");
  const recordname = linked && !linked.includes("@") && book && !table.records.get(linked) ? `${linked}@${book}` : linked;
  const own = table.records.get(recordname) ?? table.records.list({ type: "npc" }).find((record) => record.data?.fgPath === recordname);
  if (own || !recordname.includes("@")) return own ?? null;
  try {
    const library = require("./library.cjs");
    return library.find(library.moduleOf(recordname), recordname);
  } catch {
    return null;
  }
}
// The encounter asked for: the campaign's (id, or campaign copy overriding a book fgPath), else an active book's.
function battleOf(table, args) {
  if (!args.id && args.path) {
    const path = String(args.path);
    const existing = table.records.list({ type: "battle" }).find((rec) => rec.data?.fgPath === path);
    if (existing) return existing;
    const library = require("./library.cjs");
    const found = library.find(library.moduleOf(path), path);
    if (!["battle", "battlerandom"].includes(found.type)) throw new Error("That is not an encounter.");
    return found;
  }
  return must(table, args.id, "battle");
}
const bookOf = (battle) => String(battle.data?.fgPath ?? "").split("@").slice(1).join("@");
// FG's Generate (a random encounter's): a new encounter, each creature's count rolled (dice, $PC the party's size),
// one that comes to 0 left out. From a campaign encounter (its counts may be dice) or a book's encounter or random
// encounter (path: its FG path); its creatures linked as they were (a book's own by its name).
function generateEncounter(table, args) {
  const library = require("./library.cjs");
  let source;
  if (args.path) {
    source = library.find(library.moduleOf(String(args.path)), String(args.path));
    if (!["battle", "battlerandom"].includes(source.type)) throw new Error("That is not an encounter.");
  } else source = must(table, args.id, "battle");
  const book = source.source || (args.path ? library.moduleOf(String(args.path)) : "");
  const npclist = {};
  const rolled = [];
  for (const [key, row] of rows(source.data?.npclist)) {
    const count = library.rollCount(table, row.expr || row.count);
    if (count <= 0) continue;
    const { expr: _expr, maplink, ...kept } = row;
    const recordname = String(row.link?.recordname ?? "");
    // A book's creature named without its book ("npc.wolf"): the book's.
    const link = row.link && book && recordname && !recordname.includes("@") && !table.records.get(recordname) ? { ...row.link, recordname: `${recordname}@${book}` } : row.link;
    npclist[key] = { ...kept, count: String(count), ...(link ? { link } : {}), ...(maplink && !args.path ? { maplink } : {}) };
    rolled.push(`${count} ${row.name}`);
  }
  const { fgPath: _path, fgCategory: _category, locked: _locked, npclist: _list, ...data } = source.data ?? {};
  const made = table.records.create({ type: "battle", name: text(args.name) || source.name, visibility: "gm", data: { ...data, npclist } }, table.seat);
  table.say?.(`[ENCOUNTER] Generated ${made.name}: ${rolled.join(", ") || "no one came"}.`, "GM", true);
  return { ...made, rolled };
}

// A campaign encounter to edit: existing campaign record, else auto-create (or reuse) a campaign copy of a book
// encounter keeping its fgPath & source so the book stays untouched and the open window upgrades in place.
function editableBattle(table, args) {
  if (args.id && table.records.get(args.id)) return must(table, args.id, "battle");
  if (args.path) {
    const path = String(args.path);
    const existing = table.records.list({ type: "battle" }).find((rec) => rec.data?.fgPath === path);
    if (existing) return existing;
    const found = battleOf(table, { path });
    const source = bookOf(found) || String(found.source ?? "");
    const clonedData = JSON.parse(JSON.stringify(found.data ?? {}));
    clonedData.fgPath = path;
    return table.records.create(
      { type: "battle", name: found.name, visibility: "gm", ...(source ? { source } : {}), data: clonedData },
      table.seat,
    );
  }
  return must(table, args.id, "battle");
}

async function encounterAction(table, args, from = "GM") {
  const action = String(args.action ?? "");
  if (action === "create") return table.records.create({ type: "battle", name: text(args.name) || "New encounter", visibility: "gm", data: { npclist: {} } }, table.seat);
  if (action === "generate") return generateEncounter(table, args);
  // Read/run/end work directly on book encounters; placement edits auto-copy book encounters into the campaign.
  const battle = ["xp", "run", "end"].includes(action)
    ? battleOf(table, args)
    : ["place", "spots", "unplace-spot", "move-spot"].includes(action)
      ? editableBattle(table, args)
      : must(table, args.id, "battle");
  if (action === "add-npc") {
    const rawNpc = String(args.npc ?? "").trim();
    const npc = table.records.get(rawNpc) ?? resolveLinkedRecord(table, { class: "npc", recordname: rawNpc });
    if (!npc || npc.type !== "npc") throw new Error(`No npc ${rawNpc}.`);
    const list = battle.data.npclist ?? {};
    const count = String(args.count ?? 1).trim().slice(0, 20) || "1";
    if (!/^\d+$/.test(count) && !/^[\d\s+\-dD]+$/.test(count.replace(/\$PC/gi, "1"))) throw new Error("A count is a number or dice (1d4+1, $PC).");
    const recLink = table.records.get(npc.id) ? npc.id : String(npc.data?.fgPath ?? npc.id);
    const token = args.token ? text(args.token, 300) : typeof npc.data?.token === "string" ? text(npc.data.token, 300) : "";
    return table.records.update(battle.id, { data: { npclist: { [nextKey(list)]: { name: npc.name, count, faction: ["friend", "neutral", "foe", "none"].includes(args.faction) ? args.faction : "foe", link: { class: "npc", recordname: recLink }, ...(token ? { token } : {}) } } } }, table.seat);
  }
  if (action === "remove-npc") return table.records.update(battle.id, { data: { npclist: { [String(args.row)]: null } } }, table.seat);
  if (action === "set-npc") {
    const row = battle.data.npclist?.[String(args.row)];
    if (!row) throw new Error(`No row ${args.row}.`);
    const patch = {};
    if (args.count !== undefined) patch.count = String(args.count).slice(0, 20);
    if (args.faction !== undefined) patch.faction = ["friend", "neutral", "foe", "none"].includes(args.faction) ? args.faction : "foe";
    // FG's identified magnifier: "" identified, else what the players call it until they know.
    if (args.unidentified !== undefined) patch.unidentified = text(args.unidentified, 48);
    return table.records.update(battle.id, { data: { npclist: { [String(args.row)]: patch } } }, table.seat);
  }
  // Place: where the encounter's creatures stand on the map that is open now, read from their tokens
  // there (put them on with Add to tracker or from the list, move them, then Place), kept with the
  // encounter for that map: the next Add to tracker puts them there. A creature with no token on this
  // map keeps the spots it has here (picked before), and its hidden tokens go on them.
  if (action === "place") {
    // The map the GM works on (the image window's while one is open): its scene and its tokens together.
    const scene = openScene(table);
    const tokens = table.map.tokens();
    const npclist = {};
    let placed = 0;
    for (const [key, row] of rows(battle.data.npclist)) {
      const npc = npcOf(table, row);
      const mine = npc ? tokens.filter((token) => token.recordId === npc.id) : [];
      const kept = rows(row.maplink).map(([, spot]) => spot).filter((spot) => spot.scene !== scene.id);
      const here = rows(row.maplink).map(([, spot]) => spot).filter((spot) => spot.scene === scene.id);
      if (!Array.isArray(args.spots?.[key]) && !mine.length) {
        for (const spot of here.slice(0, 100)) placeRowToken(table, row, Number(spot.x), Number(spot.y));
        placed += Math.min(100, here.length);
        continue;
      }
      const spots = Array.isArray(args.spots?.[key]) ? args.spots[key] : mine.map((token) => ({ x: token.x, y: token.y }));
      npclist[key] = { maplink: [...kept, ...spots.slice(0, 100).map((spot) => ({ scene: scene.id, x: Math.round(Number(spot.x) || 0), y: Math.round(Number(spot.y) || 0) }))] };
      placed += Math.min(100, spots.length);
    }
    if (Object.keys(npclist).length) table.records.update(battle.id, { data: { npclist } }, table.seat);
    return { encounter: battle.name, scene: scene.name, placed };
  }
  // Spots picked (FG's placement: the GM clicks a square for each creature in turn): squares { row: [{ col, row }] }
  // or spots { row: [{ x, y }] } (map pixels), each creature's hidden token put there (snapped to the grid, the next
  // free square) and the spot kept with the encounter for this map (add: after the ones it has here, else instead).
  if (action === "spots") return pickSpots(table, battle, args);
  // Remove one placed spot from an encounter row (clicking a green checkmark to unplace it back to a draggable token).
  if (action === "unplace-spot") {
    const rowKey = String(args.row ?? "");
    const row = battle.data.npclist?.[rowKey];
    if (!row) throw new Error(`No row ${rowKey}.`);
    const idx = Math.max(0, Math.floor(Number(args.index) || 0));
    const entries = rows(row.maplink);
    if (idx >= entries.length) return { encounter: battle.name, removed: false };
    const [, removedSpot] = entries[idx];
    const remaining = entries.filter((_, i) => i !== idx).map(([, s]) => s);
    // Clear any unclaimed hidden token standing on the removed spot on the open map.
    try {
      if (removedSpot?.scene && (table.map.scene?.() ?? table.scene?.())?.id === removedSpot.scene) {
        const rec = rowRecord(table, row);
        clearStanding(table, rec.id, [removedSpot]);
      }
    } catch {
      /* ignore if map not open */
    }
    const nextMaplink = Array.isArray(row.maplink)
      ? remaining
      : Object.fromEntries(remaining.map((s, i) => [`id-${String(i + 1).padStart(5, "0")}`, s]));
    const nextNpclist = { ...(battle.data.npclist ?? {}), [rowKey]: { ...row, maplink: nextMaplink } };
    table.records.update(battle.id, { data: { ...battle.data, npclist: nextNpclist } }, table.seat, { replace: true });
    return { encounter: battle.name, removed: true, remaining: remaining.length };
  }
  // Reposition one placed spot on the currently open map (dragging a placed encounter ghost token on the map).
  if (action === "move-spot") {
    const rowKey = String(args.row ?? "");
    const row = battle.data.npclist?.[rowKey];
    if (!row) throw new Error(`No row ${rowKey}.`);
    const idx = Math.max(0, Math.floor(Number(args.index) || 0));
    const x = Math.round(Number(args.x));
    const y = Math.round(Number(args.y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Missing spot coordinates.");
    const scene = openScene(table);
    const entries = rows(row.maplink);
    const list = entries.map(([, s]) => ({ ...s }));
    if (idx < list.length) {
      list[idx] = { scene: scene.id, x, y };
    } else {
      list.push({ scene: scene.id, x, y });
    }
    const nextMaplink = Array.isArray(row.maplink)
      ? list
      : Object.fromEntries(list.map((s, i) => [`id-${String(i + 1).padStart(5, "0")}`, s]));
    const nextNpclist = { ...(battle.data.npclist ?? {}), [rowKey]: { ...row, maplink: nextMaplink } };
    table.records.update(battle.id, { data: { ...battle.data, npclist: nextNpclist } }, table.seat, { replace: true });
    return { encounter: battle.name, scene: scene.name, x, y };
  }
  // Quick map's tokens: the party in one of the map's nine zones (a 3x3 grid over the picture), the encounter's
  // creatures in another (its friends with the party), their spots kept for this map.
  if (action === "quick-map") {
    // The new map reaches the table a moment after the GM's screen opens it.
    for (let wait = 0; args.scene && wait < 100 && (table.map.scene?.() ?? table.scene?.())?.id !== args.scene; wait += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    return quickMapPlace(table, battle, args);
  }
  if (action === "run") return require("./library.cjs").addBattle(table, battle.id && table.records.get(battle.id) ? battle : battle.data.fgPath, { place: args.place !== false });
  // End encounter: awards immediately or banks onto the party sheet according to the GM's xpMode.
  if (action === "end") {
    const party = require("./party.cjs");
    const xp = Number.isFinite(Number(args.xp)) && args.xp !== undefined ? Math.max(0, Math.round(Number(args.xp))) : encounterXp(table, battle);
    const out = await party.earnXP(table, { id: battle.id, kind: "encounters", name: battle.name, xp, from: "Combat", record: battle.id });
    return { encounter: battle.name, xp, awarded: out.awarded };
  }
function bitmapInImage(value) {
  if (!value || typeof value !== "object") return "";
  if (typeof value.bitmap === "string" && /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(value.bitmap)) return value.bitmap;
  for (const inner of Object.values(value)) {
    const found = bitmapInImage(inner);
    if (found) return found;
  }
  return "";
}
function baseOfImage(image) {
  const layers = [].concat(image?.layers?.layer ?? []).filter((layer) => layer && typeof layer === "object");
  const matrix = String(layers.find((layer) => layer.type === "image" && layer.bitmap)?.matrix ?? "").split(",").map(Number);
  return matrix.length === 16 && Number.isFinite(matrix[12]) && Number.isFinite(matrix[13]) ? { x: matrix[12], y: matrix[13] } : { x: 0, y: 0 };
}
// Inspect an encounter's pre-placed maplink spots (both book imageref spots and campaign scene spots).
function encounterPlacement(table, battle) {
  const library = require("./library.cjs");
  const ownBook = bookOf(battle) || String(battle.source ?? "");
  const imgCache = new Map();
  const lookupImage = (mod, imgPath) => {
    const cacheKey = `${mod}|${imgPath}`;
    if (imgCache.has(cacheKey)) return imgCache.get(cacheKey);
    let rec = null;
    try {
      rec = library.find(mod, imgPath);
    } catch {
      rec = null;
    }
    const info = rec
      ? {
          book: mod,
          file: bitmapInImage(rec.data?.image),
          name: String(rec.name || ""),
          base: baseOfImage(rec.data?.image),
          imagePath: String(rec.data?.fgPath ?? imgPath),
        }
      : null;
    imgCache.set(cacheKey, info);
    return info;
  };

  const rowPlacements = {};
  const allBookSpots = [];
  const allSceneSpots = [];
  let totalWanted = 0;
  let totalPlaced = 0;

  for (const [key, row] of rows(battle.data?.npclist)) {
    const countRaw = String(row.count ?? "1").trim();
    const wanted = /^\d+$/.test(countRaw) ? Math.max(1, Number(countRaw)) : 1;
    const spots = [];
    for (const [, spot] of rows(row.maplink)) {
      if (spot.scene) {
        const sceneId = String(spot.scene);
        const openSc = table.map.scene?.() ?? table.scene?.();
        const rec = table.records.get(sceneId);
        const mapName = String(
          (openSc?.id === sceneId ? openSc.name : "") ||
            table.scenes?.get?.(sceneId)?.name ||
            rec?.name ||
            "Map",
        );
        const entry = {
          scene: sceneId,
          mapName,
          x: Math.round(Number(spot.x) || 0),
          y: Math.round(Number(spot.y) || 0),
        };
        spots.push(entry);
        allSceneSpots.push(entry);
      } else if (spot.imageref?.recordname) {
        const [inner, modRaw] = String(spot.imageref.recordname).split("@");
        if (!inner) continue;
        const mod = !modRaw || modRaw === "*" ? ownBook : modRaw;
        const cleanInner = inner.replace(/\.image$/, "");
        const imgPath = `${cleanInner}@${mod}`;
        const info = mod ? lookupImage(mod, imgPath) : null;
        const base = info?.base ?? { x: 0, y: 0 };
        const x = Math.round((Number(spot.imagex) || 0) - base.x);
        const y = Math.round((Number(spot.imagey) || 0) + base.y);
        const entry = {
          book: info?.book || mod,
          file: info?.file || "",
          mapName: info?.name || cleanInner,
          imagePath: info?.imagePath || imgPath,
          x,
          y,
        };
        spots.push(entry);
        if (entry.file) allBookSpots.push(entry);
      }
    }
    rowPlacements[key] = { wanted, placed: spots.length, spots };
    totalWanted += wanted;
    totalPlaced += Math.min(wanted, spots.length);
  }

  let map = null;
  if (allBookSpots.length) {
    // Pick the map with the most spots in this encounter, then compute its centroid and spread radius.
    const counts = new Map();
    for (const s of allBookSpots) counts.set(`${s.book}|${s.file}`, (counts.get(`${s.book}|${s.file}`) ?? 0) + 1);
    const bestKey = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const group = allBookSpots.filter((s) => `${s.book}|${s.file}` === bestKey);
    const cx = Math.round(group.reduce((sum, s) => sum + s.x, 0) / group.length);
    const cy = Math.round(group.reduce((sum, s) => sum + s.y, 0) / group.length);
    const r = Math.round(Math.max(140, ...group.map((s) => Math.hypot(s.x - cx, s.y - cy))));
    map = { book: group[0].book, file: group[0].file, name: group[0].mapName, at: { x: cx, y: cy, r } };
  } else if (allSceneSpots.length) {
    map = { scene: allSceneSpots[0].scene, name: allSceneSpots[0].mapName };
  }

  return { rows: rowPlacements, totalWanted, totalPlaced, map };
}

  // Its XP and combined CR/EL, plus each creature's challenge rating, link, and map placement status.
  if (action === "xp" || action === "recalc") {
    const { rulesetFor } = require("../shared/rulesets/registry.mjs");
    const field = rulesetFor(table.ruleset?.() ?? "").encounter?.cr ?? "cr";
    const list = Object.entries(battle.data.npclist ?? {}).filter(([, row]) => row && typeof row === "object");
    const found = Object.fromEntries(list.map(([key, row]) => [key, npcOf(table, row, bookOf(battle))]));
    const crs = Object.fromEntries(list.map(([key]) => [key, String(readPath(found[key]?.data ?? {}, field) ?? found[key]?.data?.cr ?? "")]));
    // Each creature's record to open: the campaign's (its id), or its book's ("book|path", the book's record window).
    const npcs = Object.fromEntries(list.map(([key]) => {
      const npc = found[key];
      if (!npc) return [key, ""];
      if (table.records.get(npc.id)) return [key, npc.id];
      const path = String(npc.data?.fgPath ?? "");
      return [key, path ? `${path.split("@").slice(1).join("@")}|${path}` : ""];
    }));
    const stats = encounterStats(table, battle);
    const placement = encounterPlacement(table, battle);
    if (action === "recalc" && battle.id && table.records.get(battle.id)) {
      table.records.update(battle.id, { data: { cr: stats.cr, exp: stats.xp } }, table.seat);
    }
    return { encounter: battle.name, xp: stats.xp, cr: stats.cr, partyLevel: stats.partyLevel, xpMode: stats.xpMode, crs, npcs, placement };
  }
  throw new Error("kraken_encounter does create, generate, add-npc, set-npc, remove-npc, place, spots, quick-map, run, end, xp or recalc.");
}

// The map the GM works on (the image window's while one is open).
function openScene(table) {
  const scene = table.map.scene?.() ?? table.scene?.();
  if (!scene) throw new Error("No map is open.");
  return scene;
}
// The campaign NPC an encounter row puts on the map (a book's creature copied in, as Add to tracker does).
function rowRecord(table, row) {
  const linked = String(row.link?.recordname ?? "").replace(/@\*$/, "");
  if (!linked) throw new Error(`${row.name ?? "That row"} has no creature linked.`);
  const own = table.records.get(linked);
  return own?.type === "npc" ? own : require("./library.cjs").ensureNpc(table, linked, row.name);
}
// One of a row's tokens on the map, hidden (the players meet it when the GM reveals it), at x, y snapped.
function placeRowToken(table, row, x, y, extra = {}) {
  const record = rowRecord(table, row);
  const unknown = String(row.unidentified ?? "").trim();
  const faction = ["friend", "neutral", "foe", "none"].includes(row.faction) ? row.faction : "foe";
  return table.map.place({ recordId: record.id, name: row.name || record.name, x, y, hidden: true, faction, allowSecond: true, ...(unknown ? { unidentified: unknown } : {}), ...extra }, table.seat);
}
// A creature's tokens standing on spots of the open map and on no tracker line, taken off.
function clearStanding(table, recordId, spots) {
  if (!spots.length) return;
  const claimed = new Set((table.combat.entries?.() ?? []).map((entry) => entry.tokenId).filter(Boolean));
  const half = (Number(table.map.squareSize?.()) || 50) / 2;
  for (const token of [...table.map.tokens()]) {
    if (token.recordId !== recordId || claimed.has(token.id)) continue;
    if (spots.some((spot) => Math.abs(token.x - Number(spot.x)) < half && Math.abs(token.y - Number(spot.y)) < half)) table.map.remove(token.id, table.seat);
  }
}
function pickSpots(table, battle, args) {
  const scene = openScene(table);
  const list = battle.data.npclist ?? {};
  // Squares and spots may be given together; a row's list may mix both.
  const given = {};
  for (const source of [args.squares, args.spots]) {
    for (const [key, list] of Object.entries(source && typeof source === "object" ? source : {})) given[key] = Array.isArray(list) ? [...(given[key] ?? []), ...list] : list;
  }
  const npclist = {};
  const tokens = [];
  for (const [key, wanted] of Object.entries(given)) {
    const row = list[key];
    if (!row || typeof row !== "object") throw new Error(`No row ${key}.`);
    if (!Array.isArray(wanted)) throw new Error(`Row ${key}: a list of squares ({ col, row }) or spots ({ x, y }).`);
    const kept = rows(row.maplink).map(([, spot]) => spot).filter((spot) => args.add || spot.scene !== scene.id);
    // Its spots here picked again: the hidden tokens on the old ones (on no one's tracker line) go with them.
    if (!args.add && args.place !== false) clearStanding(table, rowRecord(table, row).id, rows(row.maplink).map(([, spot]) => spot).filter((spot) => spot.scene === scene.id));
    const added = [];
    for (const spot of wanted.slice(0, 100)) {
      const square = Number.isFinite(Number(spot?.col)) && Number.isFinite(Number(spot?.row));
      const point = square ? null : { x: Number(spot?.x), y: Number(spot?.y) };
      if (!square && !(Number.isFinite(point.x) && Number.isFinite(point.y))) throw new Error(`Row ${key}: a square is { col, row }, a spot { x, y }.`);
      const token = args.place === false
        ? (square ? table.map.squareCenter(Number(spot.col), Number(spot.row), 1) : point)
        : placeRowToken(table, row, point?.x, point?.y, square ? { col: Number(spot.col), row: Number(spot.row) } : {});
      added.push({ scene: scene.id, x: Math.round(token.x), y: Math.round(token.y) });
      if (token.id) tokens.push({ id: token.id, row: key, name: token.name, x: token.x, y: token.y, ...table.map.squareOf(token) });
    }
    npclist[key] = { maplink: [...kept, ...added].slice(-200) };
  }
  if (Object.keys(npclist).length) table.records.update(battle.id, { data: { npclist } }, table.seat);
  return { encounter: battle.name, scene: scene.name, spots: Object.fromEntries(Object.entries(npclist).map(([key, value]) => [key, value.maplink.filter((spot) => spot.scene === scene.id)])), tokens };
}

// FG's Quick Map zones: a 3x3 grid over the picture, by name or number (0 top left .. 8 bottom right).
const ZONES = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"];
function zoneOf(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const index = Number.isInteger(Number(value)) ? Number(value) : ZONES.indexOf(String(value).toLowerCase().replace(/\s+/g, "-").replace(/^middle$|^centre$/, "center"));
  if (!(index >= 0 && index < 9)) throw new Error(`A zone is one of ${ZONES.join(", ")} (or 0-8).`);
  return index;
}
// A zone's squares, nearest its middle first (where a group stands together).
function zoneSquares(table, scene, zone) {
  const size = Number(table.map.squareSize?.()) || 50;
  const pad = Number(scene.padding) || 0;
  const left = Math.ceil((pad * scene.width) / size) * size;
  const top = Math.ceil((pad * scene.height) / size) * size;
  const width = scene.width / 3;
  const height = scene.height / 3;
  const box = { x: left + (zone % 3) * width, y: top + Math.floor(zone / 3) * height, width, height };
  const middle = { x: box.x + width / 2, y: box.y + height / 2 };
  const start = table.map.squareOf({ x: box.x, y: box.y, squares: 0 });
  const end = table.map.squareOf({ x: box.x + width, y: box.y + height, squares: 0 });
  const squares = [];
  for (let row = start.row - 1; row <= end.row + 1; row += 1) {
    for (let col = start.col - 1; col <= end.col + 1; col += 1) {
      const centre = table.map.squareCenter(col, row, 1);
      if (centre.x > box.x && centre.x < box.x + width && centre.y > box.y && centre.y < box.y + height) squares.push({ col, row, d: Math.hypot(centre.x - middle.x, centre.y - middle.y) });
    }
    if (squares.length > 4000) break;
  }
  return { box, squares: squares.sort((a, b) => a.d - b.d) };
}
function quickMapPlace(table, battle, args) {
  const scene = openScene(table);
  if (args.scene && scene.id !== args.scene) throw new Error("The quick map is not the open map yet.");
  const partyZone = zoneOf(args.party, 6);
  const enemyZone = zoneOf(args.enemies, 2);
  if (partyZone === enemyZone) throw new Error("The party and the enemies start in different zones.");
  const taken = new Set(table.map.tokens().map((token) => { const square = table.map.squareOf(token); return `${square.col},${square.row}`; }));
  const zones = { party: zoneSquares(table, scene, partyZone), enemies: zoneSquares(table, scene, enemyZone) };
  // The next free square of a zone (past a full zone: the next free square beyond it, as a drop finds one).
  const nextIn = (zone) => {
    const free = zones[zone].squares.find((square) => !taken.has(`${square.col},${square.row}`));
    if (free) taken.add(`${free.col},${free.row}`);
    return free ?? null;
  };
  const middleOf = (zone) => ({ x: zones[zone].box.x + zones[zone].box.width / 2, y: zones[zone].box.y + zones[zone].box.height / 2 });
  const at = (zone) => {
    const square = nextIn(zone);
    return square ? { col: square.col, row: square.row } : middleOf(zone);
  };
  // The party: its members (the party sheet's), else every player's character.
  const { partyRecord, PARTY_ID } = require("./party.cjs");
  partyRecord(table);
  const members = (table.records.get(PARTY_ID)?.data?.members ?? []).map((id) => table.records.get(id)).filter((record) => record?.type === "character");
  const heroes = members.length ? members : table.records.list({ type: "character" }).filter((record) => record.owner);
  const party = [];
  for (const hero of heroes.slice(0, 30)) {
    const existing = table.map.tokens().find((token) => token.recordId === hero.id);
    if (existing) {
      const spot = at("party");
      const centre = spot.col !== undefined ? table.map.squareCenter(spot.col, spot.row, existing) : spot;
      table.map.move(existing.id, centre, table.seat, { snap: false });
      party.push({ id: existing.id, name: existing.name });
      continue;
    }
    const token = table.map.place({ recordId: hero.id, ...at("party") }, table.seat);
    party.push({ id: token.id, name: token.name, ...table.map.squareOf(token) });
  }
  // The creatures: each row's count (dice rolled now), their spots kept for this map.
  const library = require("./library.cjs");
  const squares = {};
  for (const [key, row] of rows(battle.data.npclist)) {
    const count = Math.max(0, Math.min(100, library.rollCount(table, row.expr || row.count)));
    const zone = row.faction === "friend" ? "party" : "enemies";
    squares[key] = Array.from({ length: count }, () => at(zone));
  }
  const picked = pickSpots(table, battle, { squares });
  return { encounter: battle.name, scene: scene.name, party, partyZone: ZONES[partyZone], enemiesZone: ZONES[enemyZone], tokens: picked.tokens };
}

// --- Quests -------------------------------------------------------------------
// A quest record (FG's quest: name, XP, its text, a status); dropped on the
// party sheet's XP tab it is listed there to award.
function questAction(table, args) {
  const action = String(args.action ?? "");
  if (action === "create") return table.records.create({ type: "quest", name: text(args.name) || "New quest", visibility: args.visibility ?? "gm", data: { xp: Math.max(0, Number(args.xp) || 0), status: args.status === "done" ? "done" : "open", text: String(args.text ?? "") } }, table.seat);
  const quest = must(table, args.id, "quest");
  if (action === "set") {
    const data = {};
    if (args.xp !== undefined) data.xp = Math.max(0, Number(args.xp) || 0);
    if (args.status !== undefined) data.status = args.status === "done" ? "done" : "open";
    if (args.text !== undefined) data.text = String(args.text);
    return table.records.update(quest.id, { ...(args.name !== undefined ? { name: text(args.name) } : {}), data }, table.seat);
  }
  if (action === "party") {
    const party = require("./party.cjs");
    const xp = Number(quest.data.xp) || 0;
    return party.earnXP(table, { id: quest.id, kind: "quests", name: quest.name, xp, from: "Quest", record: quest.id }).then((out) => ({ quest: quest.name, xp, awarded: out.awarded }));
  }
  throw new Error("kraken_quest does create, set or party.");
}

// The table's messages (one per tool), the GM's except a table roll.
// FG's Import NPC from text: a 5E stat block pasted (2014 or 2024 layout) becomes the campaign's own NPC record,
// as the books keep theirs; what the parser could not find is said.
async function npcImport(table, args) {
  const { parseStatBlock } = await import("../shared/dnd5e/statblock.mjs");
  const parsed = parseStatBlock(String(args.text ?? "").slice(0, 40000));
  const record = table.records.create({ type: "npc", name: parsed.name, visibility: "gm", data: { ...parsed.data, version: parsed.version } }, table.seat);
  return { ...record, problems: parsed.problems };
}

// A Foundry VTT export ("Export Data": one Actor, Item or JournalEntry as JSON; importers/foundryDocument.cjs) made
// the campaign's record: a story, an item, an NPC (5E's fields), or a 5E character when it is simple (one class),
// built from the campaign's books with Foundry's scores, gear, coins and spells. args: { text } (the JSON).
const MAX_FOUNDRY_JSON = 8 * 1024 * 1024;
async function foundryImport(table, args) {
  const raw = String(args.text ?? "");
  if (!raw.trim()) throw new Error("Give a Foundry export (its JSON).");
  if (raw.length > MAX_FOUNDRY_JSON) throw new Error("That export is too big (8 MB at most).");
  const { fromFoundry } = require("./importers/foundryDocument.cjs");
  const found = fromFoundry(raw);
  if (found.kind === "npc" && !require("./dnd5e.cjs").isD20Ruleset(table.ruleset?.())) throw new Error("A Foundry npc is imported into a D&D 5E campaign only (its stat block is 5E's).");
  if (found.kind !== "character") {
    const record = table.records.create({ type: found.record.type, name: found.record.name, visibility: "gm", data: found.record.data }, table.seat);
    return { ...record, kind: found.kind, problems: found.problems };
  }
  const dnd5e = require("./dnd5e.cjs");
  if (table.ruleset?.() !== dnd5e.RULESET_NAME) throw new Error("A Foundry character is imported into a D&D 5E campaign only.");
  const rules = await dnd5e.rules5e();
  const lib = dnd5e.library5e(table.records);
  const spec = found.spec;
  const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
  if (!lib.classes.some((record) => same(record.name, spec.class))) throw new Error(`No class ${spec.class} in this campaign's books: make the book with it active (Modules), then import again.`);
  // The books' items by name (as the books have them); the rest as Foundry exported them.
  const known = spec.gear.filter((row) => lib.items.some((item) => same(item.name, row.name)));
  const own = spec.gear.filter((row) => !known.includes(row));
  const build = (increases) => rules.buildFromSpec({ ...spec, gear: known.map((row) => [row.name, row.count]), coins: {}, increases }, lib, dnd5e.D20[table.ruleset()]);
  // Foundry's scores are final: whatever the books' species adds is taken off again.
  let built = build({});
  const increases = Object.fromEntries(Object.entries(spec.scores).map(([stat, score]) => [stat, score - (Number(built.data.abilities?.[stat]?.score) || score)]).filter(([, n]) => n));
  if (Object.keys(increases).length) built = build(increases);
  const data = structuredClone(built.data);
  const list = (data.inventorylist ??= {});
  let n = Object.keys(list).length;
  for (const row of own) {
    while (list[`id-${String(++n).padStart(5, "0")}`]);
    const { count: _count, ...item } = row.item;
    list[`id-${String(n).padStart(5, "0")}`] = { ...item, name: row.name, count: row.count, carried: 1 };
  }
  // Foundry's skill proficiencies instead of the class's first choices.
  for (const [name, prof] of Object.entries(spec.skillProfs ?? {})) {
    const key = rules.skillKey(name);
    if (data.skills?.[key] || prof) data.skills = { ...(data.skills ?? {}), [key]: { ...(data.skills?.[key] ?? {}), prof } };
  }
  data.coins = Object.fromEntries(Object.entries(spec.coins).map(([coin, amount], index) => [`id-${String(index + 1).padStart(5, "0")}`, { name: coin, amount }]));
  const sheet = rules.derive(data);
  const problems = [...built.problems];
  if (spec.hpMax && Number(sheet.hp?.total) !== spec.hpMax) problems.push(`Hit points are the books' ${sheet.hp?.total} (Foundry had ${spec.hpMax}).`);
  const record = table.records.create({ type: "character", name: built.name, owner: "", visibility: "gm", data: require("./characterArt.cjs").withArt(sheet, spec, table.art) }, table.seat);
  return { ...record, kind: "character", problems };
}

// FG's Item Forge: base items and templates (item templates, or items and spells used as them), each a campaign
// record ({ id }) or a book's ({ book, path }), merged by the ruleset's forge rules (its manifest's forge) into new
// campaign items; with no base item, the first template is the base and the result a template.
async function forgeRefs(table, refs, readBook) {
  const out = [];
  for (const ref of [].concat(refs ?? []).slice(0, 20)) {
    const found = ref?.book && ref?.path ? await readBook?.(String(ref.book), String(ref.path)) : table.records.get(String(ref?.id ?? ref ?? ""));
    if (!found || !["item", "itemtemplate", "spell"].includes(found.type)) throw new Error(`No item, template or spell ${ref?.path ?? ref?.id ?? ref ?? ""}.`);
    out.push(found);
  }
  return out;
}
async function itemForge(table, args, readBook = table.readBookRecord) {
  const { rulesetFor } = require("../shared/rulesets/registry.mjs");
  const rules = rulesetFor(table.ruleset?.() ?? "").forge;
  if (!rules) throw new Error("This game has no Item Forge.");
  const { forgeItems } = await import(require("node:url").pathToFileURL(require("node:path").join(__dirname, "..", rules)).href);
  const data = (record) => ({ ...record.data, name: record.data?.name ?? record.name });
  const bases = await forgeRefs(table, args.base ?? args.bases, readBook);
  const templates = await forgeRefs(table, args.templates, readBook);
  const spells = [...bases, ...templates].filter((record) => record.type === "spell");
  if (bases.some((record) => record.type === "spell")) throw new Error("A spell is a template, not a base item.");
  const { made, problems } = forgeItems({ bases: bases.map(data), templates: templates.filter((record) => record.type !== "spell").map(data), spells: spells.map(data), bonus: Number(args.bonus) || 1 });
  const records = made.map(({ type, name, data: fields }) => {
    const { fgPath: _fgPath, ...kept } = fields;
    return table.records.create({ type, name: text(name), visibility: "gm", data: { ...kept, name: text(name) } }, table.seat);
  });
  return { made: records, problems };
}

// FG's race import: a race pasted as text (its description, "<Race> Traits", each trait, its subraces) becomes the
// campaign's race record and a subrace record for each, read by the game's own reader (its manifest's raceImport);
// the race's text lists its subraces as links.
async function raceImport(table, args) {
  const { rulesetFor } = require("../shared/rulesets/registry.mjs");
  const reader = rulesetFor(table.ruleset?.() ?? "").raceImport;
  if (!reader) throw new Error("This game has no race import.");
  const { parseRace } = await import(require("node:url").pathToFileURL(require("node:path").join(__dirname, "..", reader)).href);
  const parsed = parseRace(String(args.text ?? "").slice(0, 60000));
  const subraces = parsed.subraces.map((sub) => table.records.create({ type: "race_subrace", name: text(sub.name), visibility: "gm", data: sub.data }, table.seat));
  const links = subraces.map((sub) => `<link class="race_subrace" recordname="kraken:${encodeURIComponent(JSON.stringify({ kind: "record", record: sub.id, label: sub.name }))}">${sub.name.replace(/[<>&"]/g, "")}</link>`).join("");
  const data = { ...parsed.data, text: `${parsed.data.text}${subraces.length ? `<h>Subraces</h><linklist>${links}</linklist>` : ""}` };
  const record = table.records.create({ type: "race", name: text(parsed.name), visibility: "gm", data }, table.seat);
  return { ...record, subraces, problems: parsed.problems };
}

// FG's Import Item: items pasted as text (a table and their descriptions, or magic items as the books print them)
// become campaign items, read by the game's own reader (its manifest's itemImport).
async function itemImport(table, args) {
  const { rulesetFor } = require("../shared/rulesets/registry.mjs");
  const reader = rulesetFor(table.ruleset?.() ?? "").itemImport;
  if (!reader) throw new Error("This game has no item import.");
  const { parseItems } = await import(require("node:url").pathToFileURL(require("node:path").join(__dirname, "..", reader)).href);
  const parsed = parseItems({ list: String(args.list ?? "").slice(0, 60000), text: String(args.text ?? "").slice(0, 200000) });
  const made = parsed.items.slice(0, 500).map((item) => table.records.create({ type: "item", name: text(item.name), visibility: "gm", data: { ...item.data, name: text(item.name) } }, table.seat));
  return { made, problems: parsed.problems };
}

// Collect every referenced campaign record ID inside a JSON-serialized record or Campaign Book page.
function referencedOwnIds(payload, ownById) {
  const found = new Set();
  const raw = JSON.stringify(payload ?? {});
  for (const m of raw.matchAll(/"(?:recordname|record)":"([^"\\]+)"/g)) {
    if (ownById.has(m[1])) found.add(m[1]);
  }
  for (const m of raw.matchAll(/%22record%22%3A%22([^"\\]+?)%22/g)) {
    try {
      const id = decodeURIComponent(m[1]);
      if (ownById.has(id)) found.add(id);
    } catch {
      /* ignore malformed encoding */
    }
  }
  return found;
}

// Pre-flight inspection for the Module Export window: Campaign Book stats, linked dependencies,
// unplaced encounter warnings, missing assets, and all images/maps/tokens that will be bundled.
function moduleExportInfo(table, args = {}) {
  const { EXPORTABLE } = require("./exportPack.cjs");
  const allOwn = table.records.list({}).filter((record) => !record.source && EXPORTABLE.has(record.type));
  const ownById = new Map(allOwn.map((record) => [record.id, record]));
  const kinds = new Set([].concat(args.types ?? []).map(String));
  const ids = new Set([].concat(args.ids ?? []).map(String));
  const selected = allOwn.filter((record) => kinds.has(record.type) || ids.has(record.id));
  const selectedIds = new Set(selected.map((record) => record.id));

  const bookData = table.campaignBookForExport?.() ?? { chapters: [], pages: {} };
  const chapters = Array.isArray(bookData.chapters) ? bookData.chapters : [];
  const bookPageRefs = chapters.flatMap((ch) => (ch.sections ?? []).flatMap((sec) => sec.pages ?? []));
  const shouldIncludeBook = args.forPlayers ? args.includeBook === true : args.includeBook !== false;
  const includeBook = shouldIncludeBook && bookPageRefs.length > 0;

  const assets = [];
  const seenAssets = new Set();
  const pushAsset = (kind, name, file, sourceBook) => {
    const key = `${sourceBook || ""}|${file}`;
    if (!file || seenAssets.has(key)) return;
    seenAssets.add(key);
    assets.push({ kind, name: String(name || file.split("/").pop() || "Asset"), file, sourceBook: sourceBook || "@own" });
  };
  const missingAssets = [];

  if (args.cover?.file) {
    const src = String(args.cover.sourceBook || "@own");
    const found = table.pictureForExport?.(args.cover.file, src);
    if (found) pushAsset("cover", args.cover.name || "Cover", args.cover.file, src);
    else missingAssets.push(`Cover image not found: ${args.cover.file}`);
  }

  const dependencies = new Map();
  const scanDeps = (payload) => {
    for (const refId of referencedOwnIds(payload, ownById)) {
      if (selectedIds.has(refId) || dependencies.has(refId)) continue;
      const rec = ownById.get(refId);
      if (rec) dependencies.set(refId, { id: rec.id, name: rec.name, type: rec.type });
    }
  };

  const bookImages = [];
  if (includeBook) {
    for (const ref of bookPageRefs) {
      const page = bookData.pages?.[ref.id];
      if (!page) continue;
      scanDeps(page);
      for (const block of Array.isArray(page.blocks) ? page.blocks : []) {
        if ((block.kind === "picture" || block.kind === "textpic") && block.file) {
          const src = block.sourceBook || "@own";
          bookImages.push({ file: block.file, sourceBook: src, name: block.name || block.caption || ref.name });
          const found = table.pictureForExport?.(block.file, src);
          if (found) pushAsset("book", block.name || block.caption || block.file, block.file, src);
          else missingAssets.push(`Book page "${page.name || ref.name}" image missing: ${block.file}`);
        }
      }
    }
  }

  const unplacedEncounters = [];
  for (const record of selected) {
    scanDeps(record.data);
    if (record.type === "image") {
      const file = String(record.data?.file ?? "");
      const src = record.data?.own ? "@own" : String(record.data?.book ?? "");
      if (file) pushAsset("map", record.name, file, src || "@own");
      if (!table.mapForExport?.(record)) missingAssets.push(`Map image missing for "${record.name}"`);
    }
    if (record.type === "npc" || record.type === "item") {
      for (const key of ["picture", "token", "portrait"]) {
        const ref = record.data?.[key];
        if (typeof ref === "string" && ref) {
          const pic = table.pictureForExport?.(ref, record.source ?? "");
          if (pic) pushAsset("art", `${record.name} (${key})`, ref, ref.startsWith("@campaign/") ? "@art" : "");
        }
      }
    }
    if (record.type === "battle") {
      let wanted = 0;
      let placed = 0;
      for (const [, row] of rows(record.data?.npclist)) {
        const count = Math.max(0, Number.parseInt(String(row.count ?? 1), 10) || 1);
        const spots = rows(row.maplink).filter(([, m]) => m && (m.x !== undefined || m.y !== undefined)).length;
        wanted += count;
        placed += Math.min(count, spots);
      }
      if (wanted > placed) unplacedEncounters.push({ id: record.id, name: record.name, placed, wanted });
    }
  }

  return {
    book: { chapters: chapters.length, pages: bookPageRefs.length, images: bookImages },
    audience: {
      forPlayers: Boolean(args.forPlayers),
      records: selected.length,
      bookPages: includeBook ? bookPageRefs.length : 0,
      assets: assets.length,
    },
    preflight: {
      dependencies: [...dependencies.values()],
      unplacedEncounters,
      missingAssets,
    },
    assets,
  };
}

// Module export: the campaign's own records and Campaign Book chapters/pages into a .kpack in the packs folder.
function moduleExport(table, args) {
  const { exportPack, EXPORTABLE } = require("./exportPack.cjs");
  const kinds = new Set([].concat(args.types ?? []).map(String));
  const ids = new Set([].concat(args.ids ?? []).map(String));
  const records = table.records.list({}).filter((record) => !record.source && EXPORTABLE.has(record.type) && (kinds.has(record.type) || ids.has(record.id)));
  const maps = new Map(records.filter((record) => record.type === "image").map((record) => [record.id, table.mapForExport(record)]));
  const art = new Map();
  for (const record of records.filter((item) => item.type === "npc" || item.type === "item")) {
    const found = {};
    for (const key of ["picture", "token", "portrait"]) {
      const reference = record.data?.[key];
      const picture = typeof reference === "string" && reference ? table.pictureForExport?.(reference, record.source ?? "") : null;
      if (picture) found[key] = { reference, ...picture };
    }
    if (Object.keys(found).length) art.set(record.id, found);
  }
  const shouldIncludeBook = args.forPlayers ? args.includeBook === true : args.includeBook !== false;
  const book = shouldIncludeBook ? table.campaignBookForExport?.() ?? null : null;
  const bookPictures = new Map();
  if (book?.pages) {
    for (const page of Object.values(book.pages)) {
      for (const block of Array.isArray(page?.blocks) ? page.blocks : []) {
        if ((block.kind === "picture" || block.kind === "textpic") && block.file) {
          const src = block.sourceBook || "@own";
          const picKey = `${src}|${block.file}`;
          if (!bookPictures.has(picKey)) {
            const found = table.pictureForExport?.(block.file, src);
            if (found) bookPictures.set(picKey, found);
          }
        }
      }
    }
  }
  // Recheck dependencies & missing assets at write time (audit M10) so stale preflight cannot silently omit files.
  const writeCheck = moduleExportInfo(table, args);
  const omissions = writeCheck.preflight?.missingAssets ?? [];
  if (omissions.length > 0 && args.allowIncomplete === false) {
    throw new Error(`Export blocked: ${omissions.length} missing asset${omissions.length === 1 ? "" : "s"} (${omissions.slice(0, 3).join("; ")}${omissions.length > 3 ? ` +${omissions.length - 3} more` : ""}). Fix the assets or explicitly allow an incomplete export.`);
  }
  const cover = args.cover?.file ? table.pictureForExport?.(args.cover.file, args.cover.sourceBook || "@own") : null;
  const made = exportPack({
    records,
    maps,
    art,
    book,
    bookPictures,
    cover,
    fileName: args.fileName,
    name: args.name,
    title: args.title,
    category: args.category,
    author: args.author,
    ruleset: table.ruleset?.() ?? "",
    anyGame: Boolean(args.anyGame),
    forPlayers: Boolean(args.forPlayers),
    readOnly: Boolean(args.readOnly),
    recordViews: Array.isArray(args.recordViews) ? args.recordViews : [],
  });
  table.booksChanged?.();
  return { ...made, omissions };
}

const MESSAGES = {
  "module-export": (table, msg) => moduleExport(table, msg),
  "module-export-info": (table, msg) => moduleExportInfo(table, msg),
  "foundry-import": (table, msg) => foundryImport(table, msg),
  "item-import": (table, msg) => itemImport(table, msg),
  "race-import": (table, msg) => raceImport(table, msg),
  "item-forge": (table, msg, ctx) => itemForge(table, msg, ctx.readBook),
  "npc-import": (table, msg) => npcImport(table, msg),
  "record-copy": (table, msg, ctx) => copyRecord(table, msg, ctx.readBook),
  "record-revert": (table, msg, ctx) => revertRecord(table, msg, ctx.readBook),
  story: (table, msg) => storyAction(table, msg),
  "table-roll": (table, msg, ctx) => tableAction(table, msg, ctx.seat, ctx.from),
  identify: (table, msg) => identify(table, msg),
  encounter: (table, msg, ctx) => encounterAction(table, msg, ctx.from),
  parcel: (table, msg, ctx) => parcelAction(table, msg, ctx.from),
  quest: (table, msg) => questAction(table, msg),
};
async function message(table, msg, ctx) {
  const handler = MESSAGES[msg.type];
  if (!handler) throw new Error("Unknown request.");
  if (ctx.seat?.role !== "dm" && msg.type !== "table-roll") throw new Error("That is the GM's.");
  const { type: _type, req: _req, ...args } = msg;
  return handler(table, args, ctx);
}

module.exports = { foundryImport, moduleExport, moduleExportInfo, itemImport, raceImport, itemForge, npcImport, message, copyRecord, revertRecord, storyAction, tableAction, rollOn, findTable, identify, parcelAction, parcelContents, encounterAction, encounterXp, questAction, unidentified, itemName };
