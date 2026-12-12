// Many small edits on a densely walled map. Keep the full fifty undo steps.
import assert from "node:assert/strict";
import { createMapState } from "../electron/mapState.cjs";

const seat = { role: "dm" };
const map = createMapState({});
await map.ready;
const walls = Array.from({ length: 4096 }, (_, i) => ({
  id: "wall-" + i, x1: (i % 64) * 50, y1: (i >> 6) * 50,
  x2: (i % 64) * 50 + 25, y2: (i >> 6) * 50 + 25,
}));
map.setScene({ id: "town", name: "Town", width: 3500, height: 3500, walls, tokens: [], lights: [] });
const original = structuredClone(map.rawState().walls.town);
assert.equal(original.length, 4096);
const heap = () => {
  global.gc?.();
  global.gc?.();
  return process.memoryUsage().heapUsed;
};
const before = heap();
const start = performance.now();
for (let i = 0; i < 25; i++) {
  map.addLabel({ text: "Room " + i, x: 100, y: 100 + i * 25 }, seat);
  map.moveWalls([walls[127 + 128 * i].id], 10, 5, seat);
}
const editsMs = Math.round(performance.now() - start);
const extra = heap() - before;
const undoStart = performance.now();
for (let i = 24; i >= 0; i--) {
  const index = 127 + 128 * i;
  assert.equal(map.rawState().walls.town[index].x1, original[index].x1 + 10);
  map.undo(seat);
  assert.deepEqual(map.rawState().walls.town[index], original[index]);
  assert.equal(map.labels().at(-1).text, "Room " + i);
  map.undo(seat);
  assert.equal(map.labels().length, i);
}
console.log({ editsMs, undoMs: Math.round(performance.now() - undoStart), retainedHeapBytes: global.gc ? extra : null });
assert.deepEqual(map.rawState().walls.town, original);
assert.throws(() => map.undo(seat), /Nothing to undo/);
if (global.gc) assert(extra < 12 * 1024 * 1024, "undo retained a copy of unchanged walls for each edit");

// An evicted first step must not invalidate later steps that share its blocks.
const label = map.addLabel({ text: "start", x: 80, y: 120 }, seat);
for (let n = 1; n <= 52; n++) map.updateLabel(label.id, { text: String(n) }, seat);
for (let n = 51; n >= 2; n--) {
  map.undo(seat);
  assert.equal(map.labels()[0].text, String(n));
}
assert.throws(() => map.undo(seat), /Nothing to undo/);
assert.deepEqual(map.rawState().walls.town, original);
