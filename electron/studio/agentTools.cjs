// kraken_map_studio: Map Studio, Kraken's map maker, for agents. Each action is
// done by the editor itself (studio/web/agent.js, run in the GM's Map Studio
// window, which opens if it is closed: the GM sees the map made in a tab of its
// own), through the same code as the editor's buttons and tools. What only the
// app can do is done here: pictures written to files (a render to look at, an
// export for a book: the picture and its walls), Save to Kraken into the hosted
// campaign's open image, projects read from files.
//
// Units are squares along the map's grid (x right, y down from where its lines
// start, its offset; x by a cell's width, y by its height); light radii are
// feet. skills/kraken-map-studio/SKILL.md is the guide.

const fs = require("fs");
const path = require("path");

const ACTIONS = ["library", "import_art", "selection", "assembly", "ddpacks", "ddpack", "new", "generate", "floor", "paint", "scatter", "stamp", "water", "room", "opening", "reshape", "mount", "path", "floors", "fgmaps", "fgopen", "rehearse", "sightline", "place", "wall", "door", "light", "ambient", "weather", "hazard", "region", "sound", "update", "remove", "undo", "redo", "map", "check", "render", "save", "projects", "open", "tabs", "grid", "layer", "export", "kraken"];

const point = { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2, description: "[x, y] in squares" };
const points = (description) => ({ type: "array", items: point, description });
const rect = { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } }, required: ["x", "y", "width", "height"], additionalProperties: false, description: "A box in squares: x, y its top-left corner" };

const DESCRIPTION = [
  "Map Studio (Kraken's map maker) for agents: build a battle map with the editor's own tools and its art packs, in the GM's Map Studio window (it opens if closed; the work is in its active tab). Read skills/kraken-map-studio/SKILL.md first. Units: squares along the map's grid (x right, y down from where its lines start, so whole numbers are grid corners on an offset grid too; x counts a cell's width, y its height when cells are not square; the centre of the square in column 3, row 4 is [3.5, 4.5]; map gives gridY and gridOffset when set); light radii in feet. Needs a hosted campaign.",
  "Actions:",
  "library (search, kind (Floors, Ground, Walls, Doors & windows, Furniture, Lights, Plants, Terrain...), pack, shippedOnly: art with id, name, kind, pack, shipped (Kraken Map Art and Battle Map Forge are the only art for maps that ship publicly), squares (its size on the grid), wallArt, tiles, gridAssumed (its pack has no <gridsize> sidecars: 256 px a square assumed; notes say which packs); every pack's folders named after kinds sort it, its Walls folder holds wall strips (with _end caps) and Paths folder paths; the GM's .mod packs (Settings > Map Studio art) and art packs with map art in Documents/Maelstrom VTT/Art Packs are in it);",
  "ddpacks (search: the GM's Dungeondraft packs, from the folders in Settings > Map Studio art (kraken_studio settings), with key, name and how many pictures each has); ddpack (key or name: open one into the library, as picking it in the editor's Dungeondraft packs list does; its art is then found with library pack). Dungeondraft packs are the GM's own licensed art: never in a map that ships with Kraken;",
  "new (name, width, height in squares, grid px per square (default 100), background #rrggbb: a blank map in a new tab);",
  "generate (setting, seed, rooms 4-12, composition compact|sprawling, loops, deadEnds, roomFloor, corridorFloor, wallArt ('none' for LOS only, or a wall strip id/name; empty for setting default), stairArt (art: always give them, else it falls back on starter-kit names that may be licensed art), doorsOpen, stairs, grid: the dungeon generator, a new map with floors, walls and doors);",
  "floor (art: a floor or ground; rect, polygon or polygons (holes even-odd); feather in squares (soft edge that blends into what is under it); name; room true marks a room for check; layer, default map: tiled from the map's corner, so floors join without seams);",
  "paint (art, path, size in squares, softness 0-80: the Texture brush, soft-edged art along a stroke: worn paths, moss, scorch, blending);",
  "scatter (art, path, size, seed, spacing, scale [min, max], rotation [min, max]: the Scatter brush);",
  "stamp (art: one id or a list (a stamp set: each stamp one of them at random), points: where, minScale, maxScale, rotation or randomRotation, flipX or randomFlipX, shadow (a soft drop shadow), tint #rrggbb, seed, snap (to the grid), layer: the Stamp tool);",
  "water (points: a brush stroke, or the corners with shape poly; radius in squares; erase true carves water away; preset shallow_pond|deep_ocean|clear_river|scummy_swamp|muddy_river|glacial|boiling_spring|lava|acid|tar_pit|blood|arcane, or shallow, deep, tint #rrggbb; bubbles 0-1, bubbleSize 0.4-2.5, flowSpeed, drift degrees, roughness, showBank, showRipples; weatherType water|ocean|none (the moving surface over it); difficultTerrain true; replace true repaints the water body; clear true removes all of it: the Water tool);",
  "room (floor: floor art; shape rectangle|ellipse|hexagon with from, to (opposite corners), or shape polygon with points; angle degrees; perimeter los (line-of-sight walls, default) | art (wallArt: a wall strip) | open (none); door true|false (a door in its wall, default on), doorArt; or at [x, y] inside walls already drawn: the floor filled to them: the Rooms tool);",
  "opening (from, to: two points on a wall; kind door|window|bars|breach; art: the opening cut into the wall, its line of sight with it; slide true: from on an opening, it slides to where to is along its wall);",
  "reshape (from: a point on a built room's edge, to: where it goes; the edge moves across, its floor and walls with it);",
  "mount (id: fixture art, at: a point on a wall, anchor: the point of the art that touches it: hung on that wall, moving with it);",
  "path (id of path or wall art (map lists it), points: its new points, closed; widthScale, smoothness 0-1, transitionIn none|grow|fade|grow-fade, transitionOut none|shrink|fade|shrink-fade, flipSide, shadow, los: Edit Points; wall takes the same options for a new one, with sorting over|under);",
  "floors (operation list | add_floor (name, elevation in feet) | add_state (name: an encounter state of this floor, e.g. after the fight) | switch (id: a floor, state) | link (a, b: {level: a floor id, at: [x, y]}, name: a staircase between two floors); Save to Maelstrom (the editor's button, and the kraken action) makes each floor and state its own map in the campaign, the stairs teleports between them);",
  "fgmaps (no kind: the GM's Fantasy Grounds campaigns and modules; kind campaign|module and key: its maps, all true with handouts and other pictures); fgopen (kind, key, file, path, n from fgmaps: that map opened in a new tab with its walls, doors, lights and art; Maelstrom never writes into FG);",
  "rehearse (id of a saved route, or route: walk a route and report movement, light and sight); sightline (from, to in squares, doors {id: open}: what an observer sees);",
  "place (art, at [x, y] centre, rotation degrees, scale (1 = its own size on the grid) or width/height in squares, opacity, layer (default objects), name, light (a light preset or light fields: a light on it); or items: [many of these]);",
  "wall (points, closed; art: wall art (the Wall tool: repeated along the path, joined at corners, end caps, baked into one picture, with its line-of-sight wall unless los false); without art: a line-of-sight wall of type wall, terrain, door, secret, window, invisible, illusion, pit, shadow);",
  "door (from, to: the ends of a gap in a wall line; kind door|secret|window; open, locked; art (default Door, wooden / Window; none for secret; false for none): the door's wall, any wall along the gap cut away, door art stamped across it);",
  "light (at, preset candle|lamp|torch|lantern|bullseye|spell|darkness|campfire|glow|custom, color, bright, dim (feet), strength, falloff, dimFalloff, animation flicker|pulse, speed, inverse, on; or items);",
  "ambient (preset night|dawn|sunlight|dusk|moonlight|custom|none, color, alpha, shadows, angle, length: time of day; Save to Maelstrom makes it the scene's darkness when it has changed, none gives the scene its own darkness back);",
  "weather (type rain|snow|blizzard|myst|clouds|water|ocean, settings (FG's: e.g. RainIntensity 0-1), areas: [{rect} | {polygon} | {hide: true, ...}] where it shows; none = the whole map);",
  "hazard (kind fire-wheel|flame-jet|spike-trap|tesla-arc|saw-blade|portal|brazier|steam-vent|geyser|rune-circle, at [x, y] in squares, to (for tesla-arc), radius in squares, angle, speed, spokes, cycle, cycleSeconds, phase, palette, active, players, name: animated dungeon hazard / VFX prop);",
  "region (kind trap|pit|difficult|teleport, rect or points, name, note, cost; a teleport's to: another region's name; a trap's or pit's trap: {damage (dice), damageType, save {attribute, dc}, half, effect {label, duration in rounds}, auto roll|apply: what the table does by itself when it springs});",
  "sound (at, sound: an ambience loop from the table's sound library (its id, e.g. ambience/Cave/drips.ogg, or its name; kraken_sound list kind ambience lists them), radius in feet (default 30), volume 0-1 (default 0.8), name, on: a sound looping at that point, heard by players whose tokens are within its radius, muffled through walls; Save to Kraken puts it in the scene's placed sounds);",
  "import_art (file: local PNG, JPEG or WebP, add to the library without opening another map).",
  "selection (operation: inspect, select, duplicate, group, ungroup, align tops via align, lock with locked true or false, focus_light for one light. Supply ids or use the current selection. Select [] to clear. Groups move together).",
  "assembly (operation: save with name and optional ids, list, or place at map center with index from list).",
  "update (id, and at, size, scale, rotation, opacity, layer, name, hidden for art; light fields; type, points, open, locked for walls; settings for weather; name, note for regions; sound, radius, volume, name, on for sounds);",
  "remove (ids); undo; redo;",
  "map (detail: the map read back: size, layers, art, walls, doors, lights, effects, regions, sounds, in squares); check (the skill's quality rules: doors on wall lines, lights on light-source art, rooms with props...);",
  "render (view picture (what Kraken shows) | editor (walls, grid, lighting preview) | play (the play test: token [x, y], party [{name, at}] (characters on the map, as dragged in from the Party Sheet or the tracker; the last one's eyes), light, vision, darkness 0-1); region (a box in squares to look at closely); scale; file (a .png path; default in Kraken's data); inline: also return the picture). Render at full size and LOOK at it;",
  "save (Map Studio's Save project); projects (saved projects); open (saved: a project id; file: a .json or portable .kraken.zip, a Universal VTT map (.dd2vtt, .df2vtt, .uvtt: its picture, grid, walls, doors, lights) or a picture (.png, .jpg, .webp: a new map with it locked on the Map picture layer, as the Open menu's Map picture; grid px per square, else guessed from the picture (gridKnown false: 50 px, set it with grid), name); or demo: the example map); tabs (the open maps; select: an index to switch to, close: an index to close, discard: drop its unsaved changes); grid (Grid & map size: width, height in squares, size px per square (a cell's width), sizeY a cell's height with width and height unlinked (linked true: square again), offsetX, offsetY, distance feet per square, units, color (#rrggbb), alpha 0-1 and show (the grid's look; alpha 0 or show false hide the lines, it still snaps and measures), style solid/dashed/dotted, background, name); layer (id or name of a layer, or walls, lights, effects, regions: hidden, locked, rename, move up|down, active: where new art goes);",
  "export (folder, name: the picture as name.webp, its walls, doors, lights and sounds as name.walls.json (the shape a Kraken book's map takes), the project as name.kraken.zip with its art);",
  "kraken (Save to Maelstrom, as the editor's button saves: into open (default: the image open in Kraken's image window or on the table) or new (a new scene on the table from the floor in view; its other floors new maps of their own): its picture, walls, doors, windows, lights, weather, regions, sounds, grid and time of day (the scene's darkness); a map with floors: every floor and encounter state its own map in Campaign > Images, joined by teleports at the stairs; answers floors (how many maps)).",
].join(" ");

const inputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["action"],
  properties: {
    action: { type: "string", enum: ACTIONS },
    art: { description: "Art id or name from library (with place: false for no art on a door; stamp: a list for a stamp set)", type: ["string", "boolean", "array"] },
    search: { type: "string" },
    kind: { type: "string", description: "library: kind of art; door: door, secret or window; region: trap, pit, difficult or teleport" },
    pack: { type: "string" },
    shippedOnly: { type: "boolean" },
    key: { type: "string", description: "ddpack: a Dungeondraft pack's key from ddpacks" },
    limit: { type: "number" },
    name: { type: "string" },
    width: { type: "number", description: "Squares" },
    height: { type: "number", description: "Squares" },
    grid: { description: "new, generate, open (a picture): pixels per square; render: draw the grid", type: ["number", "boolean"] },
    background: { type: "string" },
    setting: { type: "string" },
    seed: { type: ["string", "number"] },
    rooms: { type: "number" },
    composition: { type: "string", enum: ["compact", "sprawling"] },
    loops: { type: "number" },
    deadEnds: { type: "number" },
    roomFloor: { type: "string" },
    corridorFloor: { type: "string" },
    doorsOpen: { type: "boolean" },
    stairs: { type: "boolean" },
    stairArt: { type: "string", description: "generate: the stairs' art (its flight runs along +x)" },
    rect,
    polygon: points("Outline corners"),
    polygons: { type: "array", items: points("An outline"), description: "Outlines, filled even-odd" },
    feather: { type: "number", description: "Squares of soft edge" },
    room: { type: "boolean" },
    layer: { type: "string" },
    path: { type: "array", description: "A stroke: [x, y] in squares (paint, scatter); fgopen: the map's path as fgmaps gives it" },
    size: { description: "paint, scatter: brush size in squares; update: [width, height] in squares", type: ["number", "array"] },
    softness: { type: "number" },
    spacing: { type: "number" },
    scale: { description: "place, update: size factor; scatter: [min, max]; render: picture scale", type: ["number", "array"] },
    rotation: { description: "Degrees; scatter: [min, max]", type: ["number", "array"] },
    at: point,
    trap: { type: "object", description: "region, update: what a trap or pit does when it springs: {damage: \"2d6\", damageType, save: {attribute, dc}, half: true, effect: {label, duration}, auto: \"roll\" | \"apply\" (omit: the GM rolls)}" },
    party: { type: "array", items: { type: "object", properties: { name: { type: "string" }, at: point, record: { type: "string" } } }, description: "render play: characters on the map, {name, at [x, y]}; the test sees with the last" },
    opacity: { type: "number" },
    light: { description: "place: a light preset or light fields for a light on the art; render play: the token's light", type: ["string", "object"] },
    items: { type: "array", items: { type: "object" }, description: "place, light: many at once (each with the same fields)" },
    points: points("Corners"),
    closed: { type: "boolean" },
    los: { type: "boolean" },
    type: { type: "string", description: "wall: line-of-sight type; weather: rain, snow, blizzard, myst, clouds, water, ocean" },
    flags: { type: "array", items: { type: "string" } },
    from: point,
    to: { description: "door: the gap's other end, a point; region (teleport): another region's name, or a point", anyOf: [point, { type: "string" }] },
    open: { type: "boolean" },
    locked: { type: "boolean" },
    preset: { type: "string" },
    color: { type: "string" },
    bright: { type: "number", description: "Feet" },
    dim: { type: "number", description: "Feet" },
    strength: { type: "number" },
    falloff: { type: "number" },
    dimFalloff: { type: "number" },
    animation: { type: "string", enum: ["flicker", "pulse"] },
    speed: { type: "number" },
    inverse: { type: "boolean" },
    on: { type: "boolean" },
    alpha: { type: "number" },
    shadows: { type: "boolean" },
    angle: { type: "number" },
    length: { type: "number" },
    settings: { type: "object" },
    areas: { type: "array", items: { type: "object" } },
    note: { type: "string" },
    cost: { type: "number" },
    id: { type: "string" },
    ids: { type: "array", items: { type: "string" } },
    hidden: { type: "boolean" },
    detail: { type: "boolean" },
    view: { type: "string", enum: ["picture", "editor", "play"] },
    walls: { type: "boolean" },
    lighting: { type: "boolean" },
    token: point,
    vision: { type: "string" },
    darkness: { type: "number" },
    region: rect,
    file: { type: "string", description: "render: the .png to write; open: a .json or .kraken.zip project, a Universal VTT map (.dd2vtt, .df2vtt, .uvtt) or a picture (.png, .jpg, .webp)" },
    inline: { type: "boolean" },
    saved: { type: "string", description: "open: a saved project's id (projects)" },
    folder: { type: "string" },
    portable: { type: "boolean" },
    into: { type: "string", enum: ["open", "new"] },
    select: { type: "number", description: "tabs: switch to this tab" },
    close: { type: "number", description: "tabs: close this tab" },
    discard: { type: "boolean" },
    demo: { type: "boolean", description: "open: the example map" },
    offsetX: { type: "number", description: "grid: pixels" },
    offsetY: { type: "number", description: "grid: pixels" },
    distance: { type: "number", description: "grid: feet per square" },
    sizeY: { type: "number", description: "grid: a cell's height in pixels (width and height unlinked)" },
    linked: { type: "boolean", description: "grid: true makes the cells square again" },
    show: { type: "boolean", description: "grid: the grid's lines shown" },
    style: { type: "string", enum: ["solid", "dashed", "dotted"], description: "grid: its line" },
    units: { type: "string", description: "grid: the distance's suffix (ft)" },
    rename: { type: "string" },
    move: { type: "string", enum: ["up", "down"] },
    active: { type: "boolean" },
    // stamp
    minScale: { type: "number" },
    maxScale: { type: "number" },
    randomRotation: { type: "boolean" },
    flipX: { type: "boolean" },
    randomFlipX: { type: "boolean" },
    shadow: { type: "boolean" },
    snap: { type: "boolean" },
    tint: { type: "string", description: "stamp, water: #rrggbb" },
    // water
    shape: { type: "string", enum: ["brush", "poly", "rectangle", "ellipse", "hexagon", "polygon"], description: "water: brush or poly; room: rectangle, ellipse, hexagon or polygon" },
    radius: { type: "number", description: "water: brush radius in squares; sound: its reach in feet; hazard: size in squares" },
    spokes: { type: "number", description: "hazard: spoke count (2-8)" },
    cycle: { type: "boolean", description: "hazard: periodic active/idle cycle" },
    cycleSeconds: { type: "number", description: "hazard: cycle period in seconds" },
    phase: { type: "number", description: "hazard: cycle phase offset (0-1)" },
    palette: { type: "string", description: "hazard: fire|lightning|cold|acid|poison|arcane|necrotic|radiant|steel|steam" },
    players: { type: "boolean", description: "hazard: whether players see the hazard" },
    sound: { type: "string", description: "sound, update: an ambience loop from the table's sound library, by id (ambience/Cave/drips.ogg) or name" },
    volume: { type: "number", description: "sound: 0-1" },
    erase: { type: "boolean", description: "water: carve water away" },
    clear: { type: "boolean", description: "water: remove all of it" },
    replace: { type: "boolean" },
    shallow: { type: "string" },
    deep: { type: "string" },
    bubbles: { type: "number" },
    bubbleSize: { type: "number" },
    flowSpeed: { type: "number" },
    drift: { type: "number" },
    roughness: { type: "number" },
    showBank: { type: "boolean" },
    showRipples: { type: "boolean" },
    weatherType: { type: "string", enum: ["water", "ocean", "none"] },
    difficultTerrain: { type: "boolean" },
    // rooms, openings, paths
    floor: { type: "string", description: "room: floor art (id or name)" },
    perimeter: { type: "string", enum: ["los", "art", "open"] },
    wallArt: { type: "string", description: "room: the wall strip when perimeter is art" },
    door: { type: "boolean", description: "room: a door in its wall" },
    doorArt: { type: "string" },
    slide: { type: "boolean", description: "opening: slide the opening at from to to" },
    anchor: point,
    sorting: { type: "string", enum: ["over", "under"], description: "wall with art: over or under the layer's other art" },
    widthScale: { type: "number" },
    smoothness: { type: "number" },
    transitionIn: { type: "string", enum: ["none", "grow", "fade", "grow-fade"] },
    transitionOut: { type: "string", enum: ["none", "shrink", "fade", "shrink-fade"] },
    flipSide: { type: "boolean" },
    // floors, FG maps, rehearsal
    operation: { type: "string", enum: ["list", "add_floor", "add_state", "switch", "link", "inspect", "select", "duplicate", "group", "ungroup", "align", "lock", "focus_light", "save", "place"] },
    index: { type: "integer", minimum: 0, description: "assembly: index from the current list" },
    state: { type: "string", description: "floors: an encounter state's id" },
    elevation: { type: "number" },
    a: { type: "object", description: "floors link: {level, at: [x, y] in squares}" },
    b: { type: "object", description: "floors link: {level, at: [x, y] in squares}" },
    n: { type: "number" },
    route: { type: "object" },
    doors: { type: "object" },
    all: { type: "boolean" },
  },
};

const dataUrl = (value) => {
  const match = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(String(value ?? ""));
  if (!match) throw new Error("Map Studio sent no picture.");
  return Buffer.from(match[2], "base64");
};
const slug = (text) => String(text || "map").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "map";
const out = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
const sharp = () => require("sharp");

// A picture cropped to a box (crop: the region's box of squares in the picture's pixels, as the page works it
// out on the map's grid) and scaled, as PNG.
async function framed(buffer, { crop, scale, width, height }) {
  let image = sharp()(buffer, { limitInputPixels: 300_000_000 });
  if (crop) {
    const left = Math.max(0, Math.round(crop.x)), top = Math.max(0, Math.round(crop.y));
    const w = Math.min(width - left, Math.round(crop.x + crop.width) - left), h = Math.min(height - top, Math.round(crop.y + crop.height) - top);
    if (w < 1 || h < 1) throw new Error("That region is outside the map.");
    image = image.extract({ left, top, width: w, height: h });
  }
  if (scale && Number(scale) !== 1) {
    const meta = await sharp()(await image.png().toBuffer()).metadata();
    image = sharp()(await image.png().toBuffer()).resize({ width: Math.max(1, Math.round(meta.width * Number(scale))) });
  }
  return image.png().toBuffer();
}

// A book's map walls (games/*/maps/*.walls.json, read by games/lib/fg.mjs imageRecord()):
// points in picture pixels; door: true for doors (secret: true for secret ones), window: true,
// closed: true for closed shapes. type keeps Map Studio's own kind; lights are kept too.
function bookWalls(project) {
  const walls = (project.walls ?? []).map((wall) => {
    const flags = new Set(wall.flags ?? []);
    return {
      points: wall.points.map((v) => Math.round(v * 10) / 10),
      ...(wall.type === "door" || wall.type === "secret" ? { door: true } : {}),
      ...(wall.type === "secret" ? { secret: true } : {}),
      ...(wall.type === "window" ? { window: true } : {}),
      ...(flags.has("closed") ? { closed: true } : {}),
      ...(wall.type !== "wall" ? { type: wall.type } : {}),
    };
  });
  const lights = (project.lights ?? []).map((l) => ({ x: Math.round(l.x), y: Math.round(l.y), bright: l.bright, dim: l.dim, color: l.color, ...(l.animation ? { animation: l.animation } : {}), ...(l.on === false ? { on: false } : {}) }));
  // Sounds placed on the map (the table's placed sounds): picture pixels, radius in feet.
  const sounds = (project.sounds ?? []).map((s) => ({ name: s.name, sound: s.sound, x: Math.round(s.x), y: Math.round(s.y), radius: s.radius, volume: s.volume, ...(s.on === false ? { on: false } : {}) }));
  return { width: project.width, height: project.height, grid: project.grid, walls, lights, sounds };
}

// A file the editor's Open menu takes: a project (.json, a portable .kraken.zip), a Universal VTT map
// (.dd2vtt, .df2vtt, .uvtt: its picture, grid, walls, doors and lights, as server.cjs /api/import reads it)
// or a map picture (PNG, JPEG, WebP: added to the library, the map made from it in the page).
async function openFile(file, studio) {
  const bytes = fs.readFileSync(file);
  const name = path.basename(file);
  if (/\.(png|jpe?g|webp)$/i.test(name)) {
    await studio.whenReady();
    return { picture: await studio.imageImport(bytes, name) };
  }
  if (/\.(zip|dd2vtt|df2vtt|uvtt)$/i.test(name)) {
    await studio.whenReady();
    // A Universal VTT file is JSON; one that is a zip (starts PK) is a portable project, as /api/import takes it.
    if (/\.(dd2vtt|df2vtt|uvtt)$/i.test(name) && bytes[0] !== 0x50) return { project: await require("./uvtt.cjs").importUvtt(bytes, name, studio), refresh: true };
    return { project: await studio.importPortable(bytes), refresh: true };
  }
  if (/\.json$/i.test(name)) {
    const project = JSON.parse(bytes.toString("utf8"));
    return { project: project.project ?? project, refresh: false };
  }
  throw new Error("open takes a project (.json, .kraken.zip), a picture (.png, .jpg, .webp) or a Universal VTT map (.dd2vtt, .df2vtt, .uvtt).");
}

async function run(args, ctx) {
  if (!ctx.studio?.page) throw new Error("Map Studio's tools run in the Kraken app.");
  if (!ctx.hosting?.()) throw new Error("Host a campaign first (kraken_host): Map Studio opens in the GM's window.");
  const action = String(args.action ?? "");
  if (!ACTIONS.includes(action)) throw new Error(`action is one of ${ACTIONS.join(", ")}.`);
  const { action: _drop, ...rest } = args;
  const page = (name, input = rest) => ctx.studio.page(name, input);

  if (action === "render") {
    const made = await page("render", rest);
    const map = await page("map", { detail: false });
    const png = await framed(dataUrl(made.image), { crop: made.crop, scale: rest.scale, width: made.width, height: made.height });
    const file = rest.file ? path.resolve(String(rest.file)) : path.join(ctx.studio.folder(), `${slug(map.name)}-${rest.view ?? "picture"}-${Date.now()}.png`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, png);
    const meta = await sharp()(png).metadata();
    const answer = { file, width: meta.width, height: meta.height, view: rest.view ?? "picture", sounds: map.counts?.sounds ?? 0, ...(made.token ? { token: made.token } : {}), ...(made.party?.length ? { party: made.party } : {}) };
    if (!rest.inline) return out(answer);
    const small = meta.width > 1600 ? await sharp()(png).resize({ width: 1600 }).png().toBuffer() : png;
    return { content: [{ type: "text", text: JSON.stringify(answer) }, { type: "image", data: small.toString("base64"), mimeType: "image/png" }] };
  }
  if (action === "export") {
    if (!rest.folder) throw new Error("Give the folder to export into.");
    const { project, image } = await page("picture", {});
    const folder = path.resolve(String(rest.folder));
    const name = slug(rest.name || project.name);
    fs.mkdirSync(folder, { recursive: true });
    const picture = path.join(folder, `${name}.webp`);
    await sharp()(dataUrl(image), { limitInputPixels: 300_000_000 }).webp({ quality: 90 }).toFile(picture);
    const walls = path.join(folder, `${name}.walls.json`);
    fs.writeFileSync(walls, JSON.stringify(bookWalls(project)) + "\n");
    const files = { picture, walls };
    if (rest.portable !== false) {
      const studio = ctx.studio.assets();
      await studio.whenReady();
      files.project = path.join(folder, `${name}.kraken.zip`);
      fs.writeFileSync(files.project, await studio.portableProject(project));
    }
    const counts = bookWalls(project);
    return out({ ...files, width: project.width, height: project.height, grid: project.grid, counts: { walls: counts.walls.filter((w) => !w.door && !w.window).length, doors: counts.walls.filter((w) => w.door).length, windows: counts.walls.filter((w) => w.window).length, lights: counts.lights.length, sounds: counts.sounds.length } });
  }
  if (action === "kraken") {
    const table = ctx.table();
    const fresh = rest.into === "new";
    if (fresh) {
      const { project, image } = await page("picture", {});
      const file = path.join(ctx.studio.folder(), `${slug(rest.name || project.name)}.png`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, dataUrl(image));
      const was = table.agent.scene()?.id ?? null;
      await ctx.ui({ kind: "open-adventure", name: path.basename(file), bytes: new Uint8Array(fs.readFileSync(file)) }, 60000);
      // The window puts the new scene on the table; wait until the table has it.
      for (let wait = 0; wait < 100 && (!table.agent.scene() || table.agent.scene().id === was); wait++) await new Promise((resolve) => setTimeout(resolve, 150));
      if (!table.agent.scene() || table.agent.scene().id === was) throw new Error("The new scene did not open on the table.");
      table.agent.map.updateSettings({ grid: { size: project.grid } }, table.agent.seat);
    }
    // The editor's own Save to Maelstrom (studio/web/kraken-save.js): every floor and encounter state, the time of day.
    const map = await page("map", { detail: false });
    const { token, scene } = ctx.studio.saveSession({ width: map.pixels[0], height: map.pixels[1] });
    return out({ scene, ...(await ctx.studio.page("kraken_save", { token, homeScene: scene.id, fresh }, 600000)) });
  }
  if (action === "import_art") {
    if (typeof rest.file !== "string" || !/\.(png|jpe?g|webp)$/i.test(rest.file)) throw new Error("Give a PNG, JPEG or WebP file to add to the library.");
    const file = path.resolve(rest.file);
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 100 * 1024 * 1024) throw new Error("Choose a picture under 100 MB.");
    const { picture } = await openFile(file, ctx.studio.assets());
    await page("refresh_library", {});
    return out({ id: picture.id, name: picture.name });
  }
  if (action === "open") {
    if (rest.demo) return out(await page("openDemo", {}));
    if (rest.saved) return out(await page("openSaved", { id: rest.saved }));
    if (!rest.file) throw new Error("Give saved (a project id from projects) or file (.json, .kraken.zip, a picture or a Universal VTT map).");
    const opened = await openFile(path.resolve(String(rest.file)), ctx.studio.assets());
    if (opened.picture) return out(await page("open_picture", { asset: opened.picture, file: path.basename(String(rest.file)), name: rest.name, grid: typeof rest.grid === "number" ? rest.grid : undefined }));
    return out(await page("open", { project: opened.project, refresh: opened.refresh }));
  }
  // A big pack (Forgotten Adventures' have 4,000 to 11,000 pictures) takes minutes: each picture's size is read.
  if (action === "ddpack") return out(await ctx.studio.page(action, rest, 1200000));
  // Rooms and openings: the Rooms tool's own actions (agent-rooms.js).
  if (action === "room") {
    const { at, floor, angle } = rest;
    if (at && !rest.from && !rest.points) return out(await page("fill_room", { at, floor, angle }));
    const { shape = "rectangle", from, to, points, perimeter, wallArt, door, doorArt } = rest;
    return out(await page("build_room", { shape, from, to, points, floor, angle, perimeter, wallArt, door, doorArt }));
  }
  if (action === "opening") {
    const { from, to, kind = "door", art, slide } = rest;
    return out(await page(slide ? "slide_opening" : "cut_opening", slide ? { from, to } : { from, to, kind, ...(art ? { art } : {}) }));
  }
  if (action === "reshape") return out(await page("reshape_wall", { from: rest.from, to: rest.to }));
  if (action === "mount") return out(await page("mount_fixture", { id: rest.id, at: rest.at, anchor: rest.anchor }));
  // Floors: the stand-alone's atlas (landings given in squares, kept in map pixels by the page).
  if (action === "floors") {
    const { operation = "list", id, state, name, elevation, a, b } = rest;
    return out(await page("atlas", { operation, id, state, name, elevation, a, b }));
  }
  // The Water tool's own add or erase (action is the tool's).
  if (action === "water") {
    const { erase, ...water } = rest;
    return out(await page("water", { ...water, action: erase ? "erase" : "add" }));
  }
  return out(await page(action));
}

module.exports = {
  tool: { name: "kraken_map_studio", description: DESCRIPTION, inputSchema, run },
  ACTIONS,
  bookWalls,
  openFile,
};
