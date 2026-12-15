---
name: campaign-migration
description: Migrate a live Fantasy Grounds campaign (campaigns/<name>), Foundry VTT world (worlds/<id>), or Roll20 VTTES export (.json) directly into a ready-to-play Maelstrom VTT campaign with PCs wired to the Party Sheet, maps/assets copied, and Campaign Health Check verified.
---

# Live Campaign & World Migration

Use this skill when a GM has an **active running campaign** in Fantasy Grounds, Foundry VTT, or Roll20 and wants to resume play in Maelstrom VTT without rebuilding PCs, story notes, homebrew NPCs, or custom maps by hand.

## What Transfers Automatically

### Fantasy Grounds (`campaigns/<name>/`)
- **Ruleset** auto-detected from `campaign.xml` (`SiegeCore` → Castles & Crusades, `5E` → D&D 5E, `3.5E` → D&D 3.5E, `PFRPG` → PFRPG, `2E` → AD&D 2E, `MGT2` → Traveller, etc.).
- **PCs (`<charsheet>`)** → `character` records automatically wired into the **Party Sheet** (`id: "party"`).
- **Campaign content (`db.xml`)** → Story (`<encounter>`), Notes (`<notes>`), Homebrew NPCs (`<npc>`), Items (`<item>`), Spells (`<spell>`), Encounters (`<battle>`), Treasure Parcels (`<treasureparcels>`), Quests (`<quest>`), Tables (`<tables>`), Maps (`<image>`).
- **Self-healing XML** → Dirty XML in `db.xml` (bare `&`, HTML entities, `<br>`, `AC < 15`, control chars) is healed automatically and logged in `diagnostics.xmlHealed`.
- **Assets** → `images/` copied to `Documents/Maelstrom VTT/Campaigns/<name>/Maps/`, `tokens/` & `portraits/` copied to `.../Assets/{tokens,portraits}/` and references rewritten to `@campaign/...`.
- **Active modules (`modulestate.xml`)** → Matched against installed `.kpack` files and auto-activated; unmatched modules are reported so the GM knows which books to convert next.
- **Calendar & MOTD** preserved.

### Foundry VTT (`Data/worlds/<id>/`)
- Reads **both v11+ LevelDB directories and v10 NeDB `.db` files** purely read-only (never locks or touches Foundry's folder).
- **Ruleset & multi-system stats** → Full stat adapters for `dnd5e`, `castles-and-crusades`/`siegecore`, `D35E`, `pf1` (→ `PFRPG`), `ars` (→ AD&D 2E), `mgt2e`/`twodsix` (→ Traveller), `cairn`, `basicfantasyrpg`, `foundry-ironsworn`/`starforged`, `fate-core-official`, and `blades-in-the-dark`.
- **PCs** wired into **Party Sheet**; **Journals** → Story entries with folder categories & resolved `@UUID` links; **Items/Spells/Feats**, **RollTables**, and **Scenes** (background maps, walls, doors, lights, notes, tiles, regions, tokens).

### Roll20 / VTTES (`.json`)
- Imports PCs (wired to Party Sheet), NPCs, Handouts (as Story entries with GM notes in frames), Rollable Tables, and Pages (including dynamic lighting `walls` paths).

---

## Procedure (Agent or UI)

### In the App UI (No Agent Required)
1. Open **My Campaigns** → click **Migrate from FG / Foundry…**
2. Pick a detected FG Campaign or Foundry World (or click **Browse Folder…** / **Browse File…** / drag-and-drop).
3. Click **Import Campaign** — the imported campaign immediately appears in **My Campaigns** with an initial verified backup ready.

### Via MCP Agent Tools
1. **Preview first (dry run):**
   ```json
   kraken_migrate_campaign { "path": "<path-to-campaign-or-world>", "dryRun": true }
   ```
2. **Import:**
   ```json
   kraken_migrate_campaign { "path": "<path-to-campaign-or-world>", "name": "Optional Campaign Name" }
   ```
3. **Verify Campaign Health:**
   Run `kraken_campaigns { "action": "health", "id": "<created-campaign-id>" }` and confirm **0 critical/warning findings** and **1 verified backup ready**.
4. **Activate any missing books** listed in `unmatchedModules` (using `kraken_pack_import` if the GM has their `.mod`/Foundry module on disk), then host and confirm the Party Sheet and maps open cleanly.
