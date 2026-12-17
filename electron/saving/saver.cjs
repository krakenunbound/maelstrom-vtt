const fs = require("node:fs");
const path = require("node:path");
const campaigns = require("../campaigns.cjs");
const journal = require("./journal.cjs");
const { savePolicy, saveChoices } = require("../../shared/save-policy.mjs");

const MINUTE = 60000;
const RETRY = 30000;
const MAX_JOURNAL = 32 * 1024 * 1024;

// One saver per host. Synchronous record mutations in one action (e.g. a
// purchase) enter one fsynced transaction at the end of the current call stack.
// Deadlines for slower categories are anchored to the FIRST unsaved change.
function createSaver({ file, id, state, table, backup, notify = () => {}, warn = console.error, recoveryNotice: initialRecoveryNotice = "" }) {
  const dir = campaigns.folder(file, id);
  const log = journal.writer(dir);
  const pending = new Map();
  const since = new Map();
  let policy = savePolicy(state.saving);
  let timer, armed, queued = false, closed = false;
  let changedRecords = false, retryAt = 0, failed = "", backupError = "", recoveryNotice = String(initialRecoveryNotice || "");
  let lastCheckpoint = Date.now(), lastBackup = lastCheckpoint, needsBackup = false, backupInFlight = false;
  const lastText = new Map();
  const backupMs = () => Math.max(1000, Number(process.env.KRAKEN_BACKUP_EVERY_MS) || policy.backup * MINUTE);
  const dirty = () => pending.size > 0 || since.size > 0 || Boolean(failed);
  const hasWork = () => dirty() || log.size() > 0;
  const due = key => {
    if (!since.has(key)) return Infinity;
    if (lastText.has(key)) return Math.min(lastText.get(key) + 2500, since.get(key) + 12000);
    return since.get(key) + (policy[key] ?? 0) * MINUTE;
  };

  function schedule() {
    if (closed) return;
    let at = Infinity;
    for (const kind of since.keys()) at = Math.min(at, due(kind));
    if (hasWork()) at = Math.min(at, lastCheckpoint + policy.consolidate * MINUTE);
    if (needsBackup && backup) at = Math.min(at, lastBackup + backupMs());
    if (failed) at = retryAt;
    if (at === armed) return;
    clearTimeout(timer);
    armed = at;
    if (!Number.isFinite(at)) return;
    if (at <= Date.now()) {
      if (!queued) {
        queued = true;
        queueMicrotask(() => { queued = false; if (!closed) run(); });
      }
    } else {
      timer = setTimeout(run, at - Date.now());
    }
  }

  function fail(error) {
    failed = "Could not save campaign changes. Check free space and file access. Retrying in 30 seconds.";
    retryAt = Date.now() + RETRY;
    warn(failed, error);
    notify(failed);
    schedule();
    return false;
  }

  function snapshot(includeRecords) {
    const live = table();
    return { ...state, ...(live ? live.persisted({ includeRecords }) : {}), saving: policy, savedAt: Date.now() };
  }

  // Publication still uses the existing paired, atomic generation writer.
  // On a write error leave both the live data and the journal available.
  function checkpoint(force = false) {
    if (!force && !hasWork()) return true;
    try {
      const records = changedRecords || pending.size > 0 || force;
      const data = snapshot(records);
      const meta = campaigns.writeState(file, id, data, { records });
      state = { ...data, ...meta };
      delete state[journal.replayed];
      log.reset();
      pending.clear();
      since.clear();
      changedRecords = false;
      if (failed) notify(backupError);
      failed = "";
      lastCheckpoint = data.savedAt;
      schedule();
      return true;
    } catch (error) {
      return fail(error);
    }
  }

  function commit(now) {
    const ready = new Set([...since.keys()].filter(key => due(key) <= now));
    if (!ready.size) return;
    if (ready.has("table")) {
      ready.add("editor");
      ready.add("combat");
    }
    const rows = [];
    for (const [key, change] of pending) {
      if (ready.has(change.kind)) rows.push([key, change.row]);
    }
    const live = table();
    const fields = {};
    if (ready.has("table")) {
      // Checkpoint less urgent table data in one batch. Combat and the map
      // travel with it so a subsequent replay cannot rewind either section.
      Object.assign(fields, live?.persisted({ includeRecords: false }), { view: state.view ?? null });
    } else if (live) {
      if (ready.has("bookText")) {
        fields.bookEdits = live.saveSection("bookEdits");
        fields.bookContents = live.saveSection("bookContents");
      }
      for (const key of ["combat", "editor", "options", "books"]) {
        if (!ready.has(key)) continue;
        const section = key === "editor" ? "map" : key;
        fields[section] = live.saveSection ? live.saveSection(section) : live.persisted({ includeRecords: false })[section];
      }
    }
    if (ready.has("saving")) fields.saving = policy;
    log.append(state._gen, now, fields, rows);
    for (const [key] of rows) pending.delete(key);
    changedRecords ||= rows.length > 0;
    for (const key of ready) since.delete(key);
    state.savedAt = now;
  }

  function run() {
    if (closed) return;
    clearTimeout(timer);
    armed = undefined;
    const now = Date.now();
    try {
      if (failed || log.size() >= MAX_JOURNAL || (hasWork() && now >= lastCheckpoint + policy.consolidate * MINUTE)) {
        if (!checkpoint()) return;
      } else {
        commit(now);
      }
    } catch (error) {
      fail(error);
      return;
    }
    if (needsBackup && backup && !backupInFlight && now >= lastBackup + backupMs()) {
      lastBackup = now;
      // On an idle table forgo the scheduled copy. Include even the newest
      // pending changes before taking a backup, regardless of their priority.
      if (dirty() && !checkpoint()) return;
      const onDone = (ok) => {
        backupInFlight = false;
        if (ok) {
          needsBackup = false;
          if (backupError) notify("");
          backupError = "";
        } else {
          backupError = "Automatic backup failed. Check the campaign folder and free space.";
          notify(backupError);
        }
        if (!closed) schedule();
      };
      const result = backup(policy.retention, { sync: false });
      if (result && typeof result.then === "function") {
        backupInFlight = true;
        void result.then((ok) => onDone(Boolean(ok)), () => onDone(false));
      } else {
        onDone(Boolean(result));
      }
    }
    schedule();
  }

  function change(kind = "table", event) {
    if (closed) return false;
    if (kind === "save") return checkpoint(true);
    const now = Date.now();
    // A long idle period must not turn the very next gesture into an
    // immediate backup or a full rewrite of the record collection.
    if (!needsBackup) lastBackup = now;
    if (!hasWork()) lastCheckpoint = now;
    if (kind === "records") {
      if (!event?.record?.id) return checkpoint(true);
      const { record, before } = event;
      const previous = pending.get(record.id);
      const writingText = before && event.kind === "upsert" && ["story", "note"].includes(record.type);
      kind = event.combat ? "combat" : writingText ? "text" : "records";
      if (previous?.kind === "records") kind = "records";
      // If a permanent edit includes a deferred change, commit the matching
      // combat view and other related character changes in that transaction.
      if (previous?.kind === "combat" && kind === "records") since.set("combat", now - policy.combat * MINUTE);
      pending.set(record.id, { kind, row: event.kind === "delete" ? null : record });
    }
    if (kind === "text" || kind === "bookText") lastText.set(kind, now);
    if (!since.has(kind)) since.set(kind, now);
    needsBackup = true;
    schedule();
    return true;
  }

  function configure(input) {
    if (!input || !Object.keys(input).length) throw new Error("Choose a saving interval.");
    for (const [key, value] of Object.entries(input)) {
      if (!Object.hasOwn(saveChoices, key) || !saveChoices[key].includes(value)) throw new Error("Invalid saving option " + key);
    }
    policy = savePolicy({ ...policy, ...input });
    change("saving");
    if (!failed) run();
    if (failed) throw new Error(failed);
    return status();
  }
  function status() {
    return { playing: true, savedAt: state.savedAt ?? null, gen: state._gen ?? 0, unsaved: dirty(), saving: policy,
      error: failed || backupError, recoveryNotice, journalBytes: log.size(), pending: [...since.keys()] };
  }
  function ackRecoveryNotice() {
    recoveryNotice = "";
    notify(failed || backupError);
    return status();
  }
  function close({ force = true } = {}) {
    if (closed) return { ok: true, gen: state._gen ?? 0, recoveryPath: "", error: "" };
    const saved = checkpoint(hasWork());
    let recoveryPath = "";
    if (!saved) {
      try {
        const recovery = path.join(path.dirname(file), "recovery");
        fs.mkdirSync(recovery, { recursive: true });
        const target = path.join(recovery, id + ".json");
        fs.writeFileSync(target + ".tmp", JSON.stringify(snapshot(true)), { flush: true });
        fs.renameSync(target + ".tmp", target);
        recoveryPath = target;
      } catch (error) {
        warn("Could not write a recovery copy", error);
        notify("Could not save the campaign or write a recovery copy. Check disk space and permissions.");
      }
    } else if (needsBackup && backup && !backupInFlight && Date.now() - lastBackup >= 5 * MINUTE) {
      try { backup(policy.retention, { sync: true }); } catch { /* non-fatal on close */ }
    }
    if (saved || recoveryPath || force) dispose();
    return { ok: saved, gen: state._gen ?? 0, recoveryPath, error: failed };
  }
  function dispose() {
    closed = true;
    clearTimeout(timer);
  }
  function backupFailed() {
    backupError = "The starting backup failed. Check the campaign folder and free space.";
    notify(backupError);
    needsBackup = true;
    schedule();
  }
  return { change, checkpoint, configure, status, ackRecoveryNotice, close, dispose, backupFailed, get state() { return state; } };
}

module.exports = { createSaver };
