// Deterministically deliver late worker events and simulate large tiles
// without requiring a large image or a particular decode speed.
import assert from "node:assert/strict";
import { forgetMapTiles, watchTiles } from "../src/table/mapTiles.ts";
import { readSceneImage, revokeSceneImage, sceneImageSource, sceneImageUrl } from "../src/table/sceneImages.ts";

const live = new Set();
let serial = 0;
URL.createObjectURL = () => {
  const url = "blob:" + ++serial;
  live.add(url);
  return url;
};
URL.revokeObjectURL = url => assert(live.delete(url), "URL revoked exactly once");
const workers = [];
globalThis.Worker = class {
  constructor(script) {
    assert(live.has(script));
    workers.push(this);
  }
  postMessage({ url, blob }) { this.url = url; this.blob = blob; }
  terminate() { assert(!this.stopped); this.stopped = true; }
  send(kind, size = 1000) {
    this.onmessage({ data: { kind, width: 2048, height: 2048, level: 0, scale: 0.5,
      tiles: [{ x: 0, y: 0, width: 2048, height: 2048, blob: { size } }] } });
  }
};
let current;
const watch = url => watchTiles(url, set => { current = set; });
const archive = new Uint8Array([9, 1, 2, 3, 9]);
const local = sceneImageUrl(archive.subarray(1, 4), "image/png");
archive.fill(0);
const read = await readSceneImage(local);
assert.equal(read.headers.get("content-type"), "image/png");
assert.deepEqual([...new Uint8Array(await read.arrayBuffer())], [1, 2, 3], "only the exact source view was snapshotted");
const unwatch = watch(local);
assert(workers[0].blob instanceof Blob);
assert.equal(workers[0].blob, sceneImageSource(local), "worker gets the source handle");
unwatch();
assert(workers.shift().stopped);
revokeSceneImage(local);
assert.equal(sceneImageSource(local), undefined);
assert.equal(live.size, 0);
const remote = await readSceneImage("data:image/png;base64,AQID");
assert.deepEqual([...new Uint8Array(await remote.arrayBuffer())], [1, 2, 3], "other URLs still use fetch");
const first = watch("map");
assert.equal(workers[0].blob, undefined, "worker fetches other sources itself");
const second = watch("map");
assert.equal(live.size, 0, "worker script released");
assert.equal(workers.length, 1);
const pending = workers[0];
pending.send("level");
first();
assert(!pending.stopped);
assert.equal(live.size, 1);
second();
assert(pending.stopped);
assert.equal(live.size, 0, "last viewer left before completion");
const retry = watch("map");
pending.send("level");
assert.equal(live.size, 0, "late message ignored after replacement");
const failed = workers.at(-1);
failed.send("level");
failed.onerror();
assert(current.done && !current.levels.length && failed.stopped);
assert.equal(live.size, 0);
retry();
const small = watch("small");
workers.at(-1).send("small");
assert(current.done && !current.levels.length && workers.at(-1).stopped);
small();

function finish(name, size) {
  const leave = watch(name);
  const worker = workers.at(-1);
  assert.equal(worker.url, name);
  worker.send("level", size);
  worker.send("done");
  assert(current.done && current.levels.length === 1 && worker.stopped);
  return leave;
}
const big = 30 * 1024 * 1024;
finish("A", big)();
finish("B", big)();
assert.equal(live.size, 1, "byte limit");
const count = workers.length;
watch("B")();
assert.equal(workers.length, count, "the most recent map was reused");
const evicted = watch("A");
assert.equal(workers.length, count + 1);
evicted();
forgetMapTiles();
const viewers = Array.from({ length: 6 }, (_, i) => finish("map-" + i));
assert.equal(live.size, 6, "all visible maps remain available");
for (const leave of viewers) leave();
assert.equal(live.size, 4, "map count limit");
const active = watch("map-5");
forgetMapTiles();
assert.equal(live.size, 1, "do not invalidate active tiles while leaving");
active();
assert.equal(live.size, 0);
assert(workers.every(worker => worker.stopped));
console.log("Map worker sharing, cancellation, failure, fallback, eviction and release passed.");
