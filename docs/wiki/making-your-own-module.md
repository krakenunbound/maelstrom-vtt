# Making your own module or rulebook (DM manual)

You can build your own adventures, campaign settings, monster compendiums, item catalogs, and full rulebooks for Maelstrom VTT in three ways — from **zero-code inside the app** to **hand-authored `.kpack` books** or **AI-assisted conversions** from PDFs and other VTTs.

---

## 1. The No-Code Way: Build in a Campaign and Export

Just like Fantasy Grounds' `/export`, you can author an entire module inside Maelstrom VTT using the normal GM windows and export it as a single portable `.kpack` file.

### Step 1: Create a dedicated authoring campaign
1. On the Start screen, click **+ New Campaign**, pick the ruleset your module is for (for example **AD&D 2E**, **D&D 5E**, **D&D 3.5E**, **Castles & Crusades**, **Pathfinder 1E**, or **Worldbuilding** for system-agnostic content), and name it something clear like `Authoring — Saltmarsh Homebrew`.
2. Keeping authoring in its own clean campaign ensures you only export the records you actually created, without accidentally sweeping in play-session clutter.

### Step 2: Build your records inside the campaign
Create everything from the right-hand sidebar:

- **Story (`World → Story`):** Write keyed room entries, chapter read-aloud boxes, and GM notes. Drag any NPC, Encounter, Parcel, Table, Quest, or Map link straight into a story entry so you can click it during play.
- **Maps (`Campaign → Images` or `Map Studio`):** Import map artwork or paint maps from scratch in [Map Studio](map-studio.md). Add **Walls, Doors, Windows, Secret Doors, Terrain/Pillars, and Lights** — Maelstrom preserves all LOS walls, lights, grid alignment, and map pins when you export!
- **NPCs & Monsters (`Campaign → NPCs`):** Click **New**, unlock the record with the pencil icon, fill in stats/attacks/special abilities, and assign a portrait and token.
- **Encounters (`Campaign → Encounters`):** Click **New**, drag NPCs in, set counts, and pin their starting token placements directly onto your map.
- **Items, Spells, Classes, Races, Feats & Skills:** Create custom gear, magic items (with Identified/Unidentified descriptions), spells, subclasses, feats, and backgrounds in their sidebar lists.
- **Treasure Parcels, Quests, Locations & Random Tables:** Build loot parcels ready to drop on the Party Sheet, XP quests, keyed locations, and rollable tables (with `[2d6]` or `[Other Table]` nested rolls).
- **Pregenerated Characters (`Player → Characters`):** Any campaign character you include exports as a pregenerated character sheet players can claim in future campaigns.

### Step 3: Export to a `.kpack`
1. Open **Library → Modules** and switch to the **Export** tab (or type `/export` in chat).
2. Fill in the module details:
   - **Name / Title:** How the module appears in **Modules** and **Books**.
   - **Category:** Groups your module neatly on the shelf (e.g., *Adventure*, *Core Rules*, *Setting*, *Bestiary*, *Homebrew*).
   - **Author:** Your name or table credit.
   - **For any game:** Tick this if the pack is system-agnostic (maps, art, generic tables, or setting lore); leave unticked to tie it to the campaign's ruleset.
   - **Players may read it:** Tick this for player-facing handbooks, spells, or gear; leave unticked for GM-only adventures and monster books.
3. Choose what to include:
   - Tick whole record types (**Images and maps**, **NPCs**, **Items**, **Spells**, **Story**, **Encounters**, **Parcels**, **Tables**, **Quests**, **Locations**, **Classes**, **Races**, **Feats**, **Characters**), **or** drag individual records onto the drop zone to cherry-pick.
4. Click **Export**. Maelstrom writes the finished `.kpack` directly into your `Packs/<Game>/` folder (or `Packs/Any/` if *For any game* is ticked).
5. Open any other campaign of that ruleset, go to **Modules**, and toggle your new pack active — every map, wall, light, NPC, item, encounter, and link comes along automatically!

---

## 2. Editing & Adding Book Pages Inside the Book Reader

If you want to customize an existing book or add house-rule chapters to a campaign's reference manual:

1. Open any active book in **Library → Books**.
2. Click the **Lock** icon at the top right of a page to unlock it:
   - Click **Add here** beneath any block to insert **Text**, **Two Columns**, **Header**, **Image**, **Text + Image (Left/Right)**, or **Links** blocks.
   - Drag NPCs, items, spells, maps, or sounds from the **Sound** window straight into a Links block.
   - Reorder or delete blocks with the controls beside each block, then re-lock the page.
3. Click the **Lock** icon above the **Table of Contents** sidebar to add **+ Chapter**, **+ Section**, or **+ Page**, rename headings in place, or drag pages to reorder them.
4. Your edits are saved safely in the campaign without modifying the original `.kpack`, and players reading a shared book see your updated pages immediately. Click **Back to the book's own page** anytime to revert.

---

## 3. Where Every Custom Pack & Asset File Goes

Every file you add to Maelstrom lives in one content folder (open it anytime via **System → Folders & Content → Open Maelstrom folder**):

- **Windows:** `Documents\Maelstrom VTT\` (or wherever you moved it via *Change Maelstrom folder…*)
- **Linux:** `~/Documents/Maelstrom VTT/`

| Content Type | Subfolder | Format |
|---|---|---|
| Rulebooks, Supplements, Adventures, Bestiaries, Map Packs | `Packs/<Game Name>/` (or `Packs/Any/`) | `.kpack` |
| Custom Rulesets (`game.json`) | `Packs/<Game Name>/` | `.kpack` |
| 3D Dice Packs | `Dice/` | `.kpack` |
| Sound Packs (SFX, Voices, Ambience, Music) | `Sound Packs/` | `.kpack` |
| Character & Creature Art Packs | `Art Packs/` | `.kpack` |
| Loose Tokens & Portraits | `Tokens/`, `Portraits/` | `.webp` / `.png` |
| Dice Towers, Decals, Wallpapers, GM Icons | `Dice Towers/`, `Background Decals/`, `Wallpapers/`, `GM Icons/` | `.webp` / `.png` |

> **Tip:** After dropping new files into any folder, click **System → Folders & Content → Refresh all folders** (or **Refresh** inside Modules, Dice, or Sound). Maelstrom picks them up live without kicking connected players.

---

## 4. Hand-Authoring Full Illustrated Rulebooks & Custom Rulesets

When you want publication-grade Book Reader chapters, complex tables, inline art, cross-book links (`@Book Name`), or a brand-new tabletop RPG ruleset:

1. **Pack anatomy (`.kpack` is a standard `.zip` archive):**
   - `kraken-pack.json` — metadata (`name`, `title`, `ruleset`, `kind`, `group`, `order`, `hasBook`, `hasStory`, `forPlayers`, `cover`, `thumbnail`, `author`).
   - `records.json` — array of structured records (`refindex`, `refpage`, `npc`, `item`, `spell`, `class`, `race`, `feat`, `story`, `battle`, `treasureparcels`, `tables`, `image`, etc.).
   - `images/...`, `tokens/...`, `sounds/...` — compressed WebP/PNG art and OGG/MP3 audio referenced by path.
   - Include `game.json` only in the defining core rules pack. Set the tray, starting sheet, roll formulas and optional wizard there. [Build a sample](pack-dice-and-characters.md) and test it on both sides of the table.
2. **Read the full technical guides:**
   - [Books, adventures and modules format](books-and-modules-guide.md) — exact `kraken-pack.json` v3 and `records.json` schemas, Book Reader block types, formatted text XML tags, and color-coded links.
   - [Building a ruleset pack](building-a-ruleset.md) — step-by-step guide with 3 complete starter templates (2d6 sci-fi, modern d20, and dice pool).
   - [Ruleset schema, formulas and combat API](ruleset-reference.md) — all 18 declarative sheet parts, safe formula functions, roll modes, and combat cascades.
   - [Dice, sound, art packs and theming](dice-sound-art-and-theming.md) — building custom 3D dice sets, sound packs, art packs, and tabletop themes.
3. **Pack and verify from the command line (using the Maelstrom repo):**
   - `npm run kpack:make` — zips a source folder into a valid `.kpack` and computes record/picture counts.
   - `npm run kpack:check` — validates manifest fields, record types, media paths, and internal/cross-book links.

---

## 4. Playtesting & Promoting Fixes Back Into a `.kpack`

Normally, activated `.kpack` books are read-only so your party's campaign changes never touch the master file. When you want to run a beta playtest and fold bug fixes back into a `.kpack` without leaking party-specific state:

1. Open **Settings → Campaign** and turn on **Module Playtest Mode** *(off by default for normal play)*.
2. Fix problems as you discover them during play or prep:
   - **Door should start open (or locked) to match the prose?** Right-click the door and choose **Starting state → Starts Open / Starts Locked** (updates `wall.ds`, completely separate from clicking a door open during play).
   - **Misaligned walls, bad lighting, grid offset, or trap region?** Edit them in the **Map Editor** and click **☆ Flag** on the Playtest bar for the specific layer (`walls`, `lights`, `settings`, or `regions`).
   - **Prose typo or broken link?** Unlock and edit the page in the **Book Reader**, then click **☆** to flag it as a book fix.
3. Click **Promote fixes…** (in the **Map Editor**, **Book Reader**, or on the book's tile in **Modules**).
4. Review the per-item checklist:
   - Items you flagged are pre-checked; everything else (such as a trap you disabled or a monster you nerfed for tonight's party) starts **unchecked** so it stays only in this campaign.
   - Live play state (tokens, fog of war, drawings, templates, live door clicks, secret door "found" flags, and campaign-only records) is **hard-blocked** and can never enter a `.kpack`.
   - Live door states that differ from their starting state appear under an optional, unchecked-by-default section in case you want to promote a single door you opened during play.
5. Click **Promote Fixes to Book**. Maelstrom saves an automatic `.kpack.bak` backup, patches only your checked items into the `.kpack`, refreshes the shelf, and keeps every unchecked campaign tweak untouched.

---

## 5. Using an AI Agent to Convert PDFs, Fantasy Grounds, or Foundry Books

Maelstrom ships dedicated step-by-step **AI Agent Skills** in the `skills/` folder of the GitHub repository (and writes `AGENTS.md` automatically into your Maelstrom content folder):

- **Master Router & Folder Placement:** `skills/kraken-content/SKILL.md`
- **PDF → `.kpack`** follows `skills/pdf-to-kpack/SKILL.md`. Review the extracted pages, verify the candidate and playtest that exact build. A successful archive check alone cannot establish accuracy.
- **Fantasy Grounds (`.mod`) → `.kpack`:** `skills/fg-to-kpack/SKILL.md`
- **Foundry VTT → `.kpack`:** `skills/foundry-to-kpack/SKILL.md`
- **Original Adventures:** `skills/adventure-authoring/SKILL.md`
- **Custom Rulesets (`game.json`):** `skills/ruleset/SKILL.md`

See [AI agent tools](ai-agent-tools.md) for connecting Claude, Antigravity, or Codex directly to a running Maelstrom table via MCP.
