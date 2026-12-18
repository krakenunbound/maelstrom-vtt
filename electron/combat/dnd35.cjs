// Combat rules for D&D 3.5E.
function create(services) {
  const {
    SHORT_TYPE, applyWounds, canFumbleSwing, changed, dropMissed, effectBonus, effectiveAc, effectDice, find, gmSecret, hasCondition,
    health, landOn, mustGM, natural, newCard, num, postResult, publish, record, resolveModuleKrit, rollD20, spellResistance,
    spending, state, table, targetsOf, vitals,
  } = services;

  const r35 = require("../../shared/dnd35/rules.mjs");

  // --- D&D 3.5E ---------------------------------------------------------------
  // A creature's attack: a character's weapon (its sheet's attacks: every
  // iterative bonus, damage, threat range and multiplier) or an NPC's (its
  // block's attacks, by their place in the list, or by name).
  const splitDamage = (text) => /^(\d*d\d+)([+-]\d+)?$/.exec(String(text ?? "").replace(/\s+/g, ""));
  function weapon35(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const data = r35.derive(linked.data);
      const attack = data.attacks?.[key] ?? Object.values(data.attacks ?? {}).find((item) => item.item === key || item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon.");
      const dice = splitDamage(attack.damage);
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonuses[0], bonuses: attack.bonuses, damage: dice ? dice[1] : attack.damage, damageBonus: dice?.[2] ? Number(dice[2]) : 0, crit: attack.crit, dmgtype: attack.dmgtype, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attacks = r35.npcStats(record(entry)?.data ?? {}).attacks;
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    const dice = splitDamage(attack.damage);
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonuses[0] ?? 0, bonuses: attack.bonuses, damage: dice ? dice[1] : attack.damage, damageBonus: dice?.[2] ? Number(dice[2]) : 0, crit: attack.crit, dmgtype: "", entry };
  }
  // One attack roll per target (or, a full attack, one per iterative bonus at
  // the first target): a natural 20 hits, a natural 1 misses; a threat (the
  // weapon's range) that hits is confirmed by a second roll against the same
  // AC; the damage roll that follows multiplies for a confirmed critical.
  async function attack35(plan, from, { full = false } = {}, opts = {}) {
    const source = plan.entry;
    mustAct(source);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = targetsOf(source);
    const bonuses = full ? plan.bonuses ?? [plan.bonus] : [plan.bonus];
    const range = num(plan.crit?.range, 20);
    const mult = Math.max(2, num(plan.crit?.mult, 2));
    const formulaFor = (bonus, target) => {
      const atk = bonus + effectBonus(source, "ATK", target);
      return `1d20${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK", target)}`;
    };
    const results = [];
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      for (const [index, bonus] of bonuses.entries()) {
        const allowFumble = canFumbleSwing(source, index);
        const roll = table().roll(formulaFor(bonus, null), `[ATTACK]${kind} ${plan.name}${bonuses.length > 1 ? ` #${index + 1}` : ""}`, from, false, { result: "NO TARGET", by: plan.actor });
        const die = natural(roll);
        const krit = die === 1 && allowFumble ? await resolveModuleKrit("fumble", source, null, plan, opts) : null;
        results.push({ total: roll.total, hit: null, natural: die, ...(krit ? { krit } : {}) });
      }
      changed();
      return results;
    }
    // A full attack goes at the first target; a single attack at each target.
    const swings = full ? bonuses.map((bonus) => ({ bonus, target: targets[0] })) : targets.map((target) => ({ bonus: plan.bonus, target }));
    for (const [index, { bonus, target }] of swings.entries()) {
      const allowFumble = canFumbleSwing(source, index);
      const ac = effectiveAc(target, source);
      const rolled = table().act(formulaFor(bonus, target), "attack");
      const die = natural(rolled);
      const hit = die === 20 || (die !== 1 && rolled.total >= ac);
      let crit = false;
      let confirm = null;
      if (hit && die >= range) {
        confirm = table().act(formulaFor(bonus, target), "attack");
        const confirmDie = natural(confirm);
        crit = confirmDie === 20 || (confirmDie !== 1 && confirm.total >= ac);
      }
      const verdict = crit ? `CRITICAL HIT x${mult}` : die === 1 ? "AUTOMATIC MISS" : hit ? (confirm ? "HIT (threat not confirmed)" : "HIT") : "MISS";
      const label = `[ATTACK]${kind} ${plan.name}${full && swings.length > 1 ? ` #${index + 1}` : ""} [AC ${ac}] [${verdict} ${rolled.total} vs ${ac}]${confirm ? ` [CONFIRM ${confirm.total}]` : ""} -> [at ${target.name}]`;
      postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: crit ? "CRITICAL" : hit ? "HIT" : "MISS", by: plan.actor, against: ac, target: target.name }, plan.entry, target);
      if (source) {
        const now = crit ? { crit: mult } : hit ? "hit" : "miss";
        // A full attack's hits on one target add up: each hit is its own damage roll.
        const before = source.hitOn[target.id];
        source.hitOn[target.id] = full ? [...(Array.isArray(before) ? before : []), now] : now;
      }
      const krit = crit ? await resolveModuleKrit("crit", source, target, plan, opts) : die === 1 && allowFumble ? await resolveModuleKrit("fumble", source, target, plan, opts) : null;
      results.push({ target: target.name, total: rolled.total, ac, hit, crit, natural: die, ...(confirm ? { confirm: confirm.total } : {}), ...(krit ? { krit } : {}) });
    }
    dropMissed(source, new Set(swings.map((swing) => swing.target.id)).size);
    changed();
    return results;
  }
  // Damage after an attack: on each target it hit (each hit of a full attack
  // its own roll), a confirmed critical rolled as many times as its multiplier
  // (dice and bonuses alike); at least 1. With no attack since the last
  // damage, it lands once on every target.
  async function damage35(plan, from, opts) {
    mustAct(plan.entry);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const baseFor = (target) => {
      const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG", target);
      return `${plan.damage.replace(/\s+/g, "")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}${effectDice(plan.entry, "DMG", target)}`;
    };
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    if (plan.entry) plan.entry.hitOn = null;
    const rolls = [];
    let total = 0;
    const rollOne = async (target, crit) => {
      const base = baseFor(target);
      // A critical multiplies the weapon's damage and bonuses; extra dice from effects (a flaming weapon's 1d6) once.
      const extra = effectDice(plan.entry, "DMG", target);
      const core = extra && base.endsWith(extra) ? base.slice(0, -extra.length) : base;
      const formula = crit ? `${Array(crit).fill(core).join("+")}${core === base ? "" : extra}` : base;
      // A damage card for the roll (FG's: x2, half, none), as 5E's.
      const card = newCard("damage", plan.dmgtype, plan.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${plan.name}${crit ? ` [CRITICAL x${crit}]` : ""}${plan.dmgtype ? ` [TYPE: ${plan.dmgtype}]` : ""}${target ? ` -> [at ${target.name}]` : ""}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
      const amount = Math.max(1, roll.total);
      total += amount;
      card.total = amount;
      if (target) await landOn(card, target, amount, `[DAMAGE] ${plan.name}${crit ? " [CRITICAL]" : ""}`, opts);
      else publish(card);
      rolls.push({ target: target?.name ?? null, amount, crit: Boolean(crit) });
    };
    if (all.length === 0) await rollOne(null, 0);
    const missed = [];
    for (const target of all) {
      const hits = hitOn ? [].concat(hitOn[target.id] ?? "miss") : ["hit"];
      const landed = hits.filter((hit) => hit !== "miss");
      if (landed.length === 0) {
        missed.push(target.name);
        table().say(`[DAMAGE]${kind} ${plan.name} -> ${target.name}: the attack missed`, "Combat", Boolean(target.hidden));
      }
      for (const hit of landed) await rollOne(target, typeof hit === "object" ? hit.crit : 0);
    }
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    changed();
    return { total, rolls, targets: [...new Set(rolls.map((roll) => roll.target).filter(Boolean))], missed };
  }
  // A saving throw: Fortitude, Reflex or Will (or the ability each uses), d20 +
  // its bonus + SAVE effects against a DC; a natural 20 always saves, a 1 fails.
  async function save35(entry, statIn, dcIn, from, castName) {
    const stat = String(statIn ?? "").toLowerCase();
    const save = r35.SAVES[stat] ? stat : Object.entries(r35.SAVES).find(([, ability]) => ability === stat)?.[0] ?? { fort: "fortitude", ref: "reflex" }[stat];
    if (!save) throw new Error("Pick a save: fortitude, reflex or will.");
    const dc = Math.max(0, Math.round(num(dcIn, 0)));
    const linked = record(entry);
    const base = linked?.type === "character" ? num(r35.derive(linked.data).saves[save].total, 0) : linked ? num(r35.npcStats(linked.data).saves[save], 0) : 0;
    const modifier = base + effectBonus(entry, "SAVE");
    const rolled = table().act(`1d20${modifier ? `${modifier > 0 ? "+" : ""}${modifier}` : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    const die = natural(rolled);
    const success = dc > 0 ? die === 20 || (die !== 1 && rolled.total >= dc) : null;
    const name = r35.SAVE_NAMES[save];
    const label = `[SAVE] ${castName ? `${castName} (${name})` : name}${dc ? ` [DC ${dc}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${dc}]` : ""}`;
    table().postRoll(rolled, label, from ?? entry.name, Boolean(entry.hidden), { ...(dc ? { result: success ? "SAVED" : "FAILED" } : {}), by: entry.name });
    return { name: entry.name, success, total: rolled.total, dc, save };
  }

  function spellTargets(spell, targets, casterEntry, casterLevel, say, caster) {
    if (/^\s*yes/i.test(String(spell.data?.sr ?? spell.data?.spellresistance ?? "")) && !/harmless/i.test(String(spell.data?.sr ?? ""))) {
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
      targets = kept;
    }
    return targets;
  }

  function mustAct(entry) {
    if (!entry) return;
    const status = health(entry).status;
    if (["Dying", "Stable", "Dead"].includes(status)) throw new Error(`${entry.name} is ${status.toLowerCase()} and cannot act.`);
    const why = ["paralyzed", "petrified", "stunned", "unconscious", "helpless"].find((name) => hasCondition(entry, name));
    if (why) throw new Error(`${entry.name} is ${why} and cannot act.`);
  }

  async function onTurn(entry, opts) {
    if (health(entry).status === "Dying" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      entry.bleedRound = state.round;
      const chance = table().roll("1d100", `[STABILIZE] ${entry.name} (10%)`, "Combat", entry.hidden);
      if (chance.total <= 10) {
        entry.stabilized = true;
        table().say(`${entry.name} becomes stable: unconscious, no longer losing hit points.`, "Combat", entry.hidden);
        changed();
      } else await applyWounds(entry, 1, "[DAMAGE] Dying", opts);
    }
  }

  return {
    setup: (source) => r35.npcStats(source.data),
    initiative: rollD20, attackVsAC: true,
    npcView: (entry, rec) => ({ attacks: r35.npcStats(rec.data).attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.bonuses[0] ?? 0, bonuses: attack.bonuses, damage: `${attack.damage}${attack.crit.range < 20 || attack.crit.mult > 2 ? ` (${attack.crit.range < 20 ? `${attack.crit.range}-20` : "20"}/x${attack.crit.mult})` : ""}${attack.extra ? ` ${attack.extra}` : ""}`.trim() })) }),
    mustAct, onTurn, spellTargets, weapon: weapon35,
    attack: (plan, from, attackOptions, rolledOn, opts = {}) => spending(rolledOn, attack35(plan, from, attackOptions, opts), false),
    damage: (plan, from, opts) => spending(plan.entry, damage35(plan, from, opts)),
    save: (entry, stat, cl, from, name) => spending(entry, save35(entry, stat, cl, from, name)),
  };
}

module.exports = { create };
