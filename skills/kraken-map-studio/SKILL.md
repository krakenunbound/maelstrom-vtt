---
name: kraken-map-studio
description: Make and set up battle maps in Maelstrom VTT (MVTT). Build a map in the built-in map maker, Map Studio, with its agent tool kraken_map_studio and its art packs (floors blended, wall art with line of sight, doors in the gaps, props that tell the story, lights on light sources, weather, traps, sounds), then render it, look at it, fix it, play-test it and save it into the campaign or export it for a book. Also make any map picture playable - a Universal VTT file, a Foundry bundle, a Fantasy Grounds map, or a picture taken from a PDF - by lining up the grid and adding walls, doors, windows, secret doors, lights, regions, NPCs and encounters, map pins (story, parcel, table, NPC links) and placed sounds. Use whenever a user asks an agent for a map, a dungeon, a battle map, an adventure's map, to import a map, to make a picture playable, or to fix or improve a map in Maelstrom VTT. Never hand-draw maps with scripts when Map Studio can make them.
---
<!-- Maelstrom VTT guide. The tools' own descriptions are the reference for every argument. -->

# Maps in Maelstrom VTT

Maelstrom VTT (MVTT, formerly Maelstrom VTT) has two places where a map is made
playable. Both write into the same thing: the map's **master** in the
campaign (its picture, grid, walls, doors, windows, lights, weather, regions
and placed sounds), used wherever the map is shown.

| | Map Studio | The table's map editor |
|---|---|---|
| What it is | The map maker (the pen in the GM's sidebar, its own window) | The editor on a map open on the table or in the image window |
| Agent tool | `kraken_map_studio` (one tool, an `action` each) | `kraken_scene_settings`, `kraken_wall`, `kraken_door`, `kraken_light`, `kraken_region`, `kraken_map_sound`, `kraken_label`, `kraken_tile`, `kraken_fx`, `kraken_mask`, `kraken_draw` |
| Units | Squares from the map's top-left corner | Scene pixels, or `col`/`row`/`cells` squares |
| Best for | Painting a new map from art; dressing a map | Making an existing picture playable; changes during play |

Tools are still named `kraken_*` and the GM's folder is still
`Documents/Maelstrom VTT`. Every agent tool runs through Maelstrom's MCP server
(`kraken`) and needs a hosted campaign (`kraken_status`; else
`kraken_campaign_create`, then `kraken_host`).

**Do not hand-draw maps.** No Python or canvas scripts painting rectangles.
The packs have real floors, walls, doors and props, and Map Studio puts them
together properly. If the art you need is missing, say so and list it (see
`missing-assets.md`), then build with the closest art that exists.

## How Map Studio is organised

Map Studio opens by itself when `kraken_map_studio` is called. Every action
runs the editor's own code in the GM's Map Studio window, in its active tab.
The GM can watch and take over with the mouse at any point.

- **Top bar.** Menus **New** (Blank map, Map from a picture, Generate a
  dungeon, Example map), **Open** (Map picture from this computer, Map from
  Fantasy Grounds, Saved project, Project or Universal VTT file) and **Save**
  (Save project, Download project file, Download portable ZIP, Close this
  map). Then the map's name, the **Edit / Play test** switch, the **Art tray**
  toggle and Focus. When Maelstrom opened the map (an image's Open in Map
  Studio), a gold **Save to Maelstrom** button writes it back into that
  image. A tab bar shows the open maps.
- **Tool rail (left), with keys:**

  | Tool | Key | What it does | Agent actions |
  |---|---|---|---|
  | Select | S | Select, move, turn, size | `update`, `remove`, `mount` |
  | Art | B | Stamp, Texture brush, Scatter brush, Path & Wall tool, Water | `place`, `stamp`, `paint`, `scatter`, `wall` with `art`, `path`, `floor` |
  | Water | | Ponds, rivers, swamps, lava, carving | `water` |
  | Rooms | R | Build, fill and reshape rooms | `room`, `reshape` |
  | Walls | W | Line-of-sight walls, doors, windows, openings, tracing walls off a picture | `wall`, `door`, `opening` |
  | Lights | L | Lights and outdoor light (time of day) | `light`, `ambient` |
  | Weather | E | Rain, snow, blizzard, fog (`myst`), clouds, water, ocean | `weather` |
  | Regions | T | Traps, pits, difficult terrain, teleports | `region` |
  | Sounds | | Ambience loops heard near players' tokens | `sound` |
  | Grid | G | Grid and map size | `grid` |
  | Play | | Play test: tokens, doors, vision | `render` with `view: "play"`, `rehearse`, `sightline` |

- **Right dock:** Inspector (the tool's settings), **Layers** (`layer`) and
  **Floors** (floors of a building and encounter states: `floors`).
- **Toolbar above the map:** Snap to grid and its step, the lighting preview,
  undo and redo (`undo`, `redo`).
- **Art tray (bottom):** every art pack, searchable (`library`).

## Before you start

1. A campaign is hosted (see above).
2. Map Studio units are **squares**: x to the right, y down, (0, 0) is the
   map picture's top-left corner. The centre of the square in column 3, row
   4 is `[3.5, 4.5]`. A square is 5 feet. Light and sound radii are in
   **feet**.
3. Squares are counted along the map's own grid, as the editor draws it:
   from where its lines start (its offset), x by a cell's width and y by a
   cell's height (`sizeY` when width and height are unlinked). Whole numbers
   are grid corners on any grid, offset or not, so `[3.5, 4.5]` is always the
   centre of the square in column 3, row 4. `map` gives `gridY` and
   `gridOffset` (pixels) when they are set; on an offset grid the picture's
   own corner is at `[-offsetX / size, -offsetY / sizeY]`. A length with no
   direction (a light's or brush's radius, a feather) counts cell widths.
   The table's tools agree: `col`/`row`, `kraken_wall` `cells`,
   `kraken_region` `rect` and `kraken_mask` `cells` follow the offset and
   `sizeY` too (cells and rect are refused on a hex grid: give pixel
   `points` there).
4. Find art by name with `library`. Every answer gives `squares` (its size
   on the grid), `kind`, `pack`, `shipped`, `wallArt` and `tiles` (floors and
   ground). `art` arguments take an id or a name; the shipped packs win a
   name tie.

```json
{"action": "library", "search": "brazier"}
{"action": "library", "kind": "Walls", "shippedOnly": true, "limit": 200}
```

## Licence rule

The packs in `studio/packs/` ship with Maelstrom: **Kraken Map Art**,
**Battle Map Forge** and **Maelstrom Assets** (the editor's own
first-party pack). `library` marks their art `shipped`, and `check` lists any
other art under `art.outside`. Only shipped art goes in a map that ships (the
public repository, a book in `games/`).

The GM's Dungeondraft packs and Fantasy Grounds art packs are licensed to the
GM: use them for the GM's own campaign maps only. They come into the library
one at a time: `ddpacks` lists them (from the folders set with
`kraken_studio` `settings`), `ddpack` with a `name` or `key` opens one (a big
pack takes minutes), and `library` with its `pack` then finds its art.

```json
{"action": "ddpacks", "search": "FA_Assets"}
{"action": "ddpack", "name": "FA_Assets_B"}
```

The GM's own map-art packs are in the library from the start, sorted like
the shipped ones: `.mod` packs in the folders listed in Settings > Map
Studio art (`kraken_studio` `settings` `packFolders`), and art packs in
`Documents/Maelstrom VTT/Art Packs` whose `kraken-pack.json` has
`"mapArt": true` (`skills/art-pack/SKILL.md` section 5). Their folders
named after kinds (Furniture, Effects & lights...) are their kinds, a
`Walls` folder holds wall strips (with `_end` caps) and `Paths` paths. A
pack with no `<gridsize>` sidecars is taken at 256 px a square: `library`
marks its art `gridAssumed` and says so in `notes`; size such art with
`width`/`height` if it looks wrong.

## Making a map in Map Studio

### 1. Plan from the text

Read the adventure's description of the place. Write down, before any call:

- each area: its name, size in squares (5 ft each), its floor (worked stone,
  rough cave, dirt, wood, snow);
- how they connect: doors (wooden, iron, double, secret, portcullis), open
  archways, collapses;
- what is in each room that matters to play: the altar, the coffins, the
  pool, the chest. Every named thing in the text gets art;
- light sources (braziers, torches, campfires) and where it is dark;
- hazards: traps, pits, difficult ground, water, smoke;
- sounds: what a player would hear there (drips, a fire, surf);
- who is there: the NPCs and encounters, and where they stand.

Keep built rooms on whole squares, so walls fall on grid lines. Leave 1 to 3
squares of margin round the outside.

### 2. Lay it out

- A blank map: `new` (name, width, height in squares, grid px per square,
  default 100, background a dark colour such as `#16130f`). The art is about
  256 px per square; 100 keeps it crisp.
- Or a seeded dungeon: `generate` (setting, seed, rooms 4 to 12,
  composition compact or sprawling, loops, deadEnds, doorsOpen, grid). Same
  seed, same dungeon. **Always give `roomFloor`, `corridorFloor` and
  `stairArt`** (or `stairs: false`): without them it falls back on a starter
  kit's names, which on a GM's computer may be licensed art. Then dress it.
- Or a map to work on: `open` with `saved` (an id from `projects`), `file` (a
  `.json` project or a portable `.kraken.zip`) or `demo: true`. `tabs` lists
  the open maps; `select`, `close` (with `discard`) work on one by index.

### 3. Floors

- Fill the whole map with the ground the place is cut into (rock: `Cave
  floor`; outdoors: `Grass`, `Dirt`, `Snow`), then `update` its opacity down
  (0.2 to 0.4) so it reads as background, not as floor.
- One `floor` per room or area: `rect` for built rooms (hard edge), `polygon`
  (or `polygons`, filled even-odd for holes) for caves and organic shapes,
  with `feather` (0.3 to 1 square) for a soft edge that blends into what is
  under it. `room: true` on rooms (then `check` wants props in them).
- Floors tile from the map's corner, so two rooms of the same floor join
  without a seam.
- Pale floors (Flagstone, Stone tiles, Marble) look washed out in a dungeon:
  `update` their opacity to 0.7 to 0.8 over a dark background.
- Blend transitions with `paint` (the Texture brush): `Mud` where a cave
  passage meets paving, `Gravel` for ash and grit, `Moss` in damp corners.
  The brush lays **one stroke** along the `path`, with its edge blurred by
  `softness` (0 to 80; 40 and 80 look clearly different). Size 0.8 to 2
  squares, softness 40 to 80. A pale tile over dark ground still shows as a
  light band: use it sparingly, two or three strokes a room at most, and
  render to check.
- Rooms in one call: `room` (`floor` art; `shape` rectangle, ellipse or
  hexagon with `from`/`to`, or polygon with `points`; `angle`; `perimeter`
  `los` (line-of-sight walls, the default), `art` (with `wallArt`) or `open`;
  `door` true by default, `doorArt`). Or `room` with `at` inside walls
  already drawn, to floor them. `reshape` drags a built room's edge (`from` a
  point on it, `to` where it goes): floor and walls move with it.

### 4. Walls

- Walls go on the edges of the floor, along grid lines. Use **wall art**
  (`wall` with `art`): it repeats along the path, mitres the corners, caps
  the ends and makes its line-of-sight wall in one step (`los: false` for
  none).
- Draw each wall line as **one path** (corners included) rather than many
  short pieces. `closed: true` for a room's whole outline.
- **Leave a gap where every door or opening goes.** The path stops at one
  side of the door and a new one starts at the other.
- Match the art to the place: `Dungeon wall` for worked stone, `Dungeon
  wall, crumbling` for old tombs, `Cave wall` for rough rock, `Fieldstone
  wall, tumbled` for an entrance, `Wooden wall`, `Timber and plaster wall`,
  `Brick wall`, `Palisade`, `Hedge`, fences outdoors.
- A pillar or a free-standing block: `place` its art (`Stone column`) and a
  small closed `wall` with no art round it.
- Line of sight without art: `wall` with `type`:

  | type | Blocks |
  |---|---|
  | `wall` | sight and movement |
  | `terrain` | a closed shape: see into it, not out of it (foliage, rubble) |
  | `door`, `secret`, `window` | use `door` instead (below) |
  | `toggle` | a wall the GM opens and shuts (a sliding stone) |
  | `invisible` | movement only (glass, a ledge you can see over) |
  | `illusion` | sight only (curtains, an illusion) |
  | `pit` | a closed shape: movement and sight for a token inside |
  | `shadow` | light only |

- Paths (roads, streams, coastlines) are wall art with no line of sight;
  `library` marks them. `path` changes one already drawn (`id`, new
  `points`, `widthScale`, `smoothness`, `transitionIn`/`transitionOut`,
  `flipSide`, `shadow`, `los`). `wall` with `sorting: "under"` draws a new
  one under the layer's other art.

### 5. Doors, windows and secret doors

- `door` with `from` and `to`, the two ends of the gap, on the wall line:
  `{"action": "door", "from": [9, 9], "to": [9, 11], "art": "Double door"}`.
  Any wall along the gap is cut away, and the door art is stamped across it.
- `kind`: `door` (default art `Door, wooden`), `window` (default `Window`:
  blocks movement, not sight), `secret` (no art by default: draw the wall art
  straight across the gap first, then add the secret door; it cuts the line
  of sight but keeps the wall's look, and players do not see it until the GM
  reveals it). `open`, `locked`. `art: false` for no art.
- `opening` cuts a door, window, bars or breach into a wall that is already
  drawn (`from`, `to` on the wall, `kind`, `art`); `slide: true` moves an
  opening along its wall from `from` to `to`.
- Door art: `Door, wooden`, `Door, old`, `Door, iron`, `Door, wooden broken`,
  `Double door`, `Double door, iron`, `Portcullis`, `Window`, `Window, wide`,
  `Arrow slit`.

### 6. Props that tell the story

- `place` with `items` puts many at once. Each: `art`, `at` (its centre),
  `rotation`, `width`/`height` in squares (or `scale`), `opacity`, `layer`,
  `name`.
- Every room gets props. Put the thing the text names first (the altar, the
  coffins), then two to five details that say what happened here (bones, a
  blood stain, a toppled chair, rubble, webs in the corners, a burnt-out
  torch).
- Keep scale honest: a chair is about 0.5 squares, a table 1 to 2, a bed 1
  by 2, a brazier 1, a coffin or slab 1 by 2. Do not blow props up to fill
  space.
- Turn things to fit: chairs face their table, slabs lie along the room,
  webs sit in corners (rotation 0, 90, 180, 270), scatter gets odd angles.
- Layers: floors on `map`, props on `objects`, wall art on `walls`, door art
  on `doors` (the tool does these by default). Things hung on walls
  (tapestries, reliefs) go on `walls`, or use `mount` (`id` of fixture art,
  `at` a point on a wall, `anchor`) so they move with the wall. `layer`
  shows, hides, locks, renames, moves or activates a layer.
- Clutter (rocks, bones, mushrooms): `scatter` along a path (seeded,
  `spacing`, `scale` and `rotation` ranges), or `stamp` on chosen `points`:
  `art` a list makes a stamp set (each spot one of them at random), with
  `minScale`/`maxScale`, `randomRotation`, `randomFlipX`, `shadow`, `tint`,
  `snap`.
- Ponds, rivers, swamps and lava: `water` (a brush stroke of `points` with
  `radius`, or `shape: "poly"` corners), a `preset` (shallow_pond,
  deep_ocean, clear_river, scummy_swamp, muddy_river, glacial,
  boiling_spring, lava, acid, tar_pit, blood, arcane), `tint`, `bubbles`,
  `difficultTerrain`; `erase: true` carves an island or a bank; `clear: true`
  removes it all. Its moving surface is added as a water or ocean weather
  layer (`weatherType`).

#### Import, arrange and reuse props

Use `import_art` with `file` set to a local PNG, JPEG or WebP to add it to
the library. The map stays open. Look it up with `library` and use `place`.
Only use art cleared for the map's intended audience.

Get object IDs from `map` or the placement results. Work in the active tab.
For example, to make a pair of objects reusable, substitute real IDs below.

```json
{"action":"selection","operation":"select","ids":["first","second"]}
{"action":"selection","operation":"align"}
{"action":"selection","operation":"group"}
{"action":"assembly","operation":"save","name":"Desk and chair"}
{"action":"assembly","operation":"list"}
```

Read the current list and pass the desired `index` to `assembly` with
`operation: "place"`. Placement creates new objects at the map center.
Check the returned IDs and use `undo` if the placement is wrong.

Use `selection` with `inspect` to check the selection, `duplicate` to copy
it, `ungroup` to separate a group, or `lock` with `locked` true or false.
Use `focus_light` with a single light. Use `select` with `ids: []` to clear.

### 7. Lights and time of day

- Every light sits **on** light-source art. `place` takes `light` to do both
  at once: `{"art": "Brazier", "at": [12.5, 9.5], "light": {"preset":
  "campfire", "color": "#ff8a3d", "bright": 15, "dim": 30, "animation":
  "flicker", "speed": 40, "strength": 75}}`. Or `light` on its own (`at`,
  fields as below, or `items`).
- Presets (bright/dim ft): candle 5/10, lamp 15/45, torch 20/40, lantern
  30/60, bullseye 60/120, spell 20/40, campfire 20/40, glow 10/20 (magic,
  pulsing), darkness 15/15 (takes light away), custom 10/20.
- Light sets mood: a few warm pools in the dark beat even light everywhere.
  Leave places the players should fear unlit.
- `ambient`: night for anything underground; dawn, sunlight, dusk, moonlight
  outdoors (custom, none). It sets the map's darkness in Map Studio (night 1,
  moonlight 0.7, dusk 0.4, dawn 0.3, sunlight 0). Save to Maelstrom (`kraken`
  and the editor's button) makes it the scene's darkness on the table when
  the time of day has changed since the last save (so the editor's saves as
  it goes keep a darkness the GM set at the table since); `ambient` `none`
  gives the scene its own darkness back.

### 8. Weather, smoke, traps and regions

- `weather` with `areas` keeps it where it belongs: smoke (`myst`, MystFade
  0.3 to 0.5 in `settings`) in a fire hall, `rain` outdoors, `water` on a
  pool. `areas` are `{rect}`, `{polygon}` or `{hide: true, ...}`; none means
  the whole map.
- `region` (`rect` or `points`, `name`, `note`):
  - `trap`: a player's token that steps in is held on its first square, and
    the GM sees its name and note. Give it what it does: `trap` {damage
    "2d6", damageType, save {attribute, dc}, half, effect {label, duration},
    auto roll|apply} so the table can roll it (or apply it) itself.
  - `pit`: a trap you fall into. Draw `invisible` walls round its edge too if
    it should block movement.
  - `difficult`: `cost` 2 makes each square count double on the ruler.
  - `teleport`: whoever steps in goes to `to`, another region's name (draw
    that one too).
- Put the adventure's triggers here with a note saying what happens.

### 9. Sounds

See "Sounds on maps" below. In short: `sound` with `at`, `sound` (a library
id such as `ambience/Cave/drips.ogg`, or its name), `radius` in feet
(default 30), `volume` 0 to 1 (default 0.8), `name`, `on`.

### 10. Floors of a building

`floors` with `operation`: `list`, `add_floor` (name, elevation in feet),
`add_state` (an encounter state of this floor, such as "after the fight"),
`switch` (`id`, `state`), `link` (`a` and `b`, each `{level, at: [x, y]}`,
`name`: a staircase; landings in squares on the map's grid). Save to
Maelstrom (the agent's `kraken` and the editor's button, one save) makes
each floor and state its own map in Campaign > Images, joined by teleports
at the stairs; `kraken` answers `floors`, how many maps it saved.

### 11. Look at it (every time)

- `check` first: doors that do not meet a wall at both ends, lights with no
  light-source art under them, rooms with nothing in them, art off the map,
  wall art with no line-of-sight wall, walls off the half-square lines, a map
  with no lights, sounds off the map, and art outside the shipped packs.
- `render` the picture **at full size** (`view: "picture"`, the default; a
  `.png` path in `file`, else it goes in Maelstrom's data) and **look at
  it** (`inline: true` also returns it). Look closer with `region` (a box in
  squares) at full resolution.
- Look for, and fix: floors too bright or too uniform; blobs of paint; props
  floating over walls or sticking through them; doors that do not fill their
  gap; rooms that read as empty; obvious texture repeats; anything the text
  names that you cannot find on the map.
- `render` `view: "editor"` shows the walls, grid and lighting preview over
  the art: every wall line must sit on the wall art, every door in its gap.
- `map` reads everything back in squares (art, walls, doors, lights,
  effects, regions, sounds, with ids).
- Fix with `update` (by id: `at`, `size`, `scale`, `rotation`, `opacity`,
  `layer`, `name`, `hidden` for art; light fields; `type`, `points`, `open`,
  `locked` for walls; `settings` for weather; `name`, `note`, `trap` for
  regions; `sound`, `radius`, `volume`, `name`, `on` for sounds), `remove`
  (`ids`), `undo`, and render again. Iterate until it is a map a GM would be
  proud to show.

### 12. Play-test in Map Studio

- `render` with `view: "play"`: `token` where a character stands (or
  `party`: `[{name, at}]`, and the test sees with the last one), `light`
  (none, candle, torch, lamp, hooded, bullseye, light, continual, dancing,
  sunrod, daylight), `vision` (normal, lowlight, dark60, dark120, infra60,
  infra90, devil), `darkness` 0 to 1.
- Check that walls block sight, closed doors hide the next room, secret
  doors hide their room, windows let sight through, and lights glow where
  the braziers are.
- `sightline` (`from`, `to`, `doors {id: open}`) says what an observer sees;
  `rehearse` walks a route and reports movement, light and sight.

### 13. Save it

- Into the campaign: `kraken` (the editor's Save to Maelstrom). `into: "open"` (the default)
  writes into the map open in Maelstrom's image window, else the table's
  map. `into: "new"` makes a new scene on the table from the floor in view
  (a map with floors: its other floors become new maps of their own). The
  picture, walls, doors, windows, lights, weather, regions, sounds, grid and
  time of day (as the scene's darkness) all go in; a map with floors saves
  every floor and encounter state (section 10). **`into: "open"` replaces the open map's walls, lights and
  regions with this project's**: use it only on the map that was opened into
  Map Studio from Maelstrom (`kraken_image` `studio`), or with `into: "new"`.
- For a book (`games/<game>/maps`): `export` with `folder` and `name` writes
  `name.webp`, `name.walls.json` (`{width, height, grid, walls: [{points,
  door, secret, window, closed, type}], lights, sounds}`, points in picture
  pixels, the shape `games/lib/fg.mjs` `imageRecord()` reads) and, unless
  `portable: false`, `name.kraken.zip` (the project with its art, to edit
  again later: `open` with `file`).
- `save` keeps it in Map Studio's own project list (`projects`, then `open`
  with `saved`).

A whole map is usually 40 to 80 calls. Script the calls (or batch them with
`kraken_code`) when building a big map, so you can rebuild it after a fix.
`scripts/studio-map-cinder-barrow.mjs` is a worked example: an adventure's
barrow built end to end from its text. The other `scripts/studio-map-*.mjs`
are more.

## Bringing in a map and making it playable

A picture alone is not a playable map. A playable map has a grid that sits
on the picture's squares, walls on every wall the picture shows, doors and
windows in their gaps, secret doors where the text puts them, lights on its
light sources, and regions for its hazards. Bring the map in, then work
through the checklist at the end of this section.

### Where the map comes from

| Source | How it comes in | What it brings |
|---|---|---|
| Universal VTT (`.dd2vtt`, `.df2vtt`, `.uvtt`) | `kraken_open_adventure` with `path` | One scene: picture, grid, walls, doors (every portal is a door), lights |
| Foundry adventure bundle (`.zip` with `bundle.json`) | `kraken_open_adventure` with `path` (a folder of bundles: one adventure of them all) | Every scene: picture, grid, walls with their senses, doors, lights, tokens, tiles, notes as map pins; its music into the sound library |
| Foundry module (installed in Foundry's `Data/modules`, or its `.zip`) | `kraken_packs` `foundry` lists them, `foundry-make` makes a pack | A `.kpack`: maps keep walls, doors, lights, sounds and pins; journals become story; creatures and items |
| Fantasy Grounds module or campaign | Table: `kraken_open_fg_module` (an active book). Map Studio: `fgmaps`, then `fgopen` | Picture, walls (doors, see-through and one-way walls), lights, grid; on the table also FX layers and map pins to the story and encounters |
| A picture in a book or pack (a PDF made a pack, an FG book) | `kraken_books` `contents` lists its pictures; `kraken_image` `make` (book, file) | The picture as one of the campaign's own maps, open in the image window; nothing else |
| A loose picture (`.png`, `.jpg`, `.webp`, `.gif`) | `kraken_open_adventure` with `path` | One scene with a 100 px grid and nothing on it |

`kraken_foundry_import` takes one exported Foundry document (an Actor, Item
or JournalEntry), never a scene. See `docs/adapting-content.md` section 4 for
the GM's side of map imports, and `skills/pdf-to-kpack/SKILL.md` for turning
a PDF into a pack whose pictures can then be made maps.

Imports from other VTTs come with most of their setup. Still check every
item of the checklist: a UVTT file has no windows or secret doors (all its
portals are plain doors), and a picture from a PDF has nothing at all.

### Two ways to work on the picture

**A. On the table (any map, any source).** With the map open on the table,
or in the image window (`kraken_image` `open`, then the map tools work on it
while it is open), use the table's tools. Their `col`/`row`/`cells`/`rect`
follow the grid, offset and cell height included.

**B. In Map Studio (to paint art onto it as well).** Open the picture in the
image window (`kraken_image` `make` for a book's picture, or `open` with
`book` and `name`, or `own: true` and `file` for one of the campaign's own
maps), then `kraken_image` `studio`. Map Studio opens it with the picture
locked on the "Map picture" layer and the walls, lights, regions, sounds and
grid the table has. Work with `kraken_map_studio`, then `kraken` (into
`open`) writes it all back into that image. Squares follow the grid, offset
and cell height included ("Before you start").

`kraken_map_studio` `open` with `file` also takes a picture (`.png`, `.jpg`,
`.webp`: a new map in Map Studio with it locked on the "Map picture" layer,
as the Open menu's Map picture; `grid` px per square, else guessed from the
picture, `gridKnown: false` meaning 50 px until you set it with `grid`) and
a Universal VTT file (`.dd2vtt`, `.df2vtt`, `.uvtt`: its picture, grid,
walls, doors and lights). Such a map is Map Studio's own, not yet one of the
campaign's: `kraken` with `into: "new"` makes it a scene on the table.

### Checklist: making a picture playable

1. **Line up the grid.** Zoom into the picture and find one square drawn in
   it. Give its corners in picture pixels:
   `kraken_scene_settings` `{"grid": {"square": {"x1": 212, "y1": 140, "x2":
   282, "y2": 210}}}` sets size and offset from that box (the same as the
   Grid tab's draw tool; `linked: false` for cells that are not square). Or
   set `size`, `offsetX`, `offsetY` (and `sizeY`) directly. Set `distance`
   (feet per square) and `units` if the map is not 5 ft squares. In Map
   Studio: `grid` with `size`, `offsetX`, `offsetY`, `sizeY`, `distance`.
   Check: `kraken_map` gives `cols` and `rows`; they should match the
   squares you count in the picture. Lines that drift across the map mean
   the size is a fraction off: measure a box of 5 or 10 squares and divide.
2. **Walls.** Trace every wall the picture shows, on its centre line.
   Table: `kraken_wall` `add` with `cells` (`[[col, row], ...]`, grid
   corners, offset and cell height followed; not on a hex grid) for walls on the grid, or `points` (`[x1, y1, x2, y2, ...]`
   scene pixels) for walls off it; `closed: true` joins the last point to
   the first. Map Studio: `wall` without `art` (`type: "wall"`); the editor's
   Walls tool also has "Trace walls from a picture" for the GM to sample a
   wall and accept matching runs. Leave a gap at every door and window.
3. **Doors.** Table: `kraken_wall` `add` with `kind: "door"` across each gap
   (two points); `kraken_door` sets `state` (open, closed, locked) and its
   `kind` (wood, metal, rusty, oiled, grate) for the right sound. Map
   Studio: `door` with `from`/`to` (`art: false` keeps the picture's own door
   art clean).
4. **Windows.** Table: `kind: "window"` (blocks movement, lets sight
   through; `windowStyle: "proximity"` lets sight through only within 2
   squares). Map Studio: `door` with `kind: "window"` and `art: false`.
   Turn a UVTT portal that is really a window into one with `kraken_wall`
   `update` `kind: "window"`.
5. **Secret doors.** Table: `kind: "secret"`; players never see it until
   `kraken_door` `found: true`. Map Studio: `door` `kind: "secret"`.
6. **Other walls.** Rubble and foliage: `terrain` (closed shape). Glass, a
   ledge, a pit's edge: `invisible`. Curtains: `illusion`. A lever-worked
   gate: `toggle`. Columns and boulders: a small closed wall round each.
7. **Lights.** One on every light source the picture shows. Table:
   `kraken_light` `place` (`col`/`row` is a square's centre, or `x`/`y`
   pixels; `preset` candle, lamp, torch, lantern, light, or `bright`/`dim`
   in feet, `color`, `animation` flicker/pulse/flash/torch; `angle` and
   `rotation` for a beam; `darkness: true` for magical darkness). Map
   Studio: `light`.
8. **Darkness.** `kraken_scene_settings` `darkness` 0 (day) to 1 (pitch
   black). From 0.5 players see only lit places and what their darkvision
   reaches. Underground: 1. Outdoors at night: about 0.7.
9. **Regions.** Traps, pits, difficult terrain and teleports from the text.
   Table: `kraken_region` `add` (`kind`, `rect {col, row, cols, rows}` or
   `points`, `name`, `note`, `cost`, `to`, `trap`). Map Studio: `region`.
10. **Weather.** Table: `kraken_scene_settings` `weather` (type, intensity,
    direction) for the whole map, `kraken_fx` for layers. Map Studio:
    `weather` with `areas`.
11. **Check.** `kraken_wall` `list` (counts by kind), `kraken_map` (doors with
    state and `secret`), then the player test at the end of this skill.

## Placing NPCs and encounters

- One creature: `kraken_token_place` with `recordId` (an NPC record),
  `col`/`row` (its top-left square), `faction` (friend, neutral, foe),
  `hidden: true` until the players see it. Size comes from the record (or
  `squares`, `width`/`height`). `art` or `randomArt` (a folder such as
  `tokens/Goblins`) picks its picture. Reveal it later with
  `kraken_token_update` `hidden: false`.
- An encounter (`kraken_encounter`):
  1. `create`, then `add-npc` (`npc` record id, `count` a number or dice such
     as `1d4+1`, `faction`); or `generate` from a book's random encounter.
  2. `spots` with `squares` (`{row: [{col, row}]}`) puts a hidden token of
     that row's creature on each square and keeps the spots with the
     encounter for this map. Or set the tokens by hand and `place` keeps
     where they stand.
  3. `run` (Add to tracker) puts its NPCs on the combat tracker, using the
     tokens at its spots on this map. `end` puts its XP on the party sheet's
     Encounters, to award there.
- **Quick map:** `kraken_encounter` `quick-map` makes a picture a map, opens
  it on the table, and puts the party in one of nine zones and the
  encounter's creatures (hidden) in another: `party`, `enemies` (top-left,
  top, top-right, left, center, right, bottom-left, bottom, bottom-right;
  default bottom-left and top-right). The picture: `book` + `file`, `own` +
  `file`, `picturePath`, or none for the map open now.
- A book's encounter (from an FG module): `kraken_library` `battle` puts its
  NPCs on the tracker and, when its map is open, their tokens where the book
  placed them, hidden.
- In the GM's window: dragging a creature from the combat tracker onto the
  map places its token there; dragging a tracker side places all of it in
  formation; the map's Tokens tray lists characters only. Dragging a record
  from the Records list onto the map makes a **pin** linked to it, not a
  token.
- Map Studio's play test can stand characters on a map (`render` `party`),
  but it does not place NPC tokens: place them on the table.

## Links on maps: pins

A map pin is a medallion on the map that opens what it links to. Each kind
has its own colour and glyph (story, map, encounter, creature, parcel, item,
quest, table, sound, note, location, character).

- **Make one.** `kraken_label` `add` with `col`/`row` (or `x`/`y`),
  `text`, `icon: "pin"` and `link`:
  - `{kind: "record", id}`: any campaign record: a story entry, a parcel, a
    table, an encounter, an NPC, an item, a quest, a map;
  - `{kind: "note", id}`: one of the GM's notes;
  - `{kind: "book", id: "<book>|<page>"}`: a book's page (`id: "<book>"` for
    the book itself);
  - `{kind: "picture", id: "<book>|<file>"}`: a book's picture or map;
  - `{kind: "sound", id}`: a sound or a sound folder (`kraken_sound` `list`);
  - `{kind: "fg", id}`: a book's record path (`reference.refmanualdata.x@Book`,
    `battle.x@Book`, `image.x@Book`...), as book maps bring them.
  `group` puts it in a layer group (made if new). `icon` may also be `trap`,
  `door` or `chest` for a plain marker. `number` places numbered keys.
- **Or drag one.** The GM drags any record or note (from the Records list, a
  quick slot, a sheet's link), a book page (its anchor, or the contents), a
  book picture, or a sound (the Sound window, a quick slot, a book's sound)
  onto the map: a pin linked to it lands where it falls. Two exceptions: an
  **ambience** sound dropped becomes a placed sound there (next section), and
  a book picture dropped while the map editor's **Images** tab is open becomes
  an image layer there (as a picture file dropped there does).
- **What a click does.** A record pin opens the record's window: a story
  entry to read, a parcel (hand it out with `kraken_parcel` `party` or
  `character`), a table (roll it with `kraken_table` `roll`), an encounter
  (`kraken_encounter` `run`), an NPC's sheet. A note pin opens the note. A
  book page pin opens the book at that page; a book encounter pin asks the
  GM to put it on the combat tracker; a book map pin and a book picture pin
  open the picture (the GM's image window). A sound pin plays its sound: the
  GM's click for the table (a second click stops it), a player's click on
  that player's own screen only (so a player hears it only when the GM made
  the pin public). A book's own FG sound pin plays Maelstrom's sound of its
  name, if one fits.
- **Players.** Pins (a label with a link or the pin icon) are the GM's
  alone. A player gets a pin only when it is `public: true`
  (`kraken_label` `update`), not hidden, in a layer group players see, and
  not under the mask; its link opens for them only if they may open that
  record (share it: `kraken_record_update` `visibility`). Plain text and
  numbered keys with no link **are** sent to players unless `hidden` or in a
  group players do not see: put GM-only keys in such a group. The map's Pins
  button shows or hides all pins.
- **Sound links.** A sound pin is a button to play a sound; a placed sound
  (next section) loops by itself, heard near it.
- Map Studio has no pins: add them on the table after Save to Kraken (they
  stay when Map Studio saves into the map again).

## Sounds on maps

Four kinds of sound belong to a map:

1. **Placed sounds (ambience areas).** A library sound loops at a point.
   Each player hears it while one of their tokens is within its `radius`
   (feet): louder nearer, quieter and muffled through walls that stop sound
   (an open door lets it through). Each player's browser plays it; the GM
   hears them in the player vision preview (`kraken_image` `preview`).
   - Map Studio: `sound` (`at`, `sound`, `radius` default 30, `volume` 0 to
     1 default 0.8, `name`, `on`). Save to Kraken puts them in the scene's
     placed sounds; `export` writes them in `walls.json`.
   - Table: `kraken_map_sound` `add` (`sound`, `col`/`row` or `x`/`y`,
     `radius`, `volume`, `name`), `update` (`id`, `on: false` silences it),
     `remove`; `list` with `player` says what that player hears now. In the
     GM's window: Scene settings, "Sounds on this map".
   - Find sounds with `kraken_sound` `list` (`kind: "ambience"` for loops).
     Drips in a cave, a fire's crackle by the hearth, surf on a shore, a
     crowd in the market.
2. **The scene's own sound.** `kraken_sound` `scene` with `do: "keep"` makes
   what plays now (music and ambience) the scene's own, started whenever the
   scene is opened; `clear` drops it.
3. **Door sounds.** A door plays its sound for every seat when it opens or
   closes: `kraken_door` `kind` (wood, metal, rusty, oiled, grate) picks
   `sfx/Doors/<Kind>/<Open|Close>`, or `openSound`/`closeSound` give the door
   its own.
4. **Trap sounds.** A sprung trap plays `sfx/Effects/Traps/<Pit|Spikes|Darts|Boulder|Sprung>`
   to every seat.

There are no sounds triggered by entering a region other than traps.

## Play-test checklist: the player's seat

Do this on the table, after Save to Kraken or after setting up an imported
map. What the GM sees (walls, doors, lights, regions, pins) is not what a
player gets. A player's browser is sent:

- the picture and the grid;
- light as a glow, and only the lights that reach what their tokens see;
  walls are never sent (sight and movement are worked out by the host);
- the doors their tokens see, as controls they can use; a secret door only
  once it is found;
- nothing in the dark beyond their tokens' sight. Sight in the dark comes
  from the character's game: darkvision, blindsight, truesight, Devil's
  Sight, twilight or low-light vision from its senses line, AD&D 2E
  infravision and Basic Fantasy darkvision in feet, and a token's own
  `vision` (feet) over its character's;
- what they have explored before, dimly (fog of war);
- traps and pits only when the GM reveals one (`kraken_region` `update`
  `revealed: true`): its outline, nothing of what it does;
- pins only when public; tokens only when not hidden and in sight.

Checklist:

1. **Sight is on.** `kraken_line_of_sight` (`on: true` is the default).
   Share the map: `kraken_map` `share: true` (or `kraken_image` `play` for
   an image).
2. **A test character.** Place a character's token at the entrance
   (`kraken_token_place` `recordId`). Give it the party's real light
   (`kraken_token_update` `light`: torch, lantern, none) and vision.
3. **What they see.** `kraken_line_of_sight` `player` (that player's name):
   the tokens and doors shown, and how much is explored. Or turn on the
   GM's player view: `kraken_image` `preview` `on: true`, or `test`
   `on: true` for a play test with a test token.
4. **Walls hold.** Move the token through the map as its owner would:
   `kraken_token_move` with `asPlayer: true` (walls and closed doors stop it;
   the answer says so). Try to walk through every wall line next to a door.
5. **Doors.** Closed doors hide the next room; `kraken_door` `state: "open"`
   shows it, and its sound plays. Locked doors stay shut for players.
6. **Windows.** The room beyond a window is seen but cannot be walked into.
7. **Secret doors.** Not shown and not usable until `found: true`; then a
   normal door.
8. **Light.** Each light source glows where the picture shows it; dark
   places stay dark. At darkness 0.5 or more, a token with no darkvision
   sees only lit places; a darkvision token sees its range (in grey).
9. **Traps and regions.** Step on a trap with `asPlayer`: the token stops
   and is held; `kraken_region` `held` lists it, `apply` or `release` lets it
   go. Difficult terrain counts double on `kraken_ruler`. A teleport moves
   the token to its destination.
10. **Sounds.** `kraken_map_sound` `list` `player`: the token near a sound
    hears it, far away it does not, through a wall it is quieter.
11. **Pins and text.** The pins meant for players are public and their
    records shared; everything else (encounters, GM notes) is not. Text and
    numbered keys the players should not read are hidden or in a GM-only
    group.
12. **NPCs.** Hidden tokens are not seen; revealed ones are seen only when in
    sight.
13. **Clean up.** Remove the test token (`kraken_token_remove`), reset what
    the test explored (`kraken_line_of_sight` `resetExplored: "*"`), close
    doors (`kraken_wall` `close_doors`), turn off `preview`/`test`.

## The shipped art

What exists, by theme (names as `library` gives them; `_end` pictures are
wall end caps the Wall tool uses by itself). Kraken Map Art has about 300
pictures, Battle Map Forge 60, Maelstrom Assets about 520.

**Kraken Map Art**

- Floors (tile): Flagstone, Flagstone cracked / mossy, Cobblestone, Stone
  tiles, Stone tiles ruined, Marble checker, Marble cracked, Sandstone tiles,
  Dungeon stone, Brick floor, Mosaic, Wood planks, Wood planks broken, Old
  planks, Parquet, Cave floor.
- Ground and water (tile): Grass, Dry grass, Dirt, Mud, Gravel, Clay, Sand,
  Beach sand, Snow, Forest floor, Moss, Swamp, Shallow water, Deep water,
  Ocean, Murky water, Ice, Lava.
- Walls (wall art): Stone wall (plain, mossy, ruined), Dungeon wall (plain,
  crumbling), Sandstone, Marble (plain, cracked), Brick (plain, damaged),
  Fieldstone (plain, tumbled), Cave wall (plain, narrow), Ice wall, Wooden
  wall (plain, rotten), Palisade (plain, broken), Timber and plaster, Hedge
  (plain, overgrown, dead), Iron fence and Wooden fence (each also broken).
- Paths (wall art, no line of sight): Dirt road, Muddy track, Gravel path,
  Cobblestone road, Sand path, Stream, River, River rocky, Swamp channel,
  Lava flow, Shoreline, Boardwalk (plain, broken).
- Doors and windows: Door wooden / wooden open / wooden broken / old / iron,
  Double door, Double door iron, Portcullis, Secret door, Window, Window
  wide, Window broken, Arrow slit.
- Lights: Torch, Brazier, Lantern, Candle, Candles, Candelabra, Campfire,
  and spent ones (Torch burnt out, Lantern broken, Candles melted, Brazier
  tipped over, Campfire cold).
- Furniture: tables (tavern, round, banquet, laid, dark wood, broken, tipped
  over), chairs, armchair, stools, benches, beds (single, double, rotten,
  blue), chests (plain, open with gold, iron, red, broken open), barrels,
  crates, sacks, bookshelf (and toppled), books scattered, desk (and
  wrecked), wardrobe, throne (and broken), altar (and desecrated), cauldron,
  anvil, weapon rack, well (and ruined), rugs, carpet runners, tapestries,
  fireplace.
- Plants and trees: oak, small oak, pine, dead, palm, autumn, willow, fallen
  tree; bushes (flowering, berry, dead, trampled), fern, flowers, mushrooms,
  reeds, lily pads, grass tuft.
- Shore and sea: crabs, shells, starfish, seaweed, driftwood, anchor,
  fishing net, rowboats (and wrecks), sailboat, ship wrecks, washed-up
  barrels.
- Terrain and scatter: boulders, rocks, log, stump, bones, skeleton, rubble,
  puddle, broken pottery, blood stain, spider webs.
- Added since: a sci-fi set, a canal city's wet cobbles, dock planks, quay
  and soot-brick walls, iron bridge and gondola, barrow stones, standing
  stones and a longhouse, coffins, a sarcophagus, an open pit; canal water,
  an ironwork fence, a cliff face, quicksand, a lift shaft, floodlight mast,
  sealed case, asteroid boulders, sparking cable, water wheel, millstone,
  hand cart, beacon basket, cold brazier, corpse, alarm bell, stone slab
  door, lighthouse lamp, tidepools, alien statue, wall sconce, fungal sac.

**Battle Map Forge** (dungeon dressing, larger set pieces)

- Floors: Cavern floor, Stone floor, Cavern limestone, Stronghold ashlar,
  Temple limestone, Worn oak.
- Architecture: stairs (narrow, semicircle, wide), Portcullis, Stone column,
  Broken column, Drain channel, Masonry hearth, Open threshold, Raised dais,
  Ritual platform, Statue pedestal, Wall shrine, Wall tapestry, Wooden
  bridge, Wooden stage.
- Cavern: bone alcove, fungal shelf, mineral seep, root cache, Fungal caps,
  Root bone nest, Stalagmite rings, Web cocoons.
- Temple and tomb: Temple funerary slab, urn ledge, votive plinth, weathered
  relief; Funerary lid, Funerary reliquary, Stone altar top.
- Room sets: Alchemy tabletop, Scholar tabletop, Ritual laboratory
  apparatus, Scriptorium study, Armory floor display, Storage cache, Vestry
  offering store.
- Furniture and clutter: urn cluster, cupboard, travel chest, chair, armory
  display, hearth, supply and weapon racks; flagstone scatter, iron chain,
  ceramic vessel, rune fragment; mine cart, ore pile, rails, timber brace.

**Maelstrom Assets** (long descriptive names: search by a word)

- Floors and ground: slate flagstone, ashlar paving, mossy paving, pine,
  oak, timber and whitewashed planks, brick paving, terracotta tiles,
  cobblestones; basalt, granite and limestone cave floors, shingle, gravel,
  sand, leaf litter, grass and soil, mud and clay.
- Walls: mossy, basalt, granite, fieldstone, ashlar, boulder, brick walls,
  cave edges, oak, pine and timber walls, palisades.
- Paths: about 30 roads, lanes and trails, overlays (wagon ruts, grass
  verge, leaves), and coastlines (land left or right).
- Doors and windows: shutters (several), an open deck hatch, a threshold
  arch. Roofs: canvas stalls, market canopies, thatch, charred beams.
- Furniture and objects: market, smithy, temple and kitchen pieces, wells
  and troughs, crates and barrels (intact, smashed, floating), bridges and
  fords, mine cart.
- Plants, animals and tracks: tree crowns of many kinds, ferns, brambles,
  snow and desert plants, animals seen from above, tracks in mud, sand and
  snow.
- Shore and sea: piers, boats, canoes, rafts, flotsam, coral, sea life.
- Effects and lights: brazier, ember brazier, fireplaces, candle
  sideboard, signal-fire ring, lava.

**Still missing:** see `missing-assets.md`.

## Style recipes

**Fantasy dungeon or barrow.** Rock fill (`Cave floor`, opacity 0.2) on a
dark background; `Dungeon stone` halls, `Flagstone, cracked` passages and
tombs (dimmed), `Dungeon wall` / `Dungeon wall, crumbling`; `Stone column`,
`Temple funerary slab`, `Altar, desecrated` on a `Raised dais`, `Brazier`
with flickering ember light, `Bones, scattered`, `Spider web, corner`,
`Blood stain`, `Rubble`; night ambient; `myst` smoke where fires burn.

**Natural cave.** Polygons with feather 0.4 to 1 in `Cave floor`, `Gravel`,
`Mud`; `Cave wall` or `Cave wall, narrow` along irregular paths (off-grid is
fine for caves); `Stalagmite rings`, `Fungal caps`, `Cavern mineral seep`,
`Boulder`, `Rocks`; `Deep water` or `Murky water` pools (feathered, opacity
0.7) or `water` with a preset; `glow` lights on fungus; a drips `sound`.

**Wilderness.** `Grass` or `Forest floor` fill at full opacity; `Dirt road`
or `Stream` as wall art with `los: false` (paths: `library` marks them);
trees (`Tree, oak`, `Tree, pine`) as props on a `trees` layer made last (on
top); `Bush`, `Fern`, `Flowers`, `Log`, `Boulder`; `Campfire` with light;
`sunlight`, `dusk` or `moonlight` ambient; rain in an area.

**Town, tavern, canal city.** `Cobblestone` streets, `Wood planks` and
`Parquet` interiors, `Timber and plaster wall` and `Brick wall`, furniture
(`Table, tavern`, `Table, round`, `Chair`, `Bench`, `Stool`), `Fireplace`,
`Barrels`, `Crates`, `Sacks`. Water: `Deep water` channels, `Boardwalk` as a
path. A canal city: `Wet cobbles`, `Soot brick wall`, `Quay wall` along the
water (update its line-of-sight wall to `type: "invisible"`, so it stops
feet but not eyes), `Dock planks` jetties, `Gondola`, `Iron bridge`
(`scripts/studio-map-counting-house.mjs`).

**Starship, derelict, space station.** Kraken Map Art has a sci-fi set (see
`missing-assets.md`, "Made"): `Hull plating` round the rooms on a near-black
background, `Deck plating` (dimmed to about 0.7), `Deck plating, worn` and
`Grating` floors, `Bulkhead` / `Bulkhead, damaged` / `Hull wall` walls,
`Hatch` and `Airlock door` doors, `Console` (a light source: screens glow),
`Bridge console row`, `Captain's chair`, cryo pods, `Reactor core`, cargo
containers, lockers, bunks, med beds, `Pipes, straight` along walls,
`Wreckage scatter`, `Scorch mark`. `scripts/studio-map-silent-hulk.mjs` is a
worked example. Do not paint a ship from dungeon flagstones.

## Quality rules

- No flat empty floors: every room has props, and floors have some variation
  (a second floor, a feathered patch, a worn path).
- Consistent scale: props at their own size on the grid unless there is a
  reason (`width` 0.5 to 2 squares for furniture).
- Walls exactly on the art: wall art and its line of sight come together
  from `wall`; plain line-of-sight walls only where art already shows a wall
  (columns, rubble, the edge of a pit, the walls of an imported picture).
- Doors on wall lines, in gaps, the width of the gap.
- Lights on light-source art, and only there.
- Every map that players walk through passes the player's-seat checklist.
- Look at the full-size render before you call it done, and say what you
  checked. Report the files (`render`, `export`) so the user can look too.

## Gaps (what the code does not do yet)

- Save to Maelstrom carries only the time of day's darkness to the table,
  not its colour, shadows or angle (the table's scene settings have no
  such fields).
