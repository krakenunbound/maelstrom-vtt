const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_scene_settings",
    description:
      "The scene's map settings: darkness (0 day .. 1 pitch black; from 0.5 players see only lit places and their darkvision; null returns to the adventure's own), the grid (the map editor's Grid tab: show, alpha, color, type square/hexrow/hexcol/none, size in pixels, sizeY a cell's height when width and height are unlinked (null links them: square cells), offsetX and offsetY in pixels, square: {x1, y1, x2, y2} a box from one corner of a square drawn in the picture to the opposite corner, in the picture's pixels from its top-left (the Grid tab's draw tool: it sets size, offsetX and offsetY; with linked false the box is the cell, its height sizeY), distance per square and units, style solid/dashed/dotted, thickness; null for a field goes back to the scene's own), and weather (type: none, rain, storm, snow, blizzard, fog, clouds, sandstorm, embers, ash, leaves, water; intensity 0..1; direction in degrees the wind blows toward), and diagonal: how a diagonal square counts when measuring on this scene (1, 1.5 the 5-10-5 count, raw a straight line; null: the campaign's, kraken_table_options diagonal). Call with nothing to read them.",
    inputSchema: object({
      darkness: { type: ["number", "null"] },
      playerDrawing: { type: ["boolean", "null"], description: "Players may draw on this map (false: their drawing tools refuse; null: the map's own, as its module set it)" },
      grid: {
        type: "object",
        properties: {
          show: { type: "boolean" },
          alpha: { type: ["number", "null"] },
          color: { type: ["string", "null"] },
          type: { type: ["string", "null"], enum: ["square", "hexrow", "hexcol", "none", null] },
          size: { type: ["number", "null"] },
          sizeY: { type: ["number", "null"] },
          linked: { type: "boolean" },
          offsetX: { type: ["number", "null"] },
          offsetY: { type: ["number", "null"] },
          square: { type: "object", properties: { x1: { type: "number" }, y1: { type: "number" }, x2: { type: "number" }, y2: { type: "number" } }, required: ["x1", "y1", "x2", "y2"], additionalProperties: false },
          distance: { type: ["number", "null"] },
          units: { type: ["string", "null"] },
          style: { type: "string", enum: ["solid", "dashed", "dotted"] },
          thickness: { type: "number" },
        },
        additionalProperties: false,
      },
      weather: { type: "object", properties: { type: { type: "string" }, intensity: { type: "number" }, direction: { type: "number" } }, additionalProperties: false },
      diagonal: { type: ["string", "null"], enum: ["1", "1.5", "raw", null] },
    }),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      if (args.grid && "linked" in args.grid && !args.grid.square) {
        // linked true links width and height again (square cells); false alone changes nothing.
        const { linked, ...grid } = args.grid;
        args = { ...args, grid: linked ? { ...grid, sizeY: null } : grid };
      }
      if (args.grid?.square) {
        const { square, linked, ...grid } = args.grid;
        const drawn = require("../../shared/map/geometry.mjs").gridFromSquare({ x: square.x1, y: square.y1 }, { x: square.x2, y: square.y2 }, { x: 0, y: 0 }, linked !== false);
        if (!drawn) throw new Error("grid.square: the box must be at least 10 pixels each way");
        args = { ...args, grid: { ...grid, ...drawn } };
      }
      const settings = Object.keys(args).length > 0 ? map.updateSettings(args, seat) : map.settings();
      return out({ ...settings, darknessNow: map.darkness(), lightProfiles: map.lightProfiles().map((row) => ({ name: row.name, radius: row.radius })) });
    },
  },
  {
    name: "kraken_table_options",
    description:
      "The table's own options. towerReveal: a roll a player drops in the dice tower is shown to that player too (as FG, it is otherwise the GM's alone; the player sees only what went in). towerExternal: the dice tower stands on the table apart from the chat (every seat; each places it where they like), else it is docked in the chat's dice tray. towerStyle: how the tower looks for every seat (kraken_tower lists the looks). motd: the message of the day (FG's), shown to each player as they join: { text, links: quick-slot links (a map: {kind: picture, book, file, label}, a record: {kind: record, record, label}, a book page, a note) }; text \"\" for none. decal: the background decal (kraken_decal chooses one). clearTargets: when a creature's targets clear: never (FG), action (after its spell, or its attack's damage), turn (at the end of its turn). removeOnMiss (FG's RMMT): after an attack the targets it missed come off the attacker's targets: off, on, multi (default: only when it had several targets). diceHold: how long landed 3D dice lie on the table before they fade, in seconds (0.5 to 60, default 2.6), for every seat. wizard35: the D&D 3.5E character wizard's options (FG's KrakenCharWizard35E options): methods, the ability score methods players may pick (1 4d6 drop lowest arranged, 2 3d6 in order, 3 the standard array 15,14,13,12,10,8, 4 typed by hand; default all four); rollLock: the scores cannot be rolled again; lowReroll: a 4d6 score under 8 may be rerolled once with 3d6, the result stands; vault: the Vault of the Kraken's poor or secondhand gear is free in the wizard's shop. wizard2e: the AD&D 2E character wizard's options, as the FG extension's: rollLock (abilities rolled once only, no re-rolls), methods (the PHB ability methods players may pick: 1 = 3d6 in order, 2 = 3d6 twice keep higher, 3 = 3d6 x6 arrange, 4 = 3d6 x12 keep best 6, 5 = 4d6 drop lowest, 6 = all 8s then place 7d6; none: Method V), gold (starting gold above 1st level: phb one roll, perlevel one roll a level, xlevel one roll times the level). A partial wizard35 or wizard2e changes only what it names. diagonal: how a diagonal square counts when measuring (FG's diagonal option: 1 every square one, default; 1.5 the 5-10-5 count carried across a path's legs; raw a straight line); a scene may set its own (kraken_scene_settings diagonal). healthNpc and healthPc: what players see of the health of the GM's creatures and of the characters on their tokens (FG's token health options: bar, barhover = the bar while the pointer is over the token, dot (default), dothover, off: players are not sent it at all); the GM always sees it. names: token names for players and the GM's screen (off: players are not sent them, but their own; hover, default, as FG; always); a token's unidentified name (kraken_token_update unidentified) is what players get instead of its real one. Call with nothing to read them.",
    inputSchema: object({
      paused: { type: "boolean", description: "Pause the game (the GM's Pause button, /pause): players see a veil and their token moves and rolls are refused until it goes on; chat goes on, and the GM is unaffected. Every table opens unpaused." },
      towerReveal: { type: "boolean" },
      towerExternal: { type: "boolean" },
      towerStyle: { type: "string" },
      motd: { type: "object", properties: { text: { type: "string" }, links: { type: "array" } } },
      clearTargets: { type: "string", enum: ["never", "action", "turn"] },
      removeOnMiss: { type: "string", enum: ["off", "on", "multi"] },
      tokenFog: { type: "string", enum: ["pc", "off"], description: "FG's Token: Fog of war: pc (default) what the players' tokens have seen stays dim on the map; off, only what they see now" },
      tokenEffects: { type: "string", enum: ["full", "icons", "off"], description: "Conditions and effects on tokens: animated visuals (Zzz, flames, frost...), icons only, or not drawn" },
      playerEffects: { type: "string", enum: ["none", "lights", "conditions", "all"], description: "What players may put on characters from the Effects list" },
      playerEffectsOn: { type: "string", enum: ["party", "self"], description: "On whom players may put effects: party (default: their own and the other players' characters) or self (their own only); never the GM's creatures" },
      autoApply: { type: "boolean", description: "Damage and healing land as the roll does (FG, true), or wait on the chat card's buttons (Foundry, false)" },
      diceHold: { type: "number" },
      wizard35: { type: "object", properties: { methods: { type: "array", items: { type: "number" } }, rollLock: { type: "boolean" }, lowReroll: { type: "boolean" }, vault: { type: "boolean" } } },
      wizard2e: { type: "object", properties: { rollLock: { type: "boolean" }, methods: { type: "array", items: { type: "number" } }, gold: { type: "string", enum: ["phb", "perlevel", "xlevel"] } } },
      diagonal: { type: "string", enum: ["1", "1.5", "raw"] },
      healthNpc: { type: "string", enum: ["bar", "barhover", "dot", "dothover", "numbers", "off"], description: "What players see of the GM's creatures' health, on tokens and in the combat tracker alike: a bar (the tracker: the status and the share left), a dot (the tracker: the status words), numbers (the tracker: the hit points; tokens: a bar), off (nothing)" },
      healthPc: { type: "string", enum: ["bar", "barhover", "dot", "dothover", "numbers", "off"] },
      names: { type: "string", enum: ["off", "hover", "always"] },
      decalFit: { type: "string", enum: ["center", "fill", "fit"], description: "FG's DECALPOS: the background decal picture in the middle (default), covering the table, or as large as fits" },
      groupNames: { type: "object", description: "FG's record list groups: { list id (npc, item, spell...): [group names] }" },
      recordGroups: { type: "object", description: "Each record's group: { record id: group name } (the whole map; a group not in groupNames is ignored)" },
      partyVision: { type: "boolean", description: "FG's TPTY: players see through every player's token (shared party vision) and may move them all (default off)" },
      partyDetails: { type: "boolean", description: "FG's PSMN: players see the party members' details on the party sheet (default true; false: names and portraits only)" },
      partyCarried: { type: "boolean", description: "FG's PSIN: players see what everyone carries on the party sheet (default true)" },
      partyShown: { type: "string", enum: ["all", "active"], description: "FG's CLSH: the characters along the top: all, or only those whose players are at the table" },
      healthGm: { type: "string", enum: ["bar", "barhover", "dot", "dothover", "off"], description: "FG's TGMH: what the GM sees of health on tokens (default dot)" },
      effectsGm: { type: "string", enum: ["on", "hover", "mark", "markhover", "off"], description: "FG's TGME: effects on tokens as the GM sees them: icons, icons on hover, one mark with the count, a mark on hover, off" },
      effectsNpc: { type: "string", enum: ["on", "hover", "mark", "markhover", "off"], description: "FG's TNPCE: what players see of the GM's creatures' effects on tokens (off sends none)" },
      effectsPc: { type: "string", enum: ["on", "hover", "mark", "markhover", "off"], description: "FG's TPCE: what players see of the characters' effects on tokens" },
      facingIndicator: { type: "boolean", description: "FG's TFAC: the facing arrow on tokens (default on)" },
      tokenFill: { type: "string", enum: ["80", "100"], description: "FG's TASG: a token's picture fills 80% of its squares (default) or all of them" },
      initIndicator: { type: "string", enum: ["glow", "ring", "off"], description: "FG's INITIND: the mark on the token whose turn it is" },
      tokenShape: { type: "string", enum: ["circle", "square", "hex", "none"], description: "Settings > Tokens & Map > Token frame, for every seat: circle (default; a rounded rectangle when the token is not square), square, hex (a hexagon), or none (the picture as it is, no ring; a token without a picture keeps its disc)" },
      bookkeeping: {
        type: "object",
        description: "Settings > Bookkeeping, each on unless switched off (a relaxed table's 'fun mode' hand-waves it): ammo (an attack spends its arrows, bolts, bullets, rounds; none left refuses it), consumables (potions, scrolls, charges used up), rations (food and water eaten each day and on a long rest, the game's penalty for going without), light (a torch or a lantern's oil out of the pack when lit), encumbrance (the load's level and its penalties on the creature; off, Basic Fantasy's movement and Cairn's full inventory count nothing), variant (5E's variant encumbrance, off by default). A partial object changes only what it names.",
        properties: { ammo: { type: "boolean" }, consumables: { type: "boolean" }, rations: { type: "boolean" }, light: { type: "boolean" }, encumbrance: { type: "boolean" }, variant: { type: "boolean" } },
      },
      partyByInitiative: { type: "boolean", description: "The party's portraits along the top of every screen sort into initiative order while a fight is on (default off: the party's own order)" },
      npcHp: { type: "string", enum: ["listed", "roll", "max"], description: "FG's NPC hit points: listed (the record's, each game's own rule; default), roll (its hit dice rolled each time it joins the tracker), max (the most its hit dice can give)" },
      initEachRound: { type: "boolean", description: "FG's house rule: everyone rolls initiative again at each new round" },
      roundStop: { type: "boolean", description: "FG's stop at round start: a new round waits for the GM's next click (next) before anyone acts" },
      initGroup: { type: "string", enum: ["each", "kind", "sides"], description: "The tracker's initiative: each creature its own roll, by kind (one roll per kind of creature, its copies sharing it), or sides (one plain roll for the characters and their friends, one for their foes; a tie goes to the characters), for every game" },
      skipDead: { type: "string", enum: ["enemies", "all", "off"], description: "Whose turns the tracker skips: dead and unconscious creatures (enemies, FG's), characters too (all), or no one (off)" },
      npcNumbering: { type: "string", enum: ["append", "random", "off"], description: "NPC numbering when the same creature is added again: append (Goblin 1, Goblin 2), random (Goblin 14), off" },
      theme: { type: "string", enum: ["", "abyss", "ember", "arcane", "iron", "parchment", "wizards-desk", "dungeon", "gothic", "modern-light", "pathfinder-chronicle", "savage-worlds", "crypts-and-kingdoms"], description: "The table's theme on every screen, changed live: \"\" Maelstrom, parchment (Dry Parchment light), wizards-desk, dungeon, gothic, ember (Hearth & Tavern), abyss (Kraken Ocean), arcane (Arcane Tome), iron (Starship HUD), modern-light (Modern Light), pathfinder-chronicle (Chronicle & Compass · Pathfinder 1E), savage-worlds (Savage Frontier & Rifts · Savage Worlds), crypts-and-kingdoms (Crypts & Kingdoms · Emerald & Parchment)" },
      allowPlayerManualDice: { type: "boolean", description: "Allow players to enter manual physical dice faces (default false: GM only)" },
      modifierPresets: { type: "array", items: { type: "object", properties: { label: { type: "string" }, value: { type: "number" } } }, description: "The GM's own modifiers (FG's Modifiers window): named numbers shown beside every seat's modifier box; a click adds it to the box ([] for none)" },
      currencyInfo: { type: "object", additionalProperties: { type: "object", properties: { weight: { type: "number" }, value: { type: "number" } } }, description: "FG's currency weight and value, by coin name: weight each in the game's unit (5E's gold piece: 0.02 lb; it counts toward the load in place of the game's coins to the pound) and value in the first coin (SP 0.1 when GP is first): the sheet's and parcel's worth" },
      currencies: { type: "array", items: { type: "string" }, description: "The GM's own coins (FG's Currency list), most valuable first: the party sheet's and parcels' coins instead of the game's (an empty list: the game's again)" },
      languages: { type: "array", items: { type: "string" }, description: "The GM's own chat languages (FG's Languages list), offered beside the game's and those its characters know" },
      turnOrder: { type: "string", enum: ["on", "friend", "off"], description: "FG's Combat (Player): Show turn order: players see everyone's initiative (on, default), the allies' alone (friend), or none (off: the tracker lists allies first, by name)" },
      ctHealthPc: { type: "string", enum: ["detailed", "status", "off"], description: "FG's ally health display on the players' tracker: hit points (detailed, default), status words, or nothing" },
      ctHealthNpc: { type: "string", enum: ["detailed", "status", "off"], description: "FG's enemy health display on the players' tracker: hit points, status words (default), or nothing" },
      skipHidden: { type: "boolean", description: "FG's Turn: Skip hidden actor: a creature hidden from players gets no turn" },
      turnTimer: { type: "number", description: "The turn timer (Settings > Combat): the seconds each turn has (5 to 3600; 0 off, the default). The active creature's turn counts down on the tracker and on its player's screen, the same on every seat; at zero a chime and Time. kraken_combat view gives timer {seconds, left in ms, endAtZero}" },
      turnTimerEnd: { type: "boolean", description: "With the turn timer: at zero the turn passes on as Next does (default off: the timer only warns; never while the game is paused)" },
      woundCategories: { type: "string", enum: ["simple", "detailed"], description: "FG's wound categories: simple (Wounded, Heavy) or detailed (Light, Moderate, Heavy, Critical)" },
      healthColors: { type: "string", enum: ["gradient", "tiered"], description: "FG's health bar colours: a gradient, or one colour a wound category" },
      turnEffects: { type: "string", enum: ["all", "conditions", "off"], description: "FG's turn notice effects: the active creature's effects in the chat with its turn: all, conditions (default), off; players see an ally's, never the GM's own" },
      revealGmRolls: { type: "boolean", description: "FG's Chat: Show GM rolls (default true): false makes the GM's rolls (the tray, and the GM's creatures' attacks, damage and saves) the GM's alone" },
      resultsToPlayers: { type: "string", enum: ["on", "pc", "pconly", "off"], description: "FG's Chat: Show results to players: on (default); pc, when an ally is the attacker or the target; pconly, when both are; off. The GM gets the full line, the players the roll without its result; a hidden target's never" },
      gmSeesWhispers: { type: "boolean", description: "FG's Chat: Show all whispers to GM (default false): the GM also sees players' whispers to each other" },
      gmVoiceActive: { type: "boolean", description: "FG's Chat: Set GM voice to active CT: the GM's chat speaks as the creature whose turn it is (not a character)" },
      diceInChat: { type: "boolean", description: "FG's Dice: Limit rolls to chat window: no 3D dice across the table; the results in the chat alone" },
      gameOptions: { type: "boolean", description: "true: the result also lists the game's options (Settings > Game options) as gameOptions: each key with its group, label, kind (toggle, select, number), choices or min/max, default and value now" },
      rules: { type: "object", description: "The game's options (Settings > Game options, FG's Options window for the game), key -> value; only the keys given change; a key the game does not have is refused, a value it does not take is ignored (the option keeps its value), a number is held to its range; the result's houseRules gives every option's value now. Castles & Crusades (SiegeCore's options, kept in the campaign's Game Settings record): SIEGE_CB_PRIME, SIEGE_CB_SECONDARY, SIEGE_AC_BASE numbers 0-30; SIEGE_INIT_DIE 2-100; SIEGE_HP_DYING, SIEGE_HP_DEAD -100-0; SIEGE_ADD_LEVEL, SIEGE_NAT20, ATK_ADD_ATTR, SIEGE_AMMO_TRACK, SIEGE_HP_CON, SIEGE_HP_MIN1, SIEGE_NEGATIVE_HEAL_CAP, SIEGE_NEGATIVE_HP_BLEED, SIEGE_AC_AUTO, SIEGE_AC_DEX, SIEGE_AC_HEAD, SIEGE_AUTO_EQUIP, SIEGE_SLOTS_SPEND on|off; SIEGE_MELEE_STAT, SIEGE_RANGED_STAT, SIEGE_MELEE_DMG_STAT, SIEGE_RANGED_DMG_STAT, SIEGE_INIT_STAT none|strength|dexterity|constitution|intelligence|wisdom|charisma; SIEGE_PKG_LEVEL, SIEGE_PKG_BTH highest|sum. D&D 5E (FG 5E's options): GAVE rules version 2024|2014; HRST auto death saves true|false (default true); NPCD NPC damage off (rolled)|fixed (average); HRFFM a ranged attack next to an enemy at disadvantage true|false (default true); HRMD massive damage, system shock true|false; HREX exhaustion's roll modifier per level \"\" (the rules version's)|-1|-2|-3; HRSE exhaustion lowers a caster's spell save DC true|false; HRHE exhaustion levels when healed from dying off|1-5; HRHV healing \"\" (standard)|fast|slow; HRFL reliable skill rolls \"\"|passive|all" },
    }),
    run(args, ctx) {
      const agent = needTable(ctx);
      const { gameOptions: describe, ...rest } = args;
      args = rest;
      if (args.rules && typeof args.rules === "object") {
        const keys = new Set(agent.houseRuleKeys?.() ?? []);
        const unknown = Object.keys(args.rules).filter((key) => !keys.has(key));
        if (unknown.length) throw new Error(`${unknown.join(", ")}: not an option of this game (its options: ${[...keys].join(", ") || "none"}).`);
        args = { ...args, rules: { ...(agent.options().rules ?? {}), ...args.rules } };
      }
      const set = Object.keys(args).length > 0 ? agent.setOptions(args) : agent.options();
      // The game's options as they hold now (the game's defaults filled in).
      const rules = Object.fromEntries((agent.houseRuleKeys?.() ?? []).map((key) => [key, agent.houseRule(key)]));
      return out({ ...set, ...(Object.keys(rules).length ? { houseRules: rules } : {}), ...(describe ? { gameOptions: agent.gameOptions?.() ?? [] } : {}) });
    },
  },
  {
    name: "kraken_decal",
    description:
      "The table's background and the GM's chat picture, as FG's: the decal (the picture in the middle, behind everything when no map is up) and the wallpaper (the tiles behind the desktop, FG's desktop theme), shown to every seat and saved with the campaign; and kind gmicon, the GM's chat picture beside everything the GM says (the Kraken GM Icon set, or the GM's own; it follows the GM into new campaigns; \"\" shows the name alone). kind decal (default), wallpaper or gmicon. action view (default): what is up now; list: what can be chosen (Kraken's own, a set for each game: D&D 5e, D&D 3.5e, AD&D 2e, AD&D, D&D, Castles & Crusades, Pathfinder 1e and 2e, Traveller 2e; the GM's assets folder; FG's), filtered by search (a game's name works); set: put one up (id from list; for a decal \"kraken\" is the Kraken emblem; \"\" is none, or a plain desktop); import: copy a picture from this computer (path) into the GM's assets folder, so every campaign can use it, and put it up.",
    inputSchema: object({
      kind: { type: "string", enum: ["decal", "wallpaper", "gmicon"] },
      action: { type: "string", enum: ["view", "list", "set", "import"] },
      id: string("Decal or wallpaper id (set)"),
      path: string("Full path of a .png, .webp, .jpg or .gif (import)"),
      search: string("Part of the name, group or game (list)"),
      fit: { type: "string", enum: ["fill", "fit", "stretch", "tile", "center"], description: "wallpaper, set or alone: how it meets the screen, as Windows' (fill covers it, fit shows all of it, stretch, tile, center)" },
    }),
    run(args, ctx) {
      const agent = needTable(ctx);
      const wallpaper = args.kind === "wallpaper";
      if (wallpaper && args.fit && (args.action ?? "view") === "view") return out({ wallpaperFit: agent.setOptions({ wallpaperFit: args.fit }).wallpaperFit });
      const gmIcon = args.kind === "gmicon";
      const key = wallpaper ? "wallpaper" : gmIcon ? "gmIcon" : "decal";
      const library = wallpaper ? agent.wallpapers() : gmIcon ? agent.gmIcons() : agent.decals();
      const action = args.action ?? "view";
      if (action === "list") {
        const wanted = String(args.search ?? "").toLowerCase();
        const all = [...(wallpaper || gmIcon ? [] : [{ id: "kraken", name: "Kraken", group: "Maelstrom" }]), ...(library ? library.list() : [])];
        return out({ [`${key}s`]: all.filter((item) => !wanted || `${item.group} ${item.name} ${item.ruleset ?? ""}`.toLowerCase().includes(wanted)), folder: library?.folder ?? null });
      }
      if (action === "set") {
        const set = agent.setOptions({ [key]: String(args.id ?? ""), ...(wallpaper && args.fit ? { wallpaperFit: args.fit } : {}) });
        return out({ [key]: set[key], ...(wallpaper ? { wallpaperFit: set.wallpaperFit } : {}) });
      }
      if (action === "import") {
        if (!library) throw new Error(`This table has no ${key} library.`);
        const item = library.addFile(String(args.path ?? ""));
        agent.setOptions({ [key]: item.id });
        return out({ imported: item, [key]: item.id });
      }
      return out({ [key]: agent.options()[key], ...(wallpaper ? { wallpaperFit: agent.options().wallpaperFit ?? "tile" } : {}) });
    },
  },
  {
    name: "kraken_tower",
    description:
      "The dice tower. Its look, for every seat (the GM's choice, saved with the campaign): action list (Kraken's drawn looks: stone, oak, obsidian, frost, brass, bone; and the GM's own tower pictures, from the towers assets folder), style (id: one of those), import (path: a picture on this computer, copied into the towers folder and put up; a lit twin, named \"<name> lit.png\", goes in beside its picture under that name and leaves the look as it is: import the picture first). The external tower on the GM's own screen (Settings > Dice Tower: Dice tower on the table), as its right-click menu: view (its place x,y in screen pixels, locked, on); lock (fixed where it stands, or at x,y when given: it cannot be dragged); unlock; place (x, y: move it there); on and off (the tower itself, as a click on it).",
    inputSchema: object({
      action: { type: "string", enum: ["view", "list", "style", "import", "lock", "unlock", "place", "on", "off"] },
      id: string("style: a look's id from list"),
      path: string("import: full path of a .png, .webp, .jpg or .gif"),
      x: number("lock or place: screen pixels from the left"),
      y: number("lock or place: screen pixels from the top"),
    }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const action = args.action ?? "view";
      const looks = ["stone", "oak", "obsidian", "frost", "brass", "bone"];
      if (action === "list") {
        const library = agent.towers();
        return out({ style: agent.options().towerStyle, drawn: looks, pictures: library ? library.list() : [], folder: library?.folder ?? null });
      }
      if (action === "style") return out({ style: agent.setOptions({ towerStyle: String(args.id ?? "") }).towerStyle });
      if (action === "import") {
        const library = agent.towers();
        if (!library) throw new Error("This table has no towers folder.");
        const file = String(args.path ?? "");
        // A lit twin ("<name> lit.png") goes beside its picture under its own name and is not a look of its own.
        const path = require("path");
        if (/ lit$/i.test(path.basename(file, path.extname(file)))) {
          const twin = library.addFile(file, { replace: true });
          return out({ imported: twin, twin: true, style: agent.options().towerStyle });
        }
        const item = library.addFile(file);
        const saved = item.id.replace(/^lib\//, "");
        const note = saved === path.basename(file) ? undefined : `That name was taken: saved as ${saved}; name its lit twin "${path.basename(saved, path.extname(saved))} lit${path.extname(saved)}".`;
        return out({ imported: item, style: agent.setOptions({ towerStyle: item.id }).towerStyle, ...(note ? { note } : {}) });
      }
      return out(await ctx.ui({ kind: "tower", action, x: args.x, y: args.y }));
    },
  },
  {
    name: "kraken_dice_packs",
    description:
      "Dice packs: more dice sets for every seat, each pack one .kpack file in Documents/Maelstrom VTT/Dice (older packs, a folder or .zip with dice.json, are still read; a .kpack wins). To make a pack, follow the dice-set skill: DICE-SET-SKILL.md in that folder (skills/dice-set/SKILL.md in the repository), whose dice_pack.py checks, proofs and packs it. action list: the installed packs, each with its sets (each a whole dice look, usable as kraken_dice_settings preset by name), its kind (kpack, folder, zip) and its problems; check (path): read a pack anywhere (a .kpack, or a work folder) as Maelstrom would, its sets and problems, without installing it; folder: the Dice folder's path.",
    inputSchema: object({ action: { type: "string", enum: ["list", "check", "folder"] }, path: string("check: a .kpack, or a work folder with dice.json") }),
    run(args, ctx) {
      const packs = needTable(ctx).dicePacks();
      if (!packs) throw new Error("This table has no dice packs folder.");
      if (args.action === "check") return out(packs.check(args.path));
      if (args.action === "folder") return out({ folder: packs.folder });
      packs.refresh();
      return out({ folder: packs.folder, packs: packs.list() });
    },
  },
  {
    name: "kraken_death_markers",
    description:
      "Death markers (FG's): when a creature dies on the combat tracker, a marker is left on the map where its token stood, for everyone, under the tokens: blood in a colour, a skull or a tombstone. Characters and friends leave none. action view (default): the settings (on; default: the set for a type not named; byType: creature type -> set, as in Settings > Death Markers) and the markers on the open map; sets: the marker sets (id, name, tint, how many pictures); set: settings (on, default, byType: {undead: \"blood-violet\", construct: \"blood-black\", ...}; \"\" for the default's); place (x, y, set, variant, rotation, size: one by hand); remove (id); clear (every marker on the open map).",
    inputSchema: object({
      action: { type: "string", enum: ["view", "sets", "set", "place", "remove", "clear"] },
      on: { type: "boolean" },
      default: string("The set for a creature type not named"),
      byType: { type: "object", description: "Creature type (lower case) -> set id" },
      id: string("A marker's id (remove)"),
      x: number("Scene pixels"),
      y: number("Scene pixels"),
      set: string("A set id (place)"),
      variant: number("Which of the set's pictures"),
      rotation: number("Degrees"),
      size: number("In squares"),
    }),
    run(args, ctx) {
      const table = needTable(ctx);
      const { MARKER_SETS } = require("../../shared/map/deathMarkers.mjs");
      const action = args.action ?? "view";
      if (action === "sets") return out(MARKER_SETS.map(({ id, name, tint, count }) => ({ id, name, tint, count })));
      if (action === "set") {
        const now = table.options().deathMarkers;
        const patch = { ...now, ...(typeof args.on === "boolean" ? { on: args.on } : {}), ...(args.default ? { default: args.default } : {}), ...(args.byType ? { byType: { ...now.byType, ...args.byType } } : {}) };
        return out(table.setOptions({ deathMarkers: patch }).deathMarkers);
      }
      if (action === "place") return out(table.map.addDeathMarker({ x: args.x, y: args.y, set: args.set, variant: args.variant, rotation: args.rotation, size: args.size }, table.seat));
      if (action === "remove") {
        table.map.removeDeathMarker(String(args.id ?? ""), table.seat);
        return out({ removed: args.id });
      }
      if (action === "clear") {
        table.map.clearDeathMarkers(table.seat);
        return out({ cleared: true });
      }
      return out({ settings: table.options().deathMarkers, markers: table.map.deathMarkers() });
    },
  },
];

module.exports = { TOOLS };
