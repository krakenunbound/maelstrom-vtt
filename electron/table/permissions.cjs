// Player permission gates, pause holds, dice tag helpers, and container-safe character editing.
const characters = require("../characters.cjs");
const { editCharacter: sheetEdit } = require("../siege.cjs");
const { packingLoop } = require("../../shared/bookkeeping/bookkeeping.mjs");
const worldbuilding = require("../worldbuilding.cjs");

// What a player may not do while the GM has paused the game: move or change tokens, open doors, roll, finish a character wizard or improve a character.
const PAUSE_HOLDS = new Set([
  "token-place", "token-move", "token-remove", "token-update", "token-undo",
  "door", "roll", "siege-check", "ct", "template", "effects",
  "cairn", "fate", "ironsworn", "forged",
  "party-group", "party-prompt-roll", "party-stash",
  "starship", "bookkeeping", "rest", "pack-action", "build-character", "level-up",
]);

// What a player may do with raw record changes (the GM and the agent may do
// anything). Rules records change only through their sheet's own edits, which
// allow a list of fields and work every number out again: a player's raw
// change to a character may set its pictures, dice, spent slots and its
// words (notes, appearance...), never a number the rules read, and a new
// character starts blank. Notes are the player's own.
const PLAYER_CHARACTER_PATHS = [
  /^portrait$/,
  /^token$/,
  /^dice(\..+)?$/,
  /^slots\.[^.]+\.used$/,
  /^(notes|appearance|playername|gender|age|height|weight|alignment|personality|ideals|bonds|flaws|backstory)$/,
];

// A sheet's change, refused when it packs a container inside itself or inside what it holds.
function editCharacter(table, record, changes, seat) {
  const loop = packingLoop(record?.data, changes);
  if (loop) return Promise.reject(new Error(`The ${loop} cannot go inside itself or inside what it holds.`));
  // A Worldbuilding character's sheet has no rules: its own host takes the edit as typed.
  if (worldbuilding.isWb(record)) return worldbuilding.editWb(table, record, changes, seat);
  return sheetEdit(table, record, changes, seat);
}

// Advantage or disadvantage from the modifier box's ADV or DIS chip tags the roll's label as the rules'
// own do (after its name, before [AC ...], [DC ...] or -> [at ...]); both at once cancel.
function edgeTagged(result, label) {
  const said = String(label ?? "");
  const chip = (id) => Array.isArray(result?.mods) && result.mods.some((mod) => mod.key === id);
  const edge = chip("adv") === chip("dis") ? "" : chip("adv") ? "[ADVANTAGE]" : "[DISADVANTAGE]";
  if (!edge || said.includes(edge)) return label;
  const at = said.search(/ \[(AC|DC) | -> /);
  return at < 0 ? `${said.trim()} ${edge}`.trim() : `${said.slice(0, at)} ${edge}${said.slice(at)}`;
}

function leafPaths(value, prefix = "") {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [prefix];
  const keys = Object.keys(value);
  if (keys.length === 0) return [prefix];
  return keys.flatMap((key) => leafPaths(value[key], prefix ? `${prefix}.${key}` : key));
}

function checkPlayerArtRefs(data, canUseArt, { campaignOnly = false } = {}) {
  if (!data || typeof data !== "object" || typeof canUseArt !== "function") return;
  for (const key of ["portrait", "token", "picture"]) {
    const val = data[key];
    if (typeof val !== "string" || !val.trim()) continue;
    const trimmed = val.trim();
    if (campaignOnly && !trimmed.startsWith("@campaign/")) continue;
    if (!canUseArt(trimmed)) throw new Error("You cannot use art from a GM-only book or unshared campaign folder.");
  }
}

function playerOp(msg, records, ruleset = "", table, { canUseArt = null } = {}) {
  if (msg.op === "create") {
    const type = String(msg.input?.type ?? "");
    if (type === "note") {
      checkPlayerArtRefs(msg.input?.data, canUseArt, { campaignOnly: true });
      return;
    }
    if (type !== "character") throw new Error("Players can make notes and characters only.");
    if (msg.blank === true) return; // createBlank supplies all fields except the name.
    msg.input = { type: "character", name: msg.input?.name, visibility: msg.input?.visibility === "all" ? "all" : "owner", data: characters.blank(ruleset, table) };
    return;
  }
  if (msg.op !== "update") return;
  const before = records.get(String(msg.id ?? ""));
  if (!before) return;
  if (before.type === "note") {
    checkPlayerArtRefs(msg.patch?.data, canUseArt, { campaignOnly: true });
    return;
  }
  if (msg.replace === true) throw new Error("Change your character on its sheet.");
  // Identifying an item is the GM's (FG's Identified toggle), wherever the item is.
  if (msg.patch?.data !== undefined && leafPaths(msg.patch.data).some((p) => /(^|\.)(isidentified|nonid_name|nonid_notes)$/.test(p))) throw new Error("Only the GM identifies an item.");
  if (before.type !== "character") return;
  const data = msg.patch?.data;
  const paths = data === undefined ? [] : leafPaths(data);
  if (paths.some((p) => !PLAYER_CHARACTER_PATHS.some((pattern) => pattern.test(p)))) throw new Error("Change your character on its sheet.");
  checkPlayerArtRefs(data, canUseArt);
}

module.exports = { PAUSE_HOLDS, editCharacter, edgeTagged, playerOp };
