// Worldbuilding's system-free character sheet (docs/core-ui-design.md, decision 7; shared/worldbuilding/sheet.mjs,
// electron/worldbuilding.cjs): a blank is stamped data.ruleset worldbuilding; custom fields are added, changed,
// removed and rolled (d20 + the value, or the field's own formula); resources, with HP the one the tracker wounds;
// an older C&C-shaped character moves onto the sheet when the campaign opens (its old data kept); a player edits
// and rolls their own, and not another's; no C&C rule runs on any of it.
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";
import { applyChanges, blank, formulaOf, migrate, validFormula } from "../shared/worldbuilding/sheet.mjs";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

let passed = 0;
function assert(condition, message) {
  if (!condition) throw new Error(message);
  passed += 1;
}
const refused = async (run) => {
  try {
    await run();
    return false;
  } catch {
    return true;
  }
};

// The rules of the sheet itself.
assert(formulaOf({ value: 14 }) === "1d20+14", `d20 + value: ${formulaOf({ value: 14 })}`);
assert(formulaOf({ value: -2 }) === "1d20-2", `a negative value: ${formulaOf({ value: -2 })}`);
assert(formulaOf({ value: 3, formula: "2d6+{value}" }) === "2d6+3", "its own formula");
assert(formulaOf({ value: 3, formula: "rm -rf" }) === "1d20+3", "a bad formula is never rolled");
assert(validFormula("4d6kh3+{value}") && !validFormula("{value}") && !validFormula("1d20;alert(1)") && !validFormula("1d20+".padEnd(50, "1")), "formulas: dice needed, plain characters, 40 at most");
assert((await refused(() => applyChanges(blank(), "X", [{ path: "attributes.strength.score", value: 18 }]))) === true, "a C&C path is refused");
console.log("ok sheet rules");

// An older Worldbuilding character (made on the C&C sheet: no data.ruleset), saved in the campaign.
const OLD = {
  id: "character-old",
  type: "character",
  name: "Old Bram",
  owner: "",
  visibility: "gm",
  data: {
    attributes: { strength: { score: 14, prime: 1 }, dexterity: { score: 9, prime: 0 }, constitution: { score: 12, prime: 0 }, intelligence: { score: 10, prime: 0 }, wisdom: { score: 11, prime: 0 }, charisma: { score: 8, prime: 0 } },
    level: 2,
    hp: { total: 15, wounds: 4 },
    ac: { total: 13 },
    race: "Human",
    exp: 120,
    notes: "Lost his brother at the ford.",
    portrait: "portrait-1.png",
    inventorylist: { "id-00001": { name: "Backpack", count: 1, carried: 1 }, "id-00002": { name: "Rope", count: 1, carried: 1, location: "Backpack" } },
    coins: { "id-00001": { name: "GP", amount: 7 } },
  },
};
const OTHER = { id: "character-5e", type: "character", name: "Visitor", owner: "", visibility: "gm", data: { ruleset: "dnd5e", hp: { total: 9, wounds: 0 } } };

const changes = [];
const server = createTableServer({ ruleset: "Worldbuilding", saved: { records: [OLD, OTHER] }, onChange: (kind) => changes.push(kind) });
const sockets = [];
try {
  const info = await server.listen({ port: 0, password: "" });
  const ctx = { table: () => server };
  const tool = async (name, args = {}) => JSON.parse((await callTool(name, args, ctx)).content[0].text);
  const agent = server.agent;
  const get = (id) => agent.records.get(id);

  // Migration when the campaign opens: the old record is on the Worldbuilding sheet, nothing lost.
  const moved = get("character-old").data;
  assert(moved.ruleset === "worldbuilding", "the old character is stamped worldbuilding");
  const label = (data, name) => Object.values(data.fields).find((field) => field.label === name);
  assert(label(moved, "Strength")?.value === 14 && label(moved, "Strength").kind === "number" && label(moved, "Charisma")?.value === 8, `attributes are number fields: ${JSON.stringify(moved.fields)}`);
  assert(label(moved, "Level")?.value === 2 && label(moved, "AC")?.value === 13, "level and AC are fields");
  assert(moved.concept === "Human", `the concept from the race: ${moved.concept}`);
  assert(moved.notes === OLD.data.notes && moved.portrait === "portrait-1.png" && moved.exp === 120 && moved.coins["id-00001"].amount === 7, "notes, portrait, XP and coins carry over");
  assert(moved.inventorylist["id-00002"].location === "Backpack", "the inventory and its container carry over");
  assert(Object.values(moved.resources)[0].label === "HP" && Object.values(moved.resources)[0].value === 11 && moved.hp.total === 15 && moved.hp.wounds === 4, `HP is a resource: ${JSON.stringify(moved.resources)}`);
  assert(moved.legacyCnc.attributes.strength.score === 14 && moved.legacyCnc.level === 2, "the old data is kept under legacyCnc");
  assert(get("character-5e").data.ruleset === "dnd5e" && !get("character-5e").data.fields, "a character of another game is left alone");
  assert(changes.includes("records"), "the move marks the campaign's records to be saved");
  // Opened again from what was saved: moved once, not again.
  const reopened = createTableServer({ ruleset: "Worldbuilding", saved: { records: agent.records.list() } });
  assert(JSON.stringify(reopened.agent.records.get("character-old").data) === JSON.stringify(moved) && !moved.legacyCnc.legacyCnc, "a moved character is not moved again");
  await reopened.close?.();
  // The same record in a C&C campaign stays C&C's.
  const cnc = createTableServer({ ruleset: "Castles & Crusades", saved: { records: [OLD] } });
  assert(!cnc.agent.records.get("character-old").data.ruleset && !cnc.agent.records.get("character-old").data.fields, "a C&C campaign's characters are left alone");
  await cnc.close?.();
  assert(migrate({ ...OLD.data, backstory: "Born at sea.", languagelist: { "id-00001": { name: "Common" } } }).notes.endsWith("Born at sea.") && label(migrate({ ...OLD.data, languagelist: { "id-00001": { name: "Common" } } }), "Languages")?.value === "Common", "backstory and languages carry over");

  // Create: the agent's build (as Create stamps it).
  const built = await tool("kraken_build_character", { spec: { name: "Ysolde", concept: "Smuggler captain", fields: [{ label: "Nerve", value: 3, formula: "2d6+{value}" }, { label: "Home", kind: "text", value: "Port Varn" }], resources: [{ label: "HP", value: 10, max: 12 }], items: ["Lantern"] } });
  const ys = get(built.id);
  assert(ys.data.ruleset === "worldbuilding" && ys.data.concept === "Smuggler captain" && ys.data.hp.total === 12 && ys.data.hp.wounds === 2, `built: ${JSON.stringify(ys.data)}`);

  // Edit fields through kraken_character_edit: add, change, re-kind, remove.
  let out = await tool("kraken_character_edit", { id: ys.id, changes: [{ path: "fields.add", value: { label: "Reputation", value: 5 } }, { path: "fields.add", value: "Wits" }] });
  const key = (data, name) => Object.entries(data.fields).find(([, field]) => field.label === name)?.[0];
  const rep = key(out, "Reputation");
  const wits = key(out, "Wits");
  assert(rep && wits && out.fields[wits].value === 0 && out.fields[wits].kind === "number", `fields added: ${JSON.stringify(out.fields)}`);
  out = await tool("kraken_character_edit", { id: ys.id, changes: [{ path: `fields.${rep}.value`, value: 7 }, { path: `fields.${wits}.label`, value: "Cunning" }, { path: `fields.${wits}.formula`, value: "3d6+{value}" }] });
  assert(out.fields[rep].value === 7 && out.fields[wits].label === "Cunning" && out.fields[wits].formula === "3d6+{value}", "fields changed");
  assert(await refused(() => tool("kraken_character_edit", { id: ys.id, changes: [{ path: `fields.${rep}.formula`, value: "1d20; drop" }] })), "a bad formula is refused");
  out = await tool("kraken_character_edit", { id: ys.id, changes: [{ path: `fields.${wits}`, value: null }] });
  assert(!out.fields[wits] && out.fields[rep], "a field removed");

  // Roll a field: d20 + the value by default, its own formula otherwise (the host's dice, in chat).
  agent.dice.force([11]);
  let roll = await tool("kraken_siege_check", { id: ys.id, attribute: "Reputation" });
  assert(roll.formula === "1d20+7" && roll.total === 18, `Reputation: ${JSON.stringify(roll)}`);
  agent.dice.force([4, 5]);
  roll = await tool("kraken_siege_check", { id: ys.id, attribute: "Nerve", dc: 10 });
  assert(roll.formula === "2d6+3" && roll.total === 12 && roll.success === true, `Nerve 2d6+3: ${JSON.stringify(roll)}`);
  assert(agent.chatLog(5).some((line) => /\[CHECK\] Nerve 3 \[DC 10\]/.test(line.roll?.label ?? "")), "the roll is in chat");
  assert(await refused(() => tool("kraken_siege_check", { id: ys.id, attribute: "Home" })), "a text field does not roll");

  // Resources and the tracker: HP is what the tracker wounds, and an edit keeps the tracker's damage.
  const view = await tool("kraken_combat", { action: "add", recordId: ys.id });
  const entry = view.entries.find((item) => item.recordId === ys.id);
  await tool("kraken_combat", { action: "init", which: "all" });
  await tool("kraken_combat", { action: "damage", id: entry.id, amount: 5 });
  assert(get(ys.id).data.hp.wounds === 7, `the tracker wounds HP: ${JSON.stringify(get(ys.id).data.hp)}`);
  out = await tool("kraken_character_edit", { id: ys.id, changes: [{ path: "notes", value: "Owes the Guild." }] });
  const hpRow = Object.values(out.resources).find((row) => row.label === "HP");
  assert(hpRow.value === 5 && out.hp.wounds === 7, `damage survives an edit: ${JSON.stringify(out.resources)}`);
  await tool("kraken_combat", { action: "heal", id: entry.id, amount: 3 });
  const hpKey = Object.entries(out.resources).find(([, row]) => row.label === "HP")[0];
  out = await tool("kraken_character_edit", { id: ys.id, changes: [{ path: `resources.${hpKey}.max`, value: 14 }, { path: "resources.add", value: { label: "Mana", value: 4, max: 6 } }] });
  assert(out.hp.total === 14 && out.hp.wounds === 6 && Object.values(out.resources).some((row) => row.label === "Mana" && row.max === 6), `HP max and Mana: ${JSON.stringify(out)}`);

  // Inventory: by name, a container's contents follow it; a dropped item.
  await tool("kraken_character_edit", { id: ys.id, changes: [{ path: "inventory.add", value: "Sack" }] });
  const items = () => Object.entries(get(ys.id).data.inventorylist);
  const sack = items().find(([, item]) => item.name === "Sack")[0];
  const lantern = items().find(([, item]) => item.name === "Lantern")[0];
  await tool("kraken_character_edit", { id: ys.id, changes: [{ path: `inventorylist.${lantern}.location`, value: "Sack" }] });
  await tool("kraken_character_edit", { id: ys.id, changes: [{ path: `inventorylist.${sack}.carried`, value: 0 }] });
  assert(get(ys.id).data.inventorylist[lantern].carried === 0, "the sack dropped takes the lantern");
  assert(await refused(() => tool("kraken_character_edit", { id: ys.id, changes: [{ path: `inventorylist.${sack}.location`, value: "Sack" }] })), "a container never goes inside itself");
  agent.records.create({ type: "item", name: "Compass", visibility: "gm", data: { weight: 1 } }, agent.seat);
  const dropped = await tool("kraken_character_drop", { id: ys.id, record: "Compass" });
  assert(dropped.added === "item" && dropped.gear.some((line) => line.startsWith("Compass")), "an item dropped on the sheet");
  assert(get(ys.id).data.ruleset === "worldbuilding" && !get(ys.id).data.attributes, "no C&C data appeared");

  // The party: a group check rolls each Worldbuilding member's field of that name.
  await tool("kraken_party_edit", { members: [OLD.id, ys.id] });
  agent.dice.force([10]);
  const group = await tool("kraken_party_group_check", { kind: "check", attribute: "Strength", dc: 20 });
  assert(agent.chatLog(8).some((line) => /\[CHECK\] Strength 14 \[DC 20\]/.test(line.roll?.label ?? "") && line.roll.total === 24), `Old Bram's Strength field rolled: ${JSON.stringify(group)}`);

  // The migrated character on the tracker: its damage holds through an edit of something else.
  const bramEntry = (await tool("kraken_combat", { action: "add", recordId: OLD.id })).entries.find((item) => item.recordId === OLD.id);
  await tool("kraken_combat", { action: "damage", id: bramEntry.id, amount: 3 });
  out = await tool("kraken_character_edit", { id: OLD.id, changes: [{ path: "concept", value: "Ferryman" }] });
  assert(out.hp.wounds === 7 && Object.values(out.resources).find((row) => row.label === "HP").value === 8, `Old Bram's damage holds: ${JSON.stringify(out.resources)}`);

  // The GM's Create, as createBlank sends it: no HP resource, and the tracker and party sheet still take it.
  const gm = await (async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${info.port}`);
    const inbox = [];
    ws.on("message", (raw) => inbox.push(JSON.parse(raw.toString())));
    await new Promise((resolve) => ws.on("open", resolve));
    sockets.push(ws);
    ws.send(JSON.stringify({ type: "join", name: "GM", hostToken: info.hostToken }));
    return { inbox, send: (msg) => ws.send(JSON.stringify(msg)) };
  })();
  const until = async (test, what) => {
    const start = Date.now();
    while (Date.now() - start < 3000) {
      const found = test();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    throw new Error(`waiting for ${what}`);
  };
  await until(() => gm.inbox.some((m) => m.type === "ok"), "the GM's seat");
  gm.send({ type: "op", op: "create", req: "g1", input: { type: "character", name: "New character", visibility: "gm", data: blank() } });
  const blankId = (await until(() => gm.inbox.find((m) => m.type === "op-result" && m.req === "g1"), "the GM's create")).id;
  assert(get(blankId).data.ruleset === "worldbuilding" && !get(blankId).data.hp, "the GM's blank: Worldbuilding, no HP yet");
  const blankEntry = (await tool("kraken_combat", { action: "add", recordId: blankId })).entries.find((item) => item.recordId === blankId);
  await tool("kraken_combat", { action: "init", which: "all" });
  await tool("kraken_combat", { action: "damage", id: blankEntry.id, amount: 2 });
  const party = await tool("kraken_party_edit", { members: [OLD.id, ys.id, blankId] });
  assert(party.members.length === 3 && party.members.some((member) => member.id === blankId), "a blank with no HP is on the tracker and the party sheet");

  // Level up and class change are refused (no levels, no classes); an import is moved onto the sheet.
  assert(await refused(() => tool("kraken_level_up", { id: ys.id })), "no level up");
  assert(await refused(() => tool("kraken_class_change", { id: ys.id, mode: "reclass", className: "Fighter" })), "no class change");
  const imported = await tool("kraken_character_import", { text: JSON.stringify({ format: "kraken-character", name: "Imported Ivo", data: { name: "Imported Ivo", attributes: { wisdom: { score: 16, prime: 1 } }, hp: { total: 6, wounds: 0 } } }) });
  assert(get(imported.id).data.ruleset === "worldbuilding" && label(get(imported.id).data, "Wisdom")?.value === 16, `an import moved onto the sheet: ${JSON.stringify(imported)}`);

  // A player makes and edits their own (as the sheet sends it), rolls it, and cannot touch another's.
  const join = (name) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${info.port}`);
      const inbox = [];
      ws.on("message", (raw) => inbox.push(JSON.parse(raw.toString())));
      ws.on("error", reject);
      ws.on("open", () => ws.send(JSON.stringify({ type: "join", name, password: "" })));
      const poll = setInterval(() => {
        if (inbox.some((m) => m.type === "ok")) {
          clearInterval(poll);
          resolve({ ws, inbox, send: (msg) => ws.send(JSON.stringify(msg)) });
        }
      }, 10);
    });
  const waitFor = async (test, what) => {
    const start = Date.now();
    while (Date.now() - start < 3000) {
      const found = test();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    throw new Error(`waiting for ${what}`);
  };
  const ann = await join("Ann");
  sockets.push(ann.ws);
  // Create as the client's createBlank sends it (a player's data is replaced by the host's blank).
  ann.send({ type: "op", op: "create", req: "c1", input: { type: "character", name: "Pell", visibility: "owner", data: { attributes: { strength: { score: 18 } } } } });
  const made = await waitFor(() => ann.inbox.find((m) => m.type === "op-result" && m.req === "c1"), "the player's create");
  const pell = get(made.id ?? made.record?.id);
  assert(pell && pell.owner === "Ann" && pell.data.ruleset === "worldbuilding" && !pell.data.attributes, `the player's blank: ${JSON.stringify(made)}`);
  ann.send({ type: "character-edit", id: pell.id, changes: [{ path: "concept", value: "Hedge witch" }, { path: "fields.add", value: { label: "Lore", value: 4 } }] });
  await waitFor(() => get(pell.id).data.concept === "Hedge witch", "the player's edit");
  const lore = key(get(pell.id).data, "Lore");
  assert(get(pell.id).data.fields[lore].value === 4, "the player's field");
  agent.dice.force([10]);
  ann.send({ type: "siege-check", id: pell.id, attribute: lore, kind: "check" });
  await waitFor(() => agent.chatLog(5).some((line) => /\[CHECK\] Lore 4/.test(line.roll?.label ?? "") && line.roll.total === 14), "the player's roll");
  assert(true, "the player rolls their own field");
  const before = JSON.stringify(get(ys.id).data);
  ann.send({ type: "character-edit", id: ys.id, changes: [{ path: "concept", value: "Hijacked" }] });
  ann.send({ type: "op", op: "update", req: "u1", id: pell.id, patch: { data: { fields: { [lore]: { value: 99 } } } } });
  await waitFor(() => ann.inbox.find((m) => m.type === "op-result" && m.req === "u1"), "the raw update's answer");
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert(JSON.stringify(get(ys.id).data) === before, "a player cannot change another's character");
  assert(get(pell.id).data.fields[lore].value === 4, "a raw record change cannot set a field (only the sheet's edit)");

  console.log(`WORLDBUILDING_OK ${passed} checks`);
} finally {
  for (const ws of sockets) ws.close();
  await server.close?.();
}
process.exit(0);
