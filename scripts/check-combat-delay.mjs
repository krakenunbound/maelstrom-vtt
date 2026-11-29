// Delay and Act now across fights and Back (electron/combat.cjs): the one cut short by Act now makes its
// end-of-turn saves; Back past Act now gives its round back; a fight's end clears who delayed or acted early,
// so the next fight's first round has everyone in it.
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const server = createTableServer({ ruleset: "D&D 5E" });
await server.listen({ port: 0, password: "" });
const GM = { role: "dm", name: "GM" };
try {
  const agent = server.agent;
  const combat = agent.combat;
  for (const [name, init] of [["Ash", 20], ["Birch", 15], ["Cedar", 10]]) await combat.add({ name, hp: 10, init, faction: "foe" }, GM);
  const byName = (name) => combat.entries().find((entry) => entry.name === name);
  for (const entry of combat.entries()) entry.initresult = entry.init;
  const said = (pattern, from = 0) => agent.chatLog(400).slice(from).some((line) => pattern.test(line.text ?? "") || pattern.test(line.roll?.label ?? ""));

  combat.setTurn(byName("Ash").id, GM);
  await combat.delay(byName("Ash").id, GM);
  assert(combat.state?.().active === byName("Birch").id || combat.viewFor(GM).active === byName("Birch").id, "Ash delays, Birch's turn");
  // Birch holds a repeated save at the end of its turn; Ash cuts in: Birch's turn is over, so it saves.
  combat.addEffect(byName("Birch").id, { label: "Held; SAVEOE: Wisdom DC 30" }, GM);
  const before = agent.chatLog(400).length;
  await combat.actNow(byName("Ash").id, GM);
  assert(said(/Held/, before) && said(/\[SAVE\]/, before), "the one cut short makes its end-of-turn save");
  assert(byName("Ash").actedRound === combat.viewFor(GM).round, "Ash has had its turn this round");
  // Back past Act now: Ash delays again, its round not spent.
  combat.previous(GM);
  assert(byName("Ash").delayed && byName("Ash").actedRound === undefined, `Back gives the round back: ${JSON.stringify({ delayed: byName("Ash").delayed, acted: byName("Ash").actedRound })}`);
  await combat.actNow(byName("Ash").id, GM);
  // Cedar delays too, and the fight ends with it still waiting.
  await combat.nextStep(GM);
  if (combat.viewFor(GM).active !== byName("Cedar").id) combat.setTurn(byName("Cedar").id, GM);
  await combat.delay(byName("Cedar").id, GM);
  Object.assign(byName("Birch"), { initrolled: true, reacted: true, inititem: "Mace" });
  combat.end(GM);
  assert(!byName("Birch").initrolled && !byName("Birch").reacted && !byName("Birch").inititem, `this fight's initiative roll and reaction go with it: ${JSON.stringify(byName("Birch"))}`);
  for (const name of ["Ash", "Cedar"]) assert(!byName(name).delayed && byName(name).actedRound === undefined && !byName(name).actingNow, `${name} starts the next fight fresh: ${JSON.stringify(byName(name))}`);
  // The next fight: round 1 comes to everyone.
  for (const entry of combat.entries()) entry.initresult = entry.init;
  const turns = [];
  combat.setTurn(byName("Ash").id, GM);
  turns.push(combat.viewFor(GM).active);
  for (let i = 0; i < 2; i += 1) {
    await combat.nextStep(GM);
    turns.push(combat.viewFor(GM).active);
  }
  assert(turns.join() === ["Ash", "Birch", "Cedar"].map((name) => byName(name).id).join(), `every one's turn in the next fight's first round: ${turns.map((id) => combat.entries().find((entry) => entry.id === id)?.name).join()}`);
  console.log("COMBAT_DELAY_OK act now ends the cut-short turn's saves, Back, a fight's end clears delay");
} finally {
  await server.stop();
}
