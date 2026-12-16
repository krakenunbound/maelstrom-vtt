# Chapter 3: Books, Adventures & Content Modules (`.kpack`)

A defining core rules book carries a root `game.json` and uses `kind: "rules"`. A second book for that game uses the exact same `ruleset` and omits both `game.json` and `ruleset.json`. Reserve `Any` for genuinely game-independent material, including the two MVTT help books. See [Pack dice and character creation](05-pack-dice-and-characters.md) for a complete example.

---

## 3.1 `kraken-pack.json` (Format v3)

```json
{
  "format": "kraken-pack",
  "version": 3,
  "name": "Frontier Equipment Guide",
  "title": "Frontier Equipment & Starships",
  "ruleset": "Frontier 2d6",
  "kind": "rules",
  "group": "Supplements",
  "order": "02",
  "parent": "",
  "hasBook": true,
  "hasStory": false,
  "forPlayers": true,
  "cover": "cover.webp",
  "thumbnail": "cover.webp",
  "author": "Your Name",
  "calendar": "gregorian"
}
```

| Field | Values / Meaning |
|---|---|
| `name` | Canonical pack ID used in cross-book links (`@Pack Name`). Keep stable. |
| `title` | Human-readable title shown in Library and Modules. |
| `ruleset` | Exact game name (e.g. `"D&D 3.5E"`, `"Frontier 2d6"`, or `"Any"` for universal packs). |
| `kind` | `rules`, `adventure`, `setting`, `maps`, `art`, `tools` or `other`. A bestiary belongs under `rules` and tokens under `art`. |
| `group` / `order` | Shelf category and natural sort order (`"B2"` sorts before `"B10"`). |
| `hasBook` | `true` when the pack contains a browsable Book Reader (`refindex` + `refpage` records). |
| `hasStory` | `true` for adventures with keyed Story / Encounter rooms. |
| `forPlayers` | `true` to open book to players automatically when activated; `false` for GM-only (adventures, bestiaries). |

---

## 3.2 `records.json` Record Structure

`records.json` is a JSON array of records. Every record has:

```json
{
  "id": "frontier-equip:item.lasercarbine",
  "type": "item",
  "name": "Laser Carbine",
  "visibility": "all",
  "source": "Frontier Equipment Guide",
  "data": {
    "fgPath": "item.lasercarbine@Frontier Equipment Guide",
    "type": "Weapon",
    "skill": "guncombat",
    "damage": "3d6",
    "ap": 2,
    "range": "Medium",
    "cost": "2500 Cr",
    "text": "<p>A rugged frontier energy carbine.</p>"
  }
}
```

### Standard Record `type` Values

| `type` | Purpose | Typical `visibility` |
|---|---|---|
| `refindex` | Book Reader Table of Contents (`chapters` -> `subchapters` -> `refpages`) | `"all"` or `"gm"` |
| `refpage` | Individual Book Reader page (`blocks`) | `"all"` or `"gm"` |
| `class` / `race` / `background` / `career` | Character options used by wizards and `lookupRecord` | `"all"` |
| `item` | Weapons, armor, gear, vehicles, magic items | `"all"` |
| `spell` / `power` / `feat` / `skill` | Spells, psionics, feats, and skills | `"all"` |
| `npc` | Monsters, adversaries, allies (dropped onto Combat Tracker) | `"gm"` |
| `encounter` | Keyed adventure room / story entry with read-aloud boxes & links | `"gm"` |
| `battle` | Pre-built encounter group of NPCs + map placement pins | `"gm"` |
| `treasureparcels` | Coin and item parcels handed out via Party Sheet | `"gm"` |
| `tables` | Rollable random tables (`dice`, `tablerows`) | `"gm"` or `"all"` |
| `image` | Battle maps (with optional grid/wall/pin layers) and handouts | `"gm"` |
| `pregencharsheet` | Ready-to-play sample characters offered in Step 1 of character wizards | `"all"` |

---

## 3.3 Book Reader Anatomy (`refindex` & `refpage`)

Maelstrom's Book Reader displays structured multi-chapter rulebooks with a collapsible Table of Contents, search, inline illustrations, tables, read-aloud frames, and live clickable links to every spell, monster, item, and page.

### `refindex` Structure

Give each contents entry a `listlink` with class `reference_manualtextwide`. Its `recordname` must match the page's full `data.fgPath`, including `@Book Name`. Use the `refindex` and `refpage` records in [Tide Study](05-pack-dice-and-characters.md) as a pair. The player's **Tides** link on that page opens the table without requiring a GM sidebar.

### `refpage` Block Types

Each `refpage` has `data.blocks`, a collection of blocks. Give each block a stable key and a numeric `order`.

| `blocktype` | Fields | Layout |
|---|---|---|
| `"header"` | `text` | Section banner heading |
| `"singletext"` / `"text"` | `text` (formatted HTML/XML) | Full-width prose, tables, lists, and link lists |
| `"image"` | `image` (path inside zip), `caption?` | Centered full-width illustration with optional caption |
| `"imageleft"` / `"imageright"` | `image`, `text`, `caption?` | Side-by-side illustration and text column |
| `"dualtext"` | `text`, `text2` | Two-column layout |

---

## 3.4 Formatted Text Tags & Live Links

Formatted text fields (`text` on pages, items, spells, NPCs, encounters) support clean semantic markup:

| Tag | Rendering |
|---|---|
| `<p>...</p>` | Paragraph |
| `<h>...</h>` | Subheading |
| `<b>...</b>`, `<i>...</i>`, `<u>...</u>` | Bold, italic, underline |
| `<list><li>...</li></list>` | Bulleted list |
| `<table><tr><td>...</td></tr></table>` | Styled data table (`colspan` supported) |
| `<frame>...</frame>` | Read-aloud boxed text (optional `<frameid>Speaker</frameid>`) |
| `<linklist><link class="..." recordname="...">Label</link></linklist>` | Clickable, draggable record/page link! |

### Color-Coded Link Classes

Maelstrom styles record links with distinct jewel-toned icons so GMs and players can scan a page at a glance:

| `class` Value | Opens | Visual Badge |
|---|---|---|
| `reference_manualtextwide` / `referencemanualpage` | Book Reader page | Parchment / Gold page link |
| `npc` | Monster / NPC card | Crimson creature badge |
| `spelldesc` / `spell` / `power` | Spell / Power card | Sapphire spell badge |
| `item` / `reference_weapon` / `reference_armor` / `reference_magicitem` | Item card | Amber / Bronze item badge |
| `feat` / `specialability` / `reference_class` / `reference_race` | Feat / Class / Race card | Teal character-option badge |
| `battle` | Combat Encounter window | Encounter badge (+ inline Map link) |
| `treasureparcels` | Treasure Parcel window | Gold parcel badge |
| `imagewindow` | Map or Handout viewer | Map / Picture badge |
| `tables` | Rollable Table window | Die-roll table badge |

### Link `recordname` Syntax

- Same book: `"npc.goblin@My Core Book"` (or relative `"npc.goblin"`).
- Cross-book: `"spell.fireball@SRD 3.5 Spells"` — if the target book is not currently active, Maelstrom shows a tooltip naming the required book instead of breaking.

---

## 3.5 Shared KPACK v3 Extensions & `@maelstrom/kpack-tools`

Converted and authored `.kpack` v3 archives also support two structured metadata artifacts shared across the Maelstrom ecosystem:

- **`navigation.json` (optional):** Preserves hierarchical library and category trees (including nested link targets) alongside `refindex` / `refpage` book chapters.
- **`data.scene` v1 on `image` records:** Stores canonical map geometry (`grid`, `walls`, `doors`, `windows`, `terrain`, `lights`, `ambientLight`, `regions`, and `pins`) including explicit `lighting: false` flags and overlay tile bitmaps.
- **Headless Converter & Verifier (`@maelstrom/kpack-tools` v0.1.5):** Maelstrom's desktop pack worker and standalone CLI share the same deterministic, ZIP-hardened conversion and verification engine (`npm run kpack-tools:pack` / `npm run stage5b`).

---

## 3.6 Licensing & Sharing Guidelines

- **Your own original work** and **open-licensed rules** (CC0, CC-BY, OGL v1.0a, ORC, Cepheus Engine SRD) can be shared freely — always include the required license notice and copyright attribution page inside your `.kpack`.
- **Personal conversions** of commercial PDFs or modules you own are for your personal `Documents/Maelstrom VTT/Packs/` library only — never redistribute copyrighted commercial text or art.
- For PDF conversion and adventure authoring workflows, see `skills/pdf-to-kpack/SKILL.md` and `skills/adventure-authoring/SKILL.md`.

## Testing book tables

To test player sharing, include a readable page and contents entry in a non-adventure pack. Setting `forPlayers` alone on a records-only pack will not add the **Players** checkbox. Activate the pack in **Modules**. Open its table from **Tables** and roll. In a player browser, repeat with the book shared. Keep the window open while withdrawing access. A new roll must be blocked with no new result in chat. Restore access and reopen it. Deactivation also blocks GM rolls from that book. When testing, distinguish the original book record from a separate campaign copy.
