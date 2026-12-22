import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (d) => inbox.push(JSON.parse(d.toString())));
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
    const start = Date.now();
    const poll = setInterval(() => {
      const ok = inbox.find((m) => m.type === "ok");
      if (ok || Date.now() - start > 4000) {
        clearInterval(poll);
        if (ok) resolve({ ws, inbox, send: (m) => ws.send(JSON.stringify(m)) });
        else reject(new Error("join timed out"));
      }
    }, 10);
  });
}

async function waitFor(seat, pred, label) {
  const start = Date.now();
  while (Date.now() - start < 4000) {
    const found = [...seat.inbox].reverse().find(pred);
    if (found) return found;
    await wait(15);
  }
  throw new Error(`timeout waiting for ${label}; errors=${JSON.stringify(seat.inbox.filter((m) => m.type === "error"))}`);
}

async function runSuite(createTableServer, suiteName) {
  const server = createTableServer({ ruleset: "D&D 5E" });
  const info = await server.listen({ port: 0, password: "" });
  const dm = await connect(info.port, { name: "GM", password: "", hostToken: info.hostToken });
  const tim = await connect(info.port, { name: "Tim", password: "" });

  try {
    // Create Tim's 5E character with 1 Inspiration and 4 Luck
    const charRec = server.agent.records.create(
      { type: "character", name: "Sir Tim", owner: "Tim", visibility: "all", data: { inspiration: 1, luck: 4 } },
      server.agent.seat,
    );

    // 1. Tim drops a 1d20+3 Perception check into the Dice Tower
    tim.send({ type: "roll", formula: "1d20+3", label: "Perception check", tower: true });
    const gmTowerLine = await waitFor(
      dm,
      (m) => m.type === "chat" && Boolean(m.msgId) && Boolean(m.secret) && /\[TOWER\]/i.test(m.roll?.label ?? ""),
      `${suiteName}: GM receives hidden tower roll`,
    );
    await wait(80);
    assert.equal(
      tim.inbox.filter((m) => m.type === "chat" && m.roll && /Perception/i.test(m.roll.label ?? "")).length,
      0,
      `${suiteName}: player must NOT receive the hidden tower roll result before reveal`,
    );

    // 2. Player cannot reveal hidden roll themselves
    tim.send({ type: "chat-reveal", msgId: gmTowerLine.msgId });
    await waitFor(tim, (m) => m.type === "error" && /Only the GM/i.test(m.reason ?? ""), `${suiteName}: non-GM reveal blocked`);

    // 3. GM right-clicks -> Reveal to table -> both GM and Tim get full revealed roll with exact total & dice
    dm.send({ type: "chat-reveal", msgId: gmTowerLine.msgId });
    const timRevealed = await waitFor(
      tim,
      (m) => m.type === "chat-reveal" && m.msgId === gmTowerLine.msgId && m.line?.revealed === true,
      `${suiteName}: player receives revealed tower roll`,
    );
    assert.equal(timRevealed.line.secret, undefined);
    assert.equal(timRevealed.line.tower, undefined);
    assert.equal(timRevealed.line.roll.total, gmTowerLine.roll.total);
    assert.equal(timRevealed.line.roll.formula, gmTowerLine.roll.formula);

    // 4. Tim makes a public d20 roll and spends Inspiration to reroll
    tim.send({ type: "roll", formula: "1d20+5", label: "Athletics check", as: "Sir Tim" });
    const athLine = await waitFor(
      tim,
      (m) => m.type === "chat" && Boolean(m.msgId) && /Athletics check/i.test(m.roll?.label ?? ""),
      `${suiteName}: public Athletics roll`,
    );
    tim.send({ type: "roll-reroll", msgId: athLine.msgId, resource: "inspiration" });
    const inspReroll = await waitFor(
      tim,
      (m) => m.type === "chat" && /^\[INSPIRATION REROLL\]/i.test(m.roll?.label ?? ""),
      `${suiteName}: inspiration reroll posted`,
    );
    assert.ok(inspReroll.roll.label.includes(`was ${athLine.roll.total}`), "Reroll label references previous total");
    assert.equal(server.agent.records.get(charRec.id).data.inspiration, 0, "Inspiration decremented from 1 to 0");

    // 5. Luck is rejected when DM option HRLUCK is Off (default)
    tim.send({ type: "roll-reroll", msgId: athLine.msgId, resource: "luck-plus" });
    await waitFor(tim, (m) => m.type === "error" && /not enabled/i.test(m.reason ?? ""), `${suiteName}: luck disabled by default`);

    // 6. DM enables Tales of the Valiant Luck (HRLUCK = "tov")
    dm.send({ type: "table-options", options: { rules: { HRLUCK: "tov" } } });
    await wait(80);
    const beforeTotal = athLine.roll.total;
    tim.send({ type: "roll-reroll", msgId: athLine.msgId, resource: "luck-plus" });
    const luckUpdated = await waitFor(
      tim,
      (m) => m.type === "chat-reveal" && m.msgId === athLine.msgId && m.line?.roll?.luckBonus === 1,
      `${suiteName}: ToV +1 luck updates roll card`,
    );
    assert.equal(luckUpdated.line.roll.total, beforeTotal + 1);
    assert.equal(server.agent.records.get(charRec.id).data.luck, 3, "Luck decremented 4 -> 3");

    // Spend 3 Luck for a full ToV reroll
    tim.send({ type: "roll-reroll", msgId: athLine.msgId, resource: "luck-reroll" });
    await waitFor(
      tim,
      (m) => m.type === "chat" && /^\[LUCK REROLL\]/i.test(m.roll?.label ?? ""),
      `${suiteName}: ToV 3-luck reroll posted`,
    );
    assert.equal(server.agent.records.get(charRec.id).data.luck, 0, "Luck decremented 3 -> 0");

    // 7. DM switches to Lucky Pool (HRLUCK = "lucky"), gives 3 Luck, spends 1 for extra d20
    dm.send({ type: "table-options", options: { rules: { HRLUCK: "lucky" } } });
    server.agent.records.update(charRec.id, { data: { ...server.agent.records.get(charRec.id).data, luck: 3 } }, server.agent.seat, { replace: true });
    await wait(80);
    tim.send({ type: "roll-reroll", msgId: athLine.msgId, resource: "luck-reroll" });
    const luckyLine = await waitFor(
      tim,
      (m) => m.type === "chat" && /^\[LUCKY\]/i.test(m.roll?.label ?? ""),
      `${suiteName}: Lucky extra d20 posted`,
    );
    assert.ok(/best \d+/i.test(luckyLine.roll.label), "Lucky label reports best result");
    assert.equal(server.agent.records.get(charRec.id).data.luck, 2, "Lucky pool decremented 3 -> 2");
  } finally {
    dm.ws.close();
    tim.ws.close();
    await server.stop();
  }
}

test("Electron MVTT: chat-reveal, Inspiration reroll, and optional DM Luck house rules", async () => {
  const { createTableServer } = require("../electron/tableServer.cjs");
  await runSuite(createTableServer, "Electron");
});

test("Rust MVTT: chat-reveal, Inspiration reroll, and optional DM Luck house rules (1:1 parity)", async () => {
  const { createTableServer } = require("F:/Maelstrom VTT Rust/web/electron/tableServer.cjs");
  await runSuite(createTableServer, "Rust");
});
