<!-- kraken-vtt guide: Kraken writes this file and keeps it up to date. Edit a copy, not this one. -->
# Packs (books)

Your books, one per `.kpack` file: rulebooks, bestiaries, adventures, and map
and token packs. A campaign shows the packs for its game, plus packs marked for
any game. To use one, make it active in **Modules**; to read it, open it in
**Books**. Copy this folder to another computer and every book comes along.

Packs are made by Maelstrom (`npm run kpack:make` for a book you convert yourself). In
**Modules > Packs**, **Make pack** turns a .mod module into a pack; **Make again** after you
change the module. Maelstrom's own games ship their books as packs too.

## Starting a game from a book

Install the defining core pack, refresh or restart, choose its game and
activate the books in **Modules**. For readable non-adventure books,
**Players** controls sharing. An open book table needs continuing access.
In **Characters**, choose **Blank sheet** or **Character Wizard** when both
are available. **New character** opens the only route in other games.

A v2 custom core can keep `blank: true` while supplying `wizard.steps`.
Its `dice.tray` lists slots, including duplicates. Two d6s use
`["d6","d6"]`. To restore them choose the matching game under **Settings >
Dice > Table & Display Rules**. The `Dice` folder is for appearance.

## Names and layout

- One top-level folder per game: `AD&D 2E`, `D&D 5E`, `Castles & Crusades`, `Any`
  (packs for every game), and so on. Inside any game folder you can organize
  `.kpack` files into nested subfolders by type and series — for example:

```text
Packs/
  AD&D 2E/
    Rulesets/
    Adventure Modules/
      A Series/
      B Series/
      I Series/
      N Series/
    Supplemental Materials/
      Class & Race Handbooks/
      Accessories/
      Campaign Settings/
      OSRIC/
    Tools/
```

- Maelstrom recursively scans nested folders (up to 8 levels deep), skipping
  hidden dot-folders (such as `.enrich-backup`) and `Wizards`. A pack's own
  description (`kraken-pack.json`), not its folder, decides which campaigns see
  it and how **Modules** groups it. A custom wizard stays in `game.json`.
- A pack is named after its book: `B2 The Keep on the Borderlands (AD&D
  2E).kpack`. Maelstrom finds a pack by the book's name inside it or by its
  file name, so renaming the file is harmless.
- Added while a campaign is running: drop the file on **Folders > Books &
  modules** in the GM's app, or copy it here, then **Folders > Refresh**. The
  players stay connected.

## What a pack is

A pack is a zip file:

```text
kraken-pack.json   what the book is: name, title, ruleset, kind, group, thumbnail...
records.json       its records: book pages, story entries, creatures, items,
                   spells, encounters, parcels, tables, maps with walls
thumbnail.webp     its icon in Modules and Books
images/... etc.    its pictures, maps, tokens, sounds and video
```

Modules files each pack by its `kind` (Rulesets, Adventures, Settings, Maps &
Tiles, Tokens & Art, Tables & Tools, Other), then its `group` (a series or
line), then the book, then its parts. The full format, with how to make a pack
from a PDF and check it, is `docs/kpack-format.md` in the Maelstrom
repository (`npm run kpack:make`, `npm run kpack:check`).

When a book is both a module and a pack, the pack is read, unless the module
is newer or the pack is in an older format: then the module is read until the
pack is made again.

## For an AI agent

- `kraken_packs` `list` shows each module, its pack (current, older, none) and
  the one being made; `make` makes packs (`books: [ids]` or `["all"]`);
  `folder` gives this folder.
- `kraken_books` (activate, contents, page) and `kraken_library` (list by kind:
  story, npc, battle, parcel, table, image, map) read what is in them. Check
  the record and picture counts after making one.
- Match `ruleset` to the exact built-in or pack-defined name. For a new game
  put a version 2 custom `game.json` in its defining core rules pack.
  Supplements and adventures use that name without another definition.
- See `docs/wiki/pack-dice-and-characters.md` for a working example.
- For PDF conversions follow `skills/pdf-to-kpack/SKILL.md`. Verify the
  candidate and playtest the exact build with both GM and browser player.
- Do not hand-edit a pack while Maelstrom is open. Make a new one instead.
- Encrypted store modules (FG's `vault` `.dat` files) are not listed and
  cannot be read as files. Never try to decrypt them. A store book that FG
  has loaded is read through the Kraken Agent Bridge instead, with
  `scripts/fg-bridge-export/export_book.py` in the Maelstrom repository: its
  records, with their formatting, plus its pictures captured from FG. See
  "Books FG keeps encrypted" in `docs/kraken-pack-format.md`.
- Packs are often licensed books: never upload or share them.
