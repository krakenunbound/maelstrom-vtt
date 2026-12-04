// The pack gates catch what plays wrong at the table (todo "Open after 1.0.1"):
//  - kpack:check fails a map or picture record whose picture file is not in the pack
//  - kpack:check fails a record that links open by a path its data.fgPath does not give (missing, or another)
//  - pack-lists fails a link that misspells the pack's own name (not "a book to install": linksNeed)
//  - pack-lists fails dead links and empty story entries in any pack; only --module-gaps, and only for a pack made
//    from a Fantasy Grounds or Foundry module, says them under `source` without failing
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, strToU8 } from "fflate";

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kraken-gates-"));
const done = [];
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
function makePack(file, manifest, records, media = {}) {
  const full = { format: "kraken-pack", version: 3, title: manifest.name, ruleset: "D&D 5E", kind: "adventure", thumbnail: "images/map.png", records: records.length, ...manifest };
  fs.writeFileSync(file, zipSync({ "kraken-pack.json": strToU8(JSON.stringify(full)), "records.json": strToU8(JSON.stringify(records)), "images/map.png": PNG, ...media }));
}
const run = (script, ...args) => spawnSync(process.execPath, [path.join(repo, "scripts", script), ...args], { encoding: "utf8", env: { ...process.env, KRAKEN_PACKS: dir } });
const map = (name, bitmap) => ({ id: `den:image.${name}`, type: "image", name, source: "Goblin Den", data: { name, fgPath: `image.${name}@Goblin Den`, image: { grid: "on", gridsize: "50,50", layers: { layer: [{ name, type: "image", bitmap }] } } } });
const npc = (key, fgPath) => ({ id: `den:npc.${key}`, type: "npc", name: `Goblin ${key}`, source: "Goblin Den", data: { name: `Goblin ${key}`, ...(fgPath ? { fgPath } : {}), ac: 15, hp: 7 } });
const story = (key, text) => ({ id: `den:encounter.${key}`, type: "encounter", name: `Room ${key}`, source: "Goblin Den", data: { name: `Room ${key}`, fgPath: `encounter.${key}@Goblin Den`, text } });
const link = (recordname) => `<link class="npc" recordname="${recordname}">a goblin</link>`;
try {
  const folder = path.join(dir, "D&D 5E");
  fs.mkdirSync(folder);
  const file = path.join(folder, "Goblin Den.kpack");

  // kpack:check: a map's picture not in the pack.
  makePack(file, { name: "Goblin Den" }, [map("cave", "images/map.png"), map("lair", "images/lair.png")]);
  let checked = run("kpack-check.mjs", file);
  assert(checked.status === 1 && /lair.*its picture "images\/lair\.png" is not in the zip/.test(checked.stdout) && !/cave\)/.test(checked.stdout), `a map naming a picture not in the pack fails: ${checked.stdout}`);
  makePack(file, { name: "Goblin Den" }, [map("cave", "images/map.png")]);
  checked = run("kpack-check.mjs", file);
  assert(checked.status === 0, `its picture in the pack passes: ${checked.stdout}`);
  done.push("kpack:check fails a map whose picture is not in the pack");

  // kpack:check: a record links need, without data.fgPath (or with another).
  makePack(file, { name: "Goblin Den" }, [story("hall", `<p>${link("npc.boss@Goblin Den")} and ${link("npc.guard@Goblin Den")}</p>`), npc("boss"), npc("guard", "npc.guard-old@Goblin Den")]);
  checked = run("kpack-check.mjs", file);
  assert(checked.status === 1 && /Goblin boss: links open it at "npc\.boss", but its data\.fgPath is missing/.test(checked.stdout) && /Goblin guard: .*data\.fgPath is "npc\.guard-old@Goblin Den"/.test(checked.stdout), `a record links need without its fgPath fails: ${checked.stdout}`);
  makePack(file, { name: "Goblin Den" }, [story("hall", `<p>${link("npc.boss@Goblin Den")}</p>`), npc("boss", "npc.boss@Goblin Den")]);
  checked = run("kpack-check.mjs", file);
  assert(checked.status === 0, `with its fgPath it passes: ${checked.stdout}`);
  done.push("kpack:check fails a record that links open by a path its data.fgPath does not give");

  // pack-lists: a link misspelling the pack's own name fails; one to another book is listed (linksNeed).
  makePack(file, { name: "Goblin Den" }, [story("hall", `<p>${link("npc.boss@Goblin Denn")}</p>`), npc("boss", "npc.boss@Goblin Den")]);
  let listed = run("check-pack-lists.mjs", file);
  assert(listed.status === 1 && /misspell this pack's own name "Goblin Den": npc\.boss@Goblin Denn/.test(listed.stdout), `a misspelt own name fails: ${listed.stdout}`);
  makePack(file, { name: "Goblin Den" }, [story("hall", `<p>${link("npc.boss@goblin den")} ${link("npc.boss@Goblin Den")}</p>`), npc("boss", "npc.boss@Goblin Den")]);
  listed = run("check-pack-lists.mjs", file);
  assert(listed.status === 1 && /misspell/.test(listed.stdout), `a wrong case is a misspelling too: ${listed.stdout}`);
  makePack(file, { name: "Goblin Den" }, [story("hall", `<p>${link("npc.goblin@Monster Book")} ${link("npc.boss@Goblin Den")}</p>`), npc("boss", "npc.boss@Goblin Den")]);
  listed = run("check-pack-lists.mjs", file);
  assert(listed.status === 0 && /"linksNeed":\{"Monster Book"/.test(listed.stdout), `a link into another book is listed, not failed: ${listed.stdout}`);
  done.push("pack-lists fails a link misspelling the pack's own name; another book's links are listed");

  // pack-lists: dead links and empty story entries fail any pack; --module-gaps lets an FG conversion say them.
  const gaps = [story("hall", `<p>${link("npc.nobody@Goblin Den")}</p>`), { ...story("empty", ""), data: { name: "Room empty", fgPath: "encounter.empty@Goblin Den" } }];
  makePack(file, { name: "Goblin Den", from: { kind: "kpack-make" } }, gaps);
  listed = run("check-pack-lists.mjs", file);
  assert(listed.status === 1 && /a link opens nothing \(npc\.nobody@Goblin Den\)/.test(listed.stdout) && /story "Room empty": no text/.test(listed.stdout), `a made pack's dead link and empty story fail: ${listed.stdout}`);
  listed = run("check-pack-lists.mjs", "--module-gaps", file);
  assert(listed.status === 1, `--module-gaps does not excuse a pack not made from a module: ${listed.stdout}`);
  makePack(file, { name: "Goblin Den", from: { kind: "fg-module", name: "Goblin Den" } }, gaps);
  listed = run("check-pack-lists.mjs", file);
  assert(listed.status === 1 && /a link opens nothing/.test(listed.stdout), `an FG conversion fails on them by default: ${listed.stdout}`);
  listed = run("check-pack-lists.mjs", "--module-gaps", file);
  assert(listed.status === 0 && /"source":"2 gaps the module has itself/.test(listed.stdout), `with --module-gaps an FG conversion says them under source: ${listed.stdout}`);
  done.push("pack-lists fails dead links and empty stories by default; --module-gaps says an FG conversion's under source");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`ok pack gates: ${done.join("; ")}`);
