// Runs every check and app check in turn, each with a time limit, and prints
// PASS / FAIL / TIMEOUT per script, then DONE. Run from the project folder.
import { spawn, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const LIMIT = 300000;
// Checks that take longer by design: verify-d20-sheet-ui presses every control of a sheet (504 for 5E, about 9 minutes).
const LONGER = { "verify-d20-sheet-ui.mjs": 900000 };
const files = readdirSync("scripts")
  .filter((name) => /^(check|verify)-.*\.mjs$/.test(name) || name === "playtest-b2.mjs")
  .sort((a, b) => (a.startsWith("check") === b.startsWith("check") ? a.localeCompare(b) : a.startsWith("check") ? -1 : 1));
const failed = [];
for (const name of files) {
  const started = Date.now();
  // check-tiles is TypeScript-flavoured: tsx, as the project runs it.
  const [cmd, args] = name === "check-tiles.mjs" ? [process.execPath, ["node_modules/tsx/dist/cli.mjs", `scripts/${name}`]] : [process.execPath, [`scripts/${name}`]];
  const result = await new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    const timer = setTimeout(() => {
      // The whole tree: a check's own Maelstrom window (Electron, Chrome) goes with it, never left open on a screen.
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          /* gone */
        }
      }
      child.kill("SIGKILL");
      resolve({ code: "TIMEOUT", out });
    }, LONGER[name] ?? LIMIT);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
  const last = result.out.trim().split("\n").slice(-2).join(" | ").slice(0, 260);
  const mark = result.code === 0 ? "PASS" : result.code === "TIMEOUT" ? "TIMEOUT" : "FAIL";
  if (mark !== "PASS") failed.push(`${mark} ${name}`);
  console.log(`${mark} ${name} (${Math.round((Date.now() - started) / 1000)}s): ${last}`);
}
// A failed or timed-out check fails the run (after every check has had its turn).
console.log(failed.length ? `DONE, ${failed.length} failed: ${failed.join(", ")}` : "DONE");
process.exitCode = failed.length ? 1 : 0;
