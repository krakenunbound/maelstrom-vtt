// A Kraken pack made off the backend's thread (packs.makePack): a big book's
// pictures are hundreds of megabytes, copied here while the table plays on.
const { parentPort, workerData } = require("worker_threads");
const { readModule } = require("./importers/fgModule.cjs");
const { describe } = require("./books.cjs");
const { makePack } = require("./packs.cjs");
try {
  // A Foundry module (its folder in Foundry's Data/modules, or its zip): importers/foundryModule.cjs.
  if (workerData.foundry) {
    const { makeFoundryPack } = require("./importers/foundryModule.cjs");
    const made = makeFoundryPack(workerData.foundry, { folder: workerData.folder, onProgress: (progress) => parentPort.postMessage({ progress }) });
    parentPort.postMessage({ ok: true, made });
    return;
  }
  const made = makePack(workerData.file, { read: (file) => readModule(file), describe, folder: workerData.folder, onProgress: (progress) => parentPort.postMessage({ progress }) });
  parentPort.postMessage({ ok: true, made });
} catch (error) {
  parentPort.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
}
