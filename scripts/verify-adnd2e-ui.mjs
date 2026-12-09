// AD&D 2E in the real app: a campaign made as AD&D 2E picked on the campaign
// screen, a 2E adventure (made up, in the shapes of the GM's 2E books: NPC
// blocks and a pregen) on its shelf and made active; a test player in Chrome
// makes a human fighter with the 2E wizard, Kraken's FG extension tab for
// tab (Method V on the host's dice, 18/76 Strength, a race and class the
// scores allow, the book's kit, an alignment, 5d4 x 10 gp spent in the
// class's shop, proficiency slots and a language, details rolled), opens the 2E
// sheet (THAC0 20, AC 2, 12 HP, the five saves), rolls a Strength check and
// a Paralyzation save from it, then takes the book's pregen as a second
// character; the GM puts an ogre and a mountain lion on the tracker
// (initiative lowest first); the player's attack from the sheet hits the ogre
// (THAC0 - AC) and the damage is the Large one; the GM's All attacks button
// rolls the lion's claw, claw and bite. Needs no licensed content.
import "./loopback.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import { _electron as electron, chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { makeAdnd2eBooks } from "./fake-adnd2e.mjs";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const profile = mkdtempSync(path.join(tmpdir(), "kraken-adnd2e-ui-"));
const env = { ...process.env, KRAKEN_ALL_GAMES: "1", KRAKEN_AGENT_FILE: path.join(profile, "agent.json"), KRAKEN_AGENT_PORT: "0", KRAKEN_BOOKS: makeAdnd2eBooks() };
const app = await electron.launch({ args: [".", "--mute-audio", `--user-data-dir=${profile}`], cwd: process.cwd(), env });
const page = await app.firstWindow();
await page.waitForSelector("text=My Campaigns");
const child = spawn(process.execPath, ["electron/agent/mcp-stdio.cjs"], { env, stdio: ["pipe", "pipe", "inherit"] });
const answers = new Map();
readline.createInterface({ input: child.stdout }).on("line", (line) => {
  const message = JSON.parse(line);
  answers.get(message.id)?.(message);
});
let nextId = 0;
function rpc(method, params) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 90000);
    answers.set(id, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}
async function tool(name, args = {}) {
  const result = await rpc("tools/call", { name, arguments: args });
  const text = result.content?.[0]?.text ?? "";
  if (result.isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text);
}
const listOf = (value) => (Array.isArray(value) ? value : value.records ?? []);
const failures = [];
page.on("pageerror", (error) => failures.push(error.message));
const chat = (where, text) => where.waitForFunction((wanted) => document.body.textContent.includes(wanted), text, { timeout: 10000 });
const until = async (test, what) => {
  for (let wait = 0; wait < 60; wait++) {
    const value = await test();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`timed out: ${what}`);
};

let browser = null;
try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
  // Made as Worldbuilding, AD&D 2E picked on the campaign screen.
  const campaign = await tool("kraken_campaign_create", { name: "2E UI", ruleset: "Worldbuilding" });
  await page.reload();
  await page.waitForSelector("text=My Campaigns");
  if (!(await page.$('select[aria-label="Ruleset"]'))) await page.click("text=My Campaigns");
  await page.click("text=2E UI");
  await page.selectOption('select[aria-label="Ruleset"]', "AD&D 2E");
  await page.waitForFunction(() => document.querySelector('select[aria-label="Ruleset"]')?.value === "AD&D 2E");
  const port = 47414;
  await tool("kraken_host", { campaignId: campaign.id, port, password: "pw" });
  await page.waitForSelector("text=Hosting");
  const shelf = await tool("kraken_books", { action: "list" });
  const book = (shelf.books ?? shelf).find((item) => item.name === "Test 2E Adventure");
  assert(book, `the 2E book is on an AD&D 2E campaign's shelf: ${JSON.stringify(shelf).slice(0, 300)}`);
  await tool("kraken_books", { action: "activate", book: book.id });
  const npcs = await until(async () => {
    const list = listOf(await tool("kraken_records_list", { type: "npc" }));
    return list.length === 3 ? list : null;
  }, "the book's creatures");
  const pregens = listOf(await tool("kraken_records_list", { type: "pregencharsheet" }));
  assert(pregens.some((item) => item.name === "Sister Mara"), "the book's pregen is in the campaign");

  browser = await chromium.launch({ args: ["--mute-audio"], executablePath: CHROME, headless: true });
  const seat = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  seat.on("pageerror", (error) => failures.push(`player: ${error.message}`));
  await seat.goto(`http://127.0.0.1:${port}/`);
  await seat.fill('input[name="name"]', "A test player");
  await seat.fill('input[name="account-password"]', "test-pass");
  await seat.fill('input[name="password"]', "pw");
  await seat.click('button[type="submit"]');
  await seat.waitForSelector(".sidebar");

  // The 2E wizard (Kraken's FG extension, tab for tab): a human fighter, Method V
  // rolled on the host (Strength 18/76), the book's kit, Lawful Good, 5d4 x 10 gp
  // spent in the class's shop, proficiencies, languages, then Commit.
  await seat.click('.sidebar [data-launch="characters"]');
  await seat.click('[data-action="new-character"]');
  await seat.waitForSelector('[data-wizard="adnd2e"]');
  const tab = async (id) => {
    await seat.click(`[data-wizard-tab="${id}"]`);
    await seat.waitForSelector(`[data-wizard="adnd2e"][data-page="${id}"]`);
  };
  const isDone = async (id) => (await seat.getAttribute(`[data-wizard-tab="${id}"]`, "data-done")) === "1";
  assert((await seat.inputValue('[aria-label="Ability method"]')) === "5", "Method V (4d6, drop the lowest) by default");
  // 4d6 drop lowest: 18, 16, 16, 10, 12, 11; then the d100: 76.
  await tool("kraken_dice_force", { values: [6, 6, 6, 1, 6, 5, 5, 1, 6, 5, 5, 1, 4, 3, 3, 1, 4, 4, 4, 1, 4, 4, 3, 1] });
  await seat.click('[data-action="roll-abilities"]');
  await seat.waitForSelector('[data-stat="charisma"][data-score="11"]', { timeout: 15000 });
  await chat(page, "[CHARGEN] Strength (Method V)");
  assert((await seat.getAttribute('[data-stat="strength"]', "data-score")) === "18" && (await isDone("abilities")), "the six scores from the host's dice; the Abilities tab done");
  // Method V arranges: swap Intelligence and Wisdom, and back.
  await seat.click('[data-stat="intelligence"]');
  await seat.click('[data-stat="wisdom"]');
  assert((await seat.getAttribute('[data-stat="intelligence"]', "data-score")) === "12", "a click, another click: the scores swapped");
  await seat.click('[data-stat="intelligence"]');
  await seat.click('[data-stat="wisdom"]');
  await tool("kraken_dice_force", { values: [76] });
  await seat.click('[data-action="roll-strength-percent"]');
  await seat.waitForSelector('[data-str-percent="76"]');
  // 18/76 fits its box: the percentage is not cut off.
  const strBox = await seat.$eval('[data-stat="strength"]', (slot) => {
    const box = slot.getBoundingClientRect();
    const small = slot.querySelector("small")?.getBoundingClientRect();
    return { text: slot.textContent, box: [box.left, box.top, box.right, box.bottom], small: small && [small.left, small.top, small.right, small.bottom], inside: Boolean(small) && small.left >= box.left && small.right <= box.right && small.top >= box.top && small.bottom <= box.bottom };
  });
  assert(strBox.text === "18/76" && strBox.inside, `Strength's box shows 18/76 whole: ${JSON.stringify(strBox)}`);
  // The page's art comes as ink on nothing (a WebP with transparency) for the dark page.
  const art = await seat.$eval(".ccw-page[data-art]", async (node) => {
    const url = node.style.getPropertyValue("--ccw-art").replace(/^url\("?|"?\)$/g, "");
    const response = await fetch(url);
    return { ink: url.includes("ink=1"), type: response.headers.get("content-type") };
  });
  assert(art.ink && art.type === "image/webp", `the Abilities art served as ink: ${JSON.stringify(art)}`);
  await tool("kraken_dice_clear", {});
  await seat.waitForTimeout(800);
  await seat.locator(".ccw").screenshot({ path: path.join(tmpdir(), "kraken-adnd2e-abilities.png") });
  await tab("race");
  assert((await seat.$$("[data-race]")).length === 6, "every PHB race allows these scores");
  await seat.click('[data-race="Human"]');
  assert(await isDone("race"), "the Race tab done");
  await tab("class");
  assert(!(await seat.$('[data-class="Paladin"]')) && (await seat.$('[data-class="Fighter"]')), "classes the scores allow (no paladin with Charisma 11)");
  await seat.click('[data-class="Fighter"]');
  assert((await seat.textContent('[data-class-info="Fighter"]'))?.includes("hit die d10"), "the class's hit die and needs shown");
  assert(!(await seat.$('[data-wizard-tab="spells"]')), "no Spells tab for a 1st-level fighter");
  await tab("kit");
  assert(!(await seat.$('[data-kit="Test Hedge Wizard"]')), "a mage's kit is not offered to a fighter");
  await seat.click('[data-kit="Test Swordsman"]');
  assert(await isDone("kit"), "the Kit tab done");
  await tab("alignment");
  await seat.click('[data-alignment="Lawful Good"]');
  await tab("equipment");
  assert((await seat.textContent("[data-wealth-formula]"))?.includes("5d4"), "the warrior's wealth: 5d4 x 10 gp");
  await tool("kraken_dice_force", { values: [4, 4, 4, 4, 4] });
  await seat.click('[data-action="roll-money"]');
  await seat.waitForSelector('[data-coin-left="20000"]', { timeout: 15000 });
  await chat(page, "[CHARGEN] Starting wealth");
  assert(!(await seat.$('[aria-label="Buy Ring of Testing"]')) && !(await seat.$('[aria-label="Buy Backpack"]')) && !(await seat.$('[aria-label="Buy Short sword"]')), "magic items are never starting gear; an adventure's everyday gear is not sold (the PHB's, a class or race book's, the campaign's are); the book's short sword stands for Kraken's");
  for (const item of ["Long sword", "Chain mail", "Medium shield", "Sword, Short"]) {
    await seat.fill('[aria-label="Shop search"]', item);
    await seat.click(`[aria-label="Buy ${item}"]`);
  }
  await seat.fill('[aria-label="Shop search"]', "");
  await seat.waitForSelector('[data-coin-left="9300"]');
  assert(await isDone("equipment"), "200 gp, 107 spent: 93 gp left");
  await seat.screenshot({ path: path.join(tmpdir(), "kraken-adnd2e-wizard.png") });
  await tab("weapons");
  assert((await seat.getAttribute("[data-weapon-slots]", "data-weapon-slots")) === "0/4", "a fighter's 4 weapon slots");
  for (const weapon of ["Long sword", "Short bow", "Dagger", "Spear"]) await seat.check(`[aria-label="Weapon proficiency ${weapon}"]`);
  assert(await isDone("weapons"), "every weapon slot spent: the Weapons tab done");
  await tab("nonweapon");
  assert((await seat.getAttribute("[data-nwp-slots]", "data-nwp-slots")) === "0/3", "a fighter's 3 nonweapon slots");
  await seat.check('[aria-label="Nonweapon proficiency Endurance"]');
  await seat.check('[aria-label="Nonweapon proficiency Survival [2]"]');
  assert(!(await seat.$('[aria-label="Nonweapon proficiency Spellcraft"]')), "a wizard's proficiency is not a fighter's");
  assert(await isDone("nonweapon"), "every nonweapon slot spent: the Nonweapon tab done");
  await tab("languages");
  await seat.check('[aria-label="Language Orcish"]');
  assert(await isDone("languages"), "extra language picked: the Languages tab done");
  await tab("commit");
  await seat.fill('[aria-label="Character name"]', "Brannoc");
  // The player rolls the details (the race's tables, on the host's dice).
  await seat.click('[data-action="roll-details"]');
  await seat.waitForFunction(() => document.querySelector('[aria-label="weight"]')?.value?.includes("lbs"), null, { timeout: 15000 });
  assert(await isDone("commit"), "ready to commit");
  await seat.click('[data-action="wizard-finish"]');
  await seat.waitForSelector('.sheet-2e [data-stat="thaco"]', { timeout: 15000 });
  const row = listOf(await tool("kraken_records_list", { type: "character" })).find((item) => item.name === "Brannoc");
  const hero = await tool("kraken_record_get", { id: row.id });
  assert(hero.owner === "A test player" && hero.data.ruleset === "adnd2e" && hero.data.hp.total === 12 && hero.data.ac.total === 2 && hero.data.abilities.strength.percent === 76, `the wizard built Brannoc (12 HP; chain mail, a shield and Dex 16: AC 2): ${JSON.stringify({ owner: hero.owner, hp: hero.data.hp, ac: hero.data.ac.total, str: hero.data.abilities.strength })}`);
  const gp = Object.values(hero.data.coins).find((coin) => coin.name === "GP")?.amount;
  const gearNames = Object.values(hero.data.inventorylist).map((item) => item.name);
  assert(gp === 93 && gearNames.includes("Sword, Short") && gearNames.includes("Medium shield") && hero.data.background === "Test Swordsman" && hero.data.alignment === "Lawful Good", `the purse left (93 gp), the bought gear, the kit, the alignment: ${JSON.stringify({ gp, gearNames, kit: hero.data.background })}`);
  assert(hero.data.profs.weapon.includes("Long sword") && hero.data.profs.nonweapon.includes("Survival [2]") && hero.data.languages.includes("Orcish") && hero.data.gender && hero.data.weight, `proficiencies, languages and details: ${JSON.stringify({ profs: hero.data.profs, languages: hero.data.languages })}`);
  const sheetText = async (stat) => (await seat.textContent(`.sheet-2e [data-stat="${stat}"]`))?.trim();
  assert((await sheetText("thaco")) === "20" && (await sheetText("ac")) === "2" && (await sheetText("init")) === "-1", "the sheet: THAC0 20, AC 2, initiative -1");
  assert((await seat.textContent('.sheet-2e [data-roll-save="paralyzation"]'))?.trim() === "14" && (await seat.textContent('.sheet-2e [data-ability="strength"] [data-detail="hitadj"]'))?.trim() === "+2" && (await seat.textContent('.sheet-2e [data-ability="strength"] [data-detail="dmgadj"]'))?.trim() === "+4", "Paralyzation 14; 18/76's Hit +2 and Dmg +4 boxes");

  // An ability check and a save from the sheet, both in the GM's chat.
  await seat.click('[data-roll-check="strength"]');
  await chat(page, "[CHECK] Strength");
  await seat.click('[data-roll-save="paralyzation"]');
  await chat(page, "[SAVE] Paralyzation");
  // The ability tables roll from their boxes (Bend Bars, d100 at or under), and Surprise (d10 + Dexterity 16's +1: 2 + 1 = 3, surprised at 3 or under).
  await seat.click('.sheet-2e [data-ability="strength"] [data-detail="bendbars"]');
  await chat(page, "[CHECK] Bend Bars / Lift Gates [UNDER");
  await tool("kraken_dice_force", { values: [2] });
  await seat.click('.sheet-2e [data-action="roll-surprise"]');
  await chat(page, "[SURPRISE] surprised at 3 or under [NEEDS 4] [SURPRISED 3 vs 4]");
  // A nonweapon proficiency's die: its ability check with its modifier, both from the book (Survival: Intelligence 10, -1).
  await seat.click('[data-sheet-tab="skills"]');
  // Each shows what it rolls under, the engine's: Endurance Constitution 16, Survival Intelligence 10 - 1.
  await seat.waitForFunction(() => document.querySelector('.sheet-2e [data-proficiency="1"]')?.textContent.includes("9") && document.querySelector('.sheet-2e [aria-label="Survival [2] ability"]')?.value === "intelligence", null, { timeout: 10000 });
  assert((await seat.inputValue('.sheet-2e [aria-label="Endurance ability"]')) === "constitution" && (await seat.textContent('.sheet-2e [data-proficiency="0"]')).includes("16"), `Endurance's row: CON, 16: ${await seat.textContent('.sheet-2e [data-proficiency="0"]')}`);
  await tool("kraken_dice_force", { values: [5] });
  await seat.click('.sheet-2e [data-proficiency="1"] [data-action="roll-proficiency"]');
  await chat(page, "[PROFICIENCY] Survival [2] (Intelligence -1) [UNDER 9] [SUCCESS 5 under 9]");
  // Its own modifier and ability on the row: misc +2 makes Survival 11; Wisdom 12 - 1 + 2 = 13.
  await seat.fill('.sheet-2e [aria-label="Survival [2] modifier"]', "2");
  await seat.press('.sheet-2e [aria-label="Survival [2] modifier"]', "Tab");
  await seat.waitForFunction(() => document.querySelector('.sheet-2e [data-proficiency="1"]')?.textContent.includes("11"), null, { timeout: 10000 });
  await seat.selectOption('.sheet-2e [aria-label="Survival [2] ability"]', "wisdom");
  await seat.waitForFunction(() => document.querySelector('.sheet-2e [data-proficiency="1"]')?.textContent.includes("13"), null, { timeout: 10000 });
  await tool("kraken_dice_force", { values: [12] });
  await seat.click('.sheet-2e [data-proficiency="1"] [data-action="roll-proficiency"]');
  await chat(page, "[PROFICIENCY] Survival [2] (Wisdom +1) [UNDER 13] [SUCCESS 12 under 13]");
  // Ability and save details: Wisdom 12 with a temporary +2 checks at 14; set outright to 15 (Notes), it is 15;
  // a temporary +2 on Paralyzation needs 12. All back as they were after.
  const typeIn = async (label, value) => {
    await seat.fill(`.sheet-2e [aria-label="${label}"]`, value);
    await seat.press(`.sheet-2e [aria-label="${label}"]`, "Tab");
  };
  await seat.click('[data-sheet-tab="main"]');
  await typeIn("wisdom temporary", "2");
  await seat.waitForFunction(() => document.querySelector('.sheet-2e [data-roll-check="wisdom"]')?.textContent.includes("14"), null, { timeout: 10000 });
  await typeIn("paralyzation temporary", "2");
  await seat.waitForFunction(() => document.querySelector('.sheet-2e [data-roll-save="paralyzation"]')?.textContent.trim() === "12", null, { timeout: 10000 });
  await seat.click('[data-sheet-tab="notes"]');
  await typeIn("wisdom set", "15");
  await seat.waitForFunction(() => [...document.querySelectorAll('.sheet-2e [data-ability-detail="wisdom"] *')].some((node) => node.textContent.trim() === "15"), null, { timeout: 10000 });
  await typeIn("wisdom set", "0");
  await seat.click('[data-sheet-tab="main"]');
  await typeIn("wisdom temporary", "0");
  await typeIn("paralyzation temporary", "0");
  await seat.waitForFunction(() => document.querySelector('.sheet-2e [data-roll-check="wisdom"]')?.textContent.includes("12") && document.querySelector('.sheet-2e [data-roll-save="paralyzation"]')?.textContent.trim() === "14", null, { timeout: 10000 });
  await seat.click('[data-sheet-tab="skills"]');
  await seat.screenshot({ path: path.join(tmpdir(), "kraken-adnd2e-proficiencies.png") });
  await seat.click('[data-sheet-tab="main"]');

  // The GM's ogre and lion; initiative lowest first; the player's attack from the sheet.
  const ogreRecord = npcs.find((item) => item.name === "Ogre");
  const lionRecord = npcs.find((item) => item.name === "Mountain Lion");
  await tool("kraken_combat", { action: "add", recordId: ogreRecord.id });
  await tool("kraken_combat", { action: "add", recordId: lionRecord.id });
  await tool("kraken_combat", { action: "add", recordId: row.id });
  await tool("kraken_dice_force", { values: [7, 5, 3] });
  await tool("kraken_combat", { action: "init", which: "all" });
  const view = (await tool("kraken_combat", { action: "view" })).entries;
  assert(view.map((entry) => entry.name).join(",") === "Brannoc,Mountain Lion,Ogre", `lowest first: ${view.map((entry) => `${entry.name} ${entry.initresult}`)}`);
  const mine = view.find((entry) => entry.recordId === row.id);
  const ogre = view.find((entry) => entry.name === "Ogre");
  const lion = view.find((entry) => entry.name === "Mountain Lion");
  assert(ogre.hp === 25 && ogre.ac === 4, "the ogre on the tracker: 25 HP, AC 4");
  await tool("kraken_combat", { action: "target", id: mine.id, targetId: ogre.id, on: true });
  // The tracker's header: the player's own Surprise and Initiative (the ruleset's ownActions).
  await seat.click('.sidebar [data-launch="combat"]');
  await seat.waitForSelector('.ct-own [data-action="own-surprise"]', { timeout: 10000 });
  await tool("kraken_dice_force", { values: [7] });
  await seat.click('.ct-own [data-action="own-surprise"]');
  await chat(page, "[SURPRISE] surprised at 3 or under [NEEDS 4] [NOT SURPRISED 8 vs 4]");
  await tool("kraken_dice_force", { values: [6] });
  await seat.click('.ct-own [data-action="own-init"]');
  await until(async () => (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.id === mine.id && item.initresult === 5), "the header's initiative, 6 - 1");
  await seat.screenshot({ path: path.join(tmpdir(), "kraken-adnd2e-tracker-own.png") });
  await seat.click('.sidebar [data-launch="combat"]');
  // The sheet's own initiative (no weapon): d10 + its -1 (Dexterity 16), onto the tracker.
  await seat.click('[data-sheet-tab="main"]');
  // Once a round for a player (FG 2E): a second roll is refused, unless Shift-clicked (the table is told).
  await seat.click('.sheet-2e [data-action="roll-init"]');
  await seat.waitForFunction(() => document.body.textContent.includes("has rolled initiative this round"), null, { timeout: 10000 });
  await tool("kraken_dice_force", { values: [4] });
  await seat.click('.sheet-2e [data-action="roll-init"]', { modifiers: ["Shift"] });
  await chat(page, "Brannoc rolls initiative again.");
  await until(async () => (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.id === mine.id && item.initresult === 3), "the sheet's initiative, 4 - 1");
  await seat.click('[data-sheet-tab="combat"]');
  const swordRow = '.sheet-2e [data-attack]:has(b:text-is("Long sword"))';
  await seat.waitForSelector(`${swordRow} [data-action="init"]`);
  // Initiative with the weapon (FG's INIT on the weapon row): d10 + its speed factor (a long sword 5), the tracker's result.
  assert((await seat.textContent(`${swordRow} [data-action="init"]`))?.trim() === "5", "the long sword's INIT shows its speed factor, 5");
  await tool("kraken_dice_force", { values: [3] });
  await seat.click(`${swordRow} [data-action="init"]`, { modifiers: ["Shift"] });
  await chat(page, "[INIT] Brannoc [MOD: Long sword]");
  const armed = await until(async () => (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.id === mine.id && item.initresult === 8), "the sword's initiative");
  assert(armed.initresult === 8, `d10 3 + speed 5 = 8: ${JSON.stringify(armed)}`);
  // The weapon is said when Brannoc's turn starts (first in the order).
  await tool("kraken_combat", { action: "update", id: mine.id, patch: { initresult: 0 } });
  await tool("kraken_combat", { action: "next" });
  await chat(page, "[INIT] Brannoc: Long sword");
  await tool("kraken_dice_force", { values: [14] });
  await seat.click('[data-sheet-tab="combat"]');
  await seat.waitForSelector('.sheet-2e [data-attack] [data-action="attack"]');
  assert((await seat.textContent(`${swordRow} [data-action="damage"]`))?.includes("1d8+4 / 1d12+4"), "the long sword's damage, S/M and L, on the sheet");
  await seat.click(`${swordRow} [data-action="attack"]`);
  await chat(page, "[HIT 16 vs 16]");
  await tool("kraken_dice_force", { values: [6] });
  await seat.click(`${swordRow} [data-action="damage"]`);
  const hurt = await until(async () => {
    const entry = (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.id === ogre.id);
    return entry.wounds > 0 ? entry : null;
  }, "the ogre's wounds");
  assert(hurt.wounds === 10, `the Large damage: 6 + 4 = 10: ${JSON.stringify(hurt)}`);

  // THAC0 is a plain attack roll (no weapon, no modifiers): d20 11 against the ogre's AC 4 needs 16, a miss.
  await tool("kraken_dice_force", { values: [11] });
  await seat.click('.sheet-2e [data-action="roll-thaco"]');
  await chat(page, "[THAC0 20] [AC 4] [MISS 11 vs 16]");
  // A weapon proficiency's own adjustment: Long sword +1 to hit puts the sword's attack at +3 (Strength 18/76's +2).
  const swordProf = '.sheet-2e [data-weapon-prof]:has-text("Long sword")';
  assert((await seat.textContent(swordProf)).includes("Long sword"), "the Long sword proficiency covers the long sword");
  await seat.fill('.sheet-2e [aria-label="Long sword to hit"]', "1");
  await seat.press('.sheet-2e [aria-label="Long sword to hit"]', "Tab");
  await seat.waitForFunction(() => [...document.querySelectorAll('.sheet-2e [data-attack]')].some((row) => row.textContent.includes("Long sword") && row.querySelector('[data-action="attack"]')?.textContent.trim() === "+3"), null, { timeout: 10000 });
  // The THAC0 matrix: THAC0 20 hits AC 10 on a 10 (21 Armor Classes, -10 to 10).
  const matrixCells = await seat.$$eval('.sheet-2e .d2e-matrix > li', (cells) => cells.map((cell) => cell.textContent.split(' ').join('')));
  assert(matrixCells.length === 21 && matrixCells[20] === "1010", `the THAC0 matrix: ${matrixCells.join(' ')}`);
  // The Notes tab's Abilities: the kit a link to its book's record, opened in a window.
  await seat.click('[data-sheet-tab="notes"]');
  await seat.waitForSelector('.sheet-2e [data-links="abilities"] button.cc-link:has-text("Test Swordsman")', { timeout: 10000 });
  await seat.click('.sheet-2e [data-links="abilities"] button.cc-link:has-text("Test Swordsman")');
  await seat.waitForSelector('[data-window="record"][aria-label="Test Swordsman"], [data-window="record"]:has-text("A made-up kit")', { timeout: 10000 });
  await seat.click('[data-sheet-tab="combat"]');
  // A natural 20 with the book's Krits & Fumbles tables: Critical Hit 5, the sword's slashing table: +1d4.
  await tool("kraken_combat", { action: "target", id: mine.id, targetId: ogre.id, on: true });
  await tool("kraken_dice_force", { values: [20, 5, 2] });
  await seat.click('[data-sheet-tab="combat"]');
  await seat.click(`${swordRow} [data-action="attack"]`);
  await chat(page, "Critical Hit - Slashing d1 = 1: Test gash");
  const gashed = await until(async () => {
    const entry = (await tool("kraken_combat", { action: "view" })).entries.find((item) => item.id === ogre.id);
    return entry.wounds > 10 ? entry : null;
  }, "the krit's damage");
  assert(gashed.wounds === 12, `the krit's 1d4 (2) on the ogre: ${gashed.wounds}`);

  // The GM: the tracker's lion, its All attacks button (claw, claw, bite at the fighter).
  await tool("kraken_combat", { action: "target", id: lion.id, targetId: mine.id, on: true });
  await page.click('.sidebar [data-launch="combat"]');
  await page.waitForSelector('[data-full-attack="all"]');
  await tool("kraken_dice_force", { values: [15, 3, 20] });
  await page.click('[data-full-attack="all"]');
  await chat(page, "Bite #3");
  // Its verdict shows once the dice have settled (cd7ef397: no spoilers while they roll).
  assert(await chat(page, "AUTOMATIC HIT").then(() => true, () => false), "the bite's natural 20 hits");
  // The book's pregen, taken as a second character (New character in Character Selection).
  await seat.click('.sidebar [data-launch="characters"]');
  await seat.click('[data-action="new-character"]');
  await seat.waitForSelector('[data-wizard="adnd2e"]');
  await seat.selectOption('[aria-label="Pregenerated character"]', { label: "Sister Mara (Human Cleric 2)" });
  await seat.click('[data-action="wizard-finish"]');
  await until(async () => listOf(await tool("kraken_records_list", { type: "character" })).find((item) => item.name === "Sister Mara"), "the pregen taken");
  const mara = await tool("kraken_record_get", { id: listOf(await tool("kraken_records_list", { type: "character" })).find((item) => item.name === "Sister Mara").id });
  assert(mara.owner === "A test player" && mara.data.ac.total === 4 && mara.data.hp.total === 14 && mara.data.spellcasting[0].perday[0] === 4, `the pregen as the book made it: ${JSON.stringify({ owner: mara.owner, ac: mara.data.ac.total, hp: mara.data.hp })}`);

  // Turning undead: Sister Mara (a 2nd-level cleric) on the tracker with a skeleton; the player's Turn undead button.
  const skeletonRecord = npcs.find((item) => item.name === "Skeleton");
  await tool("kraken_combat", { action: "add", recordId: mara.id });
  await tool("kraken_combat", { action: "add", recordId: skeletonRecord.id });
  await tool("kraken_dice_force", { values: [1, 9] });
  await tool("kraken_combat", { action: "init", which: "npcs" });
  const maraEntry = (await tool("kraken_combat", { action: "view" })).entries.find((entry) => entry.recordId === mara.id);
  await tool("kraken_combat", { action: "update", id: maraEntry.id, patch: { initresult: 0 } });
  await tool("kraken_combat", { action: "next" });
  await until(async () => (await tool("kraken_combat", { action: "view" })).active === maraEntry.id || (await tool("kraken_combat", { action: "next" }), false), "Sister Mara's turn");
  await seat.click('.sidebar [data-launch="combat"]');
  await seat.waitForSelector('[data-action="turn-undead"]', { timeout: 10000 });
  await tool("kraken_dice_force", { values: [15, 1, 2, 2, 2, 2] });
  await seat.click('[data-action="turn-undead"]');
  await chat(page, "Skeleton (Skeleton): TURNED for 6 rounds");
  const skeletonEntry = (await tool("kraken_combat", { action: "view" })).entries.find((entry) => entry.name === "Skeleton");
  assert(skeletonEntry.effects.some((effect) => effect.label === "Turned (flees the turner)"), `the skeleton turned: ${JSON.stringify(skeletonEntry.effects)}`);

  await seat.screenshot({ path: path.join(tmpdir(), "kraken-adnd2e-player.png") });
  await page.screenshot({ path: path.join(tmpdir(), "kraken-adnd2e-gm.png") });
  assert(failures.length === 0, `page errors: ${failures.join(" | ")}`);
  console.log(`ok adnd2e ui: an AD&D 2E campaign's shelf holds its 2E book, made active (creatures, a pregen); a test player makes Brannoc with the 2E wizard through every tab (Method V and 18/76 on the host's dice, the book's kit, Lawful Good, 200 gp rolled and 107 spent in the fighter's shop, 4 weapon and 3 nonweapon slots, Orcish, details rolled; THAC0 20, AC 2, 12 HP, 93 gp, Paralyzation 14), rolls a Strength check and a save from the sheet, takes the book's pregen; initiative lowest first; the sheet's attack hits the ogre (16 vs 16), Large damage 10; the lion's All attacks rolls claw, claw, bite; a natural 20 rolls the book's Critical Hit tables (+1d4); Sister Mara's Turn undead turns a skeleton. ${path.join(tmpdir(), "kraken-adnd2e-player.png")}`);
} finally {
  await browser?.close();
  child.kill();
  await app.close();
}
