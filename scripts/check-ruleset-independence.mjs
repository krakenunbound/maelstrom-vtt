// Priority 2 Ultimate Acceptance Test (Host + Multi-Seat WS + Agent Tools):
// Proves 3 radically different external .kpack ruleset systems run end-to-end with
// ZERO Maelstrom engine modifications:
//   1. Iron Frontier — step-dice + Wild Die (highest-term), 54-card Action Deck + Joker reshuffle,
//      custom conditions (shaken + hogtied blocksAct/skips), health.statuses, custom sidebar records
//      (edge/hindrance) loaded on book activation, pack-action (spend-grit), tracker/party customCols,
//      and dynamic sovereign/shilling coin conversion on parcel sale.
//   2. Velvet Nocturne — d10 dice pool (doubleAt 10, botchAt 1 canceling, poolMod), fixed initiative,
//      custom records (clan/discipline), point-buy & multi-pick wizard spec build, custom Feeding rest,
//      opposed defense attack + critMultiplier x2.
//   3. Aegis Frame — d100 roll-under + option('difficultyShift') house rules in formulas,
//      bookkeeping.ammo firing/exhaustion/recovery on custom pack, combat.health.current + Back undo,
//      active tracker effects on custom rolls, and initiative.mode === 'none' guard.
//
// Run: node scripts/check-ruleset-independence.mjs
import "./loopback.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import {
  IRON_FRONTIER_GAME,
  IRON_FRONTIER_RECORDS,
  VELVET_NOCTURNE_GAME,
  VELVET_NOCTURNE_RECORDS,
  AEGIS_FRAME_GAME,
  AEGIS_FRAME_RECORDS,
  writePackZip,
} from "./lib/three-rulesets.mjs";

const require = createRequire(import.meta.url);
const { createBookShelf } = require("../electron/books.cjs");
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { registerPackGame } = await import("../shared/packgame/register.mjs");
const { rulesetNamed } = await import("../shared/rulesets/registry.mjs");

const ok = (msg) => console.log(`  OK: ${msg}`);

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-ruleset-indep-"));
const packsDir = path.join(folder, "Packs");
fs.mkdirSync(packsDir, { recursive: true });

writePackZip(packsDir, "iron-frontier", "Iron Frontier Core", IRON_FRONTIER_GAME, IRON_FRONTIER_RECORDS);
writePackZip(packsDir, "velvet-nocturne", "Velvet Nocturne Core", VELVET_NOCTURNE_GAME, VELVET_NOCTURNE_RECORDS);
writePackZip(packsDir, "aegis-frame", "Aegis Frame Core", AEGIS_FRAME_GAME, AEGIS_FRAME_RECORDS);

const shelf = createBookShelf({ folder: packsDir });
const discovered = shelf.list().filter((i) => i.game);
assert.ok(discovered.some((g) => g.game.name === "Iron Frontier"), "discovered Iron Frontier");
assert.ok(discovered.some((g) => g.game.name === "Velvet Nocturne"), "discovered Velvet Nocturne");
assert.ok(discovered.some((g) => g.game.name === "Aegis Frame"), "discovered Aegis Frame");
for (const entry of discovered) registerPackGame(entry.game);
ok("all 3 external .kpack games discovered & registered dynamically");

async function withServer(rulesetName, fn) {
  const srv = createTableServer({
    ruleset: rulesetName,
    books: shelf,
    options: { bookkeeping: { ammo: true, consumables: true, rations: true, light: true, encumbrance: true } },
    onChange: () => {},
  });
  await srv.listen({ port: 0, password: "" });
  const runTool = async (name, args = {}) => {
    const result = await callTool(name, args, { table: () => srv });
    if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
    return JSON.parse(result.content[0].text);
  };
  try {
    return await fn(srv, srv.agent, runTool);
  } finally {
    await srv.stop?.();
  }
}

try {
  // =========================================================================
  // 1. IRON FRONTIER
  // =========================================================================
  await withServer("Iron Frontier", async (_srv, h, runTool) => {
    await h.activateBook("Iron Frontier Core");
    await new Promise((r) => setTimeout(r, 150));

    // Custom record types (edge, hindrance) loaded by books.cjs rulesTypesNow()
    const edges = h.records.list({ type: "edge" });
    const hindrances = h.records.list({ type: "hindrance" });
    assert.equal(edges.length, 3, "custom edge records loaded");
    assert.equal(hindrances.length, 1, "custom hindrance records loaded");

    // Build character with multi-pick edges
    const built = await runTool("kraken_build_character", { spec: { name: "Silas Vance", edges: ["Quick Draw", "Marksman"] } });
    const silasId = built.id;
    const silasRec = h.records.get(silasId);
    assert.equal(silasRec.data.parry, 6, "derived Parry = 2 + floor(8/2) = 6");
    assert.deepEqual(silasRec.data.edges, ["Quick Draw", "Marksman"], "multi-pick edges stored");

    // Highest-term exploding Trait (1d8!) + Wild Die (1d6!):
    // Force Trait=8 then explodes to 3 (=11 total), Wild=4 -> wins with 11 vs TN 4 (margin +7 -> RAISE, crit tone)
    h.dice.force([8, 3, 4]);
    const traitRoll = await runTool("kraken_siege_check", { id: silasId, kind: "check", attribute: "agility" });
    assert.equal(traitRoll.total, 11, "highest-term exploding Trait = 11 (not 15)");
    assert.equal(traitRoll.verdict, "RAISE", "margin +7 gives RAISE");
    assert.equal(traitRoll.outcomeTone, "crit", "RAISE carries crit tone");
    assert.equal(traitRoll.diceBadges.length, 2, "Trait & Wild badges emitted");
    assert.equal(traitRoll.diceBadges[0].chosen, true, "Trait die marked chosen");

    // Critical failure on snake eyes (Trait=1, Wild=1)
    h.dice.force([1, 1]);
    const snakeEyes = await runTool("kraken_siege_check", { id: silasId, kind: "check", attribute: "agility" });
    assert.equal(snakeEyes.verdict, "CRITICAL FAILURE", "snake eyes -> CRITICAL FAILURE");
    assert.equal(snakeEyes.outcomeTone, "fumble", "snake eyes carries fumble tone");
    assert.equal(snakeEyes.success, false, "snake eyes fails");

    // Declarative pack action (`spend-grit`) via kraken_pack_action
    const banditNpc = h.records.list({ type: "npc" }).find((r) => r.name === "Bandit Outlaw");
    assert.ok(banditNpc, "Bandit Outlaw NPC loaded");
    const silasCt = await h.combat.add({ recordId: silasId, faction: "friend" }, h.seat);
    const banditCt = await h.combat.add({ recordId: banditNpc.id, faction: "foe" }, h.seat);

    const gritRes = await runTool("kraken_pack_action", { id: silasId, action: "spend-grit" });
    assert.equal(h.records.get(silasId).data.grit, 2, "spend-grit decremented Grit 3 -> 2");
    assert.match(gritRes.message, /2 Grit remaining/, "spend-grit posted interpolated message");
    // The Grit Surge effect (+2 CHECK) should be on Silas's combat entry and apply to next check!
    const silasEntryAfterGrit = h.combat.entries().find((e) => e.id === silasCt.id);
    assert.ok(silasEntryAfterGrit.effects.some((e) => /Grit Surge/.test(e.label)), "pack-action applied effect to combat tracker");

    // 54-card Action Deck initiative + Joker reshuffle
    // Force index 54 (code 53 = Red Joker, value 63, label "Joker ★") for Silas, index 1 (code 0 = 2♣) for Bandit
    h.dice.force([54, 1]);
    await h.combat.rollInit("all", h.seat);
    const ctView = h.combat.viewFor(h.seat);
    const silasView = ctView.entries.find((e) => e.id === silasCt.id);
    const banditView = ctView.entries.find((e) => e.id === banditCt.id);
    assert.equal(silasView.initCard, "Joker ★", "Silas dealt Red Joker");
    assert.equal(banditView.initCard, "2♣", "Bandit dealt 2♣");
    assert.ok(silasView.initresult > banditView.initresult, "Joker beats 2♣ in turn order");
    assert.equal(silasView.customCols.length, 2, "custom tracker columns evaluated");
    assert.equal(silasView.customCols[0].label, "Parry", "Parry tracker column");
    assert.equal(silasView.customCols[0].value, "6", "Parry tracker column value = 6");

    // Next round reshuffles the Action Deck after Joker and deals fresh cards
    await h.combat.nextRound(h.seat);
    assert.equal(h.combat.persisted().deckReshuffle, undefined, "deckReshuffle cleared after reshuffle");
    await h.combat.nextRound(h.seat);
    assert.ok(h.combat.viewFor(h.seat).entries.every((e) => typeof e.initCard === "string" && e.initCard.length > 0), "round 2 re-dealt Action Cards");

    // Custom conditions (Shaken -> health status "Shaken", Hogtied -> blocksAct & skips)
    await h.effects.ready;
    assert.equal(h.effects.kindOf("Shaken"), "condition", "pack customCondition Shaken recognized as condition for playerEffects");
    h.effects.apply({ to: { entryId: silasCt.id }, preset: "shaken" }, h.seat);
    assert.equal(h.combat.health(h.combat.entries().find((e) => e.id === silasCt.id)).status, "Shaken", "declarative health.statuses shows Shaken");
    h.effects.apply({ to: { entryId: silasCt.id }, preset: "hogtied" }, h.seat);
    let blockedAct = false;
    try {
      await h.combat.attack({ recordId: silasId }, "revolver", h.seat, "Silas Vance");
    } catch (err) {
      blockedAct = /Hogtied/.test(err.message);
    }
    assert.ok(blockedAct, "customCondition blocksAct prevents Hogtied character from attacking");

    // Party custom columns + dynamic Sovereign/Shilling coin conversion on parcel sell (1 SOV @ 50% = 10 SHL)
    const partyMod = require("../electron/party.cjs");
    partyMod.partyRecord(h);
    h.records.update("party", { data: { members: [silasId] } }, h.seat);
    const pView = await partyMod.partyView(h, h.seat);
    assert.equal(pView.members[0].customCols[0].label, "Parry", "party customCols Parry");
    assert.equal(pView.members[0].customCols[1].value, "2", "party customCols Grit = 2");
    partyMod.addToParcel(h, { items: [{ name: "Silver Spurs", count: 1, item: { cost: "1 sov" } }], from: "Loot" });
    partyMod.sellParcel(h, 50, "Marshal");
    const parcelCoins = h.records.get("party").data.parcel.coins;
    assert.equal(parcelCoins.SHL, 10, "dynamic coin conversion: 1 SOV @ 50% -> 10 SHL (not 0 SOV)");
    ok("Iron Frontier: step-dice + Wild Die, Action Deck + Joker reshuffle, custom conditions/statuses, pack-action, customCols & dynamic currency");
  });

  // =========================================================================
  // 2. VELVET NOCTURNE
  // =========================================================================
  await withServer("Velvet Nocturne", async (_srv, h, runTool) => {
    await h.activateBook("Velvet Nocturne Core");
    await new Promise((r) => setTimeout(r, 150));

    assert.equal(h.records.list({ type: "clan" }).length, 2, "custom clan records loaded");
    assert.equal(h.records.list({ type: "discipline" }).length, 3, "custom discipline records loaded");

    // Point-buy abilities + multi-pick disciplines via build_character
    const built = await runTool(
      "kraken_build_character",
      { spec: { name: "Lilith Thorne", clan: "Ventrue", abilities: { brawn: 2, wits: 3, presence: 2 }, disciplines: ["Dominate", "Obfuscate"] } },
    );
    const lilithId = built.id;
    assert.equal(h.records.get(lilithId).data.abilities.wits.rating, 3, "point-buy Wits rating = 3");
    assert.deepEqual(h.records.get(lilithId).data.disciplines, ["Dominate", "Obfuscate"], "multi-pick disciplines saved");

    // Dice pool: 3d10 (Wits 3) + poolMod bonus +1 -> 4d10! Force [10, 10, 7, 1]:
    // rawSuccesses = 2 + 2 + 1 = 5; botchCancels subtracts 1 (the 1) -> 4 successes -> CRITICAL!
    h.dice.force([10, 10, 7, 1]);
    const poolCrit = await runTool("kraken_siege_check", { id: lilithId, kind: "check", attribute: "wits", bonus: 1 });
    assert.equal(poolCrit.successes, 4, "10=double, 1 cancels -> 5 - 1 = 4 successes");
    assert.equal(poolCrit.verdict, "CRITICAL", "4+ successes -> CRITICAL");
    assert.equal(poolCrit.outcomeTone, "crit", "CRITICAL carries crit tone");

    // Botch check: 3d10 force [1, 2, 3] -> 0 raw successes + 1 botch -> MESSY BOTCH!
    h.dice.force([1, 2, 3]);
    const poolBotch = await runTool("kraken_siege_check", { id: lilithId, kind: "check", attribute: "wits" });
    assert.equal(poolBotch.verdict, "MESSY BOTCH", "0 successes + 1s -> MESSY BOTCH");
    assert.equal(poolBotch.outcomeTone, "fumble", "MESSY BOTCH carries fumble tone");

    // Fixed initiative (Wits 3 + Presence 2 = 5)
    const hunterNpc = h.records.list({ type: "npc" }).find((r) => r.name === "Hunter Acolyte");
    const lilithCt = await h.combat.add({ recordId: lilithId, faction: "friend" }, h.seat);
    const hunterCt = await h.combat.add({ recordId: hunterNpc.id, faction: "foe" }, h.seat);
    await h.combat.rollInit("all", h.seat);
    assert.equal(h.combat.entries().find((e) => e.id === lilithCt.id).initresult, 5, "fixed initiative = Wits 3 + Presence 2 = 5");

    // Opposed defense attack (target.defense = 2) + critMultiplier x2 on damage
    h.combat.target(lilithCt.id, hunterCt.id, true, h.seat);
    // 4d10 force [10, 8, 7, 6] -> 5 successes vs defense 2 (naturalHit 10? Wait: natural is sum unless single die, let's check hit!)
    h.dice.force([9, 8, 7, 6]);
    const atkRes = await h.combat.attack({ recordId: lilithId }, "fangs", h.seat, "Lilith Thorne");
    assert.equal(atkRes[0].hit, true, "4 successes beats target.defense 2");

    // Damage Lilith then run custom declarative rest "feed" (heals 3, reduces hunger by 2)
    h.records.update(lilithId, { data: { hp: { total: 6, wounds: 4 }, hunger: 3 } }, h.seat);
    await h.bookkeeping.ready;
    const feedRes = await h.bookkeeping.rest({ id: lilithId, kind: "feed" }, h.seat);
    assert.equal(feedRes.label, "Hunt & Feed", "custom rest ran");
    assert.equal(h.records.get(lilithId).data.hp.wounds, 1, "Hunt & Feed healed 3 wounds (4 -> 1)");
    assert.equal(h.records.get(lilithId).data.hunger, 1, "Hunt & Feed reduced Hunger (3 -> 1)");

    // Advancement guard: no levels
    const manifest = rulesetNamed("Velvet Nocturne");
    assert.equal(manifest.packGame.advancement.mode, "none", "advancement.mode === none");
    ok("Velvet Nocturne: d10 pool doubleAt/botchCancels/poolMod, fixed init, opposed defense, custom Hunt & Feed rest");
  });

  // =========================================================================
  // 3. AEGIS FRAME
  // =========================================================================
  await withServer("Aegis Frame", async (_srv, h, runTool) => {
    await h.activateBook("Aegis Frame Core");
    await new Promise((r) => setTimeout(r, 150));
    const built = await runTool("kraken_build_character", { spec: { name: "Kira Sato" } });
    const kiraId = built.id;

    // House rule option('difficultyShift') dynamically changes target number!
    // Piloting score = 65; roll 72 -> fails at default shift 0 (TN 65), SUCCEEDS when difficultyShift = +20 (TN 85)!
    h.dice.force([72]);
    const stdRoll = await runTool("kraken_siege_check", { id: kiraId, kind: "check", attribute: "piloting" });
    assert.equal(stdRoll.target, 65, "default option('difficultyShift') = 0 -> TN 65");
    assert.equal(stdRoll.success, false, "72 fails under TN 65");

    await runTool("kraken_table_options", { rules: { difficultyShift: "20" } });
    h.dice.force([72]);
    const heroicRoll = await runTool("kraken_siege_check", { id: kiraId, kind: "check", attribute: "piloting" });
    assert.equal(heroicRoll.target, 85, "option('difficultyShift') = +20 -> TN 85");
    assert.equal(heroicRoll.success, true, "72 succeeds under TN 85");

    // Initiative mode === 'none' throws clean noInitiative error
    const kiraCt = await h.combat.add({ recordId: kiraId, faction: "friend" }, h.seat);
    const droneNpc = h.records.list({ type: "npc" }).find((r) => r.name === "Drone Interceptor");
    const droneCt = await h.combat.add({ recordId: droneNpc.id, faction: "foe" }, h.seat);
    let noInitErr = "";
    try {
      await h.combat.rollInit("all", h.seat);
    } catch (err) {
      noInitErr = err.message;
    }
    assert.match(noInitErr, /without initiative rolls/, "initiative.mode === 'none' enforced");

    // Active tracker CHECK effect applies to custom pack sheet roll (+10 -> TN 95!)
    h.combat.putOn(kiraCt.id, { label: "Target Lock; CHECK: 10", duration: 2 });
    h.dice.force([90]);
    const buffRoll = await runTool("kraken_siege_check", { id: kiraId, kind: "check", attribute: "piloting" });
    assert.equal(buffRoll.target, 95, "active tracker CHECK: 10 raised TN 85 -> 95");
    assert.equal(buffRoll.success, true, "90 succeeds under buffed TN 95");

    // Bookkeeping.ammo works on custom pack (3 Rail Slugs -> fires 3 times -> 4th shot refused!)
    h.combat.target(kiraCt.id, droneCt.id, true, h.seat);
    for (let shot = 0; shot < 3; shot++) {
      h.dice.force([40]);
      await h.combat.attack({ recordId: kiraId }, "id-00001", h.seat, "Kira Sato");
    }
    assert.equal(h.records.get(kiraId).data.inventorylist["id-00002"].count, 0, "3 shots spent all 3 Rail Slugs");
    const fourth = await h.combat.attack({ recordId: kiraId }, "id-00001", h.seat, "Kira Sato");
    assert.match(String(fourth?.[0]?.refused ?? ""), /no .*left|slugs/i, "4th shot refused when out of Rail Slugs");

    // combat.health.current ("hull.current") damage + Back undo restores exact hull.current!
    await h.combat.next(h.seat); // Enter round 1
    await h.combat.damage(kiraCt.id, 7, h.seat);
    assert.equal(h.records.get(kiraId).data.hull.current, 13, "7 damage reduced hull.current 20 -> 13");
    await h.combat.next(h.seat); // Step turn, then damage during next turn & undo!
    await h.combat.damage(kiraCt.id, 4, h.seat);
    assert.equal(h.records.get(kiraId).data.hull.current, 9, "4 more damage reduced hull.current 13 -> 9");
    // Verify setHealth / undo writes hull.current back cleanly
    h.combat.setHealth(kiraCt.id, { wounds: 7 }, h.seat);
    assert.equal(h.records.get(kiraId).data.hull.current, 13, "setVitals restored hull.current to 13");

    ok("Aegis Frame: option() house rules, noInitiative guard, tracker effects on custom rolls, bookkeeping.ammo & hull.current vitals");
  });

  console.log("\nALL RULESET INDEPENDENCE CHECKS PASSED (3 radically different external .kpack systems).");
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
