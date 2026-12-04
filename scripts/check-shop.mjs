// A shop at the table (electron/shop.cjs, kraken_shop): the money arithmetic of shared/shop.mjs (prices in each
// game's coins, the smallest coins paid first, change given back), then a D&D 5E table: the GM makes a shop from
// the campaign's items, shares it; a player buys for their own character over the table's socket (coins taken,
// the item in the gear, the stock down, a chat line), and is refused for another's character, a shop not shared
// with them, an empty purse and an empty shelf; the GM sells an item back at the shop's percent.
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";
import { shopMoney, shopPrice, payCoins, addCoins, purseOf } from "../shared/shop.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// --- The arithmetic ---------------------------------------------------------------------------------------------
const five = shopMoney(["PP", "GP", "EP", "SP", "CP"]);
const purse = { "id-00001": { name: "GP", amount: 5 }, "id-00002": { name: "SP", amount: 3 } };
assert(purseOf(purse, five) === 530, "5 gp 3 sp is 530 cp");
assert(shopPrice("15 gp", 20, five) === 1800 && shopPrice("1,000 gp", -10, five) === 90000 && shopPrice("Approx. varies", 0, five) === null, "prices with the shop's markup");
// 45 cp: the 3 sp first, then a gold piece broken: 8 sp 5 cp change.
assert(JSON.stringify(payCoins(purse, 45, five)) === JSON.stringify({ "id-00001": { name: "GP", amount: 4 }, "id-00002": { name: "SP", amount: 8 }, "id-00003": { name: "CP", amount: 5 } }), `45 cp paid: ${JSON.stringify(payCoins(purse, 45, five))}`);
assert(payCoins(purse, 531, five) === null, "a purse too thin pays nothing");
assert(JSON.stringify(addCoins(purse, 125, five)) === JSON.stringify({ "id-00001": { name: "GP", amount: 6 }, "id-00002": { name: "SP", amount: 5 }, "id-00003": { name: "CP", amount: 5 } }), "a sale paid as gold, silver and copper");
// Platinum and coins the game does not know are left alone when smaller coins pay.
const rich = { a: { name: "pp", amount: 2 }, b: { name: "gp", amount: 3 }, c: { name: "Gems", amount: 4 } };
const paidRich = payCoins(rich, 250, five);
assert(paidRich.b.amount === 0 && !paidRich.a && !paidRich.c && Object.values(paidRich).some((row) => row.name === "SP" && row.amount === 5) && purseOf({ ...rich, ...paidRich }, five) === 2300 - 250, `platinum broken only when needed: ${JSON.stringify(paidRich)}`);
// Descending Darkness's crowns: no smaller coin, the change under a crown is the shop's.
const crowns = shopMoney(["GC"]);
assert(crowns.gold === "gc" && JSON.stringify(payCoins({ a: { name: "GC", amount: 3 } }, 200, crowns)) === JSON.stringify({ a: { name: "GC", amount: 1 } }), "crowns");
// Credits (Traveller, Apeira Astra).
const credits = shopMoney(["MCr", "Cr"]);
assert(shopPrice("Cr300", 0, credits) === 300 && JSON.stringify(payCoins({ a: { name: "Cr", amount: 1000 } }, 300, credits)) === JSON.stringify({ a: { name: "Cr", amount: 700 } }), "credits");
// No money a shop takes.
assert(shopMoney(["Supply"]) === null && shopMoney([]) === null && shopMoney(["Coin"]) === null, "Ironsworn, Fate and Forged keep no shop money");
console.log("ok shop arithmetic");

// --- At the table ---------------------------------------------------------------------------------------------
function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (data) => inbox.push(JSON.parse(data.toString())));
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
    const start = Date.now();
    const poll = setInterval(() => {
      if (inbox.some((m) => m.type === "ok")) {
        clearInterval(poll);
        resolve({ ws, inbox });
      } else if (Date.now() - start > 4000) {
        clearInterval(poll);
        reject(new Error("join timed out"));
      }
    }, 10);
  });
}
let req = 100;
// A request answered as an op: its result, or its error thrown.
async function ask(seat, body) {
  const id = ++req;
  seat.ws.send(JSON.stringify({ ...body, req: id }));
  const start = Date.now();
  while (Date.now() - start < 4000) {
    const found = seat.inbox.find((m) => m.type === "op-result" && m.req === id);
    if (found) {
      if (!found.ok) throw new Error(found.error);
      return found.result;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`no answer to ${JSON.stringify(body)}`);
}
async function refused(promise, pattern, label) {
  try {
    await promise;
  } catch (error) {
    assert(pattern.test(error.message), `${label}: ${error.message}`);
    return;
  }
  throw new Error(`${label}: not refused`);
}

const server = createTableServer({ ruleset: "D&D 5E" });
const sockets = [];
try {
  const info = await server.listen({ port: 0, password: "" });
  const agent = server.agent;
  const ctx = { table: () => server };
  const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
  const data = (record) => agent.records.get(record.id).data;
  const gear = (record) => Object.values(data(record).inventorylist ?? {});
  const coins = (record, name) => Object.values(data(record).coins ?? {}).find((coin) => coin.name === name)?.amount ?? 0;
  const lines = () => agent.chatLog(20).map((line) => line.text ?? "");

  const base = { ruleset: "dnd5e", level: 1, abilities: { strength: { score: 14 }, dexterity: { score: 12 }, constitution: { score: 12 } }, hp: { total: 10, wounds: 0 }, speed: "30 ft.", inventorylist: {} };
  const ryn = agent.records.create({ type: "character", name: "Ryn", owner: "Ann", visibility: "owner", data: { ...base, coins: { "id-00001": { name: "GP", amount: 20 }, "id-00002": { name: "SP", amount: 4 } } } }, agent.seat);
  const ox = agent.records.create({ type: "character", name: "Ox", owner: "Bob", visibility: "owner", data: { ...base, coins: { "id-00001": { name: "GP", amount: 1 } } } }, agent.seat);
  const sword = agent.records.create({ type: "item", name: "Longsword", data: { type: "Weapon", subtype: "Martial Melee Weapons", cost: "15 gp", damage: "1d8 Slashing", weight: 3 } }, agent.seat);
  const potion = agent.records.create({ type: "item", name: "Potion of Healing", data: { type: "Potion", cost: "50 gp", weight: 0.5, description: "<p>You regain 2d4 + 2 Hit Points.</p>" } }, agent.seat);
  const torch = agent.records.create({ type: "item", name: "Torch", data: { type: "Adventuring Gear", cost: "1 cp", weight: 1 } }, agent.seat);
  const ring = agent.records.create({ type: "item", name: "Ring of Protection", data: { type: "Ring", cost: "3,500 gp", isidentified: 0, nonid_name: "Plain silver ring" } }, agent.seat);

  // The GM's shop: 20% dearer, buys at 50%; a longsword (2 in stock), torches (no limit), a potion (1), a ring.
  const shop = await tool("kraken_shop", { action: "create", name: "Smithy", markup: 20, sellPercent: 50 });
  assert(shop.type === "shop" && shop.visibility === "gm" && shop.data.markup === 20, `the shop: ${JSON.stringify(shop)}`);
  await tool("kraken_shop", { action: "add", id: shop.id, item: sword.id, stock: 2 });
  await tool("kraken_shop", { action: "add", id: shop.id, item: torch.id });
  await tool("kraken_shop", { action: "add", id: shop.id, item: potion.id, stock: 1 });
  let view = await tool("kraken_shop", { action: "add", id: shop.id, item: ring.id, stock: 1 });
  const keyOf = (name) => view.items.find((item) => item.name === name)?.key;
  assert(view.items.length === 4 && view.items.find((item) => item.name === "Longsword").priceText === "18 gp" && view.items.find((item) => item.name === "Longsword").stock === 2 && view.items.find((item) => item.name === "Torch").stock === null, `the shop's prices: ${JSON.stringify(view.items)}`);
  // The torch's 1 cp at +20% rounds to 1 cp.
  assert(view.items.find((item) => item.name === "Torch").priceText === "1 cp", "a copper's worth");

  // Players at the table.
  const ann = await connect(info.port, { name: "Ann", password: "" });
  const bob = await connect(info.port, { name: "Bob", password: "" });
  sockets.push(ann.ws, bob.ws);
  // Not shared yet: Ann cannot see it, so cannot buy from it.
  await refused(ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Longsword"), character: ryn.id }), /No shop/, "a shop not shared");
  // Shared with Ann only.
  await tool("kraken_record_update", { id: shop.id, visibility: ["Ann"] });
  await refused(ask(bob, { type: "shop", action: "open", id: shop.id }), /No shop/, "a shop shared with another player");
  // Ann opens it: the prices in gold, her purse.
  const opened = await ask(ann, { type: "shop", action: "open", id: shop.id, character: ryn.id });
  assert(opened.purseText === "20 gp 4 sp" && opened.items.some((item) => item.name === "Plain silver ring") && !opened.items.some((item) => item.name === "Ring of Protection"), `Ann's view: ${JSON.stringify(opened)}`);
  // A player buys only for their own character, and only buys (the GM stocks the shop).
  await refused(ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Longsword"), character: ox.id }), /No such character|not your character/, "another's character");
  await refused(ask(ann, { type: "shop", action: "add", id: shop.id, item: sword.id }), /GM's/, "a player stocking the shop");
  await refused(ask(ann, { type: "shop", action: "sell", id: shop.id, character: ryn.id, key: "id-00001" }), /GM's/, "a player selling");

  // Ann buys a longsword for Ryn: 18 gp from 20 gp 4 sp.
  const bought = await ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Longsword"), character: ryn.id, count: 1 });
  assert(bought.paidText === "18 gp" && coins(ryn, "GP") === 2 && coins(ryn, "SP") === 4, `Ryn's purse after the sword: ${JSON.stringify(data(ryn).coins)}`);
  assert(gear(ryn).some((item) => item.name === "Longsword" && item.cost === "15 gp" && item.damage === "1d8 Slashing" && !("stock" in item)), `the sword in Ryn's gear: ${JSON.stringify(gear(ryn))}`);
  assert(agent.records.get(shop.id).data.itemlist[keyOf("Longsword")].stock === 1, "one sword left");
  assert(lines().some((line) => line === "[SHOP] Ryn buys Longsword at Smithy for 18 gp."), `the chat line: ${lines().join(" | ")}`);
  // Too dear: the potion is 60 gp.
  await refused(ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Potion of Healing"), character: ryn.id }), /Ryn has 2 gp 4 sp; Potion of Healing cost 60 gp/, "too little coin");
  assert(coins(ryn, "GP") === 2 && !gear(ryn).some((item) => item.name === "Potion of Healing") && agent.records.get(shop.id).data.itemlist[keyOf("Potion of Healing")].stock === 1, "nothing taken on a refusal");
  // Three torches: 3 cp, a silver broken: 7 cp back.
  await ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Torch"), character: ryn.id, count: 3 });
  assert(coins(ryn, "SP") === 3 && coins(ryn, "CP") === 7 && gear(ryn).find((item) => item.name === "Torch")?.count === 3, `torches: ${JSON.stringify(data(ryn).coins)} ${JSON.stringify(gear(ryn))}`);
  // A count is a whole number from 1 (no refund for -5).
  await ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Torch"), character: ryn.id, count: -5 });
  assert(coins(ryn, "CP") === 6, "a negative count buys one");
  // The last sword: the GM buys it for Ryn (tool); then the shelf is empty.
  agent.records.update(ryn.id, { data: { coins: { "id-00001": { amount: 40 } } } }, agent.seat);
  await tool("kraken_shop", { action: "buy", id: shop.id, key: keyOf("Longsword"), character: ryn.id });
  await refused(ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Longsword"), character: ryn.id }), /no Longsword left/, "an empty shelf");
  // The GM's pause holds a player's purchase.
  agent.setOptions?.({ paused: true });
  if (agent.options().paused) {
    await refused(ask(ann, { type: "shop", action: "buy", id: shop.id, key: keyOf("Torch"), character: ryn.id }), /paused/, "a paused game");
    agent.setOptions({ paused: false });
  }

  // The GM sells one of Ryn's longswords back at 50% of 15 gp: 7 gp 5 sp, into the shop's stock again.
  const swordKey = Object.entries(data(ryn).inventorylist).find(([, item]) => item.name === "Longsword")[0];
  const swordsBefore = Object.values(data(ryn).inventorylist).filter((item) => item.name === "Longsword").reduce((sum, item) => sum + (item.count ?? 1), 0);
  const gpBefore = coins(ryn, "GP");
  const spBefore = coins(ryn, "SP");
  const sold = await tool("kraken_shop", { action: "sell", id: shop.id, character: ryn.id, key: swordKey, count: 1 });
  assert(sold.paidText === "7 gp 5 sp" && coins(ryn, "GP") === gpBefore + 7 && coins(ryn, "SP") === spBefore + 5, `the sale: ${JSON.stringify(sold)} ${JSON.stringify(data(ryn).coins)}`);
  const swordsAfter = Object.values(data(ryn).inventorylist).filter((item) => item.name === "Longsword").reduce((sum, item) => sum + (item.count ?? 1), 0);
  assert(swordsAfter === swordsBefore - 1, `one sword out of the gear: ${swordsBefore} -> ${swordsAfter}`);
  assert(agent.records.get(shop.id).data.itemlist[keyOf("Longsword")].stock === 1 && lines().some((line) => /^\[SHOP\] Ryn sells Longsword to Smithy for 7 gp 5 sp \(50%\)\.$/.test(line)), "back on the shelf, said in chat");
  // Something the shop did not have comes onto its list.
  const torchKey = Object.entries(data(ryn).inventorylist).find(([, item]) => item.name === "Torch")[0];
  await tool("kraken_shop", { action: "remove", id: shop.id, key: keyOf("Torch") });
  view = await tool("kraken_shop", { action: "sell", id: shop.id, character: ryn.id, key: torchKey, count: 2 });
  assert(view.items.find((item) => item.name === "Torch")?.stock === 2, `torches onto the shop's list: ${JSON.stringify(view.items)}`);
  // The GM's own price and an unlimited stock.
  view = await tool("kraken_shop", { action: "item", id: shop.id, key: keyOf("Potion of Healing"), cost: "40 gp", stock: null });
  assert(view.items.find((item) => item.name === "Potion of Healing").priceText === "48 gp" && view.items.find((item) => item.name === "Potion of Healing").stock === null, `the GM's price: ${JSON.stringify(view.items)}`);
  view = await tool("kraken_shop", { action: "set", id: shop.id, markup: 0, name: "Smithy and Sundries" });
  assert(view.name === "Smithy and Sundries" && view.items.find((item) => item.name === "Potion of Healing").priceText === "40 gp", "markup back to 0");
  // The unidentified ring never reaches Ann's screen by its real name (the shop's records as she was sent them).
  assert(!JSON.stringify(ann.inbox).includes("Ring of Protection") && JSON.stringify(ann.inbox).includes("Plain silver ring"), "an unidentified item in a shared shop stays unidentified");
  console.log("SHOP_OK");
} finally {
  for (const ws of sockets) ws.close();
  await server.close?.();
}
process.exit(0);
