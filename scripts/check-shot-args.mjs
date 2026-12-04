// scripts/shot-sheets.mjs takes the table themes to shoot in (--themes light,dark), so the light and dark checks of
// skills/ruleset/SKILL.md section 8 are screenshots. Checked with --dry (no window opens):
//   - the theme words: ids, maelstrom, light, dark, all; an unknown one refused;
//   - the themes are the table's (the kraken_table_options enum, src/ui/themes.ts);
//   - with themes, each run's shots end in -theme-<id>; without, the names are as before (diff still matches).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parseShotArgs, themesFrom, THEME_IDS } from "./lib/shot-args.mjs";

const require = createRequire(import.meta.url);
const { listTools } = require("../electron/agent/tools.cjs");
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const enumIds = listTools().find((tool) => tool.name === "kraken_table_options").inputSchema.properties.theme.enum;
assert([...enumIds].sort().join() === [...THEME_IDS].sort().join(), `the tool's themes: ${enumIds}`);
const fileIds = [...readFileSync(new URL("../src/ui/themes.ts", import.meta.url), "utf8").matchAll(/^\s*\{ id: "([^"]*)", label:/gm)].map((match) => match[1]);
assert([...fileIds].sort().join() === [...THEME_IDS].sort().join(), `src/ui/themes.ts's themes: ${fileIds}`);

assert(themesFrom("light,dark").join() === "parchment,modern-light,,dungeon", `light, dark: ${JSON.stringify(themesFrom("light,dark"))}`);
assert(themesFrom("Maelstrom, gothic,gothic").join() === ",gothic" && themesFrom("all").length === THEME_IDS.length, "maelstrom, a repeat once, all");
let refused = "";
try {
  themesFrom("neon");
} catch (error) {
  refused = error.message;
}
assert(/No theme "neon"/.test(refused), "an unknown theme refused");
const parsed = parseShotArgs(["shoot", "root", "out", "Cairn", "--themes=dark", "--theme", "iron", "--dry"]);
assert(parsed.mode === "shoot" && parsed.rest.join() === "root,out,Cairn" && parsed.themes.join() === ",dungeon,iron" && parsed.dry, `parsed: ${JSON.stringify(parsed)}`);
assert(parseShotArgs(["shoot", "root", "out"]).themes === null, "no flag: no themes");

const dry = (...args) => spawnSync(process.execPath, ["scripts/shot-sheets.mjs", ...args], { encoding: "utf8" });
const themed = dry("shoot", "root", "out", "Cairn,D&D BECMI", "--themes", "light,dark", "--dry");
const plan = JSON.parse(themed.stdout.trim().split("\n").pop());
assert(themed.status === 0 && plan.games.join() === "Cairn,D&D BECMI" && plan.names.join() === "-theme-parchment,-theme-modern-light,-theme-maelstrom,-theme-dungeon", `--dry with themes: ${themed.stdout}${themed.stderr}`);
const plain = JSON.parse(dry("tracker", "root", "out", "Cairn", "--dry").stdout.trim().split("\n").pop());
assert(plain.themes.join() === "" && plain.themes.length === 1 && plain.names.join() === "", `without themes the names are as before: ${JSON.stringify(plain)}`);
const bad = dry("shoot", "root", "out", "--themes", "neon", "--dry");
assert(bad.status === 2 && /No theme "neon"/.test(bad.stdout), `a bad theme stops it: ${bad.status} ${bad.stdout}`);
console.log(`ok shot-sheets themes: light,dark shoots ${plan.themes.join(", ")}; names end in ${plan.names.join(", ")}; none given, the names as before; an unknown theme refused`);
