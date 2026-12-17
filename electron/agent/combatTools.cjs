const party = require("../party.cjs");
async function callTool(name, args, ctx) {
  const tool = TOOLS.find((item) => item.name === name);
  if (!tool) throw new Error(`Unknown tool ${name}.`);
  // The agent is the GM: its rolls read the GM's modifier stack (electron/modifiers.cjs).
  return require("../modifiers.cjs").run("@gm", () => tool.run(args && typeof args === "object" ? args : {}, ctx));
}
const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_combat",
    description:
      "The combat tracker (SiegeCore rules: d10 initiative, high to low; unconscious enemies lose their turns; effect durations count down each round; the dying bleed). action view (default); delay (id: the active creature waits, out of the order, and the turn passes on; its owner or the GM) and act-now (id: a delayed creature takes its turn at once, after the one acting, and keeps that initiative); init reads the table option initGroup (kraken_table_options: each, or kind: one roll per kind of creature), next reads skipDead and the add reads npcNumbering; place-token (id, x, y: the entry's token onto the open map at that point, tied to it; moved there if it has one); add (recordId of a character or NPC, count, hidden, place: also put tokens on the map; or entry {name, faction, hp, ac, init}); add-party; init (which: an entry id, npcs or all); next (next turn); round (next round); prev (Back: undoes the last turn change, Next turn, Next round or set-turn: whose turn and the round go back, effects it ended come back with their durations, durations it counted down go back up, ongoing damage and the dying's bleeding it did are healed, death saves and targets it changed restored; what happened since stays; with no change kept, the arrow moves back); round-back (undoes the turn changes back to the last turn of the round before; with none kept, the counter alone); set-turn (id: make it that entry's turn, as FG's turn arrow dragged to it); end (removeNpcs); update (id, patch {name, faction, init, initresult, hp, wounds, ac, hidden}); remove (id); damage / heal (id, amount); effect (id, effect {label, duration in rounds, gmOnly}); effect-remove (id, effectId); target (id: the attacker entry, targetId, on true/false); clear-targets (id); attack / damage-roll (a character: recordId + weapon = its inventory key; an NPC: id + weapon = its attack key from view's attacks): SiegeCore's attack, one d20 per target against its AC (equal hits), damage rolled once and put on every target; save (id, attribute, cl): a SIEGE save; cast (recordId, power: its powers key, castAction: the power's actions key): spends a slot, targets save against the caster level, damage halves or cancels on a save, effects land on those who failed, healing goes to the targets. target-area: the source (id) targets everyone whose token is within radius feet of x, y (faction to narrow), for an area spell. krits: critical hits and fumbles (the Castle Keeper's Guide options as Kraken Krits & Fumbles: a natural 20 rolls the critical table, a natural 1 the fumble table, and the result is applied: effects, damage, the next damage roll at maximum or doubled; ranged attacks use up ammunition; spells with spell resistance on are checked first). settings: { mode opt5|opt6|opt1|opt4, crit/fumble always|half|third|off, auto yes|no, npc yes|no, show all|gm, death gm|apply } (omit to read them). krit-test: roll a critical (kind crit) or fumble (kind fumble) for id against targetId (table, roll to fix the result). In a D&D 5E campaign the tracker plays FG's 5E rules instead: init d20 + DEX; attack d20 + bonus against AC, a natural 20 a CRITICAL HIT (the next damage roll doubles its dice), a natural 1 an AUTOMATIC MISS, no krits; save (id, attribute, cl = the DC); cast (recordId or id, power = the spell's name): a slot of its level (or the lowest free above), attack roll or save against the caster's DC, damage (cantrips scale, half on a save where the spell says), healing, effects; a creature at 0 hit points is dead, a character Dying: death-save (id) rolls its death saving throw. In a Descending Darkness campaign the same d20 rules, but a Dying character has no death saves: it loses 1 Health each of its turns, and stabilize (id, recordId: the ally steadying them) rolls that ally's Wisdom against 12 to stop it; dead at minus its maximum Health. In a D&D 3.5E campaign the tracker plays FG's 3.5E rules: init d20 + its bonus; attack (weapon: a character's attacks key, an NPC's attack by its place, 0 the first) d20 + bonus against AC, a natural 20 hits and a 1 misses, a roll in the weapon's threat range (19-20, 18-20) that hits is CONFIRMED by a second roll to be a CRITICAL HIT, full true rolls every iterative bonus at the first target; damage-roll rolls each hit, a critical rolled x2/x3/x4 (dice and bonuses), at least 1; save (id, attribute fortitude, reflex or will, cl = the DC), a natural 20 saves and a 1 fails; at 0 hit points Disabled, -1 to -9 Dying (each turn 10% to become Stable, else 1 more lost), dead at -10; no krits. In an AD&D 2E campaign the tracker plays 2E: init d10 + modifiers, the LOWEST first; attack d20 + to-hit against THAC0 - the target's AC (AC effects lower it), a natural 20 hits and a 1 misses; full true: an NPC's every attack (claw, claw, bite) or a warrior's 3/2 or 2/1 at the first target; damage-roll rolls each hit's damage by the target's size (Small or Medium, or Large for an NPC whose size is L, H or G), at least 1; save (id, attribute paralyzation, rod, petrification, breath or spell, cl = a modifier added to the roll), d20 at or above the save's number; a creature dies at 0, a character at 0 to -9 is Dying (a hit point lost each round), stabilize (id, recordId) binds the wounds (no roll); dead at -10; turn-undead (recordId of a cleric, or a paladin from 3rd level, or id; undead: entry ids, else its targets, else every undead foe): one d20 against the turning table for each undead's type (by name, else its hit dice), 2d6 undead affected weakest first, T turned for 3d4 rounds (an effect), D destroyed (D*: 2d4 more); krits come from the GM's Krits & Fumbles 2E book when it is active (its Critical Hit and Fumble tables, then the attack kind's table: slashing, piercing, bludgeoning, missile, natural), the row applied (extra damage, maximum or an extra die on the next damage roll, AC and to-hit penalties, GRANTATK: the next attack against it gains, prone or a save against it), the rest left to the GM; krit-test takes entryRoll, attackKind and roll. In a Cairn campaign the tracker plays Cairn: init puts the PCs first (each saves DEX to act in the first round; a failure loses that turn) and their opponents after; attack (a character's weapon: its attacks key, unarmed for fists; an NPC's attack key) always hits: the weapon's die (d6+d6: both, the best kept; mode impaired d4, enhanced d12; a blast rolls for each target, else the first target only; a detachment's attacks are enhanced and blast, an individual's on a detachment impaired) less the target's Armor (at most 3) comes off HP, then STR; STR damage asks a STR save (the new score) against Critical Damage: a PC is Dying (stabilize with kraken_cairn), an NPC dead (a detachment routed); a PC's HP taken to exactly 0 rolls the Scars table; STR 0 is death; damage-roll is not used; damage (id, amount) is damage past Armor; save (id, attribute str, dex or wil): d20 at or under, 1 succeeds, 20 fails; morale (faction or id): a WIL save to stand, else Fleeing (also made by itself at a side's first casualty and at half, and for a lone foe at 0 HP); attack-together (ids, targetId): several attackers at one foe, every die rolled, the highest kept. In a Basic Fantasy campaign the tracker plays the Basic Fantasy RPG 4th Edition: init d6 + Dexterity bonus (+1 a Halfling), the highest first; attack d20 + attack bonus (+ Strength in melee, Dexterity with missiles; a monster's by its hit dice) at or above the target's AC (ascending; AC effects raise it), a natural 20 hits and a 1 misses, no krits; damage-roll rolls each hit, at least 1; save (id, attribute death, wands, paralysis, breath or spells, cl = a modifier added to the roll), d20 at or above the number (a monster saves as its listed class and level), a natural 1 fails and a 20 saves; anyone at 0 hit points is dead; turn-undead (recordId of a Cleric, or id; undead: entry ids, else its targets, else every undead foe): one d20 against the Clerics vs. Undead table (by type, else hit dice), 2d6 hit dice of undead affected weakest first (at least one), T turned (flees for 2d4 turns: an effect in rounds), D damaged 1d8 a cleric level (destroyed at 0, else turned); morale (id, bonus): an NPC's 2d6 at or under its morale score (12 never fails). AD&D 2E: morale (id, bonus): the NPC's 2d10 at or under its morale rating (its block's Average (8-10): the first number; 19 or more never breaks), else Morale broken (flees or surrenders): roll it when the side's first one falls and again at half. In a Fate Core or Fate Accelerated campaign the tracker plays a Fate conflict (physical or mental: kraken_fate conflict): init sets the turn order without dice (Core Notice, then Athletics, then Physique; mental Empathy, Rapport, Will; FAE Quick, mental Careful); attack (a character: recordId + weapon = a skill, Fight, Shoot or Provoke (FAE an approach: forceful, flashy...); an NPC: id + weapon = an attack key from view) rolls 4dF + the rating (+2 for each of invokes) against the first target's 4dF + its best defence (Athletics or Fight, Will; FAE Careful or Quick); the shifts: a tie gives the attacker a boost (a scene aspect with a free invoke), a defence by 3 or more the defender; a hit on an NPC is absorbed by itself the lightest way (one stress box and its free consequences), or it is taken out; a hit on a player's character waits (fate.pending with its options) for absorb (id, choice: plan index, or box + consequences, names) or concede; concede (id): out of the conflict on their own terms, a fate point and one for each consequence taken in it; damage (id, amount) is a hit of that many shifts; heal clears the stress; save (id, attribute = a skill or approach, cl = an opposition when given) rolls it; the taken out and conceded lose their turns; end clears everyone's stress (consequences stay). damage-roll is not used.",
    inputSchema: object({
      action: { type: "string", enum: ["view", "add", "add-party", "power-damage", "power-effect", "init", "init-clear", "next", "round", "prev", "round-back", "set-round", "remove-faction", "clear-effects", "set-turn", "delay", "act-now", "end", "update", "remove", "damage", "heal", "effect", "effect-update", "effect-remove", "target", "target-faction", "target-box", "clear-targets", "apply-card", "apply-roll", "attack", "damage-roll", "save", "cast", "krits", "krit-decide", "krit-test", "target-area", "death-save", "stabilize", "turn-undead", "ship-attack", "place-token", "morale", "attack-together", "absorb", "concede", "reaction", "clear-timed-effects", "advance-rounds", "set-health", "swap-init", "spend", "place-faction"] },
      invokes: { type: "array", items: { type: "object", properties: { aspect: { type: "string" }, free: { type: "boolean" } } }, description: "attack (Fate): aspects invoked before the roll, +2 each (a fate point each, the GM's pool for an NPC, or free: a scene aspect's free invoke)" },
      choice: { type: "object", properties: { plan: { type: "number" }, box: { type: "number" }, consequences: { type: "array", items: { type: "string" } }, names: { type: "object" }, out: { type: "boolean" } }, description: "absorb (Fate): plan (an index in the entry's fate.pending.options, 0 the lightest) or box + consequences [mild, moderate, severe, extreme, mild2, mild3]; names {mild: 'Bruised Ribs'}: the consequences' aspects; out: taken out instead" },
      mode: { type: "string", enum: ["", "impaired", "enhanced"], description: "attack (Cairn): impaired rolls d4 (cover, bound hands), enhanced d12 (a helpless foe, a daring maneuver)" },
      ids: { type: "array", items: { type: "string" }, description: "attack-together (Cairn): the attackers' entry ids, at targetId" },
      round: number("set-round: the round number typed in (FG's round counter; back or forward, nothing undone)"),
      faction: { type: "string", enum: ["foe", "friend", "neutral", "nonfriend"], description: "remove-faction: foe removes the foes, nonfriend everyone not friendly (FG's menu); clear-effects takes every effect off; morale (Cairn): the side that saves WIL (or id: one creature); target-area: only these; target-faction: friend (the source's side, itself too) or foe (the other side), as the map toolbar's Target all friendlies / foes; clear-targets: only those of that side" },
      x1: number("target-box: one corner, scene pixels"),
      y1: number("target-box: one corner, scene pixels"),
      x2: number("target-box: the other corner"),
      y2: number("target-box: the other corner"),
      add: { type: "boolean", description: "target-box: add to the targets instead of replacing them" },
      card: string("apply-card: the damage or healing roll's card (its chat line's roll.card)"),
      mult: { type: ["number", "string"], description: "apply-card: what the creature (targetId) takes now: 0, 0.5, 1, 2, or heal (the roll heals it); only the difference from what it took is applied" },
      rollDrop: { type: "object", description: "apply-roll: a chat roll dropped on targetId: {kind: damage|heal|attack, total, type (damage), natural (attack's d20), name, by (the attacker's name)}" },
      targetId: string("target: the entry to target"),
      on: { type: "boolean", description: "target: add (true) or drop (false)" },
      weapon: string("attack / damage-roll: inventory key (character) or attack key (NPC)"),
      difficulty: number("Call of Cthulhu attack: 1 Regular, 2 Hard, or 3 Extreme"),
      bonusDice: number("Call of Cthulhu attack: bonus dice (+1 or +2) or penalty dice (-1 or -2)"),
      attribute: string("save: strength, dexterity, constitution, intelligence, wisdom or charisma (3.5E: fortitude, reflex or will; 2E: paralyzation, rod, petrification, breath or spell)"),
      full: { type: "boolean", description: "attack (3.5E): a full attack, every iterative bonus (+11/+6/+1) at the first target; (2E): a full round, an NPC's every attack or a warrior's 3/2 or 2/1" },
      cl: number("save: the challenge level (5E: the DC)"),
      advantage: { type: "string", enum: ["", "advantage", "disadvantage"], description: "save (5E): roll with advantage or disadvantage; the tracker's effects still count" },
      power: string("cast: the powers key of the character (recordId) or of the NPC on the tracker (id) (an NPC's caster level is its hit dice and its uses per day are counted); save, power-damage, power-effect: the NPC action's name"),
      castAction: string("cast: the power's actions key"),
      source: string("save: the creature whose action asks for it (an NPC's entry), with power: its result counts for that action's damage and condition"),
      half: { type: "boolean", description: "save: half damage on a success (\"half as much damage on a successful one\")" },
      formula: string("power-damage: the damage dice, as 18d6"),
      damageType: string("power-damage: its damage type"),
      slot: number("cast (5E): the slot level to cast with (FG's upcast; its level or higher; default the lowest free)"),
      id: string("Tracker entry id"),
      recordId: string("Character or NPC record id"),
      count: number("How many of that NPC"),
      otherId: string("swap-init: the other entry whose initiative is swapped with id's"),
      wounds: number("set-health: the wounds typed (no damage rules run)"),
      temp: number("set-health: a character's temporary hit points"),
      name: string("spend: the NPC action's name ([USED]; a Recharge power rolls a d6 at its turn)"),
      hidden: { type: "boolean" },
      place: { type: "boolean", description: "Also place tokens on the map" },
      entry: { type: "object" },
      which: string("init: an entry id, npcs, pcs or all (init-clear: everyone's initiative cleared)"),
      spell: string("init (one entry): initiative casting this spell, its casting time added (2E: the caster is Casting it until its turn; hit before then, it is lost)"),
      removeNpcs: { type: "boolean" },
      patch: { type: "object" },
      amount: number("Damage or healing"),
      effect: { type: "object", properties: { label: { type: "string" }, duration: { type: "number" }, gmOnly: { type: "boolean" } }, additionalProperties: false },
      effectId: string("Effect id"),
      settings: { type: "object", description: "krits: the choices to change" },
      kind: { type: "string", enum: ["crit", "fumble"], description: "krit-test" },
      decision: { type: "string", enum: ["apply", "substitute", "reveal", "skip"], description: "krit-decide: GM decision on a pending critical/fumble approval" },
      table: string("krit-test: a table key (opt5_crit, opt6_fumble...)"),
      roll: number("krit-test: the table roll (2E: the kind's table)"),
      entryRoll: number("krit-test, 2E: the Critical Hit / Fumble entry table's roll (5-6: a complication)"),
      attackKind: { type: "string", enum: ["slashing", "piercing", "bludgeoning", "missile", "natural"], description: "krit-test, 2E: which kind's table" },
      undead: { type: "array", items: { type: "string" }, description: "turn-undead: the undead entries' ids (default: the turner's targets, else every undead foe)" },
      range: { type: "string", enum: ["map", "Adjacent", "Close", "Short", "Medium", "Long", "Very Long", "Distant"], description: "ship-attack: the range band, or map: from the squares between the two ships' tokens (0 Adjacent, 1 Close, up to 3 Short, 8 Medium, 20 Long, 50 Very Long, more Distant)" },
      arc: { type: "string", enum: ["", "classic", "auto", "fore", "port", "starboard", "aft"], description: "ship-attack: optional target facing arc for interactive SSD bubbles (auto uses target's presented facing; fore/port/starboard/aft hits that facing's Shields -> Armour -> Structure; omit or classic for classic hull damage)" },
      template: { type: "object", description: "cast: a spell with an area (Fireball, Burning Hands, Sleep) placed where its caster points: {x, y} world pixels (a sphere's centre; for a cone, line or cube from the caster, a point in its direction), or {angle} (degrees clockwise from east, from the caster); everyone inside becomes the caster's target, then the spell is cast (a buff only on allies, a harmful spell on creatures of the caster's choice only on the others)" },
      x: number("target-area: scene pixels across"),
      y: number("target-area: scene pixels down"),
      radius: number("target-area: feet (Sleep: 15 ft radius, a fireball 20)"),
      bonus: number("morale (Basic Fantasy): the GM's adjustment to the morale score (at most +2 or -2)"),
    }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const { combat, seat, map } = agent;
      const action = args.action ?? "view";
      if (action === "add") {
        const added = await combat.add(args.entry ?? { recordId: args.recordId, count: args.count, hidden: args.hidden }, seat);
        if (args.place && map.scene()) {
          for (const entry of Array.isArray(added) ? added : [added]) {
            if (entry.tokenId) continue;
            const token = map.place({ recordId: entry.recordId, name: entry.name, hidden: entry.hidden, faction: entry.faction, allowSecond: false }, seat);
            combat.update(entry.id, { tokenId: token.id }, seat);
          }
        }
      } else if (action === "add-party") {
        const members = (await party.partyView(agent)).members;
        // Nobody on the party sheet: say so, not a silent nothing.
        if (!members.length) throw new Error("The party sheet is empty: add characters to it first.");
        for (const record of members) await combat.add({ recordId: record.id }, seat);
      } else if (action === "init") await combat.rollInit(args.which ?? "all", seat, { ...(args.weapon ? { weapon: String(args.weapon) } : {}), ...(args.spell ? { spell: String(args.spell) } : {}) });
      else if (action === "init-clear") combat.clearInit(seat);
      else if (action === "next") await combat.next(seat);
      else if (action === "round") await combat.nextRound(seat);
      else if (action === "prev") combat.previous(seat);
      else if (action === "round-back") combat.roundBack(seat);
      // FG's round typed in, its menu's delete foes / non-friendly and clear effects.
      else if (action === "set-round") combat.setRound(args.round, seat);
      else if (action === "remove-faction") combat.removeFaction(args.faction === "nonfriend" ? "nonfriend" : "foe", seat);
      else if (action === "clear-effects") combat.clearEffects(seat);
      // FG 5E's React? box (on: spent) and Clear Expiring Effects.
      else if (action === "reaction") return out(combat.reaction(String(args.id ?? ""), args.on !== false, seat));
      else if (action === "clear-timed-effects") return out(combat.clearTimedEffects(seat));
      // FG's advance N rounds, typed Wnd and Tmp, initiative swapped by a drag, an NPC action's [USED] (recharge).
      else if (action === "advance-rounds") return out(await combat.advanceRounds(Number(args.count) || 1, seat));
      else if (action === "set-health") return out(combat.setHealth(String(args.id ?? ""), { wounds: args.wounds, temp: args.temp }, seat));
      else if (action === "swap-init") return out(combat.swapInitiative(String(args.id ?? ""), String(args.otherId ?? ""), seat));
      else if (action === "spend") return out(combat.spendAction(String(args.id ?? ""), String(args.name ?? ""), args.on !== false, seat));
      else if (action === "set-turn") combat.setTurn(String(args.id ?? ""), seat);
      // A tracker row's Delay (the active creature waits, the turn passes) and Act now (it acts at once, after the one acting).
      else if (action === "delay") await combat.delay(String(args.id ?? ""), seat);
      else if (action === "act-now") await combat.actNow(String(args.id ?? ""), seat);
      else if (action === "end") await combat.end(seat, { removeNpcs: Boolean(args.removeNpcs) });
      else if (action === "absorb") return out({ absorb: await combat.absorb(args.id, args.choice ?? {}, seat), combat: combat.viewFor(seat) });
      else if (action === "concede") return out({ concede: await combat.concede(args.id, seat), combat: combat.viewFor(seat) });
      else if (action === "update") combat.update(args.id, args.patch ?? {}, seat);
      else if (action === "remove") combat.remove(args.id, seat);
      // FG's faction chip on the map: every creature of that side in formation (three across) from x, y.
      else if (action === "place-faction") {
        const faction = ["friend", "neutral", "foe"].includes(args.faction) ? args.faction : "foe";
        const grid = Number(map.scene?.()?.grid?.size) || 100;
        const side = combat.entries().filter((item) => item.faction === faction);
        if (!side.length) throw new Error(`No ${faction} in the fight.`);
        // The friends by the party sheet's formation where it holds them; the rest three across behind (as the table's drop).
        const slots = faction === "friend" ? (agent.records.get("party")?.data?.order?.formation?.slots ?? []).filter((slot) => slot && typeof slot.id === "string") : [];
        const below = slots.length ? Math.max(...slots.map((slot) => Number(slot.y) || 0)) + 1 : 0;
        let loose = 0;
        for (const entry of side) {
          const slot = slots.find((item) => item.id === entry.recordId);
          const index = slot ? 0 : loose++;
          const x = Number(args.x) + (slot ? Number(slot.x) * grid : (index % 3) * grid);
          const y = Number(args.y) + (slot ? Number(slot.y) * grid : (below + Math.floor(index / 3)) * grid);
          const result = await callTool("kraken_combat", { action: "place-token", id: entry.id, x, y }, ctx);
          if (result.isError) throw new Error(result.content[0].text);
        }
        return out({ placed: side.map((entry) => entry.name) });
      }
      else if (action === "place-token") {
        const entry = combat.entries().find((item) => item.id === args.id);
        if (!entry) throw new Error(`No entry ${args.id}.`);
        // A character keeps its one token on the map (FG): the one already there is moved and tied, not a second made.
        const own = entry.tokenId ? map.tokens().find((token) => token.id === entry.tokenId) : null;
        const old = own ?? (agent.records.get(entry.recordId)?.type === "character" ? map.tokens().find((token) => token.recordId === entry.recordId) : null);
        if (old && !own) combat.update(entry.id, { tokenId: old.id }, seat);
        if (old) map.move(old.id, { x: Number(args.x), y: Number(args.y) }, seat, { snap: true });
        else {
          const token = map.place({ recordId: entry.recordId, name: entry.name, x: Number(args.x), y: Number(args.y), hidden: entry.hidden, faction: entry.faction, allowSecond: true }, seat);
          combat.update(entry.id, { tokenId: token.id }, seat);
        }
      }
      else if (action === "damage") await combat.damage(args.id, args.amount, seat);
      else if (action === "heal") await combat.heal(args.id, args.amount, seat);
      else if (action === "effect") combat.addEffect(args.id, args.effect ?? {}, seat);
      else if (action === "effect-update") combat.updateEffect(args.id, args.effectId, args.patch ?? args.effect ?? {}, seat);
      else if (action === "effect-remove") combat.removeEffect(args.id, args.effectId, seat);
      else if (action === "target") combat.target(args.id, args.targetId, args.on ?? true, seat);
      else if (action === "apply-card") return out({ card: await combat.applyCard(String(args.card ?? ""), args.targetId, args.mult === "heal" ? "heal" : Number(args.mult ?? 1), seat), combat: combat.viewFor(seat) });
      else if (action === "apply-roll") return out({ applied: await combat.dropRoll(args.targetId, args.rollDrop ?? {}, seat), combat: combat.viewFor(seat) });
      else if (action === "clear-targets") return out({ targets: combat.clearTargets(args.id, seat, ["friend", "foe"].includes(args.faction) ? args.faction : null), combat: combat.viewFor(seat) });
      else if (action === "target-faction" || action === "target-box") {
        // The map toolbar's targeting: id is the creature that targets (default: whose turn it is).
        const source = args.id ?? combat.active();
        if (!source) throw new Error("Whose targets? Give id (the creature that targets) or start combat.");
        const tokenOf = (entry) => map.tokens().find((token) => token.id === entry.tokenId) ?? map.tokens().find((token) => entry.recordId && token.recordId === entry.recordId) ?? null;
        if (action === "target-faction") return out({ targeted: combat.targetFaction(source, args.faction === "friend" ? "friend" : "foe", seat, (entry) => !map.scene() || Boolean(tokenOf(entry))), combat: combat.viewFor(seat) });
        const [x1, x2] = [Number(args.x1) || 0, Number(args.x2) || 0].sort((a, b) => a - b);
        const [y1, y2] = [Number(args.y1) || 0, Number(args.y2) || 0].sort((a, b) => a - b);
        const ids = combat.entries().filter((entry) => {
          const token = tokenOf(entry);
          return token && token.x >= x1 && token.x <= x2 && token.y >= y1 && token.y <= y2;
        }).map((entry) => entry.id);
        return out({ targeted: combat.targetIds(source, ids, seat, Boolean(args.add)), combat: combat.viewFor(seat) });
      }
      else if (action === "death-save") return out({ deathSave: await combat.deathSave(args.id, seat), combat: combat.viewFor(seat) });
      else if (action === "stabilize") return out({ stabilize: await combat.stabilize(args.id, args.recordId ?? "", seat), combat: combat.viewFor(seat) });
      else if (action === "ship-attack") return out({ shot: await combat.shipAttack(args.id, String(args.weapon ?? ""), args.targetId ?? "", args.range ?? "Short", seat, "Combat", args.arc ? String(args.arc) : ""), combat: combat.viewFor(seat) });
      else if (action === "turn-undead") return out({ turn: await combat.turnUndead(args.id ?? "", args.recordId ?? "", Array.isArray(args.undead) ? args.undead : null, seat), combat: combat.viewFor(seat) });
      else if (action === "morale") return out({ morale: await combat.morale(args.id ?? args.faction ?? "foe", Number(args.bonus) || 0, seat), combat: combat.viewFor(seat) });
      else if (action === "target-area") {
        const per = map.units() > 0 ? (map.squareCenter(1, 0, 1).x - map.squareCenter(0, 0, 1).x) / map.units() : 10;
        return out({ targets: combat.targetArea(args.id, { x: args.x, y: args.y, radius: (args.radius ?? 0) * per, faction: args.faction ?? null }, seat, (entry) => map.tokens().find((token) => token.id === entry.tokenId) ?? map.tokens().find((token) => entry.recordId && token.recordId === entry.recordId) ?? null), combat: combat.viewFor(seat) });
      }
      else if (action === "attack") return out({ results: await combat.attack(args.recordId ? { recordId: args.recordId } : { entryId: args.id }, args.weapon, seat, "Combat", { full: Boolean(args.full), mode: args.mode ?? "", invokes: Array.isArray(args.invokes) ? args.invokes : [], difficulty: args.difficulty, bonusDice: args.bonusDice }), combat: combat.viewFor(seat) });
      else if (action === "attack-together") return out({ together: await combat.attackTogether(args.ids ?? [], args.targetId, seat, "Combat"), combat: combat.viewFor(seat) });
      else if (action === "save") {
        const saved = await combat.save(args.id, args.attribute, args.cl ?? (require("../fate.cjs").isFateRuleset(agent.ruleset?.()) ? undefined : 0), "Combat", undefined, args.advantage ?? "");
        // An NPC action's save (source: the creature's entry, power: the action's name, half: half damage on a success).
        if (args.source && args.power && typeof saved?.success === "boolean") combat.notePowerSave(String(args.source), String(args.power), String(args.id), saved.success, Boolean(args.half));
        return out({ save: saved, combat: combat.viewFor(seat) });
      }
      // FG's NPC power clauses: an action's damage on its targets (after their saves), its condition on those who failed.
      else if (action === "power-damage") return out({ damage: await combat.powerDamage(String(args.id), { power: args.power, formula: args.formula, type: args.damageType }, seat, "Combat"), combat: combat.viewFor(seat) });
      else if (action === "power-effect") return out({ effect: combat.powerEffect(String(args.id), { power: args.power, effect: args.effect ?? {} }, seat), combat: combat.viewFor(seat) });
      else if (action === "cast" && args.template) return out({ ...(await agent.castWithTemplate(args.recordId ? { recordId: args.recordId } : { entryId: args.id }, args.power, args.template, seat, "Combat", Number(args.slot) || 0)), combat: combat.viewFor(seat) });
      else if (action === "cast") return out({ cast: await combat.cast(args.recordId ? { recordId: args.recordId } : { entryId: args.id }, args.power, args.castAction ?? "", seat, "Combat", Number(args.slot) ? { slot: Number(args.slot) } : {}), combat: combat.viewFor(seat) });
      else if (action === "krits") return out(await combat.krits(args.settings, seat));
      else if (action === "krit-decide") return out({ decided: await combat.kritDecide(args.id, args.decision, seat), combat: combat.viewFor(seat) });
      else if (action === "krit-test") return out({ krit: await combat.kritTest(args.kind, args.id, args.targetId, seat, args.table || args.roll || args.entryRoll || args.attackKind ? { table: args.table, roll: args.roll, entryRoll: args.entryRoll, kind: args.attackKind } : undefined), combat: combat.viewFor(seat) });
      else if (action === "damage-roll") return out({ damage: await combat.damageRoll(args.recordId ? { recordId: args.recordId } : { entryId: args.id }, args.weapon, seat, "Combat"), combat: combat.viewFor(seat) });
      // The turn timer (kraken_table_options turnTimer): the seconds a turn has and the milliseconds left.
      const timer = agent.turnTimer?.();
      return out(timer ? { ...combat.viewFor(seat), timer } : combat.viewFor(seat));
    },
  },
];

module.exports = { TOOLS };
