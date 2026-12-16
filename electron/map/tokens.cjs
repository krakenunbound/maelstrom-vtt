const crypto = require("crypto");
const { text, num } = require("./values.cjs");
const { cleanEffect } = require("../combat.cjs");

const MAX_TEMPLATES = 60;

// Token faction border colours: Green = friendly, Red = foe, Yellow = neutral, White = unknown.
const FACTION_COLOR = { friend: "#56B33F", neutral: "#E5C138", foe: "#C23741", none: "#F2F4F8" };
const FACTIONS = Object.keys(FACTION_COLOR);
const PLAYER_COLORS = ["#d2a15a", "#6cb6ff", "#e07a6a", "#81b90c", "#ca81ff", "#77e7e8", "#ffb347", "#f4f1ea"];
const MAX_TOKENS = 400;

// A player's colour stays the same from session to session.
function playerColor(name) {
  let hash = 0;
  for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PLAYER_COLORS[hash % PLAYER_COLORS.length];
}

// A token a trap or pit holds (only that token: the others go on): the region, its name, and the save and
// damage rolled for it so far. Released by the GM (or when the trap's automation has applied it).
function heldOf(raw) {
  if (!raw || typeof raw !== "object" || !raw.region) return null;
  return {
    region: text(raw.region, "").slice(0, 64),
    name: text(raw.name, "Trap").slice(0, 120),
    at: Math.round(num(raw.at, 0)),
    ...(raw.save && typeof raw.save === "object" ? { save: { success: raw.save.success === null || raw.save.success === undefined ? null : Boolean(raw.save.success), total: Math.round(num(raw.save.total, 0)) } } : {}),
    ...(raw.damage && typeof raw.damage === "object" ? { damage: { total: Math.max(0, Math.round(num(raw.damage.total, 0))) } } : {}),
  };
}
function cleanAuras(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const radius = Math.min(500, Math.max(0, Math.round(num(item.radius, 0))));
    if (radius <= 0) continue;
    const color = /^#[0-9a-f]{3,8}$/i.test(String(item.color ?? "").trim()) ? String(item.color).trim() : "#f2c14e";
    const label = text(item.label, "").slice(0, 32);
    out.push({ radius, color, ...(item.gmOnly ? { gmOnly: true } : {}), ...(label ? { label } : {}) });
    if (out.length >= 2) break;
  }
  return out;
}
function cleanBar2(raw) {
  if (!raw || typeof raw !== "object") return null;
  const max = Math.min(100000, Math.max(0, Math.round(num(raw.max, 0))));
  if (max <= 0) return null;
  const value = Math.min(max, Math.max(0, Math.round(num(raw.value, 0))));
  const color = /^#[0-9a-f]{3,8}$/i.test(String(raw.color ?? "").trim()) ? String(raw.color).trim() : "#56b4e9";
  const label = text(raw.label, "").slice(0, 24);
  return { value, max, color, ...(label ? { label } : {}) };
}
function cleanToken(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    id: text(raw.id, "").slice(0, 40) || `t-${crypto.randomBytes(6).toString("hex")}`,
    recordId: raw.recordId ? text(raw.recordId, "").slice(0, 160) : null,
    ...(heldOf(raw.held) ? { held: heldOf(raw.held) } : {}),
    sourceId: raw.sourceId ? text(raw.sourceId, "").slice(0, 80) : null,
    name: text(raw.name, "Token").slice(0, 48),
    x,
    y,
    squares: Math.min(50, Math.max(0.25, num(raw.squares, 1))),
    // Not square (a cart 2 x 1, a long serpent 4 x 1): its width and height in squares (squares is the larger).
    ...rectOf(raw.w, raw.h),
    // Its own picture from the art library (one picked at random from its record's folder when placed); "": none.
    ...(raw.artId ? { artId: text(raw.artId, "").slice(0, 400) } : {}),
    owner: text(raw.owner, "").slice(0, 24),
    faction: FACTIONS.includes(raw.faction) ? raw.faction : "none",
    hidden: Boolean(raw.hidden),
    // A carried light (feet; FG's LIGHT effect) and a sight range in the dark
    // (feet; null: from the character's senses).
    light: cleanCarried(raw.light),
    vision: raw.vision == null ? null : Math.min(1000, Math.max(0, num(raw.vision, 0))),
    // Which way it faces, degrees clockwise from up (FG's token orientation); null: not turned.
    facing: cleanFacing(raw.facing),
    // What players call it until it is known (FG's unidentified name); "": its name.
    unidentified: text(raw.unidentified, "").slice(0, 48),
    // Its picture's own scale (Foundry's texture scale): an animated top-down token drawn larger than its squares,
    // over its ring and unclipped (1: the picture fills its disc). The record's tokenScale when the token has none.
    ...(raw.artScale !== undefined && raw.artScale !== null && Number(raw.artScale) !== 1 ? { artScale: Math.min(4, Math.max(0.2, num(raw.artScale, 1))) } : {}),
    // How high it is, in the scene's units (FG's and Foundry's elevation): flying, on a ledge, under water.
    elevation: Math.round(Math.min(100000, Math.max(-100000, num(raw.elevation, 0))) * 10) / 10,
    // Its own senses line, over its character's ("Darkvision 60 ft, Blindsight 10 ft"); "": the record's.
    senses: text(raw.senses, "").slice(0, 200),
    // Its sight (docs/feature-parity.md M12): noSight, it shows its owner nothing (a mount, a statue the
    // player moves); sightAngle, a cone that wide centred on its facing (360 or none: all round).
    ...(raw.noSight ? { noSight: true } : {}),
    ...(sightAngleOf(raw.sightAngle) < 360 ? { sightAngle: sightAngleOf(raw.sightAngle) } : {}),
    // Effects on a creature that is not on the combat tracker (they move onto its entry when it joins).
    ...(Array.isArray(raw.effects) && raw.effects.length ? { effects: raw.effects.map(cleanEffect).filter(Boolean).slice(0, 30) } : {}),
    // Token Auras (Foundry parity): up to 2 concentric rings in scene units (ft), optionally GM-only.
    ...(cleanAuras(raw.auras).length ? { auras: cleanAuras(raw.auras) } : {}),
    // Token orientation flip & per-token lock (Foundry / Owlbear parity).
    ...(raw.flipX ? { flipX: true } : {}),
    ...(raw.flipY ? { flipY: true } : {}),
    ...(raw.locked ? { locked: true } : {}),
    // Optional secondary resource bar (Bar 2: mana, shield, stress, temp HP).
    ...(cleanBar2(raw.bar2) ? { bar2: cleanBar2(raw.bar2) } : {}),
  };
}

// A token's width and height in squares when it is not square ({} when it is, or none is given).
function rectOf(w, h) {
  const width = Math.min(50, Math.max(0.25, num(w, NaN)));
  const height = Math.min(50, Math.max(0.25, num(h, NaN)));
  return Number.isFinite(width) && Number.isFinite(height) && width !== height ? { w: width, h: height } : {};
}
// Its size as geometry takes it: its squares, or { w, h } for a token that is not square.
function sizeOf(token) {
  return token.w && token.h ? { w: token.w, h: token.h, squares: token.squares } : token.squares;
}
// Which picture of the art library a token placed from a record gets: one of those its pattern names, at random
// (Foundry's randomized wildcard images: ten goblins, not all alike). pattern: a folder ("tokens/Goblins") or a
// wildcard ("tokens/Goblins/goblin-*.webp", * and ? as in a file name); ids: the art library's. random: 0 to 1.
function randomArtPick(pattern, ids, random = Math.random) {
  const wanted = String(pattern ?? "").trim().replace(/\\/g, "/");
  if (!wanted) return null;
  const wild = /[*?]/.test(wanted);
  const folder = wanted.replace(/\/+$/, "").toLowerCase() + "/";
  const rule = wild ? new RegExp(`^${wanted.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")}$`, "i") : null;
  const fits = (ids ?? []).filter((id) => (rule ? rule.test(id) : String(id).toLowerCase().startsWith(folder)));
  if (!fits.length) return null;
  return fits[Math.min(fits.length - 1, Math.floor(random() * fits.length))];
}

// A sight cone's width in degrees, 10 to 360 (360: all round).
function sightAngleOf(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(360, Math.max(10, Math.round(n))) : 360;
}

// An area template on a scene (a Fireball's sphere): shape, its origin in
// world pixels, size and width in feet, the way it points (degrees clockwise
// from east), the placer's colour, its label, a token it moves with (an
// emanation), and whether it goes when the next turn starts (an instant spell's).
const TEMPLATE_SHAPES = ["circle", "cone", "line", "square"];
function cleanTemplate(raw) {
  if (!raw || typeof raw !== "object" || !TEMPLATE_SHAPES.includes(raw.shape)) return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  const size = Math.min(1000, Math.max(0, num(raw.size, 0)));
  if (!Number.isFinite(x) || !Number.isFinite(y) || size <= 0) return null;
  return {
    id: text(raw.id, "").slice(0, 40) || `tp-${crypto.randomBytes(5).toString("hex")}`,
    shape: raw.shape,
    x,
    y,
    size,
    width: Math.min(200, Math.max(1, num(raw.width, 5))),
    angle: ((num(raw.angle, 0) % 360) + 360) % 360,
    ...(num(raw.spread, 0) > 0 ? { spread: Math.min(360, num(raw.spread, 0)) } : {}),
    color: /^#[0-9a-fA-F]{6}$/.test(String(raw.color ?? "")) ? raw.color : "#ff9e3d",
    label: text(raw.label, "").slice(0, 80),
    by: text(raw.by, "").slice(0, 24),
    ...(raw.attach ? { attach: text(raw.attach, "").slice(0, 40) } : {}),
    ...(raw.turn ? { turn: true } : {}),
    ...(raw.entryId ? { entryId: text(raw.entryId, "").slice(0, 40) } : {}),
  };
}
function cleanFacing(value) {
  if (value == null || value === "") return null;
  const n = num(value, NaN);
  return Number.isFinite(n) ? ((Math.round(n) % 360) + 360) % 360 : null;
}

function cleanCarried(raw) {
  if (!raw || typeof raw !== "object") return null;
  const bright = Math.min(1000, Math.max(0, num(raw.bright, 0)));
  const dim = Math.min(1000, Math.max(bright, num(raw.dim, bright * 2)));
  if (dim <= 0) return null;
  const rawAngle = num(raw.angle, 360);
  const angle = rawAngle > 0 && rawAngle < 360 ? Math.min(360, Math.max(10, Math.round(rawAngle))) : 360;
  const preset = text(raw.preset, "").slice(0, 32);
  const animation = text(raw.animation, "").slice(0, 24);
  const speed = raw.speed == null ? null : Math.min(3, Math.max(0.1, num(raw.speed, 0.5)));
  const intensity = raw.intensity == null ? null : Math.min(100, Math.max(0, Math.round(num(raw.intensity, 62))));
  const falloff = raw.falloff == null ? null : Math.min(100, Math.max(0, Math.round(num(raw.falloff, 60))));
  const dimFalloff = raw.dimFalloff == null ? null : Math.min(100, Math.max(0, Math.round(num(raw.dimFalloff, 65))));
  return { name: text(raw.name, "Light").slice(0, 40), bright, dim, color: text(raw.color, "#FFF3E1").slice(0, 16), ...(angle < 360 ? { angle } : {}), ...(preset ? { preset } : {}), ...(intensity != null ? { intensity } : {}), ...(falloff != null ? { falloff } : {}), ...(dimFalloff != null ? { dimFalloff } : {}), ...(animation && animation !== "none" ? { animation, ...(speed != null ? { speed } : {}) } : {}) };
}

// A light on the scene (Foundry's ambient light), radii in scene units.
function cleanLight(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const bright = Math.min(1000, Math.max(0, num(raw.bright, 0)));
  const name = text(raw.name, "").slice(0, 60);
  const preset = text(raw.preset, "").slice(0, 32);
  const intensity = raw.intensity == null ? 62 : Math.min(100, Math.max(0, Math.round(num(raw.intensity, 62))));
  const falloff = raw.falloff == null ? 60 : Math.min(100, Math.max(0, Math.round(num(raw.falloff, 60))));
  const dimFalloff = raw.dimFalloff == null ? 65 : Math.min(100, Math.max(0, Math.round(num(raw.dimFalloff, 65))));
  return {
    id: text(raw.id, "").slice(0, 80) || `l-${crypto.randomBytes(6).toString("hex")}`,
    ...(name ? { name } : {}),
    ...(preset ? { preset } : {}),
    x,
    y,
    bright,
    dim: Math.min(2000, Math.max(bright, num(raw.dim, bright))),
    intensity,
    falloff,
    dimFalloff,
    color: text(raw.color, "#FFB347").slice(0, 16),
    on: raw.on !== false,
    hidden: Boolean(raw.hidden),
    // FG's Angle and Rotation (a lantern's or lighthouse's beam), Animation and Speed.
    angle: Math.min(360, Math.max(1, Math.round(num(raw.angle, 360)))),
    rotation: ((Math.round(num(raw.rotation, 0)) % 360) + 360) % 360,
    animation: ["none", "flicker", "pulse", "flash", "strobe", "torch", "sweep", "wave", "fog", "ghost", "twinkle", "chroma"].includes(raw.animation) ? raw.animation : "none",
    speed: Math.min(1, Math.max(0, num(raw.speed, 0.5))),
    // Magical darkness (the Darkness spell, Foundry's negative light): its dim
    // radius is dark whatever else lights it; darkvision does not see in it.
    darkness: Boolean(raw.darkness),
  };
}

module.exports = { MAX_TEMPLATES, FACTION_COLOR, FACTIONS, MAX_TOKENS, playerColor, heldOf, cleanAuras, cleanBar2, cleanToken, rectOf, sizeOf, randomArtPick, sightAngleOf, cleanTemplate, cleanFacing, cleanCarried, cleanLight };
