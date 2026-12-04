// Settings > Game options (FG's Options window, game by game; shared/rulesets/gameOptions.mjs):
//  - every game's list: 5E's house rules from its manifest, C&C's SiegeCore options beside it, none where a game
//    has none; each option a known kind, its default one of its own choices
//  - C&C: an option set by key through kraken_table_options reaches the SIEGE rules (a prime check against
//    the challenge base), is written into the book's Game Settings record (its other data kept), is held to its
//    range, survives the campaign closing and opening again, and a book's value shows until the GM chooses
//  - with no Game Settings record, a campaign's own holds the choice (initiative die); a book's taken in later
//    replaces it and gets the choice
//  - an unknown key is refused; a player cannot set an option, and sees the table's choices
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";
import { MANIFESTS } from "../shared/rulesets/registry.mjs";
import { choicesOf, gameOptionsFor, optionValue } from "../shared/rulesets/gameOptions.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const done = [];
const settle = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms));

// 1. Every game's list.
const counts = {};
for (const manifest of MANIFESTS) {
  const items = gameOptionsFor(manifest);
  counts[manifest.id] = items.length;
  const keys = new Set();
  for (const item of items) {
    assert(!keys.has(item.key), `${manifest.id}: ${item.key} twice`);
    keys.add(item.key);
    assert(["toggle", "select", "number"].includes(item.kind), `${manifest.id} ${item.key}: kind ${item.kind}`);
    if (item.kind === "select") assert(choicesOf(item).some((choice) => choice.value === item.default), `${manifest.id} ${item.key}: default ${item.default} not a choice`);
    if (item.kind === "number") assert(optionValue(item, undefined) === Number(item.default) && item.min !== undefined && item.max !== undefined, `${manifest.id} ${item.key}: number default and range`);
  }
}
assert(counts.dnd5e >= 12 && counts.cnc >= 20, `5E and C&C have their options: ${JSON.stringify(counts)}`);
done.push(`every game's options well formed (${Object.entries(counts).filter(([, n]) => n).map(([id, n]) => `${id} ${n}`).join(", ")})`);

function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      inbox.push(msg);
      if (msg.type === "ok") resolve({ ws, inbox, send: (body) => ws.send(JSON.stringify(body)) });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
}

// 2. C&C with a book's Game Settings record.
const server = createTableServer();
const info = await server.listen({ port: 0, password: "" });
const ctx = { table: () => server };
const tool = async (name, args = {}) => {
  const result = await callTool(name, args, ctx);
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return JSON.parse(result.content[0].text);
};
const refused = async (name, args) => {
  try {
    return (await callTool(name, args, ctx)).isError === true;
  } catch {
    return true;
  }
};
const agent = server.agent;
const modifiers = { a: { score: 30, bonus: 0 } };
const book = agent.records.create({ type: "siegegame", name: "Game Settings", source: "Castles & Crusades Players Handbook", data: { modifiers, options: { SIEGE_CB_SECONDARY: "17", SIEGE_INIT_STAT: "none" } } }, agent.seat);
const hero = agent.records.create({ type: "character", name: "Aldric", owner: "Ann", visibility: "owner", data: { level: 1, attributes: { strength: { score: 12, prime: 1 } } } }, agent.seat);
const player = await connect(info.port, { name: "Ann" });
try {
  const start = await tool("kraken_table_options", { gameOptions: true });
  assert(start.houseRules.SIEGE_CB_PRIME === 12 && start.houseRules.SIEGE_CB_SECONDARY === 17 && start.houseRules.SIEGE_INIT_STAT === "none", `defaults and the book's values: ${JSON.stringify(start.houseRules)}`);
  const described = start.gameOptions.find((item) => item.key === "SIEGE_CB_PRIME");
  assert(described?.kind === "number" && described.min === 0 && described.max === 30 && described.group === "Checks" && described.value === 12, `described: ${JSON.stringify(described)}`);
  done.push("C&C's SiegeCore options read through kraken_table_options, a book's Game Settings values shown");

  // A prime Strength 12 at level 1, the d20 an 11: 12 against the challenge base.
  const check = async () => {
    agent.dice.force([11]);
    return tool("kraken_siege_check", { id: hero.id, attribute: "strength" });
  };
  const before = await check();
  assert(before.success === true && before.cc === 12, `CB 12: a 12 succeeds: ${JSON.stringify(before)}`);
  await tool("kraken_table_options", { rules: { SIEGE_CB_PRIME: 15 } });
  const after = await check();
  assert(after.success === false && after.cc === 15, `CB 15: a 12 fails: ${JSON.stringify(after)}`);
  const stored = agent.records.get(book.id).data;
  assert(stored.options.SIEGE_CB_PRIME === "15" && stored.options.SIEGE_CB_SECONDARY === "17" && stored.modifiers?.a?.score === 30, `written into the book's record, the rest kept: ${JSON.stringify(stored)}`);
  done.push("SIEGE_CB_PRIME set by key changes a check (12 succeeds at 12, fails at 15), kept in the Game Settings record");

  await tool("kraken_table_options", { rules: { SIEGE_ADD_LEVEL: "off" } });
  const noLevel = await check();
  assert(noLevel.total === 11 + 0, `SIEGE_ADD_LEVEL off: no level added: ${JSON.stringify(noLevel)}`);
  await tool("kraken_table_options", { rules: { SIEGE_ADD_LEVEL: true } });
  assert(agent.houseRule("SIEGE_ADD_LEVEL") === "on", "a switch kept as on/off");
  const clamped = await tool("kraken_table_options", { rules: { SIEGE_CB_PRIME: "99" } });
  assert(clamped.houseRules.SIEGE_CB_PRIME === 30 && agent.records.get(book.id).data.options.SIEGE_CB_PRIME === "30", `held to 0-30: ${clamped.houseRules.SIEGE_CB_PRIME}`);
  assert(await refused("kraken_table_options", { rules: { NOT_AN_OPTION: "on" } }), "an unknown key refused");
  await tool("kraken_table_options", { rules: { SIEGE_CB_PRIME: 14 } });
  const ignored = await tool("kraken_table_options", { rules: { SIEGE_INIT_STAT: "banana", SIEGE_CB_SECONDARY: "lots" } });
  assert(ignored.houseRules.SIEGE_INIT_STAT === "none" && ignored.houseRules.SIEGE_CB_SECONDARY === 17 && ignored.rules.SIEGE_INIT_STAT === undefined, `a value the option does not take is ignored: ${JSON.stringify(ignored.houseRules)}`);
  done.push("switches as on/off, numbers held to their range, unknown keys refused, values an option does not take ignored");

  // Options a sheet is worked out by: armor class base, the sheet worked out again.
  const ac = () => agent.records.get(hero.id).data.ac?.total;
  await tool("kraken_table_options", { rules: { SIEGE_AC_BASE: 10 } });
  await settle();
  const ten = ac();
  await tool("kraken_table_options", { rules: { SIEGE_AC_BASE: 12 } });
  await settle();
  assert(Number.isFinite(ten) && ac() === ten + 2, `SIEGE_AC_BASE 10 -> 12: AC ${ten} -> ${ac()}`);
  await tool("kraken_table_options", { rules: { SIEGE_AC_BASE: 10 } });
  await settle();
  done.push(`SIEGE_AC_BASE works out the sheets again (AC ${ten} -> ${ten + 2})`);

  // A player cannot set one; they see the table's.
  player.send({ type: "table-options", options: { rules: { SIEGE_CB_PRIME: 3 } } });
  await settle();
  assert(agent.houseRule("SIEGE_CB_PRIME") === 14, `a player's change refused: ${agent.houseRule("SIEGE_CB_PRIME")}`);
  const seen = [...player.inbox].reverse().find((msg) => msg.type === "options");
  assert(seen?.options?.rules?.SIEGE_CB_PRIME === "14", `the player is sent the table's choice: ${JSON.stringify(seen?.options?.rules)}`);
  assert(seen.options.gameValues?.SIEGE_CB_SECONDARY === 17 && seen.options.gameValues.SIEGE_INIT_STAT === "none", `and the book's values the rules use: ${JSON.stringify(seen.options.gameValues)}`);  done.push("a player cannot set an option and is sent the table's");

  // The campaign closes and opens again; the book's record read again (a newer reader) gets the choice back.
  const saved = server.persisted();
  const again = createTableServer({ saved });
  assert(again.agent.houseRule("SIEGE_CB_PRIME") === 14, `kept with the campaign: ${again.agent.houseRule("SIEGE_CB_PRIME")}`);
  const reread = again.agent.records.list({ type: "siegegame" })[0];
  again.agent.records.update(reread.id, { data: { modifiers, options: { SIEGE_CB_SECONDARY: "17" } } }, again.agent.seat, { replace: true });
  await callTool("kraken_table_options", { rules: {} }, { table: () => again });
  assert(again.agent.records.get(reread.id).data.options.SIEGE_CB_PRIME === "14", "a book record read again gets the GM's choice back");
  await again.stop?.();
  done.push("kept with the campaign and written back into a book's record read again");
} finally {
  player.ws.close();
  await server.stop?.();
}

// 3. No Game Settings record: the campaign's own holds the choice until a book brings one.
const bare = createTableServer();
await bare.listen({ port: 0, password: "" });
try {
  const res = await callTool("kraken_table_options", { rules: { SIEGE_INIT_DIE: 6 } }, { table: () => bare });
  assert(!res.isError, res.content[0].text);
  const own = bare.agent.records.list({ type: "siegegame" });
  assert(own.length === 1 && own[0].data.gameOptionsOnly && own[0].data.options.SIEGE_INIT_DIE === "6" && bare.agent.houseRule("SIEGE_INIT_DIE") === 6, `the campaign's own record: ${JSON.stringify(own)}`);
  const pc = bare.agent.records.create({ type: "character", name: "Bea", owner: "Ann", visibility: "owner", data: { level: 1, attributes: { dexterity: { score: 10 } } } }, bare.agent.seat);
  await callTool("kraken_combat", { action: "add", recordId: pc.id }, { table: () => bare });
  bare.agent.dice.force([6]);
  await callTool("kraken_combat", { action: "init" }, { table: () => bare });
  const initLine = bare.agent.chatLog(50).find((line) => line.roll && /init/i.test(line.roll.label ?? ""));
  assert(initLine && /d6\b/.test(initLine.roll.formula ?? JSON.stringify(initLine.roll)), `initiative on a d6: ${JSON.stringify(initLine?.roll ?? null).slice(0, 200)}`);
  bare.agent.records.create({ type: "siegegame", name: "Game Settings", source: "Castles & Crusades Players Handbook", data: { modifiers, options: {} } }, bare.agent.seat);
  await callTool("kraken_table_options", { rules: {} }, { table: () => bare });
  const after = bare.agent.records.list({ type: "siegegame" });
  assert(after.length === 1 && !after[0].data.gameOptionsOnly && after[0].data.options.SIEGE_INIT_DIE === "6", `the book's record takes over: ${JSON.stringify(after)}`);
  done.push("no Game Settings: the campaign's own record holds SIEGE_INIT_DIE (initiative on a d6); a book's takes over");
} finally {
  await bare.stop?.();
}

console.log(`ok game options: ${done.join("; ")}`);
process.exit(0);
