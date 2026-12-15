"use strict";
// A read-only LevelDB reader, enough for Foundry VTT's compendium packs (v11+ keep each pack as a LevelDB
// folder): every live key and value, from the table files (.ldb/.sst, Snappy or plain blocks) and the
// write-ahead log (.log), the newest write of a key winning and deletions honoured. No native module, so
// Maelstrom reads a pack the same on Windows and Linux, and never writes to it.
const fs = require("node:fs");
const path = require("node:path");

// --- Snappy (raw block format) ----------------------------------------------------------------------
const MAX_SNAPPY_BYTES = 64 * 1024 * 1024;

function snappy(src) {
  let pos = 0;
  let length = 0;
  for (let shift = 0; ; shift += 7) {
    if (pos >= src.length || shift > 35) throw new Error("Truncated or invalid Snappy varint length.");
    const b = src[pos++];
    length += (b & 0x7f) * 2 ** shift;
    if (length > MAX_SNAPPY_BYTES) throw new Error("Snappy block exceeds safety size limit.");
    if (b < 0x80) break;
  }
  const out = Buffer.alloc(length);
  let o = 0;
  while (pos < src.length) {
    const tag = src[pos++];
    const kind = tag & 3;
    if (kind === 0) {
      let len = tag >> 2;
      if (len >= 60) {
        const bytes = len - 59;
        if (pos + bytes > src.length) throw new Error("Truncated Snappy literal length.");
        len = 0;
        for (let i = 0; i < bytes; i++) len += src[pos++] * 2 ** (8 * i);
      }
      len += 1;
      if (pos + len > src.length || o + len > out.length) throw new Error("Snappy literal out of bounds.");
      src.copy(out, o, pos, pos + len);
      pos += len;
      o += len;
      continue;
    }
    let len;
    let offset;
    if (kind === 1) {
      if (pos >= src.length) throw new Error("Truncated Snappy copy-1.");
      len = ((tag >> 2) & 7) + 4;
      offset = ((tag >> 5) << 8) | src[pos++];
    } else if (kind === 2) {
      if (pos + 2 > src.length) throw new Error("Truncated Snappy copy-2.");
      len = (tag >> 2) + 1;
      offset = src[pos] | (src[pos + 1] << 8);
      pos += 2;
    } else {
      if (pos + 4 > src.length) throw new Error("Truncated Snappy copy-4.");
      len = (tag >> 2) + 1;
      offset = src.readUInt32LE(pos);
      pos += 4;
    }
    if (offset <= 0 || offset > o || o + len > out.length) throw new Error("Invalid Snappy back-reference.");
    for (let i = 0; i < len; i++, o++) out[o] = out[o - offset];
  }
  return out;
}

function varint(buf, at) {
  let value = 0;
  let shift = 0;
  let pos = at;
  for (;;) {
    if (pos >= buf.length || shift > 56) throw new Error("Truncated or overflowing LevelDB varint.");
    const b = buf[pos++];
    value += (b & 0x7f) * 2 ** shift;
    if (b < 0x80) break;
    shift += 7;
  }
  return [value, pos];
}

// --- Table files ------------------------------------------------------------------------------------
function readBlock(file, offset, size) {
  if (offset < 0 || size < 0 || offset + size + 1 > file.length) throw new Error("LevelDB block out of bounds.");
  const raw = file.subarray(offset, offset + size);
  const type = file[offset + size];
  return type === 1 ? snappy(raw) : Buffer.from(raw);
}
// A block's entries: [key, value], keys rebuilt from their shared prefixes.
function blockEntries(block) {
  if (block.length < 4) return [];
  const restarts = block.readUInt32LE(block.length - 4);
  const end = block.length - 4 - restarts * 4;
  if (end < 0) return [];
  const out = [];
  let pos = 0;
  let last = Buffer.alloc(0);
  while (pos < end) {
    let shared;
    let unshared;
    let valueLength;
    [shared, pos] = varint(block, pos);
    [unshared, pos] = varint(block, pos);
    [valueLength, pos] = varint(block, pos);
    if (shared > last.length || pos + unshared + valueLength > end) break;
    const key = Buffer.concat([last.subarray(0, shared), block.subarray(pos, pos + unshared)]);
    pos += unshared;
    out.push([key, block.subarray(pos, pos + valueLength)]);
    pos += valueLength;
    last = key;
  }
  return out;
}
function handle(buf, at) {
  let offset;
  let size;
  let pos = at;
  [offset, pos] = varint(buf, pos);
  [size, pos] = varint(buf, pos);
  return [offset, size, pos];
}
// Every entry of a table: { key (user key), seq, type (1 put, 0 delete), value }.
function readTable(file) {
  if (file.length < 48) return [];
  const footer = file.subarray(file.length - 48);
  let pos = 0;
  let metaOffset;
  [metaOffset, , pos] = handle(footer, pos);
  void metaOffset;
  const [indexOffset, indexSize] = handle(footer, pos);
  const out = [];
  for (const [, value] of blockEntries(readBlock(file, indexOffset, indexSize))) {
    const [offset, size] = handle(value, 0);
    for (const [ikey, v] of blockEntries(readBlock(file, offset, size))) {
      if (ikey.length < 8) continue;
      const trailer = ikey.readBigUInt64LE(ikey.length - 8);
      out.push({ key: ikey.subarray(0, ikey.length - 8).toString("utf8"), seq: Number(trailer >> 8n), type: Number(trailer & 0xffn), value: v });
    }
  }
  return out;
}

// --- The write-ahead log ----------------------------------------------------------------------------
function readLog(file) {
  // 32 KB blocks of records: checksum (4), length (2), type (1: full, 2 first, 3 middle, 4 last), data.
  const batches = [];
  let pending = [];
  for (let block = 0; block < file.length; block += 32768) {
    let pos = block;
    const end = Math.min(block + 32768, file.length);
    while (pos + 7 <= end) {
      const length = file.readUInt16LE(pos + 4);
      const type = file[pos + 6];
      if (type === 0 && length === 0) break; // padding
      if (pos + 7 + length > end) break; // truncated tail record
      const data = file.subarray(pos + 7, pos + 7 + length);
      pos += 7 + length;
      if (type === 1) batches.push(Buffer.from(data));
      else if (type === 2) pending = [data];
      else if (type === 3) pending.push(data);
      else if (type === 4) {
        pending.push(data);
        batches.push(Buffer.concat(pending));
        pending = [];
      }
    }
  }
  const out = [];
  for (const batch of batches) {
    if (batch.length < 12) continue;
    let seq = Number(batch.readBigUInt64LE(0));
    const count = batch.readUInt32LE(8);
    let pos = 12;
    try {
      for (let i = 0; i < count && pos < batch.length; i++, seq++) {
        const type = batch[pos++];
        let len;
        [len, pos] = varint(batch, pos);
        if (pos + len > batch.length) break;
        const key = batch.subarray(pos, pos + len).toString("utf8");
        pos += len;
        let value = null;
        if (type === 1) {
          [len, pos] = varint(batch, pos);
          if (pos + len > batch.length) break;
          value = batch.subarray(pos, pos + len);
          pos += len;
        }
        out.push({ key, seq, type, value });
      }
    } catch {
      /* truncated trailing WAL batch */
    }
  }
  return out;
}

// Every live key of a LevelDB folder, with its newest value (a Buffer).
function readDatabase(folder) {
  const newest = new Map();
  const consider = (entry) => {
    const had = newest.get(entry.key);
    if (!had || entry.seq > had.seq) newest.set(entry.key, entry);
  };
  for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name);
    try {
      if (/\.(ldb|sst)$/i.test(name)) for (const entry of readTable(fs.readFileSync(file))) consider(entry);
      else if (/\.log$/i.test(name)) for (const entry of readLog(fs.readFileSync(file))) consider(entry);
    } catch {
      /* a damaged file: what the others hold is still read */
    }
  }
  const out = new Map();
  for (const [key, entry] of newest) if (entry.type === 1) out.set(key, entry.value);
  return out;
}

module.exports = { readDatabase, snappy };
