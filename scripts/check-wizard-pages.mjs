// Move between pages in a real campaign. Reopening a tab must preserve the
// character being built. This fixture uses only data created for this test.
import assert from "node:assert/strict";
import { join } from "node:path";
import { startKraken } from "./studio-agent-harness.mjs";

async function walkthrough(ruleset, port, classic) {
  const { page, profile, tool, close } = await startKraken({ name: "Wizard navigation", ruleset, port });
  const failures = [];
  page.on("pageerror", e => failures.push(e.message));
  page.setDefaultTimeout(10000);
  try {
    if (!classic) {
      for (const [type, name] of [["race", "Human"], ["class", "Fighter"], ["background", "Scholar"]]) {
        await tool("kraken_record_create", { type, name, visibility: "all", data: { name, text: "<p>Test entry</p>" } });
      }
    }
    await page.click('[data-launch="characters"]');
    await page.click('[data-action="new-character"]');
    const wizard = page.locator("[data-wizard][data-page]");
    await wizard.waitFor();
    async function tab(key) {
      await wizard.locator('[data-wizard-tab="' + key + '"]').click();
      await page.waitForSelector('[data-wizard][data-page="' + key + '"]');
    }
    const race = classic ? "race" : "species";
    await tab(race);
    await wizard.locator(".ccw-pick").filter({ hasText: "Human" }).locator(".ccw-add").first().click();
    const chosenRace = wizard.locator('[data-action="change-' + race + '"]');
    await chosenRace.waitFor();
    await tab("class");
    await wizard.locator(".ccw-pick").filter({ hasText: "Fighter" }).locator(".ccw-add").first().click();
    const chosenClass = wizard.locator('[data-action="change-class"]');
    await chosenClass.waitFor();
    await tab("commit");
    const input = wizard.getByRole("textbox", { name: "Character name", exact: true });
    await input.fill("Mira");
    const tabs = await wizard.locator("[data-wizard-tab]").evaluateAll(items => items.map(item => item.dataset.wizardTab));
    assert(tabs.includes("abilities") && tabs.includes("equipment"));
    for (const key of tabs) {
      await tab(key);
      if (key === race) await chosenRace.waitFor();
      if (key === "class") await chosenClass.waitFor();
      assert((await wizard.locator(".ccw-page").innerText()).trim().length > 0, key + " renders");
    }
    await tab("commit");
    assert.equal(await input.inputValue(), "Mira");
    await page.screenshot({ path: join(profile, "review.png") });
    assert.deepEqual(failures, []);
    console.log("ok", ruleset, tabs.join(", "), profile);
  } catch (error) {
    console.error(failures);
    await page.screenshot({ path: join(profile, "failure.png") }).catch(() => {});
    throw error;
  } finally {
    await close();
  }
}

async function astraLifepath() {
  const { page, profile, tool, close } = await startKraken({
    name: "Career navigation", ruleset: "Apeira Astra", port: 47457, preparePacks() {},
  });
  const failures = [];
  page.on("pageerror", error => failures.push(error.message));
  page.setDefaultTimeout(15000);
  try {
    for (const [type, name] of [["race", "Spacer"], ["class", "Fleet"], ["class", "Drifter"]]) {
      await tool("kraken_record_create", { type, name, visibility: "all", data: { name } });
    }
    await tool("kraken_dice_settings", { show: false });
    await page.click('[data-launch="characters"]');
    await page.click('[data-action="new-character"]');
    const wizard = page.locator('[data-wizard="astra"]');
    const press = action => wizard.locator('[data-action="' + action + '"]').click();
    const stage = name => wizard.locator('[data-astra-lifepath="' + name + '"]').waitFor();
    await wizard.getByLabel("Character name").fill("Tamsin");
    await press("lp-begin");
    await press("lp-career-fleet");
    await stage("term-train");
    await press("wizard-mode-quick");
    assert.equal(await wizard.getByLabel("Character name").inputValue(), "Tamsin");
    await press("wizard-mode-lifepath");
    await stage("term-train");
    await press("lp-train-service");
    await press("lp-survive");
    // Both a mishap and a successful term allow mustering out.
    await wizard.locator('[data-astra-lifepath="term-event"], [data-astra-lifepath="choose-career"]').waitFor();
    if (await wizard.locator('[data-action="lp-event"]').count()) {
      await press("lp-event");
      await press("lp-advance");
    }
    await press("lp-go-muster");
    await press("lp-benefit-cash");
    await press("lp-to-shop");
    await stage("shop");
    assert.deepEqual(failures, []);
    console.log("Astra career preserved through Quick Build, training, survival, mustering out and outfitting");
  } catch (error) {
    console.error(failures);
    await page.screenshot({ path: join(profile, "failure.png") }).catch(() => undefined);
    throw error;
  } finally {
    await close();
  }
}

await walkthrough("D&D 5E", 47455, false);
await walkthrough("AD&D 2E", 47456, true);
await astraLifepath();
