// Exercise the ordering seen by the renderer without relying on frame timings.
import assert from "node:assert/strict";
import { createPlayUpdates } from "../src/session/playUpdates.ts";

const maps = [], sounds = [], chat = [], lines = [], parties = [];
let current = true, busy = false, requested = 0;
let combat = { entries: [] };
const pending = [];
const flush = () => pending.splice(0).forEach(run => run());
const queue = run => busy ? pending.push(run) : run();
const receiver = createPlayUpdates({
  isCurrent: () => current,
  requestFullMap: () => requested++,
  rolling: { busy: () => busy, whenSettled: queue, whenLastRollLanded: queue, arrived() {} },
  sound: { setPlaced: value => sounds.push(value), lineArrived: line => lines.push(line.text) },
  applyMap: map => maps.push(map),
  setCombat: next => { combat = typeof next === "function" ? next(combat) : next; },
  setParty: party => parties.push(party),
  setChat: change => chat.splice(0, chat.length, ...change(chat)),
});
const token = x => ({ id: "scout", x, y: 42 });
const full = { type: "map", mapSerial: 1, sceneId: "hall", tokens: [token(1)] };
receiver.map(full);
busy = true;
receiver.map({ type: "map-change", base: 1, seq: 2, replace: [], changed: { light: "blue" } });
assert.equal(maps.length, 1, "non-movement waits for dice");
receiver.map({ type: "map-change", base: 2, seq: 3, replace: [[0, token(20)]], changed: {} });
assert.deepEqual(maps.at(-1).tokens, [token(20)]);
assert.equal(maps.at(-1).light, "blue", "the new wire state includes the deferred change");
flush();
assert.equal(maps.length, 2, "an old callback cannot rewind the token");
assert.equal(sounds.length, 2, "an old callback cannot replay map sounds");
for (let i = 0; i < 2; i++) receiver.map({ type: "map-change", base: 9, seq: 10, replace: [], changed: {} });
assert.equal(requested, 1, "a broken chain asks for one new baseline");
receiver.map({ ...full, mapSerial: 11, mapSounds: [] });
assert.equal(maps.at(-1).tokens[0].x, 1);
assert.equal(sounds.length, 2, "the GM controls their local map audio");

busy = false;
const turn = (round, hp) => ({ round, entries: [{ id: "hero", hp }] });
receiver.combat(turn(1, 12));
busy = true;
receiver.combat(turn(2, 7));
assert.equal(combat.round, 2);
assert.equal(combat.entries[0].hp, 12, "damage waits until dice land");
receiver.combat(turn(3, 5));
pending.shift()();
assert.equal(combat.entries[0].hp, 12, "the superseded result stays hidden");
flush();
assert.equal(combat.entries[0].hp, 5);
receiver.chat({ text: "[DAMAGE] 7", from: "Combat" });
receiver.chat({ text: "[TURN] Scout", from: "Combat" });
assert.deepEqual(lines, ["[TURN] Scout"]);
flush();
assert.deepEqual(lines, ["[TURN] Scout", "[DAMAGE] 7"]);
assert.deepEqual(chat.map(line => line.text), lines);

receiver.map({ ...full, mapSerial: 12 });
receiver.combat(turn(4, 1));
receiver.party({ members: ["hero"] });
receiver.chat({ from: "Combat", text: "[SAVE] old seat" });
current = false;
flush();
assert.equal(maps.length, 3);
assert.equal(combat.entries[0].hp, 5);
assert.deepEqual(parties, []);
assert.equal(lines.length, 2);
console.log("ok play updates, map deltas, resync, combat timing, chat and stale connections");
