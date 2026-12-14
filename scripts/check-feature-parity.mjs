// Priority 5 Competitive Feature Parity Host Gate:
// Verifies Fantasy Grounds Unity, Foundry VTT, Roll20, Alchemy RPG & Owlbear Rodeo parity upgrades:
// 1. Typed DMGO (with fire resistance/immunity), REGEN (with fire suppression), SAVES (start-of-turn saves).
// 2. Nonmagical / silver / adamantine damage qualifiers (magic/silver bypasses nonmagical resistance).
// 3. NPC Temp HP soaking + NPC Concentration tracking & visible concentrating view field.
// 4. Calendar-synced torch timer advancement (advancing 65m extinguishes a 60m torch).
// 5. Party Sheet saving throw totals & passive Perception/Insight/Investigation.
// 6. Token Auras (with GM-only privacy isolation), flipX/flipY, per-token locked guard, Bar 2.
// 7. Clean Theater Act audio switching (zero audio bleed across Acts).
// 8. Multi-line macro persistence (>300 chars) & passwordless browser Guest Join.
import "./loopback.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const gmSeat = { role: "dm", name: "GM" };

function connectWs(port, joinMsg) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`Timeout joining as ${joinMsg.name}`));
    }, 8000);
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...joinMsg })));
    ws.on("message", (buf) => {
      const msg = JSON.parse(String(buf));
      inbox.push(msg);
      if (msg.type === "ok") {
        clearTimeout(timer);
        resolve({ ws, joined: msg, inbox });
      } else if (msg.type === "error" && !inbox.some((m) => m.type === "ok")) {
        clearTimeout(timer);
        ws.close();
        reject(new Error(msg.reason || "Join failed"));
      }
    });
  });
}

const server = createTableServer({
  ruleset: "D&D 5E",
  saved: { options: { autoApply: true, torchTimer: 60 } },
});
const sockets = [];
try {
  const info = await server.listen({ port: 0, password: "" });
  const { combat, records, map, calendar, theater } = server.agent;
  const { partyView } = require("../electron/party.cjs");

  // 1. Typed DMGO + Fire Resistance / Immunity + SAVES + REGEN (with fire suppression)
  const resistNpc = records.create({
    type: "npc",
    name: "Fire Demon",
    data: {
      hp: { total: 40 },
      ac: { total: 14 },
      damageresistances: "fire; bludgeoning, piercing, and slashing from nonmagical attacks that aren't silvered",
      abilities: { constitution: { score: 14, bonus: 2 }, wisdom: { score: 12, bonus: 1 } },
    },
  }, gmSeat);
  const immuneNpc = records.create({
    type: "npc",
    name: "Flame Spirit",
    data: {
      hp: { total: 30 },
      ac: { total: 13 },
      damageimmunities: "fire",
      abilities: { constitution: { score: 12, bonus: 1 }, wisdom: { score: 16, bonus: 3 } },
    },
  }, gmSeat);
  const trollNpc = records.create({
    type: "npc",
    name: "Bog Troll",
    data: {
      hp: { total: 60 },
      ac: { total: 15 },
      abilities: { constitution: { score: 20, bonus: 5 }, wisdom: { score: 10, bonus: 0 } },
    },
  }, gmSeat);

  const eResist = await combat.add({ recordId: resistNpc.id, hp: 40, ac: 14, faction: "foe" }, gmSeat);
  const eImmune = await combat.add({ recordId: immuneNpc.id, hp: 30, ac: 13, faction: "foe" }, gmSeat);
  const eTroll = await combat.add({ recordId: trollNpc.id, hp: 60, ac: 15, faction: "foe" }, gmSeat);
  combat.update(eResist.id, { initresult: 20 }, gmSeat);
  combat.update(eImmune.id, { initresult: 15 }, gmSeat);
  combat.update(eTroll.id, { initresult: 10 }, gmSeat);

  combat.addEffect(eResist.id, { label: "Burning; DMGO: 10 fire", duration: 3 }, gmSeat);
  combat.addEffect(eImmune.id, { label: "Burning; DMGO: 10 fire", duration: 3 }, gmSeat);
  combat.addEffect(eImmune.id, { label: "Dazed; SAVES: DC 1 wisdom", duration: 3 }, gmSeat);
  combat.addEffect(eTroll.id, { label: "Trollish; REGEN: 10 fire, acid", duration: 0 }, gmSeat);
  combat.setHealth(eTroll.id, { wounds: 20 }, gmSeat);

  // Turn 1: Fire Demon takes 5 (10 fire resisted)
  await combat.next(gmSeat);
  assert.equal(combat.vitals(eResist).wounds, 5, "Fire-resistant NPC should take 5 from DMGO: 10 fire");

  // Turn 2: Flame Spirit takes 0 (fire immune) and shakes off SAVES: DC 1 wisdom
  await combat.next(gmSeat);
  assert.equal(combat.vitals(eImmune).wounds, 0, "Fire-immune NPC should take 0 from DMGO: 10 fire");
  assert.ok(!eImmune.effects.some((e) => /Dazed/i.test(e.label)), "SAVES: DC 1 wisdom should clear at start of turn");

  // Turn 3: Bog Troll regenerates 10 HP (wounds 20 -> 10)
  await combat.next(gmSeat);
  assert.equal(combat.vitals(eTroll).wounds, 10, "Bog Troll should regenerate 10 HP at start of turn");

  // Suppress Bog Troll regeneration with fire damage, cycle back to Troll turn
  combat.addEffect(eTroll.id, { label: "Torch Burn; DMGO: 4 fire", duration: 2 }, gmSeat);
  await combat.next(gmSeat); // Round 2: Fire Demon
  await combat.next(gmSeat); // Flame Spirit
  eTroll.tookTypes = ["fire"];
  const woundsBeforeSuppressed = combat.vitals(eTroll).wounds;
  await combat.next(gmSeat); // Troll turn: regen suppressed by fire, plus 4 fire DMGO
  assert.equal(combat.vitals(eTroll).wounds, woundsBeforeSuppressed + 4, "Fire damage must suppress REGEN: 10 fire, acid");

  // 2. Nonmagical / Silver Qualifier checks via real 5E weapon damageRoll
  const attacker = records.create({
    type: "character",
    name: "Vael",
    owner: "Alice",
    data: {
      hp: { total: 35, wounds: 0, temp: 0 },
      ac: { total: 16 },
      passive: 15,
      abilities: {
        strength: { score: 10, bonus: 0, save: 5, saveprof: true },
        dexterity: { score: 14, bonus: 2, save: 2, saveprof: false },
        constitution: { score: 14, bonus: 2, save: 4, saveprof: true },
        intelligence: { score: 10, bonus: 0, save: 0, saveprof: false },
        wisdom: { score: 14, bonus: 2, save: 2, saveprof: false },
        charisma: { score: 12, bonus: 1, save: 1, saveprof: false },
      },
      skilllist: {
        s1: { name: "Insight", total: 4 },
        s2: { name: "Investigation", total: 2 },
      },
      attacks: {
        w1: { name: "Longsword", type: "melee", bonus: 5, dice: "1d2", damageBonus: 9, dmgtype: "slashing" },
        w2: { name: "Longsword +1", type: "melee", bonus: 6, dice: "1d2", damageBonus: 9, dmgtype: "slashing" },
        w3: { name: "Silvered Longsword", type: "melee", bonus: 5, dice: "1d2", damageBonus: 9, dmgtype: "slashing" },
      },
    },
  }, gmSeat);

  combat.setHealth(eResist.id, { wounds: 0 }, gmSeat);
  eResist.effects = [];
  const eVael = await combat.add({ recordId: attacker.id, faction: "friend" }, gmSeat);
  combat.target(eVael.id, eResist.id, true, gmSeat);
  const whoVael = { recordId: attacker.id, entryId: eVael.id };
  const r1 = await combat.damageRoll(whoVael, "w1", gmSeat, "Vael");
  assert.equal(combat.vitals(eResist).wounds, Math.floor(r1.total / 2), "Nonmagical slashing should be resisted to half");
  const wAfter1 = combat.vitals(eResist).wounds;
  const r2 = await combat.damageRoll(whoVael, "w2", gmSeat, "Vael");
  assert.equal(combat.vitals(eResist).wounds, wAfter1 + r2.total, "Magical +1 weapon should bypass nonmagical resistance (full damage)");
  const wAfter2 = combat.vitals(eResist).wounds;
  const r3 = await combat.damageRoll(whoVael, "w3", gmSeat, "Vael");
  assert.equal(combat.vitals(eResist).wounds, wAfter2 + r3.total, "Silvered weapon should bypass non-silvered resistance (full damage)");

  // 3. NPC Temp HP & NPC Concentration parity
  combat.setHealth(eImmune.id, { wounds: 0, temp: 8 }, gmSeat);
  assert.equal(combat.vitals(eImmune).temp, 8, "NPC should hold 8 Temp HP");
  await combat.damage(eImmune.id, 5, gmSeat);
  assert.equal(combat.vitals(eImmune).temp, 3, "NPC Temp HP should soak 5 damage (3 left)");
  assert.equal(combat.vitals(eImmune).wounds, 0, "NPC wounds should remain 0 after Temp HP soak");

  combat.update(eImmune.id, { concentration: "Hold Person" }, gmSeat);
  assert.equal(combat.viewFor(gmSeat).entries.find((e) => e.id === eImmune.id)?.concentrating, "Hold Person", "NPC concentration must appear in tracker view");
  combat.update(eImmune.id, { concentration: "" }, gmSeat);
  assert.equal(combat.viewFor(gmSeat).entries.find((e) => e.id === eImmune.id)?.concentrating, undefined, "Clearing NPC concentration removes badge");

  // 4. Party Sheet Saving Throws & Passives
  records.create({ id: "party", type: "party", name: "Party", visibility: "all", data: { members: [attacker.id] } }, gmSeat);
  const pv = await partyView(server.agent, gmSeat);
  const m = pv.members.find((x) => x.id === attacker.id);
  assert.equal(m?.saves?.length, 6, `Party member should expose 6 saves, got ${m?.saves?.length}`);
  assert.equal(m.saves.find((s) => s.key === "STR")?.bonus, 5, "STR save bonus should be +5");
  assert.equal(m.saves.find((s) => s.key === "STR")?.prof, true, "STR save prof should be true");
  assert.equal(m.passives?.perc, 15, "Passive Perception should be 15");
  assert.equal(m.passives?.ins, 14, "Passive Insight should be 14");
  assert.equal(m.passives?.inv, 12, "Passive Investigation should be 12");

  // 5. Connect GM & Guest (passwordless Guest Join!) and open a scene
  const gmConn = await connectWs(info.port, { name: "GM", password: "", hostToken: info.hostToken });
  sockets.push(gmConn.ws);
  const guestConn = await connectWs(info.port, { name: "QuickGuest", password: "", accountPassword: "" });
  sockets.push(guestConn.ws);
  assert.equal(guestConn.joined.you?.role ?? guestConn.joined.role, "player", "Passwordless browser Guest Join must succeed");

  gmConn.ws.send(JSON.stringify({
    type: "scene",
    scene: {
      id: "parity-scene",
      name: "Parity Hall",
      width: 1000,
      height: 1000,
      padding: 0,
      backgroundColor: "#111",
      darkness: 0.5,
      grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" },
      walls: [],
      lights: [],
      tokens: [],
    },
  }));
  await wait(80);
  const tok = map.place({
    recordId: attacker.id,
    name: "Vael",
    x: 200,
    y: 200,
    faction: "friend",
    flipX: true,
    locked: true,
    auras: [
      { radius: 10, color: "#f2c14e", gmOnly: false, label: "Aura of Protection" },
      { radius: 30, color: "#ff4444", gmOnly: true, label: "GM Trap Trigger" },
    ],
    bar2: { value: 4, max: 10, color: "#56b4e9", label: "Mana" },
  }, gmSeat);
  assert.ok(tok?.id, "Token should be placed on open scene");
  map.update(tok.id, { light: "torch" }, gmSeat);
  assert.ok(map.tokens().find((t) => t.id === tok.id)?.light, "Token should have lit torch");

  calendar().advance({ minutes: 65 }, gmSeat);
  assert.equal(map.tokens().find((t) => t.id === tok.id)?.light, null, "Advancing calendar 65m must extinguish 60m torch");

  const gmTok = map.viewFor(gmSeat, "tok-gm").tokens.find((t) => t.id === tok.id);
  assert.equal(gmTok?.auras?.length, 2, "GM should see both public and GM-only auras");
  assert.equal(gmTok?.flipX, true, "flipX should persist");
  assert.equal(gmTok?.locked, true, "locked should persist");
  assert.equal(gmTok?.bar2?.value, 4, "bar2 should persist");

  const playerSeat = { role: "player", name: "Alice" };
  const plTok = map.viewFor(playerSeat, "tok-pl").tokens.find((t) => t.id === tok.id);
  assert.equal(plTok?.auras?.length, 1, "Player must NOT see gmOnly aura");
  assert.equal(plTok?.auras?.[0]?.radius, 10, "Player should see public 10ft aura");
  assert.throws(() => map.move(tok.id, { x: 250, y: 200 }, playerSeat), /locked/i, "Locked token must reject player move");

  // 6. Multi-Line Macro Persistence & Clean Theater Act Audio Switching

  const longMacro = `/me charges @target!\n/roll 1d20+5 #Attack\n/me shouts a war cry! ${"x".repeat(320)}`;
  gmConn.ws.send(JSON.stringify({ type: "quickslots", slots: [{ kind: "macro", text: longMacro, label: "Charge Macro" }] }));
  await wait(120);
  const savedSlots = server.persisted().quickSlots?.["@gm"] ?? [];
  assert.ok(savedSlots[0]?.text?.includes("\n") && savedSlots[0].text.length > 340, "Multi-line macro >300 chars must persist intact");

  gmConn.ws.send(JSON.stringify({ type: "theater", action: "create", act: { name: "Tavern", keepAudio: false, music: { id: "music/tavern.mp3", group: "Tavern", volume: 0.5, order: "list", repeat: "all" }, ambience: [{ id: "ambience/hearth.ogg", volume: 0.6 }, { id: "ambience/crowd.ogg", volume: 0.4 }] } }));
  gmConn.ws.send(JSON.stringify({ type: "theater", action: "create", act: { name: "Silent Vault", keepAudio: false, music: null, ambience: [] } }));
  await wait(120);
  const acts = server.persisted().theater?.acts ?? [];
  const act1 = acts.find((a) => a.name === "Tavern");
  const act2 = acts.find((a) => a.name === "Silent Vault");
  assert.ok(act1 && act2, "Both Theater Acts should be created");
  const lastScape = () => [...gmConn.inbox].reverse().find((m) => m.type === "soundscape")?.soundscape;
  gmConn.ws.send(JSON.stringify({ type: "theater", action: "live", id: act1.id }));
  await wait(120);
  assert.equal(lastScape()?.ambience?.length, 2, "Act 1 should activate 2 ambience layers");
  assert.equal(lastScape()?.music?.id, "music/tavern.mp3", "Act 1 should start music");
  gmConn.ws.send(JSON.stringify({ type: "theater", action: "live", id: act2.id }));
  await wait(120);
  assert.equal(lastScape()?.ambience?.length, 0, "Act 2 must clear prior Act ambience (no bleed)");
  assert.equal(lastScape()?.music, null, "Act 2 must stop prior Act music (no bleed)");

  console.log("ok feature-parity host: DMGO/REGEN/SAVES, qualifiers, NPC temp/conc, calendar torches, party saves, auras/flip/lock/bar2, Act audio, multi-line macros, guest join");
} finally {
  for (const ws of sockets) try { ws.close(); } catch {}
  await server.stop();
}
