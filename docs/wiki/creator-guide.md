# Creator and ruleset guides

The GM installs a game's core rules pack once. The host sends its sheet, dice and optional character wizard to players when they join.

Use a `game.json` definition for a new game. For a supplement, adventure or second book in that game, use its exact game name and supply the new content. Keep **Blank sheet** available alongside the wizard in custom games.

## Creator guide chapters

| Guide | What it covers |
|---|---|
| [Pack dice and character creation](pack-dice-and-characters.md) | Build a small test pack and verify the tray, character creation, skill targets and book access. |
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

## Build and test a ruleset with an AI assistant

Try [Pack dice and character creation](pack-dice-and-characters.md) first. Its three files define a small game, a manual sheet, an optional wizard and one rollable table. Use a clean test profile and keep your live campaign separate.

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

## Migrating libraries and validating packs

If you are moving existing campaigns, books, or modules from another VTT (or building a new ruleset pack with an AI agent):

- **In the app (Start Screen):** Choose **My Campaigns > Migrate from FG / Foundry…** to open the unified Migration Hub — scan installed Fantasy Grounds campaigns/modules and Foundry VTT worlds/modules, or browse/drop any `.mod`, unpacked FG folder, Foundry `.zip`/folder, live campaign/world folder, Roll20/VTTES `.json`, or `.kpack`.
- **In the app (at the table):** Open **Library > Modules > Import** (or click **Import / Convert…** on the Modules header) and point at **any folder** (or drag-and-drop files/folders) — Maelstrom recursively auto-detects FG `.mod`/unpacked books/campaigns, Foundry modules/worlds, Roll20 exports, UVTT maps, Dungeondraft packs, and `.kpack` books/dice/sound/art packs, verifies each conversion in staging via `@maelstrom/kpack-tools` v0.1.5, shows color-coded Clean/Review/Failed report cards + `conversions.log`, skips unchanged packs, and lets you auto-activate and open converted books in one click. (**Modules > Packs** also offers classic single/batch FG and Foundry pack conversion.)
- **Agent / CLI tooling:** Use `kraken_migrate_scan`, `kraken_migrate_campaign`, `kraken_pack_import`, `kraken_pack_verify`, and `kraken_ruleset_tools` (`scaffold`, `validate`, `smoke`) via MCP, or the standalone headless `@maelstrom/kpack-tools` v0.1.5 package (`npm run kpack-tools:pack`) — see [AI agent tools](ai-agent-tools.md) and the `skills/migrate-library/SKILL.md` / `skills/campaign-migration/SKILL.md` guides in the repository.
