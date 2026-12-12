const crypto = require("crypto");
const { text, num } = require("./values.cjs");

// Text on the map (FG's text layers, Foundry's drawing text): a label, a
// number from the numbering tool, or a pin linked to a record. size is in
// squares (FG's units). group: the layer group (folder) it is in.
const FONTS = ["Bebas Neue", "Cinzel", "Georgia", "Signika", "Arial", "Courier New"];
const ANCHORS = ["center", "top", "bottom", "left", "right"];
function cleanLabel(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = num(raw.x, NaN);
  const y = num(raw.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const words = text(raw.text, "").slice(0, 200);
  if (!words) return null;
  const color = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : fallback);
  return {
    id: text(raw.id, "").slice(0, 40) || `t-${crypto.randomBytes(5).toString("hex")}`,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    text: words,
    font: FONTS.includes(raw.font) ? raw.font : "Bebas Neue",
    size: Math.min(20, Math.max(0.05, num(raw.size, 1))),
    color: color(raw.color, "#ffffff"),
    rotation: ((num(raw.rotation, 0) % 360) + 360) % 360,
    anchor: ANCHORS.includes(raw.anchor) ? raw.anchor : "center",
    outline: { width: Math.min(10, Math.max(0, num(raw.outline?.width, 2))), color: color(raw.outline?.color, "#000000") },
    shadow: { offset: Math.min(10, Math.max(0, num(raw.shadow?.offset, 0))), blur: Math.min(10, Math.max(0, num(raw.shadow?.blur, 0))), color: color(raw.shadow?.color, "#000000") },
    hidden: Boolean(raw.hidden),
    group: text(raw.group, "").slice(0, 40),
    number: Number.isFinite(Number(raw.number)) && raw.number !== null && raw.number !== "" ? Math.round(Number(raw.number)) : null,
    icon: ["pin", "trap", "door", "chest", ""].includes(raw.icon) ? raw.icon : "",
    // Dark where the map is dark (FG's text with lighting on), else always readable.
    lit: Boolean(raw.lit),
    // A pin (a link, or the pin icon) is the GM's alone unless the GM makes it public.
    public: Boolean(raw.public),
    link: raw.link && typeof raw.link === "object" && raw.link.id ? { kind: text(raw.link.kind, "record").slice(0, 20), id: text(raw.link.id, "").slice(0, 160) } : null,
  };
}
// A layer group (FG's layer folder): what is in it is shown or not, seen by
// players or not, locked or not, all at once.
function cleanGroup(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = text(raw.name, "").slice(0, 40);
  if (!name) return null;
  return { name, shown: raw.shown !== false, players: raw.players !== false, locked: Boolean(raw.locked), nextNumber: Math.max(1, Math.round(num(raw.nextNumber, 1))), prefix: text(raw.prefix, "").slice(0, 6) };
}

const MAX_DRAWINGS = 400;
const MAX_PLAYER_DRAWINGS = 60;

module.exports = { cleanLabel, cleanGroup, MAX_DRAWINGS, MAX_PLAYER_DRAWINGS };
