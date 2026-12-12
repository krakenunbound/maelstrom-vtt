// Keep shelf and art objects alive, as the backend does between campaigns.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { createTableServer } from "../electron/tableServer.cjs";
import library from "../electron/library.cjs";

const listeners = new Set();
const art = { onChanged(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
} };
let lookups = 0;
const book = { id: "test-book", title: "Test", name: "test" };
function open(file) {
  const books = {
    info() { lookups++; return null; },
    file: () => file,
    list: () => [book],
  };
  return createTableServer({ art, books, saved: { books: { active: [book.id] } } });
}
const first = open("one.kpack");
const second = open("two.kpack");
assert.equal(listeners.size, 2);
await first.stop();
assert.equal(library.resolved("test"), "two.kpack", "the second table still owns the shelf");
await second.stop();
const initial = lookups;
await wait(400);
console.log({ artListeners: listeners.size, lateLookups: lookups - initial, shelf: library.resolved("test") });
assert.equal(listeners.size, 0, "art callbacks retained an old table");
assert.equal(lookups, initial, "continued loading books after shutdown");
assert.equal(library.resolved("test"), "test", "shelf resolver retained an old table");
