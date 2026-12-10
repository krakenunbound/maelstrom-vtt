# Creator and ruleset guides

Maelstrom VTT is **ruleset-pack driven**: the ruleset tells Maelstrom how to behave, not the other way around. You do not need to edit Maelstrom's source code to run a new tabletop RPG, homebrew setting, or custom dice system.

A creator — or an AI assistant reading your game's rules — packages a game's character sheet layout, derived math formulas, dice mechanics, combat tracker rules, character wizard, drag-and-drop rules, and advancement into a single `.kpack` file carrying a `game.json` (or `ruleset.json`). Drop that `.kpack` into your `Packs/` folder, click **Folders → Refresh** (or restart Maelstrom), and the new game appears on the Campaign Screen and syncs automatically to every player's browser.

## Creator guide chapters

| Guide | What it covers |
|---|---|
| [Building a ruleset pack](building-a-ruleset.md) | Core philosophy, `.kpack` anatomy, `game.json` / `ruleset.json`, `acceptFrom` cross-compatible adventures, three complete starter templates (2d6 sci-fi, modern d20, dice pool), and packaging commands. |
| [Ruleset schema, formulas and combat API](ruleset-reference.md) | Complete field-by-field reference for `game.json` v2, safe formula engine functions, `derive` pipeline, dice syntax & `rolls`, all 18 declarative sheet parts, auto-edit whitelist, combat cascades, wizards, drag-and-drop, and advancement. |
| [Books, adventures and modules format](books-and-modules-guide.md) | `kraken-pack.json` v3, `records.json` record schemas, Book Reader chapters & blocks, formatted text XML tags, color-coded `<link>` classes, cross-book `@Book Name` links, and licensing. |
| [Dice, sound, art packs and theming](dice-sound-art-and-theming.md) | Every folder under `Documents/Maelstrom VTT/`, custom 3D Dice Packs, Dice Towers, Sound Packs, Art Packs, Tokens, Portraits, Decals, Wallpapers, GM Icons, Light/Dark theme rules, and CLI verification gates. |

## Where custom content lives

All personal and community content sits inside `Documents/Maelstrom VTT/` (one subfolder per asset kind):

| Folder | What you drop here | Format |
|---|---|---|
| `Packs/` | Rulesets, core rulebooks, supplements, bestiaries, adventures | `.kpack` |
| `Dice/` | Custom 3D dice sets | `.kpack` |
| `Dice Towers/` | Custom dice tower overlays | `.png`, `.webp` |
| `Sound Packs/` | Sound effects, ambience loops, music tracks | `.kpack` |
| `Art Packs/` | Map tiles, props, handouts, art collections | `.kpack` or folders |
| `Tokens/` | Top-down or circular creature tokens | `.png`, `.webp` |
| `Portraits/` | Character portrait art | `.png`, `.webp`, `.jpg` |
| `Background Decals/` | Tabletop centerpiece decals | `.png`, `.webp` |
| `Wallpapers/` | Tabletop surface textures (tiled or full-bleed) | `.png`, `.webp`, `.jpg` |
| `GM Icons/` | Custom GM badge icons | `.png`, `.webp` |

## Build a ruleset with your AI in 5 minutes

Hand your AI assistant your game's rules (SRD, PDF, or homebrew notes) along with [Building a ruleset pack](building-a-ruleset.md) and [Ruleset schema, formulas and combat API](ruleset-reference.md), using this prompt:

```text
Create a drop-in Maelstrom VTT ruleset pack for <GAME NAME>.
Follow docs/wiki/building-a-ruleset.md and docs/wiki/ruleset-reference.md.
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

Drop the validated `.kpack` into `Documents/Maelstrom VTT/Packs/<Game Name>/`, refresh folders in Maelstrom VTT, and start playing immediately.
