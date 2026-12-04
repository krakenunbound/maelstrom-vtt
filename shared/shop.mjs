// Starting money and the shop, for every ruleset's character wizard: prices
// read as the books write them ("15 gp", "5 sp", "20 gc", "300 cr", "Cr500"),
// a purse in the smallest coin (copper; a credit is a credit), what is left
// as coins in the game's own money. Plain functions, the host's and the
// wizard's.

// A coin's worth in copper; gold crowns (Descending Darkness) are gold pieces.
export const COIN = { pp: 1000, gp: 100, gc: 100, ep: 50, sp: 10, cp: 1 };

// "15 gp" -> 1500 (copper); "300 cr" / "Cr300" / "MCr 1" -> 300 credits. null: no price.
// A price that is not a finite, non-negative number ("1.2.3 cr") is no price.
export function priceOf(text, credits = false) {
  const value = rawPrice(text, credits);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
function rawPrice(text, credits) {
  const source = String(text ?? "").toLowerCase().replace(/,/g, "").trim();
  if (!source) return null;
  if (credits) {
    const mcr = /^mcr\s*([\d.]+)/.exec(source) ?? /([\d.]+)\s*mcr$/.exec(source);
    if (mcr) return Math.round(Number(mcr[1]) * 1e6);
    const kcr = /^kcr\s*([\d.]+)/.exec(source) ?? /([\d.]+)\s*kcr$/.exec(source);
    if (kcr) return Math.round(Number(kcr[1]) * 1000);
    const cr = /^cr\s*([\d.]+)/.exec(source) ?? /^([\d.]+)\s*(cr|credits?)?$/.exec(source);
    return cr ? Math.round(Number(cr[1])) : null;
  }
  const match = /^([\d.]+)\s*(pp|gp|gc|ep|sp|cp)\b/.exec(source);
  if (!match) return null;
  return Math.round(Number(match[1]) * COIN[match[2]]);
}

// Money as people say it: 1525 copper -> "15 gp 2 sp 5 cp" (gc for crowns); credits "Cr1,500".
export function moneyText(amount, { credits = false, gold = "gp" } = {}) {
  const value = Math.max(0, Math.round(Number(amount) || 0));
  if (credits) return `Cr${value.toLocaleString("en-US")}`;
  const gp = Math.floor(value / 100);
  const sp = Math.floor((value % 100) / 10);
  const cp = value % 10;
  return [gp ? `${gp} ${gold}` : "", sp ? `${sp} sp` : "", cp ? `${cp} cp` : ""].filter(Boolean).join(" ") || `0 ${gold}`;
}

// What is left as a sheet's coins (FG's coin list): gold, silver, copper; or credits.
export function coinsOf(amount, { credits = false, gold = "gp" } = {}) {
  const value = Math.max(0, Math.round(Number(amount) || 0));
  if (credits) return { "id-00001": { name: "Cr", amount: value } };
  return {
    "id-00001": { name: gold.toUpperCase() === "GC" ? "gc" : "gp", amount: Math.floor(value / 100) },
    "id-00002": { name: "sp", amount: Math.floor((value % 100) / 10) },
    "id-00003": { name: "cp", amount: value % 10 },
  };
}

// The starting money a class gives, as a dice formula times a multiplier
// ("4d4 x 10 gp", "3d6x10", "(1d4+1)x10"), or a fixed sum ("(B) 75 GP").
export function moneyPlan(text) {
  const source = String(text ?? "").replace(/,/g, "");
  const fixed = /\(B\)\s*([\d.]+)\s*(gp|gc|cr)/i.exec(source);
  if (fixed) return { fixed: Number(fixed[1]), formula: "", times: 1 };
  const dice = /\(?\s*(\d*d\d+(?:\s*[+-]\s*\d+)?)\s*\)?\s*(?:[x×*]\s*(\d+))?/i.exec(source);
  if (dice) return { fixed: 0, formula: dice[1].replace(/\s+/g, ""), times: Number(dice[2]) || 1 };
  const plain = /([\d.]+)\s*(gp|gc|cr)/i.exec(source);
  return plain ? { fixed: Number(plain[1]), formula: "", times: 1 } : null;
}

// A cart against a catalog and a purse: what was bought, spent, left.
// catalog: [{ name, cost (in the purse's unit) }]; cart: [[name, count]].
export function checkout(cart, catalog, purse) {
  const problems = [];
  let spent = 0;
  const bought = [];
  for (const [name, countIn] of cart ?? []) {
    const count = Math.max(1, Math.min(99, Math.round(Number(countIn) || 1)));
    const item = catalog.find((entry) => String(entry.name).toLowerCase() === String(name).toLowerCase());
    if (!item || !Number.isFinite(item.cost)) {
      problems.push(`${name} is not for sale.`);
      continue;
    }
    spent += item.cost * count;
    bought.push({ ...item, count });
  }
  if (spent > purse) problems.push(`That costs ${spent}, more than the ${purse} there is.`);
  return { bought, spent, left: Math.max(0, purse - spent), problems };
}

// --- A shop at the table (electron/shop.cjs): prices in the game's money, paid from a sheet's coins ---------------
// A sheet's coins are FG's coin list ({ "id-00001": { name: "GP", amount: 12 } }); a payment patches those rows
// (matched by name, any case), adds the rows change needs, and leaves coins it does not know alone.

// The money a game keeps (its party sheet's currency, or the GM's own list): credits (Traveller, Apeira Astra), or
// coins worth copper ({ coins: the game's coin names in lower case, gold: "gp" or Descending Darkness's "gc" }).
// null: a game with no money a shop can take (Fate, Ironsworn's Supply, Forged's Coin).
export function shopMoney(currency = []) {
  const given = (currency ?? []).map((name) => String(name));
  const names = given.map((name) => name.toLowerCase());
  if (names.includes("cr")) return { credits: true, coins: ["cr"], gold: "gp", names: ["Cr"] };
  const coins = names.filter((name) => name in COIN);
  if (!coins.length) return null;
  return { credits: false, coins, gold: coins.includes("gp") || !coins.includes("gc") ? "gp" : "gc", names: given.filter((name) => name.toLowerCase() in COIN) };
}

// An item's price at a shop that changes its prices by markup percent (+20: dearer, -10: cheaper), in the purse's
// unit (copper; a credit). null: the item has no price.
export function shopPrice(cost, markup = 0, money = { credits: false }) {
  const base = priceOf(cost, Boolean(money?.credits));
  if (base === null) return null;
  return Math.max(0, Math.round((base * (100 + (Number(markup) || 0))) / 100));
}

const rowsOf = (coins) => Object.entries(coins && typeof coins === "object" ? coins : {}).filter(([, row]) => row && typeof row === "object");
const worthOf = (name, money) => {
  const key = String(name ?? "").toLowerCase();
  if (money?.credits) return key === "cr" || key === "credits" ? 1 : key === "mcr" ? 1e6 : 0;
  return COIN[key] ?? 0;
};
// The purse's worth, in its unit.
export function purseOf(coins, money) {
  return rowsOf(coins).reduce((sum, [, row]) => sum + worthOf(row.name, money) * Math.max(0, Math.round(Number(row.amount) || 0)), 0);
}
function nextCoinKey(taken) {
  let n = taken.size + 1;
  while (taken.has(`id-${String(n).padStart(5, "0")}`)) n += 1;
  const key = `id-${String(n).padStart(5, "0")}`;
  taken.add(key);
  return key;
}
// Money added to a purse (amounts worked out by row key): as the game's gold, silver and copper (no platinum or
// electrum handed out); a game with no smaller coin than its gold keeps what is under it.
function addInto(rows, amounts, value, money) {
  const taken = new Set(rows.map(([key]) => key));
  const keyFor = (name) => {
    const found = rows.find(([, row]) => String(row.name).toLowerCase() === name);
    if (found) return found[0];
    const key = nextCoinKey(taken);
    const shown = (money.names ?? []).find((coin) => String(coin).toLowerCase() === name) ?? name.toUpperCase();
    rows.push([key, { name: shown, amount: 0 }]);
    amounts.set(key, 0);
    return key;
  };
  if (money.credits) {
    const key = keyFor("cr");
    amounts.set(key, (amounts.get(key) ?? 0) + value);
    return;
  }
  let left = value;
  for (const name of [money.gold, "sp", "cp"]) {
    if (!money.coins.includes(name) || left <= 0) continue;
    const count = Math.floor(left / COIN[name]);
    if (!count) continue;
    const key = keyFor(name);
    amounts.set(key, (amounts.get(key) ?? 0) + count);
    left -= count * COIN[name];
  }
}
const patchOf = (rows, amounts, before) =>
  Object.fromEntries(rows.filter(([key]) => amounts.get(key) !== before.get(key)).map(([key, row]) => [key, { name: row.name, amount: amounts.get(key) }]));

// A price paid from a purse, the smallest coins first, change given back in the game's coins when a bigger coin is
// broken. Returns the coins' patch ({ key: { name, amount } }), or null when the purse is too thin.
export function payCoins(coins, price, money) {
  const cost = Math.max(0, Math.round(Number(price) || 0));
  if (!money || purseOf(coins, money) < cost) return null;
  const rows = rowsOf(coins).map(([key, row]) => [key, { ...row }]);
  const before = new Map(rows.map(([key, row]) => [key, Math.max(0, Math.round(Number(row.amount) || 0))]));
  const amounts = new Map(before);
  const known = rows.filter(([, row]) => worthOf(row.name, money) > 0).sort((a, b) => worthOf(a[1].name, money) - worthOf(b[1].name, money));
  let owed = cost;
  for (const [key, row] of known) {
    const worth = worthOf(row.name, money);
    const take = Math.min(amounts.get(key), Math.floor(owed / worth));
    amounts.set(key, amounts.get(key) - take);
    owed -= take * worth;
  }
  // What is still owed is less than any coin left: the smallest of them is broken and its change given back.
  if (owed > 0) {
    const [key, row] = known.find(([coin]) => amounts.get(coin) > 0);
    amounts.set(key, amounts.get(key) - 1);
    addInto(rows, amounts, worthOf(row.name, money) - owed, money);
  }
  return patchOf(rows, amounts, before);
}
// Money into a purse (an item sold to a shop): the coins' patch.
export function addCoins(coins, value, money) {
  const rows = rowsOf(coins).map(([key, row]) => [key, { ...row }]);
  const before = new Map(rows.map(([key, row]) => [key, Math.max(0, Math.round(Number(row.amount) || 0))]));
  const amounts = new Map(before);
  addInto(rows, amounts, Math.max(0, Math.round(Number(value) || 0)), money);
  return patchOf(rows, amounts, before);
}
