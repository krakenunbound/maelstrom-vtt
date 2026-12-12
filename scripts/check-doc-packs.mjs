// Run after docs:build. Test the examples that actually ship, without a second fixture.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import { readGame } from "../shared/packgame/definition.mjs";
import { manifestOf } from "../shared/packgame/manifest.mjs";
import { deriveCustom, buildCustomCharacter, planCustomRoll, resolveCustomRoll } from "../shared/packgame/custom.mjs";
import { resolveTraySidesFor } from "../shared/rulesets/diceTray.mjs";
import { rollWizardScore } from "../shared/rulesets/wizardRoll.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const wiki = join(root, "docs/wiki");
const site = resolve(root, process.argv[2] || "site");
const read = file => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
execFileSync(process.execPath, [join(root, "scripts/build-wiki.mjs"), site, "--check"], { stdio: "inherit" });
const pages = new Map();
const guide = "Maelstrom VTT User and GM Guide";
const manual = "Maelstrom VTT Module and Creator Manual";
for (const name of [guide, manual]) {
  const pack = unzipSync(readFileSync(join(root, "games/packs/Any", name + ".kpack")));
  const meta = JSON.parse(strFromU8(pack["kraken-pack.json"]));
  assert.equal(meta.ruleset, "Any");
  assert.equal(meta.autoLoad, true);
  assert.equal(meta.forPlayers, name === guide);
  const records = JSON.parse(strFromU8(pack["records.json"]));
  for (const page of records.filter(r => r.type === "refpage")) {
    assert.equal(page.visibility, name === guide ? "all" : "gm");
    assert.ok(!pages.has(page.data.fgPath), page.data.fgPath);
    pages.set(page.data.fgPath, Object.values(page.data.blocks).map(b => b.text || "").join(""));
  }
}
const sources = readdirSync(wiki).filter(f => f.endsWith(".md"));
assert.equal(pages.size, sources.length);
for (const [path, html] of pages) {
  for (const [, ref] of html.matchAll(/class="reference_manualtextwide" recordname="([^"]+)"/g)) {
    assert.ok(pages.has(ref), path + " links to missing page " + ref);
  }
}
const web = new Map();
for (const file of sources) {
  const stem = file.slice(0, -3);
  const prefix = "reference.refmanualdata.p_" + stem.replace(/-/g, "_") + "@";
  assert.equal([guide, manual].filter(name => pages.has(prefix + name)).length, 1, file);
  web.set(stem + ".html", read(join(site, stem + ".html")));
}
for (const [file, html] of web) {
  for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(?:[a-z]+:|\/\/)/i.test(ref)) continue;
    const [dest, anchor] = ref.split("#");
    assert.ok(!dest || existsSync(resolve(site, dest)), file + " missing " + ref);
    if (anchor) assert.ok(web.get(dest || file)?.includes('id="' + anchor + '"'), file + " missing " + ref);
  }
}
const sample = "pack-dice-and-characters";
const source = read(join(wiki, sample + ".md"));
const examples = [...source.matchAll(/^\x60{3}json\n([\s\S]*?)\n\x60{3}/gm)].map(m => m[1]);
assert.equal(examples.length, 3);
const reader = pages.get("reference.refmanualdata.p_pack_dice_and_characters@" + manual);
const decode = s => s.replace(/&(?:quot|lt|gt|amp|#39);/g, e => ({ "&quot;": '"', "&lt;": "<", "&gt;": ">", "&amp;": "&", "&#39;": "'" })[e]);
for (const rendered of [reader, web.get(sample + ".html"), read(join(root, "docs/creator-guide/index.html"))]) {
  const blocks = [...rendered.matchAll(/<pre><code[^>]*>([\s\S]*?)<\/code><\/pre>/g)].map(m => decode(m[1]).trim());
  for (const example of examples) assert.ok(blocks.includes(example.trim()), "Rendered JSON differs from " + example.slice(0, 60));
}
const [meta, records, raw] = examples.map(s => JSON.parse(s));
const game = readGame(raw);
const manifest = manifestOf(game);
assert.equal(meta.ruleset, game.name);
assert.equal(meta.kind, "rules");
assert.equal(manifest.blank, true);
assert.deepEqual(resolveTraySidesFor(manifest), [6, 6, 4, 100]);
const [index, page, table] = records;
assert.equal(index.data.chapters.coast.subchapters.survey.refpages.intro.listlink.recordname, page.data.fgPath);
assert.ok(page.data.blocks.intro.text.includes('recordname="' + table.data.fgPath + '"'));
assert.equal(table.data.fgPath, "tables.tide@" + meta.name);
const lib = { game, records };
const hand = deriveCustom({}, lib);
assert.equal(hand.skills.survey.rating, 45);
hand.abilities.balance.score = 7;
assert.equal(deriveCustom(hand, lib).reach, 14);
const [identity, stats] = manifest.wizard.steps;
assert.ok(identity.parts.some(part => part.into === "name" && part.free));
const part = stats.parts[0];
for (const base of [8, 9, 10, 11, 12]) {
  const calls = [];
  const score = await rollWizardScore(part, part.stats[0], async formula => {
    calls.push(formula);
    return formula === "2d6" ? base : 1;
  });
  const bonus = base >= 9 && base <= 11;
  assert.deepEqual(calls, bonus ? ["2d6", "1d4"] : ["2d6"]);
  assert.equal(score, base + Number(bonus));
  const built = buildCustomCharacter({ name: "Marin", abilities: { balance: score } }, lib, () => assert.fail("Unexpected starting roll"));
  assert.equal(built.data.reach, score * 2);
}
for (const rating of [45, 50]) {
  hand.skills.survey.rating = rating;
  const plan = planCustomRoll(hand, "skill", { skill: "survey" }, game);
  assert.equal(plan.target, rating);
  assert.equal(resolveCustomRoll(plan, { total: 48 }).success, rating === 50);
}
assert.equal(planCustomRoll(hand, "skill", { skill: "survey", dc: 0 }, game).target, 0);
console.log("Checked " + pages.size + " wiki pages, book links, sharing defaults, three rendered examples and Tide Study rules.");
