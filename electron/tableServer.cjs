const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const { settingCalendar } = require("../shared/calendars.mjs");
const { WebSocketServer } = require("ws");
const { createRecordStore, canSee, viewFor, hideNames, RESERVED_NAMES } = require("./records.cjs");
// The players' view of the party sheet and the records (records.cjs viewFor).
const PLAYER_VIEW = { role: "player", name: "" };
const { withArt } = require("./characterArt.cjs");
const { soundFor, cleanTriggers, impactFor } = require("./soundTriggers.cjs");
const { defaultTriggers, mendTriggers, energyTriggers, spellTriggers, TRIGGERS_VERSION } = require("./soundCatalog.cjs");
const { createDice } = require("./dice.cjs");
const { createModifiers, kindOf: modifierKind, run: modifierScope } = require("./modifiers.cjs");
const { siege, siegeLibrary, siegeCheck, levelUp, changeClass, dropOnCharacter, editCharacter: sheetEdit, importCharacter } = require("./siege.cjs");
const { packingLoop } = require("../shared/bookkeeping/bookkeeping.mjs");
const worldbuilding = require("./worldbuilding.cjs");
const dnd5e = require("./dnd5e.cjs");
// A sheet's change, refused when it packs a container inside itself or inside what it holds.
function editCharacter(table, record, changes, seat) {
  const loop = packingLoop(record?.data, changes);
  if (loop) return Promise.reject(new Error(`The ${loop} cannot go inside itself or inside what it holds.`));
  // A Worldbuilding character's sheet has no rules: its own host takes the edit as typed.
  if (worldbuilding.isWb(record)) return worldbuilding.editWb(table, record, changes, seat);
  return sheetEdit(table, record, changes, seat);
}
const { createMapState, playerColor } = require("./mapState.cjs");
const { createPrefsStore } = require("./prefs.cjs");
const { createTheaterStore } = require("./theater.cjs");
const { cleanCombatVfxOptions, vfxForChat, vfxForTemplate, vfxForSeat } = require("./combatVfx.cjs");
const party = require("./party.cjs");
const { createCombat } = require("./combat.cjs");
const { modulePicture, importModule, prepareModule } = require("./importers/fgModule.cjs");
const { fitsRuleset } = require("./books.cjs");
const { isCampaignArt } = require("./campaignAssets.cjs");
const languages = require("../shared/text/languages.mjs");
const doorKinds = require("../shared/map/doors.mjs");

const MAX_CLIENTS = 16;
// What a player may not do while the GM has paused the game: move or change tokens, open doors, roll, finish a character wizard or improve a character.
const PAUSE_HOLDS = new Set(["token-place", "token-move", "token-update", "token-remove", "token-undo", "door", "roll", "siege-check", "ct", "template", "effects", "cairn", "fate", "ironsworn", "forged", "party-group", "party-prompt-roll", "party-stash", "starship", "bookkeeping", "rest", "build-character", "level-up"]);


// What a player may do with raw record changes (the GM and the agent may do
// anything). Rules records change only through their sheet's own edits, which
// allow a list of fields and work every number out again: a player's raw
// change to a character may set its pictures, dice, spent slots and its
// words (notes, appearance...), never a number the rules read, and a new
// character starts blank. Notes are the player's own.
const PLAYER_CHARACTER_PATHS = [/^portrait$/, /^token$/, /^dice(\..+)?$/, /^slots\.[^.]+\.used$/, /^(notes|appearance|playername|gender|age|height|weight|alignment|personality|ideals|bonds|flaws|backstory)$/];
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
function playerOp(msg, records, ruleset = "") {
  if (msg.op === "create") {
    const type = String(msg.input?.type ?? "");
    if (type === "note") return;
    if (type !== "character") throw new Error("Players can make notes and characters only.");
    // Worldbuilding's blank is its own system-free sheet.
    if (worldbuilding.isWbRuleset(ruleset)) {
      msg.input = { type: "character", name: msg.input?.name, visibility: msg.input?.visibility === "all" ? "all" : "owner", data: worldbuilding.blank() };
      return;
    }
    // D&D 5E / Descending Darkness blank sheet: ready to fill by hand or drop race/class/gear/spells onto.
    if (dnd5e.isD20Ruleset(ruleset)) {
      msg.input = { type: "character", name: msg.input?.name, visibility: msg.input?.visibility === "all" ? "all" : "owner", data: dnd5e.blank(ruleset) };
      return;
    }
    const attributes = Object.fromEntries(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].map((stat) => [stat, { score: 10, prime: 0 }]));
    msg.input = { type: "character", name: msg.input?.name, visibility: msg.input?.visibility === "all" ? "all" : "owner", data: { attributes, level: 0, hp: { total: 0, wounds: 0 } } };
    return;
  }
  if (msg.op !== "update") return;
  const before = records.get(String(msg.id ?? ""));
  if (!before || before.type === "note") return;
  if (msg.replace === true) throw new Error("Change your character on its sheet.");
  // Identifying an item is the GM's (FG's Identified toggle), wherever the item is.
  if (msg.patch?.data !== undefined && leafPaths(msg.patch.data).some((path) => /(^|\.)(isidentified|nonid_name|nonid_notes)$/.test(path))) throw new Error("Only the GM identifies an item.");
  if (before.type !== "character") return;
  const data = msg.patch?.data;
  const paths = data === undefined ? [] : leafPaths(data);
  if (paths.some((path) => !PLAYER_CHARACTER_PATHS.some((pattern) => pattern.test(path)))) throw new Error("Change your character on its sheet.");
}

function eachAddress() {
  const v4 = [];
  const v6 = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.internal) continue;
      const family = entry.family;
      if (family === "IPv4" || family === 4) v4.push(entry.address);
      if (family === "IPv6" || family === 6) v6.push(String(entry.address).split("%")[0]);
    }
  }
  return { v4, v6 };
}

function lanAddresses() {
  return eachAddress().v4;
}

function isLoopback(address) {
  const raw = String(address || "").toLowerCase();
  const ip = raw.startsWith("::ffff:") ? raw.slice(7) : raw;
  return ip === "127.0.0.1" || ip === "::1";
}

function decideRole(remoteAddress, hostToken, offeredToken, dmAlreadySeated) {
  if (dmAlreadySeated) return "player";
  if (typeof offeredToken !== "string" || offeredToken.length === 0 || offeredToken !== hostToken) return "player";
  if (!isLoopback(remoteAddress)) return "player";
  return "dm";
}

function sameSecret(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Only strings and numbers are read from a message: anything else (an object a client crafted) is the fallback.
function text(value, fallback) {
  const raw = typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : "";
  const clean = raw.replace(/[\u0000-\u001f]/g, "").trim();
  return clean || fallback;
}

function num(value, fallback) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function sanitizeScene(input) {
  if (!input || typeof input !== "object") return null;
  const width = num(input.width, 0);
  const height = num(input.height, 0);
  if (width <= 0 || height <= 0 || width > 100000 || height > 100000) return null;
  const grid = input.grid && typeof input.grid === "object" ? input.grid : {};
  const lights = [];
  for (const [index, light] of (Array.isArray(input.lights) ? input.lights : []).entries()) {
    // Foundry's hidden lights are switched off; the GM can turn them on.
    if (!light || typeof light !== "object") continue;
    if (lights.length >= 500) break;
    lights.push({
      id: text(light.id, `light-${index}`).slice(0, 80),
      x: num(light.x, 0),
      y: num(light.y, 0),
      brightPx: Math.max(0, num(light.brightPx, 0)),
      dimPx: Math.max(0, num(light.dimPx, 0)),
      bright: num(light.bright, 0),
      dim: num(light.dim, 0),
      units: text(light.units, "ft").slice(0, 12),
      color: text(light.color, "#ffb347").slice(0, 32),
      hidden: Boolean(light.hidden),
      // Its animation (a Foundry module's: torch, pulse, wave, fog, ghost, twinkle, chroma...), how fast (0..1).
      ...(typeof light.animation === "string" && /^[a-z]{1,20}$/.test(light.animation) ? { animation: light.animation, speed: Math.min(1, Math.max(0, num(light.speed, 0.5))) } : {}),
    });
  }
  const tokens = [];
  for (const [index, token] of (Array.isArray(input.tokens) ? input.tokens : []).entries()) {
    if (!token || typeof token !== "object") continue;
    if (tokens.length >= 300) break;
    tokens.push({
      id: text(token.id, `token-${index}`).slice(0, 80),
      name: text(token.name, "Creature").slice(0, 48),
      x: num(token.x, 0),
      y: num(token.y, 0),
      width: Math.max(1, num(token.width, 100)),
      height: Math.max(1, num(token.height, 100)),
      disposition: num(token.disposition, 0),
      hidden: Boolean(token.hidden) || Number(token.disposition) === -2,
    });
  }
  // Walls stay on the host: players are sent what they can see, never the walls.
  const walls = [];
  for (const [index, wall] of (Array.isArray(input.walls) ? input.walls : []).entries()) {
    if (!wall || typeof wall !== "object") continue;
    if (walls.length >= 5000) break;
    const coords = [wall.x1, wall.y1, wall.x2, wall.y2].map((value) => num(value, NaN));
    if (coords.some((value) => !Number.isFinite(value))) continue;
    walls.push({
      id: text(wall.id, `wall-${index}`).slice(0, 80),
      x1: coords[0],
      y1: coords[1],
      x2: coords[2],
      y2: coords[3],
      sight: num(wall.sight, 20),
      move: num(wall.move, 20),
      door: num(wall.door, 0),
      ds: num(wall.ds, 0),
      dir: num(wall.dir, 0),
      light: num(wall.light, 20),
      threshold: num(wall.threshold, 0) > 0 ? num(wall.threshold, 0) : null,
      // What the door is made of, where the map says (a Foundry wall's door sound: sceneObjects.ts readWalls).
      ...(doorKinds.cleanDoorKind(wall.doorKind) ? { doorKind: doorKinds.cleanDoorKind(wall.doorKind) } : {}),
      ...(doorKinds.cleanDoorSounds(wall.doorSounds) ? { doorSounds: doorKinds.cleanDoorSounds(wall.doorSounds) } : {}),
    });
  }
  // A bundle's regions (traps, difficult terrain, teleports): the host keeps them (mapState.cjs), never a player.
  const regions = (Array.isArray(input.regions) ? input.regions : [])
    .filter((region) => region && typeof region === "object")
    .slice(0, 300)
    .map((region, index) => ({
      id: text(region.id, `region-${index}`).slice(0, 60),
      name: text(region.name, "Region").slice(0, 120),
      trap: Boolean(region.trap),
      kind: ["trap", "pit", "difficult", "teleport"].includes(region.kind) ? region.kind : null,
      note: typeof region.note === "string" ? region.note.slice(0, 4000) : "",
      cost: num(region.cost, 2),
      // A teleport's destination (stairs to another floor's map): a scene and a point.
      ...(region.to && typeof region.to === "object" && typeof region.to.sceneId === "string" ? { to: { sceneId: text(region.to.sceneId, "").slice(0, 80), x: num(region.to.x, 0), y: num(region.to.y, 0) } } : {}),
      polygons: (Array.isArray(region.polygons) ? region.polygons : []).filter((points) => Array.isArray(points) && points.length >= 6 && points.length <= 2000).slice(0, 20).map((points) => points.map((value) => num(value, 0))),
    }));
  return {
    id: text(input.id, "scene").slice(0, 80),
    name: text(input.name, "Scene").slice(0, 80),
    regions,
    width,
    height,
    padding: Math.min(2, Math.max(0, num(input.padding, 0))),
    backgroundColor: text(input.backgroundColor, "#000000").slice(0, 32),
    grid: {
      size: Math.max(1, num(grid.size, 100)),
      type: num(grid.type, 1),
      color: text(grid.color, "#000000").slice(0, 20),
      alpha: Math.min(1, Math.max(0, num(grid.alpha, 0.2))),
      distance: Math.max(0, num(grid.distance, 5)),
      units: text(grid.units, "ft").slice(0, 12),
    },
    offsetX: num(input.offsetX, 0),
    offsetY: num(input.offsetY, 0),
    scaleX: num(input.scaleX, 1) || 1,
    scaleY: num(input.scaleY, 1) || 1,
    anchorX: Math.min(1, Math.max(0, num(input.anchorX, 0))),
    anchorY: Math.min(1, Math.max(0, num(input.anchorY, 0))),
    fit: ["fill", "contain", "cover", "width", "height"].includes(input.fit) ? input.fit : "fill",
    lights,
    tokens,
    walls,
    darkness: Math.min(1, Math.max(0, num(input.darkness, 0))),
    // A map's own switches (FG's): movement locked when it opens, players may not draw, the GM's vision preview.
    tokenLock: input.tokenLock === true,
    playerDrawing: input.playerDrawing !== false,
    previewVision: input.previewVision === true,
    // FG's ambient light: its colour (a tint), how dark it leaves the map, the areas it falls in (none: everywhere).
    ambient:
      input.ambient && typeof input.ambient === "object"
        ? {
            color: /^#[0-9a-f]{6}$/i.test(String(input.ambient.color ?? "")) ? String(input.ambient.color) : null,
            darkness: Math.min(1, Math.max(0, num(input.ambient.darkness, 0))),
            areas: (Array.isArray(input.ambient.areas) ? input.ambient.areas : []).filter((points) => Array.isArray(points) && points.length >= 6 && points.length <= 4000).slice(0, 50).map((points) => points.map((value) => num(value, 0))),
          }
        : null,
  };
}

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

// The table's own options. towerReveal: a roll in the dice tower is shown to
// whoever rolled it too (FG shows it to the GM only). decal: the picture on
// the table's background, as FG's Background Decal: "kraken" (the emblem),
// "" (none) or a decal id (decals.cjs). wallpaper: the tiles behind the
// desktop, as FG's desktop theme: "" (plain) or a wallpaper id.
// The GM's chat picture (the Kraken GM Icon extension's): "" for the name alone.
const GM_ICON = "kraken/01 The Kraken.png";
// The dice tower's looks drawn by Kraken (src/ui/TowerArt.tsx); any other
// towerStyle is a picture from the GM's towers folder (assets/towers).
const TOWER_STYLES = ["stone", "oak", "obsidian", "frost", "brass", "bone"];

function cleanDeathMarkerOptions(value) {
  const { MARKER_SETS } = require("../shared/map/deathMarkers.mjs");
  const raw = value && typeof value === "object" ? value : {};
  const sets = new Set(MARKER_SETS.map((set) => set.id));
  const byType = {};
  for (const [type, set] of Object.entries(raw.byType && typeof raw.byType === "object" ? raw.byType : {}).slice(0, 60)) {
    if (set === "" || sets.has(set)) byType[String(type).toLowerCase().slice(0, 40)] = set;
  }
  return { on: raw.on !== false, default: sets.has(raw.default) ? raw.default : "blood-red", byType };
}

function savedOptions(value) {
  const options = value && typeof value === "object" ? value : {};
  const id = (text, fallback) => (typeof text === "string" && text.length <= 400 ? text : fallback);
  return {
    // The GM has paused the game (Foundry's pause): players see a veil, and their moves and rolls wait.
    paused: Boolean(options.paused),
    towerReveal: Boolean(options.towerReveal),
    // The dice tower on the table, apart from the chat (the GM's choice, for every seat); else docked in the chat's tray.
    towerExternal: Boolean(options.towerExternal),
    // How the tower looks, for every seat: one of TOWER_STYLES, or a tower picture's id.
    towerStyle: id(options.towerStyle, "stone") || "stone",
    // Size multiplier for the tabletop dice tower (0.5x to 2.5x).
    towerScale: (() => {
      const s = Number(options.towerScale);
      return Number.isFinite(s) ? Math.min(2.5, Math.max(0.5, Math.round(s * 20) / 20)) : 1;
    })(),
    // Death markers (FG's): on, and the set for each creature type ("" is the default's).
    deathMarkers: cleanDeathMarkerOptions(options.deathMarkers),
    // The message of the day (FG's): what a player sees when they join: words, and links (a map, an NPC, a page).
    motd: options.motd && typeof options.motd === "object" ? { text: id(options.motd.text, "").slice(0, 8000), links: Array.isArray(options.motd.links) ? options.motd.links.filter((link) => link && typeof link === "object").slice(0, 40) : [] } : { text: "", links: [] },
    decal: id(options.decal, "kraken"),
    // FG's DECALPOS: a decal picture in the middle (center), covering the table (fill), or as large as fits (fit).
    decalFit: ["fill", "fit"].includes(options.decalFit) ? options.decalFit : "center",
    // FG's CLSH: the characters along the top: everyone's, or only those whose players are at the table.
    partyShown: options.partyShown === "active" ? "active" : "all",
    // FG's record list groups (the GM's own categories): the groups of each list, and the group each record is in.
    ...(options.groupNames && typeof options.groupNames === "object" && !Array.isArray(options.groupNames)
      ? { groupNames: Object.fromEntries(Object.entries(options.groupNames).filter(([list, names]) => /^[a-z_]{1,40}$/.test(list) && Array.isArray(names)).slice(0, 60).map(([list, names]) => [list, [...new Set(names.map((name) => String(name ?? "").trim().slice(0, 40)).filter(Boolean))].slice(0, 60)])) }
      : {}),
    ...(options.recordGroups && typeof options.recordGroups === "object" && !Array.isArray(options.recordGroups)
      ? { recordGroups: Object.fromEntries(Object.entries(options.recordGroups).filter(([id, name]) => id.length <= 120 && typeof name === "string" && name.trim()).slice(0, 5000).map(([id, name]) => [id, name.trim().slice(0, 40)])) }
      : {}),
    // FG's PSMN and PSIN: players see the party's members in full on the party sheet, and what everyone carries
    // (on unless the GM turns them off; off, players are sent names and portraits only, and no inventory).
    ...(options.partyDetails === false ? { partyDetails: false } : {}),
    ...(options.partyCarried === false ? { partyCarried: false } : {}),
    // FG's TPTY: players see through every player's token and may move them all (off by default).
    ...(options.partyVision ? { partyVision: true } : {}),
    wallpaper: id(options.wallpaper, ""),
    // How the wallpaper meets the screen, as Windows': fill (cover), fit, stretch, tile (the default), center.
    wallpaperFit: ["fill", "fit", "stretch", "tile", "center"].includes(options.wallpaperFit) ? options.wallpaperFit : "tile",
    gmIcon: id(options.gmIcon, GM_ICON),
    // Sounds for the GM's hidden rolls, as Kraken's Syrinscape extension:
    // "off" none, "combat" attacks, damage, healing and initiative only, "all".
    soundHidden: ["off", "combat", "all"].includes(options.soundHidden) ? options.soundHidden : "combat",
    // When a creature's targets clear: never (FG), after its spell or attack, or at the end of its turn.
    clearTargets: ["never", "action", "turn"].includes(options.clearTargets) ? options.clearTargets : "never",
    // FG's Remove on miss (RMMT): off, on, or multi (FG's default: only when an attack had several targets).
    removeOnMiss: ["off", "on", "multi"].includes(options.removeOnMiss) ? options.removeOnMiss : "multi",
    // FG's Token: Fog of war (TFOW, "pc"): what the players' tokens have seen stays dim on the map; off, only what they
    // see now (nothing remembered).
    tokenFog: options.tokenFog === "off" ? "off" : "pc",
    // FG's dice by type: damage dice in their damage type's colours, a creature's in its type's (on by default).
    typedDice: options.typedDice !== false,
    // Conditions and effects on tokens: animated, icons only, or not drawn (every seat).
    tokenEffects: ["full", "icons", "off"].includes(options.tokenEffects) ? options.tokenEffects : "full",
    // Automated combat & spell VFX on the battle map: OFF by default (classic tabletop first).
    // GM chooses Off / All / Custom categories + intensity; players can still override or auto-disable locally.
    combatVfx: cleanCombatVfxOptions(options.combatVfx),
    // What players may put on their own characters from the Effects list: nothing, lights, lights and conditions, or everything.
    playerEffects: ["none", "lights", "conditions", "all"].includes(options.playerEffects) ? options.playerEffects : "conditions",
    // On whom: their own character only, or any player's character (party, the default); never the GM's creatures.
    playerEffectsOn: options.playerEffectsOn === "self" ? "self" : "party",
    // Damage and healing land as the roll does (FG), or wait on the chat card's buttons (Foundry).
    autoApply: options.autoApply !== false,
    // The same sound again only after this many seconds.
    soundRepeat: Math.min(30, Math.max(0, Number.isFinite(Number(options.soundRepeat)) ? Number(options.soundRepeat) : 1)),
    // How long landed dice lie on the table before they fade, in seconds (the GM's choice, for every seat).
    diceHold: Math.round(Math.min(60, Math.max(0.5, Number.isFinite(Number(options.diceHold)) ? Number(options.diceHold) : 2.6)) * 10) / 10,
    wizard35: wizard35Options(options.wizard35),
    // The AD&D 2E character wizard's options (the FG extension's Options): ability
    // rolls once only, the PHB methods (I to VI) players may use, gold above 1st level.
    wizard2e: wizard2eOptions(options.wizard2e),
    // Castles & Crusades, D&D 5E, and Basic Fantasy character wizard GM controls:
    // which ability generation methods players are allowed to use, plus one-roll lock.
    wizardCc: wizardCcOptions(options.wizardCc),
    wizard5e: wizard5eOptions(options.wizard5e),
    wizardBf: wizardBfOptions(options.wizardBf),
    // Experience award mode: "bank" keeps earned encounter/quest XP in the Party Sheet to distribute later;
    // "immediate" awards earned XP to the party right away. Custom RP/idea awards always wait for explicit GM action.
    xpMode: options.xpMode === "immediate" ? "immediate" : "bank",
    // How a diagonal square counts when measuring (FG's HRDD): "1" every square
    // one, "1.5" the 5-10-5 count, "raw" a straight line. A scene may set its own.
    diagonal: ["1", "1.5", "raw"].includes(String(options.diagonal)) ? String(options.diagonal) : "1",
    // FG's token options, what players see on tokens: the health of the GM's
    // creatures and of the characters (bar, bar on hover, dot, dot on hover,
    // off) and names (off, on hover, always). Players are never sent what is off.
    healthNpc: HEALTH_SHOWS.includes(options.healthNpc) ? options.healthNpc : "dot",
    healthPc: HEALTH_SHOWS.includes(options.healthPc) ? options.healthPc : "dot",
    names: ["off", "hover", "always"].includes(options.names) ? options.names : "hover",
    // FG's TGMH: what the GM sees of health on tokens (dot by default).
    healthGm: ["bar", "barhover", "dot", "dothover", "off"].includes(options.healthGm) ? options.healthGm : "dot",
    // FG's TGME, TNPCE, TPCE: effects on tokens for the GM, and for players on the GM's creatures and on the
    // characters: icons, icons on hover, a mark (one sign with the count), a mark on hover, or off.
    effectsGm: EFFECT_SHOWS.includes(options.effectsGm) ? options.effectsGm : "on",
    effectsNpc: EFFECT_SHOWS.includes(options.effectsNpc) ? options.effectsNpc : "on",
    effectsPc: EFFECT_SHOWS.includes(options.effectsPc) ? options.effectsPc : "on",
    // FG's TFAC (the facing arrow on tokens), TASG (a token's picture fills 80% of its squares, or all of them)
    // and INITIND (the mark on the token whose turn it is: a glow, a turning ring, or none).
    ...(options.facingIndicator === false ? { facingIndicator: false } : {}),
    tokenFill: String(options.tokenFill) === "100" ? "100" : "80",
    initIndicator: ["glow", "ring", "off"].includes(options.initIndicator) ? options.initIndicator : "glow",
    // The tokens' frame on every screen: a circle (a rounded rectangle when not square), a square, a hexagon, or
    // none (the picture as it is; a token without a picture keeps its disc).
    tokenShape: ["circle", "square", "hex", "none"].includes(options.tokenShape) ? options.tokenShape : "circle",
    // Bookkeeping (electron/bookkeeping.cjs), each part the GM may switch off for a relaxed table:
    // ammunition, consumables, rations and water, light from the pack, encumbrance; and the 5E
    // variant encumbrance (off unless chosen).
    bookkeeping: bookkeepingOptions(options.bookkeeping),
    // The combat tracker's options (FG's combat options): initiative each (every creature its own
    // roll) or by kind (one roll per kind of creature, its copies sharing it); who is skipped
    // (enemies: dead and unconscious creatures, FG's default; all: characters too; off: no one);
    // NPC numbering (append: the same name numbered, random: a random number, off).
    initGroup: ["kind", "sides"].includes(options.initGroup) ? options.initGroup : "each",
    // FG's house rule (everyone rolls initiative again each round) and "stop at round start" (a new
    // round waits for the GM's next click).
    ...(options.initEachRound ? { initEachRound: true } : {}),
    ...(options.roundStop ? { roundStop: true } : {}),
    // The party's portraits along the top in initiative order during a fight (the GM's choice).
    ...(options.partyByInitiative ? { partyByInitiative: true } : {}),
    // FG's NPC hit points (HRNH): listed (each game's own), roll, max.
    ...(["roll", "max"].includes(options.npcHp) ? { npcHp: options.npcHp } : {}),
    ...(["enemies", "all", "off"].includes(options.skipDead) ? { skipDead: options.skipDead } : {}),
    npcNumbering: ["append", "random", "off"].includes(options.npcNumbering) ? options.npcNumbering : "append",
    // FG's combat display options (CoreRPG): what players see on the tracker of allies' and enemies' health
    // (detailed: the hit points; status: the words; off) and of the turn order (on: everyone's initiative; friend:
    // the allies' alone; off: none, sorted by side and name); skip hidden creatures' turns; wound categories
    // (simple: Wounded, Heavy; detailed: Light, Moderate, Heavy, Critical); health colours (gradient, tiered); the
    // turn notice's effects (all, conditions, off).
    ctHealthPc: ["detailed", "status", "off"].includes(options.ctHealthPc) ? options.ctHealthPc : "detailed",
    ctHealthNpc: ["detailed", "status", "off"].includes(options.ctHealthNpc) ? options.ctHealthNpc : "status",
    turnOrder: ["on", "friend", "off"].includes(options.turnOrder) ? options.turnOrder : "on",
    ...(options.skipHidden ? { skipHidden: true } : {}),
    // The turn timer (off unless the GM sets it): the seconds each turn has, counted down on the tracker and the
    // active player's screen; at zero a chime and "Time", and the turn passes on only if turnTimerEnd is ticked too.
    ...(Number(options.turnTimer) >= 5 ? { turnTimer: Math.min(3600, Math.round(Number(options.turnTimer))) } : {}),
    ...(options.turnTimerEnd ? { turnTimerEnd: true } : {}),
    // Torch timer (Settings > Bookkeeping): real-time minutes a torch lasts (defaults to 60 min / 1 hour;
    // lanterns last 4x; set to 0 to disable). Starts automatically when someone lights a torch, tracks each lit flame
    // independently, consumes torches/oil from inventory, and extinguishes at zero. Pauses when the game is paused.
    ...(options.torchTimer === 0 ? { torchTimer: 0 } : Number(options.torchTimer) >= 1 ? { torchTimer: Math.min(480, Math.round(Number(options.torchTimer))) } : {}),
    woundCategories: options.woundCategories === "detailed" ? "detailed" : "simple",
    healthColors: options.healthColors === "tiered" ? "tiered" : "gradient",
    turnEffects: ["all", "conditions", "off"].includes(options.turnEffects) ? options.turnEffects : "conditions",
    // FG's chat options: the GM's rolls shown to players (REVL, on), results shown to players (SHRR: on, pc when an
    // ally is involved, pconly between allies alone, off), the GM sees players' whispers to each other (SHPW, off).
    ...(options.revealGmRolls === false ? { revealGmRolls: false } : {}),
    resultsToPlayers: ["on", "pc", "pconly", "off"].includes(options.resultsToPlayers) ? options.resultsToPlayers : "on",
    ...(options.gmSeesWhispers ? { gmSeesWhispers: true } : {}),
    // FG's Set GM voice to active CT (CTAV) and Limit rolls to chat window (DRMO).
    ...(options.gmVoiceActive ? { gmVoiceActive: true } : {}),
    ...(options.diceInChat ? { diceInChat: true } : {}),
    // Whether players may enter their own physical dice faces (off by default: GM opt-in).
    ...(options.allowPlayerManualDice ? { allowPlayerManualDice: true } : {}),
    // Which dice sit on the chat tray (Settings > Dice): absent = match this ruleset; "all" = full polyhedral set; string[] = GM's custom dice.
    ...(() => {
      const { cleanDiceTrayOption } = require("../shared/rulesets/diceTray.mjs");
      const tray = cleanDiceTrayOption(options.diceTray);
      return tray ? { diceTray: tray } : {};
    })(),
    // The game's house rules (its manifest's settings: 5E's auto death saves, fixed NPC damage...): key -> the
    // GM's choice; read through houseRule(), which holds them to the manifest's own choices.
    ...(options.rules && typeof options.rules === "object" && !Array.isArray(options.rules)
      ? { rules: Object.fromEntries(Object.entries(options.rules).filter(([key, value]) => /^[A-Za-z0-9_]{1,32}$/.test(key) && ["string", "boolean", "number"].includes(typeof value)).slice(0, 100).map(([key, value]) => [key, typeof value === "boolean" ? value : String(value).slice(0, 24)])) }
      : {}),
    // The GM's own chat languages (FG's Languages list), beside the game's and those its characters know.
    // The GM's theme for the whole table (Settings > Themes): "" (Maelstrom) or one of THEMES.
    // Explicitly preserve "" so choosing Maelstrom sticks across restarts instead of re-applying a ruleset default.
    ...(options.theme === "" || THEMES.includes(options.theme) ? { theme: options.theme } : {}),
    // Optional GM window border/corner ornament style ("" = theme default).
    ...(typeof options.frameStyle === "string" &&
    ["", "flourish", "celtic", "gothic", "scrollwork", "woodcut", "clasp", "rivets", "runic", "nautical", "artdeco", "hud", "clean"].includes(options.frameStyle)
      ? { frameStyle: options.frameStyle }
      : {}),
    // Optional GM custom palette overrides (Accent, Window Panel, Border, Text, Muted Text) & saved custom theme id.
    ...(options.themeColors && typeof options.themeColors === "object" && !Array.isArray(options.themeColors)
      ? (() => {
          const hex = (v) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toLowerCase() : "");
          const accent = hex(options.themeColors.accent);
          const panel = hex(options.themeColors.panel);
          const edge = hex(options.themeColors.edge);
          const text = hex(options.themeColors.text);
          const muted = hex(options.themeColors.muted);
          const out = {
            ...(accent ? { accent } : {}),
            ...(panel ? { panel } : {}),
            ...(edge ? { edge } : {}),
            ...(text ? { text } : {}),
            ...(muted ? { muted } : {}),
          };
          return Object.keys(out).length ? { themeColors: out } : {};
        })()
      : {}),
    ...(typeof options.customThemeId === "string" && options.customThemeId.trim() ? { customThemeId: options.customThemeId.trim().slice(0, 64) } : {}),
    // The GM's own modifiers (FG's Modifiers window): named numbers beside every seat's modifier box.
    ...(Array.isArray(options.modifierPresets) && options.modifierPresets.length ? { modifierPresets: options.modifierPresets.map((item) => ({ label: String(item?.label ?? "").trim().slice(0, 24), value: Math.max(-99, Math.min(99, Math.round(Number(item?.value) || 0))) })).filter((item) => item.label && item.value).slice(0, 16) } : {}),
    // The GM's own coins (FG's Currency list), in place of the game's on the party sheet and parcels.
    ...(Array.isArray(options.currencies) && options.currencies.length ? { currencies: [...new Set(options.currencies.map((name) => String(name ?? "").trim().slice(0, 16)).filter(Boolean))].slice(0, 12) } : {}),
    // FG's currency weight and value: a coin's weight (in the game's unit, each) and its value (in the first coin).
    ...(options.currencyInfo && typeof options.currencyInfo === "object" && Object.keys(options.currencyInfo).length
      ? {
          currencyInfo: Object.fromEntries(
            Object.entries(options.currencyInfo)
              .slice(0, 24)
              .map(([name, info]) => [String(name).trim().slice(0, 16), { ...(Number(info?.weight) >= 0 && Number(info?.weight) <= 100 && info?.weight !== "" && info?.weight !== null ? { weight: Number(info.weight) } : {}), ...(Number(info?.value) > 0 && Number(info?.value) <= 1e6 ? { value: Number(info.value) } : {}) }])
              .filter(([name, info]) => name && Object.keys(info).length),
          ),
        }
      : {}),
    ...(Array.isArray(options.languages) && options.languages.length ? { languages: [...new Set(options.languages.map((name) => String(name ?? "").trim().slice(0, 40)).filter(Boolean))].slice(0, 60) } : {}),
  };
}
const THEMES = ["abyss", "ember", "arcane", "iron", "parchment", "wizards-desk", "dungeon", "gothic", "modern-light", "pathfinder-chronicle"];
function bookkeepingOptions(value) {
  const raw = value && typeof value === "object" ? value : {};
  return { ammo: raw.ammo !== false, consumables: raw.consumables !== false, rations: raw.rations !== false, light: raw.light !== false, encumbrance: raw.encumbrance !== false, variant: raw.variant === true };
}
// numbers: the bar on tokens, and the hit points themselves in the tracker.
const HEALTH_SHOWS = ["bar", "barhover", "dot", "dothover", "numbers", "off"];
const EFFECT_SHOWS = ["on", "hover", "mark", "markhover", "off"];
function wizard2eOptions(value) {
  const raw = value && typeof value === "object" ? value : {};
  const methods = Array.isArray(raw.methods) ? [...new Set(raw.methods.map((n) => Math.round(Number(n))).filter((n) => n >= 1 && n <= 6))].sort() : [1, 2, 3, 4, 5, 6];
  return { rollLock: Boolean(raw.rollLock), methods, gold: ["phb", "perlevel", "xlevel"].includes(raw.gold) ? raw.gold : "phb" };
}

// The D&D 3.5E character wizard's options, as the GM's FG extension has them:
// the ability methods players may use (1 4d6 drop lowest arranged, 2 3d6 in
// order, 3 the standard array, 4 typed), rolled scores locked after the first
// roll, one 3d6 reroll of a score under 8, and the Vault of the Kraken's
// hand-me-down gear free in the shop.
function wizard35Options(value) {
  const w = value && typeof value === "object" ? value : {};
  const methods = Array.isArray(w.methods) ? [...new Set(w.methods.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 4))].sort() : [1, 2, 3, 4];
  return { methods: methods.length ? methods : [1], rollLock: Boolean(w.rollLock), lowReroll: Boolean(w.lowReroll), vault: Boolean(w.vault) };
}
const WIZARD_CC_METHODS = ["3d6order", "3d6", "4d6order", "4d6", "array", "pointbuy"];
function wizardCcOptions(value) {
  const w = value && typeof value === "object" ? value : {};
  const methods = Array.isArray(w.methods) ? WIZARD_CC_METHODS.filter((id) => w.methods.includes(id)) : [...WIZARD_CC_METHODS];
  return { methods: methods.length ? methods : ["3d6"], rollLock: Boolean(w.rollLock), maxHpFirstLevel: Boolean(w.maxHpFirstLevel) };
}
const WIZARD_5E_METHODS = ["Standard Array", "Point Buy", "Dice Roll", "Manual"];
function wizard5eOptions(value) {
  const w = value && typeof value === "object" ? value : {};
  const methods = Array.isArray(w.methods) ? WIZARD_5E_METHODS.filter((id) => w.methods.includes(id)) : [...WIZARD_5E_METHODS];
  return { methods: methods.length ? methods : ["Standard Array"], rollLock: Boolean(w.rollLock) };
}
const WIZARD_BF_METHODS = ["3d6order", "3d6", "4d6order", "4d6", "manual"];
function wizardBfOptions(value) {
  const w = value && typeof value === "object" ? value : {};
  const methods = Array.isArray(w.methods) ? WIZARD_BF_METHODS.filter((id) => w.methods.includes(id)) : [...WIZARD_BF_METHODS];
  return { methods: methods.length ? methods : ["3d6order"], rollLock: Boolean(w.rollLock), maxHpFirstLevel: Boolean(w.maxHpFirstLevel) };
}

// What a chat line is (FG's and Foundry's chat commands): said, an emote
// (/emote, /me), an action (/action), out of character (/ooc), the GM's story
// text (/story), a line with a mood (/mood); a whisper has `to`.
// The session's chat kept with the campaign (FG keeps the whole session); a joining seat gets the last JOIN_CHAT.
const MAX_CHAT = 2000;
const JOIN_CHAT = 300;
const CHAT_KINDS = new Set(["say", "emote", "action", "ooc", "story", "mood", "readaloud"]);

function savedChat(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((line) => line && typeof line === "object" && typeof line.text === "string")
    .slice(-MAX_CHAT)
    .map((line) => ({
      id: text(line.id, "").slice(0, 32),
      from: text(line.from, "Player").slice(0, 24),
      text: text(line.text, "").slice(0, line.kind === "readaloud" ? 6000 : 500),
      // Its sender's seat (a name, "@gm"): theirs again after a reload; a language and who understands it; a passage's title.
      ...(typeof line.sentBy === "string" ? { sentBy: line.sentBy.slice(0, 40) } : {}),
      ...(typeof line.lang === "string" ? { lang: line.lang.slice(0, 40) } : {}),
      ...(Array.isArray(line.understood) ? { understood: line.understood.filter((name) => typeof name === "string").slice(0, 200) } : {}),
      ...(typeof line.title === "string" ? { title: line.title.slice(0, 120) } : {}),
      at: num(line.at, 0),
      ...(line.roll && typeof line.roll === "object" ? { roll: line.roll } : {}),
      ...(line.secret ? { secret: true } : {}),
      ...(typeof line.shownTo === "string" ? { shownTo: line.shownTo.slice(0, 24) } : {}),
      // The players' own line (FG's turn notice to players): the GM has their own.
      ...(line.playersOnly ? { playersOnly: true } : {}),
      ...(line.gm ? { gm: true } : {}),
      ...(CHAT_KINDS.has(line.kind) ? { kind: line.kind } : {}),
      ...(Array.isArray(line.to) ? { to: line.to.filter((name) => typeof name === "string").slice(0, 12) } : {}),
      ...(line.self ? { self: true } : {}),
      ...(typeof line.mood === "string" ? { mood: line.mood.slice(0, 24) } : {}),
      ...(line.vote && typeof line.vote === "object" ? { vote: line.vote } : {}),
      ...(line.ready && typeof line.ready === "object" ? { ready: line.ready } : {}),
      ...(line.secret ? { secret: true } : {}),
      // A link on the line (a record, a picture, a page), a shared record's text, the speaker's record, a prompt to roll.
      ...(line.link && typeof line.link === "object" ? { link: line.link } : {}),
      ...(line.share && typeof line.share === "object" ? { share: line.share } : {}),
      ...(typeof line.recordId === "string" ? { recordId: line.recordId.slice(0, 160) } : {}),
      ...(line.prompt && typeof line.prompt === "object" ? { prompt: line.prompt } : {}),
    }))
    .filter((line) => line.text || line.roll);
}

// saved: { chat, map, records, dice } from an earlier session. map holds each
// scene's tokens and doors (mapState.cjs).
// onChange(kind) fires whenever something to save changes: kind is "records"
// for record changes and "table" for chat, the map and dice.
// The web client players open in a browser: the built app (dist/).
const WEB_ROOT = path.join(__dirname, "..", "dist");
const WEB_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// A file streamed to a seat; one that vanished or failed halfway ends that answer only.
// A picture or a video answered whole, or by the byte range the browser asks for (a looping animated token or map
// seeks back to its start). source: { bytes } in memory or { path, size } on disk.
function sendMedia(req, res, source, mime, cache) {
  const size = source.bytes ? source.bytes.length : source.size;
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start >= size || start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, { "Content-Type": mime, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" });
    if (source.bytes) res.end(source.bytes.subarray(start, end + 1));
    else streamFile(source.path, res, { start, end });
    return;
  }
  res.writeHead(200, { "Content-Type": mime, "Content-Length": size, "Accept-Ranges": "bytes", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" });
  if (source.bytes) res.end(source.bytes);
  else streamFile(source.path, res);
}
function streamFile(file, res, range) {
  const stream = fs.createReadStream(file, range);
  stream.on("error", () => res.destroy());
  res.on("close", () => {
    if (!res.writableEnded) stream.destroy();
  });
  stream.pipe(res);
}

function acceptsGzip(header) {
  if (typeof header !== "string" || !header) return false;
  for (const raw of header.split(",")) {
    const parts = raw.trim().toLowerCase().split(";");
    const name = parts[0]?.trim();
    if (name !== "gzip" && name !== "x-gzip") continue;
    let q = 1;
    for (let i = 1; i < parts.length; i += 1) {
      const m = /^q\s*=\s*([0-9.]+)$/.exec(parts[i].trim());
      if (m) q = Number(m[1]);
    }
    if (Number.isFinite(q) && q > 0) return true;
  }
  return false;
}

function serveWeb(req, url, res, root) {
  let wanted;
  try {
    wanted = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  } catch {
    return false;
  }
  const file = path.normalize(path.join(root, wanted));
  if (!file.startsWith(root + path.sep) && file !== path.join(root, "index.html")) return false;
  const ext = path.extname(file).toLowerCase();
  const compressible = ext === ".js" || ext === ".css";
  let bytes = null;
  let encoded = "";
  if (compressible && acceptsGzip(req?.headers?.["accept-encoding"])) {
    try {
      bytes = fs.readFileSync(`${file}.gz`);
      encoded = "gzip";
    } catch {
      bytes = null;
    }
  }
  if (!bytes) {
    try {
      bytes = fs.readFileSync(file);
    } catch {
      return false;
    }
  }
  const headers = {
    "Content-Type": WEB_TYPES[ext] ?? "application/octet-stream",
    "Content-Length": bytes.length,
    // Built assets carry a content hash in their names; the page itself does not.
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (compressible) headers.Vary = "Accept-Encoding";
  if (encoded) headers["Content-Encoding"] = encoded;
  res.writeHead(200, headers);
  if (req?.method === "HEAD") res.end();
  else res.end(bytes);
  return true;
}

// art: the GM's portraits and tokens (artLibrary.cjs), served to the table.
// decals, wallpapers: the background decals and desktop tiles the GM can
// choose from (decals.cjs).
// sounds: the GM's sounds (sounds.cjs): one-shots, effects, ambience and music.
// A seat's own portrait or token (/art/upload): the kinds the art library shows, each checked by its first bytes.
const UPLOAD_KINDS = {
  ".png": (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  ".jpg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ".jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ".gif": (b) => b.subarray(0, 4).toString("latin1") === "GIF8",
  ".webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  ".webm": (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
};
const UPLOAD_MAX = 25 * 1024 * 1024;
const UPLOAD_PER_SEAT = 200;

function createTableServer({ saved = {}, archive = null, onChange = () => undefined, webRoot = WEB_ROOT, art = null, decals = null, wallpapers = null, gmIcons = null, towers = null, dicePacks = null, tiles = null, sounds = null, books = null, ruleset = "", accounts = null, prefs: prefsStore = null, studioPicture = null, ownMaps = null, playerArt = null } = {}) {
  // Each person's own settings (prefs.cjs): their colour and dice. Kept by the app for every campaign; in memory without a file.
  const prefs = prefsStore ?? createPrefsStore(null, diceLook);
  const prefsKey = (client) => (client.role === "dm" ? "@gm" : client.name);
  let password = "";
  let hostToken = "";
  let relaySecret = "";
  let image = null;
  let imageVersion = 0;
  // Staged map pictures uploaded ahead of the matching "scene" WS commit so live artwork
  // never changes before the scene metadata, walls, and tokens switch atomically.
  const stagedImages = new Map();
  // A map's picture sent ahead (the GM's Preload for players): kept under its content's hash, so the address the
  // players fetch now is the one the map gives when it is shown, already in their browser's cache.
  let preloaded = null;
  const hashOf = (bytes) => crypto.createHash("sha1").update(bytes).digest("hex").slice(0, 16);
  const rememberStagedImage = (entry) => {
    stagedImages.set(entry.hash, entry);
    while (stagedImages.size > 4) {
      const oldest = stagedImages.keys().next().value;
      if (oldest === undefined) break;
      stagedImages.delete(oldest);
    }
  };
  let scene = null;
  // The table map the GM stopped sharing (FG's Share off): the players are sent no map while it is.
  // The maps held back from the players (Share off), each by its scene id (an older save kept one).
  const heldBack = new Set([...(Array.isArray(saved.heldBack) ? saved.heldBack : []), ...(typeof saved.hiddenSceneId === "string" ? [saved.hiddenSceneId] : [])].filter((id) => typeof id === "string").map((id) => id.slice(0, 80)).slice(0, 500));
  const holdBack = (id, on) => {
    if (on) heldBack.add(id);
    else heldBack.delete(id);
  };
  const sceneHiddenNow = () => Boolean(scene && heldBack.has(scene.id));
  // FG's share with chosen players: a map shared with some of them only (scene id -> their names); none: everyone.
  const sharedTo = new Map(Object.entries(saved.sharedTo && typeof saved.sharedTo === "object" ? saved.sharedTo : {}).filter(([, names]) => Array.isArray(names) && names.length).map(([id, names]) => [id, names.map((name) => String(name)).slice(0, 40)]));
  // Whether this seat is shown no map: held back from everyone, or shared with others alone.
  const hiddenFor = (client) => client.role !== "dm" && (sceneHiddenNow() || Boolean(scene && sharedTo.get(scene.id) && !sharedTo.get(scene.id).some((name) => String(name).toLowerCase() === String(client.name ?? "").toLowerCase())));
  const emptyView = () => ({ sceneId: null, tokens: [], doors: [], vision: null, sight: false, locked: false, darkness: 0, lights: [], seeing: [], sceneLights: [], drawings: [], labels: [], tiles: [], fx: [], groups: [] });
  const clients = new Map();
  // Players whose connection dropped, their seats kept for a reconnect (linger below), by name.
  const lingering = new Map();
  const tokenArt = new Map();
  const chat = savedChat(saved.chat);
  // Books (FG's Library): the modules that fit the campaign's ruleset; those
  // the GM has made active for this campaign (FG's Activation); of those, the
  // ones the players may read (shared); and the pictures and maps shown to
  // them (FG's shared images, a tab each).
  const ids = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === "string").slice(0, 300) : []);
  const shelf = {
    active: new Set(ids(saved.books?.active)),
    shared: new Set(ids(saved.books?.shared)),
    // Auto-loaded built-in guides the GM explicitly deactivated in this campaign.
    dismissed: new Set(ids(saved.books?.dismissed)),
    // The reader each active book's records were read with (fgModule's converterVersion): another reader reads them again.
    readWith: saved.books?.readWith && typeof saved.books.readWith === "object" ? Object.fromEntries(Object.entries(saved.books.readWith).filter(([, value]) => typeof value === "string").slice(0, 400)) : {},
    images: Array.isArray(saved.books?.images)
      ? saved.books.images.filter((item) => item && typeof item.book === "string" && typeof item.file === "string").slice(-40).map((item) => ({ id: text(item.id, "").slice(0, 40), book: item.book, file: item.file, name: text(item.name, "Picture").slice(0, 120), at: num(item.at, 0), ...(Array.isArray(item.to) && item.to.length ? { to: item.to.map((name) => text(name, "").slice(0, 24)).filter(Boolean).slice(0, 32) } : {}) }))
      : [],
  };
  // Sounds the GM keeps in the books, as FG's sound links in the story: a
  // sound bound to one of the book's own sound links, and sounds dropped in
  // between its paragraphs. By "<book>|<page>"; the GM's alone.
  const bookSounds = new Map(Object.entries(saved.bookSounds && typeof saved.bookSounds === "object" ? saved.bookSounds : {}).slice(0, 2000));
  const soundRef = (raw) => {
    const id = text(raw?.sound, "").slice(0, 300);
    const kind = ["oneshots", "sfx", "ambience", "music"].includes(raw?.kind) ? raw.kind : id.split("/")[0];
    if (!id || !["oneshots", "sfx", "ambience", "music"].includes(kind)) throw new Error("Which sound?");
    return { sound: id, kind, label: text(raw?.label, "").slice(0, 80) || id.split("/").pop() };
  };
  function setBookSound(change) {
    const key = `${text(change?.book, "").slice(0, 200)}|${text(change?.page, "").slice(0, 120)}`;
    const here = bookSounds.get(key) ?? { links: {}, blocks: [] };
    const action = change?.action;
    if (action === "bind") here.links = { ...here.links, [text(change.key, "").slice(0, 300)]: soundRef(change) };
    else if (action === "unbind") {
      const { [text(change.key, "")]: gone, ...rest } = here.links;
      here.links = rest;
    } else if (action === "add") {
      const block = Math.max(-1, Math.min(500, Math.round(num(change.block, -1))));
      here.blocks = [...here.blocks, { ...soundRef(change), block, id: crypto.randomBytes(5).toString("hex") }].slice(-60);
    } else if (action === "remove") here.blocks = here.blocks.filter((item) => item.id !== change.id);
    else throw new Error("bind, unbind, add or remove.");
    if (Object.keys(here.links).length === 0 && here.blocks.length === 0) bookSounds.delete(key);
    else bookSounds.set(key, here);
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "book-sounds", sounds: Object.fromEntries(bookSounds) });
    onChange("table");
    return here;
  }
  // A book's maps, pictures and records are opened only when it is active in
  // this campaign (FG: a module's content is there once it is loaded). The
  // book named by its id, name, title or file.
  function activeBookId(given) {
    const wanted = String(given ?? "").trim();
    if (!books || !wanted) return null;
    const direct = books.info(wanted);
    const found = direct ?? books.list().find((item) => books.file?.(item.id) === wanted || require("path").basename(String(books.file?.(item.id) ?? "")) === require("path").basename(wanted));
    return found && shelf.active.has(found.id) ? found.id : null;
  }
  function requireActiveBook(given) {
    // A table with no shelf (a test's bare server) has no active books to judge by.
    if (!books || activeBookId(given)) return;
    if (!String(given ?? "").trim()) throw new Error("Which book? Give the module's name (or a record path ending @ its book).");
    const named = books?.info(String(given ?? ""))?.title ?? String(given ?? "").split(/[\/]/).pop();
    throw new Error(`${named || "That book"} is not active in this campaign: make it active in Modules first.`);
  }
  // A record path's book (npc.goblin@C&C Monsters & Treasure).
  const bookOfPath = (fgPath) => String(fgPath ?? "").split("@").slice(1).join("@");
  // A picture shown to some of the players (to: their names) reaches only them.
  const seesImage = (client, item) => !client || client.role === "dm" || !Array.isArray(item.to) || item.to.some((name) => sameName(name, client.name));
  // A player learns only the books shared with them (never which adventure the GM has loaded).
  const shelfView = (client) => ({ active: !client || client.role === "dm" ? [...shelf.active] : [...shelf.active].filter((id) => shelf.shared.has(id)), shared: [...shelf.shared].filter((id) => shelf.active.has(id)), images: shelf.images.filter((item) => seesImage(client, item)) });
  const fits = (info) => Boolean(info) && fitsRuleset(info, ruleset);
  // Auto-load built-in documentation books (autoLoad: true) for every ruleset unless the GM deactivated them.
  if (books) {
    for (const item of books.list()) {
      if (!item.autoLoad || !fits(item) || shelf.dismissed.has(item.id)) continue;
      if (!shelf.active.has(item.id)) shelf.active.add(item.id);
      if (item.players && !shelf.shared.has(item.id)) shelf.shared.add(item.id);
    }
  }
  // The GM reads the campaign's active books; a player, those the GM opened to them.
  const canRead = (client, book) => (client.role === "dm" ? fits(books?.info(book)) && shelf.active.has(books?.info(book)?.id ?? book) : shelf.active.has(book) && shelf.shared.has(book));
  // A seat's shelf: the GM's, every module that fits (with whether it is
  // active and shared); a player's, the active books shared with them.
  const shelfFor = (client) =>
    (books ? books.list() : [])
      .filter((item) => fits(item) && (client.role === "dm" || canRead(client, item.id)))
      .map((item) => ({ ...item, active: shelf.active.has(item.id), shared: shelf.active.has(item.id) && shelf.shared.has(item.id) }));
  const canSeePicture = (client, book, file) => {
    // A picture named from another module ("<file>@<module>") needs that module shared too.
    if (shelf.images.some((item) => item.book === book && item.file === file && seesImage(client, item))) return true;
    // A picture that is a page of a story shared with this seat (the campaign's story records).
    if (client.role !== "dm" && records.list({ type: "story", seat: seatOf(client) }).some((story) => Array.isArray(story.data?.blocks) && story.data.blocks.some((block) => block?.link?.kind === "picture" && block.link.book === book && block.link.file === file))) return true;
    const other = String(file).split("@")[1]?.trim();
    if (other && other !== book && client.role !== "dm" && !canRead(client, other)) return false;
    return canRead(client, book);
  };
  // When each seat last cleared its chat (/clear), by name (the GM's as "@gm"):
  // its screen shows only newer lines, also after a restart. The table's own
  // record (the agent's chat log) keeps them.
  const chatCleared = new Map(Object.entries(saved.chatCleared && typeof saved.chatCleared === "object" ? saved.chatCleared : {}).filter(([, at]) => Number.isFinite(at)));
  const clearKey = (client) => (client.role === "dm" ? "@gm" : client.name);
  // Each seat's quick slots (by name; the GM's as "@gm"): what they keep at
  // hand to open again with a click: a book (at a page), a picture or map,
  // a character sheet.
  // Twelve, one for each function key (F1-F12).
  // Four pages of twelve (the bar shows one page; F1-F12 use it).
  const SLOTS = 48;
  const cleanSlot = (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const label = text(raw.label, "").slice(0, 80);
    if (raw.kind === "book" && typeof raw.book === "string") return { kind: "book", book: raw.book.slice(0, 200), page: text(raw.page, "").slice(0, 120), label: label || raw.book.slice(0, 80) };
    if (raw.kind === "picture" && typeof raw.book === "string" && typeof raw.file === "string") return { kind: "picture", book: raw.book.slice(0, 200), file: raw.file.slice(0, 300), label: label || "Picture" };
    if (raw.kind === "sheet" && typeof raw.record === "string") return { kind: "sheet", record: raw.record.slice(0, 80), label: label || "Character" };
    if (raw.kind === "note" && typeof raw.record === "string") return { kind: "note", record: raw.record.slice(0, 80), label: label || "Note" };
    if (raw.kind === "record" && typeof raw.record === "string") return { kind: "record", record: raw.record.slice(0, 160), label: label || "Record" };
    if (raw.kind === "sound" && typeof raw.sound === "string" && ["oneshots", "sfx", "ambience", "music"].includes(raw.soundKind)) return { kind: "sound", sound: raw.sound.slice(0, 300), soundKind: raw.soundKind, label: label || "Sound" };
    // Dice held in the hand (FG's: right-click a die, pick how many, drop them on a slot): a formula.
    if (raw.kind === "dice" && typeof raw.formula === "string" && /^[\dd%f+\-khl!xrocs<>= ]{1,60}$/i.test(raw.formula.trim())) return { kind: "dice", formula: raw.formula.trim(), label: label || raw.formula.trim() };
    // A chat line kept to run again (FG's macro: /roll 4d6k3 dragged from the chat's entry).
    if (raw.kind === "macro" && typeof raw.text === "string" && raw.text.trim()) return { kind: "macro", text: raw.text.trim().slice(0, 300), label: label || raw.text.trim().slice(0, 80) };
    // A window of the desktop (Cards, Notes, the party sheet...), opened again with a click.
    if (raw.kind === "window" && typeof raw.window === "string" && /^[a-z0-9:_-]{1,40}$/i.test(raw.window)) return { kind: "window", window: raw.window, title: text(raw.title, "").slice(0, 80) || label || raw.window, ...(typeof raw.payload === "string" && raw.payload ? { payload: raw.payload.slice(0, 160) } : {}), label: label || text(raw.title, "").slice(0, 80) || raw.window };
    // A map (the map window's pin): its adventure and scene, back on the table with a click (the GM's).
    if (raw.kind === "scene" && typeof raw.adventure === "string" && raw.adventure.trim() && typeof raw.scene === "string" && raw.scene.trim()) return { kind: "scene", adventure: raw.adventure.slice(0, 200), scene: raw.scene.slice(0, 120), label: label || "Map" };
    return null;
  };
  const cleanSlots = (list) => Array.from({ length: SLOTS }, (_, index) => (Array.isArray(list) ? cleanSlot(list[index]) : null));
  const quickSlots = new Map(Object.entries(saved.quickSlots && typeof saved.quickSlots === "object" ? saved.quickSlots : {}).map(([key, list]) => [key, cleanSlots(list)]));
  const slotsFor = (client) => quickSlots.get(clearKey(client)) ?? cleanSlots([]);
  // Book pages the GM changed (FG's reference page unlocked and edited), kept with the campaign, never in the
  // book's own file: "book|page" -> { name, blocks }. Every seat that may read the book reads the changed page.
  const BLOCK_KINDS = ["text", "twocol", "header", "picture", "textpic", "links"];
  const { sanitizeFormatted } = require("../shared/text/formatted.mjs");
  const cleanPageBlock = (raw, index) => {
    if (!raw || typeof raw !== "object" || !BLOCK_KINDS.includes(raw.kind)) return null;
    const id = /^[\w-]{1,24}$/.test(String(raw.id ?? "")) ? String(raw.id) : `e${index}${crypto.randomBytes(3).toString("hex")}`;
    const words = (value) => sanitizeFormatted(typeof value === "string" ? value : "", 100000);
    const picture = () => ({ file: text(raw.file, "").slice(0, 300), caption: text(raw.caption, "").slice(0, 200), name: text(raw.name, "").slice(0, 200), scale: Math.min(200, Math.max(10, Math.round(num(raw.scale, 100) / 10) * 10)) });
    if (raw.kind === "text") return { id, kind: "text", text: words(raw.text), frame: /^[a-z0-9]{0,20}$/.test(String(raw.frame ?? "")) ? String(raw.frame ?? "") : "" };
    if (raw.kind === "twocol") return { id, kind: "twocol", text: words(raw.text), text2: words(raw.text2) };
    if (raw.kind === "header") return { id, kind: "header", text: text(raw.text, "").slice(0, 200) };
    if (raw.kind === "picture") return { id, kind: "picture", ...picture(), align: ["left", "right", "center"].includes(raw.align) ? raw.align : "center" };
    if (raw.kind === "textpic") return { id, kind: "textpic", ...picture(), side: raw.side === "left" ? "left" : "right", text: words(raw.text) };
    return { id, kind: "links", links: (Array.isArray(raw.links) ? raw.links : []).map((link) => cleanSlot(link)).filter(Boolean).slice(0, 60) };
  };
  const PAGE_ID = /^[~\w.-]{1,120}$/;
  const NEW_PAGE = /^new-[a-z0-9]{4,16}$/;
  const cleanChapters = (value, mint = false) =>
    (Array.isArray(value) ? value : []).slice(0, 200).map((chapter) => ({
      name: text(chapter?.name, "").slice(0, 200),
      sections: (Array.isArray(chapter?.sections) ? chapter.sections : []).slice(0, 300).map((section) => ({
        name: text(section?.name, "").slice(0, 200),
        pages: (Array.isArray(section?.pages) ? section.pages : [])
          .slice(0, 1000)
          .map((page) => ({ id: mint && !page?.id ? `new-${crypto.randomBytes(4).toString("hex")}` : String(page?.id ?? ""), name: text(page?.name, "").slice(0, 200) }))
          .filter((page) => PAGE_ID.test(page.id)),
      })),
    }));
  const bookContents = new Map(
    Object.entries(saved.bookContents && typeof saved.bookContents === "object" ? saved.bookContents : {})
      .slice(0, 500)
      .map(([book, chapters]) => [book, cleanChapters(chapters)]),
  );
  const pagesIn = (chapters) => chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages));
  const bookEdits = new Map(
    Object.entries(saved.bookEdits && typeof saved.bookEdits === "object" ? saved.bookEdits : {})
      .slice(0, 2000)
      .map(([key, page]) => [key, { name: text(page?.name, "").slice(0, 200), blocks: (Array.isArray(page?.blocks) ? page.blocks : []).map(cleanPageBlock).filter(Boolean).slice(0, 300) }]),
  );
  // set: the page as the GM made it (its name and blocks); revert: back to the book's own page.
  function setBookPage(change) {
    const book = text(change?.book, "").slice(0, 200);
    const page = text(change?.page, "").slice(0, 120);
    if (!book || !page) throw new Error("Which book and page?");
    const key = `${book}|${page}`;
    const listed = pagesIn(bookContents.get(book) ?? []).find((item) => item.id === page);
    // A page the GM added has no book's own page to go back to: it goes back to empty.
    if (change?.action === "revert" && NEW_PAGE.test(page)) bookEdits.set(key, { name: listed?.name ?? bookEdits.get(key)?.name ?? "", blocks: [] });
    else if (change?.action === "revert") bookEdits.delete(key);
    else if (change?.action === "set") {
      const blocks = (Array.isArray(change.blocks) ? change.blocks : []).slice(0, 300).map(cleanPageBlock).filter(Boolean);
      const size = JSON.stringify(blocks).length;
      if (size > 900000) throw new Error("That page is too long to keep.");
      const name = text(change.name, "").slice(0, 200);
      bookEdits.set(key, { name, blocks });
      // Its new name in the contents too, when the GM changed those.
      if (listed && name && listed.name !== name) {
        listed.name = name;
        for (const [ws, client] of clients) if (client.joined && canRead(client, book)) send(ws, { type: "book-contents-edited", book });
      }
    } else throw new Error("set or revert.");
    for (const [ws, client] of clients) if (client.joined && canRead(client, book)) send(ws, { type: "book-page-edited", book, page });
    onChange("table");
    return { book, page, edited: bookEdits.has(key) };
  }
  // A changed page as a seat reads it: its words as HTML in its book, links to what the seat may not see left out.
  const editedPageFor = (client, book, page) => {
    const kept = bookEdits.get(`${book}|${page}`);
    if (!kept) return null;
    const seat = seatOf(client);
    const visibleLink = (link) => {
      if (client.role === "dm") return true;
      if (!["sheet", "note", "record"].includes(link.kind) || link.record.includes("|")) return true;
      const record = records.get(link.record);
      return Boolean(record) && records.seenBy(record, seat);
    };
    const blocks = kept.blocks.map((block) => (block.kind === "links" ? { ...block, links: block.links.filter(visibleLink) } : block));
    return { book, id: page, name: kept.name, edited: true, blocks: books.render ? books.render(book, blocks) : blocks };
  };
  // A page as a seat reads it: the GM's change, else the book's own; named as the contents name it.
  const pageFor = (client, book, page) => {
    const found = editedPageFor(client, book, page) ?? books.page(book, page);
    const listed = pagesIn(bookContents.get(book) ?? []).find((item) => item.id === page);
    return listed?.name ? { ...found, name: listed.name } : found;
  };
  // A book's contents as the GM changed them (FG's contents unlocked: pages added, renamed, moved and taken out,
  // chapters and sections too), kept with the campaign: book -> [{ name, sections: [{ name, pages: [{ id, name }] }] }].
  // A page added here is "new-..." (a page with no id is given one) and starts empty.
  // Every page of a book whose words hold the query (case aside): its id, name and the words around it.
  const searchBook = (client, book, query) => {
    const wanted = String(query ?? "").trim().toLowerCase().slice(0, 80);
    if (wanted.length < 2) return { results: [] };
    const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
    const results = [];
    for (const ref of pagesIn(contentsFor(book).chapters ?? [])) {
      let page;
      try {
        page = pageFor(client, book, ref.id);
      } catch {
        continue;
      }
      const words = [ref.name, ...(page?.blocks ?? []).flatMap((block) => [block.text, block.html, block.html2, block.text2, block.caption])].map(plain).join(" ");
      const at = words.toLowerCase().indexOf(wanted);
      if (at < 0) continue;
      results.push({ page: ref.id, name: ref.name, snippet: `${at > 40 ? "…" : ""}${words.slice(Math.max(0, at - 40), at + wanted.length + 60).trim()}…` });
      if (results.length >= 40) break;
    }
    return { results };
  };
  // The words of every book the seat may read (the GM: the campaign's active books; a player: those shared with
  // them), pages and records, accents and case aside, ranked, at most 50 (electron/bookSearch.cjs). A page the GM
  // changed is searched as the seat reads it.
  const bookSearch = books?.textEntries ? require("./bookSearch.cjs").createBookSearch(books) : null;
  const findInBooks = async (client, query, limit = 50) => {
    if (!bookSearch) return { query: String(query ?? ""), total: 0, results: [] };
    const ids = [...shelf.active].filter((id) => canRead(client, id));
    for (const id of ids) {
      const file = books.file?.(id);
      if (file) await prepareModule(file);
    }
    const { plainText } = require("./books.cjs");
    const edited = (book) => {
      const found = new Map();
      for (const [key, page] of bookEdits) {
        if (!key.startsWith(`${book}|`)) continue;
        const words = page.blocks.flatMap((block) => [block.text, block.text2, block.caption]).filter((value) => typeof value === "string").map(plainText).join(" ");
        found.set(key.slice(book.length + 1), { name: page.name, text: words });
      }
      return found;
    };
    // Only the seat's books, checked again after the wait (one made inactive or unshared meanwhile is left out).
    return bookSearch.search(ids.filter((id) => shelf.active.has(id) && canRead(client, id)), query, { limit, edited });
  };
  const contentsFor = (book) => {
    const own = books.contents(book);
    const chapters = bookContents.get(book);
    if (!chapters) return own;
    const keywords = new Map(own.chapters.flatMap((chapter) => chapter.sections.flatMap((section) => section.pages)).map((page) => [page.id, page.keywords]));
    return {
      ...own,
      edited: true,
      chapters: chapters.map((chapter) => ({ ...chapter, sections: chapter.sections.map((section) => ({ ...section, pages: section.pages.map((page) => ({ ...page, keywords: keywords.get(page.id) ?? "" })) })) })),
    };
  };
  function setBookContents(change) {
    const book = text(change?.book, "").slice(0, 200);
    if (!book) throw new Error("Which book?");
    const before = pagesIn(bookContents.get(book) ?? []);
    const own = () => {
      try {
        return pagesIn(books.contents(book).chapters);
      } catch {
        return [];
      }
    };
    const namesBefore = new Map((before.length ? before : own()).map((page) => [page.id, page.name]));
    let after = [];
    if (change?.action === "revert") bookContents.delete(book);
    else if (change?.action === "set") {
      const chapters = cleanChapters(change.chapters, true);
      const seen = new Set();
      for (const chapter of chapters) for (const section of chapter.sections) section.pages = section.pages.filter((page) => !seen.has(page.id) && seen.add(page.id));
      if (JSON.stringify(chapters).length > 900000) throw new Error("Those contents are too long to keep.");
      bookContents.set(book, chapters);
      after = pagesIn(chapters);
      // A page added here starts empty; one renamed here has its new name on the page too.
      for (const page of after) {
        const kept = bookEdits.get(`${book}|${page.id}`);
        if (kept) kept.name = page.name;
        else if (NEW_PAGE.test(page.id)) bookEdits.set(`${book}|${page.id}`, { name: page.name, blocks: [] });
      }
    } else throw new Error("set or revert.");
    // A page the GM added and took out again is gone.
    const still = new Set(after.map((page) => page.id));
    for (const page of before) if (NEW_PAGE.test(page.id) && !still.has(page.id)) bookEdits.delete(`${book}|${page.id}`);
    // A page whose name changed is read again where it is open.
    const renamed = (bookContents.has(book) ? after : own()).filter((page) => namesBefore.has(page.id) && namesBefore.get(page.id) !== page.name);
    for (const [ws, client] of clients)
      if (client.joined && canRead(client, book)) {
        send(ws, { type: "book-contents-edited", book });
        for (const page of renamed) send(ws, { type: "book-page-edited", book, page: page.id });
      }
    onChange("table");
    return { book, edited: bookContents.has(book), pages: after.map((page) => ({ id: page.id, name: page.name })) };
  }
  // A table always opens unpaused.
  // A game defined by its books that rolls initiative a side (BECMI) starts the table that way; the GM may change it.
  const sideInit = (() => {
    try {
      const game = require("./packGame.cjs").gameNamed(ruleset);
      const bySide = game?.profile === "custom" ? game.combat?.initiative?.bySide : game?.initiative?.bySide;
      return bySide ? { initGroup: "sides" } : {};
    } catch {
      return {};
    }
  })();
  let options = savedOptions({ ...sideInit, ...(saved.options && typeof saved.options === "object" ? saved.options : {}), paused: false });
  // Who may not sit here (the GM's Ban, kept with the campaign): a name, and the address it came from (never this computer's).
  const bans = (Array.isArray(saved.bans) ? saved.bans : [])
    .filter((ban) => ban && (typeof ban.name === "string" || typeof ban.address === "string"))
    .slice(0, 200)
    .map((ban) => ({ name: text(ban.name, "").slice(0, 24), address: text(ban.address, "").slice(0, 60), at: num(ban.at, 0) }));
  // The chat's sound triggers, and what plays under the game (ambience loops
  // and music), for every seat; saved with the campaign.
  let soundTriggers = (saved.soundTriggersVersion === TRIGGERS_VERSION && cleanTriggers(saved.soundTriggers)) || defaultTriggers();
  // A campaign saved before doors were a trigger gets the doors' one (on), once, kept with the GM's own triggers.
  if (!saved.soundTriggersDoors && !soundTriggers.some((item) => item.on === "door")) soundTriggers.push(...defaultTriggers().filter((item) => item.on === "door"));
  // A campaign saved before the greatsword, hand axe and hobgoblin fix gets it once, its own edited triggers kept.
  if (!saved.soundTriggersMended) soundTriggers = mendTriggers(soundTriggers);
  // A campaign saved before the blaster and laser triggers gets them once, in their places among its own.
  if (!saved.soundTriggersEnergy) soundTriggers = energyTriggers(soundTriggers);
  // A campaign saved before the spells' crit and fumble triggers and Arcane's hit gets them once, in their places.
  if (!saved.soundTriggersSpells) soundTriggers = spellTriggers(soundTriggers);
  // The sound packs' own triggers (each pack's triggers.json, read where the pack lies: a pack taken out takes its
  // rules with it): only the GM's on/off for each is kept with the campaign, by the rule's id ("pack:<pack>:<id>").
  const packSwitches = new Map(
    Object.entries(saved.soundPackTriggers && typeof saved.soundPackTriggers === "object" ? saved.soundPackTriggers : {})
      .filter(([id, on]) => id.startsWith("pack:") && typeof on === "boolean")
      .slice(0, 2000),
  );
  const cleanScape = (value) => {
    const scape = value && typeof value === "object" ? value : {};
    const level = (item) => Math.min(1, Math.max(0, Number(item?.volume ?? 1)));
    return {
      ambience: (Array.isArray(scape.ambience) ? scape.ambience : []).filter((item) => typeof item?.id === "string").slice(0, 8).map((item) => ({ id: item.id.slice(0, 300), volume: level(item) })),
      ...(scape.ambiencePaused ? { ambiencePaused: true } : {}),
      // When the track started (the host's clock), so every seat hears the same bar; a folder's playlist plays in
      // order or shuffled, and repeats or stops at its end (docs/feature-parity.md S9).
      music: scape.music && typeof scape.music.id === "string"
        ? {
            id: scape.music.id.slice(0, 300),
            volume: level(scape.music),
            loop: scape.music.loop !== false,
            group: typeof scape.music.group === "string" ? scape.music.group.slice(0, 300) : null,
            startedAt: Number.isFinite(Number(scape.music.startedAt)) ? Number(scape.music.startedAt) : Date.now(),
            order: scape.music.order === "order" ? "order" : "shuffle",
            repeat: scape.music.repeat !== false,
            played: Array.isArray(scape.music.played) ? scape.music.played.filter((id) => typeof id === "string").slice(-500) : [],
            ...(scape.music.paused ? { paused: true, pausedAt: Number.isFinite(Number(scape.music.pausedAt)) ? Math.max(0, Number(scape.music.pausedAt)) : 0 } : {}),
          }
        : null,
    };
  };
  let soundscape = cleanScape(saved.sound);
  // Last played music track/folder, so the GM's media player Play button can restart it after Stop.
  let lastMusic = soundscape.music ? { id: soundscape.music.id, group: soundscape.music.group, volume: soundscape.music.volume, order: soundscape.music.order, repeat: soundscape.music.repeat } : null;
  // A scene's own sound (Syrinscape's moods in FG, per map): the ambience and
  // music the GM kept for it, started when the scene is opened.
  const sceneSounds = new Map(
    Object.entries(saved.sceneSounds && typeof saved.sceneSounds === "object" ? saved.sceneSounds : {})
      .slice(0, 500)
      .map(([id, value]) => [id.slice(0, 80), cleanScape(value)]),
  );
  const sceneSoundView = () => (scene ? { sceneId: scene.id, kept: sceneSounds.get(scene.id) ?? null } : { sceneId: null, kept: null });
  function sendSceneSound() {
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "scene-sound", ...sceneSoundView() });
  }
  // keep: what plays now becomes the scene's; clear: the scene has none of its own; view.
  function sceneSound(action) {
    if (action === "view") return sceneSoundView();
    if (!scene) throw new Error("No scene is open.");
    if (action === "keep") sceneSounds.set(scene.id, cleanScape(soundscape));
    else if (action === "clear") sceneSounds.delete(scene.id);
    else if (action === "play") {
      const kept = sceneSounds.get(scene.id);
      if (kept) setSoundscape(freshScape(kept));
    } else throw new Error("Keep, clear, play or view the scene's sound.");
    onChange("table");
    sendSceneSound();
    return sceneSoundView();
  }
  // When each folder last played (the same sound again only after a pause).
  const lastSound = new Map();
  // What is sent: the music with how far into its track it is now (no seat's clock needed to join in time).
  const scapeOut = () => ({
    ...soundscape,
    ...(soundscape.music
      ? { music: { ...soundscape.music, elapsed: soundscape.music.paused ? (soundscape.music.pausedAt ?? 0) : Math.max(0, Date.now() - soundscape.music.startedAt) } }
      : {}),
    ...(lastMusic ? { lastMusic: { id: lastMusic.id, group: lastMusic.group } } : {}),
  });
  // A kept soundscape (a scene's own) played again: its music from the top, now.
  const freshScape = (kept) => (kept?.music ? { ...kept, ambiencePaused: false, music: { ...kept.music, paused: false, pausedAt: 0, startedAt: Date.now() } } : kept);
  function setSoundscape(next) {
    soundscape = cleanScape(next);
    if (soundscape.music) lastMusic = { id: soundscape.music.id, group: soundscape.music.group, volume: soundscape.music.volume, order: soundscape.music.order, repeat: soundscape.music.repeat };
    broadcast({ type: "soundscape", soundscape: scapeOut() });
    onChange("table");
    return soundscape;
  }
  function setOptions(patch) {
    const next = patch && typeof patch === "object" ? patch : {};
    // House rules change one at a time: only the keys sent (two quick clicks never undo each other).
    // A game option of this game is held to its kind (a number in its range, a select one of its choices); a value
    // it does not take is dropped (the option keeps what it had).
    if (next.rules && typeof next.rules === "object" && !Array.isArray(next.rules)) {
      const known = new Map(gameOptionsNow().map((item) => [item.key, item]));
      const cleaned = {};
      for (const [key, value] of Object.entries(next.rules)) {
        try {
          cleaned[key] = known.has(key) ? gameOptionsLib().cleanChoice(known.get(key), value) : value;
        } catch {
          /* not one of its choices */
        }
      }
      next.rules = { ...(options.rules ?? {}), ...cleaned };
    }
    if (next.decal !== undefined && !(next.decal === "" || next.decal === "kraken" || (decals && decals.has(String(next.decal))))) throw new Error(`No decal "${next.decal}".`);
    if (next.wallpaper !== undefined && !(next.wallpaper === "" || (wallpapers && wallpapers.has(String(next.wallpaper))))) throw new Error(`No wallpaper "${next.wallpaper}".`);
    if (next.gmIcon !== undefined && !(next.gmIcon === "" || (gmIcons && gmIcons.has(String(next.gmIcon))))) throw new Error(`No GM icon "${next.gmIcon}".`);
    if (next.towerStyle !== undefined && !(TOWER_STYLES.includes(String(next.towerStyle)) || (towers && towers.has(String(next.towerStyle))))) throw new Error(`No dice tower look "${next.towerStyle}" (${TOWER_STYLES.join(", ")}, or a picture in the towers folder).`);
    if (next.motd !== undefined) next.motd = { text: String(next.motd?.text ?? "").slice(0, 8000), links: (Array.isArray(next.motd?.links) ? next.motd.links : []).map(cleanSlot).filter(Boolean).slice(0, 40) };
    const wasPaused = options.paused;
    const wasBooks = options.bookkeeping;
    options = savedOptions({ ...options, ...next, ...(next.bookkeeping && typeof next.bookkeeping === "object" ? { bookkeeping: { ...options.bookkeeping, ...next.bookkeeping } } : {}), ...(next.combatVfx && typeof next.combatVfx === "object" ? { combatVfx: { ...options.combatVfx, ...next.combatVfx, categories: { ...(options.combatVfx?.categories ?? {}), ...(next.combatVfx.categories ?? {}) } } } : {}), ...(next.wizard35 && typeof next.wizard35 === "object" ? { wizard35: { ...options.wizard35, ...next.wizard35 } } : {}), ...(next.wizard2e && typeof next.wizard2e === "object" ? { wizard2e: { ...options.wizard2e, ...next.wizard2e } } : {}), ...(next.wizardCc && typeof next.wizardCc === "object" ? { wizardCc: { ...options.wizardCc, ...next.wizardCc } } : {}), ...(next.wizard5e && typeof next.wizard5e === "object" ? { wizard5e: { ...options.wizard5e, ...next.wizard5e } } : {}), ...(next.wizardBf && typeof next.wizardBf === "object" ? { wizardBf: { ...options.wizardBf, ...next.wizardBf } } : {}) });
    broadcast({ type: "options", options: optionsOut() });
    if (options.paused !== wasPaused) addChat({ id: "table", from: "Table", text: options.paused ? "The GM has paused the game." : "The game goes on.", at: Date.now(), kind: "story" });
    onChange("table");
    // What tokens show (names, health) and how distance counts are in each seat's map.
    if (["diagonal", "healthNpc", "healthPc", "healthGm", "names", "effectsGm", "effectsNpc", "effectsPc", "partyVision", "woundCategories", "healthColors"].some((key) => key in next)) sendMaps();
    // What players see on the party sheet (FG's PSMN, PSIN): every seat's view again.
    if (["partyDetails", "partyCarried"].some((key) => key in next)) sendParty();
    // A bookkeeping switch changed: the load's effects (and the games whose rules count the load) follow.
    if ("bookkeeping" in next && bookkeepingApi) void bookkeepingApi.switched(wasBooks, options.bookkeeping).catch(() => undefined);
    // What the tracker shows players of the creatures' health and turn order follows the same options.
    if (["healthNpc", "healthPc", "skipDead", "ctHealthPc", "ctHealthNpc", "turnOrder", "woundCategories", "healthColors"].some((key) => key in next)) sendCombat();
    // The turn timer set or changed, or the game paused or going on again: the turn now running starts its count
    // again, on every seat.
    // A game option kept in the Game Settings record (C&C's SIEGE options): written there, where its rules read it.
    if ("rules" in next) applyGameStores();
    if (["turnTimer", "turnTimerEnd"].some((key) => key in next) || (options.turnTimer && options.paused !== wasPaused)) {
      turnClock = { key: "", startedAt: 0 };
      sendCombat();
    }
    if ("torchTimer" in next || options.paused !== wasPaused) {
      if ("torchTimer" in next) torchClocks.clear();
      syncTorches(true);
    }
    return options;
  }
  // The seat whose request is being handled now (and when).
  let asking = null;
  // Each sitting of the campaign (the Session Log): when it began; its chat is archived when the table closes
  // (archive: the campaign folder's chat logs, from the backend; kept here when there is none).
  const sessions = (Array.isArray(saved.sessions) ? saved.sessions : []).filter((item) => item && typeof item.id === "string" && Number.isFinite(Number(item.started))).slice(-199).map((item) => ({ id: item.id.slice(0, 24), started: Number(item.started), ...(Number(item.ended) ? { ended: Number(item.ended) } : {}), ...(item.archived ? { archived: true } : {}) }));
  const thisSession = { id: `s${Date.now().toString(36)}`, started: Date.now() };
  sessions.push(thisSession);
  const archived = new Map();
  const sessionStore = archive ?? { save: (id, lines) => archived.set(id, lines), read: (id) => archived.get(id) ?? null };
  // A book the GM has shared with the players (Modules > Players): its rules records (classes, species, skills,
  // spells, equipment...) are theirs to see, to make and play their characters; a GM's book and an adventure stay the GM's.
  let shelfVersion = 0;
  let sharedNames = { ver: -1, names: new Set() };
  const bumpShelf = () => {
    shelfVersion += 1;
  };
  const sharedBookNames = () => {
    if (sharedNames.ver !== shelfVersion) {
      const names = new Set();
      for (const id of shelf.shared) {
        if (!shelf.active.has(id)) continue;
        const name = books?.info(id)?.name;
        if (name) names.add(name);
      }
      sharedNames = { ver: shelfVersion, names };
    }
    return sharedNames.names;
  };
  // A record as a seat is sent it: the GM's copy says when the players see it through its shared book (viaBook).
  const recordFor = (record, seat) => {
    const seen = viewFor(record, seat);
    return seat.role === "dm" && record.visibility === "gm" && record.source && record.type !== "npc" && sharedBookNames().has(record.source) ? { ...seen, viaBook: true } : seen;
  };
  const isSeatOrAccountName = (wanted) => {
    const low = String(wanted ?? "").trim().toLowerCase();
    if (!low) return false;
    if (accounts?.has?.(low)) return true;
    if (lingering.has(low)) return true;
    for (const seat of clients.values()) if (seat.joined && sameName(seat.name, low)) return true;
    return false;
  };
  const records = createRecordStore({
    saved: saved.records,
    onChange: () => onChange("records"),
    alsoSeen: (record) => Boolean(record.source) && record.type !== "npc" && sharedBookNames().has(record.source),
    nameTaken: isSeatOrAccountName,
  });
  // A Worldbuilding campaign's characters made before it had its own sheet (C&C-shaped, no data.ruleset) move onto it once.
  worldbuilding.migrateCampaign(records, ruleset);
  const dice = createDice(saved.dice);
  // Each seat's modifier stack (FG's modifier box and keys), read by every roll the seat starts.
  const rulesetManifest = () => {
    try {
      return require("../shared/rulesets/registry.mjs").rulesetFor(ruleset);
    } catch {
      return null;
    }
  };
  // The game's options (its manifest's house rules, C&C's SiegeCore options: shared/rulesets/gameOptions.mjs).
  const gameOptionsLib = () => require("../shared/rulesets/gameOptions.mjs");
  // The options as seats are sent them: with the values of those kept in the Game Settings record (a book's, which
  // a player may not be sent), so every seat's Game options shows what the rules use.
  function optionsOut() {
    const kept = gameOptionsNow().filter((item) => item.store === "siegegame");
    return kept.length ? { ...options, gameValues: Object.fromEntries(kept.map((item) => [item.key, houseRule(item.key)])) } : options;
  }
  function gameOptionsNow() {
    try {
      return gameOptionsLib().gameOptionsFor(rulesetManifest());
    } catch {
      return [];
    }
  }
  // An option as the rules use it: the GM's choice, else (kept in the Game Settings record) the book's, else its default.
  function houseRule(key) {
    const item = gameOptionsNow().find((entry) => entry.key === key);
    if (!item) return undefined;
    let chosen = options.rules?.[key];
    if (chosen === undefined && item.store === "siegegame") chosen = records.list({ type: "siegegame" })[0]?.data?.options?.[key];
    return gameOptionsLib().optionValue(item, chosen);
  }
  // The GM's choices of the options kept in the Game Settings record (C&C's), written into every such record (a
  // book's, read again by a newer reader, gets them back); with none, a record of the campaign's own holds them
  // (taken away again once a book brings its Game Settings).
  function applyGameStores() {
    const kept = gameOptionsNow().filter((item) => item.store === "siegegame");
    if (!kept.length) return;
    const chosen = {};
    for (const item of kept) {
      if (options.rules?.[item.key] === undefined) continue;
      try {
        chosen[item.key] = String(gameOptionsLib().cleanChoice(item, options.rules[item.key]));
      } catch {
        /* a value it does not take: the book's (or the default) stays */
      }
    }
    const games = records.list({ type: "siegegame" });
    const own = games.filter((record) => record.data?.gameOptionsOnly);
    const books = games.filter((record) => !record.data?.gameOptionsOnly);
    if (books.length) for (const record of own) records.remove(record.id, GM_SEAT);
    if (!Object.keys(chosen).length) return;
    const targets = books.length ? books : own;
    let changed = false;
    for (const record of targets) {
      if (!Object.entries(chosen).some(([key, value]) => String(record.data?.options?.[key] ?? "") !== value)) continue;
      records.update(record.id, { data: { options: chosen } }, GM_SEAT);
      changed = true;
    }
    if (!targets.length) {
      records.create({ type: "siegegame", name: "Game options", visibility: "all", data: { gameOptionsOnly: true, options: chosen } }, GM_SEAT);
      changed = true;
    }
    if (changed) void rederiveSiege().catch(() => undefined);
  }
  // Options a C&C sheet is worked out by (its armor class, attack attributes, level from several classes): every
  // C&C character worked out again by the SIEGE rules with the options now in force.
  async function rederiveSiege() {
    const { engine } = await siege();
    const { ofGame } = require("../shared/rulesets/registry.mjs");
    const game = siegeLibrary(records).game;
    for (const record of records.list({ type: "character" })) {
      if (!ofGame(record, "cnc")) continue;
      const fresh = engine.derive(structuredClone(record.data), game);
      if (JSON.stringify(fresh) !== JSON.stringify(record.data)) records.update(record.id, { data: fresh }, GM_SEAT, { replace: true });
    }
  }
  const { keysFor: modifierKeysFor, stackFor: modifierStackFor } = require("../shared/rulesets/modifiers.mjs");
  const modifiers = createModifiers({
    saved: saved.modifiers,
    keysFor: () => modifierKeysFor(rulesetManifest()),
    kindsFor: () => modifierStackFor(rulesetManifest()).kinds,
    onChange: (key, stack) => {
      for (const [ws, client] of clients) if (client.joined && clearKey(client) === key) send(ws, { type: "modifiers", modifiers: stack });
      onChange("table");
    },
  });
  // A roll the seat makes with its stack read (an attack, a check, a save: the rules' own d20 rolls).
  const actRoll = (formula, kind = "roll", label = "", options = {}) => modifiers.roll(dice, formula, modifierStackFor(rulesetManifest()).on ? kind : "none", label, options);
  // A character's race and class token (Kraken's pair), when it has no picture of its own.
  const artForCharacter = (data) => {
    if (!art || !data) return null;
    const cls = data.class ?? Object.values(data.packages ?? {}).find((pkg) => pkg && pkg.levels)?.name ?? "";
    return require("./characterArt.cjs").pickArt(art.list("token"), data.race ?? data.species, cls)?.id ?? null;
  };
  // Shared Combat Tracker lookup for both the table map and GM image windows (matches tokenId, or recordId for characters
  // so effects like lit torches, conditions, and health always follow a PC across maps and GM image windows).
  const combatForToken = (tokenId, recordId = "") => {
    const entry =
      combat.entries().find((item) => item.tokenId === tokenId) ??
      (recordId && records.get(recordId)?.type === "character"
        ? combat.entries().find((item) => item.recordId === recordId)
        : null);
    if (!entry) return null;
    const concentrating = entry.recordId ? String(records.get(entry.recordId)?.data?.concentration ?? "").trim() : "";
    return { health: combat.health(entry), active: combat.active() === entry.id, effects: entry.effects, ...(concentrating ? { concentrating } : {}) };
  };
  const activeCombatRecord = () => {
    const entry = combat.entries().find((item) => item.id === combat.active());
    return entry && !entry.tokenId ? (entry.recordId ?? null) : null;
  };
  const map = createMapState({
    saved: saved.map,
    records,
    onChange: () => {
      onChange("table");
      sendMaps();
    },
    hasArt: (id) => tokenArt.has(id),
    isVideoArt: (id) => String(tokenArt.get(id)?.mime ?? "").startsWith("video/"),
    hasPicture: (id) => Boolean(art && art.has(id)),
    artFor: (data) => artForCharacter(data),
    creatureArtFor: (record) => (art?.creature ? art.creature(record, record.id, "token") : null),
    // The art library's pictures, for a token's picture picked at random from a folder (its record's tokenRandom).
    artIds: () => (art ? art.list().map((item) => item.id) : []),
    hasTile: (id) => Boolean(tiles && tiles.has(id)),
    // An NPC/PC token's health, effects (including lit torches!), and active turn come from the tracker.
    combatFor: combatForToken,
    // The active creature's record, for a token that stands for it, only when its entry has no token of its own
    // (else every token of that record would light up as the active turn).
    activeRecord: activeCombatRecord,
    colorOf: (name) => tokenColorOf(name),
    tableOptions: () => options,
    clockNow: () => (calendar ? calendar.clock() : null),
    onRegion: (event) => regionSprang(event, false),
    // A map with Share off: its doors are the GM's to hear; one shared with chosen players: theirs and the GM's.
    onDoor: (event) => doorMoved({ ...event, secret: Boolean(event.secret || (scene && sceneHiddenNow())), audience: (scene && sharedTo.get(scene.id)) || null }),
    // On the combat tracker (by its token, or a character's record): its path this turn is drawn.
    // A turn's path shows while the fight is on (moves made before it, the GM setting the scene, are no one's turn).
    onTracker: (token) => Boolean(combat.active?.()) && combat.entries().some((entry) => entry.tokenId === token.id || (token.recordId && !entry.tokenId && entry.recordId === token.recordId)),
    // A token's side changed (its menu, a tool): its tracker entry follows.
    onHidden: (token) => {
      for (const entry of combat.entries()) if (entry.tokenId === token.id && Boolean(entry.hidden) !== Boolean(token.hidden)) combat.update(entry.id, { hidden: Boolean(token.hidden) }, { role: "dm", name: "GM" });
    },
    onFaction: (token) => {
      for (const entry of combat.entries()) if (entry.tokenId === token.id && entry.faction !== token.faction) combat.update(entry.id, { faction: token.faction }, { role: "dm", name: "GM" });
    },
  });

  // The GM's image window (FG's: any image opened from the Images list, a book
  // or the Library): the same master as the table's (one state, keyed by the
  // image's scene id), shown to the GM alone until it is put in play. While
  // it is open, the GM's map tools work on it; the players keep the table's.
  const prep = createMapState({
    saved: null,
    records,
    sharedWith: map,
    onChange: () => {
      onChange("table");
      sendMaps();
    },
    hasArt: (id) => tokenArt.has(id),
    isVideoArt: (id) => String(tokenArt.get(id)?.mime ?? "").startsWith("video/"),
    hasPicture: (id) => Boolean(art && art.has(id)),
    artFor: (data) => artForCharacter(data),
    creatureArtFor: (record) => (art?.creature ? art.creature(record, record.id, "token") : null),
    // The art library's pictures, for a token's picture picked at random from a folder (its record's tokenRandom).
    artIds: () => (art ? art.list().map((item) => item.id) : []),
    hasTile: (id) => Boolean(tiles && tiles.has(id)),
    combatFor: combatForToken,
    activeRecord: activeCombatRecord,
    colorOf: (name) => tokenColorOf(name),
    tableOptions: () => options,
    clockNow: () => (calendar ? calendar.clock() : null),
    onRegion: (event) => regionSprang(event, true),
    // A door in the GM's image window (no player is on it): its line and its sound for the GM alone.
    onDoor: (event) => doorMoved({ ...event, secret: true }),
  });
  // FG's play test: the GM sees the image as a player would, through a test
  // token's eyes ("@test" owns it), and moves it as a player moves.
  // The GM's own looks at the map as a player (a play test, the vision preview) always see by line of sight: a
  // token sees only what it can see, even on a map whose line of sight the GM has switched off for the table.
  const TEST_SEAT = { role: "player", name: "@test", looking: true };
  // Player vision preview: the players' view (all their tokens), no test token.
  const PREVIEW_SEAT = { role: "player", name: "@preview", everyone: true, looking: true };
  let testing = false;
  let previewing = false;
  // Maps whose own vision preview has been put on once this sitting (the GM may turn it off after).
  const previewedMaps = new Set();
  // View as: the preview through one token's eyes, one player's eyes, or every player's.
  let previewAs = "";
  let previewTokenId = "";
  const previewSeat = () =>
    previewTokenId
      ? { role: "player", name: "@preview", tokenId: previewTokenId, looking: true }
      : previewAs
        ? { role: "player", name: previewAs, looking: true }
        : PREVIEW_SEAT;
  const gmMap = () => (prep.scene() ? prep : map);
  const mapOf = (client) => (client.role === "dm" ? gmMap() : map);

  // The combat tracker: each seat is sent its own view (combat.cjs viewFor).
  const combat = createCombat({
    saved: saved.combat,
    table: () => agentHandle,
    onChange: () => {
      leaveDeathMarkers();
      onChange("table");
      sendCombat();
      sendMaps();
    },
  });
  // The Effects list's actions (electron/effects.cjs): made once the agent handle exists.
  let effectsApi = null;
  const effects = () => (effectsApi ??= require("./effects.cjs").createEffects(agentHandle));
  // Bookkeeping (electron/bookkeeping.cjs): ammunition, consumables, rations, light, the load, rest.
  let bookkeepingApi = null;
  const bookkeeping = () => (bookkeepingApi ??= require("./bookkeeping.cjs").createBookkeeping(agentHandle));
  // A creature that dies on the tracker leaves a death marker where its token
  // stands (FG's Death Markers): its type's set, the default's else; a
  // character does not. Those dead already when the table opens are known.
  const deadKnown = new Set();
  let deadReady = false;
  function leaveDeathMarkers() {
    const { markerFor } = require("../shared/map/deathMarkers.mjs");
    for (const entry of combat.entries()) {
      const dead = ["Dead", "Destroyed"].includes(combat.health(entry).status);
      if (!dead) {
        deadKnown.delete(entry.id);
        continue;
      }
      if (deadKnown.has(entry.id)) continue;
      deadKnown.add(entry.id);
      if (!deadReady) continue;
      const settings = options.deathMarkers;
      const record = entry.recordId ? records.get(entry.recordId) : null;
      if (!settings?.on || record?.type === "character" || entry.faction === "friend") continue;
      const token = map.tokens().find((item) => item.id === entry.tokenId) ?? (entry.recordId ? map.tokens().find((item) => item.recordId === entry.recordId) : null);
      // A creature the players never saw leaves nothing for them to find (nor its name).
      if (!token || !map.scene() || token.hidden || entry.hidden) continue;
      const marker = markerFor(settings, record, entry.name);
      if (!marker) continue;
      try {
        map.addDeathMarker({ ...marker, x: token.x, y: token.y, size: Math.max(1, token.squares ?? 1), name: entry.name }, { role: "dm", name: "Combat" });
      } catch {
        /* no scene */
      }
    }
    deadReady = true;
  }
  let combatPending = false;
  // The campaign's calendar (calendar.cjs): today's date, the time, and the notes on its days.
  const calendar = require("./calendar.cjs").createCalendar({
    saved: saved.calendar,
    ruleset,
    onChange: () => {
      onChange("table");
      for (const [ws, client] of clients) send(ws, { type: "calendar", calendar: calendar.view(seatOf(client)) });
      // Update maps live when a scene has clock-synced outdoor lighting turned on.
      sendMaps();
    },
    // Game time moved on: effects with a duration count it down, on the tracker
    // and on tokens out of the fight (a torch burns its hour of game time).
    onTime: (minutes) => passGameTime(minutes),
  });
  function passGameTime(minutes) {
    // A day that ends is eaten and drunk for (bookkeeping: rations and water).
    const fed = bookkeepingApi ? bookkeepingApi.timePassed(minutes).catch(() => undefined) : Promise.resolve();
    // A lantern that burns out in this time is filled from its bearer's oil and lit again (bookkeeping: light).
    const burning = bookkeeping().burningOut(Math.floor((Math.max(0, Number(minutes) || 0) * 60) / combat.roundSeconds()));
    const rounds = combat.passTime(minutes);
    if (rounds <= 0) return;
    for (const token of map.tokensWithEffects()) map.setEffectsOn(token, combat.tickList(token.effects ?? [], rounds, token));
    // After the day's meals are kept (both change the bearer's pack).
    if (burning.length) void fed.then(() => bookkeeping().relight(burning)).catch(() => undefined);
  }
  // Progress clocks and the Score panel (clocks.cjs): every seat sees the clocks shown to it.
  const clocks = require("./clocks.cjs").createClocks({
    saved: saved.clocks,
    onChange: () => {
      onChange("table");
      for (const [ws, client] of clients) send(ws, { type: "clocks", clocks: clocks.view(seatOf(client)) });
    },
    say: (line, from, secret) => agentHandle.say(line, from, secret),
  });
  // Theater of the Mind / Scene Stage (theater.cjs): pre-built reusable Acts & optional Landing Scene (OFF by default).
  const theater = createTheaterStore(saved.theater);
  function sendTheater() {
    onChange("table");
    for (const [ws, client] of clients) if (client.joined) send(ws, { type: "theater", theater: theater.viewFor(seatOf(client)) });
  }
  function emitCombatVfx(vfx) {
    if (!vfx) return;
    for (const [ws, client] of clients) {
      if (!client.joined) continue;
      const view = vfxForSeat(vfx, seatOf(client));
      if (view) send(ws, { type: "combat-vfx", vfx: view });
    }
  }
  // What a player is sent with every unidentified item called by its unidentified name (a weapon's
  // attack on the tracker, a line in chat): the GM's seat gets it as it is (records.cjs hideNames).
  // A creature whose token has a "players call it" name (FG's unidentified name) is called that too, in
  // the tracker and chat, unless another token of the same name is known by it.
  // Chat languages: the characters who understand a line spoken in one, and what each seat reads of it
  // (its words if one of their characters knows the language or they said it, its sounds if not).
  function understoodBy(lang) {
    return records
      .list({ type: "character" })
      .filter((record) => languages.knows(record.data, lang))
      .map((record) => record.name)
      .slice(0, 24);
  }
  function heard(client, line) {
    if (!line.lang || client.role === "dm") return line;
    const { understood, ...rest } = line;
    if (line.id === client.id || (typeof line.sentBy === "string" && line.sentBy === seatKey(client))) return rest;
    // Understood by one of this reader's characters (the GM's list, or worked out now: no cap on how many know it).
    const theirs = records.list({ type: "character", owner: client.name });
    if (theirs.some((record) => (understood ?? []).includes(record.name) || languages.knows(record.data, line.lang))) return rest;
    return { ...rest, text: languages.garble(line.text, line.lang), garbled: true };
  }
  let cachedPlayerNamesBase = null;
  let cachedPlayerNamesKey = "";
  let cachedPlayerNamesMap = null;
  function forPlayer(client, value) {
    if (client.role === "dm") return value;
    const base = records.hiddenNames();
    const tokens = map.tokens();
    let creatures = null;
    for (const token of tokens) {
      if (token.unidentified && token.name && token.name.trim().length >= 3 && token.unidentified !== token.name) {
        (creatures ??= []).push(token);
      }
    }
    if (!creatures) return hideNames(value, base);
    const known = new Set();
    for (const token of tokens) if (!token.unidentified) known.add(token.name);
    let key = "";
    for (const token of creatures) if (!known.has(token.name)) key += `${token.name.trim()}=${token.unidentified}\0`;
    if (!key) return hideNames(value, base);
    // Keep one Map instance while inputs are unchanged so records.cjs's WeakMap regex cache hits across all clients.
    if (base !== cachedPlayerNamesBase || key !== cachedPlayerNamesKey) {
      const names = new Map(base);
      for (const token of creatures) if (!known.has(token.name)) names.set(token.name.trim(), token.unidentified);
      cachedPlayerNamesBase = base;
      cachedPlayerNamesKey = key;
      cachedPlayerNamesMap = names;
    }
    return hideNames(value, cachedPlayerNamesMap);
  }
  // A door on the table's map opened or closed (mapState.cjs setDoor): its kind's sound for every seat, and a line
  // "<character> opens the rusty metal door" (shared/map/doors.mjs). A player's line names the character they speak
  // as, else the one they last spoke as, else theirs nearest the door, else the first they hold (else the player).
  // The GM's click names the voice the GM speaks as (/id, a creature's turn), else the GM by name ("DM opens the door");
  // a hidden creature's line is the GM's alone (the door is still heard). A secret door no player has found is the GM's alone, its sound too.
  function doorMoved({ wall, kind, sounds: own, from, to, action: explicitAction = "", seat, as, secret, audience = null }) {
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
    const folders = !trigger ? [] : trigger.sound && trigger.sound !== "sfx/Doors" ? [...(mine ? [mine] : []), trigger.sound] : doorKinds.doorSoundFolders(kind, action, wall.door === 2, own, isWindow);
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
  // A token stepped into a trap, a pit or a teleport (mapState.cjs): the GM is
  // told, by name and note, in a line only the GM sees, and on the map; a trap
  // locks movement until the GM lets the table go on.
  function regionSprang({ region, token, seat }, prepOnly) {
    const what = region.kind === "teleport" ? "stepped into the teleport" : `sprang the ${region.kind}`;
    const holds = region.kind === "trap" || region.kind === "pit";
    const line = `${token.name} ${what} "${region.name}"${region.note ? `: ${region.note}` : ""}${holds ? (region.trap?.auto === "apply" ? " (rolled and applied by itself)" : " (it holds them: roll, apply or let them go in Traps sprung)") : ""}`;
    if (!prepOnly) agentHandle.say(line, "Map", true);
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
  // A token a trap holds, as the GM (or the trap's automation) deals with it: save rolls its save
  // (the game's own save for a creature on the tracker, else a d20 against the DC), damage rolls its
  // damage (for the GM's eyes), roll does both, apply rolls what is still to roll and applies it (half
  // or none on a save, through the tracker so the game's rules run; the creature joins the tracker if
  // it is not on it; the effect on a failed save) and lets the token go; release lets it go.
  // An unrevealed trap is called "Trap" (or "Pit") in chat, never by its name.
  async function resolveTrap(working, tokenId, action) {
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
  // A creature's turn begins on the tracker: its token's path (this turn's moves) starts again.
  let turnOf = null;
  function turnStarted() {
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
  let turnClock = { key: "", startedAt: 0 };
  let turnAlarm = null;
  function turnTimerTick() {
    const active = combat.active?.() ?? null;
    const key = active && combat.round() > 0 ? `${combat.round()}:${active}` : "";
    if (key === turnClock.key) return;
    turnClock = { key, startedAt: key ? Date.now() : 0 };
    if (turnAlarm) clearTimeout(turnAlarm);
    turnAlarm = null;
    if (!key || !options.turnTimer || !options.turnTimerEnd) return;
    turnAlarm = setTimeout(() => {
      turnAlarm = null;
      // Still the same turn, the option still on, the game not paused: the turn passes on.
      if (turnClock.key !== key || !options.turnTimer || !options.turnTimerEnd || options.paused) return;
      Promise.resolve(combat.next(GM_SEAT)).catch((error) => console.error("turn timer", error));
    }, options.turnTimer * 1000);
    turnAlarm.unref?.();
  }
  // The timer as a seat is sent it: the seconds a turn has and the milliseconds left as it is sent (each seat counts
  // from when it arrives, so no two clocks need agree); none when off, or when the seat cannot see whose turn it is.
  function turnTimerState(view) {
    turnTimerTick();
    if (!options.turnTimer || !turnClock.key || (view && !view.active)) return null;
    const left = Math.max(0, options.turnTimer * 1000 - (Date.now() - turnClock.startedAt));
    return { seconds: options.turnTimer, left, ...(options.turnTimerEnd ? { endAtZero: true } : {}) };
  }
  // A seat's combat view, with the turn timer on it.
  function combatFor(client) {
    const view = forPlayer(client, combat.viewFor(seatOf(client)));
    const timer = turnTimerState(view);
    return timer ? { ...view, timer } : view;
  }
  function sendCombat() {
    turnStarted();
    turnTimerTick();
    if (combatPending) return;
    combatPending = true;
    setImmediate(() => {
      combatPending = false;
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
      // The GM's view, and the players' (an unidentified item by its unidentified name).
      Promise.all([party.partyView(agentHandle), party.partyView(agentHandle, PLAYER_VIEW)])
        .then(([gmView, playerView]) => {
          for (const [ws, client] of clients) send(ws, { type: "party", party: client.role === "dm" ? gmView : playerView });
        })
        .catch((error) => console.error("party view", error));
    }, 30);
  }

  // Each seat is sent its own view of the map (mapState viewFor), once per
  // burst of changes.
  let mapsPending = false;
  // The play test: a test token (a player's, "@test") on the GM's map, and the
  // GM's view becomes that player's; off, the test token goes.
  function setPlaytest(on, at) {
    const working = gmMap();
    if (!working.scene()) throw new Error("Open an image first.");
    const seat = { role: "dm", name: "GM" };
    for (const token of working.tokens().filter((item) => item.owner === TEST_SEAT.name)) working.remove(token.id, seat);
    testing = Boolean(on);
    if (!testing) return;
    const x = Number(at?.x);
    const y = Number(at?.y);
    working.place({ name: "Test player", owner: TEST_SEAT.name, faction: "friend", ...(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {}) }, seat);
  }

  // Scrolling combat text (Foundry's, FG's token combat actions): damage and healing float off a token.
  // Hit points as they stand (wounds less temporary hit points, from its tracker entry or its record),
  // compared with the last look; a change floats to the GM, and to players where the tracker would show
  // them the numbers (their own, a friend's, or every creature's when the GM shows numbers). Never a
  // hidden token's.
  const lastHurt = new Map();
  function floatScan() {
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
          if (token.hidden) continue;
          const mine = token.owner !== "" && token.owner === client.name;
          const allowed = mine || (ally ? options.healthPc !== "off" && (options.ctHealthPc ?? "detailed") === "detailed" : options.healthNpc !== "off" && (options.ctHealthNpc ?? "status") === "detailed");
          if (!allowed) continue;
        }
        send(ws, { type: "float", tokenId: token.id, amount: -amount });
      }
    }
  }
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
    if (options.torchTimer === 0) return 0;
    const raw = options.torchTimer === undefined ? 60 : Number(options.torchTimer);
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
      send(ws, { type: "torches", torches: torchListFor(client), paused: Boolean(options.paused) });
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
        if (!options.paused && dt > 0) {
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
  const torchInterval = setInterval(() => syncTorches(false), 1000);
  torchInterval.unref?.();

  function sendMaps() {
    if (mapsPending) return;
    mapsPending = true;
    setImmediate(() => {
      mapsPending = false;
      floatScan();
      syncTorches(false);
      let explored = false;
      for (const [ws, client] of clients) {
        if (client.role !== "dm") {
          const hidden = hiddenFor(client);
          const view = hidden ? emptyView() : map.viewFor(seatOf(client), client.assetToken);
          send(ws, { type: "map", ...view });
          // Fog of war: what this player sees now joins what they have seen (kept here, sent to them alone).
          const remembers = options.tokenFog !== "off";
          if (!hidden && remembers && view.vision && map.explore(client.name, view.vision)) explored = true;
          if (!hidden) sendExplored(ws, client, map, remembers ? client.name : null);
          continue;
        }
        const working = gmMap();
        const view = working.viewFor(testing ? TEST_SEAT : previewing ? previewSeat() : seatOf(client), client.assetToken);
        send(ws, { type: "map", ...view, prep: working === prep ? working.scene()?.id ?? null : null, testing, previewing, previewAs: previewing ? previewAs : "", previewTokenId: previewing ? previewTokenId : "", sceneHidden: sceneHiddenNow() });
        // The GM's player vision preview shows every player's explored areas together (or that token/player's alone).
        const exploredKey = previewing ? (previewTokenId ? (working.tokens().find((t) => t.id === previewTokenId)?.owner || "") : previewAs || "*") : null;
        sendExplored(ws, client, working, exploredKey);
      }
      if (explored) onChange("table");
    });
  }
  // A seat's explored areas of the scene, sent when they change (not with every map).
  function sendExplored(ws, client, working, who) {
    const sceneId = working.scene()?.id ?? null;
    const key = who === null ? `${sceneId}|none` : `${sceneId}|${who}|${working.exploredVersion(who)}`;
    if (client.exploredKey === key) return;
    client.exploredKey = key;
    send(ws, { type: "explored", sceneId, polygons: who === null ? [] : working.exploredFor(who) });
  }

  // A token's tracker entry: the one tied to that very token, else (a token placed
  // before the fight) an entry of its record with no token of its own on this map.
  // Never another goblin's entry because they share the Goblin record.
  function entryOfToken(tokenId) {
    if (!tokenId) return null;
    const entries = combat.entries();
    const exact = entries.find((entry) => entry.tokenId === tokenId);
    if (exact) return exact;
    const token = map.tokens().find((item) => item.id === tokenId);
    if (!token?.recordId) return null;
    return entries.find((entry) => entry.recordId === token.recordId && !map.tokens().some((item) => item.id === entry.tokenId)) ?? null;
  }
  // A creature's token on the table map: its own, else its record's.
  function tokenOfEntry(entry) {
    return map.tokens().find((token) => token.id === entry.tokenId) ?? map.tokens().find((token) => entry.recordId && token.recordId === entry.recordId) ?? null;
  }
  async function castWithTemplate(who, power, at, seat, from, slot = 0) {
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

  function seatOf(client) {
    const color = prefs.get(prefsKey(client)).color;
    return { role: client.role, name: client.name, ...(color ? { color } : {}) };
  }

  // A secret line (FG's GM-only message: a hidden creature's turn) reaches the
  // GM, and the one seat it is shown to (shownTo).
  const sameName = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
  const seesLine = (client, line) => {
    // A self roll (Foundry's /selfroll) is the roller's alone.
    const sentIt = client.id === line.id || (typeof line.sentBy === "string" && line.sentBy === seatKey(client));
    if (line.self) return sentIt;
    // A line for the players a map is shared with (its doors): theirs and the GM's alone.
    if (Array.isArray(line.audience) && client.role !== "dm" && !line.audience.some((name) => sameName(name, client.name))) return false;
    // A whisper: who sent it, who it is to, and always the GM (mandatory).
    // Other players never see whispers they are neither sender nor recipient of.
    if (line.to)
      return (
        client.role === "dm" ||
        sentIt ||
        // To a seat by its name (a player, the GM's "GM"): that seat; otherwise to whoever holds the character of that name
        // (never falling back to a character when the target matches an account, lingering seat, or seated person).
        line.to.some((name) => sameName(name, client.name) || (!RESERVED_NAMES.has(String(name).toLowerCase()) && !isSeatOrAccountName(name) && records.list({ type: "character", owner: client.name }).some((record) => sameName(name, record.name))))
      );
    if (line.playersOnly) return client.role !== "dm";
    return !line.secret || client.role === "dm" || (line.shownTo && line.shownTo === client.name);
  };

  // FG's dice by type: a damage roll's dice in its damage type's colours, a creature's in its creature type's (the
  // table's typedDice, on by default), over the roller's own set.
  const TYPED_DAMAGE = {
    fire: { body: "#b3261e", ink: "#ffd27a", accent: "#ff8a3d", effect: "fire" },
    cold: { body: "#7fbfe6", ink: "#0b2340", accent: "#e6f6ff", effect: "frost" },
    lightning: { body: "#2b2f8f", ink: "#fff27a", accent: "#9fd0ff", effect: "spark" },
    thunder: { body: "#4a5a78", ink: "#e0e8ff", accent: "#9fb4d8", effect: "charge" },
    acid: { body: "#7fc93a", ink: "#132a06", accent: "#d8ff8a", effect: "wisp" },
    poison: { body: "#3f7a2a", ink: "#d6ffb0", accent: "#9ae66e", effect: "wisp" },
    necrotic: { body: "#18181f", ink: "#9bff9b", accent: "#4a6a4a", effect: "shadow" },
    radiant: { body: "#f2d35b", ink: "#5a3b00", accent: "#fff6c8", effect: "holy" },
    force: { body: "#7b3fc4", ink: "#f0e0ff", accent: "#c9a8ff", effect: "arcane" },
    psychic: { body: "#c94f9b", ink: "#ffffff", accent: "#ffb3e0", effect: "glow" },
  };
  const TYPED_CREATURE = {
    undead: TYPED_DAMAGE.necrotic,
    fiend: TYPED_DAMAGE.fire,
    celestial: TYPED_DAMAGE.radiant,
    aberration: TYPED_DAMAGE.psychic,
    fey: { body: "#3f9a5a", ink: "#f0ffe8", accent: "#b8ffcf", effect: "sparkles" },
    elemental: TYPED_DAMAGE.lightning,
    construct: { body: "#8a8f99", ink: "#1d2026", accent: "#d0d4da", effect: "none" },
    dragon: { body: "#7a1414", ink: "#ffd27a", accent: "#e0a030", effect: "embers" },
    ooze: TYPED_DAMAGE.acid,
    plant: { body: "#4f6b2a", ink: "#e8f5c8", accent: "#a6c46a", effect: "none" },
  };
  const typedLook = (base, tint) => (base && tint ? diceLook({ ...base, ...tint }) ?? base : base);
  function lookFor(entry, roller, hand) {
    const chosen = lookForOwn(entry, roller, hand);
    if (options.typedDice === false) return chosen;
    const label = String(entry.roll?.label ?? "");
    const kind = /\[TYPE:\s*([a-z]+)/i.exec(label)?.[1]?.toLowerCase();
    if (/^\[DAMAGE\]/.test(label) && kind && TYPED_DAMAGE[kind]) return typedLook(chosen ?? hand.look, TYPED_DAMAGE[kind]);
    // A creature's roll (the GM's, as a creature of the tracker or an NPC): its type's colours.
    const from = String(entry.roll?.by || entry.from || "");
    if (roller.role === "dm" && from && !/^\[DAMAGE\]/.test(label)) {
      const creature = records.list({ type: "npc" }).find((record) => sameName(record.name, from.replace(/\s+\d+$/, "")));
      const type = String(creature?.data?.type ?? "").toLowerCase().split(/[\s(]/)[0];
      if (TYPED_CREATURE[type]) return typedLook(chosen ?? hand.look, TYPED_CREATURE[type]);
    }
    return chosen;
  }
  // Which of the roller's dice sets a roll is thrown with: damage dice for a
  // damage roll; the GM's NPC dice for a roll as a creature (not the GM, not a
  // character); else their own.
  function lookForOwn(entry, roller, hand) {
    const label = String(entry.roll?.label ?? "");
    // Who the roll is for: a tracker roll names its actor (by); else who it is from. The tracker's own voice decides nothing.
    const from = String(entry.roll?.by || entry.from || "");
    // A character's own dice (the character tier, kept on its record) for a roll as that character.
    const character = from ? records.list({ type: "character" }).find((record) => sameName(record.name, from) && (roller.role === "dm" || sameName(record.owner, roller.name))) : null;
    const own = character?.data?.dice;
    const damage = /^\[DAMAGE\]/.test(label);
    if (own && damage && diceLook(own.damage)) return diceLook(own.damage);
    if (hand.looks?.damage && damage) return hand.looks.damage;
    if (own && diceLook(own.look)) return diceLook(own.look);
    const asCreature =
      roller.role === "dm" && from && !sameName(from, roller.name) && !/^(gm|dm|agent|combat)$/i.test(from) && !records.list({ type: "character" }).some((record) => sameName(record.name, from));
    if (hand.looks?.npc && asCreature) return hand.looks.npc;
    return hand.look ?? null;
  }

  // The record a chat line speaks for: its roll's actor or who it is from; a
  // character by name, or (from the GM's side) a creature in the fight or an NPC.
  const spokenArt = new Set();
  // A seat may have a record's pictures when it can see the record, a visible token of it is on the map, or it
  // speaks in chat (its card aside).
  const seesRecordArt = (client, record, card = false) =>
    Boolean(record) && (client.role === "dm" || canSee(record, seatOf(client)) || (!hiddenFor(client) && map.tokens().some((item) => item.recordId === record.id && !item.hidden)) || (!card && spokenArt.has(record.id)));
  // One of the campaign's own tokens or portraits (@campaign/) is a player's once the table uses it where they see
  // it: a record's token or portrait (its own, its race and class's, or its kind's), as the map and sheets show it.
  // A character's or the party's pictures show to the whole table (the party sheet, the character list). A WebM's
  // still (its .png beside it) goes with it.
  // A token's own picture (one picked at random from its record's folder) shows to everyone who sees the token.
  const campaignArtUsed = (client, wanted) =>
    (!hiddenFor(client) && map.tokens().some((token) => token.artId === wanted && !token.hidden)) ||
    records.list().some((record) => {
      const data = record.data ?? {};
      const pictures = [data.token, data.portrait, data.picture];
      const id = /\.png$/i.test(wanted) && pictures.includes(wanted.replace(/\.png$/i, ".webm")) ? wanted.replace(/\.png$/i, ".webm") : wanted;
      const named = pictures.includes(id);
      if (named && (record.type === "character" || record.type === "party")) return true;
      if (!named && record.type === "character" && artForCharacter(data) !== id) return false;
      // A creature's kind's picture shows on its tokens: only one with a token on the map is asked.
      if (!named && record.type !== "character" && !(!hiddenFor(client) && map.tokens().some((item) => item.recordId === record.id && !item.hidden) && ["token", "portrait"].some((kind) => art?.creature?.(record, record.id, kind) === id))) return false;
      return seesRecordArt(client, record);
    });
  function speakerRecord(entry, gmSide) {
    const name = String(entry.roll?.by || entry.from || "").trim();
    if (!name || /^(gm|dm|agent|combat|table|map|calendar|clocks)$/i.test(name)) return null;
    const character = records.list({ type: "character" }).find((record) => sameName(record.name, name));
    if (character) return character;
    if (!gmSide) return null;
    let fighting = null;
    try {
      fighting = combat.entries().find((item) => sameName(item.name, name) && item.recordId);
    } catch {
      /* the tracker is not made yet (a line while the table opens) */
    }
    const linked = fighting ? records.get(fighting.recordId) : null;
    if (linked) return linked;
    return records.list({ type: "npc" }).find((record) => sameName(record.name, name)) ?? null;
  }
  // A seat by who sits in it, not by its connection (new on every reload): the GM, or a player's name.
  const seatKey = (client) => (client.role === "dm" ? "@gm" : String(client.name ?? "").toLowerCase());
  // Manual dice for a sheet's or the tracker's roll: the faces the roller typed in go first (dice.force), any not used
  // are dropped after it; the rolls it made are marked [MANUAL].
  let manualNow = 0;
  // The host's draws when the typed faces went in (or at the last line marked): a line whose dice were not all typed
  // in says so.
  let manualDraws = 0;
  const manualOf = (msg, client) => {
    if (client && client.role !== "dm" && !options.allowPlayerManualDice) return [];
    return Array.isArray(msg.manual) ? msg.manual.slice(0, 40).map((value) => Math.round(Number(value))).filter((value) => Number.isFinite(value) && value >= 1 && value <= 100) : [];
  };
  async function withManual(msg, go, client = null) {
    const faces = manualOf(msg, client);
    if (!faces.length) return go();
    dice.clearForced?.();
    dice.force(faces);
    if (!manualNow) manualDraws = dice.hostDraws?.() ?? 0;
    manualNow++;
    try {
      return await go();
    } finally {
      manualNow--;
      dice.clearForced?.();
    }
  }
  function addChat(entry) {
    if (manualNow && entry.roll && !/\[MANUAL/.test(String(entry.roll.label ?? ""))) {
      const draws = dice.hostDraws?.() ?? 0;
      const mixed = draws > manualDraws;
      manualDraws = draws;
      entry.roll = { ...entry.roll, label: `${String(entry.roll.label ?? "")} ${mixed ? "[MANUAL, some dice the host's]" : "[MANUAL]"}`.trim() };
    }
    // The roller's roll mode (the chat bar's): the GM and them, the GM alone, or them alone.
    const asked = entry.roll && !entry.secret && !entry.self && !entry.to && !entry.tower ? modifiers.modeNow() : null;
    if (asked) {
      const { mode, seat } = asked;
      if (mode === "self") Object.assign(entry, { self: true, id: seat.id });
      else if (mode === "gm") Object.assign(entry, { secret: true, ...(seat.gm ? {} : { shownTo: seat.name }) });
      else if (mode === "blind") {
        entry.secret = true;
        // The roller sees only that it was rolled (Foundry's blind roll).
        if (!seat.gm) {
          const ws = [...clients.entries()].find(([, client]) => client.id === seat.id)?.[0];
          if (ws) send(ws, { type: "chat", id: seat.id, from: entry.from, text: `[BLIND] ${String(entry.roll.label ?? "").slice(0, 120)} [${entry.roll.formula}]`.replace(/\s+/g, " "), at: Date.now(), tower: true });
        }
      }
    }
    if (!entry.sentBy) {
      const sender = [...clients.values()].find((client) => client.id === entry.id);
      if (sender) entry.sentBy = seatKey(sender);
    }
    // A roll goes out with the throw its roller just made, for the 3D dice.
    // (A tracker's roll is the agent's: it is thrown by the seat that just asked for it.)
    if (entry.roll) {
      // An agent's roll (it acts as the GM) is thrown with the GM's dice: the characters' own, the creatures', the damage set.
      const agentRoll = entry.id === "agent" || /^(agent|combat)$/i.test(String(entry.from ?? ""));
      const roller =
        [...clients.values()].find((client) => client.id === entry.id) ??
        (asking && Date.now() - asking.at < 1500 ? asking.client : null) ??
        (agentRoll ? [...clients.values()].find((client) => client.role === "dm") ?? null : null);
      // The GM's sets from their saved settings when their screen has not rolled yet (no hand to remember).
      const saved = !roller?.hand && agentRoll && roller ? prefs.get(prefsKey(roller)) : null;
      const hand = roller?.hand ?? (saved ? { look: diceLook(saved.look), looks: { npc: diceLook(saved.npc), damage: diceLook(saved.damage) }, at: 0 } : null);
      if (hand && Date.now() - hand.at < 4000 && hand.throw) entry.roll.throw = hand.throw;
      const look = hand ? lookFor(entry, roller, hand) : null;
      if (look) entry.roll.look = look;
    }
    // A trigger's sound goes with the line: every seat that sees it hears it (as its result shows).
    if (sounds && !entry.sound) {
      const found = soundFor(entry, triggersNow(), sounds);
      const hidden = Boolean(entry.secret || entry.self || entry.tower || /^\[(TOWER|BLIND)\]/i.test(String(entry.roll?.label ?? "")));
      // Behind-the-screen / dice-tower rolls NEVER announce a Nat 20 crit or Nat 1 fumble cue.
      const isCritOrFumble = Boolean(found && /\/(Critical Hit|Fumble)\b|\/(Crit|Fumble)\//i.test(found.id));
      const combatLine = /^\[(ATTACK|DAMAGE|HEAL|INIT|SHIP ATTACK|SHIP DAMAGE)\]/.test(String(entry.roll?.label ?? ""));
      const allowed = !hidden || (!isCritOrFumble && (options.soundHidden === "all" || (options.soundHidden === "combat" && combatLine)));
      const folder = found ? found.id.split("/").slice(0, -1).join("/") : "";
      const again = found && Date.now() - (lastSound.get(folder) ?? 0) < options.soundRepeat * 1000;
      if (found && allowed && !again) {
        entry.sound = found.id;
        lastSound.set(folder, Date.now());
      }
      // A weapon's blow landing: the clang, jangle or thud of what the target wears, after the line's own sound.
      const impact = allowed ? impactFor(entry, sounds, (name) => {
        const fighting = combat.entries().find((item) => item.name === name);
        return records.get(fighting?.recordId ?? "") ?? map.tokens().map((token) => records.get(token.recordId ?? "")).find((record) => record?.name === name) ?? null;
      }) : null;
      if (impact) entry.impact = impact;
    }
    // What the GM's seat (or the GM's agent) says carries the GM's chat picture.
    const speaker = [...clients.values()].find((client) => client.id === entry.id);
    if (speaker?.role === "dm" || (entry.id === "agent" && ["Agent", "GM", "DM"].includes(entry.from))) entry.gm = true;
    // Who speaks (FG's chat portrait): a character, or a creature the GM speaks or rolls as (/id, the tracker).
    if (!entry.recordId && entry.kind !== "story") {
      const found = speakerRecord(entry, speaker?.role === "dm" || entry.id === "agent" || entry.id === "table");
      if (found) {
        entry.recordId = found.id;
        // Its art is the players' to fetch only when they see the line (not a secret roll as a hidden creature).
        if (!entry.self && (!entry.secret || entry.shownTo)) spokenArt.add(found.id);
        if (speaker && speaker.role !== "dm") speaker.lastSpokenAs = found.id;
      }
    }
    // A player speaking as themselves: their character's token beside the line (as the GM has the GM icon):
    // the one they last spoke as, else their first.
    if (!entry.recordId && speaker && speaker.role !== "dm" && entry.kind !== "story") {
      const theirs = records.list({ type: "character", owner: speaker.name });
      const icon = theirs.find((record) => record.id === speaker.lastSpokenAs) ?? theirs[0];
      if (icon) {
        entry.iconRecord = icon.id;
        spokenArt.add(icon.id);
      }
    }
    chat.push(entry);
    if (chat.length > MAX_CHAT) chat.shift();
    // Secret / behind-the-screen / Dice Tower rolls: players who cannot see the result still see
    // dark unmarked Shadow Dice tumble across the table (ZERO values, totals, or crit/fumble cues sent!).
    const shadowSides =
      entry.roll && entry.secret && !entry.self
        ? (Array.isArray(entry.roll.terms) ? entry.roll.terms : [])
            .filter((t) => t && t.kind === "dice")
            .flatMap((t) => {
              const count = Math.min(20, Math.max(0, Array.isArray(t.rolls) ? t.rolls.length : Number(t.count) || 0));
              const sides = t.fate ? -1 : Number(t.sides) || 0;
              return sides ? Array.from({ length: count }, () => sides) : [];
            })
            .slice(0, 20)
        : [];
    for (const [ws, client] of clients) {
      if (seesLine(client, entry)) {
        send(ws, forPlayer(client, heard(client, { type: "chat", ...entry })));
      } else if (shadowSides.length > 0 && client.joined) {
        send(ws, { type: "shadow-roll", sides: shadowSides, ...(entry.roll.throw ? { throw: entry.roll.throw } : {}) });
      }
    }
    if (options.combatVfx?.mode && options.combatVfx.mode !== "off") {
      const currentScene = map.scene?.();
      if (currentScene) {
        const vfx = vfxForChat(entry, {
          options,
          tokens: map.tokens(),
          combatEntries: combat.entries(),
          templates: map.templates?.() ?? [],
          sceneId: currentScene.id,
          gridSize: currentScene.grid?.size ?? 70,
        });
        if (vfx) emitCombatVfx(vfx);
      }
    }
    onChange("table");
    return entry;
  }

  let sharedSent = "";
  function shelfChanged() {
    bumpShelf();
    for (const [ws, client] of clients) send(ws, { type: "books", ...shelfView(client) });
    // A book shared with the players, or no longer: their records follow (its classes, species, equipment).
    const sharedNow = [...shelf.shared].filter((id) => shelf.active.has(id)).sort().join("|");
    if (sharedNow !== sharedSent) {
      sharedSent = sharedNow;
      for (const [ws, client] of clients) if (client.joined) send(ws, { type: "records", records: records.list({ seat: seatOf(client) }).map((record) => recordFor(record, seatOf(client))) });
    }
    onChange("table");
  }
  function bookFor(book) {
    const info = books?.info(book);
    if (!info) throw new Error(`No book "${book}".`);
    if (!fits(info)) throw new Error(`${info.title} is for ${info.ruleset || "another game"}, not this campaign's ${ruleset}.`);
    return info;
  }
  // Active for this campaign (FG's Activation): its records (races, classes,
  // gear, spells, monsters) are loaded into the campaign, as FG makes an active
  // module's records available, and taken out again when it is made inactive.
  // A book the players may read starts shared with them; the GM's books not.
  // Only what the rules use (classes and races, powers, the game's settings,
  // items, creatures): the book's pages, pictures, tables and encounters are
  // read from the module itself (the Books window), as FG reads them, never
  // copied into the campaign (they made it tens of MB, sent to every player).
  const GM_SEAT = { role: "dm", name: "GM" };
  // The games registered from packs (their definitions), for the welcome.
  function packGamesNow() {
    try {
      return require("../shared/rulesets/registry.mjs").packGames();
    } catch {
      return [];
    }
  }
  // Quests and locations too (small; FG lists an active module's in its Quests and Locations): in the Records
  // window's lists under the book, a quest dropped on the party's XP tab.
  const RULES_TYPES = new Set(["siegepackage", "siegepower", "siegegame", "item", "itemtemplate", "npc", "vehicle", "spell", "pregencharsheet", "cairntable", "fateskill", "fatestunt", "ironmove", "ironasset", "ironoracle", "irondelve", "playbook", "crewtype", "forgedtable", "quest", "location", ...require("./dnd5e.cjs").TYPES_5E]);
  // Kinds the campaign came to load after a book's records were first loaded (the Item Forge's templates, a book's
  // quests and locations): read once more for a book loaded before, if it has none of them yet (once a run; added to
  // its records, the rest kept).
  const LATER_TYPES = new Set(["itemtemplate", "quest", "location"]);
  const laterRead = new Set();
  function loadRecords(info) {
    const file = books?.file?.(info.id);
    if (!file) return;
    const had = records.list({ source: info.name });
    // The reader, and the book as it is on disk: a newer reader, or the pack itself changed since (a creature given
    // its token art in the pack), reads its rules records again.
    let edition = "";
    try {
      const stat = require("node:fs").statSync(file);
      edition = `|${stat.size}-${Math.round(stat.mtimeMs)}`;
    } catch {
      /* not a file: the reader alone */
    }
    const reader = `${require("./importers/fgModule.cjs").converterVersion}${edition}`;
    // Read by an older reader (or never stamped): its rules records are read again whole, so what the reader now
    // makes (a 2014 race's subraces as records) reaches a campaign that made the book active before.
    if (had.length && shelf.readWith[info.id] !== reader) {
      try {
        importModule(records, GM_SEAT, file, { only: new Set([...RULES_TYPES, ...LATER_TYPES]) });
        shelf.readWith[info.id] = reader;
        laterRead.add(info.id);
      } catch {
        /* as below */
      }
      return;
    }
    shelf.readWith[info.id] = reader;
    // An earlier, fuller load: take out what the rules do not use.
    for (const record of had) if (!RULES_TYPES.has(record.type)) records.remove(record.id, GM_SEAT);
    if (had.some((record) => RULES_TYPES.has(record.type))) {
      const missing = new Set([...LATER_TYPES].filter((type) => !had.some((record) => record.type === type)));
      if (missing.size && !laterRead.has(info.id)) {
        laterRead.add(info.id);
        try {
          importModule(records, GM_SEAT, file, { only: missing, keep: true });
        } catch {
          /* as below */
        }
      }
      return;
    }
    try {
      importModule(records, GM_SEAT, file, { only: RULES_TYPES });
    } catch {
      /* a module whose records cannot be read is still a book to read */
    }
  }
  // Its module converted first (off this thread, once), so its records load in milliseconds.
  // A book's sounds and music into the GM's sound library for good (bought, they are the GM's to use):
  // music to Music, a loop (ambient, atmosphere) to Ambience, the rest to Effects, each in a folder named
  // for the book (and its own folder in it); the same file is never added twice.
  function keepBookSounds(info) {
    if (!sounds?.keep || !books?.contents || !books?.media) return [];
    let listed = [];
    try {
      listed = (books.contents(info.id).media ?? []).filter((item) => /\.(mp3|ogg|oga|wav|m4a|flac|opus|webm)$/i.test(item.file));
    } catch {
      return [];
    }
    const kept = [];
    for (const item of listed) {
      const found = books.media(info.id, item.file);
      if (!found?.bytes) continue;
      const words = item.file.toLowerCase();
      const kind = item.kind === "Music" || /\bmusic\b/.test(words) ? "music" : /ambien|atmos|loop|background/.test(words) ? "ambience" : "sfx";
      const inner = path.dirname(item.file).split(/[\\/]+/).filter((part) => part && part !== "." && !/^(sounds?|music|audio|ambien\w*|sfx|effects?)$/i.test(part));
      try {
        const done = sounds.keep(kind, [info.title || info.name, ...inner].join("/"), path.basename(item.file), found.bytes);
        if (done) kept.push(done.id);
      } catch {
        /* a sound the library refuses (too big) stays in the book */
      }
    }
    return kept;
  }
  async function activateBook(book, on = true) {
    const info = bookFor(book);
    if (on && !shelf.active.has(info.id)) {
      const file = books?.file?.(info.id);
      if (file) await prepareModule(file);
      shelf.dismissed.delete(info.id);
      shelf.active.add(info.id);
      if (info.forPlayers || info.players) shelf.shared.add(info.id);
      bumpShelf();
      loadRecords(info);
      applyGameStores();
      keepBookSounds(info);
      // A world's book brings its calendar: Mystara the Thyatian, a Greyhawk book the Common Year.
      const world = settingCalendar(info);
      if (world && calendar.persisted().id !== world) calendar.set({ id: world }, GM_SEAT);
    } else if (!on) {
      shelf.active.delete(info.id);
      shelf.shared.delete(info.id);
      if (info.autoLoad) shelf.dismissed.add(info.id);
      bumpShelf();
      for (const record of records.list({ source: info.name })) records.remove(record.id, GM_SEAT);
      applyGameStores();
    }
    shelfChanged();
    return shelfView();
  }
  // A 5E character's numbers are worked out by its rules (derive) and kept; when the campaign opens they are worked
  // out once more, so a sheet saved before the rules gained a figure (speed's total) shows it without an edit.
  setImmediate(() => {
    const dnd5e = require("./dnd5e.cjs");
    const characters = records.list({ type: "character" }).filter((record) => dnd5e.is5e(record));
    if (!characters.length) return;
    dnd5e
      .rules5e()
      .then((rules) => {
        for (const record of characters) {
          const now = records.get(record.id);
          if (!now) continue;
          const fresh = rules.derive(structuredClone(now.data));
          if (JSON.stringify(fresh) !== JSON.stringify(now.data)) records.update(record.id, { data: fresh }, GM_SEAT, { replace: true });
        }
      })
      .catch(() => undefined);
  });
  // The books already active when the campaign opens have their records too:
  // after the table is open, a book at a time, so Play never waits for them.
  const pendingBooks = [...shelf.active];
  const loadNextBook = async () => {
    const id = pendingBooks.shift();
    if (id === undefined) return;
    const info = books?.info(id);
    if (info && fits(info) && shelf.active.has(id)) {
      const file = books?.file?.(info.id);
      if (file) await prepareModule(file);
      // Deactivated while it waited (or was prepared): its records are not brought back.
      if (shelf.active.has(id)) {
        loadRecords(info);
        applyGameStores();
        // Its sounds kept in the library too (a book made active before the library kept them).
        keepBookSounds(info);
      }
    }
    setTimeout(loadNextBook, 50);
  };
  if (pendingBooks.length > 0 && books) setTimeout(loadNextBook, 300);
  // The players may read it, or not (it is made active too). Never an
  // adventure: the players see its pictures and maps, as the GM shows them.
  // FG's module sets (its Modules window's export and import): the books active in this campaign and those shared with
  // the players, kept by name with the GM (any campaign of the game may apply a set); applying one makes active and
  // shares what it names and makes inactive the rest, as FG's import loads and unloads; a book not on this computer is
  // said. list; save (name); apply (name); remove (name).
  async function moduleSet(args = {}) {
    const action = String(args.action ?? "list");
    const sets = prefs.get("@gm").moduleSets ?? {};
    const name = String(args.name ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
    const mine = Object.entries(sets).filter(([, set]) => !set.ruleset || set.ruleset === ruleset).map(([setName, set]) => ({ name: setName, active: set.active, shared: set.shared }));
    if (action === "list") return { sets: mine };
    if (!name) throw new Error("Name the set.");
    // A book still on this computer (a campaign may list one active whose file is gone).
    const onShelf = (id) => Boolean(books?.info?.(id));
    if (action === "save") {
      prefs.set("@gm", { moduleSets: { [name]: { ruleset, active: [...shelf.active].filter(onShelf), shared: [...shelf.shared].filter((id) => shelf.active.has(id) && onShelf(id)) } } });
      return { saved: name, active: [...shelf.active].filter(onShelf).length, sets: (await moduleSet({ action: "list" })).sets };
    }
    if (action === "remove") {
      if (!sets[name]) throw new Error(`No set "${name}".`);
      prefs.set("@gm", { moduleSets: { [name]: null } });
      return { removed: name };
    }
    if (action === "apply") {
      const set = sets[name];
      if (!set) throw new Error(`No set "${name}".`);
      const known = (id) => books?.info?.(id) && fits(books.info(id));
      const missing = set.active.filter((id) => !known(id));
      const wanted = set.active.filter(known).map((id) => books.info(id).id);
      for (const id of [...shelf.active]) {
        if (wanted.includes(id)) continue;
        if (onShelf(id)) await activateBook(id, false);
        else {
          // Gone from this computer: it is no longer active.
          shelf.active.delete(id);
          shelf.shared.delete(id);
          bumpShelf();
          shelfChanged();
        }
      }
      for (const id of wanted) if (!shelf.active.has(id)) await activateBook(id, true);
      for (const id of wanted) {
        const share = set.shared.includes(id);
        if (share !== shelf.shared.has(id)) await shareBook(id, share).catch(() => undefined);
      }
      return { applied: name, active: [...shelf.active], shared: [...shelf.shared], missing };
    }
    throw new Error("A module set: list, save, apply or remove.");
  }
  async function shareBook(book, on = true) {
    const info = bookFor(book);
    if (on && info.adventure) throw new Error(`${info.title} is an adventure, the GM's alone. Show the players its pictures and maps instead.`);
    if (on && !info.hasBook) throw new Error(`${info.title} has no book to read.`);
    // Made active the whole way (its records, its world's calendar) before it is shared.
    if (on && !shelf.active.has(info.id)) await activateBook(info.id, true);
    if (on) shelf.shared.add(info.id);
    else shelf.shared.delete(info.id);
    bumpShelf();
    shelfChanged();
    return shelfView();
  }
  // to: the players it is shown to (FG's share with one); none, everyone. Shown
  // again to more players, it is theirs too; shown to everyone, it is everyone's.
  function showImage(book, file, name, to) {
    // "@own": one of the campaign's own pictures (a handout the GM added to Images, or a map of the GM's).
    if (book === "@own" ? !ownMapFile(file) : !books?.picture(book, file)) throw new Error(book === "@own" ? "There is no such picture of the campaign's." : "There is no such picture in that book.");
    const names = Array.isArray(to) ? [...new Set(to.map((item) => text(item, "").slice(0, 24)).filter(Boolean))].slice(0, 32) : null;
    const existing = shelf.images.find((item) => item.book === book && item.file === file);
    const shown = existing ?? { id: crypto.randomBytes(6).toString("hex"), book, file: String(file), name: text(name, "Picture").slice(0, 120), at: Date.now() };
    if (!names || !names.length) delete shown.to;
    else if (!existing || Array.isArray(existing.to)) shown.to = [...new Set([...(existing?.to ?? []), ...names])];
    if (!existing) shelf.images = [...shelf.images, shown].slice(-40);
    shelfChanged();
    for (const [ws, client] of clients) if (seesImage(client, shown)) send(ws, { type: "image-shown", id: shown.id });
    return shown;
  }
  function hideImage(id) {
    shelf.images = id === "all" ? [] : shelf.images.filter((item) => item.id !== id);
    shelfChanged();
    return shelfView();
  }

  // A record's words as the players know it (an unidentified item as they see it), for the GM's Share.
  function sharedText(link) {
    if (!["record", "sheet", "note"].includes(link.kind)) return null;
    const record = records.get(link.record);
    if (!record) return null;
    const seen = require("./records.cjs").viewFor(record, { role: "player", name: "" });
    const data = seen.data ?? {};
    const words = [data.description, data.text, data.notes, data.nonid_notes, data.summary].find((value) => typeof value === "string" && value.trim()) ?? "";
    const { sanitizeFormatted } = require("../shared/text/formatted.mjs");
    return { name: String(seen.name ?? "").slice(0, 120), type: record.type, text: sanitizeFormatted(String(words), 6000) };
  }

  function chatFor(client) {
    const since = chatCleared.get(clearKey(client)) ?? 0;
    return chat
      .filter((line) => (line.at ?? 0) > since && seesLine(client, line))
      .slice(-JOIN_CHAT)
      .map((line) => heard(client, line));
  }

  // label: what the roll is for ("Strength check"). from: who rolled.
  // tag: the asker's own marker (a wizard waiting for its roll), echoed back.
  // extra: what an action adds to its roll card (an attack's HIT or MISS, its target).
  // secret: the GM's only, or shown to that one seat too (a name).
  function rollDice(formula, label, from, id, tag, secret = false, extra = null) {
    // The seat's modifier stack, by what the label says the roll is (none for hit points, ongoing damage...).
    // modKind: a plain roll (the tray, /roll) says so, whatever its label's words.
    const result = actRoll(formula, extra?.mods === false ? "none" : extra?.modKind ?? modifierKind(label), String(label ?? ""));
    if (extra && ("mods" in extra || "modKind" in extra)) {
      extra = { ...extra };
      delete extra.mods;
      delete extra.modKind;
    }
    label = edgeTagged(result, label);
    const roll = { ...result, label: text(label, "").slice(0, 160), ...(tag ? { tag: text(tag, "").slice(0, 80) } : {}), ...(extra ?? {}) };
    addChat({ id, from, text: "", roll, at: Date.now(), ...(secret ? { secret: true } : {}), ...(typeof secret === "string" ? { shownTo: secret } : {}) });
    return roll;
  }

  // Each seat hears only about records it may see. A record that stops being
  // visible to a seat is removed from that seat.
  records.subscribe(({ kind, record, before }) => {
    for (const [ws, client] of clients) {
      const seat = seatOf(client);
      const sees = kind === "upsert" && records.seenBy(record, seat);
      if (sees) send(ws, { type: "record", record: recordFor(record, seat) });
      else if ((before && records.seenBy(before, seat)) || kind === "delete") send(ws, { type: "record-gone", id: record.id });
    }
    // A token's health dot follows its record.
    if (map.tokens().some((token) => token.recordId === record.id)) sendMaps();
    if (record.id === party.PARTY_ID || record.type === "character") sendParty();
    if (record.type === "character" || before?.type === "character") sendRoster();
    // Concentration ended on the sheet (or a card, or a long rest): its effects end too.
    if (kind === "upsert" && record.type === "character" && String(before?.data?.concentration ?? "").trim() && !String(record.data?.concentration ?? "").trim()) combat.concentrationCleared(record.id);
    if (combat.entries().some((entry) => entry.recordId === record.id)) sendCombat();
  });

  // Pictures for image layers that came with a map (an FG module's layers, a
  // bundle's tiles): copied into the tile library once, then placed by id.
  function storeTiles(list) {
    if (!tiles || !Array.isArray(list)) return [];
    const out = [];
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const { bytes, file, ...tile } = entry;
      try {
        if (bytes && file) out.push({ ...tile, src: tiles.add(file, Buffer.from(bytes)).id });
        else if (tile.src && tiles.has(tile.src)) out.push(tile);
      } catch {
        /* a picture the library refuses (too big, not a picture) is left off */
      }
    }
    return out;
  }

  // The campaign's own maps (a picture of the GM's, made a map in Map Studio or
  // from Assets): its file in the campaign's Maps folder, its master by a scene
  // id from its name, so it is one map wherever it is opened.
  const ownMapId = (file) => `own-${String(file).toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;
  const ownMapFile = (file) => {
    const name = path.basename(String(file ?? ""));
    if (!ownMaps || !/\.(png|jpe?g|webp)$/i.test(name)) return null;
    const full = path.join(ownMaps.folder(), name);
    return fs.existsSync(full) ? full : null;
  };
  const gmOf = (url) => {
    const token = url.searchParams.get("token") || "";
    const client = token ? [...clients.values()].find((item) => item.assetToken === token) : null;
    return client?.role === "dm" ? client : null;
  };

  const onRequest = (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    // One of the campaign's own maps: its picture (the painted one when Map Studio painted it), or as a map bundle.
    if (req.method === "GET" && (url.pathname === "/table/own-map" || url.pathname === "/table/own-picture")) {
      const file = ownMapFile(url.searchParams.get("file"));
      // A player sees one of the campaign's own pictures once the GM has shared it with them (a handout).
      const asker = (() => {
        const token = url.searchParams.get("token") || "";
        return token ? [...clients.values()].find((item) => item.assetToken === token) ?? null : null;
      })();
      const sharedOwn = Boolean(asker && file && url.pathname === "/table/own-picture" && shelf.images.some((item) => item.book === "@own" && item.file === url.searchParams.get("file") && seesImage(asker, item)));
      if ((!gmOf(url) && !sharedOwn) || !file) {
        res.writeHead(gmOf(url) || sharedOwn ? 404 : 403, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      const id = ownMapId(path.basename(file));
      const painted = studioPicture?.(id) ?? null;
      const picture = painted ?? fs.readFileSync(file);
      const ext = painted ? ".webp" : path.extname(file).toLowerCase();
      if (url.pathname === "/table/own-picture") {
        res.writeHead(200, { "Content-Type": { ".png": "image/png", ".webp": "image/webp" }[ext] ?? "image/jpeg", "Cache-Control": "no-store" });
        res.end(picture);
        return;
      }
      require("sharp")(picture, { limitInputPixels: 200_000_000 })
        .metadata()
        .then((meta) => {
          const { zipSync, strToU8 } = require("fflate");
          const name = path.basename(file).replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || "Map";
          const scene = { _id: id, name, width: meta.width, height: meta.height, padding: 0, backgroundColor: "#000000", grid: { size: 100, type: 1, distance: 5, units: "ft", color: "#000000", alpha: 0.25 }, background: { src: `map${ext}` }, walls: [], lights: [], tokens: [], notes: [] };
          const bytes = zipSync({ "bundle.json": strToU8(JSON.stringify({ adventureData: { name, scenes: [scene] } })), [`map${ext}`]: new Uint8Array(picture) }, { level: 0 });
          res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": bytes.length, "Cache-Control": "no-store" });
          res.end(Buffer.from(bytes));
        })
        .catch(() => {
          res.writeHead(415, { "Cache-Control": "no-store" });
          res.end("That picture could not be read.");
        });
      return;
    }
    // An FG module's maps as a map bundle, for the GM's Library (its scenes' pins and FX seeded here).
    if (req.method === "GET" && url.pathname === "/table/fg-maps") {
      const token = url.searchParams.get("token") || "";
      const client = token ? [...clients.values()].find((item) => item.assetToken === token) : null;
      if (!client || client.role !== "dm") {
        res.writeHead(403, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      // The book by id, name or title, as the Library reads it (the shelf's file); active books only.
      const asked = String(url.searchParams.get("module") || "");
      if (books && !activeBookId(asked)) {
        res.writeHead(403, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        res.end(`${books?.info(asked)?.title ?? (asked.split(/[\\/]/).pop() || "That book")} is not active in this campaign: make it active in Modules first.`);
        return;
      }
      const wanted = require("./library.cjs").resolved(asked);
      prepareModule(wanted).then(() => {
      try {
        const { fgModuleBundle } = require("./importers/fgMaps.cjs");
        // One map (the Library's choice), or the module's maps.
        const one = String(url.searchParams.get("only") || "");
        const file = String(url.searchParams.get("file") || "").slice(0, 300);
        // An image Map Studio painted shows its painted picture, wherever it is opened.
        const picture = (id) => studioPicture?.(id) ?? null;
        const bundle = fgModuleBundle(wanted, file ? { file, all: true, picture, ...(one ? { only: [one] } : {}) } : one ? { only: [one], all: true, picture } : { picture });
        for (const [id, extra] of Object.entries(bundle.extras)) map.seed(id, { ...extra, tiles: storeTiles(extra.tiles) });
        res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": bundle.bytes.length, "Cache-Control": "no-store" });
        res.end(Buffer.from(bundle.bytes));
      } catch (error) {
        res.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        res.end(error instanceof Error ? error.message : "No maps.");
      }
      }).catch((error) => {
        // The book could not be made ready: answered, never left hanging.
        if (res.headersSent) return res.end();
        res.writeHead(500, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        res.end(error instanceof Error ? error.message : "The book could not be read.");
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/table/image") {
      const token = url.searchParams.get("token") || "";
      const asker = token.length > 0 ? [...clients.values()].find((client) => client.assetToken === token) : null;
      // A player is never sent the picture of a map the GM has not shared with them (Share off, or shared with others).
      // A picture the GM preloaded is asked for by its hash (v); else the table's own.
      // Never serve a different scene's bytes when the caller requested a specific content hash.
      const wantedHash = url.searchParams.get("v") || "";
      const isContentHash = /^[a-f0-9]{16}$/.test(wantedHash);
      const pre = preloaded && wantedHash === preloaded.hash && (!image || image.hash !== wantedHash) ? preloaded : null;
      const live = image && (!isContentHash || image.hash === wantedHash) ? image : null;
      const allowed = Boolean(asker) && (asker.role === "dm" || Boolean(pre) || !hiddenFor(asker));
      const served = pre ?? live;
      if (!allowed || !served) {
        res.writeHead(404, { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" });
        res.end();
        return;
      }
      const etag = served.etag || (served.etag = `"${served.bytes.length}-${crypto.createHash("sha1").update(served.bytes.subarray(0, 65536)).digest("hex").slice(0, 12)}"`);
      if (req.headers["if-none-match"] === etag && !req.headers.range) {
        res.writeHead(304, { ETag: etag, "Cache-Control": "private, max-age=3600", "Access-Control-Allow-Origin": "*" });
        res.end();
        return;
      }
      // An animated map is a video: the browser asks for it in ranges to play and loop it.
      const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
      if (range && (range[1] || range[2])) {
        const size = served.bytes.length;
        const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
        if (start >= size || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${size}`, "Access-Control-Allow-Origin": "*" });
          res.end();
          return;
        }
        res.writeHead(206, { "Content-Type": served.mime, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes", ETag: etag, "Cache-Control": "private, max-age=3600", "Access-Control-Allow-Origin": "*" });
        res.end(served.bytes.subarray(start, end + 1));
        return;
      }
      res.writeHead(200, {
        "Content-Type": served.mime,
        "Content-Length": served.bytes.length,
        "Accept-Ranges": "bytes",
        ETag: etag,
        "Cache-Control": "private, max-age=3600",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(served.bytes);
      return;
    }
    // The art library: a list for the pickers, and the files themselves.
    // The GM's FG character wizards' pictures (electron/wizardArt.cjs), to every seat.
    if (req.method === "GET" && url.pathname === "/wizard-art") {
      const token = url.searchParams.get("token") || "";
      const allowed = token.length > 0 && [...clients.values()].some((client) => client.assetToken === token);
      const ext = url.searchParams.get("ext") || "";
      const file = url.searchParams.get("file") || "";
      const art = require("./wizardArt.cjs");
      const found = allowed ? art.wizardArt(ext, file) : null;
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      // ink=1: a page's art as ink on nothing, for the wizard's dark page (electron/inkArt.cjs).
      void (url.searchParams.get("ink") === "1" ? art.wizardArtInked(ext, file, found) : Promise.resolve(found)).then((picture) => {
        res.writeHead(200, { "Content-Type": picture.mime, "Content-Length": picture.bytes.length, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" });
        res.end(picture.bytes);
      }, () => {
        if (res.headersSent) return res.end();
        res.writeHead(500, { "Cache-Control": "no-store" });
        res.end();
      });
      return;
    }
    // The GM's FG character wizards' words (electron/extLua.cjs): a call of the
    // extension's own script, its icon names resolved to pictures (files).
    if (req.method === "GET" && url.pathname === "/wizard-text") {
      const token = url.searchParams.get("token") || "";
      const allowed = token.length > 0 && [...clients.values()].some((client) => client.assetToken === token);
      let body = null;
      try {
        const ext = url.searchParams.get("ext") || "";
        const { callExtension, iconFile, extensionString } = require("./extLua.cjs");
        const fn = url.searchParams.get("fn") || "";
        const args = JSON.parse(url.searchParams.get("args") || "[]");
        // "@string": one of the extension's strings by name.
        const values = !allowed ? null : fn === "@string" ? [extensionString(ext, String(args[0] ?? ""))] : callExtension(ext, fn, args);
        if (values) body = { values, files: values.map((value) => (value ? iconFile(ext, value) : null)) };
      } catch {
        body = null;
      }
      res.writeHead(body ? 200 : 404, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": body ? "private, max-age=3600" : "no-store" });
      res.end(JSON.stringify(body ?? { values: [] }));
      return;
    }
    // A seat's own portrait or token from their computer (the art picker's From my computer): kept with the
    // campaign under their name, and in the art library, so everyone at the table sees it.
    if (req.method === "POST" && url.pathname === "/art/upload") {
      const token = url.searchParams.get("token") || "";
      const client = token ? [...clients.values()].find((item) => item.assetToken === token) : null;
      const answer = (code, body) => {
        if (res.headersSent) return;
        res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(body));
      };
      const kind = url.searchParams.get("kind") === "token" ? "token" : "portrait";
      const given = String(url.searchParams.get("name") || "");
      const ext = path.extname(given).toLowerCase();
      if (!client || !art?.idOf || !playerArt) return answer(404, { error: "Pictures cannot be added here." });
      if (!UPLOAD_KINDS[ext]) return answer(415, { error: "A portrait is a PNG, WebP, JPEG or GIF picture, or a WebM video." });
      const chunks = [];
      let size = 0;
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > UPLOAD_MAX) {
          answer(413, { error: "That file is too big (25 MB at most)." });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (size > UPLOAD_MAX) return;
        const bytes = Buffer.concat(chunks);
        if (!UPLOAD_KINDS[ext](bytes)) return answer(415, { error: "That file is not the picture its name says." });
        const clean = (value, fallback, length) => String(value).replace(/[^\p{L}\p{N} _.,()'-]/gu, "").replace(/^[.\s]+/, "").trim().slice(0, length) || fallback;
        const who = clean(client.role === "dm" ? "GM" : client.name, "Player", 40);
        const base = clean(path.basename(given, path.extname(given)), kind, 80);
        try {
          const dir = path.join(playerArt.folder(kind), who);
          fs.mkdirSync(dir, { recursive: true });
          if (fs.readdirSync(dir).length >= UPLOAD_PER_SEAT) return answer(409, { error: `You have ${UPLOAD_PER_SEAT} pictures here already: ask the GM to tidy them (Folders).` });
          let file = `${base}${ext}`;
          for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${base} ${n}${ext}`;
          fs.writeFileSync(path.join(dir, file), bytes);
          const id = art.idOf(path.join(dir, file));
          return id ? answer(200, { id }) : answer(500, { error: "The picture was kept but could not be listed." });
        } catch (error) {
          return answer(500, { error: `Could not keep that picture: ${error.message}` });
        }
      });
      return;
    }
    if (req.method === "GET" && (url.pathname === "/art/list" || url.pathname === "/art/file")) {
      const token = url.searchParams.get("token") || "";
      const asker = token.length > 0 ? [...clients.values()].find((client) => client.assetToken === token) ?? null : null;
      // The campaign's own tokens and portraits (@campaign/): the GM's to pick from; a player gets one in use only.
      const wantedId = url.searchParams.get("id") || "";
      const withheld = url.pathname === "/art/file" && asker && asker.role !== "dm" && isCampaignArt(wantedId) && !campaignArtUsed(asker, wantedId);
      if (!asker || !art || withheld) {
        res.writeHead(withheld ? 403 : 404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (url.pathname === "/art/list") {
        if (asker.role === "dm" && url.searchParams.get("refresh") === "1") {
          require("./artPacks.cjs").forget?.();
          art.forget?.();
          broadcast({ type: "content-refreshed", at: Date.now() });
        }
        const kind = url.searchParams.get("kind");
        const listed = art.list(kind === "portrait" || kind === "token" ? kind : undefined);
        const body = JSON.stringify(asker.role === "dm" ? listed : listed.filter((item) => !isCampaignArt(item.id)));
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(body);
        return;
      }
      const found = art.file(url.searchParams.get("id") || "");
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      // A picture in an art pack: its bytes, read from the pack.
      if (found.read) {
        const bytes = found.read();
        if (!bytes) {
          res.writeHead(404, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        sendMedia(req, res, { bytes }, found.mime, "private, max-age=3600");
        return;
      }
      fs.stat(found.path, (error, stat) => {
        if (error) {
          res.writeHead(404);
          res.end();
          return;
        }
        sendMedia(req, res, { path: found.path, size: stat.size }, found.mime, "private, max-age=3600");
      });
      return;
    }
    // Books: the list, a book's contents, a page, a picture and a cover. The GM
    // reads every book; a player those the GM shares, and the pictures shown.
    if (req.method === "GET" && url.pathname.startsWith("/book/")) {
      const token = url.searchParams.get("token") || "";
      const client = token ? [...clients.values()].find((item) => item.assetToken === token) : null;
      const book = url.searchParams.get("book") || "";
      const nothing = () => {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
      };
      if (!client || !books) return nothing();
      const json = (value) => {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(value));
      };
      const picture = (found) => {
        if (!found) return nothing();
        res.writeHead(200, { "Content-Type": found.mime, "Content-Length": found.bytes.length, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
        res.end(found.bytes);
      };
      try {
        if (url.pathname === "/book/list") {
          if (client.role === "dm" && url.searchParams.get("refresh") === "1") {
            books.refresh?.();
            for (const [ws, seat] of clients) send(ws, { type: "books", ...shelfView(seat) });
            broadcast({ type: "content-refreshed", at: Date.now() });
          }
          return json({ books: shelfFor(client), ruleset, ...shelfView(client) });
        }
        // The words of every book this seat may read (Books' Search inside books).
        if (url.pathname === "/book/find") {
          findInBooks(client, url.searchParams.get("q") || "").then(json, () => nothing());
          return;
        }
        // A book's cover, for Modules (the GM chooses what to make active); its content needs it active.
        if (url.pathname === "/book/cover") return canRead(client, book) || (client.role === "dm" && fits(books?.info(book))) ? void Promise.resolve(books.coverSmall ? books.coverSmall(book) : books.cover(book)).then(picture, () => nothing()) : nothing();
        if (url.pathname === "/book/picture") return canSeePicture(client, book, url.searchParams.get("file") || "") ? picture(books.picture(book, url.searchParams.get("file") || "")) : nothing();
        // A book's sound or video file: the GM's, in Assets, from an active book.
        if (url.pathname === "/book/media") return client.role === "dm" && books.media && canRead(client, book) ? picture(books.media(book, url.searchParams.get("file") || "")) : nothing();
        // A link in a book's record (book: its id, or the module's name a record's fgPath ends in): where it goes.
        if (url.pathname === "/book/link" && books.link) {
          const found = books.list().find((info) => info.id === book || info.name === book || info.title === book);
          if (!found || !canRead(client, found.id)) return nothing();
          const file = books.file?.(found.id);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => {
              const target = books.link(found.id, url.searchParams.get("class") || "", url.searchParams.get("recordname") || "");
              return target ? json(target) : nothing();
            })
            .catch(() => nothing());
          return;
        }
        if (!canRead(client, book)) return nothing();
        // A record a page links to (a creature, spell, item...), as FG opens it from the book.
        if (url.pathname === "/book/record") {
          const file = books.file?.(book);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => {
              const found = books.record(book, url.searchParams.get("path") || "");
              return found ? json(found) : nothing();
            })
            .catch(() => nothing());
          return;
        }
        // A book's words searched (FG's search finds names and keywords; this reads every page): up to 40 pages,
        // each with a few words around the first match.
        if (url.pathname === "/book/search") {
          const file = books.file?.(book);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => json(searchBook(client, book, url.searchParams.get("q") || "")))
            .catch(() => nothing());
          return;
        }
        if (url.pathname === "/book/contents" || url.pathname === "/book/page") {
          // A book's module converted first, off this thread (once), so the table never waits on it.
          const file = books.file?.(book);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => json(url.pathname === "/book/contents" ? contentsFor(book) : pageFor(client, book, url.searchParams.get("page") || "")))
            .catch(() => nothing());
          return;
        }
      } catch {
        return nothing();
      }
      return nothing();
    }
    // Sounds: the GM's list, and the files for every seat (with ranges, so music can seek).
    if (req.method === "GET" && (url.pathname === "/sound/list" || url.pathname === "/sound/file")) {
      const token = url.searchParams.get("token") || "";
      const client = token ? [...clients.values()].find((item) => item.assetToken === token) : null;
      if (!client || !sounds || (url.pathname === "/sound/list" && client.role !== "dm")) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (url.pathname === "/sound/list") {
        if (url.searchParams.get("refresh") === "1") {
          sounds.forget?.();
          broadcast({ type: "content-refreshed", at: Date.now() });
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ sounds: sounds.list(), groups: sounds.groups(), folder: sounds.folder, triggers: soundTriggers, packTriggers: packTriggers(), packs: sounds.packs?.() ?? [] }));
        return;
      }
      // A sound's id, or a folder (a sound pin or quick slot heard on a player's own screen): one of its sounds.
      const asked = url.searchParams.get("id") || "";
      const direct = sounds.file(asked);
      const picked = !direct && asked ? sounds.pick?.(asked) : null;
      const found = direct ?? (picked?.id ? sounds.file(picked.id) : null);
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      const resolvedId = picked?.id || asked;
      // Never cache sound files in the browser HTTP cache: soundEngine already caches decoded AudioBuffers
      // in memory until Refresh, and max-age=3600 caused replaced pack sounds to keep playing old audio.
      const soundCache = "no-store";
      const soundExtra = { "X-Sound-Id": resolvedId, "Access-Control-Expose-Headers": "X-Sound-Id" };
      // A sound pack's: streamed from the pack by range when it is stored (as build-sound-packs makes them: a long
      // loop is never read whole), else its bytes unpacked.
      if (found.pack) {
        const packs = require("./artPacks.cjs");
        let at = null;
        let bytes = null;
        try {
          at = packs.locate(found.pack, found.entry);
          if (at && at.method !== 0) bytes = packs.read(found.pack, found.entry);
        } catch {
          /* the pack went away */
        }
        if (!at) {
          res.writeHead(404, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        if (bytes) {
          res.setHeader("X-Sound-Id", resolvedId);
          res.setHeader("Access-Control-Expose-Headers", "X-Sound-Id");
          sendMedia(req, res, { bytes }, found.mime, soundCache);
          return;
        }
        const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
        let start = 0;
        let end = at.size - 1;
        if (range && (range[1] || range[2])) {
          start = range[1] ? Number(range[1]) : Math.max(0, at.size - Number(range[2]));
          end = range[1] && range[2] ? Math.min(at.size - 1, Number(range[2])) : at.size - 1;
          if (start >= at.size || start > end) {
            res.writeHead(416, { "Content-Range": `bytes */${at.size}` });
            res.end();
            return;
          }
          res.writeHead(206, { "Content-Type": found.mime, "Content-Range": `bytes ${start}-${end}/${at.size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes", "Cache-Control": soundCache, "X-Content-Type-Options": "nosniff", ...soundExtra });
        } else res.writeHead(200, { "Content-Type": found.mime, "Content-Length": at.size, "Accept-Ranges": "bytes", "Cache-Control": soundCache, "X-Content-Type-Options": "nosniff", ...soundExtra });
        streamFile(found.pack, res, { start: at.offset + start, end: at.offset + end });
        return;
      }
      fs.stat(found.path, (error, stat) => {
        if (error) {
          res.writeHead(404);
          res.end();
          return;
        }
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
        if (range && (range[1] || range[2])) {
          const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(stat.size - 1, Number(range[2])) : stat.size - 1;
          if (start >= stat.size || start > end) {
            res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
            res.end();
            return;
          }
          res.writeHead(206, { "Content-Type": found.mime, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Accept-Ranges": "bytes", "Cache-Control": soundCache, ...soundExtra });
          streamFile(found.path, res, { start, end });
          return;
        }
        res.writeHead(200, { "Content-Type": found.mime, "Content-Length": stat.size, "Accept-Ranges": "bytes", "Cache-Control": soundCache, ...soundExtra });
        streamFile(found.path, res);
      });
      return;
    }
    // Dice packs (Documents/Maelstrom VTT/Dice): their sets and pictures, for every seat (each picks its own dice).
    if (req.method === "GET" && (url.pathname === "/dice/packs" || url.pathname === "/dice/file")) {
      const token = url.searchParams.get("token") || "";
      const clientEntry = token ? [...clients.entries()].find(([, item]) => item.assetToken === token) : null;
      const clientWs = clientEntry?.[0] ?? null;
      const client = clientEntry?.[1] ?? null;
      if (url.pathname === "/dice/packs" && client?.role === "dm" && dicePacks && url.searchParams.get("refresh") === "1") {
        dicePacks.refresh();
        broadcast({ type: "dice-packs-updated" }, clientWs);
      }
      const found = client && dicePacks ? (url.pathname === "/dice/packs" ? { list: dicePacks.list().map(({ problems, ...pack }) => (client.role === "dm" ? { ...pack, problems } : pack)) } : dicePacks.file(url.searchParams.get("id") || "")) : null;
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (found.list) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(found.list));
        return;
      }
      res.writeHead(200, { "Content-Type": found.mime, "Content-Length": found.bytes.length, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
      res.end(found.bytes);
      return;
    }
    // Background decals and wallpapers: the list for the GM's picker, and the pictures for every seat.
    const pictures = { "/decal/list": decals, "/decal/file": decals, "/wallpaper/list": wallpapers, "/wallpaper/file": wallpapers, "/gmicon/list": gmIcons, "/gmicon/file": gmIcons, "/tower/list": towers, "/tower/file": towers, "/tile/list": tiles, "/tile/file": tiles };
    if (req.method === "GET" && Object.hasOwn(pictures, url.pathname)) {
      const library = pictures[url.pathname];
      const token = url.searchParams.get("token") || "";
      const client = token ? [...clients.values()].find((item) => item.assetToken === token) : null;
      if (url.pathname.endsWith("/list") && client?.role === "dm" && library && url.searchParams.get("refresh") === "1") {
        library.forget?.();
        broadcast({ type: "content-refreshed", at: Date.now() });
      }
      const found = client && library ? (url.pathname.endsWith("/list") ? (client.role === "dm" ? { list: library.list() } : null) : library.file(url.searchParams.get("id") || "")) : null;
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (found.list) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(found.list));
        return;
      }
      res.writeHead(200, { "Content-Type": found.mime, "Content-Length": found.bytes.length, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
      res.end(found.bytes);
      return;
    }
    // A creature's picture from its module (an NPC's token or portrait). A seat
    // may have it when it can see the record or a visible token of it.
    if (req.method === "GET" && url.pathname === "/table/record-art") {
      const token = url.searchParams.get("token") || "";
      const client = [...clients.values()].find((item) => item.assetToken === token);
      const record = client ? records.get(url.searchParams.get("record") || "") : null;
      const allowed = record && seesRecordArt(client, record, url.searchParams.get("kind") === "card");
      const kind = url.searchParams.get("kind") === "portrait" ? "picture" : url.searchParams.get("kind") === "card" ? "card" : "token";
      // A character's: its token (or portrait, or its race and class's), from the art library, as a still;
      // the party's token (the party sheet's) the same way.
      // Any other record's picture the GM gave it from the art library (a creature's own token) the same way.
      const libraryPicture = Boolean(art) && ["token", "picture", "portrait"].some((key) => typeof record?.data?.[key] === "string" && art.has(record.data[key]));
      if (allowed && (record.type === "character" || record.type === "party" || libraryPicture) && art) {
        const data = record.data ?? {};
        const wanted = kind === "picture" ? [data.portrait, data.picture, data.token] : [data.token, data.portrait, data.picture];
        const hasBookPic = wanted.some((item) => typeof item === "string" && item.includes("@") && !item.startsWith("@"));
        const id = [...wanted, !hasBookPic && record.type === "character" ? artForCharacter(data) : null].find((item) => typeof item === "string" && art.has(item));
        const still = id && /\.webm$/i.test(id) && art.has(id.replace(/\.webm$/i, ".png")) ? id.replace(/\.webm$/i, ".png") : id;
        const file = still ? art.file(still) : null;
        if (file) {
          let bytes;
          try {
            bytes = file.read ? file.read() : fs.readFileSync(file.path);
            if (!bytes) throw new Error("gone");
          } catch {
            res.writeHead(404, { "Cache-Control": "no-store" });
            res.end();
            return;
          }
          sendMedia(req, res, { bytes }, file.mime, "private, max-age=300");
          return;
        }
      }
      // A creature with no picture of its own (nor its book's): one of its kind from the character art, its
      // portrait or its token as asked (a goblin's face for a goblin; the same one each time).
      if (allowed && record.type !== "character" && record.type !== "party" && !(record.data?.token || record.data?.picture || record.data?.portrait) && art?.creature) {
        const face = art.creature(record, record.id, kind === "picture" ? "portrait" : "token");
        const file = face ? art.file(face) : null;
        if (file) {
          let bytes;
          try {
            bytes = file.read ? file.read() : fs.readFileSync(file.path);
          } catch {
            bytes = null;
          }
          if (bytes) {
            sendMedia(req, res, { bytes }, file.mime, "private, max-age=300");
            return;
          }
        }
      }
      // A player's own record (a note, their character) may show a picture from
      // the module it came from or a book shared with them, never from the GM's other modules.
      // An item in a character's gear (row: its inventory key): the picture its item brought from its book.
      const row = url.searchParams.get("row");
      const reference = row ? record?.data?.inventorylist?.[row]?.picture : record?.data?.[kind] || record?.data?.picture || record?.data?.token;
      const named = String(reference ?? "").split("@")[1]?.trim() ?? "";
      const reaches = !named || client?.role === "dm" || !record.owner || named === record.source || canRead(client, named);
      const picture = allowed && reaches ? modulePicture(reference, record.source) : null;
      if (!picture) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      sendMedia(req, res, { bytes: picture.bytes }, picture.mime, "private, max-age=3600");
      return;
    }
    if (req.method === "GET" && url.pathname === "/table/token") {
      const token = url.searchParams.get("token") || "";
      const allowed = token.length > 0 && [...clients.values()].some((client) => client.assetToken === token);
      const art = allowed ? tokenArt.get(url.searchParams.get("id") || "") : null;
      if (!art) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      sendMedia(req, res, { bytes: art.bytes }, art.mime, "private, max-age=3600");
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && serveWeb(req, url, res, webRoot)) return;
    res.writeHead(404, { "Access-Control-Allow-Origin": "*" });
    res.end();
  };
  // No request can take the table down: a bad one (a malformed address, a file
  // gone from the disk) gets an error answer, and the table plays on.
  const server = http.createServer((req, res) => {
    try {
      onRequest(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(400, { "Cache-Control": "no-store" });
      res.end();
    }
  });

  const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 * 1024 });
  // The http server's errors (a port in use) come here too; listen() reports them.
  wss.on("error", () => {});

  function send(ws, message) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  }

  function broadcast(message, except) {
    const data = JSON.stringify(message);
    for (const ws of clients.keys()) {
      if (ws !== except && ws.readyState === ws.OPEN) ws.send(data);
    }
  }

  function playerList() {
    // away: gone quiet (/afk, or idle); hand: a raised hand for the GM; lost: the connection dropped, a reconnect is awaited.
    const seat = (client, lost) => ({ id: client.id, name: client.name, role: client.role, ...(client.afk ? { afk: true } : {}), ...(client.idle ? { idle: true } : {}), ...(client.handUp ? { hand: true } : {}), ...(lost ? { lost: true } : {}) });
    return [...[...clients.values()].map((client) => seat(client, false)), ...[...lingering.values()].map((held) => seat(held.client, true))];
  }

  // The GM's account controls, for the Players window and the agent.
  function accountAction(input) {
    if (!accounts) throw new Error("This table keeps no accounts.");
    const action = String(input?.action ?? "list");
    const name = text(input?.name, "").slice(0, 24);
    let done = null;
    if (action === "create") done = accounts.create(name, String(input?.password ?? ""), { signIn: false }).name;
    else if (action === "password") done = accounts.setPassword(name, String(input?.password ?? "")).name;
    else if (action === "remove") {
      done = accounts.remove(name).name;
      prefs.remove(done);
    }
    else if (action !== "list") throw new Error("action is list, create, password or remove.");
    // A new password or a removed account takes the seat signed in with the old one off the table (MVT-20261128-134).
    if (done && (action === "password" || action === "remove")) kick(done, { reason: action === "remove" ? "The GM has removed your account." : "The GM has changed your password: sign in again." });
    const seated = new Set([...clients.values()].filter((item) => item.role === "player").map((item) => item.name.toLowerCase()));
    return { ...(done ? { done: `${action} ${done}` } : {}), accounts: accounts.list().map((row) => ({ ...row, seated: seated.has(row.name.toLowerCase()) })) };
  }

  // FG's character list: every character at the table, for the portrait bar
  // and Character Selection. Everyone is told only the face of each: name,
  // portrait, species, class and level, who holds it, and whether they are
  // seated. A character no one holds ("Server" in FG) a player may take.
  function rosterView() {
    const seated = new Set([...clients.values(), ...[...lingering.values()].map((held) => held.client)].filter((item) => item.joined && item.role === "player").map((item) => item.name));
    return records
      .list({ type: "character" })
      .map((record) => {
        const data = record.data ?? {};
        // Its classes where its game's manifest says it keeps them (no game known here).
        const { rulesetOfRecord } = require("../shared/rulesets/registry.mjs");
        const classes = require("../shared/rulesets/summary.mjs").classLine(rulesetOfRecord(data.ruleset), data);
        return {
          id: record.id,
          name: record.name,
          owner: record.owner,
          // No one holds it: released to the players (they may look it over and take it), or the GM's own.
          released: !record.owner && record.visibility !== "gm",
          online: Boolean(record.owner) && seated.has(record.owner),
          portrait: typeof data.portrait === "string" ? data.portrait : null,
          species: String(data.race ?? data.species ?? ""),
          classes,
          level: Number(data.level) || 0,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  function sendRoster() {
    broadcast({ type: "roster", roster: rosterView() });
  }

  // Who a player speaks and rolls as (FG's identity list): one of the characters
  // they hold, or themselves ("").
  function speaksAs(client, name) {
    const wanted = text(name, "").slice(0, 120);
    if (!wanted) return "";
    return records.list({ type: "character", owner: client.name }).some((record) => record.name === wanted) ? wanted : "";
  }

  // A player takes a character no one holds (FG's Character Selection): it
  // becomes theirs, seen by them and the GM.
  function takeCharacter(client, id) {
    if (client.role === "dm") throw new Error("The GM gives a character to a player by setting its owner.");
    const record = records.get(text(id, ""));
    if (!record || record.type !== "character") throw new Error("There is no such character.");
    if (record.owner && record.owner !== client.name) throw new Error(`${record.name} is ${record.owner}'s.`);
    // A character no one holds may be taken once the GM has released it (the GM's own stay the GM's).
    if (!record.owner && record.visibility === "gm") throw new Error(`${record.name} is the GM's: ask the GM to release it.`);
    const taken = records.update(record.id, { owner: client.name, visibility: "owner" }, { role: "dm", name: "GM" });
    map.reown(record.id, client.name);
    sendRoster();
    return taken;
  }

  // The GM's say over a character: give (assign) it to a player (they hold it: Brenda plays Steve's tonight),
  // release it (no one holds it; players may look it over and take it: the pregens for a player whose
  // character died), or keep it (the GM's own, hidden from players). Its tokens on every map follow.
  function characterOwner(id, action, player = "") {
    const record = records.get(text(id, ""));
    if (!record || record.type !== "character") throw new Error("There is no such character.");
    const name = text(player, "").trim().slice(0, 40);
    let patch;
    if (action === "give") {
      if (!name) throw new Error("Give it to whom? A player's name.");
      patch = { owner: name, visibility: "owner" };
    } else if (action === "release") patch = { owner: "", visibility: "all" };
    else if (action === "keep") patch = { owner: "", visibility: "gm" };
    else throw new Error("give, release or keep?");
    const changedRecord = records.update(record.id, patch, { role: "dm", name: "GM" });
    map.reown(record.id, patch.owner);
    sendRoster();
    return changedRecord;
  }

  // The scene a player is sent: the map and lights. Walls stay on the host
  // and tokens come with the player's map view.
  function sceneFor(client) {
    if (!scene) return null;
    // Not shared: a player is sent no map.
    if (hiddenFor(client)) return null;
    const { walls, tokens, lights, regions: _regions, ...shown } = scene;
    return {
      ...shown,
      image: image ? `/table/image?token=${client.assetToken}&v=${image.hash ?? imageVersion}` : null,
      video: Boolean(image && image.mime.startsWith("video/")),
    };
  }

  function broadcastScene() {
    for (const [ws, client] of clients) {
      if (client.role === "dm") continue;
      send(ws, { type: "scene", scene: sceneFor(client) });
    }
  }

  function removeClient(ws) {
    const client = clients.get(ws);
    if (!client) return;
    clients.delete(ws);
    if (client.joined && client.role === "player" && !client.leaving) {
      addChat({ id: "table", from: "Table", text: `${client.name} has disconnected.`, at: Date.now(), kind: "story" });
    }
    broadcast({ type: "players", players: playerList() });
    if (client.role === "player") sendRoster();
  }

  // A player whose connection dropped (not kicked, not gone on purpose) keeps
  // their seat for a while, so a reconnect finds it and the portraits do not
  // flicker; the GM sees them as reconnecting. After the grace they have left.
  const GRACE_MS = Math.max(200, Number(process.env.KRAKEN_GRACE_MS) || 45000);
  function linger(ws) {
    const client = clients.get(ws);
    if (!client) return;
    clients.delete(ws);
    const key = client.name.toLowerCase();
    clearTimeout(lingering.get(key)?.timer);
    const timer = setTimeout(() => {
      if (lingering.get(key)?.client !== client) return;
      lingering.delete(key);
      if (client.joined && client.role === "player" && !client.leaving) {
        addChat({ id: "table", from: "Table", text: `${client.name} has disconnected.`, at: Date.now(), kind: "story" });
      }
      broadcast({ type: "players", players: playerList() });
      sendRoster();
    }, GRACE_MS);
    lingering.set(key, { client, timer });
    broadcast({ type: "players", players: playerList() });
  }
  // A seat taken again (the same name rejoined): no longer waiting.
  function unlinger(name) {
    const key = String(name ?? "").toLowerCase();
    const held = lingering.get(key);
    if (!held) return null;
    clearTimeout(held.timer);
    lingering.delete(key);
    return held.client;
  }
  // The GM's Ban list: by name, and by the address it came from (this computer's never counts: the GM's and test players' own).
  const plainAddress = (address) => {
    const raw = String(address || "").toLowerCase();
    return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
  };
  const bannedAs = (name, address) => bans.find((ban) => (ban.name && sameName(ban.name, name)) || (ban.address && !isLoopback(address) && ban.address === plainAddress(address))) ?? null;
  function sendBans() {
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "bans", bans });
  }
  function unban(name) {
    const before = bans.length;
    for (let index = bans.length - 1; index >= 0; index--) if (sameName(bans[index].name, name)) bans.splice(index, 1);
    if (bans.length === before) return null;
    onChange("table");
    sendBans();
    return text(name, "");
  }
  // A dead connection (a laptop asleep, a network gone) is found by its missing pongs and closed.
  const HEARTBEAT_MS = Math.max(200, Number(process.env.KRAKEN_HEARTBEAT_MS) || 15000);
  const heartbeat = setInterval(() => {
    for (const ws of clients.keys()) {
      if (ws.krakenAlive === false) {
        ws.terminate();
        continue;
      }
      ws.krakenAlive = false;
      try {
        ws.ping();
      } catch {
        /* closing already */
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  // Wrong passwords (the table's or an account's), by address: after five
  // in a row, that address waits before it may try again, longer each time.
  const misses = new Map();
  const waitFor = (address) => Math.max(0, (misses.get(address)?.until ?? 0) - Date.now());
  const missed = (address) => {
    const miss = misses.get(address) ?? { count: 0, until: 0 };
    miss.count += 1;
    if (miss.count >= 5) miss.until = Date.now() + Math.min(5 * 60_000, 15_000 * 2 ** (miss.count - 5));
    misses.set(address, miss);
    if (misses.size > 2000) misses.delete(misses.keys().next().value);
  };

  wss.on("connection", (ws, request) => {
    const rawRemote = request.socket?.remoteAddress || ws._socket?.remoteAddress || "";
    const relayed = Boolean(relaySecret) && isLoopback(rawRemote) && request.headers?.["x-kraken-relay"] === "1" && sameSecret(request.headers?.["x-kraken-relay-secret"] ?? "", relaySecret);
    const remote = relayed ? String(request.headers?.["x-kraken-relay-ip"] || "relay") : rawRemote;
    // A browser joins from this table's own page: another website's page may
    // not open a seat here. (Kraken's own app, joining from its window, is no website.)
    const origin = String(request.headers?.origin ?? "");
    if (!relayed && /^https?:/i.test(origin) && !isLoopback(remote)) {
      let host = "";
      try {
        host = new URL(origin).host;
      } catch {
        /* not an address */
      }
      if (host !== String(request.headers?.host ?? "")) {
        ws.close();
        return;
      }
    }
    const client = {
      id: crypto.randomBytes(8).toString("hex"),
      name: "",
      role: "player",
      assetToken: "",
      joined: false,
      address: plainAddress(remote),
    };
    ws.krakenAlive = true;
    ws.on("pong", () => {
      ws.krakenAlive = true;
    });
    const joinTimer = setTimeout(() => {
      if (!client.joined) ws.close();
    }, 10000);

    // Each request runs as its seat's (the modifier stack it reads, electron/modifiers.cjs).
    const onMessage = (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        if (!client.joined) ws.close();
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (client.joined) asking = { client, at: Date.now() };
      // Any request may say how its dice are thrown; the roll it makes carries that.
      if (client.joined && (msg.throw || msg.look)) {
        const look = diceLook(msg.look) ?? client.hand?.look ?? null;
        // FG's other dice sets: the GM's NPC dice, and damage dice.
        const npc = diceLook(msg.looks?.npc);
        const damage = diceLook(msg.looks?.damage);
        client.hand = { throw: diceThrow(msg.throw), look, looks: msg.looks !== undefined ? (npc || damage ? { npc, damage } : null) : client.hand?.looks ?? null, at: Date.now() };
      }

      if (!client.joined) {
        if (msg.type !== "join") {
          ws.close();
          return;
        }
        // The GM's own window (its host token, from this computer, never via relay) is never refused, and takes back its seat.
        const theHost = !relayed && typeof msg.hostToken === "string" && msg.hostToken.length > 0 && msg.hostToken === hostToken && isLoopback(rawRemote);
        // Banned (the GM's Ban): before the password, so a banned player learns nothing more.
        // The name as it will sit (cut to 24, "Player" when blank): a banned name is not let in by a longer or empty one.
        const ban = theHost ? null : bannedAs(text(msg.name, "Player").slice(0, 24), remote);
        if (ban) {
          send(ws, { type: "no", reason: "The GM has banned you from this table.", banned: true });
          ws.close();
          return;
        }
        // (The GM's own window is not made to wait for another program's wrong passwords from this computer.)
        const wait = theHost ? 0 : waitFor(remote);
        if (wait > 0) {
          send(ws, { type: "no", reason: `Too many wrong passwords: try again in ${Math.ceil(wait / 1000)} seconds.` });
          ws.close();
          return;
        }
        if (password && !sameSecret(msg.password ?? "", password)) {
          missed(remote);
          send(ws, { type: "no", reason: "Wrong password." });
          ws.close();
          return;
        }
        // The GM's window rejoining after its connection dropped (it says so: rejoin), perhaps before the host has seen it go: it takes back its seat. (A second window with the token sits as a player.)
        if (theHost && msg.rejoin === true) {
          for (const [other, seat] of [...clients]) {
            if (seat.role !== "dm") continue;
            seat.leaving = true;
            clients.delete(other);
            other.terminate();
          }
        }
        // A full table: the GM's own window still sits, and so does a name already seated (a reconnect, which takes the
        // old seat's place or is refused below as a name already at the table).
        const asked = text(msg.name, "Player").slice(0, 24);
        const reseat = [...clients.values()].some((seat) => seat.role === "player" && sameName(seat.name, asked));
        if (clients.size >= MAX_CLIENTS && !theHost && !reseat) {
          send(ws, { type: "no", reason: "This table is full." });
          ws.close();
          return;
        }
        const dmSeated = [...clients.values()].some((seat) => seat.role === "dm");
        client.role = decideRole(relayed ? "" : rawRemote, hostToken, msg.hostToken, dmSeated);
        client.name = text(msg.name, client.role === "dm" ? "DM" : "Player").slice(0, 24);
        // "@..." names are the table's own keys (the GM's settings are kept as "@gm").
        if (client.role === "player" && client.name.startsWith("@")) {
          send(ws, { type: "no", reason: "A name cannot start with @." });
          ws.close();
          return;
        }
        // Whispers go by name: a player never sits as "GM" (or another name the table keeps), nor as the seated GM
        // (the GM's own second window, with the host token, may).
        if (client.role === "player" && !theHost && (RESERVED_NAMES.has(client.name.toLowerCase()) || [...clients.values()].some((seat) => seat.role === "dm" && sameName(seat.name, client.name)))) {
          send(ws, { type: "no", reason: `"${client.name}" is the GM's or the table's name: choose another.` });
          ws.close();
          return;
        }
        // A player's account (accounts.cjs): a name with one needs its password,
        // or the token this browser kept; a new name with a password makes one.
        // A name already at the table cannot sit twice.
        let replaced = false;
        if (client.role === "player") {
          const refuse = (reason, extra = {}) => {
            send(ws, { type: "no", reason, ...extra });
            ws.close();
          };
          // (retry: a reconnecting player's old connection may not have been seen to drop yet.)
          if (!accounts?.has(client.name) && [...clients.values()].some((seat) => seat.role === "player" && sameName(seat.name, client.name))) return refuse(`Someone named ${client.name} is already at the table.`, { retry: true });
          // A damaged accounts file: any name might be one with a password, so no player sits until the GM fixes it.
          if (accounts?.damaged?.()) return refuse("The table cannot check players' accounts right now. Ask the GM to look at the Players window.");
          const account = msg.account && typeof msg.account === "object" ? msg.account : {};
          const accountPassword = typeof account.password === "string" ? account.password : "";
          const accountToken = typeof account.token === "string" ? account.token.slice(0, 100) : "";
          if (accounts?.has(client.name)) {
            let signed = null;
            try {
              signed = accounts.signIn(client.name, { password: accountPassword, token: accountToken });
            } catch (error) {
              return refuse(error instanceof Error ? error.message : "Signing in failed.");
            }
            if (!signed && accountPassword) missed(remote);
            if (signed) misses.delete(remote);
            if (!signed)
              return refuse(
                accountPassword
                  ? `Wrong password for ${accounts.nameOf(client.name)}. If you forgot it, the GM can set a new one (Players window).`
                  : `${accounts.nameOf(client.name)} has an account: enter its password.`,
                { account: "password" },
              );
            client.name = signed.name;
            client.accountToken = signed.token;
            // Signed in again (a reload, another device): this seat takes the place of the old one.
            for (const [other, seat] of [...clients]) {
              if (seat.role !== "player" || !sameName(seat.name, client.name)) continue;
              replaced = true;
              seat.leaving = true;
              send(other, { type: "kicked", reason: `${client.name} signed in somewhere else.` });
              other.close();
              removeClient(other);
            }
          } else if (accounts && accountPassword) {
            try {
              const made = accounts.create(client.name, accountPassword);
              client.name = made.name;
              client.accountToken = made.token;
            } catch (error) {
              return refuse(error.message, { account: "new" });
            }
          }
        }
        // A seat kept for this player after their connection dropped: theirs again (as /afk and a raised hand were).
        const kept = client.role === "player" ? unlinger(client.name) : null;
        if (kept) {
          client.afk = kept.afk;
          client.handUp = kept.handUp;
        }
        client.assetToken = crypto.randomBytes(18).toString("hex");
        client.joined = true;
        clearTimeout(joinTimer);
        // Announce a newly connected player in chat (skip silent reconnects within grace or same-account seat takeovers).
        if (client.role === "player" && !kept && !replaced) {
          addChat({ id: "table", from: "Table", text: `${client.name} has connected.`, at: Date.now(), kind: "story" });
        }
        clients.set(ws, client);
        // Their explored areas (and the rest of the map) follow the welcome.
        sendMaps();
        send(ws, {
          type: "ok",
          ruleset,
          // The games the GM's packs define (shared/packgame): a seat makes their manifests from these.
          games: packGamesNow(),
          you: { id: client.id, name: client.name, role: client.role, assetToken: client.assetToken, ...(client.accountToken ? { accountToken: client.accountToken } : {}), account: Boolean(accounts?.has(client.name)) },
          players: playerList(),
          map: hiddenFor(client) ? emptyView() : map.viewFor(seatOf(client), client.assetToken),
          combat: combatFor(client),
          calendar: calendar.view(seatOf(client)),
          clocks: clocks.view(seatOf(client)),
          theater: theater.viewFor(seatOf(client)),
          chat: forPlayer(client, chatFor(client)),
          options: optionsOut(),
          torches: torchListFor(client),
          soundscape: scapeOut(),
          books: shelfView(client),
          quickSlots: slotsFor(client),
          modifiers: modifiers.view(clearKey(client)),
          prefs: prefs.get(prefsKey(client)),
          ...(client.role === "dm" ? { bookSounds: Object.fromEntries(bookSounds), sceneSound: sceneSoundView() } : {}),
          records: records.list({ seat: seatOf(client) }).map((record) => recordFor(record, seatOf(client))),
          scene: client.role === "player" ? sceneFor(client) : null,
          roster: rosterView(),
          ...(client.role === "dm" ? { bans } : {}),
        });
        broadcast({ type: "players", players: playerList() }, ws);
        if (client.role === "player") broadcast({ type: "roster", roster: rosterView() }, ws);
        party
          .partyView(agentHandle, client.role === "dm" ? null : PLAYER_VIEW)
          .then((view) => send(ws, { type: "party", party: view }))
          .catch(() => undefined);
        return;
      }

      // The GM has paused the game: a player's moves and rolls wait (chat goes on).
      if (options.paused && client.role !== "dm" && PAUSE_HOLDS.has(msg.type)) {
        const reason = "The GM has paused the game.";
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: reason });
        send(ws, { type: "notice", text: reason });
        if (msg.type.startsWith("token-")) sendMaps();
        return;
      }

      // The GM shares a book with the players, or stops; shows them a picture
      // (it opens as a tab on their screens), or takes it back.
      // The GM's change to a book page (unlocked and edited), or back to the book's own.
      // The GM's change to a book's contents (pages added, renamed, moved, taken out), or back to the book's own.
      if (msg.type === "book-contents") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM changes the books." });
          return;
        }
        try {
          const done = setBookContents(msg);
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: true, ...done });
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Could not change those contents.";
          send(ws, { type: "error", reason });
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: reason });
        }
        return;
      }
      if (msg.type === "book-page") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM changes the books." });
          return;
        }
        try {
          const done = setBookPage(msg);
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: true, ...done });
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change that page." });
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: error instanceof Error ? error.message : "Could not change that page." });
        }
        return;
      }
      if (msg.type === "book-sound") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM keeps sounds in the books." });
          return;
        }
        try {
          setBookSound(msg);
        } catch (error) {
          send(ws, { type: "error", reason: error.message });
        }
        return;
      }

      // The GM's module sets (the Modules window's Sets).
      if (msg.type === "module-set") {
        if (client.role !== "dm") return send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: "That is the GM's." });
        moduleSet(msg)
          .then((result) => send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result }))
          .catch((error) => send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }
      if (msg.type === "book-activate" || msg.type === "book-share" || msg.type === "image-share" || msg.type === "image-unshare") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM shares books and pictures." });
          return;
        }
        try {
          if (msg.type === "book-activate") activateBook(msg.book, msg.active !== false).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
          else if (msg.type === "book-share") shareBook(msg.book, msg.shared !== false).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
          else if (msg.type === "image-share") showImage(msg.book, msg.file, msg.name, msg.to);
          else hideImage(msg.id);
        } catch (error) {
          send(ws, { type: "error", reason: error.message });
        }
        return;
      }

      // A browser signs out of its account: its token is forgotten.
      if (msg.type === "sign-out") {
        if (accounts && client.role === "player") accounts.signOut(client.name, typeof msg.token === "string" ? msg.token : "");
        return;
      }

      // The GM's account controls (the Players window): list, make one for a
      // player, set a new password, remove one.
      if (msg.type === "accounts") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM manages accounts." });
          return;
        }
        try {
          send(ws, { type: "accounts", ...accountAction(msg), req: msg.req });
        } catch (error) {
          send(ws, { type: "accounts", error: error.message, accounts: accounts?.list() ?? [], req: msg.req });
        }
        return;
      }

      // FG's Character Selection: the GM gives/releases/keeps any character; a player may release their own back to the table.
      if (msg.type === "character-owner") {
        try {
          if (client.role !== "dm") {
            const target = records.get(text(msg.id, ""));
            const ownRelease = msg.action === "release" && target && target.type === "character" && target.owner && target.owner === client.name;
            if (!ownRelease) throw new Error("Only the GM gives, releases or keeps a character.");
          }
          const record = characterOwner(msg.id, msg.action, msg.player);
          send(ws, { type: "op-result", req: msg.req, ok: true, id: record.id });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req, ok: false, error: error.message });
        }
        return;
      }
      if (msg.type === "take-character") {
        try {
          const record = takeCharacter(client, msg.id);
          send(ws, { type: "op-result", req: msg.req, ok: true, id: record.id });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req, ok: false, error: error.message });
        }
        return;
      }

      // FG's read-aloud: the GM reads an adventure's boxed text to the table: to
      // chat, and over the map for everyone as a speech bubble.
      if (msg.type === "read-aloud") {
        if (client.role !== "dm") return send(ws, { type: "error", reason: "Only the GM reads aloud." });
        readAloud(text(msg.text, ""), text(msg.title, ""), client);
        return;
      }
      // Theater of the Mind / Scene Stage controls (GM only): manage reusable Acts, go live/stop, toggle cast, settings.
      if (msg.type === "theater") {
        if (client.role !== "dm") return send(ws, { type: "error", reason: "Only the GM directs the Stage." });
        try {
          applyTheaterAction(msg);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not update Stage." });
        }
        return;
      }
      // GM test preview for Combat Map VFX across the active map.
      if (msg.type === "combat-vfx-test") {
        if (client.role !== "dm") return;
        const currentScene = map.scene?.();
        if (!currentScene) return;
        const vfx = msg.vfx && typeof msg.vfx === "object" ? { ...msg.vfx, sceneId: currentScene.id, at: Date.now() } : null;
        if (vfx) emitCombatVfx(vfx);
        return;
      }

      // The calendar: the GM sets the date and time (or moves them on); anyone writes notes on a day.
      if (msg.type === "calendar") {
        try {
          const seat = seatOf(client);
          if (msg.action === "set") calendar.set(msg.patch ?? {}, seat);
          else if (msg.action === "advance") calendar.advance({ days: msg.days, hours: msg.hours, minutes: msg.minutes }, seat);
          else if (msg.action === "note-add") calendar.addNote({ year: msg.year, day: msg.day, text: msg.text, shown: msg.shown }, seat, client.role === "dm" ? null : tokenColorOf(client.name));
          else if (msg.action === "note-update") calendar.updateNote(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "note-remove") calendar.removeNote(String(msg.id ?? ""), seat);
          else if (msg.action === "holiday-add") calendar.addHoliday({ name: msg.name, month: msg.month, monthName: msg.monthName, day: msg.day, days: msg.days }, seat);
          else if (msg.action === "holiday-remove") calendar.removeHoliday(String(msg.id ?? ""), seat);
          else if (msg.action === "say") {
            // Today's date and time, said in chat (FG's calendar chat buttons).
            addChat({ id: client.id, from: client.role === "dm" ? "Calendar" : client.name, text: `[DATE] ${calendar.view(seat).today}`, at: Date.now() });
          } else throw new Error("set, advance, note-add, note-update, note-remove, holiday-add, holiday-remove or say?");
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "The calendar could not change." });
        }
        return;
      }

      // Progress clocks: the GM adds, ticks, changes and removes them, and sets the Score panel (position, effect, plan).
      if (msg.type === "clocks") {
        try {
          const seat = seatOf(client);
          if (seat.role !== "dm") throw new Error("Only the GM changes the clocks.");
          if (msg.action === "add") clocks.add(msg.clock ?? {}, seat);
          else if (msg.action === "tick") clocks.tick(String(msg.id ?? ""), Number(msg.amount) || 1, seat, { by: "Clocks" });
          else if (msg.action === "update") clocks.update(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "remove") clocks.remove(String(msg.id ?? ""), seat);
          else if (msg.action === "clear") clocks.clear(seat);
          else if (msg.action === "score") clocks.setScore(msg.patch ?? {}, seat);
          else throw new Error("add, tick, update, remove, clear or score?");
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "The clocks could not change." });
        }
        return;
      }

      // Forged in the Dark: a scoundrel's rolls and sheet actions (id), or the crew's and the Score panel's (no id).
      if (msg.type === "forged") {
        const forged = require("./forged.cjs");
        const seat = seatOf(client);
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        const fail = (error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        if (msg.id) {
          const record = records.get(String(msg.id), seat);
          if (!record || !forged.isForged(record) || (client.role !== "dm" && record.owner !== client.name)) {
            send(ws, { type: "error", reason: "That is not your scoundrel." });
            return;
          }
          forged.actionForged(agentHandle, record, String(msg.action ?? ""), args, seat, client.role === "dm" ? record.name : client.name).catch(fail);
        } else forged.crewAction(agentHandle, String(msg.action ?? ""), args, seat, client.role === "dm" ? "GM" : client.name).catch(fail);
        return;
      }

      // A person's own settings (their colour, dice, how dice show), kept for them
      // by name; every browser they sit at gets them.
      if (msg.type === "prefs") {
        try {
          const before = prefs.get(prefsKey(client)).color;
          const next = prefs.set(prefsKey(client), msg.patch);
          for (const [other, seat] of clients) if (prefsKey(seat) === prefsKey(client)) send(other, { type: "prefs", prefs: next });
          // A new colour: everyone sees their tokens ringed in it.
          if (next.color !== before) sendMaps();
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Your settings could not be kept." });
        }
        return;
      }

      // A seat's quick slots, set (each seat its own).
      if (msg.type === "quickslots") {
        const slots = cleanSlots(msg.slots);
        quickSlots.set(clearKey(client), slots);
        for (const [other, seat] of clients) if (clearKey(seat) === clearKey(client)) send(other, { type: "quickslots", slots });
        onChange("table");
        return;
      }

      // The seat's modifier stack (FG's modifier box and keys): add, remove, set, clear, key.
      if (msg.type === "modifiers") {
        try {
          modifiers.act(clearKey(client), { action: msg.action, value: msg.value, label: msg.label, index: msg.index, key: msg.key, on: msg.on, keys: msg.keys, mode: msg.mode });
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "The modifier box could not change." });
        }
        return;
      }

      if (msg.type === "chat-clear") {
        chatCleared.set(clearKey(client), Date.now());
        onChange("table");
        return;
      }

      if (msg.type === "chat") {
        // A link on the line (anything dropped into the chat's entry), and the GM's Share: the record's own text (FG's share).
        const link = cleanSlot(msg.link);
        const share = link && msg.share && client.role === "dm" ? sharedText(link) : null;
        const line = text(msg.text, "").slice(0, 500) || (link ? link.label : "");
        if (!line) return;
        const kind = CHAT_KINDS.has(msg.kind) ? msg.kind : "say";
        // The GM's alone: story text, and speaking as someone else (/id, /gmid).
        if (kind === "story" && client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM tells the story (/story)." });
          return;
        }
        const as = client.role === "dm" ? text(msg.as, "").slice(0, 24) : speaksAs(client, msg.as);
        const to = Array.isArray(msg.to) ? msg.to.map((name) => text(name, "").slice(0, 24)).filter(Boolean).slice(0, 12) : null;
        // Spoken in a language (FG's chat language): a player only in one their character knows.
        const lang = ["say", "mood"].includes(kind) ? text(msg.lang, "").slice(0, 40) : "";
        if (lang && client.role !== "dm") {
          const own = records.list({ type: "character", owner: client.name }).find((record) => record.name === as);
          if (!own || !languages.knows(own.data, lang)) {
            send(ws, { type: "error", reason: `${as || "You"} does not speak ${lang}.` });
            return;
          }
        }
        addChat({
          id: client.id,
          from: as || client.name,
          text: line,
          at: Date.now(),
          ...(kind !== "say" ? { kind } : {}),
          ...(kind === "mood" ? { mood: text(msg.mood, "").slice(0, 24) } : {}),
          ...(to && to.length ? { to } : {}),
          ...(link ? { link } : {}),
          ...(share ? { share } : {}),
          ...(lang ? { lang, understood: understoodBy(lang) } : {}),
        });
        return;
      }

      if (msg.type === "table-options") {
        if (client.role !== "dm") return;
        try {
          setOptions(msg.options);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
        }
        return;
      }

      if (msg.type === "torch-action") {
        if (client.role !== "dm") return;
        torchAction(msg.tokenId, msg.action);
        return;
      }

      if (msg.type === "roll") {
        // The tray's and /roll's: a plain roll for the modifier box, whatever its label says.
        const PLAIN = { modKind: "roll" };
        // FG's manual entry (the roller's own setting): the faces their own dice showed, rolled as given; marked.
        const manual = manualOf(msg, client);
        if (manual.length && !msg.tower && /\d*d(\d|F|%)/i.test(String(msg.formula ?? ""))) {
          // The person's own faces, first in line: anything queued before is dropped.
          dice.clearForced?.();
          dice.force(manual);
          msg.label = `${text(msg.label, "")} [MANUAL]`.trim();
        }
        try {
          // The dice tower, as FG's: the GM's roll, marked [TOWER]. Its roller sees
          // what went in (FG's line with the dice, no result) unless the GM
          // lets them see the result too; the rest of the table sees nothing.
          if (msg.tower) {
            const label = `[TOWER] ${text(msg.label, "")}`.trim();
            const reveal = client.role !== "dm" && options.towerReveal;
            const roll = rollDice(msg.formula, label, client.name, client.id, msg.tag, reveal ? client.name : true, PLAIN);
            if (client.role !== "dm" && !reveal) {
              send(ws, { type: "chat", id: client.id, from: client.name, text: `${label} [${roll.formula}]`, at: Date.now(), tower: true });
            }
          } else if (msg.mode === "blind") {
            // Foundry's /blindroll: the GM sees it, the roller sees only that it was rolled.
            const roll = rollDice(msg.formula, `[BLIND] ${text(msg.label, "")}`.trim(), client.name, client.id, msg.tag, true, PLAIN);
            if (client.role !== "dm") send(ws, { type: "chat", id: client.id, from: client.name, text: `[BLIND] ${text(msg.label, "")} [${roll.formula}]`.replace(/\s+/g, " "), at: Date.now(), tower: true });
          } else if (msg.mode === "gm") {
            // Foundry's /gmroll: the GM and the roller.
            rollDice(msg.formula, msg.label, client.name, client.id, msg.tag, client.role === "dm" ? true : client.name, PLAIN);
          } else if (msg.mode === "self") {
            // Foundry's /selfroll: the roller alone.
            const result = actRoll(msg.formula, "roll", text(msg.label, ""));
            addChat({ id: client.id, from: client.name, text: "", roll: { ...result, label: text(msg.label, "").slice(0, 160) }, at: Date.now(), self: true });
          } else rollDice(msg.formula, msg.label, client.role === "dm" ? (msg.as ? text(msg.as, "").slice(0, 24) : client.name) : speaksAs(client, msg.as) || client.name, client.id, msg.tag, client.role === "dm" && options.revealGmRolls === false, PLAIN);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." });
        } finally {
          // Faces given and not used (a formula with fewer dice) never reach the next roll.
          if (manual.length) dice.clearForced?.();
        }
        return;
      }

      // The creation wizard's finished character: the host builds it from the
      // spec with the campaign's books. A player's character is theirs.
      if (msg.type === "build-character") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        if (require("./fate.cjs").isFateRuleset(ruleset)) {
          // A Fate character from its wizard's spec (aspects, skills or approaches, stunts), or a book's pregen.
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./fate.cjs")
            .buildFate(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.aspects.highconcept}${record.data.aspects.trouble ? `, troubled by ${record.data.aspects.trouble}` : ""} (refresh ${record.data.refresh}).`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./ironsworn.cjs").isIronswornRuleset(ruleset)) {
          // An Ironsworn or Starforged character from its wizard's spec (stats, assets, background vow, bonds or a connection).
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./ironsworn.cjs")
            .buildIronsworn(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              const stats = record.data.stats;
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: Edge ${stats.edge}, Heart ${stats.heart}, Iron ${stats.iron}, Shadow ${stats.shadow}, Wits ${stats.wits}; ${Object.values(record.data.assets ?? {}).map((asset) => asset.name).join(", ")}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./forged.cjs").isForgedRuleset(ruleset)) {
          // A Forged in the Dark scoundrel from its wizard's spec (a playbook from the active books).
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./forged.cjs")
            .buildForged(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}${record.data.alias ? ` "${record.data.alias}"` : ""}: ${record.data.playbook}, ${record.data.heritage} ${record.data.background}, ${record.data.abilities?.[0]?.name ?? ""}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that scoundrel." }));
          return;
        }
        if (require("./cairn.cjs").isCairnRuleset(ruleset)) {
          // A Cairn character from its wizard's spec (the background's tables and the rolls made on the host's dice).
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./cairn.cjs")
            .buildCairn(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.background ?? ""}, STR ${record.data.attributes.str.score} DEX ${record.data.attributes.dex.score} WIL ${record.data.attributes.wil.score}, HP ${record.data.hp.max}.${problems.length ? ` ${problems.join(" ")}` : ""}`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (ruleset === require("./astra.cjs").RULESET_NAME) {
          // An Apeira Astra character from its wizard's spec.
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./astra.cjs")
            .buildAstra(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.origin ?? ""} ${(record.data.paths ?? []).join(" / ")}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./mgt2.cjs").isMgt2Ruleset(ruleset)) {
          // A Traveller from its wizard's spec.
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./mgt2.cjs")
            .buildMgt2(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.upp}${record.data.careers?.length ? `, ${record.data.careers.map((career) => `${career.name} (${career.terms} term${career.terms === 1 ? "" : "s"})`).join(", ")}` : ""}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./packGame.cjs").isPgRuleset(ruleset)) {
          // A character of a game defined by its books (shared/packgame) from its wizard's spec.
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          const game = require("./packGame.cjs").gameNamed(ruleset);
          // Only the GM may force a PackGame character past the book's rules.
          require("./packGame.cjs")
            .buildPg(agentHandle, game, client.role === "dm" ? msg.spec ?? {} : { ...(msg.spec ?? {}), force: false }, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              const tag = record.data.className ? `${record.data.className}${record.data.level ? ` ${record.data.level}` : ""}` : game.name;
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${tag}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./bfrpg.cjs").isBfRuleset(ruleset)) {
          // A Basic Fantasy character from its wizard's spec (the book's procedure, the shop's purchases).
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          // Only the GM may force a character past the book's rules.
          require("./bfrpg.cjs")
            .buildBf(agentHandle, client.role === "dm" ? msg.spec ?? {} : { ...(msg.spec ?? {}), force: false }, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.race} ${record.data.className} ${record.data.level}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./adnd2e.cjs").is2eRuleset(ruleset)) {
          // A 2E character from its wizard's spec, or a book's pregen.
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./adnd2e.cjs")
            .build2e(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.race ?? ""} ${(record.data.classes ?? []).map((cls) => cls.name).join("/")} ${record.data.level}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./dnd35.cjs").is35Ruleset(ruleset)) {
          // A 3.5E character from its wizard's spec.
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./dnd35.cjs")
            .build35(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.race ?? ""} ${record.data.classes?.[0]?.name ?? ""} ${record.data.level}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (worldbuilding.isWbRuleset(ruleset)) {
          // A Worldbuilding character: the system-free sheet from a plain spec (name, concept, fields, resources, items).
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          worldbuilding
            .buildWb(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => answer({ ok: true, id: record.id, problems }))
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        if (require("./dnd5e.cjs").isD20Ruleset(ruleset)) {
          // A 5E character from its wizard's spec.
          const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
          require("./dnd5e.cjs")
            .build5e(agentHandle, msg.spec ?? {}, owner, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name })
            .then(({ record, problems }) => {
              addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${record.data.species ?? ""} ${msg.spec?.class ?? ""} ${record.data.level}.`, at: Date.now() });
              answer({ ok: true, id: record.id, problems });
            })
            .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
          return;
        }
        siege()
          .then(({ builder }) => {
            const library = siegeLibrary(records);
            const { character, report } = builder.buildFromSpec(msg.spec ?? {}, library);
            if (!character) throw new Error(report.problems.join("; ") || "Could not build that character.");
            const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
            const record = records.create(
              { type: "character", name: character.name || "Unnamed character", owner, visibility: owner ? "owner" : "gm", data: withArt(character, msg.spec, agentHandle.art) },
              client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name },
            );
            addChat({ id: client.id, from: client.name, text: `Created ${record.name}: ${character.race ?? ""} ${msg.spec?.class ?? ""} ${character.level ?? 1}.`, at: Date.now() });
            answer({ ok: true, id: record.id, problems: report.problems });
          })
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
        return;
      }

      // A character file from another table. A player's import is theirs;
      // the GM's is for the player named (or the GM's own).
      if (msg.type === "character-import") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
        // A player's file is held to 4 MB (a big FG character with all its notes is well under 1 MB); the GM's is not.
        if (client.role !== "dm" && String(msg.text ?? "").length > 4 * 1024 * 1024) {
          answer({ ok: false, error: "That character file is too big to import (4 MB at most)." });
          return;
        }
        const source = ["auto", "fg", "foundry", "kraken", "roll20"].includes(text(msg.source, "auto")) ? text(msg.source, "auto") : "auto";
        importCharacter(agentHandle, msg.text, { owner, source, seat: client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name } })
          .then(({ record: imported, format, report }) => {
            const record = worldbuilding.adoptImported(agentHandle, imported);
            addChat({ id: client.id, from: client.name, text: `Imported ${record.name}${client.role === "dm" ? "" : `, level ${Number(record.data?.level) || 0}`} (${format === "fg" ? "Fantasy Grounds XML" : format === "foundry" ? "Foundry VTT" : format === "roll20" ? "Roll20" : format === "kraken" ? "Maelstrom" : "a file"}).`, at: Date.now() });
            answer({ ok: true, id: record.id, format, report });
          })
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not import that character." }));
        return;
      }

      // Level up from a sheet: the owner or the GM.
      // FG's "GM is typing": the GM's entry has words in it (on) or not; the players are told (it lapses by itself).
      if (msg.type === "typing") {
        if (client.role !== "dm") return;
        for (const [ws, other] of clients) if (other.role !== "dm") send(ws, { type: "typing", on: Boolean(msg.on) });
        return;
      }

      if (msg.type === "level-up") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot level up that character." });
          return;
        }
        if (worldbuilding.isWb(record)) {
          send(ws, { type: "error", reason: "A Worldbuilding character has no levels: change its fields instead." });
          return;
        }
        const choices = msg.choices && typeof msg.choices === "object" ? { hp: msg.choices.hp === "average" ? "average" : "roll", subclass: text(msg.choices.subclass, "").slice(0, 120), asi: msg.choices.asi && typeof msg.choices.asi === "object" ? msg.choices.asi : {}, feat: text(msg.choices.feat, "").slice(0, 120), expertise: Array.isArray(msg.choices.expertise) ? msg.choices.expertise.slice(0, 4).map((key) => text(key, "").slice(0, 40)) : [], spells: Array.isArray(msg.choices.spells) ? msg.choices.spells.slice(0, 12).map((name) => text(name, "").slice(0, 120)) : [] } : {};
        levelUp(agentHandle, record, msg.package, client.role === "dm" ? record.name : client.name, choices).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not level up." }),
        );
        return;
      }

      // Fate: a character's rolls, invokes, compels, fate points, stress and
      // consequences, milestones (id: the character); or the table's own (no
      // id): the scene's aspects, the GM's pool, the conflict's kind.
      if (msg.type === "fate") {
        const fate = require("./fate.cjs");
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        const fail = (error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        if (!fate.isFateRuleset(ruleset)) {
          send(ws, { type: "error", reason: "This campaign does not play Fate." });
          return;
        }
        if (!msg.id) {
          fate.tableFate(agentHandle, String(msg.action ?? ""), args, seatOf(client), client.role === "dm" ? "GM" : client.name).catch(fail);
          return;
        }
        const record = records.get(String(msg.id), seatOf(client));
        if (!record || !fate.isFate(record) || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "That is not your Fate character." });
          return;
        }
        fate.actionFate(agentHandle, record, String(msg.action ?? ""), args, seatOf(client), client.role === "dm" ? record.name : client.name).catch(fail);
        return;
      }

      // Ironsworn and Starforged: moves, burning momentum, choices, progress tracks,
      // assets, the oracles, Delve's sites and the tracker's foes (electron/ironsworn.cjs).
      if (msg.type === "ironsworn") {
        const iron = require("./ironsworn.cjs");
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const action = String(msg.action ?? "");
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        let run;
        if (iron.TABLE_ACTIONS.has(action)) run = iron.tableIronsworn(agentHandle, action, args, seatOf(client), client.role === "dm" && !["oracle", "site"].includes(action) ? "Combat" : client.name);
        else {
          const record = records.get(String(msg.id ?? ""), seatOf(client));
          if (!record || !iron.isIronsworn(record) || (client.role !== "dm" && record.owner !== client.name)) {
            answer({ ok: false, error: "That is not your Ironsworn character." });
            return;
          }
          run = iron.actionIronsworn(agentHandle, record, action, args, seatOf(client), client.role === "dm" ? record.name : client.name);
        }
        run
          .then((result) => answer({ ok: true, id: String(msg.id ?? ""), result: result && typeof result === "object" && "record" in result ? { ...result, record: undefined } : result }))
          .catch((error) => {
            answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." });
            send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
          });
        return;
      }

      // Bookkeeping (electron/bookkeeping.cjs): a character's ammunition picked up, an item used
      // (on whom: to), a ration eaten, skins filled, a pack opened, an item put in a container, the
      // GM's exhaustion; and the rests (rest: a character's, or the GM's whole party). Answered as an op.
      if (msg.type === "bookkeeping" || msg.type === "rest") {
        const seat = seatOf(client);
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: String(msg.id ?? ""), ...(ok ? { result } : { error }) });
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        const run = async () => {
          const api = bookkeeping();
          await api.ready;
          if (msg.type === "rest") return api.rest({ id: msg.id ? String(msg.id) : undefined, party: Boolean(args.party), kind: String(args.kind ?? msg.action ?? "long"), hitDice: args.hitDice === undefined ? undefined : Number(args.hitDice) }, seat);
          const record = records.get(String(msg.id ?? ""), seat);
          if (!record || record.type !== "character") throw new Error("No such character.");
          return api.act(record, String(msg.action ?? ""), args, seat);
        };
        run()
          .then((result) => {
            syncTorches(false);
            reply(true, result);
          })
          .catch((error) => {
            reply(false, null, error instanceof Error ? error.message : "Could not do that.");
            send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
          });
        return;
      }

      // Cairn: what a character does outside the fight (rest, Fatigue, spells, Scars, Growth).
      if (msg.type === "cairn") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || !require("./cairn.cjs").isCairn(record) || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "That is not your Cairn character." });
          return;
        }
        require("./cairn.cjs")
          .actionCairn(agentHandle, record, String(msg.action ?? ""), msg.args && typeof msg.args === "object" ? msg.args : {}, seatOf(client), client.role === "dm" ? record.name : client.name)
          .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // Apeira Astra: experience spent on a skill or a characteristic.
      if (msg.type === "character-improve") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot improve that character." });
          return;
        }
        require("./astra.cjs")
          .improveAstra(agentHandle, record, { skill: msg.skill ? String(msg.skill) : "", attribute: msg.attribute ? String(msg.attribute) : "" }, seatOf(client), client.role === "dm" ? record.name : client.name)
          .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not improve." }));
        return;
      }

      // Apeira Astra: a Mark awarded (the GM), a trick learned with it (the player), or a correction (the GM).
      if (msg.type === "character-mark") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot change that character's Marks." });
          return;
        }
        require("./astra.cjs")
          .markAstra(agentHandle, record, { action: String(msg.action ?? ""), trick: String(msg.trick ?? "") }, seatOf(client), client.role === "dm" ? record.name : client.name)
          .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change the Marks." }));
        return;
      }

      // FG's Library of an adventure module (the GM's): NPCs, encounters, parcels, tables.
      if (msg.type === "library") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "The Library is the GM's." });
          return;
        }
        const library = require("./library.cjs");
        (async () => {
          const moduleName = String(msg.module ?? "");
          // Only an active book's lists and records.
          requireActiveBook(msg.action === "list" ? moduleName : bookOfPath(msg.path) || moduleName);
          // Its module converted first, off this thread (once).
          await prepareModule(library.resolved(moduleName));
          if (msg.action === "list") send(ws, { type: "library", module: moduleName, kind: msg.kind, items: library.list(moduleName, String(msg.kind ?? ""), String(msg.search ?? "")) });
          else if (msg.action === "npc") await combat.add({ recordId: library.ensureNpc(agentHandle, String(msg.path)).id, count: msg.count }, seatOf(client));
          else if (msg.action === "battle") await library.addBattle(agentHandle, String(msg.path), { place: msg.place !== false });
          else if (msg.action === "parcel") library.giveParcel(agentHandle, String(msg.path), party);
          else if (msg.action === "table") library.rollTable(agentHandle, String(msg.path), client.name);
          else if (msg.action === "story") send(ws, { type: "library", module: moduleName, kind: `story:${msg.path}`, items: [library.storyEntry(String(msg.path))] });
          else throw new Error("What should the Library do?");
        })().catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "The Library could not do that." }));
        return;
      }

      // Dual class or reclass at a level up: the owner or the GM.
      if (msg.type === "class-change") {
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot change that character's class." });
          return;
        }
        if (worldbuilding.isWb(record)) {
          send(ws, { type: "error", reason: "A Worldbuilding character has no classes: change its fields instead." });
          return;
        }
        changeClass(agentHandle, record, String(msg.mode), String(msg.className ?? ""), client.role === "dm" ? record.name : client.name).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change the class." }),
        );
        return;
      }

      // A record dropped on a character sheet (FG's sheet drop): a race or
      // class, a spell, an item. The owner or the GM, with a record this seat sees.
      if (msg.type === "character-drop") {
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        const source = records.get(String(msg.recordId ?? ""), seatOf(client));
        if (!record || record.type !== "character" || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot change that character." });
          return;
        }
        // A treasure parcel dropped on a sheet (FG's, the GM's): its items into the gear, its coins into the purse.
        if (source?.type === "treasureparcel" || source?.type === "treasureparcels") {
          if (client.role !== "dm") {
            send(ws, { type: "error", reason: "The GM hands out parcels." });
            return;
          }
          require("./content.cjs")
            .parcelAction(agentHandle, { action: "character", id: source.id, character: record.id }, "GM")
            .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not give the parcel." }));
          return;
        }
        (worldbuilding.isWb(record) ? worldbuilding.dropWb(agentHandle, record, source, client.name) : dropOnCharacter(agentHandle, record, source, client.name)).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "That does not go on the sheet." }),
        );
        return;
      }

      // A SIEGE check from a sheet: the owner or the GM rolls it.
      // The character sheet: fields typed on it, then every number worked out again.
      // Starships (the 2d6 games): the GM makes one from a design; its sheet's
      // edits (a player takes a station with their own character).
      if (msg.type === "starship") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const ships = require("./starships.cjs");
        const work =
          msg.action === "create"
            ? ships.createShip(agentHandle, { name: text(msg.name, ""), design: text(msg.design, "Free Trader"), visibility: msg.visibility === "gm" ? "gm" : "all" }, seatOf(client))
            : (async () => {
                const record = records.get(String(msg.id ?? ""), seatOf(client));
                if (!record || record.type !== "starship") throw new Error("No such ship.");
                return ships.editShip(agentHandle, record, msg.changes, seatOf(client));
              })();
        work.then((record) => answer({ ok: true, id: record.id })).catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // Traveller's character wizard (the GM's KrakenCharWizardMGT2): a player's Traveller made term by term, the host's dice rolling.
      if (msg.type === "mgt2-life") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
        require("./mgt2.cjs")
          .lifeAction(agentHandle, owner, { action: text(msg.action, "view"), name: text(msg.name, ""), fn: text(msg.fn, ""), args: Array.isArray(msg.args) ? msg.args.slice(0, 4) : [], build: msg.build && typeof msg.build === "object" ? msg.build : undefined }, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, player: true, builtFor: client.name })
          .then((result) => answer({ ok: true, id: result.id ?? "", life: result.life ?? null, problems: result.problems ?? [] }))
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // A Race, Background or Class dropped on a 5E sheet, with the choices its dialog made (or plan: what it asks).
      // The owner or the GM, with a record this seat sees; answered as an op so the dialog shows a refusal.
      if (msg.type === "character-apply") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        const source = records.get(String(msg.recordId ?? ""), seatOf(client));
        const dnd5e = require("./dnd5e.cjs");
        if (!record || record.type !== "character" || !dnd5e.is5e(record) || (client.role !== "dm" && record.owner !== client.name)) {
          answer({ ok: false, error: "You cannot change that character." });
          return;
        }
        dnd5e
          .apply5e(agentHandle, record, source, { choices: msg.choices, plan: msg.plan === true }, seatOf(client), client.role === "dm" ? record.name : client.name)
          .then((result) => answer({ ok: true, id: record.id, result: result.plan ?? { summary: result.summary } }))
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not apply that." }));
        return;
      }

      if (msg.type === "character-edit") {
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        if (!record || record.type !== "character") {
          send(ws, { type: "error", reason: "No such character." });
          return;
        }
        editCharacter(agentHandle, record, msg.changes, seatOf(client)).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change that." }));
        return;
      }

      if (msg.type === "siege-check") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot roll for that character." });
          return;
        }
        // A Worldbuilding character's number field: d20 + it, or the field's own formula.
        if (worldbuilding.isWb(record)) {
          withManual(msg, () => worldbuilding.rollWb(agentHandle, record, { field: msg.attribute, bonus: msg.bonus, dc: msg.dc, label: msg.label }, client.role === "dm" ? record.name : client.name), client).catch((error) =>
            send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }),
          );
          return;
        }
        withManual(msg, () => siegeCheck(agentHandle, record, { attribute: msg.attribute, cl: msg.cl, bonus: msg.bonus, label: msg.label, addLevel: typeof msg.addLevel === "boolean" ? msg.addLevel : undefined, ...(["check", "save", "skill", "morale", ...(require("../shared/rulesets/registry.mjs").rulesetOfRecord(record.data?.ruleset).rollKinds ?? [])].includes(msg.kind) ? { kind: msg.kind, skill: text(msg.skill, ""), dc: num(msg.dc, 0), advantage: ["advantage", "disadvantage", "boon", "bane"].includes(msg.advantage) ? msg.advantage : "" } : {}) }, client.role === "dm" ? record.name : client.name), client).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }),
        );
        return;
      }

      // The campaign's content (electron/content.cjs): copies, story, random tables, identifying
      // items, encounters, parcels, quests. The GM's, but for a table roll; answered as an op.
      if (["record-copy", "record-revert", "story", "table-roll", "identify", "encounter", "parcel", "quest", "npc-import", "item-forge", "race-import", "item-import", "module-export", "foundry-import"].includes(msg.type)) {
        const seat = seatOf(client);
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: result?.id ?? "", ...(ok ? { result } : { error }) });
        require("./content.cjs")
          .message(agentHandle, msg, { seat, from: client.role === "dm" ? "GM" : client.name, readBook: agentHandle.readBookRecord })
          .then((result) => reply(true, result))
          .catch((error) => reply(false, null, error instanceof Error ? error.message : "Could not do that."));
        return;
      }

      // Record changes from a client: { op: create | update | delete, ... }.
      // The answer carries req back so the client can match it.
      if (msg.type === "op") {
        const seat = seatOf(client);
        try {
          if (seat?.role !== "dm") playerOp(msg, records, ruleset);
          let record;
          if (msg.op === "create") record = records.create(msg.input, seat);
          else if (msg.op === "update") record = records.update(msg.id, msg.patch, seat, { replace: msg.replace === true });
          else if (msg.op === "delete") record = records.remove(msg.id, seat);
          else throw new Error("Unknown change.");
          send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: record.id });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req ?? null, ok: false, error: error instanceof Error ? error.message : "Not allowed." });
        }
        return;
      }

      // Sounds, the GM's: a one-shot or effect for everyone (a folder plays one of
      // its sounds at random), the ambience loops, the music, and the chat's triggers.
      if (["sound-play", "sound-stop", "ambience", "music", "sound-triggers", "scene-sound"].includes(msg.type)) {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM plays sounds for the table." });
          return;
        }
        try {
          if (msg.type === "sound-play") playSound(msg.id, msg.volume);
          else if (msg.type === "sound-stop") broadcast({ type: "sound-stop", ...(typeof msg.id === "string" && msg.id ? { id: msg.id.slice(0, 300) } : {}) });
          else if (msg.type === "ambience") ambience(msg.action, msg.id, msg.volume);
          else if (msg.type === "scene-sound") sceneSound(String(msg.action ?? "view"));
          else if (msg.type === "music") music(msg.action, msg.id, msg);
          // A sound pack's own trigger switched on or off (the Chat triggers tab), else the GM's whole list.
          else if (msg.pack && typeof msg.pack === "object") setPackTrigger(msg.pack.id, msg.pack.enabled);
          else setTriggers(msg.triggers);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not play that." });
        }
        return;
      }

      // FG's /kick: the GM sends a player away from the table.
      if (msg.type === "kick") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM can kick." });
          return;
        }
        const gone = kick(msg.name, { ban: Boolean(msg.ban) });
        if (!gone) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
        return;
      }
      // The GM's Ban list: read it, or let someone sit here again.
      if (msg.type === "bans") {
        if (client.role !== "dm") return;
        if (msg.action === "unban" && !unban(msg.name)) send(ws, { type: "error", reason: `${text(msg.name, "")} is not banned.` });
        else send(ws, { type: "bans", bans });
        return;
      }
      // Away (/afk, idle) and a raised hand: a player's own; the GM's for a player (name).
      if (msg.type === "presence") {
        const change = { ...(msg.afk !== undefined ? { afk: msg.afk } : {}), ...(msg.idle !== undefined ? { idle: msg.idle } : {}), ...(msg.hand !== undefined ? { hand: msg.hand } : {}) };
        if (client.role === "dm") {
          const seat = presenceOf(msg.name);
          if (!seat) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
          else setPresence(seat, change);
        } else setPresence(client, change);
        return;
      }
      // The GM rings a player's bell.
      if (msg.type === "ring") {
        if (client.role !== "dm") return;
        if (!ring(msg.name, client.name)) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
        return;
      }
      // The GM pulls the players' maps to the GM's view.
      if (msg.type === "view-pull") {
        if (client.role !== "dm") return;
        try {
          const done = pullView(msg, client.name);
          send(ws, { type: "notice", text: done.pulled ? `Pulled ${done.pulled} player${done.pulled === 1 ? "" : "s"} to your view.` : "No players to pull." });
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
        }
        return;
      }
      // Ask the players: an owner rolls their character's part of the party's roll from its card (the GM anyone's).
      if (msg.type === "party-prompt-roll") {
        promptRoll(String(msg.prompt ?? ""), String(msg.member ?? ""), seatOf(client)).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }));
        return;
      }

      // The GM's Session Log: the sittings, one's chat, an export (answered as an op).
      if (msg.type === "chat-log") {
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, ...(ok ? { result } : { error }) });
        try {
          if (client.role !== "dm") throw new Error("The Session Log is the GM's (your own chat exports from the chat itself).");
          reply(true, sessionLog({ action: msg.action, id: msg.id, format: msg.format, title: msg.title }));
        } catch (error) {
          reply(false, null, error instanceof Error ? error.message : "Could not read the log.");
        }
        return;
      }

      // FG's /vote: a question everyone answers yes or no; the counts show to all.
      if (msg.type === "vote") {
        const question = text(msg.question, "").slice(0, 200);
        if (question) startVote(question, client);
        return;
      }
      if (msg.type === "vote-cast") {
        castVote(String(msg.id ?? ""), msg.choice, client.name);
        return;
      }
      // A ready check: the GM asks who is back at the table (after a break); each player answers I'm back.
      if (msg.type === "ready-check") {
        if (client.role === "dm") startReadyCheck(client);
        return;
      }
      if (msg.type === "ready-back") {
        if (client.role === "player") answerReady(String(msg.id ?? ""), client.name);
        return;
      }
      if (msg.type === "ready-end") {
        if (client.role === "dm") endReadyCheck();
        return;
      }
      // The GM's Folders window's Refresh, from a browser seat (the app's own window asks its backend directly).
      if (msg.type === "content-refresh") {
        if (client.role !== "dm") return;
        agentHandle.contentChanged?.();
        return;
      }
      // FG's /save: the GM saves the campaign now.
      if (msg.type === "save") {
        if (client.role !== "dm") return;
        // Only "saved" when it is on the disk (onChange returns false when the write failed).
        if (onChange("save") === false) send(ws, { type: "error", reason: "The campaign could not be saved to the disk. Check the drive has space and nothing has the campaign's files open, then save again. Until then a copy of the unsaved campaign is kept in the recovery folder beside your campaigns." });
        else send(ws, { type: "notice", text: "Campaign saved." });
        return;
      }

      // FG's Share: the table map shown to the players, or not (they are sent no map).
      if (msg.type === "scene-share") {
        if (client.role !== "dm" || !scene) return;
        holdBack(scene.id, !msg.on);
        onChange("table");
        broadcastScene();
        sendMaps();
        return;
      }

      // The GM's image window: an image opened privately, closed, or a test.
      if (msg.type === "prep-close" || msg.type === "playtest") {
        if (client.role !== "dm") return;
        try {
          if (msg.type === "prep-close") {
            testing = false;
            previewing = false;
            previewTokenId = "";
            prep.clearScene();
          } else if (msg.preview !== undefined) {
            // Player vision preview on or off (a play test ends first).
            if (testing) setPlaytest(false);
            previewing = Boolean(msg.preview);
            previewAs = previewing ? text(msg.as, "").slice(0, 24) : "";
            previewTokenId = previewing ? text(msg.tokenId, "").slice(0, 64) : "";
          } else {
            previewing = false;
            previewTokenId = "";
            setPlaytest(Boolean(msg.on), msg.at);
          }
          sendMaps();
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
        }
        return;
      }

      // A drag's walk shown as it goes (a player is never sent the walls): the squares round them, or the straight line.
      if (msg.type === "token-route") {
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: "", ...(ok ? { result } : { error }) });
        try {
          reply(true, mapOf(client).routeOf(String(msg.id ?? ""), { x: num(msg.x, NaN), y: num(msg.y, NaN) }, seatOf(client)));
        } catch (error) {
          reply(false, null, error instanceof Error ? error.message : "No way there.");
        }
        return;
      }
      // The map: tokens, doors, line of sight and pings (mapState.cjs decides
      // who may do what).
      if (["token-place", "token-move", "token-remove", "token-update", "door", "sight", "lock", "scene-settings", "light-place", "light-update", "light-remove", "draw", "draw-update", "draw-erase", "draw-clear", "death-marker", "wall", "map-undo", "mask", "label", "map-group", "fx", "tile", "explored-reset", "token-undo", "move-approve", "map-sound", "trap", "map-region", "door-found", "door-kind", "door-sounds"].includes(msg.type)) {
        if (client.role !== "dm" && hiddenFor(client)) {
          send(ws, { type: "error", reason: "No map is open." });
          return;
        }
        const working = mapOf(client);
        // Testing: the GM's moves of the test token are a player's (walls, locks).
        const testToken = (id) => testing && client.role === "dm" && working.tokens().some((token) => token.id === id && token.owner === TEST_SEAT.name);
        const seat = seatOf(client);
        try {
          if (msg.type === "token-place") {
            const x = num(msg.x, NaN);
            const y = num(msg.y, NaN);
            const record = msg.recordId ? records.get(msg.recordId, seat) : null;
            let token = null;
            if (record?.type === "character") {
              const existing = working.tokens().find((item) => item.recordId === record.id);
              if (existing && Number.isFinite(x) && Number.isFinite(y)) {
                working.move(existing.id, { x, y }, seat, { snap: true });
                token = existing;
              }
            }
            if (!token) token = working.place({ recordId: msg.recordId, name: msg.name, x, y, hidden: msg.hidden }, seat);
            // Placing a character onto any open map auto-adds them to both Party Sheet & Combat Tracker (linked to their token).
            if (record?.type === "character" && token) {
              const gmSeat = { role: "dm", name: "GM" };
              const partyRec = records.get("party");
              const existingMembers = Array.isArray(partyRec?.data?.members) ? partyRec.data.members : [];
              if (!existingMembers.includes(record.id)) {
                if (partyRec) {
                  records.update("party", { data: { ...partyRec.data, members: [...existingMembers, record.id] } }, gmSeat);
                } else {
                  records.create({ id: "party", type: "party", name: "Party", visibility: "all", data: { members: [record.id], parcel: { coins: {}, items: {} }, quests: {}, encounters: {}, order: { marching: [], watches: {} } } }, gmSeat);
                }
              }
              const ctEntry = combat.entries().find((item) => item.recordId === record.id);
              if (!ctEntry) {
                void combat.add({ recordId: record.id, tokenId: token.id, faction: "friend" }, gmSeat).then(() => syncTorches(false)).catch(() => undefined);
              } else if (ctEntry.tokenId !== token.id) {
                combat.update(ctEntry.id, { tokenId: token.id }, gmSeat);
              }
              syncTorches(false);
            }
          } else if (msg.type === "token-move" && Array.isArray(msg.moves)) {
            // A group dragged together (in Player vision preview, walls block the GM just like players).
            const moved = working.moveMany(msg.moves.slice(0, 400), seat, { snap: msg.snap !== false, ...(previewing ? { collide: working.sightOn() } : {}) });
            if (moved.some((item) => item.requested)) {
              send(ws, { type: "notice", text: "The GM has locked token movement: your move waits for the GM." });
              const names = moved.filter((item) => item.requested).map((item) => item.token?.name || "Token").join(", ");
              for (const [peer, info] of clients) if (info.role === "dm") send(peer, { type: "notice", text: `Move requested: ${names} (${seat.name})` });
            } else if (moved.some((item) => item.blocked)) send(ws, { type: "notice", text: "A wall is in the way." });
          } else if (msg.type === "token-move") {
            const to = { x: num(msg.x, NaN), y: num(msg.y, NaN) };
            if (!Number.isFinite(to.x) || !Number.isFinite(to.y) || Math.abs(to.x) > 1e7 || Math.abs(to.y) > 1e7) throw new Error("Where to?");
            // Waypoints set while dragging (Space): the token goes through each in turn.
            const via = Array.isArray(msg.via) ? msg.via.slice(0, 30) : [];
            const mover = testToken(String(msg.id ?? "")) ? TEST_SEAT : seat;
            const moveOpts = { snap: msg.snap !== false, ...(previewing ? { collide: working.sightOn() } : {}) };
            const { token: movedToken, blocked, requested, request } = via.length ? working.moveVia(String(msg.id ?? ""), [...via, to], mover, moveOpts) : working.move(String(msg.id ?? ""), to, mover, moveOpts);
            // Locked: FG's TokenMoveManager, the move waits for the GM's yes.
            if (requested) {
              send(ws, { type: "notice", text: "The GM has locked token movement: your move waits for the GM." });
              const distText = request ? ` (${request.distance} ${request.units})` : "";
              for (const [peer, info] of clients) if (info.role === "dm") send(peer, { type: "notice", text: `Move requested: ${movedToken?.name || "Token"}${distText} by ${seat.name}` });
            } else if (blocked) send(ws, { type: "notice", text: "A wall is in the way." });
          } else if (msg.type === "token-undo") {
            // Undo a move: a player their own last move, the GM any.
            working.undoMove(String(msg.id ?? ""), testToken(String(msg.id ?? "")) ? TEST_SEAT : seat);
          } else if (msg.type === "map-sound") {
            // The GM's sounds placed on the map (Scene settings): placed, changed, removed.
            if (msg.action === "add") working.addMapSound(msg.sound ?? {}, seat);
            else if (msg.action === "update") working.updateMapSound(String(msg.id ?? ""), msg.patch ?? {}, seat);
            else if (msg.action === "remove") working.removeMapSound(String(msg.id ?? ""), seat);
            else throw new Error("What should the sound do?");
          } else if (msg.type === "move-approve") {
            // The GM's approval strip: a player's locked move (or all of them) accepted or cancelled.
            if (client.role !== "dm") throw new Error("Only the GM approves moves.");
            working.approveMoves(msg.all ? "all" : Array.isArray(msg.ids) ? msg.ids.map(String).slice(0, 400) : [String(msg.id ?? "")], msg.accept !== false, seat);
          } else if (msg.type === "token-remove") {
            working.remove(String(msg.id ?? ""), seat);
          } else if (msg.type === "token-update") {
            const tokenId = String(msg.id ?? "");
            const patch = msg.patch ?? {};
            const stockLightPreset = (val) => {
              const raw = typeof val === "string" ? val : val?.name;
              const p = lightPresetOf(raw);
              if (p) return p;
              if (/^light([-\s]+spell)?$/i.test(String(raw ?? "").trim())) return "light-spell";
              if (/^daylight$/i.test(String(raw ?? "").trim())) return "daylight";
              return "";
            };
            const isClearingLight = patch.light !== undefined && (patch.light === null || patch.light === "" || patch.light === "none");
            const presetLightId = patch.light !== undefined && !isClearingLight ? stockLightPreset(patch.light) : "";
            if (isClearingLight || presetLightId) {
              const restPatch = { ...patch };
              delete restPatch.light;
              const api = effects();
              const runLight = async () => {
                await api.ready;
                const token = working.tokens().find((item) => item.id === tokenId);
                if (!token) throw new Error("No such token on this map.");
                // Non-DM seats may only change lights on tokens they control.
                if (seat.role !== "dm" && !working.canControl(tokenId, seat)) throw new Error("Only the GM can change tokens.");
                const entry = combat.entries().find((item) => item.tokenId === token.id || (token.recordId && item.recordId === token.recordId));
                // Check player effect permission BEFORE removing existing light state or mutating facing.
                if (seat.role !== "dm") {
                  const owner = entry ? combat.owner(entry) : token.owner || (token.recordId ? records.get(token.recordId)?.owner ?? "" : "");
                  api.mayTouch({ owner }, seat, "light");
                }
                const isPureLightEffect = (eff) => api.kindOf(eff?.label) === "light";
                // Clear any existing token.light and any existing LIGHT: effects so there's one unified light on the character.
                const removeOldLights = () => {
                  if (token.light) working.update(tokenId, { light: null }, seat);
                  const canStrip = (eff) => /\bLIGHT\s*:/i.test(String(eff.label ?? "")) && (seat.role === "dm" || (!eff.gmOnly && isPureLightEffect(eff)));
                  const oldTokEffects = (working.tokenEffects(tokenId) ?? []).filter(canStrip);
                  if (oldTokEffects.length) {
                    working.setTokenEffects(tokenId, working.tokenEffects(tokenId).filter((eff) => !canStrip(eff)));
                  }
                  if (entry) {
                    for (const eff of [...(entry.effects ?? [])]) {
                      if (!canStrip(eff)) continue;
                      if (seat.role === "dm") combat.removeEffect(entry.id, eff.id, { role: "dm", name: "GM" });
                      else api.remove({ to: { entryId: entry.id }, effectId: eff.id }, seat);
                    }
                  }
                };
                if (Object.keys(restPatch).length) working.update(tokenId, restPatch, seat);
                if (isClearingLight) {
                  removeOldLights();
                } else {
                  removeOldLights();
                  // Directional beam lights (bullseye lantern, flashlight, headlamp) ensure token.facing is visible so rotating sweeps the cone.
                  if (["bullseye", "flashlight", "headlamp"].includes(presetLightId) && token.facing == null) {
                    working.update(tokenId, { facing: 0 }, seat);
                  }
                  const onTableMap = map.scene() && map.tokens().some((item) => item.id === tokenId);
                  if (entry) api.apply({ to: { entryId: entry.id }, preset: presetLightId }, seat);
                  else if (onTableMap) api.apply({ to: { tokenId }, preset: presetLightId }, seat);
                  else {
                    // Unshared GM prep map token not on Combat Tracker: apply preset effect directly onto the prep token + consume from pack.
                    const presetObj = api.list(seat).find((item) => item.id === presetLightId);
                    if (presetObj) {
                      const lit = bookkeeping().light({ kind: "token", token }, presetLightId, seat);
                      if (lit?.note) addChat({ id: "table", from: "Light", text: lit.note, at: Date.now(), kind: "story" });
                      working.setTokenEffects(tokenId, [...working.tokenEffects(tokenId), { label: presetObj.label, duration: (presetObj.burn || 60) * 10, total: (presetObj.burn || 60) * 10, icon: presetObj.icon || "light" }]);
                      addChat({ id: "table", from: "Light", text: `${token.name} lights a ${presetObj.label.split(";")[0].trim()}${lit?.spent ? ` (from the pack: ${lit.spent}, ${lit.left} left)` : ""}.`, at: Date.now(), kind: "story", ...(token.hidden ? { secret: true } : {}) });
                    } else {
                      working.update(tokenId, { light: patch.light }, seat);
                    }
                  }
                }
                sendCombat();
                sendMaps();
                syncTorches(false);
              };
              void runLight().catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change light." }));
            } else {
              working.update(tokenId, patch, seat);
              syncTorches(false);
            }
          } else if (msg.type === "door-kind") {
            // What a door is made of (the map editor's Door kind): its sound and its words in chat.
            working.setDoorKind(String(msg.id ?? ""), String(msg.kind ?? ""), seat);
          } else if (msg.type === "door-sounds") {
            // The GM's own open and close sounds for a door (the door's right-click menu).
            working.setDoorSounds(String(msg.id ?? ""), { open: msg.open === undefined ? undefined : String(msg.open ?? ""), close: msg.close === undefined ? undefined : String(msg.close ?? "") }, seat);
          } else if (msg.type === "door-found") {
            // A secret door found: the players see it and use it (off: hidden again).
            working.setFound(String(msg.id ?? ""), msg.on !== false, seat);
          } else if (msg.type === "trap") {
            // The GM's Traps sprung strip (and the trap's eye on the map): roll, apply, let go; shown to the players or hidden.
            if (client.role !== "dm") throw new Error("Only the GM decides what a trap does.");
            if (msg.action === "reveal") working.updateRegion(String(msg.region ?? ""), { revealed: msg.on !== false }, seat);
            else if (["save", "damage", "roll", "apply", "release"].includes(msg.action)) resolveTrap(working, String(msg.tokenId ?? ""), msg.action).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "The trap could not do that." }));
            else throw new Error("What should the trap do?");
          } else if (msg.type === "map-region") {
            // Tabletop Map Editor's Regions tab (traps, pits, difficult terrain, teleports).
            if (msg.action === "add") working.addRegion(msg.region ?? {}, seat);
            else if (msg.action === "update") working.updateRegion(String(msg.id ?? ""), msg.patch ?? {}, seat);
            else if (msg.action === "remove") working.removeRegion(String(msg.id ?? ""), seat);
            else throw new Error("Unknown region action.");
          } else if (msg.type === "door") {
            // Who opens it, for the chat line (doorMoved): the character a player speaks as, the GM's voice.
            const as = client.role === "dm" ? text(msg.as, "").slice(0, 24) : speaksAs(client, msg.as);
            working.setDoor(String(msg.id ?? ""), msg.state === undefined ? undefined : num(msg.state, -1), seat, as);
          } else if (msg.type === "sight") {
            if (client.role !== "dm") throw new Error("Only the GM can change line of sight.");
            working.setSight(Boolean(msg.on));
          } else if (msg.type === "scene-settings") {
            working.updateSettings(msg.patch ?? {}, seat);
          } else if (msg.type === "draw") {
            working.draw({ points: msg.points, color: msg.color, width: msg.width, shape: msg.shape, fill: msg.fill, fillAlpha: msg.fillAlpha, alpha: msg.alpha, group: msg.group, fade: Boolean(msg.fade) }, seat);
          } else if (msg.type === "draw-update") {
            working.reshape(String(msg.id ?? ""), Array.isArray(msg.points) ? msg.points : [], seat);
          } else if (msg.type === "draw-erase") {
            working.erase(String(msg.id ?? ""), seat);
          } else if (msg.type === "death-marker") {
            if (msg.action === "clear") working.clearDeathMarkers(seat);
            else working.removeDeathMarker(String(msg.id ?? ""), seat);
          } else if (msg.type === "draw-clear") {
            working.clearDrawings(seat);
          } else if (msg.type === "light-place") {
            working.placeLight(msg.light ?? {}, seat);
          } else if (msg.type === "light-update") {
            working.updateLight(String(msg.id ?? ""), msg.patch ?? {}, seat);
          } else if (msg.type === "light-remove") {
            working.removeLight(String(msg.id ?? ""), seat);
          } else if (msg.type === "wall") {
            // The GM's map editor: walls drawn, changed, split, removed, cleared; every door closed.
            const ids = Array.isArray(msg.ids) ? msg.ids.map(String) : msg.id ? [String(msg.id)] : [];
            if (msg.action === "add") working.addWalls(msg.wall ?? {}, seat);
            else if (msg.action === "update") working.updateWalls(ids, msg.patch ?? {}, seat);
            else if (msg.action === "remove") working.removeWalls(ids, seat);
            else if (msg.action === "move") working.moveWalls(ids, num(msg.dx, NaN), num(msg.dy, NaN), seat);
            else if (msg.action === "shift-overlay")
              working.shiftOverlay(num(msg.dx, NaN), num(msg.dy, NaN), { walls: msg.walls !== false, lights: Boolean(msg.lights), regions: Boolean(msg.regions), labels: Boolean(msg.labels) }, seat);
            else if (msg.action === "move-items") working.moveItems({ walls: msg.walls, lights: msg.lights, regions: msg.regions, labels: msg.labels, fx: msg.fx }, num(msg.dx, NaN), num(msg.dy, NaN), seat);
            else if (msg.action === "move-point") working.movePoint(msg.from, msg.to, ids, seat);
            else if (msg.action === "split") working.splitWall(ids[0], num(msg.x, NaN), num(msg.y, NaN), seat);
            else if (msg.action === "clear") working.clearWalls(seat);
            else if (msg.action === "close-doors") working.closeDoors(seat);
            else throw new Error("What should the walls do?");
          } else if (msg.type === "map-undo") {
            working.undo(seat);
          } else if (msg.type === "label") {
            if (msg.action === "add") working.addLabel(msg.label ?? {}, seat);
            else if (msg.action === "update") working.updateLabel(String(msg.id ?? ""), msg.patch ?? {}, seat);
            else if (msg.action === "remove") working.removeLabel(String(msg.id ?? ""), seat);
            else if (msg.action === "renumber") working.renumber(String(msg.group ?? ""), seat, num(msg.start, 1));
            else throw new Error("What should the text do?");
          } else if (msg.type === "fx") {
            if (msg.action === "add") working.addFx(msg.fx ?? {}, seat);
            else if (msg.action === "update") working.updateFx(String(msg.id ?? ""), msg.patch ?? {}, seat);
            else if (msg.action === "remove") working.removeFx(String(msg.id ?? ""), seat);
            else if (msg.action === "prop-add") working.addVfxProp(msg.prop ?? {}, seat);
            else if (msg.action === "prop-update") working.updateVfxProp(String(msg.id ?? ""), msg.patch ?? {}, seat);
            else if (msg.action === "prop-remove") working.removeVfxProp(String(msg.id ?? ""), seat);
            else throw new Error("What should the effect do?");
          } else if (msg.type === "tile") {
            if (msg.action === "add") working.addTile(msg.tile ?? {}, seat);
            else if (msg.action === "update") working.updateTile(String(msg.id ?? ""), msg.patch ?? {}, seat);
            else if (msg.action === "order") working.orderTile(String(msg.id ?? ""), typeof msg.where === "number" ? Math.round(msg.where) : String(msg.where ?? ""), seat);
            else if (msg.action === "remove") working.removeTile(String(msg.id ?? ""), seat);
            else throw new Error("What should the image layer do?");
          } else if (msg.type === "map-group") {
            if (msg.action === "remove") working.removeGroup(String(msg.name ?? ""), seat);
            else working.updateGroup(String(msg.name ?? ""), msg.patch ?? {}, seat);
          } else if (msg.type === "mask") {
            working.setMask({ action: String(msg.action ?? ""), points: msg.points, id: msg.id, width: msg.width }, seat);
          } else if (msg.type === "lock") {
            if (client.role !== "dm") throw new Error("Only the GM can lock token movement.");
            working.setLocked(Boolean(msg.on));
          } else if (msg.type === "explored-reset") {
            // The GM's Reset explored: one player's memory of this scene, or everyone's.
            working.resetExplored(typeof msg.player === "string" ? msg.player.slice(0, 24) : "", seat);
          }
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
          sendMaps();
        }
        return;
      }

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
        return;
      }

      // Area templates (circle, cone, line, square): anyone places one in their
      // colour; target: true makes the creatures inside the targets of the one
      // who places it (the selected creature's, a player's own, the GM's whose turn it is).
      if (msg.type === "template") {
        if (client.role !== "dm" && hiddenFor(client)) {
          send(ws, { type: "error", reason: "No map is open." });
          return;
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
        return;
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
        const tokenOfEntry = (entry) => map.tokens().find((token) => token.id === entry.tokenId) ?? map.tokens().find((token) => entry.recordId && token.recordId === entry.recordId) ?? null;
        // A creature is on the table map when its token is (no map shown: everyone counts).
        const onTableMap = (entry) => !map.scene() || Boolean(tokenOfEntry(entry));
        const seat = seatOf(client);
        const run = async () => {
          switch (msg.action) {
            case "add":
              if (msg.place && msg.recordId) {
                const added = await combat.add({ recordId: msg.recordId, count: msg.count, hidden: msg.hidden }, seat);
                for (const entry of Array.isArray(added) ? added : [added]) {
                  if (entry.tokenId || !map.scene()) continue;
                  const token = map.place({ recordId: msg.recordId, name: entry.name, hidden: entry.hidden, faction: entry.faction }, seat);
                  combat.update(entry.id, { tokenId: token.id }, seat);
                }
              } else await combat.add(msg.entry ?? { recordId: msg.recordId, count: msg.count, tokenId: msg.tokenId, name: msg.name, faction: msg.faction }, seat);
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
              if (!map.scene()) throw new Error("Open a map first.");
              const isPartyDrop = msg.faction === "party";
              const faction = isPartyDrop ? "friend" : ["friend", "neutral", "foe"].includes(msg.faction) ? msg.faction : "foe";
              const grid = Number(map.scene().grid?.size) || 100;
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
                const own = entry.tokenId ? map.tokens().find((token) => token.id === entry.tokenId) : null;
                const isCharacter = records.get(entry.recordId)?.type === "character";
                const old = own ?? (isCharacter ? map.tokens().find((token) => token.recordId === entry.recordId) : null);
                if (old) {
                  if (!own) combat.update(entry.id, { tokenId: old.id }, seat);
                  map.move(old.id, { x, y }, seat, { snap: true });
                } else {
                  const token = map.place({ recordId: entry.recordId, name: entry.name, x, y, hidden: entry.hidden, faction: entry.faction, allowSecond: true }, seat);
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
              if (!map.scene()) throw new Error("Open a map first.");
              // A character keeps its one token on the map (FG): the one already there is moved and tied, not a second made.
              const own = entry.tokenId ? map.tokens().find((token) => token.id === entry.tokenId) : null;
              const isCharacter = records.get(entry.recordId)?.type === "character";
              const old = own ?? (isCharacter ? map.tokens().find((token) => token.recordId === entry.recordId) : null);
              const x = num(msg.x, NaN);
              const y = num(msg.y, NaN);
              if (old) {
                if (!own) combat.update(entry.id, { tokenId: old.id }, seat);
                return map.move(old.id, { x, y }, seat, { snap: true });
              }
              const token = map.place({ recordId: entry.recordId, name: entry.name, x, y, hidden: entry.hidden, faction: entry.faction, allowSecond: true }, seat);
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
              const ids = combat.entries().filter((entry) => {
                const token = tokenOfEntry(entry);
                return token && token.x >= x1 && token.x <= x2 && token.y >= y1 && token.y <= y2;
              }).map((entry) => entry.id);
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
                if (info?.area && casterToken && !info.casterEntry.targets.length) {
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
              return combat.targetArea(sourceId, { x: num(msg.x, 0), y: num(msg.y, 0), radius: num(msg.radius, 0) * per, faction: msg.faction ?? null }, seat, (entry) => map.tokens().find((token) => token.id === entry.tokenId) ?? map.tokens().find((token) => entry.recordId && token.recordId === entry.recordId) ?? null);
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
            case "krit-test":
              return combat.kritTest(String(msg.kind), String(msg.id), msg.targetId ? String(msg.targetId) : null, seat);
            default:
              throw new Error("Unknown tracker action.");
          }
        };
        withManual(["attack", "save", "death-save"].includes(msg.action) ? msg : {}, run, client).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // The party's watch order and formation: a player places their own
      // characters; the GM anyone, and fills, turns and clears the formation.
      if (msg.type === "party-order") {
        try {
          party.changeOrder(agentHandle, seatOf(client), msg);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        }
        return;
      }

      // Bastions (5E 2024): a player manages their own character's, the GM any, and advances the bastion turn.
      if (msg.type === "party-bastion") {
        try {
          const result = require("./bastion.cjs").bastionAction(agentHandle, seatOf(client), msg);
          send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not do that." });
        }
        return;
      }

      // A shop (electron/shop.cjs): the GM makes and stocks it; a player opens one shared with them and buys for
      // their own character; the GM sells a character's item to it. Answered as an op.
      if (msg.type === "shop") {
        const seat = seatOf(client);
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: result?.id ?? "", ...(ok ? { result } : { error }) });
        const { type: _type, req: _req, ...args } = msg;
        require("./shop.cjs")
          .shopAction(agentHandle, args, { seat, from: client.role === "dm" ? "GM" : client.name, readBook: agentHandle.readBookRecord })
          .then((result) => reply(true, result))
          .catch((error) => reply(false, null, error instanceof Error ? error.message : "Could not do that."));
        return;
      }

      // The party's stash, where players trade: put an item of your character's in, take one out into your character's gear.
      if (msg.type === "party-stash") {
        const seat = seatOf(client);
        const character = records.get(String(msg.character ?? ""), seat);
        if (!character || character.type !== "character" || (client.role !== "dm" && String(character.owner ?? "").toLowerCase() !== client.name.toLowerCase())) {
          send(ws, { type: "error", reason: "That is not your character." });
          return;
        }
        const who = client.role === "dm" ? "GM" : client.name;
        const run = msg.action === "put" ? party.stashPut(agentHandle, character, String(msg.key ?? ""), (changes) => editCharacter(agentHandle, character, changes, seat), who) : msg.action === "take" ? party.stashTake(agentHandle, character, String(msg.id ?? ""), who) : Promise.reject(new Error("Put or take."));
        run.catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // The party sheet's actions (the GM's): award XP, hand out the parcel,
      // group checks and saves.
      // FG's Sell (unassigned items at a percent of their cost) and Identified / Identify All on the parcel.
      if (msg.type === "party-sell" || msg.type === "party-identify" || msg.type === "party-attack") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM can do that." });
          return;
        }
        try {
          if (msg.type === "party-attack") party.partyAttack(agentHandle, msg.bonus ?? 0, client.name, Boolean(msg.secret));
          else if (msg.type === "party-sell") party.sellParcel(agentHandle, msg.percent ?? 50, client.name);
          else party.identifyParcel(agentHandle, text(msg.id, ""), msg.on !== false);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        }
        return;
      }
      if (["party-award-xp", "party-award", "party-add-award", "party-distribute", "party-group"].includes(msg.type)) {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM can do that." });
          return;
        }
        const run =
          msg.type === "party-award-xp"
            ? party.awardXP(agentHandle, msg.xp, client.name, text(msg.member, ""), text(msg.reason, "").slice(0, 300))
            : msg.type === "party-add-award"
              ? party.addCustomAward(agentHandle, { reason: text(msg.reason, "").slice(0, 300), xp: msg.xp, memberId: text(msg.member, ""), awardNow: Boolean(msg.awardNow) }, client.name)
              : msg.type === "party-award"
                ? party.awardEntries(agentHandle, msg.kind, msg.id, client.name)
                : msg.type === "party-distribute"
                  ? party.distribute(agentHandle, client.name)
                  : msg.mode || msg.kind === "skill" || msg.skill
                    ? // The party sheet's group roll for every game: a check, save or skill; rolled now, or asked of the players.
                      party.partyRoll(agentHandle, { kind: ["check", "save", "skill"].includes(msg.kind) ? msg.kind : "check", attribute: text(msg.attribute, "").slice(0, 60), skill: text(msg.skill, "").slice(0, 60), dc: num(msg.dc ?? msg.cl, 0), mode: msg.mode === "ask" ? "ask" : "roll", members: Array.isArray(msg.members) ? msg.members.slice(0, 40) : undefined }, client.name)
                    : party.groupCheck(agentHandle, msg.kind === "save" ? "save" : "check", msg.attribute, msg.cl, client.name);
        run.catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // The GM shares the map (FG's Share on an image): it opens on every player's screen, closed or not.
      if (msg.type === "map-share") {
        if (client.role !== "dm" || !scene) return;
        // Shared: no longer held back, and open on every player's screen (to: only these players, FG's share with chosen players).
        holdBack(scene.id, false);
        const to = Array.isArray(msg.to) ? msg.to.map((name) => text(name, "").slice(0, 40)).filter(Boolean).slice(0, 40) : [];
        if (to.length) sharedTo.set(scene.id, to);
        else sharedTo.delete(scene.id);
        onChange("table");
        broadcastScene();
        sendMaps();
        for (const [ws, other] of clients) if (!hiddenFor(other)) send(ws, { type: "map-share", name: scene.name, ...(to.length ? { to } : {}) });
        return;
      }

      if (msg.type === "ping") {
        const x = num(msg.x, NaN);
        const y = num(msg.y, NaN);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        // As the ruler: not to the players while the GM is on a private image or the map is held back.
        const privateToGm = client.role === "dm" && gmMap() === prep;
        const out = { type: "ping", x, y, from: client.name, color: playerColorOf(client), sceneId: scene?.id ?? null };
        for (const [ws, other] of clients) if (other.role === "dm" || !(privateToGm || hiddenFor(other))) send(ws, out);
        return;
      }

      // A ruler being measured (right-drag, with waypoints): shown to every
      // seat that sees this map as it moves, gone when it is let go. Not kept.
      if (msg.type === "ruler") {
        if (!scene) return;
        relayRuler(client, msg.points);
        return;
      }

      if (msg.type === "scene") {
        if (client.role !== "dm") return;
        const next = sanitizeScene(msg.scene);
        if (!next) return;
        // An image opened in the GM's image window: theirs alone, same master.
        if (msg.prep) {
          // A new image is seen as the GM sees it: a play test or vision preview of the table's map ends.
          testing = false;
          previewing = false;
          previewAs = "";
          if (Array.isArray(msg.scene?.tiles) && msg.scene.tiles.length) prep.seed(next.id, { tiles: storeTiles(msg.scene.tiles.slice(0, 300)) });
          prep.setScene(next);
          sendMaps();
          return;
        }
        // Put in play: the image window's image is the table's now.
        if (prep.scene()?.id === next.id) {
          testing = false;
          prep.clearScene();
        }
        const opened = scene?.id !== next.id;
        // A map saved with its vision preview on (FG's): the GM sees it as the players do, the first time it opens.
        if (opened && next.previewVision && !previewedMaps.has(next.id)) {
          previewedMaps.add(next.id);
          previewing = true;
          previewAs = "";
        }
        // Atomically promote staged scene artwork together with the scene metadata/walls/tokens commit.
        if (typeof msg.imageHash === "string") {
          if (msg.imageHash.length === 0) {
            image = null;
            imageVersion += 1;
          } else {
            const promoted =
              stagedImages.get(msg.imageHash) ||
              (preloaded && preloaded.hash === msg.imageHash ? preloaded : null) ||
              (image && image.hash === msg.imageHash ? image : null);
            if (promoted) {
              stagedImages.delete(msg.imageHash);
              image = promoted;
              if (preloaded && preloaded.hash === image.hash) preloaded = null;
              imageVersion += 1;
            }
          }
        }
        scene = next;
        // A scene with its own sound starts it (the soundscape goes on otherwise).
        if (opened && sceneSounds.has(next.id)) setSoundscape(freshScape(sceneSounds.get(next.id)));
        if (opened) sendSceneSound();
        // A bundle's tiles (Foundry's), placed the first time the scene opens.
        if (Array.isArray(msg.scene?.tiles) && msg.scene.tiles.length) map.seed(next.id, { tiles: storeTiles(msg.scene.tiles.slice(0, 300)) });
        map.setScene(next);
        broadcastScene();
        sendMaps();
      }
    };
    // One bad message never stops the table: it is logged, and a seat that has not joined is closed.
    ws.on("message", (raw) => {
      // A seat sent away (kicked, banned) is heard no more, though its connection has not closed yet.
      if (client.leaving && client.joined) return;
      try {
        const done = modifierScope(client.joined ? clearKey(client) : "", () => onMessage(raw), client.joined ? { id: client.id, name: client.name, gm: client.role === "dm" } : null);
        if (done && typeof done.catch === "function") done.catch((error) => console.error("a table message failed", error));
      } catch (error) {
        console.error("a table message failed", error);
        if (!client.joined) ws.close();
        else send(ws, { type: "error", reason: "That could not be done." });
      }
    });

    ws.on("close", (code) => {
      clearTimeout(joinTimer);
      // Dropped, not sent away and not left on purpose (the page's Leave closes with 4000): the seat waits for a reconnect.
      if (client.joined && client.role === "player" && !client.leaving && code !== 4000 && clients.get(ws) === client) linger(ws);
      else removeClient(ws);
    });
    ws.on("error", () => {
      clearTimeout(joinTimer);
      ws.close();
    });
  });

  // The art library's pictures changed (some deleted, some added): every seat gets the map's tokens again, so none
  // keeps showing a picture that is gone (a creature's face is picked again).
  art?.onChanged?.(() => sendMaps());
  // The Library reads a book by its id, name or title from the shelf's own file.
  if (books) {
    const bookNamed = (given) => {
      const wanted = String(given ?? "");
      return books.list().find((info) => info.id === wanted || info.name === wanted || info.title === wanted) ?? null;
    };
    require("./library.cjs").useShelf(
      (given) => {
        const found = bookNamed(given);
        return found ? books.file?.(found.id) ?? null : null;
      },
      books.html ? (given, text) => books.html(bookNamed(given)?.id ?? given, text) : null,
    );
  }
  let bookTablesCache = { key: null, tables: [] };
  // What agents (the MCP server, the in-app assistant) use. They act as the GM.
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

  const applyTheaterAction = (msg) => {
    const action = String(msg?.action ?? "");
    if (action === "view") return theater.viewFor({ role: "dm", name: "Agent" });
    if (action === "create") theater.create(msg.act);
    else if (action === "update") theater.update(String(msg.id ?? ""), msg.patch);
    else if (action === "delete") theater.remove(String(msg.id ?? ""));
    else if (action === "duplicate") theater.duplicate(String(msg.id ?? ""));
    else if (action === "live") {
      const act = theater.setLive(String(msg.id ?? ""));
      if (act && !act.keepAudio && (act.music || (act.ambience && act.ambience.length > 0))) {
        const nextScape = {
          ambience: act.ambience?.length ? act.ambience.map((a) => ({ id: a.id, volume: a.volume })) : soundscape.ambience,
          ambiencePaused: false,
          music: act.music
            ? {
                id: act.music.id,
                group: act.music.group || null,
                volume: act.music.volume,
                loop: true,
                startedAt: Date.now(),
                order: act.music.order === "shuffle" ? "shuffle" : "order",
                repeat: act.music.repeat !== "off",
                played: [],
              }
            : soundscape.music,
        };
        setSoundscape(nextScape);
      }
    } else if (action === "stop") theater.setLive(null);
    else if (action === "toggle-cast") theater.toggleCast(String(msg.actId ?? ""), String(msg.castId ?? ""), msg.visible);
    else if (action === "speak-cast") theater.speakCast(String(msg.actId ?? ""), String(msg.castId ?? ""));
    else if (action === "settings") theater.updateSettings(msg.settings);
    else throw new Error("Unknown theater action.");
    sendTheater();
    return theater.viewFor({ role: "dm", name: "Agent" });
  };

  const agentHandle = {
    torches: () => [...torchClocks.values()],
    torchAction: (tokenId, action) => torchAction(tokenId, action),
    theaterAction: (input) => applyTheaterAction(input),
    emitCombatVfxTest(vfx) {
      const currentScene = map.scene?.();
      if (!currentScene) throw new Error("No scene is open.");
      if (!vfx || typeof vfx !== "object") throw new Error("Provide a vfx payload.");
      const payload = { ...vfx, sceneId: currentScene.id, at: Date.now() };
      emitCombatVfx(payload);
      return payload;
    },
    // Whether a book is active here, and a refusal when it is not (its maps, pictures and records are off limits).
    activeBookId,
    requireActiveBook,
    seat: { role: "dm", name: "Agent" },
    // A token a trap holds: save, damage, roll, apply or release (as the GM's Traps sprung strip).
    resolveTrap: (tokenId, action) => resolveTrap(map, String(tokenId ?? ""), action),
    // A damage card changed (combat.cjs landOn, applyCard): its chat line keeps it and
    // every seat that sees the line is told; players do not see hidden creatures on it.
    cardUpdate(id, view) {
      const line = [...chat].reverse().find((item) => item.roll?.card === id);
      if (!line) return;
      line.roll.apply = view;
      for (const [ws, client] of clients) {
        if (!seesLine(client, line)) continue;
        const shown = client.role === "dm" ? view : { ...view, targets: view.targets.filter((row) => !row.hidden) };
        send(ws, forPlayer(client, { type: "card", card: id, apply: shown }));
      }
      onChange("table");
    },
    // The Effects list: put on, take off, change, put out and relight, the GM's own effects.
    get effects() {
      return effects();
    },
    // Bookkeeping: ammunition, consumables, rations, light from the pack, the load, rest.
    get bookkeeping() {
      return bookkeeping();
    },
    // A turn starts: the templates of instant spells come off the map.
    onTurn() {
      try {
        map.clearTemplates({ role: "dm", name: "GM" }, { turn: true });
      } catch {
        /* no scene */
      }
    },
    // A token joins the fight: what it carried (a lit torch) moves onto its entry.
    takeTokenEffects(tokenId) {
      try {
        const list = map.tokenEffects(tokenId);
        if (list.length) map.setTokenEffects(tokenId, []);
        return list;
      } catch {
        return [];
      }
    },
    // A creature leaves the fight: its effects stay on its token.
    giveTokenEffects(tokenId, list) {
      try {
        map.setTokenEffects(tokenId, [...map.tokenEffects(tokenId), ...list]);
      } catch {
        /* its token is on another scene, or gone */
      }
    },
    // A spell with an area: its template placed where its caster points (at:
    // {x, y} world pixels, or a whole template {shape, x, y, size, angle}), the
    // creatures inside become the caster's targets, then the spell is cast.
    castWithTemplate: (who, power, at, seat, from, slot = 0) => castWithTemplate(who, power, at, seat, from, slot),
    // An entry's side changed on the tracker: its token follows (map.update tells the tracker back, which already agrees).
    syncTokenFaction(entry) {
      const token = entry.tokenId ? map.tokens().find((item) => item.id === entry.tokenId) : null;
      if (token && token.faction !== entry.faction) map.update(token.id, { faction: entry.faction }, { role: "dm", name: "GM" });
    },
    syncTokenHidden(entry) {
      const token = entry.tokenId ? map.tokens().find((item) => item.id === entry.tokenId) : null;
      if (token && Boolean(token.hidden) !== Boolean(entry.hidden)) map.update(token.id, { hidden: Boolean(entry.hidden) }, { role: "dm", name: "GM" });
    },
    // The campaign's ruleset ("Castles & Crusades", "D&D 5E", "Worldbuilding").
    ruleset: () => ruleset,
    // FG's character list: every character's face, who holds it, who is seated.
    roster: () => rosterView(),
    characterOwner: (id, action, player) => characterOwner(id, action, player),
    // A character's own edit (as its sheet makes it), for the agent's tools.
    editCharacter: (record, changes) => editCharacter(agentHandle, record, changes, { role: "dm", name: "GM" }),
    // Players' accounts: list, create, password, remove (accountAction).
    accounts: (input) => accountAction(input),
    records,
    dice,
    options: () => ({ ...options }),
    // The turn timer as the GM is sent it (kraken_combat view): seconds a turn has, milliseconds left, endAtZero.
    turnTimer: () => turnTimerState(null),
    // A house rule of the campaign's game (its manifest's settings): the GM's choice, if it is one the game
    // offers, else the game's default.
    houseRule: (key) => houseRule(key),
    houseRuleKeys: () => gameOptionsNow().map((entry) => entry.key),
    // The game's options as Settings > Game options shows them: each with its group, kind, choices and value now.
    gameOptions: () => gameOptionsNow().map((item) => ({ key: item.key, group: item.group ?? "", label: item.label, kind: item.kind, value: houseRule(item.key), default: item.default, ...(item.options ? { choices: item.options.map((option) => (typeof option === "string" ? option : option.value)) } : {}), ...(item.min !== undefined ? { min: item.min, max: item.max } : {}), ...(item.hint ? { hint: item.hint } : {}) })),
    // The active books' random tables (the 2E krits find their Krits & Fumbles book's), read once per set of active books.
    // shared: only the books shared with the players (a player rolls a table of the handbook they can read).
    bookTables: ({ shared = false } = {}) => {
      const names = [...shelf.active].filter((id) => !shared || shelf.shared.has(id)).map((id) => books?.info(id)).filter((info) => info && fits(info)).map((info) => books?.file?.(info.id) || info.name);
      const key = `${shared}|${names.join("|")}`;
      if (bookTablesCache.key !== key) {
        bookTablesCache = {
          key,
          tables: names.flatMap((name) => {
            try {
              return require("./library.cjs").tables(name);
            } catch {
              return [];
            }
          }),
        };
      }
      return bookTablesCache.tables;
    },
    moduleSet,
    // A book written to the shelf (a module exported from the campaign): every seat's shelf again.
    booksChanged: () => shelfChanged(),
    // A book made from a PDF (its battles' spots are rough: electron/floorPlan.cjs places them on the floor).
    bookFromPdf: (name) => Boolean(books?.list().find((info) => info.id === name || info.name === name || info.title === name)?.fromPdf),
    // A map record's picture bytes from its book (image.palace: its layer's bitmap), for reading its floor.
    bookPictureOf: (name, imagePath) => {
      const info = books?.list().find((item) => item.id === name || item.name === name || item.title === name);
      if (!info) return null;
      const record = require("./library.cjs").find(info.name, `${imagePath}@${info.name}`);
      const layers = record?.data?.image?.layers?.layer;
      const bitmap = (Array.isArray(layers) ? layers : [layers]).find((layer) => layer?.bitmap)?.bitmap;
      return bitmap ? books.picture(info.id, String(bitmap))?.bytes ?? null : null;
    },
    // A campaign image (Campaign > Images: the GM's own picture, or a book's made a map) as a module export takes it:
    // its picture (the one Map Studio painted, if any), size, and the walls, doors, lights and grid kept for it.
    mapForExport(record) {
      const data = record?.data ?? {};
      const { fgModuleBundle, pictureSize } = require("./importers/fgMaps.cjs");
      let sceneId = "";
      let bytes = null;
      let file = String(data.file ?? "");
      if (data.own) {
        sceneId = ownMapId(file);
        const full = ownMapFile(file);
        bytes = studioPicture?.(sceneId) ?? (full ? fs.readFileSync(full) : null);
      } else if (data.book && file) {
        const wanted = require("./library.cjs").resolved(String(data.book));
        try {
          const bundle = fgModuleBundle(wanted, { file, all: true, picture: (id) => studioPicture?.(id) ?? null });
          sceneId = bundle.scenes[0]?.id ?? "";
        } catch {
          /* a picture no image record draws: its scene id follows its bytes, below */
        }
        const found = books?.picture?.(String(data.book), file);
        bytes = (sceneId ? studioPicture?.(sceneId) : null) ?? found?.bytes ?? null;
        if (!sceneId && bytes) {
          // As a bare picture opened as a map (src/foundry/importBundle.ts pictureBundle): FNV over the bytes.
          let hash = 2166136261;
          const step = Math.max(1, Math.floor(bytes.length / 4096));
          for (let index = 0; index < bytes.length; index += step) hash = Math.imul(hash ^ bytes[index], 16777619) >>> 0;
          hash = Math.imul(hash ^ bytes.length, 16777619) >>> 0;
          sceneId = `pic-${hash.toString(36)}`;
        }
      }
      if (!bytes) throw new Error(`The picture of ${record?.name ?? "that image"} was not found.`);
      const size = pictureSize(bytes);
      if (!size) throw new Error(`${record?.name ?? "That image"} is not a picture Maelstrom can read.`);
      const painted = Boolean(studioPicture?.(sceneId));
      const ext = painted ? ".webp" : (/\.(png|jpe?g|webp|gif)$/i.exec(file)?.[0] ?? ".png").toLowerCase();
      return { sceneId, bytes: new Uint8Array(bytes), ext, width: size.width, height: size.height, ...map.mapOf(sceneId) };
    },
    // A record's own picture (an NPC's portrait or token, an item's picture) as a module export takes it: the art
    // library's file, or the book's picture it names ("images/x.webp@Book"). null: not to be found.
    pictureForExport(reference, source = "") {
      const id = String(reference ?? "").trim();
      if (!id) return null;
      if (art?.has?.(id)) {
        const file = art.file(id);
        let bytes = null;
        try {
          bytes = file ? (file.read ? file.read() : fs.readFileSync(file.path)) : null;
        } catch {
          bytes = null;
        }
        return bytes ? { bytes: new Uint8Array(bytes), ext: (path.extname(id) || ".png").toLowerCase() } : null;
      }
      const found = modulePicture(id, source);
      return found ? { bytes: new Uint8Array(found.bytes), ext: (path.extname(id.split("@")[0]) || ".png").toLowerCase() } : null;
    },
    // A record an active book's page links to (Copy to campaign), read from the book.
    async readBookRecord(book, bookPath) {
      requireActiveBook(String(book));
      const file = books?.file?.(String(book));
      if (file) await prepareModule(file);
      return books?.record(String(book), String(bookPath)) ?? null;
    },
    setOptions,
    roll: (formula, label, from = "Agent", secret = false, extra = null) => rollDice(formula, label, from, "agent", undefined, secret, extra),
    // A roll read through the modifier stack of the seat whose request this is (kind: attack, save, check, damage...).
    act: (formula, kind = "roll", label = "", options = {}) => actRoll(formula, kind, label, options),
    // A seat's modifier stack (FG's modifier box): view, add, remove, set, clear, key (who: a player's name; the GM's by default).
    modifiers: (args = {}, who = "@gm") => modifiers.act(!who || who === "GM" ? "@gm" : who, args),
    // Posts a roll already made (an attack decides HIT or MISS before its card goes out).
    // extra.playersOnly: the players' own line (the GM has the full one), FG's results hidden from players.
    postRoll: (result, label, from = "Agent", secret = false, extra = null) => {
      const { playersOnly, ...rollExtra } = extra ?? {};
      return addChat({ id: "agent", from: text(from, "Agent").slice(0, 24), text: "", roll: { ...result, label: text(edgeTagged(result, label), "").slice(0, 160), ...rollExtra }, at: Date.now(), ...(secret ? { secret: true } : {}), ...(playersOnly ? { playersOnly: true } : {}) });
    },
    // A chat line with a link (a record, a page, a picture), or the GM's Share of a record's text.
    sayLink: (line, link, { from = "Agent", share = false, secret = false, extra = {} } = {}) => {
      const clean = cleanSlot(link);
      if (!clean) throw new Error("Give a link: { kind: record|sheet|note|book|picture|sound|dice|macro, ... }.");
      const shared = share ? sharedText(clean) : null;
      if (share && !shared) throw new Error("Only a record (an item, an NPC, a note...) can be shared.");
      return addChat({ id: "agent", from: text(from, "Agent").slice(0, 24), text: text(line, "").slice(0, 500) || clean.label, at: Date.now(), link: clean, ...(shared ? { share: shared } : {}), ...(secret ? { secret: true } : {}), ...extra, ...(extra.lang ? { understood: understoodBy(extra.lang) } : {}) });
    },
    say: (line, from = "Agent", secret = false, extra = {}) =>
      addChat({ id: "agent", from: text(from, "Agent").slice(0, 24), text: text(line, "").slice(0, 500), at: Date.now(), ...(secret ? { secret: true } : {}), ...extra, ...(extra.lang ? { understood: understoodBy(extra.lang) } : {}) }),
    kick: (name, how = {}) => kick(name, how),
    // The Players window's controls: the Ban list, Unban, Ring bell, a player away, a raised hand lowered, View as.
    bans: () => bans.map((ban) => ({ ...ban })),
    unban: (name) => unban(name),
    ring: (name, from = "GM") => ring(name, from),
    presence(name, change) {
      const seat = presenceOf(name);
      if (!seat) return null;
      setPresence(seat, change);
      return playerList().find((item) => item.id === seat.id) ?? null;
    },
    viewAs(name) {
      const wanted = text(name, "");
      if (wanted && !presenceOf(wanted) && !records.list({ type: "character", owner: wanted }).length) throw new Error(`No player called ${wanted} at this table.`);
      if (testing) setPlaytest(false);
      previewing = Boolean(wanted);
      previewAs = wanted.slice(0, 24);
      sendMaps();
      return previewing ? { viewingAs: previewAs } : { viewingAs: null };
    },
    pullView: (view, from = "Agent") => pullView(view, from),
    vote: (question, by = "Agent") => startVote(text(question, "").slice(0, 200), { id: "agent", name: by }),
    // Ask the players: a party roll's card (party.cjs partyRoll), and a row of it rolled (as its owner's click, or the GM's).
    prompt: (spec, from = "GM") => postPrompt(spec, from),
    promptRoll: (promptId, memberId, seat = { role: "dm", name: "GM" }) => promptRoll(String(promptId ?? ""), String(memberId ?? ""), seat),
    prompts: () => chat.filter((line) => line.prompt).map((line) => line.prompt),
    votes: () => chat.filter((line) => line.vote).map((line) => line.vote),
    // The ready check: start one (every player at the table is asked), answer for a player (as their I'm back), end it, or read it.
    readyCheck: (action = "status", player = "") => {
      if (action === "start") return startReadyCheck({ id: "agent", name: "GM" });
      if (action === "back") {
        const ready = openReady();
        if (!ready) throw new Error("There is no ready check open.");
        if (!ready.waiting.some((item) => sameName(item, player))) throw new Error(`${player || "That player"} is not waiting in the ready check (waiting: ${ready.waiting.join(", ") || "nobody"}).`);
        return answerReady(ready.id, player);
      }
      if (action === "end") return endReadyCheck() ?? { open: false };
      return openReady() ?? [...chat].reverse().find((line) => line.ready)?.ready ?? null;
    },
    save: () => onChange("save"),
    // The GM's Folders window's Refresh: the art read again, every seat's book shelf and lists sent again,
    // while the table stays up (no one is sent away).
    contentChanged() {
      art?.forget?.();
      for (const [ws, client] of clients) send(ws, { type: "books", ...shelfView(client) });
      broadcast({ type: "content-refreshed", at: Date.now() });
      broadcast({ type: "dice-packs-updated" });
    },
    // The GM's /clear: the GM's chat windows clear, now and when they come back.
    clearChat() {
      chatCleared.set("@gm", Date.now());
      for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "chat-cleared" });
      onChange("table");
      return { cleared: true };
    },
    chatLog: (count = 20) => chat.slice(-Math.max(1, Math.min(MAX_CHAT, Number(count) || 20))),
    // The Session Log: sessions, session (id), export (id, format md|html), archive (the sitting so far).
    sessionLog: (args = {}) => sessionLog(args),
    players: () => playerList(),
    scene: () => scene,
    // The map the GM works on: the image window's while one is open (the same master), else the table's.
    get map() {
      return gmMap();
    },
    tableMap: map,
    combat,
    viewFor: (name) => map.viewFor({ role: "player", name }, ""),
    decals: () => decals,
    tiles: () => tiles,
    wallpapers: () => wallpapers,
    gmIcons: () => gmIcons,
    towers: () => towers,
    dicePacks: () => dicePacks,
    calendar: () => calendar,
    // Progress clocks and the Score panel's state (clocks.cjs).
    clocks: () => clocks,
    readAloud: (words, title) => readAloud(words, title),
    sounds: () => sounds,
    playSound,
    stopSounds: () => (broadcast({ type: "sound-stop" }), { stopped: true }),
    ambience,
    music,
    soundscape: () => scapeOut(),
    sceneSound,
    storeTiles,
    // Books: what there is, a book's contents and pages, and sharing.
    books: () => shelfFor({ role: "dm" }),
    // A person's own settings (the GM's, or a player's by name), read or set.
    prefs(who = "@gm", patch) {
      const key = who === "GM" || who === "" ? "@gm" : who;
      if (patch === undefined) return prefs.get(key);
      const before = prefs.get(key).color;
      const next = prefs.set(key, patch);
      for (const [ws, seat] of clients) if (prefsKey(seat) === key) send(ws, { type: "prefs", prefs: next });
      if (next.color !== before) sendMaps();
      return next;
    },
    diceLook,
    // A seat's quick slots (the GM's, or a player's by name), read or set.
    quickSlots(who = "@gm", slots) {
      const key = who === "GM" || who === "" ? "@gm" : who;
      if (slots !== undefined) {
        const cleaned = cleanSlots(slots);
        quickSlots.set(key, cleaned);
        for (const [ws, seat] of clients) if (clearKey(seat) === key) send(ws, { type: "quickslots", slots: cleaned });
        onChange("table");
      }
      return quickSlots.get(key) ?? cleanSlots([]);
    },
    activateBook,
    bookContents: async (book) => {
      if (!books) throw new Error("There are no books here.");
      const file = books.file?.(book);
      if (file) await prepareModule(file);
      return contentsFor(book);
    },
    // The words of every active book (Books' Search inside books); player: as that player would find them.
    findInBooks: (query, { player = "", limit = 50 } = {}) => findInBooks(player ? { role: "player", name: String(player) } : { role: "dm" }, query, limit),
    bookPage: async (book, page) => {
      if (!books) throw new Error("There are no books here.");
      const file = books.file?.(book);
      if (file) await prepareModule(file);
      return pageFor({ role: "dm" }, book, page);
    },
    // The GM's change to a book's contents (set: its chapters, sections and pages; revert: the book's own).
    editBookContents: (change) => setBookContents(change),
    // The GM's change to a book page (set: name and blocks; revert: the book's own page again).
    editBookPage: (change) => setBookPage(change),
    shelf: shelfView,
    bookSounds: () => Object.fromEntries(bookSounds),
    setBookSound,
    shareBook,
    showImage,
    hideImage,
    triggers: () => soundTriggers,
    setTriggers,
    packTriggers: () => packTriggers(),
    setPackTrigger,
    // The GM's portraits and tokens (artLibrary.cjs), as the pickers show them.
    art: (kind) => (art ? art.list(kind) : []),
    // The map shared: open on every player's screen (the GM's Share with players).
    shareMap(on = true, to = []) {
      if (!scene) throw new Error("No scene is on the table.");
      holdBack(scene.id, !on);
      // to: only these players (FG's share with chosen players); none: everyone.
      const names = Array.isArray(to) ? to.map((name) => text(name, "").slice(0, 40)).filter(Boolean).slice(0, 40) : [];
      if (on && names.length) sharedTo.set(scene.id, names);
      else if (on) sharedTo.delete(scene.id);
      onChange("table");
      broadcastScene();
      sendMaps();
      if (on) for (const [ws, other] of clients) if (!hiddenFor(other)) send(ws, { type: "map-share", name: scene.name, ...(names.length ? { to: names } : {}) });
      return on ? { shared: scene.name, ...(names.length ? { to: names } : {}) } : { notShared: scene.name };
    },
    // A ruler shown to the table (the agent measuring), and cleared.
    ruler(points) {
      if (!scene) throw new Error("No scene is on the table.");
      relayRuler({ id: "agent", name: "Agent", role: "dm", color: "#f4f1ea" }, points);
    },
    // A ping on the map at a square, as a GM's click would make.
    ping(col, row, from = "Agent") {
      if (!scene) throw new Error("No scene is on the table.");
      const at = map.squareCenter(col, row, 1);
      broadcast({ type: "ping", x: at.x, y: at.y, from: text(from, "Agent").slice(0, 24), color: "#f4f1ea" });
      return at;
    },
    // A square's centre and the size of one square, in map pixels (the view pull's place).
    square: (col, row) => (scene ? { ...map.squareCenter(col, row, 1), size: map.squareSize() } : null),
  };

  function playSound(idOrGroup, volume) {
    const picked = sounds?.pick(idOrGroup);
    if (!picked) throw new Error(`No sound "${idOrGroup}".`);
    // Ambience and music always run through the looping soundscape; only sfx and oneshots (voices) play once.
    if (picked.kind === "ambience") {
      ambience("add", picked.id, volume);
      return picked;
    }
    if (picked.kind === "music") {
      music("play", idOrGroup, { volume });
      return picked;
    }
    broadcast({ type: "sound", id: picked.id, kind: picked.kind, volume: Math.min(1, Math.max(0, Number(volume ?? 1))) });
    return picked;
  }
  // Ambience: loops playing together (add, remove, volume, pause, resume, toggle, clear).
  function ambience(action, idOrGroup, volume) {
    const list = soundscape.ambience.slice();
    if (action === "clear") return setSoundscape({ ...soundscape, ambience: [], ambiencePaused: false });
    if (action === "pause") return list.length ? setSoundscape({ ...soundscape, ambiencePaused: true }) : soundscape;
    if (action === "resume") return setSoundscape({ ...soundscape, ambiencePaused: false });
    if (action === "toggle") return list.length ? setSoundscape({ ...soundscape, ambiencePaused: !soundscape.ambiencePaused }) : soundscape;
    if (action === "remove") {
      const next = list.filter((item) => item.id !== idOrGroup);
      return setSoundscape({ ...soundscape, ambience: next, ambiencePaused: next.length ? Boolean(soundscape.ambiencePaused) : false });
    }
    if (action === "volume") return setSoundscape({ ...soundscape, ambience: list.map((item) => (item.id === idOrGroup ? { ...item, volume } : item)) });
    const picked = sounds?.pick(idOrGroup);
    if (!picked) throw new Error(`No ambience "${idOrGroup}".`);
    if (list.some((item) => item.id === picked.id)) return soundscape.ambiencePaused ? setSoundscape({ ...soundscape, ambiencePaused: false }) : soundscape;
    return setSoundscape({ ...soundscape, ambience: [...list, { id: picked.id, volume: volume ?? 0.8 }], ambiencePaused: false });
  }
  // Music: one track, looped; or a folder, a track at a time from it, never
  // the same one twice running, and round again (a folder of one track loops it).
  // Supports pause, resume, toggle, next, stop, volume and playlist changes.
  function music(action, idOrGroup, extra = {}) {
    const current = soundscape.music;
    if (action === "stop") return setSoundscape({ ...soundscape, music: null });
    if (action === "pause") {
      if (!current || current.paused) return soundscape;
      return setSoundscape({ ...soundscape, music: { ...current, paused: true, pausedAt: Math.max(0, Date.now() - current.startedAt) } });
    }
    if (action === "resume") {
      if (!current) return lastMusic ? music("play", lastMusic.group ?? lastMusic.id, { volume: lastMusic.volume, order: lastMusic.order, repeat: lastMusic.repeat }) : soundscape;
      if (!current.paused) return soundscape;
      return setSoundscape({ ...soundscape, music: { ...current, paused: false, pausedAt: 0, startedAt: Date.now() - (current.pausedAt ?? 0) } });
    }
    if (action === "toggle") {
      if (current) return music(current.paused ? "resume" : "pause");
      return lastMusic ? music("play", lastMusic.group ?? lastMusic.id, { volume: lastMusic.volume, order: lastMusic.order, repeat: lastMusic.repeat }) : soundscape;
    }
    if (action === "play" && !idOrGroup) {
      if (current?.paused) return music("resume");
      if (!current && lastMusic) return music("play", lastMusic.group ?? lastMusic.id, { volume: lastMusic.volume, order: lastMusic.order, repeat: lastMusic.repeat });
      if (current) return soundscape;
    }
    if (action === "volume" && current) return setSoundscape({ ...soundscape, music: { ...current, volume: extra.volume } });
    // The playlist's order and repeat: as asked, else as it was.
    if (action === "playlist" && current) {
      const next = { ...current, ...(extra.order ? { order: extra.order } : {}), ...(typeof extra.repeat === "boolean" ? { repeat: extra.repeat } : {}) };
      // A folder of one track loops with Repeat, and plays out without it.
      if (current.group && typeof extra.repeat === "boolean") {
        const count = sounds?.list("music").filter((item) => `music/${item.group}` === current.group || `music/${item.group}`.startsWith(`${current.group}/`)).length ?? 0;
        if (count <= 1) next.loop = extra.repeat;
      }
      return setSoundscape({ ...soundscape, music: next });
    }
    const order = extra.order === "order" || extra.order === "shuffle" ? extra.order : (action === "next" ? (current?.order ?? "shuffle") : "shuffle");
    const repeat = typeof extra.repeat === "boolean" ? extra.repeat : (action === "next" ? (current?.repeat ?? true) : true);
    const wanted = String((action === "next" ? current?.group : idOrGroup) ?? idOrGroup ?? "");
    const fromFolder = sounds?.has(wanted) ? null : wanted;
    const inFolder = fromFolder ? sounds.list("music").filter((item) => `music/${item.group}` === fromFolder || `music/${item.group}`.startsWith(`${fromFolder}/`)).sort((a, b) => a.id.localeCompare(b.id)) : [];
    let picked;
    // The tracks of this pass through the folder already played (shuffled: each once before any again).
    let played = action === "next" && current?.id ? [...(current.played ?? []), current.id] : [];
    if (fromFolder && order === "order" && inFolder.length) {
      // In order: the first track, or the one after the current; past the last, from the top again or stop.
      const at = action === "next" ? inFolder.findIndex((item) => item.id === current?.id) + 1 : 0;
      if (at >= inFolder.length && !repeat) return setSoundscape({ ...soundscape, music: null });
      picked = inFolder[at % inFolder.length];
    } else if (fromFolder && inFolder.length) {
      let left = inFolder.filter((item) => !played.includes(item.id));
      if (left.length === 0) {
        // The whole folder played: round again (not the same track twice running), or stop.
        if (!repeat) return setSoundscape({ ...soundscape, music: null });
        played = [];
        left = inFolder.length > 1 ? inFolder.filter((item) => item.id !== current?.id) : inFolder;
      }
      picked = left[Math.floor(Math.random() * left.length)];
    } else picked = sounds?.pick(wanted);
    if (!picked) throw new Error(`No music "${wanted}".`);
    // A track on its own loops; a folder of one loops only with Repeat on (else it plays once and stops).
    const loop = extra.loop !== false && (!fromFolder || (inFolder.length <= 1 && repeat));
    return setSoundscape({ ...soundscape, music: { id: picked.id, volume: extra.volume ?? current?.volume ?? 0.7, loop, group: fromFolder, startedAt: Date.now(), order, repeat, played, paused: false, pausedAt: 0 } });
  }
  function setTriggers(list) {
    const cleaned = list === "default" ? defaultTriggers() : cleanTriggers(list);
    if (!cleaned) throw new Error("Triggers are a list.");
    soundTriggers = cleaned;
    tellTriggers();
    onChange("table");
    return soundTriggers;
  }
  function tellTriggers() {
    const packs = packTriggers();
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "sound-triggers", triggers: soundTriggers, packTriggers: packs });
  }
  // The packs' triggers, each on or off as the GM switched it (else as its pack has it).
  function packTriggers() {
    const list = sounds?.packTriggers?.() ?? [];
    return list.map((item) => (packSwitches.has(item.id) ? { ...item, enabled: packSwitches.get(item.id) } : item));
  }
  // What plays a chat line: the packs' triggers first (a pack's rule names its own sounds; the defaults end in rules
  // that fit any attack or damage, which would always win), then the GM's.
  function triggersNow() {
    return [...packTriggers(), ...soundTriggers];
  }
  function setPackTrigger(id, enabled) {
    const wanted = String(id ?? "");
    if (!packTriggers().some((item) => item.id === wanted)) throw new Error(`No sound pack has a trigger "${wanted}".`);
    packSwitches.set(wanted, enabled !== false);
    tellTriggers();
    onChange("table");
    return packTriggers();
  }

  // FG's /kick; ban: they may not sit here again (by name, and by the address they came from), until unbanned.
  function kick(name, { ban = false, reason = "" } = {}) {
    const entry = [...clients.entries()].find(([, client]) => client.role !== "dm" && sameName(client.name, name));
    // A player whose connection dropped can be banned too (their seat is waiting for them).
    const held = entry ? null : [...lingering.values()].find((item) => sameName(item.client.name, name))?.client ?? null;
    const client = entry ? entry[1] : held;
    if (!client) {
      if (!ban || !text(name, "")) return null;
      // Not at the table: banned by name alone.
      if (!bannedAs(name, "")) bans.push({ name: text(name, "").slice(0, 24), address: "", at: Date.now() });
      onChange("table");
      sendBans();
      return text(name, "").slice(0, 24);
    }
    client.leaving = true;
    if (held) {
      unlinger(held.name);
      broadcast({ type: "players", players: playerList() });
      sendRoster();
    }
    if (ban) {
      if (!bannedAs(client.name, client.address)) bans.push({ name: client.name, address: isLoopback(client.address) ? "" : client.address, at: Date.now() });
      onChange("table");
      sendBans();
    }
    if (entry) {
      const [ws] = entry;
      send(ws, { type: "kicked", reason: reason || (ban ? "The GM has banned you from this table." : "The GM has asked you to leave the table.") });
      // Off the table now; the connection closed after the message is sent, and cut if it does not close.
      removeClient(ws);
      setTimeout(() => ws.close(4001, "kicked"), 50);
      setTimeout(() => ws.terminate(), 2000).unref?.();
    }
    addChat({ id: "table", from: "Table", text: `${client.name} has left the table.`, at: Date.now(), kind: "story" });
    return client.name;
  }
  // The GM rings a player's bell (a chime and a flash on their screen alone).
  function ring(name, from = "GM") {
    const entry = [...clients.entries()].find(([, client]) => client.role !== "dm" && sameName(client.name, name));
    if (!entry) return null;
    send(entry[0], { type: "bell", from: text(from, "GM").slice(0, 24) });
    return entry[1].name;
  }
  // Away (/afk, or idle at the keyboard) and a raised hand: a player's own, or set by the GM for a player.
  function setPresence(client, change) {
    const before = `${Boolean(client.afk)}${Boolean(client.idle)}${Boolean(client.handUp)}`;
    if (change.afk !== undefined) client.afk = Boolean(change.afk);
    if (change.idle !== undefined) client.idle = Boolean(change.idle);
    if (change.hand !== undefined) client.handUp = Boolean(change.hand);
    if (before === `${Boolean(client.afk)}${Boolean(client.idle)}${Boolean(client.handUp)}`) return false;
    broadcast({ type: "players", players: playerList() });
    if (change.hand === true) for (const [ws, seat] of clients) if (seat.role === "dm") send(ws, { type: "hand", name: client.name });
    return true;
  }
  function presenceOf(name) {
    return [...clients.values()].find((client) => client.role !== "dm" && sameName(client.name, name)) ?? null;
  }
  // The GM pulls every player's map to a place: its centre and how much of it shows (world pixels).
  function pullView(view, from = "GM") {
    const x = num(view?.x, NaN);
    const y = num(view?.y, NaN);
    const width = Math.max(50, Math.min(1e6, num(view?.width, 0) || 1200));
    const height = Math.max(50, Math.min(1e6, num(view?.height, 0) || 800));
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) throw new Error("Where to?");
    if (!scene) throw new Error("No scene is on the table.");
    if (sceneHiddenNow()) throw new Error("The map is not shared with the players.");
    const message = { type: "view-pull", x, y, width, height, from: text(from, "GM").slice(0, 24) };
    // Only the seats the map is shown to (a map shared with some players moves only theirs).
    for (const [ws, client] of clients) if (client.role !== "dm" && !hiddenFor(client)) send(ws, message);
    return { pulled: [...clients.values()].filter((client) => client.role !== "dm" && !hiddenFor(client)).length, x, y, width, height };
  }
  // Ask the players (the party sheet's group roll): a card in chat; each row rolled by its owner
  // (their own sheet roll and modifier box), or by the GM; the summary when all have rolled.
  function postPrompt(spec, from = "GM") {
    const id = crypto.randomBytes(6).toString("hex");
    const prompt = { id, kind: text(spec.kind, "check").slice(0, 12), attribute: text(spec.attribute, "").slice(0, 60), skill: text(spec.skill, "").slice(0, 60), dc: num(spec.dc, 0), label: text(spec.label, "Group roll").slice(0, 120), rows: (spec.rows ?? []).slice(0, 40).map((row) => ({ id: text(row.id, "").slice(0, 160), name: text(row.name, "").slice(0, 80), owner: text(row.owner, "").slice(0, 24) })) };
    addChat({ id: "table", from: text(from, "GM").slice(0, 24), text: prompt.label, at: Date.now(), prompt, gm: true });
    return prompt;
  }
  async function promptRoll(promptId, memberId, seat) {
    const line = chat.find((item) => item.prompt?.id === promptId);
    if (!line) throw new Error("That roll is no longer asked for.");
    const prompt = line.prompt;
    const row = prompt.rows.find((item) => item.id === memberId);
    if (!row) throw new Error("They are not asked for this roll.");
    if (row.total !== undefined) throw new Error(`${row.name} has rolled already.`);
    if (seat.role !== "dm" && !sameName(row.owner, seat.name)) throw new Error(`${row.name} is not yours to roll for.`);
    const record = records.get(row.id);
    if (!record) throw new Error(`${row.name} is gone.`);
    row.total = null;
    try {
      // Rolled as the character (its portrait on the line), from whoever clicked.
      const result = await party.rollForMember(agentHandle, record, prompt, record.name);
      row.total = result.total;
      row.success = result.success;
    } catch (error) {
      delete row.total;
      throw error;
    }
    if (prompt.rows.every((item) => item.total !== undefined && item.total !== null)) {
      prompt.done = true;
      const judged = prompt.rows.some((item) => typeof item.success === "boolean");
      const passed = prompt.rows.filter((item) => item.success).length;
      const failed = prompt.rows.filter((item) => item.success === false).map((item) => item.name);
      addChat({ id: "table", from: "GM", text: judged ? `${prompt.label}: ${passed} of ${prompt.rows.length} succeed.${failed.length ? ` Failed: ${failed.join(", ")}.` : ""}` : `${prompt.label}: ${prompt.rows.map((item) => `${item.name} ${item.total}`).join(", ")}.`, at: Date.now(), gm: true });
    }
    broadcast({ type: "prompt", prompt });
    onChange("table");
    return prompt;
  }
  // The Session Log: the campaign's sittings, each one's chat (the GM's whole view), and an export of it.
  function linesOf(session) {
    const index = sessions.indexOf(session);
    const end = session.ended ?? sessions[index + 1]?.started ?? Infinity;
    // What the GM saw: a player's self roll is theirs alone, never in the GM's log.
    const live = chat.filter((line) => (line.at ?? 0) >= session.started && (line.at ?? 0) <= end && (!line.self || line.gm));
    if (session === thisSession) return live;
    const kept = sessionStore.read(session.id);
    return Array.isArray(kept) && kept.length >= live.length ? kept : live;
  }
  function archiveSession() {
    thisSession.ended = Date.now();
    const lines = linesOf(thisSession);
    if (!lines.length) return;
    sessionStore.save(thisSession.id, lines);
    thisSession.archived = true;
  }
  function sessionLog(args = {}) {
    const action = String(args.action ?? "sessions");
    const find = (id) => (id && id !== "current" ? sessions.find((item) => item.id === String(id)) : thisSession);
    if (action === "sessions") return sessions.map((item) => ({ ...item, current: item === thisSession, lines: linesOf(item).length })).reverse();
    const session = find(args.id);
    if (!session) throw new Error("No such session in the log.");
    const lines = linesOf(session);
    if (action === "session") return { ...session, current: session === thisSession, lines };
    if (action === "export") {
      const { chatToHtml, chatToMarkdown } = require("../shared/text/chatExport.mjs");
      const title = `${args.title ? `${text(args.title, "").slice(0, 80)}: ` : ""}session of ${new Date(session.started).toISOString().slice(0, 10)}`;
      const format = args.format === "html" ? "html" : "md";
      return { format, title, file: `${title.replace(/[^\w -]+/g, "").replace(/\s+/g, "-")}.${format === "html" ? "html" : "md"}`, text: format === "html" ? chatToHtml(lines, title) : chatToMarkdown(lines, title) };
    }
    if (action === "archive") {
      archiveSession();
      delete thisSession.ended;
      return { ...thisSession };
    }
    throw new Error("sessions, session, export or archive?");
  }
  function startVote(question, client) {
    const id = crypto.randomBytes(6).toString("hex");
    addChat({ id: client?.id ?? "agent", from: client?.name ?? "Agent", text: question, at: Date.now(), vote: { id, question, yes: [], no: [] } });
    return id;
  }
  // A ready check: every player at the table now is waiting until they answer I'm back. One at a time: a new
  // one ends the last. It ends by itself when everyone is back, or when the GM ends it.
  const openReady = () => chat.find((line) => line.ready?.open)?.ready ?? null;
  function startReadyCheck(client) {
    endReadyCheck(true);
    const waiting = [...new Set([...clients.values()].filter((item) => item.joined && item.role === "player").map((item) => String(item.name).slice(0, 24)))];
    const ready = { id: crypto.randomBytes(6).toString("hex"), waiting, back: [], open: waiting.length > 0 };
    addChat({ id: client?.id ?? "agent", from: client?.name ?? "GM", text: waiting.length ? "Ready check: are you back at the table?" : "Ready check: no players are at the table.", at: Date.now(), ready });
    onChange("table");
    return ready;
  }
  function answerReady(id, name) {
    const ready = openReady();
    if (!ready || ready.id !== id) return null;
    const who = ready.waiting.find((item) => sameName(item, name));
    if (!who) return ready;
    ready.waiting = ready.waiting.filter((item) => item !== who);
    ready.back.push(who);
    if (!ready.waiting.length) ready.open = false;
    broadcast({ type: "ready", ready });
    if (!ready.open) addChat({ id: "table", from: "Maelstrom", text: "Ready check: everyone is back.", at: Date.now() });
    onChange("table");
    return ready;
  }
  function endReadyCheck(quiet = false) {
    const ready = openReady();
    if (!ready) return null;
    ready.open = false;
    broadcast({ type: "ready", ready });
    if (!quiet) addChat({ id: "table", from: "Maelstrom", text: ready.waiting.length ? `Ready check ended. Not back: ${ready.waiting.join(", ")}.` : "Ready check ended.", at: Date.now() });
    onChange("table");
    return ready;
  }
  function castVote(id, choice, name) {
    const line = chat.find((item) => item.vote?.id === id);
    if (!line || (choice !== "yes" && choice !== "no")) return null;
    const vote = line.vote;
    vote.yes = vote.yes.filter((who) => !sameName(who, name));
    vote.no = vote.no.filter((who) => !sameName(who, name));
    vote[choice].push(String(name).slice(0, 24));
    broadcast({ type: "vote", id, yes: vote.yes, no: vote.no });
    onChange("table");
    return vote;
  }

  // A player's chosen colour by name (their tokens' ring), else the table's for that name.
  function tokenColorOf(name) {
    return prefs.get(String(name)).color ?? playerColor(String(name));
  }
  function readAloud(words, title, by = { id: "agent", name: "GM" }) {
    const said = String(words).trim().slice(0, 6000);
    if (!said) throw new Error("Nothing to read.");
    addChat({ id: by.id, from: text(by.name, "GM").slice(0, 24), text: said, at: Date.now(), kind: "readaloud", ...(title ? { title: String(title).slice(0, 120) } : {}) });
    broadcast({ type: "read-aloud", text: said, title: String(title ?? "").slice(0, 120), at: Date.now() });
    return { read: said.length };
  }
  // A ruler to the other seats on this map (points [x, y, ...]: start, waypoints, end; none clears it).
  // The GM measuring on a private image, or a map held back, reaches no player.
  const rulerAt = new Map();
  function relayRuler(client, raw) {
    const points = Array.isArray(raw) ? raw.slice(0, 66).map(Number) : [];
    if (points.length % 2 || points.some((value) => !Number.isFinite(value) || Math.abs(value) > 1e7)) return;
    const clearing = points.length < 4;
    // At most about 25 a second from one seat (a clear always goes).
    const now = Date.now();
    if (!clearing && now - (rulerAt.get(client.id) ?? 0) < 40) return;
    rulerAt.set(client.id, now);
    const privateToGm = client.role === "dm" && gmMap() === prep;
    const out = { type: "ruler", from: text(client.name, "GM").slice(0, 24), id: String(client.id ?? client.name), sceneId: scene?.id ?? null, color: client.color ?? playerColorOf(client), points: clearing ? [] : points };
    for (const [ws, other] of clients) {
      if (other === client) continue;
      if (other.role !== "dm" && (privateToGm || hiddenFor(other))) continue;
      send(ws, out);
    }
  }

  function playerColorOf(client) {
    return prefs.get(prefsKey(client)).color ?? (client.role === "dm" ? "#f4f1ea" : playerColor(client.name));
  }

  // Bookkeeping starts with the table: the day counting from today, the load's effects kept as records change.
  void bookkeeping().start();

  return {
    // The players at the table now (the Find a game list shows it).
    playerCount: () => [...clients.values()].filter((item) => item.joined && item.role === "player").length,
    listen({ port, password: nextPassword }) {
      password = String(nextPassword ?? "").trim();
      hostToken = crypto.randomBytes(24).toString("hex");
      relaySecret = crypto.randomBytes(24).toString("hex");
      return Promise.all([map.ready, combat.ready]).then(() => new Promise((resolve, reject) => {
        const onError = (error) => reject(error);
        server.once("error", onError);
        // Every network, for LAN and internet players; tests set KRAKEN_BIND to 127.0.0.1.
        server.listen(port, process.env.KRAKEN_BIND || "0.0.0.0", () => {
          server.off("error", onError);
          server.on("error", (error) => console.error("table server", error));
          const address = server.address();
          resolve({
            port: typeof address === "object" && address ? address.port : port,
            hostToken,
            relaySecret,
            addresses: lanAddresses(),
          });
        });
      }));
    },
    setImage(bytes, mime, { stage = false } = {}) {
      if (!bytes || bytes.length === 0) {
        if (!stage) {
          image = null;
          imageVersion += 1;
        }
        return "";
      }
      // A picture, or an animated map (a .webm or .mp4 video).
      const type = typeof mime === "string" && (mime.startsWith("image/") || mime === "video/webm" || mime === "video/mp4") ? mime : "application/octet-stream";
      const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
      const entry = { bytes: buf, mime: type, hash: hashOf(buf) };
      if (stage) {
        rememberStagedImage(entry);
        return entry.hash;
      }
      image = entry;
      stagedImages.delete(entry.hash);
      if (preloaded && preloaded.hash === image.hash) preloaded = null;
      imageVersion += 1;
      return image.hash;
    },
    // Preload for players (Foundry's Preload Scene): the next map's picture fetched by every player's browser now,
    // at the address it will have when the GM shows it. Returns how many players were asked.
    preloadImage(bytes, mime) {
      if (!bytes || bytes.length === 0) return 0;
      const type = typeof mime === "string" && (mime.startsWith("image/") || mime === "video/webm" || mime === "video/mp4") ? mime : "application/octet-stream";
      preloaded = { bytes: Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes), mime: type };
      preloaded.hash = hashOf(preloaded.bytes);
      let asked = 0;
      for (const [ws, client] of clients) {
        if (client.role === "dm" || !client.assetToken) continue;
        send(ws, { type: "preload", url: `/table/image?token=${client.assetToken}&v=${preloaded.hash}`, video: type.startsWith("video/") });
        asked += 1;
      }
      return asked;
    },
    // Token pictures from the GM's adventure, by Foundry token id, so players see them too.
    // Kept (keep): an image opened in the GM's image window adds its own, the table's stay.
    setTokenArt(list, keep = false) {
      if (!keep) tokenArt.clear();
      for (const item of Array.isArray(list) ? list.slice(0, 400) : []) {
        if (!item || typeof item.id !== "string" || !item.bytes || item.bytes.length === 0 || item.bytes.length > 8 * 1024 * 1024) continue;
        // A picture, or an animated token (a .webm with its transparency).
        const mime = typeof item.mime === "string" && (item.mime.startsWith("image/") || item.mime === "video/webm") ? item.mime : "application/octet-stream";
        tokenArt.set(item.id.slice(0, 80), { bytes: Buffer.from(item.bytes), mime });
      }
      sendMaps();
    },
    persisted({ includeRecords = true } = {}) {
      return {
        chat: chat.slice(),
        options,
        map: map.persisted(),
        heldBack: [...heldBack],
        sharedTo: Object.fromEntries(sharedTo),
        // (The one-map form an older save kept, cleared: the save merges over what was there.)
        hiddenSceneId: null,
        combat: combat.persisted(),
        calendar: calendar.persisted(),
        clocks: clocks.persisted(),
        theater: theater.persisted(),
        ...(includeRecords ? { records: records.toJSON() } : {}),
        dice: dice.toJSON(),
        sound: soundscape,
        books: { ...shelfView(), readWith: shelf.readWith, dismissed: [...shelf.dismissed] },
        soundTriggers,
        torches: [...torchClocks.values()].map(({ key, lightName, totalMs, leftMs, warned }) => ({ key, lightName, totalMs, leftMs: Math.max(0, Math.round(leftMs)), warned: Boolean(warned) })),
        soundTriggersVersion: TRIGGERS_VERSION,
        // The doors' trigger was added to this campaign's triggers once; one the GM deletes stays deleted.
        soundTriggersDoors: true,
        // The greatsword, hand axe and hobgoblin triggers were mended once (soundCatalog mendTriggers).
        soundTriggersMended: true,
        // The blaster and laser triggers were added once (soundCatalog energyTriggers).
        soundTriggersEnergy: true,
        // The spells' crit and fumble triggers and Arcane's hit were added once (soundCatalog spellTriggers).
        soundTriggersSpells: true,
        // The GM's on/off for the sound packs' own triggers.
        soundPackTriggers: Object.fromEntries(packSwitches),
        chatCleared: Object.fromEntries(chatCleared),
        quickSlots: Object.fromEntries(quickSlots),
        modifiers: modifiers.toJSON(),
        sessions,
        bookSounds: Object.fromEntries(bookSounds),
        bookEdits: Object.fromEntries(bookEdits),
        bookContents: Object.fromEntries(bookContents),
        sceneSounds: Object.fromEntries(sceneSounds),
        bans,
      };
    },
    // What agents (the MCP server, the in-app assistant) use. They act as the GM.
    agent: agentHandle,
    ruleset: () => ruleset,
    snapshot() {
      return {
        players: playerList(),
        tokens: map.tokens().map((token) => ({ ...token })),
        sceneId: scene?.id ?? null,
        imageBytes: image?.bytes.length ?? 0,
      };
    },
    stop() {
      clearInterval(heartbeat);
      clearInterval(torchInterval);
      if (turnAlarm) clearTimeout(turnAlarm);
      // The sitting's chat into the Session Log's archive.
      try {
        archiveSession();
      } catch {
        /* the log stays in the campaign's chat as far as it goes */
      }
      for (const held of lingering.values()) clearTimeout(held.timer);
      lingering.clear();
      // 4003: the table closed (the GM left): players go back to the join screen, not into a reconnect.
      for (const ws of clients.keys()) ws.close(4003, "closed");
      clients.clear();
      wss.close();
      return new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        // A connection that does not answer the close (a stalled browser) is cut after a moment, so stopping never
        // waits on it (the app's quit gives the backend only so long).
        const cut = setTimeout(() => {
          for (const ws of wss.clients) ws.terminate();
          server.closeAllConnections?.();
        }, 500);
        server.close(() => {
          clearTimeout(cut);
          resolve();
        });
      });
    },
  };
}

module.exports = { createTableServer, decideRole, lanAddresses, eachAddress, diceLook, DICE_THEMES, DICE_MATERIALS, DICE_EFFECTS, DICE_FONTS, DICE_INCLUSIONS, DICE_EMBLEMS };
