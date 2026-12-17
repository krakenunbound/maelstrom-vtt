// Each complete line is one transaction. A checksum covers the generation,
// sequence number, state changes and all record changes together. No journal
// entries are interpreted as object paths or executable operations.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const name = "changes.journal";
const replayed = Symbol("replayed campaign changes");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const plain = value => value !== null && typeof value === "object" && !Array.isArray(value);
function damaged() {
  throw Object.assign(
    new Error("The campaign journal is damaged or does not match its save. The files were left intact. Try a matching backup."),
    { damaged: true },
  );
}

function recover(dir, state) {
  let data;
  try {
    data = fs.readFileSync(path.join(dir, name));
  } catch (error) {
    if (error.code === "ENOENT") return state;
    throw Object.assign(error, { ioError: true });
  }
  let start = 0, sequence = 0, records;
  const base = state._gen ?? 0;
  while (start < data.length) {
    const end = data.indexOf(10, start);
    if (end === -1) break; // Power lost during the last append. Never apply a partial line.
    const bytes = data.subarray(start + 65, end);
    if (data[start + 64] !== 32 || digest(bytes) !== data.toString("ascii", start, start + 64)) damaged();
    let tx;
    try {
      tx = JSON.parse(bytes.toString("utf8"));
    } catch {
      damaged();
    }
    if (tx?.version !== 1 || !Number.isSafeInteger(tx.base) || tx.seq !== ++sequence) damaged();
    // Checkpoint published, process interrupted before journal removal.
    if (tx.base < base && sequence === 1) return state;
    if (tx.base !== base || !plain(tx.fields) || !Array.isArray(tx.rows) || !Number.isFinite(tx.at)) damaged();
    for (const [key, value] of Object.entries(tx.fields)) {
      if (!/^[a-z][A-Za-z0-9]*$/.test(key) || ["records", "constructor", "prototype"].includes(key)) damaged();
      state[key] = value;
    }
    for (const [id, row] of tx.rows) {
      if (typeof id !== "string" || !id || (row !== null && (!plain(row) || row.id !== id))) damaged();
      records ??= new Map((state.records ?? []).map(record => [record.id, record]));
      if (row === null) records.delete(id);
      else records.set(id, row);
    }
    state.savedAt = tx.at;
    start = end + 1;
  }
  if (records) state.records = [...records.values()];
  if (sequence) state[replayed] = { sequence, records: Boolean(records) };
  return state;
}

// Hosting always checkpoints a recovered journal before accepting new edits.
// Keep the last acknowledged offset so a short write or failed sync can be
// retried without appending a second copy or joining two partial lines.
function writer(dir) {
  const target = path.join(dir, name);
  let seq = 0, offset = 0;
  return {
    append(base, at, fields, rows) {
      const json = JSON.stringify({ version: 1, base: base ?? 0, seq: seq + 1, at, fields, rows });
      const line = Buffer.from(digest(json) + " " + json + "\n", "utf8");
      const handle = fs.openSync(target, "a");
      try {
        const size = fs.fstatSync(handle).size;
        if (size < offset) damaged();
        if (size > offset) fs.ftruncateSync(handle, offset);
        fs.writeFileSync(handle, line);
        fs.fsyncSync(handle);
      } finally {
        fs.closeSync(handle);
      }
      offset += line.length;
      seq++;
    },
    reset() { seq = offset = 0; },
    size: () => offset,
  };
}

module.exports = { name, replayed, recover, writer };
