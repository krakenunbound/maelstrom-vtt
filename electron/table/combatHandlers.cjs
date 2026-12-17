// Combat broadcast, turn timer, scrolling combat text, template casting, and WS combat/effects/template handlers.
const party = require("../party.cjs");
const { vfxForTemplate } = require("../combatVfx.cjs");
const { text, num } = require("./values.cjs");

function createCombatHandlers(ctx) {
  const {
    GM_SEAT,
    PLAYER_VIEW,
    clients,
    records,
    prefs,
    getMap,
    getGmMap,
    getCombat,
    getOptions,
    getStopped,
    getAgentHandle,
    effects,
    syncTorches,
    hiddenFor,
    seatOf,
    forPlayer,
    tokenColorOf,
    emitCombatVfx,
    withManual,
    send,
  } = ctx;

  // A creature's turn begins on the tracker: its token's path (this turn's moves) starts again.
  let turnOf = null;
  function turnStarted() {
    const map = getMap();
    const combat = getCombat();
    const now = combat.active?.() ?? null;
    if (now === turnOf) return;
    // The fight begins: the moves made before it are no turn's path.
    if (now && !turnOf) for (const token of map.tokens()) map.clearPath(token.id);
    turnOf = now;
    const entry = combat.entries().find((item) => item.id === now);
    if (!entry) return;
    const token = map.tokens().find((item) => item.id === entry.tokenId) ?? (entry.recordId ? map.tokens().find((item) => item.recordId === entry.recordId) : null);
    if (token) map.clearPath(token.id);
  }

  // The turn timer (the table option turnTimer): when the turn now running began, by round and creature, so every
  // seat counts down the same time. With turnTimerEnd the host passes the turn on at zero, as the GM's Next does.
  let turnClock = { key: "", startedAt: 0, pausedAt: 0 };
  let turnAlarm = null;
  function turnTimerTick() {
    const combat = getCombat();
    const options = getOptions();
    const active = combat.active?.() ?? null;
    const key = active && combat.round() > 0 ? `${combat.round()}:${active}` : "";
    const now = Date.now();
    if (key !== turnClock.key) {
      turnClock = { key, startedAt: key ? now : 0, pausedAt: key && options.paused ? now : 0 };
    } else if (key) {
      if (options.paused && !turnClock.pausedAt) {
        turnClock.pausedAt = now;
        if (turnAlarm) {
          clearTimeout(turnAlarm);
          turnAlarm = null;
        }
        return;
      }
      if (!options.paused && turnClock.pausedAt) {
        turnClock.startedAt += now - turnClock.pausedAt;
        turnClock.pausedAt = 0;
      } else {
        return;
      }
    } else {
      return;
    }
    if (turnAlarm) clearTimeout(turnAlarm);
    turnAlarm = null;
    if (!key || !options.turnTimer || !options.turnTimerEnd || options.paused) return;
    const left = Math.max(0, options.turnTimer * 1000 - (now - turnClock.startedAt));
    turnAlarm = setTimeout(() => {
      turnAlarm = null;
      const opts = getOptions();
      // Still the same turn, the option still on, the game not paused: the turn passes on.
      if (turnClock.key !== key || !opts.turnTimer || !opts.turnTimerEnd || opts.paused) return;
      Promise.resolve(combat.next(GM_SEAT)).catch((error) => console.error("turn timer", error));
    }, left);
    turnAlarm.unref?.();
  }

  function resetTurnTimer() {
    turnClock = { key: "", startedAt: 0, pausedAt: 0 };
  }

  function stopCombatTimers() {
    if (turnAlarm) clearTimeout(turnAlarm);
    turnAlarm = null;
  }

  // The timer as a seat is sent it: the seconds a turn has and the milliseconds left as it is sent (each seat counts
  // from when it arrives, so no two clocks need agree); none when off, or when the seat cannot see whose turn it is.
  function turnTimerState(view) {
    const options = getOptions();
    turnTimerTick();
    if (!options.turnTimer || !turnClock.key || (view && !view.active)) return null;
    const ref = turnClock.pausedAt || Date.now();
    const left = Math.max(0, options.turnTimer * 1000 - (ref - turnClock.startedAt));
    return { seconds: options.turnTimer, left, ...(options.turnTimerEnd ? { endAtZero: true } : {}), ...(options.paused ? { paused: true } : {}) };
  }

  // A seat's combat view, with the turn timer on it.
  function combatFor(client) {
    const combat = getCombat();
    const view = forPlayer(client, combat.viewFor(seatOf(client)));
    const timer = turnTimerState(view);
    return timer ? { ...view, timer } : view;
  }

  // Scrolling combat text (Foundry's, FG's token combat actions): damage and healing float off a token.
  // Hit points as they stand (wounds less temporary hit points, from its tracker entry or its record),
  // compared with the last look; a change floats to the GM, and to players where the tracker would show
  // them the numbers (their own, a friend's, or every creature's when the GM shows numbers). Never a
  // hidden token's.
  const lastHurt = new Map();
  function floatScan() {
    const map = getMap();
    const combat = getCombat();
    const options = getOptions();
    const tokens = map.tokens();
    const liveIds = new Set(tokens.map((t) => t.id));
    for (const id of lastHurt.keys()) if (!liveIds.has(id)) lastHurt.delete(id);
    for (const token of tokens) {
      // Its tracker entry: tied to this token, else (added from its record) the record's.
      const entries = combat.entries();
      const entry = entries.find((item) => item.tokenId === token.id) ?? (token.recordId ? entries.find((item) => !item.tokenId && item.recordId === token.recordId) : undefined);
      const record = token.recordId ? records.get(token.recordId) : null;
      const vitals = entry ? combat.vitals(entry) : record?.data?.hp && Number(record.data.hp.total) > 0 ? { wounds: Number(record.data.hp.wounds) || 0, temp: Math.max(0, Number(record.data.hp.temp) || 0) } : null;
      if (!vitals) continue;
      const hurt = (Number(vitals.wounds) || 0) - (Number(vitals.temp) || 0);
      const before = lastHurt.get(token.id);
      lastHurt.set(token.id, hurt);
      if (before === undefined || before === hurt) continue;
      const amount = hurt - before;
      const pc = Boolean(token.owner) || record?.type === "character";
      const ally = pc || token.faction === "friend";
      for (const [ws, client] of clients) {
        if (client.role !== "dm") {
          if (hiddenFor(client) || token.hidden || entry?.hidden) continue;
          const mine = token.owner !== "" && token.owner === client.name;
          const allowed = mine || (ally ? options.healthPc !== "off" && (options.ctHealthPc ?? "detailed") === "detailed" : options.healthNpc !== "off" && (options.ctHealthNpc ?? "status") === "detailed");
          if (!allowed) continue;
        }
        send(ws, { type: "float", tokenId: token.id, amount: -amount });
      }
    }
  }

  let combatPending = false;
  function sendCombat() {
    turnStarted();
    turnTimerTick();
    if (combatPending) return;
    combatPending = true;
    setImmediate(() => {
      combatPending = false;
      if (getStopped()) return;
      floatScan();
      syncTorches(false);
      for (const [ws, client] of clients) send(ws, { type: "combat", combat: combatFor(client) });
    });
  }

  // The party sheet summary goes to everyone when the party or a member changes.
  let partyPending = false;
  function sendParty() {
    if (partyPending) return;
    partyPending = true;
    setTimeout(() => {
      partyPending = false;
      if (getStopped()) return;
      const agentHandle = getAgentHandle();
      // The GM's view, and the players' (an unidentified item by its unidentified name).
      Promise.all([party.partyView(agentHandle), party.partyView(agentHandle, PLAYER_VIEW)])
        .then(([gmView, playerView]) => {
          for (const [ws, client] of clients) send(ws, { type: "party", party: client.role === "dm" ? gmView : playerView });
        })
        .catch((error) => console.error("party view", error));
    }, 30);
  }

  // A token's tracker entry: the one tied to that very token, else (a token placed
  // before the fight) an entry of its record with no token of its own on this map.
  // Never another goblin's entry because they share the Goblin record.
  function entryOfToken(tokenId) {
    if (!tokenId) return null;
    const map = getMap();
    const combat = getCombat();
    const entries = combat.entries();
    const exact = entries.find((entry) => entry.tokenId === tokenId);
    if (exact) return exact;
    const token = map.tokens().find((item) => item.id === tokenId);
    if (!token?.recordId) return null;
    return entries.find((entry) => entry.recordId === token.recordId && !map.tokens().some((item) => item.id === entry.tokenId)) ?? null;
  }

  // A creature's token on the table map: its own, else its record's.
  function tokenOfEntry(entry) {
    const map = getMap();
    return map.tokens().find((token) => token.id === entry.tokenId) ?? map.tokens().find((token) => entry.recordId && token.recordId === entry.recordId) ?? null;
  }

  async function castWithTemplate(who, power, at, seat, from, slot = 0) {
    const map = seat?.role === "dm" && getGmMap ? getGmMap() : getMap();
    const combat = getCombat();
    await Promise.all([map.ready, combat.ready]);
    const info = combat.spellInfo(who, power);
    if (!info) throw new Error(`No spell ${power}.`);
    if (!info.area) throw new Error(`${info.name} has no area to place: target its creatures instead.`);
    const caster = info.casterEntry;
    if (!caster) throw new Error("The caster is not on the combat tracker.");
    if (seat.role !== "dm" && !combat.viewFor(seat).entries.find((item) => item.id === caster.id)?.mine) throw new Error("That is not your character.");
    if (!map.scene()) throw new Error("Open a map first.");
    const casterToken = tokenOfEntry(caster);
    const point = { x: Number(at?.x), y: Number(at?.y) };
    // A direction alone (a cone from the caster): a point that way.
    if (casterToken && Number.isFinite(Number(at?.angle)) && !Number.isFinite(point.x)) {
      const angle = (Number(at.angle) * Math.PI) / 180;
      point.x = casterToken.x + Math.cos(angle) * 100;
      point.y = casterToken.y + Math.sin(angle) * 100;
    }
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error("Where? Give the template's x and y.");
    const shape = map.areaAt(info.area, casterToken, point.x, point.y);
    const color = seat.role === "dm" ? (prefs.get("@gm").color ?? "#ff9e3d") : tokenColorOf(seat.name);
    const template = map.placeTemplate({ ...shape, label: caster.hidden ? info.name : `${info.name} (${caster.name})`, attach: info.area.attach && casterToken ? casterToken.id : undefined, turn: info.instant, entryId: caster.id, color }, { role: "dm", name: "GM", color });
    const inside = map.tokensInTemplate(template).map((token) => combat.entries().find((entry) => entry.tokenId === token.id) ?? combat.entries().find((entry) => token.recordId && entry.recordId === token.recordId)).filter(Boolean);
    const ids = [...new Set(inside.filter((entry) => combat.health(entry).status !== "Dead").map((entry) => entry.id))];
    const before = [...caster.targets];
    const targeted = combat.targetIds(caster.id, ids, { role: "dm", name: "GM" });
    let cast;
    try {
      cast = await combat.cast(who, power, "", seat, from, { fromTemplate: true, ...(slot ? { slot } : {}) });
    } finally {
      // The template's creatures were the spell's alone: the caster's own targets come back
      // (so the next area spell asks for its template again).
      combat.targetIds(caster.id, before, { role: "dm", name: "GM" });
    }
    return { template, targets: targeted, cast };
  }

  // Handles WS messages: "effects", "template", and "ct". Returns true if handled.
  function handleCombatMessage(ws, client, msg) {
    const map = getMap();
    const combat = getCombat();
    const options = getOptions();
    const agentHandle = getAgentHandle();

    // The Effects list (FG's Effects window): an effect dropped on a token, a tracker
    // row, a sheet or a party row; taken off, changed, put out or relit; the GM's own made or deleted.
    if (msg.type === "effects") {
      const seat = seatOf(client);
      const api = effects();
      api.ready
        .then(() => {
          if (msg.action === "apply") return api.apply({ to: msg.to, preset: msg.preset, effect: msg.effect, duration: msg.duration, gmOnly: msg.gmOnly }, seat);
          if (msg.action === "remove") return api.remove({ to: msg.to, effectId: msg.effectId }, seat);
          if (msg.action === "update") return api.update({ to: msg.to, effectId: msg.effectId, patch: msg.patch ?? {} }, seat);
          if (msg.action === "snuff" || msg.action === "relight") return api.update({ to: msg.to, effectId: msg.effectId, patch: { paused: msg.action === "snuff" } }, seat);
          if (msg.action === "save") return api.save(msg.effect ?? {}, seat);
          if (msg.action === "delete") return api.delete(String(msg.id ?? ""), seat);
          throw new Error("What should the effect do?");
        })
        .then(() => syncTorches(false))
        .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." }));
      return true;
    }

    // Area templates (circle, cone, line, square): anyone places one in their
    // colour; target: true makes the creatures inside the targets of the one
    // who places it (the selected creature's, a player's own, the GM's whose turn it is).
    if (msg.type === "template") {
      if (client.role !== "dm" && hiddenFor(client)) {
        send(ws, { type: "error", reason: "No map is open." });
        return true;
      }
      const seat = seatOf(client);
      try {
        if (msg.action === "place") {
          const color = client.role === "dm" ? (prefs.get("@gm").color ?? "#ff9e3d") : tokenColorOf(client.name);
          const template = map.placeTemplate({ ...(msg.template ?? {}), turn: false }, { ...seat, color });
          if (options.combatVfx?.mode && options.combatVfx.mode !== "off") {
            const currentScene = map.scene?.();
            if (currentScene) {
              const vfx = vfxForTemplate(template, { options, tokens: map.tokens(), sceneId: currentScene.id, gridSize: currentScene.grid?.size ?? 70 });
              if (vfx) emitCombatVfx(vfx);
            }
          }
          if (msg.target && combat.entries().length) {
            const mine = (entry) => combat.viewFor(seat).entries.find((item) => item.id === entry.id)?.mine;
            const entries = combat.entries();
            const named = msg.id ? entries.find((entry) => entry.id === String(msg.id) && (client.role === "dm" || mine(entry))) : null;
            const source = named ?? (client.role === "dm" ? entries.find((entry) => entry.id === combat.active()) : (entries.find((entry) => entry.id === combat.active() && mine(entry)) ?? entries.find(mine)));
            if (source) {
              const inside = map.tokensInTemplate(template).map((token) => entries.find((entry) => entry.tokenId === token.id) ?? entries.find((entry) => token.recordId && entry.recordId === token.recordId)).filter((entry) => entry && entry.id !== source.id && combat.health(entry).status !== "Dead");
              combat.targetIds(source.id, inside.map((entry) => entry.id), seat);
            }
          }
        } else if (msg.action === "move") map.moveTemplate(String(msg.id ?? ""), msg.patch ?? {}, seat);
        else if (msg.action === "remove") map.removeTemplate(String(msg.id ?? ""), seat);
        else if (msg.action === "clear") map.clearTemplates(seat);
        else throw new Error("What should the template do?");
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
      }
      return true;
    }

    // The combat tracker. Players may roll their own initiative and end their own turn.
    if (msg.type === "ct") {
      // Who targets (FG's getSelectionHelper): the entry named (the selected token's,
      // the GM's any, a player's own), else a player's own creature (the active one
      // if several), else the GM's active one.
      const targeterOf = (wanted, who, whoSeat) => {
        const entries = combat.entries();
        const mine = (entry) => combat.viewFor(whoSeat).entries.find((item) => item.id === entry.id)?.mine;
        const named = wanted ? entries.find((entry) => entry.id === String(wanted)) : null;
        if (named && (who.role === "dm" || mine(named))) return named.id;
        const source = who.role === "dm" ? entries.find((entry) => entry.id === combat.active()) : (entries.find((entry) => entry.id === combat.active() && mine(entry)) ?? entries.find(mine));
        if (!source) throw new Error(who.role === "dm" ? "Whose target? Select a creature's token or start combat." : "Your character is not in the fight.");
        return source.id;
      };
      // A creature is on the table map when its token is (no map shown: everyone counts).
      const activeMap = client.role === "dm" && getGmMap ? getGmMap() : map;
      const onTableMap = (entry) => !activeMap.scene() || Boolean(tokenOfEntry(entry));
      const seat = seatOf(client);
      const run = async () => {
        switch (msg.action) {
          case "add":
            if (msg.place && (msg.recordId || msg.entry)) {
              const payload = msg.entry ? { ...msg.entry, count: msg.count ?? msg.entry.count, hidden: msg.hidden ?? msg.entry.hidden } : { recordId: msg.recordId, count: msg.count, hidden: msg.hidden };
              const added = await combat.add(payload, seat);
              for (const entry of Array.isArray(added) ? added : [added]) {
                if (entry.tokenId || !activeMap.scene()) continue;
                const token = activeMap.place({ recordId: entry.recordId ?? null, name: entry.name, hidden: entry.hidden, faction: entry.faction }, seat);
                combat.update(entry.id, { tokenId: token.id }, seat);
              }
            } else await combat.add(msg.entry ? { ...msg.entry, count: msg.count ?? msg.entry.count } : { recordId: msg.recordId, count: msg.count, tokenId: msg.tokenId, name: msg.name, faction: msg.faction }, seat);
            return;
          case "add-party":
            {
              const members = (await party.partyView(agentHandle)).members;
              // Nobody on the party sheet: say so, not a silent nothing.
              if (!members.length) throw new Error("The party sheet is empty: add characters to it first.");
              for (const record of members) await combat.add({ recordId: record.id }, seat);
            }
            return;
          case "update":
            return combat.update(String(msg.id), msg.patch ?? {}, seat);
          case "remove":
            return combat.remove(String(msg.id), seat);
          case "place-faction": {
            // FG's faction chip (or Party Sheet's "Place party" drag) dropped onto the map:
            // places/moves every creature of that side (or every Party Sheet member) in formation.
            if (client.role !== "dm") throw new Error("Only the GM places creatures.");
            if (!activeMap.scene()) throw new Error("Open a map first.");
            const isPartyDrop = msg.faction === "party";
            const faction = isPartyDrop ? "friend" : ["friend", "neutral", "foe"].includes(msg.faction) ? msg.faction : "foe";
            const grid = Number(activeMap.scene().grid?.size) || 100;
            if (isPartyDrop) {
              const members = (await party.partyView(agentHandle)).members;
              if (!members.length) throw new Error("The party sheet is empty: add characters to it first.");
              for (const member of members) {
                if (!combat.entries().some((item) => item.recordId === member.id)) {
                  await combat.add({ recordId: member.id, faction: "friend" }, seat);
                }
              }
            }
            const partyIds = isPartyDrop ? new Set((await party.partyView(agentHandle)).members.map((m) => m.id)) : null;
            const side = isPartyDrop
              ? combat.entries().filter((item) => item.recordId && partyIds.has(item.recordId))
              : combat.entries().filter((item) => item.faction === faction);
            if (!side.length) throw new Error(`No ${faction} in the fight.`);
            // The friends by the party sheet's formation where it holds them (FG's friendly icon): each its slot from where
            // it fell; the rest three across behind.
            const slots = faction === "friend" ? (records.get("party")?.data?.order?.formation?.slots ?? []).filter((slot) => slot && typeof slot.id === "string") : [];
            const placed = [];
            let loose = 0;
            const below = slots.length ? Math.max(...slots.map((slot) => Number(slot.y) || 0)) + 1 : 0;
            for (const entry of side) {
              const slot = slots.find((item) => item.id === entry.recordId);
              const index = slot ? 0 : loose++;
              const x = num(msg.x, NaN) + (slot ? Number(slot.x) * grid : (index % 3) * grid);
              const y = num(msg.y, NaN) + (slot ? Number(slot.y) * grid : (below + Math.floor(index / 3)) * grid);
              const own = entry.tokenId ? activeMap.tokens().find((token) => token.id === entry.tokenId) : null;
              const isCharacter = records.get(entry.recordId)?.type === "character";
              const old = own ?? (isCharacter ? activeMap.tokens().find((token) => token.recordId === entry.recordId) : null);
              if (old) {
                if (!own) combat.update(entry.id, { tokenId: old.id }, seat);
                activeMap.move(old.id, { x, y }, seat, { snap: true });
              } else {
                const token = activeMap.place({ recordId: entry.recordId, name: entry.name, x, y, hidden: entry.hidden, faction: entry.faction, allowSecond: true }, seat);
                combat.update(entry.id, { tokenId: token.id }, seat);
              }
              placed.push(entry.name);
            }
            syncTorches(false);
            return { placed };
          }
          case "place-token": {
            // The GM drags a creature from the tracker onto the map: its token
            // goes where it fell, tied to that entry (players can then target it).
            if (client.role !== "dm") throw new Error("Only the GM places creatures.");
            const entry = combat.entries().find((item) => item.id === msg.id);
            if (!entry) throw new Error("No one like that is in the fight.");
            if (!activeMap.scene()) throw new Error("Open a map first.");
            // A character keeps its one token on the map (FG): the one already there is moved and tied, not a second made.
            const own = entry.tokenId ? activeMap.tokens().find((token) => token.id === entry.tokenId) : null;
            const isCharacter = records.get(entry.recordId)?.type === "character";
            const old = own ?? (isCharacter ? activeMap.tokens().find((token) => token.recordId === entry.recordId) : null);
            const x = num(msg.x, NaN);
            const y = num(msg.y, NaN);
            if (old) {
              if (!own) combat.update(entry.id, { tokenId: old.id }, seat);
              return activeMap.move(old.id, { x, y }, seat, { snap: true });
            }
            const token = activeMap.place({ recordId: entry.recordId, name: entry.name, x, y, hidden: entry.hidden, faction: entry.faction, allowSecond: true }, seat);
            return combat.update(entry.id, { tokenId: token.id }, seat);
          }
          case "init-clear":
            return combat.clearInit(seat);
          case "init": {
            // From a sheet (its weapon row's INIT): the character's own entry, and the weapon.
            const which = msg.which ? String(msg.which) : msg.id ? String(msg.id) : msg.recordId ? combat.entries().find((item) => item.recordId === String(msg.recordId))?.id : "";
            if (!which) throw new Error("Not in the fight: add this character to the combat tracker first.");
            return combat.rollInit(which, seat, { ...(typeof msg.weapon === "string" && msg.weapon ? { weapon: msg.weapon.slice(0, 60) } : {}), ...(typeof msg.spell === "string" && msg.spell ? { spell: msg.spell.slice(0, 120) } : {}), ...(msg.force ? { force: true } : {}) });
          }
          case "next":
            return combat.next(seat);
          case "round":
            return combat.nextRound(seat);
          case "prev":
            return combat.previous(seat);
          case "round-back":
            return combat.roundBack(seat);
          case "set-round":
            return combat.setRound(msg.round, seat);
          case "remove-faction":
            return combat.removeFaction(msg.faction === "nonfriend" ? "nonfriend" : "foe", seat);
          case "clear-effects":
            return combat.clearEffects(seat);
          case "set-turn":
            return combat.setTurn(String(msg.id ?? ""), seat);
          // A tracker row's Delay and Act now (its owner, or the GM).
          case "delay":
            return combat.delay(String(msg.id ?? ""), seat);
          case "reaction":
            return combat.reaction(String(msg.id ?? ""), Boolean(msg.on), seat);
          case "advance-rounds":
            return combat.advanceRounds(Number(msg.count) || 1, seat);
          case "set-health":
            return combat.setHealth(String(msg.id ?? ""), { wounds: msg.wounds, temp: msg.temp }, seat);
          case "swap-init":
            return combat.swapInitiative(String(msg.id ?? ""), String(msg.otherId ?? ""), seat);
          case "spend":
            return combat.spendAction(String(msg.id ?? ""), String(msg.action ?? ""), msg.on !== false, seat);
          case "clear-timed-effects":
            return combat.clearTimedEffects(seat);
          case "act-now":
            return combat.actNow(String(msg.id ?? ""), seat);
          case "end":
            return combat.end(seat, { removeNpcs: Boolean(msg.removeNpcs) });
          case "effect":
            return combat.addEffect(String(msg.id), msg.effect ?? {}, seat);
          case "effect-update":
            return combat.updateEffect(String(msg.id), String(msg.effectId), msg.patch ?? {}, seat);
          case "effect-remove":
            return combat.removeEffect(String(msg.id), String(msg.effectId), seat);
          case "damage":
            return combat.damage(String(msg.id), msg.amount, seat);
          case "target": {
            // A target by token or entry: the source is the player's own entry (the
            // active one if several), or the GM's chosen or active entry.
            const entries = combat.entries();
            const target = msg.targetId ? entries.find((entry) => entry.id === msg.targetId) : entryOfToken(msg.tokenId);
            if (!target) throw new Error("Add that token to the combat tracker first.");
            let sourceId = targeterOf(msg.sourceId, client, seat);
            // Safety net: if the GM Ctrl+clicked (toggle) a token that happened to be selected during another
            // creature's active turn, route the target to the active combatant instead of self-targeting.
            // Explicit drag-drops send msg.on === true so self-heals/buffs still land on the intended creature.
            if (client.role === "dm" && sourceId === target.id && combat.active() && combat.active() !== target.id && msg.on === undefined) {
              sourceId = combat.active();
            }
            const source = entries.find((entry) => entry.id === sourceId);
            const already = source.targets.includes(target.id);
            return combat.target(source.id, target.id, msg.on ?? !already, seat);
          }
          case "target-faction":
            // FG's target friendlies / target foes: the source's side, or the other side, on this map.
            return combat.targetFaction(targeterOf(msg.id, client, seat), msg.faction === "friend" ? "friend" : "foe", seat, onTableMap);
          case "target-box": {
            // Target mode's box: every creature whose token's centre is inside it.
            const [x1, x2] = [num(msg.x1, 0), num(msg.x2, 0)].sort((a, b) => a - b);
            const [y1, y2] = [num(msg.y1, 0), num(msg.y2, 0)].sort((a, b) => a - b);
            const ids = combat
              .entries()
              .filter((entry) => {
                const token = tokenOfEntry(entry);
                return token && token.x >= x1 && token.x <= x2 && token.y >= y1 && token.y <= y2;
              })
              .map((entry) => entry.id);
            return combat.targetIds(targeterOf(msg.id, client, seat), ids, seat, Boolean(msg.add));
          }
          case "save": {
            // The GM asks any creature for a save; a player rolls their own.
            const entry = combat.entries().find((item) => item.id === msg.id);
            if (!entry) throw new Error("No one like that is in the fight.");
            if (client.role !== "dm" && !combat.viewFor(seat).entries.find((item) => item.id === entry.id)?.mine) throw new Error("You can roll saves for your own character.");
            const saved = await combat.save(entry.id, String(msg.attribute), msg.cl, client.role === "dm" ? entry.name : client.name, undefined, String(msg.advantage ?? ""));
            // A save asked for a creature's action (its clause): remembered for that action's damage and condition.
            if (client.role === "dm" && msg.source && msg.power && saved && typeof saved.success === "boolean") combat.notePowerSave(String(msg.source), text(msg.power, "").slice(0, 80), entry.id, saved.success, Boolean(msg.half));
            return saved;
          }
          case "power-damage":
            // An NPC action's damage clause: once, on its targets (halved or none for those who saved).
            return combat.powerDamage(String(msg.id), { power: text(msg.power, ""), formula: text(msg.formula, "").slice(0, 60), type: text(msg.damageType, "").slice(0, 30) }, seat, client.role === "dm" ? "Combat" : client.name);
          case "power-effect":
            // An NPC action's condition: on its targets that failed the action's save (all of them without one).
            return combat.powerEffect(String(msg.id), { power: text(msg.power, ""), effect: msg.effect ?? {} }, seat);
          case "cast": {
            const who = msg.recordId ? { recordId: String(msg.recordId) } : { entryId: String(msg.id) };
            const from = client.role === "dm" ? "Combat" : client.name;
            // Its area placed where the caster points, then cast at everyone inside.
            // FG's upcast: the slot level the caster chose.
            const slot = Math.max(0, Math.min(9, Math.round(num(msg.slot, 0))));
            if (msg.template && typeof msg.template === "object") return castWithTemplate(who, String(msg.power), msg.template, seat, from, slot);
            // From a screen that can place templates (place: true), a spell with an area
            // cast by a creature on the map with no targets picked asks for its template
            // first (FG: target first; Foundry: place the template). Picked targets cast at once.
            if (msg.place && !msg.castAction) {
              const info = combat.spellInfo(who, String(msg.power));
              const casterToken = info?.casterEntry && map.scene() ? tokenOfEntry(info.casterEntry) : null;
              const allowedCast =
                client.role === "dm" ||
                (!hiddenFor(client) &&
                  info?.casterEntry &&
                  !info.casterEntry.hidden &&
                  casterToken &&
                  !casterToken.hidden &&
                  combat.owner(info.casterEntry) === seat.name);
              if (allowedCast && info?.area && casterToken && !info.casterEntry.targets.length) {
                send(ws, { type: "template-request", power: String(msg.power), ...(slot ? { slot } : {}), recordId: msg.recordId ? String(msg.recordId) : null, id: msg.id ? String(msg.id) : null, name: info.name, area: info.area, casterTokenId: casterToken.id, color: client.role === "dm" ? (prefs.get("@gm").color ?? "#ff9e3d") : tokenColorOf(client.name) });
                return;
              }
            }
            return combat.cast(who, String(msg.power), msg.castAction ? String(msg.castAction) : "", seat, from, slot ? { slot } : {});
          }
          case "death-save":
            // 5E: a Dying character's death saving throw (the player rolls their own).
            return combat.deathSave(String(msg.id), seat);
          case "stabilize":
            // Descending Darkness: an ally steadies the dying (Wisdom 12).
            return combat.stabilize(String(msg.id), msg.recordId ? String(msg.recordId) : "", seat);
          case "ship-attack":
            // A ship's weapon fired by its gunner (or the GM) at a ship (Traveller, Apeira Astra).
            return combat.shipAttack(String(msg.id), String(msg.weapon), msg.targetId ? String(msg.targetId) : "", text(msg.range, "Short"), seat, client.role === "dm" ? "" : client.name, msg.arc ? String(msg.arc) : "");
          case "turn-undead":
            // 2E: a cleric (or paladin) turns the undead it targets.
            return combat.turnUndead(msg.id ? String(msg.id) : "", msg.recordId ? String(msg.recordId) : "", Array.isArray(msg.undead) ? msg.undead.map(String).slice(0, 50) : null, seat);
          case "morale":
            // Basic Fantasy: a monster's (or retainer's) 2d6 at or under its score (bonus: the GM's adjustment).
            // Cairn: a WIL save to stand, for one creature (id) or a side (faction).
            return combat.morale(String(msg.id ?? msg.faction ?? "foe"), Number(msg.bonus) || 0, seat);
          case "apply-card": {
            // A damage card's button (Foundry's): x0, x1/2, x1, x2 or heal, for a creature on it or the GM's chosen one.
            const target = msg.targetId ? String(msg.targetId) : entryOfToken(msg.tokenId)?.id;
            if (!target) throw new Error("That creature is not on the combat tracker.");
            return combat.applyCard(String(msg.card ?? ""), target, msg.mult === "heal" ? "heal" : Number(msg.mult), seat);
          }
          case "apply-roll": {
            // A chat roll dropped on a creature (FG): its damage (by type), healing or attack against its AC.
            const target = msg.targetId ? String(msg.targetId) : entryOfToken(msg.tokenId)?.id;
            if (!target) throw new Error("That creature is not on the combat tracker.");
            return combat.dropRoll(target, msg.roll ?? {}, seat);
          }
          case "clear-targets":
            // All of them, or only the friends' or the foes' (the map toolbar's two clears).
            return combat.clearTargets(targeterOf(msg.id, client, seat), seat, ["friend", "foe"].includes(msg.faction) ? msg.faction : null);
          case "target-area": {
            // Feet to scene pixels; each entry's token, by its own or its record's.
            const per = map.units() > 0 ? (map.squareCenter(1, 0, 1).x - map.squareCenter(0, 0, 1).x) / map.units() : 10;
            // No source named: the player's own creature (the active one if several), or the GM's active one.
            const entries = combat.entries();
            const sourceId = msg.id
              ? String(msg.id)
              : client.role === "dm"
                ? combat.active()
                : (entries.find((entry) => entry.id === combat.active() && combat.viewFor(seat).entries.find((item) => item.id === entry.id)?.mine) ?? entries.find((entry) => combat.viewFor(seat).entries.find((item) => item.id === entry.id)?.mine))?.id;
            if (!sourceId) throw new Error(client.role === "dm" ? "Whose spell? Start combat first." : "Your character is not in the fight.");
            return combat.targetArea(sourceId, { x: num(msg.x, 0), y: num(msg.y, 0), radius: num(msg.radius, 0) * per, faction: msg.faction ?? null }, seat, (entry) => tokenOfEntry(entry));
          }
          case "attack":
            return combat.attack(msg.recordId ? { recordId: String(msg.recordId) } : { entryId: String(msg.id) }, String(msg.weapon), seat, client.role === "dm" ? "Combat" : client.name, { full: Boolean(msg.full), mode: ["impaired", "enhanced"].includes(msg.mode) ? msg.mode : "", invokes: Array.isArray(msg.invokes) ? msg.invokes.slice(0, 6) : [], difficulty: msg.difficulty, bonusDice: msg.bonusDice });
          case "absorb":
            // Fate: a hit's shifts taken by a stress box and consequences, as its player chooses (or taken out).
            return combat.absorb(String(msg.id ?? ""), msg.choice && typeof msg.choice === "object" ? msg.choice : {}, seat);
          case "concede":
            // Fate: out of the conflict before being taken out, for fate points.
            return combat.concede(String(msg.id ?? ""), seat);
          case "attack-together":
            // Cairn: several attackers at one foe, the highest die kept.
            return combat.attackTogether(Array.isArray(msg.ids) ? msg.ids : [], String(msg.targetId ?? ""), seat, client.role === "dm" ? "Combat" : client.name);
          case "damage-roll":
            return combat.damageRoll(msg.recordId ? { recordId: String(msg.recordId) } : { entryId: String(msg.id) }, String(msg.weapon), seat, client.role === "dm" ? "Combat" : client.name);
          case "heal":
            return combat.heal(String(msg.id), msg.amount, seat);
          case "krits": {
            const settings = await combat.krits(msg.settings, seat);
            send(ws, { type: "krits", ...settings });
            return;
          }
          case "krit-decide":
            return combat.kritDecide(String(msg.id ?? ""), String(msg.decision ?? ""), seat);
          case "krit-test":
            return combat.kritTest(String(msg.kind), String(msg.id), msg.targetId ? String(msg.targetId) : null, seat);
          default:
            throw new Error("Unknown tracker action.");
        }
      };
      withManual(["attack", "save", "death-save"].includes(msg.action) ? msg : {}, run, client).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
      return true;
    }

    return false;
  }

  return {
    turnStarted,
    turnTimerTick,
    turnTimerState,
    resetTurnTimer,
    stopCombatTimers,
    combatFor,
    sendCombat,
    sendParty,
    floatScan,
    entryOfToken,
    tokenOfEntry,
    castWithTemplate,
    handleCombatMessage,
  };
}

module.exports = { createCombatHandlers };
