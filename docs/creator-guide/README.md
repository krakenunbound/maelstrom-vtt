# Maelstrom VTT Creator & Developer Guide

Welcome to the official documentation for building **Rulesets, Content Books, Adventures, Dice Packs, Sound Packs, Art Packs, and Themes** for **Maelstrom VTT (MVTT)**.

A core rules pack can define a game with `game.json`. Its sheet, dice and optional character wizard reach players when they join. Supplements use the same game name and add records. Keep manual creation available alongside the wizard.

> **Interactive Browser Edition:** Open [index.html](index.html) directly in your web browser for a searchable, chapter-by-chapter documentation navigator with copyable templates and dark/parchment themes.

---

## Chapters

| Chapter | File | What It Covers |
|---|---|---|
| **1. Ruleset Guide** | [01-ruleset-guide.md](01-ruleset-guide.md) | Core philosophy, `.kpack` anatomy, `game.json` / `ruleset.json`, `acceptFrom` cross-compatible adventures, 3 complete worked rulesets (2d6 Sci-Fi, Modern d20, Dice Pool), and the AI-assisted authoring workflow. |
| **2. Schema, Formulas, Rolls & Combat Reference** | [02-schema-and-formula-reference.md](02-schema-and-formula-reference.md) | Complete field-by-field API reference for `game.json` v2, safe formula engine functions, all 18 declarative Sheet Parts, Dice & Roll modes, Combat Tracker & damage cascades, Character Wizard parts, Drag-and-Drop rules, and Advancement. |
| **3. Books, Adventures & Modules** | [03-books-and-modules.md](03-books-and-modules.md) | `kraken-pack.json` v3, `records.json` record schemas, Book Reader chapters & block types, formatted text XML tags, color-coded `<link>` classes, cross-book links (`@Book Name`), encounters, and licensing. |
| **4. Dice, Sound, Art, Assets & Theming** | [04-dice-sound-art-and-theming.md](04-dice-sound-art-and-theming.md) | Every content folder under `Documents/Maelstrom VTT/`, Dice Packs, Dice Towers, Sound Packs, Art Packs / Tokens / Portraits, Background Decals, Wallpapers, GM Icons, UI & Theme standards, and CLI verification commands. |
| **5. Pack Dice and Character Creation** | [05-pack-dice-and-characters.md](05-pack-dice-and-characters.md) | Build a test game, then verify creation, checks, dice and sharing. |

---

## Where Content Lives (`Documents/Maelstrom VTT/`)

| Folder | What You Drop Here | Format |
|---|---|---|
| `Packs/` | Rulesets, core rulebooks, supplements, bestiaries, adventures | `.kpack` (zip) |
| `Dice/` | Custom 3D dice sets | `.kpack` (zip) |
| `Dice Towers/` | Custom dice tower overlays | `.png`, `.webp` |
| `Sound Packs/` | Sound effects, ambience loops, music tracks | `.kpack` (zip) |
| `Art Packs/` | Map tiles, props, handouts, art collections | `.kpack` or folders |
| `Tokens/` | Top-down or circular creature tokens | `.png`, `.webp` |
| `Portraits/` | Character portrait art | `.png`, `.webp`, `.jpg` |
| `Background Decals/` | Tabletop centerpiece decals | `.png`, `.webp` |
| `Wallpapers/` | Tabletop surface textures (tiled or full-bleed) | `.png`, `.webp`, `.jpg` |
| `GM Icons/` | Custom GM badge icons | `.png`, `.webp` |

---

## Build and test a ruleset with an AI assistant

Try [Pack dice and character creation](05-pack-dice-and-characters.md) first. Its three files define a small game, a manual sheet, an optional wizard and one rollable table. Use a clean test profile and keep your live campaign separate.

For an original game, give the agent the rules and the edition. A useful starting request is

```text
Use the MVTT ruleset guide and schema reference. Check whether the host
already knows this game and edition. Only its defining core book supplies
game.json. For a new game, use a v3 rules pack with a v2 custom game.
Match the manifest ruleset to the game name. Keep the sheet usable by hand.
List the physical dice in tray order and specify roll formulas separately.
Trace defaults, wizard choices, derived fields and roll targets to the rules.
Build and check the pack. Test both creation routes where available, then
use a GM and a browser player to check dice, rolls and access to tables.
Record expected and observed results. Fix conversion errors in the pack.
Report unsupported mechanics separately. Leave the MVTT source unchanged.
```

For a PDF, follow `skills/pdf-to-kpack/SKILL.md` from the source project before starting. Keep the original PDF, working files and test profile private. A text draft still needs review against the printed pages. Check records, links and tables as well as the text. Run the conversion verifier and test the exact candidate in MVTT. A rebuilt file needs fresh play evidence.

---

## Migrating existing VTT libraries & validating packs

- **In-app Migration Hub:** On the Start Screen, open **My Campaigns > Migrate from FG / Foundry…** to auto-detect and convert Fantasy Grounds campaigns/modules, Foundry VTT worlds/modules, Roll20/VTTES `.json` exports, or any browsed/dropped `.mod`, `.zip`, folder, or `.kpack`.
- **In-table Smart Importer (`Library > Modules > Import`):** Click **Import / Convert…** on the Modules header and point at any folder (or drag-and-drop files/folders) — Maelstrom auto-detects and converts FG `.mod`/unpacked books/campaigns, Foundry modules/worlds, Roll20 exports, UVTT maps, Dungeondraft packs, and `.kpack` books/dice/sound/art packs with staged verification (`@maelstrom/kpack-tools` v0.1.5), color-coded conversion report cards, `conversions.log`, skip-unchanged, auto-activate, and 1-click open.
- **Agent MCP & headless CLI helpers:** `kraken_migrate_scan`, `kraken_migrate_campaign`, `kraken_pack_import`, `kraken_pack_verify`, and `kraken_ruleset_tools` (`scaffold`, `validate`, `smoke`) automate ruleset scaffolding, health inspection, and verification, backed by the standalone deterministic `@maelstrom/kpack-tools` v0.1.5 package (`navigation.json` + `data.scene` v1).
