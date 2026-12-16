// A Kraken pack made off the backend's thread via the shared Stage 5B @maelstrom/kpack-tools
// pipeline: staged compilation, data.scene v1 projection, provenance digests, skip-unchanged
// deduplication, and strict verification before atomic promotion into Documents/Maelstrom VTT/Packs.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { parentPort, workerData, threadId } = require("worker_threads");
const tools = require("../packages/kpack-tools/index.cjs");
const packs = require("./packs.cjs");

function findUnchangedExisting(folder, sourceDigest, adapterVersion) {
  if (!fs.existsSync(folder)) return null;
  const walk = (dir, depth = 0) => {
    if (depth > 2) return null;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const hit = walk(full, depth + 1);
        if (hit) return hit;
      } else if (/\.kpack$/i.test(entry.name)) {
        try {
          const m = packs.readManifest(full);
          const f = m?.from;
          if (
            f &&
            f.sourceDigest === sourceDigest &&
            f.converterVersion === tools.VERSION &&
            f.adapterVersion === adapterVersion &&
            f.contractVersion === tools.CONTRACT_VERSION
          ) {
            return { file: full, manifest: m };
          }
        } catch {
          /* ignore unreadable candidate */
        }
      }
    }
    return null;
  };
  return walk(folder, 0);
}

try {
  const source = workerData.foundry || workerData.file;
  const destRoot = workerData.folder;
  const info = tools.inspect(source);
  const adapterVersion =
    info.kind === "foundry-module"
      ? tools.ADAPTER_VERSIONS.foundry
      : info.kind === "fg-module" || info.kind === "fg-module-folder"
        ? tools.ADAPTER_VERSIONS.fg
        : tools.ADAPTER_VERSIONS.kpack;

  // Skip-unchanged deduplication (unless forced): if an existing verified pack matches the exact
  // source digest + converter/adapter/contract versions, skip redundant recompilation.
  if (!workerData.force && info.sourceDigest) {
    const unchanged = findUnchangedExisting(destRoot, info.sourceDigest, adapterVersion);
    if (unchanged) {
      const check = tools.verify(unchanged.file);
      if (check.ok) {
        parentPort.postMessage({
          ok: true,
          made: {
            skipped: true,
            status: check.status,
            file: unchanged.file,
            name: unchanged.manifest.name,
            title: unchanged.manifest.title,
            ruleset: unchanged.manifest.ruleset,
            records: check.records,
            navigation: check.navigation,
            verification: check,
          },
        });
        return;
      }
    }
  }

  // Transactional staging: compile & verify into an isolated temp folder so a Blocked or failed
  // run never overwrites a previously installed good pack.
  const uniq = `${process.pid}-${threadId}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const stageDir = path.join(destRoot, `.staging-${uniq}`);
  fs.mkdirSync(stageDir, { recursive: true });
  try {
    const compiled = tools.compile(source, {
      outDir: stageDir,
      projectScene: true,
      onProgress: (progress) => parentPort.postMessage({ progress }),
    });
    if (!compiled.ok || compiled.status === "Blocked") {
      const reason = compiled.verification?.errors?.[0] || "Pack failed Stage 5B verification (Blocked).";
      parentPort.postMessage({ ok: false, error: reason, verification: compiled.verification ?? null, name: compiled.name, title: compiled.title, ruleset: compiled.ruleset });
      return;
    }
    const targetDir = packs.gameFolder(destRoot, compiled.ruleset || "Any");
    fs.mkdirSync(targetDir, { recursive: true });
    const finalFile = path.join(targetDir, path.basename(compiled.file));
    const partFile = `${finalFile}.${uniq}.part`;
    fs.copyFileSync(compiled.file, partFile);
    fs.renameSync(partFile, finalFile);
    const flat = path.join(destRoot, path.basename(finalFile));
    if (flat !== finalFile && fs.existsSync(flat)) fs.rmSync(flat, { force: true });

    parentPort.postMessage({
      ok: true,
      made: {
        ...compiled,
        file: finalFile,
        skipped: false,
      },
    });
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
} catch (error) {
  parentPort.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
}
