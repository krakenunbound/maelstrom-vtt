# The .kpack format (format 3)

A `.kpack` is one book in one file: a rulebook, a supplement, an adventure, a
setting, a map or token pack, a set of tables. Maelstrom VTT reads it, files it
in **Modules** and **Books** by what its description says, and puts each of its
records in the sidebar list where it belongs (Story, NPCs, Items, Images,
Tables, Parcels and so on). It is Maelstrom's own format, as `.mod` is Fantasy
Grounds'.

This document is the contract. It is written for people and for AI agents
alike. To convert a PDF into a pack, follow [skills/pdf-to-kpack/SKILL.md](../skills/pdf-to-kpack/SKILL.md):
it covers extraction, review, verification and play evidence for the tested file.

The archive uses `kraken-pack.json` for compatibility. The default packs folder
is `Documents/Maelstrom VTT/Packs`.

## 1. Where packs go

Packs live in the **packs folder**, one folder per game:

```text
Documents/Maelstrom VTT/Packs/
  AD&D 2E/
    Rulesets/               AD&D 2E Players Handbook.kpack, ...
    Adventure Modules/
      A Series/             A0–A4
      B Series/             B1–B5
      I Series/             I13 AP1 ...
      N Series/             Against the Cult of the Reptile God (N1).kpack
    Supplemental Materials/
      Class & Race Handbooks/
      Accessories/
      Campaign Settings/
      OSRIC/
    Tools/                  Krits & Fumbles, One-Shot Pregens
  D&D 5E/
  Castles & Crusades/
  Any/                packs for every game (tokens, maps, art, generic tables)
  Tide Study/         Tide Almanac.kpack (the example below)
```

- The top-level folder name is the pack's `ruleset` (section 3), and packs can
  be organized freely inside nested category/series subfolders (e.g., `Rulesets`,
  `Adventure Modules`, `Supplemental Materials`, `Tools`). Maelstrom recursively
  scans nested folders up to 8 levels deep (skipping hidden dot-folders and
  `Wizards`), and the pack's own description, not its folder, decides which
  campaigns see it and where it is filed. A pack in another folder still works.
- `KRAKEN_PACKS` moves the packs folder (tests use this).
- **Adding one while playing:** put the file in its folder, or drop it on
  **Folders > Books & modules** in the GM's app (the folder button along the
  top), then **Refresh**. The table stays up and no player is disconnected.
- The other folders beside `Packs` (`Dice`, `Dice Towers`, `GM Icons`,
  `Background Decals`, `Wallpapers`, `Campaigns/<name>/Maps`) each have a
  `README.md` saying what goes in them.

## 2. What is inside

A pack is a zip file:

```text
kraken-pack.json      what the book is (section 3)
records.json          its records (section 5), [] for a pack of pictures only
navigation.json       optional Stage 5B normalized book/library navigation tree
game.json             game definition, only in the core pack defining a game (format "maelstrom-game", version 2)
thumbnail.webp        its icon in the lists (square, 256 px; optional)
images/..., tokens/..., sounds/...   its media, at any paths the records use
```

Media kept: `.png .webp .jpg .jpeg .gif .webm .mp4 .ogg .mp3 .wav .m4a`.
Records name media by their path in the zip (`images/maps/keep.webp`), or, for
another pack's file, `path@Pack Name`. Store pictures already compressed
(WebP, PNG, JPEG); the zip need not compress them again.

A pack's sounds join the GM's sound library when the pack is made active (and
when a campaign opens with it active), and stay there: a file in a `music`
folder (or a Music record) goes to Music, one whose path says loop, ambient,
atmosphere or background to Ambience, the rest to Effects, each in a folder
named for the book. The same file is never added twice. Name sound folders so
they sort themselves: `sounds/music/`, `sounds/ambience/`, `sounds/effects/`.

Packs hold books. Foundry map sets (adventure bundles), Universal VTT maps and
other content are opened another way; [adapting-content.md](adapting-content.md)
says how to bring each kind of content to Maelstrom.

The file name is not significant: Maelstrom finds a pack by the `name` inside
it, or by its file name without `.kpack`. Name the file after the book.

### Defining a game in its core book

Use format 3 in `kraken-pack.json`. For a new game, set `kind` to `rules` and add a root `game.json` with `format: "maelstrom-game"`, `version: 2`, `profile: "custom"`, a stable `id` and the exact game `name`. The loader also accepts `ruleset.json` as an alias. Supply just one definition. Supplements, adventures and books for an existing game omit both files.

- `dice.tray` lists physical slots in order. `["d6","d6"]` displays two dice. A check adds them only if its formula says `2d6`. A separate dice art pack changes their appearance.
- Keep `blank: true`. Both manual and guided characters start with `defaults` and use `derive`. Optional `wizard.steps` can collect a name, roll stats and offer book choices. Only a qualifying initial stat roll earns a `bonusRoll`.
- Test the default tray, sheet edits, skill targets, wizard steps and table access with the GM and a browser player. For player sharing via **Modules**, include a readable non-adventure book with a contents entry and a page. A record-only pack has no **Players** checkbox.

See [the three-file example](wiki/pack-dice-and-characters.md), [v2 field reference](wiki/ruleset-reference.md) and [preset profiles](pack-games.md).

## 3. kraken-pack.json

```json
{
  "format": "kraken-pack",
  "version": 3,
  "name": "B2 The Keep on the Borderlands (AD&D 2E)",
  "title": "B2 The Keep on the Borderlands",
  "ruleset": "AD&D 2E",
  "kind": "adventure",
  "group": "B series",
  "order": "B002",
  "thumbnail": "thumbnail.webp",
  "cover": "images/cover.webp",
  "category": "Adventure",
  "author": "...",
  "hasBook": true,
  "hasStory": true,
  "records": 676,
  "contents": { "pages": 120, "story": 64, "npcs": 88, "encounters": 40, "parcels": 30, "tables": 3, "images": 31 },
  "pictures": ["images/cover.webp", "..."],
  "calendar": "greyhawk",
  "made": "2026-11-20T00:00:00.000Z",
  "from": { "kind": "pdf", "name": "B2 The Keep on the Borderlands.pdf" }
}
```

| Field | Required | Meaning |
|---|---|---|
| `format` | yes | Always `"kraken-pack"`. |
| `version` | yes | `3`. A pack in `2` is still read (its filing is worked out); below `2` is made again. A newer number than Maelstrom knows is refused. |
| `name` | yes | The book's name. Other books link to its records by this name (section 6), so never change it once others link to it. |
| `title` | yes | What the lists show. |
| `ruleset` | yes | Exact name of a built-in game or a game defined by an installed core pack. For a new game use the same spelling as `game.json` → `name` in every book of that edition. `Any` is for game-independent content. `Fate` covers both Fate games. |
| `kind` | yes (3) | Where it is filed, one of the seven kinds below. |
| `group` | no | The line or series inside its kind: `Core Rules`, `Handbooks`, `B series`, `Against the Slave Lords`, `Greyhawk`. Without it the pack sits under its kind's own name. |
| `order` | no | How it sorts within the group (a string, compared with numbers in it: `B2` before `B10`). Without it: the adventure code in its title, else its title. |
| `parent` | no | The `name` of the pack this is a part of. Parts are listed under their parent (an adventure pack's adventures). |
| `thumbnail` | no | The icon in the lists: a square picture in the zip, 256 px. Without it: `cover`, else the picture whose name says thumbnail, cover, title or front, else the first picture. |
| `cover` | no | The book's cover, full size. |
| `category` | no | A free word kept from the source (Fantasy Grounds' category). Not used for filing in format 3. |
| `author` | no | Who wrote it. |
| `hasBook` | yes | `true` when it has pages to read in **Books** (`refpage` records, or pages kept inside the `refindex`). A pack that says `true` with no pages is not listed in Books. |
| `hasStory` | yes | `true` when it has story entries (`encounter` or `story` records): an adventure. Adventures are the GM's alone. |
| `records` | yes | How many records `records.json` holds. |
| `contents` | no | How many records go to each sidebar list (section 4). |
| `pictures` | no | The media files in the zip. |
| `calendar` | no | The world's calendar it brings, one of `gregorian`, `greyhawk`, `harptos`, `mystara`, `golarion`, `imperial`, `waning`, `astra`. Making the book active switches the campaign to it. |
| `made` | no | When the pack was made (ISO date). |
| `from` | no | What it was made from (`{ "kind": "fg-module" \| "pdf" \| "kpack-make", "name": ... }`). |

### The seven kinds

| `kind` | Shown as | For |
|---|---|---|
| `rules` | Rulesets | Core rulebooks, supplements, handbooks, monster books, spell books |
| `adventure` | Adventures | Modules and adventures; group them by series |
| `setting` | Settings | Worlds, gazetteers, campaign settings |
| `maps` | Maps & Tiles | Battle maps, map packs, tiles |
| `art` | Tokens & Art | Tokens, portraits, pogs, decals, asset packs |
| `tools` | Tables & Tools | Critical and fumble tables, calendars, pregenerated characters, name lists |
| `other` | Other | Anything else |

The Modules window shows kind > group > book > parts. `shared/packs/organize.mjs`
is the code that files packs, and works out `kind`, `group` and `order` for a
format-2 pack or a Fantasy Grounds module from its category and title.

## 4. Records and the sidebar lists

Each record's `type` decides the sidebar list it appears in, as Fantasy
Grounds' sidebar does:

| Sidebar list | Record `type` | `contents` key |
|---|---|---|
| Story (Adventures) | `encounter`, `story`, `storytemplate` | `story` |
| Encounters | `battle`, `battlerandom` | `encounters` |
| NPCs | `npc` | `npcs` |
| Items | `item` | `items` |
| Parcels | `treasureparcels` | `parcels` |
| Tables | `tables` | `tables` |
| Images (and maps) | `image` | `images` |
| Quests | `quest` | `quests` |
| Vehicles | `vehicle` | `vehicles` |
| Locations | `location` | `locations` |
| Books (pages) | `refpage`, with one `refindex` (the contents) | `pages` |
| Spells | `spell`, `spelldesc`, `spelllists` | `spells` |
| Character options | `class`, `race`, `feat`, `skill`, `specialability`, C&C's `siegepackage`, `siegepower` | `classes`, `races`, `feats`, `skills` |
| Characters | `pregencharsheet` | `characters` |
| A game's own | Castles & Crusades `siegegame`; Ironsworn and Starforged `ironasset`, `ironmove`, `ironoracle`, `irondelve`; Fate `fateskill`, `fatestunt`; Forged in the Dark `playbook`, `crewtype`, `forgedtable`; Cairn `cairntable`; 5E `background`, `race_subrace`, `class_specialization`, `itemtemplate` | `other` |
| Other | `calendar`, `license`, `hiddenstory`, `charsheet`, `effects`, `modifiers`, `lists`, anything else | `other` |

A record of a type Maelstrom does not know is kept but shown nowhere; `kpack:check` names them.

## 5. records.json

An array of records:

```json
{
  "id": "b2-the-keep-on-the-borderlands-ad-d-2e:npc.manatarms",
  "type": "npc",
  "name": "Man-at-Arms (Gate Guard)",
  "visibility": "gm",
  "source": "B2 The Keep on the Borderlands (AD&D 2E)",
  "data": { "name": "Man-at-Arms (Gate Guard)", "ac": 3, "hitDice": "1", "hp": 5, "...": "..." }
}
```

- `id`: unique in the pack: `<slug of the pack's name>:<path>`, the path being
  the record's own (`npc.manatarms`, `reference.refmanualdata.intro`). Use
  only lower-case letters, digits and hyphens in the slug.
- `type`: one of section 4's types.
- `visibility`: `gm` (the default; an adventure's records always), `all`
  (players may see it), `owner`.
- `source`: the pack's `name`.
- `data`: the record's fields. **They follow Fantasy Grounds' data shapes**
  for that ruleset (a list is an object keyed `id-00001`, `id-00002`...; a link
  is `{ "class": "...", "recordname": "path@Pack Name" }`), because the
  sheets, the tracker and the combat rules read those fields. The surest
  template for a game's NPC, item or spell is a record of the same type in one
  of that game's packs: open it with `kpack-check` or any zip tool and copy its
  shape. Every record also keeps `data.name`.

Examples of each common type, as Maelstrom's own packs hold them:

- **refpage** (a book page): `{ "name": "...", "blocks": { "id-00001": { "blocktype": "singletext", "order": 1, "text": "<p>...</p>", "frame": "blue" }, "id-00002": { "blocktype": "image", "order": 2, "caption": "...", "align": "center", "scale": 100, "image": { "layers": { "layer": { "bitmap": "images/x.webp" } } } } } }`.
  Frames: `text1`-`text5`, `blue`, `green`, `brown`, `pink`, `yellow`, `grey`,
  `sidebar`, `book`, `page`, `picture`, `noframe`. These frames are
  decoration; read-aloud text is a `<frame>` inside the text (see Text below).
  Two block frames are read-aloud themselves: `boxed` and `sea` (the whole
  block gets the GM's Read aloud button). A PDF pack made with the earlier
  guide, which put read-aloud in a `blue` (or `grey`) frame, is mended with
  `npm run repair-read-aloud -- "<pack.kpack>" [--dry]`.
- **refindex** (the book's contents, one per book). A page is either its own `refpage` record, named by the
  entry's `listlink`, or (Fantasy Grounds' newer layout) kept inside the entry itself: the entry then has the
  page's `blocks` (and `text`), and Maelstrom reads it from there. Prefer `refpage` records in a new pack:
  `{ "chapters": { "id-00000": { "name": "...", "order": 0, "subchapters": { "id-00001": { "name": "...", "order": 1, "refpages": { "id-00001": { "name": "...", "order": 1, "keywords": "...", "listlink": { "class": "reference_manualtextwide", "recordname": "reference.refmanualdata.<page>@Pack Name" } } } } } } } }`.
- **encounter** (a story entry): `{ "name": "...", "text": "<p>...</p>" }`.
- **battle** (a prepared encounter): `{ "name": "...", "npclist": { "id-00001": { "count": 2, "name": "...", "faction": "foe", "link": { "class": "npc", "recordname": "npc.x@Pack Name" }, "token": "tokens/x.png@Pack Name" } } }`.
- **npc** (a creature or person): its game's fields, plus `"picture": "images/portraits/goblin.webp"` (its
  portrait) and `"token": "tokens/goblin.webp"` (its round token), both files in the zip.
- **item**: its game's fields, plus `"picture": "images/items/sword.webp"`.

  **Every creature, NPC and item has a picture; every living creature also has a token.** The pictures travel
  in the pack, so another GM who gets it has them too. Maelstrom shows a record's own picture before anything
  else; without one it falls back to art of its kind (docs/character-art.md), which a GM without that art does
  not have. Portraits square (1024), tokens round (512, transparent outside the ring), items square, all WebP.
  Many records may share one file (every goblin of an adventure the same goblin).
- **treasureparcels**: `{ "name": "...", "coinlist": { "id-00001": { "amount": 32, "description": "SP" } }, "itemlist": { ... } }`.
- **tables**: `{ "name": "...", "dice": "d20", "resultscols": 1, "labelcol1": "...", "tablerows": { "id-00001": { "fromrange": 1, "torange": 1, "results": { "id-00001": { "result": "..." } } } } }`.
- **image** (a picture or a map): `{ "image": { "grid": "on", "gridsize": "50,50", "gridoffset": "0,0", "layers": { "layer": [ { "name": "...", "type": "image", "bitmap": "images/maps/keep.webp", "occluders": { "occluder": [ { "id": "0", "points": "x1,y1,x2,y2,..." } ] } } ] } } }`.
  Occluders are walls (with `toggleable` for doors, `hidden` for a secret
  door). A map with no walls is fine: the GM adds them in Map Studio.

### Text

Rich text is HTML-like: `<p>`, `<h>`, `<b>`, `<i>`, `<u>`, `<list><li>`,
`<table><tr><td>`, `<frame>` (boxed read-aloud text: it gets the GM's read-aloud
button), `<link class="..." recordname="...">`. Links name
their target by its record path and its pack's name: `npc.goblin@C&C Monsters & Treasure`.

## 6. Making a pack (for people and agents)

The quickest way: put the parts in a folder and run the maker.

```text
my-book/
  kraken-pack.json   { "name": "...", "title": "...", "ruleset": "D&D 5E", "kind": "adventure", "group": "...", "cover": "images/cover.webp" }
  records.json       [ ...records... ]
  images/...         pictures, maps, tokens
```

```bash
npm run kpack:make -- "my-book"
```

It counts the records and pictures, fills in `contents`, `hasBook` and
`hasStory`, works out `kind` and `group` when not given, makes the
`thumbnail.webp`, writes `Documents/Maelstrom VTT/Packs/<ruleset>/<name>.kpack`,
and checks it. Then **Folders > Refresh** in Maelstrom shows it.

`npm run kpack:check -- "path/to/Book.kpack"` checks any pack: errors stop it
being read (among them a map or picture whose file is not in the zip, and a
record that links open by a path its `data.fgPath` does not give); warnings
are worth fixing. `npm run pack-lists -- "path/to/Book.kpack"` then checks
record lookup, links and story text. A link misspelling the pack's own name fails.

### Converting a PDF

Follow [the PDF conversion procedure](../skills/pdf-to-kpack/SKILL.md) for each book. Review
the extracted pages and records against the source, run `npm run kpack:verify`
as directed, then test the candidate in a clean profile. Use the local job's
`ready: true` result for the exact tested file and complete the final handover
checks. Rebuilding invalidates previous play evidence.

Only convert books the GM owns, for the GM's own use. A book's content is its
publisher's: packs made from licensed books are never committed to the
Maelstrom repository or shared (the repository ships only open content).

## 7. Which copy is read

When a book is both a Fantasy Grounds module and a pack, the pack is read,
unless the module is newer (the GM changed it) or the pack's format is below 2.
The GM's own packs come before the packs Maelstrom ships.

## 8. Changes

- **3 (Stage 5B extensions, `@maelstrom/kpack-tools` v0.1.5, Maelstrom 1.4.2–1.4.4):** Backward-compatible shared contract with Maelstrom Core (Rust/Tauri): optional root `navigation.json` preserving normalized FG library/reference navigation targets, optional normalized `data.scene` (version 1) map geometry/lighting projection alongside legacy `data.image` layers, richer `from` provenance metadata, and standalone headless inspection/compilation/verification via `packages/kpack-tools/` (`npm run stage5b`). Hardened across 423 real FG modules and 5 live FG campaigns.
- **3** (alpha.97): `kind`, `group`, `order`, `parent`, `thumbnail`,
  `contents`; packs kept in a folder per game; `kpack-make` and `kpack-check`.
  Since alpha.97: an active pack's sounds are kept in the sound library;
  pages' map links open the map at their room.
- **2**: records in `records.json`, media at the module's paths.
