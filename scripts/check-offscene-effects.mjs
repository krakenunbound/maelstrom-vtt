// Game time on maps the GM has put away: a torch lit on a token of one scene burns down while another scene is on
// the table (the calendar's time passing reaches every scene's tokens, not only the open one's).
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));
const server = createTableServer({ ruleset: "D&D 5E" });
const info = await server.listen({ port: 0, password: "" });
const tool = async (name, args = {}) => {
  const result = await callTool(name, args, { table: () => server });
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return JSON.parse(result.content[0].text);
};
const dm = await new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${info.port}`);
  ws.on("message", (data) => JSON.parse(data.toString()).type === "ok" && resolve(ws));
  ws.on("error", reject);
  ws.on("open", () => ws.send(JSON.stringify({ type: "join", name: "DM", hostToken: info.hostToken })));
});
const scene = (id) => ({ id, name: id, width: 500, height: 500, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1, distance: 5, units: "ft" }, walls: [], lights: [], tokens: [] });
try {
  await tool("kraken_table_options", { bookkeeping: { light: false } });
  dm.send(JSON.stringify({ type: "scene", scene: scene("crypt") }));
  await settle();
  const hero = server.agent.map.place({ name: "Hero", x: 75, y: 75 }, server.agent.seat);
  await tool("kraken_effects", { action: "apply", to: { tokenId: hero.id }, preset: "torch" });
  assert((server.agent.map.tokenEffects(hero.id) ?? []).some((effect) => /^Torch/.test(effect.label)), "the torch is lit");
  // Another map on the table; two hours pass.
  dm.send(JSON.stringify({ type: "scene", scene: scene("road") }));
  await settle();
  await tool("kraken_calendar", { action: "advance", minutes: 120 });
  await settle();
  const away = server.persisted().map.tokens.crypt.find((token) => token.id === hero.id);
  assert(!(away.effects ?? []).some((effect) => /^Torch/.test(effect.label)), `the torch burnt out on the put-away map: ${JSON.stringify(away.effects)}`);
  console.log("ok off-scene effects: a torch on a map put away burns out as game time passes");
} finally {
  dm.close();
  await server.stop?.();
}
setTimeout(() => process.exit(0), 100);
