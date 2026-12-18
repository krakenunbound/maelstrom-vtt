// Combat rules for Castles & Crusades.
function create(services) {
  const {
    SHORT_TYPE, STATS, applyWounds, changed, effectBonus, effectDice, effectiveAc, find, gmSecret, krits, landOn,
    livePartsOf, mustGM, natural, newCard, num, options, postResult, publish, record, resolveKrit,
    spendApplied, state, table, thresholds, vitals,
  } = services;

  const { siege, siegeGame } = require("../siegeCore.cjs");

  async function loadOptions() {
    const { engine } = await siege();
    const game = siegeGame(table().records);
    return { engine, game, options: engine.gameOptions(game) };
  }

  const SHORT_STAT = { strength: "STR", dexterity: "DEX", constitution: "CON", intelligence: "INT", wisdom: "WIS", charisma: "CHA" };
  const PHYSICAL = new Set(["strength", "dexterity", "constitution"]);

  // SiegeCore getSiegeEffect: a save counts SAVE components (a plain one, or one
  // naming this attribute) and the attribute's own tag (WIS: 1); a check counts
  // ABIL and the attribute's tag.
  function siegeEffect(entry, stat, save) {
    let total = 0;
    for (const effect of entry?.effects ?? []) {
      for (const part of livePartsOf(effect)) {
        const match = /^\s*([A-Z]+)\s*:\s*([+-]?\d+)\s*(.*)$/i.exec(part);
        if (!match) continue;
        const tag = match[1].toUpperCase();
        const rest = match[3].trim().toLowerCase();
        const names = rest === "" || rest === stat || rest === SHORT_STAT[stat].toLowerCase();
        if (tag === (save ? "SAVE" : "ABIL") && names) total += Number(match[2]);
        if (tag === SHORT_STAT[stat] && rest === "") total += Number(match[2]);
      }
    }
    return total;
  }

  // SiegeChar.fireAmmunition: a ranged weapon with an ammunition type fires
  // one of the readied (else carried) ammunition of that type. false: none left.
  function fireAmmunition(recordRow, item, opts) {
    const type = String(item.ammotype ?? "").trim().toLowerCase();
    if (!type || String(item.attacktype ?? "").toLowerCase() !== "ranged") return { ok: true };
    const inventory = recordRow.data.inventorylist ?? {};
    const left = (row) => Math.max(0, num(row.count, 1)) * Math.max(1, num(row.ammoperunit, 1)) - num(row.ammoused, 0);
    const choices = Object.entries(inventory).filter(([, row]) => String(row?.subtype ?? "").toLowerCase() === "ammunition" && String(row.ammotype ?? "").trim().toLowerCase() === type && left(row) > 0);
    const pick = choices.find(([, row]) => num(row.carried, 1) === 2) ?? choices.find(([, row]) => num(row.carried, 1) === 1);
    if (String(opts.SIEGE_AMMO_TRACK ?? "on").toLowerCase() === "off" || table().options?.().bookkeeping?.ammo === false) return { ok: true, ammo: pick?.[1]?.name };
    if (!pick) {
      table().say(`${item.name}: no ${type} left to fire.`, "Combat");
      return { ok: false };
    }
    const [key, row] = pick;
    const per = Math.max(1, num(row.ammoperunit, 1));
    let used = num(row.ammoused, 0) + 1;
    let count = num(row.count, 1);
    if (used >= per) {
      count = Math.max(0, count - 1);
      used = 0;
    }
    table().records.update(recordRow.id, { data: { inventorylist: { [key]: { count, ammoused: used } } } }, table().seat);
    const remaining = count * per - used;
    table().say(`${item.name}: fired ${row.name}, ${remaining} left.`, "Combat");
    table().bookkeeping?.tally(recordRow.id, key, String(row.name), 1);
    return { ok: true, ammo: row.name, left: remaining };
  }

  async function onTurn(entry, opts) {
    // The dying bleed at the start of their turn, once a round.
    if (String(opts?.SIEGE_NEGATIVE_HP_BLEED ?? "off").toLowerCase() === "on" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      const { hp, wounds } = vitals(entry);
      const current = hp - wounds;
      const { dead, dying } = thresholds(opts);
      if (current <= dying && current > dead) {
        entry.bleedRound = state.round;
        await applyWounds(entry, 1, "[DAMAGE] Negative HP bleeding", opts);
      }
    }
  }

  async function initiative(pick, seat) {
    const { engine, game, options: opts } = await options();
    const die = Math.max(2, Math.round(num(opts?.SIEGE_INIT_DIE, 10)));
    const stat = String(opts?.SIEGE_INIT_STAT ?? "").toLowerCase();
    for (const entry of pick) {
      const score = record(entry)?.data?.attributes?.[stat]?.score;
      const bonus = entry.init + (score != null ? engine.abilityBonus(score, game) : 0) + effectBonus(entry, "INIT");
      const extraDice = effectDice(entry, "INIT");
      const formula = bonus === 0 ? `1d${die}${extraDice}` : `1d${die}${extraDice}${bonus > 0 ? "+" : ""}${bonus}`;
      const roll = table().roll(formula, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
      entry.initresult = roll.total;
    }
    changed();
  }

  function weapon(who, weaponKey, seat, engine, game, opts) {
    if (who.recordId) {
      const record = table().records.get(who.recordId);
      if (!record || record.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && record.owner !== seat.name) throw new Error("That is not your character.");
      const item = record.data.inventorylist?.[weaponKey];
      if (!item || !String(item.damage ?? "").trim()) throw new Error("No such weapon.");
      const type = String(item.attacktype ?? "melee").toLowerCase() === "ranged" ? "ranged" : "melee";
      const stat = String(opts[type === "ranged" ? "SIEGE_RANGED_DMG_STAT" : "SIEGE_MELEE_DMG_STAT"] ?? "none").toLowerCase();
      const score = record.data.attributes?.[stat]?.score;
      return {
        actor: record.name,
        name: String(item.name),
        type,
        bonus: num(record.data.attack?.[type]?.total, num(record.data.bth, 0)) + num(item.bthbonus, 0),
        damage: String(item.damage),
        damageBonus: num(item.dmgbonus, 0) + (score != null ? engine.abilityBonus(score, game) : 0),
        dmgtype: String(item.dmgtype ?? ""),
        entry: state.entries.find((entry) => entry.recordId === record.id) ?? null,
        item,
        record,
      };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const record = entry.recordId ? table().records.get(entry.recordId) : null;
    const attack = record?.data?.attacks?.[weaponKey];
    if (!attack) throw new Error("No such attack.");
    return {
      actor: entry.name,
      name: String(attack.name ?? "Attack"),
      type: String(attack.attacktype ?? "melee").toLowerCase() === "ranged" ? "ranged" : "melee",
      bonus: num(record.data.bth, 0) + num(attack.bth, 0),
      damage: String(attack.damage ?? ""),
      damageBonus: num(attack.dmgbonus, 0),
      dmgtype: String(attack.dmgtype ?? ""),
      entry,
    };
  }

  async function attack(plan, from, attackOptions, rolledOn, opts) {
    const source = plan.entry;
    if (plan.item && plan.record) {
      const fired = fireAmmunition(plan.record, plan.item, opts);
      if (!fired.ok) return [{ refused: `no ${plan.item.ammotype} left` }];
    }
    const ctx = { weapon: plan.name, attackType: plan.type, dmgtype: plan.dmgtype ?? "" };
    const extra = krits.cleanExtra(state.kritsExtra);
    const canFumbleThisSwing = (index) => {
      if (extra.multiFumble !== "first") return true;
      if (!source) return index === 0;
      if (state.round > 0) {
        const first = source.attackedRound !== state.round;
        source.attackedRound = state.round;
        return first;
      }
      return index === 0;
    };
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = (source?.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id)).filter(Boolean);
    const results = [];
    const natural = (roll) => roll?.terms?.[0]?.rolls?.[0];
    // CKG Chapter 17: a natural 20 is a critical hit, a natural 1 a fumble.
    // (A natural 20 that still misses the AC is no critical.)
    const krit = async (roll, target, hit = true, allowFumble = true) => {
      const die = natural(roll);
      if (die === 20 && target && hit) return resolveKrit("crit", source, target, plan.type === "ranged", opts, undefined, ctx);
      if (die === 1 && allowFumble) return resolveKrit("fumble", source, target, plan.type === "ranged", opts, undefined, ctx);
      return null;
    };
    if (targets.length === 0) {
      const allowFumble = canFumbleThisSwing(0);
      const atk = plan.bonus + effectBonus(source, "ATK", null, ctx);
      const formula = `1d20${atk >= 0 ? "+" : ""}${atk}`;
      const roll = table().roll(formula, `[ATTACK]${kind} ${plan.name}`, from, false, { result: "NO TARGET", by: plan.actor });
      if (source) spendApplied(source);
      const result = await krit(roll, null, true, allowFumble);
      results.push({ total: roll.total, hit: null, natural: natural(roll), ...(result ? { krit: result } : {}) });
    }
    for (const [index, target] of targets.entries()) {
      const allowFumble = canFumbleThisSwing(index);
      const ac = effectiveAc(target, source);
      const atk = plan.bonus + effectBonus(source, "ATK", target, ctx) + effectBonus(target, "GRANTATK", source, ctx);
      const formula = `1d20${atk >= 0 ? "+" : ""}${atk}`;
      const rolled = table().act(formula, "attack");
      if (source) spendApplied(source);
      spendApplied(target);
      const hit = rolled.total >= ac;
      const label = `[ATTACK]${kind} ${plan.name} [AC ${ac}] [${hit ? "HIT" : "MISS"} ${rolled.total} vs ${ac}] -> [at ${target.name}]`;
      postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: hit ? "HIT" : "MISS", by: plan.actor, against: ac, target: target.name }, plan.entry, target);
      const result = await krit(rolled, target, hit, allowFumble);
      results.push({ target: target.name, total: rolled.total, ac, hit, natural: natural(rolled), ...(result ? { krit: result } : {}) });
    }
    for (const entry of [source, ...targets]) if (entry) spendApplied(entry);
    return results;
  }

  async function damage(plan, from, opts) {
    const ctx = { weapon: plan.name, attackType: plan.type, dmgtype: plan.dmgtype ?? "" };
    const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG", null, ctx);
    let formula = `${plan.damage.replace(/\s+/g, "")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`;
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = (plan.entry?.targets ?? []).map((id) => state.entries.find((entry) => entry.id === id)).filter(Boolean);
    // A critical's mark (maximum, an extra die, doubled...) applies only to its matching weapon & target and is used up.
    let tag = "";
    const firstTargetId = targets.length === 1 ? targets[0].id : null;
    const mark = plan.entry?.effects.find(
      (effect) =>
        krits.isMark(effect.label) &&
        (!effect.weapon || effect.weapon.toLowerCase() === String(plan.name ?? "").toLowerCase()) &&
        (!effect.targetId || !firstTargetId || effect.targetId === firstTargetId),
    );
    if (mark) {
      const marked = krits.markedFormula(plan.damage, bonus, mark.label);
      if (marked) {
        formula = marked.formula;
        tag = ` ${marked.tag}`;
      }
      plan.entry.effects = plan.entry.effects.filter((effect) => effect !== mark);
      changed();
    }
    const card = newCard("damage", plan.dmgtype, plan.name);
    const roll = table().roll(formula, `[DAMAGE]${kind} ${plan.name}${plan.dmgtype ? ` [TYPE: ${plan.dmgtype}]` : ""}${tag}`, from, false, { by: plan.actor, card: card.id });
    // CoreRPG: damage is at least 1 when dice were rolled.
    const amount = Math.max(1, roll.total);
    card.total = amount;
    for (const target of targets) await landOn(card, target, amount, `[DAMAGE] ${plan.name}`, opts);
    if (!targets.length) publish(card);
    spendApplied(plan.entry, true);
    // The table's option: targets clear once the attack's damage is rolled.
    if (plan.entry && table().options?.().clearTargets === "action") {
      plan.entry.targets = [];
      changed();
    }
    return { total: amount, targets: targets.map((target) => target.name) };
  }

  async function save(entry, stat, cl, from, castName, advantage) {
    const { engine, game, options: opts } = await options();
    // "dex" as Map Studio's traps write it: the attribute it stands for.
    const short = String(stat ?? "").trim().toLowerCase();
    stat = STATS.find((name) => name === short || (short.length >= 3 && name.startsWith(short))) ?? stat;
    if (!STATS.includes(stat)) throw new Error("Pick an attribute.");
    const linked = record(entry);
    const data = linked?.data ?? {};
    let score = 10;
    let prime = false;
    let level = 0;
    if (linked?.type === "character") {
      score = num(data.attributes?.[stat]?.score, 10);
      prime = num(data.attributes?.[stat]?.prime, 0) === 1;
      level = num(data.level, 0);
    } else {
      const set = String(data.primeset ?? "").toLowerCase();
      prime = set === "both" || (set === "physical" && PHYSICAL.has(stat)) || (set === "mental" && !PHYSICAL.has(stat));
      level = Number(/^(\d+)/.exec(String(data.hd ?? ""))?.[1] ?? 0);
    }
    const bonus = siegeEffect(entry, stat, true);
    const addLevel = String(opts.SIEGE_ADD_LEVEL ?? "on").toLowerCase() === "on";
    const modifier = engine.abilityBonus(score, game) + (addLevel ? level : 0) + bonus;
    const rolled = table().act(`1d20${modifier >= 0 ? "+" : ""}${modifier}`, castName ? "none" : "save");
    // The modifier box's numbers count in the verdict as on the card.
    const added = (rolled.mods ?? []).reduce((sum, mod) => sum + (Number(mod.value) || 0), 0);
    const result = engine.check({ d20: natural(rolled), score, prime, level, addLevel, cl: Math.round(num(cl, 0)), bonus: bonus + added }, game);
    const label = `[SAVE] ${castName ? `${castName} (${stat[0].toUpperCase()}${stat.slice(1)})` : `${stat[0].toUpperCase()}${stat.slice(1)}`} (${prime ? "Prime" : "Secondary"}) [CB ${result.cb} CL ${Math.round(num(cl, 0))} CC ${result.cc}]${bonus ? ` [EFFECT ${bonus > 0 ? "+" : ""}${bonus}]` : ""} [${result.success ? "SUCCESS" : "FAILURE"} ${result.total} vs ${result.cc}]`;
    table().postRoll(rolled, label, from ?? entry.name, Boolean(entry.hidden), { result: result.success ? "SAVED" : "FAILED", by: entry.name });
    spendApplied(entry, true);
    return { name: entry.name, success: result.success, total: result.total, cc: result.cc };
  }

  return {
    loadOptions, onTurn,
    woundLimits: (opts) => ({ dead: num(opts?.SIEGE_HP_DEAD, -10), dying: num(opts?.SIEGE_HP_DYING, -7) }),
    skipMode: (opts) => opts?.SIEGE_SKIP_UNCONSCIOUS,
    initiativeDie: (opts) => opts?.SIEGE_INIT_DIE,
    capHealing(value, current, opts) {
      const capped = String(opts?.SIEGE_NEGATIVE_HEAL_CAP ?? "off").toLowerCase() === "on";
      return capped && current < 0 && current >= -6 ? Math.min(value, -current) : value;
    },
    initialBonus: (source) => num(source?.data?.initiative?.misc, 0),
    npcView: (entry, rec) => ({ attacks: Object.entries(rec.data?.attacks ?? {}).map(([key, attack]) => ({ key, name: String(attack.name ?? "Attack"), bonus: num(rec.data?.bth, 0) + num(attack.bth, 0), damage: String(attack.damage ?? "") })) }),
    initiative, attackVsAC: true, weapon, attack, damage, save,
  };
}

module.exports = { create };
