// A D&D 5E character out to Fantasy Grounds 5E's character XML and back (kraken_character_export format fg, then
// kraken_character_import): the same character, every field compared (a short named list of what FG has no place
// for). And an FG 5E character XML (FG's layout, made up here) read with its skills, weapons, spells and slots,
// resources, gear, coins, hit points, death saves and saving throws.
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { importModule, listModules, convertXml } = require("../electron/importers/fgModule.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
// What FG's sheet has no place for, or what Maelstrom works out again on the way in (each named).
const IGNORED = [
  /^name$/, // the record's name (compared on its own); an import also writes it into the sheet
  /^portrait$/, /^token$/, // pictures stay in this GM's collection
  /^inventorylist\.[^.]+\.(picture|prof)$/, // an item's picture; FG's proficiency tick, set from the weapon row on the way in
  /^proficiencies(\.|$)/, // the class's martial weapons: FG keeps them as proficiency rows (compared below)
  /^proficiencylist\./, // a list (FG's rows) where the wizard wrote one line: compared as words below
];
function differences(a, b, at = "", out = []) {
  if (IGNORED.some((pattern) => pattern.test(at))) return out;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[key], b[key], at ? `${at}.${key}` : key, out);
  } else if (JSON.stringify(a) !== JSON.stringify(b) && !((a === undefined || a === "" || a === 0) && (b === undefined || b === "" || b === 0))) out.push(`${at}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  return out;
}
const words = (value) => (Array.isArray(value) ? value : [value ?? ""]).flatMap((item) => String(item).split(/,\s*/)).map((item) => String(item).trim().toLowerCase()).filter(Boolean).sort().join(", ");

const done = [];
// Maelstrom's own SRD book, and FG's SRD module where this computer has it (its items' and spells' words as FG wrote them).
const BOOKS = ["SRD 5.2.1 Player's Rules", ...(listModules().some((item) => (item.name ?? item) === "DNDSRD521PLAYER") ? ["DNDSRD521PLAYER"] : [])];
for (const book of BOOKS) await run(book);
console.log(`ok fg5e character export: ${done.join("; ")}`);
process.exit(0);

async function run(book) {
const server = createTableServer({ ruleset: "D&D 5E" });
await server.listen({ port: 0, password: "" });
try {
  const ctx = { table: () => server };
  const tool = async (name, args = {}) => {
    const result = await callTool(name, args, ctx);
    if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
    return JSON.parse(result.content[0].text);
  };
  const agent = server.agent;
  importModule(agent.records, agent.seat, book);
  const rules = await import("../shared/dnd5e/rules.mjs");

  // --- Round trip: built characters, then played (wounds, slots spent, a resource used, details set by hand) ---
  const fighter = await tool("kraken_build_character", { spec: { name: "Bruenor & Sons", species: "Dwarf", class: "Fighter", background: "Soldier", level: 3, subclass: "Champion", scores: { strength: 16, dexterity: 12, constitution: 15, intelligence: 8, wisdom: 13, charisma: 10 }, skills: ["Perception", "Survival"], gear: [["Chain Mail", 1], ["Shield", 1], ["Longsword", 1], ["Dagger", 2], ["Longbow", 1]], gold: 4, details: { alignment: "Lawful Good", ideals: "Honour", bonds: "My clan", flaws: "Stubborn", personalitytraits: "Gruff", age: "120" } } });
  const wizard = await tool("kraken_build_character", { spec: { name: "Ilse", species: "Elf", class: "Wizard", level: 5, scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 16, wisdom: 12, charisma: 10 }, spells: ["Magic Missile", "Fireball", "Fire Bolt", "Shield"], prepared: { "magic-missile": 1, fireball: 1 } } });
  const play = (recordId, change) => {
    const record = agent.records.get(recordId);
    const data = structuredClone(record.data);
    change(data);
    agent.records.update(recordId, { data: rules.derive(data) }, agent.seat, { replace: true });
  };
  play(fighter.id, (data) => {
    Object.assign(data.hp, { wounds: 7, temp: 4 });
    data.deathsaves = { success: 1, failure: 2 };
    data.skills.intimidation = { prof: 1, stat: "strength", misc: 1 };
    data.skills.athletics = { prof: 2 };
    data.ac = { ...data.ac, misc: 1 };
    data.initiative = { misc: 2 };
    data.speedmisc = 5;
    data.speedspecial = "Climb 20 ft.";
    data.inspiration = 1;
    data.exp = 1234;
    data.notes = "Owes Mira 5 gp & a favour.\nHates boats.";
    data.appearance = "Red beard";
    data.specialdefenses = "Poison resistance";
    data.resources = { "id-00001": { name: "Second Wind", max: 1, used: 1, period: "short" }, "id-00002": { name: "Action Surge", max: 1, used: 0, period: "short" } };
    data.weapon = { critrange: { melee: 19, ranged: 19 } };
    data.hitdice = { ...data.hitdice, used: 2, misc: 1 };
    const sword = Object.entries(data.inventorylist).find(([, item]) => item.name === "Longsword")[0];
    data.attacks[sword] = { ...data.attacks[sword], hands: 2 };
    const dagger = Object.entries(data.inventorylist).find(([, item]) => item.name === "Dagger")[1];
    dagger.location = "Backpack";
  });
  play(wizard.id, (data) => {
    data.slots.l1 = { ...data.slots.l1, used: 2, extra: 1 };
    data.slots.l3 = { ...data.slots.l3, used: 1 };
    data.ac = { ...data.ac, dexcap: "2", stat2: "intelligence" };
    data.hitdice = { ...data.hitdice, stat: "dexterity", stat2: "wisdom" };
    data.attunement = { class: 1, misc: 0 };
  });
  // A lone Warlock (Pact Magic: FG's pactmagicslots), and a Fighter 2 / Wizard 1 Elf of a lineage (classes and hit dice
  // spent each, the casters' slots, FG's racename and subracename).
  const warlock = await tool("kraken_build_character", { spec: { name: "Vex", species: "Tiefling", class: "Warlock", level: 3, scores: { strength: 8, dexterity: 14, constitution: 14, intelligence: 10, wisdom: 12, charisma: 16 }, spells: ["Eldritch Blast", "Hex"] } });
  play(warlock.id, (data) => {
    data.slots.l2 = { ...data.slots.l2, used: 1 };
  });
  const multi = await tool("kraken_build_character", { spec: { name: "Aelar", species: "Elf", class: "Fighter", level: 2, scores: { strength: 14, dexterity: 15, constitution: 13, intelligence: 14, wisdom: 10, charisma: 8 }, gear: [["Rapier", 1]] } });
  play(multi.id, (data) => {
    data.packages["id-00002"] = { name: "Wizard", packagetype: "Class", level: 1, hitdie: 6 };
    data.hitdice = { ...data.hitdice, used: 2 };
    data.ancestry = "High Elf";
    data.spells = ["Magic Missile"];
    data.prepared = { "magic-missile": 1 };
  });
  play(multi.id, (data) => {
    data.slots.l1 = { ...data.slots.l1, used: 1 };
  });
  assert(agent.records.get(warlock.id).data.spellcasting?.pact && agent.records.get(warlock.id).data.slots.l2?.used === 1 && agent.records.get(multi.id).data.level === 3 && agent.records.get(multi.id).data.hitdice.pools?.length === 2, "a Warlock's pact slots, a multiclass character");
  for (const made of [fighter, wizard, warlock, multi]) {
    const before = agent.records.get(made.id);
    const out = await tool("kraken_character_export", { id: made.id, format: "fg" });
    assert(/^<\?xml[^>]*\?>\s*<root version="[^"]+" release="[^"]+">\s*<character>/.test(out.text), `FG's root and character: ${out.text.slice(0, 200)}`);
    const fg = convertXml(out.text).character ?? convertXml(out.text).root?.character;
    assert(fg && fg.abilities.strength.saveprof !== undefined && fg.classes["id-00001"].hddie && fg.skilllist["id-00018"] && fg.hp.deathsavefail !== undefined, "FG 5E's charsheet fields");
    const back = await tool("kraken_character_import", { text: out.text });
    assert(back.format === "fg" && /D&D 5E/.test(back.report), `imported as 5E: ${back.report}`);
    const after = agent.records.get(back.id);
    assert(after.name === before.name, `name: ${after.name}`);
    const lost = differences(before.data, after.data);
    assert(lost.length === 0, `${before.name} round trip changed:\n  ${lost.join("\n  ")}`);
    for (const kind of ["armor", "weapons", "tools"]) assert(words(before.data.proficiencylist?.[kind]) === words(after.data.proficiencylist?.[kind]), `${kind} proficiencies: ${words(before.data.proficiencylist?.[kind])} -> ${words(after.data.proficiencylist?.[kind])}`);
    for (const [key, attack] of Object.entries(before.data.attacks)) assert(after.data.attacks[key]?.bonus === attack.bonus && after.data.attacks[key]?.damage === attack.damage, `${attack.name}: ${attack.bonus} ${attack.damage} -> ${JSON.stringify(after.data.attacks[key])}`);
    if (made === wizard) {
      const fireball = Object.values(fg.powers).find((power) => power.name === "Fireball");
      assert(fireball?.level === 3 && fireball.prepared === 1 && /^spells/i.test(fireball.group) && fg.powermeta.spellslots1.max === 5 && fg.powermeta.spellslots1.used === 2, `spells with their level, slots: ${JSON.stringify({ fireball, slots: fg.powermeta.spellslots1 })}`);
    } else if (made === warlock) {
      assert(fg.powermeta.pactmagicslots2?.max === 2 && fg.powermeta.pactmagicslots2.used === 1 && !fg.powermeta.spellslots1, `a Warlock's Pact Magic slots: ${JSON.stringify(fg.powermeta)}`);
    } else if (made === multi) {
      const rowsOf = Object.values(fg.classes).map((row) => `${row.name} ${row.level} ${row.hddie} ${row.hdused}`).join(", ");
      assert(rowsOf === "Fighter 2 1d10 2, Wizard 1 1d6 0" && fg.level === 3 && fg.race === "High Elf" && fg.racename === "Elf" && fg.subracename === "High Elf", `classes and lineage: ${rowsOf}; ${fg.race} / ${fg.racename} / ${fg.subracename}`);
    } else {
      const sword = Object.values(fg.weaponlist).find((weapon) => weapon.name === "Longsword");
      assert(sword?.prof === 1 && sword.handling === 1 && sword.damagelist["id-00001"].dice === "1d8" && /inventorylist\.id-/.test(sword.shortcut.recordname), `${book}: the longsword's weapon row: ${JSON.stringify(sword ?? Object.values(fg.weaponlist).map((weapon) => weapon.name))}`);
      assert(fg.defenses.ac.total === before.data.ac.total && 10 + fg.defenses.ac.armor + fg.defenses.ac.shield + before.data.abilities.dexterity.bonus + fg.defenses.ac.misc === before.data.ac.total, `FG's AC parts add up: ${JSON.stringify(fg.defenses.ac)}`);
      assert(fg.notes === before.data.notes, `notes with & and a new line: ${JSON.stringify(fg.notes)}`);
    }
    done.push(`${book}, ${before.name}: FG XML and back, the same character`);
  }

  // --- An FG 5E character (FG's own layout) read in whole ---
  const n = (tag, value) => `<${tag} type="number">${value}</${tag}>`;
  const s = (tag, value) => `<${tag} type="string">${value}</${tag}>`;
  const ability = (stat, score, prof) => `<${stat}>${n("score", score)}${n("bonus", Math.floor((score - 10) / 2))}${n("saveprof", prof)}</${stat}>`;
  const skill = (index, name, stat, prof, misc = 0) => `<id-0000${index}>${s("name", name)}${s("stat", stat)}${n("prof", prof)}${n("misc", misc)}</id-0000${index}>`;
  const power = (index, name, group, level, prepared, extra = "") => `<id-0000${index}>${s("name", name)}${s("group", group)}${level === null ? "" : n("level", level)}${n("prepared", prepared)}${extra}</id-0000${index}>`;
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<root version="4.7" release="8|CoreRPG:7"><character>
  ${s("name", "Tamsin Reedwater")}${s("race", "Halfling")}${s("background", "Acolyte")}${s("alignment", "Neutral Good")}${s("ideals", "Charity")}${n("exp", 900)}${n("inspiration", 1)}
  <abilities>${ability("strength", 10, 0)}${ability("dexterity", 14, 0)}${ability("constitution", 14, 0)}${ability("intelligence", 10, 0)}${ability("wisdom", 16, 1)}${ability("charisma", 12, 1)}</abilities>
  <classes><id-00001>${s("name", "Cleric")}${n("level", 3)}<hddie type="dice">d8</hddie>${n("hdused", 1)}${s("specialization", "Life Domain")}</id-00001></classes>
  <skilllist>${skill(1, "Insight", "wisdom", 1)}${skill(2, "Religion", "intelligence", 2)}${skill(3, "Medicine", "wisdom", 1, 1)}${skill(4, "Athletics", "dexterity", 0)}</skilllist>
  <hp>${n("total", 24)}${n("wounds", 5)}${n("temporary", 2)}${n("deathsavesuccess", 1)}${n("deathsavefail", 1)}</hp>
  <defenses><ac>${n("misc", 1)}${s("dexbonus", "max2")}</ac>${s("special", "Brave")}</defenses>
  <speed>${n("base", 25)}${n("misc", 5)}</speed>
  <powergroup><id-00001>${s("name", "Spells")}${s("stat", "wisdom")}${s("castertype", "memorization")}</id-00001></powergroup>
  <powers>${power(1, "Sacred Flame", "Spells", 0, 1)}${power(2, "Bless", "Spells", 1, 1)}${power(3, "Cure Wounds", "Spells", 1, 0)}${power(4, "Spiritual Weapon", "Spells", 2, 1)}${power(5, "Channel Divinity", "Class (Cleric)", null, 2, `${n("cast", 1)}${s("usesperiod", "enc")}`)}</powers>
  <powermeta><spellslots1>${n("max", 4)}${n("used", 3)}</spellslots1><spellslots2>${n("max", 2)}${n("used", 1)}</spellslots2></powermeta>
  <coins><id-00001>${s("name", "GP")}${n("amount", 15)}</id-00001><id-00002>${s("name", "SP")}${n("amount", 8)}</id-00002></coins>
  <inventorylist><id-00001>${s("name", "Mace")}${s("type", "Weapon")}${s("subtype", "Simple Melee Weapons")}${s("damage", "1d6 bludgeoning")}${n("carried", 2)}${n("count", 1)}${n("weight", 4)}</id-00001>
    <id-00002>${s("name", "Scale Mail")}${s("type", "Armor")}${s("subtype", "Medium Armor")}${n("ac", 14)}${s("dexbonus", "Yes (max 2)")}${n("carried", 2)}${n("count", 1)}</id-00002>
    <id-00003>${s("name", "Holy Symbol")}${s("type", "Adventuring Gear")}${n("carried", 1)}${n("count", 1)}<description type="formattedtext"><p>An amulet &amp; a sun.</p></description></id-00003></inventorylist>
  <weaponlist><id-00001>${s("name", "Mace")}${n("type", 0)}${n("prof", 1)}${n("handling", 0)}<shortcut type="windowreference"><class>item</class><recordname>....inventorylist.id-00001</recordname></shortcut></id-00001></weaponlist>
  <languagelist><id-00001>${s("name", "Common")}</id-00001><id-00002>${s("name", "Halfling")}</id-00002></languagelist>
  <proficiencylist><id-00001>${s("name", "Armor: Light armor, medium armor, shields")}</id-00001><id-00002>${s("name", "Weapons: Simple weapons")}</id-00002></proficiencylist>
  <featurelist><id-00001>${s("name", "Disciple of Life")}</id-00001></featurelist><traitlist><id-00001>${s("name", "Lucky")}</id-00001></traitlist>
</character></root>`;
  const made = await tool("kraken_character_import", { text: xml });
  const data = agent.records.get(made.id).data;
  const got = {
    class: `${data.packages["id-00001"].name} ${data.level} ${data.subclass}`,
    saves: [data.abilities.wisdom.save, data.abilities.charisma.save, data.abilities.strength.save],
    skills: [data.skills.insight.total, data.skills.religion.total, data.skills.medicine.total, data.skills.athletics.total],
    hp: [data.hp.total, data.hp.wounds, data.hp.temp, data.deathsaves.success, data.deathsaves.failure, data.hitdice.used],
    ac: [data.ac.total, data.ac.dexcap],
    speed: [data.speedtotal, data.specialdefenses],
    mace: [data.attacks["id-00001"]?.bonus, data.attacks["id-00001"]?.damage],
    spells: [data.spells.join(","), Object.keys(data.prepared).sort().join(",")],
    slots: [data.slots.l1.max, data.slots.l1.used, data.slots.l1.extra ?? 0, data.slots.l2.used],
    resource: JSON.stringify(Object.values(data.resources ?? {})),
    coins: Object.values(data.coins).map((coin) => `${coin.amount} ${coin.name}`).join(", "),
    gear: Object.values(data.inventorylist).map((item) => item.name).join(", "),
    words: [data.ideals, data.languages.join(","), data.features.join(","), data.traits.join(","), data.proficiencylist.armor.join(",")],
  };
  // FG's own numbers: proficiency +2; WIS save +5, CHA +3, STR +0; Insight +5, Religion (expertise) +4, Medicine +6,
  // Athletics by Dexterity +2; AC 14 + DEX (max 2) 2 + misc 1 = 17; speed 25 + 5; the mace +2 (STR 0 + 2), 1d6.
  const want = {
    class: "Cleric 3 Life Domain",
    saves: [5, 3, 0],
    skills: [5, 4, 6, 2],
    hp: [24, 5, 2, 1, 1, 1],
    ac: [17, "2"],
    speed: [30, "Brave"],
    mace: [2, "1d6"],
    spells: ["Sacred Flame,Bless,Cure Wounds,Spiritual Weapon", "bless,spiritual-weapon"],
    slots: [4, 3, 0, 1],
    resource: JSON.stringify([{ name: "Channel Divinity", max: 2, used: 1, period: "short" }]),
    coins: "15 GP, 8 SP",
    gear: "Mace, Scale Mail, Holy Symbol",
    words: ["Charity", "Common,Halfling", "Disciple of Life", "Lucky", "Light armor, medium armor, shields"],
  };
  for (const key of Object.keys(want)) assert(JSON.stringify(got[key]) === JSON.stringify(want[key]), `${key}: FG ${JSON.stringify(want[key])}, Maelstrom ${JSON.stringify(got[key])}`);
  done.push(`${book}, an FG 5E character: class, saves, skills (their ability), hit points and death saves, AC, speed, weapons, spells (prepared), slots, resources, coins, gear, words`);
} finally {
  await server.stop?.();
}
}
