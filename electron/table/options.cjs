const { cleanCombatVfxOptions } = require("../combatVfx.cjs");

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
  const { MARKER_SETS } = require("../../shared/map/deathMarkers.mjs");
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
    // Module Playtest Mode (GM-only, off by default): unlocks book-fix flags, door starting-state fixes,
    // and "Promote Fixes to Book..." so fixes made during a playtest can be cherry-picked back into a .kpack.
    ...(options.modulePlaytest ? { modulePlaytest: true } : {}),
    // Savage Worlds GM Benny pool (persisted per campaign when used).
    ...(Number.isFinite(Number(options.gmBennies)) ? { gmBennies: Math.max(0, Math.min(99, Math.round(Number(options.gmBennies)))) } : {}),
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
      const { cleanDiceTrayOption } = require("../../shared/rulesets/diceTray.mjs");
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
const THEMES = ["abyss", "ember", "arcane", "iron", "parchment", "wizards-desk", "dungeon", "gothic", "modern-light", "pathfinder-chronicle", "savage-worlds", "crypts-and-kingdoms"];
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

module.exports = { TOWER_STYLES, savedOptions };
