# Changelog

What changed in each release of Maelstrom VTT (called Kraken VTT until alpha.92). Downloads are on the
[Releases](https://github.com/krakenunbound/maelstrom-vtt/releases) page. The
full log of the work is in [PLAN.md](PLAN.md).

## Unreleased

## 1.4.10: Crypts & Kingdoms Theme Suite & Hover-Only Book Reader Image Overlays

- **Crypts & Kingdoms Official Ruleset Theme (`shared/rulesetThemes.mjs`, `themes.ts`, `Desktop.tsx`, `useWallpaperStyle.ts`, `desktop.css`, `options.cjs`, `settingsTools.cjs`):** Added the bespoke **Crypts & Kingdoms** tabletop theme pairing forest emerald (`#249216`), dark charcoal panels, antique bronze borders, and **Kraken & Rope** (`nautical`) ornate frames with a seamless aged parchment desktop wallpaper, transparent woodcut **Crypts & Kingdoms Crest** center decal, **Wizard Hat and Dice** Crypt Keeper GM icon, and **Oak and Iron** default 3D dice — auto-bound when hosting a Crypts & Kingdoms campaign.
- **Hover-Only Book Reader Image Share Overlays & Decorative Typography (`BookPages.tsx`, `desktop.css`):** Book Reader figure Share buttons now stay hidden until hover/focus (while keeping active `.on` blue shared badges always visible), and small decorative ornaments such as illuminated drop-caps and calligraphic section banners (`< 110px` wide or `< 96px` tall without captions) suppress the floating Share overlay and drop-shadow box so book typography renders cleanly.

## 1.4.9: Savage Worlds & Savage Rifts Full Play Support, Sci-Fi Default Door Audio, Hidden Roll Reveal, 5E Luck & DM Assistant Overhaul

- **Savage Worlds (SWADE) & Savage Rifts Full Play Support (`WizardSwade.tsx`, `SwadeAdvanceDialog.tsx`, `SwadeTableBar.tsx`, `custom.mjs`, `packGame.cjs`):** Added a bespoke 8-step Savage Worlds Character Creation Wizard with Quick-Start Iconic Archetypes (including Rifts frameworks like Cyber-Knight, Glitter Boy, Ley Line Walker, and Mind Melter), an authentic Novice-to-Legendary Advancement dialog, a multi-column Traits sheet layout, Action Card & Benny table controls, bespoke Savage Rifts wallpaper & decals, and fixed die-step `.die`/`.score` routing and `advanceHistory`/map-field persistence.
- **Sci-Fi Default Door Audio (`shared/map/doors.mjs`, `electron/table/traps.cjs`, `electron/tableServer.cjs`):** Added `scifi` (Sci-Fi bulkhead) and `airlock` door kinds with Foundry sliding/futuristic door mappings, plus automatic sci-fi campaign detection (`Traveller`, `Apeira Astra`, `Starforged`, `Starfinder`, `Savage Rifts`, etc.) so plain doors default to electronic/hydraulic bulkhead SFX (`Open`, `Close`, `Locked`, `Unlock`) instead of wood creaks while still honoring explicit wooden/metal door overrides.
- **GM Hidden Roll Reveal, 5E Optional Luck Rule & Inspiration Audio (`chat.cjs`, `chatHistory.cjs`, `ChatLineView.tsx`, `rollCards.tsx`, `dnd5e.tsx`, `critSound.ts`):** Added right-click **Reveal to public** on GM/tower hidden roll cards in chat, gated Natural 20/1 celebration audio strictly on public roll visibility, added an optional **Luck** ability toggle in 5E campaign options, and added randomized celebratory chime audio + sheet feedback when awarding Inspiration.
- **DM Assistant Overhaul, Water FX Caustics & Sheet Stability (`AssistantWindow.tsx`, `assistant.cjs`, `Weather.tsx`, `List.tsx`, `MapView.tsx`, `Windows.tsx`):** Streamlined AI tool schemas (~65% smaller payload), added **Stop** abort, **Retry** / **Clear chat**, and moved **Forget key** into the Agent Settings drawer; upgraded the Water FX layer to an animated Voronoi cellular caustics shader; fixed `sceneImageSize is not defined` on Play test, unpinned default windows, chat resize/2-row bottom layout, and `List.tsx` string-detail crashes.

## 1.4.8: Module Playtest Mode & Safe `.kpack` Write-Back, Nested Pack Folders, Stealth Teleporters, Cross-Ruleset Crit/Fumble & BECMI Fixes

- **Module Playtest Mode & Safe Promote Fixes to Book (`Settings > Campaign`, `bookFixes.cjs`, `PromoteFixesModal.tsx`, `DoorMenu.tsx`, `MapEditor.tsx`):** Off by default for clutter-free game nights. When enabled, door context menus gain a **Starting state** picker (*Starts Closed / Starts Open / Starts Locked*, independent of live play clicks), and maps, book pages, and active `.kpack` books gain **☆ Flag Fix** and **Promote fixes…** controls to cherry-pick structural fixes (walls/doors, door starting defaults, lights, grid/lighting settings, regions, book pages, and book records) back into the source `.kpack` with an automatic `.kpack.bak` backup—while hard-blocking tokens, fog of war, live door clicks, drawings, templates, secret door "found" states, and campaign-only records from ever touching a book.
- **Deep Nested Pack Folders (`packs.cjs`, `books.cjs`, `artPacks.cjs`):** Supports up to 8 levels of nested subfolders under `Documents/Maelstrom VTT/Packs/<Ruleset>/` (e.g., `Rulesets`, `Adventure Modules`, `Supplemental Materials`, `Tools`, and series subfolders) while skipping hidden dot-folders and `Wizards`.
- **Stealth Party & Rotating Teleporters (`regions.cjs`, `MapEditor.tsx`, `MapView.tsx`):** Teleport regions now support stealth party/nearby/region scopes, 0°/90°/180°/270° room rotation, door-close and DM manual triggers, door-state syncing, fog clearing, and configurable blackout + close-zoom transitions so players never see tokens slide across the map.
- **Cross-Ruleset Critical Hit, Fumble & BECMI Hardening (`combat.cjs`, `dnd5e`, `cnc`, `packgame`):** Fixed 5E `attack5e` `opts` ReferenceError, C&C double crit/fumble check, first-attack-only fumble restriction across 3.5E/Pathfinder/5E/Traveller, weapon-specific crit/fumble table selection, BECMI/OSE/BFRPG automatic module crit/fumble triggers, partial module fallback reporting, legacy flat pregen routing & high-level HP math, and `*` encounter count multipliers.
- **Rollable Tables & Pregen Polish:** Smarter GM-only table roll defaults, eye-off GM-only chat badges, high-contrast full table results, universal Pregen book preview/claim flow, and fixed portrait scaling & cover cache busting.

## 1.4.7: Module-Driven Crits & Fumbles, Custom Natural 20/1 & Sci-Fi Audio Clips, and Window Pin Feedback

- **Module-Driven Crits & Fumbles Tab (`KritsWindow.tsx`, `combat.cjs`, `useSession.ts`):** Reworked **Settings > Crits & Fumbles** to detect the active Crits & Fumbles `.kpack` module for the campaign's ruleset live. Added a master **Enable Crits & Fumbles** toggle, scoped Castles & Crusades CKG options exclusively to Castles & Crusades, displayed an active module status pill with table count and **Manage Modules** shortcut when a ruleset module (such as `Kraken's Krits & Fumbles 2E`) is loaded, and added a clear empty-state prompt with a 1-click **Open Modules → Activation** button when no module is loaded.
- **Custom Natural 20, Monster/Enemy Victory, Natural 1 & Sci-Fi Complete-Fail Audio (`critSound.ts`, `DiceLayer.tsx`, `Desktop.tsx`, `chat.cjs`, `web.cjs`):** Replaced the synthesized brass fanfare and trombone with 14 custom MP3 clips: 4 rotating player-only applause/cheer clips on player natural 20s (silent on plain DM/Agent rolls), 4 rotating monster cheer clips on open enemy natural 20s and enemy combat victories, 5 rotating failure clips on natural 1s, and a dedicated Sci-Fi complete-fail clip in Sci-Fi rulesets (including 2d6 snake eyes in Traveller/Apeira Astra). Added `.mp3` MIME support in `web.cjs` and seamless `file://` + `http(s)://` playback.
- **High-Contrast Window Pin Indicators & Drag Feedback (`Windows.tsx`, `desktop.css`):** Upgraded active `.window-close.on` title-bar toggles (Pin / Always on top) to high-contrast solid brass with white icon contrast across dark and parchment themes, and added a Pin button pulse + toast reminder when attempting to drag a pinned window.

## 1.4.6: Multi-Ruleset Level 1–Max Hardening, Performance & Reliability Polish, Auto-Routed Exports & Scalable Dice Tray

- **Multi-Ruleset End-to-End Playtest Hardening (D&D 5E 2014/2024, D&D 3.5E, Pathfinder 1E, Castles & Crusades, AD&D 2E, OSE, BECMI Master & Traveller):**
  - **D&D 5E (2014 & 2024):** Fixed AC-modifying spells (`Mage Armor`, `Shield`, `Shield of Faith`), Defense fighting style, Mystic Arcanum, sheet `↑ Level Up!` UX, chat auto-scroll on rolls/actions, and readable effect durations.
  - **D&D 3.5E & Pathfinder 1E:** Fixed `spelldesc`/`spelllists` loading, `effectiveAc` calculation, out-of-combat guards, Spell Resistance parsing from `specialqualities`, per-level `Heal` & debuff exclusion, dynamic PF1E armor/shield/Max Dex/Dodge/iterative attacks, `Arrows (20)` bundle ammo tracking, and declarative active-book `_class` lookup + Unchained/APG/ACG/Occult class tables in `PFRPG.game.json`.
  - **AD&D 2E, OSE, C&C & BECMI:** Added descending `BAC:`/`BRANGEAC:` & descending `AC:` effect math in `combat.cjs` (wired to `adnd2e.cjs` and `oldSchool.cjs`), numeric armor `0` handling, `d0` full-heal support (`Heal`), self-ward non-damage handling (`Armor`), name-matching effect selection on reversible spells (`Protection From Evil`), classic range-dice healing parsing with inline reversed-prose stripping (`Cure Light/Serious Wounds`), and per-class `maxlevel` caps hiding `↑ Level Up!` at class maximums (e.g. OSE Elf Lv 10, BECMI Dwarf Lv 12 / Elf Lv 10).
- **Auto-Routed Character Exports & Scalable Dice Tray (`Settings > Dice`):** Character exports now route automatically into `Exports/Characters/<Ruleset & Version>/`; increased default chat dice tray size and added independent **Tray size** and **Roll size** sliders in `Settings > Dice`.
- **Desktop Performance, Persistence & Qualification Polish (115/115 QUALIFIED):** Added ETag static asset caching, worker-thread scheduled backups, deduped Party Vision deltas, paginated welcome list, batched book sync, O(M+P) scan & cached backup lookup, append-only session archive, durable leave/recovery ack, live migration preflight & privacy hardening, mobile tab polish, GM diagnostics, and Vite chunk splitting.

## 1.4.5: Campaign Book Studio, Upgraded `/export` Packager, Modular Combat Tracker, Encounter Map Placement & Hardened Autosave

- **Campaign Book Studio & Redesigned Rich-Text Authoring (`Books > Campaign Book`, `BookPages.tsx`, `BookContents.tsx`, `RichText.tsx`):** Build illustrated adventures and campaign guides from scratch in a dedicated blank 2-pane Campaign Book (Chapters, Subchapters, Pages, Drag-Reorder TOC, Text, Two Columns, Headings, Full Image, Text + Image Left/Right, Links & Sounds). Includes one-click **Page Templates** (Dungeon Room, Location / Town, NPC Dossier, Session Prep), a **Markdown / Notes Importer**, drag-and-drop images straight from **Assets** and sounds/records into any paragraph, theme-colored large serif headings, active formatting indicators (`B`/`I`/`U`/`H`/`•`/`❝`), docked block frame `Style` selector, and player **Share** controls.
- **Upgraded `/export` `.kpack` Module Packager (`ModuleExport.tsx`, `exportPack.cjs`, `content.cjs`):** Type `/export` in chat (or click **Export .kpack** in **Books** / **Campaign Book**) to package your Campaign Book (exported as native `refindex` + `refpage` records with embedded images and rewritten internal links), Cover/Thumbnail, Record Types (`All`/`None` + live counts), Individual Records, Record Views, and `Read-Only` / `Player Module` / `Any Ruleset` flags. Includes a live **Pre-Flight Dependency Checker** (auto-detects referenced campaign records with 1-click `+ Auto-include`, flags unplaced encounter tokens and missing assets), a live **Bundled Assets** thumbnail strip, and per-campaign remembered export profiles.
- **Modular Combat Tracker Inspector & 3.5e/PF1e Combat Depth (`CombatRow.tsx`, `CombatTracker.tsx`, `combatHandlers.cjs`):** Added prominent **`⚔ ATTACKS`** action buttons, five independent collapsible drawer toggles (**Targeting**, **Footprint**, **Offense**, **Defense**, **Effects & Timers**) alongside the full inspector, inline hover-highlighted clickable combat text (`Init`, `BAB/Grp`, `Attack`/`Full Attack` hit & damage, `Fort`/`Ref`/`Will` saves, and `DC N` save clauses), `AoO 0/1` & `Reaction used` counters (auto-reset on turn start), and a live per-effect editor (Active/Skip/Off, Table/GM visibility, Ongoing/1-Roll/1-Action/1-Use expiration, duration, `@Init`, Start/End turn tick, Caster/Bearer/Fixed anchor, and drag-to-aim targeting).
- **Encounter Map Placement Overlay, Direct GM Dragging & Faction Border Coding (`MapView.tsx`, `EncounterSheet.tsx`, `tokens.cjs`):** Added placement checkmarks (`placed / total`), NPC link icons, **Show on map**, GM-only pre-placed encounter token overlays directly on the map, click-to-unplace / drag-to-place, direct GM map dragging with grid snap (`Alt` for freehand) and automatic campaign copy, and clean faction border colors (Green Friendly, Red Enemy, Yellow Neutral, White Unknown) with active-turn pulse.
- **Rollable Tables, Encounter CR/XP Math, Story-to-Parcel Extractor & Group Filters:** Upgraded rollable table outputs (`Chat`, `Story`, `Parcel`, `Encounter`), ruleset-accurate 3.5e/PF1e/5e encounter CR & XP math, custom record groups, clickable inline book tables, per-book Group filters showing every loaded module, and an automated Story-to-Parcel loot extractor.
- **Visual & Tabletop Upgrades + Hardened Autosave & Rolling Backups:** Added illustrated sheet frames, AoE auras, multi-floor maps, WebM motion media, MapGrade & PlaytestBar tools, `@maelstrom/kpack-tools` v0.1.6 updates & d100 dice physics fix, plus live 450–500 ms editor autosave, immediate `beforeunload`/`Leave` flushing, 2.5 s crash-safe text journaling, and automatic 15-minute rolling backups (15 retained).

## 1.4.4: Ruleset-Driven Light & Fuel Toggle, Color-Coded Smart Import Reports & 423-Module Converter Hardening

- **Ruleset-Driven Light Timers & Stateful Extinguish / Relight (`Supplies.tsx`, `bookkeeping.cjs`, `torches.cjs`, `cnc.tsx`):** Replaced hardcoded torch/lantern timer multipliers with ruleset-driven RAW durations (`actions.burn`, `actions.extra`, `bookkeeping.light.<preset>.burn`, and `roundSeconds`) for both built-in and drop-in `.kpack` rulesets. Made character-sheet light buttons stateful toggles (`Light` → `Extinguish` → `Relight`, staying visible at `0` spare fuel), added a 60-second / 0-round quick-extinguish fuel refund, preserved remaining burn time when paused or snuffed, and fixed C&C inventory clamping `count === 0` to `1`.
- **Color-Coded Smart Import Discovery, Conversion Report Card & Persistent Logs (`SmartImportPanel.tsx`, `smart-import.css`, `backend.cjs`, `packWorker.cjs`):** Added Clean / Review / Failed outcome filter pills, high-contrast Parchment & Dark status badges, left-border status highlights, inline converted record/media summaries, an auto-expanding Conversion Report Card with Copy Report, and persistent `<userData>/logs/conversions.log` with a 1-click **Conversion Log** button.
- **423-Module Fantasy Grounds Corpus Hardening (`@maelstrom/kpack-tools` v0.1.5, `fgModule.cjs`, `fgSanitizer.cjs`):** Audited against 423 FG modules and 5 FG campaigns across 26 rulesets (`0` crashes, `0` blocked, `0` missed XML record nodes). Fixed relative FG XML dot-paths (`..`, `....weaponlist.*`), external web URLs (`https://`, `http://`, `mailto:`), virtual view classes (`*_view.*`), unbound empty-class table `<resultlink>` slots, Windows backslash media paths, unambiguous same-folder image extension healing, empty `<root></root>` brush sidecar stubs, HTML reference prose charts vs rollable tables, and `pregencharsheet` campaign-export `charsheet.*` links.

## 1.4.3: Security, Stability, Importer & Ruleset Polish + Shared KPACK v3 Tools

- **Security, Cloud Relay & Persistence Hardening:** Exposed `window.kraken.getPathForFile` (`webUtils`) for Electron drag-and-drop imports; closed player `/table/record-art` and `/book/link` permission bypasses; added per-seat `reconnectToken` verification against session hijack; added symmetric 192 KB WebSocket chunking and HTTP reconnect/abort fixes in Maelstrom Cloud Relay; added ZIP64, Snappy, and zip-slip archive guards across pack, Foundry, and LevelDB readers; and hardened atomic campaign saves, host lifecycle isolation, and Campaign Health Check protection of active `_recordsFile` stores.
- **Windowing, Fog of War & Map Editor Fixes:** Collapsed `.window-layer` to a single unstacked layer so battle maps never remount on z-order changes; preserved `pinned` and `onTop` across close and reopen with clean z-index tiers; restricted player pathfinding (`routeOf`) against unexplored fog and unrevealed secret doors, blocked custom player token light/dimension overrides, and guarded hidden combatant float scans and attached templates; fixed `SmartImportPanel` async scan cleanup and Map Editor focus/tool/Alt-trace/label-drag edge cases.
- **Shared `@maelstrom/kpack-tools` v0.1.2 & Importer Fidelity:** Extracted the standalone deterministic headless converter & verifier (`@maelstrom/kpack-tools` v0.1.2) and wired desktop pack imports to staged verification, skip-unchanged, auto-activate, and 1-click open; preserved `navigation.json` trees, overlay tile bitmaps/regions, WebP map dimensions, full FG Unity occluder flags, and `data.scene` v1 parity; improved Foundry partial embedded packs, cross-pack `_id` deduplication, fractional CR parsing, and 5E world reuse; fixed Roll20 curve endpoints and D&D Beyond override/alignment/wounds parsing.
- **Ruleset, Combat & 3D Dice Polish:** Aggregated multi-component D&D 5E hit damage (`landMany`) so per-type resistances apply separately while resolving a single concentration and death-save check per hit; fixed Pathfinder 1E packgame ID matching, `autoEditFromSheet` field mappings, expression depth/interpolation/`||` validation, AD&D 2E dual-size damage splits, 5E medium-armor DEX cap and multiclass level-up, 3.5E skill misc import, Forged in the Dark overflow XP, `1d66` manual dice input, and WebGL context-restored PMREM rebuild in `DiceLayer`.
- **Release Qualification:** Expanded and verified at **115/115 QUALIFIED** gates.

## 1.4.2: Effortless VTT Migration Hub, Live Campaign Importers & Map Studio Polish

- **Smart Folder Importer (`Library > Modules > Import`) & Unified Migration Hub (`My Campaigns > Migrate from FG / Foundry…`):** Recursively scans any folder or dropped files for Fantasy Grounds `.mod`/unpacked books/campaigns, Foundry modules/`.zip`/worlds, Roll20 exports, Universal VTT maps, Dungeondraft packs, and `.kpack` books/dice/sound/art packs with game filters, already-installed detection, and 1-click conversion.
- **Live Campaign & World Migration:** Imports Fantasy Grounds `campaigns/<name>`, Foundry VTT `worlds/<id>` (v11+ LevelDB and v10 NeDB, read-only), and Roll20/VTTES `.json` exports directly into playable Maelstrom campaigns with PCs, Party Sheets, NPCs, stories, maps with walls/doors/lights, and an initial verified backup.
- **Self-Healing FG Converter & Multi-System Foundry Stat Adapters:** Repairs common dirty FG XML and case-mismatched media paths with embedded conversion health reports; adds mechanical Foundry stat adapters across 11 systems plus a D&D Beyond 5E character JSON importer.
- **Map Studio & Map Editor Polish:** Pre-select Wall style, Room floor, and Corridor floor swatches before generating random dungeons; hold `Alt` + drag to freehand-trace organic caves and rough wall shapes with automatic simplification.
- **Agent Migration MCP Toolkit:** Added `kraken_migrate_scan`, `kraken_migrate_campaign`, `kraken_pack_import`, `kraken_pack_verify`, and `kraken_ruleset_tools` (140 verified MCP tools total).

## 1.4.1: Window Z-Order & Prep-Map Party Drop Fix

- **Every spawned/clicked window opens strictly on top:** Fixed stale same-monitor pop-out OS windows trapping newly opened docked windows behind them; auto-docks overlapping same-monitor pop-outs on raise while leaving second-monitor pop-outs untouched; drag-to-popout requires dragging ≥24 px past `mainWindow`'s outer screen edge.
- **Place party / Combat Tracker drops on Book prep maps:** Fixed `Place party on map`, Combat Tracker token drops, and GM spell templates when a battle map opened from a Book is in private prep view.

## 1.4.0: Architecture, Ruleset Independence, FG Book & Image Polish, Resilience & Disaster Recovery

- **Image & Reference Book Polish:** Clean titlebars and collapsible `.image-strip` tool rows on prep images and maps, aspect-preserving auto-fit, Fantasy Grounds Reference Manual book layout (unified header, breadcrumbs, top index search, collapsible chapters), unclipped draggable top-left window link anchors, and sibling pop-out OS windows.
- **Architecture & True Ruleset Independence:** Decomposed `tableServer.cjs` and `mapState.cjs` into cohesive host subsystems (`electron/table/` and `electron/map/`) and verified zero-engine-edit external ruleset packages.
- **Competitive Feature Parity, Performance & Disaster Recovery:** Theater of the Mind Stage, 1-click Blank Tactical Grid maps, interactive `Ctrl+K` Quick Search, multi-line macros, hardened Cloud Relay & reconnect-storm recovery, atomic fsync saves, write-ahead journal replay, SHA-256 backup verification, Campaign Health Check & Repair wizard, and the automated Release Qualification suite.

## 1.3.9 release candidate

- Setup checks whether the content folder points inside the installation, including through an NTFS junction. It also preserves accented characters in the selected folder name.
- Small laptop screens can scroll through character sheets. Long sessions with frequent map changes recover from stalled tile work.
- Pack discovery picks up newly added books without requiring a restart.
- Rules packs can repeat tray slots. Traveller now starts with two d6s. The GM can restore a game's tray in **Settings > Dice > Table & Display Rules**.
- A manual sheet uses the custom game's defaults and calculations. An optional wizard can add one bonus roll based on the initial score. Skill checks use the pack's target unless a caller supplies an override.
- Book tables check current activation and player access on every roll. See [the tested rules pack example](docs/wiki/pack-dice-and-characters.md) for the three source files and GM and player checks.

## 1.3.8: Select and Move Anything on the Map

- **Select and move anything on the map (Map Editor).** Two tools at the top of the map editor, on every tab: **Select** (the arrow) picks one thing with a click, and **Box select** picks everything in a box you drag. Walls, doors and windows, lights such as torches, traps, pits, difficult terrain and other regions, pins and text, and effects' painted areas can all be picked. Drag anything picked to move it all; the map picture and the tokens stay where they are. Shift+click adds or takes away, the arrow keys (or the small arrows by the count) nudge by 1 px (Shift: 10 px), Esc lets go, and one Undo puts a move back. A click picks the open tab's own kind first (a trap on the Regions tab even with a pin or wall inside it, a light on Lights, a wall on Walls, a pin or text on Text, an effect area on FX), else small things first (a light, a pin, a wall), then the smallest region or effect area under it, so a trap inside a courtyard is picked rather than the courtyard. A moved or removed region no longer leaves the imported map's own copy of it drawn behind. A box takes every wall it touches, and lights, pins and areas that are wholly inside it. AI agents use `kraken_map_move`.

## 1.3.3: Color-Coded Combat Rolls, Weapon Grip & Drop, Dedicated Sidebar Hubs & System Performance Monitor

Major tabletop UX upgrade across character sheets, the top-right sidebar, and system diagnostics:

- **Color-Coded & Icon-Badged Roll Buttons Across All Rulesets (`Parts.tsx`, `SpellCasts.tsx`, `desktop.css`):** Roll buttons now have semantic colors, inline icons, and aligned column headers (`GRIP | WEAPON | INIT | ATTACK | DAMAGE`) tuned for both dark and Parchment/light themes — mustard-amber Initiative (`⚡`), crimson Attack (`⚔`), burnt-ember Damage (`✴`), sapphire Saving Throws, arcane-violet Spell Casts, and emerald Skills.
- **On-Sheet Weapon Grip (`1H` / `2H` / `Off`) & 1-Click `Drop` / `Pick up` (`FieldView.tsx`, `cnc.tsx`, rulesets):** Cycle weapon grip directly on the Combat tab with live combat math across AD&D 2E (Bastard Sword 1H/2H dice & speed), D&D 3.5E & Pathfinder 1E (`1×`/`1.5×`/`0.5×` STR scaling), D&D 5E / Descending Darkness, Castles & Crusades, and Basic Fantasy, plus 1-click Drop (dims weapon and disables rolls) and Pick up.
- **Reorganized Top-Right Sidebar & Dedicated Dice, Sound & System Hubs (`Desktop.tsx`, `Settings.tsx`, `SoundWindow.tsx`, `SystemWindow.tsx`):** Placed **Combat Tracker** and **Party Sheet** side by side; added dedicated top-right **Dice** (`d20`), **Sound** (`music`, now including Turn & Whisper Alert Chimes), and **System** (`activity`) buttons consolidating Folders & Content, Save & Backups, and Logs & Info.
- **Zero-Overhead System Performance Monitor (`SystemWindow.tsx`, `electron/main.cjs`):** Live CPU, System RAM, Maelstrom Memory, NVIDIA GPU % / Temp / VRAM, and FPS cards with sparklines — samples only while the Performance tab is open (`0%` overhead when closed).
- **High-Contrast Error & Info Toasts (`desktop.css`):** Fixed unreadable dark-on-dark error toasts on Dry Parchment and light themes (such as rolling initiative before joining the combat tracker).

## 1.3.2: Cursor-Safe Tooltips, Sound Refresh & Voice Polish, AD&D 2E Tabs & 3.5E/PF1 Weapon Proficiency

Quality-of-life, ruleset, and audio fixes across the tabletop:

- **Cursor-Safe Themed Tooltips:** Replaced native OS browser tooltips that could hide beneath oversized OS cursors with themed tooltips positioned cleanly away from the pointer across all windows and controls.
- **Sound Window Refresh & Voice One-Shot Polish (`soundEngine.ts`, `tableServer.cjs`, `sounds.cjs`, `SoundWindow.tsx`):** Fixed **Refresh** in the Sound window playing stale cached audio by clearing Web Audio/folder caches and serving `/sound/file` with `Cache-Control: no-store` and versioned URLs. Formatted NPC voice one-shot labels with proper capitalization, punctuation, and clean `#1`/`#2`/`Female`/`Male` take badges; paired with freshly re-voiced ElevenLabs NPC voice lines in the updated `Maelstrom-Sounds-SFX.kpack` sound pack.
- **AD&D 2E Wizard Proficiencies Split (`CharacterWizard.tsx`):** Split the crowded AD&D 2E Character Wizard Proficiencies step into dedicated **Weapon**, **Nonweapon**, and **Languages** sub-tabs at the top so players no longer have to scroll past long weapon lists.
- **D&D 3.5E & Pathfinder 1E Non-Proficiency Weapon Penalty:** Automatically applies the standard `-4` non-proficiency attack penalty when rolling attacks with non-proficient weapons in D&D 3.5E and Pathfinder 1E.

## 1.3.1: Start Screen Cloud Invite Link, Player Connect Chat Alerts & Modules UX

Quality-of-life fixes for hosting live games over Maelstrom Cloud and navigating the Modules shelf.

- **Start Screen Maelstrom Cloud Link (`SetupScreen.tsx`, `backend.cjs`):** Under *Addresses to give your players → On the internet*, campaigns with **Internet** enabled now show their `https://maelstromvtt.com/t/.../` Maelstrom Cloud link first with a Copy button (no port forwarding needed), while clearly labeling raw IPv4/IPv6 below as *Direct IP (requires router port forwarding)*.
- **Player Connect Announcements in Chat (`tableServer.cjs`):** Chat now announces `<Account name> has connected.` whenever a player joins the table, while suppressing duplicate announcements on brief reconnects within the grace window or same-account tab reloads.
- **High-Contrast Modules Back Button (`Books.tsx`, `desktop.css`):** Replaced the low-contrast ghost `‹ Back` button in Modules with an unmistakable brass **`← Back`** button with crisp contrast across both dark and Parchment/light themes.

## 1.3.0: Bundled Pathfinder 1E SRD, Expanded Apeira Astra, Foundry & Map State Fixes

Bundled illustrated Pathfinder 1st Edition SRD books and Character Wizard, five new Apeira Astra sourcebooks with Lifepath creation and Ship Tactical SSDs, and key reliability fixes for Foundry VTT imports, campaign map state syncing, and Book Reader layout.

- **4 Bundled OGL v1.0a Pathfinder 1E SRD Books (`PFRPG`):** Shipped 4 illustrated Pathfinder 1st Edition SRD packs (*SRD PF1 Basic Rules*, *SRD PF1 Spells*, *SRD PF1 Magic Items*, and *SRD PF1 Bestiary* with 357/357 monster portraits, spell school plates, and prestige class art), paired with the new **Pathfinder 1E Character Wizard** and **Pathfinder Chronicle** theme.
- **Expanded Apeira Astra & Ship Tactical SSD:** Added 5 new Apeira Astra sourcebooks (*Peoples of the Boundless Stars*, *Shipyards & Starlanes*, *The Reach Supply Catalogue*, *The Wayfarer's Guide*, and *Xenobiology: Flora & Fauna*), full multi-step Lifepath character creation, and an interactive **Ship Tactical SSD** display.
- **Foundry VTT Importer Fix (`foundryModule.cjs`):** Added basename and resolution-stem fallback matching when resolving Foundry scene background paths, preventing scenes with moved subfolders or swapped PPI filenames from being silently dropped on import.
- **Campaign Map State Wall/Light Reload Fix (`mapState.cjs`):** Opening a map before its `.kpack` has walls, lights, or regions no longer traps existing campaigns at `0 walls / Lights 0` after the pack is updated; newly added pack walls, doors, windows, lights, and regions now load automatically while explicit GM `Clear walls` actions remain preserved.
- **Book Reader & Theme Polish (`desktop.css`):** Fixed floated images overlapping boxed read-aloud frames (`blockquote.frame { display: flow-root }`) and raised contrast on `DM only` / `Players` badges on light Parchment themes; added 3D ruleset crests and door/window sound polish.

## 1.2.0: Universal Drop-In Ruleset Packs, Creator & Developer Guide & Bundled SRD 3.5

Maelstrom VTT is now truly ruleset-pack driven — any tabletop RPG can be authored declaratively in a drop-in `.kpack` with zero engine code edits — plus a complete Creator & Ruleset Developer Guide on the Wiki and 4 brand-new bundled OGL v1.0a D&D 3.5E SRD books.

- **Universal Declarative Ruleset Engine (`game.json` / `ruleset.json` v2, `profile: "custom"`):** Creators (and their AI assistants) can now drop a `.kpack` into `Documents/Kraken VTT/Packs/` and configure the entire tabletop automatically: custom character sheets on Maelstrom's 18 core parts with auto-generated edit whitelists, safe AST-evaluated derived formulas (`floor`, `hex`, `range`, `lookup`, `sum`, `maxOf`, `buildList`, `lookupRecord` — zero `eval`), dice trays & modifier keys (including Advantage/Disadvantage & Boon/Bane `3d6kh2`/`3d6kl2`), roll modes (`roll-over`, `roll-under`, `pool-count`, `pool-highest`, `sum`) with Effect/Margin reporting and tiered outcomes, Combat Tracker automation (including `pool-cascade` characteristic damage like `END → STR → DEX`, Effect-to-damage, and armor subtraction minus AP), declarative character wizards (`packgame.customBuild`), drag-and-drop rules, and advancement. Verified across 3 drop-in archetypes (`npm run universal-ruleset`).
- **Cross-Compatible Adventures (`acceptFrom`):** Any ruleset pack can list compatible module rulesets in `game.json` (`"acceptFrom": ["Traveller", "Cepheus Engine"]`) so companion adventures load directly inside campaigns of that game without modifying the adventure packs.
- **Creator & Ruleset Developer Guide (Wiki + Standalone HTML Navigator):** Added 5 full creator documentation pages directly to the Maelstrom VTT Wiki ([Creator & Ruleset Guides](https://krakenunbound.github.io/maelstrom-vtt/creator-guide.html)) covering drop-in rulesets, the complete schema/formula/roll/combat API reference, books & modules format, dice/sound/art/theming, CLI verification gates, and an AI authoring prompt.
- **4 Bundled OGL v1.0a SRD 3.5 Books (`D&D 3.5E`):** Shipped 4 self-contained, illustrated D&D 3.5E SRD books (*SRD 3.5 Basic Rules*, *SRD 3.5 Spells*, *SRD 3.5 Magic Items*, *SRD 3.5 Monsters*) with 12,636 live cross-links, color-coded spell/feat/monster badges, original covers, and "The Kraken Wakes" frontispiece.
- **Book Reader & Pack Improvements:** Direct chapter-level `refpages` now appear properly in the Book Reader TOC; added sapphire spell (`spelldesc`) and teal feat (`feat`/`specialability`) badge styling; updated `build-packs` to rebuild all 30 module packs cleanly while preserving standalone SRD 3.5 packs (34/34 `kpack:check`, 34/34 `pack-lists --module-gaps`, 26/26 Book Reader gate, 25/25 test suites passing).

## 1.1.1: Per-Ruleset Themes, Traveller 2E, Portable Dice & Stability Pass

Per-ruleset tabletop themes with matching dice and art, expanded Traveller 2E character creation and book integration, next-gen portable 3D dice packs, live asset refresh, and a major security, bug-fix, and performance optimization pass.

- **Per-Ruleset Tabletop Themes & New Sci-Fi Art:** Brand-new campaigns now automatically launch with a matching theme, background decal, dice tower, GM icon, and turn chime tailored to their game (**Dry Parchment** + *1977 Boxed Set* / *1981 White Crayon* for classic D&D & AD&D 2E, **Dungeon Stone** + *Rune Steel* for 3.5E, **Wizard's Sanctum** + *Rose Window* for 5E, **Starship HUD** + *Galaxy Trails* for Traveller & Sci-Fi, **Gothic Horror** + *Abyssal Bronze* for Horror). **Settings → Themes** adds one-click **`Match <Game>`** with an **`Also switch dice`** toggle, while every GM override sticks permanently across restarts (including switching back to **Maelstrom**). Added the new **Jump Core** Sci-Fi dice tower, **Star Navigator** Sci-Fi GM icon, and gentle general & Sci-Fi turn/round-start chimes.
- **Traveller 2E Character Wizard, Books & Starships:** Wired active Traveller rulebooks (Core, Central Supply Catalogue, High Guard, and adventures) directly into the Traveller Character Wizard, NPC sheets, and the **Starships** window. Added live rollable Career Skill, Event, Mishap, Life Event, Unusual Event, Pre-Career, Injury, Ageing, Draft, and Mustering Out tables directly inside the wizard; fixed premature tab checkmarks; removed cramped scrollbars across all character creation wizards; and fixed duplicate weapon summaries on Fantasy Grounds Traveller NPCs.
- **Next-Gen Portable 3D Dice Packs:** Dice packs (`.kpack`) now support per-die body colours (`dieColors` for d4–d100 including separate percentile tens/units), real translucent crystal glass with 3D glass inclusions, portable max-face emblems, 7 bespoke class roll effects, and a live **Refresh dice** button that broadcasts pack reloads to every player without restarting.
- **Live Asset Refresh & Frameless Popout Windows:** Added live **Refresh** controls across every folder-backed asset system (books, decals, wallpapers, GM icons, dice towers, tiles, sounds, and dice packs). Unified popped-out OS windows onto a single frameless Maelstrom title bar, fixed popout window size drift under UI scaling, and kept Settings compact.
- **Security, Relay & Bug-Fix Pass:** Locked active unlisted Maelstrom Cloud Relay tables to the host key with request/connection caps; resolved security, relay, tabletop, audio, calendar, book search, Foundry importer, sound pack maker, and Map Studio play-mode bugs; and landed Wave-1 & Wave-2 performance optimizations across geometry, rendering, book indexing, and state sync.

## 1.1.0: Maelstrom Cloud, Dynamic Lighting & Tabletop Polish

Zero-port-forwarding cloud hosting, realistic interior & window lighting, universal window pinning, colour-coded movement approvals, and dozens of tabletop and 5E upgrades since 1.0.1.

- **Maelstrom Cloud Relay (zero port forwarding):** Hosting over **Internet** now opens an outbound encrypted tunnel to `maelstromvtt.com/t/<id>/` via Cloudflare Durable Objects — no router setup, no port forwarding, no UPnP required, automatic HTTPS/WSS, and immediate listing on **Find a Game** when checked.
- **Dynamic Interior Lighting, Window Sunbeams & Game-Clock Sync:** Trace **Interior / Roof Zones** in the Map Editor's **Lights** tab to keep rooms dark while outdoors follows daylight or the **Game Calendar clock** (dawn, morning, day, dusk, moonlight). Exterior windows and open exterior doors cast full-width LOS-clipped sunbeams *plus* bounced indirect daylight across sunlit rooms (and soft daylight leaks through closed shutters during the day), stopping cleanly at closed doors and interior walls.
- **Upgraded Lighting Controls & Lighthouse Beam:** Numbered light list in the Map Editor and Map Studio with one-click lightbulb on/off toggles (both in the list and directly on the map in play mode), **Start off** option for unlit mine torches, falloff sliders, **Strobe**, and a rotating wall-shadowed **Lighthouse beam** (`sweep`).
- **Weather FX Polish & Performance:** Restricted weather WebGL canvases strictly to visible map bounds; added visible drifting **Clouds** shader; **Use mask** works anytime with fixed brush rendering and a one-click **Use Interior zones** sync button.
- **Universal Pin to Position & Always on Top:** Every in-app frame, popped-out OS window, and **Chat** (both docked and popped out) now has **Pin to position** (locks position & size across restarts, including native OS lock when popped out) and **Always on top** (floats above other windows / native OS always-on-top).
- **Colour-Coded Locked Movement Approvals:** When tokens are locked, players' requested moves immediately alert the GM with a top-of-map **Movement Requests** banner (even during Player Vision Preview), colour-coded ghost paths, individual **Approve / Deny**, and **Approve all / Deny all**. Each move shows requested distance vs. effective speed (base speed + **encumbrance** + exhaustion + conditions) colour-coded **Green** (fine), **Yellow** (DM judgement / Dash), or **Red** (way over / immobilized).
- **Arm's-Reach & Explored Doors, Better Door/Window Sounds:** Players can always feel and click a closed door within arm's reach (~1 square) or in explored fog even in darkness; locked doors/windows require unlocking before opening; added ElevenLabs window styles and locked/unlock door & window sounds; fixed Map Studio Play Test to show one centered icon per grouped door/window.
- **Dice Tower Sizing & 10 World Calendars:** Added a **Dice tower size** slider (`50%–250%`) in Settings → Dice Tower and the tabletop tower's right-click menu; added 10 fantasy/sci-fi world calendars, game-calendar timestamp insertion in Notes, Settings search, direct campaign Play/Edit buttons, and drag-to-target combat on the Combat Tracker.
- **D&D 5E 2014 SRD Wizard & Sheet Polish:** Blank sheets, manual score entry, Starting Gold before class selection, expanded gear list, 2014 spell counts & slots, nested subclasses, half-casters, level-up fixes, melee weapon reach & wall blocking on tactical maps, and per-token Player Vision Preview.
- **Reliable Map Panning, Quick Bar Scene Links & Titlebars:** Fixed drag-panning, arrow-key pan direction, drag-link anchors on popped-out & backdrop maps, live window titlebar syncing, closed-map restore persistence, and book prep map Quick Bar links.
- Books' games can use the investigator profile (`profile: "investigator"` in game.json): percentile characteristics with their own dice, age deductions, derived hit points, magic points, Sanity, Luck and Dodge, occupation points, Credit Rating money, hard and extreme successes and fumbles, a bonus or penalty tens die, and impaling weapon damage. Its wizard rolls each characteristic by its own formula.
- 13 SRD creature pictures that showed the wrong creature or a frame (hawk, raven, will-o'-wisp, swarm of bats, flying sword, xorn, piranha, darkmantle, crawling claws, goat, giant seahorse, red dragon wyrmling, ice devil) are back to their earlier paintings.
- **Guides for making content** ([skills/README.md](skills/README.md)), one per kind, written so an AI agent can follow them step by step and checked against the code: dice packs, dice towers, sound packs, tokens/portraits/map art and art packs, background decals, wallpapers, GM icons, Map Studio (making imported maps and PDF pictures playable, links and sounds on maps), PDF conversion (read-aloud, links, tables, parcels, maps and a play test), Fantasy Grounds and Foundry VTT conversion, original adventures and rulesets. The folder READMEs in Documents/Kraken VTT point to them.
- The in-app DM Assistant's guide rewritten for every game Maelstrom plays (it read as a Castles & Crusades and 5E helper), with every tool it may use; the assistant can no longer open a picture on the GM's disk through an encounter's Quick Map (`picturePath`), like every other path.
- **Fixes found writing the guides:** background decals and wallpapers for this campaign's game come first again (the shipped folders' names never matched); "Match this game" suggests a theme for Castles & Crusades, BECMI and Apeira Astra; the tower picker shows all six drawn looks; a tower's lit twin imports beside its picture; the Stone Lighthouse tower painted at full size; the Folders window takes dice packs (.kpack) and .jpg towers; a GM's own token named for a creature wins over Maelstrom's; agent tool descriptions corrected (sound triggers, the Doors folder, Map Studio's save, the art library).
- **Getting started for players:** a card of their own (take your character, find your token, roll, say hello, make it yours) that ticks itself from what that player does, with a tour of what a player has; shown again from Settings > You. The GM's checklist stays the GM's. Both cards now sit above the windows, so a shared map no longer hides them.
- **Fixed:** a player's token could vanish from their map for a moment after the GM rolled dice: a map update held back while dice land was applied over a newer one.
- **Map Studio:** Save to Maelstrom carries the map's time of day to the table as the scene's darkness (when it changes, so a darkness set at the table stays). The agent's save works as the button does, every floor and encounter state its own map, and its `open` takes a map picture or a Universal VTT file. On an offset grid or one whose cells are not square, the agent's squares, `kraken_wall` cells, `kraken_region` boxes and `kraken_mask` cells now land on the grid's own lines.
- **Your own Map Studio art packs** sort like Maelstrom's: folders named after kinds (Furniture, Effects & lights...), wall strips in a Walls folder with their `_end` caps, paths in a Paths folder. A pack without `gridsize` sidecars is listed at 256 px a square (its tooltip says so), and an art pack in Art Packs can carry map art (`"mapArt": true`). Folders > Refresh reads Map Studio's packs again.
- **Sound packs carry their credits and their own chat triggers:** a pack's `CREDITS.txt` and `triggers.json` go inside it (from `build-sound-packs.mjs` and the Sound window's Make a pack, which has a Credits box); the Sound window's new **Packs** tab shows each pack's author, contents and credits; a pack's triggers play before the GM's and can be switched off one by one. The Chat triggers tab can **add a trigger**. Make a pack takes a new creature's or weapon's folders. `build-sound-packs.mjs` takes `--author` and refuses Maelstrom's own pack names.
- **Surprise has a sound** (it shipped silent), and a spell's natural 20 and natural 1 play its element's Crit and Fumble; a spell with no element ("Chromatic Orb") plays the Arcane hit. Older campaigns get these triggers once.
- **Sound links on maps:** a sound pin plays when clicked (the GM's for the table, a player's on their own screen once the pin is public), and a sound, a book page or a book picture dropped on the map now makes a pin there (an ambience loop becomes a sound placed on the map; a book picture with the map editor's Images tab open becomes an image layer).
- **Games defined by their books (game.json):** a natural 20 or 1 is cheered only on the game's tests (attacks, saves, checks, the party's group rolls; `naturalTests` to name others), no longer on initiative; experience awards add each character's class bonus or penalty (Strength 16: +10%); an end-to-end plan for D&D BECMI (with the GM's own Set 1 pack).
- **Fantasy Grounds and Foundry data folders in Settings** (Table & Tools > Other programs' data folders): Maelstrom now reads Fantasy Grounds' own Data folder setting, and the GM may choose either folder; the modules list and FG's decals follow at once. Saving Map Studio's art folders no longer forgets Foundry's folder. The scripts honour `KRAKEN_FG_DATA` and FG's setting the same way.
- **Token frame** (Settings > Tokens & Map): tokens drawn as circles (as before), squares, hexagons, or with no frame at all (the picture as it is), for everyone at the table.
- `scripts/shot-sheets.mjs --themes light,dark`: the sheet, wizard, tracker and flow shots in light and dark table themes, so theme checks are screenshots.
- **Foundry scenes drawn only in tiles** (no background picture, the art in smaller tiles, such as a whirlpool in four quarters) become maps: a plain background of the scene's size and colour, the tiles laid on it.
- **The token ring for players, on any token:** right-click someone else's token to target it, **whisper** to whoever speaks for it (its player, or the GM for a creature of the GM's), or **Act on it** (your character targets it and your sheet opens at its combat tab, where your attacks and spells roll). The GM's ring on a player's token whispers that player. The engine's, in every game.
- **Fixed:** two quick edits to a story page (a colour, then a separator) could lose the first: each edit now builds on the page as this window last sent it.
- **Realistic 3D dice physics & themed trails:** d6 uses an analytical box collider and d12 uses true convex pentagons to stop mid-felt snags; gravity, felt/rail friction, launch arcs and rolling resistance are tuned so dice tumble naturally and rest where they land (no artificial post-landing twist). Dice leave themed particle trails, bounce puffs and settle rings (snowflakes, starbursts, arcane runes, flames, musical notes, plasma streaks, smoke and sparks), with a persistent **Dice trails** toggle in Settings > Dice and Settings > You.
- **Stacked spell cards:** spells with multiple casts before a rest (slot pools or memorized copies) display as a visual card stack with peeking corners and a `left/total` badge; casting sweeps the spent greyed-out copy to the back while the next coloured card rises to the top, and resting restores colour across regular slots, pact slots and memorized copies.
- **v1 bug fixes:** restored spell cards no longer lock un-flippable after a party/ration rest; 3D dice no longer deadlock after switching quality to Full during a slow frame; PMREM/WebGL preview leaks and color-picker drag rebuilds fixed; clearing custom damage/NPC dice sticks properly; 5E damage no longer strips `(C)` concentration effects without a save; 5E one-roll/single-use effects expire on targets and advantage/disadvantage tags; multiclass Warlock casting prefers lower-level pact slots over higher regular slots; inactive `SAVEOE` effects stop rolling saves; effect durations on the combat tracker use the active game's round length; dragging item cards onto tokens uses consumables instead of attacking; GM combat visibility/health changes broadcast immediately and gate floating numbers; `/openwindow` gates GM-only pickers from players; Combat list "None" hides the strip; `/reply` after reconnect no longer whispers yourself; `FitHand` no longer clips bottom card rows.

## 1.0.1: The last of the list

The rest of the to-do list after 1.0.0: the art, the dice, the last bug-list leftovers.

- **Map Studio art:** 22 more pieces in Kraken Map Art (canal water, an ironwork fence, sparking cable, lift shaft, floodlight mast, sealed case, asteroid boulders, water wheel, millstone, hand cart, beacon, cold brazier, corpse, alarm bell, stone slab door, lighthouse lamp, tidepools, quicksand, alien statue, wall sconce, fungal sac, cliff face), and the blast door, iron bridge, trapdoor, puddle, ash and soot and both chests repainted to read from straight overhead. Apeira Astra's seven reload items have their own pictures.
- **Map Studio's Texture brush feathers for real:** a stroke's edge fades by its softness (before, its stamps summed into a solid band, a pale pill on a dark map).
- **Basic Fantasy:** the three Water elementals had the Wood elemental's description; they have their own.
- **Art (with the GM's go-ahead):** 22 new Map Studio pieces and 7 repainted to read from overhead; the Apeira Astra reload items painted; the review picks in docs/art-review-1.0.md.
- **Dice land readable:** a die that comes to rest turns its number upright up the screen, as a player sets a die straight (at once with less motion; the d4, read at its corners, is left as it lies).
- **Fixed:** no account is made under the table's own names (GM, DM, Combat...); a player's character file is held to 4 MB; a token's move log keeps 200 steps, so a long walk undoes in one go.

## 1.0.0: The first full release

Everything on the to-do list for 1.0, the bug lists worked through, and every game played end to end. New since beta 8, among much else: a token ring with a condition grid, shops, handouts, search inside books, Getting started and a tour, accessibility settings, a turn timer, Worldbuilding's own sheet, Game Options in Settings, Map Studio sounds, moon phases, token shapes, Foundry and Fantasy Grounds imports, loads and ammunition in more games, and damage cards in every game. The road there, with its backups, is in [docs/release-1.0.md](docs/release-1.0.md).

- **Shops:** the GM stocks a shop from the campaign's items (price change %, buy-back %, stock) and shares it; a player buys for their own character in the game's coins (change given back), and the GM sells items back. `kraken_shop`.
- **Import from Foundry:** drop an exported Journal, Item or Actor (.json) on the Records window (or use its import button) for a story, an item, a 5E NPC or a single-class 5E character. `kraken_foundry_import`.
- **5E: drop a Race, Background or Class on a sheet:** it asks the wizard's choices (subrace, skills, languages, tools, ability increases, feats, kit) and applies them; a class dropped on a character that has one is a level up. `kraken_character_apply`.
- **Worldbuilding's own sheet:** no game rules: a concept, fields you make up (a number rolls d20 + it, or its own formula such as 2d6+{value}), resources (HP is what the tracker wounds), inventory, coins, abilities and notes. New character makes it (no wizard); older Worldbuilding characters move onto it when the campaign opens, nothing lost (the old data kept). `kraken_character_edit` fields and resources.
- **Loads and ammunition in more games:** Traveller counts mass in kg against STR + END + Athletics (Encumbered: DM-1 to physical tasks, -1 to attacks); Forged in the Dark shows a load meter and warns over the chosen load; Apeira Astra's guns use magazines, with seven reload items in the Crew Handbook and spares in the starting kits; C&C and Worldbuilding sheets show Supplies, and Worldbuilding has its own rests.
- **Token shapes and art:** a creature's tokens can pick their picture at random from a folder (ten goblins, not all alike); tokens can be width x height (a cart 2x1), with W and H in the token menu; size 2 and 3 tokens snap to the hex pattern on hex maps. `kraken_token_place` / `kraken_token_update` width, height, art, randomArt.
- **Getting started:** a checklist for a new GM that ticks itself as the table is set up (a campaign, a book, a map, players, a character, a fight, dice), each step with a button to the right window, and a six-stop tour; Settings > Table & Tools shows them again. `kraken_getting_started`.
- **Fixed:** a person's own choices for token effects, dice in chat and the tower's look were wiped by the GM's app.
- **Map Studio sounds:** a Sounds tool places ambience loops (radius, volume, on/off) that go to the scene's placed sounds on Save to Maelstrom and come back when the map is opened again; exported in walls.json. `kraken_map_studio` sound.
- **Basic Fantasy spells cast from the sheet:** the Spells tab's prepared list has a Cast button per copy; Magic Missile, Sleep (a save vs. Spells for each target) and Cure Light Wounds do what the book says, and each spell record shows its save. Also fixed for every game: a reversible spell no longer rolls its reverse too (Cure Light Wounds healing only), and a made-up save is no longer read from a spell's words.
- **Your own tokens and portraits:** Documents/Kraken VTT now has Tokens (with Party for the party's token) and Portraits; their pictures show in the pickers as My tokens and My portraits in every campaign.
- **AD&D 2E encumbrance by the book:** the Player's Handbook's Table 47 by Strength (18/xx included), movement less a third, a half, two thirds, then 1, and Heavy and Severe loads worsening Armor Class (1 and 3) as well as the attack penalties. It was an approximation before.
- **Fantasy Grounds 5E characters out and back:** a 5E character exports as FG 5E's own character XML, and importing that file gives back the same character; the import keeps more of FG's fields (a skill's ability, personality, slots, hit dice by class, resources, attunement).
- **Session timer:** beside Hosting (and a player's At), how long the table has been open.
- **Settings > Game Options:** each game's own options from its rules (5E's house rules, C&C's SiegeCore options), grouped, the GM's to change, read-only for players. `kraken_table_options` rules and gameOptions.
- **Assets > This campaign:** the campaign's own tokens, portraits and images. Drop files on a kind or use its add button; tokens and portraits show in the art pickers, and a player gets one only once it is in use. `kraken_campaign_assets`.
- **Backups keep the campaign's own folders:** its Maps (handouts, the GM's maps) and Assets go into every backup, and a restore puts them back.
- **Damage cards in every game:** 3.5E, AD&D 2E, Basic Fantasy, C&C, Traveller and the CoreRPG-style games now roll damage with a card (x2, half, none), as 5E did.
- **3.5E spell resistance** on spells cast from their text: the caster level check, d20 + caster level, against each target's SR.
- **Game time on maps put away:** effects on tokens of scenes not on the table age as game time passes (a torch burns out there too).
- **C&C:** the GM's encumbrance switch now reaches SiegeCore's load (off: counted, no slowing or penalty).
- **Fixed:** the GM's party sheet was sent the players' copy of the parcel, so an item's Who gets choice was lost and assigned items were never handed out from the sheet.
- **Fixed:** the party sheet and tracker could stop updating while 3D dice were still counted as rolling (a window in the background); they now wait four seconds at most.
- **Encounters: Pick spots and Quick Map.** Pick spots: click a square for each creature in turn; the encounter keeps the spots for that map, and Add to tracker uses the tokens standing there. Quick Map: a picture made a map, with the party and the enemies placed in zones you pick on a 3x3 grid.
- **Magical darkness on a creature:** Darkness and Deeper Darkness are effects in the Effects window; dropped on a creature, the darkness moves with its token and hides what is inside from normal sight (Devil's Sight, truesight and blindsight see in).
- **Lights carried by items:** an equipped torch or candle, or a lantern or lamp with oil in the pack, lights its bearer's token by itself; unequipped or dropped, the light goes out.
- **Turn timer** (Settings > Combat, off by default): each turn counts down on every screen, with a chime and Time at zero, and can end the turn by itself. `kraken_table_options` turnTimer, turnTimerEnd.
- **Side icons:** drag the friend, neutral or foe icon from the tracker onto a row or a token to set its side.
- **Table results onto sheets:** drag a table's result onto a sheet's field to fill it in.
- **Containers inside containers:** weight adds up through the chain (a bag of holding's contents never count), loops are refused, and the inventory shows the nesting.
- **Lanterns relit from oil:** a lantern or lamp that burns out as game time passes is refilled from its owner's oil and lit again.
- **Fixed:** a save with any effect on the creature threw an error since 1 December (a helper the save's advantage tags read was missing).
- **Search inside books:** the magnifier beside the Books window's search finds words in every page, story entry and record of the active books, with a snippet for each (players: the books shared with them). `kraken_books` find.
- **Accessibility, each person's own** (Settings > You at the table > Accessibility): text size 85-150%, reduce motion (follow the device, on, off), and colour-blind-safe colours for sides, health and targets. `kraken_dice_settings` takes `textSize`, `reduceMotion` and `colorSafe`.
- **Preload for players:** the scene bar's button sends the next scene's picture to every player's browser before it is shown, so it opens at once. `kraken_scenes` preload.
- **Handouts of the GM's own:** drop a picture on Images (or use its add button) and it is kept with the campaign under This campaign, each with a share button. `kraken_books` picture-add, then show with book `@own`.
- **Calendar moons:** each world's moons (Earth's Moon, Greyhawk's Luna and Celene, Selûne, Matera, Somal) are drawn for today and on every day, with the name, phase and day of the cycle in the tooltip. `kraken_calendar` view gives today's moons.
- **Several tokens at once:** with tokens picked (Shift+click, the box, Ctrl+A), Delete, H, the ring's hide and combat buttons, and the menu's size, faction and remove act on all of them. The ring shows how many more are picked.
- **The GM hears placed sounds:** from the selected token, or from the middle of the map view when none is selected. Before, the GM heard them only through the vision preview.
- **Fixed:** the FG converter read a list's own `<public />` flag as a record (a stray "public" pregen in the 2E One-Shot Pregens); `repair-packs` removes it from packs made before.
- **Token ring:** a right-click on a token puts icon buttons round it. On the left: elevation, its light (a palette of presets), hide from players, and the gear, which opens the whole token menu as before. On the right: add to or take out of combat, target, its effects, and its sheet. In a fight a box under it takes `-7` as damage and `+7` as healing (the GM's). The ring keeps its dark look on light themes. `kraken_token_hud` opens it for an agent. Its effects palette has a grid of the game's conditions as icons, lit when on, a click to put one on or take it off.
- **Quick slot pages:** the quick slot bar has four pages of twelve. The arrows beside the grip (or the mouse wheel over the page number) turn pages, F1-F12 use the page shown, and each person keeps their own page. `kraken_quickslots` page turns the GM's bar and press reaches any of the 48 slots.
- **Fixed, light themes (Dry Parchment, Modern Light):** the map's toolbar icons, the token tray's names, the map window's title and scene bar, the sheet's tab labels, number boxes, empty portrait and token badge, and the effects + button were dark on dark or pale on pale; each now reads. Herald's ability shields now show in every game with ability scores (C&C, Traveller, Apeira Astra, Cairn, Ironsworn and Starforged too, not only the D&D family). Descending Darkness's Dying note is note-sized and its Dread marks wrap inside their box.
- **Fixed, a player's own theme forgotten:** a theme a player picked for their own screen (Settings > Themes) was dropped by the GM's app and their screen went back to the table's theme; it is now kept under their name like their other settings.
- **Sheet styles, each player's own:** Settings > Themes > Character sheets picks how character sheets look on your screen alone: Ledger (the standard sheet) or the new Herald, with a banner header, a crested round portrait, ability scores as heraldic shields, a colour for each section, round proficiency marks and a bright hit point bar. It takes your table theme's colours, light or dark, and works for every game. Also fixed: the 5E Skills tab no longer pushes each skill's roll button onto a line of its own.
- **Fixed, creature damage on a condition:** a 5E goblin's "plus 1d4 if the attack roll had Advantage" was added to every hit; damage that applies only on a condition is now left for the GM. The Mimic's bite and the Swarm of Venomous Snakes' bites get back the acid and poison that followed their "—or … if …—" alternative.
- **Bring your Foundry VTT content:** Books > Packs > From Foundry VTT lists the modules in your Foundry Data folder (adventures and map packs you bought) and makes each a Maelstrom pack, without Foundry: maps keep their walls, doors, lights, sounds, roofs and floors, journal notes become story pins, journals become story, D&D 5E creatures (their 2024 statblock numbers worked out), items and roll tables come too. Floors become a map each with their stairs as teleports between them; Foundry's light animations (torch, pulse, dome, fog, ghost, starlight, chroma and more) play as the table's (new: wave, fog, ghost, twinkle, chroma); Tile Scroll's turning and scrolling tiles move; a tile that opens a journal page when clicked is a pin to that page; a placeholder picture shared by many creatures gives way to Maelstrom's own creature art. `kraken_packs` foundry and foundry-make; `npm run foundry-import`.
- **Map Studio: floors, and maps from other tools:** the stand-alone Map Maker's floors and encounter states (the Floors tab: a floor above or below, a state such as after the fight, stairs between floors); Save to Maelstrom makes each floor and state its own map in Campaign > Images, its stairs a teleport to the landing on the other floor. Open a map from Fantasy Grounds (your campaigns and modules, with walls, doors, lights and art), a Universal VTT map (.dd2vtt, .df2vtt, .uvtt) or a Dungeondraft project (through the exports saved beside it). Search all packs works again (it had no server side in Maelstrom). Maps for FG, Foundry or Universal VTT are still made in the stand-alone. `kraken_map_studio` gains floors, fgmaps, fgopen, rehearse and sightline.
- **Map pins with personality, and the GM's alone:** a pin is a gold-rimmed medallion on a point, its enamel and glyph saying what it opens (story, map, encounter, creature, parcel, item, quest, table, sound, note, location, character, any other link). Pins are the GM's alone; the map editor's Text tab (or `kraken_label` public) shares one with the players, marked with an eye. Ctrl+wheel over the map makes every pin bigger or smaller (kept on that screen). The pointer says what a press does: an arrow over the map, a hand over a pin or token, a closed hand while dragging, a zoom pointer while Ctrl is held; a pin lifts and glows under the pointer.
- **Fixed, enemies targeted in green:** a creature on the other side now shows red when it is targeted (its reticle and the lines aimed at it), whoever aims; an ally targeted (by a Bless) keeps the caster's colour.
- **Fixed, Save to Maelstrom on a map with table-only weather:** a map whose table has ash, embers, falling leaves, sand or a storm now opens in Map Studio without that weather (it stays on the table), so saving no longer fails with "Unknown environmental effect" and Map Studio's own weather is kept.

## 0.1.0-beta.8: Map Studio caught up, and a compact 5E sheet

Map Studio takes in everything the stand-alone Map Maker gained (a new layout, the Water tool, paths, stamps, rooms) and its agent tool can build rooms and edit paths; the 5E sheet's Main tab is compact, with death saves always on it; 86 of the GM's own characters join the art library; converted books are checked field by field; and dice, lists and pictures answer at a click.

- **Map Studio caught up with the stand-alone Map Maker (0.10.7):** the Studio layout (a tabbed right dock, a bottom art tray, tools above the map, Edit and Play test switches), the Water tool (ponds, rivers, swamp, lava and more, painted or carved, with tints, surface bubbles and its moving surface), the Pro Path and Wall tool (smooth curves, tapers, over/under, soft shadow), stamps from a set of art at random with shadow and tint, rooms, openings cut by dragging a door onto a wall, reshaping, tracing walls off a picture, sight rehearsal in Play test and a search across every art pack; the Maelstrom Assets art pack (539 first-party pieces) ships beside Kraken Map Art and Battle Map Forge. `kraken_map_studio` gains water, stamp, room (built or filled to drawn walls), opening (cut or slid), reshape (a room's edge), mount (a fixture on a wall) and path (a path's points and options changed, as Edit Points; wall draws a path over or under). Fantasy Grounds, Foundry and Universal VTT export stay in the stand-alone app.
- **Kraken decals for 5E, AD&D 2E and Castles & Crusades:** the Kraken holding each game's name, among that game's background decals.
- **Stone Lighthouse dice tower:** a new tower look, dark when idle and its lamp lit while dice are over it.
- **Animated portraits in the character art:** a portrait pair may carry a looping WebM (played muted), offered in the portrait picker with the pair's token and never picked for a new character by itself. The first: Zhree Limelight, a Half-Elf Bard (Female), with her portrait and 3D token.
- **86 more of the GM's own characters in the art library:** Dwarves, Elves, Dark Elves, Gnomes, Half-Elves, Halflings, Humans and a Tiefling for the fantasy games, and sci-fi Humans for Traveller, Starfinder and the like, each with its token (the GM's own token where there is one). Ten of them are animated: High Elf Wizard, Oceanus, Kwai Chang Caine, Tink, Ghost, three clerics, T-Bone and Corbin.
- **Dice, not "Roll":** every button that only rolled says so with a d20 (initiative, a 2E proficiency, a death save, Traveller and Apeira Astra skills, crew rolls, the wizard's wealth and details, Ironsworn moves, the party roll). The small die on a roll box (saves, checks) no longer sits under its number, and is a little bigger.
- **A compact 5E Main tab:** the abilities and saves each as wide as they need, with AC, initiative and speed, hit points, passive Perception, Inspiration, hit dice, classes and death saves between them; the whole tab fits without scrolling at a 900 px wide sheet (it was 1,219 px tall). Rarely changed details (AC misc and Dexterity, initiative misc, speed base and special, hit dice details) open from a gear on their box; hit dice roll from a d20.
- **5E death saves always on the sheet:** S and F, three boxes each, ticked by hand at any time; the d20 beside them rolls one in a fight at 0 hit points, and the box turns red while dying.
- **Conversions checked field by field:** `npm run fg-conversion -- "<book>" "<pack>"` reads every record of a book from a running FG (raw, not through Maelstrom's converter) and compares every field with the pack, naming what was lost or changed. The D&D Dungeon Master's Guide, Monster Manual, Player's Handbook and Ghosts of Saltmarsh now match FG in every field.
- **Converted books show their line breaks:** FG writes a line break in a plain text field as \n and shows it as a line break; Maelstrom showed the two characters (an NPC's Spellcasting trait: "prepared: \nCantrips..."). Read now as FG shows them, from a module and from every pack already made (44 packs, 1,131 records had them, Ghosts of Saltmarsh among them).
- **A parcel's counts:** an unlocked parcel's items have a count to change, as FG's (`kraken_parcel` count too).
- **Conversions checked for use, not only counts:** `npm run pack-lists -- <pack>` opens every record a converted pack's lists show, checks each parcel holds something and each table rolls; the FG module guide requires it.
- **A module's records edit like FG's:** a parcel, table or other record opened from a module has a lock (the pencil): unlocked, the campaign's own copy opens ready to change, the module's stays as it was. A parcel or table copied from any module is now the campaign's kind, so it shows in the campaign's Parcels and Tables lists (they were kept under the module's section names and never showed).
- **Tables show their dice and ranges:** a table that names no die (the DMG's 100 gp Gemstones) shows the die its rows make (1d10) and each row's range, as FG's table window does.
- **Fixed a blank window:** rolling a one-row table (Ghosts of Saltmarsh's Shipwreck Treasure Hoard, a "d1") left a roll in chat that blanked the GM's window every time the campaign opened. The roll is drawn now, and the window never goes blank over a roll again.
- **Spells used up as each game says:** spell cards in 3.5E and Basic Fantasy no longer show every spell as spent; 3.5E cantrips and orisons use their level-0 spells a day; AD&D 2E cards show memorized spells (a spell with no memorized copy left waits for the rest), a refused cast no longer loses its memorized copy, and a mage's spell is cast from the mage's spells; only 5E casts from a higher slot; a 5E warlock's Pact Magic slots count on the cards; Castles & Crusades' night's rest gives the day's spells back.
- **Sight in the dark:** AD&D 2E infravision and Basic Fantasy darkvision now work on the map (shades of grey), truesight and Devil's Sight see in colour, and senses written "Darkvision (60 ft.)" or "Devil’s Sight" read.
- **Lists open what they list:** a parcel, encounter, creature or table in the sidebar's lists opens in a window of its own on a click (to read, roll or change), and the lists show every active module's (the DMG's tables, the Monster Manual's creatures), not only adventures'.
- **Pictures apply at a click:** Background Decal, Desktop Wallpaper, GM Icon and Dice Tower take effect on a click; Revert puts back what was there.
- **Calmer notices:** the Combat Tracker shows the fight's round as a quiet R1, not a red alert; a new record's notice says what it is in plain words (New parcel: ...) and opens it on a click.
- **Dice roll wherever you let go:** dice dragged or picked up from the tray now roll when let go over the table, the chat or any window, a still hand included (they toss gently). To not roll after all, let go over the dice tray, right-click, or press Escape.
- **Make a pack works with your folders:** the pack being made now lives in `Documents/Kraken VTT/Sound Packs/Make a pack`, a folder per category, laid out as Maelstrom reads sounds. A folder's **+** opens it in Explorer to drop sounds into, and the tab shows them when you come back. Making the pack leaves those files where they are (a sound moved there may be your only copy), so you can change it and make it again; **Start again** empties it.
- **Picking dice sets works at a click:** a set's tile in the Dice window (Voidglass, Paladin...) now puts those dice on at once; a set with several choices still shows them below to pick another. Before, the tile only opened its row and the dice did not change.
- **Dice always on top:** the 3D dice roll in the browser's top layer, above every window, panel and menu, raised again at each roll; the dice in your hand, dragged from the tray or picked up, ride there too.

## 0.1.0-beta.7: Preview or table, said plainly

A small fix for a confusing spot: the Sound window now says which play button only you hear and which one the whole table hears.

- **Preview or table, said plainly:** the Sound window's Voices, Sound effects, Ambience and Music tabs open with a note: the ▶ beside a sound is a preview only you hear; **Table** on a sound, or the speaker beside a folder, plays it for everyone.

## 0.1.0-beta.6: Sound packs, your own sound packs, and sounds you can stop one at a time

Maelstrom's sound packs are published and complete: every folder Maelstrom listens for now has sounds, with new music for taverns, dances, adventure, battles and bosses, bard songs, sea shanties, elven, dwarven, halfling and gnomish tunes, horror and sci-fi, plus sci-fi and fantasy effects and loops. Make your own packs in the Sound window, stop one sound while the rest plays on, and let players help each other with effects.

- **Sound packs filled out:** every folder Maelstrom listens for now has shared sounds. New music (tavern, dance, exploration, battle and boss themes; bard songs with male and female singers; sea shanties; elven, dwarven, halfling and gnomish tunes; horror and sci-fi electronic), sci-fi effects and looping starship ambience, door sounds for every door kind, armour impacts, club, chain and throwing-knife sounds, and new loops (wizard's tower, library, haunted house, mine, feast hall). **Blaster** and **Laser** chat triggers, with their own shots, hits, crits and misfires; older campaigns get them once.
- **Make your own sound packs:** the Sound window's new **Make a pack** tab lists every folder Maelstrom listens for (music, ambience, sound effects, chat triggers, voices), each with what goes in it and what plays it. Drop sounds on a folder (or use its +), add folders of your own, name the pack and press **Create pack**: one `.kpack` lands in your Sound Packs folder and its sounds play at once. Agents do the same with `kraken_sound_pack_maker`.
- **Players help each other with effects:** players may now put effects on any player's character (a cleric's Bless on the fighter), never on the GM's creatures. The GM's Effects window has a new **on** choice beside **Players may add**: any player's character (the default) or their own character only.
- **Sound links look like sounds:** a sound dropped into a book page's words shows a speaker, its name and its own colour, and turns to a stop square while it plays (click to play or stop it).
- **Stop one sound, keep the rest:** with music and ambience playing together, the media player's count button opens **Playing for the table**: every sound, each with its own stop (the music also pauses). Stop the music and the tavern's chatter plays on; the stopped music stays in the list to play again.

## 0.1.0-beta.5: Full tabletop themes, tabbed Settings, Combat Mode portraits, and Map Editor overhaul

A huge look-and-feel, usability, and combat-play release: 10 complete tabletop themes (each switching wallpaper, decal, dice tower, window frames, sidebar, quick slots, and portrait medallions together), an inline Tabbed Settings Hub, FG-style hanging animated portraits with Combat Mode turn cards and a one-click Pass Turn arrow, suspenseful zero-spoiler 3D dice reveals, a major Map Editor & dark Map Studio overhaul, `Ctrl+K` quick search, a dockable GM media player, and multi-ruleset combat/import fixes.

- **Tabbed Settings Hub & Permission Audit:** Redesigned the Settings window so every category sits as a top quick-access tab (`You`, `Themes`, `Dice`, `Background Decal`, `Desktop Wallpaper`, `GM Icon`, `Dice Tower`, `Combat`, `Tokens & Map`, `Crits & Fumbles`, `Death Markers`, `Bookkeeping`, `Party`, `Chat`, `House Rules`, and `Table & Tools`) and populates the main panel inline instead of spawning popups or forcing a long scroll. Audited GM vs. player access: players see only their personal tabs (`You`, `Themes`, `Dice`), DM-only table rules stay strictly GM-only, `Bookkeeping` hides automatically on rulesets without bookkeeping, **Whispers** are now always visible to the DM (and still strictly private from other players), Dice sets sort alphabetically under **All**, and the Dice Tower picker now showcases only the unique painted towers.
- **Suspenseful Dice Roll Reveals (Zero Spoilers While Dice Are Rolling):** Fixed all early result leaks so dice roll outcomes stay genuinely hidden until the 3D dice finish bouncing and settle on the table — verdict tags (`HIT`/`MISS`/`CRITICAL`/`SAVED`/`FAILED`), damage-applied rows, table result links, follow-up combat outcome lines, floating damage numbers, combat tracker/token HP updates, party HP updates, and combat toasts all reveal together the instant the dice land.
- **FG-Style Hanging Top Portraits, Combat Mode Cards & Live Animated Top Portraits:** Removed the redundant brand text and version pill from the top menubar to give character portraits room to shine: big 66×66 framed portraits now hang cleanly over the bottom edge of the top bar, play animated portrait art live, light up with a spinning active-turn halo, and include a one-click **Pass / End Turn (`»`)** button right at the end. Clicking the little **crossed-swords toggle** on the left switches the top bar into **Combat Mode** turn-order cards showing faction badge, name plate, circular portrait, active condition/effect badges, initiative number, health orb, round divider pillar, active turn highlight, and the Pass Turn arrow.
- **10 Complete Tabletop Themes (Wallpaper, Decal, Dice Tower & All Panes):** Settings > **Themes** now updates the entire tabletop cohesively — window borders, corner ornaments, seamless painted desktop wallpaper, matching centerpiece decal, matching painted dice tower, right sidebar texture, bottom quick-slots bar, and top portrait bezels — across **Maelstrom**, **Dry Parchment** (Light), **Wizard's Sanctum**, **Dungeon Stone**, **Gothic Horror**, **Hearth & Tavern**, **Kraken Ocean**, **Arcane Tome**, **Starship HUD**, and **Modern Light** (Light). Any wallpaper, decal, or dice tower can still be customized individually afterwards. Fixed light-theme contrast on chat export/popout buttons, modifier box, preset buttons, turn card, Settings, and Dice controls.
- **New GM Icons:** Added **Beholder Tyrant**, **Hourglass of Fate**, and **Lich Crown** to the built-in GM Icon set.
- **Tabletop Map Editor & Dark-Themed Map Studio Overhaul:**
  - *Map Editor:* added a live **Regions** tab (draw, arm/disarm, reveal/hide, and delete traps, pits, difficult terrain, and teleports directly at the table), **Lock/Unlock** controls on the door right-click menu and Walls selection panel, a **Split** wall button (razor), distinct **window-pane SVG icons** for windows vs. doors, **draggable/rotatable Area Templates** (drag to move, Shift+drag to rotate), **campaign Record & Note map pins** (drag any note or record onto a map to place a clickable pin), and an **Open in Map Studio** button on active table maps. Fixed wall handles showing on non-wall tabs, stale tools persisting across tab switches, `THIS SCENE` showing `Creatures 0` for live tokens, locked tile rotation, viewport clamping for token/door/light menus, grid-unit light preset labels, `dt²` weather sway, and a centered blackout hint for players waiting for token placement.
  - *Map Studio:* dark-themed the entire right inspector rail, layers panel, tool panels, and dialogs to match Maelstrom's obsidian-and-gold palette; rebranded remaining "Kraken" labels to "Maelstrom"; removed two permanently disabled stub buttons; sorted numeric room-marker tiles after architectural props in **All**; and fixed lossy round-trips in `krakenBridge.cjs` (preserving ethereal walls, door kinds/sounds, light cones/hidden/torch/flash, all 11 weather types, FX brush masks/outside mode, and grid type).
- **Global Quick Search (`Ctrl+K`), Dungeon Turns, QuickSlot Editor & Reliability:**
  - Press **`Ctrl+K`** (or click `Ctrl+K` in the menu bar) to jump straight to any campaign record, character, note, active book, or window.
  - Added **`+1m`** and **`+10m` (dungeon turn)** advance buttons in the Calendar window.
  - Right-click any empty or filled **Quick Slot** to create or edit a dice roll or chat macro directly without dragging from chat.
  - Added HTTP `ETag` + `304 Not Modified` caching on `/table/image` (huge bandwidth savings for home-hosted tables), auto-detected `wss://`/`https://` when served over HTTPS, atomic `.tmp` + rename writes for window state and settings, a Start Screen **Restore recovery** banner when an unsaved crash-recovery file exists, and fixed `scripts/bump-version.mjs` to increment `-beta.N`.
- **Combat, Effects, Permissions & UI Polish (from multi-ruleset live playtests):**
  - *Rules & combat:* `inRounds()` now converts minute/hour/day effect durations using the active ruleset's round length (60s in AD&D 2E, 10s in C&C/BFRPG, 6s in 5E/3.5E); 5E saves honor `ADVSAV`/`DISSAV` and `Restrained`; 5E spell attacks route through `attackEdge()`; `INIT:` effect modifiers work across all rulesets; 5E & 3.5E character sheet checks/saves apply active tracker `SAVE:`/`CHECK:`/`SKILL:`/`INIT:` effects; manual dice entry for players is now GM opt-in (**Allow players to enter manual dice**, default off, enforced server-side with `1..100` clamping); native `.kraken.json` character export/import preserves non-C&C rulesets; parcel sales break fractional gold into smaller coins (`1 gp @ 50%` → `5 sp`); D&D BECMI party ability summaries, Ironsworn/Starforged & Traveller party sheets, Forged in the Dark & levelless character headers, and calendar lower-year feeding all fixed.
  - *UI & player experience:* docked Quick Slots sit cleanly to the right of Chat with zero overlap on 1440×900+; added a compact **Player Audio & Mute pill** in Quick Slots; renamed player sidebar `Sound Sets` → `Audio` and hid empty `Items`/`NPCs` lists; popped-out windows live-sync theme, color scheme, and UI zoom; RichText editors auto-save while typing; DM Assistant renders formatted markdown cleanly; book search submits on Enter; Read-aloud bubbles stay opaque above windows; 5E-only NPC import is hidden in non-5E games; and `lastHurt` float tracking no longer leaks removed token IDs.
- **Dockable mini media player & synced pause/resume:** GMs now have a compact media player docked right onto the Quick Slots bar (with Play/Pause, Stop, Next track, ambience indicator, and click-to-open Sound Sets). Drag it off Quick Slots to float it anywhere on the table (with a music volume slider), and drag it back onto Quick Slots or click Dock to snap it back. Music and ambience always loop automatically (while sound effects, voices, and chat triggers play once and never loop), and Pause/Resume works across the table and via `kraken_sound`.
- **Optional Sound packs & smarter installer packs pages:** Maelstrom now splits downloadable audio into four optional packs (`Music`, `Ambience`, `Sound Effects`, `Chat Triggers`), offered on both the Windows installer (**Sound packs** page) and the Start screen (**Sound packs** picker, plus `kraken_sound_packs`). Both the **Art packs** and **Sound packs** installer pages automatically skip when every pack is already installed, and mark any already-installed packs as `(already installed)` on partial installs.
- **Adventure read-aloud boxes & FG markup fixed across all rulesets:** FG Reference Manual page frames (`text1`–`text5`, `blue`, `green`, `brown`, `grey`, `noframe`) are no longer wrapped as giant italic read-aloud chat boxes across C&C, AD&D 2E, D&D 5E, and 3.5E modules; only actual `<frame>` (`<blockquote>`) read-aloud paragraphs and explicit Maelstrom read-aloud blocks (`boxed` / `sea`) get a Read aloud chat button. Also added proper rendering for FG `<frameid>` speaker labels (e.g. AD&D 2E Slave Lords & 5E Ghosts of Saltmarsh), `<listlink>` index lists (5E Basic Rules), and standalone `\r` line breaks (1,000+ spell/credit/kit blocks across 2E, 5E, and C&C).

## 0.1.0-beta.4: Audit fixes, audible doors, dice packs, and tighter map sight

A major polish, security, and usability pass across the whole table: 63 audit reports checked and every real issue fixed, audible doors with custom sounds and door kinds, single-file `.kpack` dice packs with class grouping, Save & Backups at the table, Sound packs, shared maps that stay pitch black until the GM places tokens (with a one-click Reveal whole map switch), adaptive 3D dice performance for iPads and older devices, and a fixed Castles & Crusades wizard equipment shop.

- **Shared maps stay blacked out until tokens are placed (with Reveal whole map):** every shared map now starts with line of sight on (even maps without walls) and stays solid black for players who have no token placed on it yet, withholding tokens, doors, lights, traps, labels, tiles, drawings, weather, and templates until the GM places their token. Players cannot self-place onto an unrevealed blacked-out map. To show the entire map at once, toggle **Reveal whole map to players** in Scene settings (or the toolbar's Line of sight switch, or `kraken_line_of_sight` `revealAll`).
- **Adaptive 3D dice for iPads and older devices:** desktops keep full shadows, reflections, antialiasing, and physics unchanged, while iPads, tablets, phones, and slower GPUs automatically use a smooth local-only **Light** mode (with a live frame-time watchdog). Each device can also choose **Auto**, **Full**, or **Light** under Dice > *On this screen* > *3D quality*.
- **Castles & Crusades wizard equipment shop:** fixed class weapon and armour filtering so classes such as Archer, Blade Dancer, Skald, Primal Druid, Thief, and Monk list all of their allowed weapons and armour instead of an empty shop; added a **Show all items** checkbox and clearer empty-state messages.
- **Fixes from the full audit (63 reports checked, every real one fixed):**
  - *Safety at the table:* players can no longer join as "GM", "DM" or under the GM's name to read the GM's whispers, nor build or import a character to get round name and record limits; a banned player can't get back in with a changed or empty name, and a kicked player is cut off at once; the GM can always rejoin their own full table.
  - *Hidden things stay hidden:* creatures the GM has hidden can't be targeted by players, and chat and the tracker don't name them; a map shared with only some players can't be downloaded or pulled by the others; doors on a map players can't see are silent for them; the GM's private tables can't be rolled by players, and a hidden table roll shows them nothing; unidentified loot keeps its true name hidden, even when sold; a hidden Darkness no longer hides the creatures in it; GM-only drawings and weather stay hidden when their group is renamed or removed.
  - *No more freezes:* copying or importing a campaign with a very long name, a broken or oversized dice pack, odd agent code, a bad request to the agent connection, or closing a table with a stuck connection no longer freezes or crashes Maelstrom. Dice packs zipped on Windows now load. The DM assistant can no longer be talked into reading files from your computer.
  - *Combat:* 5E Concentration counts damage soaked by temporary hit points, and System Shock no longer kills a character with temporary hit points outright; Delay and Act Now don't carry into the next fight; one-shot bonuses are used up by spells and by every game's rolls; undoing a heal from its card no longer acts like damage, and undoing damage gives back temporary hit points; players limited to lights and conditions can't slip a bonus into a typed effect; effects an immune creature resists are no longer announced.
  - *Dice:* rerolls with `=`, roll-under margins and impossible explosions roll correctly, and the modifier box works with drop-dice formulas and `3d6*10`.
  - *5E:* a short rest gives a Warlock its Pact Magic back; an off-hand weapon stays in the off hand; raising Constitution at level up adds hit points for every level; a race imported as text no longer counts its increase twice; Fantasy Grounds characters keep temporary hit points, failed death saves and skill bonuses; a spent upcast slot falls back to the lowest; an NPC's poison after its save lands as poison damage.
  - *3.5E:* armour carried in the pack no longer counts toward AC and its penalties; clerics and druids get their full spells per day; every level gives at least 1 hit point; level adjustment counts when levelling up; Speak Language can pick any language.
  - *AD&D 2E:* dual-class characters level their new class correctly; AC without a shield or from behind is right with magic shields; Abjurers get wizard gold; high-level wizards and priests can pick their top spells.
  - *Other games:* Cairn: a full pack no longer heals you, and an empty relic can't be used. Forged in the Dark: downtime coin must be there before it is spent, an asset's extra quality is paid for, a failed recovery costs no rep, only the GM starts the crew over, and the second trauma is the one you pick. Fate: a free invoke listed twice is spent properly, and attacking someone already out costs nothing. Ironsworn: momentum burns only when it still helps, ticks add only those ticks, spent experience is the GM's, and Delve's theme and domain are the ones shown. Basic Fantasy: only the GM can force a character past the rules, and the wizard lets you type any score from 3 to 18.
  - *Maps and Map Studio:* traps keep their automation when saved from Map Studio; Darkness lights stay darkness both ways; regions deleted at the table no longer come back; a long walk round a wall reaches the drop, and a drag through waypoints undoes in one go; a Fantasy Grounds secret door is found on every side at once; Universal VTT pillars block on every side; Foundry pictures with spaces in their names load; a gridless map measures height in a straight line; Map Studio's doors, rotated walls and light previews behave.
  - *Bookkeeping and calendar:* multi-shot attacks draw from every stack of ammunition, rations are eaten only when a midnight passes, rest-ended effects come off tokens; Forgotten Realms holidays stay in their month in leap years; progress clocks link by their full names and can't lock themselves; an item with no clear price no longer wipes the party's coins.
  - *Windows, sound and dice:* opening an image privately no longer wipes the token pictures players see; weather animates in a popped-out map; switching off picture dice clears their pictures; joining by an IPv6 address such as `::1` works; changing music near a track's end no longer skips the new track; leaving a table no longer carries its lists and sounds into the next; designed dice no longer use more graphics memory with every roll; party tokens move by keys, box select and group drag; the vision preview no longer darkens a private image; the window fits the screen after a monitor is unplugged.
  - *Sheets and chat:* rolls dropped on a party row, a portrait or an effects bar hit that character; `[[/save wis 13]]` links are clickable everywhere; a note's links bring back a minimized window; a note dropped on the Message of the Day shows its words; quick-slot rolls keep their labels; `/rollon` reads `-c`, `-d` and `-hide` in any order; Character refresh and party group checks follow each game's rules; moved book packs and re-downloaded art packs are found; greatswords, hand axes and hobgoblins play their own sounds in new campaigns.
  - *Settled with the GM:* existing campaigns get the corrected greatsword, hand axe and hobgoblin sounds once, and any sound trigger you edited stays as you left it; a new password or a removed account takes that player's seat off the table at once, with a message saying why.

- **Doors you can hear:** opening or closing a door on the map plays its sound for everyone at the table, and chat says who did it: "Aldric opens the rusty metal door". A player's line names the character they speak as (else the one nearest the door). The GM's own click writes the GM's line ("DM opens the door"); speaking as a creature, the line names it. Doors work the same in the GM's own image window (a map not yet shared): the GM hears them and reads the line, for testing a map before play. A secret door no player has found is heard and read by the GM alone.
- **Door sounds switch off like any other:** they are a trigger in the Sound window's list, "Doors open and close", with its own on/off switch. Off, doors open and close in silence (chat still says who opened them). Older campaigns get the trigger, switched on.
- **Door kinds:** select a door in the map editor and pick its Door kind: wooden, metal, rusty metal, well-oiled or metal grate (a portcullis). Each has its own opening and closing sound and its own words in chat; a door with no kind is a plain door. Foundry maps bring their doors' kinds with them where their door sound names one. Agents set it with `kraken_door` kind.
- **Pick a door's own sounds:** right-click a door on the map (GM) for its menu: what it is made of, and the sound it plays when it opens and when it closes, any sound or folder of your sound library (a folder plays one of its sounds at random), with a button to listen first. Left on "Its kind's sound", the door plays its kind's. A secret door is marked found from the same menu. Agents set them with `kraken_door` openSound and closeSound.
- **Door sounds come in sound packs:** a pack fills `sfx/Doors/<Wood, Metal, Rusty, Oiled, Grate or Plain>/Open` and `/Close` (listed in docs/sound-folders.md and `kraken_sound` folders). Until a pack has them, a door plays the pack's door effects (the wooden door's creak, the iron door, the portcullis, the slam).
- **Vision preview shows what the character sees:** the map's vision preview (the eye at the map window's top corner) shows only what the characters on the map can see (walls, closed doors, light, their race's sight), also a character no player holds yet, and also on a map whose line of sight is switched off for the table. The line-of-sight switch in the tools row now shows walls, not an eye. Before, with no player's token on the map, the preview showed every lit room on the map with no line of sight at all.
- **Move tokens while previewing:** during the vision preview or a play test the GM can still drag any token, to watch what it sees as it moves.
- **Your layout sticks:** Maelstrom opens where you left it: the same size, on the same monitor, maximized or full screen again. Before, it always opened in a small window, so the table's windows (which remember their places) were squeezed out of the layout you had made. A window you minimized to the tray comes back minimized, instead of open in front.
- **Dice packs are packs:** a dice pack is now one `.kpack` file in `Documents/Kraken VTT/Dice`, to drop in or send to a friend. Older dice packs made as a folder still work.
- **Make dice with an AI agent:** show your agent `DICE-SET-SKILL.md` in the Dice folder and describe the dice you want. The skill is the whole procedure, and its tool `dice_pack.py` checks the set, draws a proof picture of its faces, and makes the `.kpack`.
- **Picture dice show their picture:** a pack's picture is laid flat on every face, so its skulls, scales or runes show on each die instead of a smeared sliver of the picture stretched round the whole die.
- **Dice by class:** in the Dice window each class (or kind) is one tile; pick it and its choices show below it, so six Paladin sets take one tile instead of six. A dice pack can say which group it belongs in (Classes, Wilds...) and which class its sets are for.
- **Preview any die:** click a die under Dice display and the live preview above shows that die, not only the d20.

- **The map stays underneath:** the map window is the table's bottom layer: other windows put on top of it (the tracker, the cards, a sheet) are never hidden when the map is clicked.
- **A map in a quick slot:** the map window's title has the pin other windows have; drop it in a quick slot and a click brings that map back on the table (its book's maps opened again if another adventure is open). `kraken_quickslots` takes it as { kind: scene, adventure, scene }.
- **Card tabs:** the Cards window has a tab for each group (All, Weapons, each spell level, Features...), so a small window shows one group at full size; the hand also fits the window, shrinking instead of hiding cards as it is made smaller. Opened for another character, it shows that character's hand.
- **Long rests are the GM's:** players no longer have a Long rest button (on the sheet or the Cards window), and the table refuses one asked for by a player; players still take a short rest (spending their own Hit Dice) when the GM calls one.
- **End my turn, always to hand:** on a player's turn the top bar shows **End my turn** beside Your turn, so a player can pass the turn on without opening the combat tracker (the GM's Next turn still moves on a turn a player forgets). The Turn badge on the active portrait sits on its lower edge, no longer cut off at the top.
- **Save & Backups at the table:** a disk button in the GM's tools row opens one window for keeping a campaign safe. It shows when the campaign was last saved (Maelstrom saves by itself a moment after anything changes, and when you leave: host it again and the table is just as you left it), with **Save now**. **Back up now** takes a name ("Before the dragon"), and backups you make yourself are never pruned by the automatic ones (one each time you host, one an hour). The backups are listed with **Restore** (the table closes, the campaign goes back, what it was is kept as a backup too). **Export .zip**, **Import .zip** (a new campaign from an exported one, its maps and pictures with it) and the campaign's **Folder** are there too. `kraken_campaigns` does the same (status, save, backup with label, import).

- **Sound packs:** sounds now come in packs (`.kpack` files in `Documents/Kraken VTT/Sound Packs`, read in place, like the art packs), so a whole set of weapon, spell, creature, ambience or music sounds can be swapped without touching the app. The app itself ships only the table's own sounds (critical hit, fumble, initiative, saving throw, surprise, your turn, level up; the dice make their own), about half a megabyte instead of 55. Your own loose sounds still win over a pack's. `scripts/build-sound-packs.mjs` makes a pack from a folder, `docs/sound-folders.md` lists every folder Maelstrom listens for (what goes in it, what plays it, how many variations to make), and `kraken_sound` lists the packs and which folders are still empty. Packs can also be dropped on the Folders window.
- **Armour you can hear:** a weapon's blow that lands is followed by the sound of what it lands on: plate's clang, chain's jangle, leather's thud, cloth, or a creature's hide (`sfx/Impacts/...`), read from the target's worn armour or its stat block. New weapon folders for clubs, spiked chains and throwing knives; a natural 20 or 1 with anything else plays the table's own crit or fumble; AD&D 2E's surprise roll has its sound; a sprung trap or pit is heard by every seat (spikes, darts, a boulder or a pit by the trap's name). A campaign's sound triggers go back to the new defaults once (they changed shape); triggers you had edited need editing again.
- **Art already here counts:** a copy that has the character and creature art as folders (run from the repository) no longer asks for the art packs on the start screen, and `kraken_art_packs` lists those packs as installed (local) and never downloads them again.
- **The dead fade:** a slain creature's token is drawn faded and grey over its death marker, so the living stand out without the GM clearing each body by hand (a fallen friend keeps its look: it may yet be saved).
- **Chat says who:** the agent's attacks, damage and casts read **Combat** in chat, as the GM's own tracker buttons do, and its experience and shares read **Party**, instead of "Agent".
- **Ammunition in its own words:** after a fight the pick-up note counts the shots, "can pick up 4 arrows" or "3 sling stones", not the pack they came in ("1 Arrows, bundle of 10"), and a sling running out says "low on sling stones" when those are what it throws.
- **Pregens by name:** `kraken_build_character` takes an AD&D 2E or Fate pregen by its name as well as its id, as 5E already did.
- **Add party says when no one is there:** with nobody on the party sheet, the tracker's Add party (and `kraken_combat` add-party) says "The party sheet is empty: add characters to it first." instead of adding no one without a word. `kraken_library` with no module asks which book instead of saying that one is not active.

- **Water stays in its pond:** a Fantasy Grounds map whose water (or other weather) layer covers just one area, such as the pool in B2's Caves of Chaos, drew that water rippling over the whole map. It now stays inside its area, and a map opened before this fix gets its area back when it is opened again from its adventure.
- **Target lines for the one whose turn it is:** in a fight, only the creature acting shows its arrows and distances to its targets (eight kobolds' lines at once were a tangle); between turns everyone's still show.
- **A bigger chat window** to start with, so a fight's rolls can be followed without resizing it.
- **Sounds:** kobolds, hobgoblins and bugbears attack, get hurt and die with goblin sounds instead of a plain sword and the same death cry; a dying character's bleeding each round no longer replays the dying cry (bleeding out still sounds).
- **AD&D 2E morale:** the tracker rolls a creature's morale (2d10 at or under its rating, as "Average (8-10)"); over it, it breaks and flees.
- **Each character's own dice for every roll:** rolls made for the GM (by the assistant or an agent) use the characters' own dice, the GM's monster dice and the damage dice, instead of everyone's default.
- **Sling stones and arrows by the pouch:** "Sling stones, pouch of 10" and "Arrows, bundle of 10" are ten shots, not one.
- **Cure Light Wounds heals:** a reversible 2E spell cast as itself no longer also does its reverse's damage.
- **No combat pop-ups by default:** the corner notes for attacks and damage are off (the chat has every line); Settings can turn them on.
- **The agent attacks with a character from the tracker:** `kraken_combat` attack with a character's tracker entry uses the character's weapons (it said "No such attack").

## 0.1.0-beta.3: Your books, ready to play

Bring your books and play them: a new DM's packs show up as they are copied in, filed where they belong, and play end to end. D&D BECMI is played from its own books (Basic to Immortals), creatures across every game have their own pictures and tokens, 5E takes a book's pregenerated characters, links between books open, and GMs can list their table on maelstromvtt.com for players to find. Checked by putting 175 of a GM's packs back one game at a time, and by playing every game Maelstrom ships as a new DM.

- **Art packs:** Maelstrom's character and creature art (1.7 GB) is no longer inside the installer; it comes as four optional art packs: Monsters (a portrait and token for each creature, 378 MB), Fantasy Characters (1.1 GB, also the faces of people in any game), Sci-fi Characters (135 MB) and Horror & Modern Characters (31 MB). The Windows installer has an **Art packs** page (a box for each, Select all, Select none) and downloads the ones you tick into Documents/Kraken VTT/Art Packs; the start screen's **Art packs** card does the same (and on Linux), and `kraken_art_packs` for agents. Art a campaign already uses keeps working once its pack is installed.
- **Players' tracker hides health when you said so:** with Settings > Tokens health for players set to off, the players' combat tracker showed creatures' status words anyway; set to numbers, it showed only the words. Either option set to off now hides it, and numbers shows the hit points.
- **Your books' links open:** a Fantasy Grounds 5E equipment table (Armor Table, Weapons Table, Adventuring Gear, Mounts) opens the Items list on that type; a class's spell list opens the Spells list for that class; a link to "any book" (FG's `@*`, such as Table: Teleport Mishap) finds the book that has it; a link whose record a conversion left out opens the book's page of the same name.
- **Big encounters come in whole:** up to 100 of a creature per encounter row (it stopped at 20: 40 gnomes came in as 20).
- **C&C creatures with printed hit dice get their hit points:** "12" (C&C's d8) and "1 HP" are read, as "9 (d8)" always was.
- **A book asked for by its long name is found:** an adventure that wants "Castles & Crusades Monsters and Treasure" uses your "C&C Monsters & Treasure", and an encounter made for another copy of a book finds its creatures by name.
- **Tables written with one result per row roll** (Vault of the Kraken's 13 tables gave nothing).
- **The start screen names 5E by what is installed:** with only the shipped SRD 5.2.1 books it is "5e SRD" (the SRD's licence covers the rules, not the D&D name); a DM's own 5E books bring back "D&D 5E". The game itself, its campaigns and packs are unchanged.
- **5E takes a book's pregenerated characters:** the 5E character wizard offers "A ready-made character from your books" (a 5e pack's pregens, such as Vault of the Kraken Pregens), and the character comes as the book made it. `kraken_build_character` takes `{ pregen }` in 5E too.
- **A new DM's books show up without a restart:** the new-campaign screen asks again which games are installed whenever you come back to Maelstrom's window, so a game's packs copied into Documents/Kraken VTT/Packs appear (and books taken out disappear) at once.
- **An adventure with its code in brackets is filed as an adventure** ("Against the Cult of the Reptile God (N1) 5e" was under Rulesets).
- **"DD" packs are Descending Darkness's:** the playtest books (ruleset DD) now show in a Descending Darkness campaign instead of only in Worldbuilding.
- **A book's link into another book says which book it needs:** "Threshold" in the 3.5e B-series adventures opens once *Mystara - The Known World* is active; until then its tooltip names that book. Fantasy Grounds' "Sound: Context" links (no use here) are left out of the pages instead of showing as dead text.
- **A book's sample characters carry the book's own items even when worded otherwise:** "4 silver arrows" its Silver-Tipped Arrows, "Small metal mirror" its Steel Mirror, "Leather backpack" its Backpack, "6 tinder box torches" a Tinder Box and Torches, 6, and "Small hammer" with "12 iron spikes" its one 12 Iron Spikes and Small Hammer. Treasure ("Gem (100 gp)") and a number the book does not sell ("2 torches") are still carried as written.
- **A creature named for a person's role gets a person:** a "Soldier" or "Guard" is no longer drawn as a book's "Giant Ant, Soldier" (a role after a book's comma is only the creature's variety).
- **Ready check after a break:** the GM types /readycheck (or /rc), or presses Ready check on the party sheet, and every player at the table gets a banner asking if they are back, with an I'm back button (also on the chat line). Chat shows who is back and who is still away; it ends by itself when everyone is back, and /rc end or the GM's End closes it, naming who is not back. Agents: `kraken_ready_check`.
- **A book's sample characters carry what the book sells, in the book's own words:** "1 flask oil" is its Flask of Oil, "Rope (50′)" its Rope, 50 Feet, "2 waterskins (full)" two Waterskins, "Tinderbox" its Tinder Box, "20 arrows" its Quiver with 20 Arrows, "6 torches" its Torches, 6 (before, they were carried as plain words with no price, weight or use). check-pack-game
- **A map put on the table opens in a window on the table's right side**, the left column kept for the combat tracker and the chat (it covered the whole table, chat and tracker included); behind every window is still a choice in its title bar; a map moved between the two keeps its view (it came back at 10%, framed on nothing). It moves by its title bar's empty space too, not only by its name (the map's toolbar in the bar took every press). verify-map-play-ui
- **Read aloud on every boxed passage of a book page**: the GM's chat button now comes to boxes drawn after the page first opened (an adventure's pages load their text late, so the Entrance Hall had none); only the box's words go to chat, not the GM's notes below it. verify-book-contents-ui
- **Find a game on maelstromvtt.com:** a GM hosting over the internet can tick List this game; the site lists the games being hosted now (sortable, searchable, a lock on those with a password) once it has checked their port answers, and takes a game off when the GM stops. Players keep their past games in the browser, each shown on or off, join in the browser (the password asked for, as an invite link) or in Maelstrom (maelstrom:// links fill Join a Game), or join by address. Maelstrom's Join a Game has the same lists: your games (each shown on or off, LAN ones too) and the games hosted now beside Take your seat. Players still connect straight to the GM. docs/find-a-game.md, npm run lobby
- **A creature's own picture by its whole name:** words in brackets choose among matches ("Elemental (Fire, 12 HD)" a fire elemental, "Dragon, Red (Young)" a young red dragon, a hatchling is a wyrmling); a book's kind before its comma is tried ("Boar, Wild" is a boar); a short name ("Ox") finds the art made for it; never another creature carrying the name's words (a Human Fighter is no half-dragon fighter, a Commoner no zombie, "Cleric 5" no celestial charger); a class in the name chooses the face's class. check-character-art
- **595 creatures have their own picture and token:** the GM's own 3.5e Monster Manual art ships with the app and is used in every game; a creature is found by its name's words ("Adult Red Dragon" finds "Red Dragon, Adult", a Giant Bat is a bat, not a giant or a vampire), its portrait with its token. check-character-art
- **A book's record follows its links:** a vehicle's "Open Deck 5" opens the deck in the map window, "Open the printed source" opens the book's page, and a creature's links open what they name, whether the record is read from the book or the campaign's copy of it (before, a copy showed its links as words and picture links did nothing). check-books
- **A creature's picture from its whole record:** its kind from its description (a nosferatu is a vampire, a creature Turn Undead holds is undead), its class from its Save As code or text, its gender from a title or its pronouns; a title in its name never beats what its record says. Art made for one creature (its own portrait and token in the art folders, named after it) comes first; games/tools/creature_art.mjs makes them with the local ComfyUI. check-character-art
- **Named humans get faces too:** a creature named by a class or title alone ("Cleric of Balthac", "Lady Lillith", "Lord Kazakk", a guard, a lieutenant) takes a human of that kind from the character art. check-character-art
- **A PDF adventure's creatures land on the floor:** a battle from a pack made from a PDF (its spots are only about where a room is) puts each creature on the nearest free floor square of that room, found by reading the map's picture (floor squares are lighter than the rock and drawn inside their grid lines); never on rock or walls. Battles from a VTT keep their exact spots. check-pack-game
- **Creatures get faces:** an NPC or monster with no picture of its own takes one of its kind: a portrait and its token from the character art by the race its name shows (a Goblin Sentry a goblin, a Gnoll a gnoll, a Bandit a human thief), the same one each time, else a token of its name from the token folders (Forgotten Adventures' Dire Wolf, Owlbear), never a placeholder. Pictures that do not look like their race are listed in games/characters/review.json and never picked by themselves; 53 goblin pairs that looked human were taken out. When pictures are deleted, the map's tokens are sent again and a picture that will not load shows the token's letters. check-character-art
- **Adventures' story links work:** a story entry's links (its map, battle, treasure, the printed key) open from the Story window as they do from a book page (they showed as plain text). A book's treasure parcel shows its items and coins and goes to the party sheet (its window was empty). check-pack-game
- **BECMI Immortals played:** ability scores up to the game's own table (an Immortal's 100), typed in the wizard when the game says so (`abilityEntry`); no money and shop step when the books sell nothing; no hit die rolled when hit points come from the class's table; a creature's own saves; a race-less class (Immortal) gets its art by its class. A creature's printed hit points are used on the tracker in every game defined by its books (they were rolled from the hit dice). check-pack-game
- **BECMI Master played:** weapon mastery (a weapon's mastery table: the Inventory tab's mastery level gives its attack's damage and special); a monster's THAC0 of 0 or below is read; a monster's attack "by weapon" rolls the game's weapon damage (1d6); damage bonuses fold into one (1d8+10, not 1d8+8+2). check-pack-game
- **BECMI Companion played:** demi-humans past their top level fight and save by attack rank (their class's `attackranks`, by experience; the sheet's title shows the rank). A cleric's `D#` destroys with 4d6 hit dice (`turning.affectedBy`). A monster's fixed damage (a camel's bite: 1) is rolled. Every BECMI set played as its own game gets the line's character art. check-pack-game, check-character-art
- **BECMI Expert played:** a cleric's `D+` turning result destroys and reaches 3d6 hit dice instead of 2d6 (a game's `turning.affectedPlus`). A class written again by a later book fills in what the first book left empty (an Elf's XP bonus). A character wizard leaves out a step with nothing in it (no sample characters). docs/kpack-format.md lists the mistakes conversions have made, to check for in every game. check-pack-game
- **Character portraits and tokens for every game:** 7,267 portrait and token pairs (the GM's own art) ship with Maelstrom in games/characters, by race, class or role and gender: the art shared by several systems once (in_common), and each system's own beside it, including systems Maelstrom does not play yet. A campaign's pickers offer the pairs that serve its game (Characters · <Race>); a new character gets a portrait and its own token by race, class and gender, at random among those that fit; the 5E, 3.5E, 2E and C&C wizards show it before saving and pick another face when the race, class or gender changes, until the player chooses one. New batches come in with scripts/import-character-art.mjs (docs/character-art.md). check-character-art
- **D&D BECMI played from its Set 1 pack:** the book's sample characters can be taken in the character wizard's first step (or `kraken_build_character { pregen }`), as the book made them: class, scores, hit points, gear matched to the books' items, coins. A Thief's Hear Noise (`1-2`) rolls on a d6. A dagger, hand axe or spear is used in melee and thrown. A Normal Man attacks at the Normal Man table's THAC0. A game that rolls initiative a side starts its table that way. A class with two prime requisites (Elf, Halfling) can give its XP bonus as rules over both. Ammunition sold as "Quiver with 20 Arrows" counts its 20. A bow's attack no longer fails in a game defined by its books. check-pack-game, bookkeeping
- **Animated tokens:** a token whose picture is a .webm (with its transparency) plays on the map however it got it (a character's or creature's from the art library, a creature's from its book, an imported adventure's), muted and looping, for the GM and players alike; .gif and animated .webp play as pictures. Pictures are served by the byte range a looping video asks for. A token's picture can be drawn at its own scale (Art scale in the token menu, the GM's; For all: every token of that creature or character, placed later too): above 1 it is drawn over the ring, unclipped, so a top-down figure fills its squares (animated top-down tokens: about 2 to 2.5). kraken_token_update artScale, forRecord. check-animated-tokens
- **The campaign screen offers only the games whose books are installed:** a game appears when a pack made for it (its rules, monsters or setting; an adventure alone does not count) is in Documents/Kraken VTT/Packs, read when Maelstrom starts; Worldbuilding needs no books. A game defined by its books appears with its rules pack. check-pack-game
- **A whole roll times a number:** `3d6*10` (the old games' starting gold) rolls the dice and multiplies the total, in chat, the wizard and the agent's rolls. check-pack-game
- **Games defined by their books:** a rules pack can teach Maelstrom a game it has no code for. Its `game.json` says how the game plays (abilities, saves, ascending or descending Armor Class, THAC0 or an attack bonus, initiative, morale, skills, turning, coins); the campaign screen offers the game, and a campaign of it sets up its sheet, character wizard, combat tracker and party rolls from it, with the numbers read from the books' records (each class's levels, merged across books; each monster's line; the Monster Attack Table). The first: D&D BECMI, from the GM's own boxed sets (docs/becmi-packs.md, docs/pack-games.md). check-pack-game
- **Portrait and token pickers read deep collections:** a token pack filed by type and kind (Creatures/Beast/Reptiles, five folders down) showed nothing past the third folder; it is read whole now (still at most 5000 pictures a folder). check-creature-token-sync
- **A new spellcaster starts with the spells chosen in the wizard prepared:** a Wizard's or Cleric's sheet said "Prepared 0" after the wizard; the spells of a level picked there (the class's prepared count) are ticked. check-legacy-5e-books
- **A changed pack reaches the campaigns that already use it:** a book's records were read into a campaign once (again only for a newer reader), so a pack updated since (a creature given real token art in place of its letter) kept showing the old copy; now a pack changed on disk is read again when the campaign opens. check-legacy-5e-books
- **A character just made opens in its own sheet window:** the wizard's window gave way to the sheet only in name, so after a reload (Reopen my windows) the new character's window came back as an empty Character Wizard; now the sheet opens, as from Character Selection.
- **Windows keep the place you gave them when the app window is resized:** opened while the app was still small (before it was maximized), the map squeezed to the left edge over the tracker and stayed there; now a smaller screen only squeezes them for the moment, and they go back to their place when there is room.
- **A turn's path shows only while the fight is on:** the GM setting tokens out before combat no longer leaves a dotted trail and "155 ft this turn" on the players' screens; when combat starts every path begins empty. check-map-play
- **The character wizard reads every choice a 2014 race gives:** a High Elf's cantrip from the wizard's list and its extra language are picked in the wizard (they showed as text only); a race's weapon and armor training (an Elf's longsword, shortsword, shortbow and longbow) is on the sheet. check-legacy-5e-books
- **A player rolls a background's traits, ideals, bonds and flaws** from the active handbook even when the GM has not shared it with the players: the background they can see names the tables (the Roll buttons said "No table called Sage Personality Trait"). check-legacy-5e-books
- **A token's picture sits on the map itself:** art cut out on a transparent ground (a generated creature) shows as it is, no longer on a dark disc that hid dark art.
- **A creature on the map and on the tracker stay one:** shown or hidden on the map, it is shown or hidden on the tracker too (it stayed hidden there); a creature given its own picture from the art library (a generated token for an adventure's monster) shows it on the tracker as on the map. The combat tracker first opens at the table's left edge, the map to its right. check-creature-token-sync
- **A 5E character built from a spec keeps every class skill chosen:** the builder read a class's skill list with its own looser reading ("Choose four from Acrobatics, ..." lost Acrobatics and counted two); it reads it as the character wizard does now (a Rogue's four, a Bard's any three). check-legacy-5e-books
- **Full screen (F11) in the GM's app**, as in a browser: the table with nothing round it; F11's quick slot, when filled, keeps the key.
- **A player rolls a table of a book shared with them by its name** (the character wizard's traits, ideals, bonds and flaws on a 2014 background's own tables, each roll in chat); a GM's book's tables stay the GM's. check-legacy-5e-books
- **A campaign's books follow the reader:** each active book's records are stamped with the reader that read them; when Maelstrom's reader changes (as it did to make 2014 subraces records), a campaign that made the book active before reads it again when it opens, so it gains what the new reader makes. check-legacy-5e-books
- **2014 starting kits in the character wizard (compared with FG's):** a Legacy class's starting equipment read from its own text in the book ("You start with the following equipment": each (a)/(b) line a choice, the rest given): what it always gives, then each choice as buttons (a mace or a warhammer; chain mail, leather or scale mail), an "any simple weapon" or a holy symbol picked from what the active books sell; a Legacy background's kit read from its equipment sentence (an Acolyte's book, 5 incense, vestments, common clothes, pouch, and a holy symbol to pick). Rolling starting gold instead gives neither, as before; buying from the coin as before. check-legacy-5e-books
- **2014 5E books in the character wizard, as FG reads them:** a race's subraces kept inside it (Hill and Mountain Dwarf) are made the book's own subrace records when it is read, so the wizard, the Races list and the builder find them; a 2014 race's trait text gives its languages (Common, Dwarvish), its skills (an Elf's Perception), its increases (a Human's +1 to each, a Half-Elf's two of choice) and its tool of choice; a Hill Dwarf's hit point a level; a class offers its own edition's subclasses, each once (a 2014 Cleric's Life Domain with Disciple of Life at level 1); a domain's spells only for that domain (no Animal Friendship for every Cleric); a feature's armour (Life Domain: heavy armor); a class skill the background then gives opens again; a language already spoken not offered again. The wizard's new Details: gender, age, height, weight, alignment, deity, and the background's personality traits, ideals, bonds and flaws, each rolled on its own table (to chat). check-legacy-5e-books
- **A natural 20 or 1 cheered only where it matters:** the die's flare and its fanfare (or trombone) on a game's tests (5E: attacks, saves, ability and skill checks, death saves, concentration, the party's group rolls) and a free d20; no longer on initiative or a table's roll. A game names its tests in its manifest (naturalTests); the others keep the old rule until their turn. check-naturals
- **FG's desktop options, side by side:** each person's Combat toasts (attacks, damage, saves, effects; 5 s) and Record toasts (added, deleted; 3 s), a Combat list along the top during a fight (the creatures to come in turn order, 6 to 12, the round's end marked), a Short effect summary on the tracker (first part, *, [T]), Use the Alt key (off for another program's Alt), Reopen my windows; the table's Fog of war (remember what was seen, or only what is in sight). check-options-fg
- **NPC actions in combat as FG plays them** (compared side by side, all 465 creatures of the 2014 Monster Manual through FG's own reader): a weapon's every damage (a dragon's bite: piercing plus fire, each resisted by its own type; a two-handed alternative not counted twice; damage written after "Hit: The target takes..."); a save asked for an action is remembered against it, so its damage lands halved ("half as much damage on a successful one") or not at all on those who saved, and its condition (frightened, knocked prone, grappled, poisoned... for its time) only on those who failed; flat damage and healing. Kraken tools: kraken_combat save source/power/half, power-damage, power-effect. check-npc-powers-fg
- **FG 5E characters come over whole:** a Fantasy Grounds 5E character file imported into a 5E campaign stays 5E (it was mapped to C&C): classes and subclass, scores and saves, skills, languages, proficiencies, feats, features, traits, spells (prepared), gear, coins and hit points; worked out again, its numbers equal FG's (three characters from a 2014 campaign compared, every score, save, skill, AC, initiative, passive Perception, slots and spell DC, and every weapon's to-hit and damage). A weapon is proficient by the character's own list ("Longswords", "Martial weapons") and by FG's tick on it. check-fg5e-character-import
- **FG's 5E store books read in full:** the 2014 PHB's feats (42) and subclasses (80), and the DMG's encounters, random encounters and story templates, came in as nothing (FG keeps them in reference sections the reader did not know); the PHB's, DMG's and Monster Manual's tables (90, 290, 1) now show in the Library and Random Tables. Packs made before read them too, with no new export. Counted against FG side by side.
- **No browser popups:** every question Maelstrom asks (delete this, close the table, ban a player, clear the walls, a token's name...) shows in Maelstrom's own window and look, never the browser's "127.0.0.1 says" box that froze the table; nothing in the games asks the browser for a permission. check-no-popups guards both.
- **5E level up through the wizard's choices:** a level up opens the level's choices: hit points rolled or fixed, the new features (now added to the sheet), a subclass at the level that asks for one (its features too), an Ability Score Improvement (+2 to one or +1 to two, 20 at most) or a General feat, a Fighting Style or Epic Boon feat where the level gives one, Expertise, and the new cantrips and spells the class's table gives at that level, from its own list up to its highest slot (leveled ones prepared); the host checks the choices against the books (kraken_level_up hp, subclass, asi, feat; the manifest's levelUpChoices). check-levelup-5e-fg
- **Spells beside FG's powers:** each spell on the 5E sheet shows its rows in words (cast, attack with the caster's bonus, save with the DC, damage, healing, effect, and how a higher slot or the caster's level scales them); a slot level chosen beside Cast upcasts it (the spell scaled, that slot spent; kraken_combat cast slot), also through a placed template. check-upcast-fg
- **The lists beside FG's:** a book's record dropped on its list is copied into the campaign; a text file dropped on NPCs, Races or Items is imported (stat blocks, races, items) and opened; a book's record reverts to its book's on the right-click (kraken_record_revert); each row shows the rules version it is written for (2014, 2024). check-lists-fg
- **Links on the 5E sheet:** the Notes tab's race, background and feats open their records; each feature and race trait opens its own text (from its class's or race's record, found by name, so characters made before have them too), the record a click away. The core links part takes `within` and `prefer`.
- **Currency weight and value:** Settings > Currency sets each coin's weight (counted in the load in place of the game's coins to the pound) and value in the first coin (the sheet's coins and the party parcel show their worth); kraken_table_options currencyInfo. check-currency-fg
- **The map beside FG's:** the mask's freehand brush (Mask tab: drag to reveal or hide along a stroke, its width set; kraken_mask width); waypoints while dragging a token (Space drops one, Backspace takes it off; the token goes through each, each leg stopped by walls, Undo takes back the whole drag; kraken_token_move via); a token's size past 4 from its menu (0.25 to 50 squares). check-map-fg-extras
- **Dice and chat beside FG's:** manual dice for the sheet's and the tracker's rolls too (checks, saves, initiative, attacks, death saves; the ruleset's own die for the rolls it declares, two with ADV or DIS; marked [MANUAL], or said when some dice were the host's), and as a queue: rolls asked together wait their turn, Roll for me lets the table roll one; dice by type (Settings: damage dice in their damage type's colours, a creature's in its type's); speech bubble time (as long as it takes to read, or 3 to 20 seconds); a player's text dropped on the dice tower whispers the GM; the GM double-clicks a member's ability on the party sheet for their check (Shift: save); a picture link in chat shows the picture, a sound the GM drops on the chat plays for the table, and a dice set dragged from the Dice window onto the chat becomes your dice. check-dice-chat-fg
- **Effects, the rest of FG's:** an effect lasts rounds, minutes, hours or days (counted in rounds, a minute 10); Apply makes it go after the one roll it counts on, the action (an attack and its damage), or a single use (the chat says it was used); on the tracker each effect is active, inactive (kept, counting for nothing) or skipped once (counting from the next turn), switched by its dot. The Effects window's own effects keep their units and Apply. `scripts/check-effects-fg.mjs`

- **NPCs on the tracker:** an action's words can be rolled in place (FG's clause rolls): "+4 to hit" or "Attack Roll: +14", "5 (1d6 + 2) slashing damage", "regains 10 (3d6) hit points", "DC 13 Constitution saving throw" (asked of the creature's targets). A condition a creature is immune to is left out of an effect put on it ([IMMUNE]). Remove on miss (Settings > Combat): the targets an attack missed come off the attacker's (with several targets, as FG, always, or never). The creature panel shows the initiative bonus and lets the GM set space and reach; the encounter window shows each creature's CR; an NPC's record has Speak as. `scripts/check-npc-tracker-fg.mjs`

- **5E sheet details:** AC's Dex by hand (as the armor says, none, all, max 2 or 3) and a second ability added; speed as base, heavy armor's -10 when Strength is under its requirement, misc and special movement; each skill's ability changeable; a weapon in the off hand (two-weapon fighting: no ability modifier to its damage, unless the Two-Weapon Fighting style); Hit Dice details (the ability added, a second, misc) and a multiclass character rolling the class's die chosen; push, drag or lift beside the load; coins of one's own (+ Coin). The agent's kraken_bookkeeping hitdie rolls one. `scripts/check-5e-sheet-details.mjs`

- **Module sets:** Modules > Activation has Sets: save what is active (and which books the players may read) under a name, and apply a set in any campaign of the same game: its books made active and shared as they were, the rest made inactive; a book of the set not on this computer is named. The agent's kraken_module_set does the same. `scripts/check-module-sets.mjs`

- **Holidays on calendar days:** the calendar marks holidays on their days and names them on the day's page; today's date says them ("Thursday, 25th December 2026 AD (Christmas Day), 08:00") and so does the date said in chat. The Gregorian calendar has its own (New Year's Day, Midsummer's Eve, All Hallows' Eve, Christmas Day, New Year's Eve); the GM adds their own on any day, a day or more long, kept with the campaign for that calendar. The agent's kraken_calendar holiday-add and holiday-remove do the same. `scripts/check-calendar-holidays.mjs`

- **Random encounters, Generate:** an encounter's window has Generate: a new encounter with every count rolled now (1d4+1, and $PC for the number of party members), a creature that comes to 0 left out, opened to run; the one it came from stays as it was. A book's random encounters are listed with its encounters, each with Generate (its creatures linked to the book's). $PC also works as a count added by hand and when an encounter is added to the tracker. The agent's kraken_encounter generate does the same. `scripts/check-encounter-generate.mjs`

- **Bastions (5E 2024):** with Settings > House rules > Bastions on, the party sheet has a Bastion tab: each character's bastion (its player names it and adds facilities, or drops a location in as one), the seven orders (Craft, Empower, Harvest, Maintain, Recruit, Research, Trade) dragged onto a facility or chosen on it, the same order again a turn more, and the turns left. The GM's Next turn writes the bastion log (each member's facilities and orders) and counts every order down; the GM clears an order, sets the turn count and clears the log. The agent's kraken_bastion does the same. `scripts/check-bastion.mjs`

- **Export a module (any game):** Modules > Export writes the campaign's own records into a module (a .kpack in the packs folder, under the game's folder or Any) that another campaign makes active: tick whole kinds (NPCs, items, story, encounters, parcels, tables, characters as pregenerated characters, races, classes...) or drop single records; give it a name, title, category and author; say whether the players may read it. Its encounters fight, its story reads and its tables roll in the other campaign, their links pointing into the module. A book converted from a module is never written over. The campaign's images and maps go in with their pictures (Map Studio's painted one, if any), walls, doors, windows, lights and grid, and open in the other campaign as the same map; an NPC's or item's picture still names the book or art it comes from. The agent's kraken_module_export does the same. `scripts/check-module-export.mjs`

- **Item import (5E):** the Items list has Import items: paste magic items as the books print them (the name, "Weapon (Any Melee Weapon), Rare (Requires Attunement)", the text), as many as you like at once, or a table of gear (its type, subtype, the column names, a row per item; cells split by | or tabs, as a table copied from a page or PDF) with each item's description. The armor table's "11 + Dex modifier (max 2)" becomes the AC and the Dex cap, "½ lb." a half pound, a name's ", +1" the bonus; imported weapons attack as the books' do. The agent's kraken_item_import does the same. `scripts/check-item-import.mjs`

- **Race import (5E):** the Races list has Import a race: paste a race's text (its name, its description, "<Race> Traits" and each trait) and it becomes a campaign race, with a subrace record for each subrace (2014's "High Elf", or a "<Subrace> Traits" header, "Drow Traits" too), the race's text linking them. 2024's Creature Type, Size and Speed lines and 2014's Size, Speed and Ability Score Increase fill the race's fields (the character builder takes the increases); a trait's options ("Forest Gnome.", "Cloud's Jaunt (Cloud Giant).") stay inside it. The agent's kraken_race_import does the same. `scripts/check-race-import.mjs`

- **Item Forge (5E):** the Items and Item Templates lists have the Item Forge: drop base items and templates on it (or pick them by name) and Forge makes new campaign items. A template is a magic item template, or any magic item or spell: Weapon, +1, +2, or +3 on a Longsword makes Longsword, +2 at its rarity (pick the bonus), Weapon of Warning makes Longsword of Warning, Flame Tongue on a Scimitar makes Scimitar [Flame Tongue] (as the books name theirs), Armor, +1 on Chain Mail makes AC 17 chain mail, a spell on a Spell Scroll makes Spell Scroll of Fireball at its level's rarity. Names, rarity, bonus, properties, damage, AC, attunement, cost and text combine; every base gets every template; templates alone make an item template. The agent's kraken_item_forge does the same. `scripts/check-item-forge.mjs`

- **NPCs from a pasted stat block:** the NPCs list has Import from a stat block (FG's Import NPC from text), for both the 2014 layout (Armor Class, STR DEX CON..., Challenge) and the 2024 one (AC and Initiative, the MOD SAVE table, CR with XP and PB): size, type, alignment, AC, HP, speed, abilities and saves, skills, immunities and resistances, senses, languages, CR and XP, and its traits, actions, bonus actions, reactions and legendary actions, ready to fight on the tracker. The agent's `kraken_npc_import` does the same. The SRD's Adult White Dragon had lost its Constitution; it is back.
- **GM tools beside FG's:** a random table's roll can also make a new story, parcel or encounter (Output on its roll bar; an encounter takes the NPCs the results link, counted); the Story list makes a story From a template, its `[Table]`, `[Table|column]`, `[1d6]` and `[2x]` rolled; and Settings exports the table's settings to a file and imports them into another campaign.
- **The party sheet beside FG's:** the parcel has an Identified box per item, Identify all and Sell (unassigned items at a percent of their cost, 50 by default, into the parcel's coins), and players see it as FG's Loot (an unidentified item by its unidentified name); Attack the party rolls d20 + bonus at each member's AC; each member can be given XP alone; members show their special defenses; the GM decides whether players see the members' details and what the party carries; and the tracker's Friends chip places the party by its formation.
- **Chat and dice beside FG's:** Up and Down bring back the lines you sent; Ctrl+Enter sends the GM's story (a player's action), Ctrl+Shift+Enter an emote, Alt+Enter out of character; players see "The GM is typing…"; 5E's modifier keys add +5 and -5 (they stack with +2 and -2); and words or a number dropped on a player's portrait are whispered to them.
- **The library beside FG's:** record lists filter by a spell's level and ritual, an NPC's CR, an item's rarity and attunement (whenever the records carry them); the GM makes groups of their own (+ Group, drop records on a group, show one, By group); every record has Send to chat; and a book has Back (to the page a link left) and Search the text, which reads every page and shows the words around each find.
- **Maps and tokens beside FG's:** double-click a token for its sheet (a character's) or its record (an NPC's, the GM's); a reach ring on hover; the GM renames a token from its menu; share a map with the players ticked (the others see none); drag Friends, Neutral or Foes from the tracker onto the map to place that side three across; and Draw's pointer switch makes an arrow, circle, square, cone or line everyone sees that fades after a few seconds.
- **More of FG's tracker:** advance 5, 10, 15 or 20 rounds at once; wounds (and a character's temporary hit points) typed in a row's detail; initiative swapped by dragging a row's ⇅ onto another; an NPC's recharge or per-day action marked [USED], a recharge rolling its d6 at the creature's turn; and players see an unidentified creature by its token's name on the tracker and in its turn notice (they saw the real name before).
- **The 5E combat tracker beside FG's:** a React box on each row (the GM's and its player's) that comes back at the start of the creature's turn; Hide all creatures / Show all creatures; Clear timed effects (those with rounds left); an effect added from a row can end on a short or long rest, a long rest, or when the creature is hurt, be for the GM only, or count only against the creature's targets; a character's row opens its sheet; a player's own initiative button reads d20.
- **Multiclass 5E characters:** the Main tab lists each class with its level, hit die and dice left; + takes a level more in that class, and another class can be taken from the campaign's classes. The level is the classes together, hit dice are kept per class, casters' slots come from their levels together (half casters' halved, rounded up), each casting class has its own DC and attack, and a multiclass warlock's Pact Magic is its own row of slots that a short rest gives back.
- **More of the 5E sheet:** half proficiency in a skill (Jack of All Trades) and a misc bonus each; feats, features, race traits, languages and proficiencies written by hand, one a line; and on the Combat tab the critical range (a Champion's 19) and extra critical dice (Brutal Critical), melee and ranged, which attacks and damage now use.
- **Spells and class resources on the 5E sheet:** spells by level with a Prepared box each and the count prepared, slot maximums by hand (a feat's or an item's extra slots kept beside the class's), Pact Magic named, and class resources (Rage, Ki, Channel Divinity, anything): uses ticked off, how many, and whether a short or a long rest gives them back, which rests now do.
- **Attunement on the 5E sheet:** an item that requires attunement has an Attuned box; the Inventory tab counts the attuned items against the slots allowed (the house rule: 3, 4, 5, 2 or the proficiency bonus, plus the class's and others), red when over. Items show their weight.
- **The 5E sheet, closer to the table:** a Roll button for initiative (on the combat tracker it sets the character's place), Misc boxes for AC and initiative, the hit point maximum by hand, Inspiration as a count (the house rule says how many: 1, 2, 3 or 5; the chat says when it is gained or spent), death saves ticked by hand, a Hit dice box with the die, how many are left and Roll one, and the Notes tab's deity, size, gender, age, height, weight, senses, special defenses, personality traits, ideals, bonds, flaws and appearance.
- **Party vision, and your own table habits:** with the GM's Party vision and movement, every player sees what all the characters' tokens see and may move any of them. Each person chooses whether the map centres on their token at their turn (or centres and selects it), damage and healing floating over tokens, and speech bubbles over tokens. The GM places a decal picture in the middle, covering the table or as large as fits, and shows every character along the top or only those whose players are there.
- **Tokens as the GM wants them:** Settings > Tokens and measuring has your own view of health on tokens, effects on tokens for you, on creatures and on characters (icons, one mark with the count, either on hover, or off: players are then not sent them), token size (80% or whole squares), the mark on the token whose turn it is (a glow, a turning ring, nothing) and facing arrows. The agent sets them with `kraken_table_options`.
- **5E characters made in Maelstrom show their class on the party sheet** (it was empty): a game can now say its characters keep classes in more than one place.
- **The chat as the GM wants it:** Settings > Dice and the dice tower has dice in the chat only (no 3D dice), the GM's own rolls kept from players, how much players see of the GM's creatures' attacks and saves (always, with an ally, between allies, never: players then see the roll without its result; a hidden creature's never), whether the GM sees players' whispers to each other (now off by default), and the GM speaking as the creature whose turn it is. Each person can have a chime on a whisper and can type in their own dice: a tray or chat roll asks for the faces, marked [MANUAL]. The agent sets them with `kraken_table_options` and `kraken_dice_settings`.
- **What players see in a fight, as the GM chooses:** Settings > Combat now has who players see the turn order of (everyone, allies only, none), how much of allies' and enemies' health their tracker shows (hit points, status, nothing), wound categories (simple or detailed: Light, Moderate, Heavy, Critical), health colours (gradient or tiered), the effects on the turn notice (all, conditions, none: the GM's line with every effect, the players' without the GM's own), and skipping hidden creatures' turns.
- **House rules for each game, starting with 5E's:** Settings has a House rules section drawn from the game's own list (the agent's `kraken_table_options rules`). D&D 5E has Fantasy Grounds' ten, with its defaults: the rules version (2014 or 2024: exhaustion and a long rest's hit dice follow it), automatic death saves, fixed NPC damage, a ranged attack next to an enemy at disadvantage, massive damage and system shock, exhaustion's modifier per level, on spell save DCs and after being healed from dying, fast or slow healing, and reliable skill rolls.
- **5E attacks take advantage and disadvantage from everything:** ADVATK, DISATK, GRANTADVATK and GRANTDISATK effects (Faerie Fire, heavy encumbrance), the conditions (blinded, frightened, invisible, poisoned, prone at reach or range, restrained, paralyzed, stunned, unconscious); both cancel out.
## 0.1.0-beta.2: Their books and maps, whole

Fantasy Grounds and Foundry content comes in as it was made: FG maps line up and keep their lighting, terrain, pins, encounters, switches and distances; Foundry map sets open whole with their music; module sounds join your library; fog of war is drawn on the GPU; AD&D 2E's sheet matches its FG ruleset control by control; and a guide shows an agent how to bring any game or content to Maelstrom. Played end to end with Ghosts of Saltmarsh and the 2E Keep on the Borderlands.

- **FG maps' own switches:** a map saved with Token Movement Lock opens with players' moves waiting for the GM; one with player drawing off refuses players' drawings (their pen greys out); a new Scene settings switch, **Players may draw on the map** (the agent's `kraken_scene_settings playerDrawing`), turns it on or off for any map; a map saved with its vision preview opens in the GM's player preview. FG's text with lighting on goes dark with the map; a picture layer that ignores lights (a roof, a sign) is never dimmed.
- **Fog of war on the GPU:** the players' fog (in sight clear, explored dimmed, unseen black, soft edges) is drawn by one shader on WebGPU or WebGL2 (a LAN address uses WebGL2), the old drawing when neither is there or the GPU is lost; the GM's player preview and a popped-out map window too.
- **FG maps' distance per square:** a map's own distance (10 ft for most older modules' dungeons, 50 or 500 ft on region maps) sets the grid's distance when the record gives no scale.
- **FG's map lighting comes in:** a map with FG's lighting on opens dark (its lights and the characters' darkvision show it); FG's ambient light sets how dark the map is from its colour (sunlight near day, dusk, moonlight about half, black none) and tints it; an ambient mask lights only its area (a cave mouth in sunlight, the cave dark), and players see by it there. The GM's darkness setting still overrides it. Saltmarsh's 33 lit maps play dark as in FG.
- **Newer FG modules' maps line up (played through Ghosts of Saltmarsh):** a module whose map picture FG places from its top left (most newer FGU modules) had every wall, pin and encounter token a picture's width off the map; walls, lights, masks, pins, tiles, text, encounters and the book's map links now read FG's place for the picture, and maps opened before are put right when opened again (their doors' states and the GM's own changes kept). An encounter whose creatures are linked with no book (`npc.lizardfolk`, FG's own module) finds them; a map link marked `@*` opens the book's own map; the tracker places a character's token already on the map instead of making a second; a map opened by name opens its window even where the GM had closed it.
- **FG maps read whole (found playing Ghosts of Saltmarsh as a pack):** a map's pins open what they point at (a story entry in its window with its text, another map in the image window, an encounter onto the tracker) and are named for it when FG gave them no name; FG's terrain walls (trees, rocks) are limited walls you see into but not through, never doors; a map with FG's grid on and no size written gets FG's 50-pixel grid (it had none); a picture a record names by another path or spelling (`campaign/images/Sea-Hag.webp` for the book's `images/Sea Hag.webp`) is found; a book's story entry shows its text.
- **A guide to bringing anything to Maelstrom:** `docs/adapting-content.md` (for agents and the people directing them) covers dice packs and their particle effects, dice towers, GM icons, decals, wallpapers, sounds, books as packs (from FG modules or PDFs), Foundry map sets and Universal VTT maps, and a new game's ruleset from its core rulebook. The pack format, the content skill, AGENT.md, the design record and the wiki (maps, sound, books) say what changed.
- **A module's sounds join your sound library for good:** made active, a book or pack (an FG module, a Maelstrom pack) puts its music in Music and its other sounds in Effects (a loop's in Ambience), in a folder named for it; a Foundry map bundle its playlists in Music, its scenes' ambient sounds in Ambience and any other sound in Effects. They stay when the book is put away; the same file is never added twice.
- **Foundry map sets, the whole set at once, with their music:** Open map takes several bundles (.zip) at once, or the agent a folder of them (a purchased set's floors): one adventure of them all, each floor to switch to, kept with the campaign. A bundle's playlists (Foundry's music) go into the sound library (Music, a folder per playlist). Proven with a purchased three-floor set (Adventure Bundler, Foundry 11): every wall, door and light as Foundry has them.
- **The YouTube channel and the website, everywhere:** the start screen has YouTube (@MaelstromVTT) and Website (maelstromvtt.com) beside Discord; the website, the wiki's top bar and the README link the channel.
- **Cards on the character sheet, undocked anywhere:** with cards turned on (Settings, off unless you want them), every character sheet has a Cards tab with that character's hand; Undock lifts it into a window of its own (put it anywhere on the table, or out of the app with its pop-out), Dock puts it back on the tab. The cards roll as the sheet does.
- **The quick slots dock where you like:** the grip's right-click menu docks the bar along the bottom or the top, or upright on the left or right; locks it where it is (no drag); and stands it upright or flat when it is loose. The agent's kraken_quickslots does the same (dock, locked, upright).
- **Play-tested with the GM's own 2E books (B2, the Players Handbook), and fixed:** the tracker's header acts for the character a player speaks as (a player with two characters rolled the other one's surprise); a proficiency with no ability says "no check" instead of offering a die that cannot roll; the 2E ability rows' layout with Temp and the score on its die, with column heads. `npm run playtest-2e` plays it again (screenshots of each step).
- **AD&D 2E: features and quick notes:** the Notes tab lists each feature from the books on its own row (the race's traits, each class's features up to its level, new ones as the character levels; hover for the book's words), and the Combat tab has a Quick notes box for the fight.
- **AD&D 2E: temporary and lasting changes to abilities and saves:** each ability has its score as rolled, a Temp beside it, and (Notes, Ability and save details) a lasting adjustment and a score set outright (gauntlets of ogre power); its check button shows the score now. Each save has a Temp bonus and a number set outright.
- **AD&D 2E: the THAC0 matrix and SURPRISE effects:** the Combat tab shows the d20 roll that hits each Armor Class from -10 to 10; SURPRISE effects on a character add to its surprise roll.
- **AD&D 2E: memorizing spells:** each known spell has its Memorized count on the Spells tab; once a character memorizes, Cast uses a memorized copy (and refuses when none is left), each spell shows how many are cast today, and a long rest gives them back.
- **Spell initiative:** a spell with a casting time in its book (AD&D 2E's) has an initiative button beside Cast: d10 + its casting time onto the tracker, and the caster is Casting it until its turn; hit before then, the spell is lost (said in chat). Any effect marked (C) ends when its creature takes damage.
- **A sheet's race, classes and kit as links:** on AD&D 2E's Notes tab, Abilities links each to its book's record (a click opens it, a drag carries it); any game can use the same links.
- **AD&D 2E weapon proficiencies as rows:** each with its own Hit and Dmg adjustments (a kit's, a training's) on every weapon it covers, the weapons it covers named beside it, and a specialized one marked.
- **AD&D 2E: THAC0 rolls:** a click on THAC0 at the top of the sheet makes a plain attack roll (d20, no weapon's modifiers) at each target.
- **The tracker's initiative, more of it:** Roll PC init and Clear init beside Roll NPC init, and a third initiative option in Settings: one plain roll a side (the party and their friends, then their foes; a tie goes to the party). Which way initiative runs (2E lowest first) now comes from each game's own rules.
- **AD&D 2E proficiencies, each with its own numbers:** every row has its ability (the book's, changeable) and your own misc modifier, and shows its target (the score, the book's modifier and misc) beside its die.
- **AD&D 2E initiative, as the rules have it:** a player rolls once a round (Shift-click to roll again, and the table is told; the GM any time); INIT effects add to it; a creature rolls with its slowest weapon's speed factor; the weapon a character rolled with is said when its turn starts.
- **The combat tracker's header: your own creature's buttons:** a game can put buttons there for your character (the GM's: whoever's turn it is). AD&D 2E: Surprise, Initiative and Delay (on your turn).
- **Export a character from its card's right-click:** in the Characters window, right-click a character (yours; the GM's, any) for Export as a Maelstrom file or as XML.
- **AD&D 2E: more rolls on the sheet:** Initiative has its own d10 (without a weapon), a Surprise box (3 + misc) rolls d10 + the Dexterity reaction adjustment (surprised at or under), and the ability tables' numbers roll: Open Doors (a locked door too), Bend Bars, System Shock, Resurrection Survival, Learn Spell and Spell Failure.
- **AD&D 2E: initiative with a weapon:** each weapon on the Combat tab has an INIT button showing its speed factor; a click rolls the character's initiative with it (d10 + the speed factor, the lowest first) onto the tracker, naming the weapon in chat ([MOD: Long sword]).
- **AD&D 2E's nonweapon proficiencies roll from the sheet:** each proficiency on the Skills tab has its die: an ability check (d20 at or under the score) with the proficiency's modifier, both from its record in the active books (Survival: Intelligence -1), and the row shows what it rolls under (Survival [2] INT 9), worked out as the scores change; the sheet's Mod adds too. Typed ones roll when a book has them. The agent rolls one too (kind proficiency).
- **Every room names its map, and opens it on itself:** an adventure page's map link opens the map zoomed to that room: on the page's own pin (the map's key for it), else where its encounter's creatures stand, else on its whole lair. Pages with no map link get one: the map their pin is on (the battle map when a page is pinned on several), else their encounter's, else their lair's. Every adventure on the shelf: 3,207 of 4,898 pages name a map, 3,199 open it on the spot. The book's own map links open there too.
- **Fixed: an adventure's encounter stood its creatures in the wrong place:** running an FG book's encounter on its map put the creatures mirrored top to bottom (FG keeps an encounter's spots from the picture's centre with y down); they now stand in their room.
- **Stop all sounds stops everything:** the Sound window's Stop all sounds (now on every tab) stops ambience loops and music as well as sound effects; before, a book's mood loop kept playing. A book's sound link that is playing shows a stop square, and its tooltip says a click stops it.
- **The character wizards in the table's colours:** the bright parchment page is gone; every ruleset's character wizard now uses the table's dark panels and the GM's theme colour, with its page art redrawn as ink on nothing (the paper made transparent) in the theme's colour, like gold leaf on the dark page; every page of the 2E, 3.5E and C&C wizards. The ability boxes keep their width when empty, and an 18 shows its exceptional Strength in full (18/76, before cut off).
- **Settings' buttons open in front, and close on a second click:** Dice, Background Decal, Desktop Wallpaper, GM Icon, Dice Tower, Critical Hits & Fumbles and Death Markers come up in front of Settings (and of every other window); the same button again closes the window, or brings it to the front first if another window covers it, as the sidebar's buttons do.
- **AD&D 2E says DM:** a ruleset names the one who runs the game (its manifest's `gm`), and the interface uses that word everywhere it speaks of them: in an AD&D 2E campaign the Modules window, chat, dice tower, notes, party, calendar, map editor tips, messages from the table and the rest say DM. Other games still say GM.
- **Fixed: 2E's Complete handbooks were marked GM only.** Packs that hold FG story entries were taken for adventures. A book is now an adventure only when the shelf files it as one (its pack's kind, or its category and title), so the Complete handbooks start open to the players and the DMG and Monstrous Manual are DM's books the DM may share.
- **Fixed: an image's size in a page you changed.** Bigger and smaller now resize the picture itself (10% to 200% of its full size, never wider than the page), not just the caption bar.
- **Books you can change, page by page (the GM's):** every book page has a lock at the top right. Unlocked, the page is yours to change: an **Add here** bar under every block adds a block of text, two columns of text, a header, an image, text with an image on its right or on its left, or a links block (anything dragged in: a handout, a creature, an encounter, another page, a sound from the Sound window, which plays on a click). Each block can be deleted or moved up and down, an image made bigger or smaller (10% to 100%), given a picture of the book (dropped on it or picked) and a caption; the page's title and words are typed in place, links dropped into the words too. Changes are kept with the campaign (the book's own file is never touched), every seat that reads the book reads the changed page, and **Back to the book's own page** puts it back. New icons for the blocks. The agent's `kraken_books` page-set and page-revert do the same.
- **A book's contents you can change (the GM's):** a lock above the contents unlocks them. Chapters, sections and pages are renamed in place (a page's title follows), moved with arrows or a page dragged onto another page or a section, added (a new page opens empty, ready to be written on) and taken out; **Back to the book's own contents** puts them back. Kept with the campaign, read by every seat. The agent's `kraken_books` contents-set and contents-revert do the same.
- **Books read as FG's reference manual:** a section's pages scroll as one, a bar between pages, and the contents mark the page you are reading as you scroll. Each page has its link (the green mark beside its title): drag it to a quick slot, a note, the story or a map. The page turners step page by page.

- **Fixed, a picture of the window anchor opening on the table:** dragging a window's anchor (the mark at the top left of its title bar) carried the anchor's picture too, so letting go over the table made a map of the Maelstrom mark and opened it. A drag now carries only the link, and the table never opens a dropped link as a map.

- **Every window is a link:** Cards, Notes, the party sheet, the combat tracker, Dice and every other window now has the anchor at the top left of its title bar (a record's window already had it). Drag it to a quick slot (or a note) and a click opens that window again. The agent's `kraken_quickslots` takes a window link.
- **Notes: Private or Public, at the top.** The Notes window has a Private / Public switch for the notes you make next (kept with your account), and each note has its own at the top; the list says which each is.
- **Backpacks carry what is in them:** an item put in a container (dragged onto it, or the new **Put in…** beside it) is dropped with the container and picked up with it again, from the sheet's Drop and Pick up or the Carried list. For any game whose items go in containers.
- **Spells by school and class:** the Spells list has School and Class filters. A player sees only the spells their own characters' classes cast; a character that casts none sees none, and is told so. Each game says in its rules (its manifest) how its spells name their casters and where its characters keep their classes, so the list and the roster read any game formatted for Maelstrom.
- **Races, never Species:** every list, wizard tab, sheet label and box says Race (the SRD's own text is left as written).
- **Fixed:** a dropdown's open list (the sheet's Carried / Equipped) was white with pale words; it is dark and readable. A book's or story's page turners stay at the bottom of the window instead of jumping with each page's length. Character Selection opened over the sidebar's buttons on screens under about 1800 px; a window's first opening now stays left of the sidebar. A player who held a character could be shown Character Selection on joining anyway. A player's settings went back and forth to the host twice a second; they now go only when one changes. The roster showed no class for 5E, 3.5E and 2E characters.

## 0.1.0-beta.1: The beta

Maelstrom VTT leaves alpha. This release is a full audit of the table (93 problems found and fixed, from backups and saving to what players can see, combat rules and Map Studio), a library you can find your way around (Modules as icons, then covers by series), a Folders button that adds new material while players stay connected, and a documented book format (.kpack) that people and AI agents can convert books into.

- **Map Studio's Select & move picks walls, doors and lights:** it only picked art, so on a map with no art nothing could be selected. Now a wall or door's line picks the whole wall, one of its points picks that point, and a light picks the light; drag to move, Delete to remove, Escape to let go. Art works as before.
- **Fixed, Map Studio's grid snap:** Use Grid Snap (at the top) and Walls & doors' Grid snap were two switches, so unticking the top one left walls snapping. They are one switch now, kept with the map: untick either and walls, doors and art land where you click until you tick it again. Drawing the grid no longer turns snapping back on once you have chosen.
- **Fixed, a quick slot's right-click menu:** on the docked bar it opened inside the bar, hidden, and gave the bar scrollbars, so Clear this slot (and Rename) mostly could not be reached. The menu now opens in front of everything, where you right-click.
- **Map Studio's grid, fixed and complete:** pressing Draw the grid turned drawing off (it was already on), so a drag drew nothing; it now only turns drawing on. The grid is drawn over the map in its own tint and alpha, a line you can see at any zoom (it was a faint pale line, easy to miss on a big map). Grid & map size has the map editor's grid tools: the eye, Width × Height with the link, Tint, Alpha (0 to 255), Line, Distance a square, Suffix and a nudge cross. A drag uses exactly the square you drew (it used to guess the picture's lines, and could pick the wrong ones). The table's map and Map Studio share one grid: saved from Map Studio, the map has it (size, height, offset, tint, alpha, line, measure); opened in Map Studio, the map's grid as set at the table. `kraken_map_studio` grid takes sizeY, linked, color, alpha, show, style and units.
- **Width × Height, unlinked:** the Grid tab's cell has a width and a height, linked (square) by default. Unlinked, each cell is as wide and as tall as the picture's printed squares, for scans that are a little stretched: the draw tool takes the box you drag as the cell, and tokens snap, distances count (every diagonal rule), the mask's cells, spell areas' squares and a big creature's squares all follow it, for the GM and the players. Lights, sight and a spell's reach stay round, at the width's scale. Map Studio's grid is square, so saving a moved grid from it links the cells again. The agent's `kraken_scene_settings` takes grid.sizeY, and grid.square with linked false.

- **Fixed:** deleting a campaign that had maps of its own (in Documents/Kraken VTT/Campaigns) was refused with "Only Maelstrom's own folders go to the recycle bin"; its maps' folder now goes to the recycle bin with it.
- **Draw the grid over a map's printed squares:** unlock a map, open the editor's Grid tab, pick the draw tool (⌖), and drag from one corner of a square in the picture to the opposite corner: the grid takes that square's size and lines up with it, shown as you drag. The Grid tab is laid out anew: an eye to hide or show the grid, Tint and Alpha (0 to 255; at 0 the grid is invisible and still places tokens and measures), the square's size, Distance a square and its suffix, a cross of arrows to nudge it, and Diagonals for this map (a straight line is the raw distance). The agent's `kraken_scene_settings` grid.square does the same from a box.
- **Map Studio's Grid & map size:** a drag over one square sets the grid at once (the button no longer has to be pressed first), and a second drag redoes it.
- **Modules, filed:** books and packs are now in seven kinds, each with its icon (Rulesets, Adventures, Settings, Maps & Tiles, Tokens & Art, Tables & Tools, Other), then their series or line (Core Rules, Handbooks, B series, Against the Slave Lords...), then the books, with an adventure pack's parts folded under it. Every pack with a picture shows one (a pack with no cover uses its picture most like a cover, made small). The same in Books.
- **Folders (the GM's):** a new folder button along the top opens Maelstrom's folders (books and modules, sounds, this campaign's maps, dice, dice towers, GM icons, decals, wallpapers) with what each holds. Drop files on one to add them; **Refresh** reads everything again while the table keeps running, so new material arrives without a restart and no player is disconnected. The agent's `kraken_folders` does the same.
- **The .kpack format, version 3:** a pack now says where it is filed (`kind`, `group`, `order`, `parent`), carries its own `thumbnail`, and counts what it holds per sidebar list (`contents`). Packs live in a folder per game (Packs/AD&D 2E, Packs/Any...). The format is documented for people and AI agents in `docs/kpack-format.md`, with `npm run kpack:make` (a folder of manifest, records and pictures into a checked pack) and `npm run kpack:check`. Packs in format 2 still read as before.
- **Assets by kind:** Assets shows everything an active book, ruleset or art pack supplies, filed by how the book uses it: Maps, Images, Handouts, Portraits, Tokens, Covers, Music, Sounds and Video (only the kinds a book has, with counts), or by folder as the book keeps them. Sounds, music and video play in the preview for the GM; a map or picture can be made a map, shared or set as the background.
- **Lists by type, with filters:** Items by type (Weapons, Armor & Shields, Magic Items, Potions & Oils, Treasure...), NPCs by creature type, Spells by level and Images by kind, each with a Type filter, a Book filter and By type / By book.
- **Players see the records of a shared book** (its classes, species, skills, spells, equipment), so they can make characters from it; the records go away again when the book is unshared.
- **The party token:** name your party on the party sheet and choose its token: 14 new pictures in the Party folder (banners and flags, fantasy groups, a caravan, horror investigators and monster hunters, a sci-fi crew, squad and insignia, a compass marker), or any token. Drag it onto a big map, a city or a region, to mark where the party is. There is one a map, sized so it shows, and dropping it again moves it there. The agent's `kraken_party_edit` sets its name and token.
- **Who holds a character, the GM's say:** right-click a character's portrait (or its card) to **Give** it to a player at the table (its tokens become theirs: Brenda plays Steve's character tonight, and next week it goes back to Steve), **Release** it (players may open it to look it over, then **Take** it: the pregens for a player whose character died), or **Keep** it as the GM's. Players now take only what the GM has released; characters the GM made are the GM's until released. The agent's `kraken_characters` give, release and keep do the same.
- **Your settings follow your account:** the UI scale, window places, the sidebar, the chat's size, the map's toolbar and every other setting on your screen are kept by the GM's app with your account and come back wherever you sit down, the app or any browser. Signing in and the tables a browser joined stay with that device.
- **The party stash for the agent:** `kraken_party_stash` lists the stash, puts a character's item in and takes one out.
- **Party from who's here takes the GM's characters too:** a character you made and run (no player holds it) now joins the party with the players' characters.
- **Size a token with the wheel:** Ctrl+wheel over a token makes it bigger or smaller, about a tenth a notch (the GM's). Tokens may now be from a quarter square up to 50 squares.
- **Fantasy Grounds maps line up with their art:** FG's grid offset is now read from the picture's top-left corner, as FG does (it was read from the centre, which shifted the grid off the artist's lines), and a square measures what FG says (10 ft on Orlane, not 5). A map opened before is put right the next time it is opened, unless you moved its grid yourself; your grid settings (opacity, colour, style, offset, size) stay with each map.
- **Every map pin comes through:** older modules (A4, B3...) keep their map pins in a list that only ever brought its last pin; all of them now come, placed and named after the entry each opens. Pins drop FG's sort codes ("000.002.31 21. Cave of the Bats" reads "21. Cave of the Bats") and an older map's pins are sized to the picture. Maps opened before gain the pins they lacked. Weather effects keep every shape of their mask. Text and pins may be as small as a twentieth of a square.
- **Fixed:** books whose contents FG wraps in one category (B3, A4) showed no pages; they open now, from the module and from a pack.
- **Your own portrait:** the portrait and token picker has **From my computer…**: a player picks a picture (PNG, WebP, JPEG, GIF) or a WebM video portrait of their own; the host keeps it with the campaign (player-art, by player) and everyone at the table sees it. The picker is now a dialog over everything, moved by its handle (or the arrow keys).
- **Whisper from a portrait:** right-click a character's portrait along the top and choose Whisper: the chat starts `/w Name` for you. Only the two of you and the GM read it. Players get the menu too (on other players' portraits).
- **The party stash, for trading:** drag an item from your character's inventory onto the party sheet's stash (Inventory tab) to put it in; another player drags it onto their inventory (or presses Take) to have it. Chat says who put and took what.
- **Local AI for the DM Assistant:** the provider "Local AI (Ollama, LM Studio...)" takes the address of the computer running it (127.0.0.1:11434, or IP:port on your network) and needs no key; its models are listed from the server.
- **An NPC's picture:** click it to see it full size; right-click to share it with the players (all of them, or one).
- **Fixed, the character wizard:** it no longer rolls gender, age, height and weight on its own when you reach the last page (each has its die, and Roll All Details); and a character who bought no gear starts with none, instead of a free class kit while keeping all the gold (2E and 3.5E).
- **Fixed:** the chat's export and pop-out buttons overlapped; the Notes box on the 2E, 3.5E and 5E sheets is tall enough to write in.
- **Twelve quick slots on F1–F12** (a key whose slot is empty is left to the browser).
- **The GM's tools along the top** now include the Session Log and Effects (a player keeps Effects when the GM lets players put effects on). Message is now **MotD**.
- **Fixed:** the map toolbar's Share shares the map you are looking at (an image open in the image window is put on the table first). No screen, message or folder guide names Fantasy Grounds, and its modules folder is no longer put on the shelf by itself (packs only).

- **Fixed, campaigns and backups:** restoring the oldest of ten backups threw that backup away and kept the current campaign; an old backup could come back with newer character sheets; a restore left Map Studio's newer painted map in place (backups now keep the painted pictures). A campaign's own maps go with it when it is renamed, duplicated or exported. A Map Studio tab left open from another campaign can no longer save into the one being played. "Campaign saved" now appears only when it is on the disk; a failed save says so, and leaving or quitting keeps a recovery copy. A damaged players' accounts file is kept and never overwritten by the next account. Two map pictures with nearly the same name (Keep.png and Keep.webp) no longer share walls and paint.
- **Fixed, play:** an hour across New Year's midnight ate one day's rations, not up to sixty, and setting the date by hand eats nothing. A trap's save written "dex" in Map Studio now uses the 5E character's Dexterity save bonus.
- **Fixed, the table stays up and says what went wrong:** a malformed message from a browser can no longer stop the host. Refusals and failures from the host ("could not be saved", "nobody called Bob") now show over the desktop and stay in the chat; /save with no map open says it saved. Only one copy of the app can host a campaign at a time.
- **Fixed, what players see:** a player whose token is hidden or removed no longer sees the whole map; a token parked beside the map's picture sees nothing through its walls; an unshared map's picture, a hidden creature's death marker and the GM's list of active books are no longer sent to players; a character cannot be named "GM" to read the GM's whispers. Unidentified names are hidden as whole words only.
- **Fixed, sheets and tracker:** a field you only clicked into no longer writes its old number back over damage applied meanwhile; "1,200" saves as 1200; the tracker's HP, AC and Bonus boxes send when you leave them (clearing HP no longer kills the creature). A damage card's ×½ on a creature the roll killed no longer heals it back. Healing from a spell stops a dying 3.5E or 2E creature bleeding; 5E spell attacks count Bless and Bane; 3.5E sheet saves honour natural 1 and 20; Act now never gives a second turn in a tied round; an Armor Class of 0 counts.
- **Fixed, Map Studio saves:** doors keep their state (locked, open, found, double doors together), lights and weather keep what the table set, terrain and pit walls arrive switched on, the grid lined up in Map Studio reaches the table, removing the last painted object shows the map's own picture again, and a revealed trap stays revealed.
- **Fixed, more:** party loot and XP never come to more (or less) than the parcel; a quest is marked paid only once paid; a potion is spent only once its target is found. Repeat off stops a shuffled or one-track folder; leaving a table stops its music. Your own whispers survive a reload; language lines keep their language after a restart. Starforged legacy rewards follow the book. Gregorian dates have the right weekday. Trap saves use the game's own save in Castles & Crusades and off the tracker. Foundry adventures show the right picture when two share a file name.

- **Castles & Crusades' character sheet joins the others**: the attributes with their check and prime, the saving throws in a column beside them (click one to roll against the CL), and Armor Class, hit points, initiative, melee, ranged and move under them. The CL now sits in the line with level and experience and applies to every check, save and ability roll. Everything the sheet did before it still does: Class & Level, weapons you can drag onto a creature, the carried / worn switch, languages, spells.
- **Music in step for everyone:** a player who joins or reloads mid-song hears it from the same moment as the table, not from the start. A music folder can play in order or shuffled, and start again or stop after its last track (Sound window > Music, beside Next). A folder's tracks now cross-fade into one another instead of stopping between songs. Fixed: a playlist only moved on to its next track while the GM had the Sound window open; it now plays on with the window closed.
- **Touch screens:** on a tablet or a touch laptop, drag the map with one finger and pinch with two to zoom about your fingers (a finger on a token joins the pinch rather than dragging it). On a touch screen the map's tools, window buttons, token menu, sidebar and quick slots are big enough to tap (44 px).
- **Fixed for players at the default 90% UI scale:** pointing on the map landed off towards its top-left (the ruler started away from where you pressed, tokens dropped short), and the map behind every window filled only 90% of the table. A ruler's waypoint (a left click while right-dragging) is no longer lost on a quick click.
- **A token's sight in its menu** (the GM's): Gives sight (off for a mount or a statue a player moves: it shows its owner nothing) and Sight angle, a cone centred on the way the token faces.
- **Open Universal VTT maps** (.dd2vtt from Dungeondraft, .df2vtt from DungeonFog, .uvtt): Open map, a drop on the table or the agent's kraken_open_adventure makes one scene with the file's picture, grid, walls, doors and lights, ready to play.
- **Inventory lists have column heads** (Status, #, Item) in every game that keeps a carried state and a count, lined up over their columns.
- **Damage and Heal under hit points** (D&D 5E, 3.5E, AD&D 2E, Basic Fantasy, Castles & Crusades): type an amount and press Damage (temporary hit points go first) or Heal.
- **Traveller's character sheet on the same pattern**: the characteristics with their DMs, and beside them how much of Endurance, Strength and Dexterity is left with a health bar (red when unconscious or dead), armour and initiative; allies, contacts, rivals and enemies are on the front now. The careers line names each assignment ("Agent (Law Enforcement) 1"), and rank titles are no longer lost when a character is edited. Every number you can click to roll now has a small die in its corner.
- **D&D 5E's character sheet too** (and Descending Darkness's): the six saving throws in their own column beside the abilities, with their proficiency, and Armor Class, hit points, initiative, speed, passive Perception and Inspiration under them.
- **D&D 3.5E's character sheet laid out the same way**: the saving throws in a column beside the abilities, Armor Class and hit points under them, and initiative, melee and ranged attack, speed and size in a row, all without scrolling. Melee and ranged attack bonuses are new on the sheet.
- **An easier character sheet, AD&D 2E first**: each ability shows its table's values in small boxes beside the score (Hit, Dmg, Allow, Doors, Bars...) in place of a sentence; the saving throws sit in a column beside the abilities, with Armor Class, hit points, initiative and movement under them, so the whole Main tab fits without scrolling. The ability checks are a die you click. Every game's sheet gains a health bar under its hit points, easier-to-read tabs and a wider window.
- **Fantasy Grounds store books become packs too**: a book FG keeps encrypted (its store books, such as the AD&D 2E Player's Handbook, Dungeon Master Guide and Monstrous Manual) is read from FG while FG has it loaded, through the Kraken Agent Bridge: every page, record, table and link with its formatting, and its pictures captured from FG. One pack per book (`scripts/fg-bridge-export`).
- **AD&D 2E books keep all their spells, gear, skills and story**: records a 2E book keeps by category (armor, weapons, gear...) were lost, all but the last category.

- **Read aloud in a window**: the bubble's window button opens a Read aloud window, listing this session's read-alouds newest first. Move it, tuck it away or pop it out to another screen like any window; while it is open, read-alouds go there instead of a bubble.
- **Read-aloud bubbles close with an ×** on their frame, and **Read aloud on screen** (Settings > You at the table) keeps them to the chat for anyone who prefers that. That setting and **Whose turn it is** are now kept with each person's other settings (before, they could switch themselves back on).
- **Write your own adventure pages**: a story entry's pages can now be text, two columns, a heading, a picture alone or on the left or right of text, or a separator (scrollwork, knot, double rule, stars). Each page has a frame (parchment, read-aloud boxes, sidebar, note, warning, stone, gilded) and any background colour; read-aloud frames send their words to chat and over the map. Books' own framed boxes are drawn in their frames too.
- **Windows have frames in the table's theme**: a dark band edged in the theme's colour with a flourish in each corner, a patterned interior apart from the wallpaper, and the panels inside ruled in gold. The chat has it too; the map and Map Studio stay edge to edge.
- **UI scale in Settings** (You at the table): make everything on your screen smaller to fit more on it, or bigger, from 50% to 200% (90% until you choose). In the GM app it zooms every window, popped-out ones and Map Studio too; each screen keeps its own. `/scaleui` does the same.
- **Story entries step on with arrows**: the window an adventure's story entry opens in has ‹ previous and next › at its foot, in the Story list's order, and its title follows the entry (in a popped-out window too).
- **A character dragged onto Map Studio is their own token** even when the drag carries only the character (a quick slot, a sheet): Map Studio looks up their name and token picture, no more letter in a circle.
- **Rain and snow: Amount is how much falls**, Opacity how strongly it shows. Less rain is fewer drops, each as clear as before (Amount used to fade the drops instead, and its lowest setting still left a third of them).
- **No more comparisons to other programs in the interface**: tooltips and settings say what a thing does, not which other program does it that way.
- **Party Sheet and Calendar sit with the Combat Tracker** in the sidebar's tools (as in Fantasy Grounds), no longer under Player. Drag a character from Character Selection onto the Party Sheet to add them, and **Party from who's here** adds every connected player's characters and takes out those whose player is away. Character Selection opens beside the party sheet, not over it.
- **The sound volumes follow your ears**: a slider halfway sounds about half as loud, and turned well down it is quiet (before, a loud sound pack stayed loud until nearly zero). The dice keep their own volume.
- **The book list is read much faster**: Maelstrom reads only each book's description from its pack, not the whole pack, so a newly added book no longer stalls the table for seconds; an agent's request made while Maelstrom is busy now waits instead of failing.
- **Every record has an anchor**: the Maelstrom mark at the top left of a sheet, NPC, note, item, picture or book window. Drag it to link the record anywhere: a quick slot, the party sheet, the combat tracker, a note or a story entry.
- **A world's book brings its calendar**: making Mystara active sets the campaign's calendar to the Thyatian (twelve months of 28 days, 1000 AC); a Greyhawk book sets the Common Year, a Forgotten Realms book Harptos, a Golarion book Absalom Reckoning. A pack can name its calendar itself. The GM can still choose any calendar.
- **Give a token in Play test a torch**: drag a light from the Effects list (a torch, a lantern, a candle) onto a token in Map Studio's Play test and that character carries it; each character keeps their own light, and Light source in the panel is the one whose eyes the test uses. Other effects are for the table, where any effect dropped on a token goes on that creature.
- **Traps hold the one who springs them**: a player's token that walks into a trap or pit stops on it and is held there (the rest of the table goes on). **Traps sprung**, along the bottom of the GM's map, rolls its save and its damage and applies them (half or none on a save, its effect on a failed one, through the tracker so the game's own rules run), then lets the token go. In Map Studio a trap has its damage, damage type, save and DC, half on a save, an effect, and When it springs: the GM rolls, rolled for the GM, or rolled and applied by itself. A trap is never named in chat until it is shown.
- **Show a trap, find a secret door**: a trap's eye on the GM's map shows players where it is (its outline, never its note or what it does). Right-click a secret door when the players find it: they see it and open it; right-click again to hide it.
- **A door is clickable along all of it**: in Map Studio's Play test, the whole door or window lights up under the pointer and opens from anywhere along it (not only a small mark in its middle); a secret door is hidden there too until "Secret doors found" is ticked, and a trap stops the test token and says what it does.
- **Test a map with your party**: drag a character from the Party Sheet, or a creature from the Combat Tracker, onto Map Studio's map and Play test starts with their own token picture there. Drop several and click one to see through their eyes. Party Sheet members can also be dragged onto the table's map.
- **Map Studio's light preview stops at walls**: a light placed by a wall no longer shines through it in the editor, as in Play test and at the table (open doors and windows let it through).
- **The quick slots' grip** no longer makes the bar jump to the side when you grab it.
- **Map Studio's weather is drawn on the graphics card**: clouds, fog, water, ocean, rain, snow and blizzard move smoothly (well over 100 frames a second on a 9,200 by 6,300 pixel map) on their own layer over the map, which is no longer repainted for them. Clouds and fog are worked out across the whole map, so no two clouds are alike and no pattern repeats; clouds have white tops and shadows under them. Rain lands as spreading rings on a wet sheen, water has light playing on it. Panning a big map no longer repaints it either, and the map is no longer reallocated on every change. Renders and the map's thumbnail still show the weather.
- **A popped-out window stays in front of the table**: clicking the table no longer hides a window of its own (the Party Sheet, the tracker, a sheet) behind it, so things can be dragged onto it. Its ⤓ button brings it back into the table.
- **The GM can speak as their own characters**: the chat's Speak as lists the characters the GM made (and no player has taken).

- **Copy gives your players a link.** The host screen's addresses show and copy a full link (http://address:port/): paste it into Discord or an email and a click opens the table in their browser.

- **Roll keys that conflict no longer stand together**: +2 or -2 (pressing one turns the other off), and Crit, Max or Half, one at a time. Each game keeps its own keys.

- **Changed your mind about a roll?** Let the dice go with a still hand (no swing), or drop them back on the chat, and nothing is rolled, as in Fantasy Grounds. A right-click still puts dice in the hand back too.

- **The DM Assistant works with any AI provider you have a key for**: Claude, OpenAI (GPT, Codex), Google Gemini, xAI Grok, DeepSeek, OpenRouter, or another OpenAI-compatible service (a local one like Ollama or LM Studio too). Choose the provider and a model from its own list in the Assistant's window; each provider keeps its own key, encrypted on your computer.
- **Players have an icon in chat**: a player speaking as themselves has their character's token beside the line, as the GM has the GM icon.
- **Wallpaper position, as Windows'**: Fill, Fit, Stretch, Tile or Centre, chosen in the wallpaper picker (and previewed as you choose).
- **Map Studio zooms out as far as you like** (Fit map to window brings it back), and the arrow keys or the middle mouse button (or Space) pan the map, even in the middle of drawing a wall.

- **A Dice Tower button in Settings**, beside GM Icon, to choose the tower's look at any time (it was hidden until the tower was put on the table).

- **Pickers preview as you click.** Choosing a background decal, desktop wallpaper, GM icon or dice tower look shows it at once on your screen; OK makes it the table's (every screen), Cancel or closing the picker puts back what was there. Players see nothing until OK.

- **A map you make in Map Studio is the campaign's map, one master, as in Fantasy Grounds.** Opening a picture in Map Studio (with a campaign hosted) puts it in the campaign's Maps folder and in Campaign > Images, and Map Studio works on that map (nothing else opens: it is in Map Studio alone until you open it from Images): walls, doors, lights, weather and painted art go into it as you work (a moment after each change, no Save needed), so it is the same map wherever the campaign opens it (Images, the table, a link). Images lists these maps beside the books' ones.

- **Windows can be minimized.** A minimize button in every window's title bar tucks it away to a tray just above the quick slots (still open: a map's walls, a sheet's tab, all as you left them), a chip for each with its icon. Click its chip, or its sidebar button, or open the same image again, to bring it back in front. Drag the tray by its grip to put it anywhere (double-click the grip to send it back).
- **A window of its own, minimized, comes back.** Minimizing a popped-out window with Windows' own button no longer loses it: its place is never saved as the spot Windows parks minimized windows (off every screen), one already saved that way opens in the main window, and opening it again or its sidebar button restores it.

- **The start screen's MAELSTROM fits its panel**, its size taken from the room it has (it ran past the panel's edge with the New campaign form open).

- **Chat languages are written in their own scripts**, as in Fantasy Grounds, each fitting its people: runes for Dwarven, Giant and Gnome, flowing Georgian loops for Elvish, the Ogham tree-script for Sylvan and Druidic, hard Old Turkic angles for Orc, Goblin and Gnoll, clawed Old South Arabian for Draconic, Phoenician for Infernal, spiky Old Hungarian for Abyssal, sacred Coptic for Celestial, Gothic for Undercommon, cuneiform wedges for Deep Speech, Old Italic for the elemental tongues. Those who know the language (and the GM) read the script with a translation beneath; everyone else sees only the script of its sounds. Common and Halfling have none. The fonts (Google's Noto, OFL) come with Maelstrom, so players need nothing installed.

- **The start screen's scenes go round by themselves**, twelve seconds each, like a demo; the mouse wheel over the dots steps through them, and a click on a dot still picks one. They stay put while the pointer is on the dots, and do not move for those whose system asks for less motion.
- **A map opens fitted and centred** in its window, every time it is opened (it used to come back wherever it was last panned to, even off the window), and is fitted again if the window changes size before you move it.
- **Map pins can be moved**: the GM drags a pin (a click still opens it), and plain text on the map while the map editor's Text tab is open.

- **Secret doors in Map Studio.** Map Studio has both a Secret Door (hidden from the players until the GM opens it, then a door) and a Toggleable Wall (a wall the GM switches open and shut); before, its "Toggleable Wall" was really the secret door, and a secret door saved into a book's map came back as an ordinary door the players could see. The included adventures' secret doors are secret again.
- **Map Studio opens in the campaign's own folder.** Open a map picture and Open a project file start in Documents/Kraken VTT/Campaigns/<your campaign>/Maps (made when first used), not wherever the last download went.

- **Dice in the hand are thrown with your swing**, as in Fantasy Grounds: pick up a handful (right-click a die, Pick up 10) press the button, swing, and let go. A slow swing rolls them gently, a hard one sends them bouncing off the rails. A slow drag from the tray now keeps its own slow speed too (it used to be raised to a medium toss).

## 0.1.0-alpha.96: Only your own maps, and faster updates

- **A campaign shows only the maps you loaded in it.** Putting a book's maps on the table used to save a copy of them inside the campaign, and hosting reopened that copy even after the book was turned off (one GM's campaign kept opening another adventure's village map). Now a book's maps stay in the book: hosting reads them from it, only while it is active, and a copy an older version left behind is deleted.
- **Faster updates.** The updater downloads the whole new version in one go instead of hundreds of small pieces, which crawled (stuck near 9% on a fast line). This takes effect when you update from this version on.
- **Natural 20s and 1s only on a lone d20.** The flare, the fanfare and the trombone are for a check, an attack or a save; rolling a handful of d20s no longer plays them for any 1 or 20 among them.
- **The dice tower has no "Tower off" text under it**: its look shows whether it is on.
- **Firefox and Brave work for players**, tested: joining, the map, the 3D dice and chat from Firefox, and the player tests run in Brave. The guides now list Chrome, Edge, Brave and Firefox (Safari is untested).

## 0.1.0-alpha.95: New maps and a home on the web

- **New maps for every included adventure.** The Empty Watchtower, Salvage Rights, A Lamp in the Rock, The Mill at Hob's Ford, Trouble in Twin Lakes, The Lighthouse at Gull's End, The Brine Street Job, The Cinder Barrow and The Silent Hulk now open Map Studio's maps, made from Maelstrom's own art with their walls and doors.
- **Numbers on the d6.** Classic Ruby, Gilded and Ancient Bone roll numbered d6s like every other set; a dice pack that asks for pips gets large ones.
- **New screenshots** in the README, the wiki and on maelstromvtt.com, with the Maelstrom name and the new maps.
- **A website: [maelstromvtt.com](https://maelstromvtt.com).** What Maelstrom is, the games, screenshots, downloads of the newest release, and links to the Discord and the wiki (the source is in `website/`, deployed to Cloudflare with `npx wrangler deploy`).
- **A Discord server** for questions, help and finding a table: a Discord button on the start screen, and a link in the wiki's header and the README.

## 0.1.0-alpha.94: A new emblem

- **A new emblem on the start screens:** a clockwork die in a ring of brass gears and blue light, inside the same turning rune rings, with a glowing heart in place of the kraken's eyes. The same die is the menu bar's mark, the logo on an empty table, the browser tab's icon and the app's icon.
- **Map Studio opens big Dungeondraft packs in seconds.** A Forgotten Adventures pack of 9,000 pictures used to stall the editor; it now opens in a few seconds (each picture's size is read from its first bytes, the library is drawn once per pack, and the art list shows its first 600 matches: search or pick a kind to narrow it).
- **Dungeondraft paths draw along a line** with the Wall tool, as Map Studio's own roads and rivers do: carpet runners, roads and streams from your packs, with no line-of-sight wall.
- **Agents use your Dungeondraft packs in Map Studio** (`kraken_map_studio` `ddpacks` and `ddpack`), as the editor's Dungeondraft packs list does.

## 0.1.0-alpha.93: Maelstrom VTT

**Kraken VTT is now Maelstrom VTT.** Same app, same campaigns, a lasting name. This update installs over Kraken VTT like any other: nothing of yours moves.

- **The new name** everywhere you read it: the window, the start screen and title bar, the installer and shortcut, the wiki (now at https://krakenunbound.github.io/maelstrom-vtt/) and the source on GitHub (krakenunbound/maelstrom-vtt; the old address forwards). Your folders keep their old names for now (`Documents/Kraken VTT`, the app data folder).
- **A picture for every item.** Every weapon, armour, potion, ring, tool and trinket in the open games' books has its own painting (MiniMax H3 Image), shown on its record and beside it in a character's inventory. One painting is made for each kind of item and every game that has it keeps its own copy inside its own books, so each game's packs still stand alone. The GM's own packs get theirs on the GM's computer (scripts/pack-item-art.mjs), never in the repository.
- **Map toolbars in the title bar.** A map window's tools sit along its top edge instead of floating over the map.

## 0.1.0-alpha.92: The GM's walkthrough of Fantasy Grounds

**From the GM's own walkthrough of Fantasy Grounds 5E, screen by screen: what FG does that Kraken lacked, done better where FG is awkward.**

- **Chat languages.** Under the chat entry, speak in a language your character knows: those whose characters know it read your words, everyone else hears only its sounds. The GM sees the words and an *Understood by:* line, speaks any language, and adds the setting's own in Settings. The agent's chat tool speaks them too.
- **Combat tracker.** A creature's side is one click to change (foe, neutral, friend, and now no side). The round is typed in, back or forward. The eye that hides a creature hides or reveals its token too (reveal the kobolds as the party walks in). Delete foes, delete everyone not friendly, clear every effect: each asks once and has a Cancel, as does Remove. A creature's More shows its space and reach, offense, defense, and each trait and action opened in place, with its record a click away.
- **Whose turn it is, on every screen.** The portrait of whoever acts next and the round as it begins, for a moment, at the top of the screen (a player's own turn keeps its banner).
- **Start screen.** The help row in Kraken's own colours with an icon on each button, a new Tutorials page in the wiki, and release notes read here from GitHub.
- **Party sheet.** HP and Hit Dice bars, the six abilities with their bonuses, passive Perception and senses; coins drawn as coins.
- **5E characters.** The wizard charges for the gear you buy (spent and left shown; a return refunds). A versatile weapon is held in one hand or two on the sheet; a thrown melee weapon has its own thrown line. Feats and spells dropped on the sheet are added.
- **Inventory containers.** Drag an item onto a backpack (sack, pouch, bag of holding) to put it in; Drop or Pick up the container in one click, its contents with it (5E, 3.5E, 2E, Basic Fantasy). The carried menu shows Not carried again.
- **Treasure parcels** dropped on a character's sheet fill its gear and purse.
- **Encounters.** FG's identified magnifier per creature: what the players call it until they know it, carried by its tokens.
- **Vehicles and Locations**, FG's two missing lists, each starting with FG's fields.
- **The GM's own** coins (Currency), named modifiers beside every modifier box, and a theme for the whole table (Kraken, Abyss, Ember, Arcane, Iron), all in Settings and the agent's table options.

## 0.1.0-alpha.91: Game night ready: the audit of Fantasy Grounds and Foundry

**From a hands-on audit of Fantasy Grounds and Foundry: what a game night trips over.**

- **Action links in text.** "DC 15 Dexterity saving throw" in a book, story, note or chat line is a button: the GM's click asks every player to roll it, a player's rolls their own character's save. Checks, skills, damage, healing, XP awards and conditions too, from Foundry's markup or a book's own words. Chat: `/check dex 15`, `/save wis 13`, `/skill perception 12`, `/award 50`.
- **Range lines.** A creature's targets get an arrow in its colour with the distance; long range and out of range are named from its weapons and spells.
- **Whose turn it is** lights up on the portraits along the top (a spinning ring, a glow, a Turn ribbon); the GM may sort them into initiative order.
- **Damage and healing float off tokens**; **speech bubbles** over a token when someone speaks as it.
- **The map behind every window**, filling the table (each screen chooses).
- **Cards for every game**: potions, scrolls, wands, kits and class features; Cairn's spellbooks and relics; Ironsworn's and Starforged's assets; Fate's aspects and stunts; Forged's special abilities; new pictures for all of them, the spell schools and sci-fi weapons.
- **Combat options**: initiative rolled every round, stop at the start of each round, creatures' hit points as listed, rolled or maximum. 5E: an Inspiration box.
- **Map keys**: the GM's Ctrl+A, Ctrl+C / Ctrl+V of tokens; + and - zoom; arrows pan; the number pad moves diagonally.
- **Help on the start screen**: the quickstart, the new wiki (krakenunbound.github.io/maelstrom-vtt), game guides, release notes, bug reports and the community.

**Rough edges smoothed.**

- A creature whose token has a "players call it" name is called that on the players' combat tracker and in chat too.
- An identified item keeps its real name in tracker and chat lines, even when an unidentified copy of the same name is about.
- Drag a result from a random table's window into the chat's entry.
- ADV and DIS from the modifier box tag a 5E roll **[ADVANTAGE]** or **[DISADVANTAGE]**, like advantage from the rules.
- Pause now also holds a player finishing the character wizard or improving a character.
- A region the GM switched off at the table stays off after Map Studio's Save to Kraken.
- Clicking a roll chip while typing in a note places the cursor; it no longer rolls for the whole table.
- The Character Wizard's window takes the new character's name when the wizard ends.
- Fate dice: the minus is a fat bar, so a die on its side no longer reads as "|". The Scene Aspects strip sits under windows, not over their title bars.
- Forged: the Harm panel no longer covers the trauma Mark button. Character Selection: the Export menu no longer covers the card's name.
- A circle's or square's template name sits under it, clear of Sleep's Zzz.

**Bookkeeping, as the GM asked: arrows, potions, rations, torches and the load counted for you, each with a switch to hand-wave it.**

- **Ammunition:** a bow, crossbow, sling or gun spends from its stack as it attacks; with none left the attack is refused, and chat warns when you run low. After a fight, **Recover** on the sheet picks up what can be found (half, in 5E). Traveller's guns count their magazines.
- **Consumables:** potions, scrolls, wand charges and kit uses are used from the sheet's new **Supplies**, or by dragging the item onto a creature (a healing potion heals whoever it lands on).
- **Rations and water:** eaten as days pass on the calendar and on a long rest, never twice for a day; going without brings the game's penalty (5E Exhaustion, 3.5E nonlethal damage, Basic Fantasy hit points, Cairn Deprived and Fatigue).
- **Light from the pack:** a torch lit takes a torch, a lantern a flask of oil; a player with none cannot light it.
- **Encumbrance and bag space:** a load meter on every sheet by its game's rules (5E with its variant, 3.5E's loads, 2E, Basic Fantasy, C&C, Cairn's slots), containers with their capacity (a bag of holding weighs nothing inside), the penalty put on the creature. Packs unpack into their contents.
- **Rest:** Short and Long rest on the sheet, **Rest the party** on the party sheet and under the tracker after a fight (the clock moves on): 5E Hit Point Dice, hit points, slots, death saves, Exhaustion; natural healing in the old-school games; Cairn's own.
- **Settings > Bookkeeping:** ammunition, consumables, rations and water, light, encumbrance and the 5E variant, each on or off for the table.

Dice, chat and combat, as Fantasy Grounds and Foundry do them, in one place.

- **The modifier box is the table's now.** Each seat's box holds up to six labelled numbers and their total: type `/mod 2 Flanking`, drop a number, a chat roll or an effect on it, right-click one to take it off. Every roll you start next reads it, from the tray, `/roll`, your sheet or the combat tracker (all the rolls of one attack or spell), lists it on its card, and clears it.
- **ADV, DIS, +2, -2 and each game's own keys** sit under the dice tray as chips: D&D 5E adds cover, superior cover, opportunity, and Crit, Max and Half for damage; Traveller and Apeira Astra Boon and Bane. Each is used once, by the next roll it fits. The 5E sheet's advantage list is gone.
- **Roll modes in the chat bar:** public, GM and me, blind (the GM alone), self. Every roll you make follows it until you change it.
- **Links in chat.** Drop a record, a book page or a picture into the chat's entry: the line carries it, everyone may click it if they may see it, and drag it on. The GM's **Share** posts the record's text (an unidentified item as the players know it). Lines spoken as a character or an NPC show its portrait.
- **Inline rolls.** `[[1d20+5 #Attack]]` in chat, and the dice a book, story, record or note names ("2d6 + 3 fire"), are chips you click to roll.
- **The party sheet's group roll** covers each game's checks, saves and skills, rolled for everyone at once or **asked of the players**: a card in chat each player rolls from their own sheet (their modifier box counts); the GM can roll for anyone, and the card sums it up.
- **Combat options** (Settings > Combat): initiative by kind (one roll for all the goblins), whose turns are skipped, NPC numbering (in order or random). The creatures' health setting now also decides what players see in the tracker: nothing, the status, a bar, or the numbers. Tracker rows have **Delay** and **Act now**.
- **Dice:** `/r 1d20 + 3 #Climb` (spaces and a label), and Foundry's rr, xo, min, max, cf and ms. `/gm` whispers to the GM.
- **Session Log** (the GM's sidebar): each sitting's chat, kept with the campaign, read back and exported as Markdown or a web page. Everyone can export the chat they saw from the chat's corner.

Targeting, area spells, effects and damage cards, Fantasy Grounds' and Foundry's best together (docs/targeting-actions-design.md).

- **Targeting from the map toolbar, on every map:** target mode (click a creature, or drag a box), target all friendlies or all foes, clear friendly, enemy or all targets, for the selected creature (or your own). Ctrl+click works on tracker rows too. The GM sees everyone's aim, a ring per targeter in that player's colour.
- **Area spells place their templates:** Fireball's 20-foot sphere, Burning Hands' cone, Lightning Bolt's line, Thunderwave's cube, Spirit Guardians around its caster, sized for the grid from the spell and shown to everyone in the caster's colour. Everyone inside is targeted (walls stop it), and the spell lands by its words: damage on all inside, half on a save; Sleep only on foes; Bless only on allies, three at most. An Area template tool lays one out by hand.
- **Effects you can see:** conditions and buffs on tokens (Zzz over sleepers, flames, frost, stone, trembling fear, a blessing's glow...), a buff bar on sheets and tracker rows, the Effects window (conditions, buffs, lights, your own) whose entries drag onto any creature. Durations count down in rounds and in game time.
- **Lights as effects:** a torch dropped on a token lights the map around it, moves with it, shows as glow to players, burns an hour of game time, warns, and goes out; it can be put out and lit again.
- **Damage cards:** each creature hit, what it took after saves and resistances, and buttons to halve, double, undo or heal it. Damage can wait on the card instead of landing at once (a setting). Chat rolls dragged onto a creature apply there.
- D&D 3.5E and AD&D 2E (OSRIC too) cast spells from their books' words: slots, saves, damage by caster level, effects. (Basic Fantasy's engine is ready; its books keep spells as pages, not records, so it has nothing to cast yet.)

**The session, as good as any VTT's.**

- **A dropped connection comes back by itself.** A player whose Wi-Fi drops sees "Reconnecting…" over the table and sits back down in the same seat with the same character; the GM sees them as reconnecting meanwhile and their portrait stays. The GM's own window does the same.
- **Internet play without touching the router.** Under Internet, Kraken asks the router to open the port while you host (UPnP or NAT-PMP) and closes it when you stop.
- **Invite links.** The Players window has a link with the table password already in it, a Copy button and a QR code. A player opens it and types only their name.
- **Pause the game.** The pause button (or `/pause`) puts a veil over the players' screens and holds their moves and rolls; chat goes on.
- **The Players window's controls.** Each row has Ring bell and a menu (also a right-click on a row or a portrait): View as, Mark away, Kick and Ban, with a Banned list to Unban. Players can raise a hand; `/afk` or five idle minutes dims their portrait.
- **Pull players to my view.** A button in the map's tools (or Shift+click with the ping tool) glides every player's map to what you see. Sharing a map shows its name across the players' screens.
- **Campaigns: a menu, backups and logs.** Each campaign card's menu renames, duplicates, exports a .zip, opens the folder, restores a backup and deletes (to the recycle bin). Kraken backs a campaign up each time you press Play and every hour while you host, keeping ten. Settings > Open logs opens Kraken's logs for a bug report.

The map at play, past what Fantasy Grounds and Foundry give:

- **A ruler everyone sees.** Right-drag to measure; a left click or Space drops a waypoint, each leg is measured and the whole. Every seat on the map sees it as you draw, in your colour. Diagonals count one, 5-10-5 (carried across the legs) or as a straight line, for the campaign or a scene; height counts from token to token.
- **Who sees health and names** (FG's options): health of creatures and characters as a bar, a dot, either on hover, or off; names on hover, always or off; an unidentified name players see instead of the real one. What is off is never sent to a player.
- **Fog of war kept by the GM's app**, per player and map, saved with the campaign (it was each browser's own); Reset explored for one player or all.
- **Senses:** blindsight, tremorsense (through walls, on the ground), truesight and Devil's Sight; magical darkness, black for players.
- **Undo a move** (Ctrl+Z, the token menu) and **this turn's path** on the tracker, with its distance.
- **Locked movement asks the GM:** a player's drag waits on the GM's Moves waiting strip, Accept or Cancel.
- **Elevation:** Alt+wheel, a badge, height in measuring.
- **A dragged token's distance in the colour of its speed:** green within it, amber within a dash, red past both (a warning, never a stop).
- **Map Studio's traps, pits, difficult terrain and teleports play at the table**, and a Foundry bundle's regions by their behaviours.
- **Animated maps** (.webm, .mp4) and **sounds placed on a map**, heard near your tokens and muffled by walls.
- New agent tools: `kraken_ruler`, `kraken_region`, `kraken_map_sound`; `kraken_token_move` undo, path and approvals; checks `npm run map-play` and `npm run map-play-ui`.

The first two stages of Kraken's core UI (docs/core-ui-design.md): one core that every game slides into, as Fantasy Grounds' CoreRPG and Foundry's core do. On screen almost nothing changes. Underneath, the games stop hand-copying each other.

- **One sheet frame for every game.** The portrait and token, the name, the boxes under it and the tab rail are now one shared frame. Every game's sheet gives only its own boxes and pages, and all 16 games' sheets look exactly as before (checked pixel by pixel, for the GM and for a player).
- **Every game has a manifest:** a file that says what the game is.
  - It holds the game's name and blurb, the words for its lists (Kin, Bestiary, Threats...), its coins, its save box, its kind of experience (XP, Growth, Milestones), its extra windows (Starships, Oracles, Delve Sites, Clocks) and its calendar.
  - The campaign screen, the sidebar, the party sheet, the combat tracker's save box, the dice tray, Settings and the record lists all read it, instead of asking which game it is.
- **Eight book covers repainted with MiniMax H3** where it beat the old one side by side (Basic Fantasy's GM guide, Cairn's Player's Guide, Fate Accelerated, Forged's Brine Street and Scoundrel's Handbook, Ironsworn's Foes and Reference, Starforged's Reference), and Cairn's centaur to match the rest of Cairn. Every portrait was repainted with H3 too and compared side by side: the SRD's 330 portraits and tokens now use H3 (the GM's pick); the other games keep theirs.
- **59 new pieces of map art in Map Studio** (Kraken Map Art): starship decks, hull, bulkheads, hatches and airlocks, consoles, cryo pods, a reactor, containers, lockers and med beds for the sci-fi games; wet cobbles, dock planks, quay and soot-brick walls, a gondola and an iron bridge for Forged in the Dark; barrow stones, a longhouse wall and hearth, standing stones and a stone circle for Ironsworn; undergrowth, a hollow tree, a fairy ring, coffins, a sarcophagus, a trapdoor, an open pit and scorch marks for everyone. A reactor or a console now counts as a light source in Map Studio's check.
- **Characters opens Character Selection, for everyone (as Fantasy Grounds does).**
  - The sidebar's Characters shows every character as a card, for the GM all of them. A card opens its sheet.
  - New character (the wizard), Create (a blank one), Import, and in edit mode (the pencil) each card's Export and the GM's Delete all live there now.
  - A character's window shows only the character: no more new-character, import and export buttons above the sheet.
- **Cairn's character sheet is built from the core's parts,** laid out by its manifest: stat block, Hit Protection and Armor boxes, item lists, slots, coins and notes. It looks and works as before, every button included.
- **One wizard frame.** Cairn's character wizard is now its manifest's four steps on the core's wizard frame (Cancel, Finish, numbered steps, host-rolled dice, a Marketplace). Same screens, same dice, same character.
- **The combat tracker asks the manifest, not the game's name.** Every game's tracker buttons (5E's death save, Descending Darkness' Steady, 2E's Bind wounds, Turn undead, morale, Cairn's Stabilize and always-hit attacks, Fate's conflict, Starforged's "In control") come from its manifest.
- **Basic Fantasy's character sheet is built from the core's parts** too, including a new track of boxes for spells a day. It looks and works as before.
- **Every record can be edited, copied and deleted (as Fantasy Grounds' record windows).**
  - A record's window has FG's lock: the pencil opens it for the GM (or its owner). Unlocked, it shows the record's fields (the game's own list where its manifest gives one, Cairn's creatures so far; else the fields that kind of record carries), a field of your own, and its description in the new text editor. New on a list now opens a record ready to fill in.
  - Right-click a row: Duplicate (named "(copy)") and Delete, with Undo for a few seconds. A book's record has Copy to campaign, to change it without touching the book.
- **One text editor for the whole table:** headings, bold, italic, underline, lists, tables and FG's boxed read-aloud text, from a small bar. Drag anything into it (a book page, a picture, a character, a sound, a note, a record) and it becomes a chip in the words that opens with a click. It saves FG's own text tags, and the host cleans everything written, so no one can slip their own markup to another screen. Notes use it now.
- **The campaign's own story.** World > Story lists the campaign's story entries above the adventures', by chapter. An entry has pages: text, a picture, a book page; drag a picture or page onto it. An adventure's story entry has Copy to campaign. Shared, the players read it under their sidebar's Story, its pictures included.
- **Random tables, as FG's.** Every table window has Roll (a column, or every one; GM only if you like), the campaign's tables and the rulebooks' alike. `[2d6]` in a result is rolled into it, `[3x]` repeats the tables it links, `[Another Table]` rolls that one too (ten deep at most), a result that links a record carries the link. Tables' Campaign section: New, and FG's Import Table (paste the rows: simple, or comma, pipe, colon or semicolon delimited). Unlocked, a table's window edits its die, columns, labels and every row. `/rollon Name -c column -d dice -hide` in chat, for players too (a table shared with them).
- **Share with one player.** The eye on a record now opens a menu: Everyone, each player (tick as many as you like), or GM only. Drag a record, note, story or picture onto a player's portrait to share it with that player alone. A picture's right-click menu has Show to (a player).
- **Item identification.** An item's window has FG's Identified box, with the unidentified name and notes. Unidentified, the players see only those: in the lists, on character sheets (a weapon's attack and the armour worn too), on the combat tracker, in the party sheet's parcel, in what is handed out and in chat. The real name never reaches their browsers.
- **Encounters, parcels and quests of the campaign's own.** Encounters: New, drop NPCs in (a count may be dice, rolled when added), Add to tracker, Place on this map (keeps where their tokens stand), End encounter (its XP to the party sheet). Parcels: drop items in (unidentified or not), add coins in the game's money, then To the party sheet or Give to a character; a table can roll straight into a parcel. Quests (Campaign > Quests): XP, text and status; drop one on the party sheet's XP tab (which now takes quests and encounters by drop).
- **The D&D family's sheets are built from the core's parts:** D&D 5E, Descending Darkness, D&D 3.5E and AD&D 2E. 5E and Descending Darkness are one layout with the game's own words (Kin, Defense, Health) and its own rules (Dread, bleeding out, death saves); 2E arranges the same parts its own way, as Fantasy Grounds' 2E sheet does. They look and work as before, every button included.
- **One frame for the D&D wizards.** The 5E, Descending Darkness, 3.5E and 2E character wizards share the core's page-rail frame (title, Next, Cancel, the page tabs with their ticks and alerts). Same screens, same characters.
- **Traveller, Apeira Astra, Ironsworn and Starforged sheets are built from the core's parts,** laid out by their manifests, with their own pieces (Traveller's skill pickers, Astra's Marks, Ironsworn's moves, progress and assets) inside the core frame. The ten-box progress track is now the core's, and the combat tracker draws a foe's progress with it. Basic Fantasy's level and experience strip is the core strip too. They look and work as before, every button included.
- **Fate Core, Fate Accelerated and Forged in the Dark sheets sit in the core frame too,** laid out by their manifests: the header, the aspects, the hints and the notes are the core's, and each game keeps its own roll bar, stress and harm, last roll and invokes (Fate) or attributes, harm, load, playbook and downtime (Forged) as its own parts. They look and work as before, every button included.

## 0.1.0-alpha.90: Pictures for every game, and a pass for looks

Every open game's book now has a cover and every creature its portrait and token; Kraken's windows had a pass for form, not only function; and AI agents can now build maps in Map Studio.

- **Settings, redesigned.** Titled sections; each setting a short label, a line saying what it does, and its switch or choice on the right. The character wizards' ability methods read as a checklist in two columns.
- **Sheet tabs** sit in a slim rail inside the sheet, along its right edge, in brass for the one you are on, in place of the brown tabs that hung out of the window.

- **Art for the open games.** Every book of D&D 5E (SRD 5.2.1), Basic
  Fantasy, Cairn, Ironsworn, Starforged, Fate and Forged in the Dark now has
  a cover in the Books window and the Library, and every creature, NPC and
  pregenerated character has a portrait on its record and a map token on the
  map and the Combat Tracker, each game in its own painted style (classic
  high fantasy, old-school module art, dark fairy-tale woods, the iron-age
  north, the space frontier, pulp adventure, the gaslit canal city). All of
  it is Kraken's own, made for these books.
- **Map Studio for AI agents.** A new agent tool, `kraken_map_studio`, drives
  Kraken's map maker the way a GM does, in the GM's own Map Studio window:
  pick art from the library, lay floors that blend, draw walls with wall art
  (and their line of sight), put doors in the gaps, place props and the lights
  on them, set the time of day, add weather and traps, generate a dungeon,
  then render the map at full size to look at it, play-test a token's view,
  and save it into the campaign or export it for a book. A new skill,
  `skills/kraken-map-studio`, teaches an agent how to make a good map with it
  (and lists the art the packs still lack). The Ironsworn starter's Cinder
  Barrow was rebuilt with it as a first example (waiting for review).
- **A pass for looks, not only for function.** Every window was
  photographed in eight games, full screen, as the GM and as a player,
  and tidied:
  scrollbars, checkboxes, sliders and switches in the table's brass instead
  of the system's grey and blue; explanations in a quieter colour under what
  they explain; empty lists that say what to do in a framed box (the party,
  notes, clocks, starships, accounts, adventures); window titles cut to a
  word (Modules, Encounters, Parcels, Tables, Story), the rest in the
  tooltip; the Players window's addresses in a column; the party sheet's
  sections under headings with the GM's controls in a bar; the character
  wizards' parts under headings, the scores in boxes and the choices as
  chips that light when ticked (Forged in the Dark's steps numbered on
  cards); the right-click menu of a token like the dice tower's; gear rows
  with the drop button at the end; Critical Hits & Fumbles and the volumes
  on the Settings window's parts; Settings, Players and Critical Hits open
  wide enough that each switch stays beside its label. In Forged in the Dark the party sheet no
  longer shows a group check it does not have.
  `node scripts/shot-all-windows.mjs` takes the photographs again.

## 0.1.0-alpha.89: Code mode for agents

- **Code mode for AI agents.** A new agent tool, `kraken_code`, takes one
  piece of JavaScript that calls several Kraken tools at once (in parallel,
  or one result feeding the next) and sends back only what the code returns.
  An agent can read the tracker, the party and a map in one step instead of
  three. The code runs in a sandbox of its own, with the same checks on every
  tool it calls; see AGENT.md.

## 0.1.0-alpha.88: Ten games in the box

Kraken now comes with ten games you can play with nothing else installed:
its own Descending Darkness and Apeira Astra, and eight from open licences:
D&D 5E (the SRD 5.2.1), Basic Fantasy, Cairn, Ironsworn, Starforged, Fate
Core, Fate Accelerated and Forged in the Dark. Each has its rules, its
character wizard and sheet, its books and a first adventure with maps, and
each passed the full end-to-end run (a player in Chrome makes a character,
buys gear, fights, and is given a parcel and experience). Each open game's
text keeps its own licence, in its folder under `games/`.

- **Apeira Astra: Marks and tricks.** A crew member now grows in a second way:
  the GM awards a **Mark** (at most six in a career) from the sheet, and the
  player learns a **trick** with it from their major or minor Path (three
  each). The sheet's Main page shows the Marks and the tricks with their text;
  a trick shows beside the skill it names. Improve still stops at skill 4 and
  characteristic 15. Agents: `kraken_character_mark`.
- **Apeira Astra: a new job, *A Lamp in the Rock*** (one session): a freighter
  fused with an asteroid, two stamps on one claim, a rival on the clock and a
  passenger still alive. Two maps with walls and hatches.
- **Apeira Astra's books grow.** Fifteen new pieces of gear (hull tape, patch
  foam, a line gun, a shock net, a claim beacon, a doc box...) and a "What
  Credits Buy" page listing everything with its price; the Threat Dossier adds
  twelve people, machines and creatures with portraits and tokens (contacts
  who offer something, rivals who want something), a salvage roll, how to run
  a job and six jobs ready to play.
- **A gentler "your turn".** The turn alert was a church bell, loud enough to
  hear from the next room. It is now a soft two-note chime (a starship
  console's tone in Apeira Astra, Traveller and Starforged), much quieter.
  Turn it off in **Settings > You at the table**.
- **Forged in the Dark's playbooks have portraits:** the Enforcer, Tracker,
  Tinker, Burglar, Grifter, Schemer and Occultist, painted for Brackwater,
  each with its map token. A new scoundrel starts with their playbook's.
- **Typing in Chinese, Japanese or Korean:** pressing Enter to confirm a
  word in an input method no longer sends a half-typed line from the
  assistant, sheets, the Calendar or Ironsworn's lists.
- **Fate Core and Fate Accelerated come with Kraken.** Make a campaign with
  the *Fate Core* or *Fate Accelerated* ruleset and play with nothing else
  installed: Evil Hat's System Reference Documents (CC BY 3.0) as *Fate Core
  System* and *Fate Accelerated Edition*, the GM's *Fate Toolkit and
  Adversaries*, and a starter scenario of Kraken's own, *The Lighthouse at
  Gull's End* (two zoned battle maps, two conflicts, pregenerated characters
  for both games).
  - **Fate dice:** the dice tray has a Fate die (four make a roll); 4dF lands
    plus, minus and blank on the 3D dice and in the tower, and chat shows the
    dice and the total on the ladder (Great +4).
  - **The character wizard** follows each book: high concept and trouble, the
    phase trio, the skill pyramid (Fate Core) or the six approaches (Fate
    Accelerated), stunts from the books or your own, refresh, stress and
    consequences worked out; or a pregenerated character taken as it is.
  - **The sheet** rolls 4dF with a skill or approach for any of the four
    actions against an opposition (fail, tie, succeed, with style, and the
    shifts); invokes an aspect on the last roll for +2 or a reroll (a fate
    point, or a scene aspect's free invoke); accepts or refuses compels; keeps
    fate points and refresh, stress boxes and consequences (with recovery),
    stunts, extras and milestones instead of experience.
  - **The Scene Aspects strip** shows everyone the scene's aspects and free
    invokes and the GM's fate points; the GM adds aspects, starts a new scene
    and refreshes everyone for a new session.
  - **Fate's conflicts on the combat tracker:** turn order without dice
    (Notice, or Quick), attacks against defences in shifts, boosts on ties,
    stress boxes and consequences, NPCs (nameless, supporting, main) taken
    out, a player's hit taken the way they choose, conceding for fate points.
  - **The party sheet's** Milestones tab gives the party a minor, significant
    or major milestone; parcels hand out things (no coin), written into each
    character's extras.
- **Ironsworn and Ironsworn: Starforged come with Kraken.** Two new rulesets,
  *Ironsworn* (with *Delve*) and *Starforged*, on one engine, played from
  Shawn Tomkin's CC BY 4.0 moves, assets and oracles (an unofficial
  adaptation; the CC BY-NC-SA rulebook text is not included). Each comes
  with a Reference (Kraken's own short rules chapters, every move, asset and
  oracle), a GM's book of foes (Ironsworn's are Kraken's own; Starforged's
  sample foes; Delve's site themes and domains) and a starter scenario with a
  map (*The Cinder Barrow*, *The Silent Hulk*).
  - **The wizard follows each game's steps:** stats 3, 2, 2, 1, 1; three
    assets (Starforged: two paths, the Starship and one more); a background
    vow; bonds, or a first connection; an inciting vow; what you carry.
  - **The sheet:** stats, health, spirit and supply (shared by the party),
    momentum with its maximum and reset, debilities or impacts, the
    initiative (in control); every move on the Moves tab, rolled in front of
    the table (d6 + stat + adds, at most 10, against two d10: strong hit, weak
    hit, miss, matches; a die cancelled by negative momentum). What the
    outcome plainly does happens by itself, its choices become buttons, and
    **Burn momentum** is offered when it would do better. Vows, journeys,
    expeditions, fights, connections and sites as ten-box progress tracks
    (marked by rank, rolled against, fulfilled for experience); bonds
    (Ironsworn) or the legacy tracks (Starforged: experience from them);
    assets bought and upgraded with experience.
  - **The Oracles window** (everyone's: these games are often played without
    a GM) rolls any table, and Ask the Oracle; **Delve Sites** (the GM's)
    rolls a site's features and dangers from its theme and domain.
  - **The combat tracker** shows a foe as its rank and progress track (no hit
    points): Strike and Clash mark it from the sheet, the GM marks it or
    inflicts its harm from the tracker, End the Fight (Take Decisive Action)
    rolls against it.
  - No money: a parcel's **Supply** fills the shared supply meter.
- **Forged in the Dark comes with Kraken.** Make a campaign with the *Forged
  in the Dark* ruleset and play a crew of scoundrels with nothing else
  installed. It is based on Blades in the Dark (John Harper, One Seven Design)
  through its System Reference Document (CC BY 3.0), with three books:
  *Forged in the Dark: Scoundrel's Handbook* (every player chapter, seven
  playbooks, six crew types, the items), *Forged in the Dark: Game Master's
  Guide* (the faction game, entanglements, magnitude, rituals, crafting,
  cohorts) and a starter score, *The Brine Street Job*, with a map of its
  counting-house (walls and doors), its factions, people and clocks.
  - **Rolls as the game has them:** a pool of d6s on the table's dice, the
    highest die read (two 6s a critical; with no dice, two dice and the
    lowest). Action rolls show the GM's **position** and **effect**; a
    teammate can **assist** (+1d, 1 stress), you can **push** yourself
    (+1d or +1 effect, 2 stress) or take a **Devil's Bargain**. Resistance
    rolls cost 6 stress less the highest die. Stress past the last box is
    trauma; the fourth trauma retires the scoundrel.
  - **The sheet** has every field: actions and attributes with their xp
    tracks, stress and trauma, harm and its penalties, the healing clock,
    armor, load and items, coin and stash, special abilities and advances,
    friends and rivals, long-term projects, and the downtime activities.
  - **The character wizard** follows the book: playbook, heritage,
    background, four action dots, a special ability, a friend and a rival,
    a vice and its purveyor, a name, an alias and a look.
  - **The crew** is the party sheet's new **Crew** tab: made with its own
    wizard (type, reputation, lair, hunting grounds, ability, upgrades,
    contact), then Tier, hold, rep and turf, heat and wanted level, coin and
    vault, crew xp, upgrades, cohorts, the claim map and faction status.
    Parcels pay out in coin; the party's XP award marks each scoundrel's
    playbook xp.
  - **The Score panel** takes the Combat button's place (the game has no
    initiative): the phase, position and effect, the plan and its detail, the
    engagement roll, fortune rolls, group actions, payoff, heat,
    entanglements, and the start and end of downtime.
- **Progress clocks for every table.** A **Clocks** window (and a strip in
  the top bar that every seat sees): 4, 6 or 8 segments (2 to 12), danger,
  racing, linked, tug-of-war, mission, project and faction clocks, kept for
  the GM until shown. An action roll can tick one by its effect.
- **D&D 5E plays with nothing else installed.** Kraken now ships the System
  Reference Document 5.2.1 as three books for a D&D 5E campaign, made from
  the SRD's own PDF:
  - *SRD 5.2.1 Player's Rules*: every rules chapter to read, and the 12
    classes (each with its subclass and its features to level 20), 9 species
    with their lineages, 4 backgrounds, the feats, all the equipment and 339
    spells for the character wizard and the sheet. Spells that roll play on
    the Combat Tracker: Fire Bolt's attack, Fireball's save for half, Cure
    Wounds, Magic Missile's darts, Bless's d4 and 189 more.
  - *SRD 5.2.1 Creatures*: all 330 monsters and animals, their attacks rolling
    on the tracker.
  - *SRD 5.2.1 Magic Items*: the 258 magic items and their rules.

  Make a D&D 5E campaign and the three are on its shelf; your own 5E books
  sit beside them. Each book carries the SRD's licence notice (CC BY 4.0).
- **5E sheets:** a Barbarian or Monk without armor gets Unarmored Defense
  (10 + DEX + CON, or + WIS for a Monk without a shield). A Monk is proficient
  only with martial weapons that are Light, a Rogue with those that are Finesse
  or Light, as the SRD 5.2.1 says.
- **Cairn, Second Edition comes with Kraken.** Make a campaign with the
  *Cairn* ruleset and play it with nothing else installed: Yochai Gal's game
  (CC BY-SA 4.0) with its *Player's Guide*, *Warden's Guide* and the adventure
  *Trouble in Twin Lakes*, made from the official text.
  - **The character wizard follows the book:** a background rolled on the d20
    (or chosen), a name from its list, its starting gear and a roll on each of
    its two tables; STR, DEX and WIL on 3d6 with one swap; Hit Protection 1d6;
    the traits, a Bond, the age and (for the youngest) an Omen; 3d6 gold
    pieces to spend at the Marketplace. Every die is rolled in front of the
    table.
  - **The sheet:** saves (a d20 at or under; a 1 always succeeds, a 20 always
    fails), HP and Armor, the ten inventory slots (bulky two, petty none, four
    on the body and six in the backpack; a full inventory takes HP to 0),
    Fatigue, rest (a short rest, a night's rest, a week with a healer),
    deprivation, spellbooks (a Fatigue each cast), scrolls and relics, the
    traits, Bond and Omen, and a **Growth** tab instead of experience: Scars,
    what has changed, Downtime milestones.
  - **Cairn's combat on the tracker:** the PCs act first, each saving DEX to
    act in the first round; attacks always hit (impaired d4, enhanced d12, two
    weapons keep the best, blast, detachments); damage past Armor comes off HP
    and then STR, with a STR save against Critical Damage; HP taken to exactly
    0 rolls on the Scars table; morale (WIL) at the first casualty and at
    half; several attackers on one foe keep the highest die.
  - **The party sheet** hands out gold pieces, and its XP tab is the party's
    Growth: Cairn has no experience points.
- **Basic Fantasy comes with Kraken.** The free *Basic Fantasy Role-Playing
  Game, 4th Edition* (Chris Gonnerman, CC BY-SA 4.0) is a new ruleset on the
  campaign screen, with its books and a first adventure, so a table can play it
  with nothing else installed:
  - **The character wizard follows the book:** 3d6 in order on the host's
    dice, a race whose limits the scores meet, a class it may take (the Elf's
    Fighter/Magic-User and Magic-User/Thief too), the hit die, 3d6 x 10 gp and
    a shop that greys out what the class may not use, a Magic-User's first
    spell, name and alignment.
  - **The sheet** works out Armor Class, the attack bonus, the five saving
    throws, movement, thief abilities and spells a day; saves, ability rolls,
    thief abilities and loyalty roll from it; level up rolls the hit die to
    9th level and adds the fixed hit points after. Humans get +10% experience.
  - **The combat tracker** plays its rules: d6 initiative, highest first; d20
    + attack bonus against ascending AC; monsters attack by hit dice; dead at
    0; **Turn undead** for clerics (2d6 hit dice) and a **Morale** button for
    monsters.
  - **Books:** the *Basic Fantasy Player's Handbook* (rules chapters, 4 races,
    6 classes, 105 spells, 85 items), the *Basic Fantasy Game Master's Guide*
    (245 monsters, 135 magic items, treasure and the GM's chapters) and *The
    Mill at Hob's Ford*, a first adventure written for Kraken (goblins under a
    village mill, and what they woke; two maps with walls and doors, three
    treasure parcels). The books stay under CC BY-SA 4.0, with the notice on
    each one's first page; no art from the book is included.

## 0.1.0-alpha.87: Two fixes from the screenshot shoot

- **A read-aloud bubble leaves on time.** It could stay over the map for
  minutes, because its timer started again whenever a map window opened or
  closed. It now counts from when the words came, and leaves after the time it
  takes to read them. Joining a table clears any old bubble.
- **The Message of the Day opens only as a player joins.** It used to pop up on
  every player's screen whenever the GM changed it during the game.
- **The README** now has 24 full-screen screenshots, each explained.

## 0.1.0-alpha.86: Back really goes back

- **Back and Round back now undo the turn change** on the combat tracker,
  rather than only moving the arrow and the round number:
  - effects that ran out come back, with their rounds;
  - durations that counted down go back up;
  - ongoing damage, and the hit points the dying lost, are healed;
  - death saves and cleared targets go back as they were.

  Whatever happened during the turn stays: an attack, damage you put on by
  hand, a new effect. Press Next again and it runs normally, so nothing
  counts twice. The chat says what came back. Kraken keeps the last 40 turn
  changes of the sitting, so you can step back several times. FG can't do
  this: its tracker keeps no history.

## 0.1.0-alpha.85: At the table

- **Your turn, unmissable.** When a player's turn comes round in combat, a
  banner sweeps across their screen and a bell rings. Each player chooses which
  in **Settings > You at the table**.
- **Your colour, everywhere.** In **Settings > You at the table**, each person
  picks a colour. It rings their tokens, and colours their pings and their
  drawings, so everyone knows who is who.
- **Shapes on the map, for everyone.** The pen draws free lines, straight
  lines, **arrows** (direction and aim), **squares**, **circles** (from their
  centre) and **cones** (from their point). Each shape is measured in feet as
  you draw it, drawn in your colour, and resized by dragging its two handles.
- **The combat tracker's corrections:**
  - **Back** returns to the previous turn;
  - **‹ Round ›** moves the round back or on;
  - click a row's arrow space, or drag the turn arrow onto a creature, to make it their turn.

  **Next turn** and **Next round** still run the rules (durations count down
  and expire, ongoing damage, start-of-turn effects). The corrections only move
  the counter and the arrow, so fixing a mistake never applies anything twice.
- **Death markers** (FG's). A creature that dies leaves a marker where it
  stood: blood in its colour, a skull, a tombstone, bones or a scorch mark.
  **Settings > Death Markers** picks a set for each creature type of your game
  (undead start violet, constructs black). Right-click a marker to remove it.
- **The Calendar** (FG's, with your Kraken Calendar Notes):
  - each game has its own calendar: Greyhawk for AD&D, 3.5E and C&C, Harptos
    for 5E, Golarion, Traveller's Imperial date, and Kraken's own for
    Descending Darkness and Apeira Astra;
  - the GM sets the date and time, moves the day on, adds 8 hours for a rest,
    and says the date in chat;
  - anyone writes notes on a day. A player's note is signed in their colour; a
    GM's note is shown to the players or kept private.
- **The Message of the Day** (FG's): the GM's words and links (a map, an NPC,
  a page). It opens on each player's screen as they join.
- **Read aloud** (FG's boxed text). An adventure's boxed text has a button for
  the GM: the words go to chat and appear over everyone's map as a speech
  bubble.
- **Chat into notes:** drag any chat line into a note, or onto Player Notes to
  start a new one.
- **Hex grid on black, and more game-table wallpapers.** The **Tabletop** set
  has hex grids (slate, black), a battle mat, a dungeon map and an old world
  map. The **Sci-Fi** set has an amber hex grid, a star chart and starship deck
  plating. Big pictures now show at their own size, as FG's desktop does. Five
  sci-fi **background decals** too. The plain Patterns set from alpha.84 is gone.
- The map's Lock button is an icon only; its tooltip says whether it's locked.

## 0.1.0-alpha.84: Dice towers, dice packs, and your Kraken VTT folder

- **The dice tower has a menu.** Right-click the tower on the table: **Lock
  it where it stands** (a padlock; dragging no longer moves it, a click still
  turns it on and off), **Fix it at** an exact x,y (put there and locked), turn
  it on or off, and, for the GM, **Change its look…** or **Dock it in the
  chat**. Each screen keeps its own place and lock.
- **The tower comes alive when you hold dice over it,** on or off: the dice
  tumble twice as fast and the door blazes. Before, only a click lit it.
- **Tower looks, chosen by the GM for everyone:** six drawn towers (Castle
  stone, Ironbound oak, Obsidian runes, Frost spire, Clockwork brass, Bone
  ossuary), the **Kraken Lighthouse** from your Fantasy Grounds Kraken Ocean
  Theme (dark when off, lit when on, as in FG), and five painted towers (Wizard
  Spire, Dwarven Forge, Haunted Belfry, Elven Birch, Dragon Skull). Add your
  own picture, with a `lit` twin if you like.
- **Dice packs.** A folder (or .zip) with `dice.json` and its pictures, dropped
  in the Dice folder, adds dice sets for everyone at the table. Sets can wear
  pictures on their faces, with a glowing part. The **Kraken Sea Glass**
  example comes with the folder.
- **A Kraken VTT folder you can find:** `DocumentsKraken VTT` holds a folder
  for each kind of thing you add: Packs, Dice, Dice Towers, GM Icons, Background
  Decals and Wallpapers. Each has a README saying what goes in it and how to make
  one. `AGENTS.md` explains the same for an AI agent. What you added before is
  copied in. **Settings > Kraken VTT Folder** opens it.
- **Eight new desktop wallpapers** (Patterns): deep sea slate, tooled leather,
  Kraken damask, star field, ship deck, dragon scales, old parchment and
  engraved waves, all seamless.
- **Checked: the map editor is the GM's alone.** A test player has no Lock,
  preview, editor or pins on a shared map, and the host refuses a player's
  walls and lights even when they are sent behind the interface's back.

## 0.1.0-alpha.83: Updates

- **Kraken updates itself.** When it starts, it looks once for a newer
  release on GitHub. If there is one, the start screen (and only the start
  screen, before a campaign is opened) says so, with what's new: **Download**,
  then **Restart and install**. Nothing about updates ever appears during a
  game, Kraken never looks again while it runs, and it never downloads or
  installs while a campaign is hosted. The download is checked against its
  SHA-512 before it can be installed.
- The Linux AppImage updates the same way; the .deb is installed by hand.

## 0.1.0-alpha.82: A stray table map no longer comes back

- **Fixed: a table map from a book that is not active kept coming back**
  when a campaign was hosted (a map saved by its book file's Windows path was
  taken for the GM's own picture). A book's map now comes back only while its
  book is active, however it was saved; otherwise it is forgotten. Checked on
  a copy of the campaign it happened in, in the built app.

## 0.1.0-alpha.81: The image window, and Assets

- **The image window works as Fantasy Grounds' does, in Kraken's own way:**
  its corner holds **Locked / Unlocked** (unlocked: the editor at the side),
  the **player vision preview** (what the players see: their tokens' sight,
  the light and the dark) and **Tools**, which shows or hides the tool strip.
  Locked with the tools hidden, the picture alone.
- The tool strip adds the **navigation pad** (pan and zoom by buttons) and
  **pins** shown or hidden, beside zoom, fit, ping, draw and erase.
- **Share, or not:** an image you open says *Not shared · Share*; the table's
  map says *Shared*, and a click stops sharing it (the players see no map)
  until you share it again.
- **Assets** (Library > Assets): every picture of your active books and art
  packs by folder, records or not (an art pack's props too). Preview one to
  **Make it a map** (it joins Images under *This campaign* and opens to edit),
  **Share** it, or **Set it as the background**.

## 0.1.0-alpha.80: Only active books; a closed map stays closed

- **Only the books active in the campaign give their maps, pictures and
  records** (as Fantasy Grounds loads a module): opening a map, the Library,
  reading a book and the agent's tools all refuse a book that is not active.
  In Modules, an inactive book's title says to make it active first.
- **A table map from a book no longer active is not brought back** when you
  host the campaign again.
- **A table map whose window you closed stays closed** when you host again
  (it is still the table's: open it from where you see it).
- The image window's bar names the book, never a file's path.

## 0.1.0-alpha.79: Every picture opens its image; an external dice tower; Internet hosting

- **Every picture opens its image, wherever you click it** (the GM): a
  picture on a book's page, in its Images & Maps tab, in Images, the Library
  or a quick slot opens the image window, its one master, to share, edit and
  play test. A book's map opens as the map with its walls (The Caves of Chaos
  with its 4,916), even where the page also shows a handout of it; any other
  picture opens as an image of its own. Players still see only what is shared.
- The GM's **Map** button along the top of the sidebar is gone (maps open from
  where you see them, and the map window comes to the front); players keep it.
- **External dice tower** (the GM's Settings): the dice tower stands on the
  table apart from the chat, for every seat (drag it anywhere; each screen
  keeps its place). A little stone tower: dark when off, its door glowing and
  dice tumbling inside when on. Click to turn it on or off; drop dice on it.
  Unticked, it is docked in the chat as before.
- Hosting's **Cloud** choice is now called **Internet** (players anywhere,
  once the port is open on your router): there is no rented cloud server.

## 0.1.0-alpha.78: Map Studio, Kraken's map maker

- **Map Studio is part of Kraken** (the pen along the top of the sidebar):
  paint art from Kraken's art pack, Battle Map Forge's, and your own Fantasy
  Grounds art packs and Dungeondraft packs; walls, doors and windows with art
  along them; lights and time of day; weather with masks; traps and regions;
  a dungeon generator; play testing.
- **Open in Map Studio** on any image (its image window's bar) opens it with
  its walls, doors, lights and weather. **Save to Kraken** writes them back
  into the image, and what you painted becomes its picture, wherever the
  image is opened. Opened again, it is as you left it.
- **Settings > Map Studio art** (the GM's): point Map Studio at your own
  Dungeondraft pack folders and art pack folders; nothing is assumed.
- It makes maps for Kraken only: exporting to Fantasy Grounds or Foundry
  stays with the stand-alone Map Studio.
- **The map window comes to the front when it opens** (a map put on the
  table, an image opened from Images, a book or the Library), as Fantasy
  Grounds' image windows do; clicking another window brings that one forward.

## 0.1.0-alpha.77: Images, as in Fantasy Grounds

- **Campaign > Images** lists every picture of every active book, maps and
  handouts. A click opens it in the image window.
- **One master per picture:** its walls, doors, lights, paint, effects and
  tokens are kept in the campaign, and Images, the book's pictures, the
  Library and the table all open that same image.
- **An image you open is yours alone** until you choose **Put in play**; the
  players keep their map meanwhile.
- **Lock / unlock:** every picture has **Unlock to edit**, and the map
  window's **Locked / Unlocked** button switches between editing and play.
- **Play test:** a test token on the image, seen as a player sees it (walls,
  doors, light). Drag it to find problems; End play test removes it.

## 0.1.0-alpha.76: The ruleset picker

- **The ruleset picker uses the whole screen:** it fills as many columns as
  the window holds (six at 1920 wide), each ruleset's blurb in three lines,
  the chosen one's full description below. A search box appears once there
  are many rulesets.
- **An emblem for each ruleset**, Kraken's own, on the tiles and in the
  campaign list. Put a picture of your own (a logo from your books) in
  `assets/rulesets` in your Kraken data folder, named as the ruleset, and it
  shows instead, on your computer only.
- D&D 3.5E and 5E are described as played from your own rulebooks, not "the
  SRD" (an SRD is just one of the books you may make active).

## 0.1.0-alpha.75: Dice and macros on the quick slots; Modules and Books apart

- **Dice in your hand, as in Fantasy Grounds:** right-click a die and pick how
  many. The dice follow the pointer. Click the table to throw them, the tower
  to roll there, or a quick slot to keep them there. Right-click or Escape
  puts them back. A die dragged from the tray onto a slot works too.
- **Macros:** type `/roll 4d6k3` (or any chat line) and drag the hand beside
  the chat's entry onto a quick slot; the slot runs it again.
- **Number keys** use the quick slots: 1 to 9, then 0 (not while typing).
- **A right-click on a quick slot opens its menu** (use, rename, clear). It
  no longer empties the slot by itself.
- **Modules and Books are two windows, as in Fantasy Grounds:** Modules has
  every module for the game (Activation, Packs); Books has only the active
  books.
- **Fixed:** a window popped out of the main window could end up out of
  sight, leaving its sidebar button lit and doing nothing (Modules after a
  drag to a quick slot). The button now closes it, a window of its own always
  opens on a screen, and Modules and Books remember their places apart.

## 0.1.0-alpha.74: Every book a Kraken pack

- **Kraken's own books ship as Kraken packs** (`.kpack`), the same files as
  your own: the app holds no book in any other form. Descending Darkness's
  and Apeira Astra's six books load from them like any pack you copy in.
- **A clean computer needs only the packs.** Install Kraken, copy `.kpack`
  files into `Documents\Kraken VTT\Packs` (on Linux,
  `~/Documents/Kraken VTT/Packs`), and the books are there: no Fantasy
  Grounds, nothing else. Packs copied in while Kraken is open show up without
  a restart.
- The format is written up in [docs/kraken-pack-format.md](docs/kraken-pack-format.md).

## 0.1.0-alpha.73: Kraken's own games illustrated

- **Descending Darkness and Apeira Astra's books have pictures throughout:**
  every creature and threat in the Bestiary and the Dossier has its picture on
  its page; every kin, class, origin and path has its portrait; each Player's
  and Crew Handbook opens on its cover; and thirteen new paintings illustrate
  the rules chapters (light and dread, resting, fighting, dying, spells and
  backgrounds; salvage, vacuum, the ship, ship combat, the crew and combat).
- Books' pages can carry a picture above their text (a game's book source
  says `blocks: pictured(text, picture, caption)`).

## 0.1.0-alpha.72: The Library, homebrew adventures, your decals

- **The Library** (the sidebar's Adventures) has each kind in its own tab:
  **Maps**, Encounters, NPCs, Parcels, Tables. The Maps tab shows each map as
  a picture; click one to see it large (for your eyes only), then **Put on the
  table** (that map alone, with its walls, doors, lights and pins) or **Show
  the players the picture**. **All maps to the table** is still there.
- **All** in the Library's module list: every active adventure's maps,
  encounters, NPCs, parcels and tables together, under each adventure's name.
- **Homebrew adventures:** a module with story entries is an adventure,
  whatever it is called, so its story shows in Story (a GM's own module, named
  without "adventure" or "module", showed its pictures but not its story).
- **Your decals:** your own Fantasy Grounds background decals (the Kraken
  emblems for AD&D 2E, D&D 3.5e, D&D and Castles & Crusades) copied into
  Kraken's assets, and a game's own decals kept in a folder named for it
  (assets/decals/D&D 3.5e/) show under that game's filter.
- Fixed: a map put on the table from a book read from a pack or a renamed
  module was named by its file on disk (shown in the map's window, and a map
  pin then opened an empty book).

## 0.1.0-alpha.71: Your FG character wizards, every ruleset played end to end

Every ruleset's character wizard is now the one built and tested in Fantasy
Grounds, page for page, art and words included; and every one of Kraken's
eight rulesets passes an end-to-end run of a whole game, from the GM's app and
a player in Chrome to experience and treasure after a fight.

### Character wizards

- **Traveller:** the GM's KrakenCharWizardMGT2 itself (its term engine and
  career tables) runs inside Kraken: characteristics rolled and swapped,
  species, background skills, careers a term at a time (qualification,
  survival, events, mishaps, commissions, promotions, ageing), mustering out
  with cash and benefit rolls, benefit items chosen, medical bills,
  Connections and skill packages, then a shop with the cash left. Every roll is
  the table's, in chat. Kraken reads the extension from FG's extensions folder
  and keeps a copy beside the packs, so it works on a computer without FG; the
  extension is never shipped with Kraken. Only the GM may re-roll the
  characteristics, as in FG. The invented career tables of alpha.69 are gone.
- **D&D 5E and Descending Darkness:** FG 5E's wizard, tab by tab (Species,
  Class, Abilities, Background, Equipment, Commit), each tab marked until its
  choices are made. Abilities by standard array, point buy or 4d6 drop the
  lowest (the host's dice); background +2/+1 or three +1s; Ability Score
  Improvements or feats; class and background kits A/B/C with their coin, or a
  Legacy class's rolled wealth. Descending Darkness's classes and backgrounds
  have kits in gold crowns; a kin limits the classes.
- **D&D 3.5E:** the GM's KrakenCharWizard35E, eleven pages (Abilities, Race,
  Class, Languages, Alignment, Skills, Feats, Gear, Spells, Details, Commit):
  the GM's ability methods and roll lock, the low-score reroll house rule,
  multiclass plans, skill points and rank caps, feats with their
  prerequisites and targets, starting gold spent in the class's storefront,
  spells known, a cleric's deity and domains, a wizard's school and familiar.
- **AD&D 2E:** the GM's KrakenCharWizard2E: Abilities by the PHB's Methods I to
  VI with 18/xx Strength, Race, Class (level limits, multi- and dual-class,
  specialist wizards), Kit, Alignment, Equipment (starting wealth by class
  group, a shop of what the class may use), weapon and nonweapon
  proficiencies, Spells, Commit. The GM's options are in Settings.
- **Their art and words:** each page shows its picture faint behind it, as
  in FG. The 2E wizard's Race and Class pages show the chosen race's and
  class's portrait and the extension's own narration, and Alignment its
  descriptions, read from the extension at run time. Traveller's pages have
  their art and an Instructions panel from the extension's own text.
- **Apeira Astra:** a shop in the crew wizard (the Crew Handbook's gear at its
  price in credits, paid from the Path's credits), and "Roll 2d6 each" on the
  host's dice in chat.

### At the table

- **Share with players** on the map window (FG's Share): the map opens on
  every player's screen, even where a player closed it.
- **New** on the GM's NPCs, Items and other lists (FG's +): a new record,
  opened to fill in. A Traveller NPC opens on its own sheet: the six
  characteristics, skills, armour, weapons from Kraken's list and notes; its
  hits and attacks are worked out as the tracker uses them.
- A parcel's coins are the ruleset's money: MCr and Cr for Traveller (a
  megacredit lands as a million credits), Cr for Apeira Astra, gold crowns for
  Descending Darkness.
- **Add an item** on the sheet's Inventory tab (FG's +), for games with no
  wizard of their own.
- **A natural 20** on the 3D dice plays a bugle's "Charge!" as it flares gold,
  and **a natural 1** a sad trombone (wah wah wah-waaah) as it flares red, for
  everyone who sees the dice land. Made on the spot, no sound files; they
  follow your dice sound and volume, and the flare's switch in Dice.

### Books, as Fantasy Grounds reads them

- A page's link to a record the book holds opens it in a window: creatures,
  spells, items, classes, races, feats, skills, tables, encounters (the
  campaign's own copy when the book is active). Links inside a record's text
  work too.
- FG's tables show as tables (their roll and columns), and equipment lists
  (a 5E Armor Table, Weapons Table) as their sections.
- Records kept inside a book's lists are found (a 5E book's races, classes,
  backgrounds, monsters): the legacy SRD books' dead links all work now.
- The 3.5E Monster Manual's creature pages (645 of them, kept in a category)
  open; a 3.5E rulebook's tables are read.
- Web links open in your browser; superscripts and line breaks typed into a
  book's text read as such.
- Older maps (FG modules that mark a map by its grid size alone) open on the
  table: The Secrets of Skyhorn Lighthouse's four maps.
- Kraken packs are made in a new format; an older pack gives way to its FG
  module until it is made again (Books, Packs).

### Fixed

- The Traveller wizard's Careers page crashed in current Chrome.
- From a review of the new code: a player could send the Traveller wizard
  steps its pages never offer (free items, extra Connections, skipping
  medical bills); benefit items could change if a book was activated
  mid-wizard; a wizard could wait forever for a roll the host never answered;
  New on C&C's Classes and Races made a broken record; a malformed price let a
  purchase through; 2E prices of more than one coin ("2 gp 5 sp") read wrong;
  Library maps of a book named by its title failed; the Apeira Astra wizard's
  skills were squeezed out of sight by a long shop, and its Finish button out
  of reach.
- The installer now carries the Lua engine the Traveller wizard and the
  extensions' words need.

## 0.1.0-alpha.70: Ships on the map, and their deck plans

- Ship tokens: each of Kraken's six designs has its own top-down picture, and
  a new ship takes its design's. **On the map** (the ship's sheet) puts its
  token on the open map, 1 to 3 squares by its tonnage.
- Range from the map: with both ships' tokens on the map, a shot's range band
  is read from the squares between them (alongside, then 1, 3, 8, 20, 50,
  beyond); the GM can still pick a band.
- Deck plans: **Deck plans** (the ship's sheet) draws the ship's decks as maps
  and opens them: the bridge forward, staterooms for the crew (and a trader's
  passengers), the galley, a medbay, turrets for its guns, armoury and cells
  on warships, an airlock with an outer door, holds, small craft and vehicle
  bays, sealed fuel tanks, engineering aft, and a lift on the same square of
  every deck; with their walls and doors, 1.5 m squares. The same ship gets
  the same plans every time, so tokens placed on them stay.

## 0.1.0-alpha.69: Traveller's lifepath

- The Traveller wizard is now the game's own character creation, term by
  term, every roll the table's dice: six characteristics rolled on 2D and
  arranged; background skills (3 + EDU DM); a university or a military academy
  (or neither); then careers: qualification (or the draft, or the Drifters),
  basic training, a skill roll each term on the table you choose (Personal
  Development, Service Skills, your assignment's Specialist table, Advanced
  Education, Officer), survival or a mishap, an event, a commission or
  advancement (with the rank's skill and another roll), aging from the fourth
  term, prison when a roll says so; and when a career ends, its benefit rolls
  (cash or benefits). The log keeps the whole life; the Traveller is built
  from it, with the weapons and armour its benefits gave.
- Thirteen careers with three assignments each: Agent, Army, Citizen, Drifter,
  Entertainer, Marine, Merchant, Navy, Noble, Rogue, Scholar, Scout, and
  Prisoner. Their tables (skills, ranks, events, mishaps, benefits) are
  Kraken's own, in the game's shape; your Traveller books are the game's.

## 0.1.0-alpha.68: Starships

- Starships for Traveller and Apeira Astra: **Starships** in the sidebar. The
  GM makes a ship from one of Kraken's six designs (Courier, Free Trader,
  Salvage Tug, Patrol Cutter, Fighter, Corsair) and can change anything: hull,
  armour, Thrust, Jump, sensors, computer, weapons (pulse and beam lasers,
  particle beams, missile racks, railguns, mass drivers), critical hits.
- The crew take stations with their own characters: the helm, each gun,
  sensors, engineering, the captain's chair.
- Ship combat on the tracker: a ship's initiative is 2d6 + its pilot's Pilot +
  Thrust; a gunner fires at a ship at a range band (2d6 + Gunner (Turret) and
  DEX in Traveller, Gunnery and Intellect in Apeira Astra, + the weapon's DM +
  fire control + the range, against 8); the damage + the Effect, less armour
  and AP, comes off the hull; an Effect of 6 or more that does damage is a
  critical hit on a system (sensors, power, a weapon, armour, the hull, the
  drives, the crew, the computer), each one worse; a ship is destroyed at 0.
- The Apeira Astra Crew Handbook has a Ships chapter: your ship and ship
  combat.

## 0.1.0-alpha.67: Traveller

- A new ruleset: **Traveller** (Mongoose Traveller 2nd Edition, as FG's MGT2
  ruleset plays it). Kraken's own code for its mechanics; your Traveller books
  (FG MGT2 modules or packs) add their content.
- The Traveller wizard: name, species, homeworld, the six characteristics (2d6
  each, rolled or typed), a career and its terms (age 18 + 4 a term) and rank,
  skills and specialities with their levels, a kit from Kraken's weapon and
  armour list, credits. A human Traveller gets one of Kraken's science fiction
  portraits by career.
- The Traveller sheet: the UPP, characteristics and DMs (a wounded one's
  current value), skills and specialities, tasks from any number (2d6 + DM +
  skill against Simple 2 ... Formidable 14, a DM, a Boon or a Bane; the
  Effect said), untrained -3 less Jack-of-all-Trades, weapons with their
  traits and AP, armour.
- The tracker plays Traveller: initiative 2d6 + the better of DEX and INT DM;
  attacks 2d6 + skill + DM against 8, the Effect added to the damage, armour
  taken off less the weapon's AP; damage off Endurance, then Strength, then
  Dexterity (Endurance and one more at 0 unconscious, all three dead); an
  animal's Hits; characteristic checks by a creature's current values.
- Apeira Astra: a sheet's Boon or Bane now reaches the dice (it was dropped on
  the way to the host), and the tracker's checks offer its own six
  characteristics.

## 0.1.0-alpha.66: dice that stay as long as you say, and knock each other

- Settings (the GM's): **Dice stay on the table for** a number of seconds
  before they fade, from half a second to a minute (a slider up to 15, or type
  it). Every seat's dice follow it. It was fixed at 2.6 seconds.
- Dice from different rolls no longer pass through each other or settle
  inside or on top of each other: a new throw knocks against the dice already
  on the table, rolling or at rest, and comes to rest beside them.

## 0.1.0-alpha.65: 2E turning undead and Krits & Fumbles

- Turning undead in AD&D 2E: a cleric (or a paladin from 3rd level, as a
  cleric two levels lower) has a **Turn undead** button on its turn. One d20
  against the turning table for each undead's type (by its name, else its hit
  dice), 2d6 undead affected, the weakest first; turned undead flee for 3d4
  rounds, destroyed ones die.
- Your Krits & Fumbles 2E book in the tracker: make it active and a natural
  20 that hits rolls its Critical Hit table, a natural 1 its Fumble table; a
  complication rolls the table for the attack's kind (slashing, piercing,
  bludgeoning, missile, natural). What the row says is put on the tracker:
  extra damage, maximum damage or an extra die on the next damage roll, AC and
  to-hit penalties, an opening that gives the next attacker +2, prone, a save
  or fall prone, a lost attack. The rest is left to you, with the row's text
  in chat. The Krits & Fumbles settings (how often, apply or chat only, PCs
  and NPCs, who sees) work for 2E too.

## 0.1.0-alpha.64: AD&D 2E

- A new ruleset for your AD&D 2E books. Pick **AD&D 2E** for a campaign and
  its shelf holds your 2E adventures and references (B1, B2, B6, Greyhawk,
  the pregens...), from Fantasy Grounds modules or Kraken packs.
- The 2E character wizard: race (human, dwarf, elf, gnome, half-elf,
  halfling), class (fighter, paladin, ranger, cleric, druid, thief, bard,
  mage) or a multi-class (fighter/thief, fighter/mage/thief...), level and
  scores, a warrior's exceptional Strength (18/76). Or take one of your
  books' pregenerated characters as it is.
- The 2E sheet: each ability's table (hit and damage, reaction and defense,
  system shock, bonus spells...), THAC0, descending Armor Class (rear, no
  shield), the five saving throws, weapons' damage against Small/Medium and
  Large with speed factors, weapon and nonweapon proficiencies, thief and bard
  skills by points, priest and wizard spells a day. Click to roll a save, an
  ability check (d20 under the score) or a thief skill (d100).
- The combat tracker plays 2E: d10 initiative, the lowest first; attacks
  against THAC0 - AC (a natural 20 hits, a 1 misses); damage by the
  target's size; a creature's whole round (claw, claw, bite) in one click; a
  warrior's 3/2 and 2/1 attacks; saves against the five numbers; a creature
  dies at 0, a character is dying from 0 (a hit point a round) until someone
  binds the wounds, and dead at -10.

## 0.1.0-alpha.63: every book as a pack

- The rest of the GM's own conversions and the free SRD rules can be packs
  too: the SRD 5.2.1 and the 2024 free rules, the AD&D 2E B-series and
  Greyhawk, Mystara, Kraken's own 5E books.
- A Worldbuilding campaign reads the books of games Kraken has no rules for
  yet (Pathfinder, Savage Worlds...): their pages, story and maps with walls.

## 0.1.0-alpha.62: Kraken packs and D&D 3.5E

**Kraken packs: your books without Fantasy Grounds**

- Books has a **Packs** tab: each of your Fantasy Grounds books becomes one
  Kraken file (`.kpack`) with its pages, records, maps (walls, doors and
  lights too) and pictures, in `Documents/Kraken VTT/Packs`. Copy that folder
  to another computer and the books open there in Kraken, with no Fantasy
  Grounds and no .mod files. Make one, or all of a game's at once; a 400 MB
  book takes about 7 seconds.
- Kraken reads a pack anywhere it reads a book: the Books window, activation,
  the Library, story, encounters and maps. If the FG module is newer than its
  pack, the module is read until you make the pack again.

**D&D 3.5E**

- A new ruleset for your 3.5E books: the 3.5E character wizard and sheet
  (abilities, Fortitude, Reflex and Will, AC with touch and flat-footed, base
  attack and grapple, skills by ranks, feats, spells per day, gear).
- The combat tracker plays 3.5E: d20 initiative, criticals by threat range and
  confirmation (damage rolled x2, x3, x4), full attacks with every iterative
  bonus, saves against a DC, and Disabled at 0, Dying at -1 to -9 (10% a turn
  to become stable), dead at -10.
- Fixed: a C&C creature's attacks written "Pole arm (1d10) or dagger (1d4)"
  were read as one attack; "or" and "and" now split them.
- A 3.5E Player's Handbook's classes, races, feats, skills, spells and gear,
  and a Monster Manual's creatures, come into the campaign when the book is
  made active.

## 0.1.0-alpha.61: the alpha.60 audit's fixes

A blind audit of the whole app (the table server, combat, maps and saving)
found these; each is fixed and checked (`scripts/check-security-fixes.mjs`,
`check-combat-fixes.mjs`, `check-map-fixes.mjs`).

**The table and your files**

- One malformed request could crash the table and drop every player. It is
  now answered with an error and the table plays on.
- A player could read pictures from anywhere on the GM's computer, or from an
  adventure not shared with them, through a note's picture. Pictures now come
  only from inside a module, and a player's own records only from modules
  shared with them.
- A damaged save (a power cut, a file held by OneDrive) opened as an empty
  campaign, and quitting wrote the empty one over the real one. Saves now keep
  the previous copy, read it when the newest is damaged, and refuse to open
  rather than lose a campaign.
- Five wrong passwords and that address waits before it may try again. New
  account passwords are at least 6 characters. Another website's page cannot
  open a seat at your table. Names starting with `@` are the table's own.
- Players can no longer choose a record's id (they could take over the party
  sheet), keep endless or huge notes, give their character another
  character's name (whispers go by name), or push out the GM's map paint with
  their drawings. A player's import tells the GM its level in chat.
- The DM assistant no longer reads or writes files by a path, nor touches
  players' accounts: it reads what players write, which could ask it to.
- A book made active after the Library had added one of its creatures loaded
  only partly; it now loads whole.

**Combat**

- Removing the creature whose turn it is no longer restarts the round.
- Dead creatures lose their turns.
- A player's End Turn on someone else's turn no longer clears that
  creature's targets.
- Damage ends "stable" (5E, Descending Darkness, Castles & Crusades).
- D&D 5E: hit points stop at 0; damage at 0 is a failed death save, and
  only damage left over of at least your maximum kills outright.
- Concentration: a new concentration spell ends the last one's effects;
  damage asks for a Constitution save (DC 10 or half the damage); falling
  ends it; ending it from the sheet or a card ends its effects too.
- D&D 5E damage follows resistance, immunity and vulnerability; paralyzed,
  stunned, petrified and unconscious creatures fail Strength and Dexterity
  saves.
- A spell with a minus bonus and no dice no longer fails after spending its
  slot; a Castles & Crusades NPC's daily use is spent only on a real action.
- Used slots and death saves can no longer be set below 0.
- Apeira Astra: an attack with no targets no longer stops the next damage.
- Bleeding starts fresh in each fight.

**Maps**

- Sight no longer slips through room corners.
- A player can no longer take their token off and put it back past walls or
  while movement is locked.
- A hidden creature's torch, lights in rooms no one has seen, and GM drawings
  under the mask are no longer sent to players.
- Undo keeps door locks and group visibility.
- A click on a large token no longer moves it; dropping damage or a card on
  overlapping tokens hits the one on top, and the right one of two alike.
- Explored areas no longer go dark again after a long crawl; editing never
  carries over from one map to the next.

**Ability cards**: a spell listed twice is one card; switching characters
plays no false long rest; a level with no slots left but a higher one free
shows an arrow; Blowguns and "Moonstone" daggers get the right picture.

## 0.1.0-alpha.60: ability cards

Some tables lay out printed spell cards and turn them over as they are used.
Kraken now has them, as an option each player turns on.

- **Ability cards.** Turn on **Ability cards** in **Settings** and a **Cards**
  button appears in the sidebar. It opens your spells and weapons as cards,
  grouped by level, with your slots as pips. The window moves and pops out like
  any other. It is off until you turn it on, and each player chooses for
  themselves.
- **Turn a card over** (click it) for its full text and **Cast**, or
  **Attack** and **Damage** for a weapon. A cast flares the card with sparks
  in the colour of its damage, and a foil shimmer follows your pointer.
- **Drag a card onto a creature's token** to make it your only target and
  cast or attack in one move.
- **Spent cards tip over and go grey** when no slot of their level or higher
  is left. **Long rest** gives the slots back and stands them up one after
  another. The spell you are concentrating on glows; **End** stops it.
- **Pictures.** Every Descending Darkness spell has its own painted card, and
  weapon cards show their kind: blade, axe, bow, crossbow, staff, hammer,
  spear, sling, fist or firearm.
- **Fan or Spread** lays the cards out as a hand or in rows. **Card effects**
  in Settings turns the movement off (so does your system's reduced motion).
- The cards are a view of your sheet: spending a slot on the sheet tips the
  card, and the other way round. AI agents use them with `kraken_cards`.

## 0.1.0-alpha.59: bug fixes

Four findings from a review of alpha.58, each fixed and checked in
`npm run audit` (D&D 5E and Descending Darkness).

- **The fallen cannot act.** A creature that is Dying, Unconscious or Dead, or
  Paralyzed, Stunned, Petrified or Incapacitated by an effect (Slumber, Hold
  Foe), cannot attack, roll an attack's damage or cast. A dying character
  still gets their turn, for their death save.
- **Damage dice from effects count.** An effect's `DMG: 1d6` (or
  `DMG: 2d6 radiant`) adds its dice to the attacker's damage, doubled on a
  critical hit. Silver Brand and Iron Will go on the caster.
- **Hunter's Quarry works.** It goes on the ranger, aimed at the targeted
  creature (the tracker shows `Quarry; DMG: 1d6 [-> Bone Sentinel 1]`), and
  adds its 1d6 only to hits on that creature. It needs a target before a slot
  is spent.
- **A critical hit on a dying character is two failed death saves**, as in
  Fantasy Grounds, from a weapon or a spell.
- **Attacks on the helpless have advantage.** Against a creature that is
  Dying, Unconscious, Paralyzed, Stunned or Petrified, weapon and spell attacks
  roll two d20s and keep the higher, marked `[ADVANTAGE]`. A melee hit on an
  Unconscious or Paralyzed creature is a critical hit, marked
  `[CONVERTED TO CRIT]`. (Fantasy Grounds converts only within 5 feet; Kraken
  converts every melee hit.)

Not changed: damage that temporary hit points absorb completely does not
count as a failed death save, as in Fantasy Grounds.

Campaigns made before this version keep their copy of Hunter's Quarry, Silver
Brand and Iron Will. To get the new ones, make the Descending Darkness
Player's Handbook inactive and then active again in the Books window.

## 0.1.0-alpha.58: bug fixes

The eleven findings of the alpha.56 source audit ([bugslist.md](bugslist.md)),
each fixed and checked (`npm run audit`, with Kraken's own games, so it runs on
any computer).

**Combat (D&D 5E and Descending Darkness)**

- **Damage lands only where the attack hit.** Damage after an attack goes to
  the targets that attack hit; a missed target is skipped, and chat says so.
  With no attack since the last damage, the Damage button hits every target,
  as in Fantasy Grounds.
- **A critical hit belongs to its attack and its target.** A new attack
  forgets the last one's critical (Fantasy Grounds clears it the same way), and
  in an attack on several creatures only the critted target's dice double.
- **A spell's critical belongs to that cast.** It no longer carries over to
  the next spell against the same creature.
- **Temporary hit points take damage first**, and the combat tracker shows
  them beside Health (`7/7 (+5)`). Healing does not restore them.
- **Damage can be 0.** A roll that totals 0 or less (a penalty against a small
  die) deals no damage instead of 1. Castles & Crusades keeps its minimum of 1.
- **Advantage on a save in a fight keeps the tracker's effects.** A save with
  advantage or disadvantage now goes through the tracker, so Bless and other
  save effects still count.

**Descending Darkness**

- **Dread changes rolls.** At 3 Dread or more, Wisdom checks, Wisdom saves,
  Wisdom skills (Insight, Perception...) and steadying a dying ally are at
  disadvantage, marked `[DREAD]` in chat; chosen advantage cancels it.
- **No death saves.** The dying bleed until someone steadies them; a death
  save is refused, even from the agent or a crafted message.

**Apeira Astra**

- **Down means out of the fight.** At 0 Stamina a crew member loses their
  turns and cannot attack until healed.
- **Initiative without Tactics is -3**, like any skill you do not have
  (Tactics 0 adds 0). The Crew Handbook says so.

**Table**

- **Players change their characters only through the sheet.** A player's
  direct record change can set a character's portrait, token, dice, spent
  slots and words (notes, appearance), never a number the rules read, and
  cannot replace the character. A character a player makes
  starts blank, and players make only notes and characters. The GM
  and the agent are unchanged.
- **A creature with 0 maximum Health and wounds shows as Dead**, not Healthy.

## 0.1.0-alpha.57: Linux

- Linux x64 builds: an AppImage for any distribution and a `.deb` for Debian,
  Ubuntu and their family.
- Kraken finds Fantasy Grounds' data folder on Linux and macOS as well.
- The tests find Chrome or Chromium on any system.

## 0.1.0-alpha.56: the first public build

- PolyForm Shield License 1.0.0 throughout.
- Test scripts write to the temp folder.

## 0.1.0-alpha.55: Kraken's own games

- Descending Darkness (dark fantasy, d20) and Apeira Astra (science fiction,
  2d6), each with its books and a first adventure (*The Empty Watchtower*,
  *Salvage Rights*) with maps, walls, handouts, creature portraits and tokens.
- A portrait for every new hero; NPC windows show portrait and description.
- Six start-screen scenes.
- README and guides in `docs/`.

Earlier releases are described in their commits and in [PLAN.md](PLAN.md).
