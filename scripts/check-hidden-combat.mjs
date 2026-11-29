// Creatures hidden from the players stay hidden in the fight (electron/combat.cjs): a player cannot target one,
// one by one or by an area; an effect aimed at one does not name it to a player; Turn Undead's lines about one
// go to the GM alone (AD&D 2E).
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const GM = { role: "dm", name: "GM" };
const ann = { role: "player", name: "Ann" };
const done = [];

// 5E: targeting and an aimed effect.
{
  const server = createTableServer({ ruleset: "D&D 5E" });
  await server.listen({ port: 0, password: "" });
  try {
    const agent = server.agent;
    const combat = agent.combat;
    const hero = agent.records.create({ type: "character", name: "Hero", owner: "Ann", visibility: "owner", data: { hp: { total: 20, wounds: 0 }, ac: { total: 14 } } }, agent.seat);
    await combat.add({ recordId: hero.id }, GM);
    await combat.add({ name: "Goblin", hp: 7, faction: "foe" }, GM);
    await combat.add({ name: "Lurker", hp: 30, faction: "foe", hidden: true }, GM);
    const byName = (name) => combat.entries().find((entry) => entry.name === name);
    let refused = "";
    try {
      combat.target(byName("Hero").id, byName("Lurker").id, true, ann);
    } catch (error) {
      refused = error.message;
    }
    assert(refused && !byName("Hero").targets.includes(byName("Lurker").id), "a player cannot target a hidden creature");
    const named = combat.targetArea(byName("Hero").id, { x: 0, y: 0, radius: 99999 }, ann, () => ({ x: 0, y: 0 }));
    assert(named.join() === "Goblin" && !byName("Hero").targets.includes(byName("Lurker").id), `a player's area misses the hidden: ${named}`);
    assert(combat.targetArea(byName("Hero").id, { x: 0, y: 0, radius: 99999 }, GM, () => ({ x: 0, y: 0 })).includes("Lurker"), "the GM's reaches it");
    combat.addEffect(byName("Hero").id, { label: "Marked", targets: [byName("Lurker").id, byName("Goblin").id] }, GM);
    const shown = combat.viewFor(ann).entries.find((entry) => entry.name === "Hero").effects.find((effect) => /^Marked/.test(effect.label));
    assert(shown && !/Lurker/.test(shown.label) && /Goblin/.test(shown.label), `an aimed effect does not name the hidden to a player: ${shown?.label}`);
    assert(/Lurker/.test(combat.viewFor(GM).entries.find((entry) => entry.name === "Hero").effects.find((effect) => /^Marked/.test(effect.label)).label), "the GM sees whom it is aimed at");
    done.push("targeting and aimed effects");
  } finally {
    await server.stop();
  }
}

// AD&D 2E: Turn Undead.
{
  const server = createTableServer({ ruleset: "AD&D 2E" });
  await server.listen({ port: 0, password: "" });
  try {
    const agent = server.agent;
    const combat = agent.combat;
    await combat.add({ name: "Priest", hp: 20, faction: "friend" }, GM);
    await combat.add({ name: "Skeleton", hp: 6, faction: "foe" }, GM);
    await combat.add({ name: "Zombie", hp: 12, faction: "foe", hidden: true }, GM);
    const byName = (name) => combat.entries().find((entry) => entry.name === name);
    const before = agent.chatLog(400).length;
    await combat.turnUndead(byName("Priest").id, null, [byName("Skeleton").id, byName("Zombie").id], GM, { level: 9, roll: 20, count: 12 });
    const lines = agent.chatLog(400).slice(before).filter((line) => /^\[TURN UNDEAD\]/.test(line.text ?? ""));
    const open = lines.filter((line) => !line.secret).map((line) => line.text).join("\n");
    const secret = lines.filter((line) => line.secret).map((line) => line.text).join("\n");
    assert(/Skeleton/.test(open) && !/Zombie/.test(open), `the table's line leaves out the hidden: ${open}`);
    assert(/Zombie/.test(secret), `the GM's line has it: ${secret}`);
    done.push("Turn Undead");
  } finally {
    await server.stop();
  }
}
console.log(`HIDDEN_COMBAT_OK ${done.join("; ")}`);
