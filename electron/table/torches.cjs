// Timers belong to the hosted campaign. The server owns the interval and stops it on close.

function createTorchTimers({ saved, hiddenFor, clients, map, prep, combat, bookkeeping, sendCombat, sendMaps, addChat, send, getOptions }) {
  // Torch timer (defaults to 60 min per torch, 4x per lantern; set options.torchTimer = 0 to disable):
  // Automatically starts when someone lights a torch/lantern/candle via ANY path (dragging a Torch effect onto a
  // token, Inventory -> "Light a torch", Effects window, or Token HUD -> Light). Tracks EVERY lit flame independently
  // across token lights, token effects (out of combat), and combat tracker effects (preserving exact remaining time
  // when a token enters or leaves combat!), consumes torches/oil from inventory, warns when flickering low, and
  // auto-extinguishes at zero. Stops and hides completely when no lights are lit.
  const torchClocks = new Map();
  // Saved torch timers from the campaign file: restored seamlessly when the scene/tokens reopen.
  const savedTorches = new Map();
  if (Array.isArray(saved.torches)) {
    for (const item of saved.torches) {
      if (!item || typeof item.key !== "string" || !item.key) continue;
      const leftMs = Number(item.leftMs);
      if (!Number.isFinite(leftMs) || leftMs <= 0) continue;
      savedTorches.set(item.key, { lightName: String(item.lightName ?? ""), totalMs: Number(item.totalMs) || 0, leftMs, warned: Boolean(item.warned) });
    }
  }
  let torchLastTick = Date.now();
  let torchLastBroadcast = 0;
  function effectiveTorchTimerMin() {
    if (getOptions().torchTimer === 0) return 0;
    const raw = getOptions().torchTimer === undefined ? 60 : Number(getOptions().torchTimer);
    return Number.isFinite(raw) && raw >= 1 ? Math.min(480, Math.round(raw)) : 0;
  }
  function lightPresetOf(name) {
    const clean = String(name ?? "").trim().toLowerCase();
    if (!clean) return "";
    if (clean === "bullseye" || /\bbullseye\b/.test(clean)) return "bullseye";
    if (clean === "flashlight" || /\bflashlight\b|hand ?torch|electric torch/.test(clean)) return "flashlight";
    if (clean === "headlamp" || /\bhead ?lamp\b/.test(clean)) return "headlamp";
    if (clean === "glowstick" || /\bglow ?stick\b/.test(clean)) return "glowstick";
    if (clean === "flare" || /\bflare\b/.test(clean)) return "flare";
    if (clean === "torch" || /\btorch\b/.test(clean)) return "torch";
    if (clean === "lantern" || /\blantern\b/.test(clean)) return "lantern";
    if (clean === "lamp" || /\blamp\b/.test(clean)) return "lamp";
    if (clean === "candle" || /\bcandle\b/.test(clean)) return "candle";
    return "";
  }
  function torchDurationMs(lightName) {
    const baseMin = effectiveTorchTimerMin();
    if (baseMin <= 0) return 0;
    const label = String(lightName ?? "");
    // Permanent magic glows (e.g. Glowing weapon) never burn out on the torch timer.
    if (/glowing weapon/i.test(label)) return 0;
    if (/\bfaerie fire\b/i.test(label)) return 1 * 60 * 1000;
    if (/\bflare\b/i.test(label)) return 10 * 60 * 1000;
    if (/\b(flashlight|head ?lamp)\b/i.test(label)) return 600 * 60 * 1000;
    if (/\bglow ?stick\b/i.test(label)) return 720 * 60 * 1000;
    const mult = /\b(lantern|bullseye|lamp)\b/i.test(label) ? 4 : 1;
    return baseMin * mult * 60 * 1000;
  }
  function effectLightName(effect) {
    if (!effect || effect.enabled === false || effect.paused || effect.inactive) return "";
    const label = String(effect.label ?? "");
    if (!/\bLIGHT\s*:/i.test(label)) return "";
    const first = label.split(";")[0]?.trim() ?? "";
    return first && !/^LIGHT\s*:/i.test(first) ? first : "Torch";
  }
  function torchListFor(client) {
    if (effectiveTorchTimerMin() <= 0) return [];
    const dm = client?.role === "dm";
    const mapWithheld = !dm && hiddenFor(client);
    const list = [];
    for (const item of torchClocks.values()) {
      if (!dm && (item.hidden || (item.fromMap && mapWithheld))) continue;
      list.push({ tokenId: item.key, name: item.name, light: item.lightName, totalMs: item.totalMs, leftMs: Math.max(0, Math.round(item.leftMs)) });
    }
    list.sort((a, b) => a.leftMs - b.leftMs);
    return list;
  }
  const mapHolding = (tokenId) => (map.scene() && map.tokens().some((t) => t.id === tokenId) ? map : prep.scene() && prep.tokens().some((t) => t.id === tokenId) ? prep : null);
  function sendTorches() {
    torchLastBroadcast = Date.now();
    for (const [ws, client] of clients) {
      send(ws, { type: "torches", torches: torchListFor(client), paused: Boolean(getOptions().paused) });
    }
  }
  function syncTorches(forceBroadcast = false) {
    const now = Date.now();
    const dt = Math.min(5000, Math.max(0, now - torchLastTick));
    torchLastTick = now;
    if (effectiveTorchTimerMin() <= 0) {
      const had = torchClocks.size > 0;
      torchClocks.clear();
      if (had || forceBroadcast) sendTorches();
      return;
    }
    const sources = [];
    const seenTokens = new Set();
    // Only live table-map tokens tick and appear in the torch clock (private GM prep maps stay frozen and hidden).
    const allMapTokens = map.tokens();
    for (const token of allMapTokens) {
      if (seenTokens.has(token.id)) continue;
      seenTokens.add(token.id);
      if (token.light) {
        const lightName = String(token.light.name || "Torch");
        if (torchDurationMs(lightName) > 0) {
          sources.push({
            key: `token:${token.id}`,
            kind: "token",
            tokenId: token.id,
            recordId: token.recordId || "",
            name: token.name || "Token",
            lightName,
            hidden: Boolean(token.hidden),
            fromMap: true,
          });
        }
      }
      // Track LIGHT: effects placed directly on a map token (dragged from Effects or lit from Inventory out of combat).
      for (const eff of token.effects ?? []) {
        const lightName = effectLightName(eff);
        if (!lightName || torchDurationMs(lightName) <= 0) continue;
        sources.push({
          key: `eff:${eff.id}`,
          kind: "token-effect",
          tokenId: token.id,
          effectId: eff.id,
          recordId: token.recordId || "",
          name: token.name || "Token",
          lightName,
          hidden: Boolean(token.hidden || eff.gmOnly),
          fromMap: true,
        });
      }
    }
    for (const entry of combat.entries()) {
      for (const eff of entry.effects ?? []) {
        const lightName = effectLightName(eff);
        if (!lightName || torchDurationMs(lightName) <= 0) continue;
        sources.push({
          key: `eff:${eff.id}`,
          kind: "effect",
          entryId: entry.id,
          effectId: eff.id,
          recordId: entry.recordId || "",
          name: entry.name || "Character",
          lightName,
          hidden: Boolean(entry.hidden || eff.gmOnly),
        });
      }
    }
    const seen = new Set();
    let changed = false;
    let mapChanged = false;
    let combatChanged = false;
    for (const src of sources) {
      seen.add(src.key);
      const existing = torchClocks.get(src.key);
      if (!existing || existing.lightName !== src.lightName) {
        const totalMs = torchDurationMs(src.lightName);
        if (totalMs <= 0) continue;
        const kept = savedTorches.get(src.key);
        const restored = kept && kept.lightName === src.lightName && kept.leftMs > 0;
        if (restored) savedTorches.delete(src.key);
        torchClocks.set(src.key, {
          ...src,
          totalMs,
          leftMs: restored ? Math.min(totalMs, kept.leftMs) : totalMs,
          warned: restored ? Boolean(kept.warned) : false,
        });
        changed = true;
      } else {
        // Keep location updated seamlessly when an effect moves between a map token and the combat tracker.
        existing.kind = src.kind;
        existing.tokenId = src.tokenId;
        existing.entryId = src.entryId;
        existing.effectId = src.effectId;
        existing.recordId = src.recordId || existing.recordId;
        existing.name = src.name || existing.name;
        existing.hidden = src.hidden;
        existing.fromMap = Boolean(src.fromMap);
        if (!getOptions().paused && dt > 0) {
          existing.leftMs -= dt;
          const warnAt = Math.min(10 * 60 * 1000, existing.totalMs * 0.25);
          if (!existing.warned && existing.leftMs > 0 && existing.leftMs <= warnAt) {
            existing.warned = true;
            addChat({ id: "table", from: "Light", text: `${existing.name}'s ${existing.lightName} flickers low.`, at: now, kind: "story", ...(existing.hidden ? { secret: true } : {}) });
            changed = true;
          }
          if (existing.leftMs <= 0) {
            torchClocks.delete(src.key);
            if (existing.kind === "token") {
              const target = mapHolding(existing.tokenId);
              if (target) target.update(existing.tokenId, { light: null }, { role: "dm" });
              mapChanged = true;
            } else if (existing.kind === "token-effect") {
              const target = mapHolding(existing.tokenId);
              if (target) target.setTokenEffects(existing.tokenId, target.tokenEffects(existing.tokenId).filter((e) => e.id !== existing.effectId));
              mapChanged = true;
            } else {
              combat.removeEffect(existing.entryId, existing.effectId, { role: "dm", name: "GM" });
              combatChanged = true;
              mapChanged = true;
            }
            addChat({ id: "table", from: "Light", text: `${existing.name}'s ${existing.lightName} gutters out into darkness.`, at: now, kind: "story", ...(existing.hidden ? { secret: true } : {}) });
            changed = true;
          }
        }
      }
    }
    for (const id of [...torchClocks.keys()]) {
      if (!seen.has(id)) {
        torchClocks.delete(id);
        changed = true;
      }
    }
    if (combatChanged) sendCombat();
    if (mapChanged) sendMaps();
    if (changed || forceBroadcast || (torchClocks.size > 0 && now - torchLastBroadcast >= 15000)) sendTorches();
  }

  function torchAction(tokenId, action) {
    const key = String(tokenId ?? "");
    const act = String(action ?? "");
    const clock = torchClocks.get(key);
    if (!clock) return null;
    if (act === "relight") {
      const totalMs = torchDurationMs(clock.lightName);
      if (totalMs <= 0) return null;
      const preset = lightPresetOf(clock.lightName);
      let spentNote = "";
      if (preset && clock.recordId) {
        try {
          const where = clock.kind === "effect" ? { kind: "entry", entry: { recordId: clock.recordId } } : { kind: "token", token: { recordId: clock.recordId } };
          const lit = bookkeeping().light(where, preset, { role: "dm", name: "GM" });
          if (lit?.spent) spentNote = ` (from the pack: ${lit.spent}, ${lit.left} left)`;
          else if (lit?.note) spentNote = ` (${lit.note})`;
        } catch {
          /* ignore */
        }
      }
      const next = { ...clock, totalMs, leftMs: totalMs, warned: false };
      torchClocks.set(key, next);
      addChat({ id: "table", from: "Light", text: `${clock.name}'s ${clock.lightName} burns fresh${spentNote}.`, at: Date.now(), kind: "story", ...(clock.hidden ? { secret: true } : {}) });
      sendTorches();
      return next;
    }
    if (act === "snuff") {
      torchClocks.delete(key);
      if (clock.kind === "token") {
        const target = mapHolding(clock.tokenId);
        if (target) target.update(clock.tokenId, { light: null }, { role: "dm" });
      } else if (clock.kind === "token-effect") {
        const target = mapHolding(clock.tokenId);
        if (target) target.setTokenEffects(clock.tokenId, target.tokenEffects(clock.tokenId).filter((e) => e.id !== clock.effectId));
      } else {
        combat.removeEffect(clock.entryId, clock.effectId, { role: "dm", name: "GM" });
        sendCombat();
      }
      addChat({ id: "table", from: "Light", text: `${clock.name}'s ${clock.lightName} is snuffed out.`, at: Date.now(), kind: "story", ...(clock.hidden ? { secret: true } : {}) });
      sendMaps();
      sendTorches();
      return { snuffed: key };
    }
    return null;
  }

  function advanceTorches(minutes) {
    const mins = Number(minutes);
    if (!Number.isFinite(mins) || mins <= 0 || effectiveTorchTimerMin() <= 0) return;
    // Ensure active light sources are registered before advancing game time.
    syncTorches(false);
    const stepMs = mins * 60 * 1000;
    const now = Date.now();
    let changed = false;
    let mapChanged = false;
    let combatChanged = false;
    for (const [key, item] of [...torchClocks.entries()]) {
      item.leftMs -= stepMs;
      const warnAt = Math.min(10 * 60 * 1000, item.totalMs * 0.25);
      if (!item.warned && item.leftMs > 0 && item.leftMs <= warnAt) {
        item.warned = true;
        addChat({ id: "table", from: "Light", text: `${item.name}'s ${item.lightName} flickers low.`, at: now, kind: "story", ...(item.hidden ? { secret: true } : {}) });
      }
      if (item.leftMs <= 0) {
        torchClocks.delete(key);
        if (item.kind === "token") {
          const target = mapHolding(item.tokenId);
          if (target) target.update(item.tokenId, { light: null }, { role: "dm" });
          mapChanged = true;
        } else if (item.kind === "token-effect") {
          const target = mapHolding(item.tokenId);
          if (target) target.setTokenEffects(item.tokenId, target.tokenEffects(item.tokenId).filter((e) => e.id !== item.effectId));
          mapChanged = true;
        } else {
          combat.removeEffect(item.entryId, item.effectId, { role: "dm", name: "GM" });
          combatChanged = true;
          mapChanged = true;
        }
        addChat({ id: "table", from: "Light", text: `${item.name}'s ${item.lightName} gutters out into darkness.`, at: now, kind: "story", ...(item.hidden ? { secret: true } : {}) });
      }
      changed = true;
    }
    for (const [key, savedItem] of [...savedTorches.entries()]) {
      savedItem.leftMs -= stepMs;
      if (savedItem.leftMs <= 0) savedTorches.delete(key);
    }
    if (combatChanged) sendCombat();
    if (mapChanged) sendMaps();
    if (changed) sendTorches();
  }

  return { torchClocks, torchListFor, sendTorches, syncTorches, advanceTorches, torchAction, lightPresetOf };
}

module.exports = { createTorchTimers };
