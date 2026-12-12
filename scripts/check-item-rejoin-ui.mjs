// Cut only the test browser's WebSocket. Keep the actual GM, inventory, map,
// chat, permissions and automatic reconnect running normally.
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";
import { CHROME } from "./lib/chrome.mjs";
import { startKraken } from "./studio-agent-harness.mjs";

process.env.KRAKEN_WINDOW_QUIET = "1";
const port = 47495;
const { app, page: gm, tool, profile, close } = await startKraken({
  name: "Interrupted item use", ruleset: "D&D 5E", port, preparePacks() {},
});
const errors = [];
gm.on("pageerror", error => errors.push(error.message));
let browser, player;
try {
  console.log("Electron", await app.evaluate(() => process.versions.electron), profile);
  const make = (name, owner, inventorylist = {}) => tool("kraken_record_create", {
    type: "character", name, owner, visibility: "owner",
    data: { ruleset: "dnd5e", level: 3, hp: { total: 60, wounds: 40 }, inventorylist },
  });
  const hero = await make("Rowan", "Scout", {
    potion: { name: "Potion of Healing", type: "Potion", count: 6, description: "You regain 2d4 + 2 Hit Points when you drink this potion." },
  });
  const ally = await make("Mira", "Visitor");
  const read = async (id = hero.id) => (await tool("kraken_record_get", { id })).data;
  const count = async () => (await read()).inventorylist.potion.count;
  await tool("kraken_table_options", { diceHold: 0.5 });
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio"] });
  const newSeat = async () => {
    const seat = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
    seat.setDefaultTimeout(12000);
    seat.on("pageerror", error => errors.push(error.message));
    return seat;
  };
  const sit = async (seat, name) => {
    await seat.goto(`http://127.0.0.1:${port}/`);
    await seat.fill('input[name="name"]', name);
    await seat.fill('input[name="account-password"]', "test-pass");
    await seat.fill('input[name="password"]', "pw");
    await seat.click('button[type="submit"]');
    await seat.waitForSelector(".sidebar");
  };
  player = await newSeat();
  let mode = "normal", release, disconnect, cuts = 0;
  let duplicateReply;
  // The record broadcast can arrive before the final operation result.
  const waitForReply = async () => {
    for (let i = 0; i < 100; i++) {
      if (release && (mode !== "duplicate" || duplicateReply)) return;
      await wait(50);
    }
    throw new Error(`Missing item reply in ${mode} mode`);
  };
  let resumeJoin;
  const pausedJoin = new Promise(resolve => { resumeJoin = resolve; });
  const uses = [], joins = [];
  await player.routeWebSocket(url => url.port === String(port), ws => {
    const server = ws.connectToServer();
    const cut = () => {
      cuts++;
      ws.close({ code: 4002, reason: "test interruption" });
      server.close({ code: 4002, reason: "test interruption" });
    };
    disconnect = cut;
    let req;
    ws.onMessage(data => {
      const msg = JSON.parse(String(data));
      if (msg.type === "join") {
        joins.push(msg.checkUses ?? []);
        if (mode === "offline") return void pausedJoin.then(() => server.send(data));
      }
      if (msg.type === "bookkeeping" && msg.action === "use") {
        req = msg.req;
        uses.push(msg);
        if (mode === "before") return cut();
        if (mode === "duplicate") {
          server.send(data);
          return server.send(JSON.stringify({ ...msg, req: -1 }));
        }
      }
      server.send(data);
    });
    server.onMessage(data => {
      const msg = JSON.parse(String(data));
      if (msg.type === "op-result" && msg.req === -1) {
        duplicateReply = msg;
        return;
      }
      if (msg.type === "op-result" && msg.req === req && req !== undefined) {
        if (mode === "after") return cut();
        if (mode === "hold" || mode === "duplicate") {
          release = () => ws.send(data);
          return;
        }
      }
      ws.send(data);
    });
  });
  await sit(player, "Scout");
  await player.click('[data-launch="settings"]');
  await player.check('[data-setting="cards"]');
  await player.click('[data-launch="settings"]');
  await player.click('[data-launch="cards"]');
  const card = player.locator('[data-card="item:potion"]').first();
  const button = card.locator('[data-action="card-use"]');
  const flip = async () => {
    await card.waitFor();
    if (!await card.evaluate(node => node.classList.contains("flipped"))) await card.click();
    await button.waitFor();
  };
  await flip();
  const local = async (text) => player.waitForFunction(text =>
    window.__kraken.snapshot().chat.some(line => line.local && line.text.includes(text)), text);
  const rejoin = async (expected, text) => {
    await player.locator(".reconnect-veil").waitFor();
    await player.locator(".reconnect-veil").waitFor({ state: "detached" });
    await local(text);
    assert.deepEqual(joins.at(-1), [uses.at(-1).receipt]);
    assert.equal(await count(), expected);
    const snapshot = await player.evaluate(() => window.__kraken.snapshot());
    assert.equal(snapshot.records.find(r => r.id === hero.id).data.inventorylist.potion.count, expected);
    assert.equal(snapshot.players.filter(p => p.name === "Scout" && !p.lost).length, 1);
    assert.equal(snapshot.records.some(r => r.id === ally.id), false, "no other player's private sheet");
    assert.equal(uses.length, joins.length, "no automatic resubmission");
  };
  // The host updated the sheet but the reply has not reached the player yet.
  mode = "hold";
  await button.click();
  await player.locator('[data-action="card-use"]:disabled').waitFor();
  await player.waitForFunction(() => window.__kraken.snapshot().records.some(r => r.data.inventorylist?.potion?.count === 5));
  assert(!await card.evaluate(node => node.classList.contains("casting")), "no premature success");
  await button.evaluate(node => node.click());
  assert.equal(await count(), 5);
  assert.equal(uses.length, 1);
  await player.screenshot({ path: join(profile, "awaiting-confirmation.png") });
  await waitForReply();
  mode = "normal";
  release();
  await player.locator('[data-card="item:potion"].casting').waitFor();

  mode = "before";
  await button.click();
  await rejoin(5, "Could not confirm use");
  await player.getByRole("alert").filter({ hasText: "Check Supplies" }).waitFor();
  await player.screenshot({ path: join(profile, "uncertain.png") });
  console.log("cut before delivery, unchanged stack and local warning");
  const visitor = await newSeat();
  await sit(visitor, "Visitor");
  mode = "after";
  await flip();
  await button.click();
  await rejoin(4, "The table confirmed use");
  assert.equal(cuts, 2);
  assert.equal(new Set(uses.map(m => m.receipt)).size, 3);
  assert.equal(await visitor.evaluate(() => window.__kraken.snapshot().chat.some(line => line.text.includes("confirmed use"))), false);
  await player.screenshot({ path: join(profile, "confirmed.png") });
  console.log("cut after commit, exactly one item consumed and private confirmation");
  mode = "normal";
  await tool("kraken_table_options", { bookkeeping: { consumables: false } });
  await flip();
  await button.click();
  await player.getByRole("alert").filter({ hasText: "counting consumables" }).waitFor();
  assert.equal(await count(), 4);
  assert(!await card.evaluate(node => node.classList.contains("casting")), "no success animation for refusal");
  await tool("kraken_table_options", { bookkeeping: { consumables: true } });
  await tool("kraken_open_adventure", { path: resolve("games/basic-fantasy/maps/hobs-ford-mill-studio.webp") });
  await gm.waitForSelector(".map-toolbar");
  await tool("kraken_map", { share: true });
  await tool("kraken_token_place", { recordId: hero.id, col: 5, row: 5 });
  const target = await tool("kraken_token_place", { recordId: ally.id, col: 8, row: 5 });
  const token = target.id ?? target.token?.id;
  assert(token);
  const before = await read();
  const targetToken = player.locator(`[data-token="${token}"]`).first();
  await targetToken.waitFor();
  await card.dragTo(targetToken);
  await visitor.waitForFunction(id => window.__kraken.snapshot().records.find(r => r.id === id)?.data.hp.wounds < 40, ally.id);
  assert.equal(uses.at(-1).args.to.tokenId, token);
  assert.equal(await count(), 3);
  assert.equal((await read()).hp.wounds, before.hp.wounds, "the user was not the target");
  assert((await read(ally.id)).hp.wounds < 40);
  assert.equal(uses.length, 5);
  console.log("targeted drop healed only the other player's character");

  // While Scout is away the GM hands Rowan to Visitor, ends Rowan's turn
  // and stops sharing the map. The second browser stays at the table.
  const combat = (action, args = {}) => tool("kraken_combat", { action, ...args });
  await combat("add", { recordId: hero.id });
  await combat("add", { recordId: ally.id });
  const entries = (await combat("view")).entries;
  for (const [id, initresult] of [[hero.id, 17], [ally.id, 5]]) {
    await combat("update", { id: entries.find(e => e.recordId === id).id, patch: { initresult } });
  }
  const active = (seat, record) => seat.locator(`[data-portrait="${record.id}"].active, [data-combat-list-entry="${record.name}"].on`).first().waitFor();
  await combat("next");
  await active(player, hero);
  mode = "offline";
  disconnect();
  await player.locator(".reconnect-veil").waitFor();
  await tool("kraken_characters", { action: "give", id: hero.id, owner: "Visitor" });
  await tool("kraken_map", { share: false });
  await combat("next");
  await active(visitor, ally);
  await visitor.waitForFunction(id => window.__kraken.snapshot().records.some(r => r.id === id && r.owner === "Visitor"), hero.id);
  await visitor.waitForFunction(() => !window.__kraken.snapshot().map.tokens.length);
  mode = "normal";
  resumeJoin();
  await player.locator(".reconnect-veil").waitFor({ state: "detached" });
  await active(player, ally);
  await player.waitForFunction(id => {
    const { map, records, players, sceneName } = window.__kraken.snapshot();
    return !sceneName && !map.tokens.length && !records.some(r => r.id === id) &&
      players.filter(p => p.name === "Scout").length === 1 && !players.some(p => p.lost);
  }, hero.id);
  await card.waitFor({ state: "detached" });
  assert.deepEqual(joins.at(-1), [], "old use checks were cleared");
  await tool("kraken_map", { share: true });
  // Without a seer, Scout may have no visible tokens at all. Check control
  // independently from visibility, then give Rowan back to restore sight.
  await player.waitForFunction(() => Boolean(window.__kraken.snapshot().map.sceneId));
  assert(!await player.evaluate(() => window.__kraken.snapshot().map.tokens.some(t => t.mine)));
  await visitor.locator(`.token[data-record="${hero.id}"].token-mine`).first().waitFor();
  await tool("kraken_characters", { action: "give", id: hero.id, owner: "Scout" });
  await player.locator(`.token[data-record="${hero.id}"].token-mine`).first().waitFor();
  await visitor.locator(`.token[data-record="${hero.id}"]:not(.token-mine)`).first().waitFor();
  await card.waitFor();
  assert.equal(await count(), 3);
  assert.equal(cuts, 3);
  // The same item from Supplies. Hold the original reply, inject a second
  // delivery with a different transport number, and check both controls.
  if (!await player.locator(`[data-portrait="${hero.id}"]`).count()) await player.click('[data-action="top-bar-mode"]');
  await player.locator(`[data-portrait="${hero.id}"]:not(.theirs)`).click();
  await player.locator('.cc-sheet [data-sheet-tab="inventory"]').first().click();
  const supply = player.locator('[data-consumable="potion"] [data-action="use-item"]').first();
  mode = "duplicate";
  release = null;
  await supply.click();
  await player.locator('[data-consumable="potion"] [data-action="use-item"]:disabled').first().waitFor();
  assert(await button.isDisabled(), "Supplies also locks the card");
  await player.waitForFunction(id => window.__kraken.snapshot().records.find(r => r.id === id)?.data.inventorylist.potion.count === 2, hero.id);
  await waitForReply();
  assert.equal(duplicateReply?.ok, false);
  assert.match(duplicateReply.error, /repeated item use/);
  assert.equal(await count(), 2);
  release();
  await player.locator('[data-consumable="potion"] [data-action="use-item"]:enabled').first().waitFor();
  assert(await button.isEnabled());
  assert.deepEqual(errors, []);
  console.log("ok item use, disconnects, combat turn, hidden map, ownership, token control, Supplies and duplicate delivery");
} catch (error) {
  console.error({ profile, errors });
  await player?.screenshot({ path: join(profile, "failure.png") }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await close();
}
