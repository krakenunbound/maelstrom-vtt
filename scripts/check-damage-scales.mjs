import "./loopback.mjs";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createBookShelf } from "../electron/books.cjs";
import { createTableServer } from "../electron/tableServer.cjs";
import { callTool } from "../electron/agent/tools.cjs";
import { registerPackGame } from "../shared/packgame/register.mjs";
import { readCustomGame } from "../shared/packgame/custom.mjs";
import { game, makeTable, preparePacks } from "./lib/echo-steps.mjs";

for (const damage of [{ resolve: "amount +" }, { resolve: [] }, { targetScale: "band" }, { targetScale: "(", resolve: "amount" }]) {
  assert.throws(() => readCustomGame({ ...game, combat: { damage } }), /combat\.damage\./);
}

async function withPack(definition, check) {
  const folder = mkdtempSync(join(tmpdir(), "damage-scales-"));
  console.log(preparePacks(folder, definition));
  const books = createBookShelf({ folder });
  registerPackGame(books.list().find(info => info.game).game);
  const server = createTableServer({ ruleset: definition.name, books });
  const tool = async (name, args) => {
    const result = await callTool(name, args, { table: () => server });
    assert(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  try {
    await server.listen({ port: 0, password: "" });
    await server.agent.activateBook(definition.name + " Core");
    await check(tool, server.agent);
  } finally {
    await server.stop();
  }
}

await withPack(game, async (tool, agent) => {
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

  const roll = (weapon = "dot") => combat({ action: "damage-roll", id: source.id, weapon });
  const force = (...values) => tool("kraken_dice_force", { values });
  await aim(source, dot, ring);
  await force(11, 11, 12, 12);
  await combat({ action: "attack", id: source.id, weapon: "dot" });
  const mixed = await roll();
  assert.deepEqual(Object.fromEntries(mixed.damage.rolls.map(r => [r.target, r.amount])), { Ripple: 12, Chorus: 1 });
  assert.equal(await wounds(dot), 49);
  assert.equal(await wounds(ring), 12);
  await aim(source, ring);
  await force(2);
  assert.equal((await combat({ action: "attack", id: source.id, weapon: "dot" })).results[0].hit, false);
  assert.deepEqual((await roll()).damage.rolls, []);
  assert.equal(await wounds(ring), 12);
  await combat({ action: "damage", id: ring.id, amount: 3 });
  assert.equal(await wounds(ring), 15);
  await combat({ action: "heal", id: ring.id, amount: 3 });
  assert.equal(await wounds(ring), 12);
  console.log("Mixed units, miss, manual damage and healing passed");

  const npc = await add("Bell", "ring", "", "npc");
  await hit("ring", 2, dot, 20, npc);
  await aim(source, npc);
  await force(19);
  assert.equal((await roll()).combat.entries.find(e => e.id === npc.id).wounds, 1);
  assert.equal(agent.chatLog(5).findLast(line => line.roll?.card).roll.total, 19);
  console.log("Both directions with NPC records passed");

  // The GM can also apply an untargeted roll later, or add a second target from the card.
  await tool("kraken_table_options", { autoApply: false });
  await aim(source);
  await force(19);
  assert.equal((await roll()).damage.total, 19);
  const lastCard = () => agent.chatLog(10).findLast(line => line.roll?.card).roll.card;
  const apply = (card, target, mult) => combat({ action: "apply-card", targetId: target.id, card, mult });
  const id = lastCard();
  await apply(id, ring, 1);
  await apply(id, dot, 1);
  await apply(id, ring, 1);
  assert.equal(await wounds(dot), 88);
  assert.equal(await wounds(ring), 13);
  await apply(id, ring, 0);
  assert.equal(await wounds(ring), 12);
  await aim(source, dot);
  await force(3);
  assert.equal((await roll("ring")).damage.total, 30);
  assert.equal(await wounds(dot), 88);
  const delayed = lastCard();
  await apply(delayed, ring, 1);
  await apply(delayed, dot, 0.5);
  assert.equal(await wounds(ring), 15);
  assert.equal(await wounds(dot), 103);
  console.log("Untargeted, retargeted, deferred, half, repeated and undone cards passed");
});

// A separate game rounds up on a ward, after armor, then spends two pools.
const ward = structuredClone(game);
ward.name = "Ward Glass";
ward.id = "wardglass";
ward.defaults.pools = { shield: 2, core: 20 };
ward.combat.health = {
  damageMode: "pool-cascade", maxPaths: ["shieldMax", "coreMax"],
  cascadePaths: ["pools.shield", "pools.core"], armor: "2",
};
ward.defaults.shieldMax = 2;
ward.defaults.coreMax = 20;
ward.combat.damage = {
  armorSubtracts: true, bonus: "1", targetScale: "band == 'ring' ? 2 : 1",
  resolve: "ceil(amount / targetScale)",
};
await withPack(ward, async tool => {
  const { source, ring, aim, combat } = await makeTable(tool);
  await aim(source, ring);
  await tool("kraken_dice_force", { values: [8] });
  const result = await combat({ action: "damage-roll", id: source.id, weapon: "dot" });
  assert.equal(result.damage.total, 4); // 8 + 1 - 2 = 7, halved and rounded up to 4
  assert.deepEqual((await tool("kraken_record_get", { id: ring.recordId })).data.pools, { shield: 0, core: 18 });
  console.log("Independent ward, upward rounding, bonus, armor and pool cascade passed");
});

// Different field names, three numeric units and a different path to the actions.
// Count complete groups independently of the pack's division and rounding.
const units = [1, 3, 10];
const orbits = {
  format: "maelstrom-game", version: 2, profile: "custom", name: "Orbits Trial", id: "orbitstrial",
  defaults: {
    size: 1, hp: { total: 10000, wounds: 0 },
    moves: Object.fromEntries(units.map(n => ["u" + n, { name: "Mark " + n, weight: n, damage: "1d20" }])),
  },
  combat: {
    attack: { attacksPath: "moves" },
    damage: { targetScale: "data.size", resolve: "floor(weapon.weight * amount / targetScale)" },
  },
};
await withPack(orbits, async (_tool, { records, combat, seat, dice }) => {
  const add = (name, size) => {
    const data = { ...structuredClone(orbits.defaults), size };
    const row = records.create({ type: "character", name, data }, seat);
    return combat.add({ recordId: row.id }, seat);
  };
  const source = await add("Center", 1);
  for (const size of units) {
    const dest = await add("Group " + size, size);
    combat.clearTargets(source.id, seat);
    combat.target(source.id, dest.id, true, seat);
    let sum = 0;
    for (const unit of units) for (let roll = 1; roll <= 20; roll++) {
      let expected = 0;
      for (let left = roll * unit; left >= size; left -= size) expected++;
      dice.force([roll]);
      const result = await combat.damageRoll({ recordId: source.recordId }, "u" + unit, seat, "Center");
      assert.equal(result.total, expected, JSON.stringify({ size, unit, roll, result }));
      sum += expected;
      assert.equal(records.get(dest.recordId).data.hp.wounds, sum);
    }
  }
  console.log("All 180 three-scale results and cumulative sheet updates passed");
});

const broken = structuredClone(game);
broken.name = "Invalid Resolution";
broken.id = "invalidresolution";
broken.combat.damage.targetScale = "band == 'dot' ? hp : band";
broken.combat.damage.resolve = "amount / 2";
await withPack(broken, async tool => {
  const { source, ring, dot, aim, combat } = await makeTable(tool);
  for (const [target, error] of [[dot, /combat\.damage\.targetScale/], [ring, /combat\.damage\.resolve/]]) {
    await aim(source, target);
    await tool("kraken_dice_force", { values: [7] });
    await assert.rejects(combat({ action: "damage-roll", id: source.id, weapon: "dot" }), error);
    assert.equal((await tool("kraken_record_get", { id: target.recordId })).data.hp.wounds, 0);
  }
  console.log("Invalid scale and fractional result rejected without changing wounds");
});
