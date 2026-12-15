// Bookkeeping (electron/bookkeeping.cjs, shared/bookkeeping): the GM's ask, "an automatic tracker
// for potions and arrows and bullets etc too. rations consumed during rests ... with a DM option to
// disable ... Same goes for bag space and encumbrance". Each part is played through the tools the
// way the sheet's buttons and the tracker do it, with its switch on and then off:
//   ammunition (a longbow's arrows from the SRD kit's "Arrows (20)", refused when out, the low
//   warning, half picked up after the fight; C&C's own counting tallied), consumables (a potion
//   drunk heals, dragged onto another heals them), rations and water (eaten as days end on the
//   calendar and on a long rest, never twice; 5E Exhaustion for a day without water), light (a
//   torch from the pack, a lantern's oil, a player with none refused), the load (5E capacity and
//   the variant, the effect on the token, a bag of holding's weightless contents, Basic Fantasy's
//   movement and Cairn's full inventory switched off), packs unpacked, rests (5E short with Hit
//   Point Dice, long, the party's with the calendar, refused in a fight; Cairn's own), the Cards
//   window's long rest, and the pause holding a player's bookkeeping.
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";
import * as bk from "../shared/bookkeeping/bookkeeping.mjs";
import { rulesetFor } from "../shared/rulesets/registry.mjs";
import { derive as derive5e } from "../shared/dnd5e/rules.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

let passed = 0;
function assert(condition, message) {
  if (!condition) throw new Error(message);
  passed += 1;
}
const scene = { id: "camp", name: "Camp", width: 1000, height: 600, padding: 0, backgroundColor: "#000", darkness: 1, grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" }, lights: [], tokens: [], walls: [] };
function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (data) => inbox.push(JSON.parse(data.toString())));
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
    const start = Date.now();
    const poll = setInterval(() => {
      const ok = inbox.find((m) => m.type === "ok");
      if (ok || Date.now() - start > 4000) {
        clearInterval(poll);
        if (ok) resolve({ ws, inbox, ok });
        else reject(new Error("join timed out"));
      }
    }, 10);
  });
}
async function latest(seat, type, test = () => true, label = type) {
  const start = Date.now();
  while (Date.now() - start < 3000) {
    const found = [...seat.inbox].reverse().find((m) => m.type === type && test(m));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`waiting for ${label}`);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

// --- The core alone: 3.5E's loads, 2E's steps, a Traveller magazine, a pack's contents --------------
{
  const d35 = rulesetFor("D&D 3.5E").bookkeeping;
  const medium = bk.encumbranceOf(d35, { abilities: { strength: { score: 14 } }, speed: 30, inventorylist: { a: { name: "Chainmail", type: "Armor", weight: 40, carried: 2 }, b: { name: "Longsword", weight: 4 }, c: { name: "Rope", weight: 15 } } });
  assert(medium.level.id === "medium" && medium.level.speed === 20 && medium.level.effect === "SKILL: -3", `3.5E Str 14 with 59 lb.: a medium load, speed 20, -3: ${JSON.stringify(medium.level)}`);
  assert(bk.encumbranceOf(d35, { abilities: { strength: { score: 25 } }, inventorylist: {} }).max === 800, "3.5E Str 25: a heavy load of 800 lb. (x4 for each 10 above 20)");
  assert(bk.encumbranceOf(d35, { abilities: { strength: { score: 10 } }, size: "Small", inventorylist: {} }).max === 75, "3.5E Small: three quarters");
  const d2e = rulesetFor("AD&D 2E").bookkeeping;
  // The PHB's Table 47, Strength 12: unencumbered to 45, light 69, moderate 93, heavy 117, severe 140 (rules.mjs).
  const str12 = { score: 12, weightallow: 45, encumbrance: { unencumbered: 45, light: 69, moderate: 93, heavy: 117, severe: 140 } };
  const two = bk.encumbranceOf(d2e, { abilities: { strength: str12 }, movement: 12, inventorylist: { a: { name: "Plate", weight: 50, carried: 2, type: "Armor" }, b: { name: "Sack of loot", weight: 40 } } });
  assert(two.level.id === "moderate" && two.level.speed === 6 && two.level.effect === "ATK: -1", `2E 90 lb. with Strength 12: moderate, movement 6, -1 to hit: ${JSON.stringify(two.level)}`);
  const heavy2e = bk.encumbranceOf(d2e, { abilities: { strength: str12 }, movement: 12, inventorylist: { a: { name: "Plate", weight: 50, carried: 2, type: "Armor" }, b: { name: "Sack of loot", weight: 60 } } });
  assert(heavy2e.level.id === "heavy" && heavy2e.level.speed === 4 && heavy2e.level.effect === "ATK: -2; AC: -1", `2E 110 lb.: heavy, movement 4, -2 to hit, AC 1 worse: ${JSON.stringify(heavy2e.level)}`);
  const { strengthOf: str2e } = await import("../shared/adnd2e/rules.mjs");
  assert(JSON.stringify(str2e(12).encumbrance) === JSON.stringify(str12.encumbrance) && str2e(18, 100).encumbrance.severe === 480, "2E's Table 47 by Strength (12; 18/00)");
  const mg = rulesetFor("Traveller").bookkeeping;
  let t = { inventorylist: { g: { name: "Autopistol", type: "Weapon", damage: "3D-3", magazine: 2, subtype: "Ranged" }, m: { name: "Autopistol Magazine", count: 1 } } };
  const shots = [];
  for (let i = 0; i < 5; i += 1) {
    const s = bk.spendAmmo(mg, t, "g");
    shots.push(s.ok ? `${s.left}${s.reloaded ? "r" : ""}` : "x");
    if (s.ok) t = s.data;
  }
  assert(shots.join(",") === "1,0,1r,0,x", `a magazine of 2 and one spare: ${shots.join(",")}`);
  // A full attack's shots come from one stack, then the next: 3 from stacks of 1 and 20 spend 3.
  {
    const d5 = rulesetFor("D&D 5E").bookkeeping;
    const bow = { inventorylist: { b: { name: "Longbow", type: "Weapon", subtype: "Martial Ranged Weapons", properties: "Ammunition (Range 150/600; Arrow)", carried: 2 }, a: { name: "Arrows", subtype: "Ammunition", count: 1, carried: 1 }, c: { name: "Arrows", subtype: "Ammunition", count: 20, carried: 1 } } };
    const volley = bk.spendAmmo(d5, bow, "b", "Longbow", 3);
    const left = volley.ok ? bk.quantity(volley.data.inventorylist.a) + bk.quantity(volley.data.inventorylist.c) : -1;
    assert(volley.ok && volley.fired === 3 && left === 18, `three arrows from two stacks: ${JSON.stringify({ fired: volley.fired, left })}`);
    // Short of arrows (1 left for a volley of 3): what was fired, and the shortfall said.
    const last = { inventorylist: { b: bow.inventorylist.b, a: { name: "Arrows", subtype: "Ammunition", count: 1, carried: 1 } } };
    const short = bk.spendAmmo(d5, last, "b", "Longbow", 3);
    assert(short.ok && short.fired === 1 && short.short === 2, `one arrow for a volley of three: ${JSON.stringify({ fired: short.fired, short: short.short })}`);
  }
  // C&C's units: a quiver of 20 as one row; three fired across a unit's end come back as whole units.
  const cnc = rulesetFor("Castles & Crusades").bookkeeping;
  let quiver = { inventorylist: { q: { name: "Arrows", count: 2, ammoperunit: 20, ammoused: 18 } }, bookkeeping: { spent: { q: { name: "Arrows", n: 4 } } } };
  quiver = bk.recoverAmmo(cnc, quiver).data;
  assert(bk.quantity(quiver.inventorylist.q) === 24 && quiver.inventorylist.q.count === 2 && quiver.inventorylist.q.ammoused === 16, `C&C's quiver gets 2 back across units: ${JSON.stringify(quiver.inventorylist.q)}`);
  // FG 2E's bundles by their words: a pouch of 10 sling stones is 10 shots (it was 1: a thief's sling ran dry at once).
  assert(bk.quantity({ name: "Sling stones, pouch of 10 (Poor)", type: "Weapon", count: 1 }) === 10 && bk.quantity({ name: "Arrows, bundle of 10 (Poor)", count: 2 }) === 20, "a pouch of 10 and two bundles of 10");
  // A Traveller medikit is a tool, not used up; a 5E healer's kit's ten uses are.
  assert(bk.consumableOf(mg, { name: "Medikit", description: "Medical supplies: DM+2 to Medic checks." }) === null, "a medikit is not used up");
  assert(bk.consumableOf(rulesetFor("D&D 5E").bookkeeping, { name: "Healer's Kit", description: "This kit has 10 uses." })?.left === 10, "a healer's kit has ten uses");
  const pack = bk.packContents({ name: "Explorer's Pack", description: "Includes a Backpack, a Bedroll, 2 Flasks of Oil, 10 days of Rations, a Rope, a Tinderbox, 10 Torches, and a Waterskin." });
  assert(pack.length === 8 && pack.some((item) => item.name === "Rations" && item.count === 10) && pack.some((item) => item.name === "Torch" && item.count === 10) && pack.some((item) => item.name === "Oil" && item.count === 2), `the pack's contents: ${JSON.stringify(pack)}`);

  // Containers in containers: a sack (1) with rope (10) in a backpack (5) with a pouch (1) holding gems (2) in the sack;
  // the backpack holds 1 + 10 + 1 + 2 = 14, the sack 13, the load counts each row once (19 with the boots).
  const d5 = rulesetFor("D&D 5E").bookkeeping;
  const nest = { inventorylist: {
    a: { name: "Backpack", weight: 5 }, b: { name: "Sack", weight: 1, location: "Backpack" }, c: { name: "Rope", weight: 10, location: "Sack" },
    d: { name: "Belt Pouch", weight: 1, location: "Sack" }, e: { name: "Gems", weight: 2, location: "Belt Pouch" }, f: { name: "Boots", weight: 0 } } };
  const boxes = Object.fromEntries(bk.containersOf(d5, nest).map((box) => [box.name, box]));
  assert(boxes.Backpack.used === 14 && boxes.Sack.used === 13 && boxes["Belt Pouch"].used === 2 && boxes["Belt Pouch"].depth === 2 && boxes.Sack.in === "a", `three deep, the weight rolls up: ${JSON.stringify(boxes)}`);
  assert(bk.carriedWeight(d5, nest).items === 19, `each row counted once: ${bk.carriedWeight(d5, nest).items}`);
  assert(bk.packedOrder(d5, nest).map(([key, , depth]) => `${key}${depth}`).join(",") === "a0,b1,c2,d2,e3,f0", `the inventory's tree: ${JSON.stringify(bk.packedOrder(d5, nest).map(([key, , depth]) => [key, depth]))}`);
  // A bag of holding (15) in the backpack: its own weight counts, its contents (the sack and all in it) never.
  const holding = structuredClone(nest);
  holding.inventorylist.g = { name: "Bag of Holding", weight: 15, location: "Backpack" };
  holding.inventorylist.b.location = "Bag of Holding";
  const held = Object.fromEntries(bk.containersOf(d5, holding).map((box) => [box.name, box]));
  assert(held.Backpack.used === 15 && held["Bag of Holding"].used === 14 && bk.carriedWeight(d5, holding).items === 20, `a bag of holding in a backpack: ${held.Backpack.used} ${held["Bag of Holding"].used} ${bk.carriedWeight(d5, holding).items}`);
  // The backpack left behind: everything in it, however deep, is left with it.
  const dropped = structuredClone(nest);
  dropped.inventorylist.a.carried = 0;
  assert(bk.carriedWeight(d5, dropped).items === 0, `the pack dropped, its contents' contents too: ${bk.carriedWeight(d5, dropped).items}`);
  dropped.inventorylist.a.carried = 1;
  assert(bk.carriedWeight(d5, dropped).items === 19, "picked up again: all of it back");
  // Loops: the backpack into the pouch it holds is refused; a loop already stored (an old campaign) ends.
  assert(bk.packingLoop(nest, [{ path: "inventorylist.a.location", value: "Belt Pouch" }]) === "Backpack", "the backpack cannot go inside its own pouch");
  assert(bk.packingLoop(nest, [{ path: "inventorylist.d.location", value: "Backpack" }]) === "", "the pouch may move up to the backpack");
  const looped = structuredClone(nest);
  looped.inventorylist.a.location = "Belt Pouch";
  assert(bk.containersOf(d5, looped).length === 3 && bk.packedOrder(d5, looped).length === 6 && bk.carriedWeight(d5, looped).items === 19, "a stored loop is counted and listed without hanging");
}

// --- D&D 5E at the table ------------------------------------------------------------------------
const server = createTableServer({ ruleset: "D&D 5E" });
const sockets = [];
try {
  const info = await server.listen({ port: 0, password: "" });
  const agent = server.agent;
  const ctx = { table: () => server };
  const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
  const books = (id, action, rest = {}) => tool("kraken_bookkeeping", { id, action, ...rest });
  const dm = await connect(info.port, { name: "DM", password: "", hostToken: info.hostToken });
  sockets.push(dm.ws);
  dm.ws.send(JSON.stringify({ type: "scene", scene }));
  await latest(dm, "map", (m) => m.sceneId === "camp", "the map");
  await agent.map.ready;
  await agent.bookkeeping.ready;
  const lines = (count = 12) => agent.chatLog(count).map((line) => line.text ?? line.roll?.label ?? "");

  const kit = {
    "id-00001": { name: "Longbow", type: "Weapon", subtype: "Martial Ranged Weapons", damage: "1d8 piercing", properties: "Ammunition (Range 150/600; Arrow), Heavy, Two-Handed", weight: 2, carried: 2 },
    "id-00002": { name: "Arrows (20)", type: "Adventuring Gear", subtype: "Ammunition", count: 1, weight: 1, carried: 1 },
    "id-00003": { name: "Potion of Healing", type: "Potion", count: 2, weight: 0.5, description: "You regain 2d4 + 2 Hit Points when you drink this potion." },
    "id-00004": { name: "Explorer's Pack", type: "Adventuring Gear", subtype: "Equipment Pack", weight: 55, carried: 1, description: "Includes a Backpack, a Bedroll, 2 Flasks of Oil, 10 days of Rations, a Rope, a Tinderbox, 10 Torches, and a Waterskin." },
    "id-00005": { name: "Bag of Holding", type: "Wondrous Item", weight: 5, carried: 1 },
    "id-00006": { name: "Lantern, Hooded", type: "Adventuring Gear", weight: 2, carried: 1 },
  };
  const base = { ruleset: "dnd5e", level: 3, packages: { "id-00001": { packagetype: "class", name: "Wizard" } }, abilities: { strength: { score: 10 }, dexterity: { score: 16 }, constitution: { score: 14 } }, hp: { total: 28, wounds: 0 }, hitdice: { die: 10, total: 3, used: 0 }, slots: { l1: { max: 3, used: 2 } }, deathsaves: { success: 1, failure: 2 }, speed: "30 ft.", coins: { "id-00001": { name: "GP", amount: 50 } } };
  const ryn = agent.records.create({ type: "character", name: "Ryn", owner: "a test player", visibility: "owner", data: { ...base, inventorylist: structuredClone(kit) } }, agent.seat);
  const ox = agent.records.create({ type: "character", name: "Ox", owner: "another player", visibility: "owner", data: { ...base, hp: { total: 30, wounds: 12 }, inventorylist: {} } }, agent.seat);
  const goblin = agent.records.create({ type: "npc", name: "Goblin", data: { hp: 7, ac: 13 } }, agent.seat);
  const party = agent.records.get("party") ?? agent.records.create({ id: "party", type: "party", name: "Party", visibility: "all", data: { members: [] } }, agent.seat);
  agent.records.update(party.id, { data: { members: [ryn.id, ox.id] } }, agent.seat);
  const data = (record) => agent.records.get(record.id).data;
  const row = (record, key) => data(record).inventorylist?.[key];
  const find = (record, name) => Object.entries(data(record).inventorylist ?? {}).find(([, item]) => item.name === name);

  // Unpack the Explorer's Pack: its contents become rows; a backpack among them is a container.
  let out = await books(ryn.id, "unpack", { item: "id-00004" });
  assert(out.contents.length === 8 && !row(ryn, "id-00004") && find(ryn, "Rations")?.[1].count === 10 && find(ryn, "Torch")?.[1].count === 10, `the pack is opened: ${JSON.stringify(out.contents)}`);
  assert(out.now.load.containers.some((box) => box.name === "Backpack" && box.capacity === 30), "the backpack holds 30 lb.");

  // --- Ammunition ---
  await tool("kraken_token_place", { recordId: ryn.id, col: 2, row: 5 });
  await tool("kraken_token_place", { recordId: goblin.id, col: 14, row: 5 });
  const tokenOf = (record) => agent.map.tokens().find((token) => token.recordId === record.id);
  await tool("kraken_combat", { action: "add", entry: { recordId: ryn.id, tokenId: tokenOf(ryn).id, name: "Ryn", faction: "friend" } });
  await tool("kraken_combat", { action: "add", entry: { recordId: goblin.id, tokenId: tokenOf(goblin).id, name: "Goblin", faction: "foe", hp: 7, ac: 13 } });
  let view = await tool("kraken_combat", { action: "view" });
  const rynEntry = view.entries.find((entry) => entry.name === "Ryn");
  const gobEntry = view.entries.find((entry) => entry.name === "Goblin");
  await tool("kraken_combat", { action: "init", which: "all" });
  await tool("kraken_combat", { action: "target", id: rynEntry.id, targetId: gobEntry.id, on: true });
  await tool("kraken_combat", { action: "attack", recordId: ryn.id, weapon: "id-00001" });
  assert(row(ryn, "id-00002").name === "Arrows" && row(ryn, "id-00002").count === 19, `a shot from the bundle: ${JSON.stringify(row(ryn, "id-00002"))}`);
  // Down to 5: the low warning; then none left: refused.
  agent.records.update(ryn.id, { data: { inventorylist: { "id-00002": { count: 6 } } } }, agent.seat);
  await tool("kraken_combat", { action: "attack", recordId: ryn.id, weapon: "id-00001" });
  assert(lines().some((line) => /Ryn is low on arrows: 5 left/.test(line)), `the low warning: ${lines().join(" | ")}`);
  agent.records.update(ryn.id, { data: { inventorylist: { "id-00002": { count: 0 } } } }, agent.seat);
  out = await tool("kraken_combat", { action: "attack", recordId: ryn.id, weapon: "id-00001" });
  assert(JSON.stringify(out).includes("no arrows left") && lines().some((line) => /Longbow: no arrows left to fire/.test(line)), `refused with none left: ${JSON.stringify(out)}`);
  // Two shots fired in this fight: End tells Ryn one can be picked up (half, rounded down).
  agent.records.update(ryn.id, { data: { inventorylist: { "id-00002": { count: 10 } } } }, agent.seat);
  await tool("kraken_combat", { action: "attack", recordId: ryn.id, weapon: "id-00001" });
  await tool("kraken_combat", { action: "attack", recordId: ryn.id, weapon: "id-00001" });
  assert(data(ryn).bookkeeping.spent["id-00002"].n === 4, `four shots in the tally: ${JSON.stringify(data(ryn).bookkeeping)}`);
  await tool("kraken_combat", { action: "end" });
  assert(lines().some((line) => /Ryn can pick up 2 arrows after the fight/.test(line)), `End offers the recovery: ${lines().join(" | ")}`);
  // The shots' own word, never the pack's: FG 2E's bundles and pouches, a quiver, one shot.
  for (const [name, n, want] of [["Arrows, bundle of 10", 1, "arrow"], ["Sling stones, pouch of 10", 3, "sling stones"], ["Quiver with 20 Arrows", 2, "arrows"], ["Arrows (20)", 2, "arrows"], ["Bolts", 1, "bolt"]]) {
    assert(bk.shotWord(name, n) === want, `the shots' word for ${name} x${n}: ${bk.shotWord(name, n)}`);
  }
  out = await books(ryn.id, "recover");
  assert(row(ryn, "id-00002").count === 10 && !data(ryn).bookkeeping.spent, `two picked up (8 + 2): ${JSON.stringify(row(ryn, "id-00002"))}`);
  // The GM's switch off: no arrows, the bow fires anyway and counts nothing.
  await tool("kraken_table_options", { bookkeeping: { ammo: false } });
  agent.records.update(ryn.id, { data: { inventorylist: { "id-00002": { count: 0 } } } }, agent.seat);
  out = await tool("kraken_combat", { action: "attack", recordId: ryn.id, weapon: "id-00001" });
  assert(!JSON.stringify(out).includes("refused") && row(ryn, "id-00002").count === 0 && !data(ryn).bookkeeping?.spent, `ammo off: fired, nothing counted: ${JSON.stringify(out)}`);
  await tool("kraken_table_options", { bookkeeping: { ammo: true } });
  assert((await tool("kraken_table_options", {})).bookkeeping.consumables === true, "a partial bookkeeping change keeps the rest");

  // --- Consumables ---
  agent.records.update(ryn.id, { data: { hp: { wounds: 10 } } }, agent.seat);
  out = await books(ryn.id, "use", { item: "id-00003" });
  assert(out.healed >= 4 && out.healed <= 10 && row(ryn, "id-00003").count === 1, `a potion drunk on the tracker heals 2d4+2: ${JSON.stringify(out)}`);
  // Dragged onto Ox (not in the fight): the healing lands on Ox, the last one gone from the list.
  out = await books(ryn.id, "use", { item: "id-00003", to: { recordId: ox.id } });
  assert(out.to === "Ox" && data(ox).hp.wounds === 12 - out.healed && !row(ryn, "id-00003"), `onto Ox: ${JSON.stringify(out)} wounds ${data(ox).hp.wounds}`);
  await tool("kraken_table_options", { bookkeeping: { consumables: false } });
  agent.records.update(ryn.id, { data: { inventorylist: { "id-00003": { name: "Potion of Healing", count: 1, description: "You regain 2d4 + 2 Hit Points." } } } }, agent.seat);
  let refused = await books(ryn.id, "use", { item: "id-00003" }).catch((error) => error.message);
  assert(/not counting consumables/.test(String(refused)), `consumables off: ${refused}`);
  await tool("kraken_table_options", { bookkeeping: { consumables: true } });

  // --- Light ---
  const torches = () => find(ryn, "Torch")[1].count;
  out = await tool("kraken_effects", { action: "apply", to: { tokenId: tokenOf(ryn).id }, preset: "torch" });
  assert(torches() === 9 && out.spent === "Torch", `a torch from the pack: ${torches()} ${JSON.stringify(out.spent)}`);
  const oil = () => find(ryn, "Oil")[1].count;
  await tool("kraken_effects", { action: "apply", to: { tokenId: tokenOf(ryn).id }, preset: "lantern" });
  assert(oil() === 1, `the lantern burns a flask of oil: ${oil()}`);
  // A player lights a candle with none: refused. (The player's seat, through the table's message.)
  const player = await connect(info.port, { name: "a test player", password: "" });
  sockets.push(player.ws);
  player.ws.send(JSON.stringify({ type: "effects", action: "apply", to: { tokenId: tokenOf(ryn).id }, preset: "candle" }));
  const error = await latest(player, "error", (m) => /candle/.test(m.reason ?? ""), "the candle refused");
  assert(/Ryn has no candle to light/.test(error.reason), `a player with no candle is refused: ${error.reason}`);
  // The GM lights one anyway, said so.
  await tool("kraken_effects", { action: "apply", to: { tokenId: tokenOf(ryn).id }, preset: "candle" });
  assert(lines().some((line) => /Ryn carries no candle: lit by the GM anyway/.test(line)), "the GM's candle goes on anyway");
  await tool("kraken_table_options", { bookkeeping: { light: false } });
  await tool("kraken_effects", { action: "apply", to: { tokenId: tokenOf(ryn).id }, preset: "torch" });
  assert(torches() === 9, "light off: no torch taken");
  await tool("kraken_table_options", { bookkeeping: { light: true } });

  // --- A lantern that burns out is lit again from the bearer's oil ---
  {
    const lit = (name, oil) => agent.records.create({ type: "character", name, owner: "a test player", visibility: "owner", data: { ...base, inventorylist: { "id-00001": { name: "Lantern, Hooded", weight: 2, carried: 1 }, ...(oil ? { "id-00002": { name: "Oil", count: oil, weight: 1, carried: 1 } } : {}) } } }, agent.seat);
    const lia = lit("Lia", 2); // on the map, out of the fight
    const bo = lit("Bo", 2); // on the tracker
    const cy = lit("Cy", 0); // no oil
    const di = lit("Di", 2); // the light switch off
    for (const [record, col] of [[lia, 3], [bo, 4], [cy, 5], [di, 6]]) await tool("kraken_token_place", { recordId: record.id, col, row: 8 });
    await tool("kraken_combat", { action: "add", entry: { recordId: bo.id, tokenId: tokenOf(bo).id, name: "Bo", faction: "friend" } });
    const boEntry = (await tool("kraken_combat", { action: "view" })).entries.find((entry) => entry.name === "Bo");
    const where = (record) => (record === bo ? { entryId: boEntry.id } : { tokenId: tokenOf(record).id });
    const lantern = async (record) => (await tool("kraken_effects", { action: "on", to: where(record) })).effects.find((effect) => /^Lantern/.test(effect.label));
    const oilOf = (record) => row(record, "id-00002")?.count ?? 0;
    // Each lights its lantern (Cy by the GM, with no oil), then each has 5 rounds left; a minute passes.
    const nearlyOut = async (record) => {
      if (!(await lantern(record))) await tool("kraken_effects", { action: "apply", to: where(record), preset: "lantern" });
      await tool("kraken_effects", { action: "update", to: where(record), effectId: (await lantern(record)).id, patch: { duration: 5 } });
    };
    for (const record of [lia, bo, cy]) await nearlyOut(record);
    assert(oilOf(lia) === 1 && oilOf(bo) === 1, `each lantern lit takes a flask: ${oilOf(lia)} ${oilOf(bo)}`);
    await tool("kraken_calendar", { action: "set", hour: 12, minute: 0 });
    await tool("kraken_calendar", { action: "advance", minutes: 1 });
    await settle();
    await settle();
    const liaLight = await lantern(lia);
    const boLight = await lantern(bo);
    assert(liaLight && liaLight.duration > 100 && oilOf(lia) === 0, `Lia's lantern burns out and is filled and lit again (a token out of the fight): ${JSON.stringify(liaLight)} oil ${oilOf(lia)}`);
    assert(boLight && boLight.duration > 100 && oilOf(bo) === 0, `Bo's lantern too (a tracker entry): ${JSON.stringify(boLight)} oil ${oilOf(bo)}`);
    assert(lines(30).some((line) => /Lia's lantern burns out: filled from the pack \(Oil, 0 left\) and lit again/.test(line)), `said in chat: ${lines(30).join(" | ")}`);
    assert(!(await lantern(cy)) && !lines(30).some((line) => /Cy's lantern burns out: filled/.test(line)), "Cy has no oil: the lantern stays dark");
    // Lia's oil is gone: the next time it burns out, it stays dark.
    await nearlyOut(lia);
    await tool("kraken_calendar", { action: "advance", minutes: 1 });
    await settle();
    await settle();
    assert(!(await lantern(lia)), "no oil left: Lia's lantern stays dark");
    // The light switch off: nothing counted, nothing relit.
    await nearlyOut(di);
    assert(oilOf(di) === 1, `Di's lantern takes a flask: ${oilOf(di)}`);
    await tool("kraken_table_options", { bookkeeping: { light: false } });
    await tool("kraken_calendar", { action: "advance", minutes: 1 });
    await settle();
    await settle();
    assert(!(await lantern(di)) && oilOf(di) === 1, `light off: Di's lantern goes dark, her oil untouched: ${oilOf(di)}`);
    await tool("kraken_table_options", { bookkeeping: { light: true } });
    await tool("kraken_combat", { action: "remove", id: boEntry.id });
    for (const record of [lia, bo, cy, di]) await tool("kraken_token_remove", { id: tokenOf(record).id });
  }

  // --- Stateful light toggle, quick-extinguish oil refund, pause/relight without double-spend, & ruleset burnMinutesFor ---
  {
    const { burnMinutesFor } = await import("../shared/actions/effects.mjs");
    assert(burnMinutesFor({ lights: ["lantern", "torch"], burn: { lantern: 240, torch: 60 } }, "lantern") === 240, "burnMinutesFor reads ruleset actions.burn (C&C 240m)");
    assert(burnMinutesFor({ lights: ["lantern"], burn: { lantern: 360 } }, "Lantern; LIGHT: 30/60") === 360, "burnMinutesFor reads 5E 360m lantern");
    assert(burnMinutesFor({ extra: [{ id: "aether", kind: "light", label: "Aether Orb; LIGHT: 20/40", burn: 90 }] }, "aether") === 90, "burnMinutesFor reads custom packgame actions.extra light");
    assert(burnMinutesFor({}, "lantern", { lantern: { item: "lantern", fuel: "oil", burn: 180 } }) === 180, "burnMinutesFor reads custom packgame bookkeeping.light.<id>.burn");

    const nim = agent.records.create({
      type: "character",
      name: "Nim",
      owner: "a test player",
      visibility: "owner",
      data: {
        ...base,
        inventorylist: {
          "id-00001": { name: "Lantern, Hooded", count: 1, carried: 2 },
          "id-00002": { name: "Oil, Flask", count: 1, carried: 1 },
        },
      },
    }, agent.seat);
    await tool("kraken_token_place", { recordId: nim.id, x: 400, y: 200 });
    const oilOf = () => row(nim, "id-00002")?.count;
    const nimEffects = async () => {
      const res = await tool("kraken_effects", { action: "on", to: { tokenId: tokenOf(nim).id } });
      return Array.isArray(res) ? res : (res?.effects ?? []);
    };

    // 1st click: lights the lantern, spends 1 flask (1 -> 0).
    await books(nim.id, "light", { preset: "lantern" });
    assert(oilOf() === 0, `lighting lantern spends 1 flask (1 -> 0), got ${oilOf()}`);
    assert((await nimEffects()).filter((e) => /Lantern/i.test(e.label)).length === 1, "exactly one lantern effect placed");

    // 2nd click right away (within 60s grace window, 0 rounds elapsed): extinguishes AND refunds the flask (0 -> 1)!
    const quickOut = await books(nim.id, "light", { preset: "lantern" });
    assert(quickOut.extinguished && quickOut.refunded, `quick extinguish should refund fuel: ${JSON.stringify(quickOut)}`);
    assert(oilOf() === 1, `quick extinguish refunded oil back to 1, got ${oilOf()}`);
    assert((await nimEffects()).filter((e) => /Lantern/i.test(e.label)).length === 0, "quick extinguish removed the light effect");

    // Light again, burn 1 round (past grace), extinguish -> pauses & keeps remaining fuel (0 extra oil spent).
    await books(nim.id, "light", { preset: "lantern" });
    assert(oilOf() === 0, "re-lighting from unlit spends 1 flask (1 -> 0)");
    const litEff = (await nimEffects()).find((e) => /Lantern/i.test(e.label));
    assert(litEff && litEff.duration > 100, `lit lantern has full RAW rounds (${litEff?.duration})`);
    await tool("kraken_effects", { action: "update", to: { tokenId: tokenOf(nim).id }, effectId: litEff.id, patch: { duration: litEff.duration - 10 } });
    await books(nim.id, "light", { preset: "lantern" });
    const pausedEff = (await nimEffects()).find((e) => e.id === litEff.id);
    assert(pausedEff && pausedEff.paused === true && pausedEff.duration === litEff.duration - 10, `extinguish after burn pauses effect & keeps remaining duration: ${JSON.stringify(pausedEff)}`);
    assert(oilOf() === 0, "extinguishing after burn does not consume or falsely refund oil");

    // Relight paused lantern even with 0 spare oil in inventory -> resumes with 0 extra oil consumed!
    await books(nim.id, "light", { preset: "lantern" });
    const resumedEff = (await nimEffects()).find((e) => e.id === litEff.id);
    assert(resumedEff && !resumedEff.paused && resumedEff.duration === litEff.duration - 10, `relighting paused lantern resumes remaining fuel: ${JSON.stringify(resumedEff)}`);
    assert(oilOf() === 0 && (await nimEffects()).filter((e) => /Lantern/i.test(e.label)).length === 1, "relighting paused lantern did not stack duplicates or require extra oil");

    await tool("kraken_token_remove", { id: tokenOf(nim).id });
  }

  // --- Containers in containers at the table: a pack refused, a sheet's change refused, the record untouched ---
  {
    const ka = agent.records.create({ type: "character", name: "Ka", owner: "a test player", visibility: "owner", data: { ...base, inventorylist: { "id-00001": { name: "Backpack", weight: 5, carried: 1 }, "id-00002": { name: "Sack", weight: 1, carried: 1, location: "Backpack" }, "id-00003": { name: "Rope", weight: 10, carried: 1 } } } }, agent.seat);
    out = await books(ka.id, "pack", { item: "id-00003", into: "id-00002" });
    view = await books(ka.id, "view");
    const pack = view.load.containers.find((box) => box.name === "Backpack");
    assert(out.in === "Sack" && pack.used === 11, `rope in the sack in the backpack: the backpack holds 11: ${JSON.stringify(pack)}`);
    const refusedPack = await books(ka.id, "pack", { item: "id-00001", into: "id-00002" }).catch((error) => error.message);
    assert(/cannot go inside it/.test(String(refusedPack)) && !row(ka, "id-00001").location, `the backpack into its own sack: refused: ${refusedPack}`);
    const refusedEdit = await tool("kraken_character_edit", { id: ka.id, changes: [{ path: "inventorylist.id-00001.location", value: "Sack" }] }).catch((error) => error.message);
    assert(/cannot go inside itself or inside what it holds/.test(String(refusedEdit)) && !row(ka, "id-00001").location, `a sheet's change into its own sack: refused: ${refusedEdit}`);
    const intoItself = await tool("kraken_character_edit", { id: ka.id, changes: [{ path: "inventorylist.id-00001.location", value: "Backpack" }] }).catch((error) => error.message);
    assert(/Backpack cannot go inside itself/.test(String(intoItself)) && !row(ka, "id-00001").location, `the backpack into itself: refused: ${intoItself}`);
    // A player's sheet (the table's message) is refused the same way.
    player.ws.send(JSON.stringify({ type: "character-edit", id: ka.id, changes: [{ path: "inventorylist.id-00001.location", value: "Sack" }] }));
    const said = await latest(player, "error", (m) => /inside what it holds/.test(m.reason ?? ""), "the player's loop refused");
    assert(/Backpack cannot go inside itself/.test(said.reason) && !row(ka, "id-00001").location, `the player's sheet: ${said.reason}`);
    agent.records.remove?.(ka.id, agent.seat);
  }

  // --- The load ---
  // Strength 10: 150 lb. Over it with an anvil: the effect on Ryn's entry; in the bag of holding it weighs nothing.
  agent.records.update(ryn.id, { data: { inventorylist: { "id-00090": { name: "Anvil", weight: 120, carried: 1 } } } }, agent.seat);
  await settle();
  view = await books(ryn.id, "view");
  assert(view.load.level.id === "over" && view.load.used > 150, `over capacity: ${JSON.stringify(view.load.level)} ${view.load.used}`);
  const entryEffects = async () => (await tool("kraken_combat", { action: "view" })).entries.find((entry) => entry.name === "Ryn").effects.map((effect) => effect.label);
  assert((await entryEffects()).includes("Over capacity"), `the load's effect on Ryn: ${await entryEffects()}`);
  out = await books(ryn.id, "pack", { item: "id-00090", into: "id-00005" });
  await settle();
  view = await books(ryn.id, "view");
  assert(out.in === "Bag of Holding" && view.load.used < 150 && view.load.level.id === "fine" && !(await entryEffects()).includes("Over capacity"), `in the bag of holding it weighs nothing: ${view.load.used}`);
  // The variant: Strength x 5 (50 lb.) and x 10 (100 lb.).
  await tool("kraken_table_options", { bookkeeping: { variant: true } });
  await settle();
  view = await books(ryn.id, "view");
  assert(view.load.level.id === "encumbered" && view.load.level.speed === 20 && (await entryEffects()).includes("Encumbered; SPEED: -10"), `variant: encumbered (${view.load.used} lb.), speed 20: ${JSON.stringify(view.load.level)} ${await entryEffects()}`);
  // Switched off: no penalty, no effect.
  await tool("kraken_table_options", { bookkeeping: { encumbrance: false } });
  await settle();
  view = await books(ryn.id, "view");
  assert(view.load.off && !view.load.level.effect && !(await entryEffects()).some((label) => /Encumbered/.test(label)), "encumbrance off: no effect");
  await tool("kraken_table_options", { bookkeeping: { encumbrance: true, variant: false } });
  await settle();

  // --- Rations and water by the day ---
  await tool("kraken_calendar", { action: "set", hour: 20, minute: 0 });
  const rations = () => find(ryn, "Rations")[1].count;
  const water = () => find(ryn, "Waterskin")[1].charges;
  await tool("kraken_calendar", { action: "advance", hours: 6 });
  await settle();
  assert(rations() === 9 && water() === 0, `a day ended: a ration eaten, the waterskin drunk: ${rations()} ${water()}`);
  // A long rest the next day eats for that day; the night after does not eat again for it.
  await tool("kraken_rest", { id: ryn.id, kind: "long" });
  assert(rations() === 8, `the long rest eats for its day: ${rations()}`);
  const dayAfterRest = data(ryn).bookkeeping;
  assert(dayAfterRest.thirsty === 1, `no water for the rest's day: thirsty ${dayAfterRest.thirsty}`);
  assert(data(ryn).exhaustion === 1, `5E: a day without water is an Exhaustion level: ${data(ryn).exhaustion}`);
  await tool("kraken_calendar", { action: "advance", hours: 24 });
  await settle();
  assert(rations() === 8 && data(ryn).exhaustion === 1, `the rest's day ends: eaten and counted already, nothing twice: ${rations()} exhaustion ${data(ryn).exhaustion}`);
  await tool("kraken_calendar", { action: "advance", hours: 24 });
  await settle();
  assert(rations() === 7 && data(ryn).exhaustion === 2, `the next day ends: a ration, thirsty again: ${rations()} exhaustion ${data(ryn).exhaustion}`);
  // A date set ahead by hand, then ten minutes on with no midnight: no day ended, nothing eaten.
  {
    const now = await tool("kraken_calendar", { action: "view" });
    const { calendarOf, monthDay, monthsOf } = await import("../shared/calendars.mjs");
    const cal = calendarOf(now.id);
    const at = monthDay(cal, now.year, now.day);
    const later = at.month + 2 <= monthsOf(cal, now.year).length ? { month: at.month + 2, day: 1 } : { month: 1, day: 1, year: now.year + 1 };
    await tool("kraken_calendar", { action: "set", ...later, hour: 12, minute: 0 });
    await tool("kraken_calendar", { action: "advance", minutes: 10 });
    await settle();
    assert(rations() === 7, `no ration for ten minutes after a date set by hand: ${rations()}`);
    // An effect set to end on a long rest comes off a token not in the fight too.
    const tam = agent.records.create({ type: "character", name: "Tam", owner: "a test player", visibility: "owner", data: { ...base } }, agent.seat);
    await tool("kraken_token_place", { recordId: tam.id, col: 6, row: 6 });
    agent.map.setTokenEffects(tokenOf(tam).id, [{ id: "fx-ward", label: "Warding Glyph", duration: 0, ends: "long" }]);
    await tool("kraken_rest", { id: tam.id, kind: "long" });
    assert(!agent.map.tokenEffects(tokenOf(tam).id).some((effect) => /Warding Glyph/.test(effect.label)), `a long rest ends it on the token: ${JSON.stringify(agent.map.tokenEffects(tokenOf(tam).id))}`);
  }
  view = await books(ryn.id, "view");
  assert(view.effects.some((effect) => /^Exhaustion 2; ATK: -4/.test(effect.label)), `exhaustion as an effect: ${JSON.stringify(view.effects)}`);
  // Thirsty, the long rest takes no exhaustion off; filled up, the next rest does.
  await tool("kraken_rest", { id: ryn.id, kind: "long" });
  assert(data(ryn).exhaustion === 3, `no exhaustion off while thirsty, and the rest's day is one more without water: ${data(ryn).exhaustion}`);
  await books(ryn.id, "refill");
  await tool("kraken_calendar", { action: "advance", hours: 24 });
  await settle();
  await tool("kraken_rest", { id: ryn.id, kind: "long" });
  assert(data(ryn).bookkeeping.thirsty === 0 && data(ryn).exhaustion === 3, `drank on this rest, the exhaustion stays until a rest fed and watered: ${JSON.stringify(data(ryn).bookkeeping)} ${data(ryn).exhaustion}`);
  await books(ryn.id, "refill");
  await tool("kraken_calendar", { action: "advance", hours: 24 });
  await settle();
  await tool("kraken_rest", { id: ryn.id, kind: "long" });
  assert(data(ryn).exhaustion === 2, `fed and watered, a long rest takes one off: ${data(ryn).exhaustion}`);
  await tool("kraken_table_options", { bookkeeping: { rations: false } });
  const before = rations();
  await tool("kraken_calendar", { action: "advance", days: 2 });
  await settle();
  assert(rations() === before, "rations off: the days pass, nothing eaten");
  await tool("kraken_table_options", { bookkeeping: { rations: true } });
  // Audit 2026-11-19 008: an hour across New Year is one day's food, not a season's; a date set by hand eats nothing.
  {
    const was = rations();
    await tool("kraken_calendar", { action: "set", month: 99, day: 99, hour: 23, minute: 0 });
    await tool("kraken_calendar", { action: "advance", hours: 1 });
    await settle();
    assert(rations() === was - 1, `one midnight at New Year, one ration: ${was} then ${rations()}`);
  }
  // A party member whose food is still in an unopened Explorer's Pack: the pack is opened when the day ends.
  const kip = agent.records.create({ type: "character", name: "Kip", owner: "", visibility: "gm", data: { ...base, inventorylist: { "id-00001": structuredClone(kit["id-00004"]) } } }, agent.seat);
  agent.records.update("party", { data: { members: [ryn.id, ox.id, kip.id] } }, agent.seat);
  await tool("kraken_calendar", { action: "advance", days: 1 });
  await settle();
  assert(find(kip, "Rations")?.[1].count === 9 && !find(kip, "Explorer's Pack") && data(kip).bookkeeping.thirsty === 0, `the pack opened for the day's food and water: ${JSON.stringify(find(kip, "Rations"))} ${JSON.stringify(data(kip).bookkeeping)}`);
  agent.records.update("party", { data: { members: [ryn.id, ox.id] } }, agent.seat);
  // An effect that lasts until a long rest comes off with it.
  await tool("kraken_effects", { action: "apply", to: { tokenId: tokenOf(ryn).id }, effect: { label: "Aid; until a long rest" } });
  await tool("kraken_rest", { id: ryn.id, kind: "long" });
  assert(!(await tool("kraken_effects", { action: "on", to: { tokenId: tokenOf(ryn).id } })).effects.some((effect) => /^Aid/.test(effect.label)), "the long rest ends what lasts until a long rest");

  // --- Rests ---
  // Short rest: Hit Point Dice (d10 + 2 each).
  agent.records.update(ryn.id, { data: { hp: { wounds: 15 }, hitdice: { used: 0 } } }, agent.seat);
  out = await tool("kraken_rest", { id: ryn.id, kind: "short", hitDice: 2 });
  assert(data(ryn).hitdice.used === 2 && data(ryn).hp.wounds <= 15 - 6 && data(ryn).hp.wounds >= 0, `two Hit Point Dice: ${JSON.stringify(data(ryn).hp)} ${JSON.stringify(out.words)}`);
  refused = await tool("kraken_rest", { id: ryn.id, kind: "short", hitDice: 5 }).catch((error) => error.message);
  assert(/1 Hit Point Die left/.test(String(refused)), `not more than are left: ${refused}`);
  // Long rest (the 2024 rules, FG 5E's default; the 2014 rules give back half, see check-5e-house-rules): every HP,
  // every Hit Point Die, slots and death saves.
  agent.records.update(ryn.id, { data: { slots: { l1: { used: 3 } }, deathsaves: { success: 1, failure: 2 } } }, agent.seat);
  await tool("kraken_rest", { id: ryn.id, kind: "long" });
  const rested = data(ryn);
  assert(rested.hp.wounds === 0 && rested.hitdice.used === 0 && rested.slots.l1.used === 0 && rested.deathsaves.success === 0 && rested.deathsaves.failure === 0, `a long rest: ${JSON.stringify({ hp: rested.hp, hitdice: rested.hitdice, slots: rested.slots, deathsaves: rested.deathsaves })}`);
  // Audit 2026-11-28 117: a Warlock's Pact Magic slots (kept in slots when no other class casts) come back on a short rest;
  // a Wizard's slots do not.
  {
    const vex = agent.records.create({ type: "character", name: "Vex", owner: "", visibility: "gm", data: derive5e({ ...structuredClone(base), packages: { "id-00001": { packagetype: "class", name: "Warlock", level: 3 } }, slots: { l2: { used: 2 } }, inventorylist: {} }) }, agent.seat);
    assert(data(vex).spellcasting?.pact === true && data(vex).slots.l2?.used === 2, `a Warlock's pact slots: ${JSON.stringify(data(vex).slots)}`);
    await tool("kraken_rest", { id: vex.id, kind: "short", hitDice: 0 });
    assert(data(vex).slots.l2.used === 0, `a short rest gives the Warlock's pact slots back: ${JSON.stringify(data(vex).slots)}`);
    agent.records.update(ryn.id, { data: { slots: { l1: { used: 2 } } } }, agent.seat);
    await tool("kraken_rest", { id: ryn.id, kind: "short", hitDice: 0 });
    assert(data(ryn).slots.l1.used === 2, `a short rest keeps a Wizard's slots spent: ${JSON.stringify(data(ryn).slots)}`);
    agent.records.remove?.(vex.id, agent.seat);
  }
  // The party rests: everyone, and the clock moves on 8 hours; not during a fight.
  const clock = (await tool("kraken_calendar", {})).hour ?? (await tool("kraken_calendar", { action: "view" })).hour;
  agent.records.update(ox.id, { data: { hp: { wounds: 9 } } }, agent.seat);
  out = await tool("kraken_rest", { party: true, kind: "long" });
  const after = (await tool("kraken_calendar", {})).hour ?? (await tool("kraken_calendar", { action: "view" })).hour;
  assert(out.results.length === 2 && data(ox).hp.wounds === 0 && (clock + 8) % 24 === after, `the party's long rest, 8 hours on: ${clock} -> ${after} ${JSON.stringify(out.results.map((item) => item.skipped ?? item.words))}`);
  await tool("kraken_combat", { action: "init", which: "all" });
  await tool("kraken_combat", { action: "next" });
  refused = await tool("kraken_rest", { party: true, kind: "short" }).catch((error) => error.message);
  assert(/Not while the fight goes on/.test(String(refused)), `no party rest in a fight: ${refused}`);
  await tool("kraken_combat", { action: "end" });
  // The Cards window's Long rest is the same long rest.
  agent.records.update(ox.id, { data: { hp: { wounds: 5 }, slots: { l1: { used: 1 } } } }, agent.seat);
  await tool("kraken_cards", { id: ox.id, action: "rest" }).catch(() => tool("kraken_cards", { character: ox.id, action: "rest" }));
  assert(data(ox).hp.wounds === 0 && data(ox).slots.l1.used === 0, `the cards' long rest heals too: ${JSON.stringify(data(ox).hp)}`);

  // --- The penalties land on rolls: 5E Exhaustion 2 is -4 to the tracker's attack and save ---
  agent.records.update(ryn.id, { data: { exhaustion: 0, inventorylist: { "id-00002": { count: 10 } } } }, agent.seat);
  await settle();
  const fight = async () => {
    await tool("kraken_dice_force", { values: [10] });
    const shot = await tool("kraken_combat", { action: "attack", recordId: ryn.id, weapon: "id-00001" });
    await tool("kraken_dice_force", { values: [10] });
    const saved = await tool("kraken_combat", { action: "save", id: rynEntry.id, attribute: "constitution", cl: 30 });
    return [JSON.stringify(shot).match(/"total":(-?\d+)/)?.[1], JSON.stringify(saved).match(/"total":(-?\d+)/)?.[1]].map(Number);
  };
  const [atk0, save0] = await fight();
  agent.records.update(ryn.id, { data: { exhaustion: 2 } }, agent.seat);
  await settle();
  const [atk2, save2] = await fight();
  assert(atk0 - atk2 === 4 && save0 - save2 === 4, `Exhaustion 2 takes 4 off the attack and the save: attack ${atk0} -> ${atk2}, save ${save0} -> ${save2}`);
  agent.records.update(ryn.id, { data: { exhaustion: 0 } }, agent.seat);

  // --- Paused: a player's bookkeeping waits ---
  await tool("kraken_table_options", { paused: true });
  player.ws.send(JSON.stringify({ type: "rest", id: ryn.id, req: 7, args: { kind: "short" } }));
  const held = await latest(player, "op-result", (m) => m.req === 7, "the pause");
  assert(!held.ok && /paused/.test(held.error), `paused: ${JSON.stringify(held)}`);
  await tool("kraken_table_options", { paused: false });
  // A player takes a short rest for their own character through the table's message (answered as an op); a long rest
  // is the GM's to call.
  player.ws.send(JSON.stringify({ type: "rest", id: ryn.id, req: 8, args: { kind: "short" } }));
  const answer = await latest(player, "op-result", (m) => m.req === 8, "the player's rest");
  assert(answer.ok && answer.result.rested === "Ryn", `the player's own short rest: ${JSON.stringify(answer)}`);
  player.ws.send(JSON.stringify({ type: "rest", id: ryn.id, req: 10, args: { kind: "long" } }));
  const noLong = await latest(player, "op-result", (m) => m.req === 10, "a player's long rest");
  assert(!noLong.ok && /GM calls a long rest/.test(noLong.error), `a player cannot call a long rest: ${JSON.stringify(noLong)}`);
  player.ws.send(JSON.stringify({ type: "rest", id: ox.id, req: 9, args: { kind: "short" } }));
  const not = await latest(player, "op-result", (m) => m.req === 9, "another's rest");
  assert(!not.ok && /not your character/.test(not.error), `not another's: ${JSON.stringify(not)}`);
} finally {
  for (const ws of sockets) ws.close();
  await server.close?.();
}

// --- Basic Fantasy and Cairn: the rules' own load switched off and on; Cairn's rations and rest ---
for (const [game, make, test] of [
  [
    "Basic Fantasy",
    { ruleset: "bfrpg", class: "fighter", race: "human", level: 1, abilities: { strength: { score: 9 } }, hp: { total: 8, wounds: 0 }, inventorylist: { a: { name: "Chain Mail", type: "Armor", ac: 15, weight: 40, carried: 2 }, b: { name: "Iron spikes", weight: 30, carried: 1 } } },
    (data) => data.movement,
  ],
  ["Cairn", { ruleset: "cairn", attributes: { str: { score: 10 }, dex: { score: 10 }, wil: { score: 10 } }, hp: { max: 4, wounds: 0 }, inventorylist: Object.fromEntries(Array.from({ length: 10 }, (_, n) => [`id-0000${n}`, { name: n === 0 ? "Rations (3 uses)" : `Rock ${n}`, uses: n === 0 ? 3 : undefined, carried: 1 }])) }, (data) => data.hp.total],
]) {
  const table = createTableServer({ ruleset: game });
  try {
    await table.listen({ port: 0, password: "" });
    const agent = table.agent;
    const ctx = { table: () => table };
    const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
    await agent.bookkeeping.ready;
    const hero = agent.records.create({ type: "character", name: "Hero", owner: "a test player", visibility: "owner", data: make }, agent.seat);
    await tool("kraken_table_options", { bookkeeping: { encumbrance: false } });
    await settle();
    await settle();
    const off = test(agent.records.get(hero.id).data);
    // A character made while the switch is off is not penalised either.
    const late = agent.records.create({ type: "character", name: "Late", owner: "a test player", visibility: "owner", data: make }, agent.seat);
    await settle();
    await settle();
    assert(test(agent.records.get(late.id).data) === off, `${game}: a character made while encumbrance is off is not penalised: ${test(agent.records.get(late.id).data)}`);
    await tool("kraken_table_options", { bookkeeping: { encumbrance: true } });
    await settle();
    await settle();
    const on = test(agent.records.get(hero.id).data);
    if (game === "Basic Fantasy") assert(off === 20 && on === 10, `Basic Fantasy: chain mail and 70 lb. on Strength 9 is heavily loaded (10'); off, 20': off ${off} on ${on}`);
    else assert(off === 4 && on === 0, `Cairn: a full inventory is HP 0; off, HP back: off ${off} on ${on}`);
    if (game === "Cairn") {
      // Rations by their uses; none left: Deprived, then a Fatigue a day. The long rest is Cairn's sleep.
      agent.records.update("party", { data: { members: [hero.id] } }, agent.seat);
      await tool("kraken_calendar", { action: "set", hour: 23 });
      await tool("kraken_calendar", { action: "advance", hours: 2 });
      await settle();
      assert(agent.records.get(hero.id).data.inventorylist["id-00000"].uses === 2, "a day: a ration's use eaten");
      agent.records.update(hero.id, { data: { inventorylist: { "id-00000": { uses: 0 } } } }, agent.seat);
      await tool("kraken_calendar", { action: "advance", days: 1 });
      await settle();
      assert(agent.records.get(hero.id).data.deprived === 1, `no rations: Deprived: ${agent.records.get(hero.id).data.deprived}`);
      await tool("kraken_calendar", { action: "advance", days: 1 });
      await settle();
      assert(agent.records.get(hero.id).data.fatigue === 1, `Deprived another day: a Fatigue: ${agent.records.get(hero.id).data.fatigue}`);
      const slept = await tool("kraken_rest", { id: hero.id, kind: "long" }).catch((error) => error.message);
      assert(/deprived/i.test(String(slept)), `Cairn's sleep is refused while Deprived: ${slept}`);
    }
  } finally {
    await table.close?.();
  }
}

// --- Traveller's load by mass, Forged's chosen load, Apeira Astra's magazines (the rules alone) ---
{
  const mgRules = await import("../shared/mgt2/rules.mjs");
  const mg = rulesetFor("Traveller").bookkeeping;
  // Every item Kraken's Traveller lists sell has a mass; a row with none (an older Traveller) gets its list's.
  assert(mgRules.catalog().every((item) => Number.isFinite(item.weight)) && mgRules.makeItem("Rifle").weight === 4, "Traveller's gear carries masses in kg");
  const traveller = (items) => mgRules.derive({ characteristics: { str: { score: 7 }, dex: { score: 7 }, end: { score: 7 } }, skills: { "athletics-strength": { level: 1 } }, inventorylist: items });
  const light = traveller({ a: { name: "Rifle", type: "Weapon", damage: "3D", carried: 2 }, b: { name: "Toolkit", carried: 1 } });
  const lightLoad = bk.encumbranceOf(mg, light);
  assert(light.inventorylist.a.weight === 4 && lightLoad.used === 12 && lightLoad.unit === "kg" && lightLoad.level.id === "fine", `STR 7 + END 7 + Athletics (strength) 1 carries 15 kg: 12 kg is unencumbered: ${JSON.stringify(lightLoad.level)} ${lightLoad.used}`);
  const heavy = traveller({ a: { name: "Rifle", weight: 4, carried: 2 }, b: { name: "Combat Armour", type: "Armour", weight: 16, carried: 2 } });
  const heavyLoad = bk.encumbranceOf(mg, heavy);
  assert(heavyLoad.used === 20 && heavyLoad.level.id === "encumbered" && heavyLoad.max === 30, `20 kg past 15: Encumbered (twice is 30): ${JSON.stringify(heavyLoad)}`);
  assert(bk.autoEffects(mg, heavy, bk.switchesOf({})).some((effect) => effect.tag === "encumbrance" && /Encumbered/.test(effect.label)), "the token says Encumbered");
  assert(!bk.autoEffects(mg, heavy, bk.switchesOf({ bookkeeping: { encumbrance: false } })).length, "the GM's switch off: no effect");
  // A physical task while Encumbered: DM-1 (electron/mgt2.cjs); a mental one, none; the switch off, none.
  const { taskMgt2 } = require("../electron/mgt2.cjs");
  const rolled = [];
  const fakeTable = (options = {}) => ({ options: () => options, act: (formula) => (rolled.push(formula), { total: 8 }), postRoll: () => undefined });
  const hero = { name: "Jun", data: heavy };
  await taskMgt2(fakeTable(), hero, { attribute: "str", difficulty: 8 });
  await taskMgt2(fakeTable(), hero, { attribute: "int", difficulty: 8 });
  await taskMgt2(fakeTable({ bookkeeping: { encumbrance: false } }), hero, { attribute: "str", difficulty: 8 });
  await taskMgt2(fakeTable(), { name: "Jun", data: light }, { attribute: "dex", difficulty: 8 });
  assert(rolled.join(" ") === "2d6-1 2d6 2d6 2d6", `Encumbered: DM-1 on STR only, and only with the switch on and the load heavy: ${rolled.join(" ")}`);

  // Forged: the load chosen for the score against the items checked; past it, then past heavy.
  const forgedRules = await import("../shared/forged/rules.mjs");
  const fd = rulesetFor("Forged in the Dark").bookkeeping;
  const scoundrel = (load, n) => forgedRules.derive({ load, inventorylist: Object.fromEntries(Array.from({ length: n }, (_, i) => [`id-0000${i}`, { name: `Item ${i}`, load: 1, carried: 1 }])) });
  const within = bk.encumbranceOf(fd, scoundrel("normal", 5));
  const over = bk.encumbranceOf(fd, scoundrel("light", 4));
  const burdened = bk.encumbranceOf(fd, scoundrel("heavy", 7));
  assert(within.max === 5 && within.used === 5 && within.level.id === "within" && !bk.autoEffects(fd, scoundrel("normal", 5), bk.switchesOf({})).length, `a normal load of 5 holds 5, no mark: ${JSON.stringify(within.level)}`);
  assert(over.level.id === "over" && scoundrel("light", 4).loadover === 1, `4 on a light load (3): over by 1: ${JSON.stringify(over.level)}`);
  assert(burdened.level.id === "encumbered" && burdened.level.tone === "bad", `7 past heavy (6): Encumbered: ${JSON.stringify(burdened.level)}`);
  assert(scoundrel("", 2).loadmax === 6, "no load chosen yet: the heavy load's limit");

  // Apeira Astra: each gun loads its own reloads; a melee weapon (the cutting laser) fires nothing.
  const { WEAPONS: astraGuns, GEAR: astraGear, PATHS: astraPaths } = await import("../games/apeira-astra/crew.mjs");
  const as = rulesetFor("Apeira Astra").bookkeeping;
  const feeds = {};
  for (const gun of astraGuns) {
    const kind = bk.ammoKindOf(as, gun);
    const pack = { inventorylist: Object.fromEntries([["w", { ...gun, carried: 2 }], ...astraGear.map((item, i) => [`g${i}`, { ...item, count: 1 }])]) };
    feeds[gun.name] = kind ? bk.ammoStacks(as, pack, kind, "w").map(([, item]) => item.name).sort().join("+") : "";
  }
  const want = { Knife: "", "Shock Baton": "", Cutlass: "", "Snub Pistol": "Pistol Magazine+Quiet Rounds", "Service Pistol": "Pistol Magazine+Quiet Rounds", "Laser Pistol": "Power Pack", Scattergun: "Scattergun Shells", Carbine: "Carbine Magazine", Rifle: "Rifle Magazine", "Laser Rifle": "Heavy Power Pack", "Rotary Cannon": "Cannon Belt", "Cutting Laser": "" };
  assert(JSON.stringify(feeds) === JSON.stringify(want), `each Astra gun and its reloads: ${JSON.stringify(feeds)}`);
  assert(astraPaths.every((path) => !/Pistol|Carbine|Rifle/.test(path.startingequipment) || /Magazine|Power Pack/.test(path.startingequipment)), "every Path that starts with a gun starts with a spare for it");
  let snub = { inventorylist: { w: { ...astraGuns.find((gun) => gun.name === "Snub Pistol"), carried: 2 }, m: { name: "Pistol Magazine", count: 1, carried: 1 } } };
  const fired = [];
  for (let i = 0; i < 13; i += 1) {
    const shot = bk.spendAmmo(as, snub, "w");
    fired.push(shot.ok ? `${shot.left}${shot.reloaded ? "r" : ""}` : "x");
    if (shot.ok) snub = shot.data;
  }
  assert(fired.join(",") === "5,4,3,2,1,0,5r,4,3,2,1,0,x", `a snub pistol's six, a spare magazine's six, then empty: ${fired.join(",")}`);
  const astraRules = await import("../shared/astra/rules.mjs");
  assert(astraRules.derive({ inventorylist: { w: { name: "Carbine", type: "Weapon", damage: "3d6" } } }).inventorylist.w.magazine === 20, "a carbine from before magazines were counted gets its 20");
}

// --- At the table: an Apeira Astra carbine spends its magazine; Fate and Forged have nothing to count or rest;
// C&C's natural healing and Worldbuilding's generic rests from the tool -------------------------------------------
{
  const table = createTableServer({ ruleset: "Apeira Astra" });
  try {
    await table.listen({ port: 0, password: "" });
    const agent = table.agent;
    const ctx = { table: () => table };
    const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
    await agent.bookkeeping.ready;
    const { WEAPONS: astraGuns } = await import("../games/apeira-astra/crew.mjs");
    const astraRules = await import("../shared/astra/rules.mjs");
    const carbine = astraGuns.find((gun) => gun.name === "Carbine");
    const rook = agent.records.create({ type: "character", name: "Rook", owner: "a test player", visibility: "owner", data: astraRules.derive({ characteristics: { reflex: { score: 9 } }, skills: { firearms: { level: 1 } }, hp: { wounds: 0 }, inventorylist: { "id-00001": { ...carbine, carried: 2 }, "id-00002": { name: "Carbine Magazine", type: "Gear", count: 1, carried: 1 } } }) }, agent.seat);
    const pirate = agent.records.create({ type: "npc", name: "Pirate", data: { hp: 20, ac: 3 } }, agent.seat);
    await tool("kraken_combat", { action: "add", entry: { recordId: rook.id, name: "Rook", faction: "friend" } });
    await tool("kraken_combat", { action: "add", entry: { recordId: pirate.id, name: "Pirate", faction: "foe", hp: 20, ac: 3 } });
    await tool("kraken_combat", { action: "init", which: "all" });
    await tool("kraken_combat", { action: "attack", recordId: rook.id, weapon: "id-00001" });
    await settle();
    const gun = agent.records.get(rook.id).data.inventorylist["id-00001"];
    assert(gun.loaded === 19, `a carbine shot in a fight: 19 of 20 left in the magazine: ${gun.loaded}`);
    const view = await tool("kraken_bookkeeping", { id: rook.id, action: "view" });
    assert(view.ammo.length === 1 && view.ammo[0].loaded === 19 && view.ammo[0].left === 1, `the view: the magazine and one spare: ${JSON.stringify(view.ammo)}`);
    // A Marine made from the Crew Handbook's Path: the carbine at 20 and the kit's two spare magazines.
    const { PATHS: astraPaths, GEAR: astraGear } = await import("../games/apeira-astra/crew.mjs");
    const kitOfMarine = Object.values(astraPaths.find((entry) => entry.name === "Marine").startingequipmentlist["id-00001"].items).map((item) => [item.name, item.count]);
    const built = astraRules.buildFromSpec({ name: "Vell", gear: kitOfMarine, origin: "Spacer", major: "Marine", minor: "Scout", majorSkills: ["Firearms", "Melee", "Athletics", "Tactics"], minorSkills: ["Recon", "Pilot"], characteristics: { brawn: 8, reflex: 9, grit: 8, intellect: 7, training: 7, presence: 5 } }, { origins: [{ name: "Spacer", data: { skills: "Zero-G 1, Pilot 0" } }], paths: astraPaths.map((entry) => ({ name: entry.name, data: entry })), items: [...astraGuns, ...astraGear].map((entry) => ({ name: entry.name, data: entry })) });
    const vell = agent.records.create({ type: "character", name: "Vell", owner: "a test player", visibility: "owner", data: built.data }, agent.seat);
    const marine = (await tool("kraken_bookkeeping", { id: vell.id, action: "view" })).ammo;
    assert(marine.length === 1 && marine[0].weapon === "Carbine" && marine[0].magazine === 20 && marine[0].left === 2, `a Marine starts with a carbine and two spare magazines: ${JSON.stringify(marine)}`);
  } finally {
    await table.close?.();
  }
  // Traveller at the table: Encumbered puts ATK: -1 on the tracker entry, and a shot is a point worse.
  {
    const table = createTableServer({ ruleset: "Traveller" });
    try {
      await table.listen({ port: 0, password: "" });
      const agent = table.agent;
      const ctx = { table: () => table };
      const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
      await agent.bookkeeping.ready;
      const mgRules = await import("../shared/mgt2/rules.mjs");
      const jun = agent.records.create({ type: "character", name: "Jun", owner: "a test player", visibility: "owner", data: mgRules.derive({ characteristics: { str: { score: 7 }, dex: { score: 7 }, end: { score: 7 } }, skills: { "guncombat-slug": { level: 1 } }, inventorylist: { "id-00001": { ...mgRules.makeItem("Autopistol"), carried: 2 }, "id-00002": { ...mgRules.makeItem("Combat Armour"), carried: 2 } } }) }, agent.seat);
      const thug = agent.records.create({ type: "npc", name: "Thug", data: { hp: 20, ac: 0 } }, agent.seat);
      await tool("kraken_combat", { action: "add", entry: { recordId: jun.id, name: "Jun", faction: "friend" } });
      await tool("kraken_combat", { action: "add", entry: { recordId: thug.id, name: "Thug", faction: "foe", hp: 20, ac: 0 } });
      agent.records.update(jun.id, { data: { notes: "loaded up" } }, agent.seat);
      await settle();
      const entryOf = async () => (await tool("kraken_combat", { action: "view" })).entries.find((entry) => entry.name === "Jun");
      const labels = (await entryOf()).effects.map((effect) => effect.label);
      assert(labels.some((label) => /^Encumbered; ATK: -1/.test(label)), `17 kg on STR 7 + END 7: Encumbered, ATK: -1 on the entry: ${JSON.stringify(labels)}`);
      await tool("kraken_combat", { action: "init", which: "all" });
      await tool("kraken_combat", { action: "attack", recordId: jun.id, weapon: "id-00001" });
      const said = agent.chatLog(8).map((line) => `${line.text ?? ""} ${line.roll?.label ?? ""} ${line.roll?.formula ?? line.roll?.expr ?? ""}`).join(" | ");
      // Gun Combat (slug) 1 + DEX 0, less 1 for the load: the attack's DM is 0 (unencumbered it is 2d6+1).
      assert(/\[ATTACK\] Autopistol 2d6(?![+-])/.test(said), `the shot: 2d6 + 1 (Gun Combat) - 1 (Encumbered): ${said}`);
    } finally {
      await table.close?.();
    }
  }
  // Fate and Forged: nothing counted, no rest (Forged: only its load).
  for (const [game, make] of [
    ["Fate Core", { ruleset: "fate", aspects: {}, inventorylist: { a: { name: "Arrows (20)", count: 1 }, b: { name: "Potion of Healing", count: 1 }, c: { name: "Rations", count: 3 } } }],
    ["Forged in the Dark", (await import("../shared/forged/rules.mjs")).derive({ load: "light", inventorylist: { a: { name: "A Fine Pistol", load: 1, carried: 1 }, b: { name: "Rations", load: 1, carried: 1 } } })],
  ]) {
    const table = createTableServer({ ruleset: game });
    try {
      await table.listen({ port: 0, password: "" });
      const agent = table.agent;
      const ctx = { table: () => table };
      const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
      await agent.bookkeeping.ready;
      const hero = agent.records.create({ type: "character", name: "Hero", owner: "a test player", visibility: "owner", data: make }, agent.seat);
      const view = await tool("kraken_bookkeeping", { id: hero.id, action: "view" });
      assert(!view.ammo.length && !view.consumables.length && view.rations === null && !view.rests.length && !view.packs.length, `${game}: nothing counted, no rests: ${JSON.stringify(view)}`);
      assert(game === "Fate Core" ? view.load === null : view.load?.unit === "load" && view.load.max === 3, `${game}: ${game === "Fate Core" ? "no load" : "the load chosen for the score"}: ${JSON.stringify(view.load)}`);
      const rested = await tool("kraken_rest", { id: hero.id, kind: "long" }).then(() => "rested", (error) => error.message);
      assert(/has no long rest/.test(rested), `${game}: no long rest: ${rested}`);
    } finally {
      await table.close?.();
    }
  }
  // C&C: a night's rest, 1 hit point and the day's spells; Worldbuilding (a blank character, no ruleset): its own
  // generic rests (a short one; a long one heals every hit point), not C&C's.
  for (const game of ["Castles & Crusades", "Worldbuilding"]) {
    const table = createTableServer({ ruleset: game });
    try {
      await table.listen({ port: 0, password: "" });
      const agent = table.agent;
      const ctx = { table: () => table };
      const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
      await agent.bookkeeping.ready;
      const attributes = Object.fromEntries(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].map((stat) => [stat, { score: 10, prime: 0 }]));
      const hero = agent.records.create({ type: "character", name: "Hero", owner: "a test player", visibility: "owner", data: { attributes, level: 1, hp: { total: 10, wounds: 6 }, slots: { l1: { max: 2, used: 2 } }, inventorylist: {} } }, agent.seat);
      const view = await tool("kraken_bookkeeping", { id: hero.id, action: "view" });
      const rests = view.rests.join();
      assert(game === "Worldbuilding" ? rests === "short,long" : rests === "long", `${game}: the rests ${rests}`);
      if (game === "Worldbuilding") await tool("kraken_rest", { id: hero.id, kind: "short" });
      await tool("kraken_rest", { id: hero.id, kind: "long" });
      const after = agent.records.get(hero.id).data;
      if (game === "Worldbuilding") assert(after.hp.wounds === 0, `Worldbuilding's long rest: every hit point back: ${JSON.stringify(after.hp)}`);
      else assert(after.hp.wounds === 5 && Number(after.slots?.l1?.used ?? 0) === 0, `C&C's night: 1 HP back, the spells back: ${JSON.stringify({ hp: after.hp, slots: after.slots })}`);
    } finally {
      await table.close?.();
    }
  }
}

console.log(`ok bookkeeping: ${passed} checks (ammunition, consumables, light, the load, rations and water, rests, the GM's switches; 3.5E, 2E, Traveller, Basic Fantasy, Cairn, Forged, Apeira Astra, Fate, C&C and Worldbuilding)`);
process.exit(0);
