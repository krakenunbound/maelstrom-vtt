// Combat rules for Apeira Astra and Traveller.
function create(services, traveller) {
  const {
    applyWounds, canFumbleSwing, changed, effectBonus, effectDice, find, health, landOn, mustGM, newCard, num,
    options, record, resolveModuleKrit, shipDistance, spending, state, table, targetsOf, vitals,
  } = services;

  const rs = require("../../shared/starships/rules.mjs");

  // --- Starships ----------------------------------------------------------------
  // A ship's weapon fired at the ship it targets: 2d6 + the gunner's task DM
  // (else -3) + the weapon's DM + fire control (sensors and computer, less
  // their criticals) + the range's DM, against 8. A hit does the weapon's dice
  // + the Effect - the target's armour (less AP) to its hull; an Effect of 6+
  // that does damage is a critical hit (2d6: the system, one more severity).
  async function shipAttack(shipId, weaponKey, targetId, range, seat, from, arc = "") {
    const ships = require("../starships.cjs");
    const source = find(shipId);
    const ship = record(source);
    if (ship?.type !== "starship") throw new Error("That is not a ship on the tracker.");
    const data = rs.derive(ship.data);
    const weapon = data.weapons[weaponKey];
    if (!weapon) throw new Error("No such weapon on that ship.");
    if (weapon.disabled) throw new Error(`${weapon.name} is disabled.`);
    if (health(source).status === "Destroyed") throw new Error(`${ship.name} is destroyed.`);
    const gunner = weapon.gunner ? table().records.get(weapon.gunner) : null;
    if (seat.role !== "dm" && (!gunner || gunner.owner !== seat.name)) throw new Error("Only the weapon's gunner (or the GM) fires it.");
    const target = targetId ? find(targetId) : targetsOf(source)[0];
    if (!target) throw new Error("Target a ship first.");
    // "By the map": the two ships' tokens, the squares between them as a band.
    if (!range || String(range).toLowerCase() === "map") {
      const squares = shipDistance(source, target);
      if (squares === null) throw new Error("Both ships need tokens on the map for its range (or give the range band).");
      range = rs.bandForSquares(squares);
    }
    if (rs.rangeIndex(range) > rs.rangeIndex(weapon.range)) throw new Error(`${weapon.name} reaches ${weapon.range} at most.`);
    const useSsd = Boolean(arc) && String(arc).toLowerCase() !== "classic";
    const overheat = useSsd && data.ssd?.heat && data.ssd.heat.used >= data.ssd.heat.threshold ? -2 : 0;
    const crew = await ships.stationDm(table(), "gunner", weapon.gunner);
    const band = rs.RANGES[rs.rangeIndex(range)][0];
    const dm = crew.dm + weapon.dm + data.fireControl + rs.rangeDm(band) + effectBonus(source, "ATK") + overheat;
    const rolled = table().act(`2d6${dm ? `${dm > 0 ? "+" : ""}${dm}` : ""}`, "attack");
    const effect = rolled.total - 8;
    const hit = effect >= 0;
    const name = from || crew.who?.name || ship.name;
    // Track weapon firing heat on the shooter's SSD when tactical arc combat is active.
    if (useSsd && typeof rs.weaponHeat === "function" && data.ssd?.heat) {
      const heatCost = rs.weaponHeat(weapon.name);
      const nextSsd = structuredClone(data.ssd);
      nextSsd.heat.used = Math.min(nextSsd.heat.max, nextSsd.heat.used + heatCost);
      table().records.update(ship.id, { data: rs.derive({ ...ship.data, ssd: nextSsd }) }, table().seat, { replace: true });
    }
    table().postRoll(rolled, `[SHIP ATTACK] ${ship.name}: ${weapon.name} (${crew.who ? crew.label : "no gunner"}) [${band}${rs.rangeDm(band) ? ` ${rs.signed(rs.rangeDm(band))}` : ""}${overheat ? ", OVERHEAT -2" : ""}] [${hit ? "HIT" : "MISS"} ${rolled.total} vs 8, Effect ${rs.signed(effect)}] -> [at ${target.name}]`, name, Boolean(target.hidden), { result: hit ? "HIT" : "MISS", by: ship.name, against: 8, target: target.name });
    if (!hit) {
      changed();
      return { hit: false, total: rolled.total, effect };
    }
    const struck = record(target);
    const damage = table().roll(rs.diceOf(weapon.damage), `[SHIP DAMAGE] ${weapon.name} -> [at ${target.name}]`, name, Boolean(target.hidden), { by: ship.name });
    const { options: opts } = await options();
    let amount = 0;
    let ssdReport = null;
    if (useSsd && struck?.type === "starship" && typeof rs.applySsdHit === "function") {
      const raw = Math.max(0, damage.total + effect);
      const hitArc = String(arc).toLowerCase() === "auto" ? struck.data?.ssd?.facing ?? "fore" : String(arc).toLowerCase();
      const res = rs.applySsdHit(struck.data, hitArc, raw, weapon.ap);
      // Persist shields/armour/structure bubbles & any hull breach without double-counting hull damage (applyWounds updates hull).
      const synced = rs.derive({ ...res.data, hull: { ...res.data.hull, damage: struck.data?.hull?.damage ?? 0 } });
      table().records.update(struck.id, { data: synced }, table().seat, { replace: true });
      amount = res.hullDamage;
      ssdReport = { arc: res.arc, shieldHit: res.shieldHit, armourHit: res.armourHit, structureHit: res.structureHit, breachedCompartment: res.breachedCompartment, shieldDown: res.shieldDown };
      const arcLabel = res.arc[0].toUpperCase() + res.arc.slice(1);
      const parts = [];
      if (res.shieldHit) parts.push(`${res.shieldHit} Shields`);
      if (res.armourHit) parts.push(`${res.armourHit} Armour`);
      if (res.hullDamage) parts.push(`${res.hullDamage} Hull`);
      const compLabel = rs.SSD_COMPARTMENTS?.find((c) => c.key === res.breachedCompartment)?.label ?? res.breachedCompartment;
      table().say(`[SSD IMPACT] ${target.name} (${arcLabel} arc): ${parts.join(", ") || "0 damage"}${res.shieldDown ? " — SHIELDS DOWN!" : ""}${res.breachedCompartment ? ` — HULL BREACH IN ${compLabel.toUpperCase()}!` : ""}`, "Combat", Boolean(target.hidden));
      if (amount > 0) await applyWounds(target, amount, `[SHIP DAMAGE] ${weapon.name} (${arcLabel} arc, past shields & armour)`, opts);
    } else {
      const armour = Math.max(0, vitals(target).ac - weapon.ap);
      amount = Math.max(0, damage.total + effect - armour);
      if (amount > 0) await applyWounds(target, amount, `[SHIP DAMAGE] ${weapon.name} (+${effect} Effect${armour ? `, -${armour} armour` : ""})`, opts);
      else table().say(`[SHIP DAMAGE] ${weapon.name} -> ${target.name}: stopped by its armour`, "Combat", Boolean(target.hidden));
    }
    let critical = null;
    const struckNow = record(target);
    if (effect >= 6 && amount > 0 && struckNow?.type === "starship" && health(target).status !== "Destroyed") {
      const where = table().dice.roll("2d6").total;
      const [, system, label] = rs.criticalFor(where);
      const severity = Math.min(6, num(struckNow.data?.criticals?.[system], 0) + 1);
      const update = { criticals: { ...(struckNow.data?.criticals ?? {}), [system]: severity } };
      // A weapon critical: a weapon of the target's disabled (destroyed from severity 2).
      if (system === "weapon") {
        const live = Object.entries(struckNow.data?.weapons ?? {}).filter(([, item]) => !item.disabled);
        if (live.length) update.weapons = { ...struckNow.data.weapons, [live[0][0]]: { ...live[0][1], disabled: true } };
      }
      table().records.update(struckNow.id, { data: rs.derive({ ...struckNow.data, ...update }) }, table().seat, { replace: true });
      critical = { roll: where, system, severity };
      table().say(`[CRITICAL HIT] ${target.name}: ${label} (2d6 = ${where}), severity ${severity}: ${rs.CRITICAL_WORDS[system](severity)}.`, "Combat", Boolean(target.hidden));
      // A hull critical: its severity in dice of more hull damage.
      if (system === "hull") {
        const more = table().roll(`${severity}d6`, `[SHIP DAMAGE] ${target.name}: hull critical`, "Combat", Boolean(target.hidden));
        await applyWounds(target, more.total, "[SHIP DAMAGE] hull critical", opts);
      }
    }
    if (table().options?.().clearTargets === "action") source.targets = [];
    changed();
    return { hit: true, total: rolled.total, effect, damage: amount, critical, ...(ssdReport ? { ssd: ssdReport } : {}) };
  }

  function shipView(ship, seat) {
    const data = ship.data ?? {};
    const nameOf = (id) => (id ? table().records.get(id)?.name ?? "" : "");
    const ownerOf = (id) => (id ? table().records.get(id)?.owner ?? "" : "");
    return {
      record: ship.id,
      thrust: num(data.thrust, 0),
      criticals: data.criticals ?? {},
      weapons: Object.entries(data.weapons ?? {}).map(([key, weapon]) => ({ key, name: weapon.name, damage: weapon.damage, range: weapon.range, gunner: weapon.gunner ?? "", gunnerName: nameOf(weapon.gunner), mine: seat.role === "player" && ownerOf(weapon.gunner) === seat.name, disabled: Boolean(weapon.disabled) })),
    };
  }

  function onRound() {
    // Starship Tactical SSD round tick: open hull breaches drain O2; reactors cool down.
    if (state.round > 1 && typeof rs?.tickSsdRound === "function") {
      for (const entry of state.entries) {
        const rec = record(entry);
        if (rec?.type !== "starship" || health(entry).status === "Destroyed") continue;
        const ticked = rs.tickSsdRound(rec.data);
        if (ticked.openBreaches > 0 || ticked.cooled > 0) {
          table().records.update(rec.id, { data: ticked.data }, table().seat, { replace: true });
          if (ticked.openBreaches > 0) {
            table().say(`[LIFE SUPPORT] ${rec.name}: ${ticked.openBreaches} unsealed hull breach${ticked.openBreaches > 1 ? "es" : ""} -> O2 ${ticked.oxygenLeft}/${ticked.data.ssd.oxygen.max}${ticked.oxygenLeft <= 0 ? " — OXYGEN DEPLETED!" : ""}.`, "Combat", Boolean(entry.hidden));
          }
        }
      }
    }
  }

  const ra = require("../../shared/astra/rules.mjs");

  const rm = require("../../shared/mgt2/rules.mjs");

  const physicalOf = (entry) => {
    if (!rm) return null;
    const linked = record(entry);
    if (linked?.type === "character") return Object.fromEntries(rm.PHYSICAL.map((stat) => [stat, num(linked.data?.characteristics?.[stat]?.score, 0)]));
    return linked ? rm.npcScores(linked.data) : null;
  };

  // --- Traveller ----------------------------------------------------------------
  // A Traveller's weapon (its sheet's attacks, worked out from its current
  // characteristics) or an NPC's (its weapons, by their place in the list).
  function weaponMgt(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const attacks = rm.derive(linked.data).attacks;
      const attack = attacks[key] ?? Object.values(attacks).find((item) => item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon.");
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, ap: attack.ap, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attacks = rm.npcStats(record(entry)?.data ?? {}).attacks;
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, ap: attack.ap, entry };
  }

  // --- Apeira Astra -------------------------------------------------------------
  function weaponAstra(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const attack = linked.data.attacks?.[key] ?? (linked.data.inventorylist?.[key] && ra ? ra.weaponAttack(linked.data, linked.data.inventorylist[key]) : null);
      if (!attack) throw new Error("No such weapon.");
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attack = ra.npcAttacks(record(entry)?.data)[key];
    if (!attack) throw new Error("No such attack.");
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.damage, damageBonus: 0, entry };
  }
  async function attackAstra(plan, from, opts = {}) {
    const source = plan.entry;
    // Down (0 Stamina) is out of the fight; the dead do not act (Traveller: the unconscious neither).
    const state0 = source ? health(source).status : "";
    if (state0 === "Down" || state0 === "Dead" || state0 === "Unconscious") throw new Error(`${source.name} is ${state0.toLowerCase()} and cannot attack.`);
    const atk = plan.bonus + effectBonus(source, "ATK");
    const formula = `2d6${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK")}`;
    const results = [];
    const targets = targetsOf(source);
    // A new attack forgets the last one's hits; with no targets, the next damage lands on whoever is targeted then.
    if (source) source.effectOn = targets.length ? {} : null;
    if (targets.length === 0) {
      const allowFumble = canFumbleSwing(source, 0);
      const roll = table().roll(formula, `[ATTACK] ${plan.name}`, from, false, { result: "NO TARGET", by: plan.actor });
      const effect = roll.total - 8;
      const krit = traveller && effect <= -6 && allowFumble ? await resolveModuleKrit("fumble", source, null, plan, opts) : null;
      results.push({ total: roll.total, hit: null, effect, ...(krit ? { krit } : {}) });
    }
    for (const [index, target] of targets.entries()) {
      const allowFumble = canFumbleSwing(source, index);
      const rolled = table().act(formula, "attack");
      const effect = rolled.total - 8;
      const hit = effect >= 0;
      const armour = Math.max(0, vitals(target).ac - num(plan.ap, 0));
      table().postRoll(rolled, `[ATTACK] ${plan.name} [${hit ? "HIT" : "MISS"} ${rolled.total} vs 8, Effect ${effect >= 0 ? "+" : ""}${effect}]${hit && armour ? ` [ARMOUR ${armour}${plan.ap ? `, AP ${plan.ap}` : ""}]` : ""} -> [at ${target.name}]`, from, Boolean(target.hidden), { result: hit ? "HIT" : "MISS", by: plan.actor, against: 8, target: target.name });
      if (source && hit) source.effectOn[target.id] = effect;
      const krit = traveller && effect >= 6
        ? await resolveModuleKrit("crit", source, target, plan, opts)
        : traveller && effect <= -6 && allowFumble
          ? await resolveModuleKrit("fumble", source, target, plan, opts)
          : null;
      results.push({ target: target.name, total: rolled.total, hit, effect, ...(krit ? { krit } : {}) });
    }
    changed();
    return results;
  }
  // The damage: the weapon's dice once, then each target hit takes it plus the
  // attack's Effect, less its armour.
  async function damageAstra(plan, from, opts) {
    const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG");
    const formula = `${plan.damage.replace(/\s+/g, "")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`;
    const hitOn = plan.entry?.effectOn ?? null;
    const targets = targetsOf(plan.entry).filter((target) => !hitOn || target.id in hitOn);
    const card = newCard("damage", "", plan.name);
    const roll = table().roll(formula, `[DAMAGE] ${plan.name}`, from, false, { by: plan.actor, card: card.id });
    card.total = Math.max(0, roll.total);
    const out = [];
    for (const target of targets) {
      const effect = Math.max(0, num(hitOn?.[target.id], 0));
      // Armour's protection, less the weapon's AP (Traveller).
      const armour = Math.max(0, vitals(target).ac - num(plan.ap, 0));
      const amount = Math.max(0, roll.total + effect - armour);
      if (amount > 0) await landOn(card, target, amount, `[DAMAGE] ${plan.name}${effect ? ` (+${effect} Effect)` : ""}${armour ? ` (-${armour} armour)` : ""}`, opts);
      else table().say(`[DAMAGE] ${plan.name} -> ${target.name}: stopped by armour`, "Combat", Boolean(target.hidden));
      out.push({ target: target.name, damage: amount });
    }
    if (plan.entry) plan.entry.effectOn = null;
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    changed();
    return { total: roll.total, targets: out };
  }
  // A characteristic check in a fight (2d6 + its modifier + cl's shift, against 8).
  // A Traveller NPC's DM: its Endurance, Strength or Dexterity as the damage has left it.
  function mgtNpcDm(entry, linked, key) {
    const scores = rm.npcScores(linked?.data);
    if (!scores) return 0;
    const now = rm.PHYSICAL.includes(key) ? rm.physicalNow(scores, vitals(entry).wounds)[key] : scores[key];
    return rm.dm(now ?? 7);
  }
  async function saveAstra(entry, stat, shift, from) {
    const linked = record(entry);
    const rules = traveller ? rm : ra;
    const key = traveller ? String(stat ?? "").toLowerCase().slice(0, 3) : String(stat ?? "").toLowerCase();
    // Traveller: a character's DM from its current characteristic (a wounded Strength is weaker).
    const modifier = linked?.type === "character" ? num((traveller ? rm.derive(linked.data) : linked.data)?.characteristics?.[key]?.dm, 0) : traveller ? mgtNpcDm(entry, linked, key) : num(ra.dm(linked?.data?.characteristics?.[key]?.score ?? 7), 0);
    const total = modifier + num(shift, 0) + effectBonus(entry, "SAVE");
    const rolled = table().act(`2d6${total ? `${total > 0 ? "+" : ""}${total}` : ""}`, "check");
    const success = rolled.total >= 8;
    table().postRoll(rolled, `[CHECK] ${rules.STAT_NAMES[key] ?? key} [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs 8]`, from || entry.name, Boolean(entry.hidden), { result: success ? "SUCCESS" : "FAILURE", by: entry.name, against: 8 });
    return { total: rolled.total, success };
  }

  async function initiative(pick, seat, extra) {
    // Apeira Astra: 2d6 + Reflex modifier + Tactics; Traveller: 2d6 + the better of DEX and INT DM (a creature's from its record).
    for (const entry of pick) {
      const linked = record(entry);
      let bonus = linked?.type === "character" ? num((traveller ? rm.derive(linked.data) : linked.data)?.initiative?.total, 0) : entry.init;
      // A ship: the pilot's task DM + its Thrust.
      if (linked?.type === "starship") bonus = (await require("../starships.cjs").stationDm(table(), "pilot", linked.data?.crew?.pilot)).dm + num(linked.data?.thrust, 0) + num(entry.init, 0);
      const roll = table().roll(`2d6${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`, `[INIT] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
      entry.initresult = roll.total;
    }
    changed();
  }

  function limitToHp({ entry, before, linked, delta, opts, wasStable, wounds }) {
    if (delta < 0 && before.wounds > before.hp) wounds = before.hp + delta;
    wounds = Math.max(0, Math.min(before.hp, wounds));
    return wounds;
  }

  function limitToGrit({ entry, before, linked, delta, opts, wasStable, wounds }) {
    const character = linked?.type === "character";
    const grit = character ? Math.max(1, num(linked.data?.characteristics?.grit?.score, 7)) : 0;
    if (delta < 0 && before.wounds > before.hp) wounds = before.hp + delta;
    wounds = Math.max(0, Math.min(before.hp + grit, wounds));
    return wounds;
  }

  async function heal(entry, value, opts) {
    const { wounds } = vitals(entry);
    if (health(entry).status === "Dead") {
      table().say("Healing cannot restore the dead.", "Combat", true);
      return;
    }
    await applyWounds(entry, -Math.min(value, wounds), "[HEAL]", opts);
  }

  return {
    shipAttack, shipView, onRound,
    defaultAC: 0, physicalOf, bodyState: rm.bodyState, initiative, heal,
    setup: (source) => (traveller ? rm : ra).npcStats(source.data),
    npcView(entry, rec) {
      if (!traveller) {
        const attacks = Object.entries(ra.npcAttacks(rec.data)).map(([key, attack]) => ({
          key, name: attack.name, bonus: attack.bonus, damage: attack.damage,
        }));
        return { attacks };
      }
      return { attacks: rm.npcStats(rec.data).attacks.map((attack, index) => ({
        key: String(index), name: attack.name, bonus: attack.bonus,
        damage: attack.damage + (attack.ap ? " AP " + attack.ap : ""),
      })) };
    },
    adjustWounds: traveller ? limitToHp : limitToGrit,
    weapon: traveller ? weaponMgt : weaponAstra,
    attack: (plan, from, _attackOptions, rolledOn, opts = {}) => spending(rolledOn, attackAstra(plan, from, opts), false),
    damage: (plan, from, opts) => spending(plan.entry, damageAstra(plan, from, opts)),
    save: (entry, stat, cl, from) => spending(entry, saveAstra(entry, stat, cl, from)),
  };
}

function restoreEntry(raw) {
  return {
    effectOn: raw.effectOn && typeof raw.effectOn === "object" ? Object.fromEntries(Object.entries(raw.effectOn).slice(0, 20).filter(([, value]) => Number.isFinite(Number(value))).map(([key, value]) => [String(key).slice(0, 40), Math.round(Number(value))])) : null,
  };
}

module.exports = { create, restoreEntry };
