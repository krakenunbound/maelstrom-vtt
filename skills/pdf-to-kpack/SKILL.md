---
name: pdf-to-kpack
description: Convert a tabletop RPG PDF (rulebook, adventure, setting, supplement) into a Maelstrom VTT .kpack, page by page, until the conversion gate prints DONE. Also use it to check a .kpack someone else made from a PDF. The complete, only procedure for PDF to .kpack in Maelstrom.
---

# PDF to .kpack: the conversion skill

This file is the whole procedure for turning a PDF book into a Maelstrom VTT
(MVTT) pack (`.kpack`) that a GM can run on game night. It is the only one: if
any other note, skill or document says something different about converting a
PDF, this file wins.

Everything here is relative to the Maelstrom repository root, the folder two
levels above this file (`skills/pdf-to-kpack/SKILL.md`). Run every command from
the repository root. The skill's tools are in `skills/pdf-to-kpack/scripts/`.

Contents: 1 The one rule · 2 Stop and ask · 3 Set up the tools · 4 The work
folder · 5 The pack's files and records · 6 Page markup · 7 Maps · 8 Phase A,
set up the book · 9 Phase B, the page loop · 10 Phase C, build · 11 Phase D,
play it · 12 Phase E, the gate and the hand-over · 13 Mistakes conversions
have made · 14 The tools · 15 Problems and what works · 16 Licensing

## 1. The one rule

**You are done when the gate prints `DONE`, and not before:**

```bash
npm run kpack:verify -- "<pack>.kpack" --pdf "<book>.pdf" --work "<work folder>"
```

Its report is the hand-over: paste it as it printed. A pack that opens in
Maelstrom, or that passes `npm run kpack:check`, is not done; those check the
format, not the book.

A real conversion takes hours: every page read against its picture, every
creature, item, spell, table and map made into a record. A 300-page book
finished in minutes has skipped the work. Do not decide the job is "too big"
and make something smaller (page pictures, a text dump, a "reference" pack):
do it page by page, across as many sessions as it takes. The work folder's
files carry the state from one session to the next.

The gate catches shortcuts, not lies. It trusts that a ledger row marked
`checked` was compared with its page, and that `playtest.md` says what really
happened. The user spot-checks both. Some things it does not check at all
(section 12.2): you check those by hand.

## 2. Stop and ask the user (never decide these yourself)

Stop, say what you found, and wait for the answer when:

1. **The book's game is not one Maelstrom plays.** List the games with
   `npm run kpack:verify -- --games`. Do not file the book under `Any`, as
   "reference", or for Worldbuilding campaigns; do not invent a ruleset name;
   do not give the pack a `game.json` of your own. Ask the user whether to
   (a) add the game to Maelstrom first (its rules, sheet and wizard), or (b)
   file the book under a game they name. Adding a game is not part of this
   skill: it is development work in Maelstrom itself, planned with the user.
   Convert the book after the game exists. When the user says `Any`, or to add
   the game, record it in `inventory.json`:
   `"approvedByUser": { "ruleset": "Any" }` or
   `"approvedByUser": { "gameJson": "<game>" }`. The gate fails without it.
2. **Pages are missing or unreadable** (blank in two renderers, cut off, an
   insert or map the book lists that the PDF lacks), after trying the repairs
   in section 15. Say which pages, and what is lost.
3. **The book is not the user's to convert.** A PDF the user gave you and asked
   you to convert is theirs; ask only when something says otherwise.

Everything else you decide yourself, and keep going: do not stop to report
progress, and do not ask "shall I continue?".

## 3. Set up the tools

- Node (the repository's `npm install` done), Python 3 with PyMuPDF and Pillow
  (`pip install pymupdf pillow`), the `unzip` command (Git Bash has it), and
  optionally Tesseract for `compare_region_ocr.py`. The gate runs Python as
  `python -I`, which ignores user site-packages (`pip install --user`, pip's
  fallback on Windows) and `PYTHONPATH`: install PyMuPDF where `python -I -c
  "import fitz"` finds it.
- The GM's packs folder is `Documents/Maelstrom VTT/Packs/<game>/`
  (`KRAKEN_PACKS` moves it).
- Record shapes come from installed packs of the book's game
  (`sample_record.mjs`, section 5.3). If the GM's folder has none for the
  game, build the packs Maelstrom ships (`npm run build-packs`, which writes
  `games/packs/<game>/`) and point the tool at them:
  `KRAKEN_PACKS=games/packs node skills/pdf-to-kpack/scripts/sample_record.mjs "<game>"`.

## 4. The work folder

One folder per book, **outside the repository** (books are licensed; never
commit them or anything made from them). Unless the user names a place, make
them beside the PDF: `<book> work` and `<book> proofing` in the PDF's own
folder. The pack is built from the work folder, so keep proofing material out
of it:

```text
<book> work/
  ledger.csv            one row per PDF page: the state of the page loop
  inventory.json        every thing in the book that becomes a record, by name
  kraken-pack.json      the manifest (section 5.1)
  book-index.json       chapters > sections > pages (section 5.5)
  pages/*.html          the book's text, rebuilt (section 6)
  tables/*.json         rollable tables, checked against pages/ (section 5.6)
  extra-records.json    every record that is not a book page (section 5.4)
  monster-records.json  optional, written by build_monster_records.py (section 14)
  images/               cover, art crops, maps, portraits, as WebP
  tokens/               round creature tokens, as WebP
  playtest.md           what phase D tried in Maelstrom and what it showed
  notes.md              this book's own findings (scan repairs, printed errors, choices made)
<book> proofing/        page renders, OCR drafts, repaired scans: never inside the work folder
```

`kpack:make` packs every picture and sound it finds anywhere in the work
folder (`.png .webp .jpg .jpeg .gif .webm .mp4 .ogg .mp3 .wav .m4a`), under
the same path. That is why proofing renders live beside it, not in it, and why
a record names a file by its path from the work folder (`images/maps/mill.webp`).

### 4.1 ledger.csv

A header row, then one row for every PDF page, in order:

```csv
pdf_page,printed_folio,section,pack_record,content,checked,notes
1,,Cover,reference.refmanualdata.cover,facsimile:cover,yes,
2,1,Introduction,reference.refmanualdata.introduction,reflowed,yes,
3,2,Introduction,reference.refmanualdata.introduction,reflowed,,
```

| column | what goes in it |
|---|---|
| `pdf_page` | 1, 2, 3... every PDF page exactly once, in order (its position in the PDF, not its printed number) |
| `printed_folio` | the number printed on the page, if any |
| `section` | the book section it belongs to |
| `pack_record` | the record path(s) holding it: `reference.refmanualdata.<key>`, where `<key>` is the page's `key` in `book-index.json`. Several joined with `;`. A record may be named by at most 6 PDF pages: a longer section is split at its sub-headings into several book pages |
| `content` | `reflowed` (its text rebuilt), `blank`, or `facsimile:<reason>` (kept as a picture), reason one of `cover`, `art`, `map`, `form`, `handout`, `advertisement`, `credits`, `index` |
| `checked` | `yes` only after you compared the built page with the PDF page (phase B step 6); empty until then |
| `notes` | printed errors kept, repairs made, anything unresolved |

A page of rules or story text is never a facsimile. A page that is mostly a
picture (a map, the character sheet, a handout) is, and the text on it that
matters in play is transcribed where it is used (a handout's words in its
encounter, a sheet's fields in the wizard notes). A `blank` row needs no
`pack_record`; every other row does.

### 4.2 inventory.json

Written in phase A, **before any record is made**, from reading the whole book:

```json
{
  "things": [
    { "type": "npc", "name": "Bog Goblin", "page": 31 },
    { "type": "item", "name": "Bone Whistle", "page": 31 },
    { "type": "spell", "name": "Mist Ward", "page": 40 },
    { "type": "tables", "name": "Marsh Encounters", "page": 9 },
    { "type": "image", "name": "The Mill", "page": 2 },
    { "type": "encounter", "name": "1. Mill Yard", "page": 12 },
    { "type": "battle", "name": "Mill Yard Goblins", "page": 12 },
    { "type": "treasureparcels", "name": "Goblin Leader's Pouch", "page": 12 }
  ]
}
```

`type` is the record type it becomes (section 5.2), `name` the record's exact
name (compared ignoring case and punctuation), `page` its PDF page. The gate
checks each is in the pack, and that every `npc`, `item` and `spell` carries
its game data (section 12.1, gate 7). List all of them: a rules book's every
monster, weapon, armour, piece of gear with a price, spell, class, race,
skill and other character option, every random table and map; an adventure's
every keyed area, fight, hoard, creature variant, map and handout.

### 4.3 playtest.md and notes.md

`playtest.md`: one line per thing tried in phase D and what it showed. The gate
needs at least ten lines that are not empty. `notes.md`: free notes for whoever
works on the book next.

## 5. The pack's files and records

### 5.1 kraken-pack.json

```json
{
  "format": "kraken-pack",
  "version": 3,
  "name": "The Mill on the Marsh",
  "title": "The Mill on the Marsh",
  "ruleset": "D&D 5E",
  "kind": "adventure",
  "group": "Marsh Adventures",
  "order": "M01",
  "cover": "images/cover.webp",
  "author": "<the book's author>",
  "from": { "kind": "pdf", "name": "The Mill on the Marsh.pdf" }
}
```

| field | meaning |
|---|---|
| `format`, `version` | always `"kraken-pack"` and `3` |
| `name` | the book's name. Links name records by it (`npc.bog-goblin@<name>`), and other packs link to it by it: never change it once made |
| `title` | what the lists show |
| `ruleset` | the game, exactly as `npm run kpack:verify -- --games` prints it (section 2 if it is not there) |
| `kind` | `rules` (core rules, supplements, handbooks, monster and spell books), `adventure`, `setting`, `maps`, `art`, `tools` (tables, calendars, pregens), `other`. Only an `adventure` shows its `encounter` records in the Story list |
| `group` | the line or series: `Core Rules`, `Handbooks`, `B series` |
| `order` | a string, sorting inside the group (`B2` before `B10`) |
| `parent` | the `name` of the pack this is a part of, if any |
| `cover` | the front cover picture in the zip |
| `calendar` | the world's calendar, if it brings one: `gregorian`, `greyhawk`, `harptos`, `mystara`, `golarion`, `imperial`, `waning`, `astra` |
| `from` | **required:** `{ "kind": "pdf", "name": "<the PDF's file name>" }`. Gate 10 is strict (every dead link fails) only when `from` says `pdf` |

`kpack:make` fills in the rest (`records`, `contents`, `hasBook`, `hasStory`,
`pictures`, `thumbnail`, `made`).

### 5.2 Records

`records.json` is an array of records. `build_book_records.py` writes it from
`book-index.json` + `pages/`, then adds `extra-records.json` and
`monster-records.json`. Every record:

```json
{
  "id": "the-mill-on-the-marsh:npc.bog-goblin",
  "type": "npc",
  "name": "Bog Goblin",
  "visibility": "gm",
  "source": "The Mill on the Marsh",
  "data": { "name": "Bog Goblin", "fgPath": "npc.bog-goblin@The Mill on the Marsh", "fgCategory": "Chapter 1", "...": "the game's fields" }
}
```

- `id`: `<slug>:<path>`. The slug is the pack's `name` in lower case, every run
  of other characters made one hyphen (`The Mill on the Marsh` is
  `the-mill-on-the-marsh`). The path (`npc.bog-goblin`,
  `reference.refmanualdata.introduction`) is `<type prefix>.<key>`, the key
  lower-case letters, digits and hyphens, unique in the pack.
- `type`: one of the types below.
- `visibility`: `gm` (default; an adventure's records always), `all` (players
  may see it: a rules book's player chapters, a handout), `owner`.
- `source`: the pack's `name`.
- `data`: the record's fields, always with `name` and `fgPath`
  (`<path>@<pack name>`). Lists inside `data` are objects keyed `id-00001`,
  `id-00002`...; a link field is
  `{ "class": "<class>", "recordname": "<path>@<pack name>" }`.
- `data.fgCategory` (optional): the group a record shows under in the
  Library's lists. Lists sort by category (alphabetical), then by name
  (numbers in order: `2. Hall` before `10. Well`). To keep book order, give
  every record of a chapter the same category and start category names with
  a number (`1 The Mill`, `2 The Marsh`).

| what | `type` | where the GM finds it |
|---|---|---|
| book pages and their contents | `refpage`, one `refindex` | Library > Books |
| creature or NPC | `npc` | Campaign > NPCs; Adventures > NPCs |
| weapon, armour, gear, magic item | `item` | Campaign > Items, the shop |
| spell | `spell` | Spells |
| class, race, skill, feat, background, subclass | `class`, `race`, `race_subrace`, `skill`, `feat`, `background`, `class_specialization` | the character wizard, in a game whose rules read them (copy that game's packs); otherwise only through links |
| random table | `tables` | Campaign > Tables |
| picture or map | `image` | Campaign > Images; Adventures > Maps (maps only, section 7) |
| adventure keyed area or scene | `encounter` | Adventures > Story (only when `kind` is `adventure`) |
| prepared fight | `battle` | Campaign > Encounters |
| treasure | `treasureparcels` | Campaign > Parcels |
| pregenerated character | `pregencharsheet` | Characters |
| ship, wagon, airship | `vehicle` | Campaign > Vehicles |

`kpack:check` accepts a few more types (`quest`, `location`,
`specialability`...), but an active book's records of those types reach no
list: a book's quest or location is a book page and, in an adventure, an
`encounter`. `kpack:check` warns about any type it does not know ("shown
nowhere").

### 5.3 The game's own fields

An npc's AC, hit dice, attacks and saves; an item's cost, damage and weight; a
spell's level, range and duration: these follow that game's existing packs
exactly, because Maelstrom's sheets, shop, tracker and dice read them. Print
real ones and copy their shape:

```bash
node skills/pdf-to-kpack/scripts/sample_record.mjs "<game>"            # which types its packs hold
node skills/pdf-to-kpack/scripts/sample_record.mjs "<game>" npc 3      # three real npc records
```

Never guess a field name. If the game's packs have no record of the type you
need, find the fields Maelstrom reads for that type in its game code
(`grep -rn "<type>" shared/ electron/` from the repository root), and say in
the hand-over what you based the shape on.

### 5.4 Shapes every game shares (extra-records.json)

`extra-records.json` is an array of every record that is not a book page, in
these shapes. Paths below use `@P` for `@<pack name>`.

- **npc** and **item** also carry `"picture": "images/portraits/bog-goblin.webp"`
  (square, 1024) and, for a living creature, `"token": "tokens/bog-goblin.webp"`
  (round, 512, transparent outside the ring), files in the zip. Many records
  may share one file.
- **tables**:
  ```json
  { "name": "Marsh Encounters", "dice": "d6", "mod": 0, "resultscols": 1, "labelcol1": "Encounter",
    "tablerows": {
      "id-00001": { "fromrange": 1, "torange": 2, "results": { "id-00001": { "result": "Bog goblins",
        "resultlink": { "class": "battle", "recordname": "battle.mill-yard@P" } } } },
      "id-00002": { "fromrange": 3, "torange": 6, "results": { "id-00001": { "result": "Nothing stirs" } } } } }
  ```
  `dice` is the die the book names (`d6`, `2d6`, `d100`; several dice as
  `d6,d6`); with no `dice` Maelstrom rolls a die spanning the rows. `mod` is
  added to the roll. A table with several result columns has `resultscols: N`,
  `labelcol1`...`labelcolN` and results `id-00001`...`id-0000N` in each row.
  `"hiderollresults": 1` rolls it hidden from players. A row that sends the
  GM to another table has a `resultlink` with class `table` and that table's
  path (or the exact table name in brackets in its text: `[Marsh Encounters]`).
- **encounter** (a Story entry, an adventure's keyed area): `{ "name": "1. Mill Yard", "text": "..." }`,
  the area's text in the markup of section 6: its read-aloud in `<frame>`, then
  a `<linklist>` of the area's battle, parcel, map and book page:
  ```html
  <frame><p>Fog hangs over a muddy yard...</p></frame>
  <p>Four bog goblins hide behind the woodpile.</p>
  <linklist>
    <link class="battle" recordname="battle.mill-yard@P">Encounter: Mill Yard Goblins</link>
    <link class="treasureparcels" recordname="treasureparcels.mill-yard@P">Parcel: Goblin Leader's Pouch</link>
    <link class="imagewindow" recordname="image.mill@P">Map: The Mill</link>
    <link class="reference_manualtextwide" recordname="reference.refmanualdata.mill-yard@P">Book page</link>
  </linklist>
  ```
- **battle** (a prepared fight):
  ```json
  { "name": "Mill Yard Goblins", "npclist": { "id-00001": { "count": 4, "name": "Bog Goblin", "faction": "foe",
      "link": { "class": "npc", "recordname": "npc.bog-goblin@P" },
      "maplink": { "id-00001": { "imageref": { "class": "imagewindow", "recordname": "image.mill@P" }, "imagex": -150, "imagey": 50 } } } } }
  ```
  `count` a number or dice (`1d4+1`). Factions `friend`, `neutral`, `foe`. At
  most 20 creatures load from one row: split a bigger group. One `maplink`
  entry per creature placed, `imagex`/`imagey` in pixels **from the map
  picture's centre, y down** (section 7.4). Maelstrom moves a PDF pack's
  creatures onto the nearest free floor squares of that spot.
- **treasureparcels**:
  ```json
  { "name": "Goblin Leader's Pouch",
    "coinlist": { "id-00001": { "amount": "3d6", "description": "SP" } },
    "itemlist": { "id-00001": { "name": "Bone Whistle", "count": 1, "link": { "class": "item", "recordname": "item.bone-whistle@P" } },
                  "id-00002": { "name": "Silver chain and five gems", "count": 1, "cost": "400 gp" } } }
  ```
  Every piece of the treasure the book gives is a coin row or an item row,
  never only words in the text: a parcel with empty lists hands out nothing
  (gate 10 fails it). Where the book rolls, `amount` or `count` is the dice as
  text, rolled when the parcel is handed out: "2–12 pp" is `"2d6"`, "1d4 × 100
  gp per lair, across 4 lairs" is `"4d4*100"`, "each of the 20 holds 1d6 pp"
  is `"20d6"`. Goods with a value range keep the range in `cost`
  (`"1,000–4,000 gp"`). Copy an item row's other fields from a real parcel
  with `sample_record.mjs`.
- **image**: section 7.

An adventure links the rules book's standard records (`npc.goblin@<rules book
name>`) instead of copying them, and carries only what it adds.

### 5.5 book-index.json

```json
{"chapters":[{"name":"Part One: The Mill","sections":[{"name":"Areas of the Mill","pages":[
  {"key":"mill-yard","file":"pages/mill-yard.html","name":"1. Mill Yard","visibility":"gm","keywords":"yard goblins"}
]}]}]}
```

Chapters, sections and pages are the Books window's contents, in the order
written here, which is the book's reading order. Each page's `key` (lower-case
letters, digits, hyphens; unique) becomes its record path
`reference.refmanualdata.<key>`, the `pack_record` in the ledger. `name` is
the page's title; `visibility` defaults to `gm`; `keywords` (optional) feed the
contents search. One page per section of the book; a section longer than 6 PDF
pages becomes several pages, split at its sub-headings.

### 5.6 tables/*.json

For each book page with rollable tables, `tables/<stem>.json`, where
`pages/<stem>.html` is the page that prints them: an array of

```json
{ "key": "marsh-encounters", "title": "Marsh Encounters", "label": "Encounter", "dice": "d6",
  "rows": [[1, 2, "Bog goblins"], [3, 4, "Giant frogs"], [5, 6, "Nothing stirs in the reeds"]] }
```

`python skills/pdf-to-kpack/scripts/check_roll_tables.py "<work folder>"`
checks, for each:

- `dice` is `NdM` (`d6`, `2d6`, `d100`), and every total it can roll is in
  exactly one row (no gaps, no overlaps);
- exactly one `<table>` in the page matches: its first row's last cell equals
  `label`, and every other row has two cells, the range (`3` or `3-4`, an
  ASCII hyphen) and the result, equal to `rows`.

Make the `tables` records in `extra-records.json` from the same checked rows.
Tables the checker cannot read (several result columns, overlapping printed
ranges) you check cell by cell yourself.

## 6. Page markup (pages/*.html, and every `text` field)

Book pages and Story entries use one small markup. A page file is a fragment
of well-formed XML: every tag closed, attributes quoted, and only the
entities `&amp;` `&lt;` `&gt;` `&quot;` `&apos;` or numeric ones (`&#160;`
for a hard space; `&nbsp;` breaks the build). A `&` in markup, in text or
in a `<link>`'s `recordname` (a pack named "Swords & Spells"), is `&amp;`. In
JSON fields (`fgPath`, a `link` or `resultlink` object's `recordname`) it is a
bare `&`.

### 6.1 Text

| markup | use it for |
|---|---|
| `<p>...</p>` | each of the book's paragraphs, never the PDF's lines |
| `<h>...</h>` | a heading (shown as a heading; `<h1>`-`<h6>` are not headings here, their words run on as plain text) |
| `<b>` `<i>` `<u>` `<sup>` `<sub>` | bold, italic, underline, superscripts and subscripts as printed |
| `<br/>` | a printed line break inside a paragraph (an address, a verse), nothing else |
| `<list><li>...</li></list>` | a bulleted list. There is no numbered list (`<ol>` is not drawn): write the printed numbers or letters in the text, `<p>1. ...</p>` |
| `<table><tr><th>...</th></tr><tr><td>...</td></tr></table>` | every printed table, cell by cell; `<td colspan="2">` for a cell spanning columns (`colspan` on `td` only) |
| `<frame>...</frame>` | **read-aloud (boxed) text**: section 6.2 |
| `<linklist><link ...>...</link></linklist>` | a list of links, one per row (an area's battle, parcel and map) |
| `<link class="..." recordname="...">words</link>` | a link: section 6.3 |

Any other tag is dropped and its words run on into the text around it. Book
text is the book's words. Notes about the conversion or about what the app
cannot do go in `notes.md` and the hand-over, never in a page.

### 6.2 Read-aloud text and other boxes

**Boxed text read to the players goes in `<frame>`**, as its own paragraph-
level element, holding the box's paragraphs:

```html
<p>The yard lies behind the mill's low wall.</p>
<frame><p>Fog hangs over a muddy yard. A great wheel creaks slowly beside the dark mill house.</p>
<p>A lantern swings above the open door.</p></frame>
<p>Four bog goblins hide behind the woodpile.</p>
```

Maelstrom draws each `<frame>` as a box with the GM's **Read aloud** button,
which posts its words to chat and over the map, in Books and in the Story
window alike. A box with a speaker starts with
`<frameid>Old Miller</frameid>`. One printed box is one `<frame>`; a box that
continues on the next page is still one `<frame>`.

**Page frames** are decoration, not read-aloud: a printed sidebar, a boxed
rules note, a stat block on a tinted panel. Write them as a marker line
before and after the boxed part, each marker alone on its own line:

```html
<!-- frame: sidebar -->
<h>Running the Mill</h>
<p>The goblins flee if their leader falls.</p>
<!-- end frame -->
```

Frames `build_book_records.py` accepts: `blue`, `green`, `brown`, `pink`,
`yellow`, `grey`, `sidebar`, `book`, `page`, `picture`, `noframe`, `text1`-
`text5`, and the two read-aloud block frames `boxed` and `sea`. Frames do not
nest, and an image marker cannot sit inside one. Only `boxed` and `sea` are
read aloud (the whole block gets the button): a `<!-- frame: blue -->` block
gets no Read aloud button. Prefer `<frame>` for a printed read-aloud box; use
`<!-- frame: boxed -->` only when the whole block is one box read aloud.

**Packs made with the earlier guide** (it put read-aloud boxes in a `blue`, or
`grey`, page frame) are mended with
`npm run repair-read-aloud -- "<pack.kpack or folder>" --dry`, then without
`--dry`. It touches only packs made from a PDF: every `blue` block, and the
`grey` blocks of an adventure that has no `blue` one, become `<frame>` text;
sidebars, other frames, a rules book's grey notes and text already holding a
`<frame>` are kept. The old pack is kept in `.repair-backup`.

### 6.3 Links

A link is `<link class="<class>" recordname="<path>@<pack name>">words</link>`.
The path is the target record's own (`npc.bog-goblin`), `@` the `name` of the
pack that holds it: this pack, or another book of the same game the campaign
has active (`npc.goblin@<rules book name>`). A link to another book opens only
when that book is active; `pack-lists` lists those links under `linksNeed`
and does not fail them. A link that misspells this pack's own name (its case,
spacing or a few letters) fails. Still read `linksNeed` after every
`npm run pack-lists` and accept only the names of real books the GM has.

| target | `class` | `recordname` |
|---|---|---|
| a book page | `reference_manualtextwide` | `reference.refmanualdata.<key>@P` |
| a creature | `npc` | `npc.<key>@P` |
| an item | `item` | `item.<key>@P` |
| a spell | `spell` | `spell.<key>@P` |
| a rollable table | `table` | `tables.<key>@P` |
| a prepared fight | `battle` | `battle.<key>@P` (its map opens beside it) |
| a treasure parcel | `treasureparcels` | `treasureparcels.<key>@P` |
| a Story entry | `encounter` | `encounter.<key>@P` |
| a picture or map | `imagewindow` | `image.<key>@P` |
| a class, race, skill, feat | the record's type | `<type>.<key>@P` |
| a web page | `url` | `https://...` |
| a sound the book names | `soundplay` | `ss\|0\|<type>\|<subtype>\|<name>`: `<type>` `mood` plays as ambience, `oneshot` as a one-shot, else an effect; `<subtype>` `music` plays as music. Maelstrom plays the GM's sound whose name matches, or the one the GM drops on the link |

Write the link's words as the book prints them. Never invent a class: a
picture link is `imagewindow`, nothing else. Every link must open something:
gate 10 names each link into this pack that does not.

**VTT-native cross-referencing standard (a VTT book is not a flat PDF):**
Every converted book must behave like an interactive hyperlinked VTT manual,
never a static copy-paste of PDF text:
- **Table of Contents page**: never leave a printed Contents page as plain `<p>`
  lines. Build every chapter as `<h>` and every subject/section as a clickable,
  draggable `<link class="reference_manualtextwide" ...>` inside `<linklist>`.
- **Subject & record cards**: every page describing a monster, item, magic item,
  spell, class, race, proficiency/skill, or rollable table must carry an
  explicit `<linklist>` link to its playable record(s) at the top of the page so
  the GM can click to open it or drag its FG-style icon straight into a Note or
  Quick Access slot.
- **No doubled page titles**: do not repeat the page's exact `<h2>` title as a
  leading `<p><b>Title</b></p>` inside the page body.
- **Replace printed page-number citations with live VTT links**: VTT books do
  not have printed page numbers. Replace citations like `"Turn to page 27"`,
  `"see page 117"`, or `"(DMG, p. 103)"` with a clickable `<link>` directly to
  the target section, table, or chapter in this book or the cited ruleset book.
- **Cross-book & internal hyperlinking**: link internal cross-references
  (`Chapter N`, `Appendix N`, `Table N`) to their target page or rollable table,
  and link first mentions per page of monsters (`npc`), spells (`spell`),
  weapons/armour/magic items (`item`), classes (`class`), races (`race`), and
  distinct skills/proficiencies (`skill`) to their records in this pack or the
  game's core rules packs. After building, you can run
  `node scripts/enrich-kpack.mjs "<pack>.kpack" --dry --audit` (then without
  `--dry`) to auto-enrich and audit links across the ruleset, followed by
  `npm run pack-lists` and `check_book_reader.mjs` to prove zero dead links.

### 6.4 Pictures in a page

Art goes on its own line where it sits in the reading flow:

```html
<!-- image: images/art/mill-at-dusk.webp -->
```

The path is from the work folder and the file must exist (the build stops
otherwise). It becomes a centred picture at its own size; a click opens it to
show the players. An inline `<img>` disappears. A map shown in a page is also
an `image` record (section 7) so the GM can open it on the table; link it
from the page with `imagewindow`.

## 7. Maps (image records)

A map is an `image` record. Its picture is the map crop, WebP, in `images/maps/`.

### 7.1 The record

```json
{ "name": "The Mill", "fgCategory": "1 The Mill", "scale": "5 ft",
  "image": { "grid": "on", "gridsize": "50,50", "gridoffset": "0,0",
    "layers": { "layer": [
      { "name": "The Mill", "type": "image", "bitmap": "images/maps/mill.webp",
        "occluders": { "occluder": [
          { "id": "0", "points": "-250,150,-50,150" },
          { "id": "1", "points": "-50,150,0,150", "toggleable": true } ] } },
      { "type": "shortcut", "name": "1. Mill Yard", "matrix": "1,0,0,0,0,1,0,0,0,0,1,0,-150,-50,0,1",
        "shortcut": { "class": "encounter", "record": "encounter.mill-yard@P" } } ] } } }
```

- `bitmap`: the picture's path in the zip. **Nothing checks that it exists**:
  check every map's `bitmap` names a file in `images/` yourself.
- `grid`: `"on"` for battle and building maps, `"off"` for region maps and
  art. Adventures > Maps lists a record when its grid is on, it has walls, or
  its `fgCategory` is `Maps` or `Region map`; the Images lists show every
  picture. So a region map with its grid off that belongs in the Maps list
  takes `fgCategory` `Region map`, not its chapter's category.
- `gridsize`: one square's size in pixels on this picture, both numbers equal.
  For a hex grid add `"gridtype": "hexcolumn"` or `"hexrow"`, `gridsize` the
  distance between adjacent hex centres.
- `gridoffset`: where the first grid line falls, in pixels from the picture's
  top left.
- `scale`: what one square stands for, `"5 ft"` if not given. Read each map's
  own printed scale (`"10 ft"`, `"1 mile"`).
- Keyed maps `visibility: "gm"`; player maps `all`.

### 7.2 Walls, doors and lights (optional)

A map with no walls is fine: the GM can add them in Map Studio. When you add
them, each `occluder` in the picture layer is a wall line or chain:

| field | effect |
|---|---|
| `points` | `"x1,y1,x2,y2,..."`: the chain's corners (section 7.4 for the coordinates) |
| `closed: true` | the chain closes back to its first corner (a pillar) |
| `toggleable: true` | a door |
| `toggleable` + `hidden: true` | a secret door the players do not see |
| `open: true` | the door starts open |
| `allow_vision: true` | seen through, not walked through (a window, bars) |
| `allow_move: true` | walked through, not seen through |
| `terrain: true` | limits sight (trees, rocks); never a door |
| `single_sided: true` | blocks from one side (`counterclockwise: true` turns which) |

Lights go in the same layer: `"lights": { "light": [ { "id": "0",
"position": "x,y", "range": "2,1,4,1", "color": "#FFFFB347" } ] }`, the range
bright squares, bright strength, dim squares, dim strength; with
`"uselighting": "on"` on `image` the map is dark except where lights reach.

### 7.3 Map pins

A pin on the map opens a record (a keyed area's Story entry, or its book page)
when the GM clicks it. Each pin is a layer of its own:
`{ "type": "shortcut", "name": "<the key as printed>", "matrix": "1,0,0,0,0,1,0,0,0,0,1,0,<x>,<y>,0,1", "shortcut": { "class": "<class>", "record": "<path>@P" } }`.
Pin an adventure's keyed areas to their `encounter` records. A pin to a book
page (`reference_manualtextwide`, `reference.refmanualdata.<key>@P`) also
makes that page show a "Map" link that opens the map on the pin.

### 7.4 Coordinates: three conventions

All in pixels of the map picture as stored in the pack:

| what | origin | y |
|---|---|---|
| `gridoffset` | the picture's top left | down |
| battle `maplink` `imagex`, `imagey` | the picture's centre | **down** |
| occluder `points`, light `position`, pin `matrix` x (13th number) and y (14th) | the picture's centre | **up** |

So a point at pixel (200, 300) from the top left of a 700 x 500 picture is
`imagex -150, imagey 50` for a creature, and `-150,-50` for a wall corner or a
pin. Leave the picture layer without a `matrix`.

## 8. Phase A: set up the book (once)

1. **Name the game and check it.** From the cover, title page and credits,
   name the game and edition; run `npm run kpack:verify -- --games`. Not
   listed: **stop and ask** (section 2) before going further.
2. **Read the whole book.** Render and page through every page
   (`pdf_regions.py`). Note its kind (rules, adventure, setting, supplement);
   whether the PDF is **born-digital** (made in InDesign or Word: real text,
   lost drop caps, ligatures) or a **scan** (page pictures with an OCR text
   layer: misread letters, damaged tiles); its chapters and sections; and
   every thing that becomes a record.
3. **Write `ledger.csv`**: a row for every PDF page, `checked` empty.
4. **Write `inventory.json`** (section 4.2). Print the game's record shapes
   with `sample_record.mjs` for each type you will make.
5. **Write `kraken-pack.json`** (section 5.1) and `book-index.json` (section
   5.5) with the book's chapters and sections.

## 9. Phase B: the page loop

Repeat until every row of `ledger.csv` has `checked = yes`:

1. **Take the first row not checked.**
2. **Render the page and look at all of it** before reading a word:
   `python skills/pdf-to-kpack/scripts/pdf_regions.py "<pdf>" <n> --output "<proofing>/p<n>.png"`.
   Find, on the picture:
   - the **columns** and their order, and anything that crosses them (a
     title, art, a table across the gutter, a full-width rule after which the
     columns restart);
   - **read-aloud boxes** (boxed, shaded or italic text addressed to the
     players): each becomes a `<frame>` (section 6.2);
   - **sidebars** and boxed notes: page frames (section 6.2), placed where
     the reading flow meets them;
   - **stat blocks**: the creature's `npc` record (its fields from the
     block), and the block's text in the page as printed, linked to it;
   - **tables**: their rows, columns, multi-line cells, footnotes and dice;
   - **art and maps**: what to crop, and where it sits in the flow;
   - **keyed areas** (an adventure's "12. Guard Room"): each an `encounter`,
     with its `battle`, `treasureparcels` and map pin.
3. **Rebuild the text** into its `pages/*.html` (section 6). Take the PDF's
   text (`pdf_regions.py "<pdf>" <n> --text`, or a column with
   `--region x0,y0,x1,y1` in fractions of the page) only as a draft: read
   every line against the picture and correct it. Join the PDF's lines into
   the book's paragraphs; put back lost drop caps and ligatures; keep the
   book's spelling, numbers and printed errors (note each kept error in the
   ledger).
4. **Crop the page's art and maps** into `images/` as WebP
   (`pdf_regions.py ... --region ... --output "<work folder>/images/art/x.webp"`, or
   `pdf_polygon_art.py` for art that wraps round text), and place them
   (section 6.4). A map gets its full-resolution crop and its `image` record
   (section 7): measure its grid on that crop.
5. **Make its records**: every inventory thing on this page, into
   `extra-records.json`, in the game's shape (sections 5.3, 5.4), linked from
   the page that describes it. Rollable tables also go in `tables/` (5.6).
6. **Compare** the built page with the PDF page: run `build_book_records.py`
   and look at it (`render_book_proof.mjs`, or Books in a test copy): order,
   every word, every number, tables cell by cell, art in place, every
   read-aloud box a `<frame>`, every sidebar framed, links on the words the
   book cross-references. Build after a few pages rather than after each if
   you like, but no row is marked until its own page was compared.
7. **Write the row**: `content`, `pack_record`, `notes`, then `checked = yes`.
   Save the ledger now. Never mark a row you have not done.

When a session must end, stop after step 7; the ledger says where the next one
starts. Before ending, write in `notes.md` anything half-done.

## 10. Phase C: build

```bash
python skills/pdf-to-kpack/scripts/build_book_records.py "<work folder>"
python skills/pdf-to-kpack/scripts/check_roll_tables.py "<work folder>"   # when tables/ has files
npm run kpack:make -- "<work folder>" --out "<test home>/Packs"
```

`build_book_records.py` writes `records.json` (always run it: a `records.json`
from an earlier build is stale). It stops on a page that is not well-formed
XML, a bad frame marker, a picture that is not there, a bad or repeated page
key, or a repeated record id. `kpack:make` counts the records, makes the
thumbnail, writes `<test home>/Packs/<ruleset>/<name>.kpack` and runs
`kpack:check` on it. Always give `--out`: without it the pack goes straight
into the GM's own packs folder. The finished pack is copied there only when
the gate says `DONE`.

## 11. Phase D: play it

The gate checks the book's words and that records open, not that the game
plays right. Play it in a test copy of Maelstrom that cannot touch the user's
own campaigns and settings. Make a test folder outside the repository with
`profile/` and `home/Packs/<game>/` in it (phase C builds the pack into that
`home/Packs`), close any Maelstrom the user has open only if they agree, build
the app once if `dist/` is missing (`npm run build`), and start the copy from
the repository root:

```powershell
$env:KRAKEN_HOME = "<test folder>\home"; $env:KRAKEN_PACKS = "<test folder>\home\Packs"; npx electron . --user-data-dir="<test folder>\profile"
```

`KRAKEN_HOME` makes the copy use the test folder in place of
`Documents/Maelstrom VTT` (its campaigns and folders); `KRAKEN_PACKS` makes it
read the test packs (without it, the app reads the GM's real packs folder);
`--user-data-dir` gives it its own settings. Create a campaign of the book's game, tick the pack under
**Library > Modules**, then work through this list and write each line's
result in `playtest.md`:

**Structure and reading**
- [ ] `node skills/pdf-to-kpack/scripts/check_book_reader.mjs . "<pack>"`
      opens every contents entry, its links and pictures as Books does.
- [ ] Books: the contents show the book's chapters and sections in the book's
      order. Open every page of at least three chapters and every page with a
      table, a box or a map, side by side with the PDF.
- [ ] Paragraphs are the book's paragraphs; headings where the book has them;
      lists, emphasis, superscripts as printed; nothing run together.
- [ ] Every read-aloud box shows a **Read aloud** button; pressing one puts
      its words in chat. Sidebars are framed, not read aloud.
- [ ] Every picture is in its place, the right way up, not clipped.

**Links**
- [ ] Click every link on the pages you read and in every Story entry: each
      opens the page, creature, item, table, fight, parcel or map it names.
- [ ] `npm run pack-lists -- "<pack>"` opens every entry of every list and
      every link in every record; run it after every build.

**Tables**
- [ ] Campaign > Tables: roll every table; for a short one, every die face
      gives the printed result. A row that sends you to another table rolls
      on it.

**NPCs and items**
- [ ] Open each creature: every field the book prints is filled (AC, hit
      points, attacks, saves...). Drag three onto a map and onto the combat
      tracker; roll each attack and its damage.
- [ ] A rules book: build a character with the wizard, buy gear in the shop
      (every item has its price), attack with a melee, a thrown and a missile
      weapon, roll a save and a skill, and fight three of the book's
      creatures.

**Encounters and parcels**
- [ ] Each battle: open its map, then add it to the tracker: the creatures
      land in their room, as many as the book says.
- [ ] Each parcel: hand it out; its coins and items reach the party sheet,
      dice amounts come out rolled.
- [ ] Adventures > Story: entries are in the book's order, each with its
      read-aloud box and its links.

**Maps**
- [ ] Open every map: the grid lies on the art's squares across the whole
      map (corners too), the squares are square, the scale is the book's.
- [ ] Map pins sit on their printed keys and open their entries.
- [ ] Walls and doors, if the pack has them: walls on the drawn walls, doors
      open and close, secret doors hidden from a player.

**Characters**
- [ ] Pregenerated characters: build each through the wizard and compare it
      with the printed sheet.

Fix what is wrong (back to B or C) and try it again.

## 12. Phase E: the gate, then the hand-over

```bash
npm run kpack:verify -- "<pack>.kpack" --pdf "<book>.pdf" --work "<work folder>"
```

On `NOT DONE` each failing gate says what to fix: fix it (back to phase B for
the pages it names), rebuild (C), run the gate again. Loop until `DONE`.

### 12.1 What the gate checks

1. `kpack:check` has no errors or warnings (bar the not-built-in-game
   warning, which gate 2 settles).
2. The game is one Maelstrom plays: built in, or defined by another
   installed pack's `game.json`. `Any`, or a `game.json` in this pack, pass
   only with the user's yes in `inventory.json` (section 2).
3. Every PDF page has exactly one row, in `ledger.csv`, checked `yes`, with a
   valid `content` and a `pack_record` that is in the pack (blank pages
   excepted); no record is named by more than 6 PDF pages.
4. A facsimile page with more than 150 words (of four letters or more) of PDF
   text fails, unless its reason is `map`, `form`, `advertisement`, `credits`
   or `index`.
5. Every reflowed page's records hold at least 90% of its PDF page's words
   (words of four letters or more; PDF words found nowhere in the pack, the
   text layer's misreads, are not counted). Pages with under 20 words, or
   whose words are mostly not in the pack (no usable text layer), are skipped
   and counted: those you check by eye.
6. Pages are rebuilt text: line breaks not over paragraphs x 2 + 50; over 50
   paragraphs, the median paragraph at least 12 words; over 10 pages, at
   least one `<h>`; no run-together words (20 letters or more, not in the
   PDF); no conversion notes in the text; no page under 15 words that the
   ledger does not call a facsimile.
7. Every thing in `inventory.json` is a record of its type and name, and each
   `npc`, `item` and `spell` has at least 3 fields besides `name`, `fgPath`,
   `text`, `description`, `picture`, `token`, `category`, `fgCategory` and
   `source`.
8. The contents (`refindex`) is not empty, opens every page it names, and
   names every page.
9. `playtest.md` has at least 10 lines that are not empty.
10. It plays (`npm run pack-lists`): every record in the Story, Images, NPCs,
    Encounters, Parcels and Tables lists opens with a name; every parcel
    holds coins or items; every table has rows and a die; every Story entry
    has text; every table a row rolls on is found; every link in every record
    opens something in the pack, or names another book (those are listed
    under `linksNeed`, not failed); a link misspelling this pack's own name
    fails.

### 12.2 What the gate does not check (check these yourself)

- that read-aloud boxes are `<frame>` and not page frames;
- that a map's grid fits (a `bitmap` naming a file not in the pack fails
  gate 1);
- links naming another book that is not beside the pack (read `linksNeed` in
  `pack-lists`' output: only real books the GM has);
- walls, doors, lights and pins;
- that numbers (stats, prices, table results) are the book's: only words are
  compared;
- that pages are in the book's order, and that links sit on the right words;
- that creatures land in their rooms and parcels hand out the right amounts.

Phase D's list covers them; say in `playtest.md` what you found.

### 12.3 The hand-over

When the gate prints `DONE`, copy the pack from the test home into
`Documents/Maelstrom VTT/Packs/<game>/` (in Maelstrom: **Folders**, then
Refresh), and hand over, and nothing less:

- the pack's file, where it now is;
- the gate's report, pasted as it printed;
- the facsimile pages and their reasons, and the pages with no usable PDF
  text layer (checked by eye only);
- what phase D tried and what it found;
- anything the app cannot do yet that the book needs.

## 13. Mistakes conversions have made (check for each)

- **A picture of every page with the PDF's raw text under it**, called a
  conversion. Gate 6 fails it.
- **A game Maelstrom lacks filed as "reference"** without asking (section 2).
- **Read-aloud boxes put in a page frame** (`<!-- frame: blue -->`): they get
  no Read aloud button. Use `<frame>` (section 6.2); a pack already made that
  way is mended with `npm run repair-read-aloud`.
- **Numbers read from the wrong row or column** of a printed table (a class's
  to-hit one level band off): check each band's first and last level against
  the book's summary table, not only the class's own page.
- **A summary table, a detail entry and an example that disagree**: keep each
  printed reading in the Book, use the most specific for the record, and say
  which in `notes.md`.
- **Weapons without `damage`**, thrown and missile weapons without `range`:
  they are not attacks.
- **Things a shop sells without a `cost`**: they cannot be bought.
- **Things characters cannot wear typed as armour** (horse barding, siege
  engines): type them `Gear`.
- **Empty fields that mean "none"** (`xpbonus: {}`) where the book gives a
  value: leave a field out when the book is silent, fill it when it is not.
- **A rules book's monsters left as pages**: each is an `npc` record
  (`build_monster_records.py --layout becmi|5e|generic`, section 14, for the
  layouts it reads; check its records against the game's with
  `sample_record.mjs`).
- **Monsters with no `ac`**; **ranges where the rules want dice** (`4-18` is
  `2d8+2`); **one damage for several attacks** (write one per attack in order,
  a word for an effect: `1d10/petrification`).
- **A `+` and a number in an attack's name** (`Sword +1`): the tracker reads it
  as another attack. Put the bonus in the attack or damage field.
- **A creature that saves as a class the game does not have**: give it its own
  `saves`.
- **An adventure printed inside a rules book** kept as pages only: give it its
  encounters, battles, creatures and treasure.
- **An adventure made a game of its own**: its `ruleset` is the game it is
  played in, and it carries no `game.json`.
- **An adventure carrying copies of the rules book's records**: link them.
- **The same item in several books of one game**: write it in the book that
  first sells it.
- **One game split into several rulesets** without meaning to: every book of
  one game uses the same `ruleset`.
- **Battle maps with no grid**, **oblong squares** (scale the picture so the
  squares are square), **battles with no `maplink`**, **`maplink` y counted
  up** (it is down; walls and pins are up), **parcels no encounter links**,
  **encounters with no links**.
- **Treasure left in a parcel's text** with empty coin and item lists: the
  parcel hands out nothing. Enter each coin and item, dice where the book
  rolls (section 5.4). Gate 10 fails it.
- **Links that open nothing**: a path with a typo or a record never made
  (gate 10 names each one), or a link naming the pack by a misspelt name
  (gate 10 fails it; a name far from the pack's shows under `linksNeed`).
- **A map whose `bitmap` names a file that is not in the pack**: it opens
  blank. Gate 1 (`kpack:check`) fails it.
- **No `from: { "kind": "pdf" }`** in the manifest: gate 10 then lets dead
  links through.
- **Story entries in the wrong order**: give them `fgCategory` and names that
  sort (section 5.2).
- **A table that rolls on another only by a name that differs** (`[Gems, 100
  gp]` for the table "100 gp Gemstones"): give the row a `resultlink` to the
  table, or write its exact name.
- **Ships, wagons and airships as pages or creatures**: each is a `vehicle`.
- **Picture links with a made-up class**: use `imagewindow`.
- **`&nbsp;` or a bare `&`** in a page: the build stops. Use `&#160;` and
  `&amp;`.
- **Plain-text Table of Contents or unlinked cross-references**: a VTT book is
  not a PDF. Contents pages must link every chapter and subject via `<linklist>`,
  subject pages must link their playable records (items, spells, monsters,
  tables, classes, races), and prose references to chapters, tables, monsters,
  spells, and items must be cross-linked (section 6.3).
- **Notes for the app inside the book's text**: they go in the hand-over.

## 14. The tools (skills/pdf-to-kpack/scripts/)

| script | what it does |
|---|---|
| `verify-conversion.mjs` | the gate (`npm run kpack:verify`); `--games` lists the games |
| `sample_record.mjs` | `"<game>" [type] [how many]`: real records of a type from the game's installed packs, to copy their shape |
| `pdf_regions.py` | `"<pdf>" <page> [--region x0,y0,x1,y1] [--output file.png] [--text] [--dpi 180]`: render a page, crop a region (fractions of the page), or print its draft text |
| `pdf_polygon_art.py` | `"<pdf>" <page> <out.webp> x,y x,y ... [--dpi 350]`: cut art that wraps round text, by a traced outline (fractions of the page) |
| `compare_region_ocr.py` | `"<pdf>" <page> --region x0,y0,x1,y1`: the PDF's text against Tesseract OCR for one region |
| `recover_page_image.py` | `"<pdf>" <page> <xref> <out.jpg>`: a page's scan straight from its image, when the page renders blank |
| `restore_scan_tiles.py` | `<extracted.jpg> <out.png> --from-row <y> --shift <px> [--black n] [--gray-offset n] [--preserve-top n]`: realign a JPEG scan whose 16-pixel tiles shifted |
| `build_book_records.py` | `"<work folder>"`: `book-index.json` + `pages/*.html` + `extra-records.json` + `monster-records.json` into `records.json`, checking markup, frames and pictures |
| `build_monster_records.py` | `<source> "<work folder>" [--layout becmi\|5e\|generic]`, writes `npc` records to `monster-records.json`. `becmi` (default): `<source>` is groups.json for D&D BECMI-style stat tables (Armor Class, Hit Dice, Move, Attacks, Damage, No. Appearing, Save As, Morale, Treasure Type, Alignment, XP value); fills each `<!-- monster stats: <key> -->` marker in a template page with the checked table. `5e`: `<source>` is a text file of checked D&D 5E / SRD stat blocks (the 2014 or 2024 layout), read exactly as the app's Import NPC reads them. `generic`: a text file of short blocks, the name then labelled values (`AC 13 (shield), HP 7 (2d8), Attacks 1 spear, Damage 1d6, Move 30'`, also `HD`, `Morale`, `Save As`, `Alignment`, `XP`, `Special`), unlabelled lines the creature's text. Text blocks are split by a `---` line; a block missing what its layout needs (5E: AC, HP, abilities, CR; generic: AC, HP, attacks) stops the build. Other shapes go in `extra-records.json` |
| `check_roll_tables.py` | `"<work folder>"`: `tables/*.json` against the tables in `pages/` (section 5.6) |
| `audit_book_text.py` | `"<pdf>" "<work folder>" [--first n] [--last n]`: words in the PDF missing from the pages' HTML, to look at |
| `check_book_reader.mjs` | `<repo> "<pack>"`: open every contents entry, link and picture as Books does |
| `render_book_proof.mjs` | `<repo> "<pack>" <out dir> <chromium.exe> [page titles...]`: render pages with the app's stylesheet in a headless Chrome or Edge, check pictures and table widths, save screenshots |
| `pdf_text.py` | a PDF's text per page (the gate uses it) |
| `check_page_ledger.py` | an older ledger check; the gate replaces it |

Repository scripts the gate runs: `npm run kpack:check -- "<pack>"`
(`scripts/kpack-check.mjs`), `npm run pack-lists -- "<pack>"`
(`scripts/check-pack-lists.mjs`). `npm run kpack:make` is
`scripts/kpack-make.mjs`.

## 15. Problems and what works

Findings from earlier conversions, by symptom. **New lessons:** one that any
book could hit goes here, a paragraph under its symptom; a number for one book
(a seam's row and shift, a misprint) goes in that book's `notes.md`. There is
never a second guide.

**Reading order.** View the whole page before choosing an order. Text can run
across upper regions first, then restart below a full-width rule; a paragraph
can continue mid-sentence in another column or on the next page (join it into
one `<p>`); titles and art can cross the gutter. One PDF text block can hold
lines from two columns: split by each line's coordinates. Extraction can
return the left half of every table row before the right: pair cells by y,
assign columns by x. Bound prose around a table above and below so a late
column does not leak in.

**The PDF's text is a draft.** OCR layers misread letters ("po&ble", "magac",
"thcy"), drop words and initials, and put spaces inside words ("R oom"); MuPDF's
`TEXT_INHIBIT_SPACES` flag can recover those. Born-digital PDFs lose drop caps
("his chapter" for "This chapter") and ligatures, and run words together.
Hyphens at line ends are the PDF's, not the book's: join the word. A
re-typeset PDF can keep an older OCR's mistakes in clean type. Read every line
against the picture; recover a missing initial from its printed shape.

**Damaged scans.** A sudden horizontal split with the columns wrapping round is
a shifted JPEG tile stream: take the embedded image out (PyMuPDF), find the
first bad row and the shift on a preview, repair a copy with
`restore_scan_tiles.py` in the proofing folder, and read every line crossing
the seam. A page blank in two renderers may have a broken content stream with
its image intact: `recover_page_image.py`. Colour damage: try each channel (the
blue channel can keep text RGB lost). CCITT and Flate damage can cut a page
short: compare MuPDF and Poppler, and look for the same plate in another
printing or an installed pack, noting where it came from in the ledger.

**Art.** Crop art from the page at its place in the reading flow; trace a
polygon (`pdf_polygon_art.py`) when it wraps round text. Check orientation (a
stored image can be upside down under its page transform). Keep forms and
handouts whole, at a size that keeps their small print legible. Check every
crop for stray letters and clipped strokes.

**Boxes and frames.** A read-aloud box can be four thin vector shapes, one strip
per line (Word), a tinted panel, or a raster border on a scan: propose them by
detection, accept only those confirmed on the page. Text addressed to the
players is a `<frame>`; a box of rules or advice for the GM is a page frame. A
box crossing a column is one frame; a read-aloud box crossing a page is still
one `<frame>`, but a page frame crossing a page is closed and opened again at
the page break. Count the boxes on the page and in the built page.

**Stat blocks.** Read every value against the picture: a stat block's numbers
are where OCR fails most (`l` for `1`, `O` for `0`, dropped minus signs). Each
block is one `npc` record in the game's shape; the page keeps the printed
block and links the creature by name. A block that only changes a standard
creature (more hit points, a magic weapon) is its own record, named as the
book names it.

**Tables.** Inspect every table by row and column (multi-line cells, headers,
footnotes, units, signs, dice). The Book table and the rollable table come from
the same checked cells. A roll needing a separate check per column (treasure):
a fixed one-row parent with a nested table link per category. Overlapping
printed ranges: keep them in the Book, give the competing results on the shared
face in the rollable table. Test every die face.

**Maps.** Measure the grid across many squares on the exported crop itself (not
a reduced proof), give one size, and the offset from the crop's top left;
overlay it and check margins and centre. Several levels on one plate: one crop
each. Hex grids: orientation (`hexcolumn` or `hexrow`), centre phase and both
neighbour pitches; the hex size is the distance between adjacent centres.
Read each map's own printed scale. Region maps may stay ungridded. Place pins
and `maplink`s from the printed key's position, converted with section 7.4.

**Creatures in the tracker.** Fixed damage is the bare number. An effect-only
attack gets a word, not dice; an attack left blank gets a default attack. One
battle row loads at most 20 creatures: split a larger group into rows. A keyed
creature (fixed HP, a magic weapon) is its own record when it differs from the
bestiary. Check every attack in the tracker, not only in the record.

**Pregenerated characters.** Build each through the wizard with gear named
exactly as the shop names it; compare HP, AC, scores, spells and equipment with
the printed sheet, and note any difference.

**Branching solo adventures.** One page per numbered entry; check every choice's
target against the print, then walk the links from the first entry and report
any entry missing or unreachable.

## 16. Licensing

Convert only books the user owns, for their own use. A book's content is its
publisher's: packs made from licensed books, their work folders and proofing
are never committed to the Maelstrom repository, uploaded or shared.
