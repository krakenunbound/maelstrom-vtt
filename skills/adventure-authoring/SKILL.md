---
name: adventure-authoring
description: Write an original adventure or module directly for Maelstrom VTT (not converted from a PDF or another VTT): story entries with read-aloud text, NPCs, items, random tables, treasure parcels, maps, prepared encounters and quests, linked to each other and to the game's rules books, grouped into chapters, packed as one .kpack and checked until it plays. Also covers the in-app route (build the records in a campaign, then export them as a pack). Use it whenever a user asks an agent to write, build or package an adventure, scenario, one-shot, module or campaign content for Maelstrom.
---

# Writing an adventure for Maelstrom VTT

This file is the procedure for an **original** adventure made for Maelstrom
VTT (MVTT). Paths are from the repository root.

- Converting a **PDF** is another job: [skills/pdf-to-kpack/SKILL.md](../pdf-to-kpack/SKILL.md).
- Converting a **Fantasy Grounds module**: [skills/fg-to-kpack/SKILL.md](../fg-to-kpack/SKILL.md);
  a **Foundry VTT module**: [skills/foundry-to-kpack/SKILL.md](../foundry-to-kpack/SKILL.md)
  (both listed in `docs/adapting-content.md` section 3).
- Making **maps**: [skills/kraken-map-studio/SKILL.md](../kraken-map-studio/SKILL.md).
- The pack format itself: `docs/kpack-format.md`.

Contents: 1 Two routes · 2 What an adventure is made of · 3 Route A, write the
pack · 4 Links · 5 Text markup · 6 Chapters and order · 7 Maps and encounters
· 8 Check it · 9 Play it · 10 Route B, build it in a campaign and export ·
11 Licensing · 12 Known gaps

## 1. Two routes

| | Route A: write the pack's files | Route B: build in a campaign, then export |
|---|---|---|
| How | A folder with `kraken-pack.json`, `records.json`, pictures; `npm run kpack:make` | `kraken_*` tools (or the GM's windows) make campaign records; Modules > Export (`kraken_module_export`) writes the pack |
| Needs the app running | No (Node only) | Yes, a hosted campaign |
| Good for | Text-heavy adventures, many records, repeatable builds, version control | Maps drawn in Map Studio with walls and lights, encounters placed on maps by hand |
| Read-aloud | `<frame>` in text | Story blocks with frame `boxed` or `sea` (export writes them as `<frame>`), or `<frame>` in text |

Both can be mixed: draw the maps in a campaign (route B), export them, and
write the rest as files (route A) that link to them. Ask the user which game
the adventure is for before starting; it decides every record's fields.

## 2. What an adventure is made of

| What | Record `type` in a pack | Sidebar list | Notes |
|---|---|---|---|
| Story entry (a scene, a keyed area, a handout for the GM) | `encounter` | Story | `data.text` is formatted text |
| NPC or creature | `npc` | NPCs | The game's own fields; link the rules books' creatures instead of copying them |
| Item | `item` | Items | The game's own fields; cost in the game's coins |
| Random table | `tables` | Tables | `dice`, `tablerows` |
| Treasure | `treasureparcels` | Parcels | `coinlist`, `itemlist`; must hold something |
| Picture or map | `image` | Images | Grid, walls (`occluders`), doors |
| Prepared fight | `battle` | Encounters | `npclist`, optional `maplink` placements |
| Quest | `quest` | Quests (Records window, under the book) | `xp`, `text`, `status`. Loaded into the campaign when the book is active; drop one on the party sheet's XP tab to award it |
| Location | `location` | Locations (Records window, under the book) | `type`, `text`, `gmnotes`; the places inside it are links in its text |
| Book pages (a long read: a gazetteer, rules of the adventure) | `refpage` + one `refindex` | Books | Optional; built as the PDF skill builds pages |

Every record has `id`, `type`, `name`, `visibility`, `source`, `data`, and
**`data.name` and `data.fgPath`**. Maelstrom finds a pack's records by
`data.fgPath` (`electron/books.cjs` `read()`): a record without it is not found
by its links, and `pack-lists` fails (tested: parcels "hold nothing", tables
"no rows"). `kpack:check` warns about every record without one, and fails a
record that links open by a path its `fgPath` does not give.

- `id`: `<slug of the pack name>:<path>` (lower-case letters, digits, hyphens
  in the slug).
- `data.fgPath`: `<path>@<pack name>`, the same path. Paths are
  `<type>.<key>`: `npc.maravenn`, `encounter.e01arrival`, `image.cellar`.
- `visibility`: `gm` for an adventure's records (the default). `all` only
  for a player handout you want players to open.
- `source`: the pack's `name`.

**The game's own fields** (an NPC's AC, hit dice, attacks; an item's cost,
damage, weight) follow that game's existing packs exactly. Print real ones:

```bash
node skills/pdf-to-kpack/scripts/sample_record.mjs "<game>"          # the types its packs hold
node skills/pdf-to-kpack/scripts/sample_record.mjs "<game>" npc 3    # three real npc records
```

The tool reads the GM's packs folder. For a game Maelstrom ships, point it at
the shipped packs (`npm run build-packs` writes `games/packs/<game>/`):
`KRAKEN_PACKS=games/packs node skills/pdf-to-kpack/scripts/sample_record.mjs "<game>"`.
`games/basic-fantasy/mill-at-hobs-ford.mjs` (built to
`games/packs/Basic Fantasy/The Mill at Hob's Ford.kpack`) is a complete
original adventure to copy from: story, encounters linked to the rules book's
monsters, two maps with walls and doors, parcels.

**Pictures**: every NPC and item has a `picture` (square WebP, 1024); every
living creature also a `token` (round WebP, 512, transparent outside the
ring). The files travel in the pack. Many records may share one file.

## 3. Route A: write the pack

Use the intended game's exact `ruleset`. Leave `game.json` and `ruleset.json`
out of an adventure. The core supplies its dice, sheet and any wizard. A
table's own roll formula belongs on the table. Test it in the active book
and confirm deactivation blocks new results. Adventures stay GM-only.
See the [pack play example](../../docs/wiki/pack-dice-and-characters.md)
for the distinction between a game's tray and a roll formula.

1. **Pick the game and the pack name.** `ruleset` is exactly a game's name as
   `npm run kpack:verify -- --games` prints it (or `Any`). The `name` is
   permanent: links use it.
2. **Outline the adventure** in a scratch file: chapters, scenes, the
   creatures of each fight, the treasure, the tables, the maps. Decide every
   record's path now, so links can be written before the records exist.
3. **Make the folder**:

   ```text
   the-lantern-cellar/
     kraken-pack.json
     records.json
     images/cellar.webp, images/portraits/..., tokens/...
   ```

   ```json
   {
     "name": "The Lantern Cellar",
     "title": "The Lantern Cellar",
     "ruleset": "Basic Fantasy",
     "kind": "adventure",
     "group": "One-shots",
     "author": "Your name",
     "cover": "images/cellar.webp"
   }
   ```

   `kind` is `adventure`; `group` the series; `order` sorts within it
   (`"B2"` before `"B10"`); `parent` names a larger pack this one is a part
   of; `calendar` switches the campaign's calendar when the book is made
   active. `kpack:make` fills in the rest.
4. **Write `records.json`**: an array. A tested minimal set (it passes
   `kpack:check` and `pack-lists`):

   ```json
   [
     { "id": "the-lantern-cellar:encounter.e01arrival", "type": "encounter", "name": "01 Arrival", "visibility": "gm", "source": "The Lantern Cellar",
       "data": { "name": "01 Arrival", "fgPath": "encounter.e01arrival@The Lantern Cellar", "fgCategory": "Part One: The Inn",
         "text": "<frame>Rain drums on the inn's roof. Below the floorboards, something scratches.</frame><p>The innkeeper, <b>Mara Venn</b>, asks the party to look in the cellar. A [[/check wis 12]] hears voices under the floor.</p><h>Links</h><linklist><link class=\"imagewindow\" recordname=\"image.cellar@The Lantern Cellar\">Map: The Cellar</link><link class=\"battle\" recordname=\"battle.cellarrats@The Lantern Cellar\">Encounter: Rats in the Cellar</link><link class=\"treasureparcel\" recordname=\"treasureparcels.smugglerscache@The Lantern Cellar\">Treasure: Smugglers' Cache</link><link class=\"npc\" recordname=\"npc.maravenn@The Lantern Cellar\">Mara Venn</link><link class=\"quest\" recordname=\"quest.findthesmugglers@The Lantern Cellar\">Quest: Find the Smugglers</link></linklist>" } },
     { "id": "the-lantern-cellar:npc.maravenn", "type": "npc", "name": "Mara Venn", "visibility": "gm", "source": "The Lantern Cellar",
       "data": { "name": "Mara Venn", "fgPath": "npc.maravenn@The Lantern Cellar", "ac": "11", "hd": "1", "attacks": "1 weapon", "damage": "1d4", "saveas": "Normal Man", "morale": "7", "xp": "10", "text": "<p>The innkeeper.</p>" } },
     { "id": "the-lantern-cellar:battle.cellarrats", "type": "battle", "name": "Rats in the Cellar", "visibility": "gm", "source": "The Lantern Cellar",
       "data": { "name": "Rats in the Cellar", "fgPath": "battle.cellarrats@The Lantern Cellar",
         "npclist": { "id-00001": { "name": "Goblin", "count": 2, "faction": "foe", "link": { "class": "npc", "recordname": "npc.goblin@Basic Fantasy Game Master's Guide" } } } } },
     { "id": "the-lantern-cellar:treasureparcels.smugglerscache", "type": "treasureparcels", "name": "Smugglers' Cache", "visibility": "gm", "source": "The Lantern Cellar",
       "data": { "name": "Smugglers' Cache", "fgPath": "treasureparcels.smugglerscache@The Lantern Cellar",
         "coinlist": { "id-00001": { "description": "GP", "amount": "2d6" } }, "itemlist": { "id-00001": { "name": "Dagger", "count": 1 } } } },
     { "id": "the-lantern-cellar:tables.cellarnoises", "type": "tables", "name": "Cellar Noises", "visibility": "gm", "source": "The Lantern Cellar",
       "data": { "name": "Cellar Noises", "fgPath": "tables.cellarnoises@The Lantern Cellar", "dice": "d6", "resultscols": 1, "labelcol1": "Noise",
         "tablerows": { "id-00001": { "fromrange": 1, "torange": 3, "results": { "id-00001": { "result": "Dripping water" } } },
                        "id-00002": { "fromrange": 4, "torange": 6, "results": { "id-00001": { "result": "Whispers" } } } } } },
     { "id": "the-lantern-cellar:quest.findthesmugglers", "type": "quest", "name": "Find the Smugglers", "visibility": "gm", "source": "The Lantern Cellar",
       "data": { "name": "Find the Smugglers", "fgPath": "quest.findthesmugglers@The Lantern Cellar", "xp": 100, "text": "<p>Learn who is using the cellar.</p>" } },
     { "id": "the-lantern-cellar:image.cellar", "type": "image", "name": "The Cellar", "visibility": "gm", "source": "The Lantern Cellar",
       "data": { "name": "The Cellar", "fgPath": "image.cellar@The Lantern Cellar", "fgCategory": "Maps",
         "image": { "grid": "on", "gridsize": "100,100", "gridoffset": "0,0",
           "layers": { "layer": { "name": "The Cellar", "id": "0", "parentid": "-1", "type": "image", "bitmap": "images/cellar.webp" } } } } }
   ]
   ```

   Field notes:
   - A parcel's `amount` or `count` may be dice as text (`"2d6"`,
     `"4d4*100"`), rolled when it is handed out. Coins use the game's coin
     keys (its manifest's `party.currency`).
   - A table result may link a record (`resultlink { class, recordname }`) or
     roll another table by name (`[Other Table]`); `[2d6]` is rolled in place.
   - A battle row: `count` (a number or dice), `faction` (`friend`,
     `neutral`, `foe`), `link` to the creature; at most 20 a row.
5. **Make the pack** into a test folder first:

   ```bash
   npm run kpack:make -- "the-lantern-cellar" --out "<a scratch folder>"
   ```

   It writes `<out>/<ruleset>/<name>.kpack` and runs `kpack:check`. Without
   `--out` it writes into the GM's `Documents/Maelstrom VTT/Packs/<ruleset>/`:
   do that only when the user wants it installed. Then **Folders > Refresh** in
   Maelstrom shows it, with the table still up.
6. **Check it** (section 8), **play it** (section 9).

## 4. Links

A link in text is `<link class="<class>" recordname="<path>@<pack name>">words</link>`.

- `<path>@<pack name>`: a record of this pack or of another pack by its
  `name` (`npc.goblin@Basic Fantasy Game Master's Guide`). Link the rules
  books' standard creatures, items and spells; copy only what the adventure
  changes.
- `@*`: the first book of the same game that has the record (`npc.goblin@*`).
- `class`: what the record is. Use `encounter`, `npc`, `item`, `battle`,
  `treasureparcel`, `table`, `quest`, `imagewindow` (a picture or map),
  `reference_manualtextwide` (a book page, path
  `reference.refmanualdata.<key>`). A map link must be `imagewindow`; a
  `battle` link also opens its map placement.
- Group a scene's links at its end in `<linklist>...</linklist>` (one link a
  row): the map, the fight, the treasure, the people.
- Records link by fields too: a battle row's `link`, a table row's
  `resultlink`, a parcel item's link, all `{ "class", "recordname" }`.
- A link to a book that is not on the GM's computer opens nothing until that
  book is there and active. Say in the adventure's first entry which books to
  make active.
- Links made in the app (dragging a record into text) are
  `<link class="kraken" recordname="kraken:...">`
  (`shared/text/formatted.mjs`); do not write those by hand in a pack.

## 5. Text markup

The full markup reference, with examples, is the PDF skill's section 6
([skills/pdf-to-kpack/SKILL.md](../pdf-to-kpack/SKILL.md)); it is the same
markup. In short: story text, NPC and item descriptions, quest text use only
these tags (`shared/text/formatted.mjs` `FORMATTED_TAGS`; anything else shows as
text or is dropped):

| Tag | Use |
|---|---|
| `<p>` | Paragraphs |
| `<h>` | A heading inside the text |
| `<b>`, `<i>`, `<u>`, `<sup>`, `<sub>` | Emphasis |
| `<br/>` | A line break (always closed) |
| `<list><li>` | Bullets (keep numbers in the words: `<ol>` is not kept) |
| `<table><tr><th>`/`<td colspan="2">` | Tables |
| `<frame>` | **Boxed read-aloud text**: the GM gets a Read aloud button that sends it to chat and over the map. One box, one `<frame>`, holding its `<p>`s |
| `<linklist>` | A list of links, one a row |
| `<link class recordname>` | A link (section 4) |

Inside text, without tags (`shared/text/inlineRolls.mjs`,
`shared/text/actionLinks.mjs`):

- `[[1d20+3]]` and bare dice such as `2d6 + 3` become roll chips.
- `[[/check dex 15]]`, `[[/save wis 13]]`, `[[/skill perception 12]]`,
  `[[/damage 2d6 fire]]`, `[[/heal 2d4]]`, `[[/award 50xp]]` and
  `&Reference[prone]` become action buttons. Plain words such as "DC 15
  Dexterity saving throw" do too. A check or save becomes a button only for
  a word the game knows (its manifest's `party.groupCheck.rolls`), so write
  the game's own names.

Book pages (`refpage`) use the same text inside their blocks. Build them with
the PDF skill's page pipeline (its sections 5.5 and 6: `book-index.json`,
`pages/*.html`, `build_book_records.py`); its `<!-- frame: ... -->` and
`<!-- image: ... -->` comments are build input, not record text. On a book
page, a block frame (`blue`, `text2`...) is decorative; read-aloud is a
`<frame>` inside the text, or a block frame `boxed` or `sea`
(`src/books/readAloud.tsx` `READ_FRAMES`).

Style: write for the GM at the table. Read-aloud short, in `<frame>`. Then
what is there, what the creatures do, what a check finds, what happens next.

## 6. Chapters and order

- **Story chapters**: `data.fgCategory` on each `encounter` groups the Story
  list (`"Part One: The Inn"`). Images can use it too (`"Maps"`).
- **Order**: the library lists records in `records.json` order. Write them in
  reading order and prefix names with numbers (`"01 Arrival"`, `"02 The
  Cellar"`) so they also sort right where lists sort by name.
- The first entry (`"00 About This Adventure"`): the premise, the level, the
  books to make active, how to run it in Maelstrom (which map to share first).
- **Series**: one pack per adventure with the same `group` and an `order`; or
  parts of one product with `parent` naming the main pack.
- **Long reading** (a setting gazetteer): `refpage` records and one
  `refindex` (chapters > subchapters > pages) for the Books window.

## 7. Maps and encounters

- **Draw maps in Map Studio** (`kraken_map_studio`, skill
  `skills/kraken-map-studio/SKILL.md`): floors, walls with line of sight,
  doors, lights. Save it into a campaign, then export it (route B) so the
  picture, walls, doors, lights and grid travel with the pack. Do not
  hand-draw maps with scripts.
- **By hand**, an `image` record needs the picture in the zip, `grid` `on`,
  `gridsize` (pixels a square, both numbers equal) and `gridoffset`. Walls
  are `occluders` (`points` from the picture's centre, y up, as
  `games/lib/fg.mjs` `imageRecord` writes them; `toggleable` a door, `hidden`
  a secret door). A map with no walls is fine; the GM can add them.
- **Placing a battle's creatures on a map**: in a campaign,
  `kraken_encounter` `spots` or `place`; in a pack, each npclist row's
  `maplink` (`imageref`, `imagex`, `imagey`; see the PDF skill section 5.4).
- Keyed GM maps are `visibility: "gm"`; a player version of a map `all`.

## 8. Check it

`npm run kpack:verify` is the PDF conversion gate (it needs the PDF and a work
folder); it does not apply to an original adventure. An original adventure is
checked by:

1. `npm run kpack:check -- "<pack.kpack>"`: must print `OK`. Errors stop the
   pack being read (a map whose picture is not in the zip; a record that
   links open by a path its `data.fgPath` does not give); fix warnings too (a
   `source` that is not the pack's name, an unknown type, a missing picture,
   records without `data.fgPath`).
2. `npm run pack-lists -- "<pack.kpack>"`: every listed record opens, every
   parcel holds something, every table rolls, every link opens.
   - It must print `ok`. A dead link, an empty story entry or a link that
     misspells the pack's own name fails it (never use `--module-gaps`: it is
     only for packs converted from a Fantasy Grounds or Foundry module).
   - `linksNeed` lists links into other books; they open once those books
     are installed and active. Check each named book is one the GM has (a
     shipped book, or one the user named).
3. Read your own text once more for: a missing `<frame>` on read-aloud,
   creature names that do not match their records, treasure only in words
   (put every coin and item in a parcel).

## 9. Play it

Only when the user agrees to an app session (UI runs are heavy). On a test
profile, never the GM's real campaign:

1. Install the pack (Folders > Refresh), make it and the game's books active
   in Modules.
2. Open every Story entry: links open, Read aloud works on each `<frame>`.
3. Run each Encounter onto the tracker on its map; the creatures have their
   stats and tokens.
4. Hand each parcel to the party sheet; roll each table; award each quest.
5. Share a map with a player in Chrome and look at the player's view (walls,
   doors, fog, lights).

## 10. Route B: build it in a campaign, then export

The tools a hosted campaign offers (the GM's windows do the same):

| Make | Tool |
|---|---|
| Story entries | `kraken_story` `create` (`name`, `chapter`, `order`, `blocks` or `text`); `add-block` (`kind`: `text`, `columns`, `header`, `image`, `imageleft`, `imageright`, `page`, `separator`; `frame`: `boxed` or `sea` for read-aloud, others decorative) |
| NPCs, items, any record | `kraken_record_create` (`type`, `name`, `data`, `visibility`), `kraken_record_update` |
| Encounters | `kraken_encounter` `create`, `add-npc`, `spots`, `place` |
| Parcels | `kraken_parcel` `create`, `add` |
| Tables | `kraken_table` `create`, `edit`, `import` |
| Quests | `kraken_quest` `create` |
| Maps | `kraken_map_studio` |

Then export: **Modules > Export** tab, or `kraken_module_export` with `name`
(required, also the file name), `title`, `author`, `types` (whole kinds:
`story`, `npc`, `item`, `battle`, `treasureparcel`, `table`, `quest`,
`location`, `image`...) or `ids`, `anyGame`, `forPlayers`. It writes the pack
under the game's folder in the packs folder (`electron/exportPack.cjs`):

- campaign `story` becomes `encounter`, its blocks written into `text` (the
  text is what the pack's Story entry shows; a `boxed` or `sea` block as
  `<frame>`, so it keeps its Read aloud button),
  `treasureparcel` becomes `treasureparcels`, `table` becomes `tables`,
  `character` becomes `pregencharsheet`; `quest` and `location` stay as they
  are and show in the Quests and Locations lists of a campaign that makes the
  book active;
- links between exported records point into the pack;
- a campaign map goes with its picture, walls, doors, lights and grid;
- an NPC's or item's own portrait, token and picture go into the pack with it;
  other pictures (a story's) keep pointing where they were;
- a pack it did not make is never written over.

After export, run section 8's checks on the file it wrote.

## 11. Licensing

- Write original text, names, maps and art. Never paste a published book's
  text into an adventure, a record or an example.
- Link to the rules books' records rather than copying their text.
- Open games may be named and their open content used under their licence
  (SRD 5.2.1, Basic Fantasy, Cairn...): keep the licence's attribution in the
  first entry, as `The Mill at Hob's Ford` does.
- Packs made from the GM's licensed books are never committed or shared.

## 12. Known gaps (as of 1.0.1; check the code before relying on them)

- Export writes a story's `sea` read-aloud block as `<frame>`, the same as
  `boxed`: it keeps its Read aloud button but not its sea look.
- Export carries an NPC's or item's own portrait, token and picture into the
  pack (a book's or the art library's), but not the pictures inside a story's
  text or blocks; those keep naming where they are.
