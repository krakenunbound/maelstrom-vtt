// Priority 8 Release Qualification Self-Check Gate:
// 1. Verifies 100% of checks in scripts/check-project.mjs are categorized in CHECK_CATEGORY_MAP (zero orphans).
// 2. Verifies all 10 mandatory Release Qualification pillars have non-empty automated test coverage.
// 3. Verifies report generation (JSON, Markdown, HTML), QUALIFIED vs BLOCKED verdicts, and bundle/runtime baseline regression alerts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHECK_CATEGORY_MAP, QUALIFICATION_CATEGORIES, generateQualificationReport, verifyQualificationArtifact } from "./lib/release-qualification.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const runnerSrc = readFileSync(path.join(root, "scripts", "check-project.mjs"), "utf8");

// Extract all check names registered in check-project.mjs
const discovered = new Set(["build"]);
const listMatch = runnerSrc.match(/const checks = `([\s\S]*?)`/);
assert.ok(listMatch, "could not parse checks list from check-project.mjs");
for (const name of listMatch[1].trim().split(/\s+/)) if (name) discovered.add(name);
for (const m of runnerSrc.matchAll(/run\("([a-z0-9-]+)"/g)) discovered.add(m[1]);
const desktopMatch = runnerSrc.match(/for \(const name of \[([\s\S]*?)\]\)/);
assert.ok(desktopMatch, "could not parse desktop checks list from check-project.mjs");
for (const m of desktopMatch[1].matchAll(/"([a-z0-9-]+)"/g)) discovered.add(m[1]);

const validCatIds = new Set(QUALIFICATION_CATEGORIES.map((c) => c.id));
assert.equal(QUALIFICATION_CATEGORIES.length, 10, "Release Qualification must define all 10 mandatory pillars");

const missing = [];
for (const checkName of discovered) {
  const mapped = CHECK_CATEGORY_MAP[checkName];
  if (!Array.isArray(mapped) || mapped.length === 0) {
    missing.push(checkName);
    continue;
  }
  for (const catId of mapped) {
    assert.ok(validCatIds.has(catId), `check "${checkName}" maps to unknown category "${catId}"`);
  }
}
assert.deepEqual(missing, [], `Uncategorized checks in check-project.mjs: ${missing.join(", ")}`);

// Every one of the 10 mandatory pillars must have real test coverage
for (const cat of QUALIFICATION_CATEGORIES) {
  const count = [...discovered].filter((name) => (CHECK_CATEGORY_MAP[name] ?? []).includes(cat.id)).length;
  assert.ok(count >= 1, `Qualification pillar "${cat.title}" has zero automated checks`);
}

// Synthetic green run -> QUALIFIED verdict + all 10 categories rendered in Markdown and HTML
const greenResults = [...discovered].map((name, i) => ({ name, ok: true, ms: 100 + i }));
const env = { version: "1.3.9", electronVersion: "45.2.1", nodeVersion: process.version, gitCommit: "test1234", gitBranch: "main", gitDirty: false, platform: "win32", cpu: "Test CPU", cores: 8, ramGb: 32 };
const bundle = { present: true, totalJsBytes: 1_500_000, totalJsGzipBytes: 500_000, totalCssBytes: 120_000, largestJs: { name: "tabletop.js", bytes: 900_000, gzipBytes: 300_000 }, chunks: 40 };
const baseline = { generatedAt: "2026-12-14T00:00:00.000Z", mode: "desktop", env, bundle, totals: { total: greenResults.length, passed: greenResults.length, failed: 0, durationMs: 20_000 } };

const green = generateQualificationReport({ results: greenResults, env, bundle, baseline, mode: "desktop" });
assert.equal(green.json.verdict, "QUALIFIED");
assert.equal(green.json.uncategorized.length, 0);
for (const cat of QUALIFICATION_CATEGORIES) {
  assert.ok(green.markdown.includes(cat.title), `Markdown report missing pillar ${cat.title}`);
  assert.ok(green.html.includes(cat.title.replace(/&/g, "&amp;")), `HTML report missing pillar ${cat.title}`);
}

// Synthetic failing check -> BLOCKED verdict + blocker explanation
const badResults = greenResults.map((r, i) => (i === 0 ? { ...r, ok: false, error: "boom" } : r));
const blocked = generateQualificationReport({ results: badResults, env, bundle, baseline, mode: "desktop" });
assert.equal(blocked.json.verdict, "BLOCKED");
assert.ok(blocked.json.comparison.blockers.length >= 1, "failed check must produce a release blocker");
assert.ok(blocked.markdown.includes("BLOCKED (FAIL)"));

// Synthetic bundle bloat (+25% gzipped JS) -> baseline warning flagged
const bloatedBundle = { ...bundle, totalJsGzipBytes: 625_000 };
const warned = generateQualificationReport({ results: greenResults, env, bundle: bloatedBundle, baseline, mode: "desktop" });
assert.equal(warned.json.verdict, "QUALIFIED");
assert.ok(warned.json.comparison.warnings.some((w) => w.includes("grew by +25%")), "bundle bloat over 15% must trigger warning");

// Qualification evidence integrity verification (audit Q01)
assert.equal(verifyQualificationArtifact(green.json, env, { requiredMode: "desktop" }).ok, true);
assert.equal(verifyQualificationArtifact(green.json, { ...env, gitCommit: "other999" }, { requiredMode: "desktop" }).ok, false, "revision mismatch must fail");
assert.equal(verifyQualificationArtifact(green.json, env, { requiredMode: "fast" }).ok, false, "mode mismatch must fail");
assert.equal(verifyQualificationArtifact({ ...green.json, env: { ...env, gitDirty: true } }, env, { requiredMode: "desktop" }).ok, false, "dirty report must fail");

console.log(`release-qualification: PASS (${discovered.size} checks mapped across all 10 pillars, JSON/MD/HTML + regression detection verified)`);
