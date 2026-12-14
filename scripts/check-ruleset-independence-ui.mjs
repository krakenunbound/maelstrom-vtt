// Priority 2 Real Electron Desktop GUI Acceptance Test:
// Verifies external .kpack rulesets end-to-end in the real Electron 45.2.1 desktop UI:
//   - Iron Frontier: custom sidebar lists (Edges/Hindrances), declarative PackWindow (Marshal's Deck),
//     choose-records wizard, scoped sheet theme CSS variables, step-die/rating/clock/packAction clicks,
//     RollCard outcomeTone/diceBadges/displayTotal, Combat Tracker Action Card + customCols,
//     and Party Sheet customCols + party.attack:false.
//   - Velvet Nocturne: custom sidebar lists (Clans/Disciplines), allocate-points + choose-records wizard,
//     advancement.mode === "none" hiding Level on CharacterSelect, dark gothic scoped sheet theme,
//     and custom Hunt & Feed rest button in Supplies.
//
// Run after npm run build: node scripts/check-ruleset-independence-ui.mjs
import assert from "node:assert/strict";
import { join } from "node:path";
import { startKraken } from "./studio-agent-harness.mjs";
import {
  IRON_FRONTIER_GAME,
  IRON_FRONTIER_RECORDS,
  VELVET_NOCTURNE_GAME,
  VELVET_NOCTURNE_RECORDS,
  writePackZip,
} from "./lib/three-rulesets.mjs";

const errors = [];
function watch(page, tag) {
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(`${tag}: ${error.message}`));
}

// =========================================================================
// 1. IRON FRONTIER — Real Electron Desktop UI
// =========================================================================
{
  const port = 47511;
  const { app, page: gm, tool, profile, close } = await startKraken({
    name: "Iron Frontier GUI",
    ruleset: IRON_FRONTIER_GAME.name,
    port,
    preparePacks(packsDir) {
      writePackZip(packsDir, "iron-frontier", "Iron Frontier Core", IRON_FRONTIER_GAME, IRON_FRONTIER_RECORDS);
    },
  });
  watch(gm, "iron-frontier");
  try {
    console.log("Electron", await app.evaluate(() => process.versions.electron), "Iron Frontier", profile);
    await tool("kraken_books", { action: "activate", book: "Iron Frontier Core" });
    await tool("kraken_table_options", { diceInChat: true });

    // Custom sidebar lists (Edges, Hindrances) & declarative PackWindow (Marshal's Deck)
    const edgesBtn = gm.locator("nav.sidebar").getByRole("button", { name: "Edges", exact: true });
    const hindrancesBtn = gm.locator("nav.sidebar").getByRole("button", { name: "Hindrances", exact: true });
    const deckBtn = gm.locator("nav.sidebar").getByRole("button", { name: "Marshal's Deck", exact: true });
    await edgesBtn.waitFor();
    await hindrancesBtn.waitFor();
    await deckBtn.waitFor();

    // Open Edges list and verify custom records appear
    await edgesBtn.click();
    await gm.getByText("Quick Draw", { exact: true }).waitFor();
    await edgesBtn.click(); // close list

    // Create character via Character Wizard using multi-pick choose-records (Edges)
    await gm.locator('.sidebar [data-launch="characters"]').click();
    await gm.locator('[data-action="new-character"]').click();
    const wiz = gm.locator('[data-wizard="ironfrontier"]');
    await wiz.waitFor();
    await wiz.getByLabel("Character name").fill("Silas Vance");
    await wiz.locator(".wiz-multi-item", { hasText: "Quick Draw" }).click();
    await wiz.locator(".wiz-multi-item", { hasText: "Marksman" }).click();
    await wiz.getByRole("button", { name: /Finish|Create/i }).click();

    // Silas's sheet opens with scoped custom theme CSS variables
    const sheet = gm.locator('article[data-ruleset="packironfrontier"]').first();
    await sheet.waitFor();
    const accent = await sheet.evaluate((el) => getComputedStyle(el).getPropertyValue("--pack-accent").trim());
    assert.equal(accent, "#a8441e", "scoped sheet theme --pack-accent applied");

    // Test step-die widget: step Agility up d8 -> d10
    const agiDie = sheet.locator('[data-step-die="abilities.agility.die"]');
    await agiDie.locator('[aria-label="Step up agility die"]').click();
    await agiDie.locator(".cc-step-die-val", { hasText: "d10" }).waitFor();

    // Test rating widget: click pip 4 on Reputation
    const rep = sheet.locator('[data-rating="reputation"]');
    await rep.locator('[aria-label="Reputation 4 of 5"]').click();
    await sheet.locator('[data-rating="reputation"][data-rating-value="4"]').waitFor();

    // Test clock widget: click Wanted Heat clock (1 -> 2)
    await sheet.locator('[data-clock="heat"] button').click();
    await sheet.locator('[data-clock="heat"][data-clock-value="2"]').waitFor();

    // Test declarative packAction button: Spend Grit (3 -> 2)
    await sheet.locator('[data-action="spend-grit"]').click();
    await sheet.locator('[data-stepper="grit"] .cc-stepper-val', { hasText: "2" }).waitFor();

    // Roll exploding Trait + Wild Die (1d10! + 1d6!): force 10, explode 2 (=12) + Wild 4 -> RAISE with displayTotal 12!
    await tool("kraken_dice_force", { values: [10, 2, 4] });
    await sheet.locator('[data-roll-trait="agility"]').click();
    const critBadge = gm.locator('.roll-card .roll-result[data-outcome-tone="crit"]').last();
    await critBadge.waitFor();
    assert.equal((await critBadge.innerText()).trim(), "RAISE", "RollCard shows RAISE crit badge");
    const lastCard = gm.locator(".roll-card").last();
    assert.equal(await lastCard.getAttribute("data-total"), "12", "RollCard shows effective displayTotal 12");
    assert.ok((await lastCard.locator(".roll-badge").count()) >= 2, "RollCard shows Trait & Wild breakdown chips");

    // Open declarative Marshal's Deck PackWindow and run Spend Grit (2 -> 1)
    await deckBtn.click();
    const packWin = gm.locator('[data-pack-window="marshal-deck"]');
    await packWin.waitFor();
    await packWin.locator('[data-pack-window-action="spend-grit"]').click();
    await sheet.locator('[data-stepper="grit"] .cc-stepper-val', { hasText: "1" }).waitFor();
    await deckBtn.click(); // close PackWindow

    // Combat Tracker: Action Card badge + customCols (Parry, Grit)
    const status = await tool("kraken_status");
    const recsRes = await tool("kraken_records_list", { type: "character" });
    const silasRec = (recsRes.records ?? recsRes).find((r) => r.name === "Silas Vance");
    assert.ok(silasRec, "Silas Vance record exists");
    const npcsRes = await tool("kraken_records_list", { type: "npc" });
    const bandit = (npcsRes.records ?? npcsRes).find((r) => r.name === "Bandit Outlaw");
    await tool("kraken_combat", { action: "add", recordId: silasRec.id, faction: "friend" });
    await tool("kraken_combat", { action: "add", recordId: bandit.id, faction: "foe" });
    await gm.locator('.sidebar [data-launch="combat"]').click();
    const dealBtn = gm.locator('[data-action="init-all"]');
    await dealBtn.waitFor();
    assert.equal((await dealBtn.innerText()).trim(), "Deal Action Cards", "cards initiative labels Deal Action Cards");
    await tool("kraken_dice_force", { values: [54, 1] });
    await dealBtn.click();
    await gm.locator('[data-init-card="Joker ★"]').waitFor();
    await gm.locator('[data-ct-col="Parry"]').first().waitFor();
    await gm.locator('[data-ct-col="Grit"]').first().waitFor();

    // Party Sheet: customCols + party.attack: false
    await tool("kraken_party_edit", { members: [silasRec.id] });
    await gm.locator('.sidebar [data-launch="party"]').click();
    await gm.locator('[data-party-custom-col="Parry"]').waitFor();
    await gm.locator('[data-party-custom-col="Grit"]').waitFor();
    assert.equal(await gm.locator('[data-action="party-attack"]').count(), 0, "party.attack: false hides Party Attack");

    await gm.screenshot({ path: join(process.env.SHOT_DIR || profile, "iron-frontier-ui.png") });
    console.log("  OK: Iron Frontier real Electron GUI passed (campaign:", status.campaignId, ")");
  } finally {
    await close();
  }
}

// =========================================================================
// 2. VELVET NOCTURNE — Real Electron Desktop UI
// =========================================================================
{
  const port = 47512;
  const { app, page: gm, tool, profile, close } = await startKraken({
    name: "Velvet Nocturne GUI",
    ruleset: VELVET_NOCTURNE_GAME.name,
    port,
    preparePacks(packsDir) {
      writePackZip(packsDir, "velvet-nocturne", "Velvet Nocturne Core", VELVET_NOCTURNE_GAME, VELVET_NOCTURNE_RECORDS);
    },
  });
  watch(gm, "velvet-nocturne");
  try {
    console.log("Electron", await app.evaluate(() => process.versions.electron), "Velvet Nocturne", profile);
    await tool("kraken_books", { action: "activate", book: "Velvet Nocturne Core" });

    // Custom sidebar lists (Clans, Disciplines)
    await gm.locator("nav.sidebar").getByRole("button", { name: "Clans", exact: true }).waitFor();
    await gm.locator("nav.sidebar").getByRole("button", { name: "Disciplines", exact: true }).waitFor();

    // Character Wizard with choose-record (Clan), allocate-points (4 dots), and choose-records (2 Disciplines)
    await gm.locator('.sidebar [data-launch="characters"]').click();
    await gm.locator('[data-action="new-character"]').click();
    const wiz = gm.locator('[data-wizard="velvetnocturne"]');
    await wiz.waitFor();
    await wiz.getByLabel("Kindred name").fill("Lilith Thorne");
    await wiz.getByLabel("Choose clan").selectOption("Ventrue");
    const incWits = wiz.locator('[data-alloc-stat="wits"] [aria-label="Increase Wits"]');
    const incBrawn = wiz.locator('[data-alloc-stat="brawn"] [aria-label="Increase Brawn"]');
    const incPre = wiz.locator('[data-alloc-stat="presence"] [aria-label="Increase Presence"]');
    await incWits.click();
    await incWits.click();
    await incBrawn.click();
    await incPre.click();
    await wiz.locator('[data-points-left="0"]').waitFor();
    await wiz.locator(".wiz-multi-item", { hasText: "Dominate" }).click();
    await wiz.locator(".wiz-multi-item", { hasText: "Obfuscate" }).click();
    await wiz.getByRole("button", { name: /Finish|Complete/i }).click();

    // Dark gothic sheet theme + allocated ratings + Hunger clock + custom Hunt & Feed rest button!
    const sheet = gm.locator('article[data-ruleset="packvelvetnocturne"]').first();
    await sheet.waitFor();
    const accent = await sheet.evaluate((el) => getComputedStyle(el).getPropertyValue("--pack-accent").trim());
    assert.equal(accent, "#9f1239", "scoped dark gothic theme --pack-accent applied");
    await sheet.locator('[data-rating="wits"][data-rating-value="3"]').waitFor();
    await sheet.locator('[data-clock="hunger"][data-clock-value="2"]').waitFor();

    // Click custom declarative rest button "Hunt & Feed" (reduces Hunger 2 -> 0!)
    await sheet.locator('[data-action="rest-feed"]').click();
    await sheet.locator('[data-clock="hunger"][data-clock-value="0"]').waitFor();

    // CharacterSelect hides "Level X" when advancement.mode === "none"
    await gm.locator('.sidebar [data-launch="characters"]').click();
    const card = gm.locator(".charselect-card", { hasText: "Lilith Thorne" });
    await card.waitFor();
    assert.equal(await card.getByText(/Level \d+/).count(), 0, "CharacterSelect hides Level when advancement.mode === 'none'");

    await gm.screenshot({ path: join(process.env.SHOT_DIR || profile, "velvet-nocturne-ui.png") });
    console.log("  OK: Velvet Nocturne real Electron GUI passed");
  } finally {
    await close();
  }
}

assert.deepEqual(errors, [], `Page errors detected:\n${errors.join("\n")}`);
console.log("\nALL RULESET INDEPENDENCE ELECTRON GUI CHECKS PASSED (0 page errors).");
