# Maelstrom VTT Creator & Developer Guide

Welcome to the official documentation for building **Rulesets, Content Books, Adventures, Dice Packs, Sound Packs, Art Packs, and Themes** for **Maelstrom VTT (MVTT)**.

Maelstrom VTT follows one core architectural principle:

> **The ruleset tells the VTT how to behave — not the other way around.**

Instead of editing Maelstrom's source code for every tabletop game, creators (and their AI assistants) package a game's sheet layout, math formulas, dice mechanics, combat tracker rules, character wizard, drag-and-drop rules, and advancement into a single `.kpack` file (`game.json` or `ruleset.json`). Drop that `.kpack` into your `Packs/` folder, click **Refresh** (or restart MVTT), and Maelstrom configures the Campaign Screen, Character Sheets, Character Wizard, Dice Tray, Modifier Bar, Combat Tracker, Party Sheet, and every connected player browser automatically.

> **Interactive Browser Edition:** Open [index.html](index.html) directly in your web browser for a searchable, chapter-by-chapter documentation navigator with copyable templates and dark/parchment themes.

---

## Chapters

| Chapter | File | What It Covers |
|---|---|---|
| **1. Ruleset Guide** | [01-ruleset-guide.md](01-ruleset-guide.md) | Core philosophy, `.kpack` anatomy, `game.json` / `ruleset.json`, `acceptFrom` cross-compatible adventures, 3 complete worked rulesets (2d6 Sci-Fi, Modern d20, Dice Pool), and the AI-assisted authoring workflow. |
| **2. Schema, Formulas, Rolls & Combat Reference** | [02-schema-and-formula-reference.md](02-schema-and-formula-reference.md) | Complete field-by-field API reference for `game.json` v2, safe formula engine functions, all 18 declarative Sheet Parts, Dice & Roll modes, Combat Tracker & damage cascades, Character Wizard parts, Drag-and-Drop rules, and Advancement. |
| **3. Books, Adventures & Modules** | [03-books-and-modules.md](03-books-and-modules.md) | `kraken-pack.json` v3, `records.json` record schemas, Book Reader chapters & block types, formatted text XML tags, color-coded `<link>` classes, cross-book links (`@Book Name`), encounters, and licensing. |
| **4. Dice, Sound, Art, Assets & Theming** | [04-dice-sound-art-and-theming.md](04-dice-sound-art-and-theming.md) | Every content folder under `Documents/Maelstrom VTT/`, Dice Packs, Dice Towers, Sound Packs, Art Packs / Tokens / Portraits, Background Decals, Wallpapers, GM Icons, UI & Theme standards, and CLI verification commands. |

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

## Quick-Start: Build a Ruleset With Your AI in 5 Minutes

You do not need to write Maelstrom engine code to play a new RPG. Hand your AI assistant your game's rules (SRD, PDF, or homebrew notes) together with [01-ruleset-guide.md](01-ruleset-guide.md) and [02-schema-and-formula-reference.md](02-schema-and-formula-reference.md), using this prompt:

```text
Create a drop-in Maelstrom VTT ruleset pack for <GAME NAME>.
Follow docs/creator-guide/01-ruleset-guide.md and 02-schema-and-formula-reference.md.
Produce a folder containing:
  1. kraken-pack.json (format "kraken-pack", version 3, kind "rules", ruleset "<GAME NAME>")
  2. game.json (format "maelstrom-game", version 2, profile "custom") defining:
     - dice tray and modifier presets
     - lookupTables and defaults
     - derive formulas (modifiers, derived stats, armor, initiative, attacks via buildList)
     - rolls (check, save, skill, and any game-specific roll kinds with outcomes & margins)
     - combat (initiative, health/damageMode, attack, damage, npc mapping)
     - sheet (level "arrange" using MVTT core parts)
     - wizard (steps + finish.build "packgame.customBuild")
     - drop rules and advancement rules
  3. records.json containing the game's core items, classes/careers, skills, spells, and NPCs.
Then package and validate it with:
  npm run kpack:make -- "<folder>" --out "<output-dir>"
  npm run kpack:check -- "<pack.kpack>"
```

Drop the validated `.kpack` into `Documents/Maelstrom VTT/Packs/<Game Name>/`, refresh folders in Maelstrom VTT, and start a campaign immediately.
