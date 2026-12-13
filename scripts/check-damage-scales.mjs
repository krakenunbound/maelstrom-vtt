import "./loopback.mjs";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createBookShelf } from "../electron/books.cjs";
import { createTableServer } from "../electron/tableServer.cjs";
import { callTool } from "../electron/agent/tools.cjs";
import { registerPackGame } from "../shared/packgame/register.mjs";
import { game, makeTable, preparePacks } from "./lib/echo-steps.mjs";

const folder = mkdtempSync(join(tmpdir(), "damage-scales-"));
console.log(preparePacks(folder));
const books = createBookShelf({ folder });
registerPackGame(books.list().find(info => info.game).game);
const server = createTableServer({ ruleset: game.name, books });
const tool = async (name, args) => {
  const result = await callTool(name, args, { table: () => server });
  assert(!result.isError, result.content[0].text);
  return JSON.parse(result.content[0].text);
};
try {
  await server.listen({ port: 0, password: "" });
  const { source, dot, ring, aim, combat, add } = await makeTable(tool);
  const wounds = async target => (await tool("kraken_record_get", { id: target.recordId })).data.hp.wounds;
  async function hit(weapon, value, target, expected, from = source) {
    await aim(from, target);
    const before = await wounds(target);
    await tool("kraken_dice_force", { values: [11, value] });
    const attack = await combat({ action: "attack", id: from.id, weapon });
    assert.equal(attack.results[0].hit, true);
    const { damage, combat: tracker } = await combat({ action: "damage-roll", id: from.id, weapon });
    const actual = (await wounds(target)) - before;
    console.log(weapon, value, "->", target.name, "expected", expected, "host", damage.total, "sheet delta", actual);
    assert.equal(actual, expected);
    assert.equal(damage.total, expected);
    assert.equal(tracker.entries.find(e => e.id === target.id).wounds, before + expected);
  }
  await hit("dot", 7, dot, 7);
  await hit("ring", 4, ring, 4);
  await hit("ring", 3, dot, 30);
  for (const [value, expected] of [[6, 0], [6, 0], [9, 0], [10, 1], [19, 1], [20, 2]]) await hit("dot", value, ring, expected);
  await hit("bridge", 3, ring, 3);
  await hit("dot", 3, ring, 0);
} finally {
  await server.stop();
}
