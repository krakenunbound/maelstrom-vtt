// A Fantasy Grounds 5E character XML (FG's /exportchar) imported into a 5E campaign comes over as a 5E character,
// as FG's /importchar takes it (never mapped to another game): name, race, class and level, scores and saves,
// skills, hit points and wounds, armour class, its weapons as attacks, gear, coins, features and traits, spellcasting.
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const ability = (score, bonus, prof = 0) => `<score type="number">${score}</score><bonus type="number">${bonus}</bonus><saveprof type="number">${prof}</saveprof>`;
const xml = `<?xml version="1.0" encoding="utf-8"?>
<root version="5.1" release="11|CoreRPG:8">
  <character>
    <name type="string">Test Bard</name>
    <race type="string">Half-Elf</race>
    <background type="string">Entertainer</background>
    <level type="number">1</level>
    <abilities>
      <strength>${ability(14, 2)}</strength><dexterity>${ability(17, 3, 1)}</dexterity><constitution>${ability(11, 0)}</constitution>
      <intelligence>${ability(15, 2)}</intelligence><wisdom>${ability(13, 1)}</wisdom><charisma>${ability(20, 5, 1)}</charisma>
    </abilities>
    <classes><id-00001><name type="string">Bard</name><level type="number">1</level><hddie type="dice">d8</hddie></id-00001></classes>
    <hp><total type="number">8</total><wounds type="number">7</wounds><temporary type="number">0</temporary></hp>
    <skilllist>
      <id-00001><name type="string">Deception</name><stat type="string">charisma</stat><prof type="number">1</prof></id-00001>
      <id-00002><name type="string">Acrobatics</name><stat type="string">dexterity</stat><prof type="number">1</prof></id-00002>
    </skilllist>
    <inventorylist>
      <id-00001><name type="string">Leather</name><type type="string">Armor</type><subtype type="string">Light Armor</subtype><ac type="number">11</ac><carried type="number">2</carried><count type="number">1</count></id-00001>
      <id-00002><name type="string">Dagger</name><type type="string">Weapon</type><subtype type="string">Simple Melee Weapons</subtype><damage type="string">1d4 piercing</damage><properties type="string">Finesse, light, thrown (range 20/60)</properties><carried type="number">2</carried><count type="number">1</count></id-00002>
    </inventorylist>
    <weaponlist>
      <id-00001><name type="string">Dagger</name><type type="number">0</type><properties type="string">Finesse, light, thrown (range 20/60)</properties><attackstat type="string">dexterity</attackstat><prof type="number">1</prof>
        <damagelist><id-00001><dice type="dice">d4</dice><stat type="string">base</stat><type type="string">piercing</type></id-00001></damagelist></id-00001>
    </weaponlist>
    <coins><id-00001><name type="string">GP</name><amount type="number">15</amount></id-00001></coins>
    <featurelist><id-00001><name type="string">Bardic Inspiration</name></id-00001></featurelist>
    <traitlist><id-00001><name type="string">Fey Ancestry</name></id-00001></traitlist>
    <powergroup><id-00001><name type="string">Spells (Bard)</name><stat type="string">charisma</stat><castertype type="string">memorization</castertype></id-00001></powergroup>
  </character>
</root>`;

const server = createTableServer({ ruleset: "D&D 5E" });
await server.listen({ port: 0, password: "" });
try {
  const result = await callTool("kraken_character_import", { text: xml }, { table: () => server });
  assert(!result.isError, result.content?.[0]?.text);
  const made = JSON.parse(result.content[0].text);
  const data = server.agent.records.get(made.id).data;
  assert(made.format === "fg" && /D&D 5E character/.test(made.report), `imported as 5E: ${made.report}`);
  assert(data.name === "Test Bard" && data.race === "Half-Elf" && data.background === "Entertainer" && data.level === 1, `who: ${JSON.stringify([data.name, data.race, data.background, data.level])}`);
  assert(Object.values(data.packages ?? {}).some((cls) => cls.name === "Bard" && cls.level === 1), `its class: ${JSON.stringify(data.packages)}`);
  assert(data.abilities.charisma.score === 20 && data.abilities.charisma.saveprof === 1 && data.abilities.dexterity.save === 5, `scores and saves: ${JSON.stringify(data.abilities.charisma)}`);
  assert(data.skills.deception.prof === 1 && data.skills.deception.total === 7, `skills: ${JSON.stringify(data.skills.deception)}`);
  assert(data.hp.total === 8 && data.hp.wounds === 7, `hit points and wounds: ${JSON.stringify(data.hp)}`);
  assert(data.ac.total === 14, `armour class from the leather: ${JSON.stringify(data.ac)}`);
  assert(Object.values(data.attacks ?? {}).some((attack) => /Dagger/.test(attack.name) && attack.bonus === 5), `the dagger an attack: ${JSON.stringify(data.attacks)}`);
  assert(Object.values(data.inventorylist).length === 2 && Object.values(data.coins).some((coin) => coin.name === "GP" && coin.amount === 15), "gear and coins");
  assert(data.features.includes("Bardic Inspiration") && data.traits.includes("Fey Ancestry"), "features and traits");
  assert(data.spellcasting?.dc === 15 && data.spellcasting?.attack === 7, `spellcasting: ${JSON.stringify(data.spellcasting)}`);
} finally {
  await server.stop?.();
}
console.log("ok FG 5E character import: a 5E character, whole (class, scores, saves, skills, wounds, AC, attacks, gear, coins, features, spellcasting)");
