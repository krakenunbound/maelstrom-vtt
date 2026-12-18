# Release notes

Maelstrom's releases, with their downloads, are on [GitHub Releases](https://github.com/krakenunbound/maelstrom-vtt/releases), and the full list of changes is in the [changelog](https://github.com/krakenunbound/maelstrom-vtt/blob/main/CHANGELOG.md). New builds reach the GM through the start screen's update (see [Installing and updates](installing-and-updates.md)). This page sums up the latest release and what came before it.

## 1.4.8: Module Playtest Mode & Safe `.kpack` Write-Back, Nested Pack Folders, Stealth Teleporters, Cross-Ruleset Crit/Fumble & BECMI Fixes

- **Module Playtest Mode & Safe Promote Fixes to Book (`Settings > Campaign`):** Off by default for clutter-free game nights. When enabled, right-clicking a door adds **Starting state** (*Starts Closed / Starts Open / Starts Locked*, separate from live play clicks), and maps, book pages, and active `.kpack` books gain **☆ Flag Fix** and **Promote fixes…** controls. Cherry-pick structural fixes (walls/doors, door defaults, lights, grid/lighting settings, regions, book pages, and book records) back into the source `.kpack` with an automatic `.kpack.bak` backup — while tokens, fog of war, live door clicks, drawings, templates, secret door "found" flags, and campaign-only records are hard-blocked from ever touching a book.
- **Deep Nested Pack Folders (up to 8 levels):** Organize `Documents/Maelstrom VTT/Packs/<Ruleset>/` cleanly into nested subfolders (`Rulesets`, `Adventure Modules`, `Supplemental Materials`, `Tools`, series subfolders, etc.) with automatic scanning across books, packs, and art packs (skipping hidden dot-folders and `Wizards`).
- **Stealth Party & Rotating Teleporters:** Teleport regions now support stealth party-wide / nearby / region scoping, 0°/90°/180°/270° room rotation, door-close and DM manual triggers, door-state syncing, fog clearing, and configurable blackout + close-zoom transitions so players never see tokens jump across the map.
- **Cross-Ruleset Critical Hit, Fumble & BECMI Hardening:** Fixed 5E `attack5e` `opts` ReferenceError, C&C double crit/fumble check, first-attack-only fumble restriction across 3.5E/Pathfinder/5E/Traveller, weapon-specific crit/fumble table matching, BECMI/OSE/BFRPG automatic module crit/fumble triggers, partial module fallback reporting, legacy flat pregen routing & high-level HP math (107/107 verified), and `*` encounter count multipliers.
- **Rollable Tables & Pregen Book Polish:** Smarter rollable table defaults (GM-only & smart chat/encounter output), eye-off GM-only chat badges, high-contrast full table results, universal Pregen book preview/claim flow, and fixed portrait scaling & cover cache busting.

## 1.4.7: Module-Driven Crits & Fumbles, Custom Natural 20/1 & Sci-Fi Audio Clips, and Window Pin Feedback

- **Module-Driven Crits & Fumbles (`Settings > Crits & Fumbles`):** Now detects your active Crits & Fumbles `.kpack` module live per ruleset, adds a master **Enable Crits & Fumbles** toggle, scopes CKG options to Castles & Crusades only, and guides you straight to **Modules → Activation → Tables & Tools** with a 1-click button when no Crits & Fumbles module is loaded.
- **Custom Natural 20, Monster Victory, Natural 1 & Sci-Fi Fail Audio:** Added 4 rotating player-only cheer clips on player natural 20s (silent on plain DM rolls), 4 rotating monster cheer clips on enemy natural 20s and combat victories, 5 rotating natural-1 fail clips, and a dedicated Sci-Fi complete-fail clip for Sci-Fi rulesets (including 2d6 snake eyes).
- **Window Pin Clarity & Drag Feedback:** Active Pin and Always-on-top buttons now stand out cleanly in both dark and parchment themes, and attempting to drag a pinned window pulses the Pin icon with a quick reminder to unlock it.

## 1.4.6: Multi-Ruleset Level 1–Max Hardening, Performance & Reliability Polish, Auto-Routed Exports & Scalable Dice Tray

- **Multi-Ruleset End-to-End Playtest Hardening:** Full Level 1 → Max Level verification and engine fixes across D&D 5E (2014 & 2024), D&D 3.5E, Pathfinder 1E (Core, APG, ARG, ACG, Unchained, GMG & Bestiary), Castles & Crusades, AD&D 2E (Core + 17 splats), Old School Essentials, D&D BECMI Master (Lv 1–36), and Traveller (MgT2). Includes descending `BAC:`/`BRANGEAC:` AC effects, reversible & self-ward spell parsing, classic range-dice healing (`Cure Light/Serious Wounds`), `d0` full-heal (`Heal`), per-class `maxlevel` level-up button caps, PF1E active-book class record lookups (Unchained/APG/ACG/archetypes), Spell Resistance from `specialqualities`, and 5E `Mage Armor`/`Shield`/Defense/Mystic Arcanum fixes.
- **Auto-Routed Character Exports & Scalable Dice Tray:** Character exports automatically organize into `Exports/Characters/<Ruleset & Version>/` (keeping 2014 vs 2024 5E and other editions cleanly separated). Increased the default chat dice tray size and added **Tray size** and **Roll size** sliders in **Settings > Dice**.
- **Performance, Backup & Session Reliability (115/115 QUALIFIED):** Added ETag static caching, worker-thread scheduled backups, deduped Party Vision deltas, batched book sync, paginated welcome list, append-only session archive, durable leave/recovery acknowledgement, migration privacy & preflight hardening, mobile tab UX, and GM diagnostics.

## 1.4.5: Campaign Book Studio, Upgraded `/export` Packager, Modular Combat Tracker, Encounter Map Placement & Hardened Autosave

- **Campaign Book Studio & Redesigned Rich-Text Authoring (`Books > Campaign Book`):** Build illustrated adventures and campaign guides from scratch in a clean 2-pane studio with Chapters, Subchapters, Pages, one-click Page Templates (Dungeon Room, Location / Town, NPC Dossier, Session Prep), Markdown / Notes import, drag-and-drop images from **Assets** and sounds/records into any paragraph, theme-colored large serif headings, live active formatting indicators (`B`/`I`/`U`/`H`/`•`/`❝`), docked block frame styles, and 1-click player sharing.
- **Upgraded `/export` `.kpack` Module Packager:** Type `/export` in chat (or click **Export .kpack** from **Books** / **Campaign Book**) to export your Campaign Book as a native readable `.kpack` module alongside Cover/Thumbnail art, Record Types (`All`/`None` + counts), Individual Records, Record Views, `Read-Only` / `Player Module` / `Any Ruleset` flags, a live **Pre-Flight Dependency Checker** with 1-click auto-include, a **Bundled Assets** thumbnail preview strip, and remembered per-campaign export profiles.
- **Modular Combat Tracker Inspector & 3.5e/PF1e Combat Depth:** Added prominent `⚔ ATTACKS` quick buttons, 5 independent section drawer toggles (Targeting, Footprint, Offense, Defense, Effects & Timers), hover-highlighted clickable inline rolls (`Init`, `BAB/Grp`, `Attack`/`Full Attack`, `Fort`/`Ref`/`Will`, and `DC` save clauses), `AoO 0/1` & `Reaction` counters, and a live per-effect timer/visibility/anchor/retarget editor.
- **Encounter Map Placement Overlay, Direct GM Dragging & Faction Borders:** Added placement checkmarks (`placed / total`), NPC link icons, **Show on map**, GM-only pre-placed encounter tokens on the map, click-to-unplace & drag-to-place, direct GM dragging on the map with grid snap and auto-campaign copy, and faction border colors (Green Friendly, Red Enemy, Yellow Neutral, White Unknown) with active-turn pulse.
- **Rollable Tables, Encounter Math, Story-to-Parcel Extractor & Hardened Autosave:** Upgraded rollable tables (`Chat`/`Story`/`Parcel`/`Encounter`), ruleset-accurate encounter CR/XP calculations, clickable inline book tables, Story-to-Parcel loot extraction, all-book Group filters, illustrated sheet frames, AoE auras, multi-floor maps, WebM motion media, d100 dice physics fix, plus live 450–500 ms editor autosave, instant flush on **Leave** or window close, and automatic 15-minute rolling backups.

## 1.4.4: Ruleset-Driven Light & Fuel Toggle, Color-Coded Smart Import Reports & 423-Module Converter Hardening

- **Ruleset-Driven Light Timers & Stateful Extinguish / Relight (`Supplies`, `torches.cjs`):** Replaced hardcoded torch/lantern multipliers with 100% ruleset-driven RAW durations (`actions.burn`, `actions.extra`, `bookkeeping.light.<preset>.burn`, and `roundSeconds`) so every built-in and drop-in `.kpack` ruleset controls its own light durations with zero engine edits. Clicking **`Light the lantern`** (or torch/lamp/candle) now toggles cleanly to **`Extinguish lantern`** (staying visible even at `0` spare oil): stopping within 60 seconds with 0 rounds elapsed refunds the flask/torch untouched, while stopping after burning pauses the flame and preserves exact remaining fuel so **`Relight lantern`** resumes with zero extra oil consumed. Fixed Castles & Crusades inventory rows displaying `1` when a consumable's count reached `0`.
- **Color-Coded Smart Import Discovery, Conversion Report Drawer & Persistent Logs (`Modules > Import`):** Added high-contrast Clean / Review / Failed outcome filter pills, left-border status highlights, inline converted record & media counts, a clickable status badge that auto-expands a detailed **Conversion Report Card** (per-type counts, warnings, unresolved links, auto-healed repairs, external book references, and **Copy Report**), and a persistent `<userData>/logs/conversions.log` file with a 1-click **Conversion Log** button.
- **423-Module Fantasy Grounds Corpus Hardening (`@maelstrom/kpack-tools` v0.1.5):** Audited against 423 real-world FG modules and 5 live FG campaigns across 26 rulesets (`0` crashes, `0` blocked, `0` missed XML record nodes). Fixed FG relative dot-path pointers (`..`, `....weaponlist.*`), external web URLs (`https://`, `http://`, `mailto:`), virtual view classes (`*_view.*`), unbound empty-class table `<resultlink>` slots, Windows backslash media paths, same-folder image extension healing (`.webp` ↔ `.jpg`/`.png`), empty `<root></root>` brush sidecar stubs, HTML prose reference charts vs rollable tables, and `pregencharsheet` campaign-export `charsheet.*` links.

## 1.4.3: Security, Stability, Importer & Ruleset Polish + Shared KPACK v3 Tools

- **Security, Cloud Relay & Persistence Hardening:** Fixed Electron drag-and-drop file path resolution (`getPathForFile`) in Smart Import and the Migration Hub; closed player record-art and book-link permission bypasses; added per-seat reconnect tokens so live player seats cannot be displaced or hijacked; added symmetric 192 KB WebSocket chunking and HTTP reconnect/abort hardening in Maelstrom Cloud Relay so large maps and packs sync reliably over the internet; added ZIP64, Snappy, and zip-slip archive guards across pack, Foundry, and LevelDB readers; and hardened atomic campaign saves, host lifecycle isolation, and Campaign Health Check protection of active record files.
- **Windowing, Fog of War & Map Editor Fixes:** Collapsed `.window-layer` to a single unstacked layer so open battle maps never remount on z-order changes; preserved **Pin** and **Always on top** states across closing and reopening windows with clean z-index tiers; restricted player pathfinding against unexplored fog and unrevealed secret doors, blocked custom player light/dimension overrides, and guarded hidden combatant float scans and attached spell templates; fixed Map Editor focus/tool/Alt-trace/label-drag edge cases and `SmartImportPanel` async scan cleanup.
- **Shared `@maelstrom/kpack-tools` v0.1.2 & Importer Fidelity:** Extracted the deterministic headless converter and verifier (`@maelstrom/kpack-tools` v0.1.2) and wired desktop pack imports to staged verification, skip-unchanged, auto-activate, and 1-click open; preserved FG library navigation (`navigation.json`), overlay tile bitmaps/regions, WebP map dimensions, full FG Unity occluder flags, and `data.scene` v1 geometry/lighting parity; improved Foundry partial embedded compendiums, cross-pack `_id` deduplication, fractional CR parsing, and 5E world reuse; fixed Roll20 curve endpoints and D&D Beyond override/alignment/wounds imports.
- **Ruleset, Combat & 3D Dice Polish:** Aggregated multi-component D&D 5E hit damage (e.g. physical + elemental bonus damage) so resistances apply per damage type while resolving a single concentration and death-save check per hit; fixed Pathfinder 1E packgame matching, `autoEditFromSheet` field mappings, safe expression depth/interpolation/`||` validation, AD&D 2E dual-size damage splits, 5E medium-armor DEX cap and multiclass level-up, 3.5E skill misc import, Forged in the Dark overflow XP, `1d66` manual dice input, and WebGL context-restored lighting rebuild in the 3D dice layer.
- **QA:** Full Release Qualification suite expanded and passing at **115/115** gates.

## 1.4.2: Effortless VTT Migration Hub, Live Campaign Importers & Map Studio Polish

- **Smart Folder Importer (`Library > Modules > Import`) & Unified "Migrate to Maelstrom" Hub (`My Campaigns > Migrate from FG / Foundry…`):** Point at **any folder** (e.g. an unpacked FG export folder, a Fantasy Grounds or Foundry `Data` folder, or a mixed Downloads folder) or drop files onto it — Maelstrom recursively auto-detects FG `.mod`/unpacked books/campaigns, Foundry modules/`.zip`/worlds, Roll20 exports, Universal VTT maps, Dungeondraft packs, and `.kpack` books/dice/sound/art packs, marks already-installed books, filters by game, and converts or installs your selection in one click. Also available in **Modules > Packs** (`Import file…`, `Import folder…`, `Make N Foundry packs`).
- **Live Campaign & World Migration (FG + Foundry + Roll20):** Import active Fantasy Grounds `campaigns/<name>` folders, Foundry VTT `worlds/<id>` folders (both v11+ LevelDB and v10 NeDB, read-only), and Roll20/VTTES `.json` exports directly into playable Maelstrom campaigns — transferring PCs (with C&C classes & derived modifiers wired into the Party Sheet), homebrew NPCs, Story entries with read-aloud frames, Notes, Items, Spells, Tables, Maps with LOS walls/doors/grids, campaign images/tokens/portraits, active module matching, and an initial verified backup.
- **Self-Healing FG Converter & Multi-System Foundry Stat Adapters:** Automatically heals dirty real-world FG XML (control bytes, bare `&`, HTML entities, `AC < 15`, `<br>`) and case-mismatched media paths with embedded conversion health reports; fixes Foundry `pf1` → `PFRPG` and adds full mechanical stat adapters for Castles & Crusades, D&D 3.5E, Pathfinder 1e, AD&D 2E, Traveller, Cairn, Basic Fantasy, Ironsworn/Starforged, Fate Core, and Forged in the Dark, plus a D&D Beyond 5E character JSON converter.
- **Map Studio & Map Editor Polish:** Pre-select **Wall style**, **Room floor**, and **Corridor floor** (with live texture swatches) before generating a random dungeon; hold **`Alt` + drag** to freehand-trace rough caves, irregular rooms, and organic wall shapes in Map Studio (LOS Walls + Wall Art) and the in-table Map Editor with automatic polyline simplification.
- **Agent Migration MCP Toolkit & QA:** Added 5 new MCP migration tools (`kraken_migrate_scan`, `kraken_migrate_campaign`, `kraken_pack_import`, `kraken_pack_verify`, `kraken_ruleset_tools` — **140** verified tools total), master migration skills, and a Migration Torture Suite (`114/114` Release Qualification gates passing).

## 1.4.1: Window Z-Order & Prep-Map Party Drop Fix

- **Every spawned/clicked window opens strictly on top:** Fixed stale same-monitor pop-out OS windows (from accidental edge-bump drag pop-outs) trapping newly opened docked windows like Character Wizard, Party Sheet, and Combat Tracker behind them. Stale same-monitor pop-outs now reopen docked in-place; opening, toggling, restoring, or clicking any docked window auto-docks any overlapping same-monitor pop-out right behind it (leaving Monitor 2 pop-outs untouched); and drag-to-popout now requires dragging ≥24px past `mainWindow`'s outer screen edge.
- **Place party / Combat Tracker drops on Book prep maps:** Fixed `Place party on map`, Combat Tracker faction/token drops, and GM spell templates returning `"Open a map first."` when a battle map opened from a Book was in private prep view (`gmMap()`).

## 1.4.0: Road to 100/100 — Architecture, Ruleset Independence, FG Book & Image Polish, Resilience & Disaster Recovery

- **Image & Reference Book Polish:** Clean titlebars and collapsible `.image-strip` tool rows on prep images and maps (`Put on table`, `Share`, `Full screen`, `∨` tools, and Lock/Unlock editing); automatic aspect-preserving resize fit; Fantasy Grounds Reference Manual book layout with unified header bar, breadcrumbs, top index search, and collapsible chapters; unclipped draggable top-left window link anchors across every window with full Chat log drop support; sibling pop-out OS windows for links opened from popped-out Books so nothing ever gets trapped behind a Book or disappears into the background.
- **Architecture & Maintainability:** Decomposed `tableServer.cjs` and `mapState.cjs` into cohesive host subsystems (`electron/table/` and `electron/map/`) with automated circular-dependency and boundary checks.
- **True Ruleset Independence:** Verified zero-engine-edit external ruleset packages (including custom sheets, formulas, dice trays, initiative, combat resolution, damage scales, conditions, currency, and sidebar actions) with full Castles & Crusades and drop-in pack coverage.
- **Visual & Older Hardware Performance:** Verified across 1280×720 through 4K and 125%–200% Windows DPI scaling, Dark/Parchment/Modern Light WCAG contrast, 12+ player scalability, 16K tiled maps, bounded memory over extended sessions, and adaptive software/integrated-GPU rendering.
- **Competitive Feature Parity & Multiplayer Resilience:** Theater of the Mind Stage, 1-click Blank Tactical Grid maps, interactive `Ctrl+K` Quick Search, multi-line `@selected`/`@target` macros, hardened Cloud Relay & reconnect-storm recovery, late-joiner Party Vision sync, and mobile/tablet touch polish.
- **Data Reliability & Disaster Recovery:** Atomic fsync saves, write-ahead journal replay, SHA-256 backup verification, ENOSPC guard, and an in-app **Campaign Health Check & Repair** wizard.
- **Permanent Release Qualification System:** Single-command `npm run qualify` (`Qualify-Release.cmd`) running all 108 automated gates with consolidated JSON, Markdown, and HTML reports.

## 1.2.0: Universal Ruleset Packs, Creator Guide & Bundled SRD 3.5

- **Universal Drop-In Ruleset Packs (`game.json` / `ruleset.json` v2):** Drop any custom ruleset `.kpack` into `Packs/` and Maelstrom configures sheets, safe derived formulas, dice trays, modifier presets, roll modes (roll-over, roll-under, dice pools, Boon/Bane, Effect margins), Combat Tracker (including characteristic damage cascades & armor subtraction), wizards, drag-and-drop, and `acceptFrom` cross-compatible adventures — with zero engine code edits.
- **Creator & Ruleset Developer Guide:** Five new Wiki chapters right in the sidebar covering ruleset authoring, the complete schema & formula API, book/module structure, dice/sound/art packs, and an AI quick-start prompt (see [Creator and ruleset guides](creator-guide.md)).
- **Bundled SRD 3.5 Books:** Four self-contained OGL v1.0a D&D 3.5E books (*Basic Rules*, *Spells*, *Magic Items*, *Monsters*) shipped in the installer, with Book Reader TOC and badge polish across all 34 bundled packs.

## 1.1.1: Per-Ruleset Themes, Traveller 2E, Portable Dice & Stability Pass

- Per-ruleset tabletop themes, Traveller 2E wizard & starships integration, portable 3D dice packs, live asset refresh, frameless popout windows, and security/stability pass.

## 1.1.0: Maelstrom Cloud, Dynamic Lighting & Tabletop Polish

- Zero-port-forwarding Maelstrom Cloud Relay, dynamic interior/window lighting, universal window pinning, colour-coded movement approvals, and 3D dice physics & trails.

## 1.0.1: The last of the list

- **Dice land readable:** a resting die turns its number upright.
- **Map Studio:** 22 new art pieces, 7 repainted to read from overhead, and a Texture brush whose edge really feathers.
- **Fixes:** no account under the table's own names, a size limit on a player's character file, a longer move log, Basic Fantasy's Water elementals' own text.

## 1.0.0: The first full release

- **At the table:** right-click a token for its ring of icons (elevation, light, hide, combat, target, effects with a grid of conditions, its sheet; a damage box in a fight); act on several picked tokens at once; preload the next scene for the players; a turn timer; shops the players buy from; handouts of your own.
- **Getting started:** a checklist that ticks itself as you set up the table, and a short tour.
- **Accessibility:** text size, reduce motion and colour-blind-safe colours, each person's own.
- **Books and content:** search inside every active book; Foundry Journal, Item and Actor exports and Fantasy Grounds 5E characters in and out; your own tokens and portraits folders; the campaign's own assets.
- **Games:** Worldbuilding's own system-free sheet; Game Options in Settings; damage cards in every game; Basic Fantasy spells cast from the sheet; 5E races, backgrounds and classes dropped on a sheet; loads and ammunition for Traveller, Forged and Apeira Astra; AD&D 2E encumbrance by the book; 3.5E spell resistance.
- **Maps:** Map Studio places sounds; magical darkness and carried lights; token shapes and random art; moon phases on the calendar; time passes on maps put away; encounter spots and Quick Map.

The full list is in the [changelog](https://github.com/krakenunbound/maelstrom-vtt/blob/main/CHANGELOG.md).

## 0.1.0-beta.8: Map Studio caught up, and a compact 5E sheet

- **Map Studio caught up with the stand-alone Map Maker:** the Studio layout, the Water tool (ponds, rivers, swamp, lava, with tints and bubbles), smooth paths with tapers, stamp sets, rooms, openings, reshaping, tracing walls off a picture, and the Maelstrom Assets art pack. Its agent tool builds rooms, cuts openings and edits paths.
- **A compact 5E Main tab,** with death saves always on the sheet, and dice icons on every button that only rolls.
- **86 more of the GM's own characters** in the art library, ten with animated portraits.
- **Conversions checked:** every field of a converted book against its source, and every list, parcel, table and link opened.
- **Sight in the dark** for AD&D 2E infravision and Basic Fantasy darkvision, spells used up as each game says, tables that show their dice.
- **At a click:** dice sets, decals, wallpapers, GM icons and towers; dice roll wherever you let go and stay above every window.
- **New looks:** Kraken decals for 5E, AD&D 2E and Castles & Crusades, and a Stone Lighthouse dice tower.

The full list is in the [changelog](https://github.com/krakenunbound/maelstrom-vtt/blob/main/CHANGELOG.md).

## Recent releases

- **0.1.0-beta.7:** the Sound window says which play button only you hear and which one the table hears.
- **0.1.0-beta.6:** the complete sound packs, Make a pack, players' effects on each other's characters, sound links drawn as sounds, and the media player's Playing for the table list.
- **0.1.0-beta.5:** full tabletop themes, the tabbed Settings hub, hanging animated portraits and Combat Mode cards, spoiler-free dice reveals, the Map Editor and Map Studio overhaul, `Ctrl+K` quick search and the dockable GM media player.
- **0.1.0-beta.4:** audit fixes (63 reports), audible doors, single-file `.kpack` dice packs, Save & Backups, adaptive Light 3D dice mode, and shared map blackout until tokens are placed.

- **0.1.0-beta.3:** your books ready to play, optional art packs, D&D BECMI from your own books, 5E pregenerated characters, and Find a game listings on maelstromvtt.com.
- **0.1.0-beta.2:** cleaner sheets, map and book polish across rulesets.
- **0.1.0-beta.1:** Maelstrom leaves alpha — 93 audit fixes, organized library and folders, `.kpack` v3, party token and stash, synced account settings, and local AI Assistant support.
- **0.1.0-alpha.96:** only your own maps, and faster updates.
- **0.1.0-alpha.95:** new maps and a home on the web.
- **0.1.0-alpha.94:** a new emblem.
- **0.1.0-alpha.93:** the name Maelstrom VTT.
- **0.1.0-alpha.92:** the GM's walkthrough of Fantasy Grounds.
- **0.1.0-alpha.91:** game night ready, after an audit against Fantasy Grounds and Foundry.
- **0.1.0-alpha.90:** pictures for every open game (covers, portraits and tokens), a pass for looks across every window, and Map Studio for AI agents.
- **0.1.0-alpha.89:** code mode for AI agents (`kraken_code`).
- **0.1.0-alpha.88:** ten games in the box.
