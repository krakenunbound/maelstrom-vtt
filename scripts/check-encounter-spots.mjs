// FG's encounter placement and Quick Map, on the host:
//  - spots picked by squares: a hidden token of the row's creature on each square, the spots kept for that map
//  - Add to tracker takes the tokens standing on the spots (no second token beside each)
//  - tokens gone: Add to tracker puts them on the kept squares again; Place with no tokens keeps the spots
//  - quick map: the party and the creatures in the zones asked for (a 3x3 grid over the picture), friends with the party
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { partyRecord, PARTY_ID } = require("../electron/party.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const server = createTableServer({ ruleset: "D&D 5E" });
await server.listen({ port: 0, password: "" });
const tool = async (name, args) => {
  const result = await callTool(name, args, { table: () => server });
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return JSON.parse(result.content[0].text);
};
const a = server.agent;
const done = [];
try {
  await a.map.ready;
  const scene = { id: "scene-bridge", name: "Bridge", width: 1200, height: 900, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" }, walls: [], lights: [], tokens: [] };
  a.map.setScene(scene);
  const goblin = a.records.create({ type: "npc", name: "Goblin", data: { ac: 15, hp: 7, xp: 50 } }, a.seat);
  const wolf = a.records.create({ type: "npc", name: "Wolf", data: { ac: 13, hp: 11, xp: 50 } }, a.seat);
  const battle = await tool("kraken_encounter", { action: "create", name: "Bridge ambush" });
  await tool("kraken_encounter", { action: "add-npc", id: battle.id, npc: goblin.id, count: "2" });
  await tool("kraken_encounter", { action: "add-npc", id: battle.id, npc: wolf.id, count: "1" });
  const [gRow, wRow] = Object.keys(a.records.get(battle.id).data.npclist);
  const squareOf = (token) => a.map.squareOf(token);
  const at = (recordId) => a.map.tokens().filter((token) => token.recordId === recordId).map((token) => `${squareOf(token).col},${squareOf(token).row}`).sort();

  // Spots by squares: tokens there, hidden, spots kept.
  const picked = await tool("kraken_encounter", { action: "spots", id: battle.id, squares: { [gRow]: [{ col: 3, row: 4 }, { col: 5, row: 4 }], [wRow]: [{ col: 10, row: 2 }] } });
  assert(picked.tokens.length === 3, `three tokens placed: ${JSON.stringify(picked)}`);
  assert(JSON.stringify(at(goblin.id)) === JSON.stringify(["3,4", "5,4"]) && JSON.stringify(at(wolf.id)) === JSON.stringify(["10,2"]), `on the squares asked: ${at(goblin.id)} ${at(wolf.id)}`);
  assert(a.map.tokens().every((token) => token.hidden), "the creatures' tokens are hidden");
  const kept = a.records.get(battle.id).data.npclist[gRow].maplink;
  assert(kept.length === 2 && kept.every((spot) => spot.scene === scene.id), `goblin spots kept for the map: ${JSON.stringify(kept)}`);
  // Picked again: the same squares, no second token on a square beside them.
  await tool("kraken_encounter", { action: "spots", id: battle.id, squares: { [gRow]: [{ col: 3, row: 4 }, { col: 5, row: 4 }] } });
  assert(JSON.stringify(at(goblin.id)) === JSON.stringify(["3,4", "5,4"]) && a.map.tokens().length === 3, `picked again, the same squares and tokens: ${at(goblin.id)}, ${a.map.tokens().length} tokens`);
  assert(a.records.get(battle.id).data.npclist[gRow].maplink.length === 2, "picked again, its spots replaced");
  // One more by a click (add: after the ones it has).
  await tool("kraken_encounter", { action: "spots", id: battle.id, spots: { [gRow]: [{ x: 377, y: 520 }] }, add: true, place: false });
  assert(a.records.get(battle.id).data.npclist[gRow].maplink.length === 3, "a spot added after the others");
  assert(a.records.get(battle.id).data.npclist[gRow].maplink[2].x === 377, "kept as given without a token (place false)");
  await tool("kraken_encounter", { action: "spots", id: battle.id, squares: { [gRow]: [{ col: 3, row: 4 }, { col: 5, row: 4 }] }, place: false });
  done.push("spots by squares and clicks");

  // Add to tracker takes the tokens standing there.
  const before = a.map.tokens().length;
  await tool("kraken_encounter", { action: "run", id: battle.id });
  assert(a.map.tokens().length === before, `no second token beside each: ${before} -> ${a.map.tokens().length}`);
  const entries = a.combat.entries();
  assert(entries.length === 3 && entries.every((entry) => a.map.tokens().some((token) => token.id === entry.tokenId)), "each tracker line has the token that stood on its spot");
  done.push("Add to tracker takes the standing tokens");

  // Tokens and tracker gone: Place with no tokens keeps the spots (and puts them back); Add to tracker uses them.
  for (const entry of [...a.combat.entries()]) await tool("kraken_combat", { action: "remove", id: entry.id }).catch(() => undefined);
  for (const token of [...a.map.tokens()]) a.map.remove(token.id, a.seat);
  assert(a.map.tokens().length === 0, "map cleared");
  await tool("kraken_encounter", { action: "place", id: battle.id });
  assert(a.records.get(battle.id).data.npclist[gRow].maplink.length === 2, "Place with no tokens keeps the spots");
  assert(JSON.stringify(at(goblin.id)) === JSON.stringify(["3,4", "5,4"]), `Place puts the tokens on the kept spots: ${at(goblin.id)}`);
  for (const token of [...a.map.tokens()]) a.map.remove(token.id, a.seat);
  for (const entry of [...a.combat.entries()]) await tool("kraken_combat", { action: "remove", id: entry.id }).catch(() => undefined);
  await tool("kraken_encounter", { action: "run", id: battle.id });
  assert(JSON.stringify(at(goblin.id)) === JSON.stringify(["3,4", "5,4"]) && JSON.stringify(at(wolf.id)) === JSON.stringify(["10,2"]), `Add to tracker on the kept squares: ${at(goblin.id)} ${at(wolf.id)}`);
  done.push("spots kept and used again");

  // Quick map: party bottom-left, enemies top-right (a friend with the party).
  for (const entry of [...a.combat.entries()]) await tool("kraken_combat", { action: "remove", id: entry.id }).catch(() => undefined);
  const field = { id: "pic-field", name: "Field", width: 1500, height: 900, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" }, walls: [], lights: [], tokens: [] };
  a.map.setScene(field);
  const heroes = ["Ann", "Bob", "Cy"].map((owner) => a.records.create({ type: "character", name: `${owner}'s hero`, owner, data: {} }, a.seat).id);
  partyRecord(a);
  a.records.update(PARTY_ID, { data: { members: heroes } }, a.seat);
  const guide = a.records.create({ type: "npc", name: "Guide", data: {} }, a.seat);
  await tool("kraken_encounter", { action: "add-npc", id: battle.id, npc: guide.id, count: "1", faction: "friend" });
  const quick = await tool("kraken_encounter", { action: "quick-map", id: battle.id, scene: "pic-field", party: "bottom-left", enemies: "top-right" });
  const tokens = a.map.tokens();
  const inZone = (token, col, row) => token.x > (col * field.width) / 3 && token.x < ((col + 1) * field.width) / 3 && token.y > (row * field.height) / 3 && token.y < ((row + 1) * field.height) / 3;
  const party = tokens.filter((token) => heroes.includes(token.recordId));
  const foes = tokens.filter((token) => [goblin.id, wolf.id].includes(token.recordId));
  const friend = tokens.filter((token) => token.recordId === guide.id);
  assert(party.length === 3 && party.every((token) => inZone(token, 0, 2)), `the party bottom left: ${JSON.stringify(party.map((token) => [token.x, token.y]))}`);
  assert(foes.length === 3 && foes.every((token) => inZone(token, 2, 0) && token.hidden), `the enemies top right, hidden: ${JSON.stringify(foes.map((token) => [token.x, token.y]))}`);
  assert(friend.length === 1 && inZone(friend[0], 0, 2), "the friend with the party");
  assert(new Set(tokens.map((token) => `${token.x},${token.y}`)).size === tokens.length, "no two on one square");
  assert(quick.partyZone === "bottom-left" && quick.enemiesZone === "top-right", JSON.stringify(quick));
  assert(a.records.get(battle.id).data.npclist[gRow].maplink.filter((spot) => spot.scene === "pic-field").length === 2, "the quick map's spots kept");
  assert(a.records.get(battle.id).data.npclist[gRow].maplink.filter((spot) => spot.scene === scene.id).length === 2, "the bridge's spots still kept");
  // A second quick map on the same map: no doubles, everyone still in their zone.
  await tool("kraken_encounter", { action: "quick-map", id: battle.id, scene: "pic-field", party: "bottom-left", enemies: "top-right" });
  const again = a.map.tokens();
  assert(again.length === tokens.length, `a second quick map, no doubles: ${tokens.length} -> ${again.length}`);
  assert(again.filter((token) => heroes.includes(token.recordId)).every((token) => inZone(token, 0, 2)) && again.filter((token) => [goblin.id, wolf.id].includes(token.recordId)).every((token) => inZone(token, 2, 0)), "a second quick map, all in their zones");
  // Same zone for both: refused.
  let refused = false;
  await tool("kraken_encounter", { action: "quick-map", id: battle.id, party: "center", enemies: "center" }).catch(() => (refused = true));
  assert(refused, "the party and the enemies in one zone is refused");
  done.push("quick map zones");

  // A dice count picked for its most (1d4+1: five spots), rolled lower: the spare tokens go.
  for (const entry of [...a.combat.entries()]) await tool("kraken_combat", { action: "remove", id: entry.id }).catch(() => undefined);
  for (const token of [...a.map.tokens()]) a.map.remove(token.id, a.seat);
  const pack = await tool("kraken_encounter", { action: "create", name: "Goblin pack" });
  await tool("kraken_encounter", { action: "add-npc", id: pack.id, npc: goblin.id, count: "1d4+1" });
  const pRow = Object.keys(a.records.get(pack.id).data.npclist)[0];
  await tool("kraken_encounter", { action: "spots", id: pack.id, squares: { [pRow]: [0, 1, 2, 3, 4].map((col) => ({ col, row: 1 })) } });
  assert(a.map.tokens().length === 5, "five spots, five tokens");
  a.dice.clearForced?.();
  a.dice.force([1]);
  await tool("kraken_encounter", { action: "run", id: pack.id });
  const left = a.map.tokens().filter((token) => token.recordId === goblin.id);
  assert(left.length === 2 && left.every((token) => a.combat.entries().some((entry) => entry.tokenId === token.id)), `two came, two tokens, both on the tracker: ${left.length}`);
  done.push("a dice count's spare spots");
  console.log(`ok encounter spots: ${done.join("; ")}`);
} finally {
  await server.close?.();
}
process.exit(0);
