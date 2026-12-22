// @ts-check
// Universal declarative ruleset-pack engine for Maelstrom VTT.
// Any ruleset pack carrying `"profile": "custom"` (or `"version": 2`) defines its own
// sheet, derived formulas, rolls, combat mechanics, wizard, drag-and-drop rules, and
// advancement purely in JSON — zero Maelstrom engine code changes required.

import { deletePath, evalExpr, getPath, interpolate, parseExpr, setPath, toBool, toNum } from "./expr.mjs";
import { computePfrpgBuild, parseCostGp, PF1_SKILLS, pf1AdjustAttacks } from "../pfrpg/rules.mjs";

const slug = (/** @type {unknown} */ v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const text = (/** @type {unknown} */ v) => (typeof v === "string" ? v.trim() : "");
const list = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : []);
const obj = (/** @type {unknown} */ v) => (v && typeof v === "object" && !Array.isArray(v) ? /** @type {Record<string, any>} */ (v) : {});

/** @param {unknown} v */
export const isCustomRaw = (v) => {
  if (!v || typeof v !== "object") return false;
  const raw = /** @type {any} */ (v);
  if (raw.profile === "custom") return true;
  if (Number(raw.version) >= 2 && raw.profile !== "old-school" && raw.profile !== "investigator") return true;
  if (!raw.profile && (raw.sheet || raw.rolls || raw.derive)) return true;
  return false;
};

/** Deep-merge defaults into target without overwriting defined user values. */
/** @param {any} target @param {any} defaults */
function applyDefaults(target, defaults) {
  if (!defaults || typeof defaults !== "object") return target;
  if (Array.isArray(defaults)) return Array.isArray(target) ? target : structuredClone(defaults);
  const out = target && typeof target === "object" && !Array.isArray(target) ? target : {};
  for (const [k, v] of Object.entries(defaults)) {
    if (out[k] === undefined) out[k] = structuredClone(v);
    else if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) {
      out[k] = applyDefaults(out[k], v);
    }
  }
  return out;
}

// Validate every expression string in a custom definition up front so kpack:check catches typos early.
/** @param {any} raw */
function validateExpressions(raw) {
  const check = (/** @type {unknown} */ expr, /** @type {string} */ where) => {
    if (typeof expr !== "string" || !expr.trim()) return;
    try {
      parseExpr(expr);
    } catch (err) {
      throw new Error(`${where}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  for (const [idx, step] of list(raw.derive).entries()) {
    if (!step || typeof step !== "object") continue;
    check(step.when, `derive[${idx}].when`);
    check(step.expr, `derive[${idx}].expr`);
    check(step.where, `derive[${idx}].where`);
    if (step.set && typeof step.set === "object") {
      for (const [k, v] of Object.entries(step.set)) check(v, `derive[${idx}].set.${k}`);
    }
    if (step.map && typeof step.map === "object") {
      for (const [k, v] of Object.entries(step.map)) check(v, `derive[${idx}].map.${k}`);
    }
  }
  for (const [kind, roll] of Object.entries(obj(raw.rolls))) {
    if (!roll || typeof roll !== "object") continue;
    check(roll.modifier, `rolls.${kind}.modifier`);
    check(roll.target, `rolls.${kind}.target`);
    for (const [idx, out] of list(roll.outcomes).entries()) {
      check(out?.when, `rolls.${kind}.outcomes[${idx}].when`);
    }
  }
  const combat = obj(raw.combat);
  if (combat.initiative) {
    check(combat.initiative.bonus, "combat.initiative.bonus");
    check(combat.initiative.fixed, "combat.initiative.fixed");
  }
  if (combat.health) {
    check(combat.health.max, "combat.health.max");
    check(combat.health.current, "combat.health.current");
    check(combat.health.armor, "combat.health.armor");
    for (const [idx, st] of list(combat.health.statuses).entries()) {
      check(st?.when, `combat.health.statuses[${idx}].when`);
    }
  }
  if (combat.attack) {
    check(combat.attack.modifier, "combat.attack.modifier");
    check(combat.attack.target, "combat.attack.target");
    for (const [idx, out] of list(combat.attack.outcomes).entries()) check(out?.when, `combat.attack.outcomes[${idx}].when`);
  }
  if (combat.damage) {
    check(combat.damage.bonus, "combat.damage.bonus");
    for (const key of ["targetScale", "resolve"]) {
      const expr = combat.damage[key];
      if (expr === undefined) continue;
      if (typeof expr !== "string" || !expr.trim()) throw new Error(`combat.damage.${key} needs a formula.`);
      check(expr, "combat.damage." + key);
    }
    if (combat.damage.targetScale && !combat.damage.resolve) throw new Error("combat.damage.targetScale requires combat.damage.resolve.");
  }
  if (combat.npc) {
    for (const k of ["hp", "ac", "armor", "init", "morale", "xp"]) check(combat.npc[k], `combat.npc.${k}`);
  }
  for (const [idx, rule] of list(raw.drop).entries()) {
    check(rule?.readyIf, `drop[${idx}].readyIf`);
    if (rule?.fields && typeof rule.fields === "object") {
      for (const [k, v] of Object.entries(rule.fields)) check(v, `drop[${idx}].fields.${k}`);
    }
  }
  const checkTemplate = (/** @type {unknown} */ tpl, /** @type {string} */ where) => {
    if (typeof tpl !== "string" || !tpl.trim()) return;
    for (const match of tpl.matchAll(/\{([^{}]+)\}/g)) {
      const m = /^(.*)(?<!\|)\|(?!\|)([^|]*)$/.exec(match[1]);
      const exprPart = m ? m[1] : match[1];
      check(exprPart, where);
    }
  };
  const adv = obj(raw.advancement);
  check(adv.nextXp, "advancement.nextXp");
  checkTemplate(adv.hpDie, "advancement.hpDie");
  for (const [idx, step] of list(adv.onLevelUp).entries()) {
    check(step?.when, `advancement.onLevelUp[${idx}].when`);
    check(step?.expr, `advancement.onLevelUp[${idx}].expr`);
  }
  for (const [idx, col] of list(raw.tracker?.columns).entries()) {
    check(col?.expr, `tracker.columns[${idx}].expr`);
  }
  for (const [idx, col] of list(raw.party?.columns).entries()) {
    check(col?.expr, `party.columns[${idx}].expr`);
  }
  for (const [idx, act] of list(raw.actions?.sheetActions).entries()) {
    check(act?.when, `actions.sheetActions[${idx}].when`);
    for (const [j, s] of list(act?.set).entries()) check(s?.expr, `actions.sheetActions[${idx}].set[${j}].expr`);
  }
  for (const [idx, rest] of list(raw.bookkeeping?.rests).entries()) {
    check(rest?.healExpr, `bookkeeping.rests[${idx}].healExpr`);
    for (const [j, s] of list(rest?.set).entries()) check(s?.expr, `bookkeeping.rests[${idx}].set[${j}].expr`);
  }
}

/**
 * Parse and validate a universal custom ruleset definition from game.json.
 * @param {any} raw
 */
export function readCustomGame(raw) {
  const name = text(raw.name);
  if (!name) throw new Error("game.json has no name.");
  validateExpressions(raw);
  const own = slug(raw.id || name);
  const id = (own.startsWith("pack") ? own : `pack${own}`).slice(0, 40);
  const abilities = list(raw.abilities)
    .map((/** @type {any} */ row) => ({
      key: slug(row.key ?? row.name),
      label: text(row.label ?? row.name) || String(row.key ?? ""),
      short: text(row.short) || String(row.key ?? "").slice(0, 3).toUpperCase(),
    }))
    .filter((row) => row.key);
  const coins = list(raw.coins)
    .map((/** @type {any} */ row) =>
      typeof row === "string"
        ? { key: row.trim().toUpperCase(), name: row.trim(), value: 1 }
        : { key: text(row.key ?? row.name).toUpperCase(), name: text(row.name ?? row.key), value: Math.max(1, toNum(row.value, 1)) },
    )
    .filter((row) => row.key);
  const acceptFrom = [...new Set(list(raw.acceptFrom).map((v) => text(v)).filter(Boolean))];
  const lookupTables = { ...obj(raw.lookupTables), ...(raw.tables && typeof raw.tables === "object" && !Array.isArray(raw.tables) ? raw.tables : {}) };
  const combatRaw = obj(raw.combat);
  const initRaw = obj(combatRaw.initiative ?? raw.initiative);
  const healthRaw = obj(combatRaw.health);
  const attackRaw = obj(combatRaw.attack);
  const damageRaw = obj(combatRaw.damage);
  const npcRaw = obj(combatRaw.npc);
  const rolls = obj(raw.rolls);

  // Build default sheet if author omitted sheet (useful for minimal rulesets).
  const sheet = raw.sheet && typeof raw.sheet === "object" ? structuredClone(raw.sheet) : defaultSheetFor(name, abilities, coins);
  if (!sheet.level) sheet.level = "arrange";
  if (!sheet.header) sheet.header = { identity: [] };
  if (!Array.isArray(sheet.tabs) || !sheet.tabs.length) throw new Error("game.json custom sheet needs at least one tab.");

  const partyRaw = obj(raw.party);
  const currency = Array.isArray(partyRaw.currency) ? partyRaw.currency.map(String) : coins.map((c) => c.key);

  return {
    format: "maelstrom-game",
    version: Math.max(2, toNum(raw.version, 2)),
    profile: /** @type {"custom"} */ ("custom"),
    id,
    name,
    blurb: text(raw.blurb) || `${name}, a custom Maelstrom VTT ruleset.`,
    gm: text(raw.gm) || "GM",
    acceptFrom,
    abilities,
    coins,
    calendar: text(raw.calendar) || "gregorian",
    combatLabel: text(raw.combatLabel) || "",
    theme: raw.theme && typeof raw.theme === "object" ? structuredClone(raw.theme) : text(raw.theme) || "",
    blank: raw.blank !== false,
    classType: text(raw.classType) || "class",
    classes: raw.classes ?? undefined,
    spells: raw.spells ?? undefined,
    encounter: raw.encounter ?? undefined,
    labels: obj(raw.labels),
    records: obj(raw.records),
    windows: list(raw.windows),
    features: list(raw.features).map(String),
    settings: list(raw.settings),
    dice: raw.dice && typeof raw.dice === "object" ? structuredClone(raw.dice) : raw.diceTray ? { tray: list(raw.diceTray) } : undefined,
    diceTray: list(raw.diceTray ?? raw.dice?.tray).length ? list(raw.diceTray ?? raw.dice?.tray) : null,
    manualDie: text(raw.manualDie) || undefined,
    manualKinds: list(raw.manualKinds).length ? list(raw.manualKinds).map(String) : undefined,
    naturalTests: Array.isArray(raw.naturalTests) ? raw.naturalTests.map((/** @type {any} */ t) => String(t).trim().toUpperCase()).filter(Boolean) : undefined,
    defaults: obj(raw.defaults),
    lookupTables,
    derive: list(raw.derive),
    rolls,
    rollKinds: [...new Set([...list(raw.rollKinds).map(String), ...Object.keys(rolls)])].filter((k) => !["check", "save", "skill", "morale"].includes(k)),
    sheet,
    wizard: typeof raw.wizard === "string" && raw.wizard.trim() ? raw.wizard.trim() : raw.wizard && typeof raw.wizard === "object" ? structuredClone(raw.wizard) : undefined,
    build: obj(raw.build),
    drop: list(raw.drop),
    advancement: obj(raw.advancement),
    edit: raw.edit && typeof raw.edit === "object" ? structuredClone(raw.edit) : undefined,
    tracker: raw.tracker && typeof raw.tracker === "object" ? structuredClone(raw.tracker) : undefined,
    party: {
      currency,
      xp: ["xp", "growth", "milestone", "none"].includes(partyRaw.xp) ? partyRaw.xp : raw.advancement?.mode === "none" ? "none" : "xp",
      groupCheck: partyRaw.groupCheck !== undefined ? partyRaw.groupCheck : false,
      ...(partyRaw.attack !== undefined ? { attack: Boolean(partyRaw.attack) } : {}),
      ...(Array.isArray(partyRaw.columns) ? { columns: structuredClone(partyRaw.columns) } : {}),
      ...(text(partyRaw.xpLabel) ? { xpLabel: text(partyRaw.xpLabel) } : {}),
      ...(text(partyRaw.xpHelp) ? { xpHelp: text(partyRaw.xpHelp) } : {}),
      ...(Array.isArray(partyRaw.tabs) ? { tabs: structuredClone(partyRaw.tabs) } : {}),
    },
    combat: {
      initiative: {
        mode: ["cards", "fixed", "popcorn", "none", "standard"].includes(initRaw.mode) ? initRaw.mode : initRaw.fixed ? "fixed" : "standard",
        die: text(initRaw.die) || "1d20",
        bonus: initRaw.bonus ?? "initiative.total",
        fixed: initRaw.fixed ?? "",
        order: initRaw.order === "low" ? "low" : "high",
        bySide: initRaw.by === "side" || Boolean(initRaw.bySide),
        eachRound: initRaw.eachRound !== undefined ? Boolean(initRaw.eachRound) : initRaw.mode === "cards",
        reshuffleOnJoker: initRaw.reshuffleOnJoker !== false,
        noneMessage: text(initRaw.noneMessage) || "",
      },
      health: {
        max: healthRaw.max ?? "hp.total",
        current: healthRaw.current ?? "",
        woundsPath: text(healthRaw.woundsPath) || "hp.wounds",
        armor: healthRaw.armor ?? "ac.total",
        deadAt: toNum(healthRaw.deadAt, 0),
        dyingAt: healthRaw.dyingAt !== undefined ? toNum(healthRaw.dyingAt, 0) : toNum(healthRaw.deadAt, 0),
        damageMode: healthRaw.damageMode === "pool-cascade" ? "pool-cascade" : "wounds",
        cascadePaths: list(healthRaw.cascadePaths).map(String),
        maxPaths: list(healthRaw.maxPaths).map(String),
        statuses: list(healthRaw.statuses).map((/** @type {any} */ s) => ({
          when: text(s?.when),
          label: text(s?.label) || "Status",
          color: text(s?.color) || "",
          ...(s?.percent !== undefined ? { percent: toNum(s.percent, 0) } : {}),
          ...(s?.skips !== undefined ? { skips: Boolean(s.skips) } : {}),
        })).filter((s) => s.when),
      },
      attack: {
        die: text(attackRaw.die) || text(rolls.attack?.die) || "1d20",
        advantageDie: text(attackRaw.advantageDie || rolls.attack?.advantageDie) || "",
        disadvantageDie: text(attackRaw.disadvantageDie || rolls.attack?.disadvantageDie) || "",
        mode: text(attackRaw.mode || rolls.attack?.mode) || "roll-over",
        modifier: attackRaw.modifier ?? rolls.attack?.modifier ?? "weapon.bonus + mod",
        target: attackRaw.target ?? rolls.attack?.target ?? "target.ac",
        descending: Boolean(attackRaw.descending),
        showMargin: Boolean(attackRaw.showMargin ?? rolls.attack?.showMargin),
        marginLabel: text(attackRaw.marginLabel || rolls.attack?.marginLabel) || "Margin",
        addMarginToDamage: Boolean(attackRaw.addMarginToDamage),
        naturalHit: attackRaw.naturalHit !== undefined ? toNum(attackRaw.naturalHit, NaN) : NaN,
        naturalMiss: attackRaw.naturalMiss !== undefined ? toNum(attackRaw.naturalMiss, NaN) : NaN,
        successAt: toNum(attackRaw.successAt ?? rolls.attack?.successAt, 5),
        ...(attackRaw.doubleAt ?? rolls.attack?.doubleAt ? { doubleAt: toNum(attackRaw.doubleAt ?? rolls.attack?.doubleAt, NaN) } : {}),
        ...(attackRaw.botchAt ?? rolls.attack?.botchAt ? { botchAt: toNum(attackRaw.botchAt ?? rolls.attack?.botchAt, NaN) } : {}),
        ...(attackRaw.botchCancels !== undefined || rolls.attack?.botchCancels !== undefined ? { botchCancels: Boolean(attackRaw.botchCancels ?? rolls.attack?.botchCancels) } : {}),
        ...(attackRaw.poolMod !== undefined || rolls.attack?.poolMod !== undefined ? { poolMod: Boolean(attackRaw.poolMod ?? rolls.attack?.poolMod) } : {}),
        outcomes: list(attackRaw.outcomes ?? rolls.attack?.outcomes),
        attacksPath: text(attackRaw.attacksPath) || "attacks",
      },
      damage: {
        minDamage: toNum(damageRaw.minDamage, 1),
        armorSubtracts: Boolean(damageRaw.armorSubtracts),
        bonus: damageRaw.bonus ?? "0",
        ...(damageRaw.resolve ? { resolve: damageRaw.resolve, targetScale: damageRaw.targetScale } : {}),
        critMultiplier: toNum(damageRaw.critMultiplier, 1),
      },
      saves: list(combatRaw.saves ?? raw.saves).map((/** @type {any} */ s) =>
        typeof s === "string" ? { key: slug(s), label: s } : { key: slug(s.key ?? s.name), label: text(s.label ?? s.name) || String(s.key ?? "") },
      ).filter((s) => s.key),
      morale: combatRaw.morale ?? raw.morale ?? null,
      npc: {
        hp: npcRaw.hp ?? "hp",
        ac: npcRaw.ac ?? "ac",
        armor: npcRaw.armor ?? "armor",
        init: npcRaw.init ?? "init",
        morale: npcRaw.morale ?? "morale",
        xp: npcRaw.xp ?? "xp",
        attacksPath: text(npcRaw.attacksPath) || "attacks",
      },
    },
    actions: raw.actions && typeof raw.actions === "object" ? structuredClone(raw.actions) : undefined,
    bookkeeping: raw.bookkeeping && typeof raw.bookkeeping === "object" ? structuredClone(raw.bookkeeping) : undefined,
  };
}

/**
 * Fallback minimal sheet when a custom game.json omits `sheet`.
 * @param {string} _name @param {any[]} abilities @param {any[]} coins
 */
function defaultSheetFor(_name, abilities, coins) {
  return {
    level: "arrange",
    className: "sheet-5e",
    header: {
      identity: [{ path: "concept", label: "Concept", hook: "concept", field: { kind: "text", label: "Concept" } }],
    },
    top: [{ part: "strip", items: [{ kind: "modifier", key: "mod", label: "Mod", aria: "Roll modifier", title: "Modifier for the next roll", min: -20, max: 20 }] }],
    tabs: [
      {
        id: "main",
        label: "Main",
        parts: [
          ...(abilities.length
            ? [
                {
                  part: "statBlock",
                  label: "Attributes",
                  hook: "ability",
                  rowClass: "five-ability",
                  plain: true,
                  rows: abilities.map((/** @type {any} */ a) => ({ key: a.key, label: a.label })),
                  columns: [{ label: "Score", path: "abilities.{key}.score", field: { kind: "number", label: "{key} score" } }],
                  roll: { action: { roll: "check", bonus: "mod" }, hook: "roll-check", label: "{abilities.{key}.bonus|signed}", aria: "{key} check" },
                },
              ]
            : []),
          {
            part: "derived",
            className: "five-vitals",
            boxes: [
              { label: "HP", path: "hp.total", className: "five-box", field: { kind: "number", label: "Max HP" }, extra: { label: "Wounds", path: "hp.wounds", field: { kind: "number", label: "Wounds" } } },
              { label: "Defense", path: "ac.total", className: "five-box", field: { kind: "number", label: "Defense" } },
            ],
          },
        ],
      },
      {
        id: "inventory",
        label: "Inventory",
        page: "panel",
        parts: [
          {
            part: "list",
            path: "inventorylist",
            hook: "item",
            select: { path: "carried", kind: "select", number: true, label: "{name} status", options: [{ value: "2", label: "Ready" }, { value: "1", label: "Carried" }, { value: "0", label: "Stored" }] },
            fields: [{ path: "count", kind: "number", label: "{name} count", default: 1 }],
            name: { path: "name" },
            remove: { aria: "Remove {name}", title: "Remove" },
          },
          ...(coins.length ? [{ part: "coins", path: "coins", aria: "{name}", upper: true }] : []),
        ],
      },
      {
        id: "notes",
        label: "Notes",
        page: "panel",
        parts: [{ part: "notes", fields: [{ path: "notes", label: "Notes", kind: "textarea", bare: true }] }],
      },
    ],
  };
}

// --- Automatic Edit Whitelist Extraction from SheetSpec ------------------------------------------------------------------

/**
 * Walk a declarative SheetSpec and automatically collect every editable field into an edit whitelist.
 * Merges any explicit `edit` rules declared in game.json on top.
 * @param {any} sheet
 * @param {any} explicit
 */
export function autoEditFromSheet(sheet, explicit) {
  const buckets = {
    text: new Set(list(explicit?.text).map(String)),
    number: new Set(list(explicit?.number).map(String)),
    string: new Set(list(explicit?.string).map(String)),
    list: new Set(list(explicit?.list).map(String)),
    remove: new Set(list(explicit?.remove).map(String)),
  };
  const addField = (/** @type {string} */ path, /** @type {any} */ field) => {
    if (!path || !field || field.readonly) return;
    if (field.kind === "number" || field.number || field.kind === "stepper" || field.kind === "grip" || field.kind === "xp") buckets.number.add(path);
    else if (field.kind === "checkbox" || field.kind === "check") buckets.number.add(path);
    else if (field.kind === "textarea" && field.lines) buckets.list.add(path);
    else if (field.kind === "select") buckets.string.add(path);
    else if (field.kind === "textarea") buckets.text.add(path);
    else if (path.includes(".") || path.includes("*") || path.includes("%")) buckets.string.add(path);
    else buckets.text.add(path);
  };
  for (const item of [...list(sheet?.header?.identity), ...list(sheet?.header?.nameFields)]) {
    if (item?.field) addField(item.path, item.field);
    else if (item?.path && item?.kind) addField(item.path, item);
  }
  const walk = (/** @type {any[]} */ parts) => {
    for (const part of list(parts)) {
      if (!part || typeof part !== "object") continue;
      if (part.part === "row") walk(part.parts);
      else if (part.part === "strip") {
        for (const item of list(part.items)) {
          if ((item?.kind === "field" || item?.kind === "xp") && item.path) addField(item.path, item.field ?? item);
        }
      } else if (part.part === "statBlock") {
        for (let block = part; block; block = block.inner) {
          const keys = list(block.rows).map((/** @type {any} */ r) => r?.key).filter(Boolean);
          const group = keys.length > 1 ? `(${keys.join("|")})` : keys[0] ?? "%";
          for (const col of list(block.columns)) {
            if (col?.field && col.path) addField(String(col.path).replace(/\{key\}/g, group), col.field);
            if (col?.extra?.field && col.extra.path) addField(String(col.extra.path).replace(/\{key\}/g, group), col.extra.field);
          }
        }
      } else if (part.part === "derived") {
        for (const box of list(part.boxes)) {
          if (box?.field && box.path) addField(box.path, box.field);
          if (box?.extra?.field && box.extra.path) addField(box.extra.path, box.extra.field);
          for (const f of list(box?.fields)) if (f?.path) addField(f.path, f);
          for (const l of list(box?.lines)) if (l?.path) addField(l.path, l.field ?? l);
        }
      } else if (part.part === "skills") {
        const base = String(part.path ?? "skills");
        if (part.field?.path) addField(`${base}.&.${part.field.path}`, part.field);
        if (part.extra?.path) addField(`${base}.&.${part.extra.path}`, part.extra);
        if (part.after?.path) addField(`${base}.&.${part.after.path}`, part.after.field ?? part.after);
        for (const f of list(part.fields)) if (f?.path) addField(`${base}.&.${f.path}`, f);
      } else if (part.part === "list") {
        const base = String(part.path ?? "");
        if (!base) continue;
        if (part.select?.path) addField(`${base}.*.${part.select.path}`, part.select);
        if (part.check?.path) addField(`${base}.*.${part.check.path}`, { kind: "checkbox", ...part.check });
        for (const f of list(part.fields)) if (f?.path) addField(`${base}.*.${f.path}`, f);
        if (part.name?.field && part.name.path) addField(`${base}.*.${part.name.path}`, part.name.field);
        if (part.remove) buckets.remove.add(base);
      } else if (part.part === "track") {
        if (typeof part.used === "string" && part.used) {
          buckets.number.add(part.used);
          buckets.number.add(`${part.used}.#`);
        }
        if (typeof part.path === "string" && part.path) buckets.number.add(part.path);
        if (typeof part.each?.used === "string" && part.each.used) {
          buckets.number.add(part.each.used);
          buckets.number.add(`${part.each.used}.#`);
        }
        if (typeof part.each?.path === "string" && part.each.path) buckets.number.add(`${part.each.path}.*`);
      } else if (part.part === "rating" || part.part === "clock") {
        if (typeof part.path === "string" && part.path) buckets.number.add(part.path);
      } else if (part.part === "coins") {
        if (typeof part.path === "string" && part.path) buckets.number.add(`${part.path}.*.amount`);
      } else if (part.part === "notes") {
        for (const f of list(part.fields)) if (f?.path) addField(f.path, f);
      } else if (part.part === "tags") {
        if (typeof part.path === "string" && part.path) buckets.list.add(part.path);
        if (typeof part.from === "string" && part.from) buckets.list.add(part.from);
      }
    }
  };
  walk(sheet?.top);
  for (const tab of list(sheet?.tabs)) walk(tab?.parts);
  return {
    text: [...buckets.text],
    number: [...buckets.number],
    string: [...buckets.string],
    list: [...buckets.list],
    remove: [...buckets.remove],
  };
}

// --- Manifest Generation -------------------------------------------------------------------------------------------------

/** @param {ReturnType<typeof readCustomGame>} game */
export function customManifest(game) {
  const edit = autoEditFromSheet(game.sheet, game.edit);
  const initMode = game.combat.initiative.mode;
  const defaultInitLabel = initMode === "cards" ? "Deal Action Cards" : initMode === "fixed" ? "Set Initiative" : `Roll all (${game.combat.initiative.die})`;
  const defaultOwnInitLabel = initMode === "cards" ? "Deal card" : initMode === "fixed" ? "Set initiative" : `Roll initiative (${game.combat.initiative.die})`;
  const defaultTracker = {
    ...(initMode === "none"
      ? { noInitiative: true }
      : {
          initiative: {
            rollAll: defaultInitLabel,
            own: defaultOwnInitLabel,
            ownTitle: initMode === "cards" ? "Deal an action card for this character" : "Roll initiative for this character",
          },
        }),
    ...(game.combat.saves.length
      ? {
          saves: {
            keys: game.combat.saves.map((s) => s.key),
            modLabel: "Mod",
            modAria: "Save modifier",
            button: "Roll save",
          },
        }
      : {}),
  };
  const tracker = game.tracker ? { ...defaultTracker, ...game.tracker } : defaultTracker;
  const wizard =
    typeof game.wizard === "string"
      ? game.wizard
      : game.wizard
        ? {
            ...game.wizard,
            hook: game.wizard.hook || game.id,
            title: game.wizard.title || `New ${game.name} character`,
            aria: game.wizard.aria || `${game.name} character wizard`,
            chat: game.wizard.chat || "[CHARGEN] ",
            finish: {
              title: game.wizard.finish?.title || "Complete required steps",
              build: game.wizard.finish?.build || "packgame.customBuild",
            },
          }
        : undefined;
  const defaultActions = {
    spells: "text",
    saves: { dc: "none" },
    damageTypes: false,
    roundSeconds: 6,
    friendlyFire: false,
  };
  const defaultBookkeeping = {
    ammo: false,
    consumables: false,
    rations: false,
    light: false,
    encumbrance: false,
    rest: false,
  };
  return {
    id: game.id,
    names: [game.name],
    gm: game.gm,
    blurb: game.blurb,
    engine: "shared/packgame/rules.mjs",
    host: { module: "electron/packGame.cjs" },
    packGame: game,
    blank: game.blank,
    ...(game.classes ? { classes: game.classes } : {}),
    ...(game.spells ? { spells: game.spells } : {}),
    ...(game.encounter ? { encounter: game.encounter } : {}),
    ...(Object.keys(game.labels).length ? { labels: game.labels } : {}),
    ...(Object.keys(game.records).length ? { records: game.records } : {}),
    ...(game.theme ? { theme: game.theme } : {}),
    ...(game.windows?.length ? { windows: game.windows } : {}),
    ...(game.manualDie ? { manualDie: game.manualDie } : {}),
    ...(game.manualKinds ? { manualKinds: game.manualKinds } : {}),
    ...(game.naturalTests ? { naturalTests: game.naturalTests } : {}),
    ...(game.rollKinds.length ? { rollKinds: game.rollKinds } : {}),
    ...(game.settings.length ? { settings: game.settings } : {}),
    ...(game.combatLabel ? { combatLabel: game.combatLabel } : {}),
    ...(game.dice ? { dice: game.dice } : {}),
    initiativeDie: Number(/d(\d+)/i.exec(game.combat.initiative.die)?.[1] ?? 20),
    initiativeOrder: game.combat.initiative.order,
    calendar: game.calendar,
    features: game.features,
    party: game.party,
    tracker,
    sheet: game.sheet,
    ...(wizard ? { wizard } : {}),
    edit,
    actions: game.actions ?? defaultActions,
    bookkeeping: game.bookkeeping ?? defaultBookkeeping,
  };
}

// --- Declarative Derivation Engine ---------------------------------------------------------------------------------------

/** Build the lookup table dictionary for formula evaluation. @param {any} game @param {any} lib */
function tablesContext(game, lib) {
  const out = { ...obj(game.lookupTables) };
  // Also expose active book roll tables by name for lookup/range helpers if structured cleanly.
  for (const tbl of list(lib?.tables)) {
    const name = text(tbl?.name);
    if (!name || out[name]) continue;
    const rows = Object.values(obj(tbl?.data?.tablerows ?? tbl?.tablerows))
      .filter((r) => r && typeof r === "object")
      .map((r) => {
        const cell = Object.values(obj(r.results))[0];
        const rawVal = cell?.result ?? "";
        const n = Number(rawVal);
        return [toNum(r.fromrange, 0), toNum(r.torange, toNum(r.fromrange, 0)), Number.isFinite(n) && String(rawVal).trim() !== "" ? n : String(rawVal)];
      });
    if (rows.length) out[name] = rows;
  }
  return out;
}

/**
 * Run all declarative `derive` steps for a custom ruleset character.
 * @param {any} input
 * @param {{ game: ReturnType<typeof readCustomGame>, classes?: any[], items?: any[], tables?: any[], records?: any[], options?: Record<string, any> }} lib
 */
export function deriveCustom(input, lib) {
  const game = lib.game;
  const data = applyDefaults(structuredClone(input ?? {}), game.defaults);
  data.ruleset = game.id;
  const $tables = tablesContext(game, lib);
  const $options = obj(lib?.options);
  /** @type {Record<string, any>} */
  const transient = {};

  const makeCtx = (extra = {}) => ({ ...data, ...transient, data, $tables, $options, ...extra });

  for (const step of list(game.derive)) {
    if (!step || typeof step !== "object") continue;
    if (step.when && !toBool(evalExpr(step.when, makeCtx()))) continue;

    // 1. lookupRecord: load a matching record from the active books into a transient context variable (e.g. `_class`).
    if (step.lookupRecord && typeof step.lookupRecord === "object") {
      const { type, namePath, into } = step.lookupRecord;
      const wanted = String(getPath(data, namePath) ?? "").trim().toLowerCase();
      const pool = list(lib.records).length
        ? list(lib.records).filter((r) => !type || r?.type === type)
        : type === game.classType
        ? list(lib.classes)
        : type === "item"
        ? list(lib.items)
        : [];
      const found = wanted ? pool.find((r) => String(r?.name ?? r?.data?.name ?? "").trim().toLowerCase() === wanted) : null;
      if (into) transient[String(into)] = found ? { id: found.id, name: found.name, ...obj(found.data) } : null;
      continue;
    }

    // 2. forEach: iterate rows of a map or array and compute derived fields per row.
    if (typeof step.forEach === "string" && step.set && typeof step.set === "object") {
      const target = getPath(data, step.forEach);
      const asRow = text(step.as) || "row";
      const asKey = text(step.keyAs) || "key";
      if (Array.isArray(target)) {
        for (let i = 0; i < target.length; i += 1) {
          const row = target[i];
          if (!row || typeof row !== "object") continue;
          const scope = makeCtx({ [asRow]: row, [asKey]: String(i), row, key: String(i), index: i });
          if (step.where && !toBool(evalExpr(step.where, scope))) continue;
          for (const [field, expr] of Object.entries(step.set)) {
            setPath(row, field, evalExpr(expr, makeCtx({ [asRow]: row, [asKey]: String(i), row, key: String(i), index: i })));
          }
        }
      } else if (target && typeof target === "object") {
        for (const [k, row] of Object.entries(target)) {
          if (!row || typeof row !== "object") continue;
          const scope = makeCtx({ [asRow]: row, [asKey]: k, row, key: k });
          if (step.where && !toBool(evalExpr(step.where, scope))) continue;
          for (const [field, expr] of Object.entries(step.set)) {
            setPath(row, field, evalExpr(expr, makeCtx({ [asRow]: row, [asKey]: k, row, key: k })));
          }
        }
      }
      continue;
    }

    // 3. buildList: project items from one map/array (e.g. inventorylist) into a derived map (e.g. attacks).
    if (typeof step.buildList === "string" && typeof step.from === "string" && step.map && typeof step.map === "object") {
      const source = getPath(data, step.from);
      /** @type {Record<string, any>} */
      const built = {};
      const entries = Array.isArray(source) ? source.map((r, i) => [String(i), r]) : source && typeof source === "object" ? Object.entries(source) : [];
      for (const [k, row] of entries) {
        if (!row || typeof row !== "object") continue;
        const scope = makeCtx({ row, key: k });
        if (step.where && !toBool(evalExpr(step.where, scope))) continue;
        /** @type {Record<string, any>} */
        const item = {};
        for (const [field, expr] of Object.entries(step.map)) item[field] = evalExpr(expr, scope);
        built[k] = item;
      }
      setPath(data, step.buildList, built);
      continue;
    }

    // 4. delete: remove a path when condition holds.
    if (typeof step.delete === "string") {
      deletePath(data, step.delete);
      continue;
    }

    // 5. set: compute a single derived path.
    if (typeof step.set === "string" && step.expr !== undefined) {
      setPath(data, step.set, evalExpr(step.expr, makeCtx()));
    }
  }

  // Evaluate advancement.nextXp if declared so XP bars / advancement strips stay automatically synced.
  if (game.advancement?.nextXp !== undefined && game.advancement.nextXp !== "") {
    const nextXp = evalExpr(game.advancement.nextXp, makeCtx());
    if (Number.isFinite(Number(nextXp))) data.expnext = Number(nextXp);
  }

  // Pathfinder 1E weapon proficiencies (-4 non-proficiency), ranged DEX, Weapon Finesse, Focus/Spec, iteratives.
  if (game.id === "packpfrpg" || game.id === "pfrpg") pf1AdjustAttacks(data);

  return data;
}

/** Collect every custom record type referenced by a pack game definition (for module book loading). @param {any} game */
export function customRecordTypes(game) {
  const types = new Set();
  if (!game || typeof game !== "object") return types;
  if (game.classType) types.add(String(game.classType));
  for (const key of Object.keys(obj(game.records))) if (key) types.add(String(key));
  for (const rule of list(game.drop)) if (rule?.type && rule.type !== "*") types.add(String(rule.type));
  for (const step of list(game.derive)) if (step?.lookupRecord?.type) types.add(String(step.lookupRecord.type));
  const walkWiz = (/** @type {any} */ items) => {
    for (const item of list(items)) {
      if (!item || typeof item !== "object") continue;
      if (item.recordType) types.add(String(item.recordType));
      if (item.recordTypes) for (const rt of list(item.recordTypes)) if (rt) types.add(String(rt));
      if (item.parts) walkWiz(item.parts);
    }
  };
  for (const step of list(game.wizard?.steps)) walkWiz(step?.parts ?? [step]);
  return types;
}

// --- Declarative Roll Resolution -----------------------------------------------------------------------------------------

/**
 * Plan a roll from `game.rolls[kind]` (or an explicit roll rule like combat.attack).
 * Returns { formula, die, mode, modifier, target, label, tag, rule, evalCtx }.
 * @param {any} data @param {string} kind @param {any} ask @param {any} game @param {Record<string, any>} [extraCtx]
 */
export function planCustomRoll(data, kind, ask, game, extraCtx = {}) {
  const rule = extraCtx.rule ?? game.rolls?.[kind] ?? (kind === "check" ? game.rolls?.check : null);
  if (!rule || typeof rule !== "object") throw new Error(`${game.name} has no "${kind}" roll defined in game.json.`);
  const $tables = { ...obj(game.lookupTables) };
  const $options = obj(extraCtx.$options);
  const key = String(ask?.skill || ask?.attribute || ask?.key || "").trim();
  const keyLower = key.toLowerCase();
  // Locate the row if rolling an ability, save, skill, or custom map entry (e.g. rule.sourcePath or `${kind}s`).
  const srcPath = text(rule.sourcePath);
  const row =
    extraCtx.row ??
    (srcPath ? getPath(data, `${srcPath}.${key}`) ?? getPath(data, `${srcPath}.${keyLower}`) : null) ??
    (kind === "skill" ? getPath(data, `skills.${key}`) ?? getPath(data, `skills.${keyLower}`) : null) ??
    (kind === "save" ? getPath(data, `saves.${key}`) ?? getPath(data, `saves.${keyLower}`) : null) ??
    getPath(data, `abilities.${key}`) ??
    getPath(data, `abilities.${keyLower}`) ??
    getPath(data, `${kind}.${key}`) ??
    getPath(data, `${kind}.${keyLower}`) ??
    getPath(data, `${kind}s.${key}`) ??
    getPath(data, `${kind}s.${keyLower}`) ??
    {};
  const mod = Math.round(toNum(ask?.bonus, 0));
  const dc = ask?.dc !== undefined && ask?.dc !== null && ask?.dc !== "" ? toNum(ask.dc) : undefined;
  const baseCtx = { ...data, data, key, keyLower, row: row ?? {}, mod, bonus: mod, dc, ask: ask ?? {}, $tables, $options, ...extraCtx };

  const adv = String(ask?.advantage ?? "").toLowerCase();
  const isAdv = adv === "advantage" || adv === "boon";
  const isDis = adv === "disadvantage" || adv === "bane";
  const rawDie = (isAdv && rule.advantageDie) ? rule.advantageDie : (isDis && rule.disadvantageDie) ? rule.disadvantageDie : (rule.die || "1d20");
  let die = interpolate(String(rawDie), baseCtx).replace(/\s+/g, "");
  const modifier = rule.modifier !== undefined && rule.modifier !== "" ? Math.round(toNum(evalExpr(rule.modifier, baseCtx))) : mod;
  const mode = String(rule.mode || "roll-over");
  const targetExpr = rule.target !== undefined && rule.target !== "" ? rule.target : undefined;
  const target = dc !== undefined ? dc : targetExpr !== undefined ? Math.round(toNum(evalExpr(targetExpr, baseCtx))) : undefined;

  // Optional poolMod: modifier adjusts the die count in pool-count / pool-highest modes (e.g., Storyteller / World of Darkness pools).
  if ((mode === "pool-count" || mode === "pool-highest") && rule.poolMod && modifier !== 0) {
    const m = /^(\d+)d(\d+|%|f)(.*)$/i.exec(die);
    if (m) {
      const nextCount = Math.max(1, Math.min(100, Number(m[1]) + modifier));
      die = `${nextCount}d${m[2]}${m[3]}`;
    }
  }

  let formula = die;
  if (mode !== "pool-count" && mode !== "pool-highest" && mode !== "highest-term" && modifier !== 0) {
    formula = `${die}${modifier > 0 ? `+${modifier}` : `${modifier}`}`;
  }
  const baseTermCount = (die.match(/d(?:\d+|%|f)/gi) || []).length;
  const evalCtx = { ...baseCtx, die, modifier, target };
  const label = rule.label ? interpolate(String(rule.label), evalCtx) : `${key || kind}`;
  const tag = text(rule.tag).toUpperCase() || kind.toUpperCase();
  return { formula, die, mode, modifier, target, label, tag, rule, evalCtx, isAdv, isDis, baseTermCount };
}

/**
 * Evaluate the outcome of a host-rolled dice result against a planned custom roll.
 * @param {any} plan @param {any} rolled
 */
export function resolveCustomRoll(plan, rolled) {
  const rule = plan.rule;
  const mode = plan.mode;
  const allTerms = rolled.terms ?? [];
  const diceTerms = allTerms.filter((/** @type {any} */ t) => t.kind === "dice");
  const numberMod = allTerms
    .filter((/** @type {any} */ t) => t.kind === "number")
    .reduce((/** @type {number} */ s, /** @type {any} */ t) => s + (t.sign ?? 1) * toNum(t.value, 0), 0);
  const termDice = diceTerms.map((/** @type {any} */ t) => (t.rolls ?? []).filter((/** @type {any} */ _, /** @type {number} */ i) => !t.kept || t.kept[i]));
  const termTotals = diceTerms.map((/** @type {any} */ t, /** @type {number} */ idx) =>
    Number.isFinite(Number(t.sum)) ? Number(t.sum) : termDice[idx].reduce((/** @type {number} */ s, /** @type {number} */ n) => s + n, 0),
  );
  const baseCount = plan.baseTermCount > 0 && plan.baseTermCount <= diceTerms.length ? plan.baseTermCount : diceTerms.length;
  const baseTerms = diceTerms.slice(0, baseCount);
  const baseTotals = termTotals.slice(0, baseCount);
  const extraDiceSum = termTotals.slice(baseCount).reduce((/** @type {number} */ s, /** @type {number} */ n) => s + n, 0);
  let termIndex = 0;
  let termHighest = baseTotals.length ? baseTotals[0] : 0;
  for (let i = 1; i < baseTotals.length; i += 1) {
    if (baseTotals[i] > termHighest) {
      termHighest = baseTotals[i];
      termIndex = i;
    }
  }
  const term1 = baseTotals[0] ?? 0;
  const term2 = baseTotals[1] ?? 0;
  const allTermOnes = baseTerms.length > 0 && baseTerms.every((/** @type {any} */ t) => (t.rolls?.[0] ?? 0) === 1);

  const allDice = diceTerms.flatMap((/** @type {any} */ t) => t.rolls ?? []);
  const keptDice = termDice.flat();
  const rawDiceSum = keptDice.reduce((/** @type {number} */ s, /** @type {number} */ n) => s + n, 0);
  const highest = keptDice.length ? Math.max(...keptDice) : 0;
  const lowest = keptDice.length ? Math.min(...keptDice) : 0;
  const sixes = keptDice.filter((/** @type {number} */ n) => n === 6).length;
  const ones = keptDice.filter((/** @type {number} */ n) => n === 1).length;
  let natural = keptDice.length === 1 ? keptDice[0] : rawDiceSum;

  let total = rolled.total;
  let successes = 0;
  let rawSuccesses = 0;
  let botches = 0;
  let botch = false;
  /** @type {{ label: string, value: string | number, chosen?: boolean }[]} */
  const diceBadges = [];
  if (mode === "pool-count") {
    const threshold = toNum(rule.successAt, 5);
    const doubleAt = rule.doubleAt !== undefined && rule.doubleAt !== null && rule.doubleAt !== "" ? toNum(rule.doubleAt, NaN) : NaN;
    const botchAt = rule.botchAt !== undefined && rule.botchAt !== null && rule.botchAt !== "" ? toNum(rule.botchAt, NaN) : NaN;
    rawSuccesses = keptDice.reduce((/** @type {number} */ acc, /** @type {number} */ n) => {
      if (n < threshold) return acc;
      return acc + (Number.isFinite(doubleAt) && n >= doubleAt ? 2 : 1);
    }, 0);
    botches = Number.isFinite(botchAt) ? keptDice.filter((/** @type {number} */ n) => n <= botchAt).length : 0;
    successes = rule.botchCancels ? Math.max(0, rawSuccesses - botches) : rawSuccesses;
    botch = Number.isFinite(botchAt) && rawSuccesses === 0 && botches > 0;
    total = successes;
    diceBadges.push({ label: "Successes", value: successes });
    if (botches > 0) diceBadges.push({ label: "Botches", value: botches });
  } else if (mode === "pool-highest") {
    total = highest;
  } else if (mode === "highest-term") {
    natural = termHighest;
    total = termHighest + plan.modifier + numberMod + extraDiceSum;
    const termLabels = Array.isArray(rule.termLabels) ? rule.termLabels : ["Trait", "Wild"];
    for (let i = 0; i < baseTotals.length; i += 1) {
      diceBadges.push({ label: String(termLabels[i] ?? `Die ${i + 1}`), value: baseTotals[i], chosen: i === termIndex });
    }
    if (plan.modifier !== 0) diceBadges.push({ label: "Mod", value: plan.modifier > 0 ? `+${plan.modifier}` : String(plan.modifier) });
  }

  const target = plan.target;
  const margin = target !== undefined ? (mode === "roll-under" ? target - total : total - target) : 0;
  const ctx = {
    ...plan.evalCtx,
    total,
    rawDiceSum,
    natural,
    highest,
    lowest,
    sixes,
    ones,
    successes,
    rawSuccesses,
    botches,
    botch,
    termTotals: baseTotals,
    term1,
    term2,
    termHighest,
    termIndex,
    allTermOnes,
    target,
    margin,
    diceCount: keptDice.length,
  };

  let verdict = "";
  let success = true;
  /** @type {string} */
  let outcomeTone = "";
  if (Array.isArray(rule.outcomes) && rule.outcomes.length) {
    for (const out of rule.outcomes) {
      if (!out?.when || toBool(evalExpr(out.when, ctx))) {
        verdict = String(out.label ?? "").toUpperCase();
        success = out.success !== undefined ? Boolean(out.success) : true;
        if (typeof out.tone === "string" && out.tone.trim()) outcomeTone = out.tone.trim().toLowerCase();
        break;
      }
    }
  } else if ((mode === "roll-over" || mode === "highest-term") && target !== undefined) {
    const hasNatPass = rule.naturalSuccess !== null && rule.naturalSuccess !== undefined && rule.naturalSuccess !== "" && Number.isFinite(Number(rule.naturalSuccess));
    const hasNatFail = rule.naturalFail !== null && rule.naturalFail !== undefined && rule.naturalFail !== "" && Number.isFinite(Number(rule.naturalFail));
    const natPass = hasNatPass && natural === Number(rule.naturalSuccess);
    const natFail = (mode === "highest-term" && allTermOnes) || (hasNatFail && natural === Number(rule.naturalFail));
    success = natPass || (!natFail && total >= target);
    verdict = natPass ? "CRITICAL SUCCESS" : natFail ? "CRITICAL FAILURE" : success ? "SUCCESS" : "FAILURE";
  } else if (mode === "roll-under" && target !== undefined) {
    const hasNatPass = rule.naturalSuccess !== null && rule.naturalSuccess !== undefined && rule.naturalSuccess !== "" && Number.isFinite(Number(rule.naturalSuccess));
    const hasNatFail = rule.naturalFail !== null && rule.naturalFail !== undefined && rule.naturalFail !== "" && Number.isFinite(Number(rule.naturalFail));
    const natPass = hasNatPass && natural === Number(rule.naturalSuccess);
    const natFail = hasNatFail && natural === Number(rule.naturalFail);
    success = natPass || (!natFail && total <= target);
    verdict = natPass ? "CRITICAL SUCCESS" : natFail ? "CRITICAL FAILURE" : success ? "SUCCESS" : "FAILURE";
  } else if (mode === "pool-count") {
    const need = target !== undefined ? target : 1;
    success = !botch && successes >= need;
    verdict = botch ? "BOTCH" : success ? `${successes} SUCCESS${successes === 1 ? "" : "ES"}` : "FAILURE";
  } else if (mode === "pool-highest") {
    success = highest >= 4;
    verdict = sixes >= 2 ? "CRITICAL" : highest === 6 ? "FULL SUCCESS" : highest >= 4 ? "PARTIAL SUCCESS" : "FAILURE";
  } else {
    verdict = `TOTAL ${total}`;
  }

  if (!outcomeTone) {
    if (/CRIT|RAISE|EXCEPTIONAL SUCCESS|IMPALE|EXTREME/i.test(verdict)) outcomeTone = "crit";
    else if (/FUMBLE|BOTCH|CRITICAL FAILURE|AUTOMATIC MISS|EXCEPTIONAL FAILURE/i.test(verdict)) outcomeTone = "fumble";
    else if (/PARTIAL|MIXED|CONSEQUENCE/i.test(verdict)) outcomeTone = "partial";
    else if (verdict.startsWith("TOTAL ")) outcomeTone = "neutral";
    else outcomeTone = success ? "success" : "fail";
  }

  const displayTotal = mode === "pool-count" || mode === "pool-highest" || mode === "highest-term" ? total : undefined;
  const marginWord = rule.showMargin && target !== undefined ? ` [${text(rule.marginLabel) || "Margin"} ${margin >= 0 ? `+${margin}` : margin}]` : "";
  const advWord = plan.isAdv ? " [ADV]" : plan.isDis ? " [DIS]" : "";
  const targetWord = target !== undefined ? ` [${mode === "roll-under" ? "UNDER" : "TN"} ${target}]` : "";
  const summary = `[${plan.tag}] ${plan.label}${advWord}${targetWord} [${verdict}${mode === "pool-count" ? "" : ` ${total}`}]${marginWord}`;

  return {
    total,
    target,
    margin,
    successes,
    rawSuccesses,
    botches,
    botch,
    highest,
    natural,
    termTotals: baseTotals,
    termIndex,
    allTermOnes,
    dice: allDice,
    kept: keptDice,
    verdict,
    success,
    outcomeLabel: verdict,
    outcomeTone,
    displayTotal,
    diceBadges,
    summary,
  };
}

// --- Character Building, NPC Stats, Drops, Advancement -------------------------------------------------------------------

/**
 * Build a custom ruleset character from wizard/agent spec + active books.
 * @param {any} spec
 * @param {{ game: ReturnType<typeof readCustomGame>, classes?: any[], items?: any[], tables?: any[], records?: any[] }} lib
 * @param {(formula: string, label: string) => number} [rollFn]
 */
export function buildCustomCharacter(spec, lib, rollFn) {
  const game = lib.game;
  const cfg = game.build ?? {};
  const data = structuredClone(game.defaults ?? {});
  data.ruleset = game.id;
  const name = text(spec?.name) || text(cfg.defaultName) || "Adventurer";

  // Dedicated Pathfinder 1E (PFRPG) multi-level build pipeline (reads active book races, classes, feats, spells & gear).
  if (cfg.mode === "pfrpg") {
    const allRecs = list(lib.records);
    const races = allRecs.filter((r) => r?.type === "race");
    const classes = list(lib.classes).length ? list(lib.classes) : allRecs.filter((r) => r?.type === "class");
    const featRecs = allRecs.filter((r) => r?.type === "feat");
    const spellRecs = allRecs.filter((r) => r?.type === "spell");
    const itemRecs = list(lib.items).length ? list(lib.items) : allRecs.filter((r) => r?.type === "item");

    const raceRec = races.find((r) => String(r?.name ?? "").toLowerCase() === String(spec?.race ?? "").toLowerCase()) ?? null;
    const classRec = classes.find((r) => String(r?.name ?? "").toLowerCase() === String(spec?.className ?? spec?.class ?? "").toLowerCase()) ?? null;
    const calc = computePfrpgBuild(spec, raceRec, classRec);

    data.race = calc.race.name;
    data.className = calc.cls.name;
    data.level = calc.level;
    data.alignment = text(spec?.alignment) || data.alignment || "Neutral Good";
    data.gender = text(spec?.gender) || "";
    data.size = calc.race.size;
    data.sizeMod = calc.race.sizeMod;
    data.speed = calc.race.speed;
    data.bab = calc.bab;
    data.hp = { total: calc.hpTotal, wounds: 0 };
    data.abilities = Object.fromEntries(Object.entries(calc.finalAbilities).map(([k, v]) => [k, { score: v.score }]));
    data.saves = {
      fort: { name: "Fortitude", stat: "con", base: calc.saves.fort.base, misc: 0 },
      ref: { name: "Reflex", stat: "dex", base: calc.saves.ref.base, misc: 0 },
      will: { name: "Will", stat: "wis", base: calc.saves.will.base, misc: 0 },
    };

    // Skills: auto-flag class skills from chosen class + apply allocated ranks
    const skillInput = obj(spec?.skills);
    /** @type {Record<string, any>} */
    const skills = {};
    for (const sk of PF1_SKILLS) {
      const raw = skillInput[sk.key];
      const ranks = typeof raw === "object" && raw !== null ? toNum(raw.ranks, 0) : toNum(raw, 0);
      skills[sk.key] = {
        name: sk.name,
        stat: sk.stat,
        ranks: Math.max(0, Math.min(calc.level, Math.round(ranks))),
        classSkill: calc.cls.classSkills.has(sk.key) ? 1 : 0,
        misc: 0,
      };
    }
    data.skills = skills;

    // Class features (up to chosen level) + Racial traits
    /** @type {Record<string, any>} */
    const features = {};
    let fIdx = 1;
    for (const tr of calc.race.traits) {
      features[`id-${String(fIdx++).padStart(5, "0")}`] = { name: `${tr.name} (${calc.race.name})`, source: calc.race.name, text: tr.text };
    }
    for (const cf of calc.cls.featuresUpTo(calc.level)) {
      features[`id-${String(fIdx++).padStart(5, "0")}`] = { name: `${cf.name} (Lv ${cf.level})`, source: calc.cls.name, text: cf.text };
    }
    data.features = features;

    // Chosen Feats
    /** @type {Record<string, any>} */
    const feats = {};
    let ftIdx = 1;
    for (const featName of list(spec?.feats)) {
      const found = featRecs.find((f) => String(f?.name ?? "").toLowerCase() === String(featName).toLowerCase());
      feats[`id-${String(ftIdx++).padStart(5, "0")}`] = {
        name: found?.name ?? String(featName),
        type: String(found?.data?.type ?? "General"),
        benefit: String(found?.data?.benefit ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300),
      };
    }
    data.feats = feats;

    // Chosen Spells
    /** @type {Record<string, any>} */
    const spells = {};
    let spIdx = 1;
    for (const spName of list(spec?.spells)) {
      const found = spellRecs.find((s) => String(s?.name ?? "").toLowerCase() === String(spName).toLowerCase());
      spells[`id-${String(spIdx++).padStart(5, "0")}`] = {
        name: found?.name ?? String(spName),
        level: String(found?.data?.level ?? ""),
        school: String(found?.data?.school ?? ""),
        castingtime: String(found?.data?.castingtime ?? ""),
        range: String(found?.data?.range ?? ""),
        shortdescription: String(found?.data?.shortdescription ?? "").replace(/<[^>]+>/g, " ").trim().slice(0, 260),
      };
    }
    data.spells = spells;

    // Equipment purchases + automatic armor/shield AC extraction
    const buys = Array.isArray(spec?.buy) ? spec.buy : spec?.buy && typeof spec.buy === "object" ? Object.entries(spec.buy) : [];
    /** @type {Record<string, any>} */
    const inv = {};
    let invIdx = 1;
    let spentGp = 0;
    let bestArmor = 0;
    let bestShield = 0;
    for (const [itemName, countIn] of buys) {
      const count = Math.max(1, Math.round(toNum(countIn, 1)));
      const found = itemRecs.find((it) => String(it?.name ?? "").toLowerCase() === String(itemName).toLowerCase());
      const { fgPath: _p, ...copy } = obj(found?.data);
      const isShield = /shield/i.test(String(copy.subtype ?? copy.slot ?? found?.name ?? ""));
      const isArmor = /armor/i.test(String(copy.type ?? "")) && !isShield;
      const acNum = toNum(copy.ac ?? copy.acBonus, 0);
      if (isShield && acNum > bestShield) bestShield = acNum;
      if (isArmor && acNum > bestArmor) bestArmor = acNum;
      const unitGp = parseCostGp(copy.cost) ?? 0;
      spentGp += unitGp * count;
      const hasRealDmg = Boolean(copy.damage && !/^[\s—–-]+$/.test(String(copy.damage)));
      const ready = Boolean(hasRealDmg || isArmor || isShield);
      inv[`id-${String(invIdx++).padStart(5, "0")}`] = {
        ...copy,
        name: found?.name ?? String(itemName),
        count,
        carried: ready ? 2 : 1,
        ...(isArmor && acNum ? { acBonus: acNum } : {}),
        ...(isShield && acNum ? { shieldBonus: acNum } : {}),
      };
    }
    data.inventorylist = inv;
    // Keep manual armor/shield bonus at 0 so equipping/unequipping inventory armor & shields updates AC dynamically.
    data.ac = { ...(obj(data.ac)), armor: 0, shield: 0 };
    data.favoredBonus = spec?.favoredBonus === "skill" ? "skill" : "hp";
    data.exp = toNum(spec?.exp, 0);

    const startGp = Number.isFinite(Number(spec?.gold)) ? Number(spec.gold) : calc.defaultGold;
    const remGp = Math.max(0, Math.round((startGp - spentGp) * 100) / 100);
    const gpWhole = Math.floor(remGp);
    const spRem = Math.floor((remGp - gpWhole) * 10);
    data.coins = {
      "id-00001": { name: "PP", amount: 0 },
      "id-00002": { name: "GP", amount: gpWhole },
      "id-00003": { name: "SP", amount: spRem },
      "id-00004": { name: "CP", amount: 0 },
    };
    if (text(spec?.notes)) data.notes = text(spec.notes);
    if (typeof spec?.portrait === "string" && spec.portrait) data.portrait = spec.portrait;
    if (typeof spec?.token === "string" && spec.token) data.token = spec.token;
    return { name, data: deriveCustom(data, lib), problems: [] };
  }

  // 1. Stats from wizard roll-stats (e.g. spec.abilities -> abilities.<key>.score or .die)
  const statsSource = spec?.abilities ?? spec?.stats ?? spec?.characteristics;
  const statsPath = text(cfg.statsPath) || "abilities";
  const explicitStatField = text(cfg.statValueField);
  if (statsSource && typeof statsSource === "object") {
    for (const [k, v] of Object.entries(statsSource)) {
      const curNode = getPath(data, `${statsPath}.${k}`);
      const statField =
        explicitStatField ||
        (curNode && typeof curNode === "object" && "die" in curNode && !("score" in curNode) ? "die" : "score");
      const rawVal = typeof v === "object" && v !== null ? (v[statField] ?? v.die ?? v.score ?? v.value) : v;
      const val = typeof rawVal === "string" && /^d\d+/i.test(rawVal.trim()) ? rawVal.trim().toLowerCase() : toNum(rawVal, 0);
      setPath(data, `${statsPath}.${k}.${statField}`, val);
      const updatedNode = getPath(data, `${statsPath}.${k}`);
      if (updatedNode && typeof updatedNode === "object" && "current" in updatedNode && !(typeof v === "object" && v !== null && "current" in v) && typeof val === "number") {
        updatedNode.current = val;
      }
    }
  }

  // 2. Copy declared fields (or all scalar fields from spec if copyFields omitted)
  const skip = new Set(["name", "pregen", "abilities", "stats", "characteristics", "buy", "force", "portrait", "token"]);
  if (Array.isArray(cfg.copyFields) && cfg.copyFields.length) {
    for (const entry of cfg.copyFields) {
      const from = typeof entry === "string" ? entry : entry.from;
      const to = typeof entry === "string" ? entry : entry.to || entry.from;
      const val = getPath(spec, from);
      if (val !== undefined && val !== "") setPath(data, to, structuredClone(val));
    }
  } else if (spec && typeof spec === "object") {
    for (const [k, v] of Object.entries(spec)) {
      if (skip.has(k) || v === undefined) continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || Array.isArray(v) || (v && typeof v === "object")) {
        data[k] = structuredClone(v);
      }
    }
  }

  // 3. Optional starting rolls declared in build.rolls (e.g. [{ path: "hp.total", formula: "2d6+6", label: "Starting HP" }])
  if (rollFn) {
    for (const r of list(cfg.rolls)) {
      if (!r?.path || !r?.formula) continue;
      if (getPath(spec, r.path) !== undefined) continue;
      const formula = interpolate(String(r.formula), { ...data, spec });
      setPath(data, r.path, rollFn(formula, r.label || r.path));
    }
  }

  // 4. Optional shop purchases (spec.buy: [[name, count]] or { [name]: count })
  const buys = Array.isArray(spec?.buy) ? spec.buy : spec?.buy && typeof spec.buy === "object" ? Object.entries(spec.buy) : [];
  if (buys.length) {
    const inv = obj(data.inventorylist);
    let next = Object.keys(inv).length + 1;
    for (const [itemName, countIn] of buys) {
      const count = Math.max(1, Math.round(toNum(countIn, 1)));
      const found = list(lib.items).find((it) => String(it?.name ?? "").toLowerCase() === String(itemName).toLowerCase());
      const { fgPath: _p, ...copy } = obj(found?.data);
      const ready = Boolean(copy.damage || copy.armor || copy.ac);
      inv[`id-${String(next++).padStart(5, "0")}`] = { ...copy, name: found?.name ?? String(itemName), count, carried: ready ? 2 : 1 };
    }
    data.inventorylist = inv;
  }

  // 4b. Optional step-die allocations from wizard allocate-points (e.g. 0..4 -> d4..d12)
  for (const sm of list(cfg.stepMaps)) {
    if (!sm?.from || !sm?.into || !Array.isArray(sm.steps) || !sm.steps.length) continue;
    const bag = obj(spec?.[sm.from]);
    const field = text(sm.field) || "die";
    for (const [k, rawStep] of Object.entries(bag)) {
      const idx = Math.max(0, Math.min(sm.steps.length - 1, Math.round(toNum(rawStep, 0))));
      setPath(data, `${sm.into}.${k}.${field}`, sm.steps[idx]);
    }
    delete data[sm.from];
  }

  // 4c. Optional record picks from wizard choose-records (e.g. chosenEdges -> edges map)
  for (const fr of list(cfg.fromRecords)) {
    if (!fr?.from || !fr?.into) continue;
    const picked = Array.isArray(spec?.[fr.from]) ? spec[fr.from].map(String).filter(Boolean) : [];
    if (picked.length) {
      const dest = obj(getPath(data, fr.into));
      const pool = list(lib.records).filter((r) => !fr.type || String(r?.type ?? "").toLowerCase() === String(fr.type).toLowerCase());
      let next = Object.keys(dest).length + 1;
      for (const recName of picked) {
        const found = pool.find((r) => String(r?.name ?? "").toLowerCase() === recName.toLowerCase());
        const { fgPath: _p, ...copy } = obj(found?.data);
        while (dest[`id-${String(next).padStart(5, "0")}`]) next += 1;
        dest[`id-${String(next++).padStart(5, "0")}`] = {
          ...copy,
          name: found?.name ?? recName,
          ...(fr.ready ? { count: 1, carried: 2 } : {}),
        };
      }
      setPath(data, fr.into, dest);
    }
    delete data[fr.from];
  }

  // 5. Starting coins if game defines coins and character has none yet
  if (game.coins.length && (!data.coins || !Object.keys(data.coins).length)) {
    /** @type {Record<string, any>} */
    const coins = {};
    const gpIdx = game.coins.findIndex((c) => /^gp$/i.test(String(c.key ?? "")));
    const goldIdx = gpIdx >= 0 ? gpIdx : 0;
    game.coins.forEach((c, idx) => {
      coins[`id-${String(idx + 1).padStart(5, "0")}`] = { name: c.key, amount: idx === goldIdx && spec?.gold ? toNum(spec.gold, 0) : 0 };
    });
    data.coins = coins;
  }

  if (typeof spec?.portrait === "string") data.portrait = spec.portrait;
  if (typeof spec?.token === "string") data.token = spec.token;

  return { name, data: deriveCustom(data, lib), problems: [] };
}

/**
 * Instantiate a playable custom-ruleset character from a book's pregen / archetype / charactertemplate record.
 * Handles both native Maelstrom custom pregens and imported Fantasy Grounds sheets (e.g. SWADE / Savage Rifts).
 * @param {any} sample @param {string} nameIn @param {any} lib
 */
export function fromPregenCustom(sample, nameIn, lib) {
  const game = lib.game;
  const name = text(nameIn) || text(sample?.name) || "New character";
  const src = obj(sample?.data);
  const data = applyDefaults({ name, ruleset: game.id }, game.defaults);

  // Copy native/compatible scalar and object fields first
  for (const [k, v] of Object.entries(src)) {
    if (["fgPath", "skills", "weaponlist", "armorlist", "invlist", "powerlist", "cyberwarelist", "arcanebackgrounds", "bonuslist"].includes(k)) continue;
    if (v === undefined || v === null) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      if (data[k] === undefined || typeof data[k] !== "object") data[k] = v;
    } else if (typeof v === "object" && !Array.isArray(v) && (k === "abilities" || k === "edges" || k === "hindrances" || k === "powers" || k === "cyberware" || k === "inventorylist" || k === "hp" || k === "coins")) {
      data[k] = structuredClone(v);
    }
  }
  data.name = name;
  data.ruleset = game.id;

  // Map FG-style top-level die attributes (e.g. agility: "d8") into abilities.<key>.die
  if (data.abilities && typeof data.abilities === "object") {
    for (const ab of list(game.abilities)) {
      const rawVal = src[ab.key];
      if (typeof rawVal === "string" && /^d\d+/i.test(rawVal.trim())) {
        data.abilities[ab.key] = { ...obj(data.abilities[ab.key]), die: rawVal.trim().toLowerCase() };
      } else if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
        data.abilities[ab.key] = { ...obj(data.abilities[ab.key]), score: rawVal };
      }
    }
  }

  // Map FG-style skills ({ "id-00001": { name: "Athletics", skill: "d10", ... } }) into skills.<slug>
  if (src.skills && typeof src.skills === "object" && !Array.isArray(src.skills)) {
    const destSkills = obj(data.skills);
    for (const [k, row] of Object.entries(src.skills)) {
      if (!row || typeof row !== "object") continue;
      if (typeof row.die === "string" && !row.skill) {
        destSkills[k] = { ...obj(destSkills[k]), ...row };
      } else if (typeof row.skill === "string" || row.name) {
        const skName = text(row.name) || k;
        const skKey = slug(skName) || k;
        const dieStr = text(row.skill || row.die).toLowerCase();
        destSkills[skKey] = {
          ...obj(destSkills[skKey]),
          name: skName,
          ...(dieStr ? { die: dieStr } : {}),
          ...(toNum(row.skillmod, 0) ? { mod: toNum(row.skillmod, 0) } : {}),
        };
      }
    }
    data.skills = destSkills;
  }

  // Map FG header/identity aliases
  if (text(src.race) && (!text(data.ancestry) || data.ancestry === game.defaults?.ancestry)) data.ancestry = text(src.race);
  if (text(src.framework)) data.framework = text(src.framework);
  if (text(src.rundie)) data.runDie = text(src.rundie).toLowerCase();
  if (src.advances !== undefined) {
    const adv = Math.max(0, Math.round(toNum(src.advances, 0)));
    data.advances = adv;
    if (!text(src.rank)) {
      data.rank = adv >= 16 ? "Legendary" : adv >= 12 ? "Heroic" : adv >= 8 ? "Veteran" : adv >= 4 ? "Seasoned" : "Novice";
    }
  }
  if (src.totalstrain !== undefined || src.strain !== undefined) data.strain = toNum(src.totalstrain ?? src.strain, 0);

  // Map FG arcane backgrounds -> arcaneBackground, powerPoints, maxPowerPoints
  if (src.arcanebackgrounds && typeof src.arcanebackgrounds === "object" && !Array.isArray(src.arcanebackgrounds)) {
    const abRows = Object.values(src.arcanebackgrounds).filter((r) => r && typeof r === "object");
    if (abRows.length) {
      data.arcaneBackground = abRows.map((r) => text(r.name || r.arcaneedge_name)).filter(Boolean).join(", ");
      const ppMax = abRows.reduce((sum, r) => sum + toNum(r.powerpointsmax ?? r.startingpowerpoints ?? r.powerpoints, 0), 0);
      const ppCur = abRows.reduce((sum, r) => sum + toNum(r.powerpoints ?? r.powerpointsmax ?? r.startingpowerpoints, 0), 0);
      if (ppMax > 0) {
        data.maxPowerPoints = ppMax;
        data.powerPoints = ppCur || ppMax;
      }
    }
  }

  // Map FG powerlist -> powers, cyberwarelist -> cyberware
  /** @param {any} raw @param {any} target */
  const copyMap = (raw, target) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return target;
    const out = obj(target);
    let next = Object.keys(out).length + 1;
    for (const row of Object.values(raw)) {
      if (!row || typeof row !== "object" || !text(row.name)) continue;
      while (out[`id-${String(next).padStart(5, "0")}`]) next += 1;
      const { link: _l, bonuslist: _b, ...rest } = row;
      out[`id-${String(next++).padStart(5, "0")}`] = rest;
    }
    return out;
  };
  if (src.powerlist && typeof src.powerlist === "object") data.powers = copyMap(src.powerlist, data.powers);
  if (src.cyberwarelist && typeof src.cyberwarelist === "object") data.cyberware = copyMap(src.cyberwarelist, data.cyberware);

  // Merge FG weaponlist (equipped), armorlist (equipped), and invlist into inventorylist
  const inv = obj(data.inventorylist);
  let nextInv = Object.keys(inv).length + 1;
  /** @param {any} raw @param {number} defaultCarried */
  const addInv = (raw, defaultCarried) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    for (const row of Object.values(raw)) {
      if (!row || typeof row !== "object" || !text(row.name)) continue;
      while (inv[`id-${String(nextInv).padStart(5, "0")}`]) nextInv += 1;
      const { link: _l, bonuslist: _b, ...rest } = row;
      inv[`id-${String(nextInv++).padStart(5, "0")}`] = {
        ...rest,
        name: text(row.name),
        count: Math.max(1, toNum(row.count, 1)),
        carried: defaultCarried === 2 ? 2 : row.carried !== undefined ? toNum(row.carried, defaultCarried) : defaultCarried,
      };
    }
  };
  addInv(src.weaponlist, 2);
  addInv(src.armorlist, 2);
  addInv(src.invlist, 1);
  data.inventorylist = inv;

  // Preserve portrait / token qualified with the book source so book art resolves cleanly
  /** @param {unknown} raw */
  const qualifyPic = (raw) => {
    const p = text(raw);
    if (!p) return "";
    return !p.includes("@") && !p.startsWith("characters/") && !p.startsWith("kraken-games/") && sample?.source ? `${p}@${sample.source}` : p;
  };
  const qPortrait = qualifyPic(data.portrait || src.portrait || src.picture || src.token);
  const qToken = qualifyPic(data.token || src.token || src.portrait || src.picture);
  if (qPortrait) data.portrait = qPortrait;
  if (qToken) data.token = qToken;

  return { name, data: deriveCustom(data, lib), problems: [] };
}

/** Extract NPC combat stats using the ruleset's declarative combat.npc expressions. @param {any} npcData @param {any} lib */
export function npcStatsCustom(npcData = {}, lib) {
  const game = lib.game;
  const cfg = game.combat.npc;
  const ctx = { ...npcData, data: npcData, $tables: tablesContext(game, lib), $options: obj(lib?.options) };
  const hp = Math.max(1, Math.round(toNum(evalExpr(cfg.hp, ctx), toNum(npcData.hp, 1))));
  const ac = Math.round(toNum(evalExpr(cfg.ac, ctx), toNum(npcData.ac, 10)));
  const armor = Math.round(toNum(evalExpr(cfg.armor, ctx), toNum(npcData.armor, 0)));
  const init = Math.round(toNum(evalExpr(cfg.init, ctx), toNum(npcData.init, 0)));
  const morale = Math.round(toNum(evalExpr(cfg.morale, ctx), toNum(npcData.morale, 0)));
  const xp = Math.round(toNum(evalExpr(cfg.xp, ctx), toNum(npcData.xp, 0)));
  const rawAttacks = getPath(npcData, cfg.attacksPath);
  const attacks = Array.isArray(rawAttacks)
    ? rawAttacks.map((a, i) => ({ key: String(i), name: String(a.name ?? "Attack"), bonus: toNum(a.bonus, 0), damage: String(a.damage ?? "1d6"), ...a }))
    : rawAttacks && typeof rawAttacks === "object"
    ? Object.entries(rawAttacks).map(([k, a]) => ({ key: k, name: String(a?.name ?? "Attack"), bonus: toNum(a?.bonus, 0), damage: String(a?.damage ?? "1d6"), ...obj(a) }))
    : [{ key: "0", name: "Attack", bonus: 0, damage: "1d6" }];
  const rawSaves = obj(npcData.saves);
  const saves = Object.keys(rawSaves).length
    ? rawSaves
    : npcData.fortitudesave !== undefined || npcData.reflexsave !== undefined || npcData.willsave !== undefined
      ? { fort: toNum(npcData.fortitudesave, 0), ref: toNum(npcData.reflexsave, 0), will: toNum(npcData.willsave, 0) }
      : {};
  const sqText = `${npcData.specialqualities ?? ""} ${npcData.sq ?? ""}`;
  const sr = Math.max(toNum(npcData.spellresistance, 0), toNum(npcData.sr, 0), toNum(/\b(?:spell\s+resistance|sr)\s+(\d+)/i.exec(sqText)?.[1], 0));
  return { hp, ac, armor, init, morale, xp, attacks, dice: "", saves, sr, thac0: 0, ab: 0 };
}

/** Declarative drag-and-drop onto a custom ruleset character sheet. @param {any} dataIn @param {any} source @param {any} lib */
export function applyCustomDrop(dataIn, source, lib) {
  const game = lib.game;
  const data = structuredClone(dataIn ?? {});
  const $tables = tablesContext(game, lib);
  const $options = obj(lib?.options);
  const srcType = String(source?.type ?? "").toLowerCase();
  const srcData = obj(source?.data);
  const rule = list(game.drop).find((r) => String(r?.type ?? "").toLowerCase() === srcType || String(r?.type ?? "") === "*");

  /** @param {any} fieldsMap @param {any} readyIf */
  const makeRow = (fieldsMap, readyIf) => {
    const { fgPath: _p, ...copy } = srcData;
    const scope = { ...data, data, source: { name: source.name, type: srcType, ...copy }, item: copy, $tables, $options };
    /** @type {Record<string, any>} */
    const row = { ...copy, name: source.name };
    if (fieldsMap && typeof fieldsMap === "object") {
      for (const [k, expr] of Object.entries(fieldsMap)) row[k] = evalExpr(expr, scope);
    }
    if (readyIf) row.carried = toBool(evalExpr(readyIf, scope)) ? 2 : 1;
    return row;
  };

  if (rule) {
    const action = text(rule.action) || "append-map";
    const targetPath = text(rule.into) || "inventorylist";
    const row = makeRow(rule.fields, rule.readyIf);
    if (action === "append-map") {
      const map = obj(getPath(data, targetPath));
      const key = rule.keyField ? slug(row[rule.keyField] ?? source.name) : (() => {
        let next = Object.keys(map).length + 1;
        while (map[`id-${String(next).padStart(5, "0")}`]) next += 1;
        return `id-${String(next).padStart(5, "0")}`;
      })();
      map[key] = row;
      setPath(data, targetPath, map);
    } else if (action === "append-list") {
      const existing = list(getPath(data, targetPath));
      const val = rule.valueExpr ? evalExpr(rule.valueExpr, { ...data, source: { name: source.name, ...srcData }, $tables }) : source.name;
      if (!existing.includes(val)) existing.push(val);
      setPath(data, targetPath, existing);
    } else if (action === "set-field") {
      const val = rule.valueExpr ? evalExpr(rule.valueExpr, { ...data, source: { name: source.name, ...srcData }, $tables }) : source.name;
      setPath(data, targetPath, val);
    }
    const derived = deriveCustom(data, lib);
    const summary = rule.summary ? interpolate(rule.summary, { ...derived, source: { name: source.name, ...srcData } }) : `Added ${source.name}.`;
    return { data: derived, summary };
  }

  // Default fallback when no custom drop rule matches: items go to inventorylist, skills go to skills, spells to spells.
  if (srcType === "item") {
    const inv = obj(data.inventorylist);
    let next = Object.keys(inv).length + 1;
    while (inv[`id-${String(next).padStart(5, "0")}`]) next += 1;
    const { fgPath: _p, ...copy } = srcData;
    const ready = Boolean(copy.damage || copy.armor || copy.ac || copy.acBonus || copy.protection || /armou?r|weapon|shield/i.test(String(copy.type ?? "")));
    inv[`id-${String(next).padStart(5, "0")}`] = { ...copy, name: source.name, count: 1, carried: ready ? 2 : 1 };
    data.inventorylist = inv;
    return { data: deriveCustom(data, lib), summary: `Added ${source.name} to inventory.` };
  }
  if (srcType === "skill") {
    const skills = obj(data.skills);
    const key = slug(srcData.key ?? source.name);
    const { fgPath: _p, ...copy } = srcData;
    skills[key] = { rank: 0, ...copy, name: source.name };
    data.skills = skills;
    return { data: deriveCustom(data, lib), summary: `Added skill ${source.name}.` };
  }
  if (srcType === "feat") {
    if (data.feats && !Array.isArray(data.feats) && typeof data.feats === "object") {
      const feats = obj(data.feats);
      if (!Object.values(feats).some((f) => String(f?.name ?? "").toLowerCase() === source.name.toLowerCase())) {
        let next = Object.keys(feats).length + 1;
        while (feats[`id-${String(next).padStart(5, "0")}`]) next += 1;
        feats[`id-${String(next).padStart(5, "0")}`] = {
          name: source.name,
          type: String(srcData.type ?? "General"),
          benefit: String(srcData.benefit ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300),
        };
        data.feats = feats;
      }
      return { data: deriveCustom(data, lib), summary: `Added feat ${source.name}.` };
    }
    const listNow = list(data.feats);
    if (!listNow.includes(source.name)) listNow.push(source.name);
    data.feats = listNow;
    return { data: deriveCustom(data, lib), summary: `Added feat ${source.name}.` };
  }
  if (srcType === "spell" || srcType === "spelldesc") {
    if (data.spells && !Array.isArray(data.spells) && typeof data.spells === "object") {
      const spells = obj(data.spells);
      if (!Object.values(spells).some((s) => String(s?.name ?? "").toLowerCase() === source.name.toLowerCase())) {
        let next = Object.keys(spells).length + 1;
        while (spells[`id-${String(next).padStart(5, "0")}`]) next += 1;
        spells[`id-${String(next).padStart(5, "0")}`] = {
          name: source.name,
          level: String(srcData.level ?? ""),
          school: String(srcData.school ?? ""),
          castingtime: String(srcData.castingtime ?? ""),
          range: String(srcData.range ?? ""),
          shortdescription: String(srcData.shortdescription ?? "").replace(/<[^>]+>/g, " ").trim().slice(0, 260),
        };
        data.spells = spells;
      }
      return { data: deriveCustom(data, lib), summary: `Learned ${source.name}.` };
    }
    const listNow = list(data.spells ?? data.spellbook);
    if (!listNow.includes(source.name)) listNow.push(source.name);
    data[data.spellbook ? "spellbook" : "spells"] = listNow;
    return { data: deriveCustom(data, lib), summary: `Learned ${source.name}.` };
  }
  throw new Error(`${game.name} has no drop rule for "${source.type}" records.`);
}

/** Declarative advancement / level-up for a custom ruleset character. @param {any} dataIn @param {any} lib @param {any} [rollFn] */
export function levelUpCustom(dataIn, lib, rollFn) {
  const game = lib.game;
  const adv = game.advancement ?? {};
  if (adv.mode === "none") {
    throw new Error(text(adv.noLevelsMessage) || `${game.name} does not use character levels.`);
  }
  const data = deriveCustom(dataIn, lib);
  const $tables = tablesContext(game, lib);
  const $options = obj(lib?.options);
  const levelPath = text(adv.levelPath) || "level";
  const maxLevel = Math.max(1, toNum(adv.maxLevel, 20));
  const curLevel = Math.max(1, Math.round(toNum(getPath(data, levelPath), 1)));
  if (curLevel >= maxLevel) throw new Error(`Already at maximum level (${maxLevel}).`);
  const nextLevel = curLevel + 1;
  setPath(data, levelPath, nextLevel);
  let gain = 0;
  if (adv.hpDie && rollFn) {
    const dieFormula = interpolate(String(adv.hpDie), { ...data, level: nextLevel, $tables, $options });
    gain = Math.max(1, rollFn(dieFormula, `Level ${nextLevel} HP`));
  }
  for (const step of list(adv.onLevelUp)) {
    if (!step?.set || step.expr === undefined) continue;
    const scope = { ...data, data, level: nextLevel, gain, $tables, $options };
    if (step.when && !toBool(evalExpr(step.when, scope))) continue;
    setPath(data, step.set, evalExpr(step.expr, scope));
  }
  const derived = deriveCustom(data, lib);
  const message = adv.message ? interpolate(String(adv.message), { ...derived, level: nextLevel, gain }) : `Advanced to level ${nextLevel}${gain ? ` (+${gain} HP)` : ""}.`;
  return { data: derived, gain, level: nextLevel, message };
}

/**
 * Execute a declarative `actions.sheetActions` entry for a custom ruleset pack.
 * @param {any} dataIn
 * @param {string} actionId
 * @param {Record<string, any>} args
 * @param {{ game: ReturnType<typeof readCustomGame>, classes?: any[], items?: any[], tables?: any[], records?: any[], options?: Record<string, any> }} lib
 */
export function runCustomAction(dataIn, actionId, args, lib) {
  const game = lib.game;
  const actions = list(game.actions?.sheetActions);
  const act = actions.find((/** @type {any} */ a) => String(a?.id ?? "") === String(actionId ?? ""));
  if (!act) throw new Error(`${game.name} has no pack action "${actionId}".`);
  const $tables = tablesContext(game, lib);
  const $options = obj(lib?.options);
  const before = deriveCustom(dataIn ?? {}, lib);
  const scope = { ...before, data: before, args: obj(args), $tables, $options };
  if (act.when && !toBool(evalExpr(act.when, scope))) {
    throw new Error(text(act.whenError) || `Cannot use ${text(act.label) || actionId} right now.`);
  }
  const next = structuredClone(dataIn ?? {});
  let mutated = false;
  for (const step of list(act.set)) {
    if (!step?.path || step.expr === undefined) continue;
    const stepScope = { ...next, data: next, before, args: obj(args), $tables, $options };
    if (step.when && !toBool(evalExpr(step.when, stepScope))) continue;
    setPath(next, String(step.path), evalExpr(step.expr, stepScope));
    mutated = true;
  }
  const derived = mutated ? deriveCustom(next, lib) : before;
  const afterScope = { ...derived, data: derived, before, args: obj(args), $tables, $options };
  const message = act.say ? interpolate(String(act.say), afterScope) : "";
  const effect = act.effect && typeof act.effect === "object" && act.effect.label
    ? {
        label: interpolate(String(act.effect.label), afterScope),
        duration: Math.max(0, Math.round(toNum(act.effect.duration, 0))),
        ...(act.effect.gmOnly ? { gmOnly: true } : {}),
      }
    : null;
  const roll = act.roll && typeof act.roll === "object" ? structuredClone(act.roll) : null;
  return { action: act, data: derived, mutated, message, effect, roll };
}
