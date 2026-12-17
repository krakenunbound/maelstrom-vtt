// A shop at the table: the GM's record (type "shop") of items for sale, picked from the campaign's items (a book's
// or the campaign's own), each a copy of the item with its price (the item's cost, or the GM's own), and a stock
// (none: as many as wanted); the shop's prices changed by a percent (markup), and what it pays for an item sold to
// it (sellPercent of the item's cost). Shared with the players as any record is; a player buys for their own
// character: the price is taken from the sheet's coins in the game's money (shared/shop.mjs), the item lands in its
// gear as the game keeps gear (party.cjs giveOne), the stock goes down and chat says so. The GM also sells a
// character's item back to the shop. One function for the table's message and the agent's tool (kraken_shop).
const { shopMoney, shopPrice, purseOf, payCoins, addCoins, moneyText, priceOf } = require("../shared/shop.mjs");
const { itemName } = require("./records.cjs");

const text = (value, max = 120) => String(value ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
const rows = (value) => Object.entries(value && typeof value === "object" ? value : {}).filter(([, row]) => row && typeof row === "object");
const nextKey = (list) => {
  let n = Object.keys(list ?? {}).length + 1;
  while (`id-${String(n).padStart(5, "0")}` in (list ?? {})) n += 1;
  return `id-${String(n).padStart(5, "0")}`;
};
const percent = (value, fallback, min, max) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const countOf = (value) => Math.max(1, Math.min(99, Math.round(Number(value) || 1)));
// A stock: a whole number from 0, or none (null: as many as wanted).
const stockOf = (value) => (value === null || value === undefined || value === "" || Number(value) < 0 ? null : Math.min(9999, Math.round(Number(value) || 0)));

// The game's money: the GM's own coin list (Settings), else the game's party sheet's.
function moneyOf(table) {
  const own = table.options?.()?.currencies;
  if (Array.isArray(own) && own.length) return shopMoney(own);
  const { rulesetFor } = require("../shared/rulesets/registry.mjs");
  return shopMoney(rulesetFor(table.ruleset?.() ?? "").party?.currency ?? ["GP"]);
}
const words = (value, money) => moneyText(value, { credits: money.credits, gold: money.gold });

function shopOf(table, id, seat) {
  const record = table.records.get(String(id ?? ""), seat);
  if (!record || record.type !== "shop") throw new Error(`No shop ${id ?? ""}.`);
  return record;
}
// A character the seat may buy for: a player's own (the GM's: any).
function characterOf(table, id, seat) {
  const record = table.records.get(String(id ?? ""), seat);
  if (!record || record.type !== "character") throw new Error("No such character.");
  if (seat?.role !== "dm" && String(record.owner ?? "").toLowerCase() !== String(seat?.name ?? "").toLowerCase()) throw new Error("That is not your character.");
  return record;
}
// The item a shop's row is: a copy of its data (its name and identification kept), without the shop's own fields.
const itemOfRow = (row) => Object.fromEntries(Object.entries(row).filter(([key]) => !["stock", "fgPath", "count"].includes(key)));

// The shop as a seat sees it: each item's price in the game's money and its stock.
function shopView(table, shop, character = null) {
  const money = moneyOf(table);
  const markup = Number(shop.data?.markup) || 0;
  const items = rows(shop.data?.itemlist).map(([key, row]) => {
    const price = money ? shopPrice(row.cost, markup, money) : null;
    return { key, name: itemName(row), price, priceText: price === null ? "no price" : words(price, money), stock: stockOf(row.stock) };
  });
  const purse = character && money ? purseOf(character.data?.coins, money) : null;
  return { id: shop.id, name: shop.name, markup, sellPercent: percent(shop.data?.sellPercent, 50, 0, 200), money: money ? (money.credits ? "credits" : money.coins.join(" ")) : "none", items, ...(character ? { character: character.name, purse, purseText: purse === null ? "" : words(purse, money) } : {}) };
}

async function addItem(table, shop, args, readBook) {
  let source = null;
  if (args.book && args.path) source = await readBook?.(String(args.book), String(args.path));
  else if (args.item) source = table.records.get(String(args.item));
  if (!source || source.type !== "item") throw new Error(`No item ${args.path ?? args.item ?? ""}.`);
  const data = { ...structuredClone(source.data ?? {}), name: source.name };
  delete data.fgPath;
  delete data.count;
  if (args.cost !== undefined && String(args.cost).trim()) data.cost = text(args.cost, 40);
  const stock = stockOf(args.stock);
  const list = shop.data?.itemlist ?? {};
  return table.records.update(shop.id, { data: { itemlist: { [nextKey(list)]: { ...data, ...(stock === null ? {} : { stock }) } } } }, table.seat);
}

// A purchase: checked, then the stock and the coins taken (nothing waited for in between, so two buyers cannot
// both have the last one), then the item given.
async function buy(table, shop, args, seat, from) {
  const money = moneyOf(table);
  if (!money) throw new Error("This game keeps no money a shop takes.");
  const character = characterOf(table, args.character, seat);
  const key = String(args.key ?? "");
  const row = shop.data?.itemlist?.[key];
  if (!row || typeof row !== "object") throw new Error("That is not for sale here.");
  const count = countOf(args.count);
  const stock = stockOf(row.stock);
  if (stock !== null && stock < count) throw new Error(stock ? `${shop.name} has only ${stock} of ${itemName(row)}.` : `${shop.name} has no ${itemName(row)} left.`);
  const each = shopPrice(row.cost, shop.data?.markup, money);
  if (each === null) throw new Error(`${itemName(row)} has no price.`);
  const total = each * count;
  const patch = payCoins(character.data?.coins, total, money);
  if (!patch) throw new Error(`${character.name} has ${words(purseOf(character.data?.coins, money), money)}; ${count > 1 ? `${count} ${itemName(row)}` : itemName(row)} cost ${words(total, money)}.`);
  if (Object.keys(patch).length) table.records.update(character.id, { data: { coins: patch } }, table.seat);
  if (stock !== null) table.records.update(shop.id, { data: { itemlist: { [key]: { stock: stock - count } } } }, table.seat);
  await require("./party.cjs").giveOne(table, { id: character.id, name: character.name, data: character.data }, { name: row.name, item: { ...itemOfRow(row), count: 1 } }, count);
  table.say(`[SHOP] ${character.name} buys ${count > 1 ? `${count} × ` : ""}${itemName(row)} at ${shop.name} for ${words(total, money)}.`, from);
  return { bought: itemName(row), count, paid: total, paidText: words(total, money), ...shopView(table, table.records.get(shop.id), table.records.get(character.id)) };
}

// The GM sells a character's item to the shop: sellPercent of its cost (not the shop's markup), the item out of
// the gear (the sheet's own edit, worked out again), into the shop's stock.
async function sell(table, shop, args, from) {
  const money = moneyOf(table);
  if (!money) throw new Error("This game keeps no money a shop takes.");
  const character = characterOf(table, args.character, table.seat);
  const key = String(args.key ?? "");
  const row = character.data?.inventorylist?.[key];
  if (!row || typeof row !== "object") throw new Error(`${character.name} has no such item.`);
  const rawCount = row.count === undefined || row.count === "" || row.count === null ? 1 : Math.round(Number(row.count));
  if (!(rawCount > 0)) throw new Error(`${character.name} has no ${itemName(row)} left to sell.`);
  const has = rawCount;
  const count = Math.min(has, countOf(args.count));
  const base = priceOf(row.cost, money.credits);
  if (base === null) throw new Error(`${itemName(row)} has no price to sell at.`);
  const pct = percent(args.percent ?? shop.data?.sellPercent, 50, 0, 200);
  const paid = Math.floor((base * count * pct) / 100);
  await table.editCharacter(character, [count >= has ? { path: `inventorylist.${key}`, value: null } : { path: `inventorylist.${key}.count`, value: has - count }]);
  const after = table.records.get(character.id);
  const patch = addCoins(after.data?.coins, paid, money);
  if (Object.keys(patch).length) table.records.update(character.id, { data: { coins: patch } }, table.seat);
  // Into the shop: onto its row of that item (more in stock), else a new row with what was sold.
  const now = table.records.get(shop.id);
  const same = rows(now.data?.itemlist).find(([, item]) => String(item.name).toLowerCase() === String(row.name).toLowerCase());
  if (same) {
    const stock = stockOf(same[1].stock);
    if (stock !== null) table.records.update(shop.id, { data: { itemlist: { [same[0]]: { stock: stock + count } } } }, table.seat);
  } else {
    const item = Object.fromEntries(Object.entries(row).filter(([field]) => !["count", "carried", "location", "fgPath", "attune"].includes(field)));
    table.records.update(shop.id, { data: { itemlist: { [nextKey(now.data?.itemlist)]: { ...item, stock: count } } } }, table.seat);
  }
  table.say(`[SHOP] ${character.name} sells ${count > 1 ? `${count} × ` : ""}${itemName(row)} to ${shop.name} for ${words(paid, money)} (${pct}%).`, from);
  return { sold: itemName(row), count, paid, paidText: words(paid, money), ...shopView(table, table.records.get(shop.id), table.records.get(character.id)) };
}

// args: { action, id, ... }; ctx: { seat, from, readBook }. A player may open a shop shared with them and buy for
// their own character; everything else is the GM's.
async function shopAction(table, args, { seat = table.seat, from = "GM", readBook = table.readBookRecord } = {}) {
  const action = String(args.action ?? "");
  const gm = seat?.role === "dm";
  if (!gm && !["open", "buy"].includes(action)) throw new Error("That is the GM's.");
  if (action === "create") {
    const markup = percent(args.markup, 0, -100, 1000);
    const sellPercent = percent(args.sellPercent, 50, 0, 200);
    return table.records.create({ type: "shop", name: text(args.name) || "Shop", visibility: "gm", data: { markup, sellPercent, itemlist: {} } }, table.seat);
  }
  const shop = shopOf(table, args.id, seat);
  if (action === "open") return shopView(table, shop, args.character ? characterOf(table, args.character, seat) : null);
  // A paused game (the GM's pause) holds a player's purchase; the shop still opens.
  if (action === "buy" && !gm && table.options?.()?.paused) throw new Error("The game is paused.");
  if (action === "buy") return buy(table, shop, args, seat, from);
  if (action === "sell") return sell(table, shop, args, from);
  if (action === "add") return shopView(table, await addItem(table, shop, args, readBook));
  if (action === "set") {
    const patch = {};
    if (args.markup !== undefined) patch.markup = percent(args.markup, 0, -100, 1000);
    if (args.sellPercent !== undefined) patch.sellPercent = percent(args.sellPercent, 50, 0, 200);
    return shopView(table, table.records.update(shop.id, { ...(args.name ? { name: text(args.name) } : {}), data: patch }, table.seat));
  }
  if (action === "item") {
    const key = String(args.key ?? "");
    if (!shop.data?.itemlist?.[key]) throw new Error("No such item in the shop.");
    const patch = {};
    // stock: a number, or null / -1 / "" for as many as wanted.
    if ("stock" in args) patch.stock = stockOf(args.stock);
    if (args.cost !== undefined) patch.cost = text(args.cost, 40);
    return shopView(table, table.records.update(shop.id, { data: { itemlist: { [key]: patch } } }, table.seat));
  }
  if (action === "remove") {
    if (!shop.data?.itemlist?.[String(args.key ?? "")]) throw new Error("No such item in the shop.");
    return shopView(table, table.records.update(shop.id, { data: { itemlist: { [String(args.key)]: null } } }, table.seat));
  }
  throw new Error("kraken_shop does create, add, set, item, remove, open, buy or sell.");
}

module.exports = { shopAction, shopView, moneyOf };
