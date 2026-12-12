// Run after npm run build. Add --chrome to check a second seat in installed Chrome.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { startKraken } from "./studio-agent-harness.mjs";

const port = 47477;
const test = await startKraken({ name: "Desktop layout", ruleset: "D&D 5E", port, preparePacks() {} });
const { page, profile } = test;
let browser;
let seat;

async function layout(view, width, height, player = false) {
  await view.setViewportSize({ width, height });
  // Allow a React resize and the browser's CSS zoom to settle before measuring.
  await view.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const problems = await view.evaluate(player => {
    const issues = [];
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const chat = box(".chat-dock");
    const bar = box(".quick-slots");
    const sidebar = box("nav.sidebar");
    const guide = box(".getting-started");
    if (chat.right > bar.left || bar.right > sidebar.left) issues.push("quick slots overlap chat or sidebar");
    if (player ? guide.bottom > chat.top : guide.bottom > bar.top) issues.push("checklist overlaps a dock");
    if (player) {
      const roster = box('.window[data-window="charselect"]');
      if (roster.left < chat.right || roster.right > sidebar.left || roster.bottom > bar.top) issues.push("roster overlaps a dock");
    }
    for (const label of document.querySelectorAll(".sidebar-label, .sidebar-category, .quick-slots, .chat-dock")) {
      if (label.scrollWidth > label.clientWidth + 1) issues.push("clipped " + label.className + " " + label.innerText.slice(0, 25));
    }
    const keys = [...document.querySelectorAll(".quick-slot")].map(key => key.getBoundingClientRect());
    if (keys.length !== 12 || keys.some(key => key.left < bar.left || key.right > bar.right)) issues.push("missing quick slots");
    return issues;
  }, player);
  assert.deepEqual(problems, [], (player ? "Player " : "GM ") + width + "x" + height + " " + problems.join(", "));
}

try {
  page.setDefaultTimeout(8000);
  const collapse = page.locator(".sidebar-visibility");
  await page.locator(".getting-started").waitFor();
  for (const [width, height] of [[1700, 1000], [1366, 768], [1200, 720], [1024, 700], [900, 600]]) {
    await layout(page, width, height);
    // A DOM click would miss an intercepting quick-slot bar.
    await collapse.click();
    await page.locator(".sidebar-state-1").waitFor();
    await page.getByRole("button", { name: "Characters", exact: true }).click();
    await page.locator(".charselect").waitFor();
    await page.getByRole("button", { name: "Close Character Selection" }).click();
    await collapse.click();
    await page.locator(".sidebar-state-0").waitFor();
  }
  const campaign = page.locator('[data-sidebar-group="campaign"] .sidebar-category');
  await campaign.click();
  assert.equal(await campaign.getAttribute("aria-expanded"), "false");
  await campaign.press("Enter");
  assert.equal(await campaign.getAttribute("aria-expanded"), "true");
  await page.getByRole("button", { name: "Quick search" }).click();
  await page.locator("[data-quick-search] input").fill("Map Studio");
  await page.locator("[data-quick-search]").getByText("Map Studio", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("[data-quick-search]").waitFor({ state: "hidden" });
  // A menu that always opens upwards makes the top and right edges a one-way trip.
  for (const edge of ["right", "top", "left", "bottom"]) {
    await page.locator(".quick-slots-grip").click({ button: "right" });
    await page.locator('[data-bar-action="dock-' + edge + '"]').click();
    await page.locator('.quick-slots[data-dock="' + edge + '"]').waitFor();
  }
  await page.locator('[data-action="quickslots-page-down"]').click();
  await page.locator('[data-quick-page="2"]').waitFor();
  await page.locator('[data-action="quickslots-page-up"]').click();
  await page.locator('[data-quick-page="1"]').waitFor();
  if (process.argv.includes("--chrome")) {
    browser = await chromium.launch({ channel: "chrome", args: ["--mute-audio"] });
    seat = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await seat.goto("http://127.0.0.1:" + port);
    await seat.locator('[name="name"]').fill("Mira");
    await seat.locator('[name="account-password"]').fill(randomUUID());
    await seat.locator('[name="password"]').fill("pw");
    await seat.getByRole("button", { name: "Take your seat" }).click();
    await seat.locator(".charselect").waitFor();
    await seat.locator(".getting-started").waitFor();
    for (const [width, height] of [[1366, 768], [1024, 700], [900, 600]]) {
      await layout(seat, width, height, true);
      for (const action of ["new-character", "blank-character", "import-character"]) {
        await seat.locator('[data-action="' + action + '"]').click({ trial: true });
      }
    }
    await seat.setViewportSize({ width: 1366, height: 768 });
    await seat.locator('[data-action="blank-character"]').click();
    await seat.locator(".portrait-chip").first().waitFor();
    const clear = await seat.evaluate(() =>
      document.querySelector(".portrait-chip").getBoundingClientRect().bottom <=
      document.querySelector(".getting-started").getBoundingClientRect().top);
    assert.ok(clear, "a new player's portrait hides the checklist");
  }
  console.log("Desktop layout passed", seat ? "with a Chrome player" : "in Electron");
} catch (error) {
  await (seat ?? page).screenshot({ path: join(profile, "layout-failure.png"), timeout: 5000 }).catch(() => {});
  console.error("Inspect", profile);
  throw error;
} finally {
  await browser?.close();
  await test.close();
}
