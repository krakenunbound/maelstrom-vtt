"use strict";
// Project AURA: and conditional distance() effects at roll time. No copies are
// inserted into the tracker, so a move, paused source, or expired effect takes
// effect immediately on the next roll. Clean-room pure JS (zero external runtime).
const { eligible } = require("./auraGeometry.cjs");

const area = /(?:^|;)\s*AURA:\s*(\d+(?:\.\d+)?)([^;]*)/i;
const conditional = /^IFT?\s*:\s*(.*)$/i;
const comparison = /^(<=|>=|<|>|=)?\s*(\d+(?:\.\d*)?|\.\d+)$/;

function compareDistance(part, d) {
  const m = comparison.exec(part.trim());
  if (!m) return false;
  const op = m[1] || "<=";
  const target = Number(m[2]);
  if (!Number.isFinite(target)) return false;
  if (op === "<=") return d <= target;
  if (op === ">=") return d >= target;
  if (op === "<") return d < target;
  if (op === ">") return d > target;
  return Math.abs(d - target) <= 1e-6;
}

function distanceGroup(text, d) {
  if (!Number.isFinite(d) || d < 0) return false;
  let rest = text;
  for (;;) {
    const m = /^distance\s*\(([^()]*)\)\s*(,|$)/i.exec(rest);
    if (!m) return false;
    const parts = m[1].split(",");
    if (!parts.every((part) => comparison.test(part.trim()))) return false;
    // Comma-separated comparisons inside one distance(...) are ORed; separate calls are ANDed.
    if (!parts.some((part) => compareDistance(part, d))) return false;
    if (!m[2]) break;
    rest = rest.slice(m[0].length).trimStart();
  }
  return true;
}

// Movement-only aura effects become resident on an eligible recipient's own committed step.
// Weak keys keep this host-only state out of snapshots and player messages.
const residents = new WeakMap();
const movementFlag = /^(?:onmove|saveonmove|saveonmoveonly)$/;
const flagsOf = (radius) => radius[2].toLowerCase().split(/[\s,]+/).filter(Boolean);

function moved(token, entries, range) {
  const represents = (entry) => (entry.tokenId ? entry.tokenId === token.id : Boolean(entry.recordId && entry.recordId === token.recordId));
  for (const actor of entries) {
    for (const fx of actor.effects || []) {
      const radius = area.exec(fx.label);
      if (!radius) continue;
      const flags = flagsOf(radius);
      if (!flags.some((f) => movementFlag.test(f))) continue;
      if (fx.inactive || fx.skip || fx.paused) {
        residents.delete(fx);
        continue;
      }
      const active = residents.get(fx) || new WeakSet();
      residents.set(fx, active);
      const filters = flags.filter((f) => !movementFlag.test(f));
      for (const entry of entries) {
        const recipientMoved = represents(entry);
        if (!recipientMoved && !(represents(actor) && active.has(entry))) continue;
        if (!eligible(actor, entry, Number(radius[1]), filters, range)) active.delete(entry);
        else if (recipientMoved) active.add(entry);
      }
    }
  }
}

function scope(entry, against, entries, range, aura = true, distance = true) {
  if (!entry) return entry;
  const list = [];
  for (const actor of aura ? entries : [entry]) {
    for (const fx of actor.effects || []) {
      if (fx.inactive || fx.skip || fx.paused) continue;
      const radius = aura && area.exec(fx.label);
      if (radius) {
        let flags = flagsOf(radius);
        if (flags.some((f) => movementFlag.test(f))) {
          if (!residents.get(fx)?.has(entry)) continue;
          flags = flags.filter((f) => !movementFlag.test(f));
        }
        if (!eligible(actor, entry, Number(radius[1]), flags, range)) continue;
      } else if (actor.id !== entry.id) continue;
      let label = fx.label;
      if (distance && /distance\s*\(/i.test(label)) {
        if (!against) {
          const parts = label.split(";");
          const at = parts.findIndex((part) => /^\s*IFT?\s*:.*distance\s*\(/i.test(part));
          if (at >= 0) label = parts.slice(0, at).join(";");
        } else {
          const d = typeof range === "function" ? range(entry, against) : NaN;
          const parts = [];
          for (const raw of label.split(";")) {
            const match = conditional.exec(raw.trim());
            if (match && /distance\s*\(/i.test(match[1])) {
              if (!distanceGroup(match[1], d)) break;
            } else {
              parts.push(raw);
            }
          }
          label = parts.join(";");
        }
      }
      if (label) list.push(actor.id === entry.id && label === fx.label ? fx : { ...fx, label, apply: actor.id === entry.id ? fx.apply : undefined });
    }
  }
  return { ...entry, effects: list };
}

module.exports = { scope, moved, distanceGroup };
