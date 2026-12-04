// A Race, Background or Class dropped on a 5E sheet (kraken_character_apply, the sheet's dialog; shared/dnd5e/apply.mjs)
// gives what the 5E wizard builds: a character of bare scores given a class, a race and a background with the
// dialog's choices, in two orders, is the character kraken_build_character makes from the same choices (scores, saves,
// skills, languages, tools, feats, traits, features, proficiencies, size, speed, senses, hit points, hit dice, gear and
// coin). With Kraken's SRD 5.2.1 books (2024) and a Legacy (2014) race with two subraces and a Legacy background made
// here. Also: plan changes nothing, a missing choice and a second class are refused, a race replaced keeps what the
// old one gave.
//   node scripts/check-dnd5e-apply.mjs
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { importModule } = require("../electron/importers/fgModule.cjs");
const rules = await import("../shared/dnd5e/rules.mjs");

const problems = [];
const check = (condition, message) => {
  if (!condition) problems.push(message);
  return Boolean(condition);
};
const server = createTableServer({ ruleset: "D&D 5E" });
try {
  await server.listen({ port: 0, password: "" });
  const ctx = { table: () => server };
  const tool = async (name, args = {}) => {
    const result = await callTool(name, args, ctx);
    if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
    return JSON.parse(result.content[0].text);
  };
  const refused = async (name, args) => {
    try {
      const result = await callTool(name, args, ctx);
      return result.isError ? result.content[0].text : "";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  const agent = server.agent;
  for (const name of ["SRD 5.2.1 Player's Rules", "SRD 5.2.1 Creatures"]) importModule(agent.records, agent.seat, name);
  // A Legacy race with two subraces, and a Legacy background (FG 2014 records' shape).
  const make = (type, name, data) => agent.records.create({ type, name, visibility: "all", data }, agent.seat);
  make("race", "Testkin", { speed: "", traits: { a: { name: "Ability Score Increase", text: "<p>Your Constitution score increases by 2.</p>" }, b: { name: "Speed", text: "<p>Your base walking speed is 25 feet.</p>" }, c: { name: "Darkvision", text: "<p>You can see in dim light within 60 feet of you.</p>" }, d: { name: "Languages", text: "<p>You can speak, read, and write Common and Dwarvish.</p>" }, e: { name: "Size", text: "<p>Your size is Medium.</p>" } } });
  make("race_subrace", "Hill Testkin", { race: "Testkin", traits: { a: { name: "Ability Score Increase", text: "<p>Your Wisdom score increases by 1.</p>" }, b: { name: "Toughness", text: "<p>Your hit point maximum increases by 1, and it increases by 1 every time you gain a level.</p>" } } });
  make("race_subrace", "Mountain Testkin", { race: "Testkin", traits: { a: { name: "Ability Score Increase", text: "<p>Your Strength score increases by 2.</p>" } } });
  // A Legacy class (no kits in its record: its text's equipment list, or its starting wealth rolled), and a race whose
  // cantrip comes from a spell list the books do not have (a choice with nothing to offer).
  make("class", "Artificer", { hp: { hitdice: { text: "1d8 per artificer level" } }, proficiencies: { savingthrows: { text: "Constitution, Intelligence" }, skills: { text: "Choose two from Arcana, History, Investigation, Medicine, Nature, Perception, and Sleight of Hand" }, armor: { text: "Light armor, medium armor, shields" }, weapons: { text: "Simple weapons" } }, text: "<p>You start with the following equipment, in addition to the equipment granted by your background:</p><list><li>any two simple weapons</li><li>(a) a light crossbow or (b) a shortbow</li><li>leather armor</li></list>" });
  make("race", "Oddkin", { speed: "30 feet", traits: { a: { name: "Ability Score Increase", text: "<p>Your Intelligence score increases by 2.</p>" }, b: { name: "Odd Magic", text: "<p>You know one cantrip of your choice from the nosuch spell list.</p>" } } });
  make("background", "Test Hermit", { skill: "Medicine, Religion", languages: "One of your choice", tool: "Herbalism kit", equipment: "A scroll case, a winter blanket, and a pouch containing 5 gp", features: { a: { name: "Discovery", text: "<p>The quiet seclusion.</p>" } } });

  const SCORES = { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 };
  const blank = (name) => agent.records.create({ type: "character", name, owner: "", visibility: "gm", data: rules.derive({ ruleset: "dnd5e", abilities: Object.fromEntries(Object.entries(SCORES).map(([stat, score]) => [stat, { score }])) }) }, agent.seat).id;
  const recordOf = (type, name) => agent.records.list({ type }).find((record) => record.name === name);
  // The dialog's choices: each decision's first option (an ability option's first: +2 and +1), asked again until all are made.
  const choose = async (id, record, pick = 0, preset = {}) => {
    const choices = { ...preset };
    for (let round = 0; round < 40; round += 1) {
      const plan = await tool("kraken_character_apply", { id, record: record.id, plan: true, choices });
      let more = false;
      for (const item of plan.decisions) {
        // (A decision with nothing to offer does not hold the rest up.)
        if (item.options.includes(choices[item.id]) || item.options.length === 0) continue;
        choices[item.id] = item.options[Math.min(pick, item.options.length - 1)];
        more = true;
        break;
      }
      // A Legacy kit: each choice's first option, each "any simple weapon" its first item.
      const kit = plan.legacyKit;
      for (const [key, entry] of Object.entries(kit?.included ?? [])) if (entry.kind) choices[`kitpick:i${key}`] = entry.options[0];
      for (const [index, choice] of (kit?.choices ?? []).entries()) {
        choices[`kitpick:c${index}`] = "0";
        for (const [at, entry] of choice[0].entries()) if (entry.kind) choices[`kitpick:c${index}:${at}`] = entry.options[0];
      }
      if (!more) return { choices, plan };
    }
    throw new Error(`${record.name}: the choices never settle: ${JSON.stringify(choices)} ${JSON.stringify((await tool("kraken_character_apply", { id, record: record.id, plan: true, choices })).decisions)}`);
  };
  const of = (choices, type, page) => Object.entries(choices).filter(([key]) => key.startsWith(`${page}:`) && key.split(":").includes(type) && !key.endsWith(":asioption")).map(([, value]) => value);
  const kitPicksOf = (choices) => Object.fromEntries(Object.entries(choices).filter(([key]) => key.startsWith("kitpick:")).map(([key, value]) => [key.slice(8), value]));
  // The wizard's spec for the same choices (Wizard5e.tsx finish).
  const specOf = (name, cls, race, bg, picks) => {
    const ancestry = race.type === "race_subrace" ? race.name : picks.race.ancestry;
    const species = race.type === "race_subrace" ? race.data.race : race.name;
    const bg2024 = String(bg.data.version ?? "") === "2024";
    const increases = {};
    const addAsi = (choices, page) => {
      for (const [key, value] of Object.entries(choices)) {
        if (!new RegExp(`^${page}:.*asi:\\d+$`).test(key)) continue;
        increases[value.toLowerCase()] = (increases[value.toLowerCase()] ?? 0) + (/\+2/.test(picks.labels[key] ?? "") ? 2 : 1);
      }
    };
    if (bg2024) {
      addAsi(picks.background, "background");
      if (/option 2/i.test(picks.background["background:asioption"] ?? "")) for (const stat of String(bg.data.abilities).toLowerCase().split(/,\s*|\s+and\s+/).map((word) => word.trim()).filter(Boolean)) increases[stat] = (increases[stat] ?? 0) + 1;
    } else addAsi(picks.race, "species");
    const subclass = Object.entries(picks.class).find(([key]) => key.endsWith(":subclass"))?.[1];
    return {
      name,
      species,
      ...(ancestry ? { ancestry } : {}),
      ...(picks.race["species:size"] ? { size: picks.race["species:size"] } : {}),
      class: cls.name,
      ...(subclass ? { subclass } : {}),
      background: bg.name,
      level: 1,
      scores: SCORES,
      increases,
      skills: of(picks.class, "skill", "class"),
      speciesSkills: of(picks.race, "skill", "species"),
      backgroundSkills: of(picks.background, "skill", "background"),
      expertise: of(picks.class, "expertise", "class"),
      languages: [...of(picks.race, "language", "species"), ...of(picks.background, "language", "background")],
      tools: [...of(picks.race, "toolprof", "species"), ...of(picks.background, "toolprof", "background")],
      feats: [...of(picks.race, "feat", "species"), ...of(picks.class, "feat", "class"), ...of(picks.background, "feat", "background")],
      spells: of(picks.race, "cantrip", "species"),
      kits: { ...(/^[A-Z]$/.test(picks.class.kit ?? "") ? { class: picks.class.kit } : {}), ...(picks.background.kit ? { background: picks.background.kit } : {}) },
      kitPicks: { class: kitPicksOf(picks.class), background: kitPicksOf(picks.background) },
      ...(picks.wealth ? { wealth: picks.wealth } : {}),
    };
  };
  const sorted = (value) => [...(value ?? [])].map(String).sort();
  const view = (data) => ({
    abilities: Object.fromEntries(rules.STATS.map((stat) => [stat, `${data.abilities[stat].score}${data.abilities[stat].saveprof ? "s" : ""}`])),
    skills: Object.entries(data.skills).filter(([, row]) => row.prof).map(([key, row]) => `${key}:${row.prof}`).sort(),
    languages: sorted(data.languages),
    tools: sorted(data.proficiencylist?.tools),
    armor: data.proficiencylist?.armor,
    weapons: data.proficiencylist?.weapons,
    martial: data.proficiencies?.martial,
    feats: sorted(data.feats),
    traits: sorted(data.traits),
    features: sorted(data.features),
    spells: sorted(data.spells),
    who: [data.species, data.race, data.ancestry ?? "", data.background, data.subclass ?? "", data.size, data.speed, data.senses].join(" | "),
    hp: `${data.hp.total} (${data.hpperlevel ?? 0}/level)`,
    hitdice: `${data.hitdice.total}d${data.hitdice.die}`,
    level: data.level,
    packages: Object.values(data.packages).map((pkg) => `${pkg.name} ${pkg.level} d${pkg.hitdie}${pkg.subclass ? ` ${pkg.subclass}` : ""}`),
    // (Where a kit item goes, in the backpack or beside it, follows which kit came first: not compared.)
    gear: Object.values(data.inventorylist).map((item) => `${item.name} x${item.count} ${item.carried}`).sort(),
    coins: Object.values(data.coins).filter((coin) => coin.amount > 0).map((coin) => `${coin.amount} ${coin.name}`).sort(),
    ac: data.ac.total,
    attacks: Object.values(data.attacks ?? {}).map((attack) => `${attack.name} ${attack.bonus} ${attack.damage}`).sort(),
  });

  // Applies the three in an order, each with its dialog's choices, then compares with the wizard's build.
  const run = async (label, cls, race, bg, order) => {
    const id = blank(`Drop ${label}`);
    const picks = { class: {}, race: {}, background: {}, labels: {} };
    const sources = { class: cls, race, background: bg };
    for (const kind of order) {
      const { choices, plan } = await choose(id, sources[kind]);
      for (const item of plan.decisions) picks.labels[item.id] = item.label;
      picks[kind] = { ...choices, ...(kind === "race" && !choices.ancestry && race.type === "race" ? {} : {}) };
      const done = await tool("kraken_character_apply", { id, record: sources[kind].id, choices });
      check(done.summary.length > 0, `${label}: ${kind} applied says what it added`);
    }
    // A race with one subrace takes it without asking: the build names it too.
    if (race.type === "race" && !picks.race.ancestry) {
      const only = agent.records.list({ type: "race_subrace" }).filter((item) => String(item.data.race).toLowerCase() === race.name.toLowerCase());
      if (only.length === 1) picks.race.ancestry = only[0].name;
    }
    const spec = specOf(`Wizard ${label}`, cls, race, bg, picks);
    const built = await tool("kraken_build_character", { spec });
    check(built.problems.length === 0, `${label}: the wizard's build has no problems: ${JSON.stringify(built.problems)}`);
    const dropped = view(agent.records.get(id).data);
    const wizard = view(agent.records.get(built.id).data);
    for (const key of Object.keys(wizard)) check(JSON.stringify(dropped[key]) === JSON.stringify(wizard[key]), `${label} ${key}: dropped ${JSON.stringify(dropped[key])} vs wizard ${JSON.stringify(wizard[key])}`);
    console.log(`  ${label}: ${dropped.who}; ${dropped.hp} HP, AC ${dropped.ac}; ${Object.values(dropped.abilities).join(" ")}; ${dropped.gear.length} items, ${dropped.coins.join(" ")}`);
    return id;
  };

  const srdClasses = agent.records.list({ type: "class" }).filter((record) => record.name !== "Artificer");
  const srdSpecies = agent.records.list({ type: "race" }).filter((record) => !["Testkin", "Oddkin"].includes(record.name));
  const srdBackgrounds = agent.records.list({ type: "background" }).filter((record) => record.name !== "Test Hermit");
  // Every SRD class, two orders, a different race and background each time.
  for (const [index, cls] of srdClasses.entries()) {
    const race = srdSpecies[index % srdSpecies.length];
    const bg = srdBackgrounds[index % srdBackgrounds.length];
    await run(`${cls.name} (class first)`, cls, race, bg, ["class", "race", "background"]);
    await run(`${cls.name} (class last)`, cls, race, bg, ["race", "background", "class"]);
  }
  // The Legacy race (+2 CON, a subrace asked: Hill's +1 WIS and a hit point a level) and the Legacy background.
  const fighter = recordOf("class", "Fighter");
  const kin = recordOf("race", "Testkin");
  const hermit = recordOf("background", "Test Hermit");
  const legacy = await run("Fighter, Legacy race and background", fighter, kin, hermit, ["class", "race", "background"]);
  await run("Fighter, Legacy race last", fighter, kin, hermit, ["background", "class", "race"]);
  await run("Fighter, a subrace dropped", fighter, recordOf("race_subrace", "Mountain Testkin"), hermit, ["race", "class", "background"]);
  const legacyData = agent.records.get(legacy).data;
  check(legacyData.abilities.constitution.score === 15 && legacyData.senses === "Darkvision 60 ft" && legacyData.speed === "25 ft." && legacyData.features.includes("Discovery (Test Hermit)"), `the Legacy race's +2 CON, darkvision and speed; the background's feature: ${JSON.stringify(view(legacyData))}`);
  // A Legacy race with a 2024 background: the background gives the increases (the race's are not counted).
  await run("Fighter, Legacy race with a 2024 background", fighter, kin, srdBackgrounds[0], ["background", "race", "class"]);
  // The other way round: the 2024 background after the Legacy race takes the race's own increases off again.
  await run("Fighter, a 2024 background after a Legacy race", fighter, kin, srdBackgrounds[0], ["race", "class", "background"]);
  // A Legacy class's equipment list (a choice and "any two simple weapons" picked).
  const artificer = recordOf("class", "Artificer");
  await run("Artificer, Legacy kit", artificer, kin, hermit, ["class", "race", "background"]);
  // A race's choice with nothing to offer does not hold it up.
  await run("Fighter, a cantrip from no list", fighter, recordOf("race", "Oddkin"), hermit, ["race", "class", "background"]);
  {
    // A Legacy class's starting wealth: rolled by the host (dice fixed: 4+4+4+4+4 = 20, x10).
    const id = blank("Artificer wealth");
    const { choices, plan } = await choose(id, artificer, 0, { kit: "wealth" });
    check(plan.decisions.find((item) => item.id === "kit")?.options.join() === "equipment,wealth" && plan.wealthRoll === "5d4x10", `a Legacy class asks equipment or wealth (${plan.wealthRoll})`);
    await tool("kraken_dice_force", { values: [4, 4, 4, 4, 4] });
    await tool("kraken_character_apply", { id, record: artificer.id, choices });
    const data = agent.records.get(id).data;
    check(Object.values(data.coins).some((coin) => coin.name === "GP" && coin.amount === 200) && Object.keys(data.inventorylist).length === 0, `the wealth rolled, no kit: ${JSON.stringify(data.coins)}`);
  }

  // plan changes nothing; a choice missing or not allowed is refused; a second class is a level up.
  {
    const id = blank("Refusals");
    const before = JSON.stringify(agent.records.get(id).data);
    const plan = await tool("kraken_character_apply", { id, record: "Fighter", type: "class", plan: true });
    check(plan.kind === "class" && plan.decisions.some((item) => item.type === "skill") && JSON.stringify(agent.records.get(id).data) === before, `plan asks the class's skills and changes nothing: ${JSON.stringify(plan.decisions.map((item) => item.label))}`);
    check(/Still to choose/.test(await refused("kraken_character_apply", { id, record: "Fighter", type: "class", choices: {} })), "a class without its choices is refused");
    const skill = plan.decisions.find((item) => item.type === "skill");
    check(/Still to choose/.test(await refused("kraken_character_apply", { id, record: "Fighter", type: "class", choices: { [skill.id]: "Arcana" } })), "a skill not on the class's list is refused");
    check(JSON.stringify(agent.records.get(id).data) === before, "a refusal changes nothing");
    const { choices } = await choose(id, recordOf("class", "Fighter"));
    await tool("kraken_character_apply", { id, record: "Fighter", type: "class", choices });
    check(/level up/i.test(await refused("kraken_character_apply", { id, record: "Wizard", type: "class", choices: {} })), "a second class is refused: a level up");
    // A race replaced: the new one's name, traits added, the old one's kept.
    const elf = srdSpecies.find((record) => /elf/i.test(record.name)) ?? srdSpecies[0];
    const dwarf = srdSpecies.find((record) => /dwarf/i.test(record.name)) ?? srdSpecies[1];
    for (const race of [dwarf, elf]) {
      const picked = await choose(id, race);
      if (race === elf) check(picked.plan.replaces === dwarf.name && picked.plan.notes.length > 0, `${elf.name} on a ${dwarf.name}: says it replaces the Race (${JSON.stringify(picked.plan.notes)})`);
      await tool("kraken_character_apply", { id, record: race.id, choices: picked.choices });
    }
    const after = agent.records.get(id).data;
    check(after.species === elf.name && after.traits.length > Object.keys(elf.data.traits ?? {}).length, `the race replaced: ${after.species}, traits ${after.traits.join(", ")}`);
    // The same race again: the dialog says it adds what it gives once more.
    const again = await tool("kraken_character_apply", { id, record: elf.id, plan: true });
    check(!again.replaces && again.notes.some((note) => /already/.test(note)), `the same race again is said: ${JSON.stringify(again.notes)}`);
    // kraken_character_drop on a 5E sheet points a race to kraken_character_apply.
    check(/kraken_character_apply/.test(await refused("kraken_character_drop", { id, record: elf.id })), "kraken_character_drop sends a 5E race to kraken_character_apply");
  }
} catch (error) {
  problems.push(error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await server.close?.();
}
if (problems.length) {
  console.error(`DND5E_APPLY_FAIL ${problems.length}\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("DND5E_APPLY_OK");
process.exit(0);
