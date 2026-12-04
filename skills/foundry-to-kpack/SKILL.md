---
name: foundry-to-kpack
description: Bring Foundry VTT content the GM owns into Maelstrom VTT - a module from Foundry's Data/modules (adventures, map packs; its compendium packs) made into a .kpack, a prepared map bundle opened on the table, or one exported Actor, Item or Journal Entry imported as a record - put it in the right folder, make it active in a campaign, and prove it with the checks and a play test. Says honestly what converts and what does not. The complete, only procedure for Foundry VTT content in Maelstrom.
---

# Foundry VTT to Maelstrom: the conversion skill

This file is the whole procedure for bringing Foundry VTT content into
Maelstrom VTT (MVTT). If another note says something different, this file wins,
and the code wins over this file.

Run every command from the repository root (two folders above this file). The
app was called Kraken VTT, so its folder is still `Documents/Kraken VTT`, its
agent tools are `kraken_*` and its environment variables `KRAKEN_*`.

Contents: 1 The rules · 2 What belongs to the GM · 3 Where Foundry keeps
things · 4 Pick the route · 5 Route A: a module made a pack · 6 What converts
and what does not · 7 Route B: map bundles · 8 Route C: one exported document ·
9 Checks · 10 Activate and play test · 11 Fixing a loss · 12 The hand-over ·
13 Reference

## 1. The rules

- **There is no field-by-field gate for Foundry yet** (nothing like
  `npm run fg-conversion`). A Foundry conversion is done when every check in
  section 9 passes **and** the play test in section 10 passes, with their
  output pasted in the hand-over. Never call it done on a record count.
- **A loss is fixed in the importer, never in the pack.** The importer is
  `electron/importers/foundryModule.cjs`. Never edit a `.kpack` by hand.
- When a module uses something MVTT cannot do yet, the job is to add it to
  MVTT, not to leave it out quietly. If you cannot, report it as a gap.

## 2. What belongs to the GM

- **The GM's:** modules installed in their own Foundry (bought premium content,
  bought map packs, free modules they installed), map bundles they downloaded
  from a seller, and documents they exported from their own worlds.
- **Not the GM's to convert:** anything you would have to download for them,
  borrow, or fetch from the web. Ask when unsure.
- A pack of bought content is the GM's own copy. It stays in
  `Documents/Kraken VTT/Packs`. **Never commit a pack, a module, or its art,
  text or maps to this repository, and never share them.**
- Never write to Foundry's folders. MVTT reads Foundry's packs read-only
  (`electron/importers/leveldb.cjs`).

## 3. Where Foundry keeps things

Foundry's user data folder (MVTT's default, `foundryDataFolder()` in
`electron/backend.cjs`):

| System | Path |
|---|---|
| Windows | `%LOCALAPPDATA%\FoundryVTT\Data` |
| Linux | `~/.local/share/FoundryVTT/Data` |

MVTT does not read Foundry's own data path setting. If the GM moved Foundry's
data folder, either give MVTT the module's folder or `.zip` directly (section
5), or set `"foundryDataFolder": "<path to the Data folder>"` in MVTT's
`%APPDATA%\kraken-vtt\studio\settings.json`. Changing Map Studio's folders in
MVTT's Settings rewrites that file and drops this key, so prefer giving the
path.

Inside `Data`:

| Folder | What it holds | What MVTT does with it |
|---|---|---|
| `modules/<id>/` | a module: `module.json` (its manifest: `id`, `title`, `packs`, `relationships.systems`), media, and compendium packs in `packs/` | **converted** into a pack (route A) |
| `modules/<id>/packs/<name>/` | a compendium pack as a LevelDB folder (Foundry v11 and later): `.ldb`/`.sst` tables and a `.log` | read |
| `modules/<id>/packs/<name>.db` | a compendium pack as one NeDB file (Foundry v10 and older) | **not read** (section 6) |
| `systems/<id>/` | game systems (dnd5e, pf2e...) and their own compendia | not converted. An MVTT game is written in the repository (`docs/adapting-content.md` section 5) |
| `worlds/<id>/` | the GM's worlds (`world.json`, `data/`, `packs/`) | not converted. Bring a world's maps as bundles (route B) and single documents as JSON (route C) |

Compendium pack types in `module.json` `packs[].type`: `Adventure`, `Scene`,
`JournalEntry`, `Actor`, `Item`, `RollTable` are read. An `Adventure` document
holds scenes, journals, actors, items and tables inside it; MVTT unpacks them.
`Macro`, `Playlist`, `Cards` packs are not read.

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

The pack is written to `Documents/Kraken VTT/Packs/<game>/<module title>.kpack`
(`makeFoundryPack` in `foundryModule.cjs`, `makePack` in `electron/packs.cjs`).
Its category is Adventures when it has journals, else Maps.

The game comes from the module's system (`relationships.systems[0].id`, or a
pack's `system`): `dnd5e` is D&D 5E; a module with no system is `Any`. Other
systems are named `PF2E`, `PF1`, `OSE`, `SiegeCore` (Castles & Crusades),
`SWADE`, `CPRED`, `MGT2` (Traveller), or the system id itself. A pack whose
game MVTT does not have shows in no campaign: stop and tell the GM.

Errors:

- "That zip holds no Foundry module (no module.json)": not a module zip. It
  may be a map bundle (route B).
- `No Foundry module "<x>" on this computer.`: the id is not in the Data folder
  MVTT reads (section 3). Give the full path.

## 6. What converts and what does not

From `foundryModule.cjs`, as the code is now:

| Foundry | In the pack | Notes |
|---|---|---|
| Scene | a map record (`image`) with the Foundry scene kept whole: picture, grid, walls (senses, doors, open/closed/locked/secret), lights, ambient sounds, notes as pins linked to their journal pages, tiles, drawings, tokens linked to their creatures, regions | Each Foundry v14 level with its own picture is a map of its own; stairs between levels become teleports. A scene with no picture of its own uses a tile covering the map. Monk's Active Tiles that open a journal page become pins. |
| JournalEntry | one story record per page, in order, filed under the journal's name | Text pages: headings, bold, italics, lists, tables, boxed text (`blockquote`, `aside`, read-aloud sections) as frames. Image pages: a link to the picture and its caption. |
| Actor (dnd5e `npc`) | an NPC with the 5E stat block's fields | Attacks and saves worded as a book prints them (`[[/attack]]`, `[[/damage]]`, `[[/save]]` worked out). A portrait or token shared by three or more creatures is treated as a placeholder and left out. |
| Actor (`character`) | an NPC too | Not a character sheet. |
| Item | an item: type, cost, weight, rarity, description, picture | dnd5e fields. |
| RollTable | a table: its dice, ranges and each result's text | |
| Links `@UUID[...]{Label}` | a link to the record, when it is in this module | |

What does **not** come over (report these; do not hide them):

- **NeDB packs** (`packs/<name>.db`, Foundry v10 and older) are skipped. Ask
  the GM to update the module in Foundry v11 or later, which stores packs as
  LevelDB folders, then make the pack again.
- A pack whose manifest `path` names a folder that is not there (for example
  `packs/x.db` when the folder is `packs/x`) is skipped. If a pack you expect
  has no records, compare `module.json` `packs[].path` with the folders.
- Links to documents in **other** modules, systems or worlds: only the label
  text is kept.
- Inline pictures inside journal text (`<img>`) are dropped. Video pages
  become a line naming the video. Other page types (PDF) are empty.
- Inline rolls (`[[/r 1d6]]`) become plain text, not rollable.
- Table results that link to a document keep only their text.
- Media outside the module's own folder (system icons, core icons, other
  modules' art) are left out.
- Actors and items of systems other than dnd5e are read through the dnd5e
  fields: their numbers will be wrong or default. Spells, features and class
  items come over as items. A `character` actor becomes an NPC.
- Macros, playlists (except a scene's own ambient sounds), cards, and module
  scripts or styles.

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

1. **The format:** `npm run kpack:check -- "<the pack>.kpack"`. No errors.
2. **It plays:** `npm run pack-lists -- --module-gaps "<the pack>.kpack"`. It works on any
   pack: every record its lists show opens with its fields, every table rolls,
   every link opens. `FAIL` lines are real problems. `source` lines are gaps
   the module has itself (said, not failed, only with `--module-gaps`). `linksNeed` names other books it links to.
3. **The importer's own test:** `npm run foundry-import -- <module id>`. It
   first converts a small built-in module (scene, walls, door, light, sound,
   pin, tile, two-floor stairs, journal, a 2024 creature, item, table) and
   fails if anything is wrong; then reads each module id you name from
   `FOUNDRY_DATA` (default `%LOCALAPPDATA%\FoundryVTT\Data`) and prints its
   record count and `counts` (scenes, journals, actors, items, tables).
4. **Counts against Foundry** (manual: no script does this). For each pack in
   `module.json`, count its documents in Foundry (Foundry's compendium window,
   or the `foundry-bridge` skill's `foundry_compendium_list` if the GM's
   Foundry bridge is set up). Compare with step 3's `counts` and the pack's
   records: one story record per journal page, one map per scene (more when a
   scene has several levels). Any difference must be explained by section 6.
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

1. Read the document as Foundry keeps it: the module's pack (through
   `readPack` in `foundryPack.cjs`), or the Foundry system's data model
   (`foundry_source_search` with the Foundry bridge).
2. Change `electron/importers/foundryModule.cjs` (packs and modules),
   `foundryPack.cjs`/`leveldb.cjs` (reading the database), or
   `foundryDocument.cjs` (Export Data JSON). For any module, not one.
3. Add the case to the built-in module in `scripts/check-foundry-import.mjs`
   (or `scripts/check-foundry-document.mjs`) and run it.
4. Make the pack again (**Make again**, or `foundry-make`). There is no
   `repair-packs` for Foundry packs: remaking replaces the pack.
5. Run section 9 again.

## 12. The hand-over

1. The pack's full path, records and pictures.
2. The output of each check in section 9, as printed.
3. The count comparison (step 4) per compendium pack.
4. The play test checklist with each result.
5. What did not come over (section 6), per module, with counts.
6. Any importer change, and the packs remade.

## 13. Reference

| What | Where |
|---|---|
| Module to pack | `electron/importers/foundryModule.cjs` (`readFoundryModule`, `makeFoundryPack`) |
| Compendium packs | `electron/importers/foundryPack.cjs`, `electron/importers/leveldb.cjs` |
| Export Data JSON | `electron/importers/foundryDocument.cjs`, `electron/content.cjs` |
| Scenes on the table | `electron/importers/fgMaps.cjs` (`foundryImageScene`) |
| Data folder, listing, making | `electron/backend.cjs` (`foundryDataFolder`, `foundryModulesView`, `makeFoundryPacks`), `electron/packWorker.cjs` |
| UI | `src/books/Packs.tsx` (From Foundry VTT), Records window (Import from Foundry) |
| Agent tools | `kraken_packs` (`foundry`, `foundry-make`), `kraken_foundry_import`, `kraken_open_adventure`, `kraken_books`, `kraken_library` |
| Checks | `npm run foundry-import`, `npm run pack-lists`, `npm run kpack:check`, `scripts/check-foundry-document.mjs`, `npm run foundry-bundle-ui` |
| Formats | `docs/kpack-format.md`, `docs/adapting-content.md` section 4 |
