// Exercise the actual player socket and GM tools with a disposable game and book.
// No installed modules, sample characters or wizard are needed.
import "./loopback.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { zipSync, strToU8 } from "fflate";
import { FORMAT, VERSION } from "../electron/packs.cjs";
import { createBookShelf } from "../electron/books.cjs";
import { createTableServer } from "../electron/tableServer.cjs";
import { callTool } from "../electron/agent/tools.cjs";
import { registerPackGame } from "../shared/packgame/register.mjs";
import { resolveTraySidesFor, chatRollExampleFor } from "../shared/rulesets/diceTray.mjs";
import { rollWizardScore } from "../shared/rulesets/wizardRoll.mjs";

const root = mkdtempSync(join(tmpdir(), "mvtt-book-play-"));
const title = "Tide Almanac";
const game = {
  format: "maelstrom-game", version: 2, profile: "custom", name: "Tide Study", id: "tidestudy",
  blank: true, defaults: { skills: { survey: { name: "Survey", base: 42 } } },
  dice: { tray: ["d6", "d6"] },
  edit: { number: ["skills.survey.base"] },
  derive: [{ set: "skills.survey.rating", expr: "skills.survey.base + 3" }],
  rolls: { skill: { mode: "roll-under", die: "1d100", target: "row.rating", label: "{row.name}" } },
};
const path = "tables.tide@" + title;
const row = (result) => ({ dice: "d6", tablerows: { first: { fromrange: 1, torange: 6, results: { text: { result } } } } });
const json = (obj) => strToU8(JSON.stringify(obj));
const pack = zipSync({
  "kraken-pack.json": json({ format: FORMAT, version: VERSION, title, name: title, ruleset: game.name, kind: "rules", hasBook: true }),
  "records.json": json([
    { id: "tide:tables.tide", name: "Tides", type: "tables", source: title, visibility: "all", data: { ...row("Low tide"), fgPath: path } },
    { id: "tide:page", name: "Coast", type: "refpage", source: title, visibility: "all", data: { text: "<p>Local tides</p>", fgPath: "reference.refmanualdata.coast@" + title } },
  ]),
  "game.json": json(game),
});
writeFileSync(join(root, "tide.kpack"), pack);
const books = createBookShelf({ folder: root });
const info = books.list().find((item) => item.name === title);
const manifest = registerPackGame(info.game);
assert.deepEqual(resolveTraySidesFor(manifest), [6, 6]);
assert.deepEqual(resolveTraySidesFor(manifest, ["d4", "d4", "d8"]), [4, 8]);
assert.deepEqual(resolveTraySidesFor(manifest, "all"), [4, 6, 8, 10, 12, 20, 100]);
assert.equal(chatRollExampleFor(manifest), "/r 2d6");
const scores = { formula: "2d6", label: "{label} ({formula})", bonusRoll: { min: 9, max: 11, formula: "1d4" } };
for (const base of [8, 9, 10, 11, 12]) {
  const calls = [];
  const total = await rollWizardScore(scores, { label: "Balance" }, async (formula, label) => {
    calls.push([formula, label]);
    return calls.length === 1 ? base : 1;
  });
  const bonus = base >= 9 && base <= 11;
  assert.equal(total, base + Number(bonus));
  assert.deepEqual(calls, [["2d6", "Balance (2d6)"], ...(bonus ? [["1d4", "Balance bonus (1d4)"]] : [])]);
}
const server = createTableServer({ ruleset: game.name, books });
const agent = server.agent;
const tool = async (name, args) => {
  const res = await callTool(name, args, { table: () => server });
  if (res.isError) throw new Error(res.content[0].text);
  return JSON.parse(res.content[0].text);
};
let ws;
function send(body, match) {
  return new Promise((resolve, reject) => {
    const finish = (error, result) => {
      clearTimeout(timeout);
      ws.off("message", receive);
      if (error) reject(error);
      else resolve(result);
    };
    const receive = (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === "error" || msg.type === "no") finish(new Error(msg.reason));
      else if (match(msg)) finish(null, msg);
    };
    const timeout = setTimeout(() => finish(new Error("Timed out: " + body.type)), 5000);
    ws.on("message", receive);
    ws.send(JSON.stringify(body));
  });
}
let req = 0;
const ask = (body) => send({ ...body, req: ++req }, (m) => m.type === "op-result" && m.req === req);
try {
  const { port } = await server.listen({ port: 0, password: "" });
  await agent.activateBook(info.id);
  ws = new WebSocket("ws://127.0.0.1:" + port);
  await once(ws, "open");
  await send({ type: "join", name: "Mira", password: "" }, (m) => m.type === "ok");
  const gm = await tool("kraken_characters", { action: "blank", name: "Rowan" });
  const create = { type: "op", op: "create", input: { type: "character", name: "Scout", data: { ruleset: "wrong" } } };
  const pc = await ask({ ...create, blank: true });
  const manual = await ask({ ...create, input: { ...create.input, name: "Navigator" } });
  assert.ok(pc.ok, pc.error);
  assert.ok(manual.ok, manual.error);
  for (const { id } of [gm, pc, manual]) {
    const record = agent.records.get(id);
    assert.equal(record.data.ruleset, manifest.id);
    assert.equal(record.data.skills.survey.rating, 45);
    assert.equal(record.owner, id === gm.id ? "" : "Mira");
  }
  const check = async (args, target, result) => {
    agent.dice.clearForced();
    agent.dice.force([44]);
    const msg = await send({ type: "siege-check", id: pc.id, kind: "skill", skill: "survey", ...args }, (m) => m.type === "chat" && m.roll);
    assert.match(msg.roll.label, new RegExp("UNDER " + target + "\\]"), JSON.stringify(msg.roll));
    assert.match(msg.roll.label, new RegExp(result));
  };
  await check({}, 45, "SUCCESS");
  await check({ dc: "" }, 45, "SUCCESS");
  await check({ dc: 0 }, 0, "FAILURE");
  await check({ dc: 40 }, 40, "FAILURE");
  await tool("kraken_character_edit", { id: pc.id, changes: [{ path: "skills.survey.base", value: 37 }] });
  await check({}, 40, "FAILURE");
  assert.equal(agent.records.get(gm.id).data.skills.survey.rating, 45);
  console.log("Manual GM and player sheets, independent defaults, computed and explicit targets passed.");

  const reference = { action: "roll", book: info.id, path };
  const fromPlayer = () => ask({ type: "table-roll", ...reference });
  const legacy = { action: "roll", book: info.id, data: { ...row("Stale"), fgPath: path } };
  const roll = (args) => tool("kraken_table", args);
  assert.equal((await roll(reference)).result, "Low tide");
  assert.equal((await roll(legacy)).result, "Low tide");
  await agent.shareBook(info.id, true);
  assert.equal((await fromPlayer()).result.result, "Low tide");
  await agent.shareBook(info.id, false);
  assert.equal((await fromPlayer()).ok, false);
  assert.equal((await roll(reference)).result, "Low tide");
  const own = await tool("kraken_table", { action: "import", name: "Tides", text: "1  Different tide" });
  await agent.activateBook(info.id, false);
  const before = agent.chatLog(100).length;
  await assert.rejects(roll(reference), /no longer available/);
  await assert.rejects(roll(legacy), /no longer available/);
  await assert.rejects(roll({ action: "roll", path }), /not active/);
  assert.equal((await fromPlayer()).ok, false);
  assert.equal(agent.chatLog(100).length, before);
  assert.equal((await roll({ action: "roll", id: own.id })).result, "Different tide");
  await agent.activateBook(info.id);
  assert.equal((await roll(reference)).result, "Low tide");
  console.log("Host table lookup, player sharing, deactivation, campaign copies and reactivation passed.");
} finally {
  ws?.terminate();
  await server.stop();
  rmSync(root, { recursive: true, force: true });
}
