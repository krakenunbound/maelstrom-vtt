// Offloads cold scheduled campaign backups (SHA-256 hashing + media copy) onto a Node worker thread
// so live WebSocket gameplay never stalls on disk I/O (audit H01).
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");

if (!isMainThread && parentPort) {
  try {
    const campaigns = require("../campaigns.cjs");
    const made = campaigns.backup(workerData.file, {
      id: workerData.id,
      reason: workerData.reason,
      retention: workerData.retention,
      also: workerData.also,
    });
    parentPort.postMessage({ ok: Boolean(made), backup: made });
  } catch (error) {
    parentPort.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

function runBackupWorker({ file, id, reason, retention, also }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    try {
      const worker = new Worker(__filename, {
        workerData: { file, id, reason, retention, also },
      });
      worker.on("message", (msg) => finish(Boolean(msg?.ok)));
      worker.on("error", () => finish(false));
      worker.on("exit", (code) => {
        if (code !== 0) finish(false);
        else finish(false);
      });
    } catch {
      finish(false);
    }
  });
}

module.exports = { runBackupWorker };
