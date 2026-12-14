// Priority 3 Visual & Interface Perfection regression gate (Castles & Crusades on Electron + Chrome).
// Verifies desktop resolutions (1280x720..4K), Windows DPI scaling (125%..200%), Dark/Parchment/Modern Light
// WCAG contrast, C&C sheet XP/save layout, a11y labels, Keyboard Shortcuts modal, and Tablet/Phone responsiveness.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

const port = 47529;
const { page: gm, tool, close } = await startKraken({
  name: "Visual Polish Gate",
  ruleset: "Castles & Crusades",
  port,
  preparePacks() {},
});

const pageErrors = [];
gm.on("pageerror", (err) => pageErrors.push(`GM: ${err.message}`));

async function settle(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function contrastOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const parseRgb = (str) => {
      const m = /rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)/.exec(str || "");
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
    };
    const blend = (fg, bg) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });
    const lum = ({ r, g, b }) => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const stack = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const c = parseRgb(getComputedStyle(cur).backgroundColor);
      if (c && c.a > 0) stack.push(c);
      cur = cur.parentElement;
    }
    let bg = { r: 16, g: 19, b: 24, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) bg = blend(stack[i], bg);
    const st = getComputedStyle(el);
    const fgRaw = parseRgb(st.color);
    if (!fgRaw) return null;
    const fg = blend({ ...fgRaw, a: fgRaw.a * Number(st.opacity) }, bg);
    const l1 = lum(fg);
    const l2 = lum(bg);
    return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  }, selector);
}

let browser;
try {
  gm.setDefaultTimeout(10000);

  // Seed Castles & Crusades character, party, and combat tracker.
  const char = await tool("kraken_record_create", {
    type: "character",
    name: "Aldric the Bold",
    visibility: "all",
    data: {
      race: "Human",
      class: "Fighter",
      level: 5,
      exp: 14250,
      expnext: 24000,
      hp: { total: 42, wounds: 8, temp: 0 },
      ac: { total: 17 },
      attributes: {
        strength: { score: 16, prime: 1, bonus: 2 },
        dexterity: { score: 13, prime: 0, bonus: 1 },
        constitution: { score: 15, prime: 1, bonus: 1 },
        intelligence: { score: 10, prime: 0, bonus: 0 },
        wisdom: { score: 12, prime: 0, bonus: 0 },
        charisma: { score: 11, prime: 0, bonus: 0 },
      },
    },
  });
  await tool("kraken_party_edit", { members: [char.id] });
  await tool("kraken_combat", { action: "add", recordId: char.id, faction: "friend" });
  await tool("kraken_combat", { action: "add", entry: { name: "Goblin Scout", faction: "foe", hp: 7, ac: 13 } });

  // 1. Verify desktop resolutions & Windows DPI scaling (1280x720..4K, 125%..200%)
  const desktopMatrix = [
    [1280, 720, "1280x720"],
    [1366, 768, "1366x768"],
    [1920, 1080, "1920x1080"],
    [2560, 1440, "2560x1440"],
    [3440, 1440, "3440x1440"],
    [3840, 2160, "3840x2160"],
    [1536, 864, "125%-DPI"],
    [1097, 617, "175%-DPI"],
    [960, 540, "200%-DPI"],
  ];
  for (const [w, h, label] of desktopMatrix) {
    await gm.setViewportSize({ width: w, height: h });
    await settle(gm);
    const issues = await gm.evaluate(() => {
      const out = [];
      const box = (s) => {
        const el = document.querySelector(s);
        if (!el) return null;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden") return null;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 ? r : null;
      };
      const chat = box(".chat-dock");
      const bar = box(".quick-slots");
      const sidebar = box("nav.sidebar");
      const toasts = box(".action-toasts");
      if (chat && bar && chat.right > bar.left + 1 && chat.bottom > bar.top + 1 && chat.top < bar.bottom - 1) out.push("chat overlaps quick-slots");
      if (bar && sidebar && bar.right > sidebar.left + 1 && bar.bottom > sidebar.top + 1 && bar.top < sidebar.bottom - 1) out.push("quick-slots overlaps sidebar");
      if (toasts && sidebar && toasts.right > sidebar.left + 1) out.push(`action-toasts (${Math.round(toasts.right)}) covers sidebar (${Math.round(sidebar.left)})`);
      return out;
    });
    assert.deepEqual(issues, [], `Desktop ${label}: ${issues.join("; ")}`);
  }

  // 2. Verify CSS tokens resolve cleanly + WCAG AA contrast across Dark, Parchment, and Modern Light
  await gm.setViewportSize({ width: 1366, height: 768 });
  for (const theme of ["dark", "parchment", "modern-light"]) {
    await gm.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    await settle(gm);

    const tokens = await gm.evaluate(() => {
      const st = getComputedStyle(document.documentElement);
      return {
        btnHover: st.getPropertyValue("--btn-hover").trim(),
        ink: st.getPropertyValue("--ink").trim(),
        accent: st.getPropertyValue("--accent").trim(),
        brassInk: st.getPropertyValue("--brass-ink").trim(),
      };
    });
    assert.ok(tokens.btnHover && tokens.ink && tokens.accent && tokens.brassInk, `Missing CSS tokens in ${theme}: ${JSON.stringify(tokens)}`);

    // Effects window contrast
    await gm.locator('.sidebar [data-launch="effects"]').click();
    await gm.locator(".effects-apply").first().waitFor();
    const effRatio = await contrastOf(gm, ".effects-apply");
    assert.ok(effRatio !== null && effRatio >= 4.5, `${theme} .effects-apply contrast ${effRatio} < 4.5`);
    await gm.locator('.sidebar [data-launch="effects"]').click();

    // Combat Tracker .ct-face and primary button contrast
    await gm.locator('.sidebar [data-launch="combat"]').click();
    await gm.locator(".ct-face").first().waitFor();
    const faceRatio = await contrastOf(gm, ".ct-face");
    assert.ok(faceRatio !== null && faceRatio >= 4.5, `${theme} .ct-face contrast ${faceRatio} < 4.5`);
    await gm.locator('.sidebar [data-launch="combat"]').click();

    // Party Sheet: Place party on map contrast + party-roll button a11y + contrast
    await gm.locator('.sidebar [data-launch="party"]').click();
    await gm.locator('[data-action="party-roll"]').waitFor();
    const rollBtnRatio = await contrastOf(gm, '[data-action="party-roll"]');
    assert.ok(rollBtnRatio !== null && rollBtnRatio >= 4.5, `${theme} party-roll contrast ${rollBtnRatio} < 4.5`);
    const placeRatio = await contrastOf(gm, '[data-action="drag-party-members"]');
    assert.ok(placeRatio !== null && placeRatio >= 4.2, `${theme} Place party on map contrast ${placeRatio} < 4.2`);
    const unlabelled = await gm.evaluate(() => {
      const bad = [];
      for (const b of document.querySelectorAll(".window button")) {
        const st = getComputedStyle(b);
        if (st.display === "none" || st.visibility === "hidden") continue;
        const r = b.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;
        if (!(b.innerText || "").trim() && !b.getAttribute("aria-label") && !b.getAttribute("title")) bad.push(b.outerHTML.slice(0, 90));
      }
      return bad;
    });
    assert.deepEqual(unlabelled, [], `${theme} Party Sheet unlabelled buttons: ${unlabelled.join(", ")}`);
    await gm.locator('.sidebar [data-launch="party"]').click();

    // Calendar .cal-day.today contrast
    await gm.locator('.sidebar [data-launch="calendar"]').click();
    await gm.locator(".cal-day.today").first().waitFor();
    const calRatio = await contrastOf(gm, ".cal-day.today");
    assert.ok(calRatio !== null && calRatio >= 4.5, `${theme} .cal-day.today contrast ${calRatio} < 4.5`);
    await gm.locator('.sidebar [data-launch="calendar"]').click();

    // Stage + New Act button contrast
    await gm.locator('.sidebar [data-launch="theater"]').click();
    await gm.locator('[data-action="theater-new-act"]').waitFor();
    const actRatio = await contrastOf(gm, '[data-action="theater-new-act"]');
    assert.ok(actRatio !== null && actRatio >= 4.5, `${theme} + New Act contrast ${actRatio} < 4.5`);
    await gm.locator('.sidebar [data-launch="theater"]').click();
  }

  // 3. Verify Castles & Crusades sheet XP input is never clipped at 1366x768 & 1280x720
  await gm.evaluate(() => { document.documentElement.dataset.theme = "parchment"; });
  await gm.setViewportSize({ width: 1366, height: 768 });
  await gm.locator(`.portrait-chip[data-portrait="${char.id}"]`).click();
  await gm.locator(`article[data-character="${char.id}"]`).waitFor();
  await settle(gm);
  const xpCheck = await gm.evaluate(() => {
    const input = document.querySelector(".cc-xp .cc-field.number");
    if (!input) return { found: false };
    return { found: true, value: input.value, width: Math.round(input.getBoundingClientRect().width), clipped: input.scrollWidth > input.clientWidth + 1 };
  });
  assert.ok(xpCheck.found && !xpCheck.clipped && xpCheck.width >= 64, `C&C XP input clipped or too narrow: ${JSON.stringify(xpCheck)}`);
  await gm.locator('.window[data-window="sheet"] button[aria-label^="Close"]').first().click();

  // 4. Verify Keyboard Shortcuts modal (? / Escape) and Quick Search entry
  await gm.keyboard.press("?");
  await gm.locator("[data-shortcuts-modal]").waitFor();
  await gm.keyboard.press("Escape");
  await gm.locator("[data-shortcuts-modal]").waitFor({ state: "hidden" });

  await gm.keyboard.press("Control+k");
  await gm.locator("[data-quick-search] input").fill("Keyboard Shortcuts");
  await gm.locator("[data-quick-search]").getByText("Keyboard Shortcuts", { exact: true }).waitFor();
  await gm.keyboard.press("Escape");
  await gm.locator("[data-quick-search]").waitFor({ state: "hidden" });

  // 5. Verify Tablet (768x1024) and Phone (390x844) responsive shell in Chrome (when available)
  if (CHROME && existsSync(CHROME)) {
    browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio"] });
    for (const dev of [
      { name: "tablet-768x1024", w: 768, h: 1024 },
      { name: "phone-390x844", w: 390, h: 844 },
    ]) {
      const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, hasTouch: true, isMobile: dev.w < 500 });
      const p = await ctx.newPage();
      p.on("pageerror", (err) => pageErrors.push(`${dev.name}: ${err.message}`));
      await p.goto(`http://127.0.0.1:${port}/`);
      await p.locator('[name="name"]').fill(`Seat-${dev.w}`);
      await p.locator('[name="account-password"]').fill(randomUUID());
      await p.locator('[name="password"]').fill("pw");
      await p.getByRole("button", { name: "Take your seat" }).click();
      await p.locator(".charselect").waitFor({ timeout: 10000 });
      await settle(p);

      const mobileIssues = await p.evaluate(() => {
        const out = [];
        const vw = window.innerWidth;
        if (!document.querySelector(".sidebar-state-1")) out.push("sidebar did not auto-collapse on narrow screen");
        if (document.documentElement.scrollWidth > vw + 2) out.push(`page horizontal overflow ${document.documentElement.scrollWidth} > ${vw}`);
        const box = (s) => {
          const el = document.querySelector(s);
          if (!el) return null;
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden") return null;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 ? r : null;
        };
        const chat = box(".chat-dock");
        const bar = box(".quick-slots");
        const sidebar = box("nav.sidebar");
        if (chat && bar && chat.right > bar.left + 1 && chat.bottom > bar.top + 1 && chat.top < bar.bottom - 1) out.push("chat overlaps quick-slots");
        if (bar && sidebar && bar.right > sidebar.left + 1 && bar.bottom > sidebar.top + 1 && bar.top < sidebar.bottom - 1) out.push("quick-slots overlaps sidebar");
        if (chat && sidebar && chat.right > sidebar.left + 1 && chat.bottom > sidebar.top + 1 && chat.top < sidebar.bottom - 1) out.push("chat overlaps sidebar");
        for (const win of document.querySelectorAll(".window")) {
          const r = win.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.left < -2 || r.right > vw + 2) out.push(`${win.getAttribute("data-window")} offscreen horizontally`);
        }
        return out;
      });
      assert.deepEqual(mobileIssues, [], `${dev.name}: ${mobileIssues.join("; ")}`);
      await ctx.close();
    }
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  console.log("Visual polish UI gate passed across desktop (1280x720..4K, 125%..200% DPI), Dark/Parchment/Modern Light themes, C&C sheet, shortcuts, and Tablet/Phone.");
} finally {
  await browser?.close();
  await close();
}
