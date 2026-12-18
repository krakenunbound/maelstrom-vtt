const DOOR_KIND_NAMES = require("../../shared/map/doors.mjs").DOOR_KINDS.map((item) => item.kind);
const { out, needTable, cornerOf, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_map_undo",
    description: "Undo the last edit to the scene's walls or mask in the map editor (up to 50 back).",
    inputSchema: object({}),
    run(_args, ctx) {
      const { map, seat } = needTable(ctx);
      return out({ undone: map.undo(seat) });
    },
  },
  {
    name: "kraken_map_move",
    description:
      "Move things drawn on the scene together, as the map editor's Select tool drags them: any mix of walls (doors and windows too), lights, regions (traps, pits, difficult terrain, teleports, interiors), pins and text (labels), and effects' painted areas (an effect with nothing painted covers the whole map and does not move). The map picture and tokens stay where they are. ids from kraken_map, kraken_wall, kraken_light, kraken_region, kraken_label and kraken_fx. dx, dy in scene pixels. One undo step (kraken_map_undo).",
    inputSchema: object(
      {
        walls: { type: "array", items: { type: "string" }, description: "Wall ids" },
        lights: { type: "array", items: { type: "string" }, description: "Light ids" },
        regions: { type: "array", items: { type: "string" }, description: "Region ids" },
        labels: { type: "array", items: { type: "string" }, description: "Pin and text ids" },
        fx: { type: "array", items: { type: "string" }, description: "Effect ids" },
        dx: number("Scene pixels right (negative: left)"),
        dy: number("Scene pixels down (negative: up)"),
      },
      ["dx", "dy"],
    ),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      return out(map.moveItems({ walls: args.walls, lights: args.lights, regions: args.regions, labels: args.labels, fx: args.fx }, args.dx, args.dy, seat));
    },
  },
  {
    name: "kraken_token_remove",
    description: "Take a token off the scene.",
    inputSchema: object({ id: string("Token id") }, ["id"]),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      return out({ removed: map.remove(args.id, seat).id });
    },
  },
  {
    name: "kraken_door",
    description:
      "Open, close or lock a door on the scene (ids from kraken_map). Opening or closing plays the door's sound for every seat; as: who opens it (a character or creature name) writes \"<as> opens the door\" in chat (without as, the GM's own line). found: a secret door shown to the players (true; they see it and use it as a door) or hidden again (false). kind: what the door is made of, as the map editor's Door kind: wood, metal, rusty, oiled (well-oiled), grate (a portcullis or metal grate), or \"\" for a plain door; every side of the door. Its sound is sfx/Doors/<Wood|Metal|Rusty|Oiled|Grate>/<Open|Close> from a sound pack, else the plain door's (sfx/Doors/Plain), and its chat line names it (\"opens the rusty metal door\"). openSound, closeSound: this door's own sounds (as its right-click menu), a sound id or folder from kraken_sound's library (sfx/... or oneshots/...), played over its kind's; \"\" goes back to its kind's.",
    inputSchema: object({ id: string("Door (wall) id"), state: { type: "string", enum: ["open", "closed", "locked"] }, found: { type: "boolean" }, kind: { type: "string", enum: ["", ...DOOR_KIND_NAMES] }, openSound: string("This door's own opening sound (a library sound id or folder), \"\" for its kind's"), closeSound: string("This door's own closing sound, \"\" for its kind's"), as: string("Who opens or closes it, for the chat line") }, ["id"]),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      if (args.openSound !== undefined || args.closeSound !== undefined) {
        const set = map.setDoorSounds(args.id, { open: args.openSound, close: args.closeSound }, seat);
        if (args.kind === undefined && args.found === undefined && !args.state) return out(set);
      }
      if (args.kind !== undefined) {
        const set = map.setDoorKind(args.id, args.kind, seat);
        if (args.found === undefined && !args.state) return out(set);
      }
      if (args.found !== undefined) return out(map.setFound(args.id, args.found, seat));
      if (!args.state) throw new Error("state (open, closed, locked), found or kind.");
      const wanted = { closed: 0, open: 1, locked: 2 }[args.state];
      if (wanted === undefined) throw new Error(`state is open, closed or locked, not "${args.state}".`);
      const state = map.setDoor(args.id, wanted, seat, args.as ?? "");
      return out({ id: args.id, state });
    },
  },
  {
    name: "kraken_line_of_sight",
    description:
      "Turn line of sight on or off for the scene (on by default: the map stays black for players until the GM places their token, players see only what their tokens see, and walls stop their tokens; set revealAll: true or on: false to reveal the whole map to players at once), lock or unlock player token movement, and report what a player sees now: the tokens and doors shown to them, and how much of the scene they have explored (fog of war: what they have seen stays dimly shown; the host keeps it per player and scene, saved with the campaign). resetExplored: forget what a player has explored of this scene (their name), or everyone (\"*\"), as the Scene settings' Reset explored.",
    inputSchema: object({ on: { type: "boolean" }, revealAll: { type: "boolean", description: "Reveal whole map to players at once (true = sight off, false = sight on)" }, lockMovement: { type: "boolean", description: "Stop players moving their tokens (FG's token lock)" }, player: string("Player name to look through"), resetExplored: string("A player's name, or * for everyone") }),
    run(args, ctx) {
      const agent = needTable(ctx);
      if (args.revealAll !== undefined) agent.map.setSight(!args.revealAll);
      if (args.on !== undefined) agent.map.setSight(args.on);
      if (args.lockMovement !== undefined) agent.map.setLocked(args.lockMovement);
      if (args.resetExplored) agent.map.resetExplored(args.resetExplored === "*" ? "" : args.resetExplored, agent.seat);
      const view = args.player ? agent.viewFor(args.player) : null;
      if (view) view.dark = view.darkness;
      return out({
        sight: agent.map.sightOn(),
        revealedAll: !agent.map.sightOn(),
        lockMovement: agent.map.lockedNow(),
        ...(view ? { player: args.player, sees: view.tokens.map((token) => token.name), doors: view.doors.map((door) => door.id), limited: Boolean(view.vision), explored: agent.map.exploredFor(args.player).length } : {}),
        exploredBy: Object.fromEntries(agent.map.exploredPlayers().map((name) => [name, agent.map.exploredFor(name).length])),
      });
    },
  },
  {
    name: "kraken_effects",
    description:
      "The Effects list (the sidebar's Effects window, FG's Effects window): list (the game's conditions, buffs, lights with their burn time, and the GM's own effects); on {to} (the effects on a creature); apply {to, preset (a list id: prone, asleep, poisoned, bless, torch, lantern, light-spell, flashlight, darkness (3.5E: darkness-20), deeper-darkness as the game lists them..., or custom:<record id>) or effect {label: 'Name; ATK: 1; AC: -2; LIGHT: 20/40 #ff9e3d flicker', or 'Darkness; DARK: 15' (magical darkness in feet round the creature, moving with its token; only truesight, Devil's Sight and blindsight see into it), duration (rounds), icon, gmOnly}, duration, gmOnly}: as dropping it on a token, a tracker row, a sheet or a party row; remove {to, effectId}; update {to, effectId, patch {label, duration, gmOnly, paused}}; snuff / relight {to, effectId} (a light put out keeps its time); save {effect {id?, label, kind condition|buff|debuff|light, icon, text, duration, burn (minutes), gmOnly}} the GM's own; delete {id}. to: {tokenId} | {entryId} | {recordId}. A creature on the tracker keeps the effect on its entry (rounds count down by initiative); a token out of the fight keeps it on the token; game time passing (kraken_calendar advance) burns lights and spells down.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "on", "apply", "remove", "update", "snuff", "relight", "save", "delete"] },
      to: { type: "object", properties: { tokenId: { type: "string" }, entryId: { type: "string" }, recordId: { type: "string" } }, description: "Whom: a token, a tracker entry or a character record" },
      preset: string("apply: an Effects list id"),
      effect: { type: "object", description: "apply: {label, duration, icon, gmOnly}; save: {id?, label, kind, icon, text, duration, burn, gmOnly}" },
      duration: number("apply: rounds (instead of the preset's)"),
      gmOnly: { type: "boolean", description: "apply: only the GM sees it" },
      effectId: string("remove / update / snuff / relight: the effect's id"),
      patch: { type: "object", description: "update: {label, duration, gmOnly, paused}" },
      id: string("delete: the GM's effect record id"),
    }),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const api = agent.effects;
      await api.ready;
      const action = args.action ?? "list";
      if (action === "list") return out({ effects: api.list(agent.seat) });
      if (action === "on") return out({ effects: api.on(args.to, agent.seat) });
      if (action === "apply") return out(api.apply({ to: args.to, preset: args.preset, effect: args.effect, duration: args.duration, gmOnly: args.gmOnly }, agent.seat));
      if (action === "remove") return out(api.remove({ to: args.to, effectId: args.effectId }, agent.seat));
      if (action === "update") return out(api.update({ to: args.to, effectId: args.effectId, patch: args.patch ?? {} }, agent.seat));
      if (action === "snuff" || action === "relight") return out(api.update({ to: args.to, effectId: args.effectId, patch: { paused: action === "snuff" } }, agent.seat));
      if (action === "save") return out({ saved: api.save(args.effect ?? {}, agent.seat) });
      if (action === "delete") return out({ deleted: api.delete(String(args.id ?? ""), agent.seat) });
      throw new Error("Which action?");
    },
  },
  {
    name: "kraken_template",
    description:
      "Area templates on the map (the map toolbar's Area template tool; a spell's own come from kraken_combat cast with template): list; place {template: {shape: circle|cone|line|square, x, y (world pixels: a circle's centre, a cone's or line's point, a square's centre), size (feet: radius, length or side), width (feet, a line's), angle (degrees clockwise from east: where a cone or line points)}, target: true makes every creature inside the targets of id (default: whose turn it is)}; move {id, patch}; remove {id}; clear (every template on the map). Everyone sees them, in the placer's colour; returns the templates and, with target, who is inside.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "place", "move", "remove", "clear"] },
      template: { type: "object", description: "place: {shape, x, y, size, width?, angle?, label?}" },
      target: { type: "boolean", description: "place: the creatures inside become the targets of id (or whose turn it is)" },
      id: string("move/remove: the template's id; place with target: the tracker entry that targets"),
      patch: { type: "object", description: "move: {x, y, angle, size}" },
    }),
    run(args, ctx) {
      const agent = needTable(ctx);
      const { combat, seat } = agent;
      const map = agent.tableMap ?? agent.map;
      const action = args.action ?? "list";
      if (action === "place") {
        // Whose targets, found before anything is placed (a refusal leaves no template behind).
        const entries = combat.entries();
        const source = args.target ? entries.find((entry) => entry.id === (args.id ?? combat.active())) : null;
        if (args.target && !source) throw new Error("Whose targets? Give id (a tracker entry) or start combat.");
        const template = map.placeTemplate({ ...(args.template ?? {}), turn: false }, seat);
        let inside = [];
        if (args.target && source) {
          inside = map.tokensInTemplate(template).map((token) => entries.find((entry) => entry.tokenId === token.id) ?? entries.find((entry) => token.recordId && entry.recordId === token.recordId)).filter((entry) => entry && entry.id !== source.id && combat.health(entry).status !== "Dead");
          combat.targetIds(source.id, inside.map((entry) => entry.id), seat);
        }
        return out({ template, inside: inside.map((entry) => entry.name), templates: map.templates() });
      }
      if (action === "move") map.moveTemplate(String(args.id ?? ""), args.patch ?? {}, seat);
      else if (action === "remove") map.removeTemplate(String(args.id ?? ""), seat);
      else if (action === "clear") map.clearTemplates(seat);
      return out({ templates: map.templates() });
    },
  },
  {
    name: "kraken_ping",
    description: "Ping a square on the map, as the GM clicking to point something out: everyone at the table sees it flash there.",
    inputSchema: object(
      {
        col: number("Square across, from the left"),
        row: number("Square down, from the top"),
        pull: { type: "boolean", description: "Also pull every player's map there (the GM's Shift+ping, or Pull players to my view): their maps glide to that square (a player mid-drag is told instead)" },
        squares: number("With pull: how many squares across the players see (default 12)"),
      },
      ["col", "row"],
    ),
    run(args, ctx) {
      const table = needTable(ctx);
      const at = table.ping(Number(args.col), Number(args.row));
      if (!args.pull) return out({ pinged: { col: args.col, row: args.row }, x: at.x, y: at.y });
      const square = table.square(Number(args.col), Number(args.row));
      const across = Math.max(1, Number(args.squares) || 12) * (square?.size || 100);
      return out({ pinged: { col: args.col, row: args.row }, x: at.x, y: at.y, ...table.pullView({ x: at.x, y: at.y, width: across, height: across * 0.6 }) });
    },
  },
  {
    name: "kraken_map_sound",
    description:
      "Sounds placed on the map (Foundry's ambient sounds; the map's Scene settings, Sounds on this map): a sound from the library (kraken_sound list: its id) loops at a point; each player hears it while one of their tokens is within its radius (feet), louder nearer, quieter and muffled through walls that stop sound (an open door lets it through). Each player's browser plays it; the GM hears them in the player vision preview. action list (default; player: what that player hears now); add (sound, x, y in scene pixels or col/row, radius, volume 0..1, name); update (id and any of those, on); remove (id).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "add", "update", "remove"] },
      id: string("A placed sound's id"),
      sound: string("The library sound's id"),
      name: string("Its name"),
      x: number("Scene pixels across"),
      y: number("Scene pixels down"),
      col: number("Square across"),
      row: number("Square down"),
      radius: number("How far it carries, feet (default 30)"),
      volume: number("0..1 (default 0.8)"),
      on: { type: "boolean" },
      player: string("list: what this player hears now"),
    }),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      const { action = "list", id, col, row, player, ...rest } = args;
      if (Number.isFinite(col) && Number.isFinite(row)) Object.assign(rest, map.squareCenter(col, row, 1));
      if (action === "list") return out(player ? map.soundsFor(player) : map.mapSounds());
      if (action === "add") {
        if (!ctx.table().agent.sounds()?.pick?.(rest.sound)) throw new Error(`No sound "${rest.sound}" in the library (kraken_sound list).`);
        return out(map.addMapSound(rest, seat));
      }
      if (action === "update") return out(map.updateMapSound(String(id ?? ""), rest, seat));
      map.removeMapSound(String(id ?? ""), seat);
      return out({ removed: id });
    },
  },
  {
    name: "kraken_region",
    description:
      "Regions of the map (Map Studio's Traps & regions, a bundle's Foundry regions), played at the table: trap and pit (a player's token that steps in stops on its first square and is held there, only that token, the others go on; the GM is told its name and note in a line only the GM sees; a trap's trap {damage (dice), damageType, save {attribute, dc}, half, effect {label, duration}, auto roll|apply} says what it does and how much the table does by itself), difficult (moving through costs more: cost 2 makes each square count double on the ruler), teleport (whoever steps in goes to its destination: to = another region's name, or {x, y} in scene pixels, or {sceneId, x, y} on a scene the table has opened). Players are never sent traps, pits, teleports or notes, but a trap or pit the GM reveals (revealed true): its outline alone. action list (default); add (kind, name, note, points [x, y, ...] in scene pixels or rect {col, row, cols, rows} in squares (on the grid as set: its offset, a cell's own height when not square; not on a hex grid), cost, to, trap); update (id and any of those, on false to switch it off, revealed true or false); remove (id); held (the tokens traps hold, with the save and damage rolled so far); save, damage, roll (both), apply (rolls what is left, applies the damage through the tracker, half or none on a save, the effect on a failed save, and lets the token go), release (tokenId: let it go as it is).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "add", "update", "remove", "trigger", "held", "save", "damage", "roll", "apply", "release"] },
      id: string("Region id"),
      tokenId: string("save, damage, roll, apply, release: the token a trap holds"),
      tokenIds: { type: "array", items: { type: "string" }, description: "trigger: optional explicit token ids to teleport" },
      revealed: { type: "boolean", description: "update: a trap or pit shown to the players (its outline only)" },
      trap: { type: "object", description: "A trap's or pit's: {damage: \"2d6\", damageType, save: {attribute, dc}, half, effect: {label, duration}, auto: \"roll\" | \"apply\"}" },
      teleport: { type: "object", description: "Teleport options: {scope: \"single\"|\"region\"|\"nearby\", radius, trigger: \"enter\"|\"door-close\"|\"manual\", rotate: 0|90|180|270, preserveRelative, silent, syncDoors, clearFog}" },
      kind: { type: "string", enum: ["trap", "pit", "difficult", "teleport"] },
      name: string("Its name"),
      note: string("The GM's note: what happens"),
      points: { type: "array", items: { type: "number" }, description: "Corners x, y, x, y ... in scene pixels" },
      rect: { type: "object", properties: { col: { type: "number" }, row: { type: "number" }, cols: { type: "number" }, rows: { type: "number" } }, description: "A box of squares" },
      cost: number("Difficult terrain: what a square costs (1 to 5, default 2)"),
      to: { description: "Teleport: a region's name, {x, y}, or {sceneId, x, y}" },
      on: { type: "boolean" },
    }),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      const { action = "list", id, rect, ...rest } = args;
      if (rect) {
        // Its squares on the grid as the GM set it: from the corner of its first square to the far corner of its last.
        const { x: x0, y: y0 } = cornerOf(map, Number(rect.col), Number(rect.row));
        const { x: x1, y: y1 } = cornerOf(map, Number(rect.col) + Number(rect.cols || 1), Number(rect.row) + Number(rect.rows || 1));
        rest.points = [x0, y0, x1, y0, x1, y1, x0, y1];
      }
      if (action === "list") return out(map.regions());
      if (action === "held") return out(map.tokens().filter((token) => token.held).map((token) => ({ tokenId: token.id, name: token.name, held: token.held, region: map.regions().find((region) => region.id === token.held.region) ?? null })));
      if (["save", "damage", "roll", "apply", "release"].includes(action)) return needTable(ctx).resolveTrap(args.tokenId, action).then(out);
      if (action === "add") return out(map.addRegion(rest, seat));
      if (action === "update") return out(map.updateRegion(String(id ?? ""), rest, seat));
      if (action === "trigger") return out(map.triggerTeleport(String(id ?? ""), seat, { tokenIds: Array.isArray(args.tokenIds) ? args.tokenIds : null }));
      map.removeRegion(String(id ?? ""), seat);
      return out({ removed: id });
    },
  },
  {
    name: "kraken_ruler",
    description:
      "Measure on the map, as a right-drag does (FG's pointer, Foundry's ruler): from the first square through each waypoint to the last, leg by leg and in all, by the table's diagonal rule (the scene's own, else the campaign's: 1 every square one, 1.5 the 5-10-5 count carried across the legs, raw a straight line; kraken_scene_settings diagonal, kraken_table_options diagonal). Difficult terrain regions count their cost. show: everyone at the table sees the ruler for a few seconds, in the measurer's colour, as a person's ruler is shown to every seat as they measure.",
    inputSchema: object({ squares: { type: "array", items: { type: "object", properties: { col: { type: "number" }, row: { type: "number" } } }, description: "The squares, in order: start, waypoints, end" }, show: { type: "boolean" }, seconds: number("How long it is shown (default 3)") }, ["squares"]),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const map = agent.map;
      const list = Array.isArray(args.squares) ? args.squares.slice(0, 32) : [];
      if (list.length < 2) throw new Error("Give two squares or more.");
      const points = list.flatMap((square) => {
        const at = map.squareCenter(Number(square.col), Number(square.row), 1);
        return [at.x, at.y];
      });
      const measured = map.measure(points);
      if (args.show) {
        agent.ruler(points);
        setTimeout(() => {
          try {
            agent.ruler([]);
          } catch {
            /* the table closed */
          }
        }, Math.min(30, Math.max(0.5, Number(args.seconds) || 3)) * 1000);
      }
      return out({ ...measured, units: map.scene()?.grid?.units ?? "ft", diagonal: map.diagonalNow() });
    },
  },
  {
    name: "kraken_open_adventure",
    description: "Open a map on the table, as the GM's Open map button: a prepared map bundle (an adventure .zip on this computer, with scenes, walls, lights and tokens), or a Universal VTT map (.dd2vtt from Dungeondraft, .df2vtt, .uvtt: one scene with its picture, grid, walls, doors and lights), or a bare picture (.png, .jpg, .webp, .gif: one scene with a 100 px square grid and nothing on it, built up with kraken_scene_settings grid, kraken_wall, kraken_light, kraken_label, kraken_tile...; the same picture opened again keeps what was made for it). It is saved with the campaign; kraken_scenes lists and switches its scenes.",
    inputSchema: object({ path: string("Full path of the .zip, picture or Universal VTT map, or a folder of map bundles (.zip: one adventure of them all)") }, ["path"]),
    async run(args, ctx) {
      needTable(ctx);
      const fs = require("fs");
      const file = String(args.path ?? "");
      // A folder of map bundles (a purchased set's floors, each its own .zip): one adventure of them all.
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
        const pathModule = require("path");
        const zips = fs.readdirSync(file).filter((name) => /\.zip$/i.test(name));
        if (zips.length === 0) throw new Error("No map bundles (.zip) in that folder.");
        const { zipSync } = require("fflate");
        const bytes = zipSync(Object.fromEntries(zips.map((name) => [name, new Uint8Array(fs.readFileSync(pathModule.join(file, name)))])), { level: 0 });
        return out(await ctx.ui({ kind: "open-adventure", name: `${pathModule.basename(file)}.zip`, bytes }, 120000));
      }
      if (!/\.(zip|png|jpe?g|webp|gif|dd2vtt|df2vtt|uvtt)$/i.test(file) || !fs.existsSync(file)) throw new Error("No .zip, picture, Universal VTT map or folder of map bundles at that path.");
      return out(await ctx.ui({ kind: "open-adventure", name: require("path").basename(file), bytes: new Uint8Array(fs.readFileSync(file)) }, 60000));
    },
  },
  {
    name: "kraken_image",
    description:
      "FG's image window (the GM's): any picture of a book opened to edit, the same master wherever it is opened (its walls, doors, lights, paint and effects are kept by its id in the campaign; kraken_wall, kraken_light, kraken_draw and the other map tools work on it while it is open). The players do not see it until it is put in play. action open (book: the book's name or id; name: the picture's name as the Images list (kraken_library action list kind image) shows it, or file: its picture file in the book); play (put it on the table: the players see it); test (on: a play test, a test token on it and the GM's view a player's: walls, doors and light as a player meets them; off ends it); make (Assets' Make it a map: book and file, a picture of an active book or art pack, record or not (kraken_books contents lists its assets); it joins Campaign > Images and opens to edit); preview (on: the player vision preview, the GM's view as the players see it, their tokens' sight, the light and the dark; off ends it); close (back to the table's map); studio (open the open image in Map Studio, Kraken's map maker: art, walls, doors, lights, weather; its Save to Kraken writes them into the image).",
    inputSchema: object({ action: { type: "string", enum: ["open", "make", "play", "test", "preview", "close", "studio"] }, book: string("open: the book's name or id"), name: string("open: the picture's name"), file: string("open: the picture's file in the book (with own: the file in the campaign's Maps folder)"), own: { type: "boolean", description: "open: one of the campaign's own maps (a picture of the GM's made a map in Map Studio: Campaign > Images lists it), by file" }, on: { type: "boolean" } }, ["action"]),
    async run(args, ctx) {
      needTable(ctx);
      return out(await ctx.ui({ kind: "image", action: args.action, book: args.book, name: args.name, file: args.file, own: args.own, on: args.on }, 60000));
    },
  },
  {
    name: "kraken_studio",
    description:
      "Map Studio's asset packs (the GM's Settings > Map Studio art): which folders it reads. action settings: read them; with dungeondraftFolders and/or packFolders (lists of folder paths on the GM's computer), set them and read the art again. dungeondraftFolders: folders of Dungeondraft packs (.dungeondraft_pack); packFolders: folders of art packs (.mod) beyond Fantasy Grounds' modules folder (which is read anyway). Nothing is assumed: a GM with none has none. found says which folders exist. foundryDataFolder (Settings > Table & Tools > Foundry VTT data folder): Foundry VTT's Data folder (or its user data folder holding Data), where Maelstrom finds the GM's Foundry modules to make packs of; \"\" goes back to finding it (Foundry's own data path setting in its Config/options.json, else Foundry's default place). foundry says the folder in use and from (settings, foundry or default).",
    inputSchema: object({ action: { type: "string", enum: ["settings"] }, dungeondraftFolders: { type: "array", items: { type: "string" } }, packFolders: { type: "array", items: { type: "string" } }, foundryDataFolder: string("Foundry VTT's data folder; empty to find it again") }, ["action"]),
    async run(args, ctx) {
      if (!ctx.studio) throw new Error("Map Studio runs in the Kraken app.");
      const keys = ["dungeondraftFolders", "packFolders", "foundryDataFolder"].filter((key) => args[key] !== undefined);
      const change = keys.length ? Object.fromEntries(keys.map((key) => [key, args[key]])) : null;
      return out(await ctx.studio.settings(change));
    },
  },
];

module.exports = { TOOLS };
