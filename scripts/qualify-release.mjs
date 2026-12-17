// Single-Operation Release Qualification Runner for Maelstrom VTT.
// Runs the full qualification suite (default: desktop + build), audits production bundle budgets,
// compares metrics against docs/release-qualification/baseline.json, and writes consolidated
// report.json, report.md, and report.html under docs/release-qualification/latest/.
//
// Usage:
//   npm run qualify                         (full release-candidate qualification with live Electron UI)
//   npm run qualify:fast                    (skip Electron desktop UI for fast dev/CI pass)
//   npm run qualify:baseline                (run full qualification and update baseline.json if QUALIFIED)
//   node scripts/qualify-release.mjs --from-results <results.json> [--update-baseline]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectBundleMetrics, collectEnvironment, generateQualificationReport, verifyQualificationArtifact } from "./lib/release-qualification.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
const fast = args.includes("--fast");
const updateBaseline = args.includes("--update-baseline");
const verifyCurrent = args.includes("--verify-current");
const fromIdx = args.indexOf("--from-results");
const fromResults = fromIdx >= 0 ? args[fromIdx + 1] : "";

const outRoot = path.join(root, "docs", "release-qualification");
const mode = fast ? "fast" : "desktop";
// Keep fast headless reports separate from full desktop qualification reports (audit Q01).
const latestDir = path.join(outRoot, fast ? "latest-fast" : "latest");
const baselineFile = path.join(outRoot, "baseline.json");

if (verifyCurrent) {
  const jsonPath = path.join(latestDir, "report.json");
  if (!existsSync(jsonPath)) {
    console.error(`Qualification verification FAILED: missing ${jsonPath}`);
    process.exit(1);
  }
  const savedReport = JSON.parse(readFileSync(jsonPath, "utf8"));
  const check = verifyQualificationArtifact(savedReport, collectEnvironment(root), { requiredMode: mode });
  if (!check.ok) {
    console.error("Qualification verification FAILED:");
    for (const err of check.errors) console.error("  -", err);
    process.exit(1);
  }
  console.log(`Qualification verification OK: ${savedReport.env.version} (${savedReport.env.gitCommit}, mode=${savedReport.mode})`);
  process.exit(0);
}

mkdirSync(latestDir, { recursive: true });

let results = [];
let logsFolder = "";

if (fromResults) {
  results = JSON.parse(readFileSync(fromResults, "utf8"));
  logsFolder = path.dirname(path.resolve(fromResults));
} else {
  logsFolder = mkdtempSync(path.join(tmpdir(), "mvtt-qualify-"));
  const cmdArgs = ["scripts/check-project.mjs", "--out", logsFolder];
  if (!fast) cmdArgs.push("--desktop");
  const child = spawnSync(process.execPath, cmdArgs, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
  });
  const resultsFile = path.join(logsFolder, "results.json");
  if (!existsSync(resultsFile)) {
    console.error("Qualification aborted: check-project.mjs did not produce results.json");
    process.exit(child.status || 1);
  }
  results = JSON.parse(readFileSync(resultsFile, "utf8"));
}

const env = collectEnvironment(root);
const bundle = collectBundleMetrics(root);
const baseline = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, "utf8")) : null;
const built = generateQualificationReport({ results, env, bundle, baseline, logsFolder, mode });

const jsonPath = path.join(latestDir, "report.json");
const mdPath = path.join(latestDir, "report.md");
const htmlPath = path.join(latestDir, "report.html");
writeFileSync(jsonPath, JSON.stringify(built.json, null, 2));
writeFileSync(mdPath, built.markdown);
writeFileSync(htmlPath, built.html);

if (updateBaseline && built.json.verdict === "QUALIFIED") {
  const { results: _fullResults, categories: _fullCats, ...slim } = built.json;
  const slimBaseline = {
    ...slim,
    categories: built.json.categories.map(({ id, title, status, passed, failed, total, durationMs }) => ({ id, title, status, passed, failed, total, durationMs })),
  };
  writeFileSync(baselineFile, JSON.stringify(slimBaseline, null, 2));
  console.log("Updated baseline:", baselineFile);
}

console.log("");
console.log(`=== RELEASE QUALIFICATION VERDICT: ${built.json.verdict} (${built.json.totals.passed}/${built.json.totals.total}) ===`);
console.log("  Markdown:", mdPath);
console.log("  HTML:    ", htmlPath);
console.log("  JSON:    ", jsonPath);
if (built.json.comparison?.warnings?.length) {
  for (const w of built.json.comparison.warnings) console.log("  WARNING:", w);
}
if (built.json.verdict !== "QUALIFIED") {
  for (const b of built.json.comparison?.blockers ?? []) console.error("  BLOCKER:", b);
  process.exit(1);
}
