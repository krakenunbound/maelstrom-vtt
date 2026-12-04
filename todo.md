# To do

What is left after the 2026-11-15 push (targeting and effects, records,
session, maps, dice/chat/combat, bookkeeping and rest, core UI stages 1-5).
The full FG/Foundry comparison is in [docs/feature-parity.md](docs/feature-parity.md);
the core UI plan in [docs/core-ui-design.md](docs/core-ui-design.md).

## Open after 1.0.1 (2026-12-04)

Everything below the next heading was done for 1.0. These came from writing the agent
guides in `skills/` (each guide says how it works around the gap today) and from the
1.0 decisions in [docs/release-1.0.md](docs/release-1.0.md). The bugs found the same
way are in [BUGLIST.md](BUGLIST.md), "Found writing the guides".

### Content and conversion
- [x] Existing PDF packs box their read-aloud text in decorative frames (`blue`, `grey`...), so it has no Read aloud button; rewrite those pages' read-aloud as `<frame>` (skills/pdf-to-kpack section 6). Let `build_book_records.py` accept the `boxed` and `sea` frames. **Done:** `build_book_records.py` takes `boxed` and `sea`; `npm run repair-read-aloud -- <pack or folder> [--dry]` (scripts/repair-read-aloud.mjs) rewrites a PDF pack's `blue` blocks (and an adventure's `grey` ones when it has no blue) as `<frame>` text, the frames the earlier guide used for read-aloud; sidebars, other frames, rules books' grey notes and FG/Foundry/exported packs are never touched; backup in `.repair-backup` (check-read-aloud-repair). Run it on the GM's PDF packs (a dry run lists 21 packs).
- [x] A gate for Foundry conversions, field by field against the source, like `fg-conversion` (today: counts, `pack-lists` and a play test). A `repair-packs` for Foundry packs. **Done:** `npm run foundry-conversion -- <module> <pack>` (scripts/foundry-conversion.mjs) reads the module's packs raw and checks every journal page, actor, item, table and scene (walls, doors, lights, notes, sounds, tokens, tiles) field by field, ok/FAIL with MISSING/lost/change, gap and source lines, exit 1 on a loss; `npm run repair-foundry-packs` (with `--dry`) brings the importer's fixes in and keeps the pack's pictures, tokens, prices, extra fields, records and files. Proven in check-foundry-import.
- [x] Foundry importer: systems other than dnd5e, character actors as characters (not NPCs), spells and features as their own records, pictures inside journal text, inline rolls, links into other modules, playlists; read NeDB `.db` packs (Foundry v10 and older) and say when a pack is skipped. **Done:** characters are `pregencharsheet` (FG 5E sheet fields the 5E wizard takes), spells `spell`, features `feat`; module pictures in text become picture links; `[[/r]]`, `[[1d4]]`, `@Roll` become roll chips and dnd5e checks stay action links; links into other modules keep their words and say where they led; NeDB packs read; skipped packs, playlists, outside pictures, other page kinds and a system with no MVTT game (pf2e) are reported (pack manifest, kraken_packs, the From Foundry VTT row); other systems keep name, picture, description and type and are filed under a matching MVTT game.
- [x] A setting for the Fantasy Grounds data folder (today always `%APPDATA%\SmiteWorks\Fantasy Grounds` on Windows) and for Foundry's data folder (`foundryDataFolder` has no UI and is dropped when Map Studio's folders are saved). **Done:** Settings > Table & Tools > Other programs' data folders and `kraken_folders` action data, for both; FG's folder is KRAKEN_FG_DATA, else the GM's choice, else FG's own DataDir (Windows registry), else the default; the modules list and FG decals follow at once; saving one folder setting keeps the others; the Python scripts and check-dnd5e-fg read it the same way. check-fg-data-folder.
- [x] Foundry scenes whose art is only in smaller tiles (MAD's Whirlpool: four quarter tiles, no picture as big as the map) are not made maps (reported; the gate fails them): compose the tiles into one picture. **Done:** such a scene (no picture on any floor, none from a floor below) gets a plain background of its size and colour made for the pack (a 1-bit PNG, `maelstrom/backgrounds/`), its tiles laid on it as image layers (they may be video, so they are kept as tiles, not baked in); reported as plainBackgrounds; the Free Map Pack passes the gate (71 scenes); check-foundry-import.
- [x] Gates that catch: a map naming a picture not in the pack; a link that misspells the pack's own name; dead links in packs not made from a PDF (`pack-lists` reports `source` but exits 0); a record without `data.fgPath` (`kpack:check` passes it). **Done:** `kpack:check` fails an `image` record whose layer bitmap is not in the zip and a record that links open by a path its `data.fgPath` does not give (missing or another), and warns for every record without `data.fgPath`; `pack-lists` fails a link misspelling the pack's own name (case, spacing, a few letters; names differing only in numbers are another book) and fails dead links and empty stories in every pack by default. `--module-gaps` keeps the old "said under `source`" for packs made from an FG or Foundry module only (the FG and Foundry guides, CLAUDE.md and AGENTS.md now run it so; module packs like ToEE and Vault of the Kraken have such gaps). check-pack-gates; no new error on the GM's 100 packs under 150 MB.
- [x] Quest and location records in a book's lists (today they open only from a link); export them from a campaign; export keeps `boxed`/`sea` read-aloud and NPC/item pictures. **Done:** an active book's `quest` and `location` records load into the campaign with its rules records (tableServer.cjs `RULES_TYPES`, and `LATER_TYPES` for books made active before), so they show in the Records window's Quests and Locations lists under the book and a quest drops on the XP tab; Modules > Export and `kraken_module_export` take `quest` and `location`, write a story's `boxed`/`sea` block as `<frame>` text, and put an NPC's or item's own portrait, token and picture (a book's or the art library's) into the pack (check-module-export). A `sea` block keeps its button, not its look.
- [x] `build_monster_records.py` reads one stat-block layout (BECMI); other games' stat blocks. **Done:** `--layout becmi|5e|generic` (becmi the default, unchanged): `5e` reads checked D&D 5E / SRD stat blocks in the 2014 and 2024 layouts, a port of the app's Import NPC (shared/dnd5e/statblock.mjs) giving the same data; `generic` reads a name then labelled values (AC, HP, HD, Attacks, Damage, Move, Morale, XP...), the rest as text; a block missing what its layout needs stops the build (check-monster-layouts, on invented creatures, compares the 5E output with the app's reader).
- [x] Sound packs: a credits file inside a pack (both builders take audio only); `build-sound-packs.mjs` `--author` and refusing the official pack names; the in-app maker to take new creature and weapon folders; packs to carry chat-trigger rules; the Chat triggers tab to add a rule. **Done:** CREDITS.txt/.md and triggers.json at a pack's top from both builders (maker: Credits box, `set` credits/triggers), shown in the Sound window's new Packs tab (`kraken_sound packs`); `--author`; Music, Ambience, SFX, Sound Effects, Chat Triggers, Placeholder refused unless `--official` (the maker too, case aside); the maker takes sfx/Monsters|Animals/<New>/Attack|Hurt|Death and sfx/Weapons/<New>/Attack|Hit|Crit|Fumble; packs' triggers tried before the GM's, switched on/off in Chat triggers > From sound packs (kept with the campaign); Add a trigger in the tab (`kraken_sound triggers` add/pack). check-sound-pack-extras.
- [x] Missing sounds: `sfx/Effects/Surprise` ships empty; spell Crit, spell Fumble and Arcane Hit have no default triggers. **Done:** two synthesized stabs ship in sounds/sfx/Effects/Surprise; every spell element's Crit/Fumble (after the weapons') and Arcane's Hit (spell, cantrip, orb, chromatic... words) are default triggers, added once to older campaigns (soundTriggersSpells). check-sound-defaults.
- [x] A GM's own Map Studio art pack as a first-class pack: folder-to-kind mapping, `_end` wall caps and path detection for any pack, a pack without `<gridsize>` sidecars listed, Map Studio reading the Art Packs folder. **Done:** library-sort.js sorts every pack by its kind folders and finds wall strips (Walls folder), paths (Paths folder) and `_end` caps in any pack (wallart.js uses it; the shipped packs sort as before); a pack with no sidecars in the GM's pack folders is listed at 256 px a square, marked `gridAssumed` (library notes, tooltip), FG's modules folder still needs a sidecar; art packs in Art Packs with `"mapArt": true` and an `images/` folder join the library (skills/art-pack section 5); pack index versioned; Folders > Refresh reads Map Studio's packs again (check-studio-packs).
- [x] Token shapes as a setting (today round, or rounded rectangles when not square). **Done:** table option `tokenShape` (circle, square, hex, none) in Settings > Tokens & Map > Token frame and `kraken_table_options`; sent to every player; drawn by MapView with src/table/tokenShape.ts and styles.css (the hexagon's ring and glows follow its edge; none keeps the disc of a token with no picture). check-token-display. Not yet looked at in the app (no Electron run allowed then).

### Maps
- [x] Sound links on maps: a pin linked to a sound shows its icon but does nothing; dropping a sound, a book page or a book picture on the table's map is ignored. **Done:** a sound pin plays for the table (GM; again stops) or on a player's own screen (public pins only); an FG sound pin plays the library sound of its name; the map's dragover now takes links: a sound makes a pin (ambience: a placed map sound), a book page a pin opening the book there, a book picture a pin opening it (Images tab open: an image layer); a folder's sound is served to a player. src/table/mapDrops.ts, check-map-links.
- [x] Map Studio: save every floor and its time of day through the agent tool (only the Save to Maelstrom button saves the floors; neither carries the time of day); `open` to take a picture or a Universal VTT file; the grid offset and non-square cells in Map Studio, `kraken_wall cells` and `kraken_region rect`. **Done:** the button and `kraken` share one save (studio/web/kraken-save.js): every floor and encounter state its own map, joined by stairs; Map Studio's time of day becomes the scene's darkness when it changes (check-studio-save). `open` takes .png/.jpg/.webp (open-picture.js, shared with Open > Map picture) and .dd2vtt/.df2vtt/.uvtt (check-studio-open). Squares follow the grid's offset and cell height in Map Studio (agent-grid.js) and in `kraken_wall cells`, `kraken_region rect`, `kraken_mask cells` (mapState squareCorner; refused on hex grids) (check-studio-grid).

### Rulesets
- [x] Pack games (game.json): a `naturalTests` field (today every lone d20 is cheered, initiative too), an e2e plan (BECMI), the class XP bonus on awards (only Basic Fantasy adds it). **Done:** `naturalTests` in game.json (default attacks, saves, checks, group saves and checks; INIT and TABLE dropped); awards add the class's bonus or penalty from the active books; a D&D BECMI plan in scripts/e2e/rulesets.mjs (needs the GM's Set 1 pack; not run yet). check-pack-game.
- [ ] Per-game combat hooks (docs/core-ui-design.md 4.7) instead of branches by game name in combat.cjs and siege.cjs.
      **Partly:** `electron/rulesetHooks.cjs` and a `hooks` export in each game's `electron/<id>.cjs` (4.7.1). `siege.cjs` has no game branches left (check, level up, edit, drop, FG 5E import are hooks). `combat.cjs` names no game: its predicates read `hooks.combat.tracker`, and dying/dead thresholds, the states' names, turn skipping and Forged's "no initiative" are hooks. Still in `combat.cjs` behind `tracker()` predicates (126 lines): each tracker's initiative, attacks, damage, weapons, saves, casting, applying damage, turn-start dying rolls, NPC stats and projection, so a game with a new kind of combat still edits it; moving those needs a context object and the e2e `all` run. `party.cjs`, `tools.cjs` and `tableServer.cjs` untouched.
- [x] A theme option for `scripts/shot-sheets.mjs`, so light and dark checks are screenshots, not by hand. **Done:** `--themes light,dark` (or theme ids, maelstrom, all) on shoot, flow, wizard and tracker, each run's names ending in `-theme-<id>`; `--dry` opens nothing. check-shot-args (not run against real windows yet).

### Later, by the GM's call (not 1.0 work)

Decided in [docs/release-1.0.md](docs/release-1.0.md) as later work; each waits on the GM's go-ahead and is not counted as open for 1.0.

- Phones and tablets for players (desktop browsers today; touch pan and pinch zoom work).
- A vehicle sheet of its own.
- An Assistant GM role (a player with GM powers needs its own permission design).
- Translations (English only).
- The rename's last step: the `Documents/Kraken VTT` folder, the app id, `kraken-vtt` data folder and `kraken_*` tool names to Maelstrom, with a migration.
- Fantasy Grounds vault maps keep no walls through the bridge (paused).
- Seven Apeira Astra reload items use existing pictures until their own are painted.
- Not planned: an add-on API (features are built in, each with the GM's on/off switch), voice and video.

## First: verify and release

- [x] Run the full GUI suite (all UI tests and the 16-game end-to-end run) on main
      as merged. Core UI stage 5 and bookkeeping each passed on their own branch,
      but not together after the merge; only the window-less checks ran on main. **Done (1.0):** 2026-12-03/04: all 17 end-to-end game runs pass; npm run checks: every Node check passes and all 40 UI tests that had gone stale (mostly since the 1 December Settings redesign) were brought up to date and pass, two real bugs found and fixed on the way.
- [x] Rerun `verify-bookkeeping-ui` on the merged build (it was stopped).
- [x] Release: 0.1.0-beta.1 is out (2026-11-20; rebuilt at the same version with that day's work).
- [x] Add `check-tiles` to the suite with `tsx` (it reads TypeScript).

## Core UI (one interface every game slides into)

- [x] **Worldbuilding** onto the generic sheet. Needs the GM's answers first: a
      Worldbuilding character is quietly a C&C record today. Decide what a new
      one is (proposal: system-free sheet with GM-defined fields), which host
      takes its edits (proposal: a generic one), and whether existing characters
      move (proposal: name, portrait, notes and inventory move; C&C stats become
      custom fields). **Done (1.0), with the proposal taken:** a system-free sheet (check-worldbuilding); older characters move, their C&C data kept under legacyCnc.
- [x] **Castles & Crusades** onto the core (last). Needs a fresh "before" from
      main, since its weapons became draggable. **Done:** moved onto the core parts in 1369137d (docs/core-ui-design.md 8.2).
- [x] Wizard pages onto core step parts (assign points, pick list, page rail),
      starting with the d20 wizards. **Decided (1.0):** after 1.0: src/core/wizard is being changed in another session now; the wizards work as they are.
- [x] Host side (doc step 12): about 128 `ruleset === ...` checks in
      `electron/`, 61 of them in `combat.cjs`, dispatched through the
      manifests and registry instead. **Decided (1.0):** after 1.0: an internal refactor with nothing the GM or players see; every game plays as it is.

## Targeting, actions and effects

- [x] Magical darkness as an effect on a token (map darkness areas exist). **Done (1.0):** Darkness and Deeper Darkness effects (check-carried-light-dark).
- [x] Lights carried by items (for now the light goes on the bearer). **Done (1.0):** an equipped light item lights its bearer's token.
- [x] 3.5E spell resistance for spells cast from their text. **Done (1.0):** the caster level check on spells cast from text (check-dnd35).
- [x] Basic Fantasy spells are book pages, not records, so its casting has
      nothing to cast yet. **Done (1.0):** 105 spell records with their saves; Cast from the prepared list (check-bfrpg-spells).
- [x] Damage cards for every game's damage lines (only 5E damage and heals,
      and spells cast from text, get one now). **Done (1.0):** 3.5E, 2E, Basic Fantasy, C&C, Traveller, CoreRPG-style damage roll with a card.
- [x] Effects on tokens in scenes that aren't open catch up on game time only
      when the scene is shown. **Done (1.0):** game time reaches every scene's tokens (check-offscene-effects).
- [x] Sleep's drifting Zzz overlaps the template's "Sleep (caster)" label.

## From 2026-11-20

- [x] **FG map grid size:** decided (2026-11-20): follow FG's record (its grid size,
      offset and scale), even where it is finer than the artist's printed squares.
- [x] More party token art (the Party folder has 14: banners, flags, fantasy,
      horror and sci-fi groups); a way for the GM to add their own there from
      Folders. **Done (1.0):** the GM adds their own in Documents/Kraken VTT/Tokens/Party (My tokens · Party in the picker). More of Maelstrom's own art waits on the GM (art is made with the GM).
- [x] The Complete Book of Necromancers (an FG module) names three pictures from
      its author's campaign folder; two are not in the module at all, the third is
      under another folder. A page picture that is not found could be looked up by
      its file name elsewhere in the book. **Done (1.0):** a picture not at its path is found by its file name elsewhere in the book (modulePicture); the two not in the module cannot be.
- [x] Ctrl+wheel sizes a token (the GM's); a touchpad pinch over a token now
      sizes it instead of zooming. Check that is wanted. **Done (1.0):** kept as it is (the GM's, over a token; elsewhere the wheel zooms).

## Maps and tokens

- [x] Token vision panel (sight on/off, angle, mode). **Done (1.0):** the token menu has Gives sight, Sight angle and a Senses line (darkvision, blindsight, tremorsense, truesight, Devil's Sight), which is its vision mode.
- [x] Preload the next scene for players. **Done (1.0):** the scene bar's button; kraken_scenes preload; check-preload.
- [x] Universal VTT (.dd2vtt / .uvtt) import (0.1.0-beta.1).
- [x] Act on several selected tokens at once (delete, hide, faction, size). **Done (1.0):** Delete, H, the ring's hide and combat, the menu's size, faction and remove reach every picked token.
- [x] Random token image from a folder; width/height/scale tokens; hex
      snapping for large tokens. **Done (1.0):** random art from a folder, W x H tokens, hex snap for sizes 2 and 3 (check-token-shapes).
- [x] Place sounds from Map Studio (only from Scene settings today). **Done (1.0):** Map Studio's Sounds tool (check-studio-sounds).
- [x] Test teleporting a token to another scene (built, untested). **Done (1.0):** check-map-play: to another scene and back.
- [x] The GM hears placed sounds only through the vision preview. **Done (1.0):** the GM hears them from the selected token or the middle of the view.
- [x] The stand-alone Map Studio may refuse a project with the new teleport
      region kind. **Decided (1.0):** not in this repository (the stand-alone app is its own project); the in-app Map Studio and the bridge handle teleport regions.
- [x] A region switched off at the table comes back on after Map Studio's
      Save to Kraken.
- [x] Check the combat tracker and chat never show players a creature's real
      name when its token shows the "players call it" name.

## Records and content

- [x] Locations: story records with a map pin. **Done (1.0):** location records with a map pin kind (MapPin.tsx).
- [x] The GM's own handout pictures (drop a file on Images, then share). **Done (1.0):** drop on Images or its add button; share button per picture; kraken_books picture-add.
- [x] Full-text search across every active book. **Done (1.0):** Books window magnifier; kraken_books find; check-book-search.
- [x] An Options tab built from each manifest's option list (SiegeCore's
      hidden options, 5E, 2E). **Done (1.0):** Settings > Game Options for 5E and C&C (check-game-options); 3.5E and 2E options stay where they are in Settings.
- [x] Encounter "Place on this map" saves where tokens stand now; clicking
      spots on the map for each NPC is not built. **Done (1.0):** Pick spots (check-encounter-spots).
- [x] Two items with the same name, one identified and one not, can show the
      unidentified name in tracker and chat lines.
- [x] Lower: Foundry JSON import, a shop. **Done (1.0):** Shops (check-shop) and Foundry JSON import (check-foundry-document). (Done before 1.0: story templates; a PDF book through skills/pdf-to-kpack; a record's group (FG's category) by dragging it onto a group in the list, kraken_table_options recordGroups.) Was: story templates, Foundry JSON import, PDF pages, a shop, editing
      a record's category.

## Dice and chat

- [x] Drag a table result from the table window into chat.
- [x] An `[ADVANTAGE]` tag in 5E roll labels when advantage comes from the chip.
- [x] Clicking an inline-roll chip inside the note editor rolls it publicly.
- [x] Confirm a note keeps its `[[1d6]]` text after editing (the UI test can
      skip that step silently).
- [x] Chat languages (alpha.92).
- [x] Lower: a turn timer. (Quick-slot pages done: four pages of twelve.) **Done (1.0):** Settings > Combat > Turn timer (check-turn-timer).

## Bookkeeping and rest

- [x] Supplies panel and sheet rest buttons for C&C and Worldbuilding (they
      come once those sheets are on the core); check that Fate and Forged show
      what applies to them now that they are. **Done (1.0):** Supplies on the C&C and Worldbuilding sheets; Fate and Forged show nothing extra.
- [x] Penalties shown but not yet applied to rolls: speed, 3.5E's check
      penalty, the 5E variant encumbrance's disadvantage. **Done (1.0):** 5E variant encumbrance applies its effect (speed, disadvantage on Str/Dex/Con checks, saves, attacks) and 3.5E armor check penalty reaches skills (check-dnd35).
- [x] C&C's encumbrance is SiegeCore's own setting; the bookkeeping switch
      doesn't turn it off. **Done (1.0):** the switch reaches SiegeCore's load (check-cnc-load-switch).
- [x] Loads not counted: Traveller (its gear has no weights), Forged (chosen
      per score). **Done (1.0):** Traveller by kg, Forged's load meter (check-bookkeeping).
- [x] A burnt-out lantern must be relit by hand. **Done (1.0):** relit from the owner's oil as game time passes (not yet during combat rounds).
- [x] Apeira Astra ammunition counting is off: its kits sell guns but no ammo. **Done (1.0):** magazines and reload items, spares in the kits.
- [x] Check these rules against the books (written from memory): 2E load
      steps; natural healing in 2E, Basic Fantasy and C&C; Traveller healing. **Done (1.0):** checked against the books on this PC. 2E load: now the PHB's Table 47 by Strength and its movement (less 1/3, 1/2, 2/3, 1) and combat penalties (Heavy AC 1 worse, Severe 3 worse), which were approximated before. Natural healing matches: 2E 1 a day (a full week's Constitution bonus not modelled), Basic Fantasy 1 a day (full bed rest's extra point not modelled), C&C 1 a day. Traveller (1D + END DM a day) is as the core book has it; that book is not on this PC to compare.
- [x] 5E long rest gives back half the Hit Point Dice (2014 rule); SRD 5.2.1
      says all. Decide per campaign or per book. **Done (1.0):** decided by the campaign's 5E rules option (GAVE): 2024 gives back all, 2014 half.
- [x] Five days of travel with one waterskin each gives 5E characters
      Exhaustion unless they refill (the Refill button). Correct, but surprising. **Done (1.0):** kept: it is the rule; the Refill button is there.

## Session and platform

- [x] Settings for this screen: UI scale and text size sliders, global reduced
      motion, a colour-blind-safe palette, rebindable shortcuts. **Done (1.0):** UI scale, text size, reduce motion and colour-blind-safe colours, each person's own; rebindable shortcuts left out (the keys follow FG and Foundry).
- [x] Playlists and in-sync music for late joiners. **Done (1.0):** folder playlists with order and repeat; late joiners start at the same point.
- [x] Mobile and tablet players (touch pan, pinch zoom, narrow layout). **Decided (1.0):** out of scope for 1.0, as PLAN.md says (desktop only; phones out, tablets later). Touch pan and pinch zoom already work.
- [x] Import a campaign .zip (export exists). **Done (1.0):** campaigns.cjs importZip, from the Campaigns window.
- [x] Map Studio pictures in the rolling backups. **Done (1.0):** campaigns.cjs backup adds the pictures folder.
- [x] Pause doesn't hold the character wizards or character improvement.
- [x] Lower: first-run GM checklist and tour. **Done (1.0):** Getting started checklist and tour (check-first-run). (Session timer done (1.0); an Assistant GM role, i18n, an add-on API and voice/video are not in 1.0, see docs/release-1.0.md; light themes and accessibility done.) Was: first-run GM checklist and tour, an Assistant GM role, a session
      timer, light/high-contrast themes, i18n, an add-on API on the manifests,
      voice/video.

## Art and maps for the books

- [x] Review the 15 Map Studio candidate maps (`games/*/maps/*-studio.*`) and
      swap the good ones into the books. **Waiting on the GM (1.0):** the GM picks which go into the books. **Done (after 1.0, chosen for the GM):** 16 candidates: 14 kept in the books, Gull's End's strand and lighthouse put back (zones named by outline colours). docs/art-review-1.0.md.
- [x] Review the H3 portraits for the other games (`release/h3-review/`, one
      folder per game) and swap in the ones the GM picks. **Waiting on the GM (1.0):** the GM picks. **Done (after 1.0, chosen for the GM):** 4 Basic Fantasy portraits swapped (the old showed the wrong creature), 352 kept; 13 SRD pictures listed for another look. docs/art-review-1.0.md.
- [x] Map art still missing: sparking cable, canal water, an iron fence, and
      the gaps in `skills/kraken-map-studio/missing-assets.md` (water wheel and
      millstone, beacon, lighthouse lamp, quicksand, cliff face, lift shaft...). **Done (after 1.0, with the GM's go-ahead):** 22 new pieces in Kraken Map Art (sparking cable, canal water, ironwork fence and the "also missing" list), skills/kraken-map-studio/missing-assets.md.
- [x] Map art that reads wrong: blast door and iron bridge look side-on, the
      trapdoor is at an angle, the puddle looks like a gold plate, ash and soot
      looks like flagstones, chests are side views, dry grass strokes show as
      pale pills. **Done (after 1.0, with the GM's go-ahead):** blast door, iron bridge, trapdoor, puddle, ash and soot, chests repainted overhead; the dry grass "pills" were the Texture brush (summed stamp edges), fixed in the brush.

## Known bugs and rough edges

- [x] verify-table-play-ui fails since alpha.91 or earlier: a player's drawn circle does not resize by its handle (the handle is under the pointer and receives it; the update does not reach the host), and at alpha.91 a right-click on a drawing did not remove it. Find the cause in MapView's pointer handlers. **Done (1.0):** passes again (2026-12-03); the test only expected Death Markers as its own window.
- [x] e2e: Worldbuilding stops at "launch the GM's app" (no agent.json) and its parcel step calls ctx.shot before it is set. **Done (1.0):** Worldbuilding passes all 17 steps on its new sheet.

- [x] Forged sheet: the Harm panel covers the trauma "Mark" button while a
      trauma is pending.
- [x] C&C e2e once lost the inventory "Where" field on save (passed on
      rerun): look for a save race. **1.0:** not seen again: the full end-to-end run of 2026-12-03 passed C&C's every step, the Where field kept.
- [x] A player's sheet keeps the title "Character Wizard" after the wizard ends.
- [x] Fate's Scene Aspects strip overlaps window title bars.
- [x] Fate's minus die face can read as "|".
- [x] Character Selection: the Export menu covers the card's name in edit mode.
- [x] UI tests failing for setup reasons: `verify-cards-ui` and
      `verify-map-share-ui` (one window covers another's button),
      `verify-starships-ui` (the deck plan covers a button), `verify-doors-ui`
      (needs modules in the test Library). **Done (1.0):** they pass now (the window and module problems fixed in the tests).
- [x] Tests open windows on the left monitor and take focus; a mode that runs
      them without stealing the GM's mouse and keyboard would let them run
      while the GM uses the computer. **Done (1.0):** KRAKEN_WINDOW_QUIET=1 (docs/development.md).

## From the GM's FG walkthrough (FG Example1, 2026-11-15), not done yet

- [x] FG character import and export in FG's own XML for 5E (now: FG sheets come in mapped to C&C; export writes C&C only). **Done (1.0):** 5E export as FG XML, round trip (check-fg5e-character-export).
- [x] Dropping a background, class or species on a 5E sheet with FG's choice prompts (pick 4 skills, +2 / +1, subrace). The wizard does it today. **Done (1.0):** the drop asks the wizard's choices (check-dnd5e-apply); multiclass prerequisites stay with the level-up flow.
- [x] A campaign assets folder in the Assets window (tokens, portraits, images filters; drop a file onto its folder icon). A picture dropped on Kraken's window already opens as a map to share. **Done (1.0):** Assets > This campaign (check-campaign-assets).
- [x] A Lights list to drag onto tokens (FG's token lights); the presets are in the token's light menu now. **Done (1.0):** the Effects window lists the lights (candle to light spell, and Darkness), each dragged onto a creature; the token's ring has the presets too.
- [x] Moon phases on the calendar (each world's moons and their cycles, from its books). **Done (1.0):** each world's moons drawn by day (check-moons).
- [x] A table's result dragged onto a sheet field (it drags into notes and chat as text today). **Done (1.0):** the core Field takes the drop.
- [x] FG's encounter **Random** (an encounter rolled up) and **Quick Map** (a picture, the encounter, the party's and the enemies' spots on a 3x3 grid, made into a map). **Done (1.0):** Random was done; Quick Map added.
- [x] Faction icons to drag onto creatures (FG's tracker menu); a click on the side cycles it now. **Done (1.0):** friend/neutral/foe icons in the tracker footer, dropped on a row or a token.
- [x] Portraits and tokens for the bundled adventures' creatures (Cinder Barrow, Empty Watchtower, Mill at Hob's Ford, Silent Hulk, Salvage Rights, Lamp in the Rock). **Done (after 1.0, with the GM's go-ahead):** checked: the 23 creatures these adventures use all have a portrait and token in their bestiaries.
- [x] Containers nested inside containers (Foundry's dnd5e has them); a vehicle sheet of its own (Foundry's vehicle actor); a per-player light mode (Foundry's colour scheme). **Done (1.0):** nested containers with weight roll-up and loop refusal; a vehicle sheet and a per-player light mode (each person's own theme, done) stay apart.
- [x] **Last: S-tier dice.** FG's dice look better than Kraken's. Make Kraken's own to that standard (not copies of FG's paid dice): materials, numbers, the roll's weight and bounce. **Done (after 1.0, the GM's call: tuned without a side-by-side):** judged in full quality by screenshots (scripts/shot-dice.mjs): a landed die now turns its number upright up the screen, the biggest gap to FG's dice; the materials were already physically based. Was waiting: the dice already have physically based materials (glass with transmission, clearcoat, metal, engraved and inked numbers, src/dice/gilded.ts); what reaches "S-tier" is the GM's eye: a side-by-side session with FG's dice, then tuning.

## Housekeeping

- [x] Foundry: the dnd5e system installed to study it is still in Foundry. **Decided (1.0):** kept; the Kraken Audit 5E world (docs/feature-parity.md's side-by-side) runs on it.
- [x] Merged agent worktrees under `.claude/worktrees/` can be cleaned up. **Done (1.0):** 44 worktrees removed (none had uncommitted work); every branch kept.

- Fixed 2026-11-19: verify-map-play-ui's player ruler (a waypoint lost when its press and release came before a redraw; the map's pointer maths off at a player's 90% UI scale) and the map behind every window (90% of the table at that scale). Window dragging and resizing, the minimized tray, quick slots, the player menus, the portrait strip's animation and the chat dock (tower drag, dock resize, dice ghost, menus) now work in CSS pixels at a player's UI scale too (src/ui/pageZoom.ts); screen coordinates (pop-outs, throws, elementFromPoint) left as they are. Checked in a player's browser at 90% by `verify-ui-scale-ui` (a window, the quick slots and the chat's stretch grip each follow the pointer exactly); the dice tower (GM-only by default) not covered.
