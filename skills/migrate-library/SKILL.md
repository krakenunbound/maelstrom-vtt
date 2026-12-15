---
name: migrate-library
description: Master onboarding playbook for migrating a GM's entire tabletop library (campaigns, worlds, modules, rulebooks, characters, maps, and PDFs) from Fantasy Grounds, Foundry VTT, Roll20, D&D Beyond, or Dungeondraft into Maelstrom VTT with minimal effort and verified zero silent loss.
---

# Migrating a GM's Library to Maelstrom VTT

Use this skill whenever a GM wants to move their existing RPG collection — active campaigns, bought books, homebrew modules, maps, or PDFs — into Maelstrom VTT.

## The Golden Rules
1. **Read-only on original VTT folders.** Never write to or delete files inside Fantasy Grounds, Foundry VTT, or the GM's PDF folders.
2. **Only unencrypted user-owned sources.** Never decrypt or unpack encrypted `vault/*.dat` files in Maelstrom; convert unencrypted `.mod` files, unpacked FG folders, FG campaigns, Foundry `Data/` modules/worlds, Roll20/DDB exports, and user-owned PDFs.
3. **Always verify every output.** A conversion is done only when its gate passes (`kraken_pack_verify`, `npm run fg-conversion`, `npm run foundry-conversion`, `npm run kpack:verify`, or Campaign Health Check = 0 issues).
4. **Fix converter losses in the converter, never by hand-editing a `.kpack`.**

---

## Step 1 — Auto-Scan Everything First
Start with a single MCP call to discover everything on the GM's machine or inside any path they point you to:

```json
kraken_migrate_scan {}
```
Or point at a specific drive/folder/file:
```json
kraken_migrate_scan { "path": "D:\\RPG Library" }
```

`kraken_migrate_scan` classifies every item automatically:
- `fg-campaign` → live Fantasy Grounds campaign (`campaigns/<name>`)
- `fg-module` / `fg-module-folder` → FG `.mod` zip or unpacked module folder (`definition.xml`)
- `foundry-world` → live Foundry VTT world (`worlds/<id>` — LevelDB v11+ or NeDB v10)
- `foundry-module` → Foundry module folder or `.zip` (`module.json`)
- `roll20-export` → Roll20 / VTTES campaign or character `.json`
- `ddb-character` → D&D Beyond 5E character `.json`
- `uvtt-map` / `map-bundle` / `dungeondraft-pack` → Battle maps & art packs
- `pdf` → PDF rulebook or adventure
- `kpack` → Already a Maelstrom `.kpack`

---

## Step 2 — Route Each Source to the Right Pipeline

| Detected Kind | Fast MCP / CLI Action | Detailed Skill |
|---|---|---|
| `fg-campaign`, `foundry-world`, `roll20-export` | Preview with `kraken_migrate_campaign { "path": "...", "dryRun": true }`, then import with `dryRun: false` | [campaign-migration](../campaign-migration/SKILL.md) |
| `fg-module`, `fg-module-folder` | `kraken_pack_import { "path": "..." }` (self-healing XML + case-insensitive media resolution) | [fg-to-kpack](../fg-to-kpack/SKILL.md) |
| `foundry-module` | `kraken_pack_import { "path": "..." }` (full stat adapters for 5E, C&C, 3.5E, PFRPG/pf1, AD&D 2E, Traveller, Cairn, Basic Fantasy, Ironsworn, Fate, FitD) | [foundry-to-kpack](../foundry-to-kpack/SKILL.md) |
| `pdf` | Run `python -I -B skills/pdf-to-kpack/scripts/book_job.py start --job ... --pdf ...` | [pdf-to-kpack](../pdf-to-kpack/SKILL.md) |
| Brand-new unlisted RPG | `kraken_ruleset_tools { "action": "scaffold", "name": "...", "outDir": "..." }` then `validate` & `smoke` | [ruleset](../ruleset/SKILL.md) |
| `map-bundle`, `uvtt-map` | `kraken_open_adventure { "path": "..." }` | [kraken-map-studio](../kraken-map-studio/SKILL.md) |
| `kpack` | `kraken_pack_import { "path": "..." }` (installs into `Packs/<Game>/`) | [kraken-content](../kraken-content/SKILL.md) |

---

## Step 3 — Verify Every Pack & Campaign
1. **For every generated `.kpack`**, run:
   ```json
   kraken_pack_verify { "path": "<path-to-pack.kpack>" }
   ```
   Check `ok === true`, `errors.length === 0`, and inspect `warnings` (missing media, empty tables, broken internal links) and `embeddedReport` (self-healed XML issues or cross-module links).
   - For FG modules, also run `npm run fg-conversion -- "<source>" "<pack.kpack>"` and `npm run pack-lists -- --module-gaps "<pack.kpack>"`.
   - For Foundry modules, also run `npm run foundry-conversion -- "<source>" "<pack.kpack>"`.
2. **For every imported live campaign**, verify via `kraken_campaigns { "action": "health", "id": "<campaignId>" }` (expect 0 critical/warning findings and 1 initial verified backup ready) and host the campaign once to confirm Party Sheet, Story, and Maps open cleanly.

---

## Step 4 — Report Clearly to the GM
Give a concise hand-over table listing:
- Each migrated campaign/book, its detected ruleset, record/PC/map counts
- Any automatically healed XML/media issues (`xmlHealed`, `mediaHealedCount`)
- Any honest gaps (unmatched FG active modules not yet converted, skipped Foundry Macro/Playlist packs, or missing external media)
