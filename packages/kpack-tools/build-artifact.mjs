// Packages @maelstrom/kpack-tools into a completely standalone, clean-room artifact
// with ONLY two runtime dependencies (fflate, @xmldom/xmldom) and zero Electron/sharp imports.
// Automatically crawls ALL transitive relative ESM/CJS imports under shared/ so no
// runtime import can ever be missing from the distributed artifact.
// Outputs:
//   packages/kpack-tools/dist/kpack-tools-<version>/
//   packages/kpack-tools/dist/kpack-tools-<version>.zip  (and .sha256)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");
const pkg = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
const distRoot = path.join(here, "dist");
const stageDir = path.join(distRoot, `kpack-tools-${pkg.version}`);

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

function copyFile(src, relDest) {
  const dest = path.join(stageDir, relDest);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

// Package root files
copyFile(path.join(here, "package.json"), "package.json");
copyFile(path.join(here, "index.cjs"), "index.cjs");
copyFile(path.join(here, "cli.cjs"), "cli.cjs");

// Single-source pure runtime modules under electron/ (zero Electron, zero sharp, zero campaign stores)
copyFile(path.join(repoRoot, "electron", "packs.cjs"), "runtime/packs.cjs");
for (const mod of [
  "fgSanitizer.cjs",
  "fgModule.cjs",
  "fgMaps.cjs",
  "leveldb.cjs",
  "foundryPack.cjs",
  "foundrySystems.cjs",
  "foundryModule.cjs",
  "foundryDocument.cjs",
]) {
  copyFile(path.join(repoRoot, "electron", "importers", mod), `runtime/importers/${mod}`);
}

// Crawl all seed files under shared/ and transitively bundle every relative import/export/require under shared/
const sharedRoot = path.join(repoRoot, "shared");
const queue = [
  path.join(sharedRoot, "packs", "organize.mjs"),
  path.join(sharedRoot, "text", "formatted.mjs"),
  ...fs.readdirSync(path.join(sharedRoot, "packgame")).filter((f) => /\.(mjs|cjs|js)$/i.test(f)).map((f) => path.join(sharedRoot, "packgame", f)),
];

const visited = new Set();
const IMPORT_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)|require\(\s*["'](\.[^"']+)["']\s*\)/g;
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/[^\n]*/g, "$1");

function resolveLocal(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, `${base}.mjs`, `${base}.cjs`, `${base}.js`, path.join(base, "index.mjs"), path.join(base, "index.cjs")];
  return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) ?? null;
}

while (queue.length > 0) {
  const file = path.resolve(queue.shift());
  if (visited.has(file)) continue;
  visited.add(file);
  const relToShared = path.relative(sharedRoot, file).replaceAll("\\", "/");
  if (relToShared.startsWith("..")) {
    throw new Error(`Transitive dependency escaped shared/: ${file}`);
  }
  copyFile(file, `runtime/shared/${relToShared}`);
  const src = stripComments(fs.readFileSync(file, "utf8"));
  for (const m of src.matchAll(IMPORT_RE)) {
    const spec = m[1] || m[2] || m[3];
    if (!spec) continue;
    const resolved = resolveLocal(file, spec);
    if (!resolved) {
      throw new Error(`Unresolved relative import "${spec}" in ${file}`);
    }
    if (!visited.has(resolved)) queue.push(resolved);
  }
}

// Static sanity audit: verify zero relative runtime imports inside runtime/shared/ escape or remain missing
const verifyDir = path.join(stageDir, "runtime", "shared");
const walkVerify = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkVerify(full);
    else if (/\.(mjs|cjs|js)$/i.test(entry.name)) {
      const src = stripComments(fs.readFileSync(full, "utf8"));
      for (const m of src.matchAll(IMPORT_RE)) {
        const spec = m[1] || m[2] || m[3];
        if (!spec) continue;
        const resolved = resolveLocal(full, spec);
        if (!resolved || !resolved.startsWith(path.join(stageDir, "runtime"))) {
          throw new Error(`Broken staged import "${spec}" in ${path.relative(stageDir, full)}`);
        }
      }
    }
  }
};
walkVerify(verifyDir);

// Pack into deterministic zip artifact + SHA-256 checksum
const zipEntries = {};
const walkStage = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkStage(full);
    else {
      const rel = path.relative(stageDir, full).replaceAll("\\", "/");
      zipEntries[rel] = new Uint8Array(fs.readFileSync(full));
    }
  }
};
walkStage(stageDir);

const ordered = Object.fromEntries(Object.keys(zipEntries).sort().map((k) => [k, zipEntries[k]]));
const zipBytes = zipSync(ordered, { level: 6, mtime: new Date(Date.UTC(2020, 0, 1, 12, 0, 0)) });
const zipFile = path.join(distRoot, `kpack-tools-${pkg.version}.zip`);
fs.writeFileSync(zipFile, zipBytes);
const sha = crypto.createHash("sha256").update(zipBytes).digest("hex");
fs.writeFileSync(`${zipFile}.sha256`, `${sha}  ${path.basename(zipFile)}\n`);

console.log(JSON.stringify({ ok: true, version: pkg.version, stageDir, zipFile, sha256: sha, files: Object.keys(ordered).length, sharedBundled: visited.size }, null, 2));
