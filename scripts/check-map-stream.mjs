// Compare reconstructed frames to full JSON snapshots, including in-place edits.
import assert from "node:assert/strict";
import { createMapStream } from "../electron/mapStream.cjs";
import { createMapReader } from "../shared/map/stream.mjs";

const view = {
  sceneId: "courtyard",
  walls: Array.from({ length: 240 }, (_, i) => ({ x1: i, y1: 0, x2: i, y2: 10 })),
  tokens: Array.from({ length: 100 }, (_, i) => ({ id: "t" + i, x: i, y: 100, hp: { total: 32 } })),
};
const stream = createMapStream();
let requests = 0;
const read = createMapReader(() => requests++);
const json = value => JSON.parse(JSON.stringify(value));
function accept(expected) {
  const message = json(stream.encode(view));
  if (expected) assert.equal(message.type, expected);
  const result = read(message);
  assert.deepEqual(result, json({ type: "map", ...view }));
  return result;
}

const first = accept("map");
view.tokens[3].hp.total--;
view.walls[5].x1++;
view.vision = [[0, 1, 2]];
accept("map-change");
assert.equal(first.tokens[3].hp.total, 32);
assert.equal(first.walls[5].x1, 5);
delete view.tokens[3].hp;
view.tokens[2] = { id: "other", x: 50 };
accept("map-change");
delete view.vision;
accept("map");
view.tokens.pop();
accept("map");
view.sceneId = "hall";
accept("map");
view.previewing = true;
accept("map");
stream.encode(view); // drop an update
assert.equal(read(json(stream.encode(view))), null);
assert.equal(read(json(stream.encode(view))), null);
assert.equal(requests, 1);
stream.reset();
accept("map");
const malformed = json(stream.encode(view));
malformed.replace.push([999, {}]);
assert.equal(read(malformed), null);
assert.equal(requests, 2);
stream.reset();
accept("map");
view.image = "X".repeat(2 * 1024 * 1024);
accept("map");
delete view.image;
accept("map");
assert.deepEqual(read({ type: "map", sceneId: null }), { type: "map", sceneId: null });
assert.equal(read(json(stream.encode(view))), null);
assert.equal(requests, 3);
console.log("MAP_STREAM_OK");
