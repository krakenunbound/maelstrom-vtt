// Combat rules for AD&D 2E.
function create(services) {
  const {
    SHORT_TYPE, applyKrit, applyWounds, changed, cleanEffect, effectBonus, effectiveAc, effectDice, find, gmSecret,
    hasCondition, health, krits, landOn, mustGM, natural, newCard, num, options, postResult, publish,
    putEffect, queueKritApproval, record, sayTurning, spendApplied, spending, state, table, targetsOf, vitals,
  } = services;

  function beforeEffects(entry, secret) {
    // 2E: what it rolled initiative with (a weapon's INIT), said as its turn starts, then cleared.
    if (entry.inititem) {
      table().say(`[INIT] ${entry.name}: ${entry.inititem}`, "Combat", secret);
      delete entry.inititem;
    }
  }

  const r2e = require("../../shared/adnd2e/rules.mjs");

  const k2e = require("../../shared/adnd2e/krits.mjs");

  function kritSource(bookTables, rs) {
    const found = k2e.findTables(bookTables);
    if (!k2e.hasTables(found)) return null;
    const matched = Object.values(found).filter(Boolean);
    const books = [...new Set(matched.map((r) => String(r?.source ?? "").trim()).filter(Boolean))];
    const allBookTables = (bookTables ?? []).filter((r) => books.includes(String(r?.source ?? "").trim()) && r?.data?.tablerows);
    const names = allBookTables.map((r) => String(r?.name ?? ""));
    return {
      kind: "module",
      ruleset: rs || "AD&D 2E",
      book: books[0] || "Active Crits & Fumbles module",
      books,
      tableCount: allBookTables.length || matched.length,
      tables: names.length ? names : matched.map((r) => String(r?.name ?? "")).filter(Boolean),
      hasCrit: Boolean(found.crit),
      hasFumble: Boolean(found.fumble),
      confirmGate: Boolean(found.crit && /d6/i.test(k2e.dieOf(found.crit))),
      systems: {
        arcane: names.some((n) => /arcane spell/i.test(n)),
        divine: names.some((n) => /divine spell|divine signs/i.test(n)),
        wildSurge: names.some((n) => /wild surge/i.test(n)),
        discovery: names.some((n) => /discovery/i.test(n)),
      },
    };
  }

  // AD&D 2E: a natural 20 that hits rolls the GM's Krits & Fumbles book's
  // "Critical Hit" table, a natural 1 its "Fumble"; a complication rolls the
  // table for the attack's kind (slashing, piercing, bludgeoning, missile,
  // natural), and what its words say is applied. No such book active: none.
  // forced (tests): { entryRoll, kind, roll }.
  async function resolveKrit2e(kind, source, target, swing, forced) {
    const settings = krits.cleanSettings(state.krits);
    const extra = krits.cleanExtra(state.kritsExtra);
    const isPC = source && record(source)?.type === "character";
    if (!forced) {
      if (extra.enabled === "off") return null;
      if (source && !isPC && settings.npc === "no") return null;
      const chance = settings[kind === "crit" ? "crit" : "fumble"];
      if (chance === "off" || (chance === "half" && table().dice.roll("1d2").total !== 1) || (chance === "third" && table().dice.roll("1d3").total !== 1)) return null;
    }
    const found = k2e.findTables(table().bookTables?.() ?? []);
    if (!k2e.hasTables(found)) return null;
    const { options: opts } = await options();
    const context = { weapon: swing?.name ?? "", attackType: swing?.type ?? "melee" };
    // A table of one row ("d1") needs no roll.
    const dieRoll = (formula) => (/^1d1$/.test(formula) ? 1 : table().dice.roll(formula).total);
    const lines = [];
    const entry = found[kind];
    let matching = !entry;
    let roll = 0;
    let title = "";
    if (entry) {
      roll = Number(forced?.entryRoll) || dieRoll(k2e.dieOf(entry));
      const row = k2e.rowOf(entry, roll);
      title = row?.title ?? "";
      lines.push(`${entry.name} ${k2e.dieOf(entry).replace(/^1d/, "d")} = ${roll}: ${title || "?"}.`);
      matching = k2e.rollsMatching(row?.text);
    }
    let applied = [];
    let sub = 0;
    if (matching) {
      const attackKind = forced?.kind ?? k2e.attackKind({ name: swing?.name, type: swing?.type, dmgtype: swing?.dmgtype, npc: Boolean(swing?.npc) });
      const chart = found[`${kind}_${attackKind}`];
      if (chart) {
        sub = Number(forced?.roll) || dieRoll(k2e.dieOf(chart));
        const row = k2e.rowOf(chart, sub);
        if (row) {
          title = row.title;
          lines.push(`${chart.name} ${k2e.dieOf(chart).replace(/^1d/, "d")} = ${sub}: ${row.title}. ${row.text}`);
          // The row's text is said once; what the tracker cannot keep is the GM's.
          const parts = k2e.effectsOf(row.title, row.text, kind).map((fx) => (fx.note && !fx.friendlyFire ? { note: "the rest is yours to rule" } : fx));
          if (settings.auto === "ask" && parts.length) {
            return { roll, sub, ...queueKritApproval({ kind, title: row.title, lines, parts, source, target, context, settings, opts }) };
          }
          applied = await applyKrit(parts, kind, source, target, settings, opts, context);
        }
      }
    }
    const tag = kind === "fumble" ? "[KRAKEN FUMBLE]" : "[KRAKEN CRITICAL]";
    table().say(`${tag} ${source?.name ?? "?"}${target && kind === "crit" ? ` -> ${target.name}` : ""}: ${lines.join(" ")}${applied.length ? `\n[APPLIED] ${applied.join("; ")}` : ""}`, "Combat", settings.show === "gm");
    changed();
    return { kind, roll, sub, title, applied };
  }

  async function turnUndead(turnerId, recordId, undeadIds, seat, forced) {
    const turner = recordId ? state.entries.find((entry) => entry.recordId === String(recordId)) : find(turnerId);
    if (!turner) throw new Error("The turner is not in the fight.");
    const linked = record(turner);
    if (seat.role !== "dm" && linked?.owner !== seat.name) throw new Error("Turn undead with your own character.");
    const level = linked?.type === "character" ? r2e.turnLevel(r2e.derive(linked.data)) : num(forced?.level, 0);
    if (level < 1) throw new Error(`${turner.name} cannot turn undead (a cleric, or a paladin from 3rd level).`);
    mustAct(turner);
    const alive = (entry) => health(entry).status !== "Dead";
    const rowOf = (entry) => r2e.undeadRow(entry.name, record(entry)?.data ?? {});
    const named = Array.isArray(undeadIds) && undeadIds.length ? undeadIds.map((id) => state.entries.find((entry) => entry.id === String(id))).filter(Boolean) : null;
    const picked = named ?? (targetsOf(turner).length ? targetsOf(turner) : state.entries.filter((entry) => entry.faction === "foe"));
    const undead = picked.filter((entry) => alive(entry) && rowOf(entry) !== null).sort((a, b) => rowOf(a) - rowOf(b));
    if (undead.length === 0) throw new Error("No undead to turn: target them first.");
    const rolled = forced?.roll ? { total: Number(forced.roll) } : table().roll("1d20", `[TURN UNDEAD] ${turner.name} (level ${level})`, linked?.name ?? "Combat", false, { by: turner.name });
    let count = Number(forced?.count) || table().dice.roll("2d6").total;
    let bonus = false;
    const { options: opts } = await options();
    const lines = [];
    for (const entry of undead) {
      const row = rowOf(entry);
      const result = r2e.turnAgainst(level, row);
      const type = r2e.UNDEAD[row][0];
      if (result.impossible) {
        lines.push(`${entry.name} (${type}): beyond ${turner.name}'s power`);
        continue;
      }
      if (!result.auto && rolled.total < result.need) {
        lines.push(`${entry.name} (${type}): unaffected (needs ${result.need})`);
        continue;
      }
      if (count <= 0) {
        lines.push(`${entry.name} (${type}): not reached`);
        continue;
      }
      if (result.more && !bonus) {
        bonus = true;
        count += table().dice.roll("2d4").total;
      }
      count -= 1;
      if (result.destroy) {
        const now = vitals(entry);
        await applyWounds(entry, Math.max(1, now.hp - now.wounds), `[TURN UNDEAD] ${turner.name} destroys ${entry.name}`, opts);
        lines.push(`${entry.name} (${type}): DESTROYED`);
      } else {
        const rounds = table().dice.roll("3d4").total;
        putEffect(entry, "Turned (flees the turner)", rounds);
        lines.push(`${entry.name} (${type}): TURNED for ${rounds} rounds${result.need ? ` (needed ${result.need})` : ""}`);
      }
    }
    sayTurning(`[TURN UNDEAD] ${turner.name}, turning as a level ${level} cleric: d20 = ${rolled.total}.`, lines, undead);
    changed();
    return { level, roll: rolled.total, results: lines };
  }

  // --- AD&D 2E ----------------------------------------------------------------
  // A creature's attacks: a character's weapons (its sheet's: THAC0, to-hit,
  // damage to Small/Medium and to Large) or an NPC's (its block's attacks, by
  // their place in the list, or by name). A full round: an NPC's every attack
  // (claw, claw, bite), a character's weapon as often as its rate (a warrior's
  // 3/2: twice every other round).
  function weapon2e(who, key, seat) {
    if (who.recordId) {
      const linked = table().records.get(who.recordId);
      if (!linked || linked.type !== "character") throw new Error("No such character.");
      if (seat.role !== "dm" && linked.owner !== seat.name) throw new Error("That is not your character.");
      const data = r2e.derive(linked.data);
      // A plain attack (the sheet's THAC0): d20 and nothing else, no weapon's modifiers; a punch's damage if it lands.
      const basic = key === "basic" ? { name: "Attack", tohit: 0, damage: data.attacks?.unarmed?.damage ?? "1d2", damagelarge: data.attacks?.unarmed?.damagelarge ?? "1d2", type: "melee", dmgtype: "B" } : null;
      const attack = basic ?? data.attacks?.[key] ?? Object.values(data.attacks ?? {}).find((item) => item.item === key || item.name.toLowerCase() === String(key).toLowerCase());
      if (!attack) throw new Error("No such weapon.");
      const swing = { name: attack.name, tohit: attack.tohit, damage: attack.damage, damagelarge: attack.damagelarge, type: attack.type, dmgtype: attack.dmgtype ?? "" };
      const times = attack.rate === "2/1" ? 2 : attack.rate === "3/2" && state.round % 2 === 0 ? 2 : 1;
      return { actor: linked.name, name: attack.name, type: attack.type, thaco: data.thaco, swing, swings: Array(times).fill(swing), damage: attack.damage, entry: state.entries.find((entry) => entry.recordId === linked.id) ?? null, record: linked };
    }
    mustGM(seat);
    const entry = find(who.entryId);
    const stats = r2e.npcStats(record(entry)?.data ?? {});
    const attacks = stats.attacks.length ? stats.attacks : [{ name: "Attack", tohit: 0, damage: "1d6", damagelarge: "1d6", type: "melee" }];
    const attack = attacks[Number(key)] ?? attacks.find((item) => item.name.toLowerCase() === String(key).toLowerCase());
    if (!attack) throw new Error("No such attack.");
    const swingOf = (item) => ({ name: item.name, tohit: item.tohit, damage: item.damage, damagelarge: item.damagelarge, type: item.type, dmgtype: item.dmgtype ?? "", npc: true });
    return { actor: entry.name, name: attack.name, type: attack.type, thaco: entry.recordId ? stats.thaco : num(entry.thaco, 20), swing: swingOf(attack), swings: attacks.map(swingOf), damage: attack.damage, entry };
  }
  // A target's size for a weapon's damage: a creature's block says Large (L, H, G); characters are Small or Medium.
  function large2e(target) {
    const linked = record(target);
    return linked && linked.type !== "character" ? r2e.isLarge(linked.data?.size) : false;
  }
  // One roll per target (a full round: each attack at the first target): d20
  // + to-hit + ATK effects against THAC0 - AC (AC effects lower the AC); a
  // natural 20 hits, a natural 1 misses.
  async function attack2e(plan, from, { full = false } = {}) {
    const source = plan.entry;
    mustAct(source);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const targets = targetsOf(source);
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
    const formulaFor = (swing, target) => {
      const ctx = { weapon: swing.name, attackType: swing.type };
      // GRANTATK: a krit left the target open (+2 to the next melee/ranged attack against it).
      const atk = num(swing.tohit, 0) + effectBonus(source, "ATK", target, ctx) + (target ? effectBonus(target, "GRANTATK", source, ctx) : 0);
      return `1d20${atk ? `${atk > 0 ? "+" : ""}${atk}` : ""}${effectDice(source, "ATK", target, ctx)}`;
    };
    const swingsFor = full ? plan.swings : [plan.swing];
    const results = [];
    if (source) source.hitOn = targets.length ? {} : null;
    if (targets.length === 0) {
      for (const [index, swing] of swingsFor.entries()) {
        const allowFumble = canFumbleThisSwing(index);
        const roll = table().roll(formulaFor(swing, null), `[ATTACK]${kind} ${swing.name}${swingsFor.length > 1 ? ` #${index + 1}` : ""} [THAC0 ${plan.thaco}]`, from, false, { result: "NO TARGET", by: plan.actor });
        if (source) spendApplied(source);
        const krit = natural(roll) === 1 && allowFumble ? await resolveKrit2e("fumble", source, null, swing) : null;
        results.push({ total: roll.total, hit: null, natural: natural(roll), ...(krit ? { krit } : {}) });
      }
      changed();
      return results;
    }
    const rounds = full ? swingsFor.map((swing) => ({ swing, target: targets[0] })) : targets.map((target) => ({ swing: plan.swing, target }));
    for (const [index, { swing, target }] of rounds.entries()) {
      const allowFumble = canFumbleThisSwing(index);
      const ac = effectiveAc(target, source, { ranged: swing.type === "ranged" });
      const need = plan.thaco - ac;
      const rolled = table().act(formulaFor(swing, target), "attack");
      if (source) spendApplied(source);
      if (target) spendApplied(target);
      const die = natural(rolled);
      const hit = die === 20 || (die !== 1 && rolled.total >= need);
      const verdict = die === 20 ? "AUTOMATIC HIT" : die === 1 ? "AUTOMATIC MISS" : hit ? "HIT" : "MISS";
      const label = `[ATTACK]${kind} ${swing.name}${full && rounds.length > 1 ? ` #${index + 1}` : ""} [THAC0 ${plan.thaco}] [AC ${ac}] [${verdict} ${rolled.total} vs ${need}] -> [at ${target.name}]`;
      postResult(rolled, label, `[ATTACK] ${plan.name} -> [at ${target.name}]`, from, Boolean(target.hidden) || gmSecret(plan.entry), { result: hit ? "HIT" : "MISS", by: plan.actor, against: need, target: target.name }, plan.entry, target);
      if (source) {
        const now = hit ? { name: swing.name, damage: swing.damage, damagelarge: swing.damagelarge, type: swing.type, dmgtype: swing.dmgtype } : "miss";
        const before = source.hitOn[target.id];
        source.hitOn[target.id] = [...(Array.isArray(before) ? before : []), now];
      }
      const krit = die === 20 && hit ? await resolveKrit2e("crit", source, target, swing) : die === 1 && allowFumble ? await resolveKrit2e("fumble", source, target, swing) : null;
      results.push({ target: target.name, total: rolled.total, ac, need, hit, natural: die, ...(krit ? { krit } : {}) });
    }
    changed();
    return results;
  }
  // Damage after an attack: each hit its own roll, the weapon's damage to the
  // target's size (Large, or Small and Medium) + DMG effects, at least 1. With
  // no attack since the last damage, it lands once on every target.
  async function damage2e(plan, from, opts) {
    mustAct(plan.entry);
    const kind = SHORT_TYPE[plan.type] ? ` (${SHORT_TYPE[plan.type]})` : "";
    const hitOn = plan.entry?.hitOn ?? null;
    const all = targetsOf(plan.entry);
    if (plan.entry) plan.entry.hitOn = null;
    const rolls = [];
    let total = 0;
    const rollOne = async (target, swing) => {
      const big = target ? large2e(target) : false;
      const dice = String((big ? swing.damagelarge : swing.damage) || swing.damage).replace(/\s+/g, "");
      const ctx = { weapon: swing.name, attackType: swing.type ?? plan.type };
      const bonus = effectBonus(plan.entry, "DMG", target, ctx);
      let formula = `${dice}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}${effectDice(plan.entry, "DMG", target, ctx)}`;
      // A critical's mark (maximum damage, an extra die) applies ONLY to its matching weapon & target and is used up.
      let tag = "";
      const mark = plan.entry?.effects.find(
        (effect) =>
          krits.isMark(effect.label) &&
          (!effect.weapon || effect.weapon.toLowerCase() === String(swing.name ?? "").toLowerCase()) &&
          (!effect.targetId || !target || effect.targetId === target.id),
      );
      if (mark) {
        const marked = krits.markedFormula(dice, bonus, mark.label);
        if (marked) [formula, tag] = [marked.formula, ` ${marked.tag}`];
        plan.entry.effects = plan.entry.effects.filter((effect) => effect !== mark);
      }
      const card = newCard("damage", swing.dmgtype ?? plan.dmgtype ?? "", swing.name);
      const roll = table().roll(formula, `[DAMAGE]${kind} ${swing.name}${target ? ` [${big ? "LARGE" : "S/M"}] -> [at ${target.name}]` : ""}${tag}`, from, Boolean(target?.hidden), { by: plan.actor, card: card.id });
      const amount = Math.max(1, roll.total);
      total += amount;
      card.total = amount;
      if (target) await landOn(card, target, amount, `[DAMAGE] ${swing.name}`, opts);
      else publish(card);
      rolls.push({ target: target?.name ?? null, amount, large: big });
    };
    if (all.length === 0) await rollOne(null, plan.swing);
    const missed = [];
    for (const target of all) {
      const hits = hitOn ? [].concat(hitOn[target.id] ?? "miss") : [plan.swing];
      const landed = hits.filter((hit) => hit !== "miss");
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
  // A saving throw: d20 + the modifier given + SAVE effects, at or above the
  // creature's number for that save.
  async function save2e(entry, statIn, modIn, from, castName, secret = false) {
    const save = r2e.saveKey(statIn);
    const linked = record(entry);
    const target = linked?.type === "character" ? num(r2e.derive(linked.data).saves[save].total, 20) : linked ? num(r2e.npcStats(linked.data).saves[save], 20) : r2e.savesFor("warrior", 1)[save];
    const modifier = Math.round(num(modIn, 0)) + effectBonus(entry, "SAVE");
    const rolled = table().act(`1d20${modifier ? `${modifier > 0 ? "+" : ""}${modifier}` : ""}${effectDice(entry, "SAVE")}`, castName ? "none" : "save");
    const success = rolled.total >= target;
    const name = r2e.SAVE_NAMES[save];
    const label = `[SAVE] ${castName ? `${castName} (${name})` : name} [NEEDS ${target}] [${success ? "SUCCESS" : "FAILURE"} ${rolled.total} vs ${target}]`;
    table().postRoll(rolled, label, from ?? entry.name, Boolean(entry.hidden || secret), { result: success ? "SAVED" : "FAILED", by: entry.name });
    return { name: entry.name, success, total: rolled.total, target, save };
  }

  // modifiers added); over it, it breaks: flees or surrenders. A rating of 19 or more never breaks (Fearless).
  function morale2e(entryId, bonus, seat) {
    mustGM(seat);
    const entry = find(entryId);
    const linked = record(entry);
    const rating = Number(/(\d+)/.exec(String(linked?.data?.morale ?? ""))?.[1] ?? 0);
    if (!rating) throw new Error(`${entry.name} has no morale rating.`);
    const score = Math.max(2, Math.min(20, rating + Math.max(-10, Math.min(10, Math.round(num(bonus, 0))))));
    const rolled = table().dice.roll("2d10");
    const stands = score >= 19 || rolled.total <= score;
    table().postRoll(rolled, `[MORALE] ${entry.name} [MORALE ${score}] [${stands ? "STANDS" : "BREAKS"} ${rolled.total} vs ${score}]`, "Combat", Boolean(entry.hidden), { result: stands ? "SUCCESS" : "FAILURE", by: entry.name, against: score });
    if (!stands) putEffect(entry, "Morale broken (flees or surrenders)", 0, false);
    changed();
    return { name: entry.name, total: rolled.total, score, stands };
  }

  function breakCasting(entry) {
    const held = entry.effects.filter((effect) => /^Casting .*\(C\)/.test(effect.label));
    if (!held.length) return;
    entry.effects = entry.effects.filter((effect) => !held.includes(effect));
    for (const effect of held) table().say(`[CONCENTRATION] ${entry.name} is hit: ${effect.label.split(";")[0].trim()} is lost.`, "Combat", entry.hidden);
    changed();
  }

  async function initiative(pick, seat, extra) {
    // 2E: d10 + modifiers (the ruleset's initiativeOf: a weapon's speed factor, else the sheet's
    // own: the Dexterity reaction adjustment off), the lowest first.
    for (const entry of pick) {
      const linked = record(entry);
      const character = linked?.type === "character";
      // A player rolls once a round (FG 2E); again only on purpose (force), and the table is told. The GM any time.
      if (character && seat.role !== "dm" && entry.initrolled && !extra.force) throw new Error(`${entry.name} has rolled initiative this round. Hold Shift to roll again (the table is told).`);
      // A spell's initiative: its casting time (the book's castinitiative), and the caster is Casting it until its turn.
      const spell = extra.spell ? table().records.list({ type: "spell" }).find((item) => item.name.toLowerCase() === String(extra.spell).toLowerCase()) : null;
      if (extra.spell && !spell) throw new Error(`No ${extra.spell} in the active books.`);
      const own = spell ? { bonus: num(spell.data?.castinitiative, 0), item: spell.name } : character ? r2e.initiativeOf(r2e.derive(linked.data), String(extra.weapon ?? "")) : { bonus: linked?.type === "npc" ? r2e.npcInitiativeOf(linked.data) : entry.init, item: "" };
      // INIT effects (numbers and dice) add to it.
      const bonus = own.bonus + effectBonus(entry, "INIT");
      const roll = table().roll(`1d10${effectDice(entry, "INIT")}${bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}`, `[INIT] ${entry.name}${own.item ? ` [MOD: ${own.item}]` : ""}`, seat.role === "dm" ? "Combat" : seat.name, entry.hidden);
      if (character && seat.role !== "dm" && entry.initrolled) table().say(`${entry.name} rolls initiative again.`, "Combat");
      entry.initresult = roll.total;
      if (spell) {
        // Casting until it goes off (FG 2E): hit before then, the spell is lost (breakCasting).
        entry.effects = entry.effects.filter((effect) => !/^Casting .*\(C\)/.test(effect.label));
        const casting = cleanEffect({ label: `Casting ${spell.name}; (C)`, duration: 1, init: entry.initresult });
        if (casting) entry.effects.push(casting);
      }
      // Only a player's own roll counts (the GM's rolls for the table, as FG's tracker menu, do not).
      if (character && seat.role !== "dm") entry.initrolled = true;
      if (own.item) entry.inititem = own.item;
      else delete entry.inititem;
    }
    changed();
  }

  function mustAct(entry) {
    if (!entry) return;
    const status = health(entry).status;
    if (["Dying", "Unconscious", "Dead"].includes(status)) throw new Error(`${entry.name} is ${status.toLowerCase()} and cannot act.`);
    const why = ["paralyzed", "petrified", "stunned", "unconscious", "helpless", "held"].find((name) => hasCondition(entry, name));
    if (why) throw new Error(`${entry.name} is ${why} and cannot act.`);
  }

  async function onTurn(entry, opts) {
    if (health(entry).status === "Dying" && !entry.stabilized && state.round > 0 && entry.bleedRound < state.round) {
      entry.bleedRound = state.round;
      await applyWounds(entry, 1, "[DAMAGE] Dying", opts);
    }
  }

  function stabilize(entry, helperRecordId, seat) {
    const helper = helperRecordId ? table().records.get(String(helperRecordId)) : null;
    if (helper && seat.role !== "dm" && helper.owner !== seat.name) throw new Error("Bind their wounds with your own character.");
    if (!helper && seat.role !== "dm") throw new Error("Which of your characters binds their wounds?");
    entry.stabilized = true;
    table().say(`${helper?.name ?? "Someone"} binds ${entry.name}'s wounds: unconscious, no longer dying.`, "Combat", entry.hidden);
    changed();
    return { success: true, status: health(entry).status };
  }

  function npcView(entry, rec) {
    const stats = r2e.npcStats(rec.data);
    return { attacks: stats.attacks.map((attack, index) => ({ key: String(index), name: attack.name, bonus: attack.tohit, thaco: stats.thaco, damage: `${attack.damage}${attack.damagelarge && attack.damagelarge !== attack.damage ? ` / ${attack.damagelarge} L` : ""}` })) };
  }

  return {
    descendingAc: true,
    beforeEffects,
    setup: (source) => r2e.npcStats(source.data),
    view(entry, rec, { isChar }) {
      const turns = isChar ? r2e.turnLevel(r2e.derive(rec.data)) : 0;
      return turns > 0 ? { turns } : {};
    },
    npcView, initiative, mustAct, onTurn, stabilize, onDamage: breakCasting,
    turnUndead, morale: morale2e, critical: resolveKrit2e, kritSource,
    criticalSave: (who, stat, secret = false) => save2e(who, stat, 0, "Combat", "Kraken Krit", secret),
    weapon: weapon2e,
    attack: (plan, from, opts, rolledOn) => spending(rolledOn, attack2e(plan, from, opts), false),
    damage: (plan, from, opts) => spending(plan.entry, damage2e(plan, from, opts)),
    save: (entry, stat, cl, from, name) => spending(entry, save2e(entry, stat, cl, from, name)),
  };
}

module.exports = { create };
