const path = require("path");
const { pathToFileURL } = require("url");

// Host side of the games defined by their books (shared/packgame, docs/pack-games.md): characters built by the
// wizard, checks and saves rolled in front of the table, level ups and the sheet's edits, for any such game. The game
// is the registered manifest's definition; its numbers are the campaign's records (classes, items) and the active
// books' tables. A character of one has data.ruleset = the game's id ("packbecmi").

let loaded = null;
let loadedCustom = null;
let loadedExpr = null;
const rulesPg = () => (loaded ??= import(pathToFileURL(path.join(__dirname, "..", "shared", "packgame", "rules.mjs")).href));
const customPg = () => (loadedCustom ??= import(pathToFileURL(path.join(__dirname, "..", "shared", "packgame", "custom.mjs")).href));
const exprPg = () => (loadedExpr ??= import(pathToFileURL(path.join(__dirname, "..", "shared", "packgame", "expr.mjs")).href));
const investigator = () => require("../shared/packgame/investigator.mjs");
const registry = () => require("../shared/rulesets/registry.mjs");

// The game of a campaign (by its name) or of a record (by its data.ruleset), when it is a pack's.
const gameNamed = (name) => registry().rulesetNamed(String(name ?? ""))?.packGame ?? null;
const gameOf = (record) => {
  const id = String(record?.data?.ruleset ?? "");
  return id.startsWith("pack") ? (registry().packGames().find((game) => game.id === id) ?? null) : null;
};
const isPgRuleset = (name) => Boolean(gameNamed(name));
const isPg = (record) => Boolean(gameOf(record));

// What the rules read: the game, its classes and items (the campaign's records from the active books), the books' tables, and active house-rule options.
function libOf(table, game) {
  const options = {};
  if (Array.isArray(game?.settings) && table?.houseRule) {
    for (const item of game.settings) {
      if (item?.key) options[item.key] = table.houseRule(item.key);
    }
  }
  return {
    game,
    options,
    classes: table.records.list({ type: game.classType || "class" }),
    ...(game.profile === "investigator" ? { skills: table.records.list({ type: "skill" }) } : {}),
    ...(game.profile === "custom" ? { records: table.records.list() } : {}),
    items: table.records.list({ type: "item" }),
    tables: (() => {
      try {
        return table.bookTables?.() ?? [];
      } catch {
        return [];
      }
    })(),
  };
}

async function buildPg(table, game, spec, owner, seat) {
  const rules = await rulesPg();
  const lib = libOf(table, game);
  if (game.profile === "custom") {
    const custom = await customPg();
    let built;
    if (spec?.pregen) {
      const wanted = String(spec.pregen).toLowerCase();
      const pregenTypes = ["pregencharsheet", "pregen", "archetype", "charactertemplate"];
      let sample = null;
      for (const ptype of pregenTypes) {
        sample = table.records
          .list({ type: ptype })
          .find((item) => item.id.toLowerCase() === wanted || String(item.data?.fgPath ?? "").toLowerCase() === wanted || String(item.name).toLowerCase() === wanted);
        if (sample) break;
      }
      if (!sample) throw new Error(`No sample character ${spec.pregen} in the active books.`);
      built = custom.fromPregenCustom(sample, String(spec.name ?? "").trim() || sample.name, lib);
    } else {
      const roll = (formula, label) => table.roll(formula, `${spec?.name || "New character"}: ${label}`, owner || "GM").total;
      built = custom.buildCustomCharacter(spec ?? {}, lib, roll);
    }
    const data = require("./characterArt.cjs").withArt(built.data, { ...spec, race: built.data.ancestry || built.data.race || built.data.origin || built.data.className, class: built.data.framework || built.data.className || built.data.career || "" }, table.art);
    const released = Boolean(spec?.released) && !owner;
    const record = table.records.create({ type: "character", name: built.name, owner: owner ?? "", visibility: owner ? "owner" : released ? "all" : "gm", data }, seat ?? table.seat);
    return { record, problems: built.problems ?? [] };
  }
  if (game.profile === "investigator") {
    let built;
    if (spec?.pregen) {
      const wanted = String(spec.pregen).toLowerCase();
      const sample = table.records.list({ type: "pregencharsheet" }).find(({ id, name }) => id.toLowerCase() === wanted || name.toLowerCase() === wanted);
      if (!sample) throw new Error(`No sample investigator ${spec.pregen} in the active books.`);
      const name = String(spec.name ?? "").trim() || sample.name;
      built = { name, data: rules.derive({ ...sample.data, name }, lib) };
    } else {
      const roll = (formula, label) => table.roll(formula, `${spec.name || "New investigator"}: ${label}`, owner || "GM").total;
      built = investigator().buildInvestigator(spec, lib, roll);
    }
    const record = table.records.create({ type: "character", name: built.name, owner: owner ?? "", visibility: owner ? "owner" : "gm", data: built.data }, seat ?? table.seat);
    return { record, problems: [] };
  }
  if (!lib.classes.length) throw new Error(`No classes in this campaign: make the ${game.name} rules book active (Modules).`);
  // The first hit die, rolled by the host when the wizard did not.
  // A book's sample character, as the book made it (the wizard's first step, kraken_build_character { pregen }).
  if (spec?.pregen) {
    const wanted = String(spec.pregen).toLowerCase();
    const pregen = table.records
      .list({ type: "pregencharsheet" })
      .find((item) => item.id.toLowerCase() === wanted || String(item.data?.fgPath ?? "").toLowerCase() === wanted || String(item.name).toLowerCase() === wanted);
    if (!pregen) throw new Error(`No sample character ${spec.pregen} in the active books.`);
    const taken = rules.fromPregen({ ...pregen, data: { ...pregen.data, name: String(spec.name ?? "").trim() || pregen.name } }, lib);
    const pic = pregen.data?.portrait || pregen.data?.picture || "";
    if (typeof pic === "string" && pic) {
      const fullPic = !pic.includes("@") && !pic.startsWith("characters/") && !pic.startsWith("kraken-games/") && pregen.source ? `${pic}@${pregen.source}` : pic;
      if (!taken.data.portrait) taken.data.portrait = fullPic;
      if (!taken.data.token) taken.data.token = fullPic;
    }
    const data = require("./characterArt.cjs").withArt(taken.data, { ...spec, race: taken.data.race || taken.data.className, class: taken.data.className }, table.art);
    const released = Boolean(spec.released) && !owner;
    const record = table.records.create({ type: "character", name: taken.name, owner: owner ?? "", visibility: owner ? "owner" : released ? "all" : "gm", data }, seat ?? table.seat);
    return { record, problems: taken.problems };
  }
  const cls = rules.classOf(lib, spec?.class);
  // No die when the game's hit points are fixed from the first level (an Immortal's: the class's table).
  const hpRoll = Number.isFinite(Number(spec?.hpRoll)) ? Number(spec.hpRoll) : game.hitPoints.abilityTo < 1 ? 1 : table.roll(`1d${rules.hitDie(cls)}`, `${spec?.name || "New character"}: hit points (${cls?.name ?? "class"})`, owner || "GM")?.total;
  const built = rules.buildFromSpec({ ...(spec ?? {}), hpRoll }, lib);
  // The books' rules hold (a class's minimum scores, the money): the GM may force it.
  if (built.problems.length && !spec?.force) throw new Error(built.problems.join(" "));
  const data = require("./characterArt.cjs").withArt(built.data, { ...spec, race: built.data.race || built.data.className, class: built.data.className }, table.art);
  const record = table.records.create({ type: "character", name: built.name, owner: owner ?? "", visibility: owner ? "owner" : "gm", data }, seat ?? table.seat);
  return { record, problems: built.problems };
}

// A test in front of the table: a save (at or above, the game's naturals), an ability check, a skill, loyalty.
function rollInvestigator(table, { score, label, dc, bonus = 0, advantage, from, secret = false, target }) {
  const { percentileResult, percentileWithDice, thresholds } = investigator();
  const difficulty = Number(dc) === 2 ? "hard" : Number(dc) === 3 ? "extreme" : "regular";
  const dice = Math.max(-2, Math.min(2, Math.round(Number(bonus) || 0) + (advantage === "advantage" || advantage === "boon" ? 1 : advantage === "disadvantage" || advantage === "bane" ? -1 : 0)));
  const roll = table.act(dice ? `${2 + Math.abs(dice)}d10` : "1d100", "check", "", { under: true });
  if (dice) {
    const [units, ...tens] = roll.terms[0].rolls.map((value) => value % 10);
    roll.total = percentileWithDice(units, tens, dice);
  }
  const result = percentileResult(score, roll.total);
  const threshold = thresholds(score)[difficulty];
  const success = result === "critical" || (result !== "fumble" && roll.total <= threshold);
  table.postRoll(roll, `${label} [${difficulty.toUpperCase()} ${threshold}%] [${result.toUpperCase()} ${roll.total}]${target ? ` -> [at ${target}]` : ""}`, from, secret, { result: result.toUpperCase(), against: threshold, ...(target ? { target } : {}) });
  return { total: roll.total, target: threshold, success, result };
}

async function checkPg(table, record, { kind = "check", attribute, skill, bonus = 0, label, dc, advantage } = {}, from) {
  const game = gameOf(record);
  if (!game) throw new Error("Not a game defined by its books.");
  const rules = await rulesPg();
  const data = rules.derive(record.data, libOf(table, game));
  const which = kind === "skill" ? skill : String(attribute ?? "").toLowerCase();
  if (game.profile === "custom") {
    const custom = await customPg();
    const lib = libOf(table, game);
    const eff = table.combat?.rollModifiers?.(record.id, kind, which) ?? { bonus: 0, dice: "", advantage: false, disadvantage: false };
    const effAdv = eff.advantage === eff.disadvantage ? "" : eff.advantage ? "advantage" : "disadvantage";
    const resolvedAdv = advantage || effAdv;
    const plan = custom.planCustomRoll(data, kind, { kind, attribute, skill, key: which, bonus: (Number(bonus) || 0) + (eff.bonus || 0), label, dc, advantage: resolvedAdv }, game, { $options: lib.options });
    const formula = eff.dice ? `${plan.formula}${eff.dice}` : plan.formula;
    const rolled = table.act(formula, kind === "save" ? "save" : "check", "", { under: plan.mode === "roll-under" });
    const out = custom.resolveCustomRoll(plan, rolled);
    const words = `${label ? `${label} ` : ""}${out.summary}`;
    table.postRoll(rolled, words, from || record.name, false, {
      by: record.name,
      result: out.verdict,
      outcomeLabel: out.outcomeLabel,
      outcomeTone: out.outcomeTone,
      ...(out.displayTotal !== undefined ? { displayTotal: out.displayTotal } : {}),
      ...(out.diceBadges?.length ? { diceBadges: out.diceBadges } : {}),
      ...(out.target !== undefined ? { against: out.target } : {}),
    });
    return { total: out.total, target: out.target, success: out.success, margin: out.margin, verdict: out.verdict, successes: out.successes, outcomeTone: out.outcomeTone, diceBadges: out.diceBadges };
  }
  if (game.profile === "investigator") {
    const test = investigator().investigatorTest(data, kind, which);
    return rollInvestigator(table, { ...test, label: label ? `${label} ${test.label}` : test.label, dc, bonus, advantage, from: from || record.name });
  }
  const test = rules.testOf(data, kind, which, game);
  const mod = Math.round(Number(bonus) || 0);
  const formula = `${test.die}${mod ? (test.high ? rules.signed(mod) : mod > 0 ? `-${mod}` : `+${-mod}`) : ""}`;
  const rolled = table.act(formula, kind === "save" ? "save" : "check", "", { under: !test.high });
  const die = rolled.terms?.[0]?.rolls?.[0];
  let success = test.high ? rolled.total >= test.target : rolled.total <= test.target;
  const natural = kind === "save" && (die === game.save.naturalFail || die === game.save.naturalPass);
  if (kind === "save" && die === game.save.naturalFail) success = false;
  if (kind === "save" && die === game.save.naturalPass) success = true;
  const words = `${label ? `${label} ` : ""}${test.label} [${test.high ? "NEEDS" : "UNDER"} ${test.target}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} ${test.high ? "vs" : "under"} ${test.target}]${natural ? ` [NATURAL ${die}]` : ""}`;
  table.postRoll(rolled, words, from || record.name, false, { by: record.name, result: success ? "SUCCESS" : "FAILURE", against: test.target });
  return { total: rolled.total, target: test.target, success };
}

async function levelUpPg(table, record, from) {
  const game = gameOf(record);
  const lib = libOf(table, game);
  if (game.profile === "custom") {
    const custom = await customPg();
    const rollFn = (formula, label) => table.roll(formula, `${record.name}: ${label}`, from || record.name).total;
    const { data: next, gain, level, message } = custom.levelUpCustom(record.data, lib, rollFn);
    const updated = table.records.update(record.id, { data: next }, table.seat, { replace: true });
    table.say(`[LEVEL UP] ${record.name}: ${message}`, from || record.name);
    return { record: updated, gain, level };
  }
  const rules = await rulesPg();
  const data = rules.derive(record.data, lib);
  const die = rules.levelUpDie(data, lib);
  const roll = die ? table.roll(`1d${die}`, `${record.name}: ${data.className} ${data.level + 1} hit points`, from || record.name) : null;
  const { data: next, gain } = rules.levelUp(data, roll?.total, lib);
  const updated = table.records.update(record.id, { data: next }, table.seat, { replace: true });
  table.say(`[LEVEL UP] ${record.name} is now a level ${next.level} ${next.className}${next.leveltitle ? ` (${next.leveltitle})` : ""}: +${gain} hit points (${next.hp.total})${game.attack.by === "thac0" ? `, THAC0 ${next.thac0}` : ""}.${next.spellcasting ? ` Spells a day: ${next.spellcasting.perday.filter(Boolean).join("/")}.` : ""}`, from || record.name);
  return { record: updated, gain, level: next.level };
}

// What the sheet may change (the game's manifest's edit globs), then every number worked out again.
const { editPaths } = require("../shared/rulesets/edit.mjs");
const { setPath } = require("./sheetEdit.cjs");
const listOf = (value) => (Array.isArray(value) ? value : String(value ?? "").split(/\n|,/)).map((item) => String(item).trim()).filter(Boolean).slice(0, 200);
async function editPg(table, record, changes, seat) {
  if (seat.role !== "dm" && record.owner !== seat.name) throw new Error("You can only change your own character.");
  if (!Array.isArray(changes) || changes.length === 0) throw new Error("What changes?");
  const game = gameOf(record);
  const manifest = registry().rulesetOfRecord(record.data.ruleset);
  const paths = editPaths(manifest.edit);
  const rules = await rulesPg();
  const data = structuredClone(record.data);
  let name = record.name;
  for (const change of changes.slice(0, 50)) {
    const key = String(change?.path ?? "");
    const value = change?.value;
    if (key === "name") name = String(value ?? "").trim().slice(0, 120) || record.name;
    else if (paths.text.some((pattern) => pattern.test(key))) setPath(data, key, String(value ?? "").slice(0, 8000));
    else if (paths.string.some((pattern) => pattern.test(key))) setPath(data, key, String(value ?? "").slice(0, 120));
    else if (paths.list.some((pattern) => pattern.test(key))) setPath(data, key, listOf(value));
    else if (paths.number.some((pattern) => pattern.test(key))) {
      const n = Number(value);
      if (!Number.isFinite(n) || Math.abs(n) > 1e7) throw new Error(`${key} needs a number.`);
      if (game.profile === "investigator" && key.startsWith("skills.") && !Object.hasOwn(data.skills ?? {}, key.split(".")[1])) {
        throw new Error("Choose a skill already on the investigator sheet.");
      }
      const dollars = game.profile === "investigator" && (key === "cash" || key === "assets");
      if (dollars) data[`${key}Override`] = Math.round(n * 100) / 100;
      else setPath(data, key, /(^spellcasting|^hp\.wounds|amount$|count$)/.test(key) ? Math.max(0, Math.round(n)) : game.profile === "custom" && !Number.isInteger(n) ? Math.round(n * 100) / 100 : Math.round(n));
    } else if (paths.remove.some((pattern) => pattern.test(key)) && value === null) {
      const parts = key.split(".");
      if (parts.length === 2) delete data[parts[0]]?.[parts[1]];
      else {
        let node = data;
        for (const p of parts.slice(0, -1)) node = node?.[p];
        if (node && typeof node === "object") delete node[parts.at(-1)];
      }
    } else if (game.profile === "custom" && key === "advanceHistory" && Array.isArray(value)) {
      data.advanceHistory = value.slice(0, 100).map((entry) => ({
        advance: Math.max(0, Math.round(Number(entry?.advance) || 0)),
        rank: String(entry?.rank ?? "").slice(0, 40),
        kind: String(entry?.kind ?? "").slice(0, 40),
        summary: String(entry?.summary ?? "").slice(0, 240),
      }));
    } else if (game.profile === "custom" && (key === "edges" || key === "hindrances" || key === "powers" || key === "cyberware") && value && typeof value === "object" && !Array.isArray(value)) {
      data[key] = structuredClone(value);
    } else throw new Error(`The sheet cannot change ${key}.`);
  }
  return table.records.update(record.id, { name, data: rules.derive(data, libOf(table, game)) }, table.seat, { replace: true });
}

// Declarative pack action (game.actions.sheetActions): mutates character paths, posts chat,
// optionally rolls a check or applies an effect, all governed by game.json with zero engine edits.
async function packActionPg(table, record, actionId, args = {}, seat = null, from = "") {
  const game = record ? gameOf(record) : gameNamed(table.ruleset?.());
  if (!game || game.profile !== "custom") throw new Error("Pack actions are only supported for custom ruleset packs.");
  const activeSeat = seat ?? table.seat;
  if (record && activeSeat.role !== "dm" && record.owner !== activeSeat.name) {
    throw new Error("You can only run actions on your own character.");
  }
  const custom = await customPg();
  const expr = await exprPg();
  const lib = libOf(table, game);
  const def = (game.actions?.sheetActions ?? []).find((item) => String(item?.id ?? "") === String(actionId ?? ""));
  if (!def) throw new Error(`${game.name} has no pack action "${actionId}".`);
  if (def.gmOnly && activeSeat.role !== "dm") throw new Error("Only the GM can use that action.");
  const res = custom.runCustomAction(record ? record.data : {}, actionId, args, lib);
  let updated = record;
  if (record && res.mutated) {
    updated = table.records.update(record.id, { data: res.data }, table.seat, { replace: true });
  }
  const who = from || record?.name || (activeSeat.role === "dm" ? game.gm || "GM" : activeSeat.name);
  let rollOut = null;
  if (res.roll) {
    if (res.roll.kind && updated) {
      rollOut = await checkPg(table, updated, {
        kind: String(res.roll.kind),
        attribute: res.roll.attribute ?? args?.attribute,
        skill: res.roll.skill ?? args?.skill,
        bonus: res.roll.bonus ?? args?.bonus ?? 0,
        label: res.roll.label ? expr.interpolate(String(res.roll.label), { ...res.data, data: res.data, args }) : undefined,
        dc: res.roll.dc ?? args?.dc,
        advantage: res.roll.advantage ?? args?.advantage,
      }, who);
    } else if (res.roll.formula) {
      const formula = expr.interpolate(String(res.roll.formula), { ...res.data, data: res.data, args }).replace(/\s+/g, "");
      const label = res.roll.label ? expr.interpolate(String(res.roll.label), { ...res.data, data: res.data, args }) : (def.label || actionId);
      rollOut = table.roll(formula, label, who, Boolean(def.secret));
    }
  }
  if (res.effect && updated) {
    const entry = table.combat?.entries?.().find((item) => item.recordId === updated.id);
    if (entry) {
      table.combat.putOn(entry.id, { label: res.effect.label, duration: res.effect.duration, gmOnly: Boolean(res.effect.gmOnly), source: who });
    } else if (table.effects?.apply) {
      try {
        table.effects.apply({ to: { recordId: updated.id }, effect: res.effect }, table.seat);
      } catch {
        /* character may not be on map or tracker yet */
      }
    }
  }
  if (res.message) table.say(res.message, who, Boolean(def.secret));
  return {
    action: actionId,
    ...(updated ? { recordId: updated.id } : {}),
    ...(res.message ? { message: res.message } : {}),
    ...(rollOut ? { roll: rollOut } : {}),
    ...(res.effect ? { effect: res.effect.label } : {}),
  };
}

// The hooks of every game defined by its books (electron/rulesetHooks.cjs, docs/core-ui-design.md 4.7): its definition decides.
const hooks = {
  party: {
    xpDisabled(name) {
      const game = gameNamed(name);
      if (game?.profile === "custom" && game.party?.xp === "none") return game.name + " does not use experience points.";
    },
    async xpShare(table, member) {
      const rules = await rulesPg();
      const game = gameOf(member);
      const lib = libOf(table, game);
      const cls = game.profile === "custom" ? null : rules.classOf(lib, member.data?.className ?? member.data?.class);
      const bonus = cls ? rules.xpBonusOf(cls, member.data) : Number(member.data?.xpbonus) || 0;
      return { bonus, derive: (data) => rules.derive(data, lib) };
    },
    async inventory(table, member) {
      const rules = await rulesPg();
      const lib = libOf(table, gameOf(member) ?? gameNamed(table?.ruleset?.()));
      return (data) => rules.derive(data, lib);
    },
    summary(data) {
      const game = gameOf({ data });
      if (!game || game.profile !== "custom") return {};
      const { evalExpr, getPath } = require("../shared/packgame/expr.mjs");
      const ctx = { ...data, data, $tables: game.lookupTables ?? {} };
      const hc = game.combat?.health ?? {};
      let hp = Number(data.hp?.total) || 0;
      let wounds = Number(data.hp?.wounds) || 0;
      if (hc.damageMode === "pool-cascade" && hc.cascadePaths?.length && hc.maxPaths?.length === hc.cascadePaths.length) {
        hp = hc.maxPaths.reduce((s, p) => s + Math.max(0, Number(getPath(data, p)) || 0), 0);
        const cur = hc.cascadePaths.reduce((s, p) => s + Math.max(0, Number(getPath(data, p)) || 0), 0);
        wounds = Math.max(0, hp - cur);
      } else {
        const evalMax = Number(evalExpr(hc.max ?? "hp.total", ctx));
        if (Number.isFinite(evalMax) && evalMax > 0) hp = Math.round(evalMax);
        if (hc.current) {
          const cur = Number(evalExpr(hc.current, ctx));
          if (Number.isFinite(cur)) wounds = Math.max(0, hp - Math.round(cur));
        } else if (hc.woundsPath) {
          const w = Number(getPath(data, hc.woundsPath));
          if (Number.isFinite(w)) wounds = Math.max(0, Math.round(w));
        }
      }
      const acEval = Number(evalExpr(hc.armor ?? "ac.total", ctx));
      const ac = Number.isFinite(acEval) ? Math.round(acEval) : Number(data.ac?.total) || 0;
      const out = { hp, wounds, ac };
      if (Array.isArray(game.abilities) && game.abilities.length) {
        const stats = data.abilities ?? data.attributes ?? {};
        const ab = game.abilities
          .map((row) => {
            const slot = stats[row.key];
            if (!slot || typeof slot !== "object") return null;
            const score = Number(slot.score ?? slot.value ?? slot.die ?? slot.rating);
            if (!Number.isFinite(score) || score <= 0) return null;
            const bonus = Number(slot.bonus ?? slot.mod ?? 0);
            return { key: row.short || row.key.slice(0, 3).toUpperCase(), score, bonus: Number.isFinite(bonus) ? bonus : 0 };
          })
          .filter(Boolean);
        if (ab.length) out.abilities = ab;
      }
      if (Array.isArray(game.party?.columns) && game.party.columns.length) {
        out.customCols = game.party.columns.map((col) => {
          const val = evalExpr(col.expr, { ...ctx, hp, wounds, current: hp - wounds, ac });
          return {
            label: String(col.label ?? ""),
            value: val === undefined || val === null ? "" : String(val),
            ...(col.color ? { color: String(col.color) } : {}),
          };
        });
      }
      return out;
    },
  },
  character: {
    // Manual creation applies the game's defaults and derived fields without
    // running the wizard's choices, random rolls or starting grants.
    blank(name, table) {
      const game = gameNamed(name);
      if (game?.profile !== "custom" || !game.blank) throw new Error("This game has no blank sheet.");
      const lib = table?.records?.list ? libOf(table, game) : { game };
      return require("../shared/packgame/custom.mjs").deriveCustom({}, lib);
    },
    async build(table, spec, owner, seat) {
      const definition = gameNamed(table.ruleset());
      return { ...await buildPg(table, definition, spec, owner, seat), definition };
    },
    announce({ record, definition }) {
      const tag = record.data.className ? `${record.data.className}${record.data.level ? ` ${record.data.level}` : ""}` : definition.name;
      return `Created ${record.name}: ${tag}.`;
    },
    details({ record, definition }) {
      if (definition.profile === "custom") {
        return { name: record.name, ruleset: definition.name, data: record.data };
      }
      if (definition.profile === "investigator") {
        const { occupation, age, era, hp, sanity, luck, magic, move, build, damageBonus, occupationPoints, interests } = record.data;
        return { occupation, age, era, hp: hp.total, sanity, luck, magic: magic.total, move, build, damageBonus, occupationPoints, interests };
      }
      return { class: record.data.className, level: record.data.level, hp: record.data.hp.total, ac: record.data.ac.total, thac0: record.data.thac0, saves: Object.fromEntries(Object.entries(record.data.saves).map(([key, save]) => [key, save.total])), gear: Object.values(record.data.inventorylist ?? {}).map((item) => item.name) };
    },
    derive: async (data, table, record) => (await rulesPg()).derive(data, libOf(table, gameOf(record ?? { data }) ?? gameNamed(table?.ruleset?.()))),
    refreshed: (data) => ({ level: data.level, hp: data.hp?.total ?? data.hp, ac: data.ac?.total ?? data.ac }),
    gmForceOnly: true,
  },
  isRecord: isPg,
  isCampaign: isPgRuleset,
  combat: {
    readsSpellText: (actions) => actions?.spells === "text",
    create: (services) => require("./combat/oldSchool.cjs").create(services, { gameNamed, libOf, rollInvestigator }),
    // Dead at its definition's number (0 for the old games; an investigator at -1; custom from combat.health).
    thresholds(linked, vitals, name) {
      const game = gameNamed(name);
      if (game.profile === "custom") return { dead: game.combat.health.deadAt, dying: game.combat.health.dyingAt };
      if (game.profile === "investigator") return { dead: -1, dying: 0 };
      return { dead: game.hitPoints.deadAt, dying: game.hitPoints.deadAt };
    },
  },
  // Its saves, ability checks, skills and loyalty, by its definition.
  check: (table, record, ask, from) => checkPg(table, record, { kind: ask.kind, attribute: ask.attribute, skill: ask.skill, bonus: ask.bonus, label: ask.label, dc: ask.dc, advantage: ask.advantage }, from),
  levelUp: (table, record, { from }) => levelUpPg(table, record, from),
  edit: editPg,
  async drop(table, record, source, from) {
    const who = from || record.name;
    // An item is carried (a weapon or armor ready), a spell goes into the spellbook (an arcane caster's) or the prepared list.
    const game = gameOf(record);
    if (game?.profile === "custom") {
      const custom = await customPg();
      const { data: next, summary } = custom.applyCustomDrop(record.data, source, libOf(table, game));
      const updated = table.records.update(record.id, { data: next }, table.seat, { replace: true });
      table.say(`${record.name}: ${summary}`, who, record.visibility === "gm");
      return { record: updated, added: source.type, summary };
    }
    const rules = await rulesPg();
    const data = structuredClone(record.data);
    let summary;
    if (source.type === "spell") {
      const key = data.spellcasting?.kind === "arcane" ? "spellbook" : "prepared";
      data[key] = [...new Set([...(Array.isArray(data[key]) ? data[key] : []), source.name])];
      summary = `${record.name} ${key === "spellbook" ? "writes" : "prepares"} ${source.name}.`;
    } else if (source.type === "item") {
      const list = (data.inventorylist = data.inventorylist ?? {});
      let next = Object.keys(list).length + 1;
      while (list[`id-${String(next).padStart(5, "0")}`]) next += 1;
      const { fgPath: _path, ...copy } = source.data ?? {};
      list[`id-${String(next).padStart(5, "0")}`] = { ...copy, name: source.name, count: 1, carried: rules.isWeapon(copy) || rules.isArmor(copy) || rules.isShield(copy) ? 2 : 1 };
      summary = `${record.name} gets ${source.name}.`;
    } else throw new Error(`A ${game?.name ?? "character"} sheet takes items and spells.`);
    const updated = table.records.update(record.id, { data: rules.derive(data, libOf(table, game)) }, table.seat, { replace: true });
    table.say(summary, who, record.visibility === "gm");
    return { record: updated, added: source.type, summary };
  },
};

module.exports = { hooks, rulesPg, customPg, exprPg, libOf, gameNamed, gameOf, isPg, isPgRuleset, buildPg, checkPg, levelUpPg, editPg, packActionPg, rollInvestigator };
