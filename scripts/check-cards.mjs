// Chat damage cards (docs/targeting-actions-design.md 4.4, 4.5): a damage roll
// keeps a card of the creatures it landed on, each with what it took after its
// save and its resistance; the GM's buttons (x0, x1/2, x1, x2, heal) set what a
// creature takes now and only the difference lands; with autoApply off nothing
// lands until a button is pressed (Foundry's way); a chat roll dropped on a
// creature applies there: damage by its type, healing, an attack against its AC.
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";
import { SPELLS } from "../games/srd-5e/spells.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

let passed = 0;
function assert(condition, message) {
  if (!condition) throw new Error(message);
  passed += 1;
}

const server = createTableServer({ ruleset: "D&D 5E" });
const sockets = [];
try {
  const info = await server.listen({ port: 0, password: "" });
  const agent = server.agent;
  const ctx = { table: () => server };
  const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
  const ct = (args) => tool("kraken_combat", args);
  await agent.combat.ready;
  for (const name of ["Fireball", "Cure Wounds", "Fire Bolt"]) {
    const { __category, ...data } = SPELLS.find((item) => item.name === name);
    agent.records.create({ type: "spell", name, data }, agent.seat);
  }
  const abilities = Object.fromEntries(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].map((stat) => [stat, { score: 14, bonus: 2, save: 2 }]));
  const hagar = agent.records.create({ type: "character", name: "Hagar", owner: "", visibility: "all", data: { level: 5, hp: { total: 40, wounds: 0 }, ac: { total: 12 }, abilities, spellcasting: { stat: "intelligence", dc: 14, attack: 6 }, slots: { l1: { max: 4, used: 0 }, l3: { max: 3, used: 0 } } } }, agent.seat);
  const salamander = agent.records.create({ type: "npc", name: "Fire Imp", data: { hp: 60, ac: 14, damageresistances: "fire", abilities: { dexterity: { score: 10, bonus: 0 } } } }, agent.seat);
  const ogre = agent.records.create({ type: "npc", name: "Ogre", data: { hp: 80, ac: 11, abilities: { dexterity: { score: 8, bonus: -1 } } } }, agent.seat);
  await ct({ action: "add", recordId: hagar.id });
  await ct({ action: "add", recordId: salamander.id });
  await ct({ action: "add", recordId: ogre.id });
  let view = await ct({ action: "view" });
  const id = (name) => view.entries.find((entry) => entry.name === name).id;
  const wounds = (name) => agent.combat.vitals(agent.combat.entries().find((entry) => entry.name === name)).wounds;
  const dm = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${info.port}`);
    const inbox = [];
    ws.on("message", (data) => inbox.push(JSON.parse(data.toString())));
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", name: "DM", password: "", hostToken: info.hostToken })));
    setTimeout(() => resolve({ ws, inbox }), 300);
  });
  sockets.push(dm.ws);

  // Fireball at both: one roll (forced 8 x 4 = 32), the imp resists fire; both fail their saves.
  for (const name of ["Fire Imp", "Ogre"]) await ct({ action: "target", id: id("Hagar"), targetId: id(name) });
  agent.dice.force([1, 4, 4, 4, 4, 4, 4, 4, 4, 1]);
  await ct({ action: "cast", recordId: hagar.id, power: "Fireball" });
  const line = [...agent.chatLog(30)].reverse().find((item) => item.roll?.card && /Fireball/.test(item.roll.label));
  assert(line?.roll.apply?.targets.length === 2, `the damage roll keeps a card of its two creatures: ${JSON.stringify(line?.roll.apply)}`);
  const card = line.roll.apply;
  const imp = card.targets.find((row) => row.name === "Fire Imp");
  const ogreRow = card.targets.find((row) => row.name === "Ogre");
  assert(card.total === 32 && ogreRow.taken === 32 && imp.taken === 16 && /RESISTED fire/.test(imp.note), `32 on the ogre, 16 on the resistant imp: ${JSON.stringify(card)}`);
  assert(wounds("Ogre") === 32 && wounds("Fire Imp") === 16, "the wounds are on the tracker");
  await new Promise((resolve) => setTimeout(resolve, 300));
  const sent = [...dm.inbox].reverse().find((m) => m.type === "card" && m.card === line.roll.card);
  if (!sent) console.log([...new Set(dm.inbox.map((m) => m.type))], dm.inbox.find((m) => m.type === "ok")?.role, dm.inbox.length);
  assert(sent && sent.apply.targets.length === 2, "the GM's screen is told");

  // The buttons: the ogre made its save after all (x1/2): 16 comes back; x2 on the imp: resisted, 32.
  let after = (await ct({ action: "apply-card", card: line.roll.card, targetId: id("Ogre"), mult: 0.5 })).card;
  assert(wounds("Ogre") === 16 && after.targets.find((row) => row.name === "Ogre").taken === 16, `half: 16 given back: ${wounds("Ogre")}`);
  after = (await ct({ action: "apply-card", card: line.roll.card, targetId: id("Fire Imp"), mult: 2 })).card;
  assert(wounds("Fire Imp") === 32, `double, then resisted: 32: ${wounds("Fire Imp")}`);
  after = (await ct({ action: "apply-card", card: line.roll.card, targetId: id("Fire Imp"), mult: 0 })).card;
  assert(wounds("Fire Imp") === 0, "x0 takes it all back");
  // Audit 059: a 5 HP kobold the 32 killed stays dead at x1/2 (16 is still more than 5); x0 puts it back as it was.
  {
    const kobold = agent.records.create({ type: "npc", name: "Kobold", data: { hp: 5, ac: 12, abilities: { dexterity: { score: 14, bonus: 2 } } } }, agent.seat);
    await ct({ action: "add", recordId: kobold.id });
    view = await ct({ action: "view" });
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Kobold"), mult: 1 });
    assert(wounds("Kobold") === 5, `the kobold falls: ${wounds("Kobold")}`);
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Kobold"), mult: 0.5 });
    assert(wounds("Kobold") === 5, `x1/2 is still 16: it stays down, not healed back: ${wounds("Kobold")}`);
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Kobold"), mult: 0 });
    assert(wounds("Kobold") === 0, `x0: as it was before the roll: ${wounds("Kobold")}`);
  }
  // Hagar was not on it: the GM applies it to him too (he joins the card).
  after = (await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: 1 })).card;
  assert(wounds("Hagar") === 32 && after.targets.length === 4, "a creature not on the card joins it (the kobold joined too)");
  after = (await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: "heal" })).card;
  assert(wounds("Hagar") === 0, `heal: the damage given back and healed (capped at his wounds): ${wounds("Hagar")}`);
  // Healing taken back (x0 after heal) is not damage: no concentration save, no waking; his wounds as they were.
  {
    const hp = () => agent.records.get(hagar.id).data.hp;
    agent.records.update(hagar.id, { data: { hp: { wounds: 20 }, concentration: "Bless" } }, agent.seat);
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: "heal" });
    assert(wounds("Hagar") === 0, `healed his 20: ${wounds("Hagar")}`);
    agent.dice.force([1]);
    const said = agent.chatLog(400).length;
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: 0 });
    agent.dice.clearForced();
    assert(wounds("Hagar") === 20, `the healing taken back: ${wounds("Hagar")}`);
    // Healed, hurt again near his maximum, then the heal taken back: his wounds stop at his 40 hit points.
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: "heal" });
    agent.records.update(hagar.id, { data: { hp: { wounds: 35 } } }, agent.seat);
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: 0 });
    assert(wounds("Hagar") === 40, `no more wounds than hit points: ${wounds("Hagar")}`);
    agent.records.update(hagar.id, { data: { hp: { wounds: 20 }, deathsaves: { success: 0, failure: 0 } } }, agent.seat);
    assert(agent.records.get(hagar.id).data.concentration === "Bless" && !agent.chatLog(400).slice(said).some((item) => /Concentration/.test(item.roll?.label ?? item.text ?? "")), "no concentration save for healing taken back");
    // Damage taken back gives back the temporary hit points it took (they took the blow first).
    agent.records.update(hagar.id, { data: { hp: { wounds: 0, temp: 5 }, concentration: "" } }, agent.seat);
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: 0.5 });
    assert(hp().temp === 0 && hp().wounds === 11, `16 on 5 temporary: ${JSON.stringify(hp())}`);
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: 0 });
    assert(hp().temp === 5 && hp().wounds === 0, `x0: wounds and temporary hit points as they were: ${JSON.stringify(hp())}`);
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: 0.5 });
    await ct({ action: "apply-card", card: line.roll.card, targetId: id("Hagar"), mult: 0.25 });
    assert(hp().temp === 0 && hp().wounds === 3, `x1/4 after x1/2: 8 on 5 temporary: ${JSON.stringify(hp())}`);
    agent.records.update(hagar.id, { data: { hp: { wounds: 0, temp: 0 } } }, agent.seat);
  }

  // A single-use effect is used up by a spell's attack and by a concentration save, as by a weapon's attack.
  {
    const hagarEntry = () => agent.combat.entries().find((entry) => entry.name === "Hagar");
    const fxOn = () => hagarEntry().effects.map((effect) => effect.label);
    agent.combat.addEffect(id("Hagar"), { label: "Guided; ATK: 10", apply: "once" }, agent.seat);
    await ct({ action: "clear-targets", id: id("Hagar") });
    await ct({ action: "target", id: id("Hagar"), targetId: id("Ogre") });
    const attackTotal = () => [...agent.chatLog(60)].reverse().find((item) => /^\[ATTACK\].*Fire Bolt/.test(item.roll?.label ?? ""))?.roll.total;
    agent.dice.force([5, 1, 1]);
    await ct({ action: "cast", recordId: hagar.id, power: "Fire Bolt" });
    assert(attackTotal() === 5 + 6 + 10, `the first Fire Bolt has the +10: ${attackTotal()}`);
    assert(!fxOn().some((label) => /Guided/.test(label)), `used up by the spell's attack: ${fxOn()}`);
    agent.dice.force([5, 1, 1]);
    await ct({ action: "cast", recordId: hagar.id, power: "Fire Bolt" });
    assert(attackTotal() === 5 + 6, `the second has not: ${attackTotal()}`);
    agent.dice.clearForced();
    agent.records.update(hagar.id, { data: { concentration: "Bless", hp: { wounds: 0, temp: 0 } } }, agent.seat);
    agent.combat.addEffect(id("Hagar"), { label: "Steady; SAVE: 5", apply: "once" }, agent.seat);
    agent.dice.force([10]);
    await ct({ action: "damage", id: id("Hagar"), amount: 2 });
    agent.dice.clearForced();
    assert(!fxOn().some((label) => /Steady/.test(label)), `used up by the concentration save: ${fxOn()}`);
    agent.records.update(hagar.id, { data: { concentration: "", hp: { wounds: 0 } } }, agent.seat);
  }

  // Foundry's way: with autoApply off, a roll waits for its buttons.
  await tool("kraken_table_options", { autoApply: false });
  await ct({ action: "clear-targets", id: id("Hagar") });
  await ct({ action: "target", id: id("Hagar"), targetId: id("Ogre") });
  const before = wounds("Ogre");
  agent.dice.force([1, 3, 3, 3, 3, 3, 3, 3, 3]);
  await ct({ action: "cast", recordId: hagar.id, power: "Fireball" });
  assert(wounds("Ogre") === before, "nothing lands yet");
  const waiting = [...agent.chatLog(30)].reverse().find((item) => item.roll?.card && /Fireball/.test(item.roll.label));
  assert(waiting.roll.apply.auto === false && waiting.roll.apply.targets[0].mult === null, "the card waits");
  await ct({ action: "apply-card", card: waiting.roll.card, targetId: id("Ogre"), mult: 1 });
  assert(wounds("Ogre") === before + 24, `x1 lands 24: ${wounds("Ogre") - before}`);
  await tool("kraken_table_options", { autoApply: true });

  // A chat roll dropped on a creature: 10 fire on the imp (resisted: 5), 7 healing on the ogre, an attack of 13 vs the ogre's AC 11.
  const impBefore = wounds("Fire Imp");
  await ct({ action: "apply-roll", targetId: id("Fire Imp"), rollDrop: { kind: "damage", total: 10, type: "fire", name: "Torch" } });
  assert(wounds("Fire Imp") === impBefore + 5, "dropped fire damage is resisted");
  const ogreBefore = wounds("Ogre");
  await ct({ action: "apply-roll", targetId: id("Ogre"), rollDrop: { kind: "heal", total: 7, name: "Potion" } });
  assert(wounds("Ogre") === ogreBefore - 7, "dropped healing heals");
  const attack = (await ct({ action: "apply-roll", targetId: id("Ogre"), rollDrop: { kind: "attack", total: 13, natural: 9, name: "Longsword", by: "Hagar" } })).applied;
  assert(attack.hit && attack.ac === 11, "a dropped attack is compared with the AC");
  assert(agent.combat.entries().find((entry) => entry.name === "Hagar").hitOn?.[id("Ogre")] === "hit", "the attacker's next damage knows it hit");

  // The other cards each game prints: items, features, assets, aspects and stunts, special abilities;
  // pictures by kind (sci-fi weapons too).
  const { cardsFor: other, weaponKind: kindOf } = await import("../shared/cards/cards.mjs");
  const d20 = other({ inventorylist: { a: { name: "Potion of Healing", count: 2 }, b: { name: "Spell Scroll (Shield)", count: 1 }, c: { name: "Rope, hempen", count: 1 }, d: { name: "Potion of Climbing", count: 0 } }, features: ["Second Wind", "Channel Divinity", "Sneak Attack"] });
  const art = (list, kind) => list.filter((card) => card.kind === kind).map((card) => [card.name, card.artKey, card.group]);
  assert(JSON.stringify(art(d20, "item")) === JSON.stringify([["Potion of Healing", "potion", "Items"], ["Spell Scroll (Shield)", "scroll", "Items"]]), `d20 items: potions and scrolls, none at 0, no rope: ${JSON.stringify(art(d20, "item"))}`);
  assert(d20.find((card) => card.kind === "item").use === true, "an item card has Use");
  assert(JSON.stringify(art(d20, "feature").map((row) => row[1])) === JSON.stringify(["feature-martial", "feature-divine", "feature-skill"]), `feature pictures by name: ${JSON.stringify(art(d20, "feature"))}`);
  const cairn = other({ inventorylist: { a: { name: "Unseen Servant", kind: "spellbook", text: "An invisible servant." }, b: { name: "Bone talisman", kind: "relic" } } });
  assert(JSON.stringify(art(cairn, "item").map((row) => row[1])) === JSON.stringify(["cairn-spellbook", "cairn-relic"]), "Cairn's spellbook and relic");
  const iron = other({ assets: { a: { name: "Raven", category: "Companion" }, b: { name: "Sword", category: "Combat Talent" }, c: { name: "Starship", category: "Command Vehicle" } } });
  assert(JSON.stringify(art(iron, "asset").map((row) => row[1])) === JSON.stringify(["asset-companion", "asset-combat", "asset-starship"]), "Ironsworn and Starforged assets by category");
  const fate = other({ aspects: { high: "Wizard Private Eye", trouble: "Rivals in the Collegia" }, stunts: { a: { name: "Lore Master", text: "+2 to Lore when..." } } });
  assert(art(fate, "aspect").length === 2 && art(fate, "stunt").length === 1, "Fate's aspects and stunts");
  const forged = other({ playbook: "Cutter", abilities: [{ name: "Battleborn", text: "You may expend your special armor..." }] });
  assert(art(forged, "ability")[0]?.[1] === "forged-ability", "Forged's special abilities");
  assert(other({ abilities: { strength: { score: 10 } } }).length === 0, "a 5E sheet's abilities are not special abilities");
  assert(["Laser Pistol", "Plasma Rifle", "Frag Grenade", "Autopistol", "Longbow"].map((name) => kindOf(name.toLowerCase(), name === "Longbow" ? "ranged" : "")).join() === "energy,heavy,grenade,firearm,bow", "sci-fi weapon pictures");

  // AD&D 2E: spells per day by class (spellcasting), not 5E's slots: a mage's one 1st-level spell is a card to cast
  // until it is used (it read as spent, and Magic Missile was refused).
  {
    const { cardsFor: cards2e, restChanges } = await import("../shared/cards/cards.mjs");
    const mage = { spells: ["Magic Missile"], spellcasting: [{ class: "Mage", kind: "arcane", perday: [1, 0, 0], used: [0, 0, 0] }] };
    const book = [{ name: "Magic Missile", data: { level: 1, school: "Evocation" } }];
    const fresh = cards2e(mage, book)[0];
    assert(fresh.spent === false && fresh.slot === 1 && fresh.pool?.max === 1 && fresh.copies?.total === 1 && fresh.copies?.left === 1, `a 2E mage's spell, unused: ${JSON.stringify(fresh)}`);
    mage.spellcasting[0].used = [1, 0, 0];
    const usedUp = cards2e(mage, book)[0];
    assert(usedUp.spent === true && usedUp.copies?.used === 1 && usedUp.copies?.left === 0, "cast once: spent");
    assert(restChanges(mage).some((c) => c.path === "spellcasting.0.used"), "restChanges clears 2E spellcasting.used");

    // Multi-copy spell stacks: 3 Fireball casts before a long rest (5E slot pool & 2E memorized copies).
    const wizard5e = { spells: ["Fireball"], slots: { l3: { max: 3, used: 0 } } };
    const fbBook = [{ name: "Fireball", data: { level: 3, school: "Evocation" } }];
    let fb = cards2e(wizard5e, fbBook)[0];
    assert(fb.copies?.total === 3 && fb.copies?.used === 0 && fb.copies?.left === 3 && !fb.spent, `3 Fireball cards fresh: ${JSON.stringify(fb.copies)}`);
    wizard5e.slots.l3.used = 1;
    fb = cards2e(wizard5e, fbBook)[0];
    assert(fb.copies?.total === 3 && fb.copies?.used === 1 && fb.copies?.left === 2 && !fb.spent, `1 cast: 1 greyed in back, 2 coloured on top: ${JSON.stringify(fb.copies)}`);
    wizard5e.slots.l3.used = 3;
    fb = cards2e(wizard5e, fbBook)[0];
    assert(fb.copies?.total === 3 && fb.copies?.used === 3 && fb.copies?.left === 0 && fb.spent, `3 casts: all 3 greyed out: ${JSON.stringify(fb.copies)}`);
    assert(restChanges(wizard5e).some((c) => c.path === "slots.l3.used" && c.value === 0), "long rest restores 5E slots");

    // Memorized copies (AD&D 2E): 3 copies memorized, 2 cast today -> 1 left; rest clears spellrows cast.
    const memoMage = { spells: ["Fireball"], spellcasting: [{ class: "Mage", kind: "arcane", perday: [4, 3, 3], used: [0, 0, 2] }], spellrows: { r1: { name: "Fireball", memorized: 3, cast: 2 } } };
    const mfb = cards2e(memoMage, fbBook)[0];
    assert(mfb.copies?.total === 3 && mfb.copies?.used === 2 && mfb.copies?.left === 1 && !mfb.spent, `2E memorized stack: ${JSON.stringify(mfb.copies)}`);
    assert(restChanges(memoMage).some((c) => c.path === "spellrows.r1.cast" && c.value === 0), "long rest clears 2E spellrows cast");
  }

  console.log(`check-cards: ${passed} checks passed`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  for (const ws of sockets) ws.close();
  await server.stop();
}
