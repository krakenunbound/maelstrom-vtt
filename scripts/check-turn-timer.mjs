// The turn timer (a table option, off by default): the seconds each turn has, kept with the table's options,
// sent with the tracker to every seat (the GM and a player alike, at join and on each turn), absent when off;
// at zero the turn passes on only when turnTimerEnd is ticked, and never while the game is paused.
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      inbox.push(msg);
      if (msg.type === "ok") resolve({ ws, inbox, last: (type) => inbox.filter((item) => item.type === type).at(-1) });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
}
const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
const done = [];
const server = createTableServer({ ruleset: "D&D 5E" });
const { port, hostToken } = await server.listen({ port: 0, password: "" });
const tool = async (name, args = {}) => {
  const result = await callTool(name, args, { table: () => server });
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return JSON.parse(result.content[0].text);
};
const ct = (args) => tool("kraken_combat", args);
const options = (patch) => tool("kraken_table_options", patch);
const clients = [];
try {
  // Off by default: no option kept, no timer sent.
  let set = await options({});
  assert(set.turnTimer === undefined && set.turnTimerEnd === undefined, `off by default: ${JSON.stringify([set.turnTimer, set.turnTimerEnd])}`);
  await ct({ action: "add", entry: { name: "Ally", faction: "friend", hp: 20, ac: 14 } });
  await ct({ action: "add", entry: { name: "Orc", faction: "foe", hp: 20, ac: 13 } });
  const id = (name) => server.agent.combat.entries().find((item) => item.name === name).id;
  await ct({ action: "update", id: id("Ally"), patch: { initresult: 15 } });
  await ct({ action: "update", id: id("Orc"), patch: { initresult: 9 } });
  await ct({ action: "next" });
  let view = await ct({ action: "view" });
  assert(view.round >= 1 && view.active && !view.timer, `a fight with no timer: ${JSON.stringify({ round: view.round, active: view.active, timer: view.timer })}`);
  done.push("off by default, nothing sent");

  // Kept and held in bounds: 90 seconds; under 5 is off; at most an hour.
  set = await options({ turnTimer: 90 });
  assert(set.turnTimer === 90 && !set.turnTimerEnd, `90 kept: ${set.turnTimer}`);
  assert((await options({ turnTimer: 99999 })).turnTimer === 3600, "an hour at most");
  assert((await options({ turnTimer: 2 })).turnTimer === undefined, "under 5 seconds is off");
  assert((await options({ turnTimer: 0 })).turnTimer === undefined, "0 is off");
  set = await options({ turnTimer: 90 });
  assert(server.agent.options().turnTimer === 90, "the option is kept with the table's");
  done.push("turnTimer kept, 5..3600, 0 off");

  // Sent with the tracker: the GM and a player at join, the seconds and what is left.
  const gm = await connect(port, { name: "GM", hostToken });
  const ann = await connect(port, { name: "Ann" });
  clients.push(ann, gm);
  await settle();
  const joined = ann.inbox.find((msg) => msg.type === "ok");
  assert(joined.combat?.timer?.seconds === 90 && joined.combat.timer.left > 85000 && joined.combat.timer.left <= 90000, `a player's join carries the timer: ${JSON.stringify(joined.combat?.timer)}`);
  view = await ct({ action: "view" });
  assert(view.timer?.seconds === 90 && view.timer.left <= 90000 && !view.timer.endAtZero, `kraken_combat view: ${JSON.stringify(view.timer)}`);
  done.push("sent at join (player) and in kraken_combat view");

  // Each turn starts its count again, on every seat.
  await settle(300);
  const before = (await ct({ action: "view" })).timer.left;
  await ct({ action: "next" });
  await settle();
  const sent = ann.last("combat");
  assert(sent?.combat?.timer?.seconds === 90 && sent.combat.timer.left > before, `the next turn starts again: ${JSON.stringify(sent?.combat?.timer)} after ${before}`);
  assert(gm.last("combat")?.combat?.timer?.seconds === 90, "the GM's seat is sent it too");
  done.push("each turn starts again, sent to every seat");

  // Off again: the tracker goes without it.
  await options({ turnTimer: 0 });
  await settle();
  assert(!ann.last("combat")?.combat?.timer, `off: none sent: ${JSON.stringify(ann.last("combat")?.combat?.timer)}`);
  done.push("off: none sent");

  // turnTimerEnd: at zero the host passes the turn on (5 seconds, the shortest).
  set = await options({ turnTimer: 5, turnTimerEnd: true });
  assert(set.turnTimer === 5 && set.turnTimerEnd === true, `end at zero kept: ${JSON.stringify([set.turnTimer, set.turnTimerEnd])}`);
  let start = server.agent.combat.active();
  const round = server.agent.combat.round();
  await settle(5600);
  assert(server.agent.combat.active() !== start || server.agent.combat.round() !== round, "at zero the turn passed on");
  done.push("turnTimerEnd: the turn passes on at zero");

  // Paused: the turn waits; the warning alone (turnTimerEnd off) never moves it.
  await options({ paused: true });
  await options({ turnTimer: 5 });
  start = `${server.agent.combat.round()}:${server.agent.combat.active()}`;
  await settle(5600);
  assert(`${server.agent.combat.round()}:${server.agent.combat.active()}` === start, "paused: the turn waits");
  await options({ paused: false, turnTimerEnd: false, turnTimer: 5 });
  await settle(5600);
  assert(`${server.agent.combat.round()}:${server.agent.combat.active()}` === start, "the timer alone never ends the turn");
  done.push("paused or warning only: the turn stays");
} finally {
  for (const client of clients) client.ws.close();
  server.stop?.();
}
console.log(`ok turn timer: ${done.join("; ")}`);
process.exit(0);
