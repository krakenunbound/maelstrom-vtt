// Permanent Release Qualification Engine for Maelstrom VTT.
// Maps every automated check in check-project.mjs into the 10 mandatory Release Qualification
// categories, audits production bundle budgets, compares against the saved baseline, and renders
// consolidated JSON, Markdown, and standalone HTML release qualification reports.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";

export const QUALIFICATION_CATEGORIES = [
  { id: "functional", title: "Functional Regression", description: "Core tabletop gameplay, combat, dice, spells, books, audio, map play, and competitive feature parity." },
  { id: "performance", title: "Performance Regression", description: "12+ player scalability, 16K maps, render budgets, startup speed, and bundle size discipline." },
  { id: "memory", title: "Memory Consumption", description: "Sustained memory bounds for media, maps, undo history, tables, 3D dice, and live Electron sessions." },
  { id: "visual", title: "Visual Regression", description: "Multi-resolution layout, scaling, themes, desktop ergonomics, books, studio, and interactive UI polish." },
  { id: "multiplayer", title: "Multiplayer Synchronization", description: "Session security, map wire/stream sync, reconnect storms, Cloud Relay recovery, slow Wi-Fi, and mobile." },
  { id: "campaign", title: "Campaign Compatibility", description: "Campaign files, hooks, assets, character sheets, wizards, saving schedules, and cross-session state." },
  { id: "ruleset", title: "Ruleset Compatibility", description: "All built-in rulesets, external pack-games, universal ruleset isolation, and combat/damage scales." },
  { id: "install", title: "Installation & Upgrades", description: "Production build, desktop module architecture, folder safety, updater policy, and content packaging." },
  { id: "recovery", title: "Data Recovery", description: "Atomic saves, journal replay, SHA-256 backup verification, corrupt-backup refusal, ENOSPC, and Health Check." },
  { id: "agent", title: "Agent Tool Coverage", description: "100% parity between table/tracker/Map Studio UI actions and MCP agent tools plus release QA self-checks." },
];

// Primary category + optional secondary coverage tags for every check in scripts/check-project.mjs.
// scripts/check-release-qualification.mjs enforces that 100% of check-project.mjs entries appear here.
export const CHECK_CATEGORY_MAP = {
  // Build & Install / Architecture
  build: ["install", "performance"],
  upgrade: ["install", "recovery"],
  "desktop-modules": ["install"],
  "host-architecture": ["install"],
  content: ["install"],

  // Functional Regression
  attack: ["functional"],
  bookkeeping: ["functional"],
  cards: ["functional"],
  "cast-text": ["functional"],
  chat: ["functional"],
  "combat-delay": ["functional"],
  "combat-display": ["functional"],
  "combat-fixes": ["functional"],
  combat: ["functional"],
  effects: ["functional"],
  "game-options": ["functional"],
  "hidden-combat": ["functional"],
  krits: ["functional"],
  "map-play": ["functional"],
  modifiers: ["functional"],
  "offscene-effects": ["functional"],
  party: ["functional"],
  "play-updates": ["functional"],
  "spell-parse": ["functional"],
  "spell-uses": ["functional"],
  spells: ["functional"],
  starships: ["functional"],
  targeting: ["functional"],
  templates: ["functional"],
  "turn-timer": ["functional"],
  map: ["functional"],
  dice: ["functional"],
  "dice-rails": ["functional"],
  "first-run": ["functional"],
  "dice-chat-fg": ["functional"],
  books: ["functional"],
  "book-search": ["functional"],
  "character-owner": ["functional"],
  sound: ["functional"],
  "table-audio": ["functional"],
  "feature-parity": ["functional"],

  // Performance Regression
  "performance-scale": ["performance"],
  "performance-ui": ["performance"],

  // Memory Consumption
  "media-memory": ["memory"],
  "map-memory": ["memory"],
  "undo-memory": ["memory"],
  "table-memory": ["memory"],
  "dice-memory": ["memory"],
  "memory-ui": ["memory"],

  // Visual Regression
  "startup-ui": ["visual", "install"],
  "studio-tools": ["visual"],
  "studio-editor-polish-ui": ["visual", "functional"],
  "migrate-ui": ["visual", "campaign"],
  "book-desktop": ["visual"],
  "desktop-layout": ["visual"],
  "visual-polish-ui": ["visual"],
  "window-book-ux-ui": ["visual", "functional"],
  "feature-parity-ui": ["visual", "functional"],

  // Migration & Onboarding
  "migration-converters": ["campaign", "ruleset"],
  "campaign-migration": ["campaign", "recovery"],
  "migration-tools": ["agent", "campaign"],
  "migration-torture": ["campaign", "ruleset", "recovery"],
  "stage5b": ["campaign", "ruleset", "recovery"],

  // Multiplayer Synchronization
  "ready-check": ["multiplayer"],
  session: ["multiplayer"],
  "session-requests": ["multiplayer"],
  "session-tools": ["multiplayer"],
  "item-rejoin": ["multiplayer"],
  "item-rejoin-ui": ["multiplayer"],
  "map-stream": ["multiplayer"],
  "map-wire": ["multiplayer"],
  resilience: ["multiplayer"],
  "resilience-ui": ["multiplayer"],

  // Campaign Compatibility
  "campaign-files": ["campaign", "recovery"],
  "campaign-hooks": ["campaign"],
  "campaign-assets": ["campaign"],
  "studio-save": ["campaign"],
  saving: ["campaign", "recovery"],
  "saving-ui": ["campaign", "recovery"],
  "5e-sheet": ["campaign"],
  "5e-sheet-details": ["campaign"],
  character: ["campaign"],
  wizard: ["campaign"],
  "wizard-pages": ["campaign"],

  // Ruleset Compatibility
  adnd2e: ["ruleset"],
  astra: ["ruleset"],
  "bfrpg-spells": ["ruleset"],
  bfrpg: ["ruleset"],
  cairn: ["ruleset"],
  dnd35: ["ruleset"],
  "dnd5e-apply": ["ruleset"],
  dnd5e: ["ruleset"],
  fate: ["ruleset"],
  forged: ["ruleset"],
  ironsworn: ["ruleset"],
  mgt2: ["ruleset"],
  srd5e: ["ruleset"],
  worldbuilding: ["ruleset"],
  manifests: ["ruleset"],
  "pack-game": ["ruleset"],
  "pack-play": ["ruleset"],
  "pack-gates": ["ruleset"],
  "universal-ruleset": ["ruleset"],
  "ruleset-independence": ["ruleset"],
  "ruleset-independence-ui": ["ruleset"],
  "combat-rulesets": ["ruleset"],
  "damage-scales": ["ruleset"],
  "damage-scales-ui": ["ruleset"],

  // Data Recovery
  "disaster-recovery": ["recovery"],
  "disaster-recovery-ui": ["recovery", "visual"],

  // Agent Tool Coverage & QA
  coverage: ["agent"],
  "studio-grid": ["agent"],
  "studio-server": ["agent"],
  "studio-web": ["agent"],
  "release-qualification": ["agent"],
};

export function collectBundleMetrics(root) {
  const assetsDir = path.join(root, "dist", "assets");
  if (!existsSync(assetsDir)) return { present: false, totalJsBytes: 0, totalJsGzipBytes: 0, totalCssBytes: 0, largestJs: null, chunks: 0 };
  let totalJsBytes = 0;
  let totalJsGzipBytes = 0;
  let totalCssBytes = 0;
  let largestJs = null;
  let chunks = 0;
  for (const name of readdirSync(assetsDir)) {
    const full = path.join(assetsDir, name);
    const stat = statSync(full);
    if (!stat.isFile()) continue;
    if (name.endsWith(".js")) {
      chunks += 1;
      totalJsBytes += stat.size;
      const gzFile = `${full}.gz`;
      const gzSize = existsSync(gzFile) ? statSync(gzFile).size : gzipSync(readFileSync(full)).length;
      totalJsGzipBytes += gzSize;
      if (!largestJs || stat.size > largestJs.bytes) largestJs = { name, bytes: stat.size, gzipBytes: gzSize };
    } else if (name.endsWith(".css")) {
      totalCssBytes += stat.size;
    }
  }
  return { present: true, totalJsBytes, totalJsGzipBytes, totalCssBytes, largestJs, chunks };
}

export function collectEnvironment(root) {
  let version = "unknown";
  let electronVersion = "unknown";
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    version = String(pkg.version || "unknown");
    electronVersion = String(pkg.devDependencies?.electron || "unknown").replace(/^[\^~]/, "");
  } catch {
    /* ignore */
  }
  let gitCommit = "unknown";
  let gitCommitFull = "unknown";
  let gitBranch = "unknown";
  let gitDirty = false;
  let workingTreeFingerprint = "clean";
  try {
    gitCommit = execSync("git rev-parse --short HEAD", { cwd: root, encoding: "utf8" }).trim();
    gitCommitFull = execSync("git rev-parse HEAD", { cwd: root, encoding: "utf8" }).trim();
    gitBranch = execSync("git rev-parse --abbrev-ref HEAD", { cwd: root, encoding: "utf8" }).trim();
    const porcelain = execSync("git status --porcelain", { cwd: root, encoding: "utf8" }).trim();
    gitDirty = porcelain.length > 0;
    if (gitDirty) {
      const diff = execSync("git diff --stat", { cwd: root, encoding: "utf8" }).trim();
      workingTreeFingerprint = createHash("sha256").update(porcelain + "\n" + diff).digest("hex").slice(0, 16);
    }
  } catch {
    /* ignore */
  }
  const cpus = os.cpus() || [];
  return {
    version,
    electronVersion,
    nodeVersion: process.version,
    gitCommit,
    gitCommitFull,
    gitBranch,
    gitDirty,
    workingTreeFingerprint,
    platform: `${os.platform()} ${os.release()} (${os.arch()})`,
    cpu: cpus[0]?.model?.trim() || "unknown",
    cores: cpus.length,
    ramGb: Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10,
  };
}

export function verifyQualificationArtifact(report, currentEnv, { requiredMode = "desktop", allowDirty = false } = {}) {
  const errors = [];
  if (!report || typeof report !== "object") return { ok: false, errors: ["Missing qualification report."] };
  if (report.verdict !== "QUALIFIED") errors.push(`Report verdict is "${report.verdict || "unknown"}", not QUALIFIED.`);
  if (requiredMode && report.mode !== requiredMode) errors.push(`Report mode is "${report.mode || "unknown"}", expected "${requiredMode}".`);
  if (!allowDirty && report.env?.gitDirty) errors.push("Qualification report was generated from a dirty working tree.");
  if (!allowDirty && currentEnv?.gitDirty) errors.push("Current working tree has uncommitted changes.");
  const repRev = report.env?.gitCommitFull || report.env?.gitCommit;
  const curRev = currentEnv?.gitCommitFull || currentEnv?.gitCommit;
  if (repRev && curRev && repRev !== curRev && report.env?.gitCommit !== currentEnv?.gitCommit) {
    errors.push(`Report revision (${report.env?.gitCommit}) does not match current HEAD (${currentEnv?.gitCommit}).`);
  }
  if (report.env?.version && currentEnv?.version && report.env.version !== currentEnv.version) {
    errors.push(`Report version (${report.env.version}) does not match package.json (${currentEnv.version}).`);
  }
  return { ok: errors.length === 0, errors };
}

export function compareWithBaseline(report, baseline) {
  if (!baseline || typeof baseline !== "object") {
    return { hasBaseline: false, blockers: [], warnings: [], notes: ["No prior baseline found — this run can establish the baseline."] };
  }
  const blockers = [];
  const warnings = [];
  const notes = [];

  if (report.totals.failed > 0) {
    blockers.push(`${report.totals.failed} check(s) failed in this release candidate.`);
  }
  if (Number.isFinite(baseline.totals?.total) && report.totals.total < baseline.totals.total && report.mode === baseline.mode) {
    blockers.push(`Check coverage shrank from ${baseline.totals.total} to ${report.totals.total} checks.`);
  }
  if (baseline.bundle?.totalJsGzipBytes > 0 && report.bundle?.totalJsGzipBytes > 0) {
    const deltaPct = ((report.bundle.totalJsGzipBytes - baseline.bundle.totalJsGzipBytes) / baseline.bundle.totalJsGzipBytes) * 100;
    const rounded = Math.round(deltaPct * 10) / 10;
    notes.push(`Total JS gzipped delta vs baseline: ${rounded >= 0 ? "+" : ""}${rounded}% (${kb(report.bundle.totalJsGzipBytes)} vs ${kb(baseline.bundle.totalJsGzipBytes)}).`);
    if (deltaPct > 15) {
      warnings.push(`Total JS gzipped bundle grew by +${rounded}% over baseline (${kb(baseline.bundle.totalJsGzipBytes)} -> ${kb(report.bundle.totalJsGzipBytes)}).`);
    }
  }
  if (baseline.totals?.durationMs > 0 && report.totals.durationMs > 0 && report.mode === baseline.mode) {
    const durPct = ((report.totals.durationMs - baseline.totals.durationMs) / baseline.totals.durationMs) * 100;
    const rounded = Math.round(durPct * 10) / 10;
    notes.push(`Total suite duration vs baseline: ${rounded >= 0 ? "+" : ""}${rounded}% (${sec(report.totals.durationMs)} vs ${sec(baseline.totals.durationMs)}).`);
    if (durPct > 50 && report.totals.durationMs - baseline.totals.durationMs > 15_000) {
      warnings.push(`Suite runtime increased by +${rounded}% over baseline.`);
    }
  }
  return { hasBaseline: true, baselineCommit: baseline.env?.gitCommit || "", baselineAt: baseline.generatedAt || "", blockers, warnings, notes };
}

const kb = (bytes) => `${(Number(bytes || 0) / 1024).toFixed(1)} KB`;
const sec = (ms) => `${(Number(ms || 0) / 1000).toFixed(1)}s`;
const escHtml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function generateQualificationReport({ results = [], env = {}, bundle = {}, baseline = null, logsFolder = "", mode = "desktop" }) {
  const generatedAt = new Date().toISOString();
  // Strip local host temp directory prefixes so published reports never leak user profile paths.
  const sanitizedResults = results.map((r) => ({ ...r, log: r.log ? path.basename(String(r.log)) : "" }));
  const safeLogsFolder = logsFolder ? path.basename(String(logsFolder)) : "";
  const total = sanitizedResults.length;
  const passed = sanitizedResults.filter((r) => r.ok).length;
  const failed = total - passed;
  const durationMs = sanitizedResults.reduce((sum, r) => sum + (Number(r.ms) || 0), 0);

  const byCategory = QUALIFICATION_CATEGORIES.map((cat) => {
    const matched = sanitizedResults.filter((r) => (CHECK_CATEGORY_MAP[r.name] ?? []).includes(cat.id));
    const catPassed = matched.filter((r) => r.ok).length;
    const catFailed = matched.length - catPassed;
    const catMs = matched.reduce((sum, r) => sum + (Number(r.ms) || 0), 0);
    const status = matched.length === 0 ? "SKIPPED" : catFailed === 0 ? "PASS" : "FAIL";
    return {
      ...cat,
      status,
      passed: catPassed,
      failed: catFailed,
      total: matched.length,
      durationMs: catMs,
      checks: matched.map((r) => ({ name: r.name, ok: r.ok, ms: r.ms, log: r.log || "", error: r.error || "" })),
    };
  });

  const uncategorized = sanitizedResults.filter((r) => !(r.name in CHECK_CATEGORY_MAP)).map((r) => r.name);
  const failedChecks = sanitizedResults.filter((r) => !r.ok);
  const slowest = [...sanitizedResults].sort((a, b) => (b.ms || 0) - (a.ms || 0)).slice(0, 10);

  const report = {
    schemaVersion: 1,
    generatedAt,
    mode,
    verdict: failed === 0 && uncategorized.length === 0 ? "QUALIFIED" : "BLOCKED",
    env,
    bundle,
    logsFolder: safeLogsFolder,
    totals: { passed, failed, total, durationMs },
    uncategorized,
    categories: byCategory,
    failedChecks,
    slowest,
    results: sanitizedResults,
  };
  report.comparison = compareWithBaseline(report, baseline);
  if (report.comparison.blockers.length > 0) report.verdict = "BLOCKED";

  return {
    json: report,
    markdown: renderMarkdown(report),
    html: renderHtml(report),
  };
}

function renderMarkdown(r) {
  const lines = [];
  const badge = r.verdict === "QUALIFIED" ? "QUALIFIED (PASS)" : "BLOCKED (FAIL)";
  lines.push(`# Maelstrom VTT ${r.env.version || ""} — Release Qualification Report`);
  lines.push("");
  lines.push(`- **Verdict:** **${badge}** (${r.totals.passed}/${r.totals.total} checks passed in ${sec(r.totals.durationMs)})`);
  lines.push(`- **Mode:** \`${r.mode}\` · **Generated:** ${r.generatedAt}`);
  lines.push(`- **Revision:** \`${r.env.gitCommit || "unknown"}\` on \`${r.env.gitBranch || "unknown"}\`${r.env.gitDirty ? " (working tree dirty)" : ""}`);
  lines.push(`- **Runtime:** Electron ${r.env.electronVersion || "unknown"} · Node ${r.env.nodeVersion || "unknown"} · ${r.env.platform || ""}`);
  lines.push(`- **Hardware:** ${r.env.cpu || ""} (${r.env.cores || 0} cores, ${r.env.ramGb || 0} GB RAM)`);
  if (r.bundle?.present) {
    lines.push(`- **Bundle:** ${r.bundle.chunks} JS chunks, ${kb(r.bundle.totalJsBytes)} raw (${kb(r.bundle.totalJsGzipBytes)} gzip), ${kb(r.bundle.totalCssBytes)} CSS; largest chunk \`${r.bundle.largestJs?.name || ""}\` (${kb(r.bundle.largestJs?.gzipBytes)} gzip)`);
  }
  lines.push("");
  lines.push("## Release Qualification Matrix (10 Pillars)");
  lines.push("");
  lines.push("| Category | Status | Passed | Duration | Coverage |");
  lines.push("| --- | :---: | :---: | ---: | --- |");
  for (const cat of r.categories) {
    lines.push(`| **${cat.title}** | **${cat.status}** | ${cat.passed}/${cat.total} | ${sec(cat.durationMs)} | ${cat.description} |`);
  }
  lines.push("");
  if (r.comparison) {
    lines.push("## Baseline Comparison");
    lines.push("");
    for (const b of r.comparison.blockers) lines.push(`- **BLOCKER:** ${b}`);
    for (const w of r.comparison.warnings) lines.push(`- **WARNING:** ${w}`);
    for (const n of r.comparison.notes) lines.push(`- ${n}`);
    lines.push("");
  }
  if (r.failedChecks.length > 0) {
    lines.push("## Failed Checks");
    lines.push("");
    for (const f of r.failedChecks) {
      lines.push(`- **${f.name}** (${sec(f.ms)}): ${f.error || f.log || "failed"}`);
    }
    lines.push("");
  }
  if (r.uncategorized.length > 0) {
    lines.push(`## Uncategorized Checks`);
    lines.push("");
    lines.push(`The following checks are missing from \`CHECK_CATEGORY_MAP\`: ${r.uncategorized.join(", ")}`);
    lines.push("");
  }
  lines.push("## Slowest Checks (Top 10)");
  lines.push("");
  lines.push("| Check | Status | Duration |");
  lines.push("| --- | :---: | ---: |");
  for (const s of r.slowest) {
    lines.push(`| \`${s.name}\` | ${s.ok ? "PASS" : "FAIL"} | ${sec(s.ms)} |`);
  }
  lines.push("");
  lines.push("## Complete Check Ledger");
  lines.push("");
  lines.push("| # | Check | Primary Pillar | Status | Duration |");
  lines.push("| ---: | --- | --- | :---: | ---: |");
  r.results.forEach((item, idx) => {
    const catId = (CHECK_CATEGORY_MAP[item.name] ?? ["uncategorized"])[0];
    const catTitle = QUALIFICATION_CATEGORIES.find((c) => c.id === catId)?.title || catId;
    lines.push(`| ${idx + 1} | \`${item.name}\` | ${catTitle} | ${item.ok ? "PASS" : "FAIL"} | ${sec(item.ms)} |`);
  });
  lines.push("");
  return lines.join("\n");
}

function renderHtml(r) {
  const passColor = r.verdict === "QUALIFIED" ? "#49b675" : "#e06356";
  const cards = r.categories
    .map((cat) => {
      const pct = cat.total ? Math.round((cat.passed / cat.total) * 100) : 0;
      const cls = cat.status === "PASS" ? "ok" : cat.status === "FAIL" ? "bad" : "warn";
      return `<div class="card ${cls}">
        <div class="card-head"><strong>${escHtml(cat.title)}</strong><span class="pill ${cls}">${escHtml(cat.status)} · ${cat.passed}/${cat.total}</span></div>
        <p class="desc">${escHtml(cat.description)}</p>
        <div class="bar"><span style="width:${pct}%"></span></div>
        <small>${sec(cat.durationMs)}</small>
      </div>`;
    })
    .join("\n");
  const rows = r.results
    .map((item, idx) => {
      const cats = (CHECK_CATEGORY_MAP[item.name] ?? ["uncategorized"]).join(", ");
      return `<tr class="${item.ok ? "row-ok" : "row-bad"}"><td>${idx + 1}</td><td><code>${escHtml(item.name)}</code></td><td>${escHtml(cats)}</td><td><span class="pill ${item.ok ? "ok" : "bad"}">${item.ok ? "PASS" : "FAIL"}</span></td><td class="num">${sec(item.ms)}</td></tr>`;
    })
    .join("\n");
  const alerts = [
    ...(r.comparison?.blockers ?? []).map((b) => `<li class="alert bad"><strong>BLOCKER:</strong> ${escHtml(b)}</li>`),
    ...(r.comparison?.warnings ?? []).map((w) => `<li class="alert warn"><strong>WARNING:</strong> ${escHtml(w)}</li>`),
    ...(r.comparison?.notes ?? []).map((n) => `<li class="alert note">${escHtml(n)}</li>`),
  ].join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Maelstrom VTT ${escHtml(r.env.version)} — Release Qualification (${escHtml(r.verdict)})</title>
<style>
  :root { color-scheme: dark; --bg: #0f1217; --panel: #171b23; --line: #2a3140; --text: #ece7dc; --muted: #9aa0ad; --gold: #d2a15a; --ok: #49b675; --bad: #e06356; --warn: #e6a944; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: var(--bg); color: var(--text); padding: 28px; line-height: 1.45; }
  .wrap { max-width: 1200px; margin: 0 auto; display: grid; gap: 22px; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; padding: 20px 24px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); border-left: 6px solid ${passColor}; }
  h1 { margin: 0; font-size: 1.5rem; color: var(--gold); }
  .verdict { font-size: 1.15rem; font-weight: 700; padding: 8px 16px; border-radius: 999px; background: ${r.verdict === "QUALIFIED" ? "rgba(73,182,117,0.18)" : "rgba(224,99,86,0.22)"}; color: ${passColor}; }
  .meta { display: flex; flex-wrap: wrap; gap: 14px; font-size: 0.88rem; color: var(--muted); margin-top: 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; display: grid; gap: 8px; }
  .card.ok { border-top: 3px solid var(--ok); }
  .card.bad { border-top: 3px solid var(--bad); }
  .card.warn { border-top: 3px solid var(--warn); }
  .card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .desc { margin: 0; font-size: 0.82rem; color: var(--muted); }
  .bar { height: 6px; border-radius: 999px; background: #232834; overflow: hidden; }
  .bar span { display: block; height: 100%; background: var(--ok); }
  .card.bad .bar span { background: var(--bad); }
  .pill { font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
  .pill.ok { background: rgba(73,182,117,0.18); color: #8be0ad; }
  .pill.bad { background: rgba(224,99,86,0.24); color: #ffaba2; }
  .pill.warn { background: rgba(230,169,68,0.2); color: #f6cd82; }
  ul.alerts { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li.alert { padding: 8px 12px; border-radius: 8px; background: var(--panel); border: 1px solid var(--line); font-size: 0.88rem; }
  li.alert.bad { border-left: 4px solid var(--bad); }
  li.alert.warn { border-left: 4px solid var(--warn); }
  li.alert.note { border-left: 4px solid var(--gold); color: var(--muted); }
  table { width: 100%; border-collapse: collapse; background: var(--panel); border-radius: 12px; overflow: hidden; border: 1px solid var(--line); font-size: 0.88rem; }
  th, td { padding: 8px 12px; border-bottom: 1px solid var(--line); text-align: left; }
  th { background: #1d222d; color: var(--gold); }
  td.num, th.num { text-align: right; }
  tr.row-bad { background: rgba(224,99,86,0.1); }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>Maelstrom VTT ${escHtml(r.env.version)} — Release Qualification Report</h1>
      <div class="meta">
        <span>Commit: <code>${escHtml(r.env.gitCommit)}</code> (${escHtml(r.env.gitBranch)})</span>
        <span>Electron ${escHtml(r.env.electronVersion)} · Node ${escHtml(r.env.nodeVersion)}</span>
        <span>${escHtml(r.env.platform)}</span>
        <span>${r.totals.passed}/${r.totals.total} passed in ${sec(r.totals.durationMs)}</span>
        ${r.bundle?.present ? `<span>Bundle: ${kb(r.bundle.totalJsGzipBytes)} JS gzip (${r.bundle.chunks} chunks)</span>` : ""}
      </div>
    </div>
    <div class="verdict">${escHtml(r.verdict)}</div>
  </header>
  ${alerts ? `<ul class="alerts">${alerts}</ul>` : ""}
  <section class="grid">${cards}</section>
  <section>
    <h2>Complete Check Ledger (${r.totals.total} Checks)</h2>
    <table>
      <thead><tr><th>#</th><th>Check</th><th>Categories</th><th>Status</th><th class="num">Duration</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>
</div>
</body>
</html>`;
}
