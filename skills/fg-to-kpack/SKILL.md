---
name: fg-to-kpack
description: Convert a Fantasy Grounds book the GM owns (a .mod module, a store book FG keeps encrypted in its vault, or a campaign export) into a Maelstrom VTT .kpack, put it in the right folder, make it active in a campaign, and prove the conversion with the two gates (fg-conversion and pack-lists) and a play test. Also use it to fix a loss in the converter and mend packs already made. The complete, only procedure for Fantasy Grounds to .kpack in Maelstrom.
---

# Fantasy Grounds to .kpack: the conversion skill

This file is the whole procedure for bringing a Fantasy Grounds (FG) book into
Maelstrom VTT (MVTT) as a pack (`.kpack`). It is the only one: if another note
or document says something different about converting an FG book, this file
wins, and the code wins over this file.

Run every command from the repository root (two folders above this file).
The app was called Maelstrom VTT, so its folder is still `Documents/Maelstrom VTT`,
its agent tools are `kraken_*` and its environment variables `KRAKEN_*`.

Contents: 1 The one rule · 2 What belongs to the GM · 3 Where FG keeps things ·
4 How MVTT converts · 5 Make the pack · 6 Encrypted store books · 7 Maps and
walls · 8 Gate 1: every field · 9 Gate 2: it plays · 10 Activate and play test ·
11 Fixing a loss · 12 Mending packs already made · 13 The hand-over ·
14 Reference

## 1. The one rule

**A conversion is done only when both gates pass, and their reports are pasted
in the hand-over:**

```bash
npm run fg-conversion -- "<module.mod>" "<the pack>.kpack"
npm run pack-lists -- --module-gaps "<the pack>.kpack"
```

- `fg-conversion` checks that every field of every record matches the source.
- `pack-lists` checks that the pack plays: lists open, parcels hold their
  treasure, tables roll, links open.

Never call a conversion done on a record count, and never stop at "it opens".

**A loss is fixed in the converter, never in the pack.** The converter is
`electron/importers/fgModule.cjs`. A loss there is a loss in every book that
has the same thing. Packs already made are mended with `npm run repair-packs`
(section 12). Never edit a `.kpack` by hand.

For a book used with a pack-defined game, verify the exact game and edition
against its installed core. A content module should not install a second
game definition to alter dice or character creation. See the [shared play
checks](../../docs/wiki/pack-dice-and-characters.md) for manual and guided
sheets, tray defaults and player access to tables. Keep this converter's
verification and repair steps.

## 2. What belongs to the GM

Convert only books the GM has on their own computer, in their own FG install.

- **The GM's:** `.mod` files in FG's `modules` folder (bought from the FG store,
  DMsGuild, the Forge, or free community modules the GM downloaded), store books
  in FG's `vault` folder, and modules the GM exported from their own campaigns.
- **Not the GM's to convert:** anything you would have to download, borrow from
  another person, or fetch from the web. If you are not sure whether a module
  is the GM's, ask.
- A pack of a bought book is the GM's own copy. It stays in their
  `Documents/Maelstrom VTT/Packs` folder. **Never commit a pack, a module, or any
  of their pictures, text or maps to this repository, and never share them.**
- Never decrypt or unzip a vault `.dat` file. Encrypted books are read through
  FG itself (section 6).

## 3. Where FG keeps things

FG's data folder ("FG data" below) is the first of
(`fgDataFolder()` in `electron/importers/fgModule.cjs`):

1. `KRAKEN_FG_DATA` (tests and scripts);
2. the GM's choice: Settings > Table & Tools > Other programs' data folders,
   or `kraken_folders` `{ action: "data", fgDataFolder: "D:\\FG Data" }`
   (`""` finds it by itself again); kept in the studio folder's
   `settings.json`, and the modules list follows at once;
3. FG's own Data folder setting, when that folder is there (Windows: the
   `DataDir` value of `HKCU\Software\SmiteWorks\Fantasy Grounds`; only that
   value is read, the key also holds the FG account);
4. FG's default:

| System | Default |
|---|---|
| Windows | `%APPDATA%\SmiteWorks\Fantasy Grounds` |
| Linux | `~/.smiteworks/fgdata`, else `~/SmiteWorks/Fantasy Grounds` |

`kraken_folders` `{ action: "data" }` says which folder is in use and where
it came from (`env`, `setting`, `fg`, `default`). FG's own setting is read on
Windows only; on Linux and macOS choose the folder in Settings if it moved.

Inside FG data:

| Folder | What it holds | What MVTT does with it |
|---|---|---|
| `modules/*.mod` | modules: zip files with `definition.xml`, `db.xml` (GM records), `client.xml` (player records) and pictures | listed in **Modules > Packs**; made into packs |
| `vault/*.dat` | store books FG keeps encrypted | not listed; read through FG (section 6) |
| `rulesets/*.pak` | FG rulesets (game rules code) | **not converted.** An MVTT game is written in the repository (`docs/adapting-content.md` section 5) |
| `campaigns/<name>/db.xml` | the GM's FG campaigns | not converted directly. Export the book part from FG as a module, or check it against a pack with `--campaign` (section 8) |
| `extensions/` | FG extensions; also the Kraken Agent Bridge (`extensions/KrakenAgentBridge`) | the bridge is used for encrypted books |

A module's game is the `<ruleset>` in its `definition.xml`. MVTT maps it to its
own game name (`KRAKEN_RULESET` in `electron/packs.cjs`): `5E` is D&D 5E,
`3.5E` is D&D 3.5E, `2E` is AD&D 2E, `SiegeCore` is Castles & Crusades, `MGT2`
is Traveller, `CoreRPG` (or none) is `Any`. A module for a game MVTT does not
know lands in a folder of that name and shows in no campaign: stop and tell the
GM.

## 4. How MVTT converts

| Part | File |
|---|---|
| Reads a `.mod` (or a pack, or an unpacked module folder) into records | `electron/importers/fgModule.cjs` (`readModule`, `parseModule`) |
| Writes the `.kpack` (records as JSON, pictures, tokens and sounds copied) | `electron/packs.cjs` (`makePack`) |
| Makes packs off the main thread, one at a time | `electron/packWorker.cjs` (run from `electron/backend.cjs` `makePacks`) |
| Converts a module into the module cache off the main thread | `electron/importers/convertWorker.cjs` |
| Turns an FG map record into a scene (walls, doors, lights, pins, weather) | `electron/importers/fgMaps.cjs` (`imageScene`, `fgModuleBundle`) |
| Encrypted store books, through a running FG | `scripts/fg-bridge-export/` |

The pack goes to `Documents/Maelstrom VTT/Packs/<game>/<module file name>.kpack`
(for example `Packs/D&D 5E/DD Ghosts of Saltmarsh.kpack`). `KRAKEN_PACKS`
overrides the packs folder. The pack format is in `docs/kpack-format.md`; FG
history and the reading order (pack versus module) in
`docs/kraken-pack-format.md`.

What comes over: every record (story, NPCs, items, spells, encounters, parcels,
tables, reference pages, classes, races...), FG's formatted text and links,
pictures, tokens, sounds, and maps with walls, doors, terrain, lights, FG's
lighting and ambient light with its mask, weather, pins and encounters.

When MVTT reads a book that is both a module and a pack, it reads the pack,
unless the module file is newer or the pack's format is below 2. Then the
module is read until the pack is made again.

## 5. Make the pack

MVTT must be running for routes A and B. Route C needs only Node.

**Route A, the GM's UI.** The **Modules** window (GM only) > **Packs** tab.
Each `.mod` of the campaign's game is listed (tick **Every game** for all).
Press **Make pack** on a book, or **Make N packs** for every book with no pack
or an older one. The row says `Pack made` when it is done.

**Route B, the agent tool** (the app's MCP server, `kraken`):

1. `kraken_packs` `{ "action": "list", "ruleset": "D&D 5E" }` (use `""` for
   every game). Each row: the module id, its title, its pack (current, older
   than the module, or none), and what is being made.
2. `kraken_packs` `{ "action": "make", "books": ["<module id or name>"] }`, or
   `["all"]` for every listed book without a current pack.
3. Call `list` again until the book's pack shows as current. Packs are made
   one at a time in the background; `making` says how far along it is.
4. `kraken_packs` `{ "action": "folder" }` gives the packs folder.

**Route C, a `.mod` that is not in FG's modules folder** (FG's data folder was
moved, or the GM keeps modules elsewhere):

```bash
node scripts/fg-bridge-export/make_pack.cjs "<path>/<Book>.mod" "<Documents>/Maelstrom VTT/Packs"
```

This is MVTT's own pack maker (`makePack` with `readModule`). It prints the
result as JSON (file, records, pictures). The pack is filed under its game.

Stops:

- "That is not a .mod module (no definition.xml)": the file is not an FG
  module.
- The book is not listed: it is in the vault (section 6), or its game is not
  the campaign's (tick **Every game**), or FG's data folder is not where MVTT
  looks (route C).

## 6. Encrypted store books (FG's vault)

A store book in `vault/*.dat` is read record by record through a running FG
with the Kraken Agent Bridge. Full detail: `docs/kraken-pack-format.md`,
"Books FG keeps encrypted".

You need:

- FG open with a campaign of the book's ruleset, the book **loaded** in it,
  and `fgu_status` connected (the `fgu-bridge` skill explains the bridge).
  Ask the GM before loading a book in their campaign.
- Python with Pillow, and Node.

Run:

```bash
python scripts/fg-bridge-export/export_book.py "<FG module name>"
python scripts/fg-bridge-export/export_book.py --list books.json
```

The name is FG's module name (`Module.getModules`), not a file name. The script
writes the raw records to `<FG data>/kraken_exports/<book>/db.xml`, captures
each picture from FG's window, makes the pack with MVTT's own pack maker, and
prints one JSON line per book. `count_mismatch` must be empty. `failed` lists
pictures it could not capture.

These scripts (and `scripts/check-fg-conversion.py`) find FG data the same
way, but cannot see the GM's choice in Settings: `KRAKEN_FG_DATA`, else FG's
own `DataDir`, else the default. If the GM chose another folder in Settings,
set `KRAKEN_FG_DATA` to it. FG's windows
move while it runs; do not use the computer meanwhile.

Limit: walls, lights and pins of a vault book's maps cannot be read through
FG's scripts. Those maps come over as pictures with their grid; draw the walls
in MVTT (the map editor, or Map Studio with the `kraken-map-studio` skill).

## 7. Maps and walls

- A `.mod` map's walls, doors, lights, terrain, weather and pins come over in
  the pack (`fgMaps.cjs`). Nothing else to do.
- Put a book's maps on the table: `kraken_open_fg_module`
  `{ "module": "<book>" }` (the book must be active in the campaign), or open
  them from the Library. `kraken_library` lists `story`, `npc`, `battle`,
  `parcel`, `table` and map records.
- Bought battle maps (Universal VTT `.dd2vtt`) for the same book can be added
  to its pack beside the book's own maps: `node scripts/pack-maps.mjs
  <plan.json> --dry` first, then without `--dry`. The plan file stays with the
  GM's maps, never in the repository. See the script's header.
- When a book's map uses something MVTT cannot do yet, add it to MVTT. Never
  leave it out and report it as done.

## 8. Gate 1: every field matches the source

```bash
npm run fg-conversion -- "<module.mod>" "<the pack>.kpack"
npm run fg-conversion -- "<FG module name>" "<the pack>.kpack"
npm run fg-conversion -- "<campaign db.xml zipped as .mod>" "<the pack>.kpack" --campaign
```

- First form: a `.mod` file. Needs Python only.
- Second form: a store book loaded in a running FG with the bridge connected.
- Third form: a pack made from a campaign export; the campaign's own play
  (characters, the tracker, settings) is ignored.
- `--json out.json` also writes the full report.

It reads the source raw, not through MVTT's converter, and compares every field
of every record. It reads the source as FG shows it, so FG's own ways of
writing a thing are not reported: `\n` as a line break, a link written
`class path` or relative (`....inventorylist.id-00002`), an empty link, `@*`
and `@book`, dice lists (`d6,d6` is `2d6`), a decimal comma, a file that says
ISO-8859-1 but holds UTF-8, and MVTT's own additions (creature art for FG's
letter tokens, a shop price beside the book's "Free" in `bookcost`).

How to read it. One block per section:

```text
ok npc: 212 records
FAIL item: 318 records
  MISSING records: 4 (e.g. ['item.id-00311', ...])
  lost   description: 12 records (e.g. item.id-00042)
  change cost: 3 records (e.g. item.id-00007: FG '0,5 gp' -> MVTT '0 gp')
```

- `ok`: every field of that section matches.
- `MISSING`: records the pack does not have.
- `lost`: a field the source has and the pack does not.
- `change`: a field whose value differs, with where they part.

Every `MISSING`, `lost` and `change` is a real loss. Fix it (section 11). The
script exits 1 while anything is lost.

## 9. Gate 2: it plays

```bash
npm run pack-lists -- --module-gaps "<the pack>.kpack"
```

Always name the pack (with no argument it checks a default book). Name several
packs to check them together.

It opens every record the lists show (story, images, NPCs, encounters,
parcels, tables) with its fields, checks that every parcel holds its items or
coins, that every table rolls on a die, that every table it rolls on is found,
and that every link in every record opens something: in the pack, or in the
book it names if that book's pack is beside it.

One line per pack:

```text
ok DD Ghosts of Saltmarsh: {"story":..,"image":..,"needs":{"DD Dungeon Masters Guide":3},"linksNeed":{...},"source":"2 gaps the module has itself (first: ...)"}
FAIL <pack>: {...}
  <each problem>
```

- `FAIL` lines are real problems. Fix them in the converter (section 11).
- `source`: gaps the module has itself (a link to a record it never wrote, an
  entry with no text, a link misspelling the module's own name). FG shows the
  same. With `--module-gaps` they are not failures for a pack made from a
  module; list them in the hand-over. Without the flag (and for any pack not
  made from a module) every one of them fails the pack.
- `needs` and `linksNeed`: other books this one uses (a Ghosts of Saltmarsh
  hoard rolls on the DMG's tables). Make those books' packs too and make them
  active in the campaign, as FG's campaign had them loaded.

## 10. Activate the book and play test it

Both gates passing is required. A play test in the app is the last proof.
Do it with the GM's agreement, in a test campaign or a copy of theirs; do not
make extra books active in the GM's real campaigns.

1. Host a campaign of the book's game.
2. **Activate:** **Modules** > **Activation**, switch the book on. Or
   `kraken_books` `{ "action": "list" }`, then `{ "action": "activate",
   "book": "<id>" }`. Activate the books `needs` named too.
3. Run this checklist and note each result:

- [ ] **Books** window: the book is there; `kraken_books` `contents` lists its
      chapters; three pages read whole (`page`): bold, italics, tables,
      boxed text, pictures.
- [ ] Every link tried on those pages opens its record, picture or map.
- [ ] **Library**: story, NPCs, items, encounters, parcels, tables and maps
      lists are filled (`kraken_library` `list` per kind).
- [ ] An NPC opens with its full stat block; a token or portrait shows.
- [ ] An encounter (`kraken_library` `battle`) puts its creatures on the
      combat tracker, and on the map where FG placed them.
- [ ] A parcel gives its coins and items to the party sheet.
- [ ] A table rolls (`kraken_library` `table`) and the result reaches chat.
- [ ] A map opens (`kraken_open_fg_module`): picture, grid, walls, doors and
      lights; its pins open their story entries.
- [ ] Share the map, join as a player in a browser, move a token: walls stop
      sight, a door opens, lights glow, the player sees no GM-only pins.
- [ ] A screenshot (`kraken_ui_screenshot`) of the book page and the map.

Anything wrong here that the gates did not catch is a converter or app fault:
fix it (section 11) and add a check for it.

## 11. Fixing a loss (in the converter)

1. Find what FG does with it: the module's own XML, or `fgu_source_search` in
   the ruleset's code through the bridge.
2. Make `electron/importers/fgModule.cjs` (or `fgMaps.cjs` for maps) read it
   the same way, for every book, not for this one book.
3. Add the case to `scripts/check-fg-converter.mjs` and run
   `npm run fg-converter`.
4. The module cache is keyed on the converter file's hash, so the next read
   uses the new code. Make the pack again (section 5), or mend packs that
   have additions (section 12).
5. Run both gates again on every book the fault touched, not only the one
   that showed it.

Things FG modules do that the converter already handles (each found in a real
book). Keep them working:

- **Encodings.** A file in the encoding it declares (ISO-8859-1's "1½"); a file
  that says ISO-8859-1 but holds UTF-8 ("Hog’s").
- **Text.** `\n` in a string field is a line break. A CDATA section's markup is
  kept, never its `<![CDATA[ ]]>` wrapper. A `string` field holding markup (a 5E
  class's starting equipment) is kept whole as formatted text.
- **Numbers.** "0,5" is 0.5.
- **Records.** A root that is one record (`<license>`) stays one record. Any
  `reference` section holding records becomes records, under any name (3.5E's
  `weapon`, `armor`, `magicitems`, `specialabilities`; Descending Darkness's
  `callings`; 2E's `reference.*data`). FG's sidebar lists (`*lists`) are not
  records.
- **Repeats.** Repeated elements keep every copy (a map's several `<shortcut>`
  pins).
- **Links.** `tables.x` and `reference.tables.x` are the same record. `@*`
  means any open book of the game.

## 12. Mending packs already made & VTT cross-link enrichment

When the converter was fixed after packs were made, and those packs have
things added since (creature and item art, purchased maps, shop prices,
records added by hand), do not remake them. Repair them:

```bash
npm run repair-packs -- "<module.mod>" "<the pack>.kpack" --dry
npm run repair-packs -- "<module.mod>" "<the pack>.kpack" ["<module2.mod>" "<pack2>.kpack" ...]
```

- Always `--dry` first and read its JSON: per pack, records before and after,
  records added and dropped, fields changed, pictures added.
- It reads each record from the module again. It takes the module's value only
  where the pack's is damaged or missing, keeps everything added since, keeps
  record ids (campaigns link to them), and adds pictures the new records need.
- The old pack is kept in `<pack folder>/.repair-backup/`.
- Then run both gates again.

### 12.1 VTT-native formatting & cross-referencing pass

Many official Fantasy Grounds store modules ship with flat, unlinked Table of
Contents pages, repeated page titles (`<p><b>Title</b></p>` under `<h2>`),
dead printed page-number citations (`"see page 27"`, `"DMG, p. 103"`),
unlinked magic item / spell / monster subject pages, and zero cross-links to
monsters, spells, weapons, magic items, classes, races, skills, chapters, or
tables. After Gates 1 & 2 confirm lossless conversion from FG, run the
VTT enrichment pass so the book plays like a hyperlinked VTT manual (replacing
printed page numbers with live section/table links, repairing broken FG local
links, and making every link render with an FG-style color-coded icon that drags
straight into Notes or Quick Access slots):

```bash
node scripts/enrich-kpack.mjs "<the pack>.kpack" --dry --audit
node scripts/enrich-kpack.mjs "<the pack>.kpack"
npm run kpack:check -- "<the pack>.kpack"
npm run pack-lists -- "<the pack>.kpack"
node skills/pdf-to-kpack/scripts/check_book_reader.mjs . "<the pack>.kpack"
```

- Always inspect `--dry --audit` first to verify zero false-positive links across
  NPCs, spells, items, skills, classes, races, and tables.
- The enricher also strips Fantasy Grounds / SmiteWorks conversion credit blocks
  and replaces FG-specific adapter notes with Maelstrom VTT while preserving all
  original publisher credits (TSR, Wizards of the Coast, authors, and artists).
- The pristine pre-enrichment `.kpack` is saved automatically in
  `<pack folder>/.enrich-backup/`.
- Every enriched pack must pass `kpack:check`, `pack-lists`, and
  `check_book_reader.mjs` with zero dead links.

## 13. The hand-over

Report, in this order:

1. The pack's full path, its record and picture counts.
2. The `fg-conversion` output, as printed.
3. The `pack-lists` output, as printed, with its `source`, `needs` and
   `linksNeed` explained.
4. The play test checklist with each result.
5. Any converter change you made, and which other packs you checked or mended.
6. Anything that did not come across, and why.

## 14. Reference

| What | Where |
|---|---|
| Converter | `electron/importers/fgModule.cjs`, `electron/importers/fgMaps.cjs` |
| Pack maker | `electron/packs.cjs`, `electron/packWorker.cjs` |
| UI | `src/books/Packs.tsx` (Modules > Packs), `src/books/Books.tsx` |
| Agent tools | `kraken_packs`, `kraken_books`, `kraken_library`, `kraken_open_fg_module`, `kraken_folders` (`electron/agent/tools.cjs`) |
| Gate 1 | `scripts/check-fg-conversion.py` (`npm run fg-conversion`) |
| Gate 2 | `scripts/check-pack-lists.mjs` (`npm run pack-lists`) |
| Converter cases | `scripts/check-fg-converter.mjs` (`npm run fg-converter`) |
| Mending | `scripts/repair-packs.mjs` (`npm run repair-packs`) |
| Format check | `npm run kpack:check -- "<pack>"` (format only, not a gate) |
| Encrypted books | `scripts/fg-bridge-export/` (`export_book.py`, `make_pack.cjs`, `count_pack.cjs`) |
| Formats | `docs/kpack-format.md`, `docs/kraken-pack-format.md` |
