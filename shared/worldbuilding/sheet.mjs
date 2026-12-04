// @ts-check
// Worldbuilding's character: a sheet with no game rules (docs/core-ui-design.md, decision 7). Who they are (the
// name, the portrait, a concept line), fields the table makes up (a label and a value, text or a number; a number
// rolls as a check, d20 + the value unless its own formula says otherwise: "2d6+{value}"), resources (a label, a
// value and its most: HP, Mana, Fuel), the inventory, coins, abilities and notes. Read by the host
// (electron/worldbuilding.cjs), the sheet (src/rulesets/worldbuilding.tsx) and scripts/check-worldbuilding.mjs.

/** @typedef {{ label?: string; kind?: string; value?: unknown; formula?: string }} WbField */
/** @typedef {{ label?: string; value?: unknown; max?: unknown }} WbResource */
/** @typedef {Record<string, any>} Data */

export const RULESET = "worldbuilding";
export const DEFAULT_FORMULA = "1d20+{value}";
const C_AND_C = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];

const n = (/** @type {unknown} */ value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
/** The rows of a keyed list ("id-00001": {...}), in key order. @param {unknown} node @returns {[string, any][]} */
export const rowsOf = (node) => (node && typeof node === "object" ? Object.entries(node).filter(([, row]) => row && typeof row === "object").sort(([a], [b]) => a.localeCompare(b)) : []);
/** The next free row key of a list. @param {unknown} list */
export const nextKey = (list) => `id-${String(rowsOf(list).reduce((most, [key]) => Math.max(most, Number(key.replace(/\D/g, "")) || 0), 0) + 1).padStart(5, "0")}`;

/** A blank Worldbuilding character's data. */
export const blank = () => ({ ruleset: RULESET, concept: "", fields: {}, resources: {}, inventorylist: {}, coins: { "id-00001": { name: "GP", amount: 0 } }, exp: 0, abilities: "", notes: "" });

// A roll formula as typed: dice, numbers, + and -, keep/drop (kh1, dl1) and the value's place, 40 letters at most.
/** @param {unknown} formula */
export const validFormula = (formula) => {
  const text = String(formula ?? "").trim();
  if (!text || text.length > 40) return false;
  const plain = text.replace(/\{value\}/g, "0");
  return /^[0-9d%+\- khl]+$/i.test(plain) && /\d*d(\d+|%)/i.test(plain);
};
/** The dice a number field rolls: its formula (or d20 + value) with the value put in; "+-2" is "-2". @param {WbField} field */
export const formulaOf = (field) => {
  const template = validFormula(field.formula) ? String(field.formula).trim() : DEFAULT_FORMULA;
  const value = Math.round(n(field.value));
  const filled = template.replace(/\{value\}/g, String(value)).replace(/\s+/g, "");
  return filled.replace(/\+-/g, "-").replace(/-\+/g, "-").replace(/--/g, "+").replace(/\+\+/g, "+").replace(/[+-]$/, "");
};

/** The resource that is the character's hit points (labelled HP or Hit Points), if any. @param {Data} data */
export const hpKey = (data) => rowsOf(data.resources).find(([, row]) => /^\s*(hp|hit points|health)\s*$/i.test(String(row.label ?? "")))?.[0] ?? "";
/** A resource's value now: the HP resource reads the tracker's wounds (data.hp). @param {Data} data @param {string} key */
export const resourceValue = (data, key) => {
  const row = data.resources?.[key] ?? {};
  if (key && key === hpKey(data) && data.hp && typeof data.hp === "object") return n(data.hp.total) - n(data.hp.wounds);
  return n(row.value);
};
// The HP resource kept as data.hp (what the combat tracker reads and wounds): before an edit its value is read from
// data.hp (damage the tracker did), after it data.hp is written from it. Without one, data.hp is left as it is.
/** @param {Data} data */
export const pullHp = (data) => {
  const key = hpKey(data);
  if (key && data.hp && typeof data.hp === "object") data.resources[key].value = n(data.hp.total) - n(data.hp.wounds);
  return data;
};
/** @param {Data} data */
export const pushHp = (data) => {
  const key = hpKey(data);
  if (!key) return data;
  const row = data.resources[key];
  const max = Math.max(0, Math.round(n(row.max)));
  const value = Math.min(max, Math.round(n(row.value)));
  row.max = max;
  row.value = value;
  data.hp = { ...(data.hp && typeof data.hp === "object" ? data.hp : {}), total: max, wounds: Math.max(0, max - value) };
  return data;
};

// Is this a C&C-shaped record (made in a Worldbuilding campaign before it had its own sheet)?
/** @param {Data | null | undefined} data */
export const needsMove = (data) => !data?.ruleset;
// A C&C-shaped character moved onto the Worldbuilding sheet. Nothing is lost: the old data is kept whole under
// legacyCnc; the name, portrait, token, notes, inventory, coins and experience carry over; its attributes become
// number fields (Strength 14 ...), its level, Armor Class and hit points a field each and the HP resource.
/** @param {Data} old */
export const migrate = (old) => {
  const data = /** @type {Data} */ ({ ...blank(), legacyCnc: structuredClone(old) });
  for (const key of ["portrait", "token", "dice", "name", "inventorylist", "coins", "exp", "notes", "appearance", "picture"]) if (old[key] !== undefined) data[key] = structuredClone(old[key]);
  /** @type {Record<string, WbField>} */
  const fields = {};
  const add = (/** @type {WbField} */ field) => (fields[nextKey(fields)] = field);
  for (const stat of C_AND_C) {
    const score = old.attributes?.[stat]?.score;
    if (score !== undefined && score !== null && score !== "") add({ label: stat[0].toUpperCase() + stat.slice(1), kind: "number", value: n(score) });
  }
  if (old.level !== undefined && n(old.level)) add({ label: "Level", kind: "number", value: n(old.level) });
  if (old.ac?.total !== undefined && n(old.ac.total) !== 10) add({ label: "AC", kind: "number", value: n(old.ac.total) });
  const words = [old.race ?? old.species, ...rowsOf(old.packages).filter(([, pkg]) => String(pkg.packagetype ?? "").toLowerCase() === "class").map(([, pkg]) => `${pkg.name ?? ""}${pkg.level ? ` ${pkg.level}` : ""}`)].map((word) => String(word ?? "").trim()).filter(Boolean);
  data.concept = words.join(" ");
  for (const key of ["playername", "alignment", "deity", "gender", "age", "height", "weight", "personality", "ideals", "bonds", "flaws"]) if (String(old[key] ?? "").trim()) add({ label: key === "playername" ? "Player" : key[0].toUpperCase() + key.slice(1), kind: "text", value: String(old[key]).slice(0, 200) });
  const languages = rowsOf(old.languagelist).map(([, row]) => String(row.name ?? "").trim()).filter(Boolean);
  if (languages.length) add({ label: "Languages", kind: "text", value: languages.join(", ").slice(0, 200) });
  if (String(old.backstory ?? "").trim()) data.notes = [String(data.notes ?? "").trim(), String(old.backstory).trim()].filter(Boolean).join("\n\n").slice(0, 8000);
  data.fields = fields;
  if (old.hp && n(old.hp.total) > 0) {
    data.resources = { "id-00001": { label: "HP", value: n(old.hp.total) - n(old.hp.wounds), max: n(old.hp.total) } };
    data.hp = { total: n(old.hp.total), wounds: n(old.hp.wounds), ...(old.hp.temp ? { temp: n(old.hp.temp) } : {}) };
  }
  return pushHp(data);
};

/** @param {string} text @param {number} most */
const cut = (text, most) => String(text ?? "").slice(0, most);
/** @param {Data} data @param {string} path @param {unknown} value */
function setAt(data, path, value) {
  const keys = path.split(".");
  let node = data;
  for (const key of keys.slice(0, -1)) node = node[key] = node[key] && typeof node[key] === "object" ? node[key] : {};
  node[/** @type {string} */ (keys.at(-1))] = value;
}
/** @param {string} key @param {unknown} value */
const number = (key, value) => {
  const out = Number(value);
  if (!Number.isFinite(out) || Math.abs(out) > 1e7) throw new Error(`${key} needs a number.`);
  return Math.round(out);
};
/** A new field or resource: { label, ... } or just its label. @param {unknown} value */
const given = (value) => /** @type {Record<string, unknown>} */ (value && typeof value === "object" ? value : { label: value });

// What the sheet (and kraken_character_edit) may change, and how. The manifest's edit globs say the same for
// check-manifests; this does the work. Returns the new name and data; throws on a path it does not take.
/** @param {Data} before @param {string} name @param {{ path?: unknown; value?: unknown }[]} changes */
export function applyChanges(before, name, changes) {
  if (!Array.isArray(changes) || changes.length === 0) throw new Error("What changes?");
  const data = pullHp(structuredClone(before));
  data.fields = data.fields && typeof data.fields === "object" ? data.fields : {};
  data.resources = data.resources && typeof data.resources === "object" ? data.resources : {};
  let named = name;
  for (const change of changes.slice(0, 50)) {
    const path = String(change?.path ?? "");
    const value = change?.value;
    const parts = path.split(".");
    const row = /^id-\d+$/.test(parts[1] ?? "") ? parts[1] : "";
    if (path === "name") named = cut(String(value ?? "").trim(), 120) || name;
    else if (["concept", "abilities", "notes", "appearance"].includes(path)) data[path] = cut(String(value ?? ""), path === "concept" ? 200 : 8000);
    else if (path === "exp") data.exp = number(path, value);
    else if (path === "fields.add") {
      const field = given(value);
      const label = cut(String(field.label ?? "").trim(), 60);
      if (!label) throw new Error("A field needs a label.");
      const kind = field.kind === "text" ? "text" : "number";
      data.fields[nextKey(data.fields)] = { label, kind, value: kind === "number" ? number("value", field.value ?? 0) : cut(String(field.value ?? ""), 200), ...(field.formula !== undefined && field.formula !== "" ? { formula: checkFormula(field.formula) } : {}) };
    } else if (path === "resources.add") {
      const resource = given(value);
      const label = cut(String(resource.label ?? "").trim(), 60);
      if (!label) throw new Error("A resource needs a label.");
      const max = number("max", resource.max ?? resource.value ?? 0);
      data.resources[nextKey(data.resources)] = { label, value: number("value", resource.value ?? max), max };
    } else if (parts[0] === "fields" && row && parts.length === 2 && value === null) delete data.fields[row];
    else if (parts[0] === "resources" && row && parts.length === 2 && value === null) delete data.resources[row];
    else if (parts[0] === "fields" && row && parts.length === 3 && data.fields[row]) {
      const field = data.fields[row];
      if (parts[2] === "label") field.label = cut(String(value ?? "").trim(), 60) || field.label;
      else if (parts[2] === "kind") {
        field.kind = value === "text" ? "text" : "number";
        field.value = field.kind === "number" ? (Number.isFinite(Number(field.value)) ? Math.round(Number(field.value)) : 0) : String(field.value ?? "");
      } else if (parts[2] === "value") field.value = field.kind === "text" ? cut(String(value ?? ""), 200) : number(path, value);
      else if (parts[2] === "formula") {
        if (value === null || String(value).trim() === "") delete field.formula;
        else field.formula = checkFormula(value);
      } else throw new Error(`The sheet cannot change ${path}.`);
    } else if (parts[0] === "resources" && row && parts.length === 3 && data.resources[row] && ["label", "value", "max"].includes(parts[2])) {
      const resource = data.resources[row];
      if (parts[2] === "label") resource.label = cut(String(value ?? "").trim(), 60) || resource.label;
      else resource[parts[2]] = number(path, value);
    } else if (path === "inventory.add") {
      const item = cut(String(value ?? "").trim(), 120);
      if (!item) throw new Error("Which item?");
      const list = (data.inventorylist = data.inventorylist && typeof data.inventorylist === "object" ? data.inventorylist : {});
      list[nextKey(list)] = { name: item, count: 1, carried: 1 };
    } else if (/^inventorylist\.id-\d+\.(count|carried)$/.test(path)) {
      if (!data.inventorylist?.[row]) throw new Error("That item is gone.");
      const amount = number(path, value);
      const box = data.inventorylist[row];
      const was = box.carried === undefined || box.carried === "" ? 1 : n(box.carried);
      setAt(data, path, parts[2] === "carried" ? ([0, 1, 2].includes(amount) ? amount : 1) : Math.max(0, amount));
      // A container dropped or picked up takes what is packed in it along.
      const bag = String(box.name ?? "").trim().toLowerCase();
      if (parts[2] === "carried" && bag && (box.carried === 0) !== (was === 0))
        for (const [key, item] of rowsOf(data.inventorylist)) if (key !== row && String(item.location ?? "").trim().toLowerCase() === bag) item.carried = box.carried === 0 ? 0 : n(item.carried) === 0 ? 1 : item.carried;
    } else if (/^inventorylist\.id-\d+\.location$/.test(path)) {
      if (!data.inventorylist?.[row]) throw new Error("That item is gone.");
      setAt(data, path, cut(String(value ?? ""), 80));
    } else if (/^inventorylist\.id-\d+$/.test(path) && value === null) delete data.inventorylist?.[row];
    else if (/^coins\.id-\d+\.(amount|custom)$/.test(path)) setAt(data, path, number(path, value));
    else if (/^coins\.id-\d+\.name$/.test(path)) setAt(data, path, cut(String(value ?? "").trim(), 30) || "Coin");
    else if (/^coins\.id-\d+$/.test(path) && value === null) delete data.coins?.[row];
    else throw new Error(`The sheet cannot change ${path}.`);
  }
  data.ruleset = RULESET;
  return { name: named, data: pushHp(data) };
}
/** @param {unknown} formula */
function checkFormula(formula) {
  if (!validFormula(formula)) throw new Error(`"${String(formula ?? "").slice(0, 40)}" is not a roll: dice and numbers, {value} for the field's value (2d6+{value}).`);
  return String(formula).trim();
}

// The field a roll names: its key, or its label (any case): "Strength" finds the migrated Strength.
/** @param {Data} data @param {unknown} which */
export const fieldNamed = (data, which) => {
  const wanted = String(which ?? "").trim();
  if (!wanted) return null;
  const found = rowsOf(data.fields).find(([key, field]) => key === wanted || String(field.label ?? "").toLowerCase() === wanted.toLowerCase());
  return found ? { key: found[0], field: /** @type {WbField} */ (found[1]) } : null;
};

// The edit globs (shared/rulesets/edit.mjs) the manifest gives check-manifests and the host's EDIT_PATHS.
export const EDIT = {
  text: ["concept", "abilities", "notes", "appearance"],
  number: ["exp", "fields.*.value", "resources.*.(value|max)", "inventorylist.*.(count|carried)", "coins.*.(amount|custom)"],
  string: ["fields.*.(label|kind|formula)", "resources.*.label", "inventorylist.*.location", "coins.*.name"],
  remove: ["inventorylist", "fields", "resources", "coins"],
};
