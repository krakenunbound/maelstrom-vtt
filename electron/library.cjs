const { readModule } = require("./importers/fgModule.cjs");

// FG's Library for an adventure module, on the host: its NPCs (to the combat
// tracker), its encounters (FG's battles: their NPCs on the tracker, their
// tokens where FG placed them on the map that is open), its treasure parcels
// (to the party sheet's parcel), its tables (rolled by the host's dice) and
// its story entries (FG's Story list: the adventure's text, read by the GM).
// The module is read in place, its records kept in memory a few at a time.

// image: every picture (FG's Images & Maps: maps, handouts, portraits); map: only the maps.
const KINDS = { image: "image", map: "image", npc: "npc", battle: "battle", parcel: "treasureparcels", table: "tables", story: "encounter" };
// FG's random encounters (battlerandom: each creature's count a dice expression, "1d4+1", "$PC") are listed with the
// encounters, to Generate an encounter from.
// (a rulebook's tables, reference.tables in FG's store books, are records of type "table")
const ALSO = { battle: ["battlerandom"], table: ["table"] };
const cache = new Map();
// The GM's shelf: a book named by its id, its name or its title is read from
// its own file (a pack, a module whose file name is not its name, a bundled book).
let resolveBook = (name) => name;
// A book's formatted words as HTML with its links resolved (the shelf's, as a page's); none: links shown dead.
let linkHtml = null;
function useShelf(resolve, html = null) {
  const current = (name) => resolve(name) ?? name;
  cache.clear();
  resolveBook = current;
  linkHtml = html;
  return () => {
    if (resolveBook !== current) return;
    resolveBook = (name) => name;
    linkHtml = null;
    cache.clear();
  };
}
function moduleRecords(moduleName) {
  let records = cache.get(moduleName);
  if (!records) {
    records = readModule(resolveBook(moduleName), { only: new Set([...Object.values(KINDS), ...Object.values(ALSO).flat()]) }).records;
    cache.set(moduleName, records);
    if (cache.size > 4) cache.delete(cache.keys().next().value);
  }
  return records;
}
const rows = (value) => Object.values(value && typeof value === "object" ? value : {}).filter((row) => row && typeof row === "object");

function list(moduleName, kind, search = "") {
  const type = KINDS[kind];
  if (!type) throw new Error("Which list? image, map, npc, battle, parcel, table or story.");
  const want = String(search).toLowerCase();
  const maps = kind === "map" || kind === "image" ? require("./importers/fgMaps.cjs") : null;
  return moduleRecords(moduleName)
    .filter((record) => (record.type === type || (ALSO[kind] ?? []).includes(record.type)) && (!want || String(record.name).toLowerCase().includes(want)))
    // A module's maps (not its handouts and portraits), each with its picture.
    .filter((record) => !maps || ((kind === "image" || maps.isMap(record)) && maps.mapPicture(record)))
    .map((record) => {
      const out = { path: record.data.fgPath, name: record.name, category: record.data.fgCategory ?? "" };
      if (kind === "battle") out.npcs = rows(record.data.npclist).map((row) => `${row.expr || row.count || 1} ${row.name}`).join(", ");
      if (record.type === "battlerandom") out.random = true;
      if (kind === "npc") out.summary = [record.data.hdtext ? `HD ${record.data.hdtext}` : "", record.data.ac != null && record.data.ac !== "" ? `AC ${record.data.ac.total ?? record.data.ac}` : "", record.data.attackstext ?? ""].filter(Boolean).join(" · ");
      if (kind === "parcel") out.summary = [...rows(record.data.itemlist).map((item) => item.name), ...rows(record.data.coinlist).map((coin) => `${coin.amount} ${coin.description ?? coin.name ?? ""}`)].join(", ").slice(0, 200);
      if (kind === "image") {
        out.file = maps.mapPicture(record);
        out.map = maps.isMap(record);
      }
      if (kind === "map") {
        out.file = maps.mapPicture(record);
        const grid = Number(String(record.data.image?.gridsize ?? "").split(",")[0]) || 0;
        out.summary = grid ? `grid ${grid}px` : "";
      }
      if (kind === "table") out.summary = `${record.data.dice ?? ""}${Number(record.data.mod) ? `+${record.data.mod}` : ""}`;
      return out;
    })
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

function find(moduleName, fgPath) {
  const record = moduleRecords(moduleName).find((item) => item.data.fgPath === fgPath);
  if (!record) throw new Error(`Nothing at ${fgPath} in ${moduleName}.`);
  return record;
}
const moduleOf = (fgPath) => String(fgPath).split("@").slice(1).join("@");

// The NPC as a campaign record (made once, kept for the GM).
// name: the encounter row's, for a link made to another copy of the book (FG's own module numbers its creatures
// npc.id-00637; a pack of the same book names them npc.cc_mon_worg): the book's creature of that name.
function ensureNpc(table, fgPath, name = "") {
  const existing = table.records.list({ type: "npc" }).find((record) => record.data?.fgPath === fgPath);
  if (existing) return existing;
  let source;
  try {
    source = find(moduleOf(fgPath), fgPath);
  } catch (error) {
    const wanted = String(name ?? "").trim().toLowerCase();
    source = wanted ? moduleRecords(moduleOf(fgPath)).find((item) => item.type === "npc" && String(item.name).trim().toLowerCase() === wanted) : null;
    if (!source) throw error;
    const kept = table.records.list({ type: "npc" }).find((record) => record.data?.fgPath === source.data.fgPath);
    if (kept) return kept;
  }
  return table.records.create({ id: source.id, type: "npc", name: source.name, visibility: "gm", data: source.data }, table.seat);
}

// A creature's count: a number, or dice and sums ("1d4+1", "2d6-1"), $PC the party's members (FG's random
// encounters), rolled on the host.
function rollCount(table, expression) {
  const party = require("./party.cjs");
  const members = Array.isArray(party.partyRecord(table).data.members) ? party.partyRecord(table).data.members.length : 0;
  const words = String(expression ?? "1").replace(/\$PC/gi, String(members)).replace(/\s+/g, "");
  if (!words) return 1;
  if (!/^[\d+\-dD]+$/.test(words)) throw new Error(`A count is a number or dice (1d4+1, $PC): ${expression}`);
  if (/d/i.test(words)) return table.dice.roll(words).total;
  return words.match(/[+-]?\d+/g)?.reduce((sum, term) => sum + Number(term), 0) ?? 0;
}

// A parcel's coin amount or item count: a number ("1,000" too), or dice a book gives for treasure ("2d6*100" cp,
// "20d6" pp: each of 20 holds 1d6), rolled on the host when the parcel is handed out.
function rollAmount(table, value) {
  if (typeof value === "number") return value;
  const words = String(value ?? "").replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/[x×]/gi, "*").replace(/\s+/g, "");
  if (!words) return 0;
  if (/d/i.test(words) && /^[\d+\-*/dD()]+$/.test(words)) return Math.max(0, table.dice.roll(words).total);
  return Number(words) || 0;
}

// An encounter onto the combat tracker; tokens where FG put them when that map is open.
// battle: a module's encounter by its FG path, or a campaign encounter record
// (kraken_encounter: its NPCs the campaign's own, a count that may be dice,
// rolled now, and spots kept per scene).
async function addBattle(table, fgPath, { place = true } = {}) {
  const battle = typeof fgPath === "object" && fgPath ? fgPath : find(moduleOf(fgPath), fgPath);
  const frame = table.map.frame();
  const sceneId = (table.map.scene?.() ?? table.scene?.())?.id ?? null;
  const added = [];
  // The tokens, placed once every creature is known (a PDF's battle is moved onto the map's floor first).
  const pending = [];
  // Kept spots no creature came for (a count rolled lower than the spots picked).
  const unused = [];
  // A creature linked with no book (FG's "npc.lizardfolk", or "@*") is the encounter's own book's.
  const ownBook = moduleOf(battle.data?.fgPath ?? (typeof fgPath === "string" ? fgPath : ""));
  for (const row of rows(battle.data.npclist)) {
    const linked = String(row.link?.recordname ?? "").replace(/@\*$/, "");
    if (!linked) continue;
    const npcPath = linked.includes("@") || !ownBook ? linked : `${linked}@${ownBook}`;
    const record = table.records.get(npcPath)?.type === "npc" ? table.records.get(npcPath) : ensureNpc(table, npcPath, row.name);
    const counted = rollCount(table, row.expr || row.count);
    const count = Math.max(1, Math.min(100, counted || 1));
    // Kraken's own spots (a campaign encounter's, by scene), or FG's (by its image).
    const own = rows(row.maplink).filter((spot) => spot.scene && spot.scene === sceneId);
    const spots = own.length ? own : rows(row.maplink).filter((spot) => frame && String(spot.imageref?.recordname ?? "").replace(/\.image@.*$|@.*$/g, "") === frame.image);
    const entries = await table.combat.add({ recordId: record.id, count, hidden: false, ...(row.faction ? { faction: row.faction } : {}) }, table.seat);
    const list = Array.isArray(entries) ? entries : [entries];
    list.forEach((entry, index) => {
      const spot = spots[index];
      if (!place || !spot || (!frame && !own.length)) return;
      // FG's map position (an encounter's maplink): from the picture's centre, y down (its pins'
      // matrices are y up; B2's 69 encounters sit on their pins only read this way); Kraken's: the map's own.
      // A newer module's map has its origin at the picture's top left (the picture layer's place, frame.base).
      const x = own.length ? Number(spot.x) : frame.width / 2 + Number(spot.imagex) - Number(frame.base?.x ?? 0);
      const y = own.length ? Number(spot.y) : frame.height / 2 + Number(spot.imagey) + Number(frame.base?.y ?? 0);
      const unknown = String(row.unidentified ?? "").trim() || (Number(record.data?.isidentified) === 0 && record.data?.nonid_name ? String(record.data.nonid_name) : "");
      pending.push({ entry, record, x, y, unknown, faction: row.faction === "friend" ? "friend" : row.faction === "neutral" ? "neutral" : "foe", fromBook: !own.length });
    });
    added.push(...list.map((entry) => entry.name));
    // Spots its roll did not fill (1d4+1 picked for five, three came): the tokens put on them go.
    if (place && own.length > list.length) unused.push({ recordId: record.id, spots: own.slice(list.length) });
  }
  // A battle of a book converted from a PDF says only about where its room is: its creatures go on the nearest free
  // floor squares of that room (read from the map's picture), not on rock or walls. A VTT's exact spots stay.
  const bookSpots = pending.filter((item) => item.fromBook);
  if (bookSpots.length && frame && table.bookFromPdf?.(frame.module)) {
    try {
      const grid = table.map.scene?.()?.grid ?? null;
      const bytes = table.bookPictureOf?.(frame.module, frame.image);
      if (grid && bytes) {
        const plan = require("./floorPlan.cjs");
        const floor = await plan.floorSquares(`${frame.module}|${frame.image}`, bytes, { size: grid.size, offsetX: grid.offsetX ?? 0, offsetY: grid.offsetY ?? 0 });
        const size = Number(grid.size);
        const taken = new Set((table.map.tokens?.() ?? []).map((token) => `${Math.floor((token.x - (((grid.offsetX ?? 0) % size) + size) % size) / size)},${Math.floor((token.y - (((grid.offsetY ?? 0) % size) + size) % size) / size)}`));
        const moved = plan.placeOnFloor(bookSpots.map((item) => ({ x: item.x, y: item.y })), floor, { size, offsetX: grid.offsetX ?? 0, offsetY: grid.offsetY ?? 0 }, taken);
        bookSpots.forEach((item, index) => Object.assign(item, { x: moved[index].x, y: moved[index].y }));
      }
    } catch {
      /* the spots as the book gives them */
    }
  }
  // A token of the creature already standing on its spot (put there when the GM picked the spots, or by a quick
  // map) and on no one's tracker line is the one it takes, not a second beside it.
  const claimed = new Set((table.combat.entries?.() ?? []).map((item) => item.tokenId).filter(Boolean));
  const half = (Number(table.map.squareSize?.()) || 50) / 2;
  for (const { entry, record, x, y, unknown, faction } of pending) {
    const standing = (table.map.tokens?.() ?? []).find((token) => token.recordId === record.id && !claimed.has(token.id) && Math.abs(token.x - x) < half && Math.abs(token.y - y) < half);
    if (standing) claimed.add(standing.id);
    const token = standing
      ? table.map.update(standing.id, { name: entry.name, hidden: true, faction, ...(unknown ? { unidentified: unknown } : {}) }, table.seat)
      : table.map.place({ recordId: record.id, name: entry.name, x, y, hidden: true, ...(unknown ? { unidentified: unknown } : {}), faction, allowSecond: true }, table.seat);
    // Hidden on the map is hidden in the tracker too (and from the turn card): the eye reveals both together.
    table.combat.update(entry.id, { tokenId: token.id, hidden: true }, table.seat);
  }
  for (const { recordId, spots } of unused) {
    for (const token of [...(table.map.tokens?.() ?? [])]) {
      if (token.recordId === recordId && !claimed.has(token.id) && spots.some((spot) => Math.abs(token.x - Number(spot.x)) < half && Math.abs(token.y - Number(spot.y)) < half)) table.map.remove(token.id, table.seat);
    }
  }
  table.say(`[ENCOUNTER] ${battle.name}: ${added.join(", ")}${frame || !battle.source ? "" :" (no map open: tokens not placed)"}.`, "Combat", true);
  return { encounter: battle.name, added };
}

// A treasure parcel into the party sheet's parcel (coins and items), for the GM to hand out.
function giveParcel(table, fgPath, party) {
  const parcel = find(moduleOf(fgPath), fgPath);
  const coins = {};
  for (const coin of rows(parcel.data.coinlist)) {
    const name = String(coin.description ?? coin.name ?? "GP").toUpperCase().slice(0, 6) || "GP";
    coins[name] = (coins[name] ?? 0) + rollAmount(table, coin.amount);
  }
  const items = rows(parcel.data.itemlist).map((item) => ({ name: String(item.name ?? "Item"), count: Math.max(1, rollAmount(table, item.count) || 1), item: item }));
  return party.addToParcel(table, { coins, items, from: parcel.name });
}

// A table rolled on the host (the table engine, shared/tables/roll.mjs: FG's
// dice and modifier, the row its total falls in, linked tables rolled too),
// for the GM's eyes, as the Library is the GM's.
function rollTable(table, fgPath, from = "GM") {
  return require("./content.cjs").rollOn(table, { path: fgPath, hide: true }, table.seat, from);
}

// A story entry's text, as safe HTML (FG's formatted text; its links are not followed).
function storyEntry(fgPath) {
  const record = find(moduleOf(fgPath), fgPath);
  const { toHtml } = require("./books.cjs");
  // Its links (the map, the battle, the printed key, the treasure) resolved as a book page's, so they open.
  const text = typeof record.data.text === "string" ? record.data.text : "";
  let html = "";
  if (text) {
    try {
      html = linkHtml ? linkHtml(moduleOf(fgPath), text) : toHtml(text, () => null);
    } catch {
      html = toHtml(text, () => null);
    }
  }
  // The entries before and after it, in the Story list's order (its arrows step through them).
  const order = list(moduleOf(fgPath), "story");
  const at = order.findIndex((item) => item.path === fgPath);
  const near = (item) => (item ? { path: item.path, name: item.name } : null);
  return { path: fgPath, name: record.name, category: record.data.fgCategory ?? "", html, prev: at > 0 ? near(order[at - 1]) : null, next: at >= 0 ? near(order[at + 1]) : null };
}

// A book's random tables, as records (the 2E krits read their book's).
function tables(moduleName) {
  return moduleRecords(moduleName).filter((record) => record.type === KINDS.table || ALSO.table.includes(record.type));
}

module.exports = { rollCount, rollAmount, useShelf, resolved: (name) => resolveBook(name), tables, list, find, moduleOf, ensureNpc, addBattle, giveParcel, rollTable, storyEntry, KINDS };
