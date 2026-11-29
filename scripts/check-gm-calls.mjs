// The GM's open calls from the audit of 2026-11-28, as settled:
//  1 (MVT-20261128-147) a campaign saved with the old triggers gets the greatsword, hand axe and hobgoblin
//    fix once, and a trigger the GM edited is kept as the GM left it;
//  2 (MVT-20261128-134) a new password or a removed account takes the seat signed in with it off the table.
import "./loopback.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { createAccountStore } = require("../electron/accounts.cjs");
const { defaultTriggers, TRIGGERS_VERSION } = require("../electron/soundCatalog.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// 1. The triggers as a campaign saved them before the fix: the sword's before the greatsword's, the old axe and goblin words.
{
  const fresh = defaultTriggers();
  const old = fresh.map((item) => ({ ...item }));
  for (const item of old) {
    if (item.sound.includes("/Axe/")) item.match = "axe|hatchet|tomahawk";
    if (item.sound.includes("/Goblin/")) item.match = "goblin|kobold";
  }
  // Swap each sword and greatsword pair back into the old order.
  for (let i = 0; i < old.length; i += 1) {
    if (!old[i].sound.includes("/Greatsword/")) continue;
    const j = old.findIndex((other) => other.on === old[i].on && other.result === old[i].result && other.sound.includes("/Sword/"));
    if (j > i) [old[i], old[j]] = [old[j], old[i]];
  }
  // The GM changed one axe trigger's words and its sound: it stays as the GM left it.
  const edited = old.find((item) => item.on === "damage" && item.sound.includes("/Axe/"));
  edited.match = "axe|cleaver";
  edited.sound = "sfx/Weapons/Axe/Hit";
  const first = (triggers, on, said) => triggers.find((rule) => rule.on === on && rule.result === "any" && rule.enabled && (!rule.match || new RegExp(rule.match, "i").test(said)))?.sound;
  assert(first(old, "attack", "Greatsword") === "sfx/Weapons/Sword/Attack", "the old order plays the sword for a greatsword");
  const server = createTableServer({ saved: { soundTriggers: old, soundTriggersVersion: TRIGGERS_VERSION, soundTriggersDoors: true } });
  const mended = server.agent.triggers();
  assert(mended.length === old.length, `no trigger is added or lost: ${mended.length} of ${old.length}`);
  assert(first(mended, "attack", "Greatsword") === "sfx/Weapons/Greatsword/Attack", `a greatsword plays its own: ${first(mended, "attack", "Greatsword")}`);
  assert(first(mended, "attack", "Longsword") === "sfx/Weapons/Sword/Attack", "a longsword still plays the sword");
  assert(first(mended, "attack", "Handaxe") === "sfx/Weapons/Thrown/Attack" && first(mended, "attack", "Battleaxe") === "sfx/Weapons/Axe/Attack", `a hand axe is thrown, a battleaxe an axe: ${first(mended, "attack", "Handaxe")}`);
  assert(first(mended, "attack", "Hobgoblin") === "sfx/Monsters/Orc/Attack" && first(mended, "attack", "Goblin") === "sfx/Monsters/Goblin/Attack", `a hobgoblin is an orc's sound: ${first(mended, "attack", "Hobgoblin")}`);
  const kept = mended.find((item) => item.id === edited.id);
  assert(kept.match === "axe|cleaver" && kept.sound === "sfx/Weapons/Axe/Hit", `the GM's edited trigger is kept: ${JSON.stringify(kept)}`);
  assert(server.persisted().soundTriggersMended === true, "the campaign is saved as mended");
  // Once only: a GM who puts the old words back afterwards keeps them.
  const again = createTableServer({ saved: { ...server.persisted(), soundTriggers: old } });
  assert(first(again.agent.triggers(), "attack", "Greatsword") === "sfx/Weapons/Sword/Attack", "a mended campaign is never mended again");
  console.log("ok old triggers: greatsword, hand axe and hobgoblin mended once, the GM's edited trigger kept");
}

// 2. A seat signed in with an account is cut when the GM changes its password or removes it.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kraken-gm-calls-"));
const sockets = [];
try {
  const accounts = createAccountStore(path.join(dir, "accounts.json"));
  accounts.create("Steve", "steve-pass");
  accounts.create("Ann", "ann-pass1");
  const server = createTableServer({ accounts });
  const { port } = await server.listen({ port: 0, password: "" });
  const sit = (join) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      const inbox = [];
      let closed = false;
      ws.on("message", (raw) => inbox.push(JSON.parse(raw.toString())));
      ws.on("close", () => (closed = true));
      ws.on("error", reject);
      ws.on("open", () => ws.send(JSON.stringify({ type: "join", password: "", ...join })));
      const poll = setInterval(() => {
        if (inbox.some((msg) => msg.type === "ok")) (clearInterval(poll), sockets.push(ws), resolve({ ws, inbox, closed: () => closed }));
        else if (inbox.some((msg) => msg.type === "refused" || msg.type === "denied")) (clearInterval(poll), reject(new Error(JSON.stringify(inbox))));
      }, 10);
    });
  const until = async (test, what) => {
    for (let i = 0; i < 200 && !test(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    assert(test(), what);
  };
  const seated = () => server.agent.accounts({ action: "list" }).accounts.filter((row) => row.seated).map((row) => row.name);
  const steve = await sit({ name: "Steve", account: { password: "steve-pass" } });
  const ann = await sit({ name: "Ann", account: { password: "ann-pass1" } });
  const bob = await sit({ name: "Bob" });
  await until(() => seated().length === 2, `both account holders are seated: ${seated()}`);

  server.agent.accounts({ action: "password", name: "steve", password: "new-steve-pass" });
  await until(() => steve.closed(), "a new password cuts the seat signed in with the old one");
  assert(steve.inbox.some((msg) => msg.type === "kicked" && /password/.test(msg.reason)), `told why: ${JSON.stringify(steve.inbox.find((msg) => msg.type === "kicked"))}`);
  await sit({ name: "Steve", account: { password: "new-steve-pass" } });

  server.agent.accounts({ action: "remove", name: "Ann" });
  await until(() => ann.closed(), "a removed account's seat is cut");
  assert(ann.inbox.some((msg) => msg.type === "kicked" && /removed/.test(msg.reason)), "told the account is removed");
  assert(!bob.closed() && !bob.inbox.some((msg) => msg.type === "kicked"), "a player without an account stays seated");

  // An account not at the table: its password changes and nobody is cut.
  server.agent.accounts({ action: "create", name: "Cara", password: "cara-pass" });
  server.agent.accounts({ action: "password", name: "Cara", password: "cara-pass2" });
  assert(!bob.closed(), "nobody else is cut");
  console.log("ok accounts: a new password or a removed account takes its seat off the table, told why; others stay");
  await server.stop();
} finally {
  for (const ws of sockets) ws.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
