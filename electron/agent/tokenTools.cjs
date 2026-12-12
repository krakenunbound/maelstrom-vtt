const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_map",
    description:
      "The scene on the table: its grid, whether line of sight is on, every token (id, name, square col/row, size in squares, owner, faction, hidden, health) and every door (id, state 0 closed / 1 open / 2 locked, secret). Squares count from the top-left of the map, col across and row down. share: true shares the map with the players, as the GM's Share button (FG's Share): it opens on every player's screen, even where a player closed it; share: false stops sharing it (the players are sent no map until it is shared again).",
    inputSchema: object({ share: { type: "boolean" }, to: { type: "array", items: { type: "string" }, description: "With share true: only these players see the map (FG's share with chosen players); none: everyone" } }),
    run(args, ctx) {
      const table = needTable(ctx);
      const { map } = table;
      // share true: the players see it (opened on their screens); false: they are sent no map (FG's Share off).
      if (args?.share !== undefined) return out(table.shareMap(Boolean(args.share), Array.isArray(args.to) ? args.to : []));
      const scene = map.scene();
      if (!scene) return out({ scene: null });
      const view = map.viewFor({ role: "dm", name: "Agent" }, "");
      return out({
        scene: { id: scene.id, name: scene.name, grid: scene.grid, cols: Math.round(scene.width / scene.grid.size), rows: Math.round(scene.height / scene.grid.size), walls: scene.walls.length, adventureLights: scene.lights.length },
        lights: map.lights().length,
        sight: view.sight,
        tokens: view.tokens.map((token) => ({ ...token, ...map.squareOf(token), color: undefined, mine: undefined })),
        doors: view.doors.map(({ id, group, state, secret }) => ({ id, group, state, secret })),
      });
    },
  },
  {
    name: "kraken_token_place",
    description:
      "Put a token on the scene: a character or NPC record (recordId), or a plain token by name. A character gets one token per scene (placing it again returns the one there). col/row is its top-left square; without them it goes near the middle, on the nearest free square.",
    inputSchema: object({
      recordId: string("Record id (character or npc)"),
      name: string("Name, for a token with no record"),
      col: number("Square across, from 0"),
      row: number("Square down, from 0"),
      squares: number("Size in squares (default from the record's space, else 1)"),
      width: number("Width in squares, with height, for a token that is not square (a cart 2 x 1, a long serpent 4 x 1); col/row is still its top-left square"),
      height: number("Height in squares, with width"),
      art: string("Its picture: an art library id (kraken_art lists them)"),
      randomArt: string("A folder of the art library (tokens/Goblins) or a wildcard (tokens/Goblins/goblin-*.webp): its picture is one of them at random. Without art or randomArt, an NPC's token picks from its record's folder when it has one (kraken_token_update randomArt + forRecord)"),
      faction: { type: "string", enum: ["friend", "neutral", "foe", "none"] },
      hidden: { type: "boolean", description: "Hidden from players" },
    }),
    run(args, ctx) {
      const agent = needTable(ctx);
      const token = agent.map.place(args, agent.seat);
      return out({ ...token, ...agent.map.squareOf(token) });
    },
  },
  {
    name: "kraken_token_move",
    description:
      "Move a token to a square (col/row, its top-left square), or several together (a group dragged as one, as Foundry's multi-select): ids and dcol/drow, the squares across and down each moves. asPlayer: move them the way their owner would, stopped by walls and closed doors when line of sight is on, and springing traps (a player's token stops on a trap's first square and the trap holds it until the GM lets it go: kraken_region held, apply, release) and teleports; the answer says whether a wall stopped one. undo: true takes the token's (id) last move back, as Ctrl+Z or the token menu's Undo move (the GM any token's; a player only their own last move); path: true reads its moves (this turn's path on the combat tracker: it starts again when its turn begins). While movement is locked, players' moves wait as requests (FG's TokenMoveManager, the GM's approval strip on the map): requests: true lists them; approve: a token id, or all, with accept true (move it as its player would) or false (cancel).",
    inputSchema: object({ id: string("Token id"), col: number("Square across"), row: number("Square down"), route: { type: "boolean", description: "Only show the walk a move to (col, row) would take: square centres round the walls and closed doors (as the drag shows it and the move walks it), routed, its length" }, via: { type: "array", items: { type: "object", properties: { col: { type: "number" }, row: { type: "number" } } }, description: "Waypoints: squares (col, row) the token goes through, in turn, before its last square (each leg stopped by walls and traps)" }, ids: { type: "array", items: { type: "string" }, description: "Several tokens moved together" }, dcol: number("Squares across each moves (with ids)"), drow: number("Squares down each moves (with ids)"), asPlayer: { type: "boolean" }, undo: { type: "boolean", description: "Undo the token's last move" }, path: { type: "boolean", description: "Read the token's moves" }, requests: { type: "boolean", description: "List the moves waiting for the GM" }, approve: string("A token id, or all: its waiting move"), accept: { type: "boolean", description: "With approve: true moves it, false cancels" } }),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      if (args.requests) return out(map.moveRequests());
      // The walk a move to (col, row) would take, square by square round the walls (the drag's preview), and its length.
      if (args.route) {
        const token = map.tokens().find((item) => item.id === String(args.id ?? ""));
        if (!token) throw new Error(`No token ${args.id}.`);
        const target = map.squareCenter(Number(args.col), Number(args.row), token);
        const walk = map.routeOf(token.id, target, seat);
        return out({ ...walk, ...map.measure(walk.points.flatMap((point) => [point.x, point.y])) });
      }
      if (args.approve) return out(map.approveMoves(args.approve === "all" ? "all" : [args.approve], args.accept !== false, seat));
      if (args.undo) {
        const done = map.undoMove(String(args.id ?? ""), seat);
        return out({ id: done.token.id, ...map.squareOf(done.token), undone: true, left: done.undone - 1 });
      }
      if (args.path) return out({ id: args.id, moves: map.path(String(args.id ?? "")).map((move) => ({ from: move.from, to: move.to, by: move.by })), ...map.measure(map.path(String(args.id ?? "")).flatMap((move, index) => (index === 0 ? [move.from.x, move.from.y, move.to.x, move.to.y] : [move.to.x, move.to.y]))) });
      if (Array.isArray(args.ids)) {
        const step = map.squareSize();
        const moves = args.ids.map((id) => {
          const token = map.tokens().find((item) => item.id === id);
          if (!token) throw new Error(`No token ${id}.`);
          return { id, x: token.x + (args.dcol ?? 0) * step, y: token.y + (args.drow ?? 0) * step };
        });
        // As their players: each token moved as its owner would (traps, teleports, the movement lock), one at a time.
        if (args.asPlayer) {
          return out(
            moves.map((move) => {
              const token = map.tokens().find((item) => item.id === move.id);
              const done = map.move(move.id, { x: move.x, y: move.y }, token?.owner ? { role: "player", name: token.owner } : seat, { collide: map.sightOn() });
              return { id: done.token.id, ...map.squareOf(done.token), blocked: done.blocked, ...(done.requested ? { requested: true } : {}), ...(done.sprang ? { sprang: done.sprang.name } : {}) };
            }),
          );
        }
        const moved = map.moveMany(moves, seat, { collide: false });
        return out(moved.map((item) => ({ id: item.token.id, ...map.squareOf(item.token), blocked: item.blocked })));
      }
      if (args.id === undefined || args.col === undefined || args.row === undefined) throw new Error("Give id, col and row (or ids with dcol and drow).");
      const token = map.tokens().find((item) => item.id === args.id);
      if (!token) throw new Error(`No token ${args.id}.`);
      const to = map.squareCenter(args.col, args.row, token);
      const token2 = map.tokens().find((item) => item.id === args.id);
      const mover = args.asPlayer && token2?.owner ? { role: "player", name: token2.owner } : seat;
      // Waypoints (a drag's, Space): through each square in turn, leg by leg.
      const via = Array.isArray(args.via) ? args.via.slice(0, 30).map((square) => map.squareCenter(Number(square?.col), Number(square?.row), token)) : [];
      const moved = via.length ? map.moveVia(args.id, [...via, to], mover, { collide: args.asPlayer ? map.sightOn() : false }) : map.move(args.id, to, mover, { collide: args.asPlayer ? map.sightOn() : false });
      return out({ id: moved.token.id, ...map.squareOf(moved.token), blocked: moved.blocked, ...(moved.requested ? { requested: true } : {}), ...(moved.sprang ? { sprang: moved.sprang.name } : {}) });
    },
  },
  {
    name: "kraken_token_hud",
    description: "A token's ring in the GM's Kraken, as a right-click on it: icon buttons round the token (left: elevation, light, hide, the gear for every option; right: combat, target, effects, its sheet; under it, in a fight, a box that takes -7 as damage and +7 as healing). token: its id or name on the map shown; full: the whole menu (the ring's gear); close: put it away. Each button's change is also kraken_token_update / kraken_combat.",
    inputSchema: object({ token: string("The token's id or name"), full: { type: "boolean", description: "The whole token menu, as the ring's gear" }, close: { type: "boolean", description: "Put the ring or menu away" } }),
    async run(args, ctx) {
      if (!args.close && !args.token) throw new Error("Which token? (token: its id or name)");
      return out(await ctx.ui({ kind: "token-hud", ...(args.token ? { token: String(args.token) } : {}), ...(args.full ? { full: true } : {}), ...(args.close ? { close: true } : {}) }));
    },
  },
  {
    name: "kraken_token_update",
    description:
      "Change a token: name, hidden from players, size in squares (or width and height: a cart 2 x 1), its picture (art, or randomArt: one at random from a folder), faction, owner (player name), facing (degrees clockwise from up, as FG's token orientation; null: not turned), a carried light (a preset: candle, lamp, torch, lantern, light, a game light profile name such as Torch, none; or {bright, dim, color} in feet), and its sight in the dark in feet (vision; null goes back to the character's senses); unidentified, the name players see instead of its real one; elevation in feet (a badge on the token, and height counts when measuring to it; a player may change their own token's); senses, its own senses line over its character's (darkvision, blindsight, tremorsense, truesight, Devil's Sight); darkness, magical darkness it carries (the Darkness spell on it or what it holds: true for the game's Darkness, a number for that many feet, 0 or null to end it; it is the Darkness effect, as kraken_effects apply preset darkness, and moves with the token). A light its character has equipped (a torch in hand, a lantern with oil, an item whose light is a preset id or a LIGHT: label) shines from the token by itself.",
    inputSchema: object({
      id: string("Token id"),
      light: { description: "Preset name, or {bright, dim, color} in feet, or none" },
      vision: { type: ["number", "null"], description: "Sight in the dark, feet" },
      name: string("Name"),
      hidden: { type: "boolean" },
      squares: number("Size in squares (square again)"),
      width: number("Width in squares (with height: a token that is not square, as a cart 2 x 1; equal to height: square). Its top-left square stays"),
      height: number("Height in squares"),
      art: string("Its own picture: an art library id (\"\": its record's again)"),
      randomArt: string("A folder of the art library (tokens/Goblins) or a wildcard (tokens/Goblins/goblin-*.webp): its picture is picked again at random from them; with forRecord, every token of its NPC placed from now on picks its own from them too (\"\" turns that off)"),
      faction: { type: "string", enum: ["friend", "neutral", "foe", "none"] },
      owner: string("Player who may move it"),
      facing: { type: ["number", "null"], description: "Degrees clockwise from up" },
      unidentified: string("The name players see instead of its real one until it is known (FG's unidentified name; \"\" for its own)"),
      elevation: number("How high it is, in the scene's units (feet): flying, on a ledge; negative below"),
      senses: string("Its own senses line, over its character's: Darkvision 60 ft, Blindsight 10 ft, Tremorsense 30 ft, Truesight 120 ft, Devil's Sight (\"\": the record's)"),
      noSight: { type: "boolean", description: "true: it gives its owner no sight on a line-of-sight scene (a mount, a statue the player moves); false: it sees again" },
      sightAngle: number("Its sight as a cone this many degrees wide (10-360) centred on its facing; 360: all round"),
      artScale: { type: ["number", "null"], description: "Its picture's scale (0.2-4; 1 or null: fills its disc): larger draws it over the ring, unclipped (animated top-down tokens: about 2 to 2.5)" },
      forRecord: { type: "boolean", description: "With artScale: every token of its record at that scale too (the record's tokenScale); with randomArt: its record's tokens placed later pick their picture from that folder (the record's tokenRandom)" },
      darkness: { type: ["boolean", "number", "null"], description: "Magical darkness it carries: true (the game's Darkness effect), feet, or 0/null to end it" },
    }, ["id"]),
    async run(args, ctx) {
      const agent = needTable(ctx);
      const { map, seat } = agent;
      const { id, darkness, ...patch } = args;
      const result = Object.keys(patch).length || darkness === undefined ? map.update(id, patch, seat) : null;
      if (darkness === undefined) return out(result);
      // The Darkness effect (shared/actions/effects.mjs DARK:), put on or taken off as kraken_effects does.
      await agent.effects.ready;
      const to = { tokenId: id };
      // true: this game's own Darkness (the first darkness in its Effects list), else 15 feet.
      const own = darkness === true ? agent.effects.list(seat).find((item) => /(^|;)\s*DARK\s*:/i.test(item.label)) : null;
      for (const effect of agent.effects.on(to, seat)) if (/(^|;)\s*DARK\s*:/i.test(effect.label)) agent.effects.remove({ to, effectId: effect.id }, seat);
      const feet = darkness === true ? 15 : Number(darkness) || 0;
      const put = own ? agent.effects.apply({ to, preset: own.id }, seat) : feet > 0 ? agent.effects.apply({ to, effect: { label: `Darkness; DARK: ${Math.min(1000, feet)}`, icon: "blind" } }, seat) : null;
      return out({ ...(result ? { token: result } : {}), darkness: put?.effect ?? null });
    },
  },
];

module.exports = { TOOLS };
