// build_monster_records.py reads more than one stat-block layout (todo "Open after 1.0.1"), each tried on invented
// sample text (no book's text):
//  - becmi (the default): a checked stat table filled into its template page, its columns as NPC records
//  - 5e: the 2014 and 2024 layouts, read exactly as the app's own Import NPC reads them (shared/dnd5e/statblock.mjs)
//  - generic: a name, then labelled values (AC, HP, Attacks, Damage, Move...) on lines or after commas
//  - a block missing what its layout needs fails the build
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseStatBlock } from "../shared/dnd5e/statblock.mjs";

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const script = path.join(repo, "skills", "pdf-to-kpack", "scripts", "build_monster_records.py");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kraken-monsters-"));
const done = [];
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
// The same value, whatever the order of an object's keys.
const canon = (value) => (Array.isArray(value) ? value.map(canon) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canon(value[key])])) : value);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const build = (source, ...layout) => spawnSync("python", [script, source, dir, ...layout], { encoding: "utf8" });
const records = () => JSON.parse(fs.readFileSync(path.join(dir, "monster-records.json"), "utf8"));
try {
  fs.writeFileSync(path.join(dir, "kraken-pack.json"), JSON.stringify({ name: "Marsh Beasts" }));

  // becmi: the table and its records, as before.
  fs.writeFileSync(path.join(dir, "beasts.template.html"), "<h>Bog Hound</h>\n<!-- monster stats: hound -->\n<p>It bays at the moon.</p>\n");
  const rows = [["6"], ["2*"], ["120' (40')"], ["1 bite"], ["1-6"], ["2-8"], ["F1"], ["9"], ["Nil"], ["Neutral"], ["25"]];
  fs.writeFileSync(path.join(dir, "beasts.json"), JSON.stringify([{ template: "beasts.template.html", file: "bog-hound.html", groups: [{ key: "hound", rows, playable: [{ id: "bog-hound", name: "Bog Hound", text: "<p>It bays at the moon.</p>" }] }] }]));
  let run = build(path.join(dir, "beasts.json"));
  assert(run.status === 0, `becmi builds: ${run.stderr}`);
  const hound = records()[0];
  assert(hound.id === "marsh-beasts:npc.bog-hound" && hound.data.fgPath === "npc.bog-hound@Marsh Beasts" && hound.data.ac === 6 && hound.data.hd === "2*" && hound.data.damage === "1d6" && hound.data.morale === 9 && hound.data.xp === 25, `the BECMI record: ${JSON.stringify(hound.data)}`);
  assert(/<td>Armor Class:<\/td><td>6<\/td>/.test(fs.readFileSync(path.join(dir, "bog-hound.html"), "utf8")), "its table filled into the page");
  done.push("becmi (default): table into its page, columns as NPC records");

  // 5e: an invented creature in each layout.
  const lurker = `Mire Lurker
Medium Monstrosity, Neutral Evil
Armor Class 14 (natural armor)
Hit Points 33 (6d8 + 6)
Speed 30 ft., swim 30 ft.
STR DEX CON INT WIS CHA
14 (+2) 16 (+3) 12 (+1) 6 (−2) 12 (+1) 7 (−2)
Saving Throws Dex +5
Skills Stealth +5, Perception +3
Damage Resistances cold
Senses darkvision 60 ft., passive Perception 13
Languages understands Common but can't speak
Challenge 2 (450 XP)
Mud Camouflage. The lurker has advantage on Dexterity (Stealth) checks made to hide in mud or swamp.
Actions
Multiattack. The lurker makes two attacks: one with its bite and one with its claws.
Bite. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 7 (1d8 + 3) piercing damage.
Claws. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 8 (2d4 + 3) slashing damage, and the target is
grappled (escape DC 13).
Reactions
Slither Away. When a creature the lurker can see hits it, the lurker moves up to half its speed.`;
  const wisp = `Lantern Wisp
Tiny Fey, Chaotic Neutral
AC 13 Initiative +4 (14)
HP 10 (4d4)
Speed 0 ft., fly 40 ft. (hover)
Str 3 -4 -4 Dex 18 +4 +6 Con 10 +0 +0
Int 11 +0 +0 Wis 14 +2 +2 Cha 13 +1 +1
Immunities Fire; Charmed, Exhausted
Senses Darkvision 120 ft.; Passive Perception 12
Languages Sylvan
CR 1/2 (XP 100; PB +2)
Traits
Flicker. The wisp sheds dim light in a 10-foot radius.
Actions
Spark. Ranged Attack Roll: +6, range 30 ft. Hit: 6 (1d4 + 4) Fire damage.
Bonus Actions
Fade. The wisp takes the Hide action.`;
  fs.writeFileSync(path.join(dir, "beasts-5e.txt"), `${lurker}\n---\n${wisp}\n`);
  run = build(path.join(dir, "beasts-5e.txt"), "--layout", "5e");
  assert(run.status === 0, `5e builds: ${run.stderr}`);
  const [mire, lantern] = records();
  for (const [record, text] of [[mire, lurker], [lantern, wisp]]) {
    const { fgPath, ...data } = record.data;
    const app = parseStatBlock(text);
    assert(app.problems.length === 0 && same(data, app.data), `${record.name} reads as Import NPC reads it:\n${JSON.stringify(canon(data))}\n${JSON.stringify(canon(app.data))}`);
    assert(fgPath === `npc.${record.name.toLowerCase().replace(/ /g, "-")}@Marsh Beasts` && record.type === "npc" && record.source === "Marsh Beasts", `its envelope: ${JSON.stringify(record).slice(0, 200)}`);
  }
  assert(mire.data.ac === 14 && mire.data.hp === 33 && mire.data.cr === "2" && mire.data.xp === 450 && mire.data.abilities.dexterity.score === 16 && mire.data.abilities.intelligence.bonus === -2 && mire.data.savingthrows === "Dex +5", `2014 layout: ${JSON.stringify(mire.data).slice(0, 300)}`);
  assert(mire.data.actions["id-00003"].name === "Claws" && /grappled \(escape DC 13\)\.$/.test(mire.data.actions["id-00003"].desc) && mire.data.traits["id-00001"].name === "Mud Camouflage" && mire.data.reactions["id-00001"].name === "Slither Away", `its entries: ${JSON.stringify([mire.data.traits, mire.data.actions, mire.data.reactions])}`);
  assert(lantern.data.ac === 13 && lantern.data.initiative.misc === 0 && lantern.data.abilities.dexterity.savemodifier === 2 && lantern.data.damageimmunities === "Fire" && lantern.data.conditionimmunities === "Charmed, Exhausted" && lantern.data.xp === 100 && lantern.data.bonusactions["id-00001"].name === "Fade", `2024 layout: ${JSON.stringify(lantern.data).slice(0, 400)}`);
  done.push("5e: the 2014 and 2024 layouts, the same data as the app's Import NPC");

  // generic: labelled values on one line or several; unlabelled lines are its text.
  fs.writeFileSync(path.join(dir, "beasts-generic.txt"), `Reed Goblin
AC 13 (hide shield), HP 7, Attacks 1 spear, Damage 1d6, Move 30'
Morale 7; XP 15
Reed goblins hide among the cattails.
---
Fen Troll
Armor Class: 16
Hit Points: 42 (6d10+9)
Attacks: 2 claws, 1 bite
Damage: 1d4/1d4/1d8
Special: regenerates 3 hit points a round
`);
  run = build(path.join(dir, "beasts-generic.txt"), "--layout", "generic");
  assert(run.status === 0, `generic builds: ${run.stderr}`);
  const [goblin, troll] = records();
  assert(goblin.data.fgPath === "npc.reed-goblin@Marsh Beasts" && goblin.data.ac === 13 && goblin.data.actext === "hide shield" && goblin.data.hp === 7 && goblin.data.attacks === "1 spear" && goblin.data.damage === "1d6" && goblin.data.move === "30'" && goblin.data.morale === 7 && goblin.data.xp === 15 && goblin.data.text === "<p>Reed goblins hide among the cattails.</p>", `one line of values: ${JSON.stringify(goblin.data)}`);
  assert(troll.data.ac === 16 && troll.data.hp === 42 && troll.data.hd === "6d10+9" && troll.data.attacks === "2 claws, 1 bite" && troll.data.damage === "1d4/1d4/1d8" && troll.data.special === "regenerates 3 hit points a round" && !troll.data.text, `a value on each line: ${JSON.stringify(troll.data)}`);
  done.push("generic: Name / AC / HP / attacks, on one line or several");

  // A block missing what its layout needs fails the build.
  fs.writeFileSync(path.join(dir, "broken.txt"), "Mud Rat\nHP 2, Attacks 1 bite\n");
  run = build(path.join(dir, "broken.txt"), "--layout", "generic");
  assert(run.status !== 0 && /Mud Rat.*No AC/.test(run.stderr), `a block without AC fails: ${run.stderr}`);
  fs.writeFileSync(path.join(dir, "broken.txt"), "Mud Rat\nTiny Beast, Unaligned\nHit Points 2 (1d4)\n");
  run = build(path.join(dir, "broken.txt"), "--layout", "5e");
  assert(run.status !== 0 && /No Armor Class/.test(run.stderr) && /No challenge rating/.test(run.stderr), `a 5E block without AC or CR fails: ${run.stderr}`);
  done.push("a block missing what its layout needs fails");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`ok monster layouts: ${done.join("; ")}`);
