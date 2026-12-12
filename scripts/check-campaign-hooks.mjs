// A blank sheet never depends on a wizard, a module or a character build spec.
import "./loopback.mjs";
import assert from "node:assert/strict";
import { createTableServer } from "../electron/tableServer.cjs";
import { callTool } from "../electron/agent/tools.cjs";
import { partyRecord, awardXP } from "../electron/party.cjs";
import { createBlank, build, refresh } from "../electron/characters.cjs";
import { partySummaryFor } from "../electron/rulesetHooks.cjs";
import { rulesetNamed } from "../shared/rulesets/registry.mjs";

const player = { role: "player", name: "Player" };
for (const [ruleset, tag] of [
  ["Castles & Crusades", undefined], ["D&D 5E", "dnd5e"],
  ["Descending Darkness", "descending"], ["Worldbuilding", "worldbuilding"],
]) {
  const server = createTableServer({ ruleset });
  const table = server.agent;
  assert.equal(rulesetNamed(ruleset).blank, true);
  const result = await callTool("kraken_characters", { action: "blank" }, { table: () => server });
  const { id } = JSON.parse(result.content[0].text);
  const gm = table.records.get(id);
  assert.equal(gm.data.ruleset, tag);
  assert.equal(gm.visibility, "gm");
  assert.equal(table.records.get(id, player), null);
  const sheet = createBlank(table, "New character", player);
  assert.equal(sheet.name, "New character 2");
  assert.equal(sheet.owner, player.name);
  assert.equal(sheet.visibility, "owner");
  assert.equal(sheet.data.ruleset, tag);
  assert.throws(() => createBlank(table, "NEW CHARACTER", player), /another character/);
  const patch = tag ? { notes: "Handwritten" } : { attributes: { strength: { score: 16 } } };
  table.records.update(sheet.id, { name: "Player Manual", data: patch }, player);
  const reopened = createTableServer({ ruleset, saved: JSON.parse(JSON.stringify(server.persisted())) });
  const restored = reopened.agent.records.get(sheet.id, player);
  assert.equal(restored.name, "Player Manual");
  if (tag) assert.equal(restored.data.notes, "Handwritten");
  else assert.equal(restored.data.attributes.strength.score, 16);
  if (tag === "worldbuilding") {
    const { built } = await build(table, { name: "Guide", concept: "Navigator" }, "", table.seat);
    assert.equal(built.record.data.concept, "Navigator");
    assert.equal((await refresh(table, gm)).refreshed, false);
  } else {
    assert.equal((await refresh(table, gm)).id, gm.id);
    const party = partyRecord(table);
    table.records.update(party.id, { data: { members: [gm.id, sheet.id] } }, table.seat);
    await Promise.all([awardXP(table, 10, "GM"), awardXP(table, 12, "GM")]);
    assert.equal(table.records.get(sheet.id).data.exp, 11);
    assert.equal(table.records.get(gm.id).data.exp, 11);
  }
  await reopened.stop();
  await server.stop();
}
for (const ruleset of ["Cairn", "Fate Core"]) {
  const server = createTableServer({ ruleset });
  assert.throws(() => createBlank(server.agent, "Manual", player), /no blank sheet/);
  await assert.rejects(awardXP(server.agent, 10, "GM"), /no experience points/);
  await server.stop();
}
const variant = { data: { ruleset: "starforged", supply: { value: 2 } } };
assert.equal(partySummaryFor(variant)(variant.data).ironsworn.supply, 2);
console.log("CAMPAIGN_HOOKS_OK");
