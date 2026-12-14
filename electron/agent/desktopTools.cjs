const party = require("../party.cjs");
const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_updates",
    description:
      "Kraken's updater, as the start screen shows it (the GM's rules: it looks for a new version once, when Kraken starts, never during a game; downloads and installs only when asked, never while a campaign is hosted). action status: what it found (status off, checking, current, available (version, notes), downloading (percent), ready, error); download: fetch the new version; install: Kraken closes, the installer runs and the new version opens.",
    inputSchema: object({ action: { type: "string", enum: ["status", "download", "install"] } }, ["action"]),
    async run(args, ctx) {
      if (!ctx.updater) throw new Error("Updates are the Kraken app's.");
      return out(await ctx.updater(args.action ?? "status"));
    },
  },
  {
    name: "kraken_open_fg_module",
    description:
      "Put an FG adventure module's maps on the table (B1 In Search of the Unknown, B2 The Keep on the Borderlands...): every map becomes a scene with its picture, FG's walls (doors, see-through and one-way walls), lights, grid, FX layers (rain, clouds, water in its mask) and FG's shortcuts as map pins in two GM-only layer groups (Map keys, Encounters) linked to the story entries and encounters. maps: names to take only some (part of the name); without, the module's playable maps (FG's Maps and Region map, or with a grid or walls; handouts and portraits stay in Images & Maps), all: true for every picture. The first map goes on the table; kraken_scenes switches.",
    inputSchema: object({ module: string("The module's name, as FG lists it"), maps: { type: "array", items: { type: "string" } }, all: { type: "boolean" } }, ["module"]),
    async run(args, ctx) {
      const table = needTable(ctx);
      // Only an active book's maps.
      table.requireActiveBook?.(String(args.module ?? ""));
      const { fgModuleBundle } = require("../importers/fgMaps.cjs");
      const bundle = fgModuleBundle(String(args.module), { only: args.maps, all: Boolean(args.all) });
      // The maps' image layers: their pictures into the tile library first.
      for (const [id, extra] of Object.entries(bundle.extras)) table.map.seed(id, { ...extra, tiles: table.storeTiles ? table.storeTiles(extra.tiles) : [] });
      const opened = await ctx.ui({ kind: "open-adventure", name: bundle.name, bytes: new Uint8Array(bundle.bytes) }, 120000);
      return out({ opened, scenes: bundle.scenes });
    },
  },
  {
    name: "kraken_library",
    description:
      "FG's Library of an adventure module (B1, B2... read in place): action list (kind map (its maps: name, picture file, grid; kraken_open_fg_module with maps: [its name] puts that one on the table), npc, battle (FG's encounters), parcel (treasure parcels), table or story (FG's story entries); search); story (path: a story entry's text); npc (path: put the NPC on the combat tracker, count); battle (path: the encounter's NPCs onto the tracker, and when its FG map is open (kraken_open_fg_module) their tokens where FG placed them, hidden until revealed; place false: tracker only); parcel (path: its coins and items into the party sheet's parcel to hand out); table (path: roll it on the host's dice; the result goes to chat).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "npc", "battle", "parcel", "table", "story"] },
      module: string("The module's name (list)"),
      kind: { type: "string", enum: ["image", "map", "npc", "battle", "parcel", "table", "story"] },
      search: string("Part of the name (list)"),
      path: string("The record's FG path, as list gives it"),
      count: number("npc: how many"),
      place: { type: "boolean", description: "battle: place tokens on the open map (default true)" },
    }, ["action"]),
    async run(args, ctx) {
      const table = needTable(ctx);
      const library = require("../library.cjs");
      // Only an active book's lists and records.
      table.requireActiveBook?.(args.action === "list" ? String(args.module ?? "") : String(args.path ?? "").split("@").slice(1).join("@") || String(args.module ?? ""));
      if (args.action === "list") return out(library.list(String(args.module ?? ""), args.kind, args.search ?? ""));
      if (args.action === "story") return out(library.storyEntry(String(args.path ?? "")));
      if (args.action === "npc") {
        const record = library.ensureNpc(table, String(args.path));
        return out({ added: await table.combat.add({ recordId: record.id, count: args.count }, table.seat), record: record.id });
      }
      if (args.action === "battle") return out(await library.addBattle(table, String(args.path), { place: args.place !== false }));
      if (args.action === "parcel") return out(library.giveParcel(table, String(args.path), party));
      if (args.action === "table") return out(require("../content.cjs").rollOn(table, { path: String(args.path), hide: true }, table.seat, "Agent"));
      throw new Error(`No action ${args.action}: list, npc, battle, parcel, table or story (a map goes on the table with kraken_open_fg_module maps, or kraken_image open).`);
    },
  },
  {
    name: "kraken_scenes",
    description: "The adventures and scenes the GM has open, and which is on the table. Give adventure and/or scene (name or id) to put another on the table for everyone. preload (a scene's name or id): Preload for players, as the scene bar's button: every player's browser fetches that scene's picture now, so it opens at once when it is shown (it answers how many players were asked).",
    inputSchema: object({ adventure: string("Adventure name"), scene: string("Scene name or id"), preload: string("A scene's name or id to preload for the players") }),
    run: async (args, ctx) => out(await ctx.ui({ kind: "scenes", adventure: args.adventure, scene: args.scene, ...(args.preload ? { preload: String(args.preload) } : {}) })),
  },
  {
    name: "kraken_art",
    description:
      "The GM's art library (portraits and tokens: Maelstrom's art packs, the GM's Tokens and Portraits folders, the campaign's own and the books' pictures), as the art pickers show it. Filter by kind and part of the name or group. A character's picture is its record's data.portrait (an id from here; kraken_record_update), a token's its data.token.",
    inputSchema: object({ kind: { type: "string", enum: ["portrait", "token"] }, search: string("Part of the name or group"), limit: number("At most this many, default 50") }),
    run(args, ctx) {
      const wanted = String(args.search ?? "").toLowerCase();
      const found = needTable(ctx).art(args.kind).filter((item) => !wanted || `${item.group} ${item.name}`.toLowerCase().includes(wanted));
      return out({ total: found.length, art: found.slice(0, Math.max(1, Math.min(500, Number(args.limit) || 50))) });
    },
  },
  {
    name: "kraken_windows",
    description:
      "The GM's windows: list them (each says whether it is minimized), or open, close, pop out (to a window of its own, for another monitor), dock back, minimize (tucked away to the tray along the bottom of the table, still open, nothing lost) or restore a window (from the tray; open or its sidebar button restores it too). Kinds: oracles (Ironsworn and Starforged: every oracle table, rolled for the table; Ask the Oracle), delve (Ironsworn: Delve's site themes and domains, features and dangers), map (the open map in its own window, as FG's image window, with its tools and settings; it opens by itself when a map opens and never pops out), assistant (the GM's DM assistant chat), characters (the sidebar's Characters: Character Selection, every character as a card, as FG's), party, combat, players, settings, decals (the background decal picker), wallpapers (the desktop wallpaper picker), gmicons (the GM icon picker), krits (critical hits and fumbles), dice (this seat's dice: sets, colours, design, material, effects), sound (one-shots, effects, ambience, music, chat triggers, volumes), sheet (a character's sheet: give record, its id or name), charselect (Character Selection), records (FG's campaign lists: NPCs, items, spells, classes...; the GM shares one with kraken_record_update visibility all, hides it with gm), record (one record: give record, its id or name). cards (the ability cards, when this seat turned them on in Settings).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "open", "close", "popout", "dock", "minimize", "restore"] },
      kind: { type: "string", enum: ["assistant", "characters", "party", "combat", "players", "settings", "themes", "decals", "wallpapers", "gmicons", "krits", "library", "dice", "sound", "sheet", "books", "book", "images", "picture", "notes", "note", "charselect", "records", "record", "adventure", "story", "map", "cards", "imagelist", "studio", "assets", "towers", "deathmarkers", "calendar", "effects", "clocks", "motd", "oracles", "delve", "sessionlog", "readaloud"] },
      record: string("For a sheet: the character's record id or name; for a record: its id or name"),
    }),
    run: async (args, ctx) => out(await ctx.ui({ kind: "windows", action: args.action ?? "list", window: args.kind, record: args.record })),
  },
  {
    name: "kraken_sidebar",
    description:
      "The sidebar on the right of the GM's screen, as FG's: the tools along the top (combat tracker, assistant, players, settings), then categories that fold away: Library (Modules = book activation, Books, Sound Sets), Player (Characters, Packages, Party, Notes), Campaign (Encounters, Images, Items, NPCs, Parcels, Tables: every active book's or adventure's, each under the book's name), World (Story: every active adventure's story entries, each opening its text) and Character (Classes, Races, Spells...: drag one onto a character sheet, or kraken_character_drop). action list: the buttons and categories, which are open or folded, and the state; state: 0 icons and names, 1 icons only (categories cut to four letters), as the arrow at the bottom toggles; fold: fold a category (group, its name) away, or open it again with folded false; press: press a button (entry: its id from list, such as records:npc or adventure:battle, or its name) to open or close its window.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "state", "fold", "press"] },
      state: { type: "number", enum: [0, 1] },
      group: string("A category: Library, Player, Campaign, World or Character"),
      folded: { type: "boolean" },
      entry: string("A button: its id (list) or its name"),
    }),
    run: async (args, ctx) => out(await ctx.ui({ kind: "sidebar", action: args.action ?? "list", state: args.state, group: args.group, folded: args.folded, entry: args.entry })),
  },
  {
    name: "kraken_dice_settings",
    description:
      "The GM's own 3D dice, as FG's dice skins and more (everyone at the table sees the roller's dice as set here): show the dice rolling on the table, sound and volume (0..1); a ready-made set (preset; the Gilded Die's: Cores Aether Core, Emerald Cut, Frostcrystal, Obsidian Glass, Voidglass, Ghost; Relics Reliquary, Rose Window, Classic Ruby, Gilded, Bloodstone, Champion; Wilds Dragonhide, Wyrmscale, Behemoth, Ancient Bone, Gravewrought, Leviathan, Magma Vein; Classes Arcane Seal, Wizard, Bard, Necromancer, Goblin Scrap; Worlds Starfall, Imperial, Mythos; Kraken's: Frost Glass, Molten Gold, Arcane Pearl, Obsidian, Carrara, Oak and Iron, Rune Steel, Kraken Deep), or the parts: body, accent (the second colour of two-colour designs) and ink (the numbers) as #rrggbb; design (classic = solid, marble, swirl, speckle, stripes, wood, runes, dragonhide, starfall, bone, magma, leviathan, and the Gilded Die's aether, emerald, frost, obsidian, void, ghost, reliquary, rosewindow, gilded, bloodstone, hero, monster, wyrm, undead, arcane, wizard, bard, necromancer, goblin, traveller, mythos); material (plastic = resin, glass, metal, pearl, stone, wood, design = the design's own finish: inner crystals, enamel or stained-glass inlays, the reliquary's gems); font for the numbers (classic, bold, runic = carved capitals, script, glow, metal = gilt, engrave); pips: a d6 shows pips; effect as they roll (none, sparkles, fire, frost, arcane, shadow, glow, and the Gilded Die's trails: aura = soft glow, wisp = ectoplasm, spark, embers, holy = rising motes, charge = charged orb, notes = rising music, ion = ion streak; these settle as a ring of sparks and burst on the highest face); crit: a natural 20 flares gold and a 1 red. A preset first, then any parts on top of it. set: which dice the preset and parts change, as FG's dice sets: mine (default), npc (the GM's dice for the creatures they roll for: NPC attacks, saves and checks from the tracker) or damage (every damage roll); same true puts that set back to 'as my dice'. Without arguments, reads them. Who sees a dice-tower result is kraken_table_options.",
    inputSchema: object({
      show: { type: "boolean" },
      sound: { type: "boolean" },
      volume: number("0 to 1"),
      preset: string("Preset name, or a dice pack set's name (kraken_dice_packs list)"),
      body: string("Dice colour, #rrggbb"),
      accent: string("Second colour, #rrggbb"),
      ink: string("Numbers colour, #rrggbb"),
      design: { type: "string", enum: ["classic", "marble", "swirl", "speckle", "stripes", "wood", "runes", "dragonhide", "starfall", "bone", "magma", "leviathan", "aether", "reliquary", "rosewindow", "gilded", "emerald", "frost", "obsidian", "bloodstone", "arcane", "void", "hero", "monster", "wizard", "bard", "necromancer", "goblin", "wyrm", "ghost", "undead", "traveller", "mythos"] },
      material: { type: "string", enum: ["plastic", "glass", "metal", "pearl", "stone", "wood", "design"] },
      font: { type: "string", enum: ["classic", "bold", "runic", "script", "glow", "metal", "engrave"] },
      pips: { type: "boolean" },
      effect: { type: "string", enum: ["none", "sparkles", "fire", "frost", "arcane", "shadow", "glow", "aura", "wisp", "spark", "embers", "holy", "charge", "notes", "ion"] },
      crit: { type: "boolean" },
      set: { type: "string", enum: ["mine", "npc", "damage"] },
      same: { type: "boolean", description: "With set npc or damage: back to as my dice (with character: back to its player's dice)" },
      color: string("Your colour on the map (pings and ink), #rrggbb; empty for the table's colour for your name"),
      character: string("A character (record id or name): set that character's own dice (the character tier, kept on it; every roll made as it uses them) instead of the GM's. Takes preset and the look parts, set mine or damage, same"),
      who: string("With color, turnSound, turnBanner, textSize, reduceMotion, colorSafe and the other person's own settings: a player's name, to set that player's (their user settings) instead of the GM's"),
      turnSound: { type: "boolean", description: "When this person's turn comes round on the combat tracker: a soft chime (a console tone in the sci-fi games; Settings > You at the table)" },
      whisperSound: { type: "boolean", description: "A chime when someone whispers to this person (FG's Speech: Play sound on whisper; Settings > You at the table; default on)" },
      turnFocus: { type: "string", enum: ["on", "select", "off"], description: "FG's CMAT: at this person's turn the map centres on their token (on, default), centres and selects it, or does nothing" },
      tokenFloats: { type: "boolean", description: "FG's TOKEN_COMBAT: damage and healing float over tokens on this person's screen (default true)" },
      speechBubbles: { type: "boolean", description: "FG's CHATMAP: speech shows in bubbles over the speaker's token (default true), else in the chat only" },
      manualDice: { type: "boolean", description: "FG's Dice: Manual entry: this person's rolls from the dice tray or the chat ask for the faces their own dice show (Settings > You at the table: Type in my own dice)" },
      turnBanner: { type: "boolean", description: "When this person's turn comes round: a banner across their screen" },
      readAloud: { type: "boolean", description: "The GM's read-aloud text also popped up over the map on this screen (always in chat)" },
      textSize: number("Accessibility: this person's text size, 0.85 to 1.5 of their browser's (1 = as it is; separate from the UI scale)"),
      reduceMotion: { type: "string", enum: ["system", "on", "off"], description: "Accessibility: less motion on this person's screen (looping animations, token effects, dice trails and flares stop): system follows their device (default), on always, off never" },
      colorSafe: { type: "boolean", description: "Accessibility: the colour-blind-safe palette on this person's screen (sides blue/yellow/orange, health blue to orange to vermillion, enemy targets vermillion)" },
    }),
    async run(args, ctx) {
      if (args.character) {
        const table = needTable(ctx);
        const wanted = String(args.character).toLowerCase();
        const record = table.records.get(args.character) ?? table.records.list({ type: "character" }).find((item) => item.name.toLowerCase() === wanted);
        if (!record || record.type !== "character") throw new Error(`No character "${args.character}".`);
        const key = args.set === "damage" ? "damage" : "look";
        if (args.same) {
          const updated = table.records.update(record.id, { data: { dice: { [key]: null } } }, table.seat);
          return out({ character: updated.name, dice: updated.data.dice ?? null });
        }
        // The GM's screen works the look out (presets and parts, from what the character has now).
        const base = record.data?.dice?.[key] ?? record.data?.dice?.look ?? null;
        const { look: worked } = await ctx.ui({ kind: "dice-settings", patch: { ...args, resolve: true, base } });
        const look = table.diceLook(worked);
        if (!look) throw new Error("That is not a whole dice look: give a preset, or body, ink and design.");
        const dieColors = { ...Object.fromEntries(Object.keys(base?.dieColors ?? {}).map((kind) => [kind, null])), ...look.dieColors };
        const updated = table.records.update(record.id, { data: { dice: { [key]: { ...look, dieColors: look.dieColors ? dieColors : null } } } }, table.seat);
        return out({ character: updated.name, dice: updated.data.dice });
      }
      if (args.who !== undefined && args.who !== "" && args.who !== "GM") {
        const table = needTable(ctx);
        const patch = { ...(args.color !== undefined ? { color: args.color ? args.color : null } : {}), ...(typeof args.turnSound === "boolean" ? { turnSound: args.turnSound } : {}), ...(typeof args.whisperSound === "boolean" ? { whisperSound: args.whisperSound } : {}), ...(typeof args.manualDice === "boolean" ? { manualDice: args.manualDice } : {}), ...(["on", "select", "off"].includes(args.turnFocus) ? { turnFocus: args.turnFocus } : {}), ...(typeof args.tokenFloats === "boolean" ? { tokenFloats: args.tokenFloats } : {}), ...(typeof args.speechBubbles === "boolean" ? { speechBubbles: args.speechBubbles } : {}), ...(typeof args.turnBanner === "boolean" ? { turnBanner: args.turnBanner } : {}), ...(typeof args.textSize === "number" ? { textSize: args.textSize } : {}), ...(["system", "on", "off"].includes(args.reduceMotion) ? { reduceMotion: args.reduceMotion } : {}), ...(typeof args.colorSafe === "boolean" ? { colorSafe: args.colorSafe } : {}) };
        return out({ who: args.who, prefs: table.prefs(args.who, patch) });
      }
      return out(await ctx.ui({ kind: "dice-settings", patch: args }));
    },
  },
  {
    name: "kraken_assistant",
    description:
      "The GM's DM assistant (the sidebar's Assistant window: an AI model of the GM's choice, Claude, OpenAI's GPT or Codex, Gemini, Grok, DeepSeek, OpenRouter or another OpenAI-compatible service, driving these same tools for the GM): action view (the conversation so far, the provider and model, whether it is working, whether it has an API key), ask (text: what the GM says to it; waits for its answer), stop (after the round under way), reset (a fresh conversation). The provider, model and key are chosen in its window (or ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, XAI_API_KEY, DEEPSEEK_API_KEY, OPENROUTER_API_KEY in .env.local), never here.",
    inputSchema: object({ action: { type: "string", enum: ["view", "ask", "stop", "reset"] }, text: string("ask: what to say to the assistant") }),
    async run(args, ctx) {
      const assistant = ctx.assistant?.();
      if (!assistant) throw new Error("The assistant runs in the Kraken app.");
      const action = args.action ?? "view";
      if (action === "ask") return out(await assistant.ask(args.text));
      if (action === "stop") return out(assistant.stop());
      if (action === "reset") return out(assistant.reset());
      return out(assistant.view());
    },
  },
  {
    name: "kraken_folders",
    description:
      "Maelstrom's folders for what a GM adds (the GM's Folders window, the folder button along the top): books and modules as .kpack (Packs/<game>, docs/kpack-format.md), sounds and music, this campaign's maps, dice, dice towers, GM icons, background decals and wallpapers. action list: each folder's path and how many files it holds; refresh: read them all again (new books show in Modules, new art and sounds in their pickers) while the table stays up, with no player disconnected. Put files in a folder first (a pack in its game's folder), then refresh. action data (Settings > Table & Tools > Other programs' data folders): the Fantasy Grounds and Foundry VTT data folders Maelstrom reads (FG's modules to make packs from, its decals and art; Foundry's modules), each with where it came from (env: KRAKEN_FG_DATA; setting: the GM's choice; fg: Fantasy Grounds' own Data folder setting; default); with fgDataFolder and/or foundryDataFolder (a folder path on the GM's computer, \"\" to find it by itself), set them and read the books again.",
    inputSchema: object({ action: { type: "string", enum: ["list", "refresh", "data"] }, fgDataFolder: string("data: Fantasy Grounds' data folder (the one holding modules, campaigns, extensions); \"\" finds it by itself"), foundryDataFolder: string("data: Foundry VTT's Data folder (the one holding modules, systems, worlds); \"\" finds it by itself") }),
    async run(args, ctx) {
      if (!ctx.folders) throw new Error("The folders are the GM's Maelstrom app's.");
      if (args.action === "data") {
        const change = args.fgDataFolder !== undefined || args.foundryDataFolder !== undefined ? { ...(args.fgDataFolder !== undefined ? { fgDataFolder: String(args.fgDataFolder) } : {}), ...(args.foundryDataFolder !== undefined ? { foundryDataFolder: String(args.foundryDataFolder) } : {}) } : null;
        return out(await ctx.folders.data(change));
      }
      return out(args.action === "refresh" ? ctx.folders.refresh() : ctx.folders.list());
    },
  },
  {
    name: "kraken_packs",
    description:
      "Kraken packs (the Books window's Packs tab): the GM's Fantasy Grounds books made into Kraken's own files (.kpack, one per book: its pages, records, maps with walls, pictures), kept in one folder (Documents/Maelstrom VTT/Packs) that can be copied to any computer, where the books open with no Fantasy Grounds. action list (ruleset: a Kraken ruleset such as \"Castles & Crusades\" or \"D&D 3.5E\", empty for every game: each FG module, its pack (current or older than the module), and packs with no module here; making: the pack being made, how far); make (books: module ids or names, or [\"all\"] for every listed one without a current pack; made one at a time in the background, then they show on the shelf); folder (where the packs are). Packs hold the GM's own books: never share them. action foundry: the Foundry VTT modules on this computer (its Data/modules: adventures and map packs bought for Foundry) that hold maps, journals, creatures, items or tables, and whether each is a pack; foundry-make (modules: ids, or a folder or .zip): each made a pack, in the background (its maps keep their walls, doors, lights, sounds and pins; journals become story; dnd5e creatures, characters (pregenerated characters), items, spells and features in the 5E sheet's fields, other systems' by name, picture, description and type; list's made[].report says what did not come over: skipped packs, playlists, links into other modules). The folder read is the GM's Foundry data folder setting (kraken_studio foundryDataFolder), else Foundry's own data path, else its usual place.",
    inputSchema: object({ action: { type: "string", enum: ["list", "make", "folder", "foundry", "foundry-make"] }, modules: { type: "array", items: { type: "string" }, description: "foundry-make: Foundry modules, by their id in Foundry's Data/modules (foundry lists them) or a folder or .zip" }, ruleset: string("A Kraken ruleset (list, make all); empty for every game"), books: { type: "array", items: { type: "string" }, description: "make: module ids or names, or [\"all\"]" } }),
    async run(args, ctx) {
      if (!ctx.packs) throw new Error("Packs are made in the Kraken app.");
      const action = args.action ?? "list";
      if (action === "folder") return out({ folder: ctx.packs.view({}).folder });
      // What the GM bought for Foundry VTT (its Data/modules): listed, and made packs (maps with walls, doors,
      // lights, sounds and pins; story; creatures, items, tables), in the background as FG books are.
      if (action === "foundry") return out(ctx.packs.foundry());
      if (action === "foundry-make") {
        const wanted = Array.isArray(args.modules) ? args.modules.map(String) : [];
        if (!wanted.length) throw new Error("Name the Foundry modules to make packs of (action foundry lists them).");
        return out(ctx.packs.makeFoundry(wanted));
      }
      if (action === "make") {
        const wanted = Array.isArray(args.books) ? args.books.map(String) : [];
        if (wanted.length === 0) throw new Error("Name the books to make packs of, or [\"all\"].");
        const ids = wanted.includes("all") ? ctx.packs.view({ ruleset: args.ruleset ?? "" }).books.filter((book) => !book.packOnly && !book.pack?.current && !book.state).map((book) => book.id) : wanted;
        return out(ctx.packs.make(ids));
      }
      return out(ctx.packs.view({ ruleset: args.ruleset ?? "" }));
    },
  },
];

module.exports = { TOOLS };
