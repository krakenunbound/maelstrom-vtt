// Packages @maelstrom/kpack-tools into a completely standalone, clean-room artifact
// with ONLY two runtime dependencies (fflate, @xmldom/xmldom) and zero Electron/sharp imports.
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

function copyDir(src, relDest) {
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.posix.join(relDest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.isFile()) copyFile(s, d);
  }
}

// Package root files
copyFile(path.join(here, "package.json"), "package.json");
copyFile(path.join(here, "index.cjs"), "index.cjs");
copyFile(path.join(here, "cli.cjs"), "cli.cjs");

// Single-source pure runtime modules (zero Electron, zero sharp, zero campaign stores)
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

copyFile(path.join(repoRoot, "shared", "packs", "organize.mjs"), "runtime/shared/packs/organize.mjs");
copyFile(path.join(repoRoot, "shared", "text", "formatted.mjs"), "runtime/shared/text/formatted.mjs");
copyDir(path.join(repoRoot, "shared", "packgame"), "runtime/shared/packgame");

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
const zipBytes = zipSync(ordered, { level: 6 });
const zipFile = path.join(distRoot, `kpack-tools-${pkg.version}.zip`);
fs.writeFileSync(zipFile, zipBytes);
const sha = crypto.createHash("sha256").update(zipBytes).digest("hex");
fs.writeFileSync(`${zipFile}.sha256`, `${sha}  ${path.basename(zipFile)}\n`);

console.log(JSON.stringify({ ok: true, version: pkg.version, stageDir, zipFile, sha256: sha, files: Object.keys(ordered).length }, null, 2));
