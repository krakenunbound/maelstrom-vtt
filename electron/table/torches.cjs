// Timers belong to the hosted campaign. The server owns the interval and stops it on close.

function createTorchTimers({ saved, hiddenFor, clients, map, prep, combat, effects, records, bookkeeping, sendCombat, sendMaps, addChat, send, getOptions }) {
  // Torch timer (ruleset-driven RAW durations via active ruleset actions.burn / bookkeeping.light;
  // set options.torchTimer = 0 to disable, or adjust options.torchTimer away from 60 to scale all lights):
  // Automatically starts when someone lights a torch/lantern/candle via ANY path (dragging a Torch effect onto a
  // token, Inventory -> "Light a torch", Effects window, or Token HUD -> Light). Tracks EVERY lit flame independently
  // across token lights, token effects (out of combat), and combat tracker effects (preserving exact remaining time
  // when a token enters/leaves combat or when a light is snuffed/paused!), consumes torches/oil from inventory,
  // warns when flickering low, and auto-extinguishes at zero. Stops and hides completely when no lights are lit.
  const torchClocks = new Map();
  // Saved torch timers from the campaign file: restored seamlessly when the scene/tokens reopen.
  const savedTorches = new Map();
  if (Array.isArray(saved.torches)) {
    for (const item of saved.torches) {
      if (!item || typeof item.key !== "string" || !item.key) continue;
      const leftMs = Number(item.leftMs);
      if (!Number.isFinite(leftMs) || leftMs <= 0) continue;
      savedTorches.set(item.key, { lightName: String(item.lightName ?? ""), totalMs: Number(item.totalMs) || 0, leftMs, warned: Boolean(item.warned), paused: Boolean(item.paused) });
    }
  }
  let torchLastTick = Date.now();
  let torchLastBroadcast = 0;
  function effectiveTorchTimerMin() {
    if (getOptions().torchTimer === 0) return 0;
    const raw = getOptions().torchTimer === undefined ? 60 : Number(getOptions().torchTimer);
    return Number.isFinite(raw) && raw >= 1 ? Math.min(480, Math.round(raw)) : 0;
  }
  function rulesetLightPreset(lightName, effect = null) {
    let presets = [];
    try {
      presets = effects?.()?.list?.({ role: "dm", name: "GM" }) ?? [];
    } catch {
      presets = [];
    }
    const lights = presets.filter((item) => item.kind === "light");
    if (effect?.preset) {
      const exact = lights.find((item) => item.id.toLowerCase() === String(effect.preset).toLowerCase());
      if (exact) return exact;
    }
    const head = String(lightName ?? "").split(";")[0].trim().toLowerCase();
    if (!head) return null;
    return (
      lights.find((item) => item.id.toLowerCase() === head) ??
      lights.find((item) => item.label.split(";")[0].trim().toLowerCase() === head) ??
      lights.find((item) => head.includes(item.id.toLowerCase()) && item.id.length >= 4) ??
      null
    );
  }
  function lightPresetOf(name, effect = null) {
    if (effect?.preset) return String(effect.preset).trim().toLowerCase();
    const matched = rulesetLightPreset(name, effect);
    if (matched?.id) return matched.id;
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
  function torchDurationMs(lightName, effect = null) {
    const baseMin = effectiveTorchTimerMin();
    if (baseMin <= 0) return 0;
    const scale = baseMin / 60;
    // 1. Ruleset-computed burn duration attached to the effect itself (from game.json / actions.burn / bookkeeping.light).
    if (Number(effect?.burn) > 0) return Math.round(Number(effect.burn) * scale * 60 * 1000);
    // 2. Effect's total rounds converted via the active ruleset's roundSeconds (e.g. 10s C&C, 6s 5E/3.5E, 60s 2E).
    if (Number(effect?.total) > 0) {
      const roundSec = combat.roundSeconds?.() ?? 6;
      return Math.round(Number(effect.total) * roundSec * scale * 1000);
    }
    // 3. Look up the light in the active ruleset's preset list (covers built-in games AND drop-in .kpack rulesets).
    const preset = rulesetLightPreset(lightName, effect);
    if (preset) {
      if (preset.burn === null) return 0;
      if (Number(preset.burn) > 0) return Math.round(Number(preset.burn) * scale * 60 * 1000);
    }
    const label = String(lightName ?? "");
    // Permanent magic glows never burn out on the torch timer.
    if (/glowing weapon/i.test(label)) return 0;
    return Math.round(baseMin * 60 * 1000);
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
    const pausedEffects = new Set();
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
        if (eff?.paused && /\bLIGHT\s*:/i.test(String(eff.label ?? ""))) {
          pausedEffects.add(`eff:${eff.id}`);
          continue;
        }
        const lightName = effectLightName(eff);
        if (!lightName || torchDurationMs(lightName, eff) <= 0) continue;
        sources.push({
          key: `eff:${eff.id}`,
          kind: "token-effect",
          tokenId: token.id,
          effectId: eff.id,
          effect: eff,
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
        if (eff?.paused && /\bLIGHT\s*:/i.test(String(eff.label ?? ""))) {
          pausedEffects.add(`eff:${eff.id}`);
          continue;
        }
        const lightName = effectLightName(eff);
        if (!lightName || torchDurationMs(lightName, eff) <= 0) continue;
        sources.push({
          key: `eff:${eff.id}`,
          kind: "effect",
          entryId: entry.id,
          effectId: eff.id,
          effect: eff,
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
        const totalMs = torchDurationMs(src.lightName, src.effect);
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
        existing.effect = src.effect;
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
        const old = torchClocks.get(id);
        // If the light effect was paused/snuffed (rather than removed), preserve its exact remaining fuel time
        // so relighting later resumes without losing the remaining oil or torch duration.
        if (pausedEffects.has(id) && old && old.leftMs > 0) {
          savedTorches.set(id, { lightName: old.lightName, totalMs: old.totalMs, leftMs: old.leftMs, warned: Boolean(old.warned), paused: true });
        }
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
      const totalMs = torchDurationMs(clock.lightName, clock.effect);
      if (totalMs <= 0) return null;
      const preset = lightPresetOf(clock.lightName, clock.effect);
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
        addChat({ id: "table", from: "Light", text: `${clock.name}'s ${clock.lightName} is snuffed out.`, at: Date.now(), kind: "story", ...(clock.hidden ? { secret: true } : {}) });
      } else {
        // Effect-backed light: preserve remaining burn time in savedTorches and pause (or refund if stopped within grace window).
        const to = clock.kind === "effect" ? { entryId: clock.entryId } : { tokenId: clock.tokenId };
        const eff =
          clock.kind === "effect"
            ? combat.entries().find((e) => e.id === clock.entryId)?.effects?.find((e) => e.id === clock.effectId)
            : mapHolding(clock.tokenId)?.tokenEffects?.(clock.tokenId)?.find((e) => e.id === clock.effectId);
        const rec = clock.recordId ? records?.get?.(clock.recordId) ?? null : null;
        if (eff && bookkeeping?.()?.extinguishLight) {
          if (!bookkeeping().withinLightGrace?.(eff) && clock.leftMs > 0) {
            savedTorches.set(key, { lightName: clock.lightName, totalMs: clock.totalMs, leftMs: clock.leftMs, warned: Boolean(clock.warned), paused: true });
          }
          void bookkeeping()
            .extinguishLight(to, eff, rec, { role: "dm", name: "GM" })
            .then(() => {
              if (clock.kind === "effect") sendCombat();
              sendMaps();
              sendTorches();
            })
            .catch(() => undefined);
          return { snuffed: key };
        }
        if (clock.kind === "token-effect") {
          const target = mapHolding(clock.tokenId);
          if (target) target.setTokenEffects(clock.tokenId, target.tokenEffects(clock.tokenId).filter((e) => e.id !== clock.effectId));
        } else {
          combat.removeEffect(clock.entryId, clock.effectId, { role: "dm", name: "GM" });
          sendCombat();
        }
        addChat({ id: "table", from: "Light", text: `${clock.name}'s ${clock.lightName} is snuffed out.`, at: Date.now(), kind: "story", ...(clock.hidden ? { secret: true } : {}) });
      }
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
      if (savedItem.paused) continue;
      savedItem.leftMs -= stepMs;
      if (savedItem.leftMs <= 0) savedTorches.delete(key);
    }
    if (combatChanged) sendCombat();
    if (mapChanged) sendMaps();
    if (changed) sendTorches();
  }

  function persistedTorches() {
    const out = [];
    const seen = new Set();
    for (const { key, lightName, totalMs, leftMs, warned } of torchClocks.values()) {
      seen.add(key);
      out.push({ key, lightName, totalMs, leftMs: Math.max(0, Math.round(leftMs)), warned: Boolean(warned), paused: false });
    }
    for (const [key, item] of savedTorches.entries()) {
      if (seen.has(key) || !(item.leftMs > 0)) continue;
      out.push({ key, lightName: item.lightName, totalMs: item.totalMs, leftMs: Math.max(0, Math.round(item.leftMs)), warned: Boolean(item.warned), paused: Boolean(item.paused) });
    }
    return out;
  }

  return { torchClocks, torchListFor, sendTorches, syncTorches, advanceTorches, torchAction, lightPresetOf, persistedTorches };
}

module.exports = { createTorchTimers };
