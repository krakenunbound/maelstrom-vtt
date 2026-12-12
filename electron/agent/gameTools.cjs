const { siegeCheck } = require("../siege.cjs");
const worldbuilding = require("../worldbuilding.cjs");
const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_ironsworn",
    description:
      "Ironsworn and Ironsworn: Starforged (the sheet's moves, the Oracles and Delve Sites windows, the tracker's foes), as the character's owner or the GM. With id (a character): move (move: an ironmove record id, Datasworn id, key or name: 'strike', 'Face Danger'; option: which of its roll options (0 first: the stat it rolls; a 'highest' option picks the best of its stats and meters); stat: roll this stat instead; adds; amount: a suffer move's harm, stress or loss first (Endure Harm, Endure Stress, Sacrifice Resources, Lose Momentum, a companion's or vehicle's); track: a progress move's track key (tracks t01...), or bonds, failure, quests/bonds/discoveries (legacy); target: a foe's tracker entry id (Strike and Clash mark its progress by its rank; End the Fight / Take Decisive Action rolls against it); vow { name, rank }: Swear an Iron Vow makes the vow first; oracle: an oracle move's table). The host rolls the action die (d6) + stat + adds (at most 10, an action die equal to negative momentum is cancelled) against two challenge dice (d10): strong hit (beats both), weak hit (one), miss, a match when they are equal; a progress roll is the track's boxes against them (momentum ignored; Starforged's Take Decisive Action in a bad spot: a strong hit without a match is weak, weak is a miss). The outcome's text goes to chat; what it plainly does is applied (momentum, health, spirit, supply, progress marked on the target or track, harm, initiative or in control, a bond's tick, Fulfill Your Vow's experience (classic) or quests legacy (Starforged), Forge a Bond's and Finish an Expedition's legacy, a foe out of the fight); its choices wait in lastroll.choices. When momentum would do better the roll waits: resolve (burn: true burns momentum: it becomes the score, then resets; false keeps the roll). choose (index: one of lastroll.choices, each once; track or target for a mark of progress). adjust (what: momentum, health, spirit or supply; delta). control (on: initiative / in control). debility (key: wounded, shaken, unprepared, encumbered, maimed, corrupted, cursed, tormented (Ironsworn) or Starforged's impacts: wounded, shaken, unprepared, permanently_harmed, traumatized, doomed, tormented, indebted, battered, cursed; on). track-add (name, kind: vow, journey, fight, site, expedition, scene, connection; rank; role). track-mark (track, times: marks by its rank, negative to clear; or ticks). track-remove (track). legacy-mark (track: quests, bonds or discoveries; ticks). bond (name: Ironsworn, a tick on the bonds track). failure (ticks: Delve's failure track). advance (asset: an ironasset record: a new asset for 3 experience; or upgrade: the character's asset key and ability: its index, 2 experience). asset-add (the GM: an asset given, free). asset-meter (asset key, delta). site-add (theme, domain, rank, name: a Delve site's progress track). burn-reset. Without id: oracle (oracle: an ironoracle record id, Datasworn id, 'Category: Name' or name: rolled with the tables its row sends you to); site (theme, domain, what: feature or danger: Delve's site tables, theme then domain then Reveal a Danger); the GM's foes on the combat tracker: foe-mark (target: entry id, times: progress by its rank), foe-rank (target, rank), foe-clear (target), inflict (target: the foe, id: the character, amount: its harm, by default its rank: health down, the rest off momentum).",
    inputSchema: object(
      {
        id: string("Character record id (not for oracle, site, foe-mark, foe-rank, foe-clear; inflict: the character harmed)"),
        action: { type: "string", enum: ["move", "resolve", "choose", "adjust", "control", "debility", "track-add", "track-mark", "track-remove", "legacy-mark", "bond", "failure", "advance", "asset-add", "asset-meter", "site-add", "burn-reset", "oracle", "site", "foe-mark", "foe-rank", "foe-clear", "inflict"] },
        move: string("move: the move"),
        option: number("move: which roll option (0 first)"),
        stat: string("move: roll this stat (edge, heart, iron, shadow, wits)"),
        adds: number("move: adds"),
        amount: number("move: a suffer move's harm, stress or loss; inflict: harm"),
        track: string("a track key (t01...), bonds, failure, or a legacy track"),
        target: string("a foe's combat tracker entry id"),
        vow: { type: "object", description: "move swear_an_iron_vow: { name, rank }" },
        oracle: string("oracle: the table; move: an oracle move's table"),
        burn: { type: "boolean", description: "resolve: burn momentum (true) or keep the roll" },
        index: number("choose: the choice"),
        what: string("adjust: momentum, health, spirit or supply; site: feature or danger"),
        delta: number("adjust / asset-meter: the change"),
        on: { type: "boolean", description: "control / debility" },
        key: string("debility: its key"),
        name: string("track-add / bond / site-add: its name"),
        kind: string("track-add: vow, journey, fight, site, expedition, scene, connection"),
        rank: string("troublesome, dangerous, formidable, extreme or epic"),
        role: string("track-add: a connection's role"),
        times: number("track-mark / foe-mark: marks of progress"),
        ticks: number("legacy-mark / failure / track-mark: ticks"),
        asset: string("advance / asset-add: an ironasset record; asset-meter: the character's asset key"),
        upgrade: string("advance: the character's asset key to upgrade"),
        ability: number("advance: the ability's index"),
        free: { type: "boolean", description: "advance / asset-add: the GM gives it, no experience spent" },
        theme: string("site / site-add: a Delve theme"),
        domain: string("site / site-add: a Delve domain"),
      },
      ["action"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const iron = require("../ironsworn.cjs");
      const { id, action, ...rest } = args;
      if (iron.TABLE_ACTIONS.has(action)) return out(await iron.tableIronsworn(agent, action, { ...rest, id }, agent.seat, "Agent"));
      const record = agent.records.get(id);
      if (!record) throw new Error(`No record ${id}.`);
      if (!iron.isIronsworn(record)) throw new Error(`${record.name} is not an Ironsworn or Starforged character.`);
      const result = await iron.actionIronsworn(agent, record, action, rest, agent.seat, "Agent");
      const now = agent.records.get(id).data;
      const { record: _record, ...plain } = result && typeof result === "object" ? result : {};
      return out({ id, ...plain, momentum: now.momentum, meters: now.meters, control: now.control, experience: now.experience, tracks: now.tracks, lastroll: now.lastroll ?? null, ...(now.legacy ? { legacy: now.legacy } : { bonds: now.bonds }) });
    },
  },
  {
    name: "kraken_forged",
    description:
      "Forged in the Dark (the Blades in the Dark SRD): a scoundrel's rolls and sheet (id: the character, as its owner or the GM), or the crew's and the Score panel's (no id). Every roll is a d6 pool on the table's dice, its highest die read: 6 a success, two 6s a critical, 4-5 partial, 1-3 bad; zero dice rolls two and keeps the lowest (no critical). Scoundrel actions: action-roll (action: hunt, study, survey, tinker, finesse, prowl, skirmish, wreck, attune, command, consort, sway; position controlled|risky|desperate and effect zero|limited|standard|great|extreme (else the Score panel's); assist: another scoundrel's id (+1d, they take 1 stress); pushDice (+1d, 2 stress) or bargain: the Devil's Bargain's words (+1d, not both); pushEffect (+1 effect, 2 stress); pushIncapacitated (act through severe harm, 2 stress); bonus: dice from abilities; harm false: ignore harm's penalties (level 1 less effect, 2 -1d, 3 needs help); clock: a clock id ticked by the effect on a success (limited 1, standard 2, great 3; a critical one level more); a desperate roll marks 1 xp on the action's attribute), resist (attribute insight|prowess|resolve, consequence: what is resisted; 6 stress less the highest die, a critical clears 1), armor (kind armor|heavy|special: a box marked instead of a roll), stress (amount, why), flashback (stress: 0, 1, 2+; what), trauma (condition: Cold, Haunted, Obsessed, Paranoid, Reckless, Soft, Unstable, Vicious; the fourth retires), harm (level 1-4, text; a full row moves up, past the top is fatal), harm-clear (level, index), xp (track playbook|insight|prowess|resolve, amount, why: a full track gives an advance), advance (ability: a special ability; or action: +1 dot, 3 at most, 4 with the crew's Mastery), load (light|normal|heavy: items unchecked, armor boxes back), item (key, carried), item-add (name, load, note), coin (amount, why), stash (amount > 0 into the stash; < 0 out, 2 stash a coin), friend (name, bond friend|rival|''), and the downtime activities (two free, each more costs pay: coin or rep): recover (healer: a scoundrel's id (their Tinker), or quality: a healer's dice, or tough: 0d and 1 stress; friend, coin: raise the result; the healing clock: 4 segments (Vigorous 3), full: every harm a level less), project (project: its key, or name + segments to start one; action, friend, coin: 1-3 one tick, 4/5 two, 6 three, critical five), train (track: +1 xp, +2 with the crew's Training; once a track a downtime), vice (the lowest attribute's dice: stress cleared by the highest; more than marked overindulges: overindulge Attract Trouble|Brag|Lost|Tapped, or later with overindulge (choice)), acquire (asset, friend, again, coin, restricted: the crew's Tier rolled: quality Tier -1/Tier/+1/+2), reduce-heat (action: the crew's heat cleared 1/2/3/5). Crew and table actions (no id): crew-build { name, type (Assassins, Bravos, Cult, Hawkers, Shadows, Smugglers), reputation, lair, huntingGrounds, huntingOp, huntingFaction + huntingDeal pay1|pay2|refuse, ability, upgrades [two more boxes' worth], upgradeHelped (+ repayHelped), upgradeHarmed (+ mollifyHarmed), contact, contactFriendly, contactUnfriendly, contactIntense, cohorts [{kind gang|expert, type}], replace }, crew-edit (name, lair, huntingGrounds, reputation, notes; the GM: tier, hold, rep, heat, wanted, coin, xp, boxes), crew-coin (amount; member: from or to their purse), payoff (GM: coin, targetTier (else the Score panel's), quiet, tithe), heat (GM: exposure 0|2|4|6, highProfile, hostileTurf, war, killing; or amount: at 9 a wanted level), entanglement (GM: the heat column, wanted-level dice), develop (GM: a full rep tracker: hold strong, or the next Tier for its number x 8 coin), crew-xp (amount, why: 8 for an advance; each member's stash +Tier+2), crew-advance (ability, or two upgrade boxes), upgrade (name, cohort {kind, type} for a Cohort), claim (GM: name, on), status (GM: faction, status -3..3 or change, tier, hold), cohort (id + harm/name/type/edges/flaws, remove; or a new one: kind, type, name), cohort-roll (id, goal: its quality rolled), contact (name: the favorite), downtime-start (GM: activities reset, special armor back, cohorts heal, claims that earn coin paid), downtime-end (GM: ignored vices cost stress equal to trauma), engagement (advantages, disadvantages, plan assault|deception|stealth|occult|social|transport, detail, target, targetTier: 1d + advantages - disadvantages; the result sets the Score panel's position), fortune (dice, label, secret), group (leader: id, members [ids], action, position, effect, clock: the best result for all; the leader takes 1 stress for each 1-3).",
    inputSchema: object(
      {
        id: string("The scoundrel's record id (leave out for a crew or table action)"),
        action: { type: "string", enum: ["action-roll", "resist", "armor", "stress", "flashback", "trauma", "harm", "harm-clear", "recover", "xp", "advance", "load", "item", "item-add", "project", "train", "vice", "overindulge", "acquire", "reduce-heat", "coin", "stash", "friend", "crew-build", "crew-edit", "crew-coin", "payoff", "heat", "entanglement", "develop", "crew-xp", "crew-advance", "upgrade", "claim", "status", "cohort", "cohort-roll", "contact", "downtime-start", "downtime-end", "engagement", "fortune", "group"] },
        args: { type: "object", description: "The action's arguments, as listed for it" },
      },
      ["action"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const forged = require("../forged.cjs");
      if (!forged.isForgedRuleset(agent.ruleset?.())) throw new Error("This campaign does not play Forged in the Dark.");
      const rest = args.args && typeof args.args === "object" ? args.args : {};
      if (args.id) {
        const record = agent.records.get(args.id);
        if (!record) throw new Error(`No record ${args.id}.`);
        if (!forged.isForged(record)) throw new Error(`${record.name} is not a Forged in the Dark scoundrel.`);
        const result = await forged.actionForged(agent, record, args.action, rest, agent.seat, "Agent");
        const now = agent.records.get(args.id).data;
        const { record: _record, ...plain } = result ?? {};
        // The action's own answer, then the sheet as it is now.
        return out({ id: args.id, ...plain, sheet: { stress: now.stress, stressmax: now.stressmax, traumas: now.traumas, harm: now.harm, healing: now.healing, xp: now.xp, advances: now.advances ?? {}, actions: now.actions, attributes: now.attributes, armor: now.armor, coin: Object.values(now.coins ?? {})[0]?.amount ?? 0, stash: now.stash, status: now.status, downtime: now.downtime } });
      }
      const result = await forged.crewAction(agent, args.action, rest, agent.seat, "Agent");
      return out({ ...(result ?? {}), crew: forged.crewOf(agent), score: agent.clocks().score() });
    },
  },
  {
    name: "kraken_clocks",
    description:
      "Progress clocks on the table (shown to every seat, or kept for the GM), and the Score panel's state. action view (default): the clocks (id, name, segments, filled, kind, shown, rival, after, locked) and the score { phase free|score|downtime, position, effect, target, targetTier, plan, detail, engagement }; add (name, segments 2-12 (4 complex, 6 more complicated, 8 daunting), kind progress|danger|racing|linked|tug|mission|project|faction, shown (default true), rival: a clock's id it races, after: a clock's id it waits on (locked until that fills), note); tick (id or name, amount: +n, or -n for a tug-of-war; a full clock says so, its linked clocks open); update (id, patch {name, segments, filled, kind, shown, note}); remove (id); clear; score (patch {phase, position, effect, target, targetTier, plan, detail}).",
    inputSchema: object({
      action: { type: "string", enum: ["view", "add", "tick", "update", "remove", "clear", "score"] },
      id: string("tick / update / remove: the clock's id (or name)"),
      name: string("add: the clock's name"),
      segments: number("add: 2 to 12"),
      kind: { type: "string", enum: ["progress", "danger", "racing", "linked", "tug", "mission", "project", "faction"] },
      shown: { type: "boolean", description: "add: shown to the players (default true)" },
      rival: string("add: the id of the clock it races"),
      after: string("add: the id of the clock it waits on"),
      note: string("add: a note"),
      amount: number("tick: segments (negative empties)"),
      patch: { type: "object", description: "update: clock fields; score: phase, position, effect, target, targetTier, plan, detail" },
    }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const clocks = agent.clocks();
      const seat = agent.seat;
      const action = args.action ?? "view";
      if (action === "add") return out({ clock: clocks.add({ name: args.name, segments: args.segments, kind: args.kind, shown: args.shown, rival: args.rival, after: args.after, note: args.note }, seat), ...clocks.view(seat) });
      if (action === "tick") return out({ clock: clocks.tick(args.id, args.amount ?? 1, seat, { by: "Agent" }), ...clocks.view(seat) });
      if (action === "update") return out({ clock: clocks.update(args.id, args.patch ?? {}, seat), ...clocks.view(seat) });
      if (action === "remove") return out({ ...clocks.remove(args.id, seat), ...clocks.view(seat) });
      if (action === "clear") return out({ ...clocks.clear(seat), ...clocks.view(seat) });
      if (action === "score") return out({ score: clocks.setScore(args.patch ?? {}, seat), clocks: clocks.view(seat).clocks });
      return out(clocks.view(seat));
    },
  },
  {
    name: "kraken_cairn",
    description:
      "Cairn: what a character does outside the fight (the sheet's buttons), as its owner or the GM. action rest (a few moments and a drink: HP back; not while deprived), sleep (a safe night's rest: HP back and every Fatigue gone), recover (a week's rest with a healer: STR, DEX and WIL back to their maximum, Critical Damage healed), fatigue (amount: +1 adds a Fatigue, which takes a free slot, -1 removes one), deprived (on: true/false), stabilize (a Dying character, with bandages: Stable), use (item: an inventory key: a use or a charge spent; an item out of uses is gone), cast (item: a spellbook is read aloud with both hands and adds a Fatigue, danger: true (or deprived) asks a WIL save first, a failure's cost is the Warden's; a scroll is gone once read, no Fatigue; a relic spends a charge), recharge (item, charges: its Recharge done), scar (lost: the HP lost, 1-12: the Scars table, its dice rolled), scar-recover (scar: a scars key: its roll once recovered, as a mended Broken Limb), growth (text: a change written into the character's Growth), growth-roll (to: hp, str, dex or wil; roll: dice, 3d6 by default (1d6 for hp); how: higher (keep it if it beats the maximum), add, set or current; reason), milestone (name: a Downtime milestone added; key + done: ticked; key + remove), item-add (text: an item as the books write it, 'Rope (25ft)', 'Twin Daggers (d6+d6, bulky)').",
    inputSchema: object(
      {
        id: string("Character record id"),
        action: { type: "string", enum: ["rest", "sleep", "recover", "fatigue", "deprived", "stabilize", "use", "cast", "recharge", "scar", "scar-recover", "growth", "growth-roll", "milestone", "item-add"] },
        amount: number("fatigue: +1 or -1"),
        on: { type: "boolean", description: "deprived: on or off" },
        item: string("use / cast / recharge: the inventory key"),
        danger: { type: "boolean", description: "cast: in danger (combat): a WIL save first" },
        charges: number("recharge: charges"),
        lost: number("scar: the HP lost in the attack (1-12)"),
        scar: string("scar-recover: the scars key"),
        text: string("growth: what changed; item-add: the item"),
        to: string("growth-roll: hp, str, dex or wil"),
        roll: string("growth-roll: dice"),
        how: { type: "string", enum: ["higher", "add", "set", "current"] },
        reason: string("growth-roll: why"),
        name: string("milestone: a new milestone"),
        key: string("milestone: its key"),
        done: { type: "boolean" },
        remove: { type: "boolean" },
      },
      ["id", "action"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const record = agent.records.get(args.id);
      if (!record) throw new Error(`No record ${args.id}.`);
      const cairn = require("../cairn.cjs");
      if (!cairn.isCairn(record)) throw new Error(`${record.name} is not a Cairn character.`);
      const { id: _id, action, ...rest } = args;
      const result = await cairn.actionCairn(agent, record, action, rest, agent.seat, "Agent");
      const now = agent.records.get(args.id).data;
      return out({ id: args.id, ...(result?.saved !== undefined ? { saved: result.saved } : {}), ...(result?.scar ? { scar: result.scar, scarName: result.name, notes: result.notes } : {}), ...(result?.now ? { now: result.now } : {}), hp: now.hp, attributes: now.attributes, fatigue: now.fatigue, deprived: now.deprived, critical: now.critical, slots: now.slots, scars: now.scars, growth: now.growth, milestones: now.milestones, status: now.status });
    },
  },
  {
    name: "kraken_bookkeeping",
    description:
      "Bookkeeping (the sheet's Supplies on the Inventory tab; each part behind the GM's switch in Settings > Bookkeeping, kraken_table_options bookkeeping): a character's ammunition, consumables, rations and water, light from the pack, the load and its containers, exhaustion, packs. Ammunition is spent by kraken_combat attack itself (one a shot, a full attack one a swing; a launcher with nothing to fire is refused; a firearm's magazine counts down and a spare is loaded when it runs dry); NPCs are never counted. action view (default): every part as the sheet shows it (ammo per launcher with its stacks, what can be recovered, consumables with what each spends and heals, rations and water in days, the load: mode, used, max, level and its penalty, containers with used/capacity, exhaustion, the effects bookkeeping keeps on the creature, the rests its game has, packs that can be opened); recover (after a fight: the game's share of the shots fired comes back, 5E half, the rest lost); use (item: an inventory key: a potion drunk, a scroll read, a wand's charge or a kit's use spent; to {entryId | tokenId | recordId}: who a potion's healing lands on, the user by default, as dragging the item onto a creature); eat (today's ration and water, if not had already); refill (every waterskin filled); unpack (item: an equipment pack's key: its contents, read from its text, become rows); pack (item, into: a container's key, '' to take it out: FG's location; a container may go in another, never in itself or in what it holds; weight rolls up through the chain, a bag of holding's contents weigh nothing); exhaustion (amount: +1 / -1, the GM); hitdie (a Hit Point Die spent and rolled apart from a rest, its ability and misc added; die: a class's die, multiclass); light (preset: torch, lantern, candle, lamp...: lit on the character's token or tracker entry as the Effects window does; a torch or a flask of oil comes out of the pack, a player with none is refused; a lantern or lamp that burns out as game time passes is filled from the bearer's next flask of oil and lit again, said in chat, and stays dark with none). Rations are also eaten as days end on the calendar (kraken_calendar advance past midnight) and on a long rest, never twice for one day; going without brings the game's penalty (5E Exhaustion from the fifth day without food or the first without water; 3.5E a Constitution check or 1d6 nonlethal; Basic Fantasy hit points; Cairn Deprived, then Fatigue).",
    inputSchema: object(
      {
        id: string("Character record id"),
        action: { type: "string", enum: ["view", "recover", "use", "eat", "refill", "unpack", "pack", "exhaustion", "light", "hitdie"] },
        die: number("hitdie: the die of the class to spend (a multiclass character's d6, d10...); the largest left by default"),
        item: string("use / unpack / pack: the inventory key"),
        into: string("pack: the container's inventory key ('' takes it out)"),
        to: { type: "object", description: "use: {entryId} | {tokenId} | {recordId}: who the potion lands on" },
        amount: number("exhaustion: +1 or -1"),
        preset: string("light: the Effects list's light (torch, lantern, candle, lamp)"),
      },
      ["id"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const record = agent.records.get(args.id);
      if (!record || record.type !== "character") throw new Error(`No character ${args.id}.`);
      const { id: _id, action = "view", ...rest } = args;
      const api = agent.bookkeeping;
      const result = await api.act(record, action, rest, agent.seat);
      return out(action === "view" ? result : { ...result, now: api.view(agent.records.get(record.id)) });
    },
  },
  {
    name: "kraken_rest",
    description:
      "A rest by the game's own rules (the sheet's Short rest / Long rest, the party sheet's Rest the party, the combat tracker's rest after End combat). kind short or long. A character (id): 5E short rest spends Hit Point Dice (hitDice: how many; none given: as many as it takes, of those left; each die + CON, at least 1); 5E long rest: every hit point back, temporary HP gone, half the Hit Point Dice back, every spell slot and the death saves reset, Exhaustion -1 (not while hungry or thirsty), concentration ends, effects that end on a rest come off, and a ration is eaten for the day; 3.5E: a night's rest heals 1 HP a level, nonlethal damage and spells back; AD&D 2E, Basic Fantasy, Castles & Crusades: 1 HP and spells back; Traveller (a day): 1D + END DM; Cairn: short is Cairn's rest, long its night's sleep (kraken_cairn). party: true (the GM): every party member rests and the calendar moves on by the rest (8 hours, a short rest 1); refused while a fight is on. A game with no such rest says so (Fate, Forged, Ironsworn keep their own recovery).",
    inputSchema: object({
      id: string("Character record id (or party: true)"),
      party: { type: "boolean", description: "Rest the whole party (the GM)" },
      kind: { type: "string", enum: ["short", "long"] },
      hitDice: number("short (5E): Hit Point Dice to spend"),
    }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const api = agent.bookkeeping;
      await api.ready;
      return out(await api.rest({ id: args.id, party: Boolean(args.party), kind: args.kind ?? "long", hitDice: args.hitDice }, agent.seat));
    },
  },
  {
    name: "kraken_fate",
    description:
      "Fate Core and Fate Accelerated: a character's rolls and fate points, and the table's scene aspects and the GM's pool (the sheet's buttons and the Scene Aspects strip). With id (a character, as its owner or the GM): action roll (skill: a Core skill, or a FAE approach; kind: overcome, advantage, attack or defend; opposition: the ladder number or word, Fair +2 by default for overcome and advantage, none for attack/defend; invokes [{aspect, free}]: paid before the roll, +2 each, a fate point or (free: true) a scene aspect's free invoke; bonus; aspect: create an advantage's new aspect, made with one free invoke on a success, two with style, a boost on a tie) — four Fate dice (4dF, each -1, 0 or +1) plus the rating, the total on the ladder (Terrible -2 to Legendary +8), the outcome fail, tie, succeed or succeed with style and the shifts; invoke (aspect, mode bonus (+2) or reroll, free: a scene aspect's free invoke instead of a fate point; on the character's last roll: the new total and outcome); compel (aspect, accept: true gains a fate point, false pays one to refuse; text); fatepoints (amount: the GM gives (+) or takes (-)); refresh (fate points back up to the refresh); stress (track physical, mental or stress (FAE), box: its value, on true/false); clear-stress (the scene is over); consequence (key mild, moderate, severe, extreme, mild2, mild3; text: the consequence's aspect, empty clears it); recover (key: recovering, then done); milestone (kind minor, significant or major, text: a significant or major gives a skill point, a major +1 refresh); skill-up (skill: a skill point spent: a skill or approach one step up, Superb at most); stunt-add (name, text, skill: a stunt past three costs a refresh); stunt-remove (key). Without id (the table): aspect-add (name, invokes, kind situation, boost or game, by: whose free invokes; the GM), aspect-remove (aspectId), aspect-invokes (aspectId, invokes), gm-pool (amount + or -, or set), scene-start (name; count: the GM's pool, by default one a player character; clear false keeps the scene's aspects), conflict (kind physical or mental: the turn order's skill and the defence), refresh-all (a new session: everyone's fate points up to their refresh), compel-offer (characterId, aspect, text: the GM offers a compel in chat), view (the scene's aspects, the pool, the conflict).",
    inputSchema: object(
      {
        id: string("Character record id (none for the table's actions)"),
        action: { type: "string", enum: ["roll", "invoke", "compel", "fatepoints", "refresh", "stress", "clear-stress", "consequence", "recover", "milestone", "skill-up", "stunt-add", "stunt-remove", "aspect-add", "aspect-remove", "aspect-invokes", "gm-pool", "scene-start", "conflict", "refresh-all", "compel-offer", "view"] },
        skill: string("roll / skill-up: a skill (Core) or an approach (FAE)"),
        kind: string("roll: overcome, advantage, attack, defend; milestone: minor, significant, major; aspect-add: situation, boost, game; conflict: physical, mental"),
        opposition: { type: ["number", "string"], description: "roll: the opposition on the ladder (2 or 'Fair')" },
        invokes: { type: "array", items: { type: "object", properties: { aspect: { type: "string" }, free: { type: "boolean" } } }, description: "roll: aspects invoked before rolling (+2 each)" },
        bonus: number("roll: a modifier (a stunt's +2)"),
        aspect: string("roll (advantage): the new aspect; invoke / compel: the aspect"),
        mode: { type: "string", enum: ["bonus", "reroll"], description: "invoke: +2 or a reroll" },
        free: { type: "boolean", description: "invoke: a scene aspect's free invoke instead of a fate point" },
        accept: { type: "boolean", description: "compel: accept (a fate point) or refuse (pay one)" },
        amount: number("fatepoints / gm-pool: how many (+ or -)"),
        set: number("gm-pool: set it to"),
        count: number("scene-start: the GM's fate points"),
        track: string("stress: physical, mental or stress"),
        box: number("stress: the box's value"),
        on: { type: "boolean", description: "stress: marked or cleared" },
        key: string("consequence / recover: mild, moderate, severe, extreme, mild2, mild3; stunt-remove: the stunt's key"),
        text: string("consequence: its aspect; milestone, compel, stunt-add: words"),
        done: { type: "boolean", description: "recover: cleared" },
        name: string("stunt-add / aspect-add / scene-start: the name"),
        invokesCount: number("aspect-add / aspect-invokes: the free invokes"),
        by: string("aspect-add: whose free invokes"),
        aspectId: string("aspect-remove / aspect-invokes: the scene aspect's id"),
        characterId: string("compel-offer: the character"),
        clear: { type: "boolean", description: "scene-start: false keeps the aspects" },
      },
      ["action"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const fate = require("../fate.cjs");
      if (!fate.isFateRuleset(agent.ruleset?.())) throw new Error("This campaign does not play Fate.");
      const table = () => ({ aspects: fate.sceneAspects(agent), gmpool: fate.fateTable(agent).data.gmpool, conflict: fate.fateTable(agent).data.conflict, scene: fate.fateTable(agent).data.scene });
      if (args.action === "view") return out(table());
      const { id, action, kind, invokesCount, aspectId, characterId, ...rest } = args;
      if (!id || ["aspect-add", "aspect-remove", "aspect-invokes", "gm-pool", "scene-start", "conflict", "refresh-all", "compel-offer"].includes(action)) {
        const result = await fate.tableFate(agent, action, { ...rest, kind, invokes: invokesCount ?? rest.invokes, id: aspectId ?? characterId ?? id }, agent.seat, "Agent");
        return out({ ...result, ...table() });
      }
      const record = agent.records.get(id);
      if (!record) throw new Error(`No record ${id}.`);
      if (!fate.isFate(record)) throw new Error(`${record.name} is not a Fate character.`);
      const result = await fate.actionFate(agent, record, action, { ...rest, ...(action === "roll" ? { action: kind ?? "overcome" } : { kind }), ...(aspectId ? { id: aspectId } : {}) }, agent.seat, "Agent");
      const now = agent.records.get(id).data;
      const { record: _record, ...answer } = result ?? {};
      return out({ id, ...answer, fatepoints: now.fatepoints, refresh: now.refresh, aspects: now.aspects, tracks: now.tracks, consequences: now.consequences, lastroll: now.lastroll, status: now.status, scene: table() });
    },
  },
  {
    name: "kraken_siege_check",
    description: "Make a check or save for a character in front of the table, by the campaign's ruleset. Traveller: a task, 2d6 + the characteristic's DM + the skill's level (untrained -3, less Jack-of-all-Trades) + bonus, against dc (the difficulty's number: Simple 2, Easy 4, Routine 6, Average 8 (default), Difficult 10, Very Difficult 12, Formidable 14); skill its name ('Gun Combat (Slug)', 'Pilot (Small Craft)'), attribute a characteristic (str, dex, end, int, edu, soc) to roll alone or to use instead of the skill's usual one; advantage boon or bane (3d6, the best or worst two); returns the Effect. Apeira Astra: a task, 2d6 + skill + characteristic against 8. Castles & Crusades: a SIEGE attribute check or save, d20 + attribute modifier + level (when added) + bonus, against the challenge base (prime 12 / secondary 18 by default) + challenge level. D&D 5E: kind check (an ability), save, or skill (skill: its name), d20 + modifier (+ proficiency) + bonus, against dc; advantage or disadvantage rolls 2d20. AD&D 2E: kind save (attribute paralyzation, rod, petrification, breath or spell: d20 + bonus at or above the number), check (attribute an ability: d20 at or under the score, a bonus comes off the die) or skill (skill a thief skill's key: openlocks, pickpockets...: d100 at or under). Worldbuilding: attribute is a number field's label or key (Strength, Sanity...): its formula (d20 + the value by default, or its own such as 2d6+{value}) + bonus, against dc when given. Basic Fantasy: kind save (attribute death, wands, paralysis, breath or spells: d20 + bonus at or above the class's number; a natural 1 fails, a 20 succeeds), check (the book's optional ability roll: d20 + the ability's bonus + bonus at or above 17 - half the level), skill (a thief ability's key: openlocks, removetraps, pickpockets, movesilently, climbwalls, hide, listen: d100 at or under) or morale (a retainer's loyalty: 2d6 at or under). Goes to chat.",
    inputSchema: object(
      {
        id: string("Character record id"),
        attribute: string("The attribute: strength..charisma (d20 games), a 2E save, Traveller's str, dex, end, int, edu, soc, Apeira Astra's brawn..presence, Cairn's str, dex, wil (a save: d20 at or under; 1 succeeds, 20 fails)"),
        cl: number("C&C: challenge level, default 0"),
        bonus: number("Extra modifier, default 0"),
        addLevel: { type: "boolean", description: "Add the character's level (default: the game's SIEGE_ADD_LEVEL)" },
        label: string("What the check is for"),
        kind: { type: "string", description: "check, save, skill (5E: an ability check, a saving throw, or a skill), morale (Basic Fantasy: a retainer's loyalty), or a kind the character's game declares (its manifest's rollKinds: AD&D 2E's proficiency, a nonweapon proficiency's check, skill its name)" },
        skill: string("5E: the skill (Perception, Stealth...); 2E proficiency: its name (Fishing)"),
        dc: number("5E: the difficulty class; Call of Cthulhu 7e: 1 Regular, 2 Hard, or 3 Extreme (bonus is the signed number of bonus or penalty dice)"),
        advantage: { type: "string", enum: ["", "advantage", "disadvantage", "boon", "bane"] },
      },
      ["id"],
    ),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const record = agent.records.get(args.id);
      if (!record) throw new Error(`No record ${args.id}.`);
      // Worldbuilding: a number field (attribute: its label or key), d20 + it or the field's own formula.
      if (worldbuilding.isWb(record)) return out(await worldbuilding.rollWb(agent, record, { field: args.attribute ?? args.skill, bonus: args.bonus, dc: args.dc, label: args.label }, record.name));
      return out(await siegeCheck(agent, record, args));
    },
  },
];

module.exports = { TOOLS };
