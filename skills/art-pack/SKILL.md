---
name: art-pack
description: Make tokens, character portraits and map-making art for Maelstrom VTT (MVTT), named and organised so the GM can drop them into the right folder and MVTT finds them - the GM's Tokens and Portraits folders (with Tokens/Party), a campaign's own Assets, an art pack (.kpack) that gives new characters and creatures their pictures by Race, class, gender or creature name, and a map-art pack (.mod) for Map Studio (floors that tile, wall strips, doors, props, light sources). Use when a user asks an agent for tokens, portraits, creature art, a character art set, an art pack, or map assets for Maelstrom VTT.
---

# Making art for Maelstrom VTT: tokens, portraits and map art

Maelstrom VTT (MVTT, formerly Maelstrom VTT) is a virtual tabletop. The GM runs
it on their computer; players join in a browser. This guide says how to make
pictures for it and where each kind goes, so that MVTT finds them by itself.

Everything here was read from MVTT's code (`electron/artLibrary.cjs`,
`electron/artPacks.cjs`, `electron/campaignAssets.cjs`,
`shared/characters/art.mjs`, `electron/studio/assets.cjs`,
`studio/web/library-sort.js`). Where this guide and older notes disagree,
this guide is the one that matches the code.

The GM's folder is still named **Maelstrom VTT** (the app was renamed, the
folder was not):

- Windows: `C:\Users\<you>\Documents\Maelstrom VTT`
- Linux: `~/Documents/Maelstrom VTT`

MVTT's own data folder (used once below) is `%APPDATA%\kraken-vtt` on
Windows and `~/.config/kraken-vtt` on Linux.

## 1. Choose where the art goes

| You are making | Put it in | Who sees it | How MVTT uses it |
|---|---|---|---|
| Tokens for any campaign | `Documents/Maelstrom VTT/Tokens/` (subfolders allowed) | Every campaign's token pickers, under **My tokens** | Picked by hand; found by a creature's name; a folder can be a random set |
| The party's token (banner, flag) | `Documents/Maelstrom VTT/Tokens/Party/` | The Party sheet's token picker, under **My tokens · Party** | Picked by hand |
| Portraits for any campaign | `Documents/Maelstrom VTT/Portraits/` (subfolders allowed) | Every campaign's portrait pickers, under **My portraits** | Picked by hand; found by a creature's name; a Race subfolder is a fallback for new characters |
| Tokens or portraits for one campaign | The Assets window, **This campaign** (files land in `Documents/Maelstrom VTT/Campaigns/<campaign>/Assets/tokens` or `/portraits`) | That campaign only; it travels with the campaign's export | Picked by hand |
| A shareable set of character pairs and creature art | One `.kpack` in `Documents/Maelstrom VTT/Art Packs/` | Every campaign; character pairs only in the games they serve | New characters get a pair by Race, class and gender at random; creatures get theirs by name |
| Floors, walls, doors, props and light sources for maps | One `.mod` in a folder listed in **Settings > Map Studio art > Art packs**, or inside an art pack (`.kpack` with `"mapArt": true`) in `Documents/Maelstrom VTT/Art Packs/` | Map Studio's art library | Painted onto maps in Map Studio |

Rules of thumb:

- One picture for one GM: the Tokens or Portraits folder.
- A set to share, or art that should be chosen **automatically** for new
  characters by Race and class: an art pack.
- Art for building maps: a Map Studio pack (a `.mod`), or map art inside an
  art pack (section 5, "Map art in an art pack"). Map Studio reads an art
  pack only when its `kraken-pack.json` has `"mapArt": true`, and only its
  `images/` folder; map art is never tokens.

## 2. Tokens

### How MVTT draws a token

- A token stands on its squares and is drawn as a **circle** that fills 80%
  of them (the GM's **Token size** setting can make it 100%). Its rim is a
  coloured ring showing its side.
- The picture is clipped to that circle and **covers** it (CSS
  `object-fit: cover`): a square picture fits exactly; a wide or tall one
  loses its sides or top and bottom.
- A token that is not square (a cart 2 x 1) is a rounded rectangle, the
  picture covering it.
- The GM's **Token frame** (Settings > Tokens & Map; `kraken_table_options`
  `tokenShape`) changes that frame for every token and every seat: `circle`
  (the above, the default), `square`, `hex` (a hexagon, stretched on a token
  that is not square; the picture cut to it, the ring drawn over its edge,
  a transparent ground still showing the map; the cut does not turn with
  the token's facing) or `none` (the
  picture whole, `object-fit: contain`, no ring; a token with no picture
  keeps its disc). Paint for the circle: a round token reads in every frame,
  and with `none` its transparent corners show the map.
- Where the picture is transparent, the map shows through (the disc behind a
  picture is transparent). A creature cut out on a transparent ground reads
  as a figure standing on the map.
- **Facing** is degrees clockwise from **up**; the picture is turned with
  it. A top-down figure should face the **top** of the picture.
- **Art scale** (the GM's token menu, 0.2 to 4): above 1 the picture is
  drawn at that scale, centred, over the ring and **not clipped**. Top-down
  figures whose weapons or wings reach past the square look right at about
  2 to 2.5. **For all** sets it for every token of that creature.

### What to make

- **Square.** 512 x 512 pixels is the standard (MVTT's own character tokens
  are 512; its creature tokens are 1254). 256 is the smallest that stays
  sharp when zoomed in.
- **WebP or PNG with real transparency** (an alpha channel). JPEG has no
  transparency; use it only for a picture that fills the whole square. A
  painted checkerboard is not transparency.
- **WebM** for an animated token (it plays muted and loops). GIF is read too.
- Two styles work:
  1. **Portrait in a ring:** the face from a portrait, cut to a circle with a
     thin ring, transparent outside the circle. MVTT's character and creature
     tokens are made this way. `scripts/make-token.py <portrait> <token.png>`
     in the MVTT repository makes one (Python with Pillow): it crops the face
     from the upper middle and adds a dark rim and a gold ring at 512 px.
  2. **Top-down figure:** the creature seen from above, on a transparent
     ground, facing the top, filling about 90% of the square. Use Art scale
     when it should spill past its square.
- Keep everything important inside the centred circle. Corners are cut off.
- No text, no numbers, no frames other than the ring.
- A large creature uses the **same** square picture; MVTT scales it to the
  token's squares.

### Naming tokens so MVTT finds them

MVTT reads meaning from the **file name** (without its extension).

**A creature by name.** When a creature (an NPC, a monster from a book) has
no picture of its own, MVTT looks for one, in this order:

1. Art **named for it exactly**: the file name, without a trailing
   `_Token`, `_Portrait`, a variant code or a number, is the creature's name.
   For a creature called `Mire Wight` all of these match:
   `Mire Wight.webp`, `Mire Wight_Token.webp`, `Mire Wight 01.webp`,
   `Mire_Wight_A1_Medium_Undead_01.webp`. Parentheses count:
   `Sprackle (Lesser)_Token.webp`. Its portrait is found the same way in the
   portrait folders (`Mire Wight_Portrait.webp`). When several pictures
   match exactly, MVTT picks one of them (the same one for the same
   creature every time), except that pictures in MVTT's data folder
   (`assets/tokens/Creatures`, `assets/portraits/Creatures`) win over all
   others.
2. Creature art in an art pack (`creatures/tokens/<Name>_Token.webp`, see
   section 4), found by the words of its name ("Adult Red Dragon" finds
   `Red Dragon, Adult`).
3. A face from the character art by the Race its name shows ("Goblin
   Sentry": a goblin).
4. Any token whose name holds every word of the creature's name ("Fire
   Beetle" finds `Giant Fire Beetle`). Never a file whose name has
   `placeholder` in it.

So: **name a creature's token after the creature, singular, in plain words**
(`Owlbear.webp`, `Giant Fire Beetle.webp`), and its portrait
`<Name>_Portrait.webp`. Several looks of one creature: `Goblin 01.webp`,
`Goblin 02.webp`; each creature gets one of them, the same one every time.

**A random set.** A folder can be a set each placed token draws from at
random (ten goblins, not all alike). Make `Tokens/Goblins/` with several
pictures; the GM opens a creature token's menu, the folder button, and picks
the folder. An agent does the same with `kraken_token_update`
(`randomArt: "mine/tokens/Goblins"`, `forRecord: true`). A wildcard works
too: `mine/tokens/Goblins/goblin-*.webp`.

**A character by Race and class.** New characters first get a pair from the
art packs (section 4). When no pair fits, MVTT takes a picture from a folder
**named for the Race** whose file name holds the class:
`Portraits/Dwarf/Dwarf Cleric.webp` and `Tokens/Dwarf/Dwarf Cleric.webp`. The
portrait and token pickers also open on the character's Race folder.

### Folders and limits

- `Tokens/` and `Portraits/`: PNG, WebP, JPEG, GIF or WebM. Subfolders are
  read up to six levels deep, at most 5000 files per folder tree. Only the
  **first** subfolder level becomes a group in the picker
  (`Tokens/Creatures/Undead/x.webp` is listed under **My tokens · Creatures**).
- A picture's id is its path: `mine/tokens/<subfolder>/<file>` and
  `mine/portraits/<subfolder>/<file>`. Renaming or moving a file changes its
  id, and anything that used the old id loses its picture.
- `Tokens/Party/` holds banners, flags and group pictures. The Party sheet's
  token picker opens on MVTT's own party tokens; yours are beside them under
  **My tokens · Party**.
- MVTT reads the folders again every 30 seconds, or at once on **Folders >
  Refresh** (`kraken_folders` `action: "refresh"`).

## 3. Portraits

- **Square, 1024 x 1024** (512 at least), the face and shoulders centred,
  the eyes about a third of the way down. MVTT shows portraits in square
  frames and round chips, cropped to fill (`object-fit: cover`), so a tall
  picture loses its top and bottom and a corner is never seen in a chip.
- WebP, PNG or JPEG; a background is fine (no transparency needed).
- An animated portrait is a WebM (about 720 px, VP9, no sound); it plays
  muted and loops.
- Painterly tabletop RPG art, a dark or quiet background, no text, no frame,
  no border.
- Name it as it should be listed (`Mira Holt.webp`), or after a creature
  (`Mire Wight_Portrait.webp`) so creatures find it.
- Pair it with a token made from the same picture (section 2).

## 4. Art packs (.kpack)

An art pack is one zip file with the extension `.kpack`, read in place
(nothing is unpacked). MVTT's own four (Monsters, Fantasy Characters, Sci-fi
Characters, Horror & Modern Characters) are art packs. A GM can make their
own and share it as one file.

### Where it goes and how it is shared

1. The GM puts the `.kpack` in `Documents/Maelstrom VTT/Art Packs/`.
2. MVTT reads that folder with the art library (every 30 seconds, or at once
   on **Folders > Refresh**). Taking the file out takes its pictures away.
3. To share it, send the one file. Copying the Art Packs folder to another
   computer brings the art along.

The **start screen's Art packs** (and the Windows installer's Art packs page,
and `kraken_art_packs`) download only MVTT's four packs, from the
`art-packs` release on GitHub, by these exact file names:
`Maelstrom-Art-Monsters.kpack`, `Maelstrom-Art-Fantasy-Characters.kpack`,
`Maelstrom-Art-Scifi-Characters.kpack`,
`Maelstrom-Art-Horror-Modern-Characters.kpack`. Give your pack a different
file name, or the start screen will think that pack is installed.

### What is inside

```text
My Mire Folk.kpack                   (a zip)
├── kraken-pack.json                 required
├── characters/manifest.json         character pairs (optional)
├── characters/review.json           portraits not picked by themselves (optional)
├── characters/<path from the manifest>_Portrait.webp, _Token.webp
├── creatures/portraits/<Name>_Portrait.webp
└── creatures/tokens/<Name>_Token.webp
```

`kraken-pack.json`. MVTT requires `"kind": "art-pack"`; a `.kpack` with any
other kind is not read as art. The other fields describe the pack for
people; write them as MVTT's own packs do:

```json
{ "format": "kraken-pack", "version": 3, "kind": "art-pack", "id": "mire-folk",
  "name": "Mire Folk Art", "title": "Mire Folk", "blurb": "Swamp people and their beasts",
  "author": "<you>", "pairs": 2, "creatures": 1, "made": "2026-12-04T00:00:00.000Z" }
```

`characters/manifest.json` lists every pair. A pair is a portrait and its
token of the same face:

```json
{ "format": "maelstrom-character-art", "version": 1, "pairs": [
  { "ruleset": "in_common", "race": "Tiefling", "cls": "Warlock", "gender": "Female", "name": "Ash_V1",
    "portrait": "in_common/Tiefling/Warlock/Female/Ash_V1_Portrait.webp",
    "token": "in_common/Tiefling/Warlock/Female/Ash_V1_Token.webp",
    "rulesets": ["D&D 5e (2014)", "D&D 5e (2024)", "D&D 3.5e", "Castles & Crusades"] }
] }
```

- `portrait`, `token` (and `animated`, an optional WebM of the portrait) are
  paths **inside `characters/`**. The files must be **WebP** (MVTT serves
  pair pictures as WebP). Lay them out
  `<ruleset>/<Race>/<Class>/<Gender>/<Name>_Portrait.webp` and `_Token.webp`.
- `race`, `cls` (class or role) and `gender` (`Female` or `Male`) are what a
  new character is matched on: Race, class and gender first, then Race and
  class, then Race and gender, then Race. Spell the Race and class as the
  game's character wizard does (`Half-Elf`, `Magic-User`). Make two or more
  faces of each Race, class and gender, so characters do not all look alike.
- `name` tells faces apart (shown in the picker).
- **Which games see a pair.** The pickers of a campaign list only the pairs
  that serve its game. `rulesets` uses the **art library's system names**,
  not the campaign's game names. The campaign games and the names they
  accept (`shared/characters/art.mjs`, `ART_RULESETS`):

  | Campaign game | `rulesets` names that serve it |
  |---|---|
  | D&D 5E, Descending Darkness | `D&D 5e (2014)`, `D&D 5e (2024)` |
  | D&D 3.5E | `D&D 3.5e`, `D&D 3.0e` |
  | AD&D 2E | `AD&D 2e`, `AD&D 1e` |
  | Castles & Crusades | `Castles & Crusades` |
  | Traveller | `Traveller 2e (2022)` |
  | Forged in the Dark | `Blades in the Dark` |
  | Basic Fantasy | `Old School Essentials`, `D&D Basic (B/X)` |
  | D&D BECMI | `D&D BECMI Basic`, `D&D BECMI Expert`, `D&D BECMI Companion`, `D&D BECMI Master`, `D&D BECMI / Rules Cyclopedia`, `D&D Immortals Rules` |
  | Apeira Astra | `Starfinder 1e`, `Starfinder 2e` |
  | Any other game (Cairn, Fate, Ironsworn, Worldbuilding...) | only pairs whose `ruleset` is `in_common` |

  A pair with `"ruleset": "in_common"` serves every game **not** in the
  table; for a game in the table it must also list that game's names in
  `rulesets`. A pair is still used as a creature's face in any game.
- `characters/review.json` (optional):
  `{ "notLikeRace": { "<portrait path>": "why" } }`. Those portraits are
  never picked automatically, but the pickers still offer them.

Creature art:

- `creatures/tokens/<Name>_Token.webp` and
  `creatures/portraits/<Name>_Portrait.webp`, directly in those folders (no
  subfolders). PNG works too; WebP is smaller.
- The portrait is found from the token by replacing `_Token` with
  `_Portrait`: keep both suffixes exactly so.
- `<Name>` is the creature's name as books write it (`Bog Hag`,
  `Red Dragon, Adult`, `Elemental (Fire)`).
- MVTT's Monsters pack already uses names like `Aboleth_Token.webp`. A file
  with the same path in two packs is taken from the first (loose folders
  first, then packs by file name), so use names MVTT's packs do not have.
  To replace one of MVTT's own creatures for certain, put the pictures in
  MVTT's data folder, `assets/tokens/Creatures/<Name>_Token.webp` and
  `assets/portraits/Creatures/<Name>_Portrait.webp`, or name a file in
  `Tokens/` or `Portraits/` for the creature: the GM's own picture of that
  exact name wins over MVTT's creature art.

### Building the zip

- A plain zip (not zip64: under 4 GB and 65,535 files), entries **stored**
  or deflated, UTF-8 names, forward slashes.
- Store the WebP pictures without compression (they are compressed already).
- Python: `zipfile.ZipFile(out, "w", zipfile.ZIP_STORED)`; Node: `fflate`
  `zipSync(files, { level: 0 })`.
- Do not include art you have no right to share. A pack made from a
  publisher's book stays on the GM's computer.

## 5. Map art for Map Studio (.mod)

Map Studio, MVTT's map maker, paints maps from art packs. Its library reads:

- the three packs that ship with it (`Kraken Map Art`, `Battle Map Forge`,
  `Maelstrom Assets`);
- `.mod` files in the Fantasy Grounds data folder's `modules` (when Fantasy
  Grounds is installed);
- `.mod` files in every folder listed in **Settings > Map Studio art > Art
  packs** (`kraken_studio` `action: "settings"`, `packFolders`);
- art packs (`.kpack`) in `Documents/Maelstrom VTT/Art Packs/` whose
  `kraken-pack.json` has `"mapArt": true` (see "Map art in an art pack"
  below);
- Dungeondraft packs (`.dungeondraft_pack`) in the folders listed there under
  **Dungeondraft packs**;
- single pictures added with the library's **＋ (Add artwork)** button
  (one square is 100 pixels for those).

To add the GM's own map art, make a `.mod` and put it in a folder of its own
(for example `Documents/Maelstrom VTT/Map Art`, made by hand; MVTT does not make
this folder), then add that folder in **Settings > Map Studio art**. Or put
the same `images/` folder in an art pack (below), to share map art and
character art as one file. Map Studio reads its packs when it opens, when
its folders are changed in Settings, and on **Folders > Refresh**.

### The .mod format

A `.mod` is a zip:

```text
Mire Map Art.mod
├── definition.xml
├── thumbnail.png                       (optional)
└── images/
    ├── Floors/Peat bog.webp                + Peat bog.xml
    ├── Floors/Plank walk.webp              + Plank walk.xml
    ├── Walls/Reed fence.webp               + Reed fence.xml
    ├── Walls/Reed fence_end.webp           + Reed fence_end.xml
    ├── Paths/Boardwalk.webp                + Boardwalk.xml
    ├── Doors & windows/Door, reed.webp     + Door, reed.xml
    ├── Furniture/Eel trap.webp             + Eel trap.xml
    ├── Effects & lights/Peat brazier.webp  + Peat brazier.xml
    └── Plants & trees/Cattails.webp        + Cattails.xml
```

- **No `db.xml` or `client.xml`**: a module with records is an adventure, not
  an art pack, and is skipped.
- Pictures under `images/`, PNG, WebP or JPEG.
- Each picture has a **sidecar** of the same name with `.xml`, giving its
  scale in pixels per grid square:

  ```xml
  <?xml version="1.0" encoding="utf-8"?>
  <root>
    <gridsize>256,256</gridsize>
  </root>
  ```

  A picture without one counts 100 pixels per square. A pack with no
  sidecar at all is taken at **256 pixels per square** (MVTT's own scale)
  and says so: the library's tooltip and the agent's `library` mark its art
  `gridAssumed`. Give sidecars when the pack is drawn at another scale.
  (In the Fantasy Grounds `modules` folder a pack still needs at least one
  sidecar, so FG's other picture modules stay out of the library.)
- `definition.xml`, as the shipped packs have it:

  ```xml
  <?xml version="1.0" encoding="utf-8"?>
  <root version="4.1">
    <name>Mire Map Art</name>
    <displayname>Mire Map Art</displayname>
    <author>Your name</author>
    <ruleset>Any</ruleset>
  </root>
  ```
- The pack's **file name** is its name in the library (`Mire Map Art`).
  Packs with the same file name are read once (the shipped ones first), so
  never name a pack after a shipped one.

### Map art in an art pack

An art pack (section 4) can carry map art too. Add `"mapArt": true` to its
`kraken-pack.json` and an `images/` folder laid out exactly as a `.mod`'s
(kinds as folders, optional `.xml` sidecars, the same scale rules). Map
Studio then lists those pictures under the pack's file name (`Mire Folk` for
`Mire Folk.kpack`); the rest of the pack (characters, creatures) is not map
art. Without `"mapArt": true` Map Studio does not read the pack.

```json
{ "format": "kraken-pack", "version": 3, "kind": "art-pack", "id": "mire-folk",
  "name": "Mire Folk Art", "mapArt": true, "made": "2026-12-04T00:00:00.000Z" }
```

### Scale

Draw every picture of a pack at one scale. MVTT's packs use **256 pixels per
square**. A picture's size on the map, in squares, is its pixel size divided
by its `gridsize`: a 1024 x 1024 floor at 256 covers 4 x 4 squares; a
256 x 256 barrel is one square. A 5-foot square is one grid square.

### Kinds

The library sorts art into kinds by folder and name, the same for every
pack, MVTT's own and the GM's (`studio/web/library-sort.js`, first match
wins):

| Folder under `images/` or file name | Kind |
|---|---|
| a folder named after a kind (any case): `Walls`, `Doors & windows`, `Floors`, `Ground & water`, `Dungeon tiles`, `Roofs`, `Paths`, `Furniture`, `Objects`, `Items`, `Plants & trees`, `Terrain & scatter`, `Shore & sea`, `Effects & lights`, `Markers` | that kind |
| `Markers` | Markers |
| `Effects` | Effects & lights |
| `Items` | Items |
| `Walls`, `Tiles/Cave`, or a name with "wall" (not torch, shield, banner, sconce...) | Walls |
| a name with door, window, gate, portcullis, bars, hatch or threshold | Doors & windows |
| `Tiles/Roofs` | Roofs |
| `Floors` or `Backgrounds` | Floors |
| any other `Tiles/...` | Dungeon tiles |
| `Terrain Objects` | Terrain & scatter |
| a folder starting with `Forge ` | Objects |
| anything else | Other |

A kind's folder counts as the first folder under `images/` too
(`images/Furniture/Chairs/` is Furniture); the other folder rules are exact
(`images/Tiles/Roofs`). The name tests match any part of a name
(`Barstool` holds "bars" and comes out as Doors & windows when its folder is
not a kind: rename it `Stool, bar`). Art of kind Other is still found by
searching its name. Floors also get the `tiles` mark when their folder path holds
`Floors`, `Ground` or `Backgrounds`.

### Each kind of map art

- **Floors and ground.** Square, opaque, **seamless** on all four sides (a
  Map Studio floor repeats from the map's corner). 1024 x 1024 at 256 per
  square (4 x 4 squares a repeat), or 512 x 512 at 128. Check the seams: put
  four copies in a 2 x 2 grid and look where they meet. Even light, no
  shadows cast in one direction, no single object that repeats like a stamp.
- **Wall strips.** A horizontal strip, wider than tall, seamless **left to
  right**, transparent above and below the wall. MVTT's are 1024 x 64 at
  256 per square: 4 squares long, a quarter square thick. The Wall tool
  repeats it along a line, joins it at corners and gives it a line-of-sight
  wall. Every picture in a pack's `Walls` folder is a wall strip (outside
  a Walls folder, a picture whose name holds both "wall" and "brush" is one
  too). An **end cap** is a picture of the same name with `_end` in the
  same folder (`Reed fence_end`): the Wall tool puts it at the strip's open
  ends by itself, and it is not listed as a strip of its own.
- **Paths** (roads, streams, boardwalks). A strip like a wall's, in a
  `Paths` folder: the Wall tool draws it without a line-of-sight wall.
- **Doors and windows.** Seen from above, closed, transparent around it, one
  square wide: 256 x 64 at 256 per square. Put "door" or "window" (or gate,
  portcullis, bars, hatch) in the name, and keep it out of the `Items`,
  `Effects` and `Markers` folders. An open door is a picture of its own
  (`Door, reed open`).
- **Props** (furniture, crates, altars, boats). Top-down, transparent ground,
  true to scale (a table for six is about 2 x 1 squares), lit from straight
  above with a soft contact shadow at most. Put them in `Items` or in any
  folder.
- **Light sources** (torches, braziers, lanterns, candles, campfires). The
  picture only; the light itself is added in Map Studio. Name them with one
  of the words Map Studio's check knows as a light source: torch, brazier,
  lantern, candle, candelabra, campfire, fireplace, hearth, lava, lamp, fire,
  reactor, console, sparking, floodlight, beacon, sconce. Put them in
  `Effects`.
- **Terrain and scatter** (rocks, reeds, bushes, rubble). Transparent, a few
  sizes and shapes of each, in `Terrain Objects`.

All map art: top-down, no perspective, no text, no grid lines drawn in.

## 6. This campaign's own tokens and portraits

The Assets window's **This campaign** keeps tokens and portraits that belong
to one campaign. They are saved in
`Documents/Maelstrom VTT/Campaigns/<campaign name>/Assets/tokens` and
`/portraits`, listed in the pickers as **This campaign**, and go with the
campaign when it is exported. Players are sent one only when the table uses
it.

- PNG, JPEG, WebP or WebM, at most 80 MB a file (no GIF). The file's first
  bytes must match its extension.
- Add them by dropping files on **Tokens** or **Portraits** in the Assets
  window, or with `kraken_campaign_assets` (`action: "add"`, `kind:
  "tokens"` or `"portraits"`, `path`). The same picture added twice keeps one
  file; another picture with the same name is numbered.
- The ids are `@campaign/tokens/<file>` and `@campaign/portraits/<file>`.

## 7. Testing

The `kraken_*` MCP tools act on the running app. The tool steps below come
from the tools' own descriptions. A campaign must be hosted for most of them
(`kraken_status` says).

1. Put the files in place, then `kraken_folders` `{ "action": "refresh" }`.
2. `kraken_art` `{ "kind": "token", "search": "Mire" }` lists what the
   pickers show, with ids and groups (`My tokens · Creatures`,
   `Characters · Tiefling`, `Creatures`, `This campaign`).
3. Put a token on the map: `kraken_token_place` with `name` and `art` (an id
   from step 2), or with `recordId` of a creature named like your art (it
   should find its picture by itself).
4. Random sets: `kraken_token_update` with `randomArt` and `forRecord:
   true`, then place the creature a few times.
5. Characters: make one with the Race and class of your pairs
   (`kraken_build_character`, or a wizard) and see which pair it got.
6. Art packs: `kraken_art_packs` `{ "action": "list" }` shows MVTT's four;
   your own pack shows only through `kraken_art`.
7. Map art: `kraken_studio` `{ "action": "settings", "packFolders": [...] }`
   (this replaces the list: include the folders already there), then
   `kraken_map_studio` `{ "action": "library", "pack": "Mire Map Art" }`.
   Every picture should list a sensible `kind` and `squares`, wall strips
   `wallArt`, paths `path` (and `gridAssumed` when the pack has no
   sidecars). Map art in an art pack: `kraken_folders` refresh, then the
   same `library` with the art pack's file name as `pack`. Place a few on a
   new map, draw a wall with a strip, `render` it, and look.
8. `kraken_ui_screenshot` shows what the GM sees. Judge tokens on a map at
   normal zoom and zoomed in.

Without the app, in the MVTT source, a Node check reads a pack the way MVTT
does:

```js
// node check-my-pack.mjs "<folder holding the .kpack>"   (run with the MVTT repository as the current folder)
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(path.join(process.cwd(), "package.json"));
const { packsIn } = require("./electron/artPacks.cjs");
const { createArtLibrary } = require("./electron/artLibrary.cjs");
const folder = process.argv[2];
console.log(packsIn(folder).map((pack) => pack.manifest.name));
const art = createArtLibrary({ base: folder, roots: [], characters: { dir: "", ruleset: "D&D 5E", packs: folder } });
console.log(art.list("portrait").map((item) => `${item.group}: ${item.name}`));
console.log(art.creature("Bog Hag", "1", "token"));
```

## 8. Example

A swamp set for one GM, laid out for every place it can go:

```text
Documents/Maelstrom VTT/
├── Tokens/
│   ├── Party/Heron Banner.webp
│   ├── Creatures/Mire Wight.webp            found by any creature named Mire Wight
│   └── Bog Goblins/                         a random set (randomArt: mine/tokens/Bog Goblins)
│       ├── Bog Goblin 01.webp
│       ├── Bog Goblin 02.webp
│       └── Bog Goblin 03.webp
├── Portraits/
│   ├── Creatures/Mire Wight_Portrait.webp
│   └── Lizardfolk/Lizardfolk Druid.webp     fallback for a Lizardfolk Druid
├── Art Packs/
│   └── Mire Folk Art.kpack                  pairs by Race, class, gender; Bog Hag
└── Map Art/                                 added in Settings > Map Studio art
    └── Mire Map Art.mod
```

## Checklist

- [ ] Each picture is in the folder that matches its use (section 1).
- [ ] Tokens: square, 512 px, real transparency, subject inside the centred
      circle, top-down figures facing up, no text.
- [ ] Portraits: square, 1024 px, face centred, no text or frame.
- [ ] Creature art named after the creature (`<Name>.webp`,
      `<Name>_Token.webp`, `<Name>_Portrait.webp`, `<Name> 01.webp`).
- [ ] Race fallbacks in a folder named for the Race, the class in the name.
- [ ] Art pack: `kraken-pack.json` with `"kind": "art-pack"`; a file name
      unlike MVTT's four; pair pictures WebP; `rulesets` with the art
      library's names; `_Token` and `_Portrait` suffixes for creatures.
- [ ] Map pack: `.mod` (or an art pack with `"mapArt": true`), no
      `db.xml`/`client.xml`, kinds as folders under `images/`, a `gridsize`
      sidecar for every picture (or none: 256 per square assumed), one scale,
      seamless floors, wall strips in `Walls` with `_end` caps, paths in
      `Paths`, door names with "door"; folder added in Settings > Map Studio
      art (an art pack: in Art Packs).
- [ ] Nothing you have no right to share is in a pack meant for sharing.
- [ ] Checked in the app: `kraken_folders` refresh, `kraken_art`, a token
      placed, a screenshot looked at.
