// Darkness and lights a creature carries (no window): the Darkness spell as an
// effect on a token (5E's Darkness, Deeper Darkness) is magical darkness centred
// on the token that moves with it, hides what is inside from a player with
// normal sight (Devil's Sight sees in), and ends with the effect; and a light
// its character has equipped (a torch in hand, a lantern with oil, an item a
// Light spell was cast on) shines from its token by itself, follows it, and goes
// out when it is unequipped or dropped, never twice with the Torch effect.
import "./loopback.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

let passed = 0;
function assert(condition, message) {
  if (!condition) throw new Error(message);
  passed += 1;
}

// A lit hall (darkness 0): 50 px squares of 5 feet, 10 px a foot.
const scene = {
  id: "hall",
  name: "Hall",
  width: 1500,
  height: 600,
  padding: 0,
  backgroundColor: "#000",
  darkness: 0,
  grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" },
  lights: [],
  tokens: [],
  walls: [],
};

const server = createTableServer({ ruleset: "D&D 5E" });
try {
  await server.listen({ port: 0, password: "" });
  const agent = server.agent;
  const ctx = { table: () => server };
  const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
  const fx = (args) => tool("kraken_effects", args);
  agent.map.setScene(scene);
  await agent.map.ready;
  await agent.effects.ready;

  const hagar = agent.records.create({ type: "character", name: "Hagar", owner: "p1", visibility: "owner", data: { ruleset: "dnd5e", hp: { total: 20, wounds: 0 }, inventorylist: { id1: { name: "Torch", count: 1, carried: 1 } } } }, agent.seat);
  const goblin = agent.records.create({ type: "npc", name: "Goblin", data: { hp: 7, ac: 13 } }, agent.seat);
  await tool("kraken_token_place", { recordId: hagar.id, col: 2, row: 5 });
  await tool("kraken_token_place", { recordId: goblin.id, col: 10, row: 5 });
  const tokenOf = (record) => agent.map.tokens().find((token) => token.recordId === record.id);
  const gm = () => agent.map.viewFor({ role: "dm", name: "GM" }, "");
  const p1 = () => agent.map.viewFor({ role: "player", name: "p1" }, "");
  const seesGoblin = () => p1().tokens.some((token) => token.id === tokenOf(goblin).id);
  assert(seesGoblin(), "a lit hall: the player sees the goblin");

  // --- Darkness on a token ------------------------------------------------------------------------
  const list = (await fx({ action: "list" })).effects;
  const preset = list.find((item) => item.id === "darkness");
  assert(preset && preset.kind === "light" && preset.label === "Darkness; DARK: 15" && preset.burn === 10, `5E lists Darkness with the lights: ${JSON.stringify(preset)}`);
  const put = await fx({ action: "apply", to: { tokenId: tokenOf(goblin).id }, preset: "darkness" });
  assert(put.effect.duration === 100, `10 minutes of 6-second rounds: ${put.effect.duration}`);
  let area = gm().darkAreas.find((item) => item.id.startsWith(`fx:${tokenOf(goblin).id}`));
  assert(area && area.x === tokenOf(goblin).x && area.y === tokenOf(goblin).y && area.radiusPx === 150, `the GM sees 15 feet of darkness on the goblin: ${JSON.stringify(area && { ...area, polygon: undefined })}`);
  assert(!seesGoblin(), "the goblin inside its darkness is hidden from a player with normal sight");
  assert(p1().darkAreas.some((item) => item.id === area.id), "the player is sent the darkness itself");
  // It moves with the token.
  await tool("kraken_token_move", { id: tokenOf(goblin).id, col: 20, row: 5 });
  area = gm().darkAreas.find((item) => item.id.startsWith(`fx:${tokenOf(goblin).id}`));
  assert(area.x === tokenOf(goblin).x && area.y === tokenOf(goblin).y, "the darkness follows the token");
  assert(!seesGoblin(), "and still hides it");
  // A creature beside the darkness is seen; one inside it is not.
  const kobold = agent.records.create({ type: "npc", name: "Kobold", data: { hp: 5, ac: 12 } }, agent.seat);
  await tool("kraken_token_place", { recordId: kobold.id, col: 21, row: 5 });
  const seesKobold = () => p1().tokens.some((token) => token.id === tokenOf(kobold).id);
  assert(!seesKobold(), "a kobold 5 feet from the bearer is inside the darkness too");
  await tool("kraken_token_move", { id: tokenOf(kobold).id, col: 26, row: 5 });
  assert(seesKobold(), "30 feet away it is outside and seen");
  // Devil's Sight sees into it.
  await tool("kraken_token_update", { id: tokenOf(hagar).id, senses: "Devil's Sight" });
  await tool("kraken_token_move", { id: tokenOf(goblin).id, col: 12, row: 5 });
  assert(seesGoblin(), "Devil's Sight sees the goblin inside the darkness");
  await tool("kraken_token_update", { id: tokenOf(hagar).id, senses: "" });
  assert(!seesGoblin(), "without it, hidden again");
  // Ends with the effect.
  await fx({ action: "remove", to: { tokenId: tokenOf(goblin).id }, effectId: put.effect.id });
  assert(!gm().darkAreas.length && seesGoblin(), "the effect ended: no darkness, the goblin seen");
  // kraken_token_update: darkness true (the game's), a number of feet, null ends it.
  let done = await tool("kraken_token_update", { id: tokenOf(goblin).id, darkness: true });
  assert(done.darkness && /^Darkness; DARK: 15/.test(done.darkness.label) && gm().darkAreas.length === 1 && !seesGoblin(), "kraken_token_update darkness true puts the Darkness effect on");
  done = await tool("kraken_token_update", { id: tokenOf(goblin).id, darkness: 60 });
  assert(gm().darkAreas.length === 1 && gm().darkAreas[0].radiusPx === 600, "a number of feet replaces it");
  await tool("kraken_token_update", { id: tokenOf(goblin).id, darkness: null });
  assert(!gm().darkAreas.length && seesGoblin(), "null ends it");
  // Its time runs out with game time (10 minutes): gone, the goblin seen.
  await fx({ action: "apply", to: { tokenId: tokenOf(goblin).id }, preset: "darkness" });
  await tool("kraken_calendar", { action: "advance", minutes: 9 });
  assert(gm().darkAreas.length === 1 && !seesGoblin(), "9 minutes on, still dark");
  await tool("kraken_calendar", { action: "advance", minutes: 2 });
  assert(!gm().darkAreas.length && seesGoblin(), "10 minutes on, the darkness has ended");
  assert(agent.chatLog(10).some((line) => /Darkness; DARK: 15'\] -> \[EXPIRED\] on Goblin/.test(line.text ?? "")), "its end is in chat");
  // A hidden bearer's darkness reaches the GM only.
  await tool("kraken_token_update", { id: tokenOf(goblin).id, darkness: true, hidden: true });
  assert(gm().darkAreas.length === 1 && !p1().darkAreas.length, "a hidden bearer's darkness is the GM's alone");
  await tool("kraken_token_update", { id: tokenOf(goblin).id, darkness: null, hidden: false });

  // --- Lights carried by items ------------------------------------------------------------------
  const itemLights = (view = gm()) => view.lights.filter((light) => light.id.startsWith(`item:${tokenOf(hagar).id}`));
  const fxLights = () => gm().lights.filter((light) => light.id.startsWith(`fx:${tokenOf(hagar).id}`));
  const setInventory = (inventorylist) => agent.records.update(hagar.id, { data: { ...agent.records.get(hagar.id).data, inventorylist } }, agent.seat, { replace: true });
  assert(!itemLights().length, "a torch only carried sheds nothing");
  setInventory({ id1: { name: "Torch", count: 1, carried: 2 } });
  let light = itemLights()[0];
  assert(light && light.x === tokenOf(hagar).x && light.y === tokenOf(hagar).y && light.brightPx === 200 && light.dimPx === 400 && light.animation === "torch", `a torch in hand: 20/40 feet on Hagar: ${JSON.stringify(light && { ...light, polygon: undefined })}`);
  assert(itemLights(p1()).length === 1, "the player sees it");
  await tool("kraken_token_move", { id: tokenOf(hagar).id, col: 4, row: 3 });
  light = itemLights()[0];
  assert(light.x === tokenOf(hagar).x && light.y === tokenOf(hagar).y, "the item's light follows its bearer");
  // The Torch effect and the torch in hand are one light; put out, it is out.
  const lit = await fx({ action: "apply", to: { tokenId: tokenOf(hagar).id }, preset: "torch" });
  assert(fxLights().length === 1 && !itemLights().length, "with the Torch effect on, one light (the effect's)");
  await fx({ action: "snuff", to: { tokenId: tokenOf(hagar).id }, effectId: lit.effect.id });
  assert(!fxLights().length && !itemLights().length, "the Torch put out: dark, though the torch is in hand");
  await fx({ action: "remove", to: { tokenId: tokenOf(hagar).id }, effectId: lit.effect.id });
  // Lighting it from the Effects window took the torch from the pack (bookkeeping): the burning torch was the effect.
  assert(Number(agent.records.get(hagar.id).data.inventorylist.id1?.count ?? 0) === 0 && !itemLights().length, "the Torch effect used the torch: none left to shine");
  // Unequipped, then dropped: out.
  setInventory({ id1: { name: "Torch", count: 1, carried: 1 } });
  assert(!itemLights().length, "unequipped: the light goes out");
  setInventory({ id1: { name: "Torch", count: 1, carried: 2 } });
  assert(itemLights().length === 1, "equipped again: lit");
  setInventory({});
  assert(!itemLights().length, "dropped: the light goes out");
  // A lantern needs its oil; a Light spell cast on a sword sheds the spell's light.
  setInventory({ a: { name: "Hooded Lantern", count: 1, carried: 2 } });
  assert(!itemLights().length, "a lantern with no oil sheds nothing");
  setInventory({ a: { name: "Hooded Lantern", count: 1, carried: 2 }, b: { name: "Flask of oil", count: 2, carried: 1 } });
  assert(itemLights().length === 1 && itemLights()[0].brightPx === 300, "with oil, the lantern's 30/60 feet");
  setInventory({ s: { name: "Longsword", count: 1, carried: 2, light: "light-spell" } });
  assert(itemLights().length === 1 && itemLights()[0].brightPx === 200 && itemLights()[0].color.toLowerCase() === "#f2f5ff", "a sword the Light spell was cast on shines");
  // The same light as an effect on the bearer is one light, the effect's: put out, it is out.
  const spell = await fx({ action: "apply", to: { tokenId: tokenOf(hagar).id }, preset: "light-spell" });
  assert(fxLights().length === 1 && !itemLights().length, "the Light effect and the lit sword: one light");
  await fx({ action: "snuff", to: { tokenId: tokenOf(hagar).id }, effectId: spell.effect.id });
  assert(!fxLights().length && !itemLights().length, "the effect put out: no light, though the sword is in hand");
  await fx({ action: "remove", to: { tokenId: tokenOf(hagar).id }, effectId: spell.effect.id });
  assert(itemLights().length === 1, "the effect gone: the sword shines again");
  setInventory({ s: { name: "Longsword", count: 1, carried: 0, light: "light-spell" } });
  assert(!itemLights().length, "left behind, it sheds nothing on Hagar");

  // D&D 3.5E: Darkness is 20 feet, Deeper Darkness 60; kraken_token_update darkness true is the game's own.
  const other = createTableServer({ ruleset: "D&D 3.5E" });
  try {
    await other.listen({ port: 0, password: "" });
    const ctx35 = { table: () => other };
    const tool35 = async (name, args) => JSON.parse((await callTool(name, args, ctx35)).content[0].text);
    other.agent.map.setScene(scene);
    await other.agent.map.ready;
    await other.agent.effects.ready;
    const names = (await tool35("kraken_effects", { action: "list" })).effects.filter((item) => /DARK:/.test(item.label)).map((item) => item.label);
    assert(names.includes("Darkness; DARK: 20") && names.includes("Deeper Darkness; DARK: 60") && !names.includes("Darkness; DARK: 15"), `3.5E lists its own darkness: ${names}`);
    const orc = other.agent.records.create({ type: "npc", name: "Orc", data: { hp: 6 } }, other.agent.seat);
    await tool35("kraken_token_place", { recordId: orc.id, col: 5, row: 5 });
    const orcToken = other.agent.map.tokens().find((token) => token.recordId === orc.id);
    const put35 = await tool35("kraken_token_update", { id: orcToken.id, darkness: true });
    assert(put35.darkness?.label === "Darkness; DARK: 20" && other.agent.map.viewFor({ role: "dm", name: "GM" }, "").darkAreas[0]?.radiusPx === 200, "3.5E: darkness true is its 20 feet");
  } finally {
    await other.close?.();
  }

  console.log(`check-carried-light-dark: ${passed} checks passed`);
} finally {
  await server.close?.();
}
process.exit(0);
