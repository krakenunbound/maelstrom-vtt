// Combat rules for D&D 5E and Descending Darkness.
function create(services) {
  const {
    FROZEN, SHORT_TYPE, STATS, applyWounds, bleeds, canFumbleSwing, changed, deathSaves, downStatus, dropHeld,
    dropMissed, effectAppliesTo, effectBonus, effectiveAc, effectDice, find, frozen, gmSecret, hasCondition,
    healBy, health, hostile, landOn, landMany, livePartsOf, markUsed, mustGM, natural, newCard, num, owner,
    pickTargets, postResult, publish, putEffect, record, resolveModuleKrit, resultsShown, rollD20, setDeathSaves,
    shipDistance, spendApplied, state, table, targetsOf, vitals,
  } = services;

  // Tales of the Valiant optional Luck rule (HRLUCK === "tov"): failing an attack or save grants +1 Luck (max 5).
  function grantTovLuckOnFail(entry) {
    if (String(table().houseRule?.("HRLUCK") ?? "") !== "tov") return;
    const rec = record(entry);
    if (!rec || rec.type !== "character") return;
    const cur = Math.max(0, Math.round(Number(rec.data?.luck) || 0));
    if (cur >= 5) return;
    const next = cur + 1;
    table().records.update(rec.id, { data: { ...rec.data, luck: next } }, table().seat, { replace: true });
    table().say?.(`[LUCK] ${rec.name} gains 1 Luck (${next} of 5) from a failed roll.`, "Combat", Boolean(entry?.hidden));
  }

  // Attack advantage and disadvantage from ADVATK, DISATK, the target's GRANTADVATK and GRANTDISATK (each may name melee or ranged), the conditions (an
  // attacker blinded, frightened, poisoned, prone or restrained has disadvantage, an invisible one advantage; a
  // target blinded, paralyzed, petrified, restrained, stunned or unconscious grants advantage, an invisible one
  // disadvantage, a prone one advantage within 5 feet and disadvantage beyond), the house rule that a ranged attack
  // next to an enemy has disadvantage (HRFFM), and 2014 Exhaustion 3+. Both cancel out.
  function attackEdge(source, target, plan) {
    const ranged = plan.type === "ranged";
    const notes = [];
    let adv = false;
    let dis = false;
    const tagged = (entry, tag, against) => {
      let hit = false;
      for (const effect of entry?.effects ?? []) {
        if (!effectAppliesTo(effect, against)) continue;
        const matched = livePartsOf(effect).some((part) => {
          const match = new RegExp("^\\s*" + tag + "\\s*(?::\\s*(.*))?$", "i").exec(part);
          if (!match) return false;
          const only = String(match[1] ?? "").trim().toLowerCase();
          return !only || (ranged ? /ranged/.test(only) : /melee/.test(only)) || !/melee|ranged/.test(only);
        });
        if (matched) {
          hit = true;
          markUsed(entry, effect);
        }
      }
      return hit;
    };
    if (tagged(source, "ADVATK", target) || tagged(target, "GRANTADVATK", source)) adv = true;
    if (tagged(source, "DISATK", target) || tagged(target, "GRANTDISATK", source)) dis = true;
    if (["blinded", "frightened", "poisoned", "prone", "restrained"].some((name) => hasCondition(source, name))) dis = true;
    if (hasCondition(source, "invisible")) adv = true;
    if (target) {
      if (frozen(target) || ["blinded", "restrained"].some((name) => hasCondition(target, name))) adv = true;
      if (hasCondition(target, "invisible")) dis = true;
      if (hasCondition(target, "prone")) {
        const near = source ? shipDistance(source, target) : null;
        if ((near ?? (ranged ? 2 : 0)) <= 0) adv = true;
        else dis = true;
      }
    }
    // A ranged attack with an enemy (not incapacitated) within 5 feet, unless a feat says otherwise.
    if (ranged && source && !hasCondition(source, "invisible") && table().houseRule?.("HRFFM")) {
      const feats = JSON.stringify(record(source)?.data?.feats ?? []).toLowerCase();
      const spell = plan.spell === true;
      const exempt = (spell ? /spell sniper/.test(feats) : /sharpshooter/.test(feats)) || /crossbow expert/.test(feats);
      const menaced = state.entries.some((other) => other !== source && other.faction !== source.faction && other.faction !== "neutral" && !frozen(other) && !hasCondition(other, "incapacitated") && shipDistance(source, other) === 0);
      if (menaced && !exempt) {
        dis = true;
        notes.push("[RANGED ATTACK NEXT TO ENEMY]");
      }
    }
    // 2014 rules: Exhaustion 3 or more gives disadvantage on attacks.
    if (source && table().houseRule?.("GAVE") === "2014" && !table().houseRule?.("HREX") && num(record(source)?.data?.exhaustion, 0) >= 3) dis = true;
    return { advantage: adv && !dis, disadvantage: dis && !adv, notes };
  }

  // A character's FG weapon options (its sheet's weapon block): critrange or critdicebonus, melee or ranged.
  function weaponOption(plan, option, fallback) {
    const sheet = plan.entry ? record(plan.entry)?.data : null;
    const value = Number(sheet?.weapon?.[option]?.[plan.type === "ranged" ? "ranged" : "melee"]);
    return Number.isFinite(value) && value !== 0 ? value : fallback;
  }

  // Doubles every die in a formula (a critical hit): 1d8+3 -> 2d8+3.
  const doubled = (formula) => formula.replace(/(\d*)d(\d+)/g, (_, count, sides) => `${(Number(count) || 1) * 2}d${sides}`);

  function endConcentration(holderId, why) {
    const linked = table().records.get(holderId);
    const npcEntry = state.entries.find((entry) => entry.id === holderId);
    const spell = linked?.type === "character" ? String(linked.data?.concentration ?? "").trim() : String(npcEntry?.concentration ?? "").trim();
    if (linked?.type === "character" && spell) table().records.update(linked.id, { data: { concentration: "" } }, table().seat);
    if (npcEntry && npcEntry.concentration) delete npcEntry.concentration;
    const removed = dropHeld(holderId);
    const who = linked?.name ?? npcEntry?.name ?? "?";
    const hidden = Boolean(npcEntry?.hidden ?? state.entries.find((entry) => entry.recordId === holderId)?.hidden);
    if (spell || removed) table().say(`${who} loses concentration${spell ? ` on ${spell}` : ""}${why ? ` (${why})` : ""}.`, "Combat", hidden);
    changed();
  }

  function refresh(entry) {
    // FG 5E's recharge: each spent power marked "Recharge N" (or N-6) rolls a d6 at the start of its turn; N or more, it is back.
    for (const name of [...(entry.spent ?? [])]) {
      const at = /recharge\s*(\d)/i.exec(name);
      if (!at) continue;
      const rolled = table().roll("1d6", `[RECHARGE] ${entry.name}: ${name}`, "Combat", true);
      if (rolled.total >= Number(at[1])) {
        entry.spent = entry.spent.filter((item) => item !== name);
        table().say(`[RECHARGE] ${entry.name}: ${name} is ready again (${rolled.total}).`, "Combat", true);
      }
    }
    if (entry.spent && !entry.spent.length) delete entry.spent;
  }

  async function onTurn(entry, opts) {
    // Descending Darkness: a dying character loses a Health at its turn, once a round.
    if (bleeds() && health(entry).status === "Dying" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      entry.bleedRound = state.round;
      await applyWounds(entry, 1, "[DAMAGE] Bleeding out", opts);
    }
  }

  const r5 = require("../../shared/dnd5e/rules.mjs");

  // --- D&D 5E -----------------------------------------------------------------
  // A creature's attack: a character's weapon (its sheet's attacks) or an NPC's action.
  function weapon5e(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const attack = linked.data.attacks?.[key] ?? (linked.data.inventorylist?.[key] ? r5.weaponAttack(linked.data, linked.data.inventorylist[key]) : null);
      if (!attack) throw new Error("No such weapon.");
      return { actor: linked.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: attack.dice ?? attack.damage, damageBonus: num(attack.damageBonus, 0), dmgtype: attack.dmgtype, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const attack = r5.npcAttacks(record(entry)?.data)[key];
    if (!attack) throw new Error("No such attack.");
    const dice = /^(\d*d\d+)([+-]\d+)?$/.exec(attack.damage);
    return { actor: entry.name, name: attack.name, type: attack.type, bonus: attack.bonus, damage: dice ? dice[1] : attack.damage, damageBonus: dice?.[2] ? Number(dice[2]) : 0, dmgtype: attack.dmgtype, extra: attack.extra ?? [], entry };
  }

  function mustAct(entry) {
    if (!entry) return;
    const status = health(entry).status;
    const why = ["Dying", "Unconscious", "Dead"].includes(status) ? status : [...FROZEN, "incapacitated"].find((name) => hasCondition(entry, name));
    if (why) throw new Error(`${entry.name} is ${why.toLowerCase()} and cannot act.`);
  }

  async function attack5e(plan, from, _attackOptions, _rolledOn, opts = {}) {
    const source = plan.entry;
    mustAct(source);
    const formulaFor = (target, advantage, disadvantage = false) => {
      const atk = plan.bonus + effectBonus(source, "ATK", target);
      return `${advantage ? "2d20kh1" : disadvantage ? "2d20kl1" : "1d20"}${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK", target)}`;
    };
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const results = [];
    const targets = targetsOf(source);
    // A new attack forgets the last one's hits and criticals (FG clears its crit state here).
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      const allowFumble = canFumbleSwing(source, 0);
      const roll = table().roll(formulaFor(null, false), `[ATTACK]${kind} ${plan.name}`, from, false, { result: "NO TARGET", by: plan.actor });
      const die = natural(roll);
      const krit = die === 1 && allowFumble ? await resolveModuleKrit("fumble", source, null, plan, opts) : null;
      results.push({ total: roll.total, hit: null, natural: die, ...(krit ? { krit } : {}) });
    }
    for (const [index, target] of targets.entries()) {
      const allowFumble = canFumbleSwing(source, index);
      const ac = effectiveAc(target);
      // FG's advantage and disadvantage on this attack (effects, conditions, range, house rules).
      const edge = attackEdge(source, target, plan);
      const advantage = edge.advantage;
      const rolled = table().act(formulaFor(target, advantage, edge.disadvantage), "attack");
      const die = natural(rolled);
      // FG's weapon options: a character's critical range (Champion's 19-20), melee and ranged apart.
      const critOn = weaponOption(plan, "critrange", 20);
      let crit = die >= Math.max(2, Math.min(20, critOn));
      const hit = crit || (die !== 1 && rolled.total >= ac);
      // FG: a hit on a Paralyzed or Unconscious creature within 5 feet is a critical
      // (Kraken takes a melee attack as within 5 feet).
      const converted = hit && !crit && plan.type === "melee" && (downStatus(target) || hasCondition(target, "unconscious") || hasCondition(target, "paralyzed"));
      if (converted) crit = true;
      const verdict = crit ? "CRITICAL HIT" : die === 1 ? "AUTOMATIC MISS" : hit ? "HIT" : "MISS";
      const label = `[ATTACK]${kind} ${plan.name}${advantage ? " [ADVANTAGE]" : edge.disadvantage ? " [DISADVANTAGE]" : ""}${edge.notes.length ? ` ${edge.notes.join(" ")}` : ""} [AC ${ac}] [${verdict} ${rolled.total} vs ${ac}]${converted ? " [CONVERTED TO CRIT]" : ""} -> [at ${target.name}]`;
      postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: crit ? "CRITICAL" : hit ? "HIT" : "MISS", by: plan.actor, against: ac, target: target.name }, plan.entry, target);
      if (source) source.hitOn[target.id] = crit ? "crit" : hit ? "hit" : "miss";
      if (!hit) grantTovLuckOnFail(plan.entry);
      const krit = crit ? await resolveModuleKrit("crit", source, target, plan, opts) : die === 1 && allowFumble ? await resolveModuleKrit("fumble", source, target, plan, opts) : null;
      results.push({ target: target.name, total: rolled.total, ac, hit, crit, natural: die, advantage, disadvantage: edge.disadvantage, ...(krit ? { krit } : {}) });
    }
    dropMissed(source, results.length);
    for (const entry of [source, ...targets]) spendApplied(entry);
    changed();
    return results;
  }
  // 5E damage types against a creature: its record's damage immunities,
  // resistances and vulnerabilities (FG 5E's NPC fields, "fire; bludgeoning,
  // piercing, and slashing from nonmagical attacks"; the qualifier is not
  // checked) and its effects' IMMUNE: / RESIST: / VULN: components. Immune 0,
  // resistant half (rounded down), vulnerable double; "all" names every type.

  async function damage5e(plan, from, opts) {
    mustAct(plan.entry);
    // FG 5E's fixed NPC damage (NPCD "fixed"): an NPC's dice become their average, half the die and every second die
    // one more (2d6 is 7), counted across the roll; a critical's extra dice are still rolled.
    const fixedNpc = table().houseRule?.("NPCD") === "fixed" && record(plan.entry)?.type !== "character";
    const fixedOf = (formula) => {
      let count = 0;
      return formula.replace(/(\d*)d(\d+)/gi, (_whole, times, sides) => {
        let sum = 0;
        for (let i = 0; i < Math.max(1, Number(times) || 1); i++) {
          count += 1;
          sum += Math.floor(Number(sides) / 2) + (count % 2 === 0 ? 1 : 0);
        }
        return String(sum);
      });
    };
    const diceOnly = (formula) => (formula.match(/[+-]?\d*d\d+/gi) ?? []).join("").replace(/^\+/, "");
    const baseFor = (target, crit = false) => {
      const bonus = plan.damageBonus + effectBonus(plan.entry, "DMG", target);
      const own = plan.damage.replace(/\s+/g, "");
      const dice = fixedNpc ? `${fixedOf(own)}${crit && diceOnly(own) ? `+${diceOnly(own)}` : ""}` : own;
      return `${dice}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}${effectDice(plan.entry, "DMG", target)}`;
    };
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    const missed = hitOn ? all.filter((target) => !(target.id in hitOn) || hitOn[target.id] === "miss") : [];
    const landed = all.filter((target) => !missed.includes(target));
    if (plan.entry) plan.entry.hitOn = null;
    // A miss is a result: kept to the GM when results are hidden from players.
    for (const target of missed) table().say(`[DAMAGE]${kind} ${plan.name} -> ${target.name}: the attack missed`, "Combat", Boolean(target.hidden) || !resultsShown(plan.entry, target));
    // One roll for each different damage: critted or not, and each target's own effects.
    const groups = [];
    for (const target of landed) {
      const crit = hitOn?.[target.id] === "crit";
      // FG's extra crit dice (Brutal Critical, Savage Attacker): that many more of the weapon's first die on a critical.
      const extra = crit ? Math.max(0, Math.round(weaponOption(plan, "critdicebonus", 0))) : 0;
      const firstDie = /\d*d(\d+)/i.exec(plan.damage ?? "")?.[1];
      const formula = (crit ? (fixedNpc ? baseFor(target, true) : doubled(baseFor(target))) : baseFor(target)) + (extra && firstDie ? `+${extra}d${firstDie}` : "");
      const group = groups.find((item) => item.crit === crit && item.formula === formula);
      if (group) group.targets.push(target);
      else groups.push({ crit, formula, targets: [target] });
    }
    groups.sort((a, b) => a.crit - b.crit);
    // No targets at all: the roll alone, for the table to apply.
    if (all.length === 0) groups.push({ crit: false, formula: baseFor(null), targets: [] });
    let total = 0;
    let anyCrit = false;
    for (const group of groups) {
      const formula = group.formula;
      const dmgTag = (() => {
        const base = String(plan.dmgtype ?? "").trim();
        const extra = [plan.name, plan.properties, plan.item?.properties, plan.item?.notes].filter(Boolean).join(" ");
        const quals = [];
        if (/\bmagic(al)?\b|\+\s*[1-9]\b/i.test(extra) && !/\bmagic(al)?\b/i.test(base)) quals.push("magic");
        if (/\bsilver(ed)?\b/i.test(extra) && !/\bsilver(ed)?\b/i.test(base)) quals.push("silver");
        if (/\badamantine\b/i.test(extra) && !/\badamantine\b/i.test(base)) quals.push("adamantine");
        return quals.length ? [base, ...quals].filter(Boolean).join(", ") : base;
      })();
      const card = newCard("damage", dmgTag, plan.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${plan.name}${group.crit ? " [CRITICAL]" : ""}${fixedNpc ? " [FIXED]" : ""}${plan.dmgtype ? ` [TYPE: ${plan.dmgtype}]` : ""}`, from, gmSecret(plan.entry), { by: plan.actor, card: card.id });
      const amount = Math.max(0, roll.total);
      card.total = amount;
      anyCrit ||= group.crit;
      const extras = plan.extra ?? [];
      if (!extras.length) {
        total = Math.max(total, amount);
        for (const target of group.targets) await landOn(card, target, amount, `[DAMAGE] ${plan.name}`, { ...opts, critical: group.crit });
        if (!group.targets.length) publish(card);
      } else {
        // FG's other damage of the hit (a dragon's bite: 2d6 fire beside its piercing): roll each component on its own
        // card (with per-type resistances), then apply the combined hit ONCE per target so death saves, massive damage,
        // and concentration checks resolve against the single hit total.
        const parts = [{ card, amount }];
        let hitTotal = amount;
        for (const part of extras) {
          const partCard = newCard("damage", part.type, plan.name);
          const partFormula = group.crit ? (fixedNpc ? `${fixedOf(part.dice)}+${diceOnly(part.dice)}` : doubled(part.dice)) : fixedNpc ? fixedOf(part.dice) : part.dice;
          const partRoll = table().roll(partFormula, `[DAMAGE]${kind} ${plan.name}${group.crit ? " [CRITICAL]" : ""} [TYPE: ${part.type}]`, from, gmSecret(plan.entry), { by: plan.actor, card: partCard.id });
          const partAmount = Math.max(0, partRoll.total);
          partCard.total = partAmount;
          hitTotal += partAmount;
          parts.push({ card: partCard, amount: partAmount });
        }
        total = Math.max(total, hitTotal);
        for (const target of group.targets) await landMany(parts, target, `[DAMAGE] ${plan.name}`, { ...opts, critical: group.crit });
        if (!group.targets.length) for (const p of parts) publish(p.card);
      }
    }
    if (plan.entry && table().options?.().clearTargets === "action") plan.entry.targets = [];
    spendApplied(plan.entry, true);
    changed();
    return { total, crit: anyCrit, targets: landed.map((target) => target.name), missed: missed.map((target) => target.name) };
  }
  function saveBonus5e(entry, stat) {
    const linked = record(entry);
    if (linked?.type === "character") return num(linked.data?.abilities?.[stat]?.save, 0);
    return linked ? r5.npcSave(linked.data, stat) : 0;
  }
  // A saving throw against a DC (cl is the DC for 5E); effects' SAVE bonuses and dice count.
  async function save5e(entry, statIn, dcIn, from, castName, { silent = false, advantage: chosen = "" } = {}) {
    // "dex" as Map Studio's traps (and players) write it: the ability it stands for.
    const short = String(statIn ?? "").trim().toLowerCase();
    const stat = STATS.find((name) => name === short || (short.length >= 3 && name.startsWith(short))) ?? short;
    if (!STATS.includes(stat)) throw new Error("Pick an ability.");
    const dc = Math.max(0, Math.round(num(dcIn, 0)));
    const modifier = saveBonus5e(entry, stat) + effectBonus(entry, "SAVE");
    const linked = record(entry);
    const shaken = linked?.type === "character" ? r5.dreadAdvantage(linked.data, "save", stat, chosen) : { advantage: chosen, dread: false };
    const tagged = (tag) => {
      let hit = false;
      for (const effect of entry?.effects ?? []) {
        const matched = livePartsOf(effect).some((part) => {
          const m = new RegExp("^\\s*" + tag + "\\s*(?::\\s*(.*))?$", "i").exec(part);
          if (!m) return false;
          const only = String(m[1] ?? "").trim().toLowerCase();
          return !only || only.includes(stat) || only.includes(stat.slice(0, 3));
        });
        if (matched) {
          hit = true;
          markUsed(entry, effect);
        }
      }
      return hit;
    };
    let adv = shaken.advantage === "advantage" || tagged("ADVSAV");
    let dis = shaken.advantage === "disadvantage" || tagged("DISSAV") || (stat === "dexterity" && hasCondition(entry, "restrained"));
    const advantage = adv && !dis ? "advantage" : dis && !adv ? "disadvantage" : "";
    const d20 = advantage === "advantage" ? "2d20kh1" : advantage === "disadvantage" ? "2d20kl1" : "1d20";
    const rolled = table().act(`${d20}${modifier ? `${modifier > 0 ? "+" : ""}${modifier}` : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    // Paralyzed, Petrified, Stunned and Unconscious (the Dying and the stable too)
    // creatures fail Strength and Dexterity saves automatically.
    const autoFail = (stat === "strength" || stat === "dexterity") && frozen(entry);
    const success = dc > 0 ? !autoFail && rolled.total >= dc : autoFail ? false : null;
    const name = `${stat[0].toUpperCase()}${stat.slice(1)}`;
    const label = `[SAVE] ${castName ? `${castName} (${name})` : name}${shaken.dread ? " [DREAD]" : ""}${advantage ? ` [${advantage.toUpperCase()}]` : ""}${autoFail ? " [AUTOMATIC FAILURE]" : ""}${dc ? ` [DC ${dc}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${dc}]` : ""}`;
    if (!silent) postResult(rolled, label, `[SAVE] ${castName ? `${castName} (${name})` : name}`, from ?? entry.name, Boolean(entry.hidden) || gmSecret(entry), { ...(dc ? { result: success ? "SAVED" : "FAILED" } : {}), by: entry.name }, entry, null);
    if (success === false) grantTovLuckOnFail(entry);
    return { name: entry.name, success, total: rolled.total, dc };
  }
  // A 5E spell (the SRD's actions as FG keeps them): a slot of its level spent
  // (a cantrip none), then for each target its attack roll or save, damage
  // (cantrips scale at 5th, 11th and 17th; half on a save where the spell says
  // so), healing (+ the casting modifier where FG's heal says base) and its effect.
  async function cast5e(who, spellName, seat, from, castOpts = {}) {
    const npcEntry = typeof who === "object" && who?.entryId ? find(who.entryId) : null;
    if (npcEntry) mustGM(seat);
    const caster = npcEntry ? record(npcEntry) : table().records.get(typeof who === "object" ? who.recordId : who);
    if (!caster) throw new Error("No such caster.");
    if (!npcEntry && seat.role !== "dm" && caster.owner !== seat.name) throw new Error("That is not your character.");
    const spell = table().records.list({ type: "spell" }).find((item) => String(item.name).toLowerCase() === String(spellName ?? "").toLowerCase());
    if (!spell) throw new Error(`No spell ${spellName} in this campaign's books.`);
    const data = caster.data ?? {};
    const level = Math.max(0, Math.round(num(spell.data?.level, 0)));
    const casterEntry = npcEntry ?? state.entries.find((entry) => entry.recordId === caster.id) ?? null;
    mustAct(casterEntry);
    // An effect aimed at a creature (Hunter's Quarry) needs one targeted, before a slot is spent.
    if (casterEntry && !targetsOf(casterEntry).length && Object.values(spell.data?.actions ?? {}).some((row) => row?.type === "effect" && row.targeting === "self" && row.targeted)) throw new Error(`Target the creature for ${spell.name} first.`);
    const isCharacter = caster.type === "character";
    if (isCharacter && Array.isArray(data.spells) && data.spells.length && !data.spells.some((name) => String(name).toLowerCase() === spell.name.toLowerCase())) throw new Error(`${caster.name} does not have ${spell.name}.`);
    // A slot: the spell's level, else the lowest free one above it.
    let slotLevel = level;
    // A multiclass warlock's Pact Magic is a pool of its own (pactslots): the spell slots first, then the pact's.
    let pool = "slots";
    if (isCharacter && level > 0) {
      // FG's upcast: the slot chosen (its level or higher), else the lowest free one.
      const wanted = Math.round(num(castOpts.slot, 0));
      if (wanted && wanted < level) throw new Error(`${spell.name} needs a level ${level} slot or higher.`);
      const isPurePact = data.spellcasting?.pact === true;
      const freeIn = (key) =>
        Object.entries(data[key] ?? {})
          .map(([at, slot]) => [Number(at.slice(1)), slot])
          .filter(([at, slot]) => {
            if (num(slot.used, 0) >= num(slot.max, 0)) return false;
            if (isPurePact && key === "slots") {
              // Pact Magic (l1..l5) casts 1st-5th level spells; Mystic Arcanum (l6..l9) only casts its own level.
              if (level <= 5) return (wanted ? at === wanted : at >= level) && at <= 5;
              return at === level;
            }
            return wanted ? at === wanted : at >= level;
          })
          .sort((a, b) => a[0] - b[0])[0];
      const freeRegular = freeIn("slots");
      const freePact = freeIn("pactslots");
      // Prefer whichever pool has the lower free slot level (regular slots win ties).
      const usePact = Boolean(freePact && (!freeRegular || freePact[0] < freeRegular[0]));
      const free = usePact ? freePact : freeRegular;
      if (!free) throw new Error(wanted ? `${caster.name} has no level ${wanted} slot left.` : `${caster.name} has no spell slot of level ${level} or higher left.`);
      if (usePact) pool = "pactslots";
      slotLevel = free[0];
    }
    const spendSlot = () => {
      if (!isCharacter || level <= 0) return;
      const slot = table().records.get(caster.id)?.data?.[pool]?.[`l${slotLevel}`] ?? {};
      table().records.update(caster.id, { data: { [pool]: { [`l${slotLevel}`]: { used: num(slot.used, 0) + 1 } } } }, table().seat);
    };
    const holds = isCharacter && /concentration/i.test(String(spell.data?.duration ?? ""));
    const castStat = isCharacter ? data.spellcasting?.stat : null;
    const castMod = isCharacter ? num(data.abilities?.[castStat]?.bonus, 0) : 0;
    // 5E's house rule (FG's HRSE): Exhaustion lowers the caster's spell save DC as it does a d20 test (2024: -2 a
    // level; or the per-level house rule).
    const tired = table().houseRule?.("HRSE") ? num(data.exhaustion, 0) : 0;
    const perLevel = Number(table().houseRule?.("HREX")) || (table().houseRule?.("GAVE") === "2014" ? 0 : -2);
    const dc = (isCharacter ? num(data.spellcasting?.dc, 10) : Number(/spell save DC (\d+)/i.exec(JSON.stringify(data))?.[1] ?? 12)) + tired * perLevel;
    const attackBonus = isCharacter ? num(data.spellcasting?.attack, 0) : Number(/([+-]\d+) to hit with spell attacks/i.exec(JSON.stringify(data))?.[1] ?? 4);
    const charLevel = isCharacter ? num(data.level, 1) : Math.max(1, Number(/^(\d+)/.exec(String(data.hd ?? "").replace(/[()]/g, ""))?.[1] ?? 1));
    const tiers = 1 + (charLevel >= 5) + (charLevel >= 11) + (charLevel >= 17);
    await services.actionsReady;
    const { spellParse, effectsLib } = services;
    const parsed = spellParse.parseSpell({ name: spell.name, ...(spell.data ?? {}) }, { game: "5e" });
    // A spell its book gave no actions: read from its words, as FG's 5E parser does.
    let actions = Object.values(spell.data?.actions ?? {}).filter((item) => item && typeof item === "object");
    if (!actions.some((item) => item.type !== "cast")) actions = spellParse.toFg5eActions(parsed);
    const castRow = actions.find((item) => item.type === "cast") ?? {};
    const saveRow = actions.find((item) => item.type === "powersave");
    const attackRow = actions.find((item) => item.type === "attack");
    const damageRow = actions.find((item) => item.type === "damage");
    const healRow = actions.find((item) => item.type === "heal");
    const effectRow = actions.find((item) => item.type === "effect");
    const say = from ?? caster.name;
    // Damage or healing dice, scaled: a cantrip by the caster's level, an upcast by its extra slot levels.
    // Each part's terms are signed ("1d8", "-2"), so a part with no dice and a minus bonus joins as "1d8-2".
    const diceOf = (list, stat) => {
      const terms = [];
      for (const part of Object.values(list ?? {})) {
        if (!part || typeof part !== "object") continue;
        let count = Number(/^(\d*)d/.exec(String(part.dice ?? ""))?.[1] || 1);
        const sides = Number(/d(\d+)/.exec(String(part.dice ?? ""))?.[1] ?? 0);
        if (part.scalestat === "cantrip") count *= tiers;
        if (part.scalestat === "upcast" && slotLevel > level) count += (slotLevel - level) * Number(/^(\d*)d/.exec(String(part.scaledice ?? ""))?.[1] || 1);
        const bonus = Math.round(num(part.bonus, 0) + (stat && part.stat === "base" ? castMod : 0));
        if (sides) terms.push(`${count}d${sides}`);
        if (bonus) terms.push(bonus > 0 ? `+${bonus}` : `${bonus}`);
      }
      const formula = terms.map((term, index) => (index === 0 || /^[+-]/.test(term) ? term : `+${term}`)).join("").replace(/^\+/, "");
      return formula || "0";
    };
    // Every formula the cast rolls is checked before the slot goes (a bad one refuses the cast, the slot kept).
    const { parse } = require("../dice.cjs");
    for (const formula of [healRow && diceOf(healRow.heallist, true), damageRow && diceOf(damageRow.damagelist)].filter(Boolean)) {
      try {
        parse(formula);
      } catch (error) {
        throw new Error(`${spell.name}'s dice (${formula}) cannot be rolled: ${error instanceof Error ? error.message : error}`);
      }
    }
    // Material component check (SRD 5.2.1): costly M components ("worth 50+ GP") cannot be replaced by a focus.
    let consumedComponent = null;
    if (isCharacter && spell.data?.components) {
      const mMatch = /\bM\s*\(([^)]+)\)/i.exec(String(spell.data.components));
      if (mMatch) {
        const mText = mMatch[1].trim();
        const isCostly = /\bworth\s+\d|(?:\d+\+?\s*(?:gp|sp|cp|pp))\b/i.test(mText);
        const isConsumed = /\bconsumes?\b/i.test(mText);
        const inv = Object.entries(data.inventorylist ?? {}).filter(([, item]) => item && typeof item === "object" && num(item.count, 1) > 0 && num(item.carried, 1) > 0);
        if (isCostly) {
          const noun = mText.replace(/^(?:a|an|the|some|one)\s+/i, "").replace(/\s+worth\b.*$/i, "").replace(/s$/i, "").trim().toLowerCase();
          const matchRow = inv.find(([, item]) => noun && String(item.name ?? "").toLowerCase().includes(noun));
          if (!matchRow) {
            if (seat.role !== "dm") {
              throw new Error(`${caster.name} lacks the costly material component for ${spell.name} (${mText}).`);
            }
            table().say(`[COMPONENTS] ${caster.name} casts ${spell.name} without ${mText} in pack (GM override).`, "Combat", Boolean(casterEntry?.hidden));
          } else if (isConsumed) {
            consumedComponent = { key: matchRow[0], name: String(matchRow[1].name ?? mText) };
          }
        }
      }
    }
    spendSlot();
    if (consumedComponent) {
      const fresh = table().records.get(caster.id);
      const item = fresh?.data?.inventorylist?.[consumedComponent.key];
      if (item) {
        const left = Math.max(0, num(item.count, 1) - 1);
        const nextInv = { ...(fresh.data.inventorylist ?? {}) };
        if (left > 0) nextInv[consumedComponent.key] = { ...item, count: left };
        else delete nextInv[consumedComponent.key];
        table().records.update(caster.id, { data: { inventorylist: nextInv } }, table().seat);
        table().say(`[COMPONENTS] ${caster.name} consumes ${consumedComponent.name} (${left} left).`, "Combat", Boolean(casterEntry?.hidden));
      }
    }
    // A concentration spell: the caster holds it (one at a time; the new one ends the
    // last, and the effects the last one put on the tracker go with it).
    const held = holds ? { by: caster.id, conc: spell.name } : null;
    if (holds) {
      if (String(table().records.get(caster.id)?.data?.concentration ?? "").trim()) endConcentration(caster.id, `casting ${spell.name}`);
      else dropHeld(caster.id);
      table().records.update(caster.id, { data: { concentration: spell.name } }, table().seat);
    }
    table().say(`[CAST] ${spell.name}${level > 0 ? ` (level ${slotLevel} slot)` : " (cantrip)"}${saveRow ? ` [${String(saveRow.savetype).toUpperCase()} DC ${dc}]` : ""}`, say, Boolean(casterEntry?.hidden));
    const rawDamageType = Object.values(damageRow?.damagelist ?? {})[0]?.type ?? "";
    const damageType = rawDamageType && /\b(bludgeoning|piercing|slashing)\b/i.test(rawDamageType) && !/\bmagic/i.test(rawDamageType) ? `${rawDamageType}, magic` : rawDamageType;
    // How many it may take: its cast's count (no cap for an area or darts), one more a slot level above where it says so.
    const extra = slotLevel > level && (castRow.targetscalestat === "upcast" || parsed.targets?.upcast) ? slotLevel - level : 0;
    const cap = !parsed.area && castRow.targeting !== "multihit" && num(castRow.targetingval, 0) > 1 && (castRow.targeting ?? "targets") === "targets" ? num(castRow.targetingval, 0) + extra : 0;
    const picked = targetsOf(casterEntry);
    const targets = pickTargets(casterEntry, picked, parsed, { cap, name: spell.name, say, area: Boolean(castOpts.fromTemplate) });
    const out = [];
    const minutes = (row) => Math.round(num(row?.durmod, 0) * (row?.durunit === "day" ? 14400 : row?.durunit === "hour" ? 600 : row?.durunit === "minute" ? 10 : 1));
    if (healRow) {
      const formula = diceOf(healRow.heallist, true);
      const card = newCard("heal", "", spell.name);
      const roll = table().roll(formula, `[HEAL] ${spell.name}`, say, Boolean(casterEntry?.hidden), { by: caster.name, card: card.id });
      card.total = Math.max(0, roll.total);
      for (const target of targets.length ? targets : casterEntry ? [casterEntry] : []) {
        await landOn(card, target, roll.total, "[HEAL]");
        out.push({ target: target.name, heal: roll.total });
      }
    }
    // Magic Missile: darts that always hit, one roll each, shared across the targets.
    if (castRow.targeting === "multihit" && damageRow) {
      const darts = num(castRow.targetingval, 3) + (castRow.targetscalestat === "upcast" || castRow.allowupcast ? Math.max(0, slotLevel - level) : 0);
      for (let dart = 0; dart < darts && targets.length; dart++) {
        const target = targets[dart % targets.length];
        const card = newCard("damage", damageType, `${spell.name} (dart ${dart + 1})`);
        const roll = table().roll(diceOf(damageRow.damagelist), `[DAMAGE] ${spell.name} (dart ${dart + 1})${damageType ? ` [TYPE: ${damageType}]` : ""}`, say, Boolean(target.hidden), { by: caster.name, card: card.id });
        card.total = Math.max(0, roll.total);
        const taken = await landOn(card, target, roll.total, `[DAMAGE] ${spell.name}`);
        out.push({ target: target.name, damage: taken });
      }
    } else {
      let shared = null;
      let sharedCard = null;
      for (const target of targets) {
        let landed = true;
        let half = false;
        let crit = false;
        if (attackRow) {
          // Route spell attacks through attackEdge() so Poisoned, Blinded, Prone, Restrained,
          // Invisible, ADVATK/DISATK, GRANTADVATK/GRANTDISATK, Exhaustion, and HRFFM/Spell Sniper all apply.
          const atkType = String(attackRow.atktype ?? "ranged").toLowerCase() === "melee" ? "melee" : "ranged";
          const edge = attackEdge(casterEntry, target, { type: atkType, spell: true });
          const advantage = edge.advantage;
          const disadvantage = edge.disadvantage;
          // The caster's attack effects count, as on a weapon attack (Bless's d4, Bane's -d4).
          const atk = attackBonus + (casterEntry ? effectBonus(casterEntry, "ATK", target) : 0);
          const d20 = advantage ? "2d20kh1" : disadvantage ? "2d20kl1" : "1d20";
          const rolled = table().act(`${d20}${atk >= 0 ? "+" : ""}${atk}${casterEntry ? effectDice(casterEntry, "ATK", target) : ""}`, "attack");
          const die = natural(rolled);
          const ac = effectiveAc(target);
          landed = die === 20 || (die !== 1 && rolled.total >= ac);
          crit = die === 20;
          const converted = landed && !crit && atkType === "melee" && (downStatus(target) || hasCondition(target, "unconscious") || hasCondition(target, "paralyzed"));
          if (converted) crit = true;
          const edgeTags = [advantage ? "[ADVANTAGE]" : disadvantage ? "[DISADVANTAGE]" : "", ...edge.notes].filter(Boolean).join(" ");
          table().postRoll(rolled, `[ATTACK] (${atkType[0].toUpperCase()}) ${spell.name}${edgeTags ? ` ${edgeTags}` : ""} [AC ${ac}] [${crit ? "CRITICAL HIT" : landed ? "HIT" : "MISS"} ${rolled.total} vs ${ac}]${converted ? " [CONVERTED TO CRIT]" : ""} -> [at ${target.name}]`, say, Boolean(target.hidden), { result: crit ? "CRITICAL" : landed ? "HIT" : "MISS", by: caster.name, against: ac, target: target.name });
          if (!landed) grantTovLuckOnFail(casterEntry);
        }
        if (saveRow) {
          const saved = await save5e(target, String(saveRow.savetype ?? "dexterity").toLowerCase(), dc, null, spell.name);
          if (saved.success) {
            half = saveRow.onmissdamage === "half";
            landed = half;
          }
        }
        if (damageRow && landed) {
          // One damage roll for an area (as FG), each target its own when it was an attack.
          let formula = diceOf(damageRow.damagelist);
          if (crit) formula = doubled(formula);
          const fresh = attackRow || !shared;
          const card = fresh ? newCard("damage", damageType, spell.name) : sharedCard;
          const roll = fresh ? table().roll(formula, `[DAMAGE] ${spell.name}${crit ? " [CRITICAL]" : ""} [TYPE: ${damageType}]`, say, Boolean(casterEntry?.hidden || (attackRow && target.hidden)), { by: caster.name, card: card.id }) : shared;
          card.total = Math.max(0, roll.total);
          if (!attackRow) {
            shared = roll;
            sharedCard = card;
          }
          const amount = await landOn(card, target, half ? Math.floor(roll.total / 2) : Math.max(0, roll.total), `[DAMAGE] ${spell.name}${half ? " (half)" : ""}`, { critical: crit }, { save: saveRow ? (half ? "half" : "failed") : undefined });
          out.push({ target: target.name, damage: amount, half });
        }
        const helps = effectRow && effectsLib.toneOf(String(effectRow.label ?? "")) === "good";
        if (effectRow && effectRow.targeting !== "self" && (saveRow ? !landed || half ? false : true : landed) && (!helps || !hostile(casterEntry, target))) {
          const label = String(effectRow.label ?? spell.name).replace(/\[SDC\]/g, `DC ${dc}`);
          putEffect(target, label, minutes(effectRow), false, [], held, { source: caster.name, ...(parsed.endsOnDamage ? { ends: "damage" } : {}) });
          out.push({ target: target.name, effect: label, rounds: minutes(effectRow) });
        }
      }
      // An effect on the caster's allies with no save and no targets (Bless with none picked): the caster.
      // An effect on the caster (FG's self targeting: Silver Brand), aimed at the
      // caster's targets where the row says so (Hunter's Quarry on its quarry).
      const alreadyAppliedSelf = casterEntry && out.some((o) => o.target === casterEntry.name && o.effect);
      if (effectRow && effectRow.targeting === "self" && casterEntry) {
        if (!alreadyAppliedSelf) {
          const aimed = effectRow.targeted ? targets.map((target) => target.id) : [];
          putEffect(casterEntry, String(effectRow.label ?? spell.name), minutes(effectRow), false, aimed, held);
          out.push({ target: casterEntry.name, effect: effectRow.label, ...(aimed.length ? { against: targets.map((target) => target.name) } : {}) });
        }
      } else if (effectRow && !saveRow && picked.length === 0 && casterEntry && !alreadyAppliedSelf) {
        putEffect(casterEntry, String(effectRow.label ?? spell.name), minutes(effectRow), false, [], held);
        out.push({ target: casterEntry.name, effect: effectRow.label });
      } else if (effectRow && !saveRow && !casterEntry && parsed.beneficial) {
        const mapApi = table().map;
        const tok = mapApi?.scene?.() ? mapApi.tokens().find((t) => t.recordId === caster.id) : null;
        if (tok && table().effects?.apply) {
          table().effects.apply({ to: { tokenId: tok.id }, effect: { label: String(effectRow.label ?? spell.name), duration: minutes(effectRow) } }, seat);
          out.push({ target: caster.name, effect: effectRow.label, rounds: minutes(effectRow) });
        }
      }
    }
    // The effects that counted on the cast (the caster's attack, the targets' saves and AC) are spent.
    for (const entry of [casterEntry, ...targets]) if (entry) spendApplied(entry, true);
    if (casterEntry && table().options?.().clearTargets === "action") casterEntry.targets = [];
    changed();
    return out;
  }

  // --- Concentration (5E family) ---------------------------------------------
  // The caster's holder id (character record id or NPC tracker entry id) and the spell held, if any.
  function concentrating(entry) {
    const linked = record(entry);
    if (linked?.type === "character") {
      const spell = String(linked.data?.concentration ?? "").trim();
      return spell ? { recordId: linked.id, spell } : null;
    }
    const spell = String(entry?.concentration ?? "").trim();
    return spell ? { recordId: entry.id, spell } : null;
  }

  async function concentrationCheck(entry, taken) {
    const held = concentrating(entry);
    if (!held) return;
    if (["Dying", "Unconscious", "Dead"].includes(health(entry).status)) {
      endConcentration(held.recordId, health(entry).status.toLowerCase());
      return;
    }
    const dc = Math.max(10, Math.floor(taken / 2));
    const saved = await save5e(entry, "constitution", dc, "Combat", `Concentration: ${held.spell}`);
    spendApplied(entry, true);
    if (!saved.success) endConcentration(held.recordId, "failed save");
  }

  // 5E's system shock (FG 5E's, from massive damage): a DC 15 Constitution save; on a failure a d10:
  // 1 drops to 0 hit points, 2-3 to 0 but stable, 4-5 stunned until its next turn, 6-7 no reactions and
  // disadvantage on attacks and checks, 8+ no reactions (each for one round; the GM's alone for a foe).
  async function systemShock(target) {
    const entry = state.entries.find((item) => item.id === target.id) ?? target;
    const saved = await save5e(entry, "constitution", 15, "Combat", "System Shock").catch(() => null);
    if (!saved || saved.success) return;
    const rolled = table().roll("1d10", `[SYSTEM SHOCK RESULT] ${entry.name}`, "Combat", Boolean(entry.hidden), { by: entry.name });
    const gmOnly = entry.faction !== "friend";
    const die = rolled.total;
    if (die <= 3) {
      const { hp, wounds, temp } = vitals(entry);
      // What is left, temporary hit points counted (so none left over to kill it outright).
      const left = num(hp, 0) - (num(wounds, 0) - num(temp, 0));
      if (left > 0) await applyWounds(entry, left, "[SYSTEM SHOCK]", {});
      if (die >= 2) entry.stabilized = true;
      for (const name of ["Unconscious", "Prone"]) if (!hasCondition(entry, name)) putEffect(entry, name, 0, gmOnly);
      table().say(`${entry.name}: system shock, ${die >= 2 ? "dropped to 0 hit points, but stable" : "dropped to 0 hit points"}.`, "Combat", Boolean(entry.hidden));
    } else {
      const label = die <= 5 ? "System Shock; Stunned" : die <= 7 ? "System Shock; NOTE: No reactions; DISATK; DISCHK" : "System Shock; NOTE: No reactions";
      putEffect(entry, label, 1, gmOnly);
      table().say(`${entry.name}: system shock, ${die <= 5 ? "stunned" : die <= 7 ? "no reactions, and disadvantage on attacks and checks" : "no reactions"} for a round.`, "Combat", Boolean(entry.hidden));
    }
    changed();
  }
  // One creature's share of a card's roll: amount after its save (half, or the
  // whole), then its resistances by type; applied now unless the card waits.
  // Damage a card put on a creature, as it landed: a creature's wounds stop at its maximum (5E, Basic
  // Fantasy, Traveller, Apeira Astra), so a 12 on a 5 HP orc is 5 taken, and its card's x1/2 then
  // takes 6 against those 5 (it stays dead) rather than handing back the 6 it never took.

  // A death saving throw (5E): d20, 10 or more a success; a 20 regains 1 hit
  // point; a 1 is two failures. Three successes: stable; three failures: dead.
  async function deathSave(entryId, seat) {
    const entry = find(entryId);
    if (bleeds()) throw new Error("Descending Darkness does not use death saves: the dying bleed until someone steadies them.");
    if (seat.role !== "dm" && owner(entry) !== seat.name) throw new Error("You roll your own death saves.");
    if (health(entry).status !== "Dying") throw new Error(`${entry.name} is not dying.`);
    const roll = table().roll("1d20", `[DEATH SAVE] ${entry.name}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden, { by: entry.name });
    const die = roll.total;
    const saves = deathSaves(entry);
    if (die === 20) {
      const { hp } = vitals(entry);
      setDeathSaves(entry, { success: 0, failure: 0 });
      const linked = record(entry);
      if (linked?.type === "character") table().records.update(linked.id, { data: { hp: { wounds: hp - 1 } } }, table().seat);
      else entry.wounds = entry.hp - 1;
      table().say(`${entry.name} rolls a natural 20 and regains 1 hit point.`, "Combat", entry.hidden);
    } else {
      const next = die >= 10 ? { ...saves, success: saves.success + 1 } : { ...saves, failure: Math.min(3, saves.failure + (die === 1 ? 2 : 1)) };
      setDeathSaves(entry, next);
      if (next.failure >= 3) table().say(`${entry.name} has died.`, "Combat", entry.hidden);
      else if (next.success >= 3) {
        entry.stabilized = true;
        table().say(`${entry.name} is stable.`, "Combat", entry.hidden);
      }
    }
    changed();
    return { die, deathsaves: deathSaves(entry), status: health(entry).status };
  }

  async function stabilize(entry, helperRecordId, seat) {
    const helper = helperRecordId ? table().records.get(String(helperRecordId)) : null;
    if (helper && seat.role !== "dm" && helper.owner !== seat.name) throw new Error("Steady them with your own character.");
    if (!helper && seat.role !== "dm") throw new Error("Which of your characters steadies them?");
    const wis = helper ? num(helper.data?.abilities?.wisdom?.bonus, 0) : 0;
    const shaken = helper && r5 ? r5.dreadAdvantage(helper.data, "check", "wisdom", "") : { advantage: "", dread: false };
    const rolled = table().dice.roll(`${shaken.dread ? "2d20kl1" : "1d20"}${wis ? (wis > 0 ? `+${wis}` : wis) : ""}`);
    const ok = rolled.total >= 12;
    table().postRoll(rolled, `[CHECK] Wisdom: steadying ${entry.name}${shaken.dread ? " [DREAD] [DISADVANTAGE]" : ""} [DC 12] [${ok ? "SUCCESS" : "FAILURE"} ${rolled.total} vs 12]`, helper?.name ?? "Combat", entry.hidden, { by: helper?.name ?? "Combat", result: ok ? "SUCCESS" : "FAILURE", against: 12 });
    if (ok) {
      entry.stabilized = true;
      table().say(`${entry.name} is steadied: unconscious, no longer bleeding.`, "Combat", entry.hidden);
    }
    changed();
    return { total: rolled.total, success: ok, status: health(entry).status };
  }

  async function absorbDamage(entry, linked, before, delta, why) {
    if (delta > 0 && before.temp > 0) {
      const soaked = Math.min(before.temp, delta);
      const nextTemp = Math.max(0, before.temp - soaked);
      if (linked?.type === "character") table().records.update(linked.id, { data: { hp: { temp: nextTemp } } }, table().seat);
      else entry.temp = nextTemp;
      delta -= soaked;
      if (delta <= 0) {
        table().say(`${why} -> ${entry.name}: ${soaked} (temporary hit points, ${nextTemp} left)`, "Combat", entry.hidden);
        changed();
        await concentrationCheck(entry, soaked);
        return;
      }
      before = vitals(entry);
    }
    return delta;
  }

  function adjustWounds({ entry, before, linked, delta, opts, wasStable, wounds }) {
    const character = linked?.type === "character";
    // Healing a Dying character starts from 0 hit points; their death saves are cleared.
    if (delta < 0 && before.wounds > before.hp) wounds = before.hp + delta;
    if (bleeds()) {
      // Descending Darkness: Health runs below 0 (the dying bleed to minus their maximum).
      wounds = Math.max(0, Math.min(character ? before.hp * 2 : before.hp, wounds));
    } else {
      // D&D 5E: hit points stop at 0.
      wounds = Math.max(0, Math.min(before.hp, wounds));
    }
    if (delta < 0 && wounds < before.hp) {
      setDeathSaves(entry, { success: 0, failure: 0 });
      entry.stabilized = false;
    }
    if (!bleeds() && delta > 0 && character) {
      const current = before.hp - before.wounds;
      const saves = deathSaves(entry);
      if (current > 0) {
        // Dropped to 0: what is left over of at least the maximum kills outright.
        if (delta - current >= before.hp) setDeathSaves(entry, { success: 0, failure: 3 });
      } else if (delta >= before.hp) {
        // At 0, damage of at least the maximum kills outright.
        setDeathSaves(entry, { success: 0, failure: 3 });
      } else {
        // Damage at 0 is a failed death save, a critical hit two (FG 5E). A stable
        // character (its saves reset when it became stable) is dying again.
        const stable = wasStable || saves.success >= 3;
        setDeathSaves(entry, { success: stable ? 0 : saves.success, failure: Math.min(3, (stable ? 0 : saves.failure) + (opts?.critical ? 2 : 1)) });
      }
    }
    return wounds;
  }

  async function beforeEffects(entry) {
    if (!bleeds() && table().houseRule?.("HRST") && record(entry)?.type === "character" && health(entry).status === "Dying" && !entry.stabilized && num(deathSaves(entry)?.failure, 0) < 3) {
      await deathSave(entry.id, table().seat).catch(() => undefined);
    }
  }

  function onHeal(entry, value, wasDying) {
    const levels = Number(table().houseRule?.("HRHE"));
    const linked = record(entry);
    if (value > 0 && wasDying && levels > 0 && linked?.type === "character" && health(entry).status !== "Dying") {
      const next = Math.min(6, num(linked.data?.exhaustion, 0) + levels);
      table().records.update(linked.id, { data: { exhaustion: next } }, table().seat);
      table().say(`${entry.name} comes back from dying: Exhaustion ${next}.`, "Combat", entry.hidden);
    }
  }

  async function afterHit(target, amount, was, previous) {
    const hp = num(was.hp, 0);
    if (hp > 0 && amount >= hp / 2 && previous + amount <= hp && table().houseRule?.("HRMD")) await systemShock(target);
  }

  async function heal(entry, value) {
    if (health(entry).status === "Dead") {
      table().say("Healing cannot restore a dead creature. Explicit revival is required.", "Combat", true);
      return;
    }
    await healBy(entry, value, "[HEAL]");
  }

  async function save(entry, stat, cl, from, castName, advantage) {
    const saved = await save5e(entry, stat, cl, from, castName, { advantage: ["advantage", "disadvantage"].includes(advantage) ? advantage : "" });
    spendApplied(entry, true);
    changed();
    return saved;
  }

  return {
    refresh, onTurn,
    setup: (source) => r5.npcStats(source.data),
    initiative: rollD20, attackVsAC: true,
    view: (entry, rec, { isChar, numbers }) => ({ deathsaves: isChar || numbers ? deathSaves(entry) : undefined }),
    npcView: (entry, rec) => ({ attacks: Object.entries(r5.npcAttacks(rec.data)).map(([key, attack]) => ({ key, name: attack.name, bonus: attack.bonus, damage: [`${attack.damage} ${attack.dmgtype}`.trim(), ...(attack.extra ?? []).map((part) => `${part.dice} ${part.type}`)].join(" + ") })) }),
    mustAct, weapon: weapon5e, attack: attack5e, damage: damage5e, save, cast: cast5e,
    minimumOngoing: 0, beforeEffects, deathSave, stabilize, absorbDamage, adjustWounds,
    handlesStabilization: true, heal, onHeal, afterHit, onDamage: concentrationCheck,
  };
}

module.exports = { create };
