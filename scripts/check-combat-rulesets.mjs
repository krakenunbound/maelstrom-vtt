// A new game can own a complete combat exchange without a tracker identifier or
// a SIEGE library. Exercise the public tracker methods and both seats' views.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createCombat } = require("../electron/combat.cjs");
const { combatFor } = require("../electron/rulesetHooks.cjs");
const gm = { role: "dm", name: "Referee" };
const player = { role: "player", name: "A" };
const npc = { id: "n", type: "npc", name: "Runner", data: {} };
let active = "Relay";
const table = () => ({
  seat: gm,
  ruleset: () => active,
  records: { get: id => id === npc.id ? npc : null },
  say() {},
});
let factories = 0;
const relay = {
  create({ changed, find, mustGM, record }) {
    factories++;
    let passes = 0;
    return {
      setup: () => ({ hp: 7, ac: 4, init: 5 }),
      initiative(entries) {
        for (const entry of entries) entry.initresult = 60 - entry.init;
        changed();
      },
      view: () => ({ passes }),
      npcView: () => ({ attacks: [{ name: "Hand off" }] }),
      weapon(who, key, seat) {
        mustGM(seat);
        return { entry: find(who.entryId), damage: "1", name: key };
      },
      attack(plan) {
        passes++;
        return record(plan.entry).name;
      },
      damage: plan => plan.name,
      save: (who, stat) => stat === "pace" && who.init === 5,
      cast: (_, key) => key,
      adjustWounds: ({ wounds }) => Math.min(wounds, 2),
    };
  },
};
const make = () => createCombat({ table, combatFor: name => name === "Relay" ? relay : combatFor(name) });
const tracker = make();
await tracker.ready;
assert.equal(factories, 0);
const entry = await tracker.add({ recordId: npc.id }, gm);
const who = { entryId: entry.id };
await tracker.rollInit("all", gm);
assert.equal(entry.initresult, 55);
assert.equal(entry.hp, 7);
assert.equal(entry.ac, 4);
assert.equal(tracker.viewFor(gm).entries[0].attacks[0].name, "Hand off");
assert.equal(tracker.viewFor(player).entries[0].attacks, undefined);
await assert.rejects(tracker.attack(who, "pass", player, player.name));
assert.equal(await tracker.attack(who, "pass", gm, gm.name), "Runner");
assert.equal(await tracker.damageRoll(who, "pass", gm, gm.name), "pass");
assert.equal(await tracker.save(entry.id, "pace", 0, gm.name), true);
assert.equal(await tracker.cast(who, "sprint", "", gm, gm.name), "sprint");
await tracker.damage(entry.id, 5, gm);
assert.equal(entry.wounds, 2);
assert.equal(tracker.viewFor(player).entries[0].passes, 1);
assert.equal(factories, 1);
active = "Forged in the Dark";
await assert.rejects(tracker.rollInit("all", gm), /no initiative/i);
active = "Relay";
assert.equal(tracker.viewFor(player).entries[0].passes, 1);
const other = make();
await other.add({ recordId: npc.id }, gm);
assert.equal(other.viewFor(gm).entries[0].passes, 0);
assert.equal(factories, 2);

// The GM's displayed attack key must resolve through the same game's weapon handler.
active = "Apeira Astra";
npc.data.actions = { sprint: { name: "Sprint", desc: "Attack +2 (1d6)" } };
const runner = tracker.viewFor(gm).entries[0];
assert.deepEqual(runner.attacks.map(row => row.key), ["sprint"]);
const plan = tracker.weapon(who, runner.attacks[0].key, null, null, {}, gm);
assert.equal(plan.bonus, 2);
assert.equal(plan.damage, "1d6");
assert.equal(tracker.viewFor(player).entries[0].attacks, undefined);

const core = readFileSync(new URL("../electron/combat.cjs", import.meta.url), "utf8");
assert.doesNotMatch(core, /plays\(\)\.tracker|\btracker\(\)\s*===|ruleset\??\.?(?:\(\))?\s*===?\s*["']/);
assert.doesNotMatch(core, /(?:import|require)\(.*(?:dnd5e|dnd35|adnd2e|bfrpg|packGame|ironsworn|fateCombat|cairn|astra|mgt2)\b/i);
console.log("Combat hooks OK — custom game, seat permissions, campaign changes and isolated tables");
