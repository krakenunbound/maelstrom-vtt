// Closes Maelstrom windows the tests left open: an Electron app whose profile (--user-data-dir) is in the
// temp folder. The GM's own Maelstrom (its profile in AppData, or the installed app) is never touched.
//   npm run close-test-windows            close them
//   npm run close-test-windows -- --dry   only list them
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";

const dry = process.argv.includes("--dry");
const temp = tmpdir().toLowerCase();
let rows = [];
if (process.platform === "win32") {
  const script = "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object { \"$($_.ProcessId)`t$($_.CommandLine)\" }";
  const out = execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" });
  rows = out.split(/\r?\n/).filter(Boolean).map((line) => {
    const [pid, ...rest] = line.split("\t");
    return { pid: Number(pid), command: rest.join("\t") };
  });
} else {
  const out = execFileSync("ps", ["-eo", "pid=,args="], { encoding: "utf8" });
  rows = out.split("\n").filter((line) => /electron/i.test(line) && !/--type=/.test(line)).map((line) => {
    const [, pid, command] = /^\s*(\d+)\s+(.*)$/.exec(line) ?? [];
    return { pid: Number(pid), command: command ?? "" };
  });
}
// Only a test's profile: --user-data-dir under the temp folder (Windows may write it in its short 8.3 form).
const profileOf = (command) => (/--user-data-dir=("?)([^"]+?)("|\s|$)/.exec(command)?.[2] ?? "").toLowerCase();
const shortTemp = (process.env.TEMP ?? "").toLowerCase();
const tests = rows.filter(({ command }) => {
  const profile = profileOf(command);
  return profile && (profile.startsWith(temp) || (shortTemp && profile.startsWith(shortTemp)) || /\\temp\\kraken-|\/tmp\/kraken-/.test(profile));
});
for (const { pid, command } of tests) {
  console.log(`${dry ? "would close" : "closing"} ${pid} ${profileOf(command)}`);
  if (dry) continue;
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(pid, "SIGKILL");
  } catch {
    /* already gone */
  }
}
console.log(tests.length ? `${dry ? "found" : "closed"} ${tests.length} test window(s)` : "no test windows open");
