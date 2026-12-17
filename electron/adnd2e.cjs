const path = require("path");
const { pathToFileURL } = require("url");

// Host side of the AD&D 2E ruleset (shared/adnd2e/rules.mjs): characters
// built by the wizard (or taken from a book's pregens), checks, saves and
// thief skills rolled in front of the table, level ups, and the sheet's
// edits. A 2E character's record data has ruleset "adnd2e"; the SIEGE paths
// hand those here.

let loaded = null;
const rules2e = () => (loaded ??= import(pathToFileURL(path.join(__dirname, "..", "shared", "adnd2e", "rules.mjs")).href));
const RULESET_NAME = "AD&D 2E";
const is2eRuleset = (name) => String(name ?? "") === RULESET_NAME;
const is2e = (thing) => thing?.data?.ruleset === "adnd2e";

// The wizard's spec, or a pregen: spec.pregen is a book's 2E character
// sheet record (type pregencharsheet) in the campaign.
async function build2e(table, spec, owner, seat) {
  const rules = await rules2e();
  let built;
  if (spec?.pregen) {
    // Match by record id, fgPath, or case-insensitive name.
    const rawKey = String(spec.pregen);
    const wanted = rawKey.toLowerCase();
    const list = table.records.list({ type: "pregencharsheet" });
    const sheet =
      table.records.get(rawKey) ??
      list.find((item) => String(item.data?.fgPath ?? "").toLowerCase() === wanted) ??
      list.find((item) => String(item.name).toLowerCase() === wanted);
    if (!sheet || sheet.type !== "pregencharsheet") throw new Error("No such pregenerated character: make its book active (Modules).");
    const native = sheet.data?.ruleset === "adnd2e";
    const baseData = native ? rules.derive(structuredClone(sheet.data)) : rules.fromFG(sheet.data);
    // Preserve custom book/library portrait & token when the pregen carries them.
    if (typeof sheet.data?.portrait === "string" && sheet.data.portrait) {
      const p = sheet.data.portrait;
      baseData.portrait = !p.includes("@") && !p.startsWith("characters/") && sheet.source ? `${p}@${sheet.source}` : p;
    }
    if (typeof sheet.data?.token === "string" && sheet.data.token) {
      const t = sheet.data.token;
      baseData.token = !t.includes("@") && !t.startsWith("characters/") && sheet.source ? `${t}@${sheet.source}` : t;
    } else if (baseData.portrait && !baseData.token) {
      baseData.token = baseData.portrait;
    }
    const cleanName = String(spec.name ?? "").trim() || sheet.name.replace(/\s*\(Level\s+\d+\)\s*$/i, "");
    built = { name: cleanName, data: baseData, problems: [] };
  } else built = rules.buildFromSpec(spec ?? {}, { items: table.records.list({ type: "item" }) });
  const data = withFeatures(table, withProficiencies(rules, table, require("./characterArt.cjs").withArt(built.data, spec, table.art)));
  const released = Boolean(spec?.released) && !owner;
  const record = table.records.create({ type: "character", name: built.name, owner: owner ?? "", visibility: owner ? "owner" : released ? "all" : "gm", data }, seat ?? table.seat);
  return { record, problems: built.problems };
}

// A test: kind save (its name: paralyzation, rod, petrification, breath,
// spell), check (an ability: d20 at or under the score), skill (a thief
// skill: d100 at or under) or proficiency (a nonweapon proficiency, skill: its
// name or its place on the sheet's list: an ability check with the
// proficiency's modifier, both from its record in the active books). bonus: a
// modifier (a save's +2 from magic adds to the roll; a check's or skill's comes off it).
async function check2e(table, record, { kind = "check", attribute, skill, bonus = 0, label } = {}, from) {
  const rules = await rules2e();
  const data = rules.derive(record.data);
  let test = kind === "proficiency" ? proficiencyTest(rules, table, data, skill) : rules.testOf(data, kind, kind === "skill" || kind === "table" ? skill : kind === "save" ? attribute : String(attribute ?? "").toLowerCase());
  // SURPRISE effects on the character's tracker entry add to its surprise roll (FG 2E).
  if (kind === "surprise") {
    const entry = table.combat?.entries?.().find((item) => item.recordId === record.id);
    const extra = (entry?.effects ?? []).flatMap((effect) => String(effect.label ?? "").split(";")).map((part) => /^\s*SURPRISE\s*:\s*([+-]?\d+)\s*$/i.exec(part)).filter(Boolean).reduce((total, match) => total + Number(match[1]), 0);
    if (extra) test = { ...test, add: Number(test.add || 0) + extra, label: `${test.label} [EFFECTS ${extra > 0 ? "+" : ""}${extra}]` };
  }
  // A die the test adds to itself (surprise: the Dexterity reaction adjustment) goes with the sheet's modifier.
  const mod = Math.round(Number(bonus) || 0) + Math.round(Number(test.add) || 0);
  // A save adds its modifier; a roll-under check takes a bonus off the die.
  const formula = `${test.die}${mod ? `${test.high ? (mod > 0 ? "+" : "") + mod : (mod > 0 ? "-" : "+") + Math.abs(mod)}` : ""}`;
  // The modifier stack too: added to a save, taken off a roll-under die.
  // A sheet made before its proficiencies showed their targets: kept with them now.
  if (kind === "proficiency") {
    const filled = withProficiencies(rules, table, structuredClone(data));
    if (filled !== data && JSON.stringify(filled.profs) !== JSON.stringify(data.profs)) table.records.update(record.id, { data: filled }, table.seat, { replace: true });
  }
  const rolled = table.act(formula, kind === "save" ? "save" : "check", "", { under: !test.high });
  const success = test.high ? rolled.total >= test.target : rolled.total <= test.target;
  const [yes, no] = test.words ?? ["SUCCESS", "FAILURE"];
  const words = `${label ? `${label} ` : ""}${test.label} [${test.high ? "NEEDS" : "UNDER"} ${test.target}] [${success ? yes : no} ${rolled.total} ${test.high ? "vs" : "under"} ${test.target}]`;
  table.postRoll(rolled, words, from || record.name, false, { by: record.name, result: success ? yes : no, against: test.target });
  // Open Doors: a locked, barred or magically held door its own roll (the bracketed number).
  if (test.then) {
    const again = table.act(`${test.die}${mod ? `${mod > 0 ? "-" : "+"}${Math.abs(mod)}` : ""}`, "check", "", { under: true });
    const opened = again.total <= test.then.target;
    table.postRoll(again, `${test.then.label} [UNDER ${test.then.target}] [${opened ? "SUCCESS" : "FAILURE"} ${again.total} under ${test.then.target}]`, from || record.name, false, { by: record.name, result: opened ? "SUCCESS" : "FAILURE", against: test.then.target });
  }
  return { total: rolled.total, target: test.target, success };
}

// A nonweapon proficiency as the active books have it ("Blind-Fighting [2]" is
// Blind-fighting): { found, stat, mod } (stat "" when its book gives it no ability), or null.
function proficiencyOf(rules, table, name) {
  const plain = (text) => String(text ?? "").replace(/\[[^\]]*\]|\([^)]*\)/g, "").replace(/[^a-z]/gi, "").toLowerCase();
  const found = table.records.list({ type: "skill" }).find((item) => plain(item.name) === plain(name));
  if (!found) return null;
  const stat = String(found.data?.stat ?? "").toLowerCase();
  return { found, stat: rules.STATS.includes(stat) ? stat : "", mod: Math.round(Number(found.data?.adj_mod) || 0) };
}
// The sheet's proficiency rows with their ability and modifier from the books (the engine's, as FG's
// sheet shows each skill's target), worked out again: a character's data, ready to keep.
function withProficiencies(rules, table, data) {
  let changed = false;
  for (const row of Object.values(data.profs?.checks ?? {})) {
    if (!row || row.stat) continue;
    const known = proficiencyOf(rules, table, row.name);
    if (!known?.stat) continue;
    row.stat = known.stat;
    row.mod = known.mod;
    changed = true;
  }
  return changed ? rules.derive(data) : data;
}
// The character's features, as its books list them (FG 2E's Abilities tab): its race's traits and its
// classes' features up to their levels, each with where it is from and its words (plain, shortened).
function withFeatures(table, data) {
  const plain = (text) => String(text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1200);
  const same = (a, b) => String(a ?? "").replace(/\(.*?\)/g, "").trim().toLowerCase() === String(b ?? "").replace(/\(.*?\)/g, "").trim().toLowerCase();
  const values = (object) => Object.values(object && typeof object === "object" ? object : {});
  const out = [];
  const race = table.records.list({ type: "race" }).find((item) => same(item.name, data.race));
  for (const trait of values(race?.data?.traits)) if (trait?.name) out.push({ name: String(trait.name), from: race.name, text: plain(trait.text) });
  for (const cls of data.classes ?? []) {
    const record = table.records.list({ type: "class" }).find((item) => same(item.name, cls.name));
    for (const feature of values(record?.data?.features)) if (feature?.name && Number(feature.level ?? 1) <= Number(cls.level ?? 1)) out.push({ name: String(feature.name), from: `${record.name} ${Number(feature.level ?? 1)}`, text: plain(feature.text) });
  }
  const features = Object.fromEntries(out.slice(0, 80).map((item, index) => [String(index), item]));
  return JSON.stringify(features) === JSON.stringify(data.features ?? {}) ? data : { ...data, features };
}
// A nonweapon proficiency's check: its ability (d20 at or under the score) and modifier.
function proficiencyTest(rules, table, data, skill) {
  const list = data.profs?.nonweapon ?? [];
  const name = /^\d+$/.test(String(skill ?? "")) ? list[Number(skill)] : String(skill ?? "").trim();
  if (!name) throw new Error("No such proficiency on the sheet.");
  // The sheet's row (its ability and modifiers, the player's choice kept), else the book's record.
  const row = Object.values(data.profs?.checks ?? {}).find((item) => item?.name === name);
  if (row?.stat) {
    const test = rules.testOf(data, "check", row.stat);
    const adjust = Math.round(Number(row.mod) || 0) + Math.round(Number(row.misc) || 0);
    return { ...test, target: test.target + adjust, label: `[PROFICIENCY] ${name} (${rules.titled(row.stat)}${adjust ? ` ${rules.signed(adjust)}` : ""})` };
  }
  const known = proficiencyOf(rules, table, name);
  if (!known) throw new Error(`No ${name} in the active books: make the book that has it active (Modules), or pick its ability on the sheet.`);
  if (!known.stat) throw new Error(`${known.found.name} has no check (its book gives it no ability): pick one on the sheet.`);
  const test = rules.testOf(data, "check", known.stat);
  return { ...test, target: test.target + known.mod, label: `[PROFICIENCY] ${known.found.name} (${rules.titled(known.stat)}${known.mod ? ` ${rules.signed(known.mod)}` : ""})` };
}

async function levelUp2e(table, record, from, className) {
  const rules = await rules2e();
  const data = rules.derive(record.data);
  // A dual-class character levels its new class; the old one's level is the one to pass before hit points come.
  const cls = data.classes.find((item) => item.name.toLowerCase() === String(className ?? "").toLowerCase()) ?? data.classes.find((item) => item.active !== false);
  if (!cls) throw new Error("This character has no class.");
  if (cls.active === false) throw new Error(`${cls.name} is the class left behind (dual-class): it gains no more levels.`);
  const die = rules.GROUPS[cls.group].die;
  const behind = Math.max(0, ...data.classes.filter((item) => item.active === false).map((item) => item.level));
  const past = cls.level + 1 > rules.GROUPS[cls.group].top || (cls.active !== false && cls.level + 1 <= behind);
  const roll = past ? null : table.roll(`1d${die}`, `${record.name}: ${cls.name} ${cls.level + 1} hit points`, from || record.name);
  const { data: levelled, gain } = rules.levelUp(data, roll?.total, cls.name);
  // A new level's features join the list.
  const next = withFeatures(table, levelled);
  const updated = table.records.update(record.id, { data: next }, table.seat, { replace: true });
  const now = next.classes.find((item) => item.name === cls.name);
  table.say(`[LEVEL UP] ${record.name} is now a level ${now.level} ${cls.name}: +${gain} hit points (${next.hp.total}), THAC0 ${next.thaco}.${next.thiefskills ? " Spend the new thief skill points on the sheet." : ""}`, from || record.name);
  return { record: updated, gain, level: now.level };
}

// What the 2E sheet may change (the manifest's edit globs: shared/rulesets/edit.mjs),
// then every number worked out again.
const { default: MANIFEST } = require("../shared/adnd2e/manifest.mjs");
const { editPaths } = require("../shared/rulesets/edit.mjs");
const EDIT_PATHS = editPaths(MANIFEST.edit);
const TEXT = EDIT_PATHS.text;
const NUMBERS = EDIT_PATHS.number;
const LISTS = EDIT_PATHS.list;
const { setPath } = require("./sheetEdit.cjs");
const listOf = (value) => (Array.isArray(value) ? value : String(value ?? "").split(/\n|,(?![^(]*\))/)).map((item) => String(item).trim()).filter(Boolean).slice(0, 200);
async function edit2e(table, record, changes, seat) {
  if (seat.role !== "dm" && record.owner !== seat.name) throw new Error("You can only change your own character.");
  if (!Array.isArray(changes) || changes.length === 0) throw new Error("What changes?");
  const rules = await rules2e();
  const data = structuredClone(record.data);
  let name = record.name;
  for (const change of changes.slice(0, 50)) {
    const key = String(change?.path ?? "");
    const value = change?.value;
    if (key === "name") name = String(value ?? "").trim().slice(0, 120) || record.name;
    else if (TEXT.some((pattern) => pattern.test(key))) data[key] = String(value ?? "").slice(0, 8000);
    // A row's words (an item's location: the container it is in), from the manifest's string list.
    else if (EDIT_PATHS.string.some((pattern) => pattern.test(key))) setPath(data, key, String(value ?? "").slice(0, 120));
    else if (LISTS.some((pattern) => pattern.test(key))) setPath(data, key, listOf(value));
    else if (NUMBERS.some((pattern) => pattern.test(key))) {
      const n = Number(value);
      if (!Number.isFinite(n) || Math.abs(n) > 1e7) throw new Error(`${key} needs a number.`);
      setPath(data, key, /(^spellcasting|\.points$|^hp\.(wounds|temp))/.test(key) ? Math.max(0, Math.round(n)) : Math.round(n));
      // A score typed as such (the agent, an older sheet) is the score as rolled.
      if (/^abilities\.[a-z]+\.score$/.test(key)) setPath(data, key.replace(/score$/, "base"), Math.round(n));
    } else if (EDIT_PATHS.remove.some((pattern) => pattern.test(key)) && value === null) delete data[key.split(".")[0]]?.[key.split(".")[1]];
    else throw new Error(`The sheet cannot change ${key}.`);
  }
  return table.records.update(record.id, { name, data: withFeatures(table, withProficiencies(rules, table, rules.derive(data))) }, table.seat, { replace: true });
}

// The game's hooks (electron/rulesetHooks.cjs, docs/core-ui-design.md 4.7).
const hooks = {
  party: {
    inventory: async () => (await rules2e()).derive,
  },
  character: {
    build: build2e,
    announce: ({ record }) => `Created ${record.name}: ${record.data.race ?? ""} ${(record.data.classes ?? []).map((cls) => cls.name).join("/")} ${record.data.level}.`,
    details: ({ record }) => ({ hp: record.data.hp.total, ac: record.data.ac.total, thaco: record.data.thaco, saves: Object.fromEntries(Object.entries(record.data.saves).map(([key, save]) => [key, save.total])) }),
    derive: async (data) => (await rules2e()).derive(data),
    levelDetails: (data) => ({ thaco: data.thaco }),
    refreshed: (data) => ({ level: data.level, thaco: data.thaco, hp: data.hp.total, ac: data.ac.total, expnext: data.expnext }),
  },
  isRecord: is2e,
  isCampaign: is2eRuleset,
  combat: {
    readsSpellText: (actions) => actions?.spells === "fg2e",
    create: (services) => require("./combat/adnd2e.cjs").create(services),
    // A creature dies at 0; a character at 0 to -9 is dying, dead at -10.
    thresholds: (linked) => (linked?.type === "character" ? { dead: -10, dying: 0 } : { dead: 0, dying: 0 }),
    status: (status, entry) => (status.status === "Dying" && entry.stabilized ? { ...status, status: "Unconscious", color: "#6C2DC7" } : status),
  },
  // A save (d20 at or above its number), an ability check (d20 at or under the score) or a thief skill (d100).
  check: (table, record, ask, from) => check2e(table, record, { kind: ask.kind, attribute: ask.attribute, skill: ask.skill, bonus: ask.bonus, label: ask.label }, from),
  levelUp: (table, record, { from, packageKey }) => levelUp2e(table, record, from, packageKey),
  edit: edit2e,
  async drop(table, record, source, from, { siege }) {
    const who = from || record.name;
    // A 2E sheet takes items (into the gear: a weapon, armor or shield worn) and spells (by name).
    const data = structuredClone(record.data);
    const rules = await rules2e();
    let added;
    if (source.type === "item") {
      const list = (data.inventorylist = data.inventorylist ?? {});
      const { engine } = await siege();
      const { fgPath: _path, ...copy } = structuredClone(source.data ?? {});
      list[engine.nextId(list)] = { ...copy, name: source.name, count: 1, carried: rules.isWeapon(copy) || rules.isArmor(copy) || rules.isShield(copy) ? 2 : 1 };
      added = "item";
    } else if (source.type === "spell") {
      data.spells = [...new Set([...(Array.isArray(data.spells) ? data.spells : []), source.name])];
      added = "spell";
    } else throw new Error("A 2E sheet takes items and spells; race and class come with the Character Wizard and level up.");
    const updated = table.records.update(record.id, { data: rules.derive(data) }, table.seat, { replace: true });
    table.say(`${record.name} gets ${source.name}.`, who, record.visibility === "gm");
    return { record: updated, added };
  },
  async importCharacter(table, body, { owner, seat, convertXml, source = "auto" }) {
    const trimmed = String(body ?? "").replace(/^\uFEFF/, "").trim();
    const mod = await import(pathToFileURL(path.join(__dirname, "..", "shared", "adnd2e", "fgcharacter.mjs")).href);
    const rules = await rules2e();
    if ((source === "auto" || source === "fg") && /<character[\s>]/.test(trimmed)) {
      const read = convertXml(trimmed);
      const character = read?.character ?? read?.root?.character;
      if (!mod.isFg2eCharacter(character)) return null;
      const derived = mod.fromFg2eCharacter(character);
      const arted = require("./characterArt.cjs").withArt(derived, { race: derived.race, class: derived.classes?.[0]?.name ?? "" }, table.art);
      const data = withFeatures(table, withProficiencies(rules, table, arted));
      const record = table.records.create({ type: "character", name: data.name, owner, visibility: owner ? "owner" : "gm", data }, seat ?? table.seat);
      return { record, format: "fg", report: `Imported "${data.name}" from Fantasy Grounds (AD&D 2E).` };
    }
    if ((source === "auto" || source === "foundry") && trimmed.startsWith("{")) {
      let json;
      try {
        json = JSON.parse(trimmed);
      } catch {
        return null;
      }
      if (json?.format === "kraken-character" || Array.isArray(json?.attribs)) return null;
      if (!mod.isFoundry2eCharacter(json)) return null;
      const derived = mod.fromFoundry2eCharacter(json);
      const arted = require("./characterArt.cjs").withArt(derived, { race: derived.race, class: derived.classes?.[0]?.name ?? "" }, table.art);
      const data = withFeatures(table, withProficiencies(rules, table, arted));
      const record = table.records.create({ type: "character", name: data.name, owner, visibility: owner ? "owner" : "gm", data }, seat ?? table.seat);
      return { record, format: "foundry", report: `Imported "${data.name}" from Foundry VTT (AD&D 2E).` };
    }
    return null;
  },
};

module.exports = { rules2e, build2e, check2e, levelUp2e, edit2e, is2e, is2eRuleset, RULESET_NAME, EDIT_PATHS, hooks };
