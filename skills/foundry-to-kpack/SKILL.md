---
name: foundry-to-kpack
description: Bring Foundry VTT content the GM owns into Maelstrom VTT - a module from Foundry's Data/modules (adventures, map packs; its compendium packs) made into a .kpack, a prepared map bundle opened on the table, or one exported Actor, Item or Journal Entry imported as a record - put it in the right folder, make it active in a campaign, and prove it with the checks and a play test. Says honestly what converts and what does not. The complete, only procedure for Foundry VTT content in Maelstrom.
---

# Foundry VTT to Maelstrom: the conversion skill

This file is the whole procedure for bringing Foundry VTT content into
Maelstrom VTT (MVTT). If another note says something different, this file wins,
and the code wins over this file.

Run every command from the repository root (two folders above this file). The
app was called Maelstrom VTT, so its folder is still `Documents/Maelstrom VTT`, its
agent tools are `kraken_*` and its environment variables `KRAKEN_*`.

Contents: 1 The rules · 2 What belongs to the GM · 3 Where Foundry keeps
things · 4 Pick the route · 5 Route A: a module made a pack · 6 What converts
and what does not · 7 Route B: map bundles · 8 Route C: one exported document ·
9 Checks · 10 Activate and play test · 11 Fixing a loss · 12 The hand-over ·
13 Reference

## 1. The rules

- **The gate is `npm run foundry-conversion`** (every document of the
  module's packs against its record in the pack, field by field). A Foundry
  conversion is done when it and `npm run pack-lists` pass (section 9)
  **and** the play test in section 10 passes, with their output pasted in the
  hand-over. Never call it done on a record count.
- **A loss is fixed in the importer, never in the pack.** The importer is
  `electron/importers/foundryModule.cjs`. Never edit a `.kpack` by hand. A
  pack already made is mended with `npm run repair-foundry-packs` (section
  11), which keeps what was added to it since.
- When a module uses something MVTT cannot do yet, the job is to add it to
  MVTT, not to leave it out quietly. If you cannot, report it as a gap.

For a book used with a pack-defined game, verify the exact game and edition
against its installed core. A content module should not install a second
game definition to alter dice or character creation. See the [shared play
checks](../../docs/wiki/pack-dice-and-characters.md) for manual and guided
sheets, tray defaults and player access to tables. Keep this converter's
verification and repair steps.

## 2. What belongs to the GM

- **The GM's:** modules installed in their own Foundry (bought premium content,
  bought map packs, free modules they installed), map bundles they downloaded
  from a seller, and documents they exported from their own worlds.
- **Not the GM's to convert:** anything you would have to download for them,
  borrow, or fetch from the web. Ask when unsure.
- A pack of bought content is the GM's own copy. It stays in
  `Documents/Maelstrom VTT/Packs`. **Never commit a pack, a module, or its art,
  text or maps to this repository, and never share them.**
- Never write to Foundry's folders. MVTT reads Foundry's packs read-only
  (`electron/importers/leveldb.cjs`).

## 3. Where Foundry keeps things

Foundry's `Data` folder, as MVTT finds it (`electron/foundryData.cjs`), in
this order:

1. The GM's choice: **Settings > Table & Tools > Foundry VTT data folder**
   (**Choose…**; × goes back to finding it), or `kraken_studio`
   `{ "action": "settings", "foundryDataFolder": "<folder>" }` (`""` clears
   it). Either Foundry's `Data` folder or the user data folder holding it.
   Kept in `%APPDATA%\kraken-vtt\studio\settings.json` with Map Studio's
   folders; saving those keeps it.
2. Foundry's own data path setting: `dataPath` in Foundry's
   `Config/options.json` (`%LOCALAPPDATA%\FoundryVTT\Config\options.json` on
   Windows, `~/.local/share/FoundryVTT/Config/options.json` on Linux).
3. Foundry's usual place:

| System | Path |
|---|---|
| Windows | `%LOCALAPPDATA%\FoundryVTT\Data` |
| Linux | `~/.local/share/FoundryVTT/Data` |

`kraken_studio` `settings` answers `foundry`: the folder in use and where it
came from (`settings`, `foundry` or `default`). The command-line tools
(`foundry-conversion`, `repair-foundry-packs`, `foundry-import`) take
`FOUNDRY_DATA` first, else the same order. A module's folder or `.zip` can
always be given directly instead of its id.

Inside `Data`:

| Folder | What it holds | What MVTT does with it |
|---|---|---|
| `modules/<id>/` | a module: `module.json` (its manifest: `id`, `title`, `packs`, `relationships.systems`), media, and compendium packs in `packs/` | **converted** into a pack (route A) |
| `modules/<id>/packs/<name>/` | a compendium pack as a LevelDB folder (Foundry v11 and later): `.ldb`/`.sst` tables and a `.log` | read |
| `modules/<id>/packs/<name>.db` | a compendium pack as one NeDB file (Foundry v10 and older): a JSON document a line | read (the last line of an id wins; deleted lines honoured; v9's `data` read as `system`) |
| `systems/<id>/` | game systems (dnd5e, pf2e...) and their own compendia | not converted. An MVTT game is written in the repository (`docs/adapting-content.md` section 5) |
| `worlds/<id>/` | the GM's worlds (`world.json`, `data/`, `packs/`) | not converted. Bring a world's maps as bundles (route B) and single documents as JSON (route C) |

Compendium pack types in `module.json` `packs[].type`: `Adventure`, `Scene`,
`JournalEntry`, `Actor`, `Item`, `RollTable` are read. An `Adventure` document
holds scenes, journals, actors, items, tables and playlists inside it; MVTT
unpacks them. `Playlist` packs are read for the report (section 6). `Macro`
and `Cards` packs are not read, and say so in the report.

## 4. Pick the route

| The GM has | Route |
|---|---|
| A module in `Data/modules` (or its `.zip`) with compendium packs: an adventure, a map pack, a bestiary | A: make a pack |
| A prepared map bundle `.zip` (`bundle.json` inside, from the Adventure Bundler; the "Foundry" download of a map set) | B: Open map |
| One Actor, Item or Journal Entry exported with Foundry's **Export Data** (`.json`) | C: import a record |
| A world | B for its maps (bundle them), C for single documents |

## 5. Route A: a Foundry module made a pack

MVTT must be running for the UI and the agent tool.

**The GM's UI:** **Modules** > **Packs** tab > **From Foundry VTT**. Each module
in Foundry's `Data/modules` whose `module.json` lists a content pack is shown
with its game and what it holds (an adventure, maps, journals, creatures,
items, tables). Press **Make pack**. The row says `Pack made` when done.

**The agent tool** (MCP server `kraken`):

1. `kraken_packs` `{ "action": "foundry" }`: the Data folder MVTT reads, and
   each module: `id`, `title`, `packs`, `system`, `made`, `state`.
2. `kraken_packs` `{ "action": "foundry-make", "modules": ["<id>"] }`. A module
   id from step 1, or a full path to a module folder or `.zip` anywhere.
3. `kraken_packs` `{ "action": "list" }` until it is no longer making; its
   `made` list gives the pack's records and pictures, `failed` any error.

The pack is written to `Documents/Maelstrom VTT/Packs/<game>/<module title>.kpack`
(`makeFoundryPack` in `foundryModule.cjs`, `makePack` in `electron/packs.cjs`).
Its category is Adventures when it has journals, else Maps.

The game comes from the module's system (`relationships.systems[0].id`, or a
pack's `system`): `dnd5e` is D&D 5E; a module with no system is `Any`.
Systems filed under an MVTT game (`SYSTEM_RULESET` in `foundryModule.cjs`):
`castles-and-crusades` and `siegecore` (Castles & Crusades; both checked
against installed systems), and, by their published ids (not yet checked
against an installed system: confirm with `systems/<id>/system.json` and fix
the table if one differs) `D35E` (3.5E), `ars` (AD&D 2E), `mgt2e` and
`twodsix` (Traveller), `cairn`, `foundry-ironsworn`, `fate-core-official` and
`ModularFate` (Fate Core), `blades-in-the-dark` (Forged in the Dark),
`basicfantasyrpg`. Their documents keep the common fields only (name,
picture, description, type), not the game's own numbers. Others are named
`PF2E`, `PF1`, `OSE`, `SWADE`, `CPRED`, or the system id itself: **MVTT has no
game for them** (pf2e included); the report says so, and such a pack shows in
no campaign: stop and tell the GM.

The answer (`kraken_packs` `list`: `made[].report`), the pack's manifest
(`from.report`) and the module's row under **From Foundry VTT** say what did
not come over: skipped packs and why, playlists, links into other modules,
pictures from outside the module, pages of other kinds, a system MVTT has no
game for.

Errors:

- "That zip holds no Foundry module (no module.json)": not a module zip. It
  may be a map bundle (route B).
- `No Foundry module "<x>" on this computer.`: the id is not in the Data folder
  MVTT reads (section 3). Give the full path.

## 6. What converts and what does not

From `foundryModule.cjs`, as the code is now:

| Foundry | In the pack | Notes |
|---|---|---|
| Scene | a map record (`image`) with the Foundry scene kept whole: picture, grid, walls (senses, doors, open/closed/locked/secret), lights, ambient sounds, notes as pins linked to their journal pages, tiles, drawings, tokens linked to their creatures, regions | Each Foundry v14 level is a map of its own (its walls, lights and tiles with it); a level with no picture of its own (an upper floor drawn as tiles) uses the scene's picture, else the nearest level's below it (else above); stairs between levels become teleports. A scene with no picture of its own uses a tile covering the map; one whose art is only in smaller tiles (four quarters) gets a plain background of its size and colour made for the pack (`maelstrom/backgrounds/<scene>.png`), its tiles laid on it, and is reported (`plainBackgrounds`). Monk's Active Tiles that open a journal page become pins. |
| JournalEntry | one story record per page, in order, filed under the journal's name | Text pages: headings, bold, italics, lists, tables, boxed text (`blockquote`, `aside`, read-aloud sections) as frames. A picture in the text (`<img>`) of the module's own: a picture link (`imagewindow`) to an image record made for it (`image.pic-...`, filed under Pictures in the Images list), as records keep pictures. Image pages the same, with their caption. A link relative to its journal (`@UUID[.pageId]`) opens that page. |
| Inline rolls | roll chips: `[[/r 1d20+2]]{Luck}`, `[[/gmr ...]]`, `[[1d4]]`, `@Roll[2d6]{Fall}` become `[[/r 1d20+2 #Luck]]` | dnd5e's `[[/check]]`, `[[/save]]`, `[[/skill]]`, `[[/damage]]`, `[[/heal]]`, `[[/award]]` stay as written: MVTT draws them as buttons. A formula with Foundry data (`@abilities.str.mod`) keeps its label or words. |
| Actor (dnd5e `npc`) | an NPC with the 5E stat block's fields | Attacks and saves worded as a book prints them (`[[/attack]]`, `[[/damage]]`, `[[/save]]` worked out). A portrait or token shared by three or more creatures is treated as a placeholder and left out. |
| Actor (`character`) | a pregenerated character (`pregencharsheet`, in the Characters list) | dnd5e: FG 5E sheet fields (abilities and save proficiencies, classes, levels and subclass, hit points, skills, languages, feats, features, gear, coins, spells and which are prepared); the 5E wizard takes it whole. Other systems: name, picture, notes. A character's token on a map is not linked to a record (only creatures' tokens are). |
| Item `spell` | a spell record | dnd5e: level, school, casting time, range, components, duration, ritual, description. |
| Item `feat` | dnd5e: a feat (type feat) is a `feat` record (prerequisite, text, its category General, Origin, Fighting Style or Epic Boon, which the 5E wizard offers by); a class, race, background or creature feature a `specialability` (Character options; never offered as a feat). Other systems: `feat` | dnd5e `class`, `subclass`, `background`, `race` items stay items (listed in the report). |
| Item (the rest) | an item: type, cost, weight, rarity, description, picture | dnd5e fields. |
| RollTable | a table: its dice, ranges and each result's text | |
| Links `@UUID[...]{Label}`, `@Actor[id]{...}`, `@Compendium[mod.pack.id]{...}` | a link to the record, when it is in this module | Into another module or a system's compendium: the label and, in italics, where it led. |
| Other systems (pf2e and the rest) | NPCs, characters, items, spells and features by the fields every Foundry document has: name, picture, description, its own type | Not dnd5e's fields. Filed under the matching MVTT game (section 5); the report says when there is none. |

What does **not** come over (the report and the gate's `gap` lines name
these; report them, do not hide them):

- **Playlists**: MVTT has no playlist record. Their tracks in the module's
  folder travel in the pack and join the sound library when it is made active
  (`docs/kpack-format.md`); each playlist is listed with its tracks.
- **Macro and Cards packs**, module scripts and styles.
- A pack whose manifest `path` names a file or folder that is not there is
  skipped and reported (the gate's `source` line). If a pack you expect has no
  records, compare `module.json` `packs[].path` with the folders.
- Pictures in text and media outside the module's own folder (system icons,
  core icons, worlds, other modules' art): left out, listed.
- Video pages become a line naming the video; PDF and other page types a line
  naming the page (listed).
- Table results that link to a document keep only their text.

## 7. Route B: prepared map bundles

A map bundle is a `.zip` with `bundle.json` and its assets. Open it with
**Open map** (Modules window: **Open a map bundle...**, or drop it on the
table), or `kraken_open_adventure` `{ "path": "<file.zip or folder of zips>" }`.

It brings every scene with its picture or video, grid, walls and doors with
Foundry's senses, lights, tokens, tiles, notes and drawings as pins, and its
playlists' music into the sound library. Several bundles at once (a folder, or
several chosen) become one adventure, each scene a click away. A wall Foundry
keeps with no length is left out. Its actors, items, journals, tables, macros
and cards are not read. Details: `docs/adapting-content.md` section 4.

A bundle opens into the campaign; it is not a pack.

## 8. Route C: one exported document

In Foundry, **Export Data** on an Actor, Item or Journal Entry writes a
`.json`. In MVTT: the Records window's **Import from Foundry** button, or drop
the file on its list. Agent tool: `kraken_foundry_import`
`{ "path": "<file.json>" }` (or `text`: the JSON). Code:
`electron/importers/foundryDocument.cjs`, `electron/content.cjs`
`foundryImport`.

- Journal Entry: a story (each text page a header and its text).
- Item: an item (type, cost, weight, rarity, description; a weapon's damage
  and properties, armor's AC, Dex cap, Strength, stealth).
- Actor `npc`: a 5E NPC. D&D 5E (d20) campaigns only.
- Actor `character`: a 5E character built from the campaign's books with
  Foundry's scores, gear, coins and spells. D&D 5E campaigns only; one class
  only (a multiclass character is refused).
- At most 8 MB. The result lists what could not be brought over (`problems`).

## 9. Checks

Run all that apply. Paste their output in the hand-over.

1. **The gate:** `npm run foundry-conversion -- <module id, folder or .zip>
   "<the pack>.kpack"` (`scripts/foundry-conversion.mjs`; `--json out.json`
   writes it all). It reads the module's packs raw (LevelDB and NeDB, not
   through the importer) and compares every document with its record: journal
   pages (name, journal, every word of the text, pictures, links into the
   module, inline rolls), actors (record kind, name, picture; dnd5e ability
   scores, hit points, AC, CR, each action and trait; a character's classes and
   levels, spells, gear), items (record kind, name, picture, description;
   dnd5e spell level and school, cost unless the GM's price keeps the module's
   in `bookcost`, weight), tables (dice, each result's range and words), scenes
   (across a scene's floor maps: grid, picture, every wall with its door and
   senses, light, note and its page link, sound, token, tile). Per kind `ok` or
   `FAIL` with `MISSING records`, `lost <field>` and `change <field>` lines.
   `gap` lines are what MVTT has no place for (section 6) and do not fail it;
   `source` lines are the module's own faults. It exits 1 on any loss. No
   `FAIL` line may remain: fix each in the importer (section 11).
2. **The format:** `npm run kpack:check -- "<the pack>.kpack"`. No errors.
3. **It plays:** `npm run pack-lists -- --module-gaps "<the pack>.kpack"`. It works on any
   pack: every record its lists show opens with its fields, every table rolls,
   every link opens. `FAIL` lines are real problems. `source` lines are gaps
   the module has itself (said, not failed, with `--module-gaps`). `linksNeed` names other books it links to.
4. **The importer's own test:** `npm run foundry-import -- <module id>`. It
   first converts a small built-in module (scene, walls, door, light, sound,
   pin, tile, two-floor stairs, journal with pictures, inline rolls and links
   in and out, a PDF page, a 2024 creature, a character, a spell, a feature,
   item, table, playlist, a NeDB pack, a macro pack and a missing pack; and a
   pf2e module) and fails if anything is wrong; it also proves the gate
   (passes the pack, fails an older one) and the repair. Then it reads each
   module id you name (section 3's folder) and prints its record count and
   `counts`. `npm run foundry-data-folder` proves section 3's order.
5. **Document import** (route C): `node scripts/check-foundry-document.mjs`.
6. **Map bundles** (route B): `npm run foundry-bundle-ui` with `FOUNDRY_BUNDLES`
   set to the folder of the set's zips compares every scene's walls, doors and
   lights with Foundry's. It opens the app's window: run it only when the
   machine is free.

## 10. Activate and play test

Do this with the GM's agreement, in a test campaign or a copy of theirs; do not
make extra books active in the GM's real campaigns.

1. Host a campaign of the pack's game (D&D 5E for a dnd5e module).
2. **Activate:** **Modules** > **Activation**, switch the pack on. Or
   `kraken_books` `{ "action": "list" }`, then `{ "action": "activate",
   "book": "<id>" }`.
3. Checklist, with a note per item:

- [ ] **Library**: story, NPCs, items, tables and maps lists are filled
      (`kraken_library` `list` per kind). Journals' pages are in order, under
      their journal's name.
- [ ] Three story pages read whole: headings, bold, lists, tables, boxed text.
      Every link tried opens its record.
- [ ] An NPC opens with its stat block, its attack text with numbers; the
      tracker rolls its attack and damage.
- [ ] An item shows cost, weight and description; a table rolls to chat.
- [ ] A map opens on the table (`kraken_open_fg_module` `{ "module": "<pack
      title>" }`, or from the Library): picture, grid, walls, doors (open,
      locked, secret), lights; pins open their pages; tokens stand where
      Foundry had them.
- [ ] A map with levels: each floor is a map; the stairs take a token to the
      other floor.
- [ ] Share the map, join as a player in a browser, move a token: walls stop
      sight and movement, a door opens, lights glow, the player sees no secret
      doors or GM pins, ambient sounds play near their source.
- [ ] A screenshot (`kraken_ui_screenshot`) of a story page and a map.

## 11. Fixing a loss

1. Read the document as Foundry keeps it: the gate's `--json` names each
   record; the module's pack through `readPack`/`modulePacks` in
   `foundryPack.cjs`, or the Foundry system's data model
   (`foundry_source_search` with the Foundry bridge).
2. Change `electron/importers/foundryModule.cjs` (packs and modules),
   `foundryPack.cjs`/`leveldb.cjs` (reading the database), or
   `foundryDocument.cjs` (Export Data JSON). For any module, not one.
3. Add the case to the built-in module in `scripts/check-foundry-import.mjs`
   (or `scripts/check-foundry-document.mjs`) and run it.
4. Mend the packs already made: `npm run repair-foundry-packs -- <module id,
   folder or .zip> "<the pack>.kpack" [more pairs] --dry` says what would
   change (records, kinds changed, fields and records kept, pictures added);
   without `--dry` it writes the pack, the old one kept in
   `<its folder>/.repair-backup`. The importer's output wins, except what was
   added to the pack since: a record's `picture`, `token`, `token3d` when the
   pack's differs, an item's `cost`/`bookcost`, any field the importer does not
   make, every record the module does not have (maps added with
   `pack-maps.mjs`, the GM's own) and every file in the pack. Records are found
   by their Foundry id and keep their record id unless their kind changed (an
   NPC become a character). **Make again** (or `foundry-make`) instead writes
   the pack new and loses those additions.
5. Run section 9 again.

### 11.1 VTT-native formatting & cross-referencing pass

After `foundry-conversion` proves lossless extraction from the Foundry module,
enrich the pack so any plain-text Contents pages, dead printed page-number
citations (`"see page 27"`, `"p. 103"`), unlinked subject/item/table pages, and
unlinked cross-ruleset mentions of monsters, spells, weapons, magic items,
classes, races, skills, chapters, and tables become clickable, draggable
FG-style `<link>`s (with automatic pristine backup to `.enrich-backup/`):

```bash
node scripts/enrich-kpack.mjs "<the pack>.kpack" --dry --audit
node scripts/enrich-kpack.mjs "<the pack>.kpack"
npm run kpack:check -- "<the pack>.kpack"
npm run pack-lists -- "<the pack>.kpack"
node skills/pdf-to-kpack/scripts/check_book_reader.mjs . "<the pack>.kpack"
```

Always review `--dry --audit` for zero false-positive matches before writing.

## 12. The hand-over

1. The pack's full path, records and pictures.
2. The output of each check in section 9, as printed.
3. The gate's `gap` and `source` lines, and the importer's report (`made[].report`).
4. The play test checklist with each result.
5. What did not come over (section 6), per module, with counts.
6. Any importer change, and the packs repaired (`repair-foundry-packs` output) or remade.

## 13. Reference

| What | Where |
|---|---|
| Module to pack | `electron/importers/foundryModule.cjs` (`readFoundryModule`, `makeFoundryPack`) |
| Compendium packs | `electron/importers/foundryPack.cjs` (`readPack`, `modulePacks`: LevelDB and NeDB), `electron/importers/leveldb.cjs` |
| Export Data JSON | `electron/importers/foundryDocument.cjs`, `electron/content.cjs` |
| Scenes on the table | `electron/importers/fgMaps.cjs` (`foundryImageScene`) |
| Data folder, listing, making | `electron/foundryData.cjs` (the order), `electron/studioSettings.cjs` (the setting), `electron/backend.cjs` (`foundryDataFolder`, `foundryModulesView`, `makeFoundryPacks`), `electron/packWorker.cjs`, Settings > Table & Tools, `kraken_studio` `foundryDataFolder` |
| UI | `src/books/Packs.tsx` (From Foundry VTT), Records window (Import from Foundry) |
| Agent tools | `kraken_packs` (`foundry`, `foundry-make`), `kraken_foundry_import`, `kraken_open_adventure`, `kraken_books`, `kraken_library` |
| Checks | `npm run foundry-conversion` (the gate), `npm run repair-foundry-packs`, `npm run foundry-import`, `npm run foundry-data-folder`, `npm run pack-lists`, `npm run kpack:check`, `scripts/check-foundry-document.mjs`, `npm run foundry-bundle-ui` |
| Formats | `docs/kpack-format.md`, `docs/adapting-content.md` section 4 |
