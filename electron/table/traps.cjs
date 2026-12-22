// Door chat/sound reactions, trap/region triggers, and trap resolution (save, damage, effect, release).
const doorKinds = require("../../shared/map/doors.mjs");
const { text, num } = require("./values.cjs");

function createTrapHandlers(ctx) {
  const {
    GM_SEAT,
    records,
    clients,
    sounds,
    getMap,
    getCombat,
    getSoundTriggers,
    getAgentHandle,
    getSciFiContext,
    entryOfToken,
    effects,
    addChat,
    send,
    broadcast,
    sameName,
  } = ctx;

  // The GM's click names the voice the GM speaks as (/id, a creature's turn), else the GM by name ("DM opens the door");
  // a hidden creature's line is the GM's alone (the door is still heard). A secret door no player has found is the GM's alone, its sound too.
  function doorMoved({ wall, kind, sounds: own, from, to, action: explicitAction = "", seat, as, secret, audience = null }) {
    const map = getMap();
    const combat = getCombat();
    const soundTriggers = getSoundTriggers();
    const action = explicitAction || (to === 1 ? "open" : from === 1 ? "close" : from === 2 && to === 0 ? "unlock" : "");
    if (!action) return;
    let who = text(as, "").slice(0, 24);
    if (!who && seat.role !== "dm") {
      const theirs = records.list({ type: "character", owner: seat.name });
      const speaker = [...clients.values()].find((client) => client.role !== "dm" && client.name === seat.name);
      const at = { x: (wall.x1 + wall.x2) / 2, y: (wall.y1 + wall.y2) / 2 };
      const near = map
        .tokens()
        .filter((token) => theirs.some((record) => record.id === token.recordId))
        .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
      who = (theirs.find((record) => record.id === speaker?.lastSpokenAs) ?? theirs.find((record) => record.id === near?.recordId) ?? theirs[0])?.name ?? seat.name;
    }
    if (!who) who = text(seat.name, "GM").slice(0, 24);
    // Heard only while the Sound window's door trigger is on. The door/window's own sound (the GM's right-click) comes first,
    // then a door trigger pointed at another folder, then the door/window's kind's.
    const isWindow = wall.kind === "window" || (wall.door === 1 && wall.sight === 0 && wall.move > 0);
    const trigger = soundTriggers.find((item) => item.on === "door" && item.enabled !== false);
    const mine = doorKinds.cleanDoorSounds(own)?.[action];
    const sc = typeof getSciFiContext === "function" ? getSciFiContext() : {};
    const scifi = doorKinds.isSciFiCampaign(sc.ruleset, sc.theme, sc.name);
    const folders = !trigger ? [] : trigger.sound && trigger.sound !== "sfx/Doors" ? [...(mine ? [mine] : []), trigger.sound] : doorKinds.doorSoundFolders(kind, action, wall.door === 2, own, isWindow, scifi);
    const picked = sounds ? (folders.map((folder) => sounds.pick(folder)).find(Boolean) ?? null) : null;
    // The GM speaking as a hidden creature (its voice following the tracker's turn): the players hear the door, only the GM reads who.
    const unseen = seat.role === "dm" && who && (combat.entries().some((entry) => entry.name === who && entry.hidden) || map.tokens().some((token) => token.name === who && token.hidden));
    if (who) {
      const speaker = [...clients.values()].find((client) => client.name === seat.name && (client.role === "dm") === (seat.role === "dm"));
      addChat({ id: speaker?.id ?? "agent", from: who.slice(0, 24), text: doorKinds.doorWords(action, kind, isWindow), kind: "emote", at: Date.now(), door: { id: wall.id, action, kind }, ...(picked && !unseen ? { sound: picked.id } : {}), ...(secret || unseen ? { secret: true } : {}), ...(audience ? { audience: [...audience] } : {}) });
    }
    if (picked && (!who || unseen)) {
      const message = { type: "sound", id: picked.id, kind: picked.kind, volume: 1 };
      if (secret) for (const [ws, client] of clients) client.role === "dm" && send(ws, message);
      else if (audience) for (const [ws, client] of clients) (client.role === "dm" || audience.some((name) => sameName(name, client.name))) && send(ws, message);
      else broadcast(message);
    }
  }

  // A token a trap holds, as the GM (or the trap's automation) deals with it: save rolls its save
  // (the game's own save for a creature on the tracker, else a d20 against the DC), damage rolls its
  // damage (for the GM's eyes), roll does both, apply rolls what is still to roll and applies it (half
  // or none on a save, through the tracker so the game's rules run; the creature joins the tracker if
  // it is not on it; the effect on a failed save) and lets the token go; release lets it go.
  // An unrevealed trap is called "Trap" (or "Pit") in chat, never by its name.
  async function resolveTrap(working, tokenId, action) {
    const combat = getCombat();
    const agentHandle = getAgentHandle();
    const { token, region } = working.heldToken(tokenId);
    if (action === "release") return working.release(token.id, GM_SEAT);
    const trap = region?.trap ?? {};
    const what = region?.revealed ? region.name : region?.kind === "pit" ? "Pit" : "Trap";
    const roll = (formula, label) => agentHandle.roll(formula, label, "Map", true, { mods: false });
    const rollSave = async () => {
      if (!trap.save?.attribute || token.held.save) return;
      // The game's own save, with the creature's bonuses: it joins the tracker first if it is not on it
      // (traps are mostly sprung exploring, with no fight running), as it does to take the damage.
      let entry = entryOfToken(token.id);
      if (!entry && token.recordId) {
        await combat.add({ recordId: token.recordId }, GM_SEAT).catch(() => undefined);
        entry = entryOfToken(token.id);
      }
      let save = null;
      if (entry) {
        try {
          const made = await combat.save(entry.id, trap.save.attribute, trap.save.dc, what);
          if (made && typeof made.success === "boolean") save = { success: made.success, total: Math.round(num(made.total, 0)) };
        } catch (error) {
          // Not one of this game's saves: the GM is told, then a d20 against the DC.
          agentHandle.say(`${what}: "${trap.save.attribute}" is not a save in this game (${error instanceof Error ? error.message : "refused"}); a plain d20 was rolled. Set the trap's save to one of the game's own.`, "Map", true);
        }
      }
      if (!save) {
        const made = roll("1d20", `[SAVE] ${token.name} vs ${what}: ${trap.save.attribute.toUpperCase()}${trap.save.dc !== undefined ? ` ${trap.save.dc}` : ""}`);
        save = { success: trap.save.dc !== undefined ? made.total >= trap.save.dc : null, total: made.total };
      }
      working.updateHeld(token.id, { save }, GM_SEAT);
    };
    const rollDamage = () => {
      if (!trap.damage || token.held.damage) return;
      const made = roll(trap.damage, `[DAMAGE] ${what} on ${token.name}${trap.damageType ? ` (${trap.damageType})` : ""}`);
      working.updateHeld(token.id, { damage: { total: made.total } }, GM_SEAT);
    };
    if (action === "save" || action === "roll" || action === "apply") await rollSave();
    if (action === "damage" || action === "roll" || action === "apply") rollDamage();
    if (action !== "apply") return working.heldToken(token.id).token.held;
    const held = working.heldToken(token.id).token.held;
    const saved = held.save?.success === true;
    let amount = held.damage?.total ?? 0;
    if (saved) amount = trap.half ? Math.floor(amount / 2) : 0;
    const done = { token: token.id, saved, damage: amount };
    if (amount > 0) {
      let entry = entryOfToken(token.id);
      if (!entry && token.recordId) {
        await combat.add({ recordId: token.recordId }, GM_SEAT);
        entry = entryOfToken(token.id);
      }
      if (!entry) throw new Error(`${token.name} has no sheet to take the damage: apply it by hand.`);
      await combat.dropRoll(entry.id, { kind: "damage", total: amount, type: trap.damageType || undefined, name: what }, GM_SEAT);
    }
    if (trap.effect?.label && !saved) {
      const api = effects();
      await api.ready;
      await api.apply({ to: { tokenId: token.id }, effect: { label: trap.effect.label, duration: trap.effect.duration ?? 0 } }, GM_SEAT);
      done.effect = trap.effect.label;
    }
    working.release(token.id, GM_SEAT);
    return done;
  }

  // A token stepped into a trap, a pit or a teleport (mapState.cjs): the GM is
  // told, by name and note, in a line only the GM sees, and on the map; a trap
  // locks movement until the GM lets the table go on.
  function regionSprang({ region, token, moved, seat, pendingTeleport }, prepOnly) {
    const map = getMap();
    const agentHandle = getAgentHandle();
    const silent = Boolean(region.kind === "teleport" && region.teleport?.silent);
    const who = Array.isArray(moved) && moved.length > 1 ? moved.map((m) => m.name).join(", ") : token?.name ?? "Party";
    const what = pendingTeleport
      ? "entered teleport region (ready to trigger)"
      : region.kind === "teleport"
        ? (silent ? "silently teleported via" : "stepped into the teleport")
        : `sprang the ${region.kind}`;
    const holds = region.kind === "trap" || region.kind === "pit";
    const line = `${who} ${what} "${region.name}"${region.note ? `: ${region.note}` : ""}${holds ? (region.trap?.auto === "apply" ? " (rolled and applied by itself)" : " (it holds them: roll, apply or let them go in Traps sprung)") : ""}`;
    if (!prepOnly) agentHandle.say(line, "Map", true);
    // Cinematic teleport blackout: cut players' map to pure black for N seconds while tokens silently relocate & zoom in close.
    const blackoutSecs = !prepOnly && !pendingTeleport && region.kind === "teleport" ? Number(region.teleport?.blackoutSeconds) || 0 : 0;
    if (blackoutSecs > 0 && Array.isArray(moved) && moved.length) {
      const durationMs = Math.round(Math.min(10, Math.max(0.5, blackoutSecs)) * 1000);
      const avgX = Math.round(moved.reduce((sum, item) => sum + Number(item.x || 0), 0) / moved.length);
      const avgY = Math.round(moved.reduce((sum, item) => sum + Number(item.y || 0), 0) / moved.length);
      const movedTokens = map.tokens().filter((t) => moved.some((m) => m.id === t.id));
      const owners = new Set(movedTokens.map((t) => String(t.owner || "").toLowerCase()).filter(Boolean));
      for (const [ws, client] of clients) {
        if (client.role === "dm") {
          // Also send to DM so Player Vision Preview mode can test the blackout; normal GM view ignores it.
          send(ws, { type: "map-blackout", durationMs, center: { x: avgX, y: avgY }, previewOnly: true });
          continue;
        }
        if (owners.size === 0 || owners.has(String(client.name || "").toLowerCase())) {
          const ownMoved = movedTokens.find((t) => sameName(t.owner, client.name));
          send(ws, { type: "map-blackout", durationMs, center: ownMoved ? { x: ownMoved.x, y: ownMoved.y } : { x: avgX, y: avgY } });
        }
      }
    }
    // Everyone hears it spring (the line is the GM's): a pit's fall, or the trap's own kind by its name, else any trap.
    if (!prepOnly && holds && sounds) {
      const words = `${region.name} ${region.note ?? ""}`;
      const kind = region.kind === "pit" ? "Pit" : /spike/i.test(words) ? "Spikes" : /dart|needle|arrow|bolt/i.test(words) ? "Darts" : /boulder|rolling stone/i.test(words) ? "Boulder" : "Sprung";
      const picked = sounds.pick(`sfx/Effects/Traps/${kind}`) ?? sounds.pick("sfx/Effects/Traps/Sprung") ?? sounds.pick("sfx/Effects/Traps/Click");
      if (picked) broadcast({ type: "sound", id: picked.id, kind: picked.kind, volume: 1 });
    }
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "notice", text: line.slice(0, 300) });
    if (seat.role !== "dm" && region.kind !== "teleport") for (const [ws, client] of clients) if (client.name === seat.name && client.role !== "dm") send(ws, { type: "notice", text: `Something happens to ${token.name}. The GM decides what.` });
    // The trap's own automation (Map Studio's "When it springs"): rolled for the GM, or rolled and applied.
    if (!prepOnly && holds && (region.trap?.auto === "roll" || region.trap?.auto === "apply") && token.held) {
      resolveTrap(map, token.id, region.trap.auto === "apply" ? "apply" : "roll").catch((error) => agentHandle.say(`${token.name}: the trap could not ${region.trap.auto} (${error instanceof Error ? error.message : error})`, "Map", true));
    }
  }

  return { doorMoved, regionSprang, resolveTrap };
}

module.exports = { createTrapHandlers };
