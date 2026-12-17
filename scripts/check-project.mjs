// Run in series. Host checks use fixed loopback ports. Keep the logs, desktop
// screenshots and isolated profiles together so a failure can be inspected.
import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
let desktop = false;
let outDir = "";
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--desktop") desktop = true;
  else if (args[i] === "--out" && args[i + 1]) outDir = args[++i];
  else throw new Error("Usage: npm run check:project [-- --desktop] [--out <dir>]");
}
const resolvedOut = outDir ? resolve(outDir) : "";
const folder = resolvedOut ? (mkdirSync(resolvedOut, { recursive: true }), resolvedOut) : mkdtempSync(join(tmpdir(), "mvtt-checks-"));
const results = [];
const checks = `
  adnd2e astra attack bfrpg-spells bfrpg bookkeeping cairn campaign-files upgrade cards cast-text
  chat combat-delay combat-display combat-fixes combat coverage desktop-modules host-architecture dnd35 dnd5e-apply dnd5e
  effects fate forged game-options hidden-combat ironsworn item-rejoin krits manifests map-play mgt2
  modifiers offscene-effects pack-game party play-updates ready-check saving session session-requests spell-parse spell-uses
  spells srd5e starships targeting templates turn-timer universal-ruleset ruleset-independence combat-rulesets damage-scales
  map campaign-hooks map-stream map-wire worldbuilding dice first-run campaign-assets
  studio-save dice-chat-fg session-tools pack-play books book-search character-owner sound table-audio
  pack-gates studio-grid studio-server content studio-web 5e-sheet 5e-sheet-details performance-scale feature-parity resilience disaster-recovery release-qualification migration-converters campaign-migration migration-tools migration-torture stage5b
`.trim().split(/\s+/);

console.log("Logs and test data in", folder);
function run(name, command, useBooks = false) {
  const work = join(folder, name);
  mkdirSync(work);
  const env = {
    ...process.env, TEMP: work, TMP: work, TMPDIR: work,
    KRAKEN_BIND: "127.0.0.1", KRAKEN_AGENT_PORT: "0", KRAKEN_WINDOW_QUIET: "1",
    KRAKEN_HOME: join(work, "home"), KRAKEN_PACKS: join(work, "home", "Packs"),
    KRAKEN_USER_DATA: join(work, "profile"),
    KRAKEN_AGENT_FILE: join(work, "agent.json"),
  };
  delete env.KRAKEN_APP;
  delete env.ELECTRON_RUN_AS_NODE;
  if (!useBooks) env.KRAKEN_FG_DATA = join(work, "empty-fg");
  const log = join(folder, name + ".log");
  const fd = openSync(log, "w");
  const start = Date.now();
  let result;
  try {
    result = spawnSync(process.execPath, command, {
      // Windows propagates a hidden startup window to Electron. A hidden
      // renderer can stop delivering the frames Playwright waits for.
      cwd: root, env, stdio: ["ignore", fd, fd], timeout: 600000,
    });
  } finally {
    closeSync(fd);
  }
  const ok = result.status === 0 && !result.error;
  const entry = { name, ok, ms: Date.now() - start, log, code: result.status, error: result.error?.message };
  results.push(entry);
  writeFileSync(join(folder, "results.json"), JSON.stringify(results, null, 2));
  console.log(ok ? "PASS" : "FAIL", name, entry.ms + "ms", ok ? "" : entry.error || log);
  if (!ok) process.exitCode = 1;
  return ok;
}

if (desktop && !process.env.npm_execpath) throw new Error("Use npm run check:project -- --desktop to rebuild the interface.");
const fresh = !desktop || run("build", [process.env.npm_execpath, "run", "build"]);
// Spells and the two C&C desktop tests read the installed Player's Handbook.
for (const name of checks) run(name, ["scripts/check-" + name + ".mjs"], name === "spells");
run("dice-rails", ["--import", "tsx", "scripts/check-dice-rails.ts"]);
run("media-memory", ["--expose-gc", "scripts/check-media-memory.mjs"]);
run("map-memory", ["--import", "tsx", "scripts/check-map-memory.mjs"]);
run("undo-memory", ["--expose-gc", "scripts/check-undo-memory.mjs"]);
run("table-memory", ["scripts/check-table-memory.mjs"]);
if (desktop && fresh) {
  for (const name of ["startup-ui", "studio-tools", "studio-editor-polish-ui", "migrate-ui", "book-desktop", "desktop-layout", "visual-polish-ui", "window-book-ux-ui", "performance-ui", "feature-parity-ui", "resilience-ui", "disaster-recovery-ui", "character", "wizard", "wizard-pages", "saving-ui", "item-rejoin-ui", "damage-scales-ui", "ruleset-independence-ui", "dice-memory", "memory-ui"]) {
    run(name, ["scripts/check-" + name + ".mjs"], name === "character" || name === "wizard");
  }
}
if (!fresh) console.error("Desktop tests skipped because the interface failed to build.");
console.log(results.filter((r) => r.ok).length + "/" + results.length, "checks passed.");
