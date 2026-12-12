import assert from "node:assert/strict";
import { createItemReceipts } from "../electron/table/itemReceipts.cjs";
import { createItemUses, itemKey } from "../src/session/itemUses.ts";

const scout = { role: "player", name: "Scout", accountToken: "test-device" };
const cache = createItemReceipts(2);
const id = "c".repeat(32);
const commit = cache.start(scout, id);
assert(commit);
assert.equal(cache.start(scout, id), null, "duplicate delivery before completion");
assert.deepEqual(cache.confirmed(scout, [id]), []);
commit();
assert.deepEqual(cache.confirmed({ ...scout, name: "SCOUT" }, [id]), [id]);
assert.equal(cache.start(scout, id), null, "duplicate delivery after completion");
for (const change of [{ role: "dm" }, { name: "Visitor" }, { accountToken: "other-device" }]) {
  assert.deepEqual(cache.confirmed({ ...scout, ...change }, [id]), []);
}
for (const invalid of [false, null, [], {}, "abc", "x".repeat(32), "0".repeat(10000)]) {
  assert.equal(cache.start(scout, invalid), null);
  assert.deepEqual(cache.confirmed(scout, [invalid]), []);
}
assert.deepEqual(cache.confirmed(scout, Array(40).fill(id)).length, 32);
cache.start(scout, "a".repeat(32))();
cache.start(scout, "b".repeat(32))();
assert.deepEqual(cache.confirmed(scout, [id]), [], "old receipts age out");
assert.deepEqual(createItemReceipts().confirmed(scout, [id]), [], "nothing crosses into another table");

const errors = [];
let pending;
const uses = createItemUses(keys => { pending = keys; }, text => errors.push(text));
const interrupted = [];
const defer = receipt => new Promise((resolve, reject) => interrupted.push({ receipt, resolve, reject }));
const first = uses.send("hero", "potion", "First potion", defer);
assert(pending.has(itemKey("hero", "potion")));
await assert.rejects(uses.send("hero", "potion", "First potion", defer), /Still waiting/);
assert.equal(interrupted.length, 1);
const second = uses.send("ally", "potion", "Other potion", defer);
assert.equal(interrupted.length, 2, "two characters can use their own items");
assert.notEqual(interrupted[0].receipt, interrupted[1].receipt);
uses.clear(true);
assert.equal(pending.size, 0);
assert.deepEqual(uses.checks(), interrupted.map(use => use.receipt));
const outcome = uses.resume([interrupted[0].receipt]);
assert(outcome.uncertain);
assert.match(outcome.text, /confirmed.*First potion.*Could not confirm.*Other potion/);
assert.equal(uses.resume([]), null);
const next = uses.send("hero", "potion", "Next potion", defer);
interrupted[0].reject(new Error("dropped"));
interrupted[1].reject(new Error("dropped"));
await Promise.all([first, second].map(p => assert.rejects(p, /dropped/)));
assert(pending.has(itemKey("hero", "potion")), "old callbacks cannot unlock a later use");
assert.equal(errors.length, 1);
interrupted[2].resolve({ left: 2 });
assert.deepEqual(await next, { left: 2 });
assert.equal(pending.size, 0);
await assert.rejects(uses.send("hero", "item", "Item", async () => { throw new Error("Refused"); }), /Refused/);
assert.equal(errors.at(-1), "Refused");
assert.equal(pending.size, 0);
const unconfirmed = uses.send("hero", "item", "Item", defer);
uses.clear(true);
assert(uses.resume(undefined).uncertain, "an older host cannot confirm delivery");
interrupted[3].reject(new Error("dropped"));
await assert.rejects(unconfirmed);
uses.clear();
assert.deepEqual(uses.checks(), []);
console.log("ok pending item locks, private bounded receipts, duplicate delivery, interrupted uses and old hosts");
