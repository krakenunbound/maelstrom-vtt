const { out, needTable, cornerOf, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_light",
    description:
      "Lights on the scene and active torch timers. action list; place (x, y in scene pixels or col/row, bright and dim in feet, color, or a preset: candle, lamp, torch, lantern, light; angle 1-360 and rotation 0-359 degrees for a beam (FG's lantern bullseye: 60); animation none, flicker, pulse, flash or torch, and speed 0..1; darkness true: magical darkness instead of light (the Darkness spell: nothing in its dim radius is lit or seen by darkvision; only truesight, Devil's Sight and blindsight see in it)); update (id and any of those, on, hidden); remove (id); torches (list active torch timers); relight (id: torch clock key); snuff (id: torch clock key).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "place", "update", "remove", "torches", "relight", "snuff"] },
      id: string("Light id (or torch clock key for relight/snuff)"),
      x: number("Scene pixels across"),
      y: number("Scene pixels down"),
      col: number("Square across"),
      row: number("Square down"),
      bright: number("Bright radius, feet"),
      dim: number("Dim radius, feet"),
      color: string("CSS colour"),
      preset: string("candle, lamp, torch, lantern, light"),
      on: { type: "boolean" },
      hidden: { type: "boolean" },
      angle: number("Degrees of the beam (360: all round)"),
      rotation: number("Degrees the beam points (0: east, 90: south)"),
      animation: { type: "string", enum: ["none", "flicker", "pulse", "flash", "torch"] },
      speed: number("Animation speed 0..1"),
      darkness: { type: "boolean", description: "Magical darkness instead of light" },
    }, ["action"]),
    run(args, ctx) {
      const table = needTable(ctx);
      const { map, seat } = table;
      const { action, id, col, row, ...rest } = args;
      if (action === "torches") return out(table.torches?.() ?? []);
      if (action === "relight" || action === "snuff") return out(table.torchAction?.(id, action) ?? { ok: false });
      if (Number.isFinite(col) && Number.isFinite(row)) Object.assign(rest, map.squareCenter(col, row, 1));
      if (action === "list") return out(map.lights());
      if (action === "place") return out(map.placeLight(rest, seat));
      if (action === "update") return out(map.updateLight(id, rest, seat));
      map.removeLight(id, seat);
      return out({ removed: id });
    },
  },
  {
    name: "kraken_wall",
    description:
      "Walls on the scene (the GM's map editor: FG's line-of-sight layer with Foundry's senses). action move (ids, dx, dy: walls dragged); move_point (from {x, y}, to {x, y}, ids optional: a corner dragged, every wall end there going with it); add with group (a door drawn as a box: its sides open as one); action list (near: {x, y, r} to narrow, kind); add (points [x1, y1, x2, y2, ...] in scene pixels, or cells [[col, row], ...] for grid corners (on the grid as set: its offset, a cell's own height when not square; not on a hex grid); consecutive points make a chain; closed: true joins the last to the first; kind: wall, terrain (see into, not through), door, secret (a door players never see), toggle (the GM switches it on and off), window (see through, blocks movement; players may open it; windowStyle proximity: see through only within 2 squares, as Foundry), illusion (blocks sight only: curtains), invisible (blocks movement only), ethereal (blocks sight, not movement), shadow (blocks light only); or the senses sight, light, sound (0 none, 10 limited, 20 normal, 30 proximity, 40 distance), move (0, 20), dir (0 both, 1 left, 2 right: one way), door (0, 1, 2), ds (0 closed, 1 open, 2 locked), toggle (none, gm, players), threshold (feet), hidden (toggled off)); update (id or ids, and any field; a new kind brings its senses); remove (id or ids); split (id, x, y); clear; close_doors (every door and window shut, locks kept). Undo with kraken_map_undo.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "add", "update", "remove", "split", "move", "move_point", "clear", "close_doors"] },
      id: string("Wall id"),
      dx: number("move: scene pixels right (the walls in ids, dragged)"),
      dy: number("move: scene pixels down"),
      from: { type: "object", properties: { x: { type: "number" }, y: { type: "number" } }, description: "move_point: the corner (every wall end there, of ids or of any)" },
      to: { type: "object", properties: { x: { type: "number" }, y: { type: "number" } }, description: "move_point: where it goes" },
      group: string("add: the door these sides make (a door box opens as one)"),
      ids: { type: "array", items: { type: "string" } },
      points: { type: "array", items: { type: "number" }, description: "x1, y1, x2, y2, ... in scene pixels" },
      cells: { type: "array", items: { type: "array", items: { type: "number" } }, description: "[[col, row], ...] grid corners (the grid's offset and cell height followed; not on a hex grid), instead of points" },
      closed: { type: "boolean" },
      kind: { type: "string", enum: ["wall", "terrain", "door", "secret", "toggle", "window", "illusion", "invisible", "ethereal", "shadow"] },
      windowStyle: { type: "string", enum: ["through", "proximity"] },
      sight: number("0, 10, 20, 30, 40"),
      light: number("0, 10, 20, 30, 40"),
      sound: number("0, 10, 20, 30, 40"),
      move: number("0 or 20"),
      dir: number("0 both, 1 left, 2 right"),
      door: number("0, 1 door, 2 secret"),
      ds: number("0 closed, 1 open, 2 locked"),
      toggle: { type: "string", enum: ["none", "gm", "players"] },
      threshold: number("Feet (proximity and distance walls)"),
      hidden: { type: "boolean" },
      x: number("split: scene pixels across"),
      y: number("split: scene pixels down"),
      near: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, r: { type: "number" } } },
    }, ["action"]),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      const { action, id, ids, cells, near, windowStyle, dx: _dx, dy: _dy, from: _from, to: _to, ...rest } = args;
      const which = ids ?? (id ? [id] : []);
      if (action === "list") {
        let list = map.walls();
        if (args.kind) list = list.filter((wall) => wall.kind === args.kind);
        if (near) list = list.filter((wall) => Math.min(Math.hypot(wall.x1 - near.x, wall.y1 - near.y), Math.hypot(wall.x2 - near.x, wall.y2 - near.y)) <= (near.r ?? 200));
        const byKind = {};
        for (const wall of map.walls()) byKind[wall.kind] = (byKind[wall.kind] ?? 0) + 1;
        return out({ total: map.walls().length, byKind, walls: list.slice(0, 500) });
      }
      const fields = { ...rest };
      delete fields.x;
      delete fields.y;
      // Foundry's window: sight and light pass only within 2 squares.
      if (args.kind === "window" && windowStyle === "proximity") Object.assign(fields, { sight: 30, light: 30, threshold: 2 * map.units(), toggle: "none" });
      if (action === "add") {
        let points = args.points;
        // Grid corners on the grid as the GM set it (its offset, and a cell's own height when not square).
        if (cells) points = cells.flatMap(([col, row]) => Object.values(cornerOf(map, col, row)));
        const made = map.addWalls({ ...fields, points }, seat);
        return out({ added: made.length, ids: made.map((wall) => wall.id), walls: made });
      }
      if (action === "update") {
        delete fields.points;
        return out({ walls: map.updateWalls(which, fields, seat) });
      }
      if (action === "remove") {
        map.removeWalls(which, seat);
        return out({ removed: which });
      }
      if (action === "split") return out({ walls: map.splitWall(which[0], args.x, args.y, seat) });
      if (action === "move") return out({ walls: map.moveWalls(which, args.dx, args.dy, seat) });
      if (action === "move_point") return out({ walls: map.movePoint(args.from, args.to, which, seat) });
      if (action === "clear") {
        map.clearWalls(seat);
        return out({ cleared: true });
      }
      map.closeDoors(seat);
      return out({ closed: true });
    },
  },
  {
    name: "kraken_mask",
    description:
      "The GM's mask over the map (FG's Mask tab): players see black where it is on, and are sent no tokens or doors under it. action list; on (Add Global Mask); off (Remove Global Mask); reveal or hide (a shape: points [x1, y1, ...] in scene pixels, or rect {x, y, width, height}, or cells [[col, row], ...] for whole squares (on the grid as set); later shapes win; reveal turns the mask on); remove (id of a shape); clear (every shape). Undo with kraken_map_undo.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "on", "off", "reveal", "hide", "remove", "clear"] },
      points: { type: "array", items: { type: "number" } },
      rect: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } } },
      cells: { type: "array", items: { type: "array", items: { type: "number" } } },
      width: number("A brush stroke's width in scene pixels: points are then the stroke's line (FG's freehand mask)"),
      id: string("A shape's id (remove)"),
    }, ["action"]),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      if (args.action === "list") return out(map.mask());
      const shapes = [];
      if (args.points) shapes.push(args.points);
      if (args.rect) {
        const { x, y, width, height } = args.rect;
        shapes.push([x, y, x + width, y, x + width, y + height, x, y + height]);
      }
      // Whole squares on the grid as the GM set it (a cell's own height when not square).
      for (const [col, row] of args.cells ?? []) {
        const a = cornerOf(map, col, row), b = cornerOf(map, Number(col) + 1, Number(row) + 1);
        shapes.push([a.x, a.y, b.x, a.y, b.x, b.y, a.x, b.y]);
      }
      if ((args.action === "reveal" || args.action === "hide") && shapes.length === 0) throw new Error("Give points, rect or cells.");
      let mask = null;
      if (shapes.length) for (const [index, points] of shapes.entries()) mask = map.setMask({ action: args.action, points, ...(index === 0 && args.points && args.width ? { width: args.width } : {}) }, seat);
      else mask = map.setMask({ action: args.action, id: args.id }, seat);
      return out({ on: mask.on, shapes: mask.shapes.length });
    },
  },
  {
    name: "kraken_label",
    description:
      "Text on the map (FG's Text tab): labels, numbers and pins. action list; add (x, y in scene pixels or col/row; text; font Bebas Neue, Cinzel, Georgia, Signika, Arial, Courier New; size in squares (1); color; rotation; anchor; outline {width, color}; shadow {offset, blur, color}; hidden; group (a layer group, made if new); icon pin, trap, door, chest for a map pin; link {kind: record|note, id} to open a record or note from it, {kind: book, id: <book>|<page>} to open a book at a page, {kind: picture, id: <book>|<file>} to open a book picture, {kind: sound, id: a sound or folder from kraken_sound list} to play it (the GM's click: for the table, a second click stops it; a player's, on their own screen only, once the pin is public) (the map takes the same from a drag: a page, a picture, a sound; an ambience sound dropped is placed on the map instead, kraken_map_sound); a pin is the GM's alone unless public: true); number (places the group's next number, default group Numbers; never reused unless renumbered, as FG); update (id and fields); remove (id); renumber (group, start: 1). Players never get a pin that is not public, hidden text, text in a group they may not see, text under the mask, or a link to a record they may not open.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "add", "number", "update", "remove", "renumber"] },
      id: string("Text id"),
      x: number("Scene pixels across"),
      y: number("Scene pixels down"),
      col: number("Square across"),
      row: number("Square down"),
      text: string("The words"),
      font: string("Bebas Neue, Cinzel, Georgia, Signika, Arial, Courier New"),
      size: number("Squares high (1)"),
      color: string("#rrggbb"),
      rotation: number("Degrees"),
      anchor: { type: "string", enum: ["center", "top", "bottom", "left", "right"] },
      outline: { type: "object" },
      shadow: { type: "object" },
      public: { type: "boolean", description: "A pin the players see too (pins are the GM's alone by default)" },
      hidden: { type: "boolean" },
      group: string("Layer group (folder) name"),
      icon: { type: "string", enum: ["", "pin", "trap", "door", "chest"] },
      link: { type: "object" },
      start: number("renumber: the first number"),
    }, ["action"]),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      const { action, id, col, row, start, ...fields } = args;
      if (Number.isFinite(col) && Number.isFinite(row)) Object.assign(fields, map.squareCenter(col, row, 1));
      if (action === "list") return out({ labels: map.labels(), groups: map.groups() });
      if (action === "add") return out(map.addLabel(fields, seat));
      if (action === "number") return out(map.addLabel({ ...fields, numbering: true }, seat));
      if (action === "update") return out(map.updateLabel(id, fields, seat));
      if (action === "renumber") return out(map.renumber(fields.group, seat, start ?? 1));
      map.removeLabel(id, seat);
      return out({ removed: id });
    },
  },
  {
    name: "kraken_map_group",
    description: "Layer groups on the scene (FG's layer folders): everything in a group (text, image layers, paint, FX) is shown or not, seen by players or not, locked or not, all at once. action list; update (name and any of shown, players, locked, prefix for its numbers, name to rename; made if new); remove (name; its things leave the group).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "update", "remove"] },
      name: string("The group"),
      rename: string("A new name"),
      shown: { type: "boolean" },
      players: { type: "boolean" },
      locked: { type: "boolean" },
      prefix: string("Prefix for numbers (A for A1, A2...)"),
    }, ["action"]),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      if (args.action === "list") return out(map.groups());
      if (args.action === "remove") {
        map.removeGroup(args.name, seat);
        return out({ removed: args.name });
      }
      const { action: _a, name, rename, ...patch } = args;
      return out(map.updateGroup(name, { ...patch, ...(rename ? { name: rename } : {}) }, seat));
    },
  },
  {
    name: "kraken_tile",
    description:
      "Image layers on the scene (FG's image layers, Foundry's tiles): pictures placed on the map, drawn in list order (first at the bottom), each below the tokens (level below, as FG) or over them (level above: roofs and tree tops, faded on a seat's screen while one of its tokens is under). Coordinates are scene pixels from the map's top-left (the tile's top-left corner); rotation in degrees about its centre. action list (this scene's layers); library (the tile pictures there are: ids lib/...); add (src: a library id, or file: a picture on this computer to copy into the library; x, y, width, height in scene pixels, rotation, alpha 0..1, flipX, flipY, level, hidden (the GM's eyes only), locked, group, name); update (id and fields); order (id, where: up, down, top, bottom, or an index); remove (id).",
    inputSchema: object({
      action: { type: "string", enum: ["list", "library", "add", "update", "order", "remove"] },
      id: string("Image layer id"),
      src: string("A tile library picture id (lib/...)"),
      file: string("add: a picture file on this computer, copied into the tile library"),
      name: string("A name for the layer list"),
      x: number("Left, scene pixels"),
      y: number("Top, scene pixels"),
      width: number("Pixels"),
      height: number("Pixels"),
      rotation: number("Degrees"),
      alpha: number("Opacity 0..1"),
      flipX: { type: "boolean" },
      flipY: { type: "boolean" },
      level: { type: "string", enum: ["below", "above"] },
      hidden: { type: "boolean" },
      locked: { type: "boolean" },
      group: string("Layer group"),
      where: { description: "order: up, down, top, bottom, or an index", oneOf: [{ type: "string", enum: ["up", "down", "top", "bottom"] }, { type: "integer" }] },
    }, ["action"]),
    run(args, ctx) {
      const table = needTable(ctx);
      const { map, seat } = table;
      const { action, id, file, where, ...fields } = args;
      const library = table.tiles?.();
      if (action === "list") return out(map.tiles());
      if (action === "library") return out(library ? library.list() : []);
      if (action === "add") {
        if (file) {
          if (!library) throw new Error("There is no tile library here.");
          fields.src = library.addFile(String(file)).id;
        }
        return out(map.addTile(fields, seat));
      }
      if (action === "update") {
        if (file) {
          if (!library) throw new Error("There is no tile library here.");
          fields.src = library.addFile(String(file)).id;
        }
        return out(map.updateTile(id, fields, seat));
      }
      if (action === "order") return out(map.orderTile(id, where, seat));
      map.removeTile(id, seat);
      return out({ removed: id });
    },
  },
  {
    name: "kraken_fx",
    description:
      "FX layers on the scene (FG's FX tab): several at once, each rain, storm, snow, blizzard, fog, clouds, sandstorm, embers, ash, leaves or water, with FG's sliders amount, intensity, speed (0..1) and direction (degrees the wind blows toward), and a mask it fills (mode inside: only there, as water in a river) or leaves clear (outside: everywhere but there, as rain not under a roof). action list; add (type, name, amount, intensity, speed, direction, mask {use, mode, polygons: [[x1, y1, ...], ...]} or maskRect {x, y, width, height}, group, players false for the GM's eyes only); update (id and fields); remove (id); paint (id, area: one more painted area for its mask, as the FX tab's tools: {polygon: [x1, y1, ...]} a shape, {rect: {x, y, width, height}}, or {stroke: {width, points: [x1, y1, ...]}} a brush stroke; the areas add up, the mask turns on; soft: the edge's fade in map pixels); erase-area (id, area: the index of a painted area, shapes first then strokes, or \"last\"). A river or lake: type water, painted with the brush along it.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "add", "update", "remove", "paint", "erase-area", "test"] },
      id: string("FX layer id"),
      vfx: { type: "object", description: "test: Combat Map VFX preview payload ({ kind, x, y, ... })" },
      type: { type: "string", enum: ["rain", "storm", "snow", "blizzard", "fog", "clouds", "sandstorm", "embers", "ash", "leaves", "water"] },
      name: string("A name for the list"),
      amount: number("0..1"),
      intensity: number("0..1"),
      speed: number("0..1"),
      direction: number("Degrees"),
      mask: { type: "object" },
      maskRect: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } } },
      maskMode: { type: "string", enum: ["inside", "outside"] },
      area: { description: "paint: {polygon} | {rect} | {stroke: {width, points}}; erase-area: an index or \"last\"" },
      soft: number("paint: the mask's soft edge, map pixels (0..200)"),
      group: string("Layer group"),
      players: { type: "boolean" },
      shown: { type: "boolean" },
    }, ["action"]),
    run(args, ctx) {
      const { map, seat } = needTable(ctx);
      const { action, id, maskRect, maskMode, area, soft, vfx, ...fields } = args;
      if (action === "test") return out(ctx.table().agent.emitCombatVfxTest(vfx));
      if (action === "paint" || action === "erase-area") {
        const layer = map.fx().find((item) => item.id === id);
        if (!layer) throw new Error(`No effect ${id}.`);
        const polygons = [...layer.mask.polygons];
        const strokes = [...(layer.mask.strokes ?? [])];
        if (action === "paint") {
          if (area?.rect) {
            const { x, y, width, height } = area.rect;
            polygons.push([x, y, x + width, y, x + width, y + height, x, y + height]);
          } else if (Array.isArray(area?.polygon)) polygons.push(area.polygon);
          else if (area?.stroke) strokes.push({ width: area.stroke.width ?? 60, points: area.stroke.points ?? [] });
          else throw new Error("What area? {polygon}, {rect} or {stroke: {width, points}}.");
          return out(map.updateFx(id, { mask: { use: true, polygons, strokes, ...(soft !== undefined ? { soft } : {}), ...(maskMode ? { mode: maskMode } : {}) } }, seat));
        }
        const total = polygons.length + strokes.length;
        const index = area === "last" || area === undefined ? total - 1 : Number(area);
        if (!(index >= 0 && index < total)) throw new Error(`No area ${area}: the mask has ${total}.`);
        if (index < polygons.length) polygons.splice(index, 1);
        else strokes.splice(index - polygons.length, 1);
        return out(map.updateFx(id, { mask: { use: polygons.length + strokes.length > 0, polygons, strokes } }, seat));
      }
      if (maskRect) {
        const { x, y, width, height } = maskRect;
        fields.mask = { use: true, mode: maskMode ?? "inside", polygons: [[x, y, x + width, y, x + width, y + height, x, y + height]] };
      } else if (maskMode) fields.mask = { ...(fields.mask ?? {}), mode: maskMode };
      if (action === "list") return out(map.fx());
      if (action === "add") return out(map.addFx(fields, seat));
      if (action === "update") return out(map.updateFx(id, fields, seat));
      map.removeFx(id, seat);
      return out({ removed: id });
    },
  },
  {
    name: "kraken_theater",
    description:
      "Scene Stage / Theater of the Mind director (GM only): manage reusable Acts, go live or stop, toggle cast portrait visibility or active speaker, and adjust stage settings. action view (default), create (act), update (id, patch), delete (id), duplicate (id), live (id), stop, toggle-cast (actId, castId, visible), speak-cast (actId, castId), settings (settings).",
    inputSchema: object(
      {
        action: { type: "string", enum: ["view", "create", "update", "delete", "duplicate", "live", "stop", "toggle-cast", "speak-cast", "settings"] },
        id: string("Act id"),
        actId: string("Act id for cast actions"),
        castId: string("Cast member id"),
        visible: { type: "boolean", description: "toggle-cast: whether the portrait is shown to players" },
        act: { type: "object", description: "create: initial Act fields" },
        patch: { type: "object", description: "update: fields to update on the Act" },
        settings: { type: "object", description: "settings: stage settings object" },
      },
      ["action"],
    ),
    run(args, ctx) {
      needTable(ctx);
      return out(ctx.table().agent.theaterAction(args));
    },
  },
];

module.exports = { TOOLS };
