const crypto = require("crypto");
const { text, num } = require("./values.cjs");

// A region of the map (Map Studio's Traps & regions, a Foundry region): trap
// and pit spring when a player's token steps in (the token stops there, the
// GM is told, movement locks); difficult terrain costs more to cross;
// teleport moves whoever steps in to its destination (a point here, another
// region by name, or a point on another scene). Players are never sent the
// traps, pits and teleports, nor any note.
const REGION_KINDS = ["trap", "pit", "difficult", "teleport", "interior"];
// What a trap does when it springs (Map Studio's Traps & regions: studio/web/regions.js cleanTrap keeps the same):
// damage (dice), damageType, save {attribute, dc}, half (on a save), effect {label, duration}, auto: roll | apply.
function cleanTrap(raw) {
  if (!raw || typeof raw !== "object") return null;
  const words = (value, n) => String(value ?? "").trim().slice(0, n);
  const out = {};
  const damage = words(raw.damage, 40).replace(/\s+/g, "");
  if (damage && /^[0-9dDkKhHlL+\-*x/()]+$/.test(damage)) out.damage = damage;
  if (words(raw.damageType, 20)) out.damageType = words(raw.damageType, 20);
  const attribute = words(raw.save?.attribute, 20).toLowerCase();
  if (attribute) out.save = { attribute, ...(raw.save.dc !== null && raw.save.dc !== "" && Number.isFinite(Number(raw.save.dc)) ? { dc: Math.round(Math.min(99, Math.max(-20, Number(raw.save.dc)))) } : {}) };
  if (raw.half && out.save) out.half = true;
  if (words(raw.effect?.label, 60)) out.effect = { label: words(raw.effect.label, 60), ...(Number(raw.effect.duration) > 0 ? { duration: Math.min(1000, Math.round(Number(raw.effect.duration))) } : {}) };
  if (raw.auto === "roll" || raw.auto === "apply") out.auto = raw.auto;
  return Object.keys(out).length ? out : null;
}
// Teleport region options: single token vs whole room vs room + nearby party, step-in / door-close / manual DM trigger,
// clockwise formation rotation (0/90/180/270), silent stealth mode, silent door-state sync, and explored fog reset.
function cleanTeleport(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  if (raw.scope === "single" || raw.scope === "region" || raw.scope === "nearby") out.scope = raw.scope;
  if (raw.radius !== undefined && Number.isFinite(Number(raw.radius))) out.radius = Math.round(Math.min(120, Math.max(5, Number(raw.radius))));
  if (raw.trigger === "enter" || raw.trigger === "door-close" || raw.trigger === "manual") out.trigger = raw.trigger;
  const rot = Number(raw.rotate);
  if (rot === 90 || rot === 180 || rot === 270) out.rotate = rot;
  if (raw.preserveRelative) out.preserveRelative = true;
  if (raw.silent) out.silent = true;
  if (raw.syncDoors) out.syncDoors = true;
  if (raw.clearFog) out.clearFog = true;
  if (raw.blackoutSeconds !== undefined && Number.isFinite(Number(raw.blackoutSeconds))) {
    const secs = Math.round(Math.min(10, Math.max(0, Number(raw.blackoutSeconds))) * 10) / 10;
    if (secs > 0) out.blackoutSeconds = secs;
  }
  return Object.keys(out).length ? out : null;
}
function cleanRegion(raw) {
  if (!raw || typeof raw !== "object" || !REGION_KINDS.includes(raw.kind)) return null;
  const points = Array.isArray(raw.points) ? raw.points.map(Number).filter(Number.isFinite).slice(0, 2000) : [];
  if (points.length < 6 || points.length % 2) return null;
  const to = raw.to;
  return {
    id: text(raw.id, "").slice(0, 64) || `r-${crypto.randomBytes(5).toString("hex")}`,
    kind: raw.kind,
    name: text(raw.name, raw.kind === "difficult" ? "Difficult terrain" : raw.kind[0].toUpperCase() + raw.kind.slice(1)).slice(0, 120),
    note: typeof raw.note === "string" ? raw.note.slice(0, 4000) : "",
    points: points.map((value) => Math.round(value * 10) / 10),
    on: raw.on !== false,
    // Shown to the players by the GM (a trap found): they see its outline, never its note or what it does.
    ...(raw.revealed ? { revealed: true } : {}),
    ...((raw.kind === "trap" || raw.kind === "pit") && cleanTrap(raw.trap) ? { trap: cleanTrap(raw.trap) } : {}),
    ...(raw.kind === "difficult" ? { cost: Math.min(5, Math.max(1, num(raw.cost, 2))) } : {}),
    ...(raw.kind === "interior"
      ? {
          darkness: Math.min(1, Math.max(0, num(raw.darkness, 0.92))),
          windowLight: raw.windowLight !== false,
          windowReach: Math.min(100, Math.max(5, num(raw.windowReach, 20))),
        }
      : {}),
    ...(raw.kind === "teleport"
      ? {
          to:
            typeof to === "string"
              ? text(to, "").slice(0, 120)
              : to && typeof to === "object" && Number.isFinite(Number(to.x)) && Number.isFinite(Number(to.y))
                ? { x: Number(to.x), y: Number(to.y), ...(typeof to.sceneId === "string" && to.sceneId ? { sceneId: to.sceneId.slice(0, 80) } : {}) }
                : "",
          ...(cleanTeleport(raw.teleport) ? { teleport: cleanTeleport(raw.teleport) } : {}),
        }
      : {}),
  };
}
const MAX_REGIONS = 300;

// A sound placed on the map (Foundry's ambient sound): a library sound that
// loops at a point, heard by players whose tokens are within its radius
// (feet), louder nearer, muffled by walls that stop sound.
function cleanMapSound(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  const sound = text(raw.sound, "").slice(0, 300);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !sound) return null;
  return {
    id: text(raw.id, "").slice(0, 64) || `s-${crypto.randomBytes(5).toString("hex")}`,
    name: text(raw.name, sound.split("/").pop() ?? "Sound").slice(0, 80),
    sound,
    x: Math.round(x),
    y: Math.round(y),
    radius: Math.min(1000, Math.max(5, num(raw.radius, 30))),
    volume: Math.min(1, Math.max(0, num(raw.volume, 0.8))),
    on: raw.on !== false,
  };
}
const MAX_MAP_SOUNDS = 60;

module.exports = { cleanRegion, MAX_REGIONS, cleanMapSound, MAX_MAP_SOUNDS };
