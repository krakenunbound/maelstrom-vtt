// Combat rules for Basic Fantasy and book-defined games.
function create(services, packHelpers) {
  const {
    SHORT_TYPE, applyWounds, canFumbleSwing, changed, drawCard, effectAppliesTo, effectBonus, effectiveAc, effectDice, find, hasCondition, health, landOn, livePartsOf, mustGM,
    natural, newCard, num, options, publish, putEffect, record, resolveModuleKrit, rulesetActions, sayTurning, signedNum,
    spellResistance, spending, state, table, targetsOf, vitals,
  } = services;
  const gameFor = typeof packHelpers === "function" ? packHelpers : packHelpers?.gameNamed;
  const libOf = typeof packHelpers === "object" ? packHelpers?.libOf : null;
  const rollInvestigator = typeof packHelpers === "object" ? packHelpers?.rollInvestigator : null;

  const rbf = require("../../shared/bfrpg/rules.mjs");

  const rpg = require("../../shared/packgame/rules.mjs");

  const rpgCustom = require("../../shared/packgame/custom.mjs");

  const rpgExpr = require("../../shared/packgame/expr.mjs");

  const pgGame = () => gameFor?.(table().ruleset?.());
  const pg = () => Boolean(pgGame());
  const investigator = () => pgGame()?.profile === "investigator";
  const customPg = () => pgGame()?.profile === "custom";

  const ob = () => {
    const game = pgGame();
    if (!game) return rbf;
    const lib = libOf(table(), game);
    return {
      derive: (data) => rpg.derive(data, lib),
      npcStats: (data) => rpg.npcStats(data, lib),
      saveKey: (key) => rpg.saveKey(game, key),
      SAVE_NAMES: Object.fromEntries((game.saves ?? game.combat?.saves ?? []).map((row) => [row.key, row.label])),
      savesFor: () => game.normalMan?.saves ?? {},
    };
  };

  // --- Basic Fantasy ---------------------------------------------------------
  // A creature's attacks: a character's ready weapons (its sheet's: the attack
  // bonus + Strength or Dexterity, the weapon's dice + Strength), or a
  // monster's (its block's attacks: claw, claw, bite, each at the attack
  // bonus for its hit dice), by their place in the list or by name.
  function weaponBf(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const data = ob().derive(linked.data);
      const attack = data.attacks?.[key] ?? Object.values(data.attacks ?? {}).find((item) => item.item === key || item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon: ready one on the sheet's Inventory.");
      const swing = { name: attack.name, bonus: attack.bonus, damage: attack.damage, type: attack.type === "missile" ? "ranged" : "melee", ...(attack.thac0 !== undefined ? { thac0: attack.thac0 } : {}) };
      return { actor: linked.name, name: attack.name, type: swing.type, swing, swings: [swing], damage: attack.damage, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const stats = ob().npcStats(record(entry)?.data ?? {});
    const attacks = record(entry) ? stats.attacks : [{ name: "Attack", bonus: num(entry.ab, 1), damage: "1d6" }];
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    const swingOf = (item) => ({ name: item.name, bonus: item.bonus, damage: item.damage, type: "melee", npc: true, ...(item.thac0 !== undefined ? { thac0: item.thac0 } : {}) });
    return { actor: entry.name, name: attack.name, type: "melee", swing: swingOf(attack), swings: attacks.filter((item) => item.damage).map(swingOf), damage: attack.damage, entry };
  }

  function weaponInvestigator(who, key, seat) {
    const entry = who.recordId ? state.entries.find((row) => row.recordId === who.recordId) ?? null : find(who.entryId);
    const linked = who.recordId ? table().records.get(who.recordId) : record(entry);
    if (!linked) throw new Error("There is no investigator or NPC record for this attack.");
    if (who.recordId && seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your investigator.");
    if (!who.recordId) mustGM(seat);
    const data = linked.type === "character" ? ob().derive(linked.data) : linked.data;
    const attacks = data.attacks ?? {};
    const swing = attacks[key] ?? Object.values(attacks)[Number(key)] ?? Object.values(attacks).find((attack) => String(attack.name).toLowerCase() === String(key).toLowerCase());
    if (!swing) throw new Error("No such investigator attack.");
    const damageBonus = data.damageBonus ?? "0";
    return { actor: linked.name, name: swing.name, record: linked, entry, swing, damage: swing.damage, damageBonus };
  }

  function attackInvestigator(plan, from, { difficulty, bonusDice } = {}) {
    mustAct(plan.entry);
    const targets = targetsOf(plan.entry);
    if (plan.entry) plan.entry.hitOn = targets.length ? {} : null;
    const results = (targets.length ? targets : [null]).map((target) => {
      const outcome = rollInvestigator(table(), { score: num(plan.swing.chance, 0), label: `[ATTACK] ${plan.name}`, dc: difficulty, bonus: bonusDice, from, secret: Boolean(target?.hidden), target: target?.name });
      const malfunction = plan.swing.malfunction && outcome.total >= Number(plan.swing.malfunction);
      if (malfunction) table().say(`[MALFUNCTION] ${plan.name}`, from, Boolean(target?.hidden));
      const hit = outcome.success && !malfunction;
      if (target) plan.entry.hitOn[target.id] = hit ? { weapon: plan.name, result: outcome.result, difficulty } : "miss";
      return { ...outcome, hit: target ? hit : null, malfunction: Boolean(malfunction), ...(target ? { opponent: target.name } : {}) };
    });
    changed();
    return results;
  }

  async function damageInvestigator(plan, from, opts) {
    mustAct(plan.entry);
    const { investigatorDamage } = require("../../shared/packgame/investigator.mjs");
    const targets = targetsOf(plan.entry);
    const marks = plan.entry?.hitOn;
    const rolls = [];
    for (const target of targets.length ? targets : [null]) {
      const mark = target ? marks?.[target.id] : null;
      if ((target && marks && !mark) || mark === "miss" || (mark && mark.weapon !== plan.name)) continue;
      const extreme = mark?.result === "critical" || (mark?.result === "extreme" && !(plan.swing.impales && Number(mark.difficulty) === 3));
      const formula = investigatorDamage(plan.damage, plan.damageBonus, extreme, plan.swing.impales,
        (dice) => table().roll(dice, `[DAMAGE BONUS] ${plan.name} (halve the result)`, from, Boolean(target?.hidden)).total);
      if (!formula) throw new Error(`Resolve the printed damage for ${plan.name}: ${plan.damage}.`);
      const roll = table().roll(formula, `[DAMAGE] ${plan.name}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden));
      const armor = target ? num(record(target)?.data?.armor, 0) : 0;
      const amount = Math.max(0, Math.floor(roll.total) - armor);
      if (target && amount) await applyWounds(target, amount, `[DAMAGE] ${plan.name}`, opts);
      rolls.push({ target: target?.name ?? null, amount });
    }
    if (plan.entry) {
      plan.entry.hitOn = null;
      if (table().options?.().clearTargets === "action") plan.entry.targets = [];
    }
    changed();
    return { total: rolls.reduce((sum, roll) => sum + roll.amount, 0), rolls };
  }
  // Universal custom ruleset pack combat (profile: "custom", shared/packgame/custom.mjs).
  function weaponCustom(who, key, seat) {
    const game = pgGame();
    const entry = who.entryId ? find(who.entryId) : state.entries.find((item) => item.recordId === who.recordId) ?? null;
    const linked = who.recordId ? table().records.get(who.recordId) : entry ? record(entry) : null;
    if (!linked) throw new Error("There is no character or NPC record for this attack.");
    if (who.recordId && seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
    const data = linked.type === "character" ? ob().derive(linked.data) : linked.data;
    const list = linked.type === "character" ? rpgExpr.getPath(data, game.combat.attack.attacksPath) ?? {} : ob().npcStats(data).attacks;
    const entries = Array.isArray(list) ? list.map((a, i) => [String(i), a]) : Object.entries(list ?? {});
    const found = entries.find(([k, a]) => k === String(key) || String(a?.name ?? "").toLowerCase() === String(key ?? "").toLowerCase())?.[1] ?? entries[Number(key)]?.[1];
    if (!found) throw new Error(`No such attack "${key}".`);
    return { actor: linked.name, name: String(found.name ?? "Attack"), type: String(found.type ?? "melee"), swing: found, damage: String(found.damage ?? "1d6"), damageBonus: num(found.damageBonus, 0), entry, record: linked };
  }
  function hasAttackTag(entry, tag, against) {
    return (entry?.effects ?? []).some(
      (effect) =>
        effectAppliesTo(effect, against) &&
        livePartsOf(effect).some((part) => new RegExp(`^\\s*${tag}(?:\\s*:\\s*.*)?$`, "i").test(part)),
    );
  }
  async function attackCustom(plan, from, attackOptions = {}, opts = {}) {
    mustAct(plan.entry);
    const game = pgGame();
    const lib = libOf(table(), game);
    const atkCfg = game.combat.attack;
    const targets = targetsOf(plan.entry);
    const actorData = plan.record?.type === "character" ? ob().derive(plan.record.data) : plan.record?.data ?? {};
    if (plan.entry) plan.entry.hitOn = targets.length ? {} : null;
    const bonuses = attackOptions.full && Array.isArray(plan.swing?.bonuses) && plan.swing.bonuses.length > 1 ? plan.swing.bonuses : [plan.swing?.bonus];
    const isFull = attackOptions.full && bonuses.length > 1;
    const swings = isFull
      ? bonuses.map((bonus, idx) => ({ target: targets[0] ?? null, swing: { ...plan.swing, bonus }, index: idx }))
      : (targets.length ? targets : [null]).map((target, idx) => ({ target, swing: plan.swing, index: idx }));
    const results = [];
    for (const { target, swing, index } of swings) {
      const allowFumble = canFumbleSwing(plan.entry, index);
      const targetRec = target ? record(target) : null;
      const targetData = targetRec?.type === "character" ? ob().derive(targetRec.data) : targetRec?.data ?? {};
      const tVitals = target ? vitals(target) : { ac: 10, hp: 0, wounds: 0 };
      const tAc = target ? effectiveAc(target, plan.entry, { ranged: swing?.type === "ranged" }) : 10;
      const tArmor = targetRec?.type === "npc" ? ob().npcStats(targetRec.data).armor : tAc;
      const targetCtx = target
        ? { ...targetData, data: targetData, name: target.name, ac: tAc, armor: tArmor, hp: tVitals.hp, wounds: tVitals.wounds }
        : { data: {}, name: "", ac: 10, armor: 0, hp: 0, wounds: 0 };
      const effBonus = effectBonus(plan.entry, "ATK", target) + (target ? effectBonus(target, "GRANTATK") : 0);
      const effAdv = hasAttackTag(plan.entry, "ADVATK", target) || (target && hasAttackTag(target, "GRANTADVATK"));
      const effDis = hasAttackTag(plan.entry, "DISATK", target) || (target && hasAttackTag(target, "GRANTDISATK"));
      const resolvedAdv = attackOptions.advantage || (effAdv === effDis ? "" : effAdv ? "advantage" : "disadvantage");
      const ask = { bonus: (Number(attackOptions.bonus) || 0) + effBonus, advantage: resolvedAdv, dc: attackOptions.dc };
      const label = `${plan.name}${isFull ? ` #${index + 1}` : ""}`;
      const rollPlan = rpgCustom.planCustomRoll(actorData, "attack", ask, game, {
        rule: { ...atkCfg, tag: "ATTACK", label },
        weapon: swing,
        row: swing,
        target: targetCtx,
        $options: lib.options,
      });
      const formula = `${rollPlan.formula}${effectDice(plan.entry, "ATK", target)}`;
      const rolled = table().act(formula, "attack", "", { under: rollPlan.mode === "roll-under" });
      const out = rpgCustom.resolveCustomRoll(rollPlan, rolled);
      const natHit = Number.isFinite(atkCfg.naturalHit) && out.natural === atkCfg.naturalHit;
      const natMiss = Number.isFinite(atkCfg.naturalMiss) && out.natural === atkCfg.naturalMiss;
      const hit = natHit || (!natMiss && out.success);
      const verdict = natHit ? "CRITICAL HIT" : natMiss ? "AUTOMATIC MISS" : out.verdict;
      const words = `${out.summary}${target ? ` -> [at ${target.name}]` : ""}`;
      table().postRoll(rolled, words, from, Boolean(target?.hidden), {
        result: hit ? "HIT" : "MISS",
        by: plan.actor,
        outcomeLabel: verdict,
        outcomeTone: natHit ? "crit" : natMiss ? "fumble" : out.outcomeTone,
        ...(out.displayTotal !== undefined ? { displayTotal: out.displayTotal } : {}),
        ...(out.diceBadges?.length ? { diceBadges: out.diceBadges } : {}),
        ...(out.target !== undefined ? { against: out.target } : {}),
        ...(target ? { target: target.name } : {}),
      });
      if (target && plan.entry) {
        const entryHit = hit ? { weapon: plan.name, damage: plan.damage, margin: out.margin, critical: natHit, verdict } : "miss";
        const prev = plan.entry.hitOn[target.id];
        plan.entry.hitOn[target.id] = isFull ? [...(Array.isArray(prev) ? prev : []), entryHit] : entryHit;
      }
      const krit = natHit && target
        ? await resolveModuleKrit("crit", plan.entry, target, swing ?? plan, opts)
        : natMiss && allowFumble
          ? await resolveModuleKrit("fumble", plan.entry, target, swing ?? plan, opts)
          : null;
      results.push({ ...(target ? { target: target.name } : {}), total: out.total, targetNumber: out.target, margin: out.margin, hit: target ? hit : hit, verdict, natural: out.natural, ...(krit ? { krit } : {}) });
    }
    changed();
    return results;
  }
  // Keep the roll on the host. A later card drop can have a different defender.
  function damageForTarget(game, weapon, total, margin, $options = {}) {
    const cfg = game.combat.damage;
    const $tables = game.lookupTables ?? {};
    return (target) => {
      let amount = Math.max(cfg.minDamage, total);
      if (target && cfg.armorSubtracts) {
        const linked = record(target);
        const armor = linked?.type === "npc" ? ob().npcStats(linked.data).armor : vitals(target).ac;
        const ap = Math.max(0, num(weapon.ap, 0));
        amount = Math.max(0, total - Math.max(0, armor - ap));
      }
      if (!target || !cfg.resolve) return amount;
      // Only the selected scalar crosses from the defender's context into the action.
      let targetScale;
      if (cfg.targetScale) {
        const linked = record(target);
        const data = linked?.type === "character" ? ob().derive(linked.data) : linked?.data ?? {};
        targetScale = rpgExpr.evalExpr(cfg.targetScale, { ...data, data, $tables, $options });
        if (!Number.isFinite(targetScale) && !(typeof targetScale === "string" && targetScale.trim())) {
          throw new Error("combat.damage.targetScale must return a number or a nonempty name for this target.");
        }
      }
      const result = rpgExpr.evalExpr(cfg.resolve, { amount, weapon, targetScale, margin, $tables, $options });
      if (!Number.isSafeInteger(result) || result < 0) throw new Error("combat.damage.resolve must return a nonnegative whole number.");
      return result;
    };
  }

  async function damageCustom(plan, from, opts) {
    mustAct(plan.entry);
    const game = pgGame();
    const lib = libOf(table(), game);
    const atkCfg = game.combat.attack;
    const dmgCfg = game.combat.damage;
    const targets = targetsOf(plan.entry);
    const marks = plan.entry?.hitOn;
    const actorData = plan.record?.type === "character" ? ob().derive(plan.record.data) : plan.record?.data ?? {};
    const rolls = [];
    for (const target of targets.length ? targets : [null]) {
      const rawMark = target ? marks?.[target.id] : null;
      const hitList = Array.isArray(rawMark) ? rawMark.filter((m) => m && m !== "miss" && (!m.weapon || m.weapon === plan.name)) : [rawMark];
      if (Array.isArray(rawMark) && hitList.length === 0) continue;
      for (const mark of hitList) {
        if ((target && marks && !mark) || mark === "miss" || (mark && mark.weapon && mark.weapon !== plan.name)) continue;
        const marginAdd = atkCfg.addMarginToDamage && mark && Number.isFinite(mark.margin) ? Math.max(0, mark.margin) : 0;
        const dmgCtx = { ...actorData, data: actorData, weapon: plan.swing, margin: mark?.margin ?? 0, $tables: game.lookupTables ?? {}, $options: lib.options };
        const cfgBonus = Math.round(num(rpgExpr.evalExpr(dmgCfg.bonus, dmgCtx), 0));
        const bonus = num(plan.damageBonus, 0) + cfgBonus + marginAdd + effectBonus(plan.entry, "DMG", target);
        const rawDmg = rpgExpr.interpolate(String(plan.damage), dmgCtx).replace(/\s+/g, "");
        const formula = `${rawDmg}${bonus ? signedNum(bonus) : ""}${effectDice(plan.entry, "DMG", target)}`;
        const card = newCard("damage", plan.swing.dmgtype ?? "", plan.name);
        const critMult = mark?.critical && dmgCfg.critMultiplier > 1 ? dmgCfg.critMultiplier : 1;
        const roll = table().roll(formula, `[DAMAGE] ${plan.name}${critMult > 1 ? ` [CRIT x${critMult}]` : ""}${marginAdd ? ` [EFFECT +${marginAdd}]` : ""}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
        const rolledTotal = critMult > 1 ? Math.round(roll.total * critMult) : roll.total;
        const baseFor = damageForTarget(game, dmgCfg.resolve ? structuredClone(plan.swing) : plan.swing, rolledTotal, mark?.margin ?? 0, lib.options);
        if (dmgCfg.resolve) card.baseFor = baseFor;
        const amount = baseFor(target);
        card.total = amount;
        if (target && (amount > 0 || dmgCfg.resolve)) await landOn(card, target, amount, `[DAMAGE] ${plan.name}`, opts);
        else if (target) table().say(`[DAMAGE] ${plan.name} -> ${target.name}: 0 (absorbed by armor)`, from, Boolean(target.hidden));
        else publish(card);
        rolls.push({ target: target?.name ?? null, amount });
      }
    }
    if (plan.entry) {
      plan.entry.hitOn = null;
      if (table().options?.().clearTargets === "action") plan.entry.targets = [];
    }
    changed();
    return { total: rolls.reduce((sum, r) => sum + r.amount, 0), rolls };
  }
  async function saveCustom(entry, statIn, dcOrMod, from, castName) {
    const game = pgGame();
    const lib = libOf(table(), game);
    const linked = record(entry);
    const data = linked?.type === "character" ? ob().derive(linked.data) : linked?.data ?? {};
    const rawSave = String(statIn ?? "").trim().toLowerCase();
    const saveKeys = new Set((game.combat?.saves ?? []).map((s) => String(s?.key ?? "").toLowerCase()));
    const saveKey = saveKeys.has(rawSave) ? rawSave : ({ fortitude: "fort", reflex: "ref" }[rawSave] && saveKeys.has({ fortitude: "fort", reflex: "ref" }[rawSave]) ? { fortitude: "fort", reflex: "ref" }[rawSave] : rawSave);
    const saveRule = game.rolls?.save ?? { die: "1d20", mode: "roll-over", modifier: "mod", target: "10", tag: "SAVE" };
    // When called from a spell/trap/DC tracker prompt (castName or explicit DC when the game uses DC saves), treat 3rd arg as DC; otherwise as save modifier.
    const usesDc = Boolean(castName) || game.actions?.saves?.dc === "dc" || (dcOrMod !== undefined && dcOrMod !== null && dcOrMod !== "" && saveRule.target === undefined);
    const effBonus = effectBonus(entry, "SAVE");
    const ask = usesDc
      ? { key: saveKey, attribute: saveKey, bonus: effBonus, dc: num(dcOrMod, undefined) }
      : { key: saveKey, attribute: saveKey, bonus: Math.round(num(dcOrMod, 0)) + effBonus };
    const plan = rpgCustom.planCustomRoll(data, "save", ask, game, { rule: saveRule, $options: lib.options });
    const rolled = table().act(`${plan.formula}${effectDice(entry, "SAVE")}`, castName ? "none" : "save", "", { under: plan.mode === "roll-under" });
    const out = rpgCustom.resolveCustomRoll(plan, rolled);
    table().postRoll(rolled, `${castName ? `${castName}: ` : ""}${out.summary}`, from ?? entry.name, Boolean(entry.hidden), {
      result: out.success ? "SAVED" : "FAILED",
      by: entry.name,
      outcomeLabel: out.outcomeLabel,
      outcomeTone: out.outcomeTone,
      ...(out.displayTotal !== undefined ? { displayTotal: out.displayTotal } : {}),
      ...(out.diceBadges?.length ? { diceBadges: out.diceBadges } : {}),
    });
    return { name: entry.name, success: out.success, total: out.total, target: out.target, save: saveKey, verdict: out.verdict };
  }
  // One roll per target (a full round: each of a monster's attacks at the
  // first target): d20 + bonus + ATK effects at or above the target's AC +
  // its AC effects; a natural 20 hits, a natural 1 misses.
  async function attackBf(plan, from, { full = false } = {}, opts = {}) {
    const source = plan.entry;
    mustAct(source);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = targetsOf(source);
    const formulaFor = (swing, target) => {
      const atk = num(swing.bonus, 0) + effectBonus(source, "ATK", target) + (target ? effectBonus(target, "GRANTATK") : 0);
      return `1d20${atk ? signedNum(atk) : ""}${effectDice(source, "ATK", target)}`;
    };
    const swingsFor = full ? plan.swings : [plan.swing];
    const results = [];
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      const game = pgGame();
      const autoMiss = game ? game.attack.naturalMiss : 1;
      for (const [index, swing] of swingsFor.entries()) {
        const allowFumble = canFumbleSwing(source, index);
        const roll = table().roll(formulaFor(swing, null), `[ATTACK]${kind} ${swing.name}${swingsFor.length > 1 ? ` #${index + 1}` : ""}`, from, false, { result: "NO TARGET", by: plan.actor });
        const die = natural(roll);
        const krit = die === autoMiss && allowFumble ? await resolveModuleKrit("fumble", source, null, swing ?? plan, opts) : null;
        results.push({ total: roll.total, hit: null, natural: die, ...(krit ? { krit } : {}) });
      }
      changed();
      return results;
    }
    const rounds = full ? swingsFor.map((swing) => ({ swing, target: targets[0] })) : targets.map((target) => ({ swing: plan.swing, target }));
    for (const [index, { swing, target }] of rounds.entries()) {
      const allowFumble = canFumbleSwing(source, index);
      // A game defined by its books: descending AC (an AC effect lowers it), the roll needed THAC0 - AC; its naturals.
      const game = pgGame();
      const ac = effectiveAc(target, source, { ranged: swing?.type === "ranged" });
      const need = game ? rpg.hitNumber(game, { thac0: num(swing.thac0, 20) }, ac) : ac;
      const [autoHit, autoMiss] = game ? [game.attack.naturalHit, game.attack.naturalMiss] : [20, 1];
      const rolled = table().act(formulaFor(swing, target), "attack");
      const die = natural(rolled);
      const hit = die === autoHit || (die !== autoMiss && rolled.total >= need);
      const verdict = die === autoHit ? "AUTOMATIC HIT" : die === autoMiss ? "AUTOMATIC MISS" : hit ? "HIT" : "MISS";
      table().postRoll(rolled, `[ATTACK]${kind} ${swing.name}${full && rounds.length > 1 ? ` #${index + 1}` : ""} [AC ${ac}]${game && game.attack.by === "thac0" ? ` [THAC0 ${num(swing.thac0, 20)}: NEEDS ${need}]` : ""} [${verdict} ${rolled.total} vs ${need}] -> [at ${target.name}]`, from, Boolean(target.hidden), { result: hit ? "HIT" : "MISS", by: plan.actor, against: need, target: target.name });
      if (source) {
        const before = source.hitOn[target.id];
        source.hitOn[target.id] = [...(Array.isArray(before) ? before : []), hit ? { name: swing.name, damage: swing.damage } : "miss"];
      }
      const krit = die === autoHit && hit
        ? await resolveModuleKrit("crit", source, target, swing ?? plan, opts)
        : die === autoMiss && allowFumble
          ? await resolveModuleKrit("fumble", source, target, swing ?? plan, opts)
          : null;
      results.push({ target: target.name, total: rolled.total, ac, need, hit, natural: die, ...(krit ? { krit } : {}) });
    }
    changed();
    return results;
  }
  // Damage after an attack: each hit its own roll (+ DMG effects), at least
  // 1. With no attack since the last damage, it lands once on every target.
  async function damageBf(plan, from, opts) {
    mustAct(plan.entry);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    if (plan.entry) plan.entry.hitOn = null;
    const rolls = [];
    let total = 0;
    const rollOne = async (target, swing) => {
      const bonus = effectBonus(plan.entry, "DMG", target);
      const formula = `${String(swing.damage).replace(/\s+/g, "")}${bonus ? signedNum(bonus) : ""}${effectDice(plan.entry, "DMG", target)}`;
      const card = newCard("damage", swing.dmgtype ?? "", swing.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${swing.name}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
      const amount = Math.max(1, roll.total);
      total += amount;
      card.total = amount;
      if (target) await landOn(card, target, amount, `[DAMAGE] ${swing.name}`, opts);
      else publish(card);
      rolls.push({ target: target?.name ?? null, amount });
    };
    if (all.length === 0) await rollOne(null, plan.swing);
    const missed = [];
    for (const target of all) {
      // A dropped attack roll marks a plain "hit": the weapon's own swing.
      const hits = (hitOn ? [].concat(hitOn[target.id] ?? "miss") : [plan.swing]).map((hit) => (hit === "hit" || hit === "crit" ? plan.swing : hit));
      const landed = hits.filter((hit) => hit && hit !== "miss" && hit.damage);
      if (landed.length === 0) {
        missed.push(target.name);
        table().say(`[DAMAGE]${kind} ${plan.name} -> ${target.name}: the attack missed`, "Combat", Boolean(target.hidden));
      }
      for (const hit of landed) await rollOne(target, hit);
    }
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    changed();
    return { total, rolls, targets: [...new Set(rolls.map((roll) => roll.target).filter(Boolean))], missed };
  }
  // A saving throw: d20 + the modifier given + SAVE effects at or above the
  // number (a character's sheet; a monster's by its "save as"); a natural 1
  // fails and a natural 20 saves.
  async function saveBf(entry, statIn, modIn, from, castName) {
    const save = ob().saveKey(statIn);
    const linked = record(entry);
    const target = linked?.type === "character" ? num(ob().derive(linked.data).saves[save].total, 20) : linked ? num(ob().npcStats(linked.data).saves[save], 20) : num(ob().savesFor("fighter", 1)[save], 20);
    const modifier = Math.round(num(modIn, 0)) + effectBonus(entry, "SAVE");
    const rolled = table().act(`1d20${modifier ? signedNum(modifier) : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    const die = natural(rolled);
    const [pass, fail] = pg() ? [pgGame().save.naturalPass, pgGame().save.naturalFail] : [20, 1];
    const success = die === pass || (die !== fail && rolled.total >= target);
    const name = ob().SAVE_NAMES[save];
    table().postRoll(rolled, `[SAVE] ${castName ? `${castName} (${name})` : `vs. ${name}`} [NEEDS ${target}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${target}]${die === 1 || die === 20 ? ` [NATURAL ${die}]` : ""}`, from ?? entry.name, Boolean(entry.hidden), { result: success ? "SAVED" : "FAILED", by: entry.name });
    return { name: entry.name, success, total: rolled.total, target, save };
  }

  // Morale: 2d6 at or under the score stands; over it, the creature loses its
  // nerve (an effect the GM sees). A score of 12 never fails. A character's
  // (a retainer's) is its Loyalty. bonus: the GM's adjustment (at most +-2).
  async function morale(entryId, bonus, seat) {
    mustGM(seat);
    if (customPg()) {
      const game = pgGame();
      const mor = game.combat.morale;
      if (!mor && !game.rolls?.morale) throw new Error(`${game.name} does not use morale checks.`);
      const entry = find(entryId);
      const linked = record(entry);
      const base = linked?.type === "character" ? num(ob().derive(linked.data).loyalty, 7) : linked ? ob().npcStats(linked.data).morale : 7;
      if (!base) throw new Error(`${entry.name} has no morale score.`);
      const die = typeof mor === "object" && mor?.die ? mor.die : "2d6";
      const atMost = typeof mor === "object" ? mor?.atMost !== false : true;
      const score = Math.max(2, Math.min(12, base + Math.max(-2, Math.min(2, Math.round(num(bonus, 0))))));
      const rolled = table().dice.roll(die);
      const stands = score >= 12 || (atMost ? rolled.total <= score : rolled.total >= score);
      table().postRoll(rolled, `[MORALE] ${entry.name} [MORALE ${score}] [${stands ? "STANDS" : "BREAKS"} ${rolled.total} vs ${score}]`, "Combat", Boolean(entry.hidden), { result: stands ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
      if (!stands) putEffect(entry, "Morale broken (flees or surrenders)", 0, false);
      changed();
      return { name: entry.name, total: rolled.total, score, stands };
    }
    const entry = find(entryId);
    const linked = record(entry);
    const base = linked?.type === "character" ? num(ob().derive(linked.data).loyalty, 7) : linked ? ob().npcStats(linked.data).morale : 7;
    if (!base) throw new Error(`${entry.name} has no morale score.`);
    const score = base >= 12 ? 12 : Math.max(2, Math.min(12, base + Math.max(-2, Math.min(2, Math.round(num(bonus, 0))))));
    const rolled = table().dice.roll(pg() ? pgGame().morale.die : "2d6");
    const stands = score >= 12 || (pg() && !pgGame().morale.atMost ? rolled.total >= score : rolled.total <= score);
    table().postRoll(rolled, `[MORALE] ${entry.name} [MORALE ${score}] [${stands ? "STANDS" : "BREAKS"} ${rolled.total} vs ${score}]`, "Combat", Boolean(entry.hidden), { result: stands ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
    if (!stands) putEffect(entry, "Morale broken (flees or surrenders)", 0, false);
    changed();
    return { name: entry.name, total: rolled.total, score, stands };
  }

  // type, else its hit dice); one d20 for all; 2d6 hit dice of undead
  // affected, the weakest first (at least one creature if the roll works);
  // T turned (flees for 2d4 turns: an effect in rounds), D damaged 1d8 a
  // cleric level (destroyed at 0, the rest turned). forced (tests): { roll, count, damage, level }.
  async function turnUndeadBf(turnerId, recordId, undeadIds, seat, forced) {
    const turner = recordId ? state.entries.find((entry) => entry.recordId === String(recordId)) : find(turnerId);
    if (!turner) throw new Error("The turner is not in the fight.");
    const linked = record(turner);
    if (seat.role !== "dm" && linked?.owner !== seat.name) throw new Error("Turn undead with your own character.");
    const level = linked?.type === "character" ? num(rbf.derive(linked.data).turn, 0) : num(forced?.level, 0);
    if (level < 1) throw new Error(`${turner.name} cannot turn undead (a Cleric).`);
    mustAct(turner);
    const alive = (entry) => health(entry).status !== "Dead";
    const rowOf = (entry) => rbf.undeadRow(entry.name, record(entry)?.data ?? {});
    const named = Array.isArray(undeadIds) && undeadIds.length ? undeadIds.map((id) => state.entries.find((entry) => entry.id === String(id))).filter(Boolean) : null;
    const picked = named ?? (targetsOf(turner).length ? targetsOf(turner) : state.entries.filter((entry) => entry.faction === "foe"));
    const undead = picked.filter((entry) => alive(entry) && rowOf(entry) !== null).sort((a, b) => rowOf(a) - rowOf(b));
    if (undead.length === 0) throw new Error("No undead to turn: target them first.");
    const rolled = forced?.roll ? { total: Number(forced.roll) } : table().roll("1d20", `[TURN UNDEAD] ${turner.name} (Cleric ${level})`, linked?.name ?? "Combat", false, { by: turner.name });
    let pool = Number(forced?.count) || table().dice.roll("2d6").total;
    const startPool = pool;
    const { options: opts } = await options();
    const lines = [];
    let affected = 0;
    let failed = false;
    let damage = null;
    for (const entry of undead) {
      const row = rowOf(entry);
      const result = rbf.turnAgainst(level, row);
      const type = rbf.UNDEAD[row];
      if (result.impossible) {
        lines.push(`${entry.name} (${type}): beyond ${turner.name}'s power`);
        failed = true;
        continue;
      }
      if (!result.auto && rolled.total < result.need) {
        lines.push(`${entry.name} (${type}): unaffected (needs ${result.need})`);
        failed = true;
        continue;
      }
      const hd = Math.max(1, rbf.hitDiceOf(record(entry)?.data?.hd).level || row + 1);
      if (affected > 0 && hd > pool) {
        lines.push(`${entry.name} (${type}): not reached (${pool} hit dice left)`);
        continue;
      }
      pool -= hd;
      affected += 1;
      if (result.damage) {
        damage ??= Number(forced?.damage) || table().dice.roll(`${level}d8`).total;
        const now = vitals(entry);
        const left = now.hp - now.wounds;
        await applyWounds(entry, Math.min(damage, Math.max(1, left)), `[TURN UNDEAD] ${turner.name} damages ${entry.name}`, opts);
        if (health(entry).status === "Dead") {
          lines.push(`${entry.name} (${type}): DESTROYED (${damage} damage)`);
          continue;
        }
      }
      const turns = table().dice.roll("2d4").total;
      // A turn is ten minutes: its rounds by the game's own round (Basic Fantasy's 10 seconds: 60 a turn).
      putEffect(entry, `Turned (flees the cleric for ${turns} turns)`, Math.round((turns * 600) / (rulesetActions()?.roundSeconds ?? 60)));
      lines.push(`${entry.name} (${type}): TURNED for ${turns} turns${result.need ? ` (needed ${result.need})` : ""}${result.damage ? ` after ${damage} damage` : ""}`);
    }
    sayTurning(`[TURN UNDEAD] ${turner.name}, a level ${level} Cleric: d20 = ${rolled.total}, 2d6 = ${startPool} hit dice.`, lines, undead, failed ? `\n${turner.name} may not turn undead again for one turn.` : "");
    changed();
    return { level, roll: rolled.total, hitDice: startPool, affected, results: lines };
  }

  // Turning the undead in a game defined by its books: the turner's class row at its level (from the books) against each
  // undead's kind; one roll (the game's die) for all; its affected dice of hit dice, the weakest first (at least one
  // creature when the roll works). A number: that or more turns; T: turned; D: destroyed. forced (tests): { roll, count }.
  async function turnUndeadPg(turnerId, recordId, undeadIds, seat, forced) {
    const game = pgGame();
    const turner = recordId ? state.entries.find((entry) => entry.recordId === String(recordId)) : find(turnerId);
    if (!turner) throw new Error("The turner is not in the fight.");
    const linked = record(turner);
    if (seat.role !== "dm" && linked?.owner !== seat.name) throw new Error("Turn undead with your own character.");
    const data = linked?.type === "character" ? ob().derive(linked.data) : null;
    if (!data?.turning) throw new Error(`${turner.name} cannot turn undead.`);
    mustAct(turner);
    const alive = (entry) => health(entry).status !== "Dead";
    const kindOf = (entry) => rpg.undeadKind(game, record(entry)?.data ?? {}, entry.name);
    const hdOf = (entry) => Math.max(0.5, rpg.hitDiceOf(record(entry)?.data?.hd).level);
    const named = Array.isArray(undeadIds) && undeadIds.length ? undeadIds.map((id) => state.entries.find((entry) => entry.id === String(id))).filter(Boolean) : null;
    const picked = named ?? (targetsOf(turner).length ? targetsOf(turner) : state.entries.filter((entry) => entry.faction === "foe"));
    const undead = picked.filter((entry) => alive(entry) && kindOf(entry)).sort((a, b) => hdOf(a) - hdOf(b));
    if (undead.length === 0) throw new Error("No undead to turn: target them first.");
    const rolled = forced?.roll ? { total: Number(forced.roll) } : table().roll(game.turning.die, `[TURN UNDEAD] ${turner.name} (${data.className} ${data.level})`, linked?.name ?? "Combat", false, { by: turner.name });
    // A "D+" against any of them: the turn reaches more hit dice (BECMI: 3d6 instead of 2d6).
    // The strongest mark against any of them: D# (BECMI 4d6) over D+ (3d6) over the usual dice.
    const marks = undead.map((entry) => rpg.turnAgainst(data.turning, kindOf(entry)).mark).filter(Boolean);
    const mark = marks.includes("D#") ? "D#" : marks.includes("D+") ? "D+" : "";
    const plus = Boolean(mark && game.turning.affectedBy?.[mark]);
    const affectedDie = plus ? game.turning.affectedBy[mark] : game.turning.affected;
    let pool = Number(forced?.count) || table().dice.roll(affectedDie).total;
    const startPool = pool;
    const { options: opts } = await options();
    const lines = [];
    let affected = 0;
    for (const entry of undead) {
      const kind = kindOf(entry);
      const result = rpg.turnAgainst(data.turning, kind);
      if (!result.can) {
        lines.push(`${entry.name}: beyond ${turner.name}'s power`);
        continue;
      }
      if (!result.auto && rolled.total < result.need) {
        lines.push(`${entry.name}: unaffected (needs ${result.need})`);
        continue;
      }
      const hd = hdOf(entry);
      if (affected > 0 && hd > pool) {
        lines.push(`${entry.name}: not reached (${pool} hit dice left)`);
        continue;
      }
      pool -= hd;
      affected += 1;
      if (result.auto === "destroyed") {
        const now = vitals(entry);
        await applyWounds(entry, Math.max(1, now.hp - now.wounds), `[TURN UNDEAD] ${turner.name} destroys ${entry.name}`, opts);
        lines.push(`${entry.name}: DESTROYED`);
        continue;
      }
      const rounds = game.turning.duration ? table().dice.roll(game.turning.duration).total : 0;
      putEffect(entry, `Turned (flees ${turner.name})`, rounds);
      lines.push(`${entry.name}: TURNED${rounds ? ` for ${rounds} rounds` : ""}${result.need ? ` (needed ${result.need})` : ""}`);
    }
    sayTurning(`[TURN UNDEAD] ${turner.name}, ${data.className} ${data.level}: ${game.turning.die} = ${rolled.total}, ${affectedDie}${plus ? ` (${mark})` : ""} = ${startPool} hit dice.`, lines, undead);
    changed();
    return { level: data.level, roll: rolled.total, hitDice: startPool, affected, results: lines };
  }

  function entryConditionMap(entry) {
    const map = {};
    const decl = rulesetActions?.() ?? null;
    for (const effect of entry?.effects ?? []) {
      const parts = livePartsOf(effect);
      for (const part of parts) {
        const clean = part.trim().toLowerCase();
        if (clean && !/^[a-z]+\s*:/i.test(clean)) map[clean] = true;
      }
      if (services.effectsLib?.conditionsOf) {
        for (const cid of services.effectsLib.conditionsOf(effect.label, decl)) map[cid] = true;
      }
    }
    return map;
  }

  function healthCustom(entry) {
    if (!customPg()) return null;
    const game = pgGame();
    const statuses = game?.combat?.health?.statuses;
    if (!Array.isArray(statuses) || !statuses.length) return null;
    const lib = libOf(table(), game);
    const linked = record(entry);
    const data = linked?.type === "character" ? ob().derive(linked.data) : linked?.data ?? {};
    const { hp, wounds, ac } = vitals(entry);
    const current = hp - wounds;
    const percent = hp > 0 ? Math.max(0, Math.min(1, wounds / hp)) : 0;
    const conditions = entryConditionMap(entry);
    const ctx = { ...data, data, entry, hp, wounds, current, remaining: current, ac, percent, conditions, $tables: game.lookupTables ?? {}, $options: lib.options };
    for (const s of statuses) {
      if (rpgExpr.toBool(rpgExpr.evalExpr(s.when, ctx))) {
        return {
          status: s.label,
          color: s.color || "#c88a2b",
          percent: s.percent !== undefined ? s.percent : percent,
          ...(s.skips !== undefined ? { skips: Boolean(s.skips) } : {}),
        };
      }
    }
    return null;
  }

  function skipsCustom(entry) {
    if (!customPg()) return null;
    const h = healthCustom(entry);
    if (h?.skips) return true;
    const customConds = rulesetActions?.()?.customConditions;
    if (Array.isArray(customConds)) {
      const cmap = entryConditionMap(entry);
      for (const c of customConds) {
        if (!c?.skips) continue;
        const words = [String(c.id ?? "").toLowerCase(), String(c.label ?? "").toLowerCase(), ...(Array.isArray(c.words) ? c.words.map((w) => String(w).toLowerCase()) : [])].filter(Boolean);
        if (words.some((w) => cmap[w])) return true;
      }
    }
    return null;
  }

  function mustAct(entry) {
    if (!entry) return;
    if (health(entry).status === "Dead") throw new Error(`${entry.name} is dead and cannot act.`);
    if (investigator() && ["Dying", "Unconscious"].includes(health(entry).status)) throw new Error(`${entry.name} is unconscious and cannot act.`);
    const why = ["paralyzed", "petrified", "stunned", "unconscious", "helpless", "held", "asleep", "turned", "surprised"].find((name) => hasCondition(entry, name));
    if (why) throw new Error(`${entry.name} is ${why} and cannot act.`);
    const customConds = rulesetActions?.()?.customConditions;
    if (Array.isArray(customConds)) {
      const cmap = entryConditionMap(entry);
      for (const c of customConds) {
        if (!c?.blocksAct) continue;
        const words = [String(c.id ?? "").toLowerCase(), String(c.label ?? "").toLowerCase(), ...(Array.isArray(c.words) ? c.words.map((w) => String(w).toLowerCase()) : [])].filter(Boolean);
        if (words.some((w) => cmap[w])) throw new Error(`${entry.name} is ${c.label || c.id} and cannot act.`);
      }
    }
  }

  async function initiative(pick, seat, extra) {
    // Basic Fantasy: d6 + the Dexterity bonus (+1 a Halfling), the highest first; a monster's own bonus (0).
    // A game defined by its books: its die and the ability it names (or custom combat.initiative).
    for (const entry of pick) {
      const linked = record(entry);
      if (customPg()) {
        const game = pgGame();
        const lib = libOf(table(), game);
        const ic = game.combat.initiative;
        const data = linked?.type === "character" ? ob().derive(linked.data) : linked?.data ?? {};
        const ctx = { ...data, data, entry, $tables: game.lookupTables ?? {}, $options: lib.options };
        if (ic.mode === "cards") {
          const card = drawCard();
          entry.initresult = card.value;
          entry.initCard = card.label;
          table().say(`[INIT] ${entry.name}: ${card.label}${card.joker ? " [JOKER!]" : ""}`, seat.role === "dm" ? "Combat" : seat.name, Boolean(entry.hidden));
          if (card.joker && ic.reshuffleOnJoker !== false) {
            state.deckReshuffle = true;
            table().say("[INIT] Joker drawn — Action Deck will reshuffle next round.", "Combat");
          }
        } else if (ic.mode === "fixed" || ic.fixed) {
          delete entry.initCard;
          entry.initresult = Math.round(num(rpgExpr.evalExpr(ic.fixed || ic.bonus, ctx), entry.init)) + effectBonus(entry, "INIT");
        } else if (ic.mode === "popcorn") {
          delete entry.initCard;
          entry.initresult = 0;
        } else {
          delete entry.initCard;
          const baseBonus = linked?.type === "character" ? Math.round(num(rpgExpr.evalExpr(ic.bonus, ctx), 0)) : entry.init;
          const bonus = baseBonus + effectBonus(entry, "INIT");
          const roll = table().roll(`${ic.die}${effectDice(entry, "INIT")}${bonus ? signedNum(bonus) : ""}`, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
          entry.initresult = roll.total;
        }
        continue;
      }
      const bonus = (linked?.type === "character" ? num(ob().derive(linked.data).initiative.total, 0) : entry.init) + effectBonus(entry, "INIT");
      if (investigator()) entry.initresult = linked?.type === "character" ? bonus : num(linked?.data?.abilities?.dex?.score, bonus);
      else {
        const roll = table().roll(`${pg() ? pgGame().initiative.die : "1d6"}${effectDice(entry, "INIT")}${bonus ? signedNum(bonus) : ""}`, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
        entry.initresult = roll.total;
      }
    }
    changed();
  }

  function vitalsForCharacter(entry, data) {
    if (customPg()) {
      const game = pgGame();
      const hc = game.combat.health;
      const ctx = { ...data, data, $tables: game.lookupTables ?? {} };
      const acVal = num(rpgExpr.evalExpr(hc.armor, ctx), entry.ac);
      if (hc.damageMode === "pool-cascade" && hc.cascadePaths.length && hc.maxPaths.length === hc.cascadePaths.length) {
        const maxSum = hc.maxPaths.reduce((s, p) => s + Math.max(0, num(rpgExpr.getPath(data, p), 0)), 0);
        const curSum = hc.cascadePaths.reduce((s, p) => s + Math.max(0, num(rpgExpr.getPath(data, p), 0)), 0);
        return { hp: maxSum, wounds: Math.max(0, maxSum - curSum), temp: 0, ac: acVal };
      }
      const hpMax = Math.max(1, Math.round(num(rpgExpr.evalExpr(hc.max, ctx), num(data.hp?.total, 1))));
      if (hc.current) {
        const curVal = Math.max(0, Math.round(num(rpgExpr.evalExpr(hc.current, ctx), hpMax)));
        return { hp: hpMax, wounds: Math.max(0, hpMax - curVal), temp: Math.max(0, num(data.hp?.temp, 0)), ac: acVal };
      }
      const curWounds = Math.max(0, Math.round(num(rpgExpr.getPath(data, hc.woundsPath), num(data.hp?.wounds, 0))));
      return { hp: hpMax, wounds: curWounds, temp: Math.max(0, num(data.hp?.temp, 0)), ac: acVal };
    }
  }

  async function writeCustom(linked, wounds, delta) {
    const game = pgGame();
    const hc = game.combat.health;
    const nextData = structuredClone(linked.data ?? {});
    if (hc.damageMode === "pool-cascade" && hc.cascadePaths.length && hc.maxPaths.length === hc.cascadePaths.length) {
      let rem = delta;
      if (rem > 0) {
        for (let i = 0; i < hc.cascadePaths.length && rem > 0; i += 1) {
          const cur = Math.max(0, num(rpgExpr.getPath(nextData, hc.cascadePaths[i]), 0));
          const take = Math.min(cur, rem);
          rpgExpr.setPath(nextData, hc.cascadePaths[i], cur - take);
          rem -= take;
        }
      } else if (rem < 0) {
        let heal = -rem;
        for (let i = hc.cascadePaths.length - 1; i >= 0 && heal > 0; i -= 1) {
          const cur = Math.max(0, num(rpgExpr.getPath(nextData, hc.cascadePaths[i]), 0));
          const max = Math.max(0, num(rpgExpr.getPath(nextData, hc.maxPaths[i]), 0));
          const add = Math.min(Math.max(0, max - cur), heal);
          rpgExpr.setPath(nextData, hc.cascadePaths[i], cur + add);
          heal -= add;
        }
      }
      table().records.update(linked.id, { data: ob().derive(nextData) }, table().seat, { replace: true });
    } else if (hc.current && /^[a-z0-9_.]+$/i.test(String(hc.current).trim())) {
      const ctx = { ...nextData, data: nextData, $tables: game.lookupTables ?? {} };
      const hpMax = Math.max(1, Math.round(num(rpgExpr.evalExpr(hc.max, ctx), num(nextData.hp?.total, 1))));
      rpgExpr.setPath(nextData, String(hc.current).trim(), Math.max(0, hpMax - wounds));
      table().records.update(linked.id, { data: ob().derive(nextData) }, table().seat, { replace: true });
    } else {
      rpgExpr.setPath(nextData, hc.woundsPath, wounds);
      table().records.update(linked.id, { data: ob().derive(nextData) }, table().seat, { replace: true });
    }
  }

  function rollHp(source) {
    let hp = 0;
    if (pg() && num(source.data?.hp, 0) > 0) hp = Math.round(num(source.data.hp, 0));
    if (!hp) {
      const stats = ob().npcStats(source.data);
      const dice = String(stats.dice ?? "").trim();
      try {
        hp = Math.max(1, /d/.test(dice) ? table().dice.roll(dice).total : stats.hp || num(dice, 1));
      } catch {
        hp = stats.hp;
      }
    }
    return hp;
  }

  function weapon(who, weaponKey, seat) {
    if (investigator()) return weaponInvestigator(who, weaponKey, seat);
    if (customPg()) return weaponCustom(who, weaponKey, seat);
    return weaponBf(who, weaponKey, seat);
  }

  return {
    setup: (source) => ob().npcStats(source.data),
    rollHp, initiative,
    ...(customPg() && pgGame()?.combat?.initiative?.mode === "none" ? { noInitiative: pgGame().combat.initiative.noneMessage || `${pgGame().name} does not roll initiative.` } : {}),
    initEachRound: () => Boolean(customPg() && pgGame()?.combat?.initiative?.eachRound),
    initiativeFormula: () => (customPg() && pgGame()?.combat?.initiative?.mode === "standard" ? pgGame().combat.initiative.die : ""),
    attackVsAC: !customPg() || (pgGame()?.combat?.attack?.die === "1d20" && pgGame()?.combat?.attack?.mode === "roll-over"),
    oneBasedSlots: true,
    vitals: vitalsForCharacter,
    health: customPg() ? healthCustom : undefined,
    skips: customPg() ? skipsCustom : undefined,
    adjustWounds: ({ before, wounds }) => Math.max(0, Math.min(before.hp, wounds)),
    writeWounds: customPg() ? writeCustom : undefined,
    view(entry, rec, { isChar, seat }) {
      const extra = {};
      if (customPg()) {
        const game = pgGame();
        const cols = game?.tracker?.columns;
        if (Array.isArray(cols) && cols.length && (seat?.role === "dm" || entry.faction === "friend")) {
          const lib = libOf(table(), game);
          const data = isChar && rec ? ob().derive(rec.data) : rec?.data ?? {};
          const v = vitals(entry);
          const ctx = { ...data, data, entry, hp: v.hp, wounds: v.wounds, current: v.hp - v.wounds, ac: v.ac, $tables: game.lookupTables ?? {}, $options: lib.options };
          extra.customCols = cols.map((col) => {
            const val = rpgExpr.evalExpr(col.expr, ctx);
            return {
              label: String(col.label ?? ""),
              value: val === undefined || val === null ? "" : String(val),
              ...(col.color ? { color: String(col.color) } : {}),
            };
          });
        }
      }
      if (!isChar) return extra;
      const derived = ob().derive(rec.data);
      const turns = num(derived.turn, 0);
      return turns > 0 ? { ...extra, turns, ...(pg() ? { className: derived.className } : {}) } : extra;
    },
    npcView(entry, rec) {
      const stats = ob().npcStats(rec.data);
      return { morale: stats.morale, attacks: stats.attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.bonus, damage: attack.damage })) };
    },
    turnUndead: (...args) => (pg() ? turnUndeadPg : turnUndeadBf)(...args),
    mustAct, morale, weapon,
    spellTargets(spell, targets, casterEntry, casterLevel, say, caster) {
      const srField = String(spell.data?.sr ?? spell.data?.spellresistance ?? "");
      if (/^\s*yes/i.test(srField) && !/harmless/i.test(srField)) {
        const kept = [];
        for (const target of targets) {
          const sr = target === casterEntry ? 0 : spellResistance(target);
          if (sr <= 0) {
            kept.push(target);
            continue;
          }
          const rolled = table().roll(`1d20+${casterLevel}`, `[SPELL RESISTANCE] ${spell.name} vs SR ${sr} -> [${target.name}]`, say, Boolean(target.hidden), { by: caster.name });
          const affects = rolled.total >= sr;
          table().say(`${spell.name} ${affects ? "overcomes" : "is resisted by"} ${target.name}'s spell resistance (${rolled.total} vs SR ${sr}).`, "Combat", Boolean(target.hidden));
          if (affects) kept.push(target);
        }
        return kept;
      }
      return targets;
    },
    ownAmmo: () => investigator(),
    descendingAc: () => Boolean(pgGame()?.armorClass?.descending || pgGame()?.combat?.attack?.descending),
    attack(plan, from, attackOptions, rolledOn, opts = {}) {
      if (investigator()) return attackInvestigator(plan, from, attackOptions);
      return spending(rolledOn, (customPg() ? attackCustom : attackBf)(plan, from, attackOptions, opts), false);
    },
    damage(plan, from, opts) {
      if (investigator()) return damageInvestigator(plan, from, opts);
      return spending(plan.entry, (customPg() ? damageCustom : damageBf)(plan, from, opts));
    },
    save: (entry, stat, cl, from, name) => spending(entry, (customPg() ? saveCustom : saveBf)(entry, stat, cl, from, name)),
  };
}

module.exports = { create };
