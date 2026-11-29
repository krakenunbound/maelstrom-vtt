// Creatures hidden from the players stay hidden in the fight (electron/combat.cjs): a player cannot target one,
// one by one or by an area; an effect aimed at one does not name it to a player; Turn Undead's lines about one
// go to the GM alone (AD&D 2E); a player's area spell burns one in it without naming it to the table.
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { SPELLS } = await import("../games/srd-5e/spells.mjs");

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

    // A player's Fireball placed over a hidden creature: the area is the area (it takes the fire), but nothing the
    // players are shown names it: no open chat line, no row on the damage card.
    const { __category, ...fireball } = SPELLS.find((item) => item.name === "Fireball");
    agent.records.create({ type: "spell", name: "Fireball", data: fireball }, agent.seat);
    const abilities = Object.fromEntries(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].map((stat) => [stat, { score: 14, bonus: 2, save: 2 }]));
    agent.records.update(hero.id, { data: { level: 5, abilities, spellcasting: { stat: "intelligence", dc: 14, attack: 6 }, slots: { l3: { max: 2, used: 0 } } } }, agent.seat);
    agent.map.setScene({ id: "room", name: "Room", width: 1000, height: 500, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" }, lights: [], tokens: [], walls: [] });
    const lurkerRecord = agent.records.create({ type: "npc", name: "Lurker", data: { hp: 30, ac: 12 } }, agent.seat);
    await combat.remove(byName("Lurker").id, GM);
    await combat.add({ recordId: lurkerRecord.id, faction: "foe", hidden: true }, GM);
    const place = (args) => callTool("kraken_token_place", args, { table: () => server });
    await place({ recordId: hero.id, col: 1, row: 1 });
    await place({ recordId: lurkerRecord.id, col: 12, row: 5 });
    const lurkerToken = agent.map.tokens().find((token) => token.recordId === lurkerRecord.id);
    combat.update(byName("Hero").id, { tokenId: agent.map.tokens().find((token) => token.recordId === hero.id).id }, GM);
    combat.update(byName("Lurker").id, { tokenId: lurkerToken.id }, GM);
    const wounded = () => combat.vitals(byName("Lurker")).wounds;
    const before = agent.chatLog(400).length;
    await agent.castWithTemplate({ recordId: hero.id }, "Fireball", { x: lurkerToken.x, y: lurkerToken.y }, ann, "Ann");
    const after = agent.chatLog(400).slice(before);
    assert(wounded() > 0, `the hidden creature in the area takes the fire: ${wounded()}`);
    const open = after.filter((line) => !line.secret).map((line) => `${line.text ?? ""} ${line.roll?.label ?? ""} ${JSON.stringify(line.roll?.apply?.targets?.filter((row) => !row.hidden) ?? [])}`).join("\n");
    assert(!/Lurker/.test(open), `nothing open names it: ${open}`);
    done.push("a player's area spell over a hidden creature");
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
