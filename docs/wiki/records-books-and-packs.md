# Records, books and packs

Maelstrom reads books: rulebooks, bestiaries and adventures, with their pictures, maps and links. Its own games' books come with it; your Fantasy Grounds modules are read where they are; and Maelstrom packs (`.kpack`) make each of your books one file that opens anywhere. This page covers the sidebar, books and modules, packs, sharing with players, and editing records.

![The Player's Handbook open on Dread, beside the Warden's record](../screenshots/books.jpg)

## The sidebar

The sidebar on the right holds everything, as Fantasy Grounds' does:

| Part | What is in it |
|---|---|
| **Tools along the top** | The combat tracker, Effects, the assistant (the AI agent), Map Studio, the players, the Session Log, the Message of the Day (MotD), Folders, settings. |
| **Library** | Modules (every module and pack for the campaign's game, filed by kind and series), Books (the active books, to read), Assets (what each active book supplies, by kind), Sound Sets. |
| **Player** | Characters, Party (the party sheet), Notes. |
| **Campaign** | Encounters, Images (maps and handouts), Items, NPCs, Parcels, Quests, Tables. |
| **World** | Story (each active adventure's story entries, and the campaign's own). |
| **Character** | The game's own lists (classes and races, or Paths and Origins) to drag onto a character. |

The categories fold away, and the arrow at the bottom collapses the sidebar to icons. Every window can be moved, resized and **popped out** to its own window on another monitor. Its sidebar button closes it wherever it is.

**Everything is a link.** Anything that looks like a link can be dragged: onto a sheet, into chat, into a story entry, onto a quick slot.

## Books and modules

For a new game, install its defining core pack first and refresh or restart. Choose that game when you make the campaign. In **Modules**, select **Active** for the books you want in play and **Players** for books your players may use. The **Players** checkbox appears for readable books other than adventures. Some packs contain only records. Look for those in their lists, such as **Tables**, even when there are no pages to read in **Books**.

- **Maelstrom's own books & `.kpack` files:** Maelstrom's bundled games, SRDs (5E, 3.5E, Pathfinder 1E), and any `.kpack` books you drop into `Documents/Maelstrom VTT/Packs` are ready on the shelf automatically — no other VTT required.
- **Optional — coming from Fantasy Grounds:** If you already own **unencrypted** Fantasy Grounds `.mod` files (such as custom modules), Maelstrom can optionally read them in place from your Fantasy Grounds `modules` folder without copying anything (or convert them into standalone `.kpack` books on the **Packs** tab). If Fantasy Grounds keeps its data in a custom location, choose it in **Settings > Table & Tools > Other programs' data folders**. Encrypted vault `.dat` files cannot be read. A campaign's game decides which books fit it.
- **Make a book active** in **Modules** to bring its records (NPCs, items, encounters, maps, story) into the campaign. A book that is not active is off limits: its pages, pictures, maps and records open only once it is.
- **Books** lists only the active books, to read. A player sees only the ones you open to them; a players' book can be shared with the players.
- Every list (Items, NPCs, Spells and the rest) shows every active book's records under the book's name.
- **Modules and Books are filed** by kind (Rulesets, Adventures, Settings, Maps & Tiles, Tokens & Art, Tables & Tools, Other), then by series or line, with each book's cover.
- **Spells** also filter by **School** and by **Class**. A player sees only the spells their own characters' classes can cast (none for a class that casts none).
- **By type or by book:** Items by type (Weapons, Armor & Shields, Magic Items, Potions & Oils, Treasure...), NPCs by creature type, Spells by level and Images by kind, each with a Type filter and a Book filter.
- **Assets** shows what each active book, ruleset or art pack supplies: Maps, Images, Handouts, Portraits, Tokens, Covers, Music, Sounds and Video. Sounds, music and video play in the preview; a map or picture can be made a map, shared, or set as the background.
- **Folders** (the GM's, along the top) shows Maelstrom's folders and what each holds. Drop files on one to add them; **Refresh** reads everything again while the table keeps running, so no player is disconnected.

### Changing a book's pages (the GM's)

A book reads as a manual: a section's pages scroll as one, with a bar between pages, and the contents mark the page you are on. Each page's green mark beside its title is its link: drag it to a quick slot, a note, the story or a map pin.

The lock at the top right of a page unlocks it. Then:

- The **Add here** bar under each block adds a block: text, two columns, a header, an image, text with an image on the right, text with an image on the left, or links.
- Beside each block: delete it, move it up or down, and for an image, make it bigger or smaller.
- An image takes a picture of this book: drop one on it (from Images & Maps) or pick one from its list. Type its caption.
- Type the title and the words in place. A links block takes anything dragged onto it, sounds from the Sound window included (a click plays it for the table).

Lock the page again to read it. Your changes are kept with the campaign, never in the book itself; players reading the book see the changed page. **Back to the book's own page** (the arrow beside the lock) undoes them. If you are beta-testing a module and want to push structural page, record, or map fixes back into the `.kpack`, enable **Module Playtest Mode** in **Settings → Campaign** (see [Making your own module](making-your-own-module.md)).

The lock above the contents, beside Images & Maps, unlocks the contents. Then:

- Type a chapter's, section's or page's name in place (Enter keeps it). A page's title follows its name.
- The arrows move a page, section or chapter up or down; a page moves on into the next section at the end of its own. Or drag a page onto another page (it goes before it) or onto a section's name (it goes to the end).
- **+ Page**, **+ Section** and **+ Chapter** add one. A new page opens, empty: unlock it to write on it.
- The bin takes one out. A page you added is deleted with what you wrote on it; a book's own page comes back with **Back to the book's own contents**.

Contents changes are kept with the campaign too, and players reading the book see them.

### Links in a book

Links work as in Fantasy Grounds: a page, a picture, or a record the book holds (a creature, spell, item, class, race, feat, table, encounter) opens in its own window. A table shows as a table, an equipment list as its sections, and a web link opens in your browser. Dice a page names are chips you click to roll.

## Maelstrom packs

A Maelstrom pack (`.kpack`) is one book in one file: a rulebook, a bestiary, an adventure, a map or token pack. It is Maelstrom's equivalent of a Fantasy Grounds `.mod` or a Foundry compendium pack.

- **Smart Folder Importer (`Modules > Import`):** Point at any folder or drag-and-drop files — Maelstrom automatically discovers Fantasy Grounds `.mod` archives, unpacked FG module folders, live FG campaigns, Foundry VTT modules/worlds, Roll20 exports, Universal VTT maps, Dungeondraft packs, and `.kpack` archives. Every conversion reports a color-coded **Clean / Review / Failed** badge with an expandable details card (converted record counts, media count, unresolved links, external book dependencies, **Copy Report**) and writes a persistent audit trail to `conversions.log` (**Conversion Log** button).
- **Make packs (`Modules > Packs`):** **Make pack** for one Fantasy Grounds book, **Make N packs** for all detected modules, or **Make N Foundry packs** for detected Foundry modules. Each pack holds the book's pages, records, maps with walls and doors, and pictures.
- **Unified Migration Hub:** On the Start Screen, click **My Campaigns > Migrate from FG / Foundry…** to scan installed Fantasy Grounds campaigns/modules and Foundry VTT worlds/modules, or drag-and-drop any file or folder in one place.
- **Where they go:** `Documents/Maelstrom VTT/Packs` (on Linux, `~/Documents/Maelstrom VTT/Packs`). Set `KRAKEN_PACKS` for another folder. **Open folder** on the Packs tab opens it. You can organize each ruleset's folder cleanly with nested subfolders up to **8 levels deep** (for example `Packs/D&D 5E/Rulesets/`, `Adventure Modules/B Series/`, `Supplemental Materials/`, `Tools/`)—Maelstrom scans them automatically while skipping hidden dot-folders and `Wizards`.
- **Names:** one file per book, placed anywhere inside its ruleset folder tree, named after the module's file (`B2 The Keep on the Borderlands (AD&D 2E).mod` makes `B2 The Keep on the Borderlands (AD&D 2E).kpack`). Renaming or reorganizing a pack's file is harmless: Maelstrom also knows it by the book's name inside.
- **On another computer:** install Maelstrom and start it once (it makes the folder), then copy your `.kpack` files into `Documents/Maelstrom VTT/Packs`. Everything opens standalone on any computer.
- **Pack or module:** Maelstrom reads the pack in place of the module, unless the module is newer or the pack was made by an older Maelstrom. Choose **Make again** after you change a module.
- **Maelstrom's own games' books** are packs too, and come with Maelstrom. A pack of your own with the same name is read instead.

**Packs made from your books are yours alone.** Keep them to yourself; never share them.

For the technical layout, see [the current pack format](https://github.com/krakenunbound/maelstrom-vtt/blob/main/docs/kpack-format.md).

## Sharing with the players

Players never see what you have not shared.

- **The eye** on a record's window or its list row opens a menu: **Everyone**, each player (tick as many as you like), or **GM only**.
- **Drag** a record, note, story or picture onto a player's portrait along the top to share it with that player alone.
- A picture's right-click menu has **Show to** each player.

## Editing records

- **New** (on the NPCs, Items and other lists, as Fantasy Grounds' +) makes a record and opens it. A Traveller NPC opens on its own sheet: its six characteristics, skills, armour and weapons, which the tracker fights with.
- **The pencil** in a record's window (Fantasy Grounds' lock) unlocks it: its fields (the game's own list, else the fields that kind of record carries; **+ Field** adds one of your own) and its description in the text editor. Click the lock to read it again.
- **Right-click a row** for **Duplicate** (a copy named "(copy)") and **Delete**. **Undo** shows for a few seconds.
- **Copy to campaign** on a book's record lets you change it without touching the book.

## Identifying items

An item's window has **Identified**, and the name and notes the players see until it is ticked. Unidentified, the players see only those: in the lists, on character sheets, on the combat tracker, in the party sheet's parcel and in chat. The real item never reaches their browsers.

## Random tables

**Campaign > Tables** holds the campaign's tables and the books' alike.

- **New**, or **Import a table**: paste the rows, as `1-3  words`, or comma, pipe, colon or semicolon separated.
- Every table's window has **Roll** (a column, or **GM only**). Unlocked, it edits the die, the columns and every row.
- In a result, `[2d6]` is rolled, `[3x]` rolls the tables it links three times, and `[Other Table]` rolls that table.
- A table opened from a book requires the book to stay active. Players also need continued access. If the GM changes either setting while the table window is open, a new roll can be blocked. Restore access in **Modules** and reopen it. A separate campaign copy remains available under its own permissions.
- Drag a result from the table's window into the chat's entry.
- In chat: `/rollon Rumours -c Column -d 2d6 -hide`.

## Encounters, parcels and quests

- **Encounters** (Campaign > Encounters): see [Combat tracker](combat-tracker.md#encounters).
- **Parcels:** see [Character sheets and wizards](character-sheets-and-wizards.md#parcels-and-treasure).
- **Quests** (Campaign > Quests): XP, text and status. Drop one on the party sheet's XP tab.

## Importing from Fantasy Grounds, Foundry VTT, Roll20 & D&D Beyond

Maelstrom gives you two effortless ways to bring in your existing library:

1. **At the table — `Library > Modules > Import` tab** (or click **Import / Convert…** right on the Modules header): Point at **any folder** (such as an unpacked Fantasy Grounds export folder, a Fantasy Grounds or Foundry `Data` folder, or a Downloads folder) or drag-and-drop files/folders directly onto it. Maelstrom recursively scans the folder, figures out what every item is (FG `.mod`, unpacked FG books, FG campaigns, Foundry modules/`.zip`/worlds, Roll20 exports, Universal VTT maps, Dungeondraft packs, and `.kpack` books/dice/sound/art packs), flags anything already installed, skips unchanged packs automatically, verifies every converted `.kpack` in staging via `@maelstrom/kpack-tools` v0.1.5, shows color-coded **Clean / Review / Failed** pills with an expandable **Conversion Report Card** (per-type record counts, media counts, warnings, healed repairs, external book references, and **Copy Report**), logs every run to `conversions.log` (**Conversion Log** button), and lets you auto-activate and open converted books in one click.
2. **Start Screen — `My Campaigns > Migrate from FG / Foundry…`:** Auto-detects installed Fantasy Grounds campaigns & modules and Foundry VTT worlds & modules, and includes the same smart folder scanner in its **Browse / Drop Any File** tab.
3. **Classic Packs view — `Library > Modules > Packs` tab:** Batch-convert detected FG `.mod` modules (`Make N packs`), Foundry modules (`Make N Foundry packs`), or pick individual files/folders.

What the converters preserve:

- **Fantasy Grounds (`.mod` and unpacked folders):** Self-healing XML parser repairs common dirty XML (control bytes, bare `&`, HTML entities, `AC < 15`, `<br>`) and case-mismatched media paths, embeds a conversion health report inside the `.kpack`, and brings in books, story entries, encounters, NPCs, items, spells, tables, sounds, and maps with walls, doors, lights, weather, and pins. Encrypted vault `.dat` files cannot be read.
- **Foundry VTT (modules, adventure bundles & live worlds):** Converts compendiums (both v11+ LevelDB and v10 NeDB, read-only) with mechanical stat adapters for D&D 5E, Castles & Crusades, D&D 3.5E, Pathfinder 1E (`pf1` → `PFRPG`), AD&D 2E, Traveller, Cairn, Basic Fantasy, Ironsworn/Starforged, Fate Core, and Forged in the Dark, plus map sets with walls, doors, lights, tokens, regions, and music (see [Maps and scenes](maps-and-scenes.md#foundry-map-sets-and-universal-vtt-maps)).
- **Live Campaigns & Worlds:** Import full Fantasy Grounds `campaigns/<name>` folders, Foundry `worlds/<id>` folders, or Roll20/VTTES `.json` exports straight into playable Maelstrom campaigns (see [Campaigns and backups](campaigns-and-backups.md#migrating-a-campaign-from-another-vtt)).
- **Characters:** Import Fantasy Grounds XML characters, Foundry actor JSON, or D&D Beyond 5E character JSON right from **Characters > Import**.
