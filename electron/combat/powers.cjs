// Shared interpreter for existing power records. Resolve saving throws and
// healing through the table API so they always follow the active ruleset.

function create(services, api) {
  const { STATS, applyWounds, changed, cleanEffect, find, mustGM, num, pickTargets,
    putEffect, record, spellResistance, state, table, withoutImmune } = services;

  // A power's caster level: the character's level (SiegePower.getCasterLevel).
  // How many times an action repeats at that level (Magic Missile's missiles):
  // repeatbase, then repeatincrement more every repeatevery levels after repeatstart.
  function repeats(action, casterLevel) {
    const base = Math.max(1, num(action.repeatbase, 1));
    const every = num(action.repeatevery, 0);
    if (every <= 0) return base;
    const extra = Math.floor(Math.max(0, casterLevel - num(action.repeatstart, 1)) / every) * Math.max(0, num(action.repeatincrement, 0));
    return base + extra;
  }

  // SiegePower.resolveLevelDice: CL is the caster level (capped by scalecap),
  // (CL/2) a level every two; "CLd6", "CLd2+CL", "2d4+(CL/2)".
  function levelDice(dice, casterLevel, cap = 0) {
    const text = String(dice ?? "").replace(/\s+/g, "");
    if (!text.includes("CL")) return text;
    const level = cap > 0 ? Math.min(casterLevel, cap) : casterLevel;
    return text.replace(/\(CL\/(\d+)\)/g, (_, every) => String(Math.floor(level / Math.max(1, Number(every))))).replace(/CL/g, String(level));
  }

  // SiegePowerResolution.rollDuration for a failed effect: "3", "1d4+1",
  // "1d4+1 min", "2 turns" (a C&C turn counts as a minute), "1 day". With the
  // game's round length set, longer units become rounds; unset (0, SiegeCore's
  // default), CoreRPG counts a minute as 10 rounds, an hour 600, a day 14400
  // (as FG does: kept so, though a spell's own duration counts 10-second rounds).
  function failedRounds(text, roundSeconds, roll = (formula) => require("../dice.cjs").createDice().roll(formula).total) {
    const value = String(text ?? "").trim().toLowerCase();
    if (!value) return 0;
    const units = { rd: "", rnd: "", round: "", min: "minute", minute: "minute", turn: "minute", hr: "hour", hour: "hour", day: "day" };
    const unitWord = (/([a-z]{2,})\s*$/.exec(value)?.[1] ?? "").replace(/s$/, "");
    const dice = value.replace(/[a-z]*\s*$/, "").replace(/\s+/g, "");
    let total = 0;
    for (const [, sign, term] of dice.matchAll(/([+-]?)([^+-]+)/g)) {
      const amount = /^\d*d\d+$/.test(term) ? roll(term) : Number(term) || 0;
      total += sign === "-" ? -amount : amount;
    }
    total = Math.max(0, total);
    const unit = units[unitWord] ?? "";
    const seconds = { minute: 60, hour: 3600, day: 86400 }[unit];
    if (roundSeconds > 0 && seconds) return Math.ceil((total * seconds) / roundSeconds);
    return total * ({ minute: 10, hour: 600, day: 14400 }[unit] ?? 1);
  }

  // A spell's duration in rounds: "1 round per level", "1 minute per caster
  // level", "3 rounds"; minutes are SIEGE_ROUND_SECONDS (10) long rounds apart.
  function durationRounds(text, casterLevel, roundSeconds = 10) {
    const value = String(text ?? "").toLowerCase();
    const match = /(\d+)?\s*(round|minute|turn|hour)s?(\s*(?:\/|per)\s*(?:caster\s*)?level)?/.exec(value);
    if (!match) return 0;
    const count = Number(match[1] ?? 1) * (match[3] ? Math.max(1, casterLevel) : 1);
    // A turn is ten minutes in every game that counts them (Basic Fantasy, AD&D, C&C).
    const seconds = { round: roundSeconds, minute: 60, turn: 600, hour: 3600 }[match[2]];
    return Math.max(1, Math.round((count * seconds) / roundSeconds));
  }

  // Casts one action of a character's power (SiegePowerActions with
  // SiegePowerResolution): a slot of the power's level is spent
  // (SIEGE_SLOTS_SPEND); targets roll their save against the caster level;
  // damage is one roll for everyone (each missile its own), halved or
  // cancelled for those who saved; an effect lands on those who failed;
  // healing goes to the targets, or the caster with none.
  return async function castPower(who, powerKey, actionKey, seat, from, castOpts, opts) {
    const { spellParse } = services;
    // An NPC casts from its tracker entry: its caster level is its hit dice,
    // and a power with uses per day counts them on the entry.
    const npcEntry = typeof who === "object" && who?.entryId ? find(who.entryId) : null;
    if (npcEntry) mustGM(seat);
    const caster = npcEntry ? record(npcEntry) : table().records.get(typeof who === "object" ? who.recordId : who);
    if (!caster || (!npcEntry && caster.type !== "character")) throw new Error(npcEntry ? "That creature has no record to cast from." : "No such character.");
    if (!npcEntry && seat.role !== "dm" && caster.owner !== seat.name) throw new Error("That is not your character.");
    const resolved = caster.data.powers?.[powerKey]
      ? [powerKey, caster.data.powers[powerKey]]
      : Object.entries(caster.data.powers ?? {}).find(([, item]) => item && String(item.name ?? "").toLowerCase() === String(powerKey ?? "").toLowerCase());
    const resolvedKey = resolved?.[0] ?? powerKey;
    const power = resolved?.[1];
    if (!power) throw new Error("No such power.");
    if (npcEntry && num(power.uses, 0) > 0) {
      const used = num(npcEntry.used?.[resolvedKey], 0);
      if (used >= num(power.uses, 0)) throw new Error(`${npcEntry.name} has used ${power.name} ${used === 1 ? "once" : `${used} times`} today.`);
    }
    if (actionKey && !power.actions?.[actionKey]) throw new Error("No such action.");
    // A daily use goes once the cast is known to be a real one.
    if (npcEntry && num(power.uses, 0) > 0) npcEntry.used = { ...(npcEntry.used ?? {}), [resolvedKey]: num(npcEntry.used?.[resolvedKey], 0) + 1 };
    // A power with actions casts its first action unless one is named, as FG's
    // first cast button (Cure Light Wounds: Cure (living), not all three at once).
    let fromPower = null;
    if (!actionKey) {
      const first = Object.entries(power.actions ?? {}).find(([, item]) => item && typeof item === "object" && (item.effect || item.damage || item.heal || item.failedeffect));
      if (first) {
        actionKey = first[0];
        // The power's own scaling (missiles a level, caps) under the action's.
        fromPower = Object.fromEntries(["repeatbase", "repeatevery", "repeatstart", "repeatincrement", "scalecap", "dmgtype", "save", "saveeffect", "effectduration"].filter((key) => power[key] !== undefined && power[key] !== "").map((key) => [key, power[key]]));
      }
    }
    // A power with no actions casts from its own fields (SiegePower's power-level damage, heal, save).
    const action = actionKey
      ? { ...(fromPower ?? {}), ...power.actions[actionKey] }
      : { name: power.name, damage: power.damage, heal: power.heal, dmgtype: power.dmgtype, save: power.save, saveeffect: power.saveeffect, effect: power.effect, failedeffect: power.failedeffect, failedduration: power.failedduration };
    const casterLevel = npcEntry ? Math.max(1, num(caster.data.level, 0) || Number(/^(\d+)/.exec(String(caster.data.hd ?? ""))?.[1] ?? 1)) : Math.max(1, num(caster.data.level, 1));
    const cap = num(action.scalecap ?? power.scalecap, 0);
    if (action.damage) action.damage = levelDice(action.damage, casterLevel, cap);
    if (action.heal) action.heal = levelDice(action.heal, casterLevel, cap);
    const level = Math.round(num(power.level, 0));
    // Spend the slot.
    if (!npcEntry && String(opts.SIEGE_SLOTS_SPEND ?? "on").toLowerCase() !== "off" && !power.packagesource && !num(power.noslot, 0)) {
      const slot = caster.data.slots?.[`l${level}`];
      if (slot) {
        if (num(slot.used, 0) >= num(slot.max, 0)) throw new Error(`No level ${level} spells left today.`);
        table().records.update(caster.id, { data: { slots: { [`l${level}`]: { used: num(slot.used, 0) + 1 } } } }, table().seat);
      }
    }
    const entry = npcEntry ?? state.entries.find((item) => item.recordId === caster.id) ?? null;
    const self = action.effecttarget === "self";
    let targets = self || !entry ? [] : entry.targets.map((id) => state.entries.find((item) => item.id === id)).filter(Boolean);
    // Who it lands on, from its words (a blessing only on allies; an area's "creatures of your choice" spare them).
    if (spellParse && targets.length) targets = pickTargets(entry, targets, spellParse.parseSpell({ name: power.name, ...power, ...action }, { game: "cnc" }), { name: power.name, say: from, area: Boolean(castOpts.fromTemplate) });
    if ((action.heal && targets.length === 0) || self) targets = entry ? [entry] : [];
    const actionName = action.name && action.name !== power.name ? `${power.name}: ${action.name}` : power.name;
    const shownTargets = targets.filter((t) => !t.hidden);
    table().say(`[CAST] ${actionName}${power.powertype ? ` (${power.powertype})` : ""} at caster level ${casterLevel}${shownTargets.length ? ` -> [at ${shownTargets.map((t) => t.name).join(", ")}]` : ""}`, from);
    // Spell resistance (SiegePowerResolution, srmode on): a target with
    // spell resistance rolls a plain d20; under it, the spell does nothing to it.
    const srMode = String(action.srmode || power.srmode || "").toLowerCase();
    if (srMode === "on") {
      const kept = [];
      for (const target of targets) {
        const sr = target === entry ? 0 : spellResistance(target);
        if (sr <= 0) {
          kept.push(target);
          continue;
        }
        const rolled = table().dice.roll("1d20");
        const die = rolled.terms[0].rolls[0];
        const affects = die >= sr;
        table().postRoll(rolled, `[SPELL RESISTANCE] vs SR ${sr} [${affects ? "Spell affects target" : "Spell resisted"} ${die} vs SR ${sr}] -> [${target.name}]`, target.name, Boolean(target.hidden), { result: affects ? "AFFECTED" : "RESISTED", by: target.name });
        if (affects) kept.push(target);
      }
      targets = kept;
    }
    // Saves.
    const saveStat = String(action.save || power.save || "").toLowerCase();
    const saveEffect = String(action.saveeffect || power.saveeffect || "").toLowerCase();
    const saved = new Map();
    if (STATS.includes(saveStat) && saveEffect !== "none") {
      for (const target of targets) {
        if (target === entry) continue;
        saved.set(target.id, (await api.save(target.id, saveStat, casterLevel, target.name, power.name)).success);
      }
    }
    // Damage: one roll per missile (or once for an area), shared out.
    const results = [];
    if (String(action.damage ?? "").trim()) {
      const count = repeats(action, casterLevel);
      const rolls = [];
      for (let i = 0; i < count; i += 1) {
        const rolled = table().roll(String(action.damage).replace(/\s+/g, ""), `[DAMAGE] ${actionName}${count > 1 ? ` (${i + 1} of ${count})` : ""}${action.dmgtype ? ` [TYPE: ${action.dmgtype}]` : ""}`, from);
        rolls.push(Math.max(1, rolled.total));
      }
      // An area spell (no repeats) hits every target with the one roll; missiles go round the targets.
      const hits = new Map();
      if (count === 1) for (const target of targets) hits.set(target.id, rolls[0]);
      else rolls.forEach((value, index) => targets.length && hits.set(targets[index % targets.length].id, (hits.get(targets[index % targets.length].id) ?? 0) + value));
      for (const target of targets) {
        let amount = hits.get(target.id) ?? 0;
        if (!amount) continue;
        if (saved.get(target.id)) amount = saveEffect === "half" ? Math.floor(amount / 2) : saveEffect === "negates" ? 0 : amount;
        if (amount > 0) await applyWounds(target, amount, `[DAMAGE] ${power.name}${saved.get(target.id) && saveEffect === "half" ? " [HALF]" : ""}`, opts);
        else table().say(`${target.name} saves: no damage from ${power.name}.`, "Combat", Boolean(target.hidden));
        results.push({ target: target.name, damage: amount });
      }
    }
    // Healing.
    if (String(action.heal ?? "").trim()) {
      const rolled = table().roll(String(action.heal).replace(/\s+/g, ""), `[HEAL] ${actionName}`, from);
      for (const target of targets) {
        await api.heal(target.id, Math.max(1, rolled.total), { role: "dm", name: "Combat" });
        results.push({ target: target.name, heal: rolled.total });
      }
    }
    // The failed effect (Paralyzed, Petrified): on each target that failed its
    // save, for its failed duration, unless "IMMUNE: <word>" matches.
    if (String(action.failedeffect ?? "").trim() && saved.size > 0) {
      const label = String(action.failedeffect).trim();
      const rounds = failedRounds(String(action.failedduration ?? ""), num(opts.SIEGE_ROUND_SECONDS, 0));
      for (const target of targets) {
        if (saved.get(target.id) !== false) continue;
        const names = `${label} ${power.name}`.toLowerCase();
        const immune = target.effects.some((effect) => effect.label.split(";").some((part) => {
          const match = /^\s*IMMUNE\s*:\s*(.*)$/i.exec(part);
          return match ? match[1].split(",").some((word) => word.trim().length > 2 && names.includes(word.trim().toLowerCase())) : false;
        }));
        if (immune) {
          table().say(`${target.name} is immune to ${label}.`, "Combat", Boolean(target.hidden));
          continue;
        }
        putEffect(target, label, rounds);
        table().say(`Effect ['${label}'] -> [to ${target.name}]${rounds ? ` for ${rounds} round${rounds === 1 ? "" : "s"}` : ""}`, "Combat", Boolean(target.hidden));
        results.push({ target: target.name, effect: label, rounds });
      }
      changed();
    }
    // The effect, on those who did not save.
    if (String(action.effect ?? "").trim()) {
      const label = String(action.effect).replace(/\{CL:(\d+)\}/g, (_, cap) => String(Math.min(casterLevel, Number(cap)))).replace(/\{CL\}/g, String(casterLevel));
      const rounds = num(action.effectduration, 0) || durationRounds(power.duration, casterLevel, num(opts.SIEGE_ROUND_SECONDS, 10));
      const active = state.entries.find((item) => item.id === state.active);
      const landed = [];
      const resisted = [];
      for (const target of targets) {
        if (saved.get(target.id)) {
          resisted.push(target.name);
          continue;
        }
        const effect = withoutImmune(target, cleanEffect({ label, duration: rounds, init: active ? active.initresult : entry?.initresult ?? 0 }));
        if (!effect) {
          resisted.push(`${target.name} (immune)`);
          continue;
        }
        target.effects.push(effect);
        landed.push(target.name);
      }
      // A hidden creature's part is said to the GM alone.
      const hiddenNames = new Set(targets.filter((t) => t.hidden).map((t) => t.name));
      const sayApart = (names, words) => {
        const secret = names.filter((name) => hiddenNames.has(name.replace(/ \(immune\)$/, "")));
        const open = names.filter((name) => !secret.includes(name));
        if (open.length) table().say(words(open), "Combat");
        if (secret.length) table().say(words(secret), "Combat", true);
      };
      sayApart(landed, (names) => `Effect ['${label}'] -> [to ${names.join(", ")}]${rounds ? ` for ${rounds} round${rounds === 1 ? "" : "s"}` : ""}`);
      sayApart(resisted, (names) => `${power.name}: no effect on ${names.join(", ")} (saved).`);
      results.push(...landed.map((name) => ({ target: name, effect: label, rounds })));
      changed();
    }
    if (entry && table().options?.().clearTargets === "action") entry.targets = [];
    changed();
    return { power: power.name, action: action.name ?? "", casterLevel, saves: [...saved].map(([id, success]) => ({ target: find(id).name, success })), results };
  };
}

module.exports = { create };
