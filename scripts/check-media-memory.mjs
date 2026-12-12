// Reading a small asset must not require copying the whole archive. The test
// uses local fixtures so it also works without an installed game library.
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { zipSync } from "fflate";
import { modulePicture, releaseModuleCaches } from "../electron/importers/fgModule.cjs";
import { readEntries } from "../electron/packs.cjs";

const dir = fs.mkdtempSync(join(tmpdir(), "mvtt-archives-"));
const files = [];
const targets = [];
// Exercise 64-bit directory and per-entry offsets with a tiny fixture.
function zip64() {
  const zip = Buffer.from(zipSync({ "art/Star.png": [Uint8Array.of(1, 3, 5), { level: 0 }] }));
  const end = zip.subarray(-22);
  const pos = end.readUInt32LE(16);
  const directory = zip.subarray(pos, -22);
  const extra = Buffer.alloc(28);
  extra.writeUInt16LE(1, 0);
  extra.writeUInt16LE(24, 2);
  extra.writeBigUInt64LE(3n, 4);
  extra.writeBigUInt64LE(3n, 12);
  directory.writeUInt16LE(extra.length, 30);
  for (const field of [20, 24, 42]) directory.writeUInt32LE(0xffffffff, field);
  const marker = Buffer.alloc(56);
  marker.writeUInt32LE(0x06064b50);
  marker.writeBigUInt64LE(44n, 4);
  marker.writeUInt16LE(45, 14);
  marker.writeBigUInt64LE(1n, 24);
  marker.writeBigUInt64LE(1n, 32);
  marker.writeBigUInt64LE(BigInt(directory.length + extra.length), 40);
  marker.writeBigUInt64LE(BigInt(pos), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50);
  locator.writeBigUInt64LE(BigInt(pos + directory.length + extra.length), 8);
  locator.writeUInt32LE(1, 16);
  end.fill(255, 12, 20);
  return Buffer.concat([zip.subarray(0, pos), directory, extra, marker, locator, end]);
}
function makeBooks() {
  const padding = new Uint8Array(8 * 1024 * 1024);
  for (let i = 0; i < 4; i++) {
    const file = join(dir, `sample-${i}.${i % 2 ? "mod" : "kpack"}`);
    const art = Buffer.alloc(16 * 1024, i + 1);
    files.push(file);
    targets.push(art);
    fs.writeFileSync(file, zipSync({
      "art/Blue Moon.webp": [art, { level: i % 2 ? 6 : 0 }],
      "tokens/Coin.png": new Uint8Array([1, 2]),
      "maps/Coin.jpg": new Uint8Array([4, 5]),
      "unused.bin": [padding, { level: 0 }],
    }));
  }
}
makeBooks();
const whole = fs.readFileSync;
const read = fs.readSync;
let wholeReads = 0, readBytes = 0;
fs.readFileSync = function (file, ...args) {
  const data = whole.call(this, file, ...args);
  if (files.includes(file)) wholeReads++;
  return data;
};
fs.readSync = function (...args) {
  const n = read.apply(this, args);
  readBytes += n;
  return n;
};
function retained() {
  global.gc?.();
  global.gc?.();
  return process.memoryUsage().arrayBuffers;
}
try {
  const before = retained();
  for (const [i, file] of files.entries()) {
    const hit = modulePicture("ART/Blue moon.WEBP", file);
    assert.deepEqual(hit.bytes, targets[i]);
    hit.bytes.fill(0);
    assert.deepEqual(modulePicture("art/blue moon.webp", file).bytes, targets[i], "caller cannot modify cached bytes");
  }
  const extra = retained() - before;
  console.log(JSON.stringify({ books: files.length, wholeReads, readBytes, retainedArrayBufferBytes: global.gc ? extra : null }));
  const file = files[0];
  for (let i = 0; i < 2; i++) {
    const similar = modulePicture("different/Blue-Moon.png", file);
    assert.equal(similar.mime, "image/webp");
    assert.deepEqual(similar.bytes, targets[0]);
  }
  assert.equal(modulePicture("Coin.webp", file), null, "ambiguous matches are not guessed");
  assert.deepEqual(modulePicture("Coin.jpg", file).bytes, Buffer.from([4, 5]));
  assert.equal(modulePicture("missing.jpg", file), null);
  fs.writeFileSync(file, zipSync({ "art/Blue Moon.webp": Uint8Array.from([7, 1, 9]) }));
  assert.deepEqual(modulePicture("art/Blue Moon.webp", file).bytes, Buffer.from([7, 1, 9]), "replaced book");
  assert.equal(wholeReads, 0);
  assert(readBytes < 1024 * 1024, `read ${readBytes} bytes for small assets`);
  if (global.gc) assert(extra < 1024 * 1024, "whole archives retained");
  fs.writeFileSync(file, zip64());
  assert.deepEqual(modulePicture("art/Star.png", file).bytes, Buffer.from([1, 3, 5]));
  const bytes = readBytes;
  releaseModuleCaches();
  assert.deepEqual(modulePicture("art/Star.png", file).bytes, Buffer.from([1, 3, 5]));
  assert(readBytes > bytes, "table exit releases picture bytes");
  const invalid = Buffer.from(zipSync({ "a.jpg": Uint8Array.of(9) }));
  invalid.writeUInt32LE(0xfffffffe, invalid.length - 10);
  fs.writeFileSync(file, invalid);
  assert.throws(() => readEntries(file, ["a.jpg"]), /bounds/);
} finally {
  fs.readFileSync = whole;
  fs.readSync = read;
  for (const file of files) fs.unlinkSync(file);
  fs.rmdirSync(dir);
}
