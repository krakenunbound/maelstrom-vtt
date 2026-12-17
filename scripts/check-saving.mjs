// A real throwaway campaign and host. The child never executes its exit path.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mock } from "node:test";
import campaigns from "../electron/campaigns.cjs";
import { createTableServer } from "../electron/tableServer.cjs";
import { createSaver } from "../electron/saving/saver.cjs";
import journal from "../electron/saving/journal.cjs";

if (process.argv[2] === "--child") {
  const [file, id] = process.argv.slice(3);
  const state = campaigns.readState(file, id);
  let live;
  const saver = createSaver({ file, id, state, table: () => live });
  live = createTableServer({ saved: state, onChange: saver.change });
  const { records, seat } = live.agent;
  records.update("hero", { data: { gold: 40, potions: 2 } }, seat);
  records.update("shop", { data: { potions: 7 } }, seat);
  records.remove("old", seat);
  saver.change("table");
  await Promise.resolve();
  assert(!saver.status().error);
  assert(saver.status().unsaved);
  process.stdout.write("ready\n");
  setInterval(() => {}, 1000);
  await new Promise(() => {});
}

const root = fs.mkdtempSync(path.join(tmpdir(), "mvtt-save-"));
const file = path.join(root, "campaigns.json");
const { id } = campaigns.create(file, { name: "Recovery", ruleset: "Worldbuilding" });
const dir = campaigns.folder(file, id);
const log = path.join(dir, journal.name);
const rows = [
  { id: "hero", type: "character", name: "Rowan", data: { gold: 90, potions: 1 } },
  { id: "shop", type: "shop", name: "Supplies", data: { potions: 8 } },
  { id: "old", type: "note", name: "Old", data: {} },
];
const read = () => campaigns.readState(file, id);
campaigns.writeState(file, id, { records: rows, chat: [], map: { move: 0 } });
const run = spawn(process.execPath, [fileURLToPath(import.meta.url), "--child", file, id], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((resolve, reject) => {
  let ready = false;
  const timeout = setTimeout(() => { run.kill("SIGKILL"); reject(new Error("No journal commit")); }, 15000);
  run.stdout.on("data", data => {
    if (String(data).includes("ready")) {
      ready = true;
      run.kill("SIGKILL");
    }
  });
  run.on("error", reject);
  run.on("close", () => {
    clearTimeout(timeout);
    if (ready) resolve();
    else reject(new Error("Host exited before the crash test"));
  });
});
const transaction = fs.readFileSync(log);
assert.equal(transaction.toString().trimEnd().split("\n").length, 1);
assert.equal(read().records.length, 2);
assert.equal(read().records[0].data.gold, 40);
assert.equal(read().records[1].data.potions, 7);
assert.equal(read().map.move, 0);
const prior = campaigns.backup(file, { id, reason: "manual" });
const dup = campaigns.duplicate(file, { id });
assert.equal(campaigns.readState(file, dup.id).records[0].data.gold, 40);
fs.writeFileSync(log, transaction.subarray(0, -3));
assert.equal(read().records[0].data.gold, 90);
assert.equal(read().records[1].data.potions, 8);
const damaged = Buffer.from(transaction);
damaged[75] ^= 1;
fs.writeFileSync(log, damaged);
assert.throws(read, /damaged/);
assert.deepEqual(fs.readFileSync(log), damaged);
fs.writeFileSync(log, Buffer.concat([transaction, transaction.subarray(0, 60)]));
assert.equal(read().records[1].data.potions, 7);
campaigns.writeState(file, id, read());
assert(!fs.existsSync(log));
fs.writeFileSync(log, transaction); // interrupted cleanup of a committed generation
assert.equal(read().records.length, 2);
campaigns.writeState(file, id, { ...read(), records: rows });
campaigns.restore(file, { id, backup: prior.id });
assert.equal(read().records[0].data.gold, 40);
campaigns.writeState(file, id, read());
console.log("ok forced host termination, transaction replay, deletion, torn tail, corruption, duplicate, restore and checkpoint cleanup");

mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
const tick = ms => mock.timers.tick(ms);
const state = read();
const live = structuredClone(state.records);
let move = 0, round = 0, backups = 0;
const warnings = [];
const saver = createSaver({
  file, id, state, backup: () => ++backups, notify: message => warnings.push(message), warn() {},
  table: () => ({ persisted: ({ includeRecords }) => ({
    map: { move }, combat: { round }, ...(includeRecords ? { records: live } : {}),
  }) }),
});
const edit = (index, data, combat = false) => {
  const before = live[index];
  const record = live[index] = { ...before, data: { ...before.data, ...data } };
  saver.change("records", { kind: "upsert", before, record, combat });
};
try {
  tick(3600000);
  assert(!fs.existsSync(log));
  assert.equal(backups, 0);
  // Restart deadlines at the beginning of this sitting.
  // Defaults (shared/save-policy.mjs): combat=1 min, editor=1 min, table=2 min, text idle=2.5 s.
  saver.checkpoint(true);
  move = 1;
  saver.change("table");
  edit(0, { hp: 8 }, true);
  round = 2;
  saver.change("combat");
  tick(59999);
  assert(!fs.existsSync(log));
  tick(1);
  assert.equal(read().combat.round, 2);
  assert.equal(read().records[0].data.hp, 8);
  assert.equal(read().map.move, 0);
  move = 2;
  saver.change("table");
  tick(59999);
  assert.equal(read().map.move, 0);
  tick(1);
  assert.equal(read().map.move, 2);
  move = 3;
  saver.change("editor");
  tick(60000);
  assert.equal(read().map.move, 3);
  live.push({ id: "story", type: "story", name: "Tale", data: {} });
  edit(2, { text: "first" });
  tick(2000);
  edit(2, { text: "last" });
  tick(2499);
  assert.equal(read().records.length, 2);
  tick(1);
  assert.equal(read().records[2].data.text, "last");
  edit(0, { hp: 5 }, true);
  round = 3;
  edit(0, { gold: 21 });
  await Promise.resolve();
  assert.equal(read().combat.round, 3);
  assert.equal(read().records[0].data.gold, 21);
  assert.throws(() => saver.configure({ table: 0 }), /Invalid/);
  saver.configure({ table: 1, backup: 15, consolidate: 15 });
  assert.equal(read().saving.table, 1);
  tick(15 * 60000);
  assert(!fs.existsSync(log));
  assert(backups > 0);
  const previous = backups;
  tick(2 * 3600000);
  assert.equal(backups, previous);

  // Force a short append and disk error. The previous state must remain
  // readable and the GM must not see success until the retry is durable.
  saver.checkpoint(true);
  const write = fs.writeFileSync;
  const savedAt = saver.status().savedAt;
  tick(1000);
  try {
    fs.writeFileSync = (target, data, ...rest) => {
      if (typeof target === "number") {
        write(target, data.subarray(0, 24));
        throw Object.assign(new Error("Full"), { code: "ENOSPC" });
      }
      return write(target, data, ...rest);
    };
    edit(0, { gold: 12 });
    await Promise.resolve();
    assert(saver.status().unsaved && saver.status().error);
    assert.equal(saver.status().savedAt, savedAt);
    assert.equal(read().records[0].data.gold, 21);
    assert.equal(saver.change("save"), false);
  } finally { fs.writeFileSync = write; }
  tick(30000);
  assert.equal(read().records[0].data.gold, 12);
  assert.equal(warnings.at(-1), "");
  assert(!saver.status().unsaved);
  move = 4;
  saver.change("table");
  saver.close();
  assert.equal(read().map.move, 4);
  assert.equal(read().saving.table, 1);
  console.log("ok deferred writes, combat consistency, idle periods, deadlines, disk failure, retry and exit");
} finally {
  saver.dispose();
  mock.timers.reset();
}

// Retention is applied by the host, never by an offline manual copy.
const other = campaigns.create(file, { name: "Retention", ruleset: "Worldbuilding" });
campaigns.writeState(file, other.id, { records: [], saving: { retention: 15 } });
for (let i = 0; i < 13; i++) campaigns.backup(file, { id: other.id, reason: "hourly", retention: 15 });
campaigns.backup(file, { id: other.id, reason: "manual" });
const list = () => campaigns.backups(file, { id: other.id });
assert.equal(list().length, 14);
campaigns.backup(file, { id: other.id, reason: "play", retention: 5 });
assert.equal(list().filter(item => item.reason !== "manual").length, 5);
assert.equal(list().filter(item => item.reason === "manual").length, 1);
console.log("ok custom retention protects manual copies");
