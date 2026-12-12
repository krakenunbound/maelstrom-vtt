// Worldbuilding's host: its characters' sheet has no game rules (shared/worldbuilding/sheet.mjs), so it takes
// the sheet's edits as typed, rolls a number field (d20 + it, or the field's own formula), takes an item or
// anything else dropped on it, builds one from a plain spec and moves the campaign's older C&C-shaped characters
// onto it when the campaign is opened. No C&C rule ever runs on one (electron/siege.cjs is never reached).
const sheet = require("../shared/worldbuilding/sheet.mjs");
const { default: MANIFEST } = require("../shared/worldbuilding/manifest.mjs");
const { editPaths } = require("../shared/rulesets/edit.mjs");

// The whitelist as check-manifests reads it (the work is sheet.applyChanges, which takes exactly these).
const EDIT_PATHS = editPaths(MANIFEST.edit);
const isWb = (record) => record?.type === "character" && record?.data?.ruleset === sheet.RULESET;
const isWbRuleset = (ruleset) => ruleset === "Worldbuilding";

function mine(record, seat) {
  if (seat.role !== "dm" && record.owner !== seat.name) throw new Error("You can only change your own character.");
}

// The sheet's changes ([{ path, value }]), as typed: fields.add / fields.<id> = null, resources likewise, inventory.add.
async function editWb(table, record, changes, seat) {
  mine(record, seat);
  const { name, data } = sheet.applyChanges(record.data, record.name, changes);
  return table.records.update(record.id, { name, data }, table.seat, { replace: true });
}

// A number field rolled as a check, in front of the table: field is its key or its label. bonus is added on; dc,
// when given, is what the total must reach.
async function rollWb(table, record, { field: which, bonus = 0, dc = 0, label } = {}, from) {
  const found = sheet.fieldNamed(record.data, which);
  if (!found) throw new Error(`${record.name} has no field "${String(which ?? "")}".`);
  if (found.field.kind === "text") throw new Error(`${found.field.label} is words, not a number to roll.`);
  const extra = Math.round(Number(bonus) || 0);
  const formula = sheet.formulaOf({ ...found.field, value: (Number(found.field.value) || 0) + extra });
  const target = Math.round(Number(dc) || 0);
  const said = `${label ? `${label} ` : ""}[CHECK] ${found.field.label} ${found.field.value}${target ? ` [DC ${target}]` : ""}`;
  const rolled = table.roll(formula, said, from || record.name);
  const total = Number(rolled?.total) || 0;
  return { field: found.key, label: found.field.label, formula, total, ...(target ? { success: total >= target } : {}) };
}

// Something dropped on the sheet: an item into the inventory (a copy of it, carried); anything else is a line in the notes.
async function dropWb(table, record, source, from) {
  const data = structuredClone(record.data);
  let summary;
  if (source.type === "item") {
    const list = (data.inventorylist = data.inventorylist && typeof data.inventorylist === "object" ? data.inventorylist : {});
    const { fgPath: _path, ...copy } = source.data ?? {};
    list[sheet.nextKey(list)] = { ...copy, name: source.name, count: 1, carried: 1 };
    summary = `${record.name} gets ${source.name}.`;
  } else {
    data.abilities = `${String(data.abilities ?? "").trim()}${String(data.abilities ?? "").trim() ? "\n" : ""}${source.name}`.slice(0, 8000);
    summary = `${record.name} gains ${source.name} (written into the abilities).`;
  }
  const updated = table.records.update(record.id, { data }, table.seat, { replace: true });
  table.say(summary, from || record.name, record.visibility === "gm");
  return { record: updated, added: source.type === "item" ? "item" : "ability", summary };
}

// A character from a plain spec (the agent's kraken_build_character): { name, concept, fields [{label, kind, value,
// formula}], resources [{label, value, max}], items [names], abilities, notes, appearance }.
async function buildWb(table, spec = {}, owner = "", seat = table.seat) {
  const changes = [];
  for (const key of ["concept", "abilities", "notes", "appearance"]) if (spec[key] !== undefined) changes.push({ path: key, value: spec[key] });
  for (const field of Array.isArray(spec.fields) ? spec.fields : []) changes.push({ path: "fields.add", value: field });
  for (const resource of Array.isArray(spec.resources) ? spec.resources : []) changes.push({ path: "resources.add", value: resource });
  for (const item of Array.isArray(spec.items) ? spec.items : []) changes.push({ path: "inventory.add", value: typeof item === "string" ? item : item?.name });
  const built = changes.length ? sheet.applyChanges(sheet.blank(), "", changes).data : sheet.blank();
  const name = String(spec.name ?? "").trim().slice(0, 120) || "New character";
  const record = table.records.create({ type: "character", name, owner, visibility: owner ? "owner" : "gm", data: built }, seat);
  return { record, problems: [] };
}

// The campaign's older characters (no data.ruleset: made on the C&C sheet before Worldbuilding had its own) moved
// onto the Worldbuilding sheet, once: a moved one carries data.ruleset. Their old data stays under legacyCnc.
function migrateCampaign(records, ruleset) {
  if (!isWbRuleset(ruleset)) return [];
  const seat = { role: "dm", name: "GM" };
  const moved = [];
  for (const record of records.list({ type: "character" })) {
    if (!sheet.needsMove(record.data)) continue;
    records.update(record.id, { data: sheet.migrate(record.data ?? {}) }, seat, { replace: true });
    moved.push(record.id);
  }
  return moved;
}

// A character imported into a Worldbuilding campaign as C&C's (siege.cjs importCharacter: no data.ruleset) moves
// onto the Worldbuilding sheet at once, as the older ones do when the campaign opens.
function adoptImported(table, record) {
  if (!isWbRuleset(table.ruleset?.()) || record?.type !== "character" || !sheet.needsMove(record.data)) return record;
  return table.records.update(record.id, { data: sheet.migrate(record.data ?? {}) }, table.seat, { replace: true });
}

const hooks = {
  party: {
    check: (table, member, spec, from) =>
      rollWb(table, member, { field: spec.skill || spec.attribute, dc: spec.dc ?? spec.cl, label: spec.label }, from).catch((error) => {
        table.say(member.name + ": " + (error instanceof Error ? error.message : "no such field"), from);
        return { total: 0, success: null };
      }),
  },
  character: {
    build: buildWb,
    details: ({ record }) => ({ concept: record.data.concept, fields: record.data.fields, resources: record.data.resources, items: Object.values(record.data.inventorylist ?? {}).map((item) => item.name) }),
    blank: () => sheet.blank(),
  },
  isRecord: isWb,
  isCampaign: isWbRuleset,
};

module.exports = { hooks, EDIT_PATHS, isWb, isWbRuleset, editWb, rollWb, dropWb, buildWb, migrateCampaign, adoptImported, blank: sheet.blank };
