// How a seat's dice leave its hand (fractions of its window, and per second)
// and how its dice look, for the 3D dice every screen throws.
// The Gilded Die's themes, finishes ("design": the theme's own), trails and lettering too.
const DICE_THEMES = new Set(["classic", "dragonhide", "starfall", "bone", "magma", "leviathan", "marble", "swirl", "speckle", "wood", "runes", "stripes", "aether", "reliquary", "rosewindow", "gilded", "emerald", "frost", "obsidian", "bloodstone", "arcane", "void", "hero", "monster", "wizard", "bard", "necromancer", "goblin", "wyrm", "ghost", "undead", "traveller", "mythos", "picture"]);
const DICE_MATERIALS = new Set(["plastic", "glass", "metal", "pearl", "stone", "wood", "design"]);
const DICE_EFFECTS = new Set(["none", "sparkles", "fire", "frost", "arcane", "shadow", "glow", "aura", "wisp", "spark", "embers", "holy", "charge", "notes", "ion", "blood", "leaves", "slash", "shuriken", "arrows", "caltrops", "runes"]);
const DICE_FONTS = new Set(["classic", "bold", "runic", "script", "glow", "metal", "engrave"]);
const DICE_INCLUSIONS = new Set(["crystal", "nebula", "ember", "goldleaf", "kraken", "shards"]);
const DICE_EMBLEMS = new Set(["axe", "lute", "sunburst", "paw", "swords", "palm", "shield", "arrows", "dagger", "flame", "eye", "spellbook"]);
function diceThrow(value) {
  if (!value || typeof value !== "object") return null;
  const n = (key, low, high) => Math.min(high, Math.max(low, Number(value[key])));
  const out = { x: n("x", 0, 1), y: n("y", 0, 1), vx: n("vx", -8, 8), vy: n("vy", -8, 8) };
  return Object.values(out).every(Number.isFinite) ? out : null;
}
function diceLook(value) {
  if (!value || typeof value !== "object") return null;
  const color = (item) => (typeof item === "string" && /^#[0-9a-f]{3,8}$/i.test(item) ? item : null);
  const body = color(value.body);
  const ink = color(value.ink);
  if (!body || !ink || !DICE_THEMES.has(value.theme)) return null;
  // The rest is optional: what is missing or unknown is left out (the dice use their defaults).
  const look = { theme: value.theme, body, ink };
  if (value.dieColors && typeof value.dieColors === "object") {
    const colors = {};
    for (const kind of ["d4", "d6", "d8", "d10", "d12", "d20", "d100"]) {
      const tint = value.dieColors[kind];
      if (typeof tint === "string" && /^#[0-9a-f]{6}$/i.test(tint)) colors[kind] = tint;
    }
    if (Object.keys(colors).length) look.dieColors = colors;
  }
  const accent = color(value.accent);
  if (accent) look.accent = accent;
  if (DICE_MATERIALS.has(value.material)) look.material = value.material;
  if (DICE_EFFECTS.has(value.effect)) look.effect = value.effect;
  if (DICE_FONTS.has(value.font)) look.font = value.font;
  if (DICE_INCLUSIONS.has(value.inclusion)) look.inclusion = value.inclusion;
  if (typeof value.crit === "boolean") look.crit = value.crit;
  if (typeof value.pips === "boolean") look.pips = value.pips;
  // A dice pack's picture dice: the picture on their faces, and its glowing part ("<pack>/<file>", dicePacks.cjs).
  const picture = (item) => (typeof item === "string" && item.length <= 300 && /^[^/\\]+\/[^\\]+$/.test(item) && !item.split("/").includes("..") ? item : null);
  if (DICE_EMBLEMS.has(value.emblem) || picture(value.emblem)) look.emblem = value.emblem;
  if (value.theme === "picture") {
    if (!picture(value.texture)) return null;
    look.texture = value.texture;
    if (picture(value.glowTexture)) look.glowTexture = value.glowTexture;
  }
  return look;
}

module.exports = { DICE_THEMES, DICE_MATERIALS, DICE_EFFECTS, DICE_FONTS, DICE_INCLUSIONS, DICE_EMBLEMS, diceThrow, diceLook };
